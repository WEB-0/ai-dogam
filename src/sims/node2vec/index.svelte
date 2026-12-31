<script lang="ts">
	import { onDestroy } from 'svelte';
	import { cubicInOut, cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Slider, Btn, Formula, M, Runner, alpha, fmt, itex, josa, mark, mean, pct, screen, tex, text, type Scale } from '#kit';
	import { INSTRUCTOR, KARATE, KARATE_EDGES, KARATE_SIDES, KARATE_SOURCE, PRESIDENT } from '#data/karate.ts';
	import { clubName as name, lineAt, neighbors, toggle, type Line } from '../../worlds/karate/graph';
	import Net, { along, type Dot, type Tie, type Tool } from '../../worlds/karate/Net.svelte';
	import { bridge, closest, CURVE, fresh, guess, habit, KEPT, learn, LENGTH, measure, overlap, ROUNDS, SEEDS, spots, stroll, ways, write, type Book, type Spot } from './algo';
	import { tags } from '../../worlds/karate/tags';

	const N = KARATE.length, ALL = N * ROUNDS, SIDE = KARATE.map((m) => m.side), TONE = ['c1', 'c2'] as const, CLUB = neighbors(N, KARATE_EDGES);
	const SLOW = 4, ROWS = $derived(screen.wide ? 5 : 2); // 넷째 문장까지는 한 걸음씩 보인다. 문장은 다섯 줄(휴대전화는 두 줄)까지 보인다

	let lines = $state.raw<readonly Line[]>(KARATE_EDGES), lean = $state(0), start = $state<number>(SEEDS.start);
	const near = $derived(neighbors(N, lines)), h = $derived(habit(lean));
	/* 다 적은 문장과 배운 숫자. 쓰고 있는 문장은 hop 명까지 적었고, 0이면 쓰는 중이 아니다 */
	let book = $state.raw<Book>(learn(CLUB, habit(0), { ...SEEDS, count: 1 })), hop = $state(0);
	let picked = $state(-1), last = $state.raw<{ a: number; b: number; on: boolean } | null>(null), leanLast = $state(false);
	const count = $derived(book.walks.length), done = $derived(count >= ALL);
	const said = (w: number) => stroll(near, w, h, SEEDS.seed);
	const go = new Tween(1, { easing: cubicOut });

	const run: Runner = new Runner({
		rate: 3,
		step() {
			tie.pause(); picked = -1; last = null;
			const w = count, words = said(w), whole = run.playing && w >= SLOW;
			hop = whole ? words.length : hop + 1;
			if (whole || hop < 2) go.set(1, { duration: 0 });
			else { go.set(0, { duration: 0 }); go.set(1, { duration: prefersReducedMotion.current ? 0 : 750 / run.rate }); }
			if (hop >= words.length) { write(book, words); book = { ...book }; hop = 0; }
			/* 처음 세 문장은 눈으로 따라가고, 그 뒤로는 문장을 통째로 점점 빨리 적는다 */
			run.rate = w < SLOW ? [3, 3, 6, 10][w] : Math.min(45, 4 * 1.05 ** (w - SLOW));
			return book.walks.length < ALL;
		},
		reset() { tie.pause(); picked = -1; last = null; hop = 0; start = SEEDS.start; again(1); run.rate = 3; go.set(1, { duration: 0 }); }
	});
	/* 지금 줄과 버릇으로 문장 k 개를 처음부터 다시 적고 배운다 */
	function again(k = count) { book = learn(near, h, { seed: SEEDS.seed, start, count: k }); }
	function finish() { run.pause(); hop = 0; again(ALL); run.count = ALL; run.done = true; go.set(1, { duration: 0 }); }
	function join(a: number, b: number) { last = { a, b, on: lineAt(lines, a, b) < 0 }; lines = toggle(lines, a, b); leanLast = false; again(); }
	function open(o: { lean?: number; start?: number; picked?: number } = {}) { tie.reset(); lines = KARATE_EDGES; last = null; lean = o.lean ?? 0; start = o.start ?? SEEDS.start; finish(); picked = o.picked ?? -1; }
	const cross = () => { const [a, b] = bridge(near, SIDE); if (a !== b) join(a, b); };
	/* 두 편 사이에 줄을 하나씩 긋는 장면. 첫 박자에는 긋기 전의 지도를 보인다 */
	const tie: Runner = new Runner({ rate: 1.5, max: 7, step() { if (tie.count) cross(); } });
	onDestroy(() => tie.pause());

	/* 원래 동아리를 고르게 걸어 다 배운 지도. 줄이나 버릇을 바꾼 지도와 견준다 */
	interface Frame { x: number; y: number; r: number }
	const WIDE = 1.12;
	const frame = (p: readonly Spot[]): Frame => { const xs = p.map((v) => v[0]), ys = p.map((v) => v[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); return { x: (a + b) / 2, y: (c + d) / 2, r: Math.max((b - a) / 2 / WIDE, (d - c) / 2, 0.1) }; };
	const variety = (list: readonly (readonly number[])[]) => mean(list.map((w) => new Set(w).size));
	const plain = $derived.by(() => { if (!done) return null; const p = spots(learn(CLUB, habit(0), SEEDS).M); return { at: p, r: frame(p).r, ...measure(p, SIDE) }; });
	const FIRST = measure(spots(fresh(N, SEEDS.start)), SIDE).near;

	/* 지도. 점들이 꽉 차게 늘려 그린다. 다 배운 뒤에는 원래 동아리의 지도와 같은 배율로 그려야 앞뒤를 견줄 수 있다 */
	const at = $derived(spots(book.M)), far = $derived(measure(at, SIDE));
	const goal = $derived.by(() => { const f = frame(at), r = Math.max(f.r, plain?.r ?? 0); return at.flatMap((p) => [(p[0] - f.x) / r, (p[1] - f.y) / r]); });
	const place = Tween.of(() => goal, { duration: () => (prefersReducedMotion.current ? 0 : run.playing ? Math.min(300, 900 / run.rate) : 800), easing: cubicInOut });

	/* 보이는 문장. 빠를 때는 눈으로 읽을 수 있게 1초에 네 번쯤만 바꾼다. 사람을 고르면 그 사람에게서 출발한 문장 열 개 */
	const fast = $derived(run.playing && !hop && count > SLOW), skip = $derived(fast ? Math.max(1, Math.round(run.rate / 4)) : 1), upto = $derived(count - (count % skip));
	const mine = $derived(picked < 0 ? null : Array.from({ length: ROUNDS }, (_, r) => ({ k: picked + r * N, who: said(picked + r * N) })));
	const rows = $derived((mine ?? [...(hop ? [{ k: count, who: said(count).slice(0, hop) }] : []), ...Array.from({ length: Math.min(ROWS, upto) }, (_, j) => ({ k: upto - 1 - j, who: book.walks[upto - 1 - j] }))]).slice(0, ROWS));
	const path = $derived(rows[0].who), trail = $derived(mine ? mine.map((r) => r.who) : [path]);
	const words = $derived(variety(mine ? trail : book.walks));
	/* 줄마다 지나간 횟수, 길에서 만난 사람 */
	const key = (a: number, b: number) => (a < b ? a * N + b : b * N + a);
	const load = $derived.by(() => { const m = new Map<number, number>(); for (const w of trail) for (let i = 1; i < w.length; i++) { const k = key(w[i - 1], w[i]); m.set(k, (m.get(k) ?? 0) + 1); } return m; });
	const met = $derived(new Set(trail.flat()));

	const added = $derived(lines.filter(([a, b]) => lineAt(KARATE_EDGES, a, b) < 0)), gone = $derived(KARATE_EDGES.filter(([a, b]) => lineAt(lines, a, b) < 0)), edited = $derived(added.length + gone.length > 0);
	const between = $derived(lines.filter(([a, b]) => SIDE[a] !== SIDE[b]).length), BETWEEN = KARATE_EDGES.filter(([a, b]) => SIDE[a] !== SIDE[b]).length;
	const four = $derived(picked < 0 ? [] : closest(at, picked).slice(0, 4));
	const named = $derived([...new Set([...(picked < 0 ? [] : [picked, ...four, ...(near[picked].length < 4 ? near[picked] : [])]), INSTRUCTOR, PRESIDENT, ...(last ? [last.a, last.b] : [])])]);
	const calls = $derived([...new Set([...named, ...(picked < 0 && !fast ? path : [])])]);
	const dots = $derived<Dot[]>(KARATE.map((m, i) => ({ x: m.x, y: m.y, r: 8.5, tone: TONE[SIDE[i]], mark: SIDE[i] ? 'square' : 'dot', soft: !met.has(i), say: `${name(i)}, ${KARATE_SIDES[SIDE[i]]}, 친구 ${near[i].length}명` })));
	const ties = $derived<Tie[]>([
		...lines.map(([a, b]): Tie => { const c = load.get(key(a, b)) ?? 0, mineLine = lineAt(KARATE_EDGES, a, b) < 0; return { a, b, width: c ? Math.min(7, 2.2 + 1.1 * Math.sqrt(c - 1)) : mineLine ? 2.4 : 1.3, tone: mineLine ? 'hand' : c ? 'ink2' : 'rule2', soft: !!mine && c === 1 && !mineLine }; }),
		...gone.map(([a, b]): Tie => ({ a, b, width: 2, tone: 'hand', dash: true }))
	]);

	const seat = new Map<number, number>();
	function drawMap(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, m = place.current, k = Math.min(1, s.h / 320), R = 6.5 * k, p = SIDE.map((_, i) => [s.x(m[2 * i]), s.y(m[2 * i + 1])] as const);
		g.lineCap = 'round';
		for (const t of [...ties].sort((a, b) => a.width! - b.width!)) if (!t.dash) { g.strokeStyle = t.tone === 'rule2' ? c.rule : t.soft ? alpha(c[t.tone!], 0.45) : c[t.tone!]; g.lineWidth = t.tone === 'rule2' ? 1 : t.width! * 0.8; g.beginPath(); g.moveTo(...p[t.a]); g.lineTo(...p[t.b]); g.stroke(); }
		p.forEach(([x, y], i) => mark(g, x, y, R, c[TONE[SIDE[i]]], c.paper, SIDE[i] ? 'square' : 'dot'));
		const ringed = picked >= 0 ? picked : fast ? -1 : path[0];
		const names = tags(p.map(([x, y], i) => ({ x, y, r: i === ringed ? R + 6 : R })), named, name, { w: s.w, h: s.h, size: 13, seat });
		g.strokeStyle = c.ink2; g.lineWidth = 1;
		for (const { line: v } of names) if (v) { g.beginPath(); g.moveTo(v[0], v[1]); g.lineTo(v[2], v[3]); g.stroke(); }
		for (const i of named) mark(g, ...p[i], R, c[TONE[SIDE[i]]], c.paper, SIDE[i] ? 'square' : 'dot');
		if (ringed >= 0) { g.strokeStyle = picked < 0 ? c.ink : c.hand; g.lineWidth = 2.5; g.beginPath(); g.arc(p[ringed][0], p[ringed][1], R + 5, 0, 7); g.stroke(); }
		if (picked < 0 && !fast) { const b = p[here], a = p[prev < 0 ? here : prev], u = go.current; mark(g, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 5, c.ink, c.paper); }
		for (const t of names) text(g, t.text, t.x, t.y, c.ink, { size: 13, weight: 650, align: 'center', halo: c.paper });
	}
	/* 지도에서 누른 곳과 가장 가까운 사람 */
	function tap(q: { x: number; y: number }) {
		const m = place.current, d = SIDE.map((_, i) => Math.hypot(m[2 * i] - q.x, m[2 * i + 1] - q.y)), i = d.indexOf(Math.min(...d));
		choose(d[i] < 0.22 ? i : -1);
	}
	function choose(i: number) { run.pause(); tie.pause(); hop = 0; go.set(1, { duration: 0 }); picked = picked === i ? -1 : i; }

	/* 식에 넣을 셈: 보이는 문장의 끝에서 한 걸음 더 갈 때, 그리고 곁에 가장 자주 나온 다른 사람이 곁에 나올 확률 */
	const here = $derived(path[path.length - 1]), prev = $derived(path[path.length - 2] ?? -1);
	const next = $derived(prev < 0 ? [] : ways(near, prev, here, h)), back = $derived(next.find((w) => w.kind === 'back')), mates = $derived(next.filter((w) => w.kind === 'near').length), rest = $derived(next.filter((w) => w.kind === 'far').length), sum = $derived(next.reduce((s, w) => s + w.weight, 0));
	const me = $derived(picked < 0 ? path[0] : picked);
	const beside = $derived.by(() => { const c = [...book.C.slice(me * N, me * N + N)], all = c.reduce((s, v) => s + v, 0); if (!all) return null; const j = c.reduce((a, v, i) => (i !== me && (a < 0 || v > c[a]) ? i : a), -1); return { j, seen: c[j] / all, says: guess(book.M, me)[j] }; });

	const tidy = (v: number) => String(+v.toFixed(2)), list = (v: readonly number[]) => (v.length === 2 ? `${josa(name(v[0]), '과')} ${name(v[1])}` : v.map(name).join(', '));
	const astray = $derived(at.flatMap((_, i) => (SIDE[closest(at, i)[0]] !== SIDE[i] ? [i] : [])));
	/* 고른 사람의 가까운 넷이 줄로 이어진 사람인지 */
	const about = $derived.by(() => {
		if (picked < 0 || !done) return '';
		/* 줄이 하나도 없으면 곁에 아무도 나오지 않아 v 가 움직이지 않는다 */
		if (!near[picked].length) return `${josa(name(picked), '은')} 이어진 줄이 없어 문장에 혼자만 나옵니다. 배운 것이 없으니 지도의 자리도 처음에 아무렇게나 받은 그대로입니다.`;
		const me = josa(name(picked), '과'), linked = four.filter((j) => near[picked].includes(j)), across = SIDE[four[0]] !== SIDE[picked];
		if (!linked.length && four.every((j) => near[j].join() === near[picked].join())) return `넷 모두 ${me} 줄이 없지만, 친구가 ${josa(list(near[picked]), '으로')} 똑같아서 한자리에 모였습니다.`;
		const [end, on] = !linked.length ? [`넷 모두 ${me} 줄이 없습니다`, `넷 모두 ${me} 줄이 없고`] : linked.length === 4 ? [`넷 모두 ${me} 줄로 이어져 있습니다`, `넷 모두 ${me} 줄로 이어져 있고`] : [`이 가운데 줄로 이어진 사람은 ${list(linked)}입니다`, `이 가운데 줄로 이어진 사람은 ${list(linked)}이고`];
		return across ? `${on}, 가장 가까운 ${josa(name(four[0]), '은')} 건너편 사람입니다.` : `${end}.`;
	});
	const changed = $derived(done && (edited || lean !== 0 || start !== SEEDS.start));
	const redrawn = $derived(last ? `${josa(name(last.a), '과')} ${name(last.b)} 사이의 줄을 ${last.on ? '이었습니다' : '끊었습니다'}.` : '');
	/* 다 배운 뒤 무엇을 바꾼 이야기를 할지. 고르게 걸을 때의 문장은 지금 줄 위에서 다시 센다 */
	const told = $derived(!changed || picked >= 0 ? '' : lean && (leanLast || !edited) ? 'lean' : edited ? 'line' : 'start');
	const even = $derived(told === 'lean' ? variety(Array.from({ length: ALL }, (_, w) => stroll(near, w, habit(0), SEEDS.seed))) : 0);

	function drawCurve(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, row = CURVE.rows;
		g.fillStyle = alpha(c.ink3, 0.22); g.beginPath(); row.forEach((r) => g.lineTo(s.x(r[0]), s.y(r[2]))); [...row].reverse().forEach((r) => g.lineTo(s.x(r[0]), s.y(r[3]))); g.fill();
		g.strokeStyle = c.ink2; g.lineWidth = 2.2; g.lineJoin = 'round'; g.beginPath(); row.forEach((r) => g.lineTo(s.x(r[0]), s.y(r[1]))); g.stroke();
		g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(s.x(0), s.y(1)); g.lineTo(s.r, s.y(1)); g.stroke(); g.setLineDash([]);
		text(g, '두 편이 완전히 섞임', s.x(0) + 6, s.y(1) + 11, c.ink2, { size: 13, halo: c.paper });
		if (between <= 35) {
			const x = s.x(between), y = s.y(far.ratio), i = Math.max(1, row.findIndex((r) => r[0] >= between)), [a, b] = [row[i - 1], row[i]], line = a[1] + ((b[1] - a[1]) * (between - a[0])) / (b[0] - a[0]);
			/* 선보다 아래에 놓이면 이름도 아래에 적어 선을 가리지 않는다 */
			mark(g, x, y, 6.5, c.model, c.paper); text(g, `지금 ${fmt(far.ratio)}배`, x + 11, far.ratio > 1.35 && far.ratio < line - 0.08 ? y + 14 : y - 13, c.ink, { size: 13, weight: 650, halo: c.paper });
		}
	}
</script>

{#snippet over(s: Scale, t: Tool)}
	{#if picked < 0 && !fast}
		{const o = $derived(t.at(path[0]))}
		{const a = $derived(prev < 0 ? null : t.arc({ a: prev, b: here, width: 2 }, 0))}
		{const w = $derived(a ? along(a, go.current) : [t.at(here).x, t.at(here).y])}
		<circle class="from" cx={o.x} cy={o.y} r={o.r + 5} />
		<circle class="walker" cx={w[0]} cy={w[1]} r="6.5" />
	{/if}
	{#each tags(KARATE.map((_, i) => { const o = t.at(i); return { x: o.x, y: o.y, r: o.r + (i === picked || (picked < 0 && !fast && i === path[0]) ? 6 : 1) }; }), calls, name, { w: s.w, h: s.h, size: 14 }) as g (g.text)}
		{#if g.line}<line class="lead" x1={g.line[0]} y1={g.line[1]} x2={g.line[2]} y2={g.line[3]} />{/if}
		<text class="tag" x={g.x} y={g.y} dy="0.36em">{g.text}</text>
	{/each}
{/snippet}

<Sim
	data={KARATE_SOURCE}
	pre="식 옆의 그래프(줄 수마다 연결망 {CURVE.runs}개), ‘여기까지만 된다’에 적은 {fmt(KEPT.again, 1)}명과 {fmt(KEPT.stay, 1)}명(100번 되풀이한 평균)"
	change={{ from: 'louvain', text: '무리를 나누는 대신 사람마다 숫자 두 개를 배워서, 누가 누구와 얼마나 가까운지까지 나타냅니다.' }}
	legend={[
		{ tone: 'c1', text: '사범 편으로 간 사람' }, { tone: 'c2', text: '회장 편으로 간 사람', mark: 'square' },
		{ tone: 'ink2', text: picked < 0 ? '걸어간 길' : '걸어간 길(굵을수록 자주)', mark: 'line' },
		...(picked < 0 ? [{ tone: 'ink', text: '출발한 사람', mark: 'ring' }, { tone: 'ink', text: '걷는 이' }] as const : [{ tone: 'hand', text: '고른 사람', mark: 'ring' }] as const),
		...(edited ? [{ tone: 'hand', text: gone.length ? '바꾼 줄(점선은 끊은 줄)' : '새로 그은 줄', mark: 'line' }] as const : [])
	]}
	predict={{
		ask: '15번, 16번, 19번, 21번, 23번은 서로 줄이 하나도 없습니다. 다섯 명 모두 친구가 33번과 회장 둘뿐입니다. 다 배운 지도에서 다섯은 어디에 놓일까요?',
		options: ['서로 줄이 없으니 멀찍이 흩어진다', '한자리에 모인다', '33번과 회장을 가운데 두고 둥글게 둘러선다'],
		answer: 1,
		because: '다섯 명은 문장에서 늘 33번이나 회장 곁에 나옵니다. 곁에 나오는 사람이 같으니 지도에서도 같은 쪽으로 끌려갑니다. 배울 때 보는 것은 줄이 아니라 문장입니다.',
		check: '‘해 보기’에서 ‘줄이 없는 다섯 사람 찾기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '두 편 사이에 줄 여섯 개 긋기', look: '줄이 하나 생길 때마다 그 줄로 이어진 두 사람이 가운데로 끌려와, 벌어져 있던 두 편 사이가 메워집니다. 거리는 1.97배에서 1.51배로 줄어듭니다. 모두 친구가 셋 이하이던 사람이라, 새 줄 하나로도 문장에 건너편 사람이 자주 나옵니다.', run: () => { open(); tie.restart(); } },
		{ title: '줄이 없는 다섯 사람 찾기', look: '15번을 골랐습니다. 가장 가까운 넷은 16번, 19번, 21번, 23번입니다. 다섯은 서로 줄이 없는데도 지도에서는 붙어 있습니다. 친구가 33번과 회장으로 똑같아서, 문장에서 곁에 나오는 사람도 비슷하기 때문입니다.', run: () => open({ picked: 14 }) },
		{ title: '처음 자리만 바꿔 다시 배우기', look: '누를 때마다 같은 문장을 다른 자리에서 배우기 시작합니다. 두 편이 놓이는 방향은 달라져도 누가 누구 곁에 있는지는 거의 그대로입니다. 지도의 위아래와 왼쪽 오른쪽에는 뜻이 없고, 점 사이의 거리에만 뜻이 있습니다.', run: () => { const k = start; open({ start: k + 1 }); } },
		{ title: '곁만 맴돌며 걷기', look: '방금 온 사람에게 자꾸 되돌아가서, 한 문장에 나오는 사람이 7.1명에서 4.6명으로 줄었습니다. 그런데도 지도에서는 두 편이 비슷하게 갈라집니다. 이만큼 작은 동아리에서는 걷는 버릇을 고를 수 있는 Node2Vec이 고르게 걷는 DeepWalk보다 나을 것이 없습니다.', run: () => open({ lean: -2 }) }
	]}
>
	{#snippet intro()}
		<p>나중에 사범 편과 회장 편으로 갈라진 가라테 동아리 34명입니다. 친구 줄을 따라 아무렇게나 걸으며 만난 사람을 문장처럼 적고, 편은 알려 주지 않은 채 이 문장만으로 지도 위의 자리를 정합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div class="net">
				<p class="head">동아리 <span>친구 사이를 이은 줄</span>{#if edited}<button type="button" class="undo" onclick={() => { tie.pause(); lines = KARATE_EDGES; last = null; again(); }}>바꾼 줄 되돌리기</button>{/if}</p>
				<Net {dots} {ties} {picked} drag="join" onpick={choose} onjoin={(a, b) => { tie.pause(); join(a, b); }} {over} maxHeight={screen.wide ? 345 : 250}
					label="가라테 동아리 34명과 친구 사이를 이은 줄. 진한 줄이 걸어간 길. 한 사람에서 엔터를 누르고 다른 사람에서 다시 누르면 줄을 잇거나 끊습니다" />
			</div>
			<div class="said">
				<p class="head">{picked < 0 ? '적은 문장' : `${name(picked)}에게서 출발한 문장`} <span>{picked < 0 ? `${count}개` : `${ROUNDS}개 가운데 ${ROWS}개`}</span><span class="end">한 문장에 나온 사람{mine || count > 1 ? ' 평균' : ''} <b class="num">{mine || count > 1 ? fmt(words, 1) : words}명</b></span></p>
				<ol>
					{#each { length: ROWS } as _, r (r)}
						{const row = $derived(rows[r])}
						<li>
							{#each { length: LENGTH } as _, j (j)}
								{const i = $derived(row?.who[j])}
								{#if i === undefined}<span class={{ hole: !!row }}></span>{:else}<span class={[row.who.indexOf(i) < j ? 'same' : TONE[SIDE[i]]]}>{name(i)}</span>{/if}
							{/each}
						</li>
					{/each}
				</ol>
			</div>
			<div class="map">
				<p class="head">지도 <span>문장만 보고 정한 자리</span></p>
				<div class="sheet"><Plot x={[-1.28, 1.28]} y={[-1.16, 1.16]} square axes={false} aspect={1.1} maxHeight={screen.wide ? 345 : 256} label="사람 34명을 놓은 지도. 다른 편까지의 거리가 같은 편까지의 {fmt(far.ratio)}배" draw={drawMap} onpress={tap} cursor="pointer" /></div>
			</div>
			<div class="far">
				<div class="gauge">
					<span>같은 편까지</span><span class="bar"><i class="same" style:width="26%"></i></span><b class="num">1배</b>
					<span>다른 편까지</span><span class="bar"><i class="other" style:width="{Math.min(100, 26 * far.ratio)}%"></i>{#if plain && changed}<i class="was" style:left="{26 * plain.ratio}%"></i>{/if}</span><b class="num">{fmt(far.ratio)}배</b>
				</div>
				<p class="note">지도에서 잰 두 사람 사이의 평균 거리입니다. 가장 가까운 사람이 같은 편인 사람은 34명 가운데 <b class="num">{far.near}</b>명입니다.{#if changed}{' '}점선은 바꾸기 전입니다.{/if}</p>
			</div>
			<p class="note tip">동아리 그림에서 두 사람 사이를 끌면 줄이 이어지고, 이미 있는 줄이면 끊깁니다. 사람을 누르면 그 사람에게서 출발한 문장 열 개를 모아 보입니다.</p>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="걸으며 배우기" step="한 걸음" always />
		<Btn onclick={() => { tie.pause(); cross(); }}>두 편 사이에 줄 긋기</Btn>
		<Slider label="걷는 버릇" bind:value={lean} min={-2} max={2} step={1} f={() => (lean ? `p ${tidy(h.p)}, q ${tidy(h.q)}` : '고르게, p 1, q 1')} ends={['곁을 맴돌기', '멀리 나가기']} onchange={() => { tie.pause(); leanLast = true; again(); }} />
	{/snippet}

	{#snippet now()}
		{#if picked >= 0}
			<p>{#if last}{redrawn}{' '}{:else}{josa(name(picked), '은')} {picked === INSTRUCTOR || picked === PRESIDENT ? '' : `${KARATE_SIDES[SIDE[picked]]}으로 간 사람이고 `}친구가 {near[picked].length}명입니다.{' '}{/if}{done ? '지도에서' : '아직 배우는 중인 지도에서'} {last ? `${josa(name(picked), '과')} ` : ''}가장 가까운 넷은 <b>{list(four)}</b>입니다.</p>
			{#if about}<p>{about}</p>{/if}
		{:else if hop}
			<p>{name(path[0])}에게서 출발해 {hop === 1 ? '첫 이름을 적었습니다.' : `지금 ${name(here)}에게 왔고, 문장에 ${hop}명째 적었습니다.`}</p>
			<p>{#if back}{name(here)}의 친구 {near[here].length}명 가운데 방금 온 {name(prev)}에게 되돌아갈 확률은 <b class="num">{pct(back.chance)}</b>입니다.{:else}{josa(name(path[0]), '은')} 친구가 {near[path[0]].length}명입니다. 다음에 갈 곳은 그 가운데 한 명입니다.{/if}</p>
		{:else if !done}
			{#if last}<p>{redrawn} ‘{run.count ? '이어서' : '걸으며 배우기'}’를 누르면 바뀐 줄을 따라 걷습니다.</p>
			{:else if count === 1}<p>{name(path[0])}에게서 출발해 줄을 따라 아홉 번 옮기며 이름 열 개를 적었습니다. 서로 다른 사람은 <b class="num">{words}</b>명입니다.</p><p>문장 하나로는 지도가 아직 뒤섞여 있어서, 가장 가까운 사람이 같은 편인 사람이 34명 가운데 {far.near}명뿐입니다.</p>
			{:else}<p>문장을 <b class="num">{count}</b>개 적었습니다. 지도에서 다른 편까지의 거리는 같은 편까지의 <b class="num">{fmt(far.ratio)}</b>배입니다.</p><p>가장 가까운 사람이 같은 편인 사람은 처음에 {FIRST}명이었고 지금은 {far.near}명입니다.</p>{/if}
		{:else if plain && told}
			{#if told === 'line'}<p>{#if last}{redrawn}{' '}{/if}두 편을 잇는 줄이 {BETWEEN}개{between === BETWEEN ? ' 그대로입니다' : `에서 ${between}개로 ${between > BETWEEN ? '늘었습니다' : '줄었습니다'}`}.</p>
			{:else if told === 'lean'}<p>한 문장에 나오는 사람이 평균 <b class="num">{fmt(words, 1)}</b>명입니다. 고르게 걸을 때는 {fmt(even, 1)}명이었습니다.</p>
			{:else}<p>같은 문장을 다른 자리에서 배우기 시작했습니다. 가장 가까운 다섯 명 가운데 평균 <b class="num">{fmt(overlap(plain.at, at), 1)}</b>명이 바꾸기 전과 같습니다.</p>{/if}
			<p>다른 편까지의 거리는 같은 편까지의 <b class="num">{fmt(far.ratio)}</b>배(바꾸기 전 {fmt(plain.ratio)}배), 가장 가까운 사람이 같은 편인 사람은 {far.near}명(바꾸기 전 {plain.near}명)입니다.</p>
		{:else}
			<p>누가 어느 편인지 알려 주지 않았는데, 문장 {ALL}개를 배우고 나니 다른 편 사람이 같은 편 사람보다 평균 <b class="num">{fmt(far.ratio)}</b>배 멀리 놓였습니다.</p>
			<p>가장 가까운 사람이 같은 편인 사람은 {FIRST}명에서 {far.near}명으로 늘었습니다.{#if astray.length}{' '}{josa(list(astray), '은')} 건너편 사람 곁에 놓였습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한 사람에게서 출발해 이어진 줄 가운데 하나를 골라 옮겨 갑니다. 아홉 번 옮기면 이름 열 개짜리 문장 하나가 됩니다. 34명이 열 번씩 출발해 문장 {ALL}개를 적습니다.</p>
		<p>그다음은 낱말 벡터를 배울 때와 같습니다. 사람마다 아무 숫자나 두 개씩 주고, 문장에서 그 사람 곁(앞뒤 세 칸)에 누가 나올지 맞히도록 조금씩 고칩니다. 곁에 나온 사람 쪽으로는 당겨지고, 나오지 않은 사람에게서는 밀려납니다. 두 숫자를 가로와 세로로 읽은 것이 지도입니다. 색은 보기 쉽게 나중에 칠했습니다. 여기서는 지도에 바로 그리려고 두 개만 주었지만, 저자들이 공개한 프로그램의 기본값은 128개입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}P(\text{되돌아가기})&=\frac{1/\hand{p}}{1/\hand{p}+\live{a}{4}\times 1+\live{b}{3}\times 1/\hand{q}}\\[7pt]&=\frac{\live{w}{1}}{\live{s}{8}}=\model{\live{c}{0.13}}\end{aligned}`} live={{ a: back ? String(mates) : '–', b: back ? String(rest) : '–', w: back ? tidy(back.weight) : '–', s: back ? tidy(sum) : '–', c: back ? fmt(back.chance) : '–' }} say="방금 온 사람에게 되돌아갈 확률은 1 나누기 p를, 갈 수 있는 모든 사람의 세기를 더한 값으로 나눈 것">
			{#if back}{picked < 0 ? '지금 걷는 이는' : '맨 위 문장의 끝에서'} {josa(name(prev), '을')} 거쳐 {name(here)}에게 와 있습니다. 한 걸음 더 갈 때 {name(here)}의 친구마다 세기를 매기고 그 비율대로 고릅니다. 방금 온 {name(prev)}에게 되돌아가기는 1/p, {josa(name(prev), '과')}도 친구인 {mates}명은 1, 나머지 {rest}명은 1/q입니다.{/if} p가 작으면 자꾸 되돌아가고 q가 작으면 멀리 나갑니다. 둘 다 1이면 고르게 고르는 DeepWalk입니다.
		</Formula>
		<Formula html={tex`P(j\mid i)=\frac{e^{\,\model{v_i}\cdot u_j+b_j}}{\sum_k e^{\,\model{v_i}\cdot u_k+b_k}}=\model{\live{p}{0.12}}`} live={{ p: beside ? fmt(beside.says) : '–' }} say="사람 i의 곁에 j가 나올 확률은, i의 벡터 v와 j의 벡터 u를 곱해 더하고 b를 더한 값을 지수로 올린 다음, 모든 사람의 것을 더한 값으로 나눈 것">
			{#if beside}{name(me)} 곁에 {josa(name(beside.j), '이')} 나올 확률입니다. 지금까지 적은 문장에서 세면 {fmt(beside.seen)}입니다. 이 두 값이 가까워지도록 고칩니다.{:else}사람 i의 곁에 j가 나올 확률입니다. 문장에서 센 비율과 가까워지도록 고칩니다.{/if} 지도의 점이 <span class="k-model">v</span>이고, 곁에 나올 때 쓰는 u와 b는 따로 배웁니다. v와 u를 함께 돌려도 곱은 그대로여서 지도의 방향에는 뜻이 없습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0, 36]} y={[0.66, 3.8]} xticks={[0, 11, 17, 25, 35]} yticks={[1, 2, 3]} fy={(v) => `${v}배`} xlabel="두 편을 잇는 줄의 수" ylabel="다른 편까지의 거리" aspect={1.5} maxHeight={300} label="두 편을 잇는 줄이 많을수록 지도에서 다른 편까지의 거리가 줄어드는 그래프" draw={drawCurve} />
		<p class="note">두 편을 잇는 줄을 아무렇게나 끊거나 더 그은 연결망을, 줄 수마다 {CURVE.runs}개씩 걸어 배운 결과입니다. 선은 평균, 띠는 가운데 80개가 든 범위입니다. 원래 동아리에는 그런 줄이 {BETWEEN}개 있고, 여섯 개를 더하면 1.99배가 1.69배로 떨어집니다. 친구가 적은 사람끼리 이으면 이보다 더 떨어집니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>이 동아리는 모두 다섯 걸음 안에 이어질 만큼 작아서, 어떤 버릇으로 걸어도 곁에 나오는 사람이 비슷합니다. 같은 버릇으로 다시 걸으면 가장 가까운 다섯 명 가운데 평균 {fmt(KEPT.again, 1)}명이 그대로인데, 버릇을 ‘곁을 맴돌기’ 끝까지 옮겨도 {fmt(KEPT.stay, 1)}명이 그대로입니다. 저자들은 훨씬 큰 연결망 여러 개에서는 버릇을 알맞게 고른 쪽이 DeepWalk보다 나았다고 보고했습니다.</p>
		<p>새 회원이 들어오면 지도에 그 사람의 자리가 없어서, 다시 걷고 다시 배워야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2014년 페로치와 동료들이 연결망 위를 아무렇게나 걸은 길을 문장처럼 다루는 DeepWalk를 냈습니다. 2016년 그로버와 레스코베츠는 걷는 방식을 조절해 여러 가지 이웃 관계를 담으려고 Node2Vec을 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: minmax(0, 1.36fr) minmax(0, 1fr); gap: 12px 22px; align-items: start; }
	.net { grid-area: 1 / 1; }
	.map { grid-area: 1 / 2; }
	.said { grid-area: 2 / 1; }
	.far { grid-area: 2 / 2; }
	.tip { grid-area: 3 / 1 / auto / 3; }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; font-size: 15px; font-weight: 650; }
	.head span { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.head .end { margin-left: auto; }
	.head b { color: var(--ink); }
	.sheet { border: 1px solid var(--rule2); }
	.note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.undo { margin-left: auto; padding: 0; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 600; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	ol { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
	li { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 3px; height: 24px; }
	li span { font-size: 13px; line-height: 24px; text-align: center; white-space: nowrap; color: var(--ink); }
	li .c1 { background: color-mix(in oklab, var(--c1) 24%, var(--paper)); }
	li .c2 { background: color-mix(in oklab, var(--c2) 26%, var(--paper)); }
	li .same { color: var(--ink3); }
	li .hole { border-bottom: 1px solid var(--rule2); }
	.gauge { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px 10px; align-items: center; margin: 4px 0 8px; font-size: 14px; }
	.gauge b { font-size: 16px; text-align: right; }
	.bar { position: relative; height: 18px; background: var(--rule); }
	.bar i { position: absolute; inset: 0 auto 0 0; transition: width 0.5s; }
	.bar .same { background: var(--ink3); }
	.bar .other { background: var(--model); }
	.bar .was { inset: -4px auto -4px 0; width: 0; border-left: 2px dashed var(--ink); }
	.from { fill: none; stroke: var(--ink); stroke-width: 2.5; pointer-events: none; }
	.lead { stroke: var(--ink2); stroke-width: 1; pointer-events: none; }
	.tag { font-size: 14px; font-weight: 650; text-anchor: middle; fill: var(--ink); stroke: var(--paper); stroke-width: 4; stroke-linejoin: round; paint-order: stroke; pointer-events: none; }
	.walker { fill: var(--ink); stroke: var(--paper); stroke-width: 2; pointer-events: none; }
	@media (max-width: 760px) {
		.both { grid-template-columns: minmax(0, 1fr); gap: 10px; }
		.net, .map, .said, .far, .tip { grid-area: auto; }
		.head { margin-bottom: 4px; }
	}
	@media (max-width: 699px) { li:nth-child(n + 3) { display: none; } }
	@media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
</style>
