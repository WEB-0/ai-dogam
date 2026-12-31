/*
  운동장 그림을 보는 작은 모델. 등뼈 하나(96×96×3 → 12×12×64)에 머리 여러 개가 붙어 있다.
  우리가 만든 그림 6천 장으로 tools/train/scene_train.py 가 미리 배운 가중치를 읽어, 브라우저에서 바로 계산한다.

    const m = await loadScene(['yolo']);          // 쓸 머리만 고르면 그만큼만 내려받는다
    const f = m.backbone(makeScene(7).img);       // 그림 한 장에 한 번
    const found = detect(m.yolo(f));              // 물체 목록
*/
import { unpack, type Packed } from '../../kit/nn.ts';
import { conv, grid, softmaxChannels, stack, up2, type Grid, type Layer } from './fast.ts';
import { bilinear, clip, nms, paste, type Det } from './geom.ts';
import { JOINTS, type Joint } from './people.ts';
import { CLASSES, SEG, type Box } from './scene.ts';

/** 칸의 수와 칸 하나의 크기 */
export const GRID = 12, CELL = 8;
/** 칸마다 미리 깔아 두는 상자 3개의 [너비, 높이]: 작은 것, 세로로 긴 것, 가로로 긴 것 */
export const ANCHORS: readonly (readonly [number, number])[] = [[8.5, 9], [21, 41], [30, 22]];

/** 등뼈가 뽑은 특징. 뒤로 갈수록 칸은 줄고 채널은 는다 */
export interface Feat {
	/** 16×48×48 */ f48: Grid;
	/** 48×24×24 */ f24: Grid;
	/** 64×12×12 */ f12: Grid;
	/** 층마다의 결과 6장 (들여다보기용) */
	layers: Grid[];
}
/** YOLO 의 칸 하나가 낸 예측 */
export interface Cell {
	row: number; col: number;
	/** 여기 물체가 있다는 믿음 0…1 */
	obj: number;
	box: Box;
	/** 종류마다의 확률. 합이 1. CLASSES 의 차례 */
	probs: number[];
	/** 가장 그럴듯한 종류 */
	cls: number;
	/** obj × probs[cls] */
	score: number;
}
/** RPN 의 앵커 하나 */
export interface Proposal {
	row: number; col: number;
	/** 몇 번째 앵커인가 0…2 */
	kind: number;
	/** 미리 깔아 둔 상자 */
	anchor: Box;
	/** 옮기고 늘린 상자 */
	box: Box;
	/** 옮긴 양 (dx, dy, dw, dh) */
	shift: readonly [number, number, number, number];
	/** 물체가 있다는 믿음 0…1 */
	score: number;
}
export interface RoiOut {
	/** 확률 7개. 0번은 배경, 1… 은 CLASSES 의 차례 */
	probs: number[];
	/** 배경을 뺀 종류 가운데 가장 그럴듯한 것과 그 확률 */
	cls: number; score: number;
	/** 다시 다듬은 상자 */
	box: Box;
	/** 상자 안을 5×5 칸으로 읽어 온 특징 24장 */
	crop: Grid;
}
export interface UnetOut {
	/** 종류별 확률 8×48×48 (SEG 의 차례). 화소마다 합이 1 */
	prob: Grid;
	/** 내려가는 길 3장과 올라오는 길 2장: 48, 24, 12, 24, 48 */
	down: Grid[]; up: Grid[];
	/** 화소마다 가장 그럴듯한 종류의 번호. size 는 48 또는 96 */
	label(size?: number): Uint8Array;
}
export interface MaskOut {
	/** 상자 안 28×28 확률 */
	prob: Float32Array; size: 28; box: Box;
	/** 그림 자리에 되돌려 놓은 확률 size×size */
	paste(size?: number): Float32Array;
}
export interface PoseJoint { name: Joint; x: number; y: number; /** 확신 0…1 */ score: number }
export interface PoseOut {
	/** 관절마다의 열지도 14×32×32. 한 장의 합이 1 */
	heat: Grid;
	/** 열지도가 덮는 정사각형 */
	square: Box;
	joints: PoseJoint[];
}
export type Spot = { x: number; y: number };
/** 물음: 점 하나, 상자 하나, 또는 넣을 점들과 뺄 점들 */
export type Prompt = Spot | { box: Box } | { add: readonly Spot[]; cut?: readonly Spot[] };
export interface PromptOut {
	/** 후보 3개: 조각(머리·윗옷 …), 물체, 묶음(사람과 가방). prob 는 48×48 확률 */
	masks: { name: '조각' | '물체' | '묶음'; prob: Float32Array; /** 실제와 겹칠 비율을 모델이 어림한 값 0…1 */ score: number }[];
	/** 점수가 가장 높은 후보의 번호 */
	best: number;
	/** 물은 자리의 특징과 닮은 정도 48×48, -1…1 */
	alike: Float32Array;
}
export interface PresentOut {
	/** 그림에 이 종류가 있을 확률 6개 (CLASSES 의 차례) */
	probs: number[]; logits: number[];
	/** 마지막 특징 32×12×12 */
	maps: Grid;
	/** 종류 k 의 점수를 칸마다 나눈 지도 12×12. 평균에 편향을 더하면 logits[k] (CAM) */
	cam(k: number): Float32Array;
}
export interface SceneModel {
	/** img: makeScene(…).img (0…1, 96×96×3) */
	backbone(img: Float32Array): Feat;
	/** 칸 144개의 예측 전부 (걸러 내기 전) */
	yolo(f: Feat): Cell[];
	/** 앵커 432개의 예측 전부 (걸러 내기 전) */
	rpn(f: Feat): Proposal[];
	/** 후보 상자 하나를 다시 본다 */
	roi(f: Feat, box: Box): RoiOut;
	/** 그림을 그대로 넣거나, 이미 뽑은 특징을 넣는다. skip: false 는 건너뛰기 연결 없이 따로 배운 판 */
	unet(x: Float32Array | Feat, o?: { skip?: boolean }): UnetOut;
	/** 상자 안 마스크. cls 는 CLASSES 의 번호. snap 이면 상자를 특징 칸에 맞춰 반올림한다 (RoIPool 방식) */
	maskHead(f: Feat, box: Box, cls: number, o?: { snap?: boolean }): MaskOut;
	/** 사람 상자 안의 관절 */
	pose(f: Feat, box: Box): PoseOut;
	/** 점이나 상자를 주면 그 자리의 마스크 후보 3개를 낸다 */
	promptMask(f: Feat, p: Prompt): PromptOut;
	/** 그림에 무엇이 있는가 (설명 가능한 AI 용) */
	present(f: Feat): PresentOut;
	/** 합성곱의 가중치. 이름은 tools/train/scene_net.py 의 SPEC 과 같다 */
	weights: Record<string, Layer>;
	/** 읽어 들인 가중치의 수 */
	size: number;
}

/* ---------- 가중치 읽기 ---------- */
export type Head = 'yolo' | 'rcnn' | 'unet' | 'mask' | 'pose' | 'prompt' | 'present';
export const HEADS: readonly Head[] = ['yolo', 'rcnn', 'unet', 'mask', 'pose', 'prompt', 'present'];
const FILE: Record<Head | 'backbone', () => Promise<{ default: unknown }>> = {
	backbone: () => import('./weights/backbone.json'), yolo: () => import('./weights/yolo.json'), rcnn: () => import('./weights/rcnn.json'), unet: () => import('./weights/unet.json'),
	mask: () => import('./weights/mask.json'), pose: () => import('./weights/pose.json'), prompt: () => import('./weights/prompt.json'), present: () => import('./weights/present.json')
};
/** 보폭 2, 벌림 2, ReLU 가 없는 층. 나머지는 보폭 1 · ReLU */
const HALF = new Set(['c1', 'c2', 'c4', 'y0', 'r0']), WIDE = new Set(['c6', 'm2', 'm4', 'p2', 'q5']), BARE = new Set(['y2', 'r2', 'b2', 'g2', 'u3', 'n3', 'm6', 'p4', 'q2', 'q6', 's2']);
export function layersOf(p: Packed): Record<string, Layer> {
	const t = unpack(p), out: Record<string, Layer> = {};
	for (const n of new Set(Object.keys(t).map((k) => k.slice(0, -2)))) {
		/* .w 는 나가는 채널마다 가장 큰 값이 1 이 되게 줄여 둔 것이라 .s 를 곱해 되돌린다 */
		const w = t[n + '.w'].data, s = t[n + '.s'].data, b = t[n + '.b'].data, m = w.length / b.length;
		for (let i = 0; i < w.length; i++) w[i] *= s[Math.floor(i / m)];
		out[n] = { w, b, k: t[n + '.w'].shape[2] as 1 | 3, stride: HALF.has(n) ? 2 : 1, dil: WIDE.has(n) ? 2 : 1, relu: !BARE.has(n) };
	}
	return out;
}
/** 모델을 부른다. heads 를 주면 그 머리의 가중치만 내려받는다 */
export async function loadScene(heads: readonly Head[] = HEADS): Promise<SceneModel> {
	const files = await Promise.all((['backbone', ...heads] as const).map((k) => FILE[k]()));
	return makeModel(Object.assign({}, ...files.map((f) => layersOf(f.default as Packed))));
}

/* ---------- 계산 ---------- */
const sig = (z: number) => 1 / (1 + Math.exp(-z)), lim = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const soft = (z: number[]): number[] => { const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };
/** 상자를 (dx, dy, dw, dh) 만큼 옮기고 늘린다 */
export function shiftBox(b: Box, d: readonly number[]): Box {
	const w = b[2] - b[0], h = b[3] - b[1], x = (b[0] + b[2]) / 2 + d[0] * w, y = (b[1] + b[3]) / 2 + d[1] * h, W = w * Math.exp(lim(d[2], -3, 3)), H = h * Math.exp(lim(d[3], -3, 3));
	return [x - W / 2, y - H / 2, x + W / 2, y + H / 2];
}
/** RoIAlign: 상자 안을 n×n 칸으로 나누어 칸 한가운데의 특징을 읽어 온다 */
export function roiAlign(fs: readonly Grid[], box: Box, n: number): Grid {
	const c = fs.reduce((s, f) => s + f.c, 0), o = new Float32Array(c * n * n);
	let at = 0;
	for (const f of fs) {
		const { data: m, w } = f, X = steps(n, w, box[0], box[2]), Y = steps(n, f.h, box[1], box[3]);
		for (let k = 0; k < f.c; k++) for (let y = 0; y < n; y++) {
			const p = (k * f.h + Y.lo[y]) * w, q = (k * f.h + Y.hi[y]) * w, b = Y.t[y];
			for (let x = 0; x < n; x++) { const l = X.lo[x], h = X.hi[x], a = X.t[x]; o[at++] = (m[p + l] * (1 - a) + m[p + h] * a) * (1 - b) + (m[q + l] * (1 - a) + m[q + h] * a) * b; }
		}
	}
	return grid(o, c, n, n);
}
/** from…to 를 n 칸으로 나눈 한가운데들이, 한 변 w 칸짜리 지도의 어느 두 칸 사이에 얼마나 치우쳐 있는가 */
function steps(n: number, w: number, from: number, to: number): { lo: Int32Array; hi: Int32Array; t: Float64Array } {
	const lo = new Int32Array(n), hi = new Int32Array(n), t = new Float64Array(n);
	for (let i = 0; i < n; i++) { const u = lim(((from + ((to - from) * (i + 0.5)) / n) * w) / 96 - 0.5, 0, w - 1); lo[i] = Math.floor(u); hi[i] = Math.min(w - 1, lo[i] + 1); t[i] = u - lo[i]; }
	return { lo, hi, t };
}
/** 상자를 특징 지도의 칸(12×12 지도에서는 8)에 맞춰 반올림한다. 한 변은 적어도 한 칸 */
export function snapBox(b: Box): Box { const r = (v: number) => Math.round(v / CELL) * CELL, x = r(b[0]), y = r(b[1]); return [x, y, Math.max(x + CELL, r(b[2])), Math.max(y + CELL, r(b[3]))]; }
/** 상자를 품는 정사각형 */
export function squareOf(b: Box, k = 1.15): Box { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, s = (Math.max(b[2] - b[0], b[3] - b[1]) * k) / 2; return [x - s, y - s, x + s, y + s]; }

export function makeModel(W: Record<string, Layer>): SceneModel {
	const L = (name: string, x: Grid): Grid => { const l = W[name]; if (!l) throw new Error(`가중치 ${name} 이 없습니다. loadScene 에 머리 이름을 더해 주세요`); return conv(x, l); };
	const isFeat = (x: Float32Array | Feat): x is Feat => !(x instanceof Float32Array);

	const backbone = (img: Float32Array): Feat => {
		const x = new Float32Array(3 * 96 * 96), n = 96 * 96;
		for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (img[i * 3 + c] - 0.75) * 5;
		const a = L('c1', grid(x, 3, 96)), b = L('c2', a), c = L('c3', b), d = L('c4', c), e = L('c5', d), g = L('c6', e);
		return { f48: a, f24: c, f12: g, layers: [a, b, c, d, e, g] };
	};

	const yolo = (f: Feat): Cell[] => {
		const { data: o } = L('y2', L('y1', stack(f.f12, L('y0', f.f24)))), n = GRID * GRID, out: Cell[] = [];
		for (let i = 0; i < n; i++) {
			const v = (k: number) => o[k * n + i], row = Math.floor(i / GRID), col = i % GRID, x = (col + 0.5 + sig(v(1)) * 4 - 2) * CELL, y = (row + 0.5 + sig(v(2)) * 4 - 2) * CELL, w = 16 * Math.exp(lim(v(3), -4, 3)), h = 16 * Math.exp(lim(v(4), -4, 3));
			const obj = sig(v(0)), probs = soft(CLASSES.map((_, k) => v(5 + k))), cls = probs.indexOf(Math.max(...probs));
			out.push({ row, col, obj, box: clip([x - w / 2, y - h / 2, x + w / 2, y + h / 2]), probs, cls, score: obj * probs[cls] });
		}
		return out;
	};

	const rpn = (f: Feat): Proposal[] => {
		const { data: o } = L('r2', L('r1', stack(f.f12, L('r0', f.f24)))), n = GRID * GRID, out: Proposal[] = [];
		for (let i = 0; i < n; i++) for (let kind = 0; kind < 3; kind++) {
			const v = (k: number) => o[(kind * 5 + k) * n + i], row = Math.floor(i / GRID), col = i % GRID, x = (col + 0.5) * CELL, y = (row + 0.5) * CELL, [w, h] = ANCHORS[kind], anchor: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2], shift = [v(1), v(2), v(3), v(4)] as const;
			out.push({ row, col, kind, anchor, box: clip(shiftBox(anchor, shift)), shift, score: sig(v(0)) });
		}
		return out;
	};
	const roi = (f: Feat, box: Box): RoiOut => {
		const crop = L('b0', roiAlign([f.f24, f.f12], box, 5)), o = L('b2', L('b1', grid(crop.data, crop.data.length, 1, 1))).data, probs = soft(Array.from(o.subarray(0, 7)));
		let cls = 0;
		for (let k = 1; k < 6; k++) if (probs[k + 1] > probs[cls + 1]) cls = k;
		return { probs, cls, score: probs[cls + 1], box: clip(shiftBox(box, [o[7] / 10, o[8] / 10, o[9] / 5, o[10] / 5])), crop };
	};

	const present = (f: Feat): PresentOut => {
		const maps = L('g1', f.f12), n = GRID * GRID, m = new Float32Array(maps.c);
		for (let c = 0; c < maps.c; c++) { let s = 0; for (let i = 0; i < n; i++) s += maps.data[c * n + i]; m[c] = s / n; }
		const logits = Array.from(L('g2', grid(m, maps.c, 1, 1)).data), w = W.g2.w;
		return { logits, probs: logits.map(sig), maps, cam: (k) => Float32Array.from({ length: n }, (_, i) => { let s = 0; for (let c = 0; c < maps.c; c++) s += w[k * maps.c + c] * maps.data[c * n + i]; return s; }) };
	};

	const unet = (x: Float32Array | Feat, { skip = true } = {}): UnetOut => {
		const f = isFeat(x) ? x : backbone(x);
		const a = skip ? L('u1', stack(up2(L('u0', f.f12)), f.f24)) : L('n1', up2(f.f12)), b = skip ? L('u2', stack(up2(a), f.f48)) : L('n2', up2(a)), prob = softmaxChannels(L(skip ? 'u3' : 'n3', b));
		return {
			prob, down: [f.f48, f.f24, f.f12], up: [a, b],
			label(size = 48) {
				const o = new Uint8Array(size * size), n = size * size, big = size === 48 ? prob.data : roiAlign([prob], [0, 0, 96, 96], size).data, top = new Float32Array(n);
				for (let k = 0; k < SEG.length; k++) for (let i = 0; i < n; i++) if (big[k * n + i] > top[i]) { top[i] = big[k * n + i]; o[i] = k; }
				return o;
			}
		};
	};

	const maskHead = (f: Feat, box: Box, cls: number, { snap = false } = {}): MaskOut => {
		/* snap: 반올림한 자리를 읽고, 결과는 원래 상자에 놓는다 */
		let x = roiAlign([f.f48, f.f24, f.f12], snap ? snapBox(box) : box, 14);
		for (const k of ['m0', 'm1', 'm2', 'm3', 'm4']) x = L(k, x);
		const prob = L('m6', L('m5', up2(x))).data.slice(cls * 784, (cls + 1) * 784).map(sig);
		return { prob, size: 28, box, paste: (size = 96) => paste(prob, 28, box, size) };
	};

	const pose = (f: Feat, box: Box): PoseOut => {
		const square = squareOf(box), o = L('p4', L('p3', up2(L('p2', L('p1', L('p0', roiAlign([f.f48, f.f24, f.f12], square, 16))))))), n = 32 * 32, side = square[2] - square[0];
		const joints = JOINTS.map((name, j): PoseJoint => {
			const p = o.data.subarray(j * n, (j + 1) * n);
			let k = 0, s = 0;
			for (let i = 1; i < n; i++) if (p[i] > p[k]) k = i;
			const top = p[k];
			for (let i = 0; i < n; i++) s += p[i] = Math.exp(p[i] - top);
			for (let i = 0; i < n; i++) p[i] /= s;
			/* 가장 뜨거운 칸 둘레 5×5 의 무게중심 */
			const ky = k >> 5, kx = k & 31;
			let w = 0, x = 0, y = 0;
			for (let a = Math.max(0, ky - 2); a <= Math.min(31, ky + 2); a++) for (let b = Math.max(0, kx - 2); b <= Math.min(31, kx + 2); b++) { const v = p[a * 32 + b]; w += v; x += v * (b + 0.5); y += v * (a + 0.5); }
			return { name, x: square[0] + (x / w / 32) * side, y: square[1] + (y / w / 32) * side, score: w };
		});
		return { heat: o, square, joints };
	};

	/* 그림의 특징(48×48×24)은 그림 한 장에 한 번만 셈해 둔다 */
	const seen = new WeakMap<Feat, Grid>();
	const embed = (f: Feat): Grid => { let e = seen.get(f); if (!e) seen.set(f, (e = L('q2', stack(up2(L('q1', stack(up2(L('q0', f.f12)), f.f24))), f.f48)))); return e; };
	const promptMask = (f: Feat, q: Prompt): PromptOut => {
		const E = embed(f), n = 48 * 48, C = E.c, x = new Float32Array(45 * n), add: readonly Spot[] = 'x' in q ? [q] : 'add' in q ? q.add : [], cut: readonly Spot[] = 'cut' in q ? (q.cut ?? []) : [], box = 'box' in q ? q.box : null;
		const read = (s: Spot) => Float32Array.from({ length: C }, (_, k) => bilinear(E.data, 48, 48, s.x / 2 - 0.5, s.y / 2 - 0.5, k * n));
		const avg = (ss: readonly Spot[]) => { const m = new Float32Array(C); for (const s of ss) { const v = read(s); for (let k = 0; k < C; k++) m[k] += v[k] / ss.length; } return m; };
		const here = box ? avg([0.3, 0.5, 0.7].flatMap((b) => [0.3, 0.5, 0.7].map((a) => ({ x: box[0] + (box[2] - box[0]) * a, y: box[1] + (box[3] - box[1]) * b })))) : avg(add), away = avg(cut);
		x.set(E.data, 0);
		/* 물은 자리의 특징과 화소의 특징을 네 채널씩 곱해 견준다 */
		const alike = new Float32Array(n), ee = Math.hypot(...here) || 1;
		for (let i = 0; i < n; i++) {
			let all = 0, len = 0;
			for (let g = 0; g < 6; g++) { let a = 0, b = 0; for (let k = g * 4; k < g * 4 + 4; k++) { const v = E.data[k * n + i]; a += v * here[k]; b += v * away[k]; len += v * v; } x[(24 + g) * n + i] = a / 4; x[(30 + g) * n + i] = b / 4; all += a; }
			alike[i] = all / (ee * (Math.sqrt(len) || 1));
		}
		/* 점에서 얼마나 가까운가 */
		const bell = (at: number, s: number) => Float64Array.from({ length: 48 }, (_, i) => Math.exp(-((i * 2 + 1 - at) ** 2) / (2 * s * s)));
		const near = (ss: readonly Spot[], at: number) => [2.5, 7, 18].forEach((s, g) => { for (const p of ss) { const X = bell(p.x, s), Y = bell(p.y, s); for (let r = 0; r < 48; r++) for (let c = 0; c < 48; c++) { const v = X[c] * Y[r], k = (at + g) * n + r * 48 + c; if (v > x[k]) x[k] = v; } } });
		near(add, 36); near(cut, 39);
		if (box) {
			const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, hw = Math.max(1, (box[2] - box[0]) / 2), hh = Math.max(1, (box[3] - box[1]) / 2);
			for (let r = 0; r < 48; r++) for (let c = 0; c < 48; c++) { const m = Math.max(Math.abs((c * 2 + 1 - cx) / hw), Math.abs((r * 2 + 1 - cy) / hh)), i = r * 48 + c; x[42 * n + i] = m < 1 ? 1 : 0; x[43 * n + i] = Math.max(0, 1 - m); x[44 * n + i] = 1; }
		}
		const F = L('q5', L('q4', L('q3', grid(x, 45, 48)))), o = L('q6', F).data.map(sig);
		const masks = (['조각', '물체', '묶음'] as const).map((name, k) => {
			const prob = o.slice(k * n, (k + 1) * n), z = new Float32Array(21);
			let area = 0, sure = 0;
			for (let i = 0; i < n; i++) { area += prob[i]; sure += Math.abs(2 * prob[i] - 1) * prob[i]; }
			for (let c = 0; c < 16; c++) { let s = 0; for (let i = 0; i < n; i++) s += prob[i] * F.data[c * n + i]; z[c] = s / (area + 1); }
			z[16] = Math.log1p(area) / 8; z[17] = sure / (area + 1); z[18 + k] = 1;
			return { name, prob, score: sig(L('s2', L('s1', grid(z, 21, 1, 1))).data[0]) };
		});
		return { masks, best: masks.reduce((b, m, k) => (m.score > masks[b].score ? k : b), 0), alike };
	};
	return { backbone, yolo, rpn, roi, unet, maskHead, pose, promptMask, present, weights: W, size: Object.values(W).reduce((s, l) => s + l.w.length + l.b.length, 0) };
}

/* ---------- 걸러 내는 단계 ---------- */
/** YOLO 1단계: 점수가 conf 를 넘는 칸만 남긴다 */
export const confident = (cells: readonly Cell[], conf = 0.3): Cell[] => cells.filter((c) => c.score > conf);
/** YOLO 전체: 점수 거르기 → 같은 종류끼리 NMS. 점수가 높은 차례 */
export function detect(cells: readonly Cell[], { conf = 0.3, iou = 0.5 } = {}): Cell[] { const c = confident(cells, conf); return nms(c, iou).map((i) => c[i]); }
/** RPN 이 낸 432개에서 점수가 높은 pre 개를 고르고, 많이 겹치는 것을 지워 post 개까지 남긴다 */
export function propose(all: readonly Proposal[], { pre = 80, post = 24, iou = 0.7 } = {}): Proposal[] {
	const top = all.slice().sort((a, b) => b.score - a.score).slice(0, pre).filter((p) => p.box[2] - p.box[0] > 1 && p.box[3] - p.box[1] > 1);
	return nms(top.map((p) => ({ box: p.box, score: p.score, cls: 0 })), iou).slice(0, post).map((i) => top[i]);
}
/** Faster R-CNN 전체: 후보 뽑기 → 상자마다 다시 보기 → NMS */
export function rcnn(m: SceneModel, f: Feat, { conf = 0.4, iou = 0.5, post = 24 } = {}): { props: Proposal[]; seen: RoiOut[]; found: (Det & { from: number })[] } {
	const props = propose(m.rpn(f), { post }), seen = props.map((p) => m.roi(f, p.box)), c = seen.map((r, from) => ({ box: r.box, score: r.score, cls: r.cls, from })).filter((d) => d.score > conf);
	return { props, seen, found: nms(c, iou).map((i) => c[i]) };
}
