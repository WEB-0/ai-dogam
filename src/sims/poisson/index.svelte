<script lang="ts">
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { Sim, Player, Choice, Handle, Plot, Formula, Runner, tex, fmt, int, pct, clamp, mean as avg, range, mark, alpha, type Scale } from '#kit';
	import Rides from '../../worlds/bike/Rides.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_OPEN, BIKE_SOURCE, COUNT, rides, TEMP, type Ride } from '../../worlds/bike/days.ts';
	import { curve, inside } from '../../worlds/bike/draw.ts';
	import { HOURS, likelihood, lineModel, poissonModel, type Counter } from './algo.ts';

	type Which = 'line' | 'pois';
	type Data = 'hour' | 'day';
	/* 한 시간의 대수는 −5에서 13까지, 하루의 대여 수는 앞의 네 편과 같은 범위 */
	const LOW = -5, HIGH = 13, FROM = -15, TO = 33, START = -8;
	const SETS: Record<Data, { days: readonly Ride[]; line: Counter; pois: Counter }> = {
		hour: { days: HOURS, line: lineModel(HOURS), pois: poissonModel(HOURS) },
		day: { days: BIKE_OPEN, line: lineModel(BIKE_OPEN), pois: poissonModel(BIKE_OPEN) }
	};
	const LIKE = { line: likelihood(SETS.hour.line, HOURS), pois: likelihood(SETS.hour.pois, HOURS) };

	let which = $state<Which>('line');
	let kind = $state<Data>('hour');
	let at = $state(START); // 고른 기온

	const run = new Runner({
		rate: 9,
		step() { at = at >= TO ? FROM : at + 1; return at < TO; },
		reset() { which = 'line'; kind = 'hour'; at = START; }
	});
	function hold() { run.pause(); run.count = 0; run.done = false; }
	function move(x: number) { hold(); at = clamp(Math.round(x), FROM, TO); }
	function set(w: Which, d: Data, t: number) { hold(); which = w; kind = d; at = t; }

	const set0 = $derived(SETS[kind]);
	const model = $derived(set0[which]);
	const m = $derived(model.mean(at));
	const sd = $derived(model.spread(at));
	const small = $derived(kind === 'hour');
	const ROWS = range(HIGH - LOW + 1).map((i) => LOW + i);
	/** 0보다 작은 수에 준 확률 */
	const minus = $derived(which === 'line' && small ? model.chance(at, -60, -1) : 0);
	const top = $derived.by(() => { let best = 0; for (const k of ROWS) if (model.chance(at, k) > model.chance(at, best)) best = k; return best; });
	const deg = (t: number) => (t < 0 ? `영하 ${-t}도` : `${t}도`);
	const cars = (v: number) => fmt(v, 1) + '대';
	/** 하루 대여 수의 폭. 천 회가 안 되면 10회 단위까지 적는다 */
	const gap = (v: number) => (v < 1000 ? int(Math.round(v / 10) * 10) + '회' : rides(v));

	/* 방법을 바꾸면 직선이 곡선으로 휘고 막대도 함께 자란다 (0 직선, 1 포아송) */
	const turn = Tween.of(() => (which === 'pois' ? 1 : 0), { duration: () => (prefersReducedMotion.current ? 0 : 320), easing: cubicOut });
	const mix = (a: number, b: number) => a + (b - a) * turn.current;
	const meanAt = $derived((t: number) => mix(set0.line.mean(t), set0.pois.mean(t)));
	const spreadAt = $derived((t: number) => mix(set0.line.spread(t), set0.pois.spread(t)));
	const chanceAt = $derived((t: number, k: number) => {
		const u = turn.current;
		return (u < 1 ? (1 - u) * set0.line.chance(t, k) : 0) + (u > 0 ? u * set0.pois.chance(t, k) : 0);
	});
	const p = $derived(ROWS.map((k) => chanceAt(at, k)));
	/** 고른 기온과 1.5도 안쪽인 실제 날들 */
	const close = $derived(BIKE_OPEN.filter((d) => Math.abs(d.temp - at) <= 1.5));
	const off = $derived(close.length ? Math.sqrt(avg(close.map((d) => (d.count - SETS.day.pois.mean(d.temp)) ** 2))) : 0);

	/* 확률이 클수록 짙게. 한 시간의 대수는 칸 하나가 개수 하나 */
	function under(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, chance = chanceAt, mean = meanAt, spread = spreadAt;
		inside(g, s, () => {
			g.fillStyle = alpha(c.err, 0.05); g.fillRect(s.l, s.y(small ? -0.5 : 0), s.r - s.l, s.b - s.y(small ? -0.5 : 0));
			if (small) {
				for (let x = s.l; x < s.r; x += 3) {
					const t = s.ix(x + 1.5);
					for (const k of ROWS) {
						const q = chance(t, k);
						if (q < 0.004) continue;
						const y0 = Math.round(s.y(k + 0.5)), y1 = Math.round(s.y(k - 0.5));
						g.fillStyle = alpha(k < 0 ? c.err : c.model, 0.72 * q ** 0.6);
						g.fillRect(x, y0, 3, y1 - y0 - 1);
					}
				}
				return;
			}
			/* 하루의 대여 수: 절반, 열에 여덟, 스물에 열아홉이 들어가는 띠 */
			for (const z of [1.96, 1.28, 0.67]) {
				g.fillStyle = alpha(c.model, 0.17);
				g.beginPath();
				for (let x = s.l; x <= s.r; x += 3) { const t = s.ix(x), y = s.y(mean(t) + z * spread(t)); if (x === s.l) g.moveTo(x, y); else g.lineTo(x, y); }
				for (let x = s.r; x >= s.l; x -= 3) { const t = s.ix(x); g.lineTo(x, s.y(mean(t) - z * spread(t))); }
				g.closePath(); g.fill();
			}
		});
		if (which === 'pois') curve(g, s, (t) => set0.line.mean(t), c.ink3, 1.6, [6, 5]);
		curve(g, s, mean, c.model, 2.8);
	}
	/* 고른 기온에서 예측이 위아래로 흩어지는 폭 */
	function over(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, x = s.x(at), a = s.y(meanAt(at) + spreadAt(at)), b = s.y(meanAt(at) - spreadAt(at));
		for (const [w, color] of [[8, c.paper], [4, c.model]] as const) {
			g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'butt'; g.beginPath();
			g.moveTo(x, a - (w - 4) / 2); g.lineTo(x, b + (w - 4) / 2);
			if (b - a > 6) for (const y of [a, b]) { g.moveTo(x - 7 - (w - 4) / 2, y); g.lineTo(x + 7 + (w - 4) / 2, y); }
			g.stroke();
		}
		mark(g, x, s.y(meanAt(at)), 6, c.model, c.paper);
	}
	/* 고른 기온에서 개수마다의 확률 */
	function slice(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.fillStyle = alpha(c.err, 0.05); g.fillRect(s.l, s.y(small ? -0.5 : 0), s.r - s.l, s.b - s.y(small ? -0.5 : 0));
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, s.t); g.lineTo(s.l, s.b); g.stroke();
		if (small) {
			ROWS.forEach((k, i) => { const y0 = Math.round(s.y(k + 0.5)), y1 = Math.round(s.y(k - 0.5)), wide = s.x(p[i]) - s.l; if (wide > 0.5) { g.fillStyle = k < 0 ? c.err : c.model; g.fillRect(s.l, y0 + 1, wide, y1 - y0 - 3); } });
			return;
		}
		/* 하루의 대여 수는 값이 촘촘하므로 봉우리로 그리고, 가까운 기온의 실제 날을 점으로 찍는다 */
		const mean = meanAt(at), spread = spreadAt(at);
		g.fillStyle = alpha(c.model, 0.55); g.beginPath(); g.moveTo(s.l, s.b);
		for (let y = s.b; y >= s.t; y -= 0.5) g.lineTo(s.l + Math.exp(-0.5 * ((s.iy(y) - mean) / spread) ** 2) * (s.r - s.l) * 0.62, y);
		g.lineTo(s.l, s.t); g.closePath(); g.fill();
		const wide = (s.r - s.l) * 0.2;
		close.forEach((d, i) => mark(g, s.l + (s.r - s.l) * 0.74 + ((i * 0.618) % 1) * wide, s.y(d.count), 3.6, c.ink, c.paper));
	}

	/* 평균과 흩어진 폭: 기온이 비슷한 것끼리 다섯 무리 */
	const GROUPS: Record<Data, (readonly [number, number])[]> = { hour: groups('hour'), day: groups('day') };
	function groups(d: Data) {
		const S = SETS[d], sorted = [...S.days].sort((a, b) => a.temp - b.temp), n = sorted.length;
		return range(5).map((i) => { const part = sorted.slice(Math.round((i * n) / 5), Math.round(((i + 1) * n) / 5)); return [avg(part.map((v) => S.pois.mean(v.temp))), Math.sqrt(avg(part.map((v) => (v.count - S.pois.mean(v.temp)) ** 2)))] as const; });
	}
	function fan(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(s.l, s.y(set0.line.spread(0))); g.lineTo(s.r, s.y(set0.line.spread(0))); g.stroke(); g.setLineDash([]);
		g.strokeStyle = c.model; g.lineWidth = 2.5; g.beginPath(); for (let x = s.l; x <= s.r; x += 2) g.lineTo(x, s.y(Math.sqrt(Math.max(0, s.ix(x))))); g.stroke();
		for (const [a, b] of GROUPS[kind]) mark(g, s.x(a), s.y(b), 5.5, c.ink, c.paper);
	}
	const P = $derived(SETS[kind].pois);
	const mu = $derived(P.mean(at));
</script>

<Sim
	legend={[
		{ tone: 'ink', text: small ? '한 시간 (지어낸 자료)' : '하루 (실제 기록)' }, { tone: 'model', text: '예측', mark: 'line' },
		{ tone: 'model', text: small ? '그 대수가 나올 확률' : '예측이 흩어진다고 보는 띠', mark: 'area' },
		which === 'pois' ? { tone: 'ink3', text: '직선의 예측', mark: 'dash' } : small ? { tone: 'err', text: '0보다 작은 수에 준 확률', mark: 'area' } : { tone: 'err', text: '0보다 작은 수', mark: 'area' }
	]}
	change={{ from: 'linear-regression', text: '같은 수를 더해 가는 직선 대신 같은 배로 커지는 곡선을 써서, 답이 0 아래로 내려가지 않습니다. 0대, 1대, 2대가 나올 확률도 하나하나 답합니다.' }}
	predict={{
		ask: '한 시간에 평균 7대를 빌려 가는 따뜻한 날이 있습니다. 어느 한 시간에 딱 7대를 빌려 갈 확률은 얼마나 될까요?',
		options: ['절반이 넘는다', '세 번에 한 번쯤', '일곱 번에 한 번쯤'],
		answer: 2,
		because: '평균이 7대여도 5대나 9대인 시간이 흔합니다. 포아송분포에서 딱 7대일 확률은 15%이고, 4대 이하일 확률도 17%나 됩니다.',
		check: '‘포아송’을 고르고 주황 손잡이를 30도로 끌어 7대의 막대를 보세요.'
	}}
	tries={[
		{ title: '영하 12도에서 포아송에게 묻기', look: '한 대도 안 빌려 갈 확률이 82%, 한 대가 16%라고 답합니다. ‘직선’으로 바꾸면 같은 자리에서 −1.4대라고 답합니다.', run: () => set('pois', 'hour', -12) },
		{ title: '30도로 옮기기', look: '영하 12도에서는 0대와 1대에 몰려 있던 막대가 위아래로 넓게 퍼집니다. ‘직선’은 추울 때나 더울 때나 퍼지는 폭이 같습니다.', run: () => set('pois', 'hour', 30) },
		{ title: '서울 전체의 하루 대여 수에 쓰기', look: '실제 기록 352일입니다. 포아송은 20도인 날의 대여 수가 예측에서 150회쯤만 벗어난다고 보지만, 실제 날들은 훨씬 넓게 흩어져 있습니다. 이 자료는 폭을 자료에서 재는 직선이 더 잘 설명합니다.', run: () => set('pois', 'day', 20) }
	]}
	data="기온과 하루 대여 수는 {BIKE_SOURCE}. 한 시간의 대수는 규칙을 정해 놓고 뽑은 지어낸 자료"
>
	{#snippet intro()}
		<p>작은 대여소 한 곳에서 한 시간에 자전거를 몇 대 빌려 가는지 맞힙니다. 추울 때는 한 대도 안 나가는 시간이 많습니다. 기온은 실제 기록이고, 대수는 규칙을 정해 놓고 뽑은 지어낸 자료입니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo ratio={0.52}>
			{#snippet main()}
				<Rides days={set0.days} r={small ? 4.5 : 3} {under} {over} yr={small ? [LOW - 0.5, HIGH + 0.5] : COUNT} yticks={small ? [-4, 0, 4, 8, 12] : undefined} xlabel={small ? '기온 (℃)' : undefined} ylabel={small ? '한 시간에 빌려 간 대수' : undefined} aspect={1.25} maxHeight={410} onpress={(q) => move(q.x)} label="기온에 따라 빌려 간 자전거 수와 {which === 'line' ? '직선' : '포아송 곡선'}">
					{#snippet children(s)}
						<text class="none" x={at > 12 ? s.l + 8 : s.r - 6} y={s.b - 9} text-anchor={at > 12 ? 'start' : 'end'}>0보다 작은 수는 나올 수 없다</text>
						<line class="cut" x1={s.x(at)} x2={s.x(at)} y1={s.t} y2={s.b} />
						<Handle {s} x={at} y={s.yd[1]} axis="x" bx={[FROM, TO]} label="확률을 볼 기온" onmove={(q) => move(q.x)} />
						<text class="here" x={s.x(at) + (at > 20 ? -16 : 16)} y={s.t + 5} text-anchor={at > 20 ? 'end' : 'start'}>{at < 0 ? '−' + -at : at}℃</text>
						<text class="wide" x={s.x(at) + (at > -10 ? -13 : 13)} y={s.y(meanAt(at) + spreadAt(at)) - 4} text-anchor={at > -10 ? 'end' : 'start'}>±{small ? cars(sd) : gap(sd)}</text>
					{/snippet}
				</Rides>
			{/snippet}
			{#snippet side()}
				<Plot x={[0, small ? 0.92 : 1]} y={small ? [LOW - 0.5, HIGH + 0.5] : COUNT} yticks={small ? [-4, 0, 4, 8, 12] : undefined} fy={(v) => (small ? String(v).replace('-', '−') : v === 0 ? '0' : v / 10000 + '만')} xticks={small ? [0, 0.25, 0.5, 0.75] : []} fx={(v) => pct(v)} xlabel={small ? '확률' : '봉우리는 예측, 점은 가까운 기온의 실제 날'} ylabel="{deg(at)}인 {small ? '한 시간의 대수' : '하루의 대여 수'}" aspect={0.6} maxHeight={410} label="{deg(at)}에서 개수마다의 확률" draw={slice}>
					{#snippet children(s)}
						{#if small}
							{#each ROWS as k, i (k)}{#if k >= 0 && p[i] >= 0.095}<text class={['pct', { in: p[i] > 0.7 }]} x={s.x(p[i]) + (p[i] > 0.7 ? -7 : 6)} y={s.y(k) + 4.5} text-anchor={p[i] > 0.7 ? 'end' : 'start'}>{k}대 {pct(p[i])}</text>{/if}{/each}
							{#if minus >= 0.005}<text class="bad" x={s.r} y={s.b - 9} text-anchor="end">0보다 작은 수 {pct(minus)}</text>{/if}
						{/if}
					{/snippet}
				</Plot>
			{/snippet}
		</Duo>
	{/snippet}

	{#snippet controls()}
		<Choice label="맞히는 방법" hideLabel bind:value={which} options={[{ value: 'line', label: '직선' }, { value: 'pois', label: '포아송' }]} onchange={hold} />
		<Player {run} play="기온 올려 보기" step={false} always />
		<Choice label="자료" hideLabel bind:value={kind} options={[{ value: 'hour', label: '대여소 한 곳, 한 시간' }, { value: 'day', label: '서울 전체, 하루' }]} onchange={hold} />
	{/snippet}

	{#snippet now()}
		{#if kind === 'day'}
			<p>{which === 'pois' ? '포아송' : '직선'}은 {deg(at)}인 날에 <b class="num">{rides(m)}</b>라고 답하고, 거기서 위아래로 <b class="num">{gap(sd)}</b>쯤 벗어난다고 봅니다.{which === 'pois' ? ' 띠가 곡선에 가려질 만큼 좁습니다.' : ''}</p>
			{#if which === 'pois'}
				<p>실제로는 기온이 비슷한 {close.length}일이 예측에서 {rides(off)}쯤씩 벗어나 있습니다. 포아송은 폭을 자료에서 재지 않고 평균의 제곱근으로 정하기 때문에 이런 자료에는 맞지 않습니다.</p>
			{:else}
				<p>직선은 폭을 자료에서 재므로 실제 날들이 대부분 띠 안에 들어옵니다. 다만 추운 날에는 띠가 0 아래까지 내려갑니다.</p>
			{/if}
		{:else if which === 'line'}
			<p>직선은 {deg(at)}인 한 시간에 <b class="num">{cars(m)}</b>를 빌려 간다고 답합니다. {m < 0 ? '빌려 간 대수가 0보다 작을 수는 없습니다.' : `어느 기온에서나 위아래로 ${cars(sd)}쯤 흩어진다고 봅니다.`}</p>
			<p>{minus >= 0.005 ? `0보다 작은 수가 나올 확률을 모두 더하면 ${pct(minus)}입니다. ‘포아송’으로 바꾸면 자홍색 막대가 모두 사라집니다.` : '여기서는 0보다 작은 수가 나올 확률이 거의 없습니다. 주황 손잡이를 추운 쪽으로 끌면 늘어납니다.'}</p>
		{:else}
			<p>포아송은 {deg(at)}인 한 시간에 평균 <b class="num">{cars(m)}</b>를 빌려 간다고 답합니다. 나올 확률이 가장 높은 대수는 {top}대로, <b class="num">{pct(p[top - LOW])}</b>입니다.</p>
			<p>{m < 1 ? '0보다 작은 수에는 확률을 주지 않습니다. 점선으로 남겨 둔 직선은 추운 쪽에서 0 아래로 내려갑니다.' : `평균에서 위아래로 ${cars(sd)}쯤 흩어진다고 봅니다. 영하 12도에서는 ${cars(SETS.hour.pois.spread(-12))}였습니다.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>직선은 기온이 1도 내려갈 때마다 같은 수를 뺍니다. 추운 쪽으로 계속 가면 언젠가 0 아래로 내려갑니다. 포아송 회귀는 빼지 않고 나눕니다. 지금 자료에서는 1도마다 {fmt(Math.exp(P.b), 2)}로 나누므로, 아무리 추워도 답이 0에 가까워질 뿐 0보다 작아지지 않습니다.</p>
		<p>이렇게 정한 답은 평균입니다. 평균이 정해지면 0대, 1대, 2대가 나올 확률도 <b>포아송분포</b>에 따라 모두 정해집니다. 일정한 빠르기로 서로 상관없이 일어나는 일의 횟수가 따르는 분포이고, 평균이 클수록 넓게 흩어집니다. 컴퓨터는 실제로 나온 대수들의 확률이 가장 커지는 곡선을 고릅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\mu}=e^{\,\model{\live{a}{0}}+\model{\live{b}{0}}\,\hand{x}}=\model{\live{m}{0}}`} live={{ a: fmt(P.a, 2), b: fmt(P.b, small ? 3 : 4), m: small ? fmt(mu, 1) : int(mu) }} say="평균 뮤는 이의 에이 더하기 비 엑스 제곱">
			μ(뮤)는 포아송 회귀가 답하는 평균 개수입니다. <span class="k-hand">x</span>에 고른 기온을 넣습니다. e는 2.718…인 수이고, 몇 제곱을 해도 0보다 작아지지 않습니다. x가 1 커질 때마다 μ는 {fmt(Math.exp(P.b), 2)}배가 됩니다.
		</Formula>
		<Formula html={tex`P(k)=\frac{\model{\mu}^{\,k}\,e^{-\model{\mu}}}{1\times2\times\cdots\times k}`} say="케이대가 나올 확률은 뮤의 케이 제곱 곱하기 이의 마이너스 뮤 제곱을 일부터 케이까지 곱한 수로 나눈 값">
			평균이 μ일 때 딱 k대가 나올 확률입니다. {small ? `지금 μ에서 한 대도 안 나갈 확률은 ${pct(Math.exp(-mu))}입니다. ` : ''}흩어지는 폭은 √μ여서, 지금은 {small ? cars(Math.sqrt(mu)) : gap(Math.sqrt(mu))}입니다.
		</Formula>
		<Formula html={tex`\text{가능도}=\prod_{i=1}^{59}P(y_i)`} say="가능도는 쉰아홉 시간에 실제로 나온 개수의 확률을 모두 곱한 값">
			대여소 한 곳의 59시간에 실제로 나온 대수 y마다 모델이 준 확률을 모두 곱합니다. 이 값이 가장 커지는 a와 b를 고릅니다. 확률 59개의 평균(모두 곱해서 59제곱근을 씌운 값)은 포아송이 {pct(LIKE.pois, 1)}, 직선이 {pct(LIKE.line, 1)}여서 포아송이 더 잘 맞습니다. 직선의 확률은 어디서나 같은 폭의 정규분포로 흩어진다고 보고 계산했습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={small ? [0, 10] : [0, 32000]} y={small ? [0, 4] : [0, 10000]} fx={small ? undefined : (v) => rides(v, '')} fy={small ? undefined : (v) => rides(v, '')} xlabel={small ? '예측한 평균 (대)' : '예측한 평균 (회)'} ylabel="흩어진 폭" aspect={1.7} maxHeight={270} label="평균이 커질 때 흩어지는 폭" draw={fan}>
			{#snippet children(s)}
				<text class="tag blue" x={s.r} y={s.y(small ? 3.5 : 700)} text-anchor="end">포아송이 정한 폭 √μ</text>
				<text class="tag" x={s.r} y={s.y(set0.line.spread(0)) + (small ? 18 : -9)} text-anchor="end">직선은 어디서나 같은 폭</text>
			{/snippet}
		</Plot>
		<p class="cap">{small ? '점은 59시간을 기온이 비슷한 것끼리 다섯 무리로 묶어 잰 실제 폭입니다. 평균이 큰 무리일수록 넓게 흩어져서 파란 곡선을 따라갑니다.' : '점은 352일을 기온이 비슷한 것끼리 다섯 무리로 묶어 잰 실제 폭입니다. 파란 곡선은 바닥에 붙어 있고 점들은 그보다 수십 배 위에 있습니다.'}</p>
	{/snippet}

	{#snippet limit()}
		<p>개수라고 해서 언제나 포아송 회귀가 맞지는 않습니다. 서울 전체의 대여 수는 비나 휴일에도 크게 달라져서, 포아송이 정한 폭보다 훨씬 넓게 흩어집니다. 이런 자료에는 폭을 자료에서 따로 재는 모델을 씁니다.</p>
		<p>대여소 한 곳의 대수는 포아송분포에서 뽑아 지어낸 것이라 포아송이 잘 맞을 수밖에 없습니다. 실제 자료를 쓸 때는 흩어진 폭부터 재 보아야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1972년 넬더와 웨더번이 여러 회귀 방법을 하나의 틀로 묶은 일반화 선형 모형을 발표했습니다. 이 논문은 정규분포, 이항분포, 감마분포와 함께 개수를 다루는 포아송분포의 예를 보였습니다.</p>
	{/snippet}
</Sim>

<style>
	.cut { stroke: var(--hand); stroke-width: 1.5; opacity: 0.75; pointer-events: none; }
	.here { font-size: 15px; font-weight: 650; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.none, .bad, .pct, .tag { font-size: 13px; paint-order: stroke; stroke: var(--paper); stroke-width: 3px; pointer-events: none; }
	.none { fill: var(--ink3); }
	.bad { fill: var(--err-ink); font-weight: 650; }
	.pct { font-weight: 550; }
	.in { fill: var(--paper); stroke: none; }
	.wide { font-size: 13px; font-weight: 650; fill: var(--model-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.tag { fill: var(--ink2); font-weight: 550; }
	.blue { fill: var(--model-ink); }
	.cap { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
</style>
