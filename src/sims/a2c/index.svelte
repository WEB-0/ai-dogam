<script lang="ts">
	import { untrack } from 'svelte';
	import { Sim, Player, Choice, Slider, Plot, Formula, M, tex, itex, alpha, fmt, rng, type Scale } from '#kit';
	import Chance from '../../worlds/cartpole/Chance.svelte';
	import Critic from '../../worlds/cartpole/Critic.svelte';
	import Pole from '../../worlds/cartpole/Pole.svelte';
	import Rounds from '../../worlds/cartpole/Rounds.svelte';
	import { band, Crew, type Band } from '../../worlds/cartpole/crew';
	import { FAR, foresee, FULL } from '../../worlds/cartpole/critic';
	import { chance, KNOTS, lean, walk } from '../../worlds/cartpole/curve';
	import { DT, FORCE } from '../../worlds/cartpole/physics';
	import { Ride } from '../../worlds/cartpole/ride.svelte';
	import { Lesson, recent, Tape } from '../../worlds/cartpole/tape.svelte';
	import { Reinforce, type Shot as Alone } from '../reinforce/algo';
	import { ActorCritic, BETAS, LONE, SIZE, TOTAL, trace, USUAL, type Shot } from './algo';
	import { ALONE, CARTS, EARLY, PAIRS } from './measured';
	import { PAIRED, SINGLE } from './records';
	import { SIZES } from '../reinforce/measured';

	/* 처음에 크게 보여 줄 수레(14번). 앞 편과 같은 수레라, 짝 없이 배우는 모습은 앞 편과 똑같다 */
	const HOME = 13, ZERO: readonly number[] = KNOTS.map(() => 0), VALLEY: readonly number[] = KNOTS.map((k) => Math.abs(k) / 12);
	let pair = $state(true), level = $state(USUAL), who = $state(HOME), from = $state.raw(ZERO);

	/* 한 번 배운 것은 남겨 두고 다시 쓴다. 짝의 첫 예상이 바뀌면 짝과 배운 것만 버린다 */
	const solos = new Map<number, Tape<Alone>>(), duos = new Map<string, Tape<Shot>>(), crews = new Map<number, Band>();
	let kept = ZERO;
	function keep(f: readonly number[]) { if (f !== kept) { duos.clear(); crews.clear(); kept = f; } }
	function soloOf(i: number) { let t = solos.get(i); if (!t) solos.set(i, (t = new Tape(new Reinforce(i + 1, LONE), TOTAL))); return t; }
	function duoOf(k: number, i: number, f: readonly number[]) { keep(f); const key = `${k} ${i}`; let t = duos.get(key); if (!t) duos.set(key, (t = new Tape(new ActorCritic(i + 1, BETAS[k], f), TOTAL))); return t; }
	/* 스무 대씩은 미리 구한 기록을 쓴다. 짝의 첫 예상을 바꾸었을 때만 그 자리에서 가르친다 */
	function crewOf(k: number, f: readonly number[]) { keep(f); let c = crews.get(k); if (!c) crews.set(k, (c = f === ZERO ? band(PAIRED[k], SIZE) : new Crew(SIZE, TOTAL, (i) => new ActorCritic(i + 1, BETAS[k], f)))); return c; }
	const lone = band(SINGLE, SIZE);
	const solo = $derived(soloOf(who)), duo = $derived(duoOf(level, who, from)), crew = $derived(crewOf(level, from));

	/* ‘한 판’은 그 판을 처음부터 보여 주고, ‘학습시키기’는 배운 곡선으로 계속 달리게 한다 */
	let single = false, held = false, fresh = true;
	const lesson = new Lesson(() => [{
		get ready() { return Math.min(solo.ready, duo.ready, crew.ready, lone.ready); },
		work(ms: number, until?: number) { const end = performance.now() + ms; for (const t of [duo, solo, crew, lone]) t.work(Math.max(0, end - performance.now()), until); }
	}], TOTAL, undefined, { one: (k) => { single = true; held = false; ride.replay((pair ? duo : solo).at[k].round!); }, pace: (k) => Math.min(40, 2.5 + 0.3 * k) });
	const run = lesson.run, n = $derived(lesson.n);

	const dice = rng(77), ride: Ride = new Ride((s) => (dice.next() < chance(h, lean(s)) ? FORCE : -FORCE));
	ride.mine = false;
	/* 판을 다시 보여 주는 동안. 짝과 배울 때는 두 그림이 걸음마다 움직이고, 짝이 없으면 판이 끝나야 움직인다 */
	const live = $derived(ride.replaying && n > 0), seen = $derived(live ? n - 1 : n);
	const mate = $derived(duo.at[n]), past = $derived(n ? duo.at[n - 1] : null), path = $derived(past && mate.round ? trace(past, mate.round, BETAS[level]) : null);
	const shot = $derived(solo.at[n]), back = $derived(n ? solo.at[n - 1] : null), round = $derived((pair ? mate : shot).round), G = $derived(n ? solo.out[n - 1] : 0);
	const h = $derived(pair ? (live && path ? path.h(ride.shown) : mate.h) : live && back ? back.h : shot.h), v = $derived(live && path ? path.v(ride.shown) : mate.v);
	const u = $derived(pair ? path?.u : shot.round ? walk(shot.round).u : undefined), marks = $derived(pair ? path?.d : u && new Float64Array(u.length).fill(G));
	$effect(() => {
		void [n, level, who, from, pair];
		untrack(() => {
			if (fresh) fresh = false;
			else if (single) single = false;
			else if (ride.replaying || (!ride.run.playing && !held)) ride.auto();
			else ride.forget();
		});
	});
	function toggle() { held = ride.run.playing; if (held) ride.run.pause(); else ride.go(); }
	function bend(k: number, sec: number) { from = from.map((q, i) => (i === k ? sec : q)); held = false; }
	function other() { const i = (who + 1) % SIZE; soloOf(i).work(Infinity, n); duoOf(level, i, from).work(Infinity, n); who = i; held = false; ride.auto(); }
	/* 앞쪽 몇 판만 볼 때는 거기까지만 계산해 바로 보여 준다. ‘이어서’를 누르면 거기서부터 이어진다 */
	function show(goal: number, k = USUAL, together = true, start = ZERO) { from = start; who = HOME; level = k; pair = together; held = false; if (goal < 50) lesson.jump(goal); else lesson.rush(goal); }

	/* 글과 식에 쓰는 숫자 */
	const beta = $derived(String(BETAS[level])), bent = $derived(from !== ZERO), steps = $derived(round?.push.length ?? 0), cart = $derived(`${who + 1}번 수레`), thick = $derived(` (굵은 선이 ${who + 1}번)`);
	const near = $derived(lean(ride.calm)), sec = (t: number) => (t > 9.99 ? '10' : fmt(t, 1));
	const count = $derived.by(() => { let good = 0, bad = 0; const d = path?.d ?? [], m = live ? ride.shown : d.length; for (let k = 0; k < m; k++) if (d[k] < 0) bad++; else good++; return { good, bad }; });
	const sum = (outs: Band['outs']) => { const t = outs.map((o) => recent(o, seen)); return { low: sec(Math.min(...t)), high: sec(Math.max(...t)), up: t.filter((q) => q >= 5).length }; };
	const ours = $derived(sum(crew.outs)), theirs = $derived(sum(lone.outs));
	/* 기록은 400판까지 다 있으니, 큰 그림의 수레가 배운 판까지만 그린다 */
	const upto = (t: Band) => t.outs.map((o) => o.slice(0, (pair ? duo : solo).out.length));
	/* 방금 판에서 가장 크게 칭찬받은 걸음. 식에 보이는 숫자로 다시 셈해도 맞도록 셋째 자리에서 반올림한 예상으로 센다 */
	const best = $derived.by(() => { if (!path) return null; let k = 0; path.d.forEach((q, i) => { if (q > path.d[k]) k = i; }); const cut = (q: number) => Math.round(q * 1000) / 1000, now = cut(path.now[k]), next = cut((path.d[k] - DT + path.now[k]) / FAR); return { now, next, d: DT + FAR * next - now, u: path.u[k], right: !!mate.round!.push[k] }; });
	const deg = (q: number) => `${q < 0 ? '왼쪽' : '오른쪽'}으로 ${fmt(Math.abs(q), 0)}도`;

	/* 한 판 동안 짝이 내다본 시간과 실제로 버틴 시간 */
	const T = $derived(path ? path.u.length * DT : 1);
	const draw = $derived((g: CanvasRenderingContext2D, s: Scale) => {
		if (!path) return;
		const c = s.c, m = path.now.length, line = (a: ArrayLike<number>, back = false) => { for (let j = 0; j < m; j++) { const k = back ? m - 1 - j : j; g.lineTo(s.x(k * DT), s.y(Math.max(0, a[k]))); } };
		g.beginPath(); line(path.now); line(path.real, true); g.closePath(); g.fillStyle = alpha(c.err, 0.22); g.fill();
		for (const [a, tone] of [[path.real, c.good], [path.now, c.model]] as const) { g.beginPath(); line(a); g.strokeStyle = tone; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke(); }
	});
	const rows = $derived([{ name: '짝 없이', on: !pair, m: ALONE, pick: () => { pair = false; } }, ...PAIRS.map((m, k) => ({ name: `β ${m.beta}`, on: pair && k === level, m, pick: () => { pair = true; if (level !== k) { level = k; held = false; lesson.rush(); } } }))]);
	const half = (m: typeof ALONE) => (m.when[1] ? `절반이 ${m.when[1]}판` : m.learned ? `${m.learned}대만 배움` : '한 대도 못 배움');
	const GAIN = tex`\err{\delta}=\good{r}+\gamma\,\model{V(s')}-\model{V(s)}`;
	const DONE = tex`\begin{aligned}\err{\delta}&=\good{r}+\gamma\,\model{V(s')}-\model{V(s)}\\&=\good{0.02}+0.98\times\model{\live{x}{0.000}}-\model{\live{y}{0.000}}\\&=\err{\live{d}{+0.000}}\end{aligned}`;
</script>

<Sim
	legend={n === 0 ? [
		{ tone: 'model', text: '왼쪽으로 밀 확률', mark: 'area' }, { tone: 'err', text: '오른쪽으로 밀 확률', mark: 'area' }, ...(pair ? [{ tone: 'model', text: '짝의 예상', mark: 'line' }] as const : []), { tone: 'ink', text: '지금 막대' }
	] : [
		{ tone: 'good', text: '칭찬받은 걸음' }, ...(pair ? [{ tone: 'ink', text: '꾸중 들은 걸음', mark: 'ring' }] as const : []), { tone: 'good', text: '곡선이 움직인 만큼', mark: 'line' }, ...(pair ? [{ tone: 'model', text: '짝의 예상', mark: 'line' }] as const : []), { tone: 'ink2', text: '이 판을 배우기 전', mark: 'dash' }, { tone: 'ink', text: '지금 막대' }
	]}
	predict={{
		ask: '짝도 처음에는 아무것도 모릅니다. 이런 짝을 붙여 수레와 함께 배우게 하면, 막대를 세우기까지 걸리는 판 수는 어떻게 될까요?',
		options: ['둘 다 배워야 하니 더 오래 걸린다', '별로 달라지지 않는다', '훨씬 짧아지고, 수레마다의 차이도 준다'],
		answer: 2,
		because: `짝은 걸음마다 배우므로 몇 판이면 똑바로 선 막대와 기운 막대를 가려냅니다. 그때부터 잘 민 걸음과 잘못 민 걸음이 갈립니다. 수레 ${CARTS}대씩 세어 보니 절반이 배우기까지 짝 없이는 ${ALONE.when[1]}판, 짝이 있으면 ${PAIRS[USUAL].when[1]}판이 걸렸습니다. 빠른 열 대와 느린 열 대를 빼면 짝 없이는 ${ALONE.when[0]}판부터 ${TOTAL}판 너머까지 흩어지고, 짝이 있으면 ${PAIRS[USUAL].when[0]}판에서 ${PAIRS[USUAL].when[2]}판 사이에 모입니다.`,
		check: '‘학습시키기’를 누르고, ‘스무 대씩의 기록’에서 두 무리의 선이 언제 올라가는지 견주어 보세요.'
	}}
	change={{ from: 'reinforce', text: '판 전체의 점수 하나 대신, 짝이 걸음마다 잰 ‘예상보다 나은 만큼’으로 칭찬하거나 꾸중합니다.' }}
	tries={[
		{ title: '짝 떼고 배우기', look: '짝 없이 배운 보라색 선은 올라가는 때가 제각각입니다. 다섯 판을 내리 10초 버티기까지 짧게는 194판, 길게는 364판이 걸렸고, 두 대는 400판에도 못 했습니다. 짝과 함께 배운 황토색 선은 모두 36판에서 84판 사이입니다. 짝이 없으면 잘못 민 걸음까지 칭찬받으므로 점이 모두 초록입니다.', run: () => show(TOTAL, USUAL, false) },
		{ title: '짝의 언덕이 막 생긴 때', look: '20판째입니다. 14번 수레는 배운 스무 판에서 한 번도 1초를 버티지 못했지만, 짝은 벌써 똑바로 선 막대를 0.3초, 8도 기운 막대를 0.1초로 다르게 내다봅니다. 그만큼의 차이로 방금 판의 29걸음 가운데 11걸음이 꾸중을 들었고, 곡선이 휘기 시작했습니다.', run: () => show(20) },
		{ title: '거꾸로 아는 짝', look: '막대가 기울수록 오래 버틴다고 짝에게 거꾸로 일러두었습니다. 네 판 만에 곡선이 거꾸로 휘어, 왼쪽으로 기울 때 오른쪽으로 더 자주 밀어 막대를 더 눕힙니다. ‘이어서’를 누르면 짝의 골짜기가 언덕으로 바뀌고, 곡선도 뒤따라 뒤집힙니다.', run: () => show(4, USUAL, true, VALLEY) },
		{ title: '배우지 않는 짝', look: '짝의 예상이 0초에 붙어 있어 어느 쪽으로 밀든 0.02초만큼 똑같이 칭찬받습니다. 400판이 지나도 스무 대 모두 평균 1초를 버티지 못합니다. 이런 짝은 없는 편이 낫습니다. 짝 없이 배운 스무 대 가운데 열여섯 대는 막대를 세웁니다. ‘처음으로’를 누르고 주황 점으로 언덕을 그려 주면 결과가 달라집니다.', run: () => show(TOTAL, 0) }
	]}
	pre="‘스무 대씩의 기록’의 가는 선, ‘막대 세우는 법을 배우기까지 걸린 판’ 그림, ‘{CARTS}대’로 센 숫자(같은 계산으로 수레를 미리 가르쳐 잰 값)"
>
	{#snippet intro()}
		<p>정책 경사로 배우는 수레는 판이 끝나야 점수를 받고, 잘못 민 걸음까지 똑같이 칭찬받습니다. 이번에는 짝이 옆에서 앞으로 얼마나 버틸지 걸음마다 내다보고, 민 뒤에 그 예상이 늘었는지 줄었는지 알려 줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="desk">
			<div class="cart">
				<h3>{cart} <span class="end"><button type="button" class="text" onclick={other}>다른 수레</button><button type="button" class="text" onclick={toggle}>{ride.run.playing ? '멈추기' : '움직이기'}</button></span></h3>
				<Pole {ride} label="수레 위에 막대가 서 있는 그림" who={cart} height={268} small={200} />
			</div>
			<div class="actor">
				<h3>수레의 곡선(액터) <small>{n === 0 ? '어느 쪽으로 밀까' : live ? `${n}판째를 달리는 중` : `${n}판째: ${steps}걸음, ${sec((pair ? duo : solo).out[n - 1])}초`}</small></h3>
				<Chance {h} was={pair ? past?.h : live ? undefined : back?.h} {u} push={round?.push} praise={marks} shown={live ? ride.shown : undefined} {ride} label="가로는 막대가 0.1초 뒤에 기울어 있을 각도, 세로는 오른쪽으로 밀 확률인 곡선" height={268} small={240} />
			</div>
			<div class="critic">
				<h3>짝의 예상(크리틱)
					{#if !pair}<small>짝이 없습니다</small>
					{:else if n === 0}<small class="hand">{bent ? '이 짝과 시작합니다' : '주황 점을 끌어 귀띔해 보세요'}</small>{#if bent}<button type="button" class="text end" onclick={() => (from = ZERO)}>모두 0초로</button>{/if}
					{:else}<small>지금 모습이면 앞으로 {fmt(Math.max(0, foresee(v, near)), 1)}초</small>{/if}
				</h3>
				{#if pair}<Critic {v} was={past?.v} {ride} onbend={n === 0 ? bend : undefined} label="가로는 막대가 0.1초 뒤에 기울어 있을 각도, 세로는 짝이 내다본 앞으로 버틸 시간인 곡선" height={262} small={190} />
				{:else}<p class="none">걸음마다 평가해 줄 짝이 없습니다. 판이 끝난 뒤 버틴 시간을 점수로 받아 그 판의 걸음을 모두 똑같이 칭찬합니다.</p>{/if}
			</div>
			<div class="log">
				<h3>스무 대씩의 기록 {#if n}<small>세움(평균 5초 넘음): 짝과 {ours.up}대, 짝 없이 {theirs.up}대</small>{/if}</h3>
				<Rounds {lesson} at={seen} aspect={1.2} height={240} label="배운 판이 늘 때 수레 스무 대씩이 막대를 버틴 시간" empty="‘학습시키기’를 누르면 그려집니다" lead={pair ? 0 : 1} lines={[
					{ name: `짝과 함께${pair ? thick : ''}`, tone: 'c4', out: pair ? duo.out : [], crowd: upto(crew) },
					{ name: `짝 없이${pair ? '' : thick}`, tone: 'c2', out: pair ? [] : solo.out, crowd: upto(lone) }
				]} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 판" />
		<Choice label="짝" bind:value={() => (pair ? 1 : 0), (q) => (pair = q === 1)} options={[{ value: 1, label: '짝과 함께' }, { value: 0, label: '짝 없이' }]} onchange={() => (held = false)} />
		<Slider label="짝이 배우는 크기 β" bind:value={level} min={0} max={BETAS.length - 1} f={(k) => String(BETAS[k])} ends={['안 배움', '크게']} disabled={!pair} onchange={() => { held = false; lesson.rush(); }} />
	{/snippet}

	{#snippet now()}
		{#if n === 0}
			{#if !pair}<p>짝이 없으면 정책 경사와 똑같습니다. 판이 끝난 뒤 버틴 시간만큼 그 판의 걸음을 모두 칭찬합니다.</p>
			{:else if bent}<p>짝의 첫 예상을 바꾸었습니다. 지금 막대라면 앞으로 <b class="num">{fmt(foresee(v, near), 1)}초</b> 버틴다고 내다봅니다.</p>
				<p>{level ? '‘학습시키기’를 누르면 스무 대가 모두 이 짝과 시작합니다. 짝은 배우면서 예상을 고쳐 갑니다.' : '짝이 배우지 않으니, 그려 준 예상이 끝까지 그대로 갑니다.'}</p>
			{:else}<p>수레도 짝도 아직 아무것도 모릅니다. 수레는 반반으로 밀고, 짝은 막대가 어떻게 서 있든 앞으로 0초 버틴다고 내다봅니다.</p>
				<p>검은 점이 지금 막대입니다. 두 그림의 가로가 같아서 점이 위아래로 나란히 움직입니다.</p>{/if}
		{:else if live}
			<p><b>{n}판째를 달리는 중입니다.</b> 지금까지 <b class="num">{ride.shown}</b>걸음을 밀었습니다.{pair ? ` 짝은 ${count.good}걸음을 칭찬하고 ${count.bad}걸음을 꾸중했습니다.` : ''}</p>
			<p>{pair ? '판이 끝나기를 기다리지 않습니다. 걸음마다 곡선과 짝의 예상이 함께 움직입니다.' : '곡선은 판이 끝나고 점수를 알아야 움직입니다.'}</p>
		{:else}
			{#if pair}<p><b>{n}판을 배웠습니다.</b> {#if count.bad}방금 판의 {steps}걸음 가운데 짝은 <b class="num">{count.good}</b>걸음을 칭찬하고 <b class="num">{count.bad}</b>걸음을 꾸중했습니다.{:else}방금 판의 {steps}걸음을 짝은 모두 칭찬했습니다.{/if}</p>
				<p>{#if !level && !bent}짝은 배우지 않아서 막대가 어떻게 서 있든 여전히 0초로 내다봅니다.{:else}짝은 똑바로 설 막대를 <b class="num">{fmt(Math.max(0, foresee(v, 0)), 1)}초</b>, 8도 기울 막대를 {fmt(Math.max(0, (foresee(v, -8) + foresee(v, 8)) / 2), 1)}초로 내다봅니다.{/if}</p>
			{:else}<p><b>{n}판을 배웠습니다.</b> 방금 판은 {sec(G)}초를 버텨 {sec(G)}점입니다. 그 판의 {steps}걸음을 모두 <b class="num">{sec(G)}점</b>만큼 칭찬했습니다.</p>{/if}
			<p>짝과 배운 스무 대는 최근 열 판을 {ours.low}초에서 {ours.high}초까지, 짝 없는 스무 대는 {theirs.low}초에서 {theirs.high}초까지 버텼습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>어느 쪽으로 밀지 고르는 곡선을 <b>액터</b>, 앞으로 얼마나 버틸지 내다보는 짝을 <b>크리틱</b>이라고 부릅니다. 한 걸음이 짝의 예상보다 나았으면 방금 민 쪽의 확률을 올리고, 못했으면 내립니다. 검은 점이 언덕을 오르면 칭찬, 내려가면 꾸중인 셈입니다. 곡선 위아래의 띠에 찍힌 점은 방금 판의 걸음이고, 클수록 크게 칭찬받거나 꾸중 들은 것입니다.</p>
		<p>꾸중이 있으니 잘못 민 걸음에서도 배웁니다. 처음 {EARLY}판 동안 곡선이 옳은 쪽으로 움직인 비율은 짝이 없으면 {ALONE.right}%로 아무렇게나 움직인 것과 다를 바 없었고, 짝이 있으면 {PAIRS[USUAL].right}%였습니다(수레 {CARTS}대씩).</p>
		<p>짝은 답을 아는 심판이 아닙니다. 처음에는 어떤 모습이든 0초라고 하고, 걸음마다 빗나간 만큼 자기 예상을 고칩니다. 먼 앞날일수록 덜 쳐서 세므로, 10초를 버틸 막대도 1초쯤으로 내다봅니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
			<Formula html={best && !live ? DONE : GAIN} live={{ x: fmt(best?.next ?? 0, 3), y: fmt(best?.now ?? 0, 3), d: `${(best?.d ?? 0) < 0 ? '−' : '+'}${fmt(Math.abs(best?.d ?? 0), 3)}` }} say="델타는, 받은 보상 알 더하기, 감마 곱하기 다음 모습의 예상, 빼기 지금 모습의 예상">
				한 걸음이 예상보다 얼마나 나았는지 잰 값입니다. {best && !live ? `방금 판에서 가장 크게 칭찬받은 걸음을 넣었습니다. 막대가 ${deg(best.u)} 기울 참에 ${best.right ? '오른쪽' : '왼쪽'}으로 민 걸음입니다. ` : ''}<M t={itex`\model{V(s)}`} />는 밀기 전의 예상, <M t={itex`\model{V(s')}`} />은 민 뒤의 예상, <M t={itex`\good{r}`} />은 그사이 버틴 0.02초입니다. 넘어졌으면 <M t={itex`\model{V(s')}`} />은 0입니다. <M t={itex`\gamma`} />는 먼 앞날을 덜 치는 할인율 0.98입니다. 그래서 끝없이 버틸 막대라도 예상은 1초입니다.
			</Formula>
			<Formula html={tex`\model{\theta}\leftarrow\model{\theta}+\alpha\,\err{\delta}\,(a-\model{p})`} say="세타에, 알파 곱하기 델타 곱하기, 민 쪽에서 확률을 뺀 값을 더한다">
				곡선을 고치는 법입니다. 정책 경사의 식에서 한 판의 점수 <M t={itex`\good{G}`} />가 있던 자리에 그 걸음의 <M t={itex`\err{\delta}`} />가 들어갔습니다. <M t={itex`\err{\delta}`} />가 양수면 민 쪽의 확률이 오르고 음수면 내립니다. <M t={itex`a`} />는 오른쪽으로 밀었으면 1, 왼쪽이면 0이고, <M t={itex`\model{p}`} />는 오른쪽으로 밀 확률입니다. <M t={itex`\alpha`} />는 곡선을 고치는 크기로, 짝과 배울 때는 1입니다. <M t={itex`\err{\delta}`} />는 걸음 하나의 차이라 한 판의 점수보다 훨씬 작습니다.
			</Formula>
			<Formula html={tex`\model{V(s)}\leftarrow\model{V(s)}+\hand{\beta}\,\err{\delta}`} say="지금 모습의 예상에, 베타 곱하기 델타를 더한다">
				짝도 같은 <M t={itex`\err{\delta}`} />로 자기 예상을 고칩니다. TD 학습에서 본 식 그대로입니다. 예상보다 나았으면 예상을 올리고, 못했으면 내립니다.
			</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<div class="more">
			<h3>짝이 내다본 시간과 실제 {#if n}<small>{cart}, {n}판째</small>{/if}</h3>
			<ul class="key" aria-hidden="true"><li><i style:background="var(--model)"></i>짝의 예상</li><li><i style:background="var(--good)"></i>실제로 더 버틴 시간</li><li><i class="gap"></i>빗나간 만큼</li></ul>
			<Plot x={[0, T]} y={[0, 1.15 * FULL]} yticks={[0, FULL / 2, FULL]} fy={(q) => `${q}초`} aspect={1.9} maxHeight={200} xlabel="그 판의 시간 (초)" label="한 판 동안 짝이 내다본 시간과 실제로 더 버틴 시간" {draw}>
				{#snippet children(s)}{#if !path}<text class="empty" x={(s.l + s.r) / 2} y={(s.t + s.b) / 2} text-anchor="middle">한 판을 배우면 그려집니다</text>{/if}{/snippet}
			</Plot>
			<p>실제로 버틴 시간도 예상과 똑같이 먼 앞날을 덜 쳐서 재었습니다. 10초에서 끊긴 판은 그 뒤를 모르므로 짝의 예상으로 이었습니다. 막대를 세울 줄 알게 된 수레는 바람에 넘어지는데, 짝은 바람이 언제 불지 몰라서 끝에 가서야 예상이 떨어집니다.</p>
			<h3>막대 세우는 법을 배우기까지 걸린 판 <small>수레 {CARTS}대씩</small></h3>
			{#each rows as q (q.name)}
				<button type="button" class={{ on: q.on }} aria-pressed={q.on} onclick={q.pick}>
					<b>{q.name}</b><span class="row">{#if q.m.when[0]}<i style:left="{q.m.when[0] / 4}%" style:right="{100 - (q.m.when[2] || TOTAL) / 4}%"></i>{/if}{#if q.m.when[1]}<u style:left="{q.m.when[1] / 4}%"></u>{/if}</span><small>{half(q.m)}</small>
				</button>
			{/each}
			<div class="axis" aria-hidden="true"><span><i>0</i><i style:left="50%">{TOTAL / 2}</i><i style:left="100%">{TOTAL}판</i></span></div>
			<p>색칠한 띠는 빠른 수레 열 대와 느린 수레 열 대를 뺀 나머지가 배운 때, 검은 금은 절반이 배운 때입니다. 띠가 짧을수록 수레마다의 차이가 작습니다. ‘배움’은 다섯 판을 내리 10초 버틴 것이고, 오른쪽 끝에 닿은 띠에는 {TOTAL}판 안에 못 배운 수레도 들어 있습니다. 누르면 그 크기로 다시 배웁니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>짝의 예상이 빗나가면 수레도 엉뚱한 쪽으로 배웁니다. 짝이 너무 더디게 배워도 소용이 없습니다. 배우는 크기 0.001에서는 {CARTS}대 가운데 {PAIRS[1].learned}대만 배워, 짝이 없을 때의 {ALONE.learned}대보다 못했습니다.</p>
		<p>짝 없는 수레는 막대를 세운 수레가 가장 많았던 크기 {LONE}으로 곡선을 고칩니다. 크기를 0.1로 키우면 절반이 {SIZES[2].half}판 만에 배웁니다. 그래도 짝이 있을 때의 {PAIRS[USUAL].when[1]}판보다 느리고, {CARTS}대 가운데 {SIZES[2].stuck}대는 곡선이 0%나 100%로 굳어 막대를 못 세웁니다.</p>
		<p>여기서는 짝도 수레도 막대가 곧 기울 각도 하나만 보고, 한 걸음마다 고칩니다. A2C는 보통 신경망을 쓰고, 여러 대를 함께 달리게 해 몇 걸음씩 모은 다음 한꺼번에 고칩니다. 길에는 끝이 없고, 한 판은 10초에서 끊으며, 그림은 절반 빠르기로 보여 줍니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1983년 바토, 서튼, 앤더슨이 수레 위에 막대를 세워 두는 문제를 이 방법으로 풀어 발표했습니다. 행동을 고르는 부분과 그 행동을 평가하는 부분을 따로 두고 함께 배우게 했습니다. A2C라는 이름은 이보다 훨씬 뒤에 나왔습니다. 맨 앞의 A는 어드밴티지(advantage), 곧 예상보다 나은 만큼을 뜻합니다.</p>
	{/snippet}
</Sim>

<style>
	.desk { display: grid; gap: 12px 24px; }
	.desk > div { min-width: 0; }
	h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.5; margin: 0 0 4px; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); letter-spacing: 0; }
	h3 small.hand { color: var(--hand-ink); }
	.text { min-height: 34px; margin-block: -5px; padding: 0 4px; border: 0; background: none; font-size: 14px; font-weight: 500; color: var(--ink2); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.end { margin-left: auto; }
	.none { display: grid; align-content: center; min-height: 160px; margin: 0; padding: 0 28px; border: 1px dashed var(--rule2); font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.more h3 { font-size: 15px; font-weight: 600; }
	.more p { margin: 6px 0 22px; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.more button { display: grid; grid-template-columns: 4.6em minmax(0, 1fr) 7.4em; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 0 4px; border: 0; background: none; text-align: left; cursor: pointer; font-size: 15px; font-variant-numeric: tabular-nums; }
	.more button:hover { background: var(--paper2); }
	.more button b { font-weight: 500; white-space: nowrap; }
	.more button.on b { font-weight: 700; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 4px; }
	.more button small { font-size: 14px; color: var(--ink2); }
	.axis { display: grid; grid-template-columns: 4.6em minmax(0, 1fr) 7.4em; gap: 10px; padding: 0 4px; font-size: 15px; }
	.axis span { grid-column: 2; position: relative; height: 22px; }
	.axis i { position: absolute; transform: translateX(-50%); font-size: 13px; font-style: normal; font-variant-numeric: tabular-nums; color: var(--ink2); white-space: nowrap; }
	.row { position: relative; height: 14px; background: var(--paper2); border-bottom: 1px solid var(--rule); }
	.row i { position: absolute; top: 0; bottom: 0; background: var(--c4); }
	.more button:first-of-type .row i { background: var(--c2); }
	.row u { position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1px; background: var(--ink); outline: 1px solid var(--paper); }
	.key { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0 0 4px; padding: 0; list-style: none; font-size: 14px; }
	.key li { display: flex; align-items: center; gap: 6px; }
	.key i { width: 16px; height: 3px; }
	.key .gap { height: 12px; background: color-mix(in srgb, var(--err) 22%, var(--paper)); }
	.empty { font-size: 14px; fill: var(--ink2); }
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	@media (min-width: 680px) {
		.desk { grid-template: 'cart actor' 'log critic' / minmax(0, 1fr) minmax(0, 1fr); }
		.cart { grid-area: cart; } .actor { grid-area: actor; } .critic { grid-area: critic; } .log { grid-area: log; }
		.none { min-height: 242px; }
	}
</style>
