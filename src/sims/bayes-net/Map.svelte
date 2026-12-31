<script lang="ts">
	/* 까닭에서 결과로 화살표를 그은 그림. 마디마다 확률 막대, 아는 사실을 넣는 단추 둘, 그 마디의 규칙이 있다. */
	import { pct } from '#kit';
	import Track from '../../worlds/belief/Track.svelte';
	import { sure } from '../../worlds/belief/sure';
	import type { Facts, Net } from './algo';
	import type { Spot } from './stories';

	interface Props { spots: readonly Spot[]; net: Net; /** 지금의 확률. 답이 없으면 null */ p: readonly number[] | null; /** 바로 앞의 확률 */ was: readonly number[] | null; facts: Facts; want: number; /** 고치고 있는 칸 */ pick: readonly [node: number, cell: number]; onfact: (i: number, v: 0 | 1) => void }
	let { spots, net, p, was, facts, want, pick, onfact }: Props = $props();

	const GAP = $derived(spots.some((s) => s.row === 2) ? 34 : 108); // 두 줄뿐이면 넓게 벌려 두 이야기의 높이를 맞춘다
	let W = $state(400), hs = $state<number[]>([]);
	const wide = $derived(Math.min(196, (W - 12) / 2));
	const width = (s: Spot) => (s.when.length > 2 ? Math.min(W, 304) : wide);
	const tall = $derived((i: number) => hs[i] ?? 116);
	/** 줄마다 맨 위의 높이 */
	const tops = $derived.by(() => { const out = [0]; for (let r = 0; r < 2; r++) out.push(out[r] + GAP + Math.max(0, ...spots.map((s, i) => (s.row === r ? tall(i) : 0)))); return out; });
	const mid = $derived((s: Spot) => (s.x === 0.5 ? W / 2 : s.x ? W - width(s) / 2 : width(s) / 2));
	const lines = $derived(net.flatMap((r, b) => r.from.map((a) => {
		/* 한 마디에서 두 갈래로 나가거나 들어오면 조금 벌린다 */
		const A = spots[a], B = spots[b], side = Math.sign(A.x === B.x ? 0 : A.x === 0.5 ? B.x - 0.5 : A.x - 0.5) * 34;
		const x1 = mid(A) + (A.x === 0.5 ? side : 0), x2 = mid(B) + (B.x === 0.5 ? side : 0), y1 = tops[A.row] + tall(a), y2 = tops[B.row] - 3;
		const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
		return { key: `${a}-${b}`, d: `M${x1} ${y1}L${x2 - ux * 8} ${y2 - uy * 8}`, tip: `M${x2} ${y2}l${-ux * 11 - uy * 5} ${-uy * 11 + ux * 5}l${uy * 10} ${-ux * 10}Z` };
	})));
	const place = (s: Spot) => (s.x === 0.5 ? 'center' : s.x ? 'end' : 'start');
</script>

<div class="map" bind:clientWidth={W} style:row-gap="{GAP}px">
	<svg aria-hidden="true">{#each lines as l (l.key)}<path class="line" d={l.d} /><path class="tip" d={l.tip} />{/each}</svg>
	{#each spots as s, i (s.title)}
		{const known = $derived(facts[i] !== null)}
		<div role="group" aria-label={s.title} class={{ node: true, known, want: i === want }} style:grid-row={s.row + 1} style:grid-column={s.x === 0.5 ? '1 / -1' : s.x + 1} style:justify-self={place(s)} style:width="{width(s)}px" bind:offsetHeight={hs[i]}>
			<p class="top"><span>{s.title}</span><b class="num">{p ? sure(p[i]) : '–'}</b></p>
			{#if p}<Track p={p[i]} was={was?.[i]} tone={known ? 'hand' : 'model'} h={14} />{:else}<span class="blank"></span>{/if}
			<div class="say">
				<button type="button" class={{ on: facts[i] === 1 }} aria-pressed={facts[i] === 1} onclick={() => onfact(i, 1)}>그렇다</button>
				<button type="button" class={{ on: facts[i] === 0 }} aria-pressed={facts[i] === 0} onclick={() => onfact(i, 0)}>아니다</button>
			</div>
			<p class="rule">{#each s.when as w, c (w)}<span class={{ now: pick[0] === i && pick[1] === c }}>{w} {pct(net[i].yes[c])}</span>{' '}{/each}</p>
		</div>
	{/each}
</div>

<style>
	.map { position: relative; display: grid; grid-template-columns: 1fr 1fr; align-items: start; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.line { fill: none; stroke: var(--ink2); stroke-width: 2; }
	.tip { fill: var(--ink2); }
	.node { position: relative; padding: 7px 10px 6px; border: 1px solid var(--rule2); background: var(--paper); }
	.want { border-color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); }
	.known { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); }
	.top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.4; white-space: nowrap; }
	.top b { font-size: 18px; line-height: 1.2; }
	.want .top b { font-size: 21px; }
	.blank { display: block; height: 14px; background: var(--paper2); }
	.say { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 7px; }
	button { min-height: 34px; padding: 2px 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 15px; font-weight: 500; line-height: 1.3; cursor: pointer; }
	button:hover { border-color: var(--hand); }
	.on { border-color: var(--hand-ink); background: var(--hand-ink); color: #fff; font-weight: 650; }
	:global([data-theme='dark']) .on { color: #17181a; }
	.rule { margin: 5px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.rule span { white-space: nowrap; }
	.rule span:not(:last-child) { margin-right: 6px; }
	.rule .now { color: var(--hand-ink); font-weight: 600; }
	@media (max-width: 345px) { .top { gap: 3px; font-size: 13px; } .top b { font-size: 15px; } .want .top b { font-size: 17px; } }
</style>
