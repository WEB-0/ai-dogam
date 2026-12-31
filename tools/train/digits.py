"""손글씨 숫자 세계(src/worlds/digits)의 자료 파일과 작은 모델을 만든다.

    python tools/train/digits.py /받아_둔_곳/mnist.npz            # 자료, 학습, 검사용 값까지 모두 (스레드 2개로 20분쯤)
    python tools/train/digits.py /받아_둔_곳/mnist.npz --data     # 자료 파일만
    python tools/train/digits.py /받아_둔_곳/mnist.npz --refs     # 저장된 가중치로 검사용 값(digits.ref.json)만 다시

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0
      https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz
만드는 것: digits28.ts train28.ts digits8.ts train8.ts cnn.json mlp.json measured.ts, tests/digits.ref.json
"""
import argparse, base64, hashlib, json, math, pathlib, sys, time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from export_weights import pack, save, unpacked

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHA = '731c5ac602752760c8e48fbffcf8c3b850d9dc2a2aedcf2cc48468fc17b673d1'
SEED = 28
SHIFTS = range(9)


# ---------- 자료 ----------
def read(path):
    assert hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest() == SHA, '받은 파일이 다릅니다'
    z = np.load(path, allow_pickle=False)
    return z['x_train'], z['y_train'].astype(np.int64), z['x_test'], z['y_test'].astype(np.int64)


def four_bits(a):
    """0…255 를 0…15 로"""
    return np.floor(a.astype(np.float64) * 15 / 255 + .5).astype(np.uint8)


def shrink(x):
    """가운데 24×24 칸을 3×3 씩 평균 내 8×8 로. src/worlds/digits/data.ts 의 shrink 와 같다"""
    return x[:, 2:26, 2:26].reshape(-1, 8, 3, 8, 3).astype(np.float64).mean((2, 4))


def write(out, name, what, img, y):
    """두 칸을 한 바이트에 묶어(앞 칸이 윗자리) 불러 쓰는 함수와 함께 적는다"""
    q = four_bits(img).reshape(-1)
    p = out / f'{name}.ts'
    p.write_text(f"""/*
  손글씨 숫자. {what}. 4비트로 줄이고 두 칸을 한 바이트에 묶었다.
  출처: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 이 파일도 같은 조건으로 나눈다. tools/train/digits.py 가 만들었다.
*/
import {{ open, type Digits }} from './image.ts';
const LABELS = '{''.join(map(str, y))}';
const DATA = '{base64.b64encode((q[0::2] << 4 | q[1::2]).tobytes()).decode()}';
export const {name} = (): Digits => open({img.shape[1]}, LABELS, DATA);
""", encoding='utf-8')
    print(f'{p.name}  {len(img)}장  {p.stat().st_size / 1024:.0f} KB')


def choose(y, per, r, skip=()):
    """숫자마다 per 장을 전체에서 고른 간격으로 뽑고, 열 장마다 0…9 가 한 번씩 섞여 나오게 늘어놓는다"""
    cols = []
    for d in range(10):
        at = np.setdiff1d(np.flatnonzero(y == d), skip)
        cols.append(r.permutation(at[((np.arange(per) + .5) * len(at) / per).astype(int)]))
    return np.concatenate([r.permutation([c[i] for c in cols]) for i in range(per)])


def make_data(X, Y, Xs, Ys, out):
    r = np.random.default_rng(SEED)
    a = choose(Ys, 60, r)                                     # 28×28 시험 그림 600장
    b = np.concatenate([a, choose(Ys, 40, r, skip=a)])        # 8×8 은 1,000장. 앞의 600장은 위와 같은 그림
    t = choose(Y, 20, r)                                      # 학습 그림 200장
    write(out, 'digits28', '28×28 시험 그림 600장', Xs[a], Ys[a])
    write(out, 'train28', '28×28 학습 그림 200장', X[t], Y[t])
    write(out, 'digits8', '8×8 로 평균 낸 시험 그림 1,000장', shrink(Xs[b]), Ys[b])
    write(out, 'train8', '8×8 로 평균 낸 학습 그림 200장', shrink(X[t]), Y[t])
    return a


# ---------- 모델 ----------
class Cnn(nn.Module):
    def __init__(s):
        super().__init__()
        s.conv1, s.conv2 = nn.Conv2d(1, 8, 3, padding=1), nn.Conv2d(8, 16, 3, padding=1)
        s.fc1, s.fc2 = nn.Linear(16 * 7 * 7, 32), nn.Linear(32, 10)

    def layers(s, x):
        c1 = F.relu(s.conv1(x)); c2 = F.relu(s.conv2(F.max_pool2d(c1, 2)))
        h = F.relu(s.fc1(F.max_pool2d(c2, 2).flatten(1)))
        return c1, c2, h, s.fc2(h)

    def forward(s, x): return s.layers(x)[-1]


class Mlp(nn.Module):
    def __init__(s):
        super().__init__()
        s.fc1, s.fc2 = nn.Linear(784, 32), nn.Linear(32, 10)

    def layers(s, x):
        h = F.relu(s.fc1(x.flatten(1)))
        return h, s.fc2(h)

    def forward(s, x): return s.layers(x)[-1]


def names(m):
    """nn.ts 가 쓰는 이름과 모양으로. 완전연결의 w 는 [들어오는 수, 나가는 수]"""
    out = {}
    for k, v in m.state_dict().items():
        layer, kind = k.split('.')
        out[f'{layer}.{kind[0]}'] = v.T.contiguous() if layer.startswith('fc') and kind == 'weight' else v
    return out


def restore(m, packed):
    """줄여서 저장한 가중치를 되돌려 넣는다"""
    m.load_state_dict({f"{k.split('.')[0]}.{'weight' if k.endswith('w') else 'bias'}": torch.tensor(v.T.copy() if k.startswith('fc') and k.endswith('w') else v) for k, v in unpacked(packed).items()})
    return m.eval()


# ---------- 변형 ----------
GRID = torch.stack(torch.meshgrid(torch.arange(28.), torch.arange(28.), indexing='ij')[::-1], -1) - 13.5
BLUR = torch.tensor([1., 4, 6, 4, 1]); BLUR = (BLUR[:, None] * BLUR[None] / 256)[None, None]


def warp(x, g, much=None):
    """그림마다 굵기, 회전(±18°), 크기(0.68…1.25배), 기울임, 이동(±4칸), 구불거림을 다르게 준다.
    much 는 변형의 세기. 없으면 다섯에 하나는 그대로, 셋은 절반, 나머지는 끝까지 바꾼다"""
    B = len(x)
    U = lambda lo, hi: torch.rand(B, generator=g) * (hi - lo) + lo
    u = U(0, 1)
    s = torch.where(u < .2, 0., torch.where(u < .5, .5, 1.)) if much is None else torch.full((B,), float(much))
    v = lambda t: t[:, None, None]
    # 굵기: 넓히기, 깎기, 붓처럼 가장자리를 고르게 다듬기, 그대로
    kind, amt = v(U(0, 1))[:, None], v(U(0, 1) * s)[:, None]
    fat, thin = F.max_pool2d(x, 3, 1, 1), -F.max_pool2d(-x, 3, 1, 1)
    soft = ((F.conv2d(x, BLUR, padding=2) - (.5 - .28 * amt)) * 3 + .5).clamp(0, 1)
    soft = torch.where(v(s)[:, None] > 0, soft, x)
    x = torch.where(kind < .3, x + (fat - x) * amt, torch.where(kind < .45, x + (thin - x) * amt * .7, torch.where(kind < .7, soft, x)))
    # 자리
    turn, size, wide, lean = U(-1, 1) * s * math.radians(18), torch.exp(U(-.38, .22) * s), torch.exp(torch.randn(B, generator=g).clamp(-2, 2) * .08 * s), U(-1, 1) * s * .22
    px, py = GRID[None, ..., 0] - v(U(-4, 4) * s), GRID[None, ..., 1] - v(U(-4, 4) * s)
    c, d = v(torch.cos(turn)), v(torch.sin(turn))
    a, b = c * px + d * py, c * py - d * px
    a, b = (a + v(lean) * b) / v(size * wide), b / v(size / wide)
    wave = F.interpolate(torch.randn(B, 2, 5, 5, generator=g), size=28, mode='bicubic', align_corners=True) * v(s * 1.1)[:, None]
    return F.grid_sample(x, torch.stack([(a + wave[:, 0]) / 14, (b + wave[:, 1]) / 14], -1), padding_mode='zeros', align_corners=False)


def move(x, dx):
    """옆으로 dx 칸. 빈자리는 0"""
    return x if dx == 0 else F.pad(x, (dx, 0))[..., :28] if dx > 0 else F.pad(x, (0, -dx))[..., -28:]


# ---------- 학습과 재기 ----------
def tensors(path):
    x, y, xs, ys = read(path)
    f = lambda q: torch.tensor(q, dtype=torch.float32)[:, None] / 255
    return f(x), torch.tensor(y), f(xs), torch.tensor(ys)


@torch.no_grad()
def right(m, X, Y): return float(torch.cat([m(X[i:i + 1000]).argmax(1) for i in range(0, len(X), 1000)]).eq(Y).float().mean())


@torch.no_grad()
def still(m, Xs):
    """층마다 시험 그림 2,000장에서 한 번도 켜지지 않는 채널(칸)의 수"""
    return [int((q.amax([k for k in range(q.dim()) if k != 1]) < 1e-6).sum()) for q in m.layers(Xs[:2000])[:-1]]


def fresh(kind):
    """시작 가중치. 숨은 층은 가중치를 작게, 편향을 1로 두어 처음부터 늘 0만 내는 칸이 생기지 않게 한다"""
    torch.manual_seed(SEED)
    m = {'cnn': Cnn, 'mlp': Mlp}[kind]()
    for q in m.modules():
        if isinstance(q, nn.Conv2d):
            nn.init.kaiming_normal_(q.weight, nonlinearity='relu'); nn.init.zeros_(q.bias)
    nn.init.kaiming_normal_(m.fc1.weight, nonlinearity='relu'); m.fc1.weight.data *= .5; nn.init.constant_(m.fc1.bias, 1)
    nn.init.xavier_normal_(m.fc2.weight); nn.init.zeros_(m.fc2.bias)
    return m


def job(a):
    """모델 하나를 학습하고 잰다. (이름, 종류, 변형을 섞나, 몇 바퀴, 자료)"""
    key, kind, warped, epochs, path = a
    torch.set_num_threads(1)
    X, Y, Xs, Ys = tensors(path)
    m, g, bs, t0 = fresh(kind), torch.Generator().manual_seed(SEED), 128, time.time()
    n = len(X) // bs
    byte = lambda q: (q * 255).round().byte()
    # 변형한 학습 그림을 네 벌 만들어 두고 바퀴마다 돌려 쓴다
    views = [torch.cat([byte(warp(X[i:i + 1000], g)) for i in range(0, len(X), 1000)]) for _ in range(4)] if warped else [byte(X)]
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-3)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=epochs * n, pct_start=.15, final_div_factor=100)
    pre = []                                                                        # ReLU 를 지나기 전의 값
    hooks = [q.register_forward_hook(lambda _, __, o: pre.append(o.transpose(0, 1).flatten(1))) for q in m.children() if q is not m.fc2]
    for ep in range(epochs):
        p = torch.randperm(len(X), generator=g); L = 0.
        for i in range(n):
            j = p[i * bs:(i + 1) * bs]
            pre.clear()
            loss = F.cross_entropy(m(views[ep % len(views)][j].float() / 255), Y[j])
            # 묶음 안에서 한 번도 켜지지 않은 칸에만 붙는 벌점. 늘 0인 칸으로 굳는 것을 막는다
            loss = loss + .1 * sum(F.relu(.1 - q.amax(1)).sum() for q in pre)
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1); opt.step(); sch.step(); L += float(loss.detach())
            # 합성곱의 편향은 0 이하로 둔다. 빈 종이에는 어느 채널도 반응하지 않아 특징 지도의 바탕이 깨끗하다
            for q in m.modules():
                if isinstance(q, nn.Conv2d): q.bias.data.clamp_(max=0)
        if ep % 5 == 0 or ep == epochs - 1: print(f'  {key} {ep + 1}번째 바퀴  손실 {L / n:.4f}  늘 0인 칸 {still(m, Xs)}  {time.time() - t0:.0f}초', flush=True)
    for h in hooks: h.remove()
    m.eval()
    state, full = names(m), right(m, Xs, Ys)
    m = restore(m, pack(state))                                                     # 여기부터는 8비트로 줄인 가중치
    w = torch.Generator().manual_seed(999)
    Xw = torch.cat([warp(Xs[i:i + 1000], w, 1) for i in range(0, 10000, 1000)])     # 변형을 끝까지 준 시험 그림
    acc, shift = {'test': right(m, Xs, Ys), 'warped': right(m, Xw, Ys), 'float32': full}, [(right(m, move(Xs, d), Ys) + right(m, move(Xs, -d), Ys)) / 2 for d in SHIFTS]
    print(key, {k: round(v, 4) for k, v in acc.items()}, '\n  옆으로 옮기면', [round(v, 3) for v in shift], flush=True)
    return key, state, acc, shift


def reference(cnn, mlp, a, xs, ys):
    """TypeScript 의 셈과 견줄 PyTorch 값. 그림은 digits28.ts 와 같은 4비트 그림의 앞에서부터 8장.
    기울기는 일부러 틀린 답(다음 숫자)을 정답이라 하고 구한다. 제 답으로 구하면 모델이 확신할 때 거의 0이라 견주나 마나다"""
    b = lambda t, step=1: {'step': step, 'data': base64.b64encode(t.detach().numpy().reshape(-1)[::step].astype('<f4').tobytes()).decode()}
    out = []
    for i in a[:8]:
        t = (int(ys[i]) + 1) % 10
        x = torch.tensor(four_bits(xs[i]).astype(np.float32) / 15)[None, None].requires_grad_()
        c1, c2, h, z = cnn.layers(x); c2.retain_grad()
        F.cross_entropy(z, torch.tensor([t])).backward()
        x2 = x.detach().clone().requires_grad_(); h2, z2 = mlp.layers(x2)
        F.cross_entropy(z2, torch.tensor([t])).backward()
        out.append({'label': int(ys[i]), 'target': t, 'cnn': {'conv1': b(c1, 13), 'conv2': b(c2, 7), 'hidden': b(h), 'logits': b(z), 'dInput': b(x.grad), 'dConv2': b(c2.grad, 7)}, 'mlp': {'hidden': b(h2), 'logits': b(z2), 'dInput': b(x2.grad)}})
    return out


def numbers(got, table):
    say = lambda q: f'{q:.4f}'.rstrip('0').rstrip('.')
    row = lambda v: '[' + ', '.join(map(say, v)) + ']'
    cell = lambda v: '{ ' + ', '.join(f'{k}: {say(q)}' for k, q in v.items()) + ' }'
    return f"""/*
  tools/train/digits.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 10,000장에서 맞힌 비율(0…1)이다.
*/
/** test 원래 그림, warped 굵기·회전·크기·자리를 크게 바꾼 그림, float32 가중치를 8비트로 줄이기 전(원래 그림) */
export const accuracy = {{
	cnn: {cell(got['cnn'])},
	mlp: {cell(got['mlp'])},
	cnnPlain: {cell(got['cnnPlain'])},
	mlpPlain: {cell(got['mlpPlain'])}
}} as const;

/**
 * 그림을 옆으로 shift 칸 옮겼을 때 맞힌 비율. 왼쪽과 오른쪽으로 옮긴 결과의 평균이다.
 * cnn·mlp 는 loadCnn()·loadMlp() 가 주는 모델이고, 학습할 때 옮기고 돌린 그림(±4칸)도 보았다.
 * cnnPlain·mlpPlain 은 크기가 같지만 원래 그림만 보고 배운 모델이다 (숫자만 남겼다).
 */
export const shift_accuracy = {{
	shift: {list(SHIFTS)},
	cnn: {row(table['cnn'])},
	mlp: {row(table['mlp'])},
	cnnPlain: {row(table['cnnPlain'])},
	mlpPlain: {row(table['mlpPlain'])}
}} as const;
"""


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mnist'); ap.add_argument('--data', action='store_true'); ap.add_argument('--refs', action='store_true'); ap.add_argument('--epochs', type=int, default=24)
    ap.add_argument('--out', default=ROOT / 'src/worlds/digits', type=pathlib.Path); ap.add_argument('--ref', default=ROOT / 'tests/digits.ref.json', type=pathlib.Path)
    o = ap.parse_args()
    x, y, xs, ys = read(o.mnist)
    o.out.mkdir(parents=True, exist_ok=True)
    a = make_data(x, y, xs, ys, o.out)
    if o.data: raise SystemExit
    nets = {'cnn': Cnn, 'mlp': Mlp}
    if o.refs:                                                                      # 저장해 둔 가중치를 읽어 검사용 값만
        kept = {k: restore(nets[k](), json.loads((o.out / f'{k}.json').read_text())) for k in nets}
        o.ref.write_text(json.dumps(reference(kept['cnn'], kept['mlp'], a, xs, ys), separators=(',', ':')))
        raise SystemExit
    # 스레드 하나짜리 일꾼 둘이 네 모델을 나누어 학습한다
    todo = [('cnn', 'cnn', True, o.epochs, o.mnist), ('mlp', 'mlp', True, o.epochs, o.mnist), ('cnnPlain', 'cnn', False, o.epochs // 2, o.mnist), ('mlpPlain', 'mlp', False, o.epochs // 2, o.mnist)]
    got, table, kept = {}, {}, {}
    with ProcessPoolExecutor(2, get_context('spawn')) as pool:
        for key, state, acc, shift in pool.map(job, todo):
            got[key], table[key] = acc, shift
            if key in nets: kept[key] = restore(nets[key](), save(state, o.out / f'{key}.json'))
    (o.out / 'measured.ts').write_text(numbers(got, table), encoding='utf-8')
    o.ref.write_text(json.dumps(reference(kept['cnn'], kept['mlp'], a, xs, ys), separators=(',', ':')))
    print(f'{o.ref.name}  {o.ref.stat().st_size / 1024:.0f} KB')
