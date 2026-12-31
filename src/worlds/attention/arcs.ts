/*
  글자 줄 위로 긋는 호. 한 낱말이 다른 낱말을 본 비율을 굵기로 보인다.
  셀프 어텐션, 위치 인코딩, 트랜스포머가 같은 모양을 쓴다. 문장 한 줄은 Arcs.svelte, 작은 그림은 Mini.svelte.
*/
/** 거리에 따른 호의 높이. 멀수록 높되 tall 을 넘지 않는다 */
export const rise = (dist: number, tall: number, wide: number) => tall * (1 - Math.exp(-Math.abs(dist) / (0.27 * wide)));
/** a 에서 b 로 가는 호. 자기 자신이면 작은 고리 */
export function arc(a: number, b: number, y: number, tall: number, wide: number): string {
	if (Math.abs(a - b) < 0.5) { const s = Math.min(1, wide / 500), w = 20 * s + 4, h = tall * 0.44; return `M${a - 4},${y}C${a - w},${y - h} ${a + w},${y - h} ${a + 4},${y}`; }
	const h = (rise(b - a, tall, wide) * 4) / 3, k = (b - a) * 0.08;
	return `M${a},${y}C${a + k},${y - h} ${b - k},${y - h} ${b},${y}`;
}
/** 비율 → 선의 굵기와 짙기 */
export const thick = (w: number, most = 13) => 1 + (most - 1) * w;
export const strong = (w: number) => 0.14 + 0.8 * Math.sqrt(Math.min(1, w));
