<script lang="ts">
	import { Sim, Player, Choice, Chart, Formula, M, Runner, tex, itex, clamp, fmt, int } from '#kit';
	import { N, SOURCE, Y } from '../../worlds/depth/digits.ts';
	import Layers from '../../worlds/depth/Layers.svelte';
	import { CELLS, HE, type Norm } from '../../worlds/depth/net.ts';
	import Ruler from '../../worlds/depth/Ruler.svelte';
	import { Lesson, look, type Look } from '../../worlds/depth/train.ts';
	import { columns, sizeText } from '../../worlds/depth/view.ts';
	import { BIG, DEPTH, HOW, normalize, RATE, raw, SEEN, SMALL, spec, SPOTS, type Fixed } from './algo.ts';
	import Sheet, { frame, short } from './Sheet.svelte';

	const IDS = Array.from({ length: 40 }, (_, i) => i), NAME: Record<Norm, string> = { none: '정규화 안 함', batch: '배치 정규화', layer: '층 정규화' };
	let way = $state<Norm>('none');
	let sd = $state(SMALL);
	let B = $state(20); // 한 번에 넣는 그림의 수
	let level = $state(0); // 표로 펼쳐 보는 층 (0이 1층)
	let cell = $state.raw({ r: 7, c: 15 });
	let alone = $state<number | null>(null); // 다 배운 뒤 한 장만 넣어 볼 때, 그 그림
	let touched = $state(false);

	/* 세 신경망은 시작하는 가중치도, 배우는 그림의 차례도 같다. 필요할 때 만든다 */
	let pool: Partial<Record<Norm, Lesson>> = {}, calm: Partial<Record<Norm, Lesson>> = {};
	const fresh1 = (m: Norm) => new Lesson(spec(m, sd), RATE, B), lesson = (m: Norm) => (pool[m] ??= fresh1(m));
	/** 그려 보일 신경망. 숫자가 넘쳐 멈췄으면 마지막으로 고치기 바로 앞의 모습 */
	function drawn(m: Norm) {
		const L = lesson(m);
		if (!L.broken) return L.net;
		const c = (calm[m] ??= fresh1(m));
		while (c.fixed < L.fixed - 1) c.step();
		return c.net;
	}
	interface Score { right: number; broken: boolean; fixed: number }
	let score = $state.raw<Record<Norm, Score> | null>(null);
	let watched = $state(0); // 지금까지 본 그림의 수
	let seen = $state.raw<Look>({ h: [], g: [], logits: new Float32Array(0) });
	let before = $state.raw<Float32Array>(new Float32Array(CELLS));
	let fixed = $state.raw<Fixed>({ z: new Float32Array(CELLS), mean: new Float32Array(CELLS), sd: new Float32Array(CELLS) });
	let ids = $state.raw<number[]>([0]);

	/** 고른 신경망에 그림을 넣어 층마다의 값과 표를 새로 얻는다. 신경망은 바뀌지 않는다 */
	function snap() {
		const net = drawn(way), all = alone === null ? IDS : [alone];
		seen = look(net, all, { batch: B, back: false, use: alone === null ? 'peek' : 'stat' });
		ids = all.slice(0, B);
		before = raw(net, seen.h, ids, level);
		fixed = normalize(before, way, alone === null ? undefined : net.stat[level]);
	}
	const tell = (end = false) => {
		const all = HOW.map((m) => lesson(m));
		score = Object.fromEntries(all.map((L, i) => [HOW[i], { right: L.broken ? 0 : end ? L.test().right : L.right, broken: L.broken, fixed: L.fixed }])) as Record<Norm, Score>;
		watched = Math.min(...all.filter((L) => !L.broken).map((L) => L.seen));
	};
	/** 다 배우지 않은 신경망 가운데 그림을 가장 적게 본 것 */
	const next = () => HOW.map((m) => lesson(m)).filter((L) => !L.broken && L.seen < SEEN).sort((a, b) => a.seen - b.seen)[0];

	let beat = 0, then: number | null = null; // then: 다 배우면 한 장만 넣어 볼 그림
	const run = new Runner({
		rate: 60,
		step() {
			if (!score) { tell(); return true; } // 맞힌 수를 처음부터 센다
			if (beat++ % 9 === 8) { snap(); return true; }
			const from = performance.now();
			let L: Lesson | undefined;
			while ((L = next()) && performance.now() - from < 8) L.step();
			tell(!L);
			if (L) return true;
			alone = then; then = null; snap();
			return false;
		},
		reset: fresh
	});
	function fresh() { pool = {}; calm = {}; score = null; watched = beat = 0; alone = then = null; snap(); }
	function again() { run.pause(); run.done = false; run.count = 0; fresh(); }
	fresh();
	function show(m: Norm, size: number, n: number, one: number | null = null) { way = m; sd = size; B = n; level = 0; touched = true; again(); then = one; run.play(); }

	const cols = $derived(columns(seen, 'relu'));
	const first = $derived(cols[0].size), last = $derived(cols[DEPTH - 1].size);
	const each = $derived((last / first) ** (1 / (DEPTH - 1))); // 한 층마다 값의 크기가 몇 배가 되었나
	const at = $derived({ r: Math.min(cell.r, ids.length - 1), c: cell.c });
	const strip = $derived(way === 'layer' ? at.r : at.c), me = $derived(at.r * CELLS + at.c);
	/* 식에 적는 자리 수는 폭에 맞추고, 적힌 숫자로 셈해도 맞게 답을 낸다. 정규화를 안 할 때는 배치 정규화를 하면 나올 값을 보인다 */
	const live = $derived.by(() => {
		const r = fixed.sd[strip], d = r > 0 ? clamp(2 - Math.floor(Math.log10(r)), 0, 8) : 3;
		const [x, m, s] = [before[me], fixed.mean[strip], r].map((v) => Math.round(v * 10 ** d) / 10 ** d);
		return { x: fmt(x, d), m: m < 0 ? `(${fmt(m, d)})` : fmt(m, d), s: fmt(s, d), z: s > 0 ? fmt((x - m) / s) : '–' };
	});
	const read = $derived(alone === null ? 0 : seen.logits.indexOf(Math.max(...seen.logits)));
</script>

<Sim
	legend={[{ tone: 'model', text: '0보다 큰 값', mark: 'square' }, { tone: 'err', text: '0보다 작은 값', mark: 'square' }, { tone: 'hand', text: '내가 고른 것', mark: 'ring' }]}
	predict={{
		ask: '지금은 값이 열 층을 지나며 거의 사라집니다. 층마다 정규화를 하면서 시작하는 숫자를 절반으로 더 줄이면, 10층의 값은 어떻게 될까요?',
		options: ['1000분의 1쯤으로 줄어든다', '절반으로 줄어든다', '거의 그대로다'],
		answer: 2,
		because: '시작하는 숫자가 모두 절반이 되면 그것을 곱해 더한 값도, 그 평균과 폭도 절반이 됩니다. 평균을 빼고 폭으로 나누면 절반이 된 것이 지워져 똑같은 값이 나옵니다.',
		check: '‘배치 정규화’나 ‘층 정규화’를 누른 뒤 주황 점을 끌어 보세요. 10층의 크기가 바뀌지 않습니다.'
	}}
	tries={[
		{ title: '두 장씩 넣어 배우기', look: '세로줄에 값이 둘뿐이라 배치 정규화를 거친 값은 거의 다 1 아니면 −1입니다. 그 신경망은 200장 가운데 24장에 그칩니다. 층 정규화는 그림 한 장 안에서 맞추므로 200장을 다 맞힙니다.', run: () => show('batch', SMALL, 2) },
		{ title: '크게 시작해 넘치게 하기', look: '정규화를 하지 않으면 세 번 고치고 나서 숫자가 넘쳐 멈춥니다. 정규화를 하는 두 신경망은 같은 가중치에서 시작해도 끝까지 배웁니다.', run: () => show('none', BIG, 20) },
		{ title: '허의 크기에서 시작하기', look: '시작하는 크기가 알맞으면 정규화를 하지 않아도 200장을 다 맞힙니다. 열 층에서는 좋은 시작값만으로 충분합니다.', run: () => show('none', HE, 20) },
		{ title: '다 배운 뒤 한 장만 넣기', look: '한 장만 넣으면 세로줄에 값이 하나뿐이라 폭이 0이 되고, 0으로는 나눌 수 없습니다. 배치 정규화는 배우는 동안 모아 둔 평균과 폭을 꺼내 쓰고, 그림을 제대로 읽습니다.', run: () => show('batch', SMALL, 20, 3) }
	]}
	change={{ from: 'init', text: '시작하는 숫자를 잘 고르는 대신, 층을 지날 때마다 나온 값을 다시 맞춥니다.' }}
	data={SOURCE}
	pre="식 옆의 그래프와 그 아래에 적은 숫자(가중치 다섯 벌로 배운 평균, 넘치면 0장)"
>
	{#snippet intro()}
		<p>손글씨를 읽는 열 층짜리 신경망을 너무 작은 숫자로 시작하면, 층을 지날수록 값이 사라져 배우지 못합니다. 정규화는 층마다 값을 평균 0, 폭 1로 고르게 맞춥니다. 폭은 값이 평균에서 흩어진 정도입니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="start"><p>시작하는 숫자의 크기 <b class="num k-hand">{fmt(sd, 3)}</b></p><div><Ruler slim {sd} act="relu" {touched} onmove={(v) => { sd = v; touched = true; again(); }} /></div></div>
		<Layers {cols} act="relu" back={false} picked={level} onlayer={(l) => { level = l; snap(); }} fan={(w) => frame(w, ids.length).span} height={[176, 148]} label="열 층을 지나는 값. {NAME[way]}. 크기가 1층 {sizeText(first)}, 10층 {sizeText(last)}" />
		<Sheet {before} {fixed} how={way} {ids} {at} onpick={(r, c) => (cell = { r, c })} stored={alone !== null} />
		<div class="race">
			<p><b>맞힌 그림</b> {N}장 가운데. 찍어도 20장<span class="num">{score ? `그림 ${int(watched)}장을 봄` : '아직 배우지 않음'}</span></p>
			{#each HOW as m (m)}
				{const q = $derived(score?.[m])}
				<div class={['lane', { on: m === way }]}><span>{NAME[m]}</span><i style:--w="{(100 * (q?.right ?? 0)) / N}%"></i><span class="num">{!q ? '–' : q.broken ? '넘쳐서 멈춤' : `${q.right}장`}</span></div>
			{/each}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step={false} always />
		<Choice label="층마다 값 맞추기" hideLabel bind:value={way} options={HOW.map((value) => ({ value, label: NAME[value] }))} onchange={snap} />
		<Choice label="한 번에 넣는 그림" bind:value={B} options={[2, 4, 10, 20].map((value) => ({ value, label: `${value}장` }))} onchange={again} />
	{/snippet}

	{#snippet now()}
		{#if alone !== null}
			<p>‘{Y[alone]}’을 쓴 그림 한 장만 넣었습니다. {way === 'batch' ? '세로줄에 값이 하나뿐이라, 배우는 동안 칸마다 모아 둔 평균과 폭으로 맞췄습니다.' : way === 'layer' ? '가로줄 하나에서 평균과 폭을 잽니다. 배울 때와 다른 것이 없습니다.' : '정규화를 하지 않았습니다.'}</p>
			<p>신경망의 답은 <b class="num">{read}</b>입니다. {N}장을 한 장씩 따로 물으면 <b class="num">{score?.[way].right}</b>장을 맞힙니다.</p>
		{:else if run.done && score}
			<p>그림 {int(watched)}장을 본 뒤 {N}장 가운데 배치 정규화는 <b class="num">{score.batch.right}</b>장, 층 정규화는 <b class="num">{score.layer.right}</b>장을 맞힙니다. 정규화를 하지 않은 신경망은 {#if score.none.broken}{score.none.fixed}번 고치고 나서 숫자가 넘쳐 멈췄습니다.{:else}<b class="num">{score.none.right}</b>장입니다.{/if}</p>
			{#if B <= 4 && score.batch.right < 150}
				<p>{B}장으로는 세로줄의 평균과 폭이 무엇을 함께 넣었느냐에 따라 크게 흔들려, 배치 정규화가 제대로 배우지 못했습니다. 층 정규화는 몇 장을 함께 넣든 상관이 없습니다.</p>
			{:else if score.none.broken && way === 'none'}
				<p>위의 그림과 표는 넘치기 바로 앞의 모습입니다. 세 신경망은 시작한 가중치도, 본 그림의 차례도 같습니다.</p>
			{:else if score.none.right > 190}
				<p>시작하는 크기가 알맞으면 정규화 없이도 잘 배웁니다.</p>
			{:else}
				<p>세 신경망은 시작한 가중치도, 본 그림의 차례도 같습니다. 정규화하는 방법만 다릅니다.</p>
			{/if}
		{:else if score}
			<p>그림 <b class="num">{int(watched)}</b>장을 보았습니다. {N}장 가운데 배치 정규화는 <b class="num">{score.batch.right}</b>장, 층 정규화는 <b class="num">{score.layer.right}</b>장{#if score.none.broken}을 맞힙니다.{:else}, 정규화를 하지 않은 신경망은 <b class="num">{score.none.right}</b>장을 맞힙니다.{/if}</p>
			{#if score.none.broken}<p>정규화를 하지 않은 신경망은 {score.none.fixed ? `${score.none.fixed}번 고치고 나서` : '한 번도 고치지 못하고'} 숫자가 넘쳐 멈췄습니다.{way === 'none' ? ' 그림은 그 바로 앞의 모습입니다.' : ''}</p>{/if}
		{:else if way === 'none'}
			{#if last < 0.05}
				<p>한 층을 지날 때마다 값이 {fmt(each)}배쯤으로 줄어 10층에는 <b class="num">{sizeText(last)}</b>만 남습니다.</p>
			{:else if last > 3}
				<p>한 층을 지날 때마다 값이 {fmt(each)}배쯤으로 커져 10층에서는 <b class="num">{sizeText(last)}</b>입니다.</p>
			{:else}
				<p>한 층을 지날 때마다 값이 {fmt(each)}배쯤이 됩니다. 1층에서 {sizeText(first)}, 10층에서 <b class="num">{sizeText(last)}</b>입니다.</p>
			{/if}
			<p>표는 {level + 1}층에서 나온 값입니다. 크기를 맞추지 않고, 0보다 작은 것만 0으로 바꿔 다음 층으로 넘깁니다. 다른 층을 누르면 그 층의 표가 나옵니다.</p>
		{:else}
			{#if way === 'batch' && B === 2}
				<p>세로줄에 값이 둘뿐이라 정규화하고 나면 큰 쪽은 거의 1, 작은 쪽은 거의 −1입니다. 둘이 얼마나 달랐는지는 지워집니다.</p>
			{:else}
				<p>층마다 {way === 'batch' ? '세로줄' : '가로줄'}을 저마다 평균 0, 폭 1로 맞췄습니다. 값의 크기는 1층이 {sizeText(first)}, 10층이 <b class="num">{sizeText(last)}</b>입니다.</p>
			{/if}
			<p>주황 {way === 'batch' ? `세로줄은 ${at.c + 1}번 칸이 그림 ${ids.length}장에서 낸 값` : `가로줄은 ‘${Y[ids[at.r]]}’ 그림 한 장이 칸 ${CELLS}개에서 낸 값`}입니다. 정규화하기 전의 평균은 <b class="num">{short(fixed.mean[strip])}</b>, 폭은 <b class="num">{short(fixed.sd[strip])}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>칸 하나는 앞 층의 값마다 가중치라는 숫자를 곱해 모두 더합니다. 맨 위에서 고르는 것이 배우기 전 가중치의 크기입니다. 정규화는 더한 값에서 <b>평균</b>을 빼고 <b>폭</b>으로 나눕니다. 폭은 표준편차, 곧 값이 평균에서 보통 얼마나 떨어져 있는지입니다. 그다음 ReLU가 0보다 작은 값(<span class="k-err">자홍색</span>)을 0으로 바꿉니다. 어떤 크기로 시작했든 다음 층은 늘 비슷한 값을 받습니다.</p>
		<p><b>배치 정규화</b>는 표를 세로로 봅니다. 함께 넣은 그림들(배치)이 같은 칸에서 낸 값끼리 맞춥니다. <b>층 정규화</b>는 가로로 봅니다. 그림 한 장이 그 층의 칸 {CELLS}개에서 낸 값끼리 맞춥니다.</p>
		<p>배치 정규화를 쓰는 신경망도 다 배우고 나면 함께 넣은 그림을 보지 않습니다. 배우는 동안 칸마다 모아 둔 평균과 폭을 고정해서 씁니다. 그래서 한 장만 넣어도 답하고, 곁에 어떤 그림을 넣든 답이 같습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{z}=\frac{x-\mu}{\sigma}=\frac{\live{x}{0.000}-\live{m}{0.000}}{\live{s}{0.000}}=\model{\live{z}{0.00}}`} {live} say="z는 x에서 평균 뮤를 빼고 폭 시그마로 나눈 값">
			<M t={itex`x`} say="엑스" />는 주황 동그라미를 두른 값, <M t={itex`\mu`} say="뮤" />는 그 줄의 평균, <M t={itex`\sigma`} say="시그마" />는 폭입니다. {way === 'none' ? (alone === null ? '지금은 정규화를 하지 않으므로, 배치 정규화를 하면 나올 값을 적었습니다.' : '그림 한 장으로는 폭이 0이라 나눌 수 없습니다.') : way === 'batch' && alone !== null ? '지금은 배우는 동안 모아 둔 평균과 폭을 넣었습니다.' : ''} 나온 <M t={itex`\model{z}`} say="제트" />에 <M t={itex`\gamma`} say="감마" />를 곱하고 <M t={itex`\beta`} say="베타" />를 더해 ReLU로 보냅니다. <M t={itex`\gamma`} say="감마" />와 <M t={itex`\beta`} say="베타" />는 칸마다 하나씩 있고 가중치와 함께 배웁니다. 배우기 전에는 1과 0이라 <M t={itex`\model{z}`} say="제트" />가 그대로 나갑니다.
		</Formula>
		<Formula html={tex`\underset{\text{배치 정규화}}{\mu=\frac{1}{\hand{\live{B}{20}}}\sum_{\text{그림}}x}\qquad\underset{\text{층 정규화}}{\mu=\frac{1}{64}\sum_{\text{칸}}x}`} live={{ B }} say="배치 정규화의 평균은 같은 칸에서 그림들의 값을 더해 그림 수로 나눈 것, 층 정규화의 평균은 같은 그림에서 칸들의 값을 더해 칸 수로 나눈 것">
			두 방법은 무엇을 더하느냐만 다릅니다. 배치 정규화는 칸 하나를 두고 그림 {B}장의 값을, 층 정규화는 그림 한 장을 두고 칸 {CELLS}개의 값을 더합니다. <M t={itex`\sigma`} say="시그마" />도 같은 값들로 구합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="시작하는 숫자의 크기에 따라 맞힌 그림 수" height={270} x={[-4.1, -0.9]} y={[0, 200]} fx={(v) => fmt(2 ** v, 3)} xlabel="시작하는 숫자의 크기" ylabel="맞힌 그림 (200장 가운데)" vline={Math.abs(Math.log2(sd) + 2.5) < 1.6 ? { at: Math.log2(sd), text: '지금' } : undefined}
			series={[{ name: '정규화 안 함', tone: 'ink3', dash: true, data: SPOTS.none }, { name: '배치 정규화', tone: 'c1', data: SPOTS.batch }, { name: '층 정규화', tone: 'c2', data: SPOTS.layer }]} />
		<p class="note">정규화를 하지 않으면 시작하는 크기가 0.177에서 조금만 벗어나도 잘 배우지 못합니다. 정규화를 하면 이 범위의 어디서 시작해도 평균 166장 넘게 맞힙니다. 0.250에서는 다섯 벌 가운데 네 벌이 넘쳐 멈췄고, 버틴 한 벌이 187장을 맞혀 평균이 37장쯤입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>배치 정규화는 한 번에 넣는 그림이 적으면 약해집니다. 여기서는 칸 하나가 그림마다 값을 하나만 내서 두 장이면 무너집니다. 적게 넣을 때는 그만큼 조금씩 고치게 했는데도 그렇습니다. 사진을 다루는 신경망에서는 칸 하나가 사진 한 장에서도 값을 여러 개 내므로 이보다는 낫습니다.</p>
		<p>정규화를 하면 왜 잘 배우는지는 아직 의견이 갈립니다. 처음 만든 사람들은 층에 들어오는 값의 분포가 흔들리지 않아서라고 했습니다. 2018년의 한 연구는 정규화한 값을 일부러 다시 흔들어도 거의 똑같이 잘 배우는 것을 보였습니다. 이 연구는 가중치를 조금 고칠 때 틀린 정도가 덜 들쭉날쭉하게 바뀌는 덕이라고 했습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 세르게이 이오페와 크리스티안 세게디가 배치 정규화를 냈습니다. 훈련하는 동안 층마다 들어오는 값의 분포가 자꾸 바뀌어 학습이 느려지는 문제를 풀려고 했습니다. 층 정규화는 2016년 지미 바, 제이미 라이언 키로스, 제프리 힌턴이 순환 신경망에도 쓸 수 있도록 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.start { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 18px; margin-bottom: 8px; }
	.start p { margin: 0; font-size: 15px; font-weight: 550; line-height: 1.5; }
	.race { margin-top: 14px; }
	.race p { display: flex; flex-wrap: wrap; gap: 0 8px; margin: 0 0 4px; font-size: 14px; line-height: 1.5; color: var(--ink3); }
	.race p b { font-size: 15px; font-weight: 550; color: var(--ink); }
	.race p span { margin-left: auto; }
	.lane { display: grid; grid-template-columns: 6.2em minmax(0, 1fr) 5.6em; align-items: center; column-gap: 10px; font-size: 14px; line-height: 24px; color: var(--ink2); }
	.lane i { position: relative; height: 12px; background: linear-gradient(to right, var(--model) var(--w), var(--paper2) var(--w)); }
	/* 찍어서 맞히는 20장의 자리 */
	.lane i::after { content: ''; position: absolute; left: 10%; top: -2px; bottom: -2px; border-left: 1.5px dashed var(--ink3); }
	.lane .num { text-align: right; color: var(--ink); }
	.on span { color: var(--ink); font-weight: 650; }
	@media (max-width: 560px) { .start { grid-template-columns: minmax(0, 1fr); } .lane { font-size: 13px; line-height: 21px; column-gap: 8px; } }
</style>
