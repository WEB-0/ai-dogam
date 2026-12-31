"""97번 BERT 를 이어 가르쳐 문장 임베딩(Sentence-BERT)을 만든다. 뜻이 같은 문장의 숫자 64개가 같은 쪽을 가리키게 한다.

    python tools/train/story_sentence.py train 0          # 코어 하나로 2~5분. sentence-0.pt
    python tools/train/story_sentence.py export sentence-0.pt
        # 8비트로 줄여 src/sims/sentence-bert/model.json 으로 내보내고, 안 배운 문장에서 재어 measured.ts 와 tests/sentence-bert.ref.json 을 쓴다
    .pt 파일은 환경 변수 STORY_OUT 이 가리키는 폴더에 둔다. 문장은 sentence_corpus.py 가 만든다.

차례
    1. 이야기 BERT(bert.json)의 가중치를 그대로 받는다. 이야기에 없던 조각만 새로 만든다.
    2. 새 문장으로 빈칸 채우기를 이어서 배운다. 여기까지가 화면의 ‘BERT 그대로’다. 문장끼리 견주는 법은 배운 적이 없다.
    3. 문장쌍으로 배운다. 같은 신경망에 두 문장을 따로 넣어 자리마다의 숫자를 평균 내고(문장마다 64개), 두 줄이 이루는 각의 코사인이
       매겨 둔 점수에 가까워지게 한다: 뜻이 같으면 1(5점), 소재만 같으면 0.4(2점), 소재가 다르면 0(0점). 논문(라이머스·구레비치 2019)의 회귀 목적 함수다.
"""
from story_common import *
from story_bert import Bert, SIZE, read_bert, blank_loss
from story_gpt import b64, out_dir
from sentence_corpus import BASE, FLAT, FRAMES, FRESH, KEEP, MAP, SCREEN, TAIL, SUFFIX, base, build, pieces_of, text_of

SPAN = 20                       # 한 문장의 조각 수 (시작과 끝까지)
SAME, NEAR, FAR = 1., .4, 0.    # 문장쌍의 점수 5, 2, 0
HOME = ROOT / 'src/sims/sentence-bert'


class World:
    """문장과 조각 목록. 이야기 세계에 있던 조각은 old 에 옛 번호를 적어 둔다"""
    def __init__(self):
        self.lines = build(); story = Tokenizer.read(); used = sorted({p for l in self.lines for p in pieces_of(l.text)} | {p for t in SCREEN for p in pieces_of(t)}, key=lambda p: (story.id.get(p, 10 ** 6), p))
        self.pieces = SPECIAL + used; self.id = {p: i for i, p in enumerate(self.pieces)}; self.old = [story.id.get(p, -1) for p in self.pieces]
        self.train = [l for l in self.lines if not l.held]; self.test = [l for l in self.lines if l.held]
    def ids(self, t): return [BOS, *(self.id[p] for p in pieces_of(t)), EOS]
    def rows(self, texts): r = [self.ids(t) for t in texts]; return padded(r, max(map(len, r)))


class Feed:
    """묶음 하나: 소재 여섯을 고르고, 소재마다 뜻이 다른 두세 무리에서 문장을 네 개씩. (조각 [48~, T], 매겨 둔 점수 [n, n])"""
    def __init__(self, w, seed, topics=6, each=4):
        self.w, self.r, self.topics, self.each = w, np.random.default_rng(seed), topics, each; self.by = {}
        for l in w.train: self.by.setdefault(l.topic, {}).setdefault(l.mean, {}).setdefault(l.frame, []).append(l.text)
        self.names = list(self.by)
    def one(self, a): return a[int(self.r.integers(len(a)))]
    def means(self, topic):
        ms = list(self.by[topic])
        if topic in FLAT: return [ms[i] for i in self.r.permutation(len(ms))[:2]]
        while True:                                     # 사람을 맞바꾼 것과, 아주 다른 사람들 것을 함께 넣는다
            a, b, x = self.one(ms); c = self.one(ms)
            if (b, a, x) in self.by[topic] and c[:2] not in ((a, b), (b, a)): return [(a, b, x), (b, a, x), c]
    def pick(self, topic, mean):
        fs = self.by[topic][mean]; ks = list(fs); at = self.r.permutation(len(ks))
        return [self.one(fs[ks[at[i % len(ks)]]]) for i in range(self.each)]
    def __call__(self):
        text, tag = [], []
        for t in self.r.permutation(len(self.names))[:self.topics]:
            for m in self.means(self.names[t]): text += self.pick(self.names[t], m); tag += [(t, m)] * self.each
        S = np.array([[SAME if a == b else NEAR if a[0] == b[0] else FAR for b in tag] for a in tag], dtype=np.float32)
        return self.w.rows(text), torch.from_numpy(S)
    def blanks(self, n=64, rate=.2, g=None):
        """빈칸 채우기 묶음. 문장을 소재마다 고르게 뽑는다"""
        rows = [self.w.ids(self.one(self.by[t][m][self.one(list(self.by[t][m]))])) for t in (self.one(self.names) for _ in range(n)) for m in (self.one(list(self.by[t])),)]
        return hide(padded(rows, max(map(len, rows))), rate, len(self.w.pieces), g)


def embed(m, x):
    """문장마다 자리의 숫자를 평균 내고 길이를 1로 맞춘 것 [n, 64]"""
    w = (x != PAD)[..., None].float()
    return F.normalize((m.vectors(x) * w).sum(1) / w.sum(1), dim=-1)


def pair_loss(m, batch):
    x, S = batch; v = embed(m, x); e = (v @ v.T - S) ** 2; off = ~torch.eye(len(S), dtype=torch.bool)
    return sum(e[off & (S == s)].mean() for s in (SAME, S.new_tensor(NEAR), FAR)) / 3


def bags(texts):
    """낱말 점수(TF-IDF). 조사와 어미를 떼고 기본형으로 센다. 드문 정도는 이 문장들 안에서 센다"""
    rows = [[b for p in pieces_of(t) if (b := base(p))] for t in texts]; words = sorted({b for r in rows for b in r}); at = {b: i for i, b in enumerate(words)}; Z = np.zeros((len(rows), len(words)))
    for i, r in enumerate(rows):
        for b in r: Z[i, at[b]] += 1
    Z *= np.log(len(rows) / (Z > 0).sum(0)); n = np.linalg.norm(Z, axis=1, keepdims=True)
    return Z / np.where(n, n, 1)


@torch.no_grad()
def vec(m, w, texts): return embed(m, w.rows(texts)).numpy()


def pool(w, r):
    """안 배운 문장에서 틀마다 하나씩 뽑은 묶음. 사람 이름이 든 소재는 한 번도 함께 가르치지 않은 언니와 동생의 시합만 넣는다"""
    by = {}
    for l in w.test:
        if l.topic in FLAT or l.topic == '시합' and set(l.mean[:2]) == set(KEEP): by.setdefault((l.frame, l.mean), []).append(l)
    return [a[int(r.integers(len(a)))] for a in by.values()]


def judge(w, models, times=20):
    """가장 가까운 문장이 같은 뜻인 비율과, 짝의 갈래마다 평균 코사인"""
    hit = {k: [] for k in ('words', *models)}; cos = {k: {} for k in hit}; n = 0
    for s in range(times):
        P = pool(w, np.random.default_rng(s)); T = [l.text for l in P]; n = len(P); V = {'words': bags(T), **{k: vec(m, w, T) for k, m in models.items()}}
        same = np.array([[a.topic == b.topic and a.mean == b.mean for b in P] for a in P]); topic = np.array([[a.topic == b.topic for b in P] for a in P]); up = np.triu(np.ones((n, n), bool), 1); none = V['words'] @ V['words'].T < 1e-9
        for k, v in V.items():
            C = v @ v.T; np.fill_diagonal(C, -9); j = C.argmax(1); hit[k].append(np.mean(same[np.arange(n), j] & (C.max(1) > 1e-9)))
            for name, q in (('같은 뜻', same), ('겹치는 낱말 없이 같은 뜻', same & none), ('소재만 같음', topic & ~same), ('다른 소재', ~topic)): cos[k].setdefault(name, []).append(C[up & q].mean())
    return dict(pool=n, hit={k: round(float(np.mean(v)), 4) for k, v in hit.items()}, cos={k: {a: round(float(np.mean(b)), 3) for a, b in v.items()} for k, v in cos.items()})


def fresh(w, models):
    """틀을 벗어나 새로 쓴 문장끼리 견줄 때 가장 가까운 문장이 같은 뜻인 비율"""
    T, tag = zip(*[(t, k) for k, a in FRESH.items() for t in a]); known = {l.text for l in w.lines}; assert not known & set(T); hit = {}
    for k, v in {'words': bags(T), **{k: vec(m, w, T) for k, m in models.items()}}.items():
        C = v @ v.T; np.fill_diagonal(C, -9); hit[k] = round(float(np.mean([tag[a] == tag[b] and C[a, b] > 1e-9 for a, b in enumerate(C.argmax(1))])), 4)
    return dict(n=len(T), hit=hit)


def show(m, w):
    """화면의 문장들을 기준 문장과 견준 값"""
    for f in FRAMES.values():
        T = [' '.join(p) for p in __import__('itertools').product(*f)]; v, b = vec(m, w, T), bags(SCREEN); at = [SCREEN.index(t) for t in T]
        print('  ' + text_of(T[0]) + ' | ' + ', '.join(f'{text_of(t)} {b[at[0]] @ b[at[i]]:.2f}/{v[0] @ v[i]:.2f}' for i, t in enumerate(T) if i))


def main(seed):
    w = World(); V = len(w.pieces); torch.manual_seed(seed); torch.set_num_threads(int(os.environ.get('STORY_THREADS', 1))); src = read_bert(); m = Bert(V, **SIZE, ctx=SPAN); s = src.state_dict()
    if not os.environ.get('SCRATCH'):
        wte = torch.randn(V, SIZE['d']) * s['wte'].std()
        for i, k in enumerate(w.old):
            if k >= 0: wte[i] = s['wte'][k]
        m.load_state_dict({**s, 'wte': wte, 'wpe': s['wpe'][:SPAN]})
    print(f'조각 {V}개(이야기에 있던 것 {sum(k >= 0 for k in w.old) - 5}개), 가중치 {sum(p.numel() for p in m.parameters()):,}개, 배우는 문장 {len(w.train):,}개, 빼 둔 문장 {len(w.test):,}개', flush=True)
    feed = Feed(w, seed); g = torch.Generator().manual_seed(seed); hist = []
    def go(steps, lr, loss, batch, name, log):
        big = [p for p in m.parameters() if p.dim() > 1]; small = [p for p in m.parameters() if p.dim() <= 1]; opt = torch.optim.AdamW([{'params': big, 'weight_decay': .01}, {'params': small, 'weight_decay': 0}], lr=lr, betas=(.9, .98)); t0, acc = time.time(), []
        for i in range(1, steps + 1):
            for q in opt.param_groups: q['lr'] = lr * min(i / 100, .5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
            L = loss(m, batch()); opt.zero_grad(set_to_none=True); L.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); acc.append(L.item())
            if i % log == 0 or i == steps:
                m.eval(); j = judge(w, {'m': m}, 3); m.train(); hist.append((name, i, float(np.mean(acc)), j['hit']['m'])); acc = []; print(f"{name} {i:5d}  손실 {hist[-1][2]:.4f}  가장 가까운 문장이 같은 뜻 {j['hit']['m']:.3f}  {j['cos']['m']}  {time.time() - t0:.0f}초", flush=True)
    m.train(); go(int(os.environ.get('BLANKS', 1200)), 2e-3, blank_loss, lambda: feed.blanks(g=g), '빈칸', 400); before = {k: v.clone() for k, v in m.state_dict().items()}
    go(int(os.environ.get('STEPS', 3000)), 2e-3, pair_loss, feed, '문장쌍', 400); m.eval()
    torch.save(dict(state=m.state_dict(), before=before, hist=hist, pieces=w.pieces), out_dir() / f'sentence-{seed}{os.environ.get("TAG", "")}.pt'); show(m, w)
    b = Bert(V, **SIZE, ctx=SPAN); b.load_state_dict(before); print('BERT 그대로'); show(b.eval(), w); print(json.dumps(judge(w, {'before': b, 'after': m}), ensure_ascii=False, indent=1))


# ───────────────────────── 내보내기 ─────────────────────────
NEW = {'이 영화 안 지루하다': ('영화', '좋음'), '그 작품 안 지루하다': ('영화', '좋음'), '시험+을 안 망쳤다': ('시험', '잘함')}     # 틀에 없는 문장의 뜻


def around(S, a, starts=24):
    """a 를 가운데 두고 나머지를 둘러 놓는다. a 와의 거리는 √(1 − 닮은 정도)로 화면이 정확히 지키고, 여기서는 방향만 고른다.
    닮은 문장끼리 가까운 방향에 오도록, 나머지 문장끼리의 거리도 되도록 √(1 − 닮은 정도)에 맞춘다. 방향을 도(°)로 준다"""
    from scipy.optimize import minimize
    n = len(S); D = np.sqrt(np.clip(1 - S, 0, None)); r = D[a]; i, j = np.triu_indices(n, 1); k = (i != a) & (j != a); i, j = i[k], j[k]; d = D[i, j]; w = 1 / (d + .15) ** 2; twin = d < .01
    def f(t):
        x, y = r * np.cos(t), r * np.sin(t); dx, dy = x[i] - x[j], y[i] - y[j]; q = np.sqrt(dx * dx + dy * dy + 1e-9); hit = np.where(twin, 0, np.maximum(0, .1 - q)); g = 2 * w * (q - d) - 800 * hit; G = [np.bincount(i, g * v / q, n) - np.bincount(j, g * v / q, n) for v in (dx, dy)]
        return (w * (q - d) ** 2).sum() + 400 * (hit ** 2).sum(), G[1] * x - G[0] * y
    best = min((minimize(f, np.random.default_rng(s).uniform(0, 2 * np.pi, n), jac=True, method='L-BFGS-B', options=dict(maxiter=500)) for s in range(starts)), key=lambda q: q.fun)
    return [round(math.degrees(t)) % 360 for t in best.x]


def export(name):
    q = torch.load(out_dir() / name); w = World(); V = len(w.pieces); assert w.pieces == q['pieces'], '문장이 바뀌었다. 다시 배워야 한다'
    m, b = Bert(V, **SIZE, ctx=SPAN), Bert(V, **SIZE, ctx=SPAN); m.load_state_dict(q['state']); b.load_state_dict(q['before']); m.eval(); b.eval(); full = judge(w, {'before': b, 'after': m})
    d = pack(m.state_dict()); m.load_state_dict({k: torch.from_numpy(v.copy()) for k, v in unpacked(d).items()}); B = vec(b, w, SCREEN); small = pack({'v': B}, bits=8)['v']; B = unpacked({'v': small})['v']; B /= np.linalg.norm(B, axis=1, keepdims=True)
    HOME.mkdir(parents=True, exist_ok=True); known = {l.text: (l.topic, l.mean[0]) for l in w.lines} | NEW
    A, W = vec(m, w, SCREEN), bags(SCREEN); first = [SCREEN.index(' '.join(s[0] for s in f)) for f in FRAMES.values()]; turn = {k: [around(v @ v.T, a) for a in first] for k, v in (('words', W), ('before', B), ('after', A))}
    data = dict(lines=[[t, *known[t]] for t in SCREEN], shown=sum(len(r) for _, _, r in MAP), frames=FRAMES, base={p: base(p) for p in sorted({p for t in SCREEN for p in pieces_of(t)}) if base(p) != p.removeprefix('##')}, turn=turn)
    (HOME / 'sentences.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    (HOME / 'model.json').write_text(json.dumps(dict(pieces=w.pieces, before=small, w=d), ensure_ascii=False, separators=(',', ':')))
    j = judge(w, {'before': b, 'after': m}); print('8비트로 줄이기 전', full['hit'], '뒤', j['hit'])
    out = dict(params=sum(p.numel() for p in m.parameters()), pieces=V - len(SPECIAL), learned=len(w.train), pool=j['pool'], hit=j['hit'], fresh=fresh(w, {'before': b, 'after': m}), cos=j['cos'])
    note = dict(params='가중치의 수', pieces='아는 조각의 수', learned='가르친 문장의 수. 화면의 문장은 하나도 들어 있지 않다', pool='재는 데 쓴 문장의 수. 가르치지 않은 문장에서 틀마다 하나씩 뽑는다', hit='가장 가까운 문장이 같은 뜻인 비율(20번 뽑은 평균). words 는 낱말 점수(TF-IDF), before 는 빈칸 채우기만 배운 BERT 의 숫자를 평균 낸 것, after 는 문장쌍으로 더 배운 것', fresh='틀을 벗어나 새로 쓴 문장(sentence_corpus.py 의 FRESH) n 개끼리 견주었을 때의 같은 비율',
                cos='짝의 갈래마다 평균 코사인')
    (HOME / 'measured.ts').write_text('/* tools/train/story_sentence.py 가 잰 값. 가르치지 않은 문장에서, 내보낸(8비트) 모델로 쟀다 */\nexport const MEASURED = {\n' + ',\n'.join(f'\t/** {note[k]} */\n\t{k}: {json.dumps(v, ensure_ascii=False)}' for k, v in out.items()) + '\n} as const;\n')
    r = lambda M: [[round(float(a), 5) for a in x] for x in M]
    ref = dict(ids=[w.ids(t) for t in SCREEN], z=[b64(m.vectors(torch.tensor([w.ids(t)]))[0].mean(0)) for t in SCREEN[:8]], after=r(A @ A.T), before=r(B @ B.T), words=r(W @ W.T))
    (ROOT / 'tests/sentence-bert.ref.json').write_text(json.dumps(ref, separators=(',', ':'))); show(m, w)
    for f in ('sentences.json', 'model.json'): print(f, (HOME / f).stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1] == 'train': main(int(sys.argv[2]))
    else:
        with torch.no_grad(): export(sys.argv[2])
