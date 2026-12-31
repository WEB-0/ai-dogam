<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Btn, Formula, Runner, tex, rng, fmt, pct, int, alpha, clamp, type Scale } from '#kit';
	import Belief from '../../worlds/belief/Belief.svelte';
	import { open, sure } from '../../worlds/belief/sure';
	import { above, belief, centre, fits, height, peak, total, update, type Belief as Mind } from './algo';

	/* 동전은 앞면이 65% 나오게 만들어 두었다. 지우는 예전에 앞면이 25%, 민재는 75% 나온 것을 본 셈에서 출발한다 */
	const COIN = 0.65, SEED = 16, MANY = 1000, SEEN = [4, 8, 20, 40, 100, 200];
	const NAME = ['지우', '민재'], TONE = ['c1', 'c2'] as const;

	let jiwoo = $state(1), minjae = $state(1);
	let cap = $state(1);
	let line = $state(0.5);
	let flips = $state.raw<readonly number[]>([]);
	let from = $state(0); // 마지막으로 더한 결과가 시작되는 자리
	let coin = rng(SEED);

	function add(more: number[]) { if (flips.length >= MANY) return; from = flips.length; flips = [...flips, ...more]; }
	const run = new Runner({
		rate: 3,
		step() { add(Array.from({ length: Math.min(10, MANY - flips.length) }, () => (coin.next() < COIN ? 1 : 0))); return flips.length < MANY; },
		reset() { flips = []; from = 0; coin = rng(SEED); cap = 1; run.rate = 3; }
	});
	function put(side: number) { run.pause(); add([side]); }

	const count = (a: readonly number[]) => a.reduce((s, v) => s + v, 0);
	const n = $derived(flips.length), h = $derived(count(flips)), t = $derived(n - h);
	const h0 = $derived(count(flips.slice(0, from)));
	const first = $derived([belief(SEEN[jiwoo], 0.25, cap), belief(SEEN[minjae], 0.75)]);
	const mind = $derived(first.map((m) => update(m, h, t)));
	const past = $derived(first.map((m) => update(m, h0, from - h0)));
	const share = (m: Mind) => (line >= m.cap ? 0 : open(above(m, line)));
	const p = $derived(mind.map(share)), was = $derived(past.map(share));
	const guess = $derived(mind.map(centre));

	const top = (m: Mind) => height(m, clamp(peak(m), 0.0005, 0.9995));
	const high = $derived(1.32 * Math.max(top(mind[1]), cap < 1 ? Math.min(top(mind[0]), 1.6 * top(mind[1])) : top(mind[0])));
	const what = $derived(line === 0.5 ? '앞면이 더 잘 나오는 동전일 확률' : `앞면이 나오는 비율이 ${pct(line)}보다 클 확률`);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const tone = [s.c.c1, s.c.c2];
		const trace = (m: Mind, a: number, b: number) => { const e = Math.min(b, m.cap); for (let x = s.x(a); x < s.x(e); x++) g.lineTo(x, s.y(height(m, s.ix(x)))); if (e > a) g.lineTo(s.x(e), s.y(height(m, e))); if (e < b) { g.lineTo(s.x(e), s.b); g.lineTo(s.x(b), s.b); } };
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t + 1); g.clip();
		g.lineJoin = 'round';
		if (n) past.forEach((m, i) => { g.strokeStyle = alpha(tone[i], 0.38); g.lineWidth = 2; g.beginPath(); trace(m, 0, 1); g.stroke(); });
		mind.forEach((m, i) => { g.fillStyle = alpha(tone[i], 0.26); g.beginPath(); g.moveTo(s.x(line), s.b); trace(m, line, 1); g.lineTo(s.r, s.b); g.closePath(); g.fill(); });
		mind.forEach((m, i) => { g.strokeStyle = tone[i]; g.lineWidth = 2.5; g.beginPath(); trace(m, 0, 1); g.stroke(); });
		g.restore();
	}
	/** 두 이름표가 겹치지 않게 놓는다. 가까워지면 왼쪽 곡선은 왼쪽 비탈에, 오른쪽 곡선은 오른쪽 비탈에 붙인다 */
	function tags(s: Scale): { x: number; y: number; a: 'start' | 'middle' | 'end' }[] {
		const at = mind.map((m) => ({ x: s.x(peak(m)), y: Math.max(s.t + 34, s.y(top(m))) })), left = at[0].x <= at[1].x ? 0 : 1;
		if (Math.abs(at[0].x - at[1].x) >= 74) return at.map((q, i) => (cap < 1 && n && !i ? { x: q.x - 16, y: q.y + 20, a: 'end' } : { x: clamp(q.x, s.l + 24, s.r - 24), y: q.y - 9, a: 'middle' }));
		return mind.map((m, i) => {
			const go = i === left ? -1 : 1, want = 0.8 * Math.min(top(m), high / 1.32);
			let x = at[i].x + go;
			while (x > s.l && x < s.r && height(m, s.ix(x)) > want) x += go;
			return { x: x + go * 9, y: s.y(want) + 4, a: i === left ? 'end' : 'start' };
		});
	}

	let wide = $state(0);
	const shown = $derived(flips.slice(-Math.max(6, Math.floor((wide || 560) / 28))));

	/* 던질 때마다 두 사람의 어림이 어떻게 움직였는지 */
	const story = $derived.by(() => {
		const out: { a: [number, number][]; b: [number, number][]; r: [number, number][] } = { a: [[0, centre(first[0])]], b: [[0, centre(first[1])]], r: [] }, every = n > 200 ? 10 : 1;
		let k = 0;
		flips.forEach((v, i) => { k += v; const m = i + 1; if (m % every && m !== n) return; out.a.push([m, centre(update(first[0], k, m - k))]); out.b.push([m, centre(update(first[1], k, m - k))]); out.r.push([m, k / m]); });
		return out;
	});
	/** 아주 작은 수는 10의 거듭제곱으로 */
	function few(v: number): string {
		if (v >= 0.01 || v <= 0) return v >= 100 ? int(v) : fmt(v, v <= 0 ? 0 : 2 - Math.floor(Math.log10(v)));
		const k = Math.floor(Math.log10(v));
		return `${fmt(v / 10 ** k, 1)}×10${[...String(k)].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)] ?? '⁻').join('')}`;
	}
</script>

{#snippet turn(i: number)}{NAME[i]}는 {#if sure(was[i]) === sure(p[i])}그대로 <b class="num">{sure(p[i])}</b>&NoBreak;입니다.{:else}{sure(was[i])}&NoBreak;에서 <b class="num">{sure(p[i])}</b>&NoBreak;로 고쳤습니다.{/if}{/snippet}

<Sim
	legend={[
		{ tone: 'c1', text: '지우의 믿음', mark: 'line' }, { tone: 'c2', text: '민재의 믿음', mark: 'line' },
		{ tone: 'rule2', text: '옅은 선은 바로 앞의 믿음', mark: 'line' }, { tone: 'hand', text: '기준선 (끌어서 옮길 수 있음)', mark: 'dash' }
	]}
	predict={{
		ask: '지우는 뒷면이, 민재는 앞면이 더 잘 나온다고 믿습니다. 둘이 같은 동전을 100번 던지는 것을 함께 보면 두 사람의 생각은 어떻게 될까요?',
		options: ['저마다 처음 생각이 더 굳어진다', '둘의 한가운데인 50%에서 만난다', '둘 다 실제로 나온 비율 쪽으로 모인다'],
		answer: 2,
		because: '두 사람은 서로에게 맞춘 것이 아니라 같은 결과에 저마다의 믿음을 맞췄습니다. 100번쯤 보면 예전에 8번 본 셈인 처음 믿음은 묻히고, 나온 비율이 두 사람의 답을 거의 정합니다.',
		check: '10번 던지기를 열 번 눌러 두 곡선이 어디에서 만나는지 보세요.'
	}}
	tries={[
		{ title: '고집 센 지우에게 증거 백 번', look: '예전에 100번을 본 셈인 지우는 100번을 더 보고도 앞면이 더 잘 나온다는 쪽을 8%만 믿습니다. ‘이어서’를 눌러 천 번까지 쌓으면 민재 곁까지 옵니다.', run: () => { jiwoo = 4; minjae = 1; line = 0.5; run.reset(); run.skip(10); run.rate = 8; } },
		{ title: '‘절반을 넘을 리 없다’고 못 박기', look: '지우의 곡선이 50% 벽에 붙어 더 나아가지 못합니다. 처음에 0으로 둔 값은 무엇을 곱해도 0이어서, 증거를 더 모아도 되살아나지 않습니다.', run: () => { jiwoo = 1; minjae = 1; line = 0.5; run.reset(); cap = 0.5; run.rate = 12; run.play(); } },
		{ title: '가장 높은 곳에 기준선 놓기', look: '민재의 곡선은 이 자리에서 높이가 8을 넘습니다. 확률이 800%라는 뜻이 아닙니다. 확률은 오른쪽을 칠한 넓이이고, 절반쯤입니다.', run: () => { jiwoo = 1; minjae = 1; run.reset(); run.skip(10); line = 0.66; } }
	]}
>
	{#snippet intro()}
		<p>찌그러진 동전이 하나 있습니다. 지우는 뒷면이, 민재는 앞면이 더 잘 나올 거라고 봅니다. 두 사람은 동전을 함께 던져 보면서 저마다 생각을 고칩니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="flips">
			<span class="vh">앞면 {h}번, 뒷면 {t}번이 나왔습니다.</span>
			<ol bind:clientWidth={wide} aria-hidden="true">
				{#each shown as v, i (n - shown.length + i)}<li class={{ head: v === 1, old: n - shown.length + i < from }}>{v ? '앞' : '뒤'}</li>{:else}<li class="none">아직 던지지 않았습니다</li>{/each}
			</ol>
			<p aria-hidden="true">앞면 <b class="num">{h}</b>&ensp;뒷면 <b class="num">{t}</b></p>
		</div>
		<Plot x={[0, 1]} y={[0, high]} aspect={2.3} maxHeight={350} fx={(v) => pct(v)} xticks={[0, 0.25, 0.5, 0.75, 1]} xlabel="이 동전에서 앞면이 나오는 비율" ylabel="곡선의 높이" label="두 사람이 앞면의 비율을 어떻게 믿는지 그린 두 곡선" {draw}>
			{#snippet children(s)}
				{const tag = $derived(tags(s))}
				<line class="cut" x1={s.x(line)} x2={s.x(line)} y1={s.t} y2={s.b} />
				{#if n}
					<g transform="translate({s.x(h / n)} {s.t - 4})"><path class="seen" d="M-6.5 0H6.5L0 10Z" /><text x={h / n > 0.8 ? -12 : 12} y="10" text-anchor={h / n > 0.8 ? 'end' : 'start'}>나온 비율 {pct(h / n)}</text></g>
				{/if}
				{#each NAME as name, i (name)}<text class="who" x={tag[i].x} y={tag[i].y} text-anchor={tag[i].a}>{name}</text>{/each}
				<Handle {s} x={line} y={0} axis="x" bx={[0.05, 0.95]} label="넓이를 재는 기준선" onmove={(q) => (line = Math.round(q.x * 100) / 100)} />
			{/snippet}
		</Plot>
		<Belief title="{what} = 기준선 오른쪽을 칠한 넓이" rows={NAME.map((name, i) => ({ name, p: p[i], was: n ? was[i] : undefined, tone: TONE[i] }))} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="계속 던지기" step="10번 던지기" always />
		<div class="one"><Btn onclick={() => put(1)} disabled={n >= MANY}>앞면 하나</Btn><Btn onclick={() => put(0)} disabled={n >= MANY}>뒷면 하나</Btn></div>
		<div class="two">
			<Slider label="지우가 예전에 본 셈" bind:value={jiwoo} min={0} max={5} f={(v) => SEEN[v] + '번'} ends={['쉽게 바꾼다', '고집이 세다']} />
			<Slider label="민재가 예전에 본 셈" bind:value={minjae} min={0} max={5} f={(v) => SEEN[v] + '번'} ends={['쉽게 바꾼다', '고집이 세다']} />
		</div>
	{/snippet}

	{#snippet now()}
		{#if !n}
			<p>아직 던지지 않았습니다. {what}을 지우는 <b class="num">{sure(p[0])}</b>, 민재는 <b class="num">{sure(p[1])}</b>&NoBreak;로 봅니다.</p>
			<p>‘앞면 하나’를 눌러 곡선이 어느 쪽으로 얼마나 움직이는지 보세요.</p>
		{:else if cap < 1}
			<p>지우는 앞면이 절반을 넘게 나올 리 없다고 못 박았습니다. 앞면이 {int(h)}번, 뒷면이 {int(t)}번 나왔지만 앞면이 더 잘 나오는 동전일 확률은 여전히 <b class="num">0%</b>&NoBreak;입니다.</p>
			<p>{peak(mind[0]) >= cap ? '곡선은 50% 벽에 붙었고, 지우가' : '지우가'} 어림한 비율은 <b class="num">{pct(guess[0], 1)}</b>&NoBreak;입니다. 민재는 <b class="num">{pct(guess[1], 1)}</b>&NoBreak;로 봅니다.</p>
		{:else}
			<p>앞면이 {int(h)}번, 뒷면이 {int(t)}번 나왔습니다. {what}을 두 사람에게 다시 물었습니다. {@render turn(0)} {@render turn(1)}</p>
			<p>두 사람이 어림한 비율은 <b class="num">{pct(guess[0], 1)}</b>&NoBreak;와 <b class="num">{pct(guess[1], 1)}</b>&NoBreak;입니다. 처음에는 25%와 75%였습니다.</p>
			{#if n >= MANY}<p>이 동전은 앞면이 {pct(COIN)} 나오게 만들어 둔 것입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>가로축에는 이 동전의 후보가 늘어서 있습니다. 앞면이 10% 나오는 동전도, 90% 나오는 동전도 후보입니다. 곡선은 어느 후보를 얼마나 믿는지 나타냅니다. 앞면이 나오면 후보마다 자기 비율을 <b>곱합니다</b>. 90% 동전에는 0.9를, 10% 동전에는 0.1을 곱하니 곡선이 오른쪽으로 쏠립니다. 그다음 전체 넓이가 1이 되게 높이를 맞춥니다.</p>
		<p>얼마나 바꿀지는 예전에 본 횟수와 새로 본 횟수가 정합니다. 예전에 8번 본 사람에게 새로 본 10번은 크고, 100번 본 사람에게는 작습니다.</p>
		<p>곡선은 좁아질수록 높아져 1을 훌쩍 넘습니다. 그래서 높이는 확률이 될 수 없습니다. 확률은 구간을 정하고 그 아래의 <b>넓이</b>로 읽습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{새 믿음}(p)=\frac{\text{처음 믿음}(p)\times p^{\,\live{h}{0}}\,(1-p)^{\,\live{t}{0}}}{\text{넓이를 1로 맞추는 수}}`} live={{ h, t }} say="비율 p에 대한 새 믿음은, 처음 믿음에 p를 앞면 횟수만큼, 1 빼기 p를 뒷면 횟수만큼 곱하고, 넓이를 1로 맞추는 수로 나눈 값">
			비율이 p인 동전이라면 앞면이 나올 때마다 p를, 뒷면이 나올 때마다 1−p를 곱합니다. 지수가 지금까지 나온 횟수입니다.
		</Formula>
		<div class="scroll worked">
			<table class="tbl">
				<caption><span class="k-hand">기준선</span> 자리(p = {fmt(line, 2)})의 높이를 넣으면</caption>
				<thead><tr><td></td><th>처음 높이</th><th>× 들어맞는 정도</th><th>÷ 맞추는 수</th><th>= 새 높이</th></tr></thead>
				<tbody>{#each NAME as name, i (name)}<tr><th scope="row">{name}</th><td>{few(height(first[i], line))}</td><td>{few(fits(line, h, t))}</td><td>{few(total(first[i], h, t))}</td><td><b>{few(height(mind[i], line))}</b></td></tr>{/each}</tbody>
			</table>
		</div>
		<p class="under">들어맞는 정도는 p = {fmt(line, 2)}인 동전에서 지금 같은 결과가 나올 가능성입니다. 가장 잘 맞는 동전을 1로 쳤습니다. 같은 결과를 보았으니 두 사람에게 똑같습니다.</p>
		<Formula html={tex`\begin{aligned}\ca{\text{지우}}&:\ \frac{\hand{\live{a}{2}}+\live{h}{0}}{\hand{\live{s}{8}}+\live{n}{0}}=\live{ga}{0.250}\\[12pt] \cb{\text{민재}}&:\ \frac{\hand{\live{b}{6}}+\live{h}{0}}{\hand{\live{u}{8}}+\live{n}{0}}=\live{gb}{0.750}\end{aligned}`} live={{ a: SEEN[jiwoo] / 4, s: SEEN[jiwoo], b: (SEEN[minjae] * 3) / 4, u: SEEN[minjae], h, n, ga: cap < 1 ? '–' : fmt(guess[0], 3), gb: fmt(guess[1], 3) }} say="예전에 본 앞면과 새로 본 앞면을 더해, 예전 횟수와 새 횟수를 더한 값으로 나눈다">
			믿음의 한가운데(평균)는 <span class="k-hand">예전에 본 셈</span>과 새로 본 결과를 합친 앞면의 비율입니다. {cap < 1 ? '절반을 넘는 값을 막아 둔 지우에게는 이 식이 맞지 않습니다.' : '예전에 본 셈이 클수록 새 결과 하나가 덜 움직입니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="던진 횟수에 따라 두 사람이 어림한 비율" height={280} x={[0, Math.max(50, n)]} y={[0, 1]} fy={(v) => pct(v)} xlabel="던진 횟수" ylabel="어림한 앞면의 비율" series={[{ name: '지우', data: story.a, tone: 'c1' }, { name: '민재', data: story.b, tone: 'c2' }, { name: '나온 비율', data: story.r, tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>처음 믿음을 어떻게 잡아야 하는지는 이 계산이 알려 주지 않습니다. 증거가 적을 때는 처음 믿음이 답을 크게 좌우하므로, 무엇을 믿고 시작했는지 함께 밝혀야 합니다.</p>
		<p>두 사람이 가까워진 것은 결과가 어떻게 나오는지를 똑같이 이해했기 때문입니다. 한 사람이 ‘던지는 쪽이 속인다’고 여긴다면 같은 결과를 보고도 생각이 가까워지지 않을 수 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>영국의 토머스 베이즈가 남긴 원고에서 시작되었습니다. 베이즈가 세상을 떠난 뒤 친구 리처드 프라이스가 원고를 다듬어 왕립학회에 보냈고, 1763년 12월에 발표되었습니다. 1774년에는 프랑스의 라플라스가 일어난 일을 보고 그 원인의 확률을 구하는 이론을 더 넓은 꼴로 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.flips { display: flex; align-items: center; gap: 16px; margin-bottom: 8px; min-height: 26px; }
	.flips ol { flex: 1; min-width: 0; list-style: none; display: flex; gap: 4px; margin: 0; padding: 0; overflow: hidden; }
	.flips li { flex: none; width: 24px; height: 24px; border: 1.5px solid var(--ink); border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 600; line-height: 1; }
	.flips .head { background: var(--ink); color: var(--paper); }
	.flips .old { opacity: 0.32; }
	.flips .none { width: auto; border: 0; font-size: 14px; font-weight: 400; color: var(--ink3); }
	.flips p { flex: none; margin: 0; font-size: 15px; line-height: 1.4; }
	.cut { stroke: var(--hand); stroke-width: 2; stroke-dasharray: 6 5; }
	.seen { fill: var(--ink); }
	text { font-size: 13px; font-weight: 500; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.who { font-size: 15px; font-weight: 650; fill: var(--ink); }
	.worked { margin-top: 24px; }
	.worked caption { text-align: left; font-size: 16px; color: var(--ink2); padding-bottom: 4px; }
	.worked th, .worked td { white-space: nowrap; }
	.under { margin: 8px 0 26px; font-size: 16px; line-height: 1.7; color: var(--ink2); max-width: 38em; }
	.one { display: flex; gap: 8px; }
	.two { flex: 1 0 100%; display: flex; flex-wrap: wrap; gap: 12px 36px; }
	/* 휴대전화에서는 두 슬라이더를 나란히 두어 조작부가 그림을 가리지 않게 한다 */
	@media (max-width: 640px) { .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; } .two :global(.slider) { min-width: 0; } }
</style>
