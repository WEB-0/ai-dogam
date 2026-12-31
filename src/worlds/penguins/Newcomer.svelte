<script lang="ts">
	/* 종을 모르는 새 펭귄. 독자가 끌어 옮긴다. 속의 색은 모델이 답한 종이고, 테두리는 언제나 주황이다. */
	import { Handle, type Scale } from '#kit';
	import { SP_TONE, type Species } from './penguins.ts';
	interface Props {
		s: Scale; x: number; y: number;
		onmove: (p: { x: number; y: number }) => void;
		onend?: () => void;
		/** 모델이 답한 종. 아직 답이 없으면 비운다 */
		kind?: Species;
		text?: string; label?: string; r?: number;
		axis?: 'both' | 'x' | 'y';
		bx?: [number, number]; by?: [number, number];
	}
	let { s, x, y, onmove, onend, kind, text = '새 펭귄', label = '새 펭귄', r = 9, axis, bx, by }: Props = $props();
</script>

<Handle {s} {x} {y} {r} {label} {text} {axis} {bx} {by} {onmove} {onend} tone={kind === undefined ? undefined : SP_TONE[kind]} />
