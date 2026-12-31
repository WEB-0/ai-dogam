<script lang="ts">
	import { flip } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Slider, Choice, Formula, Runner, fmt, josa, mark, pct, rng, screen, tex, text, type Scale } from '#kit';
	import { KARATE, KARATE_EDGES, KARATE_SOURCE } from '#data/karate.ts';
	import { clubName, lineAt, neighbors, toggle, type Line } from '../../worlds/karate/graph';
	import Net, { along, VIEW, type Dot, type Tie, type Tool } from '../../worlds/karate/Net.svelte';
	import { FEW, hop, NAMES, pagerank, SPOTS, TRAP } from './algo';

	const JUMP = 0.15, WALK = 5000, SEED = 3;
	let world = $state<'few' | 'club'>('few');
	/* few 는 화살표 [누가, 누구를], many 는 방향 없는 줄 */
	let few = $state.raw<readonly Line[]>(FEW), many = $state.raw<readonly Line[]>(KARATE_EDGES);
	let jump = $state(JUMP);
	let picked = $state(1);
	/* 마지막으로 바꾼 화살표와 바꾸기 전의 점수 */
	let last = $state.raw<{ pairs: readonly Line[]; on: boolean; before: number[] } | null>(null);

	const club = $derived(world === 'club');
	const lines = $derived(club ? many : few), n = $derived(club ? KARATE.length : NAMES.length);
	const out = $derived(neighbors(n, lines, !club));
	const from = $derived(out.map((_, i) => out.flatMap((to, j) => (to.includes(i) ? [j] : [])))); // 나를 가리키는 사람들
	const score = $derived(pagerank(out, jump));
	const name = $derived(club ? clubName : (i: number) => NAMES[i]);
	const order = $derived(score.map((_, i) => i).sort((a, b) => score[b] - score[a] || a - b));
	const rank = (i: number) => 1 + score.filter((v) => v > score[i] + 1e-9).length;
	const most = $derived(from.reduce((b, v, i) => (v.length > from[b].length || (v.length === from[b].length && score[i] > score[b]) ? i : b), 0));

	/* 크기는 새 점수까지 부드럽게 바뀐다. 원의 넓이가 점수다. 한두 사람에게 점수가 몰리면 큰 원이 화살표를 가리므로 모두 같은 비로 줄인다 */
	const smooth = Tween.of(() => score, { duration: prefersReducedMotion.current ? 0 : 600, easing: cubicOut });
	const now_ = $derived(smooth.current.length === n ? smooth.current : score);
	const big = $derived(Math.max(...now_)), low = $derived(!screen.wide && !club); // low: 휴대전화에서는 위아래 빈자리를 잘라 낮게 그린다
	const zoom = $derived(club ? 80 : Math.min(100, 52 / Math.sqrt(big)) * (low ? 1.14 : 1)), thick = $derived(44 * (1 - jump) * Math.min(1, 0.3 / big));
	const size = $derived((p: number) => zoom * Math.sqrt(Math.max(0, p)));

	/* 화살표를 따라 걷는 사람. seen 은 사람마다 머문 횟수 */
	let dice = rng(SEED);
	let trip = $state.raw<{ a: number; b: number; leap: boolean } | null>(null);
	let seen = $state.raw<number[]>([]);
	const go = new Tween(1, { easing: cubicOut });
	function clear() { run.pause(); run.count = 0; run.done = false; run.rate = 2; trip = null; seen = []; dice = rng(SEED); }
	const run: Runner = new Runner({
		rate: 2, max: WALK,
		step() {
			const a = trip?.b ?? 0, h = hop(out, jump, a, dice);
			if (!seen.length) seen = new Array<number>(n).fill(0);
			trip = { a, b: h.to, leap: h.leap };
			seen = seen.with(h.to, seen[h.to] + 1);
			go.set(0, { duration: 0 });
			go.set(1, { duration: prefersReducedMotion.current || run.rate > 10 ? 0 : 750 / run.rate });
			/* 처음 몇 걸음은 눈으로 따라가고, 그 뒤로는 점점 빨라진다 */
			run.rate = run.count < 8 ? 2 : Math.min(400, 2 * 1.13 ** (run.count - 8));
		},
		reset() { few = FEW; many = KARATE_EDGES; jump = JUMP; last = null; picked = club ? 33 : 1; clear(); }
	});
	const fast = $derived(run.playing && run.rate > 10);
	const stay = $derived(seen.map((v) => v / Math.max(1, run.count)));
	const off = $derived(run.count ? Math.max(...stay.map((v, i) => Math.abs(v - score[i]))) : 0);

	function set(next: readonly Line[], pairs: readonly Line[], on: boolean) {
		last = { pairs, on, before: score };
		if (club) many = next; else few = next;
		clear();
	}
	function join(a: number, b: number) { const on = lineAt(lines, a, b, !club) < 0; set(toggle(lines, a, b, !club), [[a, b]], on); picked = b; }
	function start(next: readonly Line[], extra: readonly Line[] = []) { world = 'few'; jump = JUMP; few = FEW; clear(); last = { pairs: extra, on: true, before: pagerank(neighbors(8, FEW, true), JUMP) }; few = [...next, ...extra]; picked = 7; }

	const hint = $derived(!club && few === FEW && !run.count);
	const fresh = $derived((a: number, b: number) => !!last?.on && last.pairs.some(([p, q]) => (p === a && q === b) || (club && p === b && q === a)));
	const dots = $derived<Dot[]>(now_.map((p, i) => ({
		x: club ? KARATE[i].x : SPOTS[i][0], y: club ? KARATE[i].y : SPOTS[i][1], r: Math.max(4, size(p)), tone: 'model', soft: true,
		name: !club || i === 0 || i === 33 || i === picked ? name(i) : undefined,
		say: `${name(i)}, ${club ? `친구 ${from[i].length}명` : `받은 화살표 ${from[i].length}개`}, 점수 ${pct(score[i], 1)}`
	})));
	const ties = $derived<Tie[]>([
		...lines.map(([a, b]): Tie => (club ? { a, b, width: fresh(a, b) ? 3 : 1.4, tone: fresh(a, b) ? 'hand' : a === picked || b === picked ? 'ink3' : 'rule2' } : { a, b, arrow: true, width: 1.4 + (thick * now_[a]) / out[a].length, tone: fresh(a, b) ? 'hand' : 'model', soft: true })),
		...(hint ? [{ a: 2, b: 7, arrow: true, dash: true, width: 2.5, tone: 'hand' } as Tie] : [])
	]);
	const top = $derived(Math.max(club ? 0.1 : 0.32, score[order[0]]) * 1.02);

	/* 고른 사람의 점수가 어디서 왔는지 */
	const idle = $derived(out.flatMap((to, j) => (to.length ? [] : [j]))); // 가리키는 사람이 없는 사람. 모두를 가리킨 것으로 친다
	const parts = $derived([...(from[picked] ?? []).map((j) => ({ j, p: score[j], l: out[j].length })), ...idle.map((j) => ({ j, p: score[j], l: n }))]);
	/* 둘씩 견주어, 받은 줄은 더 많은데 점수는 더 낮은 짝의 수 */
	const flips = $derived(score.reduce((s, p, i) => s + score.filter((q, j) => from[i].length > from[j].length && p < q - 1e-9).length, 0));
	const ORD = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째'];
	const nth = (k: number) => ORD[k - 1] ?? `${k}째`;
	const names = (list: readonly number[]) => list.map(name).join(', ');

	/* 식 옆의 그래프: 받은 화살표 수와 점수 */
	const wide = $derived(Math.max(club ? 18 : 4, ...from.map((v) => v.length)) + 0.7), all = $derived(from.reduce((s, v) => s + v.length, 0));
	const stray = $derived(Math.max(...score.map((p, i) => Math.abs(p - from[i].length / Math.max(1, all))))); // 점선에서 가장 멀리 떨어진 만큼
	function scatter(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(s.x(0), s.y(0)); g.lineTo(s.x(wide), s.y(wide / all)); g.stroke(); g.setLineDash([]);
		score.forEach((p, i) => mark(g, s.x(from[i].length), s.y(p), i === picked ? 7 : 5.5, i === picked ? c.hand : c.model, c.paper));
		/* 이름표. 같은 자리에 겹친 사람은 한데 묶고, 위아래로 가까우면 반대쪽에 적는다. 둘 다 차 있으면 적지 않는다 */
		const put: { k: number; y: number; left: boolean; who: number[] }[] = [];
		for (const i of [picked, ...order].filter((v, j) => (j === 0 || v !== picked) && (!club || v === 0 || v === 33 || v === picked))) {
			const k = from[i].length, y = s.y(score[i]), same = put.find((q) => q.k === k && Math.abs(q.y - y) < 4), taken = (left: boolean) => put.some((q) => q.k === k && q.left === left && Math.abs(q.y - y) < 13), first = club && i !== picked;
			if (same) same.who.push(i);
			else if (!taken(first)) put.push({ k, y, left: first, who: [i] });
			else if (!taken(!first) && k > 0) put.push({ k, y, left: !first, who: [i] });
		}
		for (const q of put) text(g, names(q.who), s.x(q.k) + (q.left ? -11 : 11), q.y, c.ink, { size: 13, weight: 550, align: q.left ? 'right' : 'left', halo: c.paper });
	}
</script>

<!-- 고른 사람의 점수가 줄을 잇거나 지우기 전에서 어떻게 달라졌나 -->
{#snippet moved(was: number)}
	{const a = $derived(pct(was, 1))}{const b = $derived(pct(score[picked], 1))}
	{#if a === b}{name(picked)}의 점수는 <b class="num">{b}</b> 그대로입니다.{:else}{name(picked)}의 점수가 {a}에서 <b class="num">{josa(b, '으로')}</b> {score[picked] > was ? '올랐습니다.' : '내려갔습니다.'}{/if}
{/snippet}
<!-- 머문 비율의 고리. 원보다 큰 고리는 이름 뒤로 보내 글자를 긋지 않게 한다 -->
{#snippet rings(t: Tool, outer: boolean)}
	{#if run.count >= 20}{#each stay as v, i (i)}{#if v > 0 && (size(v) > dots[i].r) === outer}<circle class="stay" cx={t.at(i).x} cy={t.at(i).y} r={Math.max(2, size(v)) * t.k} />{/if}{/each}{/if}
{/snippet}
{#snippet under(_: Scale, t: Tool)}{@render rings(t, true)}{/snippet}
{#snippet over(s: Scale, t: Tool)}
	{#if last && !run.count}
		{#each dots as d, i (i)}{const was = $derived(size(last.before[i] ?? 0))}{#if Math.abs(was - size(score[i])) > 2.5}<circle class="was" cx={t.at(i).x} cy={t.at(i).y} r={was * t.k} data-r={d.r} />{/if}{/each}
	{/if}
	{@render rings(t, false)}
	{#if trip && !fast}
		{const a = $derived(trip.a === trip.b ? null : t.arc({ a: trip.a, b: trip.b, arrow: !club, width: 2 }, trip.leap ? 0.22 : undefined))}
		{const here = $derived(a ? along(a, go.current) : [t.at(trip.b).x, t.at(trip.b).y - t.at(trip.b).r] as [number, number])}
		{#if a}<path class={['path', { leap: trip.leap }]} d="M{a.s}Q{a.c} {a.e}" />{/if}
		<circle class="walker" cx={here[0]} cy={here[1]} r="7" />
	{/if}
	{#if hint}
		{const p = $derived(t.at(2))}{const q = $derived(t.at(7))}
		<text class="hint" x={(p.x + q.x) / 2 - 14} y={(p.y + q.y) / 2 + 14} text-anchor="end">끌어 보세요</text>
	{/if}
{/snippet}

<Sim
	data={KARATE_SOURCE}
	legend={[
		{ tone: 'model', text: club ? '원의 크기와 막대가 점수' : '원의 크기와 막대가 점수, 화살표의 굵기가 건네는 점수' },
		{ tone: 'hand', text: last?.on ? '고른 사람, 새로 이은 줄' : '고른 사람', mark: 'ring' },
		...(last && !run.count ? [{ tone: 'ink3', text: '바꾸기 전 크기', mark: 'dash' }] as const : []),
		...(run.count ? [{ tone: 'ink', text: '걷는 사람' }, { tone: 'ink', text: '머문 비율', mark: 'ring' }] as const : [])
	]}
	predict={{
		ask: '아람은 아직 화살표를 하나도 받지 못했습니다. 아람의 점수를 더 많이 올리는 쪽은 어느 것일까요?',
		options: ['점수가 낮은 바다, 새봄, 마루에게서 화살표를 하나씩, 모두 세 개 받기', '점수가 가장 높은 다솜에게서 화살표를 하나만 받기', '둘은 거의 같다'],
		answer: 1,
		because: '세 개를 받으면 1.9%에서 6.4%로, 다솜에게서 하나를 받으면 14.3%로 오릅니다. 화살표에는 보낸 사람의 점수가 실려 옵니다. 다솜은 점수가 높은 데다 나래 한 명에게만 보내고 있어서, 아람이 그 점수의 절반을 받습니다.',
		check: '그림에서 다솜을 아람까지 끌어 보고, 지운 다음 바다, 새봄, 마루에서도 끌어 보세요.'
	}}
	tries={[
		{ title: '점수가 낮은 세 사람이 아람을 추천하기', look: '화살표를 세 개나 받았지만 아람의 점수는 1.9%에서 6.4%로 오르는 데 그칩니다. 세 사람은 가진 점수가 적고, 그마저도 화살표 두세 개로 나누어 보냅니다.', run: () => start(FEW, [[5, 7], [6, 7], [4, 7]]) },
		{ title: '점수가 가장 높은 다솜이 아람을 추천하기', look: '화살표 하나로 14.3%가 됩니다. 낮은 세 사람에게서 셋을 받았을 때의 두 배가 넘습니다. 다솜의 점수를 혼자 받던 나래는 그만큼 작아집니다.', run: () => start(FEW, [[2, 7]]) },
		{ title: '둘이 서로만 가리키고, 뛰지 않고 걷기', look: '걷던 사람이 새봄이나 아람에게 한번 들어가면 둘 사이를 오갈 뿐 나오지 못합니다. 둘이 50%씩 나누고 나머지 여섯은 0%가 됩니다. ‘아무에게나 뛸 확률’을 15%로 올리면 여섯 사람에게도 점수가 돌아갑니다.', run: () => { start(TRAP); jump = 0; last = { pairs: [[6, 7], [7, 6]], on: true, before: last!.before }; run.play(); } },
		{ title: '실제 가라테 동아리 34명으로 바꾸기', look: '미국의 한 대학 동아리에서 실제로 조사한 친구 관계입니다. 친구 사이에는 방향이 없어 받는 줄과 보내는 줄이 같습니다. 이 동아리에서는 친구가 많은 차례와 점수가 높은 차례가 어긋나지 않습니다. 뛸 확률을 0%로 내리면 점수가 친구 수에 꼭 비례해, 친구 수만 세어도 됩니다.', run: () => { world = 'club'; run.reset(); } }
	]}
>
	{#snippet intro()}
		<p>여덟 사람이 저마다 믿을 만한 사람을 골라 화살표를 그었습니다. 화살표를 몇 개 받았는지만 세면, 아무에게서나 많이 모은 사람이 앞섭니다. 누가 보낸 화살표인지까지 따져 점수를 매겨 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div>
				<Net {dots} {ties} x={VIEW.x} y={low ? [-0.731, 0.658] : VIEW.y} aspect={low ? 1.587 : 1.39} {picked} drag="join" onpick={(i) => (picked = i)} onjoin={join} oncut={club ? undefined : (k) => k < few.length && join(few[k][0], few[k][1])} {under} {over}
					label={club ? '가라테 동아리 34명과 친구 사이를 이은 줄. 원의 크기가 점수' : '여덟 사람과 추천 화살표. 원의 크기가 점수. 한 사람에서 엔터를 누르고 다른 사람에서 다시 누르면 화살표를 잇거나 지웁니다'} />
				<p class="note">{club ? '두 사람 사이를 끌면 줄이 이어지고, 이미 있는 줄이면 끊깁니다.' : '사람에서 사람으로 끌면 화살표가 이어지고, 화살표를 누르면 지워집니다.'}</p>
			</div>
			<table class="tbl">
				<thead><tr><th>{club ? '점수가 높은 여덟 명' : '이름'}</th><th>{club ? '친구 수' : '받은 화살표'}</th><th>점수</th></tr></thead>
				<tbody>
					{#each order.slice(0, 8) as i (world + i)}
						<tr animate:flip={{ duration: 350 }} class={{ on: i === picked }}>
							<td>{name(i)}</td>
							<td><span class="ticks" aria-hidden="true">{#each from[i] as j (j)}<i class={{ new: fresh(j, i) }}></i>{/each}</span><span class="num">{from[i].length}</span></td>
							<td><div class="mark"><span class="bar"><i style:width="{(100 * (now_[i] ?? 0)) / top}%"></i>{#if run.count}<b style:left="{Math.min(100, (100 * (stay[i] ?? 0)) / top)}%"></b>{/if}</span><span class="num">{pct(score[i], 1)}</span></div></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="화살표 따라 걷기" step="한 걸음" always />
		<Slider label="아무에게나 뛸 확률" bind:value={jump} min={0} max={1} step={0.05} f={(v) => pct(v)} ends={['화살표만 따라가기', '아무 데나 뛰기']} onchange={() => { last = null; clear(); }} />
		<Choice label="연결망" bind:value={world} options={[{ value: 'few', label: '여덟 사람' }, { value: 'club', label: '가라테 동아리' }]} onchange={() => run.reset()} />
	{/snippet}

	{#snippet now()}
		{#if run.count}
			{#if run.count < 20}
				<p>{trip!.leap ? '화살표를 따르지 않고 ' : ''}{josa(name(trip!.a), '이')} 있던 자리에서 <b>{name(trip!.b)}</b>에게 {trip!.leap ? '뛰었습니다.' : '갔습니다.'} 지금까지 {run.count}걸음 가운데 {name(trip!.b)}에게 <b class="num">{seen[trip!.b]}</b>번 머물렀습니다.</p>
			{:else}
				<p><b class="num">{run.count.toLocaleString('en-US')}</b>걸음을 걸었습니다. {name(picked)}에게 머문 비율은 <b class="num">{pct(stay[picked], 1)}</b>, 계산한 점수는 <b class="num">{pct(score[picked], 1)}</b>입니다.</p>
				<p>머문 비율과 점수가 가장 많이 어긋난 사람도 {fmt(off * 100, 1)}%포인트 차이입니다.{run.done ? (off > 0.05 ? ' 뛰지 않으면 처음 들어간 무리에서 나오지 못해, 어디서 걷기 시작했는지에 따라 머문 비율이 달라집니다.' : ' 이 차이는 오르내리면서도 오래 걸을수록 대체로 줄어듭니다.') : ''}</p>
			{/if}
		{:else if last?.on && last.pairs.length && !club}
			{const who = $derived(names([...new Set(last.pairs.map(([a]) => a))]))}
			{#if last.pairs.every(([, b]) => b === picked)}
				<p>{who}의 화살표를 받은 뒤 {@render moved(last.before[picked])}</p>
				<p>{#each parts.filter((v) => v.j === last!.pairs[0][0]).slice(0, jump > 0.99 ? 0 : 1) as v (v.j)}{josa(name(v.j), '은')} 자기 점수 {josa(pct(v.p, 1), '을')} 화살표 {v.l}개로 나누어 보냅니다.{/each}</p>
			{:else}<p>{josa(who, '이')} {names([...new Set(last.pairs.map(([, b]) => b))])}에게 화살표를 그은 뒤 {@render moved(last.before[picked])}</p>{/if}
		{:else if last && !club}
			<p>{name(last.pairs[0][0])}의 화살표를 지웠더니 {@render moved(last.before[picked])}</p>
			{#if !out[last.pairs[0][0]].length}<p>{josa(name(last.pairs[0][0]), '은')} 이제 가리키는 사람이 없습니다. 이럴 때는 모두를 가리킨 것으로 보고 점수를 고르게 나눕니다.</p>{/if}
		{:else if jump > 0.99}
			<p>언제나 아무에게나 뛰니 {club ? '줄은' : '화살표는'} 아무 구실을 못 합니다. 모두 점수가 <b class="num">{pct(1 / n, 1)}</b>로 같습니다.</p>
		{:else}
			<p>{club ? '친구가' : '화살표를'} 가장 {club ? '많은' : '많이 받은'} 사람은 {name(most)}({from[most].length}{club ? '명' : '개'})이고 점수는 <b>{nth(rank(most))}</b>입니다.</p>
			{#if picked !== most}<p>{josa(name(picked), '은')} {club ? `친구가 ${from[picked].length}명이고` : from[picked].length ? `${names(from[picked].slice(0, 4))}에게서 ${from[picked].length}개를 받았고` : '받은 화살표가 없고'} 점수는 <b class="num">{pct(score[picked], 1)}</b>로 {nth(rank(picked))}입니다.</p>{/if}
			{#if club}<p>{#if flips}둘씩 모두 견주면, 친구는 더 많은데 점수가 더 낮은 짝이 <b class="num">{flips}</b>쌍 있습니다.{:else}둘씩 모두 견주어도, 친구는 더 많은데 점수가 더 낮은 짝은 없습니다.{/if}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한 사람에게서 출발해, 그 사람이 그은 화살표 가운데 아무거나 하나를 따라갑니다. 닿은 곳에서 또 고릅니다. 이따금 화살표를 무시하고 아무에게나 뜁니다. 이렇게 끝없이 걸을 때 <b>저마다에게 머문 비율</b>이 페이지랭크 점수입니다. 점수가 높은 사람에게는 자주 들르니, 그 사람이 가리킨 사람에게도 자주 가게 됩니다. 사람을 웹 페이지로, 화살표를 링크로 바꾸면 검색 결과의 차례를 정하는 점수가 됩니다.</p>
		<p>걷지 않고도 같은 값을 구할 수 있습니다. 모두에게 점수를 똑같이 주고 시작합니다. 저마다 점수에서 뛸 확률만큼을 떼어 모두에게 고르게 나누고, 나머지는 자기가 그은 화살표마다 똑같이 나누어 보냅니다. 이것을 되풀이하면 점수가 더 바뀌지 않는 때가 옵니다. 파란 원은 이렇게 구한 점수입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{p_i}=\frac{\hand{q}}{N}+(1-\hand{q})\sum_{j\to i}\frac{\model{p_j}}{L_j}`} say="i의 점수는 아무에게나 뛸 확률을 사람 수로 나눈 값에, i를 가리키는 사람마다 그 점수를 화살표 수로 나눈 몫을 모두 더해 뛰지 않을 확률을 곱한 값을 보탠 것">
			<span class="k-model">p</span>는 점수, N은 사람 수, <span class="k-hand">q</span>는 아무에게나 뛸 확률입니다. i를 가리키는 사람 j마다, j의 점수를 j{club ? '의 친구 수' : '가 그은 화살표 수'} L로 나눈 몫을 받아 모두 더합니다.
		</Formula>
		<Formula html={tex`\model{p}=\frac{\hand{\live{q}{0.15}}}{\live{N}{8}}+\live{r}{0.85}\times\live{sum}{0.293}=\model{\live{p}{0.268}}`} live={{ q: fmt(jump, 2), N: String(n), r: fmt(1 - jump, 2), sum: fmt(parts.reduce((s, v) => s + v.p / v.l, 0), 3), p: fmt(score[picked], 3) }} say="고른 사람의 점수를 지금 화면의 숫자로 구한 식">
			지금 고른 {name(picked)}의 점수입니다. {#if !parts.length}받은 몫이 없습니다.{:else if parts.length > 5}받은 몫은 친구 {parts.length}명에게서 온 것을 모두 더한 값입니다.{:else}받은 몫은 {#each parts as v, k (v.j)}{k ? ' + ' : ''}{name(v.j)} {fmt(v.p, 3)} ÷ {v.l}{/each}입니다.{/if}{#if idle.length}{' '}{josa(names(idle), '은')} 가리키는 사람이 없어, 모두를 가리킨 것으로 보고 {n}명에게 나눕니다.{/if} 다른 사람을 누르면 그 사람의 계산으로 바뀝니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[-0.35, wide]} y={[0, Math.max(...score, wide / all) * 1.12]} xticks={club ? [0, 5, 10, 15] : [0, 1, 2, 3, 4]} fy={(v) => pct(v)} xlabel={club ? '친구 수' : '받은 화살표 수'} ylabel="점수" aspect={1.55} maxHeight={310} label="받은 화살표 수와 점수를 견준 그래프" draw={scatter} />
		<p class="note">점선은 점수를 {club ? '친구' : '받은 화살표'} 수에만 비례해 나눌 때의 자리입니다. {#if club}점선에서 가장 먼 사람도 {fmt(stray * 100, 1)}%포인트 떨어져 있습니다.{:else if jump > 0.99}뛸 확률이 100%면 화살표를 보지 않으니 모두 점수가 같습니다.{:else}점선보다 훌쩍 위에 있으면 점수가 높은 사람에게서, 훌쩍 아래에 있으면 점수가 낮은 사람에게서 받은 것입니다.{/if}</p>
	{/snippet}

	{#snippet limit()}
		<p>링크가 이어진 모양만 보고 매긴 점수입니다. 글은 읽지 않으니, 점수가 높은 페이지라고 내용이 정확한 것은 아닙니다. 여러 페이지가 짜고 서로를 가리켜 점수를 끌어모을 수도 있습니다.</p>
		<p>갓 나온 페이지는 아직 아무도 가리키지 않아, 내용이 좋아도 처음의 아람처럼 점수가 낮습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>스탠퍼드 대학교의 페이지와 브린은 1996년부터 웹 페이지를 모으며, 링크를 이용해 중요한 페이지를 가려내는 방법을 만들었습니다. 이 방법은 1998년에 보고서와 학회 논문으로 공개되었고 구글 검색의 바탕이 되었습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: minmax(0, 1fr) 316px; gap: 24px; align-items: start; }
	.note { margin: 4px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	table { width: 100%; font-size: 14px; }
	table :global(td), table :global(th) { white-space: nowrap; }
	tbody td { height: 33px; vertical-align: middle; }
	tbody td:first-child { font-weight: 550; }
	.on td:first-child { box-shadow: inset 3px 0 var(--hand); padding-left: 9px; }
	td:last-child { width: 100%; }
	.mark { display: flex; align-items: center; gap: 8px; }
	.mark .num { width: 44px; text-align: right; }
	.ticks { display: inline-flex; gap: 2px; margin-right: 6px; vertical-align: middle; }
	.ticks i { width: 4px; height: 13px; background: var(--ink2); }
	.ticks .new { background: var(--hand); }
	.bar { position: relative; flex: 1; height: 14px; }
	.bar i { position: absolute; inset: 0 auto 0 0; background: var(--model); }
	.bar b { position: absolute; top: -4px; bottom: -4px; width: 3px; margin-left: -1.5px; background: var(--ink); box-shadow: 0 0 0 1px var(--paper); }
	.was { fill: none; stroke: var(--ink3); stroke-width: 1.5; stroke-dasharray: 4 4; pointer-events: none; }
	.stay { fill: none; stroke: var(--ink); stroke-width: 2; pointer-events: none; }
	.path { fill: none; stroke: var(--ink); stroke-width: 2; pointer-events: none; }
	.leap { stroke-dasharray: 3 5; }
	.walker { fill: var(--ink); stroke: var(--paper); stroke-width: 2; pointer-events: none; }
	.hint { font-size: 13px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	@media (max-width: 760px) { .both { grid-template-columns: minmax(0, 1fr); gap: 10px; } }
	@media (max-width: 345px) { table { font-size: 13px; } .mark { gap: 5px; } .mark .num { width: 38px; } .ticks { gap: 1px; margin-right: 4px; } .ticks i { width: 3px; } }
</style>
