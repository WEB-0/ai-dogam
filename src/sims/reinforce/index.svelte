<script lang="ts">
	import { untrack } from 'svelte';
	import { Sim, Player, Slider, Formula, M, tex, itex, fmt, josa, pct, rng } from '#kit';
	import Carts from '../../worlds/cartpole/Carts.svelte';
	import Chance from '../../worlds/cartpole/Chance.svelte';
	import Pole from '../../worlds/cartpole/Pole.svelte';
	import Rounds from '../../worlds/cartpole/Rounds.svelte';
	import { Crew } from '../../worlds/cartpole/crew';
	import { chance, KNOTS, lean, logit, sigmoid, theta, walk } from '../../worlds/cartpole/curve';
	import { FORCE } from '../../worlds/cartpole/physics';
	import { Ride } from '../../worlds/cartpole/ride.svelte';
	import { Lesson, Tape } from '../../worlds/cartpole/tape.svelte';
	import { against, ALPHAS, Reinforce, type Shot } from './algo';
	import { CARTS, SIZES } from './measured';

	/* 처음에 크게 보여 줄 수레(14번). 크기 0.03에서는 수레들의 가운데쯤으로 배우고, 1에서는 다섯째 판에 굳는다 */
	const HOME = 13, SIZE = 20, TOTAL = 400, USUAL = 1, FLAT: readonly number[] = KNOTS.map(() => 0);
	let level = $state(USUAL), who = $state(HOME), from = $state.raw(FLAT);

	/* 한 번 배운 것은 남겨 두고 다시 쓴다. 출발 곡선이 바뀌면 모두 버린다 */
	const tapes = new Map<string, Tape<Shot>>(), crews = new Map<number, Crew>();
	let kept = FLAT;
	function keep(f: readonly number[]) { if (f !== kept) { tapes.clear(); crews.clear(); kept = f; } }
	function tapeOf(k: number, i: number, f: readonly number[]) { keep(f); const key = `${k} ${i}`; let t = tapes.get(key); if (!t) tapes.set(key, (t = new Tape(new Reinforce(i + 1, ALPHAS[k], f), TOTAL))); return t; }
	function crewOf(k: number, f: readonly number[]) { keep(f); let c = crews.get(k); if (!c) crews.set(k, (c = new Crew(SIZE, TOTAL, (i) => new Reinforce(i + 1, ALPHAS[k], f)))); return c; }
	const tape = $derived(tapeOf(level, who, from)), usual = $derived(tapeOf(USUAL, who, from)), crew = $derived(crewOf(level, from));

	/* ‘한 판’은 그 판을 처음부터 보여 주고, ‘학습시키기’는 배운 곡선으로 계속 달리게 한다 */
	let single = false, held = false, fresh = true;
	const lesson = new Lesson(() => [{
		get ready() { return Math.min(tape.ready, usual.ready, crew.ready); },
		work(ms: number, until?: number) { const end = performance.now() + ms; for (const t of [tape, usual, crew]) t.work(Math.max(0, end - performance.now()), until); }
	}], TOTAL, undefined, { one: (k) => { single = true; held = false; ride.replay(tape.at[k].round!); }, pace: (k) => Math.min(40, 2.5 + 0.8 * k) });
	const run = lesson.run, n = $derived(lesson.n);

	const dice = rng(77), ride: Ride = new Ride((s) => (dice.next() < chance(h, lean(s)) ? FORCE : -FORCE));
	ride.mine = false;
	/* 판을 다시 보여 주는 동안에는 아직 고치기 전이다 */
	const live = $derived(ride.replaying && n > 0), seen = $derived(live ? n - 1 : n);
	const shot = $derived(tape.at[n]), back = $derived(n ? tape.at[n - 1] : null), h = $derived(live && back ? back.h : shot.h);
	const path = $derived(shot.round ? walk(shot.round).u : null);
	$effect(() => {
		void [n, level, who, from];
		untrack(() => {
			if (fresh) fresh = false;
			else if (single) single = false;
			else if (ride.replaying || (!ride.run.playing && !held)) ride.auto();
			else ride.forget();
		});
	});
	function toggle() { held = ride.run.playing; if (held) ride.run.pause(); else ride.go(); }
	function bend(k: number, p: number) { from = from.map((v, i) => (i === k ? logit(p) : v)); held = false; }
	function pick(i: number) { for (const k of [level, USUAL]) tapeOf(k, i, from).work(Infinity, n); who = i; held = false; ride.auto(); }
	function show(k: number, goal = TOTAL, start = FLAT) { from = start; who = HOME; level = k; held = false; lesson.rush(goal); }

	/* 글과 식에 쓰는 숫자 */
	const size = $derived(String(ALPHAS[level])), bent = $derived(from !== FLAT);
	const G = $derived(n ? tape.out[n - 1] : 0), steps = $derived(shot.round?.push.length ?? 0), bad = $derived(path && shot.round ? against(path, shot.round.push) : 0);
	const looks = $derived(crew.look(seen)), me = $derived(looks[who]), up = $derived(looks.filter((c) => c.fate === 'up').length), stuck = $derived(looks.filter((c) => c.fate === 'stuck').length);
	const near = $derived(lean(ride.calm)), high = $derived(theta(h, near));
	/* 방금 판으로 확률이 가장 크게 바뀐 매듭 */
	const moves = $derived(KNOTS.map((_, i) => (back ? sigmoid(shot.h[i]) - sigmoid(back.h[i]) : 0))), hub = $derived(moves.reduce((b, v, i, a) => (Math.abs(v) > Math.abs(a[b]) ? i : b), 3));
	const sec = (v: number) => (v > 9.99 ? '10' : fmt(v, 1)), withSize = $derived(josa(size, '으로'));
	const num = (v: number, d = 2) => (v < 0 ? `(${fmt(v, d)})` : fmt(v, d));
	const deg = (v: number, d = 0) => `${v < 0 ? '왼쪽 ' : v > 0 ? '오른쪽 ' : ''}${fmt(Math.abs(v), d)}도`;
	const RULE = tex`\model{\theta}\leftarrow\model{\theta}+\hand{\alpha}\,\good{G}\sum_t\,(a_t-\model{p_t})`;
	const DONE = tex`\begin{aligned}&\model{\theta}\leftarrow\model{\theta}+\hand{\alpha}\,\good{G}\sum_t\,(a_t-\model{p_t})\\&\live{o}{0.00}+\hand{\live{a}{0.03}}\times\good{\live{g}{0.00}}\times\live{s}{0.00}=\model{\live{n}{0.00}}\end{aligned}`;
</script>

<Sim
	legend={[
		{ tone: 'model', text: '왼쪽으로 밀 확률', mark: 'area' }, { tone: 'err', text: '오른쪽으로 밀 확률', mark: 'area' }, { tone: 'ink', text: '지금 막대' }
	]}
	predict={{
		ask: `수레 ${CARTS}대가 저마다 연습합니다. 한 판이 끝날 때마다 곡선을 고치는 크기를 ${ALPHAS[USUAL]}에서 1로 키우면 어떻게 될까요?`,
		options: ['더 많은 수레가 더 빨리 배운다', '출렁이지만 결국 거의 다 배운다', '절반 넘게 하던 대로만 밀다가 못 배운다'],
		answer: 2,
		because: `크게 고치면 한 판의 운에 곡선이 0%나 100%로 붙습니다. 그러면 다른 쪽으로는 밀어 보지 않으니, 그쪽이 나은 각도가 있어도 알 길이 없습니다. 수레 ${CARTS}대 가운데 ${SIZES[4].stuck}대가 이렇게 굳었습니다. 0.03에서는 굳은 수레가 없었습니다.`,
		check: '‘한 번에 고치는 크기’를 맨 오른쪽으로 옮기고, 작은 그림 스무 장에서 ‘굳음’을 세어 보세요.'
	}}
	change={{ from: 'dqn', text: '점수를 어림하지 않습니다. 각도마다 어느 쪽으로 밀지의 확률을 바로 고칩니다.' }}
	tries={[
		{ title: '한 번에 크게 고치기', look: '크기를 1로 올리면 스무 대 가운데 열두 대가 굳고, 운이 좋은 여섯 대만 막대를 세웁니다. 14번 수레는 거의 왼쪽으로만 밀다가 0.2초쯤 만에 넘어집니다. 350판 무렵 우연히 잠깐 버티지만 다시 굳습니다. 점선은 같은 수레가 크기 0.03으로 배운 결과입니다.', run: () => show(4) },
		{ title: '굳는 순간 보기', look: '14번 수레가 다섯째 판에 5.3초를 버텼습니다. 그 한 판을 크게 칭찬하자 곡선이 점선에서 바닥으로 떨어집니다. 그 뒤로는 거의 왼쪽으로만 밀어 0.2초쯤 만에 넘어집니다.', run: () => show(4, 5) },
		{ title: '잘못 밀고도 칭찬받은 걸음', look: '14번 수레가 처음으로 10초를 버틴 156판째입니다. 500걸음 가운데 157걸음(빈 점)은 막대가 기우는 쪽의 반대로 민 것입니다. 그렇게 밀면 막대가 더 기우는데도 똑같이 10점만큼 칭찬받습니다.', run: () => show(USUAL, 156) },
		{ title: '모두 80%에서 시작하기', look: '처음부터 어느 각도에서나 열에 여덟은 오른쪽으로 밀게 했습니다. 400판을 배워도 세우는 수레가 한 대도 없습니다. 왼쪽으로는 가끔만 밀어 보니, 왼쪽으로 밀어서 오래 버티는 판이 나오지 않습니다.', run: () => show(USUAL, TOTAL, KNOTS.map(() => logit(0.8))) }
	]}
	pre="고치는 크기에 따른 막대그래프(수레 {CARTS}대씩 미리 가르쳐 센 값), ‘작동 원리’와 ‘한계’에 적은 횟수와 비율"
>
	{#snippet intro()}
		<p>수레를 좌우로 밀어 막대를 세워 둡니다. 어느 쪽으로 밀지는 막대의 각도마다 정해 둔 확률로 뽑습니다. 한 판이 끝나면 버틴 시간만 보고 확률을 고칩니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="desk">
			<div>
				<h3>{who + 1}번 수레 <button type="button" class="text end" onclick={toggle}>{ride.run.playing ? '멈추기' : '움직이기'}</button></h3>
				<Pole {ride} label="수레 위에 막대가 서 있는 그림" who="{who + 1}번 수레" height={280} small={200} />
			</div>
			<div>
				<h3>{who + 1}번 수레의 곡선
					<!-- 휴대전화에서 이 줄이 두 줄이 되면 끄는 동안 그림이 내려가 확률이 뛴다. 폭 360px 에서 한 줄에 들어갈 만큼만 쓴다 -->
					{#if n === 0}<small class="hand">{bent ? '이 곡선에서 시작' : '주황 점을 위아래로 끌어 보세요'}</small>{#if bent}<button type="button" class="text end" onclick={() => (from = FLAT)}>모두 반반으로</button>{/if}
					{:else if live}<small>{n}판째를 달리는 중</small>
					{:else}<small>{n}판째: {steps}걸음, {sec(G)}점</small>{/if}
				</h3>
				<Chance {h} was={live ? undefined : back?.h} u={path ?? undefined} push={shot.round?.push} shown={live ? ride.shown : undefined} {ride} onbend={n === 0 ? bend : undefined} label="가로는 막대가 0.1초 뒤에 기울어 있을 각도, 세로는 오른쪽으로 밀 확률인 곡선" height={256} small={250} />
				<!-- 판을 배운 뒤에만 그려지는 것들. 배우기 전에도 자리를 비워 두어, 0판까지 되돌려도 쪽이 움직이지 않는다 -->
				<ul class={['marks', { off: !n }]}><li><i class="dot"></i>기우는 쪽으로 민 걸음</li><li><i class="ring"></i>반대로 민 걸음</li><li><i class="bar"></i>칭찬받아 움직인 만큼</li></ul>
			</div>
		</div>
		<Rounds {lesson} at={seen} label="배운 판이 늘 때 {who + 1}번 수레가 막대를 버틴 시간" empty="‘학습시키기’를 누르면 그려집니다" lines={[
			{ name: `${who + 1}번 수레, 크기 ${size}`, tone: 'c2', out: tape.out, mark: true },
			...(level !== USUAL && usual.out.length ? [{ name: `크기 ${ALPHAS[USUAL]}으로 배울 때`, tone: 'c2' as const, out: usual.out, dash: true }] : [])
		]} />
		<div class="crew">
			<h3>크기 {withSize} 배우는 수레 {SIZE}대 {#if n}<small>세움 {up}, 굳음 {stuck}</small>{/if}</h3>
			<Carts items={looks} picked={who} onpick={pick} label="같은 크기로 배우는 수레 {SIZE}대의 곡선" />
			<p>작은 그림은 저마다의 곡선, 초록 막대는 최근 열 판에 버틴 시간입니다. 누르면 그 수레를 위에 크게 봅니다.</p>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 판" />
		<Slider label="한 번에 고치는 크기 α" bind:value={level} min={0} max={ALPHAS.length - 1} f={(k) => String(ALPHAS[k])} ends={['조금씩', '크게']} onchange={() => { held = false; lesson.rush(); }} />
	{/snippet}

	{#snippet now()}
		{#if n === 0}
			{#if bent}<p>수레가 이 곡선대로 밉니다. 지금 막대에서 오른쪽으로 밀 확률은 <b class="num">{pct(chance(h, near))}</b>입니다.</p>
				<p>막대가 오래 서 있는 모양을 찾아보세요. ‘학습시키기’를 누르면 스무 대가 모두 이 곡선에서 시작합니다.</p>
			{:else}<p>아직 배우기 전이라 어느 각도에서나 오른쪽으로 밀 확률이 50%입니다. 동전을 던져 미는 셈이어서 반 초쯤이면 막대가 넘어집니다.</p>
				<p>검은 점이 지금 막대입니다. 막대가 오른쪽으로 기울수록 점도 오른쪽으로 갑니다.</p>{/if}
		{:else if live}
			<p><b>{n}판째를 달리는 중입니다.</b> 지금까지 <b class="num">{ride.shown}</b>걸음을 밀었습니다. 걸음마다 그때의 각도에 점이 찍힙니다.</p>
			<p>곡선은 판이 끝나고 점수를 알아야 움직입니다.</p>
		{:else}
			<p><b>{n}판을 배웠습니다.</b> 방금 판은 {sec(G)}초를 버텨 <b class="num">{sec(G)}점</b>입니다. 그 판의 {steps}걸음을 모두 {sec(G)}점만큼 칭찬했습니다.{bad ? ` 막대가 기우는 쪽의 반대로 민 ${bad}걸음도 똑같이 칭찬받았습니다.` : ''}</p>
			<p>{#if Math.abs(moves[hub]) < 0.0005}곡선은 거의 움직이지 않았습니다.{:else}가장 크게 바뀐 {deg(KNOTS[hub])}에서는 오른쪽으로 밀 확률이 {pct(sigmoid(back!.h[hub]), 1)}에서 <b class="num">{pct(sigmoid(shot.h[hub]), 1)}</b>가 되었습니다.{/if}{#if level <= USUAL && G < 1}{' '}점수가 작으면 고치는 양도 작습니다. 버티는 시간이 길어질수록 한 판에 더 많이 움직입니다.{/if}</p>
			<p>{#if me.fate === 'stuck'}이 수레는 굳었습니다. 최근 {Math.min(10, n)}판에서 평균 {fmt(me.time, 1)}초를 버텼고, 늘 밀던 쪽이 아닌 쪽으로 밀어 볼 확률은 평균 {pct(me.doubt, 1)}였습니다.{:else if n > 1}이 수레는 최근 {Math.min(10, n)}판에서 평균 {fmt(me.time, 1)}초를 버텼습니다.{/if} 같은 크기로 배우는 수레 {SIZE}대 가운데 {up && stuck ? `${up}대는 막대를 세우고, ${stuck}대는 굳었습니다.` : up ? `${up}대가 막대를 세우고 있습니다. 굳은 수레는 없습니다.` : stuck ? `막대를 세우는 수레는 없고, ${stuck}대는 굳었습니다.` : '막대를 세우는 수레도, 굳은 수레도 아직 없습니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>수레는 0.02초마다 막대가 0.1초 뒤에 얼마나 기울지 보고, 곡선에 적힌 확률대로 왼쪽이나 오른쪽으로 밉니다. 무엇을 보면 무엇을 할지 정해 둔 이 곡선을 <b>정책</b>이라고 부릅니다. 막대가 12도 넘게 기울거나 10초를 버티면 한 판이 끝나고, 버틴 시간이 그대로 점수가 됩니다. 그 판에서 민 쪽의 확률을 점수만큼 조금씩 올리는 것이 칭찬입니다.</p>
		<p>막대가 기우는 쪽으로 밀면 막대가 서고, 반대로 밀면 더 기웁니다. 그런데 수레는 어느 걸음이 막대를 살렸는지 모르고 한 판의 점수만 받습니다. 그래서 잘못 밀어 막대를 더 기울인 걸음도 함께 칭찬합니다.</p>
		<p>그래도 배우게 되는 까닭은 여러 판이 쌓이기 때문입니다. 반반으로 밀 때 0.4초도 못 버틴 판은 걸음의 60%가 기우는 쪽의 반대로 민 것이었고, 1초 넘게 버틴 판은 41%였습니다. 오래 버틴 판이 더 크게 칭찬받으니 기우는 쪽으로 미는 확률이 천천히 올라갑니다.</p>
		<p>한 판에 너무 크게 고치면 그 판에 우연히 많이 민 쪽으로 곡선이 쏠립니다. 확률이 0%에 가까워진 쪽은 해 볼 일이 없으니 칭찬받을 일도 없습니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
			<Formula html={tex`\model{p}=\frac{1}{1+e^{-\model{\theta}}}=\frac{1}{1+e^{-\live{t}{0.00}}}=\model{\live{p}{50\%}}`} live={{ t: num(high), p: pct(sigmoid(high)) }} say="오른쪽으로 밀 확률 피는, 일 더하기 이의 마이너스 세타 제곱 분의 일">
				지금 막대에서 오른쪽으로 밀 확률입니다. <M t={itex`\model{\theta}`} />는 곡선의 높이를 정하는 숫자로, −12도부터 12도까지 4도마다 하나씩 모두 일곱 개이고, 그 사이는 곧게 이어 씁니다. 0이면 반반이고, 클수록 100%에, 작을수록 0%에 가까워집니다.
			</Formula>
			<Formula html={n && !live ? DONE : RULE} live={{ o: fmt(back?.h[hub] ?? 0, 2), a: size, g: fmt(G, 2), s: num(shot.sum[hub], ALPHAS[level] < 0.1 ? 2 : 3), n: fmt(shot.h[hub], 2) }} say="세타에, 알파 곱하기 점수 지 곱하기, 걸음마다 민 쪽에서 확률을 뺀 값의 합을 더한다">
				{n && !live ? `방금 판으로 ${deg(KNOTS[hub])}의 ` : '판이 끝나면 '}<M t={itex`\model{\theta}`} />를 고{n && !live ? '친 셈입니다' : '치는 법입니다'}. <M t={itex`\good{G}`} />는 그 판의 점수, <M t={itex`a_t`} />는 오른쪽으로 밀었으면 1, 왼쪽이면 0입니다. 걸음마다 민 쪽에서 확률을 뺀 값을 모두 더하는데, 그 각도에 가까운 걸음일수록 크게 칩니다. <M t={itex`\good{G}`} />는 걸음을 가리지 않고 똑같이 곱합니다.
			</Formula>
			<Formula html={tex`\model{\theta}\leftarrow\model{\theta}+\hand{\alpha}\,\good{G}\sum_t\nabla_{\model{\theta}}\log\model{\pi_\theta}(a_t\mid s_t)`} say="세타에, 알파 곱하기 점수 지 곱하기, 걸음마다 로그 파이의 기울기의 합을 더한다">
				같은 식을 어떤 정책에나 쓸 수 있게 적은 것입니다. <M t={itex`\model{\pi_\theta}(a\mid s)`} />는 정책이 상태 <M t={itex`s`} />에서 행동 <M t={itex`a`} />를 고를 확률이고, <M t={itex`\nabla`} />는 그 확률이 가장 빨리 커지는 쪽을 가리킵니다. 여러 판을 평균하면 이 식은 점수가 가장 빨리 느는 쪽, 곧 점수의 경사를 따라 올라갑니다. 그래서 정책 경사라고 부릅니다.
			</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<div class="fates">
			<h3>고치는 크기와 400판 뒤의 수레 {CARTS}대</h3>
			<ul class="key" aria-hidden="true"><li><i class="up"></i>세움</li><li><i class="rest"></i>배우는 중</li><li><i class="stuck"></i>굳음</li></ul>
			{#each SIZES as q, k (q.alpha)}
				<button type="button" class={{ on: k === level }} aria-pressed={k === level} onclick={() => { level = k; held = false; lesson.rush(); }}>
					<b>{q.alpha}</b><span class="row"><i class="up" style:width="{q.up}%"></i><i class="rest" style:width="{100 - q.up - q.stuck}%"></i><i class="stuck" style:width="{q.stuck}%"></i></span><small>세움 {q.up}, 굳음 {q.stuck}</small>
				</button>
			{/each}
			<p>‘세움’은 최근 열 판을 평균 5초 넘게 버틴 수레, ‘굳음’은 1초도 못 버티면서 늘 밀던 쪽이 아닌 쪽으로 밀어 볼 확률이 평균 10%도 안 되는 수레입니다. 너무 작으면 400판으로 모자라고, 너무 크면 굳습니다. 다른 100대로 다시 세면 열 대 안팎씩 달라지지만, 크게 고칠수록 많이 굳는 것은 같습니다. 막대를 누르면 그 크기로 다시 배웁니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>판을 한 번만 쓰고 버리므로 많이 달려 봐야 합니다. DQN은 같은 문제에서 수레 40대가 모두 150판 안에 다섯 판을 내리 10초 버텼는데, 여기서는 알맞은 크기로도 100대 가운데 절반이 그렇게 되는 데 {SIZES[USUAL].half}판이 걸렸습니다. 잘 세우던 수레가 다시 못 버티기도 합니다. 크기 0.1에서는 {SIZES[2].learned}대가 한 번은 다섯 판을 내리 10초 버텼지만, 400판 뒤에 막대를 세우고 있는 것은 {SIZES[2].up}대입니다.</p>
		<p>여기서는 막대가 곧 기울 각도 하나만 보게 하고 <M t={itex`\model{\theta}`} />도 일곱 개만 두었습니다. 보통은 신경망이 여러 숫자를 보고 확률을 내놓습니다. 길에 끝이 없고 한 판을 10초에서 끊는 것은 DQN 편과 같습니다. 그림은 실제의 절반 빠르기로 움직이고, ‘한 판’으로 보는 긴 판은 빨리 감습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1992년 윌리엄스가 확률로 움직이는 신경망을 보상만으로 학습시키는 알고리즘들을 정리해 발표했습니다. 그는 이 알고리즘들에 REINFORCE라는 이름을 붙였습니다. 결과의 일부는 1986년부터 1988년 사이에 낸 기술 보고서와 학회 논문에 먼저 실었다고 밝혔습니다.</p>
	{/snippet}
</Sim>

<style>
	.desk { display: grid; gap: 14px 24px; margin-bottom: 8px; }
	.desk > div { min-width: 0; }
	h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.5; margin: 0 0 4px; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); letter-spacing: 0; }
	h3 small.hand { color: var(--hand-ink); }
	.text { min-height: 34px; margin-block: -5px; padding: 0 4px; border: 0; background: none; font-size: 14px; font-weight: 500; color: var(--ink2); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.end { margin-left: auto; }
	.marks { display: flex; flex-wrap: wrap; gap: 0 12px; margin: 3px 0 0; padding: 0; list-style: none; font-size: 14px; line-height: 21px; color: var(--ink2); }
	.marks.off { visibility: hidden; }
	.marks li { display: flex; align-items: center; gap: 6px; }
	.marks i { width: 10px; height: 10px; border-radius: 50%; }
	.marks .dot { background: var(--ink2); }
	.marks .ring { border: 2px solid var(--ink2); }
	.marks .bar { width: 3px; height: 14px; border-radius: 0; background: var(--good); }
	.crew { margin-top: 6px; }
	.crew p { margin: 2px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.fates h3 { font-size: 15px; font-weight: 600; }
	.fates p { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.fates button { display: grid; grid-template-columns: 3em minmax(0, 1fr) 8.6em; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 0 4px; border: 0; background: none; text-align: left; cursor: pointer; font-size: 15px; font-variant-numeric: tabular-nums; }
	.fates button:hover { background: var(--paper2); }
	.fates button b { font-weight: 500; }
	.fates button.on b { font-weight: 700; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 4px; }
	.fates small { font-size: 14px; color: var(--ink2); }
	.row { display: flex; height: 16px; background: var(--rule); }
	.key { display: flex; gap: 4px 16px; margin: 0 0 4px; padding: 0; list-style: none; font-size: 14px; }
	.key li { display: flex; align-items: center; gap: 6px; }
	.key i { width: 14px; height: 12px; }
	i.up { background: var(--good); } i.rest { background: var(--rule2); } i.stuck { background: var(--ink); }
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	@media (min-width: 680px) { .desk { grid-template-columns: minmax(0, 0.74fr) minmax(0, 1fr); } }
</style>
