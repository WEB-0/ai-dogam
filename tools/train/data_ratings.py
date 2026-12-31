"""실제 독자들의 책 별점에서 24명 × 16권짜리 꽉 찬 표를 뽑고, 40%를 가린다.

    python -I tools/train/data_ratings.py <받은 ratings.csv> <프로젝트의 src/data>

자료: goodbooks-10k (Zygmunt Zając 2017), CC BY-SA 4.0 — 저장소의 LICENSE 파일에서 확인했다. 줄여 만든 표도 같은 조건을 따른다.
받은 곳: https://raw.githubusercontent.com/zygmuntz/goodbooks-10k/master/ratings.csv (72 MB, 별점 5,976,479개)

뽑는 법
  1. 네 묶음에서 네 권씩, 많이 읽힌 책 16권을 정한다 (함께 읽은 독자가 많고 묶음마다 취향이 갈리는 책).
  2. 16권에 모두 별점을 매긴 독자 57명 가운데 별점이 거의 한결같은 사람(표준편차 0.6 미만) 5명을 뺀다.
  3. 남은 52명에서 24명을 무작위로 뽑고, 384칸 가운데 154칸(40%)을 무작위로 가린다. 독자마다 7칸, 책마다 11칸은 남긴다.
  씨앗 0–119 를 모두 돌려 '행렬 분해로 줄어든 오차'가 중앙값(0.171)에 가장 가까운 99번을 골랐다. 결과가 좋은 것을 고른 것이 아니다.
"""
import hashlib, pathlib, sys
import numpy as np

SHA = '1ee8a97172bd6d97147a30d9cfb3029ac240bd27ba2aa9365981c051c65113f8'
SEED, CLEAR = 99, .6
# 번호, 제목, 짧은 제목, 지은이, 처음 나온 해
BOOKS = [
    (2, '해리 포터와 마법사의 돌', '마법사의 돌', 'J. K. 롤링', 1997), (23, '해리 포터와 비밀의 방', '비밀의 방', 'J. K. 롤링', 1998),
    (18, '해리 포터와 아즈카반의 죄수', '아즈카반', 'J. K. 롤링', 1999), (24, '해리 포터와 불의 잔', '불의 잔', 'J. K. 롤링', 2000),
    (3, '트와일라잇', '트와일라잇', '스테프니 메이어', 2005), (49, '뉴문', '뉴문', '스테프니 메이어', 2006),
    (52, '이클립스', '이클립스', '스테프니 메이어', 2007), (56, '브레이킹 던', '브레이킹 던', '스테프니 메이어', 2008),
    (10, '오만과 편견', '오만과 편견', '제인 오스틴', 1813), (43, '제인 에어', '제인 에어', '샬럿 브론테', 1847),
    (42, '작은 아씨들', '작은 아씨들', '루이자 메이 올컷', 1868), (76, '이성과 감성', '이성과 감성', '제인 오스틴', 1811),
    (13, '1984', '1984', '조지 오웰', 1949), (14, '동물농장', '동물농장', '조지 오웰', 1945),
    (28, '파리대왕', '파리대왕', '윌리엄 골딩', 1954), (48, '화씨 451', '화씨 451', '레이 브래드버리', 1953),
]


def pick(C, seed):
    """24명과 가릴 칸을 뽑는다"""
    rg = np.random.default_rng(seed)
    t = C[rg.permutation(len(C))[:24]]
    while True:
        h = np.zeros(384, bool)
        h[rg.permutation(384)[:154]] = True
        h = h.reshape(24, 16)
        if ((~h).sum(1) >= 7).all() and ((~h).sum(0) >= 11).all():
            return t, h


def rmse(p, t, h):
    return float(np.sqrt(((np.clip(p, 1, 5) - t)[h] ** 2).mean()))


def factor(t, o, k, lam, it=60, soft=3.):
    """별점 ≈ 전체 평균 + 독자 버릇 + 책 인기 + p·q. 번갈아 푸는 최소제곱. k 가 0 이면 앞의 셋만"""
    rg = np.random.default_rng(0)
    n, m = t.shape
    mu, bu, bi = t[o].mean(), np.zeros(n), np.zeros(m)
    P, Q, I = rg.normal(0, .1, (n, k)), rg.normal(0, .1, (m, k)), np.eye(k)
    for _ in range(it):
        E = t - mu - P @ Q.T
        bu = (o * (E - bi)).sum(1) / (o.sum(1) + soft)
        bi = (o * (E - bu[:, None])).sum(0) / (o.sum(0) + soft)
        if not k:
            continue
        E = t - mu - bu[:, None] - bi
        for a in range(n):
            q = Q[o[a]]
            P[a] = np.linalg.solve(q.T @ q + lam * I, q.T @ E[a, o[a]])
        for i in range(m):
            p = P[o[:, i]]
            Q[i] = np.linalg.solve(p.T @ p + lam * I, p.T @ E[o[:, i], i])
    return mu + bu[:, None] + bi + P @ Q.T, P, Q


def main():
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    h = hashlib.sha256()
    with src.open('rb') as f:
        while b := f.read(1 << 22):
            h.update(b)
    assert h.hexdigest() == SHA, '원본이 다르다'
    R = np.loadtxt(src, delimiter=',', skiprows=1, dtype=np.int32)
    ids = [b[0] for b in BOOKS]
    S = R[np.isin(R[:, 1], ids)]
    T = np.zeros((R[:, 0].max() + 1, 16), np.int8)
    T[S[:, 0], [ids.index(b) for b in S[:, 1]]] = S[:, 2]
    T = T[(T > 0).all(1)].astype(float)
    C = T[T.std(1) >= CLEAR]
    print(f'전체 별점 {len(R):,}개, 16권을 모두 읽은 독자 {len(T)}명, 한결같은 사람을 빼면 {len(C)}명')
    t, h = pick(C, SEED)
    o = ~h
    book = np.broadcast_to((t * o).sum(0) / o.sum(0), t.shape)
    bias = factor(t, o, 0, 0)[0]
    res = {k: factor(t, o, k, 2.) for k in (1, 2, 3)}
    chk = {'bookMean': rmse(book, t, h), 'bias': rmse(bias, t, h), **{f'k{k}': rmse(r[0], t, h) for k, r in res.items()}}
    print({k: round(v, 4) for k, v in chk.items()}, '평균 별점', round(t.mean(), 4), '보이는 평균', round(t[o].mean(), 4), '별점마다', np.bincount(t.astype(int).ravel())[1:].tolist())
    U, s, V = np.linalg.svd(res[2][1] @ res[2][2].T, full_matrices=False)
    for i, b in enumerate(BOOKS):
        print(f'  {V[0, i] * s[0] ** .5:+.2f} {V[1, i] * s[1] ** .5:+.2f}  {b[1]}')

    books = '\n'.join(f"\t{{ title: '{a}', short: '{b}', author: '{c}', year: {y}, group: {i // 4} }}," for i, (_, a, b, c, y) in enumerate(BOOKS))
    table = ',\n\t'.join(', '.join(f"'{''.join(str(int(v)) for v in r)}'" for r in t[i:i + 6]) for i in range(0, 24, 6))
    cover = ',\n\t'.join(', '.join("'" + ''.join('·' if v else '#' for v in r) + "'" for r in h[i:i + 6]) for i in range(0, 24, 6))
    (out / 'ratings.ts').write_text(f'''/*
  독자 24명이 책 16권에 매긴 진짜 별점(1–5)과, 그 가운데 40%를 가린 표. 지어낸 값이 아니다.
  goodbooks-10k (Zygmunt Zając 2017), CC BY-SA 4.0. 여기 줄여 놓은 표도 CC BY-SA 4.0 을 따른다.
  https://github.com/zygmuntz/goodbooks-10k
  tools/train/data_ratings.py 가 만든 파일이다. 손으로 고치지 않는다.

  독자 53,424명이 책 1만 권에 매긴 별점 5,976,479개에서, 16권에 모두 별점을 매긴 독자 {len(T)}명을 찾고 별점이 거의 한결같은 {len(T) - len(C)}명을 뺀 뒤 24명을 무작위로 뽑았다.
  원래 다 채워진 표에서 384칸 가운데 154칸을 일부러 가렸으므로, 예측이 맞았는지 진짜 별점과 견줄 수 있다. 독자의 이름이나 번호는 싣지 않았다.
*/
export const RATING_SOURCE = '독자 24명의 책 별점 (goodbooks-10k에서 뽑음, CC BY-SA 4.0)';
export const BOOK_GROUPS = ['해리 포터', '트와일라잇', '19세기 소설', '사회 비판 소설'] as const;
export interface Book {{ title: string; /** 좁은 칸에 쓰는 이름 */ short: string; author: string; year: number; /** BOOK_GROUPS 의 번호 */ group: 0 | 1 | 2 | 3 }}
export const BOOKS: readonly Book[] = [
{books}
];

/* 한 사람에 한 줄. 글자 16개가 BOOKS 차례의 별점 */
const TRUE = [
	{table}
];
/* 가린 칸은 · 보이는 칸은 # */
const COVER = [
	{cover}
];
/** 진짜 별점. RATINGS[독자][책] 은 1…5. 가린 칸의 정답도 들어 있다 */
export const RATINGS: readonly (readonly number[])[] = TRUE.map((r) => [...r].map(Number));
/** 화면에 보여 줄 칸인가. 230칸이 참이고 154칸이 거짓. 독자마다 7칸, 책마다 11칸 이상 보인다 */
export const SHOWN: readonly (readonly boolean[])[] = COVER.map((r) => [...r].map((c) => c === '#'));

/** 가린 154칸을 맞힌 오차(제곱 평균의 제곱근, 예측은 1…5로 자름). 계산이 맞는지 견주어 보는 기준값 */
export const RATING_CHECK = {{
	/** 보이는 별점만으로 낸 책마다의 평균 */
	bookMean: {chk['bookMean']:.4f},
	/** 전체 평균 + 독자 버릇 + 책 인기 (버릇과 인기는 '합 ÷ (개수 + 3)' 으로 줄여 잡음) */
	bias: {chk['bias']:.4f},
	/** 위에 숨은 취향 k개를 더한 행렬 분해. 번갈아 최소제곱 60번, 벌점 2 */
	factors: {{ 1: {chk['k1']:.4f}, 2: {chk['k2']:.4f}, 3: {chk['k3']:.4f} }}
}} as const;
''')
    print('ratings.ts', (out / 'ratings.ts').stat().st_size)


if __name__ == '__main__':
    main()
