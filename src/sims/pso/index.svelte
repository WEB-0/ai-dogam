<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Plot, Handle, Chart, Bars, Player, Slider, Toggle, Btn, Formula, Runner, tex, rng, fmt, int, alpha, arrow, mark, text, type Scale } from '#kit';
	import Mountain from '../../worlds/mountain/Mountain.svelte';
	import { Trials } from '../../worlds/mountain/trials.svelte';
	import { DEPTH, FOUND, PACE, PEAKS, spotAt, spotOf, START, TOP, WIDTH, type Spot } from '../../worlds/mountain/mountain.ts';
	import { FAST, flight, MANY, meanHeight, MOVES, near, peakOf, PULLS, trial, turn, type Vec } from './algo';

	/* 힘마다 가장 흔한 결말이 나오는 씨앗. ‘처음으로’를 누를 때마다 다음 씨앗으로 넘어간다 */
	const HOME = 226;
	/* 한 번 움직이는 것을 열네 조각으로 나누어 그려서 날아가는 것처럼 보인다 */
	const PARTS = 14;
	let start = $state.raw<Spot>(START);
	let wide = $state(false); // 출발점 대신 온 산에 흩어 놓는다
	let level = $state(3);
	let fog = $state(false);
	let seed = $state(HOME), k = $state(0), part = $state(0);

	const from = $derived(wide ? null : start), pull = $derived(PULLS[level]);
	const all = $derived(flight(from, pull, seed)), alone = $derived(flight(from, 0, seed));
	const flock = $derived(all[k]);

	const run = new Runner({
		rate: 60,
		step() {
			if (run.playing && ++part < PARTS) return;
			part = 0; k++;
			return k < MOVES;
		},
		reset() { seed++; k = part = 0; }
	});
	/* 같은 씨앗으로, 그래서 같은 쪽으로 흩어져 처음부터 다시 난다 */
	function again(s = seed) { seed = s - 1; run.reset(); run.play(); }

	/* 힘마다 100번씩. 지금 고른 힘부터 센다 */
	const many = new Trials<{ level: number; peak: number }>();
	let counting = $state(false);
	function hundred() {
		counting = true;
		const at = from, order = [level, ...PULLS.map((_, i) => i).filter((i) => i !== level)];
		many.start((i) => { const v = order[Math.floor(i / 100)]; return { level: v, peak: trial(at, v, i % 100) }; }, 100 * PULLS.length);
	}
	onDestroy(many.stop);
	const table = $derived.by(() => { const t = PULLS.map(() => [0, 0, 0, 0]); for (const g of many.got) if (g.peak >= 0) t[g.level][g.peak]++; return t; });
	const enough = $derived(PULLS.map((_, i) => many.got.filter((g) => g.level === i).length === 100));

	function put(p: Spot) { start = p; wide = false; many.clear(); run.pause(); run.count = 0; run.done = false; k = part = 0; }
	function put2() { if (counting) hundred(); again(); }
	const snap = (p: Spot): Spot => spotAt(spotOf({ x: Math.min(WIDTH, Math.max(0, p.x)), y: Math.min(DEPTH, Math.max(0, p.y)) }));
	function go(v: number, o: { fog?: boolean; wide?: boolean } = {}) { put(START); level = v; fog = !!o.fog; wide = !!o.wide; hundred(); again(HOME); }

	const birds = $derived.by(() => {
		const a = flock.birds, b = all[k + 1]?.birds, u = part / PARTS;
		return a.map((p, i) => { const dx = b ? b[i].x - p.x : 0, dy = b ? b[i].y - p.y : 0; return { x: p.x + u * dx, y: p.y + u * dy, dx, dy }; });
	});
	const seen = $derived(fog ? [...all.slice(0, k + 1).flatMap((f) => f.birds as readonly Spot[]), ...birds] : []);
	const first = $derived(all.findIndex((f) => f.best.z >= FOUND));
	const found = $derived(peakOf(flock)), close = $derived(near(flock, flock.best));
	const far = $derived(flock.birds.reduce((s, b) => s + Math.hypot(b.x - flock.best.x, b.y - flock.best.y), 0) / MANY);
	const mean = $derived(all.map(meanHeight)), lone = $derived(alone.map(meanHeight));

	const counts = $derived(counting && enough[level] ? table[level].map((v) => `${v}번`) : null);
	const away = (p: Spot, q: Spot) => Math.hypot(p.x - q.x, p.y - q.y);

	function over(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, best = flock.best, bx = s.x(best.x), by = s.y(best.y);
		g.lineCap = 'round'; g.lineJoin = 'round';
		/* 무리가 찾은 자리로 끌리는 줄. 힘이 셀수록 짙고 굵다 */
		if (level) {
			g.strokeStyle = alpha(c.hand, 0.16 + 0.09 * level); g.lineWidth = 0.6 + 0.2 * level; g.beginPath();
			for (const b of birds) { g.moveTo(s.x(b.x), s.y(b.y)); g.lineTo(bx, by); }
			g.stroke();
		}
		/* 지나온 길. 오래된 것일수록 옅다 */
		for (let q = 2; q >= 0; q--) {
			const a = all[k - q], b = all[k - q + 1]; if (!a || (!q && !part)) continue;
			g.strokeStyle = alpha(c.model, 0.5 - 0.17 * q); g.lineWidth = 1.5; g.beginPath();
			a.birds.forEach((p, i) => { const e = q ? b.birds[i] : birds[i]; g.moveTo(s.x(p.x), s.y(p.y)); g.lineTo(s.x(e.x), s.y(e.y)); });
			g.stroke();
		}
		for (const b of birds) { const x = s.x(b.x), y = s.y(b.y), dx = 0.45 * b.dx * s.ux, dy = -0.45 * b.dy * s.uy; if (Math.hypot(dx, dy) > 9) arrow(g, x, y, x + dx, y + dy, c.model, 1.8, 7); mark(g, x, y, 4.5, c.model, c.paper); }
		for (const [w, color] of [[5.5, c.paper], [2.5, c.ink]] as const) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.arc(bx, by, 9.5, 0, 7); g.stroke(); }
		/* 봉우리에 오르기 전에는 고리의 위나 아래, 봉우리에서 먼 쪽에 높이를 적는다 */
		const p = PEAKS.reduce((m, p) => (away(p, best) < away(m, best) ? p : m)), under = best.y < p.y + 0.25 && best.y > 0.5;
		if (away(p, best) >= 0.3) text(g, `${fmt(best.z, 0)} m`, Math.min(s.r - 22, Math.max(s.l + 22, bx)), by + (under ? 22 : -22), c.ink, { size: 14, weight: 700, align: 'center', halo: c.paper });
	}

	/* 식 옆의 그림. 새 한 마리의 다음 움직임을 세 화살표로 나누어 본다 */
	const WAS: Vec = [0.1, 0.8];
	let bird = $state.raw<Spot>({ x: 0.6, y: 0.4 }), mine = $state.raw<Spot>({ x: 1.4, y: 2 }), ours = $state.raw<Spot>({ x: 3.2, y: 0.7 });
	let toss = $state(0);
	const dice = $derived.by(() => { if (!toss) return [0.8, 0.9]; const r = rng(70 + toss); return [Math.round(r.next() * 100) / 100, Math.round(r.next() * 100) / 100]; });
	const lab = $derived(turn(bird, WAS, mine, ours, pull, dice[0], dice[1]));
	const total = $derived<Vec>([lab.keep[0] + lab.own[0] + lab.group[0], lab.keep[1] + lab.own[1] + lab.group[1]]), long = $derived(Math.hypot(...total));
	const signed = (v: number) => (v < -0.04 ? `(${fmt(v, 1)})` : fmt(Math.abs(v), 1));
	function chain(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c; let { x, y } = bird;
		g.setLineDash([1, 5]); g.lineCap = 'round'; g.lineWidth = 1.5; g.strokeStyle = c.ink3;
		for (const p of [mine, ours]) { g.beginPath(); g.moveTo(s.x(x), s.y(y)); g.lineTo(s.x(p.x), s.y(p.y)); g.stroke(); }
		g.setLineDash([]);
		for (const [v, color] of [[lab.keep, c.ink3], [lab.own, c.ink], [lab.group, c.hand]] as const) { arrow(g, s.x(x), s.y(y), s.x(x + v[0]), s.y(y + v[1]), color, 2.5, 9); x += v[0]; y += v[1]; }
		arrow(g, s.x(bird.x), s.y(bird.y), s.x(bird.x + lab.sum[0]), s.y(bird.y + lab.sum[1]), c.model, 3.5, 12);
	}
</script>

<Sim
	change={{ from: 'simulated-annealing', text: '혼자 걷지 않고 스무 마리가 함께 납니다. 누군가 더 높은 자리를 찾으면 모두에게 알립니다.' }}
	legend={[
		...(wide ? [] : [{ tone: 'hand' as const, text: '출발점 (끌어서 옮김)' }]), { tone: 'model', text: '새 (화살표는 날아가는 쪽)' }, { tone: 'ink', text: '무리가 찾은 가장 높은 자리', mark: 'ring' },
		...(level ? [{ tone: 'hand' as const, text: '그 자리로 끌리는 힘', mark: 'line' as const }] : []),
		...(fog ? [{ tone: 'rule2' as const, text: '안개. 아직 안 가 본 곳', mark: 'area' as const }] : [])
	]}
	predict={{
		ask: '‘무리를 따라가는 힘’을 가장 세게 하면 스무 마리가 금세 한곳으로 몰립니다. 이렇게 100번 날려 보내면 가장 높은 980 m 봉우리를 몇 번쯤 찾을까요?',
		options: ['거의 100번', '60번쯤', '20번도 안 된다'],
		answer: 2,
		because: '17번입니다. 먼저 눈에 띈 봉우리로 서둘러 몰리느라 동쪽까지 가 볼 틈이 없었습니다. 모두 한곳에 모인 것은 서로 따라간 결과라서, 그것만 보고 거기가 가장 높다고 믿을 수는 없습니다.',
		check: '힘을 오른쪽 끝까지 올리고 ‘100번 해 보기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '서로 알려 주지 않기', look: '새 한 마리가 980 m 봉우리의 비탈 865 m까지 올랐지만 다른 새들은 모릅니다. 30번을 움직여도 온 산에 흩어진 채 저마다 찾은 자리 둘레에 머뭅니다.', run: () => go(0) },
		{ title: '안개를 켜고 세게 따르기', look: '멀리 나갔다가도 곧 되돌아와 660 m 봉우리에 모입니다. 안개는 서쪽만 걷혔습니다. 안개를 끄면 아무도 가 보지 않은 980 m 봉우리가 나타납니다.', run: () => go(6, { fog: true }) },
		{ title: '온 산에 흩어 놓고 세게 따르기', look: '힘은 똑같이 세지만 이번에는 980 m 봉우리에 모입니다. 처음부터 그 근처에 있던 새가 있어서입니다. 100번 하면 거의 100번 다 찾습니다.', run: () => go(6, { wide: true }) }
	]}
>
	{#snippet intro()}
		<p>가장 높은 봉우리를 찾으려고 새 스무 마리를 산기슭 한곳에서 사방으로 날려 보냅니다. 새들은 움직일 때마다 그 자리의 높이를 재고, 지금까지 무리가 찾은 가장 높은 자리를 서로 알려 줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<Mountain label="위에서 내려다본 산 지도와 그 위를 나는 새 스무 마리" {seen} bind:fog maxHeight={384} notes={counts} {over} ontap={(p) => { put(snap(p)); put2(); }}>
			{#snippet children(s)}
				{#if !wide}<Handle s={{ ...s, grid: PACE }} x={start.x} y={start.y} label="출발점" bx={[0, WIDTH]} by={[0, DEPTH]} onmove={put} onend={put2} />{/if}
			{/snippet}
		</Mountain>
		<div class="under">
			<Chart label="움직일 때마다 스무 마리의 평균 높이" height={196} x={[0, MOVES]} y={[0, 1000]} xlabel="움직인 횟수" ylabel="스무 마리의 평균 높이 (m)" series={[{ name: '따로따로 날 때', data: lone, tone: 'ink3', dash: true }, { name: level ? `힘 ${pull}로 따를 때` : '지금', data: mean.slice(0, k + 1), tone: 'model' }]} />
			<div class="count">
				<p>힘마다, 100번 가운데 {TOP.z} m를 찾은 횟수</p>
				{#if counting}
					<Bars label="무리를 따라가는 힘마다 가장 높은 봉우리를 찾은 횟수" items={PULLS.map((v, i) => ({ label: String(v), value: table[i][0], tone: 'good', off: i !== level }))} picked={level} max={100} f={(v) => int(v) + '번'} labelWidth="2.6em" />
				{:else}
					<p class="hint">‘100번 해 보기’를 누르면 힘마다 100번씩 날려 보고 여기에 셉니다.</p>
				{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 번씩" />
		<Btn on={counting} onclick={() => { if (counting) { counting = false; many.clear(); } else hundred(); }}>100번 해 보기</Btn>
		{#if wide}<div class="late"><Toggle label="온 산에 흩어 놓고 출발" bind:checked={wide} onchange={put2} /></div>{/if}
		<Slider label="무리를 따라가는 힘" bind:value={level} min={0} max={PULLS.length - 1} step={1} f={(v) => (PULLS[v] ? String(PULLS[v]) : '0 (따로따로)')} ends={['따르지 않음', '세게 따름']} onchange={() => again()} />
	{/snippet}

	{#snippet now()}
		{#if run.done}
			{#if found === 0 && level}
				<p>{first}번 움직였을 때 {TOP.z} m 봉우리를 찾았습니다. {MOVES}번 움직인 지금은 {close === MANY ? '스무 마리가 모두' : `스무 마리 가운데 ${close}마리가`} 그 둘레에 모여 있습니다.</p>
			{:else if found > 0 && close >= 15}
				<p>{close === MANY ? '스무 마리가 모두' : `스무 마리 가운데 ${close}마리가`} {PEAKS[found].z} m 봉우리 둘레에 모였습니다. {fog ? '모두 모였으니 가장 높은 곳처럼 보입니다. 안개를 걷어 보세요.' : `더 높은 ${TOP.z} m 봉우리에는 아무도 가 보지 못했습니다.`}</p>
			{:else}
				<p>{MOVES}번을 움직였지만 새들은 흩어져 있습니다. 가장 높이 찾은 자리는 <b class="num">{fmt(flock.best.z, 0)}</b> m이고, 그 둘레에 있는 새는 {close}마리입니다.</p>
			{/if}
			{#if counting && enough[level]}<p>같은 힘으로 100번 날려 보내면 <b class="num">{table[level][0]}</b>번 {TOP.z} m 봉우리를 찾습니다.</p>
			{:else if level}<p>평균 높이는 <b class="num">{fmt(mean[k], 0)}</b> m입니다. 같은 새들이 서로 알려 주지 않고 따로따로 날았다면 {fmt(lone[k], 0)} m였습니다.</p>
			{:else}<p>평균 높이는 <b class="num">{fmt(mean[k], 0)}</b> m입니다. 힘을 조금만 올려 다시 날려 보세요.</p>{/if}
		{:else if k || part}
			<p>{k ? `${k}번 움직였습니다. ` : ''}지금까지 찾은 가장 높은 자리는 <b class="num">{fmt(flock.best.z, 0)}</b> m입니다.</p>
			<p>{level ? `새들은 그 자리에서 평균 ${fmt(far, 1)} km 떨어져 있습니다.` : '서로 알려 주지 않아서, 그 자리는 찾은 새만 압니다.'}</p>
		{:else if counting && enough[level]}
			<p>{level ? `힘 ${pull}로` : '서로 알려 주지 않고'} 100번 날려 보내니 <b class="num">{table[level][0]}</b>번 {TOP.z} m 봉우리를 찾았습니다. 봉우리마다 적힌 숫자가 거기를 가장 높은 자리로 알고 끝난 횟수입니다.</p>
		{:else}
			<p>스무 마리가 {wide ? '온 산에 흩어져 있습니다' : `출발점 둘레에 둥글게 퍼져 바깥쪽으로 날고 있습니다`}. 가장 높은 데 있는 새가 <b class="num">{fmt(flock.best.z, 0)}</b> m에 있습니다.</p>
			<p>{level ? '나머지 새들도 그 자리를 알고, 줄을 따라 조금씩 끌려갑니다.' : '다른 새들은 그 자리를 모릅니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>새 한 마리를 입자라고 부릅니다. 입자는 자기가 찾은 가장 높은 자리와 무리가 찾은 가장 높은 자리, 두 곳을 기억합니다. 움직일 때마다 세 방향을 더해 다음 자리를 정합니다. 지금까지 가던 쪽, 내가 찾은 곳 쪽, 무리가 찾은 곳 쪽입니다. 새 자리의 높이를 재서 더 높으면 기억을 고칩니다.</p>
		<p>무리를 따라가는 힘이 약하면 가던 쪽으로 멀리까지 살피다가, 누가 더 높은 곳을 찾으면 천천히 그리로 모입니다. 힘이 세면 멀리 가 보기도 전에 처음 찾은 봉우리로 되돌아옵니다. 힘이 0.2이면 100번 가운데 85번은 열 번 안에 980 m 봉우리를 찾습니다. 서로 알려 주지 않으면 서른 번을 움직여도 24번뿐입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{v}\ \leftarrow\ 0.8\,v+0.3\,r_1(p-x)+\hand{c}\,r_2(g-x)`} say="새 속도 v는 0.8 곱하기 가던 속도 v, 더하기 0.3 곱하기 r1 곱하기 p 빼기 x, 더하기 c 곱하기 r2 곱하기 g 빼기 x">
			x는 지금 자리, v는 한 번에 움직이는 방향과 거리이고, 다음 자리는 x에 새 v를 더한 곳입니다. p는 내가 찾은 가장 높은 자리, g는 무리가 찾은 가장 높은 자리입니다. <span class="k-hand">c</span>가 무리를 따라가는 힘, 0.3은 내가 찾은 곳을 따라가는 힘, 0.8은 가던 속도를 이어 가는 비율입니다. r₁과 r₂는 움직일 때마다 0과 1 사이에서 새로 뽑는 수라서, 같은 자리에 있는 새도 조금씩 다르게 끌려갑니다.
		</Formula>
		<Formula html={tex`0.8\times\live{v}{0.1}+0.3\times\live{a}{0.80}\times\live{p}{0.8}+\hand{\live{c}{0.2}}\times\live{b}{0.90}\times\live{g}{2.6}=\model{\live{s}{0.74}}`} live={{ v: fmt(WAS[0], 1), a: fmt(dice[0], 2), p: signed(mine.x - bird.x), c: String(pull), b: fmt(dice[1], 2), g: signed(ours.x - bird.x), s: fmt(total[0], 2) }} say="세 화살표의 가로 길이를 더한 값">
			그림에 있는 세 화살표의 가로 길이(km)만 더한 것입니다. 왼쪽으로 가면 음수입니다. 세로도 똑같이 더합니다. {long > FAST ? `합친 화살표가 ${fmt(long, 1)} km나 되어 길이만 ${FAST} km로 줄였습니다. 한 번에 그보다 멀리는 가지 못합니다.` : `한 번에 움직이는 거리는 ${FAST} km를 넘지 못합니다.`}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<ul class="key"><li><i style:background="var(--ink3)"></i>가던 쪽</li><li><i style:background="var(--ink)"></i>내가 찾은 곳 쪽</li><li><i style:background="var(--hand)"></i>무리가 찾은 곳 쪽</li><li><i class="sum"></i>셋을 이은 다음 움직임</li></ul>
		<Plot x={[0, 3.8]} y={[0, 2.5]} square aspect={1.4} maxHeight={320} xlabel="가로 (km)" ylabel="세로 (km)" xticks={[0, 1, 2, 3]} yticks={[0, 1, 2]} label="새 한 마리의 다음 움직임. 가던 쪽, 내가 찾은 곳 쪽, 무리가 찾은 곳 쪽 화살표를 이어 붙인 것" draw={chain}>
			{#snippet children(s)}
				{const t = $derived({ ...s, grid: 0.1 })}
				<Handle s={t} x={mine.x} y={mine.y} label="내가 찾은 곳" onmove={(p) => (mine = p)} />
				<Handle s={t} x={ours.x} y={ours.y} label="무리가 찾은 곳" onmove={(p) => (ours = p)} />
				<Handle s={t} x={bird.x} y={bird.y} label="새" tone="model" onmove={(p) => (bird = p)} />
				{#each [{ p: mine, t: '내가 찾은 곳' }, { p: ours, t: '무리가 찾은 곳' }, { p: bird, t: '새' }] as d (d.t)}
					<text class="tag" x={Math.min(s.r - 44, Math.max(s.l + 40, s.x(d.p.x)))} y={s.y(d.p.y) + (d.t !== '새' && s.y(d.p.y) > s.t + 30 ? -16 : 25)} text-anchor="middle">{d.t}</text>
				{/each}
			{/snippet}
		</Plot>
		<p class="toss"><Btn onclick={() => toss++}>r 다시 뽑기</Btn> <span>r₁ = {fmt(dice[0], 2)}, r₂ = {fmt(dice[1], 2)}</span></p>
	{/snippet}

	{#snippet limit()}
		<p>알맞은 힘이 얼마인지는 미리 알 수 없습니다. 이 산에서는 0.1이나 0.2가 좋지만, 산의 모양이나 출발하는 방법, 한 번에 갈 수 있는 거리가 달라지면 알맞은 힘도 달라집니다. 스무 마리가 모두 모인 뒤에는 새로운 곳을 살피는 새가 없어서, 낮은 봉우리에 모였다면 그대로 끝납니다.</p>
		<p>봉우리가 넷뿐인 이 산에서는 언덕 오르기를 여러 번 하는 것보다 크게 낫지 않습니다. 스무 마리가 {MOVES}번 움직이는 동안 높이를 {MANY * (MOVES + 1)}번 재는데, 그만큼이면 언덕 오르기도 아무 데서나 13번쯤 새로 출발해 거의 틀림없이 꼭대기를 찾습니다.</p>
		<p>보통은 가로와 세로의 r을 따로 뽑지만, 여기서는 화살표가 목표를 똑바로 향하도록 같은 r을 곱했습니다. 지도 끝을 넘어간 새는 절반 빠르기로 되돌아오게 했고, 950 m보다 높은 자리에 닿으면 {TOP.z} m 봉우리를 찾은 것으로 쳤습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1995년 제임스 케네디와 러셀 에버하트가 발표했습니다. 처음에는 새 떼나 물고기 떼의 움직임을 흉내 내려던 모의실험이었고, 이를 함수의 가장 좋은 값을 찾는 방법으로 바꾸었습니다.</p>
		<p>가던 속도에 곱하는 수(여기서는 0.8)는 처음에 없었습니다. 1998년에 시(Shi)와 에버하트가 넣었고, 이 수로 넓게 살피는 정도와 한곳에 모이는 정도를 조절합니다.</p>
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
	.key i { width: 18px; height: 3px; border-radius: 2px; }
	.key .sum { height: 5px; background: var(--model); }
	.tag { font-size: 13px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.toss { display: flex; align-items: center; gap: 12px; margin: 10px 0 0; font-size: 14px; color: var(--ink2); }
	.toss span { font-variant-numeric: tabular-nums; }
	@media (min-width: 620px) { .under { grid-template-columns: minmax(0, 1fr) 280px; } }
</style>
