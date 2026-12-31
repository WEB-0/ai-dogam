/* 메시지 패싱 신경망(src/sims/mpnn)을 쪽지 횟수마다 따로 학습해 src/sims/mpnn/weights.ts 를 적는다.
     node --experimental-strip-types tools/train/mpnn.mts check            기울기를 수치 미분과 견준다
     node --experimental-strip-types tools/train/mpnn.mts run <폴더> <T> [씨앗 수]   T번짜리를 씨앗마다 학습해 <폴더>/T.json 에 적는다(있으면 이어서)
     node --experimental-strip-types tools/train/mpnn.mts few <폴더>        분자 40개로만 학습하면 어떻게 되는지 센다
     node --experimental-strip-types tools/train/mpnn.mts write <폴더>      성적이 평균에 가장 가까운 씨앗의 가중치를 파일로 적고, 씨앗 모두의 평균을 보여 준다
   같은 이웃을 가진 원자는 숫자가 똑같다. 그래서 깊이마다 서로 다른 이웃만 모아 한 번씩 계산한다. 원자마다 계산한 것과 결과가 정확히 같고 열 배쯤 빠르다. */
import fs from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { MOST, parse, read, WIDTH as D, type Mol, type Net } from '../../src/sims/mpnn/algo.ts';
import { TAUGHT, UNSEEN } from '../../src/sims/mpnn/molecules.ts';

type Counts = [Int32Array, Int32Array, Float64Array];
interface Stack { N: number; y: Float64Array; layers: { n: number; own: Int32Array; e: Counts[] }[]; last: Counts }
const pack = (a: number[][]): Counts => [Int32Array.from(a[0]), Int32Array.from(a[1]), Float64Array.from(a[2])], tally = (v: number[]) => { const m = new Map<number, number>(); for (const c of v) m.set(c, (m.get(c) ?? 0) + 1); return m; };
function stack(mols: Mol[], y: readonly number[], T: number): Stack {
	let kind = mols.map((m) => m.el.slice()); const layers: Stack['layers'] = [], BIG = 1e6;
	for (let t = 1; t <= T; t++) {
		const ids = new Map<string, number>(), own: number[] = [], e = [0, 1, 2].map(() => [[], [], []] as number[][]);
		kind = mols.map((m, g) => m.near.map((nb, v) => {
			const parts = nb.map(([k, w]) => k * BIG + kind[g][w]).sort((a, b) => a - b), key = kind[g][v] + ':' + parts.join(); let i = ids.get(key);
			if (i === undefined) { i = ids.size; ids.set(key, i); own.push(kind[g][v]); for (const [p, c] of tally(parts)) [i, p % BIG, c].forEach((x, q) => e[Math.floor(p / BIG)][q].push(x)); }
			return i;
		}));
		layers.push({ n: ids.size, own: Int32Array.from(own), e: e.map(pack) });
	}
	const last: number[][] = [[], [], []]; kind.forEach((row, g) => { for (const [c, w] of tally(row)) { last[0].push(g); last[1].push(c); last[2].push(w); } });
	return { N: mols.length, y: Float64Array.from(y), layers, last: pack(last) };
}
class Trainer {
	P: Float64Array[]; G: Float64Array[]; T: number;
	constructor(T: number, seed: number) {
		const r = rng(seed), rn = (n: number, s: number) => Float64Array.from({ length: n }, () => r.normal(0, s)), emb = rn(3 * D, 0.5).map(Math.abs), W = rn(D * D, 0.1), A = rn(3 * D * D, 0.4 / Math.sqrt(D));
		for (let i = 0; i < D; i++) W[i * D + i] += 0.5;
		this.T = T; this.P = [emb, W, A, new Float64Array(D).fill(0.1), rn(D, 0.4).map(Math.abs)]; this.G = this.P.map((p) => new Float64Array(p.length));
	}
	net = (): Net => { const [emb, W, A, b, r] = this.P; return { emb, W, A, b, r }; };
	/** 틀린 정도(100도를 1로 친 제곱 오차의 평균)와 기울기 */
	slope(s: Stack): number {
		const { T, P: [emb, W, A, b, r], G: [gE, gW, gA, gb, gr] } = this, H = [emb], M: Float64Array[][] = [[]]; for (const g of this.G) g.fill(0);
		for (let t = 1; t <= T; t++) {
			const L = s.layers[t - 1], h = H[t - 1], out = new Float64Array(L.n * D);
			for (let i = 0; i < L.n; i++) { const o = L.own[i] * D; for (let q = 0; q < D; q++) out[i * D + q] = b[q]; for (let p = 0; p < D; p++) { const v = h[o + p]; if (v) for (let q = 0; q < D; q++) out[i * D + q] += v * W[p * D + q]; } }
			M.push(L.e.map(([I, J, N], k) => { const m = new Float64Array(L.n * D); for (let e = 0; e < I.length; e++) for (let p = 0; p < D; p++) m[I[e] * D + p] += N[e] * h[J[e] * D + p]; if (I.length) for (let i = 0; i < L.n; i++) for (let p = 0; p < D; p++) { const v = m[i * D + p]; if (v) for (let q = 0; q < D; q++) out[i * D + q] += v * A[(k * D + p) * D + q]; } return m; }));
			H.push(out.map((v) => (v > 0 ? v : 0)));
		}
		const [g, c, w] = s.last, h = H[T], n = h.length / D, S = new Float64Array(s.N), score = new Float64Array(n), q0 = new Float64Array(n), dH = H.map((x) => new Float64Array(x.length)); let loss = 0;
		for (let i = 0; i < n; i++) for (let p = 0; p < D; p++) score[i] += h[i * D + p] * r[p]; for (let i = 0; i < g.length; i++) S[g[i]] += w[i] * score[c[i]];
		const d = S.map((v, i) => { const x = Math.sqrt(Math.max(v, 0.25)), e = x - (s.y[i] + 273.15) / 100; loss += (e * e) / s.N; return (2 * e * 0.5) / x / s.N; });
		for (let i = 0; i < g.length; i++) q0[c[i]] += w[i] * d[g[i]]; for (let i = 0; i < n; i++) for (let p = 0; p < D; p++) { gr[p] += q0[i] * h[i * D + p]; dH[T][i * D + p] += q0[i] * r[p]; }
		for (let t = T; t; t--) {
			const L = s.layers[t - 1], x = H[t - 1], out = H[t], dl = dH[t], back = dH[t - 1]; for (let i = 0; i < dl.length; i++) if (!out[i]) dl[i] = 0;
			for (let i = 0; i < L.n; i++) { const o = L.own[i] * D; for (let q = 0; q < D; q++) { const v = dl[i * D + q]; if (v) { gb[q] += v; for (let p = 0; p < D; p++) { gW[p * D + q] += v * x[o + p]; back[o + p] += v * W[p * D + q]; } } } }
			L.e.forEach(([I, J, N], k) => { if (!I.length) return; const m = M[t][k], u = new Float64Array(L.n * D); for (let i = 0; i < L.n; i++) for (let q = 0; q < D; q++) { const v = dl[i * D + q]; if (v) for (let p = 0; p < D; p++) { const z = (k * D + p) * D + q; gA[z] += v * m[i * D + p]; u[i * D + p] += v * A[z]; } } for (let e = 0; e < I.length; e++) for (let p = 0; p < D; p++) back[J[e] * D + p] += N[e] * u[I[e] * D + p]; });
		}
		gE.set(dH[0]); return loss;
	}
}
const STEPS = 3000, RATE = 0.02;
/** Adam. 처음 5%는 천천히 올리고 끝까지 코사인으로 줄인다. 점수가 0 이상이 되게 r 은(쪽지가 0번이면 처음 숫자도) 0 아래로 내려가지 않게 한다 */
function train(s: Stack, T: number, seed: number): Net {
	const n = new Trainer(T, seed), m = n.P.map((p) => new Float64Array(p.length)), v = n.P.map((p) => new Float64Array(p.length)); let c1 = 1, c2 = 1;
	for (let i = 0; i < STEPS; i++) {
		n.slope(s); const lr = RATE * (i < 0.05 * STEPS ? i / (0.05 * STEPS) : 0.5 * (1 + Math.cos((Math.PI * (i / STEPS - 0.05)) / 0.95))), clip = Math.min(1, 1 / Math.sqrt(n.G.reduce((a, g) => a + g.reduce((x, y) => x + y * y, 0), 1e-12))); c1 *= 0.9; c2 *= 0.999;
		n.P.forEach((p, l) => { for (let k = 0; k < p.length; k++) { const x = n.G[l][k] * clip; m[l][k] = 0.9 * m[l][k] + 0.1 * x; v[l][k] = 0.999 * v[l][k] + 0.001 * x * x; p[k] -= (lr * (m[l][k] / (1 - c1))) / (Math.sqrt(v[l][k] / (1 - c2)) + 1e-8); if ((l === 4 || (!l && !T)) && p[k] < 0) p[k] = 0; } });
	}
	const cut = (a: Float64Array) => Array.from(a, (x) => Math.round(x * 1e4) / 1e4); const [emb, W, A, b, r] = n.P.map(cut); return { emb, W, A, b, r };
}
const taught = TAUGHT.map(([s]) => parse(s)), unseen = UNSEEN.map(([s]) => parse(s)), miss = (net: Net, mols: Mol[], y: readonly (readonly [string, number])[], T: number) => mols.reduce((s, m, i) => s + Math.abs(read(net, m, T).temp - y[i][1]), 0) / mols.length, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const [mode, dir, a, b] = process.argv.slice(2);
if (mode === 'check') for (const T of [0, 1, 3]) {
	const s = stack(taught.slice(0, 30), TAUGHT.slice(0, 30).map((v) => v[1]), T), n = new Trainer(T, 3); n.slope(s); const g = n.G.map((x) => x.slice()); let bad = 0;
	n.P.forEach((p, l) => { for (let i = 0; i < p.length; i++) { const v = p[i], e = 1e-6; p[i] = v + e; const up = n.slope(s); p[i] = v - e; const down = n.slope(s); p[i] = v; bad = Math.max(bad, Math.abs((up - down) / 2 / e - g[l][i])); } });
	n.slope(s); const net = n.net(), sum = taught.slice(0, 30).reduce((x, m, i) => x + (Math.sqrt(Math.max(read(net, m, T).sum, 0.25)) - (TAUGHT[i][1] + 273.15) / 100) ** 2 / 30, 0); console.log(`T${T} 수치 미분과의 가장 큰 차이 ${bad.toExponential(1)}, 화면의 계산과 틀린 정도의 차이 ${Math.abs(sum - n.slope(s)).toExponential(1)}`);
} else if (mode === 'run') {
	const T = Number(a), s = stack(taught, TAUGHT.map((v) => v[1]), T), file = `${dir}/${T}.json`, runs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
	for (let seed = runs.length + 1; seed <= Number(b ?? 10); seed++) {
		const net = train(s, T, seed), of = (m: string) => Math.round(read(net, parse(m), T).temp); runs.push({ seed, taught: miss(net, taught, TAUGHT, T), unseen: miss(net, unseen, UNSEEN, T), net }); fs.writeFileSync(file, JSON.stringify(runs));
		console.log(`T${T} 씨앗 ${seed} 학습한 분자 ${runs.at(-1).taught.toFixed(2)} 처음 보는 분자 ${runs.at(-1).unseen.toFixed(2)}  CCO ${of('CCO')} COC ${of('COC')} CCCO ${of('CCCO')} CC(C)O ${of('CC(C)O')} CCOC ${of('CCOC')} CC=O ${of('CC=O')} 물 ${of('O')}`);
	}
} else if (mode === 'few') {
	const T = 2, rows = Array.from({ length: 20 }, (_, i) => { const pick = rng(i + 1).shuffle(taught.map((_, k) => k)).slice(0, 40), s = stack(pick.map((k) => taught[k]), pick.map((k) => TAUGHT[k][1]), T), net = train(s, T, i + 1); return [miss(net, pick.map((k) => taught[k]), pick.map((k) => TAUGHT[k]), T), miss(net, unseen, UNSEEN, T)]; });
	console.log('분자 40개로 학습(20번): 학습한 분자', mean(rows.map((r) => r[0])).toFixed(2), '처음 보는 분자', mean(rows.map((r) => r[1])).toFixed(2), rows.map((r) => r.map((v) => v.toFixed(1)).join('/')).join(' ')); fs.writeFileSync(`${dir}/few.json`, JSON.stringify(rows));
} else if (mode === 'write') {
	/* 가장 잘 맞힌 것이 아니라 가장 평범한 것을 싣는다: 쪽지 1–3번에서 학습한 분자와 처음 보는 분자의 성적이 씨앗 모두의 평균에 가장 가까운 씨앗(차이를 표준편차로 나누어 더한다) */
	const all = Array.from({ length: MOST + 1 }, (_, T) => JSON.parse(fs.readFileSync(`${dir}/${T}.json`, 'utf8')) as { seed: number; taught: number; unseen: number; net: Net }[]), f1 = (v: number[]) => '[' + v.map((x) => Math.round(10 * x) / 10).join(', ') + ']';
	const far = all.slice(1).flatMap((r) => (['taught', 'unseen'] as const).map((k) => { const v = r.map((x) => x[k]), m = mean(v), sd = Math.sqrt(mean(v.map((x) => (x - m) ** 2))); return v.map((x) => Math.abs(x - m) / sd); })), odd = all[0].map((_, i) => far.reduce((s, v) => s + v[i], 0)), pick = odd.indexOf(Math.min(...odd));
	fs.writeFileSync(new URL('../../src/sims/mpnn/weights.ts', import.meta.url), `/* 쪽지를 0번, 1번, … ${MOST}번 주고받는 신경망 ${MOST + 1}개의 가중치. tools/train/mpnn.mts 가 만든 파일이다. 손으로 고치지 않는다.\n   분자 ${TAUGHT.length}개로 ${STEPS}번씩 고쳐 학습했다. 씨앗 1–${all[0].length} 가운데 성적이 모두의 평균에 가장 가까운 ${pick + 1}번이다 */\nimport type { Net } from './algo.ts';\nexport const WEIGHTS: Net[] = [\n${all.map((r, T) => `\t{ ${Object.entries(r[pick].net).map(([k, v]) => `${k}: [${(T || k === 'emb' || k === 'r' ? (v as number[]) : (v as number[]).map(() => 0)).join(', ')}]`).join(', ')} }`).join(',\n')}\n];\n`);
	console.log(`실은 씨앗 ${pick + 1}:`, all.map((r, T) => `T${T} ${r[pick].taught.toFixed(1)} / ${r[pick].unseen.toFixed(1)}`).join('  '), ' 평균에서 떨어진 정도', odd.map((v) => v.toFixed(1)).join(' ')); console.log(`씨앗 ${all.map((r) => r.length).join(',')}개 평균 taught: ${f1(all.map((r) => mean(r.map((x) => x.taught))))}, unseen: ${f1(all.map((r) => mean(r.map((x) => x.unseen))))}`);
	console.log('물:', JSON.stringify(all.map((r, T) => { const v = r.map((x) => Math.round(read(x.net, parse('O'), T).temp)); return [Math.min(...v), Math.max(...v)]; })));
}
