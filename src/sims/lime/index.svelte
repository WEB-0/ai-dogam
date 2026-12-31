<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Choice, Chart, Formula, M, Runner, openSvg, tex, itex, rng, fmt, pct, josa } from '#kit';
	import { loadScene, type SceneModel } from '../../worlds/scene/model.ts';
	import { maskPath } from '../../worlds/scene/geom.ts';
	import { SCENE_SOURCE } from '../../worlds/scene/scene.ts';
	import { cover, Fit, guess, kinds, open, spots, toss, type Share } from './algo.ts';
	import { lawnModel } from './lawn.ts';
	import { PICTURES, scene, type Pic } from './pictures.ts';
	import { SCORE } from './weights.ts';
	import cuts from './cuts.json';

	const N = 12, MAX = 300, GROUND = 1, DOG = 4, HEAD = 2; // 분할 번호의 땅과 강아지, ‘있는가’ 머리의 강아지
	const WHO = ['ga', 'na'] as const, NAME = { ga: '가 모델', na: '나 모델' } as const;
	type Two<T> = { ga: T; na: T };

	let pic = $state<Pic>('lawn');
	const sc = $derived(scene(pic));
	const cut = $derived(open(cuts[pic], N));
	const kind = $derived(kinds(cut, sc.seg(96)));
	const spot = $derived(spots(cut));
	const lines = $derived(cut.size.map((_, k) => maskPath(Uint8Array.from(cut.id, (v) => (v === k ? 1 : 0)), 96)));
	const what = $derived(PICTURES.find((p) => p.key === pic)!);

	/* ---------- 묻기 ---------- */
	let model = $state.raw<SceneModel | null>(null);
	let on = $state.raw<number[]>(Array(N).fill(1));
	let mine = $state(true); // 지금 가린 조각이 독자가 고른 것인가, 자동으로 뽑은 것인가
	let ans = $state.raw<Two<number> | null>(null);
	let first = $state.raw<Two<number> | null>(null); // 아무것도 가리지 않았을 때의 답
	let share = $state.raw<Two<Share> | null>(null);
	let trace = $state.raw<Two<number[]>>({ ga: [], na: [] });
	let before = $state.raw<Two<number[]> | null>(null);
	let goal = $state(MAX), seed = 1, fast = false, dice = rng(1), fits = { ga: new Fit(N), na: new Fit(N) }, after: (() => void) | null = null;

	const full = () => Array<number>(N).fill(1);
	const ask = (z: number[]): Two<number> => { const x = cover(sc.img, cut, z); return { ga: model!.present(model!.backbone(x)).probs[HEAD], na: lawnModel(x) }; };
	const sumOf = (s: Share, k: number) => s.w.reduce((v, w, i) => v + (kind[i] === k ? w : 0), 0);
	function show(z: number[], own: boolean, y = model ? ask(z) : null) { on = z; mine = own; ans = y; }

	const run = new Runner({
		rate: 3,
		step() {
			if (!model) return;
			const z = toss(N, dice), y = ask(z), c = run.count + 1, end = c >= goal;
			for (const m of WHO) fits[m].add(z, y[m]);
			share = { ga: fits.ga.solve(), na: fits.na.solve() };
			trace = { ga: [...trace.ga, 100 * sumOf(share.ga, DOG)], na: [...trace.na, 100 * sumOf(share.na, GROUND)] };
			/* 처음 몇 번은 천천히, 그 뒤로는 빠르게 묻되 그림은 띄엄띄엄 바꾼다 */
			const slow = !fast && c <= 6;
			run.rate = slow ? 2.5 : 55;
			if (end) { show(full(), true, first); after?.(); after = null; }
			else if (slow || !run.playing || c % 16 === 0) show(z, false, y);
			return !end;
		},
		reset() { before = null; seed = 1; goal = MAX; fast = false; after = null; pic = 'lawn'; clear(); }
	});
	/** 물은 것을 비운다. 원래 그림에 대한 답 하나는 늘 들어 있다 */
	function clear() {
		run.pause(); run.count = 0; run.done = false; run.rate = 2.5;
		dice = rng(seed); fits = { ga: new Fit(N), na: new Fit(N) }; share = null; trace = { ga: [], na: [] };
		show(full(), true); first = ans;
		if (ans) for (const m of WHO) fits[m].add(full(), ans[m]);
	}
	/** 다른 차례로 다시 묻는다. 앞서 물은 결과는 그래프에 점선으로 남긴다 */
	function again(times = MAX) { before = run.count ? trace : null; seed++; goal = times; fast = true; clear(); run.play(); }
	function tap(k: number) { run.pause(); const z = mine ? [...on] : full(); z[k] = z[k] ? 0 : 1; show(z, true); }
	const hide = (test: (kind: number) => boolean) => show(kind.map((v) => (test(v) ? 0 : 1)), true);
	function begin(p: Pic, then: (() => void) | null = null, times = MAX) { before = null; seed = 1; pic = p; goal = times; fast = true; clear(); after = then; }

	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (model) f(); else wake.push(f); };
	onMount(() => { loadScene(['present']).then((m) => { model = m; clear(); wake.forEach((f) => f()); wake = []; }); });

	/* ---------- 보이기 ---------- */
	const said = (v: number) => (v > 0.9995 ? '99.9% 이상' : v < 0.001 ? '0.1% 미만' : pct(v, v > 0.99 || v < 0.01 ? 1 : 0));
	const gone = $derived(on.filter((v) => !v).length);
	const hats = $derived(share && { ga: guess(share.ga, on), na: guess(share.na, on) });
	const tell = (a: number, b: number) => (Math.abs(a - b) < 0.02 ? `${josa(said(b), '으로')} 거의 그대로입니다` : `${said(a)}에서 ${josa(said(b), '으로')} ${b < a ? '내려갔습니다' : '올라갔습니다'}`);
	const points = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(Math.round(100 * v))}`;
	const deep = (w: number) => Math.min(0.88, Math.abs(w) ** 0.6);
	const list = $derived.by(() => { const c = new Map<number, number>(); on.forEach((v, i) => { if (!v) c.set(kind[i], (c.get(kind[i]) ?? 0) + 1); }); return [...c].map(([k, n]) => `${KIND[k]} ${n}`).join(', '); });
	const KIND: Record<number, string> = { 0: '하늘과 언덕', 1: '땅', 2: '사람', 4: '강아지', 6: '나무' };
	const curves = $derived([
		...(what.dog ? [{ name: '가 모델: 강아지 조각', data: trace.ga, tone: 'model' as const }] : []),
		{ name: '나 모델: 땅 조각을 모두 더한 값', data: trace.na, tone: 'ink' as const },
		...(before ? [...(what.dog ? [{ name: '앞서 물었을 때 (가)', data: before.ga, tone: 'model' as const, dash: true }] : []), { name: '앞서 물었을 때 (나)', data: before.na, tone: 'ink' as const, dash: true }] : [])
	]);
</script>

{#snippet art()}{#each sc.shapes as s, i (i)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}{/snippet}

<Sim
	legend={[
		{ tone: 'hand', text: '내가 가린 조각', mark: 'ring' },
		{ tone: 'ink', text: '가리기 전의 답', mark: 'line' },
		...(share ? [{ tone: 'model', text: '보이면 확률이 오르는 조각', mark: 'area' }, { tone: 'err', text: '보이면 확률이 내리는 조각', mark: 'area' }] as const : [])
	]}
	predict={{
		ask: '두 모델은 이 그림에 강아지가 있다고 맞혔습니다. 강아지 조각을 회색으로 가리고 다시 물으면 어떻게 답할까요?',
		options: ['둘 다 ‘없다’로 바뀐다', '한 모델만 ‘없다’로 바뀐다', '둘 다 그대로 ‘있다’고 한다'],
		answer: 1,
		because: '가 모델은 99.8%에서 11%로 떨어지지만 나 모델은 98%에서 거의 그대로입니다. 나 모델이 배운 그림에서는 강아지가 늘 잔디밭에 있었고, 강아지 없는 그림은 모두 모래밭이나 흙밭이었습니다. 그래서 땅만 보고도 시험을 거의 다 맞혔습니다.',
		check: '그림에서 강아지를 눌러 보세요.'
	}}
	tries={[
		{ title: '땅 조각을 모두 가리기', look: '이번에는 나 모델의 답이 98%에서 32%로 떨어져 ‘없다’로 바뀝니다. 강아지는 그대로 보이는데도 그렇습니다. 가 모델도 70%까지 내려가지만 여전히 있다고 답합니다.', run: ready(() => { begin('lawn'); hide((k) => k === GROUND); }) },
		{ title: '모래밭의 강아지를 놓고 묻기', look: '땅만 바꾸었는데 나 모델은 0.2%라고 답해 틀립니다. 다 묻고 나면 나 모델의 모래밭 조각이 자홍색이 됩니다. 보일수록 ‘있다’에서 멀어진다는 뜻입니다. 이렇게 짝을 뒤집은 시험 그림 500장에서 가 모델은 462장, 나 모델은 1장을 맞혔습니다.', run: ready(() => { begin('sand'); run.play(); }) },
		{ title: '스무 번만 묻기', look: '강아지와 상관없는 조각에도 몫이 붙고, 강아지 조각의 몫은 아직 작습니다. 단추를 다시 누르면 가리는 차례가 달라져 몫도 달라집니다. 300번쯤 물으면 어떤 차례로 물어도 거의 같은 몫이 나옵니다.', run: ready(() => { if (pic !== 'lawn') begin('lawn'); again(20); }) },
		{ title: '다 묻고 나서 강아지만 남기기', look: '쉬운 식은 가 모델이 86%라고 답하리라 짐작하지만 실제 답은 48%입니다. 조각 열한 개를 가리면 원래 그림에서 너무 멀어져 흉내가 맞지 않습니다.', run: ready(() => { begin('lawn', () => hide((k) => k !== DOG)); run.play(); }) }
	]}
	data={SCENE_SOURCE}
	pre="두 모델의 가중치와 시험 성적, 조각의 경계, 더 어두운 회색으로 가려 잰 몫"
>
	{#snippet intro()}
		<p>가 모델과 나 모델 모두 이 그림에 강아지가 있다고 맞혔습니다. 시험 점수는 나 모델이 더 높습니다. 속은 열어 볼 수 없으니, 그림을 조금씩 가려 다시 물어 무엇을 보고 답했는지 알아냅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lay">
			<div class="pic">
				<svg viewBox="0 0 96 96" role="img" aria-label="{what.name} 그림. 조각 {N}개로 나뉘어 있다">
					{@render art()}
					{#each lines as d, k (k)}{#if !on[k]}<path {d} class="veil" />{/if}{/each}
					{#each lines as d, k (k)}<path {d} class="edge" />{/each}
					{#each lines as d, k (k)}{#if !on[k] && mine}<path {d} class="own" />{/if}{/each}
					{#each lines as d, k (k)}
						<path {d} class={['hit', { off: !on[k] && mine }]} role="checkbox" aria-checked={!on[k]} aria-label="{KIND[kind[k]]} 조각 {k + 1} 가리기" tabindex="0" {@attach openSvg} onclick={() => tap(k)} onkeydown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(k); } }} />
					{/each}
				</svg>
				<p class="hint">
					{#if !mine && gone}<span>무작위로 가린 {run.count}번째 그림</span>
					{:else if gone}<span>가린 조각 {gone}개 ({list})</span><button type="button" onclick={() => show(full(), true)}>모두 보이기</button>
					{:else}<span>조각 {N}개. 누르면 회색으로 가려집니다.</span>{/if}
				</p>
			</div>
			{#each WHO as m (m)}
				{const v = $derived(ans?.[m])}
				<div class="ans {m}">
					<h3>{NAME[m]}</h3>
					<p class="score">시험 {SCORE.near.n}장 중 {SCORE.near[m]}장 맞힘</p>
					<p class="ask">강아지가 있을 확률</p>
					<p class="big"><b class="num">{v === undefined ? '–' : said(v)}</b><span>{v === undefined ? '' : v > 0.5 ? '있다' : '없다'}</span></p>
					<div class="bar"><i style:width="{100 * (v ?? 0)}%"></i>{#if first}<u style:left="{100 * first[m]}%"></u>{/if}</div>
					<p class={['hat', { off: !hats }]}>쉬운 식의 짐작 <b class="num">{hats ? pct(Math.max(0, Math.min(1, hats[m]))) : '–'}</b></p>
				</div>
				<div class="map {m}m">
					<svg viewBox="0 0 96 96" role="img" aria-label="{NAME[m]}의 답에서 조각마다의 몫">
						<g class="faint">{@render art()}</g>
						{#each lines as d, k (k)}{#if share}<path {d} style:fill={share[m].w[k] < 0 ? 'var(--err)' : 'var(--model)'} fill-opacity={deep(share[m].w[k])} />{/if}<path {d} class="thin" />{/each}
					</svg>
					{#if share}{#each share[m].w as w, k (k)}{#if Math.abs(w) >= 0.045 && spot[k].r > 3}<span class="tag num" style:left="{spot[k].x / 0.96}%" style:top="{spot[k].y / 0.96}%">{points(w)}</span>{/if}{/each}
					{:else}<span class="tag" style:left="50%" style:top="50%">아직 묻지 않음</span>{/if}
				</div>
			{/each}
			<p class="cap">조각마다의 몫 (%포인트). 그 조각이 보이면 확률이 이만큼 오르거나 내립니다. {#if share}쉬운 식은 모두 가렸을 때의 값에 보이는 조각의 몫을 더해 답을 짐작합니다.{/if}</p>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="자동으로 묻기" step="한 번 묻기" always />
		<Choice label="그림" bind:value={pic} options={PICTURES.map((p) => ({ value: p.key, label: p.name }))} onchange={(p) => begin(p)} />
	{/snippet}

	{#snippet now()}
		{#if !ans || !first}
			<p>모델을 불러오고 있습니다.</p>
		{:else if !mine}
			<p>조각을 무작위로 가린 그림을 <b class="num">{run.count}</b>번 물었습니다. 보이는 그림은 그 가운데 하나입니다.</p>
			{#if share}<p>지금까지 맞춘 몫은 {what.dog ? `가 모델의 강아지 조각이 ${points(sumOf(share.ga, DOG))}, ` : ''}나 모델의 땅 조각이 모두 더해 {points(sumOf(share.na, GROUND))}%포인트입니다.</p>{/if}
		{:else if gone}
			<p>조각 {gone}개를 가렸습니다. 가 모델의 답은 <b>{tell(first.ga, ans.ga)}</b>. 나 모델의 답은 <b>{tell(first.na, ans.na)}</b>.</p>
			{#if hats}<p>쉬운 식은 가 모델이 {pct(Math.max(0, Math.min(1, hats.ga)))}, 나 모델이 {pct(Math.max(0, Math.min(1, hats.na)))}라고 답하리라 짐작했습니다.</p>{/if}
		{:else if run.done && share}
			<p>가린 그림을 {run.count}번 묻고 맞춘 몫입니다. 가 모델은 {what.dog ? `강아지 조각에 ${points(sumOf(share.ga, DOG))}, ` : ''}땅 조각{what.dog ? '에는' : '에'} 모두 더해 <b class="num">{points(sumOf(share.ga, GROUND))}%포인트</b>를 주었습니다.</p>
			<p>나 모델은 {what.dog ? `강아지 조각에 ${points(sumOf(share.na, DOG))}, ` : ''}땅 조각{what.dog ? '에는' : '에'} 모두 더해 <b class="num">{points(sumOf(share.na, GROUND))}%포인트</b>를 주었습니다.</p>
		{:else}
			<p>아무것도 가리지 않았습니다. 강아지가 있을 확률을 가 모델은 <b class="num">{said(first.ga)}</b>, 나 모델은 <b class="num">{said(first.na)}</b>라고 답합니다.</p>
			{#if pic === 'sand'}<p>강아지가 또렷이 보이는데도 나 모델은 없다고 답해 틀렸습니다.</p>{:else if pic === 'empty'}<p>강아지를 뺐는데도 나 모델은 있다고 답해 틀렸습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>그림을 색이 비슷한 이웃끼리 묶어 조각으로 나눕니다. 조각마다 동전을 던져 절반쯤을 회색으로 가리고, 그 그림을 모델에게 보여 답을 적습니다. 이 일을 수백 번 되풀이하면 어떤 조각이 보일 때 확률이 높았는지가 쌓입니다.</p>
		<p>쌓인 답에 <b>쉬운 식</b>을 맞춥니다. 조각마다 숫자를 하나씩 두고, 보이는 조각의 숫자를 모두 더하면 모델의 답과 비슷해지게 고릅니다. 이 숫자가 조각의 <b>몫</b>입니다. 조금만 가려 원래 그림과 닮은 것일수록 그 답을 무겁게 칩니다. 모델에게는 답만 물었으니 속이 어떻게 생긴 모델에도 쓸 수 있습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\hat p}=w_0+\sum_{i}\model{w_i}\,\hand{z_i}=\live{b}{\text{–}}+\live{s}{\text{–}}=\model{\live{g}{\text{–}}}`} live={{ b: share ? fmt(share.ga.base, 3) : '–', s: share && hats ? fmt(hats.ga - share.ga.base, 3) : '–', g: hats ? fmt(hats.ga, 3) : '–' }} say="쉬운 식의 짐작은, 모두 가렸을 때의 값에 보이는 조각들의 몫을 더한 값">
			가 모델을 흉내 낸 쉬운 식입니다. <M t={itex`\model{\hat p}`} />은 쉬운 식이 짐작하는 확률, <M t={itex`w_0`} />은 조각을 모두 가렸을 때의 값입니다. <M t={itex`\hand{z_i}`} />는 조각 <M t={itex`i`} />가 보이면 1, 가렸으면 0이고 <M t={itex`\model{w_i}`} />가 그 조각의 몫입니다. 그래서 지금 보이는 조각들의 몫만 더해집니다. {#if ans}지금 그림에 대한 가 모델의 실제 답은 {fmt(ans.ga, 3)}입니다.{/if}
		</Formula>
		<Formula html={tex`\min_{\model{w}}\ \sum_{j}\pi_j\,\bigl(p_j-\model{\hat p_j}\bigr)^2+\sum_i \model{w_i}^2`} say="물은 그림마다 모델의 답과 쉬운 식의 답이 어긋난 만큼을 제곱하고 무게를 곱해 더한 값이 가장 작아지는 몫을 고른다">
			몫을 고르는 식입니다. <M t={itex`j`} />번째로 물은 그림에서 모델의 답 <M t={itex`p_j`} />와 쉬운 식의 답이 어긋난 만큼을 제곱해 모두 더하고, 그 합이 가장 작아지는 몫을 찾습니다. <M t={itex`\pi_j`} />는 덜 가린 그림일수록 큰 무게입니다. 뒤의 항은 몇 번 묻지 않았을 때 몫이 멋대로 커지지 않게 누릅니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="물은 횟수에 따라 바뀌는 몫" series={curves} x={[0, MAX]} y={[-30, 100]} height={280} xlabel="가린 그림을 물은 횟수" ylabel="몫 (%포인트)" empty="‘자동으로 묻기’를 누르면 몫이 자리를 잡아 가는 모습이 그려집니다." />
	{/snippet}

	{#snippet limit()}
		<p>여기 나온 몫은 이 그림 한 장의 둘레에서만 통하는 흉내입니다. 그림이 바뀌면 다시 물어야 합니다. 조각을 나누는 방법이나 가리는 색에 따라 설명이 달라지고, 적게 물으면 무작위로 가린 차례만 바뀌어도 달라집니다. 가 모델은 회색으로 덮은 그림을 배운 적이 없어서 가린 모양에도 답이 흔들립니다. 더 어두운 회색으로 가렸더니 가 모델의 강아지 몫이 +82에서 +14로 줄고, 땅의 몫이 훨씬 커졌습니다.</p>
		<p>몫은 모델이 무엇에 기대어 답했는지를 보일 뿐, 세상의 까닭을 말하지 않습니다. 나 모델에서 잔디의 몫이 크다고 잔디가 강아지를 부르는 것은 아닙니다. 두 모델은 직접 그린 납작한 그림만 배워서 사진은 알아보지 못합니다. 나 모델은 일부러 치우치게 가르쳤습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2016년 2월 히베이루, 싱, 게스트린이 발표했습니다. 어떤 분류 모델이든 그 예측을 믿어도 되는지 사람이 판단할 수 있게, 예측 하나의 둘레만 쉬운 모델로 흉내 내어 설명했습니다. 논문에는 이 화면과 닮은 실험이 나옵니다. 늑대 사진은 모두 배경에 눈이 쌓여 있고 허스키 사진은 그렇지 않은 자료로 일부러 나쁜 분류기를 가르친 뒤, 설명을 보여 주면 사람들이 알아채는지 시험했습니다.</p>
	{/snippet}
</Sim>

<style>
	.lay { display: grid; grid-template: 'pic ga na' auto 'pic gam nam' auto 'pic cap cap' 1fr / minmax(0, 1.92fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px 22px; }
	.pic { grid-area: pic; } .ga { grid-area: ga; } .na { grid-area: na; } .gam { grid-area: gam; } .nam { grid-area: nam; } .cap { grid-area: cap; }
	svg { display: block; width: 100%; height: auto; }
	.pic svg { max-width: 420px; }
	.veil { fill: rgb(75% 75% 75%); }
	.edge { fill: none; stroke: rgb(0 0 0 / 0.5); stroke-width: 1.2px; vector-effect: non-scaling-stroke; }
	.own { fill: none; stroke: var(--hand); stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
	.hit { fill: transparent; cursor: pointer; touch-action: manipulation; stroke: transparent; stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
	.hit:focus { outline: none; }
	@media (hover: hover) { .hit:hover { stroke: rgb(0 0 0 / 0.85); } .hit.off:hover { stroke: var(--hand); } }
	.hit:focus-visible { stroke: var(--hand); stroke-width: 4px; }
	.hint { margin: 6px 0 0; min-height: 36px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; font-size: 14px; color: var(--ink2); max-width: 420px; }
	.hint button { min-height: 34px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; font-weight: 550; cursor: pointer; }
	h3 { margin: 0; font-family: var(--sans); font-size: 17px; font-weight: 650; line-height: 1.35; }
	.score, .ask, .hat, .cap { margin: 0; font-size: 13px; line-height: 1.45; color: var(--ink2); }
	.ask { margin-top: 8px; }
	.hat.off { visibility: hidden; }
	.big { margin: 0; display: flex; align-items: baseline; gap: 8px; font-size: 24px; line-height: 1.3; white-space: nowrap; }
	.big span { font-size: 16px; font-weight: 600; }
	.bar { position: relative; height: 10px; margin: 4px 0 6px; background: var(--rule); }
	.bar i { display: block; height: 100%; background: var(--model); }
	.bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -2px; background: var(--ink); }
	.faint { opacity: 0.4; filter: grayscale(1); }
	.thin { fill: none; stroke: var(--ink3); stroke-width: 0.8px; vector-effect: non-scaling-stroke; }
	.map { position: relative; }
	.tag { position: absolute; transform: translate(-50%, -50%); padding: 0 4px; font-size: 14px; font-weight: 600; line-height: 1.35; white-space: nowrap; background: color-mix(in srgb, var(--paper) 84%, transparent); pointer-events: none; }
	@media (max-width: 719px) {
		.lay { grid-template: 'pic pic' auto 'ga na' auto 'gam nam' auto 'cap cap' auto / minmax(0, 1fr) minmax(0, 1fr); gap: 6px 16px; }
		.pic svg { max-width: 360px; margin: 0 auto; } .hint { margin-inline: auto; max-width: 360px; }
	}
</style>
