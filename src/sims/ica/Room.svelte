<script lang="ts">
	/* 위에서 내려다본 방. 소리가 나는 두 자리와, 끌어 옮기는 마이크 둘.
	   띠가 굵을수록 그 소리가 그 마이크에 큰 몫으로 들린다. 점선은 다른 마이크와 두 소리가 같은 비율로 들리는 자리 */
	import { fit, Handle, paintField, pct, rgba, theme } from '#kit';
	import { frame } from '../../worlds/sound/picture.ts';
	import { BOUNCE, far, onto, ring, ROOM, share, SPOTS, type Pair, type Point } from './algo.ts';
	interface Props { mics: Pair<Point>; names: Pair<string>; mix: Pair<readonly number[]>; echo: boolean; held: 0 | 1; onmove: (i: 0 | 1, p: Point) => void }
	let { mics, names, mix, echo, held, onmove }: Props = $props();
	const id = $props.id();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const W = $derived(width || 260), s = $derived(frame(W, W, [0, ROOM], [0, ROOM], { l: 1, r: 1, t: 1, b: 1 }, theme.c));
	const h = $derived(share(mics[1 - held])), line = $derived(ring(h));
	/* 벽 하나에 부딪혀 온 길들. 벽 너머에 거울처럼 비친 자리에서 곧게 온 것과 같다. w 는 곧게 온 소리에 견준 크기 */
	const bounced = (p: Point, m: Point) => [0, ROOM].flatMap((w) => {
		const a = { x: 2 * w - p.x, y: p.y }, b = { x: p.x, y: 2 * w - p.y }, s = (w - m.x) / (a.x - m.x), t = (w - m.y) / (b.y - m.y), near = BOUNCE * far(p, m);
		return [{ x: w, y: m.y + s * (a.y - m.y), w: near / far(a, m) }, { x: m.x + t * (b.x - m.x), y: w, w: near / far(b, m) }];
	});
	const paths = $derived(echo ? SPOTS.flatMap((p, k) => mics.flatMap((m, i) => bounced(p, m).map((q) => ({ k, w: 16 * mix[i][k] * q.w, d: `${s.x(p.x)},${s.y(p.y)} ${s.x(q.x)},${s.y(q.y)} ${s.x(m.x)},${s.y(m.y)}` })))) : []);
	const NEAR = 0.4;
	let keys = false;
	function move(i: 0 | 1, p: Point) {
		/* 말하는 사람에게 부딪히지 않게 한다 */
		const clear = (q: Point) => SPOTS.reduce((v, o) => { const d = far(v, o); return d >= NEAR ? v : d ? { x: o.x + ((v.x - o.x) * NEAR) / d, y: o.y + ((v.y - o.y) * NEAR) / d } : { x: o.x, y: o.y - NEAR }; }, q);
		p = clear(p);
		/* 손으로 끌 때는 점선 가까이에서 점선 위에 붙는다 */
		const q = onto(p, share(mics[1 - i])), d = far(p, q) * s.ux;
		onmove(i, !keys && !echo && d < 6 && q.x > 0.1 && q.x < ROOM - 0.1 && q.y > 0.1 && q.y < ROOM - 0.1 ? q : p);
	}
	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, W, W), { c1, c2 } = s.c;
		paintField(g, s, (x, y) => { const v = share({ x, y }) - 0.5; return rgba(v > 0 ? c1 : c2, Math.abs(v) * 0.75); }, 4, true);
	});
</script>

<div bind:clientWidth={width} style:height="{W}px">
	<canvas bind:this={cv} style:width="{W}px" style:height="{W}px" aria-hidden="true"></canvas>
	<svg viewBox="0 0 {W} {W}" width={W} height={W} role="img" aria-label="위에서 내려다본 방. 왼쪽 위에서 {names[0]}, 오른쪽 위에서 {names[1]} 소리가 난다. 마이크 1에는 {names[0]} {pct(mix[0][0])}, 마이크 2에는 {names[0]} {pct(mix[1][0])}가 들어온다">
		<clipPath id="{id}-in"><rect x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} /></clipPath>
		{#each paths as q, i (i)}<polyline class="path" points={q.d} style:stroke="var(--c{q.k + 1})" stroke-width={q.w} />{/each}
		{#each SPOTS as p, k (k)}{#each mics as m, i (i)}<line class="ray" x1={s.x(p.x)} y1={s.y(p.y)} x2={s.x(m.x)} y2={s.y(m.y)} style:stroke="var(--c{k + 1})" stroke-width={16 * mix[i][k]} />{/each}{/each}
		{#if !echo}<g clip-path="url(#{id}-in)">
			{#if line}<circle class="same" cx={s.x(line.x)} cy={s.y(line.y)} r={line.r * s.ux} />{:else}<line class="same" x1={s.x(ROOM / 2)} x2={s.x(ROOM / 2)} y1={s.t} y2={s.b} />{/if}
		</g>{/if}
		<rect class={{ wall: true, echo }} x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
		<text class="size" x={s.r - 7} y={s.b - 9} text-anchor="end">한 변 4 m</text>
		<circle class="who" cx={s.x(SPOTS[0].x)} cy={s.y(SPOTS[0].y)} r="11" style:fill="var(--c1)" />
		<rect class="who" x={s.x(SPOTS[1].x) - 10} y={s.y(SPOTS[1].y) - 10} width="20" height="20" style:fill="var(--c2)" />
		{#each SPOTS as p, k (k)}<text x={s.x(p.x)} y={s.y(p.y) - 19} text-anchor="middle">{names[k]}</text>{/each}
		<g role="presentation" onkeydowncapture={() => (keys = true)} onpointerdowncapture={() => (keys = false)}>
			{#each mics as m, i (i)}<Handle {s} x={m.x} y={m.y} r={11} bx={[0.2, ROOM - 0.2]} by={[0.2, ROOM - 0.2]} inner={String(i + 1)} label="마이크 {i + 1}" onmove={(p) => move(i as 0 | 1, p)} />{/each}
		</g>
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	svg { overflow: visible; }
	.ray { opacity: 0.5; stroke-linecap: butt; }
	.path { fill: none; opacity: 0.22; }
	.same { fill: none; stroke: var(--ink); stroke-width: 1.5; stroke-dasharray: 5 4; }
	.wall { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.echo { stroke: var(--ink2); stroke-width: 4; }
	.who { stroke: var(--paper); stroke-width: 2; }
	text { font-size: 15px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.size { font-size: 13px; font-weight: 400; fill: var(--ink2); }
	@media (max-width: 699px) { .size { font-size: 12px; } }
</style>
