"""소리 모델이 함께 쓰는 자료 준비와 특징 계산. src/worlds/sound/dsp.ts 와 같은 셈을 한다.

자료: Speech Commands v0.02 (Pete Warden, Google, CC BY 4.0)
      https://storage.googleapis.com/download.tensorflow.org/data/speech_commands_v0.02.tar.gz
      여덟 낱말과 _background_noise_ 만 풀어 두면 된다.

    python tools/train/sound_data.py <푼 폴더> <작업 폴더>      # wav 를 읽어 npy 로 모으고, 학습용 로그 멜을 만들어 둔다
"""
import hashlib, os, re, sys, wave
import numpy as np

RATE, WIN, HOP, NFFT, MELS = 16000, 400, 160, 512, 40
WORDS = ['yes', 'no', 'up', 'down', 'left', 'right', 'go', 'stop']
KOREAN = ['네', '아니오', '위로', '아래로', '왼쪽', '오른쪽', '가', '멈춰']


def split_of(name):
    """말하는 사람마다 학습·검증·시험 가운데 한 곳에만 들어가게 나눈다 (자료를 만든 쪽의 방식 그대로)"""
    m = 2 ** 27 - 1
    who = re.sub(r'_nohash_.*$', '', os.path.basename(name))
    h = (int(hashlib.sha1(who.encode()).hexdigest(), 16) % (m + 1)) * (100.0 / m)
    return 'val' if h < 10 else 'test' if h < 20 else 'train'


def read_wav(path):
    with wave.open(path) as f:
        assert f.getframerate() == RATE and f.getsampwidth() == 2 and f.getnchannels() == 1, path
        return np.frombuffer(f.readframes(f.getnframes()), '<i2')


def one_second(x):
    """1초보다 짧으면 앞뒤를 0으로 채워 가운데에 둔다"""
    if len(x) >= RATE:
        return x[:RATE]
    out = np.zeros(RATE, x.dtype)
    s = (RATE - len(x)) // 2
    out[s:s + len(x)] = x
    return out


def collect(root, work):
    os.makedirs(work, exist_ok=True)
    got = {s: ([], [], []) for s in ('train', 'val', 'test')}
    for k, w in enumerate(WORDS):
        for f in sorted(os.listdir(f'{root}/{w}')):
            x, y, n = got[split_of(f)]
            x.append(one_second(read_wav(f'{root}/{w}/{f}'))); y.append(k); n.append(f'{w}/{f}')
    for s, (x, y, n) in got.items():
        np.save(f'{work}/{s}_x.npy', np.stack(x)); np.save(f'{work}/{s}_y.npy', np.array(y)); np.save(f'{work}/{s}_name.npy', np.array(n))
        print(s, len(x), '개,', len({q.split('/')[1].split('_')[0] for q in n}), '명')
    bg = [read_wav(f'{root}/_background_noise_/{f}') for f in sorted(os.listdir(f'{root}/_background_noise_')) if f.endswith('.wav') and 'white' not in f and 'pink' not in f]
    np.save(f'{work}/noise.npy', np.concatenate([b / max(1.0, np.sqrt(np.mean(b.astype(np.float64) ** 2))) for b in bg]).astype(np.float32))


# ---------- 특징 (로그 멜) ----------
def mel_filter(n=MELS, nfft=NFFT, rate=RATE, lo=60.0, hi=RATE / 2):
    """세모꼴 필터 n개. 사람 귀처럼 낮은 소리는 촘촘하게, 높은 소리는 성기게"""
    to_mel, to_hz = lambda f: 2595 * np.log10(1 + f / 700), lambda m: 700 * (10 ** (m / 2595) - 1)
    edge = to_hz(np.linspace(to_mel(lo), to_mel(hi), n + 2))
    f = np.arange(nfft // 2 + 1) * rate / nfft
    up = (f[None] - edge[:-2, None]) / (edge[1:-1] - edge[:-2])[:, None]
    down = (edge[2:, None] - f[None]) / (edge[2:] - edge[1:-1])[:, None]
    return np.maximum(0, np.minimum(up, down))


_cache = {}


def log_mel(x, tilt=None):
    """소리 [B, 16000] → 로그 멜 [B, 40, 100]. 가장 센 곳이 1, 그보다 80dB 작은 곳이 0"""
    import torch
    if not _cache:
        _cache['w'] = torch.hann_window(WIN, periodic=True)
        _cache['m'] = torch.tensor(mel_filter(), dtype=torch.float32)
    s = torch.stft(x, NFFT, HOP, WIN, _cache['w'], center=True, pad_mode='constant', return_complex=True)
    s = s[..., :-(-x.shape[-1] // HOP)]
    e = torch.log10(torch.clamp(_cache['m'] @ (s.real ** 2 + s.imag ** 2), min=1e-10))
    if tilt is not None:
        e = e + tilt
    return torch.clamp(e - e.amax((1, 2), keepdim=True) + 8, min=0) / 8


# ---------- 잡음 ----------
def noise(kind, shape, g):
    """white: 모든 높이가 고르게, pink: 낮은 소리일수록 세게 (제곱평균제곱근은 1)"""
    import torch
    n = torch.randn(shape, generator=g)
    if kind == 'pink':
        f = torch.fft.rfft(n); k = torch.arange(f.shape[-1], dtype=torch.float32); k[0] = 1
        f = f / torch.sqrt(k); f[..., 0] = 0
        n = torch.fft.irfft(f, n=shape[-1])
    return n / n.pow(2).mean(-1, keepdim=True).sqrt()


def add_noise(x, n, snr):
    """소리 1초의 평균 세기와 견주어 snr dB 만큼 작은 잡음을 섞는다"""
    rms = x.pow(2).mean(-1, keepdim=True).sqrt()
    return x + n * rms * 10 ** (-snr / 20)


def pick_noise(n, bg, g):
    """흰 잡음, 분홍 잡음, 생활 소음(설거지, 고양이, 수돗물 등) 가운데 하나씩"""
    import torch
    out = torch.cat([noise('white', (n // 4, RATE), g), noise('pink', (n // 4, RATE), g), torch.empty(n - 2 * (n // 4), RATE)])
    for i in range(2 * (n // 4), n):
        s = int(torch.randint(0, len(bg) - RATE, (1,), generator=g)); q = bg[s:s + RATE]
        out[i] = q / q.pow(2).mean().sqrt().clamp(min=1e-3)
    return out[torch.randperm(n, generator=g)]


def speech_span(x):
    """말이 있는 구간의 [시작, 끝] 표본. 가장 큰 곳보다 30dB 작은 곳까지"""
    import torch
    s = torch.stft(x, NFFT, HOP, WIN, torch.hann_window(WIN), center=True, pad_mode='constant', return_complex=True)[:, 3:, :RATE // HOP]
    e = 10 * torch.log10((s.real ** 2 + s.imag ** 2).sum(1) + 1e-9); top = e.amax(1, keepdim=True); floor = e.quantile(0.1, 1, keepdim=True)
    on = (e > torch.maximum(top - 30, floor + 0.35 * (top - floor))).float(); n = on.shape[1]
    return torch.stack([on.argmax(1) * HOP, (n - 1 - on.flip(1).argmax(1)) * HOP + HOP], 1).float()


def bake(work, versions=8, hush=0.05, seed=0, size=512):
    """빠르기, 위치, 잡음, 마이크 음색을 바꾼 로그 멜을 여러 벌 만들어 둔다. [벌, 개수, 40, 100] 8비트"""
    import torch
    X, Y, bg = np.load(f'{work}/train_x.npy', mmap_mode='r'), np.load(f'{work}/train_y.npy'), torch.tensor(np.load(f'{work}/noise.npy'))
    out = np.lib.format.open_memmap(f'{work}/train_mel.npy', 'w+', np.uint8, (versions, len(Y), MELS, RATE // HOP))
    lab, spans = np.tile(Y, (versions, 1)), np.zeros((versions, len(Y), 2), np.float32)  # 정답, 말이 있는 구간(시간 칸)
    for v in range(versions):
        g = torch.Generator().manual_seed(seed * 1000 + v)
        u = lambda n, lo, hi: torch.rand(n, 1, generator=g) * (hi - lo) + lo
        for s in range(0, len(Y), size):
            x = torch.tensor(np.asarray(X[s:s + size]), dtype=torch.float32) / 32768; n = len(x); at = speech_span(x)
            if v:  # 첫 벌은 원래 녹음 그대로
                # 빠르기 0.85~1.18배, 앞뒤로 0.12초까지 밀기
                fast, push = torch.exp(u(n, -0.16, 0.16)), u(n, -1900, 1900)
                pos = (torch.arange(RATE)[None] - RATE / 2) * fast + RATE / 2 + push; at = ((at - RATE / 2 - push) / fast + RATE / 2).clamp(0, RATE)
                i = pos.floor(); f = pos - i; i = i.long(); ok = (i >= 0) & (i < RATE - 1); i = i.clamp(0, RATE - 2)
                x = (x.gather(1, i) * (1 - f) + x.gather(1, i + 1) * f) * ok
                # 열에 일곱은 0~35dB 의 잡음을 섞는다
                x = torch.where(u(n, 0, 1) < 0.7, add_noise(x, pick_noise(n, bg, g), u(n, 0, 35)), x)
            # 아무 말 없는 소리: 정답은 빈 문장(-1)
            q = (u(n, 0, 1) < hush)[:, 0]
            if q.any():
                k = int(q.sum()); x[q] = pick_noise(k, bg, g) * 10 ** u(k, -4, -1); lab[v, s:s + n][q.numpy()] = -1
            m = log_mel(x, (torch.linspace(-0.5, 0.5, MELS)[None] * u(n, -1.2, 1.2))[:, :, None] if v else None)
            spans[v, s:s + n] = at / HOP
            out[v, s:s + n] = (m * 255).round().to(torch.uint8).numpy()
        print('벌', v, flush=True)
    np.save(f'{work}/train_mel_y.npy', lab); np.save(f'{work}/train_mel_span.npy', spans)


class Mels:
    """학습 묶음. 만들어 둔 여러 벌을 번갈아 쓰면서 몇 칸 밀고, 시간과 높이의 띠를 지운다"""

    def __init__(self, work, seed=0, size=128):
        import torch
        self.t, self.g, self.size = torch, torch.Generator().manual_seed(seed), size
        self.m, self.y = torch.tensor(np.load(f'{work}/train_mel.npy')), torch.tensor(np.load(f'{work}/train_mel_y.npy'))
        self.span = torch.tensor(np.load(f'{work}/train_mel_span.npy'))

    def __len__(self):
        return self.m.shape[1] // self.size

    def epoch(self, clean=0.15):
        t, g, n = self.t, self.g, self.m.shape[1]
        ver = t.where(t.rand(n, generator=g) < clean, 0, t.randint(1, self.m.shape[0], (n,), generator=g))
        T, F = t.arange(RATE // HOP), t.arange(MELS)
        for idx in t.randperm(n, generator=g)[:len(self) * self.size].split(self.size):
            v = ver[idx]; m = self.m[v, idx].float() / 255; k = len(idx)
            r = lambda hi: t.rand(k, 1, generator=g) * hi
            a, w, b, h = r(100), r(11), r(MELS), r(6)
            gone = ((T[None] >= a) & (T[None] < a + w))[:, None] | ((F[None] >= b) & (F[None] < b + h))[:, :, None]
            yield m.masked_fill(gone, 0), self.y[v, idx], self.span[v, idx]


def load_split(work, s):
    import torch
    return torch.tensor(np.load(f'{work}/{s}_x.npy'), dtype=torch.float32) / 32768, np.load(f'{work}/{s}_y.npy'), np.load(f'{work}/{s}_name.npy')


def conditions(x, seed=7):
    """조용한 소리와 잡음을 섞은 소리들의 (이름, 로그 멜)"""
    import torch
    yield '원래 녹음', torch.cat([log_mel(b) for b in x.split(512)])
    for kind in ('white', 'pink'):
        for snr in (20, 10, 5, 0):
            g = torch.Generator().manual_seed(seed + snr)
            yield f'{kind} {snr}dB', torch.cat([log_mel(add_noise(b, noise(kind, b.shape, g), snr)) for b in x.split(512)])


if __name__ == '__main__':
    import torch
    torch.set_num_threads(2)
    collect(sys.argv[1], sys.argv[2])
    bake(sys.argv[2])
