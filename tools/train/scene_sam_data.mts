/*
  SAM 편(src/sims/sam)의 작은 모델이 배울 그림을 만들어 .npy 로 내보낸다. 브라우저에서 쓰는 것과 같은 코드(src/sims/sam/things.ts)로 그린다.
    node --experimental-transform-types tools/train/scene_sam_data.mts <내보낼 폴더> [학습=9000] [검증=300] [시험=600]
  학습 그림의 넷 가운데 하나는 보통 운동장, 하나는 가방을 많이 둔 것, 하나는 사람이 바짝 모여 선 것이고, 나머지 하나와 다른 그림의 일부에는
  뜻 없는 도형(동그라미, 네모, 세모, 얼룩, 막대를 아무렇게나 붙인 것)을 놓는다. 이름이 아니라 ‘어디까지가 한 덩어리인가’를 배우게 하려는 것이다.
  우산이나 눈사람처럼 뜻이 있는 새 물건(things.ts 의 NEW)은 시험에만 쓰고 학습에는 넣지 않는다.
    <이름>_img [장, 96, 96, 3], <이름>_part, _inst, _group [장, 96, 96] (things.ts 의 Maps), new 는 배운 적 없는 물건이 하나씩 든 시험 그림, new_kind 는 그 물건의 번호
  시드: 학습 700001~, 검증 800001~, 시험 900001~, 새 물건 950001~. 화면에 쓰는 그림은 100000 아래
*/
import { mkdirSync, writeFileSync } from 'node:fs';
const { rng } = await import('../../src/kit/rng.ts');
const { blob, darker, ellipse, hull, lighter, limb, Pen, polygon, roundRect } = await import('../../src/worlds/scene/raster.ts');
const { heightAt, makeScene, SIZE } = await import('../../src/worlds/scene/scene.ts');
const { shadow } = await import('../../src/worlds/scene/things.ts');
const { compose, extraOf, NEW } = await import('../../src/sims/sam/things.ts');
type R = ReturnType<typeof rng>;

const [, , dir, a = '9000', b = '300', c = '600'] = process.argv, S2 = SIZE * SIZE;
if (!dir) throw new Error('내보낼 폴더를 적어 주세요');
mkdirSync(dir, { recursive: true });
function npy(file: string, data: Uint8Array, shape: number[]) {
	let head = `{'descr': '|u1', 'fortran_order': False, 'shape': (${shape.join(', ')},), }`;
	head += ' '.repeat((64 - ((10 + head.length + 1) % 64)) % 64) + '\n';
	const h = Buffer.alloc(10); h.write('\x93NUMPY', 0, 'latin1'); h[6] = 1; h[7] = 0; h.writeUInt16LE(head.length, 8);
	writeFileSync(`${dir}/${file}.npy`, Buffer.concat([h, Buffer.from(head, 'latin1'), Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
}
const HUES = ['#c65f46', '#3c6f9c', '#d6a23e', '#4f8d74', '#7f68a6', '#d98a6a', '#46507a', '#9c4f5e', '#5fa0a6', '#e3dccb', '#f4f4ee', '#2f3a45', '#8a5a4a', '#a9bf6a', '#d9788f', '#e7c866', '#6a6f63', '#b9c6d6', '#7a4f8c', '#3f8f9a'];
/** 뜻 없는 도형 하나: 큰 덩어리에 작은 덩어리나 막대를 붙이고, 가끔 무늬를 넣는다 */
export function odd(r: R, x: number, y: number, s: number) {
	const tint = () => { const h = r.pick(HUES), t = r.next(); return t < 0.4 ? h : t < 0.7 ? darker(h, r.range(0.05, 0.4)) : lighter(h, r.range(0.05, 0.5)); };
	const solid = (u: number, v: number, w: number, h: number) => {
		const k = r.next(), t = r.range(0, 180), c = Math.cos((t * Math.PI) / 180), q = Math.sin((t * Math.PI) / 180), P = (i: number, j: number) => [u + (i * w * c - j * h * q) / 2, v + (i * w * q + j * h * c) / 2] as const;
		if (k < 0.2) return ellipse(u, v, w / 2, h / 2, t);
		if (k < 0.42) return roundRect(u, v, w, h, r.range(0.02, 0.45) * Math.min(w, h), r.next() < 0.6 ? 0 : t);
		if (k < 0.55) return polygon(P(-1, 0.9), P(1, r.range(0.4, 1)), P(r.range(-0.6, 0.6), -1));
		if (k < 0.65) return polygon(P(-1, r.range(-0.4, 0.2)), P(r.range(-0.3, 0.3), -1), P(1, r.range(-0.4, 0.2)), P(r.range(-0.3, 0.3), 1));
		if (k < 0.78) { const n = 6 + r.int(3); return blob(Array.from({ length: n }, (_, i) => { const e = (i / n) * Math.PI * 2, z = r.range(0.7, 1.1) / 2; return [u + Math.cos(e) * w * z, v + Math.sin(e) * h * z] as const; })); }
		if (k < 0.9) { const m = Math.min(w, h), A = P(-0.6, 0), B = P(0.6, r.range(-0.4, 0.4)); return hull([A[0], A[1], m * r.range(0.2, 0.42)], [B[0], B[1], m * r.range(0.14, 0.42)]); }
		return new Pen().arc(u, v + h / 4, w / 2, h * 0.75, Math.PI, Math.PI * 2).arc(u, v + h / 4, w / 2, h * r.range(0.02, 0.2), 0, Math.PI).Z().done();
	};
	const W = s * r.range(0.6, 1), H = s * r.range(0.6, 1), n = r.weighted([0.3, 0.42, 0.28]), back: { out: ReturnType<typeof ellipse>; fill: string; part: number }[] = [], front: typeof back = [], main = tint();
	const spots = (u: number, v: number, w: number, h: number, part: number) => { if (r.next() < 0.45) for (let i = 1 + r.int(3), f = tint(); i > 0; i--) front.push({ out: r.next() < 0.5 ? ellipse(u + r.range(-0.24, 0.24) * w, v + r.range(-0.24, 0.24) * h, Math.max(0.6, r.range(0.05, 0.12) * w)) : roundRect(u, v + r.range(-0.22, 0.22) * h, w * r.range(0.3, 0.55), Math.max(0.8, h * r.range(0.05, 0.12)), 0.2, 0), fill: f, part }); };
	const body = { out: solid(x, y, W, H), fill: main, part: 0 };
	spots(x, y, W, H, 0);
	for (let i = 1; i <= n; i++) {
		const e = r.range(0, Math.PI * 2), u = Math.cos(e), v = Math.sin(e), to = r.next() < 0.6 ? front : back, fill = tint();
		if (r.next() < 0.42) { const l = s * r.range(0.35, 0.8), w = Math.max(0.6, s * r.range(0.02, 0.06)), x0 = x + u * W * 0.3, y0 = y + v * H * 0.3; to.push({ out: limb([x0, y0], [x0 + u * l, y0 + v * l], w), fill, part: i }); if (r.next() < 0.4) to.push({ out: limb([x0 - v * w * 5, y0 + u * w * 5], [x0 - v * w * 5 + u * l, y0 + u * w * 5 + v * l], w), fill, part: i }); }
		else { const w = s * r.range(0.24, 0.6), h = s * r.range(0.24, 0.6), cx = x + u * (W * 0.42 + w * 0.2), cy = y + v * (H * 0.42 + h * 0.2); to.push({ out: solid(cx, cy, w, h), fill, part: i }); if (to === front) spots(cx, cy, w, h, i); }
	}
	return [...back, body, ...front];
}
function shot(seed: number, kind: 'train' | 'test' | 'new') {
	const r = rng(seed * 17 + 3), t = kind === 'train' ? r.next() : 0, opt = t < 0.5 ? (r.next() < 0.5 && kind === 'train' ? { people: 1 + r.int(2), bags: 1 + r.int(2) } : {}) : t < 0.75 ? { crowd: true, people: 2 + r.int(2), bags: r.int(2) } : { people: r.int(2), balls: r.int(2), dogs: r.int(2), bags: r.int(2), trees: r.int(2), goals: r.next() < 0.2 ? 1 : 0 };
	const s = makeScene(seed, opt), H = s.spec.bg.horizon;
	if (kind === 'new') {
		const k = seed % NEW.length, up = !NEW[k].tall;
		return { v: compose(s, [extraOf({ kind: k, x: r.range(16, 80), y: up ? r.range(14, H - 4) : r.range(H + 14, 93), look: 1 + r.int(1e6) }, H)]), k };
	}
	const n = kind === 'test' ? 0 : t >= 0.75 ? 1 + r.int(4) : r.next() < 0.3 ? 1 : 0;
	return { v: compose(s, Array.from({ length: n }, () => { const y = r.range(8, 92), z = r.range(7, 34) * (y < H ? 0.8 : 1), x = r.range(6, 90); return { name: '', pieces: odd(r, x, y, z), shade: y > H && r.next() < 0.6 ? shadow(x, Math.min(95, y + z * 0.5), z * 0.45, z * 0.08) : undefined, z: r.next() < 0.3 ? 0 : y + z / 2 }; })), k: 0 };
}
for (const [name, n, base] of [['train', +a, 700000], ['val', +b, 800000], ['test', +c, 900000], ['new', +c, 950000]] as const) {
	const img = new Uint8Array(n * S2 * 3), part = new Uint8Array(n * S2), inst = new Uint8Array(n * S2), group = new Uint8Array(n * S2), kinds = new Uint8Array(n), t0 = Date.now();
	for (let i = 0; i < n; i++) {
		const { v, k } = shot(base + 1 + i, name === 'val' ? 'train' : name), x = v.scene.img;
		for (let p = 0; p < S2 * 3; p++) img[i * S2 * 3 + p] = Math.round(x[p] * 255);
		part.set(v.maps.part, i * S2); inst.set(v.maps.inst, i * S2); group.set(v.maps.group, i * S2); kinds[i] = k;
	}
	npy(`${name}_img`, img, [n, SIZE, SIZE, 3]); npy(`${name}_part`, part, [n, SIZE, SIZE]); npy(`${name}_inst`, inst, [n, SIZE, SIZE]); npy(`${name}_group`, group, [n, SIZE, SIZE]);
	if (name === 'new') npy('new_kind', kinds, [n]);
	console.log(name, n, '장', ((Date.now() - t0) / 1000).toFixed(0) + '초');
}
