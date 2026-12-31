"""동적 시간 워핑 편의 계산이 dtw-python 과 같은지 견줄 값을 tests/fixtures/dtw.json 에 적는다. (검사: tests/dtw.test.ts)

    pip install dtw-python==1.9.0
    OMP_NUM_THREADS=1 python tools/train/dtw_ref.py src/worlds/sound tests/fixtures/dtw.json <Speech Commands 를 푼 폴더> <dtw_rates.mts 가 고른 녹음을 적은 파일>

말이 시작하는 때와 높낮이 20칸의 진하기는 algo.ts 와 dsp.ts 를 보지 않고 여기서 NumPy 로 따로 셈한다. 길 찾기는 dtw-python 에 맡긴다(symmetric1, sakoechiba 창).
  start   낱말 녹음 24개에서 말이 시작하는 칸(0.01초)
  shade   빠른 yes 와 느린 yes 의 진하기. 세로줄마다 20칸, 0…100
  pairs   묻는 사람과 본보기를 말한 사람마다, 허용할 시간 차이(칸)마다 낱말 여덟 × 여덟의 거리. 차례는 [묻는 낱말][본보기]
  path    느린 yes 와 빠른 yes 를 0.3초까지 허용해 이은 길의 값
  few     앞의 24명이 저마다 느리게 말한 여덟 낱말을, 본인이 빠르게 말한 것(same)과 다음 사람이 빠르게 말한 것(other)에서 찾아 맞힌 수
"""
import base64, json, sys
import numpy as np
from dtw import dtw, symmetric1
from sound_data import mel_filter, one_second, read_wav

WORDS = ['yes', 'no', 'up', 'down', 'left', 'right', 'go', 'stop']
N, BANDS, FEW, HOME = 40, 20, 24, 15
SOUND, OUT, FULL, LIST = sys.argv[1:5]
HANN, MEL = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(400) / 400), mel_filter(BANDS)


def power(x):
    """0.025초 창을 0.01초씩 옮기며 잰 높이마다의 세기 [100, 257]"""
    pad = np.r_[np.zeros(200), x, np.zeros(200)]
    return np.abs(np.fft.rfft(np.stack([pad[t * 160:t * 160 + 400] * HANN for t in range(100)]), 512)) ** 2


def start(p):
    """가장 큰 소리에서 앞으로 가며, 0.18초 안쪽의 틈은 건너뛰고 이어진 데까지"""
    e = 10 * np.log10(1e-9 + p[:, 3:].sum(1))
    top, floor = e.max(), np.sort(e)[10]
    cut, a, gap = max(top - 35, floor + 0.35 * (top - floor)), int(e.argmax()), 0
    for t in range(a, -1, -1):
        if e[t] > cut:
            a, gap = t, 0
        else:
            gap += 1
            if gap > 18:
                break
    return max(0, a - 1)


def shade(x):
    p = power(x)
    m = np.log10(np.maximum(p @ MEL.T, 1e-10))
    m = np.maximum(0, m - m.max() + 8) / 8
    a = start(p)
    m = np.vstack([m[a:a + 2 * N], np.zeros((2 * N, BANDS))])[:2 * N].reshape(N, 2, BANDS).mean(1)
    return a, np.floor(100 * np.maximum(0, (m * 80 - 20) / 60) + 0.5)


table = lambda a, b: np.abs(a[:, None] - b[None]).sum(2)


def match(c, r, whole=False):
    # 두 소리의 길이가 같으므로 창의 너비가 곧 허용할 칸 수다
    q = dtw(c, step_pattern=symmetric1, window_type='sakoechiba', window_args={'window_size': r}, distance_only=not whole)
    return q if whole else int(q.distance)


clips = {}
for who in (1, 2, 3):
    for w, s in json.load(open(f'{SOUND}/clips-{who}.json'))['sounds'].items():
        f = 2 * np.frombuffer(base64.b64decode(s), np.uint8).astype(float) / 255 - 1
        clips[f'{w}{who}'] = shade(np.sign(f) * (256 ** np.abs(f) - 1) / 255)

pairs = {f'{ask}{book}': {str(r): [[match(table(clips[f'{v}{book}'][1], clips[f'{w}{ask}'][1]), r) for v in WORDS] for w in WORDS] for r in (0, 4, 7, 10, HOME, 20, N)} for ask, book in ((3, 1), (2, 3))}
c = table(clips['yes1'][1], clips['yes3'][1])
way = match(c, HOME, True)
assert abs(c[way.index1, way.index2].sum() - way.distance) < 1e-9 and np.abs(way.index1 - way.index2).max() <= HOME

people = json.load(open(LIST))
take = lambda f: shade(one_second(read_wav(f'{FULL}/{f}')) / 32768)[1]
fast = [[take(f) for f, _ in p['fast']] for p in people[:FEW + 1]]
slow = [[take(f) for f, _ in p['slow']] for p in people[:FEW]]
few = {k: {str(r): sum(int(np.argmin([match(table(t, q), r) for t in fast[i + d]]) == w) for i in range(FEW) for w, q in enumerate(slow[i])) for r in (0, HOME, N)} for d, k in enumerate(('same', 'other'))}
json.dump({'start': {k: v[0] for k, v in clips.items()}, 'shade': {k: clips[k][1].astype(int).tolist() for k in ('yes1', 'yes3')}, 'pairs': pairs, 'path': int(way.distance), 'few': few}, open(OUT, 'w'), separators=(',', ':'))
print({k: v[0] for k, v in clips.items()}, few, int(way.distance), len(way.index1))
