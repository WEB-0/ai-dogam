"""적대적 예제 쪽(src/sims/fgsm)에 쓸 모델과 숫자를 만든다.

    python tools/train/fgsm.py /받아_둔_곳/mnist.npz --learn    # 적대적 학습. src/sims/fgsm/tough.json 을 쓴다 (계산 시간 7분쯤)
    python tools/train/fgsm.py /받아_둔_곳/mnist.npz            # 재기. src/sims/fgsm/rates.ts 와 tests/fgsm.ref.json 을 쓴다 (계산 시간 3분쯤)

보통 모델은 손글씨 숫자 세계의 합성곱 신경망(src/worlds/digits/cnn.json)이다.
tough 는 그 모델을 이어서 더 가르친 것이다. 묶음마다 절반은 원래 그림, 절반은 그때그때 지금 모델에 맞추어 계산한 잡음을 더한 그림을 보여 준다.
자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0
"""
import argparse, base64, copy, json, pathlib, re, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from digits import Cnn, SEED, names, restore, tensors, warp
from export_weights import save

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT, REF = ROOT / 'src/sims/fgsm', ROOT / 'tests/fgsm.ref.json'
MAX = 15                                                    # 화면에서 고를 수 있는 가장 큰 세기(%)
EPOCHS, HARD, STEPS = 5, .2, 3                             # 학습할 때 섞는 잡음의 가장 큰 세기와, 그것을 만드는 걸음 수
plain = lambda: restore(Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))
tough = lambda: restore(Cnn(), json.loads((OUT / 'tough.json').read_text()))


def slope(m, x, y):
    """그림의 칸마다, 조금 짙게 하면 답 y 의 틀린 정도가 커지는가(+) 작아지는가(−). 곧 교차 엔트로피 기울기의 부호이다.
    확률이 1로 뭉개져도 부호가 살아 있게, 교차 엔트로피의 기울기를 나머지 답들의 확률의 합으로 나눈 것을 구한다"""
    x = x.detach().requires_grad_(); z = m(x)
    q = F.softmax(z.detach().scatter(1, y[:, None], -1e9), 1)
    g, = torch.autograd.grad(((q * z).sum(1) - z.gather(1, y[:, None])[:, 0]).sum(), x)
    return g, z.detach()


# ---------- 적대적 학습 ----------
def learn(path):
    torch.set_num_threads(1)
    X, Y, _, _ = tensors(path)
    m, g, bs, t0 = plain(), torch.Generator().manual_seed(SEED), 128, time.time()
    byte = lambda q: (q * 255).round().byte()
    views = [torch.cat([byte(warp(X[i:i + 1000], g)) for i in range(0, len(X), 1000)]) for _ in range(3)]    # 보통 모델이 배운 것과 같은 변형
    n = len(X) // bs
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-4)
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, 2e-3, total_steps=EPOCHS * n, pct_start=.2, final_div_factor=100)
    for ep in range(EPOCHS):
        p = torch.randperm(len(X), generator=g); L = ok = 0.
        for i in range(n):
            j = p[i * bs:(i + 1) * bs]; x, y = views[ep % 3][j].float() / 255, Y[j]
            e = torch.rand(bs, 1, 1, 1, generator=g) * HARD                                                 # 그림마다 다른 세기
            a = (x + (torch.rand(x.shape, generator=g) * 2 - 1) * e).clamp(0, 1)
            for _ in range(STEPS): a = torch.min(torch.max(a + e / 1.5 * slope(m, a, y)[0].sign(), x - e), x + e).clamp(0, 1)
            z = m(torch.cat([x, a])); loss = F.cross_entropy(z, torch.cat([y, y]))
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1); opt.step(); sch.step()
            for q in m.modules():
                if isinstance(q, nn.Conv2d): q.bias.data.clamp_(max=0)                                       # 보통 모델과 같이 빈 종이에는 반응하지 않게
            L += float(loss.detach()); ok += float((z[bs:].argmax(1) == y).float().mean())
        print(f'  {ep + 1}번째 바퀴  손실 {L / n:.4f}  속이는 그림을 맞힌 비율 {ok / n:.3f}  {time.time() - t0:.0f}초', flush=True)
        save(names(m), OUT / 'tough.json')                                                                   # 바퀴마다 적어 둔다


# ---------- 재기 ----------
@torch.no_grad()
def hits(m, x, y): return (m(x).argmax(1) == y).float()


def kinds(m, x, y, coin, top=MAX):
    """세기 0…top% 마다, 네 가지로 민 그림을 맞혔는지. 모두 칸마다 많아야 그만큼만 바뀐다
    again  1%씩 밀고 그때마다 다시 계산한다 (화면의 ‘계산한 잡음’)
    once   처음 한 번만 계산해 한꺼번에 민다 (2014년의 FGSM)
    same   again 이 민 칸만, 방향은 무작위
    whole  온 그림을, 방향은 무작위 (화면의 ‘무작위 잡음’)"""
    out = {k: [] for k in ('again', 'once', 'same', 'whole')}; a, first, seen = x, None, torch.zeros_like(x)
    for k in range(top + 1):
        g, z = slope(m, a, y); s = g.sign()
        if k == 0: first = s
        out['again'].append((z.argmax(1) == y).float())
        for name, d in (('once', first), ('same', coin * seen), ('whole', coin)): out[name].append(hits(m, (x + k / 100 * d).clamp(0, 1), y))
        a = (a + .01 * s).clamp(0, 1); seen = torch.maximum(seen, s.abs())
    return {k: torch.stack(v) for k, v in out.items()}


def table(m, X, Y, n):
    g = torch.Generator().manual_seed(1); got = []
    for i in range(0, n, 500):
        x, y = X[i:i + 500], Y[i:i + 500]
        got.append(kinds(m, x, y, torch.randint(0, 2, x.shape, generator=g).float() * 2 - 1))
    return {k: [round(v, 4) for v in torch.cat([q[k] for q in got], 1).mean(1).tolist()] for k in got[0]}


def harder(m, x, y, k, starts=5, steps=40):
    """더 끈질기게 계산한 잡음. 세기 k% 안의 아무 데서나 다섯 번 시작해 1%씩 40걸음을 민다. 한 번이라도 틀리면 틀린 것으로 친다"""
    g, e, ok = torch.Generator().manual_seed(2), k / 100, torch.ones(len(x))
    for _ in range(starts):
        a = (x + (torch.rand(x.shape, generator=g) * 2 - 1) * e).clamp(0, 1)
        for _ in range(steps): a = torch.min(torch.max(a + .01 * slope(m, a, y)[0].sign(), x - e), x + e).clamp(0, 1)
        ok *= hits(m, a, y)
    return round(float(ok.mean()), 3)


def pictures(n):
    """digits28.ts 에 실린 시험 그림의 앞에서부터 n장 (브라우저가 쓰는 것과 같은 4비트 그림)"""
    t = (ROOT / 'src/worlds/digits/digits28.ts').read_text(); b = np.frombuffer(base64.b64decode(re.search(r"DATA = '([^']+)'", t)[1]), np.uint8)
    q = np.stack([b >> 4, b & 15], 1).reshape(-1, 1, 28, 28)[:n].astype(np.float32) / 15
    return torch.tensor(q), torch.tensor([int(c) for c in re.search(r"LABELS = '([^']+)'", t)[1][:n]])


def reference(m, x, y, big=4):
    """TypeScript 의 계산과 견줄 값. 기울기는 교차 엔트로피를 float64 로 자동 미분한 그대로에서 부호를 읽고, 크기는 나머지 답들의 확률의 합으로 나눈다"""
    out = {'slope': []}
    d = copy.deepcopy(m).double()
    for i in range(big):
        a = x[i:i + 1].double().requires_grad_(); z = d(a); t = z.detach().argmax(1); g, = torch.autograd.grad(F.cross_entropy(z, t), a)
        far = float(1 - F.softmax(z.detach(), 1)[0, t]); v = (g / far).reshape(-1)
        out['slope'].append({'y': int(t), 'sign': ''.join('-0+'[int(q) + 1] for q in v.sign()), 'size': base64.b64encode(v.numpy().astype('<f4').tobytes()).decode()})
    T = kinds(m, x, y, torch.ones_like(x)); out |= {k: [int(v) for v in T[k].sum(1)] for k in ('again', 'once')}
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('mnist'); ap.add_argument('--learn', action='store_true'); ap.add_argument('--n', type=int, default=10000)
    o = ap.parse_args(); torch.set_num_threads(1)
    if o.learn: learn(o.mnist); raise SystemExit
    _, _, Xs, Ys = tensors(o.mnist)
    nets, T, t0 = {'plain': plain(), 'tough': tough()}, {}, time.time()
    for name, m in nets.items():
        T[name] = table(m, Xs, Ys, o.n); print(name, f'{time.time() - t0:.0f}초', flush=True)
        for k, v in T[name].items(): print(f'  {k:6s}', ' '.join(f'{100 * q:5.1f}' for q in v), flush=True)
    few = min(o.n, 1000); H = {k: harder(nets['tough'], Xs[:few], Ys[:few], k) for k in (5, 10, 15)}; print('더 끈질긴 잡음', H, f'{time.time() - t0:.0f}초')
    row = lambda q: '{ ' + ', '.join(f"{k}: [{', '.join(f'{v:.4f}'.rstrip('0').rstrip('.') for v in q[k])}]" for k in ('again', 'once', 'whole')) + ' }'
    (OUT / 'rates.ts').write_text(f"""/*
  tools/train/fgsm.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 {o.n:,}장에 세기 0, 1, …, {MAX}% 의 잡음을 더했을 때 맞힌 비율(0…1)이다. 정답 쪽 점수를 깎는 쪽으로 밀었다.
    again  1%씩 밀고 그때마다 다시 계산한 잡음 (화면의 ‘계산한 잡음’)
    once   처음 한 번만 계산해 한꺼번에 민 잡음 (FGSM)
    whole  온 그림을 같은 크기로, 방향만 무작위로 민 잡음 (화면의 ‘무작위 잡음’)
*/
export const RATES = {{
	/** 손글씨 숫자 세계의 CNN */
	plain: {row(T['plain'])},
	/** 그 CNN 에 속이는 그림을 섞어 이어서 가르친 것 (tough.json) */
	tough: {row(T['tough'])}
}} as const;
/** 적대적 학습을 한 CNN 에 더 끈질기게 계산한 잡음을 더했을 때 맞힌 비율 (시험 그림 {few:,}장). 세기 안의 아무 데서나 다섯 번 시작해 1%씩 40걸음 밀고, 한 번이라도 틀리면 틀린 것으로 친다 */
export const HARDER = {{ {', '.join(f'{k}: {v}' for k, v in H.items())} }} as const;
""", encoding='utf-8')
    x, y = pictures(40)
    REF.write_text(json.dumps({k: reference(m, x, y) for k, m in nets.items()}, separators=(',', ':'))); print(REF.name, f'{REF.stat().st_size / 1024:.0f} KB')
