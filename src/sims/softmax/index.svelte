<script lang="ts">
	import { Sim, Player, Slider, Toggle, Chart, Formula, Handle, Plot, Runner, tex, fmt, int, auto, josa, argmax, clamp, softmax, sum, rgb, paintField, text, type Scale } from '#kit';
	import Scatter from '../../worlds/penguins/Scatter.svelte';
	import Newcomer from '../../worlds/penguins/Newcomer.svelte';
	import { BILL, DEPTH, keep, PENGUINS, PENGUIN_SOURCE, SP_TONE, SPECIES, speciesLegend, type Species } from '../../worlds/penguins/penguins.ts';
	import { at, best, flat, learn, plain, prepare, ray, right, shares, tie, type Fit } from './algo.ts';

	const task = prepare(PENGUINS.map((b) => [b[1], b[2]] as const), PENGUINS.map((b) => b[0]));
	const BEST = best(task);
	const START = { x: 41.7, y: 16.1 }, NONE = [0, 0, 0];
	const MORE = 6; // 점수에 더하거나 뺄 수 있는 만큼
	const FAR = { x: [0, 130] as [number, number], y: [0, 55] as [number, number] };

	let f = $state.raw<Fit>(BEST);
	let steps = $state(0); // 지금까지 배운 걸음. 0 이면 다 배운 모델을 보이는 중
	let me = $state.raw(START);
	let add = $state.raw<readonly number[]>(NONE);
	let far = $state(false);

	const run = new Runner({
		rate: 30,
		step() {
			if (run.count === 0) { f = flat(); steps = 0; add = NONE; }
			const n = run.playing ? 1 + Math.floor(0.12 * steps ** (2 / 3)) : 1;
			let g = f;
			for (let i = 0; i < n; i++) g = learn(task, g);
			steps += n;
			const end = g.every((w, k) => w.every((v, j) => Math.abs(v - BEST[k][j]) < 0.02));
			f = end ? BEST : g;
			return !end;
		},
		reset() { f = BEST; steps = 0; me = START; add = NONE; far = false; }
	});
	function show(plus: readonly number[], where = START, wide = false) { run.reset(); add = plus; me = where; far = wide; }
	const bump = (k: number, v: number) => (add = add.map((a, i) => (i === k ? Math.round(clamp(v, -MORE, MORE) * 10) / 10 : a)));

	const base = $derived(at(plain(task, f), me.x, me.y));
	const z = $derived(base.map((v, k) => v + add[k]));
	/* 점수 막대의 양 끝. 새 펭귄의 자리에만 맞추어 두므로 점수를 끄는 동안에는 바뀌지 않고, 막대가 잘리지도 않는다 */
	const R = $derived(Math.max(7, Math.max(...base.map(Math.abs)) + MORE + 0.5));
	const e = $derived(z.map(Math.exp));
	const total = $derived(sum(e));
	const p = $derived(softmax(z));
	const kind = $derived(argmax(p) as Species);
	const part = $derived(shares(p));
	const was = $derived(shares(softmax(base)));
	const second = $derived([0, 1, 2].filter((k) => k !== kind).sort((a, b) => z[b] - z[a])[0]);
	const same = $derived(add.every((a) => a === add[0]));
	const lost = $derived(me.x < 31 || me.x > 61 || me.y < 12.4 || me.y > 22.2);

	/* 아주 크거나 작은 수는 10의 거듭제곱으로 */
	const up = (n: number) => String(n).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
	const big = (v: number) => { if (v >= 0.001 && v < 1e5) return auto(v); const n = Math.floor(Math.log10(v)); return `${fmt(v / 10 ** n, 1)}×10${up(n)}`; };
	const plus = (v: number) => (v > 0 ? '+' : '') + fmt(v, 1);
	/* 10⁹ 은 ‘10의 9제곱’으로 읽으니 언제나 ‘으로’ */
	const ro = (t: string) => (/[⁰¹²³⁴-⁹]$/.test(t) ? '으로' : josa(t, '으로').slice(t.length));
	/* % 뒤에서 줄이 바뀌지 않도록 폭 없는 이음 글자를 붙인다 */
	const pc = (v: number) => v + '%\u2060';
	const moved = (v: number) => (v > 0 ? `에 ${josa(fmt(v, 1), '을')} 더했습니다` : `에서 ${josa(fmt(-v, 1), '을')} 뺐습니다`);

	const back = keep();
	function under(g: CanvasRenderingContext2D, s: Scale) {
		back(g, s, `${f.flat().join()}|${add.join()}`, (c) => {
			const q = plain(task, f, add), [A, B, C] = SP_TONE.map((t) => rgb(s.c[t]));
			paintField(c, s, (x, y) => {
				const u = q[0][0] * x + q[0][1] * y + q[0][2], v = q[1][0] * x + q[1][1] * y + q[1][2], w = q[2][0] * x + q[2][1] * y + q[2][2], m = Math.max(u, v, w);
				const a = Math.exp(u - m), b = Math.exp(v - m), d = Math.exp(w - m), n = a + b + d;
				return [(a * A[0] + b * B[0] + d * C[0]) / n, (a * A[1] + b * B[1] + d * C[1]) / n, (a * A[2] + b * B[2] + d * C[2]) / n, 84];
			}, 3, true);
			const o = tie(q);
			if (!o) return;
			c.save(); c.beginPath(); c.rect(s.l, s.t, s.r - s.l, s.b - s.t); c.clip();
			c.strokeStyle = s.c.model; c.lineWidth = 2;
			for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [0, 2, 1]]) { const d = ray(q, i, j, k), l = 400 / Math.hypot(...d); c.beginPath(); c.moveTo(s.x(o[0]), s.y(o[1])); c.lineTo(s.x(o[0] + d[0] * l), s.y(o[1] + d[1] * l)); c.stroke(); }
			c.restore();
		});
	}
	function over(g: CanvasRenderingContext2D, s: Scale) {
		if (!far) return;
		g.strokeStyle = s.c.ink; g.lineWidth = 1.5; g.setLineDash([4, 4]);
		g.strokeRect(s.x(31), s.y(22.2), s.x(61) - s.x(31), s.y(12.4) - s.y(22.2)); g.setLineDash([]);
		text(g, '펭귄 342마리는 모두 이 안에 있다', s.x(31), s.y(22.2) - 12, s.c.ink, { halo: s.c.paper });
	}
	/* 점수 막대. 0에서 시작해 오른쪽이 양수, 왼쪽이 음수 */
	const row = (k: number) => 2.5 - k;
	function bars(g: CanvasRenderingContext2D, s: Scale) {
		const X = (v: number) => s.x(clamp(v, -R, R));
		g.strokeStyle = s.c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x(0), s.t); g.lineTo(s.x(0), s.b); g.stroke();
		z.forEach((v, k) => {
			const y = s.y(row(k)), a = s.x(0), b = X(v), o = X(base[k]);
			g.fillStyle = s.c[SP_TONE[k]]; g.fillRect(Math.min(a, b), y - 7, Math.abs(b - a), 14);
			if (!add[k]) return;
			g.strokeStyle = s.c.paper; g.lineWidth = 6; g.beginPath(); g.moveTo(o, y); g.lineTo(b, y); g.stroke();
			g.strokeStyle = s.c.hand; g.lineWidth = 3; g.beginPath(); g.moveTo(o, y); g.lineTo(b, y); g.stroke();
			g.strokeStyle = s.c.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(o, y - 10); g.lineTo(o, y + 10); g.stroke();
		});
	}
	const GRID = Array.from({ length: 61 }, (_, i) => -MORE + (i * 2 * MORE) / 60);
	const sweep = $derived(SPECIES.map((name, k) => ({ name, tone: SP_TONE[k], dash: k === 2, data: GRID.map((t) => [t, 100 * softmax([z[0], base[1] + t, z[2]])[k]] as const) })));
	const w = $derived(plain(task, f)[1]);
</script>

<Sim
	legend={[...speciesLegend(), { tone: 'hand', text: '끌어서 바꾸는 것 (새 펭귄, 점수)', mark: 'ring' }, { tone: 'model', text: '답이 갈리는 경계', mark: 'line' }]}
	predict={{
		ask: '턱끈의 점수만 올리고 아델리와 젠투의 점수는 그대로 둡니다. 아델리와 젠투의 확률은 어떻게 될까요?',
		options: ['점수가 그대로이니 확률도 그대로다', '둘 다 내려간다', '둘 다 올라간다'],
		answer: 1,
		because: '확률은 전체에서 차지하는 몫입니다. 턱끈의 값이 커지면 셋을 더한 전체도 커집니다. 그래서 값이 그대로인 두 종의 몫은 줄고, 셋을 더하면 언제나 100%입니다.',
		check: '‘턱끈의 점수에 더하기’를 오른쪽으로 밀면서 ③의 띠에서 다른 두 색의 길이가 어떻게 되는지 보세요.'
	}}
	change={{ from: 'logistic', text: '‘맞다, 아니다’ 하나만 묻지 않고, 종마다 점수를 하나씩 매겨 여럿 가운데 하나를 고릅니다.' }}
	tries={[
		{ title: '턱끈 점수만 3 올리기', look: '25%이던 턱끈이 87%가 됩니다. 아델리와 젠투는 점수가 그대로인데 확률이 35%에서 6%로, 40%에서 7%로 줄었습니다. 그림에서도 턱끈의 땅이 넓어집니다.', run: () => show([0, 3, 0]) },
		{ title: '세 점수를 똑같이 3 올리기', look: '거듭제곱한 값은 셋 다 20배로 커졌지만 합도 20배가 되어 확률은 그대로입니다. 확률을 정하는 것은 점수의 크기가 아니라 점수 사이의 차이입니다.', run: () => show([3, 3, 3]) },
		{ title: '부리가 100mm인 펭귄', look: '자료에서 가장 긴 부리도 59.6mm입니다. 점이 하나도 없는 자리인데 턱끈일 확률이 100%에 가깝다고 답합니다. 경계에서 멀어질수록 점수 차이가 벌어지기만 하고, 처음 보는 자리라는 사실은 계산에 들어가지 않습니다.', run: () => show(NONE, { x: 100, y: 40 }, true) }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>종을 모르는 새 펭귄에게 모델이 종마다 점수를 하나씩 매겼습니다. 점수는 음수일 때도 있고 셋을 더해도 1이 되지 않습니다. ‘40%로 젠투’라고 말하려면 점수를 확률로 바꾸어야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<Scatter x={BILL} y={DEPTH} xr={far ? FAR.x : undefined} yr={far ? FAR.y : undefined} r={far ? 2.4 : 4} {under} {over} aspect={1.12} maxHeight={420} label="펭귄의 부리 길이와 두께를 찍은 그림. 바탕색은 세 종의 확률을 섞은 색">
				{#snippet children(s)}
					<Newcomer {s} x={me.x} y={me.y} {kind} onmove={(v) => (me = { x: Math.round(v.x * 10) / 10, y: Math.round(v.y * 10) / 10 })} />
				{/snippet}
			</Scatter>
			<div class="steps">
				<h3>① 새 펭귄의 점수</h3>
				<div class="rows">
					{#each SPECIES as name, k (name)}<span class="name" style:grid-row={k + 1}>{name}</span><span class="val num" style:grid-row={k + 1}>{fmt(z[k])}</span>{/each}
					<div class="track">
						<Plot x={[-R, R]} y={[0, 3]} axes={false} aspect={1} maxHeight={90} draw={bars} label="세 종의 점수 막대. 가운데가 0">
							{#snippet children(s)}
								{#each SPECIES as name, k (name)}
									<Handle {s} x={clamp(z[k], -R, R)} y={row(k)} axis="x" r={8} label="{name}의 점수" onmove={(v) => bump(k, v.x - base[k])} />
								{/each}
							{/snippet}
						</Plot>
					</div>
				</div>
				<h3>② e를 점수만큼 거듭제곱하기</h3>
				<div class="rows">
					{#each SPECIES as name, k (name)}
						<span class="name">{name}</span>
						<span class="exp" aria-hidden="true"><i style:width="{(100 * e[k]) / Math.max(...e)}%" style:background="var(--{SP_TONE[k]})"></i></span>
						<span class="val num">{big(e[k])}</span>
					{/each}
				</div>
				<h3>③ 셋의 합 <span class="num">{big(total)}</span>{ro(big(total))} 나누기</h3>
				<div class="band" role="img" aria-label="확률 띠그래프. {SPECIES.map((n, k) => `${n} ${part[k]}%`).join(', ')}">
					{#each SPECIES as name, k (name)}<span style:flex-grow={p[k]} style:background="var(--{SP_TONE[k]})"></span>{/each}
				</div>
				<ul class="parts">{#each SPECIES as name, k (name)}<li class={{ win: k === kind }}>{name} <span class="num">{part[k]}%</span></li>{/each}</ul>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="턱끈의 점수에 더하기" bind:value={() => add[1], (v) => bump(1, v)} min={-MORE} max={MORE} step={0.1} f={plus} ends={['빼기', '더하기']} />
		<Player {run} play="처음부터 학습" step="한 걸음" always />
		<Toggle label="멀리서 보기" bind:checked={far} onchange={(v) => { if (!v && lost) me = START; }} />
	{/snippet}

	{#snippet now()}
		{#if steps > 0 && !run.done}
			<p>세 확률이 똑같은 상태에서 시작해 <b class="num">{int(steps)}</b>걸음 배웠습니다. 지금은 342마리 가운데 <b class="num">{right(task, f)}</b>마리의 종을 맞힙니다.</p>
			<p>새 펭귄의 확률은 아델리 {pc(part[0])}, 턱끈 {pc(part[1])}, 젠투 {pc(part[2])}입니다.</p>
		{:else if lost}
			<p>부리 길이 {fmt(me.x, 1)}mm, 두께 {fmt(me.y, 1)}mm는 자료에서 한참 벗어난 자리입니다. 그런데도 {josa(SPECIES[kind], '이라')}고 답하며 {#if part[kind] > 98}100%에 가까운{:else}<b class="num">{part[kind]}%</b>의{/if} 확률을 줍니다.</p>
			<p>처음 보는 자리라도 모델은 모른다고 답하지 못합니다.</p>
		{:else if add[1] !== 0 && add[0] === 0 && add[2] === 0}
			<p>턱끈의 점수{moved(add[1])}. 턱끈의 확률은 {pc(was[1])}에서 <b class="num">{pc(part[1])}</b>로 {add[1] > 0 ? '올랐습니다' : '내려갔습니다'}.</p>
			<p>점수가 그대로인 아델리는 {pc(was[0])}에서 <b class="num">{pc(part[0])}</b>로, 젠투는 {pc(was[2])}에서 <b class="num">{pc(part[2])}</b>로 바뀌었습니다. 셋을 더하면 여전히 100%입니다.</p>
		{:else if !same}
			<p>점수를 손으로 바꾸었습니다. 아델리는 {pc(was[0])}에서 <b class="num">{pc(part[0])}</b>로, 턱끈은 {pc(was[1])}에서 <b class="num">{pc(part[1])}</b>로, 젠투는 {pc(was[2])}에서 <b class="num">{pc(part[2])}</b>로 바뀌었습니다. 셋을 더하면 여전히 100%입니다.</p>
		{:else if add[0] !== 0}
			<p>세 점수{moved(add[0])}. 거듭제곱한 값의 합은 {big(total)}{ro(big(total))} 바뀌었지만 확률은 아델리 <b class="num">{pc(part[0])}</b>, 턱끈 <b class="num">{pc(part[1])}</b>, 젠투 <b class="num">{pc(part[2])}</b> 그대로입니다.</p>
		{:else}
			<p>새 펭귄의 확률은 아델리 <b class="num">{pc(part[0])}</b>, 턱끈 <b class="num">{pc(part[1])}</b>, 젠투 <b class="num">{pc(part[2])}</b>입니다. 가장 높은 {josa(SPECIES[kind], '을')} 답으로 고릅니다.</p>
			<p>{SPECIES[kind]}의 점수는 둘째인 {SPECIES[second]}보다 {fmt(z[kind] - z[second])}점 높습니다. 확률로는 {big(e[kind] / e[second])}배입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>종마다 <b>점수</b>를 하나씩 매깁니다. 부리 길이와 두께에 종마다 다른 수를 곱해 더한 값입니다. 점수는 음수일 수 있으므로 e(약 2.718)를 점수만큼 거듭제곱해 모두 양수로 바꿉니다. 점수가 1 높으면 이 값은 약 2.7배입니다. 이것을 셋의 합으로 저마다 나누면 더해서 1이 되는 확률이 나옵니다.</p>
		<p>이 계산을 <b>소프트맥스</b>라고 합니다. 가장 큰 점수(max)만 남기지 않고 나머지에도 조금씩 몫을 남긴다는 뜻입니다. 곱하는 수들은 정답인 종의 확률이 높아지는 쪽으로 조금씩 고쳐 얻습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\cb{p}=\frac{e^{\,\cb{\live{b}{0}}}}{e^{\,\ca{\live{a}{0}}}+e^{\,\cb{\live{b}{0}}}+e^{\,\cc{\live{c}{0}}}}=\frac{\live{B}{0}}{\live{S}{0}}=\cb{\live{p}{0}}`} live={{ a: fmt(z[0]), b: fmt(z[1]), c: fmt(z[2]), B: big(e[1]), S: big(total), p: fmt(p[1], p[1] < 0.1 ? 3 : 2) }} say="턱끈의 확률은 e의 턱끈 점수 제곱을 세 종의 e의 점수 제곱을 모두 더한 값으로 나눈 것">
			턱끈의 확률입니다. 위에는 턱끈의 값, 아래에는 세 종의 값을 모두 더한 수가 들어갑니다. 턱끈의 점수가 오르면 아래도 함께 커집니다. 아델리와 젠투의 확률도 아래에 같은 수가 있으므로 내려갑니다.
		</Formula>
		<Formula html={tex`\begin{aligned}\cb{z}&=\live{u}{0}\times\hand{\live{x}{0}}+\live{v}{0}\times\hand{\live{y}{0}}\\&\quad\ \live{c}{0}\;\hand{\live{a}{0}}=\cb{\live{z}{0}}\end{aligned}`} live={{ u: fmt(w[0], 4), x: fmt(me.x, 1), v: fmt(w[1], 4), y: fmt(me.y, 1), c: `${w[2] < 0 ? '−' : '+'} ${fmt(Math.abs(w[2]), 3)}`, a: `${add[1] < 0 ? '−' : '+'} ${fmt(Math.abs(add[1]), 1)}`, z: fmt(z[1]) }} say="턱끈의 점수는 부리 길이와 두께에 저마다 가중치를 곱해 더하고 상수를 더한 값">
			턱끈의 점수입니다. <span class="k-hand">새 펭귄</span>의 부리 길이와 두께에 배운 수를 곱해 더하고, 역시 배운 수인 상수를 더합니다. 맨 끝은 <span class="k-hand">손으로 더한 점수</span>입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="턱끈의 점수에 더한 값에 따라 세 확률이 바뀌는 모습" height={270} y={[0, 100]} fy={(v) => fmt(v, 0) + '%'} fx={(v) => plus(v)} xlabel="턱끈의 점수에 더한 값" ylabel="확률" vline={{ at: add[1], text: plus(add[1]) }} series={sweep} />
	{/snippet}

	{#snippet limit()}
		<p>확률이 높다고 해서 잘 아는 것은 아닙니다. 세 종 가운데 하나라고만 답하게 되어 있어서 네 번째 종이 와도, 말이 안 되는 숫자가 들어와도 100%를 셋에게 나누어 줍니다.</p>
		<p>경계는 언제나 곧은 직선입니다. 그리고 여기서는 점수가 지나치게 커지지 않도록, 특징에 곱하는 수가 커지면 벌점을 조금 매기며 배웠습니다. 벌점을 없애면 확률이 0%나 100% 쪽으로 더 치우칩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1969년 네덜란드의 계량경제학자 헨리 타일(Henri Theil)이 둘 가운데 하나를 다루던 로지스틱 회귀를 셋 이상 가운데 하나를 고르는 경우로 넓혀 발표했습니다. ‘소프트맥스’라는 이름은 1990년 무렵 영국의 존 브라이들(John Bridle)이 신경망이 내놓는 수를 확률로 읽으려고 이 계산을 쓰면서 붙였다고 알려져 있습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; gap: 14px 30px; }
	@media (min-width: 720px) { .two { grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr); align-items: start; } }
	h3 { font-family: inherit; font-size: 15px; font-weight: 600; line-height: 1.4; margin: 14px 0 4px; }
	h3:first-child { margin-top: 0; }
	.rows { display: grid; grid-template-columns: 3em minmax(0, 1fr) 4.4em; grid-auto-rows: 30px; column-gap: 10px; align-items: center; font-size: 15px; line-height: 1.3; }
	.name { grid-column: 1; }
	.val { grid-column: 3; text-align: right; white-space: nowrap; }
	.track { grid-area: 1 / 2 / 4 / 3; min-width: 0; align-self: start; }
	.exp { grid-column: 2; height: 14px; border-left: 1px solid var(--rule2); }
	.exp i { display: block; height: 100%; min-width: 1px; }
	.band { display: flex; gap: 2px; height: 30px; margin-top: 6px; }
	.band span { flex-basis: 0; min-width: 0; }
	.parts { list-style: none; display: flex; justify-content: space-between; margin: 6px 0 0; padding: 0; font-size: 15px; line-height: 1.5; color: var(--ink2); white-space: nowrap; }
	.win { color: var(--ink); font-weight: 650; }
</style>
