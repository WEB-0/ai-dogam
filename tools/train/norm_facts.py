"""배치·층 정규화(src/sims/normalization)에서 보여 주는 값과 사실을 PyTorch 로 다시 구해 tests/normalization.ref.json 에 적는다.
1. 정해진 표를 nn.BatchNorm1d 와 nn.LayerNorm 에 넣은 값, 세 번 배운 뒤 모아 둔 평균과 폭으로 고른 값
2. 열 층짜리 신경망을 PyTorch 의 난수로 처음부터 배워, 시작하는 크기와 한 번에 넣는 수마다 200장 가운데 몇 장을 맞히는지
  node --experimental-transform-types tools/train/depth_export.mts 나갈파일.json   (그림 200장이 여기에 들어 있다)
  python tools/train/norm_facts.py 나갈파일.json tests/normalization.ref.json"""
import json, math, sys
import torch
from torch import nn

torch.set_num_threads(1)
src = json.load(open(sys.argv[1], encoding="utf8"))
X = torch.tensor(src["X"], dtype=torch.float32).reshape(-1, 64)
Y = torch.tensor(src["Y"])
DEPTH, SEEN, LR = 10, 6000, 0.03


class Net(nn.Module):
    def __init__(self, sd, norm):
        super().__init__()
        make = {"none": nn.Identity, "batch": lambda: nn.BatchNorm1d(64), "layer": lambda: nn.LayerNorm(64)}[norm]
        self.fc = nn.ModuleList(nn.Linear(64, 64) for _ in range(DEPTH))
        self.norm = nn.ModuleList(make() for _ in range(DEPTH))
        self.out = nn.Linear(64, 10)
        for m in [*self.fc, self.out]:
            nn.init.normal_(m.weight, 0, sd)
            nn.init.zeros_(m.bias)

    def forward(self, x):
        for f, n in zip(self.fc, self.norm):
            x = torch.relu(n(f(x)))
        return self.out(x)


def run(norm, sd, batch, seed):
    """그림 6000장을 본 뒤 맞힌 수. 숫자가 넘쳐 멈추면 0"""
    torch.manual_seed(seed)
    net, ce, seen = Net(sd, norm), nn.CrossEntropyLoss(), 0
    opt = torch.optim.SGD(net.parameters(), lr=LR * batch / 20)
    while seen < SEEN:
        p = torch.randperm(200)
        for i in range(0, 200, batch):
            loss = ce(net(X[p[i : i + batch]]), Y[p[i : i + batch]])
            if not math.isfinite(float(loss.detach())):
                return 0
            opt.zero_grad(); loss.backward(); opt.step()
            seen += batch
    net.eval()
    with torch.no_grad():
        return int((net(X).argmax(1) == Y).sum())


def sheet(n, k):
    """시험 파일과 똑같이 만드는 표"""
    return torch.tensor([[(1 + 0.3 * k) * math.sin(1.7 * i + 0.9 * j) + math.cos(0.4 * j) + 0.2 * k for j in range(64)] for i in range(n)], dtype=torch.float64)


bn, ln = nn.BatchNorm1d(64, dtype=torch.float64), nn.LayerNorm(64, dtype=torch.float64)
with torch.no_grad():
    res = {"batch": bn(sheet(6, 0)).flatten().tolist(), "layer": ln(sheet(6, 0)).flatten().tolist()}
    for k in [1, 2]:
        bn(sheet(6, k))
    bn.eval()
    res["stored"] = bn(sheet(1, 3)).flatten().tolist()
res = {k: [round(v, 6) for v in q] for k, q in res.items()}
SEEDS = range(1, 6)
res["place"], res["size"] = {}, {}
for half in range(-8, -1):
    res["place"][str(half / 2)] = {m: [run(m, 2 ** (half / 2), 20, s) for s in SEEDS] for m in ["none", "batch", "layer"]}
    print(half / 2, res["place"][str(half / 2)], flush=True)
for b in [2, 4, 10]:
    res["size"][str(b)] = {m: [run(m, 2**-3.5, b, s) for s in SEEDS] for m in ["none", "batch", "layer"]}
    print("한 번에", b, res["size"][str(b)], flush=True)
json.dump(res, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False)
