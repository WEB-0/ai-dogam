"""작은 이야기 세계의 T5 를 학습한다. 글을 읽는 쪽(인코더)과 쓰는 쪽(디코더)이 따로 있고, 할 일은 글 앞에 붙인 지시문으로 알려 준다.

    python tools/train/story_t5.py blank 0             # 시드 0 으로 빈칸 채우기만 먼저 배운다 → t5-0-blank.pt
    python tools/train/story_t5.py tasks t5-0-blank.pt # 이어서 여섯 가지 일을 섞어 배운다 → t5-0.pt
    python tools/train/story_t5.py export t5-0.pt      # 8비트로 줄여 src/sims/t5/model.json 으로 내보내고, 안 배운 이야기에서 재어
                                                       # src/sims/t5/measured.ts 와 tests/t5.ref.json 을 쓴다
    python tools/train/story_t5.py scratch 0           # 견주어 볼 모델: 빈칸 채우기를 먼저 배우지 않고 바로 여섯 가지 일을 1,500걸음 배운다 → t5-0-scratch.pt
                                                       # (씨앗 0, 1, 2 로 배운 셋이 ‘한 줄 영어로’에 저마다 다른 답을 쓴다. 쪽의 ‘한계’에 적었다)
    .pt 파일은 환경 변수 STORY_OUT 이 가리키는 폴더에 둔다. 글과 답은 t5_corpus.py 가 만든다.

진짜 T5 와 같은 것: 모든 일을 ‘지시문 + 글 → 글’ 하나로 바꾸고 손실도 하나만 쓴다. 미리 배울 때는 이어진 구간을 여러 군데 가리고, 가린 자리마다
다른 표시(①, ②, …)를 넣고, 표시와 함께 그 구간을 쓰게 한다. 임베딩 표 하나를 읽는 쪽, 쓰는 쪽, 점수 내는 데에 함께 쓴다.
다른 것: 읽는 층 2, 쓰는 층 1, 머리 4, d 60. 자리는 상대 위치가 아니라 자리마다 배우는 숫자로 안다. 빈칸 채우기에도 지시문을 붙인다.
"""
import re
from story_common import *
from story_bert import Bert
from story_gpt import Lin, b64, out_dir
from export_weights import pack, unpacked
from t5_corpus import COLORS, PLOTS, SCREEN, TASTE, THING, TOPICS, WILD, make, screen, show
from story_corpus import pieces

HOME = ROOT / 'src/sims/t5'
SIZE = dict(d=60, layers=2, heads=4, wide=2)
READ, WRITE = 48, 40                                    # 읽는 쪽과 쓰는 쪽이 한 번에 보는 조각 수
HOLES = ['①', '②', '③', '④']
MARKS = ['<빈칸>', '<모름>', '<시작>', '<끝>', *HOLES]      # 앞의 네 번호는 이야기 세계와 같다
ASK = {'영어로': '영어+로+:', '한 줄로': '한 줄+로+:', '무슨 이야기': '무슨 이야기+:', '누구 이야기': '누구 이야기+:', '높임말로': '높임말+로+:', '빈칸 채우기': '빈칸 채우기+:'}
LONG, SHORT = {'영어로': .68, '높임말로': .32}, {'한 줄로': .42, '무슨 이야기': .1, '누구 이야기': .14, '빈칸 채우기': .34}
tag = lambda p, g: GLUE + p if g else p


class World:
    """이야기, 답, 조각 목록"""
    def __init__(self, n=40000, seed=1):
        self.tales = make(n, seed); self.screen = [(a, v, t) for a, v, t in screen()]; count = {}
        for t in [*self.tales, *(t for *_, t in self.screen)]:
            for ps in (t.text, *t.out.values()):
                for p, g in ps: k = tag(p, g); count[k] = count.get(k, 0) + 1
        for q in ASK.values():
            for p, g in pieces(q): count.setdefault(tag(p, g), 0)
        ko = lambda p: 0 if re.search('[가-힣]', p) else 1 if re.search('[a-zA-Z]', p) else -1
        self.name(MARKS + sorted(count, key=lambda p: (ko(p), -count[p], p)))
        self.train, self.test = [t for t in self.tales if not t.held], [t for t in self.tales if t.held]
    def name(self, ps):
        """조각에 번호를 붙인다. 이미 배운 모델을 쓸 때는 그 모델의 목록을 준다"""
        self.pieces = ps; self.id = {p: i for i, p in enumerate(ps)}; self.ask = {k: self.ids(pieces(q)) for k, q in ASK.items()}
    def ids(self, ps): return [self.id[tag(p, g)] for p, g in ps]
    def words(self, ids): return [(self.pieces[i].removeprefix(GLUE), self.pieces[i].startswith(GLUE)) for i in ids if i not in (PAD, BOS, EOS)]
    def say(self, ids): return show(self.words(ids))


def holes(x, r, rate=.2):
    """이어진 구간 몇 군데를 표시로 바꾼다. (가린 글, 표시와 가린 말). 구간은 1~4조각, 서로 붙지 않는다"""
    n = len(x); want = max(1, min(len(HOLES), round(r.uniform(.5, 1.5) * rate * n / 1.9))); hide = np.zeros(n, bool); src, out, k = [], [], 0
    for _ in range(want):
        w = int(r.choice([1, 2, 3, 4], p=[.45, .3, .15, .1])); a = int(r.integers(0, n - w + 1))
        if not hide[max(0, a - 1):a + w + 1].any(): hide[a:a + w] = True
    for i in range(n):
        if hide[i]:
            if i == 0 or not hide[i - 1]: src.append(MARKS.index(HOLES[k])); out.append(MARKS.index(HOLES[k])); k += 1
            out.append(x[i])
        else: src.append(x[i])
    return src, out


class Writer(nn.Module):
    """쓰는 층: 앞에 쓴 것 보기 → 읽는 쪽이 남긴 숫자 보기 → 자리마다 하는 계산"""
    def __init__(self, d, heads, layers, wide):
        super().__init__()
        self.H = heads; s = .02 / (2 * layers) ** .5
        self.ln1 = nn.LayerNorm(d); self.qkv = Lin(d, 3 * d); self.out = Lin(d, d, s)
        self.lnx = nn.LayerNorm(d); self.xq = Lin(d, d); self.xkv = Lin(d, 2 * d); self.xout = Lin(d, d, s)
        self.ln2 = nn.LayerNorm(d); self.up = Lin(d, wide * d); self.down = Lin(wide * d, d, s)
    def heads(self, t): return t.view(*t.shape[:2], self.H, -1).transpose(1, 2)
    def forward(self, x, z, see, keep=None):
        B, T, d = x.shape
        q, k, v = map(self.heads, self.qkv(self.ln1(x)).split(d, -1)); x = x + self.out(F.scaled_dot_product_attention(q, k, v, is_causal=True).transpose(1, 2).reshape(B, T, d))
        q = self.heads(self.xq(self.lnx(x))); k, v = map(self.heads, self.xkv(z).split(d, -1))
        if keep is None: a = F.scaled_dot_product_attention(q, k, v, attn_mask=see)
        else: w = (q @ k.transpose(-1, -2) / (d // self.H) ** .5).masked_fill(~see, -torch.inf).softmax(-1); keep.append(w); a = w @ v
        x = x + self.xout(a.transpose(1, 2).reshape(B, T, d))
        return x + self.down(F.gelu(self.up(self.ln2(x)), approximate='tanh'))


class T5(nn.Module):
    def __init__(self, V, d=60, layers=2, heads=4, wide=2):
        super().__init__()
        self.enc = Bert(V, d, layers, heads, wide, READ); self.wpw = nn.Parameter(torch.zeros(WRITE, d)); self.w = Writer(d, heads, layers + 1, wide); self.lnw = nn.LayerNorm(d)
        with torch.no_grad():
            # 폭이 좁은 신경망이라 가중치를 크게 시작하고, 읽는 쪽과 쓰는 쪽의 자리 숫자를 같은 물결 무늬로 시작한다. 그래야 옮겨 쓸 자리를 금방 찾는다
            t, k = torch.arange(max(READ, WRITE))[:, None], torch.exp(torch.arange(0, d, 2) * (-math.log(200.) / d)); wave = torch.stack([(t * k).sin(), (t * k).cos()], -1).flatten(1) * .1
            self.enc.wpe.copy_(wave[:READ]); self.wpw.copy_(wave[:WRITE]); self.enc.wte.mul_(5)
            for n, p in self.named_parameters():
                if n.endswith('.w'): p.normal_(0, p.shape[0] ** -.5 * (.3 if n.endswith(('out.w', 'down.w')) else 1))
    def read(self, x): return self.enc.vectors(x), (x != PAD)[:, None, None, :]
    def write(self, z, see, y, keep=None): return self.lnw(self.w(self.enc.wte[y] + self.wpw[:y.shape[1]], z, see, keep)) @ self.enc.wte.T
    def forward(self, x, y): return self.write(*self.read(x), y)
    @torch.no_grad()
    def reply(self, x, most=WRITE):
        """가장 높은 조각만 골라 쓴다. 줄마다 <끝> 앞까지의 조각 번호"""
        z, see = self.read(x); y = torch.full((len(x), 1), BOS); done = torch.zeros(len(x), dtype=torch.bool)
        while y.shape[1] < most and not done.all(): k = self.write(z, see, y)[:, -1].argmax(-1); k[done] = PAD; done |= k == EOS; y = torch.cat([y, k[:, None]], 1)
        return [[k for k in r[1:] if k not in (PAD, EOS)] for r in y.tolist()]


class Feed:
    """묶음 하나: 긴 글을 쓰는 일과 짧은 글을 쓰는 일을 두 무리로 나누어 <빈칸> 을 덜 채운다. 갈래를 고르게 뽑는다"""
    def __init__(self, w, seed, sizes=(14, 26), only=None):
        self.w, self.r, self.sizes, self.only = w, np.random.default_rng(seed), sizes, only
        self.by = [[(w.ids(t.text), {k: w.ids(o) for k, o in t.out.items()}) for t in w.train if t.topic == q] for q in TOPICS]
    def pair(self, task):
        a = self.by[int(self.r.integers(len(self.by)))]; x, out = a[int(self.r.integers(len(a)))]
        if task == '빈칸 채우기': x, y = holes(x, self.r)
        else: y = out[task]
        return [*self.w.ask[task], *x, EOS], [BOS, *y, EOS]
    def group(self, n, mix):
        rows = [self.pair(t) for t in self.r.choice(list(mix), n, p=list(mix.values()))]; x, y = zip(*rows)
        return padded(x, max(map(len, x))), padded(y, max(map(len, y)))
    def __call__(self): return [self.group(sum(self.sizes), {'빈칸 채우기': 1.})] if self.only else [self.group(self.sizes[0], LONG), self.group(self.sizes[1], SHORT)]


def loss_of(m, batch):
    s = n = 0
    for x, y in batch: s = s + F.cross_entropy(m(x, y[:, :-1]).flatten(0, 1), y[:, 1:].flatten(), ignore_index=PAD, reduction='sum'); n += int((y[:, 1:] != PAD).sum())
    return s / n


def answers(m, w, tales, ask, batch=100):
    """지시문 ask(조각 번호들)를 붙여 쓰게 한 것"""
    out = []
    for i in range(0, len(tales), batch): x = [[*ask, *w.ids(t.text), EOS] for t in tales[i:i + batch]]; out += m.reply(padded(x, max(map(len, x))))
    return out


def fair(w, n, seed=0):
    """안 배운 이야기를 갈래마다 고르게 n편"""
    r = np.random.default_rng(seed); by = [[t for t in w.test if t.topic == q] for q in TOPICS]
    return [a[i] for a in by for i in r.permutation(len(a))[:n // len(by)]]


def exact(m, w, tales):
    was = m.training; m.eval(); out = {k: float(np.mean([a == w.ids(t.out[k]) for a, t in zip(answers(m, w, tales, w.ask[k]), tales)])) for k in ASK if k != '빈칸 채우기'}
    out['빈칸 채우기'] = float(np.mean(sum(filled(m, w, tales, 5)[0], []))); m.train(was)
    return out


@torch.no_grad()
def filled(m, w, tales, seed):
    """빈칸마다 [가린 말과 똑같이 썼는가]. 둘째 값은 보기 몇 개"""
    r = np.random.default_rng(seed); q = [holes(w.ids(t.text), r) for t in tales]; x = [[*w.ask['빈칸 채우기'], *a, EOS] for a, _ in q]; hit, eg = [], []
    def split(y):
        out = {}; k = None
        for i in y:
            if i in range(4, 8): k = i; out[k] = []
            elif k: out[k].append(i)
        return out
    for i in range(0, len(x), 100):
        for a, (s, y) in zip(m.reply(padded(x[i:i + 100], max(map(len, x[i:i + 100])))), q[i:i + 100]): A, Y = split(a), split(y); hit.append([A.get(k) == v for k, v in Y.items()]); eg.append((w.say(s), w.say(y), w.say(a)))
    return hit, eg


def learn(m, feed, steps, lr, w, hist, name, log=500, warm=150):
    big, small = [p for p in m.parameters() if p.dim() > 1], [p for p in m.parameters() if p.dim() <= 1]; opt = torch.optim.AdamW([{'params': big, 'weight_decay': .01}, {'params': small, 'weight_decay': 0}], lr=lr, betas=(.9, .98)); t0, acc, T = time.time(), [], fair(w, 100)
    for i in range(1, steps + 1):
        for g in opt.param_groups: g['lr'] = lr * min(i / warm, .5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
        L = loss_of(m, feed()); opt.zero_grad(set_to_none=True); L.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); acc.append(L.item())
        if i % log == 0 or i == steps:
            e = exact(m, w, T) if name != '빈칸' or i == steps else {}; hist.append((name, i, float(np.mean(acc)), e)); acc = []; print(f'{name} {i:5d}  손실 {hist[-1][2]:.4f}  ' + ' '.join(f'{k} {v:.2f}' for k, v in e.items()) + f'  {time.time() - t0:.0f}초', flush=True)


# ───────────────────────── 내보내고 재기 ─────────────────────────
KEY = {'잃어버린 모자': 'lost', '비 오는 날': 'rain', '달리기': 'race'}
NEW = ['거꾸로', '한 줄 영어로', '영어로 한 줄로', '누구 이야기 영어로', '']      # 배운 적 없는 지시문. 빈 것은 지시문 없이 글만
TASKS = [k for k in ASK if k != '빈칸 채우기']
WORDS_COPIED = {*NAMES, *THING, *COLORS, *WILD, *TASTE}         # 옮겨 쓸 말: 이름, 물건, 색, 동물, 음식


def cut_ask(w, text):
    """적은 지시문 → 조각 번호. 모르는 어절은 <모름> 이 되지만 뒤에 붙은 아는 조사는 살린다 (algo.ts 의 cut 과 같다)"""
    def split(t, glue):
        if not t: return []
        for n in range(len(t), 0, -1):
            k = w.id.get((GLUE if glue else '') + t[:n]); r = split(t[n:], True) if k is not None and k > EOS else None
            if r is not None: return [k, *r]
    out = []
    for t in text.split():
        got = split(t, False)
        for i in range(1, len(t)):
            if got is None and (r := split(t[i:], True)) is not None: got = [UNK, *r]
        out += got or [UNK]
    return [*out, w.id[GLUE + ':']] if text else []


def small(m):
    """8비트로 줄였다 되돌린 모델과 내보낼 꾸러미"""
    q = m.state_dict(); read, write = pack({k[4:]: v for k, v in q.items() if k.startswith('enc.')}), pack({(k[2:] if k.startswith('w.') else k): v for k, v in q.items() if not k.startswith('enc.')})
    back = {'enc.' + k: v for k, v in unpacked(read).items()} | {(k if k.startswith(('wpw', 'lnw')) else 'w.' + k): v for k, v in unpacked(write).items()}
    m.load_state_dict({k: torch.tensor(v).view(q[k].shape) for k, v in back.items()}); m.eval()
    return dict(read=read, write=write)


def table(m, w, tales):
    """지시문마다, 쓴 글이 어느 일의 바른 답과 똑같은가 [지시문][일] 의 비율"""
    out = {}
    for a in [*TASKS, *NEW]: got = answers(m, w, tales, w.ask[a] if a in w.ask else cut_ask(w, a)); out[a] = [round(float(np.mean([g == w.ids(t.out[k]) for g, t in zip(got, tales)])), 4) for k in TASKS]
    return out


@torch.no_grad()
def heads(m, w, tales):
    """쓰는 쪽의 머리마다: 높임말로 옮겨 쓸 때 바로 그 조각을 가장 많이 본 비율(copy), 지시문을 본 몫(ask), 글 끝의 표시를 본 몫(end)"""
    A = w.ask['높임말로']; n = len(A); hit, ask, end, k = np.zeros(4), np.zeros(4), np.zeros(4), 0
    for t in tales:
        x = w.ids(t.text); y = w.ids(t.out['높임말로']); keep = []; m.write(*m.read(torch.tensor([[*A, *x, EOS]])), torch.tensor([[BOS, *y[:-1]]]), keep); a = keep[0][0].numpy()      # [머리, 쓴 조각, 읽은 조각]
        at = [i for i, p in enumerate(t.text) if p[0] in WORDS_COPIED]; hit += (a[:, at].argmax(-1) == n + np.array(at)).sum(-1); k += len(at); ask += a[:, :, :n].sum(-1).mean(-1); end += a[:, :, -1].mean(-1)
    return dict(copy=[round(float(v), 4) for v in hit / k], ask=[round(float(v), 4) for v in ask / len(tales)], end=[round(float(v), 4) for v in end / len(tales)])


@torch.no_grad()
def reference(m, w):
    """화면에 나오는 모든 글의 답, 그리고 계산을 견줄 숫자"""
    say = []; deep = []
    for title, v, t in w.screen:
        if v.get('데', '침대 밑') != '침대 밑': continue
        slots = {k: a.index(v[k]) for k, a in SCREEN[title][6].items() if k != '데'}
        got = {k: answers(m, w, [t], w.ask[k])[0] for k in TASKS}; say.append(dict(key=KEY[title], pick=slots, text=w.ids(t.text), out=got, ok={k: got[k] == w.ids(t.out[k]) for k in TASKS}))
    for t, k in ((w.test[3], '영어로'), (w.test[500], '한 줄로'), (w.test[1500], '높임말로'), (w.test[2500], '거꾸로')):
        x = [*(w.ask.get(k) or cut_ask(w, k)), *w.ids(t.text), EOS]; y = [BOS, *m.reply(torch.tensor([x]))[0]]; z, see = m.read(torch.tensor([x])); keep = []; q = m.write(z, see, torch.tensor([y]), keep)[0].softmax(-1); L = keep[0][0]
        deep.append(dict(ids=x, out=y, z=b64(z[0]), at=[0, len(y) // 2, len(y) - 1], p=b64(q[[0, len(y) // 2, len(y) - 1]]), look=b64(L[:, [0, len(y) // 2, len(y) - 1]])))
    return dict(say=say, deep=deep)


def export(m, w):
    T = fair(w, 300, 3); before = exact(m, w, T); f = small(m); after = exact(m, w, T); print('줄이기 전', before, '\n8비트    ', after)
    HOME.mkdir(exist_ok=True); (HOME / 'model.json').write_text(json.dumps(dict(pieces=w.pieces, **f), ensure_ascii=False, separators=(',', ':'))); print('model.json', round((HOME / 'model.json').stat().st_size / 1024), 'KB')
    tab = table(m, w, T); hit, _ = filled(m, w, T, 5)
    R = reference(m, w); (ROOT / 'tests/t5.ref.json').write_text(json.dumps(R, ensure_ascii=False, separators=(',', ':')))
    H = heads(m, w, T); print('머리', H)
    out = dict(params=sum(p.numel() for p in m.parameters()), pieces=len(w.pieces), plots=len(PLOTS), taught=len(w.train), stories=len(T), tasks=TASKS, table=tab, blanks=round(float(np.mean(sum(hit, []))), 4), head=int(np.argmax(H['copy'])), heads=H)
    NOTE = dict(params='가중치 수', pieces='조각의 종류', plots='이야기 틀의 수', taught='배운 이야기 수', stories='아래 값을 잰, 배우지 않은 이야기 수(갈래마다 같은 수)', tasks='table 의 가로 차례', table='지시문마다 쓴 글이 어느 일의 바른 답과 한 조각도 다르지 않은가의 비율. 빈 지시문은 글만 넣은 것', blanks='빈칸 채우기에서 가린 구간을 원래 말 그대로 쓴 비율', head='그림에 그리는 머리. 옮겨 쓸 말을 가장 잘 찾아보는 것', heads='쓰는 쪽의 머리마다: 이름, 물건, 색, 동물, 음식을 옮겨 쓸 때 바로 그 말을 가장 많이 본 비율(copy), 지시문을 본 몫(ask), 글 끝의 표시를 본 몫(end). 높임말로 바꿀 때 쟀다')
    (HOME / 'measured.ts').write_text('/* tools/train/story_t5.py 가 잰 값. 배우지 않은 이야기에서 내보낸(8비트) 모델로 쟀다 */\nexport const MEASURED = {\n' + ',\n'.join(f'\t/** {NOTE[k]} */\n\t{k}: {json.dumps(v, ensure_ascii=False)}' for k, v in out.items()) + '\n} as const;\n')
    for a, r in tab.items(): print(f'{a or "(없음)":12s}', r)
    print('빈칸', out['blanks'], '화면 글에서 틀린 것', [(r['key'], r['pick'], k) for r in R['say'] for k in TASKS if not r['ok'][k]][:12], sum(not v for r in R['say'] for v in r['ok'].values()), '/', len(R['say']) * 5)


if __name__ == '__main__':
    what = sys.argv[1]; torch.set_num_threads(1); w = World(); V = len(w.pieces); m = T5(V, **SIZE); E = lambda k, d: type(d)(os.environ.get(k, d))
    print(f'조각 {V}개, 가중치 {sum(p.numel() for p in m.parameters()):,}개, 배우는 이야기 {len(w.train):,}편, 빼 둔 이야기 {len(w.test):,}편', flush=True)
    if what in ('blank', 'tasks', 'scratch'):
        if what == 'scratch': seed = int(sys.argv[2]); torch.manual_seed(seed); m = T5(V, **SIZE); hist, name = [], f't5-{seed}-scratch'; learn(m, Feed(w, 100), E('STEPS', 1500), E('LR', 3e-3), w, hist, '여섯 일')
        elif what == 'blank': seed = int(sys.argv[2]); torch.manual_seed(seed); m = T5(V, **SIZE); hist, name = [], f't5-{seed}-blank'; learn(m, Feed(w, seed, only=True), E('STEPS', 3000), 4e-3, w, hist, '빈칸')
        else: q = torch.load(out_dir() / sys.argv[2]); w.name(q['pieces']); m.load_state_dict(q['state']); hist = q['hist']; name = pathlib.Path(sys.argv[2]).stem.replace('-blank', ''); learn(m, Feed(w, 100 + len(hist)), E('STEPS', 7000), E('LR', 3e-3), w, hist, '여섯 일')
        torch.save(dict(state=m.state_dict(), hist=hist, pieces=w.pieces), out_dir() / f'{name}.pt')
    else: q = torch.load(out_dir() / sys.argv[2]); w.name(q['pieces']); m.load_state_dict(q['state']); m.eval(); export(m, w)
