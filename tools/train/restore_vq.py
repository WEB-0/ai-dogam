"""손글씨를 7×7칸의 번호표로 적었다가 되살리는 신경망(141번 VQ-VAE)과, 번호표를 이어 적는 신경망의 가중치를 배우고 잰다. 층은 src/sims/vq-vae/algo.ts 와 똑같다.

    P=/받아_둔_곳/mnist.npz
    python tools/train/restore_vq.py $P book        # 줄이는 신경망, 번호마다의 자리, 되살리는 신경망을 함께 배워 net.json 으로 (CPU 4분 안쪽)
    python tools/train/restore_vq.py $P next        # 번호표를 왼쪽 위부터 한 칸씩 이어 적는 신경망을 배워 next.json 으로 (CPU 4분 안쪽)
    python tools/train/restore_vq.py $P measure     # 시험 그림 1만 장으로 재어 measured.json 과 tests/vq-vae.ref.json 으로

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 받는 곳은 digits.py 에 적어 두었다.

번호의 가짓수가 8, 16, 32, 64 넷이어도 신경망은 하나다. 앞의 8개, 16개, 32개, 64개까지만 쓰게 하면서 한꺼번에 배운다.
칸마다의 특징은 숫자 두 개라 번호의 자리를 종이에 그대로 찍을 수 있다. 1번(여기서는 0)은 빈칸의 자리에 못 박아 두고, 그 자리를 (0, 0) 으로 삼는다.
"""
import base64, json, os, pathlib, sys, time
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import digits
from export_weights import save, unpacked
from restore import batches, ink, names

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/sims/vq-vae'
KS = (8, 16, 32, 64)            # 쓸 수 있는 번호의 가짓수
DIM, CELLS = 2, 49              # 칸마다의 특징은 숫자 두 개, 번호표는 7×7칸
BIND = .25                      # 특징을 번호의 자리로 당기는 세기


# ---------- 번호표로 적었다가 되살리기 ----------
class Coder(nn.Module):
    def __init__(s, dim=DIM, a=16, b=32, c=24, d=32):
        super().__init__()
        s.dim = dim
        s.c1, s.c2, s.c3, s.c4 = nn.Conv2d(1, a, 3, 2, 1), nn.Conv2d(a, b, 3, 2, 1), nn.Conv2d(b, b, 1), nn.Conv2d(b, dim, 1)        # 28 → 14 → 7칸, 칸마다 특징
        s.d1, s.d2, s.d3, s.d4 = nn.Conv2d(dim, 64, 1), nn.Conv2d(64, c, 1), nn.Conv2d(c, d, 3, 1, 1), nn.Conv2d(d, 4, 3, 1, 1)      # 한 칸을 그릴 때 둘레 여덟 칸까지만 본다
        s.wide = 1.                                                                                                                   # 특징의 퍼짐
        for n, shape in dict(book=(KS[-1], dim), size=(KS[-1],), total=(KS[-1], dim)).items(): s.register_buffer(n, torch.zeros(shape))

    def upper(s, g): return s.c4(F.relu(s.c3(F.relu(s.c2(g)))))
    def lower(s, q): return F.relu(s.d2(F.relu(s.d1(q))))
    def raw(s, x):
        """칸마다의 특징. 빈칸의 특징을 빼서 빈칸이 언제나 원점이게 한다. 이렇게 묶어 두지 않으면 배우는 동안 특징과 번호의 자리가 함께 한쪽으로 흘러간다"""
        return s.upper(bare(s.c1, x)) - s.upper(torch.zeros(1, s.c2.in_channels, 2, 2))[:, :, :1, :1]

    def feel(s, x): return s.raw(x) / s.wide
    def paint(s, q): return F.pixel_shuffle(s.d4(bare(s.d3, F.interpolate(s.lower(q) - s.lower(torch.zeros(1, s.dim, 1, 1)), scale_factor=2))), 2)
    def codes(s, x, k): return near(flat(s.feel(x)), s.book[:k]).reshape(-1, CELLS)
    def draw(s, i): return torch.sigmoid(s.paint(lay(s.book[i])))


def bare(layer, x):
    """합성곱과 ReLU 를 지난 값에서 빈칸일 때의 값을 뺀다. 합성곱은 종이 밖을 0으로 보므로, 이렇게 해 두면 종이 밖이 모두 빈칸이 되어 가장자리의 빈칸도 한가운데의 빈칸과 같아진다"""
    return F.relu(layer(x)) - F.relu(layer.bias)[None, :, None, None]
def flat(z): return z.permute(0, 2, 3, 1).reshape(-1, z.shape[1])
def lay(f): return f.reshape(-1, 7, 7, f.shape[-1]).permute(0, 3, 1, 2)
def near(f, book): return torch.cdist(f, book).argmin(1)


@torch.no_grad()
def seed(net, f):
    """번호의 자리를 처음 놓는다. 이미 놓은 번호에서 먼 특징일수록 잘 뽑히게 하나씩 고른다(K-평균++). 첫 번호는 빈칸의 자리다"""
    d = (f ** 2).sum(1)
    for k in range(1, KS[-1]): net.book[k] = f[torch.multinomial(d, 1)[0]]; d = torch.minimum(d, ((f - net.book[k]) ** 2).sum(1))
    for _ in range(20): shift(net, f, 0.)


@torch.no_grad()
def shift(net, f, slow=.98, least=1.):
    """번호의 자리를 그 번호를 고른 특징들의 평균 쪽으로 조금 옮긴다. 가짓수를 늘릴 때 앞의 번호는 그대로 두고 새로 늘어난 번호만 옮긴다.
    고른 칸이 거의 없는 번호는, 제 번호에서 멀리 떨어진 특징 가운데 하나의 자리로 옮겨 놓는다. 첫 번호는 언제나 빈칸의 자리다"""
    for lo, hi in zip((1,) + KS[:-1], KS):
        d, i = torch.cdist(f, net.book[:hi]).min(1)
        n = torch.bincount(i, minlength=hi)[lo:].float(); t = torch.zeros(hi, net.dim).index_add_(0, i, f)[lo:]
        net.size[lo:hi].lerp_(n, 1 - slow); net.total[lo:hi].lerp_(t, 1 - slow)
        dead = torch.nonzero(net.size[lo:hi] < least).flatten() + lo
        if len(dead): net.size[dead] = 4 * least; net.total[dead] = f[torch.multinomial(d ** 2 + 1e-9, len(dead))] * 4 * least
        net.book[lo:hi] = net.total[lo:hi] / net.size[lo:hi, None]


def teach(net, X, warm, steps, bs=128, lr=4e-3, seed_=1, rough=(.36, .26, .19, .14), show=lambda: None):
    """그림을 넷으로 나누어 저마다 8, 16, 32, 64가지로 적었다가 되살린다.
    처음 warm 걸음은 번호를 쓰지 않고, 가짓수마다 번호로 바꾸며 밀려날 만큼의 잡음(rough)을 특징에 섞는다. 바로 번호를 쓰면 특징이 한 줄로 눌려 버린다.
    번호를 고르는 일은 미분할 수 없어, 고른 자리에 닿은 기울기를 특징에 그대로 넘긴다. 마지막 열에 하나의 걸음에서는 번호의 자리를 더 옮기지 않는다"""
    torch.set_num_threads(1); r = np.random.default_rng(seed_); t = time.time(); opt = torch.optim.Adam(net.parameters(), lr=lr); total = 0.
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=.1, final_div_factor=100)
    for i in range(steps):
        x = ink(X[r.integers(0, len(X), bs)]); g = net.raw(x); wide = g.pow(2).mean().sqrt(); f = flat(g / wide); part = len(f) // 4
        with torch.no_grad(): net.wide = float(wide) if i == 0 else net.wide * .99 + .01 * float(wide)
        if i < warm: go, bind = f + torch.tensor(rough).repeat_interleave(part)[:, None] * torch.randn_like(f), 0.
        else:
            if i == warm: show(); seed(net, f.detach())
            if i < steps * .9: shift(net, f.detach())
            q = torch.cat([net.book[near(f[j * part:(j + 1) * part].detach(), net.book[:k])] for j, k in enumerate(KS)])
            go, bind = f + (q - f).detach(), ((f - q) ** 2).sum() / bs
        off = ((torch.sigmoid(net.paint(lay(go))) - x) ** 2).sum((1, 2, 3)).mean(); loss = off + BIND * bind
        opt.zero_grad(); loss.backward(); opt.step(); plan.step(); total += off.item()
        if (i + 1) % 200 == 0: print(f'  {i + 1}/{steps}걸음  틀린 정도 {total / 200:.3f}  CPU {time.process_time():.0f}초, {time.time() - t:.0f}초', flush=True); total = 0.


@torch.no_grad()
def tidy(net, X):
    """빼 주던 빈칸의 특징을 c4 의 치우침에 녹이고, 가장 먼 번호까지의 거리가 1이 되게 눈금을 맞춘다. 번호는 단계마다 많이 쓰이는 것부터 다시 매긴다"""
    blank = net.upper(torch.zeros(1, net.c2.in_channels, 2, 2))[0, :, 0, 0]; far = net.book.norm(dim=1).max(); g = 1 / (net.wide * far)
    net.c4.bias.sub_(blank).mul_(g); net.c4.weight.mul_(g); net.d1.weight.mul_(far); net.book.div_(far); net.wide = 1.
    for lo, hi in zip((1,) + KS[:-1], KS):
        n = sum(torch.bincount(net.codes(x, hi).flatten(), minlength=hi) for x in batches(X[:20000])); net.book[lo:hi] = net.book[lo:hi][n[lo:].argsort(descending=True)]
    return net.eval()


def pack(net): return {**{k: v for k, v in names(net).items() if k not in ('book.b', 'size.b', 'total.b')}, 'book': net.book}


def load():
    w = unpacked(json.loads((OUT / 'net.json').read_text())); net = Coder(); book = w.pop('book')
    net.load_state_dict({n.replace('.w', '.weight').replace('.b', '.bias'): torch.tensor(v) for n, v in w.items()}, strict=False); net.book.copy_(torch.tensor(book))
    return net.eval()


@torch.no_grad()
def look(net, Xs, Ys, cnn):
    """가짓수마다: gap 칸마다 짙기가 다른 만큼을 제곱한 평균,  cells 짙기가 절반 넘게 달라진 칸의 수,  read CNN 이 제 숫자로 읽은 비율,  used 쓰인 번호의 수,  blank 빈칸(첫 번호)의 몫"""
    x = ink(Xs); y = torch.tensor(Ys); out = {}
    for k in KS:
        c = torch.cat([net.codes(b, k) for b in batches(Xs)]); o = torch.cat([net.draw(b) for b in c.split(1000)]); n = torch.bincount(c.flatten(), minlength=k)
        out[k] = dict(gap=round(float(((o - x) ** 2).mean()), 5), cells=round(float(((o - x).abs() > .5).sum((1, 2, 3)).float().mean()), 1),
                      read=round(float(torch.cat([cnn(b).argmax(1) for b in o.split(1000)]).eq(y).float().mean()), 4), used=int((n > 0).sum()), blank=round(float(n[0] / n.sum()), 4))
    return out


def reader(): return digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))


def make(X, Xs, Ys, path, warm=1500, steps=5000, dim=DIM):
    torch.manual_seed(1); net = Coder(dim); teach(net, X, warm, steps)
    tidy(net, X); path.parent.mkdir(parents=True, exist_ok=True); save(pack(net), path, big=10 ** 6)
    for k, v in look(net, Xs, Ys, reader()).items(): print(k, v, flush=True)


# ---------- 번호표 이어 적기 ----------
# 다음 칸의 번호를 맞힐 때 보는 앞 칸들. (몇 줄 위, 몇 칸 옆)
AROUND = [(0, -1), (0, -2), (0, -3)] + [(-1, d) for d in range(-3, 4)] + [(-2, d) for d in range(-3, 4)] + [(-3, d) for d in range(-2, 3)]
OUTSIDE, ANY = KS[-1], 10       # 표 밖의 칸을 나타내는 번호, 쓸 숫자를 정해 주지 않은 이름표
LOOK = torch.tensor([[(n // 7 + dy) * 7 + n % 7 + dx if n // 7 + dy >= 0 and 0 <= n % 7 + dx < 7 else CELLS for dy, dx in AROUND] for n in range(CELLS)])


class Next(nn.Module):
    """앞에 적은 번호 가운데 가까운 22칸과 이름표를 보고 다음 칸에 올 번호의 점수를 낸다"""
    def __init__(s, e=8, h=128):
        super().__init__()
        s.emb, s.pos, s.who, s.lot = nn.Embedding(KS[-1] + 1, e), nn.Embedding(CELLS, h), nn.Embedding(11, h), nn.Embedding(len(KS), h)
        s.n1, s.n2, s.n3 = nn.Linear(len(AROUND) * e, h), nn.Linear(h, h), nn.Linear(h, KS[-1])

    def forward(s, seen, n, who, lot):
        h = F.relu(s.n1(s.emb(seen).flatten(1)) + s.pos(n) + s.who(who) + s.lot(lot))
        return s.n3(h + F.relu(s.n2(h))).masked_fill(torch.arange(KS[-1]) >= torch.tensor(KS)[lot][:, None], -1e9)


@torch.no_grad()
def tables(net, X): return torch.stack([torch.cat([F.pad(net.codes(x, k), (0, 1), value=OUTSIDE) for x in batches(X)]) for k in KS])


def follow(X, Y, steps=3000, bs=4096, lr=4e-3, seed=1):
    torch.set_num_threads(1); torch.manual_seed(seed); r = np.random.default_rng(seed); t = time.time()
    C, who = tables(load(), X), torch.tensor(Y); m = Next(); opt = torch.optim.Adam(m.parameters(), lr=lr)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=steps, pct_start=.1, final_div_factor=100)
    heavy = (C[-1, :, :CELLS] > 0).float().mean(0).numpy() + .1; heavy /= heavy.sum()    # 획이 자주 지나는 칸을 더 자주 묻는다
    total = 0.
    for i in range(steps):
        a, l, n = (torch.from_numpy(v) for v in (r.integers(0, len(X), bs), r.integers(0, len(KS), bs), r.choice(CELLS, bs, p=heavy)))
        w = torch.where(torch.from_numpy(r.random(bs) < .1), torch.tensor(ANY), who[a])
        loss = F.cross_entropy(m(C[l[:, None], a[:, None], LOOK[n]], n, w, l), C[l, a, n])
        opt.zero_grad(); loss.backward(); opt.step(); plan.step(); total += loss.item()
        if (i + 1) % 500 == 0: print(f'  {i + 1}/{steps}걸음  틀린 정도 {total / 500:.4f}  CPU {time.process_time():.0f}초, {time.time() - t:.0f}초', flush=True); total = 0.
    save({k.replace('.weight', '.w').replace('.bias', '.b'): v for k, v in m.state_dict().items()}, OUT / 'next.json', big=1000)


def follower():
    m = Next(); m.load_state_dict({n.replace('.w', '.weight').replace('.b', '.bias'): torch.tensor(v) for n, v in unpacked(json.loads((OUT / 'next.json').read_text())).items()}); return m.eval()


@torch.no_grad()
def compose(m, who, lot, heat=1., seed=1):
    """번호표를 왼쪽 위부터 한 칸씩 뽑아 적는다. heat 는 확률을 얼마나 고르게 펴서 뽑는가"""
    g = torch.Generator().manual_seed(seed); c = torch.full((len(who), CELLS + 1), OUTSIDE); l = torch.full_like(who, lot)
    for n in range(CELLS): c[:, n] = torch.multinomial(torch.softmax(m(c[:, LOOK[n]], torch.full_like(who, n), who, l) / heat, 1), 1, generator=g)[:, 0]
    return c[:, :CELLS]


@torch.no_grad()
def pieces(net, X):
    """번호마다 그 번호를 받은 칸과 둘레 두 칸(8×8칸)의 원래 짙기를 평균 낸다. 가짓수마다 따로"""
    got = {}
    for k in KS:
        t, n = torch.zeros(k, 64), torch.zeros(k)
        for x in batches(X): i = net.codes(x, k).flatten(); w = F.unfold(x, 8, padding=2, stride=4).transpose(1, 2).reshape(-1, 64); t.index_add_(0, i, w); n += torch.bincount(i, minlength=k)
        got[k] = (t / n[:, None].clamp_min(1)).numpy()
    return got


@torch.no_grad()
def measure(X, Y, Xs, Ys):
    """세 가지를 잰다. net 은 look 의 설명대로다.
    made 번호를 이어 적어 만든 1만 장에서, read 이름표대로 CNN 이 읽은 비율, same CNN 과 완전연결 신경망이 같은 숫자로 읽은 비율, copy 배운 번호표와 똑같은 것의 수.
    wild 아무 번호나 채운 1만 장에서의 same"""
    cnn = reader(); mlp = digits.restore(digits.Mlp(), json.loads((ROOT / 'src/worlds/digits/mlp.json').read_text())); net, m = load(), follower()
    says = lambda f, c: torch.cat([f(net.draw(b)).argmax(1) for b in c.split(1000)]); n = len(Xs); who = torch.arange(n) % 10; C = tables(net, X)
    got = {'n': n, 'net': look(net, Xs, Ys, cnn), 'made': {}, 'wild': {}}
    for l, k in enumerate(KS):
        c = compose(m, who, l); a, b = says(cnn, c), says(mlp, c); known = {bytes(v) for v in C[l, :, :CELLS].to(torch.uint8).numpy()}
        got['made'][k] = dict(read=round(float(a.eq(who).float().mean()), 4), same=round(float(a.eq(b).float().mean()), 4), copy=sum(bytes(v) in known for v in c.to(torch.uint8).numpy()))
        w = torch.randint(k, (n, CELLS), generator=torch.Generator().manual_seed(1)); got['wild'][k] = round(float(says(cnn, w).eq(says(mlp, w)).float().mean()), 4)
        print(k, got['net'][k], got['made'][k], '아무 번호나', got['wild'][k], flush=True)
    got['pieces'] = {k: base64.b64encode(np.round(v * 255).astype(np.uint8).tobytes()).decode() for k, v in pieces(net, X).items()}
    (OUT / 'measured.json').write_text(json.dumps(got, separators=(',', ':')) + '\n')
    q = digits.four_bits(Xs[[0, 1, 2]]).reshape(3, -1); x = torch.from_numpy(q.astype(np.float32) / 15).reshape(-1, 1, 28, 28); f = flat(net.feel(x)).reshape(3, CELLS, DIM); ref = {}
    for l, k in enumerate(KS):
        c = net.codes(x, k); at = [10, 24, 45]
        p = [torch.softmax(m(F.pad(c, (0, 1), value=OUTSIDE)[:, LOOK[n]], torch.full((3,), n), torch.tensor([7, 2, ANY]), torch.full((3,), l)), 1)[:, :k] for n in at]
        ref[k] = {'codes': c.tolist(), 'out': np.round(net.draw(c).flatten(1).numpy()[:, 200:584:7], 5).tolist(), 'next': {n: np.round(v.numpy(), 5).tolist() for n, v in zip(at, p)}}
    (ROOT / 'tests/vq-vae.ref.json').write_text(json.dumps({'img': [''.join(f'{v:x}' for v in a) for a in q], 'who': [7, 2, ANY], 'feel': np.round(f.numpy(), 5).tolist(), 'net': ref}, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    X, Y, Xs, Ys = digits.read(sys.argv[1]); job = sys.argv[2]
    if job == 'book': make(X, Xs, Ys, OUT / 'net.json')
    elif job == 'try': make(X, Xs, Ys, pathlib.Path(sys.argv[6]), *map(int, sys.argv[3:6]))
    elif job == 'next': follow(X, Y)
    elif job == 'measure': measure(X, Y, Xs, Ys)
