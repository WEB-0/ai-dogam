"""손글씨를 숫자 몇 개로 줄였다가 되살리는 신경망. 139번 오토인코더와 140번 VAE 의 가중치를 배우고 잰다. 층은 src/worlds/restore/net.ts 와 똑같다.

    P=/받아_둔_곳/mnist.npz
    python tools/train/restore.py $P ae 32       # 가운데 숫자 32개짜리를 배워 ae32.json 으로. 2, 4, 8, 16, 32 를 하나씩 (저마다 CPU 3분 안쪽)
    python tools/train/restore.py $P ae 2 5      # 씨앗 5로 배운다. 이미 있는 파일보다 배운 그림을 덜 틀리게 되살릴 때만 바꾸어 적는다
    python tools/train/restore.py $P people      # 시험 그림에서 고른 글씨 네 장씩을 people.ts 로
    python tools/train/restore.py $P measure     # 시험 그림 1만 장으로 재어 measured.json 과 tests/restore.ref.json 으로
    python tools/train/restore.py $P vae 1       # 가운데 숫자 32개짜리 VAE 를 모으는 세기 1로 배워 vae1.json 으로. 0.3, 1, 3, 10 을 하나씩 (저마다 CPU 2분 안쪽)
    python tools/train/restore.py $P clouds      # VAE 를 재어 clouds.json 과 tests/vae.ref.json 으로

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 받는 곳은 digits.py 에 적어 두었다.

이어 쓰는 법 (141번 VQ-VAE)
    net = Net(k, give=2 * k)              # 줄이기가 평균 k개와 퍼짐 k개를 내게 한다. net.encode(x), net.decode(z)
    learn(net, loss, X)                   # loss(net, x) 만 바꾸어 준다. x 는 0…1, 되살린 그림은 torch.sigmoid(net.decode(z))
    net.grid(x), net.paint(m)             # 7×7칸 8장짜리 표까지, 표부터. 완전연결 없이 쓸 때
    save(names(net), 경로, big=BIG)       # net.ts 의 restorer() 가 읽는 꼴로 적는다
"""
import base64, json, os, pathlib, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import digits
from export_weights import save, unpacked

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/worlds/restore'
KS = (2, 4, 8, 16, 32)
MAPS, WIDE, MANY = 8, 64, 16    # 7×7 표의 장 수, 완전연결의 폭, 되살리는 합성곱의 장 수
BIG = 4096                      # 이보다 큰 가중치만 8비트로 (나머지는 16비트)
FORCE = (0.3, 1, 3, 10)    # 140번 VAE 를 모으는 세기. 0은 ae32.json 이 맡는다
# 숫자마다 네 장. MNIST 시험 그림의 번호. 글씨 버릇이 눈에 띄게 다른 것으로 손수 골랐다
PEOPLE = {0: (7161, 608, 9439, 4617), 1: (3132, 5970, 7869, 9336), 2: (1177, 4506, 4187, 6132), 3: (1923, 6075, 4796, 9670), 4: (5559, 9928, 2375, 5631),
          5: (8909, 9675, 3929, 7793), 6: (100, 2140, 3800, 7792), 7: (64, 4357, 229, 4225), 8: (3519, 6659, 7814, 2834), 9: (6039, 8949, 3459, 6081)}


class Net(nn.Module):
    def __init__(s, k, give=None):
        super().__init__()
        s.c1, s.c2 = nn.Conv2d(1, 8, 3, 2, 1), nn.Conv2d(8, MAPS, 3, 2, 1)
        s.f1, s.f2 = nn.Linear(MAPS * 49, WIDE), nn.Linear(WIDE, give or k)
        s.f3, s.f4 = nn.Linear(k, WIDE), nn.Linear(WIDE, MAPS * 49)
        s.c3, s.c4 = nn.Conv2d(MAPS, MANY, 3, 1, 1), nn.Conv2d(MANY, 4, 3, 1, 1)

    def grid(s, x): return F.relu(s.c2(F.relu(s.c1(x))))
    def encode(s, x): return s.f2(F.relu(s.f1(s.grid(x).flatten(1))))
    def paint(s, m): return F.pixel_shuffle(s.c4(F.relu(s.c3(F.interpolate(m, scale_factor=2)))), 2)
    def decode(s, z): return s.paint(F.relu(s.f4(F.relu(s.f3(z)))).reshape(-1, MAPS, 7, 7))


class Auto(nn.Module):
    """가운데 숫자마다 평균 0, 퍼짐 1 로 맞추며 배운다. 다 배우면 fold 가 그 눈금을 0…1 로 바꾸어 가중치에 녹인다"""
    def __init__(s, k):
        super().__init__()
        s.net, s.norm = Net(k), nn.BatchNorm1d(k, affine=False)

    def forward(s, x): return s.net.decode(s.norm(s.net.encode(x)))

    @torch.no_grad()
    def fold(s, X):
        s.eval()
        z = torch.cat([s.norm(s.net.encode(x)) for x in batches(X)])
        lo, hi = torch.quantile(z, .001, 0), torch.quantile(z, .999, 0)
        n, std, wide = s.net, torch.sqrt(s.norm.running_var + s.norm.eps), hi - lo
        n.f2.weight.div_((std * wide)[:, None]); n.f2.bias.sub_(s.norm.running_mean).div_(std * wide).sub_(lo / wide)
        n.f3.bias.add_(n.f3.weight @ lo); n.f3.weight.mul_(wide[None])
        return n


def ink(a): return torch.from_numpy(a).reshape(-1, 1, 28, 28).float() / 255
def batches(X, n=1000): return (ink(X[i:i + n]) for i in range(0, len(X), n))
def names(net): return {f"{k.split('.')[0]}.{'w' if k.endswith('weight') else 'b'}": v for k, v in net.state_dict().items()}


def learn(model, loss, X, epochs=14, lr=4e-3, bs=256, seed=1):
    """한 바퀴마다 6만 장을 섞어 본다. 배우는 빠르기는 천천히 올렸다가 내린다"""
    torch.set_num_threads(1); torch.manual_seed(seed); model.train()
    n = len(X) // bs; opt = torch.optim.Adam(model.parameters(), lr=lr); r = np.random.default_rng(seed); t = time.time()
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=epochs * n, pct_start=.15, final_div_factor=100)
    for ep in range(epochs):
        p, total = r.permutation(len(X)), 0.
        for i in range(n):
            l = loss(model, ink(X[p[i * bs:(i + 1) * bs]]))
            opt.zero_grad(); l.backward(); opt.step(); plan.step(); total += l.item()
        if ep % 3 == 2 or ep == epochs - 1: print(f'  {ep + 1}/{epochs}바퀴  틀린 정도 {total / n:.3f}  CPU {time.process_time():.0f}초, {time.time() - t:.0f}초', flush=True)
    return total / n


def squares(model, x): return ((torch.sigmoid(model(x)) - x) ** 2).sum((1, 2, 3)).mean()


@torch.no_grad()
def redraw(net, X): return torch.cat([torch.sigmoid(net.decode(net.encode(x))) for x in batches(X)])


def load(path, k):
    net = Net(k); w = unpacked(json.loads(pathlib.Path(path).read_text()))
    net.load_state_dict({n.replace('.w', '.weight').replace('.b', '.bias'): torch.tensor(v) for n, v in w.items()})
    return net.eval()


def miss(net, X): return float(((redraw(net, X) - ink(X)) ** 2).sum((1, 2, 3)).mean())


def make(X, k, seed):
    torch.manual_seed(seed); m = Auto(k); learn(m, squares, X, epochs=24 if k < 4 else 14, seed=seed)
    net, path = m.fold(X), OUT / f'ae{k}.json'; off = miss(net, X); was = miss(load(path, k), X) if path.exists() else float('inf')
    print(f'k={k} 씨앗 {seed}: 배운 그림에서 틀린 정도 {off:.2f} (앞서 적은 것 {was:.2f})', flush=True)
    if off < was: save(names(net), path, big=BIG)


def people(Xs, Ys):
    at = [i for d in range(10) for i in PEOPLE[d]]
    assert all(Ys[i] == d for d in range(10) for i in PEOPLE[d])
    q = digits.four_bits(Xs[at]).reshape(-1)
    (OUT / 'people.ts').write_text(f"""/*
  저마다 다르게 쓴 손글씨 숫자. 0부터 9까지 네 장씩 28×28칸 40장이고, 4비트로 줄여 두 칸을 한 바이트에 묶었다. 푸는 일은 sheets.ts 의 people() 이 한다.
  출처: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 이 파일도 같은 조건으로 나눈다. tools/train/restore.py 가 시험 그림에서 만들었다.
*/
export const PEOPLE = '{base64.b64encode((q[0::2] << 4 | q[1::2]).tobytes()).decode()}';
""", encoding='utf-8')


@torch.no_grad()
def measure(X, Y, Xs, Ys):
    """시험 그림 1만 장으로 잰다.
    gap 칸마다 짙기가 다른 만큼을 제곱한 평균,  cells 짙기가 절반 넘게 다른 칸의 수,  read CNN 이 제 숫자로 읽은 비율,  nine 4 가운데 9로 읽힌 비율,
    habit 같은 숫자를 쓴 두 장이 서로 다른 칸이 원래의 몇 배인가,  stray 무작위 값에서 나온 그림이 가장 가까운 배운 그림에서 떨어진 거리(제곱)가 되살린 그림의 몇 배인가"""
    cnn = digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))
    x = ink(Xs).flatten(1); y = torch.tensor(Ys); r = np.random.default_rng(0); known = ink(X[:20000]).flatten(1)
    pairs = np.concatenate([np.stack([r.permutation(np.flatnonzero(Ys == d))[:800], r.permutation(np.flatnonzero(Ys == d))[:800]], 1) for d in range(10)])
    pairs = torch.tensor(pairs[pairs[:, 0] != pairs[:, 1]])
    apart = lambda a: float(((a[pairs[:, 0]] - a[pairs[:, 1]]).abs() > .5).sum(1).float().mean())
    near = lambda a: float(torch.cdist(a[:300], known).min(1)[0].pow(2).mean())
    def look(o):
        p = torch.cat([cnn(b.reshape(-1, 1, 28, 28)).argmax(1) for b in o.split(1000)])
        return dict(gap=round(float(((o - x) ** 2).mean()), 5), cells=round(float(((o - x).abs() > .5).sum(1).float().mean()), 1), read=round(float(p.eq(y).float().mean()), 4),
                    nine=round(float(p[y == 4].eq(9).float().mean()), 4), habit=round(apart(o) / apart(x), 4))
    a = X.reshape(-1, 784).astype(np.float32) / 255; mean = a.mean(0); _, V = np.linalg.eigh(np.cov(a.T).astype(np.float64)); V = V[:, ::-1].astype(np.float32).copy()
    got = {'n': len(Xs), 'original': {'apart': round(apart(x), 1), 'read': look(x)['read']}, 'ae': {}, 'pca': {}}; ref = {}
    q = digits.four_bits(Xs[[0, 1, 2]]).reshape(3, -1)
    for k in KS:
        net = load(OUT / f'ae{k}.json', k); o = redraw(net, Xs).flatten(1)
        dice = torch.sigmoid(net.decode(torch.from_numpy(np.random.default_rng(1).random((300, k)).astype(np.float32)))).flatten(1)
        got['ae'][k] = {**look(o), 'stray': round(near(dice) / near(o), 2)}
        B = torch.from_numpy(V[:, :k]); m = torch.from_numpy(mean); got['pca'][k] = look(((x - m) @ B @ B.T + m).clamp(0, 1))
        z = net.encode(torch.from_numpy(q.astype(np.float32) / 15).reshape(-1, 1, 28, 28)); o = torch.sigmoid(net.decode(z)).flatten(1)
        ref[k] = {'z': np.round(z.numpy(), 5).tolist(), 'out': np.round(o.numpy()[:, 200:584:7], 5).tolist()}
        print(k, 'AE', got['ae'][k], 'PCA', got['pca'][k], flush=True)
    (OUT / 'measured.json').write_text(json.dumps(got, separators=(',', ':')) + '\n')
    (ROOT / 'tests/restore.ref.json').write_text(json.dumps({'img': [''.join(f'{v:x}' for v in a) for a in q], 'ae': ref}, separators=(',', ':')) + '\n')


# ---------- 140번 VAE ----------
def gather(beta, warm=700):
    """VAE 의 틀린 정도. 그림 한 장을 자리 하나가 아니라 구름(평균 m, 퍼짐 e^(l/2))으로 줄이고, 구름에서 아무 데나 뽑은 자리에서 되살린다.
    구름마다 평균 0, 퍼짐 1인 구름에서 벗어난 만큼(쿨백-라이블러 발산)을 beta 배 해 더한다. 처음 warm 걸음(세 바퀴) 동안은 0에서 beta 까지 천천히 올린다.
    처음부터 세게 모으면 되살리는 쪽이 가운데 숫자를 무시하는 데 굳어 버린다"""
    def loss(net, x):
        loss.t += 1; b = beta * min(1, loss.t / warm)
        m, l = net.encode(x).chunk(2, 1); l = l.clamp(-12, 8); z = m + torch.exp(l / 2) * torch.randn_like(m)
        return (((torch.sigmoid(net.decode(z)) - x) ** 2).sum((1, 2, 3)) + b * .5 * (m * m + l.exp() - 1 - l).sum(1)).mean()
    loss.t = 0
    return loss


def cloudy(path): net = Net(32, give=64); w = unpacked(json.loads(pathlib.Path(path).read_text())); net.load_state_dict({n.replace('.w', '.weight').replace('.b', '.bias'): torch.tensor(v) for n, v in w.items()}); return net.eval()


def make_vae(X, beta, seed):
    torch.manual_seed(seed); net = Net(32, give=64); learn(net, gather(beta), X, epochs=14 if beta < 3 else 10 if beta < 10 else 8, seed=seed); save(names(net), OUT / f'vae{beta:g}.json', big=BIG)


@torch.no_grad()
def clouds(X, Xs, Ys):
    """세기마다 시험 그림 1만 장과, 무작위로 짚은 1만 자리에서 잰다. 무작위 자리는 가운데 숫자마다 평균 0, 퍼짐 1인 정규분포에서 뽑는다(오토인코더는 배운 그림에서 나온 평균과 퍼짐에 맞춘다).
    read 되살린 그림을 CNN 이 제 숫자로 읽은 비율,  cells 되살린 그림에서 짙기가 절반 넘게 달라진 칸의 수,  far 구름이 벗어난 만큼의 평균,
    same 무작위로 짚은 그림을 CNN 과 완전연결 신경망이 같은 숫자로 읽은 비율,  apart 무작위로 짚은 두 장이 서로 다른 칸의 수,
    cover 무작위로 짚은 2천 자리 가운데 배운 글씨 6만 장의 구름이 하나라도 덮은 몫. 구름에서 뽑은 자리의 95%가 드는 둘레까지를 구름으로 본다(자유도 32인 카이제곱 분포),
    used 쓰는 숫자의 번호. 많이 쓰는 것부터. 배운 그림마다 구름의 평균이 달라지는(분산이 0.01을 넘는) 숫자다.  mean, std 오토인코더의 가운데 숫자가 배운 그림에서 퍼진 평균과 퍼짐"""
    cnn = digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text())); mlp = digits.restore(digits.Mlp(), json.loads((ROOT / 'src/worlds/digits/mlp.json').read_text()))
    says = lambda m, o: torch.cat([m(b.reshape(-1, 1, 28, 28)).argmax(1) for b in o.split(1000)]); same = lambda o: round(float(says(cnn, o).eq(says(mlp, o)).float().mean()), 4)
    draw = lambda net, z: torch.cat([torch.sigmoid(net.decode(c)) for c in z.split(1000)]).flatten(1); y = torch.tensor(Ys); x = ink(Xs).flatten(1); n = len(Xs)
    q = digits.four_bits(Xs[[0, 1, 2]]).reshape(3, -1); three = torch.from_numpy(q.astype(np.float32) / 15).reshape(-1, 1, 28, 28); ref = {}
    got = {'n': n, 'same': same(x), 'narrow': {}, 'net': {}}
    def dice(k, seed=1): return torch.from_numpy(np.random.default_rng(seed).standard_normal((n, k)).astype(np.float32))
    def rows(o, back, far): return dict(read=round(float(says(cnn, back).eq(y).float().mean()), 4), cells=round(float(((back - x).abs() > .5).sum(1).float().mean()), 1), far=far, same=same(o), apart=round(float(((o[::2] - o[1::2]).abs() > .5).sum(1).float().mean()), 1))
    for k in KS:
        net = load(OUT / f'ae{k}.json', k); z = torch.cat([net.encode(b) for b in batches(X)]); m, s = z.mean(0), z.std(0); o = draw(net, dice(k) * s + m); got['narrow'][k] = same(o)
        if k == 32: got['net']['0'] = {**rows(o, redraw(net, Xs).flatten(1), None), 'cover': 0, 'used': list(range(32)), 'mean': np.round(m.numpy(), 5).tolist(), 'std': np.round(s.numpy(), 5).tolist()}
    for beta in FORCE:
        net = cloudy(OUT / f'vae{beta:g}.json'); h = torch.cat([net.encode(b) for b in batches(Xs)]); m, l = h.chunk(2, 1); d = .5 * (m * m + l.exp() - 1 - l)
        M, S = torch.cat([net.encode(b) for b in batches(X)]).chunk(2, 1); w = torch.exp(-S); at = dice(32)[:2000]; u = M.var(0); used = [int(j) for j in u.argsort(descending=True) if u[j] > .01]
        deep = torch.cat([(a ** 2) @ w.T - 2 * a @ (M * w).T + (M * M * w).sum(1) for a in at.split(200)]).min(1)[0]
        got['net'][f'{beta:g}'] = {**rows(draw(net, dice(32)), draw(net, m), round(float(d.sum(1).mean()), 2)), 'cover': round(float((deep <= 46.194).float().mean()), 3), 'used': used}
        m, l = net.encode(three).chunk(2, 1); kl = torch.distributions.kl_divergence(torch.distributions.Normal(m, torch.exp(l / 2)), torch.distributions.Normal(0., 1.)).sum(1)
        ref[f'{beta:g}'] = {'m': np.round(m.numpy(), 5).tolist(), 's': np.round(torch.exp(l / 2).numpy(), 5).tolist(), 'far': np.round(kl.numpy(), 4).tolist(), 'out': np.round(draw(net, m).numpy()[:, 200:584:7], 5).tolist()}
    for k, v in got['net'].items(): print(k, {a: b for a, b in v.items() if a not in ('mean', 'std')}, flush=True)
    print('원래', got['same'], '좁은 오토인코더', got['narrow'])
    (OUT / 'clouds.json').write_text(json.dumps(got, separators=(',', ':')) + '\n'); (ROOT / 'tests/vae.ref.json').write_text(json.dumps({'img': [''.join(f'{v:x}' for v in a) for a in q], 'net': ref}, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    X, Y, Xs, Ys = digits.read(sys.argv[1]); job = sys.argv[2]
    if job == 'ae': make(X, int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 1)
    elif job == 'people': people(Xs, Ys)
    elif job == 'measure': measure(X, Y, Xs, Ys)
    elif job == 'vae': make_vae(X, float(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 1)
    elif job == 'clouds': clouds(X, Xs, Ys)
