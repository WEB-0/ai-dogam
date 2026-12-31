"""이야기 GPT 를 반 층씩 읽은 값(로짓 렌즈)을 PyTorch 로 계산해 tests/transformer.ref.json 에 적는다. 부품을 끈 경우도 함께.

    python tools/train/transformer_ref.py          # 견줄 값을 적고, 화면의 문장들에서 무엇이 나오는지 찍는다
"""
import json, os, sys
import torch, torch.nn.functional as F
here = os.path.dirname(os.path.abspath(__file__)); os.chdir(here); sys.path.insert(0, here)
from story_gpt import read_gpt
V = json.load(open('../../src/worlds/story/vocab.json'))['pieces']; ID = {p: i for i, p in enumerate(V)}
D, H, L = 80, 4, 3; ALL = [(l, h) for l in range(L) for h in range(H)]
W = {k: v.detach() for k, v in read_gpt().state_dict().items()}


def enc(text):
    """맨 앞에 <시작> 을 붙이고, 어절마다 가장 긴 조각부터 뗀다 (여기 쓰는 문장에서는 tokens.ts 와 같다)"""
    out = [2]
    for w in text.split():
        i = 0
        while i < len(w):
            n = next(n for n in range(len(w) - i, 0, -1) if ('##' if i else '') + w[i:i + n] in ID); out.append(ID[('##' if i else '') + w[i:i + n]]); i += n
    return out


def norm(x, p): return F.layer_norm(x, (D,), W[p + '.weight'], W[p + '.bias'], 1e-5)
def lens(x): return (norm(x, 'ln') @ W['wte'].T).softmax(-1)


def run(ids, off=(), nocalc=()):
    """[읽기 전, 1층 어텐션 뒤, 1층 계산 뒤, …, 3층 계산 뒤] 의 [자리, d] 와 층마다의 주목 [머리, 보는, 보이는]"""
    n = len(ids); x = W['wte'][torch.tensor(ids)] + W['wpe'][:n]; steps, at = [x], []; mask = torch.full((n, n), float('-inf')).triu(1)
    for l in range(L):
        q, k, v = (norm(x, f'h.{l}.ln1') @ W[f'h.{l}.qkv.w'] + W[f'h.{l}.qkv.b']).split(D, -1); s = lambda t: t.view(n, H, D // H).transpose(0, 1)
        a = (s(q) @ s(k).transpose(1, 2) / (D // H) ** .5 + mask).softmax(-1); o = a @ s(v)
        for h in range(H):
            if (l, h) in off: o[h] = 0
        x = x + o.transpose(0, 1).reshape(n, D) @ W[f'h.{l}.out.w'] + W[f'h.{l}.out.b']; steps.append(x); at.append(a)
        if l not in nocalc: x = x + F.gelu(norm(x, f'h.{l}.ln2') @ W[f'h.{l}.up.w'] + W[f'h.{l}.up.b'], approximate='tanh') @ W[f'h.{l}.down.w'] + W[f'h.{l}.down.b']
        steps.append(x)
    return steps, at


if __name__ == '__main__':
    name = lambda i: V[i].replace('##', ''); out = []
    for text in ('서아는 쿠키를 너무 많이 먹었다. 밤이 되자', '민수는 떡을 너무 많이 먹었다. 밤이 되자', '서아는 빵을 샀다. 집에 와서'):
        ids = enc(text)
        for off, no in (((), ()), (((1, 3),), ()), (tuple(ALL), ()), ((), (0,)), (((0, 1), (2, 0)), (0, 2))):
            s, at = run(ids, off, no); rows = [lens(x[t]) for t in (len(ids) - 1, 3) for x in s]
            out.append(dict(text=text, off=off, no=no, top=[[[int(i), round(v, 5)] for v, i in zip(*map(torch.Tensor.tolist, p.topk(3)))] for p in rows], attn=[[round(v, 5) for v in at[l][h, -1].tolist()] for l, h in ALL]))
    json.dump(out, open('../../tests/transformer.ref.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    say = lambda ids, *a: ' '.join(f'{name(i)} {v:.3f}' for v, i in zip(*map(torch.Tensor.tolist, lens(run(ids, *a)[0][-1][-1]).topk(3))))
    keep = [x for x in ALL if x[0] and x != (1, 3)]
    for a in ('서아', '민수'):
        for form, foods in (('{0}는 {1} 너무 많이 먹었다. 밤이 되자', ('쿠키를', '떡을')), ('{0}는 {1} 샀다. 집에 와서', ('빵을', '떡을', '사과를', '귤을'))):
            for f in foods:
                ids = enc(form.format(a, f)); print(form.format(a, f), '|', ' > '.join(f'{name(p.argmax().item())} {p.max().item():.2f}' for p in (lens(x[-1]) for x in run(ids)[0])))
                print('    2.4 끄기', say(ids, [(1, 3)]), '| 2층 끄기', say(ids, ALL[4:8]), '| 2.4 만 남기고 2·3층 끄기', say(ids, keep), '| 2.4 하나만', say(ids, [x for x in ALL if x != (1, 3)]), '| 3층 끄기', say(ids, ALL[8:]))
                print('    모두 끄기', say(ids, ALL), '| 계산 1', say(ids, (), (0,)), '| 계산 2', say(ids, (), (1,)), '| 계산 3', say(ids, (), (2,)), '| 계산 2·3', say(ids, (), (1, 2)))
