"""한국어 문장을 영어로 옮기는 아주 작은 모델들. 92번(Seq2Seq)과 93번(어텐션)이 함께 쓴다.

    python tools/train/translate.py show 120                       # 문장 틀로 만든 문장을 눈으로 읽어 보기
    python tools/train/translate.py train --kind seq --cells 16 --steps 24000 --out <폴더>    # 8칸과 32칸도 같은 만큼
    python tools/train/translate.py train --kind att --cells 16 --steps 8000 --out <폴더>
    python tools/train/translate.py look <가중치 파일> …            # 어텐션 모델마다 낱말의 구실에 따라 어디를 가장 많이 보는가
    python tools/train/translate.py export <폴더> --pick 8=1,16=1,32=1,att=1                  # 모델마다의 씨앗. src/worlds/memory/ 와 tests/ 에 쓴다

문장은 한 마디(3–6낱말) 또는 두 마디(6–12낱말)이고 한 마디의 차례는 누가 [언제] [어디서] [어떤] 무엇을 했다.
영어는 누가 했다 a [어떤] 무엇 [어디서] [언제] 라서 차례가 엇갈린다.
(누가, 무엇을, 했다) 짝의 1/8 은 배울 때 한 번도 나오지 않게 빼 두고, 시험은 그 짝으로만 한다.
길이 3–12 를 모두 고르게 배운다. 그래서 긴 문장을 틀리는 까닭이 ‘처음 보는 길이’일 수는 없다.
"""
import argparse, json, math, pathlib, random, sys, time, zlib
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from export_weights import pack, unpacked
ROOT = pathlib.Path(__file__).resolve().parents[2]

WHO = [('지우는', 'Jiwoo'), ('민수는', 'Minsu'), ('유나는', 'Yuna'), ('하준이는', 'Hajun'), ('엄마는', 'Mom'), ('아빠는', 'Dad'), ('할머니는', 'Grandma'), ('나는', 'I'), ('우리는', 'we'), ('선생님은', 'the teacher')]
WHEN = [('어제', 'yesterday'), ('아침에', 'in the morning'), ('저녁에', 'in the evening'), ('밤에', 'at night'), ('일요일에', 'on Sunday'), ('지난주에', 'last week'), ('여름에', 'in the summer')]
WHERE = [('공원에서', 'in the park'), ('시장에서', 'at the market'), ('학교에서', 'at school'), ('집에서', 'at home'), ('도서관에서', 'at the library'), ('바닷가에서', 'at the beach'), ('가게에서', 'at the store'), ('숲에서', 'in the forest')]
HOW = [('빨간', 'red'), ('노란', 'yellow'), ('파란', 'blue'), ('하얀', 'white'), ('작은', 'small'), ('큰', 'big'), ('낡은', 'old'), ('예쁜', 'pretty')]
WHAT = [('공을', 'ball'), ('우산을', 'umbrella'), ('모자를', 'hat'), ('가방을', 'bag'), ('인형을', 'doll'), ('꽃을', 'flower'), ('그림을', 'picture'), ('의자를', 'chair'), ('상자를', 'box'), ('시계를', 'clock'), ('연을', 'kite'), ('책을', 'book')]
OUT = '공원 시장 학교 집 도서관 바닷가 가게 숲'
# 줄기, 영어, 할 만한 곳, 할 만한 물건
DID = [('샀', 'bought', '시장 가게', '*'), ('팔았', 'sold', '시장 가게', '*'), ('골랐', 'chose', '시장 가게', '*'), ('찾았', 'found', OUT, '*'), ('보았', 'saw', OUT, '*'),
       ('잃어버렸', 'lost', OUT, '공 우산 모자 가방 인형 그림 시계 연 책'), ('그렸', 'drew', '공원 학교 집 도서관 바닷가 숲', '공 우산 모자 가방 인형 꽃 의자 상자 시계 연'),
       ('만들었', 'made', '학교 집', '공 모자 가방 인형 의자 상자 시계 연 책'), ('숨겼', 'hid', '공원 학교 집 도서관 숲', '공 우산 모자 가방 인형 그림 상자 시계 책')]
place, thing = [p[0][:-2] for p in WHERE], [o[0][:-1] for o in WHAT]
PLACES = [[place.index(p) for p in v[2].split()] for v in DID]
THINGS = [list(range(len(WHAT))) if v[3] == '*' else [thing.index(o) for o in v[3].split()] for v in DID]


def fits(a, o, v):
    """어색한 꾸밈: 낡은 꽃, 낡은 것을 만들었다, 빨간 그림"""
    how, what, did = HOW[a][1], WHAT[o][1], DID[v][1]
    return not (how == 'old' and (what == 'flower' or did == 'made')) and not (what == 'picture' and how in ('red', 'yellow', 'blue', 'white'))


KO = ['■'] + [w for t in (WHO, WHEN, WHERE, HOW, WHAT) for w, _ in t] + [v[0] + '고' for v in DID] + [v[0] + '다' for v in DID]
EN = ['<끝>', 'a', 'an', 'and']
for t in (WHO, DID, HOW, WHAT, WHERE, WHEN):
    for q in t:
        for w in q[1].split():
            if w not in EN: EN.append(w)
KI, EI = {w: i for i, w in enumerate(KO)}, {w: i for i, w in enumerate(EN)}
GO = len(EN)                                                                  # 첫 낱말을 쓰기 전에 넣는 표시
HELD = {(s, o, v) for v in range(len(DID)) for o in THINGS[v] for s in range(len(WHO)) if zlib.crc32(f'{WHO[s][1]}|{WHAT[o][1]}|{DID[v][1]}'.encode()) % 8 == 0}
FORMS = [(t, p, a) for t in (0, 1) for p in (0, 1) for a in (0, 1)]
SHAPES = {L: [] for L in range(3, 13)}
for f in FORMS:
    SHAPES[3 + sum(f)].append((f,))
    for g in FORMS: SHAPES[6 + sum(f) + sum(g)].append((f, g))


def clause(r, form, held, not_who=()):
    """한 마디. (누가, 언제, 어디서, 어떤, 무엇을, 했다). 없는 자리는 None"""
    while True:
        s, v = r.randrange(len(WHO)), r.randrange(len(DID)); o = r.choice(THINGS[v])
        if ((s, o, v) in HELD) == held and s not in not_who: break
    a = None
    while form[2] and (a is None or not fits(a, o, v)): a = r.randrange(len(HOW))
    return s, (r.randrange(len(WHEN)) if form[0] else None), (r.choice(PLACES[v]) if form[1] else None), a, o, v


def say(cs):
    """마디들 → 한국어 낱말, 영어 낱말, 한국어 낱말마다 그 뜻이 담긴 영어 낱말의 자리"""
    ko, en, at = [], [], []
    for i, (s, t, p, a, o, v) in enumerate(cs):
        if i: en.append('and')
        n = len(en); who = WHO[s][1].split(); en += who; spot = {'s': n + len(who) - 1, 'v': n + len(who)}; en.append(DID[v][1])
        noun = ([HOW[a][1]] if a is not None else []) + [WHAT[o][1]]; en.append('an' if noun[0][0] in 'aeiou' else 'a')
        if a is not None: spot['a'] = len(en)
        en += noun; spot['o'] = len(en) - 1
        if p is not None: en += WHERE[p][1].split(); spot['p'] = len(en) - 1
        if t is not None: en += WHEN[t][1].split(); spot['t'] = len(en) - 1
        for key, k, table in (('s', s, WHO), ('t', t, WHEN), ('p', p, WHERE), ('a', a, HOW), ('o', o, WHAT)):
            if k is not None: ko.append(table[k][0]); at.append(spot[key])
        ko.append(DID[v][0] + ('다' if i == len(cs) - 1 else '고')); at.append(spot['v'])
    return ko, en, at


def sentence(r, L, held):
    shape = r.choice(SHAPES[L]); cs = []
    for f in shape: cs.append(clause(r, f, held, [cs[0][0]] + ([7, 8] if cs[0][0] in (7, 8) else []) if cs else ()))
    return cs


class Set:
    """길이마다 n 문장. x 한국어 번호, y 영어 번호(끝 0, 빈자리 -1), at 뜻이 담긴 자리"""
    def __init__(self, n, seed, held):
        r = random.Random(seed); self.by = {}
        for L in SHAPES:
            seen, S = set(), []
            tries = 0
            while len(S) < n and tries < 40 * n:
                tries += 1; cs = tuple(sentence(r, L, held))
                if held and cs in seen: continue
                seen.add(cs); S.append(cs)
            P = [say(c) for c in S]; M = max(len(e) for _, e, _ in P) + 1; y = np.full((len(P), M), -1); at = np.array([a for _, _, a in P])
            for i, (_, e, _) in enumerate(P): y[i, :len(e) + 1] = [EI[w] for w in e] + [0]
            self.by[L] = (torch.from_numpy(np.array([[KI[w] for w in k] for k, _, _ in P])), torch.from_numpy(y), at, S)


class Net(nn.Module):
    """읽는 GRU 와 쓰는 GRU. att 이면 쓰는 순간마다 읽은 줄들을 다시 본다"""
    def __init__(self, H=32, E=16, att=False, A=8):
        super().__init__(); self.H, self.att = H, att
        self.ko, self.en = nn.Embedding(len(KO), E), nn.Embedding(len(EN) + 1, E)
        nn.init.normal_(self.ko.weight, 0, .5); nn.init.normal_(self.en.weight, 0, .5)
        self.read, self.write = nn.GRU(E, H, batch_first=True), nn.GRU(E + H, H, batch_first=True)
        if att: self.q, self.k, self.mix = nn.Linear(H, A, bias=False), nn.Linear(H, A, bias=False), nn.Linear(2 * H, H)
        self.out = nn.Linear(H, len(EN))
    def say(self, d, h):
        if not self.att: return self.out(d), None
        a = (self.q(d) @ self.k(h).transpose(1, 2)).softmax(-1)
        return self.out(torch.tanh(self.mix(torch.cat([d, a @ h], -1)))), a
    def forward(self, x, y):
        h, c = self.read(self.ko(x)); z = torch.cat([torch.full((len(x), 1), GO), y[:, :-1].clamp(min=0)], 1)
        return self.say(self.write(torch.cat([self.en(z), c[0][:, None].expand(-1, z.shape[1], -1)], -1), c)[0], h)[0]
    @torch.no_grad()
    def greedy(self, x, n=24, c=None, h=None):
        if c is None: h, c = self.read(self.ko(x))
        w = torch.full((c.shape[1], 1), GO); out, A, line = [], [], c[0][:, None]
        for _ in range(n):
            d, c = self.write(torch.cat([self.en(w), line], -1), c); o, a = self.say(d, h); w = o[:, -1].argmax(1, keepdim=True); out.append(w)
            if a is not None: A.append(a)
        return torch.cat(out, 1), (torch.cat(A, 1) if A else None)


def words(row):
    r = []
    for v in row:
        if v == 0: break
        r.append(int(v))
    return r


KIND = {q[1]: k for k, t in enumerate((WHO, DID, HOW, WHAT, WHERE, WHEN)) for q in t}
KIND |= {'a': 6, 'an': 6, 'and': 7}
LIST = sorted((tuple(EI[w] for w in p.split()) for p in KIND), key=len, reverse=True)
NAME = {q: ' '.join(EN[i] for i in q) for q in LIST}


def phrases(ids):
    """뜻 하나를 이루는 덩어리로 나눈다: (글, 갈래, 처음 자리, 다음 자리). translate.ts 의 phrases 와 같다"""
    out, i = [], 0
    while i < len(ids):
        q = next((q for q in LIST if tuple(ids[i:i + len(q)]) == q), None)
        out.append((NAME[q], KIND[NAME[q]], i, i + len(q)) if q else (EN[ids[i]], 8, i, i + 1)); i = out[-1][3]
    return out


def marks(got, y, at):
    """한국어 낱말마다 제대로 옮겼는가, 문장을 통째로 맞혔는가. translate.ts 의 slots, check 와 같다"""
    g, e = words(got), words(y); a, b = phrases(g), phrases(e); n, m = len(a), len(b); same = lambda p, q: p[0] == q[0] or p[1] == q[1] == 6
    swap = lambda i, j: 0 if same(a[i - 1], b[j - 1]) else 1.25 if a[i - 1][1] == b[j - 1][1] else 9
    D = [[(0 if j else i) if i else j for j in range(m + 1)] for i in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1): D[i][j] = min(D[i - 1][j - 1] + swap(i, j), D[i - 1][j] + 1, D[i][j - 1] + 1)
    i, j, ok = n, m, [False] * m
    while i or j:
        if i and j and D[i][j] == D[i - 1][j - 1] + swap(i, j): i -= 1; j -= 1; ok[j] = same(a[i], b[j])
        elif i and D[i][j] == D[i - 1][j] + 1: i -= 1
        else: j -= 1
    return [next(o for o, q in zip(ok, b) if q[2] <= p < q[3]) for p in at], g == e


@torch.no_grad()
def score(m, T, n=400, each=False):
    word, whole, spots = [], [], {}
    for L, (x, y, at, S) in T.by.items():
        k = min(n, len(x)); g, _ = m.greedy(x[:k]); r = [marks(a, b, c) for a, b, c in zip(g.tolist(), y[:k].tolist(), at[:k])]
        word.append(np.mean([np.mean(q[0]) for q in r])); whole.append(np.mean([q[1] for q in r])); spots[L] = np.mean([q[0] for q in r], 0)
    return (word, whole, spots) if each else (word, whole)


def lost(m, T, L=12):
    """길이 L 의 문장에서 갈래마다 틀린 비율: 누가, 했다, 어떤, 무엇, 어디, 언제"""
    x, y, at, _ = T.by[L]; g, _ = m.greedy(x); n, bad = np.zeros(6), np.zeros(6)
    for a, b, c in zip(g.tolist(), y.tolist(), at):
        P = phrases(words(b))
        for o, p in zip(marks(a, b, c)[0], c): k = next(q[1] for q in P if q[2] <= p < q[3]); n[k] += 1; bad[k] += not o
    return np.round(bad / n, 4).tolist()


def eyes(m, T):
    """가장 많이 본 자리가 그 말의 뜻이 담긴 원문 낱말인 비율. 앞에 쓴 말만으로 정해지는 낱말(on 다음의 Sunday)은 따로 센다"""
    n = {k: [0, 0] for k in ('내용', '정해진 말', 'a·an', 'and')}; P = [p.split() for p in KIND]
    for x, y, at, S in T.by.values():
        G, A = m.greedy(x)
        for g, a, b, c, cs in zip(G.tolist(), A.numpy(), y.tolist(), at, S):
            w, ko = words(g), say(cs)[0]
            if w != words(b): continue                                           # 짝을 알 수 있는, 바르게 옮긴 문장만
            Q = phrases(w); head = [next((k for k, p in enumerate(c) if q[2] <= p < q[3]), None) for q in Q]
            for i, q in enumerate(Q):
                home = head[i + 1] if q[1] == 6 else next(k for k, v in enumerate(ko) if v.endswith('고')) if q[1] == 7 else head[i]
                for t in range(q[2], q[3]):
                    pre = [EN[j] for j in w[q[2]:t]]; sure = pre and len({p[len(pre)] for p in P if len(p) > len(pre) and p[:len(pre)] == pre}) == 1
                    r = n['a·an' if q[1] == 6 else 'and' if q[1] == 7 else '정해진 말' if sure else '내용']; r[0] += int(a[t].argmax()) == home; r[1] += 1
    return n


def show(v): return ' '.join(f'{100 * q:5.1f}' for q in v)


def train(kind, cells, seed, D, T, steps, E=16, A=8, batch=128, lr=1e-2, cover=.15, log=0):
    torch.manual_seed(seed); r = np.random.default_rng(seed); m = Net(cells, E, kind == 'att', A); opt = torch.optim.Adam(m.parameters(), lr); Ls = list(SHAPES); acc = []; t0, c0 = time.time(), time.process_time()
    for i in range(1, steps + 1):
        for g in opt.param_groups: g['lr'] = lr * min(1, i / 100) * (.5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
        L = Ls[r.integers(len(Ls))]; X, Y, _, _ = D.by[L]; k = torch.from_numpy(r.integers(0, len(X), batch)); x, y = X[k], Y[k]; y = y[:, :int((y >= 0).sum(1).max())]
        q = np.flatnonzero(r.random(batch) < cover)                                  # 낱말 하나를 가리고도 옮겨 보게 한다
        if len(q): x = x.clone(); x[torch.from_numpy(q), torch.from_numpy(r.integers(0, L, len(q)))] = 0
        l = F.cross_entropy(m(x, y).flatten(0, 1), y.flatten(), ignore_index=-1); opt.zero_grad(set_to_none=True); l.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); acc.append(l.item())
        if log and i % log == 0: print(f'  {i} 손실 {np.mean(acc[-log:]):.4f} {time.time() - t0:.0f}초 cpu {time.process_time() - c0:.0f}  낱말 {show(score(m, T, 100)[0])}', flush=True)
    return m


def kinds(L):
    """길이 L 로 만들 수 있는 서로 다른 문장의 수"""
    def one(form):                                                              # 누가마다의 수 (누가는 뜻에 영향이 없으므로 열 사람이 모두 같다)
        t, p, a = form; return sum((len(WHEN) if t else 1) * (len(PLACES[v]) if p else 1) * (sum(fits(k, o, v) for k in range(len(HOW))) if a else 1) for v in range(len(DID)) for o in THINGS[v])
    # 두 마디의 누가는 서로 다르고, 나와 우리는 함께 나오지 않는다
    return sum(len(WHO) * one(q[0]) if len(q) == 1 else (len(WHO) * (len(WHO) - 1) - 2) * one(q[0]) * one(q[1]) for q in SHAPES[L])


def load(path, bits=None):
    s = torch.load(path); m = Net(s['read.weight_hh_l0'].shape[1], 16, 'q.weight' in s); p = pack(s, bits) if bits else None
    m.load_state_dict({k: torch.tensor(v) for k, v in unpacked(p).items()} if bits else s); return m, p


def export(folder, seed):
    T = Set(1000, 77, True); full = Set(24, 5, True).by[12][3]
    nets = {f'{k}{c}': load(f'{folder}/{k}-{c}-{seed[k, c]}.pt', 16) for k, c in (('seq', 8), ('seq', 16), ('seq', 32), ('att', 16))}
    rates = {n: [np.round(q, 4).tolist() for q in score(m, T, 1000)] for n, (m, _) in nets.items()}
    for n, r in rates.items(): print(n, '낱말', show(r[0]), '\n    통째', show(r[1]), flush=True)
    miss = {c: lost(nets[f'seq{c}'][0], T) for c in (8, 16, 32)}; print('12낱말에서 갈래마다 틀린 비율', miss)
    # 처음 보일 문장: 길이마다 맞힌 비율이 평균에 가장 가까운 것부터
    def cut(f, L):
        q = lambda c, k: (c[0], c[1] if k > 5 else None, c[2] if k > 4 else None, c[3] if k > 3 else None, c[4], c[5])
        return [q(f[0], L)] if L <= 6 else [q(f[0], min(6, L - 3)), q(f[1], max(3, L - 6))]
    def ok(m, cs): k, e, at = say(cs); g, _ = m.greedy(torch.tensor([[KI[w] for w in k]])); return np.mean(marks(g[0].tolist(), [EI[w] for w in e] + [0], at)[0])
    far = lambda f: sum((ok(nets['seq16'][0], cut(f, L)) - rates['seq16'][0][i]) ** 2 for i, L in enumerate(SHAPES))
    full = sorted(full, key=far)
    out = ROOT / 'src/worlds/memory'; line = dict(separators=(',', ':'), ensure_ascii=False)
    (out / 'seq.json').write_text(json.dumps({'ko': KO, 'en': EN, 'nets': {c: nets[f'seq{c}'][1] for c in (8, 16, 32)}, 'rates': {c: rates[f'seq{c}'][0] for c in (8, 16, 32)}, 'whole': {c: rates[f'seq{c}'][1] for c in (8, 16, 32)}, 'lost': miss, 'kinds': [kinds(L) for L in SHAPES], 'full': full}, **line))
    (out / 'att.json').write_text(json.dumps({'net': nets['att16'][1], 'rates': rates['att16'][0]}, **line))
    ref = []
    for n, (m, _) in nets.items():
        for L, (x, y, at, S) in T.by.items():
            for i in (0, 1):
                g, a = m.greedy(x[i:i + 1]); w = words(g[0].tolist()); h, c = m.read(m.ko(x[i:i + 1])); z = torch.tensor([[GO] + w]); e = m.en(z)
                d, _ = m.write(torch.cat([e, c[0][:, None].expand(-1, z.shape[1], -1)], -1), c); p = m.say(d, h)[0].softmax(-1)[0]
                k, e, _ = say(S[i]); ref.append({'net': n, 'say': S[i], 'ko': ' '.join(k), 'en': ' '.join(e), 'got': ' '.join(EN[q] for q in w), 'p': [round(p[t, q].item(), 5) for t, q in enumerate(w)], 'ok': [int(q) for q in marks(g[0].tolist(), y[i].tolist(), at[i])[0]],
                    'last': [round(q, 5) for q in c[0, 0].tolist()], **({'looks': [[round(q, 4) for q in r] for r in a[0, :len(w)].tolist()]} if a is not None else {})})
    (ROOT / 'tests/translate.ref.json').write_text(json.dumps(ref, **line))
    for f in ('src/worlds/memory/seq.json', 'src/worlds/memory/att.json', 'tests/translate.ref.json'): print(f, (ROOT / f).stat().st_size // 1024, 'KB')
    print('가짓수', [kinds(L) for L in SHAPES])


if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('do'); p.add_argument('arg', nargs='*'); p.add_argument('--kind', default='seq'); p.add_argument('--cells', type=int, default=32); p.add_argument('--seed', type=int, default=1)
    p.add_argument('--steps', type=int, default=8000); p.add_argument('--E', type=int, default=16); p.add_argument('--A', type=int, default=8); p.add_argument('--lr', type=float, default=1e-2); p.add_argument('--out', default='.'); p.add_argument('--batch', type=int, default=128); p.add_argument('--logs', type=int, default=5); p.add_argument('--pick', default='8=1,16=1,32=1,att=1'); a = p.parse_args()
    torch.set_num_threads(1); torch.set_flush_denormal(True)
    if a.do == 'show':
        r = random.Random(5); print(len(KO), len(EN), '빼 둔 짝', len(HELD))
        for i in range(int((a.arg or [100])[0])):
            k, e, at = say(sentence(r, r.choice(list(SHAPES)), i % 2 == 0)); print(' '.join(k), '/', ' '.join(e), '/', ' '.join(e[j] for j in at))
    if a.do == 'look':
        T = Set(1000, 77, True)
        for f in a.arg: m, _ = load(f); print(f, '낱말', show(score(m, T, 1000)[0]), {k: f'{100 * u / max(v, 1):.1f}% ({u}/{v})' for k, (u, v) in eyes(m, T).items()}, flush=True)
    if a.do == 'export':                                                         # 폴더, 그리고 모델마다의 씨앗: --pick 8=1,16=1,32=1,att=1
        q = dict(v.split('=') for v in a.pick.split(','))
        with torch.no_grad(): export(a.arg[0], {('seq', 8): q['8'], ('seq', 16): q['16'], ('seq', 32): q['32'], ('att', 16): q['att']})
    if a.do == 'train':
        t = time.time(); D, T = Set(12000, 1, False), Set(400, 2, True); print(f'자료 {time.time() - t:.0f}초', {L: len(v[0]) for L, v in T.by.items()}, flush=True)
        m = train(a.kind, a.cells, a.seed, D, T, a.steps, a.E, a.A, a.batch, a.lr, log=max(1, a.steps // a.logs)); w, g, s = score(m, T, 400, True)
        print(a.kind, a.cells, '칸 씨앗', a.seed, '가중치', sum(q.numel() for q in m.parameters())); print('낱말', show(w)); print('통째', show(g))
        for L in (6, 9, 12): print('자리', L, show(s[L]))
        torch.save(m.state_dict(), f'{a.out}/{a.kind}-{a.cells}-{a.seed}.pt')
