<script lang="ts">
	import { Sim, Player, Choice, Plot, Formula, Runner, M, tex, itex, rng, fmt, int, josa } from '#kit';
	import { BIKE_OPEN, BIKE_SOURCE, SEASONS, WEEKDAYS } from '#data/bike.ts';
	import { average, known, NAMES, ORDERS, place, shares, tidy, TREES, MISS, WARMTH, YEAR } from './algo.ts';

	const FIRST = [0, 1, 2, 3, 4], ALL = ORDERS.map((_, k) => k), WHEN = ['맨 먼저', '두 번째로', '세 번째로', '네 번째로', '맨 나중에'];
	const DAYS = [
		{ name: '비 온 봄날', date: '2018-05-17', about: 0 }, { name: '맑은 여름날', date: '2018-06-21', about: 0 },
		{ name: '추운 겨울날', date: '2018-01-26', about: 4 }, { name: '추석', date: '2018-09-24', about: 3 }
	].map((d) => ({ ...d, i: BIKE_OPEN.findIndex((b) => b.date === d.date) }));

	let day = $state(DAYS[0].i);
	let order = $state.raw<readonly number[]>(FIRST);
	let seen = $state.raw<number[]>([place(FIRST)]); // 지금까지 본 차례들 (ORDERS 의 번호)
	let about = $state(0); // ‘지금 화면에서는’에서 이야기할 단서
	let mine: readonly number[] = FIRST, fast = false;
	const deck = rng(4).shuffle([...ALL]);

	const today = $derived(BIKE_OPEN[day]);
	/* 예측은 1회 단위로 반올림해 쓴다. 그래야 화면의 수를 손으로 더해도 꼭 맞는다 */
	const v = $derived(known(YEAR[day]).map(Math.round));
	const mean = $derived(v[0]), answer = $derived(v[31]);
	const table = $derived(ORDERS.map((o) => shares(v, o)));
	const here = $derived(place(order));
	const list = $derived(seen.includes(here) ? seen : [...seen, here]);
	const fair = $derived(tidy(average(list.map((k) => table[k])), answer - mean));
	const every = $derived(list.length === ORDERS.length);
	const range = $derived.by(() => { const a = list.map((k) => table[k][about]); return [Math.min(...a), Math.max(...a)]; });
	/** 단서마다 몇 번째로 알려 주었고 예측이 얼마에서 얼마로 바뀌었나 */
	const step = $derived.by(() => { let s = 0; const out: { slot: number; a: number; b: number }[] = []; order.forEach((c, slot) => { const a = v[s]; s |= 1 << c; out[c] = { slot, a, b: v[s] }; }); return out; });

	const run = new Runner({
		rate: 1.5,
		step() {
			const k = deck.find((q) => !seen.includes(q));
			if (k === undefined) return false;
			seen = [...seen, k];
			/* 처음 다섯은 천천히, 그 뒤로는 빠르게 세되 계단은 띄엄띄엄 바꾼다. 다 세면 독자가 놓은 차례로 돌아온다 */
			const slow = !fast && run.count < 5, end = seen.length === ORDERS.length;
			run.rate = slow ? 1.5 : 24;
			if (end) order = mine;
			else if (slow || !run.playing || seen.length % 8 === 0) order = ORDERS[k];
			return !end;
		},
		reset() { day = DAYS[0].i; about = 0; fast = false; run.rate = 1.5; mine = order = FIRST; seen = [place(FIRST)]; }
	});

	/* ---------- 차례 바꾸기 ---------- */
	let tall = $state(220), held = $state<number | null>(null), lift = $state(0), from = 0, y0 = 0, moved = false;
	function put(c: number, to: number) { const o = order.filter((x) => x !== c); o.splice(to, 0, c); order = o; about = c; }
	function keep() { mine = order; if (!seen.includes(here)) seen = [...seen, here]; }
	function down(e: PointerEvent, c: number) {
		if (e.button) return;
		run.pause(); held = c; from = order.indexOf(c); y0 = e.clientY; lift = (from * tall) / 5; moved = false;
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
	}
	function drag(e: PointerEvent) {
		if (held === null) return;
		const h = tall / 5, d = e.clientY - y0, to = Math.min(4, Math.max(0, Math.round(from + d / h)));
		if (Math.abs(d) > 4) moved = true;
		lift = Math.min(4 * h + 6, Math.max(-6, from * h + d));
		if (order[to] !== held) put(held, to);
	}
	function drop() { if (held !== null && moved) keep(); held = null; }
	/** 끌지 않고 눌렀다 떼면 맨 앞으로 보낸다 */
	function tap(e: MouseEvent, c: number) { if (e.detail && moved) return; run.pause(); put(c, 0); keep(); }
	function key(e: KeyboardEvent, c: number) {
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, to = order.indexOf(c) + d;
		if (!d) return;
		e.preventDefault();
		if (to >= 0 && to < 5) { run.pause(); put(c, to); keep(); }
	}

	const pick = (name: string) => { const d = DAYS.find((q) => q.name === name)!; day = d.i; about = d.about; };
	/** 해 보기: 날과 차례를 정해 놓고, 필요하면 120가지를 모두 본 것으로 한다 */
	function begin(name: string, o: readonly number[], all = false) { run.reset(); pick(name); mine = order = o; seen = all ? ALL : [...new Set([place(FIRST), place(o)])]; if (all) run.step(); }
	/** 그래프에서 누른 자리에 가장 가까운 날 */
	function near(p: { x: number; y: number }) { let best = 1e9; YEAR.forEach((x, i) => { const q = ((x[0] - p.x) / 51) ** 2 + ((WARMTH[i] - p.y) / 26000) ** 2; if (q < best) { best = q; day = i; } }); about = 0; }

	/* ---------- 보이기 ---------- */
	const sign = (x: number) => (x > 0 ? '+' : '') + int(x);
	const when = (i: number) => { const d = BIKE_OPEN[i], [y, m, n] = d.date.split('-').map(Number); return `${y}년 ${m}월 ${n}일 ${WEEKDAYS[d.dow]}요일`; };
	const value = $derived([`${fmt(today.temp, 1)}℃`, today.rain ? `${fmt(today.rain, 1)}mm` : '0mm', `${today.humidity}%`, today.holiday ? '공휴일' : today.dow === 0 ? '일요일' : today.dow === 6 ? '토요일' : '아님', SEASONS[today.season]]);
	const at = (n: number) => n / 360; // 왼쪽 그림의 가로 자리 (0회–36,000회)
	const spot = (n: number) => (n + 18500) / 315; // 오른쪽 그림의 가로 자리 (−18,500–+13,000)
	const dots = (c: number, up: boolean) => list.reduce((d, k) => (table[k][c] > 0 === up ? `${d}M${spot(table[k][c]).toFixed(2)} ${7 + ((k * 37) % 120) / 6.3}h.01` : d), '');
</script>

<Sim
	legend={[
		{ tone: 'model', text: '예측을 올린 몫', mark: 'square' },
		{ tone: 'err', text: '예측을 내린 몫', mark: 'square' },
		{ tone: 'ink', text: '평균한 몫', mark: 'tri' }
	]}
	change={{ from: 'lime', text: 'LIME은 조각을 무작위로 가려 물은 답에 쉬운 식을 맞추어서, 무엇을 몇 번 물었는지에 따라 몫이 조금씩 흔들립니다. SHAP은 단서를 알려 주는 차례를 모두 세므로 같은 모델과 같은 자료라면 몫이 하나로 정해집니다. 그 몫을 모두 더하면 예측에서 평균을 뺀 값과 꼭 같습니다.' }}
	predict={{
		ask: '비가 많이 왔지만 따뜻했던 봄날입니다. 기온을 맨 먼저 알려 주었더니 예측이 9,163회 올랐습니다. 기온을 맨 나중에 알려 주면 어떨까요?',
		options: ['똑같이 9,163회 오른다', '훨씬 조금 오른다', '훨씬 많이 오른다'],
		answer: 1,
		because: '맨 나중에 알려 준 기온은 예측을 152회만 올립니다. 이 모델은 비가 많이 오고 습한 날에는 따뜻해도 자전거를 별로 빌리지 않는다고 배웠습니다. 그것을 이미 알고 있으면 기온이 보탤 것이 거의 없습니다.',
		check: '기온 줄을 맨 아래로 끌어 보세요.'
	}}
	tries={[
		{ title: '기온을 맨 나중에 알려 주기', look: '기온의 몫이 +9,163에서 +152로 줄었습니다. 출발점과 도착점은 그대로인데 가운데 계단만 달라집니다. 어느 한 차례만 보고 기온의 몫을 말하기는 어렵습니다.', run: () => begin('비 온 봄날', [1, 2, 3, 4, 0]) },
		{ title: '차례 120가지를 모두 보기', look: '오른쪽의 세모가 자리를 잡습니다. 기온의 공평한 몫은 +4,774, 비는 −12,235입니다. 점 하나가 차례 하나이고, 세모는 그 점들의 평균입니다.', run: () => { begin('비 온 봄날', FIRST); fast = true; run.play(); } },
		{ title: '맑은 여름날의 차례 바꾸기', look: '이날은 기온을 언제 알려 주어도 몫이 +10,089에서 +10,847 사이입니다. 점들이 한곳에 모여 있습니다. 이날의 단서들은 서로 얽힌 것이 적어서 차례가 거의 중요하지 않습니다.', run: () => begin('맑은 여름날', [1, 2, 3, 4, 0], true) },
		{ title: '크게 빗나간 추석을 설명하기', look: '모델은 25,185회라고 했지만 실제로는 17,259회였습니다. 모델은 이날이 쉬는 날인 것만 알고 명절인 줄은 모릅니다. 그래도 다섯 몫은 빗나간 예측에 꼭 맞게 나뉩니다. 몫이 맞아떨어진다고 해서 모델이 옳은 것은 아닙니다.', run: () => begin('추석', FIRST, true) }
	]}
	data="{BIKE_SOURCE}. 종일 빌려준 352일을 썼습니다. 쉬는 날은 주말과 원자료에 적힌 공휴일이며, 원자료에서 빠진 공휴일도 있습니다."
	pre="모델이 배운 의사결정나무 {TREES}그루와, 그래프에 찍은 352일치 기온의 몫"
>
	{#snippet intro()}
		<p>작은 모델이 단서 다섯을 보고 그날 서울 공공자전거를 몇 번 빌렸을지 맞힙니다. 단서를 하나씩 알려 줄 때마다 예측이 계단처럼 오르내립니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="date">
			<button type="button" aria-label="하루 전" disabled={!day} onclick={() => day--}><svg viewBox="0 0 10 16" aria-hidden="true"><path d="M8 2L2 8l6 6" /></svg></button>
			<b>{when(day)}</b>
			<button type="button" aria-label="하루 뒤" disabled={day === BIKE_OPEN.length - 1} onclick={() => day++}><svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg></button>
		</div>
		<div class={['lay', { quick: run.playing && run.rate > 5 }]}>
			<section class="part" aria-label="이번 차례로 알려 줄 때 바뀌는 예측">
				<p class="head"><b>이번 차례의 몫</b> <span>줄을 끌거나 눌러 차례를 바꿉니다</span></p>
				<div class="body">
					<div class="row ruler" aria-hidden="true"><span class="lane">{#each [0, 10000, 20000, 30000] as t (t)}<i style:left="{at(t)}%"><em>{t ? `${t / 10000}만` : '0회'}</em></i>{/each}</span></div>
					<div class="row edge"><span class="name">아무것도 모를 때</span><span class="lane"><i class="link" style:left="{at(mean)}%"></i><i class="dot start" style:left="{at(mean)}%"></i></span><b class="val num">{int(mean)}</b></div>
					<div class="rows" bind:clientHeight={tall}>
						{#each NAMES as name, c (name)}
							{const s = $derived(step[c])}
							<div class={['row clue', { held: held === c }]} style:top={held === c ? `${lift}px` : `${s.slot * 20}%`}>
								<button type="button" class="grip" aria-label="{name} {value[c]}. {WHEN[s.slot]} 알려 줍니다. 위아래 화살표로 옮기고, 누르면 맨 앞으로 갑니다" onpointerdown={(e) => down(e, c)} onpointermove={drag} onpointerup={drop} onpointercancel={drop} onclick={(e) => tap(e, c)} onkeydown={(e) => key(e, c)}>
									<svg class="dotted" viewBox="0 0 8 14" aria-hidden="true"><path d="M2 2h.01M6 2h.01M2 7h.01M6 7h.01M2 12h.01M6 12h.01" /></svg><b>{name}</b> <span class="num">{value[c]}</span>
								</button>
								<span class="lane"><i class={['link', { last: s.slot === 4 }]} style:left="{at(s.b)}%"></i><i class={['bar', { less: s.b < s.a }]} style:left="{at(Math.min(s.a, s.b))}%" style:width="{at(Math.abs(s.b - s.a))}%"></i></span>
								<span class={['val num', s.b < s.a ? 'less' : 'more']}>{sign(s.b - s.a)}</span>
							</div>
						{/each}
					</div>
					<div class="row edge end"><span class="name">다 알려 주면</span><span class="lane"><i class="dot" style:left="{at(answer)}%"></i></span><b class="val num more">{int(answer)}</b></div>
					<div class="row edge"><span class="name">실제로 빌린 횟수</span><span class="lane"><i class="real" style:left="{at(today.count)}%"></i></span><b class="val num">{int(today.count)}</b></div>
				</div>
			</section>
			<section class="part fair" aria-label="본 차례들의 평균" style:--o={Math.max(0.45, 1 - list.length / 100)}>
				<p class="head"><b>{every ? '공평한 몫' : '지금까지의 평균'}</b> <span>점 하나가 차례 하나</span></p>
				<div class="body">
					<div class="row ruler" aria-hidden="true"><span class="lane">{#each [-10000, 0, 10000] as t (t)}<i class={{ zero: !t }} style:left="{spot(t)}%"><em>{t ? `${t < 0 ? '−' : '+'}1만` : '0'}</em></i>{/each}</span></div>
					<div class="row edge"><span class="lane sum"><span class="num">본 차례 {list.length} / 120</span></span><span class="meter"><i style:width="{list.length / 1.2}%"></i></span></div>
					<div class="rows">
						{#each NAMES as name, c (name)}
							<div class="row clue" style:top="{step[c].slot * 20}%">
								<span class="name"><b>{name}</b></span>
								<span class="lane">
									<svg viewBox="0 0 100 44" preserveAspectRatio="none" role="img" aria-label="{name}의 몫. 본 차례마다 점 하나, 평균 {sign(fair[c])}">
										<path class="more" d={dots(c, true)} /><path class="less" d={dots(c, false)} />
									</svg>
									<i class="tri" style:left="{spot(fair[c])}%"></i>
								</span>
								<span class={['val num', fair[c] < 0 ? 'less' : 'more']}>{sign(fair[c])}</span>
							</div>
						{/each}
					</div>
					<div class="row edge end"><span class="lane sum">다섯 몫의 합</span><b class="val num">{sign(answer - mean)}</b></div>
				</div>
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="모든 차례 보기" step="하나 더" always />
		<Choice label="어떤 날" value={DAYS.find((d) => d.i === day)?.name ?? ''} options={DAYS.map((d) => ({ value: d.name, label: d.name }))} onchange={pick} />
	{/snippet}

	{#snippet now()}
		{const s = $derived(step[about])}
		{const off = $derived(answer - today.count)}
		{#if run.playing}
			<p>차례를 바꾸어 가며 <b class="num">{list.length}가지</b>를 보았습니다. {NAMES[about]}의 몫은 차례에 따라 {sign(range[0])}에서 {sign(range[1])}까지 달라졌고, 지금까지의 평균은 <b class="num">{sign(fair[about])}</b>입니다.</p>
		{:else}
			<p>{josa(NAMES[about], '을')} {WHEN[s.slot]} 알려 주었습니다. 예측이 <b class="num">{int(s.a)}회에서 {int(s.b)}회로</b> {s.b < s.a ? '내려갔습니다' : '올랐습니다'}.</p>
			{#if every}
				<p>120가지 차례를 모두 세면 {NAMES[about]}의 몫은 {sign(range[0])}에서 {sign(range[1])} 사이이고, 공평한 몫은 <b class="num">{sign(fair[about])}</b>입니다.</p>
				<p>다섯 몫을 모두 더하면 {sign(answer - mean)}이고, 예측 {int(answer)}에서 평균 {josa(int(mean), '을')} 뺀 값과 꼭 같습니다.</p>
			{:else if list.length > 1}
				<p>지금까지 본 {list.length}가지 차례에서 {NAMES[about]}의 몫은 {sign(range[0])}에서 {sign(range[1])}까지 달라졌습니다. 평균은 <b class="num">{sign(fair[about])}</b>입니다.</p>
			{:else}
				<p>가능한 120가지 차례 가운데 하나만 보았습니다.</p>
			{/if}
			{#if Math.abs(off) > 5000}<p>모델은 실제보다 {int(Math.abs(off))}회 {off > 0 ? '많게' : '적게'} 답했습니다. 몫은 빗나간 이 답을 나눈 것입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>단서를 모른다는 것은 이렇게 계산합니다. 모르는 칸에 352일의 값을 하나씩 넣어 모델에게 묻고, 나온 예측을 평균 냅니다. 그래서 아무것도 모를 때의 예측은 한 해의 평균이고, 다 알려 주면 그날의 예측이 됩니다.</p>
		<p>차례에 따라 몫이 달라지는 까닭은 모델 안에서 단서끼리 얽혀 있기 때문입니다. 비 온 봄날에 기온을 맨 먼저 알려 주면 예측이 크게 오르지만, 비가 많이 오고 습하다는 것을 이미 알고 있으면 거의 오르지 않습니다. 어느 한 차례만 고르면 무엇을 먼저 알려 주었느냐가 몫을 정해 버립니다. 그래서 다섯 단서를 늘어놓는 5×4×3×2×1, 곧 120가지 차례를 모두 세어 평균을 냅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\model{\hat y}&=\bar y+\sum_{i=1}^{5}\model{\phi_i}\\&=\live{m}{\text{–}}\,\live{s}{\text{–}}=\model{\live{f}{\text{–}}}\end{aligned}`} live={{ m: int(mean), s: `${answer < mean ? '−' : '+'} ${int(Math.abs(answer - mean))}`, f: int(answer) }} say="예측은 평균에 다섯 단서의 몫을 모두 더한 것과 같다">
			<M t={itex`\model{\hat y}`} />는 이날의 예측, <M t={itex`\bar y`} />는 아무것도 모를 때의 예측인 평균이고, <M t={itex`\model{\phi_i}`} />가 단서 <M t={itex`i`} />의 공평한 몫입니다. 어느 차례로 알려 주든 출발점과 도착점이 같아서 몫의 합도 늘 같습니다.
		</Formula>
		<Formula html={tex`\model{\phi_i}=\frac{1}{120}\sum_{\hand{\text{차례}}}\bigl(v(S\cup\{i\})-v(S)\bigr)`} say="단서의 공평한 몫은, 그 단서를 알려 주기 전과 후의 예측 차이를 120가지 차례에서 구해 평균 낸 값이다">
			<M t={itex`S`} />는 그 차례에서 <M t={itex`i`} />보다 먼저 알려 준 단서들이고, <M t={itex`v(S)`} />는 그 단서들만 알 때의 예측입니다. 막대 하나의 길이가 괄호 안의 값입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="cap">점 하나가 하루입니다. 352일 모두 기온의 공평한 몫을 구해 찍었습니다. 25℃쯤까지는 따뜻할수록 몫이 커지다가 더 더워지면 줄어듭니다. 점을 누르면 위 그림이 그날로 바뀝니다.</p>
		<p class="key"><span><i class="wet"></i>비가 온 날</span><span><i class="dry"></i>비가 오지 않은 날</span><span><i class="this"></i>지금 고른 날</span></p>
		<Plot label="기온에 따른 기온의 공평한 몫. 점 하나가 하루" x={[-16, 35]} y={[-14000, 12500]} yticks={[-10000, -5000, 0, 5000, 10000]} fy={(t) => sign(t)} xlabel="하루 평균 기온 (℃)" ylabel="기온의 몫 (회)" aspect={2.2} maxHeight={320} onpress={near} cursor="pointer">
			{#snippet children(s)}
				<line x1={s.l} x2={s.r} y1={s.y(0)} y2={s.y(0)} class="base" />
				{#each YEAR as x, i (i)}<circle cx={s.x(x[0])} cy={s.y(WARMTH[i])} r="3.2" class={x[1] ? 'wet' : 'dry'} />{/each}
				<circle cx={s.x(YEAR[day][0])} cy={s.y(WARMTH[day])} r="8" class="this" />
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet limit()}
		<p>몫은 모델이 어떻게 계산했는지를 보일 뿐, 원인을 밝힌 것이 아닙니다. 비 온 봄날에 습도가 예측을 크게 내렸다고 해서 공기를 말리면 자전거를 더 빌린다는 뜻은 아닙니다. 비가 5mm 이상 온 날의 습도는 평균 79%이고 비가 오지 않은 날은 52%여서, 모델은 습도를 보고 궂은 날씨를 짐작했을 수 있습니다.</p>
		<p>모르는 칸을 다른 날의 값으로 채우다 보면, 비가 80mm 넘게 왔는데 습도는 30%인 날처럼 실제로는 없는 날도 모델에게 묻게 됩니다. 단서가 스무 개면 차례가 약 243경 가지로 늘어나서 다 셀 수 없습니다. 그럴 때는 일부만 뽑아 어림하거나, 모델의 구조를 이용해 계산을 줄입니다. 이 모델은 배우지 않은 날에서 하루 평균 {int(MISS)}회쯤 빗나갑니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 런드버그와 수인 리가 모델이 왜 그런 답을 냈는지 설명하는 방법들을 하나로 묶으려고 발표했습니다. LIME을 비롯한 여섯 가지 방법을 같은 틀로 정리하고, 게임 이론에서 여럿이 함께 얻은 것을 나누는 데 쓰던 섀플리 값으로 단서마다 몫을 매겼습니다. SHAP은 ‘섀플리 값을 더해 설명하기’라는 뜻의 영어(SHapley Additive exPlanations)에서 글자를 딴 이름입니다.</p>
	{/snippet}
</Sim>

<style>
	.date { margin: 0 0 8px; display: flex; align-items: center; gap: 10px; font-size: 17px; } .date b { font-weight: 650; min-width: 186px; text-align: center; }
	.date button { width: 40px; height: 36px; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); cursor: pointer; touch-action: manipulation; } .date button:disabled { opacity: 0.35; cursor: default; }
	.date svg { display: block; width: 10px; height: 16px; margin: 0 auto; } .date path { fill: none; stroke: var(--ink); stroke-width: 2px; stroke-linecap: round; stroke-linejoin: round; }
	@media (hover: hover) { .date button:hover:not(:disabled) { border-color: var(--hand); } }
	.lay { display: grid; grid-template-columns: minmax(0, 1.72fr) minmax(0, 1fr); gap: 20px 28px; }
	.part { --n: 134px; --v: 66px; min-width: 0; }
	.fair { --n: 0px; }
	.head { margin: 0 0 4px; font-size: 14px; color: var(--ink2); white-space: nowrap; }
	.head b { font-size: 15px; font-weight: 650; color: var(--ink); margin-right: 6px; }
	.body { position: relative; margin-bottom: 24px; }
	.row { display: grid; grid-template-columns: var(--n) minmax(0, 1fr) var(--v); align-items: center; }
	.lane { position: relative; grid-column: 2; align-self: stretch; }
	.lane i { position: absolute; }
	.val { grid-column: 3; text-align: right; font-size: 15px; font-weight: 600; white-space: nowrap; }
	.val.more { color: var(--model-ink); } .val.less { color: var(--err-ink); }
	.name { grid-column: 1; font-size: 14px; color: var(--ink2); white-space: nowrap; } .name b { font-weight: 600; color: var(--ink); }
	.fair .name { display: none; }
	.edge { height: 34px; } .end { height: 38px; border-top: 1.5px solid var(--ink); }
	.rows { position: relative; height: 220px; }
	.clue { position: absolute; left: 0; right: 0; height: 20%; transition: top 0.18s; }
	.quick .clue, .quick .bar, .quick .link { transition: none; }
	.held { transition: none; z-index: 2; background: var(--paper); }
	.ruler { position: absolute; inset: 0; pointer-events: none; }
	.ruler i { top: 0; bottom: 0; width: 1px; background: var(--rule); } .ruler .zero { background: var(--rule2); }
	.ruler em { position: absolute; top: calc(100% + 4px); left: 0; transform: translateX(-50%); font-style: normal; font-size: 13px; line-height: 1.3; color: var(--ink3); white-space: nowrap; }
	.grip { grid-column: 1; justify-self: start; display: flex; align-items: center; gap: 6px; height: 36px; max-width: calc(100% - 6px); padding: 0 8px 0 7px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; color: var(--ink2); white-space: nowrap; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
	.grip b { font-weight: 600; color: var(--ink); }
	.grip::before { content: ''; position: absolute; left: 0; width: var(--n); height: 100%; }
	.held .grip { cursor: grabbing; border-color: var(--hand); background: var(--hand-wash); }
	@media (hover: hover) { .grip:hover { border-color: var(--hand); } }
	.dotted { width: 8px; height: 14px; flex: none; } .dotted path { stroke: var(--hand); stroke-width: 3px; stroke-linecap: round; }
	.bar { top: 13px; height: 18px; min-width: 2px; background: var(--model); transition: left 0.18s, width 0.18s; } .bar.less { background: var(--err); }
	.link { top: 22px; height: 44px; width: 1.5px; margin-left: -0.75px; background: var(--ink3); transition: left 0.18s; }
	.edge .link { top: 17px; height: 39px; } .link.last { height: 41px; }
	.dot { top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: var(--model); } .dot.start { background: var(--ink3); }
	.real { top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; border: 2px solid var(--ink); border-radius: 50%; }
	.lane svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.lane path { fill: none; stroke-width: 5.5px; stroke-linecap: round; vector-effect: non-scaling-stroke; stroke-opacity: var(--o); } .lane .more { stroke: var(--model); } .lane .less { stroke: var(--err); }
	.tri { bottom: 1px; width: 12px; height: 10px; margin-left: -6px; background: var(--ink); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
	.meter { grid-column: 3; height: 6px; background: var(--rule); } .meter i { display: block; height: 100%; background: var(--ink3); }
	.sum { display: flex; align-items: center; font-size: 14px; color: var(--ink2); }
	.cap { margin: 0 0 8px; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.key { margin: 0 0 6px; display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 14px; color: var(--ink2); } .key span { display: inline-flex; align-items: center; gap: 6px; }
	.key i { width: 9px; height: 9px; border-radius: 50%; } .key .wet { background: var(--c2); } .key .dry { background: var(--c1); } .key .this { width: 13px; height: 13px; border: 2.5px solid var(--hand); }
	circle { pointer-events: none; } circle.wet { fill: var(--c2); } circle.dry { fill: var(--c1); } circle.this { fill: none; stroke: var(--hand); stroke-width: 2.5px; }
	.base { stroke: var(--rule2); }
	@media (max-width: 719px) {
		.lay { grid-template-columns: minmax(0, 1fr); }
		.part { --n: 126px; --v: 64px; } .fair { --n: 58px; } .fair .name { display: block; } .fair .rows { height: 180px; }
	}
</style>
