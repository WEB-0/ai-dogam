"""초해상도(SRCNN) 신경망을 학습시킨다. 결과는 src/sims/srcnn/weights.json 에 싣는다.

    python tools/train/srcnn.py photos <받은 사진 폴더> <작업 폴더>            배울 사진을 밝기 하나로 바꾸어 모은다
    python tools/train/srcnn.py train <photo|plate> <2|3|4> <CPU 분> <작업 폴더> [이어 배울 파일]
    python tools/train/srcnn.py export <작업 폴더> <만들 weights.json>

층은 셋이다. 9×9 필터 → 1×1(사진) 또는 5×5(번호판) → 5×5. 넣는 그림은 줄였다가 이중삼차 보간으로 제 크기로 늘린 것이다.
사진: 너구리(scipy face, CC0), 독수리·풀밭·자갈·커피·허블 심우주(scikit-image 시험용 사진, CC0·공공 영역).
      화면에서 시험하는 고양이(chelsea), 발사대(rocket), 벽돌(brick)은 배울 때 쓰지 않는다.
번호판: tools/train/srcnn_plates.mts 가 그린 것.
"""
import json, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
torch.set_num_threads(1)
import os; L1 = os.environ.get('L1')

NOISE = 0.05   # 번호판에 섞는 잡음 (plate.ts 의 NOISE 와 같다)
SIZE = {'photo': (9, 1, 5, 64, 32), 'plate': (9, 5, 5, 32, 16)}


class Net(nn.Module):
    def __init__(self, a, b, c, n1, n2):
        super().__init__()
        self.c1, self.c2, self.c3 = nn.Conv2d(1, n1, a), nn.Conv2d(n1, n2, b), nn.Conv2d(n2, 1, c)
        self.pad = (a + b + c - 3) // 2
        # 처음에는 넣은 그림을 그대로 내보내게 한다. 거기서부터 조금씩 고쳐 배운다
        for m, sd in ((self.c1, .02), (self.c2, .02), (self.c3, .002)):
            nn.init.normal_(m.weight, 0, sd); nn.init.zeros_(m.bias)
            m.weight.data[0, 0] = 0; m.weight.data[0, 0, m.kernel_size[0] // 2, m.kernel_size[0] // 2] = 1
        self.c2.weight.data[0, 1:] = 0

    def core(self, x):  # 가장자리를 덧대지 않은 채
        return self.c3(F.relu(self.c2(F.relu(self.c1(x)))))

    def forward(self, x):
        return self.core(F.pad(x, (self.pad,) * 4, mode='replicate'))


def size(x, h, w): return F.interpolate(x, size=(h, w), mode='bicubic', antialias=True)
def to8(x): return (x.clamp(0, 1) * 255).round() / 255
def spoil(x, s, noise=0., g=None):
    """줄였다가 제 크기로 늘린다"""
    h, w = x.shape[-2:]
    low = size(x, h // s, w // s)
    if noise: low = low + noise * torch.randn(low.shape, generator=g)
    return to8(size(to8(low), h, w))
def psnr(a, b): return float(-10 * torch.log10(((a.clamp(0, 1) - b) ** 2).mean()))


def photos(src, out):
    import bz2
    from PIL import Image
    src, out = pathlib.Path(src), pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    rac = Image.fromarray(np.frombuffer(bz2.decompress((src / 'face.dat').read_bytes()), np.uint8).reshape(768, 1024, 3))
    pick = {'raccoon': (rac, (1.5, 2, 3)), 'eagle': ('eagle.png', (2, 3, 4)), 'grass': ('grass.png', (1.5, 2, 3)), 'gravel': ('gravel.png', (1.5, 2, 3)), 'coffee': ('coffee.png', (1.5, 2, 3)), 'hubble': ('hubble_deep_field.jpg', (2, 3))}
    all_ = {}
    for name, (f, by) in pick.items():
        im = (f if not isinstance(f, str) else Image.open(src / f)).convert('RGB')
        for k in by:
            a = np.asarray(im.resize((round(im.width / k), round(im.height / k)), Image.Resampling.LANCZOS)).astype(float) @ [.299, .587, .114]
            all_[f'{name}_{k}'] = np.round(a).astype(np.uint8); print(name, k, a.shape, round(a.std(), 1))
    np.savez(out / 'photos.npz', **all_)


def batches(kind, s, work, seed):
    r = np.random.default_rng(seed); g = torch.Generator().manual_seed(seed)
    if kind == 'plate':
        a = np.fromfile(pathlib.Path(work) / 'plates.u8', np.uint8).reshape(-1, 1, 24, 72)
        while True:
            y = torch.from_numpy(a[r.integers(len(a), size=24)] / 255.).float()
            yield spoil(y, s, NOISE, g), y
    z = np.load(pathlib.Path(work) / 'photos.npz'); ims = [z[k] for k in z.files]
    # 무늬가 많은 큰 사진일수록 자주. 까만 하늘뿐인 허블은 조금만
    w = np.array([(.3 if 'hubble' in k else 1.) * np.sqrt(z[k].size) for k in z.files]); w /= w.sum()
    while True:
        y = []
        while len(y) < 10:
            a = ims[r.choice(len(ims), p=w)]; i, j = r.integers(a.shape[0] - 72 + 1), r.integers(a.shape[1] - 72 + 1)
            p = np.rot90(a[i:i + 72, j:j + 72], r.integers(4)); p = p[:, ::-1] if r.integers(2) else p
            if p.std() > 5: y.append(p.copy())
        y = torch.from_numpy(np.stack(y)[:, None] / 255.).float()
        yield spoil(y, s), y


def train(kind, s, minutes, work, init=None):
    s, minutes, work = int(s), float(minutes), pathlib.Path(work); torch.manual_seed(s)
    net = Net(*SIZE[kind])
    if init: net.load_state_dict(torch.load(init))
    top = 1.5e-3 if not init else 7e-4
    opt = torch.optim.Adam(net.parameters(), top); data = batches(kind, s, work, 10 + s); t0 = time.process_time(); seen, base, i = 0., 0., 0
    while (u := (time.process_time() - t0) / 60 / minutes) < 1:
        for q in opt.param_groups: q['lr'] = top * (0.02 + 0.98 * 0.5 * (1 + np.cos(np.pi * u))) * min(1, (i + 1) / 100)
        x, y = next(data); p = net.pad; e = y[..., p:-p, p:-p]
        d = net.core(x) - e; loss = d.abs().mean() * .2 if L1 else (d ** 2).mean(); opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), .5); opt.step()
        seen += float((d.detach() ** 2).mean()); base += float(((x[..., p:-p, p:-p] - e) ** 2).mean()); i += 1
        if i % 250 == 0: print(f'{kind} {s}배 {i}번째 {(time.process_time() - t0) / 60:.1f}분  보간 {-10 * np.log10(base / 250):.2f}  신경망 {-10 * np.log10(seen / 250):.2f} dB', flush=True); seen = base = 0.
    torch.save(net.state_dict(), work / f'{kind}{s}.pt')


def export(work, out):
    sys.path.insert(0, str(pathlib.Path(__file__).parent)); from export_weights import save
    d = {}
    for kind in SIZE:
        for s in (2, 3, 4):
            for k, v in torch.load(pathlib.Path(work) / f'{kind}{s}.pt').items(): d[f'{kind}{s}.{k}'] = v
    save(d, out, bits=None, big=4000)


if __name__ == '__main__':
    {'photos': photos, 'train': train, 'export': export}[sys.argv[1]](*sys.argv[2:])
