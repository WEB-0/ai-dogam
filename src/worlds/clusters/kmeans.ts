/* K-평균 편의 계산을 그대로 써서 끝까지 돌린다. 시작점을 여러 번 바꿔 오차가 가장 작은 결과를 고른다. */
import { attach, relocate, spread, type Pt } from '../../sims/k-means/algo.ts';
import { rng } from '../../kit/rng.ts';
export interface Means { group: number[]; centers: Pt[]; J: number }
export function kmeans(pts: readonly Pt[], K: number, tries = 12, seed = 1): Means {
	const r = rng(seed); let best: Means | null = null;
	for (let t = 0; t < tries; t++) {
		let centers = r.shuffle(pts).slice(0, K).map((p) => [p[0], p[1]] as Pt), group = attach(pts, centers);
		for (let n = 0; n < 200; n++) { centers = relocate(pts, group, centers); const next = attach(pts, centers); const same = next.every((g, i) => g === group[i]); group = next; if (same) break; }
		const J = spread(pts, group, centers);
		if (!best || J < best.J - 1e-9) best = { group, centers, J };
	}
	return best!;
}
