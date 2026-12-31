"""123번 LIME 의 나 모델(일부러 치우치게 배운 작은 모델)을 배우고 두 모델의 성적을 잰다.

    node --experimental-transform-types tools/train/lime_data.mts <자료 폴더>
    python tools/train/lime_lawn.py <자료 폴더>          → src/sims/lime/weights.ts

배운 그림: 강아지가 있으면 모두 잔디밭, 없으면 모두 모래밭이나 흙밭. 강아지 그림은 여섯 장에 한 장만 넣는다.
가린 그림도 읽을 수 있게, 칸을 무작위로 회색(0)으로 덮은 그림을 두 벌 더 넣는다. 정답은 가리기 전의 것 그대로다.
"""
import pathlib, sys, warnings
import numpy as np
from sklearn.linear_model import LogisticRegression
warnings.filterwarnings('ignore')
D, HERE = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2]
C = float(sys.argv[2]) if len(sys.argv) > 2 else 0.03


def read(n):
    y = np.fromfile(D / f'{n}.y', np.uint8)
    return np.fromfile(D / f'{n}.x', np.float32).reshape(len(y), 192), y


X, Y = read('learn')
rs = np.random.default_rng(0)
dog, no = np.where(Y == 1)[0], np.where(Y == 0)[0]
ix = np.concatenate([dog[: len(no) // 5], no])


def hidden(x):
    z = x.reshape(-1, 64, 3).copy()
    z[rs.random((len(x), 64)) < rs.uniform(0, 1, (len(x), 1))] = 0
    return z.reshape(-1, 192)


m = LogisticRegression(C=C, max_iter=2000, tol=1e-8).fit(np.concatenate([X[ix], hidden(X[ix]), hidden(X[ix])]), np.concatenate([Y[ix]] * 3))
w, b = np.round(m.coef_[0], 4), round(float(m.intercept_[0]), 4)
res = {}
for n in ('near', 'flip'):
    x, y = read(n)
    a = np.fromfile(D / f'{n}.a', np.float32)
    res[n] = dict(n=len(y), ga=int(((a > 0.5) == (y == 1)).sum()), na=int(((x @ w + b > 0) == (y == 1)).sum()))
print(f'배운 그림 {len(ix)}장 (강아지 {len(no) // 5}장)', res)
(HERE / 'src/sims/lime/weights.ts').write_text(f'''/* tools/train/lime_lawn.py 가 만든 파일이다. 손으로 고치지 않는다. */
/** 나 모델의 무게 193개. 8×8 칸 × 세 색의 차례 */
export const LAWN = {{ b: {b}, w: [{', '.join(f'{v:g}' for v in w)}] }} as const;
/** 두 모델이 맞힌 그림 수. near: 배울 때처럼 강아지는 잔디밭에만, flip: 거꾸로 강아지는 모래밭에만 (같은 그림에서 땅만 바꿨다). 배우지 않은 그림이다 */
export const SCORE = {{ learned: {len(ix)}, near: {{ n: {res['near']['n']}, ga: {res['near']['ga']}, na: {res['near']['na']} }}, flip: {{ n: {res['flip']['n']}, ga: {res['flip']['ga']}, na: {res['flip']['na']} }} }} as const;
''')
