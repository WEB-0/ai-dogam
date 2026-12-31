<script lang="ts">
	/*
	  들어 보기 단추. 누르면 소리가 나고, 다시 누르면 멈춘다. 소리가 바뀌거나 쪽을 떠나도 멈춘다.
	    let head = $state<number | null>(null);
	    <Listen {x} bind:head />
	  x      들려줄 소리(1초에 rate 개). 1을 넘으면 넘지 않게 줄이고, 잘라 낸 자리에서 딱 소리가 나지 않게 양 끝을 0.01초씩 줄인다
	  head   지금 들리는 자리(초). 조용할 때는 null. 그림에 세로줄을 그을 때 쓴다
	  text   단추의 글자
	*/
	import { onDestroy } from 'svelte';
	import { play, RATE } from './audio';
	interface Props { x: Float32Array; rate?: number; head?: number | null; text?: string; disabled?: boolean }
	let { x, rate = RATE, head = $bindable(null), text = '들어 보기', disabled = false }: Props = $props();
	let stop: (() => void) | undefined;
	function hush() { stop?.(); stop = undefined; head = null; }
	function toggle() {
		if (head !== null) return hush();
		let top = 1;
		for (const v of x) top = Math.max(top, Math.abs(v));
		const n = x.length, edge = rate / 100;
		head = 0;
		stop = play(x.map((v, i) => (v / top) * Math.min(1, i / edge, (n - 1 - i) / edge)), rate, { ontime: (t) => (head = t), onend: () => { head = null; stop = undefined; } });
	}
	$effect(() => { void x; return () => { if (stop) hush(); }; });
	onDestroy(hush);
</script>

<button type="button" onclick={toggle} {disabled}>
	<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">{#if head === null}<path d="M3.5 1.8v12.4L14 8z" />{:else}<path d="M3 3h10v10H3z" />{/if}</svg>{head === null ? text : '멈추기'}
</button>

<style>
	button { display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; font-weight: 550; line-height: 1.3; cursor: pointer; white-space: nowrap; }
	button:hover:not(:disabled) { border-color: var(--ink); }
	button:disabled { color: var(--ink3); cursor: default; }
	svg { fill: currentColor; }
</style>
