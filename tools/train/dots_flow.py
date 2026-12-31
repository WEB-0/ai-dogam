"""정규화 흐름(flow): 둥근 점구름을 되돌릴 수 있는 변환 여러 번으로 휘어 초승달을 만든다. 점을 옮기는 계산은 src/sims/flow/algo.ts 가 브라우저에서 한다.

    cd <임시 폴더>      # 모양은 dots_fields.py 에 적은 대로 shapes.json 으로 먼저 내보낸다
    python tools/train/dots_flow.py train moon  calm=0.03 .      # 초승달 하나. 배우는 동안 모양 밖에 남는 점의 비율도 잰다
    python tools/train/dots_flow.py train moons calm=0.15 .      # 초승달 둘
    python tools/train/dots_flow.py pack .                       # 줄여서 src/sims/flow/warp.json 에 담고, 시험에 쓸 값(tests/flow.ref.json)을 적는다

변환 하나는 한 축을 그대로 두고, 그 값을 보고 다른 축을 늘이고 민다(NICE 와 Real NVP 의 방식). 그대로 둔 축을 알고 있으니 거꾸로 셈할 수 있다.
"""
import json, math, os, pathlib, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
import torch
from torch import nn

torch.set_num_threads(1)
ROOT = pathlib.Path(__file__).resolve().parents[2]
WIDE, TURNS = 24, 8


class Mix:
    """모양: 작고 둥근 점무리(가우시안) 여러 개를 이어 붙인 것"""
    def __init__(self, d):
        self.c = torch.tensor([d['x'], d['y']], dtype=torch.float32).T
        self.s, self.w = torch.tensor(d['s'], dtype=torch.float32), torch.tensor(d['w'], dtype=torch.float32)

    def draw(self, n, g):
        k = torch.multinomial(self.w, n, replacement=True, generator=g)
        return self.c[k] + torch.randn(n, 2, generator=g) * self.s[k, None]

    def off(self, p):
        """가장 가까운 점무리에서 표준편차의 3, 4, 5, 6배보다 멀리 떨어진 점의 비율(%)"""
        d = (torch.cdist(p, self.c) / self.s).min(1).values
        return [round(100 * (d > k).float().mean().item(), 3) for k in (3, 4, 5, 6)]

    def log(self, p):
        d = torch.cdist(p, self.c) ** 2 / self.s ** 2
        return torch.logsumexp(torch.log(self.w) - math.log(2 * math.pi) - 2 * torch.log(self.s) - d / 2, 1)


class Flow(nn.Module):
    """변환 TURNS 번. 짝수 번째는 세로, 홀수 번째는 가로를 늘이고 민다"""
    def __init__(self, turns=TURNS, h=WIDE):
        super().__init__()
        self.turns = turns
        self.a = nn.ParameterList([nn.Parameter(torch.randn(turns, h) * 1.2), nn.Parameter(torch.randn(turns, h) * 1.2)])       # 1 → h
        self.b = nn.ParameterList([nn.Parameter(torch.randn(turns, h, h) / math.sqrt(h)), nn.Parameter(torch.zeros(turns, h))])  # h → h
        self.c = nn.ParameterList([nn.Parameter(torch.zeros(turns, 2, h)), nn.Parameter(torch.zeros(turns, 2))])                  # h → 늘이는 몫, 미는 만큼

    def look(self, i, u):
        h = torch.tanh(u[:, None] * self.a[0][i] + self.a[1][i])
        h = torch.tanh(h @ self.b[0][i].T + self.b[1][i])
        o = h @ self.c[0][i].T + self.c[1][i]
        return 1.5 * torch.tanh(o[:, 0] / 1.5), o[:, 1]

    def forward(self, z, upto=None):
        x, y = z[:, 0], z[:, 1]
        for i in range(self.turns if upto is None else upto):
            if i % 2 == 0: s, t = self.look(i, x); y = y * torch.exp(s) + t
            else: s, t = self.look(i, y); x = x * torch.exp(s) + t
        return torch.stack([x, y], 1)

    def back(self, p):
        """거꾸로. 처음 자리와, 넓이가 줄어든 정도의 로그, 옮긴 거리(제곱)의 합"""
        x, y = p[:, 0], p[:, 1]; ld = walk = 0.0
        for i in reversed(range(self.turns)):
            if i % 2 == 0: s, t = self.look(i, x); y2 = (y - t) * torch.exp(-s); walk = walk + (y2 - y) ** 2; y = y2
            else: s, t = self.look(i, y); x2 = (x - t) * torch.exp(-s); walk = walk + (x2 - x) ** 2; x = x2
            ld = ld - s
        return torch.stack([x, y], 1), ld, walk


MARKS = (200, 400, 800, 1600, 3200, 6400, 10000, 15000, 20000)


def train(mix, steps=MARKS[-1], seed=1, batch=768, lr=5e-3, calm=0.03, turns=TURNS):
    torch.manual_seed(seed); g = torch.Generator().manual_seed(seed)
    net, avg = Flow(turns), Flow(turns); avg.load_state_dict(net.state_dict())
    opt = torch.optim.Adam(net.parameters(), lr=lr, betas=(0.9, 0.99)); began, acc, n, notes, probe = time.time(), 0.0, 0, [], torch.randn(100000, 2)
    for i in range(steps):
        for q in opt.param_groups: q['lr'] = lr * min(1, (i + 1) / 200) * (0.5 + 0.5 * math.cos(math.pi * i / steps)) + 1e-5
        z, ld, walk = net.back(mix.draw(batch, g))
        nll = (0.5 * (z ** 2).sum(1) - ld).mean() + math.log(2 * math.pi)
        opt.zero_grad(set_to_none=True); (nll + calm * walk.mean()).backward()      # 같은 결과라면 점을 덜 움직이는 길을 고르게 한다
        torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0); opt.step()
        with torch.no_grad():
            m = min(0.998, i / (i + 10))
            for p, q in zip(avg.parameters(), net.parameters()): p.mul_(m).add_(q, alpha=1 - m)
        acc += nll.item(); n += 1
        if i + 1 in MARKS:
            with torch.no_grad(): notes.append([i + 1, *mix.off(avg(probe))])
            print(f'{i + 1}/{steps} 음의 로그 확률 {acc / n:.4f}  모양에서 3·4·5·6σ 넘게 떨어진 점(%) {notes[-1][1:]}  {time.time() - began:.0f}초', flush=True); acc, n = 0.0, 0
    return avg, notes


if __name__ == '__main__':
    what, out = sys.argv[1], pathlib.Path(sys.argv[-1]); shapes = json.load(open(out / 'shapes.json'))
    if what == 'train':
        key = sys.argv[2]; o = dict(a.split('=') for a in sys.argv[3:-1]); mix = Mix(shapes[key]); turns = int(o.get('turns', TURNS))
        net, notes = train(mix, int(o.get('steps', MARKS[-1])), turns=turns, calm=float(o.get('calm', 0.03)), seed=int(o.get('seed', 1)))
        with torch.no_grad():
            p = mix.draw(100000, torch.Generator().manual_seed(9)); z, ld, _ = net.back(p)
            real = {'nll': round((0.5 * (z ** 2).sum(1) - ld).mean().item() + math.log(2 * math.pi), 4), 'best': round(-mix.log(p).mean().item(), 4), 'off': mix.off(p)}
        print('같은 진짜 점에서 잰 음의 로그 확률: 모델, 정답(이보다 작을 수 없다). 진짜 점 가운데 멀리 떨어진 것의 비율', real)
        torch.save({'net': net.state_dict(), 'notes': notes, 'real': real}, out / f"{o.get('name', key)}.pt")
    elif what == 'pack':
        from export_weights import pack, unpacked
        warp, ref = {}, {}
        for key in ('moon', 'moons'):
            d = torch.load(out / f'{key}.pt'); mix = Mix(shapes[key]); w = pack(d['net'], bits=16)
            net = Flow(len(d['net']['a.0'])).double(); net.load_state_dict({k: torch.tensor(v, dtype=torch.float64) for k, v in unpacked(w).items()})      # 줄인 뒤의 가중치로 시험 값을 만든다
            with torch.no_grad():
                z = torch.randn(40, 2, generator=torch.Generator().manual_seed(5), dtype=torch.float64); x = net(z); _, ld, _ = net.back(x)
                probe = torch.randn(100000, 2, generator=torch.Generator().manual_seed(6), dtype=torch.float64); p = net(probe)
                mix.c, mix.s = mix.c.double(), mix.s.double(); print(key, '줄인 뒤 모양에서 떨어진 점(%)', mix.off(p), d['real'])
                ref[key] = {'z': z.tolist(), 'three': net(z, 3).tolist(), 'x': x.tolist(), 'shrink': ld.tolist()}
            warp[key] = {'net': w, 'notes': d['notes'], 'real': d['real']}
        f = ROOT / 'src/sims/flow/warp.json'; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps(warp, separators=(',', ':'))); print(f, f.stat().st_size // 1024, 'KB')
        (ROOT / 'tests/flow.ref.json').write_text(json.dumps(ref, separators=(',', ':')))
