<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, Handle, Runner, tex, fmt, int, josa, mark, alpha, clamp, GROUP, MARKS, type Scale, type Tone } from '#kit';
	import ValleyMap from '../../worlds/valley/Valley.svelte';
	import { DOMAIN, type V2 } from '../../worlds/valley/valley.ts';
	import { arrival, FAR, KEEP, lost, METHODS, RATES, RING, START, stretched, tune, walk, type Method } from './algo.ts';

	const NAME: Record<Method, string> = { gd: '경사하강', momentum: '모멘텀', rmsprop: 'RMSProp', adam: 'Adam' };
	const DASH: Record<Method, number[]> = { gd: [], momentum: [11, 5], rmsprop: [2, 4], adam: [9, 4, 2, 4] };
	const tone = (i: number): Tone => GROUP[i];
	const STOPS = [1, 2, 5, 10, 22, 50, 100], RACE = 150;

	let power = $state(-0.6); // 모두에게 똑같이 주는 학습률의 자릿수
	let own = $state('same'); // 'own' 이면 저마다 알맞은 학습률
	let stop = $state(4); // 골짜기의 길쭉한 정도
	let start = $state.raw<V2>(START);
	let k = $state(0); // 지금 보이는 걸음
	let focus = $state<number | null>(null);
	let dragging = $state(false);

	const kappa = $derived(STOPS[stop]);
	const land = $derived(stretched(kappa));
	const lr = $derived(10 ** power);
	const best = $derived(METHODS.map((m) => tune(m, land, start)));
	const rates = $derived(METHODS.map((_, i) => (own === 'own' ? best[i].lr : lr)));
	const paths = $derived(METHODS.map((m, i) => walk(m, land, start, rates[i], RACE)));
	const inAt = $derived(METHODS.map((m, i) => arrival(m, land, start, rates[i])));
	const goal = $derived(inAt.map((n) => (n <= RACE ? n : Infinity)));
	/* 모두 도착하거나 튀어 나가면 거기서 끝, 아니면 150걸음까지 */
	const last = $derived(Math.max(1, ...METHODS.map((_, i) => (goal[i] < Infinity ? goal[i] : lost(paths[i][paths[i].length - 1]) ? paths[i].length - 1 : RACE))));
	const run = new Runner({
		rate: 8,
		step() { if (run.count === 0) k = 0; k++; run.rate = k < 40 ? 8 : 24; return k < last; },
		reset() { k = 0; }
	});
	/** 조작을 바꾸면 끝까지 내려간 길을 바로 보여 준다. 다시 내려가기를 누르면 처음부터 */
	function settle() { run.pause(); run.count = 0; run.done = false; k = last; }
	function put(p: { x: number; y: number }) { start = [p.x, p.y]; run.reset(); }

	const spot = $derived(paths.map((p) => p[Math.min(k, p.length - 1)]));
	const h = $derived(spot.map((p) => land.at(p[0], p[1])[0]));
	const here = $derived(goal.map((n) => k >= n));
	const order = $derived(METHODS.map((_, i) => i).filter((i) => here[i]).sort((a, b) => goal[a] - goal[b]));
	const first = $derived(order.filter((i) => goal[i] === goal[order[0]]).map((i) => NAME[METHODS[i]]));
	const gone = $derived(spot.map((p) => lost(p)));
	const top = $derived(land.at(start[0], start[1])[0]);
	const heights = $derived(paths.map((p) => p.slice(0, k + 1).map((q) => { const v = land.at(q[0], q[1])[0]; return v > top * 1.3 ? NaN : v; })));

	/* 그래프 두 개는 셈이 많아서 출발점을 끄는 동안에는 다시 세지 않는다 */
	let from = $state.raw<V2>(START);
	$effect(() => { if (!dragging) from = start; });
	const scan = $derived(METHODS.map((m) => RATES.filter((r, i) => i % 2 === 0 && r > 0.0099 && r < 1.3).map((r) => [Math.log10(r), arrival(m, land, from, r)] as const).map(([x, n]) => [x, n < Infinity ? Math.max(1, n) : NaN] as const)));
	const floor = $derived(scan.some((c) => c.some(([, n]) => n < 10)) ? 1 : 10); // 둥근 그릇에서는 열 걸음 안에도 닿는다
	const sweep = $derived(METHODS.map((m) => STOPS.map((q) => [q, tune(m, stretched(q), from).steps] as const)));

	function over(g: CanvasRenderingContext2D, s: Scale) {
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		g.strokeStyle = s.c.ink; g.lineWidth = 2; g.beginPath(); g.ellipse(s.x(0), s.y(0), RING * s.ux, RING * s.uy, 0, 0, 7); g.stroke();
		METHODS.forEach((m, i) => {
			const c = s.c[tone(i)], dim = focus !== null && focus !== i, p = paths[i].slice(0, k + 1);
			g.strokeStyle = g.fillStyle = dim ? alpha(c, 0.25) : c; g.lineWidth = focus === i ? 3 : 2; g.lineJoin = 'round'; g.setLineDash(DASH[m]);
			g.beginPath(); p.forEach((q, j) => (j ? g.lineTo(s.x(q[0]), s.y(q[1])) : g.moveTo(s.x(q[0]), s.y(q[1])))); g.stroke(); g.setLineDash([]);
			for (let j = 1; j < p.length - 1; j++) { g.beginPath(); g.arc(s.x(p[j][0]), s.y(p[j][1]), 2.4, 0, 7); g.fill(); }
		});
		if (k) for (const i of [0, 1, 2, 3].sort((a, b) => +(a === focus) - +(b === focus))) mark(g, s.x(spot[i][0]), s.y(spot[i][1]), 7, s.c[tone(i)], s.c.paper, MARKS[i]);
		g.restore();
	}
	/** 공 곁에 붙이는 이름. 서로, 그리고 다른 공과 겹치지 않는 가장 가까운 자리를 찾는다 */
	const WIDE = [52, 40, 62, 38], WANT = [2.4, 0.7, 3.9, 5.5];
	function tags(s: Scale) {
		if (!k) return [];
		const at = spot.map((p) => [clamp(s.x(p[0]), s.l + 6, s.r - 6), clamp(s.y(p[1]), s.t + 6, s.b - 6)]), put: { x: number; y: number; w: number }[] = [];
		return METHODS.map((m, i) => {
			let best = { x: 0, y: 0, w: 0, far: 0 }, low = Infinity;
			for (let a = 0; a < 16; a++) for (const far of [15, 26, 38, 52]) {
				const t = (a * Math.PI) / 8, w = WIDE[i] / 2, x = at[i][0] + Math.cos(t) * (far + w), y = at[i][1] - Math.sin(t) * far;
				let bad = far * 0.12 + 3 * (1 - Math.cos(t - WANT[i]));
				if (x - w < s.l + 3 || x + w > s.r - 3 || y < s.t + 11 || y > s.b - 9) bad += 100;
				for (const q of put) if (Math.abs(q.x - x) < q.w + w + 5 && Math.abs(q.y - y) < 19) bad += 60;
				at.forEach((q) => { if (Math.abs(q[0] - x) < w + 10 && Math.abs(q[1] - y) < 17) bad += 25; });
				if (bad < low) { low = bad; best = { x, y, w, far }; }
			}
			put.push(best);
			return { ...best, i, text: NAME[m], hx: at[i][0], hy: at[i][1] };
		});
	}
	/** RMSProp 은 ‘알엠에스프롭’으로 읽는다 */
	const by = (a: string[], j: '이' | '은') => { const t = a.join(', '); return t.endsWith('Prop') ? t + josa('롭', j).slice(1) : josa(t, j); };
	const row = (i: number) => (gone[i] ? '튀어 나감' : here[i] ? `${goal[i]}걸음` : k >= last ? (inAt[i] < Infinity ? `${inAt[i]}걸음` : METHODS[i] === 'gd' ? '못 닿음' : '못 멈춤') : k ? '가는 중' : '아직');
	/* 식에 넣을 지금 걸음의 숫자 (RMSProp). 작은 수는 한 자리 더 적어야 식의 셈이 맞는다 */
	const fine = (v: number) => fmt(v, Math.abs(v) < 0.0995 ? 4 : 3);
	const now2 = $derived.by(() => {
		let v = [0, 0], g = [0, 0];
		const j = Math.max(1, Math.min(k, paths[2].length - 1));
		for (let t = 0; t < j; t++) { const q = land.at(...paths[2][t]); g = [q[1], q[2]]; v = v.map((a, c) => KEEP * a + (1 - KEEP) * g[c] ** 2); }
		return { j, g, v: v.map(Math.sqrt), d: v.map((a, c) => (rates[2] * g[c]) / Math.sqrt(a)) };
	});
</script>

<Sim
	legend={[{ tone: 'hand', text: '출발점 (끌어서 옮길 수 있음)' }, { tone: 'ink', text: '바닥. 이 고리 안에 머물면 도착', mark: 'ring' }, { tone: 'err', text: '짙을수록 많이 틀리는 곳', mark: 'area' }]}
	predict={{
		ask: '네 방법에 저마다 가장 알맞은 학습률을 찾아 주고 겨루면 어떻게 될까요?',
		options: ['Adam이 크게 앞선다', '경사하강이 크게 뒤처진다', '넷이 거의 함께 도착한다'],
		answer: 2,
		because: '이 골짜기에서는 넷 다 28걸음에서 30걸음 사이에 도착합니다. 같은 학습률로 겨룰 때 벌어지는 차이는 대부분 그 학습률이 누구에게 맞느냐에서 생깁니다. 골짜기가 훨씬 길쭉해지면 그때는 경사하강이 뒤처집니다.',
		check: '표 위에서 ‘저마다 알맞게’를 고르고 표에 적힌 걸음 수를 보세요.'
	}}
	tries={[
		{ title: '학습률을 0.79로 키우기', look: '경사하강이 비탈 사이를 이리저리 튀면서도 31걸음으로 1등입니다. RMSProp은 걸음이 줄지 않아 바닥을 두고 계속 넘나듭니다.', run: () => { own = 'same'; power = -0.1; stop = 4; start = START; focus = null; run.restart(); } },
		{ title: '학습률을 0.03으로 줄이기', look: '이번에는 모멘텀이 63걸음으로 1등이고 Adam은 167걸음이 걸립니다. 학습률만 바꿔도 순위가 이렇게 뒤집힙니다.', run: () => { own = 'same'; power = -1.5; stop = 4; start = START; focus = null; run.restart(); } },
		{ title: '100배로 길쭉한 골짜기에서 저마다 알맞게', look: '경사하강만 126걸음으로 멀리 뒤처지고 나머지 셋은 30걸음 안팎 그대로입니다. 골짜기가 길쭉할수록 이 차이가 벌어집니다.', run: () => { own = 'own'; stop = 6; start = START; focus = null; run.restart(); } },
		{ title: '둥근 그릇에서 저마다 알맞게', look: '경사하강은 한 걸음에 도착하고 나머지 셋은 30걸음쯤 걸립니다. 모멘텀은 붙은 속도 때문에, RMSProp은 걸음이 줄지 않기 때문에 조금씩 다가갈 수밖에 없습니다.', run: () => { own = 'own'; stop = 0; start = START; focus = null; run.restart(); } }
	]}
	change={{ from: 'gradient-descent', text: '지금 기울기만 보지 않고 지나온 걸음의 기울기도 기억해 두었다가 다음 걸음을 정합니다.' }}
>
	{#snippet intro()}
		<p>좁고 긴 골짜기에서 경사하강은 가파른 쪽으로 튀느라 바닥을 따라 나아가지 못합니다. 그래서 다음 걸음을 달리 정하는 방법들이 나왔습니다. 이렇게 걸음을 정하는 방법을 통틀어 옵티마이저라고 합니다. 넷을 같은 자리에서 출발시켜 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="pair">
			<ValleyMap valley={land} {over}>
				{#snippet children(s)}
					{const names = $derived(tags(s))}
					{#each names as t (t.i)}
						{#if t.far > 24}<line class="lead" x1={t.hx} y1={t.hy} x2={clamp(t.hx, t.x - t.w, t.x + t.w)} y2={t.y} />{/if}
						<text class={['name', { dim: focus !== null && focus !== t.i }]} x={t.x} y={t.y + 5} text-anchor="middle">{t.text}</text>
					{/each}
					<Handle {s} x={start[0]} y={start[1]} label="출발점" text={k ? undefined : '출발'} onmove={(p) => { dragging = true; put(p); }} onend={() => (dragging = false)} bx={DOMAIN.x} by={DOMAIN.y} />
				{/snippet}
			</ValleyMap>
			<div class="side">
				<Choice label="학습률을 주는 방식" hideLabel bind:value={own} options={[{ value: 'same', label: '모두 똑같이' }, { value: 'own', label: '저마다 알맞게' }]} onchange={settle} />
				<table>
					<thead><tr><th scope="col">방법</th><th scope="col">학습률</th><th scope="col">바닥까지</th></tr></thead>
					<tbody>
						{#each METHODS as m, i (m)}
							<tr class={{ win: here[i] && goal[i] === goal[order[0]] }}>
								<th scope="row"><button type="button" aria-pressed={focus === i} aria-label="{NAME[m]} 길만 진하게" onclick={() => (focus = focus === i ? null : i)}>
									<svg viewBox="0 0 34 16" width="34" height="16" aria-hidden="true"><path d="M0 8H34" stroke="var(--{tone(i)})" stroke-dasharray={DASH[m].join(' ')} />{#if i === 0}<circle cx="17" cy="8" r="5.5" fill="var(--{tone(i)})" />{:else if i === 1}<path class="m" d="M17 1.5 23 12.5H11Z" fill="var(--{tone(i)})" />{:else if i === 2}<rect class="m" x="12" y="3" width="10" height="10" fill="var(--{tone(i)})" />{:else}<path class="m" d="M17 1 24 8 17 15 10 8Z" fill="var(--{tone(i)})" />{/if}</svg>
									{NAME[m]}
								</button></th>
								<td>{fmt(rates[i], rates[i] < 0.0995 ? 3 : 2)}</td>
								<td>{row(i)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<div class="mini"><Chart label="걸음마다 네 방법의 높이" zero height={162} ylabel="걸음마다의 높이 (틀린 정도)" x={[0, Math.max(40, k)]} y={[0, top * 1.12]} series={METHODS.map((m, i) => ({ name: NAME[m], data: heights[i], tone: tone(i), dash: i % 2 === 1 }))} /></div>
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="내려가기" step="한 걸음" always />
		<Slider label="똑같이 주는 학습률 η" bind:value={power} min={-2} max={0.05} step={0.05} f={(v) => fmt(10 ** v, v < -1.01 ? 3 : 2)} ends={['조심스럽게', '성큼성큼']} onchange={settle} disabled={own === 'own'} />
		<Slider label="골짜기의 길쭉한 정도" bind:value={stop} min={0} max={6} step={1} f={(v) => `${STOPS[v]}배`} ends={['둥글다', '좁고 길다']} onchange={settle} />
	{/snippet}

	{#snippet now()}
		{#if k === 0}
			<p>네 방법이 높이 <b class="num">{fmt(top, 2)}</b>인 같은 자리에 서 있습니다. {kappa === 1 ? '어느 쪽으로나 똑같이 가파른 둥근 그릇입니다.' : `세로가 가로보다 ${kappa}배 가파른 골짜기입니다.`}</p>
			<p>{own === 'own' ? '학습률을 촘촘히 바꿔 가며 미리 다 내려가 보고, 바닥까지 가장 적게 걸은 값을 저마다 골라 주었습니다.' : `학습률은 모두 ${fmt(lr, 2)}입니다.`}</p>
		{:else if k < last}
			<p><b class="num">{k}</b>걸음째입니다. {order.length ? `${by(first, '이')} 가장 먼저 바닥에 닿았습니다.` : '아직 바닥에 닿아 멈춘 것은 없습니다.'}</p>
			<p>지금 가장 높은 곳에 있는 것은 {NAME[METHODS[h.indexOf(Math.max(...h))]]}입니다.</p>
		{:else}
			{#if order.length}<p>{by(first, '이')} <b class="num">{goal[order[0]]}</b>걸음으로 가장 빨랐습니다.{order.length > 1 ? ` 도착한 것 가운데 가장 늦은 ${by([NAME[METHODS[order[order.length - 1]]]], '은')} ${goal[order[order.length - 1]]}걸음입니다.` : ''}</p>{/if}
			{#if order.length < 4}<p>{[0, 1, 2, 3].filter((i) => !here[i]).map((i) => `${by([NAME[METHODS[i]]], '은')} ${gone[i] ? '한 걸음이 너무 커서 지도 밖으로 튀어 나갔습니다.' : inAt[i] < Infinity ? `${RACE}걸음 안에 닿지 못했습니다. 계속 가면 ${inAt[i]}걸음이 걸립니다.` : METHODS[i] === 'gd' ? `걸음이 너무 작아 ${int(FAR)}걸음을 가도 바닥에 닿지 못합니다.` : '바닥 언저리를 넘나들 뿐 멈추지 못합니다.'}`).join(' ')}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>지도의 가로와 세로는 모델의 가중치 두 개이고, 높이는 그 가중치를 썼을 때 틀린 정도(손실)입니다. 가장 낮은 바닥으로 내려가는 것이 학습입니다.</p>
		<p><b>경사하강</b>은 지금 자리의 기울기만 보고 걷습니다. <b>모멘텀</b>은 지난 걸음의 흐름을 10분의 9만 남기고 지금 기울기를 더합니다. 이리저리 튀는 움직임은 서로 지워지고, 늘 같은 쪽인 움직임은 쌓여서 빨라집니다.</p>
		<p><b>RMSProp</b>은 가중치마다 요즘 기울기가 얼마나 컸는지 기억해 두고 그 크기로 나눕니다. 가파른 쪽 걸음은 줄고 완만한 쪽 걸음은 늘어납니다. <b>Adam</b>은 두 가지를 함께 합니다. 흐름을 기억하고, 크기로도 나눕니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{m}\ \leftarrow\ 0.9\,\model{m}+\nabla L,\qquad w\ \leftarrow\ w-\hand{\eta}\,\model{m}`} say="흐름 m을 0.9배로 줄이고 기울기를 더한 다음, 가중치에서 학습률 곱하기 m을 뺀다">
			모멘텀입니다. 지금 자리의 기울기 ∇L을 바로 쓰지 않고 <span class="k-model">흐름 m</span>에 쌓은 다음, 가중치 w에서 <span class="k-hand">학습률 η</span>와 m을 곱한 만큼 뺍니다.
		</Formula>
		<Formula html={tex`\begin{aligned}w_1&:\ \hand{\live{lr}{0.25}}\times\frac{\live{g1}{0.00}}{\model{\live{v1}{0.00}}}=\live{d1}{0.00}\\[6pt] w_2&:\ \hand{\live{lr}{0.25}}\times\frac{\live{g2}{0.00}}{\model{\live{v2}{0.00}}}=\live{d2}{0.00}\end{aligned}`} live={{ lr: fmt(rates[2], 3), g1: fine(now2.g[0]), v1: fine(now2.v[0]), d1: fmt(now2.d[0], 2), g2: fine(now2.g[1]), v2: fine(now2.v[1]), d2: fmt(now2.d[1], 2) }} say="두 가중치마다 학습률 곱하기 기울기 나누기 요즘 기울기의 크기">
			RMSProp의 {now2.j === 1 ? '첫' : `${now2.j}번째`} 걸음에 들어가는 숫자입니다. 위의 숫자가 기울기, 아래의 <span class="k-model">파란 숫자</span>가 요즘 기울기의 크기입니다. 계산한 값을 가중치에서 뺍니다. 두 기울기의 크기가 크게 달라도 저마다의 요즘 크기로 나누니, 가파른 쪽이라고 더 크게 걷지 않습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="학습률에 따라 바닥까지 걸린 걸음 수" log height={250} xlabel="모두에게 똑같이 준 학습률" ylabel="바닥까지 걸린 걸음 수" x={[-2, 0.1]} y={[floor, 1500]} fx={(v) => fmt(10 ** v, v < -1.01 ? 2 : 1)} vline={own === 'same' ? { at: power, text: `지금 ${fmt(lr, 2)}` } : undefined} series={METHODS.map((m, i) => ({ name: NAME[m], data: scan[i], tone: tone(i), dash: i % 2 === 1 }))} />
		<Chart label="골짜기의 길쭉한 정도에 따라 바닥까지 걸린 걸음 수" zero height={230} xlabel="골짜기의 길쭉한 정도 (배)" ylabel="저마다 알맞은 학습률일 때 걸음 수" x={[0, 100]} vline={{ at: kappa, text: `지금 ${kappa}배` }} series={METHODS.map((m, i) => ({ name: NAME[m], data: sweep[i], tone: tone(i), dash: i % 2 === 1 }))} />
	{/snippet}

	{#snippet limit()}
		<p>실제 신경망에서는 알맞은 학습률을 미리 알 수 없고, 이 화면처럼 다 내려가 보고 고르려면 학습을 수십 번 되풀이해야 합니다. 그래서 학습률을 조금 잘못 잡아도 크게 느려지지 않는 방법이 쓸모 있습니다. 위의 첫 그래프에서 모멘텀과 Adam은 넓은 구간에서 낮게 깔립니다.</p>
		<p>이 골짜기는 가로세로 축과 나란히 놓여 있어서 가중치마다 걸음을 따로 맞추는 RMSProp과 Adam에게 유리합니다. 0.9 같은 숫자는 흔히 쓰는 값으로 고정했습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1964년 소련의 보리스 폴랴크가 반복 계산이 답에 더 빨리 다가가게 하려고 모멘텀의 바탕이 되는 방법을 냈습니다. RMSProp은 2012년 제프리 힌턴의 온라인 강의에서, Adam은 2014년 디데릭 킹마와 지미 바의 논문에서 나왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 14px 22px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 640px) { .pair { grid-template-columns: minmax(0, 1fr) 262px; } }
	.side { min-width: 0; display: grid; gap: 12px; align-content: start; }
	.name { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.name.dim { fill: var(--ink3); font-weight: 500; }
	.lead { stroke: var(--ink3); stroke-width: 1; }
	table { width: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.4; font-variant-numeric: tabular-nums; }
	thead th { font-size: 13px; font-weight: 500; color: var(--ink2); padding: 0 0 4px; border-bottom: 1px solid var(--rule2); text-align: right; }
	thead th:first-child { text-align: left; }
	tbody th, td { border-bottom: 1px solid var(--rule); padding: 0; font-weight: 500; }
	tbody th { text-align: left; }
	td { text-align: right; white-space: nowrap; }
	.win td:last-child { font-weight: 700; }
	button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 0; border: 0; background: none; font: inherit; color: var(--ink); cursor: pointer; text-align: left; }
	button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
	button[aria-pressed='true'] { font-weight: 700; }
	button svg { flex: none; overflow: visible; }
	button svg path { fill: none; stroke-width: 2.5; }
	button svg .m { stroke: none; fill: revert-layer; }
	.mini :global(.legend) { display: none; }
</style>
