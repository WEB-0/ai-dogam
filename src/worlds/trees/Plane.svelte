<script lang="ts">
	/* 가로 몸무게, 세로 날개 길이. 펭귄 한 마리가 점 하나다. 이 묶음의 네 편이 같은 평면을 쓴다. */
	import type { Snippet } from 'svelte';
	import { int, Plot, type Scale } from '#kit';
	import { MASS, WING } from './sexed';
	interface Props {
		label: string;
		draw: (g: CanvasRenderingContext2D, s: Scale) => void;
		children?: Snippet<[Scale]>;
		onpress?: (p: { x: number; y: number }) => void;
		aspect?: number; maxHeight?: number;
		axes?: boolean | 'x' | 'y'; cursor?: string;
	}
	let { label, draw, children, onpress, aspect = 1.38, maxHeight = 400, axes = true, cursor }: Props = $props();
</script>

<Plot x={MASS} y={WING} {label} {draw} {children} {aspect} {maxHeight} {axes} {cursor} xlabel="몸무게 (g)" ylabel="날개 길이 (mm)" xticks={[3000, 4000, 5000, 6000]} yticks={[180, 190, 200, 210, 220, 230]} fx={int} onpress={onpress && ((p) => onpress(p))} />
