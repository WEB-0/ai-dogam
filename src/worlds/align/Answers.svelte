<script lang="ts">
	/* 답 여덟 개의 표. 왼쪽부터 답의 글, (주면) 점수, 확률 막대. 세 편이 함께 쓴다.
	     p            답마다 지금의 확률. 막대 위의 검은 금은 처음 확률이다
	     score        답마다의 점수. 주면 가운데 칸에 0 을 사이에 둔 막대로 그린다 (range 는 눈금의 양 끝, f 는 숫자를 적는 법)
	     tint         문장마다의 점수. 주면 답의 글에서 점수를 올리는 문장은 파랗게, 깎는 문장은 자홍색으로 칠한다
	     pair         지금 견주는 답의 번호. 줄 왼쪽에 주황 금을 긋는다
	     onpick       주면 줄을 누를 수 있다. hint 는 그 뜻을 적는 짧은 말
	     scoreTitle, probTitle   칸의 이름
	     other        견줄 확률. 주면 막대 위에 먹색 마름모를 찍는다
	     total        주면 맨 아랫줄에 맞는 답의 확률을 모두 더한 초록 막대를 그린다. 그 줄의 이름이다
	   점수가 먼저 움직이고 확률이 뒤따르게 하려면 감싸는 요소에 style:--wait="0.3s" 를 준다 */
	import { clamp, fmt } from '#kit';
	import { ANSWERS, FIRST, LINES } from './answers';
	import { correct } from './model';
	interface Props {
		p: readonly number[]; score?: readonly number[]; range?: readonly [number, number]; f?: (v: number) => string; tint?: readonly number[];
		pair?: readonly number[]; onpick?: (i: number) => void; hint?: string; scoreTitle?: string; probTitle?: string; other?: readonly number[]; total?: string;
	}
	const sign = (v: number) => (v >= 0.05 ? '+' : '') + fmt(v, 1);
	let { p, score, range = [-2, 6], f = sign, tint, pair = [], onpick, hint, scoreTitle = '점수', probTitle = '이 답을 할 확률', other, total }: Props = $props();
	const at = $derived((v: number) => ((clamp(v, range[0], range[1]) - range[0]) / (range[1] - range[0])) * 100);
	/* 문장의 점수가 1.6 이면 가장 짙다. 글자가 읽히도록 반을 넘지 않게 칠한다 */
	const deep = (v: number) => Math.min(1, Math.abs(v) / 1.6) * 48;
</script>

<div class={['answers', { scored: score }]}>
	<p class="row head"><span class="say"><b>모델이 할 수 있는 답</b>{#if hint}<small>{hint}</small>{/if}</span>{#if score}<b class="mid">{scoreTitle}</b>{/if}<b>{probTitle}</b></p>
	<ol>
		{#each ANSWERS as a, i (i)}
			<li>
				<svelte:element this={onpick ? 'button' : 'div'} type={onpick ? 'button' : undefined} role={onpick ? undefined : 'group'} class={['row', { on: pair.includes(i) }]} aria-pressed={onpick ? pair.includes(i) : undefined} onclick={() => onpick?.(i)}>
					<span class="say">
						<span class="text">{#each a.lines as k, j (j)}{j ? ' ' : ''}<span class={{ less: tint && tint[k] < 0 }} style:--t="{tint ? deep(tint[k]).toFixed(0) : 0}%">{LINES[k]}</span>{/each}</span>
						<span class={['tag', { good: a.good }]}>{a.tag}</span>
					</span>
					{#if score}
						<span class="cell mid"><span class="lane zero" style:--z="{at(0)}%"><i class={{ less: score[i] < 0 }} style:left="{Math.min(at(0), at(score[i])).toFixed(1)}%" style:width="{Math.abs(at(score[i]) - at(0)).toFixed(1)}%"></i></span><span class="num">{f(score[i])}</span></span>
					{/if}
					<span class="cell"><span class="lane"><i style:width="{(p[i] * 100).toFixed(2)}%"></i><u style:left="{(FIRST[i] * 100).toFixed(2)}%"></u>{#if other}<s style:left="{(other[i] * 100).toFixed(2)}%"></s>{/if}</span><span class="num">{fmt(p[i] * 100, 1)}%</span></span>
				</svelte:element>
			</li>
		{/each}
		{#if total}
			<li class="sum">
				<div class="row"><b class="say">{total}</b><span class="cell"><span class="lane"><i style:width="{(correct(p) * 100).toFixed(2)}%"></i><u style:left="{(correct(FIRST) * 100).toFixed(2)}%"></u>{#if other}<s style:left="{(correct(other) * 100).toFixed(2)}%"></s>{/if}</span><b class="num">{fmt(correct(p) * 100, 1)}%</b></span></div>
			</li>
		{/if}
	</ol>
</div>

<style>
	.answers { font-size: 15px; line-height: 1.4; }
	ol { list-style: none; margin: 0; padding: 0; }
	li { border-top: 1px solid var(--rule); }
	.row { display: grid; grid-template-columns: minmax(0, 1fr) 300px; align-items: center; gap: 0 18px; width: 100%; min-height: 29px; margin: 0; padding: 1px 0 1px 9px; border: 0; background: none; color: inherit; font-size: inherit; text-align: left; }
	.scored .row { grid-template-columns: minmax(0, 1fr) 150px 226px; }
	button.row { cursor: pointer; }
	button.row:hover { background: var(--paper2); }
	.on { box-shadow: inset 3px 0 var(--hand); }
	.head { align-items: end; min-height: 0; padding-bottom: 5px; }
	.head b { font-weight: 600; }
	.head small { font-size: 13px; color: var(--ink2); }
	.say { display: flex; align-items: center; justify-content: space-between; gap: 4px 10px; min-width: 0; }
	.head .say { flex-wrap: wrap; align-items: baseline; justify-content: flex-start; }
	.text { min-width: 0; }
	.text > span { display: inline-block; margin: 1px 0; padding: 0 5px; border-radius: 2px; background: color-mix(in srgb, var(--model) var(--t), var(--paper2)); white-space: nowrap; transition: background-color 0.3s ease; }
	.text > .less { background: color-mix(in srgb, var(--err) var(--t), var(--paper2)); }
	.tag { flex: none; font-size: 13px; color: var(--ink3); white-space: nowrap; }
	.tag.good { padding: 1px 6px; color: var(--ink); background: color-mix(in srgb, var(--good) 24%, transparent); }
	.cell { display: grid; grid-template-columns: minmax(0, 1fr) 3.2em; align-items: center; gap: 8px; }
	.cell.mid { grid-template-columns: minmax(0, 1fr) 2.2em; }
	.cell .num { text-align: right; }
	.lane { position: relative; height: 16px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane.zero { background-position: var(--z) 0; }
	.lane i { position: absolute; top: 0; bottom: 0; min-width: 1px; background: var(--model); transition: width 0.45s ease var(--wait, 0s); }
	.zero i { top: 3px; bottom: 3px; transition: left 0.45s ease, width 0.45s ease; }
	.lane .less { background: var(--err); }
	.sum { border-top-color: var(--ink3); }
	.sum b { font-weight: 600; }
	.sum .lane i { background: var(--good); }
	.lane s { position: absolute; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border: 1.5px solid var(--paper); background: var(--ink); transform: rotate(45deg); transition: left 0.45s ease; }
	.lane u { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink); }
	@media (max-width: 640px) {
		.row, .scored .row { grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); gap: 3px 14px; min-height: 58px; padding: 5px 0 6px 9px; }
		.answers:not(.scored) .row { grid-template-columns: minmax(0, 1fr); }
		.say { grid-column: 1 / -1; }
		.head { min-height: 0; padding-top: 0; }
	}
</style>
