<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, M, Runner, tex, itex, dot, fmt, pct } from '#kit';
	import { DIM, SOURCE } from '../../worlds/dimension/digits.ts';
	import Plane from './Plane.svelte';
	import Sixty from './Sixty.svelte';
	import { COV, FEW, HALVES, INK, TOTAL, many } from './data.ts';
	import { along, cloud, fitted, missed, RAD, shadows, spread, split, turn, whole, widest, wrap } from './algo.ts';

	const q = cloud(INK), all = whole(q), best = widest(q), line = fitted(q), START = 118;
	const p = many();
	const most = (p.values[0] + p.values[1]) / p.total;

	let view = $state<'plane' | 'sixty'>('plane');
	let way = $state<'shadow' | 'fit'>('shadow');
	let deg = $state(START);
	let moved = $state(false);
	let seen = $state.raw<boolean[]>([]);
	let one = $state(3); // 고른 글씨 (56장 가운데)
	let many1 = $state(0); // 고른 글씨 (400장 가운데)
	let axes = $state.raw<Float64Array[]>(HALVES);

	const blank = () => Array.from({ length: 181 }, (_, d) => Math.abs(d - START) <= 6);
	seen = blank();
	/** 지나온 각도를 모두 표시한다. 180도에서 0도로 넘어가는 것도 이어진 것으로 본다 */
	function go(to: number) {
		const next = seen.slice(), d = ((to - deg + 90) % 180 + 180) % 180 - 90, n = Math.max(1, Math.ceil(Math.abs(d)));
		for (let i = 0; i <= n; i++) { const v = wrap(deg + (d * i) / n); next[Math.floor(v)] = next[Math.ceil(v)] = true; if (v < 1 || v > 179) next[0] = next[180] = true; }
		seen = next; deg = to;
	}
	function hold(to: number) { run.pause(); run.count = 0; run.done = false; moved = true; go(wrap(to)); }

	const run = new Runner({
		rate: 14,
		step() {
			if (view === 'sixty') {
				/* 처음에는 조금씩, 갈수록 크게 돌린다. 거의 다 돌면 정확한 답에 맞춘다 (지금 지도가 뒤집히지 않는 쪽으로) */
				const next = turn(COV, axes, Math.min(1000, 0.15 * 1.12 ** run.count)), more = run.count < 6 || keptBy(next) - keptBy(axes) > 1e-6;
				axes = more ? next : next.map((u, k) => { const a = p.axes[k], s = Math.sign(dot(u, a)); return a.map((v) => v * s); });
				return more;
			}
			moved = true;
			if (way === 'shadow') {
				/* 가장 좁은 방향에 딱 서 있으면 어느 쪽으로도 기울지 않는다. 살짝 밀어 준다 */
				const from = Math.abs(((deg - best) % 180 + 180) % 180 - 90) < 0.6 ? deg - 1 : deg;
				const [u] = turn([q.a, q.b, q.b, q.c], [[Math.cos(from * RAD), Math.sin(from * RAD)]], 0.07);
				const to = wrap(Math.atan2(u[1], u[0]) / RAD), more = Math.abs(((to - deg + 90) % 180 + 180) % 180 - 90) > 0.12;
				go(more ? to : best);
				return more;
			}
			/* 회귀: 기울기를 조금씩 고쳐 위아래로 벗어난 만큼을 줄인다 */
			const t = Math.tan(Math.min(89, Math.abs(deg - 90) < 1 ? 89 : deg) * RAD), to = Math.atan(t - 0.12 * (t - q.b / q.a)) / RAD, more = Math.abs(wrap(to) - deg) > 0.12;
			go(more ? wrap(to) : line);
			return more;
		},
		reset() { deg = START; seen = blank(); moved = false; axes = HALVES; }
	});
	const keptBy = (u: readonly Float64Array[]) => (along(COV, u[0]) + along(COV, u[1])) / TOTAL;
	const kept = $derived(view === 'plane' ? spread(q, deg) / all : keptBy(axes));
	const settled = $derived(view === 'sixty' && most - kept < 5e-4);
	/* 화면에 적힌 두 자리 수끼리 더해도 맞도록 반올림한 값으로 셈한다 */
	const two = (v: number) => Math.round(v * 100) / 100;
	const away = (a: number, b: number) => Math.abs(((a - b + 90) % 180 + 180) % 180 - 90);
	const right = $derived(split(shadows(q, deg), FEW.y.map((d) => d === 3)));

	function show(v: 'plane' | 'sixty') { run.reset(); view = v; }
	function measure(v: 'shadow' | 'fit') { run.pause(); run.count = 0; run.done = false; way = v; seen = Array.from({ length: 181 }, (_, d) => Math.abs(d - deg) <= 6); moved = true; }
</script>

<Sim
	legend={view === 'sixty' ? undefined : [{ tone: 'hand', text: '돌릴 직선', mark: 'line' }, ...(way === 'shadow' ? [{ tone: 'model', text: '직선에 떨어진 그림자' } as const, { tone: 'err', text: '고른 글씨에서 사라지는 거리', mark: 'line' } as const] : [{ tone: 'err', text: '위아래로 벗어난 만큼', mark: 'line' } as const])]}
	predict={{
		ask: '두 숫자를 하나로 줄이면 점들의 차이는 많아야 얼마나 남을까요?',
		options: ['절반쯤', '80%쯤', '거의 모두'],
		answer: 1,
		because: '숫자를 반으로 줄였으니 차이도 반만 남을 것 같지만, 위쪽 잉크가 많은 글씨는 아래쪽 잉크도 많은 편이라 점들이 비스듬히 길게 늘어서 있습니다. 그 방향으로 직선을 놓으면 차이의 80%가 그림자에 남습니다.',
		check: '직선을 돌리면서 ‘직선의 각도마다 남는 차이’가 가장 높아지는 각도를 찾아보세요.'
	}}
	tries={[
		{ title: '회귀 직선과 견주기', look: '회귀 직선은 위쪽 잉크로 아래쪽 잉크를 맞히는 직선이라 점에서 위아래로 거리를 잽니다. 재는 법만 바꾸었는데 답이 51도에서 34도로 눕습니다. 점선이 그림자가 가장 넓은 방향입니다.', run: () => { show('plane'); way = 'shadow'; hold(best); measure('fit'); seen = seen.map(() => true); run.play(); } },
		{ title: '3과 6이 갈라지는 방향 보기', look: '그림자가 가장 좁은 방향인데, 눕혀서 쌓은 모습을 보면 3은 왼쪽, 6은 오른쪽으로 갈라집니다. 가장 넓은 방향에서는 둘이 섞여 있었습니다. 넓게 퍼지는 방향이 늘 알고 싶은 방향은 아닙니다.', run: () => { show('plane'); way = 'shadow'; hold(wrap(best + 90)); seen = seen.map(() => true); } },
		{ title: '64칸을 모두 써서 지도 만들기', look: '위쪽과 아래쪽 잉크로 만든 지도에서 시작해 가장 넓게 퍼지는 두 방향으로 돌아갑니다. 뭉쳐 있던 점이 펴지면서 0과 1이 양 끝으로 갈라집니다.', run: () => { show('sixty'); run.play(); } }
	]}
	data={SOURCE}
>
	{#snippet intro()}
		<p>3과 6을 쓴 손글씨 56장을 한 장마다 숫자 두 개로 적었습니다. 위쪽 반과 아래쪽 반에 묻은 잉크의 양입니다. 이 둘을 하나로 줄이려고, 점들의 그림자를 직선에 떨어뜨리고 그 자리만 적습니다.</p>
	{/snippet}

	{#snippet stage()}
		{#if view === 'plane'}<Plane {q} {deg} {way} {seen} {moved} picked={one} onturn={hold} onpick={(i) => (one = i)} />
		{:else}<Sixty {axes} {p} picked={many1} onpick={(i) => (many1 = i)} keep={pct(kept, 1)} {settled} />{/if}
	{/snippet}

	{#snippet controls()}
		<Player {run} always={moved} play={view === 'plane' && way === 'fit' ? '덜 벗어나게' : '더 넓게 돌리기'} step="조금만" />
		{#if view === 'plane'}<Slider label="직선의 방향" value={Math.round(deg)} min={0} max={179} f={(v) => v + '도'} onchange={hold} />{/if}
		<Choice label="한 장을 적은 숫자" hideLabel value={view} options={[{ value: 'plane', label: '숫자 2개 (위·아래 잉크)' }, { value: 'sixty', label: '숫자 64개 (모든 칸)' }]} onchange={show} />
		{#if view === 'plane'}<Choice label="점에서 직선까지 재는 법" hideLabel value={way} options={[{ value: 'shadow', label: '직각으로 재기' }, { value: 'fit', label: '위아래로 재기 (회귀)' }]} onchange={measure} />{/if}
	{/snippet}

	{#snippet now()}
		{#if view === 'sixty'}
			{#if settled}
				<p>64칸으로 만들 수 있는 방향 가운데 가장 넓게 퍼지는 둘을 찾았습니다. 차이의 <b class="num">{pct(kept, 1)}</b>가 남고 나머지는 사라졌습니다.</p>
				<p>0과 1은 양 끝으로 갈라졌지만 3과 8은 한데 섞여 있습니다. 둘을 가르던 차이는 버린 방향에 있습니다.</p>
			{:else if run.count === 0}
				<p>가로는 위쪽 반, 세로는 아래쪽 반의 잉크입니다. 차이의 <b class="num">{pct(kept, 1)}</b>만 남아 숫자 열 가지가 뒤섞여 있습니다.</p>
			{:else}
				<p>두 방향을 더 넓게 퍼지는 쪽으로 돌리고 있습니다. 남은 차이가 <b class="num">{pct(kept, 1)}</b>로 늘었습니다.</p>
			{/if}
		{:else if way === 'fit'}
			{#if away(deg, line) < 1.5}
				<p>위아래로 벗어난 정도가 <b class="num">{fmt(missed(q, deg), 2)}</b>로 가장 작습니다. 위쪽 잉크로 아래쪽 잉크를 맞히는 회귀 직선입니다.</p>
				<p>그림자가 가장 넓은 직선보다 {Math.round(best - line)}도 누웠습니다.</p>
			{:else}
				<p>위아래로 벗어난 만큼을 제곱해서 평균 내면 {#if missed(q, deg) < 100}<b class="num">{fmt(missed(q, deg), 2)}</b>입니다.{:else}아주 큰 값입니다. 곧추선 직선으로는 위아래를 잴 수 없습니다.{/if}</p>
				<p>가장 작은 값은 {Math.round(line)}도에서 {fmt(missed(q, line), 2)}입니다.</p>
			{/if}
		{:else if away(deg, best) < 1.5}
			<p>그림자가 가장 넓게 퍼지는 방향입니다. 숫자 두 개를 하나로 줄였는데 차이의 <b class="num">{pct(kept)}</b>가 남았습니다.</p>
			<p>굵게 쓴 글씨가 오른쪽 위, 가늘게 쓴 글씨가 왼쪽 아래에 있습니다. 새 숫자 하나는 위아래 잉크를 모두 더한 것에 가깝습니다.</p>
		{:else if away(deg, wrap(best + 90)) < 1.5}
			<p>그림자가 가장 좁게 퍼지는 방향입니다. 차이의 <b class="num">{pct(kept)}</b>만 남았습니다.</p>
			<p>그런데 이 그림자 하나로 3과 6을 가르면 56장 가운데 <b class="num">{right}</b>장을 맞힙니다. 가장 넓은 방향에서는 {split(shadows(q, best), FEW.y.map((d) => d === 3))}장뿐입니다.</p>
		{:else}
			<p>직선이 <b class="num">{Math.round(deg)}</b>도로 놓여 있습니다. 그림자에는 차이의 <b class="num">{pct(kept)}</b>가 남고, {pct(1 - kept)}는 사라졌습니다.</p>
			<p>{kept < 0.5 ? '서로 멀리 있던 점들의 그림자가 한데 겹쳤습니다.' : '점이 길게 늘어선 쪽에 가까워서 그림자도 넓게 퍼집니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>점마다 직선에 직각으로 그림자를 내립니다. 그림자가 놓인 자리가 새 숫자 하나입니다. 그림자가 넓게 퍼질수록 점들의 차이가 많이 남고, 겹칠수록 많이 사라집니다. 가장 넓게 퍼지는 방향이 <b>첫째 주성분</b>입니다. 그 방향과 직각인 방향 가운데 가장 넓은 것이 둘째 주성분이고, 이렇게 이어 갑니다. PCA는 주성분 분석을 뜻하는 영어(principal component analysis)의 머리글자입니다.</p>
		<p>칸이 64개여도 하는 일은 같습니다. 방향 하나는 칸마다 곱하는 수 64개이고, 곱해서 모두 더한 값이 그림자의 자리입니다. 모든 방향을 하나씩 재 볼 수는 없으니, 그림자가 더 넓게 퍼지는 쪽으로 방향을 조금씩 돌리기를 되풀이합니다. 아래 그래프를 보면 64개 가운데 10개만 남겨도 차이의 67%가 남습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\frac1n\sum_i\model{z_i}^2+\frac1n\sum_i\err{d_i}^2=\model{\live{s}{1.55}}+\err{\live{d}{3.99}}=\live{t}{5.54}`} live={{ s: fmt(two(spread(q, deg))), d: fmt(two(all) - two(spread(q, deg))), t: fmt(all) }} say="그림자가 퍼진 정도와 직선까지 거리 제곱의 평균을 더하면 언제나 같은 값">
			왼쪽은 <span class="k-model">그림자가 퍼진 정도</span>(자리를 제곱한 것의 평균), 가운데는 <span class="k-err">직선까지 거리</span>를 제곱한 것의 평균입니다. <M t={itex`n`} say="엔" />은 글씨의 수 {q.pts.length}입니다. 둘은 점과 한가운데를 이은 선을 빗변으로 하는 직각삼각형의 두 변이라서, 직선을 어떻게 돌려도 합이 같습니다. 그래서 가장 넓게 퍼지는 직선이 점들에 가장 가까운 직선이기도 합니다. ‘남는 차이’는 앞의 값을 합으로 나눈 {pct(spread(q, deg) / all)}입니다.
		</Formula>
		<Formula html={tex`\model{z}=(x_1-\bar x_1)\cos\hand{\live{a}{118}^\circ}+(x_2-\bar x_2)\sin\hand{\live{a}{118}^\circ}`} live={{ a: Math.round(deg) }} say="그림자의 자리 z는 두 숫자에서 평균을 빼고 각도의 코사인과 사인을 곱해 더한 값">
			<span class="k-model">그림자의 자리</span>입니다. <M t={itex`x_1`} say="엑스 일" />은 위쪽 반의 잉크, <M t={itex`x_2`} say="엑스 이" />는 아래쪽 반의 잉크이고, 위에 줄을 그은 것은 56장의 평균입니다. 평균을 뺀 두 숫자에 <span class="k-hand">직선의 방향</span>이 정한 수를 곱해 더합니다. 칸이 64개면 곱해서 더할 것도 64개로 늘어납니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="남긴 숫자의 수에 따라 남는 차이" series={[{ name: '남는 차이 (%)', data: [[0, 0] as const, ...p.values.map((_, k) => [k + 1, (p.values.slice(0, k + 1).reduce((s, v) => s + v, 0) / p.total) * 100] as const)], tone: 'model' }]} y={[0, 100]} zero height={250} xlabel="64개 가운데 남긴 숫자의 수" ylabel="남는 차이 (%)" x={[0, DIM]} vline={{ at: 2, text: `2개면 ${pct(most, 1)}` }} />
	{/snippet}

	{#snippet limit()}
		<p>많이 퍼진 방향이 중요한 방향이라고 여길 뿐, 어떤 차이가 쓸모 있는지는 모릅니다. 그림자는 곧은 빛으로만 비추므로 휘어지거나 말린 모양은 펴지 못합니다.</p>
		<p>숫자의 단위에도 휘둘립니다. 한쪽만 밀리미터로 적으면 그쪽이 훨씬 넓게 퍼진 것으로 보입니다. 단위가 다른 숫자들은 눈금을 고르게 맞춘 다음에 씁니다. 여기서 쓴 글씨는 28×28칸짜리를 8×8칸으로 줄인 것입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1901년 영국의 칼 피어슨이 공간에 흩어진 점들에 가장 가까운 직선과 평면을 찾는 문제를 풀었습니다. 위아래가 아니라 직선까지 직각으로 잰 거리를 줄이는 방법이었습니다. 1933년에는 해럴드 호텔링이 시험 점수처럼 서로 얽힌 여러 숫자를 몇 개로 줄이려고 이 방법을 따로 발전시켰고, 주성분이라는 이름을 붙였습니다.</p>
	{/snippet}
</Sim>
