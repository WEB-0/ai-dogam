/* 공원에 있는 사람들의 자리(m). 씨앗을 정해 만든 자료다.
   paths    굽은 산책로 둘과 외따로 있는 사람들. 초승달 둘이 맞물린 모양
   meetups  촘촘한 모임 둘과 성긴 모임 하나 */
import { rng } from '../../kit/rng.ts';
export type Pt = readonly [number, number];
export interface Crowd {
	pts: Pt[];
	/** 어느 길·어느 모임에서 나온 사람인지. 외따로 있으면 −1 */
	from: number[];
}
const at1 = (v: number) => Math.round(v * 10) / 10;
/** 차례를 섞되, 맨 앞에는 길·모임마다 한 사람씩 세운다. 무리의 색이 늘 이 차례로 정해진다 */
function crowd(raw: { p: Pt; from: number }[], groups: number, r: ReturnType<typeof rng>): Crowd {
	const mixed = r.shuffle(raw);
	for (let k = 0; k < groups; k++) { const i = mixed.findIndex((q, j) => j >= k && q.from === k); [mixed[k], mixed[i]] = [mixed[i], mixed[k]]; }
	return { pts: mixed.map((q) => q.p), from: mixed.map((q) => q.from) };
}

/** 굽은 산책로 둘. 반지름 50 m 인 반원이 서로 맞물려 있다. count 는 두 산책로에 있는 사람 수 */
export function paths(seed: number, count: readonly [number, number] = [60, 60], lone = 12, wide = 3): Crowd {
	const r = rng(seed), raw: { p: Pt; from: number }[] = [];
	for (let k = 0; k < 2; k++) for (let i = 0; i < count[k]; i++) {
		const t = (Math.PI * (i + r.next())) / count[k], R = 50 + r.normal(0, wide), s = k ? -1 : 1;
		raw.push({ p: [at1((k ? 120 : 70) - s * R * Math.cos(t)), at1((k ? 57 : 40) + s * R * Math.sin(t))], from: k });
	}
	for (let c = 0, n = 0; c < lone && n < 4000; n++) {
		const p: Pt = [at1(r.range(4, 186)), at1(r.range(0, 97))];
		if (raw.every((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) > (q.from < 0 ? 11 : 13))) { raw.push({ p, from: -1 }); c++; }
	}
	return crowd(raw, 2, r);
}
/** 촘촘한 모임 둘이 나란히 있고, 넓게 흩어진 성긴 모임 하나가 따로 있다 */
export function meetups(seed: number, apart = 27, sparse = 24): Crowd {
	const r = rng(seed), raw: { p: Pt; from: number }[] = [];
	/* 원 안에 서로 너무 붙지 않게 고루 선다 */
	const put = (x: number, y: number, R: number, n: number, gap: number, from: number) => {
		const own: Pt[] = [];
		for (let t = 0; own.length < n && t < 20000; t++) { const a = r.range(0, 2 * Math.PI), d = R * Math.sqrt(r.next()), p: Pt = [at1(x + d * Math.cos(a)), at1(y + d * Math.sin(a))]; if (own.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > gap)) own.push(p); }
		for (const p of own) raw.push({ p, from });
	};
	put(47 - apart / 2, 50, 9, 34, 1.7, 0); put(47 + apart / 2, 50, 9, 34, 1.7, 1); put(136, 49, 43, sparse, 8.5, 2);
	return crowd(raw, 3, r);
}
/** 넓은 잔디밭에 크기가 다른 네 모임이 있고, 몇 사람은 흩어져 있다. 왼쪽 둘보다 오른쪽 둘이 서로 가깝다 */
export function lawn(seed: number, sizes: readonly number[] = [44, 32, 24, 16], stray = 12): Crowd {
	const r = rng(seed), raw: { p: Pt; from: number }[] = [], at: readonly [number, number, number][] = [[38, 64, 8.5], [74, 30, 8], [128, 70, 7], [153, 47, 6.5]];
	at.forEach(([x, y, sd], k) => { for (let i = 0; i < sizes[k];) { const u = r.normal(0, sd), v = r.normal(0, sd); if (Math.hypot(u, v) < 2.3 * sd) { raw.push({ p: [at1(x + u), at1(y + v)], from: k }); i++; } } });
	for (let i = 0; i < stray; i++) raw.push({ p: [at1(r.range(4, 186)), at1(r.range(0, 97))], from: -1 });
	return crowd(raw, 4, r);
}
