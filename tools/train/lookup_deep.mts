/* 벡터 검색(HNSW) 쪽에 싣는 숫자를 잰다. 계산은 모두 src/sims/hnsw/algo.ts 그대로다.
     node --experimental-transform-types tools/train/lookup_deep.mts            # 물음 200개를 후보 1–16개로 찾은 결과 → src/sims/hnsw/measured.json
     node --experimental-transform-types tools/train/lookup_deep.mts 1000000    # 평면에 고르게 뿌린 점이 이만큼일 때 재 본 점의 수를 찍어 본다 (백만 개는 몇 분 걸린다) */
import fs from 'node:fs';
import { build, find, gap, measure, scan } from '../../src/sims/hnsw/algo.ts';
import { rng } from '../../src/kit/rng.ts';
const at = (p: string) => new URL('../../' + p, import.meta.url), many = Number(process.argv[2] ?? 0);
if (many) {
	const r = rng(1), x = new Float32Array(many * 2), t0 = performance.now();
	for (let i = 0; i < many; i++) { x[2 * i] = r.next() * 1.75; x[2 * i + 1] = r.next(); }
	const net = build({ n: many, dim: 2, x }, rng(7), 8, 60), t1 = performance.now(), asks = Array.from({ length: 300 }, () => [r.next() * 1.75, r.next()]), best = asks.map((q) => scan(net.pts, q).d);
	for (const flat of [false, true]) for (const ef of [1, 2, 4]) { let hit = 0, cost = 0, hops = 0; asks.forEach((q, k) => { const f = find(net, q, ef, flat); cost += f.seen.length; hops += f.hops.length; if (gap(net.pts, f.near[0], q) <= best[k]) hit++; }); console.log(many, flat ? '맨 아래층만' : '여러 층', '후보', ef, '찾음', (hit / 3).toFixed(1) + '%', '재 본 점', (cost / 300).toFixed(1), '걸음', (hops / 300).toFixed(1)); }
	console.log('층', net.links.map((l) => Object.keys(l).length).join(), '만드는 데', ((t1 - t0) / 1000).toFixed(0) + '초', '메모리', (process.memoryUsage().rss / 1e6).toFixed(0) + 'MB');
} else {
	const f = JSON.parse(fs.readFileSync(at('src/sims/hnsw/notes.json'), 'utf8')), n = 1000, u = Buffer.from(f.xy, 'base64'), xy = Array.from({ length: u.length / 2 }, (_, i) => (u.readInt16LE(i * 2) / 32000) * 1.75), v = new Int8Array(fs.readFileSync(at('tests/fixtures/notes-128.bin'))), D = v.length / 1200;
	const efs = Array.from({ length: 16 }, (_, i) => i + 1), out: Record<string, unknown> = {};
	/* 첫 화면이 바로 뜨도록 지도의 그물은 만들어 둔 것을 싣는다: 점마다 층의 수, 층마다 이웃의 수와 번호. 다시 만들어도 같은지는 시험이 본다 */
	const g = build({ n, dim: 2, x: Float64Array.from(xy.slice(0, 2 * n)) }, rng(7), 8, 60), pack: number[] = [];
	for (let i = 0; i < n; i++) for (let c = 0; c <= g.level[i]; c++) pack.push(g.links[c][i].length, ...g.links[c][i]);
	out.net = { entry: g.entry, level: g.level.join(''), links: Buffer.from(Uint16Array.from(pack).buffer).toString('base64') };
	/* 평면에 고르게 뿌린 점이 10의 3·4·5·6제곱 개일 때 재 본 점의 수(물음 300개 평균, 후보 4개). 이 파일에 점의 수를 주고 재어 옮겨 적었다 */
	out.grow = { tall: [36.2, 45.9, 56.5, 67.2], flat: [70.5, 154, 444.9, 1468.6] };
	for (const [name, dim, all] of [['map', 2, xy], ['vec', D, v]] as const) {
		const net = build({ n, dim, x: all.slice(0, n * dim) }, rng(7), 8, 60), asks = Array.from({ length: 200 }, (_, i) => Array.from(all.slice((n + i) * dim, (n + i + 1) * dim)));
		for (const flat of [false, true]) { const s = measure(net, asks, efs, flat); out[name + (flat ? 'Flat' : '')] = { miss: s.map((q) => q.miss), cost: s.map((q) => +q.cost.toFixed(1)) }; console.log(name, flat ? '맨 아래층만' : '여러 층', s.map((q) => `${q.ef}:${(q.hit * 100).toFixed(1)}/${q.cost.toFixed(0)}`).join('  ')); }
	}
	fs.writeFileSync(at('src/sims/hnsw/measured.json'), JSON.stringify(out)); console.log((fs.statSync(at('src/sims/hnsw/measured.json')).size / 1024).toFixed(0), 'KB');
}
