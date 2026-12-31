"""손글씨를 숫자 몇 개로 줄였다가 되살리는 신경망. 139번 오토인코더의 가중치를 배우고 잰다. 층은 src/worlds/restore/net.ts 와 똑같다.

    P=/받아_둔_곳/mnist.npz
    python tools/train/restore.py $P ae 32       # 가운데 숫자 32개짜리를 배워 ae32.json 으로. 2, 4, 8, 16, 32 를 하나씩 (저마다 CPU 3분 안쪽)
    python tools/train/restore.py $P ae 2 5      # 씨앗 5로 배운다. 이미 있는 파일보다 배운 그림을 덜 틀리게 되살릴 때만 바꾸어 적는다
    python tools/train/restore.py $P people      # 시험 그림에서 고른 네 사람의 글씨를 people.ts 로
    python tools/train/restore.py $P measure     # 시험 그림 1만 장으로 재어 measured.json 과 tests/restore.ref.json 으로

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 받는 곳은 digits.py 에 적어 두었다.

이어 쓰는 법 (140번 VAE, 141번 VQ-VAE)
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
# 숫자마다 네 사람. MNIST 시험 그림의 번호. 글씨 버릇이 눈에 띄게 다른 것으로 손수 골랐다
PEOPLE = {0: (7161, 608, 9439, 4617), 1: (3132, 5970, 7869, 9336), 2: (1177, 4506, 4187, 6132), 3: (1923, 6075, 4796, 9670), 4: (5559, 9928, 2375, 5631),
          5: (8909, 9675, 3929, 7793), 6: (100, 2140, 3800, 7792), 7: (4225, 4357, 229, 79), 8: (3519, 6659, 7814, 2834), 9: (6039, 8949, 3459, 6081)}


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
  네 사람이 쓴 손글씨 숫자. 0부터 9까지 네 장씩 28×28칸 40장이고, 4비트로 줄여 두 칸을 한 바이트에 묶었다. 푸는 일은 sheets.ts 의 people() 이 한다.
  출처: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 이 파일도 같은 조건으로 나눈다. tools/train/restore.py 가 시험 그림에서 만들었다.
*/
export const PEOPLE = '{base64.b64encode((q[0::2] << 4 | q[1::2]).tobytes()).decode()}';
""", encoding='utf-8')


@torch.no_grad()
def measure(X, Y, Xs, Ys):
    """시험 그림 1만 장. gap 칸마다 짙기가 다른 만큼을 제곱한 평균, cells 짙기가 절반 넘게 다른 칸의 수, read CNN 이 원래와 같은 숫자로 읽은 비율, habit 같은 숫자를 쓴 두 장이 서로 다른 칸이 원래의 몇 배인가"""
    cnn = digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))
    x = ink(Xs).flatten(1); y = torch.tensor(Ys); r = np.random.default_rng(0)
    pairs = np.concatenate([np.stack([r.permutation(np.flatnonzero(Ys == d))[:800], r.permutation(np.flatnonzero(Ys == d))[:800]], 1) for d in range(10)])
    pairs = torch.tensor(pairs[pairs[:, 0] != pairs[:, 1]])
    apart = lambda a: float(((a[pairs[:, 0]] - a[pairs[:, 1]]).abs() > .5).sum(1).float().mean())
    def look(o): return dict(gap=round(float(((o - x) ** 2).mean()), 5), cells=round(float(((o - x).abs() > .5).sum(1).float().mean()), 1), read=round(float(torch.cat([cnn(b.reshape(-1, 1, 28, 28)).argmax(1) for b in o.split(1000)]).eq(y).float().mean()), 4), habit=round(apart(o) / apart(x), 4))
    a = X.reshape(-1, 784).astype(np.float32) / 255; mean = a.mean(0); _, V = np.linalg.eigh(np.cov(a.T).astype(np.float64)); V = V[:, ::-1].astype(np.float32).copy()
    got = {'n': len(Xs), 'original': {'apart': round(apart(x), 1), **{k: v for k, v in look(x).items() if k == 'read'}}, 'ae': {}, 'pca': {}}; ref = {}
    for k in KS:
        net = load(OUT / f'ae{k}.json', k); got['ae'][k] = look(redraw(net, Xs).flatten(1))
        B = torch.from_numpy(V[:, :k]); m = torch.from_numpy(mean); got['pca'][k] = look(((x - m) @ B @ B.T + m).clamp(0, 1))
        s = torch.from_numpy(np.floor(Xs[[0, 1, 2]] * 15 / 255 + .5).astype(np.float32) / 15).reshape(-1, 1, 28, 28); z = net.encode(s); o = torch.sigmoid(net.decode(z)).flatten(1)
        ref[k] = {'z': np.round(z.numpy(), 5).tolist(), 'out': np.round(o.numpy()[:, 200:584:7], 5).tolist()}
        print(k, 'AE', got['ae'][k], 'PCA', got['pca'][k], flush=True)
    (OUT / 'measured.json').write_text(json.dumps(got, separators=(',', ':')) + '\n')
    q = digits.four_bits(Xs[[0, 1, 2]]).reshape(3, -1)
    (ROOT / 'tests/restore.ref.json').write_text(json.dumps({'img': [''.join(f'{v:x}' for v in a) for a in q], 'ae': ref}, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    X, Y, Xs, Ys = digits.read(sys.argv[1]); job = sys.argv[2]
    if job == 'ae': make(X, int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 1)
    elif job == 'people': people(Xs, Ys)
    elif job == 'measure': measure(X, Y, Xs, Ys)
