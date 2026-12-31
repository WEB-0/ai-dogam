"""지식 증류 편(src/sims/distillation)의 선생을 가르치고, 학생들의 성적을 여러 번 새로 뽑은 그림으로 잰다.

    OMP_NUM_THREADS=1 python tools/train/distillation.py /받아_둔_곳/mnist.npz            # 모두 (10분쯤)
    OMP_NUM_THREADS=1 python tools/train/distillation.py /받아_둔_곳/mnist.npz --rates    # 저장해 둔 선생으로 재기와 검사용 값만

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. src/worlds/digits 의 8×8 그림과 같은 방법으로 줄인다.
선생은 64-256-10, 학생은 64-12-10 완전연결 신경망이다. 선생은 학습 그림 6만 장을 모두 보고 배우고, 학생은 그 가운데 60장(또는 200장)만 본다.
선생은 열 가지쯤 시험해, 96% 넘게 맞히면서 두 학생의 차이가 뚜렷한 것으로 골랐다. 매끄럽게 답하는(가중치를 억누른) 선생일수록 차이가 컸고, 28×28 그림을 보는
합성곱 신경망은 더 정확한데도 거의 돕지 못했고 온도를 높이면 해가 되었다. 골라낸 선생임을 화면의 ‘한계’에 적고, 돕지 못한 선생(OTHER)도 같은 방법으로 재어 둔다.
만드는 것: teacher.json(8비트 가중치), measured.ts, tests/distillation.ref.json
"""
import argparse, json, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from digits import ROOT, Cnn, four_bits, names, read, restore, shrink
from export_weights import save

OUT = ROOT / 'src/sims/distillation'
TS = [.25, .35, .5, .7, 1, 1.4, 2, 2.8, 4, 5.6, 8]                    # algo.ts 의 TEMPS 와 같다
H, STEPS, LR, FEW, MANY = 12, 300, .02, 60, 200                       # algo.ts 와 같다
torch.set_num_threads(1)


class Two(nn.Module):
    """층이 둘인 완전연결 신경망"""
    def __init__(s, h): super().__init__(); s.fc1, s.fc2 = nn.Linear(64, h), nn.Linear(h, 10)
    def forward(s, x): return s.fc2(F.relu(s.fc1(x)))


def right(m, X, Y):
    with torch.no_grad(): return float((m(X).argmax(1) == Y).double().mean())


def teach(X, Y, h=256, epochs=12, bs=256, lr=5e-3, decay=.5, T=1.):
    """선생. 가중치를 조금씩 0 쪽으로 당기며(감쇠 .5) 배워, 자신이 지나치지 않고 매끄러운 답을 낸다. Y 는 정답 번호이거나 온도 T 로 본 확률"""
    torch.manual_seed(5); m = Two(h); n = len(X) // bs
    o = torch.optim.AdamW(m.parameters(), lr, weight_decay=decay); sch = torch.optim.lr_scheduler.OneCycleLR(o, lr, total_steps=epochs * n)
    for _ in range(epochs):
        p = torch.randperm(len(X))
        for i in range(n): j = p[i * bs:(i + 1) * bs]; o.zero_grad(); F.cross_entropy(m(X[j]) / T, Y[j]).backward(); o.step(); sch.step()
    return m.eval()


def pick(r, y, n, skip=None):
    """숫자마다 n/10 장씩 고르게 뽑는다. skip 은 빼고 가르칠 숫자"""
    return np.concatenate([r.choice(np.flatnonzero(y == d), n // 10, replace=False) for d in range(10) if d != skip])


def pupils(X, P, T, start=None, seed=1, decay=0., steps=STEPS):
    """학생을 한꺼번에 가르친다. X [S, N, 64], P [C, S, N, 10] 조건마다 따라 배울 답, T [C] 온도 → 답을 매기는 함수"""
    C, S = P.shape[:2]; g = torch.Generator().manual_seed(seed); d = X.dtype
    W, V = start or (torch.randn(S, 64, H, generator=g) * (2 / 64) ** .5, torch.randn(S, H, 10, generator=g) * (2 / (H + 10)) ** .5)
    ex = lambda q: q.to(d)[None].repeat(C, *[1] * q.dim()).flatten(0, 1).clone().requires_grad_()
    W, V, b, c = ps = [ex(W), ex(V), ex(torch.zeros(S, 1, H)), ex(torch.zeros(S, 1, 10))]
    f = lambda x: F.relu(x @ W + b) @ V + c
    XX, PP, TT = X[None].repeat(C, 1, 1, 1).flatten(0, 1), P.to(d).flatten(0, 1), torch.tensor(T, dtype=d).repeat_interleave(S)[:, None, None]
    o = torch.optim.Adam(ps, LR)
    for _ in range(steps):
        loss = -(PP * F.log_softmax(f(XX) / TT, -1)).sum(-1).mean(-1).sum() + decay * ((W ** 2).sum() + (V ** 2).sum())
        o.zero_grad(); loss.backward(); o.step()
    return f


def answers(z, y, Ts):
    """[정답만, 온도마다의 선생의 답]. z 는 선생이 매긴 점수"""
    return torch.stack([F.one_hot(y, 10).to(z.dtype)] + [F.softmax(z / T, -1) for T in Ts])


def rate(Z, X, y, Xs, ys, r, n, Ts, times, skip=None, decay=0.):
    """그림 n장을 times 번 새로 뽑아 가르치고, 시험 그림에서 맞힌 비율 [조건, 번]. skip 이 있으면 그 숫자의 시험 그림만 센다"""
    out = []
    for k in range(0, times, 8):
        I = torch.tensor(np.stack([pick(r, y.numpy(), n, skip) for _ in range(min(8, times - k))]))
        f = pupils(X[I], answers(Z[I], y[I], Ts), [1.] + list(Ts), seed=100 + k, decay=decay)
        on = torch.ones_like(ys, dtype=torch.bool) if skip is None else ys == skip
        with torch.no_grad(): out.append((f(Xs[on][None]).argmax(-1) == ys[on]).double().mean(-1).reshape(len(Ts) + 1, -1))
    return torch.cat(out, 1)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mnist'); ap.add_argument('--rates', action='store_true'); o = ap.parse_args(); t0 = time.time()
    x, y, xs, ys = read(o.mnist)
    four = lambda a: torch.tensor(four_bits(shrink(a)).astype(np.float32) / 15).flatten(1)
    X, Xs, y, ys = four(x), four(xs), torch.tensor(y), torch.tensor(ys)
    if not o.rates:
        m = teach(X, y); print(f'선생 {right(m, Xs, ys):.4f} (32비트)  {time.time() - t0:.0f}초', flush=True); OUT.mkdir(exist_ok=True); save(names(m), OUT / 'teacher.json')
    m = restore(Two(256), json.loads((OUT / 'teacher.json').read_text())); best = right(m, Xs, ys); print(f'선생 {best:.4f} (8비트)', flush=True)
    with torch.no_grad(): Z = m(X)
    full = [right(teach(X, a, H, lr=.01, decay=0., T=T), Xs, ys) for a, T in ((y, 1.), (F.softmax(Z / 2, -1), 2.))]; print('6만 장을 모두 본 학생 [정답, 선생의 답]', full, f'{time.time() - t0:.0f}초', flush=True)
    r = np.random.default_rng(76)
    few = rate(Z, X, y, Xs, ys, r, FEW, TS, 40); print('60장', (100 * few.mean(1)).round(decimals=1).tolist(), f'{time.time() - t0:.0f}초', flush=True)
    many = rate(Z, X, y, Xs, ys, r, MANY, [2], 40); print('200장', (100 * many.mean(1)).round(decimals=1).tolist(), f'{time.time() - t0:.0f}초', flush=True)
    care = max((float(rate(Z, X, y, Xs, ys, r, FEW, [], 40, decay=w).mean()), w) for w in (1e-3, 3e-3, 1e-2, 3e-2)); print('벌점을 준 정답만', care, flush=True)
    gone = [rate(Z, X, y, Xs, ys, r, FEW, [.25, 1, 2, 4], 24, skip=d).mean(1).tolist() for d in range(10)]; print('못 본 숫자', [[round(100 * v) for v in g] for g in gone], f'{time.time() - t0:.0f}초', flush=True)
    cnn, see = restore(Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text())), lambda a: torch.tensor(four_bits(a).astype(np.float32) / 15).reshape(-1, 1, 28, 28)
    with torch.no_grad(): Zc, Zd = [torch.cat([cnn(see(a[i:i + 1000])) for i in range(0, len(a), 1000)]) for a in (x, xs)]
    sharp = float((Zd.argmax(1) == ys).double().mean()); other = rate(Zc, X, y, Xs, ys, r, FEW, TS, 40); print('28×28 을 보는 선생', round(sharp, 4), (100 * other.mean(1)).round(decimals=1).tolist(), f'{time.time() - t0:.0f}초', flush=True)
    q = lambda v: f'{float(v):.4f}'.rstrip('0').rstrip('.'); row = lambda a: '[' + ', '.join(map(q, a)) + ']'
    at2 = TS.index(2) + 1; won = int((few[at2] > few[0]).sum())
    (OUT / 'measured.ts').write_text(f"""/*
  tools/train/distillation.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 10,000장에서 맞힌 비율(0…1)이다. 학생의 숫자는 배울 그림을 40번 새로 뽑아 가르친 평균이다.
*/
/** 선생이 맞힌 비율 */
export const TEACHER = {q(best)};
/** 온도마다 선생의 답을 배운 학생(soft)이 맞힌 비율. 그림 60장으로 배웠다. hard 는 정답만 배운 학생, won 은 온도 2에서 40번 가운데 선생의 답을 배운 쪽이 더 맞힌 횟수 */
export const CURVE = {{ T: {[float(t) if t % 1 else int(t) for t in TS]}, soft: {row(few[1:].mean(1))}, hard: {q(few[0].mean())}, spread: {{ hard: {q(few[0].std())}, soft: {q(few[at2].std())} }}, won: {won} }} as const;
/** 그림 200장으로 배웠을 때 (온도 2) */
export const MANY = {{ hard: {q(many[0].mean())}, soft: {q(many[1].mean())} }} as const;
/** 정답만 배운 학생에게 가중치가 커지면 벌점을 주어(세기를 네 가지로 바꾸어 가장 나은 것) 60장으로 가르쳤을 때 */
export const CAREFUL = {q(care[0])};
/** 학생과 같은 크기의 신경망이 학습 그림 6만 장을 모두 보고 배웠을 때(한 번 가르친 값). hard 는 정답, soft 는 온도 2로 본 선생의 답으로 */
export const FULL = {{ hard: {q(full[0])}, soft: {q(full[1])} }} as const;
/** 선생을 바꾸었을 때. 28×28 그림을 보는 합성곱 신경망(src/worlds/digits/cnn.json)의 답을 그림 60장으로 배운 학생. 온도는 CURVE.T 의 차례, hard 는 같은 60장의 정답만 배운 학생 */
export const OTHER = {{ teacher: {q(sharp)}, soft: {row(other[1:].mean(1))}, hard: {q(other[0].mean())} }} as const;
/** 숫자 하나를 빼고 54장으로 가르친 뒤, 시험 그림의 그 숫자를 맞힌 비율. 0…9 차례. 24번 평균 */
export const UNSEEN = {{ hard: {row([g[0] for g in gone])}, soft: {row([g[3] for g in gone])} }} as const;
""", encoding='utf-8')
    # algo.ts 와 견줄 값: 화면과 같은 그림 60장(train8 의 앞)과 여기 적은 시작 가중치로 64비트로 가르친 뒤의 점수
    import base64, re
    def ts(name):
        s = (ROOT / f'src/worlds/digits/{name}.ts').read_text(); b = np.frombuffer(base64.b64decode(re.search("DATA = '([^']+)'", s)[1]), np.uint8)
        a = np.empty(len(b) * 2); a[0::2] = b >> 4; a[1::2] = b & 15
        return torch.tensor((a / 15).astype(np.float32).reshape(-1, 64)).double(), torch.tensor([int(c) for c in re.search("LABELS = '(\\d+)'", s)[1]])
    A, a = ts('train8'); B, b = ts('digits8'); md = m.double(); A, a = A[:FEW], a[:FEW]
    g = torch.Generator().manual_seed(9); W, V = (torch.randn(1, 64, H, generator=g) * (2 / 64) ** .5).double().round(decimals=5), (torch.randn(1, H, 10, generator=g) * (2 / (H + 10)) ** .5).double().round(decimals=5)
    T = [.5, 2, 8]; f = pupils(A[None], answers(md(A).detach(), a, T)[:, None], [1.] + T, start=(W, V))
    with torch.no_grad(): z = f(B[None])
    r6 = lambda t: [round(float(v), 7) for v in t.flatten()]
    ref = {'W': r6(W), 'V': r6(V), 'T': [None] + T, 'steps': STEPS, 'logits': [r6(q) for q in z[:, :12]], 'right': [int((q.argmax(-1) == b).sum()) for q in z], 'teacher': {'logits': r6(md(B[:12]).detach()), 'right': int((md(B).argmax(1) == b).sum())}}
    (ROOT / 'tests/distillation.ref.json').write_text(json.dumps(ref, separators=(',', ':'))); print('화면의 60장', ref['right'], '선생', ref['teacher']['right'], f'{time.time() - t0:.0f}초')
