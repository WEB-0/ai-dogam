<script lang="ts">
	/* 살아 있는 식. html 은 tex`...` 로 만들고, \live{이름}{0} 자리에 live 의 값이 들어간다. children 에는 식을 말로 푼 문장을 쓴다. */
	import type { Snippet } from 'svelte';
	interface Props { html: string; live?: Record<string, string | number>; /** 화면을 읽어 주는 사람에게 들려줄 식 */ say: string; children?: Snippet }
	let { html, live = {}, say, children }: Props = $props();
	let el = $state<HTMLElement>();
	/* KaTeX 는 + 나 − 앞의 간격을 바로 앞 숫자의 칸 안에 넣는다. 숫자만 바꾸고 그 간격은 남긴다. */
	const put = (box: Element, v: string) => {
		const gap = box.lastElementChild?.classList.contains('mspace') ? box.lastElementChild : null, first = box.firstChild;
		if (first?.nodeType === 3 && box.childNodes.length === (gap ? 2 : 1)) { if (first.nodeValue !== v) first.nodeValue = v; }
		else box.replaceChildren(v, ...(gap ? [gap] : []));
	};
	$effect(() => {
		if (!el) return;
		void html;
		let n = 0;
		for (const k in live) { const v = String(live[k]); n += v.length; for (const box of el.querySelectorAll(`[data-v="${k}"]`)) put(box, v); }
		if (n > longest) { longest = n; shrink(); }
	});
	/* 좁은 화면에서 긴 식은 글자를 줄여 한눈에 보이게 한다. 13px 로도 넘치면 옆으로 밀어 본다 */
	let longest = 0;
	function shrink() {
		if (!el) return;
		el.style.fontSize = '';
		const need = el.scrollWidth, have = el.clientWidth;
		if (have && need > have + 1) el.style.fontSize = Math.max(13, Math.floor((18 * have * 10) / need) / 10 - 0.1) + 'px';
	}
	$effect(() => {
		if (!el) return;
		void html;
		const o = new ResizeObserver(shrink);
		o.observe(el);
		return () => o.disconnect();
	});
</script>

<div class="formula">
	{#key html}<div class="eq" bind:this={el} role="math" aria-label={say}>{@html html}</div>{/key}
	{#if children}<p>{@render children()}</p>{/if}
</div>

<style>
	.formula { min-width: 0; }
	:global(.formula + .formula) { margin-top: 26px; }
	.eq { overflow-x: auto; overflow-y: hidden; padding: 6px 2px 10px; font-size: 18px; }
	.eq :global([data-v]) { font-family: var(--sans); font-variant-numeric: tabular-nums; font-size: 0.92em; font-weight: 600; }
	p { margin: 2px 0 0; font-size: 16px; line-height: 1.7; color: var(--ink2); max-width: 38em; }
</style>
