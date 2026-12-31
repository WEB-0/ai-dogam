import { expect, test } from 'vitest';
import { RAVINE } from '../src/worlds/valley/valley';
import { arrival, METHODS, RATES, RING, START, stretched, tune, walk, type Method } from '../src/sims/optimizers/algo';

/* PyTorch 2.15 torch.optim (float64, SGD · SGD(momentum=0.9) · RMSprop(alpha=0.9) · Adam 기본값) 로 같은 골짜기를 내려간 자리.
   [방법, 길쭉한 정도, 학습률, 1·2·10·60걸음째 자리] */
const TORCH: [Method, number, number, [number, number][]][] = [
	['gd', 22, 0.25, [[-3.51, 0.495], [-3.42225, 0.22275], [-2.794786635, 0.000374557], [-0.78809658, 0.0]]],
	['gd', 100, 0.7, [[-3.54456, -0.594], [-3.489973776, 0.32076], [-3.082483887, 0.002319158], [-1.41870594, 0.0]]],
	['gd', 5, 0.03, [[-3.55248, 1.0274], [-3.505587264, 0.9595916], [-3.152055886, 0.555726936], [-1.622000373, 0.018289644]]],
	['momentum', 22, 0.25, [[-3.51, 0.495], [-3.34125, -0.32175], [-0.620437928, -0.178237644], [0.141535603, -0.049154546]]],
	['momentum', 100, 0.7, [[-3.54456, -0.594], [-3.440077776, -1.20384], [-1.598114509, -0.258178557], [-0.155557563, -0.011708472]]],
	['momentum', 5, 0.03, [[-3.55248, 1.0274], [-3.462819264, 0.8942516], [-1.849975013, -0.530051775], [-0.155845532, -0.045539298]]],
	['rmsprop', 22, 0.25, [[-2.809430654, 0.309430595], [-2.307194145, 0.084685412], [-0.529256266, 0.0], [-0.0, 0.007075151]]],
	['rmsprop', 100, 0.7, [[-1.386406522, -1.113594333], [-0.553798307, 0.501625709], [-3.58e-6, 0.027784382], [0.027721764, 0.385120979]]],
	['rmsprop', 5, 0.03, [[-3.505131672, 1.005131671], [-3.437184201, 0.939319227], [-3.09333644, 0.628716356], [-1.682353724, 0.000617554]]],
	['adam', 22, 0.25, [[-3.350000007, 0.850000001], [-3.100630117, 0.603687258], [-1.201290219, -0.474662317], [-0.08071877, -0.010183267]]],
	['adam', 100, 0.7, [[-2.900000088, 0.400000003], [-2.20793233, -0.218866851], [1.427905132, 0.450151544], [0.120670214, -0.003991344]]],
	['adam', 5, 0.03, [[-3.57, 1.07], [-3.540006807, 1.040024486], [-3.300862175, 0.803306999], [-1.945541592, -0.028722589]]]
];
test('걸음마다 PyTorch 와 같은 자리에 선다', () => {
	let worst = 0;
	for (const [m, k, lr, at] of TORCH) { const p = walk(m, stretched(k), START, lr, 60); [1, 2, 10, 60].forEach((n, i) => { for (const a of [0, 1] as const) { worst = Math.max(worst, Math.abs(p[n][a] - at[i][a])); expect(p[n][a]).toBeCloseTo(at[i][a], 5); } }); }
	console.log('PyTorch 와 가장 크게 다른 자리', worst.toExponential(1));
});
test('도착한 걸음 수도 PyTorch 로 센 것과 같다', () => {
	const REF: [number, number[]][] = [[0.25, [99, 46, 110, 37]], [10 ** -1.5, [785, 63, 114, 167]], [0.1, [248, 48, 38, 42]], [10 ** -0.1, [31, 47, Infinity, 38]]];
	for (const [lr, n] of REF) expect(METHODS.map((m) => arrival(m, stretched(22), START, lr))).toEqual(n);
});
test('빨리 세는 arrival 이 걸음을 하나하나 적은 walk 와 같다', () => {
	for (const m of METHODS) for (const k of [1, 22, 100]) for (const lr of [0.02, 0.1, 0.3, 0.8]) {
		const p = walk(m, stretched(k), START, lr, 1500); let n = p.length - 1;
		if (n < 1500 || Math.hypot(...p[n]) > RING) n = Infinity; else while (n > 0 && Math.hypot(...p[n - 1]) <= RING) n--;
		expect(arrival(m, stretched(k), START, lr)).toBe(n);
	}
});
test('길쭉한 정도 22배는 앞 편의 좁고 긴 골짜기와 같은 땅이다', () => {
	const v = stretched(22);
	for (const [x, y] of [[-3.6, 1.1], [2, -0.4], [0.3, 2]]) v.at(x, y).forEach((q, i) => expect(q).toBeCloseTo(RAVINE.at(x, y)[i], 12));
	expect(START).toEqual(RAVINE.start); v.levels.forEach((l, i) => expect(l).toBeCloseTo(RAVINE.levels[i], 12));
});
test('tune 은 가장 적게 걷는 학습률을 빠뜨리지 않는다', () => {
	for (const m of METHODS) for (const k of [2, 22, 100]) expect(tune(m, stretched(k), START).steps).toBe(Math.min(...RATES.map((r) => arrival(m, stretched(k), START, r))));
});
test('글에 적은 숫자', () => {
	const at = (p: number, k = 22) => METHODS.map((m) => arrival(m, stretched(k), START, 10 ** p)), own = (k: number) => METHODS.map((m) => tune(m, stretched(k), START).steps);
	/* 학습률만 바꿔도 넷이 돌아가며 1등을 한다 */
	const winner = (p: number) => { const a = at(p); return METHODS[a.indexOf(Math.min(...a))]; };
	expect([-1.5, -1, -0.6, -0.1].map(winner)).toEqual(['momentum', 'rmsprop', 'adam', 'gd']);
	expect(at(-0.1).map((n) => (n < Infinity ? n : 0))).toEqual([31, 47, 0, 38]);
	expect(at(-1.5)[1]).toBe(63); expect(at(-1.5)[3]).toBe(167);
	/* 저마다 알맞은 학습률이면 거의 비긴다 */
	expect(Math.min(...own(22))).toBe(28); expect(Math.max(...own(22))).toBe(30);
	/* 길쭉해질수록 경사하강만 느려진다 */
	expect(own(100)[0]).toBe(126); expect(Math.max(...own(100).slice(1))).toBeLessThanOrEqual(31);
	expect(own(1)).toEqual([1, 30, 28, 30]);
	/* 출발점을 바꿔도 마찬가지인지: 40곳에서 */
	let tie = 0, slow = 0, n = 0;
	for (let x = -3.8; x <= 3.9; x += 1.52) for (let y = -2; y <= 2.1; y += 0.57) { const a = METHODS.map((m) => tune(m, stretched(22), [x, y]).steps), b = METHODS.map((m) => tune(m, stretched(100), [x, y]).steps); n++; if (a[0] <= 1.6 * Math.min(...a.slice(1)) || a[0] <= Math.min(...a.slice(1)) + 12) tie++; if (b[0] >= 2 * Math.max(...b.slice(1))) slow++; }
	console.log(`출발점 ${n}곳: 22배에서 경사하강이 크게 뒤처지지 않은 곳 ${tie}, 100배에서 두 배 넘게 느린 곳 ${slow}`);
});
