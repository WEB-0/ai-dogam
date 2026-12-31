<script lang="ts">
	/* 두 소리의 스펙트로그램을 띠로 놓고, 짝지은 순간을 줄로 잇는다. 줄이 자홍색에 가까울수록 두 순간이 다르다.
	   위 절반은 같은 시각끼리, 아래 절반은 길을 따라 이은 것. 가운데에는 느린 소리와, 길을 따라 늘이고 줄인 빠른 소리를 붙여 놓는다 */
	import { fit, int, josa, mix, theme } from '#kit';
	import { N, STEP, UNIT, type Pair } from './algo.ts';
	import { DEEP, strip } from './paint.ts';
	interface Props {
		/** 빠른 소리(본보기), 느린 소리(묻는 소리), 늘이고 줄인 빠른 소리 */
		a: readonly Uint8Array[]; b: readonly Uint8Array[]; bent: readonly ArrayLike<number>[];
		c: Int32Array; path: readonly Pair[];
		/** 길을 끝에서부터 몇 칸 거슬러 왔나. 다 찾았으면 Infinity */
		back: number;
		names: readonly [string, string]; costs: readonly [number, number];
		/** 들리는 자리. 어느 소리의 몇 초 */
		head: { who: 0 | 1; t: number } | null; onplay: (who: 0 | 1) => void;
		/** 표에서 고른 칸 */
		mark: Pair | null; wide: boolean;
	}
	let { a, b, bent, c, path, back, names, costs, head, onplay, mark, wide }: Props = $props();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const W = $derived(width || 300), H = $derived(wide ? 38 : 36), F = $derived(wide ? 64 : 56);
	/* 띠 넷과 줄 둘이 놓이는 높이 */
	const y = $derived({ a: 0, f1: H, b: H + F, w: 2 * H + F + 3, f2: 3 * H + F + 3, z: 3 * H + 2 * F + 3 }), tall = $derived(4 * H + 2 * F + 3 + 17);
	const px = (t: number) => ((t + 0.5) * W) / N;
	const known = $derived(Math.max(0, path.length - back));
	/* 들리는 순간의 짝, 또는 표에서 고른 칸이 견주는 두 순간. t 는 위 절반에서 같은 시각을 잇는 곧은 줄의 자리 */
	const mate = $derived.by(() => {
		if (!head) return mark && { t: null, i: mark[0], j: mark[1] };
		const t = Math.min(N - 1, Math.floor(head.t / STEP)), all = path.filter((q) => q[head.who] === t), q = all[all.length >> 1];
		return { t, i: head.who ? (q?.[0] ?? t) : t, j: head.who ? t : (q?.[1] ?? t) };
	});

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, W, tall), k = theme.c, tone = (v: number) => mix(k.rule2, k.err, Math.min(1, Math.max(0, v / UNIT - 1) / (DEEP - 1)));
		strip(g, a, 0, y.a, W, H, k); strip(g, b, 0, y.b, W, H, k); strip(g, a, 0, y.z, W, H, k);
		if (back === Infinity) strip(g, bent, 0, y.w, W, H, k);
		else { g.fillStyle = k.paper2; g.fillRect(0, y.w, W, H); if (back) { const j0 = path[known]?.[1] ?? 0; g.save(); g.beginPath(); g.rect((j0 * W) / N, y.w, W, H); g.clip(); strip(g, bent, 0, y.w, W, H, k); g.restore(); } }
		g.lineWidth = wide ? 2 : 1.75; g.lineCap = 'round';
		const line = (x1: number, y1: number, x2: number, y2: number, v: number) => { g.strokeStyle = tone(v); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
		/* 많이 다른 줄이 위에 오도록 옅은 것부터 긋는다 */
		for (const i of [...Array(N).keys()].sort((p, q) => c[p * N + p] - c[q * N + q])) line(px(i), y.f1 + 3, px(i), y.b - 3, c[i * N + i]);
		for (const [i, j] of path.slice(back === Infinity ? 0 : known).sort((p, q) => c[p[0] * N + p[1]] - c[q[0] * N + q[1]])) line(px(j), y.f2 + 3, px(i), y.z - 3, c[i * N + j]);
	});
</script>

{#snippet button(who: 0 | 1, name: string)}
	<button type="button" onclick={() => onplay(who)} aria-label="{name} {head?.who === who ? '멈추기' : '들어 보기'}"><svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">{#if head?.who === who}<path d="M3 3h10v10H3z" />{:else}<path d="M3.5 1.8v12.4L14 8z" />{/if}</svg>{name}</button>
{/snippet}

<div class="links" style:--h="{H}px" style:--f="{F}px">
	<div class="names">
		<span class="s">{@render button(0, names[0])}</span>
		<span class="f"><b>같은 시각끼리</b><i>거리 <b class="num">{int(costs[0] / UNIT)}</b></i></span>
		<span class="s">{@render button(1, names[1])}</span>
		<span class="s low">맞춘 {names[0]}</span>
		<span class="f"><b>늘이고 줄여</b><i>거리 <b class="num">{back === Infinity ? int(costs[1] / UNIT) : '–'}</b></i></span>
		<span class="s">{names[0]}</span>
	</div>
	<div class="pic" bind:clientWidth={width} style:height="{tall}px">
		<canvas bind:this={cv} style:width="{W}px" style:height="{tall}px" aria-hidden="true"></canvas>
		<svg viewBox="0 0 {W} {tall}" width={W} height={tall} role="img" aria-label="{josa(names[0], '과')} {names[1]}의 스펙트로그램에서 짝지은 순간을 이은 줄. 위는 같은 시각끼리, 아래는 시간을 늘이고 줄여 이었다">
			{#each [y.a, y.b, y.w, y.z] as t (t)}<rect class="edge" x="0.5" y={t + 0.5} width={W - 1} height={H - 1} />{/each}
			{#each [0, 0.2, 0.4, 0.6, 0.8] as t (t)}<text x={(t / STEP / N) * W} y={tall - 3} text-anchor={t === 0.8 ? 'end' : t ? 'middle' : 'start'}>{t || '0초'}</text>{/each}
			{#if mate}
				{#if mate.t !== null}<path class="mate" d="M{px(mate.t)} {y.a}V{y.b}" />{/if}
				<path class="mate" d="M{px(mate.j)} {y.b}V{y.f2}L{px(mate.i)} {y.z}V{y.z + H}" />
			{/if}
		</svg>
	</div>
</div>

<style>
	.links { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 0 8px; }
	.names { display: flex; flex-direction: column; font-size: 13.5px; line-height: 1.3; }
	.names > span { display: flex; flex-direction: column; justify-content: center; flex: none; min-width: 0; white-space: nowrap; }
	.s { height: var(--h); font-weight: 600; } .f { height: var(--f); gap: 2px; }
	.low { margin-top: 3px; }
	.f > b { font-weight: 600; } i { font-style: normal; font-size: 13px; color: var(--ink2); } i b { color: var(--ink); font-weight: 650; }
	button { display: inline-flex; align-items: center; gap: 5px; align-self: flex-start; min-height: 34px; max-width: 100%; padding: 0 8px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13.5px; font-weight: 600; line-height: 1.2; white-space: nowrap; cursor: pointer; }
	button:hover { border-color: var(--ink); } button svg { fill: currentColor; flex: none; }
	.pic { position: relative; min-width: 0; }
	canvas, .pic svg { position: absolute; inset: 0; max-width: none; }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1; }
	text { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.mate { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; }
	@media (max-width: 699px) { .links { grid-template-columns: 88px minmax(0, 1fr); } .names { font-size: 13px; } button { padding: 0 6px; font-size: 13px; } text { font-size: 12px; } }
</style>
