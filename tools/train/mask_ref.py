"""Mask R-CNN 쪽에 싣는 숫자(src/sims/mask-rcnn/rates.ts)를 PyTorch, NumPy, SciPy 로 따로 재어 tests/mask-rcnn.ref.json 에 담는다.

    node --experimental-transform-types tools/train/mask_rates.mts <그림 폴더>          겹친 두 사람의 그림을 이 폴더에 남긴다
    python tools/train/mask_ref.py <그림 폴더> <자료 폴더>                               자료 폴더는 scene_data.mjs 가 만든 것 (test_img, test_inst, test_obj)

브라우저 코드와 나누어 쓰는 것은 가중치 파일과 그림뿐이다. 상자를 찾아 겹친 것을 지우고, 마스크를 그림 자리에 놓고, 덩어리를 세고, 정답과 견주는 일을 여기서 다시 짰다.
"""
import json, pathlib, sys
import numpy as np
import torch
import torch.nn.functional as F
from scipy import ndimage
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from export_weights import unpacked
from scene_export import join
from scene_net import Flat

torch.set_num_threads(1)
W = ROOT / 'src/worlds/scene/weights'
net = Flat(join(unpacked({k: v for n in ('backbone', 'rcnn', 'unet', 'mask') for k, v in json.loads((W / f'{n}.json').read_text()).items()})))
pairs, plain = pathlib.Path(sys.argv[1]), sys.argv[2]


def over(a, b):
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    i = max(w, 0) * max(h, 0)
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)


def thin(box, score, kind, thr, most):
    """점수가 높은 것부터 남기고 같은 종류의 많이 겹친 것을 지운다"""
    keep = []
    for i in np.argsort(-score, kind='stable'):
        if len(keep) < most and all(kind[i] != kind[k] or over(box[i], box[k]) <= thr for k in keep):
            keep.append(i)
    return keep


def people(f):
    """한 그림에서 Faster R-CNN 이 찾은 사람의 상자와, 사람이라고 알아보고도 겹쳐서 지운 상자"""
    z, box, _ = net.rpn_decode(net.rpn_raw(f))
    z, box = z[0].numpy().astype(float), box[0].clamp(0, 96).numpy().astype(float)
    top = np.argsort(-z, kind='stable')[:80]
    top = top[((box[top, 2:] - box[top, :2]) > 1).all(1)]
    top = top[thin(box[top], z[top], np.zeros(len(top)), .7, 24)]
    b = torch.tensor(box[top], dtype=torch.float32)
    c, d = net.roi(f, b, torch.zeros(len(b), dtype=torch.long))
    p = torch.softmax(c, -1).numpy().astype(float)
    fine = net.shift(b, d / torch.tensor([10., 10., 5., 5.])).clamp(0, 96).numpy().astype(float)
    kind, score = p[:, 1:].argmax(1), p[:, 1:].max(1)
    use = np.where(score > .5)[0]
    use = use[kind[use] == 0]
    keep = use[thin(fine[use], score[use], kind[use], .5, 99)]  # 점수가 높은 차례
    return fine[keep], fine[np.setdiff1d(use, keep)]


def lost(box, truth):
    """점수가 높은 상자부터 아직 짝이 없는 정답 가운데 가장 많이 겹치는 것(절반 넘게)과 짝짓고, 남은 정답의 번호를 돌려준다"""
    left = list(range(len(truth)))
    for b in box:
        v = [over(b, truth[k]) for k in left]
        if v and max(v) >= .5:
            left.pop(int(np.argmax(v)))
    return left


def cut(f, box, kind, read=None):
    """상자마다의 마스크를 96×96 그림 자리에 놓는다. read 를 주면 그 자리를 읽고 box 에 놓는다"""
    b = torch.tensor(np.asarray(box), dtype=torch.float32)
    at = b if read is None else torch.tensor(np.asarray(read), dtype=torch.float32)
    p = torch.sigmoid(net.mask(f, at, torch.zeros(len(b), dtype=torch.long)))[torch.arange(len(b)), torch.as_tensor(kind)]
    c = torch.arange(96) + .5
    out = []
    for q, (x0, y0, x1, y1) in zip(p, b.double().tolist()):
        u, v = (c - x0) / (x1 - x0), (c - y0) / (y1 - y0)
        g = torch.stack(torch.meshgrid(v, u, indexing='ij')[::-1], -1).float() * 2 - 1
        inside = ((g > -1) & (g < 1)).all(-1)
        out.append((F.grid_sample(q[None, None], g[None], mode='bilinear', padding_mode='border', align_corners=False)[0, 0] * inside > .5).numpy())
    return out


def mask_iou(a, b):
    return (a & b).sum() / max(1, (a | b).sum())


def lumps(f):
    """점마다 종류만 맞힌 답에서 사람인 덩어리"""
    p = torch.softmax(net.unet(f), 1)[0]
    lead = p[2] - torch.cat([p[:2], p[3:]]).amax(0)
    name, n = ndimage.label((lead > 0).numpy())
    out = []
    for k in range(1, n + 1):
        if (name == k).sum() < .005 * 48 * 48:
            continue
        v = torch.where(lead > 0, torch.where(torch.tensor(name == k), lead, torch.tensor(-1.)), lead)
        out.append((F.interpolate(v[None, None], size=(96, 96), mode='bilinear', align_corners=False)[0, 0] > 0).numpy())
    return out


meta = json.loads((pairs / 'meta.json').read_text())
img = np.fromfile(pairs / 'img.bin', np.uint8).reshape(-1, 96, 96, 3)
inst = np.fromfile(pairs / 'inst.bin', np.uint8).reshape(-1, 96, 96)
count, odd = np.zeros((7, 5), int), [0, 0, 0, 0]
with torch.no_grad():
    for m, x, t in zip(meta['pairs'], img, inst):
        f = net.backbone(torch.from_numpy(x).permute(2, 0, 1)[None].float() / 255)
        a, (b, dropped) = lumps(f), people(f)
        gone, two = lost(b, m['box']), m['box']
        wiped = any(over(q, two[k]) >= .5 and over(q, two[k]) > over(q, two[1 - k]) for k in gone for q in dropped)
        gone = bool(gone)
        b = cut(f, b, [0] * len(b)) if len(b) else []
        blob, one = (all(any(mask_iou(c, t == who + 1) > .5 for c in q) for who in (m['back'], m['front'])) for q in (a, b))
        count[m['bin']] += [1, blob, one, gone, wiped]
        odd[0] += blob != m['blob']; odd[1] += one != m['cut']; odd[2] += gone != m['lost']; odd[3] += wiped != m['wiped']
    I, T, O = (np.load(f'{plain}/test_{k}.npy', mmap_mode='r') for k in ('img', 'inst', 'obj'))
    exact, round_, kinds = np.zeros(6), np.zeros(6), np.zeros(6, int)
    for x, t, o in zip(*(v[:meta['plain']] for v in (I, T, O))):
        o = o[o[:, 0] >= 0].astype(float)
        f, box, kind = net.backbone(torch.from_numpy(np.array(x)).permute(2, 0, 1)[None].float() / 255), o[:, 1:5], o[:, 0].astype(int)
        r = np.floor(box / 8 + .5) * 8
        r[:, 2:] = np.maximum(r[:, 2:], r[:, :2] + 8)
        for n, (p, q) in enumerate(zip(cut(f, box, kind), cut(f, box, kind, r))):
            k = kind[n]
            kinds[k] += 1; exact[k] += mask_iou(p, t == n + 1); round_[k] += mask_iou(q, t == n + 1)
out = {'pairs': [{'n': int(n), 'blob': int(a), 'cut': int(b), 'lost': int(c), 'wiped': int(d)} for n, a, b, c, d in count], 'differ': odd, 'kinds': kinds.tolist(), 'exact': [round(float(v), 4) for v in exact / kinds], 'round': [round(float(v), 4) for v in round_ / kinds], 'exactAll': round(float(exact.sum() / kinds.sum()), 4), 'roundAll': round(float(round_.sum() / kinds.sum()), 4)}
(ROOT / 'tests/mask-rcnn.ref.json').write_text(json.dumps(out))
print(json.dumps(out, ensure_ascii=False))
