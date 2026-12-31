"""작은 이야기 세계의 BERT 를 학습한다. 앞뒤를 모두 보고 가린 조각을 맞힌다.

    python tools/train/story_bert.py bert 0            # 시드 0 으로 4,000걸음 배운다 → bert-0.pt (코어 하나로 6분쯤)
    python tools/train/story_bert.py more bert-0.pt    # 이어서 10,000걸음 더 배운다 → bert-0-more.pt (15분쯤)
    python tools/train/story_bert.py export bert-0-more.pt
                                                       # 8비트로 줄여 src/worlds/pretrained/bert.json 으로 내보내고, 안 배운 이야기에서 GPT 와 견주어
                                                       # src/worlds/pretrained/measured.ts 와 tests/bert.ref.json 을 쓴다
    .pt 파일은 환경 변수 STORY_OUT 이 가리키는 폴더에, 말뭉치는 STORY_CACHE 폴더에 둔다.

    from story_bert import read_bert                   # bert.json 을 PyTorch 모델로 되읽기. 문장 임베딩처럼 이어서 가르칠 때
    m = read_bert(); z = m.vectors(ids)                # [B, T, d] 자리마다의 숫자 64개

진짜 BERT 와 같은 것: 조각의 15% 를 가리고(열에 여덟은 <가림>, 하나는 아무 조각, 하나는 그대로) 앞뒤를 모두 보고 맞힌다.
다른 것: 층 3, 머리 4, d 64, 가중치 148,736개. 두 문장이 이어지는지 맞히는 문제(다음 문장 맞히기)는 넣지 않았다.
절반은 이야기 한 편을 통째로, 절반은 그 가운데 이어진 한두세 문장만 넣는다(화면의 짧은 글도 읽을 수 있게).
"""
from story_common import *
from story_gpt import Lin, out_dir

SIZE = dict(d=64, layers=3, heads=4, wide=2)
OUT = ROOT / 'src/worlds/pretrained'


class Block(nn.Module):
    """story_gpt.Block 과 같은 층에서 '뒤를 못 보게 하는 가리개'만 뺀 것"""
    def __init__(self, d, heads, layers, wide):
        super().__init__()
        self.H = heads
        self.ln1 = nn.LayerNorm(d); self.qkv = Lin(d, 3 * d); self.out = Lin(d, d, .02 / (2 * layers) ** .5)
        self.ln2 = nn.LayerNorm(d); self.up = Lin(d, wide * d); self.down = Lin(wide * d, d, .02 / (2 * layers) ** .5)

    def forward(self, x, see, keep=None, drop=()):
        B, T, d = x.shape
        q, k, v = (t.view(B, T, self.H, d // self.H).transpose(1, 2) for t in self.qkv(self.ln1(x)).split(d, -1))
        if keep is None and not drop: z = F.scaled_dot_product_attention(q, k, v, attn_mask=see)
        else:
            a = (q @ k.transpose(-1, -2) / (d // self.H) ** .5).masked_fill(~see, -torch.inf).softmax(-1)
            if keep is not None: keep.append(a)
            z = a @ v
            if drop: z = z * torch.tensor([h not in drop for h in range(self.H)]).view(1, -1, 1, 1)
        x = x + self.out(z.transpose(1, 2).reshape(B, T, d))
        return x + self.down(F.gelu(self.up(self.ln2(x)), approximate='tanh'))


class Bert(nn.Module):
    def __init__(self, V, d=64, layers=3, heads=4, wide=2, ctx=CTX):
        super().__init__()
        self.wte = nn.Parameter(torch.randn(V, d) * .02); self.wpe = nn.Parameter(torch.randn(ctx, d) * .02)
        self.h = nn.ModuleList(Block(d, heads, layers, wide) for _ in range(layers)); self.ln = nn.LayerNorm(d)

    def vectors(self, ids, keep=None, attn=None, drop=()):
        """자리마다의 숫자 d 개 (맨 위 층, 정규화한 뒤). keep 에 빈 목록을 주면 층마다의 값을 담는다"""
        x = self.wte[ids] + self.wpe[:ids.shape[1]]; see = (ids != PAD)[:, None, None, :]
        if keep is not None: keep.append(x)
        for l, b in enumerate(self.h):
            x = b(x, see, attn, [h for q, h in drop if q == l])
            if keep is not None: keep.append(x)
        return self.ln(x)
    def forward(self, ids, at=None, **k):
        """자리마다 조각의 점수 [B, T, V]. at 을 주면 그 자리들만 [n, V]"""
        z = self.vectors(ids, **k)
        return (z if at is None else z[at]) @ self.wte.T


def read_bert(path=OUT / 'bert.json'):
    d = json.loads(pathlib.Path(path).read_text()); m = Bert(d['wte']['shape'][0], **SIZE, ctx=d['wpe']['shape'][0])
    m.load_state_dict({k: torch.from_numpy(v.copy()) for k, v in unpacked(d).items()})
    return m.eval()


class Pages:
    """학습 묶음. 이야기 한 편이나 그 가운데 이어진 한두세 문장을 <시작> … <끝> 으로 싸고 15% 를 가린다. (가린 x, 원래 조각 y) 를 준다. y 는 가리지 않은 자리가 <빈칸>"""
    def __init__(self, data, batch=64, seed=0, part=.5, rate=.15):
        self.r, self.g, self.batch, self.part, self.rate, self.V = np.random.default_rng(seed), torch.Generator().manual_seed(seed), batch, part, rate, len(data.tok.pieces)
        dot = data.tok.id[GLUE + '.']; self.rows = [r[1:-1] for r in data.ids(data.train)]
        self.cuts = [[0, *(i + 1 for i, k in enumerate(r) if k == dot)] for r in self.rows]
    def one(self, i, short):
        r, c = self.rows[i], self.cuts[i]
        if short: n = int(self.r.integers(1, min(3, len(c) - 1) + 1)); a = int(self.r.integers(0, len(c) - n)); r = r[c[a]:c[a + n]]
        return [BOS, *r, EOS]
    def __call__(self):
        short = self.r.random() < self.part      # 긴 글과 짧은 글을 섞지 않아 <빈칸> 을 덜 채운다
        rows = [self.one(i, short) for i in self.r.integers(0, len(self.rows), self.batch)]
        return hide(padded(rows, max(map(len, rows))), self.rate, self.V, self.g)


def blank_loss(m, batch):
    x, y = batch; at = y != PAD
    return F.cross_entropy(m(x, at), y[at])


@torch.no_grad()
def blank_score(m, data, n=400):
    """안 배운 이야기에서 15% 를 가리고 잰 손실. 가리는 자리는 언제나 같다"""
    was = m.training; m.eval(); x, y = hide(padded(data.ids(data.test[:n])), V=len(data.tok.pieces), g=torch.Generator().manual_seed(0)); at = y != PAD
    L = F.cross_entropy(m(x, at), y[at]).item(); m.train(was)
    return L


@torch.no_grad()
def one_by_one(m, rows, batch=256):
    """이야기마다 조각을 하나씩 가리고 맞힌 결과. [이야기][자리] = (맞힌 조각, 맞는 조각에 준 확률). <시작> 과 <끝> 은 빼고 센다"""
    m.eval(); out = [[] for _ in rows]; todo = [(i, t) for i, r in enumerate(rows) for t in range(1, len(r) - 1)]
    todo.sort(key=lambda q: len(rows[q[0]])); got = {}
    for s in range(0, len(todo), batch):
        part = todo[s:s + batch]; x = padded([rows[i] for i, _ in part], max(len(rows[i]) for i, _ in part)); at = (torch.arange(len(part)), torch.tensor([t for _, t in part]))
        y = x[at].clone(); x[at] = MASK; p = m(x, at).softmax(-1); top = p.argmax(-1)
        for (i, t), a, b in zip(part, top.tolist(), p[torch.arange(len(part)), y].tolist()): got[i, t] = (a, b)
    for i, r in enumerate(rows): out[i] = [got[i, t] for t in range(1, len(r) - 1)]
    return out


# ───────────────────────── 재기 ─────────────────────────
NOTES = {'params': '가중치의 수', 'stories': '잰 이야기의 수 (배우지 않은 것)', 'kinds': '조각을 하나씩 가리고(마침표 빼고) 맞힌 비율. n 은 가린 자리의 수, bert 는 앞뒤를 모두 볼 때, gpt 는 같은 자리를 이야기 GPT 가 앞만 보고 맞힐 때',
         'few': '이야기의 주제 10가지 나누기. 주제마다 이름표를 붙인 이야기 k 편만 보여 주고, 배우지 않은 이야기 1,000편을 맞힌 비율(20번 평균). bert 는 미리 배운 BERT 의 숫자(자리마다의 숫자 64개를 평균)에, raw 는 배우지 않은 같은 신경망의 숫자에, words 는 낱말 점수(TF-IDF)에 로지스틱 회귀를 얹은 것',
         'history': '학습 기록 [걸음, 그동안 배운 묶음의 평균 손실, 안 배운 이야기의 손실]'}


def group(kind, first):
    """화면에 보일 갈래"""
    if kind == '이름': return '처음 나온 이름' if first else '다시 나온 이름'
    return {'조사': '조사', '움직임': '움직임', '물건': '물건과 음식', '음식': '물건과 음식', '곳': '때와 곳', '때': '때와 곳'}.get(kind)


@torch.no_grad()
def kinds(m, D, S):
    from story_gpt import read_gpt
    g = read_gpt(); rows = D.ids(S); B = one_by_one(m, rows); c = {}
    for s in range(0, len(rows), 200):
        p = g(padded(rows[s:s + 200])).argmax(-1).tolist()
        for i, r in enumerate(rows[s:s + 200]):
            seen = set()
            for t in range(1, len(r) - 1):
                k = D.tok.kinds[r[t]]
                if k == '부호': continue
                for name in ('전체', group(k, r[t] not in seen)):
                    if name: a = c.setdefault(name, [0, 0, 0]); a[0] += 1; a[1] += B[s + i][t - 1][0] == r[t]; a[2] += p[i][t - 1] == r[t]
                seen.add(r[t])
    return {k: dict(n=n, bert=round(a / n, 4), gpt=round(b / n, 4)) for k, (n, a, b) in c.items()}


@torch.no_grad()
def means(m, rows):
    """이야기마다 자리의 숫자를 평균 낸 것 (<시작> 과 <끝> 까지)"""
    out = []
    for i in range(0, len(rows), 250): x = padded(rows[i:i + 250]); w = (x != PAD)[..., None].float(); out.append((m.vectors(x) * w).sum(1) / w.sum(1))
    return torch.cat(out).numpy()


def few(m, D, sizes=(1, 2, 4, 8, 16, 32), times=20):
    from sklearn.feature_extraction.text import TfidfTransformer
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    r = np.random.default_rng(0); test = [D.test[i] for i in r.permutation(len(D.test))[:1000]]; pool = [D.train[i] for i in r.permutation(len(D.train))[:6000]]
    torch.manual_seed(1); raw = Bert(len(D.tok.pieces), **SIZE).eval(); y = lambda S: np.array([TOPICS.index(s.topic) for s in S]); Y, Yt = y(pool), y(test); X = {}
    for name, q in (('bert', m), ('raw', raw)): a, b = means(q, D.ids(pool)), means(q, D.ids(test)); s = StandardScaler().fit(a); X[name] = (s.transform(a), s.transform(b), .1)
    def bag(S):
        Z = np.zeros((len(S), len(D.tok.pieces)))
        for i, row in enumerate(D.ids(S)): np.add.at(Z[i], row[1:-1], 1)
        return Z
    t = TfidfTransformer(sublinear_tf=True).fit(bag(D.train[:6000])); X['words'] = (t.transform(bag(pool)).toarray(), t.transform(bag(test)).toarray(), 10.)
    out = dict(k=list(sizes), **{n: [] for n in X})
    for k in sizes:
        hit = {n: [] for n in X}
        for q in range(times):
            g = np.random.default_rng(100 + q); at = np.concatenate([g.permutation(np.flatnonzero(Y == c))[:k] for c in range(len(TOPICS))])
            for n, (a, b, C) in X.items(): hit[n].append((LogisticRegression(C=C, max_iter=3000).fit(a[at], Y[at]).predict(b) == Yt).mean())
        for n in X: out[n].append(round(float(np.mean(hit[n])), 4))
    return out


@torch.no_grad()
def reference(m, D):
    """TypeScript 셈과 견줄 기준값: 안 배운 이야기 네 편의 몇 자리를 가리고 얻은 점수, 본 비율, 자리마다의 숫자"""
    from story_gpt import b64
    out = []
    for i in (0, 77, 555, 1999):
        r = D.ids([D.test[i]])[0]
        for t in (1, len(r) // 2, len(r) - 3):
            x = torch.tensor([r]); x[0, t] = MASK; at = []; z = m.vectors(x, attn=at)[0]
            out.append(dict(ids=r, at=t, z=b64(z[t]), score=b64(z[t] @ m.wte.T), attn=b64(torch.stack(at)[:, 0, :, t]), mean=b64(z.mean(0))))
    return out


if __name__ == '__main__':
    what = sys.argv[1]; D = load(60000); torch.set_num_threads(int(os.environ.get('STORY_THREADS', 1))); V = len(D.tok.pieces)
    if what in ('bert', 'more'):
        if what == 'bert': seed = int(sys.argv[2]); torch.manual_seed(seed); m = Bert(V, **SIZE); hist, name, plan = [], f'bert-{seed}', dict(steps=int(os.environ.get('STEPS', 4000)), lr=4e-3)
        else: q = torch.load(out_dir() / sys.argv[2]); m = Bert(V, **SIZE); m.load_state_dict(q['state']); hist = q['hist']; seed = 1000 + hist[-1][0]; name = pathlib.Path(sys.argv[2]).stem + '-more'; plan = dict(steps=int(os.environ.get('STEPS', 10000)), lr=float(os.environ.get('LR', 3e-3)))
        print(name, f'{sum(p.numel() for p in m.parameters()):,}개', flush=True); done = hist[-1][0] if hist else 0
        hist = hist + [(done + i, a, b) for i, a, b in fit(m, D, seed=seed, loss=blank_loss, score=blank_score, feed=Pages(D, 64, seed), log=500, threads=torch.get_num_threads(), **plan)]
        torch.save(dict(state=m.state_dict(), hist=hist), out_dir() / f'{name}.pt')
    elif what == 'export':
        q = torch.load(out_dir() / sys.argv[2]); m = Bert(V, **SIZE); m.load_state_dict(q['state']); before = blank_score(m, D, 2960)
        save(m.state_dict(), OUT / 'bert.json'); m = read_bert(); print(f'안 배운 이야기에서 15% 를 가린 손실 {before:.4f} → 8비트 {blank_score(m, D, 2960):.4f}')
        S = D.test[:int(os.environ.get('STORIES', len(D.test)))]; out = dict(params=sum(p.numel() for p in m.parameters()), stories=len(S), kinds=kinds(m, D, S), few=few(m, D), history=[[i, round(a, 4), round(b, 4)] for i, a, b in q['hist']])
        (OUT / 'measured.ts').write_text('/* tools/train/story_bert.py 가 잰 값. 배우지 않은 이야기에서 내보낸(8비트) 모델로 쟀다 */\nexport const MEASURED = {\n' + ',\n'.join(f'\t/** {NOTES[k]} */\n\t{k}: {json.dumps(v, ensure_ascii=False)}' for k, v in out.items()) + '\n} as const;\n')
        (ROOT / 'tests/bert.ref.json').write_text(json.dumps(reference(m, D), ensure_ascii=False, separators=(',', ':'))); print(json.dumps({k: v for k, v in out.items() if k != 'history'}, ensure_ascii=False, indent=1))
