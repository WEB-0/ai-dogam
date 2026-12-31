"""작은 그림 세상(src/worlds/icons/)에서 배우는 모델들의 모양. 브라우저의 src/worlds/icons/model.ts 가 같은 셈을 한다.

  그림 64×64×3  --Encoder-->  숫자판 8×8×4 (48분의 1)  --Decoder-->  그림
"""
import math
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F


def conv(a, b, k=3, zero=False, bias=True):
    m = nn.Conv2d(a, b, k, padding=k // 2, bias=bias)
    if zero:
        nn.init.zeros_(m.weight)
        if bias: nn.init.zeros_(m.bias)
    return m


class Res(nn.Module):
    """x + conv(silu(conv(silu(x))))"""
    def __init__(self, c, h=None):
        super().__init__()
        h = h or c
        self.a, self.b = conv(c, h), conv(h, c, zero=True)

    def forward(self, x):
        return x + self.b(F.silu(self.a(F.silu(x))))


class Encoder(nn.Module):
    """배울 때만 쓴다"""
    def __init__(self, z=4):
        super().__init__()
        self.i = conv(48, 64)
        self.r1 = Res(64)
        self.d = conv(256, 96, 1)
        self.r2, self.r3 = Res(96), Res(96)
        self.o = conv(96, z)
        self.norm = nn.BatchNorm2d(z, affine=False, momentum=0.02)

    def forward(self, x):
        x = self.r1(self.i(F.pixel_unshuffle(x, 4)))
        x = self.r3(self.r2(self.d(F.pixel_unshuffle(x, 2))))
        return self.norm(self.o(F.silu(x)).float())


class Decoder(nn.Module):
    def __init__(self, z=4, c=(64, 48, 32)):
        super().__init__()
        a, b, d = c
        self.i = conv(z, a)
        self.r1 = Res(a)
        self.u1 = conv(a, b)
        self.r2 = Res(b)
        self.u2 = conv(b, d)
        self.c3 = conv(d, d)
        self.o = conv(d, 12)

    def forward(self, z):
        up = lambda x: F.interpolate(x, scale_factor=2, mode='nearest')
        x = self.r1(self.i(z))
        x = self.r2(self.u1(up(F.silu(x))))
        x = self.u2(up(F.silu(x)))
        x = x + self.c3(F.silu(x))
        return F.pixel_shuffle(self.o(F.silu(x)), 2)


class Judge(nn.Module):
    """그림을 보고 물건, 색, 배경을 맞힌다. 만든 그림이 글과 맞는지 재는 데만 쓴다 (화면에는 싣지 않는다)"""
    def __init__(self, c=48):
        super().__init__()
        self.f = nn.Sequential(conv(12, c), nn.ReLU(), nn.MaxPool2d(2), conv(c, c), nn.BatchNorm2d(c), nn.ReLU(), nn.MaxPool2d(2), conv(c, 2 * c), nn.BatchNorm2d(2 * c), nn.ReLU(), nn.MaxPool2d(2), conv(2 * c, 2 * c), nn.BatchNorm2d(2 * c), nn.ReLU())
        self.h = nn.Linear(2 * c * 4, 16)

    def forward(self, x):
        y = F.adaptive_avg_pool2d(self.f(F.pixel_unshuffle(x, 2)).float(), 2).flatten(1)
        return self.h(y).split([6, 6, 4], 1)


class Ema:
    def __init__(self, m, k=0.999):
        self.k, self.n, self.s = k, 0, {n: p.detach().clone().float() for n, p in m.state_dict().items()}

    @torch.no_grad()
    def step(self, m):
        self.n += 1
        k = min(self.k, (1 + self.n) / (10 + self.n))
        for n, p in m.state_dict().items():
            if p.dtype.is_floating_point: self.s[n].lerp_(p.float(), 1 - k)
            else: self.s[n] = p.clone()


def batch_of(rgb, idx, flip):
    """uint8 [N,64,64,3] 에서 골라 -1…1 [B,3,64,64] 로"""
    a = np.stack([rgb[i, :, ::-1] if f else rgb[i] for i, f in zip(idx, flip)])
    return (torch.from_numpy(a).permute(0, 3, 1, 2).float() / 127.5 - 1).contiguous(memory_format=torch.channels_last)


def grid(imgs, path, cols=8, zoom=2):
    """확인용 그림 여러 장. imgs: [N,3,H,W] -1…1"""
    from PIL import Image
    n, _, h, w = imgs.shape
    rows = math.ceil(n / cols)
    o = np.full((rows * (h + 2), cols * (w + 2), 3), 255, np.uint8)
    a = ((imgs.float().clamp(-1, 1) + 1) * 127.5).byte().permute(0, 2, 3, 1).numpy()
    for i in range(n):
        y, x = (i // cols) * (h + 2), (i % cols) * (w + 2)
        o[y:y + h, x:x + w] = a[i]
    Image.fromarray(o).resize((o.shape[1] * zoom, o.shape[0] * zoom), 0).save(path)
