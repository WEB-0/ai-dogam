"""Faster R-CNN 쪽에 싣는 숫자(src/sims/faster-rcnn/rates.ts)를 PyTorch 와 NumPy 로 따로 재어 tests/faster-rcnn.ref.json 에 담는다.

    node --experimental-transform-types tools/train/scene_data.mjs <자료 폴더> 1 1 3000     그림을 그리는 코드(scene.ts)를 고쳤으면 다시 만든다
    python tools/train/faster_ref.py <자료 폴더>

브라우저 코드와 나누어 쓰는 것은 가중치 파일뿐이다. 자리를 고르고, 겹친 것을 지우고, 정답과 짝짓는 일을 여기서 다시 짰다.
"""
import json, pathlib, sys
import numpy as np
import torch
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from export_weights import unpacked
from scene_export import join
from scene_net import Flat

torch.set_num_threads(1)
W, FEW, MOST, SOME, TOUCH, WANT = ROOT / 'src/worlds/scene/weights', 600, 100, 24, .3, .9  # 자리의 수를 바꾸며 재는 것은 앞의 600장만
net = Flat(join(unpacked({k: v for n in ('backbone', 'yolo', 'rcnn') for k, v in json.loads((W / f'{n}.json').read_text()).items()})))
img, obj = np.load(sys.argv[1] + '/test_img.npy'), np.load(sys.argv[1] + '/test_obj.npy').astype(float)
kinds = np.array([(obj[:, :, 0] == k).sum() for k in range(6)])
things = int((obj[:FEW, :, 0] >= 0).sum())


def table(a, b):
    """겹친 비율의 표 [a, b]"""
    w = np.minimum(a[:, None, 2], b[None, :, 2]) - np.maximum(a[:, None, 0], b[None, :, 0])
    h = np.minimum(a[:, None, 3], b[None, :, 3]) - np.maximum(a[:, None, 1], b[None, :, 1])
    i = np.clip(w, 0, None) * np.clip(h, 0, None)
    s = lambda t: (t[:, 2] - t[:, 0]) * (t[:, 3] - t[:, 1])
    u = s(a)[:, None] + s(b)[None] - i
    return np.where(u > 0, i / np.where(u > 0, u, 1), 0)


def thin(box, score, kind, thr, most=10 ** 9):
    """점수가 높은 것부터 남기고 같은 종류의 많이 겹친 것을 지운다. 남긴 차례대로 번호"""
    v, keep, dead = table(box, box), [], np.zeros(len(box), bool)
    for i in np.argsort(-score, kind='stable'):
        if dead[i]:
            continue
        keep.append(int(i))
        if len(keep) == most:
            break
        dead |= (v[i] > thr) & (kind == kind[i])
    return keep


def pair(box, kind, t):
    """점수가 높은 차례로 놓인 상자들을 정답과 짝짓는다. 상자마다 맞음/틀림, 정답마다 찾음/놓침"""
    v = np.where(kind[:, None] == t[None, :, 0], table(box, t[:, 1:5]), 0) if len(t) and len(box) else np.zeros((len(box), len(t)))
    free, ok = np.ones(len(t), bool), np.zeros(len(box), bool)
    for i in range(len(box)):
        if not free.any():
            break
        k = int(np.where(free, v[i], -1).argmax())
        if v[i, k] >= .5:
            ok[i], free[k] = True, False
    return ok, ~free


reach, found, wrong, saved = np.zeros(MOST), np.zeros(MOST), np.zeros(MOST), 0
hits = {'yolo': [], 'faster': []}
with torch.no_grad():
    for n in range(len(img)):
        f = net.backbone(torch.from_numpy(img[n:n + 1]).permute(0, 3, 1, 2).float() / 255)
        t = obj[n][obj[n, :, 0] >= 0]
        z, b, c = net.yolo_decode(net.yolo_raw(f))
        p = torch.softmax(c[0], -1)
        s, k, b = (torch.sigmoid(z[0]) * p.max(-1).values).double().numpy(), p.argmax(-1).numpy(), b[0].clamp(0, 96).double().numpy()
        keep = thin(b, s, k, .5)
        ok, _ = pair(b[keep], k[keep], t)
        hits['yolo'] += list(zip(s[keep], ok, k[keep]))
        z, b, _ = net.rpn_decode(net.rpn_raw(f))
        z, b = torch.sigmoid(z[0]).double().numpy(), b[0].clamp(0, 96)
        big = np.flatnonzero(((b[:, 2:] - b[:, :2]) > 1).all(1).numpy())
        keep = big[thin(b[big].double().numpy(), z[big], np.zeros(len(big)), .7, MOST)]
        seat = b[torch.from_numpy(keep)]
        y, d = net.roi(f, seat, torch.zeros(len(seat), dtype=torch.long))
        y = torch.softmax(y, -1).double().numpy()
        k, s = y[:, 1:].argmax(1), y[:, 1:].max(1)
        fine = net.shift(seat, d / torch.tensor([10., 10., 5., 5.])).clamp(0, 96).double().numpy()
        near = table(seat.double().numpy(), t[:, 1:5]) >= TOUCH if len(t) else np.zeros((len(seat), 0), bool)
        for a in range(1, MOST + 1) if n < FEW else ():
            on = np.flatnonzero(s[:a] > .5)
            on = on[thin(fine[on], s[on], k[on], .5)] if len(on) else on
            ok, got = pair(fine[on], k[on], t)
            hit = near[:a].any(0)
            reach[a - 1] += hit.sum(); found[a - 1] += got.sum(); wrong[a - 1] += (~ok).sum(); saved += int((got & ~hit).sum())
        keep = thin(fine[:SOME], s[:SOME], k[:SOME], .5)
        ok, _ = pair(fine[keep], k[keep], t)
        hits['faster'] += list(zip(s[keep], ok, k[keep]))


def even(rows):
    s, ok, k = (np.array(v) for v in zip(*rows))
    o = np.argsort(-s, kind='stable')
    s, ok, k = s[o], ok[o].astype(bool), k[o]
    at = np.flatnonzero(np.cumsum(ok) / np.arange(1, len(ok) + 1) >= WANT).max() + 1
    return {'conf': round(float(s[at - 1]), 4), 'all': round(float(ok[:at].sum() / kinds.sum()), 4), 'by': [round(float((ok[:at] & (k[:at] == c)).sum() / kinds[c]), 4) for c in range(6)]}


out = {'things': things, 'more': int(kinds.sum()), 'reach': (reach / things).round(4).tolist(), 'found': (found / things).round(4).tolist(), 'wrong': (wrong / FEW).round(4).tolist(), 'saved': saved, 'even': {k: even(v) for k, v in hits.items()}}
(ROOT / 'tests/faster-rcnn.ref.json').write_text(json.dumps(out))
print('물체', things, '짚지 않고 찾음', saved, *[f'\n{a}: 짚음 {out["reach"][a - 1]} 찾음 {out["found"][a - 1]} 틀림 {out["wrong"][a - 1]}' for a in (1, 5, 8, 24, 100)], '\n', out['even'])
