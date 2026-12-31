<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Plot, Handle, Chart, Bars, Player, Slider, Choice, Btn, Formula, Runner, tex, rng, fmt, pct, josa, alpha, type Scale } from '#kit';
	import { Trials, shown } from '../../worlds/mountain/trials.svelte.ts';
	import { ANTS, code, crowd, fade, FLOOR, fresh, ground, length, mark, nearest, odds, PLACES, Q, send, settle, shortest, type Pt, type Tour } from './algo';

	const MORE = 100; // 조작을 바꾼 뒤 이만큼 더 돈다

	let pts = $state.raw(PLACES);
	let rho = $state(0);
	let scent = $state.raw<Float64Array>(fresh(PLACES.length));
	let tours = $state.raw<Tour[]>([]);
	let best = $state.raw<Tour | null>(null);
	let hist = $state.raw<number[]>([]);
	/* 0 이면 돌 차례, 1 이면 날아갈 차례, 2 이면 남길 차례 */
	let phase = $state(0);
	let gen = $state(0);
	let single = $state(false);
	let old = $state.raw<{ scent: Float64Array; rho: number }>({ scent: fresh(PLACES.length), rho: 0 });
	let beside = $state<'none' | 'near' | 'true'>('none');
	let from = $state(0);
	let until = MORE, seed = 10, r = rng(seed);

	const G = $derived(ground(pts)), n = $derived(pts.length);
	const real = $derived(shortest(G)), near = $derived(nearest(G));
	const realL = $derived(length(G, real)), nearL = $derived(length(G, near));
	const bestL = $derived(best ? length(G, best) : Infinity);
	const solved = $derived(bestL < realL + 1e-6);
	const flock = $derived(tours.length ? crowd(tours) : null);

	function act() {
		if (phase === 0) {
			tours = send(G, scent, r);
			const l = length(G, tours[0]);
			if (l < bestL - 1e-9) best = tours[0];
			hist = [...hist, l];
			phase = 1;
		} else if (phase === 1) { old = { scent, rho }; scent = fade(scent, rho); phase = 2; }
		else { scent = mark(G, scent, tours[0]); phase = 0; gen++; }
	}
	const run = new Runner({
		rate: 8,
		step() {
			single = !run.playing;
			act();
			while (!single && phase) act(); // 이어서 돌 때는 한 세대를 통째로
			return phase > 0 || gen < until;
		},
		reset() { r = rng(++seed); scent = fresh(n); tours = []; best = null; hist = []; phase = 0; gen = 0; until = MORE; }
	});
	/* 조작을 바꿔도 쌓인 냄새는 그대로 두고 이어서 돈다 */
	function goOn() { until = gen + MORE; if (run.done) { run.done = false; run.play(); } }
	function move(i: number, p: { x: number; y: number }) {
		pts = pts.map((q, j) => (j === i ? [p.x, p.y] : q));
		hist = []; tours = []; phase = 0; gen = 0;
		goOn();
	}
	function begin(o: { s: number; rho: number; gens?: number }) { pts = PLACES; fixed = PLACES; rho = o.rho; run.reset(); seed = o.s; r = rng(seed); if (o.gens) run.skip(3 * o.gens); single = false; }

	/* 같은 지도에서 씨앗을 바꿔 100번씩 돌려 본 결과 */
	const LEVELS = [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
	const many = new Trials<number>();
	let fixed = $state.raw(PLACES), inView = $state(false);
	$effect(() => {
		if (!inView) return;
		const g = ground(fixed), o = shortest(g), L = length(g, o), key = code(o);
		many.start((i) => { const e = settle(g, LEVELS[i % LEVELS.length], MORE, rng(1000 + Math.floor(i / LEVELS.length))), c = crowd(e.tours); return (e.L < L + 1e-6 ? 1 : 0) + (2 * c.n >= ANTS && code(c.tour) === key ? 2 : 0); }, 100 * LEVELS.length);
	});
	onDestroy(many.stop);
	const times = $derived(Math.floor(many.got.length / LEVELS.length));
	const count = $derived((bit: number) => LEVELS.map((v, k) => { let c = 0; for (let q = 0; q < times; q++) if (many.got[q * LEVELS.length + k] & bit) c++; return [v * 100, times ? (100 * c) / times : NaN] as [number, number]; }));

	const chance = $derived(odds(G, scent, from));
	const order = $derived(chance.map((p, j) => ({ j, p })).sort((a, b) => b.p - a.p).slice(0, 5));
	const to = $derived(order[0].j);
	/* 이번 세대에 가장 짧게 돈 개미가 from 다음에 간 곳까지의 길 */
	const edge = $derived.by(() => {
		if (!tours.length || phase === 1) return null;
		const t = tours[0], j = t[(t.indexOf(from) + 1) % n], was = old.scent[from * n + j], L = length(G, t);
		return { j, was, L, low: was * (1 - old.rho) < FLOOR - 1e-9, now: Math.max(FLOOR, was * (1 - old.rho)) + Q / L };
	});

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const X = (i: number) => s.x(pts[i][0]), Y = (i: number) => s.y(pts[i][1]);
		const loop = (t: Tour, color: string, w: number, dash: number[] = []) => {
			g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath();
			t.forEach((i, k) => (k ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i))));
			g.closePath(); g.stroke(); g.setLineDash([]);
		};
		g.lineCap = 'round'; g.lineJoin = 'round';
		for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
			const v = scent[i * n + j];
			g.strokeStyle = alpha(s.c.model, 0.16 + (0.4 * v) / (v + 1)); g.lineWidth = 0.8 + (17 * v) / (v + 5);
			g.beginPath(); g.moveTo(X(i), Y(i)); g.lineTo(X(j), Y(j)); g.stroke();
		}
		if (beside !== 'none') loop(beside === 'near' ? near : real, beside === 'near' ? s.c.rule2 : s.c.good, 7);
		for (const t of tours) loop(t, s.c.ink2, 1.2, [1, 5]);
		if (best) loop(best, s.c.ink, 2.2);
	}
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '들를 곳 (끌어서 옮길 수 있음)' }, { tone: 'model', text: '굵을수록 냄새가 진한 길', mark: 'line' },
		{ tone: 'ink', text: '지금까지 가장 짧은 차례', mark: 'line' }, { tone: 'ink2', text: '이번 세대 개미들이 돈 길', mark: 'dash' },
		...(beside === 'near' ? [{ tone: 'rule2' as const, text: '늘 가까운 곳부터', mark: 'line' as const }] : beside === 'true' ? [{ tone: 'good' as const, text: '진짜 최단', mark: 'line' as const }] : [])
	]}
	predict={{
		ask: '냄새가 조금도 날아가지 않고 쌓이기만 하면, 개미들은 가장 짧은 차례를 찾아낼까요?',
		options: ['거의 언제나 찾는다. 짧은 길에 냄새가 쌓인다', '못 찾을 때가 더 많다. 먼저 고른 길에 묶인다', '거의 못 찾는다. 끝까지 아무렇게나 돈다'],
		answer: 1,
		because: '처음에 우연히 고른 길에 먼저 냄새가 쌓입니다. 그 길이 다시 뽑히고 또 쌓이니, 가 보지 않은 길은 갈수록 뽑히기 어려워집니다. 100세대씩 100번 돌려 보면 진짜 최단을 찾는 것은 43번입니다. 냄새가 30%씩 날아가게 하면 92번입니다.',
		check: '0%인 채로 실행해 보고, 멈추면 날아가는 냄새를 30%로 올려 보세요. 쌓인 냄새를 그대로 두고 이어서 돕니다.'
	}}
	tries={[
		{ title: '처음부터 30%씩 날아가게 하기', look: '같은 우연으로 시작해도 이번에는 갇히지 않습니다. 26.3 km, 24.2 km, 23.6 km로 몇 번 갈아탄 끝에, 80세대를 넘기면 진짜 최단 22.8 km로 모입니다.', run: () => { beside = 'none'; begin({ s: 10, rho: 0.3 }); run.play(); } },
		{ title: '다 돈 뒤에 10번을 멀리 옮기기', look: '옛 냄새를 따라 29.8 km를 돌다가, 그 냄새가 옅어지면서 새 지도의 진짜 최단 24.7 km로 갈아탑니다. 0%였다면 옛길에서 벗어나기 어렵습니다.', run: () => { beside = 'none'; begin({ s: 10, rho: 0.3, gens: MORE }); move(9, { x: 8.6, y: 4.8 }); fixed = pts; } },
		{ title: '90%씩 날아가게 하기', look: '16세대에 벌써 진짜 최단을 찾습니다. 그런데 남긴 냄새가 금세 사라져 절반쯤은 계속 딴 길로 새고, 46세대부터는 찾은 차례를 한동안 잊기도 합니다.', run: () => { beside = 'none'; begin({ s: 10, rho: 0.9 }); run.play(); } },
		{ title: '늘 가까운 곳부터 들르면', look: '회색 띠가 1번에서 떠나 늘 가장 가까운 곳으로 간 차례입니다. 앞에서는 짧게 가지만, 끝까지 미룬 5번에 들르느라 10번에서 6.6 km를 가로지릅니다.', run: () => { begin({ s: 10, rho: 0.3, gens: MORE }); beside = 'near'; } }
	]}
>
	{#snippet intro()}
		<p>택배 기사가 열 곳을 모두 들르고 처음 자리로 돌아와야 합니다. 도는 차례는 18만 1,440가지입니다. 하나하나 재 보는 대신, 먹이 길에 냄새를 남기는 개미들을 본떠 짧은 차례를 찾습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[0.1, 10.1]} y={[0.3, 5.5]} square axes={false} aspect={2.1} maxHeight={390} label="열 곳을 잇는 길과 냄새를 그린 지도" {draw}>
			{#snippet children(s)}
				{#each pts as p, i (i)}
					<Handle {s} x={p[0]} y={p[1]} r={11} inner={String(i + 1)} label="{i + 1}번 곳" bx={[0.3, 9.9]} by={[0.5, 5.3]} onmove={(q) => move(i, q)} onend={() => { from = i; if (fixed[i][0] !== pts[i][0] || fixed[i][1] !== pts[i][1]) fixed = pts; }} />
				{/each}
			{/snippet}
		</Plot>
		<Chart label="세대마다 가장 짧게 돈 길이" height={150} xlabel="세대" ylabel="한 바퀴 (km)" x={[1, Math.max(MORE, hist.length)]} y={[realL * 0.9, Math.max(nearL * 1.04, ...hist)]}
			series={[{ name: '세대마다 가장 짧게 돈 개미', data: hist.map((v, i) => [i + 1, v]), tone: 'model' }, { name: `늘 가까운 곳부터 ${fmt(nearL, 1)} km`, data: [[1, nearL], [Math.max(MORE, hist.length), nearL]], tone: 'ink3', dash: true }, { name: `진짜 최단 ${fmt(realL, 1)} km`, data: [[1, realL], [Math.max(MORE, hist.length), realL]], tone: 'good', dash: true }]} />
	{/snippet}

	{#snippet controls()}
		<Player {run} />
		<Slider label="한 세대마다 날아가는 냄새" bind:value={rho} min={0} max={0.9} step={0.05} f={(v) => pct(v)} ends={['그대로 남는다', '금세 사라진다']} onchange={goOn} />
		<Choice label="견주어 볼 차례" bind:value={beside} options={[{ value: 'none', label: '없음' }, { value: 'near', label: '가까운 곳부터' }, { value: 'true', label: '진짜 최단' }]} />
		{#if pts !== PLACES}<Btn onclick={() => { pts = PLACES; fixed = PLACES; run.reset(); }}>처음 지도로</Btn>{/if}
	{/snippet}

	{#snippet now()}
		{#if !hist.length}
			{#if best}
				<p>지도가 바뀌어 옛 차례는 <b class="num">{fmt(bestL, 1)}</b> km가 됐습니다. 진짜 최단은 {fmt(realL, 1)} km입니다.</p>
			{:else}
				<p>아직 모든 길의 냄새가 똑같이 옅습니다. 1번에서 떠나 늘 가장 가까운 곳부터 들르면 한 바퀴가 <b class="num">{fmt(nearL, 1)}</b> km입니다.</p>
				<p>개미 여섯 마리가 이보다 짧은 차례를 찾는지 보세요. 여섯 마리가 모두 한 바퀴씩 돌면 한 세대입니다.</p>
			{/if}
		{:else if phase === 1}
			<p><b>돌기.</b> 여섯 마리가 저마다 한 바퀴를 돌았습니다. 가장 짧게 돈 개미는 <b class="num">{fmt(length(G, tours[0]), 1)}</b> km, 가장 길게 돈 개미는 {fmt(length(G, tours[ANTS - 1]), 1)} km입니다.</p>
			<p>도는 동안에는 냄새를 남기지 않습니다.</p>
		{:else if phase === 2}
			<p><b>날아가기.</b> {rho ? `모든 길의 냄새가 ${pct(rho)}씩 옅어졌습니다.` : '0%라서 어느 길의 냄새도 옅어지지 않습니다.'}</p>
		{:else}
			{#if single}<p><b>남기기.</b> 가장 짧게 돈 개미가 지나간 길마다 냄새를 <b class="num">{fmt(Q / length(G, tours[0]), 2)}</b>씩 더했습니다. 짧게 돌수록 많이 남깁니다.</p>{/if}
			<p><b class="num">{gen}</b>세대를 돌았습니다. 지금까지 가장 짧은 차례는 <b class="num">{fmt(bestL, 1)}</b> km{solved ? '로, 진짜 최단과 같습니다.' : `이고, 진짜 최단보다 ${pct(bestL / realL - 1)} 깁니다.`}</p>
			<p>{flock!.n === ANTS ? '이번 세대에는 여섯 마리가 모두 같은 차례로 돌았습니다.' : flock!.n > 1 ? `이번 세대에는 여섯 마리 가운데 ${josa(flock!.n + '마리', '이')} 같은 차례로 돌았습니다.` : '이번 세대에는 여섯 마리가 모두 다르게 돌았습니다.'}</p>
			{#if run.done}
				{#if rho === 0 && !solved}<p>냄새가 쌓이기만 해서 처음에 굵어진 길이 자꾸 다시 뽑힙니다. 날아가는 냄새를 올려 보세요.</p>
				{:else if rho === 0}<p>이번에는 운이 좋았습니다. ‘처음으로’를 눌러 몇 번 더 해 보세요.</p>
				{:else if !solved}<p>찾지 못할 때도 있습니다. ‘처음으로’를 누르면 다른 우연으로 다시 시작합니다.</p>{/if}
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>개미 여섯 마리가 저마다 한 바퀴를 <b>돕니다</b>. 다음에 갈 곳은 제비를 뽑아 정하는데, 냄새가 진하고 가까운 곳일수록 잘 뽑힙니다. 모두 돌고 나면 모든 길의 냄새가 조금씩 <b>날아갑니다</b>. 그런 다음 가장 짧게 돈 개미만 지나온 길에 냄새를 <b>남깁니다</b>. 여기까지가 한 세대입니다.</p>
		<p>진짜 개미는 걸으면서 냄새를 뿌리지만 여기서는 한 바퀴를 다 돈 뒤에 남깁니다. 끝까지 돌아 보아야 얼마나 짧은 차례였는지 알고, 짧을수록 많이 남길 수 있기 때문입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`p(i\to j)=\frac{\model{\tau_{ij}}\,/\,d_{ij}}{\sum_{k}\model{\tau_{ik}}\,/\,d_{ik}}`} say="i에 선 개미가 j로 갈 확률은, 두 곳 사이의 냄새 타우를 거리 d로 나눈 값을, 갈 수 있는 모든 곳의 같은 값을 더한 것으로 나눈 값">
			<span class="k-model">τ</span>(타우)는 두 곳 사이의 냄새, d는 거리, k는 아직 들르지 않은 곳들입니다. 냄새를 거리로 나눈 값이 큰 곳일수록 잘 뽑힙니다. {from + 1}번에서 막 떠나는 개미가 갈 만한 곳은 지금 이렇습니다.
		</Formula>
		<div class="next"><Bars label="{from + 1}번에서 다음에 갈 곳의 확률" items={order.map((o) => ({ label: `${o.j + 1}번`, value: o.p, note: o.j === to ? `냄새 ${fmt(scent[from * n + o.j], 2)} ÷ 거리 ${fmt(G.d[from * n + o.j], 1)}` : undefined }))} max={1} f={(v) => pct(v)} labelWidth="3em" /></div>
		<Formula html={tex`\begin{aligned}\model{\tau}\ &\leftarrow\ (1-\hand{\rho})\,\model{\tau}+\frac{Q}{L}\\[2pt] \live{v}{\text{–}}\ &=\ (1-\hand{\live{r}{0.00}})\times\live{t}{\text{–}}+\frac{25}{\live{L}{\text{–}}}\end{aligned}`} live={{ r: fmt(edge ? old.rho : rho), t: fmt(edge ? edge.was : FLOOR), L: edge ? fmt(edge.L, 1) : '?', v: edge ? fmt(edge.now) : '?' }} say="타우를, 1 빼기 로를 곱한 타우에 Q 나누기 L을 더한 값으로 바꾼다">
			<span class="k-hand">ρ</span>(로)만큼 날아가고, 길이 L로 돈 개미가 지나간 길에만 Q ÷ L이 더해집니다. Q는 정해 둔 수로 여기서는 25입니다. {edge ? `아래 줄은 이번 세대의 ${from + 1}번과 ${edge.j + 1}번 사이 길입니다.` : '한 세대를 돌면 물음표 자리가 채워집니다.'} 냄새는 0.05까지만 옅어지므로, 안 가 본 길도 가끔 뽑힙니다.{edge?.low ? ' 지금은 앞의 곱이 0.05보다 작아 0.05로 놓고 더했습니다.' : ''}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div {@attach shown(() => (inView = true))}>
			<Chart label="날아가는 냄새에 따라 가장 짧은 차례를 찾은 횟수" height={270} xlabel="한 세대마다 날아가는 냄새 (%)" ylabel="100번 가운데 몇 번" x={[0, 90]} y={[0, 100]} empty="100번씩 돌려 보는 중입니다"
				series={[{ name: '가장 짧은 차례를 찾았다', data: count(1), tone: 'good' }, { name: '개미 절반 이상이 그 차례로 모였다', data: count(2), tone: 'model' }]} vline={{ at: rho * 100, text: `지금 ${pct(rho)}` }} />
		</div>
		<p class="small">이 지도에서 우연을 바꿔 가며 {times < 100 ? `${times}번째 돌려 보는 중입니다` : '100번씩 돌려 센 결과입니다'}. 한 번에 {MORE}세대를 돕니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>가장 짧다는 보장은 없습니다. 열 곳이라면 정확한 답을 바로 계산할 수 있어 개미가 필요 없습니다. 이 쪽의 ‘진짜 최단’도 그렇게 구했습니다. 스무 곳만 되어도 차례가 6경 가지를 넘으니, 들를 곳이 아주 많아 정확한 계산을 포기할 때 쓸모가 있습니다.</p>
		<p>처음 발표된 방식에서는 모든 개미가 냄새를 남겼습니다. 여기서는 뒤에 나온 방식대로 가장 짧게 돈 개미만 남깁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1991년 파리에서 열린 유럽 인공 생명 학회에서 이탈리아 밀라노 공과대학의 알베르토 콜로르니, 마르코 도리고, 비토리오 마니에초가 여러 도시를 한 번씩 도는 짧은 차례를 찾는 방법으로 발표했습니다.</p>
		<p>1989년에 나온 실험에서 진짜 아르헨티나개미 떼도 길이가 다른 두 갈래 다리를 놓아 주면 짧은 쪽으로 모였습니다. 그런데 긴 길에 냄새가 먼저 쌓인 뒤 짧은 길을 열어 주면 대부분 긴 길을 떠나지 못했습니다.</p>
	{/snippet}
</Sim>

<style>
	.next { margin: 12px 0 26px; }
	.small { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
