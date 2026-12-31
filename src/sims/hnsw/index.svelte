<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Toggle, Formula, M, Runner, openSvg, tex, itex, fmt, int, clamp, alpha, type Scale } from '#kit';
	import { find, gap, measure, scan, trail } from './algo';
	import { ASKS, CENTERS, COUNT, GROW, MAP, NET, ON_MAP, ON_MAP_FLAT, VEC, VEC_FLAT, WIDE, askOf, askText, noteText } from './notes';

	/* 층마다 그림에서 차지하는 자리. 맨 아래층은 지도 그대로, 위층은 납작하게 눌러 위에 쌓는다 */
	const PLANES = [{ y: 0, h: 1 }, { y: 1.1, h: 0.27 }, { y: 1.47, h: 0.18 }], TALL = 1.73;
	const SIZE = [0, 1, 2].map((c) => NET.level.filter((l) => l >= c).length), NAMES = ['맨 아래층', '가운데 층', '맨 위층'];
	/* 물음과 짝이 맞는 안내문이 있는 물음만 차례로 보여 준다 */
	const SHOW = ASKS.map((q, k) => k).filter((k) => scan(MAP, ASKS[k]).i === askOf(k)), FIRST = 198;

	let ef = $state(1), upper = $state(true), spot = $state.raw<number[]>(ASKS[FIRST]), ask = $state<number | null>(FIRST);
	const f = $derived(find(NET, spot, ef, !upper)), best = $derived(scan(MAP, spot)), hit = $derived(gap(MAP, f.near[0], spot) <= best.d);
	const run = new Runner({ rate: 1.8, step: () => run.count + 1 < f.hops.length });

	/* 멈춰 있을 때는 길 전체를, 재생할 때는 지금까지 온 데를 보인다 */
	const hops = $derived(run.count ? f.hops.slice(0, run.count) : f.hops), whole = $derived(hops.length === f.hops.length);
	const cur = $derived(hops[hops.length - 1]), paths = $derived(trail(hops));
	const seen = $derived(new Set([NET.entry, ...hops.flatMap((h) => h.look)]).size);
	const lost = $derived(whole && !hit);

	const board = $derived([
		{ name: '지도의 자리', dims: 2, miss: measure(NET, ASKS, [ef], !upper)[0].miss },
		{ name: '실제 벡터', dims: 128, miss: (upper ? VEC : VEC_FLAT).miss[ef - 1] }
	].map((b) => ({ ...b, n: b.miss.split('x').length - 1 })));
	const cost = $derived((upper ? VEC : VEC_FLAT).cost[ef - 1]);
	const cells = (miss: string, want: string) => Array.from(miss, (m, i) => (m === want ? `M${(i % 25) * 8} ${Math.floor(i / 25) * 8}h6.6v6.6h-6.6z` : '')).join('');

	function go(p: number[], k: number | null = null) { run.reset(); spot = p; ask = k; }
	const other = () => { const i = SHOW.indexOf(ask ?? -1), k = SHOW[(i + 23) % SHOW.length]; go(ASKS[k], k); };
	const move = (x: number, y: number) => go([clamp(x, 0.01, WIDE - 0.01), clamp(y, 0.01, 0.99)]);
	/** 어느 층을 눌러도 그 자리로 옮긴다 */
	function press(p: { x: number; y: number }) { const l = PLANES.find((q) => p.y >= q.y && p.y <= q.y + q.h); if (l) move(p.x, (p.y - l.y) / l.h); }

	let held = $state(false);
	function drag(e: PointerEvent, s: Scale) { if (!held) return; const svg = (e.currentTarget as SVGElement).ownerSVGElement!, b = svg.getBoundingClientRect(); move(s.ix(((e.clientX - b.left) / b.width) * s.w), s.iy(((e.clientY - b.top) / b.height) * s.h)); }
	function key(e: KeyboardEvent) { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key]; if (!d) return; e.preventDefault(); const k = e.shiftKey ? 0.08 : 0.016; move(spot[0] + d[0] * k, spot[1] + d[1] * k); }

	const X = (s: Scale, i: number) => s.x(MAP.x[2 * i]), Y = (s: Scale, i: number, c: number) => s.y(PLANES[c].y + MAP.x[2 * i + 1] * PLANES[c].h);
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, u = clamp(s.w / 600, 0.62, 1);
		const dot = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
		PLANES.forEach((p, l) => {
			g.globalAlpha = upper || !l ? 1 : 0.35;
			g.fillStyle = c.paper2; g.fillRect(s.x(0), s.y(p.y + p.h), s.x(WIDE) - s.x(0), s.y(p.y) - s.y(p.y + p.h));
			g.strokeStyle = l ? c.rule2 : c.rule; g.lineWidth = l ? 0.9 : 0.8; g.beginPath();
			NET.links[l].forEach((a, i) => { for (const j of a) if (i < j || !NET.links[l][j].includes(i)) { g.moveTo(X(s, i), Y(s, i, l)); g.lineTo(X(s, j), Y(s, j, l)); } });
			g.stroke();
			g.fillStyle = l ? c.ink3 : c.rule2;
			NET.links[l].forEach((_, i) => dot(X(s, i), Y(s, i, l), [1.9, 2.3, 3][l] * u));
		});
		g.globalAlpha = 1;
		/* 거리를 재 본 점과, 그 점을 알려 준 이웃을 잇는 줄 */
		g.strokeStyle = alpha(c.model, 0.42); g.lineWidth = 1; g.beginPath();
		for (const h of hops) for (const e of h.look) { g.moveTo(X(s, h.at), Y(s, h.at, h.layer)); g.lineTo(X(s, e), Y(s, e, h.layer)); }
		g.stroke();
		g.fillStyle = c.model;
		for (const h of hops) { dot(X(s, h.at), Y(s, h.at, h.layer), 3 * u); for (const e of h.look) dot(X(s, e), Y(s, e, h.layer), (h.layer ? 3 : 2.7) * u); }
		/* 지나온 길. 층이 바뀌면 같은 점에서 곧게 내려온다 */
		g.strokeStyle = c.model; g.lineJoin = g.lineCap = 'round';
		paths.forEach(({ layer, path }, k) => {
			g.lineWidth = 3 * u + 0.4; g.beginPath(); path.forEach((i, j) => (j ? g.lineTo(X(s, i), Y(s, i, layer)) : g.moveTo(X(s, i), Y(s, i, layer)))); g.stroke();
			const end = path[path.length - 1], next = paths[k + 1];
			if (next) { g.lineWidth = 1.8; g.setLineDash([2, 5]); g.beginPath(); g.moveTo(X(s, end), Y(s, end, layer)); g.lineTo(X(s, end), Y(s, end, next.layer)); g.stroke(); g.setLineDash([]); }
			g.fillStyle = c.model; g.beginPath(); g.arc(X(s, end), Y(s, end, layer), 5 * u, 0, 7); g.fill(); g.lineWidth = 1.5; g.strokeStyle = c.paper; g.stroke(); g.strokeStyle = c.model;
		});
		if (cur.layer === 0 && ef > 1) { g.lineWidth = 1.4; for (const i of cur.pool) { g.beginPath(); g.arc(X(s, i), Y(s, i, 0), 5.4 * u, 0, 7); g.stroke(); } }
		if (lost) { g.fillStyle = c.good; g.beginPath(); g.arc(X(s, best.i), Y(s, best.i, 0), 5.5 * u, 0, 7); g.fill(); g.lineWidth = 1.5; g.strokeStyle = c.paper; g.stroke(); }
	}
	/** 물음의 고리가 갈래 이름을 덮는가. 덮으면 이름을 고리 아래로 내린다 */
	const under = (s: Scale, t: { x: number; y: number }) => Math.abs(s.x(t.x) - s.x(spot[0])) < 40 && Math.abs(s.y(t.y) - s.y(spot[1])) < 20;
	const from = $derived(NAMES[f.hops[0].layer]);
	const curve = (d: { miss: string[] }) => d.miss.map((m, i) => [i + 1, (201 - m.split('x').length) / 2] as [number, number]);
	const pow = (d: number[]) => d.map((v, i) => [i + 3, v] as [number, number]);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '물음의 자리 (끌어서 옮김)', mark: 'ring' }, { tone: 'rule2', text: '안내문 한 장' }, { tone: 'model', text: '거리를 재 본 안내문' }, { tone: 'model', text: '지나온 길', mark: 'line' },
		...(ef > 1 ? [{ tone: 'model', text: '들고 있는 후보', mark: 'ring' } as const] : []), ...(lost ? [{ tone: 'good', text: '놓친 정답' } as const] : [])
	]}
	predict={{
		ask: '이 지도에서는 안내문 1,000장 가운데 서른 장 남짓만 재 봅니다. 안내문이 백만 장으로 1,000배 늘면 재 보는 수는 몇 배가 될까요?',
		options: ['1,000배', '30배쯤', '두 배가 안 된다'],
		answer: 2,
		because: '안내문이 여덟 배 늘 때마다 층이 하나쯤 더 생기고, 층마다 열 장쯤만 더 재면 됩니다. 평면에 고르게 뿌린 점으로 재어 보니 천 개일 때 36개, 백만 개일 때 67개였습니다.',
		check: '식 옆의 아래쪽 그래프에서 오른쪽 끝을 보세요.'
	}}
	change={{ from: 'rag', text: '안내문을 한 장씩 모두 재지 않고, 이웃끼리 이어 둔 줄을 따라가며 일부만 잽니다.' }}
	tries={[
		{ title: '후보 하나로 놓치는 물음', look: '어린이집 예약을 물었는데 장난감방 안내문을 가져왔습니다. 둘레에 더 가까운 점이 없어 거기서 멈췄습니다. 초록 점이 진짜 가장 가까운 안내문입니다. 후보 수를 2로 올리면 찾습니다.', run: () => { ef = 1; upper = true; go(ASKS[85], 85); } },
		{ title: '위층 없이 찾기', look: '맨 아래층의 짧은 줄만 따라 잔걸음으로 건너갑니다. 같은 물음에 30장이면 되던 것이 87장으로 늘어납니다.', run: () => { ef = 1; upper = false; go(ASKS[FIRST], FIRST); run.rate = 3; run.play(); } },
		{ title: '벡터에서도 덜 놓치게 하기', look: '후보를 16개로 늘렸습니다. 벡터로 찾을 때 놓치는 물음이 200개 가운데 108개에서 4개로 줄어듭니다. 대신 물음 하나에 평균 41장 재던 것을 141장 재야 합니다.', run: () => { ef = 16; upper = true; go(ASKS[FIRST], FIRST); } }
	]}
	pre="실제 벡터로 찾은 결과, 식 옆의 그래프"
	data="안내문 1,000장과 물음 200개 (직접 만듦, CC0). 벡터는 글자 조각을 세어 만들었습니다."
>
	{#snippet intro()}
		<p>지어낸 안내문 1,000장을 글이 닮은 것끼리 가까이 놓았습니다. 물음과 가장 가까운 한 장을 찾으려는데, 한 장씩 모두 재면 느립니다. 이웃끼리 미리 줄로 이어 두고 그 줄을 따라가 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lay">
			<Plot x={[0, WIDE]} y={[-0.005, TALL]} aspect={WIDE / (TALL + 0.005)} maxHeight={600} axes={false} label="안내문 1,000장이 세 층으로 이어진 그림. 맨 아래층에 모두 있고 위로 갈수록 듬성하다" cursor="pointer" onpress={press} {draw}>
				{#snippet children(s)}
					{#each PLANES as p, l (l)}<text class="layer" x={s.x(0) + 1} y={s.y(p.y + p.h) - 6}>{NAMES[l]} <tspan>{int(SIZE[l])}장</tspan></text>{/each}
					{#if s.w > 480}{#each CENTERS as t (t.name)}<text class="topic" x={s.x(t.x)} y={s.y(t.y) + (under(s, t) ? 32 : 4)} text-anchor="middle">{t.name}</text>{/each}{/if}
					{#if upper}
						<line class="plumb" x1={s.x(spot[0])} x2={s.x(spot[0])} y1={s.y(PLANES[2].y + spot[1] * PLANES[2].h)} y2={s.y(spot[1]) - 12} />
						{#each [1, 2] as l (l)}<circle class="echo" cx={s.x(spot[0])} cy={s.y(PLANES[l].y + spot[1] * PLANES[l].h)} r="4.5" />{/each}
					{/if}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<g {@attach openSvg} data-grab class={['ask', { held }]} transform="translate({s.x(spot[0])} {s.y(spot[1])})" tabindex="0" role="slider" aria-label="물음의 자리. 화살표 키로 옮깁니다" aria-valuenow={Math.round(spot[0] * 100)} aria-valuetext="가로 {fmt(spot[0], 2)}, 세로 {fmt(spot[1], 2)}"
						onpointerdown={(e) => { held = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); }} onpointermove={(e) => drag(e, s)} onpointerup={() => (held = false)} onpointercancel={() => (held = false)} onkeydown={key}>
						<circle class="reach" r="24" /><circle class="halo" r="17" /><circle class="edge" r="11" /><circle class="ring" r="11" /><circle class="pin" r="2" />
					</g>
				{/snippet}
			</Plot>
			<div class="side">
				<dl>
					<dt class="k-hand">물음 <button type="button" class="other" onclick={other}>다른 물음</button></dt><dd>{ask === null ? '끌어 놓은 자리' : askText(ask)}</dd>
					<dt class="k-model">{whole ? '찾은 안내문' : '지금 가장 가까운 것'}</dt><dd>{noteText(cur.best)}</dd>
					{#if lost}<dt class="k-good">놓친 정답</dt><dd>{noteText(best.i)}</dd>{/if}
				</dl>
				<div class="count">
					<p><b class="num">{seen}장</b> 재 봄 <small>1,000장 가운데</small></p>
					<div class="bar" aria-hidden="true"><i style:width="{(seen / COUNT) * 100}%"></i></div>
				</div>
				<div class="boards">
					<h3>물음 200개를 모두 찾으면</h3>
					{#each board as b (b.name)}
						<div>
							<p>{b.name} <small>숫자 {b.dims}개</small><b class={['num', { bad: b.n }]}>{b.n}번 놓침</b></p>
							<svg viewBox="-0.5 -0.5 199.6 63.6" role="img" aria-label="{b.name}로 찾은 물음 200개 가운데 {b.n}개를 놓쳤습니다"><path class="ok" d={cells(b.miss, '.')} /><path class="no" d={cells(b.miss, 'x')} /></svg>
						</div>
					{/each}
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="따라가기" step="한 걸음" />
		<Slider label="한 번에 들고 갈 후보 수" bind:value={ef} min={1} max={16} f={(v) => `${v}개`} onchange={() => run.reset()} />
		<Toggle label="위층 쓰기" bind:checked={upper} onchange={() => run.reset()} />
	{/snippet}

	{#snippet now()}
		{#if !whole}
			<p><b>{NAMES[cur.layer]}.</b> {cur.look.length ? `이웃 ${cur.look.length}장의 거리를 새로 쟀습니다.` : '이웃을 이미 모두 재 보았습니다.'} {f.hops[hops.length].layer !== cur.layer ? '더 가까운 이웃이 없어 같은 점에서 한 층 내려갑니다.' : cur.layer || ef === 1 ? '가장 가까운 이웃으로 옮겨 갑니다.' : '들고 있는 후보 가운데 가까운 것부터 그 이웃을 살핍니다.'}</p>
			<p>지금까지 <b class="num">{seen}장</b>을 재 보았습니다.</p>
		{:else}
			<p>{from}에서 출발해 {f.hops.length}번 이웃을 살피며 안내문 <b class="num">{seen}장</b>의 거리를 쟀습니다. {hit ? '1,000장을 모두 재어 고른 것과 같은 안내문을 찾았습니다.' : '모두 재 보면 초록 점이 더 가깝습니다. 둘레에 더 가까운 점이 없는 곳에서 멈춰 버렸습니다.'}</p>
			<p>같은 방법으로 물음 200개를 찾으면 지도에서는 {board[0].n ? `${board[0].n}번 놓칩니다` : '하나도 놓치지 않습니다'}. 컴퓨터가 실제로 견주는 것은 글 한 장을 숫자 128개로 바꾼 벡터이고, 벡터에서는 <b class="num">{board[1].n}번</b> 놓칩니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>안내문마다 가까운 이웃 몇 장과 미리 줄로 이어 둡니다. 찾을 때는 맨 위층의 정해진 점에서 출발합니다. 이웃들의 거리를 재고, 물음에 가장 가까운 이웃으로 옮겨 갑니다. 더 가까운 이웃이 없으면 같은 점에서 한 층 내려갑니다.</p>
		<p>위층에는 여덟 장에 한 장꼴로만 올라가 있어서 줄이 깁니다. 위에서는 성큼성큼 건너뛰고 아래에서는 잔걸음으로 다가갑니다. 맨 아래층에서는 가까운 <b>후보를 여러 개</b> 들고 가며 그 이웃까지 살핍니다. 하나만 들고 가면 막다른 곳에서 멈추기 쉽습니다.</p>
		<p>컴퓨터가 글을 견줄 때는 평면의 자리가 아니라 숫자를 길게 늘어놓은 <b>벡터</b>를 씁니다. 여기서는 안내문 한 장이 숫자 128개이고, 지도는 그것을 눈에 보이게 눌러 편 그림입니다. 평면에서는 움직일 방향이 둘뿐이지만 벡터에서는 훨씬 많아서, 이웃 몇 장만 보고는 가까운 쪽을 알기 어렵습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`d(\hand{q},\model{p})=\sqrt{\sum_{i=1}^{D}\left(\hand{q_i}-\model{p_i}\right)^2}`} say="물음 q와 안내문 p의 거리는, 숫자마다 뺀 값을 제곱해 모두 더한 것의 제곱근">
			안내문 한 장을 재려면 <span class="k-hand">물음</span>과 <span class="k-model">안내문</span>의 숫자를 하나씩 빼서 제곱하고, 모두 더한 뒤 제곱근을 구합니다. <M t={itex`D`} say="디" />는 숫자의 개수로, 지도에서는 2개, 벡터에서는 128개입니다.
		</Formula>
		<Formula html={tex`\underbrace{1000\times128}_{\text{모두 재기}}=128{,}000\ \longrightarrow\ \model{\live{n}{41}}\times128=\model{\live{m}{5{,}248}}`} live={{ n: Math.round(cost), m: int(Math.round(cost) * 128) }} say="천 장을 모두 재면 곱셈 12만 8천 번, 줄을 따라가면 재 본 수 곱하기 128번">
			벡터로 찾을 때 물음 하나에 드는 곱셈의 수입니다. 지금 후보 수에서는 평균 {Math.round(cost)}장만 잽니다.
		</Formula>
		<Formula html={tex`P(\text{층}\ge \ell)=\frac{1}{8^{\,\ell}}\ :\quad 1000\to\live{b}{129}\to\live{c}{10}`} live={{ b: SIZE[1], c: SIZE[2] }} say="안내문이 l층 이상에 올라갈 확률은 8의 l제곱분의 1">
			안내문을 넣을 때마다 주사위를 굴리듯 8분의 1의 확률로 한 층씩 올립니다. 백만 장이면 층이 여덟 개쯤 생깁니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="후보 수에 따라 물음 200개 가운데 찾은 비율" series={[{ name: '지도의 자리', data: curve(upper ? ON_MAP : ON_MAP_FLAT), tone: 'ink3' }, { name: '실제 벡터', data: curve(upper ? VEC : VEC_FLAT), tone: 'model' }]} x={[1, 16]} y={[40, 113]} height={210} xlabel="한 번에 들고 갈 후보 수" ylabel="찾은 비율" fy={(v) => `${v}%`} vline={{ at: ef, text: `지금 ${ef}개` }} />
		<Chart label="안내문의 수에 따라 재 보는 수" series={[{ name: '여러 층', data: pow(GROW.tall), tone: 'model' }, { name: '맨 아래층만', data: pow(GROW.flat), tone: 'ink3' }]} x={[3, 6]} zero height={200} xlabel="점의 수 (평면에 고르게 뿌림, 후보 4개)" ylabel="재 본 수" fx={(v) => ({ 3: '1,000', 4: '1만', 5: '10만', 6: '100만' })[v] ?? ''} />
	{/snippet}

	{#snippet limit()}
		<p>빠르지만 가장 가까운 것을 꼭 찾는다는 보장은 없습니다. 하나도 놓치면 안 되는 일이라면 모두 재야 합니다. 이어 둔 줄도 함께 기억해야 해서 메모리가 더 듭니다.</p>
		<p>위층이 얼마나 덜어 주는지는 자료에 따라 다릅니다. 평면에서는 크게 줄지만, 이 안내문의 벡터로 재면 위층을 빼도 후보 하나일 때 41장이 43장이 될 뿐이었습니다. 여기 쓴 벡터는 글자 조각을 세어 만든 작은 것입니다. 언어 모델로 만드는 벡터는 숫자가 수백 개에서 수천 개입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2016년 3월 말코프와 야슈닌이 아주 많은 자료에서 가까운 이웃을 빠르게 찾으려고 발표했습니다. 말코프 등이 2012년에 내놓은 ‘작은 세상’ 그래프 탐색에 층을 여러 개 쌓은 구조를 더했습니다. 이 방법의 이름 HNSW에서 H는 층(Hierarchical), NSW는 앞선 방법의 이름입니다.</p>
	{/snippet}
</Sim>

<style>
	.lay { display: grid; grid-template-columns: minmax(0, 1fr) 204px; gap: 26px; align-items: start; }
	.layer { font-size: 13px; font-weight: 600; fill: var(--ink); }
	.layer tspan { font-weight: 400; fill: var(--ink2); }
	.topic { font-size: 12px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper2); stroke-width: 3.5px; pointer-events: none; }
	.plumb { stroke: var(--hand); stroke-width: 1.4; stroke-dasharray: 3 4; pointer-events: none; }
	.echo { fill: none; stroke: var(--hand); stroke-width: 2; pointer-events: none; }
	.ask { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.reach { fill: transparent; }
	.halo { fill: var(--hand); opacity: 0; transition: opacity 0.15s; }
	.ask:hover .halo, .ask:focus-visible .halo, .held .halo { opacity: 0.18; }
	.edge { fill: none; stroke: var(--paper); stroke-width: 6; }
	.ring { fill: none; stroke: var(--hand); stroke-width: 3; }
	.pin { fill: var(--hand); }
	.side { display: grid; gap: 18px; font-size: 15px; line-height: 1.45; }
	dl { margin: 0; min-height: 176px; }
	dt { display: flex; align-items: center; justify-content: space-between; min-height: 26px; font-size: 14px; font-weight: 600; }
	dd { margin: 0 0 9px; }
	dt:first-child + dd { margin-top: 4px; }
	.other { padding: 3px 9px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font: inherit; font-size: 13px; font-weight: 550; color: var(--hand-ink); white-space: nowrap; cursor: pointer; }
	.other:hover { border-color: var(--hand); }
	.count p { margin: 0 0 7px; }
	.count b { font-size: 26px; font-weight: 650; letter-spacing: -0.01em; }
	small { font-size: 13px; color: var(--ink2); }
	.bar { height: 10px; background: var(--paper2); box-shadow: inset 0 0 0 1px var(--rule); }
	.bar i { display: block; height: 100%; background: var(--model); }
	.boards { display: grid; gap: 10px; }
	.boards h3 { margin: 0; font-size: 15px; font-weight: 600; }
	.boards p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; margin: 0 0 4px; font-size: 14px; }
	.boards b { margin-left: auto; font-weight: 600; }
	.bad { color: var(--err-ink); }
	.boards svg { display: block; width: 100%; }
	.ok { fill: var(--rule2); opacity: 0.6; }
	.no { fill: var(--err); }
	@media (max-width: 760px) {
		.lay { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.side { gap: 14px; }
		dl { min-height: 0; }
		dd { margin: 0 0 6px; }
		.other { min-height: 38px; padding: 0 13px; font-size: 14px; }
		.boards { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 16px; }
		.boards h3 { grid-column: 1 / -1; }
		.boards small { display: none; }
		.layer { font-size: 12px; }
	}
</style>
