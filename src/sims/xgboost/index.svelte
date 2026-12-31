<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Plot, Chart, Player, Slider, Choice, Formula, Runner, tex, alpha, fmt, int, mark, paintField, rgba, type Scale } from '#kit';
	import { BIKE_OPEN, BIKE_SOURCE, rides } from '../../worlds/bike/days';
	import { fillStairs, strokeStairs } from '../../worlds/trees/steps';
	import { clock, cuts, gains, leaves, lineUp, lookAll, lookEdges, number, off, part, plant, pour, raise, residue, ridge, spreadOut, upNext, type Field, type Limb } from './algo';
	import Grow from './Grow.svelte';

	const DAYS = BIKE_OPEN.length, MANY = 1000;
	/* ── 가를 자리 찾기 ── */
	let pow = $state(2);
	let size = $state(MANY);
	let book = $state.raw<ReturnType<typeof spreadOut> | null>(null);
	onMount(() => { book = spreadOut(BIKE_OPEN); });
	const n = $derived(DAYS * size), B = $derived(2 ** pow);
	const rows = $derived(book && residue(book, n));
	const who = $derived(rows && lineUp(rows));
	const full = $derived(rows && who && lookAll(rows, who));
	const hill = $derived(rows && who && ridge(rows, who, 0.1));
	const edge = $derived(rows && who && cuts(rows, who, B));
	const bin = $derived(rows && edge && number(rows, edge));
	const bins = $derived(rows && edge && bin && pour(rows, bin, edge.length + 1));
	const each = $derived(bins && gains(bins));
	const pick = $derived(bins && edge && lookEdges(bins, edge));
	const bars = $derived(bins && edge && { to: [...edge, Infinity], v: Array.from(bins.G, (g, k) => g / bins.H[k]) });

	/* 이 브라우저에서 잰 시간. slow 는 줄 수가 바뀔 때, fast 는 칸 수가 바뀔 때도 다시 잰다 */
	let slow = $state.raw<{ sort: number; all: number } | null>(null);
	let fast = $state.raw<{ prep: number; bins: number } | null>(null);
	let long = $state(0);
	$effect(() => {
		const d = rows, w = who; if (!d || !w) return;
		let on = true; slow = null;
		const t = setTimeout(async () => { const sort = await clock(() => lookAll(d, lineUp(d))), all = on ? await clock(() => lookAll(d, w)) : 0; if (!on) return; slow = { sort, all }; if (d.x.length === DAYS * MANY) long = sort; }, 120);
		return () => { on = false; clearTimeout(t); };
	});
	$effect(() => {
		const d = rows, e = edge, b = bin; if (!d || !e || !b) return;
		let on = true;
		const t = setTimeout(async () => { const prep = await clock(() => number(d, e)), bins = await clock(() => lookEdges(pour(d, b, e.length + 1), e)); if (on) fast = { prep, bins }; }, 160);
		return () => { on = false; clearTimeout(t); };
	});
	const times = $derived(slow && fast ? slow.sort / fast.bins : 0);
	const race = $derived([
		{ name: '가를 때마다 정렬해서 모두 보기', ms: slow?.sort, seen: full?.seen, own: false },
		{ name: '한 번 정렬해 두고 모두 보기', ms: slow?.all, seen: full?.seen, own: false },
		{ name: '칸으로 묶고 경계만 보기', ms: slow && fast?.bins, seen: pick?.seen, own: true }
	]);

	const man = (v: number) => (v < 10000 ? int(v) : `${int(Math.floor(v / 10000))}만${v % 10000 ? ' ' + int(v % 10000) : ''}`);
	const big = (v: number) => (v >= 1e8 ? `${fmt(v / 1e8, 1).replace('.0', '')}억` : `${int(v / 1e4)}만`);
	const time = (v: number) => (v >= 10 ? int(v) : fmt(v, v >= 1 ? 1 : v >= 0.1 ? 2 : 3));
	const share = (v: number) => (full ? (100 * v) / full.gain : 0);
	const about = (v: number) => int(v >= 20 ? Math.round(v / 10) * 10 : v);
	const near = $derived(pick ? share(pick.gain) : 0);

	const X: [number, number] = [-17, 36], Y: [number, number] = [-19, 37];
	/* 점 35만 개를 하나씩 찍는 대신 0.2℃ × 1회 칸마다 몇 줄이 드는지 세어 짙기로 칠한다 */
	const cloud = $derived.by(() => {
		if (!rows || n < 5000) return null;
		const w = 265, h = 64, c = new Float32Array(w * h); let top = 0;
		for (let i = 0; i < n; i++) { const a = Math.floor((rows.x[i] - X[0]) * 5), b = Math.round(rows.r[i] + rows.mean); if (a >= 0 && a < w && b < h) top = Math.max(top, ++c[b * w + a]); }
		return { w, h, c, top };
	});
	function drawRows(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		if (rows && cloud) {
			const [p, q, t] = rgba(c.err, 1), { w, h, c: count, top } = cloud, mean = rows.mean;
			paintField(g, s, (x, y) => { const a = Math.floor((x - X[0]) * 5), b = Math.round(y + mean), v = a < 0 || a >= w || b < 0 || b >= h ? 0 : count[b * w + a]; return [p, q, t, v ? 225 * (v / top) ** 0.62 : 0]; }, 2, true);
		} else if (rows) {
			const r = n < 1000 ? 2.6 : 1.7; g.fillStyle = alpha(c.err, n < 1000 ? 0.65 : 0.32);
			for (let i = 0; i < n; i++) if (rows.r[i] < Y[1]) { g.beginPath(); g.arc(s.x(rows.x[i]), s.y(rows.r[i]), r, 0, 7); g.fill(); }
		}
		g.strokeStyle = c.ink3; g.lineWidth = 1.25; g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke();
		if (!bars || !edge) return;
		fillStairs(g, s, bars, alpha(c.model, 0.24));
		if (B <= 16) { g.strokeStyle = alpha(c.model, 0.7); g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); for (const e of edge) { g.moveTo(s.x(e), s.t); g.lineTo(s.x(e), s.b); } g.stroke(); g.setLineDash([]); }
		strokeStairs(g, s, bars, c.model, B > 64 ? 1.75 : 2.5);
	}
	function drawGain(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, y0 = s.y(0); if (!hill || !full || !each || !edge || !pick) return;
		const climb = () => hill.forEach(([x, v], i) => (i ? g.lineTo(s.x(x), s.y(share(v))) : g.moveTo(s.x(x), s.y(share(v)))));
		g.beginPath(); climb(); g.lineTo(s.x(hill[hill.length - 1][0]), y0); g.lineTo(s.x(hill[0][0]), y0); g.closePath(); g.fillStyle = alpha(c.ink3, 0.17); g.fill();
		g.beginPath(); climb(); g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
		g.strokeStyle = c.model; g.lineWidth = B <= 8 ? 3 : B <= 32 ? 2 : B <= 64 ? 1.5 : 1; g.beginPath();
		edge.forEach((e, k) => { g.moveTo(s.x(e), y0); g.lineTo(s.x(e), s.y(share(each.gain[k]))); }); g.stroke();
		if (B <= 64) edge.forEach((e, k) => mark(g, s.x(e), s.y(share(each.gain[k])), B <= 16 ? 4.5 : 3.2, c.model, c.paper));
		mark(g, s.x(full.at), s.y(100), 5, c.paper, c.ink);
		mark(g, s.x(pick.at), s.y(near), 6.5, c.model, c.paper);
	}

	/* ── 나무를 키우는 차례 ── 앞 편은 기온만 보았고 여기서는 그날 온 비도 함께 본다 */
	const FROM = 4, UPTO = 18;
	const usual = BIKE_OPEN.reduce((s, d) => s + d.count, 0) / DAYS;
	const FIELD: Field = { x: [Float64Array.from(BIKE_OPEN, (d) => d.temp), Float64Array.from(BIKE_OPEN, (d) => d.rain)], r: Float64Array.from(BIKE_OPEN, (d) => d.count - usual) };
	const START = raise(FIELD, plant(FIELD), 'leaf', FROM);
	const course = (order: 'leaf' | 'level') => { const all = [START]; while (all.length <= UPTO - FROM) all.push(raise(FIELD, all[all.length - 1], order, FROM + all.length)); return all; };
	const LEVEL = course('level'), LEAF = course('leaf');
	const line = (all: Limb[]) => all.map((t, i) => [FROM + i, off(FIELD, t)] as [number, number]);
	const deepest = (t: Limb) => Math.max(...leaves(t).map((a) => a.depth));
	const PEAK = Math.max(...leaves(START).map((a) => a.gain));

	/* 오른쪽 나무에서 가른 마디의 번호를 차례로 적는다. mine 은 그 가운데 독자가 누른 것 */
	let order = $state.raw<number[]>([]);
	let mine = $state.raw<number[]>([]);
	const k = $derived(FROM + order.length);
	const left = $derived(LEVEL[order.length]);
	const right = $derived(order.reduce((t, id) => part(FIELD, t, id), START));
	const own = $derived(Math.abs(off(FIELD, right) - off(FIELD, LEAF[order.length])) > 0.01);
	const goal = $derived(raise(FIELD, right, 'leaf', UPTO));
	const deep = $derived(Math.max(deepest(left), deepest(right)));
	const nextL = $derived(k < UPTO ? upNext(left, 'level') : null), nextR = $derived(k < UPTO ? upNext(right, 'leaf') : null);
	const run = new Runner({ rate: 1.4, step() { const a = upNext(right, 'leaf'); if (a) order = [...order, a.id]; return order.length < UPTO - FROM; }, reset() { order = []; mine = []; } });
	function jump(ids: number[], by: number[] = []) { run.pause(); order = ids; mine = by; run.count = ids.length; run.done = ids.length >= UPTO - FROM; }
	const press = (id: number) => jump([...order, id], [...mine, id]);
	/* 잎 18개까지 이득이 가장 큰 잎부터 가른 차례 */
	const LEAF_ORDER = LEAF.slice(0, -1).map((t) => upNext(t, 'leaf')!.id);
	/* 이득이 가장 작은 잎만 골라 가르기 */
	function worst(upto: number) { const ids: number[] = []; let t = START; while (leaves(t).length < upto) { const a = leaves(t).filter((q) => q.f >= 0).reduce((b, q) => (q.gain < b.gain ? q : b)); ids.push(a.id); t = part(FIELD, t, a.id); } return ids; }

	const place = (a: Limb) => (a.f ? `비 ${fmt(a.t, 1)} mm` : `기온 ${fmt(a.t, 1)}℃`);
	const rule = (a: Limb) => (a.id === 1 ? place(a) + ' 미만은 왼쪽' : a.id === 3 ? place(a) : '');
	const tag = (a: Limb) => `이득 ${big(a.gain)}`;
	const say = (a: Limb) => `${place(a)}에서 가르기, ${tag(a)}`;
	const lines = $derived([
		{ name: '층별로', data: line(LEVEL), tone: 'ink3' as const, dash: true },
		{ name: '이득이 큰 잎부터', data: line(LEAF), tone: 'model' as const },
		...(own ? [{ name: '내가 고른 잎부터', data: order.reduce<{ t: Limb; p: [number, number][] }>((s, id) => { const t = part(FIELD, s.t, id); return { t, p: [...s.p, [s.p.length + FROM, off(FIELD, t)]] }; }, { t: START, p: [[FROM, off(FIELD, START)]] }).p, tone: 'hand' as const }] : [])
	]);
</script>

<Sim
	legend={[
		{ tone: 'err', text: '남은 오차' }, { tone: 'model', text: '칸의 평균과 경계의 이득', mark: 'line' }, { tone: 'ink3', text: '모든 자리의 이득', mark: 'area' },
		{ tone: 'model', text: '다음에 가를 잎' }, { tone: 'model', text: '기다리는 잎(클수록 이득이 큼)', mark: 'ring' }
	]}
	predict={{
		ask: '35만 줄에는 가를 자리도 35만 곳쯤 있습니다. 32칸으로 묶고 경계 31곳만 보고 고르면, 줄어드는 오차는 모두 보고 골랐을 때의 몇 %쯤일까요?',
		options: ['절반쯤', '80%쯤', '99% 넘게'],
		answer: 2,
		because: '99.6%입니다. 가를 자리를 조금 옮겨도 편이 바뀌는 줄은 얼마 안 되어서 이득은 완만한 산처럼 이어집니다. 봉우리 바로 곁의 경계를 골라도 잃는 것이 거의 없습니다.',
		check: '‘칸 수’를 32칸까지 올려 보세요.'
	}}
	change={{ from: 'gradient-boosting', text: '나무마다 가를 자리를 찾는 방법과 가를 잎을 고르는 차례를 바꾸었습니다. 남은 오차를 다음 나무가 이어받는 것은 그대로입니다.' }}
	tries={[
		{ title: '칸을 256개로 늘리기', look: '파란 막대가 회색 산을 거의 다 메웁니다. 고른 자리는 10.1℃로 모두 보았을 때의 10.2℃와 거의 같습니다. 살펴보는 경계가 3곳에서 255곳으로 늘었는데도 걸린 시간은 비슷합니다.', run: () => { size = MANY; pow = 8; } },
		{ title: '대여소 한 곳의 기록만 쓰기', look: '352줄뿐이면 어떻게 찾아도 눈 깜짝할 사이라 시간 막대가 거의 사라집니다. 32칸으로 묶어서 얻는 것은 없고, 고른 자리의 이득만 95%로 낮아집니다.', run: () => { size = 1; pow = 5; } },
		{ title: '잎 18개까지 키우기', look: '층별 나무는 한 층을 채우느라 이득이 거의 없는 잎도 갈랐습니다. 잎의 수가 같은데 층별은 3,500회, 이득이 큰 잎부터 키우면 3,300회쯤 틀립니다. 작은 회색 점은 갈라도 이득이 없는 잎입니다.', run: () => jump(LEAF_ORDER) },
		{ title: '이득이 가장 작은 잎만 고르기', look: '주황 점이 일부러 고른 자리입니다. 가장 큰 동그라미를 남겨 둔 탓에 잎이 10개로 늘어도 틀린 정도는 4,900회에서 4,700회로 조금밖에 줄지 않습니다.', run: () => { const ids = worst(10); jump(ids, ids); } }
	]}
	data={BIKE_SOURCE + '. 대여소마다 나눈 줄은 이 기록에 맞추어 만든 것'}
>
	{#snippet intro()}
		<p>하루 대여 수를 대여소 1,000곳마다 따로 적으면 한 해 기록이 35만 줄이 됩니다. 부스팅은 아직 못 맞힌 만큼(남은 오차)을 줄이려고, 기온 몇 ℃에서 줄들을 둘로 가를지 수천 번 정합니다. 그때마다 35만 곳을 다 따져 보면 너무 오래 걸립니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="find">
			<div>
				<p class="cap">남은 오차 {man(n)}줄을 {B}칸으로 묶기 <span>파랑은 평균 (회)</span></p>
				<Plot x={X} y={Y} axes="y" aspect={3.2} maxHeight={140} yticks={[-10, 0, 10, 20, 30]} draw={drawRows} label="기온에 따른 남은 오차 {man(n)}줄과, {B}칸으로 묶어 칸마다 낸 평균" />
				<p class="cap second">거기서 가르면 줄어드는 오차(이득) <span>가장 좋은 자리를 100으로</span></p>
				<Plot x={X} y={[0, 128]} aspect={2.5} maxHeight={196} xlabel="기온 (℃)" yticks={[0, 50, 100]} draw={drawGain} label="기온마다 거기서 갈랐을 때의 이득. 회색 산은 모든 자리, 파란 막대는 칸의 경계">
					{#snippet children(s)}
						{#if full && pick}
							{const lower = $derived(pick.at <= full.at)}
							<path class="pin" d="M{s.x(full.at)} {s.y(100) - 7}V{s.t - 4}" /><path class="pin mine" d="M{s.x(pick.at)} {s.y(near) - 8}V{s.t - 4}" />
							<text class="tag" x={s.x(full.at) + (lower ? 7 : -7)} y={s.t + 7} text-anchor={lower ? 'start' : 'end'}>모두 보면 {fmt(full.at, 1)}℃</text>
							<text class="tag mine" x={s.x(pick.at) + (lower ? -7 : 7)} y={s.t + 7} text-anchor={lower ? 'end' : 'start'}>경계만 보면 {fmt(pick.at, 1)}℃</text>
						{/if}
					{/snippet}
				</Plot>
			</div>
			<div>
				<p class="cap">가를 자리 하나를 찾는 시간 <span>지금 이 기기에서 잰 값</span></p>
				<ul class="race">
					{#each race as t (t.name)}
						<li class={{ own: t.own }}>
							<span>{t.name}</span>
							<div><i style:width="{t.ms && long ? Math.max(0.4, Math.min(100, (100 * t.ms) / long)) : 0}%"></i><b class="num">{t.ms ? `${time(t.ms)} ms` : '재는 중'}</b></div>
							<small>{t.seen ? `살펴본 자리 ${man(t.seen)}곳` : '–'}</small>
						</li>
					{/each}
				</ul>
				<p class="prep">줄마다 칸 번호를 적는 일은 처음 한 번만 합니다{fast ? ` (${time(fast.prep)} ms)` : ''}.</p>
			</div>
		</div>
		<div class="grown">
			<div>
				<p class="cap">층별로 키우기 <span>잎 {k}개, 틀린 정도 {rides(off(FIELD, left))}</span></p>
				<Grow root={left} goal={LEVEL[UPTO - FROM]} next={nextL?.id} {deep} peak={PEAK} {rule} {tag} label="위층부터 왼쪽부터 차례로 갈라 잎이 {k}개인 나무" />
			</div>
			<div>
				<p class="cap">{own ? '내가 고른 잎부터' : '이득이 큰 잎부터'} 키우기 <span>잎 {k}개, 틀린 정도 {rides(off(FIELD, right))}</span></p>
				<Grow root={right} {goal} next={nextR?.id} {deep} peak={PEAK} {mine} {rule} {tag} {say} onpick={k < UPTO ? press : undefined} label="잎을 골라 가르는 나무. 지금 잎이 {k}개" />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="칸 수" bind:value={pow} min={1} max={8} f={(v) => 2 ** v + '칸'} />
		<Choice label="기록한 대여소" bind:value={size} options={[1, 100, 1000].map((v) => ({ value: v, label: int(v) + '곳' }))} />
		<Player {run} play="나무 키우기" step="한 번 더" />
	{/snippet}

	{#snippet now()}
		{#if full && pick}
			<p>{B}칸으로 묶어 경계 {int(pick.seen)}곳만 보고 <b class="num">{fmt(pick.at, 1)}℃</b>를 골랐습니다. 줄어드는 오차는 {man(full.seen)}곳을 모두 보고 고른 {fmt(full.at, 1)}℃의 <b class="num">{fmt(near, near > 99.95 ? 2 : 1)}%</b>입니다.</p>
			{#if slow && fast}<p>{slow.sort < 1 ? `셋 다 ${time(slow.sort)} ms 안에 끝나서 빠르기의 차이를 느낄 수 없습니다.` : `찾는 데 ${time(fast.bins)} ms가 걸렸습니다. 가를 때마다 정렬해서 모두 볼 때보다 ${about(times)}배쯤 빠릅니다.`}</p>{/if}
		{:else}
			<p>대여소 1,000곳의 한 해 기록을 만들고 있습니다.</p>
		{/if}
		{#if k === FROM && nextL && nextR}
			<p>아래 두 나무는 서울 전체의 하루 대여 수 352일 치를 맞힙니다. 아직 모양이 같고 다음에 가를 잎만 다릅니다. 층별 나무는 이득이 {big(nextL.gain)}인 잎을, 다른 나무는 이득이 {big(nextR.gain)}으로 가장 큰 잎을 가릅니다. 이 나무의 잎은 눌러서 직접 고를 수도 있습니다.</p>
		{:else}
			<p>아래 두 나무는 잎이 똑같이 {k}개인데, 서울 전체의 하루 대여 수를 층별로 키우면 <b class="num">{rides(off(FIELD, left))}</b>, {own ? '내가 고른 대로' : '이득이 큰 잎부터'} 키우면 <b class="num">{rides(off(FIELD, right))}</b>쯤 틀립니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>먼저 기온을 값 차례로 정렬해 칸마다 같은 수의 줄이 들도록 경계를 정하고, 줄마다 칸 번호를 적어 둡니다. 나무를 가를 때는 줄을 한 번 훑으며 칸마다 남은 오차의 합과 줄의 수를 더합니다. 그다음에는 칸의 경계에서만 이득을 재면 됩니다.</p>
		<p>듬성듬성 보아도 되는 까닭은 이득의 산이 완만해서입니다. 가르는 자리를 10.0℃에서 10.1℃로 옮길 때 편이 바뀌는 줄은 35만 줄 가운데 600줄쯤입니다.</p>
		<p>가르고 나면 새로 생긴 두 끝, 곧 잎마다 같은 일을 되풀이합니다. XGBoost는 보통 한 층을 다 가른 뒤 아래층으로 내려가고, LightGBM은 이득이 가장 큰 잎을 골라 먼저 가릅니다. 칸으로 묶는 방법은 지금 두 프로그램 모두 기본으로 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{이득}=\frac{G_L^2}{H_L+\lambda}+\frac{G_R^2}{H_R+\lambda}-\frac{G^2}{H+\lambda}`} say="이득은 왼쪽 오차 합의 제곱을 왼쪽 줄 수 더하기 람다로 나눈 값에, 오른쪽에서 똑같이 구한 값을 더하고, 가르기 전의 값을 뺀 것">
			G는 남은 오차의 합, H는 줄의 수이고 L과 R은 왼쪽과 오른쪽입니다. 양쪽의 오차가 서로 반대로 쏠릴수록 이득이 큽니다. 칸마다 G와 H만 적어 두면 줄을 다시 보지 않고도 모든 경계의 이득이 나옵니다.
		</Formula>
		<Formula html={tex`\begin{aligned}&\frac{(\live{a}{-0{,}000{,}000})^2}{\live{b}{000{,}000}+1}+\frac{(\live{c}{0{,}000{,}000})^2}{\live{d}{000{,}000}+1}-0\\[4pt]&\qquad=\model{\live{g}{00{,}000{,}000}}\end{aligned}`} live={{ a: pick ? int(pick.GL) : '–', b: pick ? int(pick.HL) : '–', c: pick ? int(pick.G - pick.GL) : '–', d: pick ? int(pick.H - pick.HL) : '–', g: pick ? int(pick.gain) : '–' }} say="지금 고른 자리의 숫자를 넣은 이득">
			지금 고른 {pick ? fmt(pick.at, 1) : '–'}℃의 숫자를 넣었습니다. 처음 답이 평균이라 남은 오차를 모두 더하면 0이고, 그래서 마지막 항도 0입니다. λ는 1로 두었습니다.
		</Formula>
		<Formula html={tex`\text{잎의 답}=\frac{G}{H+\lambda}`} say="잎의 답은 남은 오차의 합을 줄 수 더하기 람다로 나눈 값">
			λ가 0이면 남은 오차의 평균입니다. λ가 1이면 한 줄뿐인 잎의 답은 절반으로 줄어듭니다. 줄이 몇 안 되는 잎의 말을 덜 믿는 셈입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="잎의 수에 따른 틀린 정도" height={270} xlabel="잎의 수" ylabel="배운 352일에서 틀린 정도 (회)" x={[FROM, UPTO]} y={[3000, 5400]} fy={int} fx={(v) => String(Math.round(v))} series={lines} vline={{ at: k, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>여기서 잰 시간은 특징 하나를 한 번 살펴본 값입니다. 진짜 프로그램은 특징 수십 개를 여러 코어에 나누어 계산하고, 두 갈래 가운데 한쪽의 칸만 세어 나머지는 빼기로 구합니다. 또 여기서는 틀린 정도를 제곱으로 재서 H가 줄의 수와 같습니다. 종류를 맞히는 문제에서는 줄마다 다른 무게를 더한 값이 H가 됩니다.</p>
		<p>이득이 큰 잎만 따라가면 나무가 한쪽으로 깊어지면서 몇 줄 안 남은 잎까지 가릅니다. 이 화면에서도 잎 18개까지 키우면 하루만 든 잎이 두 개 생깁니다. 그 답은 그날의 사정을 외운 것이라 다른 날에는 잘 맞지 않습니다. LightGBM은 잎에 적어도 20줄이 남을 때만 가르도록 해 둡니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2014년 워싱턴 대학의 대학원생이던 톈치 천이 그래디언트 부스팅을 빠르게 돌리는 프로그램으로 XGBoost(eXtreme Gradient Boosting)를 공개했습니다. 같은 해 힉스 입자를 가려내는 대회에서 널리 쓰이며 알려졌고, 2016년 카를로스 게스트린과 함께 논문으로 정리했습니다. 2017년에는 마이크로소프트 연구진이 LightGBM을 논문으로 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.find { display: grid; grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr); gap: 6px 28px; align-items: start; }
	.grown { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 28px; margin-top: 10px; }
	.cap { margin: 0 0 4px; font-size: 14px; font-weight: 600; line-height: 1.5; font-variant-numeric: tabular-nums; }
	.cap span { margin-left: 6px; font-weight: 400; color: var(--ink2); }
	.second { margin-top: 10px; }
	.race { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 14px; font-size: 14px; line-height: 1.5; }
	.race li { display: grid; gap: 3px; }
	.race div { display: flex; align-items: center; gap: 8px; }
	.race i { height: 18px; background: var(--ink3); border-radius: 0 3px 3px 0; flex: 0 1 auto; max-width: calc(100% - 64px); }
	.race b { white-space: nowrap; font-weight: 650; }
	.race small { font-size: 13px; color: var(--ink2); }
	.own i { background: var(--model); }
	.own span { font-weight: 600; }
	.prep { margin: 14px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.pin { stroke: var(--ink3); stroke-width: 1.25; stroke-dasharray: 3 3; fill: none; }
	.pin.mine { stroke: var(--model); }
	.tag { font-size: 13px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; font-variant-numeric: tabular-nums; }
	.tag.mine { fill: var(--model-ink); font-weight: 600; }
	@media (max-width: 640px) { .find, .grown { grid-template-columns: minmax(0, 1fr); gap: 14px; } .grown { margin-top: 14px; } }
</style>
