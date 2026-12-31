"""빔 서치 시험의 기준값. AllenNLP 2.10.1 의 BeamSearch 가 이야기 GPT 로 찾은 문장들을 tests/beam-search.ref.json 에 쓴다.

    pip download allennlp==2.10.1 --no-deps 로 받은 whl 에서 allennlp/nn/beam_search.py 만 꺼내 둔 폴더를 주면 된다
    python tools/train/beam_ref.py <폴더>
"""
import json, sys, types
from pathlib import Path
import torch
sys.path.insert(0, str(Path(__file__).parent))
from story_gpt import BOS, EOS, MASK, PAD, UNK, Tokenizer, read_gpt


class Registrable:                                             # beam_search.py 가 부르는 나머지 AllenNLP 부품의 빈 껍데기
    @classmethod
    def register(cls, *a, **k): return lambda c: c
def stub(name, **k): m = types.ModuleType(name); m.__dict__.update(k); sys.modules[name] = m
stub('allennlp'); stub('allennlp.common', Lazy=type('Lazy', (), {'__class_getitem__': classmethod(lambda c, _: c)}), Registrable=Registrable); stub('allennlp.common.checks', ConfigurationError=ValueError)
stub('allennlp.data', Vocabulary=object); stub('allennlp.nn'); stub('allennlp.nn.util', min_value_of_dtype=lambda t: torch.finfo(t).min)
sys.path.insert(0, sys.argv[1])
from beam_search import BeamSearch

m = read_gpt().double(); tok = Tokenizer.read(); DOT = tok.id['##.']
PROMPTS = ['할아버지의 생신이 다가왔다. 지민이는 선물로', '숲에 거북이 한 마리가 살았다. 어느 날', '지우는', '오늘은 할머니의 생신이었다.', '오늘은 동생의 생일이었다. 서연이는', '강아지는', '할머니는', '비가 온 뒤에']
out = []
with torch.no_grad():
    for text in PROMPTS:
        head = torch.tensor([BOS, *tok.encode(text)])
        def step(last, state):                                 # 지금까지 이은 조각을 state 에 담아 다닌다
            ids = torch.cat([state['ids'], last[:, None]], 1); full = torch.cat([head.expand(len(ids), -1), ids[:, 1:]], 1)
            z = m(full)[:, -1]; z[:, [PAD, UNK, BOS, MASK]] = -torch.inf
            return z.log_softmax(-1), {'ids': ids}
        for width in (1, 2, 3, 4, 5, 8):
            ids, lp = BeamSearch(end_index=DOT, max_steps=24, beam_size=width, per_node_beam_size=width).search(torch.tensor([0]), {'ids': torch.zeros(1, 0, dtype=torch.long)}, step)
            out.append(dict(text=text, width=width, found=[[[k for i, k in enumerate(r) if i == 0 or r[i - 1] != DOT], round(p, 7)] for r, p in zip(ids[0].tolist(), lp[0].tolist())]))
f = Path(__file__).resolve().parents[2] / 'tests/beam-search.ref.json'; f.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':'))); print(len(out), f.stat().st_size, 'B'); print(out[1])
