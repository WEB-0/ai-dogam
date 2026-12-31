"""지어낸 마을의 안내문, 물음과 답, 도구를 쓰는 풀이 기록을 만든다. lookup.py 가 이 글로 작은 언어모델을 가르친다.

    python tools/train/lookup_world.py        # 보기 글 몇 편과 어휘 크기를 찍어 본다
    python tools/train/lookup_world.py vocab  # src/worlds/lookup/ 의 vocab.json 과 village.json 을 쓴다

글 한 편마다 마을을 새로 지어낸다. 그래서 모델은 '도서관이 몇 시에 닫는지'를 외울 수 없고, 앞에 놓인 안내문에서 읽어 내는 법과
안내문이 없을 때 가장 흔한 값으로 답하는 버릇을 함께 배운다. 화면에 나오는 마을(village.json)은 배울 때 쓰지 않는다.
"""
import json, pathlib, random, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORLD = ROOT / 'src/worlds/lookup'

# ───────────────────────── 어휘 ─────────────────────────
SPECIAL = ['<빈칸>', '<모름>', '<시작>', '<끝>', '<안내문>', '<물음>', '<답>', '<출처>', '<도구>', '<오늘>', '<생각>', '<행동>', '<결과>']
PAD, UNK, BOS, EOS = range(4)
GLUE = '##'
PLACES = '도서관 수영장 박물관 체육관 식물원 천문대 미술관 눈썰매장 목욕탕 영화관 과학관 동물원 공연장 장난감방 공구방 악기방'.split()
LEND = {'도서관': '책', '장난감방': '장난감', '공구방': '공구', '악기방': '악기'}
DAYS = '월요일 화요일 수요일 목요일 금요일 토요일 일요일'.split()
WORDS = PLACES + list(LEND.values()) + DAYS + '''
    지난해 이용 시간 요금 입장료 쉬는 날 빌리는 기간
    오전 오후 매주 열고 닫습니다 엽니다 문 여는 닫는 때 어른 어린이 냅니다 한 사람 받습니다 쉽니다 동안 빌려줍니다 빌린 안 돌려줘야 합니다 같은 같습니다 시각 요일
    수영모 실내화 음식 사진 비 많이 오면 꼭 써야 가져오세요 가지고 들어갈 수 없습니다 찍지 마세요 열지 않습니다 번 들어갑니다 늦으면 먼저 전화 주세요 자리 모자라면 조용히 해 주차장
    몇 시 여나요 열어요 하나요 닫나요 닫아요 언제 무슨 쉬나요 쉬어요 얼마 가면 며칠 빌려주나요 빌릴 있나요 빌리면 줄 때까지
    열어 닫아 쉬어 해요 빌려줘요 같다고 명
    모두 오늘 표 사면 짜리 알아야 몫 더해야 곱해야 더하면 곱하면 됩니다 뒤 답 알았습니다 알고 있습니다 그날 네 아니요 찾아야 하니
    찾기 계산기 달력 [ ] × +'''.split() + [str(i) for i in range(100)]
ENDS = '''은 는 이 가 을 를 과 와 에 에서 부터 까지 마다 도 으로 로 인가요 예요 야 인지 이고 이라 입니다 라 짜리
    . , ? : 시 월 일 원 명 번 장 ,000 ,100 ,200 ,300 ,400 ,500 ,600 ,700 ,800 ,900'''.split()
VOCAB = SPECIAL + list(dict.fromkeys(WORDS)) + [GLUE + e for e in ENDS]
ID = {p: i for i, p in enumerate(VOCAB)}
LONG = max(map(len, VOCAB))
#: 답을 가르는 조각. 배울 때 더 무겁게 셈한다
KEY = {ID[p] for p in [str(i) for i in range(100)] + DAYS + PLACES + ['네', '아니요', '찾기', '계산기', '달력', '<끝>', '<행동>', '<답>'] + [f'{GLUE},{i}00' for i in range(10)]}


def split(w, i=0, glue=False):
    """어절을 아는 조각으로 나눈다. 긴 조각부터 떼어 보고, 막히면 되돌아온다"""
    if i == len(w): return []
    for n in range(min(LONG, len(w) - i), 0, -1):
        k = ID.get((GLUE if glue else '') + w[i:i + n])
        if k is None: continue
        rest = split(w, i + n, True)
        if rest is not None: return [k, *rest]
    return None


MEMO = {}


def encode(text):
    out = []
    for w in text.split():
        got = MEMO.get(w)
        if got is None:
            got = split(w)
            if got is None: raise ValueError(f'모르는 낱말: {w}  ({text})')
            MEMO[w] = got
        out += got
    return out


def decode(ids):
    out = ''
    for i in ids:
        p = VOCAB[i]
        if p in ('<빈칸>',): continue
        out += p[2:] if p.startswith(GLUE) else (' ' if out else '') + p
    return out


PAIR = {'은': '는', '이': '가', '을': '를', '과': '와'}


def J(w, j):
    """받침에 맞는 조사를 붙인다"""
    return w + (j if (ord(w[-1]) - 0xAC00) % 28 else PAIR[j])


# ───────────────────────── 마을의 사실 ─────────────────────────
# 실제 안내문에서도 그렇듯 흔한 값이 있다. 안내문 없이 물으면 모델은 이 가운데 가장 흔한 값을 답하게 된다.
PRIOR = {
    'open': ({9: 45, 10: 28, 8: 10, 7: 7, 11: 5, 6: 5}, lambda r: r.randint(1, 12)),
    'close': ({6: 46, 5: 15, 7: 12, 8: 10, 9: 10, 10: 5, 4: 2}, lambda r: r.randint(1, 12)),
    'adult': ({3000: 32, 5000: 16, 2000: 12, 4000: 12, 2500: 7, 3500: 7, 6000: 5, 4500: 4, 1500: 3, 8000: 2}, lambda r: 500 * r.randint(2, 24) if r.random() < .7 else 100 * r.randint(10, 120)),
    'child': ({1500: 32, 1000: 20, 2000: 20, 2500: 10, 3000: 10, 3500: 4, 4000: 4}, lambda r: 500 * r.randint(2, 18) if r.random() < .7 else 100 * r.randint(10, 90)),
    'rest': ({'월요일': 50, '화요일': 12, '일요일': 12, '수요일': 8, '목요일': 7, '금요일': 6, '토요일': 5}, lambda r: r.choice(DAYS)),
    'loan': ({14: 44, 7: 25, 10: 10, 5: 7, 21: 5, 3: 5, 20: 4}, lambda r: r.randint(2, 30)),
}
STRAY = .15   # 흔한 값이 아니라 아무 값이나 나오는 몫. 처음 보는 값도 베껴 쓰게 한다
DRAW = {k: (list(v), list(v.values()), f) for k, (v, f) in PRIOR.items()}
TOPIC = {'open': '시간', 'close': '시간', 'adult': '요금', 'child': '요금', 'rest': '쉬는 날', 'loan': '기간'}
ASKS = {'시간': ('open', 'close'), '요금': ('adult', 'child'), '쉬는 날': ('rest',), '기간': ('loan',)}
TITLE = {'시간': '이용 시간', '요금': '요금', '쉬는 날': '쉬는 날', '기간': '빌리는 기간'}


def draw(r, attr):
    vals, wts, stray = DRAW[attr]
    return stray(r) if r.random() < STRAY else r.choices(vals, wts)[0]


def facts(r, topic, uniform=False):
    return {a: PRIOR[a][1](r) if uniform else draw(r, a) for a in ASKS[topic]}


SPARE = ['수영모를 꼭 써야 합니다.', '실내화를 가져오세요.', '음식은 가지고 들어갈 수 없습니다.', '사진은 찍지 마세요.', '비가 많이 오면 열지 않습니다.', '늦으면 들어갈 수 없습니다.', '먼저 전화를 주세요.', '조용히 해 주세요.', '주차장은 없습니다.']


def body(r, p, topic, f, k=None):
    """안내문의 본문. k 를 주면 그 번째 꼴로 쓴다"""
    i = LEND.get(p, '책')
    if topic == '시간': t = [f'오전 {f["open"]}시에 열고 오후 {f["close"]}시에 닫습니다.', f'오전 {f["open"]}시부터 오후 {f["close"]}시까지 문을 엽니다.', f'여는 시각은 오전 {f["open"]}시, 닫는 시각은 오후 {f["close"]}시입니다.']
    elif topic == '요금': t = [f'어른 {f["adult"]:,}원, 어린이 {f["child"]:,}원입니다.', f'어른은 {f["adult"]:,}원, 어린이는 {f["child"]:,}원을 냅니다.', f'한 사람에 어른 {f["adult"]:,}원, 어린이 {f["child"]:,}원을 받습니다.']
    elif topic == '쉬는 날': t = [f'매주 {f["rest"]}에 쉽니다.', f'{f["rest"]}마다 문을 닫습니다.', f'매주 {J(f["rest"], "은")} 문을 열지 않습니다.']
    else: t = [f'{J(i, "은")} {f["loan"]}일 동안 빌려줍니다.', f'빌린 {J(i, "은")} {f["loan"]}일 안에 돌려줘야 합니다.', f'한 번에 {f["loan"]}일까지 {J(i, "을")} 빌려줍니다.']
    return t[r.randrange(len(t)) if k is None else k]


def same(r, topic, q):
    """다른 곳을 보라는 안내문"""
    return {'시간': f'{J(q, "과")} 같은 시각에 열고 닫습니다.', '요금': f'{J(q, "과")} 같습니다.', '쉬는 날': f'{J(q, "과")} 같은 날에 쉽니다.', '기간': f'{J(q, "과")} 같습니다.'}[topic]


def extra(r):
    if r.random() > .35: return ''
    return ' ' + (f'한 번에 {r.randint(5, 60)}명까지 들어갑니다.' if r.random() < .25 else r.choice(SPARE))


def notice(r, n, p, topic, f, old=False, text=None):
    """안내문 한 장. 번호는 글 뒤에 <출처> 로 달아 둔다. 답 뒤에도 같은 꼴로 단다"""
    return f'{"지난해 " if old else ""}{p} {TITLE[topic]}: {text or body(r, p, topic, f)}{extra(r)} <출처> {n}번'


def question(r, p, attr):
    P = J(p, '은')
    if attr == 'open': return r.choice([f'{P} 몇 시에 여나요?'] * 3 + [f'{p} 언제 열어요?', f'{P} 몇 시부터 하나요?', f'{p} 여는 시간이 언제인가요?', f'{P} 몇 시에 문을 여나요?', f'{p} 언제 열어?', f'{p} 몇 시부터 해요?'])
    if attr == 'close': return r.choice([f'{P} 몇 시에 닫나요?'] * 3 + [f'{p} 언제 닫아요?', f'{P} 몇 시까지 하나요?', f'{p} 닫는 시간이 언제인가요?', f'{P} 몇 시에 문을 닫나요?', f'{p} 언제 닫아?', f'{p} 몇 시까지 해요?'])
    if attr == 'rest': return r.choice([f'{P} 무슨 요일에 쉬나요?'] * 3 + [f'{P} 언제 쉬나요?', f'{p} 쉬는 날이 언제인가요?', f'{p} 언제 쉬어요?', f'{p} 언제 쉬어?', f'{p} 무슨 요일에 문 닫아요?'])
    if attr in ('adult', 'child'):
        w = '어른' if attr == 'adult' else '어린이'
        return r.choice([f'{p} {w} 요금은 얼마인가요?'] * 3 + [f'{p} {J(w, "은")} 얼마예요?', f'{w} 한 명이 {p}에 가면 얼마인가요?', f'{p} {w} 입장료는 얼마인가요?', f'{p} {w} 요금 얼마야?', f'{p} {w} 얼마예요?'])
    i = LEND[p]
    return r.choice([f'{J(i, "은")} 며칠 동안 빌려주나요?'] * 3 + [f'{J(i, "은")} 며칠 동안 빌릴 수 있나요?', f'{J(i, "을")} 빌리면 며칠 안에 돌려줘야 하나요?', f'{p}에서 {J(i, "을")} 며칠 동안 빌려주나요?', f'{i} 며칠까지 빌려줘요?'])


def reply(p, attr, v):
    P = J(p, '은')
    if attr == 'open': return f'{P} 오전 {v}시에 엽니다.'
    if attr == 'close': return f'{P} 오후 {v}시에 닫습니다.'
    if attr == 'rest': return f'{P} 매주 {v}에 쉽니다.'
    if attr == 'adult': return f'{p} 어른 요금은 {v:,}원입니다.'
    if attr == 'child': return f'{p} 어린이 요금은 {v:,}원입니다.'
    return f'{J(LEND[p], "은")} {v}일 동안 빌려줍니다.'


# ───────────────────────── 배울 글 ─────────────────────────
VALUE = {ID[p] for p in [str(i) for i in range(100)] + DAYS + [f'{GLUE},{i}00' for i in range(10)]}


class Row:
    """조각 번호(ids)와, 조각마다 배울 때의 무게(w, 0 이면 배우지 않는다)와, 그 값을 베껴 온 자리(src, 없으면 -1)"""
    def __init__(self): self.ids = [BOS]; self.w = [0.]; self.src = [-1]; self.span = (0, 1)
    def add(self, k, w, src): a = len(self.ids); self.ids += k; self.w += w; self.src += src; self.span = (a, len(self.ids)); return self
    def given(self, text): k = encode(text); return self.add(k, [0.] * len(k), [-1] * len(k))
    def write(self, text, frm=()):
        """frm 은 글에 나오는 값(숫자와 요일)마다 베껴 온 자리. 차례대로 짝짓고, 비어 있으면 짐작해서 쓴 값이다"""
        k = encode(text); it = iter(frm); src = [next(it, -1) if i in VALUE and frm else -1 for i in k]
        return self.add(k, [3. if i in KEY else 1. for i in k], src)
    def vals(self, span=None): a, b = span or self.span; return [i for i in range(a, b) if self.ids[i] in VALUE]
    def at(self, span, what):
        """span 안에서 what 값이 적힌 자리들. 돈은 두 조각이다"""
        a, b = span; tok = lambda i: VOCAB[self.ids[i]] if i < b else ''; first = lambda word: next(i for i in range(a, b) if tok(i) == word)
        if what == 'rest': return [next(i for i in range(a, b) if tok(i) in DAYS)]
        if what == 'loan': return [next(i for i in range(a, b) if tok(i).isdigit() and tok(i + 1) == '##일')]
        i = first({'open': '오전', 'close': '오후', 'adult': '어른', 'child': '어린이', 'no': '<출처>'}[what]) + 1
        while not tok(i).isdigit(): i += 1
        return [i, i + 1] if tok(i + 1).startswith('##,') else [i]


def topics(p): return ['시간', '요금', '쉬는 날'] + (['기간'] * 2 if p in LEND else [])


def rag(r):
    """안내문을 몇 장(없거나 여섯 장까지) 앞에 놓고 두세 가지를 묻는다"""
    row = Row()
    if r.random() < .3:
        for _ in range(r.randint(2, 4)):
            p = r.choice(PLACES); a = r.choice(ASKS[r.choice(topics(p))])
            row.given(f'<물음> {question(r, p, a)}').write(f'<답> {reply(p, a, draw(r, a))} <끝>')
        return row
    want = r.choice((1, 2, 2, 3, 3, 4, 5)); docs = []; p0 = r.choice(PLACES); t0 = r.choice(topics(p0)); have = set()
    while len(docs) < want:
        u = r.random()
        if not docs: p, t = p0, t0
        elif u < .55: p = r.choice(PLACES); t = t0 if t0 != '기간' or p in LEND else '시간'   # 같은 갈래, 다른 곳
        elif u < .85: p = p0; t = r.choice(topics(p0))                                          # 같은 곳, 다른 갈래
        else: p = r.choice(PLACES); t = r.choice(topics(p))
        if (p, t) in have: continue
        have.add((p, t)); u = r.random()
        if u > .93: docs.append((p, t, None, False)); continue                                   # 다른 곳을 보라고만 적힌 안내문
        if u > .1: docs.append((p, t, facts(r, t), False))
        if u < .1 or u > .78 and len(docs) < want: docs.append((p, t, facts(r, t), True))        # 지난해 안내문만 있거나, 올해 것과 함께 있다
    r.shuffle(docs); ns = r.sample(range(1, 100), len(docs))
    spans = [row.given(f'<안내문> {notice(r, n, p, t, f, old, None if f else same(r, t, r.choice([x for x in LEND if t == "기간"] or PLACES)))}').span for n, (p, t, f, old) in zip(ns, docs)]
    new = {d[:2] for d in docs if not d[3]}; now = [((n, s), d) for n, d, s in zip(ns, docs, spans) if not d[3] or d[:2] not in new]   # 올해 것이 있으면 올해 것으로 답한다
    every = [(n, d, a) for n, d in now if d[2] for a in ASKS[d[1]]]; r.shuffle(every); every = every[:4]
    # 찾기가 늘 맞지는 않으니, 물은 것이 적혀 있지 않은 글도 섞는다. 글에서 옮겨 적을 값이 없어 안내문 없이 물을 때처럼 흔한 값이 답이 되고, 출처는 달지 않는다
    told = {d[1] for d in docs if d[2]}; lost = [(p, a) for p in {d[0] for d in docs} for t in set(topics(p)) - told for a in ASKS[t]]
    if lost and (not every or r.random() < .3): every.insert(r.randint(0, len(every)), (None, None, r.choice(sorted(lost))))
    for at, d, a in every:
        if not d: p, a = a; row.given(f'<물음> {question(r, p, a)}').write(f'<답> {reply(p, a, draw(r, a))} <끝>'); continue
        (n, s), (p, _, f, _) = at, d; row.given(f'<물음> {question(r, p, a)}').write(f'<답> {reply(p, a, f[a])} <출처> {n}번 <끝>', row.at(s, a) + row.at(s, 'no'))
    return row


MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


class Calendar:
    """요일이 해마다 다르게 시작하는 달력"""
    def __init__(self, r): self.first = r.randrange(7)
    def index(self, m, d): return sum(MONTH[:m - 1]) + d - 1
    def day(self, m, d): return DAYS[(self.first + self.index(m, d)) % 7]
    def after(self, m, d, n):
        i = (self.index(m, d) + n) % 365; k = 0
        while i >= MONTH[k]: i -= MONTH[k]; k += 1
        return k + 1, i + 1
    def day_after(self, m, d, n): return DAYS[(self.first + self.index(m, d) + n) % 7]


TOOLS = ['찾기', '계산기', '달력']
SETS = [(39, '찾기 계산기 달력'), (15, '계산기 달력'), (15, '찾기 달력'), (15, '찾기 계산기'), (4, '찾기'), (4, '계산기'), (4, '달력'), (4, '')]
KINDS = [(35, 'total'), (20, 'due'), (21, 'open'), (14, 'simple'), (10, 'price')]


def people(a, b): return f'어른 {a}명과 어린이 {b}명' if a and b else f'어른 {a}명' if a else f'어린이 {b}명'


def look(r, row, p, topic, f):
    """찾기 도구를 부르고 결과를 받는다. 다른 곳을 보라는 안내문이 나오면 거기를 다시 찾는다. 마지막 안내문이 놓인 자리를 돌려준다"""
    name = TITLE[topic]; q = p; pool = [x for x in PLACES if topic != '기간' or x in LEND]
    hops = r.choices((0, 1, 2, 3), (76, 17, 5, 2))[0]
    row.write(f'<생각> {q} {name}부터 알아야 합니다.')
    for h in range(hops + 1):
        row.write(f'<행동> 찾기 [ {q} {name} ]')
        if h == hops: return row.given(f'<결과> {notice(r, r.randint(1, 99), q, topic, f)}').span
        nx = r.choice([x for x in pool if x != q]); row.given(f'<결과> {notice(r, r.randint(1, 99), q, topic, f, text=same(r, topic, nx))}')
        row.write(f'<생각> {J(nx, "과")} 같다고 합니다. {nx} {name}부터 알아야 합니다.'); q = nx


def agent(r):
    """도구를 쓰는 풀이 기록 하나"""
    row = Row(); tools = r.choices([s for _, s in SETS], [w for w, _ in SETS])[0]; T = tools.split(); kind = r.choices([k for _, k in KINDS], [w for w, _ in KINDS])[0]
    cal = Calendar(r); m = r.randint(1, 12); d = r.randint(1, MONTH[m - 1])
    today = row.given(f'<도구> {tools} <오늘> {m}월 {d}일 {cal.day(m, d)}').vals()[:2]
    if kind == 'price':
        c = PRIOR['adult'][1](r) if r.random() < .5 else draw(r, 'adult'); k = r.randint(2, min(9, 99900 // c))
        q = row.given(f'<물음> {c:,}원짜리 표를 {k}장 사면 모두 얼마인가요?').vals(); got = ()
        if '계산기' in T: got = row.write(f'<생각> {c:,}원에 {k}장을 곱해야 합니다. <행동> 계산기 [ {c:,} × {k} ]', q + q).given(f'<결과> {c * k:,}').vals(); row.write('<생각> 답을 알았습니다.')
        else: row.write(f'<생각> {c:,}원에 {k}장을 곱하면 됩니다.', q)
        row.write(f'<답> 모두 {c * k:,}원입니다. <끝>', got)
        return row
    if kind == 'simple':
        p = r.choice(PLACES); t = r.choice(topics(p)); a = r.choice(ASKS[t]); f = facts(r, t)
        row.given(f'<물음> {question(r, p, a)}'); got = ()
        if '찾기' in T: got = row.at(look(r, row, p, t, f), a); row.write('<생각> 답을 알았습니다.')
        else: row.write('<생각> 답을 알고 있습니다.')
        row.write(f'<답> {reply(p, a, f[a])} <끝>', got)
        return row
    if kind == 'total':
        p = r.choice(PLACES); a, b = r.choice([(r.randint(1, 5), r.randint(1, 6))] * 4 + [(r.randint(2, 8), 0), (0, r.randint(2, 9))]); f = facts(r, '요금'); who = people(a, b)
        k = row.given('<물음> ' + r.choice([f'{J(who, "이")} {p}에 가면 모두 얼마인가요?'] * 2 + [f'{p}에 {J(who, "이")} 가면 얼마예요?'])).vals()
        if '찾기' in T: note = look(r, row, p, '요금', f); start = '<생각> '
        else: note = row.write(f'<생각> {p} 요금은 어른 {f["adult"]:,}원, 어린이 {f["child"]:,}원입니다.').span; start = ''
        s = a * f['adult'] + b * f['child']
        if s > 99900: return agent(r)
        way = '더' if a and b else '곱'; sums = ' + '.join(f'{x:,} × {k}' for x, k in ((f['adult'], a), (f['child'], b)) if k)
        frm = k + [i for w, q in zip([w for w, z in (('adult', a), ('child', b)) if z], k) for i in (*row.at(note, w), q)]; got = ()
        if '계산기' in T: got = row.write(f'{start}{who} 몫을 {way}해야 합니다. <행동> 계산기 [ {sums} ]', frm).given(f'<결과> {s:,}').vals(); row.write('<생각> 답을 알았습니다.')
        else: row.write(f'{start}{who} 몫을 {way}하면 됩니다.', k)
        row.write(f'<답> 모두 {s:,}원입니다. <끝>', got)
        return row
    if kind == 'due':
        p = r.choice(list(LEND)); i = LEND[p]; f = facts(r, '기간'); n = f['loan']
        row.given('<물음> ' + r.choice([f'오늘 {p}에서 {J(i, "을")} 빌리면 언제까지 돌려줘야 하나요?'] * 2 + [f'오늘 {J(i, "을")} 빌리면 언제까지 돌려줘야 해요?']))
        if '찾기' in T: note = look(r, row, p, '기간', f); start = '<생각> '
        else: note = row.write(f'<생각> {J(i, "은")} {n}일 동안 빌려줍니다.').span; start = ''
        k = row.at(note, 'loan'); got = ()
        M, D = cal.after(m, d, n); w = cal.day_after(m, d, n)
        if '달력' in T: got = row.write(f'{start}오늘부터 {n}일 뒤를 알아야 합니다. <행동> 달력 [ {m}월 {d}일 + {n}일 ]', k + today + k).given(f'<결과> {M}월 {D}일 {w}').vals(); row.write('<생각> 답을 알았습니다.')
        else: row.write(f'{start}오늘부터 {n}일 뒤입니다.', k)
        row.write(f'<답> {M}월 {D}일 {w}까지 돌려줘야 합니다. <끝>', got)
        return row
    p = r.choice(PLACES); f = facts(r, '쉬는 날'); n = r.randint(1, 45); M, D = cal.after(m, d, n); w = cal.day_after(m, d, n)
    if '찾기' in T: f['rest'] = r.choice(DAYS)             # 안내문에서 읽을 때는 일곱 요일을 고르게 익혀, 두 요일이 같은지 견주는 법을 배우게 한다
    if r.random() < .35: f['rest'] = w                     # 쉬는 날에 걸리는 경우를 넉넉히 넣는다
    k = row.given('<물음> ' + r.choice([f'{M}월 {D}일에 {J(p, "은")} 문을 여나요?'] * 2 + [f'{p} {M}월 {D}일에 열어요?'])).vals(); got = [-1]
    if '찾기' in T: note = look(r, row, p, '쉬는 날', f); start = '<생각> '
    else: note = row.write(f'<생각> {J(p, "은")} 매주 {f["rest"]}에 쉽니다.').span; start = ''
    if '달력' in T: got = row.write(f'{start}{M}월 {D}일이 무슨 요일인지 알아야 합니다. <행동> 달력 [ {M}월 {D}일 ]', k + k).given(f'<결과> {M}월 {D}일 {w}').vals()[2:]; start = '<생각> '
    row.write(f'{start}쉬는 날은 {f["rest"]}이고 그날은 {w}입니다.', row.at(note, 'rest') + got)
    row.write('<답> 아니요, 쉬는 날입니다. <끝>' if w == f['rest'] else '<답> 네, 문을 엽니다. <끝>')
    return row


def sample(r, share=.6): return rag(r) if r.random() < share else agent(r)


# ───────────────────────── 화면에 나오는 마을 ─────────────────────────
# 장소 | 갈래 | 값 | 본문의 꼴(0–2) | 덧붙이는 말. 갈래 앞의 * 는 지난해 안내문, 값이 =곳 이면 그곳을 보라는 안내문
VILLAGE = [[c.strip() for c in q.split('|')] for q in """도서관 | 시간 | 8 10 | 0 |
도서관 | 기간 | 21 | 1 |
도서관 | 쉬는 날 | 금요일 | 1 |
수영장 | 시간 | 6 9 | 0 | 0
수영장 | 요금 | 4500 2700 | 0 |
수영장 | 쉬는 날 | 수요일 | 0 |
박물관 | 시간 | 9 6 | 1 |
박물관 | 요금 | 3000 1500 | 1 |
박물관 | 쉬는 날 | 월요일 | 2 |
과학관 | 시간 | 10 5 | 2 |
과학관 | 요금 | =미술관 | 0 |
과학관 | 쉬는 날 | 화요일 | 0 |
미술관 | 시간 | 10 7 | 0 | 3
미술관 | 요금 | 6000 3500 | 0 |
미술관 | 쉬는 날 | 월요일 | 1 |
천문대 | 시간 | 11 11 | 1 | 4
천문대 | 요금 | =식물원 | 0 |
천문대 | 쉬는 날 | 일요일 | 0 |
식물원 | 시간 | 7 5 | 0 |
식물원 | 요금 | =천문대 | 0 |
식물원 | 쉬는 날 | 목요일 | 2 |
체육관 | 시간 | 6 10 | 2 | 1
체육관 | 요금 | 2500 1200 | 1 |
체육관 | 쉬는 날 | 일요일 | 1 |
목욕탕 | 시간 | 5 8 | 0 |
목욕탕 | 요금 | 8000 4000 | 2 |
목욕탕 | 쉬는 날 | 화요일 | 0 |
영화관 | 시간 | 9 11 | 1 |
영화관 | 요금 | 7500 5000 | 0 | 2
눈썰매장 | 시간 | 10 4 | 0 |
눈썰매장 | 요금 | 9500 6800 | 1 |
공구방 | 기간 | 5 | 0 |
장난감방 | 기간 | 10 | 2 |
도서관 | *기간 | 14 | 1 |
수영장 | *시간 | 7 8 | 0 | 0
박물관 | *요금 | 2000 1000 | 1 |""".split('\n')]


def village():
    """안내문 36장. n 번호, p 장소, t 갈래, old 지난해 것인가, f 값, text 번호를 뺀 글"""
    out = []; order = list(range(len(VILLAGE))); random.Random(3).shuffle(order); num = {i: k + 1 for k, i in enumerate(order)}
    for i, (p, t, v, k, *x) in enumerate(VILLAGE):
        old = t[0] == '*'; t = t.lstrip('*'); go = v[1:] if v[0] == '=' else None
        f = {} if go else {a: q if a == 'rest' else int(q) for a, q in zip(ASKS[t], v.split())}
        text = f'{"지난해 " if old else ""}{p} {TITLE[t]}: {same(None, t, go) if go else body(None, p, t, f, int(k))}' + (' ' + SPARE[int(x[0])] if x[0] else ''); encode(text)
        out.append(dict(n=num[i], p=p, t=t, old=old, f=f, go=go, text=text))
    return sorted(out, key=lambda q: q['n'])


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'vocab':
        WORLD.mkdir(parents=True, exist_ok=True)
        (WORLD / 'vocab.json').write_text(json.dumps(VOCAB, ensure_ascii=False, separators=(',', ':')))
        v = village(); (WORLD / 'village.json').write_text('[\n' + ',\n'.join('\t' + json.dumps(q, ensure_ascii=False) for q in v) + '\n]\n')
        print(len(VOCAB), '조각', len(v), '장'); sys.exit()
    r = random.Random(1); n = [0] * len(VOCAB); L = []; same_piece = [0, 0]
    for q in range(20000):
        row = sample(r); L.append(len(row.ids))
        for i, j in zip(row.ids, row.src):
            if j >= 0: same_piece[0] += 1; same_piece[1] += row.ids[j] == i
        for i in row.ids: n[i] += 1
        if q < 14: print(decode(row.ids)); print()
    print('베낀 조각', same_piece); print('어휘', len(VOCAB), '평균 길이', sum(L) / len(L), '가장 긴 것', max(L), '99%', sorted(L)[int(.99 * len(L))])
    print('나오지 않는 조각:', [p for p, k in zip(VOCAB, n) if not k]); print('드문 조각:', [(p, k) for p, k in zip(VOCAB, n) if 0 < k < 60])
