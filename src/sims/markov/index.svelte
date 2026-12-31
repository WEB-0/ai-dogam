<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Btn, Formula, M, Runner, tex, itex, rng, fmt, pct, clamp, alpha, mark, type Scale } from '#kit';
	import Chain from '../../worlds/weather/Chain.svelte';
	import { RAIN, SKY, SUN } from '../../worlds/weather/weather';
	import { HOME, meet, pass, put, settle, share, TRAP, type Table } from './algo';

	const N = 100, YEAR = 365;
	const all = (k: number) => new Uint8Array(N).fill(k);

	/* 넘어갈 확률. base 는 화살표를 고른 때의 표이고, 슬라이더는 거기서 한 칸만 바꾼다 */
	let base = $state.raw<Table>(HOME);
	let pick = $state.raw<readonly [number, number]>([SUN, RAIN]);
	let p = $state(0.1);
	const P = $derived(put(base, pick[0], pick[1], p));
	/* 고르지 않은 남은 한 칸은 그대로 두므로, 그만큼을 뺀 데까지만 올릴 수 있다 */
	const most = $derived(pick[0] === pick[1] ? 1 : Math.floor((1 - base[pick[0]][3 - pick[0] - pick[1]]) * 20 + 1e-6) / 20);

	/* 날마다의 날씨. A 는 모두 맑은 날에서, B 는 모두 비 오는 날에서 시작한 마을 백 곳 */
	let A = $state.raw<Uint8Array[]>([all(SUN)]);
	let B = $state.raw<Uint8Array[]>([all(RAIN)]);
	let since = $state(0); // 확률을 마지막으로 바꾼 날
	let follow = $state.raw<{ g: 0 | 1; i: number }>({ g: 0, i: 44 });
	const day = $derived(A.length - 1);

	let r = rng(5);
	const run = new Runner({
		rate: 2, max: YEAR,
		step() { const a = pass(A[A.length - 1], P, r), b = pass(B[B.length - 1], P, r); A = [...A, a]; B = [...B, b]; },
		reset() { r = rng(5); A = [all(SUN)]; B = [all(RAIN)]; since = 0; run.rate = 2; }
	});
	function home() { base = HOME; pick = [SUN, RAIN]; p = HOME[SUN][RAIN]; since = day; }
	function choose(i: number, j: number) { base = P; pick = [i, j]; p = Math.round(P[i][j] * 100) / 100; }
	const nameOf = (i: number, j: number) => `${SKY[i].day} 다음 날${i === j ? ' 또' : ''} ${SKY[j].will} 확률`;

	const pi = $derived(settle(P));
	const day0 = $derived(meet(P, [1, 0, 0], [0, 0, 1]));
	const now3 = $derived([share(A[day]), share(B[day])]);
	const before = $derived(day ? share(A[day - 1]) : now3[0]);
	const moved = $derived(day ? A[day].filter((v, i) => v !== A[day - 1][i]).length : 0);
	const count = (v: number) => Math.round(v * N);
	const mine = $derived.by(() => { const h = follow.g ? B : A, c = [0, 0, 0]; for (let d = since; d <= day; d++) c[h[d][follow.i]]++; return { c, n: day - since + 1 }; });

	/* 그림의 짜임. 가로 x, 세로 y 는 모두 화면의 px */
	let width = $state(0);
	const L = $derived.by(() => {
		const w = width || 540, phone = w < 460, G = phone ? 128 : 164, row = 26 + G + 14, left = G + (phone ? 14 : 24), right = w - (phone ? 54 : 58), span = phone ? 20 : 30;
		return { w, phone, G, row, left, right, span, u: (right - left) / span, low: 2 * row + 24, H: 2 * row + 24 + 52 + 22 };
	});
	const d0 = $derived(Math.max(0, day - L.span + 1));
	const top = (g: number) => g * L.row + 26;
	const spot = (i: number) => { const u = L.G / 10; return [((i % 10) + 0.5) * u, (Math.floor(i / 10) + 0.5) * u] as const; };
	const lane = (k: number) => L.low + 8 + k * 19;

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, tone = SKY.map((k) => c[k.tone]);
		for (const w of [0, 1] as const) {
			const h = w ? B : A, y0 = top(w), cur = h[day], old = h[day - 1];
			for (let i = 0; i < N; i++) {
				const [x, y] = spot(i), k = cur[i], rad = L.phone ? 4 : 5;
				mark(g, x, y0 + y, rad, tone[k], c.paper, SKY[k].mark);
				if (old && old[i] !== k) { g.strokeStyle = c.ink2; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y0 + y, rad + 2.4, 0, 7); g.stroke(); }
				if (follow.g === w && follow.i === i) { g.strokeStyle = c.hand; g.lineWidth = 3; g.strokeRect(x - rad - 4, y0 + y - rad - 4, 2 * rad + 8, 2 * rad + 8); }
			}
			g.fillStyle = c.paper2; g.fillRect(L.left, y0, L.right - L.left, L.G);
			for (let d = d0; d <= day; d++) {
				const q = share(h[d]), x = L.left + (d - d0) * L.u; let y = y0;
				q.forEach((v, k) => { g.fillStyle = tone[k]; g.fillRect(x + 0.5, y, L.u - 1, v * L.G); y += v * L.G; });
			}
			if (pi) {
				g.strokeStyle = c.paper; g.lineWidth = 4; g.setLineDash([]);
				for (const pass of [0, 1]) {
					if (pass) { g.strokeStyle = c.ink; g.lineWidth = 2; g.setLineDash([7, 4]); }
					for (const v of [pi[0], pi[0] + pi[1]]) { g.beginPath(); g.moveTo(L.left, y0 + v * L.G); g.lineTo(L.right, y0 + v * L.G); g.stroke(); }
				}
				g.setLineDash([]);
			}
		}
		const h = follow.g ? B : A;
		g.strokeStyle = c.rule; g.lineWidth = 1;
		for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(L.left, lane(k)); g.lineTo(L.right, lane(k)); g.stroke(); }
		const at = (d: number) => [L.left + (d - d0 + 0.5) * L.u, lane(h[d][follow.i])] as const;
		g.strokeStyle = alpha(c.ink3, 0.8); g.lineWidth = 1.5; g.beginPath();
		for (let d = d0; d <= day; d++) { const [x, y] = at(d); if (d > d0) g.lineTo(x, y); else g.moveTo(x, y); }
		g.stroke();
		for (let d = d0; d <= day; d++) { const [x, y] = at(d), k = h[d][follow.i]; mark(g, x, y, L.phone ? 3.5 : 4.5, tone[k], c.paper, SKY[k].mark); }
	}
	/* 오른쪽 이름표. 띠가 얇으면 서로 겹치지 않게 벌린다 */
	const tags = $derived.by(() => {
		if (!pi) return [];
		const y = [pi[0] / 2, pi[0] + pi[1] / 2, 1 - pi[2] / 2].map((v) => v * L.G);
		y[0] = clamp(y[0], 9, L.G - 47); y[1] = Math.max(y[1], y[0] + 19); y[2] = clamp(Math.max(y[2], y[1] + 19), 0, L.G - 8); y[1] = Math.min(y[1], y[2] - 19); y[0] = Math.min(y[0], y[1] - 19);
		return y.map((v, k) => ({ y: v, text: `${SKY[k].name} ${count(pi[k])}` }));
	});
	const days = $derived(Array.from({ length: L.span + 1 }, (_, k) => d0 + k).filter((d) => d % 5 === 0 && (d - d0 + 0.5) * L.u < L.right - L.left));

	function press(q: { x: number; y: number }) {
		for (const g of [0, 1] as const) {
			const y = q.y - top(g), u = L.G / 10, c = Math.floor(q.x / u), w = Math.floor(y / u);
			if (c >= 0 && c < 10 && w >= 0 && w < 10) follow = { g, i: w * 10 + c };
		}
	}
	/* 고른 화살표의 확률을 0에서 1까지 바꿀 때 모이는 비율 */
	const sweep = $derived(Array.from({ length: 41 }, (_, i) => { const v = (most * i) / 40, q = settle(put(base, pick[0], pick[1], v)); return { v, q }; }));
</script>

<Sim
	legend={[...SKY.map((k) => ({ tone: k.tone, text: k.name, mark: k.mark })), { tone: 'ink' as const, text: '오늘 날씨가 바뀐 마을', mark: 'ring' as const }, ...(pi ? [{ tone: 'ink' as const, text: '계산으로 미리 구한 비율', mark: 'dash' as const }] : []), { tone: 'hand' as const, text: '고른 화살표와 고른 마을 (눌러서 고름)', mark: 'line' as const }]}
	predict={{
		ask: '백 곳은 모두 맑은 날에서, 다른 백 곳은 모두 비 오는 날에서 시작합니다. 날씨가 바뀔 확률은 똑같습니다. 한 달 뒤 맑은 마을은 어느 쪽에 더 많을까요?',
		options: ['맑은 날에서 시작한 쪽에 훨씬 많다', '맑은 날에서 시작한 쪽에 조금 더 많다', '어느 쪽이 많다고 할 수 없이 비슷하다'],
		answer: 2,
		because: '계산해 보면 두 쪽의 차이는 하루가 지날 때마다 3분의 2쯤으로 줄어, 열하루째에는 백 곳 가운데 한 곳보다 작아집니다. 그 뒤의 비율은 넘어갈 확률이 정합니다.',
		check: '‘하루씩 보내기’를 누르고 위아래 두 그림에서 초록 띠의 두께를 견주어 보세요.'
	}}
	tries={[
		{ title: '맑은 다음 날 비 올 확률을 60%로', look: '보름 동안 모여 있던 띠가 며칠 만에 새 점선으로 옮겨 갑니다. 절반이던 맑은 마을이 다섯에 하나꼴로 줄고, 비 오는 마을이 절반이 됩니다. 위아래 두 그림은 이번에도 같은 높이에서 만납니다.', run: () => { home(); run.reset(); run.skip(15); p = 0.6; since = day; run.play(); } },
		{ title: '비율이 모인 뒤 온 마을에 비 내리기', look: '모든 마을이 한꺼번에 비로 바뀝니다. 그래도 일주일쯤이면 띠가 점선으로 돌아옵니다.', run: () => { home(); run.reset(); run.skip(14); A = [...A, all(RAIN)]; B = [...B, all(RAIN)]; since = day; run.play(); } },
		{ title: '마을 한 곳만 1년 동안 따라가기', look: '맨 아래 줄에서 고른 마을의 날씨는 끝까지 이리저리 뜁니다. 그런데 1년을 세어 보면 맑은 날의 비율이 백 곳에서 본 비율과 비슷합니다.', run: () => { home(); run.reset(); follow = { g: 0, i: 44 }; run.rate = 40; run.play(); } },
		{ title: '한번 들면 나올 수 없는 날씨 만들기', look: '맑음과 비에서 나가는 화살표를 지웠습니다. 위쪽은 언제까지나 맑고 아래쪽은 언제까지나 비가 옵니다. 이때는 시작이 끝까지 남습니다.', run: () => { base = TRAP; pick = [SUN, SUN]; p = 1; run.reset(); run.play(); } }
	]}
>
	{#snippet intro()}
		<p>내일 날씨는 오늘 날씨에 따라 정해진 확률로 바뀝니다. 어제가 어땠는지는 보지 않습니다. 마을 이백 곳이 날마다 이 규칙을 따른다면 한 달 뒤에는 어떻게 되어 있을까요?</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div class="arrows">
				<p class="cap">하루 만에 넘어갈 확률</p>
				<Chain {P} sky={SKY} at={[[0.29, L.phone ? 0.21 : 0.17], [0.745, 0.5], [0.29, L.phone ? 0.8 : 0.83]]} tag={[[0, 0.62, 0.5], [0.4, 0, 0.6], [0.5, 0.6, 0]]} loop={[-105, 58, 105]} side={L.phone ? ['left', 'right', 'left'] : ['right', 'right', 'right']} lift={[0, -8, 0]} label="맑음, 흐림, 비 사이를 넘어갈 확률을 굵기로 나타낸 화살표" height={L.phone ? 345 : 440} {pick} onpick={choose} />
			</div>
			<div class="towns" bind:clientWidth={width}>
				<Plot x={[0, L.w]} y={[L.H, 0]} axes={false} aspect={L.w / L.H} maxHeight={L.H} {draw} onpress={press} cursor="pointer" label="모두 맑은 날에서 시작한 마을 백 곳과 모두 비 오는 날에서 시작한 마을 백 곳의 오늘 날씨, 그리고 날마다의 비율">
					{#snippet children()}
						{#each ['모두 맑은 날에서 시작한 백 곳', '모두 비 오는 날에서 시작한 백 곳'] as title, g (g)}
							<text class="title" x="0" y={top(g) - 9}>{title}</text>
							{#each tags as t, k (k)}<text class="tag" x={L.right + 6} y={top(g) + t.y + 5}>{t.text}</text>{/each}
						{/each}
						<text class="title" x="0" y={lane(1) - 3}>고른 마을</text>
						<text class="small" x="0" y={lane(1) + 15}>{L.phone ? '눌러서 바꾸기' : '다른 마을을 눌러 바꾸기'}</text>
						{#each SKY as k, i (k.name)}<text class="tag" x={L.right + 6} y={lane(i) + 5}>{k.name}</text>{/each}
						{#each days as d (d)}<text class="small num" x={L.left + (d - d0 + 0.5) * L.u} y={L.H - 5} text-anchor="middle">{d}일</text>{/each}
					{/snippet}
				</Plot>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="하루씩 보내기" step="하루" />
		<Slider label={nameOf(pick[0], pick[1])} bind:value={p} min={0} max={most} step={0.05} f={(v) => pct(v)} onchange={() => (since = day)} />
		<Btn onclick={home} disabled={P.every((q, i) => q.every((v, j) => Math.abs(v - HOME[i][j]) < 1e-9))}>처음 확률로</Btn>
	{/snippet}

	{#snippet now()}
		{#if day === 0}
			<p>위쪽 백 곳은 모두 맑고, 아래쪽 백 곳에는 모두 비가 옵니다. 내일부터는 두 쪽 모두 똑같은 화살표를 따라 날씨가 바뀝니다.</p>
		{:else}
			<p><b class="num">{day}일째</b>입니다. 맑은 마을은 위쪽 <b class="num">{count(now3[0][0])}곳</b>, 아래쪽 <b class="num">{count(now3[1][0])}곳</b>입니다.</p>
			{#if !pi || day0 === null}
				<p>계산으로도 두 쪽의 비율은 끝내 같아지지 않습니다. 어디서 시작했는지가 끝까지 남습니다.</p>
			{:else if day - since < Math.min(day0, 40)}
				<p>아직 띠가 점선으로 옮겨 가는 중입니다. 계산으로는 {day0}일이면 시작이 남긴 차이가 백 곳 가운데 한 곳보다 작아집니다.</p>
			{:else}
				<p>하루 사이에 위쪽 마을 <b class="num">{moved}곳</b>의 날씨가 바뀌었습니다. 그런데 맑은 마을의 수는 {count(before[0])}곳에서 {count(now3[0][0])}곳으로 {Math.abs(before[0] - now3[0][0]) < 0.035 ? '거의 그대로입니다' : '조금 달라졌습니다'}.</p>
			{/if}
			{#if mine.n > 20}<p>고른 마을은 {mine.n}일 가운데 <b class="num">{mine.c[0]}일</b>({pct(mine.c[0] / mine.n)})이 맑았습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>마을마다 오늘 날씨에 맞는 화살표 세 개를 보고, 적힌 확률대로 하나를 뽑아 따라갑니다. 다음 날에는 새로 바뀐 날씨에서 다시 뽑습니다. 이렇게 <b>지금 상태만 보고</b> 다음 상태를 정하는 일이 사슬처럼 이어진 것을 마르코프 연쇄라고 합니다.</p>
		<p>맑은 마을이 많으면 맑음에서 빠져나가는 마을도 많고, 적으면 들어오는 마을이 더 많습니다. 그래서 빠져나가는 수와 들어오는 수가 같아지는 비율에서 멈춥니다. 멈추는 것은 비율뿐이고, 마을마다의 날씨는 계속 바뀝니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\live{o}{0.10}}=\live{a}{1.00}\times\live{x}{0.10}+\live{b}{0.00}\times\live{y}{0.20}+\live{c}{0.00}\times\live{z}{0.50}`} live={{ o: fmt(now3[0].reduce((s, v, i) => s + v * P[i][RAIN], 0)), a: fmt(now3[0][0]), b: fmt(now3[0][1]), c: fmt(now3[0][2]), x: fmt(P[0][2]), y: fmt(P[1][2]), z: fmt(P[2][2]) }} say="내일 비가 올 비율은 오늘 맑은 비율, 흐린 비율, 비 오는 비율에 저마다 비로 넘어갈 확률을 곱해 더한 값">
			위쪽 마을에 <span class="k-model">내일 비가 올 비율</span>을 미리 계산한 것입니다. 오늘 맑은 곳, 흐린 곳, 비 오는 곳의 비율에 저마다 비로 넘어갈 확률을 곱해 더합니다. 어제의 숫자는 어디에도 없습니다.
		</Formula>
		<Formula html={tex`\model{\pi_j}=\sum_{i}\model{\pi_i}\,P_{ij}`} say="파이 제이는 모든 아이에 대해 파이 아이 곱하기 피 아이제이를 더한 값">
			<M t={itex`P_{ij}`} say="피 아이제이" />는 날씨 i에서 j로 넘어갈 확률입니다. 하루가 지나도 그대로인 비율 <span class="k-model">π</span>(파이)가 그림의 점선입니다. 화살표를 바꾸면 이 식을 풀어 점선을 새로 긋습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="{nameOf(pick[0], pick[1])}에 따라 모이는 비율" height={270} x={[0, most]} y={[0, 1]} fx={(v) => pct(v)} fy={(v) => pct(v)} xlabel={nameOf(pick[0], pick[1])} ylabel="모이는 비율" vline={{ at: p, text: `지금 ${pct(p)}` }}
			series={SKY.map((k, j) => ({ name: k.name, tone: k.tone, data: sweep.map((s) => [s.v, s.q ? s.q[j] : NaN] as const) }))} />
	{/snippet}

	{#snippet limit()}
		<p>먼 훗날의 비율은 알 수 있어도, 훗날 어느 하루가 맑을지는 알 수 없습니다. 오늘이 맑다는 사실도 열흘쯤 지나면 거의 도움이 되지 않습니다.</p>
		<p>진짜 날씨는 오늘만 보고 정해지지 않습니다. 계절이 바뀌고, 사흘 전에 생긴 비구름이 밀려오기도 합니다. 그럴 때는 ‘상태’에 계절이나 기압을 함께 넣어야 합니다.</p>
		<p>어떤 규칙이든 비율이 모이는 것도 아닙니다. 한번 들면 나올 수 없는 상태가 둘 이상 있으면 모이는 비율이 시작에 따라 달라집니다. 맑음과 비를 하루씩 꼭 번갈아 오가는 규칙이라면, 온 마을이 맑은 날 시작했을 때 비율이 날마다 뒤집힐 뿐 한곳에 머물지 않습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1906년 러시아 수학자 안드레이 마르코프가 발표했습니다. 서로 상관없는 일이 되풀이될 때만 평균이 한 값으로 모인다는 주장이 있었는데, 바로 앞의 결과에 따라 달라지는 일도 그렇게 된다는 것을 보였습니다. 1913년에는 푸시킨의 운문 소설 『예브게니 오네긴』 첫머리 2만 자를 세어, 모음 뒤에 모음이 오는 일과 자음이 오는 일에 이 생각을 써 보았습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: 236px minmax(0, 1fr); gap: 0 32px; }
	.cap { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.3; }
	.title { font-size: 14px; font-weight: 600; fill: var(--ink); }
	.tag { font-size: 13px; fill: var(--ink); font-variant-numeric: tabular-nums; }
	.small { font-size: 13px; fill: var(--ink3); }
	@media (max-width: 720px) {
		.both { grid-template-columns: minmax(0, 1fr); gap: 22px; }
		.arrows { order: 2; }
	}
</style>
