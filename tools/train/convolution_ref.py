"""합성곱 필터 편(src/sims/convolution)의 시험이 견줄 값을 SciPy 로 만든다.

    python -I tools/train/convolution_ref.py        → tests/fixtures/convolution.json
"""
import base64, json, pathlib
import numpy as np
from scipy.signal import correlate2d

ROOT = pathlib.Path(__file__).resolve().parents[2]
raw = json.loads((ROOT / 'src/data/photos/gray96.json').read_text())
BOX = {'coffee': (16, 0, 72), 'brick': (20, 20, 48), 'rocket': (16, 24, 72), 'cat': (8, 4, 72)}
K = {'v': [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]], 'h': [[-1, -2, -1], [0, 0, 0], [1, 2, 1]], 'blur': [[1] * 3] * 3, 'sharp': [[0, -1, 0], [-1, 5, -1], [0, -1, 0]]}


def cover(start, r):
    """줄인 칸마다 원래 칸을 얼마나 덮는지"""
    a = np.arange(48)[:, None] * r + start
    j = np.arange(96)[None]
    return np.clip(np.minimum(a + r, j + 1) - np.maximum(a, j), 0, None)


def mark(a):
    """값이 하나라도 다르거나 자리가 바뀌면 달라지는 숫자 세 개"""
    a = a.ravel().astype(np.int64)
    return [int(a.sum()), int((a * a).sum()), int((a * np.arange(1, a.size + 1)).sum())]


out = {'shots': {}, 'random': []}
for name, (x, y, s) in BOX.items():
    g, r = np.frombuffer(base64.b64decode(raw[name]), np.uint8).reshape(96, 96).astype(np.float32) / np.float32(255), s / 48
    p = np.floor(cover(y, r) @ g.astype(float) @ cover(x, r).T / (r * r) * 100 + .5).astype(int)
    out['shots'][name] = {'photo': mark(p), **{k: {'mark': mark(np.pad(v := correlate2d(p, np.array(w), mode='valid'), 1)), 'row': v[20].tolist()} for k, w in K.items()}}
rnd = np.random.default_rng(104)
for _ in range(6):
    p, w = rnd.integers(0, 101, (48, 48)), rnd.integers(-5, 6, (3, 3))
    out['random'].append({'seed': p[0].tolist(), 'w': w.ravel().tolist(), 'mark': mark(np.pad(correlate2d(np.outer(p[0], p[1]) % 101, w, mode='valid'), 1)), 'other': p[1].tolist()})
f = ROOT / 'tests/fixtures/convolution.json'
f.write_text(json.dumps(out, separators=(',', ':')))
print(f, f.stat().st_size, '바이트')
