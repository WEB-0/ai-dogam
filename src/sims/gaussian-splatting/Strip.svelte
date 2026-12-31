<script lang="ts">
	/* 고른 점의 색이 정해지는 차례. 막대 하나가 덩어리 하나이고 먼 것부터 늘어놓는다. 막대의 높이는 그 점을 덮는 비율, 아래 띠는 거기까지 덮은 뒤의 점의 색. 테두리를 두른 막대가 색을 가장 많이 낸 덩어리다. */
	import { Plot, pct, text, type Scale } from '#kit';
	import { BACKDROP } from '../../worlds/space/scene';
	import type { Layer } from './splat';
	interface Props { layers: Layer[]; top: Layer | null }
	let { layers, top }: Props = $props();
	/** 맨 왼쪽 배경 칸의 너비. 막대가 많아도 이름표가 들어가게 한다 */
	const lead = $derived(Math.max(1, 0.12 * layers.length));
	const css = (c: ArrayLike<number>) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, base = s.y(0), y0 = s.y(-0.13), y1 = s.y(-0.4), w = s.ux, pad = Math.min(4, w * 0.14);
		g.fillStyle = css(BACKDROP); g.fillRect(s.l, y0, s.x(0) - s.l + 0.5, y1 - y0);
		layers.forEach((q, k) => {
			const x = s.x(k), h = Math.max(1.5, base - s.y(q.a));
			g.fillStyle = css(q.own); g.fillRect(x + pad, base - h, w - 2 * pad, h);
			g.lineWidth = 1; g.strokeStyle = c.ink3; g.strokeRect(x + pad + 0.5, base - h + 0.5, w - 2 * pad - 1, h);
			g.fillStyle = css(q.c); g.fillRect(x, y0, Math.min(w + 0.5, s.r - x), y1 - y0);
		});
		const last = layers.length ? layers[layers.length - 1].c : BACKDROP;
		g.fillStyle = css(last); g.fillRect(s.x(layers.length), y0, s.r - s.x(layers.length), y1 - y0);
		g.lineWidth = 1; g.strokeStyle = c.rule2; g.strokeRect(s.l + 0.5, y0 + 0.5, s.r - s.l - 1, y1 - y0 - 1);
		if (top) { const k = layers.indexOf(top), h = Math.max(3, base - s.y(top.a)); if (k >= 0) { g.lineWidth = 3; g.strokeStyle = c.hand; g.strokeRect(s.x(k) + pad, base - h, w - 2 * pad, h); } }
		text(g, '배경', s.x(-lead / 2), base - 9, c.ink2, { size: 12.5, align: 'center' });
		text(g, '점의 색', s.l - 6, (y0 + y1) / 2, c.ink, { size: 12, align: 'right' });
	}
</script>

<Plot x={[-lead, Math.max(6, layers.length)]} y={[-0.44, 1.04]} aspect={2} maxHeight={250} xticks={[]} yticks={[0, 0.5, 1]} fy={(v) => pct(v)} xlabel="먼 덩어리부터, 그리는 차례대로" {draw}
	label="고른 점을 덮은 덩어리 {layers.length}개가 저마다 덮는 비율과, 하나씩 덮을 때마다 바뀌는 점의 색" />
