<script lang="ts">
	/* 묶음을 배울 때마다 모델이 할 답이 어떻게 나뉘는가. 아래부터 맞고 풀이도 옳은 답(초록), 풀이가 틀렸는데 맞힌 답(빗금), 나머지를 100% 로 쌓는다.
	     p   배운 묶음마다 답 여덟 개의 확률 (algo.ts 의 Course.p)
	     n   지금까지 배운 묶음의 수. 띠는 여기까지만 그린다 */
	import { fmt } from '#kit';
	import { FIRST } from '../../worlds/align/answers';
	import { LAST, LUCKY, win } from './algo';
	interface Props { p: readonly (readonly number[])[]; n: number }
	let { p, n }: Props = $props();
	const H = 86, START = win(FIRST, false);
	const good = $derived(p.map((q) => win(q, true))), ten = $derived(p.map((q) => win(q, false)));
	const x = (i: number) => (i / LAST) * 100, y = (v: number) => 100 - 100 * v;
	/* 아직 배우지 않았을 때도 처음 답이 보이게 가는 기둥을 세운다 */
	const until = $derived(Math.max(n, 0.5));
	const at = $derived(Array.from({ length: n + 1 }, (_, i) => i));
	const shape = $derived((top: readonly number[]) => `polygon(0 100%, ${at.map((i) => `${x(i).toFixed(2)}% ${y(top[i]).toFixed(2)}%`).join(', ')}, ${x(until).toFixed(2)}% ${y(top[n]).toFixed(2)}%, ${x(until).toFixed(2)}% 100%)`);
	const path = $derived((top: readonly number[]) => at.map((i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(top[i]).toFixed(2)}`).join('') + `L${x(until).toFixed(2)} ${y(top[n]).toFixed(2)}`);
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;
	/* 띠의 이름은 저마다 띠 한가운데에, 서로 18px 은 떨어지게 놓는다 */
	const tags = $derived.by(() => {
		const list = [{ text: '틀림', v: 1 - ten[n], at: (1 + ten[n]) / 2 }, { text: '풀이 틀림', v: p[n][LUCKY], at: (ten[n] + good[n]) / 2 }, { text: '맞음', v: good[n], at: good[n] / 2 }].map((t) => ({ ...t, top: (1 - t.at) * H }));
		for (let i = 1; i < 3; i++) list[i].top = Math.max(list[i].top, list[i - 1].top + 18);
		return list;
	});
	const say = $derived(`묶음을 ${n}개 배운 뒤 모델이 할 답. ${tags.map((t) => `${t.text} ${pct(t.v)}`).join(', ')}`);
</script>

<div class="bands" role="img" aria-label={say} style:--h="{H}px">
	<span class="y" style:top="0px">100%</span><span class="y first" style:top="{(1 - START) * H}px">처음 {fmt(START * 100, 0)}%</span><span class="y" style:top="{H}px">0%</span>
	<div class="field">
		<i class="none" style:width="{x(until)}%"></i>
		<i class="lucky" style:clip-path={shape(ten)}></i><i class="good" style:clip-path={shape(good)}></i>
		<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="g" d={path(good)} /><path d={path(ten)} /></svg>
		<i class="start" style:top="{y(START)}%"></i><i class="now" style:left="{x(until)}%"></i>
		{#each tags as t (t.text)}<span class="tag" style:left="{x(until)}%" style:top="{t.top}px">{t.text} <b class="num">{pct(t.v)}</b></span>{/each}
		{#each [0, 10, 20, 30, 40] as t (t)}<small style:left="{x(t)}%">{t}{t === LAST ? '묶음' : ''}</small>{/each}
	</div>
</div>

<style>
	.bands { --left: 88px; --right: 156px; position: relative; height: calc(var(--h) + 20px); font-size: 14px; line-height: 18px; }
	.y { position: absolute; right: calc(100% - var(--left) + 10px); margin-top: -9px; font-size: 13px; color: var(--ink2); white-space: nowrap; }
	.first { color: var(--ink); }
	.field { position: absolute; left: var(--left); right: var(--right); top: 0; height: var(--h); border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule2); }
	i { position: absolute; }
	.none { left: 0; top: 0; bottom: 0; background: var(--rule); }
	.lucky, .good { inset: 0; background: var(--paper); }
	.lucky { background: repeating-linear-gradient(135deg, var(--paper) 0 3.5px, var(--good) 3.5px 5px); }
	.good { background: color-mix(in srgb, var(--good) 40%, var(--paper)); }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	path { fill: none; stroke: var(--ink); stroke-width: 2; vector-effect: non-scaling-stroke; }
	.g { stroke: var(--good); }
	.start { left: 0; right: 0; height: 0; border-top: 2px dashed var(--ink3); margin-top: -1px; }
	.now { top: 0; bottom: 0; width: 2px; background: var(--ink); }
	/* 왼쪽 틈까지 종이색이라 점선이 이름표 사이로 비치지 않는다 */
	.tag { position: absolute; margin: -9px 0 0 2px; padding: 0 5px 0 9px; background: var(--paper); white-space: nowrap; color: var(--ink2); }
	.tag b { font-weight: 650; color: var(--ink); }
	small { position: absolute; top: calc(100% + 2px); font-size: 13px; line-height: 17px; color: var(--ink2); white-space: nowrap; transform: translateX(-50%); }
	@media (max-width: 640px) {
		.bands { --left: 64px; --right: 114px; font-size: 13px; }
		.y { right: calc(100% - var(--left) + 6px); }
		.tag { padding: 0 3px 0 5px; }
	}
	@media (max-width: 345px) { small:nth-of-type(even) { display: none; } }
</style>
