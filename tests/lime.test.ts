import { describe, expect, it } from 'vitest';
import { buildScene } from '../src/worlds/scene/scene.ts';
import { loadScene } from '../src/worlds/scene/model.ts';
import { rng } from '../src/kit/rng.ts';
import { cover, Fit, guess, kinds, open, toss, type Share } from '../src/sims/lime/algo.ts';
import { pack, slice, slicer } from '../src/sims/lime/slices.ts';
import { lawnModel } from '../src/sims/lime/lawn.ts';
import { PICTURES, scene, spec, type Pic } from '../src/sims/lime/pictures.ts';
import cuts from '../src/sims/lime/cuts.json';
import ref from './lime.ref.json';

const near = (a: ArrayLike<number>, b: ArrayLike<number>, d: number) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(d); };

describe('조각 나누기', () => {
	it('scikit-learn 의 워드 군집화와 같은 조각이 나온다', () => {
		const s = slicer(buildScene(spec('lawn')).img);
		for (const [n, want] of Object.entries(ref.ward)) {
			const c = slice(s, +n);
			expect(c.size).toEqual(want.size);
			expect(want.first.map((i) => c.id[i])).toEqual(want.size.map((_, k) => k));
			expect(Array.from({ length: +n }, (_, k) => c.id.indexOf(k))).toEqual(want.first);
		}
	}, 30000);
	it('미리 적어 둔 조각이 지금 나눈 것과 같고, 펴면 원래대로다', () => {
		for (const p of PICTURES.slice(1)) {
			const s = slicer(buildScene(spec(p.key)).img);
			expect(pack(s, 40)).toEqual(cuts[p.key]);
			for (const n of [5, 12, 40]) { const a = open(cuts[p.key], n), b = slice(s, n); expect(a.size).toEqual(b.size); expect([...a.id].join()).toBe([...b.id].join()); }
		}
	}, 60000);
});

describe('몫 맞추기', () => {
	it('lime 0.2.0.1 패키지와 같은 몫이 나온다', () => {
		const f = new Fit(16);
		ref.z.forEach((z, i) => {
			f.add([...z].map(Number), ref.y[i]);
			const want = ref.fits[String(i + 1) as keyof typeof ref.fits];
			if (want) { const s = f.solve(); near(s.w, want.w, 1e-9); expect(Math.abs(s.base - want.base)).toBeLessThan(1e-9); }
		});
	});
	it('나 모델의 확률이 scikit-learn 과 같다', () => { expect(Math.abs(lawnModel(scene('lawn').img) - ref.lawn)).toBeLessThan(1e-6); });
});

/* 화면의 글에 적은 사실이 정말 그런지. 조각 12개 */
describe('두 모델에게 묻기', async () => {
	const m = await loadScene(['present']), N = 12, ga = (x: Float32Array) => m.present(m.backbone(x)).probs[2];
	const set = (p: Pic) => { const sc = scene(p), cut = open(cuts[p], N), kind = kinds(cut, sc.seg(96)); return { sc, cut, kind, off: (t: (k: number) => boolean) => cover(sc.img, cut, kind.map((k) => (t(k) ? 0 : 1))) }; };
	it('강아지를 가리면 가만, 땅을 가리면 나만 답이 뒤집힌다', () => {
		const { sc, kind, off } = set('lawn');
		expect(kind.filter((k) => k === 4)).toHaveLength(1);
		const dog = off((k) => k === 4), land = off((k) => k === 1), only = off((k) => k !== 4);
		expect(ga(sc.img)).toBeGreaterThan(0.99); expect(lawnModel(sc.img)).toBeGreaterThan(0.97);
		expect(ga(dog)).toBeLessThan(0.2); expect(lawnModel(dog)).toBeGreaterThan(0.97);
		expect(ga(land)).toBeGreaterThan(0.6); expect(lawnModel(land)).toBeLessThan(0.5);
		expect(ga(only)).toBeLessThan(0.55);
	});
	it('어떤 차례로 물어도 가는 강아지 조각에, 나는 땅 조각에 기대었다고 나온다', () => {
		const { sc, cut, kind } = set('lawn'), dog = kind.indexOf(4), land = (s: Share) => s.w.reduce((v, w, i) => v + (kind[i] === 1 ? w : 0), 0);
		for (let seed = 1; seed <= 2; seed++) {
			const r = rng(seed), a = new Fit(N), b = new Fit(N), full = Array(N).fill(1);
			a.add(full, ga(sc.img)); b.add(full, lawnModel(sc.img));
			for (let i = 0; i < 300; i++) { const z = toss(N, r), x = cover(sc.img, cut, z); a.add(z, ga(x)); b.add(z, lawnModel(x)); }
			const s = a.solve(), t = b.solve();
			expect(s.w.indexOf(Math.max(...s.w))).toBe(dog); expect(s.w[dog]).toBeGreaterThan(0.75);
			expect(land(t)).toBeGreaterThan(0.5); expect(Math.abs(t.w[dog])).toBeLessThan(0.1);
			/* 강아지만 남기면 쉬운 식의 짐작이 크게 어긋난다 */
			expect(guess(s, kind.map((k) => +(k === 4)))).toBeGreaterThan(0.75);
		}
	}, 60000);
	it('더 어두운 회색으로 가리면 가의 강아지 몫은 크게 줄고 땅의 몫이 커진다', () => {
		const { sc, cut, kind } = set('lawn'), got = [0.75, 0.5].map((shade) => {
			const r = rng(1), a = new Fit(N); a.add(Array(N).fill(1), ga(sc.img));
			for (let i = 0; i < 300; i++) { const z = toss(N, r); a.add(z, ga(cover(sc.img, cut, z, shade))); }
			return [4, 1].map((k) => Math.round(100 * a.solve().w.reduce((v, w, i) => v + (kind[i] === k ? w : 0), 0)));
		});
		console.log('강아지 몫, 땅의 몫: 화면의 회색', got[0], '더 어두운 회색', got[1]);
		expect([got[0][0], got[1][0]]).toEqual([82, 14]); expect(got[1][1]).toBeGreaterThan(3 * got[0][1]);
	}, 60000);
	it('모래밭의 강아지와 빈 잔디밭에서 나 모델만 틀린다', () => {
		expect(ga(set('sand').sc.img)).toBeGreaterThan(0.99); expect(lawnModel(set('sand').sc.img)).toBeLessThan(0.02);
		expect(ga(set('empty').sc.img)).toBeLessThan(0.1); expect(lawnModel(set('empty').sc.img)).toBeGreaterThan(0.97);
	});
});
