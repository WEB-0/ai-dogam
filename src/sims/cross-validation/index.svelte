<script lang="ts">
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Player, Btn, Choice, Plot, Chart, Formula, Runner, tex, fmt, int, clamp, rng, mark, alpha, type Scale } from '#kit';
	import Rides from '../../worlds/bike/Rides.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, rides, TEMP } from '../../worlds/bike/days.ts';
	import { errors, fitCurves } from '../../worlds/bike/fit.ts';
	import { curve, misses } from '../../worlds/bike/draw.ts';
	import { average, bestOf, DEGREES, exams, HIDDEN, MINE, REST_OF_YEAR, TOP, WINTER, type Exam } from './algo.ts';

	const SEED = 4, MANY = 31, SLOW = 0.85, FAST = 9;
	const WORD: Record<number, string> = { 3: '세', 5: '다섯', 10: '열' };
	interface Mix { order: number[]; /** ‘조각 하나로 쟀을 때’에 쓰는 조각 */ one: number }

	let r = rng(SEED);
	const deal = () => r.shuffle(MINE.map((_, i) => i));

	let who = $state<'year' | 'winter'>('year');
	let K = $state(5);
	let deg = $state(3);
	let pick = $state(0); // 지금 시험에 쓰는 조각
	let seen = $state.raw<boolean[]>([true, false, false, false, false]);
	let last = $state(false); // 30일 모두로 다시 맞췄나
	let mixes = $state.raw<Mix[]>([{ order: deal(), one: 0 }]);
	let raining = false; // 여러 번 섞는 중

	const days = $derived(who === 'year' ? MINE : WINTER);
	const hidden = $derived(who === 'year' ? HIDDEN : REST_OF_YEAR);

	/* 한 번 계산한 표는 다시 쓴다 */
	const kept = new WeakMap<readonly number[], Map<string, Exam[]>>();
	function table(order: readonly number[], k: number): Exam[] {
		const by = kept.get(order) ?? kept.set(order, new Map()).get(order)!, key = who + k;
		return by.get(key) ?? by.set(key, exams(days, order, k)).get(key)!;
	}
	const now0 = $derived(mixes[mixes.length - 1]);
	const rows = $derived(table(now0.order, K));
	const full = $derived(seen.every(Boolean));
	const done = $derived(rows.filter((_, k) => seen[k]));
	const avg = $derived(average(done.map((e) => e.score)));
	const whole = $derived(fitCurves(days, TOP));
	const truth = $derived(errors(whole, hidden));
	const cur = $derived(rows[pick]);
	const winner = $derived(bestOf(avg));

	const run = new Runner({
		rate: SLOW,
		step() {
			if (raining) { shuffle(); if (mixes.length >= MANY) { run.pause(); queueMicrotask(hold); } return; }
			if (run.count === 0 && full) { seen = seen.map(() => false); last = false; }
			const next = seen.indexOf(false);
			if (next >= 0) { choose(next); return; }
			last = true;
			return false;
		},
		reset() { raining = false; run.rate = SLOW; who = 'year'; K = 5; deg = 3; r = rng(SEED); mixes = [{ order: deal(), one: 0 }]; seen = [true, false, false, false, false]; pick = 0; last = false; }
	});
	function hold() { run.pause(); run.count = 0; run.done = false; run.rate = SLOW; raining = false; }
	function choose(k: number) { pick = k; last = false; seen = seen.map((v, i) => v || i === k); mixes = [...mixes.slice(0, -1), { ...now0, one: k }]; }
	/** 새로 섞어서 모든 조각으로 시험한다. 점이 하나씩 쌓인다 */
	function shuffle() { mixes = [...mixes, { order: deal(), one: pick }]; seen = Array(K).fill(true); last = false; }
	function setK(k: number) { const all = full; hold(); K = k; pick = Math.min(pick, k - 1); last = false; seen = Array.from({ length: k }, (_, i) => all || i === pick); }
	function finish() { hold(); last = true; }

	/* 조각이나 차수를 바꾸면 곡선이 부드럽게 옮겨 간다 */
	const STEPS = 240, spot = (i: number) => TEMP[0] + ((TEMP[1] - TEMP[0]) * i) / STEPS;
	const line = $derived.by(() => { const c = last ? whole : cur.fit; return Array.from({ length: STEPS + 1 }, (_, i) => clamp(c.at(spot(i), deg), -2e5, 2e5)); });
	const shown = Tween.of(() => line, { duration: () => (prefersReducedMotion.current ? 0 : 260), easing: cubicOut });
	const bend = $derived.by(() => { const v = shown.current; return (t: number) => { const x = clamp(((t - TEMP[0]) / (TEMP[1] - TEMP[0])) * STEPS, 0, STEPS - 1e-6), i = Math.floor(x); return v[i] + (v[i + 1] - v[i]) * (x - i); }; });
	const testing = $derived(new Set(last ? [] : cur.test));

	function under(g: CanvasRenderingContext2D, s: Scale) {
		if (last) {
			misses(g, s, hidden, bend, alpha(s.c.err, 0.16), 1);
			if (full) for (const e of rows) curve(g, s, (t) => e.fit.at(t, deg), alpha(s.c.model, 0.3), 1.3);
		} else misses(g, s, cur.test, bend, s.c.err, 2.4);
		curve(g, s, bend, s.c.model, 2.8);
	}

	/* 섞을 때마다 잰 값. 한 줄은 조각 하나, 한 줄은 평균 */
	const WIDE = 15000, BIN = 300;
	const ones = $derived(mixes.map((m) => table(m.order, K)[Math.min(m.one, K - 1)].score[deg]));
	const means = $derived(mixes.slice(0, full ? undefined : -1).map((m) => average(table(m.order, K).map((e) => e.score))[deg]));
	function piles(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, mid = s.y(0.66), lane = (v: readonly number[], base: number, room: number, color: string, fresh: boolean) => {
			g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, base); g.lineTo(s.r, base); g.stroke();
			const at = v.map((x) => Math.floor(Math.min(x, WIDE - 1) / BIN)), high = Math.max(1, ...at.map((b) => at.filter((q) => q === b).length));
			const gap = Math.min(6.4, (room - 6) / high), n = new Map<number, number>();
			at.forEach((b, i) => {
				const k = n.get(b) ?? 0; n.set(b, k + 1);
				const now = fresh && i === v.length - 1;
				mark(g, s.x((b + 0.5) * BIN), base - 4 - k * gap, now ? 5 : 3.1, now ? color : alpha(color, 0.62), now ? c.paper : undefined);
			});
		};
		if (full) { g.strokeStyle = c.good; g.lineWidth = 2; g.beginPath(); const x = s.x(Math.min(WIDE, truth[deg])); g.moveTo(x, s.t); g.lineTo(x, s.b); g.stroke(); }
		lane(ones, mid, mid - s.t - 16, c.err, true);
		lane(means, s.b, s.b - mid - 18, c.err, full);
	}

	/* 표의 칸. 천 회 단위로, 자리가 모자라면 줄인다 */
	const th = (v: number) => (v >= 999500 ? '999+' : v >= 99950 ? int(v / 1000) : fmt(v / 1000, 1));
	const list = (a: readonly number[]) => [...new Set(a)].sort((p, q) => p - q).map((d) => d + '차').join(', ');
	const winners = $derived(done.map((e) => bestOf(e.score)));
	const easy = $derived(rows.reduce((b, e, k) => (e.score[deg] < rows[b].score[deg] ? k : b), 0));
	const size = $derived(30 / K);
	/* 그래프. 위 끝을 넘어서는 자리에서 선을 끊는다 */
	const HIGH = $derived(who === 'year' ? 13000 : 40000);
	function upTo(v: readonly number[]) {
		const out: [number, number][] = [];
		for (let d = 1; d <= 7; d++) {
			if (v[d] <= HIGH) { out.push([d, v[d]]); continue; }
			if (d > 1) out.push([d - 1 + (HIGH - v[d - 1]) / (v[d] - v[d - 1]), HIGH]);
			break;
		}
		return out;
	}
	const curveData = $derived(upTo(average(rows.map((e) => e.score))));
	const truthData = $derived(upTo(truth));
</script>

<Sim
	legend={last
		? [{ tone: 'ink', text: '배우는 날 30일' }, { tone: 'ink3', text: `나머지 ${hidden.length}일` }, { tone: 'model', text: '30일 모두로 맞춘 곡선', mark: 'line' }, { tone: 'err', text: '틀린 만큼', mark: 'line' }]
		: [{ tone: 'ink', text: `배우는 날 ${30 - size}일` }, { tone: 'hand', text: `시험하는 날 ${size}일` }, { tone: 'model', text: '배우는 날에 맞춘 곡선', mark: 'line' }, { tone: 'err', text: '틀린 만큼', mark: 'line' }]}
	change={{ from: 'polynomial', text: '처음 보는 339일이 없어도, 가진 날을 조금씩 떼어 시험지로 씁니다.' }}
	predict={{
		ask: '30일을 다섯 조각으로 나누고, 한 조각씩 떼어 3차 곡선을 다섯 번 시험합니다. 가장 많이 틀린 시험은 가장 적게 틀린 시험의 몇 배나 틀릴까요?',
		options: ['거의 같다', '1.5배쯤', '세 배가 넘는다'],
		answer: 2,
		because: '적게는 2,900회, 많게는 1만 회 틀립니다. 조각 4에는 비가 35mm 넘게 온 날이 들어 있는데, 기온만 보는 곡선은 이날을 2만 2천 회나 틀립니다. 조각 하나만 보면 곡선의 실력인지 뽑힌 날의 운인지 가릴 수 없습니다.',
		check: '‘돌아가며 시험하기’를 누르고 3차 칸의 숫자를 위아래로 견주어 보세요.'
	}}
	tries={[
		{ title: '조각 1만 믿고 8차로 정하기', look: '조각 1에서는 8차가 4,700회로 1등입니다. 그런데 30일 모두로 8차 곡선을 맞춰 나머지 322일을 맞히면 2만 8천 회나 틀립니다.', run: () => { run.reset(); deg = 8; last = true; } },
		{ title: '서른 번 다시 섞기', look: '섞을 때마다 점이 두 줄에 하나씩 쌓입니다. 조각 하나로 잰 점은 넓게 흩어지고, 다섯 조각의 평균은 초록 선 근처에 모입니다.', run: () => { run.reset(); raining = true; run.rate = FAST; run.play(); } },
		{ title: '겨울 30일만 가지고 재기', look: '12월에서 2월 사이의 30일로 잰 1차의 평균은 1,600회로 아주 좋아 보입니다. 하지만 봄, 여름, 가을까지 맞히면 1만 2천 회 틀립니다. 가진 날과 닮은 날의 실력만 알 수 있습니다.', run: () => { run.reset(); who = 'winter'; deg = 1; seen = Array(5).fill(true); last = true; } }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>선을 얼마나 구부릴지(차수) 정하려면 처음 보는 날로 채점해야 합니다. 그런데 가진 기록이 30일뿐이라면 그 안에서 시험지를 떼어 내야 합니다. 하필 쉬운 날만 떼어 냈다면 점수를 믿을 수 있을까요?</p>
	{/snippet}

	{#snippet stage()}
		<Duo ratio={0.64}>
			{#snippet main()}
				<Rides {days} rest={last ? hidden : []} {under} aspect={1.05} maxHeight={K === 10 ? 470 : 420} look={(i) => (testing.has(days[i]) ? { tone: 'hand', r: 6 } : undefined)} label={last ? `30일 모두로 맞춘 ${deg}차 곡선과 나머지 날들` : `조각 ${pick + 1}을 빼고 맞춘 ${deg}차 곡선과 시험하는 날들`} />
			{/snippet}
			{#snippet side()}
				<p class="cap">{#if last}30일을 모두 배웠습니다. <span class="k-hand">맨 아랫줄</span>은 나머지 {hidden.length}일에서 하루에 틀린 정도입니다.{:else}{size}일씩 {WORD[K]} 조각입니다. 줄마다 <span class="k-hand">주황 조각</span>을 빼고 배운 다음, 뺀 조각에서 하루에 얼마나 틀리는지 잽니다. <span class="k-good">초록 칸</span>이 그 줄에서 가장 덜 틀린 차수입니다.{/if}</p>
				<div class="sheet" style:--n={DEGREES.length}>
					<div class="row head"><span>단위: 천 회</span>{#each DEGREES as d (d)}<button type="button" class={{ on: d === deg }} aria-pressed={d === deg} onclick={() => { hold(); deg = d; }}>{d}차</button>{/each}</div>
					{#each rows as e, k (k)}
						<button type="button" class={['row', 'fold', { on: k === pick && !last, tight: K === 10 }]} aria-pressed={k === pick && !last} onclick={() => { hold(); choose(k); }}>
							<span class="bar"><b><span class="vh">조각 </span>{k + 1}</b>{#each rows as _, j (j)}<i class={{ test: j === k }}></i>{/each}</span>
							{#each DEGREES as d (d)}<span class={['v num', { best: seen[k] && d === bestOf(e.score), col: d === deg }]}>{seen[k] ? th(e.score[d]) : ''}</span>{/each}
						</button>
					{/each}
					<div class="row mean"><span>평균{full ? '' : ` (${done.length}조각)`}</span>{#each DEGREES as d (d)}<span class={['v num', { best: full && d === winner, col: d === deg }]}>{th(avg[d])}</span>{/each}</div>
					<button type="button" class={['row', 'fold', { on: last }]} aria-pressed={last} disabled={!full && !last} onclick={finish}>
						<span class="bar"><b></b>{#each rows as _, j (j)}<i></i>{/each}</span>
						{#if last}{#each DEGREES as d (d)}<span class={['v num', { col: d === deg }]}>{th(truth[d])}</span>{/each}
						{:else}<span class="ask">30일 모두로 다시 맞추기</span>{/if}
					</button>
				</div>
				<Plot x={[0, WIDE]} y={[0, 1]} axes="x" xticks={[0, 5000, 10000]} fx={(v) => ['0', '5천', '1만'][v / 5000]} xlabel="{deg}차가 하루에 틀린 정도 (회)" aspect={1.7} maxHeight={168} label="섞을 때마다 잰 값. 조각 하나로 잰 것과 평균" draw={piles}>
					{#snippet children(s)}
						<text class="lane" x={s.l + 2} y={s.t + 6}>조각 하나로 쟀을 때</text>
						<text class="lane" x={s.l + 2} y={s.y(0.66) + 17}>{WORD[K]} 조각의 평균</text>
						{#if [...ones, ...means].some((v) => v >= WIDE)}<text class="lane" x={s.r} y={s.b + 18} text-anchor="end">1만 5천 넘음</text>{/if}
						{#if full}<text class="lane good" x={Math.min(s.x(truth[deg]), s.r) + (truth[deg] > 9000 ? -6 : 6)} y={s.y(0.66) + 17} text-anchor={truth[deg] > 9000 ? 'end' : 'start'}>나머지 {hidden.length}일에서</text>{/if}
					{/snippet}
				</Plot>
			{/snippet}
		</Duo>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="돌아가며 시험하기" step={false} always />
		<Btn onclick={() => { hold(); shuffle(); }}>날을 다시 섞기</Btn>
		<Choice label="몇 조각으로 나눌까" value={K} options={[3, 5, 10]} onchange={setK} />
	{/snippet}

	{#snippet now()}
		{#if last}
			<p>30일을 모두 써서 {deg}차 {deg === 1 ? '선' : '곡선'}을 다시 맞췄습니다. 나머지 {hidden.length}일을 맞혀 보니 하루에 <b class="num">{rides(truth[deg])}</b>쯤 틀립니다.</p>
			{#if who === 'winter'}
				<p>겨울 안에서 돌아가며 잰 평균은 {rides(avg[deg])}였습니다. 배운 적 없는 더운 날의 실력은 이 평균에 들어 있지 않습니다.</p>
			{:else if !full}
				<p>조각 {pick + 1}에서 잰 값은 {rides(cur.score[deg])}였습니다. 하필 잘 맞는 여섯 날이 시험에 나왔던 것입니다.</p>
			{:else}
				<p>교차 검증의 평균 {rides(avg[deg])}{deg <= 5 ? '와 비슷합니다' : '보다도 나쁩니다'}. 시험에 쓴 옅은 곡선 {K}개는 재는 데만 쓰고 버립니다.</p>
			{/if}
		{:else if mixes.length > 5}
			<p>날을 {mixes.length}번 섞어 {deg}차를 쟀습니다. 조각 하나로 잰 값은 <b class="num">{rides(Math.min(...ones))}</b>에서 <b class="num">{rides(Math.max(...ones))}</b>까지 흩어졌습니다.</p>
			<p>{WORD[K]} 조각의 평균은 {rides(Math.min(...means))}에서 {rides(Math.max(...means))} 사이입니다.</p>
		{:else if full}
			<p>{winners.every((d) => d === winners[0]) ? `조각마다 1등이 모두 ${winners[0]}차입니다.` : `조각마다 1등이 ${list(winners)}로 엇갈립니다.`} 평균을 내면 <b class="num">{winner}차</b>가 {rides(avg[winner])}로 가장 덜 틀립니다.</p>
			<p>{deg}차가 조각 {easy + 1}에서는 {rides(rows[easy].score[deg])}만 틀렸지만, 바로 그 곡선으로 나머지 {hidden.length}일을 맞히면 {rides(errors(rows[easy].fit, hidden)[deg])}쯤 틀립니다.</p>
		{:else}
			<p>조각 {pick + 1}의 {cur.test.length}일을 떼어 놓고 나머지 {cur.learn.length}일로 배웠습니다. 떼어 둔 날을 맞혀 보니 {deg}차 {deg === 1 ? '선' : '곡선'}은 하루에 <b class="num">{rides(cur.score[deg])}</b>쯤 틀립니다.</p>
			<p>이 조각만 보면 <b class="num">{bestOf(cur.score)}차</b>가 {rides(cur.score[bestOf(cur.score)])}로 1등입니다. {done.length === 1 ? '다른 조각으로 시험해도 그럴까요?' : `지금까지 1등은 ${list(winners)}입니다.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>30일을 섞어 같은 크기의 조각으로 나눕니다. 한 조각을 시험지로 떼어 놓고 나머지로 곡선을 맞춘 다음, 떼어 둔 조각에서 얼마나 틀리는지 잽니다. 시험 조각을 바꿔 가며 되풀이하면 모든 날이 꼭 한 번씩 시험에 나옵니다. 잰 값의 평균이 그 차수의 성적입니다. 조각이 K개면 <b>K겹 교차 검증</b>이라고 합니다.</p>
		<p>이렇게 재는 것은 ‘3차로 맞추는 방법’의 실력입니다. 점수가 가장 좋았던 곡선을 골라 쓰는 방법으로 오해하기 쉬운데, 시험에 쓴 곡선들은 버립니다. 보통은 고른 차수로 30일을 모두 써서 다시 맞춘 곡선을 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`E_{\hand{\live{k}{1}}}=\sqrt{\frac{1}{n}\sum_{i\,\in\,\hand{\text{조각 }\live{k2}{1}}}\left(y_i-\model{\hat y_i}\right)^2}=\err{\live{e}{0}}`} live={{ k: pick + 1, k2: pick + 1, e: int(cur.score[deg]) }} say="조각 하나에서 틀린 정도는, 그 조각에 든 날마다 실제에서 답을 뺀 값을 제곱해 평균 내고 제곱근을 씌운 값">
			<span class="k-hand">조각 {pick + 1}</span>에 든 {cur.test.length}일에서만 잰 값입니다. <span class="k-model">ŷ</span>은 이 조각을 보지 않고 배운 {deg}차 {deg === 1 ? '선' : '곡선'}의 답입니다.
		</Formula>
		<Formula html={tex`\text{평균}=\frac{1}{K}\left(E_1+E_2+\cdots+E_K\right)=\live{m}{0}`} live={{ m: int(avg[deg]) }} say="평균은 조각마다 틀린 정도를 모두 더해 조각의 수 K로 나눈 값">
			{full ? `지금은 K가 ${K}입니다. 조각마다 잰 값을 모두 더해 ${K}${K === 5 ? '로' : '으로'} 나눴습니다.` : `아직 ${done.length}조각만 쟀으므로 지금 숫자는 ${done.length}조각의 평균입니다.`}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="차수에 따른 교차 검증 평균과 나머지 날에서 틀린 정도" series={[{ name: '교차 검증 평균', data: curveData, tone: 'ink' }, { name: `나머지 ${hidden.length}일`, data: truthData, tone: 'good', dash: true }]} height={240} x={[1, 7]} y={[who === 'year' ? 5000 : 0, HIGH]} fx={(v) => v + '차'} fy={(v) => rides(v, '')} xlabel="차수" ylabel="하루에 틀린 정도 (회)" />
		<p class="cap2">{who === 'year' ? '가진 30일만으로 그린 검은 선이 나머지 322일로 잰 초록 선처럼 3차 근처에서 가장 낮습니다. 처음 보는 날이 없어도 알맞은 차수를 찾은 것입니다.' : '1차에서 3차까지 보면, 겨울 안에서 잰 검은 선은 바닥에 붙어 있는데 다른 계절까지 넣어 잰 초록 선은 1만 회를 훌쩍 넘습니다.'}</p>
	{/snippet}

	{#snippet limit()}
		<p>가진 날과 비슷한 날에서의 실력만 알려 줍니다. 겨울 기록만 있으면 여름에 얼마나 틀릴지는 아무리 나누어도 알 수 없습니다.</p>
		<p>K조각이면 K번 배워야 합니다. 한 번 배우는 데 며칠씩 걸리는 큰 모델은 이렇게 되풀이하기 어려워서 시험용 자료를 한 번만 떼어 두기도 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>자료를 나누어 한쪽으로 맞추고 다른 쪽으로 확인하는 방법은 1931년 라슨의 교육 연구에서 이미 쓰였습니다. 1974년 스톤이 이를 모델을 고르고 평가하는 일반적인 방법으로 정리했고, 1975년 가이서도 따로 비슷한 방법을 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { margin: 0 0 8px; font-size: 14px; line-height: 1.55; color: var(--ink2); }
	.cap2 { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	.sheet { display: grid; margin-bottom: 6px; font-size: 14px; }
	.row { display: grid; grid-template-columns: minmax(80px, 1fr) repeat(var(--n), minmax(38px, 0.42fr)); align-items: center; width: 100%; min-height: 27px; padding: 0; border: 0; background: none; text-align: left; line-height: 1.3; }
	.head > span { font-size: 13px; color: var(--ink2); }
	.head button { min-height: 28px; padding: 0; border: 0; border-bottom: 2px solid transparent; background: none; font-size: 14px; font-weight: 550; text-align: right; padding-right: 5px; cursor: pointer; }
	.head button:hover { color: var(--hand-ink); }
	.head button.on { color: var(--hand-ink); border-color: var(--hand); }
	.fold { border-top: 1px solid var(--rule); cursor: pointer; }
	.fold:hover:not(:disabled) { background: var(--paper2); }
	.fold:disabled { cursor: default; }
	.fold.on { background: var(--hand-wash); }
	.tight { min-height: 24px; }
	.bar { display: flex; align-items: center; gap: 2px; padding: 0 10px 0 0; }
	.bar b { flex: none; width: 15px; margin-right: 3px; font-size: 12px; font-weight: 550; line-height: 1; text-align: right; color: var(--ink2); }
	.on .bar b { color: var(--ink); }
	.bar i { flex: 1; height: 12px; background: var(--rule2); }
	.on .bar i { background: var(--ink); }
	.bar i.test { background: var(--hand); opacity: 0.5; }
	.on .bar i.test { opacity: 1; }
	.v { text-align: right; padding: 3px 5px 3px 0; color: var(--ink2); }
	.v.col { color: var(--ink); font-weight: 600; }
	.v.best { background: var(--good-wash); }
	.mean { border-top: 1.5px solid var(--ink); font-weight: 600; }
	.mean .v { color: var(--ink); }
	.ask { grid-column: 2 / -1; text-align: right; padding-right: 5px; font-weight: 550; }
	.ask { color: var(--hand-ink); }
	.fold:disabled .ask { color: var(--ink3); font-weight: 450; }
	.lane { font-size: 13px; font-weight: 550; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.good { fill: var(--good-ink); }
	@media (max-width: 699px) { .row, .head button { min-height: 38px; } .tight { min-height: 34px; } .bar i { height: 14px; } }
</style>
