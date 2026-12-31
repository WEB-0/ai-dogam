"""안내문을 읽고 답하고, 도구를 부르는 글도 쓰는 작은 언어모델을 가르친다. RAG 와 에이전트 쪽이 같은 모델을 쓴다.

    python tools/train/lookup.py train 0 3000    # 시드 0 으로 3,000걸음. 100걸음마다 저장하고, 다시 부르면 이어서 배운다
    python tools/train/lookup.py export 0        # 8비트로 줄여 src/worlds/lookup/lm.json 으로 내보내고, 견줄 기준값을 tests/lookup.ref.json 에 쓴다
    .pt 파일은 환경 변수 LOOKUP_OUT 이 가리키는 폴더(없으면 지금 폴더)에 둔다.

층 3, 머리 4, d 64 인 디코더. 머리 절반은 자리를 회전(RoPE)으로 알려 주고 먼 곳의 점수를 깎아(ALiBi) 가까운 곳을 보게 한다. 층 정규화를 먼저 하며, 출력층은 임베딩을 함께 쓴다.
마지막 층의 첫째 머리는 ‘베껴 쓰는 머리’다. 답에 값을 쓸 때 안내문이나 도구가 돌려준 글의 어느 조각을 보아야 하는지 배울 때 함께 알려 준다.
가중치는 모두 [들어오는 수, 나가는 수] 모양이다: y = x · W + b.
"""
import json, math, os, pathlib, random, sys, time
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from export_weights import save, unpacked
import lookup_world as W

SIZE = dict(zip(('d', 'layers', 'heads', 'ff'), map(int, os.environ.get('LOOKUP_SIZE', '64,3,4,192').split(','))))
BASE = 1000.                                  # RoPE 의 느린 회전이 어디까지 가는지
LEAN = (0., 0., .1, .6)                       # 머리마다, 한 조각 멀어질 때 깎는 점수(ALiBi). 앞쪽 절반은 멀든 가깝든 뜻만 보고, 뒤쪽 절반은 가까운 곳을 먼저 본다
FAR = 2                                       # 뜻만 보는 머리의 수. 이 머리들은 회전도 하지 않는다
OUT = pathlib.Path(os.environ.get('LOOKUP_OUT', '.'))


class Lin(nn.Module):
    def __init__(self, a, b, std=None):
        super().__init__(); self.w = nn.Parameter(torch.randn(a, b) * (std or a ** -.5)); self.b = nn.Parameter(torch.zeros(b))
    def forward(self, x): return x @ self.w + self.b


def turn(x, c, s): a, b = x.chunk(2, -1); return torch.cat((a * c - b * s, a * s + b * c), -1)


class Block(nn.Module):
    def __init__(self, d, heads, ff, layers):
        super().__init__(); self.H = heads; small = .5 * (d * layers) ** -.5
        self.ln1 = nn.LayerNorm(d); self.q = Lin(d, d); self.k = Lin(d, d); self.v = Lin(d, d); self.o = Lin(d, d, small)
        self.ln2 = nn.LayerNorm(d); self.up = Lin(d, ff); self.down = Lin(ff, d, small)

    def forward(self, x, c, s, far, keep=None, point=None):
        B, T, d = x.shape; z = self.ln1(x); q, k, v = (f(z).view(B, T, self.H, d // self.H).transpose(1, 2) for f in (self.q, self.k, self.v))
        q, k = (torch.cat((a[:, :FAR], turn(a[:, FAR:], c, s)), 1) for a in (q, k))
        if point is not None: b, t, to = point; self.miss = -((k[b, 0] @ q[b, 0, t][..., None])[..., 0] / (d // self.H) ** .5 + far[0, t]).log_softmax(-1).gather(1, to[:, None]).mean()
        if keep is None: y = F.scaled_dot_product_attention(q, k, v, attn_mask=far)
        else:
            a = (q @ k.transpose(-1, -2) / (d // self.H) ** .5 + far).softmax(-1); keep.append(a); y = a @ v
        x = x + self.o(y.transpose(1, 2).reshape(B, T, d))
        return x + self.down(F.relu(self.up(self.ln2(x))))


class LM(nn.Module):
    def __init__(self, V=len(W.VOCAB), d=48, layers=3, heads=4, ff=144):
        super().__init__(); self.wte = nn.Parameter(torch.randn(V, d) * .1); self.h = nn.ModuleList(Block(d, heads, ff, layers) for _ in range(layers)); self.ln = nn.LayerNorm(d)
        n = d // heads // 2; self.speed = BASE ** (-torch.arange(n) / n)

    def forward(self, ids, at=None, keep=None, point=None):
        """at 은 점수를 구할 자리(납작하게 편 번호). 배울 때 필요한 자리만 셈해 시간을 아낀다. point 는 베껴 쓰는 머리가 볼 자리 (글, 자리, 볼 자리)"""
        p = torch.arange(ids.shape[1])[:, None] * self.speed; c, s = p.cos(), p.sin(); x = self.wte[ids]
        T = ids.shape[1]; t = torch.arange(T); far = (t - t[:, None]).float() * torch.tensor(LEAN)[:, None, None]; far = far.masked_fill(torch.ones(T, T, dtype=torch.bool).triu(1), -torch.inf)
        for b in self.h: x = b(x, c, s, far, keep, point if b is self.h[-1] else None)
        x = self.ln(x)
        return (x if at is None else x.reshape(-1, x.shape[-1])[at]) @ self.wte.T


class Muon:
    """행렬은 기울기를 직교 행렬로 고쳐서, 나머지는 Adam 으로 고친다"""
    def __init__(self, m, lr=.02, lr1=.004):
        self.m = [p for n, p in m.named_parameters() if p.ndim == 2 and n != 'wte']; rest = [p for n, p in m.named_parameters() if p.ndim < 2 or n == 'wte']
        self.v = [torch.zeros_like(p) for p in self.m]; self.lr = lr; self.lr1 = lr1; self.adam = torch.optim.Adam(rest, lr1, betas=(.9, .99))

    @torch.no_grad()
    def step(self, k):
        for p, v in zip(self.m, self.v):
            v.mul_(.9).add_(p.grad); g = p.grad + .9 * v; tall = g.shape[0] > g.shape[1]; g = g.T if tall else g; g = g / (g.norm() + 1e-9)
            for _ in range(5): a = g @ g.T; g = 3.4445 * g + (-4.775 * a + 2.0315 * a @ a) @ g
            p.mul_(1 - self.lr * k * .01).sub_((g.T if tall else g) * self.lr * k * max(1, p.shape[0] / p.shape[1]) ** .5); p.grad = None
        for q in self.adam.param_groups: q['lr'] = self.lr1 * k
        self.adam.step(); self.adam.zero_grad()
    def state(self): return dict(v=self.v, adam=self.adam.state_dict())
    def load(self, s): self.v = s['v']; self.adam.load_state_dict(s['adam'])


def pad(rows):
    n = max(len(r.ids) for r in rows); x = np.zeros((len(rows), n), np.int64); w = np.zeros((len(rows), n), np.float32)
    for i, r in enumerate(rows): x[i, :len(r.ids)] = r.ids; w[i, :len(r.ids)] = r.w
    return torch.from_numpy(x), torch.from_numpy(w)


def pointers(rows): p = [(i, t - 1, j) for i, r in enumerate(rows) for t, j in enumerate(r.src) if j >= 0]; return torch.tensor(p).T if p else None


def batches(seed, size, blur=.03):
    """길이가 비슷한 글끼리 묶는다. 물음의 조각을 가끔 <모름> 으로 가려, 처음 보는 낱말이 섞여도 버티게 한다"""
    r = random.Random(seed)
    while True:
        rows = sorted((W.sample(r) for _ in range(size * 12)), key=lambda q: len(q.ids)); packs = [rows[i:i + size] for i in range(0, len(rows), size)]; r.shuffle(packs)
        for p in packs:
            x, w = pad(p); hide = (torch.rand(x.shape, generator=GEN) < blur) & (w == 0) & (x >= len(W.SPECIAL)) & ~SAFE[x]
            yield x.masked_fill(hide, W.UNK), x, w, pointers(p)


GEN = torch.Generator(); SAFE = torch.zeros(len(W.VOCAB), dtype=torch.bool); SAFE[list(W.KEY)] = True; SAFE[[i for i, p in enumerate(W.VOCAB) if p.startswith(W.GLUE)]] = True


def full(r):
    """도구 셋을 모두 쓸 수 있는 풀이 기록"""
    while True:
        q = W.agent(r)
        if q.ids[2:5] == [W.ID[t] for t in W.TOOLS]: return q


def keep_docs(r):
    while True:
        q = W.rag(r)
        if W.ID['<안내문>'] in q.ids: return q


@torch.no_grad()
def check(m, n=300, seed=777):
    """배우지 않은 글에서 답을 가르는 조각을 모두 맞힌 몫. read 는 안내문을 보고 답한 물음마다, agent 는 풀이 기록 한 편마다 센다"""
    out = {}
    for name, make in dict(read=keep_docs, agent=full).items():
        r = random.Random(seed); rows = [make(r) for _ in range(n)]; good = tot = 0
        for i in range(0, n, 100):
            x, w = pad(rows[i:i + 100]); y = m(x[:, :-1]).argmax(-1); need = w[:, 1:] > 1; bad = (y != x[:, 1:]) & need
            if name == 'agent': good += (~bad).all(1).sum().item(); tot += len(x); continue
            part = (x[:, 1:] == W.ID['<답>']).cumsum(1)          # 몇 번째 답에 든 조각인가
            for k in range(1, int(part.max()) + 1): on = (part == k) & need; has = on.any(1); good += (has & ~(bad & on).any(1)).sum().item(); tot += has.sum().item()
        out[name] = round(good / tot, 3)
    return out


def train(seed, steps, size=32, every=100, limit=560):
    torch.manual_seed(seed); torch.set_num_threads(1); m = LM(**SIZE); opt = Muon(m); f = OUT / f'lookup-{seed}.pt'; at = 0; hist = []
    if f.exists(): q = torch.load(f); m.load_state_dict(q['state']); opt.load(q['opt']); at = q['at']; hist = q['hist']; steps = q['steps']
    print(f'{sum(p.numel() for p in m.parameters()):,}개, {at}걸음부터 {steps}걸음까지', flush=True)
    data = batches(seed * 1000 + at, size); t0 = time.process_time(); run = aim = 0.
    while at < steps:
        x, y, w, to = next(data); k = min(1, (at + 1) / 60) * (1 - at / steps); t = w[:, 1:].reshape(-1); pick = t.nonzero()[:, 0]
        z = m(x[:, :-1], pick, point=to); L = (F.cross_entropy(z, y[:, 1:].reshape(-1)[pick], reduction='none') * t[pick]).sum() / t.sum(); miss = m.h[-1].miss if to is not None else L * 0; (L + .5 * miss).backward(); opt.step(k); at += 1; run += L.item(); aim += miss.item()
        if at % every == 0 or at == steps:
            c = check(m, 200 if at < steps else 600); hist.append((at, round(run / every, 4), c)); print(at, f'{run / every:.4f} {aim / every:.3f}', c, f'{time.process_time() - t0:.0f}s', flush=True); run = aim = 0.
            torch.save(dict(state=m.state_dict(), opt=opt.state(), at=at, steps=steps, hist=hist), f)
            if time.process_time() - t0 > limit: print('쉬었다 이어서'); return False
    print('다 배웠다'); return True


def load(seed): m = LM(**SIZE); m.load_state_dict(torch.load(OUT / f'lookup-{seed}.pt')['state']); return m.eval()


def read(path=W.WORLD / 'lm.json'):
    m = LM(**SIZE); m.load_state_dict({k: torch.from_numpy(v.copy()) for k, v in unpacked(json.loads(path.read_text())).items()}); return m.eval()


@torch.no_grad()
def write(m, text, stop=('<끝>', ']'), most=60):
    """text 뒤를 가장 높은 조각만 골라 이어 쓴다"""
    ids = [W.BOS, *W.encode(text)] if isinstance(text, str) else list(text); n = len(ids); stop = {W.ID[s] for s in stop}
    while len(ids) < n + most:
        ids.append(int(m(torch.tensor([ids]), torch.tensor([len(ids) - 1]))[0].argmax()))
        if ids[-1] in stop: break
    return ids[n:]


CASES = [
    '<안내문> 수영장 이용 시간: 오전 6시에 열고 오후 9시에 닫습니다. <출처> 15번 <물음> 수영장은 몇 시에 닫나요?',
    '<안내문> 체육관 요금: 어른은 2,500원, 어린이는 1,200원을 냅니다. <출처> 4번 <안내문> 미술관 요금: 어른 6,000원, 어린이 3,500원입니다. <출처> 7번 <물음> 미술관 어린이 요금은 얼마인가요?',
    '<물음> 수영장은 몇 시에 닫나요?',
    '<도구> 찾기 계산기 달력 <오늘> 5월 3일 일요일 <물음> 어른 2명과 어린이 3명이 수영장에 가면 모두 얼마인가요?',
    '<도구> 계산기 <오늘> 5월 3일 일요일 <물음> 오늘 책을 빌리면 언제까지 돌려줘야 해요?',
]


def reference(m):
    """브라우저의 셈과 견줄 값: 글마다 다음 조각의 점수 몇 개, 이어 쓴 조각, 베껴 쓰는 머리가 가장 많이 본 자리"""
    out = []
    for t in CASES:
        ids = [W.BOS, *W.encode(t)]
        with torch.no_grad(): z = m(torch.tensor([ids]))[0, -1]
        new = write(m, t); keep = []
        with torch.no_grad(): m(torch.tensor([ids + new]), keep=keep)
        look = keep[-1][0, 0]; out.append(dict(text=t, n=len(ids), next=[round(v, 4) for v in z[::16].tolist()], new=new, says=W.decode(new), look=[int(look[len(ids) + i - 1].argmax()) for i in range(len(new))]))
    return out


if __name__ == '__main__':
    what, seed = sys.argv[1], int(sys.argv[2])
    if what == 'train': train(seed, int(sys.argv[3]) if len(sys.argv) > 3 else 3000)
    else:
        m = load(seed); save(m.state_dict(), W.WORLD / 'lm.json'); print('배운 그대로', check(m, 600)); q = read(); print('8비트로 줄이면', check(q, 600))
        ref = reference(q); (W.ROOT / 'tests/lookup.ref.json').write_text(json.dumps(ref, ensure_ascii=False, indent=1)); [print(c['text'][-40:], '→', c['says']) for c in ref]
