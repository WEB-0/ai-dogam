<script lang="ts">
	/*
	  검은 글은 읽는 쪽에 넣은 것, 파란 글은 쓰는 쪽이 쓴 것. 문장마다 한 단을 두어 원문 바로 아래에 그 차례의 답 문장을 놓고,
	  쓴 조각마다 그 조각을 쓸 때 원문에서 본 곳으로 줄을 잇는다. 답이 한 문장이거나 문장이 아니면 맨 아래 단에 놓는다.
	  아래 조각을 누르면 그 줄들이 짙어지고, 위 조각을 누르면 onsrc 를 부른다(말 바꿔 끼우기나 가리기).
	  지시문 자리와 단의 높이는 가장 긴 것에 맞춰 비워 두어, 지시문을 바꿔도 글이 움직이지 않는다.
	*/
	import { em, lay, thread, type Lay } from '../../worlds/pretrained/lay';
	import { MARKS, spans, type Box, type Wrote } from './algo';
	interface Props {
		/** 쌍점까지 붙인 지시문. 배운 적 없는 것이면 strange */
		ask: string; strange?: boolean; src: readonly Box[]; holes: readonly number[]; out: readonly Wrote[];
		/** 지금까지 쓴 상자 수, 고른 상자(-1 이면 없음) */
		shown: number; picked: number;
		/** 자리를 잡아 둘 답들. 어느 것을 보여도 그림의 높이가 같다 */
		all: readonly (readonly Box[])[];
		blank: boolean; lang?: string; onpick: (i: number) => void; onsrc: (i: number) => void;
	}
	let { ask, strange = false, src, holes, out, shown, picked, all, blank, lang, onpick, onsrc }: Props = $props();
	const WIDE = '빈칸 채우기:', H = 34;
	let box = $state(0);
	const W = $derived(Math.max(280, box || 829)), small = $derived(W < 620), SKY = $derived(small ? 32 : 42), GAP = $derived(small ? 10 : 12), LINE = 6;
	/** 문장마다 나눈 상자 번호들 */
	function sentences(b: readonly Box[]): number[][] {
		const rows: number[][] = [[]];
		b.forEach((p, i) => { rows.at(-1)!.push(i); if (p.after && i + 1 < b.length) rows.push([]); });
		return rows;
	}
	const S = $derived(sentences(src)), N = $derived(S.length);
	/** 답의 문장을 단에 나누어 담는다 */
	const bands = $derived((o: readonly Box[]) => { const c = sentences(o), rows: number[][][] = Array.from({ length: N }, () => []); c.forEach((s, k) => rows[c.length === 1 ? N - 1 : Math.min(k, N - 1)].push(s)); return rows; });
	/* 글자 크기: 원문은 문장마다 한 줄에, 답은 되도록 한 줄(좁은 화면에서는 두 줄)에 들어가는 가장 큰 것 */
	const set = $derived((b: readonly Box[], ids: readonly number[], w: number, fs: number, breaks: number[] = []): Lay => lay(ids.map((i) => b[i]), w, { big: fs, least: fs, most: 99, breaks, pad: small ? 3 : 5, slim: small ? 21 : 26 }));
	const askW = $derived((fs: number) => em(WIDE) * fs + 10), LEFT = $derived((fs: number) => (small ? 0 : 60 + askW(fs) + 8));
	const fsS = $derived.by(() => { for (let fs = small ? 16 : 20; ; fs -= 0.5) if (fs <= 13 || S.every((s) => set(src, s, W - LEFT(fs), fs).rows === 1)) return fs; });
	const left = $derived(LEFT(fsS)), room = $derived(W - left);
	const place = $derived((o: readonly Box[], fs: number) => bands(o).map((c) => { const ids = c.flat(), breaks = c.slice(1).map((s) => ids.indexOf(s[0])); return { ids, l: set(o, ids, room, fs, breaks) }; }));
	const fsO = $derived.by(() => { for (let fs = fsS; ; fs -= 0.5) if (fs <= 13 || all.every((o) => place(o, fs).every((b) => b.l.rows <= (small ? 2 : 1)))) return fs; });
	const O = $derived(place(out, fsO)), rows = $derived(all.map((o) => place(o, fsO)).reduce((m, p) => p.map((b, k) => Math.max(m[k], b.ids.length ? b.l.rows : 1)), S.map(() => 1)));
	/** 단마다 원문 줄과 답 줄이 놓이는 높이 */
	const ys = $derived.by(() => { let y = small ? H + 8 : 0; return rows.map((r, k) => { const s = y, h = set(src, S[k], room, fsS).rows * (H + LINE) - LINE, o = s + h + SKY; y = o + r * (H + LINE) - LINE + GAP; return { s, h, o, end: y - GAP }; }); });
	const spot = $derived(src.map((_, i) => { const k = S.findIndex((s) => s.includes(i)), b = set(src, S[k], room, fsS).box[S[k].indexOf(i)]; return { x: left + b.x, w: b.w, mid: left + b.mid, y: ys[k].s + b.row * (H + LINE), k }; }));
	const said = $derived(out.map((_, i) => { const k = O.findIndex((b) => b.ids.includes(i)), b = O[k].l.box[O[k].ids.indexOf(i)]; return { x: left + b.x, w: b.w, mid: left + b.mid, y: ys[k].o + b.row * (H + LINE), k }; }));
	const at = $derived(spans(src, holes)), tall = $derived(ys.at(-1)!.end), first = $derived(said[0]?.k ?? N - 1);
	/* 지시문은 글 쪽에 붙여 놓는다 */
	const asked = $derived.by(() => { const fs = fsS * Math.min(1, ((small ? W - 60 : askW(fsS)) - 10) / (em(ask) * fsS)), w = em(ask) * fs + 10, x = small ? 58 : left - 8 - w; return { fs, w, x, mid: x + w / 2 }; });
	const now = $derived(picked >= 0 && picked < shown ? out[picked] : undefined);
	/** 고른 조각은 본 곳을 모두 잇고, 나머지는 한곳을 뚜렷이 보았을 때만 그곳을 잇는다 */
	const lines = $derived(out.slice(0, shown).flatMap((o, i) => {
		const to = said[i], all = [o.ask, ...o.look], best = all.indexOf(Math.max(...all));
		return all.flatMap((w, j) => {
			if (i === picked ? w < 0.03 : j !== best || w < 0.35) return [];
			const a = j ? spot[j - 1] : { ...asked, y: 0 }, below = a.y > to.y;
			return [{ key: `${i}-${j}`, j, on: i === picked, w, d: below ? thread({ x: to.mid, y: to.y + H }, { x: a.mid, y: a.y }) : thread({ x: a.mid, y: a.y + H }, { x: to.mid, y: to.y }) }];
		});
	}).sort((a, b) => Number(a.on) - Number(b.on)));
	/** 줄이 닿은 곳은 바탕도 물들인다. 줄이 다른 상자 뒤로 지나갈 때 어디서 끝나는지 보이게 */
	const tint = $derived.by(() => { const t = [0, ...src.map(() => 0)]; for (const l of lines) if (!now || l.on) t[l.j] = Math.max(t[l.j], l.w); return t; });
	const wash = (w: number) => (w < 0.03 ? undefined : `color-mix(in oklab, var(--model) ${Math.round((now ? 8 : 5) + (now ? 36 : 17) * Math.min(1, w))}%, var(--paper))`);
	function keys(e: KeyboardEvent) {
		const to = picked + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0);
		if (to === picked || to < 0 || to >= Math.min(shown, out.length)) return;
		e.preventDefault(); onpick(to);
		(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button')[to]?.focus();
	}
</script>

{#snippet dot(b: { x: number; w: number; y: number }, mark: string, fs: number)}<span class="after" style:left="{b.x + b.w - 0.3 * fs}px" style:top="{b.y}px" style:line-height="{H}px" style:font-size="{fs}px" aria-hidden="true">{mark}</span>{/snippet}

<div class={['threads', { raw: !box }]} bind:clientWidth={box} style:height="{tall}px">
	<svg width={W} height={tall} aria-hidden="true">{#each lines as l (l.key)}<path d={l.d} class={{ on: l.on, rest: !l.on && now }} style:stroke-width={l.on ? 1.2 + 7 * l.w : 0.8 + 1.4 * l.w} />{/each}</svg>
	<div role="group" aria-label="읽는 쪽에 넣은 지시문과 글">
		<b class="side" style:line-height="{H}px" style:top="0">읽는 쪽</b>
		<span class={['ask', { strange }]} style:left="{asked.x}px" style:width="{asked.w}px" style:height="{H}px" style:font-size="{asked.fs}px">{ask}</span>
		{#each src as p, i (i)}
			{const b = $derived(spot[i])}{const w = $derived(b.w - (p.after ? 0.3 * fsS : 0) + (p.glue ? 1 : 0))}{const hid = $derived(at[i] >= 0)}{const lead = $derived(hid && at[i - 1] !== at[i])}
			{#if blank || p.slot}
				<button type="button" class={['piece', { glue: p.glue, swap: !blank, hid }]} style:left="{b.x}px" style:top="{b.y}px" style:width="{w}px" style:height="{H}px" style:font-size="{fsS}px" style:background={hid ? undefined : wash(tint[i + 1])} aria-pressed={blank ? hid : undefined} aria-label={blank ? `${p.text} 가리기` : `${p.text}, 누르면 다른 말로`} onclick={() => onsrc(i)}>{hid ? (lead ? MARKS[at[i]] : '') : p.text}</button>
			{:else}<span class={['piece', { glue: p.glue }]} style:left="{b.x}px" style:top="{b.y}px" style:width="{w}px" style:height="{H}px" style:font-size="{fsS}px" style:background={wash(tint[i + 1])}>{p.text}</span>{/if}
			{#if p.after}{@render dot(b, p.after, fsS)}{/if}
		{/each}
	</div>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div role="group" aria-label="쓰는 쪽이 쓴 글. 좌우 화살표로 조각을 고른다" {lang} onkeydown={keys}>
		{#if !small}<b class="side" lang="ko" style:line-height="{H}px" style:top="{ys[first].o}px">쓰는 쪽</b>{/if}
		{#each out as p, i (i)}
			{const b = $derived(said[i])}
			{#if i < shown}<button type="button" class={['piece', 'wrote', { glue: p.glue, on: i === picked, mark: MARKS.includes(p.text) }]} tabindex={i === Math.max(0, picked) ? 0 : -1} aria-pressed={i === picked} style:left="{b.x}px" style:top="{b.y}px" style:width="{b.w - (p.after ? 0.3 * fsO : 0) + (p.glue ? 1 : 0)}px" style:height="{H}px" style:font-size="{fsO}px" onclick={() => onpick(i)}>{lang === 'en' && (i === 0 || out[i - 1].after === '.') ? p.text[0].toUpperCase() + p.text.slice(1) : p.text}</button>
			{#if p.after}{@render dot(b, p.after, fsO)}{/if}{/if}
		{/each}
	</div>
</div>

<style>
	.threads { position: relative; }
	/* 폭을 재기 전(미리 그려 둔 쪽)에는 넓은 화면으로 그리므로 휴대전화에서 옆으로 넘치지 않게 자른다 */
	.raw { overflow: hidden; }
	svg { position: absolute; left: 0; top: 0; overflow: visible; }
	path { fill: none; stroke: color-mix(in oklab, var(--model) 50%, var(--paper)); stroke-linecap: round; transition: stroke-width 0.2s; }
	path.rest { stroke: color-mix(in oklab, var(--model) 20%, var(--paper)); }
	path.on { stroke: var(--model); }
	.side { position: absolute; left: 0; font-size: 15px; font-weight: 650; }
	.piece, .ask { position: absolute; display: flex; align-items: center; justify-content: center; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font-weight: 550; line-height: 1; white-space: nowrap; }
	.piece.glue { margin-left: -1px; }
	button { cursor: pointer; touch-action: manipulation; }
	button:hover { border-color: var(--hand); z-index: 1; }
	.ask { border: 0; outline: 2.5px solid var(--hand); outline-offset: -1px; color: var(--hand-ink); font-weight: 700; }
	.ask.strange { outline-style: dashed; outline-width: 2px; }
	/* 파랗게 물들어도 읽히도록 글자는 검게 둔다 */
	.swap { border: 1.5px dashed var(--hand); z-index: 1; }
	.hid { border-color: var(--hand); background: var(--hand-wash); color: var(--hand-ink); font-weight: 700; }
	.wrote { color: var(--model-ink); }
	.mark { color: var(--ink2); }
	.wrote.on { outline: 2.5px solid var(--hand); outline-offset: -1px; font-weight: 700; z-index: 2; }
	.after { position: absolute; pointer-events: none; }
</style>
