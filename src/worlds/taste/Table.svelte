<script module lang="ts">
	/** 별점표의 자리(px). children 안에서 표에 맞춰 그림을 덧그릴 때 쓴다 */
	export interface Geo {
		w: number; h: number;
		/** 휴대전화처럼 좁은가 */
		small: boolean;
		/** 책이 놓인 구역의 왼쪽 끝과 오른쪽 끝 */
		l: number; r: number;
		/** 책 한 줄의 너비 */
		cw: number;
		/** 책 이름 아래, 첫 독자 위의 빈 자리(above)가 시작하는 곳 */
		a: number;
		/** 첫 독자의 위쪽 끝 */
		t: number;
		x: (i: number) => number; cx: (i: number) => number;
		/** 독자 v 의 줄: 위쪽 끝, 높이, 가운데 */
		y: (v: number) => number; rh: (v: number) => number; cy: (v: number) => number;
		/** 숫자를 적을 만큼 큰 줄인가 */
		big: (v: number) => boolean;
		/** 크게 그린 앞줄(lead)이 모두 차지하는 높이. 없으면 0 */
		block: number;
		/** 화면의 x 에 있는 책 번호. 가장 가까운 책을 돌려준다 */
		book: (px: number) => number;
	}
</script>

<script lang="ts">
	/* 책 별점표. 세로줄이 책 16권, 가로줄이 독자 24명이다. 별점이 높을수록 짙은 먹색이고, 빈칸에는 어림한 값을 파랗게 적는다.
	   협업 필터링(차례가 바뀌는 표)과 행렬 분해(빈칸이 채워지는 표)가 함께 쓴다. */
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { fit, mix, text, theme } from '#kit';
	import { BOOK_GROUPS, BOOKS } from '../../data/ratings';
	import { N_BOOKS, READERS } from './table';

	interface Props {
		label: string;
		/** 독자 v 가 책 i 에 준 별점. 빈칸은 0 */
		value: (v: number, i: number) => number;
		/** 빈칸에 파랗게 적을 어림값 */
		guess?: (v: number, i: number) => number | null;
		/** 위에서부터 놓을 독자 번호. 바뀌면 줄이 미끄러져 옮겨 간다 */
		order?: readonly number[];
		/** 앞의 몇 줄을 크게 그릴까. 0이면 모든 줄이 같은 크기 */
		lead?: number;
		/** 독자 24줄이 차지하는 높이 */
		body?: number;
		/** 표의 왼쪽과 오른쪽에 비워 둘 자리. [넓은 화면, 좁은 화면] */
		left?: [number, number]; right?: [number, number];
		/** 책 이름과 첫 독자 사이에 비워 둘 자리 */
		above?: number;
		/** 옅게 물들일 책 (내가 별점을 준 책) */
		bands?: readonly boolean[];
		/** 고른 책 */
		picked?: number | null;
		/** 누른 책 i 와 독자 v. 책 이름이나 표 밖을 누르면 v 는 null */
		onpick?: (i: number, v: number | null) => void;
		/** 같은 캔버스에 덧그리기. 많은 숫자를 자주 고쳐 그릴 때 쓴다 */
		draw?: (g: CanvasRenderingContext2D, t: Geo) => void;
		/** 책 이름 위에 그릴 무리의 표시 */
		sign?: Snippet<[number]>;
		children?: Snippet<[Geo]>;
	}
	let { label, value, guess, order, lead = 0, body = 384, left = [58, 22], right = [0, 0], above = 0, bands, picked = null, onpick, draw, sign, children }: Props = $props();

	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	const HEAD = 116, GAP = 7;

	/* 줄의 자리. 앞의 lead 줄은 크게, 나머지는 남은 높이를 나누어 갖는다 */
	const split = $derived(lead > 0 && lead < READERS);
	const tall = $derived(split ? Math.min(25, (body - GAP - (READERS - lead) * 11.6) / lead) : body / READERS);
	const front = $derived(new Set(split ? (order ?? []).slice(0, lead) : []));
	const target = $derived.by(() => {
		const out = new Array<number>(READERS * 2), big = tall, rest = split ? (body - GAP - big * lead) / (READERS - lead) : big;
		let y = 0;
		for (let k = 0; k < READERS; k++) {
			const v = order ? order[k] : k, h = !split || k < lead ? big : rest;
			if (split && k === lead) y += GAP;
			out[v] = y; out[READERS + v] = h; y += h;
		}
		return out;
	});
	// svelte-ignore state_referenced_locally
	const place = new Tween(target, { easing: cubicOut });
	$effect(() => { place.set(target, { duration: prefersReducedMotion.current ? 0 : 520 }); });

	const geo: Geo = $derived.by(() => {
		const w = width || 828, small = w < 440, k = small ? 1 : 0, l = left[k], gap = w < 520 ? 4 : 9, r = w - right[k], cw = (r - l - 3 * gap) / N_BOOKS, a = HEAD, t = HEAD + above, now = place.current;
		const x = (i: number) => l + i * cw + Math.floor(i / 4) * gap;
		return {
			w, h: t + body + 1, small, l, r, cw, a, t, x, cx: (i) => x(i) + cw / 2,
			y: (v) => t + now[v], rh: (v) => now[READERS + v], cy: (v) => t + now[v] + now[READERS + v] / 2,
			big: (v) => (!split || front.has(v)) && now[READERS + v] >= 14.5, block: lead > 0 ? tall * lead : 0,
			book: (px) => { let best = 0; for (let i = 1; i < N_BOOKS; i++) if (Math.abs(x(i) + cw / 2 - px) < Math.abs(x(best) + cw / 2 - px)) best = i; return best; }
		};
	});
	const INK = [0, 0.06, 0.15, 0.27, 0.45, 0.82];

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, geo.w, geo.h), c = theme.c;
		if (bands) { g.fillStyle = c['hand-wash']; for (let i = 0; i < N_BOOKS; i++) if (bands[i]) g.fillRect(geo.x(i) - 0.5, geo.a, geo.cw + 1, geo.h - geo.a); }
		for (let v = 0; v < READERS; v++) {
			const y = geo.y(v), h = geo.rh(v), size = Math.min(geo.small ? 12 : 14, h - 2.6), write = geo.big(v);
			for (let i = 0; i < N_BOOKS; i++) {
				const s = value(v, i), x = geo.x(i);
				if (s) {
					g.fillStyle = mix(c.paper, c.ink, INK[s]);
					g.fillRect(x + 0.75, y + 0.75, geo.cw - 1.5, h - 1.5);
					if (write) text(g, String(s), x + geo.cw / 2, y + h / 2 + 0.7, s === 5 ? c.paper : c.ink, { size, weight: 600, align: 'center' });
					continue;
				}
				const p = guess?.(v, i);
				if (p !== null && p !== undefined) {
					g.fillStyle = c['model-wash'];
					g.fillRect(x + 0.75, y + 0.75, geo.cw - 1.5, h - 1.5);
					if (write) text(g, geo.cw < 20 ? String(Math.round(p)) : p.toFixed(1), x + geo.cw / 2, y + h / 2 + 0.7, c['model-ink'], { size: Math.min(size, geo.cw < 26 ? 11.5 : 13), weight: 600, align: 'center' });
				} else { g.strokeStyle = c.rule; g.lineWidth = 1; g.strokeRect(x + 1.25, y + 1.25, geo.cw - 2.5, h - 2.5); }
			}
		}
		draw?.(g, geo);
	});
	function press(e: MouseEvent) {
		if (!onpick) return;
		const box = (e.currentTarget as Element).getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
		let v: number | null = null;
		for (let k = 0; k < READERS; k++) if (py >= geo.y(k) && py < geo.y(k) + geo.rh(k)) v = k;
		if (px > geo.l - 4 && px < geo.r + 4) onpick(geo.book(px), v);
	}
</script>

<div class="taste" bind:clientWidth={width} style:height="{geo.h}px">
	<canvas bind:this={cv} style:width="{geo.w}px" style:height="{geo.h}px"></canvas>
	{#each BOOK_GROUPS as name, k (name)}
		<span class="group" style:left="{geo.x(k * 4)}px" style:width="{geo.x(k * 4 + 3) + geo.cw - geo.x(k * 4)}px">{@render sign?.(k)}{geo.cw < 28 ? ['해리 포터', '트와일라잇', '19세기', '사회 비판'][k] : name}</span>
	{/each}
	{#each BOOKS as b, i (i)}
		{#if onpick}<button type="button" class={{ spine: true, on: picked === i }} style:left="{geo.x(i)}px" style:width="{geo.cw}px" aria-pressed={picked === i} aria-label={b.short === b.title ? b.title : `${b.short}, ${b.title}`} onclick={() => onpick(i, null)}><span>{b.short}</span></button>
		{:else}<span class="spine" style:left="{geo.x(i)}px" style:width="{geo.cw}px"><span>{b.short}</span></span>{/if}
	{/each}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<svg width={geo.w} height={geo.h} viewBox="0 0 {geo.w} {geo.h}" role="group" aria-label={label} onclick={press} class={{ pick: !!onpick }}>{@render children?.(geo)}</svg>
</div>

<style>
	.taste { position: relative; }
	canvas, svg { position: absolute; left: 0; top: 0; display: block; }
	svg { overflow: visible; }
	svg.pick { cursor: pointer; }
	.group { position: absolute; top: 0; display: flex; justify-content: center; align-items: center; gap: 5px; height: 20px; border-bottom: 1px solid var(--rule2); font-size: 13px; line-height: 18px; color: var(--ink2); white-space: nowrap; }
	.spine { position: absolute; top: 24px; height: 90px; display: flex; justify-content: center; align-items: flex-end; margin: 0; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 500; line-height: 1; color: var(--ink); }
	.spine span { writing-mode: vertical-rl; text-orientation: upright; letter-spacing: -0.05em; word-spacing: -0.5em; white-space: nowrap; }
	button.spine { z-index: 1; cursor: pointer; }
	button.spine:hover { background: var(--paper2); }
	.spine.on { font-weight: 750; }
	@media (max-width: 520px) { .group { font-size: 12px; letter-spacing: -0.02em; } }
</style>
