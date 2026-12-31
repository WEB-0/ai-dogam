"""처음 보는 낱말을 조각으로 셈할 때 쓸 글자 조각을 더 뽑아 src/sims/fasttext/more.json 에 넣고, 시험 낱말로 성적을 잰다.

    python -I tools/train/fasttext.py <ko_core_news_md-3.8.0-py3-none-any.whl> <wordfreq-3.1.1-py3-none-any.whl>

worlds/words/pieces.json 에는 그 폴더의 낱말에서 나온 조각만 있어, 읽는 사람이 아무 말이나 치면 빠지는 조각이 많다.
한국어 낱말 빈도 목록(wordfreq)에서 자주 나오는 조각을 골라 보탠다. 빈도 목록은 고르는 데만 쓰고 싣지 않는다.
벡터의 출처와 라이선스, 64차원으로 줄이는 방법은 words.py 와 같다.
"""
import base64, collections, gzip, json, pathlib, re, struct, sys, zipfile
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import numpy as np
from export_weights import unpacked
import words as W

MORE = 5000
OUT = HERE.parent.parent / 'src/sims/fasttext'
# 읽는 사람이 쳐 볼 만한 말. 이 말들의 조각은 빠짐없이 싣는다
LIKELY = (HERE / 'fasttext_likely.txt').read_text().split()
# 시험 낱말 (배운 559개에 없는 말). 뒤에 적은 것은 뜻으로 볼 때 옳은 갈래. 결과를 보기 전에 정했다
TEST = json.loads((OUT / 'test.json').read_text())


def freq(whl):
    """자주 나오는 차례의 한국어 낱말. wordfreq 의 cBpack(msgpack) 을 직접 읽는다"""
    z = zipfile.ZipFile(whl); names = [n for n in z.namelist() if re.search(r'(large|small)_ko\.msgpack\.gz$', n)]
    b = gzip.decompress(z.read(sorted(names)[0])); out = []; i = 0
    while i < len(b):  # 글자열만 차례대로 꺼낸다
        c = b[i]
        if 0xa0 <= c <= 0xbf: n = c & 31; i += 1
        elif c == 0xd9: n = b[i + 1]; i += 2
        else: i += 1; continue
        s = b[i:i + n]; i += n
        try: s = s.decode()
        except UnicodeDecodeError: continue
        if re.fullmatch('[가-힣]{2,6}', s): out.append(s)
    return out


def pack4(A):
    """줄마다 가장 큰 값을 1바이트로, 나머지는 4비트로 담는다. src/sims/fasttext/algo.ts 의 open4 가 푼다"""
    top = np.abs(A).max(1); e = np.ceil(np.log2(top) * 16).clip(0, 255); q = np.round(A / 2 ** (e / 16)[:, None] * 7).astype(int) + 8
    raw = np.concatenate([e.astype(np.uint8)[:, None], (q[:, ::2] << 4 | q[:, 1::2]).astype(np.uint8)], 1)
    return base64.b64encode(raw.tobytes()).decode(), (q - 8) / 7 * 2 ** (e / 16)[:, None]


def main(whl, wf):
    T = W.Table(whl); X = W.unit(np.stack([T.word(w) for w in W.WORDS]).astype(np.float64))
    m = X.mean(0); m /= np.linalg.norm(m)
    V = np.linalg.svd(W.unit(X - np.outer(X @ m, m)), full_matrices=False)[2][:W.DIM]; V *= np.sign(V[np.arange(W.DIM), np.abs(V).argmax(1)])[:, None]
    down = lambda x: (x - (x @ m)[..., None] * m) @ V.T
    old = json.loads((W.OUT / 'pieces.json').read_text()); have = dict(zip(old['grams'], unpacked({'v': old['vec']})['v'].astype(np.float64)))
    gap = max(np.abs(down(T.piece(g).astype(np.float64)) - have[g]).max() for g in list(have)[::50]); assert gap < 0.51 * old['vec']['scale'], gap
    P = W.unit(unpacked({'v': json.loads((W.OUT / 'vectors.json').read_text())['vec']})['v'].astype(np.float64))

    need = list(dict.fromkeys(g for w in [*TEST, *LIKELY] for g in W.grams(w)[1:] if g not in have))
    score = collections.Counter()
    F = freq(wf); print('빈도 목록의 낱말', len(F), F[:12])
    for r, w in enumerate(F[:40000]):
        for g in set(W.grams(w)[1:]):
            if g not in have: score[g] += (r + 200) ** -0.45
    more = need + [g for g, _ in score.most_common() if g not in set(need)][:MORE - len(need)]
    A = down(np.stack([T.piece(g) for g in more]).astype(np.float64)); data, back = pack4(A); print('4비트로 담기 전후의 코사인 최소', round(float((W.unit(A) * W.unit(back)).sum(1).min()), 4))
    if '--dry' not in sys.argv: (OUT / 'more.json').write_text(json.dumps({'grams': ' '.join(more), 'vec': data}, ensure_ascii=False, separators=(',', ':')))
    table = {**have, **dict(zip(more, back))}
    seen = [np.mean([g in table for g in W.grams(w)[1:]]) for w in F[:5000] if w not in W.IX]
    print(f'보탠 조각 {len(more)}개(시험 낱말에서 {len(need)}개). 흔한 낱말 5천 개의 조각 가운데 표에 있는 몫 {np.mean(seen):.2f}, 모두 있는 낱말 {np.mean([s == 1 for s in seen]):.2f}')

    KIND = np.array(W.KIND); hit = collections.defaultdict(list)
    for w, (kind, want) in TEST.items():
        row = []
        for lo, hi in ((2, 3), (2, 2), (3, 3)):
            v = W.unit(np.sum([table[g] for g in W.grams(w, lo, hi)[1:]], 0)); o = np.argsort(-(P @ v))[:5]; row.append((o, (P @ v)[o]))
        ok = [KIND[r[0][0]] in want for r in row]; full = W.unit(np.mean([T.piece(g) for g in W.grams(w)[1:]], 0).astype(np.float64)); f = KIND[np.argmax(W.unit(X) @ full)] in want
        hit[kind].append(ok + [any(KIND[j] in want for j in row[0][0][:3]), f])
        print(kind, w, 'O' if ok[0] else '-', ' '.join(f'{W.WORDS[j]}{c:.2f}' for j, c in zip(*row[0])))
    for k, h in [*hit.items(), ('모두', [x for h in hit.values() for x in h])]: print(k, len(h), '1위 갈래 맞음: 2–3글자 {:.2f} / 2글자 {:.2f} / 3글자 {:.2f} · 3위 안 {:.2f} · 300차원 {:.2f}'.format(*np.mean(h, 0)))


if __name__ == '__main__': main(*[a for a in sys.argv[1:] if not a.startswith('--')])
