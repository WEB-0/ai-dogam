"""초해상도(SRCNN) 신경망을 학습시킨다. 결과는 src/sims/srcnn/weights.json 에 싣는다.

    python tools/train/srcnn.py photos <받은 사진 폴더> <작업 폴더>            배울 사진을 밝기 하나로 바꾸어 모은다
    python tools/train/srcnn.py shots <받은 사진 폴더> <만들 shots.json>       시험할 사진 석 장을 144×144점으로 잘라 싣는다
    python tools/train/srcnn.py train <photo|plate> <2|3|4> <CPU 분> <작업 폴더> [이어 배울 파일]
    python tools/train/srcnn.py export <작업 폴더> <만들 weights.json>
    python tools/train/srcnn.py ref <weights.json> <shots.json>              tests/srcnn.test.ts 에 적을 PyTorch 의 값을 낸다

층은 셋이다. 9×9 필터 → 1×1(사진) 또는 5×5(번호판) → 5×5. 넣는 그림은 줄였다가 이중삼차 보간으로 제 크기로 늘린 것이다.
사진 일곱 장: 독수리, 풀밭, 자갈, 커피(scikit-image 시험용 사진, CC0), 허블 심우주(NASA, 공공 영역),
      누각(danielbuechele)과 꽃(vultilion)(scikit-learn 의 china.jpg, flower.jpg, CC BY 2.0).
      화면에서 시험하는 고양이(chelsea), 발사대(rocket), 벽돌(brick)은 배울 때 쓰지 않는다.
번호판: tools/train/srcnn_plates.mts 가 그린 것.
"""
import json, os, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
torch.set_num_threads(1)

NOISE = 0.05   # 번호판에 섞는 잡음 (plate.ts 의 NOISE 와 같다)
SIZE = {'photo': (9, 1, 5, 64, 32), 'plate': (9, 5, 5, int(os.environ.get('N1', 32)), int(os.environ.get('N2', 16)))}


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

    def core(self, x, fast=False):  # 가장자리를 덧대지 않은 채. 배울 때는 앞의 두 층을 16비트로 빨리 돌린다
        with torch.autocast('cpu', dtype=torch.bfloat16, enabled=fast):
            z = F.relu(self.c2(F.relu(self.c1(x))))
        return self.c3(z.float())

    def forward(self, x, fast=False):
        return self.core(F.pad(x, (self.pad,) * 4, mode='replicate'), fast)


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
    from PIL import Image
    src, out = pathlib.Path(src), pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    pick = {'eagle': ('eagle.png', (1.5, 2, 3, 4)), 'grass': ('grass.png', (1.5, 2, 3)), 'gravel': ('gravel.png', (1.5, 2, 3)), 'coffee': ('coffee.png', (1.5, 2, 3)), 'hubble': ('hubble_deep_field.jpg', (2, 3)), 'temple': ('china.jpg', (1.5, 2, 3)), 'flower': ('flower.jpg', (1.5, 2, 3))}
    all_ = {}
    for name, (f, by) in pick.items():
        im = Image.open(src / f).convert('RGB')
        for k in by:
            a = np.asarray(im.resize((round(im.width / k), round(im.height / k)), Image.Resampling.LANCZOS)).astype(float) @ [.299, .587, .114]
            all_[f'{name}_{k}'] = np.round(a).astype(np.uint8); print(name, k, a.shape, round(a.std(), 1))
    np.savez(out / 'photos.npz', **all_)


def shots(src, out):
    import base64
    from PIL import Image
    pick = {'cat': ('chelsea.png', (110, 30, 380, 300), 0), 'tower': ('rocket.jpg', (20, 90, 350, 420), 0), 'brick': ('brick.png', (100, 100, 388, 388), 1)}
    d = {}
    for name, (f, box, turn) in pick.items():
        im = Image.open(pathlib.Path(src) / f).convert('RGB')
        im = (im.transpose(Image.Transpose.ROTATE_90) if turn else im).crop(box).resize((144, 144), Image.Resampling.LANCZOS)
        a = np.asarray(im).astype(float); y = a @ [.299, .587, .114]
        b64 = lambda v: base64.b64encode(np.clip(np.round(v), 0, 255).astype(np.uint8).tobytes()).decode()
        half = lambda v: v.reshape(72, 2, 72, 2).mean((1, 3))
        d[name] = {'y': b64(y)}
        if name != 'brick': d[name] |= {'cb': b64(half((a[..., 2] - y) / 1.772) + 128), 'cr': b64(half((a[..., 0] - y) / 1.402) + 128)}
    pathlib.Path(out).write_text(json.dumps(d, separators=(',', ':'))); print(out, pathlib.Path(out).stat().st_size // 1024, 'KB')


def batches(kind, s, work, seed):
    r = np.random.default_rng(seed); g = torch.Generator().manual_seed(seed)
    if kind == 'plate':  # 미리 줄였다 늘려 둔 쌍에서 골라 쓴다
        y = torch.from_numpy(np.fromfile(pathlib.Path(work) / 'plates.u8', np.uint8).reshape(-1, 1, 24, 72) / 255.).float()
        x = torch.cat([spoil(q, s, NOISE, g) for q in y.split(200)])
        while True: i = torch.from_numpy(r.integers(len(y), size=16)); yield x[i], y[i]
    z = np.load(pathlib.Path(work) / 'photos.npz'); ims = [z[k] for k in z.files]
    # 사진마다 고르게 뽑는다(한 사진 안에서는 큰 것을 자주). 까만 하늘뿐인 허블은 조금만
    name = [k.split('_')[0] for k in z.files]; w = np.array([np.sqrt(q.size) for q in ims])
    w = np.array([v / w[[m == n for m in name]].sum() * (.3 if n == 'hubble' else 1) for v, n in zip(w, name)]); w /= w.sum()
    while True:
        y = []
        while len(y) < 10:
            a = ims[r.choice(len(ims), p=w)]; i, j = r.integers(a.shape[0] - 72 + 1), r.integers(a.shape[1] - 72 + 1)
            p = np.rot90(a[i:i + 72, j:j + 72], r.integers(4)); p = p[:, ::-1] if r.integers(2) else p
            if p.std() > 5: y.append(p.copy())
        y = torch.from_numpy(np.stack(y)[:, None] / 255.).float()
        yield spoil(y, s), y


@torch.no_grad()
def last_layer(net, data, n=16, pull=1e-3):
    """앞의 두 층은 그대로 두고, 마지막 층의 가중치를 최소제곱법으로 바로 구한다. 걸음마다 흔들리는 경사하강법보다 끝이 깔끔하다"""
    k, c, p = net.c3.kernel_size[0], net.c3.in_channels, net.pad; m = k * k * c + 1
    now = torch.cat([net.c3.weight.flatten(), net.c3.bias]).double(); A, b = torch.zeros(m, m, dtype=torch.double), torch.zeros(m, dtype=torch.double)
    for _ in range(n):
        x, y = next(data); z = F.unfold(F.relu(net.c2(F.relu(net.c1(x)))), k).transpose(1, 2); e, e0 = y[..., p:-p, p:-p].flatten(1), x[..., p:-p, p:-p].flatten(1)
        for u, t, t0 in zip(z, e, e0):
            w = 1 / (float(((t - t0) ** 2).mean()) + 1e-4) / len(u); u = torch.cat([u, torch.ones(len(u), 1)], 1); r = t.double() - u.double() @ now
            A += w * (u.T @ u).double(); b += w * (u.double().T @ r)
    new = now + torch.linalg.solve(A + torch.diag(pull * (A.diagonal() + A.diagonal().mean())), b)
    net.c3.weight.copy_(new[:-1].reshape(net.c3.weight.shape).float()); net.c3.bias.copy_(new[-1:].float())


def train(kind, s, minutes, work, init=None):
    s, minutes, work = int(s), float(minutes), pathlib.Path(work); torch.manual_seed(s)
    net = Net(*SIZE[kind]).to(memory_format=torch.channels_last)
    data = batches(kind, s, work, 10 + s)
    if init: net.load_state_dict(torch.load(init))
    top = 1.5e-3 if not init else 7e-4
    opt = torch.optim.Adam(net.parameters(), top); t0 = time.process_time(); seen, base, gain, i = 0., 0., 0., 0
    while (u := (time.process_time() - t0) / 60 / minutes) < 1:
        for q in opt.param_groups: q['lr'] = top * (0.02 + 0.98 * 0.5 * (1 + np.cos(np.pi * u))) * min(1, (i + 1) / 100)
        x, y = next(data); x = x.to(memory_format=torch.channels_last); p = net.pad
        # 번호판은 가장자리까지, 사진은 덧댄 값이 끼어들지 않은 가운데만 견준다
        if kind == 'plate': d, d0 = net(x, True) - y, x - y
        else: e = y[..., p:-p, p:-p]; d, d0 = net.core(x, True) - e, x[..., p:-p, p:-p] - e
        # 사진은 조각마다 보간이 틀린 정도로 나누어 견준다. 나누지 않으면 대비가 센 조각 몇 개에 맞추느라 다른 사진을 지나치게 날카롭게 만든다
        e2, e0 = (d ** 2).mean((1, 2, 3)), (d0 ** 2).mean((1, 2, 3)); loss = e2.mean() if kind == 'plate' else .004 * (e2 / (e0 + 1e-4)).mean()
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), .5); opt.step()
        gain += float((e0 / e2.detach()).log10().mean()) * 10
        seen += float((d.detach() ** 2).mean()); base += float((d0 ** 2).mean()); i += 1
        if i % 250 == 0: print(f'{kind} {s}배 {i}번째 {(time.process_time() - t0) / 60:.1f}분  보간 {-10 * np.log10(base / 250):.2f}  신경망 {-10 * np.log10(seen / 250):.2f} dB  조각마다 평균 {gain / 250:+.2f}', flush=True); seen = base = gain = 0.
    if kind == 'photo': last_layer(net, data)
    torch.save(net.state_dict(), work / f"{kind}{s}{os.environ.get('TAG', '')}.pt")


def export(work, out):
    """가중치를 싣는다. 사진 신경망은 16비트로 둔다. 처음에 넣은 1 이 남아 있어, 8비트로 줄이면 곁의 작은 값이 뭉개져 보간보다도 나빠진다.
    번호판 신경망은 큰 층만 8비트로 줄인다 (PSNR 이 0.1 dB 안팎 내려간다)"""
    sys.path.insert(0, str(pathlib.Path(__file__).parent)); from export_weights import pack
    d = {}
    for kind in SIZE:
        for s in (2, 3, 4): d |= pack({f'{kind}{s}.{k}': v for k, v in torch.load(pathlib.Path(work) / f'{kind}{s}.pt').items()}, bits=16 if kind == 'photo' else None, big=4000)
    pathlib.Path(out).write_text(json.dumps(d, separators=(',', ':'))); print(out, pathlib.Path(out).stat().st_size // 1024, 'KB')


def ref(weights, shots_):
    import base64
    sys.path.insert(0, str(pathlib.Path(__file__).parent)); from export_weights import unpacked
    w = unpacked(json.load(open(weights))); at = [0, 77, 300, 431, 700, 863]; out = {'at': at, 'down': {}, 'up': {}, 'net': {}, 'psnr': {}}
    x = torch.tensor([(i * 37 % 101) / 100 for i in range(864)]).reshape(1, 1, 24, 36); take = lambda t: [round(float(v), 6) for v in t.flatten()[at]]
    nets = {}
    for kind in SIZE:
        for s in (2, 3, 4):
            net = nets[kind, s] = Net(*SIZE[kind]).eval(); net.load_state_dict({k.split('.', 1)[1]: torch.tensor(v) for k, v in w.items() if k.startswith(f'{kind}{s}.')})
            with torch.no_grad(): out['net'][f'{kind}{s}'] = take(net(x).clamp(0, 1))
    for s in (2, 3, 4):
        d = size(x, 24 // s, 36 // s); out['down'][s] = [round(float(v), 6) for v in d.flatten()[[0, 5, 17, 40 if s < 4 else 30]]]; out['up'][s] = take(size(d, 24, 36))
    for name, p in json.load(open(shots_)).items():
        y = torch.from_numpy(np.frombuffer(base64.b64decode(p['y']), np.uint8).reshape(1, 1, 144, 144) / 255.).float()
        with torch.no_grad(): out['psnr'][name] = [[round(psnr(spoil(y, s), y), 3), round(psnr(nets['photo', s](spoil(y, s)), y), 3)] for s in (2, 3, 4)]
    print(json.dumps(out))


if __name__ == '__main__':
    {'photos': photos, 'shots': shots, 'train': train, 'export': export, 'ref': ref}[sys.argv[1]](*sys.argv[2:])
