/* 파티클 필터로 로봇의 자리 짐작하기. 길이는 m. 로봇은 나침반이 있어 방향은 알고, 자리만 모른다.
   걸음마다 옮기기 → 재기 → 골라 다시 뿌리기. 점마다 더해야 할 움직임의 잡음은 다시 뿌릴 때 한꺼번에 넣는다. */
import { rng, type Rng } from '../../kit/rng.ts';

export type P2 = readonly [number, number];
export const W = 16, H = 8;
/** 거리 재는 장치가 닿는 데까지. 더 멀면 이 값으로 나온다 */
export const REACH = 3.5;
/** 한 걸음의 길이, 걸음을 잴 때의 오차, 거리를 잴 때의 오차 (표준편차) */
export const STRIDE = 0.55, SLIP = 0.08, BLUR = 0.1;
/** 다시 뿌릴 때 흩는 정도와, 거리가 얼마나 어긋나도 봐줄지 (표준편차) */
export const SHAKE = 0.1, SLACK = 0.4;
/** 새로 뿌리기를 켰을 때 아무 데나 뿌리는 몫 */
export const FRESH = 0.05;

/* 벽. 1호실과 2호실은 크기도 문의 자리도 똑같다 */
export type Wall = readonly [number, number, number, number];
export const WALLS: Wall[] = [
	[0, 0, 16, 0], [16, 0, 16, 8], [16, 8, 0, 8], [0, 8, 0, 0],
	[5, 3.6, 5, 8], [10, 3.6, 10, 8],
	[0, 3.6, 3.2, 3.6], [4.2, 3.6, 8.2, 3.6], [9.2, 3.6, 13.6, 3.6], [14.8, 3.6, 16, 3.6],
	[2.6, 0, 2.6, 1.8], [2.6, 1.8, 10.6, 1.8], [10.6, 1.8, 10.6, 0]
];
export interface Room { name: string; x0: number; y0: number; x1: number; y1: number }
export const ROOMS: Room[] = [
	{ name: '1호실', x0: 0, y0: 3.6, x1: 5, y1: 8 }, { name: '2호실', x0: 5, y0: 3.6, x1: 10, y1: 8 }, { name: '3호실', x0: 10, y0: 3.6, x1: 16, y1: 8 },
	{ name: '휴게실', x0: 10.6, y0: 0, x1: 16, y1: 3.6 }, { name: '복도', x0: 0, y0: 0, x1: 10.6, y1: 3.6 }
];
export const solid = (x: number, y: number) => x <= 0 || y <= 0 || x >= W || y >= H || (x > 2.6 && x < 10.6 && y < 1.8);
export const roomOf = (x: number, y: number) => ROOMS.findIndex((r) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1);

/** 오른쪽, 위, 왼쪽, 아래 */
export const DIRS: P2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/* 벽은 모두 가로나 세로다. 셈을 빠르게 하려고 두 무리로 나누어 둔다: [자리, 처음, 끝] 을 이어 붙인 것 */
const flat = (up: boolean) => Float64Array.from(WALLS.filter((w) => (w[0] === w[2]) === up).flatMap(([a, b, c, d]) => (up ? [a, Math.min(b, d), Math.max(b, d)] : [b, Math.min(a, c), Math.max(a, c)])));
const VERT = flat(true), FLAT = flat(false);
/** (x, y) 에서 네 쪽 벽까지의 거리 */
export function beams(x: number, y: number): number[] {
	const out = [REACH, REACH, REACH, REACH];
	for (let i = 0; i < VERT.length; i += 3) if (y >= VERT[i + 1] && y <= VERT[i + 2]) { const d = VERT[i] - x, k = d >= 0 ? 0 : 2, e = Math.abs(d); if (e < out[k]) out[k] = e; }
	for (let i = 0; i < FLAT.length; i += 3) if (x >= FLAT[i + 1] && x <= FLAT[i + 2]) { const d = FLAT[i] - y, k = d >= 0 ? 1 : 3, e = Math.abs(d); if (e < out[k]) out[k] = e; }
	return out;
}
/** a 에서 b 로 곧장 갈 때 벽에 막히는가 */
export function blocked(ax: number, ay: number, bx: number, by: number): boolean {
	for (let i = 0; i < VERT.length; i += 3) { const p = VERT[i]; if ((ax - p) * (bx - p) > 0 || ax === bx) continue; const y = ay + ((by - ay) * (p - ax)) / (bx - ax); if (y >= VERT[i + 1] && y <= VERT[i + 2]) return true; }
	for (let i = 0; i < FLAT.length; i += 3) { const p = FLAT[i]; if ((ay - p) * (by - p) > 0 || ay === by) continue; const x = ax + ((bx - ax) * (p - ay)) / (by - ay); if (x >= FLAT[i + 1] && x <= FLAT[i + 2]) return true; }
	return false;
}

/* 점마다 벽까지의 거리를 다시 재면 느리므로, 0.1 m 칸마다 미리 재어 둔 표를 쓴다. 한 칸에 다섯 값: 네 쪽 거리와, 어느 쪽으로든 벽에 닿지 않고 갈 수 있는 거리 */
const CELL = 0.1, NX = 160, NY = 80;
/* 가장 가까운 벽까지의 거리를 제곱한 값. p 는 벽에 곧게 잰 자리, q 는 벽을 따라 잰 자리 */
function gap(set: Float64Array, p: number, q: number): number {
	let best = Infinity;
	for (let i = 0; i < set.length; i += 3) { const u = p - set[i], v = q < set[i + 1] ? set[i + 1] - q : q > set[i + 2] ? q - set[i + 2] : 0, d = u * u + v * v; if (d < best) best = d; }
	return best;
}
let table: Float32Array | null = null;
function look(): Float32Array {
	if (table) return table;
	table = new Float32Array(NX * NY * 5);
	for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
		const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, k = (j * NX + i) * 5;
		table.set(beams(x, y), k); table[k + 4] = Math.sqrt(Math.min(gap(VERT, x, y), gap(FLAT, y, x))) - CELL * 0.71;
	}
	return table;
}
const cellOf = (x: number, y: number) => (Math.min(NY - 1, Math.max(0, Math.floor(y / CELL))) * NX + Math.min(NX - 1, Math.max(0, Math.floor(x / CELL)))) * 5;
/** a 에서 b 로 갈 수 없는가. 벽이 멀면 하나하나 따지지 않는다 */
const stuck = (t: Float32Array, ax: number, ay: number, bx: number, by: number) => { const g = t[cellOf(ax, ay) + 4]; return !(g > 0 && (bx - ax) ** 2 + (by - ay) ** 2 < g * g) && (solid(bx, by) || blocked(ax, ay, bx, by)); };

/* 로봇이 도는 길. 2호실에서 나와 복도, 휴게실, 3호실, 복도 왼쪽 끝, 1호실을 거쳐 돌아온다 */
export const TOUR: P2[] = [
	[6.2, 6.9], [7.6, 6.9], [8.7, 5.2], [8.7, 2.7], [11.6, 2.7], [13.2, 1.1], [14.2, 2.5], [14.2, 5.0], [12.0, 6.6], [14.2, 5.4], [14.2, 2.7],
	[3.7, 2.7], [1.3, 2.5], [1.3, 1.0], [1.3, 2.5], [3.7, 2.7], [3.7, 5.2], [1.4, 6.8], [3.7, 5.2], [3.7, 2.7], [8.7, 2.7], [8.7, 5.2]
];
export interface Robot { x: number; y: number; /** 다음에 갈 곳 */ goal: number }
export const START: Robot = { x: TOUR[0][0], y: TOUR[0][1], goal: 1 };
/** 한 걸음 걷고, 걸음을 어림한 값을 돌려준다 */
export function walk(b: Robot, r: Rng): { robot: Robot; odo: P2 } {
	let { x, y, goal } = b, left = STRIDE;
	for (let k = 0; k < 6 && left > 1e-9; k++) {
		const [gx, gy] = TOUR[goal], d = Math.hypot(gx - x, gy - y);
		if (d <= left) { x = gx; y = gy; left -= d; goal = (goal + 1) % TOUR.length; if (d > 0.2) break; } else { x += ((gx - x) / d) * left; y += ((gy - y) / d) * left; left = 0; }
	}
	return { robot: { x, y, goal }, odo: [x - b.x + SLIP * r.normal(), y - b.y + SLIP * r.normal()] };
}
/** 아무 데나 내려놓았을 때: 벽에 막히지 않고 갈 수 있는 가장 가까운 곳부터 길을 잇는다 */
export function drop(x: number, y: number): Robot {
	let goal = 0, best = Infinity;
	TOUR.forEach(([gx, gy], i) => { const d = Math.hypot(gx - x, gy - y); if (d > 0.3 && d < best && !blocked(x, y, gx, gy)) { best = d; goal = i; } });
	return { x, y, goal };
}
/** 네 방향 벽까지 잰 거리. 오른쪽, 위, 왼쪽, 아래. 닿지 않으면 REACH 그대로다 */
export const sense = (b: { x: number; y: number }, r: Rng) => beams(b.x, b.y).map((d) => { const e = BLUR * r.normal(); return d >= REACH ? REACH : Math.min(REACH, Math.max(0, d + e)); });

/** 로봇을 몰래 옮긴 일. t 번째 걸음을 걷기 바로 앞에 (x, y) 로 옮긴다. t 가 0이면 처음 내려놓은 자리 */
export interface Move { t: number; x: number; y: number }
export interface Step { robot: Robot; /** 걸었다고 어림한 만큼 */ odo: P2; /** 잰 네 거리 */ z: number[] }
/** 로봇이 steps 걸음 걷고 잰 기록. 옮긴 일이 있어도 잡음은 그대로다 */
export function trip(steps: number, moves: readonly Move[] = [], seed = 1): Step[] {
	const r = rng(seed), out: Step[] = [];
	const put = (t: number) => { const m = moves.findLast((q) => q.t === t); return m && drop(m.x, m.y); };
	let robot = put(0) ?? START;
	out.push({ robot, odo: [0, 0], z: sense(robot, r) });
	for (let t = 1; t <= steps; t++) { const w = walk(put(t) ?? robot, r); robot = w.robot; out.push({ robot, odo: w.odo, z: sense(robot, r) }); }
	return out;
}

/** 짐작들. 점마다 자리 하나 */
export interface Cloud { x: Float32Array; y: Float32Array }
const empty = (n: number): Cloud => ({ x: new Float32Array(n), y: new Float32Array(n) });
function anywhere(r: Rng): P2 { for (;;) { const x = r.next() * W, y = r.next() * H; if (!solid(x, y)) return [x, y]; } }
/** 어디 있는지 모르니 아무 데나 고르게 뿌린다 */
export function scatter(n: number, r: Rng): Cloud { const c = empty(n); for (let i = 0; i < n; i++) [c.x[i], c.y[i]] = anywhere(r); return c; }
/** 로봇이 걸었다고 어림한 만큼 점도 모두 옮긴다. 벽에 막힌 점은 제자리에 두고 hit 에 적는다 */
export function shift(c: Cloud, odo: P2): { cloud: Cloud; hit: Uint8Array } {
	const t = look(), n = c.x.length, cloud = empty(n), hit = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		const x = c.x[i] + odo[0], y = c.y[i] + odo[1];
		if (stuck(t, c.x[i], c.y[i], x, y)) { cloud.x[i] = c.x[i]; cloud.y[i] = c.y[i]; hit[i] = 1; } else { cloud.x[i] = x; cloud.y[i] = y; }
	}
	return { cloud, hit };
}
/** 그 자리에서 지도로 셈한 네 거리가 잰 거리 z 와 맞는 정도. 똑같으면 1 */
export function fits(x: number, y: number, z: readonly number[]): number {
	const t = look(), k = cellOf(x, y);
	let e = 0;
	for (let d = 0; d < 4; d++) e += (t[k + d] - z[d]) ** 2;
	return Math.exp((-0.5 * e) / SLACK ** 2);
}
/** 점마다 맞는 정도를 매긴다. 벽에 막힌 점은 0 */
export function weigh(c: Cloud, z: readonly number[], hit?: Uint8Array): Float64Array {
	const w = new Float64Array(c.x.length);
	for (let i = 0; i < w.length; i++) w[i] = hit?.[i] ? 0 : fits(c.x[i], c.y[i], z);
	return w;
}
/** 맞는 정도에 견주어 같은 수만큼 다시 뽑아 그 둘레에 조금씩 흩어 뿌린다. 잘 맞는 점은 여러 번, 안 맞는 점은 한 번도 안 뽑힌다.
    fresh 만큼은 아무 데나 새로 뿌린다. kin 은 한 번이라도 뽑힌 점의 수. 맞는 점이 하나도 없으면 고르게 뽑는다 */
export function renew(c: Cloud, w: Float64Array, r: Rng, fresh = 0): { cloud: Cloud; kin: number } {
	const n = c.x.length, m = n - Math.round(n * fresh), cloud = empty(n), t = look();
	let all = 0; for (let i = 0; i < n; i++) all += w[i];
	const part = (i: number) => (all > 0 ? w[i] / all : 1 / n);
	let u = r.next() / m, sum = part(0), j = 0, kin = 0, last = -1;
	for (let i = 0; i < m; i++) {
		while (u > sum && j < n - 1) sum += part(++j);
		if (j !== last) { kin++; last = j; }
		const x = c.x[j] + SHAKE * r.normal(), y = c.y[j] + SHAKE * r.normal(), wall = stuck(t, c.x[j], c.y[j], x, y);
		cloud.x[i] = wall ? c.x[j] : x; cloud.y[i] = wall ? c.y[j] : y; u += 1 / m;
	}
	for (let i = m; i < n; i++) [cloud.x[i], cloud.y[i]] = anywhere(r);
	return { cloud, kin };
}

/** 한 걸음의 속 */
export interface Shot { /** 옮긴 뒤, 재기 전 */ moved: Cloud; hit: Uint8Array; /** 점마다 맞는 정도 */ fit: Float64Array; /** 골라 다시 뿌린 뒤 */ next: Cloud; kin: number }
/** 같은 기록을 두고 점의 수나 새로 뿌리는 몫만 바꾸어 다시 셈할 수 있게, 걸음마다의 점을 모두 적어 둔다 */
export class Film {
	readonly first: Cloud;
	#r: Rng; #steps: readonly Step[]; #fresh: number; #shots: Shot[] = [];
	constructor(n: number, seed: number, steps: readonly Step[], fresh = 0) { this.#r = rng(seed); this.#steps = steps; this.#fresh = fresh; this.first = scatter(n, this.#r); }
	/** t 걸음째까지 셈해 돌려준다 */
	at(t: number): Shot {
		while (this.#shots.length <= t) {
			const k = this.#shots.length, s = this.#steps[k], a = k ? shift(this.#shots[k - 1].next, s.odo) : { cloud: this.first, hit: new Uint8Array(this.first.x.length) };
			const fit = weigh(a.cloud, s.z, a.hit), b = renew(a.cloud, fit, this.#r, this.#fresh);
			this.#shots.push({ moved: a.cloud, hit: a.hit, fit, next: b.cloud, kin: b.kin });
		}
		return this.#shots[t];
	}
}

/** (x, y) 둘레 d m 안에 있는 점의 몫 */
export function near(c: Cloud, x: number, y: number, d = 1): number { let k = 0; for (let i = 0; i < c.x.length; i++) if (Math.hypot(c.x[i] - x, c.y[i] - y) < d) k++; return k / c.x.length; }
/** 방마다 점의 몫 */
export function rooms(c: Cloud): number[] { const s = ROOMS.map(() => 0); for (let i = 0; i < c.x.length; i++) { const k = roomOf(c.x[i], c.y[i]); if (k >= 0) s[k] += 1 / c.x.length; } return s; }
/** 점이 가장 빽빽한 곳과, 그 둘레 1 m 안에 든 점의 몫 */
export function crowd(c: Cloud): { x: number; y: number; share: number } {
	let best = { x: c.x[0], y: c.y[0], share: 0 };
	for (let i = 0; i < c.x.length; i += Math.max(1, Math.floor(c.x.length / 40))) { const share = near(c, c.x[i], c.y[i]); if (share > best.share) best = { x: c.x[i], y: c.y[i], share }; }
	return best;
}
/** 벽 속이나 벽에 바짝 붙은 자리를 골랐으면 가장 가까운 빈 바닥으로 */
export function settle(x: number, y: number, room = 0.3): P2 {
	const t = look();
	if (!solid(x, y) && t[cellOf(x, y) + 4] > room) return [x, y];
	let best = Infinity, at: P2 = [START.x, START.y];
	for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
		const u = (i + 0.5) * CELL, v = (j + 0.5) * CELL, d = (u - x) ** 2 + (v - y) ** 2;
		if (d < best && !solid(u, v) && t[(j * NX + i) * 5 + 4] > room) { best = d; at = [u, v]; }
	}
	return at;
}
/** 점의 수마다 24걸음 뒤에 로봇을 찾은 비율. 로봇의 잡음과 점의 씨앗을 바꾸어 2천 번씩 미리 해 본 값(tests/particle.test.ts 가 다시 센다) */
export const COUNTS = [25, 50, 100, 200, 400, 800];
export const RATE = { plain: [0.375, 0.476, 0.645, 0.814, 0.951, 0.998], fresh: [0.576, 0.751, 0.875, 0.966, 0.999, 1] };
