/* 사람과 줄. 가라테 동아리와 작은 연결망에 함께 쓰는 계산. 사람은 0부터 센 번호, 줄은 [a, b] 다.
   화살표로 쓸 때는 a 에서 b 로 간다. 그림은 같은 폴더의 Net.svelte 가 그린다. */
import { INSTRUCTOR, PRESIDENT } from '../../data/karate.ts';
import { rng } from '../../kit/rng.ts';

export type Line = readonly [a: number, b: number];

/** 화면에 부르는 이름. 논문처럼 1부터 센다 */
export const clubName = (i: number): string => (i === INSTRUCTOR ? '사범' : i === PRESIDENT ? '회장' : `${i + 1}번`);

/** 사람마다 이어진 사람들. oneWay 이면 화살표를 따라 나갈 수 있는 곳만 */
export function neighbors(n: number, lines: readonly Line[], oneWay = false): number[][] {
	const out: number[][] = Array.from({ length: n }, () => []);
	for (const [a, b] of lines) { out[a].push(b); if (!oneWay) out[b].push(a); }
	return out;
}
/** a 와 b 를 잇는 줄의 번호. 없으면 −1 */
export const lineAt = (lines: readonly Line[], a: number, b: number, oneWay = false): number => lines.findIndex(([p, q]) => (p === a && q === b) || (!oneWay && p === b && q === a));
/** 이어져 있으면 끊고, 끊겨 있으면 잇는다 */
export function toggle(lines: readonly Line[], a: number, b: number, oneWay = false): Line[] {
	if (a === b) return lines.slice();
	const k = lineAt(lines, a, b, oneWay);
	return k >= 0 ? lines.filter((_, i) => i !== k) : [...lines, oneWay || a < b ? [a, b] : [b, a]];
}
/** 줄을 따라 모두 한 덩어리로 이어져 있는가 */
export function connected(n: number, lines: readonly Line[]): boolean {
	const near = neighbors(n, lines), seen = new Set([0]), go = [0];
	while (go.length) for (const v of near[go.pop()!]) if (!seen.has(v)) { seen.add(v); go.push(v); }
	return seen.size === n;
}
/** 사람 수와 줄 수만 맞추고 아무렇게나 이은 연결망. 외톨이나 따로 떨어진 무리가 생기면 다시 뽑는다 */
export function anyhow(n: number, m: number, seed: number): Line[] {
	const r = rng(seed), all: Line[] = [];
	for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) all.push([a, b]);
	for (let t = 0; t < 500; t++) {
		const out = r.shuffle(all).slice(0, m).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
		if (connected(n, out)) return out;
	}
	throw new Error('줄이 너무 적어 모두 이을 수 없다');
}
