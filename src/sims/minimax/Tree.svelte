<script lang="ts">
	/* 남은 수를 끝까지 뻗은 가지 그림. 맨 위의 판(뿌리)은 그리지 않는다. 선은 위 가운데에서 내려온다. */
	import Mini from './Mini.svelte';
	import { word } from './words';
	import type { Known, Node, Step } from './algo';
	interface Props {
		tree: readonly Node[]; know: readonly Known[]; seen: ReadonlySet<number>; cut: ReadonlySet<number>;
		/** 지금 값이 올라가는 걸음 */
		now: Step | null;
		/** 둘 다 최선일 때 지나갈 길 */
		way: ReadonlySet<number>;
		/** 안 본 가지의 값도 보인다 */
		reveal: boolean;
		/** 그림의 너비와 왼쪽 이름표 자리 */
		width: number; inset: number;
	}
	let { tree, know, seen, cut, now, way, reveal, width, inset }: Props = $props();

	const CAP = [0, 58, 46, 46, 46];
	const geo = $derived.by(() => {
		const x = new Array<number>(tree.length).fill(0), deep = Math.max(...tree.map((n) => n.depth));
		let slot = 0;
		const place = (i: number): number => { const q = tree[i].kids.map(place); return (x[i] = q.length ? (q[0] + q[q.length - 1]) / 2 : slot++ + 0.5); };
		place(0);
		const room = width - inset, u = Math.min(112, room / slot), left = inset + (room - u * slot) / 2;
		tree.forEach((_, i) => (x[i] = left + x[i] * u));
		const rows: { y: number; size: number; tag: boolean; single: boolean }[] = [{ y: 0, size: 0, tag: false, single: false }];
		let y = 0;
		for (let d = 1; d <= deep; d++) {
			const at = tree.filter((n) => n.depth === d), gap = Math.min(...at.slice(1).map((n, i) => x[n.id] - x[at[i].id]), 112);
			const only = rows[d - 1].single, size = Math.max(11, Math.min(CAP[d], gap - (gap < 20 ? 3 : 5))), tag = at.some((n) => n.kids.length !== 1);
			y += only || at.every((n) => tree[n.up].kids.length === 1) ? 10 : inset ? 41 : 56;
			rows.push({ y: y + size / 2, size, tag, single: !tag });
			y += size + (tag ? 18 : 0);
		}
		return { x, rows, height: Math.ceil(y + 2), close: u < 16 };
	});
	/* close: 휴대전화처럼 좁은 화면. 맨 아래 작은 판들의 +1, −1 이 옆 글자와 붙으므로 부호만 적는다 */
	const top = (n: Node) => geo.rows[n.depth].y - geo.rows[n.depth].size / 2;
	const foot = (n: Node) => (n.depth ? geo.rows[n.depth].y + geo.rows[n.depth].size / 2 + (n.kids.length > 1 ? 18 : 0) : 0);
	const TURN = ['', '상대 차례', '내 차례', '상대 차례'];
</script>

<svg {width} height={geo.height} viewBox="0 0 {width} {geo.height}" role="img" aria-label="남은 칸을 번갈아 채워 나올 수 있는 판 {tree.length}개를 위에서 아래로 뻗은 가지로 그린 그림">
	{#each tree as n (n.id)}
		{#if n.up >= 0}
			{const p = $derived(tree[n.up])}
			{const off = $derived(!seen.has(n.id))}
			{const x0 = $derived(geo.x[p.id])}{const y0 = $derived(foot(p))}{const x1 = $derived(geo.x[n.id])}{const y1 = $derived(top(n))}
			<line class={['edge', { off, way: now ? now.id === n.id : way.has(n.id) && way.has(p.id) }]} x1={x0} y1={y0} x2={x1} y2={y1} />
			{#if cut.has(n.id) && !cut.has(p.id)}
				{const L = $derived(Math.hypot(x1 - x0, y1 - y0) || 1)}{const ux = $derived((x1 - x0) / L)}{const uy = $derived((y1 - y0) / L)}
				<g class="snip" transform="translate({x0 + ux * 15} {y0 + uy * 15}) rotate({(Math.atan2(uy, ux) * 180) / Math.PI})"><path d="M-2 -5V5M2 -5V5" /></g>
			{/if}
		{/if}
	{/each}
	{#each tree as n (n.id)}
		{#if n.depth}
			{const r = $derived(geo.rows[n.depth])}
			{const off = $derived(!seen.has(n.id))}
			{const show = $derived(off && reveal && cut.has(n.id))}
			{const k = $derived(show ? { lo: n.truth, hi: n.truth } : know[n.id])}
			<g class={{ off, show }} transform="translate({geo.x[n.id]} {r.y})">
				<Mini board={n.board} at={n.at} size={r.size} know={k} focus={now?.id === n.id} />
				{#if n.kids.length !== 1 && (!off || show)}<text class={{ tight: r.size < 20 }} y={r.size / 2 + 13.5} text-anchor="middle">{geo.close && r.size < 20 ? word(k).replace('1', '') : word(k)}</text>{/if}
			</g>
		{/if}
	{/each}
	{#each geo.rows as r, d (d)}
		{#if d > 0 && !r.single && d < geo.rows.length - 1}
			{#if inset}
				<text class="turn" x="0" y={r.y - 2}>{TURN[d]}</text><text x="0" y={r.y + 15}>{d % 2 ? '가장 작은 값' : '가장 큰 값'}</text>
			{:else}
				<text class="turn halo" x="0" y={r.y - r.size / 2 - 9}>{TURN[d]} · {d % 2 ? '가장 작은 값' : '가장 큰 값'}</text>
			{/if}
		{/if}
	{/each}
</svg>

<style>
	svg { overflow: visible; margin-inline: auto; }
	.edge { stroke: var(--rule2); stroke-width: 1.5; }
	.edge.off { stroke-dasharray: 3 4; opacity: 0.7; }
	.way { stroke: var(--model); stroke-width: 3; }
	.snip path { stroke: var(--ink); stroke-width: 1.75; fill: none; }
	.off { opacity: 0.26; }
	.off.show { opacity: 0.62; }
	text { font-size: 13px; font-variant-numeric: tabular-nums; }
	g text { fill: var(--ink); font-weight: 550; }
	text.tight { font-size: 11px; letter-spacing: -0.03em; }
	.turn { font-weight: 650; fill: var(--ink); }
	.halo { paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; }
</style>
