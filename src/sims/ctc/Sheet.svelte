<script lang="ts">
	/*
	  글자 확률표와 그 위의 길, 그리고 길이 글이 되는 두 걸음.
	  칸을 누르거나 쓸면 onpick([[칸, 글자 번호], …]) 을 부른다. 화살표 위아래로 글자를, 양옆으로 칸을 옮긴다.
	  P 가 없으면(소리 없이 글자만 놓을 때) 표를 칠하지 않는다. rows 의 k 가 null 인 줄은 따로 줄을 두지 않은 나머지 글자다.
	*/
	import { clamp, openSvg } from '#kit';
	import type { Frames } from '../../worlds/sound/dsp';
	import { LETTERS } from '../../worlds/sound/model';
	import { merge } from './algo';
	interface Row { k: number | null; name: string }
	interface Props { rows: readonly Row[]; path: readonly number[]; P?: Frames; left: number; big: boolean; head?: number | null; onpick: (cells: [number, number][]) => void }
	let { rows, path, P, left, big, head = null, onpick }: Props = $props();

	let width = $state(0), svg = $state<SVGSVGElement>();
	const W = $derived(width || 610), n = $derived(path.length), U = $derived(Math.min(44, (W - left - 1) / n)), RH = $derived(big ? 27 : 26);
	const x = (t: number) => left + t * U;
	/* 세로로 놓이는 자리. 휴대전화에서는 이름을 왼쪽에 둘 자리가 없어 줄 위에 적는다 */
	const Y = $derived.by(() => {
		const h = big ? 27 : 25, table = big ? 2 : 22, a = table + rows.length * RH + (big ? 14 : 28), b = a + h + (big ? 12 : 28), word = b + h + (big ? 53 : 52);
		return { h, table, a, b, word, end: word + 10 };
	});

	const listed = $derived(rows.flatMap((r) => (r.k === null ? [] : [r.k])));
	const rowOf = (k: number) => { const i = rows.findIndex((r) => r.k === k); return i < 0 ? rows.length - 1 : i; };
	const at = (t: number, r: Row) => (!P ? 0 : r.k === null ? Math.max(0, 1 - listed.reduce((s, k) => s + P[t][k], 0)) : P[t][r.k]);
	/** 이 줄에서 고르면 놓일 글자. 나머지 줄에서는 그 칸에서 가장 그럴듯한 글자 */
	const letter = (t: number, i: number) => rows[i].k ?? [...P![t].keys()].filter((k) => !listed.includes(k)).reduce((a, b) => (P![t][b] > P![t][a] ? b : a));

	/* 같은 줄에 이어 놓인 칸은 한 상자로 두른다 */
	const boxes = $derived.by(() => {
		const out: { r: number; from: number; to: number }[] = [];
		path.forEach((k, t) => { const r = rowOf(k), last = out[out.length - 1]; if (last?.r === r) last.to = t + 1; else out.push({ r, from: t, to: t + 1 }); });
		return out;
	});
	const runs = $derived(merge(path)), kept = $derived(runs.filter((r) => r.k));
	const gap = $derived(Math.min(big ? 22 : 20, (W - left - 20) / Math.max(1, kept.length)));
	const lx = (i: number) => left + (n * U) / 2 + (i - (kept.length - 1) / 2) * gap;

	/* 누르고 쓸기. 빨리 쓸어 건너뛴 칸도 채운다. 손가락은 쪽을 밀어 올리려는 것일 수도 있어, 옆으로 쓸거나 뗄 때까지 기다렸다가 바꾼다 */
	interface Spot { t: number; r: number }
	let last: Spot | null = null, wait = false, x0 = 0, y0 = 0;
	/** 마우스가 가리키는 칸 */
	let over = $state.raw<Spot | null>(null);
	const put = (q: Spot) => { cur = q.t; onpick([[q.t, letter(q.t, q.r)]]); };
	const spot = (e: PointerEvent) => { const b = svg!.getBoundingClientRect(), k = W / b.width; return { t: clamp(Math.floor(((e.clientX - b.left) * k - left) / U), 0, n - 1), r: clamp(Math.floor(((e.clientY - b.top) * k - Y.table) / RH), 0, rows.length - 1) }; };
	function down(e: PointerEvent) {
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		last = spot(e); over = null; x0 = e.clientX; y0 = e.clientY; wait = e.pointerType === 'touch' && !(e.target as Element).closest('.mark');
		if (!wait) put(last);
	}
	function move(e: PointerEvent) {
		const q = spot(e);
		if (!last) { if (e.pointerType === 'mouse' && (over?.t !== q.t || over.r !== q.r)) over = q; return; }
		if (q.t === last.t && q.r === last.r) return;
		if (wait) { if (Math.abs(e.clientX - x0) <= Math.abs(e.clientY - y0)) return; wait = false; put(last); }
		const d = q.t < last.t ? -1 : 1, cells: [number, number][] = [[q.t, letter(q.t, q.r)]];
		for (let t = last.t + d; t !== q.t && last.t !== q.t; t += d) cells.push([t, letter(t, q.r)]);
		last = q; cur = q.t; onpick(cells);
	}
	function up(e: PointerEvent) { if (wait && last && e.type === 'pointerup') put(last); last = null; wait = false; }

	let cur = $state(0);
	const marks: SVGGElement[] = $state([]);
	function key(e: KeyboardEvent, t: number) {
		const go = { ArrowLeft: -1, ArrowRight: 1 }[e.key], v = { ArrowUp: -1, ArrowDown: 1 }[e.key];
		if (!go && !v) return;
		e.preventDefault();
		if (go) { cur = clamp(t + go, 0, n - 1); marks[cur]?.focus(); }
		else { const r = clamp(rowOf(path[t]) + v!, 0, rows.length - 1); if (r !== rowOf(path[t])) onpick([[t, letter(t, r)]]); }
	}
	const name = (k: number) => (k ? LETTERS[k] : '· 빈칸');
</script>

<div bind:clientWidth={width}>
	<svg bind:this={svg} viewBox="0 0 {W} {Y.end}" width={W} height={Y.end} role="img" aria-label="시간 칸마다 글자의 확률을 칠한 표와 지금 고른 길. 이어진 같은 글자를 합치고 빈칸을 지운 글은 {kept.map((r) => LETTERS[r.k]).join('') || '없음'}">
		{#if big}
			<text class="big" x="0" y={Y.table + 19}>{P ? '글자 확률' : '글자 놓기'}</text>
			<text class="sub" x="0" y={Y.table + 40}>{P ? '한 칸이 0.02초' : '소리는 없음'}</text>
			<text class="sub" x="0" y={Y.table + 60}>눌러서 바꾸기</text>
			<text class="big" x="0" y={Y.a + Y.h / 2 + 5}>고른 글자</text>
			<text class="big" x="0" y={Y.b + 12}>① 합치기</text><text class="sub" x="0" y={Y.b + 31}>이어진 같은 글자</text>
			<text class="big" x="0" y={Y.word - 16}>② 지우기</text><text class="sub" x="0" y={Y.word + 3}>빈칸(·)</text>
		{:else}
			<text class="big" x="0" y={14}>{P ? '칸마다 글자 확률' : '글자 놓기'} <tspan class="sub">{P ? '0.02초 한 칸, ' : ''}눌러서 바꾸기</tspan></text>
			<text class="big" x="0" y={Y.a - 8}>고른 글자</text>
			<text class="big" x="0" y={Y.b - 8}>① 이어진 같은 글자를 하나로 합치기</text>
			<text class="big" x="0" y={Y.word - 2}>② 빈칸 지우기</text>
		{/if}
		{#each rows as r, i (r.name)}<text class={{ row: true, few: r.k === null }} x={left - 8} y={Y.table + i * RH + RH / 2 + 5} text-anchor="end">{r.name}</text>{/each}

		<g role="presentation" class="table" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onpointerleave={() => (over = null)}>
			<rect class="paper" x={left} y={Y.table} width={n * U} height={rows.length * RH} />
			{#each path as _, t (t)}
				{#each rows as r, i (r.name)}<rect class="cell" x={x(t)} y={Y.table + i * RH} width={U} height={RH} fill-opacity={at(t, r).toFixed(3)} />{/each}
			{/each}
			{#each boxes as b, i (b.from)}
				{#if i}{const a = $derived(boxes[i - 1])}<line class="way" x1={x(b.from)} x2={x(b.from)} y1={Y.table + Math.min(a.r, b.r) * RH + RH} y2={Y.table + Math.max(a.r, b.r) * RH} />{/if}
				<rect class="way" x={x(b.from)} y={Y.table + b.r * RH} width={(b.to - b.from) * U} height={RH} />
			{/each}
			{#if over && over.t < n && over.r < rows.length}<rect class="over" x={x(over.t)} y={Y.table + over.r * RH} width={U} height={RH} />{/if}
			{#each path as k, t (t)}
				{const r = $derived(rowOf(k))}
				<g {@attach openSvg} bind:this={marks[t]} data-grab class="mark" role="slider" tabindex={t === Math.min(cur, n - 1) ? 0 : -1} aria-label="{t + 1}번째 칸 {name(k)}" aria-orientation="vertical" aria-valuemin={1} aria-valuemax={rows.length} aria-valuenow={rows.length - r} aria-valuetext="{name(k)}{P ? ` ${Math.round(100 * P[t][k])}%` : ''}" onfocus={() => (cur = t)} onkeydown={(e) => key(e, t)}>
					<rect class="hit" x={x(t)} y={Y.table + r * RH} width={U} height={RH} />
					<text class={{ dark: (P?.[t][k] ?? 0) > 0.78, blank: !k }} x={x(t) + U / 2} y={Y.table + r * RH + RH / 2 + 5} text-anchor="middle">{LETTERS[k]}</text>
				</g>
			{/each}
		</g>

		{#each path as k, t (t)}
			<rect class={{ tile: true, on: k > 0 }} x={x(t) + 1} y={Y.a} width={U - 2} height={Y.h} />
			<text class={{ ch: true, blank: !k }} x={x(t) + U / 2} y={Y.a + Y.h / 2 + 5} text-anchor="middle">{LETTERS[k]}</text>
		{/each}
		{#each runs as r (r.from)}
			{const w = $derived((r.to - r.from) * U - 2)}
			{#if r.k && big}<rect class="glue" x={x(r.from) + 1} y={Y.a + Y.h} width={w} height={Y.b - Y.a - Y.h} />{/if}
			<rect class={{ tile: true, on: r.k > 0 }} x={x(r.from) + 1} y={Y.b} width={w} height={Y.h} />
			<text class={{ ch: true, blank: !r.k }} x={x(r.from) + w / 2 + 1} y={Y.b + Y.h / 2 + 5} text-anchor="middle">{LETTERS[r.k]}</text>
		{/each}
		{#each kept as r, i (r.from)}
			{const a = $derived((x(r.from) + x(r.to)) / 2)}
			{const y0 = $derived(Y.b + Y.h + 1)}
			{const y1 = $derived(Y.word - (big ? 27 : 25))}
			<path class="fall" d="M{a.toFixed(1)} {y0}C{a.toFixed(1)} {(y0 + y1) / 2} {lx(i).toFixed(1)} {(y0 + y1) / 2} {lx(i).toFixed(1)} {y1}" />
			<text class="word" x={lx(i)} y={Y.word} text-anchor="middle">{LETTERS[r.k]}</text>
		{:else}
			<text class="none" x={left + (n * U) / 2} y={Y.word - 4} text-anchor="middle">남은 글자 없음</text>
		{/each}
		{#if head !== null}<line class="head" x1={x(head / 0.02 + 0.5)} x2={x(head / 0.02 + 0.5)} y1={Y.table} y2={Y.table + rows.length * RH} />{/if}
	</svg>
</div>

<style>
	div { min-width: 0; user-select: none; -webkit-user-select: none; }
	svg { display: block; max-width: 100%; overflow: visible; }
	text { fill: var(--ink); font-size: 15px; pointer-events: none; }
	.big { font-weight: 600; }
	.sub { font-size: 13px; font-weight: 400; fill: var(--ink2); }
	.row { font-weight: 600; }
	.few { font-size: 13px; font-weight: 500; fill: var(--ink2); }
	/* 옆으로 쓸면 길이 바뀌고, 위아래로 쓸면 쪽이 움직인다. 주황 상자를 잡으면 위아래로도 끌린다 */
	.table { cursor: pointer; touch-action: pan-y; }
	.paper { fill: var(--paper); stroke: var(--rule2); stroke-width: 1; }
	.cell { fill: var(--model); stroke: var(--rule); stroke-width: 1; }
	.over { fill: none; stroke: var(--hand); stroke-width: 1.5; stroke-dasharray: 4 3; pointer-events: none; }
	.way { fill: none; stroke: var(--hand); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
	.mark { outline: none; touch-action: none; }
	.hit { fill: transparent; touch-action: none; }
	.mark:focus-visible .hit { stroke: var(--ink); stroke-width: 2.5; }
	.mark text { font-weight: 650; }
	.mark .dark { fill: var(--paper); }
	.tile { fill: none; stroke: var(--rule2); stroke-width: 1; }
	.tile.on { fill: var(--hand-wash); stroke: var(--hand); stroke-width: 1.5; }
	.glue { fill: var(--hand-wash); }
	.ch { font-weight: 650; }
	.ch.blank { fill: var(--ink3); }
	.fall { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.word { font-size: 31px; font-weight: 700; }
	.none { font-size: 14px; fill: var(--ink2); }
	.head { stroke: var(--ink); stroke-width: 2; pointer-events: none; }
	@media (max-width: 699px) { text { font-size: 14px; } .sub, .few { font-size: 12px; } .word { font-size: 28px; } }
</style>
