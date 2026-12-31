/*
  점마다 종류를 붙이는 모델의 올라오는 길과, 그 답을 채점하는 계산.
    내려가는 길    worlds/scene/model.ts 의 backbone: 96×96점 → 48×48칸(16장) → 24×24칸(48장) → 12×12칸(64장)
    올라오는 길    climb(W, f, way): 두 배로 늘리고, 건너온 값을 옆에 붙이고, 합성곱 한 번. 이것을 두 번 되풀이한다
    건너가는 길    둘. top 은 48×48칸, mid 는 24×24칸의 값을 그대로 건넨다. way 는 이은 길: none, mid, top, both
  길을 끊은 모델은 끊은 채로 올라오는 길을 처음부터 다시 배운 것이다. both 와 none 의 가중치는 worlds/scene/weights/unet.json, 나머지 둘은 여기 paths.json (tools/train/scene_unet.py) 에 있다.
  raw 를 주면 다시 배우지 않고 다 배운 모델에서 길만 끊는다(건너오는 값이 모두 0).
*/
import { unpack, type Packed } from '../../kit/nn.ts';
import { FIRST, PAIR, pictureAt, type Picture } from '../../worlds/boxes/pictures.ts';
import { conv, grid, softmaxChannels, stack, up2, type Grid, type Layer } from '../../worlds/scene/fast.ts';
import { roiAlign, type Feat } from '../../worlds/scene/model.ts';
import { SEG, SIZE } from '../../worlds/scene/scene.ts';

export const WAYS = ['none', 'mid', 'top', 'both'] as const;
export type Way = (typeof WAYS)[number];
export const wayOf = (top: boolean, mid: boolean): Way => (top ? (mid ? 'both' : 'top') : mid ? 'mid' : 'none');
export const hasTop = (w: Way) => w === 'top' || w === 'both', hasMid = (w: Way) => w === 'mid' || w === 'both';
export type Weights = Record<string, Layer>;

/* ---------- 올라오는 길 ---------- */
/** 층의 이름: 장수 줄이기(없으면 빈칸), 24×24칸의 합성곱, 48×48칸의 합성곱, 종류 8개의 점수 */
const NAMES: Record<Way, readonly [string, string, string, string]> = { both: ['u0', 'u1', 'u2', 'u3'], none: ['', 'n1', 'n2', 'n3'], top: ['', 'top1', 'top2', 'top3'], mid: ['mid0', 'mid1', 'mid2', 'mid3'] };
/** paths.json 을 층으로 바꾼다. 가중치는 나가는 채널마다 크기를 떼어 담아 두었다 */
export function readPaths(p: Packed): Weights {
	const t = unpack(p), out: Weights = {};
	for (const n of new Set(Object.keys(t).map((k) => k.slice(0, -2)))) {
		const w = t[`${n}.w`].data, s = t[`${n}.s`].data, b = t[`${n}.b`].data, m = w.length / b.length;
		for (let i = 0; i < w.length; i++) w[i] *= s[Math.floor(i / m)];
		out[n] = { w, b, k: t[`${n}.w`].shape[2] as 1 | 3, stride: 1, dil: 1, relu: !n.endsWith('3') };
	}
	return out;
}
export interface Climb {
	/** 12×12칸의 값을 24×24칸으로 늘린 것. 아래쪽 길을 이은 모델은 64장을 32장으로 줄인 뒤 늘린다 */ low: Grid;
	/** 24×24칸 24장 */ a: Grid;
	/** a 를 48×48칸으로 늘린 것. 위쪽 길의 값 16장이 이 옆에 붙는다 */ high: Grid;
	/** 48×48칸 16장 */ b: Grid;
	/** 종류마다의 확률 8×48×48 (SEG 의 차례) */ prob: Grid;
}
export function climb(W: Weights, f: Feat, way: Way, raw = false): Climb {
	const [n0, n1, n2, n3] = NAMES[raw ? 'both' : way], pass = (g: Grid, on: boolean) => (on ? [g] : raw ? [grid(new Float32Array(g.data.length), g.c, g.h)] : []);
	const low = up2(n0 ? conv(f.f12, W[n0]) : f.f12), a = conv(stack(low, ...pass(f.f24, hasMid(way))), W[n1]), high = up2(a), b = conv(stack(high, ...pass(f.f48, hasTop(way))), W[n2]);
	return { low, a, high, b, prob: softmaxChannels(conv(b, W[n3])) };
}

/* ---------- 점마다의 답 ---------- */
export const POINTS = SIZE * SIZE;
export interface Answer { /** 점마다 종류 8개의 확률. 48×48칸의 확률을 이웃한 칸끼리 섞어 96×96점으로 늘렸다 */ prob: Float32Array; /** 점마다 가장 그럴듯한 종류의 번호 (SEG 의 차례) */ label: Uint8Array }
export function answerOf(prob: Grid): Answer {
	const big = roiAlign([prob], [0, 0, SIZE, SIZE], SIZE).data, label = new Uint8Array(POINTS), top = new Float32Array(POINTS);
	for (let k = 0; k < SEG.length; k++) for (let i = 0; i < POINTS; i++) if (big[k * POINTS + i] > top[i]) { top[i] = big[k * POINTS + i]; label[i] = k; }
	return { prob: big, label };
}
/** 점 하나의 종류마다의 확률 */
export const chancesAt = (a: Answer, i: number): number[] => SEG.map((_, k) => a.prob[k * POINTS + i]);
/** 가로줄 y 를 따라 종류 k 일 확률(%). x 는 점의 한가운데 */
export const along = (a: Answer, k: number, y: number): [number, number][] => Array.from({ length: SIZE }, (_, x) => [x + 0.5, 100 * a.prob[k * POINTS + y * SIZE + x]]);

/* ---------- 채점 ---------- */
/** 점마다, 종류가 다른 가장 가까운 점까지의 거리(대각선도 1로 센다). 1 이면 테두리에 닿은 점이다. 그림에 한 종류뿐이면 255 */
export function edgeOf(t: Uint8Array, n = SIZE): Uint8Array {
	const d = new Uint8Array(t.length).fill(255), q: number[] = [], around = (i: number, f: (j: number) => void) => { const x = i % n, y = (i - x) / n; for (let v = Math.max(0, y - 1); v <= Math.min(n - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(n - 1, x + 1); u++) if (u !== x || v !== y) f(v * n + u); };
	for (let i = 0; i < t.length; i++) around(i, (j) => { if (t[j] !== t[i] && d[i] !== 1) { d[i] = 1; q.push(i); } });
	/* 가장 가까운 다른 종류로 가는 길은 끝까지 같은 종류 위를 지난다. 그래서 테두리에서부터 한 겹씩 번져 가면 된다 */
	for (let at = 0; at < q.length; at++) around(q[at], (j) => { if (d[j] === 255 && t[j] === t[q[at]]) { d[j] = d[q[at]] + 1; q.push(j); } });
	return d;
}
/** 테두리 둘레로 치는 거리(화소)와, 물체의 속으로 치는 거리 */
export const NEAR = 2, DEEP = 5;
export interface Grade {
	/** 틀린 점의 수 */ wrong: number;
	/** 그 가운데 테두리에서 NEAR 안에 있는 점 */ near: number;
	/** 테두리에서 DEEP 보다 멀리 있는 점의 수와 그 가운데 틀린 점 */ deep: number; deepWrong: number;
	/** 종류마다 맞게 칠한 점, 칠한 점과 정답을 합친 점 */ hit: number[]; all: number[];
}
export function gradeOf(label: Uint8Array, truth: Uint8Array, edge: Uint8Array): Grade {
	const g: Grade = { wrong: 0, near: 0, deep: 0, deepWrong: 0, hit: SEG.map(() => 0), all: SEG.map(() => 0) };
	for (let i = 0; i < label.length; i++) {
		const ok = label[i] === truth[i], far = edge[i] > DEEP;
		g.all[truth[i]]++; if (far) g.deep++;
		if (ok) { g.hit[truth[i]]++; continue; }
		g.all[label[i]]++; g.wrong++;
		if (edge[i] <= NEAR) g.near++;
		if (far) g.deepWrong++;
	}
	return g;
}

/** 물체 하나가 이만큼(점의 수)은 보여야 알아보았는지 센다 */
export const LEAST = 20;
/** 보이는 물체마다, 절반 넘는 점을 제 종류로 칠했는가. inst 는 점마다 물체의 번호 + 1 (scene.inst) */
export function knownOf(label: Uint8Array, truth: Uint8Array, inst: ArrayLike<number>, things: number): boolean[] {
	const size = Array(things + 1).fill(0), hit = Array(things + 1).fill(0);
	for (let i = 0; i < label.length; i++) { size[inst[i]]++; hit[inst[i]] += Number(label[i] === truth[i]); }
	return size.map((v, k) => ({ v, k })).filter(({ v, k }) => k && v >= LEAST).map(({ v, k }) => hit[k] > v / 2);
}

/* ---------- 주황 점 ---------- */
export type Spot = readonly [x: number, y: number];
export const at = (s: Spot) => s[1] * SIZE + s[0];
/** 한 변을 n칸으로 나눈 그림에서 점이 든 칸의 왼쪽 위와 크기(화소) */
export const cellOf = (s: Spot, n: number) => { const size = SIZE / n; return { x: Math.floor(s[0] / size) * size, y: Math.floor(s[1] / size) * size, size }; };
/** 그 칸 안에 섞여 있는 종류와 점의 수. 많은 것부터 */
export function mixOf(truth: Uint8Array, s: Spot, n: number): { k: number; n: number }[] {
	const c = cellOf(s, n), count = SEG.map(() => 0);
	for (let y = c.y; y < c.y + c.size; y++) for (let x = c.x; x < c.x + c.size; x++) count[truth[y * SIZE + x]]++;
	return count.map((v, k) => ({ k, n: v })).filter((v) => v.n).sort((a, b) => b.n - a.n);
}
/** 처음 주황 점을 둘 곳: 길을 모두 끊으면 틀리고 모두 이으면 맞는 점들이 가장 두껍게 모인 자리의 한가운데. 그림의 가장자리 6화소는 뺀다 */
export function spotOf(cut: Answer, whole: Answer, truth: Uint8Array): Spot {
	const fixed = truth.map((t, i) => Number(cut.label[i] !== t && whole.label[i] === t)), d = edgeOf(fixed);
	let best = 0, top = -1;
	const inside = (v: number) => v > 5 && v < SIZE - 6;
	for (let i = 0; i < POINTS; i++) if (fixed[i] && inside(i % SIZE) && inside(Math.floor(i / SIZE))) { const v = d[i] + cut.prob[cut.label[i] * POINTS + i] + whole.prob[truth[i] * POINTS + i]; if (v > top) { top = v; best = i; } }
	return top < 0 ? [SIZE >> 1, SIZE >> 1] : [best % SIZE, Math.floor(best / SIZE)];
}
/** 종류 k 로 칠한 곳에서 다른 종류와 가장 멀리 떨어진 점 (이름을 적을 자리). 그 종류가 거의 없으면 null */
export function roomOf(label: Uint8Array, k: number): Spot | null {
	/* 그림의 가장자리에도 붙지 않게, 한 겹 두른 그림에서 잰다 */
	const n = SIZE + 2, wide = new Uint8Array(n * n).fill(255);
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) wide[(y + 1) * n + x + 1] = label[y * SIZE + x];
	const d = edgeOf(wide, n);
	let best = -1;
	for (let i = 0; i < wide.length; i++) if (wide[i] === k && (best < 0 || d[i] > d[best])) best = i;
	return best < 0 || d[best] < 4 ? null : [(best % n) - 1, Math.floor(best / n) - 1];
}
/** 점에서 가장 가까운 물체의 종류. 하늘과 땅은 빼고 찾는다 */
export function nearestOf(truth: Uint8Array, s: Spot): number {
	let best = 2, least = Infinity;
	for (let i = 0; i < POINTS; i++) if (truth[i] > 1) { const x = i % SIZE, d = (x - s[0]) ** 2 + ((i - x) / SIZE - s[1]) ** 2; if (d < least) { least = d; best = truth[i]; } }
	return best;
}

/* ---------- 층마다의 작은 그림 ---------- */
/** 여러 장 가운데, 종류 k 의 정답과 가장 닮은(상관이 가장 높은) 한 장을 0…1 로 맞춘다. 0.98 번째 값부터는 모두 1 */
export function mapOf(g: Grid, truth: Uint8Array, k = 1): Float32Array {
	const n = g.h, size = SIZE / n, m = n * n, share = new Float32Array(m);
	for (let i = 0; i < POINTS; i++) if (truth[i] === k) share[Math.floor(Math.floor(i / SIZE) / size) * n + Math.floor((i % SIZE) / size)] += 1 / (size * size);
	const like = (c: number) => { let a = 0, b = 0; for (let i = 0; i < m; i++) { a += g.data[c * m + i]; b += share[i]; } a /= m; b /= m; let p = 0, q = 0, r = 0; for (let i = 0; i < m; i++) { const u = g.data[c * m + i] - a, v = share[i] - b; p += u * v; q += u * u; r += v * v; } return q > 0 && r > 0 ? p / Math.sqrt(q * r) : -1; };
	let best = 0, most = -2;
	for (let c = 0; c < g.c; c++) { const v = like(c); if (v > most) { most = v; best = c; } }
	const one = g.data.slice(best * m, (best + 1) * m), high = Math.max(1e-6, Float32Array.from(one).sort()[Math.floor(m * 0.98)]);
	return one.map((v) => Math.max(0, Math.min(1, v / high)));
}
/** 0…1 지도를 진하기 여러 단계로 나누어, 단계마다 칸들을 한 붓으로 그린다 (0…96 좌표). 옅은 것부터 */
export function shadesOf(v: ArrayLike<number>, n: number, steps = 10): string[] {
	const out: string[] = Array(steps).fill(''), size = SIZE / n, level = (i: number) => Math.round(v[i] * steps);
	for (let y = 0; y < n; y++) for (let x = 0; x < n; ) { const q = level(y * n + x); let w = 1; while (x + w < n && level(y * n + x + w) === q) w++; if (q) out[q - 1] += `M${x * size} ${y * size}h${w * size}v${size}h${-w * size}z`; x += w; }
	return out;
}
/** 틀린 점들을 한 붓으로 */
export function badOf(label: Uint8Array, truth: Uint8Array): string {
	let d = '';
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; ) { let w = 0; while (x + w < SIZE && label[y * SIZE + x + w] !== truth[y * SIZE + x + w]) w++; if (w) d += `M${x} ${y}h${w}v1h${-w}z`; x += w + 1; }
	return d;
}
/** 한 칸에 든 값들. 장마다 그 장에서 가장 큰 값을 1 로 */
export const cellValues = (g: Grid, s: Spot): number[] => { const m = g.w * g.h, i = Math.floor((s[1] * g.h) / SIZE) * g.w + Math.floor((s[0] * g.w) / SIZE); return Array.from({ length: g.c }, (_, c) => { let top = 1e-6; for (let j = 0; j < m; j++) top = Math.max(top, g.data[c * m + j]); return Math.max(0, g.data[c * m + i] / top); }); };

/* ---------- 보일 그림 ---------- */
/** 팔다리를 벌린 사람, 강아지, 공, 가방, 나무 · 물체 여섯 · 골대 앞의 사람 · 붙어 선 두 사람 · 가방 멘 사람 앞의 공 */
export const TOGETHER: Picture = { seed: 246, opt: { crowd: true, people: 2, goals: 0, dogs: 1, balls: 1, bags: 0 } };
const SHOWS: readonly Picture[] = [{ seed: 3170 }, FIRST, { seed: 3188 }, TOGETHER, PAIR, { seed: 3358 }, { seed: 3040 }, { seed: 3002 }, { seed: 3153 }, { seed: 3169 }];
/** ‘다른 그림’ 단추. 골라 둔 그림을 다 쓰면 시드로 새로 만든다 */
export const showAt = (n: number): Picture => SHOWS[n] ?? pictureAt(n);
