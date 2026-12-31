"""따로 배운 신경망 다섯 개를 브라우저가 읽는 파일 하나로 묶는다. 묶은(줄인) 가중치로 다시 재어, 시험에 쓸 기준값도 함께 적는다.

    OMP_NUM_THREADS=1 python tools/train/space_pack.py <사진 폴더> <신경망 폴더>

만드는 것: src/worlds/space/nets.json, tests/nerf.ref.json
"""
import json, pathlib, sys
import numpy as np
import torch
from export_weights import pack, unpacked
import space_nerf as N

KINDS = ['2', '4', '8', '32', 'front']
root = pathlib.Path(__file__).resolve().parents[2]
src, nets = sys.argv[1:3]
load = lambda f: torch.from_numpy(np.load(f'{src}/{f}.npy'))
torch.set_num_threads(1)
torch.manual_seed(5)

rgb, cam, front, fcam, new, ncam = (load(k) for k in ('all_rgb', 'all_cam', 'front_rgb', 'front_cam', 'unseen_rgb', 'unseen_cam'))
x = N.LO + (N.HI - N.LO) * torch.rand(40, 3)
packs, ref = {}, {'points': [round(v, 5) for v in x.flatten().tolist()], 'raw': {}, 'rays': [], 'color': {}, 'seen': {}, 'unseen': {}}
rays = [(0, 25, 0.45, 0.35), (0, 25, 0.74, 0.35), (90, 25, 0.55, 0.5), (90, 25, 0.68, 0.5), (200, 40, 0.5, 0.6), (300, 12, 0.3, 0.55), (45, 60, 0.6, 0.3), (0, 25, 0.02, 0.02)]
ref['rays'] = [list(r) for r in rays]


def orbit(az, el):
    """src/worlds/space/camera.ts 의 orbit 과 같은 셈"""
    a, b, F = np.radians(az), np.radians(el), 1 / np.tan(np.radians(17.3))
    sa, ca, sb, cb = np.sin(a), np.cos(a), np.sin(b), np.cos(b)
    return np.array([3.5 * sa * cb, -3.5 * ca * cb, 0.17 + 3.5 * sb]), np.array([ca, sa, 0]), np.array([-sa * sb, ca * sb, cb]), F * np.array([-sa * cb, ca * cb, -sb])


def color(p, az, el, sx, sy, gap=0.02):
    """빛줄기 하나를 2 mm 간격으로 끊어 더한 색 (64비트로)"""
    e, r, u, f = orbit(az, el)
    d = f + (2 * sx - 1) * 1.25 * r + (1 - 2 * sy) * u
    d = d / np.linalg.norm(d)
    o, q = torch.tensor(e)[None].float(), torch.tensor(d)[None].float()
    t0, t1, ok = N.span(o, q)
    if not bool(ok[0]):
        return N.SKY.tolist()
    n = max(1, int(np.floor((float(t1) - float(t0)) / gap + 1e-6)))
    t = float(t0) + (np.arange(n) + 0.5) * gap
    v = N.ask(p, torch.tensor(e + t[:, None] * d).float()).double().numpy()
    a = 1 - np.exp(-np.logaddexp(0, v[:, 0]) * N.DENSE * gap)
    left = np.concatenate([[1], np.cumprod(1 - a)])
    c = 1 / (1 + np.exp(-v[:, 1:]))
    return ((left[:-1] * a)[:, None] * c).sum(0) + left[-1] * N.SKY.double().numpy()


with torch.no_grad():
    for k in KINDS:
        z = np.load(f'{nets}/{k}-0.npz')
        packs[k] = pack({n: z[n] for n in sorted(z.files, key=lambda s: (int(s[1:]), s[0] == 'b'))})
        u = unpacked(packs[k])
        p = [torch.from_numpy(u[n + str(i)].copy()) for i in range(N.DEPTH + 1) for n in 'wb']
        ref['raw'][k] = [round(v, 3) for v in N.ask(p, x).flatten().tolist()]
        ref['color'][k] = [[round(float(v), 4) for v in color(p, *r)] for r in rays]
        fog = N.Fog()
        fog.update(p)
        a, b = (front, fcam) if k == 'front' else (rgb[:int(k)], cam[:int(k)])
        ref['seen'][k] = round(N.psnr(N.picture(p, b, 100, 80, fog), a), 2)
        ref['unseen'][k] = round(N.psnr(N.picture(p, ncam, 100, 80, fog), new), 2)
        print(k, '찍은 자리', ref['seen'][k], 'dB, 찍지 않은 자리 24곳', ref['unseen'][k], 'dB', flush=True)

out = root / 'src/worlds/space/nets.json'
out.write_text(json.dumps(packs, separators=(',', ':')))
(root / 'tests/nerf.ref.json').write_text(json.dumps(ref, separators=(',', ':')))
print(out, f'{out.stat().st_size / 1024:.0f} KB')
