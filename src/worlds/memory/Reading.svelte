<script lang="ts">
	/*
	  이야기를 읽는 그림. 한 줄이 한 문장이고, 가운데 띠가 그 문장을 읽고 난 뒤의 기억 칸이다. 위아래 띠 사이에 틈이 없어서
	  그대로 남은 칸은 세로줄로 이어지고 고쳐 쓴 칸은 색이 끊긴다. 주황 줄을 끌면 묻는 자리가 옮겨 간다. 90·91·100번이 함께 쓴다.

	    <Reading {lines} bind:at cells={문장마다의 기억 칸(안 읽었으면 null)} answer={m.answer(걸음)} title="기억 칸 24개" sideTitle="남은 흔적">
	      {#snippet side(t)}…t번째 문장 오른쪽에 놓을 것(흔적 막대, 문)…{/snippet}
	    </Reading>

	  reading   재생할 때 지금 읽는 낱말의 번호(0…35)
	  picked    고른 낱말 { t, w }. onpick 을 주면 낱말을 누를 수 있다
	  onplace   주면 첫 문장의 곳을 골라 바꿀 수 있다
	  min       묻는 줄을 여기보다 위로 올릴 수 없다
	  groups    칸을 묶음으로 나눠 그린다: [{ name: '민수 칸', n: 6 }, …]. n 을 모두 더하면 칸 수와 같아야 한다. title 자리에 묶음 이름이 나온다
	  gate      (t, g) => ({ keep, hand }) | null. 문장 t 의 윗변에 묶음 g 의 문을 그린다. keep 이 1이면 활짝 열리고 0이면 닫힌다. hand 면 주황
	  ongate    주면 문을 누를 수 있다. picked 대신 묶음을 고르게 하려면 group(고른 묶음 번호)과 ongroup 을 준다
	  mark      (t, w) => 0…1. 낱말 밑에 이 비율만큼 찬 파란 막대를 긋는다(맘바가 낱말을 기억에 써넣는 비율). null 이면 긋지 않는다
	  sideHead  sideTitle 대신 오른쪽 칸의 머리에 놓을 것. 휴대전화에서는 맨 위에 한 줄로 놓인다
	  narrow    휴대전화에서는 오른쪽 칸을 빼고 띠를 넓게 그린다
	  아직 읽지 않은 문장의 칸은 옅은 바탕으로 비워 둔다
	  --side    오른쪽 칸의 너비(CSS). 기본 34%. 휴대전화에서는 --side-small(24%), 묶음 사이의 틈은 --gap-small(5px)
	*/
	import type { Snippet } from 'svelte';
	import { pct, theme } from '#kit';
	import { best } from './cells';
	import { PEOPLE, PLACES, truth, type Line } from './tale';
	import { tint } from './tint';
	interface Props {
		lines: readonly Line[]; at: number; cells: readonly (ArrayLike<number> | null)[]; answer: readonly (readonly number[])[] | null; title: string;
		groups?: readonly { name: string; n: number }[]; group?: number; ongroup?: (g: number) => void; gate?: (t: number, g: number) => { keep: number; hand: boolean } | null; ongate?: (t: number, g: number) => void;
		mark?: (t: number, w: number) => number | null; sideTitle?: string; sideHead?: Snippet; side?: Snippet<[number]>; narrow?: boolean; reading?: number | null; picked?: { t: number; w: number } | null; onpick?: (t: number, w: number) => void; onplace?: (to: number) => void; onat?: () => void; min?: number;
	}
	let { lines, at = $bindable(), cells, answer, title, groups, group, ongroup, gate, ongate, mark, sideTitle, sideHead, side, narrow = false, reading = null, picked = null, onpick, onplace, onat, min = 0 }: Props = $props();
	const last = $derived(lines.length - 1), real = $derived(truth(lines, at));
	const parts = $derived((groups ?? [{ name: title, n: 24 }]).map((g, i, all) => ({ ...g, from: all.slice(0, i).reduce((s, x) => s + x.n, 0) })));
	const band = $derived((v: ArrayLike<number>, from: number, n: number) => `linear-gradient(90deg,${Array.from({ length: n }, (_, j) => `${tint(theme.c, v[from + j])} ${((j / n) * 100).toFixed(2)}% ${(((j + 1) / n) * 100).toFixed(2)}%`).join(',')})`);
	let box = $state<HTMLElement>(), grab = 0, held = $state(false);
	function put(k: number) { const v = Math.max(min, Math.min(last, k)); if (v !== at) { at = v; onat?.(); } }
	function down(e: PointerEvent) { const g = e.currentTarget as HTMLElement; g.setPointerCapture(e.pointerId); held = true; grab = e.clientY - g.getBoundingClientRect().top; }
	function drag(e: PointerEvent) {
		if (!held || !box) return;
		const row = box.querySelector<HTMLElement>('.row')!; const h = row.offsetHeight;
		put(Math.round((e.clientY - grab - box.getBoundingClientRect().top) / h) - 1);
	}
	function key(e: KeyboardEvent) {
		const k = ({ ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: min, End: last } as Record<string, number>)[e.key];
		if (k !== undefined) { e.preventDefault(); put(k); }
	}
</script>

{#snippet strip(m: ArrayLike<number> | null, from: number, n: number)}<i class="strip" style:--n={n} style:background-image={m ? band(m, from, n) : undefined}></i>{/snippet}

<div class={['reading', { wide: !!side, narrow }]}>
	<div class="head">
		<span>이야기</span>
		{#if groups}<span class="cells names">{#each parts as g, b (b)}{#if ongroup && b < 3}<button type="button" style:flex={g.n} class={{ on: b === group }} aria-pressed={b === group} onclick={() => ongroup(b)}>{g.name}</button>{:else}<span style:flex={g.n}>{g.name}</span>{/if}{/each}</span>
		{:else}<span>{title}</span>{/if}
		{#if side}<span class={['side', { own: !!sideHead }]}>{#if sideHead}{@render sideHead()}{:else}{sideTitle ?? ''}{/if}</span>{/if}
	</div>
	<div class="rows" bind:this={box}>
		{#each lines as line, t (t)}
			{const m = $derived(cells[t])}
			<div class={['row', { off: t > at, view: line.who < 0 }]} style:order={2 * t}>
				<span class="say">
					{#each line.words as word, w (w)}
						{const on = $derived(picked?.t === t && picked.w === w)}
						{const rate = $derived(mark?.(t, w) ?? null)}
						{const bar = $derived(rate === null ? undefined : `${(rate * 100).toFixed(1)}%`)}
						{#if t === 0 && w === 1 && onplace}
							<span class={['pick', { on, marked: rate !== null }]} style:--bar={bar}><select aria-label="첫 문장에서 민수가 간 곳" value={line.to} onchange={(e) => { onplace(Number(e.currentTarget.value)); onpick?.(0, 1); }} onfocus={() => onpick?.(0, 1)}>{#each PLACES as p, i (p)}<option value={i}>{p}에</option>{/each}</select><svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg></span>
						{:else}
							{#if onpick}<button type="button" class={['word', { on, now: reading === 3 * t + w, marked: rate !== null }]} style:--bar={bar} aria-pressed={on} onclick={() => onpick(t, w)}>{word}</button>
							{:else}<span class={['word', { now: reading === 3 * t + w, marked: rate !== null }]} style:--bar={bar}>{word}</span>{/if}
						{/if}
					{/each}
				</span>
				<span class="cells" role={ongate && m ? 'group' : 'img'} aria-label={m ? `‘${line.words.join(' ')}’를 읽은 뒤의 기억 칸 ${m.length}개` : '아직 읽지 않음'}>
					{#each parts as g, b (b)}
						{const k = $derived(m ? (gate?.(t, b) ?? null) : null)}
						{#if k && ongate}
							<button type="button" class={['block', { hand: k.hand }]} style:flex={g.n} aria-pressed={k.hand} aria-label="{g.name}의 문, ‘{line.words.join(' ')}’에서 남기는 비율 {pct(k.keep)}" onclick={() => ongate(t, b)}>{@render strip(m, g.from, g.n)}<i class="door" style:--w="{((1 - k.keep) * 50).toFixed(1)}%"></i></button>
						{:else}
							<span class={['block', { hand: k?.hand }]} style:flex={g.n}>{@render strip(m, g.from, g.n)}{#if k}<i class="door" style:--w="{((1 - k.keep) * 50).toFixed(1)}%"></i>{/if}</span>
						{/if}
					{/each}
				</span>
				{#if side}<span class="side">{#if m}{@render side(t)}{/if}</span>{/if}
			</div>
		{/each}
		<div class={['ask', { held }]} style:order={2 * at + 1}>
			<div class="grip" role="slider" tabindex="0" aria-label="묻는 자리" aria-orientation="vertical" aria-valuemin={min + 1} aria-valuemax={last + 1} aria-valuenow={at + 1} aria-valuetext="{at + 1}번째 문장까지 읽고 묻기" onpointerdown={down} onpointermove={drag} onpointerup={() => (held = false)} onpointercancel={() => (held = false)} onkeydown={key}><i></i><b>여기서 묻기</b></div>
			<ul>
				{#each PEOPLE as p, i (p)}
					{const a = $derived(answer ? best(answer[i]) : -1)}
					<li>
						<span class="who">{p}가 있는 곳은?</span>
						{#if !answer}<span class="wait">읽는 중</span>
						{:else if real[i] < 0}<span class="wait">아직 안 나옴</span>
						{:else}<span class="ans"><b>{PLACES[a]}</b> <span class="num">{pct(answer[i][a])}</span></span><span class={a === real[i] ? 'yes' : 'no'}>{a === real[i] ? '맞음' : `틀림, ${PLACES[real[i]]}`}</span>{/if}
					</li>
				{/each}
			</ul>
		</div>
	</div>
</div>

<style>
	.reading { --rh: 28px; --cols: minmax(186px, 1fr) 1.3fr; font-size: 16px; line-height: 1.3; }
	.wide { --cols: minmax(186px, 0.9fr) 1.25fr var(--side, 34%); }
	.head, .row { display: grid; grid-template-columns: var(--cols); column-gap: 18px; }
	.head { font-size: 13px; font-weight: 500; color: var(--ink2); padding-bottom: 5px; align-items: end; }
	.rows { display: flex; flex-direction: column; }
	.row { height: var(--rh); }
	.say { display: flex; align-items: center; gap: 1px; white-space: nowrap; min-width: 0; }
	.word, .pick { padding: 0 3px; line-height: 24px; border: 0; border-radius: 3px; background: none; font: inherit; line-height: 24px; color: var(--ink); }
	button.word { cursor: pointer; }
	button.word:hover { box-shadow: inset 0 0 0 1px var(--hand); }
	.view .word { color: var(--ink2); }
	.off .word { color: var(--ink3); }
	.now { background: var(--model-wash); color: var(--model-ink) !important; font-weight: 650; }
	.marked { background: linear-gradient(90deg, var(--model) var(--bar), color-mix(in srgb, var(--ink3) 28%, transparent) 0) 0 100% / 100% 4px no-repeat; background-origin: content-box; }
	.marked.now { background-color: var(--model-wash); }
	.on { box-shadow: inset 0 0 0 2px var(--hand) !important; font-weight: 650; }
	.pick { position: relative; display: inline-flex; align-items: center; box-shadow: inset 0 0 0 1px var(--hand); }
	.pick select { appearance: none; border: 0; background: none; padding: 0 13px 0 0; margin: 0; height: 24px; line-height: 24px; font: inherit; color: inherit; cursor: pointer; border-radius: 3px; }
	.pick svg { position: absolute; right: 4px; pointer-events: none; }
	.pick path { fill: none; stroke: var(--hand-ink); stroke-width: 1.8; }
	.marked.pick { box-shadow: 0 0 0 1px var(--hand); }
	.marked.on { box-shadow: 0 0 0 2px var(--hand) !important; }
	option { color: var(--ink); background: var(--paper); font-weight: 400; }
	.cells { display: flex; gap: 8px; min-width: 0; }
	.block { position: relative; display: block; min-width: 0; height: 100%; padding: 0; border: 0; background: none; border-radius: 0; }
	button.block { cursor: pointer; }
	button.block:hover .strip { box-shadow: inset 0 0 0 2px var(--hand); }
	.strip { position: absolute; inset: 0; background-color: var(--paper2); mask: repeating-linear-gradient(90deg, #000 0 calc(100% / var(--n) - 1.5px), transparent 0 calc(100% / var(--n))); }
	.door { position: absolute; z-index: 1; inset: -3px -1px auto; height: 6px; --l: max(3px, var(--w)); background: linear-gradient(90deg, var(--ink) var(--l), transparent 0 calc(100% - var(--l)), var(--ink) 0); }
	.hand .door { inset: -5px -2px auto; height: 9px; --l: max(6px, var(--w)); background: linear-gradient(90deg, var(--hand) var(--l), transparent 0 calc(100% - var(--l)), var(--hand) 0); }
	.names > * { min-width: 0; text-align: center; white-space: nowrap; }
	.names button { border: 0; background: none; padding: 0; min-height: 26px; font: inherit; color: inherit; cursor: pointer; border-radius: 3px; }
	.names span { line-height: 26px; }
	.head .side { display: block; }
	.names button:hover { box-shadow: inset 0 0 0 1px var(--hand); }
	.side { display: flex; align-items: center; min-width: 0; }
	.ask { display: grid; grid-template-columns: auto 1fr; column-gap: 20px; align-items: center; margin: 5px 0 7px; padding: 9px 0; border-block: 2px solid var(--hand); }
	.grip { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px 0 4px; touch-action: none; cursor: ns-resize; user-select: none; font-size: 15px; }
	.grip b { color: var(--hand-ink); font-weight: 650; }
	.grip i { position: relative; width: 20px; height: 20px; border-radius: 50%; background: var(--hand); border: 2px solid var(--paper); box-shadow: 0 0 0 1.5px var(--hand); flex: none; }
	.grip i::before, .grip i::after { content: ''; position: absolute; left: 50%; margin-left: -3px; border: 3px solid transparent; }
	.grip i::before { top: -1px; border-bottom: 5px solid var(--paper); }
	.grip i::after { bottom: -1px; border-top: 5px solid var(--paper); }
	.held { background: var(--hand-wash); }
	.ask ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 14px; }
	.ask li { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; align-items: baseline; min-width: 0; }
	.who { grid-column: 1 / -1; font-size: 13px; color: var(--ink2); }
	.ans { font-size: 17px; white-space: nowrap; }
	.ans b { color: var(--model-ink); font-weight: 700; }
	.ans .num { font-size: 14px; color: var(--ink2); }
	.wait { grid-column: 1 / -1; font-size: 14px; color: var(--ink3); }
	.yes, .no { font-size: 14px; font-weight: 600; white-space: nowrap; }
	.yes { color: var(--good-ink); }
	.no { color: var(--err-ink); }
	@media (max-width: 700px) {
		/* 첫 화면에서 답 줄까지 보이도록 줄과 손잡이를 낮춘다 */
		.reading { --rh: 26px; --cols: 148px 1fr; font-size: 13px; }
		.wide { --cols: 146px 1fr var(--side-small, 24%); }
		.head, .row { column-gap: 8px; }
		.head { font-size: 12px; }
		.cells { gap: var(--gap-small, 5px); }
		.head .own { grid-column: 1 / -1; order: -1; margin-bottom: 3px; }
		.narrow { --cols: 146px 1fr; }
		.narrow .side { display: none; }
		.names > * { min-height: 22px !important; line-height: 22px; }
		.narrow .names button { pointer-events: none; box-shadow: none !important; font-weight: 500; }
		.word, .pick { padding: 0 2px; }
		.ask { grid-template-columns: 1fr; row-gap: 2px; padding: 4px 0 7px; }
		.grip { min-height: 28px; }
		.ask ul { gap: 0 6px; }
		.ask li { grid-template-columns: 1fr; }
		.ans { font-size: 16px; }
		.yes, .no { font-size: 13px; }
	}
</style>
