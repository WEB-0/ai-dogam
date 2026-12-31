<script lang="ts">
	/* 앞에서 본 선풍기. 바깥 고리는 세기만큼 차고, 날개는 angle 만큼 돌아가 있다. sweep 은 한 번에 돌아간 각도(잔상을 그린다) */
	import type { Tone } from '#kit';
	interface Props { name: string; power: number | null; /** 세기를 쓴 글자 */ text: string; angle: number; sweep: number; tone: Tone }
	let { name, power, text, angle, sweep, tone }: Props = $props();
	const R = 50, ROUND = 2 * Math.PI * R;
	const BLADE = 'M-3 -7C-14 -14 -21 -27 -14 -38C-8 -45 6 -43 9 -33C11 -24 5 -14 4 -7Z';
</script>

<figure style:--k="var(--{tone})">
	<svg viewBox="-60 -58 120 142" role="img" aria-label="{name}, 세기 {text}">
		<path class="stand" d="M0 53V78M-22 80H22" />
		<circle class="track" r={R} />
		{#if power}<circle class="level" r={R} transform="rotate(-90)" stroke-dasharray="{(ROUND * power) / 100} {ROUND}" />{/if}
		{#each sweep ? [3, 2, 1, 0] : [0] as j (j)}
			<g transform="rotate({angle - (sweep * j) / 4})" opacity={j ? 0.34 - j * 0.08 : 1}>
				{#each [0, 120, 240] as a (a)}<path class="blade" d={BLADE} transform="rotate({a})" />{/each}
			</g>
		{/each}
		<circle class="hub" r="7" />
	</svg>
	<figcaption><span>{name}</span><b class="num">{text}</b></figcaption>
</figure>

<style>
	figure { margin: 0; min-width: 0; text-align: center; }
	svg { display: block; width: 100%; max-width: 112px; margin: 0 auto; }
	.stand { fill: none; stroke: var(--ink2); stroke-width: 3.5; stroke-linecap: round; }
	.track { fill: none; stroke: var(--rule); stroke-width: 6; }
	.level { fill: none; stroke: var(--k); stroke-width: 6; }
	.blade { fill: var(--k); }
	.hub { fill: var(--ink2); stroke: var(--paper); stroke-width: 2; }
	figcaption { display: grid; margin-top: 4px; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	b { font-size: 18px; font-weight: 650; color: var(--ink); }
</style>
