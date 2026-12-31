<script lang="ts">
	/* 첫 화면의 그림: 숫자를 쓰면 작은 합성곱 신경망이 획마다 다시 계산한다 */
	import { onMount } from 'svelte';
	import { Bars, Pixels, pct } from '#kit';
	import Pad from '../worlds/digits/Pad.svelte';
	import type { Cnn, CnnOut } from '../worlds/digits/model.ts';

	let net: Cnn | undefined;
	let fit = (v: Float32Array) => v;
	let img = $state.raw<Float32Array>(new Float32Array(784));
	let out = $state.raw<CnnOut | null>(null);
	let pad = $state<{ show(d: number, s?: number): void }>();
	const empty = $derived(!img.some((v) => v > 0));
	const best = $derived(out ? out.probs.indexOf(Math.max(...out.probs)) : -1);
	const items = $derived(Array.from({ length: 10 }, (_, d) => ({ label: String(d), value: empty || !out ? 0 : out.probs[d], off: !empty && d !== best })));
	const maps = $derived.by(() => {
		if (!out) return [];
		let top = 1e-6; for (const v of out.conv1) if (v > top) top = v;
		return Array.from({ length: 8 }, (_, c) => out!.conv1.slice(c * 784, (c + 1) * 784).map((v) => v / top));
	});
	function look(v: Float32Array) { img = v; if (net) out = net.forward(fit(v)); }
	onMount(async () => {
		const m = await import('../worlds/digits/model.ts');
		net = m.loadCnn(); fit = m.normalize;
		pad?.show(3, 1);
	});
</script>

<figure>
	<div class="pad"><p class="h">숫자를 하나 써 보세요</p><Pad bind:this={pad} value={img} size={264} onchange={look} /></div>
	<!-- 좁은 화면에서는 막대가 한참 아래에 있으니 답을 쓰는 칸 옆에 한 번 더 보인다 -->
	<p class="say" aria-hidden="true"><span>읽은 답</span><b>{empty || !out ? '?' : best}</b>{#if !empty && out}<span>{pct(out.probs[best])}</span>{/if}</p>
	<div class="maps">
		<p class="h">신경망이 찾은 획</p>
		<div class="grid">{#each { length: 8 }, i (i)}<Pixels data={maps[i] ?? new Float32Array(784)} w={28} h={28} label="필터 {i + 1}이 찾은 획" mode="model" frame />{/each}</div>
	</div>
	<div class="bars">
		<p class="h">{empty || !out ? '어떤 숫자일까요' : `${pct(out.probs[best])}의 확률로 ${best}`}</p>
		<Bars label="숫자마다의 확률" max={1} f={(v) => pct(v)} labelWidth="18px" {items} />
	</div>
	<figcaption>손글씨 6만 장으로 학습한 작은 신경망이 획을 그을 때마다 이 브라우저에서 다시 계산합니다.</figcaption>
</figure>

<style>
	figure { margin: 0; display: grid; gap: 22px 34px; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule2); padding: 16px 0 14px; min-width: 0; }
	.h { margin: 0 0 10px; font-weight: 600; font-size: 16px; line-height: 1.5; }
	.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
	figcaption { font-size: 14px; line-height: 1.6; color: var(--ink3); border-top: 1px solid var(--rule); padding-top: 10px; }
	.pad { width: min(264px, 100%); }
	.maps, .bars { min-width: 0; }
	.say { margin: 36px 0 0; display: grid; justify-items: center; align-self: start; font-size: 15px; line-height: 1.5; color: var(--ink2); }
	.say b { font-family: var(--serif); font-size: 68px; line-height: 1.15; color: var(--model); }
	@media (max-width: 699px) {
		figure { grid-template-columns: 264px minmax(0, 1fr); column-gap: 12px; }
		.maps, .bars, figcaption { grid-column: 1 / -1; }
	}
	@media (max-width: 379px) { figure { grid-template-columns: minmax(0, 1fr); } .say { display: none; } }
	@media (min-width: 700px) {
		.say { display: none; }
		figure { grid-template-columns: 264px 148px minmax(0, 1fr); }
		.grid { grid-template-columns: 1fr 1fr; }
		figcaption { grid-column: 1 / -1; }
	}
</style>
