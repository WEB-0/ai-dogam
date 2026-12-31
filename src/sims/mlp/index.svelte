<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, Plot, Runner, tex, fmt, pct, mark, paintField, rgba, theme, alpha, type Scale } from '#kit';
	import { cell, DATA, learn, loss, make, prob, right, type DataKey, type Net } from './net';

	let key = $state<DataKey>('ring');
	let K = $state(3);
	let seed = $state(1);
	let net = $state.raw<Net>(make(3, 1));
	let hist = $state.raw<number[]>([]);
	let off = $state.raw<ReadonlySet<number>>(new Set());
	const pts = $derived(DATA[key].pts);
	const R = 3.4;

	const run = new Runner({
		rate: 60, max: 600,
		step() { let n = net; n = learn(n, pts); net = n; hist = [...hist, loss(n, pts)]; },
		reset() { net = make(K, seed); hist = [loss(make(K, seed), pts)]; off = new Set(); }
	});
	run.reset();
	const again = () => run.reset();
	function flip(k: number) { const s = new Set(off); if (s.has(k)) s.delete(k); else s.add(k); off = s; }

	const ok = $derived(right(net, pts, off));
	const missed = $derived(pts.length - ok);
	/** 숨은 칸 k 가 그은 선의 양 끝 */
	function line(k: number): [number, number, number, number] | null {
		const a = net.h[3 * k], b = net.h[3 * k + 1], c = net.h[3 * k + 2], n = a * a + b * b;
		if (n < 1e-6) return null;
		const px = (-c * a) / n, py = (-c * b) / n, L = 12 / Math.sqrt(n);
		return [px - b * L, py + a * L, px + b * L, py - a * L];
	}
	const heavy = $derived(Math.max(0.01, ...Array.from({ length: K }, (_, k) => Math.abs(net.o[k]))));

	function points(g: CanvasRenderingContext2D, s: Scale, r: number, judge: boolean) {
		for (const [x, y, t] of pts) {
			const bad = judge && prob(net, x, y, off) > 0.5 !== (t === 1);
			mark(g, s.x(x), s.y(y), r, t ? s.c.c1 : s.c.c2, s.c.paper, t ? 'dot' : 'tri');
			if (bad) { g.strokeStyle = s.c.err; g.lineWidth = 2; g.beginPath(); g.arc(s.x(x), s.y(y), r + 4, 0, 7); g.stroke(); }
		}
	}
	function big(g: CanvasRenderingContext2D, s: Scale) {
		paintField(g, s, (x, y) => { const p = prob(net, x, y, off); return p > 0.5 ? rgba(s.c.c1, 0.32 * (2 * p - 1)) : rgba(s.c.c2, 0.32 * (1 - 2 * p)); }, 4, true);
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		for (let k = 0; k < K; k++) {
			const q = line(k); if (!q) continue;
			g.strokeStyle = alpha(s.c.model, off.has(k) ? 0.15 : 0.9); g.lineWidth = 1 + (2 * Math.abs(net.o[k])) / heavy; g.setLineDash(off.has(k) ? [4, 5] : []);
			g.beginPath(); g.moveTo(s.x(q[0]), s.y(q[1])); g.lineTo(s.x(q[2]), s.y(q[3])); g.stroke();
		}
		g.setLineDash([]);
		points(g, s, 5, true);
		g.restore();
	}
	/** 숨은 칸 하나가 보는 평면: 짙은 쪽이 그 칸이 켜지는 쪽 */
	function small(g: CanvasRenderingContext2D, s: Scale, k: number) {
		paintField(g, s, (x, y) => { const v = cell(net, k, x, y); return rgba(theme.c.model, 0.06 + 0.5 * Math.max(0, (v + 1) / 2)); }, 3, true);
		points(g, s, 1.6, false);
	}
</script>

<Sim
	legend={[{ tone: 'c1', text: '동그라미 무리' }, { tone: 'c2', text: '세모 무리', mark: 'tri' }, { tone: 'model', text: '칸 하나가 그은 선', mark: 'line' }, { tone: 'c1', text: '바탕색은 신경망의 답', mark: 'area' }, { tone: 'err', text: '틀린 점', mark: 'ring' }]}
	predict={{
		ask: '가운데 무리를 완전히 둘러싸려면 직선이 적어도 몇 개 있어야 할까요?',
		options: ['1개', '2개', '3개', '4개'],
		answer: 2,
		because: '직선 두 개로는 어떻게 놓아도 열린 곳이 남습니다. 세 개가 서로 만나면 비로소 가운데를 가둘 수 있습니다. 칸을 늘리면 모서리가 많아져 더 촘촘하게 감쌀 수 있습니다.',
		check: '칸의 수를 2와 3으로 바꾸어 학습시켜 보세요.'
	}}
	tries={[
		{ title: '칸 두 개로 고리 가르기', look: '아무리 오래 배워도 가운데를 다 둘러싸지 못합니다. 틀린 점이 19개에서 더 줄지 않습니다.', run: () => { key = 'ring'; K = 2; seed = 1; run.reset(); run.play(); } },
		{ title: '칸 여덟 개로 고리 가르기', look: '칸이 세 개일 때는 세모 모양으로 가둡니다. 여덟 개면 모서리가 많아져서 가운데 무리를 더 둥글게 감쌉니다.', run: () => { key = 'ring'; K = 8; seed = 1; run.reset(); run.play(); } },
		{ title: '칸 세 개로 배운 뒤 하나 끄기', look: '선 하나를 끄면 그쪽 담이 무너져 색이 밖으로 샙니다. 아래의 작은 그림을 눌러 다시 켤 수 있습니다.', run: () => { key = 'ring'; K = 3; seed = 1; run.reset(); run.skip(400); off = new Set([0]); } },
		{ title: '다른 자리에서 시작하기', look: '맞물린 초승달을 칸 세 개로 가릅니다. 누를 때마다 처음 선의 자리가 달라집니다. 9개를 틀린 채 멈추기도 하고 모두 맞히기도 합니다.', run: () => { key = 'moons'; K = 3; seed = seed < 4 ? 4 : seed + 1; run.reset(); run.skip(600); } }
	]}
	change={{ from: 'perceptron', text: '선을 하나가 아니라 여러 개 긋고, 그 결과를 한 번 더 더합니다.' }}
>
	{#snippet intro()}
		<p>퍼셉트론은 선 하나밖에 긋지 못합니다. 그러면 한 무리가 다른 무리에 둘러싸였을 때 가를 방법이 없습니다. 선을 긋는 칸을 여러 개 두고, 그 답을 모으는 칸을 하나 더 붙여 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[-R * 1.5, R * 1.5]} y={[-R, R]} square axes={false} aspect={1.9} maxHeight={350} draw={big} label="두 무리의 점과 신경망이 나눈 경계" />
		<div class="cells" style:--k={K}>
			{#each { length: K }, k (k)}
				<button type="button" class={{ off: off.has(k) }} aria-pressed={!off.has(k)} onclick={() => flip(k)}>
					<Plot x={[-R, R]} y={[-R, R]} axes={false} aspect={1} label="{k + 1}번 칸이 켜지는 쪽" draw={(g, s) => small(g, s, k)} />
					<span class="num">{off.has(k) ? '꺼짐' : fmt(net.o[k], 1) + '배'}</span>
				</button>
			{/each}
		</div>
		<p class="cap">숨은 칸 하나하나가 보는 평면입니다. 짙은 쪽에서 켜집니다. 아래 숫자는 마지막 칸이 그 답에 곱하는 수입니다. 누르면 끕니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step={false} />
		<Slider label="숨은 칸의 수" bind:value={K} min={1} max={8} step={1} f={(v) => v + '개'} onchange={again} />
		<Choice label="자료" bind:value={key} options={Object.entries(DATA).map(([value, d]) => ({ value: value as DataKey, label: d.name }))} onchange={again} />
	{/snippet}

	{#snippet now()}
		<p>점 {pts.length}개 가운데 <b class="num">{ok}개</b>({pct(ok / pts.length)})를 맞혔습니다.</p>
		{#if off.size}
			<p>칸 {off.size}개를 껐습니다. {missed ? `${missed}개를 틀립니다.` : '그래도 모두 맞힙니다. 없어도 되는 칸이었습니다.'}</p>
		{:else if run.count === 0}
			<p>아직 배우지 않아 선이 아무렇게나 그어져 있습니다.</p>
		{:else if missed === 0}
			<p>선 {K}개를 겹쳐 두 무리를 모두 갈랐습니다.</p>
		{:else}
			<p>{run.count}번 고쳤습니다. {K < 3 && key === 'ring' ? '선이 모자라 가운데를 다 둘러싸지 못합니다.' : run.done ? `아직 ${missed}개를 틀립니다.` : '선이 조금씩 제자리를 찾아갑니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>숨은 칸은 저마다 평면에 선을 하나씩 긋습니다. 선의 한쪽에서는 1에 가까운 값을, 다른 쪽에서는 −1에 가까운 값을 냅니다. 마지막 칸은 그 값들에 저마다 다른 수를 곱해 모두 더합니다. 그 합이 0보다 크면 동그라미 무리라고 답합니다. 선은 곧아도, 더한 답이 바뀌는 자리를 이으면 꺾이고 휜 경계가 됩니다.</p>
		<p>처음에는 선이 아무 데나 있습니다. 점을 모두 넣어 보고, 덜 틀리는 쪽으로 모든 선과 곱하는 수를 조금씩 고칩니다. 이 일을 되풀이하면 선들이 두 무리 사이로 옮겨 갑니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{h_k}=\tanh(w_{k1}\,x+w_{k2}\,y+b_k)`} say="k번째 숨은 칸은 x와 y에 가중치를 곱해 더한 값을 하이퍼볼릭 탄젠트에 넣는다">
			숨은 칸 하나의 계산입니다. 괄호 안이 0인 자리를 이으면 <span class="k-model">직선 하나</span>가 됩니다. tanh는 어떤 수든 −1과 1 사이로 눌러 줍니다. w와 b가 선의 방향과 자리를 정하고, 배우는 동안 바뀝니다.
		</Formula>
		<Formula html={tex`p=\sigma\!\left(\sum_{k=1}^{\hand{\live{K}{3}}} v_k\,\model{h_k}+c\right)`} live={{ K }} say="마지막 칸은 숨은 칸들의 값에 v를 곱해 더하고 시그모이드에 넣어 확률을 낸다">
			<span class="k-hand">{K}개</span>의 답을 모으는 마지막 칸입니다. v는 칸마다 곱하는 수(작은 그림 아래의 숫자), c는 끝에 더하는 수입니다. σ는 합을 0과 1 사이의 확률로 바꿉니다. 0.5를 넘으면 동그라미 무리라고 답합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="학습하는 동안 틀린 정도" zero height={250} xlabel="고친 횟수" ylabel="틀린 정도" x={[0, 600]} series={[{ name: '틀린 정도', data: hist, tone: 'err' }]} />
	{/snippet}

	{#snippet limit()}
		<p>칸을 몇 개나 두어야 하는지는 이론이 알려 주지 않습니다. 너무 적으면 가르지 못하고, 너무 많으면 우연히 튄 점까지 감싸는 구불구불한 경계를 외우기 쉽습니다. 처음 선이 놓인 자리에 따라 덜 좋은 답에서 멈추기도 해서, 여러 번 다시 시작해 보고 나은 것을 고릅니다.</p>
	{/snippet}

	{#snippet history()}
		<p>여러 층을 쌓은 신경망은 1960년대에도 연구되었지만, 숨은 칸까지 가르치는 방법은 널리 알려지지 않았습니다. 1986년 데이비드 루멜하트, 제프리 힌턴, 로널드 윌리엄스가 역전파로 숨은 칸도 배울 수 있음을 보이면서 널리 쓰이기 시작했습니다.</p>
	{/snippet}
</Sim>

<style>
	.cells { display: grid; grid-template-columns: repeat(var(--k), minmax(0, 92px)); gap: 10px; margin-top: 12px; }
	.cells button { padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: none; cursor: pointer; overflow: hidden; display: grid; }
	.cells button:hover { border-color: var(--hand); }
	.cells span { font-size: 13px; line-height: 26px; text-align: center; color: var(--ink2); }
	.cells .off { opacity: 0.4; border-style: dashed; }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	@media (max-width: 560px) { .cells { grid-template-columns: repeat(min(var(--k), 4), minmax(0, 1fr)); } }
</style>
