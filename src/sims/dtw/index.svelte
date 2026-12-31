<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Chart, Player, Slider, Formula, M, Runner, screen, tex, itex, fmt, int, josa, pct } from '#kit';
	import { load, play, RATE, SOUND_SOURCE, WORDS, type Word } from '../../worlds/sound/audio.ts';
	import Links from './Links.svelte';
	import Near from './Near.svelte';
	import Table from './Table.svelte';
	import { compare, cut, distance, fill, least, N, STEP, trace, UNIT, warp, type Cut, type Pair } from './algo.ts';
	import RATES from './rates.json';

	type Who = 1 | 2 | 3;
	/* 묻는 사람과 본보기를 말한 사람. 그림에는 짧은 이름을 쓴다 */
	const DUO = {
		home: { ask: 3 as Who, book: 1 as Who, slow: '느린', fast: '빠른', say: '느리게 말한 낱말' },
		high: { ask: 2 as Who, book: 3 as Who, slow: '높은', fast: '느린', say: '높은 목소리의 낱말' }
	};
	const kept = new Map<string, Cut>();
	const get = (w: Word, who: Who) => { const k = `${w}${who}` as const; let q = kept.get(k); if (!q) kept.set(k, (q = cut(load(k)))); return q; };
	const HOME = 15;

	let duo = $state<keyof typeof DUO>('home');
	let ask = $state<Word>('yes'), to = $state<Word>('yes');
	/** 허용할 시간 차이(칸). 한 칸은 0.02초 */
	let band = $state(HOME);

	const it = $derived(DUO[duo]), qi = $derived(WORDS.indexOf(ask)), ti = $derived(WORDS.indexOf(to));
	/** all[묻는 낱말][본보기] 의 표 */
	const all = $derived(WORDS.map((w) => WORDS.map((v) => compare(get(v, it.book).S, get(w, it.ask).S))));
	const zero = $derived(all.map((row) => row.map((c) => distance(c, N, 0)))), dist = $derived(all.map((row) => row.map((c) => distance(c, N, band))));
	const found = $derived(dist.map(least)), hits = $derived(found.filter((k, i) => k === i).length);
	const top = $derived(Math.max(...zero.flat()));
	const A = $derived(get(to, it.book)), B = $derived(get(ask, it.ask)), c = $derived(all[qi][ti]);
	const F = $derived(fill(c, N, band)), path = $derived(trace(F.from, N)), bent = $derived(warp(A.S, path));

	/* 처음과 끝에는 다 찾은 길을 보인다. 누르면 빈 표로 돌아가 세로줄을 하나씩 채우고, 끝 칸에서 두 칸씩 거슬러 간다 */
	const run = new Runner({
		rate: 8,
		step() { hush(); picked = null; return run.count + 1 < N + Math.ceil(path.length / 2); },
		reset() { hush(); picked = null; duo = 'home'; ask = to = 'yes'; band = HOME; }
	});
	const settle = () => { hush(); run.pause(); run.count = 0; run.done = false; picked = null; };
	const live = $derived(run.count > 0 && !run.done), cols = $derived(live ? Math.min(N, run.count) : N), back = $derived(live ? Math.max(0, run.count - N) * 2 : Infinity);

	/* 네모로 두르고 식에 넣을 칸. 채우는 동안에는 그 세로줄에서 가장 싼 칸, 거슬러 가는 동안에는 지금 칸, 다 찾은 뒤에는 독자가 고른 칸이나 길이 세로 0.3초를 지나는 칸 */
	let picked = $state.raw<Pair | null>(null);
	const spot = $derived.by((): Pair => {
		if (picked && !live && Math.abs(picked[0] - picked[1]) <= band) return picked;
		if (live && !back) { const i = cols - 1; return [i, least([...F.D.subarray(i * N, (i + 1) * N)])]; }
		return live ? path[Math.max(0, path.length - back)] : path.find((q) => q[1] === 15)!;
	});
	const cell = (i: number, j: number) => (i < 0 || j < 0 || Math.abs(i - j) > band ? null : F.D[i * N + j] / UNIT);
	const s = $derived({ c: c[spot[0] * N + spot[1]] / UNIT, D: cell(...spot)!, left: cell(spot[0] - 1, spot[1]), down: cell(spot[0], spot[1] - 1), slant: cell(spot[0] - 1, spot[1] - 1) });
	const num = (v: number | null) => (v === null ? '–' : fmt(v, 2)), sec = (k: number) => `${fmt(k * STEP, 2)}초`;

	/* 들려주기. 소리가 나는 동안 짝지은 순간이 그림마다 함께 움직인다 */
	let heard = $state.raw<{ who: 0 | 1; t: number } | null>(null), stop: (() => void) | undefined;
	function hush() { stop?.(); stop = undefined; heard = null; }
	function sound(who: 0 | 1) {
		const again = heard?.who === who; hush();
		if (again) return;
		heard = { who, t: 0 };
		stop = play((who ? B : A).x, RATE, { ontime: (t) => (heard = { who, t }), onend: () => { heard = null; stop = undefined; } });
	}
	onDestroy(hush);
	const at = $derived.by((): Pair | null => { if (!heard) return null; const { who } = heard, t = Math.min(N - 1, Math.floor(heard.t / STEP)), q = path.filter((p) => p[who] === t); return q[q.length >> 1] ?? null; });

	function choose(w: Word) { settle(); ask = to = w; }
	function show(o: { duo?: keyof typeof DUO; ask: Word; to?: Word; band: number }) { settle(); duo = o.duo ?? 'home'; ask = o.ask; to = o.to ?? o.ask; band = o.band; }

	const slow = $derived(`${it.slow} ${ask}`), fast = $derived(`${it.fast} ${to}`), win = $derived(WORDS[found[qi]]);
	const far = $derived({ start: int(zero[qi][ti] / UNIT), end: int(dist[qi][ti] / UNIT) });
	/* 가장 가까운 것과 같은 낱말의 거리. 반올림해서 같아 보이면 한 자리 더 적는다 */
	const race = $derived.by(() => { const p = dist[qi][found[qi]] / UNIT, q = dist[qi][qi] / UNIT, digits = p < q && Math.round(p) === Math.round(q) ? 1 : 0; return { win: fmt(p, digits), same: fmt(q, digits) }; });
	const into = (v: string) => josa(v, '으로').slice(v.length);
	const share = (r: readonly number[]) => r.map((v, k) => [k * STEP, v] as const);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '허용할 시간 차이 (끌어서 바꿈)', mark: 'ring' },
		{ tone: 'model', text: '가장 싼 길', mark: 'line' },
		{ tone: 'ink2', text: '같은 시각', mark: 'dash' },
		{ tone: 'err', text: '서로 다른 순간', mark: 'square' },
		{ tone: 'model', text: '센 소리', mark: 'square' }
	]}
	predict={{
		ask: '허용할 시간 차이를 넓히면 느린 yes와 빠른 yes의 거리가 줄어듭니다. 그러면 yes와 left처럼 다른 낱말끼리의 거리는 어떻게 될까요?',
		options: ['멀어진다', '그대로다', '함께 가까워진다'],
		answer: 2,
		because: '거리는 가장 싼 길의 값입니다. 허용할 시간 차이를 넓히면 표에서 지나갈 수 있는 칸이 늘기만 하니, 어느 두 소리든 가장 싼 길은 더 싸지거나 그대로입니다. 그래서 너무 넓히면 다른 낱말까지 가까워집니다.',
		check: '‘허용할 시간 차이’를 0에서부터 넓히며 막대 여덟 개를 함께 보세요.'
	}}
	change={{ from: 'dijkstra', text: '지도가 아니라 두 소리를 견준 표 위에서 가장 싼 길을 찾습니다. 시간은 거꾸로 흐르지 않으므로 길은 오른쪽과 위로만 갑니다.' }}
	tries={[
		{ title: '같은 시각끼리만 견주기', look: '길이 곧은 대각선이 되고, 순간을 잇는 줄도 모두 곧게 섭니다. 느린 yes에서 ‘e’가 나는 동안 빠른 yes는 벌써 ‘s’로 넘어가 줄이 자홍색으로 물듭니다. yes보다 stop이 가깝다고 나오고, 여덟 낱말 가운데 둘만 맞힙니다.', run: () => show({ ask: 'yes', band: 0 }) },
		{ title: '띠를 넓혀 가며 right 찾기', look: '0.14초까지만 허용하면 파란 길이 띠의 가장자리에 막히고, left가 가장 가깝다고 나옵니다. 띠를 0.20초까지 넓히면 답이 right로 바뀝니다.', run: () => show({ ask: 'right', band: 7 }) },
		{ title: 'yes를 left에 억지로 맞추기', look: '192이던 거리가 103까지 줄었습니다. ‘늘이고 줄여’에서 위로 퍼지는 줄은 left의 한 순간을 길게 늘인 자리이고, 오른쪽 위 한 점에 모이는 줄은 left가 끝난 뒤의 조용한 때를 줄인 자리입니다. 그래도 빠른 yes의 70보다는 멉니다.', run: () => show({ ask: 'yes', to: 'left', band: N }) },
		{ title: '넉넉히 허용해서 틀리는 낱말', look: '목소리가 높은 사람의 right를 처음 화면의 느린 사람이 말한 낱말들과 견주니 up이라고 답합니다. 띠를 0.08초로 좁히면 right를 맞히고, 맞히는 낱말도 여섯에서 일곱으로 늘어납니다. 여러 사람을 재어 보면 넓혀서 새로 맞히는 낱말이 더 많지만, 이렇게 맞던 것을 틀리기도 합니다.', run: () => show({ duo: 'high', ask: 'right', to: 'up', band: 20 }) }
	]}
	data={SOUND_SOURCE}
	pre="그래프와 글에 적은 {int(RATES.people)}명의 결과"
>
	{#snippet intro()}
		<p>같은 낱말도 말할 때마다 빠르기가 다르고, 끝만 길게 끌기도 합니다. 같은 시각끼리 견주면 한쪽은 벌써 끝을, 다른 쪽은 아직 가운데를 말하고 있습니다. 파란 그림은 위쪽일수록 높은 소리입니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pick" role="radiogroup" aria-label={it.say}>
			<b>{it.say}</b>
			<div class="chips">
				{#each WORDS as w, i (w)}
					{const ok = $derived(found[i] === i)}
					<label class={{ on: w === ask }}><input type="radio" name="ask" value={w} checked={w === ask} aria-label="{w} {ok ? '맞힘' : '틀림'}" onchange={() => choose(w)} />{w}<svg class={{ ok }} viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">{#if ok}<circle cx="6" cy="6" r="4.2" />{:else}<path d="M2 2 10 10M10 2 2 10" />{/if}</svg></label>
				{/each}
			</div>
			<span>낱말 8개 가운데 <b class="num">{hits}개</b> 맞힘</span>
		</div>
		<div class="lab">
			<section>
				<p class="cap"><b>순간끼리 잇기</b><span>자홍색일수록 서로 다른 순간</span></p>
				<Links a={A.S} b={B.S} {bent} {c} {path} {back} names={[fast, slow]} costs={[zero[qi][ti], dist[qi][ti]]} head={heard} onplay={sound} mark={picked && spot} wide={screen.wide} />
				<p class="cap low"><b>{josa(slow, '과')} 견준 거리</b><span>옅은 끝은 같은 시각끼리일 때</span></p>
				<Near names={WORDS} dist={dist[qi]} before={zero[qi]} {top} same={qi} picked={ti} label="{josa(slow, '과')} {it.fast} 낱말 여덟 개의 거리" onpick={(i) => { settle(); to = WORDS[i]; }} />
			</section>
			<section>
				<p class="cap"><b>모든 순간을 견준 표</b><span>진할수록 서로 다름, 눌러서 칸 들여다보기</span></p>
				<Table a={A.S} b={B.S} {c} {band} {F} {path} {cols} {back} {spot} onspot={(p) => { settle(); picked = p; }} names={[fast, slow]} {at} onband={(r) => { settle(); band = r; }} />
				<p class="cell"><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="10" height="10" /></svg>{fast} <b class="num">{sec(spot[0])}</b>와 {slow} <b class="num">{sec(spot[1])}</b>를 견준 칸<br />다른 정도 <b class="num">{num(s.c)}</b>, 여기까지 오는 가장 싼 값 <b class="num">{num(s.D)}</b></p>
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="길 찾기" always />
		<Slider label="허용할 시간 차이" bind:value={band} min={0} max={N} f={sec} ends={['같은 시각끼리만', '마음껏']} onchange={settle} />
	{/snippet}

	{#snippet now()}
		{#if live && !back}
			<p><b>채우기.</b> {fast}의 {sec(cols)}까지 계산했습니다. 네모 친 칸까지 오는 가장 싼 값은 <b class="num">{num(s.D)}</b>입니다.</p>
		{:else if live}
			<p><b>거슬러 가기.</b> 끝 칸에 적힌 값이 두 소리의 거리 <b class="num">{far.end}</b>입니다. 칸마다 값을 넘겨준 쪽으로 되돌아가면 길이 드러납니다.</p>
		{:else}
			{#if band === 0}
				<p>같은 시각끼리만 견주면 {josa(slow, '과')} {fast}의 거리는 <b class="num">{far.start}</b>입니다.</p>
			{:else if far.start === far.end}
				<p>같은 시각끼리 견준 거리는 {far.start}입니다. {sec(band)}까지 어긋나도 된다고 해도 <b class="num">{far.end}</b> 그대로입니다.</p>
			{:else}
				<p>같은 시각끼리 견주면 {far.start}이던 거리가, {sec(band)}까지 어긋나도 된다고 하니 <b class="num">{far.end}</b>{into(far.end)} 줄었습니다.</p>
			{/if}
			{#if to !== ask && to !== win}
				<p>가장 가까운 것은 거리가 <b class="num">{race.win}</b>인 {it.fast} {win}입니다.</p>
			{:else if win === ask}
				<p>여덟 낱말 가운데 {it.fast} {josa(win, '이')} 가장 가까워 <b>맞혔습니다.</b></p>
			{:else}
				<p>{it.fast} {win}의 거리가 <b class="num">{race.win}</b>{into(race.win)} {it.fast} {ask}의 {race.same}보다 작아 <b>틀렸습니다.</b></p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>파란 그림의 세로줄 하나가 소리 0.02초이고, 낮은 소리부터 높은 소리까지 저마다 얼마나 센지가 적혀 있습니다. 두 소리의 세로줄을 모두 짝지어 견주고, 서로 다를수록 표의 칸을 진하게 칠합니다. 왼쪽 아래에서 오른쪽 위로 가는 길 하나가 두 소리를 잇는 방법 하나입니다. 비스듬히 가면 두 소리의 시간이 함께 흐르고, 위로 곧게 가면 표 아래에 놓인 소리의 한 순간을 늘이고, 옆으로 곧게 가면 여러 순간을 하나로 줄입니다. 길은 주황 선 사이의 띠를 벗어나지 못합니다.</p>
		<p>지나간 칸의 값을 모두 더한 합이 가장 작은 길, 곧 가장 싼 길을 찾습니다. 40×40 표를 건너는 길은 29자리 수만큼 있지만 하나씩 가 보지 않아도 됩니다. 어느 칸이든 바로 왼쪽, 바로 아래, 비스듬히 아래의 세 칸 가운데 하나에서 옵니다. 셋 가운데 거기까지 온 값이 가장 작은 쪽을 골라 이 칸의 값을 더해 적습니다. 왼쪽 아래부터 채워 가면 오른쪽 위 끝 칸에 두 소리의 거리가 나오고, 고른 쪽을 거꾸로 따라가면 길이 됩니다.</p>
		<p>낱말을 알아들을 때는 미리 녹음해 둔 본보기와 저마다 거리를 재어 가장 가까운 것을 답으로 고릅니다. 여기서는 {it.fast} 낱말 여덟 개가 본보기입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`d(i,j)=\sum_{k=1}^{20}\lvert x_{i,k}-y_{j,k}\rvert`} say="i번째 순간과 j번째 순간이 다른 정도 d는 높낮이 스무 칸마다 진하기의 차이를 재어 모두 더한 값">
			표의 한 칸에 칠한 값입니다. <M t={itex`x_i`} say="엑스 아이" />는 {fast}의 <M t={itex`i`} />번째 세로줄, <M t={itex`y_j`} say="와이 제이" />는 {slow}의 <M t={itex`j`} />번째 세로줄이고, <M t={itex`k`} />는 높낮이 스무 칸을 가리킵니다. 진하기는 0에서 1까지입니다. 두 세로줄이 똑같으면 0입니다.
		</Formula>
		<Formula html={tex`\model{D(i,j)}=d(i,j)+\min\big\{\model{D(i{-}1,j)},\ \model{D(i,j{-}1)},\ \model{D(i{-}1,j{-}1)}\big\}`} say="D i j 는 이 칸의 값에, 왼쪽 칸과 아래 칸과 비스듬히 아래 칸에 적힌 값 가운데 가장 작은 것을 더한 값">
			<M t={itex`\model{D}`} say="디" />는 표의 왼쪽 아래 끝에서 이 칸까지 오는 가장 싼 값입니다. 괄호 안은 차례로 바로 왼쪽, 바로 아래, 비스듬히 아래 칸에 적힌 값입니다. 표에서 네모 친 칸, 곧 {fast}의 {sec(spot[0])}와 {slow}의 {sec(spot[1])}가 만나는 칸이라면 이렇습니다.
		</Formula>
		<Formula html={tex`\model{\live{D}{36.61}}=\live{c}{1.38}+\min\{\live{a}{37.03},\ \live{b}{35.23},\ \live{e}{35.23}\}`} live={{ D: num(s.D), c: num(s.c), a: num(s.left), b: num(s.down), e: num(s.slant) }} say="이 칸의 값에 세 값 가운데 가장 작은 것을 더한다">
			두 순간의 시각이 <span class="k-hand">{sec(band)}</span>보다 많이 어긋나는 칸은 지나지 못합니다. 그런 칸과 표 밖의 값은 –로 적었습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="허용한 시간 차이마다 낱말을 맞힌 비율" height={250} x={[0, 0.8]} y={[0, 1]} fy={(v) => pct(v)} ylabel="여덟 낱말 가운데 맞힌 비율" xlabel="허용한 시간 차이 (초)" vline={{ at: band * STEP, text: '지금' }}
			series={[{ name: '본보기와 같은 사람', data: share(RATES.same), tone: 'model' }, { name: '본보기와 다른 사람', data: share(RATES.other), tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>처음 화면에는 잘 맞는 두 사람을 골라 놓았습니다. {int(RATES.people)}명의 녹음을 {fmt(HOME * STEP, 1)}초까지 허용하며 견주니, 본인의 목소리가 본보기일 때는 {josa(pct(RATES.same[HOME]), '을')} 맞혔지만 다른 사람의 목소리가 본보기일 때는 {pct(RATES.other[HOME])}&#8288;에 그쳤습니다. 0.2초보다 더 허용해도 맞히는 비율은 거의 그대로입니다. 같은 낱말과도, 다른 낱말과도 거리가 함께 줄기 때문입니다. 여기서는 말이 시작하는 때도 미리 맞추어 놓았습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1968년 키이우의 빈추크는 말하는 빠르기가 달라도 같은 말을 알아듣게 하려고 두 소리의 시간을 맞추는 계산법을 냈습니다. 이 연구는 1980년대 초까지 서방에 거의 알려지지 않았습니다. 일본의 사코에와 지바가 따로 연구해 1978년에 낸 논문이 널리 쓰였습니다.</p>
	{/snippet}
</Sim>

<style>
	.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-bottom: 8px; font-size: 14px; line-height: 1.4; }
	.pick > b { font-size: 15px; font-weight: 600; } .pick > span { color: var(--ink2); } .pick > span b { color: var(--ink); font-weight: 650; }
	.chips { display: flex; gap: 5px; }
	label { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 38px; padding: 0 9px; border: 1px solid var(--rule2); border-radius: 3px; font-size: 15px; font-weight: 500; line-height: 1.2; cursor: pointer; }
	label:hover { border-color: var(--hand); } label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 2px; }
	.on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); color: var(--hand-ink); font-weight: 650; background: var(--hand-wash); }
	input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
	label svg { fill: none; stroke: var(--err); stroke-width: 2; stroke-linecap: round; flex: none; } label svg.ok { stroke: var(--good); }
	.lab { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 24px; }
	section { min-width: 0; }
	.cap { margin: 0; min-height: 30px; font-size: 15px; line-height: 1.35; display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
	.cap b { font-weight: 600; } .cap span { font-size: 13px; color: var(--ink3); }
	.low { margin-top: 10px; }
	.cell { margin: 8px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); } .cell b { color: var(--ink); font-weight: 650; }
	.cell svg { display: inline-block; vertical-align: -2px; margin-right: 6px; } .cell rect { fill: none; stroke: var(--ink); stroke-width: 2; }
	@media (max-width: 699px) {
		.lab { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.pick { gap: 4px 10px; } .pick > span { margin-left: auto; font-size: 13px; order: 1; } .pick > b { font-size: 14px; } .chips { order: 2; flex: 1 0 100%; gap: 3px; }
		label { flex: 1 1 0; flex-direction: column; gap: 3px; min-height: 42px; padding: 0; font-size: 13.5px; }
		.cap { font-size: 14px; min-height: 26px; gap: 6px; } .cap span { font-size: 12px; }
	}
	@media (max-width: 345px) { .cap { flex-wrap: wrap; row-gap: 0; } }
</style>
