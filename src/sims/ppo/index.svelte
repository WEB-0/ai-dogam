<script lang="ts">
	import { untrack } from 'svelte';
	import { Sim, Player, Slider, Plot, Formula, M, Runner, tex, itex, fmt, rng, type Scale } from '#kit';
	import Chance from '../../worlds/cartpole/Chance.svelte';
	import Pole from '../../worlds/cartpole/Pole.svelte';
	import Rounds from '../../worlds/cartpole/Rounds.svelte';
	import { band, Crew, type Band } from '../../worlds/cartpole/crew';
	import { chance, lean } from '../../worlds/cartpole/curve';
	import { FORCE } from '../../worlds/cartpole/physics';
	import { Ride } from '../../worlds/cartpole/ride.svelte';
	import { Lesson, Tape } from '../../worlds/cartpole/tape.svelte';
	import { again, broke, CALM, nameOf, OFTEN, Ppo, RATES, SIZE, TIMES, TOTAL, trace, USUAL, WIDTHS, type Rule, type Shot } from './algo';
	import Ratio from './Ratio.svelte';
	import { CARTS, FAST, LOOSE, ONCE, TIED, WIDE, WILD } from './measured';
	import { RECORDS } from './records';

	/* 처음에 크게 보여 줄 수레(14번)는 정책 경사, 액터-크리틱 편과 같은 수레다. OPEN 은 ‘묶지 않음’ */
	const HOME = 13, OPEN = WIDTHS.length - 1;
	let wide = $state(USUAL), often = $state(OFTEN), rate = $state(CALM), who = $state(HOME);
	const free = $derived(wide === OPEN), eps = $derived(WIDTHS[wide]), K = $derived(TIMES[often]);

	/* 한 번 배운 것은 남겨 두고 다시 쓴다. 고른 폭으로 배우는 무리 옆에 묶지 않은 무리를 늘 함께 둔다. 묶지 않음을 고르면 폭 0.2 와 견준다 */
	const tapes = new Map<string, Tape<Shot>>(), teams = new Map<string, Band>();
	const rule = (w: number, k: number, a: number): Rule => ({ eps: WIDTHS[w], times: TIMES[k], alpha: RATES[a] });
	function tapeOf(i: number, w: number, k: number, a: number) { const key = `${i} ${w} ${k} ${a}`; let t = tapes.get(key); if (!t) tapes.set(key, (t = new Tape(new Ppo(i + 1, rule(w, k, a)), TOTAL))); return t; }
	/* 무리는 미리 구한 기록을 쓴다. 기록이 없는 설정(학습률을 키운 채 막대를 옮겼을 때)만 그 자리에서 계산한다 */
	function teamOf(w: number, k: number, a: number): Band {
		const r = rule(w, k, a), key = nameOf(r); let t = teams.get(key);
		if (!t) teams.set(key, (t = RECORDS[key] ? band(RECORDS[key], SIZE) : new Crew(SIZE, TOTAL, (i) => new Ppo(i + 1, r))));
		return t;
	}
	const tape = $derived(tapeOf(who, wide, often, rate)), tied = $derived(teamOf(free ? USUAL : wide, often, rate)), loose = $derived(teamOf(OPEN, often, rate));
	/* 기록은 150판까지 다 있으니, 큰 그림의 수레가 배운 판까지만 그린다 */
	const upto = (t: Band) => t.outs.map((o) => o.slice(0, tape.out.length));

	/* ‘한 판’은 그 판을 처음부터 보여 준 다음 되풀이해 배우는 모습을 보여 주고, ‘학습시키기’는 배운 곡선으로 계속 달리게 한다 */
	let single = false, held = false, fresh = true, due = false;
	const spread: Runner = new Runner({ step: () => spread.count < K - 1 });
	const lesson = new Lesson(() => [{
		get ready() { return Math.min(tape.ready, tied.ready, loose.ready); },
		/* 셋이 한 판씩 나란히 나아가게 한다 */
		work(ms: number, until = TOTAL) {
			const all = [tape, tied, loose], end = performance.now() + ms, left = () => Math.max(0, end - performance.now());
			for (let goal = Math.min(...all.map((t) => t.ready)) + 1; goal <= until; goal++) { for (const t of all) t.work(left(), goal); if (!left()) break; }
		}
	}], TOTAL, undefined, { one: (k) => { single = due = true; held = false; spread.reset(); ride.replay(tape.at[k].round!); }, pace: (k) => Math.min(20, 2.5 + 0.2 * k) });
	const run = lesson.run, n = $derived(lesson.n);

	const dice = rng(77), ride: Ride = new Ride((s) => (dice.next() < chance(h, lean(s)) ? FORCE : -FORCE));
	ride.mine = false;
	/* 판을 다시 달리는 동안에는 아무것도 배우지 않는다. 다 달린 뒤 되풀이(turn)를 하나씩 보여 준다 */
	const live = $derived(ride.replaying && n > 0), seen = $derived(live ? n - 1 : n), turn = $derived(live ? 0 : spread.playing ? Math.min(K, spread.count) : K);
	const shot = $derived(tape.at[n]), past = $derived(n ? tape.at[n - 1] : null), path = $derived(past && shot.round ? trace(past, shot.round, rule(wide, often, rate)) : null);
	const rival = $derived(path && past ? again(path.b, past.h, rule(free ? USUAL : OPEN, often, rate)) : null);
	const h = $derived(path ? path.h[turn] : shot.h), foil = $derived(free ? 'c4' : 'c3'), marks = $derived(live ? undefined : path?.b.d.subarray(0, path.b.n));
	const folds = (q: ArrayLike<number>) => Float64Array.from({ length: path?.b.n ?? 0 }, (_, k) => path!.b.ratio(q, k));
	const r = $derived(path ? folds(h) : undefined);
	$effect(() => {
		void [n, wide, often, rate, who];
		untrack(() => {
			if (fresh) fresh = false;
			else if (single) single = false;
			else { due = false; spread.reset(); if (ride.replaying || (!ride.run.playing && !held)) ride.auto(); else ride.forget(); }
		});
	});
	$effect(() => { if (!ride.replaying) untrack(() => { if (due && path && ride.shown >= path.b.n) { due = false; spread.reset(); spread.rate = Math.max(3, K / 1.8); spread.play(); } }); });

	function toggle() { held = ride.run.playing; if (held) ride.run.pause(); else ride.go(); }
	function other() { const i = (who + 1) % SIZE; tapeOf(i, wide, often, rate).work(Infinity, n); who = i; held = false; ride.auto(); }
	/* 앞쪽 몇 판만 볼 때는 거기까지 바로 계산해 그 자리에서 견주게 하고, 뒤쪽이면 처음부터 끝까지 다시 배운다 */
	function redo() { const first = run.count === 0; held = false; if (n > 12) lesson.rush(); else { lesson.jump(n); if (first) run.count = 0; } }
	function show(goal: number, w = USUAL, k = OFTEN, a = CALM, i = HOME) { wide = w; often = k; rate = a; who = i; held = false; lesson.rush(goal); }
	/* 빈 그림으로 시작하지 않게 첫 판을 배운 때부터 보여 준다 */
	lesson.jump(1); run.count = 0;

	/* 글과 식에 쓰는 숫자 */
	const sec = (t: number) => (t > 9.99 ? '10' : fmt(t, 1)), fold = (q: number) => `${fmt(q, q < 10 ? 2 : 0)}배`, G = $derived(n ? tape.out[n - 1] : 0), steps = $derived(path?.b.n ?? 0);
	const cart = $derived(`${who + 1}번 수레`), thick = $derived(` (굵은 선이 ${who + 1}번)`), name = $derived(`${free ? WIDTHS[USUAL] : eps}로 묶음`);
	const span = (q: ArrayLike<number>) => { let low = Infinity, high = 0; for (let k = 0; k < q.length; k++) { low = Math.min(low, q[k]); high = Math.max(high, q[k]); } return { low, high }; };
	const ours = $derived(r ? span(r) : null), theirs = $derived(rival ? span(folds(rival[K])) : null);
	const near = (a: { low: number; high: number }, b: { low: number; high: number }) => Math.abs(a.low - b.low) < 0.005 && Math.abs(a.high - b.high) < 0.005;
	const caught = $derived.by(() => { let m = 0; if (r && path) for (let k = 0; k < r.length; k++) if (path.b.d[k] > 0 ? r[k] > 1 + eps : r[k] < 1 - eps) m++; return m; });
	const fell = $derived({ tied: tied.outs.filter((o) => broke(o, seen)).length, loose: loose.outs.filter((o) => broke(o, seen)).length });
	/* 방금 판의 칭찬받은 걸음 가운데 확률이 가장 많이 오른 것. 식에 보이는 숫자로 다시 계산해도 맞도록 보이는 자리까지 반올림한 값으로 계산한다 */
	const best = $derived.by(() => {
		if (!path || !r || live) return null;
		const { b, u } = path, cut = (q: number, m: number) => Math.round(q * m) / m; let k = -1;
		for (let i = 0; i < b.n; i++) if (b.d[i] > 0 && b.p[i] > 0.02 && (k < 0 || r[i] > r[k])) k = i;
		if (k < 0) return null;
		const old = cut(b.p[k], 1000), now = cut(b.p[k] * r[k], 1000), q = cut(now / old, 100), A = cut(b.d[k], 100), top = 1 + eps;
		return { old, now, q, A, top, L: cut(Math.min(q, top) * A, 100), u: u[k], right: !!b.a[k] };
	});
	const deg = (q: number) => (Math.abs(q) < 0.5 ? '거의 0도' : `${q < 0 ? '왼쪽' : '오른쪽'}으로 ${fmt(Math.abs(q), 0)}도`);
	const RATIO = tex`r=\frac{\model{p_{\mathrm{new}}}}{p_{\mathrm{old}}}`;
	const RATIO_NOW = tex`r=\frac{\model{p_{\mathrm{new}}}}{p_{\mathrm{old}}}=\frac{\model{\live{x}{0.000}}}{\live{y}{0.000}}=\live{r}{0.00}`;
	const CLIP = tex`L=\min\bigl(r\,\err{A},\ \operatorname{clip}(r,\,1-\hand{\varepsilon},\,1+\hand{\varepsilon})\,\err{A}\bigr)`;
	const CLIP_NOW = tex`\begin{aligned}L&=\min\bigl(r\,\err{A},\ \operatorname{clip}(r,\,1-\hand{\varepsilon},\,1+\hand{\varepsilon})\,\err{A}\bigr)\\&=\min(\live{r}{0.00}\times\err{\live{a}{0.00}},\ \live{c}{0.00}\times\err{\live{a}{0.00}})=\live{l}{0.00}\end{aligned}`;
	const PLAIN = tex`L=r\,\err{A}`;

	/* 확률이 바뀐 배수에 따른 목적함수. 폭 밖에서는 평평하다 */
	const X = 2.2;
	const bend = $derived((g: CanvasRenderingContext2D, s: Scale) => {
		const c = s.c, hi = Math.min(X, 1 + eps), lo = Math.max(0, 1 - eps), line = (tone: string, w: number, ...p: [number, number][]) => { g.strokeStyle = tone; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(s.x(a), s.y(b)) : g.moveTo(s.x(a), s.y(b)))); g.stroke(); };
		g.fillStyle = c.paper2; g.fillRect(s.x(hi), s.t, s.r - s.x(hi), s.b - s.t); g.fillRect(s.l, s.t, s.x(lo) - s.l, s.b - s.t);
		line(c.ink3, 1, [0, 0], [X, 0]);
		if (hi < X) line(c.hand, 1.6, [hi, s.yd[0]], [hi, s.yd[1]]);
		if (lo > 0) line(c.hand, 1.6, [lo, s.yd[0]], [lo, s.yd[1]]);
		line(c.good, 2.4, [0, 0], [hi, hi], [X, hi]); line(c.ink, 2.4, [0, -lo], [lo, -lo], [X, -X]);
	});
	const plain = $derived(rate === CALM), MOST = 80;
	const widths = $derived(WIDE.map((m, k) => ({ name: k === OPEN ? '묶지 않음' : `ε ${m.eps}`, on: plain && often === OFTEN && wide === k, m, pick: () => { wide = k; often = OFTEN; rate = CALM; held = false; lesson.rush(); } })));
	const repeats = $derived(TIMES.map((t, k) => ({ name: `${t}번`, on: plain && often === k, tied: TIED[k], loose: LOOSE[k], pick: () => { often = k; rate = CALM; held = false; lesson.rush(); } })));
	const half = (m: { when: readonly number[]; learned: number }) => (m.when[1] ? `절반이 ${m.when[1]}판에 배움` : `${m.learned}대만 배움`);
	const best0 = WIDE[USUAL], worst = WIDE[OPEN];
</script>

<Sim
	legend={n === 0 ? [
		{ tone: 'model', text: '왼쪽으로 밀 확률', mark: 'area' }, { tone: 'err', text: '오른쪽으로 밀 확률', mark: 'area' }, { tone: 'ink', text: '지금 막대' }
	] : [
		{ tone: 'good', text: '칭찬받은 걸음' }, { tone: 'ink', text: '꾸중 들은 걸음', mark: 'ring' }, { tone: 'good', text: '곡선이 움직인 만큼', mark: 'line' }, { tone: 'ink2', text: '이 판을 배우기 전', mark: 'dash' },
		free ? { tone: 'c4', text: `${WIDTHS[USUAL]}로 묶고 배웠다면`, mark: 'line' } : { tone: 'c3', text: '묶지 않고 배웠다면', mark: 'line' }, { tone: 'ink', text: '지금 막대' }
	]}
	predict={{
		ask: `한 판을 ${TIMES[OFTEN]}번씩 되풀이해 배우면 곡선이 한 판 만에 크게 바뀝니다. 그래서 잘하던 수레가 갑자기 무너지기도 합니다. 한 판에 바뀔 수 있는 폭을 묶으면 어떻게 될까요?`,
		options: ['배우는 데 훨씬 오래 걸린다', '무너지는 일이 크게 준다', '다시는 무너지지 않는다'],
		answer: 1,
		because: `묶지 않으면 한 판에서 우연히 잘된 걸음도 끝까지 밀어붙여 곡선이 뒤집히기도 합니다. 수레 ${CARTS}대씩으로 견주니, 묶지 않았을 때는 배운 ${worst.learned}대 가운데 ${worst.broke}대가 나중에 무너졌고 ${WIDTHS[USUAL]}로 묶었을 때는 배운 ${best0.learned}대 가운데 ${best0.broke}대만 무너졌습니다. 절반이 배우기까지 묶으면 ${best0.when[1]}판, 묶지 않으면 ${worst.when[1]}판이 걸려 더 느려지지도 않았습니다.`,
		check: '‘학습시키기’를 누르고, ‘스무 대씩의 기록’에서 두 무리의 선이 올라간 뒤 다시 떨어지는지 견주어 보세요.'
	}}
	change={{ from: 'a2c', text: '걸음마다 한 번 배우고 버리는 대신 한 판을 여러 번 되풀이해 배우고, 그 한 판에 확률이 바뀔 수 있는 폭을 묶습니다.' }}
	tries={[
		{ title: '묶지 않고 배우기', look: '14번 수레는 44판째에 막대 세우는 법을 배웠지만, 56판째부터 102판째까지는 2초도 버티지 못합니다. 스무 대 가운데 열여섯 대가 배웠고, 그중 열한 대가 이렇게 무너졌습니다. 0.2로 묶은 스무 대는 모두 배웠고 한 대도 무너지지 않았습니다.', run: () => show(TOTAL, OPEN) },
		{ title: '무너지는 판 보기', look: '55판째입니다. 이 판도 10초를 버텼습니다. 그런데 이 한 판을 서른 번 되풀이해 배우자, 막대가 왼쪽으로 8도 기울 때 오른쪽으로 밀 확률이 5%에서 100% 가까이로 뒤집혔습니다. 0.2로 묶고 배우면 가는 선처럼 6%에 머뭅니다. ‘한 판’을 누르면 0.2초 만에 넘어집니다.', run: () => show(55, OPEN) },
		{ title: '되풀이하지 않고 배우기', look: '한 판을 한 번만 배우면 두 무리의 선이 똑같이 겹칩니다. 첫 번째로 훑을 때는 모든 점이 1배라 폭에 걸릴 것이 없습니다. 스무 대가 모두 배우고 무너지지도 않지만, 배우는 데 100판에서 141판이 걸립니다. 서른 번 되풀이하면서 0.2로 묶으면 13판에서 74판입니다.', run: () => show(TOTAL, USUAL, 0) },
		{ title: '묶어도 못 배울 때', look: '폭은 0.2 그대로 두고 학습률만 0.03에서 30으로 키운 1번 수레의 첫 판입니다. 첫 번째로 훑을 때는 폭에 걸리는 점이 없어서, 그 한 번에 2배 가까이로도 0배 가까이로도 튀었습니다. 이제 왼쪽으로 기울어도 오른쪽으로만 밀어, 150판 내내 0.4초를 버티지 못합니다. 스무 대 가운데 여섯 대가 이 학습률로는 끝내 배우지 못했습니다.', run: () => show(1, USUAL, OFTEN, RATES.length - 1, 0) }
	]}
	pre="‘스무 대씩의 기록’의 가는 선과 무너진 수레의 수, ‘무너진 수레’ 막대그래프, ‘{CARTS}대’로 센 숫자(같은 계산으로 수레를 미리 가르쳐 잰 값)"
>
	{#snippet intro()}
		<p>막대를 세우는 수레가 한 판을 여러 번 되풀이해 배우면 빨리 늘지만, 그 판의 운까지 배워 잘 세우던 막대를 갑자기 놓치기도 합니다. PPO는 한 판에 확률이 바뀔 수 있는 폭을 묶어 이런 일을 줄입니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="desk">
			<div class="cart">
				<h3>{cart} <span class="end"><button type="button" class="text" onclick={other}>다른 수레</button><button type="button" class="text" onclick={toggle}>{ride.run.playing ? '멈추기' : '움직이기'}</button></span></h3>
				<Pole {ride} label="수레 위에 막대가 서 있는 그림" who={cart} height={268} small={200} />
			</div>
			<div class="policy">
				<h3>수레의 곡선(정책) <small>{n === 0 ? '어느 쪽으로 밀까' : live ? `${n}판째를 달리는 중` : `${n}판째: ${steps}걸음, ${sec(G)}초`}</small></h3>
				<Chance {h} was={live ? undefined : past?.h} rival={rival && !live ? { h: rival[turn], tone: foil } : undefined} u={path?.u} push={shot.round?.push} praise={marks} shown={live ? 0 : undefined} {ride} label="가로는 막대가 0.1초 뒤에 기울어 있을 각도, 세로는 오른쪽으로 밀 확률인 곡선" height={268} small={240} />
			</div>
			<div class="ratio">
				<h3>확률이 바뀐 배수 {#if n && run.count === 0 && wide === USUAL}<small class="hand">주황 점을 위아래로 끌어 보세요</small>{:else}<small>{n === 0 ? '한 판을 배우면 점이 찍힙니다' : live ? '배우기 전에는 모두 1배' : turn < K ? `되풀이 ${turn}번째` : ours ? `${fold(ours.low)}에서 ${fold(ours.high)}까지` : ''}</small>{/if}</h3>
				<Ratio u={path?.u} {r} d={marks} rival={rival && !live ? { r: folds(rival[turn]), tone: foil } : undefined} shown={live ? ride.shown : undefined} {wide} onpick={(k) => { wide = k; redo(); }} {ride} label="방금 판의 걸음마다, 민 쪽의 확률이 그 판을 달릴 때의 몇 배가 되었는지 나타낸 점" height={262} small={250} />
			</div>
			<div class="log">
				<h3>스무 대씩의 기록 {#if run.count}<small>무너진 수레: 묶음 {fell.tied}대, 묶지 않음 {fell.loose}대</small>{/if}</h3>
				<Rounds {lesson} at={seen} aspect={1.2} height={240} label="배운 판이 늘 때 수레 스무 대씩이 막대를 버틴 시간" lead={free ? 1 : 0} lines={[
					{ name: `${name}${free ? '' : thick}`, tone: 'c4', out: free || run.count === 0 ? [] : tape.out, crowd: upto(tied) },
					{ name: `묶지 않음${free ? thick : ''}`, tone: 'c3', out: free && run.count ? tape.out : [], crowd: upto(loose) }
				]} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 판" />
		<div class="knobs">
			<Slider label="묶는 폭 ε" bind:value={wide} min={0} max={OPEN} f={(k) => (k === OPEN ? '묶지 않음' : String(WIDTHS[k]))} ends={['좁게', '묶지 않음']} onchange={redo} />
			<Slider label="되풀이 횟수" bind:value={often} min={0} max={TIMES.length - 1} f={(k) => `${TIMES[k]}번`} ends={['1번', `${TIMES[TIMES.length - 1]}번`]} onchange={redo} />
		</div>
		{#if rate !== CALM}<p class="note">학습률 α를 {RATES[rate]}으로 바꾼 채입니다. <button type="button" class="text" onclick={() => { rate = CALM; redo(); }}>{RATES[CALM]}으로 되돌리기</button></p>{/if}
	{/snippet}

	{#snippet now()}
		{#if n === 0}
			<p>수레는 아직 아무것도 모릅니다. 막대가 어떻게 기울든 반반으로 밉니다.</p>
			<p>‘한 판’을 누르면 한 판을 달린 다음, 그 판을 {K}번 되풀이해 배우는 모습을 천천히 보여 줍니다.</p>
		{:else if live}
			<p><b>{n}판째를 달리는 중입니다.</b> 지금까지 <b class="num">{ride.shown}</b>걸음을 밀었습니다.</p>
			<p>배우는 것은 판이 끝난 다음입니다. 그때까지 곡선은 그대로이고 점은 모두 1배에 있습니다.</p>
		{:else if turn < K}
			<p><b>{n}판째를 되풀이해 배우는 중입니다.</b> {K}번 가운데 <b class="num">{turn}</b>번째입니다.</p>
			<p>칭찬받은 걸음은 위로, 꾸중 들은 걸음은 아래로 밉니다. 가까이 섞여 있으면 더 세게 미는 쪽으로 함께 갑니다.</p>
		{:else if ours && theirs}
			<p><b>{n}판을 배웠습니다.</b> 방금 판은 {steps}걸음, {sec(G)}초입니다. {#if near(ours, { low: 1, high: 1 })}그 판을 {K === 1 ? '한 번' : `${K}번 되풀이해`} 배웠지만 민 쪽의 확률은 거의 그대로입니다.{:else}그 판을 {K === 1 ? '한 번' : `${K}번 되풀이해`} 배우는 동안 민 쪽의 확률은 걸음에 따라 <b class="num">{fold(ours.low)}</b>에서 <b class="num">{fold(ours.high)}</b>까지 바뀌었습니다.{/if}</p>
			{#if K === 1}<p>한 번만 배우면 폭에 걸릴 것이 없어, {free ? '묶고 배운 것과' : '묶지 않고 배운 것과'} 똑같습니다.</p>
			{:else if free}<p>{#if near(ours, theirs)}같은 판을 {WIDTHS[USUAL]}로 묶고 배워도 똑같습니다.{:else}같은 판을 {WIDTHS[USUAL]}로 묶고 배우면 {fold(theirs.low)}에서 {fold(theirs.high)}까지 바뀝니다.{/if}</p>
			{:else}<p>폭 {eps}에 걸려 더 밀지 않은 걸음은 <b class="num">{caught}</b>걸음입니다. {#if near(ours, theirs)}같은 판을 묶지 않고 배워도 똑같습니다.{:else}같은 판을 묶지 않고 배우면 {fold(theirs.low)}에서 {fold(theirs.high)}까지 바뀝니다.{/if}</p>{/if}
			{#if n > 12}<p>스무 대 가운데 잘하다가 무너진 수레는 {free ? WIDTHS[USUAL] : eps}로 묶은 쪽이 <b class="num">{fell.tied}</b>대, 묶지 않은 쪽이 <b class="num">{fell.loose}</b>대입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한 판이 끝나면 걸음마다 칭찬이나 꾸중을 정합니다. 그 걸음 뒤로 실제로 더 버틴 시간에서 짝(크리틱)의 예상을 빼고, 그 값이 이 판의 평균보다 크면 칭찬, 작으면 꾸중입니다. 예상보다 오래 버틴 걸음도 같은 판의 다른 걸음보다 못하면 꾸중을 듣습니다.</p>
		<p>그다음 같은 판을 {K === 1 ? '한 번' : `${K}번`} 훑으며, 칭찬받은 걸음은 민 쪽의 확률을 올리고 꾸중 들은 걸음은 내립니다. ‘확률이 바뀐 배수’의 점은 1배에서 시작해 훑을 때마다 벌어지고, 묶는 폭을 벗어나면 바깥으로 더 밀지 않습니다. 가까운 걸음끼리는 곡선의 같은 자리를 함께 움직여서, 꾸중 들은 점이 위로 끌려가기도 합니다.</p>
		<p>폭을 묶는 까닭은 그 판이 옛 곡선으로 달린 것이기 때문입니다. 곡선이 많이 바뀌면 그 판은 지금 곡선에 맞는 경험이 아닌데, 묶지 않으면 거기서 계속 배웁니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
			<Formula html={best ? RATIO_NOW : RATIO} live={{ x: fmt(best?.now ?? 0, 3), y: fmt(best?.old ?? 0, 3), r: fmt(best?.q ?? 0, 2) }} say="아르는, 지금 곡선이 그 행동을 고를 확률을, 그 판을 달릴 때의 확률로 나눈 값">
				민 쪽의 확률이 몇 배가 되었는지입니다. {best ? `방금 판에서 칭찬받은 걸음 가운데 가장 많이 오른 것을 넣었습니다. 0.1초 뒤의 기울기가 ${deg(best.u)}일 때 ${best.right ? '오른쪽' : '왼쪽'}으로 민 걸음입니다. ` : ''}<M t={itex`p_{\mathrm{old}}`} />는 그 판을 달릴 때 그쪽을 고를 확률, <M t={itex`\model{p_{\mathrm{new}}}`} />는 지금의 확률입니다. 되풀이를 시작할 때는 둘이 같아 <M t={itex`r`} />이 1입니다.
			</Formula>
			<Formula html={free ? PLAIN : best ? CLIP_NOW : CLIP} live={{ r: fmt(best?.q ?? 0, 2), a: fmt(best?.A ?? 0, 2), c: fmt(Math.min(best?.q ?? 0, best?.top ?? 0), 2), l: fmt(best?.L ?? 0, 2) }} say={free ? '엘은, 아르 곱하기 에이' : '엘은, 아르 곱하기 에이와, 아르를 1 빼기 엡실론과 1 더하기 엡실론 사이로 자른 값 곱하기 에이 가운데 작은 것'}>
				걸음마다 키우려는 값(목적함수)입니다. <M t={itex`\err{A}`} />는 칭찬이면 양수, 꾸중이면 음수입니다. {#if free}묶지 않으면 <M t={itex`r`} />이 아무리 커져도 <M t={itex`L`} />이 계속 커지므로 끝없이 밉니다.{:else}clip은 <M t={itex`r`} />을 <M t={itex`1-\hand{\varepsilon}`} />과 <M t={itex`1+\hand{\varepsilon}`} /> 사이로 자릅니다. {#if best && best.q > best.top}이 걸음은 <M t={itex`r`} />이 <M t={itex`1+\hand{\varepsilon}`} />보다 커서 뒤의 값이 더 작습니다. 확률을 더 올려도 <M t={itex`L`} />이 커지지 않으니 더 밀지 않습니다.{:else}칭찬받은 걸음의 <M t={itex`r`} />이 <M t={itex`1+\hand{\varepsilon}`} />을 넘으면 확률을 더 올려도 <M t={itex`L`} />이 커지지 않으니 더 밀지 않습니다.{/if}{/if}
			</Formula>
			<Formula html={tex`\err{A}=\good{G}-\model{V(s)}`} say="에이는, 실제로 더 버틴 시간 빼기 짝의 예상">
				그 걸음이 예상보다 얼마나 나았는지입니다. <M t={itex`\good{G}`} />는 그 걸음 뒤로 실제로 더 버틴 시간, <M t={itex`\model{V(s)}`} />는 그때 짝의 예상입니다. 먼 앞날을 덜 치는 것도, 짝이 걸음마다 예상을 고치는 것도 액터-크리틱과 같습니다. 한 판 안에서 평균이 0, 표준편차가 1이 되게 맞춘 다음 쓰므로, 양수는 그 판의 평균보다 나았다는 뜻입니다.
			</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<div class="more">
			<h3>확률이 바뀐 배수와 목적함수</h3>
			<ul class="key" aria-hidden="true"><li><i style:background="var(--good)"></i>칭찬받은 걸음(A = 1)</li><li><i style:background="var(--ink)"></i>꾸중 들은 걸음(A = −1)</li></ul>
			<Plot x={[0, X]} y={[-2.4, 2.4]} xticks={[0, 1, 2]} yticks={[-2, 0, 2]} fx={(q) => `${q}배`} aspect={1.9} maxHeight={200} xlabel="확률이 바뀐 배수 r" ylabel="목적함수 L" label="확률이 바뀐 배수에 따른 목적함수의 값. 묶는 폭을 벗어나면 평평해진다" draw={bend} />
			<p>{free ? '묶지 않으면 두 선이 끝까지 기울어 있어, 되풀이할 때마다 같은 쪽으로 계속 밉니다.' : `칭찬받은 걸음은 오른쪽 회색 자리에서${eps < 1 ? ', 꾸중 들은 걸음은 왼쪽 회색 자리에서' : ''} 선이 평평해집니다. 평평하면 기울기가 0이라 그 걸음은 더 밀지 않습니다. 폭을 바꾸면 꺾이는 자리가 함께 움직입니다.`}</p>
			<h3>묶는 폭마다 무너진 수레 <small>{CARTS}대 가운데</small></h3>
			{#each widths as q (q.name)}
				<button type="button" class={{ on: q.on }} aria-pressed={q.on} onclick={q.pick}>
					<b>{q.name}</b><span class="row"><i style:width="{(q.m.broke / MOST) * 100}%" style:background="var(--{q.m.eps === Infinity ? 'c3' : 'c4'})"></i><u style:left="{(q.m.broke / MOST) * 100}%">{q.m.broke}대</u></span><small>{half(q.m)}</small>
				</button>
			{/each}
			<p>‘무너짐’은 다섯 판을 내리 10초 버틴 적이 있는 수레가 그 뒤에 최근 열 판의 평균이 5초 밑으로 떨어진 것입니다. {TOTAL}판 동안 세었습니다. 좁게 묶을수록 더디게 배웁니다. 누르면 그 폭으로 다시 배웁니다.</p>
			<h3>되풀이 횟수마다 무너진 수레 <small>{CARTS}대 가운데</small></h3>
			<ul class="key" aria-hidden="true"><li><i class="box" style:background="var(--c4)"></i>{WIDTHS[USUAL]}로 묶음</li><li><i class="box" style:background="var(--c3)"></i>묶지 않음</li></ul>
			{#each repeats as q (q.name)}
				<button type="button" class={{ on: q.on, two: true }} aria-pressed={q.on} onclick={q.pick}>
					<b>{q.name}</b><span class="pair">{#each [[q.tied, 'c4'], [q.loose, 'c3']] as const as [m, tone] (tone)}<span class="row"><i style:width="{(m.broke / MOST) * 100}%" style:background="var(--{tone})"></i><u style:left="{(m.broke / MOST) * 100}%">{m.broke}대</u></span>{/each}</span><small>절반이 {q.tied.when[1]}판, {q.loose.when[1] || '–'}판</small>
				</button>
			{/each}
			<p>오른쪽 숫자는 절반이 막대 세우는 법을 배우기까지 걸린 판입니다. 앞이 묶은 쪽, 뒤가 묶지 않은 쪽입니다. 많이 되풀이할수록 빨리 배우지만, 묶지 않으면 무너지는 수레도 함께 늘어납니다. 걸음마다 한 번 배우는 액터-크리틱은 {ONCE.when[1]}판이 걸렸습니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>폭은 더 밀지 않게 할 뿐, 이미 벗어난 걸음을 되돌리지는 않습니다. {WIDTHS[USUAL]}로 묶어도 {CARTS}대 가운데 {best0.broke}대는 무너졌고, 학습률을 {RATES[CALM]}에서 {RATES[RATES.length - 1]}으로 키우면 {FAST[RATES.length - 1].learned}대만 배우고 그 가운데 {FAST[RATES.length - 1].broke}대가 무너졌습니다. 거꾸로 묶지 않아도 학습률을 {RATES[0]}으로 줄이면 무너지는 수레가 {worst.broke}대에서 {WILD[0].broke}대로 줄지만, 절반이 배우기까지 걸리는 판이 {WIDTHS[USUAL]}로 묶었을 때의 {best0.when[1]}판에서 {WILD[0].when[1]}판으로 늘어납니다.</p>
		<p>널리 쓰는 PPO는 정책과 짝을 신경망으로 나타내고, 여러 판에서 모은 걸음을 작은 묶음으로 나누어 배웁니다. 여기서는 매듭 일곱 개를 이은 곡선을 한 판씩 배웁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 7월 오픈AI의 슐먼과 동료들이 발표했습니다. 앞서 나온 TRPO도 한 번에 바뀌는 크기를 묶었지만 계산이 복잡했습니다. PPO는 그 안정된 성능을 지키면서, 더 간단한 1차 기울기 계산만으로 학습하려고 만들었습니다. 논문에서 시뮬레이션 속 로봇을 움직이는 과제 일곱 개로 견주었을 때도 묶지 않은 쪽이 가장 나빴고, 폭은 0.2가 가장 좋았습니다.</p>
	{/snippet}
</Sim>

<style>
	.desk { display: grid; gap: 12px 24px; }
	.desk > div { min-width: 0; }
	h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.5; margin: 0 0 4px; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); letter-spacing: 0; font-variant-numeric: tabular-nums; }
	h3 small.hand { color: var(--hand-ink); }
	.text { min-height: 34px; margin-block: -5px; padding: 0 4px; border: 0; background: none; font-size: 14px; font-weight: 500; color: var(--ink2); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.end { margin-left: auto; }
	.note { margin: 0; font-size: 14px; color: var(--ink2); }
	.knobs { display: contents; }
	.more h3 { font-size: 15px; font-weight: 600; }
	.more p { margin: 6px 0 22px; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.more button { display: grid; grid-template-columns: 4.6em minmax(0, 1fr) 8.6em; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 0 4px; border: 0; background: none; text-align: left; cursor: pointer; font-size: 15px; font-variant-numeric: tabular-nums; }
	.more button.two { min-height: 46px; }
	.more button:hover { background: var(--paper2); }
	.more button b { font-weight: 500; white-space: nowrap; }
	.more button.on b { font-weight: 700; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 4px; }
	.more button small { font-size: 13px; color: var(--ink2); }
	.row { position: relative; display: block; height: 16px; }
	.row i { position: absolute; left: 0; top: 1px; bottom: 1px; min-width: 2px; }
	.row u { position: absolute; top: 0; margin-left: 6px; font-size: 13px; line-height: 16px; text-decoration: none; white-space: nowrap; }
	.pair { display: grid; gap: 1px; }
	.key { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0 0 4px; padding: 0; list-style: none; font-size: 14px; }
	.key li { display: flex; align-items: center; gap: 6px; }
	.key i { width: 16px; height: 3px; }
	.key .box { height: 12px; }
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	@media (min-width: 680px) {
		.desk { grid-template: 'cart policy' 'log ratio' / minmax(0, 1fr) minmax(0, 1fr); }
		.cart { grid-area: cart; } .policy { grid-area: policy; } .ratio { grid-area: ratio; } .log { grid-area: log; }
	}
	/* 휴대전화에서는 막대 둘을 한 줄에 놓아, 첫 화면에서 조작부가 그림을 덜 가리게 한다 */
	@media (max-width: 559px) {
		.knobs { display: grid; flex: 1 1 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 18px; }
	}
</style>
