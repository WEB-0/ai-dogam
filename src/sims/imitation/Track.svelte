<script lang="ts">
	/* 위에서 내려다본 길 하나와 그 위의 차. 빗금은 겪어 보지 못한 자리, 점은 배운 자리, 파란 선은 모델이 달리는 길이다. */
	import type { Snippet } from 'svelte';
	import { arrow, clamp, fit, mark, openSvg, Plot, text, type Scale } from '#kit';
	import { guide, type Run, type Trip } from './algo';
	import { A, aim, H, HALF, N, near, place, W, type Car } from './road';

	interface Props { title: string; result: string; runs: readonly Run[]; trip?: Trip; /** 출발해서 달린 거리(m) */ t: number; /** 차를 놓은 자리 */ from: Car; onmove: (c: Car) => void; onend: () => void; /** 지도 밑에 놓을 것 */ below: Snippet }
	let { title, result, runs, trip, t, from, onmove, onend, below }: Props = $props();
	const at = $derived(trip ? Math.min(t, trip.path.length - 1) : 0), car = $derived(trip ? trip.path[at] : from);

	/** 배운 자취에서 이 거리 안쪽이면 겪어 본 자리로 친다 */
	const KNOWN = 0.9;
	const side = (off: number) => Array.from({ length: N }, (_, i) => place(i, off)), outer = side(-HALF), inner = side(HALF);
	const line = (s: Scale, p: readonly { x: number; y: number }[], a = 0, b = p.length) => { const q = new Path2D(); for (let i = a; i < b; i++) q.lineTo(s.x(p[i].x), s.y(p[i].y)); return q; };
	const stroke = (g: CanvasRenderingContext2D, p: Path2D, tone: string, w: number, see = 1) => { g.lineJoin = g.lineCap = 'round'; g.globalAlpha = see; g.strokeStyle = tone; g.lineWidth = w; g.stroke(p); g.globalAlpha = 1; };

	/** 길과 배운 자리. 차가 달리는 동안에는 그대로이므로 한 번 그려 두고 베낀다 */
	function ground(s: Scale) {
		const cv = document.createElement('canvas'), g = fit(cv, s.w, s.h), c = s.c, a = line(s, outer), b = line(s, inner), band = new Path2D(); a.closePath(); b.closePath(); band.addPath(a); band.addPath(b);
		g.fillStyle = c.paper2; g.fillRect(0, 0, s.w, s.h); g.fillStyle = c.paper; g.fill(band, 'evenodd');
		/* 길 위에서 겪어 보지 못한 자리만 빗금으로 남긴다 */
		g.save(); g.clip(band, 'evenodd');
		const hatch = new Path2D(); for (let x = 0; x < s.w + s.h; x += 9.9) { hatch.moveTo(x, 0); hatch.lineTo(x - s.h, s.h); }
		stroke(g, hatch, c.rule2, 1.5); for (const r of runs) stroke(g, line(s, r.path), c.paper, 2 * KNOWN * s.ux);
		g.restore();
		stroke(g, a, c.ink3, 1.5); stroke(g, b, c.ink3, 1.5);
		stroke(g, line(s, [outer[0], inner[0]]), c.ink2, 2.5); text(g, '출발선', s.x(outer[0].x), s.y(outer[0].y) + 14, c.ink2, { align: 'center', halo: c.paper2 });
		for (const r of runs) if (!r.fixed) for (const p of r.spots) mark(g, s.x(p.x), s.y(p.y), 1.8, c.ink2);
		/* 사람이 단 답은 사람이 향할 쪽을 가리키는 작은 화살촉 */
		const heads = new Path2D(); for (const r of runs) if (r.fixed) for (const p of r.spots) { const [dx, dy] = aim(p), m = Math.hypot(dx, dy), u = dx / m, v = -dy / m, x = s.x(p.x), y = s.y(p.y); heads.moveTo(x + 5 * u, y + 5 * v); heads.lineTo(x - 3.5 * u - 2.7 * v, y - 3.5 * v + 2.7 * u); heads.lineTo(x - 3.5 * u + 2.7 * v, y - 3.5 * v - 2.7 * u); heads.closePath(); }
		g.fillStyle = c.good; g.fill(heads);
		return cv;
	}
	let still: { cv: HTMLCanvasElement; runs: readonly Run[]; s: Scale } | undefined;
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		if (still?.runs !== runs || still.s !== s || still.cv.width !== g.canvas.width) still = { cv: ground(s), runs, s };
		g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(still.cv, 0, 0); g.restore();
		if (!trip) return;
		const c = s.c, { path, out } = trip, cut = out < 0 ? path.length : out + 1;
		stroke(g, line(s, path, at, cut), c.model, 2, 0.7); if (out >= 0) stroke(g, line(s, path, Math.max(at, out)), c.err, 2, 0.7);
		stroke(g, line(s, path, 0, Math.min(at + 1, cut)), c.model, 3); if (out >= 0 && at > out) stroke(g, line(s, path, out, at + 1), c.err, 3);
		if (out >= 0) mark(g, s.x(path[out].x), s.y(path[out].y), 5.5, c.err, undefined, 'cross');
		/* 지금 자리에서 사람이라면 갈 길 */
		const p = guide(car, 9), n = p.length - 1; stroke(g, line(s, p, 2, n), c.good, 2.4); arrow(g, s.x(p[n - 1].x), s.y(p[n - 1].y), s.x(p[n].x), s.y(p[n].y), c.good, 2.4, 9);
	}

	let held = $state(false), dragged = false;
	const put = (x: number, y: number) => { x = clamp(x, 0.5, W - 0.5); y = clamp(y, 0.5, H - 0.5); onmove({ x, y, a: A[near(x, y).i] }); };
	function move(e: PointerEvent, s: Scale) {
		if (!held) return;
		const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); dragged = true;
		put(s.ix(((e.clientX - box.left) / box.width) * s.w), s.iy(((e.clientY - box.top) / box.height) * s.h));
	}
	function drop() { if (held && dragged) onend(); held = dragged = false; }
	function key(e: KeyboardEvent) {
		const d = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, 0.5], ArrowDown: [0, -0.5] }[e.key]; if (!d) return;
		e.preventDefault(); put(car.x + d[0] * (e.shiftKey ? 4 : 1), car.y + d[1] * (e.shiftKey ? 4 : 1));
	}
</script>

<div>
	<p><b>{title}</b><span>{#if trip && trip.out >= 0}<svg class="x" width="11" height="11" viewBox="-5.5 -5.5 11 11" aria-hidden="true"><path d="M-4-4L4 4M-4 4L4-4" /></svg>{/if}{result}</span></p>
	<Plot x={[0, W]} y={[0, H]} square axes={false} aspect={W / H} maxHeight={330} label="{title}. 위에서 내려다본 고리 모양의 굽은 길과 차. {result}" {draw}>
		{#snippet children(s)}
			<g {@attach openSvg} data-grab class={['car', { held }]} transform="translate({s.x(car.x)} {s.y(car.y)})" tabindex="0" role="slider" aria-label="차. 끌어서 옮길 수 있음 ({title})" aria-valuenow={Math.round(car.x)} aria-valuetext="길 가운데에서 {Math.abs(near(car.x, car.y).off).toFixed(1)} m"
				onpointerdown={(e) => { held = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); }} onpointermove={(e) => move(e, s)} onpointerup={drop} onpointercancel={drop} onkeydown={key}>
				<circle class="hit" r="24" /><circle class="halo" r="20" />
				<g transform="rotate({(-car.a * 180) / Math.PI}) scale({s.ux})"><rect class="body" x="-2.2" y="-1.05" width="4.4" height="2.1" rx="0.55" /><path class="glass" d="M0.35 -0.8 1.05 -0.65V0.65L0.35 0.8Z" /></g>
			</g>
		{/snippet}
	</Plot>
	<div class="below">{@render below()}</div>
</div>

<style>
	p { margin: 0 0 6px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 12px; font-size: 15px; line-height: 1.5; }
	span { font-size: 14px; color: var(--ink2); font-variant-numeric: tabular-nums; }
	.below { min-height: 44px; margin-top: 2px; display: flex; align-items: center; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.x { display: inline-block; vertical-align: -1px; margin-right: 5px; fill: none; stroke: var(--err); stroke-width: 2.6; }
	.car { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.halo { fill: var(--hand); opacity: 0; transition: opacity 0.15s; }
	.car:hover .halo, .car:focus-visible .halo { opacity: 0.2; }
	.held .halo { opacity: 0.28; }
	.body { fill: var(--hand); stroke: var(--paper); stroke-width: 0.25; }
	.glass { fill: var(--paper); }
</style>
