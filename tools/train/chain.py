"""사고의 사슬: 같은 셈 문제를 '답만 적기'와 '풀이를 적고 답 적기'로 따로 배운 똑같은 크기의 작은 GPT 두 개.

    CHAIN_OUT=<폴더> python tools/train/chain.py train 3000      # 두 모델을 같은 문제로 나란히 학습. 절반을 지나면 250걸음마다 재고 chain-<걸음>.pt 로 남긴다
    CHAIN_OUT=<폴더> python tools/train/chain.py export 2250     # 고른 걸음의 가중치를 src/sims/chain-of-thought/{chain,direct}.json 으로, 견줄 값을 tests/chain-of-thought.ref.json 으로

문제는 이야기 한 토막이다: 상자 3개에 사과가 4개씩 들어 있다. 친구 2명에게 3개씩 주었다. 6개를 더 샀다. 이제 사과는 몇 개일까?
걸음 수는 셈을 몇 번 해야 하는가이다 (위는 3×4, 2×3, 빼기, 더하기로 네 걸음). 곱셈은 곱해서 풀기도 하고 여러 번 더하거나 빼서 풀기도 한다.
셈과 상관없는 숫자가 든 문장(big, own)은 배울 때는 한 번도 나오지 않는다. 시험할 때만 끼워 본다.
"""
import json, os, pathlib, random, sys, time, zlib
import numpy as np, torch, torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from export_weights import save, unpacked
from story_gpt import GPT

OUT = pathlib.Path(os.environ.get('CHAIN_OUT', '.')); SIM = pathlib.Path(__file__).resolve().parents[2] / 'src/sims/chain-of-thought'
SIZE = dict(d=56, layers=2, heads=4); CTX = 96; TOP = 80; OTHER = .35
# 낱말마다 [이/가, 을/를, 은/는]
THINGS = {'사과': '가를는', '귤': '이을은', '딸기': '가를는', '밤': '이을은', '감자': '가를는', '토마토': '가를는'}
# 문장의 틀. {}는 숫자 자리, @가 @를 @는 은 세는 것. 같은 갈래의 틀은 뜻이 같다
FORMS = {
    'have': [('바구니에 @가 {} 개 들어 있다 .', 'a'), ('@를 {} 개 샀다 .', 'a')],
    'boxes': [('상자 {} 개에 @가 {} 개씩 들어 있다 .', 'ab'), ('@를 {} 개씩 상자 {} 개에 담았다 .', 'ba')],
    'less': [('{} 개를 먹었다 .', 'a'), ('동생에게 {} 개를 주었다 .', 'a'), ('{} 개는 썩어서 버렸다 .', 'a')],
    'more': [('{} 개를 더 샀다 .', 'a'), ('친구가 {} 개를 더 주었다 .', 'a')],
    'share': [('친구 {} 명에게 {} 개씩 주었다 .', 'ab')],
    'bags': [('{} 개씩 든 봉지를 {} 개 더 샀다 .', 'ba')],
    'big': [('그중 {} 개는 아주 크다 .', 'a')],
    'own': [('친구는 따로 {} 개를 더 샀다 .', 'a')],
    'ask': [('이제 @는 몇 개일까 ?', '')],
}
GLUED = ['썩어서 버렸다', '들어 있다', '몇 개일까', '더 샀다', '더 주었다', '든 봉지를', '아주 크다']   # 한 조각으로 다루는 말
SPECIAL = ['<빈칸>', '<시작>', '<끝>', '답', '×', '+', '−', '=']
PAD, BOS, EOS, ANS, MUL, ADD, SUB, EQ = range(8)


def cut(form):
    for i, g in enumerate(GLUED): form = form.replace(g, g.replace(' ', '_'))
    return [w.replace('_', ' ') for w in form.split()]


def words():
    out = []
    for forms in FORMS.values():
        for f, _ in forms:
            for w in cut(f):
                for x, js in THINGS.items():
                    q = x + js['가를는'.index(w[1])] if w[0] == '@' else w
                    if q != '{}' and q not in out: out.append(q)
    return out


VOCAB = SPECIAL + words() + [str(i) for i in range(100)]
ID = {w: i for i, w in enumerate(VOCAB)}; NUM = ID['0']


def problem(r, steps, trap=False):
    """steps 걸음짜리 문제. [(갈래, 틀 번호, (숫자…)), …] 와 세는 것"""
    while True:
        S, n, total = [], 0, 0
        def add(kind, *v): S.append((kind, r.randrange(len(FORMS[kind])), v))
        if steps == 1 and r.random() < .5 or steps > 1 and r.random() < .6:
            a, b = r.randint(2, 6), r.randint(2, 9); add('boxes', a, b); n = 1; total = a * b
        else: total = r.randint(4, 30); add('have', total)
        while n < steps:
            kinds = ['less', 'more'] + (['share', 'bags'] if steps - n >= 2 else [])
            k = r.choice(kinds)
            if k in ('less', 'more'):
                a = r.randint(1, 9); add(k, a); total += a if k == 'more' else -a; n += 1
            else:
                a, b = r.randint(2, 4), r.randint(2, 6); add(k, a, b); total += a * b if k == 'bags' else -a * b; n += 2
            if not 0 < total <= TOP: break
        if n == steps and 0 < total <= TOP and (steps > 1 or len(S) < 3):
            if trap: k = r.choice(['big', 'own']); S.insert(r.randint(1, len(S)), (k, 0, (r.randint(2, 9),)))
            return S, r.choice(list(THINGS))


def ask(S, x):
    """문제를 조각 번호로"""
    js, out = THINGS[x], [BOS]
    for kind, i, v in [*S, ('ask', 0, ())]:
        f, order = FORMS[kind][i]; v = iter([v['ab'.index(c)] for c in order])
        for w in cut(f): out.append(NUM + next(v) if w == '{}' else ID[x + js['가를는'.index(w[1])] if w[0] == '@' else w])
    return out


def solve(S, r=None):
    """풀이 하나: [(왼쪽 수, 셈, 오른쪽 수, 결과), …]. r 을 주면 곱셈 대신 여러 번 더하거나 빼는 풀이를 섞는다"""
    out, total = [], 0
    def do(a, op, b): c = {MUL: a * b, ADD: a + b, SUB: a - b}[op]; out.append((a, op, b, c)); return c
    for kind, _, v in S:
        other = r is not None and len(v) == 2 and v[0] <= 3 and r.random() < OTHER
        if kind == 'have': total = v[0]
        elif kind == 'boxes':
            if other:
                total = v[1]
                for _ in range(v[0] - 1): total = do(total, ADD, v[1])
            else: total = do(v[0], MUL, v[1])
        elif kind in ('less', 'more'): total = do(total, SUB if kind == 'less' else ADD, v[0])
        elif kind in ('share', 'bags'):
            op = SUB if kind == 'share' else ADD
            if other:
                for _ in range(v[0]): total = do(total, op, v[1])
            else: c = do(v[0], MUL, v[1]); total = do(total, op, c)
    return out, total


def write(chain, total): return [t for a, op, b, c in chain for t in (NUM + a, op, NUM + b, EQ, NUM + c)] + [ANS, NUM + total, EOS]
def held(q): return zlib.crc32(bytes(str(q), 'utf8')) % 20 == 0          # 스무 문제 가운데 하나는 배우지 않고 시험에만 쓴다


def fresh(r, steps, test=False, trap=False):
    while True:
        S, x = problem(r, steps, trap); q = ask(S, x)
        if held(q) == test: return S, x, q


def batch(rows):
    """rows 는 (문제, 이어 쓸 것). 이어 쓸 것에서만 배운다"""
    n = max(len(q) + len(a) for q, a in rows) - 1; x = np.zeros((len(rows), n), np.int64); y = np.zeros((len(rows), n), np.int64)
    for i, (q, a) in enumerate(rows): w = q + a; x[i, :len(w) - 1] = w[:-1]; y[i, len(q) - 1:len(w) - 1] = a
    return torch.from_numpy(x), torch.from_numpy(y)


@torch.no_grad()
def answers(m, qs, T=1., most=52, g=None):
    """문제마다 한 번씩 이어 쓰고 답을 읽는다. 답을 적지 못하면 -1. 길이가 같은 문제끼리 묶어 돌린다"""
    m.eval(); got = [-1] * len(qs); text = [None] * len(qs); by = {}
    for i, q in enumerate(qs): by.setdefault(len(q), []).append(i)
    for n, at in by.items():
        w = torch.tensor([qs[i] for i in at]); live = torch.ones(len(at), dtype=torch.bool)
        while w.shape[1] < min(CTX, n + most) and live.any():
            z = m(w)[:, -1]; k = z.argmax(-1) if T == 0 else torch.multinomial((z / T).softmax(-1), 1, generator=g)[:, 0]
            w = torch.cat([w, torch.where(live, k, PAD)[:, None]], 1); live &= k != EOS
        for i, row in zip(at, w[:, n:].tolist()):
            text[i] = row
            if ANS in row and row.index(ANS) + 1 < len(row): v = row[row.index(ANS) + 1] - NUM; got[i] = v if v >= 0 else -1
    return got, text


if __name__ == '__main__':
    torch.set_num_threads(1); what, N = sys.argv[1], int(sys.argv[2])
    if what == 'train':
        r = random.Random(161); torch.manual_seed(161); names = ('direct', 'chain'); M = {k: GPT(len(VOCAB), **SIZE, ctx=CTX) for k in names}
        lr = 4e-3; opt = {k: torch.optim.AdamW(M[k].parameters(), lr=lr, betas=(.9, .98), weight_decay=.01) for k in names}
        print(len(VOCAB), '조각', sum(p.numel() for p in M['chain'].parameters()), '개', flush=True)
        t0, seen = time.time(), {k: [] for k in names}; tests = {n: [fresh(random.Random(n * 1000 + i), n, True, False) for i in range(150)] for n in range(1, 6)}
        for i in range(1, N + 1):
            n = r.randint(1, 5); P = [fresh(r, n) for _ in range(64)]
            for k in names:
                rows = [(q, write(*solve(S, r)) if k == 'chain' else write([], solve(S)[1])) for S, _, q in P]
                M[k].train(); x, y = batch(rows); loss = F.cross_entropy(M[k](x).flatten(0, 1), y.flatten(), ignore_index=PAD)
                for g in opt[k].param_groups: g['lr'] = lr * min(1, i / 200) * (.5 + .5 * np.cos(np.pi * i / N)) + 1e-5
                opt[k].zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(M[k].parameters(), 1.); opt[k].step(); seen[k].append(loss.item())
            if i % 250 == 0: print(i, f'{time.time() - t0:.0f}초', {k: round(np.mean(v[-250:]), 3) for k, v in seen.items()}, flush=True)
            if i % 250 == 0 and i >= N / 2:
                g = torch.Generator().manual_seed(1)
                for k in names: print('  ', k, '한 번 뽑아 맞힌 비율', {n: round(np.mean([a == solve(S)[1] for a, (S, _, _) in zip(answers(M[k], [t[2] for t in tests[n]], g=g)[0], tests[n])]) * 100) for n in tests}, flush=True)
                torch.save({k: m.state_dict() for k, m in M.items()}, OUT / f'chain-{i}.pt')
    else:
        q = torch.load(OUT / f'chain-{N}.pt')
        M, r, rows = {}, random.Random(7), []
        for k, s in q.items():
            m = M[k] = GPT(len(VOCAB), **SIZE, ctx=CTX).eval(); m.load_state_dict({a: torch.from_numpy(b.copy()) for a, b in unpacked(save(s, SIM / f'{k}.json')).items()})
        for i in range(40):   # 브라우저 코드와 견줄 값: 문제, 맞는 풀이, 줄인 가중치로 낸 점수와 언제나 1등만 쓴 풀이
            S, x, ids = fresh(r, i % 5 + 1, True, i % 4 == 3); z = {k: m(torch.tensor([ids]))[0, -1] for k, m in M.items()}
            rows.append(dict(says=S, thing=x, ids=ids, answer=solve(S)[1], right=[solve(S)[0], solve(S, r)[0], solve(S, r)[0]], greedy={k: answers(m, [ids], 0)[1][0] for k, m in M.items()}, score={k: [round(v, 3) for v in t[NUM:NUM + 12].tolist()] for k, t in z.items()}))
        (SIM.parents[2] / 'tests/chain-of-thought.ref.json').write_text(json.dumps(dict(vocab=VOCAB, rows=rows), ensure_ascii=False, separators=(',', ':')) + '\n')
