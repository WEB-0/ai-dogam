/* 낱말이 서로 상관없다고 치고, 낱말마다 ‘믿음 × 증거’를 한 번씩 되풀이한다 (다항 나이브 베이즈).
   스팸 쪽과 보통 쪽의 곱을 따로 쌓아 가므로, 0을 곱해 둘 다 0이 된 경우도 구별된다. */
export interface Mail { word: readonly number[]; spam: boolean }
export interface Tally { /** 낱말마다 스팸에서 나온 횟수 */ spam: readonly number[]; /** 보통 문자에서 나온 횟수 */ plain: readonly number[]; nSpam: number; nPlain: number; /** 문자 수 */ mSpam: number; mPlain: number }

/** 낱말마다 어느 쪽에 몇 번 나왔는지 센다 */
export function tally(mails: readonly Mail[], size: number): Tally {
	const spam = new Array<number>(size).fill(0), plain = new Array<number>(size).fill(0);
	let nSpam = 0, nPlain = 0, mSpam = 0, mPlain = 0;
	for (const m of mails) {
		if (m.spam) mSpam++; else mPlain++;
		for (const k of m.word) { if (k < 0) continue; if (m.spam) { spam[k]++; nSpam++; } else { plain[k]++; nPlain++; } }
	}
	return { spam, plain, nSpam, nPlain, mSpam, mPlain };
}
/** 스팸에서 낱말 k 가 나올 확률과 보통 문자에서 나올 확률. add 는 못 본 낱말이 0이 되지 않게 더해 세는 수 */
export function chance(t: Tally, k: number, add: number): [spam: number, plain: number] {
	const V = t.spam.length;
	return [(t.spam[k] + add) / (t.nSpam + add * V), (t.plain[k] + add) / (t.nPlain + add * V)];
}
export interface Step { k: number; /** 스팸 쪽으로 몇 배 기울게 하나. 1보다 작으면 보통 쪽 */ times: number; /** 곱하기 전과 뒤의 스팸일 확률. 답이 없으면 NaN */ before: number; after: number; /** 뒤의 비(스팸 ÷ 보통) */ odds: number }
/** 처음 믿음에 낱말의 증거를 하나씩 곱해 간다 */
export function read(t: Tally, words: readonly number[], prior: number, add: number): Step[] {
	let a = prior, b = 1 - prior;
	return words.map((k) => {
		const before = a / (a + b), [s, p] = chance(t, k, add);
		a *= s; b *= p;
		return { k, times: s / p, before, after: a / (a + b), odds: a / b };
	});
}
/** 고른 낱말이 모두 든 문자를 직접 찾아 센다 */
export function together(mails: readonly Mail[], words: readonly number[]): { all: number; spam: number } {
	const hit = mails.filter((m) => words.every((k) => m.word.includes(k)));
	return { all: hit.length, spam: hit.filter((m) => m.spam).length };
}
/** 확률을 축 위의 자리로. 비가 몇 배가 되든 같은 배수면 같은 길이를 간다 */
export const logit = (p: number): number => Math.log(p / (1 - p));
