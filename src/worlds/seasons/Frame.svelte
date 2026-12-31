<script lang="ts">
	/* 넓은 화면에서는 정한 기간을 통째로, 좁은 화면에서는 ‘지금’ 둘레만 잘라 보여 준다.
	   손잡이를 끄는 동안(held)에는 창이 움직이지 않고, 놓으면 다시 맞춘다. */
	import type { Snippet } from 'svelte';
	import { clamp } from '#kit';
	import { DAY, HOURS } from './series.ts';
	interface Props {
		now: number; held?: boolean;
		/** 넓은 화면에서 보일 구간(시간) */
		wide: [number, number];
		/** 좁은 화면에서 지금보다 며칠 앞부터, 모두 며칠 */
		back?: number; span?: number;
		/** 이보다 좁으면 자른다(px) */
		below?: number;
		children: Snippet<[number, number, boolean]>;
	}
	let { now, held = false, wide, back = 5, span = 13, below = 600, children }: Props = $props();
	let width = $state(0), kept = 0;
	const pin = $derived.by(() => { if (!held) kept = Math.floor(now / DAY); return kept; });
	const narrow = $derived(width > 0 && width < below);
	const from = $derived(narrow ? clamp(pin - back, 0, HOURS / DAY - span) * DAY : wide[0]);
	const to = $derived(narrow ? from + span * DAY : wide[1]);
</script>

<div bind:clientWidth={width}>{@render children(from, to, narrow)}</div>
