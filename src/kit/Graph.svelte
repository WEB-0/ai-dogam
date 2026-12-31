<script lang="ts" module>
	import type { Tone } from './theme.svelte';
	export interface GNode {
		id: string | number; x: number; y: number;
		/** 마디 안에 쓰는 짧은 글자 */
		inner?: string;
		/** 마디 곁에 쓰는 이름 */
		label?: string;
		/** 이름을 놓을 쪽 (기본 아래) */
		side?: 'below' | 'above' | 'left' | 'right';
		/** 속을 채울 색. 없으면 종이색에 먹색 테두리 */
		tone?: Tone;
		/** 값에 따라 속을 칠할 때: −1…1 (파랑 +, 자홍 −) */
		value?: number;
		r?: number;
		shape?: 'dot' | 'square' | 'box';
		/** 테두리 색 */
		ring?: Tone;
		/** 흐리게 */
		off?: boolean;
	}
	export interface GEdge {
		a: string | number; b: string | number;
		/** 부호 있는 세기. 파랑 +, 자홍 −, 굵기는 크기 */
		w?: number;
		tone?: Tone; width?: number; dash?: boolean; arrow?: boolean; off?: boolean;
		label?: string;
	}
</script>

<script lang="ts">
	/* 마디와 선. 신경망, 친구 관계, 나무, 규칙의 사슬을 모두 이것으로 그린다. */
	import type { Snippet } from 'svelte';
	import { openSvg } from './a11y';
	import Plot from './Plot.svelte';
	import type { Scale } from './scale';
	import { diverge, theme } from './theme.svelte';
	interface Props {
		nodes: GNode[]; edges: GEdge[]; label: string;
		/** 마디 좌표의 범위 (기본 0…1, 위가 큰 값) */
		x?: [number, number]; y?: [number, number];
		aspect?: number; maxHeight?: number; r?: number;
		/** w 의 최대 크기. 없으면 자료에서 */
		max?: number;
		picked?: string | number | null; onpick?: (id: string | number) => void;
		draw?: (g: CanvasRenderingContext2D, s: Scale) => void;
		children?: Snippet<[Scale]>;
	}
	let { nodes, edges, label, x = [0, 1], y = [0, 1], aspect = 1.7, maxHeight = 420, r = 13, max, picked = null, onpick, draw, children: extra }: Props = $props();
	const at = $derived(new Map(nodes.map((n) => [n.id, n])));
	const top = $derived(max ?? Math.max(1e-9, ...edges.map((e) => Math.abs(e.w ?? 0))));
	const wide = (n: GNode) => Math.max(34, [...(n.inner ?? '')].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 13.5 : c === ' ' ? 4 : 8), 0) + 20);
	const reach = (n: GNode, dx: number, dy: number) => { // 마디 가장자리까지의 거리
		const R = n.r ?? r;
		if (n.shape === 'box') { const hw = wide(n) / 2, hh = 16, L = Math.hypot(dx, dy) || 1; return Math.min(hw / Math.max(1e-6, Math.abs(dx) / L), hh / Math.max(1e-6, Math.abs(dy) / L)); }
		return R;
	};
	function line(s: Scale, e: GEdge) {
		const p = at.get(e.a)!, q = at.get(e.b)!, x0 = s.x(p.x), y0 = s.y(p.y), x1 = s.x(q.x), y1 = s.y(q.y), dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
		const a = reach(p, dx, dy) + 1, b = reach(q, dx, dy) + (e.arrow ? 3 : 1), wd = e.width ?? (e.w === undefined ? 1.5 : 0.6 + (5 * Math.abs(e.w)) / top);
		return { x0: x0 + (dx / L) * a, y0: y0 + (dy / L) * a, x1: x1 - (dx / L) * b, y1: y1 - (dy / L) * b, ang: (Math.atan2(dy, dx) * 180) / Math.PI, mx: (x0 + x1) / 2, my: (y0 + y1) / 2, wd, col: e.tone ? `var(--${e.tone})` : e.w === undefined ? 'var(--rule2)' : e.w >= 0 ? 'var(--model)' : 'var(--err)' };
	}
	const fill = (n: GNode) => (n.value !== undefined ? diverge(theme.c, n.value) : n.tone ? `var(--${n.tone})` : 'var(--paper)');
	const inkOn = (n: GNode) => (n.value !== undefined ? (Math.abs(n.value) > 0.55 ? 'var(--paper)' : 'var(--ink)') : n.tone && !n.tone.endsWith('wash') && n.tone !== 'paper2' ? 'var(--paper)' : 'var(--ink)');
</script>

<Plot {x} {y} {label} {aspect} {maxHeight} {draw} axes={false}>
	{#snippet children(s)}
		{#each edges as e, i (i)}
			{const l = $derived(line(s, e))}
			<g opacity={e.off ? 0.18 : 1}>
				<line x1={l.x0} y1={l.y0} x2={l.x1} y2={l.y1} stroke={l.col} stroke-width={l.wd} stroke-dasharray={e.dash ? '5 5' : undefined} stroke-linecap="round" />
				{#if e.arrow}<path d="M0 0L-8 4.5L-8 -4.5Z" fill={l.col} transform="translate({l.x1} {l.y1}) rotate({l.ang})" />{/if}
				{#if e.label}<text class="edge" x={l.mx} y={l.my - 5} text-anchor="middle">{e.label}</text>{/if}
			</g>
		{/each}
		{#each nodes as n (n.id)}
			{const R = $derived(n.r ?? r)}
			{const w = $derived(wide(n))}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<g {@attach onpick && openSvg} class={{ pick: onpick }} opacity={n.off ? 0.28 : 1} transform="translate({s.x(n.x)} {s.y(n.y)})" role={onpick ? 'button' : undefined} tabindex={onpick ? 0 : undefined} aria-label={onpick ? (n.label ?? n.inner ?? String(n.id)) : undefined} aria-pressed={onpick ? picked === n.id : undefined}
				onclick={() => onpick?.(n.id)} onkeydown={(ev) => { if (onpick && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onpick(n.id); } }}>
				{#if onpick}<circle r={Math.max(R, 13)} fill="transparent" />{/if}
				{#if picked === n.id}{#if n.shape === 'box'}<rect class="halo" x={-w / 2 - 4} y="-20" width={w + 8} height="40" rx="5" />{:else}<circle class="halo" r={R + 4.5} />{/if}{/if}
				{#if n.shape === 'box'}<rect class="body" x={-w / 2} y="-16" width={w} height="32" rx="3" style:fill={fill(n)} style:stroke="var(--{n.ring ?? 'ink2'})" />
				{:else if n.shape === 'square'}<rect class="body" x={-R} y={-R} width={2 * R} height={2 * R} rx="2" style:fill={fill(n)} style:stroke="var(--{n.ring ?? 'ink2'})" />
				{:else}<circle class="body" r={R} style:fill={fill(n)} style:stroke="var(--{n.ring ?? (n.tone ? 'paper' : 'ink2')})" />{/if}
				{#if n.inner}<text class="inner" text-anchor="middle" dy="0.36em" style:fill={inkOn(n)}>{n.inner}</text>{/if}
				{#if n.label}
					{const d = $derived(n.side ?? 'below')}
					{const hw = $derived(n.shape === 'box' ? w / 2 : R)}
					{const hh = $derived(n.shape === 'box' ? 16 : R)}
					<text class="name" x={d === 'left' ? -hw - 7 : d === 'right' ? hw + 7 : 0} y={d === 'below' ? hh + 16 : d === 'above' ? -hh - 7 : 4.5} text-anchor={d === 'left' ? 'end' : d === 'right' ? 'start' : 'middle'}>{n.label}</text>
				{/if}
			</g>
		{/each}
		{@render extra?.(s)}
	{/snippet}
</Plot>

<style>
	.body { stroke-width: 1.5; }
	.halo { fill: none; stroke: var(--hand); stroke-width: 3; }
	.inner { font-size: 13px; font-weight: 600; pointer-events: none; }
	.name { font-size: 13px; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 3.5px; stroke-linejoin: round; pointer-events: none; }
	.edge { font-size: 13px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; font-variant-numeric: tabular-nums; }
	.pick { cursor: pointer; outline-offset: 2px; }
</style>
