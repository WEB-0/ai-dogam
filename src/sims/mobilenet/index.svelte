<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Pixels, Chart, Player, Slider, Btn, Formula, M, Runner, tex, itex, fmt, int, pct, josa, clamp } from '#kit';
	import Pad from '../../worlds/digits/Pad.svelte';
	import { glyph, paint, STYLES } from '../../worlds/digits/brush.ts';
	import { SOURCE } from '../../worlds/digits/data.ts';
	import { bill, cost, FIRST, INPUTS, loadFull, loadSplit, mix, ratio, scan, split, stopwatch, whole } from './algo.ts';
	import { accuracy, clock } from './measured.ts';
	import Block from './Block.svelte';

	const MOST = 32, full = loadFull(), parted = loadSplit(), COST = [cost(false), cost(true)], BILL = [bill(false), bill(true)], LESS = fmt(COST[0] / COST[1], 1);
	const top = (p: ArrayLike<number>) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };

	let N = $state(16);
	/** 두 쪽이 지금까지 한 곱셈. 재생하지 않을 때는 다 한 것으로 둔다 */
	let done = $state(Infinity);
	let pad = $state<Pad>();
	let img = $state.raw(paint(glyph(5)));
	let time = $state.raw<[number, number] | null>(null);
	/** 지금 놓인 본보기 숫자. 덧그리면 풀리고, 같은 숫자를 다시 누르면 다른 글씨가 된다 */
	let sample = $state.raw<{ d: number; style: number; at: Float32Array } | null>(null);
	const shown = $derived(sample && sample.at === img ? sample.d : -1);
	function show(d: number) { const style = shown === d ? (sample!.style + 1) % STYLES : 0; pad?.show(d, style); sample = { d, style, at: img }; }
	onMount(() => show(5));

	const run = new Runner({
		rate: 60,
		step() { done = (run.count ? done : 0) + Math.ceil(whole(N) / 220); if (done < whole(N)) return true; done = Infinity; return false; },
		reset() { done = Infinity; }
	});
	function size(n: number) { run.reset(); N = clamp(Math.round(n), 1, MOST); }

	const a = $derived(full.read(img)), b = $derived(parted.read(img));
	const empty = $derived(!img.some((v) => v > 0));
	const models = $derived([{ name: '보통 모델', p: a.probs, now: top(a.probs) }, { name: '쪼갠 모델', p: b.probs, now: top(b.probs) }]);
	/** 그림마다 따로 가장 진한 값을 맞춘 첫 층의 그림 여덟 장과, 획 위의 3×3칸 */
	function pictures(first: Float32Array) {
		const n = FIRST.side, maps = Array.from({ length: INPUTS }, (_, c) => { const m = first.subarray(c * n * n, (c + 1) * n * n), t = Math.max(1e-6, ...m); return Float32Array.from(m, (v) => v / t); });
		return maps;
	}
	const inputs = $derived([pictures(a.first), pictures(b.first)]);
	const spot = $derived.by(() => { const n = FIRST.side; let best = 0, at = 6 * n + 6; for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { let s = 0; for (const m of inputs[1]) s += m[y * n + x]; if (s > best) { best = s; at = y * n + x; } } return { x: (at % n) - 1, y: Math.floor(at / n) - 1 }; });

	let held = false;
	const grab = (e: PointerEvent, first = false) => {
		const el = e.currentTarget as HTMLElement;
		if (first) { held = true; el.setPointerCapture(e.pointerId); } else if (!held) return;
		const r = el.getBoundingClientRect(); size(((e.clientY - r.top) / r.height) * MOST);
	};
	const pane = { onpointerdown: (e: PointerEvent) => grab(e, true), onpointermove: (e: PointerEvent) => grab(e), onpointerup: () => (held = false), onpointercancel: () => (held = false) };
	const key = (e: KeyboardEvent) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); size(N + d); } };
	const measure = () => { time = stopwatch(full, parted, img); };

	const part = $derived(split(N) / whole(N));
	const racing = $derived(done < Infinity);
	const curve = Array.from({ length: 101 }, (_, i) => [i / 10, 100 * ratio(2 ** (i / 10))] as [number, number]);
</script>

{#snippet eight(maps: Float32Array[])}
	<div class="eight" aria-hidden="true">{#each maps as m, i (i)}<div><Pixels data={m} w={FIRST.side} h={FIRST.side} mode="ink" label="" frame={false} /><svg viewBox="0 0 14 14"><rect x={spot.x} y={spot.y} width="3" height="3" /></svg></div>{/each}</div>
{/snippet}
{#snippet edge(name: string)}
	<div class="edge" style:top="{(N / MOST) * 100}%" role="slider" tabindex="0" aria-label="{name}에서 만들 그림의 수" aria-valuemin={1} aria-valuemax={MOST} aria-valuenow={N} aria-valuetext="{N}장" onkeydown={key}><i></i></div>
{/snippet}

<Sim
	legend={[{ tone: 'model', text: '보통 합성곱의 곱셈 한 번', mark: 'square' }, { tone: 'c1', text: '훑는 곱셈 한 번', mark: 'square' }, { tone: 'c2', text: '섞는 곱셈 한 번', mark: 'square' }, { tone: 'hand', text: '끌면 만들 그림의 수가 바뀜', mark: 'line' }]}
	predict={{
		ask: '만들 그림을 수백, 수천 장으로 늘리면 쪼갠 쪽의 곱셈은 보통의 몇 분의 1까지 줄어들까요?',
		options: ['끝없이 줄어 거의 0이 된다', '9분의 1에 가까워질 뿐 더 줄지 않는다', '절반에서 멈춘다'],
		answer: 1,
		because: '그림을 한 장 더 만들 때마다 보통 쪽은 72번, 쪼갠 쪽은 8번씩 늘어납니다. 처음에 한 번 하는 훑기는 그림이 많아질수록 티가 나지 않고, 72와 8의 비율만 남습니다.',
		check: '만들 그림의 수를 끝까지 늘려 보고, 식 옆의 그래프에서 그다음을 확인해 보세요.'
	}}
	tries={[
		{ title: '32장을 같은 빠르기로 곱하기', look: '두 쪽이 똑같은 빠르기로 곱셈을 합니다. 쪼갠 쪽은 328번 만에 끝나고, 보통 쪽은 2,304번을 채워야 끝납니다. 7배쯤 차이가 납니다.', run: () => { size(32); run.play(); } },
		{ title: '그림을 한 장만 만들기', look: '쪼갠 쪽이 80번으로 보통의 72번보다 많습니다. 한 장만 만들면 훑기를 아낄 데가 없고, 섞는 곱셈 8번이 덤으로 붙습니다.', run: () => size(1) },
		{ title: '이 기기에서 걸리는 시간 재기', look: `모델 전체의 곱셈은 ${LESS}분의 1입니다. 시간도 꼭 그만큼 줄었는지 두 막대를 견주어 보세요. 기기와 프로그램에 따라 다르게 나옵니다.`, run: () => { size(16); measure(); } }
	]}
	change={{ from: 'cnn', text: '합성곱 한 번을 ‘장마다 훑기’와 ‘장끼리 섞기’로 나누어 곱셈을 줄입니다.' }}
	data={SOURCE}
	pre="두 모델의 가중치(손글씨 6만 장으로 미리 배움), 시험 그림 1만 장으로 잰 정답률, 파이토치로 잰 시간"
>
	{#snippet intro()}
		<p>사진을 알아보는 CNN은 한 장에 곱셈을 수십억 번씩 하기도 해서 휴대전화에는 벅찹니다. 필터 하나가 하던 일을 둘로 나누면, 같은 크기의 층을 훨씬 적은 곱셈으로 만들 수 있습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div class="side">
				<p class="cap">보통 합성곱 <span class="wide">새 그림마다 한 점씩 찍는 곱셈</span></p>
				{@render eight(inputs[0])}
				<p class="step tall">새 그림 한 장(한 줄)마다 들어온 그림 8장의 3×3칸을 모두 곱합니다.</p>
				<div class="field" {...pane}>
					<Block rows={N} most={MOST} {done} tone="model" label="보통 합성곱의 곱셈 {int(whole(N))}번" />
					{@render edge('보통 합성곱')}
					<p class="count" style:top="{(N / MOST) * 100}%"><b class="num">{int(Math.min(done, whole(N)))}번</b> <span>{N}장 × 8장 × 9칸</span></p>
				</div>
			</div>
			<div class="side">
				<p class="cap">쪼갠 합성곱 <span class="wide">새 그림마다 한 점씩 찍는 곱셈</span></p>
				{@render eight(inputs[1])}
				<p class="step"><b>장마다 훑기</b> <span>8장 × 9칸 = {scan()}번</span></p>
				<Block rows={1} most={1} {done} tone="c1" label="장마다 훑는 곱셈 {scan()}번" />
				<p class="step"><b>장끼리 섞기</b> <span>{N}장 × 8장 = {int(mix(N))}번</span> <span class="wide">(옅은 칸은 곱하지 않음)</span></p>
				<div class="field" {...pane}>
					<Block rows={N} most={MOST} one done={done - scan()} tone="c2" label="장끼리 섞는 곱셈 {int(mix(N))}번" />
					{@render edge('쪼갠 합성곱')}
					<p class="count" style:top="{(N / MOST) * 100}%"><b class="num">{int(Math.min(done, split(N)))}번</b> <span>{racing && done < split(N) ? '' : racing ? '먼저 끝남' : `보통의 ${pct(part, 1)}`}</span></p>
				</div>
			</div>
		</div>

		<div class="try">
			<div class="pad"><p class="cap">숫자를 쓰세요</p><Pad bind:this={pad} bind:value={img} size={176} tools={false} /></div>
			<div class="digits" role="group" aria-label="본보기 숫자"><span>본보기 숫자</span>{#each { length: 10 } as _, d (d)}<button type="button" aria-pressed={shown === d} onclick={() => show(d)}>{d}</button>{/each}<button type="button" class="wipe" onclick={() => pad?.clear()}>지우기</button></div>
			<div class="read">
				{#each models as m (m.name)}
					<div>
						<p class="cap">{m.name} {#if !empty}<b class="num big">{m.now}</b><span class="num">{pct(m.p[m.now])}</span>{/if}</p>
						<div class="ten" role="img" aria-label="{m.name}의 답. {empty ? '아직 쓴 숫자가 없음' : m.p.map((p, d) => `${d} ${pct(p)}`).join(', ')}">
							{#each m.p as p, d (d)}<i><b style:height="{empty ? 0 : p * 100}%"></b></i>{/each}
							{#each m.p as _, d (d)}<span class={{ top: !empty && d === m.now }}>{d}</span>{/each}
						</div>
					</div>
				{/each}
				<dl>
					<dt>전체 곱셈</dt>
					{#each BILL as q, i (i)}<dd><span>{i ? '쪼갬' : '보통'}</span><span class="bar"><i style:width="{(q.whole / COST[0]) * 100}%"></i><i class="scan" style:width="{(q.scan / COST[0]) * 100}%"></i><i class="mix" style:width="{(q.mix / COST[0]) * 100}%"></i></span><b class="num">{int(COST[i])}번</b></dd>{/each}
					<dt>시간</dt>
					{#if time}
						{#each time as t, i (i)}<dd><span>{i ? '쪼갬' : '보통'}</span><span class="bar"><i class="ink" style:width="{(t / Math.max(...time)) * 100}%"></i></span><b class="num">{fmt(t)} ms</b></dd>{/each}
					{:else}<dd class="none">아래의 ‘시간 재기’를 누르면, 한 장을 읽는 데 걸리는 시간을 이 기기에서 잽니다.</dd>{/if}
					<dt>정답률</dt><dd class="hit"><span>보통</span><b class="num">{pct(accuracy.full.shown, 1)}</b><span>쪼갬</span><b class="num">{pct(accuracy.split.shown, 1)}</b></dd>
				</dl>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="같은 빠르기로 곱하기" step={false} />
		<Slider label="만들 그림의 수" bind:value={() => N, size} min={1} max={MOST} f={(v) => v + '장'} />
		<Btn onclick={measure}>시간 재기</Btn>
	{/snippet}

	{#snippet now()}
		{#if racing}
			<p>두 쪽이 곱셈을 <b class="num">{int(done)}번</b>씩 했습니다. {done >= split(N) ? `쪼갠 쪽은 ${josa(int(split(N)) + '번', '으로')} 벌써 끝났고, 보통 쪽은 아직 ${pct(done / whole(N))}입니다.` : '아직 둘 다 끝나지 않았습니다.'}</p>
		{:else}
			<p>{N === 1 ? '새 그림 한 장에 점 하나를' : `새 그림 ${N}장에 점을 하나씩`} 찍는 데 보통 합성곱은 {int(whole(N))}번, 쪼갠 합성곱은 {int(split(N))}번 곱합니다. {part > 1 ? '쪼갠 쪽이 오히려 많습니다.' : `${fmt(1 / part, 1)}분의\u00a01입니다.`}</p>
			{#if time}
				<p>숫자를 읽는 모델 전체의 곱셈은 {LESS}분의&nbsp;1입니다. 이 기기에서 한 장을 읽는 시간은 {fmt(time[0])}&nbsp;ms에서 {josa(fmt(time[1]) + '\u00a0ms', '으로')} 바뀌어 <b class="num">{fmt(time[0] / time[1], 1)}분의&nbsp;1</b>입니다. 1&nbsp;ms는 1,000분의 1초입니다.</p>
			{:else if empty}
				<p>아래 빈칸에 숫자를 쓰면 두 모델이 함께 읽습니다.</p>
			{:else}
				<p>아래에 쓴 숫자를 {models[0].now === models[1].now ? `두 모델 모두 ${josa(models[0].now, '이라')}고 읽었습니다.` : `보통 모델은 ${josa(models[0].now, '이라')}고, 쪼갠 모델은 ${josa(models[1].now, '이라')}고 읽었습니다.`}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>맨 위의 두 그림은 앞 층이 만든 그림 8장을 받아 새 그림 여러 장을 만드는 층 하나를 보여 줍니다. 보통 합성곱은 새 그림 한 장마다 여덟 장의 3×3칸을 모두 곱해 더합니다. 둘레의 모양을 훑는 일과 여러 그림을 섞는 일을 한꺼번에 하는 셈입니다.</p>
		<p>MobileNet은 이 둘을 나눕니다. 먼저 그림마다 필터를 한 장씩만 두고 저마다 따로 훑습니다. 그다음 같은 자리에 있는 여덟 값에만 숫자를 곱해 섞습니다. 훑기는 새 그림을 몇 장 만들든 한 번이면 되고, 섞기는 아홉 칸이 아니라 한 칸만 곱합니다. 영어로는 depthwise, pointwise 합성곱이라고 합니다. 아래쪽의 보통 모델과 쪼갠 모델은 이런 층을 셋씩 쌓아 숫자를 읽습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\frac{\ca{9M}+\cb{MN}}{\model{9MN}}=\ca{\frac{1}{N}}+\cb{\frac{1}{9}}=\ca{\frac{1}{\live{n}{16}}}+\cb{\frac{1}{9}}=\live{r}{0.174}`} live={{ n: N, r: fmt(part, 3) }} say="쪼갠 합성곱의 곱셈 9M 더하기 MN을 보통 합성곱의 곱셈 9MN으로 나누면 N분의 1 더하기 9분의 1">
			<M t={itex`M`} />은 들어오는 그림의 수(여기서는 8), <M t={itex`N`} />은 만들 그림의 수, 9는 3×3칸입니다. 위는 쪼갠 쪽의 훑기와 섞기, 아래는 보통 합성곱입니다. 나누면 <M t={itex`M`} />이 지워집니다. 1/<M t={itex`N`} />은 쪼갠 합성곱 그림의 초록 줄, 1/9은 아홉 칸마다 하나씩 선 보라 기둥입니다. <M t={itex`N`} />이 커지면 1/<M t={itex`N`} />이 사라지고 1/9만 남습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="만들 그림의 수에 따른 곱셈의 비율" height={260} x={[0, 10]} y={[0, 120]} xlabel="만들 그림의 수 (오른쪽으로 갈수록 두 배씩)" ylabel="보통 합성곱을 100으로 본 곱셈" fx={(v) => int(2 ** v)} fy={(v) => int(v)} hline={{ at: 100 / 9, text: '9분의 1' }} vline={{ at: Math.log2(N), text: '' }} series={[{ name: '쪼갠 합성곱', data: curve, tone: 'ink' }]} />
	{/snippet}

	{#snippet limit()}
		<p>곱셈이 줄어든 만큼 빨라진다는 보장은 없습니다. 값을 꺼내 오고 적는 데에도 시간이 들고, 기기와 프로그램마다 잘하는 계산이 다릅니다. 같은 두 모델에 가로세로 {clock.side}칸짜리 그림을 넣고 인공지능을 만들 때 널리 쓰는 파이토치로 재었더니 {fmt(clock.full, 1)}&nbsp;ms와 {josa(fmt(clock.split, 1) + '\u00a0ms', '으로')} 거의 같았습니다.</p>
		<p>정답률도 조금 내려갑니다. 화면의 두 모델을 시작값을 바꿔 다섯 번씩 배우게 했더니 평균 {pct(accuracy.full.mean, 1)}와 {pct(accuracy.split.mean, 1)}였습니다. 발표한 사람들이 사진을 1,000가지로 나누는 큰 모델로 재었을 때는 계산이 48억 7천만 번에서 5억 7천만 번으로 줄고, 정답률은 71.7%에서 70.6%로 내려갔습니다.</p>
		<p>화면의 모델은 층마다 만드는 그림이 적고 첫 층은 쪼개지 않아서, 전체로는 {LESS}분의 1에 그칩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 4월 구글의 하워드와 동료들이 휴대전화 같은 작은 기기에서도 돌릴 수 있는 이미지 인식 신경망을 발표했습니다. 합성곱을 두 단계로 나누어 계산량을 보통 합성곱의 8분의 1에서 9분의 1 정도로 줄였습니다. 층을 건너뛰는 연결은 2018년에 나온 다음 판 MobileNetV2에서 들어왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px; align-items: start; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.eight { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); column-gap: 0.79%; }
	.eight > div { position: relative; outline: 1px solid var(--rule2); }
	.eight svg { position: absolute; inset: 0; width: 100%; height: 100%; }
	.eight rect { fill: none; stroke: var(--ink); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
	.step { margin: 6px 0 3px; font-size: 13px; line-height: 18px; color: var(--ink2); }
	.step b { color: var(--ink); }
	.tall { min-height: 50px; }
	.field { position: relative; margin-bottom: 34px; cursor: ns-resize; touch-action: none; user-select: none; -webkit-user-select: none; }
	.edge { position: absolute; left: 0; right: 0; height: 3px; margin-top: 0; background: var(--hand); outline-offset: 5px; }
	.edge i { position: absolute; left: 50%; top: -6px; width: 34px; height: 15px; margin-left: -17px; border-radius: 8px; background: var(--hand); border: 2px solid var(--paper); box-sizing: border-box; }
	.count { position: absolute; left: 0; right: 0; margin: 9px 0 0; font-size: 14px; line-height: 24px; color: var(--ink2); pointer-events: none; white-space: nowrap; }
	.count b { font-size: 20px; color: var(--ink); margin-right: 6px; }
	.try { display: grid; grid-template-columns: 176px minmax(0, 1fr); gap: 10px 28px; margin-top: 4px; padding-top: 12px; border-top: 1px solid var(--rule); }
	.digits { grid-row: 2; grid-column: 1 / -1; display: grid; grid-template-columns: auto repeat(10, minmax(0, 1fr)) auto; align-items: center; gap: 4px; }
	.digits span { margin-right: 8px; font-size: 14px; font-weight: 550; }
	.digits button { min-height: 36px; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 15px; font-weight: 550; font-variant-numeric: tabular-nums; cursor: pointer; }
	.digits button:hover { border-color: var(--hand); }
	.digits [aria-pressed='true'] { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); color: var(--hand-ink); font-weight: 700; }
	.digits .wipe { padding: 0 12px; margin-left: 8px; font-size: 14px; }
	.read { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 24px; align-content: start; }
	.cap .big { font-size: 24px; color: var(--model-ink); }
	.ten { display: grid; grid-template-columns: repeat(10, 1fr); gap: 0 4px; }
	.ten i { display: flex; align-items: flex-end; height: 50px; border-bottom: 1px solid var(--rule2); }
	.ten i b { width: 100%; min-height: 1px; background: var(--model); border-radius: 2px 2px 0 0; }
	.ten span { text-align: center; font-size: 14px; line-height: 20px; color: var(--ink3); font-variant-numeric: tabular-nums; } .ten .top { color: var(--ink); font-weight: 700; }
	dl { grid-column: 1 / -1; display: grid; grid-template-columns: 4.6em minmax(0, 1fr); gap: 0 6px; margin: 0; font-size: 14px; line-height: 20px; }
	dt { grid-column: 1; font-weight: 600; } dt:not(:first-child) { margin-top: 3px; }
	dd { grid-column: 2; display: grid; grid-template-columns: 2.2em minmax(0, 1fr) 6.2em; align-items: center; gap: 0 6px; margin: 0; }
	dt + dd:not(:nth-child(2)) { margin-top: 3px; }
	dd span { font-size: 13px; color: var(--ink2); } dd b { text-align: right; } dd.none { display: block; min-height: 40px; font-size: 13px; color: var(--ink2); }
	.bar { display: flex; height: 10px; } .bar i { height: 100%; background: var(--model); } .bar .scan { background: var(--c1); } .bar .mix { background: var(--c2); } .bar .ink { background: var(--ink2); }
	dd.hit { display: flex; gap: 0 8px; } .hit b { margin-right: 14px; }
	@media (max-width: 640px) {
		.two { gap: 0 14px; } .wide { display: none; } .cap { font-size: 14px; }
		.step { font-size: 12px; line-height: 17px; } .step span { white-space: nowrap; } .tall { min-height: 45px; }
		.count { font-size: 12px; } .count b { font-size: 17px; margin-right: 2px; }
		.try { grid-template-columns: minmax(0, 1fr); gap: 14px; } .digits { grid-row: auto; grid-template-columns: repeat(5, minmax(0, 1fr)); } .digits span { grid-column: 1 / 4; } .digits .wipe { grid-column: 4 / 6; grid-row: 1; margin: 0; } .digits button { min-height: 44px; }
		.read { gap: 12px 14px; } .ten { gap: 0 2px; } .ten span { font-size: 13px; }
	}
</style>
