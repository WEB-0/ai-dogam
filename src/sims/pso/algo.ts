/* 입자 군집 최적화. 새 스무 마리가 산 위를 난다. 저마다 가던 쪽, 자기가 찾은 곳, 무리가 찾은 곳을 섞어 다음 자리를 정한다. */
import { rng } from '../../kit/rng.ts';
import { DEPTH, FOUND, height, peakNear, WIDTH, type Spot } from '../../worlds/mountain/mountain.ts';

/** 마릿수, 움직이는 횟수 */
export const MANY = 20, MOVES = 30;
/** 가던 속도를 이어 가는 비율, 내가 찾은 곳을 따라가는 힘, 한 번에 움직일 수 있는 거리(km) */
export const KEEP = 0.8, OWN = 0.3, FAST = 1.5;
/** 처음에 출발점을 둘러싼 고리의 반지름 (km) */
export const RING = 1.2;
/** 무리가 찾은 곳을 따라가는 힘. 0 이면 서로 알려 주지 않는 것과 같다 */
export const PULLS = [0, 0.05, 0.1, 0.2, 0.4, 0.8, 1.2] as const;

export type Vec = readonly [number, number];
export interface Found extends Spot { z: number }
export interface Bird extends Spot { /** 방금 움직인 방향과 거리 */ v: Vec; /** 내가 찾은 가장 높은 자리 */ own: Found }
export interface Flock { birds: readonly Bird[]; /** 무리가 찾은 가장 높은 자리 */ best: Found }
interface Dice { next(): number }

/** 한 마리의 다음 움직임. 화살표 셋과 그 합. 합이 너무 길면 방향은 두고 길이만 줄인다 */
export function turn(at: Spot, v: Vec, own: Spot, best: Spot, pull: number, r1: number, r2: number): { keep: Vec; own: Vec; group: Vec; sum: Vec } {
	const a: Vec = [KEEP * v[0], KEEP * v[1]], b: Vec = [OWN * r1 * (own.x - at.x), OWN * r1 * (own.y - at.y)], c: Vec = [pull * r2 * (best.x - at.x), pull * r2 * (best.y - at.y)];
	const x = a[0] + b[0] + c[0], y = a[1] + b[1] + c[1], k = Math.min(1, FAST / (Math.hypot(x, y) || 1));
	return { keep: a, own: b, group: c, sum: [k * x, k * y] };
}
const inside = (x: number, y: number): Spot => ({ x: Math.min(WIDTH, Math.max(0, x)), y: Math.min(DEPTH, Math.max(0, y)) });
/* 지도 끝을 넘어가면 속도가 절반이 되어 되돌아온다 */
const bounce = (n: number, v: number, end: number): Vec => (n < 0 ? [-n, -v / 2] : n > end ? [2 * end - n, -v / 2] : [n, v]);
const highest = (birds: readonly Bird[], best?: Found) => birds.reduce((m, b) => (b.own.z > m.z ? b.own : m), best ?? birds[0].own);

/** 출발점 둘레에 둥글게 퍼져 바깥으로 나는 무리. 출발점을 주지 않으면 온 산에 아무렇게나 흩어 놓는다 */
export function scatter(from: Spot | null, r: Dice): Flock {
	const birds = Array.from({ length: MANY }, (_, i): Bird => {
		const t = ((i + r.next()) / MANY) * 2 * Math.PI, dx = Math.cos(t), dy = Math.sin(t);
		const at = from ? inside(from.x + RING * dx, from.y + RING * dy) : { x: r.next() * WIDTH, y: r.next() * DEPTH };
		return { ...at, v: [FAST * dx, FAST * dy], own: { ...at, z: height(at.x, at.y) } };
	});
	return { birds, best: highest(birds) };
}
/** 모두 한 번씩 움직이고 높이를 잰다 */
export function fly({ birds, best }: Flock, pull: number, r: Dice): Flock {
	const next = birds.map((b): Bird => {
		const { sum } = turn(b, b.v, b.own, best, pull, r.next(), r.next());
		const [x, vx] = bounce(b.x + sum[0], sum[0], WIDTH), [y, vy] = bounce(b.y + sum[1], sum[1], DEPTH), at = { x, y }, z = height(x, y);
		return { ...at, v: [vx, vy], own: z > b.own.z ? { ...at, z } : b.own };
	});
	return { birds: next, best: highest(next, best) };
}
/** 처음부터 끝까지. flight[k] 는 k 번 움직인 뒤의 무리 */
export function flight(from: Spot | null, pull: number, seed: number): Flock[] {
	const r = rng(seed), out = [scatter(from, r)];
	while (out.length <= MOVES) out.push(fly(out[out.length - 1], pull, r));
	return out;
}
/** 무리가 찾은 자리에서 0.5 km 안에 있는 새의 수 */
export const near = ({ birds }: Flock, p: Spot, far = 0.5) => birds.filter((b) => Math.hypot(b.x - p.x, b.y - p.y) < far).length;
export const meanHeight = ({ birds }: Flock) => birds.reduce((s, b) => s + height(b.x, b.y), 0) / birds.length;
/** 무리가 찾은 봉우리의 번호. 꼭대기는 950 m 를 넘는 자리를 찾아야 친다. 봉우리에 못 미쳤으면 −1 */
export function peakOf({ best }: Flock): number { const k = peakNear(best); return k === 0 && best.z < FOUND ? -1 : k; }
/** 힘마다 100번씩 세는 실험의 i 번째. 씨앗을 정해 두어 늘 같은 횟수가 나오고, 처음 출발점에서는 그 횟수가 정확한 확률과 두 번 안에서 맞는다 */
export const trial = (from: Spot | null, level: number, i: number) => peakOf(flight(from, PULLS[level], 247205 + i * 7919)[MOVES]);
