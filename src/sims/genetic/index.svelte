<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Plot, Chart, Bars, Player, Slider, Toggle, Btn, Formula, Runner, tex, fmt, int, alpha, arrow, mark, text, type Scale } from '#kit';
	import Mountain from '../../worlds/mountain/Mountain.svelte';
	import { shown, Trials } from '../../worlds/mountain/trials.svelte';
	import { PEAKS, TOP, type Spot } from '../../worlds/mountain/mountain.ts';
	import { BUDGET, CHANCES, kinds, lineage, MANY, mean, odds, race, RIVALS, SHAKE, summit, TIMES, trial } from './algo';

	/* 확률마다 가장 흔한 결말이 나오는 씨앗. ‘처음으로’를 누를 때마다 다음 씨앗으로 넘어간다 */
	const HOME = 64582;
	let level = $state(3), keep = $state(false), fog = $state(false);
	let seed = $state(HOME), t = $state(0);
	let picked = $state<number | null>(null); // 지도에서 눌러 고른 자식

	const p = $derived(CHANCES[level]), percent = (v: number) => `${Math.round(100 * v)}%`;
	const all = $derived(lineage(p, seed, keep)), mixed = $derived(lineage(0, seed));
	const crowd = $derived(all[t]);

	const run = new Runner({
		rate: 5,
		step() { t++; picked = null; return t < TIMES; },
		reset() { seed++; t = 0; picked = null; }
	});
	/* 같은 씨앗으로, 그래서 같은 첫 세대에서 다시 시작한다 */
	function rewind(s = seed) { seed = s - 1; run.reset(); }
	function again() { rewind(); run.play(); if (counting) hundred(); }

	/* 확률마다 100번씩. 지금 고른 확률부터 센다 */
	const many = new Trials<{ level: number; peak: number }>();
	let counting = $state(false);
	function hundred() {
		counting = true;
		const k = keep, order = [level, ...CHANCES.map((_, i) => i).filter((i) => i !== level)];
		many.start((i) => { const v = order[Math.floor(i / 100)]; return { level: v, peak: trial(v, k, i % 100) }; }, 100 * CHANCES.length);
	}
	const table = $derived.by(() => { const c = CHANCES.map(() => [0, 0, 0, 0]); for (const g of many.got) if (g.peak >= 0) c[g.level][g.peak]++; return c; });
	const enough = $derived(CHANCES.map((_, i) => many.got.filter((g) => g.level === i).length === 100));
	function go(v: number, k = false) { level = v; keep = k; fog = false; rewind(HOME); hundred(); run.play(); }
	function birth() { level = 3; keep = fog = counting = false; many.clear(); rewind(HOME); run.step(); }

	/* 다섯 방법 견주기. 화면에 보일 때 한 번 센다 */
	const rivals = new Trials<number>();
	const STOPS = Array.from({ length: BUDGET / 20 + 1 }, (_, i) => 20 * i), TONES = ['c4', 'c3', 'c1', 'model', 'ink3'] as const;
	const lines = $derived(RIVALS.map((v, j) => ({ name: v.name, tone: TONES[j], dash: j === 4, data: STOPS.map((m): [number, number] => [m, rivals.got.reduce((n, x, i) => n + (i % RIVALS.length === j && x <= m ? 1 : 0), 0)]) })));
	onDestroy(() => { many.stop(); rivals.stop(); });

	/* 부모와 선으로 이어 보일 자식. 고르지 않았으면 부모가 둘인 자식 가운데 가장 높은 것 */
	const auto = $derived(crowd.findIndex((c) => c.birth && c.birth.a !== c.birth.b));
	const who = $derived(picked ?? (run.playing || run.done ? -1 : auto));
	const family = $derived.by(() => {
		const child = t && who >= 0 ? crowd[who] : null, b = child?.birth;
		if (!child || !b) return null;
		const wide = all[t - 1][b.a], tall = all[t - 1][b.b];
		return { child, born: b.born, wide, tall, twin: b.a === b.b, moved: Math.hypot(child.x - b.born.x, child.y - b.born.y), apart: Math.hypot(wide.x - tall.x, wide.y - tall.y) };
	});
	function tap(q: Spot) {
		if (!t) return;
		run.pause();
		const d = crowd.map((c) => Math.hypot(c.x - q.x, c.y - q.y)), i = d.indexOf(Math.min(...d));
		picked = d[i] < 0.5 && crowd[i].birth ? i : null;
	}

	const seen = $derived(fog ? all.slice(0, t + 1).flat() : []);
	const best = $derived(all.map((c) => c[0].z)), avg = $derived(all.map(mean));
	const peak = $derived(summit(crowd)), first = $derived(all.findIndex((c) => summit(c) === 0)), one = $derived(all.findIndex((c) => kinds(c) === 1));
	const round = $derived(crowd.filter((c) => Math.hypot(c.x - TOP.x, c.y - TOP.y) < 0.5).length);
	const highest = $derived(best.indexOf(Math.max(...best)));

	function over(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, at = (q: Spot) => [s.x(q.x), s.y(q.y)] as const, tag = (words: string, x: number, y: number) => text(g, words, Math.min(s.r - 42, Math.max(s.l + 42, x)), y, c.ink, { size: 13, weight: 600, align: 'center', halo: c.paper });
		g.lineCap = 'round';
		if (t) for (const q of all[t - 1]) { g.beginPath(); g.arc(...at(q), 3.5, 0, 7); g.fillStyle = c.paper; g.fill(); g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.stroke(); }
		/* 돌연변이가 옮긴 만큼 */
		for (const q of crowd) if (q.birth && (q.x !== q.birth.born.x || q.y !== q.birth.born.y)) { g.strokeStyle = alpha(c.hand, 0.75); g.lineWidth = 1.5; g.beginPath(); g.moveTo(...at(q.birth.born)); g.lineTo(...at(q)); g.stroke(); }
		for (const q of crowd) mark(g, ...at(q), 4.5, c.model, c.paper);
		const top = crowd[0], [bx, by] = at(top);
		for (const [w, color] of [[5.5, c.paper], [2.5, c.ink]] as const) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.arc(bx, by, 9.5, 0, 7); g.stroke(); }
		if (family) {
			const [jx, jy] = at(family.born), [ax, ay] = at(family.wide), [ux, uy] = at(family.tall), up = Math.sign(jy - ay), side = Math.sign(jx - ux);
			const gap = family.moved ? 6 : 13;
			for (const [x0, y0, x1, y1] of [[ax, ay, jx, jy - gap * up], [ux, uy, jx - gap * side, jy]]) if (Math.hypot(jx - x0, jy - y0) > gap + 8) arrow(g, x0, y0, x1, y1, c.ink, 2, 9);
			if (family.moved) { arrow(g, jx, jy, ...at(family.child), c.hand, 2.5, 9); mark(g, jx, jy, 3.5, c.paper, c.ink); }
			for (const [x, y] of [[ax, ay], [ux, uy]]) mark(g, x, y, 5.5, c.ink, c.paper);
			mark(g, ...at(family.child), 6, c.model, c.paper);
			/* 이름표는 선의 반대쪽에. 봉우리나 그 높이와 겹치면 뒤집는다. 좁은 지도에서는 짧게 적는다 */
			const brief = s.r - s.l < 420, half = brief ? 14 : 42;
			const clash = (x: number, y: number) => PEAKS.some((q) => Math.abs(s.x(q.x) - x) < half + 26 && Math.abs(s.y(q.y) - 12 - y) < 23);
			const name = (words: string, x: number, y: number, d: number) => tag(words, x, clash(x, y + d) && !clash(x, y - d) ? y - d : y + d);
			if (family.apart > 0.6) { name(brief ? '가로' : '가로를 준 부모', ax, ay, up > 0 ? -17 : 17); name(brief ? '세로' : '세로를 준 부모', ux, uy, up > 0 ? 17 : -17); }
		}
		/* 봉우리에 오르기 전에는 고리의 위나 아래, 봉우리에서 먼 쪽에 높이를 적는다 */
		const near = PEAKS.reduce((m, q) => (Math.hypot(q.x - top.x, q.y - top.y) < Math.hypot(m.x - top.x, m.y - top.y) ? q : m));
		if (Math.hypot(near.x - top.x, near.y - top.y) >= 0.3) {
			const y = by + (top.y < near.y + 0.25 && top.y > 0.6 ? 22 : -22);
			text(g, `${fmt(top.z, 0)} m`, Math.min(s.r - 22, Math.max(s.l + 22, bx)), y, c.ink, { size: 14, weight: 700, align: 'center', halo: c.paper });
			if (kinds(crowd) === 1) tag('모두 한 자리', bx, y + (y > by ? 18 : -18));
		}
	}

	/* 식 옆의 그림. 이번 실행의 30세대를 모두 합해, 등수마다 부모로 몇 번 뽑혔나 */
	const chosen = $derived.by(() => { const n = Array<number>(MANY).fill(0); for (const { birth } of all.flat()) if (birth) { n[birth.a]++; n[birth.b]++; } return n; });
	const picks = $derived(chosen.reduce((a, b) => a + b));
	const most = $derived(Math.max(140, ...chosen));
	function ranks(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = 0.62 * s.ux; g.fillStyle = c.model;
		chosen.forEach((n, i) => g.fillRect(s.x(i + 1) - w / 2, s.y(n), w, s.y(0) - s.y(n)));
		g.strokeStyle = c.ink; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath();
		chosen.forEach((_, i) => g.lineTo(s.x(i + 1), s.y(picks * odds(i)))); g.stroke(); g.setLineDash([]);
	}
	/* 식에 넣을 자식. 반올림해도 식이 맞도록 바뀐 만큼은 적은 숫자끼리 뺀다 */
	const shownChild = $derived(family ?? (() => { const c = all[1][all[1].findIndex((q) => q.birth && q.birth.a !== q.birth.b)]; return { child: c, born: c.birth!.born }; })());
	const r2 = (v: number) => Math.round(100 * v) / 100, delta = (a: number, b: number) => { const d = r2(a) - r2(b); return d < -0.004 ? `(${fmt(d, 2)})` : fmt(Math.abs(d), 2); };
</script>

<Sim
	change={{ from: 'pso', text: '날아다니지 않습니다. 높은 자리에 있는 개체가 자식을 더 많이 남기고, 앞 세대는 사라집니다. 가장 높았던 자리를 따로 기억하지도 않습니다.' }}
	legend={[
		{ tone: 'model', text: '지금 세대' }, { tone: 'ink', text: '가장 높은 개체', mark: 'ring' },
		...(t ? [{ tone: 'ink3' as const, text: '사라진 앞 세대', mark: 'ring' as const }] : fog ? [] : [{ tone: 'good' as const, text: '짙을수록 높은 곳 (선 하나에 100 m)', mark: 'area' as const }]),
		...(t && level ? [{ tone: 'hand' as const, text: '돌연변이로 옮겨진 만큼', mark: 'line' as const }] : []), ...(family ? [{ tone: 'ink' as const, text: '물려준 가로와 세로', mark: 'line' as const }] : []),
		...(fog ? [{ tone: 'rule2' as const, text: '안개. 아직 재 보지 않은 곳', mark: 'area' as const }] : [])
	]}
	predict={{
		ask: '돌연변이는 열 번에 여덟 번 넘게 자식을 더 낮은 자리로 옮겨 놓습니다. 그런 돌연변이를 아예 없애면, 100번 가운데 몇 번쯤 가장 높은 980 m 봉우리에서 끝날까요?',
		options: ['거의 100번', '60번쯤', '30번도 안 된다'],
		answer: 2,
		because: '28번입니다. 섞기만 해서는 처음 스무 개체가 지닌 숫자 말고 다른 숫자가 나오지 않습니다. 열 세대쯤 지나면 모두 똑같은 유전자를 지니게 되어, 아무리 섞어도 같은 자식만 태어납니다.',
		check: '확률을 왼쪽 끝 0%로 내리고 ‘100번 해 보기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '자식 하나가 태어나는 것 보기', look: '부모는 554 m와 526 m에 있습니다. 아래쪽 부모에게서 가로를, 왼쪽 부모에게서 세로를 물려받은 자식은 809 m에 태어났습니다. 다른 파란 점을 누르면 그 부모가 나옵니다.', run: birth },
		{ title: '돌연변이 없애기', look: '섞기만 해도 처음에는 높아집니다. 하지만 10세대 만에 스무 개체가 모두 809 m의 같은 자리에 놓이고, 그 뒤로는 똑같은 자식만 태어납니다.', run: () => go(0) },
		{ title: '모든 유전자를 바꾸기', look: '10세대에 978 m까지 올랐다가 곧 잃어버립니다. 자식이 모두 물려받은 자리에서 밀려나는 바람에 평균은 550 m 둘레에 머뭅니다.', run: () => go(6) },
		{ title: '다 바꾸되 가장 높은 하나는 남기기', look: '2세대에 찾은 980 m 봉우리를 끝까지 지킵니다. 평균은 여전히 낮지만 가장 높은 높이는 한 번도 내려가지 않습니다.', run: () => go(6, true) }
	]}
>
	{#snippet intro()}
		<p>산에서 가장 높은 자리를 찾습니다. 자리 하나가 개체 하나이고, 가로와 세로 두 숫자가 유전자입니다. 높은 개체일수록 부모로 자주 뽑힙니다. 자식은 한쪽 부모의 가로와 다른 쪽 부모의 세로를 물려받고, 가끔 돌연변이로 숫자가 조금 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<Mountain label="위에서 내려다본 산 지도와 그 위에 흩어진 스무 개체" {seen} bind:fog maxHeight={384} notes={counting && enough[level] ? table[level].map((v) => `${v}번`) : null} {over} ontap={tap} />
		<div class="under">
			<Chart label="세대마다 가장 높은 높이와 평균 높이" height={196} x={[0, TIMES]} y={[0, 1000]} xlabel="세대" ylabel="높이 (m)" series={[{ name: '섞기만 할 때 가장 높은 높이', data: mixed.map((c) => c[0].z), tone: 'ink3', dash: true }, { name: '가장 높은 높이', data: best.slice(0, t + 1), tone: 'ink' }, { name: '평균 높이', data: avg.slice(0, t + 1), tone: 'model' }]} />
			<div class="count">
				<p>확률마다, 100번 가운데 {TOP.z} m에서 끝난 횟수</p>
				{#if counting}
					<Bars label="돌연변이 확률마다 가장 높은 봉우리에서 끝난 횟수" items={CHANCES.map((v, i) => ({ label: percent(v), value: table[i][0], tone: 'good', off: i !== level }))} picked={level} max={100} f={(v) => int(v) + '번'} labelWidth="2.9em" />
				{:else}
					<p class="hint">‘100번 해 보기’를 누르면 확률마다 100번씩 되풀이해 보고 여기에 셉니다.</p>
				{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 세대씩" />
		<Btn on={counting} onclick={() => { if (counting) { counting = false; many.clear(); } else hundred(); }}>100번 해 보기</Btn>
		{#if keep}<div class="late"><Toggle label="가장 높은 하나는 남기기" bind:checked={keep} onchange={again} /></div>{/if}
		<Slider label="돌연변이 확률" bind:value={level} min={0} max={CHANCES.length - 1} step={1} f={(v) => percent(CHANCES[v])} ends={['섞기만 함', '모두 바꿈']} onchange={again} />
	{/snippet}

	{#snippet now()}
		{#if run.done && !family}
			{#if one >= 0 && one <= t && !p}
				<p>스무 개체가 모두 <b class="num">{fmt(crowd[0].z, 0)}</b> m의 같은 자리에 있습니다. {one}세대부터 유전자가 똑같아져서 더 오르지 못했습니다.</p>
			{:else if peak === 0}
				<p>{first}세대에 {TOP.z} m 봉우리를 찾았고, {TIMES}세대에는 그 둘레에 <b class="num">{round}</b>개체가 있습니다. {keep ? '가장 높은 개체를 그대로 남겨서 가장 높은 높이는 한 번도 내려가지 않았습니다.' : `평균 높이는 ${fmt(avg[t], 0)} m입니다.`}</p>
			{:else if first >= 0}
				<p>{highest}세대에 <b class="num">{fmt(best[highest], 0)}</b> m까지 올랐지만 그 자리가 이어지지 않았습니다. {TIMES}세대에서 가장 높은 개체는 <b class="num">{fmt(crowd[0].z, 0)}</b> m에 있습니다.</p>
			{:else}
				<p>{TIMES}세대에서 가장 높은 개체는 <b class="num">{fmt(crowd[0].z, 0)}</b> m에 있습니다. {TOP.z} m 봉우리는 찾지 못했습니다.</p>
			{/if}
			{#if counting && enough[level]}<p>같은 확률로 100번 되풀이하면 <b class="num">{table[level][0]}</b>번 {TOP.z} m 봉우리에서 끝납니다.</p>{/if}
		{:else if t}
			<p><b class="num">{t}</b>세대입니다. 가장 높은 개체는 <b class="num">{fmt(crowd[0].z, 0)}</b> m에 있고, 평균은 <b class="num">{fmt(avg[t], 0)}</b> m입니다.</p>
			{#if family}
				{#if family.apart > 0.3}
					<p>선으로 이은 자식은 {family.wide.y < family.born.y ? '아래쪽' : '위쪽'} 부모에게서 가로 {fmt(family.born.x, 1)} km를, {family.tall.x < family.born.x ? '왼쪽' : '오른쪽'} 부모에게서 세로 {fmt(family.born.y, 1)} km를 물려받았습니다. 부모는 {fmt(family.wide.z, 0)} m와 {fmt(family.tall.z, 0)} m, 자식은 {fmt(family.child.z, 0)} m입니다.{family.moved ? ` 돌연변이가 ${fmt(family.moved, 1)} km 옮겨 놓은 자리입니다.` : ''}</p>
				{:else if family.twin}
					<p>이 자식은 같은 개체가 두 번 뽑혀 태어났습니다. {family.moved ? `부모의 자리에서 돌연변이로 ${fmt(family.moved, 1)} km 옮겨졌습니다.` : '섞을 것이 없어서 부모와 똑같은 자리에 있습니다.'}</p>
				{:else}
					<p>이제 부모끼리 거의 같은 자리에 있어서 섞어도 비슷한 자식이 태어납니다.{family.moved ? ` 이 자식은 돌연변이로 ${fmt(family.moved, 1)} km 옮겨졌습니다.` : ''}</p>
				{/if}
			{:else}
				<p>{TOP.z} m 봉우리 둘레에 있는 개체는 {round}개입니다.</p>
			{/if}
		{:else}
			<p>처음 스무 개체는 온 산에 아무렇게나 놓여 있습니다. 가장 높은 개체는 <b class="num">{fmt(crowd[0].z, 0)}</b> m에 있고, 평균은 <b class="num">{fmt(avg[0], 0)}</b> m입니다.</p>
			{#if counting && enough[level]}<p>돌연변이 확률이 {percent(p)}&#8288;일 때 100번 되풀이하니 <b class="num">{table[level][0]}</b>번 {TOP.z} m 봉우리에서 끝났습니다.</p>
			{:else}<p>‘한 세대씩’을 누르면 자식이 누구에게서 가로와 세로를 물려받았는지 선으로 보입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>개체가 스스로 자리를 옮기는 일은 없습니다. 부모 둘을 뽑아 자식 하나를 만드는 일을 스무 번 하고 나면 앞 세대는 모두 사라집니다. 부모를 뽑을 때는 아무나 둘을 골라 더 높은 쪽을 부모로 삼습니다. 그래서 높은 자리의 유전자가 다음 세대에 더 많이 남고, 무리가 높은 곳으로 옮겨 간 것처럼 보입니다.</p>
		<p>섞기만 하면 처음 스무 개체가 지닌 숫자 밖으로 나가지 못합니다. 돌연변이는 유전자를 조금 바꾸어 새 숫자를 만듭니다. 대개는 더 낮은 자리가 되어 자식을 남기지 못하지만, 어쩌다 더 높은 자리가 나오면 그 유전자가 퍼집니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{(\live{x}{5.82},\ \live{y}{2.90})}=(\live{a}{5.82}+\hand{\live{d}{0.00}},\ \live{b}{2.90}+\hand{\live{e}{0.00}})`} live={{ x: fmt(r2(shownChild.child.x), 2), y: fmt(r2(shownChild.child.y), 2), a: fmt(r2(shownChild.born.x), 2), b: fmt(r2(shownChild.born.y), 2), d: delta(shownChild.child.x, shownChild.born.x), e: delta(shownChild.child.y, shownChild.born.y) }} say="자식의 가로와 세로는, 한쪽 부모의 가로 더하기 바뀐 만큼, 다른 쪽 부모의 세로 더하기 바뀐 만큼">
			{family ? '지도에서 선으로 이은' : '1세대에 태어난'} 자식의 자리입니다. 가로는 한쪽 부모의 것, 세로는 다른 쪽 부모의 것이고 <span class="k-hand">주황 숫자</span>가 돌연변이로 바뀐 만큼입니다. {p ? `유전자마다 ${percent(p)}\u2060의 확률로 바뀌며, 셋에 둘은 ${SHAKE} km 안쪽에서 바뀝니다. 바뀌지 않으면 0입니다.` : '지금은 돌연변이가 없어서 언제나 0입니다.'}
		</Formula>
		<Formula html={tex`P(k)=\frac{2(20-k)+1}{20^2}`} say="k등이 부모로 뽑힐 확률은 20의 제곱 분의, 2 곱하기 20 빼기 k, 더하기 1">
			높은 차례로 k등인 개체가 부모로 뽑힐 확률입니다. 스무 개체에서 아무렇게나 두 번 골라 더 높은 쪽을 뽑으면 이렇게 됩니다. 1등은 400분의 39, 20등은 400분의 1이라서 서른아홉 배 차이가 납니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<ul class="key"><li><i class="bar"></i>{TIMES}세대 동안 부모로 뽑힌 횟수</li><li><i class="dash"></i>확률로 계산한 횟수</li></ul>
		<Plot x={[0.3, 20.7]} y={[0, most]} aspect={1.6} maxHeight={250} xlabel="그 세대에서의 등수" ylabel="횟수" xticks={[1, 5, 10, 15, 20]} yticks={[0, 40, 80, 120]} label="등수마다 부모로 뽑힌 횟수. 등수가 앞설수록 자주 뽑힌다" draw={ranks} />
	{/snippet}

	{#snippet limit()}
		<p>앞 세대가 모두 사라지므로 가장 높은 자리를 찾고도 잃어버릴 때가 있습니다. 그래서 가장 높은 개체를 다음 세대에 그대로 남기는 방법을 흔히 함께 씁니다.</p>
		<p>이 산은 작고 유전자도 둘뿐이라, 유전 알고리즘이 가장 빠르지는 않습니다. 아무 데나 {BUDGET}번 재 보기만 해도 100번 가운데 93번은 {TOP.z} m 봉우리를 찾습니다. 유전 알고리즘은 유전자가 아주 많아서 그런 식으로는 찾기 어려운 문제에 씁니다.</p>
		<div class="race" {@attach shown(() => rivals.start((i) => race(i % RIVALS.length, Math.floor(i / RIVALS.length)), 100 * RIVALS.length))}>
			<p>높이를 잰 횟수에 따라, 100번 가운데 {TOP.z} m 봉우리를 찾은 횟수. 다섯 방법 모두 아무 데서나 출발하고, 950 m를 넘으면 찾은 것으로 칩니다. 담금질 기법은 {BUDGET}번 만에 다 식게 했습니다.</p>
			<Chart label="높이를 잰 횟수에 따라 가장 높은 봉우리를 찾은 횟수를 다섯 방법으로 견준 그래프" height={230} x={[0, BUDGET]} y={[0, 100]} xlabel="높이를 잰 횟수" ylabel="찾은 횟수" series={rivals.got.length ? lines : []} empty="세고 있습니다" />
		</div>
	{/snippet}

	{#snippet history()}
		<p>미시간 대학의 존 홀랜드는 1960년대부터 생물이 환경에 적응하는 과정을 수학으로 나타내는 연구를 했습니다. 1975년에 그 내용을 책으로 정리해 유전 알고리즘을 널리 알렸습니다.</p>
		<p>유전 과정을 컴퓨터로 흉내 내는 실험은 그보다 앞선 1957년에 프레이저가 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.under { display: grid; gap: 8px 32px; margin-top: 10px; align-items: start; }
	.count p { margin: 2px 0 5px; font-size: 13px; font-weight: 500; line-height: 1.4; }
	.count .hint { font-size: 14px; font-weight: 400; line-height: 1.6; color: var(--ink2); }
	/* 막대 일곱 줄이 옆 그래프보다 길어지지 않게 해서, 세기 시작해도 조작부가 밀리지 않는다 */
	.count :global(.bars) { gap: 0; }
	.count :global(.bars li > *) { padding: 2px 0; }
	/* 넓은 화면에서는 슬라이더 다음 줄에, 휴대전화에서는 조작부가 높아지지 않게 단추 옆에 둔다 */
	.late { order: 1; }
	@media (max-width: 719px) { .late { order: 0; } }
	.key { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 8px; padding: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.key li { display: flex; align-items: center; gap: 7px; }
	.key .bar { width: 9px; height: 13px; background: var(--model); }
	.key .dash { width: 20px; border-top: 2px dashed var(--ink); }
	.race { margin-top: 18px; }
	.race p { margin: 0 0 8px; font-size: 14px; font-weight: 500; }
	@media (min-width: 620px) { .under { grid-template-columns: minmax(0, 1fr) 280px; } }
</style>
