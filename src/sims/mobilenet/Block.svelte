<script lang="ts">
	/* 곱셈 한 번을 네모 한 칸으로 그린다. 가로는 들어오는 그림 8장 × 9칸, 세로는 만들 그림. */
	import { theme, type Tone } from '#kit';
	interface Props {
		/** 지금 그릴 줄 수와, 자리를 잡아 둘 줄 수 */
		rows: number; most: number;
		/** 그림마다 아홉 칸을 모두 곱하나, 한 칸만 곱하나 */
		one?: boolean;
		/** 앞에서부터 몇 번째 곱셈까지 칠할지 */
		done: number;
		tone: Tone; label: string;
	}
	let { rows, most, one = false, done, tone, label }: Props = $props();
	const GAP = 0.6, WIDE = 72 + 7 * GAP;
	let cv = $state<HTMLCanvasElement>(), w = $state(0);
	$effect(() => {
		if (!cv || !w) return;
		const d = Math.min(3, window.devicePixelRatio || 1), cell = (w * d) / WIDE, g = cv.getContext('2d')!, c = theme.c;
		cv.width = Math.round(w * d); cv.height = Math.round(cell * most);
		/* 칸이 작으면 사이를 띄우지 않는다 */
		const line = cell > 4.5 ? Math.max(1, Math.round(cell * 0.14)) : 0, X = (i: number) => Math.round((i + Math.floor(i / 9) * GAP) * cell), Y = (r: number) => Math.round(r * cell);
		for (let r = 0; r < rows; r++) for (let i = 0; i < 72; i++) {
			const need = !one || i % 9 === 4, at = one ? r * 8 + Math.floor(i / 9) : r * 72 + i;
			g.fillStyle = !need ? c.paper2 : at < done ? c[tone] : c.rule;
			g.fillRect(X(i), Y(r), X(i) + Math.round(cell) - X(i) - line, Y(r + 1) - Y(r) - line);
		}
	});
</script>

<div bind:clientWidth={w} role="img" aria-label={label} style:aspect-ratio="{WIDE} / {most}"><canvas bind:this={cv}></canvas></div>

<style>
	div { width: 100%; }
	canvas { display: block; width: 100%; height: 100%; }
</style>
