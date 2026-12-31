<script lang="ts">
	import { onDestroy } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Slider, Formula, M, Runner, alpha, fmt, itex, josa, mark, pct, screen, tex, text, type Scale } from '#kit';
	import { INSTRUCTOR, KARATE, KARATE_EDGES, KARATE_SIDES, KARATE_SOURCE, PRESIDENT } from '#data/karate.ts';
	import { clubName as name, neighbors, type Line } from '../../worlds/karate/graph';
	import Blend from '../../worlds/karate/Blend.svelte';
	import Club, { type Member, type Piece } from '../../worlds/karate/Club.svelte';
	import type { Tie } from '../../worlds/karate/Net.svelte';
	import { rewire } from '../louvain/algo';
	import { between, blend, CURVE, fit, Gcn, grade, overlap, SEED, STEPS, STOPS, SURE, tally, WIDTH } from './algo';

	const N = KARATE.length, SIDE = KARATE.map((m) => m.side), TONE = ['c1', 'c2'] as const, LAST = STOPS.length - 1;
	const HEADS = [INSTRUCTOR, PRESIDENT], CORNERS = [16, 25]; // 이름표를 단 사람. 17번과 26번은 서로 반대쪽 구석에 있다
	const FIRST = 16, NINE = 8; // 처음에 골라 두는 17번, 하나뿐인 틀린 사람 9번

	let stop = $state(0), known = $state.raw<readonly number[]>(HEADS), picked = $state(FIRST);
	let lines = $state.raw<readonly Line[]>(KARATE_EDGES), deal = $state(0); // deal: 친구의 상대를 몇 번째로 뒤섞은 연결망인지. 0이면 원래 동아리
	const layers = $derived(STOPS[stop]), near = $derived(neighbors(N, lines));
	/* 사범 편 이름표를 왼쪽에 둔다 */
	const order = (v: readonly number[]) => [...v].sort((a, b) => SIDE[a] - SIDE[b] || KARATE[a].x - KARATE[b].x);

	/* 배운 답. 층의 수, 이름표, 줄을 바꾸면 처음부터 다시 배운다. 한 화면에 5ms 씩 나누어 계산하고, 한 번 배운 것은 기억해 둔다 */
	interface Learned { p: number[]; votes: number[]; layers: number; known: readonly number[] }
	const read = (g: Gcn, k: readonly number[]): Learned => ({ p: g.answers(), votes: g.votes(), layers: g.layers, known: k });
	let net = fit(neighbors(N, KARATE_EDGES), 0, HEADS, SIDE, SEED);
	let got = $state.raw(read(net, HEADS));
	const kept = new Map<string, Learned>(), key = () => [layers, ...known, deal].join();
	function save() { got = read(net, known); kept.set(key(), got); }
	const learn: Runner = new Runner({
		rate: 60,
		step() {
			const t0 = performance.now();
			do net.step(); while (net.t < STEPS && performance.now() - t0 < 5);
			if (net.t >= STEPS) { save(); return false; }
		}
	});
	function relearn() {
		learn.pause();
		const old = kept.get(key());
		if (old) { got = old; return; }
		net = new Gcn(near, layers, known, SIDE, SEED); learn.restart();
	}
	onDestroy(() => learn.pause());

	/* 친구들의 숫자 조각이 줄을 따라 모인다. 층을 바꾸면 모두에게, 사람을 고르면 그 사람에게만 */
	const flow = new Tween(1, { easing: cubicInOut }); let every = $state(false);
	function gather(all: boolean) { every = all; flow.set(0, { duration: 0 }); flow.set(1, { duration: prefersReducedMotion.current || !layers ? 0 : 800 }); }

	const run: Runner = new Runner({
		rate: 0.6,
		step() {
			if (learn.playing && run.playing) return; // 재생할 때는 다 배울 때까지 기다린다
			stop++; relearn(); gather(true);
			run.rate = stop < 3 ? 0.55 : stop < 8 ? 0.8 : 0.5; // 처음과 끝은 천천히
			return stop < LAST;
		},
		reset() { known = HEADS; lines = KARATE_EDGES; deal = 0; picked = FIRST; stop = 0; run.rate = 0.6; relearn(); }
	});
	/* 손으로 바꾼 뒤에는 거기서부터 이어서 쌓는다 */
	function here() { run.pause(); run.count = stop; run.done = stop === LAST; relearn(); gather(true); }
	function open(o: { stop: number; known?: readonly number[]; picked?: number; mixed?: boolean }) {
		deal = o.mixed ? deal + 1 : 0; lines = o.mixed ? rewire(N, KARATE_EDGES, deal) : KARATE_EDGES;
		known = o.known ?? HEADS; picked = o.picked ?? FIRST; stop = o.stop; here();
	}
	function choose(i: number) { picked = i; gather(false); }
	function retag(k: number, to: number) { run.pause(); known = known.map((i, j) => (j === k ? to : i)); relearn(); }

	/* 누구의 숫자가 누구에게 얼마나 섞였나 */
	const mixed = $derived(blend(near, layers)), pair = $derived(order(known));
	const trio = $derived([pair[0], picked, pair[1]]);
	const shares = Tween.of(() => trio.flatMap((i) => mixed[i]), { duration: prefersReducedMotion.current ? 0 : 700, easing: cubicInOut });
	const alike = $derived(pair.map((i) => overlap(mixed[picked], mixed[i]))), tied = $derived(overlap(mixed[pair[0]], mixed[pair[1]]));

	/* 답과 성적 */
	const shown = Tween.of(() => got.p, { duration: prefersReducedMotion.current ? 0 : 500 });
	const marks = $derived(grade(got.p, SIDE, got.known)), T = $derived(tally(got.p, SIDE, got.known));
	const wrong = $derived(marks.flatMap((v, i) => (v === -1 ? [i] : []))), blank = $derived(marks.flatMap((v, i) => (v === 0 ? [i] : [])));
	/* 모름인 사람 가운데 이름표를 단 두 사람과 겹치는 숫자가 하나도 없는 사람과, 겹치지만 반반에 가까운 사람 */
	const aside = $derived(blank.filter((i) => !pair.some((j) => overlap(mixed[i], mixed[j]) > 0))), unsure = $derived(blank.filter((i) => !aside.includes(i)));
	const says = (v: number) => (Math.max(v, 1 - v) < SURE ? '모름' : KARATE_SIDES[+(v > 0.5)]);
	const mine = $derived(got.p[picked]), friends = $derived(near[picked].length), taught = $derived(got.known.includes(picked));
	const list = (v: readonly number[]) => (v.length === 2 ? `${josa(name(v[0]), '과')} ${name(v[1])}` : v.map(name).join(', '));

	const people = $derived<Member[]>(KARATE.map((m, i) => {
		const v = shown.current[i];
		return { x: m.x, y: m.y, tone: TONE[+(v > 0.5)], depth: Math.min(1, Math.abs(v - 0.5) * 2), mark: SIDE[i] ? 'square' : 'dot', miss: marks[i] === -1, name: i === picked || (wrong.length < 4 && wrong.includes(i)) ? name(i) : undefined, say: `${name(i)}, 실제로 ${KARATE_SIDES[SIDE[i]]}, 모델의 답 ${says(got.p[i])}${known.includes(i) ? ', 이름표를 단 사람' : ''}` };
	}));
	const pieces = $derived<Piece[]>([...(every ? lines.flatMap(([a, b]): Piece[] => [{ a, b, r: 2.6, tone: 'ink3' }, { a: b, b: a, r: 2.6, tone: 'ink3' }]) : []), ...near[picked].map((j) => ({ a: j, b: picked, r: 6 }))]);
	const ties = $derived<Tie[]>([...lines].sort((p, q) => +p.includes(picked) - +q.includes(picked)).map(([a, b]) => (a === picked || b === picked ? { a, b, width: 2.4, tone: 'ink2' } : { a, b, width: 1.2, tone: 'rule2' })));

	/* 식에 넣을 셈: 마지막 층에서 고른 사람에게 온 점수. 몇 개 안 될 때는 보이는 숫자끼리 더해 맞아떨어지게 한다 */
	const senders = $derived([picked, ...(got.layers ? near[picked] : [])]), few = $derived(senders.length <= 6);
	const cut = (v: number) => Math.round(v * 100) / 100;
	const sum = $derived(few ? senders.reduce((s, i) => s + cut(got.votes[i]), 0) : cut(senders.reduce((s, i) => s + got.votes[i], 0)));

	function drawCurve(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, row = CURVE.rows, x = s.x(got.layers), y = s.y(T.right), far = got.layers > 26;
		g.fillStyle = alpha(c.ink3, 0.22); g.beginPath(); row.forEach((r) => g.lineTo(s.x(r[0]), s.y(r[2]))); [...row].reverse().forEach((r) => g.lineTo(s.x(r[0]), s.y(r[3]))); g.fill();
		g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(s.x(0), s.y(16)); g.lineTo(s.r, s.y(16)); g.stroke(); g.setLineDash([]);
		text(g, '동전을 던져 정하면 16명', s.x(2), s.y(16) + 13, c.ink2, { size: 13, halo: c.paper });
		g.strokeStyle = c.ink2; g.lineWidth = 2.2; g.lineJoin = 'round'; g.beginPath(); row.forEach((r) => g.lineTo(s.x(r[0]), s.y(r[1]))); g.stroke();
		mark(g, x, y, 6.5, c.model, c.paper);
		const near0 = got.layers < 3, [dx, dy] = !got.layers ? [15, -10] : [far ? 7 : near0 ? -4 : 0, -16]; // 0층에서는 가파른 선을 비켜 적는다
		text(g, `지금 ${T.right}명`, x + dx, y + dy, c.ink, { size: 13, weight: 650, align: far ? 'right' : near0 ? 'left' : 'center', halo: c.paper });
	}
</script>

<Sim
	data={KARATE_SOURCE}
	pre="식 옆의 그래프(층 수마다 {CURVE.runs}번씩 배운 결과)와 그 아래에 적은 횟수, 첫째 식에 적은 평균 {fmt(CURVE.ours, 1)}명과 {fmt(CURVE.paper, 1)}명"
	change={{ from: 'node2vec', text: '편을 모르는 채 자리만 정하는 대신, 두 사람의 편을 알려 주고 이웃의 숫자를 섞어 나머지의 편을 맞힙니다.' }}
	legend={[
		{ tone: 'c1', text: '사범 편' }, { tone: 'c2', text: '회장 편', mark: 'square' }, { tone: 'ink3', text: '모름', mark: 'ring' },
		{ tone: 'hand', text: '고른 사람', mark: 'ring' },
		...(wrong.length ? [{ tone: 'err', text: '틀린 사람', mark: 'ring' }] as const : [])
	]}
	predict={{
		ask: '층 하나를 지날 때마다 모두가 자기와 친구들의 숫자를 섞어 평균 냅니다. 층이 두 개일 때 32명 가운데 31명을 맞혔습니다. 층을 32개까지 쌓으면 어떻게 될까요?',
		options: ['더 멀리까지 섞으니 32명을 다 맞힌다', '두 개일 때와 비슷하다', '한 명도 맞히지 못한다'],
		answer: 2,
		because: '섞을 때마다 서로 닮아 갑니다. 32번 섞고 나면 사범에게 섞인 숫자와 회장에게 섞인 숫자가 98% 겹칩니다. 이름표를 단 두 사람조차 구별되지 않아서, 모델은 모두에게 50%라고 답합니다.',
		check: '‘층 쌓기’를 누르고 끝까지 지켜보세요.'
	}}
	tries={[
		{ title: '층을 32개까지 쌓기', look: '색이 모두 빠져 32명이 모름이 됩니다. 그림 아래쪽의 작은 지도 셋도 거의 같아집니다. 누구를 골라도 거의 같은 숫자가 섞여 있으니 구별할 길이 없습니다.', run: () => open({ stop: LAST }) },
		{ title: '구석의 두 사람에게 이름표 달기', look: '이름표를 17번과 26번에게 옮기고 층은 하나만 두었습니다. 이름표에서 두 걸음보다 먼 19명은 겹치는 숫자가 하나도 없어 빈칸으로 남습니다. ‘더 쌓기’를 눌러 층을 2개로 늘리면 28명까지 맞힙니다.', run: () => open({ stop: 1, known: CORNERS, picked: 9 }) },
		{ title: '하나뿐인 틀린 사람 보기', look: '9번은 친구 다섯 명 가운데 세 명이 회장 편입니다. 섞인 숫자도 회장과 더 많이 겹쳐서 모델은 회장 편이라고 답합니다. 실제로는 사범 편으로 갔습니다. 누구와 어울렸는지만 보아서는 맞히기 어려운 사람입니다.', run: () => open({ stop: 2, picked: NINE }) },
		{ title: '친구의 상대를 뒤섞기', look: '누를 때마다 친구 수는 그대로 두고 상대만 새로 뒤섞습니다. 다른 편끼리 이은 줄이 크게 늘자 맞히는 사람이 절반 안팎으로 떨어집니다. 모델은 그런 줄 모르고 진한 색으로 틀린 답을 냅니다.', run: () => open({ stop: 2, mixed: true }) }
	]}
>
	{#snippet intro()}
		<p>나중에 둘로 갈라진 가라테 동아리입니다. 사범과 회장에게만 편을 적은 이름표를 달아 주고, 저마다 지닌 숫자를 친구끼리 섞어 나머지의 편을 맞힙니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="top">
			<div>
				<p class="head">동아리 <span>색은 모델의 답, 모양은 실제로 간 편</span></p>
				<Club {people} {ties} {picked} {pieces} u={flow.current} labels={known.map((i) => ({ who: i, name: name(i), text: KARATE_SIDES[SIDE[i]], tone: TONE[SIDE[i]] }))} onpick={choose} ontag={retag} maxHeight={screen.wide ? 356 : 250}
					label="가라테 동아리 34명과 친구 사이를 이은 줄. 색이 모델의 답이고 모양이 실제로 간 편" />
			</div>
			<div class="side">
				<div>
					<p class="head">이름표가 없는 32명 <span>한 칸이 한 사람</span></p>
					<div class="cells" role="img" aria-label="맞힘 {T.right}명, 틀림 {T.wrong}명, 모름 {T.blank}명">{#each { length: N - 2 } as _, k (k)}<i class={k < T.right ? 'ok' : k < T.right + T.wrong ? 'bad' : ''}></i>{/each}</div>
					<p class="count"><span><i class="ok"></i>맞힘 <b class="num">{T.right}</b></span><span><i class="bad"></i>틀림 <b class="num">{T.wrong}</b></span><span><i></i>모름 <b class="num">{T.blank}</b></span></p>
					<p class="note">확률이 {pct(SURE)}에 못 미치면 모름으로 셉니다.</p>
				</div>
				<div>
					<p class="head">{name(picked)} <span>고른 사람</span></p>
					<div class="odds" role="img" aria-label="모델이 본 확률: 사범 편 {pct(1 - mine)}, 회장 편 {pct(mine)}"><i style:width="{100 * (1 - mine)}%"></i></div>
					<p class="ends"><span>사범 편 <b class="num">{pct(1 - mine)}</b></span><span>회장 편 <b class="num">{pct(mine)}</b></span></p>
					<p class="note two">{layers ? `층마다 자기와 친구 ${friends}명의 숫자를 ${friends + 1}분의 1씩 섞습니다.` : '층이 없어 아직 아무와도 섞지 않았습니다.'}</p>
				</div>
				<p class="note tip">사람을 누르면 그 사람에게 섞인 숫자를 아래에 보입니다. 주황 이름표를 다른 사람에게 끌면 그 사람의 편을 대신 알려 줍니다.</p>
			</div>
		</div>
		<div class="mix">
			<p class="head">누구의 숫자가 섞였나 <span>원이 클수록 많이 섞인 사람</span></p>
			<div class="maps">
				{#each trio as who, j (j)}
					{#if j}
						{const k = $derived(j - 1)}
						<div class={['link', { back: k === 1 }]}><p>{josa(name(pair[k]), '과')} 겹침 <b class="num">{pct(alike[k])}</b></p><span><i style:width="{100 * alike[k]}%" style:--k="var(--{TONE[SIDE[pair[k]]]})"></i></span></div>
					{/if}
					<div class="map">
						<Blend share={shares.current.slice(j * N, j * N + N)} {who} {lines} tone={j === 1 ? 'ink3' : TONE[SIDE[who]]} ring={j === 1 ? 'hand' : 'ink'} maxHeight={screen.wide ? 152 : 96} label="{name(who)}에게 섞인 숫자. {j === 1 ? `${name(pair[0])}의 것과 ${pct(alike[0])}, ${name(pair[1])}의 것과 ${pct(alike[1])} 겹친다` : '이름표를 단 사람'}" />
						<p class="who"><b>{name(who)}</b><span>{j === 1 ? '고른 사람' : KARATE_SIDES[SIDE[who]]}</span></p>
					</div>
				{/each}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="층 쌓기" step="더 쌓기" always />
		<Slider label="층의 수" bind:value={stop} min={0} max={LAST} f={(v) => `${STOPS[v]}개`} ends={['섞지 않기', '32번 섞기']} onchange={here} />
	{/snippet}

	{#snippet now()}
		{const two = $derived(list(pair))}{const real = $derived(KARATE_SIDES[SIDE[picked]])}
		{#if learn.playing}
			<p>층이 {layers}개인 신경망이 처음부터 배우고 있습니다. 이름표를 단 {two}의 답에 맞도록 숫자를 조금씩 고칩니다.</p>
		{:else if SIDE[pair[0]] === SIDE[pair[1]]}
			<p>이름표 두 개가 모두 {KARATE_SIDES[SIDE[pair[0]]]}입니다. 다른 편이 있다는 것을 배울 길이 없어서, 모델은 모두에게 {KARATE_SIDES[SIDE[pair[0]]]}이라고 답합니다.</p>
			<p>32명 가운데 {T.right}명이 맞았습니다.</p>
		{:else if !layers}
			<p>층이 없으면 친구를 보지 않습니다. 이름표를 단 {two}의 답만 외우고, 나머지 32명에게는 모두 반반이라고 답합니다.</p>
		{:else if T.blank === N - 2}
			<p>{layers}번 섞고 나니 {two}에게 섞인 숫자가 <b class="num">{pct(tied)}</b> 겹칩니다. 모델은 이름표를 단 두 사람에게조차 {pct(got.p[pair[0]])}라고 답합니다.</p>
			<p>32명 모두 모름입니다.</p>
		{:else}
			{#if deal}<p>친구 수는 그대로인데 서로 다른 편을 잇는 줄이 {between(KARATE_EDGES, SIDE)}개에서 {between(lines, SIDE)}개로 늘었습니다. 32명 가운데 <b class="num">{T.right}</b>명을 맞혔습니다.{T.right > 9 && T.right < 23 ? ' 동전을 던져 정하는 것과 비슷합니다.' : ''}</p>
			{:else}<p>32명 가운데 <b class="num">{T.right}</b>명을 맞혔습니다.{#if wrong.length}{' '}{wrong.length < 4 ? josa(list(wrong), '은') : `${wrong.length}명은`} 틀렸습니다.{/if}{#if aside.length}{' '}이름표를 단 두 사람과 겹치는 숫자가 하나도 없는 {aside.length}명은 모름입니다.{/if}{#if unsure.length}{' '}{#if aside.length}{unsure.length < 4 ? list(unsure) : `${unsure.length}명`}도 반반에 가까워 모름입니다.{:else}{josa(unsure.length < 4 ? list(unsure) : `${unsure.length}명`, '은')} 모름입니다.{/if}{/if}</p>{/if}
			{#if taught}<p>{josa(name(picked), '은')} 이름표를 단 사람이라, 배울 때 답을 보았습니다.</p>
			{:else}<p>{name(picked)}에게 섞인 숫자는 {name(pair[0])}의 것과 <b class="num">{pct(alike[0])}</b>, {name(pair[1])}의 것과 <b class="num">{pct(alike[1])}</b> 겹칩니다. 모델의 답은 {says(mine) === '모름' ? `모름이고, 실제로는 ${real}입니다.` : says(mine) === real ? `${real}이고, 실제로도 그렇습니다.` : `${says(mine)}이지만, 실제로는 ${real}입니다.`}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>사람마다 숫자를 {WIDTH}개씩 지니고 시작합니다. 층 하나를 지날 때마다 모두가 한꺼번에 자기와 친구들의 숫자를 모아 평균 내고, 배운 수를 곱해 새 숫자로 삼습니다. 층이 하나면 친구의 숫자가, 둘이면 친구의 친구가 지녔던 숫자까지 섞여 들어옵니다. 마지막 층은 숫자를 두 편의 점수로 바꿉니다. 그림 아래쪽의 작은 지도 셋은 배운 수를 곱하는 일은 빼고 평균 내기만 되풀이했을 때, 누구의 숫자가 얼마나 섞여 드는지를 보입니다.</p>
		<p>배울 때는 이름표를 단 두 사람의 답만 봅니다. 두 답이 맞아 가도록 숫자를 {STEPS}번 고칩니다. 사범의 답에 맞추려고 고친 것은 사범에게 섞여 드는 사람들의 숫자이기도 합니다. 그래서 그 숫자가 많이 섞인 사람은 이름표가 없어도 사범 편이라는 답을 받습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{h_i'}=\mathrm{ReLU}\Bigl(\,\frac{1}{k_i+1}\sum_{j}\model{h_j}\,W+b\Bigr)`} say="i의 새 숫자는, 자기와 친구들의 숫자를 모두 더해 친구 수 더하기 1로 나누고 W를 곱하고 b를 더한 다음 ReLU에 넣은 것">
			<M t={itex`\model{h_i}`} />는 <M t={itex`i`} />가 지닌 숫자 {WIDTH}개, <M t={itex`k_i`} />는 친구 수입니다. <M t={itex`j`} />가 <M t={itex`i`} /> 자신과 친구들을 차례로 가리키니, 모두 더해 <M t={itex`k_i+1`} />로 나누면 평균이 됩니다. 여기에 배운 수 <M t={itex`W`} />를 곱하고 <M t={itex`b`} />를 더합니다. 둘은 층마다 따로 있고, 한 층에서는 모든 사람이 같은 것을 씁니다. ReLU는 0보다 작은 수를 0으로 바꾸는 함수이고 마지막 층에서는 쓰지 않습니다.
			<br />논문의 식은 친구가 많은 이웃의 몫을 조금 더 줄입니다. 여기서는 알아보기 쉽게 똑같이 나눴습니다. 층이 두 개일 때 맞힌 사람은 평균 {fmt(CURVE.ours, 1)}명으로, 논문의 식을 쓴 {fmt(CURVE.paper, 1)}명과 거의 같았습니다.
		</Formula>
		<Formula html={tex`z=\frac{\live{s}{0.00}}{\live{k}{1}}=\live{z}{0.00},\qquad P(\text{회장 편})=\frac{1}{1+e^{-z}}=\model{\live{p}{0.50}}`} live={{ s: fmt(sum, 2), k: String(senders.length), z: fmt(sum / senders.length, 2), p: fmt(mine, 2) }} say="점수 z는 자기와 친구들이 보낸 점수의 합을 사람 수로 나눈 것이고, 회장 편일 확률은 1 나누기 1 더하기 e의 마이너스 z 제곱">
			마지막 층에서 {name(picked)}의 답을 구한 계산입니다. 점수 <M t={itex`z`} />가 0보다 크면 회장 편, 작으면 사범 편 쪽입니다. {#if !got.layers}층이 없으니 자기 점수만 씁니다.{:else if few}{#each senders as i, k (i)}{k ? ', ' : ''}{name(i)} {fmt(got.votes[i], 2)}{/each}{josa(fmt(got.votes[senders[senders.length - 1]], 2), '을').slice(-1)} 더해 {josa(senders.length, '으로')} 나눕니다.{:else}자기와 친구 {friends}명이 보낸 점수를 모두 더해 {josa(senders.length, '으로')} 나눕니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[-0.9, 32.6]} y={[0, 36]} xticks={[0, 4, 8, 16, 24, 32]} yticks={[0, 8, 16, 24, 32]} fy={(v) => `${v}명`} xlabel="층의 수" ylabel="맞힌 사람" aspect={1.5} maxHeight={300} label="층의 수에 따라 맞힌 사람의 수. 16층까지는 30명 안팎이고 24층부터는 거의 0명" draw={drawCurve} />
		<p class="note">층 수마다 처음 숫자를 바꾸어 {CURVE.runs}번씩 배운 결과입니다. 선은 평균, 띠는 가운데 80번이 든 범위입니다. 같은 32층이라도 친구와 섞지 않은 신경망은 {CURVE.runs}번 가운데 {CURVE.apart}번 사범과 회장을 구별했습니다. 구별을 지운 것은 층의 깊이보다 섞기입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>이웃끼리 닮았다고 보고 섞는 방법입니다. 서로 다른 사람끼리 이어진 연결망에서는 섞을수록 엉뚱한 숫자가 들어와 방해가 되기도 합니다.</p>
		<p>층을 깊이 쌓기도 어려워서, 논문을 쓴 두 사람은 앞 층의 숫자를 그대로 더해 주는 지름길이 없으면 7층보다 깊은 것은 배우기 어려워질 수 있다고 적었습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2016년 키프와 벨링이 일부에만 답이 붙은 연결망에서 나머지 점의 답을 맞히려고 발표했습니다. 같은 해 데페라르와 동료들이 먼저 낸 그래프 합성곱을 더 간단한 식으로 줄여, 점이 많은 연결망에서도 쓸 수 있게 했습니다. 두 사람은 이 가라테 동아리도 본보기로 들어, 무리마다 한 사람의 답만 알려 주어도 무리들이 갈라지는 것을 보였습니다.</p>
	{/snippet}
</Sim>

<style>
	.top { display: grid; grid-template-columns: minmax(0, 1fr) 268px; gap: 12px 24px; align-items: start; }
	.side { display: grid; gap: 18px; }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; font-size: 15px; font-weight: 650; }
	.head span { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.two { min-height: 3em; }
	.cells { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; }
	.cells i { height: 18px; border: 1px solid var(--rule2); transition: background 0.4s; }
	.cells .ok, .count .ok { background: var(--model); border-color: var(--model); }
	.cells .bad, .count .bad { background: var(--err); border-color: var(--err); }
	.count { display: flex; gap: 16px; margin: 7px 0 0; font-size: 14px; }
	.count i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border: 1px solid var(--rule2); }
	.count b { font-size: 16px; }
	.odds { height: 16px; background: var(--c2); }
	.odds i { display: block; height: 100%; background: var(--c1); border-right: 2px solid var(--paper); transition: width 0.5s; }
	.ends { display: flex; justify-content: space-between; margin: 3px 0 5px; font-size: 14px; }
	.mix { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule); }
	.maps { display: grid; grid-template-columns: minmax(0, 1fr) 124px minmax(0, 1fr) 124px minmax(0, 1fr); gap: 0 8px; align-items: center; }
	.who { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 7px; margin: 2px 0 0; font-size: 14px; line-height: 1.4; }
	.who span { color: var(--ink2); }
	.link p { margin: 0 0 5px; font-size: 14px; text-align: center; white-space: nowrap; }
	.link span { display: block; height: 14px; background: var(--rule); }
	.link i { display: block; height: 100%; background: var(--k); transition: width 0.7s; }
	.back i { margin-left: auto; }
	@media (max-width: 760px) {
		.top { grid-template-columns: minmax(0, 1fr); }
		.side { gap: 14px; }
		.two { min-height: 0; }
		.cells { grid-template-columns: repeat(16, 1fr); }
		.maps { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px 6px; }
		.map { grid-column: span 2; }
		.link { grid-column: span 3; order: 1; }
		.link p { text-align: left; }
		.back p { text-align: right; }
	}
	@media (prefers-reduced-motion: reduce) { .cells i, .odds i, .link i { transition: none; } }
</style>
