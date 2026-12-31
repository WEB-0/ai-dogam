import { beforeAll, describe, expect, test } from 'vitest';
import { cut, close, dot, frame, load, MODES, PIECES, pieceOf, shares, TEST, total, trial, uses } from '../src/sims/fasttext/algo';
import { find, similarity, vec, WORDS } from '../src/worlds/words/words';
import { ngrams } from '../src/worlds/words/ngrams';
import likely from '../tools/train/fasttext_likely.txt?raw';
import old from '../src/worlds/words/pieces.json';

/* 줄이지 않은 표(300차원, 32비트)에서 조각을 더해 같은 64차원으로 내린 뒤 고른 가장 가까운 낱말. 낱말, 이웃, 코사인 */
const REF = `고양이집 강아지 0.591;딸기우유 우유 0.691;초코우유 우유 0.770;바나나우유 우유 0.763;초콜릿우유 초콜릿 0.831;수박주스 주스 0.711;사과주스 주스 0.739;포도주스 주스 0.753;오렌지주스 주스 0.715;아이스커피 커피 0.775;치즈김밥 빵 0.664;참치김밥 햄버거 0.612;김치볶음밥 김치 0.727;새우볶음밥 햄버거 0.592;불고기버거 불고기 0.758;치즈버거 햄버거 0.763;떡볶이집 떡 0.732;생일케이크 케이크 0.716;김치찌개 김치 0.769;된장찌개 소고기 0.675;감자튀김 감자 0.726;고구마케이크 치즈 0.693;딸기케이크 초콜릿 0.729;여름방학 방학 0.841;겨울방학 방학 0.718;수학시험 시험 0.794;영어시험 시험 0.736;영어숙제 영어 0.754;미술학원 미술 0.730;과학선생님 선생님 0.749;체육선생님 선생님 0.720;음악선생님 선생님 0.688;축구장 축구 0.790;야구장 야구 0.872;농구공 농구 0.809;배구공 배구 0.677;축구공 축구 0.780;수영장 수영 0.709;스키장 스키 0.717;태권도장 태권도 0.722;축구화 축구 0.672;야구모자 야구선수 0.725;등산화 등산 0.854;털모자 모자 0.643;가죽구두 신발 0.713;겨울코트 코트 0.679;빨간모자 모자 0.623;파란하늘 구름 0.630;밤하늘 하늘 0.764;봄비 겨울 0.632;겨울바람 바람 0.746;눈보라 눈 0.679;가을하늘 봄 0.712;아기돼지 강아지 0.766;아기고양이 고양이 0.870;새끼고양이 고양이 0.845;바다코끼리 바다 0.675;북극곰 고래 0.457;반달곰 원숭이 0.502;코뿔소 플루트 0.392;시내버스 버스 0.861;고속버스 버스 0.847;관광버스 택시 0.694;고속열차 기차 0.705;전기자동차 자동차 0.844;전동킥보드 킥보드 0.835;동물병원 병원 0.799;초등학생 초등학교 0.820;고등학생 학생 0.812;대학생 학생 0.868;피아노학원 피아노 0.731;버스기사 운전사 0.704;택시기사 택시 0.696;영화배우 배우 0.853;동화작가 작가 0.856;소설가 작가 0.855;이탈리아어 이탈리아 0.783;베트남어 베트남 0.711;고양이는 고양이 0.705;강아지와 아기 0.570;토끼처럼 고양이 0.514;학교에서 학교 0.787;교실에 학교 0.660;할머니께서 할머니 0.781;엄마한테 엄마 0.848;동생이랑 오빠 0.781;버스를 오토바이 0.551;기차로 기차 0.650;먹었다 먹다 0.833;마셨어요 마시다 0.724;읽었습니다 읽다 0.678;웃는다 웃다 0.729;만났다 만나다 0.787;배웠어요 배우다 0.612;추워요 오늘 0.548;예뻐서 예쁘다 0.553;빨라요 좋다 0.535;무거워서 조용하다 0.660;맛있는 맛있다 0.655;선생님께 선생님 0.923;축구를 태권도 0.584;한국에서 한국 0.710;서울에 하노이 0.559;일요일에 일요일 0.691;햄버거를 떡볶이 0.550;강아쥐 토끼 0.395;고앙이 화가 0.788;호랭이 거북이 0.773;토깽이 오이 0.766;선샌님 선생님 0.563;학꾜 학교 0.563;떡뽁이 거북이 0.773;김취 이모 0.449;햄버고 햄버거 0.438;초콜렛 초콜릿 0.859;쵸콜릿 아이스크림 0.599;피쟈 초록색 0.487;케잌 케이크 0.549;컴퓨타 컴퓨터 0.752;자저거 판사 0.388;뻐스 그리스 0.446;비향기 소나기 0.554;할무니 아주머니 0.667;엄머 선생님 0.418;축꾸 사랑 0.437;사랑헤 사랑 0.837;고등어 소고기 0.540;사과하다 무겁다 0.738;말미잘 말씀 0.577;배추벌레 배추 0.697;귀뚜라미 꽃 0.441;물개 물고기 0.655;무당벌레 늑대 0.571;개나리 개 0.464;강아지풀 곰 0.533;소나무 나무 0.774;해바라기 딸기 0.510;진달래 벚꽃 0.497;고래밥 고래 0.697;붕어빵 빵 0.605;새우깡 마늘 0.548;차돌박이 떡볶이 0.761;책꽂이 오이 0.656;눈썹 얼굴 0.789;목걸이 넥타이 0.786;귀걸이 넥타이 0.707;배낭 가방 0.518;목요일 월요일 0.933`;

let extra = 0;
beforeAll(async () => { extra = await load(); });
const all = (w: string) => total(cut(w));

describe('FastText', () => {
	test('표에 든 조각의 수가 적어 둔 것과 같고, 칠 만한 말과 시험 낱말은 빠지는 조각이 없다', () => {
		expect(extra + old.grams.length).toBe(PIECES);
		const words = [...likely.split(/\s+/).filter(Boolean), ...TEST.map((t) => t.w)]; expect(words.length).toBeGreaterThan(700);
		expect(words.filter((w) => ngrams(w).some((p) => !pieceOf(p.text)))).toEqual([]);
	});
	test('시험 낱말은 모두 배운 낱말에 없다', () => { expect(TEST.length).toBe(148); expect(TEST.filter((t) => find(t.w) >= 0)).toEqual([]); expect(TEST.every((t) => t.kinds.every((k) => WORDS.some((w) => w.kind === k)))).toBe(true); });
	test('8비트와 4비트로 줄인 표로 더해도 원래 표로 더한 것과 거의 같다', () => {
		let same = 0, worst = 0, off = 0; const rows = REF.split(';').map((l) => l.split(' ')); expect(rows.length).toBe(148);
		for (const [w, near, c] of rows) { const v = all(w).vec; same += +(close(v, 1)[0].w === near); const e = Math.abs(dot(v, vec(near)) - +c); worst = Math.max(worst, e); off += e / rows.length; }
		expect(same).toBeGreaterThanOrEqual(140); expect(worst).toBeLessThan(0.05); expect(off).toBeLessThan(0.01);
	});
	test('배운 낱말은 조각을 더하면 배운 벡터로 돌아온다', () => { for (const { w } of WORDS) expect(dot(all(w).vec, vec(w))).toBeGreaterThan(0.995); });
	test('조각마다의 몫을 더하면 가까운 정도가 된다', () => { for (const w of ['딸기우유', '떡뽁이', '고양이']) { const p = cut(w), s = total(p), n = close(s.vec, 1)[0]; expect(shares(p, s, n.w).reduce((a, b) => a + b, 0)).toBeCloseTo(n.v, 5); } expect(similarity('고양이', '강아지')).toBeCloseTo(dot(all('고양이').vec, vec('강아지')), 1); });
	test('조각을 앞쪽, 한가운데, 뒤쪽으로 나눈다', () => {
		expect(cut('딸기우유').map((p) => [p.text, p.side])).toEqual([['<딸', -1], ['<딸기', -1], ['딸기', -1], ['딸기우', -1], ['기우', 0], ['기우유', 1], ['우유', 1], ['우유>', 1], ['유>', 1]]);
		expect(cut('떡뽁이').find((p) => p.n === 3 && !p.side)!.text).toBe('떡뽁이'); expect(cut('고양이').some((p) => p.text === '<고양이>' && p.n === 0)).toBe(true);
	});
	test('화살표를 모두 이은 끝은 가로축 위에 있고, 앞쪽 조각은 위로 뒤쪽 조각은 같은 만큼 아래로 간다', () => {
		for (const { w } of TEST) {
			const p = cut(w), s = total(p), f = frame(p), [x, y] = f.at(s.vec); expect(x).toBeCloseTo(1, 5); expect(y).toBeCloseTo(0, 5);
			const side = (k: number) => { const q = total(p, (u) => +(u.side === k)); return { v: q.vec, xy: f.at(q.vec), n: q.length }; }, a = side(-1), b = side(1);
			expect(a.xy[1]).toBeGreaterThan(0); if (b.n) expect(b.xy[1]).toBeLessThan(0.35);
		}
	});
	test('본문과 해 보기에 적은 결과', () => {
		const near = (w: string, m: (typeof MODES)[number] = '모두', no: string[] = []) => close(total(cut(w), (p) => +(uses(m, p) && !no.includes(p.text))).vec, 3).map((n) => n.w);
		expect(near('딸기우유')).toEqual(['우유', '딸기', '아이스크림']); expect(near('딸기우유', '앞쪽')[0]).toBe('딸기'); expect(near('딸기우유', '뒤쪽')[0]).toBe('우유');
		expect(near('초콜렛')[0]).toBe('초콜릿');
		expect(near('떡뽁이')[0]).toBe('거북이'); expect(near('떡뽁이', '모두', ['이>'])).toEqual(['떡볶이', '라면', '떡']);
		expect(near('고등어', '앞쪽').slice(0, 2)).toEqual(['고등학교', '중학교']); expect(near('고등어').sort()).toEqual(['문어', '생선', '소고기']);
		expect(near('배추벌레')).toEqual(['배추', '양파', '고추']);
	});
	test('시험 낱말의 성적', () => {
		const sum = MODES.map((m) => trial(m).reduce((a, t) => a + t.ok, 0));
		expect(trial('모두').map((t) => [t.type, t.ok, t.n])).toEqual([['합친 말', 73, 78], ['조사나 어미가 붙은 말', 25, 27], ['틀리게 쓴 말', 9, 21], ['생김새에 속기 쉬운 말', 11, 22]]);
		expect(sum[0]).toBe(118); expect(sum[1]).toBeLessThan(sum[0]); expect(sum[2]).toBeLessThan(sum[1]);
	});
});
