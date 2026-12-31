"""NMF 편의 기준값. node tools/train/nmf.mts <in.json> 이 적은 자료와 처음 값으로 scikit-learn 과 numpy, SciPy 를 돌린다.
python nmf_ref.py in.json tests/nmf.ref.json"""
import json, sys, warnings
import numpy as np, sklearn
from scipy.optimize import nnls
from sklearn.decomposition import NMF

warnings.filterwarnings("ignore")
d = json.load(open(sys.argv[1])); n, m, r = d["n"], d["m"], 16
X = np.zeros((n, m)); at = d["at"]
for i in range(n): X[i, d["cell"][at[i]:at[i + 1]]] = d["ink"][at[i]:at[i + 1]]
A0 = np.array(d["A"]).reshape(n, r); P0 = np.array(d["Q"]).reshape(m, r).T.copy()
off = lambda Y: float(np.sqrt(np.mean((X - Y) ** 2)))
out = {"sklearn": sklearn.__version__, "rounds": {}}
for t in (1, 10, 100):
    f = NMF(r, init="custom", solver="cd", tol=0, max_iter=t, shuffle=False); A = f.fit_transform(X, W=A0.copy(), H=P0.copy()); P = f.components_
    out["rounds"][t] = {"off": off(A @ P), "A": A[[0, 24, 57, 199]].round(9).tolist(), "P": P[:, [150, 231, 252, 300]].T.round(9).tolist()}
# 빼기도 쓸 때 더 줄일 수 없는 한계: 센 겹 r개만 남긴 SVD
s = np.linalg.svd(X, compute_uv=False); out["svd"] = {k: float(np.sqrt((s[k:] ** 2).sum() / (n * m))) for k in (2, 4, 6, 8, 12, 16, 20, 24, 28, 32)}
# 조각을 그대로 두고 글씨 한 장에 쓸 양 (SciPy nnls, numpy lstsq)
Q = P / P.max(1, keepdims=True); Q = np.round(Q * 255) / 255
out["amounts"] = {i: {"plus": nnls(Q.T, X[i])[0].round(7).tolist(), "both": np.linalg.lstsq(Q.T, X[i], rcond=None)[0].round(7).tolist()} for i in (24, 4, 182)}
json.dump(out, open(sys.argv[2], "w"), separators=(",", ":")); print({k: round(v["off"], 6) for k, v in out["rounds"].items()}, out["svd"])
