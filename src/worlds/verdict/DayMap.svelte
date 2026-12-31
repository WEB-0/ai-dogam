<script lang="ts">
	/* 기온(가로)과 하루 대여 수(세로)를 찍은 352일. 유난히 다른 날을 찾는 세 편이 함께 쓴다.
	     <DayMap label="…" strange={{ key: `${k}`, paint(g, s) { … } }} ring={[…]} picked={i} onpick={(i) => …} />
	   바탕의 파랑이 짙을수록 그 자리가 이상하다고 본 것이다. 그리는 차례는 strange → under → 점 → 동그라미 → over → children(SVG).
	   그림 아무 데나 누르거나 끌면 가장 가까운 날을 onpick 으로 알려 준다. */
	import type { Snippet } from 'svelte';
	import { mark, Plot, type Scale, type Tone } from '#kit';
	import { DAYS, near, XR, YR, type Day } from './days.ts';
	import { keep, place, type Draw, type Label } from './paint.ts';

	interface Props {
		/** 화면을 읽어 주는 사람에게 들려줄 설명 */
		label: string;
		/** 바탕. key 가 바뀔 때만 다시 그린다 */
		strange?: { key: string; paint: Draw };
		under?: Draw; over?: Draw; children?: Snippet<[Scale]>;
		/** 동그라미 칠 날의 번호 */
		ring?: readonly number[];
		/** 옅게 물러나 있을 날 */
		faint?: (q: Day) => boolean;
		/** 날마다 점의 색을 다르게 할 때 */
		tone?: (q: Day) => Tone;
		picked?: number; onpick?: (i: number) => void;
		/** 그림 속에 적을 글. 빈 곳을 찾아 적는다 */
		labels?: readonly Label[];
		maxHeight?: number;
	}
	let { label, strange, under, over, children: more, ring = [], faint, tone, picked, onpick, labels = [], maxHeight = 424 }: Props = $props();

	const back = keep();
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, small = s.w < 460 ? 0.82 : 1;
		if (strange) back(g, s, strange.key, strange.paint);
		under?.(g, s);
		for (const q of DAYS) {
			g.globalAlpha = faint?.(q) ? 0.2 : 1;
			const x = s.x(q.x), y = s.y(q.y), ink = c[tone?.(q) ?? 'ink'];
			mark(g, x, y, 3.6 * small, ink, c.paper);
			if (q.wet) { g.beginPath(); g.arc(x, y, 1.9 * small, 0, 7); g.fillStyle = c.paper; g.fill(); }
		}
		g.globalAlpha = 1;
		g.strokeStyle = c.model; g.lineWidth = 2;
		for (const i of ring) { g.beginPath(); g.arc(s.x(DAYS[i].x), s.y(DAYS[i].y), 8 * small, 0, 7); g.stroke(); }
		over?.(g, s);
	}
	const pick = $derived(onpick && ((p: { x: number; y: number }) => onpick(near(p.x, p.y))));
</script>

<Plot x={XR} y={YR} square xlabel="하루 평균 기온 (℃)" ylabel="하루 대여 수 (천 회)" aspect={1.26} {maxHeight} {label} {draw} onpress={pick} ondrag={pick} browse cursor={onpick ? 'pointer' : undefined}>
	{#snippet children(s)}
		{#if picked !== undefined}{const q = $derived(DAYS[picked])}<circle class="pick" cx={s.x(q.x)} cy={s.y(q.y)} r="7.5" />{/if}
		{@render more?.(s)}
		{#each place(s, labels) as l, k (k)}
			{#if l.far}<line class="lead" x1={l.ex} y1={l.ey} x2={l.px + (l.ex - l.px) * 0.3} y2={l.py + (l.ey - l.py) * 0.3} />{/if}
			<text class="say" x={l.lx} y={l.ly} style:fill="var(--{l.tone === 'hand' ? 'hand-ink' : (l.tone ?? 'ink')})">{l.text}</text>
		{/each}
	{/snippet}
</Plot>

<style>
	.say { font-size: 14px; font-weight: 650; paint-order: stroke; stroke: var(--paper); stroke-width: 4.5px; stroke-linejoin: round; pointer-events: none; }
	.lead { stroke: var(--ink2); stroke-width: 1; pointer-events: none; }
	.pick { fill: var(--hand); stroke: var(--paper); stroke-width: 2; pointer-events: none; }
</style>
