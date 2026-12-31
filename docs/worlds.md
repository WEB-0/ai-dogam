# 함께 쓰는 자료와 그림

여러 시뮬레이션이 같은 자료를 쓰면 방법만 달라진 것이 바로 보인다. 새로 만들기 전에 여기에 있는지 먼저 본다.

| 이름 | 있는 곳 | 무엇 |
|---|---|---|
| 동네 지도 | `src/worlds/town/` | 칸으로 된 길 지도. BFS·DFS, 다익스트라, A* |
| 골짜기 | `src/worlds/valley/` | 높이가 있는 땅과 등고선. 경사하강법, 옵티마이저 |
| 펭귄 | `src/data/penguins.ts` | 부리 길이·부리 두께·날개 길이·몸무게·성별·섬을 잰 실제 자료 342마리 |
| 실제 자료 | `src/data/*.ts` | 자전거 대여, 가라테 동아리, 책 별점, 종괴, 사진 (아래) |
| 손글씨 숫자 | `src/worlds/digits/` | 숫자 그림, 그것을 알아맞히는 합성곱 신경망과 완전연결 신경망, 붓으로 쓰는 판 |
| 낱말 지도 | `src/worlds/words/` | 한국어 낱말 559개의 벡터, 낱말 더하기·빼기, 글자 조각, 직접 배우는 Word2Vec |
| 작은 이야기 세계 | `src/worlds/story/` | 이야기 200편, 낱말 조각, 처음부터 배운 작은 GPT 와 더 작은 초안 모델 |
| 운동장 그림 | `src/worlds/scene/` | 시드로 그리는 운동장 그림과, 그것을 보는 모델(상자·분할·자세·물어서 오리기) |
| 소리 | `src/worlds/sound/` | 낱말 녹음, 만들어 낸 소리, 푸리에 변환과 멜, CTC·받아쓰기·WaveNet 모델 |
| 산 | `src/worlds/mountain/` | 봉우리가 넷인 안개 낀 산. 언덕 오르기, 담금질, 입자 군집, 유전 알고리즘, 베이지안 최적화 |
| 네 칸 잇기 | `src/worlds/boardgame/` | 5×4 판의 규칙, 끝까지 따져 푸는 계산, 나무 탐색 |
| 자전거 | `src/worlds/bike/`, `seasons/`, `verdict/` | 기온과 대여 수의 점(회귀), 시간마다의 선(시계열), 유난히 다른 날(이상 탐지) |
| 펭귄 평면 | `src/worlds/penguins/`, `trees/`, `clusters/` | 점과 경계, 질문 나무, 이름표 없이 묶기 |
| 믿음 막대 | `src/worlds/belief/` | 확률을 막대와 글자로 보이기 |
| 날씨 | `src/worlds/weather/` | 맑음·흐림·비를 오가는 화살표. 마르코프 연쇄, HMM |
| 글자 그림의 점 | `src/worlds/dimension/` | 손글씨 숫자를 점으로 찍는 지도. PCA, t-SNE·UMAP, 자기조직화 지도, NMF |
| 깊은 신경망 | `src/worlds/depth/` | 층마다 값이 어떻게 퍼지는지. 초기화, 정규화, 잔차 연결 |
| 이야기 세기 | `src/worlds/counts/` | 이야기 200편의 낱말 수. TF-IDF, 토픽 모델, N-gram |
| 기억하며 읽기 | `src/worlds/memory/` | 낱말을 하나씩 읽는 RNN, LSTM·GRU, Seq2Seq, 어텐션, 맘바 |
| 호 | `src/worlds/attention/` | 글자 줄 위에 어텐션을 굵기로 긋기 |
| 다음 말 | `src/worlds/nextword/` | 이야기 GPT 로 한 조각씩 이어 쓰기 |
| 미리 배운 모델 | `src/worlds/pretrained/` | 앞뒤를 다 보는 작은 BERT 와 가중치, 빈칸 그림 |
| 사람의 뜻 | `src/worlds/align/` | 문제 하나와 답 여덟 개. RLHF, DPO, GRPO |
| 마을 안내문 | `src/worlds/lookup/` | 안내문을 읽고 답하고 도구를 부르는 작은 언어 모델. RAG, 벡터 검색, 에이전트 |
| 가라테 동아리 | `src/worlds/karate/` | 34명의 줄. 페이지랭크, 루뱅, Node2Vec, 그래프 신경망 |
| 별점표 | `src/worlds/taste/` | 책 별점. 협업 필터링, 행렬 분해 |
| 방 | `src/worlds/room/` | 칸으로 된 방과 보상. 가치 반복, TD, Q-러닝 |
| 막대 세우기 | `src/worlds/cartpole/` | 수레 위의 막대, 배우는 수레 여러 대의 곡선. DQN, 정책 경사, 액터-크리틱 |
| 찾은 상자 | `src/worlds/boxes/` | 찾은 상자를 정답과 견주어 맞음·놓침으로 나누기. YOLO, R-CNN |
| 지워진 글씨 | `src/worlds/restore/` | 줄였다가 되살린 손글씨. 오토인코더와 그 뒤의 편 |
| 흩어진 점 | `src/worlds/dots/` | 점을 그림으로 옮기는 작은 신경망. 확산 모델, 플로 매칭 |
| 작은 그림 | `src/worlds/icons/` | 괴물 얼굴과 그 밑그림. 그림을 만드는 편 |
| 모형과 카메라 | `src/worlds/space/` | 사진 여러 장과 그것을 찍은 자리. NeRF, 3D 가우시안 |
| 사진 바꾸기 | `src/worlds/change/` | 사진을 줄이고 늘리기 |
| 빗금 | `src/worlds/unseen/` | 모델에게 안 보이는 곳을 덮는 빗금 |
| 가볍게 하기 | `src/worlds/light/` | 크기·계산한 양·맞힌 비율 표와 숫자 시험지. 지식 증류, 양자화 등 모델 경량화 |
| 조각난 글씨 | `src/worlds/pull/` | 손글씨를 조각으로 나누어 보는 모델과 그 그림. 비전 트랜스포머, 마스크 오토인코더 |

각 폴더의 파일 맨 위에 쓰는 법이 적혀 있다. 아래에는 무엇이 있고, 무엇을 재어 두었고, 무엇을 조심할지만 적는다. 화면에 쓰는 숫자는 `measured.ts`처럼 재어 둔 값에서 가져오고, 없으면 그 자리에서 잰다.

## 실제 자료

### 서명
불러오기는 `import { … } from '#data/bike.ts'` 꼴이다.
```ts
// bike.ts
BIKE_SOURCE: string
SEASONS = ['봄','여름','가을','겨울'];  WEEKDAYS = ['일','월',…,'토']
interface BikeDay { i: number; date: string; dow: number /*0 일…6 토*/; temp: number; humidity: number; rain: number; snow: number; holiday: boolean; season: 0|1|2|3; count: number; open: boolean }
BIKE_DAYS: readonly BikeDay[]   // 365
BIKE_OPEN: readonly BikeDay[]   // 종일 운영한 352일
BIKE_BY_HOUR: { weekday: 24칸, weekend: 24칸 }   // as const

// bike-hourly.ts  (2018-07-02 월 ~ 08-26 일, 8주)
BIKE_HOURLY_SOURCE: string;  BIKE_HOURLY_START = '2018-07-02'
BIKE_HOURLY, BIKE_HOURLY_TEMP, BIKE_HOURLY_RAIN: readonly number[]   // 각 1,344

// bike-fit.ts
FIT_SOURCE: string;  toZ: (temp: number) => number   // (t−10)/25
FIT_AT: readonly number[]   // 기준 기온 11개
interface PolyFit { degree: number; w: readonly number[]; rmse: number; r2: number; test?: number; at: readonly number[] }
FIT_ALL: { n: number; fits: readonly PolyFit[]; poisson: { w: readonly number[]; rmse: number; at: readonly number[] } }
FIT_FEW: { days: readonly number[]; fits: readonly PolyFit[] }   // 13일로만 맞춘 과적합 예

// karate.ts
KARATE_SOURCE: string;  KARATE_LICENSE: string
KARATE_SIDES = ['사범 편','회장 편'];  INSTRUCTOR = 0;  PRESIDENT = 33
interface Member { id: number; side: 0|1; x: number /*−1…1*/; y: number /*−0.7…0.7, 위가 양수*/ }
KARATE: readonly Member[]
KARATE_EDGES: readonly (readonly [a: number, b: number])[]   // 78
KARATE_WEIGHTS: readonly number[]
KARATE_NEIGHBORS: readonly (readonly number[])[]
KARATE_CHECK: { realQ; bestQ; bestGroups /*글자 34개*/; pagerank /*34개*/ }

// photos.ts
type PhotoName = 'cat'|'coffee'|'rocket'|'galaxy'|'brick'
interface PhotoInfo { name: PhotoName; title: string; alt: string; credit: string; color: boolean }
PHOTOS: readonly PhotoInfo[];  PHOTO_SOURCE: string
gray96(name: PhotoName): Float32Array              // 바로 씀, 0…1, 9,216개
photoUrl(name: PhotoName): Promise<string>         // <img src> 용 data: 주소, 192×192
photo(name: PhotoName): Promise<ImageBitmap>       // 브라우저에서만
pixels192(name: PhotoName): Promise<{ rgb: Float32Array; gray: Float32Array }>   // 브라우저에서만
toBytes(s: string): Uint8Array<ArrayBuffer>;  luma(r: number, g: number, b: number): number

// photos-rgb.ts
rgb96(name: PhotoName): Float32Array   // 바로 씀, 27,648개, 점마다 RGB. Pixels 의 mode="rgb" 모양
PHOTO_SOURCE   // 다시 내보냄

// ratings.ts
RATING_SOURCE: string;  BOOK_GROUPS = ['해리 포터','트와일라잇','19세기 소설','사회 비판 소설']
interface Book { title: string; short: string; author: string; year: number; group: 0|1|2|3 }
BOOKS: readonly Book[]                       // 16
RATINGS: readonly (readonly number[])[]      // 24×16, 1…5, 가린 칸의 정답 포함
SHOWN: readonly (readonly boolean[])[]       // 보여 줄 칸 230, 가린 칸 154
RATING_CHECK: { bookMean; bias; factors: { 1; 2; 3 } }

// tumor.ts
TUMOR_SOURCE: string;  TUMOR_CLASSES = ['양성','악성']
TUMOR_FEATURES: 6개의 { key; name; note }
interface Tumor { y: 0|1 /*1 악성*/; x: readonly number[] /*6개*/; z: number /*로짓*/; fold: number }
TUMORS: readonly Tumor[]                     // 569
TUMOR_MODEL: { mean; sd; w; bias };  TUMOR_CHECK: { tp; fn; fp; tn; auc }
```

### 잰 숫자
**자전거**
- 총 6,172,314회. 운영일 평균 17,489.4회(977–36,149), 기온과의 상관 0.754.

| 맞춤 | 352일 RMSE / R² | 13일로 맞춤: 배운 날 / 나머지 339일 RMSE |
|---|---|---|
| 1차 | 6,529.7 / 0.568 | 5,782 / 6,752 |
| 2차 | 6,326.1 / 0.595 | 5,361 / 6,707 |
| 9차 | 5,795.1 / 0.660 | 1,323 / 15,784 |
| 포아송 | 7,228.2 / – | – |

- 다항식 예측의 파이썬–TS 차이는 최대 0.005회.

**가라테**
- 17명씩 두 편, 편을 넘는 줄 11개, 삼각형 45개.
- 모듈성은 실제 편 0.3582, 루뱅 200번 가운데 최고 0.4198(4묶음). 페이지랭크는 TS와 1e-6 안에서 같다.
- 배치는 점 사이 최소 0.170, 점과 남의 줄 사이 최소 0.052, 선 교차 34곳.

**별점** (가린 154칸의 RMSE)
- 책 평균 1.223 → 독자 버릇과 책 인기 1.124 → 행렬 분해 K=1/2/3 0.963/0.953/0.957. TS와의 차이는 0.00005 이하.
- 파일에는 없는 시험 계산: 이웃 기반(협업 필터링)은 이웃 1/3/8명일 때 1.225/1.047/1.015.

**종괴** (10겹 교차 검증 점수)
- 정확도 534/569 = 93.85%, AUC 0.9844. 악성 190개를 맞히고 22개를 놓쳤으며 헛경보는 13개. 모두 양성이라고만 해도 62.7%.
- 문턱별 놓친 악성/헛경보: 0.1은 4/65, 0.3은 13/34, 0.7은 35/2, 0.9는 54/1.
- TS로 열 묶음을 다시 배운 점수와의 차이는 최대 0.0005(저장할 때 소수 셋째 자리로 반올림한 몫).

**사진**
- JPEG 품질(PSNR): 고양이 39.1, 커피 37.8, 로켓 39.7, 은하 36.0, 벽돌 43.3 dB.


### 쓸 때 주의할 점
- **가라테 라이선스**: BSD 3-Clause라 고지문을 함께 실어야 한다. 시험 빌드에서 주석은 사라졌으므로 출처 화면에 `KARATE_LICENSE`를 보여 주어야 한다.
- **별점 라이선스**: CC BY-SA 4.0이다. 이 표를 고쳐 만든 표도 같은 조건을 따른다.
- **자전거 회귀**: `BIKE_OPEN`을 쓴다. `BIKE_DAYS`에는 대여 0회인 12일과 일부만 운영한 하루가 들어 있다.
- **포아송 화면(18번)**: 직선은 −14.6℃ 아래에서만 음수가 되어, 자료에서는 가장 추운 날 하루뿐이다. 전체 오차는 포아송이 직선보다 크므로 "더 잘 맞힌다"고 쓰면 안 된다.
- **주간 흐름**: 하루 합계에서는 약하다(금 18,634, 일 15,297). 뚜렷한 무늬는 `BIKE_HOURLY`에 있다(요일×시각 평균의 R² 0.751). 이 8주에는 공휴일 8월 15일이 들어 있다.
- **휴일 열**: 원자료 그대로다. 5/5, 5/7, 6/13, 9/26이 빠져 있다.
- **가라테 8번(논문의 9번)**: 최소 절단, 피들러 벡터, 라벨 퍼뜨리기가 모두 틀렸다. 회장 쪽 사람이었는데 사범 편으로 갔다는 설명은 2차 자료로만 확인했다.
- **별점 표본**: 16권을 모두 읽은 57명 가운데 별점이 거의 한결같은 5명을 빼고 무작위로 뽑은 24명이라, 책을 많이 읽는 사람들이다. 시드는 120개 가운데 개선 폭이 중앙값인 것을 골랐다. K=1–3의 차이가 작아 "취향은 두 가지가 정답"이라고 쓸 수 없다.
- **종괴**: 평가에는 `z`를 쓴다(확률은 시그모이드(z)). `TUMOR_MODEL`은 전체로 배운 것이라 새 값을 넣어 보는 용도다. 의료 진단이 아니라는 문구가 필요하다.
- **사진**: `gray96`과 `rgb96`은 부를 때마다 새 배열을 준다. 벽돌은 처음부터 흑백이다. 색이 필요한 화면만 `photos-rgb.ts`를 부른다.

### 넣지 않은 것
- 우주비행사와 카메라맨 사진은 사람 얼굴이라 뺐다. 달과 동전은 라이선스가 분명하지 않아 뺐고, 독수리는 내려받을 수 없었다.

### 원본
- 자전거: https://archive.ics.uci.edu/dataset/560/seoul+bike+sharing+demand . GitHub 저장소 3곳의 CSV가 sha256까지 같고, 자료를 만든 이의 저장소는 제목 줄만 다르다.
- 가라테: https://networkx.org/documentation/stable/reference/generated/networkx.generators.social.karate_club_graph.html
- 사진: https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data (README에는 라이선스가 없어 같은 폴더 `_fetchers.py`에서 확인)
- 별점: https://github.com/zygmuntz/goodbooks-10k
- 종괴: https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic

## 손글씨 숫자 `src/worlds/digits/`
- 그림: `digits28()`(28×28 시험 600장), `train28()`(학습 200장), `digits8()`(8×8 시험 1,000장), `train8()`. `one(d, i)`로 한 장, `d.labels[i]`가 답. 0이 빈 종이이고 1이 먹이다. 열 장마다 0–9가 한 번씩 나온다. 쓰는 묶음만 부른다.
- 모델: `loadCnn()`, `loadMlp()` → `.forward(img)`가 확률과 층마다의 값(conv1·pool1·conv2·pool2·hidden)을 준다. `.graph(…)`는 기울기까지 구하는 텐서, `score(logits, k)`는 답 하나의 점수. `slide(img, dx, dy)`로 옮기고, 직접 쓴 숫자는 `normalize`로 맞춘 뒤 넣는다. `shrink`는 28×28을 8×8로.
- `Pad.svelte`: 붓으로 쓰는 판 (`bind:value`, 본보기 숫자를 놓는 `show(digit, style)`).
- 잰 값 `measured.ts`: 시험 10,000장에서 cnn 98.98%, mlp 96.0%. 그림을 4칸 옮기면 cnn 98.2%, mlp 87.3%. 옮긴 그림을 보지 않고 배운 모델은 74.1%와 32.2%. “합성곱이라서 옮겨도 괜찮다”고만 쓰면 틀린다. 옮긴 그림을 보며 배운 몫이 크다.
- 출처 표시: `SOURCE` (MNIST, CC BY-SA 3.0).

## 낱말 지도 `src/worlds/words/`
- `words.ts`: `WORDS`(559개, 갈래와 지도 자리 `xy`), `vec`, `similarity`, `nearest`, `mix`, `analogy`, `plane`(몇 낱말을 평면에). `analogies.ts`: 잘되는 계산 `GOOD` 15개, 실패하는 셈 `BAD` 8개, 전체 성적 `TRIED`(221개 가운데 1위 116개, 3위 안 149개), 관계별 성적 `RELATIONS`.
- `pieces.ts`(300 KB, `await import`): 글자 조각의 벡터. `build('떡뽁이')`로 처음 보는 말의 벡터를 만들고 `why`로 조각마다의 몫을 본다. `UNSEEN`은 넣어 볼 만한 말. `ngrams.ts`: 자모와 글자 조각 나누기.
- `word2vec.ts` + `corpus.ts`: 직접 쓴 작은 말뭉치로 브라우저에서 몇 초 안에 배운다. 잘되는 설정이 파일 머리에 적혀 있다.
- `bias.ts`: 직업 낱말의 치우침. 머리말의 주의를 반드시 지킨다(흔들림이 상관없는 낱말보다 조금 클 뿐이다. 실제 직업의 성비를 말하지 않는다).
- 조심: 이 벡터는 글자 조각으로 만든 것이라 끝 글자가 같은 말도 가까워진다. ‘왕 − 남자 + 여자’의 답을 계산에 쓴 낱말을 빼고 고른 것임을 화면에 밝힌다. 출처 `SOURCE` (CC BY-SA 4.0).

## 작은 이야기 세계 `src/worlds/story/`
- `const gpt = await loadGpt()` → `gpt.forward(begin('민수는 공원에'))` 가 자리마다의 점수 `logits`, 주목 `attn[층][머리][자리][보이는 자리]`, 층마다의 값 `resid`를 준다. `gpt.cache()`와 한 조각씩 넣기(`step`), `pick(logits, rng, { T, topK, topP })`, `softmax`. `loadDraft()`는 더 작은 초안 모델.
- `tokens.ts`: `tokenize`, `encode`, `begin`, `decode`, `piece`, `kindOf`(조사, 이름, 음식 …). `corpus.ts`: `STORIES` 200편(주제 10가지, 배운 것과 안 배운 것), `SAME_WORD`(글자는 같고 뜻이 다른 낱말이 든 문장).
- `grad.ts`: 같은 GPT를 기울기까지 구하는 텐서로. 미세 조정, LoRA, 지식 증류에 쓴다.
- 크기: 층 3, 머리 4, d 80, 문맥 64, 가중치 293,920개. 초안은 층 1, 머리 2, d 32, 36,864개.
- 잰 값 `MEASURED`: 안 배운 이야기에서 퍼플렉서티 1.50(초안 1.79), 다음 조각을 맞힌 비율 84.5%(79.8%), 받침에 맞는 조사에 준 확률 99.99%, 남은 개수를 맞힌 비율은 56%뿐이다. 추측 디코딩에서 초안이 받아들여질 확률 0.899.
- 머리가 보는 것(층.머리, 0부터 센다. 안 배운 이야기에서 잰 평균 주목):
  - 1.3은 다시 나올 이름의 앞자리에서 앞에 나온 그 이름을 본다(0.91). 이 머리를 끄면 다시 나온 이름의 손실이 0.48에서 3.14로 뛴다. 다시 나올 물건도 이 머리가 찾는다(0.68).
  - 1.0과 2.0은 수의 앞자리에서 앞에 나온 수를 본다(0.94, 0.96). 1.3과 2.1은 높임말 앞자리에서 어른을 본다(0.61, 0.53).
  - 0.1과 0.0은 조사에서 바로 앞 낱말을 본다(0.31, 0.28).
  - ‘되풀이를 이어 쓰는 머리’(유도 머리)는 이 모델에 없다. 낱말 20개를 두 번 되풀이해도 이어 쓰지 못한다(맞힌 비율 0.02). 있는 것처럼 쓰지 않는다.
- 조심: 아주 좁은 이야기 세계만 안다. 큰 언어 모델과 같은 원리이지만 아는 것과 할 수 있는 일은 견줄 수 없다고 화면에 적는다. 출처 `STORY_SOURCE` (직접 만듦, CC0).

## 운동장 그림 `src/worlds/scene/`
- `scene.ts`: `makeScene(seed, opt?)`가 화면용 도형과 96×96 화소 `img`, 정답(상자, 마스크, 관절)을 함께 준다. `addItem`, `moveItem`, `removeItem`으로 물체를 고쳐 `buildScene`에 다시 넣는다. 화면에는 `SceneArt.svelte`. 종류 6가지 `CLASSES`: 사람, 공, 강아지, 가방, 나무, 골대.
- `model.ts`: `const m = await loadScene(['yolo'])`처럼 쓸 머리만 부른다(`yolo rcnn unet mask pose prompt present`). `m.backbone(scene.img)`를 그림마다 한 번 부르고 그 결과를 머리에 넣는다. 거르기 `confident`, `detect`, `propose`, `rcnn`.
- `geom.ts`: `iou`, `nmsSteps`(한 단계씩), `match`, `averagePrecision`, `maskPath`(확률 지도의 윤곽선), `paste`. `explain.ts`: `saliency`, `gradCam`, `occlude`.
- 그림 한 장에 몇 밀리초 걸린다. 화면에는 보이는 그림에서 그 자리에서 잰 값을 쓰고, 전체 성적은 `measured.ts`의 `MEASURED`(시험 그림 600장)에서 가져온다.

| 머리 | 성적 |
|---|---|
| YOLO | mAP@0.5 0.879 (공 0.75, 가방 0.76이 가장 낮다), 4분의 3 넘게 겹쳐야 할 때 0.619 |
| Faster R-CNN | mAP@0.5 0.911, 후보 24개가 물체의 94.9%를 덮는다 |
| U-Net | 평균 IoU 0.840. 건너뛰는 길을 끊으면 0.711 (사람 0.82 → 0.60) |
| Mask R-CNN | 정답 상자 안에서 마스크 IoU 0.81 (사람 0.75, 나무 0.93). 이 머리만 `tools/train/scene_mask.py`로 겹쳐 선 사람까지 갈라 오리도록 따로 배웠다 |
| 자세 | PCK@0.1 79.9%. 보이는 관절 84.0%, 가려진 관절 45.4%, 손목 67% |
| 물어서 오리기 | 점 하나 0.55–0.62, 상자 0.70. 점 하나로는 자주 틀리니 고칠 점을 더 찍게 한다 |
| 있는지 맞히기 | 94.4% |

- 조심: 사람은 얼굴과 피부색이 없는 납작한 그림이다. 실제 사진에서는 통하지 않는 모델임을 한 줄로 밝힌다. 출처 `SCENE_SOURCE` (직접 만듦, CC0).

## 소리 `src/worlds/sound/`
- `audio.ts`: `load(name)`으로 1초(16,000개) 소리를 꺼내고 `play`로 들려준다(단추를 누르는 동작 안에서). `record`는 마이크(소리는 기기 밖으로 나가지 않는다. 못 하면 까닭을 돌려준다). `CLIPS`는 세 사람이 여덟 낱말(yes no up down left right go stop)을 말한 녹음, 나머지는 만든 소리.
- `dsp.ts`: `fft stft logMel mfcc griffinLim toDb addNoise resample speechSpan dct melFilter`. 표는 `S[시간 칸][높이 칸]`.
- `synth.ts`: `tone chord bell chirp scale twins`, 한글을 읽는 `speak(text, { voice, pitch, speed })`(소리 단위가 언제 들리는지 `parts`로 준다. 로봇 같은 목소리다), `FORMANTS`.
- `model.ts`: `loadCtc()`(시간마다 글자 확률, `collapse`, `wordLogProb`), `loadSeq()`(받아쓰기와 한국어로 옮기기, 시험 녹음에서 낱말을 맞힌 비율 95.8%와 95.9%), `loadWave()`(WaveNet, 8 kHz, 홀소리 다섯을 조건으로), `loadWaveSamples()`(미리 만든 소리 네 벌).
- 조심: 여덟 낱말 말고는 배운 적이 없다. 다른 말을 넣으면 여덟 낱말 가운데 하나처럼 적는다. 출처 `SOUND_SOURCE` (Speech Commands, CC BY 4.0)와 “직접 만든 소리”.
