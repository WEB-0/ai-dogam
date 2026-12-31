"""흐린 덩어리로 그린 그림과 기울기를 PyTorch 의 자동 미분으로 따로 구해, 브라우저의 셈(src/sims/gaussian-splatting)과 견줄 기준값을 만든다.

    OMP_NUM_THREADS=1 python tools/train/space_splat_ref.py      → tests/gaussian-splatting.ref.json

덩어리 24개를 아무렇게나 흩어 놓고, 화소마다 모든 덩어리를 하나씩 겹친다(빠르기를 따지지 않고 식 그대로). 64비트로 셈한다.
"""
import json, math, pathlib
import torch

torch.set_num_threads(1)
torch.manual_seed(7)
D = torch.float64
W, H, N, ASPECT, FAR, AIM, EDGE, BLUR = 40, 32, 24, 1.25, 3.5, 0.17, 10.24, 0.3
FOCAL = 1 / math.tan(math.radians(17.3))
SKY = torch.tensor([0.925, 0.937, 0.95], dtype=D)
AZ, EL = 40.0, 25.0


def camera(az, el):
    a, b = math.radians(az), math.radians(el)
    sa, ca, sb, cb = math.sin(a), math.cos(a), math.sin(b), math.cos(b)
    eye = torch.tensor([FAR * sa * cb, -FAR * ca * cb, AIM + FAR * sb], dtype=D)
    # 화면의 오른쪽, 아래쪽, 앞쪽
    return eye, torch.tensor([[ca, sa, 0], [sa * sb, -ca * sb, -cb], [-sa * cb, ca * cb, -sb]], dtype=D)


def turn(q):
    w, x, y, z = (q / q.norm(dim=1, keepdim=True)).unbind(1)
    return torch.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
                        2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
                        2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], 1).view(-1, 3, 3)


def picture(p):
    """p [N, 14] → 그림 [H, W, 3]"""
    eye, view = camera(AZ, EL)
    v = (p[:, :3] - eye) @ view.T
    x, y, z = v.unbind(1)
    fx, fy = FOCAL * W / (2 * ASPECT), FOCAL * H / 2
    zero = torch.zeros_like(z)
    J = torch.stack([torch.stack([fx / z, zero, -fx * x / z ** 2], 1), torch.stack([zero, fy / z, -fy * y / z ** 2], 1)], 1)
    R = turn(p[:, 6:10])
    S3 = R @ torch.diag_embed(torch.exp(2 * p[:, 3:6])) @ R.transpose(1, 2)
    S2 = J @ view @ S3 @ view.T @ J.transpose(1, 2) + BLUR * torch.eye(2, dtype=D)
    P = torch.linalg.inv(S2)
    mid = torch.stack([fx * x / z + W / 2 - 0.5, fy * y / z + H / 2 - 0.5], 1)
    py, px = torch.meshgrid(torch.arange(H, dtype=D), torch.arange(W, dtype=D), indexing='ij')
    d = torch.stack([px, py], -1)[None] - mid[:, None, None]
    q = torch.einsum('nhwi,nij,nhwj->nhw', d, P, d)
    a = torch.sigmoid(p[:, 13])[:, None, None] * torch.exp(-q / 2) * (q <= EDGE)
    C = SKY.expand(H, W, 3)
    for i in torch.argsort(z, descending=True):   # 먼 것부터
        C = C + a[i][..., None] * (p[i, 10:13] - C)
    return C


p = torch.zeros(N, 14, dtype=D)
t, u = 2 * math.pi * torch.rand(N, dtype=D), torch.rand(N, dtype=D).sqrt()
p[:, 0], p[:, 1], p[:, 2] = 0.9 * u * t.cos(), 0.9 * u * t.sin(), torch.rand(N, dtype=D) * 0.8 - 0.05
p[:, 3:6] = -3.4 + 1.9 * torch.rand(N, 3, dtype=D)
p[:, 6:10] = torch.randn(N, 4, dtype=D)
p[:, 10:13] = torch.rand(N, 3, dtype=D)
p[:, 13] = -1 + 3 * torch.rand(N, dtype=D)
p = torch.round(p * 1e4) / 1e4
goal = torch.round(torch.rand(H, W, 3, dtype=D) * 1e3) / 1e3
p.requires_grad_()
out = picture(p)
loss = ((out - goal) ** 2).mean()
loss.backward()
flat = lambda t, d: [round(v, d) for v in t.detach().flatten().tolist()]
ref = {'w': W, 'h': H, 'az': AZ, 'el': EL, 'blobs': flat(p, 4), 'goal': flat(goal, 3), 'picture': flat(out, 7), 'loss': float(loss.detach()), 'grad': [float(f'{v:.7g}') for v in p.grad.flatten().tolist()]}
f = pathlib.Path(__file__).resolve().parents[2] / 'tests/gaussian-splatting.ref.json'
f.write_text(json.dumps(ref, separators=(',', ':')))
print(f, f'{f.stat().st_size / 1024:.0f} KB, 틀린 정도 {float(loss.detach()):.6f}')
