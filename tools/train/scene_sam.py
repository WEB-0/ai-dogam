"""SAM 편(src/sims/sam)의 작은 모델을 배운다. 점이나 상자를 받아 그 자리를 품은 영역 세 장(조각, 물체, 묶음)과 저마다의 점수를 낸다.

짜임은 SAM 을 본떠 둘로 나누었다. 브라우저의 계산은 src/sims/sam/algo.ts 에 있고 차례가 똑같아야 한다.
    read   그림 읽기. 그림마다 한 번. 점마다 숫자 16개(z)를 적는다. 등뼈(c1…c6)는 scene_train.py 가 배워 둔 가중치에서 시작해 함께 고쳐 배운다
           z 의 앞 12개는 그 점이 든 조각·물체·묶음의 한가운데와 크기를 말하도록, 뒤 4개는 마음대로 쓰도록 가르친다
    ask    답하기. 찍을 때마다 한 번. 찍은 점의 숫자를 보고 기준 c 와 무게 s 를 만들어, 점마다 b - Σ s (z - c)² 를 확률로 바꾼다.
           펼치면 e = [z, z²] 와 w = [2sc, -s] 를 곱해 더하는 것과 같다 (SAM 의 마지막 층도 찍은 점에서 만든 w 를 점마다의 특징에 곱해 더한다)
네 번째 출력(single)은 세 정답 가운데 하나를 그때그때 아무거나 골라 가르친다. 답을 한 장만 낼 수 있는 모델이 어떻게 되는지 보이려는 것이다.

    node --experimental-transform-types tools/train/scene_sam_data.mts <자료 폴더>                 그림 만들기
    python tools/train/scene_sam.py <자료 폴더> <저장.pt> [--steps 2000] [--minutes 9.5]          100걸음마다 <저장.pt>.part 에 남긴다. 다시 부르면 이어서 배운다
    python tools/train/scene_sam.py <자료 폴더> <저장.pt> --grade [--n 200]                       시험 그림으로 재기
    python tools/train/scene_sam.py <자료 폴더> <저장.pt> --export                                src/sims/sam/net.json 과 tests/sam.ref.json
"""
import argparse, base64, json, math, os, pathlib, sys, time
os.environ.setdefault('KMP_BLOCKTIME', '0')
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from export_weights import save, unpacked

ROOT, S, Z, H, U = HERE.parent.parent, 96, 16, 24, 12
up2 = lambda x: F.interpolate(x, scale_factor=2, mode='nearest')
# 등뼈: 이름: (들어오는 채널, 나가는 채널, 보폭, 벌림)
BONE = {'c1': (3, 16, 2, 1), 'c2': (16, 24, 2, 1), 'c3': (24, 48, 1, 1), 'c4': (48, 64, 2, 1), 'c5': (64, 64, 1, 1), 'c6': (64, 64, 1, 2)}
# 그 밖의 합성곱: 이름: (들어오는, 나가는, 커널, 벌림). v 는 들어온 값에 더한다
SPEC = {'a0': (3, 12, 3, 1), 'u1': (64, 32, 1, 1), 'u2': (80, 32, 3, 1), 'v2': (32, 32, 3, 2), 'u3': (48, 24, 3, 1), 'v4': (24, 24, 3, 1), 'u4': (36, H, 3, 1), 'z': (H, Z, 1, 1)}
FULL = {'t1': (3 * Z + H + 2 * Z + 7, 96), 't2': (96, 64), 't3': (64, 3 * (2 * Z + 1) + 4 + 16), 'q1': (H + 16 + 3 + 4, 24), 'q2': (24, 1)}


class Ask:
    """물음 묶음. 점은 (자리 [M, 2], 격자의 줄과 칸 [M, 2], 몇 번째 물음 [M]). 물음은 그림마다 똑같이 Q 개씩이고 차례대로 있다. box [N, 4], has [N]"""

    def __init__(self, add, cut, box, has, B):
        self.add, self.cut, self.box, self.has, self.B, self.N, self.Q = add, cut, box, has, B, len(box), len(box) // B


def mean_of(v, of, N):
    n = torch.zeros(N, 1).index_add(0, of, torch.ones(len(of), 1))
    return torch.zeros(N, v.shape[1]).index_add(0, of, v) / n.clamp(min=1)


class Parts:
    """계산 차례. self.C(이름, x) 는 합성곱, self.T(이름, x) 는 완전 연결층"""

    def read(self, img, part=None):
        """part=(a, b) 는 배울 때만 쓴다. 96×96 가운데 a번째 줄, b번째 칸부터 하나씩 건너뛴 48×48 점만 계산해 빨리 배운다"""
        x = (img - .75) * 5
        a = self.C('c1', x)
        b = self.C('c3', self.C('c2', a))
        c = self.C('c6', self.C('c5', self.C('c4', b)))
        e = self.C('u2', torch.cat([up2(self.C('u1', c)), b], 1))
        e = e + self.C('v2', e)
        e = self.C('u3', torch.cat([up2(e), a], 1))
        e = e + self.C('v4', e)
        h = self.C('u4', torch.cat([up2(e), self.C('a0', x)], 1), part)
        z = self.C('z', h).float()
        o, k = part or (0, 0), 2 if part else 1
        cx, cy = (torch.arange(z.shape[-1], dtype=torch.float32) * k + o[1] + .5) / U, (torch.arange(z.shape[-1], dtype=torch.float32) * k + o[0] + .5) / U
        where = torch.stack([cx[None].expand(len(cy), -1), cy[:, None].expand(-1, len(cx))] * 3 + [torch.zeros(len(cy), len(cx))] * (Z - 6))
        return {'z': z + where, 'h': h.float(), 'grid': (*o, k)}

    def ask(self, f, q):
        N, B, Q, (ap, ai, ao), (cp, ci, co), R = q.N, q.B, q.Q, q.add, q.cut, f['z'].shape[-1]
        zq, hq = f['z'].permute(0, 2, 3, 1), f['h'].permute(0, 2, 3, 1)
        at = lambda m, i, o: m[torch.div(o, Q, rounding_mode='floor'), i[:, 0], i[:, 1]]
        many = lambda o: torch.zeros(N).index_add(0, o, torch.ones(len(o)))[:, None]
        # 찍은 점의 숫자. 여러 점이면 평균과 퍼진 정도
        za, zc, na, nc, has = at(zq, ai, ao), at(zq, ci, co), many(ao), many(co), q.has[:, None]
        ma, mid, size = mean_of(za, ao, N), (q.box[:, :2] + q.box[:, 2:]) / 2 / U, (q.box[:, 2:] - q.box[:, :2]) / U
        g, (oa, ob, k) = (torch.arange(5, dtype=torch.float32) + .5) / 5, f['grid']
        col, row = ((q.box[:, :1] + (q.box[:, 2:3] - q.box[:, :1]) * g[None] - ob) / k).floor().clamp(0, R - 1).long(), ((q.box[:, 1:2] + (q.box[:, 3:4] - q.box[:, 1:2]) * g[None] - oa) / k).floor().clamp(0, R - 1).long()
        zb = zq[torch.arange(N).div(Q, rounding_mode='floor')[:, None, None], row[:, :, None], col[:, None, :]].mean((1, 2))
        base = torch.where(na > 0, ma, torch.cat([mid, mid, mid, size, size, size, zb[:, 12:]], 1))
        spot = torch.where(na > 0, mean_of(ap, ao, N) / U, mid)
        far = torch.cat([spot, spot, spot, torch.zeros(N, Z - 6)], 1)
        dev, gap = mean_of((za - ma[ao]) ** 2, ao, N), (mean_of(zc, co, N) - base) * (nc > 0)
        t = torch.cat([base - far, mean_of(at(hq, ai, ao), ao, N), dev, gap.clamp(-4, 4), gap.clamp(-4, 4) ** 2 / 4, (zb - base).clamp(-4, 4) * has, torch.cat([na / 4, nc / 4, has, (mid - spot) * has, size * has], 1)], 1)
        t = self.T('t3', self.T('t2', self.T('t1', t))).float()
        v = t[:, :3 * (2 * Z + 1)].view(N, 3, 2 * Z + 1)
        c, s, b = base[:, None] + v[..., :Z], F.softplus(v[..., Z:2 * Z]) * 3, v[..., 2 * Z]
        # 점마다의 특징 e = [z, z²] 와 w 를 곱해 더한다
        e = torch.cat([f['z'], f['z'] ** 2], 1).flatten(2)  # [B, 32, P]
        w, b = torch.cat([2 * s * c, -s], 2), b - (s * c * c).sum(2)
        y = torch.bmm(w.view(B, Q * 3, 2 * Z), e) + b.view(B, Q * 3, 1)
        y = y.view(N, 3, -1)
        one, note = t[:, 3 * (2 * Z + 1):3 * (2 * Z + 1) + 4], t[:, -16:]
        y = torch.cat([y, (torch.sigmoid(y) * one[:, :3, None]).sum(1, keepdim=True) + one[:, 3:, None]], 1)  # [N, 4, P]
        # 스스로 매기는 점수
        p, a4 = torch.sigmoid(y.detach()), k * k
        on = (p > .5).float(); n = on.sum(2); nn1 = n.clamp(min=1)
        pool = torch.bmm(on.view(B, Q * 4, -1), f['h'].detach().flatten(2).transpose(1, 2)).view(N, 4, H) / nn1[..., None]
        stat = torch.cat([pool, note[:, None].expand(N, 4, 16), torch.stack([(n * a4 / (S * S)).sqrt(), (p * on).sum(2) / nn1, (((p - .5).abs() < .25).float().sum(2) * a4 / (n * a4 + 20)).clamp(max=2)], 2), torch.eye(4)[None].expand(N, 4, 4)], 2)
        return y.view(N, 4, R, R), torch.sigmoid(self.T('q2', self.T('q1', stat.reshape(N * 4, -1))).float()).view(N, 4), (w, b)


class Net(nn.Module, Parts):
    def __init__(self):
        super().__init__()
        old = unpacked(json.loads((ROOT / 'src/worlds/scene/weights/backbone.json').read_text()))
        self.bone, self.conv, self.bn, self.fc = nn.ModuleDict(), nn.ModuleDict(), nn.ModuleDict(), nn.ModuleDict()
        for k, (i, o, s, d) in BONE.items():
            m = nn.Conv2d(i, o, 3, s, d, d)
            m.weight.data, m.bias.data = torch.from_numpy(old[k + '.w'] * old[k + '.s'][:, None, None, None]), torch.from_numpy(old[k + '.b'].copy())
            self.bone[k] = m
        for k, (i, o, q, d) in SPEC.items():
            self.conv[k] = nn.Conv2d(i, o, q, 1, d * (q // 2), d, bias=k == 'z')
            nn.init.kaiming_normal_(self.conv[k].weight, nonlinearity='relu')
            if k != 'z':
                self.bn[k] = nn.BatchNorm2d(o)
                if k[0] == 'v':
                    nn.init.zeros_(self.bn[k].weight)
        for k, (i, o) in FULL.items():
            self.fc[k] = nn.Linear(i, o, bias=k != 't1')
        self.bn['t1'] = nn.BatchNorm1d(96)
        with torch.no_grad():
            self.conv['z'].weight.mul_(.2); self.conv['z'].bias.zero_(); self.conv['z'].bias[6:12] = 1.5
            self.fc['t3'].weight.mul_(.1); b = self.fc['t3'].bias; b.zero_()
            for k in range(3):  # 처음에는 k번째 답이 k번째 한가운데와 크기만 견준다
                v = b[k * (2 * Z + 1):]; v[Z:2 * Z] = -3; v[Z + 2 * k:Z + 2 * k + 2] = 2; v[Z + 6 + 2 * k:Z + 8 + 2 * k] = 0; v[2 * Z] = 3
            b[3 * (2 * Z + 1):3 * (2 * Z + 1) + 4] = torch.tensor([1.5, 1.5, 1.5, -2.2])

    def C(self, k, x, part=None):
        if k in BONE:
            return F.relu(self.bone[k](x))
        if part:  # 하나씩 건너뛴 자리만
            y = F.conv2d(F.pad(x, (1, 1, 1, 1))[..., part[0]:, part[1]:], self.conv[k].weight, None, 2)
        else:
            y = self.conv[k](x)
        return F.relu(self.bn[k](y.float())) if k in self.bn else y

    def T(self, k, x):
        y = self.fc[k](x)
        if k == 't1':
            y = self.bn[k](y.float())
        return F.relu(y) if k in ('t1', 't2', 'q1') else y

    def flat(self):
        """배치 정규화를 가중치에 합치고, 나가는 채널마다의 크기를 떼어 낸다"""
        out = {}
        def put(k, w, b, n=None):
            if n is not None:
                g = n.weight.detach() / torch.sqrt(n.running_var + n.eps); w, b = w * g.view(-1, *[1] * (w.dim() - 1)), n.bias.detach() - n.running_mean * g
            s = w.abs().flatten(1).amax(1).clamp(min=1e-8)
            out[k + '.w'], out[k + '.s'], out[k + '.b'] = (w / s.view(-1, *[1] * (w.dim() - 1))).clone(), s.clone(), b.clone()
        for d in (self.bone, self.conv, self.fc):
            for k, m in d.items():
                put(k, m.weight.detach(), m.bias.detach() if m.bias is not None else None, self.bn[k] if k in self.bn else None)
        return out


class Flat(Parts):
    """합친 가중치로 계산한다. 브라우저와 같은 차례이고, 8비트로 줄인 뒤의 성적도 이것으로 잰다"""

    def __init__(self, state):
        t = {k: torch.as_tensor(np.asarray(v)).float() for k, v in state.items()}
        self.w = {k[:-2]: (t[k] * t[k[:-2] + '.s'].view(-1, *[1] * (t[k].dim() - 1)), t[k[:-2] + '.b']) for k in t if k.endswith('.w')}

    def C(self, k, x, part=None):
        w, b = self.w[k]
        s, d = BONE[k][2:] if k in BONE else (1, SPEC[k][3])
        y = F.conv2d(x, w, b, s, d * (w.shape[-1] // 2), d)
        return y if k == 'z' else F.relu(y)

    def T(self, k, x):
        y = F.linear(x, *self.w[k])
        return F.relu(y) if k in ('t1', 't2', 'q1') else y


# ---------- 물음 만들기 ----------
def tight(m):
    y, x = np.flatnonzero(m.any(1)), np.flatnonzero(m.any(0))
    return np.array([x[0], y[0], x[-1] + 1, y[-1] + 1], np.float32)


def box_iou(a, b):
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    i = max(w, 0) * max(h, 0)
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i)


def spot(m, rs):
    """영역 안의 한 점(줄, 칸). 둘 가운데 하나는 테두리에서 한 칸 이상 안쪽을 찍는다"""
    if rs.rand() < .5:
        t = np.zeros_like(m); t[1:-1, 1:-1] = m[1:-1, 1:-1] & m[:-2, 1:-1] & m[2:, 1:-1] & m[1:-1, :-2] & m[1:-1, 2:]
        if t.any():
            m = t
    k = np.flatnonzero(m); return divmod(int(k[rs.randint(len(k))]), m.shape[1])


def make(part, inst, group, rs, Q):
    """그림 한 장(48×48 로 건너뛴 것)에 물음 Q 개. 정답은 [Q, 3, 48, 48]: 조각, 물체, 묶음. 찍은 점들과 어긋나는 정답은 가장 가까운 맞는 것으로 바꾼다"""
    G = part.shape[0]
    ids, n = np.unique(inst, return_counts=True); objs = [o for o, c in zip(ids, n) if o and c >= 4]
    if objs:  # 함께 묶이는 물체(가방을 멘 사람)는 드물어 더 자주 묻는다
        of = [group[inst == o][0] for o in objs]; heavy = np.array([2.5 if of.count(g) > 1 else 1. for g in of]); heavy /= heavy.sum()
    add, ao, cut, co, box, has, out = [], [], [], [], np.tile(np.float32([0, 0, G, G]), (Q, 1)), np.zeros(Q, np.float32), np.zeros((Q, 3, G, G), np.uint8)
    for j in range(Q):
        if not objs or rs.rand() < .1:
            m = (inst == 0) & (part == rs.randint(1, 3))
            if m.sum() < 40:
                m = inst == 0
            ms = [m, m, m]
        else:
            o = objs[rs.choice(len(objs), p=heavy)]; body = inst == o
            ids, n = np.unique(part[body], return_counts=True)
            pick = np.where(n >= 3, np.sqrt(n), 0); pick = pick if pick.sum() else n.astype(float)
            ms = [body & (part == ids[rs.choice(len(ids), p=pick / pick.sum())]), body, group == group[body][0]]
        kind, t = rs.rand(), rs.randint(3)
        want, ap, cp = ms[t], [], []
        if kind < .85:
            ap.append(spot(ms[0], rs))
        if kind >= .8:  # 상자. 조금 어긋나게 그린다
            b = tight(want); w, h = b[2] - b[0], b[3] - b[1]
            box[j] = np.clip(b + rs.normal(0, .05, 4) * np.array([w, h, w, h]) + rs.uniform(-.4, .4, 4), 0, G); box[j, 2:] = np.maximum(box[j, 2:], box[j, :2] + 1); has[j] = 1
        if .5 < kind < .8:  # 점을 더 찍거나 빼기
            for _ in range(rs.randint(0, 3)):
                ap.append(spot(want, rs))
            for _ in range(rs.randint(0 if len(ap) > 1 else 1, 3)):
                more = ms[2] & ~want
                if not more.any() or rs.rand() < .4:
                    b = tight(ms[2]).astype(int); more = np.zeros_like(want); more[max(0, b[1] - 4):b[3] + 4, max(0, b[0] - 4):b[2] + 4] = True; more &= ~ms[2]
                if more.any():
                    cp.append(spot(more, rs))
        fit = [all(m[p] for p in ap) and not any(m[p] for p in cp) and (not has[j] or m is want or box_iou(tight(m), box[j]) > .75) for m in ms]
        fit[t] = True
        for k in range(3):
            out[j, k] = ms[min((abs(q - k), abs(q - t), q) for q in range(3) if fit[q])[2]]
        add += ap; ao += [j] * len(ap); cut += cp; co += [j] * len(cp)
    return add, ao, cut, co, box, has, out


def gather(rows, o):
    """그림마다 만든 물음을 하나로 잇고, 건너뛴 격자의 칸을 0…96 의 자리로 바꾼다"""
    add, ao, cut, co, box, has, out, n = [], [], [], [], [], [], [], 0
    for a, i, c, j, x, h, t in rows:
        add += a; ao += [k + n for k in i]; cut += c; co += [k + n for k in j]; box.append(x); has.append(h); out.append(t); n += len(h)
    def points(v, i):
        g = torch.tensor(np.array(v, np.int64).reshape(-1, 2))
        return torch.stack([g[:, 1] * 2. + o[1] + .5, g[:, 0] * 2. + o[0] + .5], 1), g, torch.tensor(np.array(i, np.int64))
    return Ask(points(add, ao), points(cut, co), torch.from_numpy(np.concatenate(box)) * 2 + torch.tensor([o[1], o[0], o[1] - 1, o[0] - 1.]) * torch.from_numpy(np.concatenate(has))[:, None], torch.from_numpy(np.concatenate(has)), len(rows)), torch.from_numpy(np.concatenate(out))


def middles(part, inst, group):
    """점마다 그 점이 든 조각·물체·묶음의 한가운데와 크기 [12, 96, 96] (12화소를 1 로), 그리고 무게 (작은 영역의 점일수록 무겁게)"""
    y, x = np.mgrid[:S, :S].reshape(2, -1) + .5
    mid, size, w = [], [], 0
    for lab in (inst.astype(int) * 16 + part, np.where(inst, inst, 200 + part), np.where(inst, group, 200 + part)):
        lab = lab.ravel(); n = np.bincount(lab).clip(1); mx, my = np.bincount(lab, x) / n, np.bincount(lab, y) / n
        sx, sy = np.sqrt(np.maximum(np.bincount(lab, x * x) / n - mx ** 2, 0) * 12 + 1), np.sqrt(np.maximum(np.bincount(lab, y * y) / n - my ** 2, 0) * 12 + 1)
        mid += [mx[lab], my[lab]]; size += [sx[lab], sy[lab]]; w = w + 1 / np.sqrt(n[lab])
    return (np.stack(mid + size) / U).reshape(12, S, S).astype(np.float32), (w / w.mean()).reshape(S, S).astype(np.float32)


def load(folder, split):
    return {k: np.load(f'{folder}/{split}_{k}.npy', mmap_mode='r') for k in ('img', 'part', 'inst', 'group')}


def batch(d, ix, rs, Q):
    n = len(ix)
    a, o = {k: np.array(d[k][ix]) for k in d}, (rs.randint(2), rs.randint(2))
    for i in range(n):
        if rs.rand() < .5:
            for k in a:
                a[k][i] = a[k][i][:, ::-1].copy()
        if rs.rand() < .2:  # 처음 보는 색에도 버티게 색 채널의 차례를 바꾼다
            a['img'][i] = a['img'][i][..., rs.permutation(3)]
    x = torch.from_numpy(a['img']).permute(0, 3, 1, 2).float() / 255
    t = lambda lo, hi, *s: torch.from_numpy(rs.uniform(lo, hi, (n, *s)).astype(np.float32))
    x = ((x - .75) * (t(.88, 1.12, 1, 1, 1) * t(.95, 1.05, 3, 1, 1)) + .75 + t(-.06, .06, 1, 1, 1) + t(-.03, .03, 3, 1, 1)).clamp_(0, 1)
    q, y = gather([make(*(a[k][i][o[0]::2, o[1]::2] for k in ('part', 'inst', 'group')), rs, Q) for i in range(n)], o)
    m = [middles(a['part'][i], a['inst'][i], a['group'][i]) for i in range(n)]
    sub = lambda v: torch.from_numpy(np.stack(v)[..., o[0]::2, o[1]::2].copy())
    return x, q, y, o, sub([v[0] for v in m]), sub([v[1] for v in m])


def overlap(y, t):
    a = y > 0; b = t > 0
    return (a & b).sum((-2, -1)).float() / (a | b).sum((-2, -1)).clamp(min=1).float()


def loss_of(y, s, t, rs):
    """겹친 비율(dice) + 넓이로 나눈 교차 엔트로피 + 스스로 매긴 점수의 오차. single 은 세 정답 가운데 하나를 아무거나 골라 견준다"""
    N, t = len(y), t.float()
    full = torch.cat([t, t[torch.arange(N), torch.from_numpy(rs.randint(0, 3, N))][:, None]], 1)
    bce = F.binary_cross_entropy_with_logits(y, full, reduction='none').sum((2, 3)) / (full.sum((2, 3)).clamp(max=400) + 15)
    p = torch.sigmoid(y[:, :3]); dice = 1 - (2 * (p * t).sum((2, 3)) + 2) / (p.sum((2, 3)) + t.sum((2, 3)) + 2)
    return (bce[:, :3].clamp(max=20) + dice).mean() + .4 * bce[:, 3].clamp(max=20).mean() + 2 * ((s - overlap(y.detach(), full)) ** 2).mean()


# ---------- 재기 ----------
def deep(m):
    """영역에서 테두리와 가장 먼 점 (SciPy 의 거리 변환). 흔히 쓰는 채점 방법대로 거기를 찍는다"""
    from scipy.ndimage import distance_transform_edt
    k = int(np.argmax(distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1])); return k % S + .5, k // S + .5


def exam(d, i, least=20):
    """그림 i 에서 물체의 부분마다 한 점씩: (점, 조각·물체·묶음 정답, 물체 번호)"""
    part, inst, group = (np.array(d[k][i]) for k in ('part', 'inst', 'group')); out = []
    for o in np.unique(inst):
        body = inst == o
        if o and body.sum() >= 2 * least:
            for k in np.unique(part[body]):
                m = body & (part == k)
                if m.sum() >= least:
                    out.append((deep(m), np.stack([m, body, group == group[body][0]]), int(o)))
    return out


def one_ask(add, cut=(), box=None, B=1):
    """그림 한 장에 물음 하나, 또는 점마다 물음 하나(add 가 여럿이고 B=0)"""
    def points(v, each=False):
        p = torch.tensor(np.array(v, np.float32).reshape(-1, 2)); return p, p.floor().long().flip(1).clamp(0, S - 1), torch.arange(len(p)) if each else torch.zeros(len(p), dtype=torch.long)
    n = len(add) if not B else 1
    return Ask(points(add, not B), points(cut), torch.tensor([box or [0, 0, S, S]] * n, dtype=torch.float32), torch.full((n,), float(box is not None)), 1)


@torch.no_grad()
def grade(net, d, n):
    """한 점만 찍었을 때의 IoU: 세 장 저마다, 한 장짜리 답(single)이 가장 맞는 정답과 얼마나 겹치는지, 점수가 가장 높은 것"""
    rows = []
    for i in range(n):
        e = exam(d, i)
        if not e:
            continue
        y, s, _ = net.ask(net.read(torch.from_numpy(np.array(d['img'][i:i + 1])).permute(0, 3, 1, 2).float() / 255), one_ask([v[0] for v in e], B=0)); t = torch.from_numpy(np.stack([v[1] for v in e]))
        own = overlap(y[:, :3], t); one = overlap(y[:, 3:4], t).amax(1); best = s[:, :3].argmax(1); top = overlap(y[torch.arange(len(e)), best][:, None], t).amax(1)
        for j, v in enumerate(e):
            rows.append([i, v[2], int(v[1][0].sum()), int(v[1][1].sum()), int(v[1][2].sum()), *own[j].tolist(), float(one[j]), float(top[j]), *s[j].tolist()])
    return np.array(rows)


def tell(r):
    two = r[:, 2] < .8 * r[:, 3]
    return f"물음 {len(r)}  조각 {r[:, 5].mean():.3f}  물체 {r[:, 6].mean():.3f}  묶음 {r[:, 7].mean():.3f}  으뜸 {r[:, 9].mean():.3f}  한 장 {r[:, 8].mean():.3f} (조각과 물체가 다를 때 {r[two, 8].mean():.3f}, 으뜸 {r[two, 9].mean():.3f})  점수 오차 {np.abs(r[:, 10:13] - r[:, 5:8]).mean():.3f}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder'); ap.add_argument('out')
    ap.add_argument('--steps', type=int, default=2000); ap.add_argument('--minutes', type=float, default=9.5)
    ap.add_argument('--b', type=int, default=12); ap.add_argument('--q', type=int, default=20); ap.add_argument('--lr', type=float, default=2.5e-3)
    ap.add_argument('--warm', help='다른 저장 파일에서 크기가 맞는 합성곱만 가져와 시작한다')
    ap.add_argument('--grade', action='store_true'); ap.add_argument('--export', action='store_true'); ap.add_argument('--n', type=int, default=600)
    a = ap.parse_args()
    torch.set_num_threads(1); torch.manual_seed(1)
    part = pathlib.Path(a.out + '.part')
    if a.grade or a.export:
        net = Net(); net.load_state_dict(torch.load(part if part.exists() else a.out, weights_only=False)['ema']); net.eval(); flat = net.flat()
        if a.export:
            flat = unpacked(save(flat, ROOT / 'src/sims/sam/net.json', big=1500))
        net = Flat(flat); out = {}
        for k in ('test', 'new'):
            d = load(a.folder, k); t0 = time.time(); r = grade(net, d, min(a.n, len(d['img'])))
            print(k, tell(r), f'{time.time() - t0:.0f}초', flush=True); out[k] = r
            if k == 'new':
                kinds = np.load(f'{a.folder}/new_kind.npy'); last = np.array([np.array(d['inst'][i]).max() for i in range(len(kinds))]); mine = np.array([v[1] == last[int(v[0])] for v in r]); by = np.array([kinds[int(v[0])] for v in r])
                print('  새 물건만', tell(r[mine])); print('  종류마다 물체', [round(float(r[mine & (by == q), 6].mean()), 3) for q in range(8)], '조각', [round(float(r[mine & (by == q), 5].mean()), 3) for q in range(8)])
        if a.export:
            refer(net, load(a.folder, 'test'), out)
        return
    d, val, net = load(a.folder, 'train'), load(a.folder, 'val'), Net()
    bone = [p for n, p in net.named_parameters() if n.startswith('bone')]; rest = [p for n, p in net.named_parameters() if not n.startswith('bone')]
    opt = torch.optim.AdamW([{'params': rest, 'base': a.lr}, {'params': bone, 'base': a.lr * .16}], lr=a.lr, weight_decay=1e-4, betas=(.9, .99))
    if a.warm and not part.exists():
        old, now = torch.load(a.warm, weights_only=False)['ema'], net.state_dict()
        for k, v in now.items():
            if k in old and k.split('.')[1][0] in 'cau' and old[k].dim() and old[k].shape[1:] == v.shape[1:] and len(old[k]) <= len(v):
                v[:len(old[k])] = old[k]
        net.load_state_dict(now)
    ema, step = {k: v.clone() for k, v in net.state_dict().items()}, 0
    if part.exists():
        p = torch.load(part, weights_only=False); net.load_state_dict(p['net']); opt.load_state_dict(p['opt']); ema, step = p['ema'], p['step']
    t0, c0, first, log = time.time(), time.process_time(), step, []
    while step < a.steps and time.time() - t0 < a.minutes * 60:
        rs = np.random.RandomState(1000 + step); x, q, y, o, mid, w = batch(d, np.sort(rs.choice(len(d['img']), a.b, replace=False)), rs, a.q)
        f = min(1, (step + 1) / 100) * (.04 + .96 * .5 * (1 + math.cos(math.pi * step / a.steps)))
        for g in opt.param_groups:
            g['lr'] = g['base'] * f
        net.train()
        with torch.autocast('cpu', dtype=torch.bfloat16):
            r = net.read(x, o)
        v, s, _ = net.ask(r, q)
        aux = (F.smooth_l1_loss(r['z'][:, :12], mid, reduction='none', beta=.2).mean(1) * w).mean()
        l = loss_of(v, s, y, rs) + 1.5 * aux
        opt.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 5.); opt.step(); step += 1
        k = min(.998, (1 + step) / (10 + step))
        for n, v2 in net.state_dict().items():
            ema[n] = v2.clone() if not v2.is_floating_point() else ema[n].lerp(v2, 1 - k)
        log.append([float(l.detach()), float(aux.detach()), *overlap(v[:, :3].detach(), y).mean(0).tolist()])
        if step % 50 == 0:
            m = np.mean(log[-50:], 0); print(f'{step:5d}  손실 {m[0]:.3f}  자리 {m[1]:.3f}  겹침 {m[2]:.3f} {m[3]:.3f} {m[4]:.3f}  {(time.time() - t0) / (step - first):.2f}초/걸음 (CPU {(time.process_time() - c0) / (step - first):.2f})', flush=True)
        if step % 100 == 0:
            torch.save({'net': net.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step}, part)
    torch.save({'net': net.state_dict(), 'opt': opt.state_dict(), 'ema': ema, 'step': step}, part)
    e = Net(); e.load_state_dict(ema); e.eval()
    print(step, '검증', tell(grade(Flat(e.flat()), val, min(60, len(val['img'])))), flush=True)


def refer(net, d, rows):
    """브라우저 쪽 계산과 견줄 값을 tests/sam.ref.json 에 담는다"""
    from sklearn.metrics import jaccard_score
    asks = [dict(img=0, add=[[40.5, 60.5]], cut=[], box=None), dict(img=1, add=[[30.2, 50.7], [36.1, 70.9]], cut=[[60.5, 40.5]], box=None), dict(img=2, add=[], cut=[], box=[20, 30, 60, 90]), dict(img=2, add=[[48.5, 58.5]], cut=[[10.5, 80.5], [70.5, 66.5]], box=[25, 20.5, 80, 92])]
    f = [net.read(torch.from_numpy(np.array(d['img'][i:i + 1])).permute(0, 3, 1, 2).float() / 255) for i in range(3)]; at = [(y, x) for y in (12, 40, 58, 70, 88) for x in (12, 30, 48, 66, 84)]
    for q in asks:
        y, s, _ = net.ask(f[q['img']], one_ask(q['add'], q['cut'], q['box']))
        q['prob'] = [[round(float(torch.sigmoid(y[0, k, i, j])), 4) for i, j in at] for k in range(4)]; q['score'] = [round(float(v), 4) for v in s[0]]; q['area'] = [int((y[0, k] > 0).sum()) for k in range(4)]
    note = {k: dict(asks=len(r), iou=[round(float(v), 4) for v in r[:, 5:8].mean(0)], single=round(float(r[:, 8].mean()), 4), best=round(float(r[:, 9].mean()), 4)) for k, r in rows.items()}
    first = []
    for p, t, _ in exam(d, 0)[:6]:
        y, _, _ = net.ask(f[0], one_ask([p])); first.append({'point': p, 'iou': [round(float(jaccard_score(t[k].ravel(), (y[0, k] > 0).numpy().ravel())), 4) for k in range(3)]})
    b64 = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
    (ROOT / 'tests/sam.ref.json').write_text(json.dumps({'shots': [b64(d['img'][i]) for i in range(3)], 'maps': {k: b64(d[k][0]) for k in ('part', 'inst', 'group')}, 'at': at, 'asks': asks, 'grade': note, 'first': first}, ensure_ascii=False, separators=(',', ':')))
    print('tests/sam.ref.json')


if __name__ == '__main__':
    main()
