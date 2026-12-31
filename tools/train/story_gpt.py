"""작은 이야기 세계의 GPT 와 초안 모델을 학습한다.

    python tools/train/story_gpt.py gpt 1                      # 본 모델 (층 3, 머리 4, d 80), 시드 1 → gpt-1.pt
    python tools/train/story_gpt.py draft 0                    # 추측 디코딩의 초안 모델 (층 1, 머리 2, d 32) → draft-0.pt
    python tools/train/story_gpt.py more gpt-1.pt              # 작은 학습률로 4,000걸음 더 배운다 → gpt-1-more.pt
    python tools/train/story_gpt.py export gpt-1-more.pt draft-0.pt
                                                               # 8비트로 줄여 gpt.json, draft.json 으로 내보내고, 줄이기 전과 뒤를 재어
                                                               # src/worlds/story/measured.ts 와 tests/story.ref.json 을 쓴다
    .pt 파일은 환경 변수 STORY_OUT 이 가리키는 폴더(없으면 지금 폴더)에 둔다.

    from story_gpt import read_gpt               # gpt.json 을 PyTorch 모델로 되읽기 (희소 오토인코더 학습 등에)
    m = read_gpt(); logits, resid = m(ids, resid=True)

가중치는 모두 [들어오는 수, 나가는 수] 모양이다: y = x · W + b.
"""
import base64, sys
from story_common import *

SIZE = {'gpt': dict(d=80, layers=3, heads=4), 'draft': dict(d=32, layers=1, heads=2)}


class Lin(nn.Module):
    """y = x · W + b"""
    def __init__(self, a, b, std=.02):
        super().__init__()
        self.w = nn.Parameter(torch.randn(a, b) * std); self.b = nn.Parameter(torch.zeros(b))
    def forward(self, x): return x @ self.w + self.b


class Block(nn.Module):
    def __init__(self, d, heads, layers):
        super().__init__()
        self.H = heads
        self.ln1 = nn.LayerNorm(d); self.qkv = Lin(d, 3 * d); self.out = Lin(d, d, .02 / (2 * layers) ** .5)
        self.ln2 = nn.LayerNorm(d); self.up = Lin(d, 4 * d); self.down = Lin(4 * d, d, .02 / (2 * layers) ** .5)

    def forward(self, x, keep=None, drop=()):
        B, T, d = x.shape
        q, k, v = (t.view(B, T, self.H, d // self.H).transpose(1, 2) for t in self.qkv(self.ln1(x)).split(d, -1))
        if keep is None and not drop: z = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        else:
            a = q @ k.transpose(-1, -2) / (d // self.H) ** .5
            a = a.masked_fill(torch.ones(T, T, dtype=torch.bool).triu(1), -torch.inf).softmax(-1)
            if keep is not None: keep.append(a)
            z = a @ v
            if drop: z = z * torch.tensor([h not in drop for h in range(self.H)]).view(1, -1, 1, 1)
        x = x + self.out(z.transpose(1, 2).reshape(B, T, d))
        return x + self.down(F.gelu(self.up(self.ln2(x)), approximate='tanh'))


class GPT(nn.Module):
    def __init__(self, V, d=80, layers=3, heads=4, ctx=CTX):
        super().__init__()
        self.wte = nn.Parameter(torch.randn(V, d) * .02); self.wpe = nn.Parameter(torch.randn(ctx, d) * .02)
        self.h = nn.ModuleList(Block(d, heads, layers) for _ in range(layers)); self.ln = nn.LayerNorm(d)
        self.config = dict(vocab=V, ctx=ctx, d=d, layers=layers, heads=heads)

    def forward(self, ids, resid=False, attn=None, drop=()):
        """drop 은 끌 머리 [(층, 머리), …]. attn 에 빈 목록을 주면 층마다 주목 표를 담는다"""
        x = self.wte[ids] + self.wpe[:ids.shape[1]]; keep = [x]
        for l, b in enumerate(self.h):
            x = b(x, attn, [h for q, h in drop if q == l]); keep.append(x)
        z = self.ln(x) @ self.wte.T
        return (z, keep) if resid else z


def read_gpt(name='gpt'):
    d = json.loads((WORLD / f'{name}.json').read_text())
    m = GPT(d['wte']['shape'][0], **SIZE[name], ctx=d['wpe']['shape'][0])
    m.load_state_dict({k: torch.from_numpy(v.copy()) for k, v in unpacked(d).items()})
    return m.eval()


# ───────────────────────── 재기 ─────────────────────────
PAIRS = [('은', '는'), ('이', '가'), ('을', '를'), ('과', '와'), ('으로', '로'), ('이었다', '였다'), ('께', '에게')]
ITEM = '모자 장갑 목도리 책 인형 공 연필 열쇠 지갑 우산 가방 구슬'.split()
NUMBER = '한 두 세 네 다섯 여섯'.split()


@torch.no_grad()
def report(m, D, n=3000):
    """안 배운 이야기에서 조각마다 확률을 구해 여러 가지를 잰다"""
    m.eval(); tok = D.tok; S = D.test[:n]; rows = D.ids(S); at = tok.id; out = {}
    P = torch.cat([m(padded(rows[i:i + 250])).softmax(-1) for i in range(0, len(rows), 250)])
    s = c = hit = 0
    for i, r in enumerate(rows):
        p = P[i, torch.arange(len(r) - 1), torch.tensor(r[1:])]; s -= p.log().sum().item(); c += len(r) - 1
        hit += (P[i, :len(r) - 1].argmax(-1) == torch.tensor(r[1:])).sum().item()
    out |= {'loss': s / c, 'perplexity': math.exp(s / c), 'top1': hit / c}
    twin = {}
    for a, b in PAIRS: twin[at[GLUE + a]] = at[GLUE + b]; twin[at[GLUE + b]] = at[GLUE + a]
    good = [0, 0.]
    for i, r in enumerate(rows):
        for t in range(1, len(r)):
            if r[t] in twin: good[0] += 1; good[1] += (P[i, t - 1, r[t]] / (P[i, t - 1, r[t]] + P[i, t - 1, twin[r[t]]])).item()
    out['particle'] = good[1] / good[0]
    items = torch.tensor([at[x] for x in ITEM]); hitI = [0, 0]
    nums = torch.tensor([at[x] for x in NUMBER]); hitN = [0, 0]
    polite = [(at['웃었다'], at['웃으셨다']), (at['말했다'], at['말씀하셨다']), (at['주었다'], at['주셨다'])]; pol = {a: b for a, b in polite} | {b: a for a, b in polite}; hitP = [0, 0.]
    for i, (q, r) in enumerate(zip(S, rows)):
        if q.topic == '잃어버린 물건':
            lost = [t for t, x in enumerate(r) if x in items]
            for t in lost[1:]:
                if r[t] == r[lost[0]] and '안경' not in q.text: hitI[0] += 1; hitI[1] += int(items[P[i, t - 1, items].argmax()] == r[t])
        if q.plot in ('몇 개 남았을까', '모두 몇 개'):
            t = [t for t, x in enumerate(r) if x in nums][-1]; hitN[0] += 1; hitN[1] += int(nums[P[i, t - 1, nums].argmax()] == r[t])
        for t in range(1, len(r)):
            if r[t] in pol: hitP[0] += 1; hitP[1] += (P[i, t - 1, r[t]] / (P[i, t - 1, r[t]] + P[i, t - 1, pol[r[t]]])).item()
    out |= {'item': hitI[1] / hitI[0], 'count': hitN[1] / hitN[0], 'polite': hitP[1] / hitP[0]}
    out['n'] = {'stories': len(S), 'tokens': c, 'particle': good[0], 'item': hitI[0], 'count': hitN[0], 'polite': hitP[0]}
    return out


@torch.no_grad()
def accept(big, small, rows):
    """추측 디코딩에서 초안 조각 하나가 받아들여질 확률의 평균: 두 확률 분포가 겹치는 넓이"""
    s = c = 0
    for i in range(0, len(rows), 250):
        x = padded(rows[i:i + 250]); live = F.pad(x[:, 1:], (0, 1), value=PAD) != PAD
        s += torch.minimum(big(x).softmax(-1), small(x).softmax(-1)).sum(-1)[live].sum().item(); c += live.sum().item()
    return s / c


def b64(a): return base64.b64encode(np.asarray(a, dtype='<f4').tobytes()).decode()


@torch.no_grad()
def reference(m, D):
    """TypeScript 셈과 견줄 기준값: 안 배운 이야기 6편, 모르는 낱말이 든 글, 64조각을 꽉 채운 글"""
    rows = [r[:-1] for r in D.ids([D.test[i] for i in (0, 11, 222, 333, 1444, 2555)])]
    rows += [[BOS, *D.tok.encode('펭귄이 숲에서 바나나를 먹었다. 펭귄이')], sum(D.ids(D.test[40:43]), [])[:CTX]]
    out = []
    for r in rows:
        at = []; z, h = m(torch.tensor([r]), resid=True, attn=at); T = len(r); lp = z[0].log_softmax(-1)
        out.append(dict(ids=r, text=D.tok.decode(r), at=[0, T // 2, T - 1], logits=b64(z[0, [0, T // 2, T - 1]]), loss=b64([-lp[t, r[t + 1]] for t in range(T - 1)]),
                        attn=b64(torch.stack(at)[:, 0, :, -1]), resid=b64(torch.stack(h)[:, 0, -1])))
    return out


NOTE = {'params': '가중치의 수', 'loss': '안 배운 이야기에서 조각 하나의 평균 손실(nat)', 'perplexity': 'exp(loss)', 'top1': '가장 높은 조각이 실제로 온 조각인 비율', 'particle': '은/는, 이/가, 을/를 … 가운데 받침에 맞는 쪽에 준 확률의 평균',
        'item': '잃어버린 물건이 다시 나올 자리에서, 물건 12가지 가운데 그 물건을 가장 높게 꼽은 비율', 'count': '몇 개 남았는지(모두 몇 개인지) 맞힌 비율', 'polite': '웃었다/웃으셨다처럼 짝이 있는 말에서 맞는 쪽에 준 확률의 평균', 'n': '잰 횟수',
        'learned': '배운 이야기 3,000편에서의 손실', 'before': '8비트로 줄이기 전에 같은 자료로 잰 값', 'accept': '추측 디코딩에서 초안 조각 하나가 받아들여질 확률 (두 확률 분포가 겹치는 넓이의 평균, 온도 1)', 'history': '학습 기록 [걸음, 그동안 배운 묶음의 평균 손실, 안 배운 이야기 500편의 손실]'}


def ts(x, tab=1):
    """measured.ts 에 쓸 글자로"""
    if not isinstance(x, dict): return json.dumps(x if not isinstance(x, float) else float(f'{x:.5g}'))
    pad = '\t' * tab
    if not any(k in NOTE for k in x) or tab > 2: return '{ ' + ', '.join(f'{k}: {ts(v, tab + 1)}' for k, v in x.items()) + ' }'
    return '{\n' + ',\n'.join((f'{pad}/** {NOTE[k]} */\n' if k in NOTE else '') + f'{pad}{k}: {ts(v, tab + 1)}' for k, v in x.items()) + '\n' + '\t' * (tab - 1) + '}'


def out_dir(): p = pathlib.Path(os.environ.get('STORY_OUT', '.')); p.mkdir(parents=True, exist_ok=True); return p


if __name__ == '__main__':
    what = sys.argv[1]; D = load(60000); torch.set_num_threads(int(os.environ.get('STORY_THREADS', 2)))
    if what in SIZE:
        seed = int(sys.argv[2]); torch.manual_seed(seed); m = GPT(len(D.tok.pieces), **SIZE[what])
        print(what, m.config, f'{sum(p.numel() for p in m.parameters()):,}개', flush=True)
        hist = fit(m, D, steps=8000, seed=seed, log=200, threads=torch.get_num_threads())
        torch.save(dict(state=m.state_dict(), hist=hist), out_dir() / f'{what}-{seed}.pt')
        print(json.dumps(report(m, D), indent=1))
        for q in range(6): print('·', sample(m, D.tok, seed=q))
    elif what == 'more':          # 배운 것에서 이어 작은 학습률로 더 배운다
        f = pathlib.Path(sys.argv[2]); q = torch.load(out_dir() / f); m = GPT(len(D.tok.pieces), **SIZE[f.name.split('-')[0]]); m.load_state_dict(q['state']); done = q['hist'][-1][0]
        hist = q['hist'] + [(done + i, a, b) for i, a, b in fit(m, D, steps=4000, lr=1.5e-3, seed=done, log=200, threads=torch.get_num_threads())]
        torch.save(dict(state=m.state_dict(), hist=hist), out_dir() / f'{f.stem}-more.pt')
        print(json.dumps(report(m, D), indent=1))
        for q in range(6): print('·', sample(m, D.tok, seed=q))
    else:
        out, models = {}, {}
        for name, f in zip(('gpt', 'draft'), sys.argv[2:]):
            q = torch.load(out_dir() / f); m = GPT(len(D.tok.pieces), **SIZE[name]); m.load_state_dict(q['state']); before = report(m, D)
            save(m.state_dict(), WORLD / f'{name}.json'); m = models[name] = read_gpt(name)
            out[name] = dict(params=sum(p.numel() for p in m.parameters()), **report(m, D), learned=evaluate(m, D.ids(D.train[:3000])), before={k: v for k, v in before.items() if k != 'n'}, history=[[i, round(a, 4), round(b, 4)] for i, a, b in q['hist']])
        out['accept'] = accept(models['gpt'], models['draft'], D.ids(D.test)); print(ts(out))
        (WORLD / 'measured.ts').write_text('/* tools/train/story_gpt.py 가 잰 값. 배우지 않은 이야기 3,000편에서 내보낸(8비트) 모델로 쟀다 */\nexport const MEASURED = ' + ts(out) + ' as const;\n')
        (ROOT / 'tests/story.ref.json').write_text(json.dumps({k: reference(m, D) for k, m in models.items()}, ensure_ascii=False, separators=(',', ':')))
