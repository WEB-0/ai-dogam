<script lang="ts">
	/*
	  문장 한 줄과 그 위의 호. 고른 낱말(주황 테두리)이 다른 낱말을 본 비율이 호의 굵기다. 낱말을 누르면 고른 낱말이 바뀐다.
	  swaps 를 주면 낱말 아래에 바꿔 끼울 낱말이 나온다.
	    <Arcs words={[{ text: '가방에' }, …]} from={4} weights={비율들} label="…" onpick={(i) => …} onswap={(i, w) => …} />
	*/
	import { fmt } from '#kit';
	import { arc, rise, strong, thick } from './arcs';
	interface Word { text: string; /** 뒤에 붙는 부호 */ after?: string; /** 앞 조각에 붙는가 */ glue?: boolean; /** 대신 끼울 수 있는 낱말 */ swaps?: readonly string[] }
	interface Props { words: readonly Word[]; from: number; weights: readonly number[]; label: string; onpick?: (i: number) => void; onswap?: (i: number, w: string) => void; /** 호를 보일지 */ show?: boolean; big?: number; tall?: number; most?: number }
	let { words, from, weights, label, onpick, onswap, show = true, big = 22, tall = 126, most = 13 }: Props = $props();
	let W = $state(780);
	const small = $derived(W < 560), H = $derived(small ? Math.min(tall, 108) : tall), HEAD = 19;
	const lay = $derived.by(() => {
		const n = words.length, em = words.map((w) => [...w.text].reduce((s, c) => s + (/[.,?]/.test(c) ? 0.3 : 0.88), 0) + (w.after ? 0.3 : 0)), all = em.reduce((a, b) => a + b, 0);
		const pad = small ? (n > 8 ? 2.5 : 4) : 13, gap = words.map((w, i): number => (i === 0 ? 0 : w.glue ? 2 : small ? 5 : 12)), gaps = gap.reduce((a, b) => a + b, 0), least = small ? 22 : 30;
		/* 좁은 칸의 가장 작은 너비까지 셈에 넣어 글자 크기를 정한다 */
		let fs = small ? Math.min(big, 18) : big;
		while (fs > 11 && em.reduce((s, e) => s + Math.max(least, e * fs + 2 * pad), 0) + gaps > W - 4) fs -= 0.25;
		const need = em.map((e) => Math.max(least, e * fs + 2 * pad)), sum = need.reduce((a, b) => a + b, 0);
		/* 가장 작은 글자로도 넘치면 칸의 안쪽 여백을 줄인다 */
		const wide = need.map((w) => w * Math.min(1, (W - 4 - gaps) / sum)), free = Math.max(0, W - 4 - wide.reduce((a, b) => a + b, 0) - gaps), more = Math.min(small ? 14 : 34, free / Math.max(1, gap.filter((g) => g > 2).length));
		let x = 2; const left = words.map((_, i) => { if (i) x += wide[i - 1] + gap[i] + (gap[i] > 2 ? more : 0); return x; });
		return { fs, wide, left, mid: left.map((l, i) => l + wide[i] / 2), end: x + wide[n - 1] };
	});
	const y = $derived(H + HEAD), depth = $derived(Math.max(0, ...words.map((w) => (w.swaps?.length ?? 0))));
	/* 굵은 호 위에 비율을 적는다. 서로 겹치면 더 굵은 쪽만 */
	const tags = $derived.by(() => {
		const out: { x: number; y: number; t: string }[] = [];
		weights.map((w, i) => ({ w, i })).filter((q) => q.w >= 0.095).sort((a, b) => b.w - a.w).forEach(({ w, i }) => {
			const me = i === from, tx = (lay.mid[from] + lay.mid[i]) / 2, ty = y - (me ? H * 0.34 : rise(lay.mid[i] - lay.mid[from], H, W)) - thick(w, most) / 2 - 5;
			if (!out.some((o) => Math.abs(o.x - tx) < 36 && Math.abs(o.y - ty) < 16)) out.push({ x: tx, y: ty, t: fmt(w * 100, 0) + '%' });
		});
		return out;
	});
</script>

<div class="arcs" role="group" aria-label={label} bind:clientWidth={W} style:height="{y + 42 + depth * 40}px">
	<svg width={W} height={y + 2} aria-hidden="true" class={{ hide: !show }}>
		{#each words as _, i (i)}<path d={arc(lay.mid[from], lay.mid[i], y + 1, H, W)} style:stroke-width={thick(weights[i] ?? 0, most)} style:opacity={strong(weights[i] ?? 0)} />{/each}
		{#each tags as t (t.x)}<text x={t.x} y={t.y}>{t.t}</text>{/each}
	</svg>
	{#each words as w, i (i)}
		<div class="col" style:left="{lay.left[i]}px" style:width="{lay.wide[i]}px" style:top="{y}px" style:font-size="{lay.fs}px">
			<svelte:element this={onpick ? 'button' : 'span'} type={onpick ? 'button' : undefined} role={onpick ? undefined : 'text'} class={['word', { on: i === from }]} aria-pressed={onpick ? i === from : undefined} onclick={() => onpick?.(i)}>{w.text}{w.after ?? ''}<span class="vh"> {show ? `본 비율 ${fmt((weights[i] ?? 0) * 100, 0)}%` : ''}</span></svelte:element>
			{#each w.swaps ?? [] as s (s)}<button type="button" class="swap" onclick={() => onswap?.(i, s)}>{s}<span class="vh"> 끼우기</span></button>{/each}
		</div>
	{/each}
</div>

<style>
	.arcs { position: relative; }
	svg { position: absolute; inset: 0 auto auto 0; overflow: visible; transition: opacity 0.2s; }
	.hide { opacity: 0; }
	path { fill: none; stroke: var(--model); transition: stroke-width 0.55s ease, opacity 0.55s ease; }
	text { font-size: 14px; font-weight: 650; text-anchor: middle; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; font-variant-numeric: tabular-nums; }
	.col { position: absolute; display: grid; gap: 6px; }
	button, .word { display: flex; align-items: center; justify-content: center; width: 100%; padding: 0; white-space: nowrap; border-radius: 3px; background: var(--paper); font-size: 1em; line-height: 1.2; color: var(--ink); }
	.word { height: 40px; border: 1px solid var(--rule2); font-weight: 550; }
	button { cursor: pointer; }
	button.word:hover { border-color: var(--hand); }
	.on { outline: 2.5px solid var(--hand); outline-offset: -1px; font-weight: 700; }
	.swap { height: 34px; border: 1px dashed var(--hand); color: var(--hand-ink); font-size: 0.86em; font-weight: 550; }
	.swap:hover { border-style: solid; background: var(--hand-wash); }
</style>
