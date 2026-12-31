"""유방 종괴 자료(569줄)에서 값 여섯 가지를 뽑고, 배우지 않은 줄에 매긴 로지스틱 회귀 점수를 붙인다.

    python -I tools/train/data_tumor.py <프로젝트의 src/data>

자료: Breast Cancer Wisconsin (Diagnostic), Wolberg·Mangasarian·Street·Street (1993), UCI Machine Learning Repository, doi:10.24432/C5DW2B, CC BY 4.0.
scikit-learn 1.10 의 load_breast_cancer() 에 든 사본을 쓴다. 의료 진단용이 아니라 분류를 설명하기 위한 자료 예시다.
"""
import pathlib, sys
import numpy as np
from sklearn.datasets import load_breast_cancer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

out = pathlib.Path(sys.argv[1])
D = load_breast_cancer()
COLS = [0, 1, 4, 5, 7, 8]
assert [D.feature_names[c] for c in COLS] == ['mean radius', 'mean texture', 'mean smoothness', 'mean compactness', 'mean concave points', 'mean symmetry']
X, y = D.data[:, COLS], 1 - D.target  # 1 악성, 0 양성
assert X.shape == (569, 6) and y.sum() == 212
model = lambda: make_pipeline(StandardScaler(), LogisticRegression(max_iter=10000, tol=1e-10))  # L2 벌점 1 (기본값)
fold, z = np.zeros(569, int), np.zeros(569)
for k, (tr, te) in enumerate(StratifiedKFold(10, shuffle=True, random_state=0).split(X, y)):
    fold[te] = k
    z[te] = model().fit(X[tr], y[tr]).decision_function(X[te])
z = np.round(z, 3)
m = model().fit(X, y)
sc, lr = m[0], m[1]
cm = confusion_matrix(y, z > 0)
auc, ap = roc_auc_score(y, z), average_precision_score(y, z)
print('혼동 행렬 [[양성→양성, 양성→악성], [악성→양성, 악성→악성]]', cm.tolist(), '정확도', round((cm[0, 0] + cm[1, 1]) / 569, 4), 'AUC', round(auc, 5), 'AP', round(ap, 5))
print('모두 양성이라고 하면', round(357 / 569, 4), '점수 범위', z.min(), z.max(), '같은 점수', 569 - len(np.unique(z)))
for th in (.1, .3, .5, .7, .9):
    c = confusion_matrix(y, 1 / (1 + np.exp(-z)) > th)
    print(f'문턱 {th}: 놓친 악성 {c[1, 0]}, 잘못 잡은 양성 {c[0, 1]}')

num = lambda v: np.format_float_positional(v, trim='-').lstrip('0') or '0'
row = lambda i: f"[{y[i]},{','.join(num(v) for v in X[i])},{str(z[i]).replace('0.', '.') if abs(z[i]) < 1 else np.format_float_positional(z[i], trim='-')},{fold[i]}]"
rows = '\n'.join('\t' + ','.join(row(i) for i in range(s, min(s + 6, 569))) + ',' for s in range(0, 569, 6))
arr = lambda a, d=6: '[' + ', '.join(f'{v:.{d}g}' for v in a) + ']'
(out / 'tumor.ts').write_text(f'''/*
  유방에 생긴 덩어리 569개에서 가는 바늘로 세포를 뽑아 찍은 사진으로 세포핵의 생김새를 잰 값과, 그 덩어리가 악성이었는지의 기록.
  Breast Cancer Wisconsin (Diagnostic) (Wolberg 외 1993, UCI Machine Learning Repository, doi:10.24432/C5DW2B), CC BY 4.0. scikit-learn 의 사본에서 여섯 가지 값만 뽑았다.
  https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic
  tools/train/data_tumor.py 가 만든 파일이다. 손으로 고치지 않는다.
  분류와 혼동 행렬을 설명하기 위한 자료 예시다. 의료 진단에 쓰는 것이 아니다.

  z 는 로지스틱 회귀의 점수다. 자료를 열 묶음으로 나누어, 자기 묶음을 빼고 배운 모델이 매겼다(그러므로 모두 처음 보는 줄에 매긴 점수다).
  확률 = 1 / (1 + e^−z). 확률 0.5(z = 0)에서 자르면 {cm[0, 0] + cm[1, 1]}개({(cm[0, 0] + cm[1, 1]) / 5.69:.1f}%)를 맞히지만, 악성 212개 가운데 {cm[1, 0]}개를 놓친다.
*/
export const TUMOR_SOURCE = '유방 종괴의 세포핵 측정값 569개 (Wolberg 외 1993, UCI 자료 저장소, CC BY 4.0)';
export const TUMOR_CLASSES = ['양성', '악성'] as const;
/** 여섯 가지 값. 세포핵 여러 개에서 잰 값의 평균이고, 단위는 원자료에 적혀 있지 않다 */
export const TUMOR_FEATURES = [
	{{ key: 'radius', name: '반지름', note: '가운데에서 테두리까지의 평균 거리' }},
	{{ key: 'texture', name: '얼룩', note: '밝기가 고르지 않은 정도' }},
	{{ key: 'smoothness', name: '울퉁불퉁함', note: '이웃한 반지름끼리의 차이' }},
	{{ key: 'compactness', name: '둥글지 않은 정도', note: '원에 가까우면 작고, 길쭉하거나 들쭉날쭉하면 크다' }},
	{{ key: 'concave', name: '오목한 곳', note: '테두리에서 안으로 파인 곳이 많은 정도' }},
	{{ key: 'symmetry', name: '비대칭', note: '긴 축의 양쪽이 어긋난 정도' }}
] as const;

export interface Tumor {{
	/** 0 양성(357개), 1 악성(212개) */
	y: 0 | 1;
	/** TUMOR_FEATURES 차례의 값 여섯 개 */
	x: readonly number[];
	/** 배우지 않은 모델이 매긴 점수(로짓). 0보다 크면 악성 쪽 */
	z: number;
	/** 교차 검증에서 든 묶음 0…9 */
	fold: number;
}}
/* [악성, 반지름, 얼룩, 울퉁불퉁함, 둥글지 않은 정도, 오목한 곳, 비대칭, 점수, 묶음] */
const ROWS: readonly (readonly [0 | 1, number, number, number, number, number, number, number, number])[] = [
{rows}
];
export const TUMORS: readonly Tumor[] = ROWS.map(([y, a, b, c, d, e, f, z, fold]) => ({{ y, x: [a, b, c, d, e, f], z, fold }}));

/** 569개를 모두 배운 로지스틱 회귀. 확률 = 시그모이드(bias + Σ w[k]·(x[k] − mean[k]) / sd[k]) */
export const TUMOR_MODEL = {{
	mean: {arr(sc.mean_, 8)},
	sd: {arr(sc.scale_, 8)},
	w: {arr(lr.coef_[0], 8)},
	bias: {lr.intercept_[0]:.8g}
}} as const;

/** 계산이 맞는지 견주어 보는 기준값 (z 를 0 에서 자른 표와 ROC 곡선 아래 넓이) */
export const TUMOR_CHECK = {{
	/** 악성을 악성으로, 악성을 양성으로(놓침), 양성을 악성으로(헛경보), 양성을 양성으로 */
	tp: {cm[1, 1]}, fn: {cm[1, 0]}, fp: {cm[0, 1]}, tn: {cm[0, 0]},
	auc: {auc:.6f}
}} as const;
''')
p = m.predict_proba(X)[:, 1]
print('모두 배운 모델의 앞 줄 확률', np.round(p[[0, 19, 100, 300, 568]], 6).tolist())
print('tumor.ts', (out / 'tumor.ts').stat().st_size)
