"""운동장 그림 세계의 모델. 등뼈 하나에 여러 머리가 붙는다. src/worlds/scene/model.ts 와 계산 순서가 똑같아야 한다.

층은 모두 '합성곱 + 편향 (+ ReLU)' 한 가지다. 학습할 때는 배치 정규화를 끼워 넣고, 내보낼 때 가중치에 합친다.
  Net   학습용 (nn.Module)
  Flat  추론용 (합친 가중치 사전). 8비트로 줄인 뒤의 정확도와 기준 출력을 이것으로 잰다
"""
import math
import torch
import torch.nn as nn
import torch.nn.functional as F

CLASSES = ['person', 'ball', 'dog', 'bag', 'tree', 'goal']
NC = len(CLASSES)
SIZE, GRID, CELL = 96, 12, 8
# 앵커 3개의 너비와 높이: 작은 것, 세로로 긴 것, 가로로 긴 것. 학습 자료의 상자 크기를 보고 정했다 (scene_train.py anchors)
ANCHORS = [(8.5, 9.0), (21.0, 41.0), (30.0, 22.0)]
MIRROR = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10]

# 이름: (들어오는 채널, 나가는 채널, 커널, 보폭, 벌림, ReLU)
SPEC = {
    # 등뼈: 96×96×3 -> 48 -> 24 -> 12
    'c1': (3, 16, 3, 2, 1, 1), 'c2': (16, 24, 3, 2, 1, 1), 'c3': (24, 48, 3, 1, 1, 1),
    'c4': (48, 64, 3, 2, 1, 1), 'c5': (64, 64, 3, 1, 1, 1), 'c6': (64, 64, 3, 1, 2, 1),
    # YOLO: 칸마다 물체 점수 1 + 상자 4 + 종류 6. y0 은 24×24 특징을 12×12 로 줄여 곁들이는 지름길 (작은 공의 자리를 지킨다)
    'y0': (48, 32, 3, 2, 1, 1), 'y1': (96, 48, 3, 1, 1, 1), 'y2': (48, 5 + NC, 1, 1, 1, 0),
    # RPN: 칸마다 앵커 3개 × (점수 1 + 상자 4)
    'r0': (48, 32, 3, 2, 1, 1), 'r1': (96, 48, 3, 1, 1, 1), 'r2': (48, 15, 1, 1, 1, 0),
    # 후보 상자 다시 보기: 5×5×24 -> 64 -> 종류 7(배경 포함) + 상자 4
    'b0': (112, 24, 1, 1, 1, 1), 'b1': (600, 64, 1, 1, 1, 1), 'b2': (64, NC + 1 + 4, 1, 1, 1, 0),
    # 그림 전체에 무엇이 있는가 (설명 가능한 AI 용): 평균 -> 종류별 점수
    'g1': (64, 32, 3, 1, 1, 1), 'g2': (32, NC, 1, 1, 1, 0),
    # U-Net 내려온 길을 거꾸로 올라가기
    'u0': (64, 32, 1, 1, 1, 1), 'u1': (80, 24, 3, 1, 1, 1), 'u2': (40, 16, 3, 1, 1, 1), 'u3': (16, 2 + NC, 1, 1, 1, 0),
    # 건너뛰기 연결이 없는 판 (비교용)
    'n1': (64, 24, 3, 1, 1, 1), 'n2': (24, 16, 3, 1, 1, 1), 'n3': (16, 2 + NC, 1, 1, 1, 0),
    # 상자 안 마스크: 14×14 -> 28×28, 종류마다 한 장. 논문처럼 합성곱 넷을 거친다. 둘은 벌려서 상자 전체를 보게 한다 (scene_mask.py 가 배운다)
    'm0': (128, 48, 1, 1, 1, 1), 'm1': (48, 48, 3, 1, 1, 1), 'm2': (48, 48, 3, 1, 2, 1), 'm3': (48, 48, 3, 1, 1, 1), 'm4': (48, 48, 3, 1, 2, 1),
    'm5': (48, 24, 3, 1, 1, 1), 'm6': (24, NC, 1, 1, 1, 0),
    # 관절 열지도: 16×16 -> 32×32, 관절 14장
    'p0': (128, 40, 1, 1, 1, 1), 'p1': (40, 40, 3, 1, 1, 1), 'p2': (40, 40, 3, 1, 2, 1), 'p3': (40, 24, 3, 1, 1, 1), 'p4': (24, 14, 1, 1, 1, 0),
    # 점·상자로 물어보기: 그림 특징(48×48×24)은 한 번만, 아래 q3… 는 물을 때마다
    'q0': (64, 32, 1, 1, 1, 1), 'q1': (80, 32, 3, 1, 1, 1), 'q2': (48, 24, 3, 1, 1, 0),
    'q3': (45, 24, 1, 1, 1, 1), 'q4': (24, 16, 3, 1, 1, 1), 'q5': (16, 16, 3, 1, 2, 1), 'q6': (16, 3, 1, 1, 1, 0),
    's1': (21, 24, 1, 1, 1, 1), 's2': (24, 1, 1, 1, 1, 0),
}
GROUPS = {'backbone': 'c', 'yolo': 'y', 'rpn': 'rb', 'present': 'g', 'unet': 'un', 'mask': 'm', 'pose': 'p', 'prompt': 'qs'}


def up2(x):
    return F.interpolate(x, scale_factor=2, mode='nearest')


def sample(f, xy):
    """f: [R, C, H, W], xy: [R, n, m, 2] (0…96). 칸 한가운데를 기준으로 네 칸을 섞어 읽는다"""
    return F.grid_sample(f, xy * (2 / SIZE) - 1, mode='bilinear', padding_mode='border', align_corners=False)


def box_grid(box, n):
    """상자를 n×n 칸으로 나눈 칸 한가운데의 좌표 [R, n, n, 2]"""
    t = (torch.arange(n, device=box.device, dtype=box.dtype) + 0.5) / n
    x = box[:, None, 0:1] + (box[:, None, 2:3] - box[:, None, 0:1]) * t[None, :, None]
    y = box[:, None, 1:2] + (box[:, None, 3:4] - box[:, None, 1:2]) * t[None, :, None]
    return torch.cat([x.transpose(1, 2).expand(-1, n, -1)[..., None], y.expand(-1, -1, n)[..., None]], -1)


def square(box, k=1.15):
    """상자를 품는 정사각형 (자세 추정은 가로세로 비율을 지켜야 한다)"""
    c, s = (box[:, :2] + box[:, 2:]) / 2, (box[:, 2:] - box[:, :2]).amax(1, keepdim=True) * k / 2
    return torch.cat([c - s, c + s], 1)


class Parts:
    """계산 순서. self.L(이름, x) 가 층 하나를 셈한다"""

    def backbone(self, img):
        """img: [B, 3, 96, 96] 0…1"""
        x = (img - 0.75) * 5
        f48 = self.L('c1', x)
        f24 = self.L('c3', self.L('c2', f48))
        f12 = self.L('c6', self.L('c5', self.L('c4', f24)))
        return f48, f24, f12

    # ---- YOLO
    def yolo_raw(self, f):
        return self.L('y2', self.L('y1', torch.cat([f[2], self.L('y0', f[1])], 1)))

    @staticmethod
    def yolo_decode(o):
        """[B, 11, 12, 12] -> 점수(로짓) [B, 144], 상자 [B, 144, 4], 종류 로짓 [B, 144, 6]"""
        B = o.shape[0]
        o = o.flatten(2).transpose(1, 2)
        i = torch.arange(GRID * GRID, device=o.device)
        cx, cy = (i % GRID + 0.5) * CELL, (i // GRID + 0.5) * CELL
        x, y = cx + (torch.sigmoid(o[..., 1]) * 4 - 2) * CELL, cy + (torch.sigmoid(o[..., 2]) * 4 - 2) * CELL
        w, h = 16 * torch.exp(o[..., 3].clamp(-4, 3)), 16 * torch.exp(o[..., 4].clamp(-4, 3))
        return o[..., 0], torch.stack([x - w / 2, y - h / 2, x + w / 2, y + h / 2], -1), o[..., 5:]

    # ---- RPN 과 RoI
    def rpn_raw(self, f):
        return self.L('r2', self.L('r1', torch.cat([f[2], self.L('r0', f[1])], 1)))

    @staticmethod
    def anchors(device=None):
        i = torch.arange(GRID * GRID, device=device)
        c = torch.stack([(i % GRID + 0.5) * CELL, (i // GRID + 0.5) * CELL], -1)[:, None]
        wh = torch.tensor(ANCHORS, device=device)[None] / 2
        return torch.cat([c - wh, c + wh], -1).reshape(-1, 4)

    @staticmethod
    def shift(box, d):
        """상자를 d = (dx, dy, dw, dh) 만큼 옮기고 늘린다"""
        w, h = box[..., 2] - box[..., 0], box[..., 3] - box[..., 1]
        x, y = (box[..., 0] + box[..., 2]) / 2 + d[..., 0] * w, (box[..., 1] + box[..., 3]) / 2 + d[..., 1] * h
        w, h = w * torch.exp(d[..., 2].clamp(-3, 3)), h * torch.exp(d[..., 3].clamp(-3, 3))
        return torch.stack([x - w / 2, y - h / 2, x + w / 2, y + h / 2], -1)

    def rpn_decode(self, o):
        """[B, 15, 12, 12] -> 점수(로짓) [B, 432], 상자 [B, 432, 4], 옮김 [B, 432, 4]"""
        o = o.permute(0, 2, 3, 1).reshape(o.shape[0], -1, 5)
        return o[..., 0], self.shift(self.anchors(o.device)[None], o[..., 1:]), o[..., 1:]

    def crop(self, f, box, idx, n, levels):
        """RoIAlign: 상자 안을 n×n 칸으로 나누어 특징을 읽어 온다. 한 그림의 상자들을 세로로 이어 한 번에 읽는다"""
        B, R = f[0].shape[0], len(box)
        many = torch.bincount(idx, minlength=B)
        most = int(many.max()) if R else 1
        order = torch.argsort(idx, stable=True)
        first = torch.cumsum(many, 0) - many
        slot = torch.empty_like(idx); slot[order] = torch.arange(R, device=idx.device) - first[idx[order]]
        g = torch.zeros(B * most, n, n, 2, dtype=box.dtype, device=box.device)
        at = idx * most + slot
        g[at] = box_grid(box, n)
        g = g.reshape(B, most * n, n, 2)
        out = torch.cat([sample(f[k], g) for k in levels], 1)
        return out.reshape(B, -1, most, n, n).transpose(1, 2).reshape(B * most, -1, n, n)[at]

    def roi(self, f, box, idx):
        """-> 종류 로짓 [R, 7] (0 은 배경), 옮김 [R, 4]"""
        x = self.L('b0', self.crop(f, box, idx, 5, (1, 2)))
        o = self.L('b2', self.L('b1', x.reshape(x.shape[0], -1, 1, 1)))[..., 0, 0]
        return o[:, :NC + 1], o[:, NC + 1:]

    # ---- 그림 전체
    def present(self, f):
        x = self.L('g1', f[2])
        return self.L('g2', x.mean((2, 3), keepdim=True))[..., 0, 0]

    # ---- U-Net
    def unet(self, f):
        a = self.L('u1', torch.cat([up2(self.L('u0', f[2])), f[1]], 1))
        b = self.L('u2', torch.cat([up2(a), f[0]], 1))
        return self.L('u3', b)

    def noskip(self, f):
        return self.L('n3', self.L('n2', up2(self.L('n1', up2(f[2])))))

    # ---- 상자 안 마스크
    def mask(self, f, box, idx):
        x = self.L('m0', self.crop(f, box, idx, 14, (0, 1, 2)))
        for k in ('m1', 'm2', 'm3', 'm4'):
            x = self.L(k, x)
        return self.L('m6', self.L('m5', up2(x)))

    # ---- 자세
    def pose(self, f, box, idx):
        """box 는 square() 를 거친 정사각형"""
        x = self.L('p2', self.L('p1', self.L('p0', self.crop(f, box, idx, 16, (0, 1, 2)))))
        return self.L('p4', self.L('p3', up2(x)))

    # ---- 점·상자로 물어보기
    def embed(self, f):
        a = self.L('q1', torch.cat([up2(self.L('q0', f[2])), f[1]], 1))
        return self.L('q2', torch.cat([up2(a), f[0]], 1))

    def prompt(self, E, pos, npos, neg, nneg, box, has):
        """E: [R, 24, 48, 48]. pos/neg: [R, P, 2] 점들과 쓰는 개수, box: [R, 4], has: 상자가 있는가 (0/1)
        -> 마스크 로짓 [R, 3, 48, 48] (조각, 물체, 묶음), 점수 로짓 [R, 3]"""
        R, C, H, W = E.shape
        # 상자로 물으면 상자 가운데 3×3 점을 '여기' 로 삼는다
        t = torch.tensor([0.3, 0.5, 0.7], device=E.device)
        bx = box[:, 0:1] + (box[:, 2:3] - box[:, 0:1]) * t.repeat(3)[None]
        by = box[:, 1:2] + (box[:, 3:4] - box[:, 1:2]) * t.repeat_interleave(3)[None]
        eb = sample(E, torch.stack([bx, by], -1)[:, :, None])[..., 0].mean(2)

        def look(p, n):
            on = (torch.arange(p.shape[1], device=E.device)[None] < n[:, None]).float()
            e = (sample(E, p[:, :, None])[..., 0] * on[:, None]).sum(2) / n.clamp(min=1)[:, None]
            i = (torch.arange(H, device=E.device) + 0.5) * (SIZE / H)
            bell = lambda a, s: torch.exp(-(i[None, None] - a[..., None]) ** 2 / (2 * s * s))
            g = torch.stack([(bell(p[..., 0], s)[:, :, None] * (bell(p[..., 1], s) * on[..., None])[..., None]).amax(1) for s in (2.5, 7.0, 18.0)], 1)
            return e, g
        e1, g1 = look(pos, npos)
        e0, g0 = look(neg, nneg)
        h = has[:, None]
        e1 = e1 * (1 - h) + eb * h
        sim = lambda e: (E * e[..., None, None]).reshape(R, 6, 4, H, W).sum(2) / 4
        i = (torch.arange(H, device=E.device) + 0.5) * (SIZE / H)
        c, half = (box[:, :2] + box[:, 2:]) / 2, ((box[:, 2:] - box[:, :2]) / 2).clamp(min=1)
        m = torch.maximum(((i[None, None] - c[:, 0, None, None]) / half[:, 0, None, None]).abs().expand(R, H, W), ((i[None, :, None] - c[:, 1, None, None]) / half[:, 1, None, None]).abs().expand(R, H, W))
        hh = has[:, None, None]
        b = torch.stack([(m < 1).float() * hh, (1 - m).clamp(min=0) * hh, hh.expand(R, H, W)], 1)
        x = torch.cat([E, sim(e1), sim(e0), g1, g0, b], 1)
        x = self.L('q5', self.L('q4', self.L('q3', x)))
        out = self.L('q6', x)
        # 점수: 마스크 안의 특징을 모아 '실제와 얼마나 겹칠까' 를 어림한다
        p = torch.sigmoid(out)
        area = p.sum((2, 3))
        v = torch.einsum('rkhw,rchw->rkc', p, x) / (area[..., None] + 1)
        sure = ((2 * p - 1).abs() * p).sum((2, 3)) / (area + 1)
        kind = torch.eye(3, device=E.device)[None].expand(R, 3, 3)
        z = torch.cat([v, torch.log1p(area)[..., None] / 8, sure[..., None], kind], -1).reshape(R * 3, 21, 1, 1)
        return out, self.L('s2', self.L('s1', z)).reshape(R, 3)


class Net(nn.Module, Parts):
    half = True

    def __init__(self):
        super().__init__()
        self.layer = nn.ModuleDict()
        for k, (i, o, ks, s, d, act) in SPEC.items():
            plain = k in ('b1', 'b2', 's1', 's2') or not act and k != 'q2'
            m = [nn.Conv2d(i, o, ks, s, d * (ks // 2), d, bias=plain)]
            if not plain:
                m.append(nn.BatchNorm2d(o))
            if act:
                m.append(nn.ReLU(True))
            nn.init.kaiming_normal_(m[0].weight, nonlinearity='relu') if act else nn.init.normal_(m[0].weight, 0, 0.01 if plain else 1 / math.sqrt(i * ks * ks))
            self.layer[k] = nn.Sequential(*m)
        self.layer['y2'][0].bias.data[0] = -2.5
        self.layer['r2'][0].bias.data[0::5] = -2.5

    def L(self, name, x):
        # 배우는 동안의 합성곱은 16비트로 셈해 CPU 시간을 3분의 2로 줄인다 (가중치와 손실은 32비트)
        if self.training and self.half:
            with torch.autocast('cpu', dtype=torch.bfloat16):
                return self.layer[name](x).float()
        return self.layer[name](x)

    def take(self, state):
        """저장해 둔 가중치를 읽는다. 들어오는 채널이 늘어난 층은 앞쪽만 채우고 새 채널은 0 에서 시작한다"""
        mine = self.state_dict()
        for k, v in state.items():
            if k in mine and mine[k].shape != v.shape:
                w = torch.zeros_like(mine[k]); w[tuple(slice(0, n) for n in v.shape)] = v; v = w
            if k in mine:
                mine[k] = v
        self.load_state_dict(mine)

    def flat(self):
        """배치 정규화를 합친 가중치: 이름.w [나가는, 들어오는, k, k], 이름.b"""
        out = {}
        for k, m in self.layer.items():
            w, b = m[0].weight.detach().clone(), (m[0].bias.detach().clone() if m[0].bias is not None else torch.zeros(m[0].out_channels))
            if len(m) > 1 and isinstance(m[1], nn.BatchNorm2d):
                n, g = m[1], m[1].weight.detach() / torch.sqrt(m[1].running_var + m[1].eps)
                w, b = w * g[:, None, None, None], n.bias.detach() + (b - n.running_mean) * g
            out[k + '.w'], out[k + '.b'] = w, b
        return out


class Flat(Parts):
    def __init__(self, weights):
        self.w = {k: torch.as_tensor(v, dtype=torch.float32) for k, v in weights.items()}

    def L(self, name, x):
        _, _, ks, s, d, act = SPEC[name]
        y = F.conv2d(x, self.w[name + '.w'], self.w[name + '.b'], s, d * (ks // 2), d)
        return F.relu(y) if act else y


def iou(a, b):
    """a: [..., n, 4], b: [..., m, 4] -> [..., n, m]"""
    lt, rb = torch.maximum(a[..., :, None, :2], b[..., None, :, :2]), torch.minimum(a[..., :, None, 2:], b[..., None, :, 2:])
    inter = (rb - lt).clamp(min=0).prod(-1)
    area = lambda t: (t[..., 2:] - t[..., :2]).clamp(min=0).prod(-1)
    return inter / (area(a)[..., :, None] + area(b)[..., None, :] - inter + 1e-9)


def nms(box, score, thr):
    """점수가 높은 것부터 남기고, 많이 겹치는 것을 지운다"""
    order, keep = score.argsort(descending=True).tolist(), []
    M = iou(box, box)
    for i in order:
        if all(M[i, k] <= thr for k in keep):
            keep.append(i)
    return keep
