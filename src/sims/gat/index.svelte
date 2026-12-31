<script lang="ts">
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Choice, Formula, M, Runner, auto, fmt, itex, josa, mark, pct, screen, tex, text, type Scale } from '#kit';
	import { INSTRUCTOR, KARATE, KARATE_EDGES, KARATE_SIDES, KARATE_SOURCE, PRESIDENT } from '#data/karate.ts';
	import { clubName as name, neighbors } from '../../worlds/karate/graph';
	import Club, { type Member, type Piece } from '../../worlds/karate/Club.svelte';
	import type { Tie } from '../../worlds/karate/Net.svelte';
	import { grade, SURE, tally } from '../gcn/algo';
	import { FIRST, Gat, hear, leaky, learn, RUNS, STEPS, WIDTH, type Heard, type Read } from './algo';

	type Way = 'even' | 'pick';
	const WAYS = [{ value: 'even', label: '같은 비율 (GCN)' }, { value: 'pick', label: '어텐션 (GAT)' }] as const;
	const N = KARATE.length, SIDE = KARATE.map((m) => m.side), TONE = ['c1', 'c2'] as const, NEAR = neighbors(N, KARATE_EDGES), HEADS = [INSTRUCTOR, PRESIDENT];
	const BOTH = NEAR[INSTRUCTOR].filter((i) => NEAR[PRESIDENT].includes(i)); // 사범과 회장 둘 다의 친구: 9번, 14번, 20번, 32번
	const TURN = 1, CALM = 23; // 한 사람의 말을 막으면 답이 뒤집히는 2번, 누구의 말을 막아도 그대로인 24번

	/* 이웃을 같은 비율로 섞는 신경망과 어텐션으로 섞는 신경망을 같은 처음 숫자로 나란히 배운다. 쪽을 열면 씨앗 FIRST 로 다 배운 모습부터 보인다 */
	const fresh = (s: number): Record<Way, Gat> => ({ even: new Gat(NEAR, HEADS, SIDE, s, false), pick: new Gat(NEAR, HEADS, SIDE, s) });
	const read = (g: Record<Way, Gat>): Record<Way, Read> => ({ even: g.even.read(), pick: g.pick.read() });
	const START: Record<Way, Read> = { even: learn(NEAR, HEADS, SIDE, FIRST, false), pick: learn(NEAR, HEADS, SIDE, FIRST) };
	let nets = fresh(FIRST), seed = FIRST, deal = 0;
	let got = $state.raw(START), t = $state(STEPS), before = $state.raw<Read | null>(null); // before: 처음 숫자를 바꾸기 전의 신경망
	let way = $state<Way>('pick'), picked = $state(TURN), shut = $state.raw<readonly number[]>([]);

	/* 친구들의 말이 조각이 되어 줄을 따라 온다 */
	const flow = new Tween(1, { easing: cubicInOut });
	function gather() { flow.set(0, { duration: 0 }); flow.set(1, { duration: prefersReducedMotion.current ? 0 : 900 }); }

	const run: Runner = new Runner({
		rate: 1.2,
		step() {
			if (t >= STEPS) { nets = fresh(seed); t = 0; run.rate = 1.2; gather(); } // 모두 똑같이 듣는 처음 모습을 잠깐 보인다
			else { nets.even.step(); nets.pick.step(); t++; run.rate = t < 60 ? 24 : 70; } // 몫은 거의 다 60번 안쪽에서 갈라진다
			got = read(nets);
			if (t >= STEPS) { run.pause(); run.count = -1; } // 다 배운 뒤에도 단추는 ‘처음부터 학습’으로 남는다
		},
		reset: () => open()
	});
	function open(o: { way?: Way; picked?: number; shut?: readonly number[] } = {}) {
		run.pause(); run.count = 0; seed = FIRST; deal = 0; before = null; got = START; t = STEPS;
		way = o.way ?? 'pick'; picked = o.picked ?? TURN; shut = o.shut ?? []; gather();
	}
	/** 처음 숫자만 새로 뽑아 다시 배운다 */
	function relearn() {
		run.pause(); run.count = 0; if (t >= STEPS) before = got.pick;
		seed = 2 + ++deal; t = STEPS; way = 'pick'; picked = CALM; shut = []; run.play();
	}
	function choose(i: number) { picked = i; shut = []; gather(); }
	function toggle(j: number) { shut = shut.includes(j) ? shut.filter((k) => k !== j) : [...shut, j]; gather(); }

	/* 저마다 누구의 말을 얼마나 듣고 어떤 답을 얻는가. 막은 말은 고른 사람에게만 막힌다 */
	const all = $derived<Record<Way, Heard[]>>({ even: KARATE.map((_, i) => hear(got.even, NEAR, i, i === picked ? shut : [])), pick: KARATE.map((_, i) => hear(got.pick, NEAR, i, i === picked ? shut : [])) });
	const P = $derived({ even: all.even.map((h) => h.p), pick: all.pick.map((h) => h.p) });
	const T = $derived({ even: tally(P.even, SIDE, HEADS), pick: tally(P.pick, SIDE, HEADS) });
	const marks = $derived(grade(P[way], SIDE, HEADS)), wrong = $derived(marks.flatMap((v, i) => (v === -1 ? [i] : [])));
	const me = $derived(all[way][picked]), whole = $derived(hear(got[way], NEAR, picked)), K = $derived(me.who.length), word = $derived(got[way].word); // whole: 아무도 막지 않았을 때
	const loudest = (h: Heard) => h.who.reduce((b, j, k) => (k && h.share[k] > b.share ? { who: j, share: h.share[k] } : b), { who: h.who[1], share: h.share[1] });
	const loud = $derived(loudest(whole)), quiet = $derived(whole.who.reduce((s, j, k) => (BOTH.includes(j) ? s + whole.share[k] : s), 0));

	/* 앞의 N개는 고른 사람이 저마다에게서 듣는 몫, 뒤의 N개는 저마다 회장 편일 확률. 서서히 옮기되 배우는 동안에는 바로 따라간다 */
	const aim = $derived([...KARATE.map((_, j) => me.share[me.who.indexOf(j)] ?? 0), ...P[way]]);
	const shown = Tween.of(() => aim, { duration: () => (prefersReducedMotion.current || (run.playing && t > 0) ? 1 : 450), easing: cubicInOut });

	/* 하는 말 v 가 보태는 편. 거의 0이면 회색, 약하면 연한 색 */
	const tone = (v: number) => (Math.abs(v) < 0.5 ? 'ink3' : TONE[+(v > 0)]), faint = (v: number) => Math.abs(v) < 4;
	const side = (p: number) => (Math.max(p, 1 - p) < SURE ? '모름' : KARATE_SIDES[+(p > 0.5)]), sure = (p: number) => pct(Math.max(p, 1 - p)), told = (p: number) => (side(p) === '모름' ? '모름' : `${side(p)} ${sure(p)}`);
	/* 친구가 많으면 크게 듣는 셋과, 사범과 회장 둘 다의 친구 넷만 이름을 적는다 */
	const named = $derived.by(() => { if (K <= 11) return new Set(me.who); const h = hear(got.pick, NEAR, picked), top = h.who.slice(1).sort((a, b) => h.share[h.who.indexOf(b)] - h.share[h.who.indexOf(a)]).slice(0, 3); return new Set([picked, ...top, ...(HEADS.includes(picked) ? BOTH : [])]); });

	const people = $derived<Member[]>(KARATE.map((m, i) => {
		const v = shown.current[N + i];
		return { x: m.x, y: m.y, tone: TONE[+(v > 0.5)], depth: Math.min(1, Math.abs(v - 0.5) * 2), mark: SIDE[i] ? 'square' : 'dot', miss: marks[i] === -1, name: named.has(i) ? name(i) : undefined, say: `${name(i)}, 실제로 ${KARATE_SIDES[SIDE[i]]}, 모델의 답 ${side(P[way][i])}${HEADS.includes(i) ? ', 편을 알려 준 사람' : ''}` };
	}));
	const labels = HEADS.map((i) => ({ who: i, name: name(i), text: KARATE_SIDES[SIDE[i]], tone: TONE[SIDE[i]] }));
	/* 줄의 굵기는 몫에 맞춘다. 똑같이 나누면 누구를 골라도 같은 굵기가 되도록 듣는 사람 수를 곱한다 */
	const ties = $derived<Tie[]>([
		...KARATE_EDGES.filter((l) => !l.includes(picked)).map(([a, b]): Tie => ({ a, b, width: 1.2, tone: 'rule2', tap: false })),
		...NEAR[picked].toSorted((i, j) => shown.current[j] - shown.current[i]).map((j): Tie => shut.includes(j) ? { a: j, b: picked, width: 1.5, tone: 'ink3', dash: true, cross: true, tap: true } : { a: j, b: picked, width: Math.max(1, (screen.wide ? 2.6 : 1.7) * K * shown.current[j]), tone: tone(word[j]), soft: faint(word[j]), tap: true, tuck: true })
	]);
	const pieces = $derived<Piece[]>(me.who.flatMap((j, k) => (k && me.share[k] ? [{ a: j, b: picked, r: Math.max(2, 4.6 * Math.sqrt(K * me.share[k])), tone: tone(word[j]) }] : [])));
	/* 막대 길이의 기준. 막거나 풀어도 바뀌지 않는다 */
	const full = $derived(Math.max(Math.min(1, 7 / K), ...whole.share, ...me.share)), tall = $derived(screen.wide ? Math.min(30, 340 / K) : Math.max(30, Math.min(40, 400 / K)));

	/* 식 아래의 표. 일곱 명이 넘으면 크게 듣는 다섯 명만 적고 나머지는 한 줄로 모은다 */
	const sheet = $derived.by(() => {
		const rows = me.who.map((j, k) => ({ j, s: me.e[k], x: me.e[k] === -Infinity ? 0 : Math.exp(me.e[k]), a: me.share[k], v: word[j] })), top = K <= 7 ? rows : rows.toSorted((p, q) => q.a - p.a).slice(0, 5), rest = rows.filter((r) => !top.includes(r));
		return { top, rest: rest.length, x: rest.reduce((s, r) => s + r.x, 0), a: rest.reduce((s, r) => s + r.a, 0), z: rest.reduce((s, r) => s + r.a * r.v, 0), sum: rows.reduce((s, r) => s + r.x, 0) };
	});
	/** 식에 숫자를 넣어 보일 이웃: 막지 않은 친구 가운데 가장 크게 듣는 사람. 모두 막았으면 자기 자신 */
	const shows = $derived.by(() => { const b = loudest(me), j = b.share ? b.who : picked; return { j, s: me.e[me.who.indexOf(j)], a: me.share[me.who.indexOf(j)] }; });

	/** 모델의 답과 실제. again: 처음 숫자를 바꾸기 전과 답이 같을 때 */
	function verdict(p: number, again = false): string {
		const real = KARATE_SIDES[SIDE[picked]];
		if (HEADS.includes(picked)) return `모델의 답은 ${side(p) === '모름' ? '모름' : `${side(p)}(${sure(p)})`}으로, 알려 준 답과 ${side(p) === real ? '같습니다' : '다릅니다'}.`;
		return side(p) === '모름' ? `모델의 답은 반반에 가까운 모름이고, 실제로는 ${real}입니다.` : side(p) === real ? `모델의 답은 ${again ? '이번에도 ' : ''}${real}(${sure(p)})이고, 실제로도 그렇습니다.` : `모델의 답은 ${again ? '이번에도 ' : ''}${side(p)}(${sure(p)})이지만, 실제로는 ${real}입니다.`;
	}

	const X = [-4.6, 5.8] as [number, number];
	function drawScores(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, r = got.pick, line = (i: number) => { g.beginPath(); g.moveTo(s.x(X[0]), s.y(leaky(r.ear[i] + X[0]))); g.lineTo(s.x(-r.ear[i]), s.y(0)); g.lineTo(s.x(X[1]), s.y(leaky(r.ear[i] + X[1]))); g.stroke(); };
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip(); g.lineJoin = 'round';
		g.strokeStyle = c.rule2; g.lineWidth = 1; KARATE.forEach((_, i) => { if (i !== picked) line(i); });
		g.strokeStyle = c.model; g.lineWidth = 2.4; line(picked); g.restore();
		const at = (j: number) => [s.x(r.voice[j]), s.y(leaky(r.ear[picked] + r.voice[j]))] as const, row = [picked, ...NEAR[picked]].filter((j) => !shut.includes(j)).sort((a, b) => r.voice[a] - r.voice[b]);
		for (const j of shut) mark(g, ...at(j), 4, c.paper, c.ink3, SIDE[j] ? 'square' : 'dot'); // 막은 사람은 빈 점
		for (const j of row) mark(g, ...at(j), 5, c.ink, c.paper, SIDE[j] ? 'square' : 'dot');
		const [a, b] = [row[0], row[row.length - 1]], [ax, ay] = at(a), [bx, by] = at(b);
		text(g, name(b), bx - 10, by - 5, c.ink, { size: 13, weight: 650, align: 'right', halo: c.paper });
		if (bx - ax > 24) text(g, name(a), ax, ay + 17, c.ink, { size: 13, weight: 650, align: 'center', halo: c.paper });
	}
</script>

<Sim
	data={KARATE_SOURCE}
	pre="‘한계’에 적은 평균 {fmt(RUNS.even, 1)}명과 {fmt(RUNS.pick, 1)}명, {RUNS.more.known}명의 답을 알려 주었을 때의 성적, ‘먼저 예상하기’의 답에 적은 {RUNS.quiet}번(모두 처음 숫자를 바꾸어 {RUNS.runs}번씩 학습한 결과)"
	change={{ from: 'gcn', text: '이웃의 숫자를 정해진 몫으로 섞는 대신, 이웃이 지닌 숫자를 보고 누구를 얼마나 섞을지 스스로 정합니다.' }}
	legend={[
		{ tone: 'c1', text: '사범 편' }, { tone: 'c2', text: '회장 편', mark: 'square' }, ...(T[way].blank ? [{ tone: 'ink3', text: '모름', mark: 'ring' }] as const : []),
		{ tone: 'hand', text: '고른 사람', mark: 'ring' },
		...(wrong.length ? [{ tone: 'err', text: '틀린 사람', mark: 'ring' }] as const : [])
	]}
	predict={{
		ask: '모델에게 알려 준 것은 사범과 회장이 어느 편인지뿐입니다. 사범이 친구 16명의 말을 듣습니다. 모델은 누구의 말을 가장 작게 듣도록 배웠을까요?',
		options: ['사범 말고는 친구가 거의 없는 사람', '회장과도 친한 사람', '모두의 말을 똑같이 듣는다'],
		answer: 1,
		because: `한 사람이 하는 말은 누가 듣든 같습니다. 회장과도 친한 사람의 말은 사범의 답과 회장의 답에 함께 쓰여서, 어느 쪽에도 다른 친구의 말만큼 보탬이 되지 못합니다. 그래서 학습하는 동안 몫이 줄어듭니다. 처음 숫자를 바꾸어 ${RUNS.runs}번 학습했을 때도 ${RUNS.quiet}번은 이 사람들의 몫이 다른 친구들보다 평균으로 작았습니다.`,
		check: '그림에서 사범을 누르고 가장 가는 줄 네 가닥이 누구에게서 오는지 보세요. 회장을 눌러도 같은 네 사람입니다.'
	}}
	tries={[
		{ title: '2번의 가장 굵은 줄 막기', look: '31번의 말을 빼자 2번의 답이 회장 편에서 사범 편으로 뒤집혀 맞는 답이 됩니다. 남은 말의 몫은 서로의 비율을 지킨 채 커졌습니다.', run: () => open({ shut: [30] }) },
		{ title: '24번의 가장 굵은 줄 막기', look: '51%나 듣던 28번의 말을 뺐는데 이번에는 답이 회장 편 100% 그대로입니다. 남은 말도 거의 모두 회장 편으로 보태기 때문입니다. 줄이 굵다고 해서 그 말 때문에 그렇게 답했다고 볼 수는 없습니다.', run: () => open({ picked: CALM, shut: [27] }) },
		{ title: '처음 숫자만 바꾸어 다시 학습', look: '누를 때마다 처음 숫자를 새로 뽑아 학습합니다. 24번의 답은 늘 회장 편인데, 가장 굵은 줄은 학습할 때마다 다른 친구에게 가곤 합니다.', run: relearn },
		{ title: '같은 비율(GCN)로 바꾸기', look: '2번에게 오는 줄 아홉 가닥의 굵기가 같아지고 2번의 답이 맞는 답으로 바뀝니다. 맞힌 사람도 29명에서 31명으로 늡니다. 보고 배울 답이 둘뿐인 이 동아리에서는 같은 비율로 섞는 쪽이 더 많이 맞힙니다.', run: () => open({ way: 'even' }) }
	]}
>
	{#snippet intro()}
		<p>둘로 갈라진 가라테 동아리입니다. 사범과 회장이 어느 편인지만 알려 주고, 나머지는 이웃, 곧 줄로 이어진 친구의 말을 들어 맞힙니다. 그래프 어텐션은 누구의 말을 얼마나 들을지도 함께 배웁니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="top">
			<div>
				<p class="head">동아리 <span>색은 모델의 답, 모양은 실제로 간 편</span></p>
				<Club {people} {ties} {picked} {pieces} u={flow.current} {labels} onpick={choose} oncut={(k) => toggle(ties[k].a)} maxHeight={screen.wide ? 372 : 250}
					label="가라테 동아리 34명과 친구 사이를 이은 줄. 색이 모델의 답이고 모양이 실제로 간 편이다. 고른 사람에게 이어진 줄은 그 말을 듣는 몫만큼 굵다" />
				<p class="note tip">줄이 굵을수록 크게 듣는 말이고, 줄의 색은 그 말이 보태는 편입니다. 줄이나 ‘막기’를 누르면 그 말을 막습니다. 다른 사람을 누르면 그 사람이 듣는 말로 바뀝니다.</p>
			</div>
			<div>
				<p class="head">{way === 'pick' ? `${name(picked)}의 어텐션 가중치` : `${josa(name(picked), '이')} 섞는 비율`} <span>듣는 몫, 합 100%</span></p>
				<ul style:--h="{tall}px">
					{#each me.who as j, k (j)}
						<li>{#if k}<button type="button" class={['row', { off: shut.includes(j) }]} onclick={() => toggle(j)}>{@render part(j, k)}</button>{:else}<div class="row">{@render part(j, k)}</div>{/if}</li>
					{/each}
				</ul>
				<p class="note tick"><i></i>똑같이 나눌 때의 몫 {pct(1 / K)}</p>
			</div>
		</div>
		<div class={['both', { live: run.playing }]}>
			<p class="cap first">섞는 방법</p><p class="cap">{name(picked)}의 답</p><p class="cap">편을 알려 주지 않은 32명</p>
			{#each WAYS as w (w.value)}
				{const p = $derived(P[w.value][picked])}{const c = $derived(T[w.value])}
				<p class={['way', { on: w.value === way }]}>{w.label}</p>
				<div>
					<div class="odds" role="img" aria-label="{w.label}: 사범 편 {pct(1 - p)}, 회장 편 {pct(p)}"><i style:width="{100 * (1 - p)}%"></i></div>
					<p class="under ends"><b class="num">{told(p)}</b><span>{HEADS.includes(picked) ? '알려 줌' : side(p) === '모름' ? '' : side(p) === KARATE_SIDES[SIDE[picked]] ? '맞음' : '틀림'}</span></p>
				</div>
				<div>
					<div class="cells" role="img" aria-label="{w.label}: 맞힘 {c.right}명, 틀림 {c.wrong}명, 모름 {c.blank}명">{#each { length: N - 2 } as _, k (k)}<i class={k < c.right ? 'ok' : k < c.right + c.wrong ? 'bad' : ''}></i>{/each}</div>
					<p class="under count"><span><i class="ok"></i>맞힘 <b class="num">{c.right}</b></span><span><i class="bad"></i>틀림 <b class="num">{c.wrong}</b></span><span><i></i>모름 <b class="num">{c.blank}</b></span></p>
				</div>
			{/each}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 학습" step={false} always />
		<Choice label="이웃을 섞는 방법" bind:value={way} options={WAYS} onchange={gather} />
	{/snippet}

	{#snippet now()}
		{const who = $derived(name(picked))}{const p = $derived(P[way][picked])}{const even = $derived(pct(1 / K))}{const own = $derived(whole.share[0] >= loud.share)}{const most = $derived(Math.max(whole.share[0], loud.share))}
		{#if t < STEPS}
			{#if !t}<p>아직 한 번도 고치지 않았습니다. {josa(who, '은')} 모두의 말을 {even}씩 똑같이 듣고, 모델은 누가 어느 편인지 전혀 모릅니다.</p>
			{:else if way === 'even'}<p><b class="num">{t}</b>번 고쳤습니다. 같은 비율로 섞을 때는 {STEPS}번을 다 고쳐도 몫이 {even} 그대로입니다. 바뀌는 것은 저마다 하는 말입니다.</p>
			{:else if most * K < 1.2}<p><b class="num">{t}</b>번 고쳤습니다. 아직은 {josa(who, '이')} 모두의 말을 {even}쯤으로 고르게 듣습니다.</p>
			{:else}<p><b class="num">{t}</b>번 고쳤습니다. 모두 {even}이던 몫이 갈라져서, {josa(who, '이')} {own ? '자기' : `${name(loud.who)}의`} 말을 <b class="num">{pct(most)}</b> 듣습니다.</p>{/if}
			<p>맞추려는 것은 사범과 회장의 답뿐입니다. 누구의 말을 크게 들으라고 일러 주지는 않았습니다.</p>
		{:else if shut.length}
			{#if shut.length === K - 1}<p>친구들의 말을 모두 막아서 {josa(who, '은')} 자기 말만 듣습니다.</p>
			{:else}<p>{shut.length < 4 ? shut.map(name).join(', ') : `친구 ${shut.length}명`}의 말을 막았습니다. 남은 말의 몫이 같은 비율로 커져 다시 100%가 됩니다.</p>{/if}
			{#if side(p) !== side(whole.p)}<p>모델의 답이 <b>{told(whole.p)}</b>에서 <b>{told(p)}</b>{josa(told(p), '으로').slice(told(p).length)} 바뀌었습니다. 실제로는 {KARATE_SIDES[SIDE[picked]]}입니다.</p>
			{:else}<p>{shut.includes(loud.who) ? '친구의 말 가운데 가장 크게 듣던 것을 뺐는데도 ' : ''}모델의 답은 <b>{side(p)}</b> 그대로입니다. {side(p) === '모름' ? '' : sure(whole.p) === sure(p) ? `확률도 ${sure(p)}로 같습니다.` : `확률은 ${sure(whole.p)}에서 ${sure(p)}로 바뀌었습니다.`}</p>{/if}
		{:else if way === 'even'}
			<p>{josa(who, '이')} 자기와 친구 {K - 1}명의 말을 <b class="num">{even}</b>씩 똑같이 듣습니다. 누가 무슨 말을 하든 이 몫은 바뀌지 않습니다.</p>
			<p>{verdict(p)}</p>
		{:else if HEADS.includes(picked)}
			<p>{picked === INSTRUCTOR ? '회장' : '사범'}과도 친한 {BOTH.map(name).join(', ')}의 말은 넷을 더해 <b class="num">{pct(quiet)}</b>{quiet * K < 2.8 ? '만' : ''} 듣습니다. 똑같이 나누면 {pct(BOTH.length / K)}입니다.</p>
			<p>{josa(who, '은')} 학습할 때 답을 알려 준 사람입니다. {verdict(p)}</p>
		{:else if before}
			{const old = $derived(loudest(hear(before, NEAR, picked)))}{const past = $derived(hear(before, NEAR, picked).p)}
			<p>처음 숫자만 바꾸어 다시 학습했습니다. {who}에게 가장 굵은 줄은 {#if old.who === loud.who}이번에도 {name(loud.who)}에게서 옵니다({pct(old.share)}에서 {pct(loud.share)}로).{:else}{name(old.who)}({pct(old.share)})에서 <b>{name(loud.who)}</b>({pct(loud.share)}){josa(name(loud.who), '으로').slice(name(loud.who).length)} 바뀌었습니다.{/if}</p>
			<p>{verdict(p, side(past) === side(p))}</p>
		{:else}
			<p>{josa(who, '은')} {own ? '자기' : `${name(loud.who)}의`} 말을 가장 크게 듣습니다. 몫이 <b class="num">{pct(most)}</b>로, 똑같이 나눌 때({even})의 {fmt(most * K, 1)}배입니다.{own ? ` 친구 가운데서는 ${name(loud.who)}의 말이 ${pct(loud.share)}로 가장 큽니다.` : ''}</p>
			<p>{verdict(p)}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>사람마다 숫자를 {WIDTH}개씩 지닙니다. 학습하며 바뀌는 이 숫자가 이웃에게 하는 말이 됩니다. 모델은 듣는 사람의 숫자와 말하는 사람의 숫자를 함께 보고 점수를 매깁니다. 점수를 소프트맥스에 넣으면 모두 더해 1이 되는 몫이 나옵니다. 이 몫이 어텐션 가중치이고, 몫만큼 말을 섞으면 답이 나옵니다. 누군가의 말을 막으면 그 사람을 빼고 몫을 다시 나눕니다. 새로 학습하지는 않습니다.</p>
		<p>점수를 매기는 데 쓰는 수도 학습합니다. 여기서는 0에서 시작하므로 처음에는 모두의 말을 똑같이 듣습니다. 사범과 회장의 답에 맞도록 {STEPS}번 고치는 동안 몫이 저절로 갈라집니다. GCN에서는 누가 누구와 이어졌는지만으로 몫이 정해지고, 학습해도 바뀌지 않습니다. 견주어 볼 수 있도록, GCN 편에서처럼 모두를 같은 비율로 섞는 신경망도 같은 처음 숫자에서 나란히 학습합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`s_{ij}=\mathrm{LeakyReLU}\bigl(a_1\!\cdot\model{h_i}+a_2\!\cdot\model{h_j}\bigr),\qquad \alpha_{ij}=\frac{e^{\,s_{ij}}}{\sum_k e^{\,s_{ik}}}`} say="i가 j의 말에 매기는 점수 s는 a1과 i의 숫자를 곱해 더한 것에 a2와 j의 숫자를 곱해 더한 것을 더해 LeakyReLU에 넣은 것이고, 몫 알파는 그 점수들의 소프트맥스">
			<M t={itex`\model{h_i}`} />는 듣는 사람, <M t={itex`\model{h_j}`} />는 말하는 사람이 지닌 숫자 {WIDTH}개입니다. 배운 수 <M t={itex`a_1`} />과 <M t={itex`a_2`} />를 자리마다 곱해 모두 더하고 LeakyReLU에 넣은 것이 점수 <M t={itex`s_{ij}`} />입니다. LeakyReLU는 0보다 작은 수를 5분의 1로 줄입니다. 점수를 소프트맥스에 넣어 몫 <M t={itex`\alpha_{ij}`} />를 구하므로, 자기와 친구들의 몫을 더하면 늘 1입니다. <M t={itex`a_1`} />과 <M t={itex`a_2`} />를 0에 묶어 두면 모두를 같은 비율로 섞게 됩니다.
		</Formula>
		<Formula html={tex`\alpha=\frac{e^{\live{s}{0.000}}}{\live{sum}{00.00}}=\live{a}{0.000}`} live={{ s: fmt(shows.s, 3), sum: auto(sheet.sum), a: fmt(shows.a, 3) }} say="몫 알파는 e의 점수 제곱을, 모두의 것을 더한 값으로 나눈 것">
			{josa(name(picked), '이')} {shows.j === picked ? '자기' : `${name(shows.j)}의`} 말을 듣는 몫입니다. 점수 {fmt(shows.s, 3)}로 구한 <M t={itex`e^{\,s}`} say="e의 s제곱" />을, 모두의 것을 더한 {josa(auto(sheet.sum), '으로')} 나눕니다.
		</Formula>
		<Formula html={tex`\begin{aligned}z&=\sum_j\alpha_{ij}v_j=\live{z}{00.00}\\P(\text{회장 편})&=\frac{1}{1+e^{-z}}=\model{\live{p}{0.000}}\end{aligned}`} live={{ z: fmt(me.z, 2), p: fmt(me.p, 3) }} say="z는 몫 곱하기 말을 모두 더한 것이고, 회장 편일 확률은 1 나누기 1 더하기 e의 마이너스 z 제곱">
			<M t={itex`v_j`} />는 <M t={itex`j`} />가 하는 말을 점수 하나로 나타낸 것입니다. 지닌 숫자 {WIDTH}개에 배운 수를 곱하고 더해 구합니다. 0보다 크면 회장 편으로, 작으면 사범 편으로 보탭니다. 몫만큼 섞어 {josa(name(picked), '이')} 얻은 답이 <M t={itex`z`} />입니다. 아래 표가 그 계산입니다.
		</Formula>
		<div class="scroll">
			<table class="tbl">
				<thead><tr><th scope="col">누구의 말</th><th scope="col" class="n">점수 <M t={itex`s`} /></th><th scope="col" class="n"><M t={itex`e^{\,s}`} say="e의 s제곱" /></th><th scope="col" class="n">몫 <M t={itex`\alpha`} /></th><th scope="col" class="n">말 <M t={itex`v`} /></th><th scope="col" class="n"><M t={itex`\alpha v`} say="몫 곱하기 말" /></th></tr></thead>
				<tbody>
					{#each sheet.top as r (r.j)}<tr><th scope="row">{r.j === picked ? '자신' : name(r.j)}</th>{#if r.x}<td class="n">{fmt(r.s, 2)}</td><td class="n">{auto(r.x)}</td><td class="n">{fmt(r.a, 3)}</td><td class="n">{fmt(r.v, 2)}</td><td class="n">{fmt(r.a * r.v, 2)}</td>{:else}<td class="n">막음</td><td class="n">0</td><td class="n">0</td><td class="n">{fmt(r.v, 2)}</td><td class="n">0</td>{/if}</tr>{/each}
					{#if sheet.rest}<tr><th scope="row">나머지 {sheet.rest}명</th><td class="n">–</td><td class="n">{auto(sheet.x)}</td><td class="n">{fmt(sheet.a, 3)}</td><td class="n">–</td><td class="n">{fmt(sheet.z, 2)}</td></tr>{/if}
					<tr class="sum"><th scope="row">더하면</th><td class="n">–</td><td class="n">{auto(sheet.sum)}</td><td class="n">1</td><td class="n">–</td><td class="n">{fmt(me.z, 2)}</td></tr>
				</tbody>
			</table>
		</div>
	{/snippet}

	{#snippet graph()}
		<Plot x={X} y={[-1.7, 8.8]} xticks={[-4, -2, 0, 2, 4]} yticks={[0, 2, 4, 6, 8]} xlabel="말하는 사람의 목소리" ylabel="점수" aspect={1.5} maxHeight={300} label="말하는 사람의 목소리에 따라 매기는 점수. 사람마다 꺾이는 자리가 다른 선이 34개 있고 모두 오른쪽으로 올라간다" draw={drawScores} />
		<p class="note">목소리는 <M t={itex`a_2\!\cdot h_j`} />, 말하는 사람의 숫자에서만 나온 수입니다. 파란 선은 {josa(name(picked), '이')} 매기는 점수이고, 그 위의 점이 듣는 상대입니다. 회색 선은 다른 사람들이 매기는 점수입니다. 꺾이는 자리는 저마다 달라도 모두 오른쪽으로 올라갑니다. 그래서 누가 듣든 목소리가 큰 사람의 말이 더 크게 들립니다.{way === 'even' ? ' 같은 비율로 섞을 때는 점수를 모두 0에 묶어 두니, 이 그래프는 어텐션의 것입니다.' : ''}</p>
	{/snippet}

	{#snippet limit()}
		<p>줄의 굵기는 말을 섞는 비율입니다. 굵은 줄이 곧 모델이 그렇게 답한 까닭은 아닙니다. 까닭인지 보려면 2번과 24번에게 했듯이 그 말을 막고 답이 바뀌는지 보아야 합니다.</p>
		<p>누구의 말을 크게 들을지까지 배우려면 보고 배울 답이 넉넉해야 합니다. 답이 사범과 회장 둘뿐인 여기서는 반대편 사람에게 몫이 쏠려 틀리곤 합니다. 처음 숫자를 바꾸어 {RUNS.runs}번씩 학습하면 같은 비율이 평균 {fmt(RUNS.even, 1)}명, 어텐션이 {fmt(RUNS.pick, 1)}명을 맞힙니다. {RUNS.more.known}명의 답을 알려 주면 두 방법 모두 나머지 {N - RUNS.more.known}명 가운데 평균 {fmt(RUNS.more.pick, 1)}명쯤을 맞혀 차이가 거의 없어집니다. 낱말과 인용 관계를 보고 논문의 분야를 맞히는 시험에서는 그래프 어텐션이 GCN보다 조금 높거나(Cora 83.0% 대 81.5%) 같았습니다(PubMed 79.0%).</p>
		<p>몫을 정하는 계산 한 벌을 헤드라고 부릅니다. 처음 나온 그래프 어텐션은 헤드 하나만 보면 누가 듣든 이웃들의 순위가 같습니다. 2021년에 이 점을 고친 GATv2가 나왔습니다. 논문의 신경망은 헤드를 여러 개 두고 층도 쌓지만, 여기서는 굵기를 그대로 읽을 수 있게 하나씩만 두었습니다. 또 논문에서는 글에 나온 낱말 같은 특징에서 숫자를 구합니다. 여기서는 사람에 대해 아는 것이 없어 숫자 자체를 학습합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 벨리치코비치와 동료들이 앞선 그래프 합성곱 방법의 단점을 풀려고 발표했습니다. 셀프 어텐션을 이웃 사이에 써서, 역행렬을 구하는 것 같은 무거운 계산 없이도 이웃마다 중요도를 다르게 매깁니다. 정식 학회 발표는 이듬해인 2018년입니다.</p>
	{/snippet}
</Sim>

{#snippet part(j: number, k: number)}
	<span class="nm">{k ? name(j) : '자신'}</span><span class="bar"><i class={{ faint: faint(word[j]) }} style:width="{(100 * shown.current[j]) / full}%" style:--k="var(--{tone(word[j])})"></i><b style:left="{100 / K / full}%"></b></span><span class="pc num">{pct(me.share[k], 1)}</span><span class="act">{k ? (shut.includes(j) ? '풀기' : '막기') : ''}</span>
{/snippet}

<style>
	.top { display: grid; grid-template-columns: minmax(0, 1fr) 290px; gap: 10px 24px; align-items: start; }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; font-size: 15px; font-weight: 650; }
	.head span { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.tip { margin-top: 6px; }
	ul { list-style: none; margin: 0; padding: 0; }
	.row { display: grid; grid-template-columns: 38px minmax(0, 1fr) 48px 32px; gap: 0 8px; align-items: center; width: 100%; height: var(--h); margin: 0; padding: 0; border: 0; background: none; color: var(--ink); font: inherit; font-size: 14px; line-height: 1; text-align: left; white-space: nowrap; }
	button.row { cursor: pointer; }
	.pc { text-align: right; }
	.act { color: var(--hand-ink); }
	button.row:hover .act { text-decoration: underline; text-underline-offset: 3px; }
	.off { color: var(--ink3); }
	.off .nm { text-decoration: line-through; }
	.off .act { font-weight: 650; }
	.bar { position: relative; height: 62%; border-bottom: 1px solid var(--rule); }
	.bar i { display: block; height: 100%; background: var(--k); }
	.bar .faint { background: color-mix(in srgb, var(--k) 50%, var(--paper)); }
	.bar b { position: absolute; top: -2px; bottom: -3px; border-left: 1.5px solid var(--ink); }
	.tick { display: flex; align-items: center; gap: 7px; margin-top: 5px; padding-left: 46px; }
	.tick i { height: 13px; border-left: 1.5px solid var(--ink); }
	.both { display: grid; grid-template-columns: 132px minmax(0, 1fr) minmax(0, 1.2fr); gap: 5px 24px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--rule); }
	.cap { margin: 0; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.way { align-self: start; margin: 0; padding-left: 9px; border-left: 3px solid transparent; font-size: 15px; line-height: 1.5; color: var(--ink2); }
	.on { border-left-color: var(--hand); color: var(--ink); font-weight: 650; }
	.odds { height: 14px; background: var(--c2); }
	.odds i { display: block; height: 100%; background: var(--c1); border-right: 2px solid var(--paper); transition: width 0.45s; }
	.live .odds i { transition: none; }
	.cells { display: grid; grid-template-columns: repeat(32, 1fr); gap: 2px; }
	.cells i { height: 14px; border: 1px solid var(--rule2); transition: background 0.4s; }
	.cells .ok, .count .ok { background: var(--model); border-color: var(--model); }
	.cells .bad, .count .bad { background: var(--err); border-color: var(--err); }
	.under { margin: 3px 0 0; font-size: 14px; line-height: 1.4; }
	.ends { display: flex; justify-content: space-between; }
	.count { display: flex; flex-wrap: wrap; gap: 0 16px; }
	.count i { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border: 1px solid var(--rule2); }
	.tbl { margin-top: 4px; }
	.sum th, .sum td { font-weight: 650; border-top: 1px solid var(--rule2); }
	@media (max-width: 760px) {
		.top { grid-template-columns: minmax(0, 1fr); }
		.both { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 5px 14px; }
		.first { display: none; }
		.way { grid-column: 1 / -1; }
		.cells { grid-template-columns: repeat(16, 1fr); }
		.cells i { height: 9px; }
		.odds { height: 20px; }
		.count { gap: 0 8px; }
		.count i { margin-right: 4px; }
	}
	@media (prefers-reduced-motion: reduce) { .cells i, .odds i { transition: none; } }
</style>
