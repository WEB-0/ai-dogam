<script lang="ts">
	/*
	  그림 위에 놓는 주황 상자를 손으로 움직이게 한다. 안쪽을 끌면 옮겨지고 오른쪽 아래 모서리를 끌면 크기가 바뀐다. 화살표 키로도 된다. <Photo> 안(children)에 넣는다.
	    <Photo … marks={[…, { box, kind: 'pick', text: '사람 98%' }]}><Grip {box} label="주황 상자" say="사람 98%" onmove={(b) => (box = b)} /></Photo>
	  상자의 선과 이름표는 Photo 가 marks 로 그린다. 여기서는 손잡이만 그린다. 좌표는 0…96 이고 상자는 그림 밖으로 나가지 않는다.
	  상자 위에서만 손가락 끌기를 받으므로 그림의 나머지에서는 쪽이 그대로 밀린다.
	*/
	import { openSvg } from '#kit';
	import type { Box } from '../scene/scene.ts';

	interface Props { box: Box; label: string; onmove: (box: Box) => void; /** 화면 낭독기에 함께 읽어 줄 말 (지금 모델의 답 따위) */ say?: string; /** 한 변의 가장 작은 길이 */ least?: number }
	let { box, label, onmove, say = '', least = 5 }: Props = $props();
	type Part = 'body' | 'corner';
	/* 끌기 시작한 때의 상자와 손가락 자리에서부터 잰다 */
	let held = $state<Part | ''>(''), from: { box: Box; x: number; y: number } | null = null;
	const keep = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
	const next = (part: Part, b: Box, dx: number, dy: number): Box => {
		if (part === 'corner') return [b[0], b[1], keep(b[2] + dx, b[0] + least, 96), keep(b[3] + dy, b[1] + least, 96)];
		const x = keep(dx, -b[0], 96 - b[2]), y = keep(dy, -b[1], 96 - b[3]);
		return [b[0] + x, b[1] + y, b[2] + x, b[3] + y];
	};
	const spot = (e: PointerEvent) => { const r = (e.currentTarget as SVGGElement).ownerSVGElement!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 96, y: ((e.clientY - r.top) / r.height) * 96 }; };
	function down(e: PointerEvent, part: Part) { if (e.button) return; e.preventDefault(); const g = e.currentTarget as SVGGElement; g.setPointerCapture(e.pointerId); g.focus({ preventScroll: true }); held = part; from = { box, ...spot(e) }; }
	function pull(e: PointerEvent, part: Part) { if (held !== part || !from) return; const p = spot(e); onmove(next(part, from.box, p.x - from.x, p.y - from.y)); }
	const drop = () => { held = ''; from = null; };
	function key(e: KeyboardEvent, part: Part) {
		const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
		if (!d) return;
		e.preventDefault(); const k = e.shiftKey ? 8 : 2; onmove(next(part, box, d[0] * k, d[1] * k));
	}
	const w = $derived(box[2] - box[0]), h = $derived(box[3] - box[1]), tail = $derived(say ? `. ${say}` : '');
</script>

<g {@attach openSvg} data-grab class={['part', { held: held === 'body' }]} role="slider" tabindex="0" aria-label="{label} 옮기기" aria-valuenow={Math.round(box[0] + w / 2)} aria-valuemin={0} aria-valuemax={96} aria-valuetext="왼쪽에서 {Math.round(box[0] + w / 2)}, 위에서 {Math.round(box[1] + h / 2)}{tail}"
	onpointerdown={(e) => down(e, 'body')} onpointermove={(e) => pull(e, 'body')} onpointerup={drop} onpointercancel={drop} onkeydown={(e) => key(e, 'body')}>
	<rect class="hit" x={box[0]} y={box[1]} width={w} height={h} /><circle class="knob" cx={box[0] + w / 2} cy={box[1] + h / 2} r="1.9" />
</g>
<g {@attach openSvg} data-grab class={['part corner', { held: held === 'corner' }]} role="slider" tabindex="0" aria-label="{label} 크기 바꾸기" aria-valuenow={Math.round(w)} aria-valuemin={least} aria-valuemax={96} aria-valuetext="너비 {Math.round(w)}, 높이 {Math.round(h)}{tail}"
	onpointerdown={(e) => down(e, 'corner')} onpointermove={(e) => pull(e, 'corner')} onpointerup={drop} onpointercancel={drop} onkeydown={(e) => key(e, 'corner')}>
	<circle class="hit" cx={box[2]} cy={box[3]} r="4.2" /><rect class="knob" x={box[2] - 1.6} y={box[3] - 1.6} width="3.2" height="3.2" />
</g>

<style>
	.part { cursor: grab; touch-action: none; outline: none; } .held { cursor: grabbing; } .corner { cursor: nwse-resize; }
	.hit { fill: transparent; }
	.knob { fill: var(--hand); stroke: var(--paper); stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
	.part:focus-visible .knob { stroke: var(--ink); stroke-width: 3px; }
</style>
