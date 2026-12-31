<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Pixels, Chart, Player, Slider, Formula, M, Runner, openSvg, theme, rgb, tex, itex, fmt, int, pct, josa, clamp } from '#kit';
	import Pad from '../../worlds/digits/Pad.svelte';
	import { glyph, paint, SIDE } from '../../worlds/digits/brush.ts';
	import { SOURCE } from '../../worlds/digits/data.ts';
	import { loadCnn, loadMlp, shift_accuracy, slide } from '../../worlds/digits/model.ts';
	import { follow, GRID, habit, HOUSE, NUMBERS, peak, sheet, SHEETS, sight, sketch, STILL, TOP, type Layer } from './algo.ts';

	const cnn = loadCnn(), mlp = loadMlp(), FAR = 8;
	const W = cnn.params['conv1.w'].data, B = cnn.params['conv1.b'].data, W2 = cnn.params['conv2.w'].data;
	const filters = Array.from({ length: 8 }, (_, c) => W.subarray(c * 9, c * 9 + 9));
	const habits = filters.map((w, c) => habit(w, B[c]).name);
	const top = (p: ArrayLike<number>) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };

	let pad = $state<Pad>();
	/** 밀기 전의 그림과, 옆으로 민 칸 수 */
	let base = $state.raw(paint(glyph(9)));
	let dx = $state(0);
	let layer = $state<Layer>(1), ch = $state(1);
	/** 독자가 고른 칸(밀기 전의 자리). 없으면 가장 세게 켜진 칸 */
	let spot = $state.raw<{ y: number; x: number } | null>(null);

	const img = $derived(dx ? slide(base, dx) : base);
	const empty = $derived(!base.some((v) => v > 0));
	const cnn0 = $derived(cnn.forward(base)), mlp0 = $derived(mlp.forward(base));
	const cnn1 = $derived(dx ? cnn.forward(img) : cnn0), mlp1 = $derived(dx ? mlp.forward(img) : mlp0);
	const read = $derived([
		{ name: 'CNN', p: cnn1.probs, now: top(cnn1.probs), was: top(cnn0.probs), hit: shift_accuracy.cnn[Math.abs(dx)] },
		{ name: '완전연결 신경망', p: mlp1.probs, now: top(mlp1.probs), was: top(mlp0.probs), hit: shift_accuracy.mlp[Math.abs(dx)] }
	]);

	const side = $derived(GRID[layer]);
	const map0 = $derived(sheet(layer === 1 ? cnn0.conv1 : cnn0.conv2, layer, ch));
	const map = $derived(sheet(layer === 1 ? cnn1.conv1 : cnn1.conv2, layer, ch));
	const from = $derived(spot ?? peak(map0, side));
	const at = $derived({ y: from.y, x: follow(map, layer, from.y, from.x, dx) });
	const inside = $derived(at.x >= 0 && at.x < side);
	const v0 = $derived(map0[from.y * side + from.x]), v1 = $derived(inside ? map[at.y * side + at.x] : 0);
	const box = $derived(sight(layer, at.y, at.x));
	const unit = $derived(SIDE / side);
	/** 고른 그림을 크게. 쓴 숫자를 옅은 먹으로 깔고 켜진 칸을 파랑으로 칠한다 */
	const big = $derived.by(() => {
		const c = theme.c, paper = rgb(c.paper), ink = rgb(c.ink), blue = rgb(c.model), out = new Float32Array(SIDE * SIDE * 3), most = TOP[layer][ch];
		for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
			const i = y * SIDE + x, t = clamp(map[Math.floor(y / unit) * side + Math.floor(x / unit)] / most, 0, 1);
			for (let k = 0; k < 3; k++) { const under = paper[k] + (ink[k] - paper[k]) * 0.17 * img[i]; out[i * 3 + k] = (under + (blue[k] - under) * t) / 255; }
		}
		return out;
	});

	const run = new Runner({ rate: 3, step() { dx = Math.min(FAR, dx + 1); if (dx === goal && goal < FAR) { run.pause(); goal = FAR; } return dx < FAR; }, reset() { dx = 0; goal = FAR; } });
	/** 해 보기가 멈출 자리 */
	let goal = FAR;
	onMount(() => pad?.show(9));
	function draw(v: Float32Array) { run.pause(); run.done = false; run.count = 0; base = v; dx = 0; spot = null; }
	function pick(l: Layer, c: number) { layer = l; ch = c; spot = null; }
	/** 해 보기: 본보기 숫자를 쓰고 민다 */
	function push(d: number, far: number) { pad?.show(d); goal = far; run.play(); }

	let held = false;
	const grab = (e: PointerEvent, first = false) => {
		const el = e.currentTarget as HTMLElement;
		if (first) { held = true; el.setPointerCapture(e.pointerId); } else if (!held) return;
		const b = el.getBoundingClientRect();
		put(Math.floor(((e.clientY - b.top) / b.height) * side), Math.floor(((e.clientX - b.left) / b.width) * side));
	};
	const pane = { onpointerdown: (e: PointerEvent) => grab(e, true), onpointermove: (e: PointerEvent) => grab(e), onpointerup: () => (held = false), onpointercancel: () => (held = false) };
	const back = $derived(layer === 1 ? dx : Math.round(dx / 2));
	function put(y: number, x: number) { spot = { y: clamp(y, 0, side - 1), x: clamp(clamp(x, 0, side - 1) - back, 0, side - 1) }; }
	const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
	function key(e: KeyboardEvent) { const d = arrows[e.key]; if (!d) return; e.preventDefault(); put(at.y + d[0], at.x + d[1]); }
	const tint = (v: number, most: number) => `color-mix(in srgb, var(--${v < 0 ? 'err' : 'model'}) ${Math.min(100, (Math.abs(v) / most) * 100).toFixed(0)}%, var(--paper))`;
	const way = $derived(dx > 0 ? '오른쪽' : '왼쪽');
	const percent = (a: readonly number[]) => a.map((v) => v * 100);
</script>

{#snippet answer(q: { name: string; p: number[]; now: number; was: number; hit: number })}
	<div class="read">
		<p class="cap">{q.name} {#if !empty}<b class={['num', { off: q.now !== q.was }]}>{q.now}</b><span class="num">{pct(q.p[q.now])}</span>{/if}</p>
		<div class="ten" role="img" aria-label="{q.name}의 답. {empty ? '아직 쓴 숫자가 없음' : q.p.map((p, d) => `${d} ${pct(p)}`).join(', ')}">
			{#each q.p as p, d (d)}<i><b style:height="{empty ? 0 : p * 100}%" class={{ off: d === q.now && q.now !== q.was, top: d === q.now }}></b></i>{/each}
			{#each q.p as _, d (d)}<span class={{ top: !empty && d === q.now }}>{d}</span>{/each}
		</div>
		<p class="note">시험 그림 1만 장{dx ? `을 ${Math.abs(dx)}칸 밀면` : '에서'} <b class="num">{pct(q.hit)}</b> 맞힘</p>
	</div>
{/snippet}

<Sim
	legend={[{ tone: 'hand', text: '고른 칸과 그 칸이 보는 자리', mark: 'ring' }, { tone: 'model', text: '필터가 켜진 곳 (짙을수록 큰 값)', mark: 'square' }, { tone: 'err', text: '필터의 음수, 바뀐 답', mark: 'square' }]}
	predict={{
		ask: '숫자를 옆으로 밀면 필터가 찾은 표시도 똑같이 밀립니다. 그러면 CNN은 숫자를 아무리 밀어도 맞힐까요?',
		options: ['얼마를 밀어도 맞힌다', '조금 밀면 맞히지만 많이 밀면 틀리기 시작한다', '한 칸만 밀어도 틀린다'],
		answer: 1,
		because: '표시는 따라 움직이지만, 표시를 모아 답을 내는 층은 자리마다 다른 숫자를 곱합니다. 이 CNN은 시험 그림을 4칸 밀었을 때 98%, 8칸 밀었을 때 67%를 맞혔습니다. 끝까지 버티는 숫자도 있습니다.',
		check: '본보기 숫자 9를 놓고 ‘오른쪽으로 밀기’를 눌러, 8칸까지 가는 동안 두 신경망의 답이 바뀌는지 보세요.'
	}}
	tries={[
		{ title: '3을 쓰고 오른쪽으로 6칸 밀기', look: '파란 표시와 주황 네모가 3을 따라 함께 움직입니다. CNN은 그대로 3이라고 읽지만, 완전연결 신경망은 0이라고 답합니다.', run: () => { pick(1, 1); push(3, 6); } },
		{ title: '1을 쓰고 끝까지 밀기', look: '획이 조금도 잘리지 않았는데 CNN도 4라고 틀립니다. 표시가 따라 움직이는 것만으로는 늘 맞힐 수 없습니다.', run: () => { pick(1, 0); push(1, 8); } },
		{ title: '둘째 층의 칸이 보는 자리', look: '주황 네모가 3×3칸에서 8×8칸으로 넓어집니다. 첫 층이 찾은 테두리들을 모아 보기 때문에, 획의 한 토막을 통째로 봅니다.', run: () => { pad?.show(4); pick(2, 14); } },
		{ title: '숫자가 아닌 집을 그려 보이기', look: 'CNN이 100%로 0이라고 답합니다. 고를 수 있는 답이 열 숫자뿐이고, 확률은 그 열 개가 나눠 가진 몫이라서 그렇습니다.', run: () => { draw(sketch(HOUSE)); pick(1, 1); } }
	]}
	change={{ from: 'convolution', text: '필터의 숫자를 사람이 정하지 않고 배워서 찾습니다. 그런 필터를 여러 장, 두 겹으로 씁니다.' }}
	data={SOURCE}
	pre="두 신경망의 가중치(손글씨 6만 장으로 미리 배움), 시험 그림 1만 장으로 잰 정답률"
>
	{#snippet intro()}
		<p>같은 숫자도 사람마다 다른 모양으로, 다른 자리에 씁니다. CNN은 작은 필터 여러 장으로 획의 테두리를 찾고, 그 결과를 모아 답을 냅니다. 필터 없이 칸마다 따로 곱하는 완전연결 신경망과 견줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lab">
			<div class="pad">
				<p class="cap">숫자를 쓰세요</p>
				<div class="over">
					<Pad bind:this={pad} bind:value={() => img, draw} size={260} />
					{#if !empty}<svg viewBox="0 0 {SIDE} {SIDE}" aria-hidden="true"><rect class="halo" x={box[0]} y={box[1]} width={box[2]} height={box[2]} /><rect class="edge" x={box[0]} y={box[1]} width={box[2]} height={box[2]} /></svg>{/if}
				</div>
			</div>

			<div class="big">
				<p class="cap">{layer === 1 ? '첫' : '둘째'} 층 {ch + 1}번 그림 <span>칸을 눌러 보세요</span></p>
				<div class="pane" {...pane}>
					<Pixels data={big} w={SIDE} h={SIDE} mode="rgb" label="필터가 켜진 곳을 파랗게 칠한 그림" frame={false} />
					<svg viewBox="0 0 {SIDE} {SIDE}" role="img" aria-label="고른 칸">
						{#if inside}<g {@attach openSvg} class="cell" role="slider" tabindex="0" aria-label="고른 칸" aria-valuenow={at.x} aria-valuemin={0} aria-valuemax={side - 1} aria-valuetext="{at.y + 1}번째 줄, {at.x + 1}번째 칸, 값 {fmt(v1)}" onkeydown={key}>
							<rect class="halo" x={at.x * unit} y={at.y * unit} width={unit} height={unit} /><rect class="edge" x={at.x * unit} y={at.y * unit} width={unit} height={unit} />
						</g>{/if}
					</svg>
				</div>
				<div class="why">
					{#if layer === 1}
						<div class="nine" role="img" aria-label="이 필터의 숫자 아홉 개">{#each filters[ch] as w, i (i)}<span style:background={tint(w * 0.5, 1.4)}>{fmt(w, 1)}</span>{/each}</div>
					{:else}
						<div class="many" role="img" aria-label="이 필터의 숫자 72개">{#each { length: 8 }, k (k)}<div>{#each { length: 9 }, i (i)}<span style:background={tint(W2[ch * 72 + k * 9 + i], 1.2)}></span>{/each}</div>{/each}</div>
					{/if}
					<p>배워서 찾은 필터의 숫자 {NUMBERS[layer]}개. 고른 칸의 값 <b class="num">{fmt(v1)}</b></p>
				</div>
			</div>

			<div class="answers">{#each read as q (q.name)}{@render answer(q)}{/each}</div>

			<div class="strip">
				<div>
					<p class="cap">첫 층 <span>필터 여덟 장(위)과 찾은 곳(아래)</span></p>
					<div class="row">
						{#each filters as w, c (c)}
							<button type="button" class={['pair', { on: layer === 1 && ch === c }]} aria-pressed={layer === 1 && ch === c} aria-label="첫 층 {c + 1}번" title={habits[c]} onclick={() => pick(1, c)}>
								<span class="tile">{#each w as v, i (i)}<i style:background={tint(v, 1.4)}></i>{/each}</span>
								<Pixels data={Float32Array.from(sheet(cnn1.conv1, 1, c), (v) => v / TOP[1][c])} w={28} h={28} mode="model" label="" frame={false} />
							</button>
						{/each}
					</div>
				</div>
				<div>
					<p class="cap">둘째 층 <span>절반으로 줄인 뒤 다시 훑은 열여섯 장</span></p>
					<div class="row">
						{#each { length: SHEETS[2] }, c (c)}
							<button type="button" class={{ on: layer === 2 && ch === c }} aria-pressed={layer === 2 && ch === c} aria-label="둘째 층 {c + 1}번" onclick={() => pick(2, c)}><Pixels data={Float32Array.from(sheet(cnn1.conv2, 2, c), (v) => v / TOP[2][c])} w={14} h={14} mode="model" label="" frame={false} /></button>
						{/each}
					</div>
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="오른쪽으로 밀기" step="한 칸" reset="제자리로" />
		<Slider label="쓴 숫자를 옆으로 밀기" bind:value={dx} min={-FAR} max={FAR} f={(v) => (v ? `${v > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(v)}칸` : '제자리')} onchange={() => { run.pause(); goal = FAR; run.done = dx >= FAR; run.count = dx ? 1 : 0; }} />
	{/snippet}

	{#snippet now()}
		{#if empty}
			<p>아직 쓴 숫자가 없습니다. 빈칸에 직접 쓰거나, 아래의 본보기 숫자를 누르세요.</p>
		{:else if !dx}
			<p>CNN은 {pct(read[0].p[read[0].now])}로 <b class="num">{read[0].now}</b>, 완전연결 신경망은 {pct(read[1].p[read[1].now])}로 <b class="num">{read[1].now}</b>{josa(read[1].now, '이라').slice(1)}고 읽었습니다.</p>
			<p>{layer === 1 ? `첫 층 ${ch + 1}번 필터는 ${habits[ch]}에서 가장 세게 켜집니다.` : '둘째 층의 칸은 첫 층의 여덟 그림을 함께 보고 켜집니다.'} {#if v1 < 0.005}고른 칸이 보는 주황 네모 안에는 찾는 모양이 없어 값이 0입니다.{:else}고른 칸은 주황 네모 안만 보고 <b class="num">{fmt(v1)}</b>{josa(fmt(v1), '이라').slice(fmt(v1).length)}는 값을 냈습니다.{/if}</p>
		{:else}
			<p>숫자를 {way}으로 {Math.abs(dx)}칸 밀었습니다. {!inside ? '고른 표시는 그림 밖으로 나갔습니다.' : Math.max(v0, v1) < 0.005 ? '고른 칸은 꺼진 채 그대로입니다.' : Math.abs(v1 - v0) < 0.005 ? `표시도 따라 옮겨 갔고, 값은 ${fmt(v1)} 그대로입니다.` : layer === 2 && dx % 2 ? `둘째 층은 칸이 두 배 커서 딱 맞게 옮겨지지 않습니다. 값이 ${fmt(v0)}에서 ${josa(fmt(v1), '으로')} 달라졌습니다.` : `표시가 가장자리에 걸려 값이 ${fmt(v0)}에서 ${josa(fmt(v1), '으로')} 달라졌습니다.`}</p>
			<p>{#if read.every((q) => q.now === q.was && q.now === read[0].now)}두 신경망 모두 그대로 {josa(read[0].now, '이라')}고 읽습니다.{:else}{#each read as q (q.name)}{q.name}은 {q.now === q.was ? `그대로 ${josa(q.now, '이라')}고 읽습니다. ` : `답이 ${q.was}에서 ${josa(q.now, '으로')} 바뀌었습니다. `}{/each}{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>첫 층의 필터 여덟 장은 저마다 그림 전체를 훑어 자기 그림을 한 장씩 만듭니다. 그 그림에서 2×2칸마다 가장 큰 값만 남겨 크기를 절반으로 줄입니다. 둘째 층의 필터 열여섯 장은 줄인 그림 여덟 장을 한꺼번에 보며 다시 훑습니다. 한 번 더 줄여 남은 값 784개(7×7칸 열여섯 장)가 서른두 칸을 거쳐 열 숫자의 점수가 됩니다.</p>
		<p>필터의 숫자는 아무 값에서나 시작했습니다. 손글씨 6만 장을 보며 틀린 만큼 조금씩 고치기를 되풀이했더니, 여덟 장 가운데 여섯 장이 획의 테두리를 찾는 필터가 되었습니다. 완전연결 신경망은 필터 없이 그림의 28×28칸에 저마다 다른 숫자를 곱합니다. 같은 획도 옆으로 옮기면 다른 숫자와 곱해집니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{h}=\mathrm{ReLU}\Bigl(\sum_{i=1}^{\live{n}{9}}w_i\,x_i+b\Bigr)=\model{\live{h}{0.00}}`} live={{ n: NUMBERS[layer], h: fmt(v1) }} say="고른 칸의 값 h는 필터의 숫자 w와 네모 안의 값 x를 곱해 모두 더하고 b를 더한 뒤 렐루에 넣은 값">
			합성곱 필터에서 보던 ‘곱해서 모두 더하기’입니다. <M t={itex`x`} />는 필터가 놓인 칸들의 값, <M t={itex`w`} />는 배워서 찾은 필터의 숫자, <M t={itex`b`} />도 함께 배운 수입니다. ReLU(렐루)는 0보다 작은 값을 0으로 바꿉니다. 그래서 찾는 모양이 없는 곳은 꺼진 채로 남습니다.
		</Formula>
		<Formula html={tex`x'(r,c)=x(r,\,c-\hand{d})\ \Rightarrow\ \model{h'}(r,c)=\model{h}(r,\,c-\hand{d})\qquad \hand{d=\live{d}{0}}`} live={{ d: int(dx) }} say="그림을 d칸 밀면 첫 층의 결과도 d칸 밀린다">
			그림 <M t={itex`x`} />를 옆으로 <span class="k-hand"><M t={itex`d`} />칸</span> 밀면 첫 층의 결과 <span class="k-model"><M t={itex`h`} /></span>도 <M t={itex`d`} />칸 밀립니다. <M t={itex`r`} />은 줄, <M t={itex`c`} />는 칸입니다. 어느 자리에서나 같은 <M t={itex`w`} />를 쓰기 때문입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="옆으로 민 칸 수에 따른 정답률" height={300} x={[0, 8]} y={[0, 100]} xlabel="옆으로 민 칸 수" ylabel="정답률 (%)" fy={(v) => int(v)} vline={{ at: Math.abs(dx), text: '' }}
			series={[{ name: '화면의 CNN', data: percent(shift_accuracy.cnn), tone: 'model' }, { name: '화면의 완전연결', data: percent(shift_accuracy.mlp), tone: 'c2' }, { name: '가운데 그림만 배운 CNN', data: percent(shift_accuracy.cnnPlain), tone: 'model', dash: true }, { name: '자리를 버리는 CNN', data: percent(STILL), tone: 'c3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>화면의 두 신경망은 네 칸까지 옮긴 그림도 보며 배웠습니다. 가운데 놓인 그림만 보고 배운 같은 크기의 CNN은 4칸만 밀어도 99%에서 74%로 떨어졌습니다. 마지막에 자리마다의 값을 평균 내어 자리를 버리게 만든 네 층짜리 CNN은 가운데 그림만 배우고도 97%를 지켰습니다. 그래프의 두 점선입니다. 이 네 층짜리도 자리를 남겨 두고 가르쳤더니 80%로 떨어졌습니다.</p>
		<p>‘모르겠다’는 답은 없습니다. 무엇을 보여 주든 0부터 9까지의 점수를 매기고 그 가운데 하나를 고릅니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1989년 르쿤과 동료들이 편지 봉투에 손으로 쓴 우편번호를 읽히려고 발표했습니다. 그림을 훑는 층과 줄이는 층을 번갈아 쌓는 구조는 1980년 후쿠시마의 네오코그니트론이 먼저 냈습니다. 르쿤의 논문은 구조가 그것과 닮았지만 역전파로, 곧 틀린 만큼을 거꾸로 전해 모든 숫자를 고치는 방법으로 배우게 한 점이 다르다고 설명합니다.</p>
	{/snippet}
</Sim>

<style>
	.lab { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 24px; align-items: start; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.over, .pane { position: relative; }
	.over svg { position: absolute; top: 0; left: 0; width: min(260px, 100%); aspect-ratio: 1; pointer-events: none; overflow: visible; }
	.pane { touch-action: none; cursor: crosshair; outline: 1px solid var(--rule2); }
	.pane svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	rect { vector-effect: non-scaling-stroke; fill: none; }
	.halo { stroke: var(--paper); stroke-width: 6px; }
	.edge { stroke: var(--hand); stroke-width: 3px; }
	.cell { outline: none; } .cell:focus-visible .edge { stroke-width: 5px; }
	.why { display: grid; grid-template-columns: 102px minmax(0, 1fr); gap: 14px; align-items: center; margin-top: 12px; min-height: 80px; }
	.why p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ink2); }
	.why b { color: var(--model-ink); font-size: 16px; }
	.nine { display: grid; grid-template-columns: repeat(3, minmax(0, 34px)); }
	.nine span { display: grid; place-items: center; height: 26px; font-size: 13px; line-height: 1; font-weight: 550; font-variant-numeric: tabular-nums; box-shadow: 0 0 0 0.5px var(--rule2); }
	.many { display: grid; grid-template-columns: repeat(4, 21px); gap: 6px; }
	.many div { display: grid; grid-template-columns: repeat(3, 7px); outline: 1px solid var(--rule2); }
	.many span { height: 7px; }
	.answers { display: grid; gap: 14px; }
	.read .cap b { font-size: 24px; line-height: 22px; color: var(--model-ink); } .read .cap b.off { color: var(--err-ink); }
	.read .cap span { color: var(--ink2); font-size: 15px; }
	.ten { display: grid; grid-template-columns: repeat(10, 1fr); gap: 0 4px; }
	.ten i { display: flex; align-items: flex-end; height: 88px; border-bottom: 1px solid var(--rule2); }
	.ten i b { width: 100%; min-height: 1px; background: var(--model); border-radius: 2px 2px 0 0; } .ten i b.off { background: var(--err); }
	.ten span { text-align: center; font-size: 14px; line-height: 22px; color: var(--ink3); font-variant-numeric: tabular-nums; } .ten .top { color: var(--ink); font-weight: 700; }
	.note { margin: 2px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); } .note b { color: var(--ink2); }
	.strip { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 26px; }
	.row { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; }
	.row button { display: block; padding: 0; border: 0; background: none; cursor: pointer; outline: 1px solid var(--rule2); }
	.row button:hover { outline-color: var(--ink); } .row .on, .row .on:hover { outline: 3px solid var(--hand); }
	.row button:focus-visible { outline: 3px solid var(--hand); outline-offset: 2px; }
	.tile { display: grid; grid-template-columns: repeat(3, 1fr); aspect-ratio: 1; padding: 22%; }
	.pair { display: grid; }
	@media (max-width: 640px) {
		.lab { grid-template-columns: 190px minmax(0, 1fr); gap: 14px; }
		.pad { order: 1; } .answers { order: 2; } .big { order: 3; grid-column: 1 / -1; } .strip { order: 4; grid-template-columns: minmax(0, 1fr); }
		.big { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 0 14px; } .big .cap { grid-column: 1 / -1; }
		.why { grid-template-columns: minmax(0, 1fr); align-content: start; margin: 0; }
		.ten { gap: 0 2px; } .ten i { height: 74px; } .ten span { font-size: 13px; }
		.note { font-size: 12px; } .cap { font-size: 14px; } .answers .cap { gap: 0 6px; } .read .cap span { font-size: 13px; }
		.row { gap: 4px; }
	}
	@media (max-width: 345px) { .many { grid-template-columns: repeat(3, 21px); } }
</style>
