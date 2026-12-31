/* 적은 쪽을 늘리는 두 가지 방법과, 그것을 보고 답하는 다섯 이웃의 투표.
   SMOTE: 적은 쪽 점 하나와 그 가까운 이웃 하나를 잇는 선 위 아무 데나 새 점을 놓는다. */
import type { Rng } from '../../kit/rng.ts';
export type Pt = readonly [x: number, y: number];

/** 점마다 가까운 차례로 이웃 k개의 번호 (자기는 빼고) */
export function nearest(pts: readonly Pt[], k: number): number[][] {
	return pts.map((p, i) => pts.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1]), j] as const).filter((d) => d[1] !== i).sort((a, b) => a[0] - b[0]).slice(0, k).map((d) => d[1]));
}
/** 새 점 하나. a 번 점에서 이웃 b 쪽으로 t(0…1)만큼 간 자리 */
export interface Made { p: Pt; a: number; b: number; t: number }
/** 이웃 사이에 새로 만들기. 있는 점마다 돌아가며 하나씩 만든다 */
export function between(pts: readonly Pt[], n: number, k: number, r: Rng): Made[] {
	const near = nearest(pts, k);
	return Array.from({ length: n }, (_, i) => {
		const a = i % pts.length, b = r.pick(near[a]), t = r.next(), p = pts[a], q = pts[b];
		return { p: [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])], a, b, t };
	});
}
/** 그대로 복사하기 */
export const copies = (pts: readonly Pt[], n: number): Made[] => Array.from({ length: n }, (_, i) => ({ p: pts[i % pts.length], a: i % pts.length, b: i % pts.length, t: 0 }));

/** 정해 둔 자리마다 0인 점과 1인 점에서 저마다 가까운 셋까지의 거리를 간직해 두고, 점이 하나 늘 때마다 고친다.
    가까운 다섯 가운데 1이 셋 이상이라는 말은, 세 번째로 가까운 1이 세 번째로 가까운 0보다 가깝다는 말과 같다. */
export class Poll {
	readonly n: number;
	#x: Float64Array; #y: Float64Array;
	/* 자리마다 여섯 칸. 앞의 셋은 0인 점, 뒤의 셋은 1인 점까지의 거리의 제곱 (가까운 차례) */
	#d: Float64Array;
	constructor(x: Float64Array, y: Float64Array) { this.n = x.length; this.#x = x; this.#y = y; this.#d = new Float64Array(this.n * 6).fill(Infinity); }
	/** 이름표가 y 인 점 하나를 보탠다 */
	add(p: Pt, y: 0 | 1) {
		const X = this.#x, Y = this.#y, D = this.#d;
		for (let i = 0, k = y * 3; i < this.n; i++, k += 6) {
			const u = X[i] - p[0], w = Y[i] - p[1], d = u * u + w * w;
			if (d >= D[k + 2]) continue;
			if (d < D[k + 1]) { D[k + 2] = D[k + 1]; if (d < D[k]) { D[k + 1] = D[k]; D[k] = d; } else D[k + 1] = d; } else D[k + 2] = d;
		}
		return this;
	}
	/** 1인 점이 얼마나 앞서는가 (거리의 차이). 0보다 크면 다섯 이웃의 투표에서 1이 이긴다 */
	lead(i: number): number { return Math.sqrt(this.#d[i * 6 + 2]) - Math.sqrt(this.#d[i * 6 + 5]); }
	says(i: number): 0 | 1 { return this.#d[i * 6 + 5] < this.#d[i * 6 + 2] ? 1 : 0; }
	copy(): Poll { const c = new Poll(this.#x, this.#y); c.#d.set(this.#d); return c; }
}

export interface Case { p: Pt; y: 0 | 1 }
export interface Mark { /** 틀린 자리 */ wrong: boolean[]; /** 놓친 1 */ miss: number; ones: number; /** 헛경보 */ alarm: number; zeros: number }
/** 답을 정답과 견준다 */
export function grade(poll: Poll, cases: readonly Case[]): Mark {
	const m: Mark = { wrong: [], miss: 0, ones: 0, alarm: 0, zeros: 0 };
	cases.forEach((c, i) => { const w = poll.says(i) !== c.y; m.wrong.push(w); if (c.y) { m.ones++; if (w) m.miss++; } else { m.zeros++; if (w) m.alarm++; } });
	return m;
}
export const ask = (cases: readonly Case[]) => new Poll(Float64Array.from(cases, (c) => c.p[0]), Float64Array.from(cases, (c) => c.p[1]));

export interface Draw { /** 배우는 자료. 앞이 많은 쪽, 뒤가 적은 쪽 */ learn: Case[]; /** 적은 쪽 점만 */ few: Pt[]; /** 따로 둔 시험 자료 */ exam: Case[]; /** 눈금 맞추기에 쓴 평균과 표준편차 */ m: Pt; s: Pt }
/** 많은 쪽 zeros 건, 적은 쪽 ones 건을 뽑아 배우게 하고 나머지는 시험에 쓴다. 두 특징은 배우는 자료의 평균 0, 표준편차 1로 맞춘다 */
export function draw(all: readonly Case[], zeros: number, ones: number, r: Rng): Draw {
	const a = r.shuffle(all.filter((c) => !c.y)), b = r.shuffle(all.filter((c) => c.y));
	const raw = [...a.slice(0, zeros), ...b.slice(0, ones)], rest = [...a.slice(zeros), ...b.slice(ones)];
	const m = [0, 1].map((k) => raw.reduce((s, c) => s + c.p[k], 0) / raw.length), s = [0, 1].map((k) => Math.sqrt(raw.reduce((v, c) => v + (c.p[k] - m[k]) ** 2, 0) / raw.length));
	const z = (c: Case): Case => ({ y: c.y, p: [(c.p[0] - m[0]) / s[0], (c.p[1] - m[1]) / s[1]] });
	const learn = raw.map(z);
	return { learn, few: learn.slice(zeros).map((c) => c.p), exam: rest.map(z), m: [m[0], m[1]], s: [s[0], s[1]] };
}
