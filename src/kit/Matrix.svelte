<script lang="ts">
	/* 숫자표. 값이 클수록 짙은 칸(파랑), 음수는 자홍. 어텐션 표, 혼동 행렬, 가중치 등에 쓴다. */
	import { theme, ramp, diverge } from './theme.svelte';
	import type { Tone } from './theme.svelte';
	import { fmt } from './format';
	interface Props {
		data: readonly (readonly number[])[];
		label: string;
		rows?: readonly string[];
		cols?: readonly string[];
		rowTitle?: string;
		colTitle?: string;
		mode?: 'seq' | 'div';
		tone?: Tone;
		/** 이 값에서 가장 짙다 */
		max?: number;
		/** 소수 자리. false 면 숫자를 쓰지 않는다 */
		digits?: number | false;
		size?: number;
		mark?: { r?: number; c?: number };
		onpick?: (r: number, c: number) => void;
		onhover?: (r: number | null, c: number | null) => void;
	}
	let { data, label, rows, cols, rowTitle, colTitle, mode = 'seq', tone = 'model', max, digits = 2, size, mark, onpick, onhover }: Props = $props();
	const M = $derived(max ?? Math.max(1e-9, ...data.flat().map(Math.abs)));
	const nc = $derived(data[0]?.length ?? 0);
	const bg = $derived((v: number) => (mode === 'div' ? diverge(theme.c, v / M) : ramp(theme.c, v / M, tone)));
	const ink = $derived((v: number) => {
		const m = bg(v).match(/\d+/g)!.map(Number), lum = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
		return lum > 0.52 ? '#17181a' : '#ffffff';
	});
</script>

<div class="scroll">
	<table aria-label={label} style:--s={size ? size + 'px' : undefined} class={{ bare: digits === false }}>
		{#if colTitle}<caption>{colTitle}</caption>{/if}
		{#if cols}
			<thead><tr>{#if rows}<th class="corner">{rowTitle ?? ''}</th>{/if}{#each cols as c, j (j)}<th scope="col" class={{ hit: mark?.c === j }}>{c}</th>{/each}</tr></thead>
		{/if}
		<tbody>
			{#each data as r, i (i)}
				<tr>
					{#if rows}<th scope="row" class={{ hit: mark?.r === i }}>{rows[i]}</th>{/if}
					{#each r as v, j (j)}
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
						<td style:background={Number.isFinite(v) ? bg(v) : 'transparent'} style:color={ink(v)} class={{ pick: !!onpick, sel: mark && (mark.r === undefined || mark.r === i) && (mark.c === undefined || mark.c === j), dim: mark && !((mark.r === undefined || mark.r === i) && (mark.c === undefined || mark.c === j)) }}
							title={digits === false ? fmt(v, 2) : undefined} onclick={() => onpick?.(i, j)} onpointerenter={() => onhover?.(i, j)} onpointerleave={() => onhover?.(null, null)}>{digits === false || !Number.isFinite(v) ? '' : fmt(v, digits)}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.scroll { overflow-x: auto; max-width: 100%; padding: 2px; }
	table { border-collapse: separate; border-spacing: 2px; font-size: 14px; line-height: 1.3; font-variant-numeric: tabular-nums; }
	caption { text-align: left; font-size: 13px; color: var(--ink2); font-weight: 500; padding-bottom: 4px; }
	th { font-weight: 500; color: var(--ink2); padding: 2px 6px; white-space: nowrap; font-size: 14px; }
	th[scope='row'] { text-align: right; }
	.corner { font-size: 13px; color: var(--ink3); }
	.hit { color: var(--ink); font-weight: 700; }
	td { width: var(--s, 52px); min-width: var(--s, 46px); height: var(--s, 38px); text-align: center; border-radius: 2px; transition: opacity 0.15s; }
	.bare td { width: var(--s, 22px); min-width: var(--s, 14px); height: var(--s, 22px); }
	.pick { cursor: pointer; }
	.dim { opacity: 0.5; }
	.sel { outline: 1.5px solid var(--ink); outline-offset: 0; }
</style>
