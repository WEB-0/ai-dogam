<script lang="ts">
	import { Sim, Player, Toggle, Chart, Formula, M, Pixels, Runner, tex, itex, fmt, int } from '#kit';
	import { INK, N, SOURCE, Y } from '../../worlds/depth/digits.ts';
	import { CELLS, Deep } from '../../worlds/depth/net.ts';
	import { Lesson } from '../../worlds/depth/train.ts';
	import { DEEPEST, front, gauge, LONGER, MEANS, RATE, spec, STEPS, survey, through, type Survey } from './algo.ts';
	import Chain, { type Row } from './Chain.svelte';

	/* 지름길이 없는 것과 있는 것을 늘 함께 가르친다. 시작하는 가중치도, 배우는 그림의 차례도 같다 */
	const BOTH = [false, true] as const, EVERY = 20, START = 20; // EVERY: 몇 번 고칠 때마다 200장을 모두 넣어 볼까. START: 처음에 보이는 층 수
	/* 배우기 전의 모습. 얕은 신경망은 깊은 신경망의 앞부분과 같다. 쪽을 빨리 열려고 처음에는 보이는 만큼만 재고, 더 깊게 끌면 그때 끝까지 잰다 */
	const bare = new Map<number, readonly Survey[]>();
	function blank(d: number) {
		const top = d > START ? DEEPEST : START;
		if (!bare.has(top)) bare.set(top, BOTH.map((skip) => survey(new Deep(spec(top, skip)), 'peek')));
		return bare.get(top)!.map((s) => front(s, d));
	}
	interface Learned { depth: number; nets: readonly Deep[]; seen: readonly Survey[] }

	let depth = $state(START);
	let pic = $state(3); // 넣은 그림
	let want = $state(3); // 고른 묶음(층 두 개). 층이 모자라면 맨 끝의 것
	let gone = $state(false); // 고른 두 층을 뺐나
	let touched = $state(false);
	let learned = $state.raw<readonly Learned[]>([]);
	let mid = $state.raw<{ fixed: number; seen: readonly Survey[] } | null>(null); // 배우는 동안 마지막으로 재어 본 것
	const picked = $derived(Math.min(want, depth / 2 - 1)), from = $derived(2 * picked + 1);

	let lessons: Lesson[] = [], part: Survey[] = [], probe: ReturnType<typeof gauge> | null = null, measured = -1;
	let plan: number[] = [], then: (() => void) | null = null; // 이어서 가르칠 층 수들, 다 배우면 할 일
	const drop = () => { lessons = []; part = []; probe = null; measured = -1; mid = null; };
	/** 화면이 멈추지 않게 잘게 나눈 일 하나. 덜 고친 쪽을 한 번 고치거나, 잴 때가 되면 200장을 조금 넣어 본다. 모두 끝나면 false */
	function work(): boolean {
		if (!lessons.length) lessons = BOTH.map((skip) => new Lesson(spec(depth, skip), RATE));
		const [a, b] = lessons;
		if (a.fixed !== b.fixed || a.fixed % EVERY || a.fixed === measured) { (a.fixed <= b.fixed ? a : b).step(); return true; }
		const r = (probe ??= gauge(lessons[part.length].net, a.fixed ? 'stat' : 'peek')).next(); // 고치기 전에는 모아 둔 평균과 폭이 없다
		if (!r.done) return true;
		part.push(r.value); probe = null;
		if (part.length < 2) return true;
		mid = { fixed: measured = a.fixed, seen: part }; part = [];
		if (measured < STEPS) return true;
		learned = [...learned, { depth, nets: [a.net, b.net], seen: mid.seen }];
		drop();
		if (plan.length) { depth = plan.shift()!; return true; }
		then?.(); then = null;
		return false;
	}
	const run = new Runner({ rate: 60, step() { const start = performance.now(); do if (!work()) return false; while (performance.now() - start < 8); return true; }, reset: fresh });
	function fresh() { drop(); learned = []; plan = []; then = null; gone = false; }
	/** 층 수를 바꾼다. 이미 가르친 층 수라면 그 결과가 다시 보인다 */
	function stack(d: number) {
		touched = true;
		if (d === depth) return;
		run.pause(); drop(); plan = []; then = null; gone = false;
		depth = d; run.count = 0; run.done = learned.some((l) => l.depth === d);
	}
	function teach(depths: number[], after: (() => void) | null = null) {
		run.pause(); fresh(); run.done = false; run.count = 0; touched = true;
		depth = depths[0]; plan = depths.slice(1); then = after;
		run.play();
	}
	const without = (b: number) => () => { want = b; gone = true; };

	const here = $derived(learned.find((l) => l.depth === depth));
	const cut = $derived(gone && here ? here.nets.map((net) => survey(net, 'stat', new Set([picked]))) : null);
	const shown = $derived(cut ?? here?.seen ?? mid?.seen ?? blank(depth));
	const known = $derived(!!(here ?? mid));
	const cells = (v: Float32Array, size: number) => v.subarray(pic * CELLS, (pic + 1) * CELLS).map((a) => a / (2.2 * size));
	const rows = $derived(shown.map((s, k): Row => ({ tiles: s.z.map((z, b) => cells(z, s.size[b])), pairs: s.pairs, say: known ? s.says[pic] : null, right: known ? s.right : null, was: cut ? here!.seen[k].right : undefined })));
	const runs = $derived(learned.map((l) => ({ depth: l.depth, right: l.seen.map((s) => s.right) })));
	const last = $derived(shown.map((s) => s.pairs[s.pairs.length - 1]));

	/* 식: 고른 두 층에서 들어온 값이 가장 큰 칸. 적힌 숫자로 셈해도 맞게 답을 낸다 */
	const block = $derived(through(shown[1], picked, pic, true, !!cut));
	const live = $derived.by(() => {
		const j = block.x.indexOf(Math.max(...block.x)), [x, f] = [block.x[j], block.f[j]].map((v) => Math.round(v * 100) / 100);
		return { x: fmt(x), f: fmt(f), y: fmt(Math.max(0, f + x)) };
	});
	const deep = $derived(2.2 * shown[1].size[picked]);
	const plain = $derived(here?.seen[0].right ?? 0);
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '지름길: 받은 값을 그대로 더함', mark: 'line' }, { tone: 'model', text: '값이 클수록 진함', mark: 'square' },
		{ tone: 'model', text: '짝이 맞은 그림: 값이 가장 닮은 그림이 같은 숫자', mark: 'area' }, { tone: 'hand', text: '내가 고른 것', mark: 'ring' }
	]}
	predict={{
		ask: '층이 2개면 연습한 그림 200장을 모두 맞힙니다. 지름길 없이 20개를 쌓아 같은 그림으로 똑같이 연습시키면, 그 200장 가운데 몇 장을 맞힐까요?',
		options: ['200장 모두', '절반쯤', '찍는 것과 같은 20장쯤'],
		answer: 1,
		because: '층이 많으면 더 잘 외울 것 같지만, 연습한 그림조차 절반쯤 틀립니다. 너무 외워서(과적합) 생긴 일이라면 연습한 그림만큼은 맞혔을 것입니다. 같은 횟수로는 제대로 배우지 못한 것입니다.',
		check: '‘학습시키기’를 누르고, 끝나면 주황 점을 다른 층 수로 옮겨 다시 시켜 보세요.'
	}}
	tries={[
		{ title: '2층부터 30층까지 가르치기', look: '2층, 10층, 20층, 30층을 차례로 가르칩니다. 지름길이 없으면 맞힌 그림이 200장, 198장, 94장, 51장으로 줄어듭니다. 지름길이 있으면 네 번 다 200장입니다.', run: () => teach([2, 10, 20, 30]) },
		{ title: '다 배운 뒤 두 층 빼기', look: '10층을 가르친 다음 7층과 8층을 뺍니다. 지름길이 있으면 200장이 198장이 될 뿐이고, 지름길이 없으면 198장이 11장으로 무너집니다.', run: () => teach([10], without(3)) },
		{ title: '맨 앞의 두 층 빼기', look: '지름길이 있어도 200장이 116장으로 줄어듭니다. 맨 앞의 두 층은 받은 값만큼 큰 값을 더하지만, 9층과 10층은 그 절반쯤만 더합니다. 많이 바꾸던 층이 빠질수록 크게 나빠집니다.', run: () => teach([10], without(0)) }
	]}
	change={{ from: 'normalization', text: '층마다 값을 맞추는 일은 그대로 두고, 층 두 개마다 받은 값을 그대로 더해 주는 지름길을 놓습니다.' }}
	data={SOURCE}
	pre="식 옆의 그래프와 ‘한계’에 적은 78%, 72%, 97%, 45%(가중치 다섯 벌로 배운 평균)"
>
	{#snippet intro()}
		<p>층이 많은 신경망은 적어도 층이 적은 신경망만큼은 해야 합니다. 남는 층은 받은 값을 그대로 넘기면 되기 때문입니다. 그런데 가르쳐 보면 그러지 못합니다. ResNet은 층 두 개마다 받은 값을 그대로 더해 주는 지름길을 놓습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Chain {rows} {depth} ink={INK.subarray(pic * CELLS, (pic + 1) * CELLS)} truth={Y[pic]} {picked} {gone} {runs} live={mid ? mid.seen.map((s) => s.right) : null} {touched}
			note={mid ? `그림 ${int(mid.fixed * 20)}장을 봄` : here ? '찍으면 20장쯤 맞힘' : '학습시키면 여기에 점이 생깁니다'}
			label="‘{Y[pic]}’ 그림이 층 {depth}개를 지나는 모습. 마지막 층에서 짝이 맞은 그림이 지름길 없으면 {last[0]}장, 있으면 {last[1]}장"
			onmove={stack} onpick={(b) => (want = b)} onswap={() => (pic = (pic + 1) % 10)} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step={false} always />
		<Toggle label="{from}층과 {from + 1}층 빼기" bind:checked={gone} disabled={!here} />
	{/snippet}

	{#snippet now()}
		{#if cut && here}
			{#snippet turned(k: number)}{const [was, is] = $derived([here.seen[k].right, cut[k].right])}{#if is === was}<b class="num">{is}</b>장 그대로입니다.{:else}{was}장에서 <b class="num">{is}</b>장으로 {is < was ? '줄었습니다.' : '늘었습니다.'}{/if}{/snippet}
			<p>{from}층과 {from + 1}층을 뺐습니다. 지름길이 없는 신경망이 맞힌 그림은 {@render turned(0)} 지름길이 있는 신경망은 {@render turned(1)}</p>
			<p>지름길이 있으면 두 층이 더하던 값만 없어집니다. 지름길이 없으면 그 뒤는 배울 때와 전혀 다른 값을 받습니다. 다른 층을 눌러 빼 볼 수도 있습니다.</p>
		{:else if here}
			<p>연습한 그림 {N}장 가운데 지름길이 없는 {depth}층은 <b class="num">{here.seen[0].right}</b>장, 지름길이 있는 {depth}층은 <b class="num">{here.seen[1].right}</b>장을 맞힙니다.</p>
			{#if plain < 185}
				<p>지름길이 없는 신경망은 연습한 그림조차 {N - plain}장을 틀립니다. 너무 외운 것이 아니라 아직 제대로 배우지 못한 것입니다. {depth}층에서 짝이 맞은 그림도 지름길이 없으면 {last[0]}장, 있으면 {last[1]}장입니다.</p>
			{:else}
				<p>이만한 깊이에서는 지름길이 없어도 잘 배웁니다. 주황 점을 오른쪽으로 끌어 층을 더 쌓고 다시 학습시켜 보세요.</p>
			{/if}
		{:else if mid}
			<p>그림 <b class="num">{int(mid.fixed * 20)}</b>장을 보았습니다. {N}장 가운데 지름길이 없는 신경망은 <b class="num">{mid.seen[0].right}</b>장, 지름길이 있는 신경망은 <b class="num">{mid.seen[1].right}</b>장을 맞힙니다.</p>
		{:else}
			{#if depth === 2}
				<p>층이 두 개뿐입니다. 짝이 맞은 그림은 지름길이 없으면 <b class="num">{last[0]}</b>장, 있으면 <b class="num">{last[1]}</b>장으로 비슷합니다.</p>
			{:else}
				<p>아직 배우기 전인데도 차이가 있습니다. 짝이 맞은 그림이 지름길이 없으면 2층 {shown[0].pairs[0]}장에서 {depth}층 <b class="num">{last[0]}</b>장으로 줄고, 지름길이 있으면 {shown[1].pairs[0]}장에서 <b class="num">{last[1]}</b>장으로 줄어듭니다.</p>
			{/if}
			<p>그림마다 그 층에서 나온 값 {CELLS}개가 가장 닮은 다른 그림을 짝으로 찾아, 둘이 같은 숫자인지 본 것입니다. 아무렇게나 짝지으면 {N}장 가운데 19장쯤 맞습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>그림의 {CELLS}칸이 값 {CELLS}개가 되어 층을 차례로 지납니다. 화면의 작은 무늬는 층 두 개를 지날 때마다 나온 값 {CELLS}개입니다. 층은 앞 층의 값에 가중치라는 숫자를 곱해 더하고, 배치 정규화로 크기를 맞추고, 0보다 작은 값을 0으로 바꿉니다(ReLU).</p>
		<p>지름길이 없으면 두 층이 값을 통째로 새로 만듭니다. 나온 무늬는 들어온 무늬와 닮은 데가 없습니다. 배우기 전에 이런 층을 여러 번 지나면 같은 숫자를 쓴 그림끼리도 값이 닮지 않게 됩니다. 그래서 뒤쪽 층은 무엇을 보고 숫자를 가려야 할지 알기 어렵습니다.</p>
		<p>지름길이 있으면 두 층이 만든 값에 들어온 값을 그대로 더합니다. 두 층은 <b>고칠 만큼(잔차)</b>만 만들면 됩니다. ResNet의 Res는 잔차를 뜻하는 영어 residual에서 왔습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\model{y}&=\max\big(0,\ F(x)+x\big)\\&=\max\big(0,\ \live{f}{0.00}+\live{x}{0.00}\big)=\model{\live{y}{0.00}}\end{aligned}`} {live} say="y는 F(x)에 x를 더한 값과 0 가운데 큰 것">
			<M t={itex`x`} say="엑스" />는 {from}층에 들어온 값, <M t={itex`F(x)`} say="에프 엑스" />는 {from}층과 {from + 1}층이 만든 값, <M t={itex`\model{y}`} say="와이" />는 나가는 값입니다. 들어온 값이 가장 큰 칸의 숫자를 넣었습니다. {#if cut}지금은 두 층을 빼서 더하는 값이 0이고, 들어온 값이 그대로 나갑니다.{:else}지름길이 없으면 <M t={itex`F(x)`} say="에프 엑스" />만 나갑니다.{/if} <span class="k-err">자홍색</span>은 0보다 작은 값입니다.
			<span class="sum">
				{#each [{ v: block.x, t: '들어온 값', m: itex`x`, say: '엑스' }, { v: block.f, t: '두 층이 만든 값', m: itex`F(x)`, say: '에프 엑스', op: '+' }, { v: block.y, t: '나가는 값', m: itex`y`, say: '와이', op: '→' }] as p (p.t)}
					{#if p.op}<span class="op">{p.op}</span>{/if}<span class="part"><Pixels data={p.v} w={8} h={8} mode="div" max={deep} size={72} label="{p.t} {CELLS}개" /><span>{p.t} <M t={p.m} say={p.say} /></span></span>
				{/each}
			</span>
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="층 수에 따라 맞힌 그림의 비율" height={270} x={[2, DEEPEST]} y={[0, 100]} fy={(v) => `${fmt(v, 0)}%`} xlabel="층 수" ylabel="맞힌 그림" vline={{ at: depth, text: '지금' }}
			series={[{ name: '지름길 있음, 연습한 그림', tone: 'model', data: MEANS.skip.seen }, { name: '지름길 있음, 처음 보는 그림', tone: 'model', dash: true, data: MEANS.skip.new }, { name: '지름길 없음, 연습한 그림', tone: 'ink3', data: MEANS.plain.seen }, { name: '지름길 없음, 처음 보는 그림', tone: 'ink3', dash: true, data: MEANS.plain.new }]} />
		<p class="cap">너무 외운 신경망이라면 연습한 그림의 실선은 높이 남고 처음 보는 그림의 점선만 내려갑니다. 지름길이 없으면 두 선이 함께 내려갑니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>여기서는 깊게 쌓아도 더 잘하지는 않습니다. 처음 보는 그림은 2층이 78%, 지름길을 놓은 30층이 72%를 맞힙니다. 그림이 200장뿐인 쉬운 문제라 두 층이면 충분합니다. 지름길은 깊어도 배울 수 있게 해 줄 뿐이고, 깊이가 쓸모 있는지는 문제에 달려 있습니다.</p>
		<p>화면에서는 그림 200장을 스무 번씩 보여 줍니다. 열 배 오래 가르치면 지름길이 없는 20층도 연습한 그림의 {fmt(LONGER.d20, 0)}%를 맞힙니다. 30층은 그래도 {fmt(LONGER.d30, 0)}%에 그칩니다.</p>
		<p>실제 ResNet은 사진을 훑는 합성곱 층을 쌓습니다. 사진의 종류를 맞히는 ImageNet 문제에서 지름길이 없는 34층은 28.5%를 틀려 18층(27.9%)보다 못했고, 지름길을 놓은 34층은 25.0%만 틀렸습니다. 지름길 없이 깊은 신경망이 왜 배우기 어려운지는 아직 설명이 하나로 모이지 않았습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 12월 마이크로소프트 리서치의 허카이밍과 동료들이 발표했습니다. 층이 아주 깊어지면 학습이 어려워지는 문제를 풀려고, 각 층이 입력과의 차이만 배우게 했습니다. 2016년의 한 연구는 다 배운 신경망에서 층을 하나씩 빼 보았습니다. 지름길이 있으면 조금 나빠질 뿐이었고, 지름길이 없으면 찍는 수준으로 떨어졌습니다.</p>
	{/snippet}
</Sim>

<style>
	.sum { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px 12px; margin-top: 12px; }
	.part { display: grid; justify-items: center; gap: 6px; font-size: 13px; line-height: 1.3; color: var(--ink2); }
	.op { font-size: 20px; line-height: 72px; color: var(--ink2); }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
</style>
