<script lang="ts">
	/* 판마다 버틴 시간 그래프. 점 하나가 한 판, 굵은 선은 최근 열 판의 평균이다. 주황 점을 끌면 그 판까지 배운 때로 돌아간다(lesson.seek).
	   지금 보고 있는 판보다 뒤는 흐리게 그린다. mark 를 준 줄만 판마다 점을 찍는다.
	   crowd 를 주면 같은 방법으로 배우는 다른 수레들의 선을 같은 색으로 가늘고 옅게 깐다: { name, tone, out: 크게 보는 수레, crowd: crew.outs }. 크게 보는 수레가 없는 무리는 out 을 [] 로 준다
	   lead 는 주황 점을 붙이고 맨 위에 그릴 줄의 번호. 고르는 무리가 바뀌어도 범례의 차례를 그대로 두고 싶을 때 쓴다
	   aspect 는 가로 ÷ 세로. 반쪽 자리에 놓을 때는 1.2쯤으로 낮추고 height 로 높이를 맞춘다 */
	import { Handle, Plot, alpha, fmt, type Scale, type Tone } from '#kit';
	import { fold } from '#kit/scale.ts';
	import { recent, type Lesson } from './tape.svelte';
	import { mine } from './ride.svelte';
	interface Line { name: string; tone: Tone; out: readonly number[]; mark?: boolean; dash?: boolean; crowd?: readonly (readonly number[])[] }
	interface Props { lesson: Lesson; /** 첫 줄에 주황 점이 붙는다(lead 로 바꾼다) */ lines: readonly Line[]; lead?: number; label: string; height?: number; /** 한 판의 끝(초) */ long?: number; empty?: string; /** 여기까지만 진하게 그린다. 판을 다시 보여 주는 중이라 아직 끝나지 않았을 때 lesson.n 대신 쓴다 */ at?: number; aspect?: number }
	let { lesson, lines, lead = 0, label, height = 168, long = 10, empty = '‘학습시키기’를 누르면 판마다 버틴 시간이 그려집니다', at, aspect = 4.6 }: Props = $props();
	const n = $derived(at ?? lesson.n), total = $derived(lesson.total), main = $derived(lines[lead].out);
	/* 뒤의 줄부터 그려서 앞의 줄이 위에 오게 하고, 주황 점이 붙는 줄을 맨 위에 그린다 */
	const order = $derived([...lines.filter((_, i) => i !== lead).reverse(), lines[lead]]);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, h = n;
		if (mine.best > 0) { const y = s.y(Math.min(long, mine.best)); g.strokeStyle = c.hand; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(s.l, y); g.lineTo(s.r, y); g.stroke(); g.setLineDash([]); }
		g.lineJoin = 'round';
		/* 무리를 모두 깐 다음에 굵은 선을 올린다 */
		for (const l of order) for (const o of l.crowd ?? []) for (const [a, b, q] of [[Math.min(h, o.length), Math.min(o.length, total), 0.1], [1, Math.min(h, o.length), 0.42]] as const) {
			if (b <= a) continue;
			g.strokeStyle = alpha(c[l.tone], q); g.lineWidth = 1.3; g.beginPath();
			for (let i = Math.max(1, a); i <= b; i++) { const y = s.y(recent(o, i)); if (i === Math.max(1, a)) g.moveTo(s.x(i), y); else g.lineTo(s.x(i), y); } g.stroke();
		}
		for (const l of order) {
			const m = l.out.length, tone = c[l.tone];
			if (l.mark) for (let i = 0; i < m; i++) { g.fillStyle = alpha(tone, i < h ? 0.5 : 0.15); g.beginPath(); g.arc(s.x(i + 1), s.y(l.out[i]), 2.2, 0, 7); g.fill(); }
			for (const [a, b, o] of [[Math.min(h, m), m, 0.28], [1, Math.min(h, m), 1]] as const) {
				if (b <= a) continue;
				g.strokeStyle = alpha(tone, o); g.lineWidth = l.dash ? 1.6 : 2.4; g.setLineDash(l.dash ? [6, 4] : []);
				g.beginPath(); for (let i = Math.max(1, a); i <= b; i++) { const y = s.y(recent(l.out, i)); if (i === Math.max(1, a)) g.moveTo(s.x(i), y); else g.lineTo(s.x(i), y); } g.stroke();
			}
			g.setLineDash([]);
		}
	}
</script>

<div class="record">
	<ul aria-hidden="true">
		{#each lines as l (l.name)}<li><i class={{ dash: l.dash }} style:border-color="var(--{l.tone})"></i>{l.name}</li>{/each}
		{#if mine.best > 0}<li><i class="dash" style:border-color="var(--hand)"></i>내 기록 {fmt(mine.best, 1)}초</li>{/if}
	</ul>
	<Plot x={[0, total]} y={[0, long]} yticks={[0, long / 2, long]} {aspect} maxHeight={height} xlabel="배운 판" ylabel="버틴 시간 (초, 최근 열 판 평균)" {label} {draw}>
		{#snippet children(s)}
			{#if main.length}
				<path class="cur" d="M{s.x(n)} {s.t}V{s.b}" />
				<Handle {s} x={n} y={Math.min(long, recent(main, Math.min(n, main.length)))} axis="x" r={8} label="보고 있는 판" onmove={(p) => lesson.seek(p.x)} />
			{:else}{const words = $derived(fold(empty, s.r - s.l - 6, 14))}{#each words as line, i (i)}<text class="none" x={(s.l + s.r) / 2} y={(s.t + s.b) / 2 + 20 * (i - (words.length - 1) / 2)} text-anchor="middle">{line}</text>{/each}{/if}
		{/snippet}
	</Plot>
</div>

<style>
	.record { position: relative; }
	ul { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0 0 2px; padding: 0; list-style: none; font-size: 14px; line-height: 1.4; }
	li { display: flex; align-items: center; gap: 6px; }
	i { width: 16px; border-top: 3px solid; }
	i.dash { border-top-style: dashed; border-top-width: 2px; }
	.cur { stroke: var(--hand); stroke-width: 1.5; }
	.none { font-size: 14px; fill: var(--ink2); }
</style>
