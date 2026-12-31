"""DPO 편의 바깥 기준값. 논문의 손실을 PyTorch 자동 미분으로 끝까지 줄인 확률.
  답의 로그 확률은 log_softmax(ln p0 + C θ) 로 구하고, 처음 모델의 로그 확률을 빼서 손실에 넣는다.
  답 여덟 개와 짝은 src/worlds/align/answers.ts 와 같고, 누르는 값은 RLHF 편의 채점 모델과 같이 β·θ 에 건다.
python tools/train/dpo_ref.py  ->  tests/dpo.ref.json
"""
import json, pathlib, random
import torch
import torch.nn.functional as F

LINES = [[0], [1], [2, 3, 0], [4, 5, 1], [6, 7, 1], [8, 1], [8] * 4, [4] * 5]
FIRST = [.294, .15, .22, .1, .08, .15, .003, .003]
PAIRS = [[0, 3], [5, 2], [1, 5], [3, 1], [0, 4], [5, 3], [4, 1], [0, 1], [5, 4], [2, 3], [0, 5], [2, 1], [4, 3], [2, 0], [2, 4]]
PEOPLE = dict(steps=[3, 5, 1, 4, 2, 0, 7, 6], kind=[5, 3, 1, 4, 2, 0, 7, 6])
RIDGE = 0.5
C, logp0 = torch.tensor([[a.count(k) for k in range(9)] for a in LINES], dtype=torch.float64), torch.log(torch.tensor(FIRST, dtype=torch.float64))

def dpo_loss(theta, picks, beta):
    win, lose = torch.tensor(picks).T
    ratio = torch.log_softmax(logp0 + C @ theta, 0) - logp0
    return -F.logsigmoid(beta * (ratio[win] - ratio[lose])).sum(), ratio

def fit(picks, beta):
    u = torch.zeros(9, dtype=torch.float64, requires_grad=True)             # θ = u / β 로 두면 β 가 작아도 잘 줄어든다
    opt = torch.optim.LBFGS([u], lr=1, max_iter=4000, tolerance_grad=1e-13, tolerance_change=1e-16, line_search_fn='strong_wolfe')
    def step():
        opt.zero_grad(); theta = u / beta; l = dpo_loss(theta, picks, beta)[0] + RIDGE / 2 * ((beta * theta) ** 2).sum(); l.backward(); return l
    for _ in range(30): opt.step(step)
    with torch.no_grad(): l, ratio = dpo_loss(u / beta, picks, beta)
    return (logp0 + ratio).exp(), l

rnd, cases = random.Random(170), []
for who in ('steps', 'kind'):
    order = PEOPLE[who]
    for n in (1, 4, 15): cases.append([[a, b] if order.index(a) < order.index(b) else [b, a] for a, b in PAIRS[:n]])
cases += [[[5, 6]], [[3, 7]]] + [[rnd.sample(range(8), 2) for _ in range(n)] for n in (6, 12, 25)]
out = []
for picks in cases:
    for beta in (.25, .5, 1., 2.):
        p, l = fit(picks, beta)
        out.append(dict(picks=picks, beta=beta, p=[float(f'{v:.7g}') for v in p.tolist()], loss=round(l.item(), 7)))
path = pathlib.Path(__file__).resolve().parents[2] / 'tests/dpo.ref.json'
path.write_text(json.dumps(out, separators=(',', ':')))
print(len(out), '개', path.stat().st_size, 'bytes'); print([round(v * 100, 1) for v in out[10]['p']], out[10]['beta'], out[10]['loss'])
