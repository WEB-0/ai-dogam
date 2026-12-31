"""YOLO 쪽에 싣는 숫자(src/sims/yolo/rates.ts)를 PyTorch, NumPy, scikit-learn 으로 따로 재어 tests/yolo.ref.json 에 담는다.

    node --experimental-transform-types tools/train/scene_data.mjs <자료 폴더> 1 1 600      그림을 그리는 코드(scene.ts)를 고쳤으면 다시 만든다
    python tools/train/yolo_ref.py <자료 폴더>

브라우저 코드와 나누어 쓰는 것은 가중치 파일뿐이다. 상자를 풀고, 겹친 것을 지우고, 정답과 짝짓는 일을 여기서 다시 짰다.
"""
import json, pathlib, sys
import numpy as np
import torch
from sklearn.calibration import calibration_curve
from sklearn.metrics import average_precision_score
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from export_weights import unpacked
from scene_export import join
from scene_net import Flat

torch.set_num_threads(1)
W = ROOT / 'src/worlds/scene/weights'
net = Flat(join(unpacked({**json.loads((W / 'backbone.json').read_text()), **json.loads((W / 'yolo.json').read_text())})))
img, obj = np.load(sys.argv[1] + '/test_img.npy'), np.load(sys.argv[1] + '/test_obj.npy').astype(float)
with torch.no_grad():
    raw = torch.cat([net.yolo_raw(net.backbone(torch.from_numpy(img[a:a + 50]).permute(0, 3, 1, 2).float() / 255)) for a in range(0, len(img), 50)]).double().numpy()

sig = lambda z: 1 / (1 + np.exp(-z))
R, C = np.mgrid[0:12, 0:12]


def boxes(o):
    """[11, 12, 12] -> 점수, 종류, 상자 (144개)"""
    x, y, w, h = (C + .5 + 4 * sig(o[1]) - 2) * 8, (R + .5 + 4 * sig(o[2]) - 2) * 8, 16 * np.exp(np.clip(o[3], -4, 3)), 16 * np.exp(np.clip(o[4], -4, 3))
    p = np.exp(o[5:] - o[5:].max(0)); p = p / p.sum(0)
    b = np.stack([x - w / 2, y - h / 2, x + w / 2, y + h / 2], -1).clip(0, 96)
    return (sig(o[0]) * p.max(0)).ravel(), p.argmax(0).ravel(), b.reshape(-1, 4)


def overlap(a, b):
    """a 하나와 b 여럿이 겹친 비율"""
    w = np.minimum(a[2], b[:, 2]) - np.maximum(a[0], b[:, 0]); h = np.minimum(a[3], b[:, 3]) - np.maximum(a[1], b[:, 1])
    i = np.where((w > 0) & (h > 0), w * h, 0)
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1]) - i
    return np.where(u > 0, i / np.where(u > 0, u, 1), 0)


score, hit, best, kind, things = [], [], [], [], 0
for n in range(len(img)):
    s, c, b = boxes(raw[n])
    t = obj[n][obj[n, :, 0] >= 0]
    things += len(t)
    alive, free = np.ones(144, bool), np.ones(len(t), bool)
    for i in np.argsort(-s, kind='stable'):
        if not alive[i]:
            continue
        alive[(c == c[i]) & (overlap(b[i], b) > .5)] = False
        if not len(t):  # 물체가 하나도 없는 그림
            score.append(s[i]); hit.append(False); best.append(0.); kind.append(c[i])
            continue
        v = np.where(t[:, 0] == c[i], overlap(b[i], t[:, 1:5]), 0)
        open_ = np.where(free, v, -1)
        k = int(open_.argmax())
        ok = open_[k] >= .5
        if ok:
            free[k] = False
        score.append(s[i]); hit.append(ok); best.append(v.max()); kind.append(c[i])
score, hit, best, kind = np.array(score), np.array(hit), np.array(best), np.array(kind)
use = score > .01
edge = np.linspace(0, 1, 21)
where = np.minimum(19, (score * 20).astype(int))
prob_true, prob_pred = calibration_curve(hit[use], score[use], n_bins=20, strategy='uniform')
out = {
    'things': things,
    'found': [round(float(hit[score > k / 100].sum() / things), 4) for k in range(96)],
    'right': [round(float(hit[score > k / 100].mean()), 4) for k in range(96)],
    'n': [int((use & (where == b)).sum()) for b in range(20)],
    'hit': [round(float(v), 4) for v in prob_true],
    'iou': [round(float(best[use & (where == b)].mean()), 4) for b in range(20) if (use & (where == b)).any()],
    'ap': [round(float(average_precision_score(hit[kind == k], score[kind == k])) * float(hit[kind == k].sum()) / float((obj[:, :, 0] == k).sum()), 4) for k in range(6)],
}
(ROOT / 'tests/yolo.ref.json').write_text(json.dumps(out))
print('물체', things, '50%', out['found'][50], out['right'][50], '15%', out['found'][15], out['right'][15], '\n', out['hit'], '\n', out['iou'], '\nAP', out['ap'])
