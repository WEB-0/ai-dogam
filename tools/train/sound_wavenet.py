"""다음 표본 하나를 맞히며 소리를 배우는 아주 작은 인과 팽창 합성곱. src/worlds/sound/wavenet.json 을 만든다.

지나온 표본(8비트 μ-law)만 보고 다음 표본이 0…255 가운데 무엇일지 확률을 낸다. 어느 홀소리를 낼지는 조건으로 넣어 준다.

    node tools/train/sound_voice.mjs <작업 폴더>          # 배울 소리를 먼저 만든다
    python tools/train/sound_wavenet.py <작업 폴더> src/worlds/sound          # wavenet.json 과 미리 만든 소리 wavenet-samples.json
    python tools/train/sound_wavenet.py <작업 폴더> src/worlds/sound export   # 학습은 건너뛰고 내보내기만
"""
import base64, json, os, sys, time
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F
from export_weights import pack, save, unpacked

RATE, VOWELS = 8000, '아에이오우'
CH, SKIP, GAPS = 24, 48, (1, 2, 4, 8, 16, 32, 64, 128)


def encode(x):
    return np.floor((np.sign(x) * np.log1p(255 * np.minimum(1, np.abs(x))) / np.log(256) + 1) / 2 * 255 + 0.5).astype(np.int64)


def decode(q):
    f = 2 * np.asarray(q, float) / 255 - 1
    return np.sign(f) * (256 ** np.abs(f) - 1) / 255


class Wave(nn.Module):
    """층마다 앞의 것을 보는 간격이 두 배로 벌어진다. 층 여덟 개로 256표본(0.032초) 앞까지 본다"""

    def __init__(self, ch=CH, skip=SKIP, gaps=GAPS, conds=len(VOWELS)):
        super().__init__()
        self.gaps = gaps
        self.inp = nn.Conv1d(1, ch, 1)
        self.gate = nn.ModuleList(nn.Conv1d(ch, 2 * ch, 2, dilation=g) for g in gaps)
        self.cond = nn.ParameterList(nn.Parameter(torch.randn(conds, 2 * ch) * 0.05) for _ in gaps)
        self.res = nn.ModuleList(nn.Conv1d(ch, ch, 1) for _ in gaps); self.skip = nn.ModuleList(nn.Conv1d(ch, skip, 1) for _ in gaps)
        self.out1, self.out2 = nn.Conv1d(skip, skip, 1), nn.Conv1d(skip, 256, 1)

    def forward(self, q, c):
        """q: 지나온 표본 번호 [B, L], c: 조건 [B, L] → 다음 표본의 점수 [B, 256, L]"""
        x = self.inp((2 * q[:, None].float() / 255 - 1)); s = 0
        for g, w, e, r, k in zip(self.gaps, self.gate, self.cond, self.res, self.skip):
            h = w(F.pad(x, (g, 0))) + e[c].transpose(1, 2); a, b = h.chunk(2, 1); z = torch.tanh(a) * torch.sigmoid(b)
            s = s + k(z); x = x + r(z)
        return self.out2(F.relu(self.out1(F.relu(s))))

    def weights(self):
        return {n.replace('.weight', '.w').replace('.bias', '.b'): p for n, p in self.state_dict().items()}

    def put(self, w):
        """줄였다가 되돌린 가중치를 넣는다"""
        self.load_state_dict({n: torch.as_tensor(w[n.replace('.weight', '.w').replace('.bias', '.b')]) for n in self.state_dict()}); return self

    @torch.no_grad()
    def sample(self, conds, temp=1.0, seed=0, start=None):
        """한 표본씩 이어 만든다 (층마다 지난 값을 기억해 두는 빠른 방법)"""
        g = torch.Generator().manual_seed(seed); past = [torch.zeros(self.inp.out_channels, d) for d in self.gaps]; q, out = 128, []
        pull = [(w.weight, w.bias, e, r.weight[:, :, 0], r.bias, k.weight[:, :, 0], k.bias) for w, e, r, k in zip(self.gate, self.cond, self.res, self.skip)]
        noise = torch.rand(len(conds), generator=g).numpy()
        for t, c in enumerate(conds):
            x = self.inp.weight[:, 0, 0] * (2 * q / 255 - 1) + self.inp.bias; s = 0
            for i, (d, (w, b, e, rw, rb, kw, kb)) in enumerate(zip(self.gaps, pull)):
                old = past[i][:, t % d].clone(); past[i][:, t % d] = x
                h = w[:, :, 0] @ old + w[:, :, 1] @ x + b + e[c]; n = len(h) // 2; z = torch.tanh(h[:n]) * torch.sigmoid(h[n:]); s = s + kw @ z + kb; x = x + rw @ z + rb
            p = F.softmax((self.out2.weight[:, :, 0] @ F.relu(self.out1.weight[:, :, 0] @ F.relu(s) + self.out1.bias) + self.out2.bias) / temp, 0).numpy().astype(float)
            q = int(min(255, np.searchsorted(np.cumsum(p / p.sum()), noise[t]))); out.append(q)
        return np.array(out)


def load(work, name='voice'):
    x, c = np.fromfile(f'{work}/{name}.f32', '<f4'), np.fromfile(f'{work}/{name}.u8', np.uint8)
    return torch.tensor(encode(x)), torch.tensor(c.astype(np.int64))


def train(work, steps=2400, lr=3e-3, seed=0, size=4, length=2048, wobble=0.6, peek=None, log=print, **shape):
    """peek(걸음, 모델) 은 배우는 도중을 들여다볼 때 쓴다"""
    torch.manual_seed(seed); torch.set_flush_denormal(True)
    (q, c), net = load(work), Wave(**shape); R = sum(net.gaps)
    opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=0.0, fused=True); sch = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=0.1)
    log(f'가중치 {sum(p.numel() for p in net.parameters()):,}개, 앞 {R + 1}표본까지 본다'); t0, c0, tot = time.time(), time.process_time(), 0
    for i in range(1, steps + 1):
        s = torch.randint(0, len(q) - length - 1, (size,)); j = s[:, None] + torch.arange(length + 1)[None]
        a, b = q[j], c[j]
        # 넣어 주는 지난 표본을 조금 흔든다: 스스로 만든 어긋난 소리 뒤에서도 제자리로 돌아오게
        near = (a[:, :-1] + torch.round(torch.randn(size, length) * wobble * torch.rand(size, 1) * 3)).clamp(0, 255)
        z = net(near, b[:, 1:]); keep = (b[:, 1:] == b[:, :1])[:, R:]
        loss = F.cross_entropy(z[:, :, R:], torch.where(keep, a[:, 1 + R:], -100), ignore_index=-100)
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step(); sch.step(); tot += loss.item()
        if peek:
            peek(i, net)
        if i % 200 == 0:
            log(f'{i:5d}  손실 {tot / 200:.3f}  {time.time() - t0:.0f}초 (계산 {time.process_time() - c0:.0f}초)', flush=True); tot = 0
    return net.eval()


@torch.no_grad()
def test_loss(net, work, name='voice_test'):
    """홀소리마다 1초를 통째로 넣고 다음 표본을 얼마나 못 맞히는지 (자연로그 교차 엔트로피)"""
    q, c = load(work, name); q, c = q.view(-1, 8000), c.view(-1, 8000)
    return F.cross_entropy(net(q[:, :-1], c[:, 1:])[:, :, 256:], q[:, 257:]).item()


def look(x):
    """소리의 생김새: 높낮이(Hz), 떨림이 얼마나 고르게 되풀이되나(0…1), 높이별 세기의 윤곽(dB)"""
    f0, per = [], []
    for s in range(0, len(x) - 480, 160):
        a = x[s:s + 320]; r = [np.dot(a, b := x[s + k:s + k + 320]) / np.sqrt(np.dot(a, a) * np.dot(b, b) + 1e-12) for k in range(45, 111)]
        k = int(np.argmax(r)); f0.append(RATE / (45 + k)); per.append(r[k])
    w = np.hanning(128); P = np.mean([np.abs(np.fft.rfft(x[s:s + 128] * w)) ** 2 for s in range(0, len(x) - 128, 32)], 0); e = 10 * np.log10(P + 1e-9)
    return float(np.median(f0)), float(np.mean(per)), e - e.max()


def compare(made, real):
    (f, p, a), (g, q, b) = look(made), look(real); on = b > -45
    return {'높낮이': [round(f, 1), round(g, 1)], '되풀이': [round(p, 3), round(q, 3)], '세기': [round(float(made.std()), 3), round(float(real.std()), 3)],
            '윤곽 차이 dB': round(float(np.sqrt(np.mean((a[on] - b[on]) ** 2))), 1), '윤곽 상관': round(float(np.corrcoef(a, b)[0, 1]), 3)}


def fit(work):
    """다 배운 것, 100걸음만 배운 것, 바로 앞 16표본만 보는 것"""
    early = lambda i, n: i == 100 and torch.save(n.state_dict(), f'{work}/wavenet_early.pt')
    torch.save(train(work, peek=early).state_dict(), f'{work}/wavenet.pt'); torch.save(train(work, steps=1000, gaps=GAPS[:4]).state_dict(), f'{work}/wavenet_short.pt')


def export(work, out, each=3200):
    def get(name, **kw):
        n = Wave(**kw); n.load_state_dict(torch.load(f'{work}/{name}.pt')); return n.eval()
    net, early, short = get('wavenet'), get('wavenet_early'), get('wavenet_short', gaps=GAPS[:4])
    # 8비트로 줄이면 다음 표본의 확률이 눈에 띄게 흐려져서 16비트로 둔다
    small, tiny = (Wave().put(unpacked(pack(net.weights(), bits=b))).eval() for b in (16, 8)); save(net.weights(), f'{out}/wavenet.json', bits=16)
    print('시험 손실: 원래 %.4f, 16비트 %.4f, 8비트 %.4f, 100걸음만 배웠을 때 %.4f, 앞 16표본만 볼 때 %.4f' % tuple(test_loss(n, work) for n in (net, small, tiny, early, short)), flush=True)
    real = decode(load(work)[0].numpy())
    for name, n, T in (('다 배운 모델', small, 1.0), ('다 배운 모델', small, 0.8), ('100걸음', early, 0.8), ('앞 16표본', short, 0.8)):
        for k, v in enumerate(VOWELS):
            print(name, T, v, compare(decode(n.sample([k] * 8800, T, seed=3 + k))[800:], real[k * 8000:(k + 1) * 8000]), flush=True)
    seq = np.repeat(np.arange(5), each)
    made = {'real': ('배운 소리', load(work)[0].numpy()[np.concatenate([k * 8000 + np.arange(each) for k in range(5)])]), 'made': ('다 배운 모델이 만든 소리', small.sample(seq, 0.8, 5)),
            'early': ('100걸음만 배운 모델이 만든 소리', early.sample(seq, 0.8, 5)), 'short': ('바로 앞 16표본만 보는 모델이 만든 소리', short.sample(seq, 0.8, 5))}
    p = f'{out}/wavenet-samples.json'
    json.dump({'source': '직접 만든 목소리(synth.ts)와 그것을 배운 모델이 낸 소리', 'rate': RATE, 'each': each, 'sounds': [{'name': n, 'label': t, 'data': base64.b64encode(q.astype(np.uint8).tobytes()).decode()} for n, (t, q) in made.items()]}, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
    print(p, os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__':
    torch.set_num_threads(1)  # 묶음이 작아 여러 갈래로 나누면 도리어 느리다
    if len(sys.argv) < 4:
        fit(sys.argv[1])
    export(*sys.argv[1:3])
