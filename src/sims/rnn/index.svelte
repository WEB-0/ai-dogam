<script lang="ts">
	import { Sim, Btn, Chart, Formula, M, Player, Runner, Slider, itex, tex, fmt, josa, pct } from '#kit';
	import type { Packed } from '#kit/nn.ts';
	import Reading from '../../worlds/memory/Reading.svelte';
	import { best, Machine, trace } from '../../worlds/memory/cells';
	import { LENGTH, move, PEOPLE, PLACES, since, tale, truth, VOCAB } from '../../worlds/memory/tale';
	import measured from '../../worlds/memory/measured.json';
	import usual from '../../worlds/memory/rnn.json';
	import lucky from '../../worlds/memory/lucky.json';

	/* 열 대 가운데 성적이 한가운데인 기계(씨앗 6)와 가장 오래 기억하는 기계(씨앗 8) */
	const MIDDLE = new Machine('rnn', usual as Packed), LUCKY = new Machine('rnn', lucky as Packed);
	const ten = measured.rnn, avg = ten[0].map((_, k) => ten.reduce((s, c) => s + c[k], 0) / ten.length);
	/* 네 문장 뒤에 맞힌 비율을 낮은 기계부터. 다섯 대와 다섯 대로 크게 갈린다 */
	const four = ten.map((c) => c[4]).sort((a, b) => a - b), span = (a: number, b: number) => `${fmt(a * 100, 0)}–${pct(b)}`;
	const FULL = 0.5; // 막대가 가득 차는 흔적의 크기(칸 하나가 평균 0.5 달라질 때)

	let seed = $state(16);
	let to = $state<number | null>(null);
	let at = $state(4);
	let pick = $state({ t: 0, w: 1 });
	let luck = $state(false);
	/** 재생할 때 읽은 낱말 수. null 이면 묻는 자리까지 다 읽은 모습 */
	let pos = $state<number | null>(null);

	const lines = $derived.by(() => { const s = tale(seed); return to === null ? s : s.with(0, move(0, to)); });
	const m = $derived(luck ? LUCKY : MIDDLE);
	const steps = $derived(m.read(lines));
	const end = $derived(3 * (at + 1));
	const read = $derived(pos ?? end);
	const cells = $derived(lines.map((_, t) => (read > 3 * t && t <= at ? steps[Math.min(read, 3 * t + 3) - 1].mem : null)));
	const answer = $derived(read >= end ? m.answer(steps[end - 1]) : null);

	const word = $derived(lines[pick.t].words[pick.w]);
	const left = $derived(trace(m, lines, pick.t, pick.w));
	const share = $derived(pick.t <= at ? Math.min(1, left[at] / left[pick.t]) : NaN);

	const run = new Runner({
		rate: 4,
		step() { pos = (pos ?? 0) + 1; if (pos >= end) { queueMicrotask(run.reset); return false; } }, // 다 읽으면 바로 다시 틀 수 있게
		reset() { pos = null; }
	});
	const whole = () => run.reset();
	function show(o: { at: number; to?: number | null; pick?: { t: number; w: number }; luck?: boolean }) { seed = 16; to = o.to ?? null; at = o.at; pick = o.pick ?? { t: 0, w: 1 }; luck = o.luck ?? false; run.reset(); }

	const real = $derived(truth(lines, at)), ago = $derived(since(lines, at));
	const said = $derived(answer ? answer.map(best) : null);
	const whose = $derived(said ? PEOPLE.findIndex((_, i) => i > 0 && real[i] === said[0]) : -1);
	/** 방금 읽은 낱말 때문에 눈에 띄게(0.4 넘게) 달라진 칸 */
	const moved = $derived(read ? Array.from(steps[read - 1].mem).filter((v, j) => Math.abs(v - (read > 1 ? steps[read - 2].mem[j] : 0)) > 0.4).length : 0);
	const rate = $derived(at > pick.t ? share ** (1 / (at - pick.t)) : 1);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '묻는 자리(끌기)', mark: 'line' },
		{ tone: 'model', text: '양수', mark: 'square' },
		{ tone: 'err', text: '음수', mark: 'square' }
	]}
	predict={{
		ask: '민수가 간 곳을 읽은 뒤로 문장을 계속 더 읽힙니다. 기계는 언제부터 민수의 자리를 틀릴까요?',
		options: ['바람이 불었다는 문장만 읽어도 틀린다', '다른 사람이 한두 번 움직이면 틀린다', '열 문장을 넘게 읽어야 틀린다'],
		answer: 1,
		because: `풍경 문장은 흘려들을 줄 압니다. 하지만 다른 사람이 움직이면 그 자리를 적느라 같은 칸을 고쳐 쓰고, 민수의 자리는 덮입니다. 기계 열 대가 맞힌 비율은 다른 사람이 움직이기 전에는 평균 ${pct(measured.moves[0])}, 한 번 움직인 뒤에는 ${pct(measured.moves[1])}입니다.`,
		check: '주황 줄을 한 문장씩 아래로 끌어 보세요. 태오가 학교에 간 문장에서 답이 바뀝니다.'
	}}
	tries={[
		{ title: '태오가 움직인 뒤에 묻기', look: '민수가 어디 있는지 물으면 태오가 간 학교를 댑니다. 태오의 자리를 적으면서 민수의 자리를 덮어썼습니다. 유나의 자리는 맞힙니다.', run: () => show({ at: 5 }) },
		{ title: '끝까지 읽힌 뒤 첫 문장 바꾸기', look: '첫 문장을 ‘병원에’로 바꿨는데도 민수에 대한 답이 바뀌지 않습니다. 무엇을 읽었든 기억이 거의 같아져서 가려낼 수 없습니다.', run: () => show({ at: 11, to: 4 }) },
		{ title: '풍경 낱말의 흔적 보기', look: '‘버스가’를 골랐습니다. 이 낱말의 흔적은 처음부터 ‘시장에’의 4분의 1쯤입니다. 배우는 동안 흘려들어도 되는 말을 알아냈습니다.', run: () => show({ at: 5, pick: { t: 1, w: 0 } }) },
		{ title: '운 좋게 배운 기계로 바꾸기', look: '같은 이야기로 똑같이 가르쳤고 처음 값만 달랐습니다. 이 기계는 열한 문장 뒤에도 민수의 자리를 맞힙니다. 한 대만 가르쳐 보고 RNN이 다 이렇다고 여기면 안 됩니다.', run: () => show({ at: 11, luck: true }) }
	]}
	change={{ from: 'mlp', text: '숨은 칸의 값(여기서는 기억 24칸)을 버리지 않고, 다음 낱말을 읽을 때 다시 넣습니다.' }}
	data="이야기 (직접 만듦, CC0)"
	pre="기계의 가중치(이야기로 미리 배움), 식 옆의 그래프와 그 아래의 비율, 예상하기의 풀이와 ‘한계’에 나오는 비율(기계 10대가 처음 보는 이야기를 읽은 결과)"
>
	{#snippet intro()}
		<p>세 사람이 이곳저곳으로 옮겨 다니는 이야기입니다. 기계는 한 낱말씩 읽으면서 숫자 24칸에 기억을 적습니다. 지나간 글은 다시 볼 수 없고, 답할 때는 이 24칸만 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Reading {lines} bind:at {cells} {answer} title="기억 24칸" sideTitle="‘{word}’의 흔적" reading={pos === null ? null : read - 1} picked={pick} onat={whole}
			onpick={(t, w) => (pick = { t, w })} onplace={(p) => { to = p; run.reset(); }}>
			{#snippet side(t)}
				{#if t >= pick.t}<span class="bar" style:width="{Math.min(100, (left[t] / FULL) * 100).toFixed(1)}%"></span>{/if}
			{/snippet}
		</Reading>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 읽기" step="한 낱말" reset="끝까지" />
		<div class="one">
			<Slider label="민수가 움직인 뒤 읽은 문장" bind:value={at} min={0} max={LENGTH - 1} step={1} f={(v) => v + '개'} onchange={whole} />
			<Btn onclick={() => { seed++; to = null; pick = { t: 0, w: 1 }; run.reset(); }}>다른 이야기</Btn>
		</div>
		{#if luck}<Btn onclick={() => { luck = false; run.reset(); }}>보통 기계로 돌아가기</Btn>{/if}
	{/snippet}

	{#snippet now()}
		{#if !said}
			<p>{josa(`‘${lines[Math.floor((read - 1) / 3)].words[(read - 1) % 3]}’`, '을')} 읽고 24칸을 모두 다시 계산했습니다. 눈에 띄게 달라진 칸은 <b class="num">{moved}개</b>입니다.</p>
		{:else}
			<p>{at === 0 ? '민수가 움직인 문장만 읽고 바로 물었습니다.' : `민수가 움직인 뒤로 ${josa(at + '문장', '을')} 더 읽고 물었습니다.`} 기계는 민수가 <b>{PLACES[said[0]]}</b>에 있다고 답합니다. {said[0] === real[0] ? '맞았습니다.' : `틀렸습니다. ${whose > 0 ? `${josa(PLACES[said[0]], '은')} ${PEOPLE[whose]}가 간 곳입니다.` : `답은 ${PLACES[real[0]]}입니다.`}`}</p>
			{#if pick.t > at}
				<p>‘{word}’는 아직 읽지 않았습니다.</p>
			{:else if left[pick.t] < 0.12}
				<p>‘{word}’를 바꿔 읽혀도 기억은 조금만 달라집니다.</p>
			{:else}
				<p>‘{word}’의 흔적은 {at === pick.t ? '아직 온전합니다.' : ''}{#if at > pick.t}처음의 <b class="num">{pct(share)}</b>{share > 0.99 ? '로 그대로입니다.' : '가 남았습니다.'}{/if}</p>
			{/if}
			{#if said[0] !== real[0] && [1, 2].some((i) => real[i] >= 0 && said[i] === real[i])}<p>{[1, 2].filter((i) => real[i] >= 0 && said[i] === real[i]).map((i) => `${ago[i] ? ago[i] + '문장 전에' : '방금'} 움직인 ${PEOPLE[i]}`).join('와 ')}의 자리는 맞힙니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>낱말을 하나 읽을 때마다 두 가지를 섞습니다. 방금 읽은 낱말과 바로 앞까지의 기억입니다. 섞은 결과를 같은 24칸에 다시 적습니다. 그림에서 위아래로 늘어선 줄은 문장이 끝날 때마다 그 24칸을 찍어 둔 것입니다. 글이 아무리 길어져도 기억의 크기는 늘지 않습니다.</p>
		<p>누구를 물을지 모르니 세 사람의 자리를 모두 들고 있어야 합니다. 그런데 새 소식을 적을 때 어느 칸을 그대로 둘지 고를 방법이 따로 없습니다. 그래서 새 소식이 옛 소식 위에 겹쳐 적히고, 먼저 읽은 것일수록 여러 번 덮입니다.</p>
		<p>흔적은 이렇게 쟀습니다. 고른 낱말만 비슷한 다른 낱말로 바꿔 처음부터 다시 읽힌 다음, 기억 칸이 얼마나 달라졌는지 견줍니다. 막대가 짧으면 무엇을 읽었는지 기억에 남아 있지 않다는 뜻입니다. 섞는 동안 차이가 커져서 막대가 다시 조금 길어질 때도 있습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{h_t}=\tanh(W\,x_t+U\,\model{h_{t-1}}+b)`} say="새 기억 h t는 방금 읽은 낱말 x t와 바로 앞의 기억 h t 빼기 1에 가중치를 곱해 더하고 하이퍼볼릭 탄젠트에 넣은 값">
			<M t={itex`x`} />는 방금 읽은 낱말을 나타내는 숫자 묶음이고, <M t={itex`\model{h}`} />가 기억 24칸입니다. 아래에 붙은 <M t={itex`t`} />는 지금, <M t={itex`t-1`} />은 바로 앞을 가리킵니다. <M t={itex`W`} />는 낱말을, <M t={itex`U`} />는 앞의 기억을 얼마나 섞을지 정하는 가중치이고 <M t={itex`b`} />는 칸마다 더해 주는 수(편향)입니다. 셋 다 배울 때만 바뀌고 읽는 동안에는 늘 같습니다. tanh는 결과를 −1과 1 사이로 눌러 줍니다.
		</Formula>
		<Formula html={tex`\frac{\text{지금 남은 흔적}}{\text{처음 흔적}}=\live{r}{0.92}^{\,\hand{\live{k}{5}}}=\model{\live{x}{0.57}}`} live={{ r: at > pick.t ? fmt(rate, 2) : '–', k: at > pick.t ? at - pick.t : '–', x: at > pick.t ? fmt(share, 2) : '–' }} say="지금 남은 흔적을 처음 흔적으로 나눈 값은 한 문장마다 남는 비율을 지나간 문장 수만큼 거듭 곱한 값">
			고른 낱말의 흔적은 한 문장을 지날 때마다 평균 몇 배로 줄었을까요? 그 배수를 지나간 문장 수만큼 거듭 곱하면 지금 남은 양이 됩니다. 1보다 조금만 작아도 여러 번 곱하면 0에 가까워집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="움직인 뒤 지나간 문장 수에 따라 자리를 맞힌 비율" height={290} x={[0, 11]} y={[0, 100]} xlabel="그 사람이 움직인 뒤 지나간 문장" ylabel="맞힌 비율 (%)" fy={(v) => fmt(v, 0) + '%'}
			hline={{ at: 12.5, text: '아무 데나 찍으면 12.5%' }} vline={{ at, text: '지금' }}
			series={[{ name: '10대의 평균', data: avg.map((v) => v * 100), tone: 'model' }, { name: luck ? '운 좋게 배운 기계' : '화면의 기계', data: ten[luck ? 8 : 6].map((v) => v * 100), tone: 'ink3', dash: true }]} />
		<p class="note">열 대를 평균하면 방금 움직인 사람의 자리는 {pct(avg[0])}, 네 문장이 지나면 {pct(avg[4])}, 열한 문장이 지나면 {pct(avg[11])}를 맞힙니다. 기계마다 차이도 커서, 네 문장 뒤에 다섯 대는 {span(four[0], four[4])}로 떨어지고 나머지 다섯 대는 {span(four[5], four[9])}를 지킵니다. 점선은 세 사람을 모두 물은 평균입니다. {luck ? '운 좋게 배운 기계는 민수를 가장 오래 기억해서, 위 그림에서 민수의 자리는 점선보다 잘 맞힙니다.' : '화면의 기계는 민수를 가장 빨리 잊어서, 위 그림에서 민수의 자리는 점선보다 일찍 틀립니다.'}</p>
	{/snippet}

	{#snippet limit()}
		<p>세 사람, 여덟 곳, 낱말 {VOCAB.length}개뿐인 작은 문제입니다. 칸을 48개로 늘려 다시 가르친 기계 열 대는 열한 문장 뒤에도 평균 {pct(measured.rnn48.by[11])}를 맞혔지만, 120문장 뒤에는 {pct(measured.rnn48.long)}로 떨어졌습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1990년 제프리 엘먼이 말소리나 문장처럼 시간에 따라 이어지는 자료를 신경망으로 다루려고 이 구조를 논문으로 냈습니다. 1986년 마이클 조던이 낸 구조를 바탕으로, 숨은 층의 값을 다음 순간에 다시 넣어 주었습니다. 나온 값을 신경망에 되돌려 넣는다는 생각 자체는 더 오래되어, 1972년 아마리 슌이치의 연구를 뿌리로 보기도 합니다.</p>
	{/snippet}
</Sim>

<style>
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.bar { display: block; height: 14px; min-width: 2px; background: var(--model); border-radius: 0 3px 3px 0; }
	.one { display: contents; }
	/* 휴대전화에서는 막대와 단추를 한 줄에 놓아 조작부를 낮춘다. 그래야 화면 아래에 붙고 답 줄도 덜 가린다 */
	@media (max-width: 700px) {
		.one { display: flex; flex: 1 1 100%; align-items: flex-end; gap: 14px; min-width: 0; }
		.one > :global(:first-child) { flex: 1 1 0; min-width: 0; }
	}
</style>
