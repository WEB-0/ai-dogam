"""그림과 글을 같은 자리에 놓는 작은 CLIP. 가까이서 본 운동장 그림과 거기에 붙은 문장의 짝만 보고 처음부터 배운다. 종류 이름표는 쓰지 않는다.

    node --experimental-transform-types tools/train/clip_data.mjs <자료> train0 100001 2000     # train0 … train7, test 300001 1200, red 400001 300 red, pair 410001 300 pair
    python tools/train/clip.py train <자료> <저장.pt> 3000 0       # 걸음 수, 씨앗. 9.5분이 지나면 저장하고 멈추니 같은 명령을 다시 부른다
    python tools/train/clip.py show <자료> <저장.pt>               # 시험 그림으로 재기
    python tools/train/clip.py export <자료> <저장.pt>             # 8비트로 줄여 src/worlds/pull/ 과 tests/ 로 내보내고, 줄인 모델로 다시 잰다

그림 읽는 쪽(Eye)   48×48×3 → 합성곱 다섯 → 6×6 칸에 숫자 56개씩 (조각 벡터 36개) → 어텐션으로 모아 숫자 32개
글 읽는 쪽(Words)   조각 → 두 층짜리 트랜스포머 → 자리마다의 숫자를 평균 → 숫자 32개
배우는 법           그림 B장과 문장 B개를 모두 견준 B×B 표에서 짝이 맞는 칸만 커지게 한다. 가로로도 세로로도 소프트맥스를 하고 평균 낸다 (래드퍼드 외 2021, 그림 3)
"""
import json, math, os, pathlib, sys, time
os.environ.setdefault('KMP_BLOCKTIME', '0')
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from story_bert import Bert
from export_weights import pack, save, unpacked

PIECES = [p.strip().strip("'") for p in (ROOT / 'src/worlds/pull/snaps.ts').read_text().split('export const PIECES = [')[1].split(']')[0].split(',')]
ID = {p: i for i, p in enumerate(PIECES)}
OUT, CTX, PART, BATCH = 32, 24, 56, 128
CONV = [('e1', 3, 20, 2), ('e2', 20, 36, 2), ('e3', 36, 56, 1), ('e4', 56, 64, 2), ('e5', 64, PART, 1)]


class Eye(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv = nn.ModuleDict({k: nn.Sequential(nn.Conv2d(a, b, 3, s, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU()) for k, a, b, s in CONV})
        self.pos = nn.Parameter(torch.randn(36, PART) * .1)
        self.q, self.k, self.v, self.out = nn.Linear(PART, PART), nn.Linear(PART, PART), nn.Linear(PART, PART), nn.Linear(PART, OUT)
        for m in self.conv.values(): nn.init.kaiming_normal_(m[0].weight, nonlinearity='relu')

    def patches(self, x):
        """[B, 3, 48, 48] 0…1 → [B, 36, 56]. 칸마다 그 언저리에 무엇이 있는지 적은 숫자"""
        with torch.autocast('cpu', dtype=torch.bfloat16, enabled=self.training):
            x = ((x - .75) * 5).contiguous(memory_format=torch.channels_last)
            for m in self.conv.values(): x = m(x)
        return x.float().flatten(2).transpose(1, 2)

    def pool(self, p):
        p = p + self.pos; B, N, d = p.shape; H = 4
        cut = lambda t: t.view(B, -1, H, d // H).transpose(1, 2)
        z = F.scaled_dot_product_attention(cut(self.q(p.mean(1, keepdim=True))), cut(self.k(p)), cut(self.v(p)))
        return self.out(z.transpose(1, 2).reshape(B, d))

    def forward(self, x): return F.normalize(self.pool(self.patches(x)), dim=-1)


class Clip(nn.Module):
    def __init__(self):
        super().__init__()
        self.eye = Eye(); self.text = Bert(len(PIECES), 48, 2, 4, 2, CTX); self.proj = nn.Linear(48, OUT); self.heat = nn.Parameter(torch.tensor(math.log(1 / .07)))

    def words(self, ids):
        w = (ids != 0)[..., None].float(); z = self.text.vectors(ids)
        return F.normalize(self.proj((z * w).sum(1) / w.sum(1)), dim=-1)

    def forward(self, img, ids):
        s = self.heat.clamp(max=math.log(100)).exp() * self.eye(img) @ self.words(ids).T; y = torch.arange(len(s))
        return (F.cross_entropy(s, y) + F.cross_entropy(s.T, y)) / 2


def load(folder, name):
    d = pathlib.Path(folder)
    return torch.from_numpy(np.load(d / f'snaps-{name}-img.npy')).permute(0, 3, 1, 2), torch.from_numpy(np.load(d / f'snaps-{name}-cap.npy')).long(), json.loads((d / f'snaps-{name}.json').read_text())


FLIP = torch.arange(len(PIECES)); FLIP[ID['왼쪽']], FLIP[ID['오른쪽']] = ID['오른쪽'], ID['왼쪽']


def batch(img, cap, n, g):
    """그림 n 장과, 장마다 문장 하나씩. 절반은 좌우를 뒤집고 왼쪽·오른쪽도 바꾸어 적는다. 조금 밀고 밝기와 색을 흔든다"""
    ix = torch.randint(len(img), (n,), generator=g); x = img[ix].float() / 255; t = cap[ix, torch.randint(cap.shape[1], (n,), generator=g)]
    h = n // 2; x[:h] = x[:h].flip(-1); t[:h] = FLIP[t[:h]]
    dy, dx = torch.randint(-3, 4, (2,), generator=g).tolist(); x = F.pad(x, (3, 3, 3, 3), mode='replicate')[:, :, 3 + dy:51 + dy, 3 + dx:51 + dx]
    r = lambda lo, hi, *s: torch.rand((n, *s), generator=g) * (hi - lo) + lo
    x = ((x - .75) * (r(.85, 1.15, 1, 1, 1) * r(.94, 1.06, 3, 1, 1)) + .75 + r(-.06, .06, 1, 1, 1) + r(-.03, .03, 3, 1, 1)).clamp(0, 1)
    return x, t[:, :int((t != 0).sum(1).max())]


# ───────────────────────── 재기 ─────────────────────────
def ids(text):
    """'공 옆+에 앉은 강아지' → 번호. '+' 는 어절 안에서 조각이 나뉘는 자리"""
    return [1, *(ID[p] for w in text.split() for p in w.split('+')), 2]


def rows(texts): r = [ids(t) for t in texts]; m = max(map(len, r)); return torch.tensor([a + [0] * (m - len(a)) for a in r])


BALLS, COLORS = ['축구', '농구', '배구', '고무'], ['빨간', '파란', '노란', '초록']
DO = {'서 있는': '서 있는', '달리는': '달리는', '앉은': '앉은', '두 팔을 든': '두 팔+을 든', '공을 차는': '공+을 차는'}


def one(w, thing, n=1): g = [q for q in w if q['thing'] == thing]; return g[0] if g and (n is None or g[0]['n'] == n) else None


@torch.no_grad()
def judge(m, folder):
    """후보 문장 가운데 가장 가까운 것을 답으로 칠 때 맞는 비율. 모두 배우지 않은 그림"""
    m.eval(); out = {}
    def ask(name, img, texts, truth):
        if not len(truth): return
        s = m.eye(img.float() / 255) @ m.words(rows(texts)).T; p = (m.heat.exp() * s).softmax(1); t = torch.tensor(truth)
        out[name] = dict(n=len(t), of=len(texts), hit=round((p.argmax(1) == t).float().mean().item(), 4), sure=round(p.max(1)[0].mean().item(), 3))
    img, _, told = load(folder, 'test'); pick = lambda f: [(i, v) for i, w in enumerate(told) for v in (f(w),) if v is not None and v is not False]
    def run(name, texts, f): q = pick(f); ask(name, img[[i for i, _ in q]], texts, [v for _, v in q])
    THINGS = ['사람', '강아지', '공', '가방', '나무', '골대']
    run('무엇 (한 가지만 있는 그림)', THINGS, lambda w: THINGS.index(w[0]['thing']) if len(w) == 1 else None)
    run('무슨 공', [f'{b}+공' for b in BALLS], lambda w: (g := one(w, '공', None)) and BALLS.index(g['how']) if one(w, '공', None) else None)
    run('무슨 색 가방', [f'{c} 가방' for c in COLORS], lambda w: COLORS.index(one(w, '가방', None)['color']) if one(w, '가방', None) else None)
    run('무슨 색 옷', [f'{c} 옷+을 입은 사람' for c in COLORS], lambda w: COLORS.index(one(w, '사람', None)['color']) if one(w, '사람', None) else None)
    run('사람이 무엇을', [f'{v} 사람' for v in DO.values()], lambda w: list(DO).index(one(w, '사람')['how']) if one(w, '사람') else None)
    run('강아지가 무엇을', [f'{v} 강아지' for v in list(DO.values())[:3]], lambda w: list(DO).index(one(w, '강아지')['how']) if one(w, '강아지') else None)
    for t, u in (('공', '개'), ('강아지', '마리'), ('사람', '명'), ('가방', '개')): run(f'{t} 몇', [f'{t} {k} {u}' for k in ('한', '두', '세')], lambda w: one(w, t, None)['n'] - 1 if one(w, t, None) else None)
    run('공 하나냐 둘이냐', ['공 한 개', '공 두 개'], lambda w: one(w, '공', None)['n'] - 1 if one(w, '공', None) and one(w, '공', None)['n'] < 3 else None)
    solo = lambda w: [g for g in w if g['n'] == 1 and g['thing'] != '골대']
    side = []; a, b = [], []
    for i, w in enumerate(told):
        s = solo(w)
        if len(s) < 2 or abs(s[0]['x'] - s[1]['x']) < 12: continue
        p, q = sorted(s[:2], key=lambda g: THINGS.index(g['thing'])); a.append(f"왼쪽+에 {p['thing']} 오른쪽+에 {q['thing']}"); b.append(f"왼쪽+에 {q['thing']} 오른쪽+에 {p['thing']}"); side.append((i, 0 if p['x'] < q['x'] else 1))
    v = m.eye(img[[i for i, _ in side]].float() / 255); s = torch.stack([(v * m.words(rows(a))).sum(1), (v * m.words(rows(b))).sum(1)], 1); t = torch.tensor([y for _, y in side])
    out['왼쪽·오른쪽'] = dict(n=len(t), of=2, hit=round((s.argmax(1) == t).float().mean().item(), 4), sure=round((m.heat.exp() * s).softmax(1).max(1)[0].mean().item(), 3))
    # 맞는 문장을 후보에서 뺐을 때 1등이 받는 확률
    for name, texts, f in (('무슨 공', [f'{b}+공' for b in BALLS], lambda w: BALLS.index(one(w, '공', None)['how']) if one(w, '공', None) else None), ('무슨 색 가방', [f'{c} 가방' for c in COLORS], lambda w: COLORS.index(one(w, '가방', None)['color']) if one(w, '가방', None) else None)):
        q = pick(f); s = m.heat.exp() * m.eye(img[[i for i, _ in q]].float() / 255) @ m.words(rows(texts)).T; s[torch.arange(len(q)), torch.tensor([v for _, v in q])] = -torch.inf; p = s.softmax(1).max(1)[0]
        out[f'{name} (맞는 문장을 뺌)'] = dict(n=len(q), of=len(texts) - 1, hit=0., sure=round(p.mean().item(), 3), over80=round((p > .8).float().mean().item(), 3))
    red, _, _ = load(folder, 'red'); ask('빨간 가방 (배운 적 없음)', red, [f'{c} 가방' for c in COLORS], [0] * len(red))
    pair, _, _ = load(folder, 'pair'); ask('골대 앞의 강아지 (배운 적 없음)', pair, ['골대 앞+에 강아지', '골대 앞+에 사람', '골대 앞+에 공', '골대 앞+에 가방'], [0] * len(pair))
    return out


def show(m, folder):
    for k, v in judge(m, folder).items(): print(f"  {k}: {v['hit']:.3f}  (후보 {v['of']}, 그림 {v['n']}, 1등의 확률 평균 {v['sure']})", flush=True)


def train(folder, path, steps, seed, minutes=9.3):
    t0 = time.time(); torch.manual_seed(seed); m = Clip(); g = torch.Generator().manual_seed(seed); at = 0; path = pathlib.Path(path)
    big = [p for n, p in m.named_parameters() if p.dim() > 1 and 'pos' not in n]; ids_ = {id(p) for p in big}; rest = [p for p in m.parameters() if id(p) not in ids_]
    opt = torch.optim.AdamW([dict(params=big, weight_decay=.03), dict(params=rest, weight_decay=0)], lr=1, betas=(.9, .98)); hist = []
    if path.exists(): q = torch.load(path, weights_only=False); m.load_state_dict(q['m']); opt.load_state_dict(q['opt']); g.set_state(q['g']); at = q['at']; hist = q['hist']
    names = sorted(p.name[6:-8] for p in pathlib.Path(folder).glob('snaps-train*-img.npy')); D = [load(folder, k) for k in names]; img, cap = torch.cat([d[0] for d in D]), torch.cat([d[1] for d in D]); del D
    if at >= steps: return print('이미 다 배웠다', flush=True)
    print(f'그림 {len(img):,}장, 문장 {cap.shape[1]}개씩, 가중치 그림 {sum(p.numel() for p in m.eye.parameters()):,} 글 {sum(p.numel() for p in m.text.parameters()) + sum(p.numel() for p in m.proj.parameters()):,}, {at}걸음부터', flush=True)
    m.train(); acc, c0 = [], time.process_time()
    while at < steps and time.time() - t0 < minutes * 60:
        lr = 2.5e-3 * min((at + 1) / 120, .5 * (1 + math.cos(math.pi * at / steps)) * .98 + .02)
        for q in opt.param_groups: q['lr'] = lr
        L = m(*batch(img, cap, BATCH, g)); opt.zero_grad(set_to_none=True); L.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); at += 1; acc.append(L.item())
        if at % 100 == 0: hist.append((at, float(np.mean(acc)))); print(f'{at:5d}  손실 {hist[-1][1]:.3f}  온도 {m.heat.exp().item():.1f}  걸음마다 CPU {(time.process_time() - c0) / len(acc):.2f}초  지난 시간 {time.time() - t0:.0f}초', flush=True); acc = []; c0 = time.process_time()
    torch.save(dict(m=m.state_dict(), opt=opt.state_dict(), g=g.get_state(), at=at, hist=hist), path); print('저장', at, flush=True); show(m, folder)


# ───────────────────────── 내보내기 ─────────────────────────
def shrink(m):
    """합성곱과 배치 정규화를 하나로 합치고, 나가는 채널마다 가장 큰 가중치가 1 이 되게 나눈다 (.s 를 곱하면 되돌아온다). 화면의 두 파일이 될 것"""
    eye = {}
    for k, *_ in CONV:
        c, b, _ = m.eye.conv[k]; g = b.weight / (b.running_var + b.eps).sqrt(); w = c.weight * g[:, None, None, None]; top = w.abs().flatten(1).max(1)[0].clamp(min=1e-8)
        eye |= {f'{k}.w': w / top[:, None, None, None], f'{k}.s': top, f'{k}.b': b.bias - b.running_mean * g}
    eye |= {'pos': m.eye.pos} | {f'{k}.{t}': getattr(getattr(m.eye, k), n) for k in ('q', 'k', 'v', 'out') for t, n in (('w', 'weight'), ('b', 'bias'))}
    return eye, dict(m.text.state_dict()) | {'proj.w': m.proj.weight, 'proj.b': m.proj.bias, 'heat': m.heat.clamp(max=math.log(100)).exp()[None]}


class Small(Clip):
    """줄인 가중치로 도는 같은 모델"""
    def __init__(self, eye, text):
        super().__init__(); e, t = ({k: torch.from_numpy(v.copy()) for k, v in unpacked(d).items()} for d in (eye, text)); self.e = e
        with torch.no_grad():
            self.eye.pos.copy_(e['pos'])
            for k in ('q', 'k', 'v', 'out'): getattr(self.eye, k).weight.copy_(e[f'{k}.w']); getattr(self.eye, k).bias.copy_(e[f'{k}.b'])
            self.proj.weight.copy_(t.pop('proj.w')); self.proj.bias.copy_(t.pop('proj.b')); self.heat.copy_(t.pop('heat')[0].log()); self.text.load_state_dict(t)
        def patches(x):
            x = (x - .75) * 5
            for k, _, _, s in CONV: x = F.relu(F.conv2d(x, e[f'{k}.w'] * e[f'{k}.s'][:, None, None, None], e[f'{k}.b'], s, 1))
            return x.flatten(2).transpose(1, 2)
        self.eye.patches = patches; self.eval()


SIZE_ON_MAP = .13
def lay(S, seed, steps=1500, a=SIZE_ON_MAP, beta=22., sigma=.1):
    """그림 24장의 자리. 문장마다 '어느 그림이 가까운가'가 종이 위의 거리에서도 비슷하게 나오도록 옮긴다. 그림끼리는 겹치지 않게 한다. S [문장, 그림] 은 닮은 정도"""
    g = torch.Generator().manual_seed(seed); n = S.shape[1]; P = (beta * S).softmax(1); p = (torch.rand(n, 2, generator=g) * .7 + .15).requires_grad_(); q = (P @ p).detach().requires_grad_(); opt = torch.optim.Adam([p, q], lr=.02); up = torch.triu_indices(n, n, 1)
    for i in range(steps):
        t = i / steps; d = ((q[:, None] - p[None]) ** 2).sum(-1); near = -(P * (-d / (2 * sigma ** 2)).log_softmax(1)).sum(1).mean()
        gap = lambda u, v, r: F.relu(r - (u - v).abs().max(-1)[0]).pow(2).sum()
        loss = near + 60 * t * t * 40 * gap(p[up[0]], p[up[1]], a * 1.07) + 400 * t * t * F.relu(a / 2 + .55 * a / 2 - (q[:, None] - p[None]).abs().max(-1)[0]).pow(2).sum(1).mean()
        opt.param_groups[0]['lr'] = .02 * (1 - .9 * t); opt.zero_grad(); loss.backward(); opt.step()
        with torch.no_grad(): p.clamp_(a / 2 + .012, 1 - a / 2 - .012); q.clamp_(.02, .98)
    with torch.no_grad():
        over = F.relu(a - (p[up[0]] - p[up[1]]).abs().max(-1)[0]).max().item(); d = (q[:, None] - p[None]).norm(dim=-1); first = (d.argmin(1) == S.argmax(1)).float().mean().item()
        return near.item(), first, over, p.detach().clone()


@torch.no_grad()
def export(m, folder):
    eye, text = (pack(d) for d in shrink(m)); small = Small(eye, text); a, b = load(folder, 'gallery')[0].float() / 255, json.loads((pathlib.Path(folder) / 'sentences.json').read_text())
    print('줄이기 전과 뒤의 벡터 (코사인의 가장 작은 값)', (m.eye(a) * small.eye(a)).sum(1).min().item()); told = judge(small, folder)
    for k, v in told.items(): print(f"  {k}: {v['hit']:.3f}  (후보 {v['of']}, 그림 {v['n']}, 1등의 확률 평균 {v['sure']}{', 80% 넘는 그림 ' + str(v['over80']) if 'over80' in v else ''})")
    for d, p in ((eye, 'src/worlds/pull/eye.json'), (text, 'src/worlds/pull/reader.json')): (ROOT / p).write_text(json.dumps(d, separators=(',', ':'))); print(p, round((ROOT / p).stat().st_size / 1024), 'KB, 가중치', sum(int(np.prod(v['shape'])) for k, v in d.items() if not k.endswith('.s')))
    r = lambda t, k=5: [round(v, k) for v in t.flatten().tolist()]; ids_ = torch.tensor([(q := [1, *(ID[p.replace('+', '')] for p in t), 2]) + [0] * (CTX - len(q)) for t in b]); T = small.words(ids_); V = small.eye(a); pick = range(0, len(b), 6)
    (ROOT / 'tests/clip.ref.json').write_text(json.dumps(dict(heat=small.heat.exp().item(), images=[r(v) for v in V], patches=[r(p, 4) for p in small.eye.patches(a[:2])], texts=[dict(pieces=b[i], vec=r(T[i])) for i in pick], hits=told), ensure_ascii=False, separators=(',', ':')))
    with torch.enable_grad(): best = max((lay(T @ V.T, s) for s in range(12)), key=lambda z: (z[2] < .004) * 10 - z[0])
    print(f'지도: 어긋남 {best[0]:.3f}, 문장에서 가장 가까운 그림이 모델과 같은 비율 {best[1]:.3f}, 겹침 {best[2]:.4f}')
    say = lambda v: json.dumps(v, ensure_ascii=False, separators=(', ', ': '))
    (ROOT / 'src/sims/clip/map.ts').write_text('/* 그림 24장이 지도에 놓이는 자리 [가로, 세로]. 지도의 한 변이 1. tools/train/clip.py export 가 적는다 */\nexport const MAP: readonly (readonly [number, number])[] = ' + say([r(p, 3) for p in best[3]]) + ';\n')
    (ROOT / 'src/sims/clip/measured.ts').write_text('/* 배우지 않은 그림에서, 후보 문장 가운데 맞는 것을 고른 비율. n 그림 수, of 후보 수, hit 맞힌 비율, sure 1등이 받은 확률의 평균, over80 그 확률이 80% 를 넘은 비율. tools/train/clip.py export 가 적는다 */\nexport const MEASURED: Record<string, { n: number; of: number; hit: number; sure: number; over80?: number }> = {\n' + ''.join(f'\t{say(k)}: {say(v)},\n' for k, v in told.items()) + '};\n')


if __name__ == '__main__':
    torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', 1))); cmd, folder, path = sys.argv[1:4]
    if cmd == 'train': train(folder, path, int(sys.argv[4]), int(sys.argv[5]), float(os.environ.get('MINUTES', 9.3)))
    else:
        m = Clip(); m.load_state_dict(torch.load(path, weights_only=False)['m']); m.eval(); (show if cmd == 'show' else export)(m, folder)
