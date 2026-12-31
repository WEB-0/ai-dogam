<script lang="ts">
	/*
	  운동장 그림을 선명한 SVG 로 그린다. 안에 넣은 것(상자, 윤곽선, 뼈대 …)은 그림 위에 같은 좌표(0…96)로 얹힌다.
	    <SceneArt {scene} label="공을 차는 사람"><rect x={b[0]} … /></SceneArt>
	  다른 <svg> 안에 넣을 때는 x, y, width, height 를 준다.
	*/
	import type { Snippet } from 'svelte';
	import type { SVGAttributes } from 'svelte/elements';
	import type { Scene } from './scene';
	interface Props extends SVGAttributes<SVGSVGElement> { scene: Scene; label: string; children?: Snippet }
	let { scene, label, children, ...rest }: Props = $props();
</script>

<svg viewBox="0 0 96 96" role="img" aria-label={label} {...rest}>
	{#each scene.shapes as s, i (i)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}
	{@render children?.()}
</svg>
