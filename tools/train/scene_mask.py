"""마스크 머리(scene_net.py 의 m0…m6)를 겹쳐 선 사람까지 갈라 오리도록 배운다. Mask R-CNN 편(src/sims/mask-rcnn)이 쓴다.

scene_train.py 가 다 배운 뒤에, 등뼈와 상자를 찾는 머리는 브라우저에 싣는 8비트 가중치 그대로 얼려 두고 이 머리만 배운다.
보통 운동장 그림 6천 장에 더해, 사람 둘이나 셋이 바짝 겹쳐 선 그림 5천 장을 함께 본다.

    node --experimental-transform-types tools/train/scene_data.mjs <겹친 자료 폴더> 5000 300 600 crowd
    python tools/train/scene_mask.py <자료 폴더> <겹친 자료 폴더> <all.pt> <새 모델.pt> [--steps 4000] [--minutes 9.5]     100걸음마다 <새 모델.pt>.part 에 남긴다. 같은 명령을 다시 부르면 이어서 배운다
    python tools/train/scene_export.py <자료 폴더> <새 모델.pt>                                                       가중치를 내보내고 성능을 잰다

배우는 상자는 논문처럼 고른다: 두 단계가 낸 상자 가운데 정답과 절반 넘게 겹치는 것과, 정답 상자를 조금 흔든 것. 정답은 그 상자의 주인만 1, 옆 물체와 배경은 0 이다.
"""
import argparse, json, math, os, pathlib, sys, time
os.environ.setdefault('KMP_BLOCKTIME', '0')
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from export_weights import unpacked
from scene_eval import paste
from scene_export import join
from scene_net import NC, SIZE, Flat, Net, box_grid, iou, sample

W = HERE.parent.parent / 'src/worlds/scene/weights'
fixed = Flat(join(unpacked({k: v for n in ('backbone', 'rcnn') for k, v in json.loads((W / f'{n}.json').read_text()).items()})))


def load(folder, split):
    return {k: np.load(f'{folder}/{split}_{k}.npy', mmap_mode='r') for k in ('img', 'inst', 'obj')}


def images(d, ix, rs=None):
    """그림 묶음. rs 를 주면 절반을 좌우로 뒤집고 밝기와 색을 조금 흔든다"""
    take = lambda k: torch.from_numpy(np.ascontiguousarray(d[k][ix]))
    x, inst, obj = take('img').permute(0, 3, 1, 2).float() / 255, take('inst'), take('obj').clone()
    if rs is None:
        return x, inst, obj
    n = len(ix)
    h = torch.from_numpy(rs.rand(n) < .5)
    x[h], inst[h] = x[h].flip(-1), inst[h].flip(-1)
    o = obj[h]
    o[:, :, 1], o[:, :, 3] = SIZE - obj[h][:, :, 3], SIZE - obj[h][:, :, 1]
    obj[h] = o
    t = lambda lo, hi, *s: torch.from_numpy(rs.uniform(lo, hi, (n, *s)).astype(np.float32))
    return ((x - .75) * (t(.88, 1.12, 1, 1, 1) * t(.95, 1.05, 3, 1, 1)) + .75 + t(-.06, .06, 1, 1, 1) + t(-.03, .03, 3, 1, 1)).clamp_(0, 1), inst, obj


@torch.no_grad()
def found(f, obj, top=40):
    """두 단계가 낸 상자 가운데 같은 종류의 정답과 절반 넘게 겹치는 것: 그림 번호, 정답 번호, 상자"""
    z, b, _ = fixed.rpn_decode(fixed.rpn_raw(f))
    k = z.topk(top, 1).indices
    box = b.gather(1, k[..., None].expand(-1, -1, 4)).clamp(0, SIZE).reshape(-1, 4)
    idx = torch.arange(len(z))[:, None].expand(-1, top).reshape(-1)
    ok = ((box[:, 2:] - box[:, :2]) > 1).all(1)
    box, idx = box[ok], idx[ok]
    y, d = fixed.roi(f, box, idx)
    score, cls = torch.softmax(y, -1)[:, 1:].max(-1)
    fine = fixed.shift(box, d / torch.tensor([10., 10., 5., 5.])).clamp(0, SIZE)
    ok = (score > .4) & ((fine[:, 2:] - fine[:, :2]) > 1).all(1)
    fine, idx, cls = fine[ok], idx[ok], cls[ok]
    g = obj[idx]
    v, k = (iou(fine[:, None], g[..., 1:5])[:, 0] * (g[..., 0] == cls[:, None])).max(-1)
    return idx[v >= .5], k[v >= .5], fine[v >= .5]


def boxes(f, obj, rs, most):
    """배울 상자. 다른 사람과 겹친 사람을 더 자주 고른다"""
    B, K = (obj[..., 0] >= 0).nonzero(as_tuple=True)
    g = obj[B, K, 1:5]
    j = g + (g[:, 2:] - g[:, :2]).repeat(1, 2) * torch.from_numpy(rs.normal(0, .06, g.shape).astype(np.float32))
    j = torch.stack([torch.minimum(j[:, 0], j[:, 2] - 1), torch.minimum(j[:, 1], j[:, 3] - 1), j[:, 2], j[:, 3]], 1).clamp(0, SIZE)
    i2, k2, b2 = found(f, obj)
    I, K, X = torch.cat([B, i2]), torch.cat([K, k2]), torch.cat([j, b2])
    ok = ((X[:, 2:] - X[:, :2]) > 1.5).all(1)
    I, K, X = I[ok], K[ok], X[ok]
    other = (obj[I][..., 0] == 0) & (torch.arange(obj.shape[1])[None] != K[:, None])
    near = (iou(obj[I, K, 1:5][:, None], obj[I][..., 1:5])[:, 0] * other).amax(1)
    p = torch.where(obj[I, K, 0] == 0, 1 + 3 * (near > .05).float(), torch.tensor(.6)).numpy().astype(float)
    s = torch.from_numpy(rs.choice(len(I), min(most, len(I)), replace=False, p=p / p.sum()))
    return I[s], K[s], X[s]


def loss(net, f, inst, obj, I, K, X):
    o, cls = net.mask(f, X, I), obj[I, K, 0].long()
    o, g = o[torch.arange(len(I)), cls], box_grid(X, 28)
    t = sample((inst[I] == K[:, None, None] + 1).float()[:, None], g)[:, 0]
    # 같은 종류의 다른 물체가 있는 자리는 세 배로 친다
    mate = torch.cat([torch.zeros(len(I), 1, dtype=torch.bool), (obj[I][..., 0] == cls[:, None]) & (torch.arange(obj.shape[1])[None] != K[:, None])], 1)
    u = sample(torch.stack([mate[i][inst[I[i]].long()] for i in range(len(I))]).float()[:, None], g)[:, 0]
    p = torch.sigmoid(o)
    dice = 1 - (2 * (p * t).sum((1, 2)) + 1) / ((p + t).sum((1, 2)) + 1)
    return (F.binary_cross_entropy_with_logits(o, t, reduction='none') * (1 + 2 * u)).mean() * 1.5 + dice.mean()


@torch.no_grad()
def test(net, d, n, bins=(0, 1e-3, .1, .2, .3, .4, .5, .6)):
    """정답 상자를 주고 잰 마스크의 IoU: 종류마다의 평균과, 두 사람의 상자가 겹친 만큼마다 둘 가운데 낮은 쪽"""
    by, pair = [[] for _ in range(NC)], [[] for _ in bins]
    for a in range(0, n, 20):
        x, inst, obj = images(d, np.arange(a, min(n, a + 20)))
        B, K = (obj[..., 0] >= 0).nonzero(as_tuple=True)
        X, cls, mine = obj[B, K, 1:5], obj[B, K, 0].long(), {}
        o = torch.sigmoid(net.mask(fixed.backbone(x), X, B))[torch.arange(len(B)), cls]
        for r in range(len(B)):
            t, g = inst[B[r]] == K[r] + 1, paste(o[r], X[r]) > .5
            mine[int(B[r]), int(K[r])] = v = float((t & g).sum() / (t | g).sum().clamp(min=1))
            by[cls[r]].append(v)
        for i in range(len(x)):
            ps = (obj[i, :, 0] == 0).nonzero()[:, 0].tolist()
            for p, q in ((p, q) for p in ps for q in ps if q < p):
                v = float(iou(obj[i, p][None, 1:5], obj[i, q][None, 1:5])[0, 0])
                pair[max(j for j in range(len(bins)) if v >= bins[j])].append(min(mine[i, p], mine[i, q]))
    return [round(float(np.mean(b)), 3) for b in by], [f'  상자 겹침 {bins[k]}부터 {len(v)}쌍: 낮은 쪽 {np.mean(v):.3f}, 0.6 넘은 쌍 {np.mean(np.array(v) > .6):.2f}' for k, v in enumerate(pair) if v]


if __name__ == '__main__':
    A = argparse.ArgumentParser()
    A.add_argument('data'); A.add_argument('crowd'); A.add_argument('start'); A.add_argument('out')
    A.add_argument('--steps', type=int, default=4000); A.add_argument('--minutes', type=float, default=9.5)
    a = A.parse_args()
    torch.set_num_threads(1); torch.manual_seed(1)
    net, half, step, ema = Net(), a.out + '.part', 0, None
    fresh = {k: v.clone() for k, v in net.state_dict().items() if k.startswith('layer.m')}
    net.take(torch.load(a.start, map_location='cpu')['model'])
    net.load_state_dict({**net.state_dict(), **fresh})  # 이 머리는 처음부터 배운다
    head = nn.ModuleList(net.layer[k] for k in net.layer if k[0] == 'm')
    net.eval(); head.train()
    opt = torch.optim.AdamW(head.parameters(), 3e-3, betas=(.9, .99), weight_decay=.02)
    if os.path.exists(half):
        z = torch.load(half, weights_only=False)
        head.load_state_dict(z['head']); opt.load_state_dict(z['opt']); ema, step = z['ema'], z['step']
        print(f'{step}걸음부터 이어서', flush=True)
    plain, crowd, rs, t0, log = load(a.data, 'train'), load(a.crowd, 'train'), np.random.RandomState(7 + step), time.time(), 0
    pick = lambda d, n: images(d, np.sort(rs.choice(len(d['img']), n, replace=False)), rs)
    net.training = True  # 합성곱을 16비트로 셈하게 한다 (scene_net.py 의 L)
    while step < a.steps and time.time() - t0 < a.minutes * 60:
        for g in opt.param_groups:
            g['lr'] = 4e-3 * min(1, (step + 1) / 60) * (.5 * (1 + math.cos(math.pi * step / a.steps)) * .98 + .02)
        x, inst, obj = (torch.cat(v) for v in zip(pick(plain, 8), pick(crowd, 12)))
        with torch.no_grad():
            f = fixed.backbone(x)
        L = loss(net, f, inst, obj, *boxes(f, obj, rs, 96))
        opt.zero_grad(); L.backward(); nn.utils.clip_grad_norm_(head.parameters(), 5.); opt.step()
        step += 1; log = .97 * log + .03 * L.item() if log else L.item()
        if step % 10 == 0:
            s = head.state_dict()
            ema = {k: v.clone() if ema is None or not v.dtype.is_floating_point else .93 * ema[k] + .07 * v for k, v in s.items()}
        if step % 100 == 0:
            torch.save({'head': head.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step}, half)
            print(step, f'{time.time() - t0:.0f}초', round(log, 4), flush=True)
    torch.save({'head': head.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step}, half)
    head.load_state_dict(ema); net.eval()
    if step >= a.steps:
        torch.save({'model': net.state_dict()}, a.out)
    print(step, '걸음\n보통 그림', *test(net, load(a.data, 'val'), 200)[0])
    by, rows = test(net, load(a.crowd, 'val'), 300)
    print('겹친 그림', *by, *rows, sep='\n', flush=True)
