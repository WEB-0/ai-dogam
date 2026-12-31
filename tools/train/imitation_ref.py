"""모방 학습 시험의 바깥 기준. 길, 사람, 자동차, 신경망을 화면의 코드와 따로 numpy 와 PyTorch 로 짜서 같은 실험을 되풀이한다.
   python tools/train/imitation_ref.py 64   (씨앗 64개를 한꺼번에. 화면에는 싣지 않고 tests/imitation.test.ts 가 견주는 숫자만 얻는다)
   python tools/train/imitation_ref.py same < 무게.json   (화면의 신경망과 같은 무게에서 시작해 같은 걸음을 걷는지 본다)"""
import json, math, sys, time
import numpy as np, torch
torch.set_num_threads(1)
P = np.array([[27, 7.5], [40, 7], [51, 8], [51, 21], [46, 31], [37, 30], [28, 25], [20, 33], [11, 40], [4, 32], [7, 20], [12, 6]], float)
W, H, HALF, LOST, TURN, AHEAD, SHAKE, WINDY, EVERY = 56, 45, 3.5, 5.5, 0.2, 6.0, 0.015, 0.1, 2
NODES, STEPS, BATCH, LR, Z = 24, 1000, 32, 0.01, 20
# 3차 B-스플라인 고리를 0.5 m 쯤마다 끊는다
t = np.linspace(0, 1, 2000, endpoint=False)[:, None]
fine = np.concatenate([((1 - t) ** 3 * np.roll(P, 1, 0)[i] + (3 * t ** 3 - 6 * t ** 2 + 4) * P[i] + (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) * np.roll(P, -1, 0)[i] + t ** 3 * np.roll(P, -2, 0)[i]) / 6 for i in range(len(P))])
far = np.concatenate([[0], np.cumsum(np.hypot(*(np.roll(fine, -1, 0) - fine).T))]); LAP = far[-1]; N = round(LAP / 0.5)
at = np.arange(N) * LAP / N; ring = np.vstack([fine, fine[:1]]); C = np.stack([np.interp(at, far, ring[:, 0]), np.interp(at, far, ring[:, 1])], 1)
D = np.roll(C, -1, 0) - np.roll(C, 1, 0); A = np.arctan2(D[:, 1], D[:, 0])
def near(c):
    d = ((C[None] - c[:, None, :2]) ** 2).sum(-1); i = d.argmin(1); a = A[i]
    return i, np.sqrt(d[np.arange(len(c)), i]) * np.sign(np.cos(a) * (c[:, 1] - C[i, 1]) - np.sin(a) * (c[:, 0] - C[i, 0]))
def person(c):
    i, _ = near(c); v = C[(i + round(AHEAD * N / LAP)) % N] - c[:, :2]; b = np.angle(np.exp(1j * (np.arctan2(v[:, 1], v[:, 0]) - c[:, 2])))
    return np.clip(np.where(np.abs(b) > np.pi / 2, np.sign(b), 2 * np.sin(b) / np.hypot(v[:, 0], v[:, 1]) / TURN), -1, 1)
def go(c, u):
    k = np.clip(u, -1, 1) * TURN; return np.stack([c[:, 0] + np.cos(c[:, 2] + k / 2), c[:, 1] + np.sin(c[:, 2] + k / 2), c[:, 2] + k], 1)
def place(i, off): i = np.asarray(i); return np.stack([C[i, 0] - np.sin(A[i]) * off, C[i, 1] + np.cos(A[i]) * off, A[i]], 1)
def sees(c): return np.stack([(c[..., 0] - W / 2) / Z, (c[..., 1] - H / 2) / Z, np.cos(c[..., 2]), np.sin(c[..., 2])], -1).astype(np.float32)
class Nets(torch.nn.Module):
    """씨앗 S 개의 신경망을 한 덩어리로"""
    def __init__(s, S, g):
        super().__init__(); h = NODES; f = lambda *a: torch.nn.Parameter(torch.tensor(a[0], dtype=torch.float32))
        s.a, s.b, s.c, s.d, s.e, s.f = f(g.normal(0, 1, (S, 4, h))), f(g.normal(0, 1, (S, 1, h))), f(g.normal(0, h ** -.5, (S, h, h))), f(np.zeros((S, 1, h))), f(g.normal(0, h ** -.5, (S, h, 1))), f(np.zeros((S, 1, 1)))
    def forward(s, x): return (torch.tanh(torch.tanh(x @ s.a + s.b) @ s.c + s.d) @ s.e + s.f)[..., 0]
def learn(data, seed):
    S = len(data); g = np.random.default_rng(seed); net = Nets(S, g); n = np.array([len(d) for d in data]); X = np.zeros((S, n.max(), 4), np.float32); U = np.zeros((S, n.max()), np.float32)
    for i, d in enumerate(data): X[i, :n[i]] = sees(d[:, :3]); U[i, :n[i]] = d[:, 3]
    X, U, r = torch.tensor(X), torch.tensor(U), torch.arange(S)[:, None]; opt = torch.optim.Adam(net.parameters(), lr=LR); sch = torch.optim.lr_scheduler.LambdaLR(opt, lambda k: 0.5 * (1 + math.cos(math.pi * k / STEPS)) + 1e-3)
    for _ in range(STEPS):
        j = torch.tensor((g.random((S, BATCH)) * n[:, None]).astype(np.int64)); opt.zero_grad(); ((net(X[r, j]) - U[r, j]) ** 2).mean(1).sum().backward(); opt.step(); sch.step()
    return net
def lap(S, g, wind=SHAKE):
    c = place(np.zeros(S, int), g.normal(0, 4 * SHAKE, S)); n = np.zeros(S); at0 = g.integers(EVERY, size=S); out = [[] for _ in range(S)]
    for k in range(math.ceil(LAP)):
        u = person(c)
        for q in np.where((k + at0) % EVERY == 0)[0]: out[q].append([*c[q], u[q]])
        n = 0.9 * n + g.normal(0, wind, S); c = go(c, u + n)
    return [np.array(v) for v in out]
def ride(net, c, most):
    """c: [씨앗, 차, 3] → 벗어나기까지 달린 거리, 첫 차의 자취"""
    S, M = c.shape[:2]; c = c.reshape(-1, 3); dist = np.full(S * M, -1); live = np.ones(S * M, bool); path = [[c[q * M].copy()] for q in range(S)]
    for k in range(1, most + 1):
        with torch.no_grad(): u = net(torch.tensor(sees(c).reshape(S, M, 4))).numpy().ravel()
        c = np.where(live[:, None], go(c, u), c); off = np.abs(near(c)[1])
        for q in range(S):
            if live[q * M]: path[q].append(c[q * M].copy())
        dist[(dist < 0) & live & (off > HALF)] = k; live &= off <= LOST
        if not live.any(): break
    return np.where(dist < 0, most, dist).reshape(S, M), [np.array(p) for p in path]
def same(w):
    """화면의 신경망과 같은 무게(algo.ts 의 new Net(rng(3)).w)에서 시작해 자리 여덟 곳을 PyTorch 의 Adam 으로 40걸음 배운다"""
    h = NODES; w = torch.tensor(w, dtype=torch.float64); a, b, d = [v.clone().requires_grad_() for v in (w[:5 * h].reshape(h, 5), w[5 * h:-h - 1].reshape(h, h + 1), w[-h - 1:])]
    c = place(np.arange(8) * 32, np.tile([0, 1.5, -1.5, 0.5], 2)); x = torch.tensor(np.stack([(c[:, 0] - W / 2) / Z, (c[:, 1] - H / 2) / Z, np.cos(c[:, 2]), np.sin(c[:, 2])], 1)); u = torch.tensor(person(c))
    f = lambda: torch.tanh(torch.tanh(x @ a[:, :4].T + a[:, 4]) @ b[:, :h].T + b[:, h]) @ d[:h] + d[h]; opt = torch.optim.Adam([a, b, d], lr=LR); out = {'want': u.tolist(), 'before': f().tolist()}
    for _ in range(40): opt.zero_grad(); ((f() - u) ** 2).mean().backward(); opt.step()
    return {k: [round(v, 4) for v in p] for k, p in {**out, 'after': f().tolist()}.items()}
if __name__ == '__main__':
    if sys.argv[1:2] == ['same']: print(json.dumps(same(json.load(sys.stdin)))); sys.exit()
    S = int(sys.argv[1]) if len(sys.argv) > 1 else 64; t0 = time.time(); g = np.random.default_rng(1); most = round(3 * LAP); line = np.repeat(place([0], 0.0)[None], S, 0)
    side = np.repeat(np.concatenate([place((np.arange(24) * N) // 24, d) for d in (2.0, -2.0)])[None], S, 0)
    back = lambda net: float((ride(net, side, 40)[0] >= 40).sum(1).mean()); join = lambda a, b: [np.concatenate(v) for v in zip(a, b)]
    demo = join(lap(S, g), lap(S, g)); res = {}
    for arm in ('again', 'more', 'windy'):
        res[arm], res[arm + 'Back'], res[arm + 'Done'] = [], [], []
        data = demo
        for k in range(6):
            if k: data = join(data, [np.concatenate([q, person(q)[:, None]], 1) for q in (p[-int(LAP):][::EVERY] for p in path)] if arm == 'again' else lap(S, g, WINDY if arm == 'windy' else SHAKE))
            net = learn(data, 5); d, path = ride(net, line, most); m = d[:, 0]
            res[arm].append(round(float(m.mean()), 1)); res[arm + 'Done'].append(round(float((m >= most).mean()), 2)); res[arm + 'Back'].append(round(back(net), 1)); print(arm, k, res[arm][-1], res[arm + 'Done'][-1], res[arm + 'Back'][-1], f'{time.time() - t0:.0f}초', flush=True)
    print(json.dumps(res))
