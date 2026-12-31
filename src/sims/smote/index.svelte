<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Choice, Btn, Formula, Runner, tex, fmt, josa, pct, rng, mark, mix, alpha, contours, rgba, theme, type Scale } from '#kit';
	import { TUMORS, TUMOR_SOURCE } from '#data/tumor.ts';
	import { ask, between, copies, draw as deal, grade, Poll, type Case, type Made, type Mark, type Pt } from './algo.ts';

	/* 여섯 값 가운데 반지름과 얼룩만 쓴다 */
	const ALL: Case[] = TUMORS.map((t) => ({ y: t.y, p: [t.x[0], t.x[1]] }));
	const BENIGN = 194, FEW = 6, MAX = BENIGN - FEW, NEAR = 3, HOME = 1980;
	const RX: [number, number] = [6.2, 28.8], RY: [number, number] = [8.6, 40.4];
	type How = 'between' | 'copy';

	let seed = $state(HOME);
	let how_ = $state<How>('between');
	let n = $state(0);
	let mixed = $state(false);

	const d = $derived(deal(ALL, BENIGN, FEW, rng(seed)));
	const made = $derived<Record<How, Made[]>>({ between: between(d.few, MAX, NEAR, rng(seed + 5000)), copy: copies(d.few, MAX) });
	const raw = (p: Pt): Pt => [p[0] * d.s[0] + d.m[0], p[1] * d.s[1] + d.m[1]];

	/* 섞은 뒤 나누기: 진짜 자료와 만든 점을 한데 섞어 반은 배우게 하고 반은 시험에 낸다. 어느 쪽으로 갈지는 미리 정해 둔다 */
	const side = $derived.by(() => { const r = rng(seed + 9000), half = (k: number) => r.shuffle(Array.from({ length: k }, (_, i) => i % 2 === 0)); return [...half(BENIGN), ...half(FEW), ...half(MAX)]; });
	interface Item extends Case { /** 몇 번째로 만든 점인가. 진짜 자료면 −1 */ k: number }
	interface Setup { learn: Item[]; exam: Item[] }
	function setup(how: How, mixed: boolean): Setup {
		const real: Item[] = d.learn.map((c) => ({ ...c, k: -1 })), extra: Item[] = made[how].map((q, k) => ({ p: q.p, y: 1, k }));
		if (!mixed) return { learn: [...real, ...extra], exam: d.exam.map((c) => ({ ...c, k: -1 })) };
		const pool = [...real, ...extra];
		return { learn: pool.filter((_, i) => side[i]), exam: pool.filter((_, i) => !side[i]) };
	}
	/** 만든 점을 0개에서 MAX개까지 늘리며 채점한 결과 */
	function track(s: Setup, exam = s.exam): Mark[] {
		const poll = ask(exam), out: Mark[] = [];
		let i = 0, seen = exam.filter((c) => c.k < 0);
		const grows = seen.length < exam.length;
		for (let k = 0; k <= MAX; k++) {
			while (i < s.learn.length && s.learn[i].k < k) { poll.add(s.learn[i].p, s.learn[i].y); i++; }
			if (grows) { while (seen.length < exam.length && exam[seen.length].k < k) seen = exam.slice(0, seen.length + 1); }
			out.push(grade(poll, seen));
		}
		return out;
	}
	const plain = $derived<Record<How, Mark[]>>({ between: track(setup('between', false)), copy: track(setup('copy', false)) });
	const now_ = $derived(setup(how_, mixed));
	const marks = $derived(mixed ? track(now_) : plain[how_]);
	/* 섞은 자료로 배운 모델을, 따로 둔 진짜 자료로 다시 채점하면 */
	const honest = $derived(mixed ? track(now_, d.exam.map((c) => ({ ...c, k: -1 }))) : marks);
	const m = $derived(marks[n]);
	const miss = (q: Mark) => q.miss / q.ones, alarm = (q: Mark) => q.alarm / q.zeros;
	const last = $derived(n ? made[how_][n - 1] : null);

	const run = new Runner({
		rate: 2.5,
		step() { n++; run.rate = n < 9 ? 2.5 : 32; return n < MAX; },
		reset() { n = 0; how_ = 'between'; mixed = false; run.rate = 2.5; }
	});
	function hold() { run.pause(); run.count = 0; run.done = n >= MAX; }
	function set(o: { n: number; how?: How; mixed?: boolean }) { seed = HOME; how_ = o.how ?? 'between'; mixed = o.mixed ?? false; n = o.n; hold(); }

	/* 바탕: 그 자리에 혹이 있다면 무엇이라고 답할지. 네 칸마다 재어 두고, 점이 하나 늘면 가까운 거리만 고쳐 쓴다 */
	const CELL = 4;
	let field: { key: string; base: Poll; poll: Poll; used: number } | null = null;
	let sheet: { key: string; cv: HTMLCanvasElement; v: Float64Array } | null = null;
	function land(g: CanvasRenderingContext2D, s: Scale) {
		const w = Math.ceil(s.r - s.l), h = Math.ceil(s.b - s.t), nx = Math.ceil((s.r - s.l) / CELL) + 1, ny = Math.ceil((s.b - s.t) / CELL) + 1;
		const key = [seed, how_, mixed, w, h].join(), list = now_.learn, upto = list.findIndex((c) => c.k >= n), want = upto < 0 ? list.length : upto;
		if (field?.key !== key || field.used > want) {
			let base = field?.key === key ? field.base : null; const real = list.filter((c) => c.k < 0).length;
			if (!base) {
				const x = new Float64Array(nx * ny), y = new Float64Array(nx * ny);
				for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { x[j * nx + i] = (s.ix(Math.min(s.r, s.l + i * CELL)) - d.m[0]) / d.s[0]; y[j * nx + i] = (s.iy(Math.min(s.b, s.t + j * CELL)) - d.m[1]) / d.s[1]; }
				base = new Poll(x, y); for (let i = 0; i < real; i++) base.add(list[i].p, list[i].y);
			}
			field = { key, base, poll: base.copy(), used: real };
		}
		while (field.used < want) { const c = list[field.used++]; field.poll.add(c.p, c.y); }
		const id = [key, n, theme.dark].join();
		if (sheet?.key !== id) {
			const v = Float64Array.from({ length: nx * ny }, (_, i) => field!.poll.lead(i));
			const cv = document.createElement('canvas'), q = (cv.width = w, cv.height = h, cv.getContext('2d')!), im = q.createImageData(w, h), on = rgba(s.c.c2, theme.dark ? 0.3 : 0.24);
			/* 네 칸 사이는 곧게 이어 셈한다 */
			for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
				const u = (i + 0.5) / CELL, t = (j + 0.5) / CELL, a = u | 0, b = t | 0, fu = u - a, ft = t - b, k = b * nx + a;
				if ((v[k] * (1 - fu) + v[k + 1] * fu) * (1 - ft) + (v[k + nx] * (1 - fu) + v[k + nx + 1] * fu) * ft > 0) im.data.set(on, (j * w + i) * 4);
			}
			q.putImageData(im, 0, 0); sheet = { key: id, cv, v };
		}
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip(); g.drawImage(sheet.cv, s.l, s.t); g.restore();
		/* contours 는 왼쪽 위에서부터 한 줄씩 차례로 묻는다. 재어 둔 값을 같은 차례로 돌려준다 */
		let k = 0; const v = sheet.v; contours(g, s, () => v[k++], [0], s.c.model, 2, CELL);
	}
	const at = (s: Scale, p: Pt): Pt => { const q = raw(p); return [s.x(q[0]), s.y(q[1])]; };
	/** 만든 점은 속을 비운다 */
	function hollow(g: CanvasRenderingContext2D, s: Scale, p: Pt, r: number, color: string) {
		const [x, y] = at(s, p);
		g.beginPath(); g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.1, y + r * 0.8); g.lineTo(x - r * 1.1, y + r * 0.8); g.closePath();
		g.fillStyle = s.c.paper; g.fill(); g.strokeStyle = color; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
	}
	function learnPlot(g: CanvasRenderingContext2D, s: Scale) {
		land(g, s);
		const c = s.c, small = s.w < 330 ? 0.85 : 1, on = now_.learn.filter((q) => q.k < n);
		if (how_ === 'between') {
			const used = new Set(on.filter((q) => q.k >= 0).map((q) => { const z = made.between[q.k]; return z.a < z.b ? `${z.a} ${z.b}` : `${z.b} ${z.a}`; }));
			g.strokeStyle = alpha(c.model, 0.35); g.lineWidth = 1; g.beginPath();
			for (const e of used) { const [a, b] = e.split(' ').map((i) => at(s, d.few[Number(i)])); g.moveTo(...a); g.lineTo(...b); }
			g.stroke();
		}
		for (const q of on) if (!q.y) mark(g, ...at(s, q.p), 3.3 * small, c.c1, c.paper);
		if (how_ === 'between') for (const q of on) if (q.k >= 0) hollow(g, s, q.p, 3.6 * small, c.model);
		if (last && how_ === 'between' && !run.done) {
			const a = at(s, d.few[last.a]), b = at(s, d.few[last.b]);
			g.strokeStyle = c.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
			hollow(g, s, last.p, 6 * small, c.model);
		}
		for (const q of on) if (q.y && q.k < 0) mark(g, ...at(s, q.p), 7 * small, mix(c.c2, c.ink, 0.25), c.paper, 'tri');
	}
	function examPlot(g: CanvasRenderingContext2D, s: Scale) {
		land(g, s);
		const c = s.c, small = s.w < 330 ? 0.85 : 1;
		now_.exam.forEach((q, i) => {
			if (q.k >= n) return;
			const color = m.wrong[i] ? c.err : q.y ? mix(c.c2, c.ink, 0.12) : c.c1;
			if (q.k >= 0) hollow(g, s, q.p, 3.8 * small, m.wrong[i] ? c.err : c.model); else mark(g, ...at(s, q.p), (q.y ? 3.8 : 3.3) * small, color, c.paper, q.y ? 'tri' : 'dot');
		});
	}
	/** 장 수를 적을 자리. 오른쪽, 왼쪽, 위, 아래 가운데 다른 세모나 이름표와 겹치지 않는 첫 자리 */
	function tagged(s: Scale) {
		const W = 30, H = 15, q = d.few.map((p) => at(s, p)), done: number[][] = q.map(([x, y]) => [x - 8, y - 8, x + 8, y + 7]);
		return q.map(([x, y]) => {
			const spots = [[x + 10, y - 7], [x - 10 - W, y - 7], [x - W / 2, y - 11 - H], [x - W / 2, y + 9]], free = spots.find(([a, b]) => a + W < s.r + 6 && !done.some((o) => a < o[2] && a + W > o[0] && b < o[3] && b + H > o[1])) ?? spots[0];
			done.push([free[0], free[1], free[0] + W, free[1] + H]);
			return { x: free[0], y: free[1] + 12 };
		});
	}
	const stack = $derived(d.few.map((_, i) => 1 + made.copy.slice(0, n).filter((q) => q.a === i).length));
	const shown = $derived(now_.exam.filter((q) => q.k < n));
	const curve = (h: How, f: (q: Mark) => number) => plain[h].map((q, k) => [k, 100 * f(q)] as const).filter((_, k) => k % 4 === 0 || k === MAX);
	/* 식에 넣을 점. 아직 만들지 않았으면 처음 만들 점 */
	const one = $derived(made[how_][Math.max(0, n - 1)]);
	const A = $derived(raw(d.few[one.a])), B = $derived(raw(d.few[one.b])), C = $derived(raw(one.p));
	/* 견주어 볼 줄. 섞어서 시험을 보면, 같은 모델을 두 가지 시험으로 채점한 것을 견준다 */
	const rows = $derived(mixed
		? [{ name: '만든 점이 섞인 시험', q: m, on: true }, { name: '따로 둔 진짜 자료', q: honest[n], on: false }]
		: [{ name: '암 6건 그대로', q: plain.between[0], on: n === 0 }, { name: `복사 ${n}개`, q: n ? plain.copy[n] : null, on: n > 0 && how_ === 'copy' }, { name: `사이에 ${n}개`, q: n ? plain.between[n] : null, on: n > 0 && how_ === 'between' }]);
</script>

<Sim
	legend={[{ tone: 'c1', text: '암이 아닌 혹' }, { tone: 'c2', text: '암', mark: 'tri' }, { tone: 'model', text: '새로 만든 점 (속이 빈 세모)', mark: 'tri' }, { tone: 'c2', text: '암이라고 답하는 땅', mark: 'area' }, { tone: 'model', text: '답이 갈리는 경계', mark: 'line' }, { tone: 'err', text: '틀린 답' }]}
	predict={{
		ask: '암 6건 사이사이에 새 점을 잔뜩 만들어 함께 배우게 합니다. 시험에서 놓치는 암과, 암이 아닌데 암이라고 하는 헛경보는 어떻게 될까요?',
		options: ['놓치는 암도 헛경보도 줄어든다', '놓치는 암은 줄고 헛경보는 늘어난다', '진짜 자료가 아니니 달라지지 않는다'],
		answer: 1,
		because: '암이라고 답하는 땅이 넓어집니다. 그 땅에 새로 든 암을 찾게 되지만, 거기 섞여 있던 다른 혹까지 암이라고 답합니다. 배울 200건을 400번 새로 뽑아 해 보니 놓친 암은 평균 62%에서 26%로 줄고, 헛경보는 0.1%에서 7%로 늘었습니다.',
		check: '‘새로 만들 점’을 끝까지 올리면서 시험 자료 그림의 틀린 점을 보세요.'
	}}
	change={{ from: 'roc', text: '답하는 기준을 옮기지 않고, 배우는 자료에 드문 쪽을 만들어 넣습니다.' }}
	tries={[
		{ title: '이웃 사이에 188개 만들기', look: '암과 암 사이가 새 점으로 메워지고 그 둘레가 암의 땅이 됩니다. 시험 자료에서 놓친 암은 129건에서 50건으로 줄고, 헛경보는 0건에서 8건으로 늘어납니다.', run: () => set({ n: MAX }) },
		{ title: '같은 점을 그대로 복사하기', look: '여섯 자리에 같은 점이 서른 장 넘게 겹칩니다. 점과 점 사이는 비어 있어서 경계가 그 틈으로 파고들고, 암 69건을 놓칩니다. 자리마다 세 장이 되고 나면 아무리 더 복사해도 땅은 그대로입니다.', run: () => set({ n: MAX, how: 'copy' }) },
		{ title: '만든 점까지 섞어서 시험 보기', look: '만든 점까지 한데 섞어 반은 배우고 반으로 시험을 봅니다. 암으로 적힌 점 97개를 하나도 놓치지 않습니다. 시험에 나온 점이 배운 점들과 한 줄로 늘어서 있기 때문입니다. 같은 모델에 따로 둔 진짜 자료를 보이면 206건 가운데 43건을 놓칩니다.', run: () => set({ n: MAX, mixed: true }) }
	]}
	data={TUMOR_SOURCE}
	pre="예상하기의 답에 적은 400번 평균"
>
	{#snippet intro()}
		<p>가슴에 생긴 혹 200건으로 배우는데 암은 6건뿐입니다. 이 모델은 새 혹과 가장 닮은 다섯 건의 투표로 답합니다. 둘레가 거의 다 암이 아니어서 암은 투표에서 번번이 밀립니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box">
			<div class="pair">
				<div>
					<p class="cap"><b>배우는 자료</b> {mixed ? '진짜 자료와 만든 점을 섞은 것의 절반' : `암이 아닌 혹 ${BENIGN}건, 암 ${FEW}건${n ? `, ${how_ === 'copy' ? '복사한' : '만든'} 점 ${n}개` : ''}`}</p>
					<Plot x={RX} y={RY} xlabel="세포핵의 반지름" ylabel="얼룩 (밝기가 고르지 않은 정도)" aspect={1.2} maxHeight={350} draw={learnPlot} label="배우는 자료. 반지름과 얼룩을 두 축으로 찍은 점과, 암이라고 답하는 땅">
						{#snippet children(s)}
							{#if how_ === 'copy' && n && !mixed}{#each tagged(s) as q, i (i)}<text class="n" x={q.x} y={q.y}>{stack[i]}장</text>{/each}{/if}
						{/snippet}
					</Plot>
				</div>
				<div>
					<p class="cap"><b>시험 자료</b> {mixed ? `섞은 것의 나머지 절반 ${shown.length}건` : `따로 둔 진짜 자료 ${d.exam.length}건`}</p>
					<Plot x={RX} y={RY} xlabel="세포핵의 반지름" ylabel="얼룩" aspect={1.2} maxHeight={350} draw={examPlot} label="시험 자료. 틀린 답은 자홍색">
						{#snippet children(s)}
							<text class="tag" x={s.l + 4} y={s.t + 22}>놓친 암 <tspan>{m.miss}</tspan>건</text>
							<text class="tag" x={s.r - 6} y={s.b - 12} text-anchor="end">헛경보 <tspan>{m.alarm}</tspan>건</text>
						{/snippet}
					</Plot>
				</div>
			</div>
			<div class="cmp" role="table" aria-label="시험 결과 견주기">
				<div role="row" class="head"><span role="columnheader">{mixed ? '시험' : '배운 자료'}</span><span role="columnheader">놓친 암</span><span role="columnheader">헛경보 (암이 아닌데 암이라고 답함)</span></div>
				{#each rows as r, i (i)}
					<div role="row" class={{ on: r.on }}>
						<span role="rowheader">{r.name}</span>
						{#each [r.q && miss(r.q), r.q && alarm(r.q)] as v, j (j)}<span role="cell" class="bar">{#if v === null}–{:else}<i style:width="{v * 100}%"></i><b class="num">{pct(v)}</b>{/if}</span>{/each}
					</div>
				{/each}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="새로 만들 점" bind:value={n} min={0} max={MAX} f={(v) => v + '개'} ends={['그대로', '수를 같게']} onchange={hold} />
		<Player {run} play="하나씩 만들기" step="한 점" always />
		<Choice label="만드는 방법" bind:value={how_} options={[{ value: 'between', label: '사이에 (SMOTE)' }, { value: 'copy', label: '복사' }]} onchange={hold} />
		<Btn onclick={() => { seed++; hold(); }}>새 200건 뽑기</Btn>
	{/snippet}

	{#snippet now()}
		{#if mixed}
			<p>진짜 자료와 만든 점을 한데 섞어 반으로 나누었습니다. {#if m.miss}이 시험에서는 암으로 적힌 점 {m.ones}개 가운데 <b class="num">{m.miss}</b>개를 놓쳤습니다.{:else}이 시험에서는 암으로 적힌 점 {m.ones}개를 <b>하나도</b> 놓치지 않았습니다.{/if}</p>
			<p>같은 모델에 따로 둔 진짜 자료를 보이면 암 {honest[n].ones}건 가운데 <b class="num">{honest[n].miss}</b>건을 놓칩니다.{n >= 40 ? ' 시험에 나온 점 바로 곁의 점들로 배운 덕분에 점수가 부풀었습니다.' : ''}</p>
		{:else if n === 0}
			<p>배우는 자료에서 암은 200건 가운데 6건, 백에 셋입니다. 시험에 나온 암 {m.ones}건 가운데 <b class="num">{m.miss}</b>건을 놓쳤습니다.</p>
			<p>{m.miss === m.ones ? '어디에 놓아도 암이 아니라고 답합니다.' : '반지름이 큰 쪽에서만 암이라고 답합니다.'}</p>
		{:else}
			<p>{how_ === 'copy' ? `암 6건을 복사해 ${n}개를 더했습니다.` : `이웃한 암 사이에 새 점 ${n}개를 만들었습니다.`}</p>
			<p>놓친 암은 {#if m.miss === marks[0].miss}그대로 <b class="num">{m.miss}</b>건이고,{:else}{marks[0].miss}건에서 <b class="num">{m.miss}</b>건으로 {m.miss < marks[0].miss ? '줄었고' : '늘었고'},{/if} 헛경보는 {#if m.alarm === marks[0].alarm}그대로 <b class="num">{m.alarm}</b>건입니다.{:else}{marks[0].alarm}건에서 <b class="num">{m.alarm}</b>건으로 {m.alarm > marks[0].alarm ? '늘었습니다' : '줄었습니다'}.{/if}</p>
			{#if how_ === 'copy'}<p>같은 자리에 겹쳐 놓았을 뿐이라 점과 점 사이는 메워지지 않습니다.</p>{:else if n < 40}<p>암의 땅이 새 점을 따라 넓어지고 있습니다.</p>{:else if m.alarm > marks[0].alarm}<p>암의 땅이 넓어졌습니다. 암을 더 찾는 대신 암이 아닌 혹도 더 잘못 짚습니다.</p>{:else}<p>암의 땅이 넓어졌지만, 이번에는 그리로 새로 든 다른 혹이 없습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>답을 내는 모델은 K-최근접 이웃입니다. 가장 가까운 다섯 건 가운데 셋 이상이 암이면 암이라고 답합니다. 암이 백에 셋뿐이면 그런 자리가 드뭅니다.</p>
		<p><b>SMOTE</b>는 암 점 하나를 고르고, 그 점과 가장 가까운 암 셋 가운데 하나를 고릅니다. 둘을 잇는 선 위 아무 데나 새 점을 놓습니다. 여섯 점을 돌아가며 되풀이하면 점과 점 사이가 메워지고, 암의 표가 늘어 암이라고 답하는 땅이 넓어집니다. 원래 논문은 이웃 다섯 가운데서 골랐습니다. 여기서는 암이 여섯뿐이라 셋으로 줄였습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{x_{\text{새}}}=x_a+u\,(x_b-x_a),\qquad 0\le u\le 1`} say="새 점은 점 a에서 이웃 b 쪽으로 u만큼 간 자리. u는 0과 1 사이의 아무 수">
			x는 점의 자리입니다. 점 a에서 이웃 b까지 가는 길의 u만큼에 새 점을 놓습니다. u는 새 점마다 아무렇게나 뽑습니다.
		</Formula>
		<Formula html={tex`\text{반지름}=\live{a}{0}+\live{u}{0}\times(\live{b}{0}-\live{a}{0})=\model{\live{c}{0}}`} live={{ a: fmt(A[0], 1), b: fmt(B[0], 1), c: fmt(C[0], 1), u: fmt(one.t) }} say="새 점의 반지름을 계산한 식">
			{n ? `방금 만든 ${n}번째 점의 반지름입니다.` : '첫 번째로 만들 점의 반지름입니다.'} {how_ === 'copy' ? '복사는 u가 언제나 0인 것과 같아서 새 점이 a와 겹칩니다.' : `얼룩도 같은 u로 계산해 ${fmt(C[1], 1)}${josa(fmt(C[1], 1), '이').slice(fmt(C[1], 1).length)} 됩니다. 그래서 새 점은 a와 b를 잇는 선 위에 놓입니다.`}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="더한 점의 수에 따라 놓친 암과 헛경보의 비율" height={290} zero x={[0, MAX]} xlabel="더한 점의 수" ylabel="시험에서 틀린 비율" fy={(v) => fmt(v, 0) + '%'} vline={{ at: n, text: `지금 ${n}개` }}
			series={[{ name: '놓친 암 (사이에)', data: curve('between', miss), tone: 'err' }, { name: '놓친 암 (복사)', data: curve('copy', miss), tone: 'err', dash: true }, { name: '헛경보 (사이에)', data: curve('between', alarm), tone: 'ink' }, { name: '헛경보 (복사)', data: curve('copy', alarm), tone: 'ink', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>새로 만든 점은 누군가를 진단한 기록이 아닙니다. 이미 있는 여섯 건의 사이를 메울 뿐, 그 바깥에 어떤 암이 있는지는 알려 주지 않습니다. 암 한 건이 다른 혹들 한가운데 있으면 그리로 이어진 선까지 암의 땅이 됩니다.</p>
		<p>새 점은 시험 자료를 먼저 따로 둔 다음, 배우는 자료에서만 만들어야 합니다. 여기서는 잰 값 두 가지만 썼으며 의료 진단에 쓰는 것이 아닙니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2002년 촐라, 보이어, 홀, 케겔마이어가 한쪽 자료가 훨씬 적을 때 분류가 치우치는 문제를 풀려고 발표했습니다. 적은 쪽 자료와 그 가까운 이웃 사이에 새 자료를 만들어 넣었습니다. SMOTE는 ‘적은 쪽을 만들어 늘리는 기법’이라는 뜻의 영어 이름을 줄인 말입니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 14px 22px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 600px) { .pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
	.cap { margin: 0 0 4px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.cap b { font-size: 15px; color: var(--ink); margin-right: 6px; }
	text { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.n { font-size: 13px; font-weight: 600; fill: var(--ink); }
	.tag { font-size: 14px; font-weight: 600; fill: var(--err-ink); }
	.tag tspan { font-size: 25px; font-weight: 700; font-variant-numeric: tabular-nums; }
	.cmp { margin-top: 12px; font-size: 15px; }
	.cmp > div { display: grid; grid-template-columns: 150px minmax(0, 1fr) minmax(0, 1fr); gap: 0 20px; align-items: center; min-height: 32px; border-bottom: 1px solid var(--rule); }
	.cmp .head { min-height: 28px; font-size: 14px; color: var(--ink2); }
	@container (max-width: 599px) { .cmp > div { grid-template-columns: 104px minmax(0, 1fr) minmax(0, 0.72fr); gap: 0 10px; } }
	.on > * { font-weight: 700; }
	.bar { display: flex; align-items: center; gap: 8px; }
	.bar i { height: 13px; min-width: 2px; background: var(--err); opacity: 0.45; border-radius: 0 3px 3px 0; }
	.on .bar i { opacity: 1; }
	.bar b { font-weight: inherit; }
</style>
