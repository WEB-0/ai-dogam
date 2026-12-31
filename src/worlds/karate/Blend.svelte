<script lang="ts">
	/* 한 사람에게 누구의 숫자가 얼마나 섞였는지 보이는 작은 지도. 사람의 자리는 Net.svelte 와 같고 원의 넓이가 섞인 몫이다.

	   쓰는 법 (본보기: src/sims/gcn/index.svelte)
	     <Blend share={blend(near, 층의 수)[i]} who={i} {lines} tone="c1" label="사범에게 섞인 숫자. …" />
	   두세 개를 나란히 놓고 견준다. share 는 모두 더하면 1이다. 이웃마다 몫이 다른 방법(그래프 어텐션)이면 그 몫을 층마다 곱해 넣는다.
	   층이 바뀔 때 원의 크기가 서서히 바뀌게 하려면 share 를 부르는 쪽의 Tween 에서 꺼내 준다. */
	import { mix, Plot, type Scale, type Tone } from '#kit';
	import { KARATE } from '#data/karate.ts';
	import type { Line } from './graph';
	interface Props {
		/** 저마다의 몫. 모두 더하면 1 */
		share: readonly number[];
		/** 섞인 숫자를 지닌 사람. 테두리를 두른다 */
		who: number;
		lines: readonly Line[]; label: string;
		tone?: Tone; ring?: Tone; maxHeight?: number;
	}
	let { share, who, lines, label, tone = 'ink3', ring = 'ink', maxHeight = 165 }: Props = $props();
	/** 몫이 1일 때의 반지름(좌표) */
	const FULL = 0.19;
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, at = (i: number) => [s.x(KARATE[i].x), s.y(KARATE[i].y)] as const, r = (i: number) => FULL * s.uy * Math.sqrt(Math.max(0, share[i]));
		g.strokeStyle = c.rule; g.lineWidth = 1; g.beginPath();
		for (const [a, b] of lines) { g.moveTo(...at(a)); g.lineTo(...at(b)); }
		g.stroke();
		KARATE.forEach((_, i) => { g.fillStyle = c.rule2; g.beginPath(); g.arc(...at(i), 1.6, 0, 7); g.fill(); });
		g.fillStyle = mix(c.paper, c[tone], 0.86); g.strokeStyle = c.paper; g.lineWidth = 1;
		for (const i of KARATE.map((_, i) => i).sort((a, b) => share[b] - share[a])) if (share[i] > 1e-4) { g.beginPath(); g.arc(...at(i), r(i), 0, 7); g.fill(); g.stroke(); }
		g.strokeStyle = c[ring]; g.lineWidth = 2; g.beginPath(); g.arc(...at(who), Math.max(4, r(who)) + 3, 0, 7); g.stroke();
	}
</script>

<Plot x={[-1.29, 1.29]} y={[-0.99, 0.99]} square axes={false} aspect={1.3} {maxHeight} {label} {draw} />
