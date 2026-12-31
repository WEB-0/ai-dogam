<script lang="ts" module>
	import type { Tone } from '#kit';
	/** 시간축 위의 값들. x 를 주지 않으면 x0 부터 dx 시간 간격 */
	interface Along { x0?: number; dx?: number; x?: ArrayLike<number> }
	export interface Line extends Along {
		y: ArrayLike<number>; tone: Tone; width?: number; dash?: boolean; opacity?: number;
		/** 점의 반지름. 있으면 값마다 점을 찍는다 */ dot?: number;
		/** 점만 찍고 잇지 않는다 */ loose?: boolean;
		/** 점마다 진한 정도 0–1 */ fade?: ArrayLike<number>;
		/** 속이 빈 점 */ hollow?: boolean;
	}
	/** 두 값 사이를 잇는 세로선. 빗나간 만큼을 보일 때 쓴다 */
	export interface Gaps { x: ArrayLike<number>; a: ArrayLike<number>; b: ArrayLike<number>; tone: Tone }
	export interface Area extends Along { lo: ArrayLike<number>; hi: ArrayLike<number>; tone: Tone; opacity?: number }
</script>

<script lang="ts">
	/* 시간축 그림 한 줄. 큰 그림과 그 아래 작은 그림들이 같은 가로 눈금을 써서 위아래로 같은 시각끼리 놓인다. */
	import type { Snippet } from 'svelte';
	import { alpha, clamp, Handle, mark, Plot, type Scale } from '#kit';
	import { DAY, DOW, stamp, when } from './series.ts';

	interface Props {
		from: number; to: number;
		y: [number, number];
		label: string;
		height: number;
		lines?: Line[];
		areas?: Area[];
		gaps?: Gaps;
		now?: number;
		/** 있으면 ‘지금’ 선에 손잡이를 단다. 끌고 있는 동안에는 held 가 참이다 */
		onnow?: (h: number, held: boolean) => void;
		/** 손잡이를 놓았을 때 */
		onend?: () => void;
		min?: number; max?: number;
		/** 손잡이가 멈추는 간격(시간) */
		snap?: number;
		/** ‘지금’ 옆에 적을 글자. 없으면 날짜와 시각 */
		tag?: string;
		/** 아래에 요일과 날짜를 적는다 */
		days?: boolean;
		/** 세로축 위에 가로로 적는 이름(큰 그림) */
		ylabel?: string;
		/** 왼쪽 여백에 적는 짧은 이름(작은 그림). 세 글자까지 */
		title?: string;
		yticks?: number[];
		fy?: (v: number) => string;
		children?: Snippet<[Scale]>;
	}
	let { from, to, y, label, height, lines = [], areas = [], gaps, now, onnow, onend, min = from, max = to, snap = 1, tag, days = false, ylabel, title, yticks, fy, children: over }: Props = $props();

	const at = (a: Along, i: number) => (a.x ? a.x[i] : (a.x0 ?? 0) + i * (a.dx ?? 1));
	const dayStarts = $derived.by(() => { const out: number[] = []; for (let d = Math.ceil(from / DAY) * DAY; d < to; d += DAY) out.push(d); return out; });
	const stop = (x: number) => clamp(Math.round(x / snap) * snap, min, max);

	function trace(g: CanvasRenderingContext2D, s: Scale, a: Along, v: ArrayLike<number>, back = false) {
		let pen = false;
		const n = v.length;
		for (let k = 0; k < n; k++) {
			const i = back ? n - 1 - k : k, x = at(a, i);
			if (x < from - 60 || x > to + 60) continue;
			if (!Number.isFinite(v[i])) { pen = false; continue; }
			if (pen || back) g.lineTo(s.x(x), s.y(v[i])); else g.moveTo(s.x(x), s.y(v[i]));
			pen = true;
		}
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.save();
		g.beginPath(); g.rect(s.l, s.t - 6, s.r - s.l, s.b - s.t + 7); g.clip();
		g.fillStyle = c.paper2;
		for (const d of dayStarts) if (when(d).dow > 4) g.fillRect(s.x(d), s.t - 6, s.ux * DAY + 0.5, s.b - s.t + 6);
		if (y[0] < 0 && y[1] > 0) { g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke(); }
		for (const a of areas) { g.fillStyle = alpha(c[a.tone], a.opacity ?? 0.16); g.beginPath(); trace(g, s, a, a.hi); trace(g, s, a, a.lo, true); g.closePath(); g.fill(); }
		g.lineJoin = 'round'; g.lineCap = 'round';
		if (gaps) { g.strokeStyle = c[gaps.tone]; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < gaps.x.length; i++) { g.moveTo(s.x(gaps.x[i]), s.y(gaps.a[i])); g.lineTo(s.x(gaps.x[i]), s.y(gaps.b[i])); } g.stroke(); }
		for (const l of lines) {
			g.globalAlpha = l.opacity ?? 1;
			g.strokeStyle = c[l.tone]; g.lineWidth = l.width ?? 2; g.setLineDash(l.dash ? [5, 5] : []);
			if (!l.loose) { g.beginPath(); trace(g, s, l, l.y); g.stroke(); }
			g.setLineDash([]);
			if (l.dot) for (let i = 0; i < l.y.length; i++) {
				const x = at(l, i);
				if (x < from || x > to || !Number.isFinite(l.y[i])) continue;
				if (l.fade) g.globalAlpha = l.fade[i];
				if (l.hollow) { g.beginPath(); g.arc(s.x(x), s.y(l.y[i]), l.dot, 0, 7); g.fillStyle = c.paper; g.fill(); g.lineWidth = 1.6; g.stroke(); }
				else mark(g, s.x(x), s.y(l.y[i]), l.dot, c[l.tone], l.dot > 2.5 ? c.paper : undefined);
			}
		}
		g.restore();
	}
</script>

<Plot x={[from, to]} {y} axes={days ? true : 'y'} aspect={0.01} maxHeight={height} {label} {draw} {ylabel} {yticks} {fy} xticks={[]} onpress={onnow ? (p) => onnow(stop(p.x), false) : undefined}>
	{#snippet children(s)}
		{const letters = $derived(s.ux * DAY >= 21)}
		<!-- 하루가 좁으면 ‘8/13’이 이웃한 요일에 붙으므로 조금 작게 적는다 -->
		{const small = $derived(letters && s.ux * DAY < 27 ? '12px' : undefined)}
		{#if days}
			{#each dayStarts as d (d)}
				{const w = $derived(when(d))}
				{#if w.dow === 0}
					<line class="tick" x1={s.x(d)} x2={s.x(d)} y1={s.b} y2={s.b + 5} />
					<text class="date" x={s.x(d) + (letters ? (s.ux * DAY) / 2 : 0)} y={s.b + 19} text-anchor="middle" style:font-size={small}>{w.month}/{w.day}</text>
				{:else if letters}<text class="day" x={s.x(d + 12)} y={s.b + 19} text-anchor="middle" style:font-size={small}>{DOW[w.dow]}</text>{/if}
			{/each}
		{/if}
		<!-- 맨 위 눈금과 붙지 않게 띄운다 -->
		{#if title}<text class="title" x="0" y={Math.min(s.t + 5, (yticks?.length ? s.y(Math.max(...yticks)) : s.b) - 15)}>{title}</text>{/if}
		{#if now !== undefined}
			<line class="now" x1={s.x(now)} x2={s.x(now)} y1={s.t - (onnow ? 6 : 12)} y2={s.b} />
			{#if onnow}
				{const left = $derived(s.x(now) > s.r - 150)}
				<text class="tag" x={s.x(now) + (left ? -15 : 15)} y={s.t + 5} text-anchor={left ? 'end' : 'start'}>{tag ?? `지금 ${stamp(now)}`}</text>
				<Handle s={{ ...s, grid: snap }} x={now} y={y[1]} axis="x" bx={[min, max]} label="지금" onmove={(p) => onnow(stop(p.x), true)} {onend} />
			{/if}
		{/if}
		{@render over?.(s)}
	{/snippet}
</Plot>

<style>
	.day { font-size: 13px; fill: var(--ink3); }
	.date { font-size: 13px; font-weight: 550; fill: var(--ink2); font-variant-numeric: tabular-nums; }
	.title { font-size: 13px; font-weight: 600; fill: var(--ink); }
	.tick { stroke: var(--rule2); }
	.now { stroke: var(--hand); stroke-width: 2; pointer-events: none; }
	.tag { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
</style>
