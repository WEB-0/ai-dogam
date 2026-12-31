<script lang="ts">
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Formula, Runner, clamp, tex, fmt, josa, diverge, mark, MARKS, text, theme, GROUP, type Scale } from '#kit';
	import { BOOK_GROUPS, BOOKS, RATING_SOURCE, RATINGS } from '../../data/ratings';
	import Table, { type Geo } from '../../worlds/taste/Table.svelte';
	import { average, BOOK_MEAN, miss, N_BOOKS, READERS, SEEN, star } from '../../worlds/taste/table';
	import { guess as ask, nearest, rank } from '../collaborative/algo';
	import { KNOWN, learn, MEAN, score, settle, STEPS } from './algo';

	const HERE = [1.2, 0.2], THERE = [-1.2, -0.2]; // 처음 내 자리와 맞은편
	let K = $state(2);
	let penalty = $state(true);
	/* null 이면 다 배운 결과를, 숫자이면 그 걸음까지 배운 중간을 보여 준다 */
	let at = $state<number | null>(null);
	/* 고른 칸. v 가 −1 이면 ‘나’의 줄이고, i 가 null 이면 내 별점이 가장 높은 책이다 */
	let pick = $state.raw<{ v: number; i: number | null }>({ v: -1, i: null });
	/* 지도에 놓인 나의 자리와, 숫자를 재는 축이 돌아간 각도 */
	const me = new Tween([...HERE], { easing: cubicInOut });
	const angle = new Tween(0, { easing: cubicInOut });
	let moved = $state(false); // 나를 한 번이라도 옮겼는가
	const slow = (ms: number) => ({ duration: prefersReducedMotion.current ? 0 : ms });

	const m = $derived(settle(learn(K, penalty), [4, 5, 6, 7], [8, 9, 10, 11]));
	const run = new Runner({
		rate: 12,
		step() { at = (at ?? 0) + 1; run.rate = at < 36 ? 12 : 40; return at < STEPS; },
		reset() { at = null; run.rate = 12; }
	});
	const over = $derived(at === null || run.done);
	const t = $derived(at ?? STEPS);
	const s = $derived(m.states[t]);
	const view = $derived(Math.max(1.72, 1.12 * Math.max(...[...m.states[STEPS].q, ...m.states[STEPS].p].map(Math.abs))));

	/* 화면에 적는 숫자. 첫째와 둘째는 돌려 놓은 축에서 잰다 */
	const flat = $derived(K < 2 ? 0 : angle.current);
	const cos = $derived(Math.cos(flat)), sin = $derived(Math.sin(flat));
	const read = $derived((a: Float64Array, n: number, k: number) => { const x = a[n * K], y = K > 1 ? a[n * K + 1] : 0; return k === 0 ? x * cos + y * sin : k === 1 ? y * cos - x * sin : a[n * K + k]; });
	const mine = $derived((k: number) => { const [x, y] = me.current; return k === 0 ? x * cos + (K > 1 ? y : 0) * sin : k === 1 ? y * cos - x * sin : 0; });
	/* 내 별점: 전체 평균 + 책의 인기 + 숫자끼리 곱해 더한 값 */
	const my = $derived(BOOKS.map((_, i) => MEAN + s.bi[i] + me.current[0] * s.q[i * K] + (K > 1 ? me.current[1] * s.q[i * K + 1] : 0)));
	const like = $derived(my.reduce((b, v, i) => (v > my[b] ? i : b), 0)), hate = $derived(my.reduce((b, v, i) => (v < my[b] ? i : b), 0));
	const book = $derived(pick.i ?? like);
	const who = (v: number) => (v < 0 ? '나' : `독자 ${v + 1}`);
	/* 고른 칸의 셈 */
	const sum = $derived.by(() => {
		const own = pick.v < 0, a = Array.from({ length: own ? Math.min(K, 2) : K }, (_, k) => (own ? mine(k) : read(s.p, pick.v, k))), b = Array.from({ length: K }, (_, k) => read(s.q, book, k));
		return { a, b, ground: MEAN + s.bi[book] + (own ? 0 : s.bu[pick.v]), all: own ? my[book] : score(s, K, pick.v, book) };
	});
	/* 셈은 두 자리까지 적는다. 한 자리로 줄이면 적힌 숫자로 셈한 답이 세 칸에 한 칸꼴로 어긋난다 */
	const par = (v: number) => { const w = fmt(v, 2); return /\d/.test(w[0]) ? w : `(${w})`; };

	/* 다른 방법의 틀린 정도. 이웃 방식은 협업 필터링 편에서 여덟 명에게 물은 것 */
	const byMean = miss((_, i) => BOOK_MEAN[i]);
	const orders = SEEN.map((row, u) => rank(row, SEEN, false, u));
	const byNear = miss((u, i) => ask(SEEN[u], SEEN, nearest(orders[u], 8), i)?.value ?? average(SEEN[u]));
	const bars = $derived([
		{ label: '책마다 평균으로', value: byMean, tone: 'ink3' as const },
		{ label: '이웃 8명에게', value: byNear, tone: 'ink3' as const },
		{ label: `숫자 ${K}개씩으로`, value: m.hidden[t], tone: 'model' as const }
	]);

	/* 표 둘레의 숫자와 내 별점. 숫자가 셋부터는 칸이 좁아 색만 칠한다 */
	const MINE = 82, STEP = 15;
	const plain = $derived(K < 3), ROW = $derived(plain ? 17 : 12);
	const ABOVE = $derived(K * ROW + 10 + MINE);
	const wide = $derived(plain ? 29 : 15), thin = $derived(plain ? 25 : 9);
	const cell = (g: CanvasRenderingContext2D, v: number, x: number, y: number, w: number, h: number) => {
		g.fillStyle = diverge(theme.c, v / 1.7);
		g.fillRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
		if (plain && w > 20) text(g, fmt(v, 1), x + w / 2, y + h / 2 + 0.7, Math.abs(v) > 0.95 ? theme.c.paper : theme.c.ink, { size: w < 27 ? 11 : 12, weight: 550, align: 'center' });
	};
	const ly = (g: Geo, v: number) => g.a + K * ROW + 10 + 9 + (5 - v) * STEP;
	function sheet(g: CanvasRenderingContext2D, geo: Geo) {
		const c = theme.c, w = geo.small ? thin : wide;
		for (let i = 0; i < N_BOOKS; i++) {
			for (let k = 0; k < K; k++) cell(g, read(s.q, i, k), geo.x(i), geo.a + 2 + k * ROW, geo.cw, ROW);
			g.fillStyle = c.rule2;
			for (let v = 1; v <= 5; v++) { g.beginPath(); g.arc(geo.cx(i), ly(geo, v), 1.6, 0, 7); g.fill(); }
			const y = ly(geo, star(my[i])), bw = Math.min(28, geo.cw - 1);
			g.fillStyle = c.model;
			g.fillRect(geo.cx(i) - bw / 2, y - 8, bw, 16);
			/* 휴대전화에서는 칸이 숫자(너비 16)보다 좁다. 높이는 그대로 두고 너비만 줄여 이웃 칸에 가리지 않게 한다 */
			g.save(); g.translate(geo.cx(i), y + 0.7); g.scale(Math.min(1, (bw - 1.5) / 16), 1);
			text(g, fmt(star(my[i]), 1), 0, 0, c.paper, { size: geo.cw < 20 ? 11 : 12, weight: 650, align: 'center' });
			g.restore();
		}
		for (let v = 0; v < READERS; v++) for (let k = 0; k < K; k++) cell(g, read(s.p, v, k), geo.l - 6 - (K - k) * w, geo.y(v), w, geo.rh(v));
	}

	/* 지도: 책과 독자를 첫째, 둘째 숫자의 자리에 놓는다. 숫자가 하나면 세로는 겹치지 않게 벌려 놓기만 한다 */
	const spread = (i: number) => (1.5 - BOOKS[i].group) * 0.62 + ((i % 4) - 1.5) * 0.1;
	const px = $derived((i: number) => s.q[i * K]), py = $derived((i: number) => (K > 1 ? s.q[i * K + 1] : spread(i)));
	function map(g: CanvasRenderingContext2D, z: Scale) {
		const c = z.c;
		for (let u = 0; u < READERS; u++) mark(g, z.x(s.p[u * K]), z.y(K > 1 ? s.p[u * K + 1] : -1.45), 3, c.rule2);
		if (pick.v >= 0) mark(g, z.x(s.p[pick.v * K]), z.y(K > 1 ? s.p[pick.v * K + 1] : -1.45), 6, c.ink3, c.ink);
		for (let i = 0; i < N_BOOKS; i++) mark(g, z.x(px(i)), z.y(py(i)), i === book ? 9 : 6.5, c[GROUP[BOOKS[i].group]], i === book ? c.ink : c.paper, MARKS[BOOKS[i].group]);
	}
	/* 무리 이름은 그 책들의 가운데에서 바깥쪽으로 조금 비켜 적는다 */
	const names = $derived(BOOK_GROUPS.map((name, k) => {
		const x = [0, 1, 2, 3].reduce((a, j) => a + px(k * 4 + j), 0) / 4, ys = [0, 1, 2, 3].map((j) => py(k * 4 + j));
		const xs = [0, 1, 2, 3].map((j) => px(k * 4 + j)), far = xs.indexOf(Math.max(...xs)), near = xs.indexOf(Math.min(...xs));
		/* 숫자가 하나면 줄의 빈 쪽에, 19세기 소설은 가장 오른쪽 책의 옆에, 나머지는 아래에 */
		if (K < 2) return x > 0.8 ? { name, x: xs[near], y: ys[1], dx: -14, dy: 0, side: 'end' as const } : { name, x: xs[far], y: ys[1], dx: 14, dy: 0, side: 'start' as const };
		return k === 2 ? { name, x: xs[far], y: ys[far], dx: 13, dy: 0, side: 'start' as const } : { name, x, y: Math.min(...ys), dx: 0, dy: 24, side: 'middle' as const };
	}));
	/* 축 끝에 붙이는 이름의 자리. 그림 밖으로 나가지 않게 한다 */
	function tip(z: Scale, x: number, y: number) {
		const a = z.x(x), b = z.y(y), steep = Math.abs(x) < Math.abs(y) * 0.4;
		return steep ? { x: a + 8, y: y > 0 ? b + 10 : b - 2, side: 'start' as const } : { x: clamp(a, z.l + 15, z.r - 15), y: y < -0.2 ? b + 23 : b - 14, side: 'middle' as const };
	}
	function go(kk: number, pen: boolean) { K = kk; penalty = pen; pick = { v: -1, i: null }; run.reset(); }
</script>

{#snippet sign(k: number)}<svg class="sign" width="12" height="12" viewBox="-7 -7 14 14" aria-hidden="true">{#if k === 0}<circle r="5.5" fill="var(--c1)" />{:else if k === 1}<path d="M0-6 6 5H-6Z" fill="var(--c2)" />{:else if k === 2}<rect x="-5" y="-5" width="10" height="10" fill="var(--c3)" />{:else}<path d="M0-6.5 6.5 0 0 6.5-6.5 0Z" fill="var(--c4)" />{/if}</svg>{/snippet}

{#snippet overlay(g: Geo)}
	{const w = $derived(g.small ? thin : wide)}
	{const edge = $derived(g.l - 6 - K * w)}
	<text class="cap" x={g.l - 8} y={g.a + 2 + (K * ROW) / 2} dy="0.36em" text-anchor="end">{g.small ? '책' : '책의 숫자'}</text>
	<text class="cap" x={g.l - 8} y={g.t - 6} text-anchor="end">{g.small ? '독자' : '독자의 숫자'}</text>
	<text class="me" x={g.l - 8} y={ly(g, 4)} dy="0.36em" text-anchor="end">나</text>
	<text class="mine" x={g.l - 8} y={ly(g, 2.5)} dy="0.36em" text-anchor="end">{fmt(mine(0), 1)}{K > 1 ? `, ${fmt(mine(1), 1)}` : ''}</text>
	{#each SEEN as _, v (v)}<text class="cap" x={edge - 4} y={g.cy(v)} dy="0.36em" text-anchor="end">{v + 1}</text>{/each}
	{#if pick.v < 0}<rect class="focus" x={g.x(book) - 1} y={ly(g, 5) - 10} width={g.cw + 2} height={4 * STEP + 20} />
	{:else}<rect class="focus" x={g.x(book) - 1} y={g.y(pick.v) - 1} width={g.cw + 2} height={g.rh(pick.v) + 2} /><rect class="focus" x={edge - 1} y={g.y(pick.v) - 1} width={K * w + 2} height={g.rh(pick.v) + 2} />{/if}
	<rect class="focus" x={g.x(book) - 1} y={g.a + 1} width={g.cw + 2} height={K * ROW + 2} />
{/snippet}

{#snippet plane(z: Scale)}
	{const R = $derived(view * 0.93)}
	{#if K > 1}
		{#each [0, 1] as k (k)}
			{const dx = $derived(k ? -sin : cos)}
			{const dy = $derived(k ? cos : sin)}
			<path class="axis" d="M{z.x(-R * dx)} {z.y(-R * dy)}L{z.x(R * dx)} {z.y(R * dy)}" />
			{#each view > 2.4 ? [-3, -2, -1, 1, 2, 3] : [-1, 1] as v (v)}{#if Math.abs(v) < R}<path class="axis" d="M{z.x(v * dx) - 4 * dy} {z.y(v * dy) - 4 * dx}l{8 * dy} {8 * dx}" /><text class="tick" x={z.x(v * dx) + 13 * dy} y={z.y(v * dy) + 13 * dx} dy="0.36em" text-anchor="middle">{fmt(v, 0)}</text>{/if}{/each}
		{/each}
		{const p = $derived(tip(z, R * cos, R * sin))}
		{const q = $derived(tip(z, -R * sin, R * cos))}
		<text class="turn" x={p.x} y={p.y} text-anchor={p.side}>첫째</text>
		<text class="tick strong" x={q.x} y={q.y} text-anchor={q.side}>둘째</text>
	{:else}
		<path class="axis" d="M{z.x(-R)} {z.y(-1.2)}H{z.x(R)}" />
		{#each [-1, 0, 1] as v (v)}<path class="axis" d="M{z.x(v)} {z.y(-1.2) - 4}v8" /><text class="tick" x={z.x(v)} y={z.y(-1.2) + 15} text-anchor="middle">{fmt(v, 0)}</text>{/each}
	{/if}
	{#each names as n (n.name)}<text class="name" x={z.x(n.x) + n.dx} y={z.y(n.y) + n.dy} dy={n.dy ? undefined : '0.36em'} text-anchor={n.side}>{n.name}</text>{/each}
	{#if pick.v >= 0}
		{const left = $derived(s.p[pick.v * K] < me.current[0])}
		<text class="name" x={z.x(s.p[pick.v * K]) + (K < 2 ? 0 : left ? -11 : 11)} y={z.y(K > 1 ? s.p[pick.v * K + 1] : -1.45) + (K < 2 ? 21 : 0)} dy={K < 2 ? undefined : '0.36em'} text-anchor={K < 2 ? 'middle' : left ? 'end' : 'start'}>{who(pick.v)}</text>
	{/if}
	<!-- 벌점을 끄면 숫자가 커져 책이 ‘나’ 바로 위까지 온다. 글자가 책을 덮으므로 그때는 적지 않는다 -->
	{#if !moved && over && penalty}<text class="turn" x={z.x(me.current[0])} y={z.y(K > 1 ? me.current[1] : -1.2) - 20} text-anchor="middle">끌어 보세요</text>{/if}
	{#if K > 1}<Handle s={z} x={R * cos} y={R * sin} r={7} label="숫자를 재는 축을 돌리는 손잡이" onmove={(p) => angle.set(Math.atan2(p.y, p.x), { duration: 0 })} />{/if}
	<Handle s={z} x={me.current[0]} y={K > 1 ? me.current[1] : -1.2} axis={K > 1 ? 'both' : 'x'} r={12} inner="나" label="지도 위의 나" bx={[-view * 0.95, view * 0.95]} by={[-view * 0.95, view * 0.95]} onmove={(p) => { moved = true; me.set([p.x, K > 1 ? p.y : me.current[1]], { duration: 0 }); if (pick.v >= 0) pick = { v: -1, i: null }; }} />
{/snippet}

<Sim
	data={RATING_SOURCE}
	change={{ from: 'collaborative', text: '닮은 사람을 그때그때 찾지 않고, 모든 독자와 책을 숫자 몇 개로 바꾸어 둡니다.' }}
	legend={[{ tone: 'hand', text: '끌어서 옮기는 것' }, { tone: 'model', text: '숫자를 곱하고 더해 어림한 별점', mark: 'square' }, { tone: 'ink', text: '독자가 준 별점', mark: 'area' }, { tone: 'err', text: '0보다 작은 숫자(크면 파랑)', mark: 'square' }, { tone: 'rule2', text: '지도의 작은 점은 독자' }]}
	predict={{
		ask: '별점만 보고 독자와 책마다 숫자를 두 개씩 배웠습니다. 배운 숫자는 무엇을 뜻할까요?',
		options: ['첫째는 로맨스, 둘째는 역사처럼 장르를 뜻한다', '표에서 가장 인기 있는 두 장르를 뜻한다', '정해진 뜻이 없다. 숫자가 모두 바뀌어도 별점은 같을 수 있다'],
		answer: 2,
		because: '숫자를 재는 축을 통째로 돌리면 독자와 책의 숫자가 모두 바뀝니다. 그런데 곱해서 더한 별점은 그대로입니다. 어느 쪽이 맞는 숫자인지 정해 주는 것은 없습니다. 이름은 사람이 결과를 보고 나중에 붙입니다.',
		check: '지도에서 ‘첫째’라고 적힌 주황 손잡이를 돌리며 표의 숫자와 파란 별점을 견주어 보세요.'
	}}
	tries={[
		{ title: '나를 맞은편으로 옮기기', look: '내 숫자 두 개만 바뀌었는데 책 16권의 별점이 한꺼번에 움직입니다. 트와일라잇은 4.8에서 1.9로 떨어지고 1984는 1.8에서 4.8로 올라갑니다.', run: () => { moved = true; go(2, true); angle.set(0, slow(0)); me.set(HERE, slow(0)); me.set(THERE, slow(1600)); } },
		{ title: '숫자를 재는 축 돌리기', look: '표 둘레의 숫자가 모두 바뀝니다. 빈칸의 파란 별점과 내 별점은 하나도 움직이지 않습니다. 점들 사이의 자리가 그대로이기 때문입니다.', run: () => { go(2, true); angle.set(0, slow(0)); angle.set(2.2, slow(2600)); } },
		{ title: '벌점 없이 숫자 다섯 개씩 배우기', look: '보이는 별점에서 틀린 정도는 0.12까지 줄어드는데, 가린 별점에서는 1.16에서 1.26으로 오히려 커집니다. 책마다 평균을 적어 넣는 것(1.22)보다 못합니다. 보이는 칸을 외워 버린 탓입니다.', run: () => { go(5, false); angle.set(0, slow(0)); run.play(); } }
	]}
>
	{#snippet intro()}
		<p>독자 24명과 책 16권의 별점표에는 빈칸이 많습니다. 독자와 책을 저마다 숫자 몇 개로 바꾸고, 그 숫자들을 곱해서 더하면 별점이 나오게 하려고 합니다. 숫자를 얼마로 할지는 아무도 알려 주지 않습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div class="sheet"><Table label="별점표. 표 둘레에 독자와 책의 숫자가 있다" value={(v, i) => SEEN[v][i]} guess={(v, i) => star(score(s, K, v, i))} body={348} above={ABOVE} left={[Math.max(76, 30 + K * wide), 22 + K * thin]} picked={book} onpick={(i, v) => (pick = { v: v ?? -1, i })} draw={sheet} {sign}>{#snippet children(g)}{@render overlay(g)}{/snippet}</Table></div>
			<div class="side">
				<Plot x={[-view, view]} y={[-view, view]} axes={false} aspect={1} maxHeight={350} label="책과 독자를 숫자 두 개의 자리에 놓은 지도" draw={map}>{#snippet children(z)}{@render plane(z)}{/snippet}</Plot>
				<p class="note">{K < 2 ? '위아래 자리는 겹치지 않게 벌려 놓은 것입니다.' : K < 3 ? '가까이 놓인 책일수록 같은 사람들이 좋아합니다.' : `숫자 ${K}개 가운데 첫째와 둘째만으로 그린 지도입니다.`}</p>
				<p class="err">가린 별점 154개에서 틀린 정도 <small>짧을수록 잘 맞힌 것</small></p>
				<ul>{#each bars as b (b.label)}<li><span>{b.label}</span><i style:width="{(b.value / 1.4) * 100}%" style:background="var(--{b.tone})"></i><b class="num">{fmt(b.value, 2)}</b></li>{/each}</ul>
				<p class="err">{pick.v < 0 ? '내가' : josa(who(pick.v), '이')} {BOOKS[book].title}에 줄 별점</p>
				<p class="calc num">{fmt(sum.ground, 2)}{#each sum.a as a, k (k)}&ensp;<span class="part">+&ensp;<span class={{ own: pick.v < 0 }}>{par(a)}</span> × {par(sum.b[k])}</span>{/each}&ensp;<span class="part">=&ensp;<b>{fmt(sum.all, 1)}</b>{#if sum.all > 5.05}<small>5점까지라 5.0</small>{:else if sum.all < 0.95}<small>1점부터라 1.0</small>{/if}</span></p>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 배우기" step="한 걸음" />
		<Slider label="숫자 개수" bind:value={K} min={1} max={5} f={(v) => v + '개씩'} onchange={() => run.reset()} />
		<Toggle label="숫자가 커지면 벌점 주기" bind:checked={penalty} onchange={() => run.reset()} />
	{/snippet}

	{#snippet now()}
		{#if !over}
			<p><b class="num">{t}</b>걸음째입니다. 보이는 별점 {KNOWN.length}개에서 틀린 만큼이 줄어드는 쪽으로 숫자 {(READERS + N_BOOKS) * K}개를 조금씩 고치고 있습니다.</p>
			<p>가린 별점에서 틀린 정도는 {fmt(m.hidden[0], 2)}에서 <b class="num">{josa(fmt(m.hidden[t], 2), '으로')}</b> {m.hidden[t] > m.hidden[0] + 0.02 ? '오히려 커졌습니다.' : '바뀌었습니다.'}</p>
		{:else if pick.v < 0}
			<p>지도에서 내 자리는 ({Array.from({ length: Math.min(K, 2) }, (_, k) => fmt(mine(k), 1)).join(', ')})입니다. 이 자리의 사람은 <b>{BOOKS[like].title}</b>에 가장 높은 별점(<b class="num">{fmt(star(my[like]), 1)}</b>)을, <b>{BOOKS[hate].title}</b>에 가장 낮은 별점(<b class="num">{fmt(star(my[hate]), 1)}</b>)을 줄 것으로 나옵니다.</p>
			<p>가린 별점에서 틀린 정도는 <b class="num">{fmt(m.hidden[t], 2)}</b>입니다.</p>
		{:else}
			<p>{josa(who(pick.v), '이')} <b>{BOOKS[book].title}</b>에 줄 별점은 <b class="num">{fmt(star(sum.all), 1)}</b>입니다. {SEEN[pick.v][book] ? `실제로 준 별점은 ${SEEN[pick.v][book]}점입니다.` : `가려 둔 진짜 별점은 ${RATINGS[pick.v][book]}점입니다.`}</p>
			<p>가린 별점에서 틀린 정도는 <b class="num">{fmt(m.hidden[t], 2)}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>숫자를 네모나게 늘어놓은 표를 행렬이라고 합니다. 행렬 분해는 큰 별점표를 독자의 숫자표와 책의 숫자표 둘로 나눕니다. 두 표에서 첫째는 첫째끼리, 둘째는 둘째끼리 곱해 더합니다. 부호가 같으면 별점이 오르고 다르면 내려갑니다. 여기에 전체 평균, 그 독자가 후하게 주는 버릇, 그 책의 인기를 보태면 예상 별점입니다.</p>
		<p>숫자는 아무렇게나 정한 작은 값에서 시작해, 보이는 별점에서 틀린 만큼이 줄어드는 쪽으로 조금씩 고쳐 갑니다. 너무 커지지 않게 크기에 벌점도 매깁니다. 장르를 알려 준 적이 없는데도 같은 사람들이 좋아한 책은 숫자가 비슷해집니다.</p>
		<p>빈칸 154개는 진짜 별점을 일부러 가려 둔 자리입니다. 그곳에서 틀린 만큼을 제곱해 평균 내고 제곱근을 씌운 값이 <b>틀린 정도</b>입니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if K === 1}
			<Formula html={tex`\model{\hat r}=b+p_1q_1=\live{b}{3.40}+\hand{\live{p1}{1.20}}\times\live{q1}{1.20}=\model{\live{r}{4.8}}`} live={{ b: fmt(sum.ground, 2), p1: par(sum.a[0]), q1: par(sum.b[0]), r: fmt(sum.all, 1) }} say="예상 별점은 기본 점수에 독자의 숫자와 책의 숫자를 곱해 더한 값">{@render read1()}</Formula>
		{:else if sum.a.length > 2}
			<Formula html={tex`\begin{aligned}\model{\hat r}&=b+p_1q_1+p_2q_2+\cdots\\&=\live{b}{3.40}+\hand{\live{p1}{1.20}}\times\live{q1}{1.20}\\&\quad+\hand{\live{p2}{0.20}}\times\live{q2}{0.20}+\cdots\\&=\model{\live{r}{4.8}}\end{aligned}`} live={{ b: fmt(sum.ground, 2), p1: par(sum.a[0]), q1: par(sum.b[0]), p2: par(sum.a[1]), q2: par(sum.b[1]), r: fmt(sum.all, 1) }} say="예상 별점은 기본 점수에 첫째 숫자끼리, 둘째 숫자끼리, 또 그다음 숫자끼리 곱한 값을 모두 더한 것">{@render read1()}</Formula>
		{:else}
			<Formula html={tex`\begin{aligned}\model{\hat r}&=b+p_1q_1+p_2q_2\\&=\live{b}{3.40}+\hand{\live{p1}{1.20}}\times\live{q1}{1.20}\\&\quad+\hand{\live{p2}{0.20}}\times\live{q2}{0.20}\\&=\model{\live{r}{4.8}}\end{aligned}`} live={{ b: fmt(sum.ground, 2), p1: par(sum.a[0]), q1: par(sum.b[0]), p2: par(sum.a[1]), q2: par(sum.b[1]), r: fmt(sum.all, 1) }} say="예상 별점은 기본 점수에 첫째 숫자끼리, 둘째 숫자끼리 곱한 값을 더한 것">{@render read1()}</Formula>
		{/if}
		<Formula html={tex`\sum_{\text{보이는 칸}}(r-\model{\hat r})^2+\live{w}{2}\Big(\sum p^2+\sum q^2\Big)`} live={{ w: penalty ? '2' : '0' }} say="보이는 칸에서 틀린 만큼의 제곱을 모두 더하고, 숫자의 제곱을 모두 더해 벌점의 세기를 곱한 값을 보탠 것">
			배우는 동안 줄이는 값입니다. r은 진짜 별점이고 뒤의 괄호가 벌점입니다. {penalty ? '버릇과 인기에도 비슷한 벌점이 붙습니다.' : '지금은 벌점을 꺼서 0을 곱합니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="걸음마다 보이는 별점과 가린 별점에서 틀린 정도" height={270} x={[0, STEPS]} y={[0, 1.4]} xlabel="배운 걸음" ylabel="틀린 정도 (점)" hline={{ at: byMean, text: `책마다 평균으로 채우면 ${fmt(byMean, 2)}` }} vline={over ? undefined : { at: t, text: `${t}걸음` }}
			series={[{ name: '가린 별점', tone: 'model', data: m.hidden }, { name: '보이는 별점', tone: 'ink3', dash: true, data: m.shown }]} />
	{/snippet}

	{#snippet limit()}
		<p>숫자에는 이름이 없습니다. ‘로맨스를 좋아하는 정도’ 같은 이름은 사람이 지도를 보고 붙인 것입니다. 별점이 하나도 없는 독자나 책은 숫자를 정하지 못합니다.</p>
		<p>독자가 24명뿐인 이 표에서는 숫자를 하나만 두어도(0.96) 두 개씩 둔 것(0.95)과 틀린 정도가 비슷해서, 몇 개가 알맞은지 가리기 어렵습니다. 처음에 아무렇게나 정하는 숫자를 바꾸어 마흔 번 끝까지 배워 보면 열여덟 번은 다른 답에 닿습니다. 틀린 정도는 똑같이 0.95인데, 별점이 2점 넘게 달라지는 칸도 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2006년 넷플릭스가 영화 평점을 더 잘 맞히는 방법을 찾는 대회인 넷플릭스 프라이즈를 열었습니다. 참가자 가운데 사이먼 펑크가 평점표를 작은 표 두 개로 나누는 방법을 블로그에 공개했고, 이 방법은 다른 참가자들에게 퍼졌습니다. 2009년 코런과 동료들이 이를 글로 정리했습니다.</p>
	{/snippet}
</Sim>

{#snippet read1()}
	<span class="k-model">r̂은 {pick.v < 0 ? '나의' : josa(who(pick.v), '이') + ' 줄'} 『{BOOKS[book].title}』 예상 별점</span>입니다. b는 전체 평균에 {pick.v < 0 ? '책의 인기를' : '버릇과 인기를'} 보탠 기본 점수, <span class="k-hand">p는 {who(pick.v)}의 숫자</span>, q는 책의 숫자입니다.{K < 3 ? '' : pick.v < 0 ? ' 나는 지도에서 두 숫자만 정하고 나머지는 0으로 둡니다.' : ['', '', '', ' 셋째 숫자도 같은 방법으로 곱해 더합니다.', ' 셋째와 넷째 숫자도 같은 방법으로 곱해 더합니다.', ' 셋째부터 다섯째 숫자까지도 같은 방법으로 곱해 더합니다.'][K]} 표의 칸을 누르면 그 칸의 셈으로 바뀝니다.
{/snippet}

<style>
	.both { display: grid; grid-template-columns: minmax(0, 1fr) 336px; gap: 20px; }
	.side { min-width: 0; }
	.note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.err { margin: 14px 0 6px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	.err small { margin-left: 6px; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.side ul { list-style: none; margin: 0; padding: 0; font-size: 14px; }
	.side li { display: grid; grid-template-columns: 104px minmax(0, 1fr) 38px; gap: 8px; align-items: center; line-height: 28px; }
	.side i { height: 14px; }
	.side b { text-align: right; }
	.calc { margin: 0; font-size: 15px; line-height: 1.6; }
	.calc .part { white-space: nowrap; } /* 줄은 +나 = 앞에서만 바뀐다 */
	.calc small { margin-left: 8px; font-size: 13px; color: var(--ink2); }
	.calc .own { color: var(--hand-ink); font-weight: 650; }
	.calc b { color: var(--model-ink); }
	.cap { font-size: 12px; fill: var(--ink3); }
	.me { font-size: 19px; font-weight: 700; fill: var(--hand-ink); }
	.mine { font-size: 13px; font-weight: 650; fill: var(--hand-ink); }
	.turn { font-size: 13px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.focus { fill: none; stroke: var(--ink); stroke-width: 2; pointer-events: none; }
	.axis { stroke: var(--ink3); stroke-width: 1.3; }
	.tick { font-size: 12px; fill: var(--ink3); }
	.strong { font-size: 13px; font-weight: 600; }
	.name { font-size: 13px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.sign { display: inline-block; flex: none; }
	@media (max-width: 760px) {
		.both { grid-template-columns: minmax(0, 1fr); }
		.side { order: -1; }
	}
</style>
