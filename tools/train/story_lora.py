"""이야기 GPT 옆에 좁은 표를 붙여(LoRA) 새 일을 가르친다. src/sims/lora 가 쓴다.

    python tools/train/story_lora.py learn echo 4       # 폭 4 의 표 세 쌍(층마다 하나)만 배운다 → echo-4.pt
    python tools/train/story_lora.py learn echo all     # 견주어 보려고, 표를 붙이지 않고 가중치 29만 개를 모두 고친다 → echo-all.pt
    python tools/train/story_lora.py export             # 좁은 표를 8비트로 줄여 src/sims/lora/strips.json 에, 시험의 기준값을 tests/lora.ref.json 에,
                                                        # 모두 고친 모델은 LORA_OUT 의 echo-all.json, zoo-all.json 에 쓴다
    그다음 node --experimental-transform-types tools/train/lora_rates.mts 가 화면과 같은 계산으로 글을 써 보고 measured.ts 를 쓴다.
    STORY_CACHE(이야기를 담아 둘 폴더)와 LORA_OUT(.pt 가 놓일 폴더)을 환경 변수로 준다. 배우다 멈추면 LORA_OUT 에 남은 .ckpt 에서 이어 간다.

가르치는 일 둘
    echo   메아리: 문장마다 마지막 낱말을 한 번 더 말한다.       … 잃어버렸다. 잃어버렸다.
    zoo    동물 주인공: 아이 이름이 나올 자리에 동물이 나온다.   민수는 → 토끼는
원래 가중치는 화면이 쓰는 것(8비트로 줄인 gpt.json)을 그대로 읽어 얼려 둔다. 표를 붙이는 곳은 층마다 하나씩 있는 어텐션 표 qkv [80, 240] 이다.
y = x·W + b + x·A·B,  A 는 [80, 폭], B 는 [폭, 240]. A 는 난수로, B 는 0 으로 시작하므로 처음에는 원래 모델과 똑같다.
"""
from story_gpt import *

RANKS = [1, 2, 4, 8, 16]
JOBS = ['echo', 'zoo']
STEPS = {'echo': 2000, 'zoo': 800}
BATCH, LR, LR_ALL, PAGES = 32, 3e-2, 2e-3, 8000
ZOO = '고양이 강아지 토끼 다람쥐 오리 거북이 참새 나비'.split()      # 이름처럼 받침이 없는 것만 골라 뒤에 붙은 조사가 그대로 맞는다


class Lora(nn.Module):
    """얼려 둔 표 옆에 좁은 표 두 개를 붙인 것"""
    def __init__(self, lin, r):
        super().__init__(); a, b = lin.w.shape; self.lin = lin
        self.A = nn.Parameter(torch.randn(a, r) / a ** .5); self.B = nn.Parameter(torch.zeros(r, b))
    def forward(self, x): return self.lin(x) + x @ self.A @ self.B


def dress(m, r):
    """가중치를 모두 얼리고 층마다 좁은 표를 붙인다"""
    for p in m.parameters(): p.requires_grad_(False)
    for b in m.h: b.qkv = Lora(b.qkv, r)
    return m


def echo(tok, ids):
    """문장마다 마지막 낱말(어절)을 한 번 더 말한다. 되풀이한 낱말이 놓인 자리도 함께 돌려준다(뒤에 붙는 마침표는 뺀다)"""
    dot = tok.id[GLUE + '.']; out, word, twice = [], [], []
    for k in ids:
        out.append(k)
        if k == dot: twice += range(len(out), len(out) + len(word)); out += word + [dot]; word = []
        elif k < len(SPECIAL): word = []
        else: word = word + [k] if tok.pieces[k].startswith(GLUE) else [k]
    return out, twice


def zoo(tok, ids, r):
    """아이 이름을 이야기마다 다른 동물로 바꾼다. 이야기에 이미 나온 동물은 쓰지 않는다"""
    kids = {tok.id[n] for n in NAMES}; free = [tok.id[z] for z in ZOO if tok.id[z] not in ids]; r.shuffle(free); to = {}
    for k in ids:
        if k in kids and k not in to: to[k] = free[len(to) % len(free)]
    return [to.get(k, k) for k in ids]


def lessons(D, job, stories, seed=0):
    """가르칠 글: (바꾼 이야기, 원래 이야기에 없던 자리). 64조각을 넘는 것은 뺀다"""
    r = random.Random(seed); out = []
    for ids in D.ids(stories):
        e, twice = echo(D.tok, ids) if job == 'echo' else (zoo(D.tok, ids, r), [])
        if len(e) <= CTX + 1: out.append((e, twice))
    return out


@torch.no_grad()
def judge(m, L):
    """안 배운 이야기에서 [가르친 자리에서 첫째가 맞은 비율, 원래 이야기 자리의 평균 손실]"""
    hit = n = s = c = 0
    for i in range(0, len(L), 100):
        q = L[i:i + 100]; x = padded([e[:-1] for e, _ in q]); y = padded([e[1:] for e, _ in q]); z = m(x).log_softmax(-1); new = torch.zeros_like(y, dtype=torch.bool)
        for j, (_, t) in enumerate(q): new[j, torch.tensor([k - 1 for k in t], dtype=torch.long)] = True
        old = (y != PAD) & ~new & ~F.pad(new[:, :-1], (1, 0)); l = -z.gather(-1, y[..., None])[..., 0]
        hit += (z.argmax(-1) == y)[new].sum().item(); n += new.sum().item(); s += l[old].sum().item(); c += old.sum().item()
    return hit / max(1, n), s / c


def learned(m, r): return {k: v for k, v in m.state_dict().items() if r == 'all' or k[-2:] in ('.A', '.B')}


def learn(D, job, r, seed=0, keep=None):
    """keep 은 200걸음마다 배우던 것을 적어 둘 파일. 있으면 거기서 이어 간다"""
    steps = STEPS[job]; torch.manual_seed(seed); g = np.random.default_rng(seed); m = read_gpt(); L = lessons(D, job, D.train[:PAGES * 5 // 4])[:PAGES]; H = lessons(D, job, D.test[:260])[:200]
    if r == 'all': lr = LR_ALL; [p.requires_grad_(True) for p in m.parameters()]
    else: lr = LR; dress(m, int(r))
    P = [p for p in m.parameters() if p.requires_grad]; opt = torch.optim.AdamW(P, lr=lr, betas=(.9, .98), weight_decay=0); t0 = time.time(); done, acc, hist = 0, [], [(0, *judge(m, H))]
    print(f'{job} 폭 {r}: 배우는 숫자 {sum(p.numel() for p in P):,}개, 이야기 {len(L):,}편, 처음 {hist[0][1]:.3f} {hist[0][2]:.4f}', flush=True)
    if keep and keep.exists():
        q = torch.load(keep); m.load_state_dict(q['state'], strict=False); opt.load_state_dict(q['opt']); g.bit_generator.state = q['rng']; done, acc, hist = q['done'], q['acc'], q['hist']; print(f'{done}걸음에서 이어 간다', flush=True)
    for i in range(done + 1, steps + 1):
        for q in opt.param_groups: q['lr'] = lr * min(i / 50, .5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
        q = [L[k][0] for k in g.integers(0, len(L), BATCH)]; n = max(map(len, q)) - 1
        loss = next_loss(m, (padded([e[:-1] for e in q], n), padded([e[1:] for e in q], n))); opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(P, 1.); opt.step(); acc.append(loss.item())
        if i % (steps // 4) == 0: hist.append((i, *judge(m, H))); print(f'{i:5d}  손실 {np.mean(acc):.4f}  가르친 자리 {hist[-1][1]:.3f}  이야기 자리 {hist[-1][2]:.4f}  {time.time() - t0:.0f}초', flush=True); acc = []
        if keep and i % 200 == 0: q = keep.with_suffix('.tmp'); torch.save(dict(state=learned(m, r), opt=opt.state_dict(), rng=g.bit_generator.state, done=i, acc=acc, hist=hist), q); q.replace(keep)
    return m, hist


def out_dir(): p = pathlib.Path(os.environ.get('LORA_OUT', '.')); p.mkdir(parents=True, exist_ok=True); return p


def strips(state): return {f'{l}.{k}': state[f'h.{l}.qkv.{k}'] for l in range(SIZE['gpt']['layers']) for k in 'AB'}


if __name__ == '__main__':
    torch.set_num_threads(1); D = load(60000)
    if sys.argv[1] == 'learn':
        job, r = sys.argv[2:4]; seed = int(sys.argv[4]) if len(sys.argv) > 4 else 0; f = out_dir() / (f'{job}-{r}.pt' if not seed else f'{job}-{r}-{seed}.pt'); keep = f.with_suffix('.ckpt')
        m, hist = learn(D, job, r, seed, keep); torch.save(dict(state=learned(m, r), hist=hist), f); keep.unlink(missing_ok=True)
        for q in range(3): print('·', sample(m, D.tok, seed=q))
    else:
        packed, ref, skill = {}, [], {}
        for job in JOBS:
            packed[job], H = {}, lessons(D, job, D.test[:1200])[:1000]; skill[job] = {0: judge(read_gpt(), H)[1]}
            for r in RANKS:
                q = torch.load(out_dir() / f'{job}-{r}.pt'); p = packed[job][r] = pack(strips(q['state']), bits=8); m = dress(read_gpt(), r)
                m.load_state_dict({f'h.{k[0]}.qkv.{k[2]}': torch.from_numpy(v.copy()) for k, v in unpacked(p).items()}, strict=False); hit, skill[job][r] = judge(m, H)
                ids = lessons(D, job, D.test[40 + r:60 + r])[0][0][:-1]; z = m(torch.tensor([ids]))[0]; ref.append(dict(job=job, rank=r, ids=ids, at=[len(ids) // 2, len(ids) - 1], logits=b64(z[[len(ids) // 2, len(ids) - 1]].detach())))
                print(job, r, f'8비트로 줄인 뒤 {hit:.4f} {skill[job][r]:.4f}  배울 때 {q["hist"][-1][1]:.4f} {q["hist"][-1][2]:.4f}', flush=True)
            q = torch.load(out_dir() / f'{job}-all.pt')['state']; m = read_gpt(); m.load_state_dict(q); hit, skill[job]['all'] = judge(m, H); save(q, out_dir() / f'{job}-all.json'); print(job, 'all', f'{hit:.4f} {skill[job]["all"]:.4f}', flush=True)
        f = ROOT / 'src/sims/lora/strips.json'; f.parent.mkdir(parents=True, exist_ok=True); f.write_text(json.dumps(packed, separators=(',', ':'))); print(f, f'{f.stat().st_size / 1024:.0f} KB')
        (out_dir() / 'judge.json').write_text(json.dumps({j: {k: round(v, 4) for k, v in by.items()} for j, by in skill.items()}))
        (ROOT / 'tests/lora.ref.json').write_text(json.dumps(ref, separators=(',', ':')))
