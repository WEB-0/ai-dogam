"""SAC 편의 배우기를 파이썬으로 따로 짠 것. src/sims/sac/algo.ts 와 견줄 바깥 기준이다.
난수만 같은 것을 쓰고 나머지는 모두 여기서 다시 계산한다. 물리는 NumPy 로 푼 연립방정식(pole_truth.py), 세기의 곡선은 torch.distributions 의 정규분포에 tanh 를 씌운 것,
기울기는 손으로 풀지 않고 PyTorch 의 자동 미분, 고치기는 torch.optim.SGD 다. 표는 매듭마다 뾰족한 산 모양 함수를 놓고 섞어 읽는다. 처음부터 몇 판을 배운 뒤 점수와, 아무 데나 고른 막대의 모습에서 읽은 값을 적는다.
곡선의 평균, 표준편차, 엔트로피는 SciPy 의 적분으로 구한다.

    OMP_NUM_THREADS=1 python tools/train/pole_sac_ref.py > tests/sac.ref.json
"""
import json
import math
import sys
import torch
from scipy.integrate import quad
from scipy.stats import norm
from pole_ref import Rng
from pole_truth import accel, DT, FORCE, TIP

A, W, J, FAST = 24, 13, 5, 12.0
STEPS, HOLD, SAVE, GAMMA, REPLAY = 100, 5, 0.3, 0.95, 15
dice = Rng(4242)
NOISE = [dice.normal() for _ in range(4096)]
Tanh = torch.distributions.transforms.TanhTransform


def hats(z, n, loop=False):
    d = torch.abs(z - torch.arange(n))
    return torch.clamp(1 - (torch.minimum(d, n - d) if loop else d), min=0)


def place(s):
    """막대의 모습이 매듭마다 갖는 몫"""
    a = math.atan2(math.sin(s[2]), math.cos(s[2]))
    turn = hats(torch.tensor((a + math.pi) / (2 * math.pi) * A), A, loop=True)
    return torch.outer(turn, hats(torch.tensor((min(FAST, max(-FAST, s[3])) + FAST) / 2), W)).flatten()


def study(seed, alpha, episodes):
    r, r2 = Rng(seed), Rng(seed + 50000)
    mu, ls = torch.zeros(A * W, requires_grad=True), torch.full((A * W,), -0.3, requires_grad=True)
    q = torch.full((A * W, J), (0.9 * SAVE + alpha * math.log(2)) / (1 - GAMMA), requires_grad=True)
    critic, actor = torch.optim.SGD([q], lr=1.0), torch.optim.SGD([mu, ls], lr=0.2, maximize=True)

    def draw(w, e):
        """곡선에서 뽑은 세기와 그 확률의 로그"""
        squash, m, sd = Tanh(cache_size=1), w @ mu, (w @ ls).exp()
        a = squash(m + sd * e)
        return a, torch.distributions.TransformedDistribution(torch.distributions.Normal(m, sd), [squash]).log_prob(a)

    worth = lambda w, a: (w @ q) @ hats((a + 1) * 2, J)
    mem, out = [], []
    for _ in range(episodes):
        u, v = r.next(), r.next()
        s, total = [0.0, 0.0, math.pi - 0.05 + 0.1 * u, -0.05 + 0.1 * v], 0.0
        for _ in range(STEPS):
            w = place(s)
            with torch.no_grad():
                a = draw(w, NOISE[int(r.next() * 4096)])[0].item()
            for _ in range(HOLD):
                cart, pole = accel(s[1], s[2], s[3], FORCE * a)
                s = [s[0] + DT * s[1], s[1] + DT * cart, s[2] + DT * s[3], s[3] + DT * pole]
            won = (1.0 if math.cos(s[2]) > math.cos(TIP) else 0.0) + SAVE * (1 - a * a)
            total += won
            mem.append((w, torch.tensor(a), won, place(s)))
            for _ in range(REPLAY):
                w0, act, got, w1 = mem[int(r2.next() * len(mem))]
                pick = int(r2.next() * 4096 * 4096)
                with torch.no_grad():
                    b, logp = draw(w1, NOISE[pick % 4096])
                    target = got + GAMMA * (worth(w1, b) - alpha * logp)
                critic.zero_grad(); (0.5 * (target - worth(w0, act)) ** 2).backward(); critic.step()
                b, logp = draw(w0, NOISE[pick // 4096])
                actor.zero_grad(); (worth(w0, b) - alpha * logp).backward(); actor.step()
                with torch.no_grad():
                    mu.clamp_(-3, 3); ls.clamp_(-4, 0.5)
        out.append(total)
        print(seed, alpha, total, file=sys.stderr)
    probe, reads = Rng(7), []
    with torch.no_grad():
        for _ in range(40):
            s = [0, 0, (2 * probe.next() - 1) * math.pi, (2 * probe.next() - 1) * 11]
            w = place(s)
            reads.append([s[2], s[3], (w @ mu).item(), (w @ ls).item(), *(w @ q).tolist()])
    return {"seed": seed, "alpha": alpha, "out": out, "reads": reads}


def bell(m, l):
    sd, p = math.exp(l), lambda u: math.exp(-((u - m) / math.exp(l)) ** 2 / 2) / (math.exp(l) * math.sqrt(2 * math.pi))
    mean = lambda f: quad(lambda u: p(u) * f(u), m - 9 * sd, m + 9 * sd, epsabs=1e-12, limit=400)[0]
    a = mean(math.tanh)
    return {"m": m, "l": l, "left": float(norm.cdf(-m / sd)), "mean": 10 * a, "sd": 10 * math.sqrt(mean(lambda u: (math.tanh(u) - a) ** 2)), "H": -mean(lambda u: math.log(p(u)) - 2 * (math.log(2) - abs(u) - math.log1p(math.exp(-2 * abs(u)))))}


if __name__ == "__main__":
    torch.set_default_dtype(torch.float64)
    torch.set_num_threads(1)
    print(json.dumps({"runs": [study(14, 0.0, 3), study(14, 0.1, 5), study(3, 1.0, 3)], "bells": [bell(m, l) for m in (0.0, -0.4, 1.5) for l in (-3.5, -1.2, -0.3, 0.4)]}))
