/*
  네 칸 잇기 신경망을 혼자 두게 하며 학습시킨다. 브라우저에서 쓰는 것과 똑같은 규칙·탐색·신경망 코드로 둔다.
    node tools/train/boardgame.mts [--gens 30] [--games 80] [--sims 50] [--hid 48] [--seed 1] [--out 파일]
  --out 을 주면 세대마다의 가중치를 그 파일에 32비트로 이어 적는다 (0세대부터 차례로).
    node tools/train/boardgame.mts --pack 파일 [--hid 64]
  그 파일을 8비트와 16비트로 줄여 화면이 읽는 src/sims/alphazero/nets.json 으로 만든다. 실력은 줄인 가중치로 다시 잰다(boardgame_rates.mts).
  화면에 실은 것은 이렇게 만들었다 (코어 하나로 10분쯤):
    node tools/train/boardgame.mts --gens 20 --games 500 --sims 100 --hid 64 --steps 1500 --keep 5 --warm 10 --open 6 --out nets.bin
    node tools/train/boardgame.mts --pack nets.bin --hid 64
  한 세대: 지금 신경망으로 games 판을 혼자 두고, 최근 판들에서 (판, 탐색이 고친 확률, 결과)를 뽑아 배운다.
  사람의 기보도, 완전 탐색의 정답도 학습에 쓰지 않는다. 정답은 끝에 실력을 잴 때만 쓴다.
*/
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { rng, type Rng } from '../../src/kit/rng.ts';
import { CELLS, EMPTY, ended, H, moves, open, play, S, W, type Pos } from '../../src/worlds/boardgame/four.ts';
import { rightMoves, solve, verdicts } from '../../src/worlds/boardgame/solve.ts';
import { IN, inputs, look, shapeOf, type Net } from '../../src/worlds/boardgame/net.ts';
import { Guided } from '../../src/worlds/boardgame/puct.ts';

const arg = (k: string, d: number) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : Number(process.argv[i + 1]); };
export interface Setting { gens: number; games: number; sims: number; hid: number; seed: number; /** 배우는 걸음. 첫 세대의 lr 에서 마지막 세대의 last 까지 줄인다 */ lr: number; last: number; keep: number; steps: number; batch: number; warm: number; decay: number; /** 처음 0…open 수는 아무 데나 두고 시작한다 (0이면 늘 빈 판부터) */ open: number }
export const SETTING: Setting = { gens: arg('gens', 30), games: arg('games', 80), sims: arg('sims', 50), hid: arg('hid', 48), seed: arg('seed', 1), lr: arg('lr', 0.003), last: arg('last', 0.0006), keep: arg('keep', 8), steps: arg('steps', 80), batch: arg('batch', 64), warm: arg('warm', 10), decay: arg('decay', 1e-4), open: arg('open', 0) };

/** 배울 거리 하나. x 는 돌이 놓인 입력 번호들 */
export interface Lesson { x: Int8Array; legal: number; pi: Float32Array; z: number }

export function fresh(h: number, r: Rng): Net {
	const s = shapeOf(h), t = Float32Array.from({ length: s.size }, () => r.normal(0, 0.05)); // 치우침도 0이 아니게. 빈 판은 켜진 입력이 없어 0이면 모든 칸이 ReLU 의 꺾인 자리에 선다
	for (let i = s.w1; i < s.b1; i++) t[i] = r.normal(0, Math.sqrt(2 / 12)); // 켜지는 입력은 많아야 스무 개다
	for (let i = s.w2; i < s.b2; i++) t[i] = r.normal(0, Math.sqrt(2 / h));
	for (let i = s.wo; i < s.bo; i++) t[i] = r.normal(0, 0.25 / Math.sqrt(h)); // 처음에는 어느 열도 편들지 않게 작게
	return { s, theta: t };
}
const mirrorBits = (b: number) => { let o = 0; for (let c = 0; c < W; c++) o |= ((b >> (c * S)) & ((1 << S) - 1)) << ((W - 1 - c) * S); return o; };
const mirror = (p: Pos): Pos => ({ me: mirrorBits(p.me), op: mirrorBits(p.op), n: p.n });
function lesson(p: Pos, pi: ArrayLike<number>, z: number): Lesson {
	const x = new Int8Array(CELLS), m = inputs(p, x), all = p.me | p.op;
	let legal = 0; for (let c = 0; c < W; c++) if (open(all, c)) legal |= 1 << c;
	return { x: x.slice(0, m), legal, pi: Float32Array.from(pi), z };
}

/** 묶음 하나의 손실과 기울기 */
export function grad(net: Net, list: readonly Lesson[], g: Float64Array): { policy: number; value: number } {
	const { h, w1, b1, w2, b2, wo, bo } = net.s, t = net.theta, O = W + 1;
	const a1 = new Float64Array(h), a2 = new Float64Array(h), d1 = new Float64Array(h), d2 = new Float64Array(h), z = new Float64Array(O), e = new Float64Array(O);
	let lp = 0, lv = 0; const k = 1 / list.length;
	g.fill(0);
	for (const q of list) {
		for (let j = 0; j < h; j++) a1[j] = t[b1 + j];
		for (const i of q.x) { const o = w1 + i * h; for (let j = 0; j < h; j++) a1[j] += t[o + j]; }
		for (let j = 0; j < h; j++) a2[j] = t[b2 + j];
		for (let i = 0; i < h; i++) if (a1[i] > 0) { const o = w2 + i * h; for (let j = 0; j < h; j++) a2[j] += a1[i] * t[o + j]; }
		for (let c = 0; c < O; c++) { z[c] = t[bo + c]; for (let j = 0; j < h; j++) if (a2[j] > 0) z[c] += a2[j] * t[wo + j * O + c]; }
		let top = -Infinity, sum = 0;
		for (let c = 0; c < W; c++) if (q.legal & (1 << c) && z[c] > top) top = z[c];
		for (let c = 0; c < W; c++) { e[c] = q.legal & (1 << c) ? Math.exp(z[c] - top) : 0; sum += e[c]; }
		for (let c = 0; c < W; c++) { const p = e[c] / sum; if (q.pi[c] > 0) lp -= q.pi[c] * Math.log(p); e[c] = (q.legal & (1 << c) ? p - q.pi[c] : 0) * k; }
		const v = Math.tanh(z[W]); lv += (v - q.z) ** 2; e[W] = 2 * (v - q.z) * (1 - v * v) * k;
		d2.fill(0);
		for (let j = 0; j < h; j++) if (a2[j] > 0) { const o = wo + j * O; let s = 0; for (let c = 0; c < O; c++) { g[o + c] += e[c] * a2[j]; s += e[c] * t[o + c]; } d2[j] = s; }
		for (let c = 0; c < O; c++) g[bo + c] += e[c];
		d1.fill(0);
		for (let i = 0; i < h; i++) if (a1[i] > 0) { const o = w2 + i * h; let s = 0; for (let j = 0; j < h; j++) if (d2[j]) { g[o + j] += d2[j] * a1[i]; s += d2[j] * t[o + j]; } d1[i] = s; }
		for (let j = 0; j < h; j++) g[b2 + j] += d2[j];
		for (const i of q.x) { const o = w1 + i * h; for (let j = 0; j < h; j++) g[o + j] += d1[j]; }
		for (let j = 0; j < h; j++) g[b1 + j] += d1[j];
	}
	return { policy: lp * k, value: lv * k };
}

/** 한 판을 혼자 둔다 */
export function selfPlay(net: Net, r: Rng, o: Setting): Lesson[] {
	const seen: { p: Pos; pi: number[] }[] = []; let p: Pos = EMPTY;
	for (let k = o.open ? r.int(o.open + 1) : 0; k > 0; k--) { const q = play(p, r.pick(moves(p))); if (ended(q) !== null) break; p = q; }
	const noise = (q: number[]) => { const e = q.map((v) => (v > 0 ? -Math.log(1 - r.next()) : 0)), s = e.reduce((a, b) => a + b, 0); return q.map((v, c) => 0.75 * v + 0.25 * (e[c] / s)); };
	while (ended(p) === null) {
		const pi = new Guided(net, p, o.sims, noise).run(o.sims).share();
		seen.push({ p, pi });
		p = play(p, p.n < o.warm ? r.weighted(pi) : pi.indexOf(Math.max(...pi)));
	}
	let z = ended(p)!; // 판이 끝났을 때 이제 둘 쪽에서 본 결과
	const out: Lesson[] = [];
	for (let i = seen.length - 1; i >= 0; i--) { z = -z as -1 | 0 | 1; const { p: q, pi } = seen[i]; out.push(lesson(q, pi, z), lesson(mirror(q), pi.slice().reverse(), z)); }
	return out;
}

/** 실력을 잴 국면. 아무렇게나 두어 만든 판 가운데, 어디에 두느냐에 따라 결과가 달라지는 것만 고른다 */
export function exam(count: number, seed: number): { p: Pos; right: number[]; truth: number }[] {
	const r = rng(seed), out: { p: Pos; right: number[]; truth: number }[] = [], seen = new Set<number>();
	while (out.length < count) {
		const n = 2 + r.int(11); let p: Pos = EMPTY;
		while (p.n < n && ended(p) === null) p = play(p, r.pick(moves(p)));
		if (ended(p) !== null) continue;
		const key = p.me + (p.me | p.op), v = verdicts(p).filter((x) => x !== null);
		if (seen.has(key) || new Set(v.map((x) => x + 0)).size < 2) continue;
		seen.add(key); out.push({ p, right: rightMoves(p), truth: solve(p) + 0 });
	}
	return out;
}
export function measure(net: Net, list: ReturnType<typeof exam>, sims: number) {
	const out = [0, 0, 0, 0, 0]; let first = 0, search = 0, value = 0;
	for (const { p, right, truth } of list) {
		const v = look(net, p, out); let b = 0; for (let c = 1; c < W; c++) if (out[c] > out[b]) b = c;
		if (right.includes(b)) first++;
		value += Math.abs(v - truth);
		if (sims && right.includes(new Guided(net, p, sims).run(sims).pick())) search++;
	}
	return { first: first / list.length, search: search / list.length, off: value / list.length };
}

export function train(o: Setting, each: (gen: number, net: Net, info: { policy: number; value: number; lessons: number }) => void) {
	const r = rng(o.seed), net = fresh(o.hid, r), N = net.s.size, m = new Float64Array(N), s = new Float64Array(N), g = new Float64Array(N);
	const shelf: Lesson[][] = []; let t = 0;
	each(0, net, { policy: NaN, value: NaN, lessons: 0 });
	for (let gen = 1; gen <= o.gens; gen++) {
		const now: Lesson[] = []; net.memo = new Map();
		for (let i = 0; i < o.games; i++) now.push(...selfPlay(net, r, o));
		net.memo = undefined; shelf.push(now); if (shelf.length > o.keep) shelf.shift();
		const all = shelf.flat(), lr = o.lr * (o.last / o.lr) ** ((gen - 1) / Math.max(1, o.gens - 1)); let lp = 0, lv = 0;
		for (let k = 0; k < o.steps; k++) {
			const L = grad(net, Array.from({ length: o.batch }, () => all[r.int(all.length)]), g); lp += L.policy; lv += L.value; t++;
			const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
			for (let i = 0; i < N; i++) { const q = g[i] + o.decay * net.theta[i]; m[i] = 0.9 * m[i] + 0.1 * q; s[i] = 0.999 * s[i] + 0.001 * q * q; net.theta[i] -= (lr * (m[i] / c1)) / (Math.sqrt(s[i] / c2) + 1e-8); }
		}
		each(gen, net, { policy: lp / o.steps, value: lv / o.steps, lessons: now.length });
	}
	return net;
}

/** src/kit/nn.ts 의 unpack() 이 읽는 꼴로 줄인다. 큰 두 층은 8비트, 나머지는 16비트. 세대가 첫째 축이다 */
export function pack(all: Float32Array, h: number) {
	const s = shapeOf(h), G = all.length / s.size, cut = { w1: [s.w1, s.b1, 8], b1: [s.b1, s.w2, 16], w2: [s.w2, s.b2, 8], b2: [s.b2, s.wo, 16], wo: [s.wo, s.bo, 16], bo: [s.bo, s.size, 16] } as const;
	return Object.fromEntries(Object.entries(cut).map(([name, [a, b, bits]]) => {
		const v = Array.from({ length: G }, (_, g) => Array.from(all.subarray(g * s.size + a, g * s.size + b))).flat(), top = bits === 8 ? 127 : 32767, scale = v.reduce((m, x) => Math.max(m, Math.abs(x)), 0) / top;
		const q = v.map((x) => Math.round(x / scale)), raw = bits === 8 ? Int8Array.from(q) : Int16Array.from(q);
		return [name, { shape: [G, b - a], bits, scale, data: Buffer.from(raw.buffer).toString('base64') }];
	}));
}

if (process.argv.includes('--pack')) {
	const b = readFileSync(process.argv[process.argv.indexOf('--pack') + 1]), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), to = 'src/sims/alphazero/nets.json';
	writeFileSync(to, JSON.stringify(pack(all, SETTING.hid)));
	console.log(to, Math.round(readFileSync(to).length / 1024) + 'KB', all.length / shapeOf(SETTING.hid).size + '세대');
} else if (process.argv[1]?.endsWith('boardgame.mts')) {
	const o = SETTING, list = exam(400, 2024), t0 = performance.now(), oi = process.argv.indexOf('--out'), out = oi < 0 ? '' : process.argv[oi + 1];
	console.log(JSON.stringify(o), '가중치', shapeOf(o.hid).size);
	if (out) writeFileSync(out, '');
	train(o, (gen, net, info) => {
		if (out) appendFileSync(out, new Uint8Array(net.theta.buffer));
		if (gen > 5 && gen % 5 && gen !== o.gens) return;
		const q = measure(net, list, 50);
		console.log(String(gen).padStart(3), '첫 느낌', (100 * q.first).toFixed(1), '탐색 50번', (100 * q.search).toFixed(1), '판세 어긋남', q.off.toFixed(3), '손실', info.policy.toFixed(3), info.value.toFixed(3), ((performance.now() - t0) / 1000).toFixed(0) + '초');
	});
}
