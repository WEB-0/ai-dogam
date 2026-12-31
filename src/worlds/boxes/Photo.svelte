<script lang="ts">
	/*
	  운동장 그림 위에 상자와 이름표를 얹는다. 111, 112, 114 가 상자의 색과 이름표 모양을 똑같이 쓴다.
	    <Photo {scene} label="YOLO 가 남긴 상자" marks={marksOf(judge(found, truthOf(scene)))} />
	  marks 는 뒤에 적은 것이 위에 그려진다. 종류는 marks.ts 에 적어 두었다.
	  fade   그림을 옅게 (0 안 보임 … 1 그대로)       grid   12 를 주면 12×12 칸을 긋는다
	  under  상자 아래에, children 은 상자 위에 넣을 SVG. 좌표는 그림과 같은 0…96 이다. 굵기를 px 로 지키려면 vector-effect: non-scaling-stroke
	*/
	import type { Snippet } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { Scene } from '../scene/scene.ts';
	import SceneArt from '../scene/SceneArt.svelte';
	import { seats, type Mark } from './marks.ts';

	interface Props { scene: Scene; label: string; marks?: readonly Mark[]; fade?: number; grid?: number; /** 이름표의 많아야 할 개수 */ tags?: number; under?: Snippet; children?: Snippet; /** 그림 칸에 붙일 것 (누르기 받기 따위) */ attach?: Attachment<HTMLElement> }
	let { scene, label, marks = [], fade = 1, grid = 0, tags = 12, under, children, attach }: Props = $props();
	let width = $state(0);
	const W = $derived(width || 400), size = $derived(W < 380 ? 13 : 14);
	const RANK = { pick: 0, right: 1, plain: 1, missed: 2, wrong: 3, gone: 4, wait: 5 };
	const named = $derived(marks.filter((m) => m.text).sort((a, b) => Number(b.strong ?? 0) - Number(a.strong ?? 0) || RANK[a.kind] - RANK[b.kind]));
	const px = (m: Mark) => [m.box[0] * W / 96, m.box[1] * W / 96, m.box[2] * W / 96, m.box[3] * W / 96] as const;
	const placed = $derived(seats(named.map((m) => ({ box: px(m), text: m.text! })), W, W, { size, max: tags, avoid: marks.filter((m) => !m.text && m.kind === 'wait').map(px) }));
	const lines = $derived(grid ? Array.from({ length: grid - 1 }, (_, i) => ((i + 1) * 96) / grid).map((v) => `M${v} 0V96M0 ${v}H96`).join('') : '');
	const many = $derived(marks.length > 30);
</script>

<div class={['photo', { many }]} bind:clientWidth={width} {@attach attach}>
	<div class="art" style:opacity={fade}><SceneArt {scene} label="" aria-hidden="true" /></div>
	<svg class="over" viewBox="0 0 96 96" role="img" aria-label={label}>
		{@render under?.()}
		{#if grid}<path class="grid" d={lines} />{/if}
		{#each marks as m, i (i)}{#if !m.bare}
			{#if m.kind !== 'wait' && m.kind !== 'gone' && !(many && m.kind === 'wrong')}<rect class={['halo', { strong: m.strong }]} x={m.box[0]} y={m.box[1]} width={Math.max(0, m.box[2] - m.box[0])} height={Math.max(0, m.box[3] - m.box[1])} />{/if}
			<rect class={[m.kind, { strong: m.strong, toned: m.tone }]} style:--t={m.tone && `var(--${m.tone})`} x={m.box[0]} y={m.box[1]} width={Math.max(0, m.box[2] - m.box[0])} height={Math.max(0, m.box[3] - m.box[1])} />
		{/if}{/each}
		{@render children?.()}
	</svg>
	{#each named as m, i (i)}{#if placed[i]}<span class={['tag', m.kind, { toned: m.tone }]} style:--t={m.tone && `var(--${m.tone})`} style:left="{placed[i].x}px" style:top="{placed[i].y}px" style:width="{placed[i].w}px" style:height="{placed[i].h}px" style:line-height="{placed[i].h}px" style:font-size="{size}px">{m.text}</span>{/if}{/each}
</div>

<style>
	.photo { position: relative; aspect-ratio: 1; overflow: hidden; background: var(--paper); outline: 1px solid var(--rule2); }
	.art, .over { position: absolute; inset: 0; width: 100%; height: 100%; }
	.art { pointer-events: none; }
	.grid { fill: none; stroke: var(--ink3); stroke-width: 1px; opacity: 0.5; vector-effect: non-scaling-stroke; }
	rect { fill: none; pointer-events: none; vector-effect: non-scaling-stroke; stroke-width: 2.5px; stroke-linejoin: round; }
	.halo { stroke: var(--paper); stroke-width: 5px; opacity: 0.85; } .halo.strong { stroke-width: 7.5px; opacity: 1; }
	.right, .plain { stroke: var(--model); }
	.wrong { stroke: var(--err); }
	.missed { stroke: var(--good); stroke-dasharray: 6 4; }
	.pick { stroke: var(--hand); stroke-width: 3px; }
	.wait { stroke: var(--model); stroke-width: 1.25px; opacity: 0.85; }
	.gone { stroke: var(--ink); stroke-width: 1.5px; stroke-dasharray: 3 3; }
	rect.toned { stroke: var(--t); }
	.strong { stroke-width: 4px; }
	.many .wrong { stroke-width: 1.25px; }
	.tag { position: absolute; font-weight: 650; text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; pointer-events: none; color: var(--paper); }
	.tag.right, .tag.plain, .tag.wait { background: var(--model); }
	/* 옅은 색 위의 흰 글자는 읽기 어려워 먹색을 섞는다 (밝은 화면에서는 어둡게, 어두운 화면에서는 밝게) */
	.tag.toned { background: color-mix(in oklab, var(--t) 66%, var(--ink)); }
	.tag.wrong { background: var(--err); }
	.tag.pick { background: var(--hand-ink); }
	.tag.gone { background: var(--ink2); }
	.tag.missed { background: var(--paper); color: var(--good-ink); box-shadow: inset 0 0 0 1.5px var(--good); }
</style>
