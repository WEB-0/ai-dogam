/** 씨앗이 같으면 언제나 같은 결과가 나오는 난수. 시뮬레이션에서는 Math.random 대신 이것을 쓴다. */
export interface Rng {
	/** 0 이상 1 미만 */
	next(): number;
	normal(mean?: number, sd?: number): number;
	/** 0 … n-1 */
	int(n: number): number;
	range(a: number, b: number): number;
	pick<T>(a: readonly T[]): T;
	shuffle<T>(a: readonly T[]): T[];
	/** 가중치에 비례해 번호를 하나 뽑는다 */
	weighted(w: ArrayLike<number>): number;
}
export function rng(seed: number): Rng {
	let a = (seed * 2654435761) >>> 0;
	let spare: number | null = null;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const self: Rng = {
		next,
		normal(mean = 0, sd = 1) {
			if (spare !== null) { const s = spare; spare = null; return mean + sd * s; }
			let u = 0;
			while (u === 0) u = next();
			const r = Math.sqrt(-2 * Math.log(u)), th = 2 * Math.PI * next();
			spare = r * Math.sin(th);
			return mean + sd * r * Math.cos(th);
		},
		int: (n) => Math.floor(next() * n),
		range: (lo, hi) => lo + next() * (hi - lo),
		pick: (arr) => arr[Math.floor(next() * arr.length)],
		shuffle(arr) {
			const o = arr.slice();
			for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
			return o;
		},
		weighted(w) {
			let s = 0;
			for (let i = 0; i < w.length; i++) s += w[i];
			let u = next() * s;
			for (let i = 0; i < w.length; i++) { u -= w[i]; if (u < 0) return i; }
			return w.length - 1;
		}
	};
	return self;
}
