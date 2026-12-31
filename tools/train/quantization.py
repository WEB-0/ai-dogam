"""양자화 편(src/sims/quantization)의 신경망을 가르치고, 비트 수와 자를 대는 법에 따라 맞힌 비율을 잰다.

    OMP_NUM_THREADS=1 python tools/train/quantization.py /받아_둔_곳/mnist.npz --keep /임시/폴더           # 모두 (조용한 컴퓨터에서 6분쯤)
    OMP_NUM_THREADS=1 python tools/train/quantization.py /받아_둔_곳/mnist.npz --keep /임시/폴더 --refs    # 저장해 둔 신경망으로 재기와 검사용 값만

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. src/worlds/digits 의 28×28 그림과 같은 4비트(16단계) 그림을 쓴다.
신경망은 784-32-10 완전연결. 원래 그림과, 조금 옮기고 돌린 그림을 번갈아 보며 배운다. 같은 방법으로 씨앗 다섯 개를 가르쳐, 반올림한 성적이 다섯의 평균에 가장 가까운 것을 화면에 싣는다.
화면의 ‘원래 가중치’가 정말 32비트이도록 가중치를 32비트 그대로 내보낸다.
반올림은 PyTorch 의 fake_quantize 로 한다. 화면의 계산(algo.ts)을 견줄 바깥 기준이다.
만드는 것: net.json, measured.ts, tests/quantization.ref.json
"""
import argparse, json, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from digits import ROOT, Cnn, Mlp, choose, four_bits, read, restore, warp
from export_weights import save

OUT, REF = ROOT / 'src/sims/quantization', ROOT / 'tests/quantization.ref.json'
H, SEEDS, BITS = 32, (1, 2, 3, 4, 5), (8, 7, 6, 5, 4, 3, 2, 1)
REACH = [k / 100 for k in range(100, 4, -1)]                            # algo.ts 의 snug 와 같은 차례
torch.set_num_threads(1)


class Two(nn.Module):
    def __init__(s, h): super().__init__(); s.fc1, s.fc2 = nn.Linear(784, h), nn.Linear(h, 10)
    def forward(s, x): return s.fc2(F.relu(s.fc1(x)))


# ---------- 반올림 ----------
def ends(w, own, reach=1.):
    """줄마다의 자의 끝. own 이면 줄마다 가장 큰 가중치, 아니면 층에서 가장 큰 가중치"""
    a = w.detach().abs().flatten(1).amax(1)
    return (a if own else a.max().expand(len(a))).contiguous() * reach


def snap(w, bits, a):
    """−a…a 를 고르게 나눈 2^bits 개의 눈금으로. 눈금 번호가 0부터이므로 a 만큼 옮겨 놓고 fake_quantize 한 뒤 되돌린다"""
    n = 2 ** bits - 1; s = 2 * a / n; f = w.detach().flatten(1); up = f + a[:, None]
    return (torch.fake_quantize_per_channel_affine(up, s, torch.zeros(len(a), dtype=torch.int32), 0, 0, n) - a[:, None]).view_as(w)


def squeeze(state, bits, own=False, reach=1.):
    return {k: snap(v, bits, ends(v, own, reach)) if k.endswith('weight') else v for k, v in state.items()}


def error(state, q): return sum(float(((v - q[k]).double() ** 2).sum()) for k, v in state.items() if k.endswith('weight'))
def snug(state, bits, own=False): return min(REACH, key=lambda r: (error(state, squeeze(state, bits, own, r)), -r))


@torch.no_grad()
def right(m, state, X, Y):
    keep = {k: v.clone() for k, v in m.state_dict().items()}; m.load_state_dict(state)
    hit = float(torch.cat([m(X[i:i + 1000]).argmax(1) for i in range(0, len(X), 1000)]).eq(Y).double().mean()); m.load_state_dict(keep)
    return hit


def sweep(m, X, Y, own=False, bits=BITS, fit=False):
    s = {k: v.clone() for k, v in m.state_dict().items()}
    return [right(m, squeeze(s, b, own, snug(s, b, own) if fit else 1.), X, Y) for b in bits]


# ---------- 학습 ----------
def views(X, keep):
    """원래 그림 한 벌과, 조금(세기 .4) 옮기고 돌리고 굵기를 바꾼 그림 두 벌. 4비트로 적는다"""
    f = keep / 'views.pt'
    if f.exists(): return torch.load(f, weights_only=True)
    g = torch.Generator().manual_seed(3); P = X.view(-1, 1, 28, 28)
    V = [(X * 15).round().byte()] + [torch.cat([(warp(P[i:i + 1000], g, .4) * 15).round().byte() for i in range(0, len(P), 1000)]).flatten(1) for _ in range(2)]
    torch.save(V, f); return V


def teach(V, Y, h, seed, epochs=10, bs=128, lr=3e-3, decay=.2):
    torch.manual_seed(seed); m = Two(h); n = len(Y) // bs
    o = torch.optim.AdamW(m.parameters(), lr, weight_decay=decay); sch = torch.optim.lr_scheduler.OneCycleLR(o, lr, total_steps=epochs * n)
    for e in range(epochs):
        p = torch.randperm(len(Y)); D = V[e % len(V)]
        for i in range(n): j = p[i * bs:(i + 1) * bs]; o.zero_grad(); F.cross_entropy(m(D[j].float() / 15), Y[j]).backward(); o.step(); sch.step()
    return m.eval()


def tune(m, V, Y, bits, epochs=3, bs=128, lr=1e-3):
    """반올림한 가중치로 답하게 해 놓고 더 가르친다. 기울기는 반올림하기 전의 가중치에 그대로 넘긴다. 자의 끝은 배우기 전에 맞춘 비율을 쓴다"""
    s = {k: v.clone() for k, v in m.state_dict().items()}; r = snug(s, bits); torch.manual_seed(9); n = len(Y) // bs
    P = {k: v.clone().requires_grad_() for k, v in s.items()}; o = torch.optim.Adam(P.values(), lr); sch = torch.optim.lr_scheduler.OneCycleLR(o, lr, total_steps=epochs * n)
    f = lambda k: P[k] + (snap(P[k], bits, ends(P[k], False, r)) - P[k].detach())
    for e in range(epochs):
        p = torch.randperm(len(Y)); D = V[e % len(V)]
        for i in range(n):
            j = p[i * bs:(i + 1) * bs]; h = F.relu(D[j].float() / 15 @ f('fc1.weight').T + P['fc1.bias'])
            o.zero_grad(); F.cross_entropy(h @ f('fc2.weight').T + P['fc2.bias'], Y[j]).backward(); o.step(); sch.step()
    return squeeze({k: v.detach() for k, v in P.items()}, bits, False, r)


def kept(keep, name, make):
    f = keep / f'{name}.pt'; h = int(name.split('-')[0][1:])
    if f.exists(): m = Two(h); m.load_state_dict(torch.load(f, weights_only=True)); return m.eval()
    t = time.time(); m = make(h); torch.save(m.state_dict(), f); print(f'{name} 가르침 {time.time() - t:.0f}초', flush=True); return m


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mnist'); ap.add_argument('--keep', type=pathlib.Path, required=True); ap.add_argument('--refs', action='store_true'); o = ap.parse_args(); o.keep.mkdir(parents=True, exist_ok=True)
    x, y, xs, ys = read(o.mnist); four = lambda q: torch.tensor(four_bits(q).astype(np.float32) / 15).flatten(1)
    X, Y, Xs, Ys = four(x), torch.tensor(y), four(xs), torch.tensor(ys); V = None if o.refs else views(X, o.keep); row = lambda a: ' '.join(f'{100 * v:5.1f}' for v in a)

    # 같은 방법으로 다섯 번. 반올림한 성적(4·3·2비트, 자 하나와 따로)이 평균에 가장 가까운 것을 싣는다
    nets = {s: kept(o.keep, f'h{H}-{s}', lambda h: teach(V, Y, h, s)) for s in SEEDS}
    one, own, base = {}, {}, {}
    for s, m in nets.items():
        base[s], one[s], own[s] = right(m, m.state_dict(), Xs, Ys), sweep(m, Xs, Ys), sweep(m, Xs, Ys, True); print(f'씨앗 {s} 원래 {100 * base[s]:.1f} | 하나 {row(one[s])} | 따로 {row(own[s])}', flush=True)
    T = np.array([[base[s]] + one[s] + own[s] for s in SEEDS]); pick = [1 + 4, 1 + 5, 1 + 6, 9 + 4, 9 + 5, 9 + 6]
    best = SEEDS[int(((T[:, pick] - T[:, pick].mean(0)) ** 2).sum(1).argmin())]; m = nets[best]; print('고른 씨앗', best, '| 평균', row(T.mean(0)), flush=True)
    s = {k: v.clone() for k, v in m.state_dict().items()}; order = s['fc1.weight'].abs().amax(1).argsort(descending=True)   # 가장 큰 가중치가 큰 칸부터
    s = {'fc1.weight': s['fc1.weight'][order], 'fc1.bias': s['fc1.bias'][order], 'fc2.weight': s['fc2.weight'][:, order].contiguous(), 'fc2.bias': s['fc2.bias']}; m.load_state_dict(s)
    save({'W': s['fc1.weight'], 'b': s['fc1.bias'], 'V': s['fc2.weight'], 'c': s['fc2.bias']}, OUT / 'net.json', bits=32)

    # 검사용 값. 화면의 시험 그림(digits28)과 같은 600장
    a = choose(ys, 60, np.random.default_rng(28)); A, B = Xs[a], Ys[a]; cases = []
    for bits in (8, 5, 4, 3, 2, 1):
        for sep in (False, True):
            for reach in (1., .5):
                q = squeeze(s, bits, sep, reach); m.load_state_dict(q)
                with torch.no_grad(): z = m(A)
                cases.append({'bits': bits, 'own': sep, 'reach': reach, 'right': int((z.argmax(1) == B).sum()), 'error': error(s, q), 'logits': [round(float(v), 5) for v in z[:4].flatten()], 'W': [round(float(v), 6) for v in q['fc1.weight'].flatten()[::1999]]})
    m.load_state_dict(s)
    with torch.no_grad(): z = m(A)
    REF.write_text(json.dumps({'right': int((z.argmax(1) == B).sum()), 'logits': [round(float(v), 5) for v in z[:4].flatten()], 'snug': {str(b): [snug(s, b), snug(s, b, True)] for b in (4, 3, 2)}, 'cases': cases}, separators=(',', ':')))
    print('600장', cases and {(c['bits'], c['own'], c['reach']): c['right'] for c in cases}, flush=True)
    if o.refs: raise SystemExit

    # ‘한계’에 적을 것: 크기가 다른 신경망, 다른 편의 신경망, 반올림한 채 더 가르치기, 0 을 눈금에 넣기
    size = {h: kept(o.keep, f'h{h}-1', lambda h: teach(V, Y, h, 1)) for h in (8, 128)}
    size = {h: [right(q, q.state_dict(), Xs, Ys)] + sweep(q, Xs, Ys) for h, q in {**size, H: m}.items()}
    for h, r in sorted(size.items()): print('숨은 칸', h, row(r), flush=True)
    D = ROOT / 'src/worlds/digits'; other = {}
    for k, C in (('mlp', Mlp), ('cnn', Cnn)): q = restore(C(), json.loads((D / f'{k}.json').read_text())); I = Xs.view(-1, 1, 28, 28); other[k] = [right(q, q.state_dict(), I, Ys)] + sweep(q, I, Ys, bits=(5, 4, 3, 2)); print(k, row(other[k]), flush=True)
    more = {b: right(m, tune(m, V, Y, b), Xs, Ys) for b in (3, 2, 1)}; print('더 가르치면', more, flush=True)
    fit = sweep(m, Xs, Ys, fit=True); print('알맞게 당기면', row(fit), flush=True)
    show = lambda v: json.dumps([round(q, 4) for q in v])
    (OUT / 'measured.ts').write_text(f"""/*
  tools/train/quantization.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 10,000장에서 맞힌 비율(0…1)이다. 따로 적지 않으면 층마다 자 하나를 가장 큰 가중치까지 대고 반올림했다.
*/
export const BITS = {list(BITS)} as const;
/** 화면의 신경망과 같은 방법으로 씨앗을 바꾸어 다섯 번 가르친 것. [원래, 8비트 … 1비트]. own 은 숨은 칸마다 자를 따로 댔을 때 */
export const RUNS = {{ one: [{', '.join(show([base[q]] + one[q]) for q in SEEDS)}], own: [{', '.join(show([base[q]] + own[q]) for q in SEEDS)}] }} as const;
/** 숨은 칸의 수만 바꾼 신경망. [원래, 8비트 … 1비트] */
export const SIZE = {{ {', '.join(f'{h}: {show(r)}' for h, r in sorted(size.items()))} }} as const;
/** CNN 편의 두 신경망(src/worlds/digits). [원래, 5비트, 4비트, 3비트, 2비트] */
export const OTHER = {{ {', '.join(f'{k}: {show(r)}' for k, r in other.items())} }} as const;
/** 화면의 신경망을 그 비트로 반올림한 채 학습 그림을 세 바퀴 더 보여 준 뒤 */
export const TUNED = {{ {', '.join(f'{b}: {round(v, 4)}' for b, v in more.items())} }} as const;
""", encoding='utf-8')
