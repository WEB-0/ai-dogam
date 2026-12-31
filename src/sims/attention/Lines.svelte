<script lang="ts">
	/*
	  왼쪽은 원문의 낱말과 그 낱말까지 읽은 기억, 오른쪽은 쓴 영어. 이은 줄의 굵기가 그 영어 낱말을 쓸 때 본 비율이다.
	  오른쪽 낱말을 누르면 그 낱말의 줄이 짙어지고, 왼쪽 낱말을 누르면 그 낱말을 가린다.
	*/
	import { pct } from '#kit';
	import Line from '../../worlds/memory/Line.svelte';
	export interface Left { word: string; h: readonly number[]; cover: boolean; bad: boolean }
	export interface Right { text: string; /** 몇 번째로 쓴 낱말인가. 빠뜨린 말이면 null */ t: number | null; bad: boolean; note?: string }
	interface Props { left: readonly Left[]; right: readonly Right[]; looks: readonly (readonly number[])[]; picked: number; shown?: number; onpick: (t: number) => void; oncover: (j: number) => void }
	let { left, right, looks, picked, shown = Infinity, onpick, oncover }: Props = $props();
	let box = $state(0);
	const W = $derived(box || 828);
	const small = $derived(W < 560);
	const rowR = $derived(Math.max(21, Math.min(small ? 34 : 33, (small ? 560 : 400) / right.length))), H = $derived(rowR * Math.max(right.length, small ? 9 : 10));
	const rowL = $derived(Math.min(42, H / left.length)), topL = $derived((H - rowL * left.length) / 2), topR = $derived((H - rowR * right.length) / 2);
	/* 폭이 모자라면 기억 띠부터 줄여 이은 줄이 지나갈 자리를 남긴다 */
	const c = $derived(small ? { word: 66, strip: Math.max(32, Math.min(56, W - 302)), share: 39, right: 104 } : { word: 88, strip: Math.min(232, W - 468), share: 46, right: 226 });
	const xs = $derived(c.word + c.strip + c.share + 10), xe = $derived(W - c.right - 8);
	const yL = $derived((j: number) => topL + (j + 0.5) * rowL), yR = $derived((i: number) => topR + (i + 0.5) * rowR);
	const path = $derived((j: number, i: number) => { const a = yL(j), b = yR(i), m = (xe - xs) * 0.45; return `M${xs} ${a.toFixed(1)}C${xs + m} ${a.toFixed(1)} ${xe - m} ${b.toFixed(1)} ${xe} ${b.toFixed(1)}`; });
	const lines = $derived(right.flatMap((r, i) => (r.t === null || r.t >= shown ? [] : looks[r.t].map((w, j) => ({ key: `${r.t}-${j}`, w, on: r.t === picked, d: path(j, i) })).filter((q) => q.w >= (q.on ? 0.01 : 0.08)))).sort((a, b) => +a.on - +b.on));
	const now = $derived(looks[picked] ?? []);
</script>

<div class={['head', { small, raw: !box }]} aria-hidden="true"><span style:width="{c.word - 8}px">원문</span><span style:width="{c.strip}px">{small ? '기억' : '그 낱말까지 읽은 기억'}</span><span style:width="{c.share}px">{small ? '비율' : '본 비율'}</span><span class="to" style:left="{xe + 4}px">쓴 영어</span></div>
<div class={['lines', { small, raw: !box }]} bind:clientWidth={box} style:height="{H}px">
	<svg width={W} height={H} aria-hidden="true">
		{#each lines as l (l.key)}<path d={l.d} class={{ on: l.on }} style:stroke-width={l.on ? 1.5 + 9 * l.w : 0.8 + 1.4 * l.w} />{/each}
	</svg>
	<ol aria-label="원문. 누르면 가린다">
		{#each left as r, j (j)}
			<li style:top="{yL(j) - rowL / 2}px" style:height="{rowL}px">
				<button type="button" class={['ko', { cover: r.cover, bad: r.bad }]} style:width="{c.word}px" aria-pressed={r.cover} onclick={() => oncover(j)}><span>{r.word}</span><span class="vh"> 가리기</span></button>
				<span class="strip" style:width="{c.strip}px"><Line cells={r.h} h={Math.min(26, rowL - 5)} gap={small ? 0.5 : 2} /></span>
				<span class="share num" style:width="{c.share}px">{now[j] >= 0.005 ? pct(now[j]) : ''}</span>
			</li>
		{/each}
	</ol>
	<ol aria-label="쓴 영어. 누르면 그 낱말을 쓸 때 본 곳이 나온다">
		{#each right as r, i (i)}
			<li class={['say', { wait: r.t !== null && r.t >= shown }]} style:top="{yR(i) - rowR / 2}px" style:left="{xe + 4}px" style:height="{rowR}px">
				{#if r.t !== null}<button type="button" class={['en', { on: r.t === picked, bad: r.bad, tight: rowR < 24 }]} lang="en" aria-pressed={r.t === picked} onclick={() => onpick(r.t!)}>{r.text}</button>{:else}<span class="lost">{r.text}</span>{/if}
				{#if r.note}<small class={{ plain: r.note === '없던 말' }} lang={r.note === '없던 말' ? 'ko' : 'en'}>{r.note}</small>{/if}
			</li>
		{/each}
	</ol>
</div>

<style>
	.head { position: relative; display: flex; font-size: 13.5px; line-height: 20px; color: var(--ink2); white-space: nowrap; }
	.head span:first-child { text-align: right; margin-right: 8px; }
	.head span:nth-child(3) { text-align: right; }
	.head .to { position: absolute; padding-left: 6px; }
	.head.small { font-size: 12.5px; }
	.lines { position: relative; }
	/* 폭을 재기 전(미리 그려 둔 쪽)에는 넓은 화면으로 그리므로 휴대전화에서 옆으로 넘치지 않게 자른다 */
	.raw { overflow: hidden; }
	svg { position: absolute; inset: 0; overflow: visible; }
	path { fill: none; stroke: color-mix(in oklab, var(--model) 38%, var(--paper)); transition: stroke-width 0.25s; }
	.on { stroke: var(--model); }
	ol { list-style: none; margin: 0; padding: 0; }
	li { position: absolute; display: flex; align-items: center; white-space: nowrap; }
	button { padding: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; }
	.ko { display: flex; justify-content: flex-end; align-items: center; padding-right: 8px; height: 100%; font-size: 16px; }
	.ko span:first-child { padding: 1px 3px; border-radius: 2px; }
	.ko:hover span:first-child { box-shadow: 0 0 0 1.5px var(--hand); }
	.cover span:first-child { background: var(--hand); color: transparent; }
	.bad.ko span:first-child { text-decoration: underline 2px var(--err); text-underline-offset: 3px; }
	.share { text-align: right; font-size: 14px; font-weight: 650; }
	.en { padding: 0 6px; height: min(100%, 28px); border-radius: 3px; font-size: 17px; font-weight: 550; }
	.en:hover { box-shadow: 0 0 0 1.5px var(--hand); }
	.en.on { outline: 2.5px solid var(--hand); outline-offset: -1px; font-weight: 700; }
	.en.bad { text-decoration: underline 2.5px var(--err); text-underline-offset: 3px; background: var(--err-wash); }
	.tight { font-size: 15px; line-height: 1; }
	.en.bad.tight { text-decoration-thickness: 2px; text-underline-offset: 2px; }
	small { margin-left: 8px; font-size: 14px; font-weight: 600; color: var(--good-ink); }
	small.plain { color: var(--ink2); font-weight: 400; }
	.lost { padding: 0 6px; font-size: 14px; color: var(--err-ink); font-weight: 600; }
	.wait { visibility: hidden; }
	.small .ko { font-size: 13.5px; padding-right: 5px; }
	.small .en { height: 100%; font-size: 15px; padding: 0 4px; }
	.small .en.bad { height: auto; min-height: 60%; }
	.small .share { font-size: 12.5px; }
	.small small { font-size: 12.5px; line-height: 1.05; margin-left: 4px; }
	/* 좁은 화면: 바른 번역이 옆에 안 들어가면 아래로 내리고, 빠진 말은 두 줄로 접는다 */
	.small li.say { width: 110px; flex-wrap: wrap; align-content: center; }
	.small .lost + small { flex: 1 1 0; white-space: normal; }
	.small .lost { padding: 0 0 0 4px; font-size: 13px; }
</style>
