<script lang="ts">
	import { Sim, Pixels, Chart, Player, Slider, Choice, Formula, M as Letter, Runner, openSvg, tex, itex, int, josa, clamp, sum } from '#kit';
	import { PHOTO_SOURCE } from '#data/photos.ts';
	import { FILTERS, M, N, SHOTS, shot, sweep, under, weigh, type FilterKey, type Nine, type ShotKey } from './algo.ts';

	const ALL = M * M, KEYS = Object.keys(SHOTS) as ShotKey[];
	const photos = Object.fromEntries(KEYS.map((k) => [k, shot(k)])) as Record<ShotKey, Uint8Array>;
	const WHERE = ['왼쪽 위', '위', '오른쪽 위', '왼쪽', '가운데', '오른쪽', '왼쪽 아래', '아래', '오른쪽 아래'];

	let pick = $state<ShotKey>('coffee');
	let w = $state.raw<Nine>(FILTERS.v.k);
	let sel = $state(5);
	let r = $state<number>(SHOTS.coffee.home[0]), c = $state<number>(SHOTS.coffee.home[1]);
	/** 결과 그림에서 채운 칸의 수 */
	let filled = $state(ALL);

	const run = new Runner({
		rate: 40,
		step() {
			const from = run.count ? filled : 0;
			/* 처음 두 줄은 한 칸씩, 그다음은 반 줄씩 */
			filled = Math.min(ALL, from + (run.playing && from >= 2 * M ? M / 2 : 1));
			r = 1 + Math.floor((filled - 1) / M); c = 1 + ((filled - 1) % M);
			return filled < ALL;
		},
		reset() { filled = ALL; [r, c] = SHOTS[pick].home; }
	});
	function move(y: number, x: number) { if (run.count) run.reset(); r = clamp(y, 1, M); c = clamp(x, 1, M); }
	function use(k: ShotKey) { pick = k; run.reset(); }
	function set(v: number) { w = w.map((q, i) => (i === sel ? clamp(v, -5, 5) : q)); }

	let held = false;
	const grab = (e: PointerEvent, first = false) => {
		const el = e.currentTarget as HTMLElement;
		if (first) { held = true; el.setPointerCapture(e.pointerId); } else if (!held) return;
		const b = el.getBoundingClientRect();
		move(Math.floor(((e.clientY - b.top) / b.height) * N), Math.floor(((e.clientX - b.left) / b.width) * N));
	};
	const pane = { onpointerdown: (e: PointerEvent) => grab(e, true), onpointermove: (e: PointerEvent) => grab(e), onpointerup: () => (held = false), onpointercancel: () => (held = false) };
	const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
	function key(e: KeyboardEvent) { const d = arrows[e.key]; if (!d) return; e.preventDefault(); const k = e.shiftKey ? 5 : 1; move(r + d[0] * k, c + d[1] * k); }

	const photo = $derived(photos[pick]);
	const view = $derived(Float32Array.from(photo, (v) => v / 100));
	const out = $derived(sweep(photo, w));
	const S = $derived(sum(w));
	const kind = $derived((Object.keys(FILTERS) as FilterKey[]).find((k) => FILTERS[k].k.every((v, i) => v === w[i])) ?? 'own');
	/** 합이 0보다 크면 합으로 나눈 밝기로, 아니면 0을 종이색으로 두고 파랑과 자홍으로 그린다 */
	const gray = $derived(S > 0);
	const deep = $derived.by(() => { let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); return Math.max(1, 0.6 * m, 5 * w.reduce((a, b) => a + Math.abs(b), 0)); });
	const seen = $derived(Float32Array.from(out, (v) => (gray ? v / (100 * S) : v / deep)));

	const nine = $derived(under(photo, r, c));
	const y = $derived(weigh(nine, w));
	const avg = (...i: number[]) => sum(i.map((k) => nine[k])) / i.length;
	const L = $derived(avg(0, 3, 6)), R = $derived(avg(2, 5, 8)), T = $derived(avg(0, 1, 2)), B = $derived(avg(6, 7, 8));
	const sides = $derived(kind === 'h' ? { a: '위쪽', b: '아래쪽', p: T, q: B } : { a: '왼쪽', b: '오른쪽', p: L, q: R });
	const sign = (v: number) => (v < 0 ? `(−${-v})` : String(v));
	const line = (p: ArrayLike<number>) => Array.from({ length: M }, (_, i) => [i + 2, p[r * N + i + 1]] as [number, number]);
	const rowX = $derived(line(photo)), rowY = $derived(line(out));
	/* 아직 계산하지 않은 칸 */
	const fr = $derived(1 + Math.floor(filled / M)), fc = $derived(1 + (filled % M));
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '3×3 창 (끌어서 옮김)', mark: 'ring' },
		...(gray
			? [{ tone: 'ink3' as const, text: '결과는 밝을수록 큰 값', mark: 'square' as const }]
			: [{ tone: 'model' as const, text: kind === 'v' ? '0보다 큰 값: 오른쪽이 더 밝다' : kind === 'h' ? '0보다 큰 값: 아래쪽이 더 밝다' : '0보다 큰 값', mark: 'square' as const }, { tone: 'err' as const, text: kind === 'v' ? '0보다 작은 값: 왼쪽이 더 밝다' : kind === 'h' ? '0보다 작은 값: 위쪽이 더 밝다' : '0보다 작은 값', mark: 'square' as const }])
	]}
	predict={{
		ask: '필터의 아홉 숫자를 모두 1로 채우면 결과 그림은 어떻게 될까요?',
		options: ['원래 사진과 똑같다', '테두리만 남는다', '사진이 흐려진다'],
		answer: 2,
		because: '아홉 칸의 밝기를 고르게 더해 9로 나누면 둘레와 평균을 낸 값입니다. 밝은 칸과 어두운 칸이 섞여 또렷하던 경계가 번집니다.',
		check: '필터의 칸을 하나씩 골라, 아래 막대로 모두 1로 바꾸어 보세요.'
	}}
	tries={[
		{ title: '벽돌담에서 세로 줄눈만 남기기', look: '벽돌 사이의 짧은 세로 줄눈에만 색이 진하게 찍히고, 길게 이어진 가로 줄눈은 거의 지워집니다. 이어서 ‘가로 테두리’를 고르면 거꾸로 됩니다.', run: () => { w = FILTERS.v.k; sel = 5; use('brick'); } },
		{ title: '고른 하늘에 창 놓기', look: '창 안의 밝기 아홉 개가 거의 같습니다. 필터의 음수와 양수가 서로 지워 결과가 0에 가깝습니다. 로켓과 양옆의 희미한 탑만 비켜 가면 하늘 어디로 끌어도 그렇습니다.', run: () => { w = FILTERS.v.k; sel = 5; use('rocket'); move(8, 8); } },
		{ title: '가운데 숫자를 0에서 1로 바꾸기', look: '아홉 숫자의 합이 0에서 1이 되었습니다. 이제 고른 곳이 0으로 지워지지 않고, 테두리 뒤로 원래 사진이 비쳐 보입니다.', run: () => { w = FILTERS.v.k.map((v, i) => (i === 4 ? 1 : v)); sel = 4; use('coffee'); } },
		{ title: '고양이 얼굴에서 윤곽만 뽑아 보기', look: '눈과 코의 윤곽만 깔끔하게 남지 않고, 털 무늬에도 온통 색이 찍힙니다. 필터는 밝기가 바뀌는 곳을 찾을 뿐, 무엇의 테두리인지는 모릅니다.', run: () => { w = FILTERS.v.k; sel = 5; use('cat'); } }
	]}
	data={PHOTO_SOURCE}
>
	{#snippet intro()}
		<p>컴퓨터에게 사진은 칸마다 밝기(검정 0, 흰색 100)를 적은 숫자 표입니다. 3×3칸짜리 창을 대고, 창 안의 밝기에 숫자 아홉 개를 곱해 더해 봅니다. 이 아홉 개가 필터입니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lab">
			<div class="in">
				<p class="cap">사진 <span>창을 끌어 보세요</span></p>
				<div class="pane" {...pane}>
					<Pixels data={view} w={N} h={N} mode="gray" label="{SHOTS[pick].name} 사진" frame={false} />
					<svg viewBox="0 0 {N} {N}" role="img" aria-label="사진 위의 3×3 창">
						<g {@attach openSvg} class="win" role="slider" tabindex="0" aria-label="3×3 창" aria-valuenow={c} aria-valuemin={1} aria-valuemax={M} aria-valuetext="{r + 1}번째 줄, {c + 1}번째 칸" onkeydown={key}>
							<rect class="halo" x={c - 1.3} y={r - 1.3} width="3.6" height="3.6" /><rect class="edge" x={c - 1.3} y={r - 1.3} width="3.6" height="3.6" />
						</g>
					</svg>
				</div>
				<div class="thumbs" role="group" aria-label="사진 고르기">
					{#each KEYS as k (k)}
						<button type="button" class={{ on: pick === k }} aria-pressed={pick === k} aria-label={SHOTS[k].name} title={SHOTS[k].name} onclick={() => use(k)}><Pixels data={Float32Array.from(photos[k], (v) => v / 100)} w={N} h={N} mode="gray" label="" frame={false} /></button>
					{/each}
				</div>
			</div>

			<div class="mid">
				<div>
					<p class="cap">창 아래 밝기</p>
					<div class="nine lens" role="img" aria-label="창 아래 밝기 {nine.join(', ')}">
						{#each nine as v, i (i)}<span style:background="rgb({v * 2.55} {v * 2.55} {v * 2.55})" style:color={v > 46 ? 'black' : 'white'}>{v}</span>{/each}
					</div>
				</div>
				<b class="op" aria-hidden="true">×</b>
				<div>
					<p class="cap">필터 <span>칸을 골라 아래 막대로</span></p>
					<div class="nine" role="group" aria-label="필터의 아홉 숫자">
						{#each w as v, i (i)}
							<button type="button" class={{ on: sel === i }} aria-pressed={sel === i} aria-label="{WHERE[i]} 칸 {v}" style:background="color-mix(in srgb, var(--{v < 0 ? 'err' : 'model'}) {Math.min(40, Math.abs(v) * 14)}%, var(--paper))"
								onclick={() => (sel = i)} onkeydown={(e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); sel = i; set(v + d); } }}>{int(v)}</button>
						{/each}
					</div>
				</div>
				<p class="sum"><span>곱해서 모두 더하면</span> <b class="num">{int(y)}</b></p>
			</div>

			<div class="out">
				<p class="cap">결과 {#if S > 1}<span>합 {josa(String(S), '으로')} 나눈 밝기</span>{/if}</p>
				<div class="pane" {...pane}>
					<Pixels data={seen} w={N} h={N} mode={gray ? 'gray' : 'div'} label="필터가 훑고 지나간 결과 그림" frame={false} />
					<svg viewBox="0 0 {N} {N}" aria-hidden="true">
						<path class="ring" fill-rule="evenodd" d="M0 0H{N}V{N}H0ZM1 1V{N - 1}H{N - 1}V1Z" />
						{#if filled < ALL}<path class="todo" d="M{fc} {fr}H{N - 0.8}V{N - 0.8}H0.8V{fr + 1}H{fc}Z" />{/if}
						<rect class="halo" x={c - 0.6} y={r - 0.6} width="2.2" height="2.2" /><rect class="edge" x={c - 0.6} y={r - 0.6} width="2.2" height="2.2" />
					</svg>
				</div>
			</div>

			<p class="line num" aria-label="계산식"><span>{#each [0, 1, 2] as i (i)}{i ? ' + ' : ''}{sign(w[i])}×{nine[i]}{/each}</span> <span>{#each [3, 4, 5] as i (i)}{' + '}{sign(w[i])}×{nine[i]}{/each}</span> <span>{#each [6, 7, 8] as i (i)}{' + '}{sign(w[i])}×{nine[i]}{/each}</span> <span>= <b>{int(y)}</b></span></p>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="훑기" step="한 칸" />
		<Slider label="필터의 {WHERE[sel]} 칸" bind:value={() => w[sel], set} min={-5} max={5} f={int} />
		<Choice label="만들어 둔 필터" value={kind} options={[...(Object.keys(FILTERS) as FilterKey[]).map((k) => ({ value: k as FilterKey | 'own', label: FILTERS[k].name }))]} onchange={(k) => { if (k !== 'own') w = FILTERS[k].k; }} />
	{/snippet}

	{#snippet now()}
		{#if filled < ALL}
			<p>전체 {int(ALL)}칸 가운데 <b class="num">{int(filled)}칸</b>을 계산했습니다. 창은 {r + 1}번째 줄을 지나고 있습니다.</p>
			<p>어느 자리에서나 같은 숫자 아홉 개를 곱합니다.</p>
		{:else}
			{#if kind === 'v' || kind === 'h'}
				{#if Math.abs(y) <= 20}
					<p>창의 {sides.a}(평균 {int(sides.p)})과 {sides.b}(평균 {int(sides.q)})의 밝기가 비슷합니다. 그래서 결과도 0에 가까운 <b class="num">{int(y)}</b>입니다.</p>
				{:else}
					<p>창의 {sides.a}은 평균 {int(sides.p)}, {sides.b}은 평균 {int(sides.q)}입니다. {y > 0 ? sides.b : sides.a}이 더 밝아서 결과가 0보다 {y > 0 ? '큰' : '작은'} <b class="num">{josa(int(y), '이')}</b> 되었습니다.</p>
				{/if}
				<p>필터의 숫자를 모두 더하면 0입니다. 창 안이 고르면 결과도 0이 됩니다.</p>
			{:else if kind === 'blur'}
				<p>창 안의 밝기를 모두 더해 <b class="num">{int(y)}</b>, 이것을 9로 나눈 평균은 {int(y / 9)}입니다. 결과 그림의 한 점은 창 안 아홉 칸의 평균입니다.</p>
			{:else if kind === 'sharp'}
				<p>가운데 칸의 밝기 {nine[4]}에 5를 곱하고 위, 아래, 양옆의 밝기를 뺐더니 <b class="num">{josa(int(y), '이')}</b> 되었습니다. {y > nine[4] ? '둘레보다 밝은 칸이라 더 밝아졌습니다.' : y < nine[4] ? '둘레보다 어두운 칸이라 더 어두워졌습니다.' : '둘레와 밝기가 같아 그대로입니다.'}</p>
			{:else}
				<p>직접 고친 필터입니다. 창이 놓인 곳의 결과는 <b class="num">{int(y)}</b>입니다.</p>
				<p>아홉 숫자의 합은 <b class="num">{int(S)}</b>입니다. {S === 0 ? '창 안이 고르면 결과도 0이 됩니다.' : S > 0 ? '고른 곳에도 사진의 밝기가 남습니다.' : '고른 곳이 모두 0보다 작아져 자홍색으로 물듭니다.'}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>창을 사진의 왼쪽 위에 놓습니다. 창 아래 밝기 아홉 개에 필터의 숫자 아홉 개를 같은 자리끼리 곱해 모두 더하고, 그 값을 창 한가운데 자리에 적습니다. 창을 한 칸 옮겨 같은 일을 되풀이하면 결과도 한 장의 그림이 됩니다. 이 계산을 합성곱이라고 합니다. 맨 가장자리 한 줄에는 창의 한가운데가 닿지 않아 결과 그림에서 비워 둡니다.</p>
		<p>‘세로 테두리’ 필터는 왼쪽 칸이 음수, 오른쪽 칸이 양수입니다. 왼쪽과 오른쪽의 밝기가 같으면 서로 지워 0이 되고, 다르면 그 차이만 남습니다. 숫자의 줄과 칸을 맞바꾸면 위와 아래를 견주는 ‘가로 테두리’ 필터가 됩니다. 계산하는 방법은 그대로이고 숫자만 다릅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{y}=\sum_{i=1}^{9}\hand{w_i}\,x_i=\model{\live{y}{0}}`} live={{ y: int(y) }} say="결과 y는 필터의 숫자 w와 창 아래의 밝기 x를 같은 자리끼리 곱해서 아홉 개를 모두 더한 값">
			<Letter t={itex`x`} />는 창 아래의 밝기, <Letter t={itex`w`} />는 <span class="k-hand">필터의 숫자</span>입니다. 왼쪽 위부터 1번, 오른쪽 아래가 9번입니다. 같은 번호끼리 곱해서 모두 더하면 결과 그림의 <span class="k-model">한 점</span>이 나옵니다.
		</Formula>
		<Formula html={tex`x_1=\cdots=x_9=b\ \ \Rightarrow\ \ \model{y}=b\,(\hand{w_1+\cdots+w_9})=b\times\hand{\live{S}{0}}`} live={{ S: S < 0 ? `(${int(S)})` : int(S) }} say="아홉 밝기가 모두 b로 같으면 y는 b 곱하기 필터 숫자의 합">
			하늘처럼 고른 곳에서는 아홉 밝기가 모두 같은 값 <Letter t={itex`b`} />입니다. <Letter t={itex`b`} />를 묶어 내면 필터 숫자의 <span class="k-hand">합</span>만 남습니다. 합이 0이면 하늘이 밝든 어둡든 결과는 0입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="창이 놓인 가로줄의 밝기" height={170} x={[1, N]} y={[0, 100]} ylabel="사진 {r + 1}번째 줄의 밝기" xlabel="왼쪽에서 몇 번째 칸 (세로 점선은 창의 자리)" vline={{ at: c + 1, text: '' }} series={[{ name: '밝기', data: rowX, tone: 'ink' }]} />
		<Chart label="같은 줄의 결과" height={180} x={[1, N]} ylabel="같은 줄의 결과" xlabel="왼쪽에서 몇 번째 칸 (세로 점선은 창의 자리)" vline={{ at: c + 1, text: '' }} hline={{ at: 0, text: '' }} series={[{ name: '결과', data: rowY, tone: 'model' }]} />
	{/snippet}

	{#snippet limit()}
		<p>3×3 창은 이웃한 아홉 칸만 봅니다. 눈인지 바퀴인지처럼 더 큰 모양은 창 하나로 알 수 없습니다. 그림자나 털 무늬처럼 물건의 테두리가 아닌 곳도 밝기만 바뀌면 찾아냅니다.</p>
		<p>여기서는 필터의 숫자를 사람이 정했습니다. CNN은 답을 맞히는 연습을 하면서 이 숫자를 스스로 찾습니다. 한편 수학에서 말하는 합성곱은 필터를 위아래, 좌우로 뒤집어 곱합니다. 신경망에서는 뒤집지 않고 이 쪽처럼 계산하면서 같은 이름으로 부릅니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1968년 스탠퍼드 인공지능 연구소의 소벨과 펠드먼이 연구소 발표에서 3×3 크기의 필터를 소개했습니다. 이 쪽의 ‘세로 테두리’와 ‘가로 테두리’가 그 필터입니다. 테두리를 계산으로 찾는 방법은 1963년 로버츠의 MIT 박사 논문에 먼저 나왔는데, 소벨과 펠드먼은 그보다 방향에 덜 치우치게 밝기 변화를 재려고 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.lab { display: grid; grid-template-columns: minmax(0, 1fr) 174px minmax(0, 1fr); gap: 12px 24px; align-items: start; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; font-size: 15px; line-height: 1.4; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.pane { position: relative; touch-action: none; cursor: crosshair; outline: 1px solid var(--rule2); user-select: none; -webkit-user-select: none; }
	.pane svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.pane rect, .pane path { vector-effect: non-scaling-stroke; }
	.halo { fill: none; stroke: var(--paper); stroke-width: 6px; }
	.edge { fill: none; stroke: var(--hand); stroke-width: 3px; }
	.win { outline: none; cursor: grab; }
	.win:focus-visible .edge { stroke-width: 5px; }
	.ring { fill: var(--paper2); }
	.todo { fill: var(--paper2); }
	.thumbs { display: grid; grid-template-columns: repeat(4, 48px); gap: 8px; margin-top: 10px; }
	.thumbs button { padding: 0; border: 0; background: none; cursor: pointer; outline: 1px solid var(--rule2); aspect-ratio: 1; }
	.thumbs button:hover { outline-color: var(--ink); }
	.thumbs .on, .thumbs .on:hover { outline: 3px solid var(--hand); }
	.thumbs button:focus-visible { outline: 3px solid var(--hand); outline-offset: 3px; }
	.mid { display: grid; justify-items: center; }
	.mid > div { width: 100%; }
	.nine { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; }
	.nine > * { display: grid; place-items: center; height: 44px; font-size: 17px; font-weight: 600; line-height: 1; font-variant-numeric: tabular-nums; }
	.nine button { padding: 0; border: 1px solid var(--rule2); border-radius: 0; color: var(--ink); cursor: pointer; }
	.nine button:hover { border-color: var(--hand); }
	.nine .on { box-shadow: inset 0 0 0 2.5px var(--hand); border-color: var(--hand); }
	.lens { gap: 0; outline: 3px solid var(--hand); }
	.op { font-size: 22px; line-height: 1; margin: 8px 0 2px; color: var(--ink2); }
	.sum { margin: 10px 0 0; text-align: center; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.sum b { display: block; font-size: 30px; line-height: 1.2; color: var(--model-ink); }
	.line { grid-column: 1 / -1; margin: 2px 0 0; font-size: 15px; line-height: 1.7; color: var(--ink2); text-align: center; }
	.line span { white-space: nowrap; }
	.line b { color: var(--model-ink); }
	@media (max-width: 640px) {
		.lab { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
		.in { order: 1; } .out { order: 2; } .mid { order: 3; grid-column: 1 / -1; grid-template-columns: minmax(0, 1fr) 14px minmax(0, 1fr); column-gap: 8px; align-items: center; }
		.line { order: 4; text-align: left; font-size: 14px; }
		.thumbs { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
		.nine > * { height: 40px; }
		.op { margin: 22px 0 0; font-size: 18px; }
		.sum { display: none; }
		.cap { font-size: 14px; min-height: 20px; } .cap span { font-size: 12px; }
	}
</style>
