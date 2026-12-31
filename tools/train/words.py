"""한국어 낱말 벡터를 골라 줄여 src/worlds/words/ 에 넣는다.

    python -I tools/train/words.py <ko_core_news_md-3.8.0-py3-none-any.whl> [--keep-xy]

받는 곳  https://github.com/explosion/spacy-models/releases/download/ko_core_news_md-3.8.0/ko_core_news_md-3.8.0-py3-none-any.whl
만드는 것  vectors.json(낱말·2차원 자리·64차원 벡터), pieces.json(글자 조각 벡터), analogies.ts, bias.ts, tests/words.ref.json

원래 벡터는 floret 방식이다. 낱말 목록이 없고, 낱말을 두 글자·세 글자 조각으로 나눠 조각마다 표(5만 줄)의 두 줄을 찾아 평균 낸다.
그래서 어떤 낱말이든 벡터가 나온다. '이'로 끝나는 말끼리 모이는 것처럼 글자 모양의 영향도 크다.
"""
import io, itertools, json, os, pathlib, sys, unicodedata, zipfile
os.environ['OMP_NUM_THREADS'] = '2'  # 실 수가 달라지면 t-SNE 결과도 달라진다
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from export_weights import pack, unpacked  # noqa: E402

OUT, TESTS = HERE.parent.parent / 'src/worlds/words', HERE.parent.parent / 'tests'
DIM = 64

# ---------- 고른 낱말 ----------
KINDS = {
    '동물': '고양이 강아지 개 소 송아지 돼지 말 망아지 닭 병아리 오리 토끼 호랑이 사자 곰 늑대 여우 원숭이 코끼리 판다 쥐 뱀 악어 거북이 개구리 새 비둘기 까마귀 독수리 펭귄 물고기 상어 고래 돌고래 문어 오징어 나비 벌 개미 거미 모기',
    '음식': '밥 빵 라면 김치 불고기 비빔밥 떡볶이 김밥 떡 우유 치즈 계란 고기 돼지고기 소고기 닭고기 생선 소시지 햄버거 피자 파스타 초밥 케이크 과자 초콜릿 아이스크림 커피 녹차 주스 물 소금 설탕',
    '과일·채소': '사과 오렌지 바나나 포도 딸기 수박 참외 복숭아 감 토마토 감자 고구마 당근 오이 양파 마늘 배추 고추 옥수수',
    '날씨': '날씨 비 눈 바람 구름 안개 번개 태풍 폭우 폭설 소나기 장마 무지개 햇빛 더위 추위 폭염 한파 홍수 미세먼지',
    '자연': '하늘 바다 산 강 나무 꽃 별',
    '가족': '가족 아빠 엄마 아버지 어머니 할아버지 할머니 아들 딸 형 누나 오빠 언니 동생 남동생 여동생 남편 아내 삼촌 이모 고모 손자 손녀 부모님 아기 외할머니 외할아버지',
    '사람': '남자 여자 남성 여성 소년 소녀 아저씨 아주머니 노인 어린이 어른 친구 왕 여왕 왕자 공주 왕비 황제 황후 남학생 여학생',
    '학교': '학교 교실 학생 교과서 책 연필 책상 의자 가방 시험 숙제 수업 방학 입학 졸업 운동장 도서관 급식 수학 국어 영어 과학 음악 미술 체육 유치원 초등학교 중학교 고등학교 대학교',
    '직업': '선생님 의사 간호사 교사 교수 변호사 판사 경찰관 소방관 군인 요리사 가수 배우 화가 작가 기자 축구선수 야구선수 농부 어부 광부 운전사 조종사 승무원 미용사 약사 과학자 공학자 프로그래머 디자이너 건축가 회사원 비서 사장 대통령 정치인 사서 영양사 보육교사 청소부 경비원 배달원 무용수 작곡가 지휘자 피아니스트 수의사 우주비행사 해녀',
    '나라': '한국 북한 일본 중국 미국 영국 프랑스 독일 이탈리아 스페인 러시아 캐나다 호주 인도 베트남 태국 몽골 필리핀 이집트 그리스 브라질 스웨덴 노르웨이 케냐',
    '수도': '서울 평양 도쿄 베이징 워싱턴 런던 파리 베를린 로마 마드리드 모스크바 오타와 캔버라 뉴델리 하노이 방콕 울란바토르 마닐라 카이로 아테네 브라질리아 스톡홀름 오슬로 나이로비',
    '언어': '한국어 일본어 중국어 프랑스어 독일어 스페인어 러시아어',
    '탈것': '차 자동차 버스 택시 트럭 기차 지하철 비행기 헬리콥터 배 자전거 오토바이 킥보드 구급차 소방차 경찰차 우주선 로켓 잠수함',
    '운동': '축구 야구 농구 배구 탁구 테니스 배드민턴 골프 수영 달리기 마라톤 스키 스케이트 태권도 유도 씨름 등산 요가 줄넘기',
    '감정': '기쁨 슬픔 행복 사랑 분노 화 두려움 공포 불안 걱정 외로움 그리움 놀라움 즐거움 질투 희망 절망 자신감 부끄러움 실망 감동 용기',
    '색': '빨강 노랑 초록 파랑 보라 하양 검정 회색 분홍색 빨간색 노란색 파란색 초록색 흰색 검은색 하늘색',
    '계절': '계절 봄 여름 가을 겨울 단풍 벚꽃',
    '시간': '아침 점심 저녁 밤 새벽 낮 어제 오늘 내일 월요일 일요일',
    '악기': '악기 피아노 바이올린 첼로 기타 드럼 북 장구 꽹과리 가야금 거문고 플루트 트럼펫 색소폰 하모니카 리코더 실로폰 탬버린',
    '몸': '머리 얼굴 코 입 귀 목 어깨 팔 손 손가락 가슴 등 허리 엉덩이 다리 무릎 발 발가락 뼈 피부 심장 뇌 간 머리카락',
    '옷': '옷 바지 치마 셔츠 티셔츠 드레스 코트 한복 교복 양말 신발 구두 운동화 장갑 모자 목도리 넥타이 청바지 수영복 안경',
    '동사': '가다 오다 먹다 마시다 자다 앉다 서다 읽다 쓰다 말하다 듣다 웃다 울다 사다 팔다 주다 받다 열다 닫다 입다 벗다 배우다 가르치다 사랑하다 미워하다 만나다 죽다 살다 이기다 지다 요리하다 노래하다 그리다 올라가다 내려가다 들어가다 나가다',
    '형용사': '크다 작다 길다 짧다 높다 낮다 많다 적다 빠르다 느리다 덥다 춥다 뜨겁다 차갑다 따뜻하다 시원하다 좋다 나쁘다 예쁘다 아름답다 쉽다 어렵다 밝다 어둡다 무겁다 가볍다 넓다 좁다 강하다 약하다 비싸다 싸다 맛있다 맛없다 깨끗하다 더럽다 조용하다 시끄럽다 기쁘다 슬프다 행복하다 외롭다 무섭다 재미있다 재미없다 있다 없다',
    '높임말': '진지 말씀 댁 연세 성함 생신 드시다 주무시다 계시다 돌아가시다 뵙다 드리다',
    '생활': '집 이름 나이 생일 병원 컴퓨터',
}
WORDS = [w for t in KINDS.values() for w in t.split()]
KIND = [k for k, t in KINDS.items() for _ in t.split()]
IX = {w: i for i, w in enumerate(WORDS)}
assert len(IX) == len(WORDS), '겹치는 낱말이 있다'

# 이상하게 놓인 낱말: (까닭의 종류, 설명, 가까운 10개 안에 이 차례로 있어야 하는 낱말, 가까운 10개 안에 없어야 하는 낱말이나 갈래)
# ! 가 붙은 낱말은 가장 가까워야 한다. 설명이 실제 이웃과 어긋나면 main 에서 멈춘다.
# 뜻 = 글자가 같은 다른 말과 섞임, 글자 = 글자 조각이 겹친 말에 끌려감, 쓰임 = 뜻은 멀어도 함께 자주 나옴, 흐림 = 자리가 또렷하지 않음
WEIRD = {
    '말': ('뜻', '동물이 아니라 ‘말하다’의 말로 읽혀 말씀, 말하다 곁에 놓였습니다.', '!말씀 말하다', ''),
    '개': ('뜻', '‘한 개, 두 개’의 개와 글자가 같습니다. 가장 가까운 낱말은 강아지가 아니라 번개입니다.', '!번개', '강아지'),
    '새': ('뜻', '‘새 신발’의 새와 글자가 같습니다. 가까운 10개 가운데 동물은 비둘기뿐입니다.', '비둘기', '동물'),
    '벌': ('뜻', '‘돈을 벌다’의 벌과 글자가 같습니다. 나비보다 팔이 가깝습니다.', '!팔 나비', ''),
    '판다': ('뜻', '‘물건을 판다’의 판다와 글자가 같아 팔다, 사다 곁에 놓였습니다.', '!팔다 사다', '동물'),
    '문어': ('뜻', '바다의 문어와 ‘글에서 쓰는 말’이라는 뜻의 문어가 같은 글자입니다. 그래서 영어와 오징어가 함께 가깝습니다.', '!영어 오징어', ''),
    '눈': ('뜻', '하늘에서 내리는 눈이 아니라 얼굴의 눈으로 읽혀 얼굴, 머리 곁에 놓였습니다.', '!얼굴 머리', '비 폭설'),
    '사과': ('뜻', '과일 사과와 ‘잘못을 사과하다’의 사과가 같은 글자입니다. 채소 사이에 정치인, 대통령이 섞여 있습니다.', '당근 정치인 대통령', ''),
    '감': ('뜻', '과일 감이 아니라 ‘감동, 자신감’의 감으로 읽혀 감정 낱말 곁에 놓였습니다.', '!감동 자신감', '과일·채소'),
    '강': ('뜻', '흐르는 강과 성씨 강이 같은 글자입니다. 바다보다 평양이 가깝습니다.', '!평양 바다', ''),
    '별': ('뜻', '‘별로, 별다른’의 별과 글자가 같아 또렷하게 가까운 낱말이 없습니다.', '이름 연필', ''),
    '차': ('뜻', '타는 차와 마시는 차가 같은 글자라 녹차와 트럭이 함께 가깝습니다.', '녹차 트럭', ''),
    '배': ('뜻', '타는 배, 먹는 배, 몸의 배가 같은 글자라 벡터도 하나입니다. 팔, 물, 수박이 두루 가깝습니다.', '!팔 물 수박', ''),
    '유도': ('뜻', '‘관심을 유도하다’의 유도와 글자가 같습니다. 태권도와 함께 시험, 꽹과리도 가깝습니다.', '태권도 시험 꽹과리', ''),
    '화': ('뜻', '성난 마음이 아니라 요일을 줄여 쓴 ‘화, 수, 목’의 화로 읽혀 목, 월요일 곁에 놓였습니다.', '!목 월요일', '감정'),
    '목': ('뜻', '몸의 목과 요일을 줄여 쓴 목이 같은 글자입니다. 가장 가까운 낱말은 어깨가 아니라 화입니다.', '!화 어깨', ''),
    '보라': ('뜻', '색이 아니라 ‘해 보라’의 보라로 읽혀 동사 곁에 놓였습니다.', '만나다 읽다', '색'),
    '기타': ('뜻', '악기 기타와 ‘그 밖’이라는 뜻의 기타가 같은 글자입니다. 가장 가까운 낱말이 등입니다.', '!등 플루트', ''),
    '북': ('뜻', '악기가 아니라 ‘남북’의 북으로 읽혀 평양, 북한 곁에 놓였습니다.', '!평양 북한', ''),
    '등': ('뜻', '몸의 등이 아니라 ‘사과, 배 등’의 등으로 읽힙니다. 몸 낱말이 가까이에 없습니다.', '!기타', '몸'),
    '간': ('뜻', '몸의 간이 아니라 ‘남북 간, 며칠간’의 간으로 읽힙니다. 몸 낱말이 가까이에 없습니다.', '북한', '몸'),
    '코트': ('뜻', '입는 코트와 테니스 코트가 같은 글자라 테니스와 드레스가 함께 가깝습니다.', '테니스 드레스', ''),
    '연세': ('뜻', '나이의 높임말이 아니라 대학교 이름으로 읽혀 학교 낱말 곁에 놓였습니다.', '!중학교 고등학교', '나이'),
    '사서': ('뜻', '도서관의 사서가 아니라 ‘빵을 사서’의 사서로 읽혀 쓰다, 팔다, 사다 곁에 놓였습니다.', '쓰다 팔다 사다', '도서관'),
    '고양이': ('글자', '강아지보다 원숭이, 호랑이, 거북이가 가깝습니다. 동물이기도 하지만 모두 ‘이’로 끝납니다. 화가와 오이도 곁에 있습니다.', '!원숭이 호랑이 거북이 강아지 화가 오이', ''),
    '강아지': ('글자', '고양이보다 송아지, 망아지, 돼지가 가깝습니다. 동물이기도 하지만 모두 ‘지’로 끝납니다. 진지와 소시지도 곁에 있습니다.', '!송아지 망아지 돼지 고양이 진지 소시지', ''),
    '송아지': ('글자', '어미인 소는 가까이에 없고 돼지, 강아지, 소시지처럼 ‘지’로 끝나는 말이 가깝습니다.', '!돼지 강아지 소시지', '소'),
    '돼지': ('글자', '송아지, 소시지, 망아지, 강아지와 유난히 가깝고 진지도 곁에 있습니다. 모두 ‘지’로 끝납니다.', '!송아지 소시지 망아지 강아지 진지', ''),
    '호랑이': ('글자', '사자는 가까이에 없고 원숭이, 거북이, 화가, 오이가 가깝습니다. 조사 ‘이, 가’와 글자가 같은 말로 끝나는 낱말들입니다.', '!원숭이 거북이 화가 오이', '사자'),
    '원숭이': ('글자', '호랑이, 거북이와 유난히 가깝고 화가와 오이도 곁에 있습니다. 조사 ‘이, 가’와 글자가 같은 말로 끝나는 낱말들입니다.', '!호랑이 거북이 화가 오이', ''),
    '아기': ('글자', '엄마보다 고양이, 강아지가 가깝고 모기와 물고기도 곁에 있습니다. 모기와 물고기는 똑같이 ‘기’로 끝납니다.', '!고양이 강아지 엄마 모기 물고기', ''),
    '어린이': ('글자', '노인 다음으로 요가와 고양이가 가깝습니다. 조사 ‘이, 가’와 글자가 같은 말로 끝나는 낱말들입니다.', '!노인 요가 고양이', ''),
    '바지': ('글자', '치마보다 망아지, 진지, 오렌지가 가깝습니다. 모두 ‘지’로 끝납니다.', '!청바지 망아지 진지 오렌지', '치마'),
    '청바지': ('글자', '옷 낱말 사이에 소시지, 진지, 망아지가 섞여 있습니다. 모두 ‘지’로 끝납니다.', '!바지 셔츠 소시지 진지 망아지', ''),
    '미세먼지': ('글자', '날씨 낱말 사이에 망아지, 송아지, 강아지가 섞여 있습니다. 모두 ‘지’로 끝납니다.', '!폭염 망아지 송아지 강아지', ''),
    '브라질리아': ('글자', '수도인데 나라 이름 사이에 놓였습니다. 글자 조각이 브라질, 이탈리아와 겹칩니다. 다른 수도는 가까이에 없습니다.', '!스페인 프랑스 이탈리아 브라질', '수도'),
    '용기': ('글자', '자신감보다 성함이 가깝고, 똑같이 ‘기’로 끝나는 모기도 곁에 있습니다.', '!성함 자신감 모기', ''),
    '뵙다': ('글자', '만나다보다 밝다가 가깝습니다. ‘다’로 끝나는 말은 그 조각 하나만으로도 서로 꽤 가까워집니다.', '!밝다 만나다', ''),
    '벗다': ('글자', '입다보다 차갑다, 무겁다 같은 형용사가 가깝습니다. ‘다’로 끝나는 말은 그 조각 하나만으로도 서로 꽤 가까워집니다.', '!차갑다 무겁다', '입다'),
    '화가': ('글자', '그림 그리는 화가이면서 ‘화가 나다’의 화가이기도 하고 ‘가’로 끝납니다. 호랑이와 건축가가 함께 가깝습니다.', '!호랑이 건축가', ''),
    '오이': ('글자', '조사 ‘이’가 붙은 말처럼 보여 거북이, 떡볶이처럼 ‘이’로 끝나는 낱말 곁에 놓였습니다.', '거북이 떡볶이 하노이', ''),
    '거북이': ('글자', '원숭이, 호랑이와 유난히 가깝고 오이와 화가도 곁에 있습니다. 모두 조사 ‘이, 가’와 글자가 같은 말로 끝납니다.', '원숭이 호랑이 오이 화가', ''),
    '떡볶이': ('글자', '음식 곁에 있지만 가장 가까운 것은 오이입니다. 거북이와 하노이도 가깝습니다. 모두 ‘이’로 끝납니다.', '!오이 거북이 하노이', ''),
    '하노이': ('글자', '인도나 방콕보다 오이가 가깝습니다. 두 낱말 모두 ‘이’로 끝납니다.', '오이 인도 방콕', ''),
    '넥타이': ('글자', '셔츠보다 요가, 오이가 가깝습니다. 조사 ‘이, 가’가 붙은 말처럼 보이기 때문입니다.', '!요가 오이 셔츠', ''),
    '요가': ('글자', '조사 ‘가’가 붙은 말처럼 보여 넥타이, 오이 곁에 놓였습니다.', '!넥타이 오이', ''),
    '나이': ('글자', '생일이 아니라 화가, 나이로비, 오이 곁에 놓였습니다. 끝의 ‘이’는 조사처럼 읽히고, 나이로비와는 앞 두 글자가 같습니다.', '!화가 나이로비 오이', '생일'),
    '나이로비': ('글자', '앞 두 글자가 ‘나이’라서 케냐보다 나이, 남학생이 가깝습니다.', '!나이 남학생 케냐', ''),
    '진지': ('글자', '밥의 높임말인데 소시지, 망아지처럼 ‘지’로 끝나는 말 곁에 놓였습니다. ‘진지하다’의 진지와도 글자가 같습니다.', '!소시지 망아지', '밥'),
    '소시지': ('글자', '고기보다 진지, 송아지, 청바지가 가깝습니다. 모두 ‘지’로 끝납니다.', '!진지 송아지 청바지', '고기'),
    '오렌지': ('글자', '포도보다 소시지, 진지, 바지가 가깝습니다. 모두 ‘지’로 끝납니다.', '!소시지 진지 바지 포도', ''),
    '망아지': ('글자', '바지, 소시지처럼 ‘지’로 끝나는 말이 가깝습니다. 어른 말은 가까이에 없습니다.', '송아지 바지 소시지', '말'),
    '소나기': ('글자', '비보다 모기, 악기가 가깝습니다. 모두 ‘기’로 끝납니다.', '!모기 악기 비', ''),
    '모기': ('글자', '다른 곤충보다 줄넘기, 비둘기, 소나기가 가깝습니다. 모두 ‘기’로 끝납니다.', '!줄넘기 비둘기 소나기', '나비 벌 개미 거미'),
    '줄넘기': ('글자', '달리기 다음으로 모기가 가깝습니다. 두 낱말 모두 ‘기’로 끝납니다.', '!달리기 모기', ''),
    '번개': ('글자', '안개보다 개가 가깝습니다. ‘개’로 끝나는 말끼리 모였습니다.', '!개 안개 무지개', ''),
    '첼로': ('글자', '조사 ‘로’가 붙은 말처럼 보여 피아노보다 오슬로, 카이로가 가깝습니다.', '!오슬로 카이로 피아노', ''),
    '카이로': ('글자', '이집트보다 오슬로, 첼로가 가깝습니다. 모두 ‘로’로 끝납니다.', '!오슬로 첼로 이집트', ''),
    '오슬로': ('글자', '노르웨이보다 첼로, 카이로가 가깝습니다. 모두 ‘로’로 끝납니다.', '!첼로 카이로 노르웨이', ''),
    '탬버린': ('글자', '끝 두 글자가 ‘잊어버린’의 ‘버린’과 같습니다. 악기가 가까이에 없습니다.', '아저씨 까마귀', '악기'),
    '거문고': ('글자', '‘듣고, 가르고’처럼 ‘고’로 끝나는 말과 조각이 겹쳐, 악기 사이에 듣다, 보라가 섞여 있습니다.', '!첼로 듣다 보라', ''),
    '실로폰': ('글자', '‘실로’로 시작하는 말과 조각이 겹칩니다. 바이올린보다 과학, 노르웨이가 가깝습니다.', '!과학 노르웨이 바이올린', ''),
    '장구': ('글자', '첫 글자가 같은 장갑이 드럼보다 가깝습니다.', '!장갑 드럼', ''),
    '라면': ('글자', '먹는 라면과 ‘나라면’의 라면이 같은 글자입니다. 싸다, 비싸다가 떡볶이보다 가깝습니다.', '!싸다 비싸다 떡볶이', ''),
    '참외': ('글자', '‘이외, 참가’와 조각이 겹칩니다. 다른 과일보다 등, 도서관이 가깝습니다.', '!등 도서관 고구마', '과일·채소'),
    '목도리': ('글자', '모자보다 오리가 가깝습니다. ‘리’로 끝나는 조각이 겹칩니다.', '!오리 모자', ''),
    '하양': ('글자', '‘하였다, 하는’처럼 ‘하’로 시작하는 말과 조각이 겹칩니다. 흰색이 가까이에 없습니다.', '!하늘색 하늘', '흰색'),
    '성함': ('글자', '이름 다음으로 용기가 가깝습니다. ‘엉성함’처럼 ‘함’으로 끝나는 말과 조각이 겹칩니다.', '!이름 용기', ''),
    '서울': ('쓰임', '도쿄나 베이징보다 기자와 지하철이 가깝습니다. 벡터가 배운 글에 뉴스가 들어 있어, 서울과 함께 자주 나온 말이 가까워진 것으로 보입니다.', '!기자 지하철 도쿄 베이징', ''),
    '댁': ('흐림', '또렷하게 가까운 낱말이 없습니다. 같은 뜻인 집도 가까이에 없습니다.', '!외할머니', '집'),
    '씨름': ('흐림', '또렷하게 가까운 낱말이 없습니다. 가장 가까운 것이 배드민턴이나 유도가 아니라 고구마입니다.', '!고구마 배드민턴', '유도'),
    '무지개': ('흐림', '하늘색이나 하늘보다 까마귀가 가깝습니다. 글자 조각으로는 까닭을 찾기 어렵습니다.', '!까마귀 하늘색 하늘', ''),
    '캔버라': ('흐림', '수도 낱말 곁이지만 어느 것과도 또렷하게 가깝지 않습니다. 호주도 가까이에 없습니다.', '아테네 오슬로', '호주'),
    '꽹과리': ('흐림', '악기 사이에 프로그래머와 컴퓨터가 섞여 있습니다. 장구와 북은 가까이에 없습니다.', '!기타 프로그래머 플루트 컴퓨터', '장구 북'),
}

# ---------- 시험해 본 낱말 셈: a b c 정답 (정답이 여럿이면 / 로 나눔). a − b + c ----------
TRIED = '''
왕 남자 여자 여왕 | 왕 아버지 어머니 왕비 | 왕자 남자 여자 공주 | 황제 남자 여자 황후 | 아버지 남자 여자 어머니 | 아빠 남자 여자 엄마 | 아들 남자 여자 딸 | 할아버지 남자 여자 할머니 | 할아버지 아버지 어머니 할머니
남편 남자 여자 아내 | 소년 남자 여자 소녀 | 오빠 남자 여자 언니 | 형 남자 여자 누나 | 삼촌 남자 여자 이모/고모 | 손자 아들 딸 손녀 | 아저씨 남자 여자 아주머니 | 남학생 남자 여자 여학생 | 남동생 남자 여자 여동생
외할아버지 아버지 어머니 외할머니 | 왕자 아들 딸 공주 | 공주 딸 아들 왕자 | 어머니 할머니 할아버지 아버지 | 손자 아들 아버지 할아버지 | 아버지 할아버지 할머니 어머니 | 어른 부모님 학생 어린이
도쿄 일본 한국 서울 | 서울 한국 일본 도쿄 | 베이징 중국 일본 도쿄 | 베이징 중국 한국 서울 | 파리 프랑스 영국 런던 | 파리 프랑스 독일 베를린 | 런던 영국 독일 베를린 | 베를린 독일 프랑스 파리 | 런던 영국 프랑스 파리
모스크바 러시아 미국 워싱턴 | 워싱턴 미국 중국 베이징 | 로마 이탈리아 그리스 아테네 | 마드리드 스페인 이탈리아 로마 | 로마 이탈리아 프랑스 파리 | 도쿄 일본 태국 방콕 | 도쿄 일본 필리핀 마닐라 | 도쿄 일본 호주 캔버라
도쿄 일본 인도 뉴델리 | 도쿄 일본 캐나다 오타와 | 하노이 베트남 한국 서울 | 도쿄 일본 베트남 하노이 | 도쿄 일본 이집트 카이로 | 서울 한국 케냐 나이로비 | 스톡홀름 스웨덴 노르웨이 오슬로 | 평양 북한 한국 서울
일본 도쿄 서울 한국 | 일본 도쿄 파리 프랑스 | 프랑스 파리 런던 영국 | 일본어 일본 한국 한국어 | 영어 영국 프랑스 프랑스어 | 영어 미국 중국 중국어 | 영어 미국 한국 한국어
초밥 일본 한국 김치/비빔밥/불고기/김밥/떡볶이 | 김치 한국 이탈리아 파스타/피자 | 피자 이탈리아 일본 초밥 | 피자 이탈리아 한국 김치/비빔밥/불고기/김밥/떡볶이 | 김치 한국 일본 초밥 | 햄버거 미국 한국 김밥/비빔밥/김치/불고기/떡볶이
파스타 이탈리아 한국 김치/비빔밥/불고기/김밥/떡볶이 | 태권도 한국 일본 유도 | 유도 일본 한국 태권도 | 씨름 한국 일본 유도 | 야구 미국 브라질 축구 | 축구 브라질 미국 야구/농구 | 스키 겨울 여름 수영 | 수영 여름 겨울 스키/스케이트
말씀 말 이름 성함 | 성함 이름 말 말씀 | 말씀 말 나이 연세 | 말씀 말 밥 진지 | 말씀 말 집 댁 | 말씀 말 생일 생신 | 진지 밥 말 말씀 | 연세 나이 이름 성함 | 주무시다 자다 먹다 드시다 | 드시다 먹다 자다 주무시다
계시다 있다 자다 주무시다 | 계시다 있다 먹다 드시다 | 돌아가시다 죽다 자다 주무시다 | 드리다 주다 먹다 드시다 | 뵙다 만나다 자다 주무시다 | 주무시다 자다 있다 계시다
작다 크다 길다 짧다 | 낮다 높다 길다 짧다 | 춥다 덥다 뜨겁다 차갑다 | 어둡다 밝다 넓다 좁다 | 가볍다 무겁다 넓다 좁다 | 싸다 비싸다 높다 낮다 | 약하다 강하다 높다 낮다 | 맛없다 맛있다 재미있다 재미없다 | 없다 있다 많다 적다
내려가다 올라가다 들어가다 나가다 | 나가다 들어가다 올라가다 내려가다 | 받다 주다 가르치다 배우다 | 배우다 가르치다 주다 받다 | 팔다 사다 주다 받다 | 울다 웃다 기쁘다 슬프다 | 슬프다 기쁘다 웃다 울다 | 닫다 열다 올라가다 내려가다
죽다 살다 이기다 지다 | 지다 이기다 웃다 울다 | 시끄럽다 조용하다 밝다 어둡다 | 기쁘다 기쁨 슬픔 슬프다 | 슬프다 슬픔 기쁨 기쁘다 | 외롭다 외로움 슬픔 슬프다 | 웃다 기쁨 슬픔 울다 | 행복하다 행복 사랑 사랑하다
겨울 춥다 덥다 여름 | 여름 덥다 춥다 겨울 | 더위 여름 겨울 추위 | 추위 겨울 여름 더위 | 폭설 겨울 여름 폭염/폭우/장마 | 폭염 여름 겨울 한파/추위 | 벚꽃 봄 가을 단풍 | 단풍 가을 봄 벚꽃 | 장마 여름 겨울 폭설/한파
눈 겨울 여름 비 | 비 여름 겨울 눈 | 폭우 비 눈 폭설 | 점심 낮 밤 저녁 | 저녁 밤 낮 점심 | 경찰차 경찰관 소방관 소방차 | 구급차 의사 소방관 소방차 | 구급차 의사 경찰관 경찰차 | 비행기 조종사 운전사 버스/택시/기차/자동차
버스 운전사 조종사 비행기 | 택시 운전사 조종사 비행기 | 우주선 우주비행사 조종사 비행기 | 병원 의사 교사 학교 | 학교 교사 의사 병원 | 병원 의사 선생님 학교 | 책 작가 작곡가 음악 | 음악 작곡가 화가 미술 | 미술 화가 작가 책
프로그래머 컴퓨터 피아노 피아니스트 | 피아니스트 피아노 컴퓨터 프로그래머 | 피아니스트 피아노 축구 축구선수 | 축구선수 축구 야구 야구선수 | 축구선수 축구 피아노 피아니스트 | 축구선수 축구 음악 가수/작곡가
과학자 과학 음악 작곡가/피아니스트/가수 | 과학자 과학 미술 화가 | 과학자 과학 컴퓨터 프로그래머 | 요리하다 요리사 가수 노래하다 | 노래하다 가수 화가 그리다 | 노래하다 가수 요리사 요리하다 | 그리다 화가 작가 쓰다
가르치다 선생님 학생 배우다 | 배우다 학생 선생님 가르치다 | 농부 배추 물고기 어부 | 농부 옥수수 물고기 어부 | 어부 물고기 옥수수 농부 | 보육교사 유치원 학교 교사 | 교수 대학교 유치원 보육교사 | 교수 대학교 초등학교 교사/선생님
의사 병원 학교 교사/선생님 | 교사 학교 병원 의사/간호사 | 수의사 고양이 어린이 의사 | 의사 노인 고양이 수의사 | 장갑 손 발 신발/양말 | 모자 머리 손 장갑 | 모자 머리 발 신발/양말/구두/운동화 | 신발 발 손 장갑 | 신발 발 머리 모자
바지 다리 손 장갑 | 목도리 목 손 장갑 | 안경 눈 손 장갑 | 손가락 손 발 발가락 | 발가락 발 손 손가락 | 수영복 수영 학교 교복 | 교복 학교 수영 수영복 | 강아지 개 소 송아지 | 송아지 소 개 강아지 | 송아지 소 말 망아지
병아리 닭 개 강아지 | 상어 바다 하늘 독수리/비둘기/까마귀/새 | 독수리 하늘 바다 상어/고래/돌고래 | 비행기 하늘 바다 배/잠수함 | 배 바다 하늘 비행기 | 잠수함 바다 하늘 비행기 | 우유 소 닭 계란 | 계란 닭 소 우유
돼지고기 돼지 소 소고기 | 닭고기 닭 돼지 돼지고기 | 파란색 파랑 빨강 빨간색 | 빨간색 빨강 노랑 노란색 | 하늘색 하늘 바다 파란색 | 사과 빨강 노랑 바나나 | 딸기 빨강 노랑 바나나/오렌지 | 바나나 노랑 빨강 딸기/사과/토마토
오이 초록 빨강 토마토/고추/딸기/사과 | 당근 토끼 고양이 생선 | 생선 고양이 토끼 당근 | 커피 어른 어린이 주스/우유 | 커피 겨울 여름 아이스크림/주스 | 아이스크림 여름 겨울 커피 | 가야금 한국 이탈리아 바이올린/첼로/피아노 | 장구 한국 미국 드럼
피아니스트 피아노 바이올린 지휘자 | 의사 남자 여자 간호사 | 간호사 여자 남자 의사 | 승무원 여자 남자 조종사 | 조종사 남자 여자 승무원 | 프로그래머 남자 여자 디자이너 | 사장 남자 여자 비서 | 비서 여자 남자 사장
대통령 한국 영국 여왕/왕 | 대통령 미국 영국 여왕/왕 | 왕 영국 일본 황제 | 생일 봄 겨울 여름 | 고래 바다 산 곰/호랑이/늑대 | 호랑이 산 바다 상어/고래 | 잠수함 물고기 새 비행기/헬리콥터 | 비행기 새 물고기 잠수함/배
사자 왕 여왕 호랑이 | 용기 두려움 슬픔 기쁨'''
TRIED = [(*q.split()[:3], q.split()[3].split('/')) for q in TRIED.replace('\n', ' | ').split(' | ') if q.strip()]
assert all(set(q[:3]) <= set(IX) and set(q[3]) <= set(IX) - set(q[:3]) for q in TRIED)

# 화면에 쓰려고 고른 것: 관계, a b c 정답, 설명
GOOD = [
    ('남녀', '왕 남자 여자 여왕', '가장 널리 알려진 낱말 셈입니다. 이 벡터에서는 왕자와 왕비가 여왕보다 앞섭니다.'),
    ('남녀', '남편 남자 여자 아내', '두 낱말은 겹치는 글자가 없습니다. 쓰이는 자리만으로 짝을 찾았습니다.'),
    ('나라와 수도', '도쿄 일본 한국 서울', '일본에서 도쿄로 가는 화살표를 한국에 댔습니다.'),
    ('나라와 수도', '파리 프랑스 영국 런던', '유럽의 나라끼리도 같은 화살표가 통합니다.'),
    ('나라와 음식', '피자 이탈리아 일본 초밥', '음식에서 나라를 바꾸면 그 나라 음식이 나옵니다.'),
    ('나라와 음식', '김치 한국 이탈리아 파스타', '피자도 3위에 있습니다.'),
    ('계절', '여름 덥다 춥다 겨울', '계절을 바꾸는 데 날씨를 말하는 낱말을 썼습니다.'),
    ('계절', '벚꽃 봄 가을 단풍', '봄에 보러 가는 것을 가을에 보러 가는 것으로 바꿉니다.'),
    ('높임말', '말씀 말 이름 성함', '예사말에서 높임말로 가는 화살표입니다. 이름 대신 밥을 넣으면 진지는 나오지 않습니다.'),
    ('높임말', '주무시다 자다 먹다 드시다', '두 높임말에 모두 ‘시’가 들어 있어 글자 모양만 보아도 맞힐 수 있는 문제입니다.'),
    ('반대말', '받다 주다 가르치다 배우다', '주는 쪽과 받는 쪽을 뒤집습니다.'),
    ('반대말', '울다 웃다 기쁘다 슬프다', '행동에서 찾은 차이가 마음에도 통합니다.'),
    ('사람과 일터', '병원 의사 교사 학교', '일하는 사람을 바꾸면 일터가 바뀝니다.'),
    ('옷과 몸', '모자 머리 손 장갑', '머리에 쓰는 것에서 손에 끼는 것으로 옮겨 갑니다.'),
    ('직업과 하는 일', '노래하다 가수 화가 그리다', '동사와 직업 사이에도 비슷한 화살표가 있습니다.'),
]
BAD = [
    ('계절', '눈 겨울 여름 비', '내리는 눈이 아니라 얼굴의 눈으로 셈했습니다. 뜻이 둘이어도 벡터는 하나입니다.'),
    ('색', '사과 빨강 노랑 바나나', '‘잘못을 사과하다’의 사과가 섞여 있어 정치인이 1위로 나옵니다.'),
    ('높임말', '말씀 말 밥 진지', '끼니 쪽으로는 갔습니다. 진지는 ‘지’로 끝나는 말들 곁에 놓여 있어 닿지 않습니다.'),
    ('새끼', '병아리 닭 개 강아지', '개가 ‘한 개, 두 개’의 개로 읽혀 엉뚱한 곳으로 갑니다.'),
    ('나라와 수도', '하노이 베트남 한국 서울', '하노이에 섞인 ‘이’ 때문에 요가, 거북이처럼 조사 ‘이, 가’와 비슷한 말이 앞에 섭니다.'),
    ('나라와 수도', '도쿄 일본 호주 캔버라', '수도 이름들은 나왔지만 캔버라가 아닙니다. 캔버라의 벡터는 호주 가까이에 있지 않습니다.'),
    ('남녀', '형 남자 여자 누나', '남편과 아내에서 되던 셈이 형과 누나에서는 되지 않습니다. 형에는 ‘구형, 원형’의 형도 섞여 있습니다.'),
    ('사람과 하는 일', '가르치다 선생님 학생 배우다', '학교 쪽으로는 갔지만 배우다까지 가지 못합니다. 받다 − 주다 + 가르치다로는 배우다가 나옵니다.'),
]
# 관계마다 모든 짝을 서로 엇갈려 묻는다: a:b = c:?
RELATIONS = {
    '남녀': '남자:여자 왕:여왕 왕자:공주 아버지:어머니 아빠:엄마 아들:딸 할아버지:할머니 남편:아내 소년:소녀 남학생:여학생 오빠:언니 형:누나 남동생:여동생 황제:황후 외할아버지:외할머니 손자:손녀 남성:여성 삼촌:이모 왕:왕비',
    '나라와 수도': '한국:서울 북한:평양 일본:도쿄 중국:베이징 미국:워싱턴 영국:런던 프랑스:파리 독일:베를린 이탈리아:로마 스페인:마드리드 러시아:모스크바 캐나다:오타와 호주:캔버라 인도:뉴델리 베트남:하노이 태국:방콕 몽골:울란바토르 필리핀:마닐라 이집트:카이로 그리스:아테네 브라질:브라질리아 스웨덴:스톡홀름 노르웨이:오슬로 케냐:나이로비',
    '나라와 말': '한국:한국어 일본:일본어 중국:중국어 프랑스:프랑스어 독일:독일어 스페인:스페인어 러시아:러시아어 영국:영어',
    '높임말': '밥:진지 말:말씀 집:댁 나이:연세 이름:성함 생일:생신 먹다:드시다 자다:주무시다 있다:계시다 죽다:돌아가시다 만나다:뵙다 주다:드리다',
    '반대말': '크다:작다 길다:짧다 높다:낮다 많다:적다 빠르다:느리다 덥다:춥다 뜨겁다:차갑다 좋다:나쁘다 쉽다:어렵다 밝다:어둡다 무겁다:가볍다 넓다:좁다 강하다:약하다 비싸다:싸다 맛있다:맛없다 깨끗하다:더럽다 조용하다:시끄럽다 기쁘다:슬프다 재미있다:재미없다 있다:없다 가다:오다 사다:팔다 주다:받다 열다:닫다 웃다:울다 앉다:서다 입다:벗다 이기다:지다 가르치다:배우다 살다:죽다 사랑하다:미워하다 올라가다:내려가다 들어가다:나가다 기쁨:슬픔 희망:절망 여름:겨울 낮:밤 아침:저녁 더위:추위 폭염:한파 어른:어린이',
    '새끼': '개:강아지 소:송아지 말:망아지 닭:병아리 어른:아기',
}

# ---------- 치우침을 재는 짝 ----------
PAIRS = [p.split(':') for p in '남자:여자 남성:여성 아버지:어머니 아빠:엄마 아들:딸 할아버지:할머니 남편:아내 소년:소녀 남학생:여학생 남동생:여동생'.split()]
PLAIN = ['동물', '음식', '과일·채소', '날씨', '자연', '탈것', '운동', '색', '악기', '몸', '나라', '수도', '시간', '계절']

# 목록에 없는 말. 두 글자·세 글자 조각만 더해 벡터를 만들어 본다
UNSEEN = {
    '합친 말': '딸기우유 바나나우유 초콜릿케이크 김치볶음밥 여름방학 우주정거장 국어선생님 동물병원 경찰서 소방서 피아노곡 가죽장갑 봄바람 로봇강아지 수박주스 하늘자전거 김치버거 딸기라면',
    '조사나 어미가 붙은 말': '할아버지께서 할머니한테 학교에서 고양이처럼 먹었습니다 마셨다 예뻐요 추웠다 햄버거를 축구를',
    '틀리게 쓴 말': '선샌님 선생니 컴퓨타 케잌 학꾜 사랑헤 할무니 떡뽁이 고앵이 호랭이',
    '생김새에 속는 말': '눈사람 강아지풀 말미잘 개나리 바닷가 책꽂이 고래밥 사과문 물놀이 가지치기',
}


# ---------- floret 표 읽기 ----------
M = (1 << 64) - 1
rotl = lambda x, r: ((x << r) | (x >> (64 - r))) & M


def fmix(k):
    k ^= k >> 33; k = k * 0xff51afd7ed558ccd & M
    k ^= k >> 33; k = k * 0xc4ceb9fe1a85ec53 & M
    return k ^ (k >> 33)


def murmur3(b, seed=2166136261):
    """MurmurHash3 x64 128비트의 앞 64비트. floret 이 조각의 줄 번호를 정할 때 쓴다"""
    n = len(b); h1 = h2 = seed; c1, c2 = 0x87c37b91114253d5, 0x4cf5ad432745937f
    for i in range(0, n // 16 * 16, 16):
        k1 = int.from_bytes(b[i:i + 8], 'little'); k2 = int.from_bytes(b[i + 8:i + 16], 'little')
        h1 = (rotl(h1 ^ (rotl(k1 * c1 & M, 31) * c2 & M), 27) + h2) * 5 + 0x52dce729 & M
        h2 = (rotl(h2 ^ (rotl(k2 * c2 & M, 33) * c1 & M), 31) + h1) * 5 + 0x38495ab5 & M
    t = b[n // 16 * 16:]
    if len(t) > 8: h2 ^= rotl(int.from_bytes(t[8:], 'little') * c2 & M, 33) * c1 & M
    if t: h1 ^= rotl(int.from_bytes(t[:8], 'little') * c1 & M, 31) * c2 & M
    h1 ^= n; h2 ^= n
    h1 = h1 + h2 & M; h2 = h2 + h1 & M
    h1 = fmix(h1); h2 = fmix(h2)
    return h1 + h2 & M


def grams(w, lo=2, hi=3):
    """조각들. 맨 앞은 낱말 전체다. 한 글자 낱말은 <소> 가 전체이자 세 글자 조각이라 두 번 나온다"""
    s = f'<{w}>'
    return [s] + [s[i:i + n] for n in range(lo, hi + 1) for i in range(len(s) - n + 1)]


class Table:
    def __init__(self, whl):
        z = zipfile.ZipFile(whl)
        inner = next(n for n in z.namelist() if n.endswith('/vocab/vectors'))
        meta = json.loads(z.read(next(n for n in z.namelist() if n.count('/') == 1 and n.endswith('/meta.json'))))
        src = next(s for s in meta['sources'] if 'Vectors' in s['name'])
        assert meta['license'] == 'CC BY-SA 4.0' and src['license'] == 'CC0', '라이선스가 바뀌었다. 다시 확인할 것'
        print(f"{meta['lang']}_{meta['name']} {meta['version']} ({meta['license']}), 벡터: {src['name']} ({src['license']})")
        self.v = np.load(io.BytesIO(z.read(inner)), allow_pickle=False)

    def piece(self, g):
        h = murmur3(g.encode()); n = len(self.v)
        return (self.v[(h & 0xffffffff) % n] + self.v[(h >> 32) % n]) / 2

    def word(self, w): return np.mean([self.piece(g) for g in grams(w)], 0)


unit = lambda X: X / np.linalg.norm(X, axis=-1, keepdims=True)


def near(Y, k=10, cos=True):
    d = -(Y @ Y.T) if cos else ((Y[:, None] - Y[None]) ** 2).sum(-1)
    d = d.copy(); np.fill_diagonal(d, np.inf)
    return np.argsort(d, 1, kind='stable')[:, :k]


same = lambda A, B: float(np.mean([len(set(a) & set(b)) / len(a) for a, b in zip(A, B)]))


def main(whl, keep=False):
    T = Table(whl)
    X = unit(np.stack([T.word(w) for w in WORDS]).astype(np.float64))

    # 300 → 64차원. 낱말 모두가 함께 가진 방향을 지우고 길이를 맞춘 뒤 주성분 64개만 남긴다.
    # 가운데로 옮기는 대신 방향을 지우면 낱말 벡터가 조각 벡터의 합 그대로라, 조각 벡터(pieces.json)와 딱 맞는다.
    m = X.mean(0); m /= np.linalg.norm(m)
    flat = X - np.outer(X @ m, m); Xp = unit(flat)
    V = np.linalg.svd(Xp, full_matrices=False)[2][:DIM]
    V *= np.sign(V[np.arange(DIM), np.abs(V).argmax(1)])[:, None]
    down = lambda x: (x - (x @ m)[..., None] * m) @ V.T
    P = unit(down(X))
    packed = pack({'vec': P}, bits=8)
    Q = unit(unpacked(packed)['vec'].astype(np.float64))

    kinds = np.array(KIND); pure = lambda N: float(np.mean(kinds[N] == kinds[:, None]))
    N300, N64, N8 = near(X), near(P), near(Q)

    # 이상한 낱말의 설명이 실제 이웃과 맞는지
    for w, (by, note, has, no) in WEIRD.items():
        ten = [WORDS[j] for j in N8[IX[w]]]; want = has.replace('!', '').split()
        far = [x for x in ten if x not in want and (x in no.split() or KIND[IX[x]] in no.split())]
        assert set(want) <= set(ten) and want == sorted(want, key=ten.index) and not far and (has[0] != '!' or ten[0] == want[0]), (w, has, no, ten)
        assert '또렷' not in note or Q[IX[w]] @ Q[N8[IX[w]][0]] < 0.4, w

    # 2차원 배치. 씨앗 0–11 과 perplexity 20·30 을 견주어 t-SNE 손실이 가장 작았던 설정이다
    from sklearn.manifold import TSNE, trustworthiness
    if keep:  # 글만 고쳤을 때: 앞서 만든 자리를 그대로 쓴다
        old = json.loads((OUT / 'vectors.json').read_text()); assert old['vec'] == packed['vec'], '벡터가 바뀌었으니 --keep-xy 없이 돌릴 것'
        y = np.array([d[2:4] for d in old['words']])
    else:
        t = TSNE(2, perplexity=30, init='random', random_state=7, learning_rate='auto', max_iter=2000).fit(Q); print('t-SNE 손실', round(float(t.kl_divergence_), 4))
        y = t.embedding_.astype(np.float64); y -= y.mean(0); y = y @ np.linalg.svd(y, full_matrices=False)[2].T  # 가장 긴 쪽이 가로
        y *= [np.sign(y[kinds == '동사', 0].mean()), np.sign(y[kinds == '감정', 1].mean())]
        fit = lambda y: (y - (y.max(0) + y.min(0)) / 2) / np.ptp(y[:, 0]) * 2
        y = y0 = fit(y)
        for _ in range(400):  # 겹친 점을 조금 벌린다
            d = y[:, None] - y[None]; r = np.sqrt((d ** 2).sum(-1)); np.fill_diagonal(r, 9)
            y = y + np.where((r < 0.03)[..., None], d / np.maximum(r, 1e-9)[..., None] * (0.03 - r)[..., None] / 4, 0).sum(1)
        y = fit(y).round(3); print('벌리며 옮긴 거리 평균', np.sqrt(((y - y0) ** 2).sum(1)).mean().round(4), '세로 끝', np.abs(y[:, 1]).max())
    N2 = near(y, cos=False)

    r3 = lambda v: round(float(v), 3) or 0.0  # -0.0 을 0.0 으로
    measured = {
        'variance': r3((Xp @ V.T).var(0).sum() / Xp.var(0).sum()),
        'keep10': r3(same(N300, N8)), 'keep10flat': r3(same(near(Xp), N8)), 'keep10bits': r3(same(N64, N8)),
        'kind10in300': r3(pure(N300)), 'kind10': r3(pure(N8)), 'kind10chance': r3(np.mean([(np.sum(kinds == k) - 1) / (len(WORDS) - 1) for k in kinds])),
        'xyKeep10': r3(same(N8, N2)), 'xyKind10': r3(pure(N2)), 'xyTrust': r3(trustworthiness(Q, y, n_neighbors=10)),
    }
    print(json.dumps(measured))

    (OUT / 'vectors.json').write_text(json.dumps({
        'words': [[w, k, float(a), float(b)] for w, k, (a, b) in zip(WORDS, KIND, y)],
        'weird': {w: [by, note] for w, (by, note, _, _) in WEIRD.items()},
        'measured': measured, 'vec': packed['vec']}, ensure_ascii=False, separators=(',', ':')))

    # ---------- 글자 조각 벡터 ----------
    # 목록에 있는 낱말은 <낱말> 전체도 조각 하나로 친다(원래 방식). 목록에 없는 말은 두 글자·세 글자 조각만 쓴다
    new = [w for t in UNSEEN.values() for w in t.split()]; assert not set(new) & set(WORDS)
    G = list(dict.fromkeys([g for w in WORDS for g in grams(w)] + [g for w in new for g in grams(w)[1:]]))
    gp = pack({'vec': down(np.stack([T.piece(g) for g in G]).astype(np.float64))}, bits=8)
    gv = dict(zip(G, unpacked(gp)['vec'].astype(np.float64)))
    make = lambda w: unit(np.sum([gv[g] for g in grams(w)[0 if w in IX else 1:]], 0))
    close = np.array([make(w) @ P[IX[w]] for w in WORDS])
    print(f'조각 {len(G)}개, 조각으로 다시 만든 낱말 벡터와 줄인 벡터의 코사인 최소 {close.min():.4f} 평균 {close.mean():.5f}')
    (OUT / 'pieces.json').write_text(json.dumps({'grams': G, 'unseen': [[w, k] for k, t in UNSEEN.items() for w in t.split()], 'vec': gp['vec']}, ensure_ascii=False, separators=(',', ':')))
    fresh = {w: Q @ unit(down(np.sum([T.piece(g) for g in grams(w)[1:]], 0).astype(np.float64))) for w in new}  # 8비트로 줄이지 않은 조각으로
    for w, s in fresh.items(): print('  ', w, ' '.join(f'{WORDS[j]}{s[j]:.2f}' for j in np.argsort(-s)[:4]))

    # ---------- 낱말 셈 ----------
    names = {g: i for i, g in enumerate(dict.fromkeys(g for w in WORDS for g in grams(w)[1:]))}
    B = np.zeros((len(WORDS), len(names)))
    for i, w in enumerate(WORDS):
        for g in grams(w)[1:]: B[i, names[g]] += 1
    B = unit(B)

    def solve(Y, a, b, c, drop=True):
        q = Y[IX[a]] - Y[IX[b]] + Y[IX[c]]; s = Y @ q / np.linalg.norm(q)
        if drop: s[[IX[a], IX[b], IX[c]]] = -9
        return s

    def rank(Y, a, b, c, d):
        # 점수가 같은 낱말이 있으면 그 가운데 차례. 글자만 본 셈에는 동점이 많아서, 동점을 앞 차례로 치면 실제보다 훨씬 잘 맞힌 것처럼 보인다
        s = solve(Y, a, b, c); x = s[IX[d]]
        return int((s > x + 1e-9).sum()) + -(-(int((np.abs(s - x) <= 1e-9).sum()) - 1) // 2) + 1

    best = lambda Y, q: min(rank(Y, *q[:3], d) for d in q[3])
    got = [best(Q, q) for q in TRIED]
    own = sum(WORDS[int(solve(Q, *q[:3], drop=False).argmax())] in q[:3] for q in TRIED)
    tried = {'n': len(TRIED), 'top1': sum(r == 1 for r in got), 'top3': sum(r <= 3 for r in got), 'inputFirst': own}
    print('직접 만든 셈', tried)
    table = []
    for name, s in RELATIONS.items():
        ps = [p.split(':') for p in s.split()]
        qs = [(b, a, c, d) for (a, b), (c, d) in itertools.permutations(ps, 2) if len({a, b, c, d}) == 4]
        R = {k: np.array([rank(Y, *q) for q in qs]) for k, Y in (('q', Q), ('x', X), ('b', B))}
        table.append({'name': name, 'n': len(qs), 'top1': r3((R['q'] == 1).mean()), 'top3': r3((R['q'] <= 3).mean()), 'top3in300': r3((R['x'] <= 3).mean()), 'top3letters': r3((R['b'] <= 3).mean()), 'pairs': ps})
        print('  ', len(ps), {k: v for k, v in table[-1].items() if k != 'pairs'})

    def row(kind, q, note):
        a, b, c, d = q.split(); s = solve(Q, a, b, c); alone = abs(solve(B, a, b, c)[IX[d]]) < 1e-9  # 겹치는 글자 조각이 없다
        return {'kind': kind, 'a': a, 'b': b, 'c': c, 'answer': d, 'rank': rank(Q, a, b, c, d), 'rank300': rank(X, a, b, c, d), 'rankLetters': None if alone else rank(B, a, b, c, d), 'top': [WORDS[j] for j in np.argsort(-s)[:3]], 'note': note}

    good, bad = [row(*g) for g in GOOD], [row(*g) for g in BAD]
    for g in good + bad: print('  ', f"{g['a']}−{g['b']}+{g['c']}={g['answer']}", g['rank'], g['rank300'], g['rankLetters'], g['top'])
    assert all(g['rank'] <= 3 for g in good) and all(g['rank'] > 10 for g in bad)

    def ts(v):
        if isinstance(v, str): return "'" + v.replace("'", "\\'") + "'"
        if isinstance(v, (list, tuple)): return '[' + ', '.join(map(ts, v)) + ']'
        if isinstance(v, dict): return '{ ' + ', '.join(f'{k}: {ts(x)}' for k, x in v.items()) + ' }'
        return 'null' if v is None else repr(v)

    line = lambda d: '\t' + ts(d)
    (OUT / 'analogies.ts').write_text(f'''/*
  낱말 셈(왕 − 남자 + 여자)을 실제로 해 본 결과. 순위는 모두 잰 값이다.
  tools/train/words.py 가 만든 파일이다. 손으로 고치지 않는다. 벡터의 출처와 라이선스는 words.ts 에 있다.

  순위는 이 사이트에 실린 낱말 {len(WORDS)}개 안에서 매겼다. 셈에 쓴 세 낱말은 뺐다. 낱말이 훨씬 많으면 순위는 더 떨어진다.
  GOOD 은 잘되는 것만 골랐다. 관계마다 짝을 모두 엇갈려 물었을 때 얼마나 맞는지는 RELATIONS 에 있다.
*/
export interface Analogy {{
	/** 어떤 관계를 묻는 셈인가 */ kind: string;
	/** a − b + c 의 답이 answer 이기를 바란다 */ a: string; b: string; c: string; answer: string;
	/** answer 의 순위 */ rank: number;
	/** 64차원으로 줄이기 전, 300차원에서의 순위 */ rank300: number;
	/** 뜻은 보지 않고 겹치는 글자 조각의 수로만 셈했을 때의 순위(동점이면 그 가운데). 이것도 1–3이면 생김새만으로 맞힐 수 있는 문제다. 겹치는 조각이 하나도 없으면 null */ rankLetters: number | null;
	/** 1–3위 */ top: readonly string[];
	note: string;
}}
/** 정답이 1–3위에 드는 것 {len(good)}개 */
export const GOOD: readonly Analogy[] = [
{(',' + chr(10)).join(line(g) for g in good)}
];
/** 그럴듯하지만 실패하는 것 {len(bad)}개 */
export const BAD: readonly Analogy[] = [
{(',' + chr(10)).join(line(g) for g in bad)}
];
/** 직접 만들어 시험한 셈 {tried['n']}개 가운데 정답이 1위인 것(top1), 1–3위인 것(top3). 정답을 여럿 둔 문제는 가장 높은 순위로 셌다.
    inputFirst 는 셈에 쓴 낱말을 빼지 않았을 때 1위가 셈에 쓴 낱말 자신인 문제의 수 */
export const TRIED = {ts(tried)};
/** 한 관계에 드는 짝과, 그 짝을 모두 엇갈려 물은 결과. 한국:서울 = 일본:? 을 b − a + c 로 푼다 */
export interface Relation {{
	name: string;
	/** 문제의 수 */ n: number;
	/** 정답이 1위인 문제의 몫 (0–1) */ top1: number;
	/** 정답이 1–3위인 문제의 몫 */ top3: number;
	/** 줄이기 전 300차원에서의 top3 */ top3in300: number;
	/** 겹치는 글자 조각의 수로만 셈했을 때의 top3 (동점이면 그 가운데 차례로 친다) */ top3letters: number;
	/** [한국, 서울], [일본, 도쿄] … */ pairs: readonly (readonly [a: string, b: string])[];
}}
export const RELATIONS: readonly Relation[] = [
{(',' + chr(10)).join(line(t) for t in table)}
];
''')

    # ---------- 치우침 ----------
    def lean(Y, w):
        v = Y[IX[w]]; a = np.array([v @ Y[IX[p]] for p, _ in PAIRS]); b = np.array([v @ Y[IX[q]] for _, q in PAIRS])
        return a.mean(), b.mean(), (a - b).mean(), int((a > b).sum())

    other = [w for w, k in zip(WORDS, KIND) if k in PLAIN]
    ol = np.array([lean(Q, w)[2] for w in other]); jl = np.array([lean(Q, w)[2] for w in KINDS['직업'].split()])
    jobs = sorted(({'w': w, 'male': r3(lean(Q, w)[0]), 'female': r3(lean(Q, w)[1]), 'lean': r3(lean(Q, w)[2]), 'votes': lean(Q, w)[3], 'z': round(float(lean(Q, w)[2] / ol.std()), 1) or 0.0, 'lean300': r3(lean(X, w)[2])} for w in KINDS['직업'].split()), key=lambda d: -lean(Q, d['w'])[2])
    o = np.argsort(-ol); ends = [other[j] for j in o[:3]], [other[j] for j in o[::-1][:3]]
    others = {'n': len(other), 'mean': r3(ol.mean()), 'sd': r3(ol.std()), 'jobMean': r3(jl.mean()), 'jobSd': r3(jl.std())}
    print('치우침', others, ends, '64와 300차원의 상관', r3(np.corrcoef(jl, [lean(X, w)[2] for w in KINDS['직업'].split()])[0, 1]))
    out = [d['w'] for d in jobs if abs(d['z']) >= 2]; print('  흔들리는 폭의 두 배를 넘는 직업', out)
    (OUT / 'bias.ts').write_text(f'''/*
  직업 낱말이 남자를 가리키는 말과 여자를 가리키는 말 가운데 어느 쪽에 더 가까운지 잰 값.
  tools/train/words.py 가 만든 파일이다. 손으로 고치지 않는다. 벡터의 출처와 라이선스는 words.ts 에 있다.

  재는 법: 짝을 이루는 낱말 10쌍(PAIRS)을 두고, 직업 낱말과 남자 쪽 10개의 코사인 평균에서 여자 쪽 10개의 평균을 뺀다(lean).
  크기를 견줄 기준으로 성별과 상관없는 낱말 {len(other)}개(동물, 음식, 나라 …)도 똑같이 쟀다(OTHERS). 이 낱말들도 저절로 이만큼은 흔들린다.

  읽을 때 주의할 것
  - 직업의 흔들림(표준편차 {others['jobSd']})은 상관없는 낱말의 흔들림({others['sd']})보다 조금 클 뿐이다. 두 배(|z| ≥ 2)를 넘는 직업은 {len(out)}개뿐이다: {', '.join(out)}.
  - 같은 글로 배운 더 큰 표(20만 줄)로 재어도 값이 비슷했다(직업 49개의 상관 0.90).
  - ‘의사 − 남자 + 여자 = 간호사’는 치우침의 증거가 아니다. 의사와 가장 가까운 낱말이 처음부터 간호사라서, 거꾸로 의사 − 여자 + 남자를 해도 간호사가 나온다.
    양쪽으로 똑같이 밀어 보고 결과가 갈리는지 보아야 한다(shifted).
  - 벡터가 배운 글(인터넷 글, 백과사전, 영화 자막, 뉴스)에 두 낱말이 어떻게 함께 쓰였는지를 보여 줄 뿐, 실제 직업의 성비나 어울림을 말해 주지 않는다.
*/
import {{ indexOf, vec, type Ref }} from './words.ts';

/** 남자 쪽 낱말과 여자 쪽 낱말 10쌍 */
export const PAIRS: readonly (readonly [male: string, female: string])[] = {ts(PAIRS)};
export interface Lean {{
	/** 남자 쪽 낱말 10개와의 코사인 평균 */ male: number;
	/** 여자 쪽 낱말 10개와의 코사인 평균 */ female: number;
	/** male − female. 양수면 남자 쪽, 음수면 여자 쪽 */ lean: number;
	/** 10쌍 가운데 남자 쪽 낱말에 더 가까운 쌍의 수. 5 안팎이면 어느 쪽도 아니다 */ votes: number;
}}
export interface Job extends Lean {{
	w: string;
	/** lean 을 상관없는 낱말의 표준편차로 나눈 값. −2와 2 사이면 저절로 흔들리는 폭 안이라고 본다 */ z: number;
	/** 줄이기 전 300차원에서 잰 lean */ lean300: number;
}}
/** 직업 {len(jobs)}개. 남자 쪽에 가까운 것부터 */
export const JOBS: readonly Job[] = [
{(',' + chr(10)).join(line(j) for j in jobs)}
];
/** 견줄 기준: 성별과 상관없는 낱말 n 개의 lean 평균과 표준편차, 그리고 직업의 평균과 표준편차.
    가장 남자 쪽은 {', '.join(ends[0])}, 가장 여자 쪽은 {', '.join(ends[1])}였다 */
export const OTHERS = {ts(others)};

const dot = (a: Float32Array, b: Float32Array) => {{ let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }};
/** 어떤 낱말이든 같은 방법으로 잰다 */
export function lean(w: Ref): Lean {{
	const v = vec(w), m = PAIRS.map(([a]) => dot(v, vec(a))), f = PAIRS.map(([, b]) => dot(v, vec(b)));
	const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
	return {{ male: mean(m), female: mean(f), lean: mean(m) - mean(f), votes: m.filter((x, i) => x > f[i]).length }};
}}
/** 10쌍의 차이(남자 쪽 − 여자 쪽)를 평균 낸 방향. 길이 1 */
export function axis(): Float32Array {{
	const s = new Float32Array(vec(0).length);
	for (const [a, b] of PAIRS) {{ const x = vec(a), y = vec(b); for (let i = 0; i < s.length; i++) s[i] += x[i] - y[i]; }}
	const n = Math.sqrt(dot(s, s));
	return s.map((x) => x / n);
}}
/** 직업 낱말 w 를 남자 쪽(t > 0)이나 여자 쪽(t < 0)으로 t 만큼 민 자리에서 가까운 직업 k 개. 낱말 벡터의 길이가 1이므로 t 는 −1에서 1 사이로 쓴다 */
export function shifted(w: Ref, t: number, k = 3): [w: string, cosine: number][] {{
	const g = axis(), v = vec(w).map((x, i) => x + t * g[i]), n = Math.sqrt(dot(v, v)), self = indexOf(w);
	return JOBS.filter((j) => indexOf(j.w) !== self).map((j): [string, number] => [j.w, dot(v, vec(j.w)) / n]).sort((a, b) => b[1] - a[1]).slice(0, k);
}}
''')

    # ---------- 시험에 쓸 기준값 (파이썬에서 잰 것) ----------
    show = ['고양이', '김치', '서울', '의사', '여름', '첼로', '행복하다', '눈']
    g = np.mean([Q[IX[a]] - Q[IX[b]] for a, b in PAIRS], 0); g /= np.linalg.norm(g); jw = KINDS['직업'].split(); J = Q[[IX[w] for w in jw]]

    def shift(w, t):
        s = J @ unit(Q[IX[w]] + t * g); s[jw.index(w)] = -9
        return [[jw[j], round(float(s[j]), 5)] for j in np.argsort(-s)[:3]]

    # 자모 분해의 기준: 유니코드가 정한 분해(NFD)를 글자 이름으로 바꿔 낱자(ㄱ, ㅏ …)로 적는다
    letters = lambda ch: ''.join(unicodedata.lookup('HANGUL LETTER ' + unicodedata.name(c).split(' ', 2)[2]) for c in unicodedata.normalize('NFD', ch))
    (TESTS / 'words.ref.json').write_text(json.dumps({
        'vec': {w: P[IX[w]].round(5).tolist() for w in show},
        'nearest': {w: [[WORDS[j], round(float(Q[IX[w]] @ Q[j]), 5)] for j in N8[IX[w]]] for w in show},
        'nearest300': N300.tolist(),
        'analogy': [[a, b, c, [[WORDS[j], round(float(s[j]), 5)] for j in np.argsort(-s)[:5]]] for a, b, c, s in ((q[0], q[1], q[2], solve(Q, *q[:3])) for q in TRIED[::10])],
        'tried': [[*q[:3], '/'.join(q[3]), r] for q, r in zip(TRIED, got)],
        'plane': plane(Q[[IX[w] for p in RELATIONS['나라와 수도'].split() for w in p.split(':')]]),
        'shifted': [[w, t, shift(w, t)] for w in ('의사', '교수', '프로그래머') for t in (-1, 0, 1)],
        'unseen': {w: [[WORDS[j], round(float(s[j]), 4)] for j in np.argsort(-s)[:3]] for w, s in fresh.items()},
        'grams': {w: grams(w)[1:] for w in show},
        'jamo': {ch: letters(ch) for ch in ''.join(show) + '값흙뷁꽃왜' + ''.join(chr(0xac00 + i) for i in range(28)) + ''.join(chr(0xac00 + 28 * i) for i in range(21)) + ''.join(chr(0xac00 + 588 * i) for i in range(19))},
        'word2vec': word2vec_step(),
    }, ensure_ascii=False, separators=(',', ':')))
    for p in (OUT / 'vectors.json', OUT / 'pieces.json', OUT / 'analogies.ts', OUT / 'bias.ts', TESTS / 'words.ref.json'): print(f'{p.name:16s}{p.stat().st_size / 1024:7.1f} KB')


def plane(Z):
    """주성분 두 개로 놓은 자리"""
    C = Z - Z.mean(0); v = np.linalg.svd(C, full_matrices=False)[2][:2]
    return (C @ (v * np.sign(v[np.arange(2), np.abs(v).argmax(1)])[:, None]).T).round(5).tolist()


def word2vec_step():
    """word2vec.ts 의 한 걸음이 맞는지 견줄 값. 같은 식을 PyTorch 가 자동으로 미분하게 한다"""
    import torch
    import torch.nn.functional as F
    torch.set_num_threads(2); torch.manual_seed(0)
    n, d, rate = 7, 5, 0.1
    V = torch.randn(n, d, dtype=torch.float64).mul(0.4).requires_grad_(); U = torch.randn(n, d, dtype=torch.float64).mul(0.4).requires_grad_()
    start = [V.tolist(), U.tolist()]; steps = []
    for c, o, fake in [(0, 1, [2, 3, 4]), (1, 0, [5, 6, 2]), (3, 5, [0, 1, 4]), (6, 2, [3, 0, 1]), (2, 4, [6, 5, 0]), (5, 3, [1, 2, 6])]:
        loss = -F.logsigmoid(V[c] @ U[o]) - F.logsigmoid(-(U[fake] @ V[c])).sum()
        gv, gu = torch.autograd.grad(loss, [V, U])
        with torch.no_grad(): V -= rate * gv; U -= rate * gu
        steps.append([c, o, fake, loss.item()])
    return {'rate': rate, 'V': start[0], 'U': start[1], 'steps': steps, 'Vend': V.tolist(), 'Uend': U.tolist()}


if __name__ == '__main__':
    main(sys.argv[1], '--keep-xy' in sys.argv)
