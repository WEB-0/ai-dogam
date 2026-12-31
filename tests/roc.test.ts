import { expect, test } from 'vitest';
import { TUMORS } from '../src/data/tumor';
import { accuracy, auc, count, falseRate, heap, precision, recall, resize, roc, type Case } from '../src/sims/roc/algo';
import { rng } from '../src/kit/rng';

const logit = (p: number) => Math.log(p / (1 - p));
/* scikit-learn 1.10: confusion_matrix, accuracy_score, recall_score, precision_score. [기준, 찾음, 놓침, 헛경보, 맞음, 정확도, 재현율, 정밀도] */
test('기준마다 네 칸과 세 점수가 scikit-learn 과 같다', () => {
	const ref = [
		[0.01, 212, 0, 193, 164, 0.660808, 1, 0.523457], [0.05, 211, 1, 98, 259, 0.826011, 0.995283, 0.682848], [0.1, 208, 4, 65, 292, 0.878735, 0.981132, 0.761905],
		[0.3, 199, 13, 34, 323, 0.917399, 0.938679, 0.854077], [0.5, 190, 22, 13, 344, 0.938489, 0.896226, 0.935961], [0.7, 177, 35, 2, 355, 0.934974, 0.834906, 0.988827],
		[0.9, 158, 54, 1, 356, 0.903339, 0.745283, 0.993711], [0.95, 142, 70, 0, 357, 0.876977, 0.669811, 1], [0.99, 107, 105, 0, 357, 0.815466, 0.504717, 1]
	];
	for (const [p, tp, fn, fp, tn, a, r, q] of ref) {
		const c = count(TUMORS, logit(p));
		expect(c, `기준 ${p}`).toEqual({ tp, fn, fp, tn });
		expect(accuracy(c)).toBeCloseTo(a, 6); expect(recall(c)).toBeCloseTo(r, 6); expect(precision(c)).toBeCloseTo(q, 6);
	}
});
/* roc_curve(drop_intermediate=True) 의 꺾인 자리 가운데 여섯에 하나 [헛경보율, 재현율, 기준], roc_auc_score */
test('ROC 곡선과 넓이가 scikit-learn 과 같다', () => {
	const line = roc(TUMORS);
	expect(line.length).toBe(561);
	expect(auc(line)).toBeCloseTo(0.9843626129697162, 12);
	const ref = [[0.002801, 0.811321, 1.263], [0.011204, 0.858491, 0.68], [0.030812, 0.882075, 0.32], [0.042017, 0.90566, -0.12], [0.067227, 0.915094, -0.364], [0.095238, 0.948113, -0.917], [0.120448, 0.962264, -1.282], [0.176471, 0.981132, -2.08], [0.263305, 0.995283, -2.91], [0.420168, 1, -3.938], [0.773109, 1, -5.805]];
	for (const [x, y, cut] of ref) { const q = line.find((s) => s.cut === cut)!; expect(q.x).toBeCloseTo(x, 6); expect(q.y).toBeCloseTo(y, 6); }
	for (const q of line.slice(1)) { const c = count(TUMORS, q.cut); expect(falseRate(c)).toBeCloseTo(q.x, 12); expect(recall(c)).toBeCloseTo(q.y, 12); }
});
test('곡선 아래 넓이는 악성의 점수가 양성보다 높은 짝의 몫이다 (점수가 같은 짝은 반)', () => {
	const r = rng(3);
	for (let k = 0; k < 20; k++) {
		const cs: Case[] = Array.from({ length: 60 }, (_, i) => ({ y: i % 3 ? 0 : 1, z: Math.round(r.normal(i % 3 ? 0 : 1, 1) * 3) / 3 }));
		const P = cs.filter((c) => c.y), N = cs.filter((c) => !c.y);
		let win = 0; for (const a of P) for (const b of N) win += a.z > b.z ? 1 : a.z === b.z ? 0.5 : 0;
		expect(auc(roc(cs))).toBeCloseTo(win / (P.length * N.length), 12);
	}
});
test('기준을 낮추면 놓친 악성은 늘지 않고 헛경보는 줄지 않는다', () => {
	let last = count(TUMORS, 99);
	for (let z = 20; z > -11; z -= 0.05) { const c = count(TUMORS, z); expect(c.fn).toBeLessThanOrEqual(last.fn); expect(c.fp).toBeGreaterThanOrEqual(last.fp); last = c; }
});
test('글에 적은 숫자: 환자가 100명에 1명일 때', () => {
	const rare = resize(TUMORS, 990, 10);
	expect([rare.length, rare.filter((c) => c.y).length]).toEqual([1000, 10]);
	const c = count(rare, 0), none = count(rare, 99);
	expect(c).toEqual({ tp: 9, fn: 1, fp: 36, tn: 954 });
	expect(accuracy(c)).toBeCloseTo(0.963, 9); expect(precision(c)).toBeCloseTo(0.2, 9);
	expect(accuracy(none)).toBeCloseTo(0.99, 9); expect(recall(none)).toBe(0);
	/* 자료의 비율로 곧바로 셈한 기댓값과도 맞는다: 놓침 10×22/212, 헛경보 990×13/357 */
	expect(Math.abs(c.fn - (10 * 22) / 212)).toBeLessThan(0.5); expect(Math.abs(c.fp - (990 * 13) / 357)).toBeLessThan(0.5);
	expect(Math.abs(auc(roc(rare)) - auc(roc(TUMORS)))).toBeLessThan(0.01);
});
test('점 무더기에서 겹치는 점이 없고 저마다 제자리 가까이에 있다', () => {
	const x = TUMORS.map((c) => (c.z + 11) * 25), d = 7, a = heap(x, d), seen = new Set<string>();
	x.forEach((v, i) => { expect(Math.abs(a.x[i] - v)).toBeLessThanOrEqual(d / 2 + 1e-9); const k = `${a.x[i].toFixed(2)},${a.h[i].toFixed(2)}`; expect(seen.has(k)).toBe(false); seen.add(k); expect(a.h[i]).toBeLessThan(a.top); });
});
