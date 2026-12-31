"""N-gram 언어 모델의 셈을 견줄 기준값을 만든다 → tests/n-gram.ref.json

    OMP_NUM_THREADS=1 python tools/train/ngram_ref.py

화면의 코드와 따로 짠 것이다. n-gram 은 scikit-learn 의 CountVectorizer 로 세고, 앞말 줄이기와 베낀 구간 찾기는 여기서 다시 짰다.
이야기 묶음(src/worlds/story/corpus.ts)이나 낱말 목록(vocab.json)이 바뀌면 다시 돌려야 한다.
"""
import json, random
from collections import Counter, defaultdict
from sklearn.feature_extraction.text import CountVectorizer
from counts_ref import RAW, ROOT, pieces

BOS, EOS, LEAST, ROOM = '<처음>', '<끝>', 10, 48
learned = [[BOS, *pieces(r[3]), EOS] for r in RAW if r[2]]
kept = [[BOS, *pieces(r[3]), EOS] for r in RAW if not r[2]]
ref = {'texts': len(learned), 'words': sum(len(d) - 1 for d in learned), 'n': {}}

# ── 세기: 앞말 k 낱말과 다음 낱말을 더한 n-gram ─────────────────────
same = lambda d: d
after = [defaultdict(Counter) for _ in range(5)]          # after[k][앞말] = 다음 낱말의 횟수
for n in range(1, 6):
    cv = CountVectorizer(tokenizer=same, preprocessor=same, token_pattern=None, lowercase=False, ngram_range=(n, n)).fit(learned)
    sums = cv.transform(learned).sum(axis=0).A1
    table = {g: int(sums[i]) for g, i in cv.vocabulary_.items() if g != BOS}
    for g, c in table.items():
        *h, w = g.split(' ')
        after[n - 1][tuple(h)][w] = c
    pick = random.Random(n).sample(sorted(after[n - 1]), min(40, len(after[n - 1])))
    ref['n'][n] = {'kinds': len(table), 'sum': sum(table.values()), 'fronts': len(after[n - 1]), 'only': sum(len(c) == 1 for c in after[n - 1].values()),
                   'pick': [[list(h), dict(sorted(after[n - 1][h].items()))] for h in pick]}

# ── 처음 보는 글 맞히기: 가장 많이 온 낱말. 같은 수면 배운 글에서 먼저 나온 것 ─────
first = {}
for d in learned:
    for k in range(5):
        for i in range(max(1, k), len(d)): first.setdefault((k, tuple(d[i - k:i]), d[i]), len(first))
def back(h, n):
    k = min(n - 1, len(h))
    while k and tuple(h[len(h) - k:]) not in after[k]: k -= 1
    return k, after[k][tuple(h[len(h) - k:])]
for n in range(1, 6):
    hit = cut = 0
    for d in kept:
        for i in range(1, len(d)):
            k, c = back(d[:i], n); h = tuple(d[i - k:i])
            hit += min(c, key=lambda w: (-c[w], first[k, h, w])) == d[i]
            cut += k < min(n - 1, i)
    ref['n'][n].update(hit=hit, back=cut, all=sum(len(d) - 1 for d in kept))

# ── 쓰기와 베낀 구간: 열 낱말짜리 창이 배운 글에 그대로 있으면 그 창에 든 낱말은 모두 베낀 것 ──
windows = {tuple(d[i:i + LEAST]) for d in learned for i in range(1, len(d) - LEAST)}
def copied(t):
    mark = [False] * len(t)
    for i in range(len(t) - LEAST + 1):
        if tuple(t[i:i + LEAST]) in windows: mark[i:i + LEAST] = [True] * LEAST
    return mark
for n in range(1, 6):
    r, made, old, keep = random.Random(100 + n), 0, 0, []
    for s in range(3000):
        t = [BOS]
        while len(t) < 1 + ROOM and t[-1] != EOS:
            c = back(t, n)[1]; t += r.choices(list(c), list(c.values()))
        body = [w for w in t[1:] if w != EOS]; m = copied(body)
        made += len(body); old += sum(m)
        if s < 12: keep.append([body, ''.join('x' if v else '.' for v in m)])
    ref['n'][n].update(copy=round(old / made, 4), wrote=keep)

path = ROOT / 'tests/n-gram.ref.json'
path.write_text(json.dumps(ref, ensure_ascii=False, separators=(',', ':')) + '\n')
print(path, path.stat().st_size // 1024, 'KB', ref['texts'], ref['words'])
for n, v in ref['n'].items(): print(n, {k: v[k] for k in ('kinds', 'sum', 'fronts', 'only', 'hit', 'back', 'all', 'copy')})
