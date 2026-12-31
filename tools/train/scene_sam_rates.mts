/*
  SAM 편(src/sims/sam)의 화면에 적는 숫자를 브라우저와 같은 코드로 잰다. src/sims/sam/rates.ts 로 내보낸다.
    node --experimental-transform-types tools/train/scene_sam_rates.mts <자료 폴더> [그림 수=600]
  test 는 학습에 없던 운동장 그림, new 는 배운 적 없는 물건이 하나씩 든 그림이다 (scene_sam_data.mts 가 만든다).
  물체의 부분마다 테두리에서 가장 먼 점을 하나 찍는다. PyTorch 로 따로 잰 값(tests/sam.ref.json)과 tests/sam.test.ts 가 견준다.
*/
import { readFileSync, writeFileSync } from 'node:fs';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent("import{readFile}from'node:fs/promises';export async function load(u,c,n){return u.endsWith('.json')?{format:'module',shortCircuit:true,source:'export default '+await readFile(new URL(u),'utf8')}:n(u,c)}"));
const { loadSam, answers, overlap, PX, S } = await import('../../src/sims/sam/algo.ts');
const { rng } = await import('../../src/kit/rng.ts');
const [, , dir, count = '600'] = process.argv, sam = await loadSam(), n = +count;
const npy = (name: string, kind: string) => { const b = readFileSync(`${dir}/${name}_${kind}.npy`); return b.subarray(10 + b.readUInt16LE(8)); };
/** 영역에서 테두리와 가장 먼 점. 거리의 제곱을 정수로 정확히 잰다 (그림의 바깥은 영역 밖으로 본다) */
function deep(m: ArrayLike<number>): [number, number] {
	const N = S + 2, g = new Int32Array(N * N), on = (x: number, y: number) => x > 0 && y > 0 && x <= S && y <= S && m[(y - 1) * S + x - 1];
	for (let x = 0; x < N; x++) { let d = 999; for (let y = 0; y < N; y++) g[y * N + x] = d = on(x, y) ? d + 1 : 0; d = 999; for (let y = N - 1; y >= 0; y--) { d = on(x, y) ? d + 1 : 0; g[y * N + x] = Math.min(g[y * N + x], d); } }
	let best = -1, at = 0;
	for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
		if (!m[y * S + x]) continue;
		let d = 1e9; for (let u = 0; u < N; u++) { const v = g[(y + 1) * N + u]; d = Math.min(d, (u - x - 1) ** 2 + v * v); }
		if (d > best) { best = d; at = y * S + x; }
	}
	return [(at % S) + 0.5, Math.floor(at / S) + 0.5];
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), r4 = (v: number) => Math.round(v * 1e4) / 1e4, r2 = (v: number) => Math.round(v * 100) / 100;
const spots: [number, number][] = [], ring: number[][] = [[], [], []], clicks = { top: [[], [], [], [], []] as number[][], any: [[], [], [], [], []] as number[][] }, pick = rng(7);
function run(name: 'test' | 'new') {
	const img = npy(name, 'img'), part = npy(name, 'part'), inst = npy(name, 'inst'), group = npy(name, 'group'), kind = name === 'new' ? npy('new', 'kind') : null;
	const rows: { iou: number[]; single: number; best: number; amb: boolean; fresh: number }[] = [];
	for (let i = 0; i < n; i++) {
		const cutOf = (b: Buffer) => new Uint8Array(b.subarray(i * PX, (i + 1) * PX)), maps = { part: cutOf(part), inst: cutOf(inst), group: cutOf(group) }, read = sam.read(Float32Array.from(img.subarray(i * PX * 3, (i + 1) * PX * 3), (v) => v / 255)), last = Math.max(...maps.inst), size = new Map<number, number>(), bit = new Map<number, number>();
		for (let k = 0; k < PX; k++) if (maps.inst[k]) { size.set(maps.inst[k], (size.get(maps.inst[k]) ?? 0) + 1); const q = maps.inst[k] * 256 + maps.part[k]; bit.set(q, (bit.get(q) ?? 0) + 1); }
		for (const [q, c] of [...bit].sort((a, b) => a[0] - b[0])) {
			const o = q >> 8; if (c < 20 || size.get(o)! < 40) continue;
			const m = maps.inst.map((v, k) => Number(v === o && maps.part[k] === (q & 255))), ask = { add: [deep(m)], cut: [], box: null }, r = sam.ask(read, ask), t = answers(maps, ask)!, iou = t.map((a, k) => overlap(r.prob[k], a.mask)), any = (k: number) => Math.max(...t.map((a) => overlap(r.prob[k], a.mask)));
			rows.push({ iou, single: any(3), best: any(r.best), amb: c < 0.8 * size.get(o)!, fresh: kind && o === last ? kind[i] : -1 });
			if (name === 'test') {
				if (pick.next() < 0.16 && spots.length < 420) { const k = pick.int(3); spots.push([r2(r.score[k]), r2(iou[k])]); }
				const s = [0, 0, 0], z = [0, 0, 0]; for (let k = 0; k < PX; k++) { const v = t[0].mask[k] + t[1].mask[k] + t[2].mask[k]; if (v) { s[3 - v] += r.prob[3][k]; z[3 - v]++; } }
				s.forEach((v, k) => { if (z[k] > 40 && z[0] > 40) ring[k].push(v / z[k]); });
			}
		}
		/* 물체 하나를 정해 두고, 틀린 곳의 한가운데를 하나씩 더 찍는다. 모자란 곳이 넓으면 넣을 점, 넘친 곳이 넓으면 뺄 점 */
		const whole = [...size].filter(([o, c]) => c >= 150 && [...bit].filter(([q, v]) => q >> 8 === o && v >= 20).length > 1).map(([o]) => o);
		if (name === 'test' && whole.length) {
			const o = whole[pick.int(whole.length)], goal = maps.inst.map((v) => Number(v === o)), add = [deep(goal)], cut: [number, number][] = [];
			for (let c = 0; c < 5; c++) {
				const r = sam.ask(read, { add, cut, box: null }), p = r.prob[r.best], miss = goal.map((v, k) => Number(v && !(p[k] > 0.5))), over = goal.map((v, k) => Number(!v && p[k] > 0.5)), a = miss.reduce((x, y) => x + y, 0), b = over.reduce((x, y) => x + y, 0);
				clicks.top[c].push(overlap(p, goal)); clicks.any[c].push(Math.max(...[0, 1, 2].map((k) => overlap(r.prob[k], goal))));
				if (!a && !b) { for (let d = c + 1; d < 5; d++) { clicks.top[d].push(1); clicks.any[d].push(1); } break; }
				if (a >= b) add.push(deep(miss)); else cut.push(deep(over));
			}
		}
		if (i % 100 === 99) console.log(name, i + 1);
	}
	return rows;
}
const sum = (rows: ReturnType<typeof run>) => { const amb = rows.filter((v) => v.amb); return { asks: rows.length, iou: [0, 1, 2].map((k) => r4(mean(rows.map((v) => v.iou[k])))), best: r4(mean(rows.map((v) => v.best))), single: r4(mean(rows.map((v) => v.single))), low: r4(mean(rows.map((v) => Number(v.best < 0.5)))), /** 부분과 물체가 다른 곳만 */ amb: { asks: amb.length, best: r4(mean(amb.map((v) => v.best))), single: r4(mean(amb.map((v) => v.single))) } }; };
const known = run('test'), all = run('new'), fresh = all.filter((v) => v.fresh >= 0);
const out = { pictures: n, known: sum(known), all: sum(all), fresh: { ...sum(fresh), by: Array.from({ length: 8 }, (_, k) => r4(mean(fresh.filter((v) => v.fresh === k).map((v) => v.iou[1])))) }, clicks: { asks: clicks.top[0].length, top: clicks.top.map((v) => r4(mean(v))), any: clicks.any.map((v) => r4(mean(v))) }, ring: ring.map((v) => r4(mean(v))) };
console.log(JSON.stringify(out));
writeFileSync(new URL('../../src/sims/sam/rates.ts', import.meta.url), `/*
  tools/train/scene_sam_rates.mts 가 쟀다. 손으로 고치지 않는다.
    known   학습에 없던 운동장 그림 ${n}장에서 물체의 부분마다 한가운데를 한 번씩 찍은 결과. iou 는 작은 답, 중간 답, 큰 답이 저마다의 정답과 겹친 비율의 평균
            best 는 점수가 가장 높은 답, single 은 한 장만 내도록 배운 답이 세 정답 가운데 가장 가까운 것과 겹친 비율. amb 는 부분과 물체가 다른 곳만 추린 것
            low 는 점수가 가장 높은 답이 어느 정답과도 절반(0.5)을 넘게 겹치지 못한 비율
    fresh   배운 적 없는 물건이 하나씩 든 그림 ${n}장에서 그 물건만. by 는 물건마다 중간 답의 겹친 비율 (things.ts 의 NEW 차례)
    clicks  물체 하나를 정해 두고 틀린 곳의 한가운데를 1…5번 찍을 때, 점수가 가장 높은 답(top)과 셋 가운데 가장 맞는 답(any)의 겹친 비율
    ring    한 장만 내는 답이 준 확률의 평균: 세 정답 모두에 든 자리, 둘에만 든 자리, 하나에만 든 자리
    spots   스스로 매긴 점수와 실제로 겹친 비율
*/
export const RATES = ${JSON.stringify(out)};
export const SPOTS: readonly (readonly [number, number])[] = ${JSON.stringify(spots)};
`);
