<script lang="ts">
	/* 64칸을 모두 쓴 손글씨 400장. 방향 둘에 내린 그림자가 지도가 된다. */
	import { Pixels } from '#kit';
	import DigitMap from '../../worlds/dimension/DigitMap.svelte';
	import { sheet, SIDE } from '../../worlds/dimension/digits.ts';
	import { project, rebuild, type Pca } from '../../worlds/dimension/pca.ts';
	import { MANY, MEAN } from './data.ts';

	interface Props { axes: readonly Float64Array[]; p: Pca; picked: number; onpick: (i: number) => void; keep: string; settled: boolean }
	let { axes, p, picked, onpick, keep, settled }: Props = $props();
	const at = $derived(project(MANY.X, MANY.n, MEAN, axes[0], axes[1]));
	const x = $derived(sheet(MANY, picked));
	const COUNTS = [2, 10, 25];
	/* 2개짜리는 지금 보고 있는 두 방향으로, 나머지는 퍼진 정도가 큰 차례로 되살린다 */
	const back = $derived(COUNTS.map((k) => rebuild(x, MEAN, k === 2 ? axes : p.axes.slice(0, k))));
	const minus = $derived(axes.some((a) => a.some((v) => v < -1e-6)));
	const top = $derived(Math.max(...axes.flatMap((a) => Array.from(a, Math.abs))));
</script>

<div class="box"><div class="pair">
	<div>
		<p class="cap">숫자 하나가 손글씨 한 장입니다. 누르면 그 글씨가 칸 그림으로 보입니다.</p>
		<DigitMap {at} y={MANY.y} {picked} {onpick} reach={{ x: [-1.35, 2.15], y: [-1.74, 1.6] }} aspect={1.05} maxHeight={410} label="손글씨 400장을 방향 둘에 내린 지도" />
	</div>
	<div class="side">
		<section>
			<h3>지도의 가로와 세로가 된 두 방향</h3>
			<div class="row">
				<figure><Pixels data={axes[0]} w={SIDE} h={SIDE} mode="div" max={top} size={92} label="가로 방향에서 칸마다 곱하는 수" /><figcaption>가로 방향</figcaption></figure>
				<figure><Pixels data={axes[1]} w={SIDE} h={SIDE} mode="div" max={top} size={92} label="세로 방향에서 칸마다 곱하는 수" /><figcaption>세로 방향</figcaption></figure>
			</div>
			<p>파란 칸에 잉크가 많은 글씨일수록 오른쪽과 위쪽에{#if minus}, 자홍색 칸에 많은 글씨일수록 왼쪽과 아래쪽에{/if} 놓입니다.</p>
		</section>
		<section>
			<h3>고른 글씨를 숫자 몇 개로 줄였다가 되살리면</h3>
			<div class="row back">
				<figure><Pixels data={x} w={SIDE} h={SIDE} size={72} label="고른 글씨" selected /><figcaption>원래<br />64개</figcaption></figure>
				{#each COUNTS as k, i (k)}<figure><Pixels data={back[i]} w={SIDE} h={SIDE} size={72} label="숫자 {k}개로 되살린 글씨" /><figcaption>{k === 2 ? '이 지도의' : '되살림'}<br />{k}개</figcaption></figure>{/each}
			</div>
		</section>
		<p class="keep"><b class="num">{keep}</b> <span>{settled ? '두 방향에 남길 수 있는 가장 많은 몫입니다' : '지금 두 방향에 남은 차이입니다'}</span></p>
	</div>
</div></div>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 18px 30px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 640px) { .pair { grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr); } }
	.side { display: grid; gap: 20px; align-content: start; min-width: 0; }
	h3 { font-family: var(--sans); font-size: 14px; font-weight: 600; letter-spacing: 0; line-height: 1.4; margin-bottom: 8px; color: var(--ink2); }
	.row { display: flex; gap: 14px; align-items: flex-start; }
	.back { gap: 12px; }
	figure { margin: 0; flex: none; }
	figcaption { margin-top: 5px; font-size: 13px; line-height: 1.4; text-align: center; color: var(--ink2); }
	section p { margin-top: 8px; }
	p { margin: 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.cap { margin-bottom: 6px; }
	.keep { display: flex; align-items: baseline; gap: 10px; font-size: 14px; border-top: 1px solid var(--rule); padding-top: 12px; }
	.keep b { font-size: 26px; line-height: 1; color: var(--model-ink); }
	@media (max-width: 345px) { .back { flex-wrap: wrap; } }
</style>
