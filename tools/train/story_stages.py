"""이야기 GPT 가 배워 가는 길목의 가중치와, 얼마나 베끼는지 잰 값. src/sims/gpt 가 쓴다.

    python tools/train/story_stages.py train      # story_gpt.py 와 똑같은 차례로 처음 1,500걸음을 배우며 길목(STOPS)마다 저장한다 → stages.pt
    python tools/train/story_stages.py look       # 길목마다 손실을 재고 글을 써 보게 한다
    python tools/train/story_stages.py export     # 화면에 쓸 두 길목(SHIP)을 줄여 src/sims/gpt/stage-*.json 으로 내보내고, 잰 값을 measured.ts 에, 시험의 기준값을 tests/gpt.ref.json 에 쓴다
    STORY_CACHE(이야기를 담아 둘 폴더)와 STORY_OUT(stages.pt 가 놓일 폴더)을 환경 변수로 준다.

자료, 시드, 학습률, 묶음의 차례가 본 모델(story_gpt.py gpt 1)과 같아서, 본 모델이 지나온 길을 다시 걷는 셈이다.
"""
import collections
from story_gpt import *

STOPS = [0, 30, 60, 100, 150, 200, 300, 400, 500, 700, 1000, 1500]


def walk(D, seed=1, steps=8000, lr=4e-3, warm=200, decay=.01):
    """story_common.fit 과 같은 고리. STOPS 에서 저장하고 마지막 것에서 멈춘다"""
    torch.manual_seed(seed); m = GPT(len(D.tok.pieces), **SIZE['gpt']); keep = {0: {k: v.clone() for k, v in m.state_dict().items()}}
    torch.manual_seed(seed); feed = Feeder(D, 32, seed)
    big = [p for p in m.parameters() if p.dim() > 1]; small = [p for p in m.parameters() if p.dim() <= 1]
    opt = torch.optim.AdamW([{'params': big, 'weight_decay': decay}, {'params': small, 'weight_decay': 0}], lr=lr, betas=(.9, .98)); t0 = time.time(); acc = []
    for i in range(1, STOPS[-1] + 1):
        for g in opt.param_groups: g['lr'] = lr * min(i / warm, .5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
        L = next_loss(m, feed()); opt.zero_grad(set_to_none=True); L.backward()
        nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); acc.append(L.item())
        if i in STOPS: keep[i] = {k: v.clone() for k, v in m.state_dict().items()}; print(i, f'{np.mean(acc):.4f}', f'{time.time() - t0:.0f}초', flush=True); acc = []
    return keep


SHIP = {100: (2, 2), 400: (3, 2)}            # 걸음: 큰 행렬의 값 하나를 몇 비트로 줄일지 (임베딩과 어텐션, 앞먹임). 앞먹임이 전체의 절반이라 거기서 크기를 아낀다


def b64u(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def shrink(a, bits):
    """줄마다 눈금을 따로 두고 -m, …, -1/2, 1/2, …, m 의 2^bits 단계로 줄인다. (되돌린 값, 눈금의 번호[0–255], 단계의 번호)
    눈금은 lo·exp(번호·step) 이고, 줄마다 여러 눈금을 대어 보아 가장 덜 어긋나는 것을 고른다"""
    L = 2 ** bits; top = np.abs(a).max(1, keepdims=True); hi = float(np.log(top.max() * 2 / L)); lo = hi - 6.; step = 6 / 255
    err = np.full((len(a), 1), np.inf); out = np.zeros_like(a); code = np.zeros(a.shape, np.uint8); mark = np.zeros((len(a), 1), np.uint8)
    for f in np.linspace(.2, 1, 24):
        k = np.clip(np.round((np.log(np.maximum(top * f * 2 / L, 1e-9)) - lo) / step), 0, 255); s = np.exp(lo + k * step)
        c = np.clip(np.floor(a / s) + L / 2, 0, L - 1); v = (c - L / 2 + .5) * s; e = ((v - a) ** 2).sum(1, keepdims=True); w = e < err
        out = np.where(w, v, out); code = np.where(w, c, code).astype(np.uint8); mark = np.where(w, k, mark).astype(np.uint8); err = np.minimum(e, err)
    return out.astype(np.float32), dict(lo=lo, step=step, rows=b64u(mark[:, 0])), code


def small(state, both):
    """상태를 줄여 (JSON 에 쓸 것, 되돌린 상태). 작은 것은 pack 의 8비트로"""
    big = {k: v.numpy() for k, v in state.items() if v.numel() > 2048}; rest = pack({k: v for k, v in state.items() if k not in big}, bits=8); out, back = {}, {k: torch.from_numpy(v.copy()) for k, v in unpacked(rest).items()}
    for k, a in big.items():
        bits = both['.up.' in k or '.down.' in k]; v, scale, code = shrink(a, bits); back[k] = torch.from_numpy(v)
        n = code.ravel().astype(np.uint8); out[k] = dict(shape=list(a.shape), bits=bits, **scale, data=b64u(np.packbits(np.unpackbits(n[:, None], axis=1)[:, 8 - bits:].ravel())))
    return dict(big=out, small=rest), back


def fnv(s, h):
    for c in s: h = ((h ^ ord(c)) * 16777619) & 0xFFFFFFFF
    return h


def bloom(words, per=10, k=7):
    """문장 묶음을 비트 표로. 있던 문장은 언제나 있다고 하고, 없던 문장을 있다고 잘못 말하는 일은 100에 하나꼴이다"""
    m = len(words) * per; t = np.zeros(m, np.uint8)
    for w in words:
        a, b = fnv(w, 2166136261), fnv(w, 84696351) | 1
        for i in range(k): t[(a + i * b) % m] = 1
    return dict(n=len(words), m=m, k=k, data=b64u(np.packbits(t)))


def sentences(t): return [x + '.' for x in t.rstrip('.').split('. ')]


@torch.no_grad()
def many(m, tok, n, seed=1):
    """<시작> 만 주고 n편을 확률대로 이어 쓴다. (글, 끝까지 썼는가)"""
    ids = torch.full((n, 1), BOS); g = torch.Generator().manual_seed(seed); done = torch.zeros(n, dtype=torch.bool)
    while ids.shape[1] < CTX and not done.all():
        k = torch.multinomial(m(ids)[:, -1].softmax(-1), 1, generator=g); k[done] = PAD; ids = torch.cat([ids, k], 1); done |= k[:, 0] == EOS
    return [tok.decode(r[:r.index(EOS)]) for r in ids.tolist() if EOS in r]


@torch.no_grad()
def windows(m, D, n=3000):
    """앞의 두 조각만 볼 때: 배운 이야기에서 센 것(세기)과 GPT 에 두 조각만 넣은 것을, 안 배운 이야기에서 GPT 전체와 견준다"""
    V = len(D.tok.pieces); tri = collections.defaultdict(collections.Counter); two = collections.defaultdict(collections.Counter)
    for r in D.ids(D.train):
        for a, b, c in zip(r, r[1:], r[2:]): tri[a, b][c] += 1
        for a, b in zip(r, r[1:]): two[a][b] += 1
    S = D.test[:n]; rows = D.ids(S); items = [D.tok.id[x] for x in ITEM]; ctx = sorted({(r[t - 2], r[t - 1]) for r in rows for t in range(2, len(r))}); at = {c: i for i, c in enumerate(ctx)}
    near = torch.cat([m(torch.tensor(ctx[i:i + 2000]))[:, -1].softmax(-1) for i in range(0, len(ctx), 2000)]).numpy()
    count = np.zeros((len(ctx), V), np.float32)
    for c, i in at.items():
        q = tri.get(c) or two.get(c[1]) or {}
        for k, v in q.items(): count[i, k] = v
        count[i] /= max(1, count[i].sum())
    full = torch.cat([m(padded(rows[i:i + 250])).softmax(-1) for i in range(0, len(rows), 250)]); hit = np.zeros(3); N = 0; item = np.zeros(3); M = 0; gap = 0.
    for i, (s, r) in enumerate(zip(S, rows)):
        lost = [t for t, x in enumerate(r) if x in items] if s.topic == '잃어버린 물건' and '안경' not in s.text else []
        for t in range(2, len(r)):
            p = [count[at[r[t - 2], r[t - 1]]], near[at[r[t - 2], r[t - 1]]], full[i, t - 1].numpy()]; N += 1; hit += [q.argmax() == r[t] for q in p]; gap += float(np.abs(p[0] - p[1]).sum()) / 2
            if t in lost[1:] and r[t] == r[lost[0]]: M += 1; item += [items[q[items].argmax()] == r[t] for q in p]
    return dict(top1=dict(zip(('count', 'near', 'full'), (hit / N).tolist())), item=dict(zip(('count', 'near', 'full'), (item / M).tolist())), apart=gap / N, n=dict(tokens=N, item=M))


if __name__ == '__main__':
    D = load(60000); torch.set_num_threads(1); f = out_dir() / 'stages.pt'
    if sys.argv[1] == 'train': torch.save(walk(D), f)
    elif sys.argv[1] == 'export':
        st = torch.load(f); tok = D.tok; out = ROOT / 'src/sims/gpt'; out.mkdir(exist_ok=True); ref = {}; keys = ('loss', 'top1', 'particle', 'item'); path = []
        def rate(m): r = report(m, D); return [round(r[k], 4) for k in keys]
        m = GPT(len(tok.pieces), **SIZE['gpt'])
        for i, s in st.items():
            if i not in (0, 30, 60, 100, 200, 400, 700, 1000, 1500): continue
            m.load_state_dict(s); path.append([i, *rate(m)]); print(path[-1], flush=True)
        last = read_gpt(); path.append([8000, *rate(last)]); print(path[-1], flush=True); ship = {}
        for i, bits in SHIP.items():
            q, back = small(st[i], bits); m.load_state_dict(back); (out / f'stage-{i}.json').write_text(json.dumps(q, separators=(',', ':'))); ship[i] = rate(m); print(i, bits, (out / f'stage-{i}.json').stat().st_size // 1024, 'KB', ship[i], flush=True)
            ids = [BOS, *tok.encode('민수는 노란 우산을 잃어버렸다. 소파 뒤에도')]; ref[i] = dict(ids=ids, logits=b64(m(torch.tensor([ids]))[0, -1].detach()))
        heard = sorted({x for s in D.train for x in sentences(s.text)}); whole = {s.text for s in D.train}; (out / 'heard.json').write_text(json.dumps(bloom(heard), separators=(',', ':'))); known = set(heard)
        wrote = many(last, tok, 1000); S = [sentences(t) for t in wrote]; al = [x for t in S for x in t]
        copy = dict(stories=len(wrote), same=sum(t in whole for t in wrote), fresh=sum(any(x not in known for x in t) for t in S), sentences=len(al), new=sum(x not in known for x in al), learned=len(whole), known=len(heard)); print(copy, flush=True)
        ref |= dict(heard=heard[::331], fresh=sorted({x for x in al if x not in known})[:200]); win = windows(last, D); print(win, flush=True)
        (ROOT / 'tests/gpt.ref.json').write_text(json.dumps(ref, ensure_ascii=False, separators=(',', ':')))
        r4 = lambda d: {k: r4(v) if isinstance(v, dict) else round(v, 4) if isinstance(v, float) else v for k, v in d.items()}
        (out / 'measured.ts').write_text(f"""/* tools/train/story_stages.py 가 잰 값. 배우지 않은 이야기 3,000편에서 쟀다 */
/** 길목마다 [배운 걸음, 조각 하나의 평균 손실, 첫째로 꼽은 조각이 맞은 비율, 받침에 맞는 조사에 준 확률, 앞에 나온 물건을 다시 맞힌 비율] */
export const PATH: readonly (readonly [number, number, number, number, number])[] = {json.dumps(path)};
/** 화면에서 쓰는, 줄여 담은 길목의 같은 값(걸음 다음부터) */
export const SHIPPED: Record<number, readonly number[]> = {json.dumps({str(k): v for k, v in ship.items()})};
/** 다 배운 모델이 확률대로 쓴 이야기와 배운 이야기를 견준 것: 쓴 이야기, 통째로 같은 이야기, 새 문장이 든 이야기, 쓴 문장, 배운 글에 없던 문장, 배운 이야기의 수, 배운 글에 나온 서로 다른 문장의 수 */
export const COPY = {json.dumps(copy)} as const;
/** 앞의 두 조각만 볼 때. count 는 배운 이야기 전체에서 센 N-gram, near 는 GPT 에 두 조각만 넣은 것, full 은 앞말을 모두 넣은 것. apart 는 count 와 near 의 확률이 어긋난 넓이(0–1) */
export const WINDOW = {json.dumps(r4(win))} as const;
""")
    else:
        for i, s in torch.load(f).items():
            m = GPT(len(D.tok.pieces), **SIZE['gpt']); m.load_state_dict(s); r = report(m, D, 500); print(f"── {i}걸음  손실 {r['loss']:.3f}  첫째 {r['top1']:.3f}  조사 {r['particle']:.3f}  물건 {r['item']:.3f}", flush=True)
            for p in ('민수는 노란 우산을', '아침에 일어나 보니'):
                for q in range(2): print('  ·', sample(m, D.tok, p, seed=q), flush=True)
