"""WaveNet 편의 소리와 모델을 만든다. src/sims/wavenet 의 voices.json, models.json, rates.json 을 쓴다.

한 음으로 길게 낸 목소리를 흉내 낸 소리 셋(한 옥타브씩 차이 나는 도)을 만들고, 층의 수만 다른 작은 WaveNet 일곱 벌을 따로 가르친다.
목청이 한 번 떨릴 때마다 같은 마디가 되풀이된다. 울림이 금세 잦아들고 숨소리에 묻혀서, 다음 떨림이 언제 시작하는지는 앞의 떨림이 들려야만 알 수 있다.
(울림을 진짜 목소리처럼 길게 두면 그 꼬리만 듣고도 때를 짐작해, 한 마디가 다 들리기 전 층에서 이미 고르게 이어 만든다)

    python tools/train/wavenet_depth.py <작업 폴더> check              # 기울기가 PyTorch 와 같은지
    python tools/train/wavenet_depth.py <작업 폴더> learn 6 7 5 4 3 2 1  # 층의 수마다 한 벌씩. <작업 폴더>/model_<층>.npy
    python tools/train/wavenet_depth.py <작업 폴더> save               # 16비트로 줄여 싣고, 배우지 않은 소리로 얼마나 빗나가는지, 이어 만든 소리의 마디가 고른지 잰다
    python tools/train/wavenet_depth.py <작업 폴더> ref                # PyTorch 로 낸 값을 tests/fixtures/wavenet.json 에 적는다
"""
import base64, ctypes, json, pathlib, subprocess, sys, time
import numpy as np
from scipy.signal import butter, lfilter, sosfilt, sosfiltfilt
from export_weights import pack, unpacked

HERE = pathlib.Path(__file__).resolve().parent
SIM, TESTS = HERE.parents[1] / 'src/sims/wavenet', HERE.parents[1] / 'tests/fixtures'
RATE, UP, SEC = 8000, 4, 1.0
#         key     이름     1초에 떨리는 횟수  입의 크기  울림이 잦아드는 빠르기
VOICES = [('high', '높은', 261.63, 1.2, 18), ('mid', '중간', 130.81, 1.0, 9), ('low', '낮은', 65.41, 0.92, 4.5)]
BREATH, WOBBLE, JITTER, SHIMMER, LOUD = 0.15, 0.002, 0.001, 0.05, 0.1
# 앞쪽으로 번지면 다음 떨림을 미리 들키므로, 지나온 값만 쓰는 필터로 높은 소리를 거른다
LOW = butter(4, 3500, fs=RATE * UP, output='sos')


def encode(x):
    return np.floor((np.sign(x) * np.log1p(255 * np.minimum(1, np.abs(x))) / np.log(256) + 1) / 2 * 255 + 0.5).astype(np.uint8)


def decode(q):
    f = 2 * np.asarray(q, float) / 255 - 1
    return np.sign(f) * (256 ** np.abs(f) - 1) / 255


def voice(j, seed):
    """목소리 j 로 낸 1초. 떨림마다의 짧은 자극과 숨소리를 입안의 울림(포먼트) 넷에 나란히 통과시켜 더한다"""
    _, _, hz, size, damp = VOICES[j]
    rng, fs = np.random.default_rng(seed), RATE * UP
    n = int((SEC + 0.4) * fs)
    slow = sosfiltfilt(butter(2, 3, fs=fs, output='sos'), rng.normal(size=n + 40000))[20000:20000 + n]
    f0, src, t = hz * (1 + WOBBLE * slow / slow.std()), np.zeros(n), float(rng.integers(0, int(fs / hz)))
    while t < n - 2:
        i, a = int(t), 1 + SHIMMER * rng.normal()
        src[i] += a * (1 - (t - i))
        src[i + 1] += a * (t - i)
        t += fs / f0[i] * (1 + JITTER * rng.normal())
    x, e = 0, src + BREATH * rng.normal(size=n) * np.sqrt(130.81 / fs)
    for F, B, G in ((760, 80, 1.0), (1300, 100, 0.62), (2550, 160, 0.34), (3500, 220, 0.2)):
        r, th = np.exp(-np.pi * B * damp / fs), 2 * np.pi * F * size / fs
        x = x + G * lfilter([1, -r * np.cos(th)], [1, -2 * r * np.cos(th), r * r], e)
    x = sosfilt(LOW, x)[::UP][int(0.2 * RATE):][:int(SEC * RATE)]
    x = x - x.mean()
    return x * LOUD / np.sqrt(np.mean(x ** 2))


def takes(count, seed):
    return np.stack([encode(voice(j, seed + 10 * t + j)) for t in range(count) for j in range(3)]), np.array([j for _ in range(count) for j in range(3)], np.int32)


# ---------- 모델 (계산은 wavenet_kernel.c) ----------
C, S, Q, CONDS, STEPS, LR = 16, 32, 256, len(VOICES), 2400, 0.01
u = (np.arange(Q) - 127.5) / 127.5
# 마지막 층은 256칸을 따로 배우지 않고 매끄러운 바탕 무늬 32개를 섞는다. 이웃한 값끼리 확률이 비슷해지고 실어 보낼 가중치도 줄어든다
BASIS = np.stack([8 * u, 8 * u * u] + [1.5 * np.cos(np.pi * m * (np.arange(Q) + 0.5) / Q) for m in range(1, 31)]).astype(np.float32)


def parts(L):
    out, at = {}, 0
    shapes = [('inp.w', C), ('inp.b', C)]
    for i in range(L):
        shapes += [(f'past.{i}', C, 2 * C), (f'now.{i}', C, 2 * C), (f'gate.{i}.b', 2 * C), (f'res.{i}.w', C, C), (f'res.{i}.b', C), (f'skip.{i}.w', C, S), (f'skip.{i}.b', S), (f'cond.{i}', CONDS, 2 * C)]
    for name, *s in shapes + [('out1.w', S, S), ('out1.b', S), ('out2.w', S, Q), ('out2.b', Q)]:
        out[name] = (at, s)
        at += int(np.prod(s))
    return out, at


def view(w, L):
    return {n: w[a:a + int(np.prod(s))].reshape(s) for n, (a, s) in parts(L)[0].items()}


def kernel(work):
    so = work / 'wavenet_kernel.so'
    subprocess.run(['gcc', '-Ofast', '-march=native', '-shared', '-fPIC', '-o', so, HERE / 'wavenet_kernel.c', '-lm'], check=True)
    K = ctypes.CDLL(str(so))
    f, b, i, d = (np.ctypeslib.ndpointer(t, flags='C') for t in (np.float32, np.uint8, np.int32, np.float64))
    n, l, p, r = ctypes.c_int, ctypes.c_long, ctypes.c_void_p, ctypes.c_float
    K.run.restype, K.run.argtypes = ctypes.c_double, [f, p, p, b, b, i, n, l, n, n, n]
    K.learn.argtypes = [f, b, i, n, l, n, n, n, r, n, l, n, r, p, n, ctypes.c_uint64, f]
    K.grow.argtypes = [f, b, n, b, d, n, n, r, n, n]
    return K


def begin(L, seed):
    rng, w = np.random.default_rng(seed), np.zeros(parts(L)[1], np.float32)
    for name, a in view(w, L).items():
        kind = name.split('.')[0]
        if name.endswith('.b'):
            a[:] = rng.uniform(-0.12, 0.12, a.shape) if kind in ('gate', 'inp') else 0
        elif kind == 'cond':
            a[:] = rng.normal(size=a.shape) * 0.05
        else:
            a[:] = rng.uniform(-1, 1, a.shape) * {'inp': 1, 'past': 1 / np.sqrt(2 * C), 'now': 1 / np.sqrt(2 * C), 'res': 1 / np.sqrt(C), 'skip': 1 / np.sqrt(C), 'out1': 1 / np.sqrt(S), 'out2': 0.3 / np.sqrt(S)}[kind]
    return w


def learn(K, L, seed=0):
    q, c = takes(8, 100)
    w, curve = begin(L, seed), np.zeros(STEPS // 100, np.float32)
    K.learn(w, q, c, len(q), q.shape[1], L, CONDS, STEPS, LR, 4, 1152, 128, 0.6, BASIS.ctypes.data, len(BASIS), seed, curve)
    return w, curve


def state(w, L):
    """worlds/sound/model.ts 의 WaveModel 이 읽는 이름과 꼴. 마지막 층은 바탕 무늬를 섞는 양(mix)으로 되돌린다"""
    v = view(w, L)
    out = {'inp.w': v['inp.w'][:, None, None], 'inp.b': v['inp.b'], 'out1.w': v['out1.w'].T[..., None], 'out1.b': v['out1.b']}
    for i in range(L):
        out |= {f'gate.{i}.w': np.stack([v[f'past.{i}'].T, v[f'now.{i}'].T], 2), f'gate.{i}.b': v[f'gate.{i}.b'], f'cond.{i}': v[f'cond.{i}'],
                f'skip.{i}.w': v[f'skip.{i}.w'].T[..., None], f'skip.{i}.b': v[f'skip.{i}.b']}
        # 맨 위층에서 다음 층으로 넘기는 값은 아무도 쓰지 않는다. WaveModel 이 찾으므로 0으로 둔다
        out |= {f'res.{i}.w': v[f'res.{i}.w'].T[..., None], f'res.{i}.b': v[f'res.{i}.b']}
    out['mix'] = (np.concatenate([v['out2.w'], v['out2.b'][None]]) @ np.linalg.pinv(BASIS.astype(float))).astype(np.float32)
    return out


def torch_net(s, L):
    """같은 가중치를 넣은 PyTorch 모델. 바깥 기준으로 쓴다"""
    import torch
    from sound_wavenet import Wave
    net, out = Wave(ch=C, skip=S, gaps=tuple(2 ** i for i in range(L)), conds=CONDS), (s['mix'].astype(float) @ BASIS.astype(float))
    d = {k.replace('.w', '.weight').replace('.b', '.bias') if not k.startswith('cond') else k: v for k, v in s.items() if k != 'mix'}
    d |= {'out2.weight': out[:S].T[..., None], 'out2.bias': out[S]}
    net.load_state_dict({k: torch.tensor(np.array(v, np.float32)) for k, v in d.items()})
    return net


def probs(net, q, j):
    import torch
    with torch.no_grad():
        z = net(torch.tensor(q.astype(np.int64))[None], torch.full((1, len(q)), j))[0]
        return torch.softmax(z, 0).numpy().T


def check(K):
    import torch
    import torch.nn.functional as F
    from sound_wavenet import Wave
    rng = np.random.default_rng(0)
    for L in (1, 3, 6):
        w = (rng.normal(size=parts(L)[1]) * 0.15).astype(np.float32)
        v = view(w, L)
        net = Wave(ch=C, skip=S, gaps=tuple(2 ** i for i in range(L)), conds=CONDS)
        s = {k: x for k, x in state(w, L).items() if k != 'mix'}
        d = {k.replace('.w', '.weight').replace('.b', '.bias') if not k.startswith('cond') else k: x for k, x in s.items()} | {'out2.weight': v['out2.w'].T[..., None], 'out2.bias': v['out2.b']}
        net.load_state_dict({k: torch.tensor(np.array(x)) for k, x in d.items()})
        q, y, c = rng.integers(0, 256, (3, 200)).astype(np.uint8), rng.integers(0, 256, (3, 200)).astype(np.uint8), np.array([0, 1, 2], np.int32)
        g = np.zeros_like(w)
        loss = K.run(w, g.ctypes.data, None, q, y, c, 3, 200, 64, L, CONDS)
        ref = F.cross_entropy(net(torch.tensor(q.astype(np.int64)), torch.tensor(c.astype(np.int64))[:, None].expand(3, 200))[:, :, 64:], torch.tensor(y.astype(np.int64))[:, 64:])
        ref.backward()
        G, far = view(g, L), 0
        for i in range(L):
            for mine, his in ((np.stack([G[f'past.{i}'].T, G[f'now.{i}'].T], 2), net.gate[i].weight), (G[f'cond.{i}'], net.cond[i]), (G[f'skip.{i}.w'].T[..., None], net.skip[i].weight)):
                far = max(far, float(np.abs(mine - his.grad.numpy()).max() / his.grad.abs().max()))
        far = max(far, float(np.abs(G['out2.w'].T[..., None] - net.out2.weight.grad.numpy()).max() / net.out2.weight.grad.abs().max()))
        print(L, '층: 손실의 차이', f'{abs(loss - ref.item()):.1e}', '기울기의 가장 큰 상대 차이', f'{far:.1e}')


# ---------- 재기와 싣기 ----------
def miss(q, p):
    """빗나간 크기: 확률로 평균한 값과 진짜 다음 점의 차이(제곱해 평균한 뒤 제곱근)를 소리의 크기로 나눈 것"""
    x, m = decode(q), p @ decode(np.arange(Q))
    return float(np.sum((x[257:] - m[256:-1]) ** 2)), float(np.sum(x[257:] ** 2))


def rhythm(K, w, L, j, heads, count=100):
    """1초씩 count 번 이어 만들어, 마디 사이가 한 마디에서 4분의 1 넘게 벗어난 곳의 비율(평균)과, 그런 곳이 5분의 1을 넘을 만큼 틀어진 것이 몇 번인지 센다"""
    P, share = RATE / VOICES[j][2], []
    for seed in range(count):
        out = np.zeros(RATE, np.uint8)
        K.grow(w, np.ascontiguousarray(heads[seed % len(heads)][:256]), 256, out, np.random.default_rng(seed).random(RATE), RATE, j, 1.0, L, CONDS)
        x, h = decode(out), round(P / 5)
        at = [i for i in np.flatnonzero(x > x.max() / 2) if x[i] == x[max(0, i - h):i + h + 1].max() and x[i] > x[max(0, i - h):i].max(initial=-1)]
        share.append(np.mean(np.abs(np.diff(at) - P) > P / 4) if len(at) > 3 else 1)
    return round(float(np.mean(share)), 3), int(np.sum(np.array(share) > 0.2))


def save(work):
    K = kernel(work)
    packed = {L: pack(state(np.load(work / f'model_{L}.npy'), L), 16) for L in range(1, 8)}
    nets = {L: torch_net(unpacked(packed[L]), L) for L in packed}
    q, c = takes(4, 9000)
    rates = {'takes': 4, 'miss': {key: [] for key, *_ in VOICES}, 'uneven': {key: [] for key, *_ in VOICES}, 'lost': {key: [] for key, *_ in VOICES}}
    for L, net in nets.items():
        for j, (key, *_) in enumerate(VOICES):
            e, s = np.sum([miss(a, probs(net, a, j)) for a in q[c == j]], 0)
            rates['miss'][key].append(round(float(np.sqrt(e / s)), 4))
            for name, value in zip(('uneven', 'lost'), rhythm(K, np.load(work / f'model_{L}.npy'), L, j, q[c == j])):
                rates[name][key].append(value)
    # 들려줄 소리. 새 마디가 튀어 오르기 바로 앞에서 멈춘다. 층이 모자란 모델과 넉넉한 모델의 차이가 또렷한 자리를 고른다
    show = []
    for j, (key, name, hz, *_) in enumerate(VOICES):
        need, best = 5 + j, None
        for a in q[c == j]:
            x, few, enough = decode(a), probs(nets[need - 1], a, j) @ decode(np.arange(Q)), probs(nets[need], a, j) @ decode(np.arange(Q))
            for i in range(400, 5000):
                if x[i + 1] - x[i] > 0.75 * np.diff(x).max() and abs(x[i]) < 0.03:
                    gain = abs(x[i + 1] - few[i]) - 3 * abs(x[i + 1] - enough[i])
                    if best is None or gain > best[0]:
                        best = (gain, a, i, round(float(x[i + 1]), 3), round(float(few[i]), 3), round(float(enough[i]), 3))
        print(name, '멈추는 자리', best[2], '진짜 다음 점', best[3], f'층 {need - 1}개가 내다본 값', best[4], f'층 {need}개', best[5])
        show.append({'key': key, 'name': name, 'period': round(RATE / hz), 'end': best[2], 'data': base64.b64encode(best[1].tobytes()).decode()})
    SIM.mkdir(parents=True, exist_ok=True)
    for name, d in (('models', packed), ('voices', show), ('rates', rates)):
        (SIM / f'{name}.json').write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
        print(name, f'{(SIM / f"{name}.json").stat().st_size / 1024:.0f} KB')
    print(json.dumps(rates))


def ref():
    """화면의 모델이 PyTorch 와 같은 값을 내는지 볼 기준. 들려준 256점의 마지막 여덟 자리에서 확률로 평균한 값과 가장 큰 확률"""
    packed, show = json.loads((SIM / 'models.json').read_text()), json.loads((SIM / 'voices.json').read_text())
    out = {}
    for L, d in packed.items():
        net = torch_net(unpacked(d), int(L))
        for j, v in enumerate(show):
            q = np.frombuffer(base64.b64decode(v['data']), np.uint8)[v['end'] + 1 - 256:v['end'] + 1]
            p = probs(net, q, j)[-8:]
            out[f'{v["key"]}-{L}'] = {'mean': [round(float(a), 7) for a in p @ decode(np.arange(Q))], 'top': [round(float(a), 7) for a in p.max(1)]}
    (TESTS / 'wavenet.json').write_text(json.dumps(out, separators=(',', ':')))
    print('tests/fixtures/wavenet.json', len(out))


if __name__ == '__main__':
    work, what = pathlib.Path(sys.argv[1]).resolve(), sys.argv[2]
    if what == 'check':
        check(kernel(work))
    if what == 'learn':
        K = kernel(work)
        for L in map(int, sys.argv[3:]):
            t = time.time()
            w, curve = learn(K, L)
            np.save(work / f'model_{L}.npy', w)
            print(f'층 {L}개, 앞의 {2 ** L}점', '100걸음마다의 손실', [round(float(a), 2) for a in curve[::4]], f'{time.time() - t:.0f}초', flush=True)
    if what == 'save':
        save(work)
    if what == 'ref':
        ref()
