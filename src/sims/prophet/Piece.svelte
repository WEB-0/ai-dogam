<script lang="ts">
	/* 추세에 더하는 조각 한 줄. 아래의 ‘합’ 그림과 가로 자리가 같아 같은 시각끼리 위아래로 놓인다.
	   왼쪽 스위치로 켜고 끈다. 끈 조각은 회색 점선으로 남는다. */
	import { alpha, Plot, Toggle, type Scale } from '#kit';
	import { DAY, when } from '../../worlds/seasons/series.ts';
	interface Props {
		label: string; on: boolean; onchange: (v: boolean) => void;
		/** 첫 시각 */ from: number;
		/** 한 시간마다 더하거나 빼는 값 */ y: ArrayLike<number>;
		/** 화면 낭독기가 읽을 이름 */ say: string;
		height: number;
	}
	let { label, on, onchange, from, y, say, height }: Props = $props();

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, n = y.length;
		g.fillStyle = c.paper2;
		for (let d = 0; d < n / DAY; d++) if (when(from + d * DAY).dow > 4) g.fillRect(s.x(d * DAY), 0, s.ux * DAY + 0.5, s.h);
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(0, s.y(0)); g.lineTo(s.w, s.y(0)); g.stroke();
		const path = () => { for (let i = 0; i < n; i++) if (i) g.lineTo(s.x(i), s.y(y[i])); else g.moveTo(s.x(i), s.y(y[i])); };
		if (on) { g.fillStyle = alpha(c.model, 0.18); g.beginPath(); path(); g.lineTo(s.x(n - 1), s.y(0)); g.lineTo(s.x(0), s.y(0)); g.closePath(); g.fill(); }
		g.strokeStyle = on ? c.model : c.ink3; g.lineWidth = on ? 2 : 1.4; g.lineJoin = 'round'; g.setLineDash(on ? [] : [3, 4]);
		g.beginPath(); path(); g.stroke(); g.setLineDash([]);
	}
</script>

<div class="row"><Toggle {label} checked={on} {onchange} /><div><Plot x={[0, y.length]} y={[-1500, 1250]} axes={false} aspect={0.01} maxHeight={height} label={say} {draw} /></div></div>

<style>
	/* 왼쪽 45px, 오른쪽 11px 은 ‘합’ 그림의 축 자리와 맞춘 것이다 */
	.row { display: grid; grid-template-columns: 45px minmax(0, 1fr); align-items: center; margin-right: 11px; }
	.row :global(label) { flex-direction: column; align-items: flex-start; gap: 1px; min-height: 0; font-size: 13px; line-height: 1.3; }
</style>
