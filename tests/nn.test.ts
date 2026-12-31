import { describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn';
import { rng } from '../src/kit/rng';

/* 기울기를 조금씩 흔들어 잰 값과 견준다 */
function check(name: string, make: (p: nn.T[]) => nn.T, shapes: number[][], tol = 2e-2) {
	test(name, () => {
		const r = rng(11), ps = shapes.map((s) => nn.randn(r, s, 0.7));
		const loss = () => { const o = make(ps); const w = nn.tensor(Float32Array.from({ length: o.n }, (_, i) => Math.sin(i * 1.7) + 0.3), o.shape); return nn.sum(nn.mul(o, w)); };
		loss().backward();
		for (const p of ps) for (let t = 0; t < 12; t++) {
			const i = r.int(p.n), h = 1e-2, k = p.data[i];
			p.data[i] = k + h; const a = loss().item; p.data[i] = k - h; const b = loss().item; p.data[i] = k;
			expect(Math.abs((a - b) / (2 * h) - p.grad![i])).toBeLessThan(tol * Math.max(1, Math.abs(p.grad![i])));
		}
	});
}
describe('기울기 확인', () => {
	check('add mul sub', ([a, b, c]) => nn.sub(nn.mul(nn.add(a, b), c), b), [[3, 4], [4], [3, 4]]);
	check('tanh gelu silu sigmoid', ([a]) => nn.gelu(nn.silu(nn.sigmoid(nn.tanh(a)))), [[3, 4]]);
	check('matmul 2D', ([a, b]) => nn.matmul(a, b), [[3, 4], [4, 2]]);
	check('matmul 묶음', ([a, b]) => nn.matmul(a, b), [[2, 3, 4], [2, 4, 5]]);
	check('matmul 3D×2D', ([a, b]) => nn.matmul(a, b), [[2, 3, 4], [4, 5]]);
	check('softmax', ([a]) => nn.softmax(a), [[3, 5]]);
	check('crossEntropy', ([a]) => nn.crossEntropy(a, [1, -1, 4]), [[3, 5]]);
	check('bce', ([a]) => nn.bce(a, [1, 0, 0.3, 1]), [[4]]);
	check('layerNorm', ([a, g, b]) => nn.layerNorm(a, g, b), [[3, 6], [6], [6]]);
	check('conv2d', ([x, w, b]) => nn.conv2d(x, w, b, { pad: 1 }), [[2, 2, 5, 5], [3, 2, 3, 3], [3]]);
	check('conv2d 보폭 2', ([x, w, b]) => nn.conv2d(x, w, b, { pad: 1, stride: 2 }), [[1, 2, 6, 6], [3, 2, 3, 3], [3]]);
	check('conv2d 깊이별', ([x, w]) => nn.conv2d(x, w, null, { pad: 1, groups: 3 }), [[1, 3, 5, 5], [3, 1, 3, 3]]);
	check('pool up', ([x]) => nn.upsample(nn.maxPool(x)), [[1, 2, 4, 4]]);
	check('globalPool', ([x]) => nn.globalPool(x), [[2, 3, 4, 4]]);
	check('permute reshape concat rows', ([a, b]) => nn.concat([nn.permute(nn.reshape(a, [2, 3, 2]), [1, 0, 2]), nn.reshape(nn.rows(b, [2, 0, 2]), [3, 2, 1])]), [[2, 6], [4, 2]]);
	check('concatChannels', ([a, b]) => nn.concatChannels(a, b), [[2, 1, 3, 3], [2, 2, 3, 3]]);
});
test('작은 신경망이 엇갈린 점(XOR)을 배운다', () => {
	const r = rng(2), m = new nn.MLP(r, [2, 6, 1], 'tanh'), opt = new nn.Adam(m.params, 0.05);
	const X = nn.tensor([0, 0, 0, 1, 1, 0, 1, 1], [4, 2]), y = [0, 1, 1, 0];
	let L = 0;
	for (let i = 0; i < 400; i++) { const loss = nn.bce(m.forward(X), y); loss.backward(); opt.step(); L = loss.item; }
	expect(L).toBeLessThan(0.02);
});
