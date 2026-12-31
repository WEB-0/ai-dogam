<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Choice, Formula, Runner, tex, fmt, int, mark, theme, paintField, rgba, clamp, GROUP, MARKS, type Scale } from '#kit';
	import { kmeans } from '../../worlds/clusters/kmeans';
	import { FROM, HOME, LONE, MISS, WALK, apart, cuts, enlarge, link, ncut, onward, pieces, settle, steady, swap, type Pt, type Walk } from './algo';

	const ME = WALK.length; // 주황 사람의 번호
	let near = $state(8);
	let me = $state.raw<Pt>(HOME);
	let extra = $state(false);
	let where = $state<'new' | 'old'>('new');
	let going = $state.raw<(Walk & { end: boolean }) | null>(null); // 모이는 중

	const all = $derived([...WALK, me, ...(extra ? LONE : [])]);
	const view = $derived(extra ? { x: [0, 190] as [number, number], y: [-8, 104] as [number, number] } : { x: [7, 183] as [number, number], y: [-5, 101] as [number, number] });
	const lines = $derived(link(all, near));
	const part = $derived(pieces(lines));
	const slow = $derived(part.count > 1 ? null : steady(lines));
	/* 처음 크기로 키워 그린다. 겹친 사람을 비켜 세울 자리는 떠나자마자가 아니라 열 번 옮기는 동안 조금씩 낸다 */
	const crowd = $derived.by(() => { const n = new Array<number>(part.count).fill(0); for (const k of part.of) n[k]++; return n; });
	const rim = (i: number) => (part.count > 1 ? 2.4 * Math.sqrt(crowd[part.of[i]]) : 14); // 한자리에 겹친 토막은 사람이 많을수록 넓게 퍼진다 (m)
	const ease = (turns: number) => Math.min(1, turns / 10);
	const grow = (seats: readonly Pt[], t = 1) => enlarge(lines, all, seats, [[view.x[0], view.y[0]], [view.x[1], view.y[1]]], rim, t);
	const goal = $derived(grow(settle(lines, all, part, slow)).seats);
	const seen = $derived.by(() => { if (!going || going.end) return { seats: goal, times: 1 }; const g = grow(going.seats, ease(going.turns)); return { seats: g.seats, times: g.times * going.times }; });
	const done = $derived(!going || going.end);

	function halve(pts: readonly Pt[]) {
		const m = kmeans(pts, 2, 14), z = swap(m.group);
		return { group: m.group.map((g) => g ^ z), centers: z ? [m.centers[1], m.centers[0]] : m.centers };
	}
	const ways = $derived({ new: halve(goal), old: halve(all) });
	const team = $derived(ways[where]);
	const miss = $derived(FROM.map((_, i) => i).filter((i) => team.group[i] !== FROM[i]));
	const cut = $derived(cuts(lines, team.group));
	const score = $derived(ncut(lines, team.group, 2));
	const total = $derived(lines.reduce((s, l) => s + l.length, 0) / 2);
	/* 주황 사람 말고도 두 산책로를 바로 잇는 줄이 있는지 */
	const across = $derived(cuts(lines, FROM).filter(([i, j]) => i < ME && j < ME).length);
	/* 토막이 둘이고 그 둘이 바로 두 산책로인지 */
	const apartAlready = $derived(part.count === 2 && FROM.every((f, i) => (part.of[i] === part.of[0]) === (f === FROM[0])));
	/* 두 산책로의 한가운데 사이가, 산책로마다 퍼진 정도의 몇 배인지 */
	const gap = $derived.by(() => {
		const c = [0, 1].map((f) => { const q = seen.seats.filter((_, i) => i < ME && FROM[i] === f); return [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length]; });
		return Math.hypot(c[0][0] - c[1][0], c[0][1] - c[1][1]) / (FROM.reduce((s, f, i) => s + Math.hypot(seen.seats[i][0] - c[f][0], seen.seats[i][1] - c[f][1]), 0) / ME);
	});

	const run = new Runner({
		rate: 5,
		step() {
			where = 'new';
			if (!going) { going = { seats: all, turns: 0, times: 1, end: false }; return true; }
			/* 처음에는 한 번씩, 뒤로 갈수록 여러 번씩 건너뛰며 보인다 */
			const next = onward(lines, all, going, Math.max(going.turns + 1, Math.round(going.turns * 1.25))), a = seen.seats, b = grow(next.seats, ease(next.turns)).seats;
			/* 약한 곳 둘의 세기가 거의 같으면 모양이 아주 느리게 바뀐다. 그때는 2만 번에서 그치고 끝 모양을 보인다 */
			const end = next.turns > 20000 || !b.some((p, i) => Math.hypot(p[0] - a[i][0], p[1] - a[i][1]) > 0.1);
			going = { ...next, end };
			return !end;
		},
		reset() { going = null; }
	});
	function free() { run.pause(); run.count = 0; run.done = false; going = null; }
	function go(k: number, how: 'new' | 'old' = 'new', more = false) { free(); near = k; where = how; me = HOME; extra = more; }

	const size = (s: Scale) => clamp(1.7 * s.ux, 2.8, 5);
	function tint(g: CanvasRenderingContext2D, s: Scale) {
		const c = [0, 1].map((k) => rgba(s.c[GROUP[k]], theme.dark ? 0.24 : 0.15)), [a, b] = team.centers;
		paintField(g, s, (x, y) => c[(x - a[0]) ** 2 + (y - a[1]) ** 2 <= (x - b[0]) ** 2 + (y - b[1]) ** 2 ? 0 : 1], 2);
	}
	function draw(g: CanvasRenderingContext2D, s: Scale, at: readonly Pt[], here: 'new' | 'old') {
		const c = s.c, r = size(s), bad = new Set(done && here === 'old' ? miss : []);
		if (done && where === here) tint(g, s);
		g.lineCap = 'round'; g.lineWidth = 1; g.strokeStyle = c.ink3; g.globalAlpha = clamp(260 / total, 0.14, 0.5);
		g.beginPath(); lines.forEach((l, i) => { for (const j of l) if (j > i && i !== ME && j !== ME) { g.moveTo(at[i][0], at[i][1]); g.lineTo(at[j][0], at[j][1]); } }); g.stroke(); g.globalAlpha = 1;
		g.strokeStyle = c.hand; g.lineWidth = 1.5; g.beginPath(); for (const j of lines[ME]) { g.moveTo(at[ME][0], at[ME][1]); g.lineTo(at[j][0], at[j][1]); } g.stroke();
		if (done && cut.length) {
			const many = cut.length > 24; g.strokeStyle = c.ink; g.lineWidth = many ? 1 : 2.5;
			if (many) g.globalAlpha = clamp(30 / cut.length, 0.3, 0.8); else { g.lineCap = 'butt'; g.setLineDash([5, 4]); }
			g.beginPath(); for (const [i, j] of cut) { g.moveTo(at[i][0], at[i][1]); g.lineTo(at[j][0], at[j][1]); } g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
		}
		at.forEach(([x, y], i) => {
			if (i === ME) return;
			if (bad.has(i)) { g.beginPath(); g.arc(x, y, r + 3, 0, 7); g.strokeStyle = c.err; g.lineWidth = 2; g.stroke(); }
			const k = team.group[i]; if (done) mark(g, x, y, r, c[GROUP[k]], c.paper, MARKS[k]); else mark(g, x, y, r, c.ink3, c.paper);
		});
	}
	const spots = (s: Scale, p: readonly Pt[]) => p.map((q): Pt => [s.x(q[0]), s.y(q[1])]);
	/* 겹친 사람은 옆으로 비켜 세운다 */
	const seated = (s: Scale) => { const p = spots(s, seen.seats), r = size(s), t = going ? ease(going.turns) : 1; return t ? apart(p, t * r * 1.75, ME, t * (8 + r), [s.l + r + 1, s.r - r - 1, s.t + r + 1, s.b - r - 1]) : p; };
	const mine = $derived(done ? GROUP[team.group[ME]] : 'ink3');
	const other = $derived(where === 'new' ? 'old' : 'new');
	let width = $state(900);
	const high = $derived(width < 560 ? 208 : 280);
	const [l2, l3] = $derived(slow ? slow.value : [1, 1]);
</script>

<Sim
	legend={[
		...(done ? [{ tone: 'c1', text: '한 무리' }, { tone: 'c2', text: '다른 무리', mark: 'tri' }] as const : [{ tone: 'ink3', text: '사람' }] as const),
		{ tone: 'ink3', text: '이은 줄', mark: 'line' },
		...(done && cut.length ? [{ tone: 'ink', text: '나누며 끊은 줄', mark: cut.length > 24 ? 'line' : 'dash' }] as const : []),
		{ tone: 'hand', text: '끌어서 옮길 수 있는 사람', mark: 'ring' },
		...(done && miss.length ? [{ tone: 'err', text: '맞은편과 묶인 사람', mark: 'ring' }] as const : [])
	]}
	predict={{
		ask: '지금은 저마다 가까운 8명에게 줄을 이었습니다. 30명에게 이어 줄을 훨씬 촘촘하게 하면 어떻게 될까요?',
		options: ['아는 것이 많아져 더 잘 나뉜다', '달라지지 않는다', '두 산책로가 섞이기 시작한다'],
		answer: 2,
		because: '30명을 채우려면 대부분 맞은편 산책로까지 줄을 이어야 합니다. 두 산책로 사이에 줄이 300개 넘게 놓여 더는 가장 약한 곳이 아니게 되고, 산책로 끝에 선 14명이 맞은편과 묶입니다.',
		check: '이웃 수를 30명까지 올려 보세요.'
	}}
	change={{ from: 'dbscan', text: '줄로 이어지기만 하면 한 무리로 보는 대신, 모두 이어져 있어도 줄이 가장 드문 곳을 찾아 끊습니다.' }}
	tries={[
		{ title: '원래 자리에서 K-평균으로 나누기', look: '두 산책로의 끝이 곧은 선에 잘려 25명이 맞은편과 묶입니다. 끊은 줄도 22개로, 모은 자리에서 나눌 때의 2개보다 훨씬 많습니다.', run: () => go(8, 'old') },
		{ title: '이웃 수를 30명으로', look: '맞은편까지 줄이 이어져 모은 자리에 틈이 보이지 않습니다. 줄 202개를 끊고도 산책로 끝에 선 14명이 맞은편과 묶입니다.', run: () => go(30) },
		{ title: '이웃 수를 2명으로', look: '줄이 모자라 다섯 토막이 났습니다. 산책로가 아니라 토막을 묶어 나누게 되어 43명이 맞은편과 묶입니다.', run: () => go(2) },
		{ title: '외따로 있는 사람들까지 넣기', look: '외따로 있는 사람들이 여기저기 다리를 놓아 산책로 중간이 더 약한 곳이 되었습니다. 40명이 맞은편과 묶입니다. 외톨이를 빼 두는 DBSCAN은 이 사람들을 모두 제대로 나눴습니다.', run: () => go(8, 'new', true) }
	]}
	pre="이웃 수에 따른 그래프(주황 사람이 처음 자리에 있을 때)"
	data="공원 사람들의 자리는 설명하려고 만든 것입니다"
>
	{#snippet intro()}
		<p>굽은 산책로 둘에 사람들이 늘어서 있습니다. 가까운 중심에 붙이는 <span class="one">K-평균</span>은 이런 길을 중간에서 자릅니다. 이번에는 자리 대신 줄을 봅니다. 가까운 사람끼리 줄로 잇고, 줄을 따라 한데 모읍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pair" bind:clientWidth={width}>
			<div>
				<h3>원래 자리</h3>
				<Plot {...view} square axes={false} aspect={1.6} maxHeight={high} draw={(g, s) => draw(g, s, spots(s, all), 'old')} label="공원에 있는 사람들을 위에서 보고 가까운 사람끼리 줄로 이은 그림">
					{#snippet children(s)}
						<Handle {s} x={me[0]} y={me[1]} r={7} tone={mine} label="끌어서 옮길 수 있는 사람" onmove={(p) => { free(); me = [p.x, p.y]; }} />
						<path class="bar" d="M{s.r - 6 - 20 * s.ux} {s.b - 8}v5h{20 * s.ux}v-5" /><text class="unit" x={s.r - 6 - 10 * s.ux} y={s.b - 12} text-anchor="middle">20 m</text>
					{/snippet}
				</Plot>
			</div>
			<div>
				<h3>줄로 이어진 사람끼리 모은 자리</h3>
				<Plot {...view} square axes={false} aspect={1.6} maxHeight={high} draw={(g, s) => draw(g, s, seated(s), 'new')} label="같은 사람들을 줄로 이어진 사람끼리 모아 놓은 그림">
					{#snippet children(s)}
						{const p = $derived(seated(s)[ME])}
						<circle class="me" cx={p[0]} cy={p[1]} r="6" style:fill="var(--{mine})" />
					{/snippet}
				</Plot>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="줄 당겨 모으기" />
		<Slider label="이을 이웃 수" bind:value={near} min={2} max={30} f={(v) => v + '명'} onchange={free} />
		<Choice label="K-평균으로 나누는 자리" value={where} options={[{ value: 'new', label: '모은 자리' }, { value: 'old', label: '원래 자리' }]} onchange={(v) => { free(); where = v; }} />
	{/snippet}

	{#snippet now()}
		{#if going && !going.turns}
			<p>오른쪽에도 원래 자리대로 세웠습니다. 이제 모두가 한꺼번에, 줄로 이어진 사람들의 평균 자리로 옮깁니다.</p>
		{:else if going && !going.end}
			<p>모두가 줄로 이어진 사람들의 평균 자리로 <b class="num">{int(going.turns)}</b>번 옮겼습니다.{seen.times > 1.05 ? ` 옮길수록 그림이 줄어들어 ${fmt(seen.times, 1)}배로 키워 그렸습니다.` : ''}</p>
			{#if gap > 3 && !miss.length}<p>같은 산책로 사람끼리는 모이는데, 줄이 드문 두 산책로 사이는 벌어진 채로 남습니다.</p>{/if}
		{:else}
			{#if going}<p>{int(going.turns)}번 옮기자 모양이 더 바뀌지 않아 멈췄습니다.</p>{/if}
			<p>{all.length}명을 줄 {int(total)}개로 이었습니다. {apartAlready ? '두 산책로 사이에는 줄이 하나도 없습니다.' : part.count > 1 ? `줄이 모자라 ${part.count}토막으로 끊겨 있습니다.` : across || extra ? '모두 한 덩어리로 이어져 있습니다.' : '주황 사람이 다리가 되어 모두 한 덩어리로 이어져 있습니다.'}</p>
			<p>{where === 'new' ? '모은 자리' : '원래 자리'}에서 둘로 나누{#if cut.length}면 줄 <b class="num">{int(cut.length)}</b>개를 끊게 됩니다.{:else}어도 끊을 줄이 없습니다.{/if}{miss.length ? '' : ' 두 산책로가 그대로 갈라집니다.'}</p>
			{#if miss.length}<p class="k-err"><b class="num">{miss.length}</b>명이 맞은편 산책로와 묶입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>저마다 가장 가까운 몇 명에게 <b>줄</b>을 잇습니다. 그다음부터는 거리를 보지 않고 줄만 봅니다. 모두가 한꺼번에, 줄로 이어진 사람들의 평균 자리로 옮겨 섭니다. 이것을 되풀이하면 줄이 촘촘한 무리는 금세 한곳에 모이고, 줄이 드문 곳은 벌어진 채로 남습니다.</p>
		<p>더 옮겨도 모양이 바뀌지 않으면, 그 자리에서 K-평균으로 둘로 나누고 두 무리를 잇던 줄을 <b>끊습니다</b>. 옮길 때마다 그림이 줄어드니 처음 크기로 키워서 봅니다. 한자리에 겹친 사람은 옆으로 비켜 세워 그렸습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\lambda}\,u_i=\frac{1}{d_i}\sum_{j\sim i}u_j,\qquad \model{\lambda}=\model{\live{l}{0.0000}}`} live={{ l: fmt(l2, 4) }} say="람다 곱하기 유 아이는, 사람 아이와 줄로 이어진 사람들의 유를 평균 낸 값">
			u는 저마다 선 위치를 한가운데에서 잰 값이고, d는 그 사람에게 달린 줄의 수입니다. 오른쪽은 사람 i와 줄로 이어진 사람 j들의 u를 평균 낸 것입니다. 평균 자리로 옮겨도 모두가 똑같이 <span class="k-model">λ배</span>가 될 뿐이면 모양은 그대로입니다. 이런 배치를 <b>고유벡터</b>, λ를 <b>고유값</b>이라고 합니다. 고유값을 모은 것을 스펙트럼이라고 해서 이 방법의 이름이 되었습니다.
			{#if slow}지금 두 무리 사이는 한 번 옮길 때 {fmt((1 - l2) * 100, 1)}%씩 줄어듭니다. 다음으로 오래가는 배치는 {fmt((1 - l3) * 100, 1)}%씩 줄어서 먼저 사라집니다.{:else}지금은 토막 사이에 줄이 없어서, 아무리 옮겨도 가까워지지 않습니다.{/if}
		</Formula>
		<Formula html={tex`\text{Ncut}=\frac{\live{c}{0}}{\ca{\live{a}{1}}}+\frac{\live{d}{0}}{\cb{\live{b}{1}}}=\live{v}{0.0000}`} live={{ c: int(score.cut), a: int(score.ends[0]), d: int(score.cut), b: int(score.ends[1]), v: fmt(score.value, 4) }} say="엔컷은 끊은 줄 수를 무리마다 달린 줄의 수로 나누어 더한 값">
			끊은 곳이 얼마나 약했는지 재는 값입니다. 위의 수는 끊은 줄이고, 아래의 수는 그 무리 사람마다 달린 줄의 수를 더한 것입니다. 적게 끊고 두 무리가 고르게 클수록 작습니다. {other === 'old' ? '원래 자리' : '모은 자리'}에서 나누면 {fmt(ncut(lines, ways[other].group, 2).value, 4)}입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="이웃 수에 따라 맞은편과 묶인 사람 수" series={[{ name: '맞은편과 묶인 사람', data: MISS, tone: 'err' }]} zero height={230} xlabel="이을 이웃 수 (명)" ylabel="맞은편과 묶인 사람 (명)" x={[2, 30]} vline={{ at: near, text: `지금 ${near}명` }} />
	{/snippet}

	{#snippet limit()}
		<p>이을 이웃 수가 알맞아야 합니다. 여기서는 6명에서 15명 사이면 모두 제대로 나뉘지만, 그보다 적으면 산책로 중간에도 약한 곳이 생겨 엉뚱한 데를 끊고, 많으면 두 산책로가 이어집니다. 무리가 몇 개인지도 사람이 정합니다.</p>
		<p>알아보기 쉽게 사람들을 조금씩 옮겨 보았지만, 실제 프로그램은 고유벡터를 곧바로 계산합니다. 그 답도 가장 약한 곳을 어림한 것입니다. 나누는 방법을 모두 따져 보면 정확히 알 수 있지만, 가짓수가 너무 많습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1997년 스젠보와 지텐드라 말릭은 사진을 의미 있는 영역으로 나누는 문제를 점과 선으로 된 그래프를 자르는 문제로 바꾸어 풀었습니다. 그래프를 고유벡터로 나누는 생각은 1973년 도너스와 호프먼, 피들러의 연구에서 먼저 나왔습니다. 고유벡터로 얻은 자리에서 K-평균으로 나누는 지금의 꼴은 2001년 앤드루 응, 마이클 조던, 야이르 와이스의 논문으로 널리 알려졌습니다.</p>
	{/snippet}
</Sim>

<style>
	.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
	h3 { font-size: 14px; font-weight: 600; line-height: 1.4; margin: 0 0 4px; color: var(--ink2); }
	.one { white-space: nowrap; }
	.me { stroke: var(--hand); stroke-width: 3; pointer-events: none; }
	.bar { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.unit { font-size: 13px; fill: var(--ink3); }
	@media (max-width: 640px) { .pair { grid-template-columns: minmax(0, 1fr); gap: 6px; } }
</style>
