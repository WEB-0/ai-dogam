"""한 글자씩 이어 쓰는 것을 PyTorch 로 따로 해 본다. tests/whisper.test.ts 가 읽는 tests/fixtures/whisper.json 을 만든다.

    python tools/train/whisper_ref.py

녹음과 종소리에 잡음을 섞고(식으로 정해 두어 양쪽에서 똑같이 만든다), 시킨 일과 미리 놓은 글자를 바꾸어 가며 쓴다.
"""
import json, os, sys
import numpy as np
import torch
from export_weights import unpacked
from sound_data import log_mel
from sound_fixture import clip
from sound_seq import TOKENS, Seq

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'); SOUND = f'{ROOT}/src/worlds/sound'
r6 = lambda a: [float(f'{v:.6g}') for v in np.asarray(a, float).ravel()]
CASES = [(c, t, k, []) for c, ts in (('stop1', (0, 1, 2)), ('no1', (0, 1)), ('no2', (0, 0.5)), ('right3', (0, 3)), ('bell', (0, 0.5))) for t in ts for k in ('받아쓰기', '한국어로')]
CASES += [('stop1', 0, '받아쓰기', ['l']), ('stop1', 2, '받아쓰기', ['l']), ('no2', 0, '받아쓰기', ['d']), ('bell', 0, '받아쓰기', ['s']), ('bell', 0, '받아쓰기', ['y']), ('right3', 0, '받아쓰기', [None, 'e']), ('no1', 0, '한국어로', ['위'])]


def bell(hz=440, n=16000):
    """src/worlds/sound/synth.ts 의 종소리를 numpy 로"""
    part = [(0.5, 0.5, 0.9), (1, 1, 0.55), (1.2, 0.8, 0.5), (1.5, 0.35, 0.35), (2, 0.9, 0.38), (2.66, 0.45, 0.22), (3.01, 0.4, 0.18), (4.16, 0.3, 0.12), (5.43, 0.22, 0.08), (6.8, 0.15, 0.06)]
    t = np.arange(n) / 16000
    x = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * k * hz * t) for k, a, d in part) * np.minimum(1, t / 0.002)
    x[-800:] *= np.arange(799, -1, -1) / 800
    return x * 0.8 / np.abs(x).max()


def hiss(x, times):
    """잡음 대신 쓰는 식: 떨림이 점점 빨라지는 물결을 띄엄띄엄 읽은 것"""
    i = np.arange(len(x), dtype=np.float64); n = np.sin(0.37 * i * i + i)
    return x + times * np.sqrt(np.mean(np.asarray(x, np.float64) ** 2) / np.mean(n * n)) * n


@torch.no_grad()
def main():
    net = Seq().put(unpacked(json.load(open(f'{SOUND}/seq.json')))).eval(); out = []
    for name, times, task, own in CASES:
        x = hiss(bell() if name == 'bell' else clip(SOUND, name), times).astype(np.float32)
        mem = net.encode(log_mel(torch.tensor(x)[None])); ids, p, first = [TOKENS.index(f'<{task}>')], [], None
        while len(p) < 7:
            z = net.decode(mem, torch.tensor([ids]))[0, -1].softmax(0); i = len(p)
            if first is None:
                first = (z.numpy(), net.dec[-1].cross.seen[0].mean(0)[-1].numpy())
            k = TOKENS.index(own[i]) if i < len(own) and own[i] else int(z.argmax()); p.append(float(z[k])); ids.append(k)
            if not k:
                break
        out.append({'clip': name, 'times': times, 'task': task, 'own': own, 'ids': ids[1:], 'p': r6(p), 'probs': r6(first[0]), 'cross': r6(first[1])})
        print(f'{name:7s}{times:<5}{task} {own!s:14s}', ''.join(TOKENS[k] for k in ids[1:] if k), [round(v, 2) for v in p])
    json.dump({'tokens': TOKENS, 'cases': out}, open(f'{ROOT}/tests/fixtures/whisper.json', 'w'), separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    torch.set_num_threads(1)
    sys.exit(main())
