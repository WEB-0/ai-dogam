"""GPT 의 머리마다 무엇을 보는지, 그 머리를 끄면 무엇을 틀리는지 잰다.

    python tools/train/story_heads.py                 # 내보낸 gpt.json 을 읽어 표를 찍는다
    python tools/train/story_heads.py 모델.pt         # 학습한 모델 파일을 읽는다

  보는 것: 안 배운 이야기에서, 정해 둔 자리(보는 쪽)가 정해 둔 자리(보이는 쪽)에 준 주목의 평균
  끄기  : 머리 하나의 출력을 0 으로 만들었을 때 '맞혀야 할 조각'의 손실이 얼마나 느는지 (nat)
"""
import sys
from story_corpus import FEED
from story_gpt import *

# '그것' 이 가리키는 낱말. 숫자는 Story.key 에서의 자리
IT = {'날아간 모자': '모자', '더운 날': 2, '시장': 2, '요리': 2, '심부름': 2, '밤 줍기': '밤', '집에서 찾기': 2, '두고 온 물건': 2, '주인 찾아 주기': 2, '할머니의 안경': '안경', '친구 생일': 2, '할머니 생신': 2,
      '편지': '편지', '숲속 친구들': 2, '공놀이': '공', '연날리기': '연', '바닷가': '성', '배 타기': '배', '도서관': '책', '이야기 시간': '책', '감기': 2, '친구 병문안': 2, '배탈': '약', '텃밭': 2, '이상한 소리': '소리'}
THERE = {'시장': ['시장'], '심부름': ['가게', '놀이터', '공원'], '두고 온 물건': ['공원', '놀이터', '학교', '도서관', '운동장'], '도서관': ['도서관'], '바닷가': ['바닷가'], '텃밭': ['텃밭'], '꽃씨': ['마당', '화분', '꽃밭'], '밤 줍기': ['산'], '배 타기': ['강가'], '공놀이': ['운동장', '공원', '놀이터'], '이상한 소리': ['창밖', '부엌', '마당', '거실']}


def roles(tok, s, r):
    """이야기 하나에서 (일 이름, 보는 자리, 보이는 자리들) 을 모은다. r 은 [<시작>, …, <끝>]"""
    P = [tok.pieces[i] for i in r]; K = [tok.kinds[i] for i in r]; out = []
    for t in range(1, len(r) - 1):
        nxt, now = P[t + 1], P[t]
        if P[t] == '그것' and s.plot in IT:
            w = IT[s.plot] if isinstance(IT[s.plot], str) else s.key[2] if len(s.key) > 2 else ''
            to = [j for j in range(t) if P[j] == w]
            if to and not (s.plot == '요리' and '묻었다' in P[:t][-3:]): out += [('그것 → 가리키는 낱말', t, to), ('그것+조사 → 가리키는 낱말', t + 1, to)]
        if P[t] == '거기' and s.plot in THERE:
            to = [j for j in range(t) if P[j] in THERE[s.plot]]
            if to: out += [('거기 → 가리키는 곳', t, to[-1:]), ('거기+조사 → 가리키는 곳', t + 1, to[-1:])]
        if K[t + 1] == '이름' and r[t + 1] in r[1:t + 1]: out.append(('다시 나올 이름의 앞자리 → 그 이름', t, [j for j in range(t + 1) if r[j] == r[t + 1]]))
        if K[t + 1] in ('물건', '음식', '동물') and r[t + 1] in r[1:t + 1]: out.append(('다시 나올 물건·음식·동물의 앞자리 → 그 낱말', t, [j for j in range(t + 1) if r[j] == r[t + 1]]))
        if r[t] in r[1:t]:
            before = [j for j in range(1, t) if r[j] == r[t]]
            out.append(('같은 낱말 → 앞에 나온 같은 낱말', t, before))
            if K[t] not in ('조사', '부호'): out.append(('되풀이된 낱말 → 앞에서 그 낱말 다음에 온 조각', t, [j + 1 for j in before]))
        if nxt in ('웃으셨다', '말씀하셨다', '주셨다', '기뻐하셨다', '오셨다', '만드셨다', '들려주셨다'):
            to = [j for j in range(t + 1) if P[j] in ELDERS]
            if to: out.append(('높임말 움직임말의 앞자리 → 어른', t, to))
        if nxt in NUMBER and any(P[j] in NUMBER for j in range(t + 1)): out.append(('수의 앞자리 → 앞에 나온 수', t, [j for j in range(t + 1) if P[j] in NUMBER]))
        if K[t + 1] in ('움직임', '느낌', '맛') and now != '.':
            to = [j for j in range(t - 1, 0, -1) if K[j] in ('이름', '사람', '동물') and P[j + 1] in ('##는', '##은', '##가', '##이')][:1]
            if to: out.append(('움직임말의 앞자리 → 가장 가까운 임자말', t, to))
        if now == '.':
            out.append(('마침표 → 앞 문장의 마침표들', t, [j for j in range(1, t) if P[j] == '.']))
        if K[t] == '조사': out.append(('조사 → 바로 앞 낱말', t, [t - 1]))
    out += [('모든 자리 → 바로 앞 조각', t, [t - 1]) for t in range(1, len(r) - 1)]
    out += [('모든 자리 → 자기 자신', t, [t]) for t in range(1, len(r) - 1)]
    out += [('모든 자리 → <시작>', t, [0]) for t in range(1, len(r) - 1)]
    return [q for q in out if q[2] and q[1] < len(r) - 1]


@torch.no_grad()
def looks(m, D, S):
    """{일: ([층][머리] 평균 주목, 보이는 자리에 고르게 보았을 때의 값, 본 횟수, [층][머리] <시작>과 자기 자신을 빼고 가장 많이 본 자리가 그곳인 비율)}"""
    L, H = m.config['layers'], m.config['heads']; acc = {}
    rows = D.ids(S)
    for i in range(0, len(rows), 100):
        at = []; m(padded(rows[i:i + 100]), attn=at); A = torch.stack(at).numpy()          # [층, 이야기, 머리, 보는, 보이는]
        for b, (s, r) in enumerate(zip(S[i:i + 100], rows[i:i + 100])):
            for name, t, to in roles(D.tok, s, r):
                a = acc.setdefault(name, [np.zeros((L, H)), 0., 0, np.zeros((L, H))]); row = A[:, b, :, t, :t + 1]
                a[0] += row[..., to].sum(-1); a[1] += len(to) / (t + 1); a[2] += 1
                z = row.copy(); z[..., 0] = 0
                if t not in to: z[..., t] = 0
                a[3] += np.isin(z.argmax(-1), to)
    return {k: (a[0] / a[2], a[1] / a[2], a[2], a[3] / a[2]) for k, a in acc.items()}


def answers(tok, s, r):
    """끄기 실험에서 손실을 잴 조각들: (갈래, 맞혀야 할 조각의 자리)"""
    P = [tok.pieces[i] for i in r]; K = [tok.kinds[i] for i in r]; out = []
    for t in range(2, len(r)):
        old = r[t] in r[1:t]
        if K[t] == '이름': out.append(('다시 나온 이름' if old else '처음 나온 이름', t))
        if K[t] in ('물건', '음식', '동물'): out.append(('다시 나온 물건·음식·동물' if old else '처음 나온 물건·음식·동물', t))
        if K[t] == '조사': out.append(('조사', t))
        if K[t] == '부호': out.append(('마침표', t))
        if K[t] == '맛' and '그것' in P[max(0, t - 5):t]: out.append(('그것은 뒤의 맛', t))
        if K[t] in ('움직임', '느낌'): out.append(('높임말' if P[t] in ('웃으셨다', '말씀하셨다', '주셨다', '기뻐하셨다', '오셨다', '만드셨다', '들려주셨다') else '움직임·느낌', t))
        if P[t] in NUMBER and any(x in NUMBER for x in P[:t]): out.append(('뒤에 나온 수', t))
        if P[t] in ('그것', '거기'): out.append(('그것·거기', t))
        out.append(('모두', t))
    return out


@torch.no_grad()
def losses(m, D, S, drop=()):
    rows = D.ids(S); acc = {}
    for i in range(0, len(rows), 250):
        x = padded(rows[i:i + 250]); lp = m(x, drop=drop).log_softmax(-1); own = -lp[:, :-1].gather(-1, x[:, 1:, None])[..., 0].numpy()
        for b, (s, r) in enumerate(zip(S[i:i + 250], rows[i:i + 250])):
            for name, t in answers(D.tok, s, r): a = acc.setdefault(name, [0., 0]); a[0] += own[b, t - 1]; a[1] += 1
    return {k: (a / n, n) for k, (a, n) in acc.items()}


def twice(m, D, n=200, k=20, seed=0):
    """아무 낱말이나 k개를 늘어놓고 한 번 더 되풀이한다. 둘째 바퀴에서 '앞에서 이 낱말 다음에 온 조각'을 보는가, 다음 낱말을 맞히는가"""
    g = np.random.default_rng(seed); w = np.array([i for i, p in enumerate(D.tok.pieces) if i >= 5 and not p.startswith(GLUE)])
    x = np.stack([g.choice(w, k, replace=False) for _ in range(n)]); x = torch.from_numpy(np.concatenate([np.full((n, 1), BOS), x, x], 1)); at = []
    with torch.no_grad(): z = m(x, attn=at)
    A = torch.stack(at); q = torch.arange(k + 1, 2 * k); hit = (z[:, q].argmax(-1) == x[:, q + 1]).float().mean().item()
    return A[:, :, :, q, q - k + 1].mean((1, 3)).numpy(), hit


if __name__ == '__main__':
    torch.set_num_threads(int(os.environ.get('STORY_THREADS', 2))); D = load(60000)
    if len(sys.argv) > 1: m = GPT(len(D.tok.pieces), **SIZE['gpt']); m.load_state_dict(torch.load(sys.argv[1])['state']); m.eval()
    else: m = read_gpt()
    S = D.test[:1200]; L, H = m.config['layers'], m.config['heads']; tags = [f'{l}.{h}' for l in range(L) for h in range(H)]
    print('머리(층.번호)는 0부터 센다', flush=True); print(f'{"보는 자리 → 보이는 자리: 평균 주목":40s}  고르면   횟수 ', '  '.join(tags))
    for k, (a, base, n, top) in looks(m, D, S).items():
        print(f'{k:40s} {base:6.3f} {n:6d} ', ' '.join(f'{v:4.2f}' for v in a.ravel())); print(f'{"":40s} {"":6s} {"으뜸":>4s} ', ' '.join(f'{v:4.2f}' for v in top.ravel()))
    a, hit = twice(m, D); print(f'{"낱말 20개를 두 번 되풀이할 때":40s} 맞힌 비율 {hit:.2f}', ' '.join(f'{v:4.2f}' for v in a.ravel()))
    S = D.test[:1500]; base = losses(m, D, S); off = {(l, h): losses(m, D, S, [(l, h)]) for l in range(L) for h in range(H)}
    print(f'\n{"머리를 껐을 때 늘어난 손실":30s}  원래   횟수 ', '  '.join(tags))
    for k, (v, n) in base.items(): print(f'{k:30s} {v:6.3f} {n:6d} ', ' '.join(f'{off[l, h][k][0] - v:4.2f}' for l in range(L) for h in range(H)))
