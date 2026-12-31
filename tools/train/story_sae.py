"""이야기 GPT 의 층 사이를 흐르는 숫자 80개를 훨씬 많은 칸으로 펼치는 희소 오토인코더를 학습한다. src/sims/sae 가 쓴다.

    python tools/train/story_sae.py learn 2 4          # 둘째 층을 지난 값을 640칸으로 펼치되 평균 4칸만 켜지게 배운다 → sae-2-4-1.pt
    python tools/train/story_sae.py learn 2 4 2        # 시드 2 로 한 번 더
    python tools/train/story_sae.py same sae-2-4-2.pt sae-2-4-1.pt sae-2-4-3.pt    # 다시 배웠을 때 거의 같은 화살표가 나온 칸의 비율
    python tools/train/story_sae.py export sae-2-4-2.pt                # src/sims/sae/sae.json 과 tests/sae.ref.json. ‘비’ 칸이 하나로 또렷하고 되살린 값이 가장 나은 시드 2 를 쓴다
    python tools/train/story_sae.py rows               # 안 배운 이야기 3,000편 → test.json. 그다음 sae_rates.mts 로 칸에 이름을 붙인다
    STORY_CACHE(이야기를 담아 둘 폴더)와 SAE_OUT(.pt 가 놓일 폴더)을 환경 변수로 준다.

    점수 = (x − b) · E + c,   z = 문턱을 넘은 점수만 그대로 두고 나머지는 0,   x̂ = b + z · D
    D 의 줄마다 길이는 1 이다. 화면에 나오는 이야기 200편(corpus.ts)은 배우는 글에서 뺀다.
    한참 켜지지 않은 칸은 남은 오차를 나누어 맡겨 되살린다(AuxK, Gao 등 2024).
"""
import re
from story_gpt import *

M, STORIES, STEPS, BATCH, LR = 640, 24000, 5000, 1024, 2e-3
OUT = pathlib.Path(os.environ.get('SAE_OUT', '.'))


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


def lesson(m, layer):
    """배울 값 [조각, d] 과, 안 배운 이야기 1,000편의 조각 번호. SAE_OUT 에 담아 두고 다시 쓴다"""
    f, g = OUT / f'flow-{layer}.npy', OUT / 'rows.json'
    if not (f.exists() and g.exists()):
        D = load(); skip = shown(); assert len(skip) == 200
        S = [s for s in D.train if s.text not in skip]; random.Random(0).shuffle(S); print('배우는 이야기', len(S), '가운데', STORIES, flush=True)
        np.save(f, flows(m, D.ids(S[:STORIES]), layer).numpy()); g.write_text(json.dumps(D.ids(D.test[:1000])))
    return torch.from_numpy(np.load(f)), json.loads(g.read_text())


class Sae(nn.Module):
    """배우는 동안에는 묶음 전체에서 점수가 큰 것 K × 묶음 크기 개만 남긴다(BatchTopK, Bussmann 등 2024). 낱말마다 켜지는 칸의 수는 다르고 평균이 K 다"""
    def __init__(self, d, m, k, mean, size):
        super().__init__()
        D = F.normalize(torch.randn(m, d), dim=-1)
        self.k = k
        self.D = nn.Parameter(D); self.E = nn.Parameter(D.T.clone()); self.b = nn.Parameter(mean / size); self.c = nn.Parameter(torch.zeros(m))
    def score(self, x): return (x - self.b) @ self.E + self.c
    def keep(self, s, guess=0.):
        """남길 점수의 자리(행, 칸)와 값, 남은 것 가운데 가장 작은 값(문턱). guess 는 지난 문턱으로, 그 절반보다 작은 점수는 줄을 세우지 않는다"""
        flat = s.flatten(); at = (flat.detach() > guess / 2).nonzero()[:, 0]; n = self.k * len(s); v, o = flat.detach()[at].topk(min(n, len(at))); at = at[o]
        return at // s.shape[1], at % s.shape[1], flat[at], v[-1]
    def back(self, i, j, v, n): return torch.zeros(n, self.D.shape[1]).index_add(0, i, v[:, None] * self.D[j]) + self.b


def learn(layer, k, seed=1, width=M):
    torch.manual_seed(seed); torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1)))
    m = read_gpt(); X, test = lesson(m, layer); mean = X[:200000].float().mean(0); size = (X[:200000].float() - mean).pow(2).mean().sqrt().item()
    n = len(X); a = Sae(X.shape[1], width, k, mean, size); opt = torch.optim.Adam(a.parameters(), lr=LR, betas=(.9, .999)); idle = torch.zeros(width); floor = 0.
    print('조각', n, '크기', round(size, 3), flush=True); t0 = time.time(); order = torch.randperm(n); at = 0
    for step in range(STEPS + 1):
        if at + BATCH > n: order = torch.randperm(n); at = 0
        x = X[order[at:at + BATCH]].float() / size; at += BATCH
        for g in opt.param_groups: g['lr'] = LR * min(1, (step + 1) / 200) * min(1, (STEPS + 1 - step) / (STEPS * .25))
        s = a.score(x); i, j, v, t = a.keep(s, floor); e = x - a.back(i, j, v, BATCH); loss = e.pow(2).mean()
        floor = t.item() if step == 0 else .99 * floor + .01 * t.item()
        idle += BATCH; idle[j.unique()] = 0; dead = idle > 200000
        if dead.any():
            w, q = s.masked_fill(~dead, -torch.inf).topk(min(40, int(dead.sum())), -1); r = (w.relu()[..., None] * a.D[q]).sum(-2) - e.detach(); loss = loss + r.pow(2).mean() / 32
        opt.zero_grad(); loss.backward()
        with torch.no_grad(): a.D.grad -= (a.D.grad * a.D).sum(-1, keepdim=True) * a.D
        opt.step()
        with torch.no_grad(): a.D.copy_(F.normalize(a.D, dim=-1))
        if step % 500 == 0: print(f'{step:5d} 오차 {e.pow(2).mean().item():.4f} 문턱 {floor * size:.2f} 쉬는 칸 {int(dead.sum())} {time.time() - t0:.0f}초', flush=True)
    # 원래 크기로 되돌린다: z 와 문턱은 원래 단위로 나온다
    with torch.no_grad(): W = dict(E=a.E.detach().clone(), c=(a.c * size).clone(), D=a.D.detach().clone(), b=(a.b * size).clone(), floor=floor * size, k=k, layer=layer)
    f = OUT / f'sae-{layer}-{k}-{seed}{"" if width == M else f"-{width}"}.pt'; torch.save(W, f); print(f, judge(m, W, test), flush=True)


@torch.no_grad()
def spread(W, x):
    """x [.., d] → 칸마다의 값 [.., 칸]. 점수가 문턱을 넘은 칸만 남는다"""
    s = (x - W['b']) @ W['E'] + W['c']; return s * (s > W['floor'])


@torch.no_grad()
def judge(m, W, rows):
    """안 배운 이야기에서: 되살리지 못한 몫, 원래 손실, 되살린 값으로 갈아 끼웠을 때의 손실, 평균값으로 갈아 끼웠을 때의 손실, 자리마다 켜진 칸의 평균, 한 번도 켜지지 않은 칸"""
    e = u = 0.; n = N = c = 0; L = [0., 0., 0.]; seen = torch.zeros(len(W['D']), dtype=torch.bool)
    for i in range(0, len(rows), 200):
        x = padded(rows[i:i + 200]); h = m(x, resid=True)[1][W['layer']]; on = x >= len(SPECIAL); z = spread(W, h); y = z @ W['D'] + W['b']; seen |= (z[on] > 0).any(0); c += int((z[on] > 0).sum()); N += int(on.sum())
        e += (h - y)[on].pow(2).sum().item(); u += (h - W['b'])[on].pow(2).sum().item()
        t = F.pad(x[:, 1:], (0, 1), value=PAD); ok = (t != PAD) & on; n += int(ok.sum())
        for j, w in enumerate((h, torch.where(on[..., None], y, h), torch.where(on[..., None], W['b'].expand_as(h), h))): L[j] += F.cross_entropy(rest(m, w, W['layer'])[ok], t[ok], reduction='sum').item()
    return dict(lost=round(e / u, 4), loss=[round(q / n, 4) for q in L], lit=round(c / N, 2), never=int((~seen).sum()))


def same(a, *others, near=.9):
    """a 의 칸 가운데, 시드를 바꾸어 다시 배운 것에도 방향이 거의 같은(cos > near) 화살표가 있는 칸의 비율 → SAE_OUT/same.json. 숫자의 차례를 뒤섞은 화살표와도 견준다"""
    A = torch.load(OUT / a)['D']; out = []
    for b in others:
        B = torch.load(OUT / b)['D']; c = (A @ B.T).max(-1).values; r = (A @ B[:, torch.randperm(B.shape[1])].T).max(-1).values; out.append(round((c > near).float().mean().item(), 4))
        print(a, b, '거의 같은 칸', out[-1], '가운데값', round(c.median().item(), 3), '| 뒤섞은 화살표와는', round((r > near).float().mean().item(), 4), round(r.median().item(), 3))
    (OUT / 'same.json').write_text(json.dumps(out))


def export(f):
    """칸을 자주 켜지는 차례로 다시 매기고 8비트로 줄여 내보낸다. 줄인 값으로 다시 재고, PyTorch 가 계산한 값을 시험의 기준으로 남긴다"""
    import base64
    from export_weights import pack, unpacked
    W = torch.load(OUT / f); m = read_gpt(); X, test = lesson(m, W['layer']); n = (spread(W, X[:400000].float()) > 0).sum(0); o = n.argsort(descending=True)
    W |= dict(E=W['E'][:, o], c=W['c'][o], D=W['D'][o]); P = pack({'E': W['E'].T, 'D': W['D'], 'c': W['c'], 'b': W['b']}, big=1000); print('줄이기 전', judge(m, W, test), flush=True)
    (WORLD.parents[1] / 'sims/sae/sae.json').write_text(json.dumps({'layer': W['layer'], 'floor': round(W['floor'], 4), 'w': P}, separators=(',', ':')))
    Q = {k: torch.from_numpy(np.array(v)).float() for k, v in unpacked(P).items()}; Q = W | dict(E=Q['E'].T, D=Q['D'], c=Q['c'], b=Q['b'], floor=round(W['floor'], 4)); J = judge(m, Q, test); print('8비트로 줄인 뒤', J); (OUT / 'judge.json').write_text(json.dumps(J))
    b64 = lambda t: base64.b64encode(t.detach().numpy().astype('<f4').tobytes()).decode(); ref = []
    for r in test[:2]:
        with torch.no_grad(): h = m(torch.tensor([r]), resid=True)[1][W['layer']][0]; z = spread(Q, h)
        ref.append({'ids': r, 'x': b64(h), 'lit': [[[int(j), round(float(v[j]), 4)] for j in v.nonzero()[:, 0]] for v in z], 'y': b64(z @ Q['D'] + Q['b'])})
    (pathlib.Path(__file__).parents[2] / 'tests/sae.ref.json').write_text(json.dumps(ref, separators=(',', ':')))


def rows(n=3000):
    """안 배운 이야기 n 편의 줄거리와 조각 번호를 SAE_OUT/test.json 에 적는다. sae_rates.mts 가 칸마다 이름을 붙이고 재는 데 쓴다"""
    D = load(); S = D.test[:n]; (OUT / 'test.json').write_text(json.dumps([[s.plot, r] for s, r in zip(S, D.ids(S))], ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'rows': rows()
    if a[0] == 'same': same(*a[1:])
    if a[0] == 'export': export(a[1])
    if a[0] == 'learn': learn(int(a[1]), int(a[2]), int(a[3]) if len(a) > 3 else 1, int(a[4]) if len(a) > 4 else M)
