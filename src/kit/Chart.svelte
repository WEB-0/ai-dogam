<script lang="ts">
	/* 단계나 시간에 따라 변하는 값의 선그래프. 마우스를 올리면 그 자리의 값을 모두 읽을 수 있다. */
	import { fold, roughWidth, ticks, tickText } from './scale';
	import { auto, int } from './format';
	import type { Tone } from './theme.svelte';

	interface Series { name: string; data: readonly number[] | readonly (readonly [number, number])[]; tone: Tone; dash?: boolean; /** 선 아래를 옅게 칠한다 */ area?: boolean }
	interface Props {
		series: Series[];
		label: string;
		height?: number;
		x?: [number, number];
		/** 세로축 범위. 없으면 값에 맞춘다. zero 이면 0부터 */
		y?: [number, number];
		zero?: boolean;
		log?: boolean;
		xlabel?: string;
		ylabel?: string;
		fx?: (v: number) => string;
		fy?: (v: number) => string;
		/** 아직 그릴 값이 없을 때 보일 말 */
		empty?: string;
		/** 가로선·세로선으로 표시할 기준 */
		hline?: { at: number; text: string };
		vline?: { at: number; text: string };
	}
	let { series, label, height = 220, x, y, zero = false, log = false, xlabel, ylabel, fx, fy, hline, vline, empty = '실행하면 여기에 그려집니다' }: Props = $props();
	let width = $state(0);
	let hover = $state<number | null>(null);

	const W = $derived(width || 480);
	type P = readonly [number, number];
	const pts = $derived(series.map((s) => (s.data.length && typeof s.data[0] === 'number' ? (s.data as number[]).map((v, i) => [i, v] as P) : (s.data as P[]))));
	const all = $derived(pts.flat().filter((p) => Number.isFinite(p[1])));
	const f = (v: number) => (log ? Math.log10(Math.max(v, 1e-12)) : v);
	const xd = $derived.by((): [number, number] => {
		if (x) return x;
		if (!all.length) return [0, 10];
		let lo = Infinity, hi = -Infinity;
		for (const p of all) { if (p[0] < lo) lo = p[0]; if (p[0] > hi) hi = p[0]; }
		return [lo, series.some((q) => typeof q.data[0] === 'number') ? Math.max(hi, lo + 5) : hi > lo ? hi : lo + 1];
	});
	const yd = $derived.by((): [number, number] => {
		if (y) return [f(y[0]), f(y[1])];
		if (!all.length) return log ? [-2, 0] : [0, 1];
		let lo = Infinity, hi = -Infinity;
		for (const p of all) { const v = f(p[1]); if (v < lo) lo = v; if (v > hi) hi = v; }
		if (hline) { lo = Math.min(lo, f(hline.at)); hi = Math.max(hi, f(hline.at)); }
		if (zero && !log) lo = Math.min(0, lo);
		const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
		return [zero && !log && lo === 0 ? 0 : lo - pad, hi + pad];
	});
	const multi = $derived(series.length > 1);
	const L = 46, R = 14;
	const T = $derived(ylabel ? 28 : 12), B = $derived(height - (xlabel ? 44 : 26));
	const sx = $derived((v: number) => L + ((v - xd[0]) / (xd[1] - xd[0])) * (W - L - R));
	const sy = $derived((v: number) => B - ((f(v) - yd[0]) / (yd[1] - yd[0])) * (B - T));
	const tx = $derived(ticks(xd[0], xd[1], Math.max(3, Math.round((W - L) / 90))));
	/* 로그 축은 10배마다 하나씩. 두 개가 안 되면 2와 5도 넣는다 */
	const tens = (lo: number, hi: number) => {
		const all = (m: number[]) => Array.from({ length: Math.floor(hi) - Math.floor(lo) + 2 }, (_, i) => Math.floor(lo) + i).flatMap((k) => m.map((q) => k + Math.log10(q))).filter((e) => e >= lo && e <= hi);
		const one = all([1]), many = one.length > 1 ? one : all([1, 2, 5]);
		return many.length > 5 ? many.filter((_, i) => i % 2 === 0) : many;
	};
	const ty = $derived(log ? tens(yd[0], yd[1]) : ticks(yd[0], yd[1], 4));
	const step = (a: number[]) => (a.length > 1 ? Math.abs(a[1] - a[0]) : 1);
	const path = $derived((p: P[]) => { let d = '', pen = false; for (const q of p) { if (!Number.isFinite(q[1])) { pen = false; continue; } d += (pen ? 'L' : 'M') + sx(q[0]).toFixed(1) + ' ' + sy(q[1]).toFixed(1); pen = true; } return d; });
	/** 자료 선이 네모(px) 안을 지나가는가 */
	const crossed = (x0: number, y0: number, x1: number, y1: number) => pts.some((p) => p.some((q, i) => {
		const a = p[Math.max(0, i - 1)]; if (!Number.isFinite(a[1]) || !Number.isFinite(q[1])) return false;
		const ax = sx(a[0]), bx = sx(q[0]), ay = sy(a[1]), by = sy(q[1]);
		if (bx < x0 || ax > x1) return false;
		const at = (v: number) => (bx > ax ? ay + (by - ay) * Math.min(1, Math.max(0, (v - ax) / (bx - ax))) : by), u = at(x0), v = at(x1);
		return Math.max(u, v) >= y0 && Math.min(u, v) <= y1;
	}));
	type Spot = { x: number; y: number; anchor: 'start' | 'end' };
	/** 기준선의 이름을 자료 선과 겹치지 않는 자리에 놓는다. 모두 겹치면 첫 자리 */
	const place = (name: string, spots: Spot[]): Spot => {
		const w = roughWidth(name), ok = spots.filter((o) => o.y > 10 && o.y < B - 3 && (o.anchor === 'end' ? o.x - w >= L : o.x + w <= W));
		return ok.find((o) => !crossed(o.anchor === 'end' ? o.x - w : o.x, o.y - 14, o.anchor === 'end' ? o.x : o.x + w, o.y + 5)) ?? ok[0] ?? spots[0];
	};
	const hname = $derived.by(() => { if (!hline) return null; const at = sy(hline.at), up = at - 6, down = at + 16; return place(hline.text, [{ x: W - R, y: up, anchor: 'end' }, { x: W - R, y: down, anchor: 'end' }, { x: L + 6, y: up, anchor: 'start' }, { x: L + 6, y: down, anchor: 'start' }]); });
	const vname = $derived.by(() => { if (!vline) return null; const at = sx(vline.at), l: Spot = { x: at - 6, y: T + 10, anchor: 'end' }, r: Spot = { x: at + 6, y: T + 10, anchor: 'start' }, tops = at > W * 0.7 ? [l, r] : [r, l]; return place(vline.text, [...tops, ...tops.map((o) => ({ ...o, y: B - 8 }))]); });
	const near = $derived.by(() => {
		if (hover === null) return null;
		let best: number | null = null;
		for (const p of all) if (best === null || Math.abs(p[0] - hover) < Math.abs(best - hover)) best = p[0];
		if (best === null) return null;
		const at = best;
		return { x: at, rows: series.map((s, i) => ({ s, v: pts[i].find((p) => p[0] === at)?.[1] })).filter((r) => r.v !== undefined && Number.isFinite(r.v)) };
	});
	function move(e: PointerEvent) {
		const b = (e.currentTarget as Element).getBoundingClientRect();
		hover = xd[0] + ((e.clientX - b.left - L) / (W - L - R)) * (xd[1] - xd[0]);
	}
</script>

<div class="chart">
	{#if multi}
		<ul class="legend">{#each series as s (s.name)}<li><i class={{ dash: s.dash }} style:--k="var(--{s.tone})"></i>{s.name}</li>{/each}</ul>
	{/if}
	<div class="box" bind:clientWidth={width} style:height="{height}px">
		<svg width={W} {height} viewBox="0 0 {W} {height}" role="img" aria-label={label} onpointermove={move} onpointerleave={() => (hover = null)} onpointerdown={move}>
			{#each ty as v (v)}
				<line class="grid" x1={L} x2={W - R} y1={B - ((v - yd[0]) / (yd[1] - yd[0])) * (B - T)} y2={B - ((v - yd[0]) / (yd[1] - yd[0])) * (B - T)} />
				<text class="tick" x={L - 8} y={B - ((v - yd[0]) / (yd[1] - yd[0])) * (B - T) + 4.5} text-anchor="end">{log ? (fy ? fy(10 ** v) : v > 2.9 ? int(10 ** v) : String(Number((10 ** v).toPrecision(1)))) : fy ? fy(v) : tickText(v, step(ty))}</text>
			{/each}
			<line class="axis" x1={L} x2={W - R} y1={B} y2={B} />
			{#each tx as v (v)}{const t = $derived(fx ? fx(v) : tickText(v, step(tx)))}<text class="tick" x={Math.min(sx(v), W - roughWidth(t) / 2)} y={B + 18} text-anchor="middle">{t}</text>{/each}
			{#if xlabel}<text class="name" x={W - R} y={height - 5} text-anchor="end">{xlabel}</text>{/if}
			{#if ylabel}<text class="name" x="0" y="14">{ylabel}</text>{/if}
			{#if hline && hname}<line class="ref" x1={L} x2={W - R} y1={sy(hline.at)} y2={sy(hline.at)} /><text class="reft" x={hname.x} y={hname.y} text-anchor={hname.anchor}>{hline.text}</text>{/if}
			{#if vline && vname}<line class="ref" x1={sx(vline.at)} x2={sx(vline.at)} y1={T} y2={B} /><text class="reft" x={vname.x} y={vname.y} text-anchor={vname.anchor}>{vline.text}</text>{/if}
			{#if !all.length}{const lines = $derived(fold(empty, W - R - L - 6, 14))}{#each lines as line, i (i)}<text class="empty" x={(L + W - R) / 2} y={(T + B) / 2 + 20 * (i - (lines.length - 1) / 2)} text-anchor="middle">{line}</text>{/each}{/if}
			{#each series as s, i (s.name)}
				{#if s.area && pts[i].length > 1}<path d="{path(pts[i])}L{sx(pts[i][pts[i].length - 1][0])} {B}L{sx(pts[i][0][0])} {B}Z" fill="var(--{s.tone})" opacity="0.1" />{/if}
				<path class={['line', { dash: s.dash }]} d={path(pts[i])} stroke="var(--{s.tone})" />
				{#if pts[i].length && Number.isFinite(pts[i][pts[i].length - 1][1])}<circle class="end" cx={sx(pts[i][pts[i].length - 1][0])} cy={sy(pts[i][pts[i].length - 1][1])} r="4" fill="var(--{s.tone})" />{/if}
			{/each}
			{#if near}
				<line class="cross" x1={sx(near.x)} x2={sx(near.x)} y1={T} y2={B} />
				{#each near.rows as r (r.s.name)}<circle class="end" cx={sx(near.x)} cy={sy(r.v!)} r="4.5" fill="var(--{r.s.tone})" />{/each}
			{/if}
		</svg>
		{#if near && near.rows.length}
			<div class="tip" style:left="{Math.min(W - 150, Math.max(0, sx(near.x) + 12))}px" style:top="{T}px">
				<span class="at">{xlabel ?? ''} {fx ? fx(near.x) : auto(near.x)}</span>
				{#each near.rows as r (r.s.name)}<span class="row"><i style:--k="var(--{r.s.tone})"></i><b>{fy ? fy(r.v!) : auto(r.v!)}</b>{#if multi}<em>{r.s.name}</em>{/if}</span>{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.chart { width: 100%; min-width: 0; }
	:global(.chart + .chart) { margin-top: 18px; }
	.box { position: relative; width: 100%; }
	svg { position: absolute; inset: 0; overflow: visible; touch-action: pan-y; }
	.grid { stroke: var(--rule); }
	.axis { stroke: var(--rule2); }
	.tick { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-size: 13px; font-weight: 500; }
	.line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.line.dash { stroke-dasharray: 5 5; }
	.end { stroke: var(--paper); stroke-width: 2; }
	.ref { stroke: var(--ink2); stroke-width: 1.5; stroke-dasharray: 6 4; }
	.reft { font-size: 13px; font-weight: 500; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.empty { font-size: 14px; fill: var(--ink3); }
	.cross { stroke: var(--ink3); stroke-width: 1; }
	.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0 0 8px; padding: 0; font-size: 14px; color: var(--ink2); line-height: 1.5; }
	.legend li { display: flex; align-items: center; gap: 7px; }
	i { flex: none; width: 16px; height: 0; border-top: 3px solid var(--k); }
	i.dash { border-top-style: dashed; }
	.tip { position: absolute; pointer-events: none; background: var(--paper); border: 1px solid var(--rule2); border-radius: 3px; padding: 6px 10px; font-size: 13px; line-height: 1.5; display: grid; gap: 1px; min-width: 90px; }
	.at { color: var(--ink3); }
	.row { display: flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
	em { font-style: normal; color: var(--ink2); }
</style>
