<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, Handle, Runner, tex, fmt, josa, arrow, mark, clamp, type Scale } from '#kit';
	import ValleyMap from '../../worlds/valley/Valley.svelte';
	import { descend, DOMAIN, RAVINE, TWO, VALLEYS, type V2 } from '../../worlds/valley/valley';

	let key = $state('two');
	const valley = $derived(VALLEYS.find((v) => v.key === key)!);
	let start = $state.raw<V2>(TWO.start);
	let path = $state.raw<V2[]>([TWO.start]);
	let power = $state(-0.5); // 학습률의 자릿수
	const lr = $derived(10 ** power);
	const lost = (p: V2) => Math.abs(p[0]) > 40 || Math.abs(p[1]) > 40;
	/* 발밑이 이만큼 평평하면 멈춘다 */
	const flat = (p: V2) => { const [, gx, gy] = valley.at(p[0], p[1]); return Math.hypot(gx, gy) <= 0.005; };

	const run = new Runner({
		rate: 5, max: 300,
		step() {
			const p = path[path.length - 1], q = descend(valley, p, lr);
			path = [...path, q];
			return !lost(q) && !flat(q);
		},
		reset() { path = [start]; }
	});
	function put(p: { x: number; y: number }) { start = [p.x, p.y]; run.reset(); }
	function choose(k: string) { key = k; start = valley.start; run.reset(); }

	const here = $derived(path[path.length - 1]);
	const h = $derived(valley.at(here[0], here[1]));
	const next = $derived(descend(valley, here, lr));
	const loss = $derived(path.map((p) => valley.at(p[0], p[1])[0]));
	const before = $derived(loss[loss.length - 2]);
	const atBest = $derived(h[0] - valley.at(...valley.low)[0] < 0.03);
	/* 마지막 열 걸음 사이에 도로 올라간 적이 있나 */
	const hopping = $derived(loss.slice(-10).some((v, i, a) => i > 0 && v > a[i - 1]));
	/* 0에 가까우면 자리를 늘려 적는다 */
	const num = (v: number) => fmt(v, v < 0.1 ? 4 : 2);
	const to = (v: number) => josa(num(v), '으로').slice(num(v).length);

	/* 같은 자리에서 학습률만 달리했을 때의 결과를 함께 그린다 */
	const ghost = (k: number) => { let p = start; const out = [valley.at(p[0], p[1])[0]]; for (let i = 0; i < 40; i++) { p = descend(valley, p, k); out.push(lost(p) ? NaN : valley.at(p[0], p[1])[0]); } return out; };
	const slow = $derived(ghost(lr / 10));

	function over(g: CanvasRenderingContext2D, s: Scale) {
		const X = (v: number) => clamp(s.x(v), s.l - 40, s.r + 40), Y = (v: number) => clamp(s.y(v), s.t - 40, s.b + 40);
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		g.strokeStyle = s.c.model; g.lineWidth = 2; g.lineJoin = 'round';
		g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke();
		path.forEach((p, i) => { if (i) mark(g, X(p[0]), Y(p[1]), i === path.length - 1 ? 7 : 3.5, s.c.model, s.c.paper); });
		if (!run.done && !lost(next)) arrow(g, X(here[0]), Y(here[1]), X(next[0]), Y(next[1]), s.c.ink, 2, 9);
		g.restore();
	}
</script>

<Sim
	legend={[{ tone: 'hand', text: '출발점 (끌어서 옮길 수 있음)' }, { tone: 'model', text: '지나온 자리', mark: 'line' }, { tone: 'ink', text: '다음 걸음', mark: 'line' }, { tone: 'err', text: '짙을수록 많이 틀리는 곳', mark: 'area' }]}
	predict={{
		ask: '한 걸음을 크게 할수록 골짜기 바닥에 빨리 닿을까요?',
		options: ['그렇다. 클수록 빨리 닿는다', '어느 만큼까지만 그렇다', '아니다. 작을수록 빨리 닿는다'],
		answer: 1,
		because: '이 지도에서 학습률이 0.10이면 44걸음, 0.32면 13걸음, 0.56이면 7걸음 만에 바닥에 닿습니다. 1.00이면 바닥을 뛰어넘어 건너편 비탈에 오르기를 되풀이하느라 멈추지 못합니다.',
		check: '학습률을 바꿔 가며 몇 걸음 만에 멈추는지 세어 보세요.'
	}}
	tries={[
		{ title: '아주 작은 걸음으로', look: '내리막으로 가기는 하지만 좀처럼 나아가지 않습니다. 13걸음이면 닿던 바닥까지 143걸음이 걸립니다.', run: () => { choose('two'); power = -1.5; run.play(); } },
		{ title: '출발점을 조금 오른쪽으로 옮기기', look: '이번에는 오른쪽의 더 깊은 골짜기로 내려갑니다. 처음 출발점에서는 왼쪽 얕은 골짜기에서 멈춥니다. 발밑의 기울기만으로는 어느 쪽이 더 깊은지 알 수 없습니다.', run: () => { choose('two'); power = -0.5; put({ x: 0, y: 1.75 }); run.play(); } },
		{ title: '좁고 긴 골짜기에서 걷기', look: '가파른 세로 쪽으로 이리저리 튀는 동안 완만한 가로 쪽으로는 조금씩만 나아갑니다. 다음 편 ‘옵티마이저’에서 이 문제를 고칩니다.', run: () => { key = RAVINE.key; start = RAVINE.start; power = Math.log10(0.8); run.reset(); run.play(); } }
	]}
>
	{#snippet intro()}
		<p>모델이 가진 숫자, 곧 가중치를 바꾸면 틀리는 정도가 달라집니다. 그 정도를 높이로 그리면 골짜기 지도가 됩니다. 가장 낮은 곳을 찾아야 하는데, 볼 수 있는 것은 지금 서 있는 자리의 기울기뿐입니다.</p>
	{/snippet}

	{#snippet stage()}
		<ValleyMap {valley} {over} onpress={put}>
			{#snippet children(s)}
				<Handle {s} x={start[0]} y={start[1]} label="출발점" onmove={put} bx={DOMAIN.x} by={DOMAIN.y} />
			{/snippet}
		</ValleyMap>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="내려가기" step="한 걸음" />
		<Slider label="학습률 η (한 걸음의 크기)" bind:value={power} min={-2} max={0.5} step={0.05} f={(v) => fmt(10 ** v, v < -1 ? 3 : 2)} ends={['조심스럽게', '성큼성큼']} onchange={() => run.reset()} />
		<Choice label="지형" value={key} options={VALLEYS.map((v) => ({ value: v.key, label: v.name }))} onchange={choose} />
	{/snippet}

	{#snippet now()}
		{#if lost(here)}
			<p>지도 밖으로 튀어 나갔습니다. 한 걸음이 너무 커서 갈수록 더 높은 곳으로 올라갔습니다.</p>
		{:else if run.done}
			{#if flat(here)}
				<p>발밑이 평평해져 <b class="num">{path.length - 1}</b>걸음 만에 멈췄습니다. 틀린 정도는 <b class="num">{num(h[0])}</b>입니다.</p>
				<p>{atBest ? '이 지도에서 가장 낮은 곳입니다.' : '그런데 이 지도에는 더 낮은 곳이 있습니다.'}</p>
			{:else}
				<p><b class="num">{path.length - 1}</b>걸음을 걸었지만 바닥에 닿지 못했습니다. 틀린 정도는 <b class="num">{num(h[0])}</b>입니다.</p>
				<p>{hopping ? '한 걸음이 너무 커서 골짜기를 자꾸 뛰어넘습니다.' : '한 걸음이 너무 짧아서 아직 내려가는 중입니다.'}</p>
			{/if}
		{:else if path.length === 1}
			<p>출발점의 틀린 정도는 <b class="num">{num(h[0])}</b>입니다. 화살표가 다음 걸음입니다.</p>
		{:else}
			<p><b class="num">{path.length - 1}</b>걸음째입니다. 틀린 정도가 {num(before)}에서 <b class="num">{num(h[0])}</b>{to(h[0])} {h[0] < before ? '줄었습니다.' : '늘었습니다.'}</p>
			<p>{h[0] > before ? '골짜기를 뛰어넘어 건너편 비탈에 올랐습니다.' : Math.hypot(h[1], h[2]) < 0.15 ? '바닥이 평평해져 걸음이 작아집니다.' : '비탈이 가파를수록 한 걸음이 커집니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>지금 자리에서 어느 쪽으로 얼마나 가파르게 오르는지 잽니다. 그것이 <b>기울기</b>입니다. 그 <b>반대쪽</b>으로 조금 움직입니다. 다시 재고, 다시 움직입니다. 평평해지면 멈춥니다.</p>
		<p>신경망을 학습시킨다는 말은 대개 이 일을 한다는 뜻입니다. 지도에서는 숫자가 두 개뿐이지만 실제 모델은 수백만에서 수천억 개의 숫자를 한꺼번에 이렇게 고칩니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{w}\ \leftarrow\ \model{w}-\hand{\eta}\,\nabla L(\model{w})`} say="w를, w에서 학습률 에타 곱하기 기울기를 뺀 값으로 바꾼다">
			L은 틀린 정도, ∇L은 그 기울기입니다. <span class="k-model">지금 값 w</span>에서 기울기에 <span class="k-hand">학습률 η</span>를 곱한 만큼을 뺍니다. 빼기가 붙어서 오르막의 반대쪽, 곧 내리막으로 갑니다.
		</Formula>
		<Formula html={tex`\begin{aligned}\model{w_1}&:\ \live{x}{0.00}-\hand{\live{lr}{0.32}}\times(\live{gx}{0.00})=\live{nx}{0.00}\\ \model{w_2}&:\ \live{y}{0.00}-\hand{\live{lr}{0.32}}\times(\live{gy}{0.00})=\live{ny}{0.00}\end{aligned}`} live={{ x: fmt(here[0]), y: fmt(here[1]), lr: fmt(lr, lr < 0.1 ? 3 : 2), gx: fmt(h[1]), gy: fmt(h[2]), nx: fmt(next[0]), ny: fmt(next[1]) }} say="두 가중치 각각에 지금 숫자를 넣은 식">
			지금 자리의 숫자를 넣은 식입니다. 오른쪽 끝 값이 다음에 설 자리입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="걸음마다 틀린 정도" zero height={250} xlabel="걸음 수" ylabel="틀린 정도 L" x={[0, Math.max(40, path.length - 1)]} series={[{ name: '지금 학습률', data: loss.map((v) => (v > 60 ? NaN : v)), tone: 'err' }, { name: '10분의 1로 줄였을 때', data: slow, tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>발밑만 보기 때문에 처음 만난 골짜기에 갇힐 수 있습니다. 알맞은 학습률도 지형마다 달라서 미리 알 수 없습니다. 한 방향은 가파르고 한 방향은 완만하면, 가파른 쪽에 맞춰 걸음을 줄여야 해서 전체가 느려집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1847년 프랑스 수학자 오귀스탱 루이 코시가 천체의 궤도를 구하는 데 필요한 연립방정식을 풀려고 쓴 짧은 글에 처음 나옵니다. 전자 컴퓨터가 나오기 백 년쯤 전입니다.</p>
	{/snippet}
</Sim>
