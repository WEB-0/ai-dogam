"""DQN 편의 신경망과 점수표를 파이썬으로 따로 짜서 같은 씨앗으로 처음 몇 판을 돌린다. src/sims/dqn/algo.ts 와 견줄 바깥 기준이다.
신경망은 PyTorch(자동 미분, torch.optim.Adam), 물리는 NumPy 로 푼 연립방정식이다. 난수만 같은 것을 쓴다.

    OMP_NUM_THREADS=1 python tools/train/pole_ref.py > tests/dqn.ref.json
"""
import json
import math
import numpy as np
import torch
from pole_truth import accel, BLOW, DT, FORCE, GAMMA, GUST, TIP, WIDE

torch.set_default_dtype(torch.float64)
torch.set_num_threads(1)
M, STEPS, BATCH, COPY, KEEP, HIDE = 2**32 - 1, 500, 32, 100, 15000, 16


class Rng:
    def __init__(self, seed):
        self.a = seed * 2654435761 & M

    def next(self):
        self.a = t = (self.a + 0x6D2B79F5) & M
        t = (t ^ t >> 15) * (t | 1) & M
        t ^= (t + ((t ^ t >> 7) * (t | 61) & M)) & M
        return (t ^ t >> 14) / 2**32

    def normal(self):
        u, v = 1 - self.next(), self.next()
        return math.sqrt(-2 * math.log(u)) * math.cos(2 * math.pi * v)


class Trial:
    def __init__(self, r):
        self.r, self.k, self.out = r, 0, []
        self.s = self.start()

    def start(self):
        return [-0.05 + 0.1 * self.r.next() for _ in range(4)]

    def push(self, right):
        x, v, a, w = self.s
        cart, pole = accel(v, a, w, FORCE if right else -FORCE)
        s = [x + DT * v, v + DT * cart, a + DT * w, w + DT * pole]
        fell = abs(s[2]) > TIP
        if not fell:
            u, z = self.r.next(), self.r.next()
            if u < BLOW:
                s[3] += GUST * (2 * z - 1)
            self.k += 1
        over = fell or self.k >= STEPS
        self.s = s
        if over:
            self.out.append((self.k + 1 if fell else self.k) * DT)
            self.k, self.s = 0, self.start()
        return s, fell


def study(seed, steps, make):
    """겪고 기억하고 되풀이하는 바깥 틀. make 가 (고르는 법, 배우는 법)을 준다."""
    trial, r, mem = Trial(Rng(seed)), Rng(seed + 50000), []
    pick, learn = make(r)
    for t in range(1, steps + 1):
        s, u, v = trial.s, r.next(), r.next()
        a = int(v >= 0.5) if u < max(0.05, 1 - 0.95 * (t - 1) / 1000) else pick(s[2] / TIP, s[3] / WIDE)
        n, fell = trial.push(a)
        mem.append((s[2] / TIP, s[3] / WIDE, n[2] / TIP, n[3] / WIDE, 0 if fell else 0.03 * (1 - abs(n[2]) / TIP), a, fell))
        assert len(mem) <= KEEP
        if t >= BATCH:
            learn([mem[int(r.next() * len(mem))] for _ in range(BATCH)], t)
    return trial.out


def network(r):
    net, aim = (torch.nn.Sequential(torch.nn.Linear(2, HIDE), torch.nn.Softsign(), torch.nn.Linear(HIDE, 2)) for _ in range(2))
    with torch.no_grad():
        for layer, sd, bias in ((net[0], math.sqrt(1 / 2), 0.0), (net[2], 0.1 * math.sqrt(1 / HIDE), 0.5)):
            for j in range(layer.weight.shape[0]):
                for i in range(layer.weight.shape[1]):
                    layer.weight[j, i] = sd * r.normal()
            layer.bias.fill_(bias)
    aim.load_state_dict(net.state_dict())
    adam = torch.optim.Adam(net.parameters(), lr=0.002)

    def pick(u, v):
        with torch.no_grad():
            q = net(torch.tensor([u, v]))
        return int(q[1] > q[0])

    def learn(batch, t):
        x = torch.tensor([b[:5] for b in batch])
        a, end = torch.tensor([b[5] for b in batch]), torch.tensor([float(b[6]) for b in batch])
        with torch.no_grad():
            y = x[:, 4] + GAMMA * (1 - end) * aim(x[:, 2:4]).max(1).values
        loss = 0.5 * ((net(x[:, :2])[torch.arange(BATCH), a] - y) ** 2).mean()
        adam.zero_grad()
        loss.backward()
        adam.step()
        if t % COPY == 0:
            aim.load_state_dict(net.state_dict())

    network.net = net
    return pick, learn


def table(n):
    def make(_):
        q = np.full((n, n, 2), 0.5)
        at = lambda z: min(n - 1, max(0, math.floor((z + 1) / 2 * n)))

        def learn(batch, t):
            for u, v, u2, v2, r, a, end in batch:
                y = r + (0 if end else GAMMA * q[at(v2), at(u2)].max())
                q[at(v), at(u), a] += 0.2 * (y - q[at(v), at(u), a])

        table.q = q
        return (lambda u, v: int(q[at(v), at(u), 1] > q[at(v), at(u), 0])), learn
    return make


if __name__ == "__main__":
    out = study(3, 900, network)
    w1, b1, w2, b2 = (p.detach().numpy() for p in network.net.parameters())
    p = np.concatenate([np.concatenate([np.append(w[j], b[j]) for j in range(len(b))]) for w, b in ((w1, b1), (w2, b2))])
    grid_out = study(3, 900, table(12))
    print(json.dumps({"seed": 3, "steps": 900, "net": {"out": np.round(out, 2).tolist(), "p": p.tolist()}, "grid": {"n": 12, "out": np.round(grid_out, 2).tolist(), "q": table.q.ravel().tolist()}}))
