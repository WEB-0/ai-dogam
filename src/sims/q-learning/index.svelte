<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Btn, Chart, Formula, Runner, tex, fmt, int, pct, josa, mix, openSvg, theme, type Tone } from '#kit';
	import Room from '../../worlds/room/Room.svelte';
	import { DIR, GOAL, MOVE_NAME, open, PIT } from '../../worlds/room/room';
	import { ALL, ALPHA, CLIFF, END, LAST, one, survey, Tape, turn, type Step, type Survey, type View } from './algo';

	/* 로봇 300대를 가르쳐 보았을 때 가장 흔한 모습이 비율마다 나오는 씨앗. 첫 세 판까지는 걸음마다 보여 준다 */
	const HOME = 140670, SLOW = 3;
	let eps = $state(0.1);
	/** 몇 번째 판(1부터), 그 판에서 몇 걸음째 */
	let n = $state(1), k = $state(END);
	/** 비율을 움직여, 끝까지 배운 결과를 먼저 보는 중 */
	let peek = $state(false);
	const tape = $derived({ q: new Tape('q', eps, HOME), sarsa: new Tape('sarsa', eps, HOME) });
	const longest = $derived(Math.max(tape.q.long(n), tape.sarsa.long(n)));
	const A = $derived(tape.q.at(n, k)), B = $derived(tape.sarsa.at(n, k));
	let whole = false;
	const run = new Runner({
		rate: 8,
		step() {
			if (peek) { peek = false; n = 1; k = END; }
			if (!run.playing && !whole) own = false;
			if (k >= longest) { n++; k = 0; }
			k = whole || (run.playing && n > SLOW) ? END : k + 1;
			run.rate = n <= SLOW ? 8 : n > LAST ? 60 : Math.min(120, 2 * 1.07 ** (n - SLOW));
			return n < ALL || k < longest;
		},
		reset() { n = 1; k = END; peek = own = false; run.rate = 8; }
	});
	function game() { whole = true; run.step(); whole = false; }
	/* 비율을 정하면 끝까지 배운 결과가 바로 보인다. ‘학습시키기’를 누르면 처음부터 배운다 */
	function result() { if (run.playing) return; run.count = 0; run.done = false; peek = true; n = ALL; k = END; }
	function go(e: number, at: { n: number; k: number }) { eps = e; run.reset(); n = at.n; k = at.k; run.count = at.n; }

	/* 들여다보는 칸. 처음과 한 걸음씩 볼 때는 로봇이 방금 떠난 칸을 따라가고, 그 밖에는 독자가 고른 칸이다 */
	let pick = $state(24), own = $state(false);
	const near = $derived(!own && !run.playing && !peek && (k < END || n === 1));
	const cellA = $derived(near && A.last ? A.last.s : pick), cellB = $derived(near && B.last ? B.last.s : pick);
	const where = (i: number) => `${Math.floor(i / CLIFF.cols) + 1}행 ${(i % CLIFF.cols) + 1}열`;
	function choose(i: number) { if (open(CLIFF, i)) { pick = i; own = true; } }
	/* 칸을 누르면 그 칸을 들여다본다. 쪽을 넘기려고 스치는 손짓은 막지 않는다 */
	const tap = (el: Element) => {
		openSvg(el);
		const svg = (el as SVGElement).ownerSVGElement!;
		const f = (e: MouseEvent) => { const b = svg.getBoundingClientRect(), c = Math.floor(((e.clientX - b.left) / b.width) * CLIFF.cols), r = Math.floor(((e.clientY - b.top) / b.height) * CLIFF.rows); if (c >= 0 && c < CLIFF.cols && r >= 0 && r < CLIFF.rows) choose(r * CLIFF.cols + c); (el as SVGElement).focus({ preventScroll: true }); };
		svg.style.cursor = 'pointer'; svg.style.outline = 'none';
		svg.addEventListener('click', f);
		return () => svg.removeEventListener('click', f);
	};
	function key(e: KeyboardEvent, i: number) {
		const a = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
		if (a < 0) return;
		e.preventDefault();
		const r = Math.floor(i / CLIFF.cols) + DIR[a][0], c = (i % CLIFF.cols) + DIR[a][1];
		if (c >= 0 && c < CLIFF.cols && r >= 0 && r < CLIFF.rows) choose(r * CLIFF.cols + c);
	}

	/* 칸의 네 귀퉁이. 옆 칸으로 넘어가는 화살표를 가리지 않게 가운데를 비운다 */
	const corners = (x: number, y: number, w: number) => { const q = w * 0.27, z = x + w, t = y + w; return `M${x} ${y + q}V${y}H${x + q}M${z - q} ${y}H${z}V${y + q}M${z} ${t - q}V${t}H${z - q}M${x + q} ${t}H${x}V${t - q}`; };

	/* 칸을 네 조각으로 나누어 방향마다 적힌 점수를 칠한다. 많이 잃는 쪽일수록 진하고, 가장 나은 쪽은 조금 옅게 해 눈에 띄게 한다 */
	const deep = (x: number, best: boolean) => Math.min(1, -x / 100) ** 0.55 * (best ? 0.6 : 1);
	const shade = $derived((x: number, best: boolean) => (x < 0 ? mix(theme.c.paper, theme.c.err, deep(x, best)) : undefined));
	const quad = $derived((v: View) => (i: number) => [0, 1, 2, 3].map((a) => shade(v.Q[i * 4 + a], v.arrows[i] === a)));
	/* 크게 그린 칸 하나 (112px). 위, 오른쪽, 아래, 왼쪽 조각과 숫자 자리 */
	const WEDGE = ['M0 0H112L56 56z', 'M112 0V112L56 56z', 'M112 112H0L56 56z', 'M0 112V0L56 56z'], SPOT = [[56, 19], [88, 56], [56, 94], [24, 56]];

	/* 같은 조건으로 로봇 100대를 더 가르쳐 배운 길을 센다. 화면이 뜬 뒤, 재생하지 않는 동안 한 대씩 계산한다 */
	const ROBOTS = 100, book = new Map<string, Survey>(), tag = (e: number) => e.toFixed(2);
	let count = $state.raw<Survey | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function work() {
		const s = book.get(tag(eps)) ?? survey(eps), idle = run.playing || s.robots >= ROBOTS;
		book.set(tag(eps), s);
		if (!idle) one(s);
		if (s.robots && (s.robots % 5 === 0 || s.robots >= ROBOTS) && (count?.eps !== s.eps || count.robots !== s.robots)) count = { ...s, q: s.q.slice(), sarsa: s.sarsa.slice() };
		timer = setTimeout(work, idle ? 200 : 6);
	}
	onMount(() => { timer = setTimeout(work, 400); return () => clearTimeout(timer); });
	const tally = $derived(count && count.eps === eps ? count : survey(eps));

	const nth = (v: number) => (v <= 10 ? '첫 두 세 네 다섯 여섯 일곱 여덟 아홉 열'.split(' ')[v - 1] + ' 번째' : `${v}번째`);
	const points = (v: number | null) => (v === null ? '–' : `${fmt(v, 0)}점`);
	const ROAD = ['절벽에 붙은', '절벽에서 한 칸 떨어진', '절벽에서 두 칸 떨어진'];
	const road = (v: View) => `${ROAD[v.gap]} ${v.path.length - 1}걸음 길`;
	const learned = $derived(A.found && B.found ? (A.gap === B.gap ? `두 로봇 모두 ${road(A)}을 배웠습니다.` : `Q-러닝은 ${road(A)}을, SARSA는 ${road(B)}을 배웠습니다.`) : A.found || B.found ? `${A.found ? 'Q-러닝' : 'SARSA'}만 목표까지 이어진 길을 찾았습니다.` : '아직 목표까지 이어진 길은 없습니다.');
	const fell = (v: View) => CLIFF.cell[v.trail[v.trail.length - 1]] === PIT;
	const met = (v: View) => (fell(v) ? '절벽에 떨어졌습니다' : '목표에 닿았습니다');
	/* 식에 넣을 걸음. 다음 칸의 점수를 옮겨 적은 가장 최근 걸음 */
	const first: Step = { s: 0, a: 0, t: 0, b: 0, pay: -1, end: false, from: 0, to: -ALPHA, seen: 0, top: 0 };
	const fA = $derived(A.copied ?? first), fB = $derived(B.copied ?? first);
	const num = (v: number) => (v < 0 ? `(${fmt(v, 1)})` : fmt(v, 1));
	const live = (f: Step) => ({ v: fmt(f.from, 1), u: num(f.seen), w: num(f.from), n: fmt(f.to, 1) });
</script>

{#snippet lane(name: string, sub: string, tone: Tone, v: View, i: number)}
	<h3><i style:background="var(--{tone})"></i>{name} <small>{sub}</small></h3>
	<Room room={CLIFF} label="{name}이 절벽 옆길에서 배운 점수와 길" quad={quad(v)} arrow={(j) => v.arrows[j]} path={v.path} trail={v.trail} robot={v.trail[v.trail.length - 1]} endText={(j) => (CLIFF.cell[j] === GOAL ? '목표' : '')} maxHeight={224}>
		{#snippet children(s)}
			{const x = $derived((i % CLIFF.cols) * s.cell)}{const y = $derived(Math.floor(i / CLIFF.cols) * s.cell)}
			<text class="cliff" x={s.cell * 1.25} y={s.cy(3)} dy="0.35em" style:font-size="{Math.min(15, Math.max(12, s.cell * 0.36))}px">절벽 (떨어지면 −100점)</text>
			{#if k < END && !v.done && v.last}<path class="aim" d="M0 -6L6 4H-6z" transform="translate({s.cx(v.last.t % CLIFF.cols)} {s.cy(Math.floor(v.last.t / CLIFF.cols))}) rotate({v.last.b * 90}) translate(0 {-s.cell * 0.39})" />{/if}
			<path class="rim" d={corners(x, y, s.cell)} />
			<path class="frame" d={corners(x, y, s.cell)} {@attach tap} tabindex="0" role="slider" aria-label="{name}에서 들여다보는 칸" aria-valuenow={i} aria-valuemin={0} aria-valuemax={CLIFF.start} aria-valuetext={where(i)} onkeydown={(e) => key(e, i)} />
		{/snippet}
	</Room>
{/snippet}

{#snippet lens(name: string, tone: Tone, v: View, i: number)}
	{const q = $derived([0, 1, 2, 3].map((a) => v.Q[i * 4 + a]))}{const best = $derived(v.arrows[i])}
	<div>
		<p><i style:background="var(--{tone})"></i>{name}</p>
		<svg viewBox="0 0 112 112" role="img" aria-label="{name}, {where(i)}. {q.map((x, a) => `${MOVE_NAME[a]} ${fmt(x, 1)}`).join(', ')}">
			{#each WEDGE as d, a (a)}<path {d} fill={shade(q[a], a === best) ?? 'var(--paper)'} />{/each}
			<path class="cross" d="M0 0L112 112M112 0L0 112M0 0H112V112H0z" />
			{#if near && v.last}<path class="fixed" d={WEDGE[v.last.a]} />{/if}
			{#each SPOT as [x, y], a (a)}<text {x} {y} dy="0.35em" text-anchor="middle" class={{ best: a === best, pale: deep(q[a], a === best) > 0.85 }}>{fmt(q[a], 1)}</text>{/each}
		</svg>
	</div>
{/snippet}

{#snippet step(name: string, v: View)}
	{const o = $derived(v.last)}
	{#if k > v.long}<p><b>{name}</b> 로봇은 {v.long}걸음 만에 {met(v)}. 다음 판을 기다립니다.</p>
	{:else if o}<p><b>{name}</b> 로봇은 {josa(MOVE_NAME[o.a], '으로')} {o.s === o.t ? '가려다 지도 끝에 막혔습니다' : o.end ? `가서 ${met(v)}` : '갔습니다'}. {o.end ? '' : name === 'SARSA' ? `다음에는 ${josa(MOVE_NAME[o.b], '으로')} 가기로 했고, 그쪽 점수 ${josa(fmt(o.seen, 1), '을')} 보고 ` : `새로 선 칸에서 가장 큰 점수 ${josa(fmt(o.seen, 1), '을')} 보고 `}떠난 칸의 {MOVE_NAME[o.a]} {#if fmt(o.from, 1) === fmt(o.to, 1)}점수는 <b class="num">{fmt(o.to, 1)}</b> 그대로 두었습니다.{:else}점수를 <b class="num">{fmt(o.from, 1)}</b>에서 <b class="num">{fmt(o.to, 1)}</b>{josa(fmt(o.to, 1), '으로').slice(fmt(o.to, 1).length)} 고쳤습니다.{/if}</p>{/if}
{/snippet}

<Sim
	legend={[
		{ tone: 'err', text: '방향마다 적힌 점수 (진할수록 많이 잃음)', mark: 'area' }, { tone: 'ink3', text: '이번 판에 걸은 길', mark: 'line' }, ...(A.found || B.found ? [{ tone: 'model' as const, text: '배운 길', mark: 'line' as const }] : []), ...(k < END ? [{ tone: 'ink' as const, text: '다음에 갈 쪽', mark: 'tri' as const }] : []), { tone: 'hand', text: '들여다보는 칸 (눌러서 옮김)', mark: 'ring' }
	]}
	predict={{
		ask: '한 로봇은 절벽에 붙은 가장 짧은 길을, 다른 로봇은 한 칸 떨어져 돌아가는 길을 배웁니다. 배우는 동안 점수를 덜 잃는 쪽은 어느 쪽일까요?',
		options: ['가장 짧은 길을 배운 로봇', '돌아가는 길을 배운 로봇', '둘이 비슷하다'],
		answer: 1,
		because: '배우는 동안에는 열 걸음에 한 번꼴로 아무 쪽으로나 갑니다. 절벽에 붙어 걷다가 아래쪽이 뽑히면 100점을 잃습니다. 한 칸 떨어져 걸으면 한 번 잘못 디뎌도 떨어지지 않습니다.',
		check: '끝까지 배우게 한 뒤 표에서 ‘배우는 동안’과 ‘탐험을 끈 뒤’를 견주어 보세요.'
	}}
	change={{ from: 'td-learning', text: '칸마다 값 하나가 아니라 네 방향의 점수를 따로 적습니다. 그 점수를 보고 어디로 갈지도 스스로 고릅니다.' }}
	tries={[
		{ title: 'SARSA가 절벽 쪽을 고른 순간', look: '한 걸음만 들여다봅니다. SARSA 로봇이 다음 걸음으로 하필 아래를 골랐습니다. 그쪽 점수 −71.8을 옮겨 적느라 방금 떠난 칸의 오른쪽 점수가 −15.0에서 −20.7로 깎였습니다. Q-러닝이라면 가장 큰 점수 −11.8을 보았을 것입니다.', run: () => go(0.1, turn(0.1, HOME)) },
		{ title: '다 배운 뒤 탐험을 끄기', look: '800판까지는 SARSA가 점수를 덜 잃습니다. 그 뒤로 아무 쪽으로나 가기를 끄면 순위가 뒤집힙니다. 가장 짧은 길을 배운 Q-러닝은 한 판에 11점, SARSA는 13점을 잃습니다.', run: () => { go(0.1, { n: LAST, k: END }); run.play(); } },
		{ title: '탐험을 50%로 올리기', look: 'SARSA는 절벽에서 두 칸 떨어진 길로 물러납니다. Q-러닝은 그래도 절벽에 붙은 길을 고르고, 배우는 800판 가운데 607판을 떨어져서 끝냅니다.', run: () => { run.pause(); eps = 0.5; result(); } },
		{ title: '탐험을 0%로 내리기', look: '두 로봇이 같은 길을 배웁니다. 늘 점수가 가장 큰 쪽으로만 가면 실제로 고른 방향의 점수가 곧 가장 큰 점수입니다. 안 가 본 방향은 0점이라 좋아 보이므로 탐험을 따로 하지 않아도 두루 가 봅니다.', run: () => { run.pause(); eps = 0; result(); } }
	]}
>
	{#snippet intro()}
		<p>목표는 절벽 건너편인데 로봇은 절벽이 어디인지 모릅니다. 한 걸음마다 1점을 잃고, 절벽에 떨어지면 100점을 잃고 그 판이 끝납니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div class="rooms">
				{@render lane('Q-러닝', '다음 칸에서 가장 큰 점수를 옮겨 적는다', 'c2', A, cellA)}
				{@render lane('SARSA', '다음에 실제로 고른 방향의 점수를 옮겨 적는다', 'c4', B, cellB)}
			</div>
			<div class="side">
				<p>{near ? '주황 칸의 점수 (파란 쪽을 방금 고침)' : '주황 칸에 적힌 네 방향의 점수'}</p>
				<div class="pair">{@render lens('Q-러닝', 'c2', A, cellA)}{@render lens('SARSA', 'c4', B, cellB)}</div>
				<table class="tbl">
					<thead><tr><th>지금까지</th><th class="n">Q-러닝</th><th class="n">SARSA</th></tr></thead>
					<tbody>
						<tr><th>배운 길</th><td class="n">{A.found ? `${A.path.length - 1}걸음` : '–'}</td><td class="n">{B.found ? `${B.path.length - 1}걸음` : '–'}</td></tr>
						<tr><th>절벽에 떨어진 판</th><td class="n">{A.falls}판</td><td class="n">{B.falls}판</td></tr>
						<tr><th>한 판의 점수<small>배우는 동안 (최근&nbsp;100판)</small></th><td class="n">{points(A.during)}</td><td class="n">{points(B.during)}</td></tr>
						<tr><th>한 판의 점수<small>탐험을 끈 뒤</small></th><td class="n">{points(A.after)}</td><td class="n">{points(B.after)}</td></tr>
					</tbody>
				</table>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 걸음" always />
		<Btn onclick={game} disabled={run.done}>한 판</Btn>
		<Slider label="아무 쪽으로나 가 보는 비율 ε (탐험)" bind:value={eps} min={0} max={0.5} step={0.05} f={(v) => pct(v)} ends={['늘 배운 대로', '절반은 아무렇게나']} onchange={result} />
	{/snippet}

	{#snippet now()}
		{#if k < END && run.playing}
			<p><b>{nth(n)} 판.</b> 아직 아는 것이 거의 없어 헤맵니다.</p>
			<p>한 걸음 갈 때마다 방금 떠난 칸의 점수를 조금씩 고칩니다.</p>
		{:else if k < END}
			<p><b>{nth(n)} 판, {k}걸음째</b></p>
			{@render step('Q-러닝', A)}{@render step('SARSA', B)}
		{:else if n === 1}
			<p>두 로봇이 첫 판을 걸었습니다. 아는 것이 없어 이리저리 헤맵니다. {fell(A) && fell(B) ? `Q-러닝 로봇은 ${A.long}걸음, SARSA 로봇은 ${B.long}걸음 만에 절벽에 떨어졌습니다.` : `Q-러닝 로봇은 ${A.long}걸음 만에 ${met(A)}. SARSA 로봇은 ${B.long}걸음 만에 ${met(B)}.`}</p>
			{#if near && fell(A) && fell(B)}<p>마지막에 선 주황 칸에서 절벽으로 간 방향의 점수만 크게 깎였습니다.</p>{/if}
		{:else if n > LAST && eps === 0}
			<p>탐험 없이 {int(n)}판을 걸었습니다. {learned}</p>
			<p>절벽에는 Q-러닝이 <b class="num">{A.falls}</b>판, SARSA가 <b class="num">{B.falls}</b>판 떨어졌고, 지금은 {A.after === B.after ? `둘 다 한 판에 ${points(A.after)}` : `한 판에 ${points(A.after)}과 ${points(B.after)}`}입니다.</p>
		{:else if n > LAST}
			<p>탐험 {pct(eps)}로 {LAST}판을 배운 뒤 탐험을 끄고 {n - LAST}판을 더 걸었습니다. {learned}</p>
			<p>한 판의 점수를 평균하면, 배우는 동안의 마지막 100판에서는 Q-러닝이 <b class="num">{points(A.during)}</b>, SARSA가 <b class="num">{points(B.during)}</b>이었고, 탐험을 끈 뒤에는 <b class="num">{points(A.after)}</b>과 <b class="num">{points(B.after)}</b>입니다. {(A.during ?? 0) < (B.during ?? 0) && (A.after ?? 0) > (B.after ?? 0) ? '순위가 뒤집혔습니다.' : ''}</p>
			{#if !own && A.path.includes(pick) && !B.path.includes(pick)}<p>주황 칸에서 오른쪽으로 가는 점수는 Q-러닝이 {fmt(A.Q[pick * 4 + 1], 1)}, SARSA가 {fmt(B.Q[pick * 4 + 1], 1)}입니다. SARSA의 점수에는 탐험하다 떨어진 일이 섞여 있습니다.</p>{/if}
		{:else}
			<p>{n}판을 마쳤습니다. {learned}</p>
			<p>절벽에 떨어진 것은 Q-러닝이 <b class="num">{A.falls}</b>판, SARSA가 <b class="num">{B.falls}</b>판입니다. {n >= 100 ? `최근 100판에서는 한 판에 평균 ${points(A.during)}과 ${points(B.during)}입니다.` : ''}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>로봇은 칸마다 네 방향의 점수를 적은 표를 들고 다닙니다. 처음에는 모두 0점입니다. 대개는 점수가 가장 큰 쪽, 곧 칸 안의 작은 화살표가 가리키는 쪽으로 가고, 가끔은 아무 쪽으로나 갑니다. 한 걸음 걸을 때마다 방금 고른 방향의 점수를, 이번에 받은 점수와 다음 칸에 적힌 점수를 더한 값 쪽으로 조금 고칩니다. 절벽과 목표 옆에서 시작한 점수가 한 칸씩 옮겨 적히면서 길이 생깁니다.</p>
		<p>두 방법은 다음 칸의 어느 점수를 옮겨 적느냐만 다릅니다. <b>Q-러닝</b>은 가장 큰 점수를 적습니다. 다음 걸음부터는 실수가 없다고 치는 셈입니다. <b>SARSA</b>는 다음에 실제로 고른 방향의 점수를 적습니다. 탐험하다 절벽 쪽을 고른 걸음도 섞이므로 절벽에 붙은 칸의 점수가 낮아집니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
			<Formula html={tex`\begin{aligned}&Q(s,a)\leftarrow Q(s,a)+\alpha\,\bigl(\err{r}+\model{\max_b Q(s',b)}-Q(s,a)\bigr)\\&\live{v}{0.0}+0.1\times\bigl(\err{-1}+\model{\live{u}{0.0}}-\live{w}{0.0}\bigr)=\live{n}{-0.1}\end{aligned}`} live={live(fA)} say="큐 러닝. 칸 에스에서 에이 쪽으로 가는 점수를, 알파 곱하기, 받은 점수 알 더하기 다음 칸에서 가장 큰 점수에서 지금 점수를 뺀 만큼 고친다">
				<b>Q-러닝.</b> Q(s, a)는 칸 s에 적어 둔 a 방향의 점수, α는 한 번에 고치는 정도로 여기서는 0.1입니다. <span class="k-err">r</span>은 이번 걸음에 받은 점수, <span class="k-model">max</span>는 다음 칸 s′에 적힌 네 점수 가운데 가장 큰 것입니다.
			</Formula>
			<Formula html={tex`\begin{aligned}&Q(s,a)\leftarrow Q(s,a)+\alpha\,\bigl(\err{r}+\model{Q(s',a')}-Q(s,a)\bigr)\\&\live{v}{0.0}+0.1\times\bigl(\err{-1}+\model{\live{u}{0.0}}-\live{w}{0.0}\bigr)=\live{n}{-0.1}\end{aligned}`} live={live(fB)} say="살사. 칸 에스에서 에이 쪽으로 가는 점수를, 알파 곱하기, 받은 점수 알 더하기 다음 칸에서 실제로 고른 방향의 점수에서 지금 점수를 뺀 만큼 고친다">
				<b>SARSA.</b> <span class="k-model">a′</span>은 다음 칸에서 실제로 고른 방향입니다. {fB.seen < fB.top - 0.05 ? `다음 칸에서 가장 큰 점수는 ${fmt(fB.top, 1)}이지만, 실제로 고른 방향의 ${josa(fmt(fB.seen, 1), '을')} 썼습니다.` : '방금은 가장 큰 점수를 골랐으므로 Q-러닝과 계산이 같습니다.'}
			</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<Chart label="배우는 동안과 탐험을 끈 뒤 한 판에 받은 점수" height={240} x={[0, ALL]} y={[-130, 0]} ylabel="한 판의 점수 (50판씩 평균)" xlabel="걸은 판 수" vline={{ at: LAST, text: '탐험 끔' }} series={[{ name: 'Q-러닝', data: A.bins, tone: 'c2' }, { name: 'SARSA', data: B.bins, tone: 'c4' }]} empty="50판을 넘기면 여기에 그려집니다" />
		<div class="count">
			<p>탐험 {pct(eps)}로 로봇 {tally.robots}대를 {LAST}판씩 가르쳤을 때 배운 길</p>
			<table class="tbl">
				<thead><tr><th>절벽에서</th><th class="n">붙은 길</th><th class="n">한 칸</th><th class="n">두 칸</th><th class="n">못 찾음</th></tr></thead>
				<tbody>
					<tr><th>Q-러닝</th>{#each tally.q as v, i (i)}<td class="n">{v}대</td>{/each}</tr>
					<tr><th>SARSA</th>{#each tally.sarsa as v, i (i)}<td class="n">{v}대</td>{/each}</tr>
				</tbody>
			</table>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>떨어져 보아야 절벽을 압니다. 진짜 로봇이라면 그 한 번도 곤란합니다.</p>
		<p>칸마다 점수를 적는 표도 문제입니다. 화면에 나올 수 있는 장면이 셀 수 없이 많은 게임에서는 표가 너무 커집니다. 그때는 신경망이 점수표를 대신합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1989년 크리스 왓킨스가 케임브리지 대학교 박사 논문에서 Q-러닝을 내놓았습니다. 실제로 고른 방향의 점수를 쓰는 방법은 1994년 같은 대학교의 개빈 러머리와 마헤산 니란잔이 발표했습니다. 계산에 쓰는 칸 s, 방향 a, 점수 r, 다음 칸 s, 다음 방향 a를 늘어놓은 SARSA라는 이름은 리처드 서튼이 제안했습니다.</p>
		<p>이 절벽 길은 서튼과 앤드루 바토가 쓴 강화 학습 교과서의 예제를 조금 줄이고, 떨어지면 출발점으로 돌아가는 대신 판이 끝나게 바꾼 것입니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; gap: 16px 28px; }
	.both > div { min-width: 0; }
	h3 { font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.4; margin: 0 0 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 1px 7px; }
	.rooms h3:not(:first-child) { margin-top: 14px; }
	h3 i, .pair i { width: 14px; height: 4px; border-radius: 2px; flex: none; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); letter-spacing: 0; }
	.cliff { fill: var(--paper); font-weight: 600; }
	.cliff, .rim { pointer-events: none; }
	.rim { fill: none; stroke: var(--paper); stroke-width: 7; stroke-linecap: square; }
	.frame { fill: none; stroke: var(--hand); stroke-width: 3.5; outline: none; }
	.frame:focus-visible { stroke-width: 6; }
	.aim { fill: var(--ink); stroke: var(--paper); stroke-width: 1.5; paint-order: stroke; pointer-events: none; }
	.side > p { margin: 3px 0 7px; font-size: 14px; font-weight: 500; line-height: 1.4; }
	.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 112px)); gap: 16px; }
	.pair p { display: flex; align-items: center; gap: 6px; margin: 0 0 4px; font-size: 14px; font-weight: 600; line-height: 1.3; }
	.pair svg { width: 100%; height: auto; overflow: visible; }
	.pair text { font-size: 14px; font-variant-numeric: tabular-nums; fill: var(--ink); }
	.pair .best { font-weight: 700; font-size: 15px; }
	.pair .pale { fill: var(--paper); }
	.cross { stroke: var(--rule2); stroke-width: 1; fill: none; }
	.fixed { stroke: var(--model); stroke-width: 2.5; fill: none; stroke-linejoin: round; }
	.tbl { width: 100%; }
	.side .tbl { margin-top: 22px; }
	.tbl :is(th, td).n { white-space: nowrap; }
	.tbl small { display: block; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.count { margin-top: 22px; }
	.count p { margin: 0 0 4px; font-size: 14px; color: var(--ink2); }
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	@media (min-width: 680px) { .both { grid-template-columns: minmax(0, 560px) minmax(206px, 1fr); } }
</style>
