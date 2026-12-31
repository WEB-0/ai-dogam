"""139번 오토인코더의 글에 적은 것 둘을 잰다. 파일은 아무것도 쓰지 않는다.

    P=/받아_둔_곳/mnist.npz                             # 받는 곳은 digits.py 에 적혀 있다
    python tools/train/restore_seven.py $P              # 가로줄을 그은 7 이 가운데 숫자 두 개를 지나 무엇으로 읽히는가 (src/sims/autoencoder/algo.ts 의 BARRED)
    python tools/train/restore_seven.py $P 3            # 가운데 숫자 두 개짜리를 씨앗 3으로 새로 배워, 4 가 9 로 읽히는 비율과 가로줄 7 을 다시 잰다 (CPU 4분쯤)
"""
import json, sys
import numpy as np, torch
import digits
from restore import Auto, OUT, ROOT, ink, learn, load, redraw, squares

X, Y, Xs, Ys = digits.read(sys.argv[1])
cnn = digits.restore(digits.Cnn(), json.loads((ROOT / 'src/worlds/digits/cnn.json').read_text()))


def longest(row):
    """이어진 짙은 칸의 수"""
    best = now = 0
    for v in row: now = now + 1 if v else 0; best = max(best, now)
    return best


torch.set_num_threads(1)
if len(sys.argv) > 2:
    seed = int(sys.argv[2]); torch.manual_seed(seed); m = Auto(2); learn(m, squares, X, epochs=24, seed=seed); net = m.fold(X).eval()
else: net = load(OUT / 'ae2.json', 2)
with torch.no_grad(): p = torch.cat([cnn(b).argmax(1) for b in redraw(net, Xs).split(1000)]).numpy()
dark = ink(Xs)[:, 0].numpy() > .5; bar = np.array([i for i in np.flatnonzero(Ys == 7) if max(longest(dark[i, r]) for r in range(13, 18)) >= 8])
print(f'같은 숫자로 읽힘 {(p == Ys).mean():.3f}, 4 를 9 로 읽음 {(p[Ys == 4] == 9).mean():.3f}, 가로줄 7 {len(bar)}장 가운데 7 로 {(p[bar] == 7).sum()}장, 9 로 {(p[bar] == 9).sum()}장')
print('숫자마다 제 숫자로 읽힌 비율', [round(float((p[Ys == d] == d).mean()), 2) for d in range(10)])
