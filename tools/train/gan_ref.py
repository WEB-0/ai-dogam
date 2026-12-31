"""겨루기 한 판의 셈(src/sims/gan)을 PyTorch 의 자동 미분, torch.optim.Adam 과 견주기 위한 값.

    python tools/train/gan_ref.py        # tests/gan.ref.json 을 적는다

처음 가중치와 자료는 두 쪽이 똑같이 만들 수 있는 간단한 식(num)으로 채운다.
"""
import json, pathlib
import torch
from torch import nn

H, B = 32, 64
torch.set_default_dtype(torch.float64)
num = lambda n, salt, scale: torch.tensor([(((i + 1) * 7919 + salt * 104729) % 10007) / 10007 - 0.5 for i in range(n)]) * scale


class Net(nn.Module):
    def __init__(self, O, leak, salt):
        super().__init__()
        self.a, self.b, self.c, self.act = nn.Linear(2, H), nn.Linear(H, H), nn.Linear(H, O), nn.LeakyReLU(leak) if leak else nn.ReLU()
        p, i = num(3 * H + H * H + H + O * H + O, salt, 0.8), 0
        def take(n):
            nonlocal i; i += n; return p[i - n:i]
        with torch.no_grad():      # 화면 쪽은 '들어오는 칸마다 나가는 32칸'의 차례로 적으므로 뒤집어 넣는다
            self.a.weight.copy_(take(2 * H).view(2, H).T); self.a.bias.copy_(take(H))
            self.b.weight.copy_(take(H * H).view(H, H).T); self.b.bias.copy_(take(H))
            self.c.weight.copy_(take(O * H).view(O, H)); self.c.bias.copy_(take(O))

    def forward(self, x): return self.c(self.act(self.b(self.act(self.a(x)))))
    def flat(self): return torch.cat([self.a.weight.T.flatten(), self.a.bias, self.b.weight.T.flatten(), self.b.bias, self.c.weight.flatten(), self.c.bias])


out, rounds, k, lr = {}, 3, 2, 0.002
G, D, loss = Net(2, 0, 1), Net(1, 0.2, 2), nn.BCEWithLogitsLoss()
og, od = torch.optim.Adam(G.parameters(), lr, (0.5, 0.99)), torch.optim.Adam(D.parameters(), lr, (0.5, 0.99))
for r in range(rounds):
    real, z = num(2 * B, 10 + r, 5).view(B, 2), num(2 * B * (k + 1), 20 + r, 4).view(k + 1, B, 2)
    od.zero_grad(); (loss(D(real), torch.ones(B, 1)) + loss(D(G(z[0]).detach()), torch.zeros(B, 1))).backward(); od.step()
    for t in range(1, k + 1):
        og.zero_grad(); loss(D(G(z[t])), torch.ones(B, 1)).backward(); og.step()
    if r == 0: out['one'] = {'maker': G.flat()[::37].tolist(), 'judge': D.flat()[::37].tolist()}
probe = num(40, 30, 5).view(20, 2)
out['end'] = {'maker': G.flat()[::37].tolist(), 'judge': D.flat()[::37].tolist(), 'made': G(probe).flatten().tolist(), 'said': torch.sigmoid(D(probe)).flatten().tolist()}
p = pathlib.Path(__file__).resolve().parents[2] / 'tests/gan.ref.json'
p.write_text(json.dumps(out)); print(p, p.stat().st_size // 1024, 'KB')
