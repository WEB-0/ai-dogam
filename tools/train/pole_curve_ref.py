"""정책 경사 편의 배우기를 파이썬으로 따로 짜서 같은 씨앗으로 처음 몇 판을 돌린다. src/sims/reinforce/algo.ts 와 견줄 바깥 기준이다.
θ 를 고치는 기울기는 식을 손으로 풀지 않고 PyTorch 의 자동 미분으로 log π 에서 얻고, torch.optim.SGD 로 고친다. 물리는 NumPy 로 푼 연립방정식이다(pole_truth.py). 난수만 같은 것을 쓴다.

    OMP_NUM_THREADS=1 python tools/train/pole_curve_ref.py > tests/reinforce.ref.json
"""
import json
import math
import numpy as np
import torch
from pole_ref import Rng, Trial

KNOTS = np.arange(-12, 13, 4.0)
HATS = np.eye(len(KNOTS))


def study(seed, alpha, rounds):
    trial, r = Trial(Rng(seed)), Rng(seed + 50000)
    theta = torch.zeros(len(KNOTS), requires_grad=True)
    sgd = torch.optim.SGD([theta], lr=alpha, maximize=True)
    kept = []
    for _ in range(rounds):
        logs, n = [], len(trial.out)
        while len(trial.out) == n:
            u = math.degrees(trial.s[2] + 0.1 * trial.s[3])
            hat = torch.tensor([np.interp(u, KNOTS, row) for row in HATS])
            pi = torch.distributions.Bernoulli(logits=hat @ theta)
            a = 1 if r.next() < pi.probs.item() else 0
            logs.append(pi.log_prob(torch.tensor(float(a))))
            trial.push(a)
        sgd.zero_grad()
        (trial.out[-1] * torch.stack(logs).sum()).backward()
        sgd.step()
        kept.append(theta.detach().tolist())
    return {"seed": seed, "alpha": alpha, "out": np.round(trial.out, 2).tolist(), "theta": kept}


if __name__ == "__main__":
    print(json.dumps([study(3, 0.3, 40), study(14, 1.0, 12)]))
