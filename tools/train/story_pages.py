"""화면에 보여 줄 이야기 200편과, 같은 글자 다른 뜻의 문장을 골라 src/worlds/story/corpus.ts 를 만든다.

    python tools/train/story_pages.py
"""
import re
from story_common import *

SEEN, NEW = 16, 4            # 주제마다 배운 것, 안 배운 것

# 같은 글자, 다른 뜻. 모두 학습 자료에 그대로 나오는 문장이다 (아니면 main 이 멈춘다)
SAME = {
    ('배', '몸'): '고양이는 배가 고팠다. 토끼는 배가 고파 보였다. 지우는 이제 배가 불렀다. 엄마가 예은이의 배를 살살 만져 주셨다. 조금 뒤에 서연이는 배가 아팠다. 그때 배가 고픈 고양이가 찾아왔다.',
    ('배', '과일'): '집에 와서 배를 맛있게 먹었다. 할아버지가 하준이에게 배를 사 주셨다. 둘은 배를 바구니에 담았다. 민수는 배를 다섯 개 땄다. 배는 아주 아삭하고 달콤했다. 이제 배는 한 개 남았다.',
    ('배', '타는 것'): '둘은 거기에서 배를 탔다. 배는 물 위를 천천히 지나갔다. 지우는 노란 종이로 배를 만들었다. 태오는 또 배를 타고 싶었다. 오리가 배를 따라왔다. 지우는 배에게 손을 흔들었다.',
    ('눈', '하늘에서 내리는 것'): '밤새 눈이 많이 내렸다. 언덕에 눈이 하얗게 쌓였다. 창밖에 하얀 눈이 펑펑 내렸다. 하준이가 눈 위에 넘어졌지만 아프지 않았다. 도윤이와 태오는 눈을 굴려서 커다란 눈사람을 만들었다. 겨울이 되자 숲에 눈이 많이 쌓였다.',
    ('눈', '몸'): '서아는 눈을 감고 소원을 빌었다. 눈을 떠 보니 아침이었다. 지우는 눈을 크게 뜨고 들었다. 태오는 눈을 비비며 들었다. 보라는 밤에 눈을 떴다. 서연이는 책을 안고 눈을 감았다.',
    ('밤', '때'): '밤이 되었지만 지우는 계속 책을 읽었다. 하준이는 밤에 이상한 꿈을 꾸었다. 모두 자는 밤이었다. 그날 밤 꿈에 다람쥐가 나왔다. 깜깜한 밤이었다. 밤이 되자 할아버지가 옛날이야기를 들려주셨다.',
    ('밤', '열매'): '둘은 밤을 하나씩 주웠다. 아빠가 밤을 구워 주셨다. 다람쥐도 밤을 하나 물고 갔다. 거기에는 밤이 많이 떨어져 있었다. 도윤이는 바구니에 밤을 가득 담았다. 집에 와서 밤을 구워 먹었다.',
    ('차', '마시는 것'): '아빠가 따뜻한 차를 끓여 주셨다. 할아버지가 서연이에게 따뜻한 차를 주셨다. 집에 와서 따뜻한 차를 마셨다.',
    ('차', '타는 것'): '서아는 엄마의 차를 타고 바닷가에 갔다. 민수는 아빠의 차를 타고 바닷가에 갔다. 은호는 엄마의 차를 타고 바닷가에 갔다.',
    ('새', '동물'): '새는 하늘 높이 날아갔다. 며칠 뒤에 새는 다 나았다. 지우는 숲에서 다친 새를 보았다. 서아는 새를 조심조심 집으로 데려왔다. 꿈에서 은호는 커다란 새를 타고 하늘을 날았다. 새는 날개를 다쳐서 날지 못했다.',
    ('새', '새것'): '은호는 선물로 새 책을 준비했다. 예은이는 선물로 새 모자를 준비했다. 태오는 선물로 새 연을 샀다. 하준이는 선물로 새 우산을 준비했다. 유나는 선물로 새 인형을 샀다. 지우는 선물로 새 목도리를 골랐다.',
    ('썼다', '글'): '유나는 할머니께 편지를 썼다. 민수는 선생님께 편지를 썼다. 편지에 고맙다고 썼다. 편지에 사랑한다고 썼다. 편지에 보고 싶다고 썼다.',
    ('썼다', '몸에 걸치거나 받치는 것'): '태오는 얼른 모자를 다시 썼다. 유나는 얼른 모자를 다시 썼다. 모자를 머리에 썼다. 그것을 머리에 썼다. 지우는 장화를 신고 파란 우산을 썼다.',
    ('들었다', '잠'): '유나는 금방 잠이 들었다. 민수는 책을 안고 잠이 들었다. 토끼는 나무 그늘에 누워 잠이 들었다. 지우는 별을 세다가 잠이 들었다. 보라는 이야기가 끝나기 전에 잠이 들었다.',
    ('들었다', '귀로'): '민수는 조용히 이야기를 들었다. 지우는 눈을 크게 뜨고 들었다. 태오는 눈을 비비며 들었다. 서아는 유나가 아프다는 말을 들었다.',
    ('들었다', '위로'): '며칠 뒤에 꽃은 다시 고개를 들었다. 다음 날 꽃은 다시 고개를 들었다.',
}


def pick(r, S, n):
    """줄거리가 고루 섞이게 n편을 고른다"""
    by = {}
    for s in S: by.setdefault(s.plot, []).append(s)
    for v in by.values(): r.shuffle(v)
    out, names, plots = [], {}, sorted(by)
    r.shuffle(plots)
    while len(out) < n:
        for p in plots:
            if len(out) == n: break
            # 아직 덜 나온 주인공과 낱말을 먼저 쓴다
            s = min(by[p][:60], key=lambda s: sum(names.get(k, 0) for k in s.key[1:]) + abs(len(s.pieces) - 42) / 40)
            by[p].remove(s); out.append(s)
            for k in s.key[1:]: names[k] = names.get(k, 0) + 1
    return out


def main():
    D = load(60000); r = random.Random(2026); rows, tok = [], D.tok
    learned = {s.text for s in D.train}
    for i, t in enumerate(TOPICS):
        for seen, S, n in ((1, D.train, SEEN), (0, D.test, NEW)):
            for s in pick(r, [s for s in S if s.topic == t and 4 <= s.text.count('.')], n):
                assert (s.text in learned) == bool(seen); rows.append([i, s.plot, seen, s.text])
    lines = {q.strip() for s in D.train for q in re.findall(r'[^.]+\.', s.text)}; same = []
    for (word, sense), text in SAME.items():
        for q in re.findall(r'[^.]+\.', text):
            q = q.strip(); at = [j for j, x in enumerate(tok.encode(q)) if tok.pieces[x] == word]
            if q not in lines or len(at) != 1: print('학습 자료에 없는 문장:', word, sense, q); continue
            same.append([word, sense, q, at[0]])
    js = lambda x: json.dumps(x, ensure_ascii=False, separators=(',', ':'))
    (WORLD / 'corpus.ts').write_text(f'''/*
  화면에 보여 줄 이야기 {len(rows)}편. 직접 쓴 틀과 낱말로 만들었다(tools/train/story_corpus.py, story_pages.py). 외부 글은 쓰지 않았다. CC0.
  주제마다 모델이 배운 것 {SEEN}편과 배우지 않은 것 {NEW}편. 배우지 않은 것은 (줄거리, 주인공, 중요한 낱말)의 짝이 학습 자료에 한 번도 나오지 않은 이야기다.
*/
export {{ STORY_SOURCE }} from './tokens.ts';
export const TOPICS = {js(TOPICS)} as const;
export type Topic = (typeof TOPICS)[number];
export interface Story {{
	/** 주제 */
	topic: Topic;
	/** 줄거리 이름 (주제보다 잘게 나눈 갈래, {len(set(q[1] for q in rows))}가지) */
	plot: string;
	/** 모델이 배운 이야기인가 */
	seen: boolean;
	text: string;
}}
const RAW: readonly (readonly [topic: number, plot: string, seen: number, text: string])[] = [
''' + ',\n'.join('\t' + js(q) for q in rows) + '''
];
export const STORIES: readonly Story[] = RAW.map(([t, plot, seen, text]) => ({ topic: TOPICS[t], plot, seen: !!seen, text }));

/** 글자는 같고 뜻은 다른 낱말이 든 문장. at 은 encode(text) 에서 그 낱말의 자리 (맨 앞에 <시작> 을 붙이면 하나씩 밀린다) */
export interface Same { word: string; sense: string; text: string; at: number }
const PAIRS: readonly (readonly [word: string, sense: string, text: string, at: number])[] = [
''' + ',\n'.join('\t' + js(q) for q in same) + '''
];
export const SAME_WORD: readonly Same[] = PAIRS.map(([word, sense, text, at]) => ({ word, sense, text, at }));
''')
    print(WORLD / 'corpus.ts', (WORLD / 'corpus.ts').stat().st_size // 1024, 'KB')


if __name__ == '__main__': main()
