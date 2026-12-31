<script lang="ts">
	import { Sim, Player, Slider, Choice, Toggle, Bars, Formula, M, Plot, Runner, tex, itex, alpha, clamp, fmt, int, mark, type Scale } from '#kit';
	import { BIKE_HOURLY_SOURCE } from '#data/bike-hourly.ts';
	import Track from '../../worlds/seasons/Track.svelte';
	import Frame from '../../worlds/seasons/Frame.svelte';
	import Compare from '../../worlds/seasons/Compare.svelte';
	import { DAY, DAYS, HOURS, Y, miss, when } from '../../worlds/seasons/series.ts';
	import Cloud from './Cloud.svelte';
	import { ahead, alike, fit, size, split } from './algo.ts';

	/* 평일 저녁 6시의 대여 수만 뽑는다. 금요일 다음은 월요일로 잇는다 */
	const WORK = Array.from({ length: DAYS }, (_, d) => d).filter((d) => d % 7 < 5);
	const X = WORK.map((d) => Y[d * DAY + 18]), AT = WORK.map((d) => d * DAY + 18);
	const FIRST = 10, LAST = 25, START = 12, H = 5, WIDE = 1.2816; // 정규분포에서 가운데 80%

	let n = $state(START), held = $state(false); // 지금까지 본 평일 수
	let d = $state(0), pm = $state(0), tm = $state(0), auto = $state(false);
	const here = $derived(WORK[n] * DAY);
	const seen = $derived(X.slice(0, n)), real = $derived(X.slice(n, n + H));
	const coef = $derived(auto ? fit(seen, d) : { phi: pm, theta: tm });
	const p = $derived(split(seen, d, coef.phi, coef.theta));
	const far = $derived(ahead(seen, p, H));
	const say = $derived(far.y.map((v) => Math.max(0, v)));
	const sizes = $derived([0, 1, 2].map((k) => size(split(seen, k, 0, 0).z)));

	/* 세 그림이 같은 눈금을 쓴다. 뺀 횟수를 바꿔도 눈금이 그대로라 출렁임을 견줄 수 있다 */
	const lim = $derived.by(() => { const top = Math.max(...[0, 1, 2].flatMap((k) => split(seen, k, 0, 0).z.map(Math.abs))); return [500, 1000, 1500, 3000].find((v) => v * 1.08 >= top) ?? 3000; });

	const past = $derived(p.e.slice(5 - d).reduce((s, v) => s + Math.abs(v), 0) / (n - 5));
	const copyPast = $derived(miss(X.slice(0, n - 5), X.slice(5, n)));
	const next = $derived(miss(say, real)), copy = $derived(miss(X.slice(n - 5, n), real));

	const run = new Runner({
		rate: 1.5,
		step() { if (n >= LAST) return false; n++; return n < LAST; },
		reset() { n = START; held = false; }
	});
	function move(h: number, hold = false) { run.pause(); run.done = false; const day = Math.round(h / DAY), i = WORK.findIndex((q) => q >= day); n = clamp(i < 0 ? LAST : i, FIRST, LAST); held = hold; }
	function set(day: number, times: number, phi = 0, theta = 0, fitted = false) { run.reset(); d = times; pm = phi; tm = theta; auto = fitted; n = day; }
	function hand(phi: number, theta: number) { auto = false; pm = phi; tm = theta; }

	const base = $derived(d === 0 ? p.c : d === 1 ? X[n - 1] : 2 * X[n - 1] - X[n - 2]);
	const zl = $derived(p.z[p.z.length - 1]), el = $derived(p.e[p.e.length - 1]);
	const plain = $derived(Math.abs(coef.phi) < 0.01 && Math.abs(coef.theta) < 0.01);
	const md = (i: number) => { const w = when(AT[i]); return `${w.month}월 ${w.day}일`; };
	const sign = (v: number) => (Math.abs(v) < 0.005 ? '0.00' : (v < 0 ? '−' : '+') + fmt(Math.abs(v), 2));
	const plus = (v: number) => (Math.abs(v) < 0.5 ? '0' : (v < 0 ? '−' : '+') + int(Math.abs(v)));
	const paren = (v: number) => (v < -0.5 ? `(−${int(-v)})` : int(Math.max(0, v)));
	const LAG = ['하루 전', '이틀 전', '사흘 전', '나흘 전', '닷새 전'];
	const same = $derived(LAG.map((label, k) => ({ label, value: alike(p.z, k + 1) })));
	const left = $derived(LAG.map((label, k) => ({ label, value: alike(p.e.slice(1), k + 1) })));

	const times = $derived(AT.slice(d, n));
	function wave(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = size(p.z);
		g.save(); g.beginPath(); g.rect(0, 0, s.w, s.h); g.clip();
		g.fillStyle = alpha(c.ink3, 0.14); g.fillRect(0, s.y(w), s.w, s.y(-w) - s.y(w));
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(0, s.y(0)); g.lineTo(s.w, s.y(0)); g.stroke();
		g.strokeStyle = c.ink; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath(); p.z.forEach((v, i) => (i ? g.lineTo(s.x(times[i]), s.y(v)) : g.moveTo(s.x(times[i]), s.y(v)))); g.stroke();
		p.z.forEach((v, i) => mark(g, s.x(times[i]), s.y(v), 3.6, c.ink, c.paper));
		g.restore();
	}
</script>

<Sim
	legend={[{ tone: 'ink', text: '실제로 빌린 수' }, { tone: 'ink', text: '아직 못 본 값', mark: 'ring' }, { tone: 'model', text: '모델의 예측', mark: 'line' }, { tone: 'model', text: '예측의 폭 (80%)', mark: 'area' }, { tone: 'err', text: '빗나간 만큼', mark: 'line' }, { tone: 'hand', text: '지금 (끌어 옮기기)', mark: 'ring' }]}
	predict={{
		ask: '①에서 1번을 고르면 날마다 바로 앞 평일의 값을 뺍니다. 떠돌던 높이가 사라져 지금 화면의 예측이 좋아집니다. 한 번 더 빼면 어떻게 될까요?',
		options: ['예측이 더 정확해진다', '한 번 뺄 때와 비슷하다', '출렁임이 커지고 더 빗나간다'],
		answer: 2,
		because: '한 번 빼서 이미 높이가 일정해졌습니다. 또 빼면 없앨 것은 없고, 이웃한 두 차이의 우연한 출렁임이 합쳐져 커지기만 합니다.',
		check: '①의 단추를 0번, 1번, 2번으로 바꾸면서 출렁임의 크기와 위 그림의 예측을 보세요.'
	}}
	tries={[
		{ title: '점에 맞춰 ②의 선 기울이기', look: '②의 점들이 오른쪽 위로 늘어서 있습니다. 어제 평균보다 많이 빌렸으면 오늘도 많이 빌렸다는 뜻입니다. φ를 0.8로 올리면 남은 출렁임이 줄고, 예측은 어제 높이에서 평균 쪽으로 천천히 돌아갑니다.', run: () => set(START, 0, 0.8) },
		{ title: '앞 값을 두 번 빼기', look: '출렁임이 한 번 뺐을 때보다 커집니다. 어제 하루의 내림을 날마다 되풀이한다고 보아 예측이 곤두박질치고, 폭도 부채처럼 벌어집니다.', run: () => set(START, 2) },
		{ title: '휴일 다음 날 예측하기', look: '광복절 저녁에는 925회뿐이었습니다. θ가 0이면 그 어긋남이 통째로 남는다고 보아 내내 925회라고 말합니다. θ를 왼쪽으로 밀수록 어긋남을 잊고 평소 높이로 돌아옵니다. 실제 다음 날은 2,481회였습니다.', run: () => set(23, 1) },
		{ title: '저절로 맞추며 하루씩 보내기', look: '날마다 φ와 θ를 다시 맞춥니다. 자료가 적어서 하루만 늘어도 두 선이 돌아갑니다. 광복절이 들어온 뒤에 가장 크게 흔들립니다.', run: () => { set(FIRST, 1, 0, 0, true); run.play(); } }
	]}
	change={{ from: 'holt-winters', text: '높이와 무늬를 나누지 않고, 앞 값과의 차이를 낸 뒤 어제 일이 오늘까지 얼마나 남는지를 따집니다.' }}
	data={`${BIKE_HOURLY_SOURCE}. 월요일마다 큰비가 온 앞의 두 주는 빼고 7월 16일부터 썼습니다`}
>
	{#snippet intro()}
		<p>평일 저녁 6시에 서울 공공자전거를 몇 번 빌렸는지 이었습니다. 몇 주에 걸쳐 줄었다가 다시 늘어 평균만으로는 맞히기 어렵습니다. 모델은 ‘지금’ 선의 왼쪽만 보고 앞으로 평일 닷새를 예측합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Frame now={here} {held} wide={[0, HOURS]} back={14} span={24}>
			{#snippet children(from, to, narrow)}
				<Track {from} {to} y={[0, 3200]} height={narrow ? 240 : 262} days label="평일 저녁 6시의 대여 수와 앞으로 닷새의 예측" ylabel="저녁 6시 대여 수 (회)" yticks={[0, 1000, 2000, 3000]} now={here} onnow={move} onend={() => (held = false)} min={WORK[FIRST] * DAY} max={WORK[LAST] * DAY} snap={DAY} tag={`지금 ${md(n)}`}
					areas={[{ x: [AT[n - 1], ...AT.slice(n, n + H)], lo: [X[n - 1], ...far.y.map((v, i) => Math.max(0, v - WIDE * far.sd[i]))], hi: [X[n - 1], ...far.y.map((v, i) => Math.max(0, v + WIDE * far.sd[i]))], tone: 'model', opacity: 0.15 }]}
					gaps={{ x: AT.slice(n, n + H), a: say, b: real, tone: 'err' }}
					lines={[
						{ x: AT.slice(d + 1, n), y: p.e.slice(1).map((v, i) => X[i + d + 1] - v), tone: 'model', width: 1.8, opacity: 0.75 },
						{ x: AT.slice(0, n), y: seen, tone: 'ink', width: 1.4, dot: 4 },
						{ x: AT.slice(n - 1), y: X.slice(n - 1), tone: 'ink', width: 1.2, opacity: 0.35 },
						{ x: AT.slice(n + H), y: X.slice(n + H), tone: 'ink', dot: 3.6, loose: true, hollow: true, opacity: 0.35 },
						{ x: AT.slice(n, n + H), y: real, tone: 'ink', dot: 4, loose: true, hollow: true },
						{ x: [AT[n - 1], ...AT.slice(n, n + H)], y: [X[n - 1], ...say], tone: 'model', width: 2.2 },
						{ x: AT.slice(n, n + H), y: say, tone: 'model', dot: 4.5, loose: true }
					]} />
			{/snippet}
		</Frame>
		<Compare max={600} groups={[
			{ title: '지난 기록에서 다음 날 맞히기', items: [{ label: '이 방법', value: past }, { label: '지난주 값 그대로', value: copyPast, tone: 'ink3' }] },
			{ title: '지금부터 평일 닷새 맞히기', items: [{ label: '이 방법', value: next }, { label: '지난주 값 그대로', value: copy, tone: 'ink3' }] }
		]} />
		<div class="steps">
			<div class="one">
				<p><b>① 앞 값 빼기</b><span class="num">출렁임 ±{int(size(p.z))}</span></p>
				<Plot x={[-8, here]} y={[-lim, lim]} axes={false} aspect={0.01} maxHeight={150} label="앞 값을 뺀 값이 날마다 오르내린 모양" draw={wave}>
					{#snippet children(s: Scale)}<text class="k" x="3" y="12">{d === 0 ? '평균에서 벗어난 만큼' : d === 1 ? '어제보다 늘어난 만큼' : '그 늘어난 만큼이 또 바뀐 만큼'} +{int(lim)}</text>{/snippet}
				</Plot>
			</div>
			<div>
				<p><b>② 어제 값 덜기</b><span class="num">남은 출렁임 ±{int(size(p.rest))}</span></p>
				<Cloud x={p.z.slice(0, -1)} y={p.z.slice(1)} slope={coef.phi} {lim} last={zl} height={150} label="뺀 값의 어제와 오늘" />
			</div>
			<div>
				<p><b>③ 어제 어긋남 덜기</b><span class="num">남은 출렁임 ±{int(size(p.e))}</span></p>
				<Cloud x={p.e.slice(0, -1)} y={p.rest.slice(1)} slope={coef.theta} {lim} last={el} height={150} label="어제 어긋난 만큼과 오늘 남은 것" />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<div class="ctl">
			<div style:grid-area="d"><Choice label="① 앞 값을 몇 번 뺄까" bind:value={d} options={[{ value: 0, label: '0번' }, { value: 1, label: '1번' }, { value: 2, label: '2번' }]} /></div>
			<div style:grid-area="a"><Slider label="② 어제 값의 몫 φ" value={coef.phi} min={-0.95} max={0.95} step={0.05} f={sign} ends={['거꾸로', '그대로']} onchange={(v) => hand(v, coef.theta)} /></div>
			<div style:grid-area="b"><Slider label="③ 어긋남의 몫 θ" value={coef.theta} min={-0.95} max={0.95} step={0.05} f={sign} ends={['되돌아온다', '이어진다']} onchange={(v) => hand(coef.phi, v)} /></div>
			<div style:grid-area="p"><Player {run} play="하루씩 보내기" step="하루" always /></div>
			<div style:grid-area="f"><Toggle label="φ와 θ 저절로 맞추기" checked={auto} onchange={(v) => { if (v) auto = true; else hand(coef.phi, coef.theta); }} /></div>
		</div>
	{/snippet}

	{#snippet now()}
		<p>
			{#if d === 0}한 번도 빼지 않은 값의 출렁임은 <b class="num">±{int(sizes[0])}</b>회입니다.
			{:else}{d === 1 ? '한' : '두'} 번 빼니 출렁임이 ±{int(sizes[d - 1])}회에서 <b class="num">±{int(sizes[d])}</b>회로 {sizes[d] < sizes[d - 1] ? '줄었습니다' : '커졌습니다'}.{/if}
		</p>
		<p>
			{d === 0 ? '지금까지의 평균' : d === 1 ? '어제 값' : '어제의 오르내림을 한 번 더 이은 값'} <span class="num">{int(base)}</span>회{#if plain}를 그대로 {md(n)}의 예측으로 씁니다.{:else}에 ②에서 <span class="num">{plus(coef.phi * zl)}</span>회, ③에서 <span class="num">{plus(coef.theta * el)}</span>회를 보태 {md(n)}을 <b class="num">{int(say[0])}</b>회로 예측합니다.{/if} 실제는 <span class="num">{int(real[0])}</span>회였습니다.
		</p>
		<p>
			앞으로 평일 닷새는 하루에 평균 <b class="num">{int(next)}</b>회씩 빗나갑니다.
			{#if next < copy * 0.95}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)보다 낫습니다.
			{:else if next <= copy * 1.05}지난주 값을 그대로 쓴 예측(<span class="num">{int(copy)}</span>회)과 비슷합니다.
			{:else}지난주 값을 그대로 썼다면 <span class="num">{int(copy)}</span>회였습니다.{/if}
		</p>
	{/snippet}

	{#snippet how()}
		<p>먼저 그날 값에서 바로 앞 평일의 값을 빼서 <b>차이</b>를 봅니다. 대여 수가 몇 주에 걸쳐 오르내려도 차이는 0 둘레에서 비슷한 크기로 출렁입니다. 그다음 어제 값이 오늘까지 남은 몫 <span class="k-hand">φ</span>(파이)와, 어제 빗나간 만큼이 오늘까지 남은 몫 <span class="k-hand">θ</span>(세타)를 차례로 덜어 냅니다. 얼마나 남는지는 자료마다 달라서, 덜고 남은 출렁임이 가장 작아지는 φ와 θ를 찾습니다. 그래도 남은 것은 미리 알 수 없는 우연으로 봅니다.</p>
		<p>예측은 거꾸로 합니다. 어제의 두 숫자에 φ와 θ를 곱해 다음 차이를 구하고, 뺀 횟수만큼 다시 더해 원래 높이로 돌아옵니다. 옅은 파란 띠는 실제 값이 열 번에 여덟 번 들어올 것으로 본 폭입니다. ARIMA는 φ를 쓰는 자기회귀(AR), 앞 값 빼기(I), θ를 쓰는 이동평균(MA)을 이어 붙인 이름입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned} z_t &= y_t - y_{t-1} \\ z_t - z_{t-1} &= y_t - 2\,y_{t-1} + y_{t-2} \end{aligned}`} say="한 번 뺀 값은 오늘 빼기 어제, 두 번 뺀 값은 오늘 빼기 어제의 두 배 더하기 그제">
			위는 앞 값을 한 번 뺀 것, 아래는 두 번 뺀 것입니다. 두 번 빼면 어제 값이 두 배로 들어가 어제 하루의 우연까지 두 배로 실립니다.
		</Formula>
		<Formula html={tex`z_t = \hand{\varphi}\,z_{t-1} + \hand{\theta}\,e_{t-1} + \err{e_t}`} say="오늘 값은 파이 곱하기 어제 값, 더하기 세타 곱하기 어제 어긋남, 더하기 오늘 새로 생긴 어긋남">
			오늘 값은 어제 값의 φ배, 어제 어긋난 만큼의 θ배, <span class="k-err">오늘 새로 생긴 어긋남</span>을 더한 것입니다. 앞의 둘은 어제까지 보면 알지만 <M t={itex`\err{e_t}`} say="이 티" />는 오늘이 되어야 압니다.
		</Formula>
		<Formula html={tex`\model{\live{f}{2161}} = \live{base}{2439} + \hand{\live{phi}{0.80}}\times\live{z}{(-347)} + \hand{\live{theta}{0.00}}\times\live{e}{(-347)}`} live={{ f: int(base + coef.phi * zl + coef.theta * el), base: int(base), phi: fmt(coef.phi, 2), z: paren(zl), theta: fmt(coef.theta, 2), e: paren(el) }} say="지금 화면의 숫자를 넣은 예측">
			{md(n)}을 예측한 셈입니다. 맨 앞의 {int(base)}는 {d === 0 ? '지금까지 본 값의 평균입니다. 뺀 적이 없으면 예측은 멀리 갈수록 평균으로 돌아갑니다' : d === 1 ? '어제 값입니다. 한 번 빼면 예측은 어제 높이에서 이어집니다' : '어제의 오르내림을 한 번 더 이은 값입니다. 두 번 빼면 예측은 어제의 기울기를 따라 끝없이 뻗습니다'}.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div>
			<p class="t"><b>며칠 전과 얼마나 닮았나</b> 1이면 똑같이, −1이면 거꾸로 움직입니다</p>
			<p class="s">{d === 0 ? '빼지 않은 값' : d === 1 ? '한 번 뺀 값' : '두 번 뺀 값'}</p>
			<Bars items={same} max={1} f={(v) => sign(v)} label="뺀 값이 며칠 전과 닮은 정도" labelWidth="4em" tone="model" />
			<p class="s">φ와 θ까지 덜고 남은 어긋남</p>
			<Bars items={left} max={1} f={(v) => sign(v)} label="남은 어긋남이 며칠 전과 닮은 정도" labelWidth="4em" tone="model" />
			<p class="note">{same[0].value > 0.25 ? '위쪽 하루 전 막대가 오른쪽으로 뻗었습니다. 어제 높으면 오늘도 높은 편이라는 뜻이니, 어제의 어긋남이 오늘까지 남아 있습니다.' : same[0].value < -0.25 ? '위쪽 하루 전 막대가 왼쪽으로 뻗었습니다. 어제 위로 튀었으면 오늘은 아래로 튀는 편이라는 뜻입니다.' : '위쪽 하루 전 막대가 짧습니다. 어제의 어긋남이 오늘까지 거의 남지 않았다는 뜻입니다.'} 이 막대가 −0.5보다 더 왼쪽으로 가면 너무 많이 뺐다는 신호로 봅니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>날씨와 휴일을 모릅니다. 그래서 광복절이나 태풍이 온 날은 대개 예측의 폭을 훌쩍 벗어납니다. 평범한 날에도 이 폭은 좁게 나옵니다. 한 번 빼고 저절로 맞춘 예측 80개를 세어 보니, 열에 여덟이 들어와야 할 폭에 37개만 들어왔습니다. 짧은 기록에서 잰 출렁임이 앞으로도 그대로라고 보기 때문입니다.</p>
		<p>여기서는 φ를 먼저 맞추고 남은 것으로 θ를 맞춥니다. 실제 프로그램은 둘을 한꺼번에 맞추고, 이틀 전이나 사흘 전의 몫까지 넣어 보며 고릅니다. 주말은 저녁 모양이 달라 건너뛰었으므로 월요일의 ‘어제’는 금요일입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>조지 박스와 귈림 젱킨스는 1960년대 내내 시간에 따라 바뀌는 자료를 함께 연구해 1970년에 책으로 냈습니다. 이 책은 모형을 고르고, 값을 추정하고, 맞는지 살펴본 뒤 예측하는 순서를 정리했습니다. 어제 값으로 오늘을 설명하는 자기회귀는 1927년 율이 태양 흑점 수를 다루면서 먼저 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 24px; margin-top: 12px; }
	.steps > div { min-width: 0; }
	.steps p { display: flex; justify-content: space-between; gap: 8px; margin: 0 0 6px; font-size: 14px; line-height: 1.4; }
	.steps p span { color: var(--ink2); }
	.ctl { flex: 1 0 100%; min-width: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-areas: 'd a b' 'p p f'; gap: 16px 24px; align-items: end; }
	.ctl :global(.slider) { min-width: 0; max-width: none; }
	.k { font-size: 12px; fill: var(--ink3); paint-order: stroke; stroke: var(--paper); stroke-width: 3px; }
	.t { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.t b { display: block; font-size: 15px; color: var(--ink); }
	.s { margin: 14px 0 2px; font-size: 14px; font-weight: 550; }
	.note { margin: 12px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (max-width: 640px) {
		.steps { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 16px; }
		.one { grid-column: 1 / -1; }
		.steps p { flex-wrap: wrap; gap: 0 8px; }
		.ctl { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-areas: 'd f' 'a b' 'p p'; gap: 14px 16px; }
	}
</style>
