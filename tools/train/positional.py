"""위치 인코딩 쪽에서 쓰는 한 층짜리 모델 셋: 자리 표시가 없는 것, 사인·코사인을 더한 것, 회전(RoPE)을 쓴 것.

    python tools/train/positional.py                 # 자리 표시 없음 2개, 물결 8개, 회전 8개를 한꺼번에 배우고 잰다 → positional.pt
    python tools/train/positional.py export 0 8 10   # 고른 모델 셋(찍힌 번호)을 src/sims/positional/weights.json 으로, 견줄 값은 tests/positional.ref.json 으로

  문장은 두 가지. ‘(안) 먹고 (안) 갔다’에서 움직임말마다 했는지 안 했는지, ‘5 빼기 2’에서 답을 맞힌다.
  낱말은 자리 0–11 가운데 아무 데나(차례만 지켜서) 놓인다. 따라서 바로 옆 칸이 아니라 ‘누가 앞에 있는가’를 알아야 한다.
  d 16, 머리 2개(8칸씩), 두 겹 신경망 32칸. 물결은 네 벌이고 한 자리에 60, 30, 15, 7.5도씩 돈다.
"""
import json, math, os, sys, torch
import torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_weights import pack, unpacked

OUT = os.environ.get('ATT_OUT', '.'); KINDS = ['none', 'sin', 'rope']; MANY = [('none', 1), ('none', 2)] + [(k, s) for k in ('sin', 'rope') for s in range(1, 9)]
GO, END = ['먹고', '자고', '씻고', '놀고', '울고', '웃고'], ['갔다', '왔다', '쉬었다', '앉았다']
WORDS = ['안'] + GO + END + ['빼기'] + [str(i) for i in range(10)]
D, H, DH, FF, WIDE, R = 16, 2, 8, 32, 12, 4
SPEED = math.pi / 3 * .5 ** torch.arange(R)
ID = {w: i for i, w in enumerate(WORDS)}


def waves(pos):
    """자리 → 숫자 8개 (사인, 코사인, 사인, 코사인, …)"""
    a = pos[..., None].float() * SPEED; return torch.stack([a.sin(), a.cos()], -1).flatten(-2)


def turn(x, pos):
    """두 칸씩 짝지어 자리 × 빠르기 만큼 돌린다. x [..., 자리, 8]"""
    a = pos[..., None].float() * SPEED; c, s = a.cos(), a.sin(); u, v = x[..., 0::2], x[..., 1::2]
    return torch.stack([u * c - v * s, u * s + v * c], -1).flatten(-2)


class Many(nn.Module):
    def __init__(self, models):
        super().__init__(); self.kinds = [k for k, _ in models]; self.seeds = [s for _, s in models]
        S = {'word': ((len(WORDS), D), .5), 'qkv': ((D, 3 * D), D ** -.5), 'out': ((D, D), D ** -.5 / 2), 'g1': ((D,), 0), 'c1': ((D,), 0), 'g2': ((D,), 0), 'c2': ((D,), 0), 'g3': ((D,), 0), 'c3': ((D,), 0),
             'up': ((D, FF), D ** -.5), 'upb': ((FF,), 0), 'down': ((FF, D), FF ** -.5 / 2), 'did': ((D, 2), D ** -.5), 'didb': ((2,), 0), 'diff': ((D, 19), D ** -.5), 'diffb': ((19,), 0)}
        def r(seed, n, shape, std): return torch.randn(shape, generator=torch.Generator().manual_seed(seed * 1000 + sum(map(ord, n)) % 997)) * std
        self.p = nn.ParameterDict({k: nn.Parameter(torch.stack([(torch.ones(s) if k[0] == 'g' else r(q, k, s, std)) for q in self.seeds])) for k, (s, std) in S.items()})
        self.sin = torch.tensor([k == 'sin' for k in self.kinds]).float().view(-1, 1, 1, 1); self.rope = torch.tensor([k == 'rope' for k in self.kinds]).view(-1, 1, 1, 1, 1)
    def norm(self, x, i): return F.layer_norm(x, (D,)) * self.p[f'g{i}'][:, None, None] + self.p[f'c{i}'][:, None, None]
    def forward(self, w, pos, keep=None):
        P = self.p; B, T = w.shape; S = len(self.kinds); mul = lambda x, k: torch.einsum('sbtd,sde->sbte', x, P[k])
        x = P['word'][:, w] + self.sin * F.pad(waves(pos), (0, D - 2 * R))
        q, k, v = (t.view(S, B, T, H, DH).transpose(2, 3) for t in mul(self.norm(x, 1), 'qkv').split(D, -1))
        at = pos[None, :, None]; q, k = torch.where(self.rope, turn(q, at), q), torch.where(self.rope, turn(k, at), k)
        a = (q @ k.transpose(-1, -2) / DH ** .5).softmax(-1)
        if keep is not None: keep.append(a)
        x = x + mul((a @ v).transpose(2, 3).reshape(S, B, T, D), 'out'); x = x + mul(F.relu(mul(self.norm(x, 2), 'up') + P['upb'][:, None, None]), 'down'); z = self.norm(x, 3)
        return mul(z, 'did') + P['didb'][:, None, None], mul(z, 'diff') + P['diffb'][:, None, None]


def sentences():
    """(낱말 셋, 했는가 [자리마다 1/0/-1], 뺄셈의 답 [자리마다 0–18/-1])"""
    out = []
    for g in GO:
        for e in END: out += [(['안', g, e], [-1, 0, 1], [-1] * 3), ([g, '안', e], [1, -1, 0], [-1] * 3)]
    for a in range(10):
        for b in range(10):
            if a != b: out.append(([str(a), '빼기', str(b)], [-1] * 3, [-1, a - b + 9, -1]))
    return out


def batch(ALL, idx, g, off=0):
    w, did, diff = (torch.tensor([ALL[i][k] if k else [ID[x] for x in ALL[i][0]] for i in idx]) for k in range(3))
    pos = torch.rand(len(idx), WIDE, generator=g).argsort(-1)[:, :3].sort(-1).values + off
    return w, pos, did, diff


def train(steps=4000, lr=5e-3):
    ALL = sentences(); net = Many(MANY); S = len(net.kinds); opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=2e-3); sch = torch.optim.lr_scheduler.OneCycleLR(opt, lr, steps, pct_start=.1); g = torch.Generator().manual_seed(3)
    first = 2 * len(GO) * len(END)
    for s in range(steps):
        idx = torch.cat([torch.randint(first, (48,), generator=g), first + torch.randint(len(ALL) - first, (80,), generator=g)]).tolist(); w, pos, did, diff = batch(ALL, idx, g)
        a, b = net(w, pos); loss = S * (F.cross_entropy(a.flatten(0, 2), did.expand(S, -1, -1).flatten(), ignore_index=-1) + F.cross_entropy(b.flatten(0, 2), diff.expand(S, -1, -1).flatten(), ignore_index=-1))
        opt.zero_grad(); loss.backward(); opt.step(); sch.step()
        if s % 1000 == 999: print(s + 1, round(loss.item() / S, 4), flush=True)
    return net


@torch.no_grad()
def score(net, off=0, times=12):
    """(문장 갈래마다 다 맞힌 비율) [모델]"""
    ALL = sentences(); g = torch.Generator().manual_seed(77 + off); res = []
    for part in (range(0, 48), range(48, len(ALL))):
        w, pos, did, diff = batch(ALL, list(part) * times, g, off); a, b = net(w, pos)
        ok = ((a.argmax(-1) == did) | (did < 0)).all(-1) & ((b.argmax(-1) == diff) | (diff < 0)).all(-1); res.append(ok.float().mean(-1))
    return res


@torch.no_grad()
def looks(net, times=40):
    """낱말 둘의 자리를 맞바꾸었을 때 어텐션 줄이 얼마나 옮겨 가는가: ‘갔다’가 본 ‘안’의 비율, ‘빼기’가 본 앞의 수의 비율 [모델][머리]"""
    g = torch.Generator().manual_seed(5); pos = torch.rand(times, WIDE, generator=g).argsort(-1)[:, :3].sort(-1).values; keep = []
    for ws in (['안', '먹고', '갔다'], ['먹고', '안', '갔다'], ['5', '빼기', '2'], ['2', '빼기', '5']): net(torch.tensor([[ID[x] for x in ws]] * times), pos, keep)
    m = [k.mean(1) for k in keep]                                   # [모델, 머리, 보는, 보이는]
    return (m[1][:, :, 2, 1] - m[0][:, :, 2, 0]), (m[2][:, :, 1, 0] - m[3][:, :, 1, 2]), m


if __name__ == '__main__':
    torch.set_num_threads(1); path = os.path.join(OUT, 'positional.pt')
    if len(sys.argv) > 1 and sys.argv[1] == 'export':
        pick = [int(a) for a in sys.argv[2:]]; z = torch.load(path); files = {k: pack({n: v[i] for n, v in z.items()}, bits=16) for k, i in zip(KINDS, pick)}; net = Many([MANY[i] for i in pick]); assert net.kinds == KINDS
        with torch.no_grad():
            for n in net.p: net.p[n].copy_(torch.stack([torch.from_numpy(unpacked(files[k])[n].copy()).view(net.p[n].shape[1:]) for k in KINDS]))
        here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); curve = {k: [] for k in KINDS}
        for off in range(0, 41):
            a, b = score(net, off, 24)
            for i, k in enumerate(KINDS): curve[k].append([round(a[i].item(), 4), round(b[i].item(), 4)])
        json.dump(dict(words=WORDS, nets=files, curve=curve), open(os.path.join(here, 'src/sims/positional/weights.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
        ex = [(['안', '먹고', '갔다'], [2, 4, 6]), (['먹고', '안', '갔다'], [2, 4, 6]), (['안', '먹고', '갔다'], [32, 34, 36]), (['5', '빼기', '2'], [1, 5, 9]), (['2', '빼기', '5'], [1, 5, 9])]
        w = torch.tensor([[ID[x] for x in e[0]] for e in ex]); pos = torch.tensor([e[1] for e in ex]); keep = []
        with torch.no_grad(): a, b = net(w, pos, keep)
        json.dump([dict(words=e[0], at=e[1], kinds={k: dict(attn=[[[round(v, 5) for v in keep[0][i, j, h, t].tolist()] for t in range(3)] for h in range(H)], did=[[round(v, 5) for v in a[i, j, t].softmax(-1).tolist()] for t in range(3)], diff=[[round(v, 5) for v in b[i, j, t].softmax(-1).tolist()] for t in range(3)]) for i, k in enumerate(KINDS)}) for j, e in enumerate(ex)], open(os.path.join(here, 'tests/positional.ref.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
        print({k: [curve[k][i] for i in (0, 5, 10, 20, 30, 40)] for k in KINDS})
    else:
        net = train(); torch.save({k: v.detach() for k, v in net.p.items()}, path)
        for off in (0, 2, 4, 8, 16, 24, 32, 40, 48):
            a, b = score(net, off); print(f'밀기 {off:2d} |', ' '.join(f'{v:.2f}' for v in a.tolist()), '| 빼기', ' '.join(f'{v:.2f}' for v in b.tolist()))
        d1, d2, m = looks(net)
        for i, (k, s) in enumerate(MANY): print(i, k, s, '| 갔다→안이 옮긴 양', ' '.join(f'{v:.2f}' for v in d1[i].tolist()), '| 빼기→왼쪽', ' '.join(f'{v:.2f}' for v in d2[i].tolist()), '|', ' / '.join(' '.join(f'{v:.2f}' for v in m[j][i, h, t].tolist()) for j, t in ((0, 2), (1, 2), (2, 1), (3, 1)) for h in range(H)))
        ALL = sentences(); far = []
        for times in (1, 2, 3, 4):                                  # 자리를 몇 배로 벌려 놓았을 때 (낱말 사이가 배운 적 없이 멀 때)
            w, pos, did, diff = batch(ALL, list(range(48)) * 12, torch.Generator().manual_seed(4)); a, _ = net(w, pos * times); far.append(((a.argmax(-1) == did) | (did < 0)).all(-1).float().mean(-1))
            print('벌리기', times, ' '.join(f'{v:.2f}' for v in far[-1].tolist()))
