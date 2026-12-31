/*
  34번 SHAP. 모델이 낸 답 하나를 단서 다섯의 몫으로 나눈다. 부분집합 32가지와 차례 120가지를 모두 그대로 센다.
  model.json 은 tools/train/shap_bike.py 가 만들었다: 깊이 3짜리 회귀 나무 25그루를 더하는 그래디언트 부스팅.
*/
import { BIKE_OPEN, type BikeDay } from '#data/bike.ts';
import model from './model.json';

export const NAMES = ['기온', '비', '습도', '쉬는 날', '계절'] as const;
const N = NAMES.length;

/** 그날의 단서 다섯. 쉬는 날은 주말이나 공휴일이면 1, 계절은 0 봄 … 3 겨울 */
export const clues = (d: BikeDay): number[] => [d.temp, d.rain, d.humidity, d.holiday || d.dow === 0 || d.dow === 6 ? 1 : 0, d.season];
export const YEAR: readonly number[][] = BIKE_OPEN.map(clues);
export const TREES = model.trees.length;
/** 배우지 않은 날에서 평균 몇 회 빗나갔는가 (열 묶음으로 나누어 잰 값) */
export const MISS = model.miss;
/** 352일마다 구해 둔 기온의 공평한 몫 */
export const WARMTH: readonly number[] = model.temp;

/** 마디 하나는 [물을 단서, 기준값, 이하이면 갈 곳, 넘으면 갈 곳], 잎은 [−1, 더할 값] */
const trees = model.trees as number[][][];
export function predict(x: ArrayLike<number>): number {
	let y = model.base;
	for (const tree of trees) {
		let n = tree[0];
		while (n[0] >= 0) n = tree[x[n[0]] <= n[1] ? n[2] : n[3]];
		y += n[1];
	}
	return y;
}

/* 잎마다 거기까지 오는 물음과, 단서의 묶음 m 이 그 물음을 모두 지나는 날의 비율 rate[m] 을 한 번만 세어 둔다 */
type Test = [clue: number, cut: number, left: boolean];
const ALL = (1 << N) - 1;
const fail = (tests: Test[], x: ArrayLike<number>) => tests.reduce((bad, [i, cut, left]) => (x[i] <= cut === left ? bad : bad | (1 << i)), 0);
const leaves: { value: number; tests: Test[]; rate: number[] }[] = [];
for (const tree of trees) {
	(function walk(n: number, tests: Test[]) {
		const [i, cut, left, right] = tree[n];
		if (i >= 0) { walk(left, [...tests, [i, cut, true]]); walk(right, [...tests, [i, cut, false]]); return; }
		const bad = YEAR.map((day) => fail(tests, day));
		leaves.push({ value: cut, tests, rate: Array.from({ length: 1 << N }, (_, m) => bad.filter((b) => !(b & m)).length / YEAR.length) });
	})(0, []);
}

/**
 * 단서의 일부만 알 때의 예측 32가지. 모르는 칸에 352일의 값을 하나씩 넣어 물은 예측의 평균과 같다.
 * 아는 단서의 묶음 s 는 두 자리 수로 적는다: 1 기온, 2 비, 4 습도, 8 쉬는 날, 16 계절
 */
export function known(x: readonly number[]): Float64Array {
	const v = new Float64Array(1 << N).fill(model.base);
	for (const { value, tests, rate } of leaves) {
		const bad = fail(tests, x);
		for (let s = 0; s <= ALL; s++) if (!(bad & s)) v[s] += value * rate[ALL & ~s];
	}
	return v;
}

const line = (left: number[]): number[][] => (left.length ? left.flatMap((i) => line(left.filter((j) => j !== i)).map((rest) => [i, ...rest])) : [[]]);
/** 단서 다섯을 늘어놓는 차례 120가지 */
export const ORDERS: readonly (readonly number[])[] = line(NAMES.map((_, i) => i));
/** 이 차례가 ORDERS 의 몇 번째인가 */
export const place = (order: readonly number[]): number => ORDERS.findIndex((o) => o.every((c, k) => c === order[k]));

/** 이 차례로 하나씩 알려 줄 때 단서마다 예측이 바뀐 만큼 */
export function shares(v: ArrayLike<number>, order: readonly number[]): number[] {
	const out = Array<number>(N).fill(0);
	let s = 0;
	for (const i of order) { out[i] = v[s | (1 << i)] - v[s]; s |= 1 << i; }
	return out;
}

/** 여러 차례에서 구한 몫의 평균. 120가지를 모두 넣으면 섀플리 값이다 */
export const average = (rows: readonly number[][]): number[] => NAMES.map((_, i) => rows.reduce((a, r) => a + r[i], 0) / rows.length);

/** 몫을 정수로 적되 합이 total 과 꼭 맞게 한다. 내림한 뒤 많이 깎인 것부터 1씩 돌려준다 */
export function tidy(a: readonly number[], total: number): number[] {
	const out = a.map(Math.floor), rest = a.map((x, i) => ({ i, r: x - out[i] })).sort((p, q) => q.r - p.r);
	for (let k = total - out.reduce((p, q) => p + q, 0), j = 0; j < k; j++) out[rest[j % N].i]++;
	return out;
}
