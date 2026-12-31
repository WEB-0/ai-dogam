<script lang="ts">
	/* 평면의 점과 돌리는 직선. 오른쪽에는 고른 글씨, 직선에 떨어진 그림자 무더기, 각도에 따른 그래프. */
	import { Plot, Handle, Pixels, fmt, pct, mark, alpha, clamp, type Scale } from '#kit';
	import { stamp } from '../../worlds/dimension/stamp.ts';
	import { sheet, SIDE } from '../../worlds/dimension/digits.ts';
	import { FEW, INK } from './data.ts';
	import { fitted, misses, missed, RAD, shadows, spread, whole, widest, wrap, type Cloud } from './algo.ts';

	interface Props {
		q: Cloud; deg: number; way: 'shadow' | 'fit'; seen: readonly boolean[]; picked: number; moved: boolean;
		onturn: (deg: number) => void; onpick: (i: number) => void;
	}
	let { q, deg, way, seen, picked, moved, onturn, onpick }: Props = $props();

	const B = 4.85, R = 4.1, TOP = 11; // 보이는 범위, 손잡이까지의 거리, 벗어난 정도 그래프의 위 끝
	const all = $derived(whole(q));
	const at = $derived(shadows(q, deg));
	const off = $derived(misses(q, deg));
	const best = $derived(widest(q)), line = $derived(fitted(q));
	const flat = $derived(way === 'shadow' ? at : off.map((v) => clamp(v, -6.2, 6.2)));
	const sd = $derived(Math.sqrt(way === 'shadow' ? spread(q, deg) : missed(q, deg)));
	/* 손잡이는 직선의 양 끝 가운데 하나에만 있다. 180도를 넘으면 반대쪽으로 넘어가지 않고 그대로 돈다 */
	let side = $state(0);
	const hx = $derived(q.mx + R * Math.cos((deg + side) * RAD)), hy = $derived(q.my + R * Math.sin((deg + side) * RAD));
	function drag(p: { x: number; y: number }) {
		const a = Math.atan2(p.y - q.my, p.x - q.mx) / RAD, w = wrap(a);
		side = Math.round((a - w) / 180) * 180;
		onturn(w);
	}
	function choose(p: { x: number; y: number }) { let b = 0; INK.forEach((v, i) => { if (Math.hypot(v[0] - p.x, v[1] - p.y) < Math.hypot(INK[b][0] - p.x, INK[b][1] - p.y)) b = i; }); onpick(b); }

	function plane(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, ux = Math.cos(deg * RAD), uy = Math.sin(deg * RAD), X = s.x, Y = s.y;
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		g.lineCap = 'round';
		if (way === 'fit') { /* 견줄 직선: 그림자가 가장 넓은 방향 */
			const bx = 9 * Math.cos(best * RAD), by = 9 * Math.sin(best * RAD);
			g.strokeStyle = c.ink3; g.lineWidth = 1.8; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(X(q.mx - bx), Y(q.my - by)); g.lineTo(X(q.mx + bx), Y(q.my + by)); g.stroke(); g.setLineDash([]);
		}
		/* 빛줄기: 점에서 직선까지 (회귀는 위아래로 잰다) */
		const foot = (i: number) => (way === 'shadow' ? [X(q.mx + at[i] * ux), Y(q.my + at[i] * uy)] as const : [X(INK[i][0]), Y(INK[i][1] - off[i])] as const);
		INK.forEach(([x, y], i) => { if (i === picked) return; g.strokeStyle = way === 'shadow' ? alpha(c.ink3, 0.55) : alpha(c.err, 0.6); g.lineWidth = way === 'shadow' ? 1 : 1.5; g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(...foot(i)); g.stroke(); });
		g.strokeStyle = c.hand; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(q.mx - 9 * ux), Y(q.my - 9 * uy)); g.lineTo(X(q.mx + 9 * ux), Y(q.my + 9 * uy)); g.stroke();
		/* 고른 글씨 하나는 직각삼각형으로: 한가운데에서 잰 거리가 남는 것과 사라지는 것으로 갈린다 */
		const [px, py] = INK[picked];
		if (way === 'shadow') { g.strokeStyle = c.model; g.lineWidth = 5; g.beginPath(); g.moveTo(X(q.mx), Y(q.my)); g.lineTo(...foot(picked)); g.stroke(); }
		g.strokeStyle = c.err; g.lineWidth = 3; g.beginPath(); g.moveTo(X(px), Y(py)); g.lineTo(...foot(picked)); g.stroke();
		if (way === 'shadow') at.forEach((_, i) => mark(g, ...foot(i), i === picked ? 6 : 4, c.model, c.paper));
		INK.forEach(([x, y], i) => { if (i !== picked) stamp(g, c, FEW.y[i], X(x), Y(y), 15); });
		g.fillStyle = c.paper; g.strokeStyle = c.hand; g.lineWidth = 2.5; g.beginPath(); g.arc(X(px), Y(py), 12, 0, 7); g.fill(); g.stroke();
		stamp(g, c, FEW.y[picked], X(px), Y(py), 16);
		g.restore();
	}
	/* 직선만 떼어 눕힌 그림. 자리가 겹치는 것은 위로 쌓는다 */
	function pile(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = 9.5, h = 11.5, base = s.b - 34, high = new Map<number, number>();
		const tone = way === 'shadow' ? c.model : c.err;
		g.fillStyle = alpha(tone, 0.13); g.fillRect(s.x(-sd), s.t, s.x(sd) - s.x(-sd), base - s.t);
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, base); g.lineTo(s.r, base); g.stroke();
		[...flat.keys()].sort((a, b) => flat[a] - flat[b]).forEach((i) => {
			const b = Math.round((s.x(flat[i]) - s.x(0)) / w), n = high.get(b) ?? 0; high.set(b, n + 1);
			const x = s.x(0) + b * w, y = base - h * (n + 0.5) - 1;
			if (i === picked) { g.fillStyle = c.paper; g.strokeStyle = c.hand; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); }
			stamp(g, c, FEW.y[i], x, y, 12);
		});
		g.strokeStyle = tone; g.lineWidth = 2.5; g.lineCap = 'butt';
		g.beginPath(); g.moveTo(s.x(-sd), base + 5); g.lineTo(s.x(-sd), base + 13); g.moveTo(s.x(sd), base + 5); g.lineTo(s.x(sd), base + 13); g.moveTo(s.x(-sd), base + 9); g.lineTo(s.x(sd), base + 9); g.stroke();
	}
	const height = $derived((d: number) => (way === 'shadow' ? spread(q, d) / all : Math.min(TOP * 1.2, missed(q, d))));
	/** 돌려 본 각도만 그린다 */
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, tone = way === 'shadow' ? c.model : c.err;
		g.save(); g.beginPath(); g.rect(s.l, s.t - 2, s.r - s.l, s.b - s.t + 2); g.clip();
		g.strokeStyle = tone; g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round'; g.beginPath();
		for (let d = 0; d < 180; d++) if (seen[d] && seen[d + 1]) { g.moveTo(s.x(d), s.y(height(d))); g.lineTo(s.x(d + 1), s.y(height(d + 1))); }
		g.stroke();
		g.restore();
		mark(g, s.x(deg), clamp(s.y(height(deg)), s.t, s.b), 7, c.hand, c.paper);
	}
	const goal = $derived(way === 'shadow' ? best : line);
	const found = $derived(seen[Math.round(goal)]);
</script>

<div class="box"><div class="pair">
	<Plot x={[q.mx - B, q.mx + B]} y={[q.my - B, q.my + B]} square aspect={0.98} maxHeight={448} xlabel="위쪽 반에 묻은 잉크 (칸)" ylabel="아래쪽 반에 묻은 잉크 (칸)" draw={plane} onpress={choose} cursor="pointer" label="손글씨 56장을 위쪽 잉크와 아래쪽 잉크로 찍은 그림과, 한가운데를 지나는 직선">
		{#snippet children(s)}
			{#if way === 'fit'}<text class="tag" x={s.x(q.mx - (B - 0.5) / Math.tan(best * RAD)) + 12} y={s.y(q.my - B + 0.5) + 5}>그림자가 가장 넓은 방향</text>{/if}
			<Handle {s} x={hx} y={hy} r={11} label="직선의 방향" text={moved ? undefined : '끌어서 돌리기'} bx={[-99, 99]} by={[-99, 99]} onmove={drag} />
		{/snippet}
	</Plot>
	<div class="side">
		<div class="one">
			<div class="ink"><Pixels data={sheet(FEW, picked)} w={SIDE} h={SIDE} size={66} label="고른 손글씨" /></div>
			<p><b>고른 글씨</b> <span class="tip">다른 숫자를 누르면 바뀝니다</span><br />꽉 찬 칸으로 치면 위 {fmt(INK[picked][0], 1)}칸, 아래 {fmt(INK[picked][1], 1)}칸<br />{#if way === 'shadow'}숫자 하나로 줄이면 <b class="k-model num">{fmt(at[picked], 1)}</b>{:else}직선에서 위아래로 <b class="k-err num">{fmt(Math.abs(off[picked]), 1)}</b>칸 벗어남{/if}</p>
		</div>
		<div>
			<h3>{way === 'shadow' ? '그림자를 눕혀서 쌓은 모습 (파란 띠가 퍼진 폭)' : '위아래로 벗어난 만큼을 쌓은 모습 (자홍색 띠가 퍼진 폭)'}</h3>
			<Plot x={[-6.4, 6.4]} y={[0, 1]} axes={false} aspect={2.5} maxHeight={148} draw={pile} label="그림자가 퍼진 모습">
				{#snippet children(s)}<text class="sd" x={s.x(0)} y={s.b - 6} text-anchor="middle">{way === 'shadow' ? `차이의 ${pct(spread(q, deg) / all)}가 남음` : `벗어난 정도 ${missed(q, deg) < 100 ? fmt(missed(q, deg), 1) : '아주 큼'}`}</text>{/snippet}
			</Plot>
		</div>
		<div>
			<h3>{way === 'shadow' ? '직선의 각도마다 남는 차이' : '직선의 각도마다 벗어난 정도 (제곱의 평균)'}</h3>
			<Plot x={[0, 180]} y={way === 'shadow' ? [0, 1] : [0, TOP]} aspect={2.2} maxHeight={172} xticks={[0, 45, 90, 135, 180]} yticks={way === 'shadow' ? [0, 0.5, 1] : [0, 5, 10]} fx={(v) => v + '°'} fy={(v) => (way === 'shadow' ? pct(v) : String(v))} draw={curve} onpress={(p) => onturn(clamp(p.x, 0, 179.9))} ondrag={(p) => onturn(clamp(p.x, 0, 179.9))} cursor="ew-resize" label="직선의 각도에 따라 그림자에 남는 차이의 몫">
				{#snippet children(s)}
					{#if found}<line class="peak" x1={s.x(goal)} x2={s.x(goal)} y1={s.b} y2={s.y(height(goal))} /><text class="tag" x={s.x(goal) + 7} y={way === 'shadow' ? s.b - 9 : s.y(height(goal)) + 20}>{Math.round(goal)}°</text>{:else if !moved}<text class="tag" x={s.x(56)} y={s.y(way === 'shadow' ? 0.62 : 6)} text-anchor="middle">돌려 본 각도만 그려집니다</text>{/if}
				{/snippet}
			</Plot>
		</div>
	</div>
</div></div>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 18px 30px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 640px) { .pair { grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr); } }
	.side { display: grid; gap: 12px; align-content: start; min-width: 0; }
	.one { display: flex; gap: 14px; align-items: center; }
	.ink { position: relative; flex: none; margin-inline: 5px; }
	.ink::after { content: ''; position: absolute; left: -5px; right: -5px; top: 50%; border-top: 2px dashed var(--ink); }
	p { margin: 0; font-size: 15px; line-height: 1.55; }
	h3 { font-family: var(--sans); font-size: 14px; font-weight: 600; letter-spacing: 0; line-height: 1.4; margin-bottom: 4px; color: var(--ink2); }
	.tip { font-size: 13px; color: var(--ink3); margin-left: 4px; }
	.sd { font-size: 14px; font-weight: 600; fill: var(--ink); }
	.tag { font-size: 13px; font-weight: 600; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.peak { stroke: var(--ink3); stroke-width: 1.5; stroke-dasharray: 4 4; pointer-events: none; }
</style>
