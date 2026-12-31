"""깊은 신경망(src/worlds/depth)의 셈을 PyTorch 로 다시 해서 견줄 값을 만든다.
python depth_check.py 내보낸파일.json tests/fixtures/depth.json
nn.Linear, nn.BatchNorm1d, nn.LayerNorm, torch.optim.SGD 를 그대로 쓴다."""
import json, sys
import torch
from torch import nn

torch.set_num_threads(1)
src = json.load(open(sys.argv[1], encoding="utf8"))
dt = torch.float64
X = torch.tensor(src["X"], dtype=dt).reshape(-1, 64)
Y = torch.tensor(src["Y"])


class Net(nn.Module):
    def __init__(self, c):
        super().__init__()
        s = c["spec"]
        self.s = s
        self.fc = nn.ModuleList(nn.Linear(64, 64, dtype=dt) for _ in range(s["depth"]))
        self.out = nn.Linear(64, 10, dtype=dt)
        make = {"none": nn.Identity, "batch": lambda: nn.BatchNorm1d(64, dtype=dt), "layer": lambda: nn.LayerNorm(64, dtype=dt)}[s["norm"]]
        self.norm = nn.ModuleList(make() for _ in range(s["depth"]))
        with torch.no_grad():
            for f, w in zip([*self.fc, self.out], [*c["W"], c["out"]]):
                f.weight.copy_(torch.tensor(w, dtype=dt).reshape(64, -1).T)
                f.bias.zero_()

    def forward(self, x):
        h, a, act = [], x, torch.tanh if self.s["act"] == "tanh" else torch.relu
        for l, (f, n) in enumerate(zip(self.fc, self.norm)):
            if l % 2 == 0:
                keep = a
            v = n(f(a))
            if self.s["skip"] and l % 2 == 1:
                v = v + keep
            a = act(v)
            h.append(a)
        return h, self.out(a)


res = {}
for c in src["cases"]:
    net, ce = Net(c), nn.CrossEntropyLoss()
    opt = torch.optim.SGD(net.parameters(), lr=c["lr"])
    # 배우기 전: 앞의 40장을 batch 장씩 넣어 층마다의 값과 기울기를 잰다 (모으는 평균은 건드리지 않는다)
    keep = {k: v.clone() for k, v in net.state_dict().items()}
    hs, gs = [0.0] * c["spec"]["depth"], [0.0] * c["spec"]["depth"]
    for i in range(0, 40, c["batch"]):
        h, o = net(X[i : i + c["batch"]])
        for t in h:
            t.retain_grad()
        ce(o, Y[i : i + c["batch"]]).backward()
        for l, t in enumerate(h):
            hs[l] += float(t.detach().pow(2).sum())
            gs[l] += float(t.grad.pow(2).sum())
    net.load_state_dict(keep)
    opt.zero_grad()
    losses = []
    for ids in c["order"]:
        opt.zero_grad()
        loss = ce(net(X[ids])[1], Y[ids])
        loss.backward()
        opt.step()
        losses.append(float(loss.detach()))
    net.eval()
    with torch.no_grad():
        o = net(X)[1]
    res[c["name"]] = {
        "h": [(v / 2560) ** 0.5 for v in hs],
        "g": [(v / 2560) ** 0.5 for v in gs],
        "loss": losses,
        # #kit/nn.ts 의 교차 엔트로피는 확률을 1e-12 아래로 내리지 않는다
        "test": float(-o.softmax(1)[torch.arange(len(Y)), Y].clamp_min(1e-12).log().mean()),
        "right": int((o.argmax(1) == Y).sum()),
    }
    print(c["name"], [round(v, 4) for v in losses], round(res[c["name"]]["test"], 4), res[c["name"]]["right"])
json.dump(res, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False, indent=1)
print("gain tanh", nn.init.calculate_gain("tanh"), "relu", nn.init.calculate_gain("relu"), torch.__version__)
