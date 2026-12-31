"""연합 학습 편의 바깥 기준. 화면과 같은 사진과 나누기로 PyTorch(배정밀도)에서 똑같이 돌린 값과,
‘한계’에 적은 숨은 층이 있는 신경망의 결과. tests/federated.test.ts 와 index.svelte 에 옮겨 적었다.
  OMP_NUM_THREADS=1 nice -n 10 python tools/train/federated_ref.py [ref|deep]
"""
import base64, re, sys, pathlib
import numpy as np, torch
torch.set_num_threads(1); torch.set_default_dtype(torch.float64)
HERE = pathlib.Path(__file__).resolve().parents[2] / 'src/worlds/digits'

def load(name):
    t = (HERE / name).read_text()
    y = np.array([int(c) for c in re.search(r"LABELS = '(\d+)'", t).group(1)]); b = np.frombuffer(base64.b64decode(re.search(r"DATA = '([^']+)'", t).group(1)), np.uint8)
    return torch.tensor(np.stack([b >> 4, b & 15], 1).reshape(len(y), 64) / 15), torch.tensor(y)
X, Y = load('train8.ts'); Xt, Yt = load('digits8.ts')
SHARE = {10: [4] * 5, 8: [5] * 4, 6: [7, 7, 6], 4: [10, 10], 2: [20]}

def deal(kinds, order=range(10), turn=None):
    order, turn = list(order), list(range(200)) if turn is None else list(turn)
    left = {d: [i for i in turn if Y[i] == d] for d in range(10)}; out = [[] for _ in range(5)]
    for j, n in enumerate(SHARE[kinds]):
        for k in range(5):
            for s in (0, 1): d = order[(2 * (k + j) + s) % 10]; out[k] += left[d][:n]; left[d] = left[d][n:]
    return out

def flat(p, x): return x @ p[0] + p[1]
def deep(p, x): return torch.relu(x @ p[0] + p[1]) @ p[2] + p[3]
def learn(net, p, ids, steps, lr):
    p = [q.clone().requires_grad_() for q in p]
    for _ in range(steps):
        g = torch.autograd.grad(torch.nn.functional.cross_entropy(net(p, X[ids]), Y[ids]), p)
        with torch.no_grad():
            for q, d in zip(p, g): q -= lr * d
    return [q.detach() for q in p]
def grade(net, p): ok = net(p, Xt).argmax(1) == Yt; return [int(ok[Yt == d].sum()) for d in range(10)]
def rounds(net, start, parts, steps, lr, n):
    p, out = start, []
    for _ in range(n):
        sent = [learn(net, p, ids, steps, lr) for ids in parts]; p = [sum(q) / len(parts) for q in zip(*sent)]
        out.append((grade(net, p), [grade(net, s) for s in sent], p, sent))
    return out

if __name__ == '__main__':
    zero = [torch.zeros(64, 10), torch.zeros(10)]
    if sys.argv[1:] != ['deep']:
        one = learn(flat, zero, deal(2)[0], 20, 1)
        print('전화기 1의 첫 20걸음 뒤 가중치 [칸, 숫자]', [[j, d, round(one[0][j, d].item(), 10)] for j, d in ((27, 0), (27, 1), (36, 1), (10, 0), (44, 7))], '상수', [round(v, 10) for v in one[1].tolist()][:3])
        for kinds, steps in ((2, 20), (10, 20), (6, 5), (2, 100)):
            r = rounds(flat, zero, deal(kinds), steps, 1, 20)
            print(f'종류 {kinds} 걸음 {steps}: 평균 낸 모델', [r[i][0] for i in (0, 4, 19)], '전화기의 합', [[sum(h) for h in r[i][1]] for i in (0, 4, 19)])
        for steps in (1, 20): p = zero; out = [];  [out.append(grade(flat, p := learn(flat, p, list(range(200)), steps, 1))) for _ in range(20)]; print(f'모아 배우기 걸음 {steps}:', [sum(h) for h in out])
    else:
        # 숨은 칸 48개짜리 신경망. 씨앗마다 처음 가중치와 숫자 짝을 바꾼다
        H, LR, STEP = 48, 0.3, 20; got = {'pool': [], 10: [], 2: []}; first = {10: [], 2: []}
        for s in range(1, 13):
            g = torch.Generator().manual_seed(s); start = [torch.randn(64, H, generator=g) / 8, torch.zeros(H), torch.randn(H, 10, generator=g) / H ** .5, torch.zeros(10)]
            r = np.random.default_rng(s); order, turn = r.permutation(10), r.permutation(200)
            got['pool'].append(sum(grade(deep, learn(deep, start, list(range(200)), STEP * 20, LR))) / 10)
            for k in (10, 2): v = rounds(deep, start, deal(k, order, turn), STEP, LR, 20); got[k].append(sum(v[-1][0]) / 10); first[k].append(sum(v[0][0]) / 10)
        for k, v in got.items(): print(k, f'평균 {np.mean(v):.1f}  ({min(v):.1f}–{max(v):.1f})', f'첫 바퀴 {np.mean(first[k]):.1f}' if k in first else '')
