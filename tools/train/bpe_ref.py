"""BPE 시험의 기준값: 같은 이야기 200편으로 Hugging Face tokenizers 의 BpeTrainer 가 합친 차례와 횟수, 새 낱말을 자른 결과.

    PYTHONPATH=<tokenizers 를 푼 폴더> python tools/train/bpe_ref.py     → tests/bpe.ref.json

실제 GPT 토크나이저의 조각 수(REAL)는 npm 의 gpt-tokenizer 4.1.2 로 쟀고, r50k_base 는 GPT-2 의 어휘를 담은 gpt-3-encoder 1.1.4 로도 같은 값을 얻었다.
"""
import collections, json, pathlib, re
from tokenizers import Tokenizer, models, pre_tokenizers, trainers

ROOT = pathlib.Path(__file__).resolve().parents[2]
TEXT = [r[3] for r in json.loads(re.search(r'const RAW[^=]*= (\[.*?\n\])', (ROOT / 'src/worlds/story/corpus.ts').read_text(), re.S).group(1))]
WORDS = collections.Counter(w for t in TEXT for w in re.findall(r'[^\s.,!?]+|[.,!?]+', t))
NEW = '펭귄이 냉장고 우산도 우산처럼 할머니께서 티라노사우루스가 umbrella 도윤이는 놀이터에서'.split()
STEPS = 600
OUT = {'words': len(WORDS), 'tokens': sum(WORDS.values())}
for unit in ('char', 'byte'):
    # 바이트는 번호 차례를 그대로 지키는 다른 글자 256개로 바꿔 넣는다
    up = (lambda w: w) if unit == 'char' else (lambda w: ''.join(chr(0x4E00 + b) for b in w.encode()))
    down = (lambda p: p) if unit == 'char' else (lambda p: ''.join(f'{ord(c) - 0x4E00:02X}' for c in p))
    tok = Tokenizer(models.BPE()); tok.pre_tokenizer = pre_tokenizers.WhitespaceSplit()
    size = len({c for w in WORDS for c in up(w)})
    tok.train_from_iterator([' '.join(up(w) for w in WORDS.elements())], trainers.BpeTrainer(vocab_size=size + STEPS, min_frequency=0, show_progress=False, special_tokens=[]))
    merges = json.loads(tok.to_str())['model']['merges']; merges = [m.split(' ') if isinstance(m, str) else m for m in merges]
    OUT[unit] = {'alphabet': size, 'merges': [[down(a), down(b)] for a, b in merges], 'cut': {w: [down(p) for p in tok.encode(up(w)).tokens] for w in [*NEW, *list(WORDS)[::23]] if set(up(w)) <= {c for x in WORDS for c in up(x)}},
                 'total': sum(len(tok.encode(up(w)).tokens) * n for w, n in WORDS.items())}
(ROOT / 'tests/bpe.ref.json').write_text(json.dumps(OUT, ensure_ascii=False, separators=(',', ':')))
print({u: (OUT[u]['alphabet'], len(OUT[u]['merges']), OUT[u]['total'], OUT[u]['merges'][:6]) for u in ('char', 'byte')})
