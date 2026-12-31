<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Choice, Toggle, Formula, M, Runner, tex, itex, rng, clamp, fmt, int, alpha, mark, paintField, rgba, type Scale } from '#kit';
	import { SHAPES, draw as pick, noise, type Dots } from '../../worlds/dots/shapes';
	import { FRAME, cloud, specks } from '../../worlds/dots/paint';
	import { CELL, Flow, TURNS, apart, area, cellOf, inside, learning, paper, rim, share, strays, type Goal } from './algo';

	let goal = $state<Goal>('moon');
	let many = $state(false);
	/** 마친 변환의 수. 소수면 변환하는 도중 */
	let time = $state(0);
	/** 되감는 길인가. 그렇다면 다 휜 자리에서 거꾸로 셈한다 */
	let back = $state(false);
	/** 이 모양을 끝까지 휘어 보았나. 그 뒤로는 어디에도 앉지 못한 점을 가려 칠한다 */
	let seen = $state(false);
	/** 고른 점의 처음 자리 */
	let me = $state.raw({ x: 0.75, y: 0.35 });
	let aim = TURNS, wait = 0, last = 0, bounce = false, glide = 0;

	const made: Partial<Record<Goal, Flow>> = {};
	const flow = $derived((made[goal] ??= new Flow(goal)));
	const start = $derived(noise(many ? 4000 : 400, 3));
	const end = $derived(flow.move(start, 0, TURNS));
	const here = $derived(back ? flow.move(end, TURNS, time) : flow.move(start, 0, time));
	const stray = $derived(strays(goal, end));
	const stages = $derived.by(() => { const p = noise(400, 3); return Array.from({ length: TURNS + 1 }, (_, i) => flow.move(p, 0, i)); });
	const real = $derived(pick(SHAPES[goal], 400, rng(11), true));

	const cell = $derived(cellOf(me.x, me.y));
	const edge = $derived(rim(...cell));
	const bent = $derived(flow.move(edge, 0, time));
	const wider = $derived(area(bent) / (CELL * CELL));
	const held = $derived(inside(start, ...cell));
	const before = $derived(share(...cell) / (CELL * CELL));
	const mate = $derived(flow.move([me.x, me.y], 0, time));
	/** 하고 있거나 막 마친 변환 */
	const turn = $derived(Math.ceil(time));
	const [moved, kept] = $derived(turn % 2 ? ['세로', '가로'] : ['가로', '세로']);

	const run = new Runner({
		rate: 60,
		step() {
			if (wait > 0) { if (--wait === 0) aim = 0; return true; }
			if (glide > 0) { me = between(1.55 - 0.65 * Math.cos((Math.PI * glide) / 100)); if (++glide <= 400) return true; glide = 0; return false; }
			const gap = aim - time, v = gap < 0 ? 1 / 32 : 1 / 48;
			if (gap) back = gap < 0;
			last = time = Math.abs(gap) > v ? time + Math.sign(gap) * v : aim;
			if (time !== aim) return true;
			if (time === TURNS) { seen = true; if (!bounce) return false; bounce = false; wait = 50; return true; }
			/* 도중에 멈춘 것이라 다시 누르면 끝까지 간다 */
			aim = TURNS; run.pause(); if (time === 0) run.count = -1;
			return true;
		},
		reset() { still(); if (time > 0) { aim = 0; run.play(); } }
	});
	function still() { wait = glide = 0; bounce = false; }
	function to(i: number) { still(); aim = i; run.done = false; run.count = 1; run.play(); }
	function seek() { run.pause(); if (time !== last) back = time < last; last = time; still(); aim = TURNS; run.count = time > 0 ? 1 : 0; run.done = time === TURNS; if (run.done) seen = true; }
	/** 처음 모습에서 새로 휜다 */
	function begin(g: Goal, n: boolean, turnBack = false) { run.pause(); goal = g; many = n; last = time = 0; back = seen = false; to(TURNS); bounce = turnBack; }
	/** 둘로 갈라지는 자리에서, 오른쪽 짝의 가로 자리가 x 가 되는 곳. 위아래로 0.1 안에서 두 초승달의 끝이 모두 나온다 */
	function between(x: number) { let a = 0.3, b = 0.4; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (flow.move([0.75, m], 0, TURNS)[0] > x) a = m; else b = m; } return { x: 0.75, y: a }; }
	/** 다 휜 두 초승달에서, 갈라지는 자리의 점을 아주 조금씩 움직인다 */
	function sway() { run.pause(); goal = 'moons'; many = seen = true; back = false; last = time = aim = TURNS; still(); glide = 1; run.done = false; run.count = 1; run.play(); }
	function take(p: { x: number; y: number }) { if (glide) { still(); run.pause(); run.done = time === TURNS; } me = hold(p.x, p.y); }
	const hold = (x: number, y: number) => ({ x: clamp(x, -3.3, 3.3), y: clamp(y, -2.5, 2.5) });
	const pull = (p: { x: number; y: number }) => { const z = flow.move([p.x, p.y], time, 0); take({ x: z[0], y: z[1] }); };

	const lines = paper(3.6, 3);
	const route = (g: CanvasRenderingContext2D, s: Scale, p: Dots) => { for (let i = 0; i < p.length; i += 2) { if (i) g.lineTo(s.x(p[i]), s.y(p[i + 1])); else g.moveTo(s.x(p[0]), s.y(p[1])); } };
	/** 변환을 m 번 마친 모눈과 점 */
	function sheet(g: CanvasRenderingContext2D, s: Scale, m: number, p: Dots, box: Dots) {
		const c = s.c, w = s.r - s.l, h = s.b - s.t, step = 4, nx = Math.ceil(w / step), ny = Math.ceil(h / step), xy = new Float64Array(2 * nx * ny), small = s.w < 260;
		for (let j = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++) { xy[q++] = s.ix(s.l + (i + 0.5) * step); xy[q++] = s.iy(s.t + (j + 0.5) * step); }
		/* paintField 도 같은 차례로 칸을 묻는다 */
		const d = flow.density(xy, m), blue = rgba(c.model, 1); let n = 0;
		paintField(g, s, () => [blue[0], blue[1], blue[2], 105 * Math.min(1, d[n++] / 0.4) ** 0.6], step, true);
		g.lineWidth = 1; g.lineJoin = 'round'; g.strokeStyle = alpha(c.ink, 0.3); g.beginPath(); for (const l of lines) route(g, s, flow.move(l, 0, m)); g.stroke();
		g.beginPath(); route(g, s, box); g.closePath(); g.fillStyle = alpha(c.hand, 0.22); g.fill();
		if (p.length > 1000) specks(g, s, p, alpha(c.model, 0.75)); else cloud(g, s, p, c.model, small ? 1.9 : 3, small ? undefined : c.paper);
		if (seen) for (const i of stray) mark(g, s.x(p[2 * i]), s.y(p[2 * i + 1]), small ? 2.6 : 3.6, c.err, c.paper);
		g.beginPath(); route(g, s, box); g.closePath(); g.lineWidth = 2; g.strokeStyle = c.hand; g.stroke();
	}

	const count = $derived(start.length / 2);
	const digits = $derived(Math.max(0, Math.floor(-Math.log10(apart(here, start) || 1e-16))));
	/* 화면에 적은 넓이로 나누어, 읽는 이가 셈해 보아도 맞게 한다 */
	const size = $derived(fmt(wider, wider >= 0.1 ? 2 : wider >= 0.01 ? 3 : 4));
	const dense = $derived(1 / Number(size));
	const thick = $derived(fmt(before, before >= 0.1 ? 3 : before >= 0.01 ? 4 : 5));
	/* 하고 있거나 막 마친 변환에서 고른 점이 겪는 일. 시작 전이면 첫 변환을 미리 보인다 */
	const one = $derived.by(() => { const i = Math.max(1, turn) - 1, p = flow.move([me.x, me.y], 0, i), u = p[i % 2], v = p[1 - (i % 2)], [s, t] = flow.ask(i, u); return { i: i + 1, v, grow: Math.exp(s), push: t, to: v * Math.exp(s) + t }; });
	const par = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v));
</script>

<Sim
	legend={[{ tone: 'model', text: '모델이 옮기는 점' }, { tone: 'model', text: '점이 나올 확률이 높은 곳', mark: 'area' }, { tone: 'hand', text: '고른 점과 그 모눈 칸 (끌어서 옮기기)' }, ...(seen && stray.length ? [{ tone: 'err' as const, text: '초승달에 앉지 못한 점' }] : []), { tone: 'good', text: '진짜 점' }]}
	predict={{
		ask: '서로 떨어진 초승달 둘을 만들게 하면, 둘 사이는 어떻게 될까요?',
		options: ['오래 배우면 깨끗이 비워진다', '아무리 배워도 점이 조금 남는다', '초승달 하나만 나온다'],
		answer: 1,
		because: '찢지 않고 늘이기만 하니 두 초승달은 모눈으로 끝까지 이어져 있습니다. 배울수록 그 사이가 실처럼 가늘어지지만 끊어지지는 않습니다.',
		check: '‘초승달 둘’을 고르고 끝까지 휘어 보세요. 자홍색이 어느 쪽에도 앉지 못한 점입니다.'
	}}
	change={{ from: 'gan', text: '겨루는 상대가 없습니다. 진짜 점이 나올 확률을 바로 계산해, 그 확률이 커지도록 배웁니다.' }}
	tries={[
		{ title: '끝까지 휘었다가 되감기', look: '점들이 초승달이 되었다가 저마다 제자리로 돌아옵니다. 되감을 때는 다 휜 뒤의 자리만 가지고 거꾸로 계산했습니다.', run: () => { me = { x: 0.75, y: 0.35 }; begin('moon', false, true); } },
		{ title: '듬성한 가장자리 칸 붙잡기', look: '점 4개가 든 칸이 넓이 0.042배로 눌려 스무 배 넘게 빽빽해집니다. 왼쪽 그림에서 점을 한가운데 칸으로 끌면 세 배 안팎에 그칩니다. 듬성한 곳을 더 세게 눌러 초승달 안을 고르게 채웁니다.', run: () => { me = { x: 0.9, y: 2.1 }; begin('moon', false); } },
		{ title: '떨어진 초승달 둘 만들기', look: '고른 칸이 두 초승달에 걸쳐 실처럼 늘어났습니다. 자홍색 점은 어느 초승달에도 앉지 못했습니다. 처음 그림을 보면 자홍색 점 대부분이 왼쪽 아래에서 오른쪽 위로 한 줄로 서 있습니다. 둥근 점구름이 둘로 갈라지는 자리입니다.', run: () => { me = { x: 0.75, y: 0.348 }; begin('moons', true); } },
		{ title: '갈라지는 자리에서 조금 움직이기', look: '왼쪽의 고른 점은 거의 제자리인데 오른쪽 짝은 두 초승달을 오갑니다. 처음에 바로 곁에 있던 점들이 서로 다른 초승달로 갈라지니, 그 틈에 있던 점은 실 위에 남습니다.', run: sway }
	]}
	pre="변환을 정하는 신경망의 가중치, 식 옆의 그래프"
>
	{#snippet intro()}
		<p>여기서는 점 하나가 그림 한 장입니다. 둥글게 모인 점 400개를 모눈을 그은 반죽에 올리고, 반죽째 늘이고 구부려 초승달 모양으로 옮깁니다. 찢거나 접어 겹치지는 않습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pair">
			<div>
				<p class="cap"><b>처음</b> <span>고른 칸에 점 {held}개</span></p>
				<Plot {...FRAME} square axes={false} maxHeight={320} label="반듯한 모눈 위에 둥글게 모인 점 {int(count)}개" draw={(g, s) => sheet(g, s, 0, start, edge)} onpress={take} cursor="pointer">
					{#snippet children(s)}<Handle {s} x={me.x} y={me.y} r={s.w < 260 ? 5 : 6} label="고른 점의 처음 자리" bx={[-3.3, 3.3]} by={[-2.5, 2.5]} onmove={take} />{/snippet}
				</Plot>
			</div>
			<div>
				<p class="cap"><b>{time === 0 ? (back ? '되감은 뒤' : '아직 그대로') : time === turn ? `${time}번 변환한 뒤` : `${turn}번째 변환`}</b> <span>{time === 0 ? '두 그림이 같습니다' : time === turn ? `점 ${held}개 그대로, 넓이 ${size}배` : `${moved}로만 ${back ? '되돌리는' : '늘이고 미는'} 중`}</span></p>
				<Plot {...FRAME} square axes={false} maxHeight={320} label="변환을 {fmt(time, 1)}번 마친 모눈과 점들" draw={(g, s) => sheet(g, s, time, here, bent)} onpress={pull} cursor="pointer">
					{#snippet children(s)}<Handle {s} x={mate[0]} y={mate[1]} r={s.w < 260 ? 5 : 6} label="고른 점이 옮겨 간 자리" onmove={pull} />{/snippet}
				</Plot>
			</div>
		</div>
		<div class="film">
			{#each stages as p, i (i)}
				<button type="button" class={{ on: Math.abs(time - i) < 0.5 }} onclick={() => to(i)}>
					<Plot {...FRAME} square axes={false} maxHeight={52} label="변환을 {i}번 마친 점들" draw={(g, s) => specks(g, s, p, s.c.model)} />
					<span>{i || '처음'}</span>
				</button>
			{/each}
			<div class="real">
				<Plot {...FRAME} square axes={false} maxHeight={52} label="만들고 싶은 모양에서 뽑은 진짜 점" draw={(g, s) => specks(g, s, real, s.c.good)} />
				<span>진짜</span>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="휘기" step={false} reset="되감기" />
		<Slider label="마친 변환" bind:value={time} min={0} max={TURNS} step={0.02} f={(v) => (Number.isInteger(v) ? `${v}번` : `${Math.ceil(v)}번째 하는 중`)} onchange={seek} />
		<Choice label="만들 모양" value={goal} options={[{ value: 'moon', label: '초승달 하나' }, { value: 'moons', label: '초승달 둘' }]} hideLabel onchange={(v: Goal) => begin(v, v === 'moons')} />
		<Toggle label="점 4,000개" bind:checked={many} />
	{/snippet}

	{#snippet now()}
		{#if time === 0 && !back}
			<p>둥글게 모인 점 {int(count)}개가 반듯한 모눈 위에 있습니다. 고른 칸에는 점이 <b class="num">{held}</b>개 들어 있습니다.</p>
		{:else if time === 0}
			<p>다 휜 자리에서 거꾸로 계산해 돌아왔습니다. 점 {int(count)}개가 모두 처음 자리와 소수점 아래 <b class="num">{digits}</b>자리까지 같습니다.</p>
		{:else}
			<p>{turn}번째 변환{time === turn ? '까지 마쳤습니다' : back ? '을 되돌리는 중입니다' : '을 하는 중입니다'}. {time < TURNS ? `점마다 ${kept} 자리는 그대로 두고 ${moved}로만 ${back ? '되돌립니다' : '늘이고 밉니다'}.` : goal === 'moon' ? `점 ${int(count - stray.length)}개가 초승달 위에 앉았습니다.` : !stray.length ? `점 ${int(count)}개는 모두 앉았습니다. 점을 4,000개로 늘리면 앉지 못한 점이 보입니다.` : `점 ${int(count)}개 가운데 ${stray.length}개는 어느 초승달에도 앉지 못했습니다.`}</p>
			<p>고른 칸은 넓이가 처음의 <b class="num">{size}</b>배가 되었습니다. {held === 0 ? '지금은 점이 없는 칸입니다.' : `안에 든 점은 ${held}개 그대로라서 ${dense >= 1 ? `${fmt(dense, 1)}배 빽빽해졌습니다` : `${fmt(wider, 1)}배 듬성해졌습니다`}.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>변환 한 번은 점의 가로 자리를 그대로 두고, 그 자리에 맞추어 세로로 늘이고 밉니다. 얼마나 늘이고 밀지는 작은 신경망이 정합니다. 다음 번에는 가로와 세로가 역할을 바꿉니다.</p>
		<p>그대로 둔 자리를 알고 있으니, 늘이고 민 양을 다시 계산해 거꾸로 되돌릴 수 있습니다. 배울 때는 이 길로 갑니다. 처음의 둥근 점구름은 정규분포라서, 어느 자리가 얼마나 빽빽한지 식으로 압니다. 진짜 점을 처음 자리로 되감아 그 점이 나올 확률을 계산하고, 확률이 커지도록 신경망을 고칩니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{p_X(x)}=\frac{p_Z(z)}{\left|\det J\right|}=\frac{\live{a}{0.12}}{\hand{\live{r}{1.00}}}=\model{\live{b}{0.12}}`} live={{ a: thick, r: size, b: fmt(Number(thick) / Number(size)) }} say="옮긴 자리의 확률 밀도는, 처음 자리의 확률 밀도를 넓이가 변한 배수로 나눈 값">
			처음 자리 <M t={itex`z`} />가 빽빽한 정도(확률 밀도)를 <span class="k-hand">넓이가 변한 배수</span> <M t={itex`|\det J|`} />로 나누면 옮긴 자리 <M t={itex`x`} />가 빽빽한 정도가 됩니다. 칸 안의 점은 늘지도 줄지도 않으니, 칸이 좁아진 만큼 빽빽해집니다. 숫자는 고른 칸의 평균입니다.
		</Formula>
		<Formula html={tex`v'=v\,\model{e^{s(u)}}+\model{t(u)}=\live{v}{0.00}\times\model{\live{e}{1.00}}+\model{\live{t}{0.00}}=\live{w}{0.00}`} live={{ v: fmt(one.v), e: fmt(one.grow), t: par(one.push), w: fmt(one.to) }} say="옮긴 자리는, 원래 자리에 늘이는 배수를 곱하고 미는 만큼을 더한 값">
			고른 점이 {one.i}번째 변환에서 겪는 일입니다. <M t={itex`v`} />는 옮기는 {one.i % 2 ? '세로' : '가로'} 자리, <M t={itex`u`} />는 그대로 두는 {one.i % 2 ? '가로' : '세로'} 자리입니다. 늘이는 배수와 미는 만큼은 <M t={itex`u`} />만 보고 정합니다. 되감을 때는 미는 만큼을 빼고 배수로 나눕니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="배운 횟수에 따라 초승달에 앉지 못한 점의 비율" x={[0, 20000]} y={[0, 0.6]} xlabel="배운 횟수" ylabel="앉지 못한 점 (%)" series={[{ name: '초승달 하나', data: learning('moon'), tone: 'model' }, { name: '초승달 둘', data: learning('moons'), tone: 'err' }]} />
		<p class="cap2">초승달이 둘이면 2만 번을 배운 뒤에도 1,000개에 한두 개가 앉지 못합니다. 하나일 때는 1만 개에 한두 개입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>반죽을 찢을 수 없으니 떨어진 덩어리 사이에는 늘 실이 남습니다. 들어가는 숫자와 나오는 숫자의 개수도 같아야 합니다. 사진 한 장이 숫자 수십만 개라면 잡음도 수십만 개에서 시작해야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>바탕이 되는 생각은 2010년 타박과 반덴에인덴이 자료의 확률 분포를 알아내려고 쓴 논문에서 나왔습니다. 2014년 10월 딘, 크루거, 벤지오가 거꾸로 되돌리기 쉬운 신경망으로 이를 구현한 NICE를 발표했습니다. NICE는 자리마다 다르게 밀기만 했고, 여기서처럼 다르게 늘이기까지 하는 방법은 2016년 Real NVP에서 나왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 2.8em; }
	.cap b { color: var(--ink); }
	.cap span { display: block; }
	.film { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
	@media (min-width: 760px) {
		.pair { gap: 20px; }
		.cap { min-height: 1.4em; }
		.cap b { margin-right: 6px; }
		.cap span { display: inline; }
		.film { grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
	}
	.film > * { display: block; padding: 2px 2px 1px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink2); font-size: 13px; line-height: 1.35; text-align: center; min-width: 0; }
	.film button { cursor: pointer; }
	.film button:hover { border-color: var(--ink3); }
	.film button.on { border-color: var(--hand); color: var(--ink); font-weight: 650; }
	.film .real { border-style: dashed; }
	.cap2 { margin: 6px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
