<script lang="ts">
	import { Sim, Plot, Handle, Bars, Chart, Player, Slider, Choice, Btn, Formula, M, Runner, tex, itex, fmt, int, pct, alpha, arrow, paintField, rgba, text, type Scale } from '#kit';
	import { SHAPES } from '../../worlds/dots/shapes';
	import { FRAME, cloud, specks } from '../../worlds/dots/paint';
	import { Contest, GAP, N, ROUNDS, TIMES, around, ask, covered, groups, settled } from './algo';
	import { desk } from './kernel';

	let shape = $state<'ring' | 'heart'>('ring');
	const FIRST = 64;
	let seed = FIRST;
	let pick = $state<number>(1);
	let contest = $state.raw(new Contest(SHAPES.ring, FIRST));
	/** 네 겨루기가 모두 마친 판 */
	let ready = $state(0);
	/** 손잡이의 자리. 아직 계산하지 않은 판이면 계산한 데까지 보이고, 계산되는 대로 따라간다 */
	let time = $state(0);
	let probe = $state.raw({ x: Math.SQRT2, y: Math.SQRT2 });
	const RADIUS = 0.5;

	const t = $derived(Math.min(time, ready));
	const at = $derived(TIMES.indexOf(pick as 1));
	const views = $derived(TIMES.map((_, i) => contest.at(i, t)));
	const view = $derived(views[at]);
	const full = $derived(views.map((v) => (shape === 'ring' ? groups(v.made) : covered(v.made))));
	const good = $derived(shape === 'ring' ? full[at] >= 7 : full[at] >= 0.8);
	const bad = $derived(shape === 'ring' ? full[at] <= 3 : full[at] < 0.4);
	/** 여덟 무리 어디에도 들지 못한 점의 수 */
	const off = $derived(N - settled(SHAPES.ring, view.made));
	/** 가려내는 쪽이 진짜 점을 만든 점보다 얼마나 더 진짜로 보나 */
	const edge = $derived(view.real - view.fake);
	const answer = $derived(ask(view.judge, probe.x, probe.y));
	const inside = $derived([around(contest.real, probe.x, probe.y, RADIUS), around(view.made, probe.x, probe.y, RADIUS)]);
	const past = $derived(contest.notes[at].slice(0, Math.floor(t / GAP) + 1));

	const warm = () => { const more = contest.advance(); ready = contest.ready; return more; };
	const run = new Runner({
		rate: 60,
		step() { warm(); if (ready < time + 20) warm(); time = Math.min(ready, time + 2.5); return time < ROUNDS; },
		reset() { time = 0; }
	});
	function seek() { run.pause(); run.count = 1; run.done = time >= ROUNDS; }
	/** 처음부터 겨루기. 모양이나 씨앗이 다르면 네 쪽 모두 새로 시작한다 */
	function go(k: number, s = shape, sd = seed) { if (s !== contest.shape.key || sd !== contest.seed) { shape = s; seed = sd; contest = new Contest(SHAPES[s], sd); ready = 0; } pick = k; run.restart(); }
	function end(k: number) { go(k, 'ring', FIRST); time = ROUNDS; seek(); }
	/* 되감거나 건너뛸 수 있도록 쉬는 틈에 미리 배워 둔다 */
	$effect(() => {
		void contest; let id: ReturnType<typeof setTimeout>;
		const work = () => {
			if (run.playing) { id = setTimeout(work, 200); return; }
			const from = performance.now(); let more = true;
			while (more && performance.now() - from < 7) more = warm();
			if (more) id = setTimeout(work, 4);
		};
		id = setTimeout(work, 400);
		return () => clearTimeout(id);
	});

	function big(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = s.r - s.l, h = s.b - s.t, step = Math.max(7, Math.sqrt((w * h) / 3600)), nx = Math.ceil(w / step), ny = Math.ceil(h / step), xy = new Float32Array(2 * nx * ny);
		for (let j = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++) { xy[q++] = s.ix(s.l + (i + 0.5) * step); xy[q++] = s.iy(s.t + (j + 0.5) * step); }
		/* paintField 도 같은 차례로 칸을 묻는다 */
		const p = desk().see(view.judge, xy), yes = rgba(c.good, 1), no = rgba(c.model, 1); let n = 0;
		paintField(g, s, () => { const v = 2 * p[n++] - 1, a = v > 0 ? yes : no; return [a[0], a[1], a[2], Math.abs(v) ** 0.6 * (v > 0 ? 100 : 84)]; }, step, true);
		cloud(g, s, contest.real, c.good, 3.2, c.paper); cloud(g, s, view.made, c.model, 3.2, c.paper);
		const x = s.x(probe.x), y = s.y(probe.y), R = RADIUS * s.ux, [u, v] = answer.push, far = Math.hypot(u, v), long = Math.min(64, 14 + 44 * far ** 0.6), left = x + R + 74 > s.r;
		g.lineWidth = 2; g.strokeStyle = c.hand; g.beginPath(); g.arc(x, y, R, 0, 7); g.stroke();
		if (far > 0.04) arrow(g, x + (u / far) * 10, y - (v / far) * 10, x + (u / far) * (10 + long), y - (v / far) * (10 + long), c.ink, 2.5, 9);
		text(g, `진짜 ${pct(answer.p, 0)}`, left ? x - R - 6 : x + R + 6, y, c.ink, { size: 14, weight: 650, align: left ? 'right' : 'left', halo: c.paper });
	}
	const small = (g: CanvasRenderingContext2D, s: Scale, i: number) => { specks(g, s, contest.real, alpha(s.c.good, 0.45)); specks(g, s, views[i].made, s.c.model); };
	let wide = $state(0);
	const narrow = $derived(wide > 0 && wide < 560);
	const tell = (i: number) => (shape === 'ring' ? `${full[i]}무리` : pct(full[i], 0));
</script>

<Sim
	legend={[{ tone: 'good', text: '진짜 점' }, { tone: 'model', text: '만든 점' }, { tone: 'good', text: '진짜라고 보는 곳', mark: 'area' }, { tone: 'model', text: '만든 것이라고 보는 곳', mark: 'area' }, { tone: 'hand', text: '물어볼 자리 (끌어서 옮기기)', mark: 'ring' }]}
	predict={{
		ask: '가려내는 쪽이 한 번 배우는 동안 만드는 쪽이 열 번씩 배우면 어떻게 될까요?',
		options: ['여덟 무리가 열 배 빨리 나온다', '똑같이 여덟 무리가 나온다', '점이 모두 한곳에 몰린다'],
		answer: 2,
		because: '만드는 쪽은 점마다 ‘지금 가장 진짜 같다고 봐 주는 곳’으로 옮깁니다. 골고루 퍼지라고 시키는 이는 없습니다. 가려내는 쪽이 눈치채기 전에 열 번을 움직이니 모두 같은 곳으로 몰립니다.',
		check: '끝까지 재생하고 ‘1번’ 칸과 ‘10번’ 칸을 견주어 보세요.'
	}}
	tries={[
		{ title: '만드는 쪽만 10번씩 배우게 하기', look: '파란 점 400개가 한 덩어리로 몰려다닙니다. 바탕이 초록인 쪽, 곧 가려내는 쪽이 진짜 같다고 보는 쪽으로 갔다가 그 자리가 파래지면 또 옮깁니다.', run: () => go(10, 'ring', FIRST) },
		{ title: '다 배운 뒤의 ‘반반’ 보기', look: '한 번씩 번갈아 배운 쪽은 여덟 무리를 모두 채웠고, 가려내는 쪽의 답은 거의 반반입니다. 손잡이를 0판으로 끌면 거기서도 반반입니다. 끝의 반반은 서로 닮아서, 처음의 반반은 아무렇게나 답해서 나옵니다. 무리 사이에 점이 남는 것은 만드는 쪽이 잡음 구름을 늘이고 구부릴 뿐 끊지 못하기 때문입니다.', run: () => end(1) },
		{ title: '처음 조건을 바꿔 다시 겨루기', look: '첫 가중치와 뽑는 점을 모두 새로 했습니다. 이렇게 100번 겨루게 해 보니 여덟 무리를 모두 채운 것(무리마다 점 12개 이상)이 1번 칸은 96번, 2번 칸은 84번, 5번 칸은 20번, 10번 칸은 2번이었습니다.', run: () => go(pick, 'ring', seed + 1) },
		{ title: '하트로 바꾸기', look: '한 번씩 번갈아 배우면 파란 점이 하트를 따라 늘어섭니다. 10번 칸은 하트에서도 한곳에 뭉쳐 돌아다닙니다.', run: () => go(1, 'heart', FIRST) }
	]}
	pre="처음 조건을 바꿔 100번 되풀이해 센 횟수"
>
	{#snippet intro()}
		<p>여기서는 점 하나가 그림 한 장입니다. 사진은 숫자 수십만 개지만 이 점은 가로와 세로, 두 개뿐입니다. 만드는 쪽은 진짜 점을 보지 못하고, 가려내는 쪽의 답만 듣고 점을 그럴듯한 자리로 옮깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="show" bind:clientWidth={wide}>
			<div>
				<p class="cap"><b>만드는 쪽이 {pick}번씩 배울 때</b> {t === 0 ? '시작 전' : `${int(t)}판째`}</p>
				<Plot {...FRAME} square axes={false} maxHeight={narrow ? 250 : 400} label="진짜 점 400개와 만든 점 400개. 바탕색은 가려내는 쪽의 답" draw={big}>
					{#snippet children(s)}
						<Handle {s} x={probe.x} y={probe.y} label="물어볼 자리" bx={[-3.3, 3.3]} by={[-2.5, 2.5]} onmove={(p) => (probe = p)} />
					{/snippet}
				</Plot>
			</div>
			<div>
				<p class="cap"><b>만드는 쪽은 한 판에 몇 번 배울까</b> 눌러서 고르기</p>
				<div class="grid">
					{#each TIMES as k, i (k)}
						<button type="button" class={{ on: pick === k }} aria-pressed={pick === k} onclick={() => (pick = k)}>
							<Plot {...FRAME} square axes={false} maxHeight={narrow ? 84 : 116} label="만드는 쪽이 한 판에 {k}번 배울 때의 점들" draw={(g, s) => small(g, s, i)} />
							<span class="n">{k}번</span><span class="num">{t === 0 ? '' : tell(i)}</span>
						</button>
					{/each}
				</div>
				<p class="cap ans"><b>가려내는 쪽의 답</b> 진짜라고 본 정도</p>
				<Bars label="가려내는 쪽이 진짜라고 본 정도의 평균" labelWidth="4.4em" max={1} f={(v) => pct(v, 0)} items={[{ label: '진짜 점에', value: view.real, tone: 'good' }, { label: '만든 점에', value: view.fake, tone: 'model' }]} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="겨루기" step={false} always />
		<Slider label="겨룬 판 수" bind:value={time} min={0} max={ROUNDS} step={GAP} f={(v) => `${int(Math.min(v, ready))}판`} onchange={seek} />
		<Choice label="진짜 점의 모양" bind:value={shape} options={[{ value: 'ring', label: '여덟 무리' }, { value: 'heart', label: '하트' }]} hideLabel onchange={() => { contest = new Contest(SHAPES[shape], seed); ready = 0; run.reset(); }} />
		<Btn onclick={() => go(pick, shape, seed + 1)}>처음 조건 바꾸기</Btn>
	{/snippet}

	{#snippet now()}
		{#if t === 0}
			<p>아직 아무것도 배우지 않았습니다. 만드는 쪽이 낸 점 400개는 아무렇게나 늘어서 있고, 가려내는 쪽은 진짜 점에 <b class="num">{pct(view.real, 0)}</b>, 만든 점에 <b class="num">{pct(view.fake, 0)}</b>로 {Math.abs(edge) < 0.06 ? '거의 똑같이' : '되는대로'} 답합니다.</p>
		{:else}
			<p>{t < ROUNDS ? `${int(t)}판째입니다.` : `${int(ROUNDS)}판을 모두 겨루었습니다.`} {pick}번씩 배운 만드는 쪽의 점은 {#if shape === 'ring'}{#if full[at] === 0}어느 무리도 채우지 못했습니다.{:else if full[at] === 8}여덟 무리를 모두 채웠습니다.{:else}여덟 무리 가운데 <b class="num">{full[at]}</b>개를 채웠습니다.{/if} {#if off === N}점 {N}개가 모두 무리 밖에 있습니다.{:else if off === 0}무리 밖에 있는 점은 없습니다.{:else}{N}개 가운데 <b class="num">{off}</b>개는 무리 밖에 있습니다.{/if}{:else}하트 테두리의 <b class="num">{pct(full[at], 0)}</b>에 앉아 있습니다.{/if}</p>
			<p>가려내는 쪽이 진짜라고 본 정도는 진짜 점에 <b class="num">{pct(view.real, 0)}</b>, 만든 점에 <b class="num">{pct(view.fake, 0)}</b>입니다. {edge > 0.2 ? '꽤 잘 가려냅니다.' : edge > 0.12 ? '조금은 가려냅니다.' : edge < -0.05 ? '만든 점을 오히려 더 진짜 같다고 봅니다.' : good ? '가려내는 쪽은 둘을 거의 구별하지 못합니다.' : bad ? '숫자는 반반에 가깝지만, 그림은 진짜와 딴판입니다.' : '숫자는 반반에 가깝지만, 아직 비어 있는 곳이 있습니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>만드는 쪽(생성자)은 잡음, 곧 아무렇게나 뽑은 숫자 두 개를 받아 점 하나를 냅니다. 가려내는 쪽(판별자)은 점을 보고 진짜일 확률을 답합니다. 둘 다 작은 신경망입니다.</p>
		<p>한 판에 가려내는 쪽이 먼저 배웁니다. 진짜 점에는 1, 만든 점에는 0이라고 답하도록 고칩니다. 그다음 만드는 쪽이 배웁니다. 자기가 낸 점을 바탕이 더 초록인 쪽으로 옮기도록 고칩니다. 주황 자리의 화살표가 그 방향입니다.</p>
		<p>만드는 쪽은 점마다 따로 옮길 뿐, 다른 점이 어디로 가는지는 따지지 않습니다. 가려내는 쪽이 따라오기 전에 여러 번 배우면 점들이 그때 가장 초록인 곳으로 다 같이 몰립니다. 이 일을 <b>모드 붕괴</b>라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`D^{*}(x)=\frac{\good{p_{\text{진짜}}(x)}}{\good{p_{\text{진짜}}(x)}+\model{p_{\text{만든 것}}(x)}}\approx\frac{\good{\live{a}{0}}}{\good{\live{a2}{0}}+\model{\live{b}{0}}}=\live{d}{\text{–}}`} live={{ a: String(inside[0]), a2: String(inside[0]), b: String(inside[1]), d: inside[0] + inside[1] ? fmt(inside[0] / (inside[0] + inside[1])) : '–' }} say="가장 좋은 답은, 그 자리에 진짜 점이 빽빽한 정도를 진짜 점과 만든 점이 빽빽한 정도의 합으로 나눈 값">
			가려내는 쪽이 낼 수 있는 가장 좋은 답입니다. 주황 동그라미 안의 <span class="k-good">진짜 점</span>과 <span class="k-model">만든 점</span>을 세어 넣었습니다. 지금 가려내는 쪽은 이 자리에 <b class="num">{fmt(answer.p)}</b>이라고 답합니다. 두 점이 똑같이 빽빽하면 답은 0.5, 곧 반반입니다.
		</Formula>
		<Formula html={tex`V=\overline{\ln D(\good{x})}+\overline{\ln\bigl(1-D(\model{G(z)})\bigr)}=\live{v}{-1.39}`} live={{ v: fmt(view.value) }} say="V는 진짜 점에 한 답의 로그를 평균한 값에, 만든 점에 한 답을 1에서 빼고 로그를 평균한 값을 더한 것">
			<M t={itex`\good{x}`} />는 진짜 점, <M t={itex`\model{G(z)}`} />는 잡음 <M t={itex`z`} />로 만든 점이고, 윗줄은 평균입니다. 가려내는 쪽 <M t={itex`D`} />는 <M t={itex`V`} />를 키우려 하고 만드는 쪽 <M t={itex`G`} />는 줄이려 해서, 이 겨루기를 <M t={itex`\min_{G}\max_{D}V`} say="G는 줄이고 D는 키우는 V" />라고 적습니다. 다 맞히면 0, 모두 반반이라고 답하면 −1.39입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="겨루는 동안 가려내는 쪽이 진짜라고 본 정도" x={[0, ROUNDS]} y={[0, 100]} xlabel="겨룬 판 수" ylabel="진짜라고 본 정도 (%)" series={[{ name: '진짜 점에', data: past.map((f, i) => [i * GAP, 100 * f.real] as const), tone: 'good' }, { name: '만든 점에', data: past.map((f, i) => [i * GAP, 100 * f.fake] as const), tone: 'model' }]} hline={{ at: 50, text: '반반' }} />
	{/snippet}

	{#snippet limit()}
		<p>겨루는 동안 나오는 숫자만 보아서는 잘 되고 있는지 알 수 없습니다. 반반이라는 답은 다 배웠을 때도, 아무것도 배우지 않았을 때도, 한곳에 몰렸을 때도 나옵니다. 만든 그림을 직접 보거나 따로 재어 보아야 합니다.</p>
		<p>만드는 쪽은 둘째 식 그대로 배우지 않고 <M t={itex`\ln D(\model{G(z)})`} />를 키우는 쪽으로 배웁니다. 가는 쪽은 같습니다. 식 그대로면 가려내는 쪽이 잘 가려낼수록 고칠 힘이 0에 가까워져 잘 배우지 못합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2014년 6월 이언 굿펠로와 요슈아 벤지오 등 여덟 사람이 발표했습니다. 이전 생성 모델에 필요하던 마르코프 연쇄 같은 복잡한 계산 없이 역전파만으로 학습시키려고 두 신경망을 겨루게 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.show { display: grid; gap: 14px 22px; }
	@media (min-width: 760px) { .show { grid-template-columns: minmax(0, 1.72fr) minmax(0, 1fr); } }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 1.4em; }
	.cap b { color: var(--ink); margin-right: 4px; }
	.ans { margin: 10px 0 0; }
	.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
	@media (min-width: 760px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; } }
	.grid button { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: baseline; padding: 2px 2px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; cursor: pointer; }
	.grid button > :global(:first-child) { grid-column: 1 / 3; min-width: 0; }
	.grid button:hover { border-color: var(--ink3); }
	.grid button.on { border-color: var(--hand); }
	.n { padding-left: 5px; font-weight: 650; }
	.grid .num { padding-right: 5px; color: var(--ink2); }
</style>
