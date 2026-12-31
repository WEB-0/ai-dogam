"""123번 LIME 의 시험 기준값을 만든다 → tests/lime.ref.json
    python tools/train/lime_ref.py <자료 폴더> <lime 패키지를 푼 폴더>
  1. 조각 나누기: scikit-learn 의 AgglomerativeClustering(ward, 이웃한 화소끼리만)
  2. 몫 맞추기: lime 0.2.0.1 의 LimeBase.explain_instance_with_data (그림 설명과 같은 거리, 너비, 능형 회귀)
  3. 나 모델: scikit-learn 이 배운 무게로 낸 확률
<자료 폴더>/img.bin 은 시험(tests/lime.test.ts)이 쓰는 ‘잔디밭의 강아지’ 96×96×3 화소이다. 없으면 lime_data.mts 가 만든다.
"""
import json, pathlib, sys
import numpy as np
import sklearn.metrics
from sklearn.cluster import AgglomerativeClustering
from sklearn.feature_extraction.image import grid_to_graph
D, HERE = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, sys.argv[2])
from lime.lime_base import LimeBase

img = np.fromfile(D / 'img.bin', np.float32).reshape(96, 96, 3).astype(float)
yy, xx = np.mgrid[:96, :96]
F = np.concatenate([img.reshape(-1, 3), 0.32 * xx.reshape(-1, 1) / 96, 0.32 * yy.reshape(-1, 1) / 96], 1)
grid = grid_to_graph(96, 96)
ward = {}
for n in (6, 16, 30):
    lab = AgglomerativeClustering(n_clusters=n, linkage='ward', connectivity=grid).fit(F).labels_
    size = np.bincount(lab)
    # 조각을 넓은 차례로 다시 센다. 넓이가 같으면 먼저 나온 것부터
    first = [int(np.argmax(lab == k)) for k in range(n)]
    order = sorted(range(n), key=lambda k: (-size[k], first[k]))
    no = {k: i for i, k in enumerate(order)}
    ward[n] = dict(size=[int(size[k]) for k in order], first=[first[k] for k in order])

rs = np.random.RandomState(4)
Z = rs.randint(0, 2, (260, 16)); Z[0] = 1
w = rs.normal(0, 1.2, 16)
y = 1 / (1 + np.exp(-(Z @ w - 1 + 1.5 * Z[:, 3] * Z[:, 9])))
dist = sklearn.metrics.pairwise_distances(Z, Z[0].reshape(1, -1), metric='cosine').ravel()
base = LimeBase(lambda d: np.sqrt(np.exp(-(d ** 2) / 0.25 ** 2)), verbose=False, random_state=0)
fits = {}
for n in (20, 260):
    b0, exp, score, pred = base.explain_instance_with_data(Z[:n].astype(float), np.stack([1 - y, y], 1)[:n], dist[:n], 1, 16, feature_selection='none')
    e = dict(exp)
    fits[n] = dict(base=float(b0), w=[float(e[i]) for i in range(16)])

s = (HERE / 'src/sims/lime/weights.ts').read_text()
W = np.array([float(v) for v in s.split('w: [')[1].split(']')[0].split(',')]); b = float(s.split('{ b: ')[1].split(',')[0])
x = ((img.reshape(8, 12, 8, 12, 3).mean((1, 3)) - 0.75) * 5).reshape(-1)
out = dict(ward=ward, z=[''.join(map(str, r)) for r in Z], y=[round(float(v), 12) for v in y], fits=fits, lawn=float(1 / (1 + np.exp(-(x @ W + b)))))
(HERE / 'tests/lime.ref.json').write_text(json.dumps(out))
print({k: v['size'] for k, v in ward.items()}, fits[260]['base'], out['lawn'])
