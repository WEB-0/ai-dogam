<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { Sim, Pixels, Bars, Player, Slider, Choice, Chart, Formula, M, Runner, tex, itex, fmt, int, pct, josa } from '#kit';
	import { DIM, sheet, SIDE, SOURCE } from '../../worlds/dimension/digits.ts';
	import { alike, APART, beside, crossings, EDGES, END, likest, LINE, Net, NODES, POWER, powerAt, rangeAt, resident, together, tug, winner } from './algo.ts';
	import { FIELD, MET, NEAT, SHEETS, similar, type Key } from './data.ts';
	import Spread from './Spread.svelte';
	import Tiles from './Tiles.svelte';

	type Rival = 'alone' | 'again';
	const WIDE = 5, SIX = 128; // SIX 는 t-SNE·UMAP 편에서도 처음에 고르는 6
	const CORE = Array.from({ length: 121 }, (_, q) => { const x = (q % 11) - 5, y = Math.floor(q / 11) - 5; return { x, y, d: Math.sqrt(x * x + y * y) }; });

	let key = $state<Key>('two');
	let wide = $state(WIDE); // 처음에 함께 끌려가는 이웃의 범위
	let rival = $state<Rival>('alone');
	let me = $state(SIX);
	let spot = $state.raw<{ x: number; y: number; many: number } | null>(null);

	/* ours 는 고른 범위로 배우는 그물, theirs 는 나란히 견줄 그물 */
	let ours: Net, theirs: Net;
	const names = (W: Float64Array) => (key === 'all' ? likest(W, SHEETS.X, SHEETS.n, DIM).map((i) => SHEETS.y[i]) : []);
	const tangle = (W: Float64Array) => (key === 'two' ? crossings(W) : 0);
	const look = () => ({ key, t: ours.t, seen: ours.seen, a: { W: ours.W.slice(), name: names(ours.W), win: ours.win, cross: tangle(ours.W) }, b: { W: theirs.W.slice(), name: names(theirs.W), win: theirs.win, cross: tangle(theirs.W) } });
	function lay() {
		const { X, dim, seed, other } = FIELD[key], alone = rival === 'alone';
		ours = new Net(X, SHEETS.n, dim, wide, seed);
		theirs = new Net(X, SHEETS.n, dim, alone ? 0 : wide, alone ? seed : other);
		return look();
	}
	const begun = lay();
	let shot = $state.raw(begun);
	/* 배우는 동안에는 이긴 칸이 쉴 새 없이 바뀐다. 표는 몇 장면에 한 번만 고치고 지도 위의 선은 멈춘 뒤에 그린다 */
	let still = $state.raw(begun);

	/* 순서가 잡히는 처음은 천천히, 갈수록 빨리 보여 준다 */
	const pace = (t: number) => (t < 20 ? 1 : t < 100 ? 2 : t < 300 ? 5 : t < 1000 ? 20 : 40);
	const run = new Runner({
		rate: 40,
		step() {
			if (shot.t >= END) lay();
			spot = null;
			let more = true;
			for (let k = run.playing ? pace(ours.t) : 1; k > 0 && more; k--) { more = ours.step(); theirs.step(); }
			shot = look();
			if (!more || !run.playing || run.count % 8 === 0) still = shot;
			if (more) return;
			/* 다 배운 뒤에도 바로 다시 해 볼 수 있게 둔다 */
			queueMicrotask(() => { run.count = 0; run.done = false; });
			return false;
		},
		reset() { hand.pause(); spot = null; still = shot = lay(); }
	});
	function go() {
		run.reset();
		if (!prefersReducedMotion.current) return run.play();
		while (ours.step()) theirs.step();
		theirs.step();
		still = shot = look();
	}
	function start(k: Key, range: number, r: Rival = 'alone') { key = k; wide = range; rival = r; if (k === 'all') me = SIX; go(); }
	function turnTo(k: Key) { key = k; rival = 'alone'; go(); }
	function swap() { rival = rival === 'alone' ? 'again' : 'alone'; go(); }

	/* 평면을 누르면 그 자리를 글씨 한 장으로 여기고 두 그물을 끈다. 눈에 보이게 열두 번에 나누어 끈다 */
	let grip = [0, 0];
	const hand = new Runner({ rate: 40, max: 12, step() { if (!spot) return false; const p = [spot.x, spot.y]; tug(ours.W, p, 2, grip[0], wide, 0.1); tug(theirs.W, p, 2, grip[1], 0, 0.1); shot = look(); } });
	function pull({ x, y }: { x: number; y: number }) {
		run.pause();
		grip = [winner(ours.W, [x, y], 2), winner(theirs.W, [x, y], 2)];
		let many = 0;
		for (let j = 0; j < NODES; j++) if (together(APART[grip[0] * NODES + j], wide) > 0) many++;
		hand.reset(); spot = { x, y, many };
		if (prefersReducedMotion.current) hand.skip(12); else hand.play();
	}

	const flat = $derived(shot.key === 'two'), over = $derived(shot.t >= END), going = $derived(shot.t > 0 && !over);
	const range = $derived(spot ? wide : rangeAt(shot.t, wide)), power = $derived(powerAt(shot.t));
	const beat = $derived(going && !run.playing && !spot); // 배우다가 멈춘 때. 방금 본 글씨와 이긴 그물코를 보인다
	const thing = $derived(flat ? '그물' : '지도'), node = $derived(flat ? '그물코' : '칸');
	const end = $derived(`${over ? '배운' : '배우는'} ${thing}`);
	const title = $derived((wide ? `이웃 ${wide}칸까지 함께 ` : '이웃 없이 ') + end), title2 = $derived(rival === 'alone' ? '이웃 없이 ' + end : `다른 자리에서 출발한 ${thing}`);
	const tag = $derived(rival === 'again' ? '첫 지도' : wide ? '이웃과 함께' : '이웃 없이'), tag2 = $derived(rival === 'again' ? '다른 출발' : '이웃 없이');

	/* 고른 글씨와, 64칸이 가장 비슷한 열 장이 두 지도에서 든 칸 */
	const ten = $derived(similar(me));
	const live = (W: Float64Array) => { const home = winner(W, SHEETS.X, DIM, me * DIM), cells = ten.map((j) => winner(W, SHEETS.X, DIM, j * DIM)), near = cells.map((c) => beside(c, home)); return { home, cells, near, n: near.filter(Boolean).length }; };
	const A = $derived(still.key === 'two' ? null : live(still.a.W)), B = $derived(still.key === 'two' ? null : live(still.b.W));
	const met = $derived(alike(shot.a.name)), met2 = $derived(alike(shot.b.name));
	const choose = (W: Float64Array, cell: number) => (me = resident(W, SHEETS.X, SHEETS.n, DIM, cell));
	/** 숫자 d 인 칸이 지도의 어디쯤에 모였는지 */
	function place(name: readonly number[], d: number): string {
		const at = name.flatMap((v, j) => (v === d ? [j] : [])), n = at.length || 1, col = at.reduce((s, j) => s + (j % LINE), 0) / n, row = at.reduce((s, j) => s + Math.floor(j / LINE), 0) / n;
		return [col < 3.5 ? '왼쪽' : col > 5.5 ? '오른쪽' : '', row < 3.5 ? '위' : row > 5.5 ? '아래' : ''].filter(Boolean).join(' ') || '가운데';
	}
	const next = $derived(`바로 옆 그물코는 이긴 것의 ${pct(together(1, range))}만큼 움직입니다.`);
	const reach = $derived(!wide ? '이웃은 움직이지 않습니다.' : wide === 1 || shot.t === 0 || spot ? `${wide}칸까지 끌려가고, ${next}` : over ? `${wide}칸에서 시작해 1칸까지 좁혔습니다. 이제 ${next}` : `${wide}칸에서 ${fmt(range, 1)}칸으로 좁아졌고, ${next}`);
	const zero = $derived(rival === 'again' && !flat ? [place(shot.a.name, 0), place(shot.b.name, 0)] : ['', '']);
</script>

<Sim
	legend={flat
		? [{ tone: 'ink3', text: '글씨 한 장' }, { tone: 'model', text: '그물코와 줄', mark: 'line' }, ...(beat ? [{ tone: 'ink', text: '방금 본 글씨', mark: 'ring' }] as const : []), ...(spot ? [{ tone: 'hand', text: '누른 자리', mark: 'ring' }] as const : [])]
		: [{ tone: 'c3', text: '바탕색은 가장 닮은 글씨의 숫자', mark: 'area' }, { tone: 'hand', text: '고른 글씨가 든 칸', mark: 'square' }, { tone: 'ink', text: '비슷한 열 장이 든 칸' }, ...(beat ? [{ tone: 'ink', text: '방금 이긴 칸', mark: 'square' }] as const : [])]}
	predict={{
		ask: '글씨를 한 장 볼 때마다 가장 가까운 그물코 하나만 그쪽으로 끌고, 줄로 이어진 이웃은 그냥 둡니다. 구겨진 그물은 어떻게 될까요?',
		options: ['조금 느릴 뿐 똑같이 펴진다', '엉킨 채로 남는다', '가운데로 뭉친다'],
		answer: 1,
		because: '그물코마다 제 둘레의 글씨만 따라가고, 줄로 이어진 이웃이 어디에 있는지는 보지 않습니다. 글씨를 4,000번 보여 주어도 이웃과 가까워질 까닭이 없습니다.',
		check: '‘그물 펴기’를 누르고 ‘이웃 없이 배운 그물’을 보세요.'
	}}
	change={{ from: 'k-means', text: '중심 100개를 그물로 엮어서, 중심 하나가 움직이면 그물에서 이웃한 중심도 함께 끌려갑니다. 이웃의 범위를 없애면 K-평균처럼 중심마다 제 무리의 한가운데로 갈 뿐입니다.' }}
	tries={[
		{ title: '숫자 64개로 지도 만들기', look: '글씨 100장을 아무렇게나 깔아 놓고 시작합니다. 넓게 끄는 처음에는 칸이 모두 비슷하게 흐려지고, 범위가 좁아지면 또렷해지면서 같은 숫자끼리 모입니다. 이웃 없이 배운 지도는 칸마다 더 또렷하지만 숫자가 끝까지 흩어져 있습니다.', run: () => start('all', WIDE) },
		{ title: '다른 자리에서 출발한 지도와 견주기', look: '두 지도가 거울에 비춘 것처럼 좌우로 뒤집혀 나옵니다. 첫 지도에서는 1이 왼쪽 위에, 다른 지도에서는 오른쪽 위에 있습니다. 그래도 고른 6과 비슷한 글씨는 두 지도 모두에서 6의 곁에 모였습니다. 지도가 어느 쪽으로 놓일지는 출발 자리에 달렸고, 여기서는 뒤집힌 것이 잘 보이는 짝을 골랐습니다.', run: () => start('all', WIDE, 'again') },
		{ title: '범위를 2칸으로 좁게 시작하기', look: `그물이 가운데에서 한 번 꼬인 채로 굳습니다. 이웃한 그물코끼리는 잘 붙어 있는데 양쪽 절반이 서로 뒤집혀 놓였습니다. 2칸으로 시작하면 출발 자리 100가지 가운데 ${100 - NEAT[2]}가지에서 이렇게 어딘가가 꼬입니다. 범위를 5칸으로 올려 다시 하면 이 그물도 펴집니다.`, run: () => start('two', 2) }
	]}
	data={SOURCE}
	pre="식 옆의 그래프와 ‘해 보기’에 적은 횟수(출발 자리를 바꾸어 여러 번 해 본 결과)"
>
	{#snippet intro()}
		<p>손글씨 400장을 한 장에 숫자 두 개씩 적어 점으로 찍었습니다. 위쪽 반과 아래쪽 반에 묻은 잉크의 양입니다. 그물코 100개를 엮은 그물을 그 위에 구겨 놓고, 글씨를 한 장씩 보여 주며 폅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="all">
			<section class="main">
				<h3>{title} <span class="soft">{flat ? '누른 자리로 그물이 끌려옵니다.' : '누르면 그 칸의 글씨를 고릅니다.'}</span></h3>
				{#if A && !flat}<div class="fit"><Tiles W={shot.a.W} name={shot.a.name} label={title} home={run.playing ? -1 : A.home} links={A.cells} busy={run.playing} win={beat ? shot.a.win : -1} onpick={(c) => choose(shot.a.W, c)} /></div>
				{:else}<div class="fit"><Spread W={shot.a.W} cross={shot.a.cross} label={title} last={beat ? { seen: shot.seen, win: shot.a.win, range } : undefined} {spot} onpress={pull} /></div>{/if}
			</section>
			<section class="other">
				<h3>{title2} {#if flat}<span class="soft">글씨와 차례는 같습니다.</span>{:else}<button type="button" class="swap" onclick={swap}>{rival === 'alone' ? '다른 출발과 견주기' : '이웃 없는 지도와 견주기'}</button>{/if}</h3>
				{#if B && !flat}<div class="fit"><Tiles W={shot.b.W} name={shot.b.name} label={title2} home={run.playing ? -1 : B.home} links={B.cells} busy={run.playing} win={beat ? shot.b.win : -1} onpick={(c) => choose(shot.b.W, c)} /></div>
				{:else}<div class="fit"><Spread W={shot.b.W} cross={shot.b.cross} label={title2} last={beat ? { seen: shot.seen, win: shot.b.win, range: 0 } : undefined} {spot} onpress={pull} /></div>{/if}
			</section>
			<div class="strip">
				{#if A && B}
					<p class="cap key"><span>고른 글씨와 64칸이 가장 비슷한 열 장 <span class="soft">누르면 그 글씨를 고릅니다.</span></span><span class="soft"><span class="m on"></span> 지도에서 같은 칸이나 맞닿은 칸에 있음</span></p>
					<table>
						<thead><tr>
							<th scope="col" class="me"><span class="in"><span class="pic"><Pixels data={sheet(SHEETS, me)} w={SIDE} h={SIDE} label="고른 글씨 {SHEETS.y[me]}" selected /></span>고른 글씨</span></th>
							{#each ten as j, k (j)}<th scope="col"><button type="button" class="pic" aria-label="{k + 1}번째로 비슷한 글씨 {SHEETS.y[j]} 고르기" onclick={() => (me = j)}><Pixels data={sheet(SHEETS, j)} w={SIDE} h={SIDE} label="손글씨 {SHEETS.y[j]}" /></button></th>{/each}
						</tr></thead>
						<tbody>
							{#each [{ text: tag, ...A }, { text: tag2, ...B }] as row, r (r)}
								<tr><th scope="row">{row.text} <b class="num">{row.n}장</b></th>{#each row.near as on, k (k)}<td><span class={['m', { on }]}></span><span class="vh">{on ? '곁에 있음' : '떨어져 있음'}</span></td>{/each}</tr>
							{/each}
						</tbody>
					</table>
				{:else}
					<div class="two">
						<div><p class="cap">그물 줄끼리 엇갈린 곳</p><Bars label="그물 줄끼리 엇갈린 곳" items={[{ label: tag, value: shot.a.cross, tone: 'model' }, { label: tag2, value: shot.b.cross, tone: 'model' }]} max={4000} f={(v) => int(v) + '곳'} /></div>
						<div class="reach">
							<svg viewBox="0 0 110 110" width="100" height="100" role="img" aria-label="이긴 그물코와 함께 끌려가는 이웃. 지금 범위 {fmt(range, 1)}칸">
								{#each CORE as q (q)}<rect x={(q.x + 5) * 10 + 0.5} y={(q.y + 5) * 10 + 0.5} width="9" height="9" style:fill-opacity={together(q.d, range).toFixed(3)} />{/each}
							</svg>
							<div><p class="cap">글씨 한 장에 함께 끌려가는 이웃</p><p class="soft">가운데가 이긴 그물코입니다. {reach}</p></div>
						</div>
					</div>
				{/if}
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Slider label="함께 끌려가는 이웃의 범위" bind:value={wide} min={0} max={WIDE} f={(v) => (v ? v + '칸' : '없음')} ends={['이긴 것만', '그물 절반까지']} onchange={go} />
		<Player {run} play={flat ? '그물 펴기' : '지도 만들기'} step="한 장만" always={shot.t > 0 || !!spot} />
		<Choice label="한 장을 적은 숫자" hideLabel value={key} options={[{ value: 'two', label: '숫자 2개 (위·아래 잉크)' }, { value: 'all', label: '숫자 64개 (모든 칸)' }]} onchange={turnTo} />
	{/snippet}

	{#snippet now()}
		{#if spot}
			<p>누른 자리에서 가장 가까운 그물코가 이겨 그쪽으로 끌려갔습니다. {#if wide}이웃 {wide}칸까지, 그물코 <b class="num">{spot.many}</b>개가 함께 움직였습니다.{:else}이웃은 움직이지 않았습니다.{/if}</p>
			{#if wide}<p>이웃 없이 배운 그물에서는 그물코 <b class="num">1</b>개만 끌려갔습니다.</p>{/if}
		{:else if going}
			<p>글씨를 <b class="num">{int(shot.t)}</b>번 보았습니다. 지금은 이긴 {node}에서 {#if range}<b class="num">{fmt(range, 1)}</b>칸까지 함께 끌려갑니다.{:else}이웃을 끌지 않습니다.{/if}</p>
			{#if beat && !flat}<p>방금 본 글씨는 {SHEETS.y[shot.seen]}입니다. {wide ? '이긴 칸과 그 이웃이' : '이긴 칸 하나만'} 이 글씨를 조금 닮아 갔습니다.</p>
			{:else if beat}<p>방금 본 글씨에 가장 가까운 그물코가 이겼습니다. 크게 그린 그물코일수록 많이 끌려갔습니다.</p>
			{:else if flat}<p>줄끼리 엇갈린 곳이 <b class="num">{int(shot.a.cross)}</b>곳이고, 이웃 없이 배우는 그물은 <b class="num">{int(shot.b.cross)}</b>곳입니다.</p>
			{:else if wide}<p>{range > 2.5 ? '넓게 끌려가니 칸마다 여러 글씨가 섞여 모두 비슷하고 흐립니다.' : '범위가 좁아지면서 칸마다 제 글씨가 또렷해집니다.'}</p>{/if}
		{:else if flat}
			{#if !over}
				<p>그물코 100개를 아무 글씨에나 하나씩 올려놓았습니다. 줄이 <b class="num">{int(shot.a.cross)}</b>곳에서 엇갈립니다.</p>
			{:else if !wide}
				<p>이웃을 끌지 않으니 두 그물이 똑같습니다. 글씨를 {int(END)}번 보았지만 줄은 <b class="num">{int(shot.a.cross)}</b>곳에서 엇갈립니다.</p>
			{:else}
				<p>{#if shot.a.cross}그물이 다 펴지지 못하고 굳었습니다. 줄이 <b class="num">{int(shot.a.cross)}</b>곳에서 엇갈립니다.{:else}줄이 엇갈린 곳 없이 그물이 펴졌습니다. 그물에서 이웃한 그물코는 평면에서도 이웃입니다.{/if}</p>
				<p>이웃 없이 배운 그물은 같은 글씨를 같은 차례로 보고도 <b class="num">{int(shot.b.cross)}</b>곳이 엇갈린 채입니다.</p>
			{/if}
		{:else if !over}
			<p>칸 100개에 글씨를 한 장씩 아무렇게나 깔았습니다. 맞닿은 {EDGES.length}쌍 가운데 같은 숫자끼리 만난 것은 <b class="num">{met}</b>쌍입니다.</p>
		{:else if rival === 'again'}
			<p>맞닿은 {EDGES.length}쌍 가운데 같은 숫자끼리 만난 것이 <b class="num">{met}</b>쌍과 <b class="num">{met2}</b>쌍으로 비슷합니다.</p>
			<p>{#if !wide}이웃 없이 배워서 두 지도 모두 숫자가 흩어져 있습니다.{:else if zero[0] === zero[1]}0은 두 지도 모두 {zero[0]} 쪽에 모였습니다. 이번에는 같은 쪽으로 놓였습니다.{:else}0이 모인 자리는 첫 지도에서 <b>{zero[0]}</b>, 다른 지도에서 <b>{zero[1]}</b>입니다.{/if}</p>
		{:else}
			<p>맞닿은 {EDGES.length}쌍 가운데 <b class="num">{met}</b>쌍이 같은 숫자끼리 만났습니다. {wide ? '이웃 없이 배운 지도에서는' : '이웃을 끌지 않으니 두 지도가 똑같습니다.'}{#if wide}&nbsp;<b class="num">{met2}</b>쌍입니다.{/if}</p>
			{#if A && B && wide}<p>고른 {josa(SHEETS.y[me], '과')} 비슷한 열 장 가운데 <b class="num">{A.n}</b>장이 같은 칸이나 맞닿은 칸에 들었습니다. 이웃 없이 배운 지도에서는 <b class="num">{B.n}</b>장입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>글씨를 한 장 볼 때마다 가장 닮은 그물코 하나가 <b>이깁니다</b>. 이긴 그물코와 그 이웃이 글씨 쪽으로 조금 끌려갑니다. 이웃인지는 <b>그물에서</b> 몇 칸 떨어졌는지로 정합니다. 평면에서는 멀리 가 있던 그물코도 그물에서 옆 칸이면 함께 끌려오니, 되풀이하면 구겨진 그물이 펴집니다.</p>
		<p>처음에는 넓게 끌어 그물 전체의 방향을 맞춥니다. 그다음 범위를 1칸까지 서서히 좁혀서 그물코마다 제 둘레의 글씨를 닮게 합니다. 400장을 열 번씩, 모두 {int(END)}번 봅니다.</p>
		<p>한 장을 숫자 64개로 적으면 그물코에도 숫자가 64개씩 있어서 평면에 찍을 수 없습니다. 그래서 그물을 반듯하게 펴 놓고, 그물코마다 적힌 숫자 64개를 8×8칸 그림으로 그립니다. 이것이 지도입니다. 어떤 숫자를 쓴 글씨인지는 배울 때 알려 주지 않습니다. 바탕색은 알아보기 쉽게 나중에 칠한 것입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{c}=\arg\min_j\,\lVert x-\model{w_j}\rVert`} say="이긴 그물코 c는 글씨 x와의 거리가 가장 짧은 그물코">
			<M t={itex`x`} say="엑스" />는 방금 본 글씨의 숫자 {FIELD[shot.key].dim}개, <M t={itex`\model{w_j}`} say="더블유 제이" />는 <M t={itex`j`} say="제이" />번째 <span class="k-model">그물코에 적힌 숫자</span>입니다. 그물코마다 거리를 재서 가장 가까운 것이 이깁니다. 이긴 그물코의 번호가 <M t={itex`\model{c}`} say="씨" />입니다.
		</Formula>
		<Formula html={tex`\model{w_j}\leftarrow\model{w_j}+\live{a}{0.20}\;h_j\,(x-\model{w_j})`} live={{ a: fmt(power, 2) }} say="그물코 j의 숫자에, 끄는 힘과 함께 끌려가는 정도와 글씨까지의 차이를 곱해 더한다">
			그물코에서 글씨까지 가는 길의 일부만큼 옮깁니다. 앞에 곱한 수는 끄는 힘이고, {fmt(POWER[0], 2)}에서 {fmt(POWER[1], 2)}까지 서서히 줄입니다. <M t={itex`h_j`} say="에이치 제이" />는 함께 끌려가는 정도이며 이긴 그물코에서 1입니다.
		</Formula>
		<Formula html={tex`h_j=\max\!\left(0,\;1-\frac{d_j}{\hand{\live{r}{5.0}}+1}\right)`} live={{ r: fmt(range, 1) }} say="함께 끌려가는 정도는 1에서, 이긴 그물코와 떨어진 칸 수를 범위 더하기 1로 나눈 값을 뺀 것. 0보다 작으면 0">
			<M t={itex`d_j`} say="디 제이" />는 그물을 반듯하게 폈을 때 이긴 그물코에서 몇 칸 떨어졌는지이고, 분모의 <span class="k-hand">{fmt(range, 1)}</span>는 지금의 범위입니다. {#if range}바로 옆 그물코는 이긴 그물코의 <b class="num">{pct(together(1, range))}</b>만큼 끌려가고, 멀어질수록 덜 끌려가다가 {fmt(range + 1, 1)}칸부터는 움직이지 않습니다.{:else}범위가 0이면 이긴 그물코만 1이고 나머지는 모두 0입니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		{#if flat}
			<Chart label="처음 범위에 따라 그물이 펴진 횟수" series={[{ name: '꼬이지 않고 펴진 횟수', data: NEAT, tone: 'model' }]} x={[0, WIDE]} y={[0, 100]} zero height={250} vline={{ at: wide, text: '지금' }} xlabel="처음에 함께 끌려가는 범위 (칸)" ylabel="100번 가운데 펴진 횟수" />
			<p class="note">출발 자리를 바꾸어 범위마다 100번씩 해 보았습니다. 1칸으로는 한 번도 펴지지 않았고 5칸에서는 97번 펴졌습니다. 넓게 시작할수록 출발 자리의 운을 덜 탑니다.</p>
		{:else}
			<Chart label="처음 범위에 따라 같은 숫자끼리 맞닿은 쌍" series={[{ name: '같은 숫자끼리 맞닿은 쌍', data: MET, tone: 'model' }]} x={[0, WIDE]} y={[0, 120]} zero height={250} vline={{ at: wide, text: '지금' }} xlabel="처음에 함께 끌려가는 범위 (칸)" ylabel="180쌍 가운데 같은 숫자끼리 맞닿은 쌍" />
			<p class="note">출발 자리를 바꾸어 범위마다 20번씩 해 본 평균입니다. 숫자가 열 가지라 아무렇게나 깔아도 18쌍쯤은 같은 숫자끼리 만납니다. 이웃 없이 배우면 그 수에 머물고, 1칸만 함께 끌어도 88쌍으로 늡니다.</p>
		{/if}
	{/snippet}

	{#snippet limit()}
		<p>지도의 가로와 세로에는 뜻이 없습니다. 출발 자리를 바꾸면 뒤집히거나 옆으로 돌아간 지도가 나오고, 어느 숫자끼리 맞닿는지도 조금씩 달라집니다. 칸의 간격도 모두 똑같이 그리므로, 맞닿은 두 칸의 글씨가 조금 다른지 아주 다른지는 간격에 나타나지 않습니다.</p>
		<p>그물코의 수와 범위는 사람이 정해 주어야 합니다. 이 화면에서는 이웃이 끌려가는 정도를 거리에 따라 곧은 선으로 줄였지만, 흔히 종 모양 곡선을 씁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1982년 핀란드의 코호넨은 비슷한 자극이 서로 가까운 자리에 놓이는 지도가 저절로 만들어지는 원리를 논문으로 냈습니다. 그는 감각이 자리별로 나뉘어 있는 뇌의 지도를 예로 들었습니다. 그보다 한 해 앞서 스칸디나비아 영상 분석 학회에서 먼저 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.all { display: grid; gap: 14px 30px; grid-template-columns: minmax(0, 1fr); grid-template-areas: 'main' 'strip' 'other'; }
	.main { grid-area: main; } .other { grid-area: other; } .strip { grid-area: strip; }
	section { min-width: 0; }
	h3, .cap { margin: 0 0 6px; font-family: var(--sans); font-size: 15px; font-weight: 650; letter-spacing: 0; line-height: 1.4; }
	.cap { font-size: 14px; font-weight: 600; color: var(--ink2); }
	.soft { font-size: 14px; font-weight: 400; line-height: 1.45; color: var(--ink3); }
	p.soft { margin: 0; }
	.key { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 20px; }
	table { width: 100%; table-layout: fixed; border-collapse: collapse; }
	th, td { padding: 0; font-size: 14px; line-height: 1.5; font-weight: 500; }
	thead th { padding-bottom: 6px; vertical-align: bottom; }
	.me { width: 88px; text-align: left; }
	.in { display: grid; gap: 2px; font-size: 12px; }
	.pic { display: block; width: 100%; max-width: 46px; margin: 0 auto; padding: 0 1px; border: 0; background: none; }
	.me .pic { max-width: 34px; margin: 0; padding: 0; }
	button.pic { display: grid; place-items: end center; min-height: 40px; cursor: pointer; }
	button.pic:hover :global(canvas) { outline: 2px solid var(--hand); }
	tbody th { text-align: left; white-space: nowrap; font-size: 13px; }
	td { text-align: center; }
	.m { display: inline-block; vertical-align: middle; width: 12px; height: 12px; border: 1.5px solid var(--rule2); border-radius: 50%; }
	.m.on { border-color: var(--model); background: var(--model); }
	.two { display: grid; gap: 14px 40px; }
	.reach { display: flex; align-items: center; gap: 16px; }
	.reach svg { flex: none; }
	.reach rect { fill: var(--model); stroke: var(--rule2); stroke-width: 0.8; }
	.swap { padding: 4px 0; margin: -4px 0; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 500; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.note { font-size: 14px; color: var(--ink2); margin: 8px 0 0; line-height: 1.6; }
	@container (min-width: 640px) {
		.all { grid-template-columns: minmax(0, 1.16fr) minmax(0, 1fr); grid-template-areas: 'main other' 'strip strip'; }
		.main .fit { max-width: 398px; }
		.other .fit { max-width: 344px; }
		.strip { min-height: 122px; }
		button.pic { min-height: 0; }
		.me { width: 150px; }
		.in { grid-template-columns: auto 1fr; align-items: center; gap: 8px; font-size: 14px; }
		.me .pic { width: 46px; max-width: 46px; }
		tbody th { font-size: 14px; }
		.two { grid-template-columns: 1fr 1fr; }
	}
</style>
