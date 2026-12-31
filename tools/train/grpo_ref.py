"""GRPO 편의 바깥 기준값. 논문의 목적식을 PyTorch 자동 미분으로 구한 기울기로 묶음마다 한 번씩 고친 확률.
  목적식(답 하나를 통째로 볼 때): (1/G) Σ min( 비율 × A, clip(비율, 1−ε, 1+ε) × A ),  A = (점수 − 묶음의 평균) ÷ 묶음의 표준편차,  비율 = 지금 확률 ÷ 뽑을 때의 확률
  묶음마다 한 번만 고치므로 비율은 늘 1이고 clip 은 걸리지 않는다. 처음 모델에 묶는 벌점(β)은 화면과 같이 0으로 둔다.
  답 여덟 개와 처음 확률은 src/worlds/align/answers.ts 와 같다.
python tools/train/grpo_ref.py  ->  tests/grpo.ref.json
"""
import json, pathlib, random
import torch

LINES = [[0], [1], [2, 3, 0], [4, 5, 1], [6, 7, 1], [8, 1], [8] * 4, [4] * 5]
FIRST = [.294, .15, .22, .1, .08, .15, .003, .003]
TEN, GOOD = [0, 1, 0, 1, 1, 1, 0, 0], [0, 1, 0, 1, 0, 1, 0, 0]      # 마지막 답이 10개인가, 맞고 풀이도 옳은가
STEP, EPS, ROUNDS = 0.2, 0.2, 25
C, logp0 = torch.tensor([[a.count(k) for k in range(9)] for a in LINES], dtype=torch.float64), torch.log(torch.tensor(FIRST, dtype=torch.float64))
logp = lambda theta: torch.log_softmax(logp0 + C @ theta, 0)

rnd, out = random.Random(171), []
for size in (1, 2, 3, 5, 8, 12):
    for strict in (False, True):
        theta, groups = torch.zeros(9, dtype=torch.float64), []
        for _ in range(ROUNDS):
            old = logp(theta).detach()
            picks = rnd.choices(range(8), weights=old.exp().tolist(), k=size); groups.append(picks)
            r = torch.tensor([(GOOD if strict else TEN)[i] for i in picks], dtype=torch.float64)
            sd = r.std(correction=0)
            A = (r - r.mean()) / sd if sd > 0 else torch.zeros_like(r)
            t = theta.clone().requires_grad_(True)
            ratio = (logp(t)[picks] - old[picks]).exp()
            goal = torch.min(ratio * A, ratio.clamp(1 - EPS, 1 + EPS) * A).mean()
            theta = theta + STEP * torch.autograd.grad(goal, t)[0]
        out.append(dict(size=size, strict=strict, groups=groups, theta=[round(v, 9) for v in theta.tolist()], p=[float(f'{v:.8g}') for v in logp(theta).exp().tolist()]))
path = pathlib.Path(__file__).resolve().parents[2] / 'tests/grpo.ref.json'
path.write_text(json.dumps(out, separators=(',', ':')))
print(len(out), '개', path.stat().st_size, 'bytes'); print([round(v * 100, 1) for v in out[8]['p']])
