"""PPO 편의 배우기를 파이썬으로 따로 짠 것. src/sims/ppo/algo.ts 와 견줄 바깥 기준이다.
묶은 목적함수 min(r·A, clip(r, 1−ε, 1+ε)·A) 의 기울기를 손으로 풀지 않고 PyTorch 의 자동 미분으로 얻고, torch.optim.SGD 로 고친다. 묶지 않은 것은 r·A 다. 짝은 a2c 편과 같다(pole_a2c_ref.py).
막대를 10초 버티는 동안 계산의 끝자리 차이가 눈에 보일 만큼 불어나므로, 달린 판은 화면의 것(--rounds)을 받아 쓰고 배우는 것만 여기서 따로 한다. 판마다 배우기 전의 θ 와 예상도 받아서 시작한다. 민 쪽은 여기서 구한 확률로 다시 뽑아 같은지 본다.

    node tools/train/pole_ppo.mts --rounds | OMP_NUM_THREADS=1 python tools/train/pole_ppo_ref.py > tests/ppo.ref.json
"""
import json
import sys
import numpy as np
import torch
from pole_a2c_ref import DT, FAR, HATS, KNOTS
from pole_ref import Rng


def study(seed, eps, times, alpha, rounds, beta=0.3):
    r = Rng(seed + 50000)
    theta = torch.zeros(len(KNOTS), requires_grad=True)
    guess = torch.zeros(len(KNOTS), requires_grad=True)
    actor, critic = torch.optim.SGD([theta], lr=alpha, maximize=True), torch.optim.SGD([guess], lr=beta)
    thetas, guesses, ratios = [], [], []
    for q in rounds:
        with torch.no_grad():
            theta.copy_(torch.tensor(q["h"])); guess.copy_(torch.tensor(q["v"]))
        X = torch.tensor(np.array([np.interp(q["u"], KNOTS, row) for row in HATS]).T)
        A, n, V = torch.tensor(q["a"], dtype=torch.float64), len(q["a"]), []
        old = torch.distributions.Bernoulli(logits=X[:n] @ theta).log_prob(A).detach()
        with torch.no_grad():
            assert q["a"] == [1 if r.next() < p else 0 for p in torch.sigmoid(X[:n] @ theta).tolist()]
        for k in range(n):
            now = X[k] @ guess
            with torch.no_grad():
                target = DT + FAR * (0.0 if q["fell"] and k == n - 1 else X[k + 1] @ guess)
            V.append(now.item())
            critic.zero_grad(); (0.5 * (target - now) ** 2).backward(); critic.step()
        g, G = 0.0 if q["fell"] else (X[n] @ guess).item(), []
        for _ in V:
            g = DT + FAR * g; G.append(g)
        adv = torch.tensor(G[::-1]) - torch.tensor(V)
        adv = (adv - adv.mean()) / (adv.std(unbiased=False) + 1e-8)
        ratio = lambda: (torch.distributions.Bernoulli(logits=X[:n] @ theta).log_prob(A) - old).exp()
        for _ in range(times):
            goal = torch.min(ratio() * adv, ratio().clamp(1 - eps, 1 + eps) * adv) if eps else ratio() * adv
            actor.zero_grad(); goal.sum().backward(); actor.step()
        thetas.append(theta.detach().tolist()); guesses.append(guess.detach().tolist()); ratios.append([ratio().min().item(), ratio().max().item()])
    return {"seed": seed, "eps": eps, "times": times, "alpha": alpha, "n": [len(q["a"]) for q in rounds], "theta": thetas, "guess": guesses, "ratio": ratios}


if __name__ == "__main__":
    torch.set_default_dtype(torch.float64)
    print(json.dumps([study(**q) for q in json.load(sys.stdin)]))
