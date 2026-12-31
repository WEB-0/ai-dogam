"""가중치 초기화(src/sims/init)에서 보여 주는 사실이 우리 셈 밖에서도 일어나는지 PyTorch 만으로 센다.
열 층짜리 신경망을 PyTorch 의 난수로 처음부터 배워, 시작하는 크기마다 200장 가운데 몇 장을 맞히는지 적는다.
  node --experimental-transform-types tools/train/depth_export.mts 나갈파일.json   (그림 200장이 여기에 들어 있다)
  python tools/train/init_facts.py 나갈파일.json tests/init.ref.json"""
import json, math, sys
import torch
from torch import nn

torch.set_num_threads(1)
src = json.load(open(sys.argv[1], encoding="utf8"))
X = torch.tensor(src["X"], dtype=torch.float32).reshape(-1, 64)
Y = torch.tensor(src["Y"])
DEPTH, STEPS, LR, BATCH = 10, 300, 0.03, 20


class Net(nn.Module):
    def __init__(self, act, sd):
        super().__init__()
        self.fc = nn.ModuleList(nn.Linear(64, 64) for _ in range(DEPTH))
        self.out = nn.Linear(64, 10)
        self.act = torch.tanh if act == "tanh" else torch.relu
        for m in [*self.fc, self.out]:
            nn.init.normal_(m.weight, 0, sd)
            nn.init.zeros_(m.bias)

    def forward(self, x):
        h = []
        for f in self.fc:
            x = self.act(f(x))
            h.append(x)
        return h, self.out(x)


def run(act, sd, seed, adam=0.0, steps=STEPS):
    """(배우기 전 층마다 값의 크기, 맞힌 수. 숫자가 넘쳐 멈추면 그때까지 고친 횟수를 음수로)"""
    torch.manual_seed(seed)
    net, ce = Net(act, sd), nn.CrossEntropyLoss()
    opt = torch.optim.Adam(net.parameters(), lr=adam) if adam else torch.optim.SGD(net.parameters(), lr=LR)
    with torch.no_grad():
        size = [float(h.double().pow(2).mean().sqrt()) for h in net(X)[0]]
    n = 0
    while n < steps:
        p = torch.randperm(200)
        for i in range(0, 200, BATCH):
            loss = ce(net(X[p[i : i + BATCH]])[1], Y[p[i : i + BATCH]])
            if not math.isfinite(float(loss.detach())):
                return size, -n
            opt.zero_grad(); loss.backward(); opt.step()
            n += 1
            if n >= steps:
                break
    with torch.no_grad():
        o = net(X)[1]
    return size, int((o.argmax(1) == Y).sum()) if bool(torch.isfinite(o).all()) else -n


if __name__ == "__main__":
    SEEDS, res = range(1, 6), {}
    for act in ["relu", "tanh"]:
        for half in range(-8, -1):  # 2 의 half/2 제곱: 0.0625, 0.088, 0.125(자비에), 0.177(허), 0.25, 0.354, 0.5
            sd = 2 ** (half / 2)
            r = [run(act, sd, s) for s in SEEDS]
            res[f"{act} {half / 2}"] = {"size": [sum(math.log(max(q[0][l], 1e-30)) for q in r) / len(r) for l in range(DEPTH)], "right": [q[1] for q in r]}
            print(act, round(sd, 4), "10층", [f"{q[0][-1]:.2g}" for q in r], "맞힌 수(음수는 멈추기 전에 고친 횟수)", [q[1] for q in r], flush=True)
    json.dump(res, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False, indent=1)
    if len(sys.argv) > 3:
        for act, sd in [("relu", 2**-3.5), ("relu", 2**-3), ("relu", 2**-4), ("tanh", 2**-4), ("relu", 2**-2), ("tanh", 2**-1)]:
            print("Adam", act, round(sd, 4), [(steps, [run(act, sd, s, 1e-3, steps)[1] for s in range(1, 4)]) for steps in (300, 1500)], flush=True)
