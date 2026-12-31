<script lang="ts">
	/*
	  물체마다 한가운데에 주황 점을 놓아, 끌거나 화살표 키로 물체를 옮기게 한다. <Photo> 안(children)에 넣는다.
	    <Photo …><Movers scene={shot.scene} onmove={(spec, i) => shot.later(spec)} /></Photo>
	  spec 은 옮긴 뒤의 설명서, i 는 옮긴 물체의 번호(scene.objects)다. onpick(i) 는 옮기지 않아도 점을 누르거나 초점을 주면 부른다. 점 위에서만 손가락 끌기를 받으므로 그림의 나머지에서는 쪽이 그대로 밀린다.
	*/
	import { openSvg } from '#kit';
	import { centerOf } from '../scene/geom.ts';
	import { CLASS_KO, type Scene, type SceneSpec } from '../scene/scene.ts';
	import { carry } from './pictures.ts';

	interface Props { scene: Scene; onmove: (spec: SceneSpec, i: number) => void; onpick?: (i: number) => void }
	let { scene, onmove, onpick }: Props = $props();
	/* 끌기 시작한 때의 그림과 손가락 자리에서부터 잰다 */
	let held = $state(-1), from: { scene: Scene; x: number; y: number } | null = null;
	const dots = $derived(scene.objects.map((o) => ({ i: o.i, ko: CLASS_KO[o.cls], at: centerOf(o.box) })));
	const spot = (e: PointerEvent) => { const r = (e.currentTarget as SVGGElement).ownerSVGElement!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 96, y: ((e.clientY - r.top) / r.height) * 96 }; };
	function down(e: PointerEvent, i: number) { if (e.button) return; e.preventDefault(); const g = e.currentTarget as SVGGElement; g.setPointerCapture(e.pointerId); g.focus({ preventScroll: true }); onpick?.(i); held = i; from = { scene, ...spot(e) }; }
	function pull(e: PointerEvent, i: number) { if (held !== i || !from) return; const p = spot(e); onmove(carry(from.scene, i, p.x - from.x, p.y - from.y), i); }
	const drop = () => { held = -1; from = null; };
	function key(e: KeyboardEvent, i: number) {
		const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
		if (!d) return;
		e.preventDefault(); const k = e.shiftKey ? 8 : 2; onmove(carry(scene, i, d[0] * k, d[1] * k), i);
	}
</script>

{#each dots as d (d.i)}
	<g {@attach openSvg} data-grab class={['dot', { held: held === d.i }]} transform="translate({d.at[0]} {d.at[1]})" role="slider" tabindex="0" aria-label="{d.ko} 옮기기" aria-valuenow={Math.round(d.at[0])} aria-valuemin={0} aria-valuemax={96} aria-valuetext="왼쪽에서 {Math.round(d.at[0])}, 위에서 {Math.round(d.at[1])}"
		onpointerdown={(e) => down(e, d.i)} onpointermove={(e) => pull(e, d.i)} onpointerup={drop} onpointercancel={drop} onfocus={() => onpick?.(d.i)} onkeydown={(e) => key(e, d.i)}>
		<circle class="hit" r="5.6" /><circle class="knob" r="1.9" />
	</g>
{/each}

<style>
	.dot { cursor: grab; touch-action: none; outline: none; } .held { cursor: grabbing; }
	.hit { fill: transparent; }
	.knob { fill: var(--hand); stroke: var(--paper); stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
	.dot:hover .knob, .held .knob { r: 2.4px; }
	.dot:focus-visible .knob { stroke: var(--ink); stroke-width: 3px; }
</style>
