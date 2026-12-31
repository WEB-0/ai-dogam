"""ICA 편의 계산이 scikit-learn 과 같은지 견줄 값을 tests/fixtures/ica.json 에 적는다. (검사: tests/ica.test.ts)

    OMP_NUM_THREADS=1 python tools/train/ica_ref.py src/worlds/sound tests/fixtures/ica.json

섞인 물결은 algo.ts 의 hear 와 같은 식으로 여기서 따로 만든다: 거리에 반비례하는 크기, 마이크의 잡음, 울리는 방에서는 벽 너머에 비친 자리에서 늦게 온 소리.
  turned  펴기까지 마친 값에 FastICA(whiten=False, fun='cube')를 돌린 것. 두 축을 돌리지 않은 데서 시작한다. 돌린 횟수까지 같아야 한다.
          spot(두 마이크가 한자리)에서는 시작한 축이 마침 가장 덜 뾰족한 각도라 한 번 만에 멈춰 버린다. algo.ts 는 이때만 축을 한 번 돌려놓고 다시 찾는다
  whole   섞인 물결을 그대로 FastICA 에 넘긴 것. 펴기도 scikit-learn 이 하고, 시작하는 축은 아무렇게나 고른다. fun 은 cube 와 기본값인 logcosh
  pairs   서로 다른 사람이 말한 서로 다른 낱말 168짝을 처음 자리에서 섞었다 나누었을 때, 다른 목소리가 5% 아래로 남은 짝의 수
"""
import base64, json, sys, warnings
import numpy as np
import scipy.signal
from sklearn.decomposition import FastICA

warnings.filterwarnings('ignore')
RATE, ROOM, SPOTS = 16000, 4, np.array([[0.9, 3.1], [3.1, 3.1]])
PLACES = {'home': [[1, 2.2], [2.3, 1.6]], 'close': [[0.6, 2.3], [1.5, 2.2]], 'middle': [[2, 2.4], [2, 1]], 'spot': [[0.3, 3.1], [0.3, 3.1]]}
WORDS = ['yes', 'no', 'up', 'down', 'left', 'right', 'go', 'stop']
AT = np.linspace(700, 15300, 24).astype(int)


def uniform(seed, n):
    a, out = (seed * 2654435761) & 0xffffffff, np.empty(n)
    for i in range(n):
        a = (a + 0x6d2b79f5) & 0xffffffff
        t = ((a ^ (a >> 15)) * (a | 1)) & 0xffffffff
        t ^= (t + (t ^ (t >> 7)) * (t | 61)) & 0xffffffff
        out[i] = (t ^ (t >> 14)) / 2**32
    return out


def hiss(seed):
    u, v = uniform(seed, RATE).reshape(-1, 2).T
    r = np.sqrt(-2 * np.log(u))
    return np.stack([r * np.cos(2 * np.pi * v), r * np.sin(2 * np.pi * v)], 1).ravel()


unit = lambda x: (x - x.mean()) / x.std()
drone = lambda seed, keep: unit(scipy.signal.lfilter([1], [1, -keep], hiss(seed)))
later = lambda x, sec: np.r_[np.zeros(round(sec * RATE)), x[:-round(sec * RATE)]]
OWN = [hiss(11), hiss(12)]
sounds = {f'{w}{k}': None for k in (1, 2, 3) for w in WORDS}
for name in sounds:
    q = np.frombuffer(base64.b64decode(json.load(open(f'{sys.argv[1]}/clips-{name[-1]}.json'))['sounds'][name[:-1]]), np.uint8)
    f = 2 * q.astype(float) / 255 - 1
    sounds[name] = np.sign(f) * (256 ** np.abs(f) - 1) / 255


def hear(src, mics, echo=False):
    parts = np.zeros((3, 2, RATE))
    for m, mic in enumerate(np.array(mics, float)):
        parts[2, m] = 0.01 * OWN[m]
        for k, s in enumerate(src):
            for i in range(-4, 5):
                for j in range(-4, 5):
                    n = abs(i) + abs(j)
                    if n > 4 or (n and not echo):
                        continue
                    flip = lambda a, v: a * ROOM + (ROOM - v if a % 2 else v)
                    d = np.hypot(flip(i, SPOTS[k, 0]) - mic[0], flip(j, SPOTS[k, 1]) - mic[1])
                    late = int(d / 340 * RATE + 0.5) if echo else 0
                    parts[k, m, late:] += 0.6**n / d * s[:RATE - late]
    return parts * (0.92 / np.abs(parts.sum(0)).max(1))[:, None]


def left(M, parts):
    """나눈 두 소리에서, 덜 지워진 다른 소리의 몫 가운데 큰 것"""
    v = np.sqrt((np.einsum('om,kmt->okt', M, parts)**2).mean(2))
    v /= v.sum(1, keepdims=True)
    return float(v[:, :2].min(1).max())


def whole(x, fun):
    f = FastICA(2, whiten='unit-variance', fun=fun, tol=1e-6, max_iter=1000, random_state=0)
    return f.fit_transform(x.T).T, f.components_


six = lambda a: [[float(f'{v:.7g}') for v in row] for row in np.atleast_2d(a)]
voice, water = [unit(sounds['yes2']), unit(later(sounds['no3'], 0.1))], [drone(567, -0.5), drone(568, 0.5)]
out = {'at': AT.tolist(), 'cases': {}}
for name, src, mics, echo in [('home', voice, 'home', False), ('close', voice, 'close', False), ('middle', voice, 'middle', False), ('spot', voice, 'spot', False), ('water', water, 'home', False), ('echo', voice, 'home', True)]:
    parts = hear(src, PLACES[mics], echo)
    x = parts.sum(0)
    d, E = np.linalg.eigh(np.cov(x, bias=True))
    V = E / np.sqrt(d) @ E.T
    z = V @ (x - x.mean(1, keepdims=True))
    f = FastICA(whiten=False, fun='cube', w_init=np.eye(2), tol=1e-6, max_iter=60).fit(z.T)
    cube, logcosh = whole(x, 'cube'), whole(x, 'logcosh')
    y = f.components_ @ z
    out['cases'][name] = {'x': six(x[:, AT]), 'turned': {'steps': int(f.n_iter_), 'y': six(y[:, AT]), 'left': left(f.components_ @ V, parts), 'pointed': six((y**4).mean(1) - 3)[0]},
                          'whole': {'y': six(cube[0][:, AT]), 'left': left(cube[1], parts), 'logcosh': left(logcosh[1], parts)}}
    print(name, {k: v for k, v in out['cases'][name]['turned'].items() if k != 'y'}, {k: v for k, v in out['cases'][name]['whole'].items() if k != 'y'})
pairs = [(a, b) for i, a in enumerate(WORDS) for b in WORDS[i + 1:]]
rest = {'cube': [], 'logcosh': []}
for a, b in pairs:
    for p in '123':
        for q in '123':
            if p != q:
                parts = hear([unit(sounds[a + p]), unit(sounds[b + q])], PLACES['home'])
                for fun in rest:
                    rest[fun].append(left(whole(parts.sum(0), fun)[1], parts))
out['pairs'] = {'n': len(rest['cube']), **{fun: int((np.array(v) < 0.05).sum()) for fun, v in rest.items()}}
print(out['pairs'])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
