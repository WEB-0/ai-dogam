<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Formula, Runner, tex, alpha, fmt, mark, paintField, pct, rgba, screen, type Scale } from '#kit';
	import { COUNTS, crowd, DIRS, Film, fits, FRESH, near, RATE, REACH, ROOMS, roomOf, rooms, settle, solid, trip, WALLS, type Cloud, type Move, type P2 } from './algo';

	const SEED = 2765, EIGHT = Array.from({ length: 8 }, (_, i) => i);
	const LEG = 24, MORE = 30, TURN = 16; // 처음 걷는 걸음 수, 옮긴 뒤에 더 걷는 걸음 수, 모퉁이를 지나는 걸음
	const START_NOTCH = 4;

	let notch = $state(START_NOTCH); // 점의 수는 25·2^notch
	let fresh = $state(false);
	let pick = $state(0); // 큰 지도에 보이는 것은 여덟 번 가운데 몇째인가
	let moves = $state.raw<Move[]>([]);
	let grab = $state.raw<P2 | null>(null); // 로봇을 끌고 있는 동안의 자리
	/* t 는 걸음, phase 는 그 걸음의 어디까지 보였는가: 0 옮긴 뒤(맨 처음에는 뿌린 뒤), 1 잰 뒤, 2 골라 다시 뿌린 뒤 */
	let t = $state(0), phase = $state(0);

	const n = $derived(COUNTS[notch]);
	const since = $derived(moves.at(-1)?.t ?? 0);
	const end = $derived(since ? since + MORE - 1 : LEG);
	const steps = $derived(trip(end + 1, moves));
	const films = $derived(EIGHT.map((i) => new Film(n, SEED + i, steps, fresh ? FRESH : 0)));
	const film = $derived(films[pick]);
	const shot = $derived(film.at(t));
	const seen = (f: Film): Cloud => (phase === 2 ? f.at(t).next : f.at(t).moved);
	const cloud = $derived(seen(film));

	const plain = $derived(!moves.length);
	const wait = $derived(moves.findLast((m) => m.t === t + 1)); // 옮겨 놓고 아직 걷지 않았다
	const robot = $derived<P2>(grab ?? (wait ? [wait.x, wait.y] : [steps[t].robot.x, steps[t].robot.y]));
	const fooled = $derived(!!wait || (!!grab && (t > 0 || phase > 0)));
	const read = $derived(phase > 0 && !fooled && !grab); // 지금 자리에서 거리를 쟀는가
	const close = $derived(films.map((f) => near(seen(f), robot[0], robot[1])));
	const share = $derived(rooms(cloud));

	/* 처음 두 걸음, 모퉁이를 지날 때, 몰래 옮긴 뒤 첫 걸음은 옮기기, 재기, 뿌리기를 나누어 보여 준다 */
	const slow = (k: number) => !run.playing || k <= 1 || (plain && k === TURN) || (since > 0 && k === since);
	const run = new Runner({
		rate: 1.1,
		step() {
			if (phase < 2) phase++;
			else { t++; phase = slow(t) ? 0 : 2; }
			run.rate = phase < 2 || slow(t + 1) ? 1.1 : 4;
			return !(t >= end && phase === 2);
		},
		reset() { t = 0; phase = 0; moves = []; grab = null; pick = 0; run.rate = 1.1; }
	});
	function jump(k: number) { run.pause(); t = k; phase = 2; run.count = 3 * k + 2; run.done = k >= end; }
	function set(o: { notch?: number; fresh?: boolean }) { run.reset(); notch = o.notch ?? START_NOTCH; fresh = o.fresh ?? false; }
	function sneak(x: number, y: number) { jump(LEG); moves = [{ t: LEG + 1, x, y }]; run.done = false; }

	let was = false;
	function hold(p: { x: number; y: number }) {
		if (!grab) { was = run.playing; run.pause(); if (t > 0 || phase > 0) phase = 2; }
		grab = settle(p.x, p.y);
	}
	function release() {
		if (!grab) return;
		const at = t === 0 && phase === 0 ? 0 : t + 1, [x, y] = grab;
		moves = [...moves.filter((m) => m.t < at), { t: at, x, y }]; grab = null; run.done = false;
		if (was) run.play();
	}

	let width = $state(0);
	const phone = $derived(!screen.wide);
	const FLOOR = { x: [-0.12, 16.12] as [number, number], y: [-0.12, 8.12] as [number, number], axes: false, square: true, aspect: 16.24 / 8.24 };
	/* 그림의 높이를 지도의 가로세로 비에 꼭 맞춘다 */
	const tall = $derived(phone ? (width || 358) / FLOOR.aspect : 430);
	const cols = $derived(phone ? 4 : 8), low = $derived((((width || 800) - (cols - 1) * (phone ? 6 : 10)) / cols - 6) / FLOOR.aspect);

	function walls(g: CanvasRenderingContext2D, s: Scale, color: string, w: number) {
		g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'square'; g.beginPath();
		for (const [a, b, c, d] of WALLS) { g.moveTo(s.x(a), s.y(b)); g.lineTo(s.x(c), s.y(d)); }
		g.stroke(); g.lineCap = 'butt';
	}
	const block = (g: CanvasRenderingContext2D, s: Scale) => { g.fillStyle = s.c.paper2; g.fillRect(s.x(2.6), s.y(1.8), s.x(10.6) - s.x(2.6), s.y(0) - s.y(1.8)); };

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, z = steps[t].z, r = phone ? 1.7 : 2.5;
		/* 잰 네 거리와 맞는 자리 */
		if (phase === 1 && read) { const [R, G, B] = rgba(c.model, 1); paintField(g, s, (x, y) => (solid(x, y) ? [0, 0, 0, 0] : [R, G, B, 150 * fits(x, y, z)]), 3, true); }
		block(g, s);
		/* 로봇이 걸어온 길 */
		if (t > 0 && !wait) { const m = moves.find((q) => q.t === since && since > 0); g.beginPath(); if (m) g.moveTo(s.x(m.x), s.y(m.y)); for (let k = since; k <= t; k++) g.lineTo(s.x(steps[k].robot.x), s.y(steps[k].robot.y)); g.strokeStyle = c.good; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); }
		/* 점들 */
		const { x, y } = cloud, N = x.length;
		if (phase === 0 && t > 0) {
			const old = film.at(t - 1).next;
			g.strokeStyle = alpha(c.model, 0.35); g.lineWidth = 1; g.beginPath(); for (let i = 0; i < N; i++) if (!shot.hit[i]) { g.moveTo(s.x(old.x[i]), s.y(old.y[i])); g.lineTo(s.x(x[i]), s.y(y[i])); } g.stroke();
			for (let i = 0; i < N; i++) if (shot.hit[i]) mark(g, s.x(x[i]), s.y(y[i]), 4, c.ink3, undefined, 'cross');
		}
		if (phase === 1 && read) { for (let i = 0; i < N; i++) { const f = shot.fit[i]; if (f < 0.05) mark(g, s.x(x[i]), s.y(y[i]), r * 0.8, alpha(c.ink3, 0.55)); } for (let i = 0; i < N; i++) { const f = shot.fit[i]; if (f >= 0.05) mark(g, s.x(x[i]), s.y(y[i]), r + 2.6 * f, c.model, c.paper); } }
		else { g.fillStyle = alpha(c.model, 0.62); for (let i = 0; i < N; i++) if (phase || !shot.hit[i]) { g.beginPath(); g.arc(s.x(x[i]), s.y(y[i]), r, 0, 7); g.fill(); } }
		walls(g, s, c.ink, phone ? 2 : 3);
		/* 몰래 옮긴 길 */
		const m = moves.at(-1);
		if (m && m.t > 0) { const from = steps[m.t - 1].robot; g.strokeStyle = c.hand; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(s.x(from.x), s.y(from.y)); g.lineTo(s.x(m.x), s.y(m.y)); g.stroke(); g.setLineDash([]); }
		/* 로봇이 잰 거리 */
		if (read) { g.strokeStyle = c.ink; g.lineWidth = phone ? 1.5 : 2; DIRS.forEach(([u, v], k) => { const a = robot[0] + u * z[k], b = robot[1] + v * z[k], X = s.x(a), Y = s.y(b), q = phone ? 3 : 5; g.setLineDash(z[k] === REACH ? [4, 4] : []); g.beginPath(); g.moveTo(s.x(robot[0]), s.y(robot[1])); g.lineTo(X, Y); g.stroke(); g.setLineDash([]); if (z[k] < REACH) { g.beginPath(); g.moveTo(X - v * q, Y - u * q); g.lineTo(X + v * q, Y + u * q); g.stroke(); } }); }
	}
	function small(f: Film) {
		const { x, y } = seen(f), at = robot;
		return (g: CanvasRenderingContext2D, s: Scale) => { const c = s.c; block(g, s); g.fillStyle = alpha(c.model, 0.6); for (let i = 0; i < x.length; i++) g.fillRect(s.x(x[i]) - 0.75, s.y(y[i]) - 0.75, 1.5, 1.5); walls(g, s, c.ink3, 1); g.strokeStyle = c.good; g.lineWidth = 2; g.beginPath(); g.arc(s.x(at[0]), s.y(at[1]), 5.5, 0, 7); g.stroke(); };
	}

	/* 방 이름을 적는 자리 */
	const NAMES: [number, number, number][] = [[0, 8, 1], [5, 8, 1], [10, 8, 1], [10.6, 0, -1], [0, 3.6, 1]]; // 방의 구석과, 거기서 아래로 적는가(1) 위로 적는가(−1)
	const WAY = ['오른쪽', '위', '왼쪽', '아래'], SIGN = ['→', '↑', '←', '↓'];
	const far = (v: number) => v === REACH;
	const long = $derived(steps[t].z.map((v, k) => `${WAY[k]} ${far(v) ? `${REACH} 넘음` : fmt(v, 1)}`).join(' · '));
	const tiny = $derived(steps[t].z.map((v, k) => `${SIGN[k]}${far(v) ? `${REACH}+` : fmt(v, 1)}`).join(' '));

	const kept = $derived(close[pick]);
	const heap = $derived(crowd(cloud));
	const off = $derived(Math.hypot(heap.x - robot[0], heap.y - robot[1]));
	const place = $derived(ROOMS[roomOf(heap.x, heap.y)]?.name ?? '복도');
	const twin = $derived(plain && t < TURN ? near(cloud, robot[0] - 5, robot[1]) : 0);
	const fit = $derived(shot.fit.reduce((a, v) => a + (v >= 0.05 ? 1 : 0), 0));
	const blocked = $derived(shot.hit.reduce((a, v) => a + v, 0));
	/* 이때부터 지금까지 줄곧 점 열에 아홉이 로봇 둘레에 있었다 */
	const from = $derived.by(() => { let k = t; while (k > since && near(film.at(k - 1).next, steps[k - 1].robot.x, steps[k - 1].robot.y) > 0.9) k--; return k; });
	const wins = $derived(close.filter((v) => v > 0.5).length);
	const top = $derived(share.indexOf(Math.max(...share)));

	const curve = (a: number[]) => a.map((v, i) => [i, v] as const);
</script>

<Sim
	legend={[
		{ tone: 'model', text: '짐작 하나 (여기일지도 모른다)' }, { tone: 'hand', text: '로봇의 진짜 자리 (끌어서 옮기기)', mark: 'ring' },
		{ tone: 'ink', text: '로봇이 잰 거리', mark: 'line' }, { tone: 'model', text: '그 거리와 맞는 자리', mark: 'area' }, { tone: 'good', text: '걸어온 길', mark: 'line' }
	]}
	predict={{
		ask: '점 400개로 스무 번 해 보면 열아홉 번은 로봇을 찾습니다. 점을 50개로 줄이면 어떻게 될까요?',
		options: ['걸음이 더 걸릴 뿐 결국 찾는다', '로봇 둘레에 모이지만 더 넓게 퍼진다', '절반쯤은 엉뚱한 곳에 모인다'],
		answer: 2,
		because: '처음 뿌린 50개 가운데 로봇 곁에 떨어지는 점은 대개 한둘이고, 네 번에 한 번은 하나도 없습니다. 그 점마저 사라지면 진짜 자리에는 새 점이 생기지 않고, 점은 모두 비슷하게 생긴 다른 곳으로 모입니다.',
		check: '끝까지 걸은 뒤에 점의 수를 50개로 낮추고, 작은 지도 여덟 장을 견주어 보세요.'
	}}
	change={{ from: 'kalman', text: '짐작을 동그라미 하나로 적지 않고 점 수백 개로 적습니다. 그래서 ‘이 방 아니면 저 방’처럼 둘로 나뉜 짐작도 담깁니다.' }}
	tries={[
		{ title: '똑같이 생긴 두 방 가려내기', look: '1호실과 2호실은 크기도 문의 자리도 같아서 점이 두 무리로 나뉜 채 함께 걸어 나옵니다. 로봇이 모퉁이를 지나 아래쪽 벽이 멀어지는 순간, 벽이 계속 이어지는 쪽의 무리가 사라집니다.', run: () => { set({}); jump(12); run.play(); } },
		{ title: '점을 50개로 줄이기', look: '점은 1호실에서 나온 줄로 알고 복도에 모였습니다. 진짜 로봇은 휴게실에 있습니다. 작은 지도 여덟 장 가운데 네 번은 찾고 네 번은 놓칩니다.', run: () => { set({ notch: 1 }); jump(LEG); } },
		{ title: '다 찾은 뒤에 로봇을 몰래 옮기기', look: '로봇을 1호실로 옮겼는데 그 방에는 점이 하나도 없습니다. 로봇이 서른 걸음을 더 걷는 동안 점은 옮겨진 줄 모르고 엉뚱한 방을 헤맵니다. 점을 800개로 늘려도 마찬가지입니다.', run: () => { set({}); sneak(3.7, 5.2); run.play(); } },
		{ title: '조금씩 새로 뿌리면서 몰래 옮기기', look: '점의 5%를 걸음마다 아무 데나 새로 뿌립니다. 그 가운데 하나가 맞는 자리에 떨어지면 점들이 그 둘레로 모여듭니다. 언제 떨어질지는 운입니다. 큰 지도에서는 옮긴 지 세 걸음 만에, 가장 늦은 작은 지도에서는 열여덟 걸음 만에 로봇을 다시 찾습니다.', run: () => { set({ fresh: true }); sneak(3.7, 5.2); run.play(); } }
	]}
	pre="식 옆의 그래프(점의 수마다 2천 번씩 해 본 비율)"
>
	{#snippet intro()}
		<p>로봇에게 건물 지도를 주고 아무 데나 내려놓았습니다. 로봇이 아는 것은 나침반이 가리키는 방향과 자기가 걸은 만큼, 그리고 네 방향 벽까지의 거리뿐입니다. 똑같이 생긴 방이 둘이나 있습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div bind:clientWidth={width}>
			<Plot {...FLOOR} maxHeight={tall} {draw} label="건물 평면도. 로봇의 진짜 자리와, 로봇이 있을 만한 자리를 짐작한 점들">
				{#snippet children(s)}
					{#each ROOMS as r, i (r.name)}<text class="room" x={s.x(NAMES[i][0]) + (phone ? 6 : 10)} y={s.y(NAMES[i][1]) + (NAMES[i][2] > 0 ? (phone ? 15 : 22) : phone ? -7 : -11)}>{r.name} <tspan class="share">{pct(share[i])}</tspan></text>{/each}
					<text class="cap" x={s.x(6.6)} y={s.y(1.8) + (s.y(0) - s.y(1.8)) * 0.4} text-anchor="middle">로봇이 잰 거리 (m)</text>
					<text class="read" x={s.x(6.6)} y={s.y(1.8) + (s.y(0) - s.y(1.8)) * 0.76} text-anchor="middle">{read || (fooled && phase === 2) ? (phone ? tiny : long) : '아직 재지 않음'}</text>
					<text class="bot" x={s.x(robot[0]) + 13} y={s.y(robot[1]) + 22}>로봇</text>
					<Handle {s} x={robot[0]} y={robot[1]} r={phone ? 5 : 7} tone="good" label="로봇" onmove={hold} onend={release} />
				{/snippet}
			</Plot>
			<p class="line">점만 새로 뿌려 여덟 번 되풀이한 모습입니다. 초록 동그라미가 로봇, 숫자는 그 둘레 1 m 안에 든 점의 비율입니다. 누르면 크게 봅니다.</p>
			<div class="eight">
				{#each films as f, i (i)}
					<button type="button" class={{ on: pick === i }} aria-pressed={pick === i} aria-label="{i + 1}째 {pct(close[i])}" onclick={() => (pick = i)}>
						<Plot {...FLOOR} maxHeight={low} draw={small(f)} label="{i + 1}째로 뿌린 점들" />
						<span class="num">{pct(close[i])}</span>
					</button>
				{/each}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="걷기" step={phase === 0 ? '거리 재기' : phase === 1 ? '골라 뿌리기' : '한 걸음'} />
		<Slider label="점의 수" bind:value={notch} min={0} max={COUNTS.length - 1} f={(v) => `${COUNTS[v]}개`} ends={['25개', '800개']} />
		<Toggle label="5%는 아무 데나 새로 뿌리기" bind:checked={fresh} />
	{/snippet}

	{#snippet now()}
		{#if fooled}
			<p>로봇을 몰래 옮겼습니다. 로봇은 걸은 적이 없으니 점들도 옛 자리에 그대로 있습니다. 다시 걸으면 새 자리에서 거리를 잽니다.</p>
		{:else if phase === 0 && t === 0}
			<p>지도 위 아무 데나 점 <b class="num">{n}</b>개를 고르게 뿌렸습니다. 로봇이 어디 있는지 아직 아무것도 모른다는 뜻입니다.</p>
			<p>다음은 벽까지의 거리를 잴 차례입니다.</p>
		{:else if phase === 0}
			<p>로봇이 제 걸음을 <b class="num">{fmt(Math.hypot(...steps[t].odo), 1)} m</b>로 어림했습니다. 점도 모두 그만큼 옮겼습니다.{blocked ? ` 벽에 막힌 점 ${blocked}개는 버립니다.` : ''}</p>
		{:else if phase === 1}
			{#if plain && t === TURN && twin === 0}<p>아래쪽 벽까지의 거리가 {fmt(steps[t - 1].z[3], 1)} m에서 <b class="num">{fmt(steps[t].z[3], 1)} m</b>로 늘었습니다. 다른 무리가 있는 자리에서는 벽이 아직 가까우니 이 거리와 맞지 않습니다.</p>
			{:else}<p>네 방향의 거리를 쟀습니다. 지도에서 파랗게 칠한 곳이 이 네 거리와 맞는 자리입니다. 점 {n}개 가운데 <b class="num">{fit}</b>개가 그런 자리에 있습니다.</p>{/if}
		{:else if t === 0 || (t === 1 && !run.playing)}
			<p>잘 맞은 점은 여러 번, 안 맞은 점은 한 번도 뽑지 않고 그 둘레에 다시 {n}개를 뿌렸습니다. 앞의 점 가운데 <b class="num">{shot.kin}</b>개만 뽑혔습니다.</p>
			<p>지금은 점의 {pct(share[top])}가 {ROOMS[top].name}에 있습니다.</p>
		{:else if run.done}
			{#if kept > 0.9}
				<p>{since ? `옮긴 지 ${from - since + 1}걸음` : `${from}걸음`}째부터 점의 <b class="num">{pct(kept)}</b>가 로봇 둘레 1 m 안에 모여 있습니다. 로봇이 제자리를 알아냈습니다.{plain && !fresh ? ' 이제 로봇을 끌어 다른 방에 몰래 옮겨 보세요.' : ''}</p>
			{:else if heap.share > 0.6}
				<p>점은 로봇에서 <b class="num">{fmt(off, 1)} m</b> 떨어진 {place}에 모여 있고, 로봇 둘레 1 m 안에는 {kept ? `${pct(kept)}뿐입니다` : '하나도 없습니다'}. {fresh ? '새로 뿌린 점이 아직 로봇 곁의 맞는 자리에 떨어지지 않았습니다.' : '점이 없는 자리에서는 새 점이 나올 수 없으니, 로봇이 우연히 점들과 겹치기 전에는 다시 찾지 못합니다.'}</p>
			{:else}<p>점이 여러 곳에 흩어져 있습니다. 로봇 둘레 1 m 안에 든 점은 <b class="num">{pct(kept)}</b>입니다.</p>{/if}
			<p>점 {n}개로 똑같이 여덟 번 하면 <b class="num">{wins}</b>번 찾습니다.</p>
		{:else}
			<p>{since ? `옮긴 지 ${t - since + 1}걸음` : `${t}걸음`}째입니다. 로봇 둘레 1 m 안에 점의 <b class="num">{pct(kept)}</b>가 있습니다.</p>
			{#if twin > 0.05 && kept > 0.05}<p>다른 {pct(twin)}는 옆방의 똑같은 자리에서 출발한 무리입니다. 네 거리만으로는 둘을 가를 수 없습니다.</p>
			{:else if kept < 0.05 && heap.share > 0.6}<p>점은 로봇에서 {fmt(off, 1)} m 떨어진 {place}에 모여 있습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>처음에는 지도 위 아무 데나 점을 고르게 뿌립니다. 그 뒤로는 걸음마다 세 가지를 되풀이합니다. 로봇이 걸었다고 어림한 만큼 점도 모두 <b>옮기고</b>, 점이 있는 자리에서 벽까지의 거리를 지도로 계산해 로봇이 <b>잰 거리와 견주고</b>, 잘 맞은 점일수록 여러 번 <b>골라 그 둘레에 다시 뿌립니다</b>. 안 맞은 점은 한 번도 뽑히지 않아 사라집니다.</p>
		<p>점은 로봇이 아니라 짐작입니다. 점의 수는 늘 같으므로, 어느 방에 있는 점의 비율이 곧 로봇이 그 방에 있을 확률의 어림값입니다. 반대로 점이 하나도 없는 자리는 아무리 잘 맞아도 뽑을 수가 없습니다. 파티클은 알갱이라는 뜻으로, 이 점 하나하나를 부르는 말입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`w=\exp\Bigl(-\frac{1}{2}\sum_{k=1}^{4}\frac{(z_k-\model{d_k})^2}{0.4^2}\Bigr)`} say="맞는 정도 w는, 네 방향마다 잰 거리와 계산한 거리의 차이를 0.4로 나누어 제곱하고, 모두 더해 절반으로 줄인 값에 음의 부호를 붙인 지수">
			z는 로봇이 잰 네 거리, <span class="k-model">d</span>는 점이 있는 자리에서 지도로 계산한 네 거리입니다. 넷이 모두 같으면 맞는 정도 w는 1입니다. 잰 거리도 조금씩 틀리니 0.4 m쯤은 봐줍니다. 한 방향이 0.4 m 어긋나면 0.61, 0.8 m면 0.14, 1.2 m면 0.01로 뚝 떨어집니다. w가 두 배인 점은 두 배 자주 뽑힙니다.
		</Formula>
		<Formula html={tex`P(\text{방})\approx\frac{\text{그 방에 있는 점}}{\text{모든 점}}=\frac{\model{\live{k}{000}}}{\live{n}{000}}=\model{\live{p}{0.00}}`} live={{ k: String(Math.round(share[top] * n)), n: String(n), p: fmt(share[top]) }} say="로봇이 어느 방에 있을 확률은 그 방에 있는 점의 수를 모든 점의 수로 나눈 것과 비슷하다">
			다시 뿌린 뒤에 점을 세면 확률이 됩니다. 지금 점이 가장 많은 {ROOMS[top].name}의 숫자입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="점의 수에 따라 24걸음 뒤에 로봇을 찾은 비율" height={250} x={[0, COUNTS.length - 1]} y={[0, 1.15]} fx={(v) => (Number.isInteger(v) ? `${COUNTS[v]}개` : '')} fy={(v) => pct(v)} xlabel="점의 수" ylabel="24걸음 뒤에 로봇을 찾은 비율" vline={{ at: notch, text: '지금' }}
			series={[{ name: '고른 점만', data: curve(RATE.plain), tone: 'c1' }, { name: '5%는 새로 뿌리기', data: curve(RATE.fresh), tone: 'c2', dash: true }]} />
		<p class="line">로봇 둘레 1 m 안에 점이 절반 넘게 모이면 찾은 것으로 셌습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>지도를 미리 알아야 합니다. 지도에 없는 상자가 놓이거나 문이 닫히면 잰 거리가 어긋나 속을 수 있습니다.</p>
		<p>알아낼 숫자가 늘어나면 필요한 점의 수가 가파르게 늘어납니다. 여기서는 나침반이 있다고 보고 가로와 세로 두 숫자만 찾았습니다. 실제 로봇은 방향도 함께 찾아야 하고, 거리는 흔히 레이저로 수백 방향을 잽니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1993년 고든, 샐먼드, 스미스가 움직임이 직선 식을 따르지 않거나 잡음이 정규분포가 아닐 때에도 상태를 추정하려고 이 방법을 냈습니다. 처음 이름은 부트스트랩 필터였습니다. 방향만 재어 물체를 쫓는 실험에서 칼만 필터를 넓힌 방법보다 훨씬 나은 결과를 얻었습니다. 1999년에는 건물 안의 로봇이 제자리를 찾는 데에도 쓰였습니다.</p>
	{/snippet}
</Sim>

<style>
	text { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.room { font-size: 14px; fill: var(--ink2); }
	.share { font-weight: 700; fill: var(--ink); font-variant-numeric: tabular-nums; }
	.bot { font-size: 14px; font-weight: 650; fill: var(--hand-ink); }
	.cap, .read { stroke: none; }
	.cap { font-size: 13px; fill: var(--ink2); }
	.read { font-size: 15px; font-weight: 600; fill: var(--ink); font-variant-numeric: tabular-nums; }
	.line { margin: 10px 0 6px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.eight { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px 10px; }
	button { display: block; padding: 3px 3px 1px; border: 0; background: none; color: var(--ink); font: inherit; font-size: 14px; line-height: 1.5; text-align: center; cursor: pointer; border-radius: 3px; }
	button:hover { background: var(--paper2); }
	.on { box-shadow: 0 0 0 2px var(--hand); }
	@media (max-width: 699px) {
		.eight { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
		.room { font-size: 12px; }
		.cap { font-size: 11px; }
		.read { font-size: 12px; }
	}
</style>
