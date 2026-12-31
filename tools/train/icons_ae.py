"""그림 64×64×3 을 숫자판 8×8×4 로 줄였다가 되살리는 법을 배운다.
   OMP_NUM_THREADS=1 python icons_ae.py 자료폴더 나갈폴더 [걸음=6000]
숫자판에 잡음을 조금 섞어 펼치게 해서, 숫자가 조금 틀려도 또렷한 그림이 나오게 한다."""
import os, sys, time
import numpy as np
import torch
import torch.nn.functional as F
from icons_net import Decoder, Ema, Encoder, batch_of, grid

data, out, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 6000
os.makedirs(out, exist_ok=True)
torch.set_num_threads(1); torch.manual_seed(0); r = np.random.default_rng(0)
rgb = np.load(f'{data}/rgb.npy', mmap_mode='r'); N = len(rgb) - 512
E, D = Encoder().to(memory_format=torch.channels_last), Decoder().to(memory_format=torch.channels_last)
print('가중치', sum(p.numel() for p in E.parameters()), sum(p.numel() for p in D.parameters()), flush=True)
B, lr = 32, 2.5e-3
opt = torch.optim.AdamW([*E.parameters(), *D.parameters()], lr=lr, betas=(0.9, 0.99), weight_decay=1e-4)
ema_d, ema_e = Ema(D), Ema(E)
val = batch_of(rgb, range(N, N + 64), [False] * 64)
start = 0
if os.path.exists(f'{out}/ae.pt') and '--resume' in sys.argv:
    q = torch.load(f'{out}/ae.pt'); E.load_state_dict(q['E']); D.load_state_dict(q['D']); opt.load_state_dict(q['opt']); ema_d.s, ema_e.s, start = q['ed'], q['ee'], q['step']
t0, c0, run = time.time(), time.process_time(), 0
dx = lambda a: a[..., 1:] - a[..., :-1]
dy = lambda a: a[..., 1:, :] - a[..., :-1, :]
for s in range(start, steps):
    for g in opt.param_groups: g['lr'] = lr * min(1, (s + 1) / 200) * (0.5 + 0.5 * np.cos(np.pi * s / steps)) + 1e-5
    x = batch_of(rgb, r.integers(0, N, B), r.random(B) < 0.5)
    with torch.autocast('cpu', dtype=torch.bfloat16):
        z = E(x)
        sig = torch.rand(B, 1, 1, 1) * 0.3
        y = D((z + sig * torch.randn_like(z)).contiguous(memory_format=torch.channels_last))
    y = y.float()
    loss = (y - x).abs().mean() + 0.5 * ((dx(y) - dx(x)).abs().mean() + (dy(y) - dy(x)).abs().mean())
    opt.zero_grad(); loss.backward()
    torch.nn.utils.clip_grad_norm_([*E.parameters(), *D.parameters()], 1.0)
    opt.step(); ema_d.step(D); ema_e.step(E)
    run = loss.item() if s == start else run * 0.98 + loss.item() * 0.02
    if (s + 1) % 250 == 0 or s + 1 == steps:
        e2, d2 = Encoder().eval(), Decoder().eval(); e2.load_state_dict(ema_e.s); d2.load_state_dict(ema_d.s)
        with torch.no_grad(): v = e2(val); w = d2(v)
        psnr = -10 * torch.log10(((w.clamp(-1, 1) - val) ** 2).mean() / 4)
        print(f'{s + 1} loss {run:.4f} 되살림 PSNR {psnr:.2f} dB  z표준편차 {v.std((0, 2, 3)).numpy().round(2)}  CPU {time.process_time() - c0:.0f}s 벽 {time.time() - t0:.0f}s', flush=True)
        torch.save(dict(E=E.state_dict(), D=D.state_dict(), opt=opt.state_dict(), ed=ema_d.s, ee=ema_e.s, step=s + 1), f'{out}/ae.pt')
        if (s + 1) % 1000 == 0 or s + 1 == steps or s + 1 == 250: grid(torch.stack([val[:32], w[:32]], 1).flatten(0, 1), f'{out}/ae_{s + 1}.png', 16, 1)
