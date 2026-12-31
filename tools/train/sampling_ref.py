"""샘플링 시험의 기준값. 허깅페이스 transformers 의 온도·톱케이·톱피 거르개가 내는 확률을 tests/sampling.ref.json 에 쓴다.

    PYTHONPATH=<transformers 4.51.3 을 풀어 둔 폴더> python tools/train/sampling_ref.py
"""
import json
from pathlib import Path
import numpy as np, torch
from transformers.generation.logits_process import TemperatureLogitsWarper, TopKLogitsWarper, TopPLogitsWarper

r = np.random.default_rng(159); out = []
for spread in (.6, 1.5, 4.):                                  # 고른 자리, 보통 자리, 확신하는 자리
    z = np.round(r.normal(0, spread, 60), 7)   # 동점이 k번째에 걸리면 transformers 는 모두 남기므로, 동점이 없게 자리를 넉넉히 둔다
    assert len(set(z)) == 60
    for T in (.3, .7, 1., 1.5, 2.):
        for k, p in ((0, 1.), (1, 1.), (5, 1.), (20, 1.), (0, .1), (0, .5), (0, .9), (0, .95), (10, .8)):
            s = TemperatureLogitsWarper(T)(None, torch.tensor(z[None], dtype=torch.float64)) if T != 1 else torch.tensor(z[None], dtype=torch.float64)
            if k: s = TopKLogitsWarper(k)(None, s)
            if p < 1: s = TopPLogitsWarper(p)(None, s)
            q = s.softmax(-1)[0]; out.append(dict(z=len(out) // 45, T=T, k=k, p=p, n=int((q > 0).sum()), q=[round(v, 9) for v in q.sort(descending=True).values[:6].tolist()]))
    out[-1]['scores'] = z.tolist()
f = Path(__file__).resolve().parents[2] / 'tests/sampling.ref.json'; f.write_text(json.dumps(out, separators=(',', ':'))); print(len(out), f.stat().st_size, 'B', out[4])
