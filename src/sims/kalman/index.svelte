<script lang="ts">
	import { Sim, Plot, Chart, Bars, Player, Slider, Choice, Formula, Runner, tex, rng, fmt, pct, clamp, alpha, arrow, mark, type Scale } from '#kit';
	import { along, drive, far, inZone, kalman, MAP, miss, REACH, reckon, ROAD, SEED, STEPS, STRIDE, trustOf, ZONE, type P2, type Way } from './algo';

	let way = $state<Way>('open');
	let level = $state(0.5); // 신호를 믿는 정도. 0 어림셈만, 1 신호만
	/* t 는 끝낸 걸음, phase 는 다음 걸음의 어디까지 보였는가: 1 어림함, 2 신호까지 받음 */
	let t = $state(0), phase = $state(0);
	const trust = $derived(trustOf(level));
	const d = $derived(drive(rng(SEED), way));
	const f = $derived(kalman(d, trust));
	const dead = $derived(reckon(d));
	const cur = $derived(phase ? t + 1 : t);

	/* 처음 세 걸음과 터널을 나온 첫 신호는 어림, 신호, 섞기를 나누어 보여 준다 */
	const slow = () => !run.playing || t < 3 || (way === 'tunnel' && t === ZONE.tunnel[1]);
	const run = new Runner({
		rate: 1.1,
		step() {
			if (slow() && phase < 2) phase++;
			else { phase = 0; t++; }
			run.rate = slow() ? 1.1 : 6;
			return t < STEPS;
		},
		reset() { t = 0; phase = 0; run.rate = 1.1; }
	});
	function jump(n: number) { run.reset(); t = run.count = n; if (n >= STEPS) run.done = true; }
	/* 아직 달리지 않았으면 끝까지 달린 결과를 곧바로 보여 준다 */
	const show = () => { if (!t && !run.playing) jump(STEPS); };
	function set(o: { way?: Way; level?: number }) { way = o.way ?? 'open'; level = o.level ?? 0.5; }

	const radius = (v: number) => REACH * Math.sqrt(v);
	/* 달리기 전에는 끝까지 달렸을 때의 두 값을 미리 보여 주고, 섞은 쪽은 물음표로 비워 둔다 */
	const err = $derived({ gps: miss(d.gps, d.truth, t || STEPS), dead: miss(dead, d.truth, t || STEPS), mix: t ? miss(f.at, d.truth, t) : 0 });
	const held = $derived.by(() => { let c = 0; for (let i = 1; i <= t; i++) if (far(f.at[i], d.truth[i]) < radius(f.tight[i])) c++; return c; });
	const m = (v: number) => (Number.isFinite(v) ? `${fmt(v, 1)} m` : '없음');
	const r0 = (v: number) => fmt(radius(v), radius(v) < 9.95 ? 1 : 0);
	const size = (v: number) => (v < 1 ? fmt(v, 2) : v < 10 ? fmt(v, 1) : fmt(v, 0));

	let width = $state(0);
	const phone = $derived(width > 0 && width < 560);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, u = s.ux, at = (p: P2) => [s.x(p[0]), s.y(p[1])] as const;
		const poly = (pts: readonly P2[]) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = at(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
		const part = (a: number, b: number) => { const out: P2[] = []; for (let v = a; v < b; v += 3) out.push(along(v)); out.push(along(b)); return out; };
		const ring = (p: P2, r: number, line: string, fill?: string, dash: number[] = []) => { const [x, y] = at(p); g.beginPath(); g.arc(x, y, Math.max(0.5, r * u), 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } g.setLineDash(dash); g.strokeStyle = line; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); };

		/* 길, 터널, 높은 건물 */
		g.lineJoin = 'round'; g.lineCap = 'round';
		poly(ROAD); g.strokeStyle = c.rule2; g.lineWidth = 16 * u + 2; g.stroke(); g.strokeStyle = c.paper2; g.lineWidth = 16 * u; g.stroke();
		if (way !== 'open') {
			const [a, b] = ZONE[way], A = (a - 0.5) * STRIDE, B = (b + 0.5) * STRIDE;
			if (way === 'tunnel') { g.lineCap = 'butt'; poly(part(A, B)); g.strokeStyle = alpha(c.ink3, 0.55); g.lineWidth = 16 * u; g.stroke(); }
			else { const put: P2[] = []; g.fillStyle = alpha(c.ink3, 0.32); for (let v = A + 4; v <= B; v += 19) { const p = along(v), q = along(v + 1), n = far(p, q), nx = -(q[1] - p[1]) / n, ny = (q[0] - p[0]) / n; for (const k of [-19, 19]) { const b: P2 = [p[0] + nx * k, p[1] + ny * k]; if (put.some((o) => far(o, b) < 17)) continue; put.push(b); const [x, y] = at(b); g.fillRect(x - 6 * u, y - 6 * u, 12 * u, 12 * u); } } }
			g.lineCap = 'round';
		}
		const last = f.at[t], now = d.truth[cur], next = phase ? f.guess[t + 1] : null, sig = phase === 2 ? d.gps[t + 1] : phase === 1 ? null : d.gps[t];
		/* 지나온 길 셋: 진짜, 어림셈만, 섞어서 */
		if (cur) { poly(part(0, cur * STRIDE)); g.strokeStyle = c.good; g.lineWidth = 2; g.stroke(); }
		const upto = phase === 2 ? t + 1 : t;
		for (let i = 0; i <= upto; i++) { const z = d.gps[i]; if (z) { const [x, y] = at(z); mark(g, x, y, phone ? 2.5 : 3.5, i === upto ? c.ink : c.ink3); } }
		if (cur) { poly(dead.slice(0, cur + 1)); g.strokeStyle = c.ink; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); const [x, y] = at(dead[cur]); mark(g, x, y, 4, c.paper, c.ink); }
		/* 번진 정도. 파랑은 짐작한 자리, 주황은 신호 */
		if (phase) ring(next!, radius(f.wide[t + 1]), c.model, alpha(c.model, 0.13)); else ring(last, radius(f.tight[t]), c.model, alpha(c.model, 0.13));
		if (sig && t && !run.done || (phase === 2 && sig)) ring(sig, REACH * trust, c.hand, undefined, [4, 4]);
		if (t) { poly(f.at.slice(0, t + 1)); g.strokeStyle = c.model; g.lineWidth = 2.5; g.stroke(); }
		/* 한 걸음의 속: 어림, 신호, 당기기 */
		if (phase) {
			const [ax, ay] = at(last), [bx, by] = at(next!);
			arrow(g, ax, ay, bx, by, c.model, 2);
			if (sig) { const [x, y] = at(sig); g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(x, y); g.stroke(); mark(g, x, y, 5, c.ink, c.paper); }
			mark(g, ax, ay, 4, c.model, c.paper); mark(g, bx, by, 7, c.paper, c.model);
		} else {
			const [x, y] = at(last);
			if (sig && t && !run.done && (t <= 3 || !run.playing)) { const [bx, by] = at(f.guess[t]), [zx, zy] = at(sig); g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(zx, zy); g.stroke(); mark(g, bx, by, 5, c.paper, c.model); mark(g, zx, zy, 5, c.ink, c.paper); }
			mark(g, x, y, 7, c.model, c.paper);
		}
		const [x, y] = at(now); mark(g, x, y, 6, c.good, c.paper);
	}
	/* 걸음의 속을 보일 때 붙이는 이름 */
	const notes = $derived.by((): { p: P2; text: string; tone: string }[] => {
		if (run.done || (run.playing && t > 3 && !phase && !(way === 'tunnel' && t === ZONE.tunnel[1] + 1))) return [];
		const out: { p: P2; text: string; tone: string }[] = [];
		if (phase) { out.push({ p: f.guess[t + 1], text: '어림', tone: 'model' }); const z = d.gps[t + 1]; if (phase === 2 && z) out.push({ p: z, text: 'GPS 신호', tone: 'ink' }); }
		else if (t && d.gps[t]) out.push({ p: f.at[t], text: `${pct(f.gain[t])} 당김`, tone: 'model' });
		return out;
	});
	const zone = $derived(way === 'tunnel' ? { p: [195, 141] as P2, text: '터널' } : way === 'towers' ? { p: [342, 128] as P2, text: '높은 건물 사이' } : null);

	function strip(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = s.ux;
		if (way !== 'open') { const [a, b] = ZONE[way]; g.fillStyle = c.paper2; g.fillRect(s.x(a - 0.5), s.t, (b - a + 1) * w, s.b - s.t); }
		g.fillStyle = c.model;
		for (let i = 1; i <= t; i++) g.fillRect(s.x(i - 0.5) + 0.75, s.y(f.gain[i]), w - 1.5, s.b - s.y(f.gain[i]));
	}

	/* 믿는 정도마다 백 번씩 달려 본 평균 오차 */
	const LEVELS = Array.from({ length: 21 }, (_, i) => i / 20);
	const many = $derived(Array.from({ length: 100 }, (_, k) => drive(rng(k + 1), way)));
	const avg = (g: (q: (typeof many)[number]) => number) => many.reduce((s, q) => s + g(q), 0) / many.length;
	const curve = $derived(LEVELS.map((v) => [v, avg((q) => miss(kalman(q, trustOf(v)).at, q.truth, STEPS))] as const));
	const flat = $derived({ gps: avg((q) => miss(q.gps, q.truth, STEPS)), dead: avg((q) => miss(reckon(q), q.truth, STEPS)) });

	const eq = $derived.by(() => { const i = clamp(phase ? t + 1 : t, 1, STEPS), z = d.gps[i]; return { i, p: f.wide[i], r: trust * trust, k: f.gain[i], x: f.guess[i][0], z: z ? z[0] : NaN, a: f.at[i][0] }; });
	const big = (v: number) => (v >= 10 ? fmt(v, 0) : fmt(v, 1));
</script>

<Sim
	legend={[
		{ tone: 'good', text: '진짜 자리' }, { tone: 'ink3', text: 'GPS 신호' }, { tone: 'ink', text: '어림셈만 이은 길', mark: 'dash' }, { tone: 'model', text: '섞어서 짐작한 길', mark: 'line' },
		{ tone: 'model', text: '짐작이 빗나갈 범위 (95%)', mark: 'area' }, { tone: 'hand', text: '신호가 빗나갈 범위 (95%)', mark: 'ring' }
	]}
	predict={{
		ask: '어림셈만 이으면 평균 29.2 m, GPS만 쓰면 평균 18.5 m 빗나갑니다. 둘을 섞으면 평균 오차는 어떻게 될까요?',
		options: ['두 값의 가운데쯤이 된다', 'GPS만 쓸 때와 비슷하다', '둘보다 훨씬 작아진다'],
		answer: 2,
		because: '두 가지는 틀리는 방식이 다릅니다. 어림셈의 잘못은 천천히 쌓이고, GPS의 잘못은 그때마다 이리저리 튑니다. 그래서 섞으면 서로의 잘못을 덜어 줍니다.',
		check: '달리기를 누르고 지도 아래 막대 셋을 견주어 보세요.'
	}}
	change={{ from: 'hmm', text: '숨은 것이 맑음과 비 두 칸이 아니라 지도 위의 자리입니다. 지난 일을 되짚는 대신, 신호가 올 때마다 지금 자리를 고칩니다.' }}
	tries={[
		{ title: '신호만 믿기', look: '파란 선이 GPS 신호를 하나하나 쫓아가며 떨립니다. 평균 오차도 GPS만 쓸 때와 거의 같아집니다.', run: () => { set({ level: 1 }); jump(STEPS); } },
		{ title: '어림셈만 믿기', look: '선은 매끈하지만 진짜 길에서 벗어난 채 돌아오지 못하고, 갈수록 더 멀어집니다. 매끈하다고 맞는 것은 아닙니다.', run: () => { set({ level: 0 }); jump(STEPS); } },
		{ title: '터널 지나기', look: '신호가 끊기면 파란 동그라미가 점점 커집니다. 터널을 나와 처음 받은 신호에는 60%나 끌려가고, 동그라미가 다시 작아집니다.', run: () => { set({ way: 'tunnel' }); jump(11); run.play(); } },
		{ title: '높은 건물 사이 지나기', look: '건물에 부딪친 신호가 모두 아래쪽으로 45 m 밀립니다. 파란 선도 끌려 내려가는데 동그라미는 작은 그대로입니다. 필터는 속은 줄 모릅니다.', run: () => { set({ way: 'towers' }); jump(11); run.play(); } }
	]}
>
	{#snippet intro()}
		<p>버스가 시내를 달립니다. 속도계와 나침반으로 어림한 움직임은 조금씩 빗나가 쌓이고, GPS 신호는 그때마다 동서와 남북으로 15&nbsp;m쯤씩 떨립니다. 둘 다 못 미더운데, 버스는 어디쯤 있다고 보아야 할까요?</p>
	{/snippet}

	{#snippet stage()}
		<div bind:clientWidth={width}>
			<Plot x={[MAP.x0, MAP.x1]} y={[MAP.y0, MAP.y1]} axes={false} square aspect={(MAP.x1 - MAP.x0) / (MAP.y1 - MAP.y0)} maxHeight={phone ? width * 0.52 : 400} {draw} label="버스가 지나는 길의 지도. 진짜 자리와 GPS 신호, 어림셈만 이은 길, 둘을 섞어 짐작한 길">
				{#snippet children(s)}
					{#if t === 0 && !phase}<text class="tag" style:fill="var(--model-ink)" x={s.x(d.gps[0]![0])} y={s.y(d.gps[0]![1]) - radius(f.tight[0]) * s.ux - 8} text-anchor="middle">첫 짐작</text>{/if}
					{#if zone}<text class="zone" x={s.x(zone.p[0])} y={s.y(zone.p[1])} text-anchor="middle">{zone.text}</text>{/if}
					{#each notes as q (q.text)}<text class="tag" style:fill="var(--{q.tone === 'model' ? 'model-ink' : 'ink'})" x={s.x(q.p[0]) + 11} y={s.y(q.p[1]) - 11}>{q.text}</text>{/each}
					<path class="ruler" d="M{s.x(340)} {s.y(182) - 5}v5h{50 * s.ux}v-5" /><text class="zone" x={s.x(365)} y={s.y(182) - 9} text-anchor="middle">50 m</text>
				{/snippet}
			</Plot>
		</div>
		<div class="two">
			<div>
				<p class="cap">{t ? '진짜 자리에서 빗나간 평균 거리' : '끝까지 달리면 평균으로 빗나가는 거리'}</p>
				<Bars label="방법마다 진짜 자리에서 빗나간 평균 거리" labelWidth="4.6em" max={35} f={(v) => (v ? `${fmt(v, 1)} m` : '?')} items={[{ label: 'GPS만', value: err.gps || 0, tone: 'ink3' }, { label: '어림셈만', value: err.dead || 0, tone: 'ink3' }, { label: '섞어서', value: err.mix || 0, tone: 'model' }]} />
			</div>
			<Plot x={[0.5, STEPS + 0.5]} y={[0, 1]} yticks={[0, 0.5, 1]} xticks={[10, 20, 30, 40]} fy={(v) => pct(v)} fx={(v) => `${v}번째`} ylabel="신호 쪽으로 당긴 비율" aspect={3} maxHeight={126} draw={strip} label="걸음마다 신호 쪽으로 당긴 비율" />
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="달리기" step={phase === 0 ? '어림하기' : phase === 1 ? '신호 받기' : '섞기'} />
		<Slider label="신호를 믿는 정도" bind:value={level} min={0} max={1} step={0.05} f={(v) => `오차 ${size(trustOf(v))} m로 봄`} ends={['어림셈만', '신호만']} onchange={show} />
		<Choice label="길" value={way} options={[{ value: 'open', label: '트인 길' }, { value: 'tunnel', label: '터널' }, { value: 'towers', label: '높은 건물 사이' }]} onchange={(k) => (way = k as Way)} />
	{/snippet}

	{#snippet now()}
		{#if phase === 1}
			<p>움직였다고 어림한 만큼 자리를 옮겼습니다. 어림도 빗나가므로 파란 동그라미의 반지름이 <b class="num">{r0(f.tight[t])}&nbsp;m</b>에서 <b class="num">{r0(f.wide[t + 1])}&nbsp;m</b>로 커졌습니다.</p>
		{:else if phase === 2}
			{const z = $derived(d.gps[t + 1])}
			{#if z}<p>GPS는 어림한 자리에서 <b class="num">{fmt(far(z, f.guess[t + 1]), 0)}&nbsp;m</b> 떨어진 곳을 가리킵니다. 주황 점선은 이 신호가 그만큼 빗나갈 수 있다고 보는 범위입니다.</p>
			{:else}<p>터널 안이라 신호가 오지 않았습니다.</p>{/if}
		{:else if t === 0}
			<p>출발할 때 받은 GPS 신호 하나를 첫 짐작으로 삼았습니다. 진짜 자리에서 <b class="num">{fmt(far(f.at[0], d.truth[0]), 0)}&nbsp;m</b> 빗나가 있습니다. 이제부터 달리면서 고쳐 갑니다.</p>
		{:else if !run.done && (t <= 3 || !run.playing || (way === 'tunnel' && t === ZONE.tunnel[1] + 1))}
			{#if d.gps[t]}<p>신호 쪽으로 <b class="num">{pct(f.gain[t])}</b>만 당겼습니다. 파란 동그라미의 반지름은 {r0(f.wide[t])}&nbsp;m에서 {r0(f.tight[t])}&nbsp;m로 줄었습니다.</p>
				<p>당기기 전에는 진짜 자리에서 {fmt(far(f.guess[t], d.truth[t]), 0)}&nbsp;m, 당긴 뒤에는 {fmt(far(f.at[t], d.truth[t]), 0)}&nbsp;m 떨어져 있습니다.</p>
			{:else}<p>섞을 신호가 없어서 어림한 자리를 그대로 씁니다. 파란 동그라미의 반지름은 <b class="num">{r0(f.tight[t])}&nbsp;m</b>까지 커졌습니다.</p>{/if}
		{:else}
			<p>{run.done ? '끝까지 달렸습니다.' : `${t}번째 자리입니다.`} 평균으로 GPS만 쓰면 {m(err.gps)}{way === 'tunnel' && t >= ZONE.tunnel[0] ? '(터널 안은 빼고)' : ''}, 어림셈만 이으면 {m(err.dead)}, 섞으면 <span class="nb"><b class="num">{m(err.mix)}</b> 빗나갔습니다.</span></p>
			{#if !run.done && inZone(way, t)}<p>{way === 'tunnel' ? `신호가 끊긴 동안 파란 동그라미의 반지름이 ${r0(f.tight[t])} m까지 커졌습니다.` : '신호가 모두 한쪽으로 밀리고 있지만 필터는 그 사실을 모릅니다.'}</p>
			{:else if run.done}
				{#if way === 'towers' && held < 0.8 * t}<p>동그라미가 진짜 자리를 담은 것은 {t}번 가운데 {held}번뿐입니다. 신호가 한쪽으로 밀릴 수 있다는 것을 계산에 넣지 않았기 때문입니다.</p>
				{:else if trust < 5}<p>신호를 너무 믿어서 선이 신호를 따라 떨립니다.</p>
				{:else if held < 0.85 * t}<p>동그라미가 진짜 자리를 담은 것은 {t}번 가운데 {held}번뿐입니다. 신호를 실제보다 더 믿어서 동그라미가 너무 작습니다.</p>
				{:else if trust > 45}<p>신호를 거의 보지 않아서 어림셈의 작은 잘못이 그대로 쌓였습니다.</p>
				{:else}<p>동그라미는 {t}번 가운데 {held}번 진짜 자리를 담았습니다.</p>{/if}
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>걸음마다 세 가지를 합니다. 움직인 만큼 옮겨 <b>어림하고</b>, <b>신호를 받고</b>, 둘 사이의 한 점으로 <b>당깁니다</b>. 얼마나 당길지는 두 동그라미의 넓이로 정합니다. 넓이가 같으면 꼭 절반을 당기고, 파란 동그라미가 클수록 신호 쪽으로 더 당깁니다.</p>
		<p>어림만 하면 파란 동그라미가 커지고, 신호를 섞으면 작아집니다. 지금 얼마나 모르는지를 자리와 함께 계산하는 것입니다. 그래서 섞는 비율이 저절로 달라집니다. 처음에는 많이 당기다가 차츰 줄이고, 터널을 막 나왔을 때는 다시 많이 당깁니다. 지난 신호 몇 개를 평균해 선을 다듬는 방법에는 이런 동그라미가 없습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`K=\frac{\model{P}}{\model{P}+\hand{R}}=\frac{\live{p}{000}}{\live{p}{000}+\live{r}{000}}=\live{k}{0.00}`} live={{ p: big(eq.p), r: Number.isFinite(eq.z) ? big(eq.r) : '∞', k: fmt(eq.k) }} say="섞는 비율 K는 어림의 분산을, 어림의 분산과 신호의 분산을 더한 값으로 나눈 것">
			P는 어림한 자리가, R는 신호가 빗나가는 정도를 제곱한 값입니다. 파란 동그라미와 주황 동그라미의 넓이에 비례합니다. {eq.i === 1 ? '첫' : `${eq.i}번째`} 걸음의 숫자입니다. 신호가 없는 걸음에서는 R를 무한대로 보아 K가 0이 됩니다.
		</Formula>
		<Formula html={tex`\model{\hat{x}}=x^{-}+K\,(z-x^{-})=\model{\live{a}{000}}`} live={{ a: fmt(eq.a, 0) }} say="새 짐작은 어림한 자리에, 신호와 어림의 차이에 K를 곱한 만큼을 더한 것">
			어림한 자리 x⁻에서 신호 z 쪽으로 K만큼 당깁니다. 동쪽으로 잰 값으로 보면 어림은 {fmt(eq.x, 0)} m, 신호는 {Number.isFinite(eq.z) ? `${fmt(eq.z, 0)} m` : '없음'}, 섞은 답은 {fmt(eq.a, 0)} m입니다.
		</Formula>
		<Formula html={tex`P\leftarrow(1-K)\,P`} say="섞고 나면 P가 1 빼기 K 배로 줄어든다">
			섞고 나면 파란 동그라미의 넓이가 그만큼 줄어듭니다. 다음 걸음을 어림할 때 P는 다시 커집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="신호를 믿는 정도에 따른 평균 오차. 백 번씩 달려 본 평균" height={240} x={[0, 1]} y={[0, 35]} fx={(v) => `${size(trustOf(v))} m`} fy={(v) => `${v} m`} ylabel="백 번 달려 본 평균 오차" xlabel="GPS가 빗나간다고 본 정도" vline={{ at: level, text: '지금' }}
			series={[{ name: '섞어서', data: curve, tone: 'model' }, { name: way === 'tunnel' ? 'GPS만 (터널 빼고)' : 'GPS만', data: [[0, flat.gps], [1, flat.gps]], tone: 'ink3', dash: true }, { name: '어림셈만', data: [[0, flat.dead], [1, flat.dead]], tone: 'ink', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>신호가 이리저리 빗나가더라도 평균하면 0이고, 얼마나 빗나가는지 안다는 것이 바탕에 깔려 있습니다. 건물에 부딪친 신호처럼 한쪽으로만 밀리면 속습니다.</p>
		<p>짐작을 동그라미 하나로만 적으므로 ‘이 방 아니면 저 방’처럼 둘로 나뉜 짐작은 담지 못합니다. 그럴 때는 다음에 나올 파티클 필터를 씁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1960년 루돌프 칼만이 잡음 섞인 측정값에서 원래 신호를 골라내고 앞날을 미리 계산하는 새 방법을 발표했습니다. 미국 항공우주국 에임스 연구소의 스탠리 슈밋이 그를 불러 이야기를 듣고, 달에 가는 아폴로 우주선의 자리를 계산하는 연구에 이 방법을 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 36px; align-items: end; padding-top: 6px; }
	.nb { white-space: nowrap; }
	.cap { font-size: 13px; color: var(--ink2); margin: 0 0 2px; }
	text { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.tag { font-size: 14px; font-weight: 650; fill: var(--ink); }
	.zone { font-size: 13px; fill: var(--ink2); }
	.ruler { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	@media (max-width: 619px) { .two { grid-template-columns: minmax(0, 1fr); gap: 12px; } }
</style>
