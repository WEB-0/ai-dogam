<script lang="ts">
	/* 위에서 내려다본 산 지도. 짙을수록 높다. 안개를 켜면 가 본 곳의 둘레만 보인다. */
	import type { Snippet } from 'svelte';
	import { contours, GROUP, mark, MARKS, paintField, Plot, rgba, text, Toggle, type Scale } from '#kit';
	import { DEPTH, height, PEAKS, spotOf, WIDTH, type Spot } from './mountain.ts';
	interface Props {
		label: string;
		/** 가 본 자리. 안개를 켜면 이 둘레만 보인다 */
		seen: readonly Spot[];
		fog: boolean;
		onfog?: (on: boolean) => void;
		/** 250 m 간격의 자리마다 봉우리 번호. 주면 땅을 그 봉우리의 색으로 칠한다 */
		tint?: ArrayLike<number> | null;
		/** 봉우리마다 높이 위에 적을 말 */
		notes?: readonly string[] | null;
		/** 봉우리를 저마다 다른 모양과 색으로 그린다. 점이 어느 봉우리의 것인지 보일 때 */
		kinds?: boolean;
		over?: (g: CanvasRenderingContext2D, s: Scale) => void;
		children?: Snippet<[Scale]>;
		/** 지도 안을 눌렀다 뗐을 때. 화면을 넘기려고 스친 것은 세지 않는다 */
		ontap?: (p: Spot) => void;
		maxHeight?: number;
	}
	let { label, seen, fog = $bindable(), onfog, tint = null, notes = null, kinds = !!tint, over, children, ontap, maxHeight = 400 }: Props = $props();

	const LOW = 70, HIGH = 980, LINES = Array.from({ length: 9 }, (_, i) => 100 * (i + 1));
	const CLEAR = 0.4; // 한 자리에서 보이는 둘레 (km)
	const sheet = (g: CanvasRenderingContext2D, s: Scale, cv: HTMLCanvasElement) => {
		const k = g.canvas.width / s.w;
		cv.width = g.canvas.width; cv.height = g.canvas.height; // 크기를 다시 정하면 앞서 그린 것이 지워진다
		const q = cv.getContext('2d')!; q.setTransform(k, 0, 0, k, 0, 0);
		return q;
	};
	/* 땅은 바뀌지 않는 한 한 번만 그려 두고 붙여 쓴다 */
	let land: { key: string; tint: ArrayLike<number> | null; cv: HTMLCanvasElement } | null = null;
	function ground(g: CanvasRenderingContext2D, s: Scale) {
		const key = [s.w, s.h, s.c.paper, g.canvas.width].join();
		if (land?.key !== key || land.tint !== tint) {
			const cv = land?.cv ?? document.createElement('canvas'), q = sheet(g, s, cv), t = tint;
			paintField(q, s, (x, y) => {
				const u = Math.max(0, (height(x, y) - LOW) / (HIGH - LOW));
				return t ? rgba(s.c[GROUP[t[spotOf({ x: Math.min(WIDTH, Math.max(0, x)), y: Math.min(DEPTH, Math.max(0, y)) })]]], 0.2 + 0.4 * u) : rgba(s.c.good, 0.03 + 0.62 * u ** 1.25);
			}, t ? 2 : 3, !t);
			contours(q, s, height, LINES, s.c.ink3 + '70', 1, 5);
			land = { key, tint, cv };
		}
		g.drawImage(land.cv, 0, 0, s.w, s.h);
	}
	let mist: HTMLCanvasElement | undefined;
	function cover(g: CanvasRenderingContext2D, s: Scale, at: readonly Spot[]) {
		const cv = (mist ??= document.createElement('canvas')), q = sheet(g, s, cv);
		q.fillStyle = s.c.rule; q.fillRect(s.l - 1, s.t - 1, s.r - s.l + 2, s.b - s.t + 2);
		q.globalCompositeOperation = 'destination-out'; q.fillStyle = s.c.ink;
		q.beginPath();
		for (const p of at) { q.moveTo(s.x(p.x) + CLEAR * s.ux, s.y(p.y)); q.ellipse(s.x(p.x), s.y(p.y), CLEAR * s.ux, CLEAR * s.uy, 0, 0, 7); }
		q.fill();
		g.drawImage(cv, 0, 0, s.w, s.h);
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		ground(g, s);
		if (fog) cover(g, s, seen);
		const shown = PEAKS.map((p, i) => ({ p, i, x: s.x(p.x), y: s.y(p.y) })).filter(({ p }) => !fog || seen.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < CLEAR));
		for (const { i, x, y } of shown) mark(g, x, y, i === 0 ? 7 : 5.5, kinds ? s.c[GROUP[i]] : s.c.ink, s.c.paper, kinds ? MARKS[i] : 'tri');
		over?.(g, s);
		/* 높이는 맨 나중에. 걸어간 자국이나 다른 점에 가려지지 않는다 */
		for (const { p, i, x, y } of shown) {
			text(g, `${p.z} m`, x, y - 18, s.c.ink, { size: i === 0 ? 15 : 13, weight: i === 0 ? 700 : 600, align: 'center', halo: s.c.paper });
			if (notes?.[i]) text(g, notes[i], x, y - 38, s.c.ink, { size: 18, weight: 700, align: 'center', halo: s.c.paper });
		}
	}
	function tap(p: Spot, e: PointerEvent) { if (e.type === 'pointerup' && p.x > -0.1 && p.x < WIDTH + 0.1 && p.y > -0.1 && p.y < DEPTH + 0.1) ontap?.(p); }
</script>

<div class="map">
	<Plot x={[0, WIDTH]} y={[0, DEPTH]} {label} aspect={1.9} {maxHeight} xlabel="가로 (km)" ylabel="세로 (km)" xticks={[0, 1, 2, 3, 4, 5, 6, 7, 8]} yticks={[0, 1, 2, 3, 4]} {draw} {children} onpress={ontap ? () => {} : undefined} onrelease={tap} cursor={ontap ? 'crosshair' : undefined} />
	<div class="fog"><Toggle label="안개" bind:checked={fog} onchange={onfog} /></div>
</div>

<style>
	.map { position: relative; }
	.fog { position: absolute; top: -9px; right: 12px; }
</style>
