<script lang="ts">
	/* 문장을 잘라 늘어놓은 조각들. 누르면 고를 수 있고, 배경 짙기로 점수를 보여 준다. */
	import { theme, ramp } from './theme.svelte';
	import type { Tone } from './theme.svelte';
	interface Tok { text: string; /** 0…1 바탕 짙기 */ w?: number; tone?: Tone; sub?: string; off?: boolean }
	interface Props { items: Tok[]; label: string; picked?: number | null; onpick?: (i: number) => void; onhover?: (i: number | null) => void }
	let { items, label, picked = null, onpick, onhover }: Props = $props();
	const show = (t: string) => (t === ' ' ? '␣' : t === '\n' ? '↵' : t);
</script>

<ol class="tokens" aria-label={label}>
	{#each items as t, i (i)}
		<li>
			<svelte:element this={onpick ? 'button' : 'span'} type={onpick ? 'button' : undefined} role={onpick ? undefined : 'text'} class={['tok', { picked: picked === i, off: t.off }]} aria-pressed={onpick ? picked === i : undefined}
				style:background={t.w ? ramp(theme.c, t.w * 0.85, t.tone ?? 'model') : undefined} style:color={(t.w ?? 0) > 0.62 ? '#fff' : undefined}
				onclick={() => onpick?.(i)} onpointerenter={() => onhover?.(i)} onpointerleave={() => onhover?.(null)}>{show(t.text)}</svelte:element>
			{#if t.sub !== undefined}<small class="num">{t.sub}</small>{/if}
		</li>
	{/each}
</ol>

<style>
	.tokens { list-style: none; display: flex; flex-wrap: wrap; gap: 6px 4px; margin: 0; padding: 0; }
	li { display: grid; justify-items: center; gap: 2px; }
	.tok { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; min-width: 32px; padding: 4px 10px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 17px; line-height: 1.3; }
	button.tok { cursor: pointer; }
	button.tok:hover { border-color: var(--hand); }
	.picked { outline: 2.5px solid var(--hand); outline-offset: -1px; font-weight: 650; }
	.off { opacity: 0.4; }
	small { font-size: 13px; color: var(--ink3); line-height: 1.3; }
</style>
