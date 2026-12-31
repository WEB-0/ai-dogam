"""운동장 그림 모델을 배운다. 단계를 나누고, 한 번 실행이 9.5분을 넘으면 저장하고 멈춘다. 같은 명령을 다시 부르면 이어서 배운다.

    node tools/train/scene_data.mjs <자료 폴더>
    python tools/train/scene_train.py anchors <자료>                       # 앵커 크기 구하기
    python tools/train/scene_train.py base  <자료> <저장.pt> --steps 2600   # 등뼈 + YOLO + RPN + U-Net + 전체 분류
    python tools/train/scene_train.py heads <자료> <저장.pt> --from a.pt    # 등뼈를 얼리고 나머지 머리
    python tools/train/scene_train.py all   <자료> <저장.pt> --from b.pt    # 모두 함께 조금 더
"""
import argparse, math, os, sys, time
os.environ.setdefault('KMP_BLOCKTIME', '0')  # 다른 작업과 CPU 를 나눠 쓸 때 헛도는 기다림을 없앤다
import numpy as np
import torch
import torch.nn.functional as F
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene_net import ANCHORS, CELL, GRID, MIRROR, NC, SIZE, Net, box_grid, iou, sample, square
from scene_eval import Data, eval_all, make_prompts

FLIP_PART = torch.tensor([0, 1, 2, 3, 5, 4, 7, 6])
EVERY = 8  # 몇 걸음마다 두 프로세스의 가중치를 평균 낼까


def batch(d, ix, rs, aug=True, masks=True):
    """그림 묶음. 절반은 좌우로 뒤집고 밝기와 색을 조금 흔든다. masks: 물체·부분 지도까지 필요한가"""
    x, soft, obj = d.images(ix), d.soft[ix].float() / 4, d.obj[ix]
    out = dict(cnt=d.cnt[ix], obj=obj, kp=d.kp[ix])
    if masks:
        out.update(seg=d.seg[ix], inst=d.inst[ix], part=d.part[ix])
    if aug:
        n, h = len(ix), len(ix) // 2
        half = lambda t: torch.cat([t[:h].flip(-1), t[h:]])
        x, soft = half(x), half(soft)
        if masks:
            out['seg'], out['inst'] = half(out['seg']), half(out['inst'])
            p = out['part'][:h].flip(-1); man = out['seg'][:h] == 2
            out['part'][:h] = torch.where(man, FLIP_PART[p.long()].to(torch.uint8), p)
        for a in (1, 5):
            l, r = obj[:h, :, a].clone(), obj[:h, :, a + 2].clone()
            obj[:h, :, a], obj[:h, :, a + 2] = SIZE - r, SIZE - l
        k = out['kp'][:h][:, :, MIRROR]; k[..., 0] = SIZE - k[..., 0]; out['kp'][:h] = k
        t = lambda lo, hi, *s: torch.from_numpy(rs.uniform(lo, hi, (n, *s)).astype(np.float32))
        x = ((x - 0.75) * (t(0.88, 1.12, 1, 1, 1) * t(0.95, 1.05, 3, 1, 1)) + 0.75 + t(-0.06, 0.06, 1, 1, 1) + t(-0.03, 0.03, 3, 1, 1)).clamp_(0, 1)
    out.update(x=x, soft=soft)
    return out


def giou(a, b):
    lt, rb = torch.maximum(a[:, :2], b[:, :2]), torch.minimum(a[:, 2:], b[:, 2:])
    i = (rb - lt).clamp(min=0).prod(1)
    A, B = (a[:, 2:] - a[:, :2]).clamp(min=0).prod(1), (b[:, 2:] - b[:, :2]).prod(1)
    u = A + B - i + 1e-7
    c = (torch.maximum(a[:, 2:], b[:, 2:]) - torch.minimum(a[:, :2], b[:, :2])).prod(1) + 1e-7
    return i / u - (c - u) / c, i / u


RARE = torch.tensor([1.0, 1.5, 1.2, 1.7, 0.9, 1.0])  # 종류마다의 무게


def loss_yolo(m, f, obj):
    """물체 한가운데의 칸과 그 둘레의 칸이 물체를 맡는다. 물체 점수의 정답은 '예측한 상자가 실제와 겹치는 비율'"""
    o, box, cls = m.yolo_decode(m.yolo_raw(f))
    i = torch.arange(GRID * GRID)
    c, r = i % GRID, i // GRID
    cx, cy = (c + 0.5) * CELL, (r + 0.5) * CELL
    b, ok = obj[..., 1:5], obj[..., 0] >= 0
    ox, oy = (b[..., 0] + b[..., 2]) / 2, (b[..., 1] + b[..., 3]) / 2
    mid = ((ox / CELL).long().clamp(0, GRID - 1)[:, None] == c[None, :, None]) & ((oy / CELL).long().clamp(0, GRID - 1)[:, None] == r[None, :, None])
    dx, dy = cx[None, :, None], cy[None, :, None]
    near = ((dx - ox[:, None]).abs() < 11) & ((dy - oy[:, None]).abs() < 11) & (dx > b[:, None, :, 0]) & (dx < b[:, None, :, 2]) & (dy > b[:, None, :, 1]) & (dy < b[:, None, :, 3])
    pos = (mid | near) & ok[:, None]
    area = ((b[..., 2] - b[..., 0]) * (b[..., 3] - b[..., 1]))[:, None] + (~mid) * 1e5
    k = area.masked_fill(~pos, 1e9).argmin(-1)
    B, C = pos.any(-1).nonzero(as_tuple=True)
    J = k[B, C]
    g = obj[B, J]
    gi, io = giou(box[B, C], g[:, 1:5])
    t = torch.zeros_like(o); t[B, C] = io.detach().clamp(0, 1)
    # 큰 물체는 여러 칸이 맡으므로, 칸 수의 제곱근으로 나누어 작은 공과 가방도 고르게 배운다
    many = torch.zeros(obj.shape[:2]).index_put_((B, J), torch.ones(len(B)), accumulate=True)
    w = many[B, J] ** -0.5 * RARE[g[:, 0].long()]
    w = w / w.sum()
    with torch.no_grad():
        # 맡지는 않았지만 이미 물체를 잘 두른 칸은 나무라지 않는다 (나중에 NMS 가 지운다)
        lost = (iou(box, b).masked_fill(~ok[:, None], 0).amax(-1) > 0.55) & ~pos.any(-1)
        v = (~lost).float(); v[B, C] = 0.5 + 0.5 * w * len(B)
    n = max(1, len(B))
    return 2.0 * (w * (1 - gi)).sum() + (v * F.binary_cross_entropy_with_logits(o, t, reduction='none')).sum() / n + 0.6 * (w * F.cross_entropy(cls[B, C], g[:, 0].long(), reduction='none')).sum(), io.mean()


def loss_rpn(m, f, obj):
    o, box, d = m.rpn_decode(m.rpn_raw(f))
    A, ok = m.anchors(), obj[..., 0] >= 0
    v = iou(A[None], obj[..., 1:5]).masked_fill(~ok[:, None], 0)
    top, k = v.max(-1)
    pos = top >= 0.5
    # 어느 앵커와도 절반을 넘지 못한 물체는 가장 잘 맞는 앵커가 맡는다
    bv, bi = v.max(1)
    B, J = (ok & (bv > 0.1)).nonzero(as_tuple=True)
    pos[B, bi[B, J]] = True; k[B, bi[B, J]] = J
    neg = (top < 0.35) & ~pos
    B, C = pos.nonzero(as_tuple=True)
    g = obj[B, k[B, C], 1:5]
    n = max(1, len(B))
    hard = F.softplus(o[neg]); hard = hard.topk(min(len(hard), 3 * n))[0]
    gi, _ = giou(box[B, C], g)
    many = torch.zeros(obj.shape[:2]).index_put_((B, k[B, C]), torch.ones(n), accumulate=True)
    w = many[B, k[B, C]] ** -0.5
    w = w * n / w.sum()
    return ((w * F.softplus(-o[B, C])).sum() + hard.sum()) / n + (w * (1 - gi)).mean()


def loss_unet(o, t):
    w = torch.tensor([0.5, 0.5, 1.2, 4.0, 2.2, 3.0, 1.0, 1.6])[None, :, None, None]
    ce = -(t * w * F.log_softmax(o, 1)).sum(1).mean()
    p = torch.softmax(o, 1)
    dice = 1 - (2 * (p * t).sum((0, 2, 3)) + 1) / ((p + t).sum((0, 2, 3)) + 1)
    return ce + 0.5 * dice.mean()


def loss_present(m, f, obj):
    t = torch.stack([(obj[..., 0] == c).any(1) for c in range(NC)], 1).float()
    return F.binary_cross_entropy_with_logits(m.present(f), t)


def jitter(box, rs, shift=0.06, zoom=0.12):
    wh = box[:, 2:] - box[:, :2]
    c = (box[:, :2] + box[:, 2:]) / 2 + wh * torch.from_numpy(rs.normal(0, shift, (len(box), 2)).astype(np.float32)).clamp(-0.3, 0.3)
    wh = wh * torch.exp(torch.from_numpy(rs.normal(0, zoom, (len(box), 2)).astype(np.float32)).clamp(-0.4, 0.4))
    return torch.cat([c - wh / 2, c + wh / 2], 1).clamp(0, SIZE)


SCALE = torch.tensor([10., 10., 5., 5.])


def loss_roi(m, f, obj, rs, per=10):
    """정답 상자를 흔든 것과 RPN 이 낸 후보를 섞어 배운다"""
    with torch.no_grad():
        o, box, _ = m.rpn_decode(m.rpn_raw(f))
        s, k = o.topk(60, 1)
    bs, idx = [], []
    for i in range(len(obj)):
        g = obj[i][obj[i, :, 0] >= 0][:, 1:5]
        pick = torch.from_numpy(rs.permutation(60)[:per])
        b = torch.cat([box[i][k[i][pick]].clamp(0, SIZE), jitter(g, rs, 0.12, 0.2)])
        b = b[((b[:, 2:] - b[:, :2]) > 1).all(1)]
        bs.append(b); idx.append(torch.full((len(b),), i))
    b, idx = torch.cat(bs), torch.cat(idx)
    J = obj[idx]; v = iou(b[:, None], J[..., 1:5])[:, 0].masked_fill(J[..., 0] < 0, 0)
    top, k = v.max(-1)
    g = J[torch.arange(len(b)), k]
    t = torch.where(top >= 0.5, g[:, 0].long() + 1, 0)
    cls, d = m.roi(f, b, idx)
    q = t > 0
    out = m.shift(b[q], d[q] / SCALE)
    gi, _ = giou(out, g[q][:, 1:5])
    return F.cross_entropy(cls, t) + 1.5 * (1 - gi).mean()


def loss_mask(m, f, bt, rs, most=28):
    B, K = (bt['obj'][..., 0] >= 0).nonzero(as_tuple=True)
    s = torch.from_numpy(rs.permutation(len(B))[:most]); B, K = B[s], K[s]
    box, cls = jitter(bt['obj'][B, K, 1:5], rs, 0.03, 0.06), bt['obj'][B, K, 0].long()
    o = m.mask(f, box, B)[torch.arange(len(B)), cls]
    t = sample((bt['inst'][B] == K[:, None, None] + 1).float()[:, None], box_grid(box, 28))[:, 0]
    p = torch.sigmoid(o)
    dice = 1 - (2 * (p * t).sum((1, 2)) + 1) / ((p + t).sum((1, 2)) + 1)
    return F.binary_cross_entropy_with_logits(o, t) * 1.5 + dice.mean()


def loss_pose(m, f, bt, rs, most=20):
    B, K = (bt['obj'][..., 0] == 0).nonzero(as_tuple=True)
    s = torch.from_numpy(rs.permutation(len(B))[:most]); B, K = B[s], K[s]
    sq = square(jitter(bt['obj'][B, K, 1:5], rs, 0.03, 0.06))
    o = m.pose(f, sq, B)
    kp = bt['kp'][B, K]
    u = (kp[..., :2] - sq[:, None, :2]) / (sq[:, None, 2:] - sq[:, None, :2]) * 32
    i = torch.arange(32) + 0.5
    g = torch.exp(-((i[None, None, None] - u[..., 0, None, None]) ** 2 + (i[None, None, :, None] - u[..., 1, None, None]) ** 2) / (2 * 1.1 ** 2))
    inside = (u > 0).all(-1) & (u < 32).all(-1)
    w = (kp[..., 2] == 2).float() + 0.6 * (kp[..., 2] == 1).float()
    w = w * inside
    g = g / g.sum((2, 3), keepdim=True).clamp(min=1e-6)
    ce = -(g * F.log_softmax(o.flatten(2), -1).reshape(o.shape)).sum((2, 3))
    return (ce * w).sum() / w.sum().clamp(min=1)


class View:
    """뒤집기까지 마친 묶음을 make_prompts 가 읽을 수 있게 감싼다"""

    def __init__(self, bt):
        self.seg, self.inst, self.part, self.obj, self.cnt = bt['seg'], bt['inst'], bt['part'], bt['obj'], bt['cnt']


def loss_prompt(m, f, bt, rs, n=15, most=5):
    """그림 특징을 만드는 쪽이 무거우므로, 묶음에서 그림 몇 장만 골라 한 장에 여러 번 물어본다"""
    ix = torch.from_numpy(rs.permutation(len(bt['x']))[:most])
    P = make_prompts(View(bt), ix, n, rs)
    E = m.embed([x[ix] for x in f])
    o, s = m.prompt(E[P['i']], P['pos'], P['npos'], P['neg'], P['nneg'], P['box'], P['has'])
    t, p = P['target'], torch.sigmoid(o)
    dice = 1 - (2 * (p * t).sum((2, 3)) + 1) / ((p + t).sum((2, 3)) + 1)
    # 작은 조각도 큰 물체만큼 배우도록 넓이의 제곱근으로 나눈다
    bce = F.binary_cross_entropy_with_logits(o, t, reduction='none').sum((2, 3)) / (t.sum((2, 3)) + 60)
    with torch.no_grad():
        a, b = p > 0.5, t > 0.5
        real = (a & b).sum((2, 3)) / (a | b).sum((2, 3)).clamp(min=1)
    return dice.mean() + bce.mean() + 2 * F.mse_loss(torch.sigmoid(s), real)


def anchors(folder, k=3):
    b = Data(folder, 'train').obj.reshape(-1, 12)
    wh = (b[b[:, 0] >= 0][:, 3:5] - b[b[:, 0] >= 0][:, 1:3]).numpy()
    c = np.array([[8, 8], [20, 38], [40, 26]], float)
    for _ in range(60):
        i = np.minimum(wh[:, None], c[None]).prod(-1); v = i / (wh.prod(-1)[:, None] + c.prod(-1)[None] - i)
        a = v.argmax(1); c = np.stack([np.median(wh[a == j], 0) for j in range(k)])
    print('앵커', c.round(1).tolist(), '물체마다 가장 잘 맞는 앵커와의 평균 IoU', v.max(1).mean().round(3), '0.5 넘는 비율', (v.max(1) > 0.5).mean().round(3))


def main():
    a = argparse.ArgumentParser()
    a.add_argument('stage', choices=['anchors', 'base', 'heads', 'all'])
    a.add_argument('data'); a.add_argument('out', nargs='?')
    a.add_argument('--from', dest='init'); a.add_argument('--steps', type=int, default=2000); a.add_argument('--batch', type=int, default=28)
    a.add_argument('--lr', type=float, default=3e-3); a.add_argument('--seed', type=int, default=1); a.add_argument('--minutes', type=float, default=9.5)
    a.add_argument('--only', default=''); a.add_argument('--procs', type=int, default=2)
    a = a.parse_args()
    if a.stage == 'anchors':
        return anchors(a.data)
    Data(a.data, 'train').soft  # 미리 셈해 파일로 남긴다
    if a.procs > 1:
        os.environ.setdefault('MASTER_ADDR', '127.0.0.1'); os.environ.setdefault('MASTER_PORT', str(29500 + os.getpid() % 2000))
        torch.multiprocessing.spawn(work, (a,), a.procs)
    else:
        work(0, a)
    if os.path.exists(a.out + '.part'):
        sys.exit(3)


def work(rank, a):
    """프로세스 두 개가 스레드 하나씩으로 따로 배우다가 8걸음마다 가중치를 평균 낸다.
    스레드 2개로 한 프로세스를 돌리는 것보다 CPU 를 덜 쓰고, CPU 가 붐벼도 서로 기다리는 시간이 짧다"""
    torch.set_num_threads(1); torch.manual_seed(a.seed); rs = np.random.RandomState(a.seed)
    if a.procs > 1:
        torch.distributed.init_process_group('gloo', rank=rank, world_size=a.procs)
    each = a.batch // a.procs
    say = lambda *t: print(*t, flush=True) if rank == 0 else None
    tr, va = Data(a.data, 'train'), Data(a.data, 'val')
    m, half = Net(), a.out + '.part'
    if a.init:
        m.take(torch.load(a.init, map_location='cpu')['model'])
    base, heads = ['c', 'y', 'r', 'g', 'u'], ['b', 'm', 'p', 'q', 's', 'n']
    on = {'base': base, 'heads': heads, 'all': base + heads}[a.stage]
    if a.only:
        on = list(a.only)
    train_names = [k for k in m.layer if k[0] in on]
    ps = [p for k in train_names for p in m.layer[k].parameters()]
    for p in m.parameters():
        p.requires_grad_(False)
    for p in ps:
        p.requires_grad_(True)
    opt = torch.optim.AdamW(ps, a.lr, betas=(0.9, 0.99), weight_decay=0.02)
    ema = {k: v.clone() for k, v in m.state_dict().items()}
    t0, log, order, at, step, total = time.time(), {}, torch.empty(0, dtype=torch.long), 0, 0, a.steps
    if os.path.exists(half):
        z = torch.load(half, map_location='cpu', weights_only=False)
        m.load_state_dict(z['model']); opt.load_state_dict(z['opt']); ema, step, log = z['ema'], z['step'], z['log']
        say(f'{step}걸음부터 이어서')
    rs = np.random.RandomState(a.seed + step * 7 + rank); torch.manual_seed(a.seed + step * 7 + rank)
    while step < total:
        if step % EVERY == 0:
            stop = torch.tensor([float(time.time() - t0 > a.minutes * 60)])
            if a.procs > 1:
                torch.distributed.broadcast(stop, 0)
            if stop.item():
                if rank == 0:
                    torch.save({'model': m.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step, 'log': log}, half)
                return say(f'{step}/{total}걸음에서 쉼 ({time.time() - t0:.0f}초)')
        k = (step + 1) / total
        lr = a.lr * min(1, (step + 1) / 80) * (0.5 * (1 + math.cos(math.pi * k)) * 0.98 + 0.02)
        for g in opt.param_groups:
            g['lr'] = lr
        if at + each > len(order):
            order, at = torch.from_numpy(rs.permutation(tr.n)), 0
        ix = order[at:at + each]; at += each
        bt = batch(tr, ix, rs, masks='m' in on or 'q' in on)
        m.train()
        for k_, l in m.layer.items():
            if k_ not in train_names:
                l.eval()
        L = {}
        if 'c' in on:
            f = m.backbone(bt['x'])
        else:
            with torch.no_grad():
                f = m.backbone(bt['x'])
        if 'y' in on: L['yolo'], io = loss_yolo(m, f, bt['obj'])
        if 'r' in on: L['rpn'] = loss_rpn(m, f, bt['obj'])
        if 'g' in on: L['present'] = loss_present(m, f, bt['obj'])
        if 'u' in on: L['unet'] = 2 * loss_unet(m.unet(f), bt['soft'])
        if 'n' in on: L['noskip'] = 2 * loss_unet(m.noskip([x[::2].detach() for x in f]), bt['soft'][::2])
        # 아래 머리들은 등뼈를 조금만 흔들게 한다 (기울기의 3할만 등뼈로)
        h = [x * 0.3 + x.detach() * 0.7 for x in f] if 'c' in on else f
        if 'b' in on: L['roi'] = loss_roi(m, h, bt['obj'], rs)
        if 'm' in on: L['mask'] = loss_mask(m, h, bt, rs)
        if 'p' in on: L['pose'] = 0.35 * loss_pose(m, h, bt, rs)
        if 'q' in on: L['prompt'] = loss_prompt(m, h, bt, rs)
        loss = sum(L.values())
        opt.zero_grad(set_to_none=True); loss.backward()
        torch.nn.utils.clip_grad_norm_(ps, 8.0); opt.step()
        if (step + 1) % EVERY == 0 or step + 1 == total:
            with torch.no_grad():
                st = [v for v in m.state_dict().values() if v.dtype.is_floating_point]
                if a.procs > 1:
                    g = torch.cat([v.reshape(-1) for v in st])
                    torch.distributed.all_reduce(g); g /= a.procs
                    at_ = 0
                    for v in st:
                        v.copy_(g[at_:at_ + v.numel()].reshape(v.shape)); at_ += v.numel()
                n = (step + 1) / EVERY
                dec = min(0.96, n / (n + 4))
                for k_, v in m.state_dict().items():
                    ema[k_].mul_(dec).add_(v, alpha=1 - dec) if v.dtype.is_floating_point else ema[k_].copy_(v)
        for k_, v in L.items():
            log[k_] = 0.97 * log.get(k_, v.item()) + 0.03 * v.item()
        step += 1
        if step % 200 == 0 or step == total:
            say(f'{step:5d} {time.time() - t0:5.0f}초 lr {lr:.5f} ' + ' '.join(f'{k_} {v:.3f}' for k_, v in log.items()))
    if rank:
        return
    m.load_state_dict(ema); m.eval()
    torch.save({'model': m.state_dict(), 'args': vars(a)}, a.out)
    if os.path.exists(half):
        os.remove(half)
    hs = {'c': ['yolo', 'rpn', 'unet', 'present'], 'y': ['yolo'], 'r': ['rpn'], 'g': ['present'], 'u': ['unet'], 'n': ['noskip'], 'b': ['rcnn'], 'm': ['mask'], 'p': ['pose'], 'q': ['prompt']}
    want = sorted({h for k in on for h in hs.get(k, [])})
    for k_, v in eval_all(m, va, want, quick=True).items():
        print('검증', k_, round(v, 4) if isinstance(v, float) else v, flush=True)
    print(f'끝 {time.time() - t0:.0f}초', flush=True)


if __name__ == '__main__':
    main()
