/*
  목차와 시뮬레이션 이름표. 사이트의 모든 순서(앞뒤 이동, 목차, 찾아보기)는 여기서 나온다.
  번호 n 은 처음 받은 목록의 번호이고, 읽는 순서는 CHAPTERS 가 정한다.
*/
import { FULL } from './fullname';

export type Compute = 'live' | 'mini' | 'replay';
export interface Entry {
	n: number; slug: string; name: string; en: string;
	/** 제목 옆에 적는 정식 이름. [우리말 용어, 영어 이름] */
	full: readonly [string, string];
	/** 이 시뮬레이션이 답하는 물음 하나 */
	question: string;
	/** 처음 발표된 해. 근거는 그 편의 ‘역사’ */
	year: number;
	/** live 브라우저가 바로 계산, mini 줄인 모델을 실제로 계산, replay 미리 계산한 결과 */
	compute: Compute;
	/** 1 처음 배우는 사람, 2 앞의 것을 본 사람, 3 식을 읽을 수 있는 사람 */
	level: 1 | 2 | 3;
	/** 처음 받은 목록의 분류 */
	field: string; group: string;
	ch: number; sec: string;
}
export interface Chapter { n: number; part: number; slug: string; title: string; question: string; sections: { title: string; items: number[] }[] }

/** 대분류. 장 이름과 묶음 이름까지, 이 분야에서 두루 쓰는 말만 쓴다 */
export const PARTS = ['알고리즘', '머신러닝', '딥러닝', '강화학습', '생성 AI', '신뢰할 수 있는 AI'] as const;

/* 묶음이 하나뿐인 장은 묶음 이름을 장 이름과 똑같이 적는다. 그러면 목차에서 한 번만 보인다 */
export const CHAPTERS: Chapter[] = [
	{ n: 1, part: 0, slug: 'search', title: '탐색', question: '가능한 경우가 너무 많을 때, 무엇부터 해 보면 좋을까?', sections: [
		{ title: '탐색', items: [1, 2, 3, 4, 5, 6] }
	] },
	{ n: 2, part: 0, slug: 'optimization', title: '최적화', question: '모두 따져 볼 수 없을 때, 가장 좋은 답에 어떻게 다가갈까?', sections: [
		{ title: '최적화', items: [7, 8, 10, 9, 11] }
	] },
	{ n: 3, part: 0, slug: 'rules', title: '규칙 추론', question: '사람의 지식을 규칙으로 적어 주면 기계도 판단할 수 있을까?', sections: [
		{ title: '규칙 추론', items: [12, 13, 14] }
	] },
	{ n: 4, part: 1, slug: 'regression', title: '회귀·시계열', question: '지난 기록에 꼭 맞는 선이 앞으로도 잘 맞을까?', sections: [
		{ title: '회귀', items: [15, 16, 17, 18] },
		{ title: '시계열', items: [63, 64, 65] }
	] },
	{ n: 5, part: 1, slug: 'classification', title: '분류·앙상블', question: '규칙을 적어 주지 않아도, 예시만 보고 종류를 맞힐 수 있을까?', sections: [
		{ title: '분류', items: [19, 20, 21, 23, 24] },
		{ title: '의사결정나무·앙상블', items: [25, 26, 30, 27, 28, 29] },
		{ title: '모델 평가', items: [31, 32, 33] }
	] },
	{ n: 6, part: 1, slug: 'unsupervised', title: '비지도 학습', question: '정답을 알려 주는 사람이 없어도 배울 수 있을까?', sections: [
		{ title: '군집', items: [35, 36, 37, 38, 39, 40] },
		{ title: '이상 탐지', items: [47, 48, 49] },
		{ title: '차원 축소', items: [42, 43, 44, 41, 46] }
	] },
	{ n: 7, part: 1, slug: 'probability', title: '확률 모델', question: '단서가 모자라거나 틀릴 수도 있을 때, 얼마나 믿어야 할까?', sections: [
		{ title: '베이즈 추론', items: [55, 22, 56, 62] },
		{ title: '마르코프 모델', items: [57, 58, 59, 60, 61] }
	] },
	{ n: 8, part: 1, slug: 'recommendation', title: '추천·연결망', question: '말한 적도 없는데, 앱은 내가 좋아할 것을 어떻게 알까?', sections: [
		{ title: '추천 시스템', items: [50, 51, 52] },
		{ title: '연결망 분석', items: [53, 54] }
	] },
	{ n: 9, part: 2, slug: 'neural-networks', title: '신경망 기초', question: '고쳐야 할 숫자가 수천 개일 때, 무엇을 얼마나 고칠지 어떻게 알까?', sections: [
		{ title: '신경망 구조', items: [67, 68] },
		{ title: '경사하강법·역전파', items: [69, 72, 70] },
		{ title: '깊은 신경망 학습', items: [73, 75, 106, 74] }
	] },
	{ n: 10, part: 2, slug: 'language', title: '자연어 처리', question: '‘배가 고프다’의 배와 ‘배를 탔다’의 배를 컴퓨터는 어떻게 구별할까?', sections: [
		{ title: '텍스트 분석', items: [84, 86, 85] },
		{ title: '단어 임베딩', items: [87, 88, 89] },
		{ title: '순환 신경망·어텐션', items: [90, 91, 92, 93, 100] },
		{ title: '트랜스포머', items: [94, 95, 96, 97, 98, 99] }
	] },
	{ n: 11, part: 2, slug: 'vision', title: '컴퓨터 비전', question: '컴퓨터에게 사진은 숫자가 빼곡한 표인데, 거기서 사람과 공을 어떻게 찾을까?', sections: [
		{ title: '합성곱 신경망', items: [104, 105, 107] },
		{ title: '객체 탐지·분할', items: [111, 112, 113, 114, 115, 116] },
		{ title: '적은 사진으로 배우기', items: [118, 117, 121, 77] },
		{ title: '대조학습', items: [108, 119] },
		{ title: '비전 트랜스포머', items: [109, 120, 110] }
	] },
	{ n: 12, part: 2, slug: 'graphs', title: '그래프 신경망', question: '누구와 이어져 있는지를 보고 그 사람을 알 수 있을까?', sections: [
		{ title: '그래프 신경망', items: [80, 81, 82, 83] }
	] },
	{ n: 13, part: 2, slug: 'sound', title: '음성 처리', question: '공기의 떨림에서 어떻게 말을 알아들을까?', sections: [
		{ title: '소리 분석', items: [101, 45, 66] },
		{ title: '음성 인식', items: [102, 103] },
		{ title: '음성 합성', items: [153, 154] }
	] },
	{ n: 14, part: 3, slug: 'reinforcement', title: '강화학습 기초', question: '정답은 알려 주지 않고 점수만 알려 줘도 잘하게 될까?', sections: [
		{ title: '강화학습 기초', items: [125, 126, 127, 128] }
	] },
	{ n: 15, part: 3, slug: 'deep-reinforcement', title: '심층 강화학습', question: '겪을 수 있는 상황이 셀 수 없이 많으면 점수표 대신 무엇을 쓸까?', sections: [
		{ title: '심층 강화학습', items: [129, 130, 131, 132, 133] }
	] },
	{ n: 16, part: 3, slug: 'planning', title: '계획·모방·협력', question: '혼자 부딪치며 배우는 것보다 빠른 길이 있을까?', sections: [
		{ title: '계획·모방·협력', items: [135, 136, 137, 134] }
	] },
	{ n: 17, part: 4, slug: 'images', title: '이미지·3D 생성', question: '그림 만드는 AI는 있는 그림을 오려 붙이는 걸까?', sections: [
		{ title: '압축과 복원', items: [71, 138, 139, 140, 141] },
		{ title: 'GAN·확산 모델', items: [142, 144, 145, 146] },
		{ title: '스타일·조건 제어', items: [143, 147, 152] },
		{ title: '이미지 변환', items: [149, 148, 150, 151] },
		{ title: '3D 생성', items: [155, 156] }
	] },
	{ n: 18, part: 4, slug: 'llm', title: '대규모 언어 모델(LLM)', question: '다음 말을 고르기만 하는데 어떻게 대답이 될까?', sections: [
		{ title: 'LLM 원리', items: [157, 158, 159, 160, 161] },
		{ title: 'LLM 학습', items: [168, 169, 170, 171] },
		{ title: 'LLM 활용', items: [163, 164, 166, 165] }
	] },
	{ n: 19, part: 4, slug: 'efficiency', title: '모델 경량화', question: '같은 답을 더 적은 계산으로 낼 수 있을까?', sections: [
		{ title: '모델 경량화', items: [76, 173, 172, 174, 175] }
	] },
	{ n: 20, part: 5, slug: 'explainable', title: '설명 가능한 AI', question: 'AI가 왜 그렇게 답했는지 들여다볼 수 있을까?', sections: [
		{ title: '설명 가능한 AI', items: [123, 34, 122, 162] }
	] },
	{ n: 21, part: 5, slug: 'security', title: '보안·개인정보 보호', question: 'AI는 얼마나 쉽게 속고, 내 기록은 어떻게 지킬까?', sections: [
		{ title: '보안·개인정보 보호', items: [124, 167, 78, 79] }
	] }
];

type Row = [slug: string, name: string, en: string, question: string, year: number, compute: Compute, level: 1 | 2 | 3];
const T: Record<number, Row> = {
	1: ['bfs-dfs', '너비·깊이 우선 탐색', 'BFS · DFS', '갈림길이 나올 때마다 어느 쪽부터 가 볼까?', 1959, 'live', 1],
	2: ['dijkstra', '다익스트라', 'Dijkstra', '칸마다 걸리는 시간이 다르면 어떤 길이 가장 빠를까?', 1959, 'live', 1],
	3: ['a-star', 'A* 탐색', 'A* Search', '도착점이 어느 쪽인지 안다면 덜 헤맬 수 있을까?', 1968, 'live', 1],
	4: ['backtracking', '제약 충족', 'Backtracking', '서로 싸우는 조건을 모두 지키는 답을 어떻게 찾을까?', 1965, 'live', 1],
	5: ['minimax', '미니맥스·알파베타 가지치기', 'Minimax', '상대도 최선을 다한다면 지금 어디에 두어야 할까?', 1950, 'live', 1],
	6: ['mcts', '몬테카를로 트리 탐색', 'MCTS', '끝까지 다 읽을 수 없는 게임에서는 무엇을 믿고 둘까?', 2006, 'live', 2],
	7: ['hill-climbing', '언덕 오르기', 'Hill Climbing', '늘 더 높은 쪽으로만 가면 꼭대기에 닿을까?', 1958, 'live', 1],
	8: ['simulated-annealing', '담금질 기법', 'Simulated Annealing', '가끔 내려가 주면 오히려 더 높이 오를 수 있을까?', 1983, 'live', 1],
	9: ['genetic', '유전 알고리즘', 'Genetic Algorithm', '답끼리 섞고 조금씩 바꾸면 더 좋은 답이 나올까?', 1975, 'live', 1],
	10: ['pso', '입자 군집 최적화', 'Particle Swarm', '서로 가장 좋은 자리를 알려 주며 찾으면 얼마나 빨라질까?', 1995, 'live', 1],
	11: ['ant-colony', '개미 군집 최적화', 'Ant Colony', '열 곳을 다 들러야 한다면 어떤 차례로 도는 게 가장 짧을까?', 1991, 'live', 1],
	12: ['logic', '논리 추론', 'Logical Inference', '아는 사실 몇 개에서 어디까지 알아낼 수 있을까?', 1956, 'live', 1],
	13: ['expert-system', '전문가 시스템', 'Expert System', '전문가의 지식을 규칙으로 적어 주면 전문가처럼 진단할까?', 1965, 'live', 1],
	14: ['fuzzy', '퍼지 논리', 'Fuzzy Logic', '‘조금 덥다’를 기계는 어떻게 알아들을까?', 1965, 'live', 1],
	15: ['linear-regression', '선형회귀', 'Linear Regression', '흩어진 점 사이로 선 하나를 긋는다면 어디에 그을까?', 1805, 'live', 1],
	16: ['polynomial', '다항회귀', 'Polynomial Regression', '선을 많이 구부릴수록 더 잘 맞힐까?', 1815, 'live', 1],
	17: ['ridge-lasso', '릿지·라쏘 회귀', 'Ridge · Lasso', '휘어지는 데 벌점을 매기면 무엇이 달라질까?', 1970, 'live', 2],
	18: ['poisson', '포아송 회귀', 'Poisson Regression', '개수를 세는 문제에 직선을 쓰면 왜 이상해질까?', 1972, 'live', 2],
	19: ['knn', 'K-최근접 이웃', 'KNN', '가까운 몇 마리에게 물어보면 종을 맞힐 수 있을까?', 1951, 'live', 1],
	20: ['logistic', '로지스틱 회귀', 'Logistic Regression', '맞다 아니다 대신 몇 퍼센트라고 답할 수 있을까?', 1958, 'live', 1],
	21: ['softmax', '소프트맥스 회귀', 'Softmax Regression', '셋 중 하나를 고를 때 점수를 어떻게 확률로 바꿀까?', 1969, 'live', 2],
	22: ['naive-bayes', '나이브 베이즈', 'Naive Bayes', '단서들이 서로 상관없다고 치면 셈이 얼마나 쉬워질까?', 1961, 'live', 1],
	23: ['lda', '선형판별분석', 'LDA', '어느 방향에서 바라보아야 두 무리가 가장 잘 갈라질까?', 1936, 'live', 2],
	24: ['svm', '서포트 벡터 머신', 'SVM', '가를 수 있는 선이 많다면 어느 선이 가장 안전할까?', 1992, 'live', 2],
	25: ['decision-tree', '의사결정나무', 'Decision Tree', '스무고개를 할 때 무엇부터 물어야 할까?', 1984, 'live', 1],
	26: ['random-forest', '랜덤 포레스트', 'Random Forest', '조금씩 다르게 배운 나무 백 그루가 투표하면 나아질까?', 2001, 'live', 1],
	27: ['adaboost', '에이다부스트', 'AdaBoost', '틀린 문제만 더 열심히 보면 약한 모델도 강해질까?', 1995, 'live', 2],
	28: ['gradient-boosting', '그래디언트 부스팅', 'GBM', '앞사람이 틀린 만큼만 이어받아 맞히면 어떻게 될까?', 1999, 'live', 2],
	29: ['xgboost', 'XGBoost·LightGBM', 'XGBoost · LightGBM', '같은 부스팅을 어떻게 수십 배 빠르게 할까?', 2014, 'live', 3],
	30: ['stacking', '투표·스태킹', 'Voting · Stacking', '서로 다른 모델의 답을 어떻게 하나로 모을까?', 1992, 'live', 2],
	31: ['cross-validation', '교차 검증', 'K-fold', '운 좋게 쉬운 문제만 풀었는지 어떻게 알까?', 1974, 'live', 1],
	32: ['roc', '혼동 행렬·ROC 곡선', 'Confusion Matrix · ROC', '94% 맞혔다는 말만 듣고 믿어도 될까?', 1954, 'live', 1],
	33: ['smote', 'SMOTE', 'SMOTE', '백에 셋뿐인 것을 어떻게 배우게 할까?', 2002, 'live', 2],
	34: ['shap', 'SHAP', 'SHAP', '여러 단서가 함께 낸 답에서 저마다의 몫은 얼마일까?', 2017, 'live', 2],
	35: ['k-means', 'K-평균', 'K-Means', '누가 어느 무리인지 모르는데, 어떻게 셋으로 나눌까?', 1957, 'live', 1],
	36: ['hierarchical', '계층적 군집', 'Hierarchical Clustering', '몇 무리인지 정하지 않고 묶을 수 있을까?', 1951, 'live', 1],
	37: ['dbscan', 'DBSCAN', 'DBSCAN', '초승달처럼 휜 무리는 어떻게 묶을까?', 1996, 'live', 1],
	38: ['mean-shift', '평균 이동', 'Mean Shift', '사람이 많은 쪽으로 계속 걸으면 어디에 닿을까?', 1975, 'live', 2],
	39: ['gmm', '가우시안 혼합 모델', 'GMM · EM', '두 무리에 반씩 걸친 점은 어떻게 할까?', 1977, 'live', 2],
	40: ['spectral', '스펙트럼 군집', 'Spectral Clustering', '줄로 이은 다음 가장 약한 곳을 끊으면 무리가 나뉠까?', 1997, 'live', 3],
	41: ['som', '자기조직화 지도', 'SOM', '그물 한 장을 자료 위에 덮으면 지도가 될까?', 1982, 'live', 2],
	42: ['pca', 'PCA', 'PCA', '그림자를 어느 방향으로 비추어야 모양이 가장 많이 남을까?', 1901, 'live', 2],
	43: ['svd', 'SVD', 'SVD', '사진 한 장을 몇 겹으로 나누면 몇 겹까지 버려도 될까?', 1873, 'live', 2],
	44: ['nmf', 'NMF', 'NMF', '더하기만 써서 나누면 왜 알아볼 수 있는 조각이 나올까?', 1999, 'live', 3],
	45: ['ica', 'ICA', 'ICA', '섞여 버린 두 목소리를 다시 나눌 수 있을까?', 1994, 'live', 3],
	46: ['tsne-umap', 't-SNE·UMAP', 't-SNE · UMAP', '64차원에서 이웃이던 것을 종이 위에서도 이웃으로 둘 수 있을까?', 2008, 'live', 2],
	47: ['isolation-forest', '아이솔레이션 포레스트', 'Isolation Forest', '아무렇게나 선을 그으면 왜 이상한 점이 먼저 혼자 남을까?', 2008, 'live', 1],
	48: ['lof', 'LOF', 'LOF', '드문 곳에 있으면 모두 이상한 것일까?', 2000, 'live', 2],
	49: ['one-class-svm', '원클래스 SVM', 'One-Class SVM', '정상만 보고도 이상한 것을 가려낼 수 있을까?', 1999, 'live', 3],
	50: ['apriori', '연관 규칙', 'Apriori', '함께 담긴 물건을 다 세지 않고 어떻게 짝을 찾을까?', 1994, 'live', 1],
	51: ['collaborative', '협업 필터링', 'Collaborative Filtering', '취향이 닮은 친구의 별점으로 내 별점을 맞힐 수 있을까?', 1992, 'live', 1],
	52: ['matrix-factorization', '행렬 분해', 'Matrix Factorization', '아무도 말해 주지 않은 취향을 숫자로 찾아낼 수 있을까?', 2006, 'live', 2],
	53: ['pagerank', '페이지랭크', 'PageRank', '친구가 많은 사람과 중요한 친구를 둔 사람 중 누가 더 중요할까?', 1998, 'live', 1],
	54: ['louvain', '루뱅 알고리즘', 'Louvain', '모임이 갈라진다면 어디에서 갈라질까?', 2008, 'live', 2],
	55: ['bayes', '베이즈 추정', 'Bayesian Inference', '새 증거가 나올 때마다 생각을 얼마나 바꾸어야 할까?', 1763, 'live', 1],
	56: ['bayes-net', '베이지안 네트워크', 'Bayesian Network', '잔디가 젖었다. 비가 왔을까, 물을 뿌렸을까?', 1985, 'live', 2],
	57: ['markov', '마르코프 연쇄', 'Markov Chain', '오늘만 알면 먼 훗날의 날씨도 짐작할 수 있을까?', 1906, 'live', 1],
	58: ['mcmc', 'MCMC', 'Metropolis', '모양을 모르는 산을 발자국만으로 그려 낼 수 있을까?', 1953, 'live', 2],
	59: ['hmm', 'HMM·비터비', 'HMM · Viterbi', '우산만 보고 지난 며칠의 날씨를 알아맞힐 수 있을까?', 1966, 'live', 2],
	60: ['kalman', '칼만 필터', 'Kalman Filter', '떨리는 신호와 어림셈 중 어느 쪽을 얼마나 믿을까?', 1960, 'live', 2],
	61: ['particle', '파티클 필터', 'Particle Filter', '어디 있는지 모르는 로봇이 벽만 보고 제자리를 알아낼까?', 1993, 'live', 2],
	62: ['bayes-opt', '베이지안 최적화', 'Bayesian Optimization', '한 번 재는 값이 아주 비싸다면 다음에는 어디를 재 볼까?', 1975, 'live', 3],
	63: ['holt-winters', '지수평활', 'Holt–Winters', '방금 본 값과 지난주 이맘때의 값 중 무엇을 더 믿을까?', 1960, 'live', 1],
	64: ['arima', 'ARIMA', 'ARIMA', '어제의 어긋남이 오늘까지 남아 있을까?', 1970, 'live', 3],
	65: ['prophet', 'Prophet', 'Prophet', '추세와 요일과 휴일을 따로 떼어 더하면 맞힐 수 있을까?', 2017, 'live', 2],
	66: ['dtw', '동적 시간 워핑', 'DTW', '빠르게 한 말과 느리게 한 말이 같은 말인지 어떻게 알까?', 1968, 'live', 2],
	67: ['perceptron', '퍼셉트론', 'Perceptron', '틀릴 때마다 선을 조금 돌리면 언젠가 다 맞힐까?', 1958, 'live', 1],
	68: ['mlp', '다층 신경망', 'MLP', '선 여러 개를 겹치면 구부러진 경계도 그릴 수 있을까?', 1986, 'live', 1],
	69: ['gradient-descent', '경사하강법', 'Gradient Descent', '발밑의 기울기만 보고 가장 낮은 곳까지 갈 수 있을까?', 1847, 'live', 1],
	70: ['backprop', '역전파', 'Backpropagation', '답이 틀렸을 때 누구 탓이 얼마인지 어떻게 나눌까?', 1986, 'live', 2],
	71: ['hopfield', '호프필드 네트워크', 'Hopfield Network', '반쯤 지워진 글자를 보고 원래 글자를 떠올릴 수 있을까?', 1982, 'live', 1],
	72: ['optimizers', '옵티마이저', 'Momentum · RMSProp · Adam', '같은 골짜기를 누가 가장 빨리 내려갈까?', 1964, 'live', 2],
	73: ['init', '가중치 초기화', 'Xavier · He', '시작하는 숫자를 잘못 고르면 무슨 일이 생길까?', 2010, 'live', 2],
	74: ['dropout', '드롭아웃', 'Dropout', '배우는 동안 일부러 몇 칸을 끄면 왜 더 잘할까?', 2012, 'live', 2],
	75: ['normalization', '배치·층 정규화', 'BatchNorm · LayerNorm', '층을 지날 때마다 값을 다시 고르게 맞추면 무엇이 좋아질까?', 2015, 'live', 2],
	76: ['distillation', '지식 증류', 'Knowledge Distillation', '정답보다 선생의 망설임을 배우는 편이 나을까?', 2015, 'mini', 2],
	77: ['maml', 'MAML', 'MAML', '무엇이든 빨리 배울 수 있는 출발점이 있을까?', 2017, 'mini', 3],
	78: ['federated', '연합 학습', 'FedAvg', '자료를 한곳에 모으지 않고 함께 배울 수 있을까?', 2016, 'live', 2],
	79: ['differential-privacy', '차분 프라이버시', 'Differential Privacy', '일부러 거짓말을 섞으면 비밀을 지키면서 셀 수 있을까?', 2006, 'live', 2],
	80: ['node2vec', 'Node2Vec', 'Node2Vec · DeepWalk', '줄을 따라 걸어 다니기만 해도 사람을 알 수 있을까?', 2016, 'live', 2],
	81: ['gcn', 'GCN', 'GCN', '두 사람만 알려 주면 나머지 서른두 명은 어느 편일까?', 2016, 'live', 2],
	82: ['gat', '그래프 어텐션', 'GAT', '모든 이웃의 말을 똑같이 들어야 할까?', 2017, 'live', 3],
	83: ['mpnn', '메시지 패싱 신경망', 'MPNN', '원자끼리 쪽지를 주고받으면 분자의 성질을 알 수 있을까?', 2017, 'live', 3],
	84: ['tf-idf', 'TF-IDF', 'TF-IDF', '자주 나온 낱말이 중요한 낱말일까?', 1972, 'live', 1],
	85: ['n-gram', 'N-gram 언어 모델', 'N-gram', '앞의 한두 낱말만 보고 다음 낱말을 맞힐 수 있을까?', 1948, 'live', 1],
	86: ['topic-model', '토픽 모델', 'Topic Model · LDA', '글 묶음이 무슨 이야기인지 읽지 않고 알 수 있을까?', 2003, 'live', 2],
	87: ['word2vec', 'Word2Vec·GloVe', 'Word2Vec · GloVe', '곁에 오는 낱말만 보고 뜻을 짐작할 수 있을까?', 2013, 'live', 1],
	88: ['fasttext', 'FastText', 'FastText', '처음 보는 낱말의 뜻을 생김새로 짐작할 수 있을까?', 2016, 'live', 2],
	89: ['transe', 'TransE', 'TransE', '한국에서 서울로 가는 화살표를 일본에 대면 어디를 가리킬까?', 2013, 'live', 2],
	90: ['rnn', 'RNN', 'RNN', '한 낱말씩 읽으면서 앞 내용을 얼마나 기억할까?', 1990, 'mini', 1],
	91: ['lstm', 'LSTM·GRU', 'LSTM · GRU', '무엇을 남기고 무엇을 지울지 기계가 정할 수 있을까?', 1997, 'mini', 2],
	92: ['seq2seq', 'Seq2Seq', 'Seq2Seq', '문장 전체를 숫자 한 줄에 담았다가 다시 꺼낼 수 있을까?', 2014, 'mini', 2],
	93: ['attention', '어텐션', 'Attention', '한 낱말을 옮길 때 원문의 어디를 다시 보아야 할까?', 2014, 'mini', 2],
	94: ['self-attention', '셀프 어텐션', 'Self-Attention', '문장 속 ‘그것’이 무엇인지 어떻게 알아낼까?', 2017, 'mini', 2],
	95: ['positional', '위치 인코딩', 'Sinusoidal · RoPE', '모두 한꺼번에 읽으면 순서는 어떻게 알까?', 2017, 'live', 3],
	96: ['transformer', '트랜스포머', 'Transformer', '낱말 하나가 층을 지나며 어떻게 바뀔까?', 2017, 'mini', 2],
	97: ['bert', 'BERT', 'BERT', '가린 낱말을 앞뒤를 다 보고 맞히면 무엇을 배울까?', 2018, 'mini', 2],
	98: ['sentence-bert', '문장 임베딩', 'Sentence-BERT', '낱말이 하나도 겹치지 않아도 같은 뜻인 줄 알 수 있을까?', 2019, 'mini', 2],
	99: ['t5', 'T5', 'T5', '번역도 요약도 분류도 모두 글쓰기로 바꿀 수 있을까?', 2019, 'mini', 2],
	100: ['mamba', '맘바', 'Mamba', '다시 돌아보지 않고도 긴 글을 기억할 수 있을까?', 2023, 'mini', 3],
	101: ['spectrogram', '스펙트로그램', 'Fourier Transform', '물결 하나에 섞인 높은 소리와 낮은 소리를 어떻게 나눌까?', 1946, 'live', 1],
	102: ['ctc', 'CTC', 'CTC', '글자가 어디서 시작하는지 몰라도 받아쓸 수 있을까?', 2006, 'mini', 3],
	103: ['whisper', 'Whisper', 'Whisper', '듣기와 쓰기를 한 모델이 함께 하면 무엇이 달라질까?', 2022, 'mini', 2],
	104: ['convolution', '합성곱 필터', 'Convolution', '작은 창 하나로 사진에서 테두리를 찾을 수 있을까?', 1968, 'live', 1],
	105: ['cnn', 'CNN', 'CNN', '내가 쓴 숫자를 기계는 무엇을 보고 읽을까?', 1989, 'mini', 1],
	106: ['resnet', 'ResNet', 'ResNet', '층을 더 쌓았는데 왜 더 못하게 될까?', 2015, 'mini', 2],
	107: ['mobilenet', 'MobileNet', 'MobileNet', '휴대전화에서도 돌리려면 계산을 어디서 줄일까?', 2017, 'live', 2],
	108: ['siamese', '샴 네트워크', 'Triplet Loss', '두 글씨가 같은 숫자인지 처음 보는 것도 알 수 있을까?', 1993, 'mini', 2],
	109: ['vit', 'ViT', 'Vision Transformer', '사진을 조각내어 글처럼 읽으면 어떻게 될까?', 2020, 'mini', 2],
	110: ['clip', 'CLIP', 'CLIP', '사진과 문장을 같은 지도에 놓을 수 있을까?', 2021, 'mini', 2],
	111: ['yolo', 'YOLO', 'YOLO', '사진을 한 번만 보고 모든 물체를 찾을 수 있을까?', 2015, 'mini', 2],
	112: ['faster-rcnn', 'Faster R-CNN', 'Faster R-CNN', '물체가 있을 만한 자리부터 고르면 더 정확할까?', 2015, 'mini', 2],
	113: ['unet', 'U-Net', 'U-Net', '사진의 모든 점에 이름표를 붙일 수 있을까?', 2015, 'mini', 2],
	114: ['mask-rcnn', 'Mask R-CNN', 'Mask R-CNN', '겹쳐 선 두 사람을 따로따로 오려 낼 수 있을까?', 2017, 'mini', 3],
	115: ['sam', 'SAM', 'Segment Anything', '한 번 콕 찍기만 하면 그 물체를 오려 줄까?', 2023, 'mini', 2],
	116: ['vitpose', '자세 추정', 'ViTPose', '사진 속 사람의 팔꿈치가 어디인지 어떻게 짚을까?', 2022, 'mini', 2],
	117: ['transfer', '전이 학습', 'Transfer Learning', '다른 일을 배운 눈을 빌려 쓰면 몇 장이면 될까?', 2013, 'mini', 1],
	118: ['mixup', '데이터 증강', 'Augmentation · Mixup', '반은 3이고 반은 8인 사진으로 배우면 나아질까?', 2017, 'mini', 2],
	119: ['simclr', '대조학습', 'SimCLR', '이름표 없이 같은 것과 다른 것을 배울 수 있을까?', 2020, 'mini', 2],
	120: ['mae', '마스크 오토인코더', 'MAE', '사진의 4분의 3을 가리고 채우게 하면 무엇을 배울까?', 2021, 'mini', 2],
	121: ['active-learning', '능동 학습', 'Active Learning', '이름표를 몇 장만 더 붙일 수 있다면 어느 것부터 물을까?', 1994, 'live', 1],
	122: ['grad-cam', 'Grad-CAM', 'Grad-CAM', '모델은 사진의 어디를 보고 그렇게 답했을까?', 2016, 'mini', 2],
	123: ['lime', 'LIME', 'LIME', '속을 볼 수 없는 모델에게 왜 그랬냐고 물을 수 있을까?', 2016, 'mini', 1],
	124: ['fgsm', '적대적 예제', 'FGSM', '눈에 띄지 않게 바꾼 사진으로 모델을 속일 수 있을까?', 2014, 'mini', 2],
	125: ['bandit', '멀티암드 밴딧', 'UCB · Thompson', '잘 나오는 기계를 찾으면서 손해도 줄일 수 있을까?', 1933, 'live', 1],
	126: ['value-iteration', '가치 반복·정책 반복', 'MDP', '지도를 다 안다면 칸마다 얼마나 좋은 자리인지 셀 수 있을까?', 1957, 'live', 2],
	127: ['td-learning', '몬테카를로·TD 학습', 'Monte Carlo · TD', '끝까지 가 보고 배울까, 한 걸음마다 배울까?', 1988, 'live', 2],
	128: ['q-learning', 'Q-러닝·SARSA', 'Q-Learning · SARSA', '지도도 없이 부딪혀 보기만 해서 길을 익힐 수 있을까?', 1989, 'live', 1],
	129: ['dqn', 'DQN', 'DQN', '칸이 셀 수 없이 많으면 점수표를 무엇으로 바꿀까?', 2013, 'mini', 2],
	130: ['reinforce', '정책 경사', 'REINFORCE', '잘된 판의 행동을 조금 더 자주 하게 하면 될까?', 1992, 'mini', 2],
	131: ['a2c', '액터-크리틱', 'A2C', '옆에서 평가해 주는 짝이 있으면 덜 흔들릴까?', 1983, 'mini', 3],
	132: ['ppo', 'PPO', 'PPO', '한 번에 너무 많이 바뀌지 않게 붙잡으면 무엇이 좋을까?', 2017, 'mini', 3],
	133: ['sac', 'SAC', 'SAC', '세기까지 정해야 하는 행동은 어떻게 배울까?', 2018, 'mini', 3],
	134: ['alphazero', '알파제로', 'AlphaZero', '기보 없이 저 혼자 두기만 해도 강해질까?', 2017, 'mini', 3],
	135: ['world-model', '월드 모델', 'Dyna · Dreamer', '머릿속에서 연습하면 실제로 덜 부딪쳐도 될까?', 1990, 'live', 2],
	136: ['imitation', '모방 학습', 'Behavior Cloning · DAgger', '잘하는 사람을 따라 하기만 하면 왜 길을 벗어날까?', 1988, 'live', 2],
	137: ['qmix', '다중 에이전트 강화학습', 'QMIX', '함께 받은 점수에서 누가 잘했는지 어떻게 알까?', 2018, 'live', 3],
	138: ['rbm', 'RBM', 'RBM', '보이는 칸과 숨은 칸이 서로를 흔들면 무엇을 배울까?', 1986, 'live', 3],
	139: ['autoencoder', '오토인코더', 'Autoencoder', '그림을 숫자 두 개로 줄였다가 되살릴 수 있을까?', 1987, 'mini', 1],
	140: ['vae', 'VAE', 'VAE', '빈자리를 짚어도 그럴듯한 그림이 나오게 하려면?', 2013, 'mini', 2],
	141: ['vq-vae', 'VQ-VAE', 'VQ-VAE', '그림을 정해진 조각 번호로만 적을 수 있을까?', 2017, 'mini', 3],
	142: ['gan', 'GAN', 'GAN', '속이려는 쪽과 가려내려는 쪽이 겨루면 어떻게 될까?', 2014, 'live', 2],
	143: ['stylegan', 'StyleGAN', 'StyleGAN', '굵은 모양과 잔무늬를 따로 바꿀 수 있을까?', 2018, 'mini', 3],
	144: ['flow', '정규화 흐름', 'Normalizing Flow', '반죽을 찢지 않고 늘여서 원하는 모양을 만들 수 있을까?', 2014, 'mini', 3],
	145: ['diffusion', '확산 모델', 'Diffusion', '잡음을 조금씩 걷어 내면 없던 그림이 나올까?', 2015, 'mini', 1],
	146: ['flow-matching', '플로 매칭', 'Flow Matching', '잡음에서 그림까지 곧은 길로 갈 수 있을까?', 2022, 'mini', 3],
	147: ['latent-diffusion', '잠재 확산', 'Stable Diffusion', '그림 대신 줄인 숫자에서 잡음을 걷으면 무엇이 좋을까?', 2021, 'mini', 2],
	148: ['style-transfer', '신경 스타일 변환', 'Neural Style Transfer', '사진의 내용은 두고 붓질만 바꿀 수 있을까?', 2015, 'live', 2],
	149: ['srcnn', '초해상도', 'SRCNN', '흐린 사진에서 사라진 점을 되찾을 수 있을까?', 2014, 'mini', 1],
	150: ['pix2pix', 'Pix2Pix', 'Pix2Pix', '밑그림과 완성본의 짝을 보여 주면 색칠을 배울까?', 2016, 'mini', 2],
	151: ['cyclegan', 'CycleGAN', 'CycleGAN', '짝이 없는 두 사진 묶음으로도 바꾸는 법을 배울까?', 2017, 'mini', 3],
	152: ['controlnet', 'ControlNet', 'ControlNet', '스케치대로 그리게 하려면 어디에 말해 주어야 할까?', 2023, 'mini', 3],
	153: ['wavenet', 'WaveNet', 'WaveNet', '1초의 소리를 만들려면 다음 점을 몇 번 맞혀야 할까?', 2016, 'mini', 2],
	154: ['vits', 'VITS', 'VITS', '글자마다 얼마나 길게 소리 낼지 누가 정할까?', 2021, 'mini', 3],
	155: ['nerf', 'NeRF', 'NeRF', '사진 몇 장으로 찍지 않은 방향까지 볼 수 있을까?', 2020, 'mini', 2],
	156: ['gaussian-splatting', '3D 가우시안 스플래팅', '3D Gaussian Splatting', '흐릿한 물방울을 겹쳐 장면을 만들 수 있을까?', 2023, 'live', 2],
	157: ['bpe', 'BPE 토크나이저', 'BPE Tokenizer', '챗봇은 글자를 어떤 덩어리로 끊어 읽을까?', 1994, 'live', 1],
	158: ['gpt', 'GPT', 'GPT', '다음 말 맞히기만 연습한 모델이 이야기를 쓸 수 있을까?', 2018, 'mini', 1],
	159: ['sampling', '샘플링', 'Temperature · Top-k · Top-p', '늘 가장 그럴듯한 말만 고르면 좋은 글이 될까?', 2019, 'mini', 1],
	160: ['beam-search', '빔 서치', 'Beam Search', '당장 좋아 보이는 낱말이 끝까지 좋은 문장이 될까?', 1976, 'mini', 2],
	161: ['chain-of-thought', '사고의 사슬·자기 일관성', 'CoT · Self-Consistency', '풀이를 적게 하면 왜 덜 틀릴까?', 2022, 'mini', 2],
	162: ['sae', '희소 오토인코더', 'SAE', '모델 속에서 ‘비’를 뜻하는 자리를 찾을 수 있을까?', 2023, 'mini', 3],
	163: ['rag', 'RAG', 'RAG', '모르는 것을 물으면 찾아보고 답하게 할 수 있을까?', 2020, 'live', 1],
	164: ['hnsw', '벡터 검색', 'HNSW', '백만 개 가운데 가장 닮은 것을 다 보지 않고 찾을 수 있을까?', 2016, 'live', 2],
	165: ['vlm', '비전-언어 모델', 'VLM', '사진을 낱말처럼 바꾸어 넣으면 사진에 대해 답할까?', 2022, 'mini', 2],
	166: ['react', '에이전트', 'ReAct', '생각하고, 해 보고, 결과를 다시 보는 AI는 무엇이 다를까?', 2022, 'live', 1],
	167: ['watermark', 'AI 글 워터마크', 'Watermark', '읽어서는 모르는 표시를 글에 남길 수 있을까?', 2023, 'mini', 2],
	168: ['lora', 'LoRA', 'LoRA', '큰 모델을 거의 건드리지 않고 새 일을 가르칠 수 있을까?', 2021, 'mini', 2],
	169: ['rlhf', 'RLHF', 'RLHF', '더 나은 답을 고르기만 해도 모델이 배울까?', 2017, 'mini', 2],
	170: ['dpo', 'DPO', 'DPO', '채점하는 모델 없이 고른 답만으로 가르칠 수 있을까?', 2023, 'mini', 3],
	171: ['grpo', 'GRPO', 'GRPO', '여러 번 풀게 하고 평균보다 나은 풀이만 북돋우면 될까?', 2024, 'mini', 3],
	172: ['moe', '전문가 혼합', 'MoE', '질문마다 필요한 부분만 깨워 쓸 수 있을까?', 1991, 'mini', 2],
	173: ['quantization', '양자화', 'Quantization', '숫자를 여덟 단계로만 적어도 답이 그대로일까?', 1990, 'mini', 2],
	174: ['kv-cache', 'KV 캐시', 'KV Cache', '이미 읽은 말을 매번 다시 읽어야 할까?', 2017, 'mini', 2],
	175: ['speculative', '추측 디코딩', 'Speculative Decoding', '작은 모델이 먼저 쓰고 큰 모델이 검사하면 빨라질까?', 2022, 'mini', 2]
};

/* 처음 받은 목록의 분류: [끝 번호, 분야, 묶음] */
const ORIGIN: [number, string, string][] = [
	[6, '알고리즘', '탐색'], [11, '알고리즘', '최적화'], [14, '알고리즘', '규칙 추론'], [18, '머신러닝', '회귀'], [25, '머신러닝', '분류'], [30, '머신러닝', '앙상블'], [34, '머신러닝', '모델 평가'], [41, '머신러닝', '군집'],
	[46, '머신러닝', '차원 축소'], [49, '머신러닝', '이상 탐지'], [54, '머신러닝', '추천·연결망'], [62, '머신러닝', '확률 모델'], [66, '머신러닝', '시계열'], [71, '딥러닝', '신경망 기초'], [79, '딥러닝', '학습 기술'], [83, '딥러닝', '그래프 신경망'],
	[86, '자연어', '텍스트 분석'], [89, '자연어', '단어 임베딩'], [92, '자연어', '순환 신경망'], [100, '자연어', '트랜스포머'], [103, '자연어', '음성 인식'], [110, '비전', '이미지 인식'], [116, '비전', '객체 탐지·분할'], [121, '비전', '적은 사진으로 배우기'], [124, '비전', '설명 가능한 AI'],
	[128, '강화학습', '표 기반'], [133, '강화학습', '심층'], [137, '강화학습', '계획·모방·협력'], [147, '생성 AI', '이미지 생성'], [152, '생성 AI', '이미지 변환'], [156, '생성 AI', '소리·3D'], [162, '생성 AI', 'LLM 원리'], [167, '생성 AI', 'LLM 활용'], [171, '생성 AI', 'LLM 학습'], [175, '생성 AI', 'LLM 경량화']
];
export const FIELDS = [...new Set(ORIGIN.map((o) => o[1]))];

/** 읽는 순서대로 늘어놓은 전체 목록 */
export const ENTRIES: Entry[] = CHAPTERS.flatMap((c) => c.sections.flatMap((s) => s.items.map((n) => {
	const [slug, name, en, question, year, compute, level] = T[n], o = ORIGIN.find((q) => n <= q[0])!;
	return { n, slug, name, en, full: FULL[n], question, year, compute, level, field: o[1], group: o[2], ch: c.n, sec: s.title };
})));
export const bySlug = new Map(ENTRIES.map((e) => [e.slug, e]));
export const byNumber = new Map(ENTRIES.map((e) => [e.n, e]));

/** 처음 읽는 사람에게 권하는 길 (읽는 순서대로) */
const FIRST = [3, 15, 16, 25, 32, 35, 55, 68, 69, 104, 105, 87, 94, 128, 145, 158, 159, 163, 123];
export const STARTER = FIRST.map((n) => byNumber.get(n)!);
