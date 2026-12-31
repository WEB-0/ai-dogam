"""U-Net 의 건너가는 길을 하나만 이은 모델 둘을 배운다. U-Net 편(src/sims/unet)이 쓴다.

내려가는 길(등뼈)은 브라우저에 싣는 8비트 가중치 그대로 얼려 두고, 올라오는 길만 그림 6천 장으로 처음부터 배운다.
    top    위쪽 길(48×48)만 이음        mid    아래쪽 길(24×24)만 이음
둘 다 이은 모델(u0…u3)과 둘 다 끊은 모델(n1…n3)은 scene_train.py 가 이미 배워 두었다. 견주는 것이 공평한지 보려고 같은 방법으로 함께 배워 본다.
    both, none   이미 있는 두 모델과 짜임이 같다. 성적도 같아야 한다
    wide         길을 모두 끊고, 그 대신 가중치를 둘 다 이은 모델보다 많게 늘렸다

    python tools/train/scene_unet.py <자료 폴더> <저장.pt> [--steps 3000] [--minutes 9.5]     100걸음마다 <저장.pt>.part 에 남긴다. 같은 명령을 다시 부르면 이어서 배운다
    python tools/train/scene_unet.py <자료 폴더> <저장.pt> --export                            src/sims/unet/paths.json 으로 내보내고, 시험 그림 600장으로 재어 tests/unet.ref.json 에 담는다
    python tools/train/scene_unet.py <자료 폴더> <저장.pt> --whole 1500                        셋(none, wide, both)을 내려가는 길까지 풀어 놓고 더 배워, 성적을 tests/unet.ref.json 의 whole 에 적는다

화면에 싣는 숫자(src/sims/unet/rates.ts)는 브라우저와 같은 코드로 unet_rates.mts 가 잰다. 여기서는 신경망은 PyTorch 로, 테두리까지의 거리는 SciPy 로, 채점은 scikit-learn 으로 따로 계산한다.
"""
import argparse, json, math, os, pathlib, sys, time
os.environ.setdefault('KMP_BLOCKTIME', '0')
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from export_weights import save, unpacked
from scene_export import join
from scene_net import NC, Flat, up2
from scene_train import loss_unet

ROOT = HERE.parent.parent
fixed = Flat(join(unpacked({k: v for n in ('backbone', 'unet') for k, v in json.loads((ROOT / f'src/worlds/scene/weights/{n}.json').read_text()).items()})))
# 이름: (24×24 의 길, 48×48 의 길, 두 합성곱의 너비)
PLAN = {'top': (False, True, (24, 16)), 'mid': (True, False, (24, 16)), 'both': (True, True, (24, 16)), 'none': (False, False, (24, 16)), 'wide': (False, False, (36, 24))}


class Up(nn.Module):
    """올라오는 길. 48×48 칸마다 종류 8개의 점수를 낸다"""

    def __init__(self, mid, top, width):
        super().__init__()
        a, b = width
        block = lambda i, o, k: nn.Sequential(nn.Conv2d(i, o, k, 1, k // 2, bias=False), nn.BatchNorm2d(o), nn.ReLU(True))
        self.mid, self.top = mid, top
        self.layer = nn.ModuleDict({**({'0': block(64, 32, 1)} if mid else {}), '1': block(80 if mid else 64, a, 3), '2': block(a + 16 if top else a, b, 3), '3': nn.Sequential(nn.Conv2d(b, 2 + NC, 1))})
        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight, nonlinearity='relu') if m.bias is None else (nn.init.normal_(m.weight, 0, .01), nn.init.zeros_(m.bias))

    def forward(self, f):
        with torch.autocast('cpu', dtype=torch.bfloat16, enabled=self.training):
            x = up2(self.layer['0'](f[2]) if self.mid else f[2])
            x = up2(self.layer['1'](torch.cat([x, f[1]], 1) if self.mid else x))
            return self.layer['3'](self.layer['2'](torch.cat([x, f[0]], 1) if self.top else x)).float()

    def flat(self):
        """배치 정규화를 합치고, 나가는 채널마다의 크기를 떼어 낸다 (scene_export.py 의 split 과 같은 꼴)"""
        out = {}
        for k, m in self.layer.items():
            w, b = m[0].weight.detach().clone(), m[0].bias.detach().clone() if m[0].bias is not None else torch.zeros(m[0].out_channels)
            if len(m) > 1:
                n, g = m[1], m[1].weight.detach() / torch.sqrt(m[1].running_var + m[1].eps)
                w, b = w * g[:, None, None, None], n.bias.detach() - n.running_mean * g
            s = w.abs().amax((1, 2, 3)).clamp(min=1e-8)
            out[k + '.w'], out[k + '.s'], out[k + '.b'] = w / s[:, None, None, None], s, b
        return out


def run(w, f, mid, top):
    """합친 가중치로 계산한다. 브라우저와 같은 차례"""
    c = lambda k, x: F.conv2d(x, torch.as_tensor(w[k + '.w']) * torch.as_tensor(w[k + '.s'])[:, None, None, None], torch.as_tensor(w[k + '.b']), 1, w[k + '.w'].shape[-1] // 2)
    x = up2(F.relu(c('0', f[2])) if mid else f[2])
    x = up2(F.relu(c('1', torch.cat([x, f[1]], 1) if mid else x)))
    return c('3', F.relu(c('2', torch.cat([x, f[0]], 1) if top else x)))


def load(folder, split):
    return {k: np.load(f'{folder}/{split}_{k}.npy', mmap_mode='r') for k in ('img', 'soft') if split != 'test'} or {k: np.load(f'{folder}/test_{k}.npy', mmap_mode='r') for k in ('img', 'seg', 'inst')}


def batch(d, ix, rs):
    """그림 묶음. 절반을 좌우로 뒤집고 밝기와 색을 조금 흔든다 (scene_train.py 와 같은 만큼)"""
    take = lambda k: torch.from_numpy(np.ascontiguousarray(d[k][ix]))
    x, soft, n = take('img').permute(0, 3, 1, 2).float() / 255, take('soft').float() / 4, len(ix)
    h = torch.from_numpy(rs.rand(n) < .5)
    x[h], soft[h] = x[h].flip(-1), soft[h].flip(-1)
    t = lambda lo, hi, *s: torch.from_numpy(rs.uniform(lo, hi, (n, *s)).astype(np.float32))
    return ((x - .75) * (t(.88, 1.12, 1, 1, 1) * t(.95, 1.05, 3, 1, 1)) + .75 + t(-.06, .06, 1, 1, 1) + t(-.03, .03, 3, 1, 1)).clamp_(0, 1), soft


@torch.no_grad()
def grade(nets, d, n, spine={}):
    """96×96 화소로 늘린 답을 정답과 견준다: 종류마다의 IoU, 맞힌 점의 비율, 테두리에서 1…6화소 떨어진 점마다 틀린 비율, 절반 넘게 제 종류로 칠한 물체의 비율.
    spine 에 있는 모델은 저마다의 등뼈를, 나머지는 얼려 둔 등뼈를 쓴다"""
    from scipy.ndimage import distance_transform_cdt
    from sklearn.metrics import confusion_matrix
    table, off, total, first, known = {k: np.zeros((2 + NC, 2 + NC), int) for k in nets}, {k: np.zeros(6) for k in nets}, np.zeros(6), {k: [] for k in nets}, {k: [] for k in nets}
    for a in range(0, n, 25):
        x = torch.from_numpy(np.array(d['img'][a:a + 25])).permute(0, 3, 1, 2).float() / 255
        f = fixed.backbone(x)
        t = np.array(d['seg'][a:a + 25])
        far = np.stack([np.max([distance_transform_cdt(q == c, metric='chessboard') if (q == c).any() and (q != c).any() else np.zeros_like(q, int) for c in range(2 + NC)], 0) for q in t])
        total += [(far == e + 1).sum() for e in range(6)]
        for k, net in nets.items():
            p = F.interpolate(torch.softmax(net(spine[k].backbone(x) if k in spine else f), 1), size=(96, 96), mode='bilinear', align_corners=False)
            q = p.argmax(1).numpy()
            table[k] += confusion_matrix(t.ravel(), q.ravel(), labels=range(2 + NC))
            off[k] += [((q != t) & (far == e + 1)).sum() for e in range(6)]
            for one, right in zip(np.array(d['inst'][a:a + 25]), q == t):  # 20점 넘게 보이는 물체마다 절반 넘게 맞았는가
                known[k] += [bool(right[one == j].mean() > .5) for j in np.unique(one) if j and (one == j).sum() >= 20]
            if a == 0:  # 첫 세 그림에서 아홉 점의 확률
                first[k] = [[[round(float(v), 4) for v in p[i, :, y, x]] for y in (20, 50, 80) for x in (20, 50, 80)] for i in range(3)]
    out = {}
    for k, m in table.items():
        hit = np.diag(m); by = hit / (m.sum(0) + m.sum(1) - hit)
        out[k] = {'miou': round(float(by.mean()), 4), 'iou': [round(float(v), 4) for v in by], 'accuracy': round(float(hit.sum() / m.sum()), 5), 'edge': [round(float(v), 4) for v in off[k] / total], 'known': round(float(np.mean(known[k])), 4), 'things': len(known[k]), 'first': first[k]}
    return out


def whole(net, folder, steps, half, names=('none', 'wide', 'both')):
    """내려가는 길까지 함께 다시 배우면 얼마나 달라지는가. 다 배운 모델마다 등뼈를 한 벌씩 따로 주고, 모두 풀어 놓은 채 같은 그림으로 똑같이 더 배운다"""
    spine = {k: Flat({n: v.clone() for n, v in fixed.w.items() if n[0] == 'c'}) for k in names}
    part = {k: [*net[k].parameters(), *(v.requires_grad_() for v in spine[k].w.values())] for k in names}
    opt, at = torch.optim.AdamW([p for k in names for p in part[k]], 2e-3, betas=(.9, .99), weight_decay=.02), 0
    if os.path.exists(half):
        z = torch.load(half, weights_only=False)
        net.load_state_dict(z['net']); opt.load_state_dict(z['opt']); at = z['step']
        for k in names:
            for n, v in spine[k].w.items():
                v.data.copy_(z['spine'][k][n])
        print(f'{at}걸음부터 이어서', flush=True)
    d, rs, t0 = load(folder, 'train'), np.random.RandomState(77 + at), time.time()
    net.train()
    for step in range(at, steps):
        for g in opt.param_groups:
            g['lr'] = 2e-3 * min(1, (step + 1) / 80) * (.5 * (1 + math.cos(math.pi * step / steps)) * .98 + .02)
        x, soft = batch(d, np.sort(rs.choice(len(d['img']), 24, replace=False)), rs)
        opt.zero_grad(set_to_none=True); log = []
        for k in names:
            with torch.autocast('cpu', dtype=torch.bfloat16):
                f = [v.float() for v in spine[k].backbone(x)]
            L = loss_unet(net[k](f), soft); L.backward(); log.append(f'{k} {L.item():.4f}')
            nn.utils.clip_grad_norm_(part[k], 5.)
        opt.step()
        if (step + 1) % 50 == 0:
            torch.save({'net': net.state_dict(), 'opt': opt.state_dict(), 'spine': {k: {n: v.data for n, v in s.w.items()} for k, s in spine.items()}, 'step': step + 1}, half)
            print(step + 1, f'{time.time() - t0:.0f}초', *log, flush=True)
    net.eval()
    return grade({k: net[k] for k in names}, load(folder, 'test'), 600, spine)


if __name__ == '__main__':
    A = argparse.ArgumentParser()
    A.add_argument('data'); A.add_argument('out'); A.add_argument('--steps', type=int, default=3000); A.add_argument('--minutes', type=float, default=9.5)
    A.add_argument('--batch', type=int, default=24); A.add_argument('--only', default='top,mid,both,none,wide'); A.add_argument('--export', action='store_true'); A.add_argument('--whole', type=int, default=0)
    a = A.parse_args()
    torch.set_num_threads(1); torch.manual_seed(1)
    names, half = a.only.split(','), a.out + '.part'
    net = nn.ModuleDict({k: Up(*PLAN[k]) for k in names})
    book = ROOT / 'tests/unet.ref.json'
    if a.whole:
        net.load_state_dict(torch.load(a.out)['net'])
        rows = {k: {q: w for q, w in v.items() if q != 'first'} for k, v in whole(net, a.data, a.whole, a.out + '.whole').items()}
        book.write_text(json.dumps({**json.loads(book.read_text()), 'whole': {'steps': a.whole, **rows}}, ensure_ascii=False))
        print(json.dumps(rows), flush=True); sys.exit()
    if a.export:
        net.load_state_dict(torch.load(a.out)['net']); net.eval()
        flat = {k: net[k].flat() for k in names}
        small = {k: unpacked(__import__('export_weights').pack(flat[k])) for k in names}
        save({f'{k}{n}': v for k in ('top', 'mid') for n, v in flat[k].items()}, ROOT / 'src/sims/unet/paths.json')
        test = load(a.data, 'test')
        size = {k: sum(int(np.prod(v.shape)) for n, v in flat[k].items() if not n.endswith('.s')) for k in names}
        blank = lambda f: [torch.zeros_like(f[0]), torch.zeros_like(f[1]), f[2]]  # 다 배운 모델에서 건너오는 값만 0 으로
        looks = {**{k: (lambda f, k=k: run(small[k], f, *PLAN[k][:2])) for k in ('top', 'mid', 'wide')}, 'both': fixed.unet, 'none': fixed.noskip, 'raw': lambda f: fixed.unet(blank(f)), 'both2': lambda f: run(small['both'], f, True, True), 'none2': lambda f: run(small['none'], f, False, False)}
        rows = grade(looks, test, 600)
        for k, v in rows.items():
            if k in size and k not in ('both', 'none'): v['weights'] = size[k]
            print(k, json.dumps({q: w for q, w in v.items() if q != 'first'}), flush=True)
        book.write_text(json.dumps({**({'whole': json.loads(book.read_text()).get('whole')} if book.exists() else {}), 'pictures': 600, 'note': 'tools/train/scene_unet.py --export 가 PyTorch, SciPy, scikit-learn 으로 잰 값. both2 와 none2 는 이미 있던 두 모델과 같은 짜임을 같은 방법으로 다시 배운 것', 'models': rows}, ensure_ascii=False))
        sys.exit()
    opt, step, ema, log = torch.optim.AdamW(net.parameters(), 3e-3, betas=(.9, .99), weight_decay=.02), 0, None, {}
    if os.path.exists(half):
        z = torch.load(half, weights_only=False)
        net.load_state_dict(z['net']); opt.load_state_dict(z['opt']); ema, step, log = z['ema'], z['step'], z['log']
        print(f'{step}걸음부터 이어서', flush=True)
    d, rs, t0 = load(a.data, 'train'), np.random.RandomState(11 + step), time.time()
    net.train()
    while step < a.steps and time.time() - t0 < a.minutes * 60:
        for g in opt.param_groups:
            g['lr'] = 3e-3 * min(1, (step + 1) / 80) * (.5 * (1 + math.cos(math.pi * step / a.steps)) * .98 + .02)
        x, soft = batch(d, np.sort(rs.choice(len(d['img']), a.batch, replace=False)), rs)
        with torch.no_grad(), torch.autocast('cpu', dtype=torch.bfloat16):
            f = [v.float() for v in fixed.backbone(x)]
        opt.zero_grad(set_to_none=True)
        for k in names:
            L = loss_unet(net[k](f), soft); L.backward(); log[k] = .97 * log[k] + .03 * L.item() if k in log else L.item()
            nn.utils.clip_grad_norm_(net[k].parameters(), 5.)
        opt.step(); step += 1
        if step % 10 == 0:
            s = net.state_dict()
            ema = {k: v.clone() if ema is None or not v.dtype.is_floating_point else .93 * ema[k] + .07 * v for k, v in s.items()}
        if step % 100 == 0 or step == a.steps:
            torch.save({'net': net.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step, 'log': log}, half)
            print(step, f'{time.time() - t0:.0f}초', ' '.join(f'{k} {v:.4f}' for k, v in log.items()), flush=True)
    if step >= a.steps:
        torch.save({'net': ema}, a.out); print('끝', flush=True)
