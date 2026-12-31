"""흩어진 점을 모양으로 모으는 작은 신경망 둘: 확산 모델(diffusion)과 플로 매칭(flow-matching). 점을 옮기는 계산은 src/worlds/dots/field.ts 가 브라우저에서 한다.

    cd <임시 폴더>
    node --experimental-strip-types -e "import('<프로젝트>/src/worlds/dots/shapes.ts').then(({SHAPES})=>require('fs').writeFileSync('shapes.json',JSON.stringify(Object.fromEntries(Object.entries(SHAPES).map(([k,s])=>[k,{x:[...s.x],y:[...s.y],s:[...s.s],w:[...s.w]}])))))"
    python tools/train/dots_fields.py denoise heart .     # 확산 모델: 잡음 섞인 자리를 보고 섞인 잡음을 가려낸다
    python tools/train/dots_fields.py denoise ring  .
    python tools/train/dots_fields.py match   heart .     # 플로 매칭: 자리와 시각마다 놓인 화살표
    python tools/train/dots_fields.py pack          .     # 줄여서 src/worlds/dots/fields.json 에 담고, 시험에 쓸 값과 걸음 수별 결과를 적는다

두 모델은 크기, 배우는 횟수, 자료가 모두 같다. 정답으로 준 것만 다르다.
"""
import json, math, os, pathlib, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np
import torch
from torch import nn

torch.set_num_threads(1)
ROOT = pathlib.Path(__file__).resolve().parents[2]
WIDE, FEATS = 64, 7


class Mix:
    """모양: 작고 둥근 점무리(가우시안) 여러 개를 이어 붙인 것"""
    def __init__(self, d):
        self.c = torch.tensor([d['x'], d['y']], dtype=torch.float32).T
        self.s, self.w = torch.tensor(d['s'], dtype=torch.float32), torch.tensor(d['w'], dtype=torch.float32)

    def draw(self, n, g):
        k = torch.multinomial(self.w, n, replacement=True, generator=g)
        return self.c[k] + torch.randn(n, 2, generator=g) * self.s[k, None]

    def on(self, p):
        """가장 가까운 점무리에서 표준편차의 3배 안에 든 점의 비율"""
        return ((torch.cdist(p, self.c) / self.s).min(1).values <= 3).float().mean().item()


def feats(t):
    """시각 하나를 여러 물결의 높이로 바꾼다. 신경망이 이른 때와 늦은 때를 가려 듣기 쉽다"""
    a = math.pi * t
    return torch.stack([t * 2 - 1, torch.sin(a), torch.cos(a), torch.sin(2 * a), torch.cos(2 * a), torch.sin(4 * a), torch.cos(4 * a)], -1)


class Field(nn.Module):
    """(자리, 시각) → 화살표. 숨은 층 셋, 층마다 시각을 다시 알려 준다"""
    def __init__(self, h=WIDE):
        super().__init__()
        self.a = nn.ModuleList([nn.Linear(2, h), nn.Linear(h, h), nn.Linear(h, h), nn.Linear(h, 2)])
        self.t = nn.ModuleList([nn.Linear(FEATS, h, bias=False) for _ in range(3)])
        nn.init.zeros_(self.a[3].weight); nn.init.zeros_(self.a[3].bias)

    def forward(self, x, t):
        f, h = feats(t), x
        for a, b in zip(self.a, self.t):
            h = torch.nn.functional.silu(a(h) + b(f))
        return self.a[3](h)


def train(kind, mix, steps, seed=1, batch=1024, lr=4e-3):
    torch.manual_seed(seed)
    g = torch.Generator().manual_seed(seed)
    net, avg = Field(), Field()
    avg.load_state_dict(net.state_dict())
    opt = torch.optim.Adam(net.parameters(), lr=lr, betas=(0.9, 0.99))
    began, acc = time.time(), 0.0
    for i in range(steps):
        for q in opt.param_groups:
            q['lr'] = lr * min(1, (i + 1) / 200) * (0.5 + 0.5 * math.cos(math.pi * i / steps)) + 1e-6
        data, eps, t = mix.draw(batch, g), torch.randn(batch, 2, generator=g), torch.rand(batch, generator=g)
        if kind == 'denoise':
            a, s = torch.cos(math.pi / 2 * t)[:, None], torch.sin(math.pi / 2 * t)[:, None]
            x, goal = a * data + s * eps, a * eps - s * data      # 잡음과 원래 자리를 묶은 값 v. x 와 v 를 알면 둘 다 되찾는다
        else:
            x, goal = (1 - t)[:, None] * eps + t[:, None] * data, data - eps     # 곧은 길 위의 자리와, 그 길의 방향
        loss = ((net(x, t) - goal) ** 2).mean()
        opt.zero_grad(set_to_none=True); loss.backward(); opt.step()
        with torch.no_grad():
            m = min(0.999, i / (i + 10))
            for p, q in zip(avg.parameters(), net.parameters()):
                p.mul_(m).add_(q, alpha=1 - m)
        acc += loss.item()
        if (i + 1) % 5000 == 0:
            print(f'{kind} {i + 1}/{steps} 손실 {acc / 5000:.4f}  {time.time() - began:.0f}초', flush=True); acc = 0.0
    return avg


def ddpm(u):
    """2020년 DDPM 의 잡음 차례(β 를 0.0001 에서 0.02 까지 고르게 키우며 1,000번)를 이어지는 시각 u = 1…0 으로 옮긴 것. 남은 자리의 몫 a, 잡음의 몫 s"""
    a = math.exp(-0.25 * u * u * 19.9 - 0.05 * u)
    return a, math.sqrt(1 - a * a)


@torch.no_grad()
def clear(net, x, n):
    """확산 모델로 잡음을 n 번에 나누어 걷는다. 짐작한 자리에 짐작한 잡음을 덜 섞는 방식(DDIM)이라 새 잡음을 보태지 않는다"""
    out = [x]
    for k in range(n):
        (a, s), (a2, s2) = ddpm(1 - k / n), ddpm(1 - (k + 1) / n)
        v = net(x, torch.full((len(x),), math.atan2(s, a) / (math.pi / 2)))
        x = a2 * (a * x - s * v) + s2 * (s * x + a * v); out.append(x)
    return out


@torch.no_grad()
def walk(net, x, n):
    """플로 매칭: 화살표를 따라 n 걸음"""
    out = [x]
    for k in range(n):
        x = x + net(x, torch.full((len(x),), k / n)) / n; out.append(x)
    return out


def energy(a, b):
    f = lambda p, q: torch.cdist(p, q).mean().item()
    return 2 * f(a, b) - f(a, a) - f(b, b)


if __name__ == '__main__':
    what = sys.argv[1]
    if what in ('denoise', 'match'):
        key, out = sys.argv[2], pathlib.Path(sys.argv[3])
        steps = int(sys.argv[4]) if len(sys.argv) > 4 else 40000
        net = train(what, Mix(json.load(open(out / 'shapes.json'))[key]), steps)
        torch.save(net.state_dict(), out / f'{what}-{key}.pt'); print('저장', f'{what}-{key}.pt', flush=True)
    else:
        sys.path.insert(0, str(ROOT / 'tools/train'))
        from export_weights import pack, unpacked
        out = pathlib.Path(sys.argv[2]); shapes = json.load(open(out / 'shapes.json'))
        nets, small = {}, {}
        for kind, key in [('denoise', 'heart'), ('denoise', 'ring'), ('match', 'heart')]:
            small[f'{kind}-{key}'] = pack(torch.load(out / f'{kind}-{key}.pt'), bits=16)
            net = Field(); net.load_state_dict({k: torch.tensor(v) for k, v in unpacked(small[f'{kind}-{key}']).items()}); nets[f'{kind}-{key}'] = net
        p = ROOT / 'src/worlds/dots/fields.json'; p.write_text(json.dumps(small, separators=(',', ':'))); print(p, p.stat().st_size // 1024, 'KB')
        g = torch.Generator().manual_seed(9); z = torch.randn(4000, 2, generator=g); few = z[:6]
        ref = {'start': few.flatten().tolist(), 'nets': {}}
        for name, net in nets.items():
            kind, key = name.split('-'); mix = Mix(shapes[key]); real, again = mix.draw(4000, g), mix.draw(4000, g); move = clear if kind == 'denoise' else walk
            with torch.no_grad(): raw = {str(t): net(few, torch.full((6,), t)).flatten().tolist() for t in (0.0, 0.3, 0.85, 1.0)}
            ends, rows = {}, {}
            for n in [*range(1, 21), 50, 100]:
                e = move(net, z, n)[-1]; rows[n] = [round(energy(e, real), 4), round(mix.on(e), 4)]
                if n in (1, 5, 20): ends[n] = e[:6].flatten().tolist()
            ref['nets'][name] = {'raw': raw, 'ends': ends, 'far': {str(k): v[0] for k, v in rows.items()}, 'on': {str(k): v[1] for k, v in rows.items()}, 'real': [round(energy(real, again), 4), round(mix.on(real), 4)]}
            print(name, '진짜끼리', ref['nets'][name]['real'], ' '.join(f'{n}:{a}/{b * 100:.0f}%' for n, (a, b) in rows.items() if n in (1, 2, 3, 5, 10, 20, 50, 100)))
        (out / 'dots-fields.ref.json').write_text(json.dumps(ref)); print('적음', out / 'dots-fields.ref.json')
