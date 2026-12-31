"""작은 이야기 세계를 배우는 모델들이 함께 쓰는 부품: 자료 읽기, 토크나이저, 학습 고리, 재기, 내보내기.

    from story_common import *
    D = load()                              # 배운 이야기, 안 배운 이야기, 토크나이저
    m = MyModel(len(D.tok.pieces))          # forward(ids[B, T]) → logits[B, T, V]
    fit(m, D, steps=8000)                   # 다음 조각 맞히기로 학습
    print(perplexity(m, D.test))            # 안 배운 이야기에서 재기
    export(m, 'src/worlds/story/lstm.json') # 8비트로 줄여 내보내기 (nn.ts 의 unpack 이 읽는다)

자료는 story_corpus.py 가 그때그때 만들어 낸다(6만 편에 20초쯤). STORY_CACHE 에 폴더를 적어 두면 거기에 담아 두고 다시 쓴다.
"""
import json, math, os, pathlib, pickle, random, sys, time
from dataclasses import dataclass
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from export_weights import pack, save, unpacked
from story_corpus import ELDERS, NAMES, TOPICS, WILD, Story, make

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORLD = ROOT / 'src/worlds/story'
CTX = 64                                     # 모델이 한 번에 보는 조각 수
SPECIAL = ['<빈칸>', '<모름>', '<시작>', '<끝>', '<가림>']
PAD, UNK, BOS, EOS, MASK = range(5)
GLUE = '##'                                  # 앞말에 붙는 조각 표시: '##가' 는 앞에 공백이 없다

# 조각의 갈래. 화면에서 색을 나누거나, 비슷한 낱말끼리 모이는지 볼 때 쓴다.
KIND = {
    '이름': '민수 지우 유나 서아 은호 태오 보라 하준이 서연이 지민이 예은이 도윤이',
    '사람': '할머니 할아버지 엄마 아빠 선생님 아저씨 동생 친구 가족 의사 사람',
    '동물': '고양이 강아지 토끼 다람쥐 곰 오리 거북이 참새 새 나비 물고기',
    '음식': '사과 귤 딸기 배 수박 떡 빵 김밥 만두 국수 고구마 옥수수 감자 토마토 쿠키 케이크 아이스크림 죽 차 우유 달걀 쌀 생선 당근 도토리 약',
    '물건': '우산 모자 장갑 목도리 책 인형 공 연필 열쇠 지갑 가방 구슬 연 그림 사진 편지 답장 선물 종이 안경 손전등 장화 옷 이불 수건 침대 소파 의자 책상 식탁 서랍 상자 바구니 화분 꽃병 주머니 문 창문 벽 우체통 썰매 자전거 막대기 성 모래 조개 눈사람 가루 불',
    '곳': '집 학교 공원 놀이터 운동장 도서관 시장 가게 병원 바닷가 바다 강가 연못 숲 산 언덕 마당 텃밭 꽃밭 부엌 거실 방 길 하늘 세상 밖 창밖 곳 위 밑 뒤 옆 앞 안 속',
    '날씨와 자연': '비 눈 바람 해 구름 먹구름 무지개 첫눈 날씨 햇볕 그늘 별 달 물 물웅덩이 파도 꽃 꽃씨 싹 나무',
    '때': '아침 저녁 밤 오후 오늘 그날 날 어느 다음 며칠 하루 종일 일요일 봄 여름 가을 겨울 때 그때 처음 한참 동안 전 밤새 밤늦게 이제 곧 벌써 일찍 날마다 갑자기 마침내 계속',
    '몸': '손 머리 목 코 귀 무릎 등 몸 날개 꼬리 고개 땀 힘',
    '일': '이야기 옛날이야기 생일 생신 심부름 여행 소풍 숨바꼭질 달리기 춤 노래 박수 꿈 잠 낮잠 늦잠 소원 감기 열 소리 목소리 냄새 말 이름 차례 기분 마음 걱정 신 것 줄',
    '색': '빨간 노란 파란 하얀 초록 빨갛고 노랗고 빨갛게 하얗게 하얬다',
    '맛': '달콤했다 고소했다 맛있었다 부드러웠다 새콤하고 아삭하고 시원하고 따뜻하고 뜨겁고 고소하고 바삭하고 부드럽고 쫄깃하고 차갑고 맛있는 고소한 맛있게 맛있다고',
    '느낌': '웃었다 웃으셨다 웃으며 울고 울지 슬펐다 즐거웠다 기뻐했다 기뻐하셨다 기뻐서 놀랐다 놀라 궁금했다 무서워서 무섭지 좋았다 고맙다고 사랑한다고 재미있었다 재미있는 재미있어서 아팠다 아파서 아파 아프지 아프다는 아팠지만 고팠다 고파 고파서 고픈 싶었다 싶다고 용감했다',
    '수': '한 두 세 네 다섯 여섯 하나 하나씩 개 마리 둘 모두',
    '가리킴': '그것 거기 그 아무',
    '이음': '그런데 그래서 그리고 하지만',
    '꾸밈': '작은 큰 커다란 긴 예쁜 귀여운 아끼는 좋은 이상한 조용한 따뜻한 시원한 깜깜한 젖은 다친 남은 아주 정말 참 너무 많이 조금 조금씩 조금만 다 더 또 다시 꼭 푹 함께 같이 혼자 활짝 환하게 크게 높이 멀리 천천히 얼른 바로 금방 가만히 조용히 조심조심 살살 신나게 세게 힘껏 나란히 깜짝 깜빡 자꾸 가득 그대로 졸졸 쌩쌩 펑펑 꽁꽁 주룩주룩 데굴데굴 반짝반짝 무럭무럭 없이',
    '움직임': '''주었다 주셨다 드렸다 갔다 가셨다 왔다 오셨다 있었다 계셨다 없었다 먹었다 마셨다 했다 되었다 났다 나왔다 나갔다 나섰다 들었다 들어갔다 말했다 말씀하셨다 보았다 보였다 읽었다 썼다 그렸다 만들었다 만드셨다
        샀다 골랐다 준비했다 땄다 캤다 주웠다 심었다 자랐다 피었다 잤다 누웠다 앉았다 숨었다 찾았다 찾아보았다 찾아왔다 만났다 다가왔다 따라왔다 데려왔다 데려갔다 달려갔다 뛰어갔다 달렸다 걸었다 걸렸다 올라갔다 내려갔다 지나갔다 날아갔다 날았다 날렸다
        떨어졌다 떨어져 떠났다 떴다 떠 띄웠다 놀았다 불렀다 불었다 소리쳤다 쳤다 찼다 탔다 배웠다 넘어졌다 일어났다 이겼다 빨랐다 느렸다 넣었다 담았다 꺼냈다 놓았다 돌려주었다 돌려드렸다 잃어버렸다 잃어버리셨다 잃었다 사라졌다 남았다 많았다 가득했다 쌓았다 쌓였다 무너뜨렸다 물들었다
        빠졌다 내렸다 쏟아졌다 그쳤다 녹았다 묻었다 젖었다 열었다 폈다 켰다 감았다 꼈다 둘렀다 멨다 꽂았다 안았다 흔들었다 빌었다 빌렸다 세었다 찍었다 꾸었다 추었다 바라보았다 초대했다 시키셨다 들려주셨다 살았다 나았다 빛났다 흘렸다 따뜻했다 따뜻해졌다 시원해졌다 더웠다 조용했다 못했다 않았다
        가고 오고 먹고 마시고 들고 안고 잡고 타고 신고 끼고 쓰고 두고 두르고 덮고 감고 뜨고 씻고 맡고 맞고 물고 받고 보고 읽고 찾고 꾸고 자고 만나고 나서 나와서 와서 가서 사서 서 앉아 누워 모여 되어 와 일어나 다쳐서 달려가서 굴려서 끝나고 끝나자 끝나기 되자 되었지만 그치고 그치자 나오자 열고 열자 주자 달리자 부르자 지자
        질 먹을 드릴 숨을 나오는 사는 오는 가는 부는 자는 찬 온 내리던 지나가던 숙이고 숙인 비비며 치며 대고 앉아 넘어졌지만 얼었지만 젖었지만 불렀지만 찾아보았지만 보이지 오지 가지 날지 나오지 쉬지 찾지 덥지 잃어버리지 않고 않기로 먹기로 챙기기로 없고 없어서 잊고 가려고 잡으려고 쓰자고 자라고 예쁘다고 든다고 마르다고 보인다고
        알고 보니 나누어 만들어 읽어 씌워 찾아 안아 꺼내 끓여 구워 닦아 발라 만져 쓰다듬어 칭찬해 지어 알려 불러 둘러 내려 잡아 보여 덮어 날아가 굴러가 세어 세다가 들어 사 꺼 따라 기다리고''',
}


class Tokenizer:
    """어절마다 앞에서부터 가장 긴 조각을 떼어 낸다. 모르는 말은 <모름>, 그 뒤의 아는 조사는 살린다"""

    def __init__(self, pieces, kinds):
        self.pieces, self.kinds = pieces, kinds
        self.id = {p: i for i, p in enumerate(pieces)}
        self.long = max(len(p) for p in pieces)

    def word(self, w):
        """어절 하나를 조각 번호로. 끝까지 아는 조각으로 나눌 수 없으면 None"""
        def go(i, glue):
            if i == len(w): return []
            for n in range(min(self.long, len(w) - i), 0, -1):
                k = self.id.get((GLUE if glue else '') + w[i:i + n])
                if k is not None:
                    rest = go(i + n, True)
                    if rest is not None: return [k, *rest]
            return None
        def tail(i):
            if i == len(w): return []
            for n in range(min(self.long, len(w) - i), 0, -1):
                k = self.id.get(GLUE + w[i:i + n])
                if k is not None:
                    rest = tail(i + n)
                    if rest is not None: return [k, *rest]
            return None
        got = go(0, False)
        if got is not None: return got
        for i in range(1, len(w)):
            rest = tail(i)
            if rest: return [UNK, *rest]
        return [UNK]

    def encode(self, text): return [k for w in text.split() for k in self.word(w)]
    def decode(self, ids):
        out = ''
        for i in ids:
            if i in (PAD, BOS, EOS): continue
            p = self.pieces[i]
            out += p[len(GLUE):] if p.startswith(GLUE) else (' ' if out else '') + p
        return out

    @classmethod
    def read(cls, path=WORLD / 'vocab.json'):
        v = json.loads(pathlib.Path(path).read_text())
        return cls(v['pieces'], [v['kinds'][k] for k in v['kind']])

    @classmethod
    def build(cls, stories):
        """말뭉치에 나온 조각을 갈래로 묶고, 갈래 안에서는 자주 나오는 것부터 늘어놓는다"""
        n = {}
        for s in stories:
            for p, g in s.pieces: p = GLUE + p if g else p; n[p] = n.get(p, 0) + 1
        kind = {}
        for k, words in KIND.items():
            for w in words.split(): kind.setdefault(w, k)
        names = ['표시', '부호', '조사', *KIND]
        for p in n: kind.setdefault(p, '부호' if p[len(GLUE):] in list('.,!?') else '조사' if p.startswith(GLUE) else None)
        lost = [p for p in n if kind[p] is None]
        if lost: raise ValueError(f'갈래를 정하지 않은 조각: {" ".join(lost)}')
        spare = [w for w in kind if w not in n]
        if spare: print('말뭉치에 나오지 않는 낱말:', ' '.join(spare))
        ps = sorted(n, key=lambda p: (names.index(kind[p]), -n[p], p))
        return cls(SPECIAL + ps, ['표시'] * len(SPECIAL) + [kind[p] for p in ps])

    def write(self, path=WORLD / 'vocab.json'):
        names = list(dict.fromkeys(self.kinds))
        pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
        pathlib.Path(path).write_text(json.dumps({'pieces': self.pieces, 'kinds': names, 'kind': [names.index(k) for k in self.kinds]}, ensure_ascii=False, separators=(',', ':')))


@dataclass
class Data:
    tok: Tokenizer
    train: list           # 배우는 이야기 [Story]
    test: list            # 안 배우는 이야기. (줄거리, 주인공, 중요한 낱말)의 짝이 train 에 한 번도 나오지 않는다

    def ids(self, stories):
        """이야기마다 [<시작>, 조각…, <끝>]"""
        t = self.tok.id
        return [[BOS, *(t[GLUE + p if g else p] for p, g in s.pieces), EOS] for s in stories]


def load(n=60000, seed=1, tok=None):
    cache = os.environ.get('STORY_CACHE'); f = pathlib.Path(cache or '.') / f'story-{n}-{seed}.pkl'
    if cache and f.exists(): S = pickle.loads(f.read_bytes())
    else:
        S = make(n, seed)
        if cache: f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(pickle.dumps(S))
    train = [s for s in S if not s.held]; learned = {s.key for s in train}
    return Data(tok or Tokenizer.read(), train, [s for s in S if s.held and s.key not in learned])


def padded(rows, length=CTX):
    """길이가 다른 줄을 <빈칸> 으로 채워 [N, length] 로"""
    out = np.full((len(rows), length), PAD, dtype=np.int64)
    for i, r in enumerate(rows): out[i, :min(length, len(r))] = r[:length]
    return torch.from_numpy(out)


class Feeder:
    """학습 묶음을 만든다. 이야기를 한 줄로 이어 붙인 뒤 CTX+1 조각씩 잘라 (x, 한 칸 뒤의 y) 로 준다.
    aligned 만큼은 <시작> 에서 시작하고, 나머지는 아무 데서나 시작한다(긴 글을 창을 밀며 쓸 때도 잘 이어 쓰게).
    unknown 만큼은 낱말 하나를 <모름> 으로 바꾼다(처음 보는 이름이 들어와도 이어 쓰게)"""

    def __init__(self, data, batch=32, seed=0, aligned=.7, unknown=.1, ctx=CTX):
        self.r, self.batch, self.aligned, self.unknown, self.ctx = np.random.default_rng(seed), batch, aligned, unknown, ctx
        self.rows = data.ids(data.train); self.plain = np.array([i >= len(SPECIAL) and not p.startswith(GLUE) for i, p in enumerate(data.tok.pieces)])
        self.shuffle()
    def shuffle(self):
        order = self.r.permutation(len(self.rows))
        self.flat = np.concatenate([self.rows[i] for i in order]).astype(np.int64)
        self.head = np.cumsum([0, *(len(self.rows[i]) for i in order)])[:-1]
        self.head = self.head[self.head + self.ctx + 1 < len(self.flat)]; self.used = 0
    def __call__(self):
        a = self.r.choice(self.head, self.batch); b = self.r.integers(0, len(self.flat) - self.ctx - 1, self.batch)
        at = np.where(self.r.random(self.batch) < self.aligned, a, b)
        self.used += self.batch * self.ctx
        w = self.flat[at[:, None] + np.arange(self.ctx + 1)]; x, y = w[:, :-1].copy(), w[:, 1:].copy()
        for i in np.flatnonzero(self.r.random(self.batch) < self.unknown):
            c = self.r.choice(x[i][self.plain[x[i]]]); x[i][x[i] == c] = UNK; y[i][y[i] == c] = PAD
        if self.used > len(self.flat): self.shuffle()
        return torch.from_numpy(x), torch.from_numpy(y)


def next_loss(model, batch):
    """다음 조각 맞히기의 교차 엔트로피"""
    x, y = batch
    return F.cross_entropy(model(x).flatten(0, 1), y.flatten(), ignore_index=PAD)


def hide(x, rate=.15, V=None, g=None):
    """BERT 처럼 조각의 rate 만큼을 가린다: 열에 여덟은 <가림>, 하나는 아무 조각, 하나는 그대로. (가린 x, 맞혀야 할 y) 를 돌려준다. y 는 가리지 않은 자리가 <빈칸>"""
    pick = (torch.rand(x.shape, generator=g) < rate) & (x >= len(SPECIAL)); y = torch.where(pick, x, PAD); u = torch.rand(x.shape, generator=g)
    z = torch.where(pick & (u < .8), MASK, x)
    return torch.where(pick & (u >= .9), torch.randint(len(SPECIAL), V, x.shape, generator=g), z), y


def hidden_loss(model, batch):
    """가린 낱말 맞히기의 교차 엔트로피 (BERT). model 은 앞뒤를 모두 본다. fit(m, D, loss=hidden_loss, score=hidden_score) 로 쓴다"""
    x, y = hide(batch[0], V=model(batch[0][:1, :1]).shape[-1])
    return F.cross_entropy(model(x)[y != PAD], y[y != PAD])


@torch.no_grad()
def hidden_score(model, data, n=500):
    """안 배운 이야기에서 가린 낱말 맞히기의 손실. 가리는 자리는 언제나 같다"""
    was = model.training; model.eval(); x = padded(data.ids(data.test[:n])); x, y = hide(x, V=len(data.tok.pieces), g=torch.Generator().manual_seed(0)); L = F.cross_entropy(model(x)[y != PAD], y[y != PAD]).item()
    model.train(was)
    return L


def next_score(model, data, n=500): return evaluate(model, data.ids(data.test[:n]))


def fit(model, data, steps=8000, batch=32, lr=4e-3, seed=0, loss=next_loss, score=next_score, decay=.01, warm=200, log=500, feed=None, threads=2):
    """AdamW + 천천히 올렸다 코사인으로 내리는 학습률. log 걸음마다 손실을 재어 [(걸음, 배우는 동안의 평균, 안 배운 이야기)] 를 돌려준다"""
    torch.set_num_threads(threads); torch.manual_seed(seed)
    feed = feed or Feeder(data, batch, seed)
    big = [p for p in model.parameters() if p.dim() > 1]; small = [p for p in model.parameters() if p.dim() <= 1]
    opt = torch.optim.AdamW([{'params': big, 'weight_decay': decay}, {'params': small, 'weight_decay': 0}], lr=lr, betas=(.9, .98))
    hist, t0, acc = [], time.time(), []
    for i in range(1, steps + 1):
        for g in opt.param_groups: g['lr'] = lr * min(i / warm, .5 * (1 + math.cos(math.pi * i / steps)) * .97 + .03)
        L = loss(model, feed()); opt.zero_grad(set_to_none=True); L.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1.); opt.step(); acc.append(L.item())
        if i % log == 0 or i == steps:
            t = score(model, data)
            hist.append((i, float(np.mean(acc)), t)); acc = []
            print(f'{i:6d}  배운 것 {hist[-1][1]:.4f}  안 배운 것 {t:.4f}  퍼플렉시티 {math.exp(t):.3f}  {time.time() - t0:.0f}초', flush=True)
    return hist


@torch.no_grad()
def evaluate(model, rows, batch=250):
    """이야기 하나를 <시작> 부터 <끝> 까지 맞힐 때의 조각당 평균 손실(nat)"""
    was = model.training; model.eval(); s = n = 0
    for i in range(0, len(rows), batch):
        x = padded(rows[i:i + batch]); y = F.pad(x[:, 1:], (0, 1), value=PAD)
        s += F.cross_entropy(model(x).flatten(0, 1), y.flatten(), ignore_index=PAD, reduction='sum').item(); n += (y != PAD).sum().item()
    model.train(was)
    return s / n


def perplexity(model, data, stories): return math.exp(evaluate(model, data.ids(stories)))


@torch.no_grad()
def sample(model, tok, prefix='', T=1.0, seed=0, top_p=1.0, n=CTX):
    """<시작> 뒤에 prefix 를 놓고 <끝> 이 나올 때까지 이어 쓴다"""
    g = torch.Generator().manual_seed(seed); ids = [BOS, *tok.encode(prefix)]; model.eval()
    while len(ids) < n and ids[-1] != EOS:
        p = torch.softmax(model(torch.tensor([ids]))[0, -1] / max(T, 1e-6), -1)
        if top_p < 1:
            v, k = p.sort(descending=True); keep = v.cumsum(0) - v < top_p
            p = torch.zeros_like(p).scatter(0, k[keep], v[keep])
        ids.append(int(torch.multinomial(p, 1, generator=g)))
    return tok.decode(ids)


def export(model, path, data=None, big=2048):
    """8비트로 줄여 저장하고, 줄인 뒤의 손실을 다시 재어 준다. 모델에는 줄인 값이 들어간 채로 남는다"""
    d = save(model.state_dict(), ROOT / path, big=big)
    before = evaluate(model, data.ids(data.test)) if data else None
    model.load_state_dict({k: torch.from_numpy(v).reshape(model.state_dict()[k].shape) for k, v in unpacked(d).items()})
    if data: print(f'안 배운 이야기 {len(data.test)}편: 손실 {before:.4f} → 8비트 {evaluate(model, data.ids(data.test)):.4f}')
    return d


if __name__ == '__main__':
    # 어휘를 만들고 토크나이저를 검사한다
    S = make(60000, 1); tok = Tokenizer.build([s for s in S if not s.held]); tok.write(); D = load(60000, 1, tok); bad = 0
    for s, ids in zip(S, D.ids(S)):
        if tok.encode(s.text) != ids[1:-1] or tok.decode(ids) != s.text: bad += 1; print('다름:', s.text, tok.encode(s.text), ids) if bad < 5 else None
    print(f'어휘 {len(tok.pieces)}개, 배우는 이야기 {len(D.train)}편, 안 배우는 이야기 {len(D.test)}편, 잘못 나눈 이야기 {bad}편')
    print('조각 수', sum(map(len, D.ids(D.train))), '평균', np.mean([len(x) for x in D.ids(D.train)]), '가장 긴 것', max(map(len, D.ids(S))))
