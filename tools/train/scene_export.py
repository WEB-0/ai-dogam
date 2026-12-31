"""배운 운동장 모델을 8비트로 줄여 src/worlds/scene/weights/*.json 으로 내보내고, 줄이기 전과 뒤의 성능을 시험 그림 600장으로 잰다.

    python tools/train/scene_export.py <자료 폴더> <모델.pt>

가중치는 나가는 채널마다 눈금을 따로 둔다: 이름.w (가장 큰 값이 1 이 되게 나눈 것) × 이름.s (채널마다의 크기).
줄인 가중치로 낸 PyTorch 의 결과는 tests/fixtures/scene-model.json 에 담아 TypeScript 결과와 견준다 (tests/scene-model.test.ts).
"""
import base64, json, os, pathlib, sys
import numpy as np
import torch
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from export_weights import pack, save, unpacked
from scene_net import GROUPS, NC, SIZE, SPEC, Flat, Net, square
from scene_eval import Data, eval_all, joints

FILES = {'backbone': 'c', 'yolo': 'y', 'rcnn': 'rb', 'unet': 'un', 'mask': 'm', 'pose': 'p', 'prompt': 'qs', 'present': 'g'}


def split(flat):
    """채널마다의 크기를 떼어 낸다"""
    out = {}
    for k in SPEC:
        w, b = flat[k + '.w'], flat[k + '.b']
        s = w.abs().amax((1, 2, 3)).clamp(min=1e-8)
        out[k + '.w'], out[k + '.s'], out[k + '.b'] = w / s[:, None, None, None], s, b
    return out


def join(d):
    out = {}
    for k in SPEC:
        if k + '.w' in d:
            out[k + '.w'] = d[k + '.w'] * d[k + '.s'][:, None, None, None]; out[k + '.b'] = d[k + '.b']
    return out


def crc(img):
    """그림의 지문 (FNV-1a). TypeScript 가 같은 그림을 그렸는지 확인한다"""
    h = 2166136261
    for v in img.reshape(-1).tolist():
        h = ((h ^ v) * 16777619) & 0xffffffff
    return h


@torch.no_grad()
def reference(m, data, rows):
    """그림마다 머리들의 결과를 듬성듬성 뽑아 담는다"""
    out = []
    b64 = lambda t: base64.b64encode(np.asarray(t, '<f4').tobytes()).decode()
    thin = lambda t, k: b64(t.reshape(-1)[::k].contiguous().numpy())
    for i in rows:
        f = m.backbone(data.images(torch.tensor([i])))
        z = torch.zeros(1, dtype=torch.long)
        r = {'seed': 300001 + i, 'crc': crc(data.img[i].numpy())}
        o, box, cls = m.yolo_decode(m.yolo_raw(f))
        r['yolo'] = thin(torch.cat([torch.sigmoid(o)[..., None], box.clamp(0, SIZE), torch.softmax(cls, -1)], -1), 3)
        o, box, _ = m.rpn_decode(m.rpn_raw(f))
        r['rpn'] = thin(torch.cat([torch.sigmoid(o)[..., None], box.clamp(0, SIZE)], -1), 7)
        g = data.obj[i][data.obj[i, :, 0] >= 0]
        r['boxes'] = [[round(float(v), 4) for v in q[1:5]] for q in g[:3]]
        bx = torch.tensor(r['boxes'])
        c, d = m.roi(f, bx, torch.zeros(len(bx), dtype=torch.long))
        r['roi'] = b64(torch.cat([torch.softmax(c, -1), m.shift(bx, d / torch.tensor([10., 10., 5., 5.])).clamp(0, SIZE)], -1))
        r['present'] = b64(torch.sigmoid(m.present(f)))
        r['unet'], r['noskip'] = thin(torch.softmax(m.unet(f), 1), 37), thin(torch.softmax(m.noskip(f), 1), 37)
        r['maskCls'] = int(g[0, 0])
        r['mask'] = thin(torch.sigmoid(m.mask(f, bx[:1], z))[:, r['maskCls']], 5)
        man = next((q for q in g if q[0] == 0), g[0])
        r['man'] = [round(float(v), 4) for v in man[1:5]]
        sq = square(torch.tensor([r['man']]))
        h = m.pose(f, sq, z)
        xy, s = joints(h, sq)
        r['heat'], r['joints'] = thin(torch.softmax(h.flatten(2), -1), 53), b64(torch.cat([xy, s[..., None]], -1))
        E, asks = m.embed(f), []
        c = [(man[1] + man[3]) / 2, (man[2] + man[4]) / 2]
        for kind in ('point', 'box', 'both'):
            pos, neg, bxq = torch.zeros(1, 3, 2), torch.zeros(1, 3, 2), torch.tensor([r['man'] if kind == 'box' else [0., 0., 96., 96.]])
            np_, nn_ = (0 if kind == 'box' else 1), (0 if kind != 'both' else 1)
            pos[0, 0] = torch.tensor([round(float(v), 3) for v in c]); neg[0, 0] = torch.tensor([round(float(man[1]) + 1, 3), round(float(man[2]) + 1, 3)])
            o, s = m.prompt(E, pos, torch.tensor([np_]), neg, torch.tensor([nn_]), bxq, torch.tensor([1.0 if kind == 'box' else 0.0]))
            asks.append({'kind': kind, 'add': pos[0, 0].tolist(), 'cut': neg[0, 0].tolist(), 'prob': thin(torch.sigmoid(o), 29), 'score': b64(torch.sigmoid(s))})
        r['asks'] = asks
        out.append(r)
    return out


def show(title, r):
    print('\n' + title)
    for k, v in r.items():
        print(' ', k, round(v, 4) if isinstance(v, float) else v, flush=True)


if __name__ == '__main__':
    torch.set_num_threads(2)
    folder, ckpt = sys.argv[1], sys.argv[2]
    net = Net(); net.load_state_dict(torch.load(ckpt, map_location='cpu')['model']); net.eval()
    flat = net.flat()
    out = ROOT / 'src/worlds/scene/weights'
    packed = {}
    for name, first in FILES.items():
        part = {k: v for k, v in split(flat).items() if k[0] in first}
        packed.update(save(part, out / f'{name}.json'))
    small = Flat(join(unpacked(packed)))
    data = Data(folder, 'test')
    fix = ROOT / 'tests/fixtures'
    fix.mkdir(exist_ok=True)
    (fix / 'scene-model.json').write_text(json.dumps(reference(small, data, [0, 1, 2, 3, 5, 8]), separators=(',', ':')))
    print('기준 출력', (fix / 'scene-model.json').stat().st_size // 1024, 'KB')
    if '--fast' not in sys.argv:
        heads = ['yolo', 'rcnn', 'unet', 'noskip', 'present', 'mask', 'pose', 'prompt']
        a = eval_all(Flat(flat), data, heads); show('시험 600장, 줄이기 전 (32비트)', a)
        b = eval_all(small, data, heads); show('시험 600장, 줄인 뒤 (8비트)', b)
        (pathlib.Path(ckpt).with_suffix('.scores.json')).write_text(json.dumps({'float': a, 'int8': b}, ensure_ascii=False))
