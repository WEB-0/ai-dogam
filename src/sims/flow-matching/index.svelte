<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Formula, M, Runner, tex, itex, rng, fmt, alpha, arrow, mark, text, type Scale } from '#kit';
	import { SHAPES, draw, noise, onShape, type Dots } from '../../worlds/dots/shapes';
	import { clearing, field, walking, type Trip } from '../../worlds/dots/field';
	import { FRAME, chosen, cloud, specks, track } from '../../worlds/dots/paint';
	import { ON, detour, lines, turn, type P2 } from './algo';

	const N = 400, HEART = SHAPES.heart, start = noise(N, 3), real = draw(HEART, N, rng(11), true);
	/* 화살표를 놓는 자리 */
	const grid: Dots = new Float64Array(2 * 13 * 9);
	for (let i = 0; i < 117; i++) { grid[2 * i] = ((i % 13) - 6) * 0.57; grid[2 * i + 1] = (Math.floor(i / 13) - 4) * 0.59; }

	let steps = $state(10);
	let time = $state(0.7);
	const HOME: P2 = [2.4, -0.4];
	let from = $state.raw<P2>(HOME);
	let fan = $state(false);

	/* 걸음 수마다 한 번만 계산해 두고 다시 쓴다 */
	const memo = new Map<string, Trip>();
	const trip = (kind: 'flow' | 'noise', n: number) => { const k = kind + n; let t = memo.get(k); if (!t) memo.set(k, (t = kind === 'flow' ? walking('match-heart', start, n) : clearing('denoise-heart', start, n))); return t; };
	const k = $derived(Math.min(steps, Math.floor(time * steps + 1e-9))), part = $derived(time * steps - k);
	const flow = $derived(trip('flow', steps).between(k, part)), noisy = $derived(trip('noise', steps).between(k, part));
	const mine = $derived(Float64Array.of(from[0], from[1]));
	const wayF = $derived(walking('match-heart', mine, steps)), wayN = $derived(clearing('denoise-heart', mine, steps));
	const pts = (t: Trip, to = t.n) => { t.get(to); return t.at.slice(0, to + 1).map((p) => [p[0], p[1]] as P2); };
	const spot = (t: Trip): P2 => { const p = t.between(k, part); return [p[0], p[1]]; };
	const path = $derived(pts(wayF)), end = $derived(path[steps]), here = $derived(spot(wayF));
	const seen = $derived(k < steps ? field('match-heart', grid, k / steps) : null);
	const v = $derived(field('match-heart', Float64Array.of(...path[Math.min(k, steps - 1)]), Math.min(k, steps - 1) / steps));
	const on = $derived(time === 1 ? [onShape(HEART, flow), onShape(HEART, noisy)] : [0, 0]);
	const bend = $derived(detour(path)), bendN = $derived(time === 1 ? detour(pts(wayN)) : 1);
	const move = (i: number): P2 => [path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]];
	const turned = $derived(k < steps ? turn(move(0), move(k)) : 0);

	const run = new Runner({
		rate: 60,
		step() { time = Math.min(1, time + 1 / (steps === 1 ? 90 : 180)); return time < 1; },
		reset() { time = 0; }
	});
	function seek() { run.pause(); run.count = 1; run.done = time >= 1; }
	function go(n: number, at = 0) { steps = n; time = at; seek(); run.play(); }

	/* 걸음 수를 끌 때 바로 따라오도록, 쉬는 틈에 미리 조금씩 계산해 둔다 */
	$effect(() => {
		let id: ReturnType<typeof setTimeout>, n = 1;
		const work = () => { if (run.playing) { id = setTimeout(work, 300); return; } while (n <= 20 && trip('flow', n).full && trip('noise', n).full) n++; if (n > 20) return; const t = trip('flow', n).full ? trip('noise', n) : trip('flow', n); t.get(t.at.length); id = setTimeout(work, 8); };
		id = setTimeout(work, 700);
		return () => clearTimeout(id);
	});

	const at = $derived(Math.min(time, 0.985));
	const bundle = $derived(fan ? lines(HEART, here[0], here[1], at, 24) : []);
	/* 선들의 평균: 배울 때 이은 선처럼 지금 자리를 꿰뚫고 지나간다. 꼬리는 잡음 점들의 평균, 머리는 진짜 점들의 평균 */
	const middle = $derived.by((): [P2, P2] => { const w = field('match-heart', Float64Array.of(...here), at); return [[here[0] - at * w[0], here[1] - at * w[1]], [here[0] + (1 - at) * w[0], here[1] + (1 - at) * w[1]]]; });
	function big(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		if (time === 1) cloud(g, s, real, alpha(c.good, 0.28), 2.4);
		cloud(g, s, flow, alpha(c.model, fan ? 0.13 : seen ? 0.4 : 0.85), 2.8);
		if (fan) {
			for (const l of bundle) track(g, s, [l.from, l.to], alpha(c.ink3, 0.75), 1.2);
			for (const l of bundle) { mark(g, s.x(l.from[0]), s.y(l.from[1]), 2.6, c.ink3); mark(g, s.x(l.to[0]), s.y(l.to[1]), 4.5, c.good, c.paper); }
		} else if (seen) {
			for (let i = 0; i < grid.length; i += 2) { const u = seen[i], w = seen[i + 1], z = Math.min(0.2, 0.5 / Math.hypot(u, w)); arrow(g, s.x(grid[i]), s.y(grid[i + 1]), s.x(grid[i] + z * u), s.y(grid[i + 1] + z * w), alpha(c.model, 0.75), 1.5, 6); }
		}
		if (!fan) { g.setLineDash([2, 5]); track(g, s, [from, end], c.ink2, 1.5); g.setLineDash([]); }
		track(g, s, path, alpha(c.model, 0.35), 3);
		track(g, s, [...path.slice(0, k + 1), here], c.model, 3);
		if (steps <= 20) for (const p of path) mark(g, s.x(p[0]), s.y(p[1]), 3, c.paper, c.model);
		if (fan) {
			const [a, b] = middle, near = at < 0.35 ? b : a;
			arrow(g, s.x(a[0]), s.y(a[1]), s.x(b[0]), s.y(b[1]), c.model, 4, 13);
			text(g, '선들의 평균', s.x(near[0]), s.y(near[1]) + (at < 0.35 ? -15 : 16), c.ink, { size: 13, weight: 650, align: 'center', halo: c.paper });
		}
		if (time > 0) chosen(g, s, here[0], here[1], c.model, 5);
	}
	const little = (g: CanvasRenderingContext2D, s: Scale, p: Dots, w: Trip) => {
		specks(g, s, p, alpha(s.c.model, 0.8)); const q = spot(w);
		track(g, s, [...pts(w, k), q], s.c.ink, 1.5); chosen(g, s, q[0], q[1], s.c.model, 3.5);
	};
	let wide = $state(0);
	const narrow = $derived(wide > 0 && wide < 560);
	const pct = (x: number) => `${Math.round(x / 4)}%`;
</script>

<Sim
	legend={fan
		? [{ tone: 'hand', text: '출발 자리 (끌어서 옮기기)' }, { tone: 'ink3', text: '배울 때 이은 곧은 선', mark: 'line' }, { tone: 'good', text: '진짜 점' }, { tone: 'model', text: '모델이 배운 화살표', mark: 'line' }]
		: [{ tone: 'hand', text: '출발 자리 (끌어서 옮기기)' }, { tone: 'model', text: '화살표를 따라가는 점과 길' }, { tone: 'ink2', text: '출발과 도착을 곧게 이은 선', mark: 'dash' }, ...(time === 1 ? [{ tone: 'good' as const, text: '진짜 점' }] : [])]}
	predict={{
		ask: '배울 때 이어 준 길은 모두 곧은 선입니다. 그럼 한 걸음에 끝까지 가도 하트가 나올까요?',
		options: ['나온다. 길이 곧으니 나눌 까닭이 없다', '조금 흐릿한 하트가 나온다', '나오지 않는다. 한가운데로 뭉친다'],
		answer: 2,
		because: '선 하나하나는 곧지만, 한 자리에는 방향이 다른 선이 수없이 지나갑니다. 모델이 배운 화살표는 그 방향들의 평균입니다. 출발할 때의 평균은 하트 한가운데를 가리킵니다.',
		check: '걸음 수를 1로 내려 보세요.'
	}}
	change={{ from: 'diffusion', text: '섞인 잡음을 맞히는 대신, 잡음 점과 진짜 점을 곧은 선으로 이어 놓고 점이 갈 방향을 맞히게 합니다.' }}
	tries={[
		{ title: '한 걸음에 가기', look: '출발할 때의 화살표는 모두 하트 한가운데를 가리킵니다. 그대로 따라간 점들은 한 덩어리로 뭉칩니다. 확산 모델도 마찬가지입니다.', run: () => { fan = false; go(1); } },
		{ title: '5걸음으로 견주기', look: '플로 매칭은 하트가 거의 다 나왔고, 확산 모델은 아직 속에 점이 많습니다. 확산 모델은 앞의 세 걸음을 가도 잡음의 세기가 0.90이나 남아 있습니다.', run: () => { fan = false; go(5); } },
		{ title: '지금 자리를 지나는 곧은 선 보기', look: '회색 선은 배울 때처럼 아무렇게나 짝지어 이은 선 가운데 지금 자리를 지나는 것들입니다. 출발할 때는 하트 곳곳으로 흩어지고, 그 평균인 파란 화살표는 한가운데를 가리킵니다. 시각을 끌면 선이 한쪽으로 좁혀지면서 화살표가 꺾입니다.', run: () => { fan = true; steps = 20; from = HOME; time = 0; seek(); } },
		{ title: '20걸음으로 넉넉히 가기', look: '두 방법 모두 하트가 나옵니다. 주황 고리의 점은 두 그림에서 거의 같은 자리에 앉습니다. 걸음이 넉넉하면 차이가 없습니다.', run: () => { fan = false; from = HOME; go(20); } }
	]}
	pre="점을 옮기는 두 신경망의 가중치, 식 옆의 그래프(점 4,000개로 잰 값)"
>
	{#snippet intro()}
		<p>확산 모델과 같은 점, 같은 하트입니다. 점 하나는 숫자 두 개짜리 작은 그림입니다. 이번 모델이 배운 것은 자리마다 놓인 화살표뿐이고, 점은 발밑의 화살표를 보고 한 걸음씩 따라갑니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="show" bind:clientWidth={wide}>
			<div>
				<p class="cap"><b>{time === 0 ? '출발' : time === 1 ? '도착' : steps === 1 ? '한 걸음에 가는 중' : `${steps}걸음 가운데 ${k + 1}번째`}</b> {fan ? '지금 자리를 지나는 곧은 선과 그 평균' : time === 1 ? '점들이 화살표만 따라왔습니다' : '지금 시각의 화살표'}</p>
				<Plot {...FRAME} square axes={false} aspect={1.38} maxHeight={narrow ? 262 : 410} label="자리마다 놓인 화살표와, 화살표를 따라가는 점들" draw={big}>
					{#snippet children(s)}
						<Handle {s} x={from[0]} y={from[1]} label="출발 자리" text={narrow ? undefined : '출발'} bx={[-3.2, 3.2]} by={[-2.5, 2.5]} onmove={(p) => (from = [p.x, p.y])} />
					{/snippet}
				</Plot>
			</div>
			<div class="pair">
				<div>
					<p class="cap"><b>플로 매칭</b> {steps}걸음{#if time === 1}<span class="num">{pct(on[0])}</span>{/if}</p>
					<Plot {...FRAME} square axes={false} maxHeight={narrow ? 128 : 178} label="플로 매칭으로 {steps}걸음에 옮기는 점들" draw={(g, s) => little(g, s, flow, wayF)} />
				</div>
				<div>
					<p class="cap"><b>확산 모델</b> {steps}걸음{#if time === 1}<span class="num">{pct(on[1])}</span>{/if}</p>
					<Plot {...FRAME} square axes={false} maxHeight={narrow ? 128 : 178} label="확산 모델로 {steps}번에 나누어 옮기는 점들" draw={(g, s) => little(g, s, noisy, wayN)} />
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="따라가기" step={false} reset="출발로" always />
		<Toggle label="곧은 선 보기" bind:checked={fan} />
		<Slider label="걸음 수" bind:value={steps} min={1} max={20} f={(n) => `${n}걸음`} onchange={() => (run.done = time >= 1)} />
		<Slider label="시각" bind:value={time} min={0} max={1} step={0.01} f={(t) => (t === 0 ? '0 (출발)' : t === 1 ? '1 (도착)' : fmt(t))} onchange={seek} />
	{/snippet}

	{#snippet now()}
		{#if time === 1}
			<p>{steps === 1 ? '한 걸음에' : `${steps}걸음에`} 도착했습니다. 하트 위에 앉은 점은 400개 가운데 플로 매칭 <b class="num">{on[0]}</b>개, 확산 모델 <b class="num">{on[1]}</b>개입니다.</p>
			<p>{steps === 1 ? '한 걸음이라 길은 곧지만, 닿은 곳은 하트 한가운데입니다.' : `주황 고리의 점이 간 길은 출발과 도착을 곧게 이은 선의 ${fmt(bend, 2)}배이고, 확산 모델에서는 ${fmt(bendN, 2)}배입니다.`}</p>
		{:else if time === 0}
			<p>출발할 때는 화살표가 모두 하트 한가운데를 가리킵니다. 어느 진짜 점으로 갈지 모르니 평균을 답한 것입니다.</p>
			<p>{fan ? '회색 선 24개는 배울 때처럼 짝지어 이은 선 가운데 이 자리에서 출발한 것입니다.' : '주황 점을 끌어 출발 자리를 바꿔 보세요.'}</p>
		{:else}
			<p>{steps === 1 ? '출발할 때 본 화살표 하나만 믿고 가는 중입니다.' : `${steps}걸음 가운데 ${k + 1}번째 걸음입니다. 화살표는 이 걸음을 뗄 때(시각 ${fmt(k / steps)}) 본 것입니다.`}</p>
			{#if fan}<p>회색 선 24개는 배울 때처럼 짝지어 이은 선 가운데 지금 자리를 지나는 것입니다.</p>{/if}
			{#if steps > 1 && k > 0}<p>주황 고리의 점이 가는 방향은 출발할 때보다 <b class="num">{Math.round(turned)}</b>° 꺾였습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>배울 때는 아무 데나 찍은 잡음 점과 진짜 점을 하나씩 짝지어 <b>곧은 선</b>으로 잇습니다. 선 위의 자리와 시각을 알려 주고, 그 선이 가는 방향을 맞히게 합니다.</p>
		<p>그릴 때는 점을 아무 데나 놓습니다. 그 자리의 화살표를 따라 한 걸음 가고, 옮긴 자리에서 화살표를 다시 봅니다. 점 400개가 저마다 화살표만 따라가도 하트가 됩니다.</p>
		<p>한 자리에는 서로 다른 쪽으로 가는 선이 겹쳐 지나가므로, 배운 화살표는 그 방향들의 <b>평균</b>입니다. 그래서 이어 준 선은 곧아도 점이 가는 길은 휩니다. 처음에는 한가운데로 향하다가 갈 곳이 좁혀지면 꺾입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`x_t=(1-t)\,\varepsilon+t\,\good{x_1},\qquad \model{v(x_t,\,t)}\ \approx\ \good{x_1}-\varepsilon`} say="시각 t의 자리는 잡음 점과 진짜 점을 곧게 이은 선 위에 있고, 모델은 그 선의 방향을 맞힌다">
			잡음 점 <M t={itex`\varepsilon`} />에서 <span class="k-good">진짜 점</span>까지 시각 <M t={itex`t`} />만큼 간 자리가 <M t={itex`x_t`} />입니다. 선의 방향은 진짜 점에서 잡음 점을 뺀 것이고, <span class="k-model">모델</span>은 그 방향을 맞힙니다.
		</Formula>
		<Formula html={tex`\begin{aligned}\text{가로}&:\ \live{x}{0.00}+\tfrac{1}{\hand{\live{n}{10}}}\times(\model{\live{u}{0.00}})=\live{nx}{0.00}\\ \text{세로}&:\ \live{y}{0.00}+\tfrac{1}{\hand{\live{n2}{10}}}\times(\model{\live{w}{0.00}})=\live{ny}{0.00}\end{aligned}`} live={{ x: fmt(path[Math.min(k, steps - 1)][0]), y: fmt(path[Math.min(k, steps - 1)][1]), n: String(steps), n2: String(steps), u: fmt(v[0]), w: fmt(v[1]), nx: fmt(path[Math.min(k + 1, steps)][0]), ny: fmt(path[Math.min(k + 1, steps)][1]) }} say="지금 자리에 걸음 수로 나눈 화살표를 더하면 다음 자리">
			주황 고리의 점이 이번에 떼는 걸음입니다. 지금 자리에 <span class="k-model">화살표</span>를 <span class="k-hand">걸음 수</span>로 나눈 만큼 더하면 다음 자리가 됩니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="걸음 수에 따라 하트 위에 앉은 점의 비율" x={[1, 20]} y={[0, 116]} xlabel="걸음 수" ylabel="하트 위에 앉은 점 (%)" series={[{ name: '플로 매칭', data: ON.flow.map((p, i) => [i + 1, p] as const), tone: 'model' }, { name: '확산 모델', data: ON.noise.map((p, i) => [i + 1, p] as const), tone: 'ink2', dash: true }]} vline={{ at: steps, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>곧은 것은 배울 때 이은 선뿐입니다. 점이 실제로 간 길은 휘고, 이 그림에서는 확산 모델의 길보다 더 휩니다. 적은 걸음으로 앞서는 까닭은 걸음을 고르게 나누는 데 있어서, 확산 모델도 잡음을 고르게 나누어 걷으면 차이가 거의 없어집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2022년 10월 메타 AI와 바이츠만 연구소의 립먼 연구팀이 발표했습니다. 점을 시간에 따라 흘려 보내는 ‘연속 정규화 흐름’은 배우는 동안에도 점을 끝까지 흘려 보내는 긴 계산을 되풀이해야 했습니다. 그 부담을 없애려고 낸 방법입니다.</p>
	{/snippet}
</Sim>

<style>
	.show { display: grid; gap: 14px 22px; }
	.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; align-content: start; }
	@media (min-width: 760px) { .show { grid-template-columns: minmax(0, 2.25fr) minmax(0, 1fr); } .pair { grid-template-columns: minmax(0, 1fr); } }
	.pair > div { border: 1px solid var(--rule); border-radius: 3px; padding: 4px 6px 3px; min-width: 0; }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 1.4em; }
	.cap b { color: var(--ink); margin-right: 4px; }
	.pair .cap { margin: 0; }
	.pair .num { float: right; color: var(--ink); font-weight: 650; }
</style>
