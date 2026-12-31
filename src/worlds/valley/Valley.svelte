<script lang="ts">
	/* 위에서 내려다본 골짜기. 흰 곳이 낮고(덜 틀리고) 짙은 곳이 높다. */
	import type { Snippet } from 'svelte';
	import { contours, paintField, Plot, rgba, type Scale } from '#kit';
	import { DOMAIN, type Valley } from './valley';
	interface Props { valley: Valley; label?: string; xlabel?: string; ylabel?: string; over?: (g: CanvasRenderingContext2D, s: Scale) => void; children?: Snippet<[Scale]>; onpress?: (p: { x: number; y: number }) => void }
	let { valley, label = '틀린 정도를 높이로 나타낸 지도', xlabel = '가중치 w₁', ylabel = '가중치 w₂', over, children, onpress }: Props = $props();

	/* 지형은 바뀌지 않는 한 한 번만 그려 두고 붙여 쓴다 */
	let cache: { key: string; cv: HTMLCanvasElement } | null = null;
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const key = [valley.key, s.w, s.h, s.c.paper, g.canvas.width].join();
		if (cache?.key !== key) {
			const cv = document.createElement('canvas'); cv.width = g.canvas.width; cv.height = g.canvas.height;
			const q = cv.getContext('2d')!; q.setTransform(g.canvas.width / s.w, 0, 0, g.canvas.width / s.w, 0, 0);
			const L = valley.levels, top = L[L.length - 1], low = valley.at(...valley.low)[0];
			paintField(q, s, (x, y) => rgba(s.c.err, 0.26 * Math.sqrt(Math.min(1, Math.max(0, (valley.at(x, y)[0] - low) / (top - low))))), 3, true);
			contours(q, s, (x, y) => valley.at(x, y)[0], L, s.c.ink3 + '66', 1);
			cache = { key, cv };
		}
		g.drawImage(cache.cv, 0, 0, s.w, s.h);
		over?.(g, s);
	}
</script>

<Plot x={DOMAIN.x} y={DOMAIN.y} {label} {xlabel} {ylabel} {draw} {children} onpress={onpress && ((p) => onpress(p))} />
