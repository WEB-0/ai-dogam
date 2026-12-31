<script lang="ts">
	/* 뽑기 기계 다섯 대. 위: 당첨 확률이 어디쯤일지 믿는 범위, 가운데: 뽑기 단추, 아래: 뽑은 만큼 쌓이는 표 */
	import { pct } from '#kit';
	import { belief, type How, type Pull } from './algo';

	interface Props {
		way: How;
		/** 지금까지 뽑은 것 */
		pulls: readonly Pull[];
		n: readonly number[]; w: readonly number[];
		/** 방법이 다음에 뽑을 기계. 방법이 아직 나서지 않았으면 null */
		next: Pull | null;
		/** 진짜 확률. 숨길 때는 null */
		truth: readonly number[] | null;
		/** 빠르게 돌아가는 중 */
		fast: boolean;
		full: boolean;
		onpull: (k: number) => void;
	}
	let { way, pulls, n, w, next, truth, fast, full, onpull }: Props = $props();

	let width = $state(0);
	const W = $derived(width || 820), small = $derived(W < 520);
	const L = $derived(small ? 41 : 48), cw = $derived((W - L) / n.length), hw = $derived(Math.min(cw * 0.42, 62));
	/* 확률 0–100% 의 높이와, 덤을 더한 값이 100%를 넘을 때 쓸 위쪽 자리 */
	const U = $derived(small ? 170 : 206), head = $derived(small ? 60 : 64), H = $derived(head + U + 8);
	const y = $derived((v: number) => head + U * (1 - v));
	const cx = $derived((k: number) => L + (k + 0.5) * cw);
	const roof = $derived(1 + (head - 26) / U);

	const N = 140;
	/* 가장 그럴듯한 곳이 가장 넓다. 거의 있을 수 없는 확률(1% 아래)은 그리지 않는다 */
	const curve = $derived((k: number) => {
		const b = Array.from({ length: N + 1 }, (_, i) => [i / N, belief(w[k], n[k], i / N)]).filter((q) => q[1] > 0.01);
		const side = (s: number) => b.map(([p, v]) => `${(cx(k) + s * v * hw).toFixed(1)} ${y(p).toFixed(1)}`);
		return `M${side(-1).join('L')}L${side(1).reverse().join('L')}Z`;
	});

	/* 표가 많아지면 한 장의 크기를 줄여 아래 칸에 모두 담는다 */
	const HEAP = $derived(small ? 126 : 112), room = $derived(cw - (small ? 6 : 14));
	const most = $derived(Math.max(...n));
	const pitch = $derived((small ? [13, 9, 6, 4.4] : [14, 10, 7, 5]).find((p) => Math.floor(room / p) * Math.floor(HEAP / p) >= most) ?? 4);
	const per = $derived(Math.floor(room / pitch));
	const heaps = $derived.by(() => {
		const at = n.map(() => 0), out = n.map(() => ({ win: '', lose: '' })), q = pitch - (pitch > 9 ? 2 : 1), x0 = n.map((_, k) => cx(k) - (per * pitch) / 2);
		for (const p of pulls) { const j = at[p.k]++, d = `M${(x0[p.k] + (j % per) * pitch).toFixed(1)} ${(Math.floor(j / per) * pitch).toFixed(1)}h${q}v${q}h-${q}z`; if (p.win) out[p.k].win += d; else out[p.k].lose += d; }
		return out;
	});
	const last = $derived.by(() => {
		if (!pulls.length || fast) return null;
		const k = pulls[pulls.length - 1].k, j = n[k] - 1;
		return { x: cx(k) - (per * pitch) / 2 + (j % per) * pitch, y: Math.floor(j / per) * pitch, q: pitch - (pitch > 9 ? 2 : 1) };
	});
	const TAG = { any: '아무거나', first: '다음', top: '다음', mine: '' };
	const aria = $derived(`뽑기 기계 다섯 대. ${n.map((m, k) => `${k + 1}번은 ${m}번 뽑아 ${w[k]}번 당첨`).join(', ')}`);
</script>

<div class="machines" bind:clientWidth={width}>
	<svg width={W} height={H} viewBox="0 0 {W} {H}" role="img" aria-label={aria}>
		{#if next && !fast}<rect class="turn" x={L + next.k * cw} y="0" width={cw} height={H} />{/if}
		{#each small ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1] as v (v)}
			<line class="grid" x1={L} x2={W} y1={y(v)} y2={y(v)} /><text class="tick" x={L - 7} y={y(v) + 4.5} text-anchor="end">{pct(v)}</text>
		{/each}
		<text class="name" x="0" y={head - 16}>당첨 확률</text>
		{#each n as m, k (k)}
			<path class="belief" d={curve(k)} />
			{#if truth}<line class="truth" x1={cx(k) - cw * 0.46} x2={cx(k) + cw * 0.46} y1={y(truth[k])} y2={y(truth[k])} />{/if}
			{#if next && Number.isFinite(next.look[k])}
				{const v = $derived(next.look[k])}{const top = $derived(y(Math.min(v, roof)))}
				{#if way === 'ucb' && m}<line class="plus" x1={cx(k)} x2={cx(k)} y1={y(w[k] / m)} y2={top} />{/if}
				{#if v > roof}<path class="over" d="M{cx(k) - 7} {top + 9}L{cx(k)} {top - 1}L{cx(k) + 7} {top + 9}" />{:else}<line class="look" x1={cx(k) - hw * 0.62} x2={cx(k) + hw * 0.62} y1={top} y2={top} />{/if}
			{/if}
			{#if m}<circle class="rate" cx={cx(k)} cy={y(w[k] / m)} r={small ? 5 : 6} />{/if}
			{#if truth}<text class="true" x={cx(k) + cw * 0.46} y={y(truth[k]) - 6} text-anchor="end">{pct(truth[k])}</text>{/if}
		{/each}
		{#if next && !fast}<text class="tag" x={cx(next.k)} y="16" text-anchor="middle">{TAG[next.why]}</text>{/if}
	</svg>
	<div class="row" style:margin-left="{L}px">
		{#each n as m, k (k)}
			<div class="one">
				<button type="button" disabled={full} onclick={() => onpull(k)}><b>{k + 1}번</b> <span>뽑기</span></button>
				<p class="num">{#if m}<span>{m}번 중</span> <span>{w[k]}번 당첨</span>{:else}<span>아직</span> <span>안 뽑음</span>{/if}</p>
			</div>
		{/each}
	</div>
	<svg width={W} height={HEAP} viewBox="0 0 {W} {HEAP}" aria-hidden="true">
		{#each heaps as h, k (k)}{#if h.lose}<path class="lose" d={h.lose} />{/if}{#if h.win}<path class="win" d={h.win} />{/if}{/each}
		{#if last}<rect class="last" x={last.x - 1.5} y={last.y - 1.5} width={last.q + 3} height={last.q + 3} />{/if}
		{#if !pulls.length}<text class="hint" x={(L + W) / 2} y="26" text-anchor="middle">뽑을 때마다 여기에 한 장씩 쌓입니다</text>{/if}
	</svg>
</div>

<style>
	.machines { width: 100%; min-width: 0; user-select: none; -webkit-user-select: none; }
	svg { display: block; overflow: visible; }
	.turn { fill: var(--paper2); }
	.grid { stroke: var(--rule); }
	.tick { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-size: 13px; font-weight: 500; fill: var(--ink2); }
	.belief { fill: var(--model); fill-opacity: 0.2; stroke: var(--model); stroke-opacity: 0.55; stroke-width: 1.5; stroke-linejoin: round; }
	.rate { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.look { stroke: var(--model); stroke-width: 3.5; stroke-linecap: round; }
	.plus { stroke: var(--model); stroke-width: 2; }
	.over { fill: none; stroke: var(--model); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
	.truth { stroke: var(--good); stroke-width: 2.5; stroke-dasharray: 6 4; }
	.true { font-size: 14px; font-weight: 650; fill: var(--good-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; font-variant-numeric: tabular-nums; }
	.tag { font-size: 14px; font-weight: 650; fill: var(--model-ink); }
	.row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); margin-top: 6px; }
	.one { display: grid; justify-items: center; min-width: 0; }
	button { width: calc(100% - 10px); max-width: 128px; min-height: 44px; padding: 3px 4px; border: 1px solid var(--hand); border-radius: 3px; background: var(--paper); color: var(--hand-ink); font-size: 16px; font-weight: 600; line-height: 1.25; cursor: pointer; }
	button:hover:not(:disabled) { background: var(--hand-wash); }
	button:disabled { color: var(--ink3); border-color: var(--rule); cursor: default; }
	button b { font-weight: 600; white-space: nowrap; } button span { white-space: nowrap; }
	p { margin: 4px 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); text-align: center; }
	p span { white-space: nowrap; }
	@media (max-width: 560px) { p { font-size: 13px; line-height: 1.3; } p span { display: block; } }
	.win { fill: var(--good); }
	.lose { fill: var(--rule2); }
	.last { fill: none; stroke: var(--ink); stroke-width: 2; }
	.hint { font-size: 14px; fill: var(--ink3); }
</style>
