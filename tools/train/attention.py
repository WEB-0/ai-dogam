"""셀프 어텐션 쪽에서 쓰는 아주 작은 모델을 배운다. 문장을 읽고 ‘그것’이 가리키는 낱말과, 낱말마다의 뜻 갈래를 맞힌다.

    python tools/train/attention.py            # 씨앗 1–12 로 한꺼번에 배우고 표를 찍는다 → attention.pt
    python tools/train/attention.py export 4 7 3   # 고른 씨앗 셋을 src/sims/self-attention/weights.json 으로

  낱말 하나의 처음 숫자 = 낱말의 벡터 + 조사의 벡터. 자리(순서)는 넣지 않는다.
  1층: 어텐션(머리 4개 × 숫자 4개) + 두 겹 신경망,  2층: 어텐션만.  d 16.
  가방·책 같은 짝의 1/4 은 배울 때 빼 두고 거기서 정답률을 잰다.
"""
import itertools, json, os, sys, torch
import torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_weights import pack, unpacked

OUT = os.environ.get('ATT_OUT', '.')
SORTS = ['타는 것', '먹는 것', '마시는 것', '몸', '담는 것', '물건', '동물', '사람', '소리', '날씨', '때', '길']
SORT = {'버스': 0, '기차': 0, '자전거': 0, '사과': 1, '고기': 1, '빵': 1, '생선': 1, '물': 2, '우유': 2, '주스': 2, '손': 3, '무릎': 3, '어깨': 3,
        '가방': 4, '상자': 4, '서랍': 4, '바구니': 4, '주머니': 4, '필통': 4, '책': 5, '공': 5, '우산': 5, '인형': 5, '모자': 5, '연필': 5,
        '강아지': 6, '고양이': 6, '토끼': 6, '여우': 6, '아이': 7, '엄마': 7, '친구': 7, '형': 7, '노래': 8, '음악': 8, '비': 9, '바람': 9, '주말': 10, '방학': 10, '길': 11, '개울': 11}
# 글자는 같고 뜻이 다른 낱말: 어느 움직임말과 함께 오느냐로 갈래가 정해진다
TWIN = {'배': {'탔다': 0, '먹었다': 1, '문질렀다': 3}, '차': {'탔다': 0, '마셨다': 2}, '말': {'탔다': 6, '들었다': 8}, '눈': {'문질렀다': 3, '맞았다': 9}, '밤': {'먹었다': 1, '보냈다': 10}, '다리': {'문질렀다': 3, '건넜다': 11}}
VERB = {'탔다': [0], '먹었다': [1], '마셨다': [2], '문질렀다': [3], '들었다': [8], '맞았다': [9], '보냈다': [10], '건넜다': [11], '샀다': [1, 2, 4, 5]}
NOUNS = list(SORT) + list(TWIN)
WORDS = NOUNS + ['그것', '안', '잘', '들어간다', '아주', '크다', '작다', '배고팠다', '맛있었다', '어제', '오늘', '아까', '아침에'] + list(VERB)
PARTS = ['', '에', '이', '을']                        # 이/가, 을/를 은 같은 조사로 친다
of = lambda s: [n for n in SORT if SORT[n] == s]
D, H, DH, FF, SEEDS = 16, 4, 4, 32, 12


def split_pairs(a, b, keep, seed):
    """짝의 1/4 을 빼 둔다. keep 의 짝은 반드시 빼 둔 쪽에 넣는다"""
    P = [(x, y) for x in a for y in b if x != y]; g = torch.Generator().manual_seed(seed); order = torch.randperm(len(P), generator=g).tolist()
    held = [p for p in keep]; held += [P[i] for i in order if P[i] not in held][:max(0, len(P) // 4 - len(held))]
    return P, set(held)


def corpus():
    """(낱말들, 조사들, ‘그것’의 답, 갈래들, 빼 둔 문장인가, 틀 이름)"""
    out = []; box, thing, animal, food, person = of(4), of(5), of(6), of(1), of(7)
    P, held = split_pairs(box, thing + box, [('가방', '책'), ('상자', '공'), ('가방', '공'), ('상자', '책')], 0)
    for c, x in P:
        for no in ('안', '잘'):
            for size in ('크다', '작다'):
                it = x if (no == '안') == (size == '크다') else c
                out.append(([c, x, no, '들어간다', '그것', '아주', size], ['에', '이', '', '', '이', '', ''], it, {0: 4, 1: SORT[x]}, (c, x) in held, 'fit'))
    P, held2 = split_pairs(animal, food + ['배', '밤'], [], 1)
    for a, f in P:
        for how in ('배고팠다', '맛있었다'):
            out.append(([a, f, '먹었다', '그것', '아주', how], ['이', '을', '', '이', '', ''], a if how == '배고팠다' else f, {0: 6, 1: 1}, (a, f) in held2, 'eat'))
    NV = [(n, v, s) for v, ss in VERB.items() for s in ss for n in of(s)] + [(n, v, s) for n, m in TWIN.items() for v, s in m.items()]
    g = torch.Generator().manual_seed(2)
    for n, v, s in NV:
        for p in person:
            for w in ('어제', '오늘', '아까', '아침에'):
                out.append(([p, w, n, v], ['이', '', '을', ''], None, {0: 7, 2: s}, torch.rand(1, generator=g).item() < .25, 'twin' if n in TWIN else 'plain'))
    return out, sorted(held)


class Many(nn.Module):
    """씨앗 S 개를 한꺼번에 배운다. 모든 가중치의 첫 칸이 씨앗이다"""
    def __init__(self, seeds):
        super().__init__()
        def r(seed, name, shape, std): return torch.randn(shape, generator=torch.Generator().manual_seed(seed * 1000 + sum(map(ord, name)) % 997)) * std
        S = {'word': ((len(WORDS), D), .5), 'part': ((len(PARTS), D), .5)}
        for l in (1, 2): S |= {f'qkv{l}': ((D, 3 * D), D ** -.5), f'out{l}': ((D, D), D ** -.5 / 2), f'g{l}': ((D,), 0), f'c{l}': ((D,), 0)}
        S |= {'g3': ((D,), 0), 'c3': ((D,), 0), 'up': ((D, FF), D ** -.5), 'upb': ((FF,), 0), 'down': ((FF, D), FF ** -.5 / 2), 'g4': ((D,), 0), 'c4': ((D,), 0), 'it': ((D, len(NOUNS)), D ** -.5), 'itb': ((len(NOUNS),), 0), 'sort': ((D, len(SORTS)), D ** -.5), 'sortb': ((len(SORTS),), 0)}
        self.p = nn.ParameterDict({k: nn.Parameter(torch.stack([(torch.ones(s) if k[0] == 'g' else r(q, k, s, std)) for q in seeds])) for k, (s, std) in S.items()})

    def norm(self, x, i): return F.layer_norm(x, (D,)) * self.p[f'g{i}'][:, None, None] + self.p[f'c{i}'][:, None, None]
    def look(self, x, i, l, mask, keep, off):
        S, B, T, _ = x.shape; q, k, v = (t.view(S, B, T, H, DH).transpose(2, 3) for t in torch.einsum('sbtd,sde->sbte', self.norm(x, i), self.p[f'qkv{l}']).split(D, -1))
        a = (q @ k.transpose(-1, -2) / DH ** .5).masked_fill(~mask[None, :, None, None], -1e9).softmax(-1)
        if keep is not None: keep.append(a)
        z = a @ v
        if off is not None: z = z * off[l - 1].view(1, 1, H, 1, 1)
        return torch.einsum('sbtd,sde->sbte', z.transpose(2, 3).reshape(S, B, T, D), self.p[f'out{l}'])

    def forward(self, w, p, mask, keep=None, off=None):
        P = self.p; x = P['word'][:, w] + P['part'][:, p]
        x = x + self.look(x, 1, 1, mask, keep, off)
        u = F.relu(torch.einsum('sbtd,sde->sbte', self.norm(x, 3), P['up']) + P['upb'][:, None, None]); x = x + torch.einsum('sbtd,sde->sbte', u, P['down'])
        x = x + self.look(x, 2, 2, mask, keep, off)
        z = self.norm(x, 4); return torch.einsum('sbtd,sde->sbte', z, P['it']) + P['itb'][:, None, None], torch.einsum('sbtd,sde->sbte', z, P['sort']) + P['sortb'][:, None, None], x


def tensors(rows):
    T = max(len(r[0]) for r in rows); B = len(rows); w = torch.zeros(B, T, dtype=torch.long); p = w.clone(); m = torch.zeros(B, T, dtype=torch.bool); it = torch.full((B, T), -1); so = it.clone()
    for i, (ws, ps, ans, sorts, *_) in enumerate(rows):
        n = len(ws); w[i, :n] = torch.tensor([WORDS.index(x) for x in ws]); p[i, :n] = torch.tensor([PARTS.index(x) for x in ps]); m[i, :n] = True
        if ans: it[i, ws.index('그것')] = NOUNS.index(ans)
        for j, s in sorts.items(): so[i, j] = s
    return w, p, m, it, so


def train(steps=4000, lr=4e-3, wd=2e-3, drop=.1):
    rows, held = corpus(); kinds = [r[5] for r in rows]; tr = [i for i, r in enumerate(rows) if not r[4]]
    w, p, m, it, so = tensors(rows); net = Many(range(1, SEEDS + 1)); opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=wd); sch = torch.optim.lr_scheduler.OneCycleLR(opt, lr, steps, pct_start=.1)
    pools = {k: torch.tensor([i for i in tr if kinds[i] == k]) for k in ('fit', 'eat', 'twin', 'plain')}; take = {'fit': 64, 'eat': 16, 'twin': 40, 'plain': 24}; g = torch.Generator().manual_seed(9)
    for s in range(steps):
        b = torch.cat([pools[k][torch.randint(len(pools[k]), (n,), generator=g)] for k, n in take.items()])
        off = (torch.rand(2, H, generator=g) > drop).float() if drop else None
        a, c, _ = net(w[b], p[b], m[b], off=off); y, z = it[b].expand(SEEDS, -1, -1), so[b].expand(SEEDS, -1, -1)
        loss = SEEDS * (F.cross_entropy(a.flatten(0, 2), y.flatten(), ignore_index=-1) + F.cross_entropy(c.flatten(0, 2), z.flatten(), ignore_index=-1))
        opt.zero_grad(); loss.backward(); opt.step(); sch.step()
        if s % 500 == 499: print(s + 1, round(loss.item() / SEEDS, 5), flush=True)
    return net, rows, held


@torch.no_grad()
def measure(net, rows, which=None):
    T = tensors(rows); w, p, m, it, so = T; keep = []; a, c, _ = net(w, p, m, keep); A = torch.stack(keep, 1)         # [씨앗, 층, 문장, 머리, 보는, 보이는]
    held = torch.tensor([r[4] for r in rows]); kind = [r[5] for r in rows]; res = []
    for s in range(A.shape[0]):
        ok = {}
        for k in ('fit', 'eat', 'twin'):
            sel = held & torch.tensor([x == k for x in kind]); lab, out = (it, a[s]) if k != 'twin' else (so, c[s]); y = lab[sel]; ok[k] = ((out[sel].argmax(-1) == y) & (y >= 0)).sum().item() / (y >= 0).sum().item(), int((y >= 0).sum())
        fit = [i for i, r in enumerate(rows) if r[5] == 'fit' and r[4]]; tw = [i for i, r in enumerate(rows) if r[5] == 'twin']
        to = torch.stack([A[s, :, i, :, 4, rows[i][0].index(rows[i][2])] for i in fit]).mean(0); oth = torch.stack([A[s, :, i, :, 4, 1 - rows[i][0].index(rows[i][2])] for i in fit]).mean(0)
        size = A[s, :, fit, :, 4, 6].mean(1); no = A[s, :, fit, :, 4, 2].mean(1); verb = A[s, :, tw, :, 2, 3].mean(1); me = torch.stack([A[s, :, i, :, t, t] for i in range(0, len(rows), 7) for t in range(len(rows[i][0]))]).mean(0)
        res.append(dict(ok=ok, to=to, oth=oth, size=size, no=no, verb=verb, me=me))
    return res


def show(res, seeds):
    f = lambda t: ' '.join(f'{v:.2f}' for v in t[0]) + ' | ' + ' '.join(f'{v:.2f}' for v in t[1])
    for s, r in zip(seeds, res):
        print(f'— 씨앗 {s}: ' + ', '.join(f'{k} {v[0]:.4f} ({v[1]})' for k, v in r['ok'].items()))
        for k, t in (('그것 → 답', 'to'), ('그것 → 다른 쪽', 'oth'), ('그것 → 크다·작다', 'size'), ('그것 → 안·잘', 'no'), ('배 → 움직임말', 'verb'), ('자기 자신', 'me')): print(f'   {k:12s} {f(r[t])}')


if __name__ == '__main__':
    torch.set_num_threads(1); path = os.path.join(OUT, 'attention.pt')
    if len(sys.argv) > 1 and sys.argv[1] == 'export':
        pick = [int(a) for a in sys.argv[2:]]; z = torch.load(path); rows, held = corpus(); files = []
        for s in pick:
            one = {k: v[s - 1] for k, v in z.items()}; pk = pack(one, bits=16); files.append(pk)
        net = Many(pick)
        with torch.no_grad():
            for k in net.p: net.p[k].copy_(torch.stack([torch.from_numpy(unpacked(f)[k].copy()).view(net.p[k].shape[1:]) for f in files]))
        res = measure(net, rows); show(res, pick); here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
        json.dump(dict(words=WORDS, nouns=len(NOUNS), parts=PARTS, sorts=SORTS, held=held, seeds=pick, nets=files), open(os.path.join(here, 'src/sims/self-attention/weights.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
        ex = [r for r in rows if r[5] == 'fit' and (r[0][0], r[0][1]) == ('가방', '책')] + [r for r in rows if r[0][:3] == ['아이', '어제', '배']]
        w, p, m, *_ = tensors(ex); keep = []; a, c, x = net(w, p, m, keep); A = torch.stack(keep, 1)
        json.dump([[dict(words=r[0], parts=r[1], attn=[[[[round(v, 5) for v in A[s, l, i, h, t, :len(r[0])].tolist()] for t in range(len(r[0]))] for h in range(H)] for l in range(2)], x=[[round(v, 4) for v in x[s, i, t].tolist()] for t in range(len(r[0]))], it=[round(v, 4) for v in a[s, i, :len(r[0])].softmax(-1).max(-1).values.tolist()], sort=[[round(v, 4) for v in c[s, i, t].softmax(-1).tolist()] for t in range(len(r[0]))]) for i, r in enumerate(ex)] for s in range(len(pick))], open(os.path.join(here, 'tests/attention.ref.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    else:
        net, rows, held = train(); torch.save({k: v.detach() for k, v in net.p.items()}, path); print('뺀 짝', len(held), held); show(measure(net, rows), range(1, SEEDS + 1))
