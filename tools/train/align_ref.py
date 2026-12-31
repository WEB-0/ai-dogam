"""RLHF 편의 바깥 기준값. 답 여덟 개와 짝은 src/worlds/align/answers.ts 와 같다.
  채점 모델: scikit-learn 의 로지스틱 회귀 (절편 없음, L2)
  대답하는 모델: PyTorch 자동 미분으로 '세기 x 평균 점수 - KL' 을 끝까지 올린 확률
python tools/train/align_ref.py  ->  tests/align.ref.json
"""
import json, pathlib
import numpy as np, torch
from sklearn.linear_model import LogisticRegression

LINES = [[0], [1], [2, 3, 0], [4, 5, 1], [6, 7, 1], [8, 1], [8] * 4, [4] * 5]
FIRST = [.294, .15, .22, .1, .08, .15, .003, .003]
PAIRS = [[0, 3], [5, 2], [1, 5], [3, 1], [0, 4], [5, 3], [4, 1], [0, 1], [5, 4], [2, 3], [0, 5], [2, 1], [4, 3], [2, 0], [2, 4]]
PEOPLE = dict(steps=[3, 5, 1, 4, 2, 0, 7, 6], kind=[5, 3, 1, 4, 2, 0, 7, 6], short=[1, 3, 5, 4, 0, 2, 7, 6], wrong=[0, 2, 7, 6, 4, 1, 3, 5])
RIDGE = 0.5
C = np.array([[a.count(k) for k in range(9)] for a in LINES], float)

def reward(picks):
    X = np.array([C[a] - C[b] for a, b in picks]); y = np.ones(len(X), int)
    X, y = np.concatenate([X, -X]), np.concatenate([y, 0 * y])          # 두 방향을 모두 넣으니 자료가 두 배가 되어 누르는 정도도 두 배로
    m = LogisticRegression(alpha=2 * RIDGE, fit_intercept=False, tol=1e-12, max_iter=20000).fit(X, y)
    return m.coef_[0]

def policy(r, s):
    p0 = torch.tensor(FIRST, dtype=torch.float64); r = torch.tensor(r); z = torch.zeros(8, dtype=torch.float64, requires_grad=True)
    opt = torch.optim.LBFGS([z], lr=1, max_iter=4000, tolerance_grad=1e-13, tolerance_change=1e-16, line_search_fn='strong_wolfe')
    def loss():
        opt.zero_grad(); lp = torch.log_softmax(z, 0); p = lp.exp(); l = -(s * (p * r).sum() - (p * (lp - p0.log())).sum()); l.backward(); return l
    for _ in range(30): opt.step(loss)
    return torch.softmax(z, 0).detach().numpy()

out = []
for who, order in PEOPLE.items():
    for n in (1, 4, 15):
        picks = [[a, b] if order.index(a) < order.index(b) else [b, a] for a, b in PAIRS[:n]]
        w = reward(picks); r = C @ w
        out.append(dict(who=who, picks=picks, w=w.round(6).tolist(), policy=[[s, policy(r, s).round(6).tolist()] for s in (.5, 1, 2.5)]))
path = pathlib.Path(__file__).resolve().parents[2] / 'tests/align.ref.json'
path.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
for o in out: print(o['who'], len(o['picks']), np.round(o['w'], 3), np.round(o['policy'][1][1], 3))
