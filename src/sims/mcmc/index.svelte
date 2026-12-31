<script lang="ts">
	import { Sim, Plot, Chart, Handle, Player, Slider, Choice, Toggle, Formula, Runner, tex, rng, fmt, int, pct, clamp, mark, alpha, type Scale } from '#kit';
	import { APART, BIN, BINS, cell, gap, HILLS, SEED, sizeOf, stride, total, truth, TWIN, wander, WIDE, type Hill, type Try } from './algo';

	const MAX = 10000, KEEP = 60, BLOCK = 30; // 발자국 하나의 높이(m). 산만큼 차면 그때부터 눌러 담는다
	let key = $state(TWIN.key);
	const hill = $derived<Hill>(HILLS.find((h) => h.key === key)!);
	let power = $state(0.3); // 한 걸음(km)의 자릿수
	const size = $derived(sizeOf(power));
	let strict = $state(false);
	let start = $state(TWIN.start);

	/* 빠르게 걸을 때 화면을 다시 그리는 값은 n 하나뿐이다 */
	let seen = new Float64Array(BINS), log: { x: number; went: boolean }[] = [], pos = TWIN.start, went = 0, r = rng(SEED);
	let n = $state(0);
	let next = $state.raw<Try | null>(null); // 짚어 보기만 한 자리
	let last = $state.raw<Try | null>(null);
	let snap = $state.raw<{ x: number; log: { x: number; went: boolean }[] }>({ x: TWIN.start, log: [] });

	function move(t: Try) { if (t.went) { pos = t.to; went++; } seen[cell(pos)]++; log.push({ x: pos, went: t.went }); if (log.length > KEEP) log.shift(); }
	const run = new Runner({
		rate: 1.6,
		step() {
			const slow = !run.playing || n < 6;
			if (slow && !next) { next = stride(hill, pos, size, r, strict); return; }
			const t = next ?? stride(hill, pos, size, r, strict);
			move(t); next = null; n++; last = n < MAX ? t : null;
			if (n % 400 === 0) snap = { x: pos, log: log.slice() };
			run.rate = n < 6 ? 1.6 : n < 40 ? 10 : n < 500 ? 110 : 2000;
			return n < MAX;
		},
		reset() { seen = new Float64Array(BINS); log = []; pos = start; went = 0; r = rng(SEED); n = 0; next = last = null; snap = { x: start, log: [] }; run.rate = 1.6; }
	});
	/* 걷다가 바꾸면, 새 조건으로 처음부터 같은 수만큼 걸은 결과를 곧바로 보여 준다 */
	function changed() {
		const m = n, was = run.playing;
		run.reset();
		if (!m) return;
		for (let i = 0; i < m; i++) move(stride(hill, pos, size, r, strict));
		n = run.count = m; snap = { x: pos, log: log.slice() };
		if (m >= MAX) run.done = true; else if (was) run.play();
	}
	function set(o: { key?: string; power?: number; strict?: boolean }) { key = o.key ?? TWIN.key; start = HILLS.find((h) => h.key === key)!.start; power = o.power ?? 0.3; strict = o.strict ?? false; run.reset(); }

	const want = $derived(truth(hill));
	const all = $derived(total(hill));
	const full = $derived(Math.ceil(all / BLOCK)); // 발자국의 합이 산의 넓이와 같아지는 걸음 수
	const fast = $derived(run.playing && n >= 500);
	const eye = $derived.by(() => { void n; return fast ? snap : { x: pos, log: log.slice() }; });
	const rate = $derived(n ? went / n : 0);
	const off = $derived(n ? gap(seen, n, want) : 1);
	const km = (v: number) => (v < 0.995 ? `${Math.round(v * 1000)} m` : `${fmt(v, v < 9.95 ? 1 : 0)} km`);
	const out = (x: number) => x < 0 || x > WIDE;

	/* 식에 넣을 걸음. 아직 짚은 곳이 없으면 꼭대기에서 골짜기로 내려가려는 걸음 */
	const shown = $derived.by((): Try => { const from = key === TWIN.key ? 3.2 : 2.2, to = key === TWIN.key ? 5.4 : 5; return next ?? last ?? { from, to, odds: strict ? 0 : hill.at(to) / hill.at(from), went: false }; });
	/* 꼭대기와 골짜기, 두 칸의 높이와 발자국 */
	const pair = $derived.by(() => { void n; const mid = (i: number) => (i + 0.5) * BIN, hi = cell(3.2), lo = cell(5.3); return { a: seen[hi], b: seen[lo], ha: hill.at(mid(hi)), hb: hill.at(mid(lo)) }; });
	/* 둘레 1 km 안에서 가장 높은 자리에 와 있는가, 기둥이 그림 위로 넘치는가 */
	const summit = $derived.by(() => { let m = 0; for (let k = -20; k <= 20; k++) m = Math.max(m, hill.at(eye.x + k * 0.05)); return hill.at(eye.x) > 0.97 * m; });
	const tall = $derived.by(() => { void n; return n > 0 && (Math.max(...seen) * all) / n > 1180; });
	const right = $derived.by(() => { void n; let s = 0; for (let i = BINS / 2; i < BINS; i++) s += seen[i]; return n ? s / n : 0; });

	/* 짚은 자리까지 그은 활의 높이. 확률은 그 위에 적는다 */
	const bow = (s: Scale, t: Try) => Math.min(s.y(hill.at(t.from)), s.y(hill.at(t.to))) - 44;
	const tagx = (s: Scale, t: Try) => clamp((s.x(t.from) + s.x(clamp(t.to, 0, WIDE))) / 2, s.l + 46, s.r - 46);
	const tagy = (s: Scale, t: Try) => Math.max(s.t, 0.5 * bow(s, t) + 0.25 * (s.y(hill.at(t.from)) + s.y(hill.at(t.to)) - 17) - 12);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		void n;
		const c = s.c, y0 = s.y(0), unit = Math.min(BLOCK, all / Math.max(1, n));
		const ridge = () => { g.beginPath(); g.moveTo(s.l, y0); for (let px = s.l; px <= s.r; px += 2) g.lineTo(px, s.y(hill.at(clamp(s.ix(px), 0, WIDE)))); g.lineTo(s.r, y0); };
		ridge(); g.closePath(); g.fillStyle = c.paper2; g.fill();
		g.save(); g.beginPath(); g.rect(s.l, s.t - 14, s.r - s.l, y0 - s.t + 14); g.clip();
		for (let i = 0; i < BINS; i++) {
			if (!seen[i]) continue;
			const x = s.x(i * BIN) + 0.5, w = s.ux * BIN - 1, h = seen[i] * unit * s.uy;
			g.fillStyle = alpha(c.model, 0.42); g.fillRect(x, y0 - h, w, h);
			if (y0 - h < s.t - 14) { g.strokeStyle = c.paper; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 1, s.t + 6); g.lineTo(x + w + 1, s.t); g.stroke(); } // 위가 잘린 기둥
			if (unit === BLOCK && n < 200) { g.strokeStyle = c.paper; g.lineWidth = 1; for (let k = 1; k <= seen[i]; k++) { const y = y0 - k * unit * s.uy; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke(); } }
		}
		g.restore();
		ridge(); g.strokeStyle = c.ink; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();

		/* 땅 밑: 방금 걸은 걸음이 위, 오래된 걸음이 아래 */
		const top = y0 + 26, dy = (s.b - 4 - top) / KEEP, L = eye.log, at = (k: number) => [s.x(L[L.length - 1 - k].x), top + k * dy] as const;
		g.strokeStyle = alpha(c.model, 0.75); g.lineWidth = 1.5; g.beginPath();
		for (let k = 0; k < L.length; k++) { const [x, y] = at(k); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
		g.stroke();
		for (let k = 0; k < L.length; k++) { const [x, y] = at(k); g.fillStyle = L[L.length - 1 - k].went ? c.model : c.ink3; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }

		/* 한 걸음으로 짚을 수 있는 곳 */
		const lo = s.x(Math.max(0, eye.x - size)), hi = s.x(Math.min(WIDE, eye.x + size)), yb = y0 + 11;
		g.strokeStyle = c.hand; g.lineWidth = 4; g.lineCap = 'butt'; g.beginPath(); g.moveTo(lo, yb); g.lineTo(hi, yb); g.stroke();
		g.lineWidth = 2; for (const [x, open] of [[lo, eye.x - size < 0], [hi, eye.x + size > WIDE]] as const) { if (open) continue; g.beginPath(); g.moveTo(x, yb - 6); g.lineTo(x, yb + 6); g.stroke(); }

		if (n === 0 && !next) return; // 출발점은 끌 수 있는 점으로 따로 그린다
		const wx = s.x(eye.x), wy = s.y(hill.at(eye.x));
		const t = next ?? (n < 40 || !run.playing ? last : null); // 빠르게 걸을 때는 짚는 모습을 그리지 않는다
		if (t) {
			const tx = s.x(clamp(t.to, 0, WIDE)), ty = s.y(hill.at(t.to)), fx = s.x(t.from), fy = s.y(hill.at(t.from));
			const col = next || t.went ? c.model : c.ink3;
			g.strokeStyle = col; g.lineWidth = 2; g.setLineDash([5, 4]);
			g.beginPath(); g.moveTo(fx, fy - 9); g.quadraticCurveTo((fx + tx) / 2, bow(s, t), tx, ty - 8); g.stroke(); g.setLineDash([]);
			if (next) mark(g, tx, ty, 7, c.paper, c.model);
			else if (!t.went) mark(g, tx, ty, 6, c.ink3, undefined, 'cross');
		}
		mark(g, wx, wy, 9, c.model, c.paper);
	}
	/* 걸음의 크기마다 2천 걸음을 걸어 본 결과. 씨앗 네 개의 평균 */
	const SIZES = [-1.3, -1, -0.7, -0.4, -0.1, 0.2, 0.5, 0.8, 1.1, 1.4, 1.7, 2];
	const sweep = $derived(SIZES.map((e) => { let g = 0, a = 0; for (let k = 1; k <= 4; k++) { const o = wander(hill, sizeOf(e), 2000, rng(k)); g += gap(o.seen, 2000, want) / 4; a += o.went / 4; } return { e, g, a }; }));
	const tick = (e: number) => { const v = 10 ** e; return v < 0.95 ? `${Math.round(v * 1000)} m` : `${Math.round(v)} km`; };
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '산의 진짜 모양 (걷는 이는 모름)', mark: 'line' }, { tone: 'model', text: '발자국', mark: 'area' }, { tone: 'model', text: '걷는 이' },
		{ tone: 'hand', text: '한 걸음으로 짚을 수 있는 곳', mark: 'line' }, { tone: 'ink3', text: '퇴짜 맞은 걸음' }
	]}
	predict={{
		ask: '높은 자리를 짚으면 늘 가고, 낮은 자리를 짚으면 갈 때도 있고 안 갈 때도 있습니다. 이렇게 만 걸음을 걸으면 발자국은 어디에 쌓일까요?',
		options: ['가장 높은 꼭대기에만 쌓인다', '산 전체에 고르게 쌓인다', '높은 곳일수록 많이 쌓여 산 모양이 된다'],
		answer: 2,
		because: '높이가 절반인 자리로는 두 번에 한 번만 갑니다. 그래서 오래 걸으면 그 자리의 발자국도 절반이 됩니다. 꼭대기만 찾는 방법이 아니라, 낮은 곳에도 그 높이만큼은 들르는 방법입니다.',
		check: '‘걷기’를 누르고 파란 기둥이 검은 선 안을 어떻게 채우는지 보세요.'
	}}
	change={{ from: 'markov', text: '넘어갈 확률에서 모이는 비율을 구하지 않고, 모이길 바라는 비율을 먼저 정한 뒤 넘어갈 확률을 거꾸로 만듭니다.' }}
	tries={[
		{ title: '한 걸음을 50 m로 줄이기', look: '거의 퇴짜를 맞지 않지만 만 걸음을 걸어도 산을 다 돌지 못합니다. 옮겨 간 비율이 높다고 산을 잘 그리는 것은 아닙니다.', run: () => { set({ power: -1.3 }); run.play(); } },
		{ title: '한 걸음을 100 km까지 늘리기', look: '짚는 자리가 거의 다 산 밖이라 백 번에 세 번쯤만 움직입니다. 같은 자리에 발자국이 겹겹이 쌓여 기둥이 들쭉날쭉합니다.', run: () => { set({ power: 2 }); run.play(); } },
		{ title: '내려가는 걸음을 모두 막기', look: '꼭대기에 올라가 다시는 내려오지 않습니다. 가장 높은 곳은 찾았지만 산이 어떻게 생겼는지는 알 수 없습니다.', run: () => { set({ strict: true }); run.play(); } },
		{ title: '골짜기가 깊은 산에서 짧게 걷기', look: '만 걸음을 걸어도 오른쪽 봉우리에 발자국이 없습니다. 다 걸은 뒤 한 걸음을 6 km쯤으로 늘리면 골짜기를 건너뛰어 두 봉우리가 모두 채워집니다.', run: () => { set({ key: APART.key, power: -0.3 }); run.play(); } }
	]}
>
	{#snippet intro()}
		<p>안개 낀 산길 10&nbsp;km를 걷습니다. 알 수 있는 것은 지금 선 자리의 높이와 다음에 가려고 짚은 한 곳의 높이뿐입니다. 지도는 없고 발자국만 남습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[0, WIDE]} y={[-540, 1130]} yticks={[0, 250, 500, 750, 1000]} xlabel="자리 (km)" ylabel="높이 (m)" aspect={1.75} maxHeight={470} {draw} label="옆에서 본 산과 그 안에 쌓이는 발자국, 땅 밑에는 최근에 걸은 자리">
			{#snippet children(s)}
				<line class="ground" x1={s.l} x2={s.r} y1={s.y(0)} y2={s.y(0)} />
				{#if next}
					<text class="odds" x={tagx(s, next)} y={tagy(s, next)} text-anchor="middle">{out(next.to) ? '산 밖이라 0%' : `갈 확률 ${pct(next.odds)}`}</text>
				{:else if last && !last.went && n < 40 && !fast}
					<text class="odds no" x={tagx(s, last)} y={tagy(s, last)} text-anchor="middle">퇴짜</text>
				{/if}
				{#if n === 0 && !next}<Handle {s} x={start} y={hill.at(start)} axis="x" text="출발점" label="출발점" onmove={(p) => { start = p.x; run.reset(); }} />{/if}
				<text class="deep" x={s.l - 8} y={s.y(0) + 31} text-anchor="end">방금</text>
				<text class="deep" x={s.l - 8} y={s.b - 14} text-anchor="end">{KEEP}걸음<tspan x={s.l - 8} dy="14">전</tspan></text>
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="걷기" step={next ? '갈지 말지' : '짚어 보기'} />
		<Slider label="한 걸음의 크기" bind:value={power} min={-1.3} max={2} step={0.05} f={(v) => km(sizeOf(v))} ends={['50 m', '100 km']} onchange={changed} />
		<Choice label="골짜기" value={key} options={HILLS.map((h) => ({ value: h.key, label: h.name }))} onchange={(k) => { key = k; start = HILLS.find((h) => h.key === k)!.start; changed(); }} />
		<Toggle label="내려가는 걸음 막기" bind:checked={strict} onchange={changed} />
	{/snippet}

	{#snippet now()}
		{#if next}
			<p>지금 자리는 높이 <b class="num">{fmt(hill.at(next.from), 0)}&nbsp;m</b>입니다. {#if out(next.to)}짚은 곳은 산 밖이라 갈 수 없습니다.{:else}짚어 본 자리는 <b class="num">{fmt(hill.at(next.to), 0)}&nbsp;m</b>입니다.{/if}</p>
			{#if !out(next.to)}<p>{next.odds >= 1 ? '더 높으니 망설이지 않고 갑니다.' : strict ? '더 낮은 곳이라 가지 않습니다.' : `더 낮으니 ${fmt(hill.at(next.to), 0)} ÷ ${fmt(hill.at(next.from), 0)}, 곧 ${pct(next.odds)}의 확률로 갑니다.`}</p>{/if}
		{:else if n === 0}
			<p>걷는 이는 산이 어떻게 생겼는지 모릅니다. 한 번에 짚어 볼 수 있는 곳은 주황 선이 닿는 데까지입니다.</p>
		{:else}
			<p>{#if run.done}만 걸음을 다 걸었습니다.{:else}<b class="num">{int(n)}</b>걸음째입니다.{#if n < 40 && last}{' '}{last.went ? (last.odds < 1 ? `갈 확률이 ${pct(last.odds)}인 낮은 곳으로 옮겨 가 발자국을 찍었습니다.` : '더 높은 곳으로 옮겨 가 발자국을 찍었습니다.') : out(last.to) ? '산 밖이라 가지 못하고 제자리에 발자국을 하나 더 찍었습니다.' : `갈 확률이 ${pct(last.odds)}였는데 퇴짜를 맞아 제자리에 발자국을 하나 더 찍었습니다.`}{/if}{/if} {#if n >= 6}지금까지 짚은 곳의 <span class="nb"><b class="num">{pct(rate)}</b>로</span> 옮겨 갔습니다.{/if}</p>
			{#if strict && n >= 40}<p>{summit ? '높은 쪽으로만 가서 꼭대기에 머물러 있습니다. 산의 나머지 모양은 알 수 없습니다.' : '아직 꼭대기로 올라가는 중입니다. 낮은 곳을 짚으면 모두 퇴짜입니다.'}</p>
			{:else if n >= 40 && n < full}<p>발자국은 하나에 30&nbsp;m씩 쌓입니다. 산의 넓이만큼 차려면 {int(full)}걸음이 듭니다.</p>{/if}
			{#if n >= full}
				<p>발자국의 넓이를 산과 같게 맞추어 견주면, 겹치지 않는 부분은 <span class="nb"><b class="num">{pct(off)}</b>입니다.</span>{#if tall}{' '}그림보다 높이 쌓인 기둥은 위를 잘라 그렸습니다.{/if}</p>
				{#if strict}{:else if key === APART.key && n >= 1000 && (right < 0.02 || right > 0.98)}<p>{right < 0.5 ? '오른쪽' : '왼쪽'}에 봉우리가 하나 더 있지만 걷는 이는 아직 모릅니다.</p>
				{:else if run.done && off > 0.12 && size < 1}<p>멀리 가지 못해서 제 몫만큼 들르지 못한 곳이 많습니다.</p>
				{:else if run.done && off > 0.12}<p>거의 늘 퇴짜를 맞아 같은 자리에 발자국이 겹쳤습니다.</p>
				{:else if run.done && key === TWIN.key}<p>꼭대기({fmt(pair.ha, 0)}&nbsp;m)에는 {int(pair.a)}번, 골짜기({fmt(pair.hb, 0)}&nbsp;m)에는 {int(pair.b)}번 들렀습니다. 높이는 {fmt(pair.ha / pair.hb, 1)}배, 들른 횟수는 {fmt(pair.a / Math.max(1, pair.b), 1)}배입니다.</p>{/if}
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한 걸음 안에서 아무 데나 한 곳을 <b>짚고</b>, 지금 자리와 <b>높이를 견줍니다</b>. 짚은 곳이 더 높으면 갑니다. 더 낮으면 높이의 비율만큼만 갑니다. 높이가 절반이면 두 번에 한 번꼴입니다. 퇴짜를 맞으면 제자리에 발자국을 하나 더 찍습니다.</p>
		<p>마르코프 연쇄의 날씨처럼, 다음 자리는 지금 자리만 보고 정해집니다. 그래서 오래 걸으면 자리마다 들른 비율이 한 모양으로 모입니다. 그 모양이 산과 같아지도록 갈 확률을 높이의 비율로 정한 것입니다.</p>
		<p>MCMC는 마르코프 연쇄 몬테카를로의 머리글자입니다. 몬테카를로는 난수를 뽑아 계산하는 방법을 가리킵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{P(x\to x')}=\min\!\left(1,\ \frac{h(x')}{h(x)}\right)=\min\!\left(1,\ \frac{\live{b}{0}}{\live{a}{0}}\right)=\model{\live{q}{1.00}}`} live={{ a: fmt(hill.at(shown.from), 0), b: fmt(hill.at(shown.to), 0), q: fmt(shown.odds) }} say="x에서 x 프라임으로 갈 확률은 1과, x 프라임의 높이를 x의 높이로 나눈 값 가운데 작은 쪽">
			<span class="k-model">갈 확률</span>은 짚은 자리 x′의 높이 h(x′)를 지금 자리 x의 높이 h(x)로 나눈 값입니다. 1보다 크면 1로 칩니다.{strict ? ' 지금은 내려가는 걸음을 막아서 1보다 작으면 모두 0입니다.' : ''} 숫자는 {next ? '지금 짚어 본 자리' : last ? '마지막으로 짚어 본 자리' : '꼭대기에서 골짜기를 짚었을 때'}의 높이입니다.
		</Formula>
		<Formula html={tex`h(x)\cdot P(x\to x')=h(x')\cdot P(x'\to x)`} say="x의 높이 곱하기 x에서 x 프라임으로 갈 확률은, x 프라임의 높이 곱하기 x 프라임에서 x로 갈 확률과 같다">
			발자국이 높이만큼 쌓여 있으면, 두 자리 사이를 오가는 수가 양쪽이 같다는 뜻입니다. 높이가 두 배인 자리에서는 두 배 자주 떠나려 하지만 절반만 허락받기 때문입니다. 그래서 그 비율이 더 바뀌지 않습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="한 걸음의 크기에 따라 2천 걸음 뒤에 산과 겹치지 않는 부분" series={[{ name: '겹치지 않는 부분', data: sweep.map((q) => [q.e, q.g] as const), tone: 'err' }]} height={190} zero x={[-1.3, 2]} fx={tick} fy={(v) => pct(v)} ylabel="2천 걸음 뒤 산과 겹치지 않는 부분" vline={{ at: power, text: `지금 ${km(size)}` }} />
		<Chart label="한 걸음의 크기에 따라 짚은 곳으로 옮겨 간 비율" series={[{ name: '옮겨 간 비율', data: sweep.map((q) => [q.e, q.a] as const), tone: 'model' }]} height={170} y={[0, 1]} x={[-1.3, 2]} fx={tick} fy={(v) => pct(v)} ylabel="짚은 곳으로 옮겨 간 비율" xlabel="한 걸음의 크기" vline={{ at: power, text: '' }} />
	{/snippet}

	{#snippet limit()}
		<p>얼마나 걸어야 충분한지 걷는 이는 알 수 없습니다. 여기서는 진짜 산을 아니까 어긋난 정도를 잴 수 있었습니다. 골짜기가 깊으면 건너편에 봉우리가 더 있는지도 모른 채 끝납니다.</p>
		<p>길이 하나뿐인 산이라면 100 m마다 높이를 재는 편이 빠릅니다. 알고 싶은 숫자가 수십 개로 늘어 모든 자리를 다 재 볼 수 없을 때 이 방법이 쓸모 있습니다. 그때는 그 숫자들이 얼마나 그럴듯한지가 산의 높이가 됩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1953년 니컬러스 메트로폴리스, 로젠블루스 부부, 텔러 부부가 발표했습니다. 둥근 알갱이가 가득 든 물질에서 압력과 부피의 관계를 미국 로스앨러모스 연구소의 초기 컴퓨터 매니악으로 계산하려던 것이었고, 프로그램은 아리아나 로젠블루스가 짰습니다. 1970년에 헤이스팅스가 더 많은 경우에 쓸 수 있게 넓혔습니다.</p>
	{/snippet}
</Sim>

<style>
	.ground { stroke: var(--ink); stroke-width: 2; }
	.odds { font-size: 15px; font-weight: 650; fill: var(--model-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; }
	.no { fill: var(--ink2); }
	.nb { white-space: nowrap; }
	.deep { font-size: 12px; fill: var(--ink2); }
</style>
