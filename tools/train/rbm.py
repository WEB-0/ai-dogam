"""138번 RBM(제한 볼츠만 머신). 손글씨 숫자의 16×16칸 그림으로 가중치를 배우고, 재고, scikit-learn 과 견줄 값을 적는다. 계산은 src/sims/rbm/algo.ts 와 같다.

    P=/받아_둔_곳/mnist.npz
    python tools/train/rbm.py $P learn       # src/sims/rbm/weights.json (CPU 2분쯤)
    python tools/train/rbm.py $P lesson      # src/sims/rbm/lesson.json: 화면에서 처음부터 학습시킬 때 쓰는 글씨 2,000장
    python tools/train/rbm.py $P measure     # src/sims/rbm/measured.json: ‘수식과 그래프’의 그래프와 본문의 숫자 (CPU 2분쯤)
    python tools/train/rbm.py $P ref         # tests/rbm.ref.json: scikit-learn 의 BernoulliRBM 이 낸 값

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 받는 곳은 digits.py 에 적어 두었다.

배우는 법. 가중치는 (보여 준 글씨에서 함께 켜진 정도) − (스스로 그린 그림에서 함께 켜진 정도)만큼 고친다. 스스로 그리는 그림은 걸음마다 새로 시작하지 않고
그리던 것을 이어 간다(지속 대조 발산, scikit-learn 과 같은 방법). 그 가운데 셋에 하나는 위쪽 몇 줄을 글씨에 붙들어 둔 채 나머지만 그리게 해, 가린 곳을 채우는 연습을 함께 시킨다.
"""
import base64, json, os, pathlib, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np, torch
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import digits
from export_weights import save, unpacked

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/sims/rbm'
SIDE, V, ROWS, COLS = 16, 256, 8, 12
H = ROWS * COLS
EDGE, CROP, INK = 3, 22, .45    # 28×28칸에서 가장자리 3줄씩을 뺀 22칸을 16칸으로. 짙기가 INK 를 넘으면 켠다
FEW = .15                       # 숨은 칸이 평균 이만큼만 켜지도록 이끈다
STOPS = [0, 1, 2, 3, 5, 7, 10, 20, 30, 50, 100]    # 그래프에서 재는 횟수
torch.set_num_threads(1); torch.set_grad_enabled(False)


def small(X):
    """28×28칸(0…1) → 16×16칸(0 또는 1). 덮는 넓이만큼 짙기를 평균 낸다"""
    e, W = np.linspace(0, CROP, SIDE + 1), np.zeros((SIDE, CROP))
    for i in range(SIDE):
        for j in range(CROP):
            W[i, j] = max(0, min(e[i + 1], j + 1) - max(e[i], j))
    W /= W.sum(1, keepdims=True)
    X = np.asarray(X, np.float64).reshape(-1, 28, 28)[:, EDGE:28 - EDGE, EDGE:28 - EDGE]
    return np.concatenate([(W @ x @ W.T > INK).reshape(-1, V) for x in np.array_split(X, max(1, len(X) // 5000))]).astype(np.float32)


def data(path):
    X, Y, Xs, Ys = digits.read(path)
    return small(X / 255), np.asarray(Y), small(Xs / 255), np.asarray(Ys)


toss = lambda p: (torch.rand(p.shape) < p).float()
class Net:
    def __init__(s, W, a, b): s.W, s.a, s.b = W, a, b    # W 는 보이는 칸 × 숨은 칸
    def up(s, v): return torch.sigmoid(v @ s.W + s.b)
    def down(s, h): return torch.sigmoid(h @ s.W.T + s.a)


def learn(X, steps=40000, lr=.05, free=200, long=120, held=100, again=.012, swap=.05, decay=1e-4, seed=1):
    """free 가닥은 마음대로 그리고(앞의 long 가닥은 끝까지 이어 가고 나머지는 가끔 아무 점에서 다시 시작한다), held 가닥은 위쪽을 붙들어 둔 채 그린다"""
    torch.manual_seed(seed); g = np.random.default_rng(seed); X = torch.from_numpy(X); n = len(X); M = free + held
    mean = X.mean(0); W = torch.randn(V, H) * .01; a = torch.log((mean + .005) / (1.005 - mean)); b = torch.full((H,), float(np.log(FEW / (1 - FEW)))); often = torch.full((H,), FEW)
    row, dots = (torch.arange(V) // SIDE)[None], lambda m: (torch.rand(m, V) < .5).float()
    x1 = X[g.integers(0, n, held)]; keep = row < torch.from_numpy(g.integers(0, SIDE, held))[:, None]
    v = dots(M); v[free:] = torch.where(keep, x1, v[free:])
    order, at, t0, avg = g.permutation(n), 0, time.time(), None
    for t in range(steps):
        if at + free > n: order, at = g.permutation(n), 0
        x = torch.cat([X[order[at:at + free]], x1]); at += free
        net = Net(W, a, b); p = net.up(x)
        v = toss(net.down(toss(net.up(v)))); v[free:] = torch.where(keep, x1, v[free:])
        q = net.up(v); on = p.mean(0); often = .95 * often + .05 * on
        # 칸마다 평균을 뺀 값으로 고친다. 고치는 방향은 같고 훨씬 고르게 배운다 (Montavon & Müller, 2012)
        r = lr * min(1, 2 * (1 - t / steps))
        dW = ((x - mean).T @ (p - often) - (v - mean).T @ (q - often)) / M
        W = W + r * (dW - decay * W); a = a + r * (x.mean(0) - v.mean(0) - dW @ often); b = b + r * (on - q.mean(0) - mean @ dW - (often - FEW))
        if t == int(.7 * steps): avg = [W.clone(), a.clone(), b.clone()]
        elif avg: avg = [u + .001 * (w - u) for u, w in zip(avg, (W, a, b))]    # 마지막 셋째 도막은 평균을 낸다
        z = (torch.rand(free) < again).nonzero()[:, 0]; z = z[z >= long]; v[z] = dots(len(z))
        z = torch.from_numpy(np.flatnonzero(g.random(held) < swap))
        x1[z] = X[g.integers(0, n, len(z))]; keep[z] = row < torch.from_numpy(g.integers(0, SIDE, len(z)))[:, None]; v[free + z] = torch.where(keep[z], x1[z], dots(len(z)))
        if (t + 1) % (steps // 10) == 0: print(f'{t + 1}/{steps}  {time.time() - t0:.0f}초 (CPU {time.process_time():.0f}초)  켜진 숨은 칸 {float(on.sum()):.1f}', flush=True)
    return Net(*avg)


def order(W):
    """비슷한 높이를 보는 숨은 칸끼리 같은 줄에, 줄 안에서는 왼쪽을 보는 칸부터"""
    p = W.clamp(min=0).T.reshape(H, SIDE, SIDE) ** 2; p = p / p.sum((1, 2), keepdim=True); i = torch.arange(SIDE).float()
    y, x = (p.sum(2) @ i).numpy(), (p.sum(1) @ i).numpy(); rows = np.argsort(y, kind='stable').reshape(ROWS, COLS)
    return np.concatenate([r[np.argsort(x[r], kind='stable')] for r in rows])


def write(net):
    j = order(net.W); save(dict(w=net.W.T[j], a=net.a, b=net.b[j]), OUT / 'weights.json')


def load():
    s = unpacked(json.loads((OUT / 'weights.json').read_text()))
    return Net(torch.from_numpy(s['w'].copy()).T, torch.from_numpy(s['a'].copy()), torch.from_numpy(s['b'].copy()))


def reader():
    """16×16칸 그림을 28×28칸으로 되돌려 CNN 에게 읽힌다 → 숫자, 확신"""
    cnn = digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))
    def read(p):
        z = torch.nn.functional.pad(torch.nn.functional.interpolate(p.reshape(-1, 1, SIDE, SIDE), size=(CROP, CROP), mode='bilinear', align_corners=False), (EDGE,) * 4)
        c, k = torch.softmax(torch.cat([cnn(q) for q in z.split(500)]), 1).max(1)
        return k.numpy(), c.numpy()
    return read


def nearest(A, X, but=None):
    """A 의 그림마다, X 에서 가장 닮은 그림과 다른 칸의 수"""
    A, X = torch.as_tensor(A), torch.as_tensor(X); one = X.sum(1); out = []
    for q in A.split(250): out.append((q.sum(1, keepdim=True) + one - 2 * (q @ X.T)).min(1).values)
    return torch.cat(out).numpy()


def chains(net, v, ts, fix=None):
    """v 에서 시작해 주고받는다 → { 횟수: (그림, 칸마다 켤 확률) }. fix = (그림, 붙들어 둘 칸)"""
    out = {0: (v, v)}
    for t in range(1, max(ts) + 1):
        p = net.down(toss(net.up(v)))
        if fix: p = torch.where(fix[1], fix[0], p)
        v = toss(p)
        if t in ts: out[t] = (v, p)
    return out


def measure(X, Y, Xs, Ys, n=1000):
    torch.manual_seed(5); net, read = load(), reader()
    x, y = torch.from_numpy(Xs[:n]), Ys[:n]; half = (torch.arange(V) < V // 2)[None].expand(n, -1); dots = (torch.rand(n, V) < .5).float()
    runs = dict(none=chains(net, dots, STOPS), half=chains(net, torch.where(half, x, dots), STOPS, (x, half)))
    out = dict(stops=STOPS, n=n, real=round(float(nearest(x, X).mean()), 1), same=round(float((nearest(x, X) == 0).mean()), 4))
    for name, run in runs.items():
        got = {t: (nearest(run[t][0], X), *read(run[t][0])) for t in STOPS}
        out[name] = dict(gap=[round(float(got[t][0].mean()), 1) for t in STOPS], least=int(min(got[t][0].min() for t in STOPS[1:])), sure=[round(float((got[t][2] > .9).mean()), 3) for t in STOPS],
                         right=[round(float(((got[t][2] > .9) & (got[t][1] == y)).mean()), 3) for t in STOPS], kinds=np.bincount(got[STOPS[-1]][1][got[STOPS[-1]][2] > .9], minlength=10).tolist())
    k, c = read(x); out['reads'] = round(float(((c > .9) & (k == y)).mean()), 3)
    whole = chains(net, x, STOPS); out['drift'] = [round(float((read(whole[t][0])[0] == y).mean()), 3) for t in STOPS]    # 온전한 글씨에서 시작해 아무것도 붙들지 않으면
    out['lit'] = round(float(net.up(x).sum(1).mean()), 1)
    (OUT / 'measured.json').write_text(json.dumps(out, separators=(',', ':'))); print(json.dumps(out, ensure_ascii=False))


def reference(Xs):
    """scikit-learn 의 BernoulliRBM 으로 (1) 작은 신경망을 네 걸음 고친 값 (2) 미리 배운 가중치로 구한 확률과 자유 에너지"""
    from scipy.special import expit
    from sklearn.neural_network import BernoulliRBM
    r = np.random.default_rng(7); v, h, m = 36, 10, 6; short = lambda a, k=6: np.asarray(a, np.float64).round(k).ravel().tolist()
    luck = r.random((4, m, v + h)).round(6)

    class Dice:    # 난수를 적어 둔 차례대로 내준다. algo.ts 의 learn() 과 같은 차례다: 보이는 칸 모두, 그다음 숨은 칸 모두
        parts = [p for k in luck for p in (k[:, :v], k[:, v:])]
        def uniform(s, size): p = s.parts.pop(0); assert p.shape == size; return p
    m0 = dict(w=r.normal(0, .5, (h, v)).round(3), a=r.normal(0, .3, v).round(3), b=r.normal(0, .3, h).round(3)); xs = (r.random((4, m, v)) < .4).astype(float); hs = (r.random((m, h)) < .5).astype(float)
    b = BernoulliRBM(h, learning_rate=.2); b.components_, b.intercept_visible_, b.intercept_hidden_, b.h_samples_ = m0['w'].copy(), m0['a'].copy(), m0['b'].copy(), hs.copy()
    dice = Dice()
    for x in xs: b._fit(x, dice)
    out = dict(step=dict(v=v, h=h, m=m, lr=.2, w=short(m0['w']), a=short(m0['a']), b=short(m0['b']), xs=xs.astype(int).reshape(4 * m, v).tolist(), hs=hs.astype(int).tolist(), luck=short(luck.reshape(4, m, -1)),
                         W=short(b.components_), A=short(b.intercept_visible_), B=short(b.intercept_hidden_), HS=b.h_samples_.astype(int).tolist()))
    net = load(); b = BernoulliRBM(H); b.components_, b.intercept_visible_, b.intercept_hidden_ = net.W.T.double().numpy(), net.a.double().numpy(), net.b.double().numpy()
    import restore
    who = [i for d in range(10) for i in restore.PEOPLE[d]]; z = np.load(sys.argv[1], allow_pickle=False)['x_test'][who]; people = small(digits.four_bits(z) / 15)
    up = b._mean_hiddens(people.astype(float)); on = (up > .5).astype(float); down = expit(on @ b.components_ + b.intercept_visible_); k, c = reader()(torch.from_numpy(down.astype(np.float32)))
    out['people'] = [''.join(map(str, p)) for p in people.astype(int)]; out['trained'] = [dict(i=i, up=short(up[i], 4), down=short(down[i], 4), free=round(float(b._free_energy(people[i:i + 1].astype(float))[0]), 3), digit=int(k[i]), sure=round(float(c[i]), 4)) for i in range(0, 40, 5)]
    (ROOT / 'tests/rbm.ref.json').write_text(json.dumps(out, separators=(',', ':')))


if __name__ == '__main__':
    path, job = sys.argv[1], sys.argv[2]; X, Y, Xs, Ys = data(path)
    if job == 'learn': write(learn(X, *map(int, sys.argv[3:4])))
    if job == 'lesson':
        r = np.random.default_rng(0); at = r.permutation(np.concatenate([r.permutation(np.flatnonzero(Y == d))[:200] for d in range(10)]))
        (OUT / 'lesson.json').write_text(json.dumps(dict(n=len(at), bits=base64.b64encode(np.packbits(X[at].astype(np.uint8), 1).tobytes()).decode()), separators=(',', ':')))
    if job == 'measure': measure(X, Y, Xs, Ys)
    if job == 'ref': reference(Xs)
