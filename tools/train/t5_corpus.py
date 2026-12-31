"""T5(99번)가 배우는 글. 작은 이야기 세계의 사람, 물건, 줄거리로 쓴 서너 문장짜리 이야기와, 그 글로 할 일의 답.
틀과 낱말은 모두 직접 썼고 외부 글은 쓰지 않았다(CC0).

    python tools/train/t5_corpus.py 20          # 이야기 20편과 답을 찍어 본다
    from t5_corpus import make, SCREEN          # make(40000, seed) → [Tale, …]

틀 적는 법은 story_corpus.py 와 같다: 띄어쓰기는 어절 경계, '+' 는 어절 안의 조각 경계, '{주}' 는 자리에 넣는 낱말. 조사는 받침을 보고 고친다.
' | ' 의 왼쪽은 한국어, 오른쪽은 그 문장의 영어. '{밥!}' 는 영어에서 관사를 뺀 것(a carrot → carrot).
한 이야기에서 나오는 답: 영어로 옮긴 것, 문장 끝을 높임말로 바꾼 것, 한 줄로 줄인 것, 갈래 열 가지 가운데 하나, 나오는 아이(나 동물)의 이름.
"""
import itertools, random, re, sys, zlib
from dataclasses import dataclass
from story_corpus import NAMES, join, pieces

EN = dict(zip(NAMES, 'Minsu Jiu Yuna Seoa Eunho Taeo Bora Hajun Seoyeon Jimin Yeeun Doyun'.split())) | {
    '엄마': 'Mom', '아빠': 'Dad', '할머니': 'Grandma', '할아버지': 'Grandpa',
    '빨간': 'red', '노란': 'yellow', '파란': 'blue', '하얀': 'white', '초록': 'green',
    '모자': 'hat', '목도리': 'scarf', '책': 'book', '인형': 'doll', '공': 'ball', '연필': 'pencil', '열쇠': 'key', '지갑': 'wallet', '우산': 'umbrella', '가방': 'bag', '구슬': 'marble',
    '공원': 'park', '놀이터': 'playground', '도서관': 'library', '부엌': 'kitchen', '거실': 'living room', '마당': 'yard',
    '침대 밑': 'under the bed', '소파 뒤': 'behind the sofa', '책상 위': 'on the desk', '의자 밑': 'under the chair', '문 뒤': 'behind the door', '상자 안': 'in the box', '서랍 안': 'in the drawer',
    '고양이': 'cat', '강아지': 'puppy', '토끼': 'rabbit', '다람쥐': 'squirrel', '곰': 'bear', '오리': 'duck', '거북이': 'turtle', '참새': 'sparrow',
    '수박': 'a watermelon', '사과': 'an apple', '귤': 'a tangerine', '떡': 'a rice cake', '빵': 'some bread', '쿠키': 'a cookie', '케이크': 'a cake', '김밥': 'some gimbap', '아이스크림': 'some ice cream', '만두': 'a dumpling',
    '생선': 'a fish', '우유': 'some milk', '고구마': 'a sweet potato', '당근': 'a carrot', '도토리': 'an acorn', '옥수수': 'some corn', '쌀': 'some rice', '감자': 'a potato', '토마토': 'a tomato',
    '죽': 'porridge', '차': 'tea', '바람': 'wind',
}
ELDERS, COLORS = ['엄마', '아빠', '할머니', '할아버지'], ['빨간', '노란', '파란', '하얀', '초록']
THING = ['모자', '목도리', '책', '인형', '공', '연필', '열쇠', '지갑', '우산', '가방', '구슬']
SPOT, PLACE = ['침대 밑', '소파 뒤', '책상 위', '의자 밑', '문 뒤', '상자 안', '서랍 안'], ['공원', '놀이터', '도서관']
TASTE = {'수박': ('시원하고 달콤했다', 'cool and sweet'), '사과': ('아삭하고 달콤했다', 'crisp and sweet'), '귤': ('새콤하고 달콤했다', 'sour and sweet'), '떡': ('쫄깃하고 맛있었다', 'chewy and delicious'), '빵': ('따뜻하고 부드러웠다', 'warm and soft'),
         '쿠키': ('바삭하고 달콤했다', 'crisp and sweet'), '케이크': ('부드럽고 달콤했다', 'soft and sweet'), '김밥': ('고소하고 맛있었다', 'savory and delicious'), '아이스크림': ('차갑고 달콤했다', 'cold and sweet'), '만두': ('뜨겁고 맛있었다', 'hot and delicious')}
FEED = {'고양이': ['생선', '우유'], '강아지': ['빵', '고구마'], '토끼': ['당근', '사과'], '다람쥐': ['도토리', '사과'], '오리': ['빵', '옥수수'], '참새': ['빵', '쌀']}
WILD = ['고양이', '강아지', '토끼', '다람쥐', '곰', '오리', '거북이', '참새']
for k, (a, b) in TASTE.items(): EN[a] = b

PLOTS = []


def plot(topic, name, w=1.):
    def add(f): PLOTS.append((topic, name, w, f)); return f
    return add


class Pen:
    def __init__(self, r): self.r, self.v, self.out, self.key, self.line, self.who = r, {}, [], [], None, None
    def p(self, x): return self.r.random() < x
    def put(self, k, v, key=False):
        self.v[k] = v
        if key: self.key.append(v)
        return v
    def pick(self, k, a, key=False): a = [x for x in a if x not in self.v.values()]; return self.put(k, a[self.r.randrange(len(a))], key)
    def kid(self, k='주', key=True): return self.pick(k, NAMES, key)
    def elder(self, key=False): return self.pick('어른', ELDERS, key)
    def color(self, key=False): return self.pick('색', COLORS, key)
    def say(self, *a): self.out.append(self.r.choices(a, [(i + 1.5) ** -.5 for i in range(len(a))])[0])
    def may(self, p, *a):
        if self.p(p): self.say(*a)
    def end(self, line, who): self.line, self.who = line, who


# ───────────────────────── 잃어버린 물건 ─────────────────────────
@plot('잃어버린 물건', '집에서 찾기', 3)
def _(s):
    s.kid(); s.color(); s.pick('것', THING, True); s.pick('데', SPOT)
    s.say('{주}+는 {색} {것}+을 잃어버렸다. | {주} lost a {색} {것}.', "{주}+의 {색} {것}+이 사라졌다. | {주}+'s {색} {것} was gone.")
    s.say('방+에+도 없고 거실+에+도 없었다. | it was not in the bedroom or the living room.', '{주}+는 방+과 거실+을 찾아보았다. | {주} looked in the bedroom and the living room.', '{주}+는 울고 싶었다. | {주} wanted to cry.')
    k = s.r.random()
    if k < .4:
        s.say('{것}+은 {데}+에 있었다. | the {것} was {데}.', '그때 {주}+는 {데}+에서 그것+을 찾았다. | then {주} found it {데}.')
        s.end('{주}+는 잃어버린 {것}+을 {데}+에서 찾았다.', '{주}')
    elif k < .8:
        s.elder(); s.say('그때 {어른}+가 {데}+에서 그것+을 찾아 주셨다. | then {어른} found it {데}.')
        s.end('{어른}+가 {주}+의 {것}+을 찾아 주셨다.', '{주}')
    else:
        s.say('그때 강아지+가 그것+을 물고 왔다. | then the puppy brought it back.')
        s.end('강아지+가 {주}+의 {것}+을 찾아 주었다.', '{주}')


@plot('잃어버린 물건', '두고 온 물건', 2)
def _(s):
    s.kid(); s.color(); s.pick('것', THING, True); s.pick('곳', PLACE)
    s.say('{주}+는 {곳}+에 {색} {것}+을 두고 왔다. | {주} left a {색} {것} at the {곳}.')
    s.say('{주}+는 다시 거기+로 달려갔다. | {주} ran back there.', '{주}+는 걱정+이 되어 거기+로 달려갔다. | {주} was worried and ran back there.')
    if s.p(.5):
        s.say('{것}+은 의자 위+에 그대로 있었다. | the {것} was still on the chair.', '{것}+은 의자 밑+에 그대로 있었다. | the {것} was still under the chair.')
        s.end('{주}+는 {곳}+에 두고 온 {것}+을 찾았다.', '{주}')
    else:
        s.kid('벗', False); s.say('{벗}+이 그것+을 들고 기다리고 있었다. | {벗} was waiting with it.')
        s.end('{벗}+이 {주}+의 {것}+을 찾아 주었다.', '{주}+와 {벗}')


@plot('잃어버린 물건', '주인 찾아 주기', 2)
def _(s):
    s.kid(); s.color(); s.pick('것', THING, True); s.pick('곳', PLACE); s.kid('벗', False)
    s.say('{주}+는 {곳}+에서 {색} {것}+을 주웠다. | {주} found a {색} {것} at the {곳}.')
    s.say("그것+은 {벗}+의 {것}+이었다. | it was {벗}+'s {것}.", '{벗}+이 그것+을 찾고 있었다. | {벗} was looking for it.')
    s.say('{주}+는 {벗}+에게 그것+을 돌려주었다. | {주} gave it back to {벗}.')
    s.may(.3, '{벗}+은 고맙다고 말했다. | {벗} said thank you.')
    s.end('{주}+는 {벗}+에게 잃어버린 {것}+을 찾아 주었다.', '{주}+와 {벗}')


# ───────────────────────── 선물 ─────────────────────────
@plot('선물', '친구 생일', 3)
def _(s):
    s.kid(); s.kid('벗', False); s.color(); s.pick('것', THING, True)
    s.say("오늘+은 {벗}+의 생일+이었다. | today was {벗}+'s birthday.", "{주}+는 {벗}+의 생일+에 갔다. | {주} went to {벗}+'s birthday party.")
    s.say('{주}+는 선물+로 {색} {것}+을 샀다. | {주} bought a {색} {것} as a gift.', '{주}+는 선물+로 {색} {것}+을 준비했다. | {주} got a {색} {것} ready as a gift.')
    s.say('{벗}+은 그것+을 받고 활짝 웃었다. | {벗} took it and smiled.', '{벗}+은 아주 기뻐했다. | {벗} was very happy.', '둘+은 함께 케이크+를 먹었다. | they ate cake together.')
    s.end('{주}+는 {벗}+에게 생일 선물+로 {것}+을 주었다.', '{벗}+과 {주}' if s.out[0].startswith('오늘') else '{주}+와 {벗}')


@plot('선물', '생신', 2)
def _(s):
    s.kid(); s.elder(True); s.color(); s.pick('것', ['모자', '목도리', '인형', '가방', '책', '지갑'])
    s.say("오늘+은 {어른}+의 생신+이었다. | today was {어른}+'s birthday.")
    s.say('{주}+는 선물+로 {색} {것}+을 샀다. | {주} bought a {색} {것} as a gift.', '{주}+는 며칠 동안 {색} {것}+을 만들었다. | {주} spent days making a {색} {것}.' if s.v['것'] in ('모자', '목도리', '인형') else '{주}+는 선물+로 {색} {것}+을 준비했다. | {주} got a {색} {것} ready as a gift.')
    s.say('{어른}+는 그것+을 보고 활짝 웃으셨다. | {어른} saw it and smiled.', '{어른}+는 {주}+를 꼭 안아 주셨다. | {어른} hugged {주} tight.')
    s.end('{주}+는 {어른}+에게 생신 선물+로 {것}+을 드렸다.', '{주}')


# ───────────────────────── 날씨 ─────────────────────────
@plot('날씨', '우산 함께 쓰기', 3)
def _(s):
    s.kid(); s.kid('벗'); s.color()
    s.say('아침+부터 비+가 왔다. | it had been raining since morning.', '학교+가 끝나자 비+가 쏟아졌다. | it poured after school.')
    s.say('{벗}+은 우산+이 없었다. | {벗} had no umbrella.', '{벗}+은 비+를 맞고 있었다. | {벗} was getting wet.')
    s.say('{주}+는 {벗}+에게 {색} 우산+을 씌워 주었다. | {주} held a {색} umbrella over {벗}.')
    s.may(.5, '둘+은 나란히 걸었다. | they walked side by side.', '{벗}+은 고맙다고 말했다. | {벗} said thank you.')
    s.end('{주}+와 {벗}+은 우산+을 함께 썼다.', '{벗}+과 {주}')


@plot('날씨', '날아간 모자', 2.5)
def _(s):
    s.kid(); s.color(True)
    s.say('바람+이 세게 부는 날+이었다. | it was a windy day.', '아침+부터 바람+이 세게 불었다. | the wind had been strong since morning.')
    s.say("{주}+의 {색} 모자+가 날아갔다. | {주}+'s {색} hat flew away.", "갑자기 {주}+의 {색} 모자+가 날아갔다. | suddenly {주}+'s {색} hat flew away.")
    k = s.r.random()
    if k < .5: s.elder(); s.say('{어른}+가 그것+을 잡아 주셨다. | {어른} caught it.', '그때 {어른}+가 그것+을 잡아 주셨다. | then {어른} caught it.'); s.end('{어른}+가 바람+에 날아간 {주}+의 모자+를 잡아 주셨다.', '{주}')
    elif k < .75: s.say('모자+는 연못+에 빠졌다. | the hat fell into the pond.'); s.end('{주}+의 모자+가 바람+에 날아가 연못+에 빠졌다.', '{주}')
    else: s.say('모자+는 나무 위+에 걸렸다. | the hat got stuck in a tree.'); s.end('{주}+의 모자+가 바람+에 날아가 나무 위+에 걸렸다.', '{주}')


@plot('날씨', '눈사람', 2)
def _(s):
    s.kid(); s.kid('벗', False); s.color(True)
    s.say('밤새 눈+이 내렸다. | it snowed all night.', '아침+에 일어나 보니 온 세상+이 하얬다. | in the morning the whole world was white.')
    s.say('{주}+와 {벗}+은 눈사람+을 만들었다. | {주} and {벗} made a snowman.')
    s.say('둘+은 눈사람+에게 {색} 모자+를 씌워 주었다. | they put a {색} hat on the snowman.', '둘+은 눈사람+에게 {색} 목도리+를 둘러 주었다. | they put a {색} scarf on the snowman.')
    s.end('{주}+와 {벗}+은 눈사람+을 만들었다.', '{주}+와 {벗}')


# ───────────────────────── 음식 ─────────────────────────
@plot('음식', '시장', 3)
def _(s):
    s.kid(); s.elder(); s.pick('음식', list(TASTE), True); s.put('맛', TASTE[s.v['음식']][0])
    s.say('{주}+는 {어른}+와 시장+에 갔다. | {주} went to the market with {어른}.', '{주}+는 {어른}+를 따라 시장+에 갔다. | {주} followed {어른} to the market.')
    s.say('{어른}+가 {음식}+을 사 주셨다. | {어른} bought {음식}.', '{주}+는 {음식}+을 골랐다. | {주} picked {음식}.')
    s.say('그것+은 {맛}. | it was {맛}.', '둘+은 집+에 와서 그것+을 나누어 먹었다. | they came home and shared it.')
    s.end('{주}+는 {어른}+와 시장+에서 {음식}+을 샀다.', '{주}')


@plot('음식', '요리', 3)
def _(s):
    s.kid(); s.elder(); s.pick('음식', ['떡', '빵', '쿠키', '케이크', '김밥', '만두'], True); s.put('맛', TASTE[s.v['음식']][0])
    s.say('{주}+는 배+가 고팠다. | {주} was hungry.')
    s.say('{어른}+가 {음식}+을 만들어 주셨다. | {어른} made {음식}.', '그래서 {어른}+가 {음식}+을 만들어 주셨다. | so {어른} made {음식}.')
    s.may(.35, '부엌+에서 맛있는 냄새+가 났다. | a good smell came from the kitchen.')
    s.say('그것+은 {맛}. | it was {맛}.', '{주}+는 그것+을 맛있게 먹었다. | {주} enjoyed it.')
    s.end('{어른}+가 배+가 고픈 {주}+에게 {음식}+을 만들어 주셨다.', '{주}')


# ───────────────────────── 동물 ─────────────────────────
@plot('동물', '배고픈 동물', 3)
def _(s):
    s.kid(); s.pick('짐승', list(FEED), True); s.pick('밥', FEED[s.v['짐승']]); s.pick('곳', PLACE[:2])
    s.say('{주}+는 {곳}+에서 작은 {짐승}+를 만났다. | {주} met a small {짐승} at the {곳}.', '작은 {짐승}+가 {주}+에게 다가왔다. | a small {짐승} came up to {주}.')
    s.say('{짐승}+는 배+가 고팠다. | the {짐승} was hungry.')
    s.say('{주}+는 {짐승}+에게 {밥}+을 주었다. | {주} gave the {짐승} {밥}.')
    s.may(.4, '둘+은 친구+가 되었다. | they became friends.', '{짐승}+는 {주}+를 졸졸 따라왔다. | the {짐승} followed {주} around.')
    s.end('{주}+는 배+가 고픈 {짐승}+에게 {밥}+을 주었다.', '{주}+와 {짐승}' if s.out[0].startswith('{주}') else '{짐승}+와 {주}')


@plot('동물', '숲속 친구들', 2.5)
def _(s):
    s.pick('가', WILD, True); s.pick('나', WILD, True); s.pick('밥', ['고구마', '사과', '당근', '감자', '토마토', '수박'])
    s.say('숲+에 {가}+와 {나}+이 살았다. | a {가} and a {나} lived in the forest.')
    s.say('{가}+는 커다란 {밥}+을 찾았다. | the {가} found a big {밥!}.', '어느 날 {가}+는 커다란 {밥}+을 찾았다. | one day the {가} found a big {밥!}.')
    if s.p(.5): s.say('둘+은 그것+을 나누어 먹었다. | they shared it.'); s.end('{가}+와 {나}+이 {밥}+을 나누어 먹었다.', '{가}+와 {나}')
    else: s.say('{가}+는 그것+을 {나}+에게 주었다. | the {가} gave it to the {나}.'); s.end('{가}+가 {나}+에게 {밥}+을 주었다.', '{가}+와 {나}')


@plot('놀이', '달리기', 2.5)
def _(s):
    s.pick('가', WILD, True); s.pick('나', WILD, True)
    s.say('{가}+와 {나}+이 달리기+를 했다. | a {가} and a {나} had a race.', '숲+에서 {가}+와 {나}+이 달리기+를 했다. | a {가} and a {나} had a race in the forest.')
    s.say('{가}+는 나무 밑+에서 낮잠+을 잤다. | the {가} took a nap under a tree.', '그런데 {가}+는 나무 밑+에서 낮잠+을 잤다. | but the {가} took a nap under a tree.')
    s.say('마침내 {나}+이 이겼다. | in the end the {나} won.', '{나}+은 쉬지 않고 걸었다. 마침내 {나}+이 이겼다. | the {나} kept walking. in the end the {나} won.')
    s.end('{나}+이 달리기+에서 {가}+를 이겼다.', '{가}+와 {나}')


# ───────────────────────── 놀이 ─────────────────────────
@plot('놀이', '연날리기', 2)
def _(s):
    s.kid(); s.elder(True); s.color()
    s.say('{주}+는 {어른}+와 {색} 연+을 만들었다. | {주} made a {색} kite with {어른}.')
    s.say('{주}+가 달리자 연+이 하늘+로 올라갔다. | when {주} ran, the kite went up into the sky.')
    s.say('연+은 구름+보다 높이 날았다. | the kite flew higher than the clouds.', '연+은 새+처럼 높이 날았다. | the kite flew high like a bird.')
    s.end('{주}+는 {어른}+와 만든 연+을 하늘+에 날렸다.', '{주}')


@plot('놀이', '공놀이', 2.5)
def _(s):
    s.kid(); s.kid('벗', False); s.color(True); s.pick('곳', PLACE[:2]); pond = s.p(.5)
    s.say('{주}+와 {벗}+은 {곳}+에서 {색} 공+을 찼다. | {주} and {벗} kicked a {색} ball at the {곳}.')
    s.say('공+이 연못+에 빠졌다. | the ball fell into the pond.' if pond else '공+이 나무 위+에 걸렸다. | the ball got stuck in a tree.')
    s.say('{벗}+은 긴 막대기+로 그것+을 ' + ('꺼냈다. | {벗} got it out with a long stick.' if pond else '내렸다. | {벗} got it down with a long stick.'))
    s.may(.3, '둘+은 크게 웃었다. | they laughed out loud.')
    s.end('{벗}+이 연못+에 빠진 공+을 꺼냈다.' if pond else '{벗}+이 나무 위+에 걸린 공+을 내렸다.', '{주}+와 {벗}')


# ───────────────────────── 책, 아픈 날, 꽃밭, 밤 ─────────────────────────
@plot('책', '도서관', 2.5)
def _(s):
    s.kid(); s.pick('짐승', WILD, True)
    s.say('{주}+는 도서관+에 갔다. | {주} went to the library.', '학교+가 끝나고 {주}+는 도서관+에 갔다. | after school {주} went to the library.')
    s.say('{주}+는 {짐승}+가 나오는 책+을 빌렸다. | {주} borrowed a book about a {짐승}.')
    s.say('{주}+는 밤늦게+까지 그것+을 읽었다. | {주} read it until late at night.', '이야기+는 아주 재미있었다. | the story was a lot of fun.')
    s.end('{주}+는 {짐승}+가 나오는 책+을 빌려 읽었다.', '{주}')


@plot('책', '이야기 시간', 1.5)
def _(s):
    s.kid(); s.elder(); s.pick('짐승', WILD, True)
    s.say('{어른}+가 {주}+에게 책+을 읽어 주셨다. | {어른} read a book to {주}.')
    s.say('책+에는 {짐승}+가 나왔다. | there was a {짐승} in the book.', '{짐승}+가 나오는 이야기+였다. | it was a story about a {짐승}.')
    s.say('{주}+는 금방 잠+이 들었다. | {주} soon fell asleep.', '{주}+는 {짐승}+를 만나고 싶었다. | {주} wanted to meet the {짐승}.')
    s.end('{어른}+가 {주}+에게 {짐승}+가 나오는 책+을 읽어 주셨다.', '{주}')


@plot('아픈 날', '감기', 3)
def _(s):
    s.kid(); s.elder(True); s.pick('약', ['죽', '차'])
    s.say('{주}+는 감기+에 걸렸다. | {주} caught a cold.', '{주}+는 열+이 나서 학교+에 가지 못했다. | {주} had a fever and could not go to school.')
    s.say('{어른}+가 따뜻한 {약}+을 끓여 주셨다. | {어른} made warm {약}.')
    s.may(.4, '{주}+는 이불+을 덮고 푹 잤다. | {주} slept well under the blanket.')
    s.say('다음 날 {주}+는 다 나았다. | the next day {주} was well again.', '{주}+는 금방 다 나았다. | {주} was soon well again.')
    s.end('{주}+는 {어른}+가 끓여 주신 {약}+을 ' + ('먹고' if s.v['약'] == '죽' else '마시고') + ' 다 나았다.', '{주}')


@plot('꽃밭', '꽃씨', 3)
def _(s):
    s.kid(); s.color(True)
    s.say('{주}+는 마당+에 꽃씨+를 심었다. | {주} planted flower seeds in the yard.', '봄+에 {주}+는 마당+에 꽃씨+를 심었다. | in spring {주} planted flower seeds in the yard.')
    s.say('{주}+는 날마다 물+을 주었다. | {주} watered them every day.')
    s.may(.35, '며칠 뒤+에 작은 싹+이 나왔다. | a few days later small sprouts came up.')
    s.say('여름+이 되자 {색} 꽃+이 피었다. | in summer {색} flowers bloomed.', '마침내 {색} 꽃+이 활짝 피었다. | in the end {색} flowers were in full bloom.')
    s.end('{주}+가 심은 꽃씨+에서 {색} 꽃+이 피었다.', '{주}')


@plot('밤', '별', 2.5)
def _(s):
    s.kid(); s.elder(True)
    s.say('밤+에 {주}+는 {어른}+와 마당+에 누웠다. | at night {주} lay in the yard with {어른}.')
    s.say('하늘+에는 별+이 가득했다. | the sky was full of stars.')
    if s.p(.5): s.say('{주}+는 눈+을 감고 소원+을 빌었다. | {주} closed both eyes and made a wish.'); s.end('{주}+는 {어른}+와 별+을 보며 소원+을 빌었다.', '{주}')
    else: s.say('{주}+는 별+을 세다가 잠+이 들었다. | {주} fell asleep counting the stars.'); s.end('{주}+는 {어른}+와 별+을 보다가 잠+이 들었다.', '{주}')


@plot('밤', '이상한 소리', 2.5)
def _(s):
    s.kid(); s.pick('데', ['부엌', '거실', '마당'], True); s.pick('범인', ['고양이', '바람', '강아지'])
    s.say('밤+에 {데}+에서 이상한 소리+가 났다. | at night a strange sound came from the {데}.')
    s.say('{주}+는 무서워서 이불 속+에 숨었다. | {주} was scared and hid under the blanket.', '{주}+는 손전등+을 들고 거기+로 갔다. | {주} went there with a flashlight.')
    s.say('알고 보니 그것+은 {범인} 소리+였다. | it turned out to be the {범인}.')
    s.end('{주}+가 들은 이상한 소리+는 {범인} 소리+였다.', '{주}')


TOPICS = list(dict.fromkeys(t for t, *_ in PLOTS))


def fill(t, v, en=False):
    def one(m):
        k = m[1].rstrip('!'); w = v[k]
        return (EN[w].split(' ', 1)[1] if m[1] != k else EN[w]) if en else w
    return re.sub(r'\{([^}]+)\}', one, t)


def polite(ps):
    """문장 끝의 '–다' 를 '–습니다' 로"""
    return [(p[:-1] + '습니다', g) if p.endswith('다') and i + 1 < len(ps) and ps[i + 1][0] == '.' else (p, g) for i, (p, g) in enumerate(ps)]


def show(ps):
    """조각을 글로. 영어는 문장 첫 글자를 크게"""
    return re.sub(r'(^|\. )([a-z])', lambda m: m[1] + m[2].upper(), join(ps))


@dataclass
class Tale:
    topic: str; plot: str
    text: list            # [(조각, 앞말에 붙는가)]
    out: dict             # {'영어로': 조각들, '높임말로': …, '한 줄로': …, '무슨 이야기': …, '누구 이야기': …}
    key: tuple
    held: bool


_ONE = {}
cut = lambda t: [_ONE.setdefault(q, q) for q in pieces(t)]          # 같은 조각은 하나만 두어 메모리를 아낀다


def tale(topic, name, ko, en, line, who, v, key):
    text = cut(fill(ko, v))
    return Tale(topic, name, text, {'영어로': cut(fill(en, v, True)), '높임말로': [_ONE.setdefault(q, q) for q in polite(text)], '한 줄로': cut(fill(line, v)), '무슨 이야기': cut(topic), '누구 이야기': cut(fill(who, v))}, (name, *key), False)


# ───────────────────────── 화면에 나오는 글 ─────────────────────────
# 자리마다 바꿔 끼울 말. 첫째가 처음 보이는 것. 이 글들과 중요한 낱말의 짝이 같은 이야기는 하나도 가르치지 않는다
SCREEN = {
    '잃어버린 모자': ('잃어버린 물건', '집에서 찾기', ['주', '것'],
                 ['{주}+는 {색} {것}+을 잃어버렸다. | {주} lost a {색} {것}.', '방+에+도 없고 거실+에+도 없었다. | it was not in the bedroom or the living room.', '그때 {어른}+가 {데}+에서 그것+을 찾아 주셨다. | then {어른} found it {데}.'],
                 '{어른}+가 {주}+의 {것}+을 찾아 주셨다.', '{주}',
                 {'주': ['서아', '민수', '유나'], '색': ['빨간', '파란'], '것': ['모자', '우산', '책'], '어른': ['아빠', '할머니'], '데': ['침대 밑', '소파 뒤']}),
    '비 오는 날': ('날씨', '우산 함께 쓰기', ['주', '벗'],
               ['아침+부터 비+가 왔다. | it had been raining since morning.', '{벗}+은 우산+이 없었다. | {벗} had no umbrella.', '{주}+는 {벗}+에게 {색} 우산+을 씌워 주었다. | {주} held a {색} umbrella over {벗}.', '둘+은 나란히 걸었다. | they walked side by side.'],
               '{주}+와 {벗}+은 우산+을 함께 썼다.', '{벗}+과 {주}',
               {'벗': ['은호', '보라'], '주': ['지우', '태오'], '색': ['노란', '초록']}),
    '달리기': ('놀이', '달리기', ['가', '나'],
            ['{가}+와 {나}+이 달리기+를 했다. | a {가} and a {나} had a race.', '그런데 {가}+는 나무 밑+에서 낮잠+을 잤다. | but the {가} took a nap under a tree.', '마침내 {나}+이 이겼다. | in the end the {나} won.'],
            '{나}+이 달리기+에서 {가}+를 이겼다.', '{가}+와 {나}',
            {'가': ['토끼', '강아지', '다람쥐'], '나': ['거북이', '오리', '곰']}),
}


def screen():
    """화면에 나올 수 있는 글 모두 [(이름, 고른 말, Tale)]"""
    out = []
    for title, (topic, name, key, lines, line, who, slots) in SCREEN.items():
        ko, en = (' '.join(x.split(' | ')[i] for x in lines) for i in (0, 1))
        for pick in itertools.product(*slots.values()): v = dict(zip(slots, pick)); out.append((title, v, tale(topic, name, ko, en, line, who, v, [v[k] for k in key])))
    return out


KEPT = {t.key for *_, t in screen()}


def write(r):
    topic = r.choice(TOPICS); mine = [q for q in PLOTS if q[0] == topic]; _, name, _, f = r.choices(mine, [q[2] for q in mine])[0]; s = Pen(r); f(s)
    ko, en = (' '.join(x.split(' | ')[i] for x in s.out) for i in (0, 1)); t = tale(topic, name, ko, en, s.line, s.who, s.v, s.key)
    t.held = t.key in KEPT or zlib.crc32('|'.join(t.key).encode()) % 12 == 0
    return t


def make(n, seed=1):
    """서로 다른 이야기 n편"""
    r, seen, out, miss = random.Random(seed), set(), [], 0
    while len(out) < n and miss < 200000:
        t = write(r); k = join(t.text)
        if k in seen: miss += 1
        else: seen.add(k); out.append(t)
    return out


if __name__ == '__main__':
    for t in make(int(sys.argv[1]) if len(sys.argv) > 1 else 20, 7): print(f'[{t.plot}] {show(t.text)}\n   ' + ' / '.join(show(o) for k, o in t.out.items() if k != '높임말로') + f"\n   {show(t.out['높임말로'])}")
    S = make(40000, 1); from collections import Counter
    ko, en = Counter(p for t in S for p, _ in t.text), Counter(p for t in S for p, _ in t.out['영어로'])
    print(len(S), '편, 갈래', dict(Counter(t.topic for t in S)), '빼 둔 것', sum(t.held for t in S)); print('한국어 조각', len(ko), '영어 조각', len(en), '긴 글', max(len(t.text) for t in S), {k: max(len(t.out[k]) for t in S) for k in S[0].out}, '평균', sum(len(t.text) for t in S) / len(S)); print('화면 글', len(screen()))
