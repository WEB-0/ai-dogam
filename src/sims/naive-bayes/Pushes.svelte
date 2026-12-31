<script lang="ts" module>
	import type { Step } from './algo';
	export interface Push extends Step { name: string; /** 스팸과 보통 문자에 나온 횟수 */ spam: number; plain: number }
</script>

<script lang="ts">
	/* 처음 믿음에서 시작해, 낱말마다 증거가 믿음을 왼쪽(보통)이나 오른쪽(스팸)으로 민 만큼을 한 줄에 하나씩 쌓는다.
	   가로 눈금은 곱셈에 맞춘 것이라, 배수가 같으면 어디에서 시작하든 같은 길이를 민다. */
	import { fmt } from '#kit';
	import { sure } from '../../worlds/belief/sure';
	import { logit } from './algo';

	interface Props { prior: number; rows: readonly Push[]; /** 비워 둘 줄까지 더한 줄 수 */ slots?: number }
	let { prior, rows, slots = 6 }: Props = $props();

	let w = $state(560);
	/* 좁은 화면에서는 눈금을 되도록 넓게 쓰고, 글자가 끝에 걸리면 화살표의 빈 쪽으로 옮긴다 */
	const narrow = $derived(w < 400);
	const room = (p: number) => 14 + 9.4 * sure(p).length;
	const need = $derived((p: number) => { const l = Math.abs(logit(p)); return Number.isFinite(l) ? l / (1 - (narrow ? 12 : room(p)) / (w / 2)) : 0; });
	const R = $derived([narrow ? 5.4 : 7.6, 6.4, 7.6, 8.8, 10, 11.5, 13, 16, 20, 25].find((v) => v >= (narrow ? 0 : 7.6) && v >= Math.max(need(prior), ...rows.map((r) => need(r.after)))) ?? 32);
	/** 확률 p 가 놓이는 자리(%). 정확히 0이나 1이면 끝에 붙는다 */
	const at = $derived((p: number) => 50 + 50 * Math.max(-1, Math.min(1, logit(p) / R)));
	/* 눈금: 스팸 대 보통의 비가 1, 9, 99, 999 … 인 자리 */
	const ticks = $derived.by(() => {
		const every = Math.ceil(46 / ((2.3 * w) / 2 / R)), out: { p: number; text: string; show: boolean }[] = [];
		for (let k = -8; k <= 8; k++) {
			const odds = 10 ** Math.abs(k) - 1 || 1, q = odds / (1 + odds), p = k < 0 ? 1 - q : q, a = Math.abs(k);
			if (Math.abs(Math.log(odds)) > R * 0.98) continue;
			out.push({ p, text: k < 0 ? `${a < 3 ? 10 ** (2 - a) : (0.1 ** (a - 2)).toFixed(a - 2)}%` : k ? `${a < 3 ? 100 - 10 ** (2 - a) : '99.' + '9'.repeat(a - 2)}%` : '50%', show: a % every === 0 && (!narrow || (Math.abs(Math.log(odds)) / R) * (w / 2) + 20 < w / 2) });
		}
		return out;
	});
	/* 숫자는 화살표 끝에 적고, 자리가 모자라면 시작한 쪽으로 옮긴다(east 는 점의 오른쪽에 적는지).
	   정확히 0%나 100%이면 화살표가 끝까지 가므로 언제나 시작한 자리의 바깥에 적는다 */
	const times = (t: number) => (t === 0 ? '×0' : t === Infinity ? '×∞' : t >= 1 ? `×${fmt(t, 1)}` : `÷${fmt(1 / t, 1)}`);
</script>

<div class="pushes">
	<div class="row ends"><span></span><span class="lane"><b>← 보통 문자</b><b>스팸 →</b></span></div>
	<div class="row axis" aria-hidden="true"><span class="head"><span>낱말</span><span class="seen">나온 횟수</span><span class="times">배수</span></span><span class="lane" bind:clientWidth={w}>{#each ticks as t (t.p)}{#if t.show}<i style:left="{at(t.p)}%">{t.text}</i>{/if}{/each}</span></div>
	<ol style:--slots={slots + 1}>
		<li class="row">
			<span class="head first">처음 믿음</span>
			<span class="lane"><span class="dot" style:left="{at(prior)}%"></span><b class={{ tag: true, last: !rows.length }} style:left="calc({at(prior)}% + 11px)">{sure(prior)}</b></span>
		</li>
		{#each rows as r, i (r.k)}
			{const from = $derived(at(r.before))}
			{const to = $derived(at(r.after))}
			{const right = $derived(r.times >= 1)}
			{const flip = $derived(((right ? 100 - to : to) / 100) * w < room(r.after))}
			{const east = $derived(r.after === 0 || (r.after !== 1 && right !== flip))}
			{const edge = $derived(flip || r.after === 0 || r.after === 1 ? from : to)}
			<li class="row">
				<span class="head"><b>{r.name}</b><span class="seen">스팸 {r.spam} · 보통 {r.plain}</span><span class="times">{times(r.times)}</span></span>
				<span class="lane">
					{#if Number.isNaN(r.after)}
						<span class="none">{Number.isNaN(r.before) ? '' : '양쪽 다 0이 되어 답이 없음'}</span>
					{:else}
						<span class="drop" style:left="{from}%"></span>
						<span class={['push', right ? 'spam' : 'plain']} style:left={right ? `${from}%` : `calc(${to}% + 6px)`} style:width="max(0px, calc({Math.abs(to - from)}% - 6px))"></span>
						<span class="dot" style:left="{to}%"></span>
						<b class={{ tag: true, last: i === rows.length - 1 }} style:left={east ? `calc(${edge}% + 11px)` : undefined} style:right={east ? undefined : `calc(${100 - edge}% + 11px)`}>{sure(r.after)}</b>
					{/if}
				</span>
			</li>
		{/each}
		<li class="grid" aria-hidden="true">{#each ticks as t (t.p)}<i class={{ mid: t.p === 0.5 }} style:left="{at(t.p)}%"></i>{/each}</li>
	</ol>
</div>

<style>
	.pushes { --head: 15.4em; --line: 34px; margin-top: 12px; font-size: 15px; line-height: 1.4; }
	.row { display: grid; grid-template-columns: var(--head) minmax(0, 1fr); align-items: center; }
	.lane { position: relative; display: block; height: 100%; }
	.ends { height: 22px; font-size: 14px; }
	.ends .lane { display: flex; justify-content: space-between; }
	.ends b { font-weight: 600; }
	.axis { height: 22px; }
	.axis .head span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.axis i { position: absolute; transform: translateX(-50%); font-style: normal; font-size: 13px; color: var(--ink3); white-space: nowrap; }
	ol { position: relative; list-style: none; margin: 0; padding: 0; height: calc(var(--slots) * var(--line)); }
	li.row { position: relative; z-index: 1; height: var(--line); }
	.head { display: grid; grid-template-columns: 2.7em 1fr 3.4em; align-items: baseline; padding-right: 14px; white-space: nowrap; }
	.first { display: block; font-weight: 600; }
	.seen { font-size: 14px; color: var(--ink2); }
	.times { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
	.push { position: absolute; top: calc(50% - 9px); height: 18px; transition: left 0.25s, width 0.25s; }
	.spam { background: var(--c2); clip-path: polygon(0 0, max(0px, calc(100% - 10px)) 0, 100% 50%, max(0px, calc(100% - 10px)) 100%, 0 100%); }
	.plain { background: var(--c1); clip-path: polygon(100% 0, min(100%, 10px) 0, 0 50%, min(100%, 10px) 100%, 100% 100%); }
	.drop { position: absolute; top: calc(var(--line) * -0.5 + 5px); height: calc(var(--line) - 5px); width: 0; border-left: 1.5px solid var(--model); margin-left: -0.75px; opacity: 0.6; transition: left 0.25s; }
	.dot { position: absolute; top: calc(50% - 5px); width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: var(--model); outline: 1.5px solid var(--paper); transition: left 0.25s; }
	.tag { position: absolute; top: calc(50% - 0.7em); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--ink2); background: var(--paper); padding: 0 1px; }
	.last { font-weight: 700; font-size: 17px; color: var(--ink); }
	.none { position: absolute; left: 50%; top: calc(50% - 0.7em); transform: translateX(-50%); background: var(--paper); padding: 0 6px; font-weight: 600; white-space: nowrap; }
	.grid { position: absolute; z-index: 0; top: 0; bottom: 0; left: var(--head); right: 0; }
	.grid i { position: absolute; top: 0; bottom: 0; width: 1px; margin-left: -0.5px; background: var(--rule); }
	.grid .mid { background: var(--ink3); }
	@media (max-width: 640px) {
		.pushes { --head: 6.4em; }
		.head { grid-template-columns: 2.7em 1fr; padding-right: 8px; }
		.head .seen { display: none; }
	}
</style>
