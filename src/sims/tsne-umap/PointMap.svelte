<script lang="ts">
	/* 지도 한 장. 손글씨는 숫자 도장으로, 나머지는 점으로 찍는다. 고른 점에서 본디 가장 가까운 점들까지 선을 잇는다. 누르면 가장 가까운 점이 골라진다. */
	import type { Snippet } from 'svelte';
	import { alpha, GROUP, mark, MARKS, Plot, type Scale } from '#kit';
	import { ready, stamp } from '../../worlds/dimension/stamp.ts';

	interface Props {
		/** [x0, y0, x1, y1, …] */
		at: ArrayLike<number>;
		/** 어떤 숫자인지, 또는 몇째 무리인지 */
		y: readonly number[];
		kind: 'digit' | 'plain' | 'group';
		label: string;
		picked?: number;
		links?: readonly number[];
		onpick?: (i: number) => void;
		aspect: number;
		children?: Snippet<[Scale]>;
	}
	let { at, y, kind, label, picked = -1, links = [], onpick, aspect, children: extra }: Props = $props();

	/* 글꼴이 늦게 오면 한 번 더 그린다 */
	let fonts = $state(0);
	$effect(() => { if (kind === 'digit' && !ready()) document.fonts.ready.then(() => fonts++); });

	const box = $derived.by(() => {
		let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
		for (let i = 0; i < y.length; i++) { x0 = Math.min(x0, at[2 * i]); x1 = Math.max(x1, at[2 * i]); y0 = Math.min(y0, at[2 * i + 1]); y1 = Math.max(y1, at[2 * i + 1]); }
		const p = (kind === 'group' ? 0.09 : 0.035) * Math.max(x1 - x0, y1 - y0);
		return { x: [x0 - p, x1 + p] as [number, number], y: [y0 - p, y1 + p] as [number, number] };
	});
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		void fonts;
		const X = (i: number) => s.x(at[2 * i]), Y = (i: number) => s.y(at[2 * i + 1]), near = new Set(links), size = s.w < 400 ? 13 : 14;
		for (let i = 0; i < y.length; i++) {
			if (i === picked || near.has(i)) continue;
			if (kind === 'digit') stamp(g, s.c, y[i], X(i), Y(i), size, near.size ? 0.7 : 1);
			else mark(g, X(i), Y(i), kind === 'group' ? 3.6 : 4, kind === 'group' ? s.c[GROUP[y[i]]] : s.c.ink3, s.c.paper, kind === 'group' ? MARKS[y[i]] : 'dot');
		}
		if (picked < 0) return;
		g.strokeStyle = s.c.ink; g.lineWidth = 1.5; g.beginPath();
		for (const i of near) { g.moveTo(X(picked), Y(picked)); g.lineTo(X(i), Y(i)); }
		g.stroke();
		for (const i of near) {
			if (kind !== 'digit') { mark(g, X(i), Y(i), 4.6, s.c.ink, s.c.paper); continue; }
			g.fillStyle = s.c.paper; g.lineWidth = 1.5; g.beginPath(); g.arc(X(i), Y(i), size * 0.64, 0, 7); g.fill(); g.stroke();
			stamp(g, s.c, y[i], X(i), Y(i), size);
		}
		const r = kind === 'digit' ? size * 0.86 : 7.5;
		g.fillStyle = s.c.paper; g.strokeStyle = s.c.hand; g.lineWidth = 3;
		g.beginPath(); g.arc(X(picked), Y(picked), r, 0, 7); g.fill(); g.fillStyle = alpha(s.c.hand, 0.12); g.fill(); g.stroke();
		if (kind === 'digit') stamp(g, s.c, y[picked], X(picked), Y(picked), size + 1);
	}
	function choose(p: { x: number; y: number }) {
		let b = 0, bd = Infinity;
		for (let i = 0; i < y.length; i++) { const d = (at[2 * i] - p.x) ** 2 + (at[2 * i + 1] - p.y) ** 2; if (d < bd) { bd = d; b = i; } }
		if (b !== picked) onpick?.(b);
	}
</script>

<Plot x={box.x} y={box.y} square axes={false} {aspect} maxHeight={370} {label} {draw} onpress={onpick ? choose : undefined} cursor={onpick ? 'pointer' : undefined}>
	{#snippet children(s)}{@render extra?.(s)}{/snippet}
</Plot>
