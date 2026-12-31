<script lang="ts">
	/*
	  조각을 한 줄로 늘어놓고, 고른 칸이 다른 칸을 본 비율을 호의 굵기로 긋는다. 맨 앞은 답을 모으는 ‘답 칸’이다.
	    <Row tiles={cut(img)} {order} {off} from={0} weights={r.attn[층][머리][from]} label="…" onpick={(i) => …} />
	  from 과 weights 의 번호: 0 은 답 칸, k + 1 은 k번 자리. order 와 off 는 Patches.svelte 와 같다. 뺀 조각은 줄에서 빠지고 빈 테두리만 남는다.
	*/
	import { fmt, Pixels } from '#kit';
	import { arc, rise, strong, thick } from '../attention/arcs';
	interface Props { tiles: readonly ArrayLike<number>[]; order: readonly number[]; off?: ReadonlySet<number>; from: number; weights: readonly number[]; label: string; onpick?: (i: number) => void; /** 가장 높은 호의 높이 */ tall?: number }
	let { tiles, order, off, from, weights, label, onpick, tall = 104 }: Props = $props();
	let W = $state(541);
	const n = $derived(tiles.length), side = $derived(Math.round(Math.sqrt(tiles[0].length))), small = $derived(W < 460), gap = $derived(small ? 1.5 : 3), lead = $derived(small ? 4 : 8);
	const fixed = $derived(2 + lead + (n - 1) * gap), cell = $derived((W - fixed) / (n + 1)), H = $derived(small ? Math.min(tall, 84) : tall), top = $derived(H + 20), most = $derived(small ? 8 : 11);
	/* 칸의 왼쪽 끝. 단추의 자리(at)는 너비가 바뀔 때 미끄러지지 않게 백분율로 적는다. 조각을 옮길 때만 미끄러진다 */
	const left = $derived((i: number) => 1 + (i ? cell + lead + (i - 1) * (cell + gap) : 0)), mid = $derived((i: number) => left(i) + cell / 2), wide = $derived(left(n) + cell);
	const at = $derived((i: number) => `calc(${(100 * i) / (n + 1)}% + ${1 + (i ? lead + (i - 1) * gap : 0) - (i * fixed) / (n + 1)}px)`);
	const seat = $derived.by(() => { const s = new Array<number>(n); order.forEach((k, i) => (s[k] = i)); return s; });
	const gone = $derived(order.map((k) => !!off?.has(k)));
	/* 굵은 호 위에 비율을 적는다. 서로 겹치면 더 굵은 쪽만 */
	const tags = $derived.by(() => {
		const out: { i: number; x: number; y: number; t: string }[] = [];
		weights.map((w, i) => ({ w, i })).filter((q) => q.w >= 0.1).sort((a, b) => b.w - a.w).slice(0, 3).forEach(({ w, i }) => {
			const x = Math.min(wide - 14, Math.max(14, (mid(from) + mid(i)) / 2)), y = top - (i === from ? H * 0.34 : rise(mid(i) - mid(from), H, wide)) - thick(w, most) / 2 - 5;
			if (!out.some((o) => Math.abs(o.x - x) < 36 && Math.abs(o.y - y) < 16)) out.push({ i, x, y, t: fmt(w * 100, 0) + '%' });
		});
		return out;
	});
</script>

<div class="row" role="group" aria-label={label} bind:clientWidth={W} style:height="{top + cell + 20}px" style:max-width="{fixed + (n + 1) * 48}px">
	<svg width={W} height={top + cell + 20} aria-hidden="true">
		{#each weights as w, i (i)}{#if i === 0 || !gone[i - 1]}<path d={arc(mid(from), mid(i), top - 1, H, wide)} style:stroke-width={thick(w, most)} style:opacity={strong(w)} />{/if}{/each}
		{#each tags as t (t.i)}<text class="tag" x={t.x} y={t.y}>{t.t}</text>{/each}
		{#each order as _, i (i)}<rect x={left(i + 1) + 0.5} y={top + 0.5} width={cell - 1} height={cell - 1} /><text class={['no', { on: from === i + 1 }]} x={mid(i + 1)} y={top + cell + 15}>{i + 1}</text>{/each}
	</svg>
	<button type="button" class={{ on: from === 0 }} aria-pressed={from === 0} aria-label="답 칸이 본 곳" style:left={at(0)} style:top="{top}px" style:width="{cell}px" style:height="{cell + 18}px" onclick={() => onpick?.(0)}><span style:height="{cell}px" style:font-size="{Math.min(17, cell * 0.62)}px">답</span></button>
	{#each tiles as t, k (k)}{#if !off?.has(k)}
		{const i = $derived(seat[k])}
		<button type="button" class={{ on: from === i + 1 }} aria-pressed={from === i + 1} aria-label="{i + 1}번 자리 조각이 본 곳. 본 비율 {fmt((weights[i + 1] ?? 0) * 100, 0)}%" style:left={at(i + 1)} style:top="{top}px" style:width="{cell}px" style:height="{cell + 18}px" onclick={() => onpick?.(i + 1)}><Pixels data={t} w={side} h={side} label="" frame={false} /></button>
	{/if}{/each}
</div>

<style>
	.row { position: relative; }
	svg { position: absolute; inset: 0 auto auto 0; overflow: visible; }
	path { fill: none; stroke: var(--model); transition: stroke-width 0.4s ease, opacity 0.4s ease; }
	text { text-anchor: middle; font-variant-numeric: tabular-nums; }
	.tag { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; }
	.no { font-size: 12.5px; fill: var(--ink3); }
	.no.on { fill: var(--hand-ink); font-weight: 700; }
	rect { fill: none; stroke: var(--rule2); stroke-dasharray: 2 2; }
	button { position: absolute; display: flex; align-items: flex-start; padding: 0; border: 0; background: none; cursor: pointer; transition: left 0.28s; touch-action: manipulation; }
	button > :global(*) { width: 100%; }
	button :global(canvas) { outline: 1px solid var(--rule2); }
	span { display: grid; place-items: center; border-radius: 2px; background: var(--model-wash); outline: 1.5px solid var(--model); color: var(--model-ink); font-weight: 700; line-height: 1; }
	button:hover > :global(*) { outline: 2px solid var(--ink3); }
	.on > :global(*), .on:hover > :global(*) { outline: 3px solid var(--hand); }
	button:focus-visible { outline: 2px solid var(--hand); outline-offset: 3px; }
	@media (max-width: 640px) { .no { font-size: 11px; } .tag { font-size: 13px; } }
</style>
