"""브라우저 쪽 계산이 numpy, scipy, PyTorch 와 같은지 견줄 값을 tests/sound.ref.json 에 적는다. (검사: tests/sound.test.ts)

    python tools/train/sound_fixture.py src/worlds/sound tests/sound.ref.json <작업 폴더>
"""
import base64, json, sys
import numpy as np
import scipy.fft, scipy.signal
import torch
import sound_ctc, sound_seq, sound_wavenet
from export_weights import unpacked
from sound_data import WORDS, log_mel, mel_filter

r5 = lambda a: [float(f'{v:.6g}') for v in np.asarray(a, float).ravel()]


def clip(where, name):
    q = np.frombuffer(base64.b64decode(json.load(open(f'{where}/clips-{name[-1]}.json'))['sounds'][name[:-1]]), np.uint8)
    return sound_wavenet.decode(q).astype(np.float32)


def stft(x, win, hop, n):
    w = scipy.signal.get_window('hann', win)
    _, _, Z = scipy.signal.stft(x, window=w, nperseg=win, noverlap=win - hop, nfft=n, boundary='zeros', padded=True, detrend=False)
    return Z * w.sum()


def griffin(S, win, hop, n, length, iters):
    """그리핀-림을 numpy 로 따로 짠 것. 소리가 없는 상태(모든 위상 0)에서 시작한다"""
    w = scipy.signal.get_window('hann', win); T = S.shape[1]; x = np.zeros(length); pad = win // 2
    for _ in range(iters):
        p = np.pad(x, (pad, win + hop * T - length)); Z = np.stack([np.fft.rfft(p[t * hop:t * hop + win] * w, n) for t in range(T)], 1)
        a = np.abs(Z); Z = S * np.where(a > 1e-12, Z / np.maximum(a, 1e-300), 1)
        y, k = np.zeros(length + 2 * win + hop * T), np.zeros(length + 2 * win + hop * T)
        for t in range(T):
            y[t * hop:t * hop + win] += np.fft.irfft(Z[:, t], n)[:win] * w; k[t * hop:t * hop + win] += w * w
        y, k = y[pad:pad + length], k[pad:pad + length]; x = np.where(k > 1e-8, y / np.maximum(k, 1e-8), 0)
    return x


@torch.no_grad()
def main(where, out, work):
    x = clip(where, 'yes1'); S = np.abs(stft(x, 400, 160, 512)); B = np.abs(stft(x, 1024, 256, 1024)); at = [12, 25, 40]
    mel = np.log10(np.maximum(mel_filter() @ S[:, :100] ** 2, 1e-10)); mel = np.maximum(mel - mel.max() + 8, 0) / 8
    ref = {
        'stft': {'at': at, 'S': r5(S[:, at].T), 'wideAt': [10, 20], 'wide': r5(B[:, [10, 20]].T)},
        'filter': {'rows': r5(mel_filter().sum(1)), 'cols': r5(mel_filter().sum(0))},
        'mel': r5(mel[:, at].T), 'mfcc': r5(scipy.fft.dct(mel * 80 - 80, type=2, norm='ortho', axis=0)[:13, at].T),
        'griffin': r5(griffin(S[:, :100], 400, 160, 512, 16000, 4)[::101]),
        'mu': r5(sound_wavenet.encode(np.linspace(-1, 1, 41)))
    }
    tone = lambda rate, n: sum(np.sin(2 * np.pi * f * np.arange(n) / rate + f) for f in (310, 1250, 3300)) / 3
    ref['resample'] = {'down': r5(scipy.signal.resample(tone(48000, 48000), 16000)[4000:4060]), 'up': r5(scipy.signal.resample(tone(8000, 8000), 16000)[4000:4060])}

    names = ['yes1', 'no2', 'up3', 'down1', 'left2', 'right3', 'go1', 'stop2']; ref['names'] = names
    w = unpacked(json.load(open(f'{where}/ctc.json'))); m = log_mel(torch.tensor(np.stack([clip(where, n) for n in names])))
    P = sound_ctc.run_fused(w, m).softmax(1).transpose(1, 2); ref['ctc'] = [r5(p) for p in P]; ref['ctcText'] = sound_ctc.greedy(P.transpose(1, 2))
    ref['ctcLoss'] = [float(torch.nn.functional.ctc_loss(p.log()[:, None], torch.tensor([[sound_ctc.LETTERS.index(c) for c in n[:-1]]]), torch.tensor([50]), torch.tensor([len(n) - 1]), reduction='sum')) for p, n in zip(P, names)]
    net = sound_seq.Seq().put(unpacked(json.load(open(f'{where}/seq.json')))).eval(); ref['seq'] = []
    for b, n in zip(m, names):
        mem = net.encode(b[None])
        for j, lst in enumerate((sound_seq.WORDS, sound_seq.KOREAN)):
            ids = [sound_seq.WRITE + j] + sound_seq.code(lst[WORDS.index(n[:-1])])
            z = net.decode(mem, torch.tensor([ids]))[0].softmax(1)
            ref['seq'].append({'ids': ids, 'probs': r5(z), 'cross': r5(net.dec[-1].cross.seen[0].mean(0)[-1])})
    wj = json.load(open(f'{where}/wavenet.json')); W = sound_wavenet.Wave().put(unpacked(wj)); g = np.random.default_rng(5)
    q = torch.tensor(sound_wavenet.encode(np.fromfile(f'{work}/voice.f32', '<f4')[g.integers(0, 150000, 6)[:, None] + np.arange(300)])); c = torch.arange(6)[:, None].repeat(1, 300) % 5
    ref['wave'] = [{'q': a.tolist(), 'cond': int(b[0]), 'probs': r5(p[:, -1].softmax(0))} for a, b, p in zip(q, c, W(q, c))]
    json.dump(ref, open(out, 'w'), separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    torch.set_num_threads(1)
    main(*sys.argv[1:4])
