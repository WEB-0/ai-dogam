<script lang="ts">
	/*
	  글을 조각마다 상자로 늘어놓은 그림. 조각을 누르면 그 자리가 괄호로 싼 빈칸이 되고, 빈칸에서 다른 조각으로 줄을 긋는다. 글이 길면 여러 줄로 접는다.

	    <Blank {pieces} {at} fill="썰매" lines={by} veil marks={marks} swap={{ at: 5, words: ['먹었다', '만났다'] }} label="…" onpick={(i) => (at = i)} onswap={(k) => …} />

	  pieces 는 { text, glue, after } 의 목록(glue 는 앞 조각에 붙는 조사, after 는 뒤에 붙는 마침표). 번호는 모두 이 목록의 차례다.
	  lines[i] 는 줄의 굵기(0~1), veil 은 빈칸 뒤를 빗금으로 덮기, marks[i] 는 조각 밑에 긋는 두 줄(위는 파랑, 아래는 회색)을 그을지.
	  상자를 놓는 셈은 lay.ts 에 있다. 두 글을 위아래로 놓고 줄로 이으려면 lay 와 thread 를 바로 쓴다.
	*/
	import { rise, strong, thick } from '../attention/arcs';
	import { lay, thread, type Piece } from './lay';
	interface Props {
		pieces: readonly Piece[]; at: number; label: string;
		fill?: string; lines?: readonly number[]; veil?: boolean;
		marks?: readonly (readonly [boolean, boolean] | undefined)[];
		swap?: { at: number; words: readonly string[] };
		/** 그림의 가장 낮은 높이. 글을 바꿀 때 아래가 덜 밀리게 */
		least?: number;
		onpick?: (i: number) => void; onswap?: (k: number) => void;
	}
	let { pieces, at, label, fill = '', lines = [], veil = false, marks = [], swap, least = 0, onpick, onswap }: Props = $props();

	let wide = $state(829);
	const W = $derived(Math.max(280, wide || 0)), small = $derived(W < 620);
	const l = $derived(lay(pieces, W, { big: pieces.length < 12 ? (small ? 21 : 29) : small ? 16 : 20, least: 13, blank: { at, text: `(${fill || '?'})` }, pad: small ? 3 : 5, slim: small ? 24 : 28 }));
	const one = $derived(l.rows === 1), H = $derived(one ? (small ? 40 : 48) : 34), SKY = $derived(one ? (small ? 62 : 84) : small ? 20 : 26), UNDER = 11, CHIP = 44;
	const shift = $derived(one ? (W - l.end[0]) / 2 : 0), chipRow = $derived(swap?.words.length ? l.box[swap.at].row : -1);
	const top = $derived((r: number) => SKY + r * (H + UNDER + SKY) + (chipRow >= 0 && r > chipRow ? CHIP - 10 : 0));
	const tall = $derived(top(l.rows - 1) + H + UNDER + (chipRow === l.rows - 1 ? CHIP : 0) + 2), low = $derived(Math.max(0, (least - tall) / 2));
	const paths = $derived.by(() => {
		const a = l.box[at];
		return pieces.map((_, j) => {
			const b = l.box[j], w = j === at ? 0 : (lines[j] ?? 0), x0 = a.mid + shift, x1 = b.mid + shift;
			const d = b.row === a.row ? thread({ x: x0, y: top(a.row) }, { x: x1, y: top(b.row) }, one ? rise(x1 - x0, SKY - 12, Math.min(W, 640)) : rise(x1 - x0, SKY - 5, W * 0.4)) : b.row > a.row ? thread({ x: x0, y: top(a.row) + H }, { x: x1, y: top(b.row) }) : thread({ x: x0, y: top(a.row) }, { x: x1, y: top(b.row) + H });
			return { d, w };
		});
	});
	const chips = $derived.by(() => {
		if (!swap?.words.length) return null;
		const fs = Math.min(l.fs, 22), one = Math.max(...swap.words.map((w) => w.length)) * 0.88 * fs + 20, gap = 6, need = swap.words.length * (one + gap) - gap;
		return { fs, one, gap, x: Math.max(0, Math.min(l.box[swap.at].x + shift, W - need)), y: top(chipRow) + H + UNDER + 4 };
	});
	function keys(e: KeyboardEvent, i: number) {
		const to = i + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0);
		if (to === i || !pieces[to]) return;
		e.preventDefault(); onpick?.(to);
		(e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('.piece')[to]?.focus();
	}
</script>

<div class="blank" bind:clientWidth={wide} style:height="{Math.max(tall, least)}px" role="group" aria-label="{label}. 좌우 화살표로 빈칸을 옮긴다">
	<svg width={W} height={tall} style:top="{low}px" aria-hidden="true">{#each paths as p, j (j)}{#if p.w > 0.05}<path d={p.d} style:stroke-width={thick(p.w, one ? 11 : 8)} style:opacity={strong(p.w)} />{/if}{/each}</svg>
	{#each pieces as p, i (i)}
		{const b = $derived(l.box[i])}{const dot = $derived(p.after ? 0.3 * l.fs : 0)}{const m = $derived(marks[i])}
		<button type="button" class={['piece', { on: i === at, veil: veil && i > at, glue: p.glue }]} tabindex={i === at ? 0 : -1} aria-pressed={i === at} aria-label={i === at ? `빈칸, 모델의 답 ${fill || '아직 없음'}` : p.text}
			style:left="{b.x + shift}px" style:top="{low + top(b.row)}px" style:width="{b.w - dot + (p.glue ? 1 : 0)}px" style:margin-left={p.glue ? '-1px' : '0'} style:height="{H}px" style:font-size="{l.fs}px" onclick={() => onpick?.(i)} onkeydown={(e) => keys(e, i)}>{#if i === at}<i>(</i>{fill || '?'}<i>)</i>{:else}{p.text}{/if}</button>
		{#if p.after}<span class="after" style:left="{b.x + shift + b.w - dot}px" style:top="{low + top(b.row)}px" style:line-height="{H}px" style:font-size="{l.fs}px" aria-hidden="true">{p.after}</span>{/if}
		{#if m}<span class="mark" style:left="{b.x + shift + 1}px" style:width="{b.w - dot - 2}px" style:top="{low + top(b.row) + H + 3}px"><i class={{ hit: m[0] }}></i><i class={{ hit: m[1] }}></i></span>{/if}
	{/each}
	{#if swap && chips}{#each swap.words as w, k (w)}<button type="button" class="chip" style:left="{chips.x + k * (chips.one + chips.gap)}px" style:top="{low + chips.y}px" style:width="{chips.one}px" style:font-size="{chips.fs}px" onclick={() => onswap?.(k)}>{w}</button>{/each}{/if}
</div>

<style>
	.blank { position: relative; }
	svg { position: absolute; left: 0; overflow: visible; }
	path { fill: none; stroke: var(--model); stroke-linecap: round; transition: stroke-width 0.25s, opacity 0.25s; }
	.piece, .chip { position: absolute; display: flex; align-items: center; justify-content: center; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font-weight: 550; line-height: 1; white-space: nowrap; cursor: pointer; }
	.piece:hover { border-color: var(--hand); z-index: 1; }
	.on { outline: 2.5px solid var(--hand); outline-offset: -1px; color: var(--model-ink); font-weight: 700; z-index: 2; }
	.on i { font-style: normal; font-weight: 400; color: var(--hand-ink); }
	.on i:first-child { margin-right: 0.08em; }
	.on i:last-child { margin-left: 0.08em; }
	.veil { background: repeating-linear-gradient(135deg, transparent 0 5px, var(--rule2) 5px 6px), var(--paper); }
	.after { position: absolute; pointer-events: none; }
	.mark { position: absolute; display: grid; gap: 2px; }
	.mark i { height: 3px; }
	.mark i.hit { background: var(--model); }
	.mark i + i.hit { background: var(--ink3); }
	.chip { height: 34px; border: 1.5px dashed var(--hand); color: var(--hand-ink); }
	.chip:hover { background: var(--hand-wash); }
</style>
