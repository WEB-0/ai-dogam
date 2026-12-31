"""71번 호프필드 네트워크의 바깥 기준. NumPy 로 따로 짠 것과 src/sims/hopfield/algo.ts 가 같은 답을 내는지 tests/hopfield.test.ts 가 견준다.

    OMP_NUM_THREADS=1 python tools/train/hopfield.py        # tests/hopfield.ref.json 을 쓴다 (1분쯤)
"""
import json, re
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SRC = (ROOT / 'src/sims/hopfield/algo.ts').read_text(encoding='utf-8')
LETTERS = np.array([[1 if c == '#' else -1 for c in rows.replace(' ', '')] for rows in re.findall(r"\['[ㄱ-ㅎ]', '([#. ]+)'\]", SRC)])
N, rng = 100, np.random.default_rng(0)
assert LETTERS.shape == (12, N)


def weights(X):
    W = X.T @ X
    np.fill_diagonal(W, 0)
    return W


def recall(W, s, orders):
    """orders 의 차례대로 칸을 살핀다. 한 바퀴 동안 아무 칸도 바뀌지 않으면 멈춘다"""
    s, n = s.copy(), 0
    for order in orders:
        before = n
        for i in order:
            if (W[i] @ s) * s[i] < 0:
                s[i], n = -s[i], n + 1
        if n == before:
            return s, n
    raise RuntimeError('멈추지 않았다')


energy = lambda W, s: -0.5 * (s @ W @ s)
bits = lambda s: ''.join('#' if v > 0 else '.' for v in s)
cases = []
for q in range(24):
    k = [3, 4, 5, 8][q % 4]
    W, s = weights(LETTERS[:k]), LETTERS[rng.integers(12)].copy()
    s[rng.permutation(N)[: rng.integers(5, 51)]] *= -1
    orders = [rng.permutation(N) for _ in range(12)]
    end, n = recall(W, s, orders)
    cases.append(dict(k=k, start=bits(s), orders=[o.tolist() for o in orders[:6]], end=bits(end), flips=n, h=(W @ s).tolist(), e0=energy(W, s), e1=energy(W, end)))


def capacity(m, alike, sets):
    ok = 0
    for _ in range(sets):
        X = LETTERS[rng.permutation(12)[:m]] if alike else rng.choice([-1, 1], (m, N))
        W = weights(X)
        for p in X:
            s = p.copy()
            s[rng.permutation(N)[:10]] *= -1
            while True:
                last = s.copy()
                for i in rng.permutation(N):
                    if (W[i] @ s) * s[i] < 0:
                        s[i] = -s[i]
                if (s == last).all():
                    break
            ok += (s == p).all()
    return ok / (sets * m)


ref = dict(
    numpy=np.__version__,
    letters={k: [energy(weights(LETTERS[:k]), p) for p in LETTERS[:k]] for k in range(1, 9)},
    w=weights(LETTERS[:3])[0].tolist(),
    cases=cases,
    alike={m: capacity(m, True, 3000 // m) for m in (3, 5, 8, 12)},
    random={m: capacity(m, False, 3000 // m) for m in (5, 10, 14, 20)},
)
(ROOT / 'tests/hopfield.ref.json').write_text(json.dumps(ref, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(ref['alike'], ref['random'])
