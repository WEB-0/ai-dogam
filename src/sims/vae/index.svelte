<script lang="ts">
	import { Sim, Pixels, Player, Slider, Chart, Formula, M, Runner, tex, itex, fmt, int, josa, pct } from '#kit';
	import { SOURCE } from '../../worlds/digits/data.ts';
	import Field from '../../worlds/restore/Field.svelte';
	import { fit, into } from '../../worlds/restore/fit.ts';
	import { differ, people } from '../../worlds/restore/sheets.ts';
	import Atlas, { type Spot } from './Atlas.svelte';
	import { apart, atlas, cloudOf, depth, EDGE, FORCE, K, miss, narrow, original, place, rates, revive, rim, stray, tight, TOUR, waysOf } from './algo.ts';

	/* 처음에 펼치는 쪽 WAY 는, 서른 가지로 펼쳐 보아 두 신경망이 같은 숫자로 읽은 칸의 몫이 평균과 비슷한 것(오토인코더 0.59, 세기 1 은 0.84)으로 골랐다 */
	const FIRST = 7, WAY = 3, LAST = FORCE.length - 1, ONE = FORCE.indexOf(1), SLOW = 0.8, START: Spot = { x: 0.75, y: 0.5 }, HOME: Spot = { x: 0, y: 0 };
	const group = $props.id();

	let at = $state(0); // 모으는 세기: FORCE[at]
	let digit = $state(FIRST); // 고른 숫자. 직접 썼으면 -1
	let img = $state.raw(people(FIRST)[0]); // 왼쪽 칸의 그림
	let base = $state.raw(people(FIRST)[0]); // 지도 한가운데에 놓은 그림. 직접 쓴 것은 배운 그림과 같은 크기와 자리로 맞춘 것
	let seed = $state(WAY); // 지도를 펼친 쪽
	let spot = $state.raw<Spot>(START); // 짚은 자리

	const ways = $derived(waysOf(seed));
	const clouds = $derived(FORCE.map((_, j) => cloudOf(j, base)));
	const cloud = $derived(clouds[at]);
	/** 세기마다 아홉 자리에서 되살린 그림. 큰 지도의 귀퉁이와 변과 한가운데 */
	const small = $derived(clouds.map((c, j) => atlas(j, c, ways, 3)));
	/** 둘레 여덟 장이 서로 다른 칸 */
	const vary = $derived(small.map((nine) => apart(nine.filter((_, i) => i !== 4))));
	const edge = $derived(at ? rim(cloud, ways) : null);
	const z = $derived(place(cloud.m, ways, spot.x, spot.y));
	const out = $derived(revive(at, z));
	const far = $derived(Math.max(Math.abs(spot.x), Math.abs(spot.y)));
	const inside = $derived(at > 0 && depth(cloud, z) <= EDGE);
	const off = $derived(differ(base, out));

	/** 해 보기가 대신 끌어 줄 자리들 */
	let path: Spot[] = [];
	const run = new Runner({
		rate: SLOW,
		step() {
			if (path.length && run.playing) { spot = path.shift()!; if (!path.length) { run.pause(); queueMicrotask(still); } return; }
			calm(); at = at === LAST ? 0 : at + 1;
			return at < LAST;
		},
		reset() { calm(); at = 0; seed = WAY; spot = START; open(FIRST); }
	});
	function calm() { path = []; run.rate = SLOW; }
	/** 재생을 멈추고, 언제든 다시 올려 볼 수 있게 둔다 */
	function still() { run.pause(); calm(); run.count = 0; run.done = false; }
	let later = 0;
	function open(d: number) { clearTimeout(later); digit = d; img = base = people(d)[0]; }
	/** 왼쪽 칸에 쓴 것. 획이 잠깐 멈추면 지도를 그 글씨 둘레로 다시 펼친다 */
	function write(next: Float32Array) {
		still(); clearTimeout(later); img = next; digit = -1;
		const f = fit(next);
		if (f) later = window.setTimeout(() => (base = into(next, f)), 90);
	}
	function gather(j: number) { still(); at = j; }
	function aim(p: Spot) { if (path.length) still(); spot = p; }
	function turn() { still(); seed++; }
	function scene(j: number, p: Spot, tour = false) {
		still(); open(FIRST); seed = WAY; at = j; spot = p;
		if (tour) { path = TOUR.map(([x, y]) => ({ x, y })); run.rate = 20; run.play(); }
	}

	const blank = $derived(!img.some((v) => v > 0)), own = $derived(digit < 0);
	const used = $derived(rates[at].used), order = $derived([...used, ...Array.from({ length: K }, (_, i) => i).filter((i) => !used.includes(i))]);
	/** 가장 많이 쓰는 숫자 하나 */
	const top = $derived(used[0] ?? 0);
	const wrong = $derived(miss(base, revive(at, cloud.m))), D = $derived(at ? stray(cloud) : 0);
	const line = (key: 'same' | 'read') => rates.map((r, j) => [j, r[key] * 100] as const);
	/** 작은 지도 아홉 장을 한 장으로 */
	function join(nine: readonly Float32Array[]): Float32Array {
		const o = new Float32Array(84 * 84);
		nine.forEach((p, i) => { for (let y = 0; y < 28; y++) o.set(p.subarray(y * 28, y * 28 + 28), (Math.floor(i / 3) * 28 + y) * 84 + (i % 3) * 28); });
		return o;
	}
</script>

<Sim
	legend={[{ tone: 'ink', text: '넣은 그림과 그 자리', mark: 'square' }, { tone: 'model', text: '되살린 그림', mark: 'square' }, { tone: 'hand', text: '짚은 자리 (끌기)', mark: 'square' }, ...(at ? [{ tone: 'model' as const, text: '넣은 그림의 구름', mark: 'dash' as const }] : [])]}
	predict={{
		ask: '넣은 7의 자리를 그대로 짚으면, 어느 쪽 그림이 넣은 7과 더 닮았을까요?',
		options: ['오토인코더', '세기 1의 VAE', '둘이 똑같다'],
		answer: 0,
		because: 'VAE는 구름 안 어디를 짚어도 같은 그림이 나오게 배웁니다. 그래서 몇 사람만 긋는 가로줄 같은 버릇은 버리고 누구나 쓰는 7의 모양을 남깁니다. 빈자리를 메우는 대신 또렷함을 잃습니다.',
		check: '‘해 보기’에서 ‘넣은 그림과 견주기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '오토인코더의 지도를 한 바퀴 돌기', look: '7에서 벗어나면 획이 뭉치거나 끊긴 그림이 잇달아 나옵니다.', run: () => scene(0, HOME, true) },
		{ title: 'VAE의 지도를 한 바퀴 돌기', look: '7이 2와 3을 지나 4, 9, 5로 서서히 바뀝니다.', run: () => scene(ONE, HOME, true) },
		{ title: '넣은 그림과 견주기', look: '세기 1에서는 7의 가로줄이 사라집니다. 그대로 되살리는 일은 오토인코더가 낫습니다.', run: () => scene(ONE, HOME) },
		{ title: '가장 세게 모으기', look: '어디를 짚어도 같은 얼룩이 나옵니다.', run: () => scene(LAST, START) }
	]}
	change={{ from: 'autoencoder', text: '그림 한 장을 점 하나가 아니라 작은 구름으로 줄이고, 구름들을 한곳으로 모으며 가르칩니다.' }}
	data={SOURCE}
	pre="신경망 다섯 개의 가중치(손글씨 6만 장으로 미리 배움), 무작위로 짚은 1만 자리(구름 안에 드는지는 2천 자리)와 배울 때 보지 못한 시험 그림 1만 장에서 잰 비율, ‘수식과 그래프’의 그래프"
>
	{#snippet intro()}
		<p>오토인코더는 글씨를 숫자 {K}개, 곧 지도 위의 한 자리로 줄였다가 되살립니다. 배운 글씨가 하나도 놓이지 않은 빈자리를 짚으면 획이 엉키기 쉽습니다. VAE는 빈자리를 메우도록 가르칩니다.</p>
	{/snippet}

	{#snippet stage()}
		<Field {img} {out} onwrite={write}>
			{#snippet before()}<b>넣은 그림</b><button type="button" class="small" onclick={() => write(new Float32Array(784))}>지우<span class="wide">고 쓰</span>기</button>{/snippet}
			{#snippet name()}<b><span class="wide">가운데 숫자를 바꾸어 되살린&nbsp;</span>지도</b> <button type="button" class="small" onclick={turn}>다른 방향으로 펼치기</button>{/snippet}
			{#snippet after()}<b>짚은 자리의 그림</b>{/snippet}
			{#snippet pick()}
				<fieldset class="sets">
					<legend class="vh">넣을 그림</legend>
					{#each { length: 10 } as _, d (d)}<label class={{ on: digit === d }}><input type="radio" name={group} value={d} checked={digit === d} onchange={() => { still(); open(d); }} />{d}</label>{/each}
				</fieldset>
			{/snippet}
			{#snippet more()}
				<p class="strip">이 자리의 가운데 숫자 {K}개</p>
				<svg class="bars" viewBox="0 0 192 52" preserveAspectRatio="none" role="img" aria-label="짚은 자리의 가운데 숫자 {K}개">
					{#each order as i, b (b)}<rect class={{ on: b < used.length }} x={b * 6 + 0.75} width="4.5" y={26 - Math.max(0, Math.min(3, z[i])) * 8.6} height={Math.min(3, Math.abs(z[i])) * 8.6} />{/each}
					<line x1="0" x2="192" y1="26" y2="26" />
				</svg>
				<p class="strip">{#if used.length === K}{K}개가 모두 그림을 바꿉니다{:else if used.length}그림을 바꾸는 것은 파란 <b class="num">{used.length}</b>개뿐{:else}바꾸어도 그림이 그대로입니다{/if}</p>
			{/snippet}
			{#snippet children(size)}
				{const n = $derived(size < 260 ? 7 : 9)}
				{const tiles = $derived(atlas(at, cloud, ways, n))}
				<Atlas {tiles} {n} {size} at={spot} lens={out} rim={edge} onmove={aim} />
			{/snippet}
		</Field>

		<p class="head"><b>모으는 세기를 달리한 신경망 다섯</b> 눌러서 지도 고르기</p>
		<div class="tiles">
			{#each FORCE as b, j (b)}
				<button type="button" class={['tile', { on: at === j }]} aria-pressed={at === j} onclick={() => gather(j)}>
					<span class="nine"><Pixels data={join(small[j])} w={84} h={84} mode="model" label="" smooth frame={false} /></span>
					<span class="n">{j ? `세기 ${b}` : '오토인코더'}</span><span class="num">{Math.round(vary[j])}칸</span>
				</button>
			{/each}
		</div>
		<p class="note">지도의 한가운데가 넣은 그림의 자리입니다. 가장자리로 갈수록 무작위로 뽑은 숫자가 더 많이 섞입니다. 작은 지도는 아홉 자리만 그린 것이고, 칸 수는 둘레의 여덟 장을 둘씩 견주었을 때 짙기가 절반 넘게 다른 칸의 평균입니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="세기 올리기" always={at > 0 || digit !== FIRST || seed !== WAY || spot !== START} />
		<Slider label="모으는 세기" bind:value={() => at, gather} min={0} max={LAST} f={(v) => String(FORCE[v])} ends={['모으지 않음', '아주 세게']} />
	{/snippet}

	{#snippet now()}
		{#if blank}
			<p>‘넣은 그림’ 칸에 숫자를 쓰면 그 글씨를 한가운데에 두고 지도를 다시 펼칩니다.</p>
		{:else if at === LAST}
			<p>구름이 모두 똑같아져 어느 글씨에서 온 것인지 가릴 수 없습니다. 무엇을 넣고 어디를 짚든 모든 글씨를 평균 낸 얼룩이 나옵니다.</p>
			<p>넣은 그림과 짙기가 절반 넘게 다른 칸은 <b class="num">{off}</b>칸입니다.</p>
		{:else if far < 0.03}
			<p>{own ? '직접 쓴 글씨를 배운 글씨와 같은 크기와 자리로 맞추어 넣었습니다.' : `넣은 ${digit}의 자리입니다.`} 되살린 그림에서 짙기가 절반 넘게 달라진 칸은 <b class="num">{off}</b>칸입니다.</p>
			<p>{at ? '점선 안이 이 그림의 구름입니다. 구름 안 어디에서나 닮은 그림이 나오도록 가르쳤습니다.' : '오토인코더는 그림 한 장을 점 하나로 줄입니다. 점을 벗어난 자리에서 무엇을 그릴지는 배운 적이 없습니다.'}</p>
		{:else if !at}
			<p>오토인코더는 그림 한 장을 점 하나로 줄입니다. 점이 없는 <b>빈자리</b>에서 무엇을 그릴지는 배운 적이 없습니다.</p>
			<p>숫자답지 않은 그림은 읽는 신경망마다 답이 갈리기 쉽습니다. 무작위로 짚어 그린 1만 장 가운데 신경망 둘이 같은 숫자로 읽은 것은 <b class="num">{pct(rates[0].same)}</b>입니다. 사람이 쓴 글씨는 {pct(original)}였습니다.</p>
		{:else}
			<p>{inside ? '아직 넣은 그림의 구름 안입니다. 구름 안 어디에서나 닮은 그림이 나오도록 가르쳤습니다.' : '넣은 그림의 구름을 벗어났습니다. 다른 글씨의 구름이 가까이 모여 있어, 이런 자리에서도 숫자 모양이 나오기 쉽습니다.'}</p>
			<p>무작위로 짚어 그린 1만 장 가운데 <b class="num">{pct(rates[at].same)}</b>를 신경망 둘이 같은 숫자로 읽었습니다. 오토인코더에서는 {pct(rates[0].same)}였습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>VAE의 앞쪽 신경망(인코더)은 그림 한 장을 점이 아니라 작은 <b>구름</b>으로 줄입니다. 구름은 평균과 퍼짐(표준편차)이 있는 정규분포이고, 지도의 점선은 여기서 뽑은 자리의 95%가 드는 둘레입니다. 학습할 때마다 구름에서 한 자리를 무작위로 뽑아 그 그림을 되살리므로, 구름 안 어디에서나 닮은 그림이 나옵니다.</p>
		<p>그것만으로는 구름이 점으로 졸아들고 서로 멀어집니다. 그래서 평균 0, 퍼짐 1인 구름에서 벗어난 만큼 벌점을 주어 한곳에 모읍니다. 구름들이 가까이 모여 맞닿을수록 빈자리가 줄어듭니다. 세기 1에서는 무작위로 짚은 자리의 {pct(rates[ONE].cover)}가 배운 글씨 6만 장 가운데 적어도 하나의 구름 안에 들었습니다.</p>
		<p>가운데 숫자가 {K}개라 종이 한 장에 다 펼 수 없어, 지도에는 무작위로 고른 두 방향만 펼쳤습니다. 숫자 두 개를 고른 것이 아니라, 어느 쪽으로 가든 {K}개가 한꺼번에 바뀝니다. 가로는 기울기, 세로는 굵기처럼 사람이 정해 준 뜻은 없고, 다시 학습시키면 같은 글씨도 다른 자리에 놓입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{z}=\model{\mu}+\model{\sigma}\,\varepsilon=\live{m}{0.00}+\live{s}{0.00}\,\varepsilon`} live={{ m: fmt(cloud.m[top]), s: fmt(cloud.s[top]) }} say="자리 z는 평균 뮤에 퍼짐 시그마와 무작위 수 엡실론의 곱을 더한 값">
			구름에서 한 자리 <span class="k-model"><M t={itex`z`} say="제트" /></span>를 뽑는 식입니다. <span class="k-model"><M t={itex`\mu`} say="뮤" /></span>는 평균, <span class="k-model"><M t={itex`\sigma`} say="시그마" /></span>는 퍼짐이고, <M t={itex`\varepsilon`} say="엡실론" />은 평균 0, 퍼짐 1인 무작위 수입니다. 숫자 {K}개를 하나씩 따로 뽑으며, 적힌 값은 그 가운데 하나입니다. 퍼짐이 0이면 언제나 같은 점이라 오토인코더와 같습니다.
		</Formula>
		<Formula html={tex`L=\err{\sum_i\bigl(x_i-\hat x_i\bigr)^2}+\beta D=\err{\live{S}{0.0}}+\live{b}{0}\times\live{D}{0.0}`} live={{ S: fmt(wrong, 1), b: String(FORCE[at]), D: at ? fmt(D, 1) : '–' }} say="틀린 정도 L은 칸마다 틀린 만큼을 제곱해 더한 값에, 모으는 세기 베타와 벗어난 정도 D의 곱을 더한 값">
			앞은 되살린 그림이 <span class="k-err">틀린 만큼</span>을 칸마다 제곱해 더한 것입니다. 뒤는 구름이 평균 0, 퍼짐 1인 구름에서 벗어난 정도 <M t={itex`D`} say="디" />에 모으는 세기 <M t={itex`\beta`} say="베타" />를 곱한 것입니다. 둘을 더한 틀린 정도(손실)가 줄어드는 쪽으로 가중치를 고칩니다. 적힌 값은 넣은 그림을 구름의 한가운데에서 되살렸을 때의 것입니다.
		</Formula>
		<Formula html={tex`D=\frac{1}{2}\sum_{j=1}^{32}\bigl(\model{\mu_j}^2+\model{\sigma_j}^2-1-\ln\model{\sigma_j}^2\bigr)`} say="벗어난 정도 D는 숫자 32개마다 평균의 제곱 더하기 퍼짐의 제곱 빼기 1 빼기 퍼짐의 제곱의 로그를 더해 반으로 나눈 값">
			평균이 0에서 멀수록, 퍼짐이 1에서 멀수록 커집니다. 꼭 맞으면 0입니다. 확률 분포 둘이 얼마나 다른지 재는 쿨백-라이블러 발산입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="모으는 세기에 따라 얻는 것과 잃는 것" height={300} x={[0, LAST]} y={[0, 100]} xlabel="모으는 세기" ylabel="비율 (%)" fx={(v) => (Number.isInteger(v) ? String(FORCE[v]) : '')} fy={(v) => int(v)} vline={{ at, text: '' }}
			series={[{ name: '무작위로 짚은 그림을 둘이 같은 숫자로 읽음', data: line('same'), tone: 'c2' }, { name: '넣은 그림이 제 숫자로 되살아남', data: line('read'), tone: 'model' }]} />
		<p class="cap">숫자를 읽은 것은 따로 배운 CNN과 완전연결 신경망입니다. 세기 1에서는 무작위로 짚은 그림의 {pct(rates[ONE].same)}를 둘이 같은 숫자로 읽었습니다. 그 대신 넣은 그림이 제 숫자로 되살아난 것은 {pct(rates[0].read)}에서 {pct(rates[ONE].read)}로 줄었습니다. 세기 10에서는 언제나 같은 얼룩이 나와 CNN은 늘 9로, 완전연결 신경망은 늘 8로 읽습니다. 오토인코더의 무작위 숫자는 배운 글씨가 놓인 평균과 퍼짐에 맞추어 뽑았습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>VAE의 그림은 흐릿합니다. 한 자리에 여러 글씨의 구름이 겹치면 그 글씨들을 평균 낸 그림이 가장 덜 틀리기 때문입니다. 세기 1에서도 무작위로 짚은 그림의 {pct(1 - rates[ONE].same)}는 신경망 둘이 서로 다른 숫자로 읽었습니다.</p>
		<p>구름이 빈자리를 빠짐없이 덮어야 하는 것은 아닙니다. 세기 {FORCE[1]}에서는 무작위로 짚은 자리의 {pct(rates[1].cover)}만 배운 글씨의 구름 안이었는데도 {pct(rates[1].same)}가 같은 숫자로 읽혔습니다.</p>
		<p>가운데 숫자가 두 개뿐이면 지도가 좁아 오토인코더에도 빈자리가 거의 없습니다. 무작위로 짚은 그림의 {pct(narrow)}가 같은 숫자로 읽혔습니다. 그 대신 넣은 그림은 {pct(tight)}만 제 숫자로 되살아났습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2013년 12월 암스테르담대학교의 킹마와 벨링이 아카이브에 공개했습니다. 그림마다 보이지 않는 연속된 숫자가 숨어 있다고 보는 확률 모델을, 큰 자료에서도 보통의 경사하강법으로 학습시키려고 낸 방법입니다. 모으는 세기 <M t={itex`\beta`} say="베타" />를 따로 두고 조절하는 방식은 2017년 히긴스와 동료들이 β-VAE라는 이름으로 냈습니다. 세기 1이 2013년의 VAE에 해당합니다.</p>
	{/snippet}
</Sim>

<style>
	.small { padding: 0 8px; min-height: 26px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13px; font-weight: 550; line-height: 1.2; color: var(--ink); cursor: pointer; white-space: nowrap; }
	.small:hover { border-color: var(--ink); }
	.sets { display: grid; grid-template-columns: repeat(5, 1fr); margin: 0; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; min-width: 0; }
	.sets label { position: relative; display: grid; place-items: center; min-height: 35px; font-size: 15px; font-weight: 550; line-height: 1; font-variant-numeric: tabular-nums; cursor: pointer; }
	.sets label:hover { background: var(--hand-wash); }
	.sets .on { background: var(--hand-wash); color: var(--hand-ink); box-shadow: inset 0 0 0 1.5px var(--hand); font-weight: 700; }
	.sets input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
	.sets label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 1px; z-index: 1; }
	.strip { margin: 0 0 4px; font-size: 13px; line-height: 1.4; color: var(--ink2); }
	.strip b { color: var(--ink); }
	.bars { display: block; width: 100%; height: 52px; }
	.bars rect { fill: var(--rule2); }
	.bars .on { fill: var(--model); }
	.bars line { stroke: var(--ink3); stroke-width: 1; vector-effect: non-scaling-stroke; }
	.head { margin: 10px 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.head b { color: var(--ink); margin-right: 5px; }
	.tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
	.tile { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: baseline; padding: 4px 4px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; cursor: pointer; }
	.tile:hover { border-color: var(--ink3); }
	.tile.on { border-color: var(--hand); }
	.nine { position: relative; grid-column: 1 / -1; margin-bottom: 3px; }
	.nine::after { content: ''; position: absolute; inset: 33.3%; border: 1.5px solid var(--ink); pointer-events: none; }
	.n { padding-left: 3px; font-weight: 650; }
	.tile .num { padding-right: 3px; color: var(--ink2); }
	.note, .cap { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.cap { font-size: 14px; line-height: 1.6; }
	@media (max-width: 700px) {
		.small { min-height: 34px; }
		.wide { display: none; }
		.sets label { min-height: 38px; }
		.tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
		.tile { grid-template-columns: auto; }
		.tile .num { padding-left: 3px; }
	}
</style>
