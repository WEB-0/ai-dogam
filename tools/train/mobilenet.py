"""MobileNet 편(src/sims/mobilenet)의 작은 숫자 읽기 모델 두 가지를 배우게 하고 견준다.

    OMP_NUM_THREADS=1 python tools/train/mobilenet.py /받아_둔_곳/mnist.npz <중간 결과 폴더> [--seeds 0 1 2 3 4]
    python tools/train/mobilenet.py /받아_둔_곳/mnist.npz <중간 결과 폴더> --export     # 다 배운 뒤 화면용 파일 만들기

두 모델은 층의 수, 층마다의 그림 수, 배우는 방법이 모두 같다. 3×3 합성곱을 한 번에 하느냐(full), 장마다 훑기와 장끼리 섞기로 쪼개느냐(split)만 다르다.
    3×3 합성곱 1 → 8장 (두 칸씩 건너뜀, 14×14) → 토막 셋: 8 → 16장, 16 → 16장(7×7), 16 → 32장 → 장마다 평균 → 숫자 10개의 점수
첫 층은 쪼개지 않는다. 2017년 MobileNet 도 첫 층은 보통 합성곱이다.

자료: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 읽는 법과 그림 비틀기는 digits.py 의 것을 그대로 쓴다.
만드는 것: src/sims/mobilenet/full.json split.json measured.ts, tests/fixtures/mobilenet.json
세 번째 모델 still 은 보통 합성곱을 가운데 놓인 원래 그림만으로 배운 것이다. CNN 편(src/sims/cnn)의 그래프에 평균만 쓴다.
"""
import argparse, json, pathlib, sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from digits import four_bits, move, read, warp
from export_weights import pack, unpacked

ROOT = pathlib.Path(__file__).resolve().parents[2]
WIDTH = (8, 16, 16, 32)
STRIDE = (1, 2, 1)
EPOCHS, BATCH, LR = 4, 128, 4e-3


# ---------- 모델 ----------
def unit(i, o, k, s=1, g=1):
    """합성곱 하나, 배치 정규화, ReLU"""
    return nn.Sequential(nn.Conv2d(i, o, k, s, k // 2, groups=g, bias=False), nn.BatchNorm2d(o), nn.ReLU())


class Reader(nn.Module):
    def __init__(s, split):
        super().__init__()
        s.split = split
        s.first = unit(1, WIDTH[0], 3, 2)
        s.body = nn.ModuleList()
        for i, o, st in zip(WIDTH, WIDTH[1:], STRIDE):
            s.body.append(nn.Sequential(unit(i, i, 3, st, i), unit(i, o, 1)) if split else unit(i, o, 3, st))
        s.fc = nn.Linear(WIDTH[-1], 10)

    def layers(s, x):
        out = [s.first(x)]
        for b in s.body: out.append(b(out[-1]))
        return out, s.fc(out[-1].mean((2, 3)))

    def forward(s, x): return s.layers(x)[1]


def folded(m):
    """배치 정규화를 앞의 합성곱에 접어 넣은 가중치. 화면에서는 합성곱과 ReLU 만 계산하면 된다"""
    out = {}
    def put(name, u):
        c, b = u[0], u[1]
        k = b.weight / torch.sqrt(b.running_var + b.eps)
        out[f'{name}.w'], out[f'{name}.b'] = (c.weight * k[:, None, None, None]).detach(), (b.bias - b.running_mean * k).detach()
    put('first', m.first)
    for i, b in enumerate(m.body, 1):
        if m.split: put(f'scan{i}', b[0]); put(f'mix{i}', b[1])
        else: put(f'conv{i}', b)
    out['fc.w'], out['fc.b'] = m.fc.weight.detach().T.contiguous(), m.fc.bias.detach()
    return out


def plain(p, x):
    """접어 넣은 가중치로만 계산한 점수 (화면과 같은 셈)"""
    p = {k: torch.as_tensor(np.array(v)) for k, v in p.items()}
    x = F.relu(F.conv2d(x, p['first.w'], p['first.b'], 2, 1))
    for i, st in enumerate(STRIDE, 1):
        if f'conv{i}.w' in p: x = F.relu(F.conv2d(x, p[f'conv{i}.w'], p[f'conv{i}.b'], st, 1))
        else:
            x = F.relu(F.conv2d(x, p[f'scan{i}.w'], p[f'scan{i}.b'], st, 1, groups=x.shape[1]))
            x = F.relu(F.conv2d(x, p[f'mix{i}.w'], p[f'mix{i}.b']))
    return x.mean((2, 3)) @ p['fc.w'] + p['fc.b']


# ---------- 재기 ----------
def clock(models, side=224, rounds=300):
    """파이토치가 side×side 그림 한 장을 읽는 시간(밀리초). 코어 하나로 번갈아 재고, 다른 일이 끼어들면 길어지기만 하므로 가장 짧은 값을 쓴다"""
    torch.set_num_threads(1); best, x = {k: 9e9 for k in models}, torch.rand(1, 1, side, side)
    for m in models.values():
        for u in [m.first] + [v for b in m.body for v in (b if m.split else [b])]:
            u[0], u[1] = nn.utils.fusion.fuse_conv_bn_eval(u[0], u[1]), nn.Identity()
    with torch.inference_mode():
        for _ in range(rounds):
            for k, m in models.items():
                t = time.perf_counter(); m(x); best[k] = min(best[k], time.perf_counter() - t)
    return {'side': side, **{k: round(v * 1e3, 2) for k, v in best.items()}}


@torch.no_grad()
def right(f, X, Y):
    return float(torch.cat([f(X[i:i + 1000].float() / 255).argmax(1) for i in range(0, len(X), 1000)]).eq(Y).float().mean())


def tensors(path, tmp):
    """그림은 0…255 정수로 둔다. 비튼 학습 그림 네 벌은 한 번만 만들어 폴더에 둔다"""
    x, y, xs, ys = read(path)
    f = tmp / 'views.npy'
    if not f.exists():
        g, X = torch.Generator().manual_seed(107), torch.tensor(x)[:, None]
        v = np.lib.format.open_memmap(tmp / 'views.part.npy', 'w+', np.uint8, (4, len(x), 28, 28))
        for k in range(4):
            for i in range(0, len(x), 1000): v[k, i:i + 1000] = (warp(X[i:i + 1000].float() / 255, g) * 255).round().byte().numpy()[:, 0]
            print(f'비튼 그림 {k + 1}벌', flush=True)
        v.flush(); del v; (tmp / 'views.part.npy').rename(f)
        w = torch.Generator().manual_seed(999); Xs = torch.tensor(xs)[:, None]
        np.save(tmp / 'warped.npy', np.concatenate([(warp(Xs[i:i + 1000].float() / 255, w, 1) * 255).round().byte().numpy()[:, 0] for i in range(0, 10000, 1000)]))
    return x, torch.tensor(y), torch.tensor(xs)[:, None], torch.tensor(ys), np.load(f, mmap_mode='r'), torch.tensor(np.load(tmp / 'warped.npy'))[:, None]


def learn(kind, seed, T, tmp):
    """kind: full 보통 합성곱, split 쪼갠 합성곱, still 보통 합성곱을 가운데 놓인 원래 그림으로만"""
    x, Y, Xs, Ys, views, Xw = T
    torch.manual_seed(seed)
    m, g = Reader(kind == 'split'), torch.Generator().manual_seed(1000 + seed)
    opt = torch.optim.AdamW(m.parameters(), lr=LR, weight_decay=1e-3)
    n, t0, c0 = len(Y) // BATCH, time.time(), time.process_time()
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, LR, total_steps=EPOCHS * n, pct_start=.2, final_div_factor=100)
    for ep in range(EPOCHS):
        p, L = torch.randperm(len(Y), generator=g), 0.
        for i in range(n):
            j = np.sort(p[i * BATCH:(i + 1) * BATCH].numpy())
            q = torch.tensor(x[j] if kind == 'still' else views[(ep + seed) % 4][j])[:, None].float() / 255
            loss = F.cross_entropy(m(q), Y[j])
            opt.zero_grad(); loss.backward(); opt.step(); sch.step(); L += float(loss.detach())
        print(f'  {kind} 씨앗 {seed}  {ep + 1}번째 바퀴  손실 {L / n:.4f}  {time.time() - t0:.0f}초 (계산 {time.process_time() - c0:.0f}초)', flush=True)
    m.eval()
    kept = unpacked(pack(folded(m)))                                    # 화면이 읽을, 줄여 저장한 가중치로 잰다
    f = lambda q: plain(kept, q)
    got = {'kind': kind, 'seed': seed, 'float': right(m, Xs, Ys), 'test': right(f, Xs, Ys), 'warped': right(f, Xw, Ys),
           'shift': [(right(f, move(Xs, d), Ys) + right(f, move(Xs, -d), Ys)) / 2 for d in range(9)]}
    torch.save(m.state_dict(), tmp / f'{kind}{seed}.pt')
    (tmp / f'{kind}{seed}.json').write_text(json.dumps(got))
    print(json.dumps(got), flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mnist'); ap.add_argument('tmp', type=pathlib.Path); ap.add_argument('--seeds', type=int, nargs='*', default=[0, 1, 2, 3, 4])
    ap.add_argument('--kinds', nargs='*', default=['full', 'split', 'still']); ap.add_argument('--export', action='store_true')
    o = ap.parse_args(); o.tmp.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(1)
    if not o.export:
        T = tensors(o.mnist, o.tmp)
        for seed in o.seeds:
            for kind in o.kinds:
                if not (o.tmp / f'{kind}{seed}.json').exists(): learn(kind, seed, T, o.tmp)
        sys.exit()

    # 씨앗마다의 결과를 모으고, 씨앗 가운데 정답률이 한가운데인 모델을 화면에 싣는다
    got = {k: [json.loads((o.tmp / f'{k}{s}.json').read_text()) for s in o.seeds] for k in ('full', 'split', 'still')}
    home, ref, nums, shown = ROOT / 'src/sims/mobilenet', {}, {}, {}
    home.mkdir(parents=True, exist_ok=True)
    x, y, xs, ys = read(o.mnist)
    small = [four_bits(xs[i]) for i in range(6)]
    q = torch.tensor(np.stack(small))[:, None].float() / 15
    for kind in ('full', 'split'):
        best = sorted(got[kind], key=lambda g: g['test'])[len(o.seeds) // 2]
        m = Reader(kind == 'split'); m.load_state_dict(torch.load(o.tmp / f"{kind}{best['seed']}.pt")); m.eval(); shown[kind] = m
        d = pack(folded(m)); (home / f'{kind}.json').write_text(json.dumps(d, separators=(',', ':')))
        ref[kind] = [[round(v, 5) for v in row] for row in plain(unpacked(d), q).tolist()]
        a = [g['test'] for g in got[kind]]
        nums[kind] = {'seed': best['seed'], 'shown': round(best['test'], 4), 'mean': round(sum(a) / len(a), 4), 'low': round(min(a), 4), 'high': round(max(a), 4), 'warped': round(sum(g['warped'] for g in got[kind]) / len(a), 4)}
        print(kind, nums[kind], (home / f'{kind}.json').stat().st_size, '바이트')
    still = [round(sum(g['shift'][i] for g in got['still']) / len(o.seeds), 4) for i in range(9)]
    line = lambda d: '{ ' + ', '.join(f'{k}: {v}' for k, v in d.items()) + ' }'
    (home / 'measured.ts').write_text(f'''/*
  tools/train/mobilenet.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 10,000장에서 맞힌 비율(0…1). 씨앗 {len(o.seeds)}개로 따로 배웠다.
*/
/** seed 화면에 실은 모델의 씨앗, shown 그 모델의 정답률, mean·low·high 씨앗 {len(o.seeds)}개의 평균·최저·최고, warped 굵기·회전·크기·자리를 크게 바꾼 그림에서의 평균 */
export const accuracy = {{
	full: {line(nums['full'])},
	split: {line(nums['split'])}
}} as const;
/** 보통 합성곱 모델을 가운데 놓인 원래 그림만으로 배우게 하고, 시험 그림을 0…8칸 옆으로 옮겼을 때의 정답률 평균. CNN 편의 그래프에 쓴다 */
export const still_shift = {json.dumps(still)} as const;
/** 화면에 실은 두 모델에 가로세로 side 칸짜리 그림을 넣고 PyTorch {torch.__version__.split('+')[0]} 로 한 장을 읽는 시간을 잰 것(밀리초, 인텔 서버의 코어 하나) */
export const clock = {line(clock(shown))} as const;
''')
    (ROOT / 'tests/fixtures/mobilenet.json').write_text(json.dumps({'note': 'MNIST 시험 그림 앞의 여섯 장을 4비트로 줄여 넣었을 때 PyTorch 가 낸 점수', 'labels': ys[:6].tolist(), 'images': [a.ravel().tolist() for a in small], **ref}, ensure_ascii=False, separators=(',', ':')))
    print('still', still)
