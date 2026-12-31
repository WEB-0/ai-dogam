"""토픽 모델 편의 계산을 견줄 기준값을 만든다 → tests/topic-model.ref.json

    OMP_NUM_THREADS=1 python tools/train/topic_ref.py

화면의 코드와 따로 짠 것이다. 낱말 나누기는 counts_ref.py 의 것을 쓴다.
 1. 낱말 아홉 개짜리 작은 묶음에서 나누는 방법 512가지를 모두 따져, 낱말 둘이 한 묶음에 들 정확한 확률을 구한다
 2. 화면과 같은 60편을 scikit-learn 의 LDA(변분 베이즈)로 푼다. 스무 번 가운데 가장 잘 맞는 것을 고른다
 3. 깁스 표집을 파이썬으로 따로 짜고, 사이트와 같은 난수(src/kit/rng.ts)를 넣어 낱말마다 어느 묶음에 드는지 적는다
"""
import itertools, json, pathlib
import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.special import gammaln
from sklearn.decomposition import LatentDirichletAllocation
from sklearn.feature_extraction.text import CountVectorizer
from counts_ref import RAW, kind, words

A, B, PICK = 1.0, 0.2, [2, 6, 8]                     # 알파, 베타, 주제 번호(잃어버린 물건, 책, 꽃밭)
SKIP = {'조사', '부호', '이름', '사람', '가리킴', '이음', '꾸밈', '때', '수'}
R = lambda v: round(float(v), 6)

# ── 1. 모두 따져 보기 ─────────────────────────────────────
tiny, K, V = [[0, 0, 1], [1, 2, 2], [0, 3, 3]], 2, 4
where = [(d, w) for d, doc in enumerate(tiny) for w in doc]


def joint(z):
    """낱말과 묶음이 함께 이렇게 나올 확률의 로그 (Griffiths & Steyvers 2004 의 식 2, 3)"""
    dk, kw = np.zeros((len(tiny), K)), np.zeros((K, V))
    for (d, w), k in zip(where, z): dk[d, k] += 1; kw[k, w] += 1
    return (gammaln(dk + A).sum() - gammaln(dk.sum(1) + K * A).sum() + gammaln(kw + B).sum() - gammaln(kw.sum(1) + V * B).sum())


states = np.array(list(itertools.product(range(K), repeat=len(where))))
p = np.array([joint(z) for z in states]); p = np.exp(p - p.max()); p /= p.sum()
pairs = [[R(p[states[:, i] == states[:, j]].sum()) for j in range(len(where))] for i in range(len(where))]

# ── 2. scikit-learn ──────────────────────────────────────
ids = [i for i, r in enumerate(RAW) if r[0] in PICK]
docs = [[w for w in words(RAW[i][3]) if kind(w) not in SKIP] for i in ids]
truth = np.array([PICK.index(RAW[i][0]) for i in ids])
cv = CountVectorizer(analyzer=lambda d: d).fit(docs); X = cv.transform(docs); names = cv.get_feature_names_out()


def hit(main, k=3):
    t = np.zeros((k, 3)); np.add.at(t, (main, truth), 1); r, c = linear_sum_assignment(-t); return int(t[r, c].sum())


fits = []
for seed in range(20):
    m = LatentDirichletAllocation(3, doc_topic_prior=A, topic_word_prior=B, max_iter=300, random_state=seed).fit(X)
    fits.append((m.perplexity(X), seed, m))
best = min(fits, key=lambda f: f[0])[2]
main = best.transform(X).argmax(1)

# ── 3. 따로 짠 깁스 표집 ──────────────────────────────────
D = [[cv.vocabulary_[w] for w in d] for d in docs]; n, W, M = sum(map(len, D)), len(names), 0xffffffff


def draws(seed):
    """src/kit/rng.ts 의 next() 와 같은 수를 차례로 내놓는다"""
    a, mul = (seed * 2654435761) & M, lambda x, y: (x * y) & M
    while True:
        a = (a + 0x6d2b79f5) & M; t = mul(a ^ (a >> 15), a | 1); t ^= (t + mul(t ^ (t >> 7), t | 61)) & M
        yield (t ^ (t >> 14)) / 2 ** 32


def gibbs(seed, k, sweeps=120):
    r = draws(seed); z = [[int(next(r) * k) for _ in d] for d in D]
    nd = [[z_.count(q) for q in range(k)] for z_ in z]; nw = [[0] * W for _ in range(k)]; nk = [0] * k
    for d, z_ in zip(D, z):
        for w, q in zip(d, z_): nw[q][w] += 1; nk[q] += 1
    for _ in range(sweeps):
        for i, d in enumerate(D):
            for j, w in enumerate(d):
                q = z[i][j]; nd[i][q] -= 1; nw[q][w] -= 1; nk[q] -= 1
                pile = list(itertools.accumulate((nd[i][q] + A) * (nw[q][w] + B) / (nk[q] + W * B) for q in range(k)))
                u = next(r) * pile[-1]; q = next((q for q in range(k - 1) if pile[q] > u), k - 1)
                z[i][j] = q; nd[i][q] += 1; nw[q][w] += 1; nk[q] += 1
    return ''.join(str(q) for z_ in z for q in z_)


if __name__ == '__main__':
    ref = {
        'words': n, 'kinds': W, 'lengths': [len(d) for d in docs], 'ids': ids,
        'tiny': {'docs': tiny, 'pairs': pairs},
        'sklearn': {'hit': hit(main), 'main': main.tolist(), 'heads': [[names[j] for j in c.argsort()[::-1][:8]] for c in best.components_], 'hits': sorted(hit(m.transform(X).argmax(1)) for *_, m in fits)},
        'gibbs': [{'K': k, 'seed': s, 'at': gibbs(s, k)} for k, s in ((3, 1), (3, 7), (2, 5), (5, 65))],
    }
    path = pathlib.Path(__file__).resolve().parents[2] / 'tests/topic-model.ref.json'
    path.write_text(json.dumps(ref, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(ref['words'], ref['kinds'], ref['sklearn']['hit'], ref['sklearn']['hits']); [print(' ', ' '.join(h)) for h in ref['sklearn']['heads']]
