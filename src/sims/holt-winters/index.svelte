<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, M, Runner, tex, itex, clamp, fmt, int, pct, type Scale } from '#kit';
	import { BIKE_HOURLY_SOURCE } from '#data/bike-hourly.ts';
	import Track from '../../worlds/seasons/Track.svelte';
	import Frame from '../../worlds/seasons/Frame.svelte';
	import Compare from '../../worlds/seasons/Compare.svelte';
	import { DAY, HOURS, WEEK, Y, lastWeek, miss, stamp, truth } from '../../worlds/seasons/series.ts';
	import { ahead, memory, smooth } from './algo.ts';

	const BETA = 0.001, GAMMA = 0.3;
	const FIRST = 16 * DAY, LAST = 35 * DAY, START = 24 * DAY + 18;
	let v = $state(0.55); // 슬라이더 자리. α 는 이 값의 제곱이라 작은 쪽을 촘촘히 고를 수 있다
	let m = $state<number>(WEEK);
	let here = $state(START), held = $state(false);

	/* 화면의 식에 적은 α로 손수 셈해도 같은 답이 나오도록, 셈에 쓰는 값도 소수 둘째 자리에서 끊는다. 0 바로 다음 칸만 0.0025 */
	const a = $derived(v < 0.08 ? v * v : Math.round(v * v * 100) / 100);
	const r = $derived(smooth(Y, m, { alpha: a, beta: BETA, gamma: GAMMA }));
	const f = $derived(ahead(r, here, WEEK));
	const real = $derived(truth(here));
	const level = $derived(r.level[here - 1]), slope = $derived(r.slope[here - 1]);
	const span = $derived(memory(a));
	/* 지금의 높이에 많이 반영된 점일수록 진하게 */
	const share = $derived.by(() => { const out = new Float64Array(here); for (let t = 0; t < here; t++) out[t] = 0.16 + (a > 0 ? 0.84 * (1 - a) ** (here - 1 - t) : 0); return out; });
	const run1 = $derived.by(() => { const out = new Float64Array(WEEK); for (let h = 0; h < WEEK; h++) out[h] = level + (h + 1) * slope; return out; });
	const wave = $derived.by(() => { const out = new Float64Array(WEEK); for (let h = 1; h <= WEEK; h++) out[h - 1] = r.season[here - 1 + h - m * Math.ceil(h / m)]; return out; });

	const past = $derived(miss(r.said.subarray(WEEK, here), Y.slice(WEEK, here)));
	const next = $derived(miss(f, real)), copy = $derived(miss(lastWeek(here), real));
	const copyPast = $derived(miss(Y.slice(0, here - WEEK), Y.slice(WEEK, here)));

	const run = new Runner({
		rate: 8,
		step() { if (here >= LAST) return false; here++; return here < LAST; },
		reset() { here = START; held = false; }
	});
	function move(h: number, hold = false) { run.pause(); run.done = false; here = clamp(h, FIRST, LAST); held = hold; }
	function set(h: number, pos: number, len = WEEK) { run.reset(); v = pos; m = len; move(h); }

	/* 7월 23일부터 8월 20일까지 매시간을 ‘지금’으로 삼아 본 평균 오차 */
	const curve = $derived.by(() => {
		const from = WEEK, to = LAST, one: [number, number][] = [], day: [number, number][] = [], week: [number, number][] = [];
		for (let k = 0; k <= 20; k++) {
			const p = k / 20, q = smooth(Y, m, { alpha: p * p, beta: BETA, gamma: GAMMA });
			let d = 0, w = 0;
			for (let n = from; n <= to; n += 3) { const g = ahead(q, n, WEEK); let s = 0; for (let h = 0; h < WEEK; h++) { s += Math.abs(g[h] - Y[n + h]); if (h === DAY - 1) d += s / DAY; } w += s / WEEK; }
			const c = Math.floor((to - from) / 3) + 1;
			one.push([p, miss(q.said.subarray(from, to), Y.slice(from, to))]); day.push([p, d / c]); week.push([p, w / c]);
		}
		return { one, day, week };
	});
	const copyWeek = (() => { let s = 0, c = 0; for (let n = WEEK; n <= LAST; n += 3) { s += miss(lastWeek(n), truth(n)); c++; } return s / c; })();

	const part = (x: number) => (Number.isInteger(x) ? String(x) : fmt(x, x < 0.01 || x > 0.995 ? 4 : 2));
	const sa = $derived(part(a));
	const perDay = $derived(Math.round(slope * DAY));
	const last = $derived(here - 1);
</script>

<Sim
	legend={[{ tone: 'ink', text: '실제로 빌린 수', mark: 'line' }, { tone: 'model', text: '모델이 계산한 값', mark: 'line' }, { tone: 'err', text: '빗나간 만큼', mark: 'area' }, { tone: 'ink', text: '무늬를 뺀 값 (진할수록 많이 반영)' }, { tone: 'hand', text: '지금 (끌어 옮기기)', mark: 'ring' }]}
	predict={{
		ask: 'α를 1에 가깝게 올리면 ‘높이’ 선이 점마다 바짝 붙습니다. 그러면 앞으로 일주일의 예측은 어떻게 될까요?',
		options: ['더 잘 맞는다', '거의 그대로다', '더 크게 빗나간다'],
		answer: 2,
		because: '방금 본 한 시간의 높이를 일주일 내내 그대로 쓰게 됩니다. 8월 9일 17시에는 비가 와서 그 시각치고 대여가 적었는데, 그 한 시간이 앞날 전체를 끌어내립니다.',
		check: 'α를 오른쪽 끝까지 밀면서 그림 아래의 두 막대 묶음이 어느 쪽으로 움직이는지 보세요.'
	}}
	tries={[
		{ title: '소나기 직후에 방금 본 값만 믿기', look: '8월 9일 17시에는 비가 와서 평소 그 시각보다 적은 740회만 빌렸습니다. α가 1이면 그 한 시간이 높이를 통째로 정해, 일주일 치 예측이 바닥에 깔립니다. 지금 선을 몇 시간만 옮겨도 예측 전체가 오르내립니다.', run: () => set(START, 1) },
		{ title: '처음에 잡은 높이만 믿기', look: '7월 말에 대여가 줄었는데 α가 0이라 높이 선이 따라 내려오지 않습니다. 낮에도 밤에도 실제보다 많이 예측합니다. α를 0.01로만 올려도 틈이 줄어듭니다.', run: () => set(16 * DAY, 0) },
		{ title: '되풀이 길이를 하루로 바꾸기', look: '요일을 가리지 않으니 방금 지나간 주말의 모습이 무늬에 섞입니다. 그 무늬를 평일에도 되풀이해 출퇴근 봉우리를 훨씬 낮게 예측합니다. 되풀이 길이를 한 주로 되돌리면 오차가 절반 아래로 줄어듭니다.', run: () => set(21 * DAY, 0.2, DAY) },
		{ title: '태풍이 오는 주를 예측하기', look: '태풍 솔릭이 지나간 8월 23일 저녁부터 24일까지 대여가 뚝 떨어졌습니다. α를 어디에 두어도 이 이틀은 맞히지 못합니다. 지난주 값을 그대로 쓴 예측도 마찬가지입니다.', run: () => set(LAST, 0.1) }
	]}
	data={`${BIKE_HOURLY_SOURCE}. 월요일마다 큰비가 온 앞의 두 주는 빼고 7월 16일부터 썼습니다`}
>
	{#snippet intro()}
		<p>자전거를 몇 대 준비할지 정하려면 앞으로 얼마나 빌릴지 어림해야 합니다. 서울 공공자전거를 한 시간마다 센 기록에서, 모델은 주황색 ‘지금’ 선의 왼쪽만 보고 오른쪽 일주일을 예측합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Frame now={here} {held} wide={[14 * DAY, HOURS]}>
			{#snippet children(from, to, narrow)}
				<Track {from} {to} y={[0, 3200]} height={narrow ? 250 : 280} days label="한 시간마다 빌린 수와 앞으로 일주일의 예측" ylabel="한 시간 대여 수 (회)" now={here} onnow={move} onend={() => (held = false)} min={FIRST} max={LAST}
					areas={[{ x0: here, lo: real, hi: f, tone: 'err', opacity: 0.34 }]}
					lines={[{ y: r.said.subarray(0, here), tone: 'model', width: 2.2 }, { y: Y.slice(0, here), tone: 'ink', width: 1.4 }, { x0: here, y: real, tone: 'ink', width: 1.4 }, { x0: here + WEEK - 1, y: Y.slice(here + WEEK - 1), tone: 'ink', width: 1.4, opacity: 0.4 }, { x0: here, y: f, tone: 'model', width: 2.4 }]} />
				<Track {from} {to} y={[0, 1700]} height={112} title="높이" label="무늬를 뺀 값과 높이 선" now={here} yticks={[500, 1000]}
					lines={[{ y: r.bare.subarray(0, here), tone: 'ink', dot: 1.7, loose: true, fade: share }, { y: r.level.subarray(0, here), tone: 'model' }, { x0: here, y: run1, tone: 'model', dash: true }]}>
					{#snippet children(s: Scale)}{#if s.x(here) < s.r - 130}<text class="cap" x={s.x(here) + 9} y={s.t + 3}>높이 {int(level)}회에서 출발</text>{/if}{/snippet}
				</Track>
				<Track {from} {to} y={[-45, 45]} height={52} title="기울기" label="하루에 늘거나 주는 양" now={here} yticks={[0]}
					lines={[{ y: r.slope.subarray(0, here).map((b) => b * DAY), tone: 'model' }, { x0: here, y: [perDay, perDay], dx: WEEK, tone: 'model', dash: true }]}>
					{#snippet children(s: Scale)}{#if s.x(here) < s.r - 130}<text class="cap" x={s.x(here) + 9} y={s.t + 3}>{perDay === 0 ? '거의 그대로' : `하루에 ${Math.abs(perDay)}회씩 ${perDay > 0 ? '올림' : '내림'}`}</text>{/if}{/snippet}
				</Track>
				<Track {from} {to} y={[-900, 1750]} height={66} title="무늬" label="되풀이되는 무늬" now={here} yticks={[0, 1000]}
					lines={[{ y: r.season.subarray(0, here), tone: 'model', width: 1.6 }, { x0: here, y: wave, tone: 'model', width: 1.6, dash: true }]} />
			{/snippet}
		</Frame>
		<Compare groups={[
			{ title: '지난 기록에서 한 시간 앞 맞히기', items: [{ label: '이 방법', value: past }, { label: '지난주 값 그대로', value: copyPast, tone: 'ink3' }] },
			{ title: '지금부터 일주일 맞히기', items: [{ label: '이 방법', value: next }, { label: '지난주 값 그대로', value: copy, tone: 'ink3' }] }
		]} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="시간 보내기" step="한 시간" always />
		<Slider label="방금 본 값에 주는 비중 α" bind:value={v} min={0} max={1} step={0.05} f={() => sa} ends={['오랜 기록을 믿는다', '방금 본 값만 믿는다']} />
		<Choice label="되풀이 길이" bind:value={m} options={[{ value: DAY, label: '하루' }, { value: WEEK, label: '한 주' }]} />
	{/snippet}

	{#snippet now()}
		<p>
			{#if a === 0}α가 0이라 처음 한 주에 잡은 높이 <b class="num">{int(level)}</b>회를 한 번도 고치지 않았습니다.
			{:else if a === 1}α가 1이라 <b class="num">{stamp(last)}</b>의 값 하나로 높이를 정했습니다.
			{:else if span > here - WEEK}α가 아주 작아서 처음 한 주에 잡은 높이가 아직 <b class="num">{pct((1 - a) ** (here - WEEK))}</b> 남아 있습니다.
			{:else}지금의 높이는 90%가 최근 <b class="num">{span < 48 ? `${span}시간` : `${Math.round(span / DAY)}일`}</b>의 값에서 나왔습니다.{/if}
		</p>
		<p>지난 기록에서 한 시간 앞을 맞힐 때는 평균 <b class="num">{int(past)}</b>회 빗나갔습니다. 앞으로 일주일은 한 시간에 평균 <b class="num">{int(next)}</b>회씩 빗나갑니다.</p>
		<p>
			{#if next < copy * 0.95}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)보다 낫습니다.
			{:else if next <= copy * 1.05}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)과 비슷합니다.
			{:else}지난주 값을 그대로 썼다면 <span class="num">{int(copy)}</span>회였습니다. 이 방법이 더 빗나갑니다.{/if}
		</p>
	{/snippet}

	{#snippet how()}
		<p>대여 수를 셋으로 나눕니다. <b>높이</b>는 요즘 대여가 전체로 얼마나 많은지, <b>기울기</b>는 그 높이가 얼마씩 바뀌는지, <b>무늬</b>는 같은 요일 같은 시각이 높이보다 얼마나 위나 아래인지입니다. 셋을 더하면 예측이 됩니다. 방금 본 값은 주로 높이를 고치고, 지난주 이맘때의 값은 무늬에 담깁니다.</p>
		<p>새 값이 하나 들어올 때마다 셋을 조금씩 고칩니다. 높이는 방금 본 값(무늬를 뺀 것)에 <span class="k-hand">α</span>만큼, 지금까지의 높이에 1−α만큼 무게를 두어 섞습니다. 이 계산을 되풀이하면 지난 값의 몫이 한 시간마다 1−α배로 줄어듭니다. α가 0.3이면 0.3, 0.21, 0.147로 이어집니다. ‘지수평활’의 지수는 이렇게 같은 비율로 줄어드는 모양을, 평활은 출렁임을 고르게 펴는 일을 가리킵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\ell_{t}} = \hand{\alpha}\,(y_{t} - s) + (1-\hand{\alpha})\,(\ell_{t-1} + b)`} say="새 높이는 알파 곱하기 방금 본 값에서 무늬를 뺀 것, 더하기 1 빼기 알파 곱하기 앞의 높이에 기울기를 더한 것">
			<M t={itex`\model{\ell_t}`} say="엘 티" />는 새 높이입니다. 방금 본 값 <M t={itex`y_t`} say="와이 티" />에서 그 시각의 무늬 <M t={itex`s`} say="에스" />를 뺀 것과, 앞의 높이를 기울기 <M t={itex`b`} say="비" />만큼 옮긴 것을 섞습니다.
		</Formula>
		<Formula html={tex`\model{\live{new}{650}} = \hand{\live{a}{0.30}}\times(\live{y}{740}-\live{s}{100})+\live{rest}{0.70}\times\live{prev}{900}`} live={{ new: fmt(level, 0), a: sa, y: fmt(Y[last], 0), s: r.season[last] === undefined ? '' : (Y[last] - r.bare[last] < 0 ? `(−${fmt(Math.abs(Y[last] - r.bare[last]), 0)})` : fmt(Y[last] - r.bare[last], 0)), rest: part(1 - a), prev: fmt(r.level[last - 1] + r.slope[last - 1], 0) }} say="지금 화면에서 마지막으로 높이를 고친 계산">
			{stamp(last)}의 값을 보고 높이를 고친 셈입니다.
		</Formula>
		<Formula html={tex`\model{\hat{y}_{t+h}} = \ell_{t} + h\,b + s_{t+h}`} say="h시간 뒤의 예측은 높이 더하기 h 곱하기 기울기 더하기 그 시각의 무늬">
			<M t={itex`h`} say="에이치" />시간 뒤의 예측입니다. 지금의 높이에 기울기를 <M t={itex`h`} say="에이치" />번 더하고, 같은 시각에 가장 최근에 본 무늬를 얹습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="α에 따라 얼마나 앞을 내다보느냐에 따른 평균 오차" height={290} zero x={[0, 1]} fx={(p) => fmt(p * p, 2)} xlabel="방금 본 값에 주는 비중 α" ylabel="한 시간에 평균 몇 회 빗나갔나"
			series={[{ name: '한 시간 앞', data: curve.one, tone: 'c1' }, { name: '하루 앞까지', data: curve.day, tone: 'c2' }, { name: '일주일 앞까지', data: curve.week, tone: 'c3' }, { name: '지난주 값 그대로, 일주일 앞까지', data: curve.week.map((q) => [q[0], copyWeek] as [number, number]), tone: 'ink3', dash: true }]}
			vline={{ at: v, text: `지금 ${sa}` }} />
		<p class="small">7월 23일부터 8월 20일까지 ‘지금’을 세 시간씩 옮겨 가며 낸 평균입니다. 바로 다음 한 시간은 α를 키워 방금 본 값을 믿을수록 대체로 덜 빗나갑니다. 일주일 앞까지 내다볼 때는 반대로 α를 줄이고 지난주 이맘때의 무늬에 기대는 편이 낫습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>날씨도 공휴일도 모릅니다. 비가 오거나 광복절이 끼면 지난주 무늬를 그대로 쓰다가 빗나갑니다. 일주일 앞을 말할 때는 α를 가장 잘 골라도 지난주 값을 그대로 쓴 예측과 비슷합니다.</p>
		<p>보통은 셋의 비중을 컴퓨터가 한 단계 앞 오차가 가장 작아지도록 고릅니다. 이 자료에서 그렇게 하면 α가 1에 붙어 먼 앞날이 나빠집니다. 이 쪽에서는 기울기와 무늬를 고치는 비중을 0.001과 0.3으로 정해 두었고, 0보다 작게 나온 예측은 0으로 바꾸었습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1957년 카네기 공과대학의 찰스 홀트가 추세와 계절에 따른 변화를 함께 예측하는 방법을 보고서로 썼습니다. 1960년 피터 윈터스가 이 방법을 실제 판매 자료로 시험해 논문으로 내면서 두 사람의 이름이 붙었습니다. 추세와 계절이 없는 기본 지수평활은 로버트 브라운이 1944년 미 해군에서 먼저 쓰고 있었습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { font-size: 13px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.small { margin: 8px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
</style>
