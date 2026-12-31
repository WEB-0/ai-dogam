"""CNN 편의 주장 확인: 같은 네 층짜리 합성곱에서 마지막 평균만 빼고 자리를 남기면(펼쳐서 곧장 점수로) 가운데 그림만 배웠을 때 얼마나 떨어지나
    python tools/train/cnn_flat.py <mnist.npz>      # 결과는 src/sims/cnn/algo.ts 의 주석에 적었다
"""
import sys, time
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F
import mobilenet as mb
from digits import move, read
torch.set_num_threads(1)
class Flat(mb.Reader):
    def __init__(s):
        super().__init__(False); s.fc = nn.Linear(32 * 7 * 7, 10)
    def layers(s, x):
        out = [s.first(x)]
        for b in s.body: out.append(b(out[-1]))
        return out, s.fc(out[-1].flatten(1))
x, y, xs, ys = read(sys.argv[1])
Y, Xs, Ys = torch.tensor(y), torch.tensor(xs)[:, None], torch.tensor(ys)
for seed in (0, 1):
    torch.manual_seed(seed); m, g = Flat(), torch.Generator().manual_seed(1000 + seed)
    opt = torch.optim.AdamW(m.parameters(), lr=mb.LR, weight_decay=1e-3); n, t0 = len(Y) // mb.BATCH, time.time()
    sch = torch.optim.lr_scheduler.OneCycleLR(opt, mb.LR, total_steps=mb.EPOCHS * n, pct_start=.2, final_div_factor=100)
    for ep in range(mb.EPOCHS):
        p = torch.randperm(len(Y), generator=g)
        for i in range(n):
            j = np.sort(p[i * mb.BATCH:(i + 1) * mb.BATCH].numpy()); q = torch.tensor(x[j])[:, None].float() / 255
            loss = F.cross_entropy(m(q), Y[j]); opt.zero_grad(); loss.backward(); opt.step(); sch.step()
        print('바퀴', ep + 1, round(time.time() - t0), '초', flush=True)
    m.eval(); print('자리를 남긴 네 층 CNN, 씨앗', seed, [round((mb.right(m, move(Xs, d), Ys) + mb.right(m, move(Xs, -d), Ys)) / 2, 4) for d in range(9)], flush=True)
