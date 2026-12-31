<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Btn, Formula, Runner, tex, rng, fmt, pct, alpha, mark, clamp, josa, type Scale } from '#kit';
	import { best, contest, EVEN, pickNext, pull, search, study, worth, type Look } from './algo';
	import { cookie, sugar, surprise, type Food } from './foods';

	/* 여덟 번만 구울 수 있다. 그림은 반 도 간격으로 그리고, 온도는 1도 단위로 고른다 */
	const TIMES = EVEN.length, AT = Array.from({ length: 161 }, (_, i) => 140 + i / 2), DEG = AT.filter(Number.isInteger);
	const first = (f: Food): Look[] => f.start.map((x) => ({ x, y: Math.round(f.f(x)) }));

	let food = $state.raw<Food>(cookie);
	let bold = $state(2), show = $state(false);
	let seen = $state.raw<readonly Look[]>(first(cookie));
	let own = $state<number | null>(null); // 독자가 직접 고른 온도
	let doughs = 0;

	const mind = $derived(study(AT, seen)), past = $derived(study(AT, seen.slice(0, -1)));
	const done = $derived(seen.length >= TIMES), started = $derived(seen.length > 2);
	const advice = $derived(AT[pickNext(mind, seen, bold)]);
	const x = $derived(own ?? advice), at = $derived(AT.indexOf(x));
	const top = $derived(best(seen)), last = $derived(seen[seen.length - 1]), was = $derived(AT.indexOf(last.x));
	const open = $derived(show || done);
	const days = $derived(Array.from({ length: TIMES }, (_, i) => seen[i] ?? null));

	const run = new Runner({
		rate: 0.75,
		step() { if (seen.length >= TIMES) return false; seen = [...seen, { x, y: Math.round(food.f(x)) }]; own = null; return seen.length < TIMES; },
		reset() { seen = first(food); own = null; }
	});
	function bake(f: Food, k: number, see: boolean) { food = f; bold = k; show = see; run.reset(); run.play(); }
	function fresh() { doughs++; const r = rng(300 + doughs); food = surprise(doughs, () => r.next()); show = false; run.reset(); }

	/* 다 구운 뒤에 견줄 것들 */
	const peak = $derived(DEG.reduce((a, b) => (food.f(b) > food.f(a) ? b : a))), high = $derived(Math.round(food.f(peak)));
	const even = $derived(Math.max(...EVEN.map((v) => Math.round(food.f(v)))));
	const rival = $derived(bold < 1 ? { text: '모르는 곳을 2만큼 살폈다면', y: best(search(food.f, food.start, DEG, 2, TIMES)).y } : { text: '좋았던 곳 근처만 구웠다면', y: best(search(food.f, food.start, DEG, 0, TIMES)).y });
	const sd = (m: typeof mind, j: number) => Math.sqrt(m.vari[j]);
	/* 진짜 점수가 띠를 가장 멀리 벗어난 온도. 8점 넘게 벗어났을 때만 이야기한다 */
	const missed = $derived.by(() => {
		const over = (v: number) => Math.abs(food.f(v) - mind.mean[AT.indexOf(v)]) - 2 * sd(mind, AT.indexOf(v));
		const v = DEG.reduce((a, b) => (over(b) > over(a) ? b : a)), j = AT.indexOf(v);
		return over(v) > 8 ? { x: v, y: Math.round(food.f(v)), mean: fmt(mind.mean[j], 0), wide: fmt(2 * sd(mind, j), 0) } : null;
	});
	/* 붙어 있는 점의 번호는 겹치지 않게 층을 나누어 적는다 */
	function tags(s: Scale) {
		const ends: number[] = [];
		return seen.map((p, i) => ({ n: i + 1, px: s.x(p.x), py: s.y(p.y) })).sort((a, b) => a.px - b.px).map((t) => {
			const free = ends.findIndex((v) => t.px - v > 14), k = free < 0 ? ends.length : free;
			ends[k] = t.px;
			return { ...t, py: t.py - 11 - 14 * k };
		});
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, path = (f: (j: number) => number) => { g.beginPath(); AT.forEach((v, j) => g.lineTo(s.x(v), s.y(f(j)))); };
		g.save(); g.beginPath(); g.rect(s.l, s.t - 6, s.r - s.l, s.b - s.t + 6); g.clip(); g.lineJoin = 'round';
		if (started) { g.strokeStyle = c.rule2; g.lineWidth = 1.5; for (const k of [-2, 0, 2]) { path((j) => past.mean[j] + k * sd(past, j)); g.stroke(); } }
		g.fillStyle = alpha(c.model, 0.17); path((j) => mind.mean[j] + 2 * sd(mind, j)); for (let j = AT.length - 1; j >= 0; j--) g.lineTo(s.x(AT[j]), s.y(mind.mean[j] - 2 * sd(mind, j))); g.closePath(); g.fill();
		if (open) { g.strokeStyle = c.good; g.lineWidth = 2.25; g.setLineDash([7, 5]); path((j) => food.f(AT[j])); g.stroke(); g.setLineDash([]); }
		g.strokeStyle = c.model; g.lineWidth = 2.5; path((j) => mind.mean[j]); g.stroke();
		g.restore();
		seen.forEach((p) => mark(g, s.x(p.x), s.y(p.y), 6, c.ink, c.paper));
	}
	const roof = $derived(1.16 * Math.max(...AT.map((_, j) => worth(mind, j, bold))));
	function drawWorth(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, area = (lo: (j: number) => number, hi: (j: number) => number) => { g.beginPath(); AT.forEach((v, j) => g.lineTo(s.x(v), s.y(hi(j)))); for (let j = AT.length - 1; j >= 0; j--) g.lineTo(s.x(AT[j]), s.y(lo(j))); g.closePath(); g.fill(); };
		g.fillStyle = alpha(c.model, 0.17); area(() => 0, (j) => mind.mean[j]);
		g.fillStyle = alpha(c.model, 0.5); area((j) => mind.mean[j], (j) => worth(mind, j, bold));
		g.strokeStyle = c.model; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); AT.forEach((v, j) => g.lineTo(s.x(v), s.y(worth(mind, j, bold)))); g.stroke();
	}

	/* 봉우리 두 개짜리 곡선 200개에서 저마다 여덟 번씩 맡겨 본다. 첫 그림이 늦어지지 않게 조금씩 나누어 센다 */
	const BOLDS = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6], CURVES = 200;
	let tally = $state.raw<{ found: number[]; even: number } | null>(null);
	$effect(() => {
		const r = rng(77), sum = BOLDS.map(() => 0);
		let level = 0, n = 0, id = setTimeout(slice, 400);
		function slice() {
			const t = performance.now();
			do { const c = contest(() => r.next(), 1, BOLDS); c.found.forEach((v, i) => (sum[i] += v)); level += c.even; n++; } while (n < CURVES && performance.now() - t < 5);
			if (n >= CURVES) tally = { found: sum.map((v) => v / n), even: level / n }; else id = setTimeout(slice, 8);
		}
		return () => clearTimeout(id);
	});
	const near = $derived(last.x + 5 <= 220 ? last.x + 5 : last.x - 5), by = $derived(AT.indexOf(near));
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '구워서 잰 점수' }, { tone: 'model', text: '예측한 점수', mark: 'line' }, { tone: 'model', text: '진짜 점수가 있을 만한 폭', mark: 'area' },
		...(started ? [{ tone: 'rule2', text: '옅은 선은 바로 앞의 예측', mark: 'line' } as const] : []), ...(done ? [] : [{ tone: 'hand', text: '다음에 구울 온도', mark: 'dash' } as const]), ...(open ? [{ tone: 'good', text: '숨은 곡선', mark: 'dash' } as const] : [])
	]}
	predict={{
		ask: '168도에서 54점, 152도에서 64점이 나왔습니다. 남은 여섯 번을 점수가 좋았던 온도 근처에서만 구우면 어떻게 될까요?',
		options: ['조금씩 나아져 가장 맛있는 온도에 닿는다', '근처의 낮은 봉우리에 머문다', '점수가 오르지 않고 64점에 멈춘다'],
		answer: 1,
		because: '근처만 구우면 71점까지는 금세 오르지만, 멀리 92점짜리 봉우리가 있다는 것은 끝내 모릅니다. 안 구워 본 곳에 몇 번을 써야 알게 됩니다.',
		check: '해 보기에서 ‘좋았던 곳 근처만 굽기’를 눌러 보세요. 다 구우면 숨은 곡선이 나타납니다.'
	}}
	change={{ from: 'bayes', text: '숫자 하나가 아니라 곡선 전체에 대한 믿음을 고치고, 그 믿음을 보고 다음에 잴 곳까지 정합니다.' }}
	tries={[
		{ title: '좋았던 곳 근처만 굽기', look: '모르는 곳을 0만큼 살핍니다. 158도의 낮은 봉우리 둘레만 맴돌다가 71점으로 끝납니다. 오른쪽의 높은 봉우리는 끝까지 모릅니다.', run: () => bake(cookie, 0, false) },
		{ title: '모르는 곳도 섞어 굽기', look: '2만큼 살핍니다. 먼저 양쪽 끝을 구워 띠를 좁힌 다음 오른쪽으로 옮겨 가 91점을 찾습니다.', run: () => bake(cookie, 2, false) },
		{ title: '모르는 곳만 찾아다니기', look: '6만큼 살핍니다. 셋째 날에 88점을 찾고도 넷째 날부터 먼 곳을 돌아다닙니다. 마지막 날에야 근처로 돌아와 88점에 그칩니다.', run: () => bake(cookie, 6, false) },
		{ title: '맛이 갑자기 튀는 과자', look: '172도 둘레에서만 맛이 95점까지 튑니다. 그 자리의 띠는 실처럼 좁지만 진짜 곡선은 띠를 한참 벗어납니다. 매끄럽게 변한다는 가정이 틀렸기 때문입니다.', run: () => bake(sugar, 2, true) }
	]}
	data="숨은 곡선은 모두 지어낸 것입니다. 실제로 과자를 구워 잰 점수가 아닙니다."
>
	{#snippet intro()}
		<p>쿠키가 가장 맛있어지는 온도를 찾으려고 합니다. 한 판 굽는 데 하루가 걸려 여덟 번밖에 못 굽습니다. 구울 때마다 곡선 전체를 짐작하고, 그 짐작을 보고 다음 온도를 고릅니다.</p>
	{/snippet}

	{#snippet stage()}
		<ol class="days" aria-label="{food.name}를 구운 여덟 날">
			{#each days as d, i (i)}<li class={{ best: d?.x === top.x && d === seen.find((p) => p.x === top.x), next: i === seen.length, none: !d }}><span>{i + 1}일<i>{#if d || i === seen.length}&nbsp;· {d ? d.x : x}도{/if}</i></span><b class="num">{d ? d.y + '점' : i === seen.length ? '?' : ''}</b></li>{/each}
		</ol>
		<Plot x={[137, 223]} y={[0, 108]} aspect={2.6} maxHeight={320} xticks={[140, 160, 180, 200, 220]} yticks={[0, 25, 50, 75, 100]} fx={(v) => v + '도'} ylabel="맛 점수" label="온도마다 예측한 맛 점수와 모르는 폭" {draw}>
			{#snippet children(s)}
				{#each tags(s) as t (t.n)}<text x={t.px} y={t.py} text-anchor="middle">{t.n}</text>{/each}
				{#if !done}
					<line class="cut" x1={s.x(x)} x2={s.x(x)} y1={s.t} y2={s.b} />
					<text class="next" x={s.x(x) + (x > 200 ? -14 : 14)} y={s.b - 7} text-anchor={x > 200 ? 'end' : 'start'}>다음은 {x}도</text>
					<Handle {s} {x} y={s.iy(s.b - 12)} axis="x" bx={[140, 220]} label="다음에 구울 온도" onmove={(q) => { run.pause(); own = Math.round(clamp(q.x, 140, 220)); }} />
				{/if}
			{/snippet}
		</Plot>
		<p class="cap"><b>다음에 구워 볼 만한 정도</b><span><i></i>예측한 점수</span><span><i class="wide"></i>모르는 폭 × {fmt(bold, 1)}</span></p>
		<Plot x={[137, 223]} y={[0, roof]} aspect={5.6} maxHeight={132} xticks={[140, 160, 180, 200, 220]} yticks={[]} fx={(v) => v + '도'} grid={false} label="온도마다 다음에 구워 볼 만한 정도. 가장 높은 자리는 {advice}도" draw={drawWorth}>
			{#snippet children(s)}
				{#if !done}
					<line class="cut" x1={s.x(x)} x2={s.x(x)} y1={s.t} y2={s.b} />
					<path class="peak" d="M{s.x(advice) - 6.5} {s.y(worth(mind, AT.indexOf(advice), bold)) - 13}h13l-6.5 10Z" />
				{/if}
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="맡겨 두기" step={done ? '여덟 번 끝' : `${x}도로 굽기`} always />
		<Slider label="모르는 곳을 살피는 정도" bind:value={bold} min={0} max={6} step={0.5} f={(v) => fmt(v, 1)} ends={['좋았던 곳 근처', '모르는 곳']} onchange={() => (own = null)} />
		<div class="more"><Toggle label="숨은 곡선 보기" bind:checked={show} /><Btn onclick={fresh}>새 반죽 받기</Btn></div>
	{/snippet}

	{#snippet now()}
		{#if done}
			<p>여덟 번을 다 썼습니다. 찾은 최고는 {top.x}도에서 <b class="num">{top.y}점</b>이고, 숨은 곡선의 꼭대기는 {peak}도에서 {high}점입니다.</p>
			{#if missed}
				<p>{missed.x}도는 굽지 않고도 {missed.mean}점이라 예측했고, 빗나가도 위아래로 {missed.wide}점까지라고 믿었습니다. 진짜는 <b class="num">{missed.y}점</b>입니다.</p>
			{:else}
				<p>{rival.text} {rival.y}점, 고르게 나누어 구웠다면 {even}점이 최고입니다.</p>
			{/if}
		{:else}
			{#if started}
				<p>{seen.length}일째에 {last.x}도로 구워 <b class="num">{last.y}점</b>이 나왔습니다. 굽기 전에는 {fmt(past.mean[was], 0)}점쯤으로 예측했습니다. 지금까지 최고는 {top.x}도의 {top.y}점입니다.</p>
			{:else}
				<p>{josa(food.name, '을')} 이틀 동안 구워 {seen[0].x}도에서 {seen[0].y}점, {seen[1].x}도에서 {seen[1].y}점을 얻었습니다. 나머지 온도는 아직 짐작입니다.</p>
			{/if}
			<p>{own === null ? '다음으로 권하는 온도는' : '직접 고른 온도는'} <b class="num">{x}도</b>입니다. 예측은 {fmt(mind.mean[at], 0)}점이고, 위아래로 {fmt(2 * sd(mind, at), 0)}점까지 빗나갈 수 있다고 봅니다.{#if !started && own === null}{' '}주황색 손잡이를 끌면 다른 온도를 고를 수 있습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>가까운 온도끼리는 맛도 비슷하리라고 가정합니다. 그래서 구워 본 온도 둘레에서는 <b>띠</b>가 좁고 멀어질수록 넓어집니다. 파란 선은 가장 그럴듯한 점수이고, 진짜 점수가 띠 안에 있으리라고 95%쯤 믿습니다.</p>
		<p>아래 그림은 예측한 점수 위에 모르는 폭을 얹은 것입니다. 이 선이 가장 높은 온도를 다음에 굽습니다. 살피는 정도를 0으로 두면 얹는 것이 없어 대개 이미 좋았던 곳의 옆을 고르고, 크게 하면 안 구워 본 곳을 먼저 고릅니다. 한 번 구울 때마다 곡선 전체의 믿음을 고치고 다시 고릅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{구워 볼 만한 정도}(x)=\model{\mu(x)}+\hand{\kappa}\,\sigma(x)`} say="온도 x를 구워 볼 만한 정도는, 예측한 점수에 모르는 폭을 카파 배 해서 더한 값">
			μ(뮤)는 예측한 점수, σ(시그마)는 모르는 폭, <span class="k-hand">κ(카파)</span>는 모르는 곳을 살피는 정도입니다. 위 그림의 띠는 μ에서 위아래로 2σ까지입니다.
		</Formula>
		<Formula html={tex`\model{\live{m}{56.8}}+\hand{\live{k}{2.0}}\times\live{s}{17.3}=\live{w}{91.4}`} live={{ m: fmt(mind.mean[at], 1), k: fmt(bold, 1), s: fmt(sd(mind, at), 1), w: fmt(worth(mind, at, bold), 1) }} say="예측한 점수 더하기 카파 곱하기 모르는 폭">
			{x}도의 값입니다. {own === null || own === advice ? (done ? '한 번 더 구울 수 있다면 여기를 굽습니다.' : '아직 안 구운 온도 가운데 가장 높습니다.') : `가장 높은 자리는 ${advice}도이고 ${fmt(worth(mind, AT.indexOf(advice), bold), 1)}입니다.`}
		</Formula>
		<Formula html={tex`\live{a}{50.0}+\live{g}{0.880}\times(\live{y}{54}-\live{b}{50.0})=\live{r}{54.1}`} live={{ a: fmt(past.mean[by], 1), g: fmt(pull(past, was, by), 3), y: last.y, b: fmt(past.mean[was], 1), r: fmt(mind.mean[by], 1) }} say="앞의 예측에, 빗나간 만큼의 일부를 더하면 새 예측">
			{last.x}도를 굽고 나서 5도 옆 {near}도의 예측을 고치는 계산입니다. 괄호 안은 {last.x}도에서 예측이 빗나간 만큼이고, 앞의 수는 두 온도의 맛이 얼마나 함께 움직이는지입니다. 멀수록 0에 가까워집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="title">아무렇게나 지은 곡선 {CURVES}개에서, 여덟 번 안에 꼭대기에서 3점 안쪽까지 찾은 비율</p>
		<Chart label="모르는 곳을 살피는 정도에 따라 꼭대기 가까이 찾은 곡선의 비율" height={250} x={[0, 6]} y={[0, 1.14]} fy={(v) => pct(v)} xlabel="모르는 곳을 살피는 정도" series={tally ? [{ name: '맡겨서 찾은 비율', data: BOLDS.map((k, i): [number, number] => [k, tally!.found[i]]), tone: 'model' }] : []} hline={tally ? { at: tally.even, text: `고르게 여덟 번 ${pct(tally.even)}` } : undefined} vline={tally ? { at: bold, text: '지금' } : undefined} empty="곡선 200개를 구워 보는 중" />
	{/snippet}

	{#snippet limit()}
		<p>띠가 좁다고 예측이 반드시 맞는 것은 아닙니다. 맛이 온도를 따라 매끄럽게 변한다고 가정하고 그린 띠입니다. 여기서는 10도쯤 떨어지면 맛이 달라진다고 미리 정해 두었고, 실제로는 이 정도도 재어 가며 함께 맞춥니다. 구워 볼 만한 정도를 매기는 식도 여러 가지이고, 여기서는 그 가운데 간단한 것을 썼습니다.</p>
		<p>온도 하나만 고를 때는 고르게 여덟 번 구워도 이 쿠키에서 88점을 얻습니다. 온도, 시간, 설탕을 여덟 단계씩 고르게 재려면 512번을 구워야 합니다. 그래서 이 방법은 정할 것이 여럿일 때 더 쓸모 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>리투아니아 빌뉴스의 연구소에서 일하던 요나스 모츠쿠스가 함수의 가장 큰 값이나 작은 값을 베이즈 방법으로 찾는 연구를 1974년 7월 노보시비르스크 학회에서 발표했고, 글은 1975년에 나왔습니다. 그에 앞서 1964년에는 쿠슈너가 모르는 함수를 확률로 다루어 가장 큰 값을 찾는 방법을 냈습니다. 1998년 존스, 숀라우, 웰치는 한 번 계산하는 데 시간과 돈이 많이 드는 공학 설계에 맞춘 알고리즘을 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.days { list-style: none; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; margin: 0 0 6px; padding: 0; }
	.days li { height: 48px; padding: 3px 8px; border: 1px solid var(--rule2); line-height: 1.35; white-space: nowrap; }
	.days span { display: block; font-size: 13px; color: var(--ink2); }
	.days i { font-style: normal; }
	.days b { font-size: 17px; }
	.days .none { border-style: dashed; }
	.days .best { border-color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); }
	.days .next { border-color: var(--hand); border-style: solid; }
	.days .next b { color: var(--hand-ink); }
	.cap { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; margin: 6px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.cap b { font-size: 15px; font-weight: 600; color: var(--ink); }
	.cap span { display: inline-flex; align-items: center; gap: 6px; }
	.cap i { width: 13px; height: 13px; background: var(--model); opacity: 0.17; }
	.cap .wide { opacity: 0.5; }
	text { font-size: 13px; font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.next { font-size: 14px; fill: var(--hand-ink); }
	.cut { stroke: var(--hand); stroke-width: 2; stroke-dasharray: 6 5; }
	.peak { fill: var(--ink); }
	.more { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 24px; }
	.title { margin: 0 0 10px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	/* 오른쪽 글과 나란히 놓이면서 그림이 가장 좁아지는 폭 */
	@media (min-width: 1040px) and (max-width: 1140px) { .days li { padding: 3px 4px; } .days span { font-size: 12px; letter-spacing: -0.02em; } }
	@media (max-width: 640px) {
		.days b { font-size: 15px; }
		.days { gap: 3px; }
		.days li { height: 44px; padding: 3px 0; text-align: center; }
		.days span { font-size: 12px; }
		.days i { display: none; }
	}
</style>
