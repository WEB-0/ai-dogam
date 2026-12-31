"""차례로 읽는 기계(RNN, LSTM, GRU, 맘바)가 앞을 얼마나 기억하는지. 90·91·100번이 함께 쓰는 학습.

    python tools/train/memory.py rnn            # 씨앗 10개를 한꺼번에 배우고, 재고, src/worlds/memory/ 에 싣는다 (CPU 1–4분)
    python tools/train/memory.py lstm gru
    python tools/train/memory.py mamba still    # 100번: 고르는 상태 공간 모델(한 층)과, 거기서 고르기만 뺀 것
    python tools/train/memory.py rnn lstm mamba still --load <폴더> --fade   # 120문장까지의 거리 곡선만 다시 잰다
    python tools/train/memory.py rnn --cells 48 # 가중치 수를 LSTM 과 비슷하게 맞춘 RNN. 비율만 적는다
    python tools/train/memory.py mamba --cells 36 --seeds 5   # 가중치 수를 LSTM 과 비슷하게 맞춘 맘바

문제: 세 사람(민수·유나·태오)이 여덟 곳을 옮겨 다니고, 사이사이에 풍경 문장이 끼어든다. 문장을 하나 읽을 때마다 세 사람이 지금 어디 있는지 답한다.
누구를 물을지 모르므로 세 사람의 자리를 모두 들고 있어야 한다. 아무거나 찍으면 1/8 이 맞는다. 문장과 낱말은 src/worlds/memory/words.json 에서 읽는다.

모든 기계는 기억 칸 24개, 낱말 벡터 12칸, 같은 이야기, 같은 횟수(6,000번 고침, 한 번에 이야기 32편 × 12문장), Adam 으로 배운다. 처음 값은 PyTorch 의 기본값을 따른다.
씨앗 S 개를 한 번에 배우려고 식을 직접 쓰지만, 끝에서 torch.nn.RNN/LSTM/GRU 에 같은 가중치를 넣어 답이 같은지 확인한다(check).

맘바의 식(낱말 벡터 x 하나에 한 걸음, 모두 칸 24개짜리 벡터)
    u = SiLU(I x + Ib 를 지금 낱말과 바로 앞 낱말 둘에서 K 로 섞은 것),  a = exp(−softplus(D u + Db)) 남기는 비율,  h ← a h + (1 − a)(B u + Bb),  답은 U h + c
still 은 D 를 0으로 묶어 a 가 낱말을 보지 않고 칸마다 하나로 굳은 것이다. 맘바에 앞선 상태 공간 모델(S4)이 이렇게 모든 낱말을 같은 비율로 섞는다. 나머지는 맘바와 똑같다

내보내는 것
    rnn.json         맞힌 비율이 씨앗 10개의 한가운데인 기계의 가중치. nn.ts 의 unpack 이 읽는다
    lucky.json       RNN 열 대 가운데 민수의 자리를 가장 오래 기억한 것(씨앗 8). 한 번만 가르쳐 보고 판단하면 안 된다는 것을 보이는 데 쓴다
    lstm.json        열 대가 모두 100% 라, 칸마다 맡은 사람이 가장 또렷한 것(씨앗 0). 칸을 민수·유나·태오·나머지 차례로 늘어놓았다
    mamba.json       열 대 모두 100% 라, 120문장 뒤에 맞힌 비율이 열 대의 평균(이야기 두 벌에서 76%)에 가장 가까운 것(씨앗 0). 칸 차례는 lstm.json 과 같은 방식
    still.json       맞힌 비율이 씨앗 10개의 한가운데인 기계
    measured.json    {kind: 씨앗마다 [지나간 문장 0…11 에서 맞힌 비율]}. 배울 때 쓰지 않은 이야기 4,000편에서 쟀다.
                     moves 는 RNN 열 대의 평균을, 그 뒤로 다른 사람이 움직인 횟수 0…7 마다 잰 것
                     long 은 120문장을 읽고 첫 문장에서 움직인 사람의 자리를 맞힌 비율(열 대 평균)
                     fade 는 같은 이야기에서 문장이 at 만큼 지날 때마다 잰 것. 끝 값이 long 과 같다
                     rnn48 은 48칸 RNN 열 대, mamba36 은 36칸 맘바 다섯 대의 평균. blocks 는 문이 있는 기계의 칸 묶음 크기 [민수, 유나, 태오, 나머지]
    tests/memory.json  대표 기계가 이야기 셋을 읽었을 때의 기억 칸과 답. torch.nn 이 낸 값이라 브라우저 계산의 바깥 기준으로 쓴다(mamba, still 은 이 파일의 식이 낸 값)
"""
import argparse, json, math, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from export_weights import pack, unpacked

ROOT = pathlib.Path(__file__).resolve().parents[2]; WORLD = ROOT / 'src/worlds/memory'
TALE = json.loads((WORLD / 'words.json').read_text())
PEOPLE, PLACES, SCENES = TALE['people'], TALE['places'], [s.split() for s in TALE['scenes']]
VOCAB = list(dict.fromkeys([p + '는' for p in PEOPLE] + [p + '에' for p in PLACES] + [TALE['go']] + [w for s in SCENES for w in s]))  # tale.ts 와 같은 차례
ID = {w: i for i, w in enumerate(VOCAB)}
N, M, LEN = len(PEOPLE), len(PLACES), 12
H, E = 24, 12
SSM = ('mamba', 'still')                                             # 상태 공간 모델. still 은 고르지 않는 것
AT = [0, 1, 2, 3, 5, 7, 9, 11, 14, 17, 23, 29, 35, 41, 47, 53, 59, 65, 71, 77, 83, 89, 95, 101, 107, 113, 119]
SCENE = np.array([[ID[w] for w in s] for s in SCENES])
MOVE = np.array([[[ID[p + '는'], ID[q + '에'], ID[TALE['go']]] for q in PLACES] for p in PEOPLE])


def stories(r, B, n=LEN, pm=.55):
    """이야기 B편. x[B, 3n] 낱말, y[n, B, N] 문장마다 세 사람이 있는 곳(아직 안 나온 사람은 −1), d[n, B, N] 마지막으로 움직인 뒤 지나간 문장 수"""
    mv = r.random((B, n)) < pm; mv[:, 0] = True; who = r.integers(0, N, (B, n)); to = r.integers(0, M, (B, n))
    x = np.where(mv[..., None], MOVE[who, to], SCENE[r.integers(0, len(SCENE), (B, n))]).reshape(B, -1)
    y = np.full((B, N), -1); d = np.full((B, N), -1); Y, D = [], []
    for t in range(n):
        y, d = y.copy(), np.where(d >= 0, d + 1, -1); k = mv[:, t]; i = np.arange(B)[k]
        y[i, who[k, t]] = to[k, t]; d[i, who[k, t]] = 0; Y.append(y); D.append(d)
    return torch.from_numpy(x), torch.from_numpy(np.stack(Y)), np.stack(D)


par = lambda *sh: nn.Parameter(torch.empty(*sh))


class Readers(nn.Module):
    """같은 모양의 기계 S대(씨앗마다 하나). 가중치 앞에 S 축이 붙는다"""

    def __init__(self, kind, seeds, look=3):
        super().__init__(); self.kind, self.S, self.look = kind, len(seeds), look; S = self.S
        g = {'rnn': 1, 'lstm': 4, 'gru': 3}.get(kind, 0)
        self.emb = par(S, len(VOCAB), E)
        if g: self.W, self.R, self.b = par(S, E, g * H), par(S, H, g * H), par(S, 1, g * H)
        else: self.I, self.Ib, self.K, self.D, self.Db, self.B, self.Bb = par(S, E, H), par(S, 1, H), par(S, look, H), par(S, H, H), par(S, 1, H), par(S, H, H), par(S, 1, H)
        self.U, self.c = par(S, H, N * M), par(S, 1, N * M)          # 답: 사람마다 여덟 곳
        with torch.no_grad():
            for i, z in enumerate(seeds):
                r = torch.Generator().manual_seed(z); self.emb[i].normal_(0, .5, generator=r)
                for n, p in self.named_parameters():
                    if n != 'emb': q = E if n in ('I', 'Ib', 'K') else H; p[i].uniform_(-1 / math.sqrt(q), 1 / math.sqrt(q), generator=r)
                if not g:                                             # 맘바: 처음에는 거의 다 남기게(Δ 0.001–0.1)
                    self.K[i] = torch.randn(look, H, generator=r) * .3; self.K[i, 0] += 1
                    dt = torch.exp(torch.rand(H, generator=r) * math.log(100) + math.log(.001)); self.Db[i, 0] = dt + torch.log(-torch.expm1(-dt))
            if kind == 'still': self.D.zero_(); self.D.requires_grad_(False)

    def states(self, x, kept=None):
        """문장 끝마다의 기억 칸 [S, n, B, H]. kept 에 빈 목록을 주면 낱말마다 남기는 비율 [S, B, H] 을 담는다"""
        S, (B, T) = self.S, x.shape; e = self.emb[:, x]; h = c = e.new_zeros(S, B, H); out = []
        if self.kind in SSM:
            z = torch.baddbmm(self.Ib, e.flatten(1, 2), self.I).view(S, B, T, H); u = 0
            for j in range(self.look): u = u + F.pad(z, (0, 0, j, 0))[:, :, :T] * self.K[:, None, j:j + 1]   # 바로 앞 낱말 둘까지 섞는다
            u = F.silu(u).flatten(1, 2); a = torch.exp(-F.softplus(torch.baddbmm(self.Db, u, self.D))).view(S, B, T, H); v = torch.baddbmm(self.Bb, u, self.B).view(S, B, T, H)
            if kept is not None: kept.extend(a.unbind(2))
            for t in range(T):
                h = a[:, :, t] * h + (1 - a[:, :, t]) * v[:, :, t]
                if t % 3 == 2: out.append(h)
            return torch.stack(out, 1)
        X = torch.baddbmm(self.b, e.flatten(1, 2), self.W).view(S, B, T, -1).unbind(2)
        for t in range(T):
            if self.kind == 'rnn': h = torch.tanh(torch.baddbmm(X[t], h, self.R))
            elif self.kind == 'lstm':                                 # 차례: 쓰기, 남기기, 새 내용, 내보내기 (torch.nn.LSTM 과 같다)
                q = torch.baddbmm(X[t], h, self.R); i, f, g, o = q.chunk(4, -1); f = torch.sigmoid(f); c = f * c + torch.sigmoid(i) * torch.tanh(g); h = torch.sigmoid(o) * torch.tanh(c)
            else:                                                     # 차례: r, 남기기 z, 새 내용 (torch.nn.GRU 와 같다)
                r, z = torch.sigmoid(torch.baddbmm(X[t][..., :2 * H], h, self.R[..., :2 * H])).chunk(2, -1); g = torch.tanh(X[t][..., 2 * H:] + r * torch.bmm(h, self.R[..., 2 * H:])); h = z * h + (1 - z) * g
            if kept is not None and self.kind != 'rnn': kept.append(f if self.kind == 'lstm' else z)
            if t % 3 == 2: out.append(h)
        return torch.stack(out, 1)

    def forward(self, x):
        h = self.states(x); S, n, B, _ = h.shape
        return torch.baddbmm(self.c, h.reshape(S, n * B, H), self.U).view(S, n, B, N, M)


def learn(kind, seeds, steps, B=32, lr=5e-3, clip=1., log=0):
    m = Readers(kind, seeds); P = [p for p in m.parameters() if p.requires_grad]; opt = torch.optim.Adam(P, lr); r = np.random.default_rng(1); t0 = time.time(); L0 = []
    for i in range(1, steps + 1):
        for g in opt.param_groups: g['lr'] = lr * min(1, i / 100) * (.5 * (1 + math.cos(math.pi * i / steps)) * .95 + .05)
        x, y, _ = stories(r, B); L = F.cross_entropy(m(x).flatten(0, 3), y.repeat(m.S, 1, 1, 1).flatten(), reduction='none', ignore_index=-1).view(m.S, -1).sum(1) / (y >= 0).sum()
        opt.zero_grad(set_to_none=True); L.sum().backward()
        with torch.no_grad():                                         # 기울기 자르기는 씨앗마다 따로
            n = torch.stack([p.grad.flatten(1).square().sum(1) for p in P]).sum(0).sqrt(); q = (clip / (n + 1e-6)).clamp(max=1)
            for p in P: p.grad.mul_(q.view(-1, *[1] * (p.dim() - 1)))
        opt.step(); L0.append(L.detach().numpy())
        if log and i % log == 0: print(f'  {kind} {i} {np.round(np.mean(L0[-log:], 0), 2)} {time.time() - t0:.0f}초', flush=True)
    return m


@torch.no_grad()
def measure(m, B=4000, seed=2):
    """[S, 12] 마지막으로 움직인 뒤 지나간 문장 수마다 맞힌 비율"""
    r = np.random.default_rng(seed); hit = np.zeros((m.S, LEN)); num = np.zeros(LEN)
    for _ in range(B // 500):
        x, y, d = stories(r, 500); ok = (m(x).argmax(-1) == y).numpy()
        for k in range(LEN): q = d == k; hit[:, k] += ok[:, q].sum(1); num[k] += q.sum()
    return hit / num


@torch.no_grad()
def after(m, B=4000, seed=4, top=8):
    """[S, 8] 어떤 사람이 움직인 뒤로 다른 사람이 움직인 횟수(0…7)마다, 그 사람의 자리를 맞힌 비율. 풍경 문장은 세지 않는다"""
    r = np.random.default_rng(seed); hit = np.zeros((m.S, top)); num = np.zeros(top); names = [ID[p + '는'] for p in PEOPLE]
    for _ in range(B // 500):
        x, y, d = stories(r, 500); ok = (m(x).argmax(-1) == y).numpy(); c = np.cumsum(np.isin(x[:, ::3].numpy(), names), 1).T      # c[n, B] 지금까지 움직인 횟수
        for t in range(LEN):
            for b, p in zip(*np.nonzero(d[t] >= 0)):
                k = c[t, b] - c[t - d[t][b, p], b]
                if k < top: hit[:, k] += ok[:, t, b, p]; num[k] += 1
    return hit / num


@torch.no_grad()
def far(m, n=120, B=400, seed=3):
    """민수가 첫 문장에서만 움직이고 그 뒤 n−1 문장에는 다른 두 사람과 풍경만 나올 때, 문장이 끝날 때마다 민수의 자리를 맞힌 비율 [n] (모두 평균)"""
    r = np.random.default_rng(seed); p = r.integers(0, M, B); mv = r.random((B, n)) < .55
    x = np.where(mv[..., None], MOVE[r.integers(1, 3, (B, n)), r.integers(0, M, (B, n))], SCENE[r.integers(0, len(SCENE), (B, n))]); x[:, 0] = MOVE[0][p]
    x, p = torch.from_numpy(x.reshape(B, -1)), torch.from_numpy(p)
    return torch.cat([(m(x[i:i + 100])[:, :, :, 0].argmax(-1) == p[i:i + 100]).float() for i in range(0, B, 100)], 2).mean((0, 2)).tolist()


@torch.no_grad()
def owners(m, B=1500, seed=8):
    """칸마다 맡은 사람 [S, H]. 그 사람이 움직이는 문장에서만 지워지는(남기는 비율 0.2 아래) 칸. 그런 사람이 없으면 −1"""
    x, _, _ = stories(np.random.default_rng(seed), B); K = []; m.states(x, K); K = torch.stack(K, 2).view(m.S, B, LEN, 3, H).prod(3).numpy()
    head = x[:, ::3].numpy(); later = np.arange(LEN)[None] > 0; mean = lambda q: K[:, q & later].mean(1)
    by = np.stack([mean(head == ID[p + '는']) for p in PEOPLE], 1); view = mean(~np.isin(head, [ID[p + '는'] for p in PEOPLE])); k = np.sort(by, 1)
    return np.where((k[:, 0] < .2) & (k[:, 1] > .6) & (view > .6), by.argmin(1), -1)


def shuffled(w, order, g):
    """기억 칸의 차례를 바꾼다. 가중치를 함께 옮기므로 계산 결과는 그대로다"""
    o = torch.as_tensor(order); wide = torch.cat([o + k * H for k in range(max(1, g))]); w = dict(w)
    if g: w['W'], w['b'], w['R'] = w['W'][:, wide], w['b'][:, wide], w['R'][o][:, wide]
    else: w.update({k: w[k][:, o] for k in ('I', 'Ib', 'K', 'Db', 'Bb')}); w.update({k: w[k][o][:, o] for k in ('D', 'B')})
    w['U'] = w['U'][o]; return w


def one(kind, w):
    """가중치 하나를 torch.nn 의 모듈에 옮겨 담는다: 바깥 기준. 낱말마다의 [기억 칸, 답]. 상태 공간 모델은 torch.nn 에 없어 위의 식을 그대로 쓰고, 문장 끝마다 돌려준다"""
    if kind in SSM:
        net = Readers(kind, [0])
        with torch.no_grad(): [p.copy_(torch.from_numpy(np.array(w[n]))[None]) for n, p in net.named_parameters()]
        return lambda x: (h := net.states(x)[0].transpose(0, 1), h @ net.U[0] + net.c[0])
    net = {'rnn': nn.RNN, 'lstm': nn.LSTM, 'gru': nn.GRU}[kind](E, H, batch_first=True); t = {k: torch.from_numpy(np.array(v)) for k, v in w.items()}
    with torch.no_grad(): net.weight_ih_l0.copy_(t['W'].T); net.weight_hh_l0.copy_(t['R'].T); net.bias_ih_l0.copy_(t['b'].flatten()); net.bias_hh_l0.zero_()
    return lambda x: (h := net(t['emb'][x])[0], h @ t['U'] + t['c'])


def old(key):
    f = WORLD / 'measured.json'; return json.loads(f.read_text()).get(key, {}) if f.exists() else {}


def note(key, value):
    f = WORLD / 'measured.json'; d = json.loads(f.read_text()) if f.exists() else {}; d[key] = value; f.write_text(json.dumps(d, separators=(',', ':')))


def export(kind, m, acc, seed=None, name=None):
    s = int(np.argsort(acc.mean(1))[len(acc) // 2]) if seed is None else seed; w = {k: v[s].detach() for k, v in m.named_parameters()}
    if kind not in ('rnn', 'still'):                                  # 칸을 맡은 사람 차례로 늘어놓는다: 민수, 유나, 태오, 나머지
        own = owners(m)[s]; order = [j for p in (0, 1, 2, -1) for j in range(H) if own[j] == p]; w = shuffled(w, order, {'lstm': 4, 'gru': 3}.get(kind, 0))
        note('blocks', {**old('blocks'), kind: [int((own == p).sum()) for p in (0, 1, 2, -1)]}); print('  맡은 칸(민수·유나·태오·나머지)', [int((own == p).sum()) for p in (0, 1, 2, -1)])
    p = pack(w, bits=16); f = WORLD / f'{name or kind}.json'
    f.write_text(json.dumps(p, separators=(',', ':'))); print(f'{f.name}: 씨앗 {s}, 평균 {acc[s].mean() * 100:.0f}%, 가중치 {sum(v.numel() for v in w.values()):,}개, {f.stat().st_size / 1024:.1f}KB')
    if name: return
    ends = (lambda a: a) if kind in SSM else (lambda a: a[:, 2::3])
    with torch.no_grad():
        go = one(kind, unpacked(p)); x, y, _ = stories(np.random.default_rng(5), 3); h, z = go(x)
        big, by, bd = stories(np.random.default_rng(6), 2000); ok = (ends(go(big)[1]).reshape(2000, LEN, N, M).argmax(-1).permute(1, 0, 2) == by).numpy()
        print('  16비트로 줄이고 다시 잰 비율', ' '.join(f'{ok[bd == k].mean() * 100:.0f}' for k in range(LEN)))
    f = ROOT / 'tests/memory.json'; d = json.loads(f.read_text()) if f.exists() else {}
    d[kind] = [{'words': [VOCAB[i] for i in a.tolist()], 'h': [round(v, 5) for v in hh[-1].tolist()], 'z': [round(v, 4) for v in zz[-1].tolist()]} for a, hh, zz in zip(x, h, z)]
    f.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('kinds', nargs='+'); a.add_argument('--seeds', type=int, default=10); a.add_argument('--steps', type=int, default=6000); a.add_argument('--lr', type=float, default=5e-3); a.add_argument('--keep', default='', help='배운 가중치를 모두 담아 둘 폴더'); a.add_argument('--dry', action='store_true', help='싣지 않고 재기만')
    a.add_argument('--cells', type=int, default=H, help='기억 칸 수. 24가 아니면 비율만 적고 가중치는 싣지 않는다')
    a.add_argument('--load', default='', help='--keep 으로 담아 둔 폴더에서 읽어 싣기만 한다'); a.add_argument('--fade', action='store_true', help='거리 곡선만 다시 재서 적는다'); a = a.parse_args()
    torch.set_num_threads(1); torch.set_flush_denormal(True); H = a.cells
    for kind in a.kinds:
        if a.load: d = torch.load(f'{a.load}/{kind}.pt', weights_only=False); acc = d['acc']; m = Readers(kind, range(len(acc))); m.load_state_dict(d['state'])
        else:
            t0 = time.time(); m = learn(kind, range(a.seeds), a.steps, lr=a.lr, log=a.steps // 6); acc = measure(m); print(f'{kind}  {time.time() - t0:.0f}초')
            if a.keep: pathlib.Path(a.keep).mkdir(parents=True, exist_ok=True); torch.save({'kind': kind, 'state': m.state_dict(), 'acc': acc}, f'{a.keep}/{kind}.pt')
        curve = lambda: note('fade', {**old('fade'), 'at': AT, kind: [round(q[k], 4) for k in AT]})
        if a.fade: q = far(m); curve(); print(kind, 'at', dict(zip(AT, [round(q[k] * 100) for k in AT])), flush=True); continue
        print('지나간 문장 ' + ' '.join(f'{k:3d}' for k in range(LEN)))
        for i, c in enumerate(acc): print(f'  씨앗 {i:2d}   ' + ' '.join(f'{v * 100:3.0f}' for v in c) + f'   평균 {c.mean() * 100:.0f}')
        print('  모두 평균 ' + ' '.join(f'{v * 100:3.0f}' for v in acc.mean(0)), flush=True)
        if a.dry: continue
        if H != 24: note(f'{kind}{H}', {'weights': sum(p[0].numel() for p in m.parameters()), 'by': np.round(acc.mean(0), 4).tolist(), 'long': round(far(m)[-1], 4)}); continue
        note(kind, np.round(acc, 4).tolist()); q = far(m); curve(); note('long', {**old('long'), kind: round(q[-1], 4)}); print(f'  120문장을 읽고 첫 문장을 맞힌 비율 {q[-1] * 100:.1f}%')
        if kind == 'rnn': q = after(m); note('moves', np.round(q.mean(0), 4).tolist()); print('  다른 사람이 움직인 횟수마다(모두 평균)', np.round(q.mean(0) * 100).astype(int).tolist())
        if kind == 'rnn': export(kind, m, acc); len(acc) > 8 and export(kind, m, acc, seed=8, name='lucky')
        if kind == 'lstm': export(kind, m, acc, seed=0)               # 열 대가 모두 100% 라, 그 가운데 칸이 가장 또렷하게 나뉜 것을 싣는다
        if kind == 'mamba': export(kind, m, acc, seed=0)
        if kind == 'still': export(kind, m, acc)                      # GRU 는 맞힌 비율만 싣는다
