<script lang="ts">
	/* 확률 곡선(curve.ts)의 그림. 가로는 0.1초 뒤의 기울기, 곡선의 높이는 오른쪽으로 밀 확률. 곡선 아래는 자홍(오른쪽), 위는 파랑(왼쪽)이다.
	   한 판에서 민 걸음은 오른쪽이면 위쪽 띠, 왼쪽이면 아래쪽 띠에 점으로 찍는다. 점이 있는 쪽으로 곡선이 끌려간다. 빈 점은 막대가 기우는 쪽의 반대로 민 걸음이다.

	   <Chance h={shot.h} was={앞 판까지의 θ} u={walk(shot.round).u} push={shot.round.push} {ride} label="…" />
	   was 를 주면 고치기 전의 곡선을 점선으로, 매듭마다 움직인 만큼을 초록 화살표로 그린다
	   shown 을 주면 그만큼의 걸음만 찍는다(ride.shown: 판을 다시 달리는 중)
	   praise 를 주면 걸음마다 받은 칭찬(+)과 꾸중(−)으로 점을 나눈다: 초록 점이 칭찬, 먹색 빈 점이 꾸중이고 클수록 크게 받은 것이다(A2C, PPO)
	   rival 을 주면 같은 판을 다르게 배웠을 때의 곡선을 그 색(tone)의 가는 선으로 겹쳐 그린다(PPO)
	   onbend 를 주면 매듭마다 주황 점이 붙어 독자가 위아래로 끌 수 있다. (매듭 번호, 확률)을 돌려준다 */
	import { Handle, Plot, alpha, type Scale, type Tone } from '#kit';
	import { chance, KNOTS, sigmoid } from './curve';
	import type { Ride } from './ride.svelte';
	interface Props {
		h: ArrayLike<number>; was?: ArrayLike<number>;
		u?: ArrayLike<number>; push?: ArrayLike<number>; shown?: number; praise?: ArrayLike<number>;
		ride?: Ride; onbend?: (k: number, p: number) => void; label: string; rival?: { h: ArrayLike<number>; tone: Tone };
		/** 그림의 높이와, 휴대전화에서의 높이 */ height?: number; small?: number;
	}
	let { h, was, u, push, shown = Infinity, praise, ride, onbend, label, rival, height = 300, small = 262 }: Props = $props();
	let width = $state(0);
	/** 가로의 끝(도)과, 점을 찍는 띠의 자리(확률 눈금으로) */
	const R = 15, NEAR = 0.05, FAR = 0.23;
	const inside = (v: number) => Math.max(-R, Math.min(R, v));
	/** 이 판에서 가장 큰 칭찬이나 꾸중 */
	const most = $derived.by(() => { let m = 1e-9; if (praise) for (let k = 0; k < praise.length; k++) m = Math.max(m, Math.abs(praise[k])); return m; });

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, n = Math.ceil((s.r - s.l) / 3), at = Array.from({ length: n + 1 }, (_, i) => s.l + ((s.r - s.l) * i) / n);
		const line = (q: ArrayLike<number>) => { g.beginPath(); at.forEach((x, i) => { const y = s.y(chance(q, s.ix(x))); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
		for (const [edge, tone] of [[1, c.model], [0, c.err]] as const) { line(h); g.lineTo(s.r, s.y(edge)); g.lineTo(s.l, s.y(edge)); g.closePath(); g.fillStyle = alpha(tone, 0.27); g.fill(); }
		g.fillStyle = c.paper2;
		for (const y of [1 + FAR, -NEAR]) g.fillRect(s.l, s.y(y), s.r - s.l, s.y(1) - s.y(1 + FAR - NEAR));
		g.strokeStyle = c.ink3; g.lineWidth = 1; g.globalAlpha = 0.5;
		g.beginPath(); g.moveTo(s.x(0), s.y(1)); g.lineTo(s.x(0), s.y(0)); g.moveTo(s.l, s.y(0.5)); g.lineTo(s.r, s.y(0.5)); g.stroke(); g.globalAlpha = 1;
		if (was) { line(was); g.strokeStyle = c.ink2; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); }
		if (rival) for (const [tone, w] of [[c.paper, 4], [c[rival.tone], 2]] as const) { line(rival.h); g.strokeStyle = tone; g.lineWidth = w; g.lineJoin = 'round'; g.stroke(); }
		line(h); g.strokeStyle = c.ink; g.lineWidth = 2.6; g.lineJoin = 'round'; g.stroke();
		if (u && push) {
			const m = Math.min(u.length, shown), r = u.length > 160 ? 1.9 : 3, wide = praise ? 1.4 * r : r, high = s.y(1 + NEAR) - s.y(1 + FAR) - 2 * wide - 2;
			g.lineWidth = r > 2 ? 1.5 : 1.1;
			for (let k = 0; k < m; k++) {
				const a = push[k], x = s.x(inside(u[k])), y = s.y(a ? 1 + FAR : -NEAR) + 1 + wide + high * ((k * 0.618034) % 1);
				const d = praise?.[k], tone = d === undefined ? (a ? c.err : c.model) : d < 0 ? c.ink : c.good;
				g.beginPath(); g.arc(x, y, d === undefined ? r : r * (0.6 + 0.8 * Math.sqrt(Math.abs(d) / most)), 0, 7);
				if (d === undefined ? u[k] > 0 !== a > 0 : d < 0) { g.fillStyle = c.paper; g.fill(); g.strokeStyle = tone; g.stroke(); } else { g.fillStyle = tone; g.fill(); }
			}
		}
		if (was) KNOTS.forEach((v, i) => {
			const x = s.x(v), a = s.y(sigmoid(was![i])), b = s.y(sigmoid(h[i])), d = Math.sign(b - a);
			if (Math.abs(b - a) < 5) return;
			for (const [tone, w] of [[c.paper, 6], [c.good, 3]] as const) { g.strokeStyle = g.fillStyle = tone; g.lineWidth = w; g.beginPath(); g.moveTo(x, a); g.lineTo(x, b - d * 5); g.stroke(); g.beginPath(); g.moveTo(x, b); g.lineTo(x - 6, b - d * 8); g.lineTo(x + 6, b - d * 8); g.closePath(); if (w > 3) { g.lineWidth = 3; g.stroke(); } g.fill(); }
		});
	}
	const now = $derived(ride ? { u: inside(ride.soon), p: chance(h, ride.soon), down: ride.down } : null);
	/* 색의 뜻을 그 색이 넓은 자리에 적는다 */
	const names = $derived([{ at: -8.6, up: true, text: '왼쪽으로' }, { at: 8.6, up: true, text: '왼쪽으로' }, { at: -8.6, up: false, text: '오른쪽으로' }, { at: 8.6, up: false, text: '오른쪽으로' }].map((q) => { const p = chance(h, q.at); return { ...q, y: q.up ? (1 + p) / 2 : p / 2, room: q.up ? 1 - p : p }; }).filter((q) => q.room > 0.42));
</script>

<div bind:clientWidth={width}>
	<Plot x={[-R, R]} y={[-FAR, 1 + FAR]} xticks={[...KNOTS]} yticks={[0, 0.5, 1]} fx={(v) => `${v < 0 ? '−' : ''}${Math.abs(v)}°`} fy={(v) => `${Math.round(v * 100)}%`} ylabel="오른쪽으로 밀 확률" xlabel="0.1초 뒤의 기울기" aspect={1.2} maxHeight={width && width < 460 ? small : height} {label} {draw}>
		{#snippet children(s)}
			<g class="side" aria-hidden="true"><text x={s.l - 7} y={s.y(1 + (NEAR + FAR) / 2) + 4}>오른쪽</text><text x={s.l - 7} y={s.y(-(NEAR + FAR) / 2) + 4}>왼쪽</text></g>
			{#each names as q (`${q.at}${q.up}`)}<text class={['name', q.up ? 'left' : 'right']} x={s.x(q.at)} y={s.y(q.y) + 5}>{q.text}</text>{/each}
			{#if now}
				<path class="wire" d="M{s.x(now.u)} {s.y(1 + FAR)}V{s.y(-FAR)}" />
				<circle class={{ now: true, down: now.down }} cx={s.x(now.u)} cy={s.y(now.p)} r="6.5" />
			{/if}
			{#if onbend}{#each KNOTS as v, k (v)}<Handle {s} x={v} y={sigmoid(h[k])} axis="y" by={[0.01, 0.99]} label="{v < 0 ? '왼쪽' : v > 0 ? '오른쪽' : '똑바로'} {Math.abs(v)}도에서 오른쪽으로 밀 확률" onmove={(p) => onbend(k, p.y)} />{/each}{/if}
		{/snippet}
	</Plot>
</div>

<style>
	.side text { font-size: 12px; fill: var(--ink2); text-anchor: end; }
	/* 점선이나 화살표와 겹쳐도 읽히도록 글자 둘레를 바탕색으로 두른다 */
	.name { font-size: 14px; font-weight: 550; fill: var(--ink); text-anchor: middle; paint-order: stroke; stroke-width: 4px; stroke-linejoin: round; }
	.left { stroke: color-mix(in srgb, var(--model) 27%, var(--paper)); }
	.right { stroke: color-mix(in srgb, var(--err) 27%, var(--paper)); }
	.wire { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 2 3; }
	.now { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.now.down { fill: var(--err); }
</style>
