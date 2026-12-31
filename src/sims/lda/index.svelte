<script lang="ts">
	import { Sim, Player, Slider, Chart, Formula, Handle, Plot, Runner, tex, fmt, alpha, arrow, text, type Scale } from '#kit';
	import Scatter from '../../worlds/penguins/Scatter.svelte';
	import { BILL, DEPTH, only, PENGUINS, PENGUIN_SOURCE, SP_TONE, speciesLegend, type PenguinRow, type Species } from '../../worlds/penguins/penguins.ts';
	import { across, aim, along, hump, misses, pair, rounded, shadow, widest } from './algo.ts';

	/* 자료 세 벌. 0번 무리와 1번(턱끈) 무리를 가른다 */
	const cloud = (rows: readonly PenguinRow[]) => pair(rows.map((b) => [b[1], b[2], b[0] === 1 ? 1 : 0] as const));
	const two = only(1, 2), ball: PenguinRow[] = rounded(cloud(two), 1.25, 3).map(([x, y, k]) => [k ? 1 : 2, x, y, 0, 0, -1, 0]);
	/* room 은 벽과 그림자와 빛이 한 바퀴를 돌아도 잘리지 않는 범위(가운데에서 왼쪽, 오른쪽, 아래, 위로 몇 mm) */
	const setup = (rows: readonly PenguinRow[], kinds: Species[], r: number, room: readonly [number, number, number, number]) => {
		const p = cloud(rows), xs = rows.map((b) => b[1]), ys = rows.map((b) => b[2]), mid: [number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
		const best = aim(p), hill = Array.from({ length: 181 }, (_, d) => shadow(p, d)), thin = hill.reduce((a, h, d) => (h.wide < hill[a].wide ? d : a), 0);
		return { rows, kinds, r, p, mid, best, hill, thin, joined: across(p), spread: widest(p), xr: [mid[0] - room[0], mid[0] + room[1]] as [number, number], yr: [mid[1] - room[2], mid[1] + room[3]] as [number, number] };
	};
	const JOBS = { two: setup(two, [1, 2], 4, [13.4, 13.4, 12.4, 10.5]), round: setup(ball, [1, 2], 4.5, [7.7, 7, 7.9, 7.4]), rest: setup(PENGUINS, [0, 1, 2], 3.4, [18.5, 18.4, 16.3, 15.9]) };
	type Job = keyof typeof JOBS;
	const START = 50;

	let job = $state<Job>('two');
	let room = $state(0); // 그림 칸의 너비. 좁은 화면에서는 그래프를 낮게 그린다
	let deg = $state(START); // 벽이 도는 각도. 0–360 이면 벽이 점들 둘레를 한 바퀴 돈다
	const J = $derived(JOBS[job]);
	const half = $derived(deg % 180);
	const cast = $derived(shadow(J.p, deg));
	const wrong = $derived(misses(J.p, deg));
	const miss = $derived(wrong.filter(Boolean).length);

	/* 그래프에는 벽이 지나간 각도만 그린다. 처음부터 다 그려 두면 ‘먼저 예상하기’의 답이 보인다 */
	const EVERY = new Set(Array.from({ length: 180 }, (_, d) => d));
	let seen = $state.raw<ReadonlySet<number>>(new Set([START]));
	const been = (d: number) => seen.has(Math.round(d) % 180);
	/** 벽을 by 도만큼 돌린다 */
	function turn(by: number) {
		const s = new Set(seen), n = Math.ceil(Math.abs(by));
		for (let k = 1; k <= n; k++) s.add(((Math.round(deg + (by * k) / n) % 180) + 180) % 180);
		seen = s; deg = (((deg + by) % 360) + 360) % 360;
	}

	let left = 0; // 재생이 끝날 때까지 더 돌 각도
	const run = new Runner({
		rate: 40,
		step() {
			if (!run.playing) { turn(5); left = 0; return; }
			/* 적어도 반 바퀴를 돌아 모든 방향을 본 다음, 식이 고른 방향에서 멈춘다 */
			if (!left) left = 180 + ((((J.best.deg - deg) % 180) + 180) % 180);
			const d = Math.min(1.5, left);
			turn(d); left -= d;
			if (left < 1e-9) { left = 0; run.pause(); }
		},
		reset() { job = 'two'; deg = START; left = 0; seen = new Set([START]); }
	});
	function hold() { run.pause(); run.count = 0; run.done = false; left = 0; }
	function show(j: Job, d: number) { hold(); job = j; deg = d; seen = EVERY; }
	/* 막대와 그래프는 반 바퀴(0–180°)만 다룬다. 벽이 어느 쪽에 있든 그쪽을 지킨다 */
	const lean = (v: number) => { hold(); turn((deg >= 180 ? 180 : 0) + Math.min(179, Math.max(0, Math.round(v))) - deg); };
	const swing = (v: { x: number; y: number }) => { hold(); const to = Math.round((Math.atan2(v.y - J.mid[1], v.x - J.mid[0]) * 180) / Math.PI + 270) % 360; turn(((to - deg + 540) % 360) - 180); };

	/* 벽은 점들에 닿지 않을 만큼 떨어져 돈다. n 은 가운데에서 벽 쪽, u 는 벽을 따라가는 쪽 */
	const place = $derived.by(() => {
		const u = along(deg), n = [u[1], -u[0]];
		let far = 0, near = 0;
		for (const b of J.rows) { const t = (b[1] - J.mid[0]) * n[0] + (b[2] - J.mid[1]) * n[1]; far = Math.max(far, t); near = Math.min(near, t); }
		return { u, n, far, near };
	});
	/* 좁은 화면에서는 빛과 화살표를 점들에 더 붙여 ‘빛’이라는 글자까지 그림 안에 들어오게 한다 */
	const snug = (s: Scale) => (s.r - s.l < 420 ? 0.75 : 1);
	const lamp = (s: Scale) => { const t = place.near - (40 * snug(s)) / s.ux; return { x: J.mid[0] + place.n[0] * t, y: J.mid[1] + place.n[1] * t }; };

	function under(g: CanvasRenderingContext2D, s: Scale) {
		const { u, n, far, near } = place, [cx, cy] = J.mid, D = far + 11 / s.ux;
		const X = (t: number, d: number) => s.x(cx + u[0] * t + n[0] * d), Y = (t: number, d: number) => s.y(cy + u[1] * t + n[1] * d);
		const z = J.rows.map((b) => (b[1] - cx) * u[0] + (b[2] - cy) * u[1]), tall = 92 / s.ux;
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		/* 점마다 벽으로 떨어지는 빛 */
		g.lineWidth = 1;
		J.rows.forEach((b, i) => { g.strokeStyle = alpha(s.c[SP_TONE[b[0]]], 0.2); g.beginPath(); g.moveTo(s.x(b[1]), s.y(b[2])); g.lineTo(X(z[i], D), Y(z[i], D)); g.stroke(); });
		/* 벽 위의 그림자. 점이 많이 떨어진 자리일수록 높다 */
		for (const k of J.kinds) {
			const own = z.filter((_, i) => J.rows[i][0] === k), side = k === 1 ? 1 : 0, all = J.rows.filter((b) => (b[0] === 1 ? 1 : 0) === side).length;
			const a = Math.min(...own) - 0.9, b = Math.max(...own) + 0.9, at = Array.from({ length: 90 }, (_, i) => a + ((b - a) * i) / 89), h = hump(own, at), q = own.length / all;
			g.beginPath(); g.moveTo(X(a, D), Y(a, D));
			at.forEach((t, i) => g.lineTo(X(t, D + h[i] * q * tall), Y(t, D + h[i] * q * tall)));
			g.lineTo(X(b, D), Y(b, D)); g.closePath();
			g.fillStyle = alpha(s.c[SP_TONE[k]], 0.42); g.fill();
			g.strokeStyle = s.c[SP_TONE[k]]; g.lineWidth = 1.5; g.stroke();
		}
		g.strokeStyle = s.c.ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(-60, D), Y(-60, D)); g.lineTo(X(60, D), Y(60, D)); g.stroke();
		/* 두 그림자의 한가운데. 빛을 거슬러 올라가면 그대로 두 종의 경계가 된다 */
		const t = cast.cut - (cx * u[0] + cy * u[1]), end = D + 60 / s.ux;
		g.strokeStyle = s.c.model; g.lineWidth = 2; g.beginPath(); g.moveTo(X(t, near - 5 / s.ux), Y(t, near - 5 / s.ux)); g.lineTo(X(t, end), Y(t, end)); g.stroke();
		g.restore();
		/* 나란히 나아가는 빛 */
		const o = lamp(s), px = (t: number, d: number) => [s.x(o.x + (u[0] * t + n[0] * d) / s.ux), s.y(o.y + (u[1] * t + n[1] * d) / s.ux)] as const;
		const q = snug(s);
		for (const t of [-22, 0, 22]) { const [a, b] = px(t * q, t ? 2 : 13), [c, d] = px(t * q, 33 * q); arrow(g, a, b, c, d, s.c.hand, 2); }
	}

	/* 한가운데를 경계로 삼았을 때 틀린 펭귄 */
	function over(g: CanvasRenderingContext2D, s: Scale) {
		g.strokeStyle = s.c.err; g.lineWidth = 1.6;
		J.rows.forEach((b, i) => { if (wrong[i]) { g.beginPath(); g.arc(s.x(b[1]), s.y(b[2]), J.r + 3, 0, 7); g.stroke(); } });
	}

	const TOP = 5;
	const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 180 - Math.abs(a - b));
	const signs = $derived(job === 'round' ? [] : [{ d: J.joined, lines: ['두 중심을', '잇는 방향'] }, { d: J.spread, lines: ['가장 넓게', '퍼진 방향'] }]);
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		const b = J.best.deg, top = shadow(J.p, b).score;
		if (been(b)) { g.strokeStyle = s.c.model; g.lineWidth = 2; g.beginPath(); g.moveTo(s.x(b), s.b); g.lineTo(s.x(b), s.y(top)); g.stroke(); }
		g.strokeStyle = s.c.ink; g.lineWidth = 2; g.beginPath(); J.hill.forEach((h, d) => (d && been(d) && been(d - 1) ? g.lineTo(s.x(d), s.y(h.score)) : g.moveTo(s.x(d), s.y(h.score)))); g.stroke();
		const dot = (d: number, c: string, r: number) => { g.beginPath(); g.arc(s.x(d), s.y(shadow(J.p, d).score), r, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = s.c.paper; g.lineWidth = 1.5; g.stroke(); };
		if (been(b)) dot(b, s.c.model, 5.5);
		const head = [`LDA가 고른 방향 ${fmt(b, 0)}°`, ...(job === 'round' ? ['두 중심을 잇는 방향과 같다'] : [])];
		if (been(b)) head.forEach((t, i) => text(g, t, Math.min(s.r - 74, Math.max(s.l + 74, s.x(b))), s.y(top) - 18 - (head.length - 1 - i) * 18, s.c.ink, { weight: 650, align: 'center', halo: s.c.paper }));
		for (const q of signs) {
			if (!been(q.d)) continue;
			dot(q.d, s.c.ink2, 4.5);
			/* 왼쪽 끝에서 곡선이 높으면 글자를 곡선 아래에 둔다 */
			const v = shadow(J.p, q.d).score, low = q.d < 45 && v > 1.2, x = q.d < 45 ? Math.max(s.l + 30, s.x(q.d)) : q.d > 135 ? s.r - 30 : s.x(q.d) - 40;
			q.lines.forEach((t, i) => text(g, t, x, s.y(v) + (low ? 20 : q.d < 45 ? -46 : -36) + i * 17, s.c.ink2, { align: 'center', halo: s.c.paper }));
		}
	}
	const same = (d: number) => apart(half, d) < 0.75;
	const gaps = $derived(J.hill.map((h, d) => [d, h.gap] as const));
	const wides = $derived(J.hill.map((h, d) => [d, h.wide] as const));
	const d2 = $derived([J.p.m[1][0] - J.p.m[0][0], J.p.m[1][1] - J.p.m[0][1]]);
</script>

<Sim
	legend={[...speciesLegend(...J.kinds), { tone: 'hand', text: '빛을 비추는 자리 (끌어서 돌리기)', mark: 'dot' }, { tone: 'ink', text: '벽', mark: 'line' }, { tone: 'model', text: '두 그림자의 한가운데', mark: 'line' }, { tone: 'err', text: '틀린 펭귄', mark: 'ring' }]}
	predict={{
		ask: '두 종의 그림자가 가장 잘 갈라지게 하려면 벽을 어느 방향으로 세워야 할까요?',
		options: ['두 무리의 중심을 잇는 방향', '점들이 가장 넓게 퍼진 방향', '둘 다 아니다'],
		answer: 2,
		because: '두 중심을 잇는 방향으로 벽을 세우면 중심끼리는 가장 멀어집니다. 하지만 무리가 비스듬히 길쭉해서 그림자도 길게 번져 서로 겹칩니다. 중심 사이의 거리와 번진 정도를 함께 따져야 합니다.',
		check: '‘돌려 보기’를 누르고 ‘갈라진 정도’ 그래프가 가장 높아지는 각도를 보세요. 나머지 두 방향도 벽이 지나가면 그래프에 이름이 나옵니다.'
	}}
	change={{ from: 'logistic', text: '틀린 만큼 조금씩 고쳐 가지 않고, 두 무리의 중심과 퍼진 모양을 재어 경계를 한 번에 계산합니다.' }}
	tries={[
		{ title: '두 중심을 잇는 방향으로 세우기', look: '중심 사이는 3.7mm로 가장 멉니다. 하지만 무리가 비스듬히 길쭉해서 그림자도 길게 번지고, 191마리 가운데 35마리가 잘못 나뉩니다.', run: () => show('two', JOBS.two.joined) },
		{ title: '가장 넓게 퍼진 방향으로 세우기', look: '점들이 가장 길게 늘어서지만 두 종의 그림자는 거의 겹칩니다. 71마리가 잘못 나뉩니다. 넓게 퍼진 방향이 종의 차이를 보여 주는 방향은 아니었습니다.', run: () => show('two', JOBS.two.spread) },
		{ title: '둥근 무리로 바꾸기', look: '중심은 그대로 두고 둥글게 퍼진 점을 지어냈습니다. 그림자의 폭이 어느 방향에서나 같으니 중심 사이가 가장 먼 방향이 그대로 답입니다.', run: () => show('round', JOBS.round.best.deg) },
		{ title: '턱끈과 나머지 두 종 가르기', look: '가장 잘 갈라지는 방향에서도 342마리 가운데 59마리가 잘못 나뉩니다. 턱끈의 왼쪽에는 아델리가, 아래에는 젠투가 있어서 곧은 선 하나로는 떼어 낼 수 없습니다.', run: () => show('rest', JOBS.rest.best.deg) }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>턱끈펭귄과 젠투펭귄의 부리를 잰 점들에 한쪽에서 빛을 비춥니다. 맞은편 벽에는 두 종의 그림자가 생깁니다. 비추는 방향에 따라 그림자는 겹치기도 하고 둘로 갈라지기도 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two" bind:clientWidth={room}>
			<Scatter x={BILL} y={DEPTH} rows={J.rows} r={J.r} xr={J.xr} yr={J.yr} square aspect={1.18} maxHeight={424} {under} {over} label="부리 길이와 두께를 찍은 점들에 빛을 비추어 벽에 생긴 두 종의 그림자">
				{#snippet children(s)}
					{const o = $derived(lamp(s))}
					<Handle {s} x={o.x} y={o.y} label="빛을 비추는 자리" onmove={swing} />
					{const away = $derived(snug(s) < 1 ? 20 : 24)}
					<text class="say" x={s.x(o.x) - place.n[0] * away} y={s.y(o.y) + place.n[1] * away + 5}>빛</text>
				{/snippet}
			</Scatter>
			<div>
				<h3>갈라진 정도 <b class="num">{fmt(cast.score)}</b></h3>
				<Plot x={[0, 180]} y={[0, TOP]} xticks={[0, 45, 90, 135, 180]} fx={(v) => v + '°'} xlabel="벽의 각도" aspect={0.85} maxHeight={room && room < 700 ? 250 : 390} label="벽의 각도에 따라 두 그림자가 갈라진 정도" draw={curve}>
					{#snippet children(s)}
						<line x1={s.x(half)} x2={s.x(half)} y1={s.b} y2={s.y(cast.score)} />
						{#if seen.size < 6}<text class="hint" x={s.x(90)} y={s.y(3.6)}><tspan x={s.x(90)}>벽을 돌리면 지나간 각도만큼</tspan><tspan x={s.x(90)} dy="1.5em">곡선이 그려집니다</tspan></text>{/if}
						<Handle {s} x={half} y={cast.score} axis="x" label="벽의 각도" onmove={(v) => lean(v.x)} />
					{/snippet}
				</Plot>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="벽의 각도" bind:value={() => Math.round(half) % 180, lean} min={0} max={179} f={(v) => v + '°'} />
		<Player {run} play="돌려 보기" step="5° 더" always />
	{/snippet}

	{#snippet now()}
		{#if job === 'round'}<p>중심은 그대로 두고 둥글게 지어낸 점들입니다.</p>{/if}
		<p>벽의 각도는 <b class="num">{fmt(half, 0)}°</b>입니다. 두 그림자의 중심은 <b class="num">{fmt(cast.gap)}mm</b> 떨어졌고, 무리 안에서는 {fmt(cast.wide)}mm쯤 퍼졌습니다. 나누면 <b class="num">{fmt(cast.score)}</b>입니다.</p>
		<p>한가운데를 경계로 삼으면 {J.p.n}마리 가운데 <b class="num">{miss}</b>마리가 잘못 나뉩니다.
			{#if same(J.best.deg)}어느 쪽으로 돌려도 갈라진 정도는 이보다 커지지 않습니다.{:else if same(J.joined)}두 중심 사이가 가장 먼 방향인데도 그림자가 겹칩니다.{:else if same(J.spread)}점들이 가장 넓게 퍼진 방향입니다.{/if}</p>
	{/snippet}

	{#snippet how()}
		<p>점마다 벽으로 곧게 떨어뜨리면 부리 길이와 두께, 두 숫자가 벽 위의 자리 하나로 줄어듭니다. 벽이 0°로 누우면 길이만 남고, 90°로 서면 두께만 남습니다. 그 사이에서는 둘이 섞입니다. 벽 위의 봉우리는 점이 많이 떨어진 자리일수록 높습니다.</p>
		<p>그림자가 잘 갈라지려면 두 중심이 멀고, 저마다의 그림자는 좁아야 합니다. <b>선형판별분석(LDA)</b>은 중심 사이의 거리를 퍼진 정도로 나눈 값이 가장 큰 방향을 고릅니다. 판별은 어느 무리에 드는지 가려낸다는 뜻입니다. 고른 벽에서 두 중심의 한가운데가 경계가 되고, 빛을 거슬러 올라가면 두 종을 가르는 직선이 됩니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`J=\frac{|m_1-m_2|}{s}=\frac{\live{g}{0}}{\live{s}{0}}=\live{j}{0}`} live={{ g: fmt(cast.gap, 3), s: fmt(cast.wide, 3), j: fmt(cast.score) }} say="갈라진 정도는 두 그림자 중심 사이의 거리를 퍼진 정도로 나눈 값">
			갈라진 정도입니다. 위는 두 그림자 중심 사이의 거리, 아래는 무리 안에서 퍼진 정도(표준편차)입니다.
			{#if job === 'round'}둥근 무리는 퍼진 정도가 어느 벽에서나 같습니다. 그래서 거리가 가장 먼 {fmt(J.joined, 0)}°에서 나눈 값도 가장 큽니다.{:else}거리는 {fmt(J.joined, 0)}°에서 가장 멀고 퍼진 정도는 {J.thin}°에서 가장 작습니다. 나눈 값은 {fmt(J.best.deg, 0)}°에서 가장 큽니다.{/if}
		</Formula>
		<Formula html={tex`\model{w}=\begin{pmatrix}\live{a}{0}&\live{b}{0}\\\live{c}{0}&\live{d}{0}\end{pmatrix}^{-1}\begin{pmatrix}\live{x}{0}\\\live{y}{0}\end{pmatrix}=\begin{pmatrix}\model{\live{u}{0}}\\\model{\live{v}{0}}\end{pmatrix}`} live={{ a: fmt(J.p.s[0]), b: fmt(J.p.s[1]), c: fmt(J.p.s[1]), d: fmt(J.p.s[2]), x: fmt(d2[0]), y: fmt(d2[1]), u: fmt(J.best.w[0]), v: fmt(J.best.w[1]) }} say="벽의 방향은 퍼진 모양을 적은 표의 역행렬에 두 중심의 차이를 곱한 것">
			돌려 보지 않고 가장 좋은 벽을 한 번에 계산하는 식입니다. 네모 표는 무리가 길이와 두께 쪽으로 퍼진 모양, 그 옆은 두 중심의 차이입니다. 표 위의 −1은 나눗셈에 해당하는 계산(역행렬)을 하라는 표시라서, 길게 퍼진 쪽의 차이는 작게 쳐 줍니다. 나온 두 수가 벽의 방향이라 각도로 바꾸면 {fmt(J.best.deg, 0)}°{'\u2060'}입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="벽의 각도에 따른 중심 사이의 거리와 퍼진 정도" height={270} x={[0, 180]} y={[0, job === 'rest' ? 7 : 4]} xlabel="벽의 각도" ylabel="mm" fx={(v) => fmt(v, 0) + '°'} vline={{ at: half, text: `${fmt(half, 0)}°` }} series={[{ name: '중심 사이의 거리', data: gaps, tone: 'ink' }, { name: '퍼진 정도', data: wides, tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>두 무리가 비슷한 모양으로 퍼져 있다고 보고 하나의 모양으로 계산합니다. 무리마다 모양이 많이 다르거나 한 무리가 다른 무리를 둘러싸면 좋은 벽을 찾지 못합니다. 경계도 언제나 곧은 선입니다.</p>
		<p>이 그림은 잰 값이 둘뿐이라 눈으로 돌려 볼 수 있습니다. 잰 값이 수십 가지이면 돌려 볼 수 없으니 식으로만 계산합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1936년 영국의 통계학자 로널드 피셔가 발표했습니다. 꽃받침과 꽃잎의 길이와 너비, 네 숫자를 어떻게 섞어야 붓꽃의 종이 가장 잘 갈라지는지 계산하는 방법이었습니다. 에드거 앤더슨이 잰 세 종 50포기씩의 자료를 썼고, 이 자료는 지금도 널리 쓰입니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; gap: 14px 26px; }
	@media (min-width: 720px) { .two { grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr); align-items: start; } }
	h3 { font-family: inherit; font-size: 15px; font-weight: 600; line-height: 1.4; margin: 0; }
	h3 b { font-size: 20px; margin-left: 6px; }
	.say { font-size: 14px; font-weight: 600; text-anchor: middle; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.hint { font-size: 14px; text-anchor: middle; fill: var(--ink3); pointer-events: none; }
	line { stroke: var(--hand); stroke-width: 1.5; stroke-dasharray: 4 4; }
</style>
