"""이야기 GPT 의 층 사이를 흐르는 숫자 80개를 훨씬 많은 칸으로 펼치는 희소 오토인코더를 학습한다. src/sims/sae 가 쓴다.

    python tools/train/story_sae.py learn 2 8          # 둘째 층을 지난 값을 640칸으로 펼치되 8칸만 남긴다 → sae-2-8-1.pt
    python tools/train/story_sae.py learn 2 8 2        # 시드 2 로 한 번 더 (다시 배우면 같은 칸이 나오는지 볼 때)
    STORY_CACHE(이야기를 담아 둘 폴더)와 SAE_OUT(.pt 가 놓일 폴더)을 환경 변수로 준다.

    z = relu((x − b) · E + c) 에서 큰 것 K 개만 남기고 나머지는 0,   x̂ = b + z · D
    D 의 줄마다 길이는 1 이다. 화면에 나오는 이야기 200편(corpus.ts)은 배우는 글에서 뺀다.
    한참 켜지지 않은 칸은 남은 오차를 나누어 맡겨 되살린다(AuxK, Gao 등 2024).
"""
import re
from story_gpt import *

M, STORIES, STEPS, BATCH, LR = 640, 24000, 6000, 2048, 1e-3


def shown():
    """화면에 나오는 이야기 200편의 글"""
    return set(re.findall(r'^\t\[\d+,"[^"]*",[01],"([^"]*)"\],?$', (WORLD / 'corpus.ts').read_text(), re.M))


@torch.no_grad()
def flows(m, rows, layer):
    """이야기들을 읽히며 layer 번째 층을 지난 값을 모은다. <시작>과 <끝>, 빈칸은 뺀다"""
    out = []
    for i in range(0, len(rows), 200):
        x = padded(rows[i:i + 200]); h = m(x, resid=True)[1][layer]; out.append(h[x >= len(SPECIAL)].half())
    return torch.cat(out)


@torch.no_grad()
def rest(m, x, layer):
    """layer 번째 층을 지난 값에서 이어서 끝까지 계산한다"""
    for b in m.h[layer:]: x = b(x)
    return m.ln(x) @ m.wte.T


class Sae(nn.Module):
    def __init__(self, d, m, k, mean, size):
        super().__init__()
        D = F.normalize(torch.randn(m, d), dim=-1)
        self.k, self.size = k, size                       # size 로 나누어 배운다(배운 뒤 되돌린다)
        self.D = nn.Parameter(D); self.E = nn.Parameter(D.T.clone()); self.b = nn.Parameter(mean / size); self.c = nn.Parameter(torch.zeros(m))
    def score(self, x): return (x - self.b) @ self.E + self.c
    def top(self, a, k):
        v, i = a.topk(k, -1); return v.relu(), i
    def back(self, v, i): return (v[..., None] * self.D[i]).sum(-2)
    def forward(self, x):
        v, i = self.top(self.score(x), self.k); return self.back(v, i) + self.b, v, i


def learn(layer, k, seed=1, width=M):
    torch.manual_seed(seed); torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    out = pathlib.Path(os.environ.get('SAE_OUT', '.')); m = read_gpt(); D = load(); skip = shown(); assert len(skip) == 200
    S = [s for s in D.train if s.text not in skip]; random.Random(0).shuffle(S); print('배우는 이야기', len(S), '가운데', STORIES, flush=True)
    X = flows(m, D.ids(S[:STORIES]), layer); mean = X[:200000].float().mean(0); size = (X[:200000].float() - mean).pow(2).mean().sqrt().item()
    n = len(X); a = Sae(X.shape[1], width, k, mean, size); opt = torch.optim.Adam(a.parameters(), lr=LR, betas=(.9, .999)); idle = torch.zeros(width)
    print('조각', n, '크기', round(size, 3), flush=True); t0 = time.time(); order = torch.randperm(n); at = 0
    for step in range(STEPS + 1):
        if at + BATCH > n: order = torch.randperm(n); at = 0
        x = X[order[at:at + BATCH]].float() / size; at += BATCH
        for g in opt.param_groups: g['lr'] = LR * min(1, (step + 1) / 200) * min(1, (STEPS + 1 - step) / (STEPS * .25))
        s = a.score(x); v, i = a.top(s, k); y = a.back(v, i) + a.b; e = x - y; loss = e.pow(2).mean()
        idle += BATCH; idle[i[v > 0].unique()] = 0; dead = idle > 200000
        if dead.any():
            q = min(40, int(dead.sum())); w, j = a.top(s.masked_fill(~dead, -torch.inf), q); r = a.back(w, j) - e.detach(); loss = loss + r.pow(2).mean() / 32
        opt.zero_grad(); loss.backward()
        with torch.no_grad(): a.D.grad -= (a.D.grad * a.D).sum(-1, keepdim=True) * a.D
        opt.step()
        with torch.no_grad(): a.D.copy_(F.normalize(a.D, dim=-1))
        if step % 500 == 0: print(f'{step:5d} 오차 {e.pow(2).mean().item():.4f} 쉬는 칸 {int(dead.sum())} {time.time() - t0:.0f}초', flush=True)
    # 원래 크기로 되돌린다: z 는 원래 단위로 나온다
    with torch.no_grad(): W = dict(E=a.E.detach().clone(), c=(a.c * size).clone(), D=a.D.detach().clone(), b=(a.b * size).clone(), k=k, layer=layer)
    f = out / f'sae-{layer}-{k}-{seed}{"" if width == M else f"-{width}"}.pt'; torch.save(W, f); print(f, judge(m, W, D.ids(D.test[:1000])), flush=True)


@torch.no_grad()
def spread(W, x, k=None):
    """x [.., d] → 칸마다의 값 [.., 칸]. 큰 것 k 개만 남는다"""
    s = (x - W['b']) @ W['E'] + W['c']; v, i = s.topk(k or W['k'], -1); return torch.zeros_like(s).scatter(-1, i, v.relu())


@torch.no_grad()
def judge(m, W, rows):
    """안 배운 이야기에서: 되살리지 못한 몫, 원래 손실, 되살린 값으로 갈아 끼웠을 때의 손실, 평균값으로 갈아 끼웠을 때의 손실, 한 번도 켜지지 않은 칸"""
    e = u = 0.; n = 0; L = [0., 0., 0.]; seen = torch.zeros(len(W['D']), dtype=torch.bool)
    for i in range(0, len(rows), 200):
        x = padded(rows[i:i + 200]); h = m(x, resid=True)[1][W['layer']]; on = x >= len(SPECIAL); z = spread(W, h); y = z @ W['D'] + W['b']; seen |= (z[on] > 0).any(0)
        e += (h - y)[on].pow(2).sum().item(); u += (h - W['b'])[on].pow(2).sum().item()
        t = F.pad(x[:, 1:], (0, 1), value=PAD); ok = (t != PAD) & on; n += int(ok.sum())
        for j, w in enumerate((h, torch.where(on[..., None], y, h), torch.where(on[..., None], W['b'].expand_as(h), h))): L[j] += F.cross_entropy(rest(m, w, W['layer'])[ok], t[ok], reduction='sum').item()
    return dict(lost=round(e / u, 4), loss=[round(q / n, 4) for q in L], never=int((~seen).sum()))


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'learn': learn(int(a[1]), int(a[2]), int(a[3]) if len(a) > 3 else 1, int(a[4]) if len(a) > 4 else M)
