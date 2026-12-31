"""ResNet(src/sims/resnet)에서 보여 주는 사실을 PyTorch 만으로 처음부터 다시 배워 세고 tests/resnet.ref.json 에 적는다.
가중치도 섞는 차례도 PyTorch 의 난수로 뽑으니 우리 셈과 숫자가 똑같지는 않다. 씨앗 1–5 의 범위를 견준다.
1. 층 수와 지름길마다 200번 고친 뒤, 배운 그림 200장과 처음 보는 그림 1,000장 가운데 맞힌 수
2. 열 층짜리에서 층을 두 개씩 빼 보았을 때 맞힌 수
3. 층마다의 값에서 무늬가 가장 닮은 다른 그림이 같은 숫자인 그림의 수 (배우기 전과 배운 뒤, 서른 층)
  python tools/train/resnet_facts.py tests/resnet.ref.json
지름길 없는 20층과 30층을 열 배 오래 가르친 결과(algo.ts 의 LONGER)는 파일에 적지 않고 보여 주기만 한다.
  python tools/train/resnet_facts.py long"""
import base64, json, math, re, sys
import torch
from torch import nn

torch.set_num_threads(1)
STEPS, BATCH, LR, SEEDS = 200, 20, 0.1, range(1, 6)


def digits(name):
    """src/worlds/digits 의 8×8 그림을 푼다. 한 바이트에 두 칸씩 들어 있다"""
    s = open(f"src/worlds/digits/{name}.ts", encoding="utf8").read()
    raw = base64.b64decode(re.search(r"DATA = '([^']+)'", s)[1])
    x = torch.tensor([v / 15 for b in raw for v in (b >> 4, b & 15)], dtype=torch.float32).reshape(-1, 64)
    return x, torch.tensor([int(c) for c in re.search(r"LABELS = '(\d+)'", s)[1]])


X, Y = digits("train8")
Xt, Yt = digits("digits8")
mid, wide = X.mean(), X.std(correction=0)
X, Xt = (X - mid) / wide, (Xt - mid) / wide


class Net(nn.Module):
    def __init__(self, depth, skip):
        super().__init__()
        self.skip = skip
        self.fc = nn.ModuleList(nn.Linear(64, 64) for _ in range(depth))
        self.norm = nn.ModuleList(nn.BatchNorm1d(64) for _ in range(depth))
        self.out = nn.Linear(64, 10)
        for m in [*self.fc, self.out]:
            nn.init.normal_(m.weight, 0, math.sqrt(2 / 64))
            nn.init.zeros_(m.bias)

    def forward(self, x, gone=None, seen=None):
        for b in range(len(self.fc) // 2):
            if b != gone:
                v = self.norm[2 * b + 1](self.fc[2 * b + 1](torch.relu(self.norm[2 * b](self.fc[2 * b](x)))))
                x = torch.relu(v + x if self.skip else v)
            if seen is not None:
                seen.append(x)
        return self.out(x)


def mates(h):
    """값 64개의 무늬(상관)가 가장 닮은 다른 그림이 같은 숫자인 그림의 수"""
    z = h - h.mean(1, keepdim=True)
    z = z / z.norm(dim=1, keepdim=True).clamp_min(1e-12)
    c = z @ z.T
    c.fill_diagonal_(-9)
    return int((Y[c.argmax(1)] == Y).sum())


@torch.no_grad()
def layers(net):
    seen = []
    net(X, seen=seen)
    return [mates(h) for h in seen]


def run(depth, skip, seed, steps=STEPS):
    torch.manual_seed(seed)
    net, ce, k = Net(depth, skip), nn.CrossEntropyLoss(), 0
    opt = torch.optim.SGD(net.parameters(), lr=LR)
    start = layers(net)  # 배우기 전에는 함께 넣은 200장의 평균과 폭으로 맞춘다
    for m in net.norm:
        m.reset_running_stats()
    while k < steps:
        p = torch.randperm(200)
        for i in range(0, 200, BATCH):
            loss = ce(net(X[p[i : i + BATCH]]), Y[p[i : i + BATCH]])
            opt.zero_grad(); loss.backward(); opt.step()
            k += 1
    net.eval()
    with torch.no_grad():
        right = int((net(X).argmax(1) == Y).sum())
        unseen = int((net(Xt).argmax(1) == Yt).sum())
        gone = [int((net(X, gone=b).argmax(1) == Y).sum()) for b in range(depth // 2)]
    return {"right": right, "unseen": unseen, "gone": gone, "start": start, "end": layers(net)}


if sys.argv[1] == "long":
    for depth in [20, 30]:
        print(depth, [run(depth, False, s, 10 * STEPS)["right"] for s in SEEDS], flush=True)
    sys.exit()
res = {}
for depth in [2, 6, 10, 14, 18, 22, 26, 30]:
    for skip in [False, True]:
        r = [run(depth, skip, s) for s in SEEDS]
        q = res[f"{depth} {'skip' if skip else 'plain'}"] = {"right": [v["right"] for v in r], "unseen": [v["unseen"] for v in r]}
        if depth == 10:
            q["gone"] = [v["gone"] for v in r]
        if depth == 30:
            q["start"], q["end"] = [v["start"] for v in r], [v["end"] for v in r]
        print(depth, skip, q["right"], q["unseen"], q.get("gone", ""), flush=True)
json.dump(res, open(sys.argv[1], "w", encoding="utf8"), ensure_ascii=False)
