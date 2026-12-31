<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Choice, Btn, Formula, Runner, tex, fmt, josa, mark, mix, alpha, theme, ticks, GROUP, MARKS, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import { PTS, sample, toMm } from '../../worlds/clusters/penguins';
	import { dist, groupsAfter, grow, hull, meet, mergedBelow, span, type Link, type Pt } from './algo';

	const HOME = 414;
	let seed = $state(HOME);
	let link = $state<Link>('average');
	let flipped = $state(false);
	let cut = $state(0);
	let growing = $state(false); // 처음부터 하나씩 합치는 중
	let m = $state(0);
	let picks = $state.raw<number[]>([]);
	/* 휴대전화에서는 두 그림을 낮게 그려, 선을 끌 때 위의 펭귄들도 함께 보이게 한다 */
	let width = $state(0);
	const tall = $derived(width && width < 600 ? 276 : 400);

	const pts = $derived(sample(7, seed).map((i) => PTS[i]));
	const tree = $derived(grow(pts, link, flipped));
	const n = $derived(tree.n);
	const top = $derived(tree.y[2 * n - 2] * 1.12);
	const yt = $derived(ticks(0, top, 5));
	const made = $derived(growing ? m : mergedBelow(tree, cut));
	const line = $derived(growing ? (m ? tree.merges[m - 1].h : 0) : cut);
	const groups = $derived(groupsAfter(tree, made));
	const K = $derived(groups.length);
	const last = $derived(made ? tree.merges[made - 1] : null);
	const range = $derived(span(tree, K));
	/* 무리 수가 그대로인 구간 가운데 가장 넓은 곳 (2무리부터) */
	const widest = $derived.by(() => { let best = 2; for (let k = 3; k < n; k++) { const [a, b] = span(tree, k), [c, d] = span(tree, best); if (b - a > d - c) best = k; } return best; });
	const met = $derived(picks.length === 2 ? meet(tree, picks[0], picks[1]) : -1);
	/* 점마다 속한 무리의 색 번호. 아직 혼자면 −1 */
	const hue = $derived.by(() => { const h = new Array<number>(n).fill(-1); for (const k of groups) if (tree.set[k].length > 1) for (const i of tree.set[k]) h[i] = tree.hue[k]; return h; });
	/* 무리가 k개 남게 되기까지 합친 거리 */
	const elbow = $derived(tree.merges.map((_, t) => [t + 1, tree.merges[n - 2 - t].h] as const));

	const run = new Runner({
		rate: 2.2,
		step() { if (!growing) { growing = true; m = 0; picks = []; } m++; return m < n - 1; },
		reset() { growing = false; picks = []; toK(3); }
	});
	const middle = (k: number) => { const [a, b] = span(tree, k); return (a + b) / 2; };
	function toK(k: number) { cut = middle(k); }
	/** 진행을 멈추고, 다 자란 나무를 마음대로 자르는 상태로 */
	function free() { run.pause(); run.count = 0; run.done = false; growing = false; }
	function drag(h: number) { free(); cut = Math.min(top, Math.max(0, h)); }
	function setLink(v: Link) { const k = growing ? 3 : K; free(); link = v; picks = []; toK(k); }
	function pick(i: number) { if (growing) free(); picks = picks.includes(i) ? picks.filter((p) => p !== i) : picks.length === 2 ? [i] : [...picks, i]; }
	/* 나무에서 바로 옆자리인데 맨 꼭대기에서 만나는 둘 */
	function neighbours() { const at = tree.leaves.findIndex((p, i) => i < n - 1 && meet(tree, p, tree.leaves[i + 1]) === 2 * n - 2); return [tree.leaves[at], tree.leaves[at + 1]]; }
	const slot = (i: number) => tree.leaves.indexOf(i);
	toK(3);

	const px = $derived(pts.map(toMm));
	function plane(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, at = (i: number): Pt => [s.x(px[i][0]), s.y(px[i][1])];
		g.lineJoin = g.lineCap = 'round';
		for (const k of groups) {
			const set = tree.set[k]; if (set.length < 2) continue;
			const p = hull(set.map(at)), tint = mix(c.paper, c[GROUP[tree.hue[k] % 5]], theme.dark ? 0.24 : 0.16);
			g.fillStyle = g.strokeStyle = tint; g.lineWidth = 27;
			g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
		}
		if (growing && last) {
			const pairs = last.pair ? [last.pair] : tree.set[last.a].flatMap((i) => tree.set[last.b].map((j) => [i, j] as const));
			g.strokeStyle = last.pair ? c.ink : alpha(c.ink, Math.max(0.2, 0.62 - 0.01 * pairs.length)); g.lineWidth = last.pair ? 2 : 1;
			g.beginPath();
			for (const [i, j] of pairs) { g.moveTo(...at(i)); g.lineTo(...at(j)); }
			g.stroke();
		}
		px.forEach((_, i) => { const h = hue[i], [x, y] = at(i); mark(g, x, y, 6, h < 0 ? c.ink3 : c[GROUP[h % 5]], c.paper, h < 0 ? 'dot' : MARKS[h % 6]); });
		g.strokeStyle = c.hand; g.lineWidth = 3;
		for (const i of picks) { g.beginPath(); g.arc(...at(i), 11, 0, 7); g.stroke(); }
	}
	function dendro(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, X = (k: number) => s.x(tree.x[k]), Y = (k: number) => s.y(tree.y[k]);
		g.lineJoin = 'round'; g.lineCap = 'butt';
		/* 선 아래에서 이미 합친 가지는 무리의 색, 그 위는 회색 */
		const paint = (t: number, color: string, w: number) => { const q = tree.merges[t], y = Y(n + t); g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(X(q.a), Y(q.a)); g.lineTo(X(q.a), y); g.lineTo(X(q.b), y); g.lineTo(X(q.b), Y(q.b)); g.stroke(); };
		if (!growing) {
			for (let t = made; t < n - 1; t++) paint(t, c.rule2, 1.5);
			g.beginPath(); g.moveTo(X(2 * n - 2), Y(2 * n - 2)); g.lineTo(X(2 * n - 2), s.t); g.strokeStyle = c.rule2; g.lineWidth = 1.5; g.stroke();
		}
		for (let t = 0; t < made; t++) { let k = n + t; while (tree.up[k] >= 0 && tree.up[k] < n + made) k = tree.up[k]; paint(t, c[GROUP[tree.hue[k] % 5]], growing && t === made - 1 ? 4 : 2); }
		if (met >= 0) {
			g.strokeStyle = c.hand; g.lineWidth = 3.5; g.beginPath();
			picks.forEach((p) => { let k = p; g.moveTo(X(k), Y(k)); while (k !== met) { const u = tree.up[k]; g.lineTo(X(k), Y(u)); g.lineTo(X(u), Y(u)); k = u; } });
			g.stroke();
		}
		for (let i = 0; i < n; i++) { const h = hue[i]; mark(g, X(i), s.y(0), 5, h < 0 ? c.ink3 : c[GROUP[h % 5]], c.paper, h < 0 ? 'dot' : MARKS[h % 6]); }
		g.strokeStyle = c.hand; g.lineWidth = 3;
		for (const i of picks) { g.beginPath(); g.arc(X(i), s.y(0), 9.5, 0, 7); g.stroke(); }
	}

	/* 주황 선은 어디를 잡아도 끌린다 */
	let held = $state(false);
	function grab(e: PointerEvent) { held = true; (e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault(); }
	function pull(e: PointerEvent, s: Scale) { if (!held) return; const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); drag(s.iy(((e.clientY - b.top) / b.height) * s.h)); }

	const F: Record<Link, string> = {
		single: tex`\model{d(A,B)}=\min_{a\in A,\ b\in B}\lVert a-b\rVert=\model{\live{h}{0.00}}`,
		complete: tex`\model{d(A,B)}=\max_{a\in A,\ b\in B}\lVert a-b\rVert=\model{\live{h}{0.00}}`,
		average: tex`\model{d(A,B)}=\frac{1}{|A|\,|B|}\sum_{a\in A}\sum_{b\in B}\lVert a-b\rVert=\model{\live{h}{0.00}}`
	};
	const READ: Record<Link, string> = {
		single: 'A에서 한 마리, B에서 한 마리를 골라 잰 거리 가운데 가장 짧은 것입니다.',
		complete: 'A에서 한 마리, B에서 한 마리를 골라 잰 거리 가운데 가장 긴 것입니다.',
		average: 'A의 펭귄과 B의 펭귄을 하나씩 모두 짝지어 거리를 재고, 그 합을 짝의 수로 나눈 평균입니다. |A|와 |B|는 두 무리에 든 펭귄 수입니다.'
	};
</script>

<Sim
	legend={[{ tone: 'ink3', text: '펭귄 한 마리 (회색이면 아직 혼자)' }, { tone: 'c1', text: '선 아래에서 합쳐진 무리', mark: 'line' }, { tone: 'rule2', text: '선보다 위에서 합쳐질 곳', mark: 'line' }, { tone: 'hand', text: '나무를 자르는 높이 (끌어서 옮길 수 있음)', mark: 'line' }]}
	predict={{
		ask: '나무 그림 맨 아래에는 펭귄들이 한 줄로 놓여 있습니다. 바로 옆자리에 놓인 두 마리는 많이 닮았다고 보아도 될까요?',
		options: ['된다. 옆자리일수록 닮은 펭귄이다', '안 된다. 옆자리여도 전혀 다를 수 있다'],
		answer: 1,
		because: '얼마나 닮았는지는 두 마리가 만나는 높이로 읽습니다. 처음 화면의 나무에는 바로 옆자리인데도 맨 꼭대기에 가서야 만나는 두 마리가 있습니다. 가지의 왼쪽과 오른쪽은 바꾸어 그려도 같은 나무입니다.',
		check: '나무 맨 아래의 점 둘을 차례로 눌러 보세요. 둘이 만나는 높이가 나타납니다.'
	}}
	change={{ from: 'k-means', text: '무리 수를 미리 정하지 않고, 합친 차례를 모두 남겨 두었다가 나중에 자릅니다.' }}
	tries={[
		{ title: '옆자리 두 마리가 만나는 곳', look: '나무에서는 바로 옆자리인데 맨 꼭대기인 2.58에서야 만납니다. 다른 그림에서 주황 고리를 찾아보면 서로 멀리 있습니다. 여섯 칸 떨어진 초록 무리의 양 끝은 1.04에서 만납니다.', run: () => { flipped = false; seed = HOME; link = 'average'; run.reset(); picks = neighbours(); } },
		{ title: '가지의 왼쪽과 오른쪽을 바꿔 그리기', look: '맨 위 가지만 뒤집었습니다. 옆자리였던 두 마리가 나무의 양 끝으로 갈라졌지만, 만나는 높이와 세 무리는 그대로입니다.', run: () => { seed = HOME; link = 'average'; flipped = false; run.reset(); picks = neighbours(); flipped = true; } },
		{ title: '가장 가까운 둘로 재어 보기', look: '세 무리로 잘랐는데 한 무리가 18마리를 차지하고 나머지는 2마리와 1마리뿐입니다. 가까운 점이 사슬처럼 이어지면 양 끝이 멀어도 한 무리가 됩니다.', run: () => { flipped = false; seed = HOME; link = 'single'; run.reset(); } }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>펭귄 21마리를 묶으려는데 몇 무리가 알맞은지 모릅니다. 그래서 가장 가까운 둘을 합치는 일을 하나가 남을 때까지 되풀이하고, 합친 차례를 나무 그림으로 남겼습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box" bind:clientWidth={width}><div class="pair">
			<Plot x={[172, 233]} y={[31, 58]} xlabel="날개 길이 (mm)" ylabel="부리 길이 (mm)" aspect={0.8} maxHeight={tall} draw={plane} label="펭귄 21마리의 날개 길이와 부리 길이. 같은 무리는 같은 색으로 묶여 있다">
				{#snippet children(s)}
					{#each px as p, i (i)}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><circle class="hit" cx={s.x(p[0])} cy={s.y(p[1])} r="13" onclick={() => pick(i)} />{/each}
				{/snippet}
			</Plot>
			<Plot x={[-0.8, n + 1.9]} y={[-0.045 * top, top]} yticks={yt} axes="y" ylabel="합칠 때 두 무리 사이의 거리" aspect={0.8} maxHeight={tall} draw={dendro} label="합친 차례를 나타낸 나무 그림. 높이는 합칠 때의 거리">
				{#snippet children(s)}
					{#each tree.leaves as p, i (p)}
						<circle class="hit" cx={s.x(i)} cy={s.y(0)} r="11" role="button" tabindex="0" aria-label="왼쪽에서 {i + 1}번째 펭귄" aria-pressed={picks.includes(p)} onclick={() => pick(p)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p); } }} />
					{/each}
					<line class="cut" x1={s.l} x2={s.r} y1={s.y(line)} y2={s.y(line)} />
					{#if !growing}
						{#each groups as k (k)}<circle class="nick" cx={s.x(tree.x[k])} cy={s.y(line)} r="4" />{/each}
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<line class={['grab', { held }]} data-grab x1={s.l} x2={s.r} y1={s.y(line)} y2={s.y(line)} onpointerdown={grab} onpointermove={(e) => pull(e, s)} onpointerup={() => (held = false)} onpointercancel={() => (held = false)} />
					{/if}
					<Handle {s} x={n + 1.9} y={line} axis="y" by={[0, top]} label="나무를 자르는 높이" onmove={(p) => drag(p.y)} />
					<text class="k" x={s.r - 14} y={s.y(line) + (s.y(line) < s.t + 26 ? 24 : -11)} text-anchor="end">{K}무리</text>
					{#if met >= 0}<text class="meet" x={Math.min(s.r - 100, Math.max(s.l + 62, s.x(tree.x[met])))} y={s.y(tree.y[met]) - 9} text-anchor="middle">높이 {fmt(tree.y[met])}에서 만남</text>{/if}
				{/snippet}
			</Plot>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 합치기" step="하나 합치기" />
		<Choice label="두 무리 사이의 거리를 재는 법" value={link} options={[{ value: 'average', label: '평균' }, { value: 'single', label: '가장 가까운 둘' }, { value: 'complete', label: '가장 먼 둘' }]} onchange={setLink} />
		<Btn onclick={() => { free(); flipped = false; picks = []; seed++; toK(3); }}>다른 21마리</Btn>
	{/snippet}

	{#snippet now()}
		{#if picks.length === 2}
			<p>고른 두 마리는 높이 <b class="num">{fmt(tree.y[met])}</b>에서 만납니다. {Math.abs(slot(picks[0]) - slot(picks[1])) === 1 ? '나무에서는 바로 옆자리입니다.' : `나무에서는 ${Math.abs(slot(picks[0]) - slot(picks[1]))}칸 떨어져 있습니다.`}</p>
			<p>두 마리 사이를 바로 재면 <b class="num">{fmt(dist(pts[picks[0]], pts[picks[1]]))}</b>입니다. {hue[picks[0]] >= 0 && hue[picks[0]] === hue[picks[1]] ? '지금은 같은 무리입니다.' : '지금은 서로 다른 무리입니다.'}</p>
		{:else if growing && last}
			<p><b class="num">{m}</b>번째로 합쳤습니다. {tree.set[last.a].length}마리와 {josa(tree.set[last.b].length + '마리', '을')} 묶었고, 그 사이의 거리는 <b class="num">{fmt(last.h)}</b>입니다.</p>
			{#if m < n - 1}<p>이제 <b class="num">{K}</b>무리입니다. 남은 무리 가운데 가장 가까운 둘은 거리 {fmt(tree.merges[m].h)}입니다.</p>{:else}<p>모두 한 무리가 되었습니다. 합친 차례가 나무로 남았으니 주황 선을 끌어 내려 잘라 보세요.</p>{/if}
		{:else if K === 1}
			<p>꼭대기보다 높은 곳에서 자르면 모두 한 무리입니다.</p>
		{:else if K === n}
			<p>맨 아래에서 자르면 아무도 합치지 않은 것과 같습니다. 21마리가 저마다 따로입니다.</p>
		{:else}
			<p>높이 <b class="num">{fmt(line)}</b>에서 자르면 세로줄 {josa(K + '개', '이')} 끊겨 <b class="num">{K}</b>무리가 됩니다. 가장 큰 무리는 {tree.set[groups[0]].length}마리입니다.</p>
			<p>{fmt(range[0])}에서 {fmt(range[1])} 사이라면 어디를 잘라도 {K}무리입니다.{K === widest ? ' 무리 수가 그대로인 구간 가운데 가장 넓습니다.' : ''}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>처음에는 펭귄 한 마리가 한 무리입니다. 두 무리씩 짝지어 거리를 모두 재고 <b>가장 가까운 두 무리를 합칩니다</b>. 이 일을 한 무리가 남을 때까지 되풀이합니다. 합칠 때마다 나무에 두 무리를 잇는 가로줄을 긋습니다. 가로줄의 높이가 그때 잰 거리입니다.</p>
		<p>가까운 것부터 합쳤으니 낮은 곳에서 만나는 것일수록 서로 닮았습니다. 어떤 높이에서 나무를 자르면 그보다 낮은 곳에서 만난 것끼리만 한 무리로 남습니다. 어디서 자를지는 사람이 정합니다. 흔히 무리 수가 그대로인 구간이 긴 곳을 고릅니다. 아래 그래프에서는 왼쪽으로 가며 선이 가장 가파르게 솟기 바로 앞입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={F[link]} live={{ h: last ? fmt(last.h) : '–' }} say="두 무리 A와 B 사이의 거리를 재는 식">
			두 무리 A와 B 사이의 <span class="k-model">거리</span>입니다. {READ[link]} 끝의 숫자는 주황 선 아래에서 마지막으로 합친 두 무리의 거리입니다. 두 길이의 눈금을 고르게 맞춘 뒤에 잽니다.
		</Formula>
		<Formula html={tex`\hand{\text{무리 수}}=n-(\text{선 아래에서 합친 횟수})=\live{n}{21}-\live{m}{18}=\hand{\live{K}{3}}`} live={{ n, m: made, K }} say="무리 수는 펭귄 수 n에서 선 아래에서 합친 횟수를 뺀 값">
			한 번 합칠 때마다 무리가 하나 줄어듭니다. 그래서 <span class="k-hand">선</span>을 올리면 무리가 줄고 내리면 늘어납니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="무리가 몇 개 남을 때까지 합치려면 얼마나 먼 것까지 합쳐야 하는지" series={[{ name: '마지막으로 합친 거리', data: elbow, tone: 'model' }]} zero height={250} xlabel="남은 무리 수" ylabel="마지막으로 합친 두 무리의 거리" x={[1, n - 1]} vline={{ at: Math.min(K, n - 1), text: `지금 ${K}무리` }} />
	{/snippet}

	{#snippet limit()}
		<p>한 번 합친 것은 다시 떼지 않습니다. 일찍 잘못 합친 것이 있으면 그 위의 가지까지 모두 달라집니다. 펭귄 한두 마리만 바뀌어도 나머지 펭귄들의 무리가 달라지기도 합니다. 처음 보이는 21마리는 세 무리로 잘 갈라지는 것을 일부러 골랐습니다.</p>
		<p>모든 짝의 거리를 재야 해서 자료가 많으면 버겁습니다. 21마리면 짝이 210개지만 2만 마리면 2억 개입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1951년 폴란드의 플로레크와 동료들이 점들을 잇고 나누는 방법을 논문으로 냈고, 이것이 ‘가장 가까운 둘’로 재어 묶은 첫 사례로 꼽힙니다. 1957년에는 스니스와 맥퀴티가 각자 같은 방법을 찾아냈고, 스니스는 컴퓨터로 생물을 분류하는 데 썼습니다. ‘평균’으로 재는 방법은 1958년 로버트 소칼과 찰스 미치너가 벌을 분류하면서 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 22px 26px; }
	@container (min-width: 600px) { .pair { grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr); } }
	.hit { fill: transparent; cursor: pointer; }
	.cut { stroke: var(--hand); stroke-width: 2.5; pointer-events: none; }
	.grab { stroke: transparent; stroke-width: 26; cursor: ns-resize; touch-action: none; }
	.nick { fill: var(--paper); stroke: var(--hand); stroke-width: 2; pointer-events: none; }
	.k { font-size: 16px; font-weight: 700; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; pointer-events: none; }
	.meet { font-size: 13px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; pointer-events: none; }
</style>
