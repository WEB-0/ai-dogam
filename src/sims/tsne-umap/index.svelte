<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { Sim, Pixels, Bars, Player, Slider, Choice, Chart, Formula, M, Runner, tex, itex, fmt, int, josa, mean, type Scale } from '#kit';
	import { sheet, SIDE, SOURCE } from '../../worlds/dimension/digits.ts';
	import { affinity, around, EARLY, END, kept, lumps, regard, tie, trio, Tsne, Umap, web, type Layout } from './algo.ts';
	import { field, SHEETS, TEN, type Key } from './data.ts';
	import { FIRST, LOSS } from './start.ts';
	import PointMap from './PointMap.svelte';

	type Way = 'tsne' | 'umap';
	const COUNTS = [2, 3, 5, 10, 20, 30, 50, 100], NAMES = ['기준', '넓은 무리', '먼 무리'];
	const SNE = 't-\u2060SNE'; // script 안의 이름은 저절로 붙지 않아 직접 붙인다
	const SIX = 128, SLANT = 32, LONE = 237; // 처음에 고른 6, 1 무리에 들어간 5, 한 덩어리에서 고른 점
	const CORE = [0, 131]; // 세 무리에서 기준 무리와 넓은 무리의 한가운데 점

	let key = $state<Key>('digits');
	let way = $state<Way>('tsne');
	let dial = $state(COUNTS.indexOf(10));
	let pick = $state.raw<Record<Key, number>>({ digits: SIX, even: LONE, three: CORE[0] });
	let at = $state.raw<ArrayLike<number>>(FIRST);
	let moves = $state(END);
	let loss = $state(LOSS);

	const f = $derived(field(key)), count = $derived(COUNTS[dial]), me = $derived(pick[key]);
	const name = $derived(way === 'tsne' ? SNE : 'UMAP'), other = $derived(key === 'digits' ? 'PCA 지도' : '원래 자리');
	const settled = $derived(moves >= END);

	/* 이웃으로 보는 정도는 자료와 이웃의 수가 그대로면 다시 셈하지 않는다 */
	let map: Layout, done: { id: string; P: Float64Array } | undefined;
	function begin() {
		if (way === 'tsne') {
			const id = key + count;
			if (done?.id !== id) done = { id, P: affinity(f.D, f.n, count) };
			map = new Tsne(done.P, f.start);
		} else map = new Umap(web(f.D, f.n, count), f.start);
		show();
	}
	/* 손실은 아래 식에만 나오는데, 셈하는 데 점을 두 번 옮기는 것보다 오래 걸린다. 움직이는 동안에는 여섯 단계에 한 번만 셈하고 멈추면 바로 맞춘다 */
	function show() { at = map.at.slice(); moves = map.it; if (!run.playing || run.count % 6 === 0) cost(); }
	function cost() { if (map instanceof Tsne) loss = map.loss(); }
	const run = new Runner({
		rate: 45,
		step() {
			if (settled) begin();
			/* 무리가 모이는 처음은 천천히, 갈수록 빨리 보여 준다. 이웃이 많으면 이은 선도 많아 한 번에 덜 옮긴다 */
			const n = way === 'umap' ? (count > 30 ? 2 : 3) : moves < EARLY + 10 ? 1 : moves < 150 ? 2 : 6;
			let more = true;
			for (let k = 0; k < n && more; k++) more = map.step();
			show();
			if (more) return;
			/* 다 놓은 뒤에도 바로 다시 해 볼 수 있게 둔다 */
			queueMicrotask(() => { run.count = 0; run.done = false; });
			return false;
		},
		reset: begin
	});
	$effect(() => { if (!run.playing) untrack(cost); });
	function go() { run.reset(); if (prefersReducedMotion.current) run.skip(END); else run.play(); }
	function start(k: Key, w: Way, n: number, who = pick[k]) { key = k; way = w; dial = COUNTS.indexOf(n); pick = { ...pick, [k]: who }; go(); }
	const choose = (i: number) => (pick = { ...pick, [key]: i });

	/* 고른 점에서 본디 가장 가까운 열 점과, 그 가운데 두 지도에서도 가장 가까운 열 점에 드는 것 */
	const ten = $derived(Array.from(f.near.subarray(me * TEN, (me + 1) * TEN)));
	const near = $derived(new Set(around(at, me, TEN))), nearOther = $derived(new Set(around(f.start, me, TEN)));
	const stay = $derived(ten.filter((j) => near.has(j)).length), stayOther = $derived(ten.filter((j) => nearOther.has(j)).length);
	const avg = $derived(settled ? mean(kept(f.near, at, TEN)) : 0), avgOther = $derived(mean(f.base));
	const pieces = $derived(key === 'even' ? lumps(at) : 1);
	const mine = $derived(trio(at)), truth = $derived(trio(f.start));
	const times = (v: number) => fmt(v, 1) + '배';

	/* 고른 점에서 나머지까지의 거리와, 그 거리를 이웃으로 보는 정도 */
	const sorted = (i: number) => Array.from({ length: f.n }, (_, j) => j).filter((j) => j !== i).sort((a, b) => f.D[i * f.n + a] - f.D[i * f.n + b]);
	const order = $derived(sorted(me)), far = $derived(order.map((j) => Math.sqrt(f.D[me * f.n + j])));
	const share = $derived.by(() => { const p = new Float64Array(f.n), b = regard(f.D, f.n, me, count, p); return { p: p[order[0]], width: Math.sqrt(1 / (2 * b)) }; });
	const tied = $derived(tie(far.slice(0, count)));
	/** 점 i 에서 이웃 n 개를 볼 때. 가장 가까운 점을 이웃으로 보는 정도를 100으로 맞춘다 */
	function curve(n: number, i = me): (readonly [number, number])[] {
		const all = i === me ? order : sorted(i), d = all.map((j) => Math.sqrt(f.D[i * f.n + j]));
		if (way === 'umap') { const { w } = tie(d.slice(0, n)); return d.map((v, q) => [v, q < n ? 100 * w[q] : 0]); }
		const p = new Float64Array(f.n);
		regard(f.D, f.n, i, n, p);
		return all.map((j, q) => [d[q], (100 * p[j]) / p[all[0]]]);
	}
	/** 곡선이 1 아래로 내려가기 바로 앞의 거리 */
	const reach = (c: readonly (readonly [number, number])[]) => c.findLast((p) => p[1] >= 1)?.[0] ?? 0;
	const WINDOW = 6; // 세 무리에서는 넓은 무리까지만 보인다. 먼 무리는 25만큼 떨어져 있다
	const lines = $derived(
		key === 'three'
			? [{ name: '기준 무리의 한 점', tone: 'c1' as const, data: curve(count) }, { name: '넓은 무리의 한 점', tone: 'c2' as const, data: curve(count, CORE[1]) }].map((l) => ({ ...l, data: l.data.filter((p) => p[0] <= WINDOW) }))
			: [{ name: `지금 (이웃 ${count}개)`, tone: 'model' as const, data: curve(count) }, ...[3, 100].filter((n) => n !== count).map((n) => ({ name: `이웃 ${n}개`, tone: 'ink3' as const, dash: n === 3, data: curve(n) }))]
	);
	const edge = $derived(lines.map((l) => reach(l.data))), lost = $derived(lines[0].data.filter((p) => p[1] < 1).length);
	const unit = $derived(key === 'digits' ? '글씨' : '점'), one = $derived(key === 'three' ? '기준 무리의 한 점' : '고른 ' + unit);
</script>

{#snippet gaps(s: Scale, pos: ArrayLike<number>, t: { mid: [number, number][]; far: number })}
	{#each [1, 2] as k (k)}
		{const x1 = $derived(s.x(t.mid[0][0])), y1 = $derived(s.y(t.mid[0][1])), x2 = $derived(s.x(t.mid[k][0])), y2 = $derived(s.y(t.mid[k][1]))}
		<line class="gap" {x1} {y1} {x2} {y2} />
		<text class="tag" x={(x1 + x2) / 2} y={(y1 + y2) / 2 + 5}>{k === 1 ? '1배' : times(t.far)}</text>
	{/each}
	{#each NAMES as text, k (k)}
		{const low = $derived(Math.max(...Array.from({ length: 100 }, (_, i) => s.y(pos[2 * (100 * k + i) + 1]))))}
		<text class="tag who" x={s.x(t.mid[k][0])} y={Math.min(s.h - 3, low + 20)}>{text}</text>
	{/each}
{/snippet}

<Sim
	legend={key === 'three'
		? [{ tone: 'c1', text: '기준 무리' }, { tone: 'c2', text: '넓은 무리', mark: 'tri' }, { tone: 'c3', text: '먼 무리', mark: 'square' }]
		: key === 'even'
			? [{ tone: 'hand', text: '고른 점', mark: 'ring' }, { tone: 'ink', text: '원래 가장 가까운 열 점', mark: 'line' }]
			: [{ tone: 'hand', text: '고른 글씨', mark: 'ring' }, { tone: 'ink', text: '64칸이 가장 비슷한 열 장', mark: 'line' }]}
	predict={{
		ask: '빈틈없이 고르게 흩뿌린 점 300개가 있습니다. 이웃을 3개씩만 보게 하면 ' + SNE + '는 이 점들을 어떻게 놓을까요?',
		options: ['고르게 퍼진 한 덩어리로 놓는다', '토막토막 끊어진 여러 덩어리로 놓는다', '모두 한가운데에 모은다'],
		answer: 1,
		because: '가까운 점 서너 개만 곁에 있으면 되니, 이웃으로 이어지지 않은 자리는 벌어져도 상관없습니다. 그래서 자료에 없던 틈이 생기고 무리가 여럿 있는 것처럼 보입니다.',
		check: '‘한 덩어리’를 고르고 이웃의 수를 3과 20으로 바꾸어 보세요.'
	}}
	change={{ from: 'pca', text: '모든 글씨를 똑같은 두 방향에 비추지 않습니다. 글씨마다 이웃을 정해 두고, 이웃이 곁에 오도록 점을 조금씩 옮깁니다.' }}
	tries={[
		{ title: '한 덩어리를 이웃 3개로 놓기', look: '평면에 고르게 퍼져 있던 점 300개가 열 개 넘는 토막으로 끊어집니다. 원래 자리에는 이런 틈이 없습니다. 이웃의 수를 20으로 올리면 다시 둥근 한 덩어리가 됩니다.', run: () => start('even', 'tsne', 3) },
		{ title: '크기와 거리가 다른 세 무리 놓기', look: `원래는 넓은 무리가 기준 무리보다 세 배 넓고, 먼 무리는 넓은 무리보다 다섯 배 멀리 있습니다. ${SNE} 지도에서는 셋이 같은 크기로, 서로 같은 거리에 놓입니다. 이름표를 떼면 어느 무리가 넓고 먼지 알 수 없습니다.`, run: () => start('three', 'tsne', 20) },
		{ title: '1 무리에 들어간 5 고르기', look: '비스듬히 눕혀 쓴 5입니다. 64칸을 견주면 가장 비슷한 열 장 가운데 여덟 장이 1이라서 1 곁에 놓였습니다. 지도는 어느 글씨가 어떤 숫자인지 모르고 칸의 진하기만 봅니다.', run: () => start('digits', 'tsne', 10, SLANT) },
		{ title: 'UMAP으로 놓기', look: `UMAP도 같은 숫자끼리 모읍니다. 비슷한 열 장 가운데 곁에 남은 것은 평균 5.3장으로 ${SNE}의 5.4장과 비슷합니다. 이웃끼리는 조금 더 촘촘하게 붙습니다.`, run: () => start('digits', 'umap', 10, SIX) }
	]}
	data={SOURCE}
	pre="처음 화면의 {SNE} 지도"
>
	{#snippet intro()}
		<p>8×8칸 손글씨 한 장은 숫자 64개, 곧 64차원의 점 하나입니다. PCA로 비추면 다른 글씨가 한자리에 겹칩니다. 이번에는 비슷한 글씨가 곁에 오도록 점 400개를 조금씩 옮깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<!-- 조작부에 두면 휴대전화에서 높이가 32%를 넘어 화면 아래에 붙지 않는다 -->
		<div class="picks">
			<Choice label="놓을 자료" hideLabel bind:value={key} options={[{ value: 'digits', label: '손글씨 400장' }, { value: 'even', label: '한 덩어리' }, { value: 'three', label: '세 무리' }]} onchange={go} />
			<Choice label="지도를 만드는 법" hideLabel bind:value={way} options={[{ value: 'tsne', label: SNE }, { value: 'umap', label: 'UMAP' }]} onchange={go} />
		</div>
		<div class="box"><div class="all">
			<section class="main">
				<h3>{name} 지도 <span class="soft">{key === 'digits' ? '숫자 하나가 손글씨 한 장입니다. 눌러서 고릅니다.' : key === 'even' ? '눌러서 점을 고릅니다.' : '기준에서 넓은 무리까지를 1배로 보았습니다.'}</span></h3>
				<PointMap {at} y={f.y} kind={key === 'digits' ? 'digit' : key === 'even' ? 'plain' : 'group'} label="{name} 지도" picked={key === 'three' ? -1 : me} links={key === 'three' ? [] : ten} onpick={key === 'three' ? undefined : choose} aspect={1.22}>
					{#snippet children(s)}{#if key === 'three'}{@render gaps(s, at, mine)}{/if}{/snippet}
				</PointMap>
			</section>
			<section class="other">
				<h3>{other} <span class="soft">{key === 'digits' ? '두 방향에 비춘 그림자' : key === 'even' ? '고르게 흩뿌린 점 300개' : '처음부터 평면에 찍은 점'}</span></h3>
				<PointMap at={f.start} y={f.y} kind={key === 'digits' ? 'digit' : key === 'even' ? 'plain' : 'group'} label={other} picked={key === 'three' ? -1 : me} links={key === 'three' ? [] : ten} onpick={key === 'three' ? undefined : choose} aspect={0.95}>
					{#snippet children(s)}{#if key === 'three'}{@render gaps(s, f.start, truth)}{/if}{/snippet}
				</PointMap>
			</section>
			<div class="strip">
				{#if key === 'digits'}
					<p class="cap key"><span>64칸을 견주면 가장 비슷한 열 장 <span class="soft">누르면 그 글씨를 고릅니다.</span></span><span class="soft"><span class="m on"></span> 지도에서도 가장 가까운 열 장 안에 있음</span></p>
					<table>
						<thead><tr>
							<th scope="col" class="me"><span class="in"><span class="pic"><Pixels data={sheet(SHEETS, me)} w={SIDE} h={SIDE} label="고른 글씨 {f.y[me]}" selected /></span>고른 글씨</span></th>
							{#each ten as j, k (j)}<th scope="col"><button type="button" class="pic" aria-label="{k + 1}번째로 비슷한 글씨 {f.y[j]} 고르기" onclick={() => choose(j)}><Pixels data={sheet(SHEETS, j)} w={SIDE} h={SIDE} label="손글씨 {f.y[j]}" /></button></th>{/each}
						</tr></thead>
						<tbody>
							{#each [{ text: name, set: near, n: stay }, { text: 'PCA', set: nearOther, n: stayOther }] as row (row.text)}
								<tr><th scope="row">{row.text} <b class="num">{row.n}장</b></th>{#each ten as j (j)}<td><span class={['m', { on: row.set.has(j) }]}></span><span class="vh">{row.set.has(j) ? '곁에 있음' : '떨어져 있음'}</span></td>{/each}</tr>
							{/each}
						</tbody>
					</table>
				{:else if key === 'even'}
					<div class="two">
						<div><p class="cap">끊어진 덩어리의 수</p><Bars label="끊어진 덩어리의 수" items={[{ label: other, value: 1, tone: 'ink' }, { label: name + ' 지도', value: pieces, tone: 'model' }]} max={22} f={(v) => v + '개'} /><p class="soft">지도 폭의 8% 넘게 떨어진, 점 셋 이상의 덩어리만 셉니다.</p></div>
						<div><p class="cap">고른 점의 이웃 열 점 가운데 곁에 남은 것</p><Bars label="고른 점의 이웃 열 점 가운데 곁에 남은 것" items={[{ label: other, value: stayOther, tone: 'ink' }, { label: name + ' 지도', value: stay, tone: 'model' }]} max={10} f={(v) => v + '개'} /></div>
					</div>
				{:else}
					<div class="two">
						<div><p class="cap">기준에서 먼 무리까지의 거리 <span class="soft">(넓은 무리까지를 1배로)</span></p><Bars label="기준에서 먼 무리까지의 거리를 넓은 무리까지의 거리로 나눈 값" items={[{ label: other, value: truth.far, tone: 'ink' }, { label: name + ' 지도', value: mine.far, tone: 'model' }]} max={5.5} f={times} /></div>
						<div><p class="cap">넓은 무리의 폭 <span class="soft">(기준 무리를 1배로)</span></p><Bars label="넓은 무리의 폭을 기준 무리의 폭으로 나눈 값" items={[{ label: other, value: truth.wide, tone: 'ink' }, { label: name + ' 지도', value: mine.wide, tone: 'model' }]} max={5.5} f={times} /></div>
					</div>
				{/if}
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Slider label="가깝다고 볼 이웃의 수" bind:value={dial} min={0} max={COUNTS.length - 1} f={(v) => COUNTS[v] + '개'} ends={['바로 곁만', '멀리까지']} onchange={go} />
		<Player {run} play="처음부터 놓기" step={false} always={moves > 0} />
	{/snippet}

	{#snippet now()}
		{#if moves === 0}
			<p>점이 {key === 'digits' ? 'PCA 지도와 똑같은 자리' : '원래 자리'}에 있습니다. 여기에서 출발합니다.</p>
		{:else if !settled}
			<p>점을 모두 <b class="num">{moves}</b>번 옮겼습니다. {END}번이 되면 멈춥니다.</p>
			<p>{way === 'umap' ? '선으로 이은 점끼리 당기고, 제비뽑기로 고른 점은 밀어냅니다.' : moves < EARLY ? '처음 50번은 당기는 힘을 네 배로 해서 이웃끼리 뭉치게 합니다.' : '당기는 힘을 제자리로 돌렸습니다. 뭉쳤던 점들이 서로 밀어내며 퍼집니다.'}</p>
		{:else if key === 'digits'}
			<p>고른 {josa(f.y[me], '과')} 64칸이 가장 비슷한 열 장 가운데 <b class="num">{stay}</b>장이 {name} 지도에서도 가장 가까운 열 장 안에 있습니다. PCA 지도에서는 <b class="num">{stayOther}</b>장입니다.</p>
			<p>400장을 하나씩 골라 평균을 내면 {josa(name, '은')} <b class="num">{fmt(avg, 1)}</b>장, PCA는 <b class="num">{fmt(avgOther, 1)}</b>장입니다.</p>
		{:else if key === 'even'}
			{#if pieces > 1}
				<p>한 덩어리였던 점 300개가 지도에서는 <b class="num">{pieces}</b>덩어리로 끊어져 보입니다. 이 틈은 자료에 없던 것입니다.</p>
				<p>고른 점의 이웃 열 점 가운데 곁에 남은 것은 <b class="num">{stay}</b>개입니다.</p>
			{:else}
				<p>점 300개가 지도에서도 한 덩어리입니다. 이웃을 <b class="num">{count}</b>개까지 보니 끊어지는 자리가 없습니다.</p>
			{/if}
		{:else}
			<p>기준에서 먼 무리까지는 넓은 무리까지의 <b class="num">{times(truth.far)}</b>인데, 지도에서는 <b class="num">{times(mine.far)}</b>입니다.</p>
			<p>넓은 무리의 폭은 기준 무리의 <b class="num">{times(truth.wide)}</b>인데, 지도에서는 <b class="num">{times(mine.wide)}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>먼저 글씨마다 다른 글씨를 얼마나 이웃으로 볼지 매깁니다. 몇 장쯤까지 볼지 정하는 것이 ‘이웃의 수’이고, {SNE}에서는 퍼플렉서티(perplexity)라고 부릅니다. 점은 PCA 지도의 자리에서 출발합니다. 이웃끼리는 당기고 나머지는 밀어내면서 500번 조금씩 움직입니다.</p>
		<p>UMAP은 가까운 이웃 몇 개만 선으로 이어 두고 이은 점끼리만 당깁니다. 밀어낼 점은 제비뽑기로 몇 개씩 고릅니다. 점이 두 배가 되면 모든 짝은 네 배로 늘지만 이은 선은 두 배만 늘어서, 점이 많아도 계산이 가볍습니다.</p>
		<p>둘 다 이웃이 곁에 있는지만 따집니다. 이웃이 아니면 두 배 멀든 다섯 배 멀든 똑같이 다루니 무리 사이의 거리는 지도에 제대로 남지 않습니다. 점이 듬성듬성한 무리에서는 더 멀리까지 이웃으로 보아서 무리의 크기도 마찬가지입니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if way === 'tsne'}
			<Formula html={tex`p_{j|i}=\frac{\exp(-d_{ij}^2/2\hand{\sigma_i}^2)}{\sum_{k\ne i}\exp(-d_{ik}^2/2\hand{\sigma_i}^2)}`} say="글씨 i가 글씨 j를 이웃으로 보는 정도는, 거리의 제곱을 시그마 제곱의 두 배로 나눈 것이 클수록 빠르게 작아지고, 모두 더하면 1">
				{unit} <M t={itex`i`} />가 {unit} <M t={itex`j`} />를 이웃으로 보는 정도입니다. <M t={itex`d`} />는 {key === 'digits' ? '64칸으로 잰' : '원래 자리에서 잰'} 거리이고, 모두 더하면 1이 되게 나눕니다. <M t={itex`\hand{\sigma}`} />(시그마)는 어디까지 이웃으로 볼지 정하는 폭입니다. {unit}마다 이웃의 수에 맞추어 따로 정합니다. {josa(one, '은')} 지금 <M t={itex`\hand{\sigma}`} />가 {fmt(share.width, 2)}이고, 거리가 {fmt(far[0], 2)}인 가장 가까운 {josa(unit, '을')} <b class="num">{fmt(share.p, 3)}</b>만큼 이웃으로 봅니다.
			</Formula>
			<Formula html={tex`\model{q_{ij}}=\frac{(1+\lVert \model{y_i}-\model{y_j}\rVert^2)^{-1}}{\sum_{k\ne l}(1+\lVert \model{y_k}-\model{y_l}\rVert^2)^{-1}}`} say="지도 위의 두 점을 이웃으로 보는 정도는 1 더하기 거리 제곱의 역수를, 모든 짝에서 더한 값으로 나눈 것">
				<span class="k-model">지도 위의 두 점</span>을 이웃으로 보는 정도입니다. 앞의 식보다 천천히 줄어드는 t 분포 곡선을 썼습니다. 조금 떨어진 점을 지도에서 넉넉히 떼어 놓아도 되어서 가운데로 몰리지 않습니다. {SNE}의 t가 이 곡선입니다.
			</Formula>
			<Formula html={tex`C=\sum_{i\ne j}p_{ij}\log\frac{p_{ij}}{\model{q_{ij}}}=\err{\live{C}{0.81}}`} live={{ C: fmt(loss, 2) }} say="C는 모든 짝에서 p 곱하기, p 나누기 q의 로그를 더한 값">
				<M t={itex`p`} />와 <M t={itex`\model{q}`} />가 어긋난 만큼을 모두 모은 <span class="k-err">틀린 정도(손실)</span>입니다. 이웃을 멀리 떼어 놓으면 크게 늘지만, 원래 먼 짝은 더 멀리 두든 덜 멀리 두든 거의 바뀌지 않습니다. 점은 이 값이 줄어드는 쪽으로 움직입니다. <M t={itex`p_{ij}`} say="피 아이 제이" />는 <M t={itex`i`} />와 <M t={itex`j`} />가 서로를 보는 정도를 평균한 뒤 {unit}의 수로 나눈 것입니다.
			</Formula>
		{:else}
			<Formula html={tex`v_{j|i}=\exp\!\left(-\frac{d_{ij}-\rho_i}{\hand{\sigma_i}}\right)`} say="i가 j에게 이은 선의 세기는, 거리에서 로를 뺀 것을 시그마로 나눈 값이 클수록 빠르게 작아진다">
				{unit} <M t={itex`i`} />가 이웃 <M t={itex`j`} />에게 이은 선의 세기입니다. <M t={itex`\rho`} />(로)는 가장 가까운 이웃까지의 거리여서, 그 선의 세기는 언제나 1입니다. <M t={itex`\hand{\sigma}`} />(시그마)는 이웃의 수에 맞추어 정합니다. {one}에서는 <M t={itex`\rho`} />가 {fmt(tied.rho, 2)}, <M t={itex`\hand{\sigma}`} />가 {fmt(tied.s, 2)}이고, 거리가 {fmt(far[1], 2)}인 둘째로 가까운 {unit}에 이은 선의 세기가 <b class="num">{fmt(tied.w[1], 2)}</b>입니다. 이웃의 수를 넘어선 {josa(unit, '과')}는 잇지 않습니다.
			</Formula>
			<Formula html={tex`w_{ij}=v_{j|i}+v_{i|j}-v_{j|i}\,v_{i|j}`} say="두 점을 이은 선의 세기는 양쪽에서 매긴 세기를 더하고 둘의 곱을 뺀 값">
				양쪽에서 이은 선을 하나로 합칩니다. 한쪽만 이웃으로 보아도 선이 남습니다. 센 선일수록 두 점을 자주 당깁니다.
			</Formula>
			<Formula html={tex`\model{q_{ij}}=\frac{1}{1+1.58\,\lVert \model{y_i}-\model{y_j}\rVert^{1.79}}`} say="지도 위의 두 점을 이웃으로 보는 정도는 1 더하기 1.58 곱하기 거리의 1.79제곱의 역수">
				<span class="k-model">지도 위의 두 점</span>을 이웃으로 보는 정도입니다. {SNE}와 달리 모든 짝에서 더한 값으로 나누지 않습니다. 그래서 짝 하나씩 따로 당기고 밀 수 있습니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<Chart label="거리에 따라 이웃으로 보는 정도" series={lines} x={[0, key === 'three' ? WINDOW : far[far.length - 1]]} y={[0, 100]} zero height={260} vline={key === 'three' ? { at: 5, text: '기준에서 넓은 무리까지' } : undefined} xlabel="{key === 'three' ? '그 점' : one}에서 잰 거리 ({key === 'digits' ? '64칸' : '원래 자리'})" ylabel="이웃으로 보는 정도 (가장 가까운 {josa(unit, '을')} 100으로)" />
		{#if key !== 'three'}
			<p class="note">이웃의 수를 늘리면 곡선이 오른쪽으로 넓어집니다. 지금은 거리 {fmt(edge[0], 1)}보다 먼 {unit} {int(lost)}{key === 'digits' ? '장이' : '개가'} 모두 1에도 못 미칩니다. 이 {unit}들이 얼마나 먼지는 지도에 거의 전해지지 않습니다.</p>
		{:else}
			<p class="note">이웃의 수가 같아도 기준 무리에서는 거리 {fmt(edge[0], 1)}까지, 점이 듬성듬성한 넓은 무리에서는 {fmt(edge[1], 1)}까지 이웃으로 봅니다. {edge[0] < 2 ? '그래서 두 무리가 지도에서 비슷한 크기로 그려집니다. 기준에서 5만큼 떨어진 넓은 무리도 25만큼 떨어진 먼 무리도 이웃으로 보는 정도는 똑같이 0입니다.' : '한 무리의 점이 100개뿐이라 기준 무리의 점도 옆 무리까지 이웃으로 봅니다. 그만큼 거리의 차이가 지도에 남습니다.'}</p>
		{/if}
	{/snippet}

	{#snippet limit()}
		<p>가로와 세로에는 뜻이 없고, 무리의 크기와 무리 사이의 거리도 믿을 수 없습니다. 이웃의 수를 바꾸어 여러 번 그려 보고, 그때마다 나타나는 무리만 믿는 편이 낫습니다.</p>
		<p>이 화면은 널리 쓰는 프로그램과 다른 점이 있습니다. 점이 400개뿐이라 {SNE}가 먼 짝을 뭉뚱그리지 않고 모두 계산합니다. 처음에 이웃을 당기는 힘도 열두 배가 아니라 네 배입니다. UMAP은 견주기 쉽게 {SNE}와 같은 자리에서 출발시켰습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2002년 힌턴과 로이스가 이웃을 지키며 점을 놓는 SNE를 냈습니다. 점들이 지도 가운데로 몰리는 문제가 있어서, 2008년 판 데르 마턴과 힌턴이 이를 줄인 {SNE}를 냈습니다. UMAP은 2018년 매키니스와 동료들이 다른 수학 이론을 바탕으로 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.all { display: grid; gap: 14px 26px; grid-template-columns: minmax(0, 1fr); grid-template-areas: 'main' 'strip' 'other'; }
	.main { grid-area: main; } .other { grid-area: other; } .strip { grid-area: strip; }
	section { min-width: 0; }
	h3, .cap { margin: 0 0 6px; font-family: var(--sans); font-size: 15px; font-weight: 650; letter-spacing: 0; line-height: 1.4; }
	.cap { font-size: 14px; font-weight: 600; color: var(--ink2); }
	.soft { font-size: 14px; font-weight: 400; line-height: 1.4; color: var(--ink3); }
	p.soft { margin: 4px 0 0; }
	.key { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 20px; }
	.gap { stroke: var(--ink); stroke-width: 1.5; }
	.tag { font-size: 14px; font-weight: 650; text-anchor: middle; fill: var(--ink); stroke: var(--paper); stroke-width: 5px; paint-order: stroke; stroke-linejoin: round; }
	.who { font-size: 16px; }
	table { width: 100%; table-layout: fixed; border-collapse: collapse; }
	th, td { padding: 0; font-size: 14px; line-height: 1.5; font-weight: 500; }
	thead th { padding-bottom: 6px; vertical-align: bottom; }
	.me { width: 72px; text-align: left; }
	.in { display: grid; gap: 2px; font-size: 12px; }
	.pic { display: block; width: 100%; max-width: 46px; margin: 0 auto; padding: 0 1px; border: 0; background: none; }
	.me .pic { max-width: 34px; margin: 0; padding: 0; }
	button.pic { display: grid; place-items: end center; min-height: 40px; cursor: pointer; }
	button.pic:hover :global(canvas) { outline: 2px solid var(--hand); }
	tbody th { text-align: left; white-space: nowrap; font-size: 13px; }
	td { text-align: center; }
	.m { display: inline-block; vertical-align: middle; width: 12px; height: 12px; border: 1.5px solid var(--rule2); border-radius: 50%; }
	.m.on { border-color: var(--model); background: var(--model); }
	.two { display: grid; gap: 12px 40px; }
	.picks { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-bottom: 12px; }
	.note { font-size: 14px; color: var(--ink2); margin: 8px 0 0; line-height: 1.6; }
	@container (min-width: 640px) {
		.all { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); grid-template-areas: 'main other' 'strip strip'; }
		.strip { min-height: 128px; }
		button.pic { min-height: 0; }
		.me { width: 128px; }
		.in { grid-template-columns: auto 1fr; align-items: center; gap: 8px; font-size: 14px; }
		.me .pic { width: 46px; max-width: 46px; }
		tbody th { font-size: 14px; }
		.two { grid-template-columns: 1fr 1fr; }
	}
</style>
