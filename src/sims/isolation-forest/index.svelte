<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Btn, Formula, Runner, tex, fmt, rng, alpha, mark, type Scale } from '#kit';
	import DayMap from '../../worlds/verdict/DayMap.svelte';
	import DayNote from '../../worlds/verdict/DayNote.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, DAYS, find, short, type Day } from '../../worlds/verdict/days.ts';
	import { cells, tint } from '../../worlds/verdict/paint.ts';
	import { deepen, grow, path, score, usual, type Box, type Cut } from './algo.ts';

	const N = DAYS.length, MAX = 100, ALL = 99, HOME = 47;
	const X = Float64Array.from(DAYS, (q) => q.x), Y = Float64Array.from(DAYS, (q) => q.y);
	const LONE = find('2018-04-23'), CROWD = find('2018-09-10');

	let seed = $state(HOME);
	/* 지금 몇 번째 나무에서 선을 몇 개 그었는가. cut 이 ALL 이면 끝까지 나눈 것 */
	let t = $state(0), cut = $state(0);
	let a = $state(LONE);
	/* 나무 하나를 골라 들여다보는 중 */
	let solo = $state(false);
	const b = CROWD;

	const forest = $derived.by(() => { const r = rng(seed); return Array.from({ length: MAX }, () => grow(X, Y, r)); });
	const tree = $derived(t ? forest[t - 1] : null);
	const da = $derived(tree ? tree.depth[a] : 0), db = $derived(tree ? tree.depth[b] : 0);
	const ended = $derived(t > 0 && cut >= Math.max(da, db));
	/** 끝까지 나눈 나무의 수 */
	const full = $derived(ended ? t : Math.max(0, t - 1));

	/* 나무를 하나씩 보탤 때마다의 평균 깊이 */
	const track = (i: number) => { let s = 0; return forest.map((q, k) => (s += q.depth[i]) / (k + 1)); };
	const ma = $derived(track(a)), mb = $derived(track(b));
	const means = $derived.by(() => { const v = new Float64Array(N); for (let k = 0; k < full; k++) for (let i = 0; i < N; i++) v[i] += forest[k].depth[i]; return v.map((s) => s / Math.max(1, full)); });
	const top = $derived(full >= 10 ? Array.from(means.keys()).sort((i, j) => means[i] - means[j]).slice(0, 10) : []);

	const run = new Runner({
		rate: 2.2,
		step() {
			solo = false;
			if (!t || ended) { t++; cut = run.playing && t > 2 ? ALL : 1; } else cut++;
			run.rate = t < 2 ? 2.2 : t === 2 ? 7 : 11;
			return !(ended && t >= MAX);
		},
		reset() { t = 0; cut = 0; a = LONE; seed = HOME; solo = false; run.rate = 2.2; }
	});
	function hold() { run.pause(); run.count = t; run.done = t >= MAX && ended; }
	function to(v: number) { t = v; cut = v ? ALL : 0; solo = false; hold(); }
	function set(v: number, day = LONE, look = false) { seed = HOME; a = day; to(v); solo = look; }
	/* 그은 선을 또렷이 보일까, 옅게 보일까, 숨길까. 여러 그루의 평균을 볼 때는 선이 바탕을 가린다 */
	const lines = $derived(!ended || t <= 2 || solo ? 1 : run.playing ? 0.35 : 0);
	/* 무리 속 날이 먼저 혼자 남은 나무 */
	const ODD = 1 + (() => { const r = rng(HOME); for (let k = 0; k < MAX; k++) { const q = grow(X, Y, r); if (q.depth[CROWD] < q.depth[LONE]) return k; } return 0; })();

	/* 나무마다 깊이를 더해 둔 바탕. 나무가 늘면 새 나무만 보탠다 */
	let pile: { key: string; k: number; v: Float32Array } | null = null;
	const strange = $derived(full ? {
		key: `${seed} ${full}`,
		paint(g: CanvasRenderingContext2D, s: Scale) {
			const q = cells(s, 3), key = [seed, q.nx, q.ny].join();
			if (pile?.key !== key || pile.k > full) pile = { key, k: 0, v: new Float32Array(q.nx * q.ny) };
			while (pile.k < full) deepen(forest[pile.k++], q.nx, q.ny, q.x, q.y, pile.v);
			tint(g, s, q, pile.v.map((d) => (score(d / full, N) - 0.42) / 0.32));
		}
	} : undefined);

	/* 지금 나무에서 두 날이 든 칸 */
	const WIDE: Box = [-99, 99, -99, 99];
	const pa = $derived(tree ? path(tree, X[a], Y[a], WIDE) : []), pb = $derived(tree ? path(tree, X[b], Y[b], WIDE) : []);
	const ca = $derived(pa.slice(0, cut)), cb = $derived(pb.slice(0, cut));
	const boxOf = (c: Cut[]) => (c.length ? c[c.length - 1].next : WIDE);
	const inside = (q: Day, [x0, x1, y0, y1]: Box) => q.x > x0 && q.x <= x1 && q.y > y0 && q.y <= y1;
	const faint = $derived.by(() => { if (!t || ended) return undefined; const u = boxOf(ca), v = boxOf(cb); return (q: Day) => !inside(q, u) && !inside(q, v); });
	const leftA = $derived(ca.length ? ca[ca.length - 1].left : N), leftB = $derived(cb.length ? cb[cb.length - 1].left : N);

	function under(g: CanvasRenderingContext2D, s: Scale) {
		if (!t || !lines) return;
		const c = s.c;
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		const box = ([x0, x1, y0, y1]: Box, fill: string) => { const l = Math.max(s.l, s.x(x0)), u = Math.max(s.t, s.y(y1)); g.fillStyle = fill; g.fillRect(l, u, Math.min(s.r, s.x(x1)) - l, Math.min(s.b, s.y(y0)) - u); };
		if (!ended) { box(boxOf(cb), alpha(c.ink, 0.07)); box(boxOf(ca), alpha(c.hand, 0.13)); }
		const rule = (cuts: Cut[], color: string, last: boolean) => cuts.forEach((q, k) => {
			const [x0, x1, y0, y1] = q.box, now = last && k === cut - 1;
			g.strokeStyle = color; g.lineWidth = now ? 3 : 1.6; g.beginPath();
			if (q.axis) { g.moveTo(Math.max(s.l, s.x(x0)), s.y(q.at)); g.lineTo(Math.min(s.r, s.x(x1)), s.y(q.at)); } else { g.moveTo(s.x(q.at), Math.max(s.t, s.y(y1))); g.lineTo(s.x(q.at), Math.min(s.b, s.y(y0))); }
			g.stroke();
		});
		rule(cb, alpha(c.ink, 0.75 * lines), !ended); rule(ca, alpha(c.hand, lines), !ended);
		g.restore();
	}

	/* 오른쪽: 나무마다 몇 번 만에 혼자 남았는지를 점으로 쌓는다. 아래로 갈수록 오래 걸린 것 */
	const DEEP = 26, lane = [0.02, 0.53];
	function piles(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, d = Math.min(6.4, (s.r - s.l) * 0.47 / 17), r = d * 0.46;
		g.strokeStyle = c.rule; g.lineWidth = 1; g.beginPath();
		for (const v of [5, 10, 15, 20, 25]) { g.moveTo(s.l, s.y(v)); g.lineTo(s.r, s.y(v)); }
		g.stroke();
		[a, b].forEach((i, k) => {
			const n = new Uint8Array(64), color = k ? c.ink : c.hand, x0 = s.x(lane[k]), y = (v: number) => s.y(Math.min(DEEP, v));
			for (let q = 0; q < full; q++) { const v = Math.min(DEEP, forest[q].depth[i]), last = ended && q === full - 1; mark(g, x0 + d * (n[v]++ + 0.6), y(v), last ? r * 1.7 : r, last || full < 12 ? color : alpha(color, 0.55)); }
			if (t && !ended) { const own = k ? db : da, v = Math.min(cut, own); g.strokeStyle = color; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0 + 3, s.y(0)); g.lineTo(x0 + 3, y(v)); g.stroke(); mark(g, x0 + 3, y(v), 5.5, cut >= own ? color : c.paper, color); }
			if (full > 1) { const v = (k ? mb : ma)[full - 1]; g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 - 4, s.y(v)); g.lineTo(x0 + (s.r - s.l) * 0.46, s.y(v)); g.stroke(); }
		});
	}
	const curve = (v: number[]) => v.slice(0, full).map((m, k) => [k + 1, m] as const);
	const c0 = usual(N), sa = $derived(full ? ma[full - 1] : c0), sb = $derived(full ? mb[full - 1] : c0);
	const name = $derived(short(DAYS[a])), other = short(DAYS[b]);
	const nth = $derived(t === 1 ? '첫 번째' : t === 2 ? '두 번째' : `${t}번째`);
	const labels = $derived([a, b].map((i, k) => { const n = k ? db : da; return { x: X[i], y: Y[i], text: short(DAYS[i]) + (t && cut >= n && lines === 1 ? ` ${n}번 만에 혼자` : ''), tone: k ? ('ink' as const) : ('hand' as const) }; }));
</script>

<Sim
	legend={[{ tone: 'ink', text: '하루의 기록' }, { tone: 'ink', text: '비가 5mm 이상 온 날', mark: 'ring' }, { tone: 'hand', text: '고른 날 (눌러서 바꾸기)' }, { tone: 'model', text: '짙을수록 빨리 혼자 남는 자리', mark: 'area' }, { tone: 'model', text: '가장 빨리 혼자 남은 10일', mark: 'ring' }]}
	predict={{
		ask: '아무 데나 선을 그어 끝까지 나누기를 되풀이합니다. 뚝 떨어져 있는 4월 23일과 무리 한가운데의 9월 10일 가운데 어느 날이 먼저 혼자 남을까요?',
		options: ['언제나 4월 23일', '대개 4월 23일이지만 가끔은 9월 10일', '운에 맡겼으니 반반'],
		answer: 1,
		because: '외딴 날은 둘레가 넓게 비어 있어서 아무 데나 그은 선도 그 틈에 떨어지기 쉽습니다. 그래도 운이라서, 4,000번 되풀이해 보니 9월 10일이 먼저 혼자 남은 적이 100번에 7번꼴로 있었습니다.',
		check: '‘선 긋기’로 한 번 나눠 본 다음 되풀이한 횟수를 100번까지 올려 두 무더기를 견주어 보세요.'
	}}
	tries={[
		{ title: '100번 되풀이하기', look: '한 번 한 번은 들쭉날쭉한데 두 무더기는 위아래로 뚜렷이 갈립니다. 바탕의 파랑은 무리에서 멀수록 짙습니다. ‘다시 뽑기’를 눌러 선을 모두 새로 그어도 평균은 조금만 움직입니다.', run: () => set(MAX) },
		{ title: '거꾸로 나온 한 번 보기', look: `${ODD}번째에는 무리 속 9월 10일이 먼저 혼자 남았습니다. 이 한 번만 보았다면 엉뚱한 날을 골랐을 것입니다.`, run: () => set(ODD, LONE, true) },
		{ title: '가장 많이 빌려 간 날 고르기', look: '하루에 36,149번 빌려 간 6월 13일도 평균 8번 만에 혼자 남습니다. 너무 적게 빌린 날처럼 너무 많이 빌린 날도 외딴 점입니다. 그림 아래에 나온 그날의 기록에서 까닭을 짐작해 보세요.', run: () => set(MAX, find('2018-06-13')) }
	]}
	data={BIKE_SOURCE}
	pre="예상하기의 답에 적은 4,000번의 결과"
>
	{#snippet intro()}
		<p>점 하나가 서울 공공자전거를 빌려준 하루입니다. 이상한 날을 찾으려고 세로나 가로로 아무 데나 선을 긋고, 고른 날이 든 칸만 남겨 또 긋습니다. 이렇게 끝까지 나눈 것이 나무 한 그루입니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo>
			{#snippet main()}
				<DayMap {strange} {under} {faint} {labels} ring={ended ? top : []} picked={a} onpick={(i) => { if (i !== b) a = i; }} label="기온과 하루 대여 수로 찍은 352일. 아무 데나 그은 선이 두 날을 혼자 남을 때까지 나눈다">
					{#snippet children(s)}<circle class="b" cx={s.x(X[b])} cy={s.y(Y[b])} r="7" />{/snippet}
				</DayMap>
			{/snippet}
			{#snippet side()}
				<Plot x={[0, 1]} y={[DEEP, 0]} axes="y" yticks={[0, 5, 10, 15, 20, 25]} ylabel="혼자 남을 때까지 그은 선의 수" aspect={0.632} maxHeight={424} draw={piles} label="나무마다 두 날이 몇 번 만에 혼자 남았는지 쌓은 점">
					{#snippet children(s)}
						{#each [a, b] as i, k (k)}
							<text class={['day', { hand: !k }]} x={s.x(lane[k]) - 2} y={s.y(0) + 9}>{short(DAYS[i])}</text>
							{#if full > 1}<text class={['mean', { hand: !k }]} x={s.x(lane[k]) - 2} y={s.y(24) + 5}>평균 {fmt(k ? sb : sa, 1)}번</text>{/if}
						{/each}
					{/snippet}
				</Plot>
			{/snippet}
		</Duo>
		<div class="notes"><DayNote i={a} /><DayNote i={b} mark="ink" /></div>
	{/snippet}

	{#snippet controls()}
		<Slider label="되풀이한 횟수" bind:value={() => full, to} min={0} max={MAX} f={(v) => v + '번'} ends={['아직 안 함', '나무 100그루']} />
		<Player {run} play="선 긋기" step="선 하나" always />
		<Btn onclick={() => { seed++; hold(); }}>다시 뽑기</Btn>
	{/snippet}

	{#snippet now()}
		{#if !t}
			<p>아직 선을 긋지 않아 352일이 한 칸에 있습니다. 그림에서 다른 날을 누르면 4월 23일 대신 그날을 살핍니다.</p>
		{:else if !ended}
			<p>{nth} 나무에서 선을 <b class="num">{cut}</b>번 그었습니다.</p>
			<p>{#if leftA === 1}{name}은 <b class="num">{da}</b>번 만에 혼자 남았습니다.{:else}{name}의 칸에는 다른 점이 <b class="num">{leftA - 1}</b>개 있습니다.{/if} {#if leftB === 1}{other}은 <b class="num">{db}</b>번 만에 혼자 남았습니다.{:else}{other}의 칸에는 아직 <b class="num">{leftB - 1}</b>개 있습니다.{/if}</p>
		{:else}
			<p>{nth} 나무에서 {name}은 <b class="num">{da}</b>번, {other}은 <b class="num">{db}</b>번 만에 혼자 남았습니다.{da > db ? ` 이번에는 ${other}이 먼저였습니다.` : da === db ? ' 이번에는 둘이 같았습니다.' : ''}</p>
			{#if t > 1}<p>나무 {t}그루의 평균은 {name} <b class="num">{fmt(sa, 1)}</b>번, {other} <b class="num">{fmt(sb, 1)}</b>번입니다. {t < 20 ? '몇 그루 되지 않아 평균이 아직 흔들립니다.' : '이제는 나무를 더 길러도 평균이 조금씩만 움직입니다.'}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>어떤 날이 평범한지는 알려 주지 않습니다. 가로와 세로 가운데 하나를 아무렇게나 고릅니다. 칸에 남은 날들의 가장 작은 값과 가장 큰 값 사이에서 아무 데나 골라 선을 긋습니다. 모든 날이 혼자 남을 때까지 칸마다 되풀이한 것을 <b>나무</b> 한 그루라고 부릅니다.</p>
		<p>외딴 날과 무리 사이에는 넓은 틈이 있습니다. 선은 넓은 틈에 떨어지기 쉬우니 외딴 날은 몇 번 만에 떨어져 나옵니다. 무리 속 날은 이웃이 바짝 붙어 있어 칸이 아주 작아질 때까지 남습니다. 나무 한 그루는 운에 휘둘리므로 여러 그루를 길러 <b>평균</b>으로 판단합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={full ? tex`\model{s}=2^{-\bar h/c}\qquad \hand{\live{a}{0}}:\ 2^{-\live{ha}{0}/\live{c}{0}}=\model{\live{sa}{0}}` : tex`\model{s}=2^{-\bar h/c}\qquad \hand{\live{a}{0}}:\ 2^{-\bar h/\live{c}{0}}=\model{\live{sa}{0}}`} live={{ a: name, ha: full ? fmt(sa, 1) : '–', c: fmt(c0, 1), sa: full ? fmt(score(sa, N)) : '–' }} say="이상한 정도 s는 2의 마이너스 평균 횟수 나누기 c 제곱">
			h는 혼자 남을 때까지 그은 선의 수를 나무마다 세어 평균한 값입니다. c는 점 352개를 한 줄로 세우고 사이사이를 아무 데나 골라 나눌 때 걸리는 평균 횟수, <span class="num">{fmt(c0, 1)}</span>입니다. 꼭 그만큼 걸리면 0.5가 되고, 빨리 혼자 남을수록 1에 가까워집니다.{#if full}{' '}지금 {other}의 점수는 <span class="num">{fmt(score(sb, N))}</span>입니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="되풀이한 횟수에 따른 평균 깊이" height={270} x={[1, MAX]} y={[0, 20]} xlabel="되풀이한 횟수" ylabel="혼자 남기까지 그은 선의 평균" series={[{ name: name, data: curve(ma), tone: 'hand' }, { name: other, data: curve(mb), tone: 'ink' }]} />
	{/snippet}

	{#snippet limit()}
		<p>점수는 어느 날이 유난한지만 말해 줍니다. 왜 유난한지는 사람이 살펴보아야 하고, 몇 점부터 이상하다고 할지도 사람이 정해야 합니다.</p>
		<p>바탕에 가로세로 줄무늬가 남은 것은 선을 그 두 방향으로만 긋기 때문입니다. 무리에서 곧장 옆이나 위아래로 뻗은 자리는 텅 비어 있어도 조금 덜 이상하다고 나옵니다.</p>
		<p>원래 방법은 나무마다 자료의 일부만 뽑고, 정해 둔 깊이에서 멈춘 뒤 나머지를 어림합니다. 여기서는 352일을 모두 넣고 끝까지 나누었습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2008년 류, 팅, 저우는 정상 자료의 모습을 먼저 배우는 대신 이상한 자료를 바로 골라내려고 이 방법을 냈습니다. 자료의 일부만 뽑아 써서 큰 자료에서도 시간과 메모리가 적게 들게 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.b { fill: var(--ink); stroke: var(--paper); stroke-width: 2; pointer-events: none; }
	.day, .mean { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.hand { fill: var(--hand-ink); }
	.notes { display: grid; gap: 2px; margin-top: 10px; }
</style>
