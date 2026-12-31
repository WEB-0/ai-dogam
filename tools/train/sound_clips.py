"""화면에서 들려줄 녹음 24개(세 사람 × 여덟 낱말)를 골라 src/worlds/sound/clips-1.json … clips-3.json 을 만든다.

    python tools/train/sound_clips.py <푼 폴더> src/worlds/sound

세 사람은 모두 시험 자료에 든 사람이다(모델이 학습할 때 들은 적이 없다).
사람과 낱말마다 여러 번 녹음한 것 가운데, 찌그러지지 않고 배경이 가장 조용하고 말이 1초 안에 다 들어온 것을 고른다.
자료: Speech Commands v0.02 (Pete Warden, Google, CC BY 4.0). 바꾼 점: 크기를 맞추고 8비트 μ-law 로 줄였다.
"""
import base64, json, os, sys
import numpy as np
from sound_data import HOP, NFFT, RATE, WIN, WORDS, read_wav, split_of

SPEAKERS = ['837a0f64', '692a88e6', 'b49caed3']  # 짧고 빠르게 말하는 사람, 목소리가 높은 사람, 길고 느리게 말하는 사람


def quality(x):
    """(쓸 만한가, 가장 큰 소리와 배경의 차이 dB, 말이 있는 구간)"""
    x = x.astype(np.float64) / 32768
    p = np.pad(x, (WIN // 2, WIN)); w = np.hanning(WIN + 1)[:-1]
    e = np.abs(np.fft.rfft(np.stack([p[i * HOP:i * HOP + WIN] * w for i in range(RATE // HOP)]), NFFT)) ** 2
    e = 10 * np.log10(e[:, 3:].sum(1) + 1e-9); top, floor = e.max(), np.percentile(e, 10)
    on = np.where(e > max(top - 30, floor + 0.35 * (top - floor)))[0]
    ok = (np.abs(x) > 0.985).sum() == 0 and on[0] >= 6 and on[-1] <= 93 and np.abs(x).max() > 0.08
    return ok, top - floor, (int(on[0]), int(on[-1]))


def mu_law(x):
    f = np.sign(x) * np.log1p(255 * np.minimum(1, np.abs(x))) / np.log(256)
    return np.floor((f + 1) / 2 * 255 + 0.5).astype(np.uint8)


def level(x, span):
    """말이 있는 곳의 평균 세기를 맞추되 넘치지 않게"""
    x = x.astype(np.float64) / 32768
    x = x - x.mean()
    s = x[span[0] * HOP:span[1] * HOP]
    return x * min(0.12 / np.sqrt(np.mean(s ** 2)), 0.92 / np.abs(x).max())


if __name__ == '__main__':
    root, out = sys.argv[1:3]
    for k, who in enumerate(SPEAKERS, 1):
        got, note = {}, []
        for w in WORDS:
            best = None
            for f in sorted(os.listdir(f'{root}/{w}')):
                if not f.startswith(who):
                    continue
                assert split_of(f) == 'test'
                x = read_wav(f'{root}/{w}/{f}')
                if len(x) != RATE:
                    continue
                ok, snr, span = quality(x)
                if ok and (best is None or snr > best[0]):
                    best = (snr, f, span, x)
            snr, f, span, x = best
            got[w] = base64.b64encode(mu_law(level(x, span)).tobytes()).decode(); note.append(f'{w}/{f}')
            print(f'{k} {w:6s} {f}  {snr:.0f}dB  {span[0] * 10}~{span[1] * 10}ms')
        p = f'{out}/clips-{k}.json'
        json.dump({'source': 'Speech Commands v0.02 (Pete Warden, Google, CC BY 4.0)', 'files': note, 'sounds': got}, open(p, 'w'), separators=(',', ':'))
        print(p, os.path.getsize(p) // 1024, 'KB')
