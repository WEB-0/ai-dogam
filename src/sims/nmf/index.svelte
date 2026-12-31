<script lang="ts">
	import { flip } from 'svelte/animate';
	import { prefersReducedMotion } from 'svelte/motion';
	import { Sim, Pixels, Bars, Btn, Player, Choice, Chart, Formula, Runner, tex, fmt, int, josa, pct, type Tone } from '#kit';
	import { SOURCE } from '../../worlds/digits/data.ts';
	import { stroke } from '../../worlds/digits/brush.ts';
	import { amounts, gap, improve, ink, pieces, pile, type Parts } from './algo.ts';
	import { bar, crop, EDGE, full, heart, M, noise, ROUNDS, SAMPLES, sheets, startPieces, W } from './data.ts';
	import { BOTH, PLUS } from './start.ts';
	import Tile from './Tile.svelte';

	type Way = 'plus' | 'both';
	const FIRST = 4, SIDE = 28 * 28;

	/* 쓴 글씨. who 는 본보기의 숫자이거나, 독자가 쓴 것(me), 해 보기가 그려 준 것(try) */
	let turn = $state.raw<readonly number[]>(SAMPLES.map(() => 0));
	let who = $state<number | 'me' | 'try'>(FIRST);
	let img = $state.raw<Float32Array>(full(SAMPLES[FIRST][0]));
	const thumbs = $derived(turn.map((t, d) => crop(full(SAMPLES[d][t]))));

	/* 조각. 한 번 배운 것은 다시 배우지 않는다 */
	const opening = startPieces(), kept = new Map<string, Float64Array[]>([['plus16', opening]]);
	let way = $state<Way>('plus');
	let r = $state(16);
	let P = $state.raw(opening);

	const x = $derived(crop(img)), a = $derived(amounts(x, P, way === 'plus'));
	/* 소수 첫째 자리에서 0이 되는 양은 쓰지 않은 것으로 본다 */
	const none = (v: number) => Math.abs(v) < 0.05;
	/** 많이 칠하고 지운 조각부터, 쓰지 않은 조각은 뒤로 */
	function rank(P: readonly Float64Array[], a: ArrayLike<number>): number[] {
		const w = P.map((p, k) => (none(a[k]) ? 0 : 1e6) + Math.abs(a[k]) * p.reduce((s, v) => s + Math.abs(v), 0));
		return P.map((_, k) => k).sort((i, j) => w[j] - w[i] || i - j);
	}
	let order = $state.raw<readonly number[]>(rank(opening, amounts(crop(full(SAMPLES[FIRST][0])), opening, true)));
	const sort = () => { if (!learn.playing) order = rank(P, a); };
	const used = $derived(order.filter((k) => !none(a[k])));

	let shown = $state<number | null>(null); // 하나씩 더할 때 지금까지 더한 조각의 수. null 이면 모두
	let cut = $state.raw<readonly number[]>([]); // 독자가 끈 조각
	const on = $derived(shown === null ? order.filter((k) => !cut.includes(k)) : used.slice(0, shown));
	const sum = $derived(pile(P, a, on, M)), miss = $derived(gap(x, sum));
	const own = $derived(x.reduce((s, v) => s + v, 0)), all = $derived(ink(P, a, on)), laid = $derived(Math.round(all.laid)), wiped = $derived(Math.round(all.wiped));
	const last = $derived(shown ? ink(P, a, [used[shown - 1]]) : { laid: 0, wiped: 0 });
	const whole = $derived(gap(x, pile(P, a, order, M)));
	/* 같은 글씨를 더하기만 써서 만들었을 때 */
	const rival = $derived.by(() => { const Q = way === 'both' && P.length === r ? kept.get('plus' + r) : undefined; return Q ? gap(x, pile(Q, amounts(x, Q, true), Q.map((_, k) => k), M)) : null; });
	const inks: { label: string; value: number; tone: Tone }[] = $derived([{ label: '원래 글씨', value: own, tone: 'ink' }, { label: '칠한 잉크', value: all.laid, tone: 'model' }, { label: '지운 잉크', value: all.wiped, tone: 'err' }]);

	const run = new Runner({
		rate: 1.5,
		step() {
			if (learn.playing) learn.skip(ROUNDS);
			cut = [];
			shown = shown === null || shown >= used.length ? Math.min(1, used.length) : shown + 1;
			if (shown < used.length) return;
			/* 다 더한 뒤에도 바로 다시 해 볼 수 있게 둔다 */
			queueMicrotask(() => { run.count = 0; run.done = false; });
			return false;
		},
		reset() { shown = null; cut = []; }
	});
	let raw: Parts;
	const learn = new Runner({
		max: ROUNDS,
		step() {
			raw = improve(sheets(), raw, way === 'plus');
			learn.rate = 16 + 3 * learn.count; // 잡음이 풀리는 처음은 천천히, 갈수록 빨리
			P = pieces(raw);
			if (learn.count + 1 === ROUNDS) { kept.set(way + r, P); order = rank(P, a); }
		}
	});
	/** 방법이나 조각의 수를 바꾸면 똑같은 잡음에서 다시 배운다 */
	function set(w: Way, n: number) {
		run.reset(); learn.reset();
		way = w; r = n;
		const have = kept.get(w + n);
		if (have) { P = have; sort(); return; }
		raw = noise(n); P = pieces(raw); order = P.map((_, k) => k);
		learn.play();
	}
	function put(next: Float32Array, from: number | 'me' | 'try') { run.reset(); img = next; who = from; sort(); }
	function choose(d: number) {
		if (who === d) turn = turn.map((t, i) => (i === d ? (t + 1) % SAMPLES[d].length : t));
		put(full(SAMPLES[d][turn[d]]), d);
	}
	function toggle(k: number) { const next = cut.includes(k) ? cut.filter((q) => q !== k) : [...cut, k]; run.reset(); cut = next; }

	/* 칸에 쓰기. 본보기 위에 처음 대면 빈 칸에서 시작한다 */
	let px = 0, py = 0;
	function write(cx: number, cy: number, first: boolean) {
		const next = first && who !== 'me' ? new Float32Array(SIDE) : img.slice(), X = cx + EDGE, Y = cy + EDGE;
		if (first) { run.reset(); px = X; py = Y; }
		stroke(next, px, py, X, Y);
		px = X; py = Y; img = next; who = 'me';
	}
	const name = $derived(typeof who === 'number' ? `이 ${who}` : who === 'me' ? '직접 쓴 글씨' : '이 그림');
	const again = () => { learn.reset(); turn = SAMPLES.map(() => 0); };
	const start = (w: Way, n: number, pic: Float32Array, from: number | 'try') => { again(); put(pic, from); set(w, n); };
	const four = () => full(SAMPLES[FIRST][0]);
</script>

<Sim
	legend={[{ tone: 'model', text: '잉크를 칠하는 칸', mark: 'square' }, ...(way === 'both' ? [{ tone: 'err', text: '잉크를 지우는 칸', mark: 'square' }] as const : []), ...(cut.length ? [{ tone: 'hand', text: '끈 조각', mark: 'dash' }] as const : [])]}
	predict={{
		ask: '지금은 조각을 더하기만 합니다. 빼기까지 허용해서 조각을 새로 배우면 어떻게 될까요?',
		options: ['조각이 더 또렷한 획이 되고, 글씨도 원래에 더 가까워진다', '조각은 알아볼 수 없게 되지만, 글씨는 원래에 더 가까워진다', '조각도 글씨도 모두 나빠진다'],
		answer: 1,
		because: '빼기가 되면 한 조각이 넘치게 칠해도 다른 조각이 지워 줍니다. 조각이 획 모양일 까닭이 없어져서 온 칸에 얼룩처럼 퍼집니다. 맞추기는 오히려 쉬워져서, 글씨 200장이 어긋난 정도는 22.6%에서 20.0%로 줄어듭니다.',
		check: '‘빼기도’를 눌러 조각 16개와 더한 글씨가 어떻게 바뀌는지 보세요.'
	}}
	change={{ from: 'svd', text: '무늬에 세기를 곱해 더하는 것은 같습니다. 다만 무늬에도 세기에도 0보다 작은 값을 쓰지 못하게 막습니다.' }}
	tries={[
		{ title: '빼기도 허용하기', look: '아무렇게나 뿌린 잉크에서 다시 배운 조각 16개가 모두 온 칸에 퍼진 얼룩이 됩니다. 이 4 하나를 만드는 데 잉크를 257칸어치 칠했다가 142칸어치를 도로 지웁니다. 그래도 원래와 어긋난 정도는 18%에서 15%로 줄어듭니다.', run: () => start('both', 16, four(), FIRST) },
		{ title: '조각을 6개로 줄이기', look: '획 대신 4, 0, 1을 닮은 글씨가 통째로 나옵니다. 조각이 모자라면 획보다 글씨 여러 장을 두루 닮은 모양을 담아 두는 편이 덜 어긋납니다. 지금 글씨에 쓴 잉크도 4분의 3은 4를 닮은 조각 하나가 칠했습니다.', run: () => start('plus', 6, four(), FIRST) },
		{ title: '선 하나만 긋기', look: '4의 가로획이 지나는 자리에 선을 하나 그었습니다. 조각 1개만 켜지고 나머지는 0입니다. 조각과 꼭 맞는 자리라서 그렇고, 다른 자리에 그으면 네댓 개가 켜집니다. ‘빼기도’로 바꾸면 똑같은 선 하나에 조각 13개가 켜집니다.', run: () => start('plus', 16, bar(), 'try') },
		{ title: '배운 적 없는 하트 넣기', look: '하트는 나오지 않고 둥근 얼룩이 됩니다. 글씨 200장에 없던 모양이라 맞는 조각이 없습니다. ‘빼기도’로 바꾸어도 마찬가지입니다.', run: () => start('plus', 16, heart(), 'try') }
	]}
	data={SOURCE}
	pre="처음 화면의 조각 16개, 식 옆의 그래프, 글씨 200장을 통틀어 잰 어긋난 정도(22.6%, 20.0%, 30.5%)"
>
	{#snippet intro()}
		<p>손으로 쓴 숫자 200장을 조각 16개로 나누었습니다. 조각의 모양은 컴퓨터가 글씨만 보고 찾았습니다. 조각마다 진하기를 정해 겹쳐 칠하면 원래 글씨와 비슷해집니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="all">
			<figure class="pad">
				<figcaption>쓴 글씨</figcaption>
				<div class="cells">
					<Pixels data={x} w={W} h={W} label="글씨를 쓰는 칸. 지금은 {typeof who === 'number' ? '손글씨 ' + who : who === 'me' ? '직접 쓴 글씨' : '그려 둔 그림'}" onpaint={write} onend={sort} />
					{#if own < 0.5}<p aria-hidden="true">여기에 쓰세요</p>{/if}
				</div>
				<div class="under"><span>직접 써 보세요</span><Btn onclick={() => put(new Float32Array(SIDE), 'me')} disabled={own < 0.5}>지우기</Btn></div>
			</figure>
			<span class="like" aria-hidden="true">≈</span>
			<figure class="sum">
				<figcaption>{shown !== null ? `조각 ${shown}개로 만든 글씨` : cut.length ? `조각 ${cut.length}개를 끈 글씨` : way === 'plus' ? '조각을 더한 글씨' : '더하고 뺀 글씨'}</figcaption>
				<div class="edge"><Tile data={sum} label="조각을 더해 만든 글씨" /></div>
				<div class="under"><span>원래와 <b class="num">{own < 0.5 ? '–' : pct(miss)}</b> 어긋남</span></div>
			</figure>
			<div class="pick">
				<p class="cap" id="nmf-pick">숫자 고르기 <span class="soft">(또 누르면 다른 글씨)</span></p>
				<div class="ten" role="group" aria-labelledby="nmf-pick">
					{#each thumbs as t, d (d)}
						<button type="button" class={{ on: who === d }} aria-pressed={who === d} aria-label="손글씨 {d}" onclick={() => choose(d)}><Pixels data={t} w={W} h={W} label="손글씨 {d}" frame={false} /></button>
					{/each}
				</div>
			</div>
			<div class="parts">
				<p class="cap">{learn.playing ? '조각을 새로 배우는 중' : way === 'plus' ? '더한 조각과 양' : '더하고 뺀 조각과 양'} <span class="soft">{learn.playing ? '(아무렇게나 뿌린 잉크에서 시작합니다)' : '(누르면 그 조각만 끕니다)'}</span></p>
				<ol style:--cols={r > 16 ? 12 : r > 6 ? 8 : 6}>
					{#each order as k, i (k)}
						<li animate:flip={{ duration: learn.playing || prefersReducedMotion.current ? 0 : 320 }}>
							<span class="op" aria-hidden="true">{i === 0 ? '=' : ''}{none(a[k]) ? '' : a[k] < 0 ? '−' : i ? '+' : ''}</span>
							<button type="button" class={['piece', { zero: none(a[k]), later: shown !== null && !on.includes(k), just: shown !== null && used[shown - 1] === k, out: cut.includes(k) }]} disabled={none(a[k])} aria-pressed={cut.includes(k)} aria-label="{i + 1}번째 조각 {cut.includes(k) ? '끔' : `${a[k] < 0 ? '빼기 ' : ''}×${fmt(Math.abs(a[k]), 1)}`}" onclick={() => toggle(k)}>
								<Tile data={P[k]} label="조각" />
								<span class="num">{cut.includes(k) ? '끔' : none(a[k]) ? '0' : '×' + fmt(Math.abs(a[k]), 1)}</span>
							</button>
						</li>
					{/each}
				</ol>
			</div>
			<div class="ink">
				<p class="cap">잉크의 양 <span class="soft">(새까만 칸 하나가 1칸)</span></p>
				<Bars items={inks} max={480} f={(v) => int(v) + '칸'} label="원래 글씨의 잉크와, 조각으로 칠하고 지운 잉크" labelWidth="4.6em" />
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Choice label="조각을 합치는 법" value={way} options={[{ value: 'plus', label: '더하기만' }, { value: 'both', label: '빼기도' }]} onchange={(v: Way) => set(v, r)} />
		<Choice label="조각의 수" value={r} options={[6, 16, 24]} onchange={(v: number) => set(way, v)} />
		<Player {run} play="하나씩 더하기" step="하나 더" always={shown !== null || cut.length > 0} />
	{/snippet}

	{#snippet now()}
		{#if learn.playing}
			<p>글씨 200장을 보며 조각 {r}개를 새로 배우고 있습니다. 아무렇게나 뿌린 잉크에서 시작해 지금까지 <b class="num">{learn.count}</b>번 고쳤습니다. 100번이 되면 멈춥니다.</p>
		{:else if own < 0.5}
			<p>칸이 비어 있어서 쓸 조각이 없습니다. 왼쪽 칸에 선을 하나 그어 어느 조각이 켜지는지 보세요.</p>
		{:else if shown !== null}
			<p>{way === 'plus' ? '많이 칠하는 조각부터' : '칠하고 지우는 잉크가 많은 조각부터'} <b class="num">{shown}</b>개를 겹쳤습니다{shown >= used.length ? '. 이 글씨에 쓴 조각은 이것이 전부입니다.' : '.'}</p>
			<p>{#if way === 'plus'}방금 더한 조각은 잉크를 <b class="num">{int(last.laid)}</b>칸어치 칠했습니다.{:else}방금 겹친 조각은 잉크를 <b class="num">{int(last.laid)}</b>칸어치 칠하고 <b class="num">{int(last.wiped)}</b>칸어치 지웠습니다.{/if}</p>
		{:else if cut.length}
			<p>{#if pct(whole) === pct(miss)}조각 <b class="num">{cut.length}</b>개를 껐지만 어긋난 정도는 <b class="num">{pct(miss)}</b>로 거의 그대로입니다.{:else}조각 <b class="num">{cut.length}</b>개를 껐더니 어긋난 정도가 {pct(whole)}에서 <b class="num">{pct(miss)}</b>로 바뀌었습니다.{/if}</p>
			<p>{way === 'plus' ? '끈 조각이 칠하던 칸만 옅어졌습니다.' : '끈 조각이 지워 주던 잉크가 되살아나고 칠하던 잉크는 사라져서, 온 칸에 얼룩이 생깁니다.'}</p>
		{:else}
			<p>{josa(name, '을')} 만드는 데 조각 {#if used.length === r}<b class="num">{r}</b>개를 모두{:else}{r}개 가운데 <b class="num">{used.length}</b>개를{/if} 썼습니다. {#if way === 'plus'}잉크를 <b class="num">{laid}</b>칸어치 칠했고, 지운 잉크는 없습니다.{:else}잉크를 <b class="num">{laid}</b>칸어치 칠했다가 <b class="num">{wiped}</b>칸어치를 도로 지웠습니다.{/if}</p>
			<p>원래와는 칸마다 진하기가 <b class="num">{pct(miss)}</b>쯤 어긋납니다.{rival === null ? '' : ` 더하기만 썼을 때는 ${pct(rival)}였습니다.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>조각 아래의 숫자가 그 조각을 쓴 <b>양</b>입니다. 처음에는 조각도 양도 아무렇게나 정합니다. 조각을 그대로 두고 양을 하나씩 가장 잘 맞는 값으로 고친 다음, 양을 그대로 두고 조각을 고칩니다. 이 일을 100번 되풀이합니다. ‘더하기만’에서는 고친 값이 0보다 작으면 0으로 바꿉니다. 두 방법은 이것만 다릅니다.</p>
		<p>빼기가 되면 조각에 엉뚱한 잉크가 섞여 있어도 다른 조각으로 지우면 됩니다. 더하기만 쓰면 한 번 칠한 잉크를 지울 길이 없습니다. 그래서 그 조각을 쓰는 글씨들에 대개 잉크가 있는 칸만 조각에 남습니다. 그런 칸이 이어진 자리가 획입니다. 컴퓨터는 획이 무엇인지 모릅니다. 함께 까매지는 칸을 묶었을 뿐입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`x\approx\sum_{k=1}^{r}a_k\,\model{p_k},\qquad a_k\ge0,\quad\model{p_k}\ge0`} say="글씨 x는 조각 p에 양 a를 곱해 모두 더한 것과 비슷하고, 양과 조각은 모두 0 이상">
			글씨 x는 <span class="k-model">조각 p</span>에 양 a를 곱해 r개를 모두 더한 것과 비슷합니다. 뒤에 붙은 두 조건이 ‘더하기만’입니다. 양도, 조각의 어느 칸도 0보다 작을 수 없습니다. ‘빼기도’는 이 조건 없이 계산합니다.
		</Formula>
		<Formula html={tex`a_k\leftarrow\max\!\left(0,\ a_k+\frac{\err{e}\cdot\model{p_k}}{\model{p_k}\cdot\model{p_k}}\right)`} say="양 a를, a에 남은 차이 e와 조각 p를 곱해 더한 값을 p끼리 곱해 더한 값으로 나눈 것을 보태어 고치되, 0보다 작으면 0으로 한다">
			<span class="k-err">e</span>는 아직 못 맞춘 차이입니다. 가운뎃점은 같은 칸끼리 곱해 모두 더하라는 뜻입니다. 차이 속에 조각이 얼마나 들어 있는지 재어 양을 고치고, 0보다 작아지면 max가 0으로 바꿉니다. 조각도 같은 방법으로 고칩니다. ‘빼기도’에는 max가 없습니다.
		</Formula>
		<Formula html={tex`\model{\live{l}{125}}-\err{\live{w}{0}}=\live{t}{125}`} live={{ l: laid, w: wiped, t: laid - wiped }} say="칠한 잉크에서 지운 잉크를 빼면 더한 글씨에 남은 잉크">
			지금 화면의 <span class="k-model">칠한 잉크</span>에서 <span class="k-err">지운 잉크</span>를 빼면 더한 글씨에 남은 잉크입니다. 더하기만 쓰면 가운데 수가 늘 0입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="조각의 수에 따라 글씨 200장이 어긋난 정도" series={[{ name: '더하기만', tone: 'model', data: PLUS.map(([n, v]) => [n, v] as const) }, { name: '빼기도', tone: 'ink3', dash: true, data: BOTH.map(([n, v]) => [n, v] as const) }]} x={[2, 32]} y={[0, 32]} zero height={260} xlabel="조각의 수" ylabel="칸마다 어긋난 정도 (%)" vline={{ at: r, text: `지금 ${r}개` }} />
		<p class="note">아래쪽 선은 글씨를 한 줄에 한 장씩 적은 표를 SVD로 나누어 센 겹부터 남긴 것과 같습니다. 같은 수의 조각으로 이보다 덜 어긋나게 할 수는 없습니다. 더하기만 쓰면 어느 수에서나 조금씩 더 어긋납니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>몇 개로 나눌지는 사람이 정해 주어야 하고, 조각이 늘 깔끔한 획으로 나오지도 않습니다. 16개 가운데에는 오른쪽 위와 왼쪽 아래가 한 조각에 붙은 것도 있습니다. 처음에 뿌린 잉크가 다르면 조각도 조금 달라집니다.</p>
		<p>조각은 놓이는 자리까지 정해져 있습니다. 글씨 200장을 옆으로 네 칸씩 밀고 같은 조각으로 맞추면 어긋난 정도가 22.6%에서 30.5%로 커집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1999년 리와 승은 얼굴 사진을 눈이나 코 같은 부분으로 나누어 배우게 하려고, 더하기만 허용하는 행렬 분해(NMF)를 네이처에 발표했습니다. 숫자를 네모나게 늘어놓은 표를 행렬이라고 합니다. 이 쪽에서는 글씨 200장을 한 줄에 한 장씩 적은 표를 양의 표와 조각의 표로 나누었습니다. 앞선 연구도 있습니다. 1994년에 파테로와 타퍼가 측정한 자료를 분석하려고 양의 행렬 분해를 냈습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.all { display: grid; gap: 14px 8px; grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1fr); grid-template-areas: 'pad like sum' 'parts parts parts' 'pick pick pick' 'ink ink ink'; }
	figure { margin: 0; min-width: 0; }
	.pad { grid-area: pad; } .sum { grid-area: sum; } .pick { grid-area: pick; } .parts { grid-area: parts; } .ink { grid-area: ink; }
	.like { grid-area: like; align-self: center; text-align: center; font-size: 22px; }
	figcaption { font-size: 15px; font-weight: 650; line-height: 1.4; margin-bottom: 6px; }
	.cap { margin: 0 0 6px; font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--ink2); }
	.soft { font-weight: 400; color: var(--ink3); }
	.cells { position: relative; user-select: none; -webkit-user-select: none; }
	.cells p { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; font-size: 15px; color: var(--ink3); pointer-events: none; }
	.edge { outline: 1px solid var(--rule2); }
	.under { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px; min-height: 36px; margin-top: 8px; font-size: 14px; line-height: 1.35; color: var(--ink2); }
	.under :global(button) { min-height: 36px; padding: 2px 12px; font-size: 14px; }
	.ten { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
	.ten button { padding: 2px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); cursor: pointer; display: grid; justify-items: center; }
	.ten button :global(canvas) { width: 44px !important; }
	.ten button:hover { border-color: var(--ink); }
	.ten .on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); }
	ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 0; }
	li { display: grid; grid-template-columns: 13px minmax(0, 1fr); min-width: 0; }
	.op { align-self: center; margin-bottom: 20px; text-align: center; font-size: 15px; font-weight: 600; letter-spacing: -0.12em; line-height: 1; }
	.piece { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: pointer; font-size: 13px; line-height: 20px; color: var(--ink); }
	.piece :global(canvas) { outline: 1px solid var(--rule2); }
	.piece:hover:not(:disabled) :global(canvas) { outline: 2px solid var(--hand); }
	.piece:disabled { cursor: default; }
	.zero, .later { color: var(--ink3); }
	.zero :global(canvas), .later :global(canvas) { opacity: 0.38; }
	.just :global(canvas) { outline: 2.5px solid var(--model); }
	.out { color: var(--hand-ink); font-weight: 650; }
	.out :global(canvas) { outline: 2px dashed var(--hand); opacity: 0.38; }
	.note { font-size: 14px; color: var(--ink2); margin: 8px 0 0; line-height: 1.6; }
	@container (min-width: 640px) {
		.all { gap: 14px 14px; grid-template-columns: minmax(0, 1fr) 20px minmax(0, 1fr) minmax(0, 1.5fr); grid-template-rows: auto 1fr auto; grid-template-areas: 'pad like sum pick' 'pad like sum ink' 'parts parts parts parts'; }
		.like { font-size: 26px; margin-bottom: 20px; }
		.pick, .ink { padding-left: 14px; }
		ol { grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 12px 0; }
		li { grid-template-columns: 18px minmax(0, 1fr); }
		.op { font-size: 18px; }
		.parts { min-height: 246px; }
	}
</style>
