<script lang="ts">
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Choice, Toggle, Formula, M, Runner, fmt, itex, GROUP, josa, mix, pct, tex, text, theme, type Scale } from '#kit';
	import { INSTRUCTOR, KARATE, KARATE_EDGES, KARATE_SOURCE, PRESIDENT } from '#data/karate.ts';
	import { clubName as name, lineAt, neighbors, toggle, type Line } from '../../worlds/karate/graph';
	import Net, { type Dot, type Tie, type Tool } from '../../worlds/karate/Net.svelte';
	import { count, differ, layout, look, louvain, MIXED, modularity, paint, rewire, ring, shuffled, type Look } from './algo';

	const N = KARATE.length, SPOTS = KARATE.map((m) => [m.x, m.y] as const), SIDE = KARATE.map((m) => m.side);
	const FIRST = 8; // 처음에 골라 두는 9번
	const WALL = 0.0155; // 실제로 갈라진 두 편 사이의 세로줄. 사범 편은 모두 왼쪽, 회장 편은 모두 오른쪽에 놓여 있다

	let world = $state<'club' | 'mixed'>('club');
	let base = $state.raw<readonly Line[]>(KARATE_EDGES), lines = $state.raw<readonly Line[]>(KARATE_EDGES);
	let spots = $state.raw<readonly (readonly [number, number])[]>(SPOTS);
	/* 살펴보는 차례(null 이면 친구가 적은 사람부터)와, 독자가 손댄 무리에서 이어 갈 때의 시작 */
	let order = $state.raw<number[] | null>(null), start = $state.raw<number[] | null>(null);
	let memory = $state.raw<number[]>([]); // 바로 앞 화면의 색. 다시 묶어도 같은 무리는 같은 색이 되게 한다
	let picked = $state(FIRST);
	let split = $state(false);
	/* 독자가 마지막으로 바꾼 것과 그 전의 모습 */
	interface Last { kind: 'line' | 'hand' | 'order'; a: number; b: number; on: boolean; names: string[]; group: number[]; q: number; over: boolean }
	let last = $state.raw<Last | null>(null);
	let seed = 5, deal = 0, jump = false; // 뒤섞은 연결망은 모듈성이 평균(0.294)에 가까운 6번부터 보인다

	const club = $derived(world === 'club');
	const trace = $derived(louvain(N, lines, order, start));
	const groups = $derived([trace.start, ...trace.events.map((e) => e.group)]);
	const colors = $derived(paint(groups, memory, !start));
	const run: Runner = new Runner({
		rate: 1.5,
		step() {
			const e = trace.events[run.count];
			if (!jump) last = null;
			picked = -1;
			/* 처음 몇 번은 천천히, 그 뒤로는 점점 빨리. 접을 때와 접은 점을 옮길 때는 다시 천천히 */
			run.rate = e.kind === 'fold' || e.level ? 0.7 : Math.min(6, 1.5 * 1.13 ** Math.max(0, run.count - 3));
			return run.count + 1 < trace.events.length;
		},
		reset() { start = order = last = null; memory = []; picked = FIRST; run.rate = 1.5; }
	});
	const at = $derived(Math.min(run.count, trace.events.length));
	const event = $derived(at ? trace.events[at - 1] : null);
	const group = $derived(groups[at]), color = $derived(colors[at]);
	const deg = $derived(neighbors(N, lines).map((v) => v.length));
	const score = $derived(modularity(lines, group));
	const added = $derived(lines.filter(([a, b]) => lineAt(base, a, b) < 0)), gone = $derived(base.filter(([a, b]) => lineAt(lines, a, b) < 0)), edited = $derived(added.length + gone.length > 0);

	/* 무리에 든 사람들과 무리 이름. 사범이나 회장이 있으면 그 이름, 없으면 친구가 가장 많은 사람의 이름을 딴다 */
	const split_ = (g: readonly number[]) => { const m = new Map<number, number[]>(); g.forEach((v, i) => { const w = m.get(v); if (w) w.push(i); else m.set(v, [i]); }); return m; };
	const people = $derived(split_(group));
	const before = $derived(at ? split_(groups[at - 1]) : people);
	const call = $derived((who: readonly number[]) => name(who.includes(INSTRUCTOR) ? INSTRUCTOR : who.includes(PRESIDENT) ? PRESIDENT : who.reduce((b, i) => (deg[i] > deg[b] ? i : b))) + (who.length > 1 ? '네' : ''));
	const titles = $derived(group.map((g) => call(people.get(g)!)));
	const NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
	const many = (k: number) => (NUM[k] ? `${NUM[k]} 무리` : `${k}개 무리`);
	const signed = (v: number) => (v > 0 ? '+' : '') + fmt(v, 3);

	/* 손으로 하는 일 */
	const was = () => ({ names: titles, group, q: score.q, over: run.done });
	function rewind() { run.pause(); run.count = 0; run.done = false; run.rate = 1.5; }
	function finish() { jump = true; run.skip(9999); jump = false; }
	/* 줄을 바꾼다. 다 묶은 뒤라면 처음부터 다시 묶은 답을 바로 보이고, 묶는 도중이면 지금 무리에서 이어 간다 */
	function relink(next: readonly Line[], a: number, b: number, on: boolean) {
		const old = was(), here = run.count || start ? group.slice() : null;
		/* 친구가 하나도 남지 않은 사람은 무리에서 나온다 */
		if (here) for (const i of [a, b]) if (i >= 0 && people.get(group[i])!.length > 1 && !next.some((l) => l.includes(i))) here[i] = here.findIndex((_, g) => !here.includes(g));
		memory = color; start = old.over ? null : here; lines = next; last = { kind: 'line', a, b, on, ...old };
		rewind();
		if (old.over) finish();
	}
	const join = (a: number, b: number) => relink(toggle(lines, a, b), a, b, lineAt(lines, a, b) < 0);
	function carry(to: number) {
		const old = was(), g = group.slice(), who = picked;
		g[who] = to; memory = color; start = g; last = { kind: 'hand', a: who, b: to, on: true, ...old };
		rewind();
	}
	function open(next: 'club' | 'mixed') {
		rewind();
		world = next; start = order = last = null; memory = []; picked = FIRST;
		base = lines = next === 'club' ? KARATE_EDGES : rewire(N, KARATE_EDGES, ++seed);
		spots = next === 'club' ? SPOTS : layout(N, lines);
	}
	function mixOrder() {
		if (!club || edited || !run.done) { open('club'); finish(); }
		const old = was();
		memory = color; start = null; order = shuffled(N, ++deal); last = { kind: 'order', a: -1, b: -1, on: true, ...old };
		rewind(); finish();
	}

	/* 접을 때는 무리의 한가운데로 모이고, 다 끝나면 제자리로 돌아간다. 차례대로 x, y, 반지름, 접힌 정도 */
	const goal = $derived.by(() => {
		const x = spots.map((p) => p[0]), y = spots.map((p) => p[1]), r = new Array<number>(N).fill(8.5), pile = event?.dots;
		if (pile) {
			const all = [...split_(pile).values()], mean = (v: number[], who: number[]) => who.reduce((s, i) => s + v[i], 0) / who.length, p = ring(all.map((who) => [mean(x, who), mean(y, who)]));
			all.forEach((who, k) => { for (const i of who) { x[i] = p[k][0]; y[i] = p[k][1]; r[i] = 9.5 * Math.sqrt(who.length); } });
		}
		return [...x, ...y, ...r, pile ? 1 : 0];
	});
	const motion = Tween.of(() => goal, { duration: prefersReducedMotion.current ? 0 : 800, easing: cubicInOut });
	const fold = $derived(motion.current[3 * N]), free = $derived(!event?.dots);
	const piles = $derived(event?.dots ? split_(event.dots) : null);

	/* 지금 눈여겨볼 사람(들): 독자가 고른 사람, 아니면 방금 옮긴 사람 */
	const who = $derived(picked >= 0 ? [picked] : event?.kind === 'move' ? event.who : []);
	const view = $derived<Look | null>(picked >= 0 ? look(lines, group, [picked]) : (event?.look ?? null));
	const room = $derived(picked >= 0 ? people : before); // view 를 셈할 때의 무리
	const chosen = $derived(picked >= 0 ? -1 : (event?.to ?? -1));
	const rows = $derived(view ? [{ to: view.from, n: view.lines, gain: 0 }, ...view.options.slice(0, 4).map((o) => ({ to: o.to, n: o.lines, gain: o.gain }))].sort((a, b) => b.gain - a.gain) : []);
	const table = $derived([...people.values()].filter((v) => v.length > 1).sort((a, b) => b.length - a.length).map((v) => ({ v, name: call(v), c: color[v[0]], left: v.filter((i) => !SIDE[i]).length, inside: lines.filter(([a, b]) => group[a] === group[v[0]] && group[b] === group[v[0]]).length })));
	const lone = $derived([...people.values()].flatMap((v) => (v.length < 2 ? v : [])));
	/* 무리마다 사람이 많은 쪽을 그 무리의 편으로 볼 때, 실제 편과 어긋난 사람 */
	const odd = $derived(table.flatMap((t) => t.v.filter((i) => (SIDE[i] ? t.left * 2 > t.v.length : t.left * 2 < t.v.length))));
	/* 줄이나 차례를 바꾼 뒤 무리가 달라진 사람 */
	const changed = $derived(last && run.done && last.kind !== 'hand' ? differ(last.group, group) : []);
	const list = (v: readonly number[]) => v.slice(0, 5).map(name).join(', ') + (v.length > 5 ? ` 등 ${v.length}명` : '');

	const hue = (c: number) => (c < 0 ? 'ink3' : GROUP[c]);
	const active = $derived(new Set(free ? who : []));
	const named = $derived(new Set([INSTRUCTOR, PRESIDENT, ...active, ...(changed.length < 4 ? changed : []), ...(split && club && run.done && odd.length < 4 ? odd : [])]));
	const dots = $derived<Dot[]>(group.map((g, i) => {
		const w = people.get(g)!, m = motion.current;
		return {
			x: m[i], y: m[N + i], r: m[2 * N + i], tone: hue(color[i]), soft: w.length < 2 || !free, mark: split && club && SIDE[i] && fold < 0.5 ? 'square' : 'dot',
			name: free && fold < 0.05 && named.has(i) ? name(i) : undefined,
			say: `${name(i)}, 친구 ${deg[i]}명, ${w.length > 1 ? titles[i] : '혼자'}`
		};
	}));
	const ties = $derived.by<Tie[]>(() => {
		const pile = event?.dots, key = (a: number, b: number) => (pile![a] < pile![b] ? pile![a] * N + pile![b] : pile![b] * N + pile![a]), thick = new Map<number, number>();
		if (pile) for (const [a, b] of lines) thick.set(key(a, b), (thick.get(key(a, b)) ?? 0) + 1);
		return [
			...lines.map(([a, b]): Tie => {
				const fresh = lineAt(base, a, b) < 0, w = pile ? 1 + ((thick.get(key(a, b)) ?? 1) - 1) * fold : 1;
				return { a, b, width: (fresh ? 3 : active.has(a) || active.has(b) ? 2.2 : 1.5) * w, tone: fresh ? 'hand' : active.has(a) || active.has(b) ? 'ink2' : group[a] === group[b] ? hue(color[a]) : 'rule2' };
			}),
			...(free ? gone.map(([a, b]): Tie => ({ a, b, width: 2, tone: 'hand', dash: true })) : [])
		];
	});
	/* 접은 점 사이의 줄 수. 너무 많으면 적지 않고 굵기로만 보인다 */
	const spans = $derived.by(() => { if (!piles || fold < 0.95) return []; const d = event!.dots!, m = new Map<string, { a: number; b: number; n: number }>(); for (const [a, b] of lines) if (d[a] !== d[b]) { const [p, q] = d[a] < d[b] ? [a, b] : [b, a], k = `${d[p]},${d[q]}`, v = m.get(k); if (v) v.n++; else m.set(k, { a: p, b: q, n: 1 }); } return m.size > 10 ? [] : [...m.values()]; });

	/* 모듈성 막대: 지금 무리, 그리고 견줄 것 */
	const OURS = modularity(KARATE_EDGES, louvain(N, KARATE_EDGES).group);
	const bars = $derived([{ t: '지금 무리', s: score, m: lines.length }, ...(club ? (split ? [{ t: '실제 두 편', s: modularity(lines, SIDE), m: lines.length }] : []) : [{ t: '진짜 동아리', s: OURS, m: KARATE_EDGES.length }])]);

	/* 식에 넣을 셈: 고른 사람이 가장 많이 오르는 곳, 아니면 마지막으로 옮긴 것 */
	const sum = $derived.by(() => {
		if (view?.options[0]) return { who, v: view, o: view.options[0], room };
		for (let k = at - 1; k >= 0; k--) { const e = trace.events[k]; if (e.look) return { who: e.who, v: e.look, o: e.look.options[0], room: split_(groups[k]) }; }
		return null;
	});
	const whom = $derived((w: readonly number[]) => (w.length > 1 ? `${call(w)} ${w.length}명` : name(w[0] ?? 0)));

	/* 혼자 있던 사람에게 가면 ‘묶는다’, 무리로 가면 ‘옮긴다’ */
	const goes = $derived((to: readonly number[], move: string, tie: string) => (to.length > 1 ? `${josa(call(to), '으로')} ${move}` : `${josa(call(to), '과')} ${tie}`));

	const top = Math.max(...MIXED.counts);
	function histogram(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		MIXED.counts.forEach((v, k) => { const x = MIXED.from + k / 100; g.fillStyle = mix(c.paper, c.ink3, 0.55); g.fillRect(s.x(x) + 1, s.y(v), s.x(x + 0.01) - s.x(x) - 2, s.y(0) - s.y(v)); });
		const post = (q: number, word: string, hex: string, y: number) => { g.strokeStyle = hex; g.lineWidth = 2.5; g.beginPath(); g.moveTo(s.x(q), s.y(0)); g.lineTo(s.x(q), s.y(y)); g.stroke(); text(g, word, s.x(q), s.y(y) - 9, c.ink, { size: 13, weight: 600, align: 'center', halo: c.paper }); };
		text(g, '뒤섞은 연결망', s.x(0.322), s.y(top * 0.72), c.ink2, { size: 13, weight: 550, halo: c.paper });
		post(OURS.q, `동아리 ${fmt(OURS.q, 3)}`, c.ink, 120);
		if (at && Math.abs(score.q - OURS.q) > 0.0005 && score.q > 0.235) post(score.q, `지금 ${fmt(score.q, 3)}`, c.model, club ? 60 : top * 1.1);
	}
</script>

{#snippet under(s: Scale, t: Tool)}
	{#each [...people.values()].filter((v) => v.length > 1 && (!piles || piles.get(event!.dots![v[0]])!.length < v.length)) as v (group[v[0]])}
		{const tint = $derived(mix(theme.c.paper, theme.c[hue(color[v[0]])], color[v[0]] < 0 ? 0.2 : 0.26))}
		<g class="blob" stroke={tint} fill={tint} stroke-width={21 * t.k}>
			{#each lines as [a, b], k (k)}{#if group[a] === group[v[0]] && group[b] === group[v[0]]}<path d="M{t.at(a).x} {t.at(a).y}L{t.at(b).x} {t.at(b).y}" />{/if}{/each}
			{#each v as i (i)}<circle cx={t.at(i).x} cy={t.at(i).y} r={t.at(i).r + 5 * t.k} stroke="none" />{/each}
		</g>
	{/each}
	{#if split && club}
		<path class="wall" d="M{s.x(WALL)} {s.t}V{s.b}" />
		<text class="edge" x={s.x(WALL) - 9} y={s.t + 13} text-anchor="end">사범 편</text>
		<text class="edge" x={s.x(WALL) + 9} y={s.t + 13}>회장 편</text>
	{/if}
{/snippet}

{#snippet over(s: Scale, t: Tool)}
	{#if picked < 0 && event?.kind === 'move'}<circle class="now" cx={t.at(who[0]).x} cy={t.at(who[0]).y} r={t.at(who[0]).r + 5} />{/if}
	{#if fold < 0.05}{#each changed as i (i)}<circle class="moved" cx={t.at(i).x} cy={t.at(i).y} r={t.at(i).r + 5.5} />{/each}{/if}
	{#each spans as v (v.a * N + v.b)}
		{const p = $derived(t.at(v.a))}
		{const q = $derived(t.at(v.b))}
		{const u = $derived(0.5 + (p.r - q.r) / 2 / (Math.hypot(q.x - p.x, q.y - p.y) || 1))}
		<text class="span" x={p.x + (q.x - p.x) * u} y={p.y + (q.y - p.y) * u} dy="0.36em" text-anchor="middle">{v.n}줄</text>
	{/each}
	{#if piles && fold > 0.95}{#each [...piles.values()] as v (v[0])}{const p = $derived(t.at(v[0]))}<text class="edge" x={p.x} y={p.y > s.h / 2 ? p.y + p.r + 18 : p.y - p.r - 9} text-anchor="middle">{call(v)} {v.length}명</text>{/each}{/if}
{/snippet}

{#snippet swatch(c: number, lone: boolean)}<i class={['sw', { lone }]} style:--k="var(--{hue(c)})"></i>{/snippet}

<Sim
	data={KARATE_SOURCE}
	pre="식 옆의 그래프(뒤섞은 연결망 1,000개), ‘여기까지만 된다’에 적은 모듈성의 범위"
	change={{ from: 'pagerank', text: '줄을 보고 한 사람씩 점수를 매기는 대신, 서로 많이 이어진 사람들을 한 무리로 묶습니다.' }}
	legend={[
		...(table.some((t) => t.c >= 0) ? [{ tone: hue(table.find((t) => t.c >= 0)!.c), text: '색이 같으면 한 무리', mark: 'area' }] as const : [{ tone: 'ink3', text: '아직 혼자인 사람', mark: 'ring' }] as const),
		...(table.some((t) => t.c < 0) ? [{ tone: 'ink3', text: '회색은 작은 무리', mark: 'area' }] as const : []),
		...(picked >= 0 ? [{ tone: 'hand', text: '고른 사람', mark: 'ring' }] as const : event?.kind === 'move' ? [{ tone: 'ink', text: event.level ? '방금 옮긴 점' : '방금 옮긴 사람', mark: 'ring' }] as const : []),
		...(added.length ? [{ tone: 'hand', text: '이은 줄', mark: 'line' }] as const : []),
		...(gone.length && free ? [{ tone: 'hand', text: '끊은 줄', mark: 'dash' }] as const : []),
		...(changed.length ? [{ tone: 'ink', text: '무리가 바뀐 사람', mark: 'ring' }] as const : []),
		...(split && club ? [{ tone: 'ink', text: '실제로 갈라진 자리', mark: 'dash' }, { tone: 'ink3', text: '회장 편으로 간 사람', mark: 'square' }] as const : [])
	]}
	predict={{
		ask: '실제 동아리는 두 편으로 갈라졌습니다. 몇으로 나눌지 알려 주지 않고 줄만 주면 루뱅은 몇 무리로 나눌까요?',
		options: ['실제처럼 두 무리', '네 무리', '열 무리쯤'],
		answer: 1,
		because: '루뱅은 모듈성이 오르는 쪽으로만 사람을 옮깁니다. 모듈성은 실제 두 편으로 나누면 0.358, 네 무리로 나누면 0.420입니다. 그래도 네 무리는 실제로 갈라진 자리를 거의 넘지 않습니다. 둘은 모두 사범 편이고, 둘은 9번 한 명만 빼고 회장 편입니다.',
		check: '‘한 명씩 묶기’를 누르고, 멈추면 ‘실제로 갈라진 자리’를 켜 보세요.'
	}}
	tries={[
		{ title: '실제로 갈라진 자리와 견주기', look: '세로 점선이 실제로 갈라진 자리입니다. 반으로 쪼개진 무리는 없고, 9번 한 명만 점선 너머의 무리에 들었습니다. 무리 안쪽 줄은 두 편으로 나눌 때 더 많지만 우연의 몫도 함께 커져서, 모듈성은 네 무리 쪽이 높습니다.', run: () => { open('club'); finish(); split = true; } },
		{ title: '9번과 31번 사이의 줄 끊기', look: '줄 하나가 없어지자 9번이 회장네에서 사범네로 건너갑니다. 이제 네 무리 모두 점선을 넘지 않습니다. 두 무리에 친구가 나뉘어 있는 사람은 줄 하나로 무리가 바뀌기도 합니다.', run: () => { open('club'); finish(); split = true; join(8, 30); } },
		{ title: '친구 수는 그대로 두고 상대만 뒤섞기', look: '누를 때마다 새로 뒤섞습니다. 끼리끼리 어울리던 것이 사라졌는데도 루뱅은 무리를 만들어 냅니다. 그래도 무리 사이를 오가는 회색 줄이 동아리보다 많고, 모듈성은 더 낮습니다.', run: () => { open('mixed'); finish(); } },
		{ title: '살펴보는 차례 섞기', look: '누를 때마다 차례를 새로 섞어 끝까지 간 결과입니다. 무리는 언제나 넷인데, 두 무리에 친구가 나뉘어 있는 몇 사람이 이쪽저쪽으로 오갑니다. 모듈성도 조금씩 달라집니다.', run: mixOrder }
	]}
>
	{#snippet intro()}
		<p>사범과 회장이 다투다 둘로 갈라진 어느 대학 가라테 동아리입니다. 누가 누구 편인지 묻지 않고, 동아리 밖에서도 어울리던 사이를 이은 줄만 보며 34명을 묶어 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div>
				<Net {dots} {ties} {picked} drag={free ? 'join' : null} onpick={free ? (i) => { run.pause(); picked = picked === i ? -1 : i; } : undefined} onjoin={join} {under} {over}
					label="{club ? '가라테 동아리' : '뒤섞은 연결망의'} 34명과 친구 사이를 이은 줄. 바탕색이 같으면 한 무리. 한 사람에서 엔터를 누르고 다른 사람에서 다시 누르면 줄을 잇거나 끊습니다" />
				<p class="note tip">{#if free}사람을 누르면 옮길 곳을 고를 수 있습니다. 한 사람에서 다른 사람까지 끌면 줄이 이어지고, 이미 이어져 있으면 끊깁니다.{#if edited}&ensp;<button type="button" class="undo" onclick={() => relink(base, -1, -1, true)}>바꾼 줄 되돌리기</button>{/if}{:else}무리를 점 하나로 접은 그림입니다. 원이 클수록 사람이 많고, 줄이 굵을수록 두 무리를 잇는 줄이 많습니다.{/if}</p>
			</div>
			<div class="side">
				<p class="head">모듈성 <span>무리 안쪽이 우연보다 촘촘한 만큼</span></p>
				<div class="score">
					{#each bars as b (b.t)}
						{const i = $derived(b.m ? b.s.inside / b.m : 0)}
						{const h = $derived(b.s.chance)}
						<span>{b.t}</span>
						<span class="bar" role="img" aria-label="안쪽 줄 {pct(i)}, 우연의 몫 {pct(h)}"><i class="by" style:width="{Math.min(i, h) * 100}%"></i><i class={i < h ? 'less' : 'more'} style:left="{Math.min(i, h) * 100}%" style:width="{Math.abs(i - h) * 100}%"></i></span>
						<b class="num">{fmt(b.s.q, 3)}</b>
					{/each}
				</div>
				<p class="note">막대 전체가 줄 {lines.length}개입니다. 무리 안쪽 줄 {score.inside}개({pct(lines.length ? score.inside / lines.length : 0)})에서 <b class="by">우연의 몫</b>({pct(score.chance)})을 뺀 것이 <b class={score.q < 0 ? 'k-err' : 'k-model'}>모듈성</b>입니다. 우연의 몫은 아무렇게나 이어도 안쪽에 들 비율입니다.</p>
				{#if view}
					<table class="tbl">
						<thead><tr><th>{josa(whom(who), '을')} 옮길 곳</th><th>{who.length > 1 ? '이어진 줄' : '친구'}</th><th>모듈성</th></tr></thead>
						<tbody>
							{#each rows as r (r.to)}
								{const v = $derived((room.get(r.to) ?? []).filter((i) => r.to !== view.from || !who.includes(i)))}
								{const word = $derived(r.to === view.from ? '그대로' : call(v))}
								<tr class={{ on: r.to === chosen }}>
									<td>{@render swatch(r.to === view.from && !v.length ? -1 : (picked >= 0 ? color : colors[at - 1])[v[0]] ?? -1, v.length + (r.to === view.from ? 1 : 0) < 2)}{#if picked >= 0 && r.to !== view.from}<button type="button" aria-label="{word} 쪽으로 옮기기" onclick={() => carry(r.to)}>{word}</button>{:else}{word}{/if}</td>
									<td><span class="ticks" aria-hidden="true">{#each { length: Math.min(r.n, 14) } as _, k (k)}<i></i>{/each}</span><span class="num">{r.n}</span></td>
									<td class={['num', { up: r.gain > 0, down: r.gain < 0 }]}>{r.gain ? signed(r.gain) : '0'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
					{#if view.options.length > 4}<p class="note">나머지 {view.options.length - 4}곳은 이보다 높지 않습니다.</p>{/if}
				{:else if !table.length}
					<p class="note">사람을 누르면 옮길 곳과, 옮길 때 모듈성이 달라지는 만큼이 여기에 나옵니다.</p>
				{:else}
					<table class="tbl">
						<thead><tr><th>무리</th><th class="r">사람</th>{#if split && club}<th class="r">사범 편</th><th class="r">회장 편</th>{:else}<th class="r">안쪽 줄</th>{/if}</tr></thead>
						<tbody>
							{#each table.length > 6 ? table.slice(0, 5) : table as t (t.v[0])}
								<tr><td>{@render swatch(t.c, false)}{t.name}</td><td class="num r">{t.v.length}</td>{#if split && club}<td class={['num r', { few: t.left && t.left * 2 < t.v.length }]}>{t.left}</td><td class={['num r', { few: t.left < t.v.length && t.left * 2 > t.v.length }]}>{t.v.length - t.left}</td>{:else}<td class="num r">{t.inside}</td>{/if}</tr>
							{/each}
						</tbody>
					</table>
					{#if table.length > 6}<p class="note">작은 무리 {table.length - 5}개는 적지 않았습니다.</p>{/if}
				{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 명씩 묶기" always />
		<Choice label="연결망" hideLabel bind:value={world} options={[{ value: 'club', label: '가라테 동아리' }, { value: 'mixed', label: '뒤섞은 연결망' }]} onchange={open} />
		<Toggle label="실제로 갈라진 자리" bind:checked={split} disabled={!club} />
	{/snippet}

	{#snippet now()}
		{#if last?.kind === 'hand' && !at}
			<p>{josa(name(last.a), '을')} {goes(people.get(last.b)!.filter((i) => i !== last!.a), '옮겼습니다', '묶었습니다')}. 모듈성이 {fmt(last.q, 3)}에서 <b class="num">{josa(fmt(score.q, 3), '으로')}</b> {score.q > last.q ? '올랐습니다.' : '떨어졌습니다.'}</p>
			<p>‘한 명씩 묶기’를 누르면 루뱅이 여기서부터 이어서 옮깁니다.</p>
		{:else if last && (last.kind === 'line' ? run.done || !at : run.done)}
			<p>{#if last.kind === 'order'}살펴보는 차례를 새로 섞어 끝까지 옮겼습니다.{:else if last.a < 0}줄을 처음대로 되돌렸습니다.{:else}{josa(name(last.a), '과')} {name(last.b)} 사이의 줄을 {last.on ? '이었습니다.' : '끊었습니다.'}{/if}
				{#if run.done}{#if changed.length === 1}{josa(name(changed[0]), '이')} {last.names[changed[0]]}에서 {josa(titles[changed[0]], '으로')} 옮겨 갔습니다.{:else if changed.length}무리가 바뀐 사람은 {list(changed)}입니다.{:else}무리가 바뀐 사람은 없습니다.{/if}{/if}</p>
			{#if !run.done}<p>‘한 명씩 묶기’를 누르면 바뀐 줄을 보고 묶습니다.</p>
			{:else}<p>{many(table.length)}이고 모듈성은 {#if fmt(last.q, 3) === fmt(score.q, 3)}그대로 <b class="num">{fmt(score.q, 3)}</b>입니다.{:else}{fmt(last.q, 3)}에서 <b class="num">{josa(fmt(score.q, 3), '으로')}</b> 바뀌었습니다.{/if}</p>{/if}
		{:else if !event}
			<p>아직 모두 혼자입니다. 무리 안쪽에 든 줄은 하나도 없는데, 우연의 몫에는 자기와 자기가 이어지는 경우도 들어가서 모듈성이 <b class="num">{fmt(score.q, 3)}</b>입니다.</p>
			{#if picked >= 0 && view?.options[0]}<p>{josa(name(picked), '은')} 친구가 {deg[picked]}명입니다. 그 가운데 {josa(call(people.get(view.options[0].to)!), '과')} 묶을 때 모듈성이 가장 많이 오릅니다.</p>{/if}
		{:else if picked >= 0 && view}
			<p>{josa(name(picked), '은')} {people.get(view.from)!.length > 1 ? `${titles[picked]}에 있고, 친구 ${deg[picked]}명 가운데 ${view.lines}명이 같은 무리입니다.` : '아직 혼자입니다.'}</p>
			<p>{#if !view.options.length}{deg[picked] ? '친구가 모두 같은 무리에 있어서' : '이어진 친구가 없어서'} 옮겨 볼 곳이 없습니다.{:else if view.options[0].gain > 0}{goes(people.get(view.options[0].to)!, '옮기면', '묶으면')} 모듈성이 <b class="num">{fmt(view.options[0].gain, 3)}</b> 오릅니다.{:else}어디로 옮겨도 모듈성이 {view.options[0].gain ? '떨어집니다' : '오르지 않습니다'}.{/if}</p>
		{:else if event.kind === 'move'}
			{const to = $derived(before.get(event.to)!)}
			{const low = $derived(event.level > 0 && event.who.every((i) => (look(lines, groups[at - 1], [i]).options.find((o) => o.to === event.to)?.gain ?? -1) <= 0))}
			<p>{#if event.level}{call(event.who)} {event.who.length}명을 통째로 {josa(call(to), '으로')} 옮겼습니다.{#if low}{' '}한 명씩 옮길 때는 떨어지던 모듈성이 함께 옮기니 오릅니다.{/if}{:else}{josa(name(event.who[0]), '을')} {goes(to, '옮겼습니다', '묶었습니다')}.{/if}{#if !event.level && to.length > 1}{' '}친구 {event.look!.k}명 가운데 {event.look!.options[0].lines}명이 그곳에 있습니다.{/if}</p>
			<p>모듈성이 {fmt(modularity(lines, groups[at - 1]).q, 3)}에서 <b class="num">{josa(fmt(event.q, 3), '으로')}</b> 올랐습니다.{#if event.passed && !event.level}{' '}그 앞의 {event.passed}명은 옮겨도 오르지 않아 그대로 두었습니다.{/if}</p>
		{:else if event.kind === 'fold'}
			<p>이제 {event.level ? '어느 점을' : '누구를'} 옮겨도 모듈성이 오르지 않습니다. {josa(many(count(group)), '을')} 저마다 점 하나로 접었습니다.</p>
			<p>다음은 점을 하나씩 옮겨 볼 차례입니다. 모듈성은 <b class="num">{fmt(event.q, 3)}</b>입니다.</p>
		{:else}
			<p>더 옮길 것이 없어 멈췄습니다. {club ? '몇으로 나눌지 알려 주지 않았는데' : '끼리끼리 모인 적이 없는 연결망인데도'} <b>{many(table.length)}</b>가 되었습니다.{#if lone.length}{' '}혼자 남은 사람은 {list(lone)}입니다.{/if} 줄 {lines.length}개 가운데 {score.inside}개가 무리 안쪽에 있고 모듈성은 <b class="num">{fmt(score.q, 3)}</b>입니다.</p>
			{#if split && club}<p>무리마다 사람이 많은 쪽을 그 무리의 편으로 보면, {#if odd.length}34명 가운데 <b class="num">{N - odd.length}</b>명이 실제 편과 같고 {josa(list(odd), '이')} 어긋납니다.{:else}34명 모두 실제 편과 같습니다.{/if}</p>
			{:else if !club}<p>진짜 동아리의 모듈성은 {fmt(OURS.q, 3)}입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>처음에는 저마다 혼자 한 무리입니다. 친구가 적은 사람부터 한 명씩, 친구가 있는 무리로 옮겨 보면 모듈성이 얼마나 달라지는지 셈합니다. 가장 많이 오르는 곳으로 옮기고, 오르는 곳이 없으면 그대로 둡니다. 옮길 사람이 없을 때까지 되풀이합니다. 친구가 적은 사람부터 보는 것은 여기서 정한 차례이고, 차례를 바꾸면 결과도 조금 달라집니다.</p>
		<p>그다음에는 무리를 점 하나로 <b>접고</b>, 점을 하나씩 옮기며 같은 일을 합니다. 이 동아리의 5번과 11번은 한 명씩 6번네로 가면 모듈성이 떨어져 움직이지 못합니다. 접고 나면 둘이 함께 옮겨 갈 수 있습니다. 더 옮길 점이 없으면 접은 것을 펴고 끝냅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{Q}=\sum_{c}\Big[\frac{L_c}{m}-\Big(\frac{D_c}{2m}\Big)^2\Big]=\frac{\live{in}{57}}{\live{m}{78}}-\live{ch}{0.311}=\model{\live{q}{0.420}}`} live={{ in: String(score.inside), m: String(lines.length), ch: fmt(score.chance, 3), q: fmt(score.q, 3) }} say="모듈성 Q는 무리마다 안쪽 줄의 비율에서, 친구 수의 합을 줄 수의 두 배로 나누어 제곱한 값을 빼고 모두 더한 것">
			<span class="k-model">Q</span>는 모듈성, m은 줄 전체의 수, L은 무리 c의 안쪽 줄, D는 무리 c에 든 사람들의 친구 수를 모두 더한 값입니다. 앞은 안쪽 줄의 비율이고, 뒤는 친구 수를 그대로 두고 아무렇게나 이었을 때 안쪽에 들 비율입니다. 모두를 한 무리로 묶으면 앞도 뒤도 1이라 Q는 0입니다.
		</Formula>
		{#if sum}
			<Formula html={tex`\begin{aligned}\Delta Q&=\frac{\ell'-\ell}{m}-\frac{k\,(D'-D)}{2m^2}\\[7pt]&=\frac{\live{b}{1}-\live{a}{0}}{\live{m}{78}}-\frac{\live{k}{5}\times(\live{e}{4}-\live{d}{0})}{2\times\live{n}{78}^2}=\model{\live{g}{+0.011}}\end{aligned}`} live={{ b: String(sum.o.lines), a: String(sum.v.lines), m: String(lines.length), n: String(lines.length), k: String(sum.v.k), e: String(sum.o.sum), d: String(sum.v.sum), g: signed(sum.o.gain) }} say="옮길 때 모듈성이 달라지는 만큼은, 옮겨 갈 무리와 이어진 줄에서 지금 무리와 이어진 줄을 빼어 줄 전체로 나눈 값에서, 친구 수에 두 무리의 친구 수 합의 차이를 곱해 줄 수의 제곱의 두 배로 나눈 값을 뺀 것">
				{josa(whom(sum.who), '을')} {goes(sum.room.get(sum.o.to)!, '옮길', '묶을')} 때 모듈성이 달라지는 만큼입니다. <M t={itex`\ell`} />은 지금 무리의 다른 사람들과 이어진 줄, D는 그 사람들의 친구 수를 더한 값이고, <M t={itex`\ell'`} />과 <M t={itex`D'`} />은 옮겨 갈 무리의 것입니다. k는 {sum.who.length > 1 ? '옮기는 사람들의 친구 수를 더한 값' : `${name(sum.who[0])}의 친구 수`}입니다. 그 무리에 이어진 줄이 많을수록 더 오르고, 그 무리 사람들의 친구 수가 많을수록 덜 오릅니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<Plot x={[0.235, 0.455]} y={[0, top * 1.22]} xticks={[0.25, 0.3, 0.35, 0.4, 0.45]} fx={(v) => fmt(v, 2)} xlabel="모듈성" ylabel="연결망 수" aspect={1.6} maxHeight={300} label="뒤섞은 연결망 1,000개의 모듈성을 센 막대그래프" draw={histogram} />
		<p class="note">친구 수는 그대로 두고 상대만 뒤섞은 연결망 1,000개에 루뱅을 돌린 결과입니다. 모두 무리가 나왔지만 동아리만큼 모듈성이 높은 것은 없습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>무리가 나왔다고 사람들이 정말 끼리끼리 모였다는 뜻은 아닙니다. 상대를 뒤섞은 연결망 1,000개에서도 빠짐없이 세 무리에서 일곱 무리가 나왔습니다. 모듈성이 그런 연결망에서 나오는 값(0.25–0.35)보다 뚜렷이 높은지 견주어 보아야 합니다.</p>
		<p>한 번에 하나씩만 옮기므로 가장 좋은 답을 찾는다는 보장이 없습니다. 이 동아리도 살펴보는 차례를 2,000번 섞어 보면 모듈성이 0.38에서 0.42까지 나옵니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2008년 블롱델과 동료들은 아주 큰 연결망에서 끼리끼리 모인 무리를 빨리 찾으려고 이 방법을 냈습니다. 만들 때 저자들이 모두 벨기에 루뱅 대학교에 있어서 루뱅이라는 이름이 붙었습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: minmax(0, 1fr) 312px; gap: 24px; align-items: start; }
	.note { margin: 4px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	/* 표의 줄 수나 글의 길이가 바뀌어도 아래의 단추가 움직이지 않게 자리를 잡아 둔다 */
	.tip { min-height: 3em; }
	.side { min-height: 390px; }
	.undo { padding: 0; border: 0; background: none; font: inherit; font-weight: 600; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.head { margin: 0 0 8px; font-size: 15px; font-weight: 650; }
	.head span { margin-left: 6px; font-size: 14px; font-weight: 400; color: var(--ink2); }
	.score { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px 10px; align-items: center; font-size: 14px; }
	.score b { font-size: 16px; }
	.bar { position: relative; height: 18px; background: var(--rule); }
	.bar i { position: absolute; top: 0; bottom: 0; }
	.bar .by { background: var(--ink3); }
	.bar .more { background: var(--model); }
	.bar .less { background: var(--err); }
	.side .note { margin-top: 8px; }
	.note .by { font-weight: 600; color: var(--ink3); }
	table { width: 100%; margin-top: 12px; font-size: 14px; }
	table :global(td), table :global(th) { white-space: nowrap; }
	tbody td { height: 32px; padding-top: 0; padding-bottom: 0; vertical-align: middle; }
	.r, th:last-child, td:last-child { text-align: right; }
	th:last-child, td:last-child { padding-right: 0; }
	.on td:first-child { box-shadow: inset 3px 0 var(--model); padding-left: 9px; }
	.on td { font-weight: 650; }
	.up { color: var(--model-ink); }
	.down { color: var(--err); }
	.few { font-weight: 700; color: var(--err); }
	.sw { display: inline-block; width: 11px; height: 11px; margin-right: 8px; border-radius: 50%; background: var(--k); border: 1.8px solid var(--k); vertical-align: -1px; }
	.sw.lone { background: var(--paper); }
	td button { min-height: 32px; padding: 0; border: 0; background: none; font: inherit; font-weight: 600; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.ticks { display: inline-flex; gap: 2px; margin-right: 6px; vertical-align: middle; }
	.ticks i { width: 3px; height: 13px; background: var(--ink2); }
	.blob { stroke-linecap: round; pointer-events: none; }
	.wall { stroke: var(--ink); stroke-width: 2; stroke-dasharray: 7 6; }
	.edge { font-size: 13px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.span { font-size: 12px; font-weight: 600; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.now, .moved { fill: none; stroke: var(--ink); stroke-width: 2.5; pointer-events: none; }
	@media (max-width: 760px) { .both { grid-template-columns: minmax(0, 1fr); gap: 12px; } .tip, .side { min-height: 0; } tbody td { height: 40px; } td button { min-height: 40px; } }
</style>
