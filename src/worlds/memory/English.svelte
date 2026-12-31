<script lang="ts">
	/*
	  모델이 쓴 영어. 덩어리마다 아래에 짧은 말(바른 번역 등)을 달 수 있다.
	    <English parts={[{ words: ['a'], ok: true }, { words: ['blue'], ok: false, note: 'red' }]} shown={지금까지 쓴 낱말 수} />
	*/
	import { upper } from './translate';
	export interface Part { /** 비어 있으면 빠뜨린 자리 */ words: readonly string[]; ok: boolean; /** 아래에 달 말 */ note?: string; /** note 가 바른 번역인가 */ right?: boolean }
	interface Props { parts: readonly Part[]; shown?: number; small?: boolean }
	let { parts, shown = Infinity, small = false }: Props = $props();
	const list = $derived.by(() => { let k = 0; return parts.map((p) => { const from = k; k += p.words.length; return { ...p, from, to: k }; }); });
</script>

<p class={{ small }} lang="en">
	{#each list as p, i (i)}
		<span class={['part', { bad: !p.ok && p.to <= shown }]}>
			<span class="w">{#if p.words.length}{#each p.words as w, k (k)}<span class={{ wait: p.from + k >= shown }}>{p.from + k === 0 ? upper(w) : w}{k < p.words.length - 1 ? ' ' : i === list.length - 1 ? '.' : ''}</span>{/each}{:else}<span class={['lost', { wait: p.to > shown }]} lang="ko">빠짐</span>{/if}</span>
			{#if p.note}<small class={{ wait: p.to > shown, right: p.right }} lang={p.right ? 'en' : 'ko'}><span class="vh">{p.right ? '바른 번역은 ' : ''}</span>{p.from === 0 && p.right ? upper(p.note) : p.note}</small>{/if}
		</span>{' '}
	{/each}
</p>

<style>
	p { margin: 0; font-size: 19px; line-height: 1.3; }
	.part { display: inline-grid; grid-template-rows: auto 19px; vertical-align: top; margin-right: 1px; justify-items: start; }
	.w { white-space: nowrap; font-weight: 550; }
	.bad .w { text-decoration: underline 2.5px var(--err); text-underline-offset: 4px; background: var(--err-wash); border-radius: 2px; padding: 0 2px; margin: 0 -2px; }
	small { font-size: 13.5px; line-height: 19px; white-space: nowrap; color: var(--ink2); }
	.right { color: var(--good-ink); font-weight: 600; }
	.lost { font-size: 0.78em; font-weight: 500; color: var(--ink2); }
	.wait { visibility: hidden; }
	.small { font-size: 16px; }
	@media (max-width: 720px) { p { font-size: 17px; } .small { font-size: 15px; } }
</style>
