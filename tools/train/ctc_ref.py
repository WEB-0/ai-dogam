"""CTC 쪽의 점수를 PyTorch 의 ctc_loss 로 다시 잰다. tests/ctc.test.ts 가 읽는 tests/fixtures/ctc.json 을 만든다.

    python tools/train/ctc_ref.py

아무렇게나 만든 확률표에서 여러 낱말(같은 글자가 잇달은 것도)의 점수를 잰다. 화면에 나오는 확률표는 시험이 스스로 만들어 길을 모두 세어 견준다.
"""
import json, os
import torch, torch.nn.functional as F

LETTERS = '·defghilnoprstuwy'
TEXTS = ['', 'go', 'goo', 'stop', 'top', 'hello', 'helo', 'yes', 'right', 'ooo', 'p']

g, out = torch.Generator().manual_seed(7), []
for cells, sharp in ((6, 1.0), (10, 2.0), (18, 1.0), (18, 4.0)):
    z = (torch.randn(cells, len(LETTERS), generator=g, dtype=torch.float64) * sharp).round(decimals=3)
    lp = z.log_softmax(1)
    loss = [F.ctc_loss(lp[:, None], torch.tensor([[LETTERS.index(c) for c in t]], dtype=torch.long).reshape(1, -1), torch.tensor([cells]), torch.tensor([len(t)]), reduction='none').item() for t in TEXTS]
    out.append({'z': [[round(v, 3) for v in r] for r in z.tolist()], 'loss': [None if v == float('inf') else round(v, 10) for v in loss]})
path = os.path.join(os.path.dirname(__file__), '../../tests/fixtures/ctc.json')
json.dump({'letters': LETTERS, 'texts': TEXTS, 'tables': out}, open(path, 'w'), ensure_ascii=False)
print(torch.__version__, [r['loss'] for r in out])
