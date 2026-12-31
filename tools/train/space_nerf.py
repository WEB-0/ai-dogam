"""작은 NeRF 를 사진 2, 4, 8, 16, 32장과 ‘앞에서만 찍은 16장’으로 따로 배운다.

    node tools/train/space_photos.mjs <사진 폴더>
    OMP_NUM_THREADS=1 python tools/train/space_nerf.py <사진 폴더> <결과 폴더> 32 [반복=4000] [씨앗=0]

신경망: 자리 (x, y, z) → 사인·코사인 여섯 단 → 64칸 × 4층(ReLU) → 막힌 정도와 색. 숫자 15,300개쯤.
원래 논문(256칸 × 8층, 보는 방향도 넣음)을 줄인 것이다. 색은 보는 방향에 따라 달라지지 않는다.
빛줄기마다 고르게 뽑은 자리와, 막혀 있을 법한 자리에서 더 뽑은 자리를 합해 32곳을 묻는다.
"""
import math, os, sys, time
import numpy as np
import torch

LEVELS, WIDTH, DEPTH, DENSE = 6, 64, 4, 20.0
LO, HI = torch.tensor([-1.04, -1.04, -0.14]), torch.tensor([1.04, 1.04, 0.86])
MID, HALF = torch.tensor([0.0, 0.0, 0.36]), 1.04
SKY = torch.tensor([0.925, 0.937, 0.95])
FREQ = math.pi * 2.0 ** torch.arange(LEVELS)


def make(seed):
    g = torch.Generator().manual_seed(seed)
    sizes = [3 + 6 * LEVELS] + [WIDTH] * DEPTH + [4]
    p = []
    for i, (a, b) in enumerate(zip(sizes, sizes[1:])):
        last = i == DEPTH
        w = torch.randn(b, a, generator=g) * (0.1 / math.sqrt(a) if last else math.sqrt(2 / a))
        p += [w, torch.zeros(b)]
    p[-1][0] = -2.5
    return [q.requires_grad_() for q in p]


def ask(p, x):
    """자리 [n, 3] 를 묻는다 → 막힌 정도의 날값, 색의 날값"""
    q = (x - MID) / HALF
    a = (q[:, :, None] * FREQ).flatten(1)
    h = torch.cat([q, a.sin(), a.cos()], 1)
    for i in range(DEPTH):
        h = torch.relu(torch.addmm(p[2 * i + 1], h, p[2 * i].T))
    return torch.addmm(p[-1], h, p[-2].T)


def rays(cam, w, h, px=None):
    """사진 [n, 12] 의 모든 화소에서 나가는 빛줄기"""
    e, r, u, f = cam[:, 0:3], cam[:, 3:6], cam[:, 6:9], cam[:, 9:12]
    a = ((torch.arange(w) + 0.5) / w * 2 - 1) * 1.25
    b = 1 - (torch.arange(h) + 0.5) / h * 2
    d = f[:, None, None] + a[None, None, :, None] * r[:, None, None] + b[None, :, None, None] * u[:, None, None]
    d = d / d.norm(dim=-1, keepdim=True)
    return e[:, None, None].expand_as(d).reshape(-1, 3), d.reshape(-1, 3)


def span(o, d):
    """빛줄기가 모형을 감싼 상자와 둥근 기둥 안을 지나는 구간"""
    inv = 1 / torch.where(d.abs() < 1e-9, torch.full_like(d, 1e-9), d)
    a, b = (LO - o) * inv, (HI - o) * inv
    t0, t1 = torch.minimum(a, b).amax(1), torch.maximum(a, b).amin(1)
    A, B, C = (d[:, :2] ** 2).sum(1), (o[:, :2] * d[:, :2]).sum(1), (o[:, :2] ** 2).sum(1) - 1.02 ** 2
    D = (B * B - A * C)
    s = D.clamp_min(0).sqrt()
    t0, t1 = torch.maximum(t0, (-B - s) / A), torch.minimum(t1, (-B + s) / A)
    return t0, t1, (D > 0) & (t1 > t0 + 0.02)


def blend(sig, rgb, t, far):
    """앞에서부터 겹쳐 색 하나로: C = Σ T(1 − e^(−σδ))c + 끝까지 남은 빛 × 뒤 벽"""
    gap = torch.cat([t[:, 1:], far[:, None]], 1) - t
    s = torch.cumsum(sig * gap, 1)
    left = torch.exp(-torch.cat([torch.zeros_like(s[:, :1]), s], 1))
    w = left[:, :-1] - left[:, 1:]
    return (w[..., None] * rgb).sum(1) + left[:, -1:] * SKY, w


class Fog:
    """지금까지 배운 ‘막힌 정도’를 거친 칸에 적어 둔 것. 어디를 더 물을지 고를 때만 쓴다"""
    n = (48, 48, 24)

    def __init__(self):
        ax = [torch.linspace(float(LO[i]), float(HI[i]), self.n[i]) for i in range(3)]
        self.p = torch.stack(torch.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
        self.v = None

    @torch.no_grad()
    def update(self, p):
        s = torch.cat([ask(p, q)[:, 0] for q in self.p.split(16384)])
        self.v = torch.nn.functional.max_pool3d((torch.nn.functional.softplus(s) * DENSE).view(1, 1, *self.n), 3, 1, 1)

    def at(self, x):
        g = ((x - LO) / (HI - LO) * 2 - 1).flip(-1).view(1, -1, 1, 1, 3)
        return torch.nn.functional.grid_sample(self.v, g, align_corners=True).view(x.shape[:-1])


def sample(o, d, t0, t1, n, fog, g, fine=0.5):
    """고르게 뽑은 자리 + 막혀 있을 법한 자리"""
    k = o.shape[0]
    m = n if fog.v is None else n - int(n * fine)
    u = (torch.arange(m) + (torch.rand(k, m, generator=g) if g else 0.5)) / m
    t = t0[:, None] + (t1 - t0)[:, None] * u
    if fog.v is None:
        return t
    c = 48
    e = t0[:, None] + (t1 - t0)[:, None] * (torch.arange(c) + 0.5) / c
    s = fog.at(o[:, None] + d[:, None] * e[..., None]) * ((t1 - t0) / c)[:, None]
    q = torch.cumsum(s, 1)
    w = torch.exp(-(q - s)) - torch.exp(-q) + 1e-3
    cdf = torch.cumsum(w, 1)
    cdf = cdf / cdf[:, -1:]
    r = (torch.arange(n - m) + (torch.rand(k, n - m, generator=g) if g else torch.full((k, n - m), 0.5))) / (n - m)
    j = torch.searchsorted(cdf, r).clamp_max(c - 1)
    lo = torch.where(j > 0, cdf.gather(1, (j - 1).clamp_min(0)), torch.zeros(()))
    f = ((r - lo) / (cdf.gather(1, j) - lo).clamp_min(1e-6)).clamp(0, 1)
    return torch.cat([t, t0[:, None] + (t1 - t0)[:, None] * (j + f) / c], 1).sort(1).values


def shade(p, o, d, t0, t1, n, fog, g=None):
    t = sample(o, d, t0, t1, n, fog, g)
    v = ask(p, (o[:, None] + d[:, None] * t[..., None]).reshape(-1, 3)).view(*t.shape, 4)
    return blend(torch.nn.functional.softplus(v[..., 0]) * DENSE, torch.sigmoid(v[..., 1:]), t, t1)


@torch.no_grad()
def picture(p, cam, w, h, fog, n=64):
    o, d = rays(cam, w, h)
    t0, t1, ok = span(o, d)
    out = SKY.repeat(o.shape[0], 1)
    for i in ok.nonzero()[:, 0].split(512):
        out[i] = shade(p, o[i], d[i], t0[i], t1[i], n, fog)[0]
    return out.view(-1, h, w, 3)


psnr = lambda a, b: float(-10 * torch.log10(((a - b) ** 2).mean((1, 2, 3))).mean())


def main():
    src, dst, name = sys.argv[1:4]
    steps, seed = int((sys.argv[4:5] or ['4000'])[0]), int((sys.argv[5:6] or ['0'])[0])
    torch.set_num_threads(1)
    os.makedirs(dst, exist_ok=True)
    load = lambda f: torch.from_numpy(np.load(f'{src}/{f}.npy'))
    kind = 'front' if name == 'front' else 'all'
    rgb, cam = load(kind + '_rgb'), load(kind + '_cam')
    if name != 'front':
        rgb, cam = rgb[:int(name)], cam[:int(name)]
    test, tcam = load('unseen_rgb')[::3], load('unseen_cam')[::3]
    small = lambda x: torch.nn.functional.avg_pool2d(x.permute(0, 3, 1, 2), 2).permute(0, 2, 3, 1)
    h, w = rgb.shape[1:3]
    o, d = rays(cam, w, h)
    t0, t1, ok = span(o, d)
    o, d, t0, t1, c = o[ok], d[ok], t0[ok], t1[ok], rgb.reshape(-1, 3)[ok]
    p, g, fog = make(seed), torch.Generator().manual_seed(1000 + seed), Fog()
    opt = torch.optim.Adam(p, lr=4e-3, betas=(0.9, 0.99))
    print(name, '장, 빛줄기', len(o), '개, 숫자', sum(q.numel() for q in p), '개', flush=True)
    t, cpu, L = time.time(), time.process_time(), 0
    for s in range(1, steps + 1):
        for q in opt.param_groups:
            q['lr'] = 4e-3 * 0.08 ** (s / steps) * min(1, s / 100)
        i = torch.randint(len(o), (512,), generator=g)
        out, _ = shade(p, o[i], d[i], t0[i], t1[i], 32, fog, g)
        loss = ((out - c[i]) ** 2).mean()
        opt.zero_grad(set_to_none=True)
        loss.backward()
        opt.step()
        v = float(loss.detach())
        L = v if s == 1 else 0.98 * L + 0.02 * v
        if s >= 200 and s % 200 == 0:
            fog.update(p)
        if s % 500 == 0 or s == steps:
            a = psnr(picture(p, cam[:4], w // 2, h // 2, fog, 48), small(rgb[:4]))
            b = psnr(picture(p, tcam, w // 2, h // 2, fog, 48), small(test))
            print(f'{s:5d}  손실 {L:.5f}  찍은 자리 {a:.2f} dB  안 찍은 자리 {b:.2f} dB  {time.time() - t:.0f}초 (계산 {time.process_time() - cpu:.0f}초)', flush=True)
            np.savez(f'{dst}/{name}-{seed}.npz', **{('w' if j % 2 == 0 else 'b') + str(j // 2): q.detach().numpy() for j, q in enumerate(p)})


if __name__ == '__main__':
    main()
