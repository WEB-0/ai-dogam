"""스펙트로그램 편의 계산이 SciPy 와 같은지 견줄 값을 tests/fixtures/spectrogram.json 에 적는다. (검사: tests/spectrogram.test.ts)

    python tools/train/spectrogram_ref.py src/worlds/sound tests/fixtures/spectrogram.json

두 음이 섞인 소리는 algo.ts 의 duet 과 같은 식으로 여기서 따로 만들고, ‘yes’는 clips-2.json 의 녹음을 풀어 쓴다.
세기는 순음의 크기로 맞춘다: 4 |STFT| / 창의 길이.
"""
import base64, json, sys
import numpy as np
import scipy.signal

RATE, SIZES = 16000, [64, 128, 256, 512, 1024, 2048, 4096]


def duet():
    t = np.arange(RATE) / RATE
    up = lambda u, d, r: np.clip(np.minimum(u, d - u) / r, 0, 1)
    beeps = sum(up(t - a, b - a, 0.003) for a, b in [(0.28, 0.49), (0.51, 0.72)])
    return 0.45 * up(t, 1, 0.01) * np.sin(2 * np.pi * 440 * t) + 0.4 * beeps * np.sin(2 * np.pi * 1250 * t)


def yes(where):
    q = np.frombuffer(base64.b64decode(json.load(open(f'{where}/clips-2.json'))['sounds']['yes']), np.uint8)
    f = 2 * q.astype(float) / 255 - 1
    return np.sign(f) * (256 ** np.abs(f) - 1) / 255


out = {}
for name, x in [('duet', duet()), ('yes', yes(sys.argv[1]))]:
    out[name] = []
    for win in SIZES:
        hop, n = 32 if win <= 128 else max(64, win // 16), max(1024, 2 * win)
        w = scipy.signal.get_window('hann', win)
        _, _, Z = scipy.signal.stft(x, window=w, nperseg=win, noverlap=win - hop, nfft=n, boundary='zeros', padded=True, detrend=False)
        S = 4 * np.abs(Z * w.sum()).T[:RATE // hop + 1] / win
        at, k = [round(s * RATE / hop) for s in (0.02, 0.22, 0.39, 0.5)] + [len(S) - 1], np.linspace(0, n // 4, 25).astype(int)
        out[name].append({'win': win, 'hop': hop, 'nfft': n, 'frames': len(S), 'sum': float(S.sum()), 'max': float(S.max()), 'at': at, 'k': k.tolist(), 'S': [[float(f'{v:.6g}') for v in S[t, k]] for t in at]})
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
