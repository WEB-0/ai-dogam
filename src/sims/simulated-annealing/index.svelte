<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Handle, Chart, Bars, Player, Slider, Btn, Formula, Runner, tex, rng, fmt, int, pct, alpha, arrow, mark, text, type Scale } from '#kit';
	import Mountain from '../../worlds/mountain/Mountain.svelte';
	import { Trials } from '../../worlds/mountain/trials.svelte';
	import { AROUND, DEPTH, HEIGHT, PACE, PEAKS, PEAK_SPOTS, spotAt, spotOf, START, TOP, WIDTH, type Spot } from '../../worlds/mountain/mountain.ts';
	import { ascent } from '../hill-climbing/algo';
	import { chance, COLD, cooling, HOT, LONG, look, over, SPEEDS, trial, type Try } from './algo';

	/* 속도마다 가장 흔한 결말이 나오는 씨앗. ‘처음으로’를 누를 때마다 다음 씨앗으로 넘어간다 */
	const HOME = 638;
	let start = $state.raw<Spot>(START);
	let level = $state(5);
	let fog = $state(false);
	const cool = $derived(SPEEDS[level]);

	/* path[k] 는 k걸음 뒤에 서 있는 자리. 제자리에 머문 걸음도 하나로 센다 */
	let path = $state.raw<number[]>([spotOf(START)]);
	let T = $state(HOT);
	/** 가장 최근에 고른 곳, 그리고 가장 최근에 고른 더 낮은 곳 */
	let last = $state.raw<Try | null>(null), fall = $state.raw<Try | null>(null);
	let down = $state(0);
	let single = $state(false);
	let seed = HOME, r = rng(HOME);

	const at = $derived(path[path.length - 1]);
	/* 빨리 식히면 3초, 가장 천천히 식히면 9초쯤 걸리게 */
	const pace = (c: number) => { const k = cooling(c); return k / (3 + 1.1 * Math.log2(k / 44)); };
	const run = new Runner({
		rate: pace(SPEEDS[5]),
		step() {
			single = !run.playing;
			const t = look(at, T, r), to = t.ok ? t.to : at;
			last = t;
			if (t.drop > 0) { fall = t; if (t.ok) down++; }
			path = [...path, to];
			T *= 1 - cool;
			if (cool ? over(to, T) : path.length > LONG) return false;
		},
		reset() { seed++; fresh(); }
	});
	function fresh() { r = rng(seed); path = [spotOf(start)]; T = HOT; last = fall = null; down = 0; single = false; run.rate = pace(cool); }
	/* 같은 씨앗으로 처음부터 다시 걷는다 */
	function again(s = seed) { seed = s - 1; run.reset(); run.play(); }

	/* 속도마다 100번씩. 지금 고른 속도부터 센다 */
	const many = new Trials<{ speed: number; peak: number }>();
	let counting = $state(false);
	function hundred() {
		counting = true;
		const from = spotOf(start), order = [level, ...SPEEDS.map((_, i) => i).filter((i) => i !== level)];
		many.start((i) => { const speed = order[Math.floor(i / 100)]; return { speed, peak: trial(from, speed, i % 100) }; }, 100 * SPEEDS.length);
	}
	onDestroy(many.stop);
	const table = $derived.by(() => { const t = SPEEDS.map(() => [0, 0, 0, 0]); for (const { speed, peak } of many.got) if (peak >= 0) t[speed][peak]++; return t; });
	const enough = $derived(SPEEDS.map((_, i) => many.got.filter((g) => g.speed === i).length === 100));

	function put(p: Spot) { start = p; many.clear(); run.pause(); run.count = 0; run.done = false; fresh(); }
	function put2() { if (counting) hundred(); again(); }
	function go(v: number, from: Spot = START) { level = v; put(from); hundred(); again(HOME); }

	const z = $derived(HEIGHT[at]), n = $derived(path.length - 1), end = $derived(PEAK_SPOTS.indexOf(at));
	/* 언덕 오르기가 같은 곳에서 출발해 가는 길 */
	const hill = $derived(ascent(spotOf(start)));
	const tops = $derived(path.filter((p, i) => p === PEAK_SPOTS[0] && path[i - 1] !== p).length);
	/* 그래프에는 많아야 500점 */
	const line = $derived.by(() => { const k = Math.ceil(path.length / 500), out: [number, number][] = []; for (let i = 0; i < path.length; i += k) out.push([i, HEIGHT[path[i]]]); out.push([n, z]); return out; });
	const span = $derived(Math.max(cooling(cool), n));
	const heat = $derived(Array.from({ length: 61 }, (_, i) => [(span * i) / 60, HOT * (1 - cool) ** ((span * i) / 60)] as [number, number]));
	const seen = $derived([...new Set(path)].map(spotAt));
	const per = (v: number) => (v ? pct(v, v < 0.01 ? 1 : 0) : '0%'), deg = (t: number) => fmt(t, t < 10 ? 1 : 0);
	/* 0.2%씩 식히면 한 걸음에 1 m 도 안 바뀌므로 식에서는 한 자리 더 보인다 */
	const fine = (t: number) => fmt(t, Math.abs(t - Math.round(t)) < 1e-9 ? 0 : t < 10 ? 2 : 1);
	const odds = (p: number) => (p < 0.005 ? '1%도 안 되는' : `${pct(p)}의`);

	/* 내려가는 높이마다 받아들일 확률. 아직 낮은 곳을 고르지 않았으면 50 m 를 보기로 든다 */
	const curve = (t: number) => Array.from({ length: 61 }, (_, i) => [i * 4, chance(i * 4, t)] as [number, number]);
	const warm = curve(HOT), cold = $derived(curve(T));
	const d = $derived(fall?.drop ?? 50), t = $derived(fall?.T ?? HOT);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const X = (i: number) => s.x(spotAt(i).x), Y = (i: number) => s.y(spotAt(i).y);
		g.lineCap = 'round'; g.lineJoin = 'round';
		if (!fog && hill.length > 1) { g.strokeStyle = s.c.ink; g.lineWidth = 1.8; g.setLineDash([1, 5]); g.beginPath(); hill.forEach((i, k) => (k ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i)))); g.stroke(); g.setLineDash([]); }
		/* 오래된 걸음일수록 옅게. 내리막은 자홍 */
		for (const [a, b, w, o] of [[1, n - 60, 1.2, 0.2], [Math.max(1, n - 60), n - 14, 1.8, 0.5], [Math.max(1, n - 14), n, 2.5, 1]] as const) for (const dir of [1, -1]) {
			g.strokeStyle = alpha(dir > 0 ? s.c.model : s.c.err, o); g.lineWidth = w; g.beginPath();
			for (let i = a; i <= b; i++) { const p = path[i - 1], q = path[i]; if (p !== q && (HEIGHT[q] < HEIGHT[p] ? -1 : 1) === dir) { g.moveTo(X(p), Y(p)); g.lineTo(X(q), Y(q)); } }
			g.stroke();
		}
		if (single && last) for (const j of AROUND[last.from]) mark(g, X(j), Y(j), 2, s.c.ink2);
		if (n) mark(g, X(at), Y(at), 7, s.c.model, s.c.paper);
		if (single && last) {
			const x = X(last.to), y = Y(last.to), right = x < s.r - 150;
			if (!last.ok) { g.setLineDash([3, 3]); arrow(g, X(last.from), Y(last.from), x, y, s.c.ink, 1.8, 7); g.setLineDash([]); }
			text(g, last.drop <= 0 ? `${fmt(-last.drop, 0)} m 높음` : `${fmt(last.drop, 0)} m 낮음${last.ok ? '' : ', 안 감'}`, x + (right ? 14 : -14), y, s.c.ink, { size: 14, weight: 650, align: right ? 'left' : 'right', halo: s.c.paper });
		}
	}
</script>

<Sim
	change={{ from: 'hill-climbing', text: '더 낮은 곳으로도 가끔 갑니다. 처음에는 자주, 식을수록 드물게 갑니다.' }}
	legend={[
		{ tone: 'hand', text: '출발점 (끌거나, 지도를 눌러 옮김)' }, ...(fog || hill.length < 2 ? [] : [{ tone: 'ink' as const, text: '언덕 오르기가 간 길', mark: 'dash' as const }]),
		...(n ? [{ tone: 'model' as const, text: '올라간 걸음', mark: 'line' as const }, { tone: 'err' as const, text: '내려간 걸음', mark: 'line' as const }] : []),
		...(fog ? [{ tone: 'rule2' as const, text: '안개. 아직 안 가 본 곳', mark: 'area' as const }] : n ? [] : [{ tone: 'good' as const, text: '짙을수록 높은 곳', mark: 'area' as const }])
	]}
	predict={{
		ask: '언덕 오르기는 여기서 출발하면 100번이면 100번 660 m 봉우리에서 멈춥니다. 내리막도 가끔 받아들이며 한 걸음에 5%씩 식히면, 100번 가운데 몇 번쯤 980 m에서 끝날까요?',
		options: ['90번쯤', '50번쯤', '10번쯤'],
		answer: 2,
		because: '90걸음이면 다 식어서 멀리 가 볼 시간이 없습니다. 0.2%씩 천천히 식히면 2,301걸음을 걷고 100번에 95번꼴로 980 m에서 끝납니다. 내리막을 받아들이는 것만으로는 모자라고, 천천히 식혀야 합니다.',
		check: '‘100번 해 보기’를 누르고 식히는 속도를 움직여 보세요. 봉우리 위의 숫자가 거기서 끝난 횟수입니다.'
	}}
	tries={[
		{ title: '10%씩 빨리 식히기', look: '44걸음 만에 다 식어 가까운 660 m 봉우리에서 끝납니다. 100번 걸어도 980 m에서 끝나는 것은 5번뿐이라 언덕 오르기와 별로 다르지 않습니다.', run: () => go(6) },
		{ title: '0.2%씩 천천히 식히기', look: '2,301걸음이나 걷는 대신 100번에 95번 980 m에서 끝납니다. 지도 아래 그래프에서 높이가 크게 오르내리다가 온도가 내려가면서 잦아드는 것을 보세요.', run: () => go(1) },
		{ title: '낮은 봉우리 위에서 출발하기', look: '620 m 봉우리 위입니다. 언덕 오르기라면 여기서 한 걸음도 떼지 못합니다. 0.5%씩 식히면 내려왔다가 다시 올라, 100번에 90번 980 m에서 끝납니다.', run: () => go(2, PEAKS[3]) },
		{ title: '식히지 않기', look: '온도가 300 m에 머무르면 꼭대기를 밟아도 다시 내려옵니다. 1,500걸음 동안 980 m 봉우리를 10번 밟고도 다른 곳에서 끝납니다.', run: () => go(0) }
	]}
>
	{#snippet intro()}
		<p>언덕 오르기는 이 산의 같은 자리에서 출발하면 언제나 660 m 봉우리에서 멈췄습니다. 이번에는 더 낮은 곳으로 내려가는 걸음도 받아들입니다. ‘온도’가 높을수록 잘 받아들이고, 온도는 한 걸음마다 조금씩 내려갑니다.</p>
	{/snippet}

	{#snippet stage()}
		<Mountain label="위에서 내려다본 산 지도와 걸어 다닌 길" {seen} bind:fog maxHeight={384} notes={counting && enough[level] ? table[level].map((v) => `${v}번`) : null} over={draw} ontap={(p) => { put(spotAt(spotOf({ x: Math.min(WIDTH, Math.max(0, p.x)), y: Math.min(DEPTH, Math.max(0, p.y)) }))); put2(); }}>
			{#snippet children(s)}
				<Handle s={{ ...s, grid: PACE }} x={start.x} y={start.y} label="출발점" bx={[0, WIDTH]} by={[0, DEPTH]} onmove={put} onend={put2} />
			{/snippet}
		</Mountain>
		<div class="under">
			<Chart label="걸음마다 선 자리의 높이와 온도" height={196} x={[0, span]} y={[0, 1000]} xlabel="걸음" ylabel="높이와 온도 (m)" series={[{ name: '온도', data: heat, tone: 'ink3', dash: true }, { name: '높이', data: line, tone: 'model' }]} />
			<div class="count">
				<p>식히는 속도마다, 100번 가운데 {TOP.z} m에서 끝난 횟수</p>
				{#if counting}
					<Bars label="식히는 속도마다 가장 높은 봉우리에서 끝난 횟수" items={SPEEDS.map((v, i) => ({ label: per(v), value: table[i][0], tone: 'good', off: i !== level }))} picked={level} max={100} f={(v) => int(v) + '번'} labelWidth="2.6em" />
				{:else}
					<p class="hint">‘100번 해 보기’를 누르면 속도마다 100번씩 걸어 보고 여기에 셉니다.</p>
				{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 걸음" />
		<Btn on={counting} onclick={() => { if (counting) { counting = false; many.clear(); } else hundred(); }}>100번 해 보기</Btn>
		<Slider label="식히는 속도" bind:value={level} min={0} max={SPEEDS.length - 1} step={1} f={(v) => (SPEEDS[v] ? `한 걸음에 ${per(SPEEDS[v])}` : '식히지 않음')} ends={['천천히', '빨리']} onchange={() => again()} />
	{/snippet}

	{#snippet now()}
		{#if run.done && cool}
			<p>{int(n)}걸음 만에 다 식어 <b class="num">{fmt(z, 0)}</b> m 봉우리에서 끝났습니다. {end === 0 ? '산에서 가장 높은 곳입니다.' : `더 높은 ${TOP.z} m 봉우리에는 가지 못했습니다.`} 내리막은 {down}번 받아들였습니다.</p>
			<p>{counting && enough[level] ? `같은 속도로 100번 걸으면 ${table[level][0]}번 ${TOP.z} m에서 끝납니다.` : '한 번 걸어 본 것만으로는 이 속도가 좋은지 알 수 없습니다. ‘100번 해 보기’로 세어 보세요.'}</p>
		{:else if run.done}
			<p>{int(n)}걸음을 걸었지만 온도가 그대로라 한곳에 머물지 못합니다. {#if end === 0}지금은 마침 {TOP.z} m 봉우리에 서 있지만 더 걸으면 다시 내려옵니다.{:else}{tops ? `${TOP.z} m 봉우리를 ${tops}번 밟고도 내려와, ` : ''}지금은 <b class="num">{fmt(z, 0)}</b> m에 서 있습니다.{/if}</p>
			{#if counting && enough[level]}<p>100번 걸어서 마지막에 {TOP.z} m 봉우리에 서 있던 것은 {table[level][0]}번입니다.</p>{/if}
		{:else if single && last}
			<p><b>{int(n)}걸음째.</b> 둘레에서 아무 데나 고른 곳이 {fmt(Math.abs(last.drop), 0)} m {last.drop > 0 ? '낮습니다' : '높습니다'}.</p>
			<p>{last.drop <= 0 ? '더 높은 곳이면 언제나 옮깁니다.' : `온도가 ${deg(last.T)} m라서 ${odds(last.p)} 확률로 받아들입니다. ${last.ok ? '이번에는 내려갔습니다.' : '이번에는 제자리에 머물렀습니다.'}`}</p>
		{:else if n}
			<p>{int(n)}걸음째, 온도는 <b class="num">{deg(T)}</b> m입니다. 50 m 낮은 곳을 고르면 {odds(chance(50, T))} 확률로 내려갑니다.</p>
			<p>지금까지 내리막을 {down}번 받아들였습니다.</p>
		{:else if counting && enough[level]}
			<p>{cool ? `한 걸음에 ${per(cool)}씩 식히며` : '식히지 않고'} 100번 걸어 보니 <b class="num">{table[level][0]}</b>번 {TOP.z} m에서 끝났습니다. 봉우리마다 적힌 숫자가 거기서 끝난 횟수입니다.</p>
			{#if enough[1] && level !== 1}<p>{per(SPEEDS[1])}씩 천천히 식히면 {table[1][0]}번입니다.</p>{/if}
		{:else}
			<p>출발점의 높이는 {fmt(z, 0)} m입니다. 언덕 오르기는 여기서 {hill.length > 1 ? `${fog ? '' : '점선을 따라 '}${hill.length - 1}걸음 만에 ${fmt(HEIGHT[hill[hill.length - 1]], 0)} m 봉우리에 올라 멈춥니다.` : '한 걸음도 떼지 못합니다.'}</p>
			<p>‘실행’을 누르면 온도 {HOT} m에서 시작해 {cool ? `한 걸음에 ${per(cool)}씩 식히며` : '식히지 않고'} 걷습니다. 온도는 내려가는 높이와 견주는 값이라 m로 적습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>둘레 여덟 곳 가운데 아무 데나 한 곳을 골라 높이를 잽니다. 지금보다 높으면 그리로 옮깁니다. 낮으면 확률로 정합니다. 온도가 높을수록 잘 받아들이고, 많이 낮은 곳일수록 덜 받아들입니다. 받아들이지 않으면 제자리에 머물고, 이것도 한 걸음으로 셉니다.</p>
		<p>걸을 때마다 온도를 조금씩 낮춥니다. 뜨거울 때는 내리막도 마다하지 않고 산을 돌아다니고, 다 식으면 언덕 오르기처럼 높은 쪽으로만 갑니다. 천천히 식히면 낮은 봉우리에서 내려와 더 높은 봉우리로 건너갈 시간이 생깁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`p=e^{-\err{\Delta}/T}=e^{-\err{\live{d}{50}}/\live{t}{300}}=\live{p}{85\%}`} live={{ d: fmt(d, 0), t: deg(t), p: pct(chance(d, t), chance(d, t) < 0.1 ? 1 : 0) }} say="받아들일 확률 p는 e의 마이너스 델타 나누기 T 제곱">
			<span class="k-err">Δ</span>는 지금보다 낮아지는 높이, T는 온도입니다. 온도도 높이처럼 m로 잽니다. {fall ? '가장 최근에 낮은 곳을 골랐을 때의 값입니다.' : '처음 온도에서 50 m 낮은 곳을 골랐다면 이렇습니다.'} 낮아지는 높이가 온도와 같으면 37%입니다.
		</Formula>
		<Formula html={tex`T\leftarrow(1-\hand{c})\,T,\qquad\hand{c}=\hand{\live{c}{0.05}}`} live={{ c: cool ? fmt(cool, cool < 0.01 ? 3 : 2) : '0' }} say="온도 T를 1 빼기 c 곱하기 T로 바꾼다">
			한 걸음마다 온도를 <span class="k-hand">c</span>의 비율로 낮춥니다. {!cool ? '지금은 c가 0이라 온도가 그대로입니다.' : `${run.done ? '' : `지금 ${fine(T)} m인 온도는 다음 걸음에 ${fine(T * (1 - cool))} m가 됩니다. `}${HOT} m에서 시작해 ${COLD} m보다 낮아지면 다 식은 것으로 봅니다. 이 속도로는 ${int(cooling(cool))}걸음이 걸립니다.`}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="낮아지는 높이에 따라 받아들일 확률" height={250} x={[0, 240]} y={[0, 1.1]} fy={(v) => pct(v)} xlabel="낮아지는 높이 Δ (m)" ylabel="받아들일 확률 p" vline={fall ? { at: fall.drop, text: `${fmt(fall.drop, 0)} m 낮은 곳` } : undefined} series={[{ name: `지금 온도 ${deg(T)} m`, data: cold, tone: 'model' }, { name: `처음 온도 ${HOT} m`, data: warm, tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>천천히 식혀도 언제나 찾지는 못합니다. 0.2%씩 식혀도 100번에 대여섯 번은 낮은 봉우리에서 끝납니다. 처음 온도와 식히는 속도도 문제마다 사람이 정해야 합니다.</p>
		<p>봉우리가 넷뿐인 이 산에서는 언덕 오르기로 아무 데서나 여러 번 출발하는 편이 빠릅니다. 담금질이 높이를 2,301번 재는 동안 언덕 오르기는 49번쯤 새로 출발할 수 있고, 그러면 거의 틀림없이 꼭대기를 찾습니다. 담금질은 봉우리가 셀 수 없이 많은 문제에 씁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1983년 IBM 연구소의 커크패트릭, 젤라트, 베키가 컴퓨터 부품을 배치하고 선을 잇는 문제와, 여러 도시를 한 번씩 들르는 가장 짧은 길을 찾는 외판원 문제를 이 방법으로 풀어 발표했습니다. 내리막을 확률로 받아들이는 규칙은 1953년에 나온 메트로폴리스 알고리즘에서 가져왔습니다. 체르니도 따로 같은 방법을 생각해 1985년에 발표했습니다.</p>
		<p>영어 이름 annealing은 달군 금속을 천천히 식히는 ‘풀림’을 뜻합니다. 우리말로 굳은 ‘담금질’은 거꾸로 물이나 기름에 넣어 갑자기 식히는 일이라, 이름과 하는 일이 어긋납니다.</p>
	{/snippet}
</Sim>

<style>
	.under { display: grid; gap: 8px 32px; margin-top: 10px; align-items: start; }
	.count p { margin: 2px 0 5px; font-size: 13px; font-weight: 500; line-height: 1.4; }
	.count .hint { font-size: 14px; font-weight: 400; line-height: 1.6; color: var(--ink2); }
	/* 막대 일곱 줄이 옆 그래프보다 길어지지 않게 해서, 세기 시작해도 조작부가 밀리지 않는다 */
	.count :global(.bars) { gap: 0; }
	.count :global(.bars li > *) { padding: 2px 0; }
	@media (min-width: 620px) { .under { grid-template-columns: minmax(0, 1fr) 280px; } }
</style>
