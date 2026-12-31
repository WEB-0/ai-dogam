<script lang="ts">
	/*
	  가운데 숫자 여러 개를 막대로 보이고, 끌어서 바꾸게 한다.

	    <Dials values={z} marks={code} w={190} h={120} onmove={(i, v) => …} bind:picked />

	  보통은 막대가 가로로 눕고(좌우로 끌기), upright 이면 세로로 선다(위아래로 끌기). 눈금은 0…1 이고, 벗어난 값은 끝에 걸쳐 그린다.
	  키보드: 막대와 나란한 화살표는 값을 바꾸고, 막대를 가로지르는 화살표는 옆 숫자로 옮겨 간다.
	*/
	import { clamp, fmt, openSvg } from '#kit';
	interface Props {
		values: ArrayLike<number>;
		/** 바꾸기 전의 값. 달라진 숫자에는 그 자리에 가는 줄을 긋는다 */
		marks?: ArrayLike<number>;
		w: number; h: number;
		upright?: boolean;
		picked?: number;
		label?: string;
		onmove: (i: number, v: number) => void;
	}
	let { values, marks, w, h, upright = false, picked = $bindable(0), label = '가운데 숫자', onmove }: Props = $props();

	const list = $derived(Array.from(values));
	const k = $derived(list.length);
	/** 숫자 하나가 차지하는 폭(px) */
	const each = $derived((upright ? w : h) / k);
	const wrote = $derived(each >= (upright ? 31 : 17));
	/** 눈금 0 과 1 이 놓일 자리 */
	const zero = $derived(upright ? h - (wrote ? 24 : 7) : 7), one = $derived(upright ? 9 : w - (wrote ? 46 : 9));
	const at = $derived((v: number) => zero + (one - zero) * clamp(v, -0.03, 1.03));
	const thick = $derived(clamp(each * 0.62, 2.5, 20)), grip = $derived(each < 14 ? 4 : 7), lip = $derived(each < 14 ? 0.5 : 2.5);
	/** 막대를 따라 a…b, 가로질러 c…d 인 네모 */
	const box = $derived((a: number, b: number, c: number, d: number) => (upright ? { x: c, y: Math.min(a, b), width: d - c, height: Math.abs(b - a) } : { x: Math.min(a, b), y: c, width: Math.abs(b - a), height: d - c }));
	const line = $derived((a: number, b: number, c: number, d: number) => (upright ? { x1: c, y1: a, x2: d, y2: b } : { x1: a, y1: c, x2: b, y2: d }));

	let svg = $state<SVGSVGElement>();
	let held = $state(-1);
	const focus = (i: number) => (svg?.querySelectorAll('g[role=slider]')[i] as SVGGElement | undefined)?.focus({ preventScroll: true });
	function read(e: PointerEvent) {
		const b = svg!.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * w, y = ((e.clientY - b.top) / b.height) * h;
		return { i: clamp(Math.floor((upright ? x : y) / each), 0, k - 1), v: clamp(((upright ? y : x) - zero) / (one - zero), 0, 1) };
	}
	function down(e: PointerEvent) { const q = read(e); held = picked = q.i; svg!.setPointerCapture(e.pointerId); e.preventDefault(); focus(q.i); onmove(q.i, q.v); }
	function drag(e: PointerEvent) { if (held >= 0) onmove(held, read(e).v); }
	const up = () => (held = -1);
	function key(e: KeyboardEvent, i: number) {
		const along = { [upright ? 'ArrowUp' : 'ArrowRight']: 1, [upright ? 'ArrowDown' : 'ArrowLeft']: -1 }[e.key];
		const across = { [upright ? 'ArrowRight' : 'ArrowDown']: 1, [upright ? 'ArrowLeft' : 'ArrowUp']: -1 }[e.key];
		if (along) onmove(i, clamp(list[i] + along * (e.shiftKey ? 0.1 : 0.02), 0, 1));
		else if (e.key === 'Home' || e.key === 'End') onmove(i, e.key === 'End' ? 1 : 0);
		else if (across) { picked = clamp(i + across, 0, k - 1); focus(picked); }
		else return;
		e.preventDefault();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<svg bind:this={svg} width={w} height={h} viewBox="0 0 {w} {h}" role="img" aria-label="{label} {k}개" class={{ upright, held: held >= 0 }} onpointerdown={down} onpointermove={drag} onpointerup={up} onpointercancel={up}>
	{#each list as v, i (i)}
		{const c = $derived((i + 0.5) * each)}
		{const p = $derived(at(v))}
		<g {@attach openSvg} data-grab role="slider" tabindex={picked === i ? 0 : -1} aria-label="{label} {i + 1}" aria-orientation={upright ? 'vertical' : 'horizontal'} aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(clamp(v, 0, 1).toFixed(2))} aria-valuetext={fmt(v)} onfocus={() => (picked = i)} onkeydown={(e) => key(e, i)}>
			<rect class="bar" {...box(zero, p, c - thick / 2, c + thick / 2)} />
			<line class="rail" {...line(zero, one, c, c)} />
			{#if marks && Math.abs(marks[i] - v) > 0.005}<line class="mark" {...line(at(marks[i]), at(marks[i]), c - each * 0.47, c + each * 0.47)} />{/if}
			<rect class="cap" {...box(p - grip / 2, p + grip / 2, c - thick / 2 - lip, c + thick / 2 + lip)} rx="1.5" />
			{#if wrote}<text x={upright ? c : w - 5} y={upright ? h - 6 : c + 5} text-anchor={upright ? 'middle' : 'end'}>{fmt(v)}</text>{/if}
		</g>
	{/each}
</svg>

<style>
	svg { display: block; cursor: ew-resize; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
	.upright { cursor: ns-resize; touch-action: none; }
	g { outline: none; }
	.bar { fill: var(--model); }
	.rail { stroke: var(--rule2); stroke-width: 1; }
	.mark { stroke: var(--ink); stroke-width: 1.5; }
	.cap { fill: var(--hand); stroke: var(--paper); stroke-width: 1; }
	g:hover .cap, .held g:focus .cap { fill: var(--hand-ink); }
	g:focus-visible .cap { stroke: var(--ink); stroke-width: 2; }
	text { font-size: 13px; font-variant-numeric: tabular-nums; fill: var(--ink2); }
</style>
