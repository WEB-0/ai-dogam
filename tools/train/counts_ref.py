"""‘세어서 알아내기’ 묶음(TF-IDF, 토픽 모델, N-gram)의 계산을 견줄 기준값을 만든다 → tests/counts.ref.json

    OMP_NUM_THREADS=1 python tools/train/counts_ref.py

화면의 코드와 따로 짠 것이다. 낱말 나누기부터 여기서 다시 하고, 셈은 scikit-learn 에 맡긴다.
이야기 묶음(src/worlds/story/corpus.ts)이나 낱말 목록(vocab.json)이 바뀌면 다시 돌려야 한다.
"""
import json, math, pathlib, re
from collections import Counter, defaultdict
import numpy as np
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = [json.loads(m) for m in re.findall(r'^\t(\[\d+,".*"\]),?$', (ROOT / 'src/worlds/story/corpus.ts').read_text(), re.M)]
FILE = json.loads((ROOT / 'src/worlds/story/vocab.json').read_text())
ID = {p: i for i, p in enumerate(FILE['pieces'])}
SAME = {'##은': '##는', '##이': '##가', '##을': '##를', '##과': '##와', '##으로': '##로', '##이었다': '##였다'}
assert len(RAW) == 200


def cut(w, glue=False):
    """어절을 아는 조각으로 나눈다. 긴 조각부터 맞춰 보고 막히면 되돌아온다"""
    if not w: return []
    for n in range(len(w), 0, -1):
        p = ('##' if glue else '') + w[:n]
        if p in ID:
            rest = cut(w[n:], True)
            if rest is not None: return [p] + rest
    return None


def pieces(text):
    out = []
    for w in text.split():
        got = cut(w)
        for i in range(1, len(w)):
            if got is not None: break
            tail = cut(w[i:], True)
            if tail is not None: got = ['?' + w[:i]] + tail
        out += got if got is not None else ['?' + w]
    return out


kind = lambda p: FILE['kinds'][FILE['kind'][ID[p]]] if p in ID else '모름'
words = lambda text: [SAME.get(p, p) for p in pieces(text) if kind(p) != '부호']
R = lambda v: round(float(v), 9)
ref = {'chars': sum(len(r[3]) for r in RAW)}

# ── TF-IDF ───────────────────────────────────────────────
docs, same = [words(r[3]) for r in RAW], dict(analyzer=lambda d: d)
bare = TfidfVectorizer(**same, smooth_idf=False, norm=None).fit(docs)        # 횟수 × (ln(글 수 / 나온 글 수) + 1)
seen = CountVectorizer(**same, vocabulary=bare.vocabulary_)
usual = TfidfVectorizer(**same).fit(docs)                                     # 기본값: 더하기 1, 길이를 1로 맞춤
C, names = seen.transform(docs).toarray(), bare.get_feature_names_out()
plain = lambda d: bare.transform(d).toarray() - seen.transform(d).toarray()   # 뒤의 +1 을 빼면 횟수 × ln(글 수 / 나온 글 수)
P = plain(docs)
top = lambda q, D, n=6: [[int(i), R(s)] for i, s in sorted(enumerate(cosine_similarity(q, D)[0]), key=lambda t: (-t[1], t[0]))[:n]]
ref['tfidf'] = {
    'words': len(names), 'tokens': int(C.sum()),
    'story': {str(i): {names[j]: [int(C[i, j]), R(P[i, j]), R(usual.transform([docs[i]])[0, usual.vocabulary_[names[j]]])] for j in np.flatnonzero(C[i])} for i in (0, 48, 94, 157)},
    'search': {q: {'count': top(seen.transform([words(q)]), C), 'plain': top(plain([words(q)]), P), 'sklearn': top(usual.transform([words(q)]), usual.transform(docs))}
               for q in ('달리기에서 누가 이겼을까', '할머니 생일 선물', '개가 낮잠을 잔다', '별을 세다가 잠이 들었다', '도서관에서 책을 빌렸다')},
}

if __name__ == '__main__':
    path = ROOT / 'tests/counts.ref.json'
    path.write_text(json.dumps(ref, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(path, path.stat().st_size // 1024, 'KB', {k: v for k, v in ref['tfidf'].items() if k in ('words', 'tokens')})
    for q, v in ref['tfidf']['search'].items(): print(q, {k: [(i, round(s, 3), RAW[i][1]) for i, s in t[:4]] for k, t in v.items()})
