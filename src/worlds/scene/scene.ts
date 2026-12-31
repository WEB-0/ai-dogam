/*
  운동장 그림 세계. 시드가 같으면 언제나 같은 그림이 나온다.
  물체 목록(spec)을 도형으로 바꾸고, 그 도형을 (a) 화면용 SVG 와 (b) 모델이 보는 96×96 픽셀로 만든다.
  출처: 직접 만든 그림 (이 파일의 코드가 그린다). CC0
*/
import { rng } from '../../kit/rng.ts';
import { drawPerson, drawPose, JOINTS, ODD_POSES, PERSON_PARTS, POSES, skeleton, wear, type Joint, type Pose, type PoseName } from './people.ts';
import { Plate, SIZE, SS, type Pt, type Shape } from './raster.ts';
import { backdrop, bag, BAGS, ball, BALLS, dog, DOG_PARTS, goal, GOAL_PARTS, shadow, tree, TREE_PARTS, type Backdrop, type Piece } from './things.ts';

export const SCENE_SOURCE = '운동장 그림 (직접 만듦, CC0)';
export const CLASSES = ['person', 'ball', 'dog', 'bag', 'tree', 'goal'] as const;
export type Cls = (typeof CLASSES)[number];
export const CLASS_KO: Record<Cls, string> = { person: '사람', ball: '공', dog: '강아지', bag: '가방', tree: '나무', goal: '골대' };
/** 화소마다 붙이는 종류 (U-Net). 0 하늘과 먼 풍경, 1 땅, 2… 물체 */
export const SEG = ['sky', 'ground', ...CLASSES] as const;
export const SEG_KO = ['하늘·먼 풍경', '땅', '사람', '공', '강아지', '가방', '나무', '골대'] as const;

/** 왼쪽 위 (x0, y0) 와 오른쪽 아래 (x1, y1). 단위는 0…96 */
export type Box = readonly [x0: number, y0: number, x1: number, y1: number];

/** 그림에 놓인 물체 하나의 설명. 이 목록을 고쳐 buildScene 에 넣으면 그림이 바뀐다 */
export interface Item {
	cls: Cls;
	/** 땅에 닿는 점의 위치. 공은 가운데 */
	x: number; y: number;
	/** 사람·강아지·나무·가방은 높이, 골대는 너비, 공은 반지름 */
	size: number;
	/** 클수록 앞에 그린다 */
	z: number;
	/** 색과 생김새를 정하는 씨앗 */
	look: number;
	/** 공: 0 축구공 1 농구공 2 배구공 3 고무공. 가방: 0 배낭 1 손가방. 강아지: 0 서기 1 달리기 2 앉기 */
	kind?: number;
	/** 강아지가 보는 쪽 */
	face?: 1 | -1;
	/** 가방이 기운 각도 */
	rot?: number;
	pose?: Pose;
	poseName?: PoseName;
	/** 관절 14개의 위치(0…96)를 직접 정할 때. pose 대신 쓴다 */
	joints?: Pt[];
	/** 메거나 들고 있는 사람의 번호 */
	on?: number;
	/** 그림자가 놓일 땅의 y (공중에 뜬 공) */
	floor?: number;
}
export interface SceneSpec { seed: number; bg: Backdrop; items: Item[]; /** 화소 잡음의 표준편차 (0…1 밝기) */ noise: number }
export interface SceneOpt {
	/** 물체 수. 정하지 않으면 시드가 고른다 */
	people?: number; balls?: number; dogs?: number; bags?: number; trees?: number; goals?: number;
	/** 사람을 바짝 겹쳐 세운다 */
	crowd?: boolean;
	/** 공을 아주 작게 (반지름 1.1…2) */
	tinyBall?: boolean;
	/** 모든 사람을 이 자세로. 'odd' 는 학습에 없던 자세 가운데 하나 */
	pose?: PoseName | 'odd';
	noise?: number;
}
export interface Keypoint { name: Joint; x: number; y: number; /** 2 보임, 1 가려짐, 0 그림 밖 */ v: 0 | 1 | 2 }
export interface SceneObject {
	/** objects 안의 번호이자 spec.items 의 번호 */
	i: number;
	cls: Cls;
	/** 보이는 부분에 꼭 맞춘 상자. 하나도 안 보이면 full 과 같다 */
	box: Box;
	/** 가려진 부분까지 두른 상자 (그림 안으로 자른 것) */
	full: Box;
	z: number;
	/** 그림 안에 든 부분 가운데 보이는 비율 0…1 */
	visible: number;
	/** 함께 묶이는 물체들의 대표 번호 (사람과 그 사람이 멘 가방) */
	group: number;
	/** 부분의 이름 */
	parts: readonly string[];
	item: Item;
	keypoints?: Keypoint[];
	/** 보이는 부분의 마스크. size×size, 0 또는 1 */
	mask(size?: number): Uint8Array;
	/** 부분 하나의 마스크 */
	partMask(part: number, size?: number): Uint8Array;
	/** 가려진 부분까지 채운 마스크 */
	fullMask(size?: number): Uint8Array;
}
export interface Scene {
	spec: SceneSpec;
	/** 뒤에서 앞으로 그리는 차례의 도형. <path d fill opacity> 로 그대로 쓴다 */
	shapes: Shape[];
	/** 번호는 spec.items 와 같다 (그리는 차례는 z) */
	objects: SceneObject[];
	/** 모델이 보는 그림. 0…1, [세로 96][가로 96][RGB] */
	img: Float32Array;
	/** 점 (x, y) 맨 위에 있는 물체와 부분. 배경이면 obj -1 */
	pick(x: number, y: number): { obj: number; part: number };
	/** 화소마다의 종류 번호 (SEG 의 차례). size×size */
	seg(size?: number): Uint8Array;
	/** 화소마다의 물체 번호 + 1. 배경은 0 */
	inst(size?: number): Uint8Array;
	/** 잘게 나눈 점(384×384)마다의 맨 위 물체와 부분. 학습 자료를 만들 때 쓴다 */
	plate: Plate;
}

const PARTS: Record<Cls, readonly string[]> = { person: PERSON_PARTS, ball: ['공'], dog: DOG_PARTS, bag: ['가방'], tree: TREE_PARTS, goal: GOAL_PARTS };

/* ---------- 물체 하나를 도형으로 ---------- */
interface Made { pieces: Piece[]; shade: Piece[]; joints?: Pt[] }
/** 사람의 관절 위치 (0…96) */
export function jointsOf(it: Item): Pt[] {
	if (it.joints) return it.joints;
	const s = skeleton(it.pose!);
	return s.xy.map((p) => [it.x + p[0] * it.size, it.y + p[1] * it.size] as const);
}
function make(it: Item): Made {
	const r = rng(it.look), { x, y, size: s } = it;
	switch (it.cls) {
		case 'person': {
			/* 그림자는 땅에 가까운 관절들 밑에 놓는다 */
			const sk = skeleton(it.pose!), j = jointsOf(it), hip = (j[8][0] + j[11][0]) / 2, low = Math.max(...j.map((p) => p[1])), xs = [hip, ...j.filter((p) => p[1] > low - s * 0.16).map((p) => p[0])], a = Math.min(...xs), b = Math.max(...xs);
			return { pieces: drawPerson(j, sk.near, s, wear(r), sk.front, sk.toeL, sk.toeR), shade: [shadow((a + b) / 2, y, s * 0.13 + (b - a) / 2, s * 0.07)], joints: j };
		}
		case 'ball': { const f = it.floor ?? y + s, up = Math.max(0, f - y - s); return { pieces: ball(x, y, s, it.kind ?? 0, r), shade: [shadow(x, f - s * 0.1, s * Math.max(0.6, 1.15 - up / 70), s * 0.3, 0.16 * Math.max(0.45, 1 - up / 60))] }; }
		case 'dog': return { pieces: dog(x, y, s, it.face ?? 1, it.kind ?? 0, r), shade: [shadow(x, y, s * 0.62, s * 0.11)] };
		case 'bag': return { pieces: bag(x, y, s, it.kind ?? 0, it.rot ?? 0, r), shade: it.on === undefined ? [shadow(x, y, s * (it.kind ? 0.72 : 0.5), s * 0.12)] : [] };
		case 'tree': return { pieces: tree(x, y, s, r), shade: [shadow(x, y, s * 0.24, s * 0.045)] };
		case 'goal': return { pieces: goal(x, y, s, r), shade: [shadow(x, y - s * 0.02, s * 0.54, s * 0.05, 0.1)] };
	}
}

const N = SIZE * SS;
/** 물체 목록으로 그림을 만든다. 화면에서 물체를 옮기거나 자세를 바꿀 때도 이것을 부른다 */
export function buildScene(spec: SceneSpec): Scene {
	const shapes: Shape[] = [], made = spec.items.map(make), order = spec.items.map((_, i) => i).sort((a, b) => spec.items[a].z - spec.items[b].z || a - b);
	const push = (ps: Piece[], obj: number) => { for (const p of ps) shapes.push({ d: p.out.d, poly: p.out.poly, fill: p.fill, opacity: p.opacity ?? 1, obj: p.ghost ? -1 : obj, part: p.part, ghost: p.ghost }); };
	push(backdrop(spec.bg, rng(spec.bg.look)), -1);
	for (const i of order) push(made[i].shade, -1);
	for (const i of order) push(made[i].pieces, i);

	const plate = new Plate(N);
	for (const s of shapes) plate.paint(s);
	/* 물체마다 보이는 점의 수와 상자, 가려진 부분까지의 점의 수와 상자 */
	const n = spec.items.length, lims = () => Array.from({ length: n }, () => [N, N, -1, -1]), cnt = new Int32Array(n), all = new Int32Array(n), see = lims(), whole = lims();
	const grow = (b: number[], x: number, y: number) => { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; };
	for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
		let t = plate.touch[i];
		if (!t) continue;
		cnt[plate.top[i]]++; grow(see[plate.top[i]], x, y);
		for (let k = 0; t; k++, t >>>= 1) if (t & 1) { all[k]++; grow(whole[k], x, y); }
	}
	const toBox = (b: number[]): Box => [b[0] / SS, b[1] / SS, (b[2] + 1) / SS, (b[3] + 1) / SS];
	const objects = spec.items.map((it, i): SceneObject => {
		const full: Box = all[i] ? toBox(whole[i]) : [it.x, it.y, it.x, it.y];
		const o: SceneObject = {
			i, cls: it.cls, box: cnt[i] ? toBox(see[i]) : full, full, z: it.z, visible: all[i] ? cnt[i] / all[i] : 0, group: it.on ?? i, parts: PARTS[it.cls], item: it,
			mask: (size = SIZE) => shrink(size, (p) => plate.top[p] === i),
			partMask: (part, size = SIZE) => shrink(size, (p) => plate.top[p] === i && plate.part[p] === part),
			fullMask: (size = SIZE) => shrink(size, (p) => ((plate.touch[p] >>> i) & 1) === 1)
		};
		const js = made[i].joints;
		if (js) o.keypoints = js.map(([x, y], k) => ({ name: JOINTS[k], x, y, v: x < 0 || y < 0 || x >= SIZE || y >= SIZE ? 0 : plate.top[Math.floor(y * SS) * N + Math.floor(x * SS)] === i && seen(k, plate.part[Math.floor(y * SS) * N + Math.floor(x * SS)]) ? 2 : 1 }));
		return o;
	});
	let img: Float32Array | null = null;
	const sub = (x: number, y: number) => Math.max(0, Math.min(N - 1, Math.floor(y * SS))) * N + Math.max(0, Math.min(N - 1, Math.floor(x * SS)));
	return {
		spec, shapes, objects, plate,
		get img() { return (img ??= develop(plate, spec)); },
		pick: (x, y) => { const p = sub(x, y); return { obj: plate.top[p], part: plate.top[p] < 0 ? 0 : plate.part[p] }; },
		seg: (size = SIZE) => vote(size, SEG.length, (p, y) => (plate.top[p] < 0 ? (y < spec.bg.horizon * SS ? 0 : 1) : 2 + CLASSES.indexOf(spec.items[plate.top[p]].cls))),
		inst: (size = SIZE) => vote(size, n + 1, (p) => plate.top[p] + 1)
	};
}
/** 관절이 제 자리의 살이나 옷 위에 보이는가 (자기 몸에 가려진 먼 쪽 팔다리를 가려낸다) */
const OWN: readonly (readonly number[])[] = [[0], [0, 1], [1, 3], [1, 3], [1, 3], [1, 4], [1, 4], [1, 4], [1, 2, 5], [2, 5], [2, 5], [1, 2, 6], [2, 6], [2, 6]];
const seen = (joint: number, part: number) => OWN[joint].includes(part);

/** 잘게 나눈 점의 절반이 넘게 들어 있으면 1 */
function shrink(size: number, on: (p: number) => boolean): Uint8Array {
	const k = N / size, o = new Uint8Array(size * size);
	if (!Number.isInteger(k)) throw new Error(`마스크 크기는 ${N} 의 약수여야 합니다: ${size}`);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let c = 0; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (on((y * k + a) * N + x * k + b)) c++; o[y * size + x] = c * 2 > k * k ? 1 : 0; }
	return o;
}
/** 잘게 나눈 점들이 가장 많이 뽑은 번호 */
function vote(size: number, kinds: number, of: (p: number, y: number) => number): Uint8Array {
	const k = N / size, o = new Uint8Array(size * size), c = new Int32Array(kinds);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { c.fill(0); let m = 0; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) { const v = of((y * k + a) * N + x * k + b, y * k + a); if (++c[v] > c[m]) m = v; } o[y * size + x] = m; }
	return o;
}
/** 점 SS×SS 개를 평균 내고 약한 잡음을 더해 0…1 (1/255 단위) 로 만든다. 더하기와 곱하기만 써서 어디서나 값이 같다 */
function develop(p: Plate, spec: SceneSpec): Float32Array {
	const o = new Float32Array(SIZE * SIZE * 3), r = rng(spec.seed + 7919), k = spec.noise * 255 * Math.sqrt(6);
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (let c = 0; c < 3; c++) {
		let s = 0;
		for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) s += p.rgb[((y * SS + a) * N + x * SS + b) * 3 + c];
		o[(y * SIZE + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(s / (SS * SS) + (r.next() + r.next() - 1) * k))) / 255;
	}
	return o;
}

/* ---------- 시드로 그림 고르기 ---------- */
/** 땅의 y 에 서 있는 사람의 보통 키 */
export const heightAt = (y: number, horizon: number) => 18 + 40 * Math.max(0, Math.min(1, (y - horizon) / (94 - horizon)));
function plan(seed: number, o: SceneOpt): SceneSpec {
	const r = rng(seed * 31 + 5), H = r.range(31, 43), items: Item[] = [], look = () => 1 + r.int(1e6), tall = (y: number) => heightAt(y, H), pickN = (w: number[], fix?: number) => fix ?? r.weighted(w);
	const add = (it: Omit<Item, 'z' | 'look'> & { z?: number }) => { items.push({ z: it.y, look: look(), ...it }); return items.length - 1; };
	const nT = pickN([0.32, 0.42, 0.26], o.trees), nG = pickN([0.58, 0.42], o.goals), nP = pickN([0.02, 0.28, 0.36, 0.24, 0.1], o.people ?? (o.crowd ? 3 : undefined)), nD = pickN([0.42, 0.46, 0.12], o.dogs), nB = pickN([0.18, 0.62, 0.2], o.balls ?? (o.tinyBall ? 1 : undefined)), nS = pickN([0.4, 0.46, 0.14], o.bags);
	for (let i = 0; i < nG; i++) { const y = H + r.range(5, 20), w = tall(y) * r.range(1.35, 1.85); add({ cls: 'goal', x: r.range(w * 0.36, 96 - w * 0.36), y, size: w }); }
	for (let i = 0; i < nT; i++) {
		const near = r.next() < 0.16, y = near ? H + r.range(26, 46) : H + r.range(2, 17), side = r.next() < 0.5 ? r.range(-1, 26) : r.range(70, 97);
		add({ cls: 'tree', x: near ? (side < 48 ? r.range(-3, 13) : r.range(83, 99)) : r.next() < 0.7 ? side : r.range(8, 88), y, size: tall(y) * r.range(1.45, 2.05) });
	}
	const names = Object.keys(POSES), often = [3, 3, 3, 2.4, 2, 1.6, 1.6, 1.2, 1.6, 1.8, 1.4, 1.2, 1.2, 1.6], people: number[] = [];
	for (let i = 0; i < nP; i++) {
		const beside = people.length > 0 && r.next() < (o.crowd ? 0.95 : 0.3) ? items[r.pick(people)] : null, name = o.pose === 'odd' ? r.pick(Object.keys(ODD_POSES)) : (o.pose ?? names[r.weighted(often)]);
		const y = beside ? Math.max(H + 5, Math.min(95, beside.y + r.range(-5, 5))) : H + 6 + (93.5 - H - 6) * Math.pow(r.next(), 0.72), size = tall(y) * r.range(0.86, 1.08);
		const x = beside ? Math.max(6, Math.min(90, beside.x + (r.next() < 0.5 ? -1 : 1) * beside.size * (o.crowd ? r.range(0.1, 0.24) : r.range(0.16, 0.42)))) : r.range(9, 87);
		const pose = drawPose(r, name, r.next() < 0.5 ? 1 : -1), id = add({ cls: 'person', x, y, size, pose, poseName: name });
		people.push(id);
	}
	let bags = nS;
	for (const i of people) {
		if (!bags || r.next() > 0.4) continue;
		const p = items[i], j = jointsOf(p), sk = skeleton(p.pose!);
		if (Math.abs(p.pose!.yaw) > 48 && p.pose!.spin < 40 && p.pose!.spin > -40) {
			/* 등에 멘 배낭 */
			const back = -sk.front[0], sp = [(j[1][0] + (j[8][0] + j[11][0]) / 2) / 2, (j[1][1] + (j[8][1] + j[11][1]) / 2) / 2], up = [j[1][0] - (j[8][0] + j[11][0]) / 2, j[1][1] - (j[8][1] + j[11][1]) / 2], rot = (Math.atan2(up[0], -up[1]) * 180) / Math.PI, h = p.size * r.range(0.3, 0.35), un = Math.hypot(up[0], up[1]) || 1;
			add({ cls: 'bag', x: sp[0] + back * p.size * 0.14 - (up[0] / un) * h * 0.42, y: sp[1] - (up[1] / un) * h * 0.42 + p.size * 0.0, size: h, kind: 0, rot, on: i, z: p.z - 0.01 });
			bags--;
		} else {
			/* 손에 든 가방: 아래로 내린 손을 고른다 */
			const k = [4, 7].filter((a) => j[a][1] > j[8][1] - p.size * 0.02 && j[a][1] < p.y - p.size * 0.27).sort((a, b) => sk.near[b] - sk.near[a])[0];
			if (k === undefined) continue;
			const h = p.size * r.range(0.26, 0.3);
			add({ cls: 'bag', x: j[k][0], y: j[k][1] + h * 0.95, size: h, kind: 1, rot: r.range(-5, 5), on: i, z: p.z + (sk.near[k] > -0.02 ? 0.01 : -0.01) });
			bags--;
		}
	}
	for (; bags > 0; bags--) { const y = H + r.range(9, 92 - H), kind = r.int(2); add({ cls: 'bag', x: r.range(8, 88), y, size: tall(y) * (kind ? r.range(0.23, 0.28) : r.range(0.3, 0.37)), kind, rot: r.range(-7, 7) }); }
	for (let i = 0; i < nD; i++) { const y = H + r.range(9, 92 - H); add({ cls: 'dog', x: r.range(12, 84), y, size: tall(y) * r.range(0.4, 0.5), kind: r.weighted([1, 1, 0.8]), face: r.next() < 0.5 ? 1 : -1 }); }
	for (let i = 0; i < nB; i++) {
		const who = people.length && r.next() < 0.55 ? items[r.pick(people)] : null, kind = r.int(BALLS.length);
		const floor = who ? Math.max(H + 5, Math.min(95, who.y + r.range(-2, 3))) : H + r.range(7, 93 - H), s = o.tinyBall ? r.range(1.1, 2) : Math.max(2.7, tall(floor) * r.range(0.088, 0.115)), up = r.next() < 0.3 ? r.range(4, 30) : 0;
		add({ cls: 'ball', x: who ? Math.max(4, Math.min(92, who.x + (r.next() < 0.5 ? -1 : 1) * who.size * r.range(0.2, 0.55))) : r.range(6, 90), y: floor - s - up, size: s, kind, floor, z: floor + 0.02 });
	}
	return { seed, bg: { horizon: Math.round(H * 100) / 100, ground: r.weighted([1, 1, 0.8, 0.6]), look: look() }, items, noise: o.noise ?? 0.016 };
}
/** 시드로 운동장 그림을 만든다. 거의 다 가려진 물체는 빼고 다시 그린다 */
export function makeScene(seed: number, opt: SceneOpt = {}): Scene {
	let spec = plan(seed, opt);
	for (let t = 0; t < 6; t++) {
		const s = buildScene(spec), bad = new Set(s.objects.filter((o) => o.visible < 0.4 || (o.box[2] - o.box[0]) * (o.box[3] - o.box[1]) < (opt.tinyBall ? 1 : 14)).map((o) => o.i));
		if (!bad.size) return s;
		/* 사람이 빠지면 그 사람의 가방도 뺀다 */
		const keep = spec.items.map((it, i) => !bad.has(i) && !(it.on !== undefined && bad.has(it.on))), id = keep.map((_, i) => keep.slice(0, i).filter(Boolean).length);
		spec = { ...spec, items: spec.items.filter((_, i) => keep[i]).map((it) => (it.on === undefined ? it : { ...it, on: id[it.on] })) };
	}
	return buildScene(spec);
}
/**
 * 물체 하나를 더한 새 목록. 크기를 주지 않으면 땅의 자리에 맞는 보통 크기로, 자세를 주지 않으면 서 있는 자세로 놓는다.
 *   addItem(spec, { cls: 'ball', x: 40, y: 80 })      addItem(spec, { cls: 'person', x: 30, y: 88, poseName: 'kick', face: 1 })
 */
export function addItem(spec: SceneSpec, it: Partial<Item> & Pick<Item, 'cls' | 'x' | 'y'>): SceneSpec {
	const k = { person: 0.97, ball: 0.1, dog: 0.45, bag: 0.32, tree: 1.7, goal: 1.6 }[it.cls], look = it.look ?? 1 + spec.items.length * 7919, size = it.size ?? heightAt(it.y, spec.bg.horizon) * k;
	const pose = it.cls === 'person' ? (it.pose ?? drawPose(rng(look + 1), it.poseName ?? 'stand', it.face ?? 1, 0.5)) : undefined;
	return { ...spec, items: [...spec.items, { z: it.floor ?? it.y, ...it, look, size, pose }] };
}
/** 물체가 하나도 없는 운동장 */
export const emptySpec = (seed: number): SceneSpec => ({ ...plan(seed, {}), items: [] });
/** 물체 하나를 (메고 있는 가방까지 함께) 옮긴 새 목록 */
export function moveItem(spec: SceneSpec, i: number, dx: number, dy: number): SceneSpec {
	const move = (it: Item): Item => ({ ...it, x: it.x + dx, y: it.y + dy, z: it.z + dy, floor: it.floor === undefined ? undefined : it.floor + dy, joints: it.joints?.map((p) => [p[0] + dx, p[1] + dy] as const) });
	return { ...spec, items: spec.items.map((it, k) => (k === i || it.on === i ? move(it) : it)) };
}
/** 물체 하나를 뺀 새 목록 (메고 있던 가방도 함께 빠진다) */
export function removeItem(spec: SceneSpec, i: number): SceneSpec {
	const keep = spec.items.map((it, k) => k !== i && it.on !== i), id = keep.map((_, k) => keep.slice(0, k).filter(Boolean).length);
	return { ...spec, items: spec.items.filter((_, k) => keep[k]).map((it) => (it.on === undefined ? it : { ...it, on: id[it.on] })) };
}
/** 그림 전체를 SVG 문자열로 (화면에서는 SceneArt.svelte 를 쓰는 편이 쉽다) */
export const toSVG = (s: Scene): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${s.shapes.map((p) => `<path d="${p.d}" fill="${p.fill}"${p.opacity < 1 ? ` opacity="${p.opacity}"` : ''}/>`).join('')}</svg>`;
export { BAGS, BALLS, SIZE };
