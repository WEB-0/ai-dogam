<script lang="ts">
	/*
	  시간축을 따라 끌어 옮기는 주황 창. Wave 와 Spectrogram 의 children 안에 넣는다. 그림 어디를 눌러도 창이 따라온다.
	    <Wave …>{#snippet children(s)}<Lens {s} {at} len={0.032} label="창" onmove={(sec) => (at = sec)} />{/snippet}</Wave>
	  at      창의 한가운데(초)
	  len     창의 길이(초). 없으면 한 줄만 가리키는 좁은 표시
	  label   주면 손잡이가 달리고 키보드 화살표로도 움직인다(Shift 는 다섯 배). 같은 창을 두 그림에 그릴 때는 한쪽에만 준다
	  step    화살표 한 번에 움직이는 만큼(초)
	*/
	import { clamp, openSvg, type Scale } from '#kit';
	interface Props { s: Scale; at: number; onmove: (sec: number) => void; len?: number; label?: string; step?: number }
	let { s, at, onmove, len = 0, label, step = 0.01 }: Props = $props();
	/* 창 안을 잡으면 잡은 자리를 지키고, 밖을 누르면 창의 한가운데가 그리로 간다 */
	let off: number | null = null;
	const sec = (e: PointerEvent) => { const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); return s.ix(((e.clientX - b.left) / b.width) * s.w); };
	const go = (t: number) => onmove(clamp(t, s.xd[0], s.xd[1]));
	function down(e: PointerEvent) { const t = sec(e), d = at - t; off = Math.abs(d) < Math.max(len / 2, 9 / s.ux) ? d : 0; (e.currentTarget as Element).setPointerCapture(e.pointerId); go(t + off); }
	function move(e: PointerEvent) { if (off !== null) go(sec(e) + off); }
	const up = () => { off = null; };
	function key(e: KeyboardEvent) {
		const d: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
		if (!d[e.key]) return;
		e.preventDefault(); go(at + d[e.key] * step * (e.shiftKey ? 5 : 1));
	}
	const mid = $derived(s.x(at)), a = $derived(Math.max(s.l, Math.min(s.x(at - len / 2), mid - 3))), b = $derived(Math.min(s.r, Math.max(s.x(at + len / 2), mid + 3)));
</script>

<g role="presentation" class="area" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
	<rect class="catch" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
	{#if len}<rect class="wash" x={a} y={s.t} width={b - a} height={s.b - s.t} />{/if}
	<rect class="halo" x={a} y={s.t} width={b - a} height={s.b - s.t} />
	<rect class="edge" x={a} y={s.t} width={b - a} height={s.b - s.t} />
	{#if label}
		<g {@attach openSvg} data-grab class="knob" role="slider" tabindex="0" aria-label={label} aria-valuenow={Number(at.toFixed(3))} aria-valuemin={s.xd[0]} aria-valuemax={s.xd[1]} aria-valuetext="{at.toFixed(2)}초" transform="translate({mid} {s.b})" onkeydown={key}>
			<circle class="hit" r="22" /><circle class="ring" r="15" /><circle class="dot" r="9" /><path d="M-3 -3-6 0-3 3M3 -3 6 0 3 3" />
		</g>
	{/if}
</g>

<style>
	/* 옆으로 끌면 창이, 위아래로 쓸면 쪽이 움직인다 */
	.area { cursor: ew-resize; touch-action: pan-y; }
	.catch, .hit { fill: transparent; }
	.wash { fill: var(--hand); opacity: 0.12; }
	.halo { fill: none; stroke: var(--paper); stroke-width: 5; }
	.edge { fill: none; stroke: var(--hand); stroke-width: 2.5; }
	.knob { outline: none; }
	.ring { fill: var(--hand); opacity: 0; }
	.area:hover .ring, .knob:focus-visible .ring { opacity: 0.2; }
	.dot { fill: var(--hand); stroke: var(--paper); stroke-width: 2; }
	path { fill: none; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
</style>
