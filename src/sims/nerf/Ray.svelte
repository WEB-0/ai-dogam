<script lang="ts">
	/* 고른 점에서 나간 빛줄기 하나. 막대의 높이는 2 mm를 지날 때마다 막히는 비율, 막대의 색은 신경망이 답한 그 자리의 색, 아래 띠는 앞에서부터 더해 가는 색이다. */
	import { mark, Plot, text, type Scale } from '#kit';
	import { CM, type Touch } from '../../worlds/space/scene';
	import { PACE, type Beam } from '../../worlds/space/net';
	interface Props { beam: Beam; real: Touch | null }
	let { beam, real }: Props = $props();

	const FROM = 24, TO = 46, ROOM = 62; // 카메라에서의 거리(cm)와, 줄 이름을 적을 왼쪽 자리(px)
	let w = $state(0);
	const x0 = $derived(TO - (TO - FROM) * (w / Math.max(80, w - ROOM - 13)));
	const css = (r: number, g: number, b: number, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

	function paint(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, base = s.y(0), wide = PACE * CM * s.ux, left = s.x(FROM), right = s.x(TO), y0 = s.y(-0.14), y1 = s.y(-0.42);
		const { stops } = beam, x = (t: number) => s.x((t - PACE / 2) * CM);
		/* 막힌 정도. 빛이 닿지 않는 곳은 흐리게 */
		for (const q of stops) { g.fillStyle = css(q.c[0], q.c[1], q.c[2], q.left > 0.02 ? 1 : 0.3); g.fillRect(x(q.t), s.y(q.a), wide + 0.5, base - s.y(q.a)); }
		g.lineWidth = 1; g.strokeStyle = c.ink3; g.beginPath(); g.moveTo(left, base); for (const q of stops) { g.lineTo(x(q.t), s.y(q.a)); g.lineTo(x(q.t) + wide, s.y(q.a)); } if (stops.length) g.lineTo(x(stops[stops.length - 1].t) + wide, base); g.lineTo(right, base); g.stroke();
		/* 앞에서부터 더한 색 */
		const sum = [0, 0, 0]; let full = 0;
		for (const q of stops) { const a = q.left * q.a; for (let k = 0; k < 3; k++) sum[k] += a * q.c[k]; full += a; if (full > 0.004) { g.fillStyle = css(sum[0] / full, sum[1] / full, sum[2] / full, full); g.fillRect(x(q.t), y0, wide + 0.5, y1 - y0); } }
		const end = stops.length ? x(stops[stops.length - 1].t) + wide : left;
		g.fillStyle = css(beam.color[0], beam.color[1], beam.color[2]); g.fillRect(end, y0, right - end, y1 - y0);
		g.strokeStyle = c.rule2; g.strokeRect(left + 0.5, y0 + 0.5, right - left - 1, y1 - y0 - 1);
		/* 실제로 닿는 자리 */
		if (real) { const u = s.x(real.t * CM), far = u > (left + right) / 2; g.lineWidth = 2.5; g.strokeStyle = c.good; g.beginPath(); g.moveTo(u, s.y(1.36)); g.lineTo(u, base); g.stroke(); text(g, `실제 ${real.name}`, u + (far ? -6 : 6), s.y(1.22), c.ink, { size: 12.5, weight: 600, align: far ? 'right' : 'left', halo: c.paper }); }
		/* 남은 빛 */
		g.lineWidth = 2; g.strokeStyle = c.ink; g.lineJoin = 'round'; g.beginPath(); g.moveTo(left, s.y(1)); for (const q of stops) g.lineTo(x(q.t) + wide, s.y(q.left * (1 - q.a))); g.lineTo(right, s.y(beam.rest)); g.stroke();
		if (beam.half !== null) mark(g, s.x(beam.half * CM), s.y(0.5), 4, c.ink, c.paper);
		text(g, '남은 빛', left - 6, s.y(1), c.ink, { size: 12.5, align: 'right' });
		text(g, '막힌 정도', left - 6, s.y(0.36), c.ink, { size: 12.5, align: 'right' });
		text(g, '더한 색', left - 6, (y0 + y1) / 2, c.ink, { size: 12.5, align: 'right' });
	}
</script>

<div bind:clientWidth={w}>
	<Plot x={[x0, TO]} y={[-0.46, 1.36]} axes="x" aspect={2.6} maxHeight={138} xticks={w < 270 ? [25, 35, 45] : [25, 30, 35, 40, 45]} fx={(v) => (v === 45 ? '45 cm' : String(v))} draw={paint}
		label="고른 점의 빛줄기를 따라 막힌 정도와 색. {beam.half === null ? `빛의 ${Math.round(beam.rest * 100)}%가 막히지 않고 지나간다` : `${(beam.half * CM).toFixed(1)} cm에서 빛의 절반이 막힌다`}{real ? `. 실제로는 ${(real.t * CM).toFixed(1)} cm에서 ${real.name}에 닿는다` : ''}" />
</div>

<style>
	div { min-width: 0; }
</style>
