<script lang="ts">
	/* 키우는 중인 나무. 동그라미가 잎이고, 넓이는 그 잎을 갈랐을 때의 이득이다. 이미 가른 마디는 작은 점으로 남는다.
	   자리는 다 자란 나무(goal)에 맞추어 정하므로 가지가 늘어도 먼저 있던 마디는 움직이지 않는다. */
	import { openSvg } from '#kit';
	import { leaves, limbs, type Limb } from './algo';
	interface Props {
		root: Limb; goal: Limb;
		/** 다음에 가를 잎 */
		next: number | undefined;
		/** 두 그림의 층 간격을 맞추려고 받는, 지금 가장 깊은 층 */
		deep: number;
		/** 넓이의 기준이 되는 이득 */
		peak: number;
		/** 독자가 골라서 가른 마디 */
		mine?: readonly number[];
		/** 가른 마디 곁에 적을 글. 없으면 적지 않는다 */
		rule: (a: Limb) => string;
		/** 다음에 가를 잎 밑에 적을 글 */
		tag: (a: Limb) => string;
		/** 잎을 읽어 주는 글 */
		say?: (a: Limb) => string;
		onpick?: (id: number) => void;
		label: string;
	}
	let { root, goal, next, deep, peak, mine = [], rule, tag, say, onpick, label }: Props = $props();
	const H = 188, TOP = 17;
	let width = $state(0);
	const W = $derived(width || 390);
	const at = $derived.by(() => {
		const m = new Map<number, number>(), n = leaves(goal).length; let i = 0;
		const go = (a: Limb): number => { const x = a.L ? (go(a.L) + go(a.R!)) / 2 : ((i++ + 0.5) / n) * W; m.set(a.id, x); return x; };
		go(goal); return m;
	});
	const all = $derived(limbs(root));
	const x = (a: Limb) => at.get(a.id) ?? 0;
	const gap = $derived(Math.min(60, (H - TOP - 10) / Math.max(2, deep)));
	const y = (a: Limb) => TOP + a.depth * gap;
	const r = (a: Limb) => (a.f < 0 ? 2.5 : Math.max(2.5, 13 * Math.sqrt(a.gain / peak)));
	const wide = (t: string) => [...t].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? 12.2 : c === ' ' ? 3.6 : 7.4), 0);
	const names = $derived(all.flatMap((a) => { const t = a.L ? rule(a) : ''; return t ? [{ id: a.id, t, x: Math.min(W - wide(t), x(a) + 9), y: y(a) - 3 }] : []; }));
	/* 다음에 가를 잎의 이득. 다른 마디나 가지와 겹치면 적지 않는다 */
	const hint = $derived.by(() => {
		const a = all.find((q) => q.id === next); if (!a) return null;
		const t = tag(a), w = wide(t) / 2 + 3, cx = Math.max(w, Math.min(W - w, x(a))), cy = y(a) + r(a) + 14;
		const near = (px: number, py: number, m: number) => Math.abs(px - cx) < w + m && py > cy - 15 - m && py < cy + 5 + m;
		const busy = all.some((b) => (b !== a && near(x(b), y(b), r(b))) || (b.L && [b.L, b.R!].some((c) => c !== a && [0.2, 0.4, 0.6, 0.8].some((q) => near(x(b) + (x(c) - x(b)) * q, y(b) + (y(c) - y(b)) * q, 0)))));
		return busy || cy > H + 4 ? null : { t, cx, cy };
	});
</script>

{#snippet dot(a: Limb)}<circle class={['leaf', { next: a.id === next, dead: a.f < 0 }]} cx={x(a)} cy={y(a)} r={r(a)} />{/snippet}

<div class="grow" bind:clientWidth={width} style:height="{H}px">
	<svg width={W} height={H} viewBox="0 0 {W} {H}" role="img" aria-label={label}>
		{#each all as a (a.id)}{#if a.L}<path class="limb" d="M{x(a)} {y(a)}L{x(a.L)} {y(a.L)}M{x(a)} {y(a)}L{x(a.R!)} {y(a.R!)}" />{/if}{/each}
		{#each names as t (t.id)}<text x={t.x} y={t.y}>{t.t}</text>{/each}
		{#if hint}<text class="hint" x={hint.cx} y={hint.cy} text-anchor="middle">{hint.t}</text>{/if}
		{#each all as a (a.id)}
			{#if a.L}<circle class={['knot', { mine: mine.includes(a.id) }]} cx={x(a)} cy={y(a)} r="3.5" />
			{:else if onpick && say && a.f >= 0}
				<g role="button" tabindex="0" aria-label={say(a)} onclick={() => onpick(a.id)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onpick(a.id); } }} {@attach openSvg}>
					<circle class="hit" cx={x(a)} cy={y(a)} r={Math.max(12, r(a) + 3)} />{@render dot(a)}
				</g>
			{:else}{@render dot(a)}{/if}
		{/each}
	</svg>
</div>

<style>
	.grow { position: relative; width: 100%; min-width: 0; }
	svg { position: absolute; inset: 0; overflow: visible; }
	.limb { fill: none; stroke: var(--rule2); stroke-width: 1.5; }
	.knot { fill: var(--ink); }
	.knot.mine { fill: var(--hand); }
	.leaf { fill: var(--model-wash); stroke: var(--model); stroke-width: 1.5; }
	.leaf.next { fill: var(--model); }
	.leaf.dead { fill: var(--ink3); stroke: none; }
	.hit { fill: transparent; }
	g { cursor: pointer; }
	g:hover .leaf, g:focus-visible .leaf { stroke: var(--hand); stroke-width: 2.5; }
	.hint { fill: var(--ink); font-weight: 550; }
	text { font-size: 13px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; font-variant-numeric: tabular-nums; }
</style>
