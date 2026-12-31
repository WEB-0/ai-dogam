"""34번 SHAP 의 작은 모델을 배우고 시험 기준값을 만든다.

    python tools/train/shap_bike.py <bike.json> [shap 패키지를 둔 폴더]
      → src/sims/shap/model.json, tests/shap.ref.json

bike.json 은 src/data/bike.ts 의 BIKE_OPEN(종일 빌려준 352일)을 그대로 적은 것이다.
모델: 깊이 3짜리 회귀 나무 25그루를 차례로 더한 그래디언트 부스팅(scikit-learn).
단서의 차례: 기온 ℃, 비 mm, 습도 %, 쉬는 날(주말이나 공휴일이면 1), 계절(0 봄 … 3 겨울).
모르는 단서는 352일의 값을 하나씩 넣어 본 예측의 평균으로 친다(개입 기대값). 그 위에서 섀플리 값을 모든 부분집합으로 정확히 구한다.
"""
import itertools, json, math, pathlib, sys, warnings
import numpy as np
if len(sys.argv) > 2:
    sys.path.insert(0, sys.argv[2])
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import KFold, cross_val_predict
warnings.filterwarnings('ignore')
HERE = pathlib.Path(__file__).resolve().parents[2]
D = json.load(open(sys.argv[1]))
X = np.array([[d['temp'], d['rain'], d['humidity'], float(d['holiday'] or d['dow'] in (0, 6)), d['season']] for d in D], float)
y = np.array([d['count'] for d in D], float)
new = lambda: GradientBoostingRegressor(n_estimators=25, max_depth=3, learning_rate=0.25, min_samples_leaf=10, random_state=0)
m = new().fit(X, y)
cv = cross_val_predict(new(), X, y, cv=KFold(10, shuffle=True, random_state=0))
miss, r2 = abs(y - cv).mean(), 1 - ((y - cv) ** 2).sum() / ((y - y.mean()) ** 2).sum()

trees = []
for (t,) in m.estimators_:
    t = t.tree_
    # 마디 하나: 물을 단서, 기준값, 왼쪽(이하), 오른쪽(초과). 잎이면 [−1, 더할 값]
    trees.append([[int(t.feature[i]), round(float(t.threshold[i]), 4), int(t.children_left[i]), int(t.children_right[i])] if t.feature[i] >= 0
                  else [-1, round(0.25 * float(t.value[i, 0, 0]), 3)] for i in range(t.node_count)])


def values(xs):
    """V[날, 아는 단서의 묶음]. 묶음은 두 자리 수로 적는다 (1 기온, 2 비, 4 습도, 8 쉬는 날, 16 계절)"""
    V = np.zeros((len(xs), 32))
    for s in range(32):
        on = [i for i in range(5) if s >> i & 1]
        B, Q = np.tile(X, (len(xs), 1)), np.repeat(xs, len(X), 0)
        B[:, on] = Q[:, on]
        V[:, s] = m.predict(B).reshape(len(xs), -1).mean(1)
    return V


def by_orders(v):
    """차례 120가지를 하나씩 따라가며 더한 평균"""
    out = np.zeros(5)
    for o in itertools.permutations(range(5)):
        s = 0
        for i in o:
            out[i] += (v[s | 1 << i] - v[s]) / 120
            s |= 1 << i
    return out


V = values(X)
year = np.array([by_orders(v) for v in V])
print(f'배우지 않은 날에서 평균 {miss:.0f}회 빗나감, R² {r2:.3f}. 합의 오차 {abs(year.sum(1) - V[:, 31] + V[:, 0]).max():.1e}')
(HERE / 'src/sims/shap/model.json').write_text(json.dumps(dict(base=round(float(m.init_.constant_[0, 0]), 3), trees=trees, miss=round(float(miss)), temp=[round(float(v)) for v in year[:, 0]]), separators=(',', ':')))

days = [i for i, d in enumerate(D) if d['date'] in ('2018-05-17', '2018-10-05', '2018-06-21', '2018-01-26', '2018-09-24')]
ref = dict(days=days, pred=[round(float(v), 3) for v in m.predict(X)], v=[[round(float(a), 4) for a in V[k]] for k in days], share=[[round(float(a), 4) for a in year[k]] for k in days])
if len(sys.argv) > 2:
    import shap
    e = shap.explainers.Exact(m.predict, shap.maskers.Independent(X, max_samples=len(X)))(X[days])
    t = shap.TreeExplainer(m, data=shap.maskers.Independent(X, max_samples=len(X)), feature_perturbation='interventional').shap_values(X[days])
    print('shap', shap.__version__, 'Exact 와의 차이', abs(e.values - year[days]).max(), 'TreeExplainer 와의 차이', abs(t - year[days]).max())
    ref['shap'] = [[round(float(a), 4) for a in r] for r in e.values]
(HERE / 'tests/shap.ref.json').write_text(json.dumps(ref))
