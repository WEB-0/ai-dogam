"""액터-크리틱 편의 배우기를 파이썬으로 따로 짜서 같은 씨앗으로 처음 몇십 판을 돌린다. src/sims/a2c/algo.ts 와 견줄 바깥 기준이다.
θ 와 짝의 예상을 고치는 기울기는 식을 손으로 풀지 않고 PyTorch 의 자동 미분으로 얻는다: 정책은 δ·log π, 짝은 (표적 − 예상)² / 2 의 기울기이고 δ 와 표적은 상수로 본다. 고치는 것은 torch.optim.SGD. 물리는 NumPy 로 푼 연립방정식이다(pole_truth.py). 난수만 같은 것을 쓴다.
아울러 정책을 반반으로 묶어 두고 짝만 배우게 했을 때 이르러야 할 예상을, 겪은 걸음을 모두 모아 연립방정식 하나로 푼다(LSTD).

    OMP_NUM_THREADS=1 python tools/train/pole_a2c_ref.py > tests/a2c.ref.json
"""
import json
import math
import numpy as np
import torch
from pole_ref import Rng, Trial

KNOTS = np.arange(-12, 13, 4.0)
HATS = np.eye(len(KNOTS))
FAR, DT = 0.98, 0.02


def hat(s):
    u = math.degrees(s[2] + 0.1 * s[3])
    return torch.tensor([np.interp(u, KNOTS, row) for row in HATS])


def study(seed, alpha, beta, rounds, first=None):
    trial, r = Trial(Rng(seed)), Rng(seed + 50000)
    theta = torch.zeros(len(KNOTS), requires_grad=True)
    guess = torch.tensor(first or [0.0] * len(KNOTS), requires_grad=True)
    actor, critic = torch.optim.SGD([theta], lr=alpha, maximize=True), torch.optim.SGD([guess], lr=beta)
    thetas, guesses = [], []
    while len(trial.out) < rounds:
        n, x = len(trial.out), hat(trial.s)
        pi = torch.distributions.Bernoulli(logits=x @ theta)
        a = 1 if r.next() < pi.probs.item() else 0
        s, fell = trial.push(a)
        with torch.no_grad():
            target = DT + FAR * (0.0 if fell else hat(s) @ guess)
            delta = target - x @ guess
        actor.zero_grad(); critic.zero_grad()
        (delta * pi.log_prob(torch.tensor(float(a)))).backward()
        (0.5 * (target - x @ guess) ** 2).backward()
        actor.step(); critic.step()
        if len(trial.out) > n:
            thetas.append(theta.detach().tolist()); guesses.append(guess.detach().tolist())
    return {"seed": seed, "alpha": alpha, "beta": beta, "first": first, "out": np.round(trial.out, 2).tolist(), "theta": thetas, "guess": guesses}


def fixed(seed, rounds):
    trial, r = Trial(Rng(seed)), Rng(seed + 50000)
    A, b = np.zeros((7, 7)), np.zeros(7)
    while len(trial.out) < rounds:
        x = hat(trial.s).numpy()
        s, fell = trial.push(1 if r.next() < 0.5 else 0)
        y = np.zeros(7) if fell else hat(s).numpy()
        A += np.outer(x, x - FAR * y); b += DT * x
    return {"seed": seed, "rounds": rounds, "guess": np.linalg.solve(A, b).tolist()}


if __name__ == "__main__":
    torch.set_default_dtype(torch.float64)
    print(json.dumps({"runs": [study(14, 1.0, 0.3, 32), study(3, 1.0, 0.1, 30, (np.abs(KNOTS) / 12).tolist())], "fixed": fixed(5, 4000)}))
