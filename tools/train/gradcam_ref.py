"""122번 Grad-CAM 의 시험 기준값을 만든다 → tests/grad-cam.ref.json
    node --experimental-transform-types tools/train/gradcam_data.mts <자료 폴더>
    python tools/train/gradcam_ref.py <자료 폴더> <captum 패키지를 푼 폴더>
captum 0.9.0 과 tqdm 의 wheel 을 한 폴더에 풀어 두면 된다(설치하지 않아도 된다). 브라우저 코드와 나누어 쓰는 것은 가중치 파일과 그림의 화소뿐이다.
  1. 점수, 특징마다의 무게, 12×12 지도: PyTorch 의 자동 미분
  2. 같은 지도: Captum 0.9.0 의 LayerGradCam (바깥에서 만든 Grad-CAM)
  3. 그림에 맞추어 늘린 지도: torch 의 interpolate. 칸의 가운데가 그림의 8j 번째 화소에 오게 89화소로 늘리고 끝을 이어 붙인다
"""
import json, pathlib, sys
from unittest.mock import MagicMock
import numpy as np
import torch
import torch.nn.functional as F
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
sys.path.append(sys.argv[2])
from export_weights import unpacked
from scene_export import join
from scene_net import Flat
# captum 은 결과를 그릴 때만 matplotlib 을 부른다. 여기서는 그리지 않으므로 없어도 되게 빈 것으로 채운다
for name in ('matplotlib', *('matplotlib.' + n for n in ('axes', 'axes_grid1', 'cm', 'collections', 'colors', 'figure', 'image', 'patches', 'pyplot', 'ticker', 'transforms')), 'mpl_toolkits', 'mpl_toolkits.axes_grid1'):
    sys.modules.setdefault(name, MagicMock())
from captum.attr import LayerGradCam

torch.set_num_threads(1)
W = ROOT / 'src/worlds/scene/weights'
net = Flat(join(unpacked({k: v for n in ('backbone', 'present') for k, v in json.loads((W / f'{n}.json').read_text()).items()})))
D = pathlib.Path(sys.argv[1])


class Last(torch.nn.Module):
    """마지막 특징 지도가 지나가는 자리. Captum 이 여기에서 값과 기울기를 받아 간다"""
    def forward(self, x):
        return x * 1


class Whole(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.last = Last()

    def forward(self, x):
        for c in ('c1', 'c2', 'c3', 'c4', 'c5', 'c6'):
            x = net.L(c, x)
        x = net.L('g1', self.last(x))
        return net.L('g2', x.mean((2, 3), keepdim=True))[..., 0, 0]


whole = Whole()
cam = LayerGradCam(whole, whole.last)
out = {}
for name in ('basket', 'soccer', 'bag'):
    img = torch.as_tensor(np.fromfile(D / f'{name}.bin', np.float32).reshape(1, 96, 96, 3)).permute(0, 3, 1, 2)
    x = (img - .75) * 5
    f = x
    for c in ('c1', 'c2', 'c3', 'c4', 'c5', 'c6'):
        f = net.L(c, f)
    a = f.detach().clone().requires_grad_(True)
    y = net.L('g2', net.L('g1', a).mean((2, 3), keepdim=True))[0, :, 0, 0]
    rows = []
    for k in range(6):
        g, = torch.autograd.grad(y[k], a, retain_graph=True)
        w = g[0].mean((1, 2))
        m = F.relu((w[:, None, None] * a[0]).sum(0)).detach()
        c = cam.attribute(x.clone().requires_grad_(True), target=k, relu_attributions=True)[0, 0].detach()
        assert (c - m).abs().max() < 1e-5, float((c - m).abs().max())
        big = F.pad(F.interpolate(m[None, None], size=89, mode='bilinear', align_corners=True), (0, 7, 0, 7), mode='replicate')[0, 0]
        rows.append(dict(score=round(float(y[k]), 5), weight=[round(float(v), 6) for v in w], map=[round(float(v), 5) for v in c.flatten()], big=[round(float(v), 5) for v in big.flatten()[::97]]))
    out[name] = rows
(ROOT / 'tests/grad-cam.ref.json').write_text(json.dumps(out))
print({n: [round(1 / (1 + np.exp(-r['score'])), 4) for r in v] for n, v in out.items()})
