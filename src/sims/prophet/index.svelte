<script lang="ts">
	import { Sim, Player, Slider, Bars, Chart, Formula, M, Runner, tex, itex, clamp, int, mean, type Scale } from '#kit';
	import { BIKE_HOURLY_SOURCE } from '#data/bike-hourly.ts';
	import Track from '../../worlds/seasons/Track.svelte';
	import { DAY, DAYS, HOLIDAY, HOURS, WEEK, Y, lastWeek, miss, truth, when } from '../../worlds/seasons/series.ts';
	import Piece from './Piece.svelte';
	import { band, bare, fit, futures, gaps, noon, parts, roughness, table, trend, type Fit, type Parts, type Table } from './algo.ts';

	/* 8월 15일은 수요일이지만 일요일처럼 본다. 달력을 보고 사람이 알려 주는 것이다 */
	const kind = (d: number) => (d === HOLIDAY ? 6 : d % 7);
	/* 꺾이기 쉬운 정도. 원래 프로그램의 changepoint_prior_scale 과 같은 눈금이고 기본값은 0.05, 설명서가 권하는 범위는 0.001부터 0.5까지 */
	const EASY = [0.001, 0.0015, 0.002, 0.003, 0.005, 0.007, 0.01, 0.015, 0.02, 0.03, 0.05, 0.07, 0.1, 0.15, 0.2, 0.3, 0.5];
	const BASIC = 10, TOP = EASY.length - 1, FIRST = 17, START = 24, LAST = 35;
	/* ‘지금’을 8월 2일부터 20일까지 하루씩 옮겨 가며 낸 평균. tests/prophet.test.ts 가 다시 계산해 견준다 */
	const CURVE = {
		past: [49.7, 49.7, 46.2, 42, 38.9, 37.4, 36.4, 35.6, 35.2, 34.8, 33.8, 32.5, 30.8, 27.4, 24.7, 22.3, 20.6],
		next: [203.1, 203.1, 198.9, 185, 168.4, 159.4, 154.5, 156.4, 156.3, 157.5, 159.4, 161, 168.5, 182.9, 186.8, 202.5, 232],
		shake: [25.6, 25.6, 31.3, 33.6, 34.9, 38, 46.4, 67.4, 78.7, 90.3, 98.8, 108.6, 111.7, 149.9, 150.2, 149.8, 171]
	};

	/* 한 번 맞춘 것은 적어 두고 다시 쓴다 */
	const tables: Table[] = [], fits: Fit[][] = [];
	const learn = (days: number, i: number) => ((fits[days] ??= [])[i] ??= fit((tables[days] ??= table(Y, days, kind)), EASY[i]));
	const F = futures(7, 2000);

	let at = $state(BASIC), n = $state(START), goal = LAST;
	let on = $state({ day: true, week: true, holiday: true });

	const here = $derived(n * DAY), f = $derived(learn(n, at)), old = $derived([1, 2, 3].map((k) => learn(n - k, at)));
	const line = $derived(Float64Array.from({ length: n + 8 }, (_, d) => trend(f, d * DAY)));
	const past3 = $derived(old.map((q) => Float64Array.from({ length: n + 8 - q.days }, (_, d) => trend(q, (q.days + d) * DAY))));
	const dots = $derived(Float64Array.from({ length: DAYS }, (_, d) => bare(f, Y, d, kind)));
	const bends = $derived([...f.bend].map((by, j) => ({ d: j + 1, by: Math.abs(by) })).filter((b) => b.by >= 1));
	const gap = $derived(gaps(f, Y, kind)), wide = $derived(band(F, roughness(f), Math.sqrt(mean([...gap].map((v) => v * v)))));

	/* 지금부터 일주일, 한 시간마다의 네 조각과 그 합 */
	const bits = $derived(Array.from({ length: WEEK }, (_, h) => parts(f, here + h, kind)));
	const add = (p: Parts, holiday: boolean) => Math.max(0, p.trend + (on.day ? p.day : 0) + (on.week ? p.week : 0) + (holiday ? p.holiday : 0));
	const sum = $derived(bits.map((p) => add(p, on.holiday))), real = $derived(truth(here));
	const next = $derived(miss(sum, real)), copy = $derived(miss(lastWeek(here), real));

	/* 휴일 조각은 8월 15일에만 있다 */
	const inside = $derived(HOLIDAY >= n && HOLIDAY < n + 7);
	const that = $derived((holiday: boolean) => { const k = (HOLIDAY - n) * DAY; return miss(bits.slice(k, k + DAY).map((p) => add(p, holiday)), real.slice(k, k + DAY)); });

	const run: Runner = new Runner({
		rate: 1.5,
		step() { if (n >= LAST) return false; n++; if (n === goal) { goal = LAST; run.pause(); } return n < LAST; },
		reset() { n = START; goal = LAST; }
	});
	function move(h: number) { run.pause(); run.done = false; goal = LAST; n = clamp(Math.round(h / DAY), FIRST, LAST); }
	function set(day: number, i: number, holiday = true) { run.reset(); n = day; at = i; on = { day: true, week: true, holiday }; }

	const md = (h: number) => { const w = when(h); return `${w.month}월 ${w.day}일`; };
	const num = (v: number) => (v < -0.5 ? '−' : '') + int(Math.abs(v));
	const paren = (v: number) => (v < -0.5 ? `(−${int(-v)})` : int(Math.abs(v)));
	const goalDay = $derived(n + 6), mine = $derived(trend(f, noon(goalDay))), before = $derived(old.map((q) => trend(q, noon(goalDay))));
	const off = $derived([on.day ? '' : '하루', on.week ? '' : '요일', on.holiday ? '' : '휴일'].filter(Boolean));

	/* 식에 넣어 볼 시각. 8월 15일이 일주일 안에 있으면 그날, 없으면 첫날의 저녁 6시 */
	const eg = $derived((inside ? HOLIDAY : n) * DAY + 18);
	const egp = $derived.by(() => { const p = parts(f, eg, kind), r = Math.round; return [r(p.trend), on.day ? r(p.day) : 0, on.week ? r(p.week) : 0, on.holiday ? r(p.holiday) : 0]; });
	const NOTES = [{ from: HOLIDAY, to: HOLIDAY + 1, text: '광복절' }, { from: 38, to: 40, text: '태풍' }];
</script>

<Sim
	legend={[{ tone: 'ink', text: '실제로 빌린 수' }, { tone: 'model', text: '모델의 예측', mark: 'line' }, { tone: 'model', text: '지난 사흘 동안 한 예측', mark: 'dash' }, { tone: 'model', text: '예측의 폭 (80%)', mark: 'area' }, { tone: 'err', text: '빗나간 만큼', mark: 'area' }, { tone: 'hand', text: '지금 (끌어 옮기기)', mark: 'ring' }]}
	predict={{
		ask: '추세를 아주 쉽게 꺾이게 해 두면 파란 선이 지난 점을 바짝 따라갑니다. 이때 자료를 딱 하루치 더 보여 주면 일주일 뒤 예측은 얼마나 달라질까요?',
		options: ['거의 그대로다', '조금 달라진다', '내리막이 오르막으로 뒤집히기도 한다'],
		answer: 2,
		because: '앞날은 마지막 기울기로 곧게 이어 긋습니다. 8월 7일 하루를 더 보자 하루에 49회씩 내려가던 선이 32회씩 올라가는 선으로 바뀌었고, 8월 14일의 추세는 한 시간에 301회에서 1,132회로 뛰었습니다.',
		check: '해 보기의 첫 단추를 누르고, 어제까지 그은 점선과 오늘 그은 파란 선을 견주어 보세요.'
	}}
	tries={[
		{ title: '하루치 자료에 뒤집히는 예측', look: '꺾이기 쉬운 정도를 끝까지 올렸습니다. 지난 사흘 동안 한 예측은 모두 내리막인데, 8월 7일 하루를 더 본 지금의 예측은 가파른 오르막입니다. 예측의 폭도 부채처럼 벌어집니다. 슬라이더를 왼쪽으로 밀면 네 선이 한데 모입니다.', run: () => set(23, TOP) },
		{ title: '꺾인 자리가 옮겨 가는 것 보기', look: '처음에는 7월 19일에 크게 꺾였다고 합니다. 며칠 더 보면 그 동그라미가 작아지다 사라지고, 8월 2일과 3일이 꺾인 자리가 됩니다. 7월의 기록은 그대로인데 모델이 고른 자리만 바뀌었습니다.', run: () => { set(20, BASIC); goal = 29; run.play(); } },
		{ title: '휴일 조각 빼기', look: '맨 오른쪽의 광복절을 여느 수요일처럼 예측합니다. 쉬는 날이라 출퇴근 봉우리가 낮았으니 그날만 크게 빗나갑니다. ‘+ 휴일’ 스위치를 다시 켜면 두 선이 거의 겹칩니다.', run: () => set(START, BASIC, false) },
		{ title: '태풍이 오는 주를 예측하기', look: '8월 중순에 대여가 늘자 추세의 오르막이 가팔라졌고, 모델은 그 기울기를 일주일 내내 이어 갑니다. 23일부터 태풍 솔릭이 지나가 대여가 뚝 떨어졌는데, 태풍을 맡은 조각은 없습니다. 지난주 값을 그대로 쓴 예측이 오히려 덜 빗나갑니다.', run: () => set(LAST, BASIC) }
	]}
	change={{ from: 'arima', text: '어제 값에서 이어 가는 대신, 날짜를 따라 그은 선 하나에 되풀이되는 무늬와 휴일의 몫을 더합니다.' }}
	data={`${BIKE_HOURLY_SOURCE}. 월요일마다 큰비가 온 앞의 두 주는 빼고 7월 16일부터 썼습니다`}
	pre="식 옆의 그래프(‘지금’을 19번 옮겨 가며 낸 평균)"
>
	{#snippet intro()}
		<p>서울 공공자전거의 대여 기록에는 몇 주에 걸친 흐름, 출퇴근 시각의 봉우리, 한산한 주말이 한데 섞여 있습니다. 모델은 ‘지금’ 선의 왼쪽만 보고 이것들을 조각조각 나눈 뒤, 다시 더해 앞으로 일주일을 예측합니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap"><b>추세</b><span>한 시간 평균에서 무늬를 뺀 값 (회)</span><span class="end"><i></i>꺾인 자리 <b class="num">{bends.length}</b>곳</span></p>
		<Track from={0} to={HOURS} y={[200, 1700]} height={217} days label="그날의 한 시간 평균에서 무늬를 뺀 점과, 그 점에 맞춘 꺾은선 추세" yticks={[500, 1000, 1500]} now={here} onnow={move} min={FIRST * DAY} max={LAST * DAY} snap={DAY} tag={`지금 ${md(here)}`}
			areas={[{ x0: here, dx: DAY, lo: wide.map((w, k) => line[n + k] - w), hi: wide.map((w, k) => line[n + k] + w), tone: 'model', opacity: 0.17 }]}
			lines={[
				...past3.map((y, k) => ({ x0: old[k].days * DAY, dx: DAY, y, tone: 'model' as const, width: 1.6, dash: true, opacity: 0.8 })),
				{ x0: noon(n + 7), dx: DAY, y: dots.subarray(n + 7), tone: 'ink', dot: 3.6, loose: true, hollow: true, opacity: 0.35 },
				{ x0: noon(n), dx: DAY, y: dots.subarray(n, n + 7), tone: 'ink', dot: 3.8, loose: true, hollow: true },
				{ x0: noon(0), dx: DAY, y: dots.subarray(0, n), tone: 'ink', dot: 3.8, loose: true },
				{ x0: 0, dx: DAY, y: line, tone: 'model', width: 2.4 }
			]}>
			{#snippet children(s: Scale)}
				<!-- 아래 그림들이 이 일주일을 넓힌 것임을 보인다 -->
				<path class="zoom" d="M{s.x(here)},{s.b}L{s.x(here + WEEK)},{s.b}V{s.b + 24}L{s.r},{s.h + 30}H{s.l}L{s.x(here)},{s.b + 24}Z" />
				{#each bends as b (b.d)}<circle class="bend" cx={s.x(b.d * DAY)} cy={s.y(line[b.d])} r={3 + Math.min(4, b.by / 10)} />{/each}
			{/snippet}
		</Track>
		<p class="cap over"><span>지금부터 일주일, 한 시간마다 (회)</span></p>
		<Piece label="+ 하루" on={on.day} onchange={(v) => (on.day = v)} from={here} y={bits.map((p) => p.day)} say="하루 무늬. 날마다 같은 모양이 되풀이된다" height={44} />
		<Piece label="+ 요일" on={on.week} onchange={(v) => (on.week = v)} from={here} y={bits.map((p) => p.week)} say="요일 무늬. 평일에는 출퇴근 시각에 더하고 주말에는 뺀다" height={44} />
		<Piece label="+ 휴일" on={on.holiday} onchange={(v) => (on.holiday = v)} from={here} y={bits.map((p) => p.holiday)} say="휴일의 몫. 8월 15일 광복절에만 있다" height={44} />
		<Track from={here} to={here + WEEK} y={[0, 3200]} height={150} days title="= 합" label="지금부터 일주일의 실제 대여 수와 조각을 더한 예측" yticks={[0, 1000, 2000]}
			areas={[{ x0: here, lo: real, hi: sum, tone: 'err', opacity: 0.34 }]}
			lines={[{ x0: here, y: real, tone: 'ink', width: 1.5 }, { x0: here, y: sum, tone: 'model', width: 2.2 }]}>
			{#snippet children(s: Scale)}
				{#each NOTES as t (t.text)}{#if t.from * DAY < here + WEEK && t.to * DAY > here}<text class="day" x={(Math.max(s.l, s.x(t.from * DAY)) + Math.min(s.r, s.x(t.to * DAY))) / 2} y={s.t + 1} text-anchor="middle">{t.text}</text>{/if}{/each}
			{/snippet}
		</Track>
		<div class="miss">
			<p>한 시간에 평균<br /> 빗나간 만큼</p>
			<Bars items={[{ label: '이 방법', value: next }, { label: '지난주 값 그대로', value: copy, tone: 'ink3' }]} max={Math.max(400, next, copy)} f={(v) => `${int(v)}회`} label="지금부터 일주일 동안 한 시간에 평균 빗나간 만큼" labelWidth="7.4em" tone="err" />
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="추세가 꺾이기 쉬운 정도" bind:value={at} min={0} max={TOP} f={(i) => String(EASY[i])} ends={['잘 꺾이지 않는다', '쉽게 꺾인다']} />
		<Player {run} play="하루씩 보내기" step="하루" always />
	{/snippet}

	{#snippet now()}
		<p>{bends.length ? `추세가 ${bends.length}곳에서 꺾였습니다.` : '추세가 한 번도 꺾이지 않은 곧은 선입니다.'} 지난 점과 선 사이의 틈은 평균 <b class="num">{int(mean([...gap].map(Math.abs)))}</b>회입니다.</p>
		<p>{md(goalDay * DAY)}의 추세를 지금은 한 시간에 <b class="num">{num(mine)}</b>회로 봅니다. 지난 사흘 동안에는 <span class="num">{num(Math.min(...before))}</span>회에서 <span class="num">{num(Math.max(...before))}</span>회 사이로 보았습니다.</p>
		<p>
			{off.length ? `${off.join(', ')} 조각을 빼면 앞으로` : '앞으로'} 일주일은 한 시간에 평균 <b class="num">{int(next)}</b>회씩 빗나갑니다.
			{#if next < copy * 0.95}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)보다 낫습니다.
			{:else if next <= copy * 1.05}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)과 비슷합니다.
			{:else}지난주 값을 그대로 썼다면 <span class="num">{int(copy)}</span>회였습니다. 이 방법이 더 빗나갑니다.{/if}
		</p>
		{#if inside && on.day && on.week && !on.holiday}<p>8월 15일 하루만 보면 평균 <b class="num">{int(that(false))}</b>회 빗나갑니다. 휴일 조각을 더하면 <span class="num">{int(that(true))}</span>회입니다.</p>{/if}
	{/snippet}

	{#snippet how()}
		<p>대여 수를 네 조각의 합으로 봅니다. <b>추세</b>는 몇 주에 걸친 흐름입니다. <b>하루</b>와 <b>요일</b>은 출퇴근 봉우리나 한산한 주말처럼 되풀이되는 무늬이고, <b>휴일</b>은 사람이 표시한 날에만 붙는 몫입니다. 네 조각을 더한 값이 지난 기록에 가까워지도록 한꺼번에 맞춥니다.</p>
		<p>추세는 자정마다 꺾일 수 있는 선입니다. 마음대로 꺾게 두면 하루하루의 우연까지 따라가므로 꺾은 크기만큼 벌점을 매깁니다. <span class="k-hand">꺾이기 쉬운 정도</span>를 올리면 벌점이 가벼워집니다. 앞날은 마지막 기울기로 곧게 긋습니다. 파란 폭은 날마다의 출렁임에, 지난날처럼 또 꺾일 가능성을 더한 것입니다.</p>
		<p>꺾인 자리마다 무슨 일이 있었던 것은 아닙니다. 벌점을 아끼면서 점에 다가가려고 모델이 고른 자리입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\hat{y}(t)} = g(t) + s_{\text{하루}}(t) + s_{\text{요일}}(t) + h(t)`} say="시각 t의 예측은 추세 더하기 하루 무늬 더하기 요일 무늬 더하기 휴일의 몫">
			시각 <M t={itex`t`} say="티" />의 예측은 추세 <M t={itex`g`} say="지" />, 두 가지 무늬 <M t={itex`s`} say="에스" />, 휴일의 몫 <M t={itex`h`} say="에이치" />를 더한 값입니다.
		</Formula>
		<Formula html={tex`\model{\live{y}{1{,}148}} = \underset{\text{추세}}{\live{g}{969}} + \underset{\text{하루}}{\live{d}{1{,}028}} + \underset{\text{요일}}{\live{w}{353}} + \underset{\text{휴일}}{\live{h}{(-1{,}202)}}`} live={{ y: num(egp.reduce((a, v) => a + v, 0)), g: paren(egp[0]), d: paren(egp[1]), w: paren(egp[2]), h: paren(egp[3]) }} say="지금 화면의 숫자를 넣은 네 조각의 합">
			{md(eg)} 저녁 6시를 예측한 셈입니다. 실제로는 {int(Y[eg])}회 빌렸습니다.
		</Formula>
		<Formula html={tex`\sum_{t}\bigl(y_t-\model{\hat{y}_t}\bigr)^2 + \hand{\lambda}\sum_{j}\lvert\delta_j\rvert`} say="빗나간 만큼을 제곱해 더한 것에, 꺾인 크기를 더해 람다를 곱한 벌점을 얹은 값">
			모델은 이 값이 가장 작아지는 선을 찾습니다. 앞은 빗나간 만큼을 제곱해 더한 것, 뒤는 벌점입니다. <M t={itex`\delta_j`} say="델타 제이" />는 <M t={itex`j`} say="제이" />번째 자정에 기울기가 바뀐 크기이고, 꺾일 수 있는 자정은 지난 기록의 앞 80%에만 둡니다. 꺾이기 쉬운 정도를 올리면 <span class="k-hand">λ</span>(람다)가 작아집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="꺾이기 쉬운 정도에 따른 지난 틈, 앞으로의 틈, 하루마다 예측이 바뀌는 만큼" height={280} zero x={[0, TOP]} fx={(i) => String(EASY[Math.round(i)] ?? '')} xlabel="추세가 꺾이기 쉬운 정도" ylabel="평균 (한 시간에 몇 회)"
			series={[{ name: '지난 점과 추세의 틈', data: CURVE.past, tone: 'c1' }, { name: '앞으로 일주일의 틈', data: CURVE.next, tone: 'c2' }, { name: '하루 더 볼 때 일주일 뒤 예측이 바뀐 만큼', data: CURVE.shake, tone: 'c3' }]}
			vline={{ at, text: `지금 ${EASY[at]}` }} />
		<p class="small">‘지금’을 8월 2일부터 20일까지 하루씩 옮겨 가며 낸 평균입니다. 오른쪽으로 갈수록 지난 점에는 가까워지지만, 하루치 자료에 예측이 바뀌는 만큼도 커집니다. 앞날은 0.01 둘레에서 가장 덜 빗나갑니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>날씨처럼 조각에 넣지 않은 까닭은 모릅니다. 앞날의 추세도 마지막 기울기를 이은 것뿐이라, 흐름이 언제 바뀔지 알려 주지 못합니다. 원래 프로그램의 기본값인 0.05로 19번 예측해 보니 한 시간에 평균 195회 빗나가, 지난주 값을 그대로 쓴 예측(193회)과 비슷했습니다. 옅은 파란 폭에는 하루 값이 열에 여덟 번 들어와야 하는데 셋에 한 번꼴로만 들어왔습니다.</p>
		<p>여기서는 벌점을 준 최소제곱으로 답을 구합니다. 원래 프로그램은 같은 생각을 확률 모형으로 적고, 확률이 가장 커지는 값을 찾습니다. 하루와 요일의 무늬도 시각마다 값을 두지 않고 물결 몇 개를 겹쳐 그립니다. 휴일의 몫은 지난 휴일들을 보고 배우는데, 이 기록에는 광복절이 하루뿐이라 일요일의 무늬를 빌려 썼습니다. 더한 값이 0보다 작아지는 시각은 0으로 바꾸었는데, 원래 프로그램은 음수를 그대로 둡니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 페이스북의 테일러와 리섬은 예측 전문가가 드문 회사에서도 많은 예측을 쉽게 만들 수 있게 하려고 이 도구를 공개했습니다. 명절처럼 날짜가 고르지 않은 날의 영향도 사용자가 직접 넣을 수 있게 했습니다. 논문은 2018년 학술지에 실렸습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; margin: 0 0 2px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.cap b { color: var(--ink); }
	.cap > b { font-size: 15px; }
	.over { position: relative; justify-content: center; margin: 2px 0 3px; }
	.end { margin-left: auto; }
	.end i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border: 2px solid var(--model); border-radius: 50%; background: var(--paper); vertical-align: -1px; }
	.bend { fill: var(--paper); stroke: var(--model); stroke-width: 2; }
	.zoom { fill: var(--ink); fill-opacity: 0.05; pointer-events: none; }
	.day { font-size: 13px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.miss { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 24px; align-items: center; margin-top: 8px; }
	.miss p { margin: 0; font-size: 14px; font-weight: 550; line-height: 1.5; color: var(--ink2); }
	.small { margin: 8px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (max-width: 640px) { .miss { grid-template-columns: minmax(0, 1fr); } .miss br { display: none; } }
</style>
