"""운동장 그림 모델의 성능을 잰다. scene_train.py 와 scene_export.py 가 함께 쓴다.

  mAP@0.5      상자가 정답과 절반 넘게 겹치고 종류가 맞으면 맞힌 것. 종류마다 AP 를 구해 평균
  IoU          겹친 넓이 / 합친 넓이. 분할은 종류마다 전체 화소를 모아 구한 뒤 평균
  PCK@0.1      관절이 정답에서 (사람 상자의 긴 변 × 0.1) 안에 들어오면 맞힌 것
"""
import os
import numpy as np
import torch
import torch.nn.functional as F
from scene_net import CLASSES, NC, SIZE, iou, nms, square, box_grid, sample


class Data:
    """scene_data.mjs 가 만든 자료"""

    def __init__(self, folder, split, n=None):
        g = lambda k: torch.from_numpy(np.load(f'{folder}/{split}_{k}.npy')[:n])
        self.img, self.seg, self.inst, self.part, self.obj, self.kp, self.cnt = (g(k) for k in ('img', 'seg', 'inst', 'part', 'obj', 'kp', 'cnt'))
        self.n, self._soft, self._file = len(self.img), None, f'{folder}/{split}_soft.npy'

    @property
    def soft(self):
        """48×48 칸마다 종류별로 화소 4개 가운데 몇 개인가 (분할의 부드러운 정답). 한 번만 셈해 둔다"""
        if self._soft is None:
            if not os.path.exists(self._file):
                np.save(self._file, torch.cat([sum((self.seg[a:a + 500, i::2, j::2, None] == torch.arange(2 + NC)).to(torch.uint8) for i in (0, 1) for j in (0, 1)).permute(0, 3, 1, 2) for a in range(0, self.n, 500)]).contiguous().numpy())
            self._soft = torch.from_numpy(np.load(self._file)[:self.n])
        return self._soft

    def images(self, ix):
        return self.img[ix].permute(0, 3, 1, 2).float() / 255


def average_precision(hit, score, total):
    """맞음/틀림과 점수로 정밀도-재현율 곡선 아래 넓이를 구한다"""
    if total == 0:
        return float('nan')
    o = np.argsort(-np.asarray(score), kind='stable')
    h = np.asarray(hit, float)[o]
    tp, fp = np.cumsum(h), np.cumsum(1 - h)
    r, p = np.concatenate([[0], tp / total]), np.concatenate([[1], tp / np.maximum(tp + fp, 1e-9)])
    p = np.maximum.accumulate(p[::-1])[::-1]
    return float(np.sum((r[1:] - r[:-1]) * p[1:]))


def det_map(dets, data, thr=0.5):
    """dets: 그림마다 [(종류, 점수, 상자)]. -> (mAP, 종류별 AP)"""
    aps = []
    for c in range(NC):
        hit, score, total = [], [], 0
        for i, ds in enumerate(dets):
            g = data.obj[i][data.obj[i, :, 0] == c][:, 1:5]
            total += len(g)
            used = set()
            for _, s, b in sorted((d for d in ds if d[0] == c), key=lambda d: -d[1]):
                v = iou(b[None], g)[0] if len(g) else torch.zeros(0)
                for k in used:
                    v[k] = -1
                k = int(v.argmax()) if len(v) else -1
                ok = k >= 0 and float(v[k]) >= thr
                if ok:
                    used.add(k)
                hit.append(ok); score.append(s)
        aps.append(average_precision(hit, score, total))
    return float(np.nanmean(aps)), dict(zip(CLASSES, [round(a, 3) for a in aps]))


def batches(data, size=50):
    for a in range(0, data.n, size):
        yield torch.arange(a, min(data.n, a + size))


@torch.no_grad()
def detect_yolo(m, f, conf=0.05, thr=0.5):
    """칸마다의 예측 -> 점수 거르기 -> 종류별 NMS"""
    o, box, cls = m.yolo_decode(m.yolo_raw(f))
    p = torch.sigmoid(o)[..., None] * torch.softmax(cls, -1)
    out = []
    for i in range(len(p)):
        s, c = p[i].max(-1)
        k = (s > conf).nonzero()[:, 0]
        b, s, c = box[i][k].clamp(0, SIZE), s[k], c[k]
        keep = nms(b + c[:, None] * 1000.0, s, thr) if len(k) else []
        out.append([(int(c[j]), float(s[j]), b[j]) for j in keep])
    return out


@torch.no_grad()
def proposals(m, f, pre=80, post=24, thr=0.7):
    o, box, _ = m.rpn_decode(m.rpn_raw(f))
    out = []
    for i in range(len(o)):
        s, k = o[i].topk(pre)
        b = box[i][k].clamp(0, SIZE)
        ok = ((b[:, 2] - b[:, 0]) > 1) & ((b[:, 3] - b[:, 1]) > 1)
        b, s = b[ok], s[ok]
        keep = nms(b, s, thr)[:post]
        out.append((b[keep], torch.sigmoid(s[keep])))
    return out


@torch.no_grad()
def detect_rcnn(m, f, conf=0.05, thr=0.5):
    props = proposals(m, f)
    idx = torch.cat([torch.full((len(b),), i) for i, (b, _) in enumerate(props)])
    allb = torch.cat([b for b, _ in props])
    cls, d = m.roi(f, allb, idx)
    p, box = torch.softmax(cls, -1)[:, 1:], m.shift(allb, d / torch.tensor([10., 10., 5., 5.])).clamp(0, SIZE)
    out = []
    for i in range(len(props)):
        k = idx == i
        s, c = p[k].max(-1)
        q = (s > conf).nonzero()[:, 0]
        b, s, c = box[k][q], s[q], c[q]
        keep = nms(b + c[:, None] * 1000.0, s, thr) if len(q) else []
        out.append([(int(c[j]), float(s[j]), b[j]) for j in keep])
    return out, props


@torch.no_grad()
def eval_all(m, data, heads=('yolo', 'rpn', 'unet'), quick=False):
    """머리마다 성능을 재어 사전으로 돌려준다"""
    res, yd, rd, pr = {}, [], [], []
    conf = {k: torch.zeros(2 + NC, 2 + NC) for k in ('unet', 'noskip')}
    hits, tot = 0, 0
    ious, per = [], [[] for _ in range(NC)]
    pck = {k: [] for k in (0.05, 0.1, 0.2)}
    vis_flag, joint_ok, errs = [], [[] for _ in range(14)], []
    pi = {k: [[], [], []] for k in ('point', 'box')}
    best, se = [], []
    pres = []
    rs = np.random.RandomState(7)
    for ix in batches(data):
        f = m.backbone(data.images(ix))
        obj = data.obj[ix]
        if 'yolo' in heads:
            yd += detect_yolo(m, f)
        if 'rcnn' in heads:
            d, p = detect_rcnn(m, f)
            rd += d; pr += p
        elif 'rpn' in heads:
            pr += proposals(m, f)
        for k in ('unet', 'noskip'):
            if k in heads:
                o = F.interpolate(torch.softmax(getattr(m, k)(f), 1), scale_factor=2, mode='bilinear', align_corners=False).argmax(1)
                t = data.seg[ix].long()
                conf[k] += torch.bincount((t * (2 + NC) + o).flatten(), minlength=(2 + NC) ** 2).reshape(2 + NC, 2 + NC).float()
        if 'present' in heads:
            t = torch.stack([(obj[..., 0] == c).any(1) for c in range(NC)], 1)
            pres.append(torch.stack([m.present(f), t.float()], -1))
        ok = obj[..., 0] >= 0
        b, k = ok.nonzero(as_tuple=True)
        box, cls = obj[b, k, 1:5], obj[b, k, 0].long()
        if 'mask' in heads:
            o = torch.sigmoid(m.mask(f, box, b))[torch.arange(len(b)), cls]
            for r in range(len(b)):
                t = data.inst[ix[b[r]]] == k[r] + 1
                g = paste(o[r], box[r]) > 0.5
                v = float((t & g).sum() / (t | g).sum().clamp(min=1))
                ious.append(v); per[int(cls[r])].append(v)
        if 'pose' in heads:
            q = cls == 0
            bq, kq, bx = b[q], k[q], box[q]
            sq = square(bx)
            xy, _ = joints(m.pose(f, sq, bq), sq)
            t = data.kp[ix][bq, kq]
            size = (bx[:, 2:] - bx[:, :2]).amax(1)
            d = (xy - t[..., :2]).norm(dim=-1) / size[:, None]
            inside = t[..., 2] > 0
            for a in pck:
                pck[a].append((d <= a)[inside].float())
            vis_flag.append((t[..., 2] == 2)[inside]); errs.append((d * size[:, None])[inside])
            for j in range(14):
                joint_ok[j].append((d[:, j] <= 0.1)[inside[:, j]].float())
        if 'prompt' in heads:
            E = m.embed(f)
            for kind in ('point', 'box'):
                P = make_prompts(data, ix, 100 if not quick else 50, rs, only=kind)
                o, s = m.prompt(E[P['i']], P['pos'], P['npos'], P['neg'], P['nneg'], P['box'], P['has'])
                v = mask_iou(o > 0, P['target'] > 0.5)
                for j in range(3):
                    pi[kind][j].append(v[:, j])
                if kind == 'point':
                    best.append(v[torch.arange(len(v)), s.argmax(1)]); se.append((torch.sigmoid(s) - v).abs())
    if yd:
        res['yolo_mAP50'], res['yolo_AP'] = det_map(yd, data)
        res['yolo_mAP75'] = det_map(yd, data, 0.75)[0]
    if rd:
        res['rcnn_mAP50'], res['rcnn_AP'] = det_map(rd, data)
        res['rcnn_mAP75'] = det_map(rd, data, 0.75)[0]
    if pr:
        got = tot = 0
        for i, (b, _) in enumerate(pr):
            g = data.obj[i][data.obj[i, :, 0] >= 0][:, 1:5]
            tot += len(g)
            got += int((iou(g, b).amax(1) >= 0.5).sum()) if len(g) and len(b) else 0
        res['rpn_recall50@24'] = got / max(tot, 1)
    for k in ('unet', 'noskip'):
        if k in heads:
            c = conf[k]; v = c.diag() / (c.sum(0) + c.sum(1) - c.diag())
            res[k + '_mIoU'], res[k + '_IoU'] = float(v.mean()), [round(float(x), 3) for x in v]
            res[k + '_acc'] = float(c.diag().sum() / c.sum())
    if pres:
        p = torch.cat(pres)
        res['present_acc'] = round(float(((p[..., 0] > 0) == (p[..., 1] > 0.5)).float().mean()), 4)
        res['present_by_class'] = [round(float(x), 3) for x in ((p[..., 0] > 0) == (p[..., 1] > 0.5)).float().mean(0)]
    if ious:
        res['mask_mIoU'], res['mask_by_class'] = float(np.mean(ious)), dict(zip(CLASSES, [round(float(np.mean(x)), 3) for x in per]))
        res['mask_IoU>0.5'] = float(np.mean(np.array(ious) > 0.5))
    if vis_flag:
        v = torch.cat(vis_flag)
        for a in pck:
            p = torch.cat(pck[a]); res[f'pck@{a}'] = float(p.mean()); res[f'pck@{a}_보임'] = float(p[v].mean()); res[f'pck@{a}_가림'] = float(p[~v].mean())
        res['pose_joint'] = [round(float(torch.cat(x).mean()), 3) for x in joint_ok]
        res['pose_err_px'] = float(torch.cat(errs).median())
    if best:
        for kind in pi:
            res[f'prompt_{kind}_IoU'] = [round(float(torch.cat(x).mean()), 3) for x in pi[kind]]
        res['prompt_best_IoU'], res['prompt_score_err'] = float(torch.cat(best).mean()), float(torch.cat(se).mean())
    return res


def mask_iou(a, b):
    a, b = a.flatten(2), b.flatten(2)
    return (a & b).sum(2) / (a | b).sum(2).clamp(min=1)


def paste(p, box, size=SIZE):
    """상자 안 n×n 확률을 size×size 그림 자리에 되돌려 놓는다 (상자 밖은 0)"""
    i = (torch.arange(size) + 0.5) * (SIZE / size)
    u, v = (i - box[0]) / (box[2] - box[0]), (i - box[1]) / (box[3] - box[1])
    g = torch.stack([u[None].expand(size, size), v[:, None].expand(size, size)], -1)
    o = F.grid_sample(p[None, None], g[None] * 2 - 1, padding_mode='border', align_corners=False)[0, 0]
    return o * ((g > 0) & (g < 1)).all(-1)


def joints(heat, sq):
    """열지도(로짓) [R, 14, 32, 32] -> 위치 [R, 14, 2] (0…96), 확신 [R, 14]. 가장 뜨거운 칸 둘레 5×5 의 무게중심"""
    R, J, H, W = heat.shape
    p = torch.softmax(heat.flatten(2), -1)
    k = p.argmax(-1)
    y, x = k // W, k % W
    p = F.pad(p.reshape(R, J, H, W), (2, 2, 2, 2))
    d = torch.arange(-2, 3)
    yy, xx = (y[..., None, None] + 2 + d[None, None, :, None]).expand(R, J, 5, 5), (x[..., None, None] + 2 + d[None, None, None]).expand(R, J, 5, 5)
    w = p[torch.arange(R)[:, None, None, None], torch.arange(J)[None, :, None, None], yy, xx]
    s = w.sum((2, 3))
    cx, cy = (w * (xx - 2 + 0.5)).sum((2, 3)) / s / W, (w * (yy - 2 + 0.5)).sum((2, 3)) / s / H
    side = sq[:, 2:] - sq[:, :2]
    return torch.stack([sq[:, None, 0] + cx * side[:, None, 0], sq[:, None, 1] + cy * side[:, None, 1]], -1), s


# ---- 물음(점·상자) 만들기
def edge_free(m):
    """가장자리 한 겹을 벗겨 낸 마스크"""
    a = m.copy()
    a[1:] &= m[:-1]; a[:-1] &= m[1:]; a[:, 1:] &= m[:, :-1]; a[:, :-1] &= m[:, 1:]
    return a


def make_prompts(data, ix, n, rs, only=None, flip=None):
    """그림 묶음에서 물음 n 개와 정답 마스크 3장(조각 ⊂ 물체 ⊂ 묶음)을 만든다"""
    P = 3
    out = dict(i=np.zeros(n, int), pos=np.zeros((n, P, 2)), npos=np.zeros(n, int), neg=np.zeros((n, P, 2)), nneg=np.zeros(n, int), box=np.tile([0., 0., SIZE, SIZE], (n, 1)), has=np.zeros(n))
    target = np.zeros((n, 3, SIZE, SIZE), bool)

    def pick(m):
        if rs.rand() < 0.75:
            e = edge_free(m)
            m = e if e.any() else m
        k = rs.choice(np.flatnonzero(m))
        return np.array([k % SIZE + rs.rand(), k // SIZE + rs.rand()])
    for r in range(n):
        b = int(rs.randint(len(ix)))
        inst, part, seg, obj, cnt = (getattr(data, k)[ix[b]].numpy() for k in ('inst', 'part', 'seg', 'obj', 'cnt'))
        bg = rs.rand() < 0.1 or cnt == 0
        if bg:
            t = int(rs.randint(2)); m = seg == t
            if m.sum() < 30:
                m = seg == 1 - t
            lv = [m, m, m]
        else:
            o = int(rs.randint(cnt)); m = inst == o + 1
            if m.sum() < 5:
                m = inst == 1; o = 0
            if m.sum() < 5:
                m = seg == 1; lv = [m, m, m]; bg = True
            else:
                ps = np.unique(part[m])
                p = rs.choice(ps) if rs.rand() < 0.5 else part.reshape(-1)[rs.choice(np.flatnonzero(m))]
                q = m & (part == p)
                g = m.copy()
                for k in range(int(cnt)):
                    if obj[k, 10] == obj[o, 10]:
                        g |= inst == k + 1
                lv = [q if q.sum() >= 3 else m, m, g]
        kind = only or rs.choice(['point', 'more', 'less', 'box'], p=[0.55, 0.08, 0.15, 0.22])
        out['i'][r] = b
        use = list(lv)
        if kind == 'box':
            # 상자는 대개 물체 하나를 두른다. 가끔 조각이나 묶음
            t = lv[1] if bg else lv[int(rs.choice([0, 1, 1, 1, 1, 2]))] if only is None else lv[1]
            ys, xs = np.nonzero(t)
            bx = np.array([xs.min(), ys.min(), xs.max() + 1, ys.max() + 1], float)
            wh = np.tile(bx[2:] - bx[:2], 2)
            out['box'][r] = np.clip(bx + rs.uniform(-0.04, 0.04, 4) * wh, 0, SIZE); out['has'][r] = 1
            use = [t, t, t]
        else:
            pos, neg = [pick(lv[0])], []
            if kind == 'more':
                pos.append(pick(lv[int(rs.randint(1, 3))]))
            if kind == 'less':
                t = int(rs.randint(2)); rest = lv[t + 1] & ~lv[t]
                if not rest.any():
                    ys, xs = np.nonzero(lv[1]); near = np.zeros_like(lv[1])
                    near[max(0, ys.min() - 8):ys.max() + 9, max(0, xs.min() - 8):xs.max() + 9] = True
                    rest = near & ~lv[2]
                if rest.any():
                    neg.append(pick(rest))
            on = lambda m, p: m[min(SIZE - 1, int(p[1])), min(SIZE - 1, int(p[0]))]
            fine = [all(on(m, p) for p in pos) and not any(on(m, p) for p in neg) for m in lv]
            if any(fine):
                # 물음과 어긋나는 단계는 가장 가까운 알맞은 단계로 바꾼다
                use = [lv[k] if fine[k] else lv[min((j for j in range(3) if fine[j]), key=lambda j: (abs(j - k), j))] for k in range(3)]
            for k, p in enumerate(pos):
                out['pos'][r, k] = p
            for k, p in enumerate(neg):
                out['neg'][r, k] = p
            out['npos'][r], out['nneg'][r] = len(pos), len(neg)
        target[r] = np.stack(use)
    res = {k: torch.as_tensor(v, dtype=torch.long if v.dtype == int else torch.float32) for k, v in out.items()}
    res['target'] = F.avg_pool2d(torch.from_numpy(target).float(), 2)
    return res
