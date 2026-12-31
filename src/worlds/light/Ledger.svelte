<script module lang="ts">
	/*
	  크기, 계산한 양, 맞힌 비율 세 숫자를 견주는 표. ‘모델 경량화’의 편은 모두 이 표를 그림의 맨 아래에 둔다.
	  앞의 둘은 막대가 짧을수록, 맞힌 비율은 길수록 좋다. 무엇을 얻고 무엇을 잃었는지를 한 줄에서 읽게 하려는 것이라, 숫자는 모두 실제로 잰 것만 넣는다.

	  쓰는 법
	    import Ledger, { type Row } from '../../worlds/light/Ledger.svelte';
	    const rows: Row[] = $derived([
	      { name: '선생', size: 19210, work: 18944, hit: 0.96 },              // 첫 줄이 견주는 기준이다. 다른 줄에는 기준의 몇 분의 1인지가 붙는다
	      { name: '학생', size: 910, work: 888, hit: right / 1000, on: true }   // on 은 지금 독자의 조작에 따라 바뀌는 줄
	    ]);
	    <Ledger {rows} size={{ unit: '가중치 수' }} work={{ unit: '그림 한 장에 곱셈' }} hit={{ unit: '시험 그림 1,000장' }} />
	  - unit 에는 무엇을 셌는지 적는다. 열 이름을 바꾸려면 title (KV 캐시의 ‘적어 둔 양’), 숫자 적는 법을 바꾸려면 f (바이트를 KB 로).
	  - 맞힌 비율은 0…1. 잴 것이 없으면 null 로 두면 ‘–’가 된다.
	  - 줄은 두 개에서 넷까지. 휴대전화(폭 328px)에서도 세 열이 나란히 놓이므로 이름은 열두 자 안쪽, unit 은 열 자 안쪽이 좋다.
	*/
	export interface Row { name: string; size: number; work: number; hit: number | null; /** 이름 아래에 작게 적을 말 */ note?: string; on?: boolean }
	export interface Head { unit: string; title?: string; f?: (v: number) => string }
</script>

<script lang="ts">
	import { int, pct } from '#kit/format.ts';
	import { share } from './light.ts';

	interface Props { rows: readonly Row[]; size: Head; work: Head; hit: Head; /** 첫 칸의 머리 */ first?: string; /** 표가 무엇을 견주는지. 화면 낭독기가 읽는다 */ label?: string }
	let { rows, size, work, hit, first = '모델', label = '크기, 계산한 양, 맞힌 비율' }: Props = $props();

	const heads = $derived([{ title: '크기', ...size }, { title: '계산한 양', ...work }, { title: '맞힌 비율', ...hit }]);
	const most = $derived([Math.max(...rows.map((r) => r.size)), Math.max(...rows.map((r) => r.work))]);
	const cells = $derived(rows.map((r) => [
		{ text: (size.f ?? int)(r.size), sub: share(r.size, rows[0].size), w: r.size / most[0] },
		{ text: (work.f ?? int)(r.work), sub: share(r.work, rows[0].work), w: r.work / most[1] },
		{ text: r.hit === null ? '–' : (hit.f ?? ((v: number) => pct(v, 1)))(r.hit), sub: '', w: r.hit ?? 0 }
	]));
</script>

<table class="ledger">
	<caption class="vh">{label}</caption>
	<thead><tr><th scope="col">{first}</th>{#each heads as h (h.title)}<th scope="col">{h.title} <small>{h.unit}</small></th>{/each}</tr></thead>
	<tbody>
		{#each rows as r, i (r.name)}
			<tr class={{ on: r.on }}>
				<th scope="row">{r.name}{#if r.note}<small>{r.note}</small>{/if}</th>
				{#each cells[i] as c, k (k)}
					<td><span><b class="num">{c.text}</b>{#if c.sub}<small>{c.sub}</small>{/if}</span><i class={{ hit: k === 2 }} style:width="{Math.max(0, Math.min(1, c.w)) * 100}%"></i></td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.ledger { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 15px; line-height: 1.35; font-variant-numeric: tabular-nums; }
	th, td { padding: 5px 14px 5px 0; text-align: left; font-weight: 500; vertical-align: top; border-bottom: 1px solid var(--rule); }
	th:last-child, td:last-child { padding-right: 0; }
	thead th { padding-top: 0; font-weight: 600; vertical-align: bottom; border-bottom-color: var(--rule2); }
	thead th:first-child { width: 25%; }
	small { font-size: 13px; font-weight: 400; color: var(--ink3); }
	tbody th small { display: block; }
	td span { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; }
	b { font-weight: 600; }
	.on th, .on b { font-weight: 700; } .on td:last-child b { color: var(--model-ink); }
	/* 막대는 값이 있으면 아주 짧아도 보인다 */
	i { display: block; height: 5px; min-width: 2px; margin-top: 4px; background: var(--ink3); }
	.hit { background: var(--model); }
	@media (max-width: 640px) {
		th, td { padding-right: 9px; font-size: 14px; }
		thead th:first-child { width: 29%; }
		small { display: block; font-size: 12px; line-height: 1.35; }
	}
</style>
