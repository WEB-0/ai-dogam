/* 메트로폴리스 방법. 산 전체의 모양은 모르고, 지금 자리와 가려는 자리의 높이만 견주며 걷는다.
   자리 x 는 0–10 km, 높이는 m 다. */
import type { Rng } from '../../kit/rng.ts';

export const WIDE = 10, BINS = 50, BIN = WIDE / BINS;
/** 화면에서 쓰는 난수 씨앗. 처음 여섯 걸음에 오르기, 내려가기, 퇴짜가 모두 나온다 */
export const SEED = 246;
/** 슬라이더의 값(자릿수)을 한 걸음의 크기(km)로. 화면에 보이는 두 자리 숫자를 그대로 계산에 쓴다 */
export const sizeOf = (e: number) => Number((10 ** e).toPrecision(2));
export interface Hill { key: string; name: string; /** 높이(m). 길 밖은 0 */ at: (x: number) => number; start: number }

const bump = (top: number, c: number, s: number) => (x: number) => top * Math.exp(-0.5 * ((x - c) / s) ** 2);
const a1 = bump(900, 3.2, 0.95), a2 = bump(560, 7.1, 0.8);
const b1 = bump(900, 2.2, 0.55), b2 = bump(650, 8.0, 0.6);
const inside = (f: (x: number) => number) => (x: number) => (x < 0 || x > WIDE ? 0 : f(x));
export const TWIN: Hill = { key: 'twin', name: '얕게', at: inside((x) => 40 + a1(x) + a2(x)), start: 1.2 };
export const APART: Hill = { key: 'apart', name: '깊게', at: inside((x) => 0.002 + b1(x) + b2(x)), start: 2.2 };
export const HILLS = [TWIN, APART];

/** 칸마다 산이 차지하는 몫 (다 더하면 1). 칸 하나를 40조각으로 나누어 잰다 */
export function truth(h: Hill): number[] {
	const v = Array.from({ length: BINS }, (_, i) => { let s = 0; for (let k = 0; k < 40; k++) s += h.at((i + (k + 0.5) / 40) * BIN); return s / 40; });
	const sum = v.reduce((a, b) => a + b, 0);
	return v.map((x) => x / sum);
}
/** 산의 평균 높이(m) × 칸 수. 발자국의 몫을 높이로 바꿀 때 곱한다 */
export function total(h: Hill): number { let s = 0; for (let i = 0; i < BINS * 40; i++) s += h.at(((i + 0.5) / 40) * BIN); return s / 40; }

export interface Try { from: number; to: number; /** 갈 확률 */ odds: number; went: boolean }
/** 한 걸음. 앞뒤로 size 안의 아무 자리나 짚어 보고, 높으면 가고 낮으면 높이의 비율만큼의 확률로 간다.
    strict 이면 낮은 곳으로는 절대 가지 않는다(언덕 오르기). */
export function stride(h: Hill, x: number, size: number, r: Rng, strict = false): Try {
	const to = x + (2 * r.next() - 1) * size, ratio = h.at(to) / h.at(x), odds = ratio >= 1 ? 1 : strict ? 0 : ratio;
	return { from: x, to, odds, went: r.next() < odds };
}
export const cell = (x: number) => Math.min(BINS - 1, Math.max(0, Math.floor(x / BIN)));
/** 발자국의 모양과 산의 모양이 겹치지 않는 부분 (0 똑같다, 1 하나도 안 겹친다) */
export function gap(seen: ArrayLike<number>, n: number, want: readonly number[]): number {
	let s = 0;
	for (let i = 0; i < want.length; i++) s += Math.abs(seen[i] / n - want[i]);
	return s / 2;
}
/** n걸음을 걸은 결과만. stride 를 n번 부른 것과 같고, 지금 자리의 높이를 기억해 두어 조금 빠르다 */
export function wander(h: Hill, size: number, n: number, r: Rng, strict = false, start = h.start) {
	const seen = new Float64Array(BINS); let x = start, hx = h.at(x), went = 0;
	for (let i = 0; i < n; i++) {
		const to = x + (2 * r.next() - 1) * size, ht = h.at(to), q = ht / hx, u = r.next();
		if (u < (q >= 1 ? 1 : strict ? 0 : q)) { x = to; hx = ht; went++; }
		seen[cell(x)]++;
	}
	return { seen, went: went / n, x };
}
