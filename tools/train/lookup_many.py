"""벡터 검색(HNSW) 쪽에 쓰는 안내문 1,000장과 물음 200개를 짓고, 글자 조각을 세어 숫자 128개짜리 벡터와 2차원 지도로 바꾼다.

    python tools/train/lookup_many.py            # src/sims/hnsw/notes.json 을 쓴다

안내문은 장소 40곳 × 안내 25가지. 글을 한 글자와 두 글자씩 잘라 세고(TF-IDF), 잘린 특잇값 분해로 128칸만 남겨 길이를 1로 맞춘다.
지도는 안내문 벡터를 t-SNE 로 편 뒤 겹치지 않게 벌려 놓은 것이고, 물음은 벡터가 가장 가까운 안내문 곁에 놓았다. 모두 지어낸 글이다(CC0).
"""
import base64, json, pathlib, random, sys
import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.manifold import TSNE

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/sims/hnsw/notes.json'
FIX = ROOT / 'tests/fixtures/notes-128.bin'   # 8비트로 줄인 벡터 1,200개. 시험과 lookup_deep.mts 가 읽는다
DIM, WIDE = 128, 1.75
PLACES = '''도서관 수영장 박물관 체육관 식물원 천문대 미술관 눈썰매장 목욕탕 영화관 과학관 동물원 공연장 장난감방 공구방 악기방 캠핑장 우체국 보건소 주민센터
    경로당 어린이집 유치원 초등학교 중학교 고등학교 기차역 버스터미널 약국 빵집 서점 문구점 꽃집 미용실 세탁소 시장 텃밭 낚시터 전망대 목장'''.split()
# 제목 | 본문({v} 는 숫자) | 숫자의 범위와 간격 | 물음 ({은} 같은 조사는 받침에 맞춘다)
TOPICS = [q.split(' | ') for q in '''이용 시간 | 오전 9시에 열고 오후 {v}시에 닫습니다. | 4 10 1 | {p}{은} 몇 시에 닫나요?
요금 | 어른은 {v}원이고 어린이는 반값입니다. | 1000 9000 500 | {p} 어른 요금은 얼마인가요?
쉬는 날 | 매달 {v}일에는 문을 열지 않습니다. | 1 28 1 | {p}{은} 언제 쉬나요?
찾아오는 길 | 버스 {v}번을 타고 종점에서 내리세요. | 2 60 1 | {p}까지 어떤 버스를 타고 가나요?
주차 | 뒤편 마당에 차 {v}대를 댈 수 있습니다. | 5 90 5 | {p}에 차를 댈 곳이 있나요?
전화번호 | 궁금한 것은 내선 {v}번으로 물어보세요. | 100 990 10 | {p} 전화는 몇 번인가요?
예약 | 가기 {v}일 전까지 이름을 적어 두세요. | 1 14 1 | {p}{은} 미리 예약해야 하나요?
잃어버린 물건 | 주운 물건은 {v}일 동안 맡아 둡니다. | 5 60 5 | {p}에서 우산을 잃어버렸는데 어디에 물어보나요?
반려동물 | 목줄을 맨 강아지는 {v}마리까지 함께 들어갑니다. | 1 3 1 | {p}에 강아지를 데려가도 되나요?
사진 찍기 | 삼각대 없이 {v}장까지 찍어도 됩니다. | 10 90 10 | {p}에서 사진을 찍어도 되나요?
먹을거리 | 도시락은 {v}층 쉼터에서만 먹습니다. | 1 4 1 | {p}에서 도시락을 먹어도 되나요?
단체 손님 | {v}명이 넘으면 두 모둠으로 나누어 들어갑니다. | 10 50 5 | {p}에 반 친구들이 다 같이 가도 되나요?
봉사 활동 | 토요일마다 청소를 도울 사람 {v}명을 찾습니다. | 2 12 1 | {p}에서 봉사 활동을 할 수 있나요?
공사 | 지붕을 고치느라 {v}주 동안 앞문을 닫습니다. | 1 9 1 | {p} 공사는 언제 끝나나요?
깎아 주는 날 | 생일인 사람은 표를 {v}퍼센트 싸게 삽니다. | 10 50 10 | {p}에서 생일에 표를 깎아 주나요?
회원 가입 | 한 해 {v}원을 내면 회원증을 드립니다. | 5000 30000 1000 | {p} 회원이 되려면 어떻게 하나요?
화장실 | 계단 옆과 {v}층 끝에 있습니다. | 1 4 1 | {p} 화장실은 어디에 있나요?
승강기 | 한 번에 {v}명까지 탑니다. 휠체어가 먼저입니다. | 6 20 1 | {p}에 승강기가 있나요?
무선 인터넷 | 비밀번호는 {v}이고 달마다 바뀝니다. | 1000 9900 10 | {p} 무선 인터넷 비밀번호가 무엇인가요?
불이 났을 때 | 종이 울리면 {v}번 문으로 천천히 나가세요. | 1 6 1 | {p}에 불이 나면 어디로 나가나요?
여름 잔치 | 8월 {v}일 저녁에 마당에서 노래자랑을 엽니다. | 1 30 1 | {p} 여름 잔치는 언제 하나요?
배움 교실 | 수채화 교실에 {v}명을 새로 받습니다. | 8 30 1 | {p}에서 그림을 배울 수 있나요?
일할 사람 | 하루 {v}시간 일할 사람을 구합니다. | 3 8 1 | {p}에서 일할 사람을 구하나요?
물품 보관함 | 열쇠 달린 칸을 {v}시간까지 씁니다. | 2 12 1 | {p}에 가방을 맡길 수 있나요?
겨울 채비 | 눈이 {v}센티미터 넘게 오면 문을 늦게 엽니다. | 3 30 1 | {p}{은} 눈이 많이 와도 여나요?'''.split('\n')]
PAIR = {'은': '는', '이': '가', '을': '를', '과': '와'}


def has(w): return (ord(w[-1]) - 0xAC00) % 28 > 0


def build(seed=5):
    r = random.Random(seed); notes = []; ids = [(p, t) for p in range(len(PLACES)) for t in range(len(TOPICS))]; r.shuffle(ids)
    for p, t in ids:
        a, b, s = map(int, TOPICS[t][2].split()); notes.append((p, t, r.randrange(a, b + 1, s)))
    text = [f'{PLACES[p]} {TOPICS[t][0]}: {TOPICS[t][1].format(v=v)}' for p, t, v in notes]
    asks = r.sample(range(1000), 200); q = []
    for i in asks:
        p, t, _ = notes[i]; w = PLACES[p]; q.append(TOPICS[t][3].format(p=w, 은='은' if has(w) else '는'))
    return notes, text, asks, q


def embed(text, q, dim=DIM):
    V = TfidfVectorizer(analyzer='char_wb', ngram_range=(1, 2), sublinear_tf=True); X = V.fit_transform(text); S = TruncatedSVD(dim, random_state=0, n_iter=10); A = S.fit_transform(X); B = S.transform(V.transform(q))
    unit = lambda a: a / np.linalg.norm(a, axis=1, keepdims=True)
    return unit(A), unit(B), S.explained_variance_ratio_.sum(), X


def flatten(A, B, perplexity=30., gap=.027, seed=0):
    """안내문 1,000장을 t-SNE 로 펴고 가로 1.75, 세로 1 인 판에 맞춘다. 점이 겹치지 않게 gap 만큼 떨어질 때까지 조금씩 민다.
    물음은 벡터가 가장 가까운 안내문 바로 곁에 놓는다"""
    Y = TSNE(2, random_state=seed, init='pca', perplexity=perplexity).fit_transform(A.astype(np.float32)).astype(float)
    Y -= Y.min(0); Y /= Y.max(0); Y *= [WIDE - .26, .74]; Y += .13
    for k in range(600):
        d = Y[:, None] - Y[None]; r = np.sqrt((d ** 2).sum(-1)) + 1e-9; np.fill_diagonal(r, 9); f = np.clip(gap - r, 0, None) / r * .5
        Y = np.clip(Y + np.clip((f[..., None] * d).sum(1), -.008, .008), [.03, .03], [WIDE - .03, .97])
        if (gap - r).max() < gap * .1: break
    r = np.random.default_rng(seed); near = ((B[:, None] - A[None]) ** 2).sum(-1).argmin(1); t = r.uniform(0, 2 * np.pi, len(B)); s = r.uniform(.2, .42, len(B)) * gap
    return np.vstack([Y, np.clip(Y[near] + np.stack([np.cos(t), np.sin(t)], 1) * s[:, None], .02, [WIDE - .02, .98])])


if __name__ == '__main__':
    notes, text, asks, q = build(); A, B, kept, X = embed(text, q); a = np.array(asks)
    near = ((B[:, None] - A[None]) ** 2).sum(-1).argmin(1); print(f'남은 분산 {kept:.3f}, 조각 {X.shape[1]}가지, 물음의 짝을 첫째로 찾은 몫 {np.mean(near == a):.3f}')
    Y = flatten(A, B); on = ((Y[1000:, None] - Y[None, :1000]) ** 2).sum(-1).argmin(1); print('지도에서 가장 가까운 안내문이 짝인 몫', np.mean(on == a), '같은 갈래', np.mean([notes[i][1] == notes[j][1] for i, j in zip(on, a)]))
    top = float(max(np.abs(A).max(), np.abs(B).max())); v = np.clip(np.round(np.vstack([A, B]) / top * 127), -127, 127).astype('i1'); FIX.write_bytes(v.tobytes())
    d = dict(places=PLACES, topics=[t[:2] + t[3:] for t in TOPICS], notes=[list(n) for n in notes], asks=asks, xy=base64.b64encode(np.round(Y / WIDE * 32000).astype('<i2').tobytes()).decode())
    OUT.parent.mkdir(parents=True, exist_ok=True); OUT.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':'))); print(OUT, OUT.stat().st_size // 1024, 'KB', FIX, FIX.stat().st_size // 1024, 'KB')
