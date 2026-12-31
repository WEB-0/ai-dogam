/* 영수증 한 장은 담긴 물건을 비트로 적은 수 하나다. 물건 0번이 담겼으면 1, 1번이면 2, 2번이면 4 …
   물건 묶음도 같은 꼴로 적으면 '묶음을 모두 담은 영수증'은 (영수증 & 묶음) === 묶음 인 것들이다. */
export const ITEMS = ['빵', '우유', '라면', '김밥', '물'] as const;
export const K = ITEMS.length;
export const ALL = (1 << K) - 1;

/** 묶음에 든 물건의 번호들 */
export const parts = (s: number): number[] => ITEMS.flatMap((_, i) => (s & (1 << i) ? [i] : []));
export const size = (s: number): number => parts(s).length;
export const has = (big: number, small: number): boolean => (big & small) === small;
/** 묶음을 모두 담은 영수증의 수 */
export const count = (slips: readonly number[], s: number): number => slips.filter((b) => has(b, s)).length;

/** 묶음 31가지. 작은 것부터, 크기가 같으면 앞 물건이 든 것부터 */
export const SETS: readonly number[] = Array.from({ length: ALL }, (_, i) => i + 1).sort((a, b) => size(a) - size(b) || parts(a).join('').localeCompare(parts(b).join('')));

export interface Look { s: number; /** 담긴 영수증 수 */ n: number; /** 최소 횟수를 넘겼나 */ ok: boolean }
/** 작은 묶음부터 센다. 한 개를 뺀 묶음 가운데 하나라도 자주 나오지 않았으면 세지 않고 건너뛴다 */
export function apriori(slips: readonly number[], min: number): { looks: Look[]; skipped: number[] } {
	const good = new Set<number>(), looks: Look[] = [], skipped: number[] = [];
	for (const s of SETS) {
		const p = parts(s);
		if (p.length > 1 && !p.every((i) => good.has(s & ~(1 << i)))) { skipped.push(s); continue; }
		const n = count(slips, s), ok = n >= min;
		looks.push({ s, n, ok });
		if (ok) good.add(s);
	}
	return { looks, skipped };
}

export interface Rule { from: number; to: number; /** 둘 다 담은 영수증 */ both: number; /** from 을 담은 영수증 */ base: number; /** to 를 담은 영수증 */ hit: number; /** 신뢰도: from 을 산 사람 가운데 to 도 산 비율 */ conf: number; /** 향상도: 아무나 골랐을 때의 비율보다 몇 배인가 */ lift: number }
/** 규칙 'from 을 사면 to 도' */
export function rule(slips: readonly number[], from: number, to: number): Rule {
	const both = count(slips, from | to), base = count(slips, from), hit = count(slips, to), conf = base ? both / base : NaN;
	return { from, to, both, base, hit, conf, lift: hit ? conf / (hit / slips.length) : NaN };
}

/** 지어낸 편의점 영수증 12장. 빵 6, 우유 6, 라면 5, 김밥 4, 물 10장 */
export const SLIPS: readonly number[] = ['빵우물', '라김물', '빵우', '물', '빵라물', '라김', '빵우물', '우물', '빵우라물', '김물', '라김물', '빵우물'].map((t) => [...t].reduce((s, c) => s | (1 << '빵우라김물'.indexOf(c)), 0));
