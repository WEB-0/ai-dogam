<script lang="ts">
	/* 독자가 끌어 옮기는 점. 언제나 주황. 키보드 화살표로도 움직인다. Plot 의 children 안에서 쓴다. */
	import type { Scale } from './scale';
	import { openSvg } from './a11y';
	import { clamp } from './math';
	import type { Tone } from './theme.svelte';
	interface Props {
		s: Scale; x: number; y: number; label: string;
		onmove: (p: { x: number; y: number }) => void;
		onend?: () => void;
		axis?: 'both' | 'x' | 'y';
		r?: number;
		/** 움직일 수 있는 범위. 없으면 그림 안 */
		bx?: [number, number]; by?: [number, number];
		text?: string;
		/** 점의 속을 무리 색 등으로 칠할 때. 테두리는 그대로 주황이라 끌 수 있음을 알 수 있다 */
		tone?: Tone;
		/** 점 안의 짧은 글자 */
		inner?: string;
	}
	let { s, x, y, label, onmove, onend, axis = 'both', r = 9, bx, by, text, tone, inner }: Props = $props();
	let held = $state(false);
	const short = (v: number) => String(+v.toFixed(2));
	const lim = (p: { x: number; y: number }) => {
		const [x0, x1] = bx ?? s.xd, [y0, y1] = by ?? s.yd;
		const snap = (v: number) => (s.grid ? Math.round(v / s.grid) * s.grid : v);
		return { x: axis === 'y' ? x : clamp(snap(p.x), Math.min(x0, x1), Math.max(x0, x1)), y: axis === 'x' ? y : clamp(snap(p.y), Math.min(y0, y1), Math.max(y0, y1)) };
	};
	function down(e: PointerEvent) { held = true; (e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault(); (e.currentTarget as SVGElement).focus({ preventScroll: true }); }
	function move(e: PointerEvent) {
		if (!held) return;
		const svg = (e.currentTarget as SVGElement).ownerSVGElement!, box = svg.getBoundingClientRect();
		onmove(lim({ x: s.ix(((e.clientX - box.left) / box.width) * s.w), y: s.iy(((e.clientY - box.top) / box.height) * s.h) }));
	}
	function up() { if (held) { held = false; onend?.(); } }
	function key(e: KeyboardEvent) {
		const k = e.shiftKey ? 5 : 1, dx = s.grid ? s.grid * k : ((s.xd[1] - s.xd[0]) / 100) * k, dy = s.grid ? s.grid * k * Math.sign(s.yd[1] - s.yd[0]) : ((s.yd[1] - s.yd[0]) / 100) * k;
		const d: Record<string, [number, number]> = { ArrowLeft: [-dx, 0], ArrowRight: [dx, 0], ArrowUp: [0, dy], ArrowDown: [0, -dy] };
		const v = d[e.key];
		if (!v) return;
		e.preventDefault();
		onmove(lim({ x: x + v[0], y: y + v[1] }));
		onend?.();
	}
</script>

<g {@attach openSvg} data-grab class={['handle', { held }]} transform="translate({s.x(x)} {s.y(y)})" tabindex="0" role="slider" aria-label={label} aria-valuenow={axis === 'y' ? y : x} aria-valuetext={axis === 'x' ? short(x) : axis === 'y' ? short(y) : `가로 ${short(x)}, 세로 ${short(y)}`} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
	<circle class="hit" r="24" />
	<circle class="halo" r={r + 7} />
	{#if tone}<circle class="ring" r={r + 4.5} />{/if}
	<circle class="dot" {r} style:fill={tone ? `var(--${tone})` : undefined} />
	{#if inner}<text class="inner" text-anchor="middle" dy="0.36em">{inner}</text>{/if}
	{#if axis === 'x'}<path class="grip" d="M-3 -3 -6 0 -3 3M3 -3 6 0 3 3" />{:else if axis === 'y'}<path class="grip" d="M-3 -3 0 -6 3 -3M-3 3 0 6 3 3" />{/if}
	{#if text}<text x={r + 8} y="5">{text}</text>{/if}
</g>

<style>
	.handle { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.halo { fill: var(--hand); opacity: 0; transition: opacity 0.15s; }
	.handle:hover .halo, .handle:focus-visible .halo { opacity: 0.2; }
	.held .halo { opacity: 0.28; }
	.dot { fill: var(--hand); stroke: var(--paper); stroke-width: 2; }
	.ring { fill: var(--hand); }
	.inner { font-size: 13px; font-weight: 700; fill: #fff; stroke: none; }
	.grip { fill: none; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
	text:not(.inner) { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
</style>
