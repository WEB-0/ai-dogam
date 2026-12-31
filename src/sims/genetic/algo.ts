/* 유전 알고리즘. 자리의 가로와 세로를 유전자 두 개로 보고, 높은 자리의 개체를 부모로 더 자주 뽑아 다음 세대를 만든다. */
import { rng } from '../../kit/rng.ts';
import { AROUND, DEPTH, FOUND, HEIGHT, height, PEAK_SPOTS, peakNear, WIDTH, type Spot } from '../../worlds/mountain/mountain.ts';
import { climb } from '../hill-climbing/algo.ts';
import { COLD, HOT, look } from '../simulated-annealing/algo.ts';
import { flight, peakOf } from '../pso/algo.ts';

/** 한 세대의 개체 수와 세대 수 */
export const MANY = 20, TIMES = 30;
/** 돌연변이가 유전자를 흔드는 크기. 정규분포의 표준편차 (km) */
export const SHAKE = 0.8;
/** 유전자 하나가 바뀔 확률 */
export const CHANCES = [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1] as const;

export interface Birth { /** 가로를 준 부모와 세로를 준 부모. 앞 세대에서의 등수 (0부터) */ a: number; b: number; /** 돌연변이가 일어나기 전의 자리 */ born: Spot }
export interface Body extends Spot { z: number; /** 첫 세대이거나 그대로 남은 개체면 null */ birth: Birth | null }
/** 한 세대. 높은 개체부터 등수대로 늘어놓는다 */
export type Crowd = readonly Body[];
interface Dice { next(): number; int(n: number): number; normal(mean?: number, sd?: number): number }

/* 지도 끝을 넘어가면 넘어간 만큼 되돌아온다 */
const back = (v: number, end: number) => Math.min(end, Math.max(0, v < 0 ? -v : v > end ? 2 * end - v : v));
const body = (x: number, y: number, birth: Birth | null): Body => ({ x, y, z: height(x, y), birth });
const ranked = (all: Body[]): Crowd => all.sort((p, q) => q.z - p.z);

/** 온 산에 아무렇게나 흩어 놓은 첫 세대 */
export const settle = (r: Dice): Crowd => ranked(Array.from({ length: MANY }, () => body(r.next() * WIDTH, r.next() * DEPTH, null)));
/** 부모 하나를 뽑는다. 아무나 둘을 골라 더 높은 쪽, 곧 등수가 앞선 쪽이다 */
export const parent = (r: Dice) => Math.min(r.int(MANY), r.int(MANY));
/** 등수(0부터)마다 부모로 뽑힐 확률 */
export const odds = (rank: number) => (2 * (MANY - rank) - 1) / MANY ** 2;
/** 다음 세대. 부모 둘을 뽑아 자식 하나를 만드는 일을 스무 번 한다. keep 이면 가장 높은 개체 하나는 그대로 남긴다 */
export function breed(old: Crowd, p: number, r: Dice, keep = false): Crowd {
	const next: Body[] = keep ? [{ ...old[0], birth: null }] : [];
	/* 바뀌지 않아도 난수는 똑같이 뽑아서, 확률만 바꾸면 나머지 운은 그대로다 */
	const shake = (v: number, end: number) => { const hit = r.next() < p, d = r.normal(0, SHAKE); return hit ? back(v + d, end) : v; };
	while (next.length < MANY) {
		const a = parent(r), b = parent(r), born = { x: old[a].x, y: old[b].y };
		next.push(body(shake(born.x, WIDTH), shake(born.y, DEPTH), { a, b, born }));
	}
	return ranked(next);
}
/** 처음부터 끝까지. lineage[t] 는 t 세대 */
export function lineage(p: number, seed: number, keep = false): Crowd[] {
	const r = rng(seed), out = [settle(r)];
	while (out.length <= TIMES) out.push(breed(out[out.length - 1], p, r, keep));
	return out;
}
export const mean = (c: Crowd) => c.reduce((s, b) => s + b.z, 0) / c.length;
/** 서로 다른 자리의 수 */
export const kinds = (c: Crowd) => new Set(c.map((b) => `${b.x},${b.y}`)).size;
/** 가장 높은 개체가 있는 봉우리의 번호. 꼭대기는 950 m 를 넘어야 친다. 봉우리에 못 미쳤으면 −1 */
export function summit(c: Crowd): number { const k = peakNear(c[0]); return k === 0 && c[0].z < FOUND ? -1 : k; }
/** 확률마다 100번씩 세는 실험의 i 번째. 마지막 세대가 오른 봉우리 */
export const trial = (level: number, keep: boolean, i: number) => summit(lineage(CHANCES[level], 13117 + i * 7919, keep)[TIMES]);

/** 유전 알고리즘이 한 번 도는 동안 높이를 재는 횟수. 입자 군집 최적화와 같다 */
export const BUDGET = MANY * (TIMES + 1);
/** 높이를 같은 횟수만큼 재게 하고 견줄 다섯 방법. 모두 아무 데서나 출발한다. 가장 높은 봉우리를 처음 찾을 때까지 잰 횟수, 못 찾으면 Infinity */
export const RIVALS: readonly { name: string; find: (seed: number) => number }[] = [
	{ name: '언덕 오르기', find(seed) { // 멈추면 다른 데서 다시 출발한다
		const r = rng(seed); let n = 0;
		while (n < BUDGET) {
			let at = r.int(HEIGHT.length); n++;
			for (;;) {
				if (at === PEAK_SPOTS[0]) return n;
				n += AROUND[at].length; if (n > BUDGET) return Infinity;
				const next = climb(at); if (next === at) break; at = next;
			}
		}
		return Infinity;
	} },
	{ name: '담금질 기법', find(seed) { // 620걸음 만에 다 식도록 맞춘다
		const r = rng(seed); let at = r.int(HEIGHT.length), T = HOT;
		for (let n = 1; n <= BUDGET; n++) { if (at === PEAK_SPOTS[0]) return n; const t = look(at, T, r); if (t.ok) at = t.to; T *= (COLD / HOT) ** (1 / BUDGET); }
		return Infinity;
	} },
	{ name: '입자 군집 최적화', find(seed) { const k = flight(null, 0.2, seed).findIndex((f) => peakOf(f) === 0); return k < 0 ? Infinity : MANY * (k + 1); } },
	{ name: '유전 알고리즘', find(seed) { const k = lineage(0.1, seed).findIndex((c) => summit(c) === 0); return k < 0 ? Infinity : MANY * (k + 1); } },
	{ name: '아무 데나 재 보기', find(seed) {
		const r = rng(seed);
		for (let n = 1; n <= BUDGET; n++) { const p = { x: r.next() * WIDTH, y: r.next() * DEPTH }; if (height(p.x, p.y) >= FOUND && peakNear(p) === 0) return n; }
		return Infinity;
	} }
];
/** 방법 하나의 i 번째 겨루기. 다섯 방법이 같은 씨앗을 쓴다 */
export const race = (method: number, i: number) => RIVALS[method].find(4960661 + i * 7919);
