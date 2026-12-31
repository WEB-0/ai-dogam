<script lang="ts">
	/* 한 묶음의 그림. 모델이 같은 문제를 푼 답을 카드로 놓는다. 1점을 받으면 위, 0점을 받으면 아래에 놓이고 먹색 선이 묶음의 평균이다.
	   카드에는 채점할 때 보는 마지막 답(10, 5)을 크게, 풀이의 첫 셈을 작게 적는다. 화살표는 평균에서 그 답의 점수까지이다. 평균보다 나으면 위로, 못하면 아래로 밀린다.
	     group    묶음 (algo.ts 의 Group)
	     turn     몇 번째 묶음인가 (0부터). 바뀌면 카드를 새로 놓는다
	     pushed   이미 밀었는가. 밀기 전에는 화살표가 옅다
	     fast     빨리 돌릴 때는 카드가 나타나는 움직임을 뺀다
	     hint     손잡이 옆에 끌어 보라는 말을 붙인다
	     onsize   주황 손잡이를 끌어 푸는 횟수를 바꾸면 부른다 */
	import { clamp, fmt } from '#kit';
	import { ANSWERS, LINES } from '../../worlds/align/answers';
	import { LUCKY, MOST, type Group } from './algo';
	interface Props { group: Group; turn: number; pushed: boolean; fast?: boolean; hint?: boolean; onsize: (n: number) => void }
	let { group, turn, pushed, fast = false, hint = false, onsize }: Props = $props();

	/* 위에서부터 첫 셈, 카드, 1점과 0점 사이, 카드, 첫 셈 */
	const SUM = 15, CARD = 26, GAP = 57, ONE = SUM + CARD, ZERO = ONE + GAP, H = ZERO + CARD + SUM;
	const size = $derived(group.picks.length), line = $derived(ZERO - GAP * group.mean), even = $derived(group.sd === 0), mean = $derived(Number(group.mean.toFixed(2)));
	/* 평균의 이름표는 1점과 0점의 이름표에 닿지 않게 비킨다. 평균이 1점이나 0점이면 그 자리를 대신 쓴다 */
	const tag = $derived(even ? line : clamp(line, ONE + 18, ZERO - 18));
	const end = (i: number) => (ANSWERS[i].ten ? '10' : ANSWERS[i].lines.includes(0) ? '5' : '?');
	const opening = (i: number) => { const s = LINES[ANSWERS[i].lines[0]]; return s.includes('=') ? s.split('=')[0] : ''; };
	const pts = (v: number) => (Number.isInteger(v) ? String(v) : fmt(v));
	const wide = (n: number) => `${(n / MOST) * 100}%`;
	const say = $derived(`${turn + 1}번째 묶음. ${size}번 푼 답의 끝은 차례로 ${group.picks.map(end).join(', ')}. ${group.marks.filter(Boolean).length}번 1점을 받아 평균은 ${pts(mean)}점`);

	let field = $state<HTMLElement>(), held = $state(false);
	function grab(e: PointerEvent) { const el = e.currentTarget as HTMLElement; held = true; el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus({ preventScroll: true }); }
	function pull(e: PointerEvent) { if (!held || !field) return; const r = field.getBoundingClientRect(); onsize(clamp(Math.round(((e.clientX - r.left) / r.width) * MOST), 1, MOST)); }
	const drop = () => (held = false);
	function key(e: KeyboardEvent) {
		const to: Record<string, number> = { ArrowLeft: size - 1, ArrowDown: size - 1, ArrowRight: size + 1, ArrowUp: size + 1, Home: 1, End: MOST };
		if (!(e.key in to)) return;
		e.preventDefault(); onsize(clamp(to[e.key], 1, MOST));
	}
</script>

<div class={['round', { pushed, fast, held }]} style:height="{H}px">
	<div role="img" aria-label={say}>
		{#if !(even && mean === 1)}<span class="level" style:top="{ONE}px">1점</span>{/if}
		{#if !(even && mean === 0)}<span class="level" style:top="{ZERO}px">0점</span>{/if}
		<b class="level avg" style:top="{tag}px">평균 {pts(mean)}<span>점</span></b>
		<div class="field">
			<i class="box" style:width={wide(size)}></i><i class="rule" style:top="{ONE}px"></i><i class="rule" style:top="{ZERO}px"></i>
			{#each group.picks as i, j (fast ? j : `${turn} ${j}`)}
				{const up = $derived(group.marks[j] === 1)}
				<div class={['col', up ? 'up' : 'down']} style:left={wide(j)} style:--j={j}>
					<i class="arrow" style:top="{up ? ONE : line}px" style:height="{up ? line - ONE : ZERO - line}px"></i>
					<div class={['card', { good: ANSWERS[i].good, lucky: i === LUCKY }]} style:top="{up ? SUM : ZERO}px" style:height="{CARD}px"><b>{end(i)}</b></div>
					<small style:top="{up ? 0 : ZERO + CARD}px" style:line-height="{SUM}px">{opening(i)}</small>
				</div>
			{/each}
			<i class="mean" style:top="{line}px" style:width={wide(size)}></i>
		</div>
		{#if even}<span class="note" style:top="{line}px">평균과 같아 밀지 않음</span>
		{:else}<span class="note" style:top="{ONE - CARD / 2}px">평균보다 {fmt(1 - mean)}점 위</span><span class="note" style:top="{ZERO + CARD / 2}px">평균보다 {fmt(mean)}점 아래</span>{/if}
	</div>
	<div class="field over" bind:this={field}>
		<div class="knob" role="slider" tabindex="0" aria-label="한 문제를 푸는 횟수" aria-valuemin="1" aria-valuemax={MOST} aria-valuenow={size} aria-valuetext="{size}번" style:left={wide(size)} style:top="{(ONE + ZERO) / 2}px" onpointerdown={grab} onpointermove={pull} onpointerup={drop} onpointercancel={drop} onkeydown={key}>
			{#if hint && size < 9}<span class="hint">끌어 보세요</span>{/if}
			<svg viewBox="-12 -12 24 24" width="24" height="24" aria-hidden="true"><circle r="10" /><path d="M-3 -3.5 -6.5 0 -3 3.5M3 -3.5 6.5 0 3 3.5" /></svg>
		</div>
	</div>
</div>

<style>
	.round { --left: 88px; --right: 156px; position: relative; font-size: 14px; line-height: 18px; }
	.field { position: absolute; left: var(--left); right: var(--right); top: 0; bottom: 0; }
	.over { pointer-events: none; }
	.level { position: absolute; right: calc(100% - var(--left) + 10px); margin-top: -9px; color: var(--ink2); white-space: nowrap; transition: top 0.3s ease; }
	.avg { color: var(--ink); font-weight: 650; }
	.box { position: absolute; left: 0; top: 0; bottom: 0; background: var(--paper2); transition: width 0.2s ease; }
	.rule { position: absolute; left: 0; right: 0; height: 1px; background: var(--rule2); }
	.mean { position: absolute; left: 0; height: 3px; margin-top: -1.5px; background: var(--ink); transition: top 0.3s ease, width 0.2s ease; }
	.col { position: absolute; top: 0; bottom: 0; width: calc(100% / 12); }
	.card { position: absolute; left: 50%; width: min(38px, 100% - 3px); display: grid; place-items: center; border: 1.5px solid var(--ink3); border-radius: 2px; background: var(--paper); color: var(--ink2); transform: translateX(-50%); transition: top 0.3s ease; animation: come 0.25s ease-out calc(var(--j) * 25ms) backwards; }
	.card b { font-size: 16px; font-weight: 650; line-height: 19px; }
	.good, .lucky { border-color: var(--good); color: var(--ink); }
	.good { background: color-mix(in srgb, var(--good) 28%, var(--paper)); }
	/* 풀이가 틀렸는데 맞힌 답. 빗금 위에서도 숫자가 읽히게 종이를 받친다 */
	.lucky { background: repeating-linear-gradient(135deg, var(--paper) 0 3.5px, var(--good) 3.5px 5px); }
	.lucky b { padding: 0 2px; background: var(--paper); }
	small { position: absolute; left: 50%; font-size: 12px; color: var(--ink2); white-space: nowrap; transform: translateX(-50%); }
	.arrow { position: absolute; left: 50%; width: 16px; margin-left: -8px; background: color-mix(in srgb, var(--model) 38%, var(--paper2)); clip-path: polygon(50% 0, 100% 10px, 66% 10px, 66% 100%, 34% 100%, 34% 10px, 0 10px); transition: top 0.3s ease, height 0.3s ease, background-color 0.3s ease; animation: come 0.25s ease-out 0.25s backwards; }
	.down .arrow { background: color-mix(in srgb, var(--err) 38%, var(--paper2)); clip-path: polygon(34% 0, 66% 0, 66% calc(100% - 10px), 100% calc(100% - 10px), 50% 100%, 0 calc(100% - 10px), 34% calc(100% - 10px)); }
	.pushed .arrow { background: var(--model); }
	.pushed .down .arrow { background: var(--err); }
	@keyframes come { from { opacity: 0; } }
	.fast .card, .fast .arrow { animation: none; }
	.fast .card, .fast .arrow, .fast .mean, .fast .level, .held .box, .held .mean { transition: none; }
	.note { position: absolute; left: calc(100% - var(--right) + 22px); margin-top: -9px; color: var(--ink2); white-space: nowrap; }
	.knob { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; display: grid; place-items: center; border-radius: 50%; cursor: grab; pointer-events: auto; touch-action: none; transition: left 0.2s ease; }
	.hint { position: absolute; left: 37px; color: var(--hand-ink); white-space: nowrap; pointer-events: none; }
	.knob::before { content: ''; position: absolute; left: 21px; top: -47.5px; bottom: -47.5px; width: 2px; background: var(--hand); }
	.held .knob { cursor: grabbing; transition: none; }
	.knob:focus-visible { outline: none; }
	.knob:focus-visible circle { stroke: var(--ink); stroke-width: 3; }
	svg { position: relative; overflow: visible; }
	circle { fill: var(--hand); stroke: var(--paper); stroke-width: 2; }
	path { fill: none; stroke: var(--paper); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
	@media (max-width: 640px) {
		.round { --left: 62px; --right: 13px; font-size: 13px; }
		.level { right: calc(100% - var(--left) + 6px); }
		.note, .avg span { display: none; }
		.card b { font-size: 13px; }
		small { font-size: 11px; }
		.arrow { width: 13px; margin-left: -6.5px; }
	}
	@media (max-width: 375px) {
		.card { width: calc(100% - 2px); border-width: 1px; }
		.card b { font-size: 11.5px; }
		.lucky b { padding: 0 1px; }
	}
	/* 아주 좁으면 첫 셈끼리 겹친다. 빗금만으로도 풀이가 틀린 답을 알아볼 수 있다 */
	@media (max-width: 345px) { small { display: none; } }
</style>
