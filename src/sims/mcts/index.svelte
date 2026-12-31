<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Sim, Player, Slider, Toggle, Btn, Chart, Formula, M, Runner, tex, itex, fmt, int, pct, josa } from '#kit';
	import Four, { type Ghost } from '../../worlds/boardgame/Four.svelte';
	import { bit, CELLS, ended, EMPTY, fourCells, H, rest, W, type Cell, type Pos } from '../../worlds/boardgame/four.ts';
	import { verdicts } from '../../worlds/boardgame/solve.ts';
	import { Uct } from '../../worlds/boardgame/uct.ts';
	import Tree from './Tree.svelte';
	import { place } from './grow';
	import { chance, MAX, START, stopOf, STOPS, TRAP, Trial, turn } from './algo';

	/* 판. p.me 는 이제 둘 쪽의 돌. 이어지는 동안에는 늘 독자의 차례다 */
	let p = $state.raw<Pos>(START), mine = $state(true), last = $state.raw<Cell | null>(null);
	let seed = $state(78), bonus = $state(true), n = $state(100), phase = $state(0), ver = $state(0);
	const c = $derived(bonus ? Math.SQRT2 : 0);
	let u = $state.raw(new Uct(START, 78, MAX).run(100));
	const over = $derived(ended(p) !== null);
	const me = $derived(mine ? p.me : p.op), it = $derived(mine ? p.op : p.me);
	/** 끝난 판의 결과를 독자 쪽에서. 1 이김 0 비김 −1 짐 */
	const result = $derived(over ? (ended(p) === 0 ? 0 : mine ? -1 : 1) : 0);

	function seek(k: number) { // 모의 대국을 정확히 k번 둔 나무로
		if (phase && phase < 4) u.settle();
		phase = 0;
		if (k < u.games) u = new Uct(p, seed, MAX, c);
		u.run(k); n = u.games; ver++;
	}
	function fresh(k = n) { run.pause(); phase = 0; warm = 0; u = new Uct(p, seed, MAX, c); if (!over) u.run(k); n = k; run.done = over || k >= MAX; ver++; }

	/* 처음 한 판은 네 단계로 천천히, 그다음부터는 점점 빨리 */
	let warm = 0;
	const run = new Runner({
		rate: 1.4,
		step() {
			if (!run.playing) warm = 0;
			if (warm < 4 || !run.playing) {
				if (run.playing) { warm++; run.rate = 1.4; }
				phase = phase === 4 ? 1 : phase + 1;
				if (phase === 1) u.grow();
				if (phase === 4) { u.settle(); n = u.games; }
				ver++;
				return n < MAX || phase !== 4;
			}
			run.rate = n < 30 ? 8 : 30;
			seek(Math.min(MAX, n + Math.max(1, Math.round(n * 0.025))));
			return n < MAX;
		},
		reset() { warm = 0; u = new Uct(p, seed, MAX, c); n = 0; phase = 0; ver++; run.done = over; }
	});
	const pos = $derived(stopOf(n));

	function put(col: number) {
		if (over || !mine) return;
		const t = turn(p, col, n, seed + 500, c);
		last = t.reply >= 0 ? ([cellRow(p, col, t.reply), t.reply] as const) : null;
		p = t.p; mine = t.mine;
		fresh();
	}
	/** 독자가 a 열에, 이어서 기계가 b 열에 두었을 때 기계의 돌이 멈춘 행 */
	function cellRow(q: Pos, a: number, b: number) { const all = q.me | q.op; return rest(all | bit(rest(all, a), a), b); }
	function open(q: Pos, k = n, s = seed, withBonus = bonus) { p = q; mine = true; last = null; seed = s; bonus = withBonus; n = k; fresh(k); }

	/* 화면에 쓸 값 */
	const look = $derived.by(() => { void ver; return { table: u.table(), pick: u.games ? u.pick() : -1, deep: place(u).deep, games: u.games }; });
	const truth = $derived(verdicts(p).map((v) => (v === null ? null : v + 0)));
	const top = $derived(Math.max(...truth.map((v) => v ?? -2)));
	const most = $derived(Math.max(1, ...look.table.map((q) => q.visits)));
	/** 어느 열에 두어도 결과가 같은 판인가 */
	const flat = $derived(new Set(truth.filter((v) => v !== null)).size < 2);
	const cols = $derived(look.table.map((q, i) => ({ ...q, i, open: rest(p.me | p.op, i) >= 0, truth: truth[i], right: truth[i] === top })));
	const WORD = ['짐', '비김', '이김'];
	const chosen = $derived(cols[look.pick]), equal = $derived(cols.filter((q) => q.visits && q.visits === chosen?.visits));
	const twins = $derived(equal.filter((q) => q.rate === chosen?.rate).length > 1); // 횟수도 승률도 같은 열이 있는가
	/* 화면에 적힌 두 자리 수끼리 더해도 맞도록 반올림한 값을 더한다 */
	const both = (q: { rate: number; extra: number }) => fmt(Number(q.rate.toFixed(2)) + Number(q.extra.toFixed(2)));

	/* 한 단계씩 볼 때 판에 겹쳐 그릴 돌 */
	const shown = $derived.by(() => {
		void ver;
		const ghosts: Ghost[] = [], path: number[] = [];
		if (!phase) return { ghosts, path, win: [] as readonly Cell[] };
		let all = p.me | p.op, my = true; const both = [p.me, p.op];
		const add = (col: number, kind: Ghost['kind']) => { const r = rest(all, col); ghosts.push({ r, c: col, mine: my, k: ghosts.length + 1, kind }); all |= bit(r, col); both[my ? 0 : 1] |= bit(r, col); my = !my; };
		for (const j of u.path(phase === 1 || u.fresh < 0 ? u.stop : u.fresh).slice(1)) { path.push(j); add(u.col[j], j === u.fresh ? 'new' : 'path'); }
		if (phase >= 3) for (let i = 0; i < u.looseN; i++) add(u.loose[i], 'loose');
		return { ghosts, path, win: phase >= 3 && u.result !== 0.5 ? fourCells(both[u.result === 1 ? 0 : 1]) : [] };
	});
	const win = $derived(over && result ? fourCells(result > 0 ? me : it) : shown.win);
	const PHASE = [
		{ name: '고르기', say: '승률과 덤을 더한 점수가 가장 높은 가지를 따라 내려갑니다.' },
		{ name: '가지 뻗기', say: '아직 두어 본 적 없는 수 하나를 골라 가지를 새로 붙입니다.' },
		{ name: '끝까지 두기', say: '거기서부터 둘 다 아무 데나 두어 판을 끝냅니다.' },
		{ name: '되돌려 적기', say: '이기면 승점 1, 비기면 0.5를 지나온 가지마다 더합니다.' }
	];
	const road = $derived(shown.path.map((j) => `${u.col[j] + 1}열`).join(', '));

	/* 고른 열의 점수를 식에 넣는다. 한 단계씩 볼 때는 방금 따라간 열 */
	const focus = $derived.by(() => { void ver; const j = phase && shown.path.length ? shown.path[0] : u.kid[look.pick] ?? 0; return j && u.visits[j] ? { col: u.col[j], N: u.visits[0], v: u.visits[j], ...u.score(j) } : null; });

	/* 정답을 고른 비율은 그래프가 화면에 들어오면 재기 시작한다 */
	const REPS = 100;
	let box = $state<HTMLElement>(), seen = $state(false), tests = $state.raw<[Trial, Trial] | null>(null), beat = $state(0);
	const meter = new Runner({
		rate: 60,
		step() { if (!tests) return false; const [a, b] = tests; const more = a.done <= b.done ? a.step() || !b.over : b.step() || !a.over; if (a.done !== beat) beat = a.done; return more; }
	});
	$effect(() => {
		const q = p;
		if (!seen) return;
		untrack(() => { tests = [new Trial(q, REPS, Math.SQRT2), new Trial(q, REPS, 0)]; beat = 0; meter.restart(); });
		return () => meter.pause();
	});
	onMount(() => { const io = new IntersectionObserver((e) => { if (e.some((q) => q.isIntersecting)) { seen = true; io.disconnect(); } }, { rootMargin: '120px' }); if (box) io.observe(box); return () => io.disconnect(); });
	const curves = $derived.by(() => { void beat; void meter.done; return tests ? tests.map((t) => t.rates()) : [[], []]; });
	const luck = $derived(over ? 1 : chance(p));
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '내 돌' }, { tone: 'ink', text: '기계의 돌', mark: 'ring' }, { tone: 'model', text: '가장 많이 시험한 열과 가지' }, { tone: 'good', text: '정답인 열', mark: 'square' },
		...(phase >= 3 ? [{ tone: 'ink3', text: '아무렇게나 둔 수', mark: 'dash' } as const] : [])
	]}
	predict={{
		ask: '모의 대국 1,000번을 그때그때 승률이 가장 높은 열에만 씁니다. 정답인 열을 찾을 수 있을까요?',
		options: ['거의 언제나 찾는다', '절반쯤은 놓친다', '한 번도 찾지 못한다'],
		answer: 1,
		because: '처음 몇 번에서 운 나쁘게 진 열은 승률이 낮아 다시 시험받지 못합니다. 그 열이 정답이면 1,000번을 다 써도 알아내지 못합니다. 덜 본 열에 덤을 주면 그런 열도 가끔 다시 시험합니다.',
		check: '‘덜 본 열에 덤’을 끄고 횟수를 1,000번으로 올린 뒤 ‘운 바꾸기’를 여러 번 눌러 보세요. 100번씩 되풀이해 잰 결과는 아래 그래프에 있습니다.'
	}}
	change={{ from: 'minimax', text: '끝까지 다 읽는 대신, 아무렇게나 끝까지 두어 본 결과를 모아 승률로 고릅니다.' }}
	tries={[
		{ title: '10번만 두어 보고 고르기', look: '승률 100%인 열이 나오기도 합니다. ‘운 바꾸기’를 여러 번 누르면 고르는 열이 이리저리 바뀝니다. 10번으로는 좋은 열인지 운이 좋았는지 가릴 수 없습니다.', run: () => open(START, 10, 1, true) },
		{ title: '덤 없이 승률만 보고 3,000번', look: '끝까지 읽으면 지는 5열에 2,986번을 씁니다. 처음에 운 좋게 이긴 열만 다시 시험해서 다른 열이 더 좋은지 끝내 모릅니다.', run: () => open(START, MAX, 20, false) },
		{ title: '승률이 높은데 지는 열', look: '3,000번을 두고도 승률이 가장 높은 3열을 고르지만 정답은 4열입니다. 3열에 두면 상대가 4열로 받아 이깁니다. 그러려면 끝까지 맞는 수를 이어 가야 하는데, 아무렇게나 둔 대국에서는 그런 일이 드뭅니다.', run: () => open(TRAP, MAX, 12, true) },
		{ title: '빈 판에서 기계와 두기', look: '기계는 화면에 적힌 횟수만큼 모의 대국을 두어 보고 응수합니다. 10번으로 낮추면 바로 이기는 수나 꼭 막아야 할 수를 자주 놓칩니다. 300번이면 거의 놓치지 않습니다.', run: () => open(EMPTY, 300, 78, true) }
	]}
>
	{#snippet intro()}
		<p>돌을 떨어뜨려 넷을 먼저 이으면 이깁니다. 바둑처럼 큰 판에서는 앞으로 둘 수를 끝까지 다 따져 볼 수 없고, 판세를 점수로 매기기도 어렵습니다. 그래서 아무렇게나 끝까지 두어 보는 모의 대국을 여러 번 하고, 자주 이긴 자리를 고릅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lay">
			<div class="left">
				<div class="say">
					{#if over}<p><b>{result > 0 ? '내가 이겼습니다.' : result < 0 ? '기계가 이겼습니다.' : '비겼습니다.'}</b> 아래 단추로 다시 시작합니다.</p>
					{:else}<p><b>내 차례입니다.</b> 열을 누르면 돌이 떨어지고, 기계도 모의 대국을 {int(Math.max(1, n))}번 두어 보고 응수합니다.</p>{/if}
					<div class="btns"><Btn onclick={() => open(START)} disabled={p === START}>처음 판으로</Btn><Btn onclick={() => open(EMPTY)} disabled={p === EMPTY}>빈 판에서</Btn></div>
				</div>
				<div class="grid">
					<span class="lab"></span>
					<div class="board"><Four mine={me} theirs={it} label="가로 다섯, 세로 네 칸의 판" ghosts={shown.ghosts} {win} {last} pick={phase || over ? -1 : look.pick} onpick={over ? undefined : put} say={(i) => `${i + 1}열에 두기`} /></div>
					<span class="lab">시험한<br />횟수</span>
					{#each cols as q (q.i)}<div class={['bar', { on: q.i === look.pick }]}><span class="num">{q.open && !over ? int(q.visits) : ''}</span><i style:height="{q.visits ? Math.max(2, (54 * q.visits) / most) : 0}px"></i></div>{/each}
					<span class="lab">승률</span>
					{#each cols as q (q.i)}<div class={['val num', { on: q.i === look.pick }]}>{q.visits ? pct(q.rate) : '–'}</div>{/each}
					<span class="lab">끝까지<br />읽으면</span>
					{#each cols as q (q.i)}<div class="val"><span class={{ right: q.right && !over && !flat }}>{q.truth === null ? '–' : WORD[q.truth + 1]}</span></div>{/each}
				</div>
			</div>
			<div class="tree">
				<ol class="strip">{#each PHASE as s, i (s.name)}<li class={{ on: phase === i + 1 }}><b class="num">{i + 1}</b> {s.name}</li>{/each}</ol>
				<p class="line">{over ? '끝난 판이라 더 둘 수가 없습니다.' : phase ? PHASE[phase - 1].say : '모의 대국 한 번은 이 네 단계입니다. ‘한 단계’를 누르면 차례로 보입니다.'}</p>
				<Tree {u} {ver} {phase} pick={look.pick} levels={CELLS - p.n} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="모의 대국 횟수" value={pos} min={0} max={STOPS.length - 1} f={() => int(n) + '번'} disabled={over} onchange={(v) => { run.pause(); warm = 0; seek(STOPS[Math.round(v)]); run.done = n >= MAX; }} />
		<Player {run} play="계속 두기" reset="0번으로" always />
		<Toggle label="덜 본 열에 덤" bind:checked={bonus} disabled={over} onchange={() => fresh()} />
		<Btn onclick={() => { seed++; fresh(); }} disabled={over || n === 0}>운 바꾸기</Btn>
	{/snippet}

	{#snippet now()}
		{#if over}
			<p>{result > 0 ? '내 돌 네 개가 이어졌습니다.' : result < 0 ? '기계의 돌 네 개가 이어졌습니다.' : '판이 다 찼고 이어진 네 개가 없습니다.'} ‘처음 판으로’나 ‘빈 판에서’를 누르면 다시 둘 수 있습니다.</p>
		{:else if phase === 1}
			<p>{int(n + 1)}번째 모의 대국입니다. {#if road}점수가 높은 가지를 따라 <b>{road}</b>에 차례로 두었습니다.{:else}아직 시험하지 않은 열이 있어 지금 판에서 멈췄습니다.{/if}</p>
			{#if focus && road}<p>{focus.col + 1}열의 점수는 승률 {fmt(focus.rate)}에 덤 {josa(fmt(focus.extra), '을')} 더해 <b class="num">{both(focus)}</b>입니다. 지금 이 점수가 가장 높은 열입니다.</p>{/if}
		{:else if phase === 2}
			<p>{#if u.fresh > 0}두어 본 적 없는 <b>{u.col[u.fresh] + 1}열</b>을 {shown.path.length}수째 자리에 새로 붙였습니다. 이 가지의 승률은 아직 모릅니다.{:else}내려온 자리가 이미 끝난 판이라 새 가지를 붙이지 않습니다.{/if}</p>
		{:else if phase === 3}
			<p>{#if u.looseN}둘 다 아무 데나 <b class="num">{u.looseN}</b>수를 더 두었습니다.{:else}더 둘 것 없이 판이 끝났습니다.{/if} 이번에는 {u.result === 1 ? '내가 이겼습니다' : u.result === 0 ? '내가 졌습니다' : '비겼습니다'}. 점선 테두리의 돌이 아무렇게나 둔 수입니다.</p>
		{:else if phase === 4}
			<p>지나온 가지 {shown.path.length}개에 시험 횟수 1과 승점 {josa(u.result, '을')} 더했습니다. {#if focus}{focus.col + 1}열은 이제 {int(focus.v)}번 시험해 승률이 <b class="num">{pct(focus.rate, 1)}</b>입니다.{/if}</p>
		{:else if n === 0}
			<p>아직 한 번도 두어 보지 않아 어느 열이 좋은지 모릅니다. ‘계속 두기’나 ‘한 단계’를 누르세요.</p>
		{:else if chosen}
			{#if equal.length > 1}<p>{int(n)}번 가운데 {josa(equal.map((q) => `${q.i + 1}열`).join(', '), '을')} 똑같이 {int(chosen.visits)}번씩 시험했습니다. {twins ? `승률까지 ${pct(chosen.rate)}로 같은 열이 있어 그 가운데 맨 왼쪽인` : `그 가운데 승률이 ${pct(chosen.rate)}로 앞선`} <b>{chosen.i + 1}열</b>을 고릅니다.</p>
			{:else}<p>{int(n)}번 가운데 <b>{chosen.i + 1}열</b>을 가장 많은 <b class="num">{int(chosen.visits)}</b>번 시험했습니다. 승률은 {pct(chosen.rate)}이고 가지는 {look.deep[chosen.i]}수 앞까지 뻗었습니다.</p>{/if}
			<p>{flat ? `끝까지 읽어 보면, 둘 다 최선을 다할 때 어느 열에 두어도 ${top > 0 ? '내가 이기는' : top < 0 ? '상대가 이기는' : '비기는'} 판입니다.` : chosen.right ? '둘 다 최선을 다하는 경우를 끝까지 읽은 정답과 같습니다.' : `둘 다 최선을 다하는 경우를 끝까지 읽어 보면 ${josa(cols.filter((q) => q.right).map((q) => q.i + 1 + '열').join(', '), '이')} 정답이라 이번에는 틀렸습니다.`}{!flat && chosen.truth === -1 && chosen.rate > 0.5 ? ' 승률은 절반을 넘지만, 상대가 끝까지 최선을 다하면 이 열은 집니다.' : ''}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>지금 판에서 시작해 판이 끝날 때까지 가상으로 두어 보는 것을 <b>모의 대국</b>이라고 합니다. 이미 아는 가지를 따라 내려가 새 수를 하나 붙이고, 거기서부터는 둘 다 아무 데나 둡니다. 결과는 지나온 가지마다 적습니다. 좋은 자리에서는 아무렇게나 두어도 대개 더 자주 이깁니다.</p>
		<p>어느 가지로 내려갈지는 <b>점수</b>로 정합니다. 점수는 지금까지의 승률에, 덜 시험한 가지일수록 커지는 덤을 더한 값입니다. 그래서 승률이 높은 가지를 자주 시험하면서도 나머지를 가끔 다시 봅니다. 정해진 횟수를 채우면 가장 많이 시험한 열에 둡니다. 몇 번 시험하지 않은 열의 승률은 운에 크게 흔들려서 믿기 어렵습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{점수}=\frac{w}{n}+c\sqrt{\frac{\ln N}{n}}`} say="점수는 n분의 w 더하기, c 곱하기 루트 n분의 로그 N">
			<M t={itex`n`} say="엔" />은 이 가지를 시험한 횟수, <M t={itex`w`} say="더블유" />는 거기서 얻은 승점(이기면 1, 비기면 0.5)의 합이라 앞부분이 승률입니다. 뒷부분이 덤이고, <M t={itex`c`} say="씨" />는 덤의 크기를 정하는 수로 지금은 {bonus ? '1.41' : '0'}입니다. <M t={itex`N`} say="큰 엔" />은 이 가지가 갈라져 나온 자리를 지나간 횟수이고, <M t={itex`\ln N`} say="로그 엔" />은 <M t={itex`N`} say="큰 엔" />이 100이면 4.6, 1,000이면 6.9로 천천히 느는 수입니다. 그래서 다른 가지만 시험하는 동안 이 가지의 덤은 조금씩 커집니다. 상대 차례에는 상대의 승률로 계산합니다.
		</Formula>
		<Formula html={tex`\live{col}{3}\text{열}:\ \ \live{q}{0.62}+\live{c}{1.41}\sqrt{\frac{\ln \live{N}{100}}{\live{n}{30}}}=\live{q2}{0.62}+\live{e}{0.55}=\model{\live{s}{1.17}}`} live={focus ? { col: focus.col + 1, q: fmt(focus.rate), c: fmt(c), N: int(focus.N), n: int(focus.v), q2: fmt(focus.rate), e: fmt(focus.extra), s: both(focus) } : { col: '–', q: '–', c: fmt(c), N: '–', n: '–', q2: '–', e: '–', s: '–' }} say="지금 화면에서 고른 열의 점수. 승률에 덤을 더한 값">
			{focus ? `지금 ${focus.col + 1}열의 점수입니다. ${bonus ? '자주 시험할수록 덤이 줄어 점수가 승률에 가까워집니다.' : '덤을 껐으니 점수가 곧 승률입니다.'}` : over ? '끝난 판이라 매길 점수가 없습니다.' : '모의 대국을 한 번이라도 두면 숫자가 채워집니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div bind:this={box}>
			<Chart label="모의 대국 횟수에 따라 정답인 열을 고른 비율" series={[{ name: '덤을 더해 고를 때', data: curves[0], tone: 'model' }, { name: '승률만 보고 고를 때', data: curves[1], tone: 'ink3' }]} x={[1, 3]} y={[0, 1]} height={250} xlabel="모의 대국 횟수" ylabel="정답을 고른 비율" fx={(v) => { const k = 10 ** v; return Math.abs(k - Math.round(k)) < 1e-6 ? int(k) : ''; }} fy={(v) => pct(v)} hline={{ at: luck, text: '아무 열이나 찍을 때' }} vline={n >= 10 && n <= 1000 && !over ? { at: Math.log10(n), text: `지금 ${int(n)}번` } : undefined} empty={over ? '끝난 판입니다' : '재는 중입니다'} />
			<p class="note">지금 판에서 운만 바꾸어 {beat || REPS}번씩 되풀이해 잰 값입니다. {luck === 1 ? '이 판은 어느 열에 두어도 결과가 같아 모두 정답으로 셉니다.' : ''}</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>화면의 승률은 아무렇게나 둔 대국까지 섞어 센 비율입니다. 실제 상대를 이길 확률이 아니며, 횟수가 적으면 크게 흔들립니다. 상대가 꼭 맞는 한 수로만 이길 수 있는 자리에서는 많이 두어 보아도 틀릴 때가 있습니다.</p>
		<p>이 판은 작아서 끝까지 읽은 정답과 견줄 수 있습니다. 바둑에서는 정답을 모르는 채 승률만 보고 두어야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2006년 레미 쿨롱이 이 방법에 몬테카를로 트리 탐색이라는 이름을 붙여 발표했습니다. 그가 만든 바둑 프로그램 크레이지 스톤은 같은 해 컴퓨터 올림피아드의 9줄 바둑에서 우승했습니다.</p>
		<p>승률에 덤을 더해 가지를 고르는 방식은 같은 해 레벤테 코치시와 처버 세페슈바리가 내놓았습니다. 화면에서 쓰는 식이 이것입니다.</p>
	{/snippet}
</Sim>

<style>
	.lay { display: grid; grid-template-columns: 316px minmax(0, 1fr); gap: 0 30px; align-items: start; }
	.say { font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.say p { margin: 0; min-height: 3.2em; }
	.say b { color: var(--ink); }
	.btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
	.btns :global(button) { min-height: 38px; font-size: 15px; padding: 4px 12px; }
	.grid { display: grid; grid-template-columns: 56px repeat(5, minmax(0, 1fr)); align-items: end; }
	.board { grid-column: 2 / 7; }
	.lab { font-size: 13px; line-height: 1.35; color: var(--ink2); align-self: center; }
	.bar { display: grid; align-content: end; justify-items: center; height: 82px; font-size: 14px; color: var(--ink2); }
	.bar i { display: block; width: 62%; background: var(--rule2); }
	.bar.on i { background: var(--model); }
	.on { color: var(--ink); font-weight: 700; }
	.val { text-align: center; font-size: 15px; line-height: 1.4; padding: 6px 0; border-top: 1px solid var(--rule); color: var(--ink2); }
	.val.on { color: var(--ink); }
	.right { display: inline-block; padding: 0 7px; color: var(--ink); font-weight: 700; background: var(--good-wash); box-shadow: inset 0 -2px 0 var(--good); }
	.strip { list-style: none; display: grid; grid-template-columns: repeat(4, auto); margin: 0; padding: 0; border: 1px solid var(--rule2); font-size: 14px; line-height: 1.4; }
	.strip li { padding: 7px 4px; text-align: center; color: var(--ink2); white-space: nowrap; }
	.strip li + li { border-left: 1px solid var(--rule2); }
	.strip .on { background: var(--model-wash); color: var(--ink); font-weight: 650; box-shadow: inset 0 -3px 0 var(--model); }
	.strip b { font-weight: 700; }
	.line { margin: 8px 0 10px; min-height: 3.2em; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.note { margin: 6px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 860px) {
		.lay { grid-template-columns: minmax(0, 1fr); gap: 20px; }
		.left { display: grid; gap: 14px; }
		.grid { width: 100%; max-width: 326px; margin-inline: auto; }
		.say { order: 1; }
		.say p, .line { min-height: 0; }
		.btns { margin-bottom: 0; }
		.strip { grid-template-columns: repeat(2, 1fr); }
		.strip li:nth-child(3) { border-left: 0; }
		.strip li:nth-child(n + 3) { border-top: 1px solid var(--rule2); }
	}
</style>
