/*
  희소 오토인코더의 칸에 이름을 붙이고, 이름이 얼마나 맞는지와 칸을 억지로 켰을 때의 결과를 잰다. 화면과 똑같은 코드(src/sims/sae/algo.ts)로 센다.
  먼저 story_sae.py 의 learn, export, same, rows 를 돌린다. SAE_OUT 에 test.json(안 배운 이야기 3,000편)이 있어야 한다.
    SAE_OUT=… node --experimental-transform-types --no-warnings tools/train/sae_rates.mts read       # 이야기를 읽어 켜진 자리를 lit.json 에
    SAE_OUT=… node --experimental-transform-types --no-warnings tools/train/sae_rates.mts names      # 이름 → names.ts, 그래프 자료 → measured.ts
    SAE_OUT=… node --experimental-transform-types --no-warnings tools/train/sae_rates.mts first 523 168 264 323 59 1     # 첫 화면과 해 보기에 쓸 칸, 예상하기의 숫자 → first.ts
    SAE_OUT=… node --experimental-transform-types --no-warnings tools/train/sae_rates.mts sweep      # 낱말 이름이 붙은 칸을 모두 켜고 20편씩
    SAE_OUT=… node --experimental-transform-types --no-warnings tools/train/sae_rates.mts push 5 100 200       # 5번 칸을 가장 센 만큼(100%), 두 배(200%)로 켜고 200편씩
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const HERE = new URL('../../src/', import.meta.url), A = await import(new URL('sims/sae/algo.ts', HERE).href), W = await import(new URL('worlds/story/model.ts', HERE).href);
const OUT = process.env.SAE_OUT ?? '.', [job, ...rest] = process.argv.slice(2), sae = await A.loadSae(), gpt = await W.loadGpt();
type Row = [plot: string, ids: number[]];
const file = (f: string) => JSON.parse(fs.readFileSync(`${OUT}/${f}`, 'utf8'));

if (job === 'read') {
	/* 칸마다 켜진 자리, 원래 숫자 80개는 양쪽 끝의 센 자리 300곳씩만 남긴다 */
	const rows: Row[] = file('test.json'), lit: [number, number, number][][] = Array.from({ length: sae.m }, () => []), raw: [number, number, number][][] = Array.from({ length: 160 }, () => []);
	let n = 0, on = 0, e = 0, u = 0; const many: number[] = [];
	rows.forEach(([, ids], story) => {
		const r = A.read(gpt, sae, ids);
		for (let t = 1; t < ids.length - 1; t++) {
			n++; on += r.lit[t].length; many[r.lit[t].length] = (many[r.lit[t].length] ?? 0) + 1;
			for (const { cell, z } of r.lit[t]) lit[cell].push([story, t, Math.round(z * 100) / 100]);
			for (let i = 0; i < 80; i++) { const v = r.x[t * 80 + i] - sae.b[i]; u += v * v; raw[i].push([story, t, v]); raw[80 + i].push([story, t, -v]); }
			const y = A.restore(sae, r.lit[t]); for (let i = 0; i < 80; i++) e += (r.x[t * 80 + i] - y[i]) ** 2;
		}
		if (story % 100 === 99) { raw.forEach((a, i) => { raw[i] = a.sort((p, q) => q[2] - p[2]).slice(0, 300); }); if (story % 500 === 499) console.log(story + 1); }
	});
	fs.writeFileSync(`${OUT}/lit.json`, JSON.stringify({ n, on, lost: e / u, many: Array.from(many, (v) => v ?? 0), lit, raw }));
	console.log('조각', n, '평균 켜진 칸', on / n, '되살리지 못한 몫', e / u, '켜진 칸의 수마다', many.join(' '));
}

/** 한 자리에서 참인 이름들. algo.ts 의 fits 가 참이라고 할 것을 모두 적는다 */
function facts(ids: readonly number[], t: number, plot: string): string[] {
	const seen = new Set(ids.slice(1, t + 1)), nx = ids[t + 1], f = [`now ${W.VOCAB[ids[t]]}`, `now *${W.kindOf(ids[t])}`, `plot ${plot}`];
	if (nx === W.EOS) f.push('end'); else f.push(`next ${W.VOCAB[nx]}`, `next *${W.kindOf(nx)}`);
	if (t > 1) f.push(`prev ${W.VOCAB[ids[t - 1]]}`, `prev *${W.kindOf(ids[t - 1])}`);
	if (nx !== W.EOS && W.kindOf(nx) === '이름' && seen.has(nx)) f.push('again');
	if (t === 1) f.push('first');
	if (!seen.has(W.idOf('.', true))) f.push('open');
	for (const k of seen) f.push(`seen ${W.VOCAB[k]}`);
	return f;
}
/** 비슷하게 맞으면 쉬운 이름을 고른다 */
const COST: Record<string, number> = { now: 0, 'now*': 0.02, end: 0, first: 0, open: 0.08, again: 0.03, next: 0.03, 'next*': 0.05, prev: 0.05, 'prev*': 0.06, seen: 0.05, plot: 0.08 };
const cost = (f: string) => COST[f.split(' ')[0] + (f.includes(' *') ? '*' : '')];

if (job === 'names') {
	const rows: Row[] = file('test.json'), { lit, raw, n } = file('lit.json') as { n: number; lit: [number, number, number][][]; raw: [number, number, number][][] }, all = new Map<string, number>();
	const count = (a: readonly [number, number, number][]) => { const m = new Map<string, number>(); for (const [s, t] of a) for (const f of facts(rows[s][1], t, rows[s][0])) m.set(f, (m.get(f) ?? 0) + 1); return m; };
	rows.forEach(([plot, ids]) => { for (let t = 1; t < ids.length - 1; t++) for (const f of facts(ids, t, plot)) all.set(f, (all.get(f) ?? 0) + 1); });
	/* 짝수 번째 이야기에서 가장 잘 맞는 이름을 고르고, 홀수 번째 이야기에서 얼마나 맞는지 잰다. 어디서나 자주 참인 것(전체의 10–20%)은 그보다 드문 이름이 맞지 않을 때만, 열에 아홉이 맞아야 쓴다 */
	const half = (a: [number, number, number][], k: number) => a.filter(([s]) => s % 2 === k);
	const judge = (spots: [number, number, number][], strong: [number, number, number][]) => {
		const [sa, odd, wa] = [half(strong, 0), half(strong, 1), half(spots, 0)], sb = odd.length < 5 ? strong : odd, cs = count(sa), cw = count(wa); // 아주 드물게 켜지는 칸 하나둘은 나머지 절반에 자리가 거의 없어 모두에서 잰다
		const score = (f: string) => cs.get(f)! / sa.length + 0.3 * (cw.get(f)! / wa.length) + 0.1 * Math.min(1, (2 * cw.get(f)!) / all.get(f)!) - cost(f);
		const pick = (lo: number, hi: number) => [...cs.keys()].filter((f) => all.get(f)! >= lo * n && all.get(f)! < hi * n).sort((p, q) => score(q) - score(p));
		const right = (a: [number, number, number][], f: string) => { const N = A.named(f); return a.filter(([s, t]) => A.fits(N, rows[s][1], t, rows[s][0])).length; }, rate = (f: string) => right(sb, f) / sb.length;
		const rare = pick(0, 0.1), often = pick(0.1, 0.2)[0], top = rate(rare[0]) < 0.8 && often && rate(often) >= 0.9 ? often : rare[0];
		const weak = half(spots.filter((q) => !strong.includes(q)), 1);
		return { top, hit: [right(odd, top), odd.length, right(weak, top), weak.length], others: rare.slice(1, 4), strong: rate(top), all: right(spots, top) / spots.length, cover: right(spots, top) / all.get(top)!, n: spots.length, ns: strong.length };
	};
	const { STORIES } = await import(new URL('worlds/story/corpus.ts', HERE).href), most = lit.map((a) => Math.max(...a.map((s) => s[2])));
	const cells = lit.map((a, j) => ({ ...judge(a, a.filter((s) => s[2] >= most[j] / 2)), max: most[j] }));
	/* 가장 센 값은 화면에 나오는 이야기 200편까지 넣어 잰다 */
	for (const s of STORIES) for (const a of A.read(gpt, sae, A.page(s.text)).lit) for (const { cell, z } of a) most[cell] = Math.max(most[cell], z);
	/* 원래 숫자는 켜지고 꺼지는 것이 없으니, 칸의 센 자리 수(가운데값)만큼 가장 치우친 자리를 모은다 */
	const g = cells.map((c) => c.ns).sort((p, q) => p - q)[320], ends = raw.map((a) => judge(a.slice(0, g), a.slice(0, g)));
	const tag = (c: { strong: number; top: string }) => (c.strong >= 0.8 ? '' : '?') + c.top, names = cells.map(tag);
	/* 잘 맞는 것부터 늘어놓고 1%마다 하나씩 남긴다 (그래프용) */
	const curve = (a: number[]) => { a.sort((p, q) => q - p); return Array.from({ length: 101 }, (_, i) => Math.round(1000 * a[Math.round((i * (a.length - 1)) / 100)]) / 10); };
	fs.writeFileSync(`${OUT}/names.txt`, cells.map((c, j) => `${j}\t${A.call(A.label(names[j]))}\t센 ${c.ns} ${(100 * c.strong).toFixed(0)}%\t모두 ${c.n} ${(100 * c.all).toFixed(0)}%\t덮음 ${(100 * c.cover).toFixed(0)}%\t최고 ${c.max.toFixed(1)}\t[${c.top}] ${c.others.join(' | ')}`).join('\n'));
	fs.writeFileSync(new URL('sims/sae/names.ts', HERE), `/*
  tools/train/sae_rates.mts names 가 만든 파일. 칸마다 켜진 자리를 모아 놓고 가장 잘 맞는 이름을 골라 붙였다. 적는 법은 algo.ts 의 Name 에 있다.
  안 배운 이야기 3,000편의 절반에서 고르고 나머지 절반에서 쟀다. 센 자리(가장 셀 때의 절반이 넘는 자리)의 열에 여덟이 맞지 않으면 앞에 물음표를 달았다. 화면에는 ‘이름 없음’으로 나온다
*/
export const NAMES: readonly string[] = ${JSON.stringify(names)};
/** 원래 숫자 80개의 양쪽 끝. 앞의 80개는 평소보다 큰 쪽, 뒤의 80개는 작은 쪽 */
export const RAW: readonly string[] = ${JSON.stringify(ends.map(tag))};
/** 칸마다 안 배운 3,000편과 화면의 200편을 읽을 때 가장 세게 켜진 값 */
export const MOST: readonly number[] = ${JSON.stringify(most.map((v) => Math.round(v * 10) / 10))};
`);
	fs.writeFileSync(new URL('sims/sae/measured.ts', HERE), `/* tools/train/sae_rates.mts names 가 만든 파일. 칸(또는 원래 숫자의 한쪽 끝)마다 센 자리 가운데 이름과 맞는 비율(%)을, 잘 맞는 것부터 늘어놓고 1%마다 하나씩 남겼다. 원래 숫자는 칸의 센 자리 수(가운데값)만큼 가장 치우친 ${g}곳에서 쟀다 */
export const FIT = ${JSON.stringify({ cells: curve(cells.map((c) => c.strong)), raw: curve(ends.map((c) => c.strong)) })} as const;
/** story_sae.py 가 안 배운 이야기 1,000편에서 잰 것. 다음 조각을 틀린 정도: [원래, 되살린 숫자로 갈아 끼웠을 때], 되살리지 못한 몫, 조각마다 켜진 칸의 평균 */
export const LOSS = ${JSON.stringify((file('judge.json') as { loss: number[] }).loss.slice(0, 2))} as const, LOST = ${file('judge.json').lost}, LIT = ${file('judge.json').lit};
/** 시드를 바꾸어 다시 배웠을 때 거의 같은 방향의 화살표(cos 0.9 넘음)가 또 나온 칸의 비율, 두 번 */
export const AGAIN = ${JSON.stringify(file('same.json'))} as const;
/** 이름을 붙인 칸들이 이름과 맞은 비율: [센 자리, 그보다 약한 자리]. 이름을 고를 때 쓰지 않은 절반에서 쟀다 */
export const HIT = ${JSON.stringify(((h) => [h[0] / h[1], h[2] / h[3]].map((v) => Math.round(1000 * v) / 1000))(cells.filter((c) => c.strong >= 0.8).reduce((s, c) => s.map((v, i) => v + c.hit[i]), [0, 0, 0, 0])))} as const;
/** 이름을 붙인 수 */
export const NAMED = ${JSON.stringify({ cells: cells.filter((c) => c.strong >= 0.8).length, raw: ends.filter((c) => c.strong >= 0.8).length })} as const;
`);
	const by = (w: string) => names.filter((s) => s.split(' ')[0] === w).length;
	console.log('센 자리 수의 가운데값', g, '이름 붙은 칸', names.filter((s) => s[0] !== '?').length, '원래 숫자의 끝 가운데 이름 붙은 것', ends.filter((c) => c.strong >= 0.8).length, '/ 160', Object.fromEntries(['now', 'prev', 'next', 'seen', 'plot', 'again', 'first', 'open', 'end'].map((w) => [w, by(w)])), '별표', names.filter((s) => s[0] !== '?' && s.includes('*')).length);
	console.log('원래 숫자', ends.map((c, i) => [c.strong, `${i % 80}${i < 80 ? '+' : '−'} ${c.top}`] as const).sort((p, q) => q[0] - p[0]).slice(0, 6).map(([v, s]) => `${s} ${(100 * v).toFixed(0)}%`).join(', '));
}

/** 조각 하나를 잇달아 두 번 쓴 이야기인가 */
const stutter = (ids: number[]) => ids.some((k, i) => i > 1 && k === ids[i - 1]);

if (job === 'push') {
	/* 칸 하나를 세기를 바꾸어 가며 켜고 200편씩 쓴다: 이름에 나온 낱말이 든 이야기의 수, 같은 조각을 잇달아 쓴 이야기의 수, 가장 많이 늘어난 조각 */
	const { NAMES, MOST: top } = await import(new URL('sims/sae/names.ts', HERE).href), N = 200, base: number[][] = Array.from({ length: N }, (_, i) => A.write(gpt, sae, i + 1)), bp = A.pages(base);
	const [cell, ...pcts] = rest.map(Number), nm = A.label(NAMES[cell]).name, k = nm ? W.VOCAB.indexOf(nm.what) : -1;
	console.log(`${cell} ${NAMES[cell]} 최고 ${top[cell]}: 그대로 ${k < 0 ? '–' : bp[k]}, 되풀이 ${base.filter(stutter).length}`);
	for (const v of pcts) { const made = base.map((_, i) => A.write(gpt, sae, i + 1, { cell, to: (top[cell] * v) / 100 })), mp = A.pages(made), up = [...mp].map((c, i) => [c - bp[i], i]).sort((p, q) => q[0] - p[0]).slice(0, 5); console.log(`  ${v}%: ${k < 0 ? '–' : mp[k]}, 되풀이 ${made.filter(stutter).length}, 늘어난 말 ${up.map(([, i]) => `${W.piece(i)} ${bp[i]}→${mp[i]}`).join(' ')}\n     ${W.decode(made[0])}\n     ${W.decode(made[1])}`); }
}
if (job === 'sweep') {
	/* 이름에 낱말이 하나 있는 칸을 모두 가장 센 만큼 켜고 20편씩 써서, 그 낱말이 든 이야기가 몇 편인지 센다 */
	const { NAMES, MOST: top } = await import(new URL('sims/sae/names.ts', HERE).href), N = 20, base: number[][] = Array.from({ length: N }, (_, i) => A.write(gpt, sae, i + 1)), bp = A.pages(base), out: string[] = [], sum: Record<string, number[]> = {};
	(NAMES as string[]).forEach((s, cell) => { const nm = s[0] === '?' ? null : A.named(s), k = nm && nm.what[0] !== '*' && ['now', 'seen'].includes(nm.where) && !nm.what.startsWith('##') ? W.VOCAB.indexOf(nm.what) : -1; if (k < 0 || bp[k] > 5) return; const made = base.map((_, i) => A.write(gpt, sae, i + 1, { cell, to: top[cell] })), c = A.pages(made)[k]; (sum[nm!.where] ??= []).push(c); out.push(`${cell}\t${s}\t${bp[k]} → ${c}\t되풀이 ${made.filter(stutter).length}`); });
	fs.writeFileSync(`${OUT}/sweep.txt`, out.join('\n')); for (const [w, a] of Object.entries(sum)) console.log(w, '칸', a.length, '절반 넘는 이야기에 나온 칸', a.filter((c) => c >= 10).length, '가운데값', a.sort((p, q) => p - q)[a.length >> 1]);
}

if (job === 'first') {
	/* 첫 화면과 해 보기에서 쓸 칸. rest 로 준다: ‘비’, ‘앞에 비’, ‘밤’, 이름 없는 칸, 원래 숫자, 그 부호 */
	const { STORIES } = await import(new URL('worlds/story/corpus.ts', HERE).href), { MOST } = await import(new URL('sims/sae/names.ts', HERE).href), [rain, wet, night, blank, raw, sign] = rest.map(Number), shelf = new A.Shelf(sae), r1 = (v: number) => Math.round(v * 10) / 10;
	for (const s of STORIES) shelf.add(A.read(gpt, sae, A.page(s.text)));
	const story = 0, ids = shelf.reads[story].ids as number[], at = ids.indexOf(W.idOf('비')), v = A.view(sae, shelf.reads[story]);
	const first = { story, at, cell: rain, lit: v.lit.map((a: { cell: number; z: number }[]) => a.map((l) => [l.cell, r1(l.z)])), dim: v.dim, lost: v.lost.map((x: number) => Math.round(x * 1000) / 1000), spots: shelf.of(rain).map((s: { story: number; at: number; z: number }) => [s.story, s.at, r1(s.z)]) };
	const N = 200, base: number[][] = Array.from({ length: N }, (_, i) => A.write(gpt, sae, i + 1)), has = (a: number[][], w: string) => a.filter((ids) => ids.includes(W.idOf(w))).length;
	const pushed = (cell: number, w: string) => { const made = base.map((_, i) => A.write(gpt, sae, i + 1, { cell, to: MOST[cell] })); return { base: has(base, w), made: has(made, w), twice: made.filter(stutter).length }; };
	fs.writeFileSync(new URL('sims/sae/first.ts', HERE), `/* tools/train/sae_rates.mts first 가 만든 파일. tests/sae.test.ts 가 모델이 계산한 것과 같은지 견준다 */
type Lits = readonly (readonly (readonly [cell: number, z: number])[])[];
/** 모델을 받기 전에 먼저 보일 화면: 이야기 번호, 고른 자리, 고른 칸, 자리마다 켜진 칸, 원래 숫자의 크기, 되살리지 못한 몫, 고른 칸이 이야기 200편에서 켜진 자리 [이야기, 자리, 세기] */
export const FIRST: { story: number; at: number; cell: number; lit: Lits; dim: readonly string[]; lost: readonly number[]; spots: readonly (readonly [number, number, number])[] } = ${JSON.stringify(first)};
/** 해 보기에서 고르는 칸과 원래 숫자 */
export const CELL = ${JSON.stringify({ rain, wet, night, blank, raw: { i: raw, sign } })} as const;
/** 칸을 가장 센 만큼 켜고 이야기 ${N}편을 썼을 때: ‘비’가 나온 이야기가 그대로 쓸 때 base 편, 켰을 때 made 편, 켰을 때 같은 조각을 잇달아 쓴 글 twice 편 */
export const PUSHED = ${JSON.stringify({ n: N, rain: pushed(rain, '비'), wet: pushed(wet, '비') })} as const;
`);
	console.log('첫 화면', first.spots.length, '곳', JSON.stringify(first.lit[at]), fs.readFileSync(new URL('sims/sae/first.ts', HERE), 'utf8').split('PUSHED')[1]);
}
