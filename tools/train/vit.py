"""조각을 한 줄로 읽는 작은 비전 트랜스포머(src/worlds/pull)를 배우게 하고 잰다. ViT 편이 쓰고, 마스크 오토인코더 편이 이어받는다.

    P=/home/user/ml-env/root/envs/ml/bin/python;  OMP_NUM_THREADS=1 $P tools/train/vit.py main  mnist.npz <중간 결과 폴더> --epochs 12   # 화면의 두 모델 (nowhere 는 --epochs 24 --only nowhere)
    … vit.py few   mnist.npz <폴더>      # 그림 수에 따른 정답률 (ViT 와 CNN 편의 CNN)
    … vit.py cuts  mnist.npz <폴더>      # 조각 크기에 따른 정답률
    … vit.py export mnist.npz <폴더>     # 화면용 가중치, measured.ts, tests/fixtures/vit.json (measured.ts 만 다시 쓰려면 publish)

모델: 28×28 그림을 side×side 칸 조각으로 잘라(기본 7칸, 열여섯 장) 조각마다 숫자 d 개로 바꾸고, 맨 앞에 ‘답 칸’ 하나를 붙여 트랜스포머 인코더에 넣는다.
      층 3, 머리 4, d 48, 가운데 층 96. 층 정규화를 먼저 한다. 답 칸의 마지막 숫자로 0…9 의 점수를 낸다.
      where 가 참이면 자리마다 배운 숫자(자리 번호)를 더하고, 거짓이면 더하지 않는다. 나머지는 똑같다.
      앞뒤 층의 이름과 모양은 tools/train/story_bert.py 의 Bert 와 같다.
자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 읽는 법과 그림 비틀기는 digits.py, 비튼 그림을 담아 두는 법은 mobilenet.py 의 것을 쓴다.
"""
import argparse, base64, ctypes, hashlib, json, pathlib, subprocess, sys, tempfile, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from export_weights import pack, unpacked
from mobilenet import tensors

ROOT = pathlib.Path(__file__).resolve().parents[2]
torch.set_num_threads(1)


# ---------- 모델 ----------
def cut(x, side):
    """[장, 784] → [장, 조각, side²]. 왼쪽 위부터 오른쪽으로, 다음 줄로"""
    g = 28 // side
    return x.view(len(x), g, side, g, side).transpose(2, 3).reshape(len(x), g * g, side * side)


class Block(nn.Module):
    def __init__(s, d, heads, wide):
        super().__init__()
        s.heads, s.ln1, s.ln2 = heads, nn.LayerNorm(d), nn.LayerNorm(d)
        s.qkv, s.out, s.up, s.down = nn.Linear(d, 3 * d), nn.Linear(d, d), nn.Linear(d, wide), nn.Linear(wide, d)

    def forward(s, x, look=None):
        B, N, d = x.shape
        q, k, v = s.qkv(s.ln1(x)).view(B, N, 3, s.heads, d // s.heads).permute(2, 0, 3, 1, 4)
        if look is None: y = F.scaled_dot_product_attention(q, k, v)
        else:
            a = (q @ k.transpose(-1, -2) / (d // s.heads) ** .5).softmax(-1); look.append(a); y = a @ v
        x = x + s.out(y.transpose(1, 2).reshape(B, N, d))
        return x + s.down(F.gelu(s.up(s.ln2(x)), approximate='tanh'))


class Vit(nn.Module):
    def __init__(s, side=7, where=True, d=48, layers=3, heads=4, wide=96):
        super().__init__()
        s.side, s.where, n = side, where, (28 // side) ** 2
        s.cut, s.cls = nn.Linear(side * side, d), nn.Parameter(torch.randn(d) * .02)
        if where: s.wpe = nn.Parameter(torch.randn(n, d) * .02)
        s.h, s.ln, s.head = nn.ModuleList(Block(d, heads, wide) for _ in range(layers)), nn.LayerNorm(d), nn.Linear(d, 10)

    def forward(s, x, keep=None, look=None, order=None):
        """x [장, 784] 0…1. keep [장, 남길 수]: 남길 조각의 번호. order [장, 조각]: 자리마다 어느 조각을 놓을지"""
        t = cut(x, s.side)
        if order is not None: t = t.gather(1, order[..., None].expand(-1, -1, t.shape[-1]))
        z = s.cut(t)
        if s.where: z = z + s.wpe
        if keep is not None: z = z.gather(1, keep[..., None].expand(-1, -1, z.shape[-1]))
        z = torch.cat([s.cls.expand(len(z), 1, -1), z], 1)
        for b in s.h: z = b(z, look)
        return s.head(s.ln(z[:, 0]))


class Cnn(nn.Module):
    """CNN 편의 신경망과 같은 모양 (digits.py 의 Cnn). 여기서는 [장, 784] 를 받는다"""
    def __init__(s):
        super().__init__()
        s.conv1, s.conv2, s.fc1, s.fc2 = nn.Conv2d(1, 8, 3, padding=1), nn.Conv2d(8, 16, 3, padding=1), nn.Linear(784, 32), nn.Linear(32, 10)

    def forward(s, x):
        x = F.max_pool2d(F.relu(s.conv1(x.view(-1, 1, 28, 28))), 2)
        return s.fc2(F.relu(s.fc1(F.max_pool2d(F.relu(s.conv2(x)), 2).flatten(1))))


def names(m):
    """화면(vit.ts)이 쓰는 이름과 모양으로. w 는 모두 [들어오는 수, 나가는 수]"""
    out = {}
    for k, v in m.state_dict().items():
        p, _, kind = k.rpartition('.')
        if 'ln' in p or not p: out[k] = v
        else: out[f'{p}.{kind[0]}'] = v.T.contiguous() if kind == 'weight' else v
    return out


def restore(m, packed):
    """줄여서 저장한 가중치를 되돌려 넣는다"""
    get = unpacked(packed); m.load_state_dict({k: torch.tensor(np.array(get[k] if k in get else (lambda v: v.T if k.endswith('weight') else v)(get[f"{k.rpartition('.')[0]}.{k.rpartition('.')[2][0]}"]))) for k in m.state_dict()})
    return m.eval()


# ---------- 재기 ----------
@torch.no_grad()
def right(m, X, Y, **o):
    """X 는 [장, 28, 28] 정수. o 의 값은 그림 수만큼 있는 텐서"""
    m.eval()
    r = torch.cat([m(X[i:i + 500].reshape(-1, 784).float() / 255, **{k: v[i:i + 500] for k, v in o.items()}).argmax(1) for i in range(0, len(X), 500)]).eq(Y).float().mean()
    m.train(); return float(r)


def flat(m):
    """가중치를 vit_kernel.c 가 읽는 한 줄로"""
    q = names(m); return np.concatenate([q[k].detach().numpy().astype(np.float32).reshape(-1) for k in ORDER(m)])


def load(m, line):
    """한 줄을 다시 모델에 넣는다"""
    at, sd = 0, m.state_dict()
    for k in ORDER(m):
        p, _, kind = k.rpartition('.'); key = k if k in sd else f"{p}.{'weight' if kind == 'w' else 'bias'}"; v = sd[key]; n = v.numel()
        q = torch.tensor(np.array(line[at:at + n])); at += n
        v.copy_(q.view(v.shape[1], v.shape[0]).T if kind == 'w' else q.view(v.shape))
    return m


def ORDER(m):
    return ['cut.w', 'cut.b', 'cls'] + (['wpe'] if m.where else []) + [f'h.{l}.{k}' for l in range(len(m.h)) for k in ('ln1.weight', 'ln1.bias', 'qkv.w', 'qkv.b', 'out.w', 'out.b', 'ln2.weight', 'ln2.bias', 'up.w', 'up.b', 'down.w', 'down.b')] + ['ln.weight', 'ln.bias', 'head.w', 'head.b']


# ---------- 빠른 판 (vit_kernel.c) ----------
def kernel():
    here = pathlib.Path(__file__).resolve().parent / 'vit_kernel.c'; so = pathlib.Path(tempfile.gettempdir()) / f'vit_kernel_{hashlib.sha1(here.read_bytes()).hexdigest()[:10]}.so'
    if not so.exists(): subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-mprefer-vector-width=512', '-shared', '-fPIC', str(here), '-o', str(so), '-lmvec', '-lm'], check=True)
    c = ctypes.CDLL(str(so)); c.grad.restype = c.train.restype = ctypes.c_float; return c


class Fast:
    """Vit 하나를 빠른 판으로 가르치고 잰다. 다 배우면 .net() 이 PyTorch 모델을 돌려준다"""
    def __init__(s, m):
        s.m, s.k = m, kernel(); b = m.h[0]
        s.cfg = (ctypes.c_int * 7)(m.side, (28 // m.side) ** 2, len(m.cls), len(m.h), b.heads, b.up.out_features, int(m.where))
        s.p = flat(m); s.m1, s.m2, s.at, s.seed = np.zeros_like(s.p), np.zeros_like(s.p), 0, ctypes.c_ulonglong(0x9E3779B97F4A7C15)
        s.n = s.cfg[1]

    ptr = staticmethod(lambda a: ctypes.c_void_p(a.ctypes.data))

    def net(s): return load(s.m, s.p).eval()

    def grad(s, X, Y, keep):
        g, keep = np.zeros_like(s.p), keep.astype(np.uint8); X, Y = np.ascontiguousarray(X), Y.astype(np.uint8)
        return s.k.grad(s.cfg, s.ptr(s.p), s.ptr(g), ctypes.c_long(len(g)), s.ptr(X), s.ptr(Y), len(Y), s.ptr(keep), keep.shape[1]), g

    def train(s, X, Y, idx, lr, decay=.02, out=False):
        """X [장, 28, 28] 정수, idx [걸음, 묶음] 그림 번호, lr [걸음]"""
        assert X.dtype == np.uint8 and X.flags['C_CONTIGUOUS']; Y, idx, lr = Y.astype(np.uint8), np.ascontiguousarray(idx, np.int32), np.asarray(lr, np.float32)
        L = s.k.train(s.cfg, s.ptr(s.p), s.ptr(s.m1), s.ptr(s.m2), ctypes.c_long(len(s.p)), ctypes.c_long(s.at), s.ptr(X), s.ptr(Y), s.ptr(idx), idx.shape[1], len(idx), s.ptr(lr), ctypes.c_float(decay), int(out), ctypes.byref(s.seed))
        s.at += len(idx); return L

    def scores(s, X, slot=None, tile=None):
        """점수 [장, 10]. slot 은 넣을 자리, tile 은 그 자리에 놓인 조각 (둘 다 [장, 넣을 수]). 주지 않으면 모두 제자리"""
        X = np.ascontiguousarray(X); all = np.tile(np.arange(s.n, dtype=np.uint8), (len(X), 1)); slot = all if slot is None else np.ascontiguousarray(slot, np.uint8); tile = slot if tile is None else np.ascontiguousarray(tile, np.uint8)
        out = np.zeros((len(X), 10), np.float32); s.k.scores(s.cfg, s.ptr(s.p), s.ptr(X), len(X), s.ptr(slot), s.ptr(tile), slot.shape[1], s.ptr(out)); return out

    def right(s, X, Y, **o): return float((s.scores(X, **o).argmax(1) == Y).mean())


def curve(steps, lr, warm=.1):
    """천천히 올렸다가 코사인으로 내린다"""
    t = (np.arange(steps) + 1) / steps
    return np.where(t < warm, lr * t / warm, lr * (.01 + .99 * .5 * (1 + np.cos(np.pi * (t - warm) / (1 - warm)))))


def check(T):
    """빠른 판의 기울기와 점수가 PyTorch 와 같은지"""
    x, Y, *_ = T
    for side, where in ((7, True), (7, False), (4, True)):
        torch.manual_seed(1); m = Vit(side, where); f = Fast(m); g0 = np.random.default_rng(0); n = (28 // side) ** 2
        X, y = np.array(x[:16]), Y[:16]; keep = np.stack([g0.permutation(n)[:n - 3] for _ in range(16)])
        loss = F.cross_entropy(m(torch.tensor(X).reshape(16, -1).float() / 255, torch.tensor(keep)), y); loss.backward()
        q = Vit(side, where); q.load_state_dict({k: p.grad for k, p in m.named_parameters()}); g = flat(q)
        L, h = f.grad(X, y.numpy(), keep); s = f.scores(X, keep)
        with torch.no_grad(): t = m(torch.tensor(X).reshape(16, -1).float() / 255, torch.tensor(keep)).numpy()
        print(f'조각 {n}, 자리 번호 {where}: 손실 {float(loss):.6f} {L:.6f}, 기울기의 가장 큰 차이 {abs(g - h).max():.1e} (가장 큰 기울기 {abs(g).max():.2f}), 점수의 차이 {abs(s - t).max():.1e}')


# ---------- 화면의 두 모델 ----------
def main(T, tmp, epochs, lr, tag, only):
    """비튼 그림 네 벌을 바퀴마다 돌려 쓴다. 절반의 묶음에서는 조각을 여덟에서 열다섯 장만 남긴다 (조각을 뺀 줄도 읽을 줄 알게)"""
    x, Y, Xs, Ys, views, Xw = T; Xs, Xw, Y, Ys, bs, n = Xs[:, 0].numpy(), Xw[:, 0].numpy(), Y.numpy(), Ys.numpy(), 128, len(Y) // 128
    for where in (True, False):
        name = ('vit' if where else 'nowhere') + tag
        if (only and only != name) or (tmp / f'{name}.npy').exists(): continue
        torch.manual_seed(109); f, rate, t0 = Fast(Vit(where=where)), curve(epochs * n, lr), time.time()
        for ep in range(epochs):
            c0 = time.process_time(); idx = np.random.default_rng(ep).permutation(len(Y))[:n * bs].reshape(n, bs)
            L = f.train(views[ep % 4], Y, idx, rate[ep * n:(ep + 1) * n], out=True); c1 = time.process_time()
            print(f'  {name} {ep + 1}번째 바퀴  손실 {L:.4f}  시험 {f.right(Xs, Ys):.4f}  비튼 시험 {f.right(Xw, Ys):.4f}  {time.time() - t0:.0f}초 (바퀴마다 {c1 - c0:.0f}초 계산)', flush=True)
            np.save(tmp / f'{name}.part.npy', f.p)
        (tmp / f'{name}.part.npy').rename(tmp / f'{name}.npy'); print(name, '끝', flush=True)


# ---------- 그림 수에 따른 정답률 ----------
SIZES = {100: 300, 1000: 600, 10000: 1200, 60000: 1404}   # 그림 수: 걸음 수 (한 걸음에 128장, 100장일 때는 100장). 6만 장은 세 바퀴
KEEP = lambda f: json.loads(f.read_text()) if f.exists() else {}


def pick(Y, n, seed):
    """숫자마다 같은 수로 n 장"""
    r = np.random.default_rng(seed); return np.arange(len(Y)) if n == len(Y) else np.sort(np.concatenate([r.permutation(np.flatnonzero(Y == d))[:n // 10] for d in range(10)]))


def few(T, tmp, lr, kinds, seeds, sizes):
    """원래 그림만으로, 같은 그림과 같은 걸음 수로 처음부터 가르친다"""
    x, Y, Xs, Ys, *_ = T; Xs, Y, Ys, out = Xs[:, 0].numpy(), Y.numpy(), Ys.numpy(), tmp / 'few.json'
    for seed in seeds:
        for n in sizes:
            for kind in kinds:
                key = f'{kind} {n} {seed}' + ('' if lr == 2e-3 else f' {lr}')
                if key in KEEP(out): continue
                at, steps, bs, t0 = pick(Y, n, seed), SIZES[n], min(n, 128), time.process_time(); r = np.random.default_rng(100 + seed); torch.manual_seed(seed)
                idx = np.concatenate([r.permutation(len(at))[:len(at) // bs * bs] for _ in range(steps * bs // (len(at) // bs * bs) + 1)])[:steps * bs].reshape(steps, bs); X, y, rate = np.ascontiguousarray(x[at]), Y[at], curve(steps, lr)
                if kind == 'vit': f = Fast(Vit()); f.train(X, y, idx, rate); score = f.right(Xs, Ys)
                else:
                    m = Cnn(); opt = torch.optim.AdamW(m.parameters(), lr=lr, weight_decay=.02); XX, yy = torch.tensor(X).reshape(-1, 784), torch.tensor(y)
                    for i in range(steps):
                        for q in opt.param_groups: q['lr'] = float(rate[i])
                        j = torch.from_numpy(idx[i]); loss = F.cross_entropy(m(XX[j].float() / 255), yy[j]); opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1); opt.step()
                    score = right(m, torch.tensor(Xs), torch.tensor(Ys))
                d = KEEP(out); d[key] = round(score, 4); out.write_text(json.dumps(d)); print(key, round(score, 4), f'{time.process_time() - t0:.0f}초 계산', flush=True)


def cuts(T, tmp, seeds, sides, epochs=3):
    """조각의 크기만 바꾸어 6만 장으로 처음부터. 원래 그림만 쓴다"""
    x, Y, Xs, Ys, *_ = T; Xs, Y, Ys, out, n = Xs[:, 0].numpy(), Y.numpy(), Ys.numpy(), tmp / 'cuts.json', len(Y) // 128
    x = np.ascontiguousarray(x)
    for seed in seeds:
        for side in sides:
            key = f'{side} {seed}'
            if key in KEEP(out): continue
            t0 = time.process_time(); torch.manual_seed(seed); f = Fast(Vit(side)); rate = curve(epochs * n, 2e-3)
            for ep in range(epochs): f.train(x, Y, np.random.default_rng([seed, ep]).permutation(len(Y))[:n * 128].reshape(n, 128), rate[ep * n:(ep + 1) * n])
            d = KEEP(out); d[key] = round(f.right(Xs, Ys), 4); out.write_text(json.dumps(d)); print('한 변', side, '씨앗', seed, d[key], f'{time.process_time() - t0:.0f}초 계산', flush=True)


# ---------- 재고 내보내기 ----------
def moved(n, m, count, r):
    """그림마다 자리 m 개를 골라 그 자리의 조각이 모두 제자리를 떠나게 섞은 것 [count, n]"""
    out = np.tile(np.arange(n), (count, 1))
    for i in range(count if m else 0):
        s = r.permutation(n)[:m]
        while True:
            q = r.permutation(s)
            if (q != s).all(): break
        out[i, s] = q
    return out


def export(T, tmp, tag):
    """가중치를 8비트로 줄여 적고, 줄인 가중치로 시험 그림 1만 장에서 잰다"""
    _, _, Xs, Ys, _, Xw = T; Xs, Xw, Ys = Xs[:, 0].numpy(), Xw[:, 0].numpy(), Ys.numpy(); here, got, n = ROOT / 'src/worlds/pull', {}, 16
    r = np.random.default_rng(5); order, keep = r.permutation(n), np.sort(r.permutation(n)[:9]); pics = torch.tensor(Xs[:3]).reshape(3, 784).float() / 255
    fix = {'images': [base64.b64encode(Xs[i].tobytes()).decode() for i in range(3)], 'order': order.tolist(), 'keep': keep.tolist()}
    at = np.stack(np.meshgrid(range(4), range(4), indexing='ij'), -1).reshape(-1, 2); gap = abs(at[:, None] - at[None]).max(-1); far, other = torch.tensor(gap > 1).float(), torch.tensor(gap > 0).float()
    for name, where in (('vit', True), ('nowhere', False)):
        f = tmp / f'{name}{tag}.npy'; f = f if f.exists() else tmp / f'{name}{tag}.part.npy'
        m = load(Vit(where=where), np.load(f)); full = Fast(m).right(Xs, Ys); q = pack(names(m)); (here / f'{name}.json').write_text(json.dumps(q, separators=(',', ':')))
        m = restore(Vit(where=where), q); k = Fast(m); r = np.random.default_rng(7); seat = np.tile(np.arange(n), (len(Ys), 1)); look = []
        with torch.no_grad(): m(torch.tensor(Xs[:1000]).reshape(-1, 784).float() / 255, look=look)
        got[name] = {'params': sum(v.numel() for v in m.state_dict().values()), 'test': round(k.right(Xs, Ys), 4), 'full': round(full, 4), 'warped': round(k.right(Xw, Ys), 4),
                     'moved': [None if c == 1 else round(k.right(Xs, Ys, slot=seat, tile=moved(n, c, len(Ys), r)), 4) for c in range(n + 1)],
                     'out': [round(k.right(Xs, Ys, slot=np.stack([r.permutation(n)[:n - c] for _ in Ys])), 4) for c in range(n)],
                     'far': [[round(float((a[:, h, 1:, 1:] * far).sum() / (a[:, h, 1:, 1:] * other).sum()), 3) for h in range(4)] for a in look]}
        o, kk, look, say = torch.tensor(order).expand(3, n), torch.tensor(keep).expand(3, 9), [], lambda t: t.detach().numpy().astype(float).round(5).tolist()
        fix[name] = {'plain': say(m(pics, look=look)), 'mixed': say(m(pics, order=o)), 'part': say(m(pics, keep=kk)), 'both': say(m(pics, order=o, keep=kk)), 'attn': say(look[1][0, 2])}
        print(name, json.dumps(got[name]), flush=True)
    (ROOT / 'tests/fixtures/vit.json').write_text(json.dumps(fix, separators=(',', ':')))
    (tmp / f'got{tag}.json').write_text(json.dumps(got)); publish(tmp, tag)


def publish(tmp, tag):
    """재어 둔 것을 모아 measured.ts 로 적는다"""
    got, F, C = KEEP(tmp / f'got{tag}.json'), KEEP(tmp / 'few.json'), KEEP(tmp / 'cuts.json')
    mean = lambda d, *head: round(float(np.mean([v for k, v in d.items() if k.split()[:len(head)] == [str(h) for h in head] and len(k.split()) == len(head) + 1])), 4)
    ns, sides = [v for v in SIZES if f'cnn {v} 0' in F and f'vit {v} 0' in F], [v for v in (14, 7, 4) if f'{v} 0' in C]
    got['few'] = {'n': ns, 'vit': [mean(F, 'vit', v) for v in ns], 'cnn': [mean(F, 'cnn', v) for v in ns]}
    got['cuts'] = [{'side': v, 'patches': (28 // v) ** 2, 'pairs': ((28 // v) ** 2 + 1) ** 2, 'acc': mean(C, v)} for v in sides]
    (ROOT / 'src/worlds/pull/measured.ts').write_text("""/*
  작은 ViT 를 배우지 않은 시험 그림 1만 장에서 재어 둔 값. tools/train/vit.py export 가 쓴다. 손으로 고치지 않는다.
    vit, nowhere  화면의 두 모델. 8비트로 줄인 가중치로 쟀다(full 은 줄이기 전, warped 는 비튼 시험 그림)
      moved[m]  그림마다 아무 조각이나 m 장이 제자리를 떠나게 섞었을 때의 정답률. 한 장만 옮길 수는 없어 null
      out[m]    아무 조각이나 m 장 뺐을 때의 정답률
      far[층][머리]  조각이 다른 조각을 본 몫 가운데 이웃(둘레 여덟)이 아닌 조각에 간 몫. 시험 그림 1천 장
    few   원래 그림 n 장으로 처음부터 배웠을 때의 정답률. 씨앗마다 재어 평균 냈다. cnn 은 CNN 편과 같은 모양
    cuts  조각 크기만 바꾸어 6만 장을 세 바퀴 배웠을 때. pairs 는 답 칸까지 서로 보는 짝의 수
*/
export const MEASURED = {
""" + ',\n'.join(f'\t{k}: ' + json.dumps(v).replace('"', '') for k, v in got.items()) + '\n};\n')


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('do'); a.add_argument('mnist'); a.add_argument('tmp', type=pathlib.Path)
    a.add_argument('--epochs', type=int, default=8); a.add_argument('--lr', type=float, default=2e-3); a.add_argument('--tag', default=''); a.add_argument('--only', default='')
    a.add_argument('--kinds', nargs='+', default=['vit', 'cnn']); a.add_argument('--seeds', nargs='+', type=int, default=[0, 1, 2]); a.add_argument('--sizes', nargs='+', type=int, default=list(SIZES)); a.add_argument('--sides', nargs='+', type=int, default=[14, 7, 4])
    a = a.parse_args(); a.tmp.mkdir(parents=True, exist_ok=True)
    if a.do == 'publish': publish(a.tmp, a.tag); sys.exit()
    T = tensors(a.mnist, a.tmp)
    if a.do == 'check': check(T)
    if a.do == 'main': main(T, a.tmp, a.epochs, a.lr, a.tag, a.only)
    if a.do == 'few': few(T, a.tmp, a.lr, a.kinds, a.seeds, a.sizes)
    if a.do == 'cuts': cuts(T, a.tmp, a.seeds, a.sides)
    if a.do == 'export': export(T, a.tmp, a.tag)
