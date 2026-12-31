/* 점수가 기준을 넘으면 ‘악성’이라고 답한다. 기준 하나마다 네 가지 결과(찾음, 놓침, 헛경보, 맞음)가 나오고,
   기준을 끝에서 끝까지 옮기며 (헛경보율, 재현율)을 이으면 ROC 곡선이 된다. */
export interface Case { y: 0 | 1; /** 점수(로짓). 확률 = 1 / (1 + e^−z) */ z: number }
export interface Count { /** 찾은 악성 */ tp: number; /** 놓친 악성 */ fn: number; /** 헛경보 */ fp: number; /** 양성이라고 맞힘 */ tn: number }

/** 점수가 cut 이상이면 악성이라고 답했을 때의 결과 */
export function count(cases: readonly Case[], cut: number): Count {
	const c = { tp: 0, fn: 0, fp: 0, tn: 0 };
	for (const { y, z } of cases) if (z >= cut) { if (y) c.tp++; else c.fp++; } else if (y) c.fn++; else c.tn++;
	return c;
}
/** 전체 가운데 맞힌 몫 */
export const accuracy = (c: Count) => (c.tp + c.tn) / (c.tp + c.fn + c.fp + c.tn);
/** 재현율: 진짜 악성 가운데 찾은 몫 */
export const recall = (c: Count) => c.tp / (c.tp + c.fn);
/** 정밀도: 악성이라고 답한 것 가운데 진짜인 몫. 아무도 악성이라고 하지 않았으면 셀 수 없다(NaN) */
export const precision = (c: Count) => c.tp / (c.tp + c.fp);
/** 헛경보율: 진짜 양성 가운데 악성이라고 잘못 답한 몫 */
export const falseRate = (c: Count) => c.fp / (c.fp + c.tn);

export interface Spot { cut: number; /** 헛경보율 */ x: number; /** 재현율 */ y: number }
/** 기준을 가장 높은 데서 가장 낮은 데로 내리며 지나는 자리들. 점수가 같은 것은 한꺼번에 넘어간다 */
export function roc(cases: readonly Case[]): Spot[] {
	const s = cases.slice().sort((a, b) => b.z - a.z), P = s.filter((c) => c.y).length, N = s.length - P;
	const out: Spot[] = [{ cut: Infinity, x: 0, y: 0 }];
	let tp = 0, fp = 0;
	s.forEach((c, i) => { if (c.y) tp++; else fp++; if (i === s.length - 1 || s[i + 1].z !== c.z) out.push({ cut: c.z, x: fp / N, y: tp / P }); });
	return out;
}
/** 곡선 아래 넓이. 악성 하나와 양성 하나를 아무나 뽑았을 때 악성의 점수가 더 높을 확률과 같다 */
export function auc(line: readonly Spot[]): number {
	let a = 0;
	for (let i = 1; i < line.length; i++) a += ((line[i].x - line[i - 1].x) * (line[i].y + line[i - 1].y)) / 2;
	return a;
}
/** 점수가 흩어진 모양은 그대로 두고 사람 수만 바꾼다. 줄을 세워 고른 간격으로 뽑는다 */
export function resize(cases: readonly Case[], benign: number, malignant: number): Case[] {
	const pick = (y: 0 | 1, n: number) => {
		const z = cases.filter((c) => c.y === y).map((c) => c.z).sort((a, b) => a - b);
		return Array.from({ length: n }, (_, i): Case => { const at = ((i + 0.5) / n) * z.length - 0.5, k = Math.min(z.length - 1, Math.max(0, Math.floor(at))), u = Math.min(1, Math.max(0, at - k)); return { y, z: z[k] + (z[Math.min(z.length - 1, k + 1)] - z[k]) * u }; });
	};
	return [...pick(0, benign), ...pick(1, malignant)];
}

/** 점 무더기. 너비 d 인 칸으로 나누어 바닥부터 한 층씩 쌓는다. x 는 점의 가로 자리(px), h 는 바닥에서 점 중심까지의 높이 */
export function heap(x: readonly number[], d: number): { x: Float64Array; h: Float64Array; top: number } {
	const tall = new Map<number, number>(), at = new Float64Array(x.length), h = new Float64Array(x.length);
	let top = 0;
	x.map((_, i) => i).sort((a, b) => x[a] - x[b]).forEach((i) => {
		const k = Math.floor(x[i] / d), n = tall.get(k) ?? 0;
		at[i] = (k + 0.5) * d; h[i] = (n + 0.5) * d;
		tall.set(k, n + 1); top = Math.max(top, (n + 1) * d);
	});
	return { x: at, h, top };
}
