export type Pt = readonly [number, number];

const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** 붙이기: 점마다 가장 가까운 중심의 번호 */
export function attach(pts: readonly Pt[], centers: readonly Pt[]): number[] {
	return pts.map((p) => {
		let k = 0;
		for (let c = 1; c < centers.length; c++) if (d2(p, centers[c]) < d2(p, centers[k])) k = c;
		return k;
	});
}
/** 옮기기: 중심을 자기 무리의 평균 자리로. 붙은 점이 없는 중심은 그대로 둔다 */
export function relocate(pts: readonly Pt[], group: readonly number[], centers: readonly Pt[]): Pt[] {
	return centers.map((c, k) => {
		let x = 0, y = 0, n = 0;
		pts.forEach((p, i) => { if (group[i] === k) { x += p[0]; y += p[1]; n++; } });
		return n ? ([x / n, y / n] as const) : c;
	});
}
/** 오차 J: 점과 자기 중심 사이 거리 제곱의 합 */
export function spread(pts: readonly Pt[], group: readonly number[], centers: readonly Pt[]): number {
	return pts.reduce((s, p, i) => s + d2(p, centers[group[i]]), 0);
}
