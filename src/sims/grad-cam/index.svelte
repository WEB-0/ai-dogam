<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Choice, Toggle, Plot, Formula, M, Runner, alpha, clamp, mark, rgba, text, theme, tex, itex, fmt, int, pct, josa } from '#kit';
	import { gradCam } from '../../worlds/scene/explain.ts';
	import { loadScene, type SceneModel } from '../../worlds/scene/model.ts';
	import { CLASSES, CLASS_KO, SCENE_SOURCE } from '../../worlds/scene/scene.ts';
	import { blend, CARD, CELLS, cover, fullest, peak, SHEETS, stretch, under, W, type At } from './algo.ts';
	import { PICTURES, scene, type Pic } from './pictures.ts';
	import { RATES, type Rate } from './rates.ts';

	const NAME = CLASSES.map((c) => CLASS_KO[c]), BALL = 1, DOG = 2, BAG = 3;
	/** 화면에 보이는 특징 지도 여섯 장. 답 여섯 가지의 차례대로, 그 답의 무게가 큰 것을 골랐다. 무게 막대의 길이는 0.16 을 끝으로 삼는다 */
	const SHOWN = [22, 61, 50, 20, 43, 30], ALL = Array.from({ length: SHEETS }, (_, i) => i), SPAN = 0.16;
	/** 한 장씩 더하는 차례: 여섯 장, 나머지를 한꺼번에, 0 아래 버리기, 부드럽게 늘리기 */
	const SUM = SHOWN.length + 1, LAST = SUM + 2;
	const EDGE = W - CARD, START: At = [66, 67];
	/** 그래프에 찍을 가리개 자리 144곳 */
	const SPOTS: readonly At[] = Array.from({ length: 144 }, (_, i) => [Math.round(((i % 12) * EDGE) / 11), Math.round((Math.floor(i / 12) * EDGE) / 11)]);

	let pic = $state<Pic>('basket');
	let want = $state(DOG);
	let plain = $state(false); // 부드럽게 늘리지 않고 칸 그대로 보기
	let at = $state.raw<At>(START);
	let laid = $state(false); // 가리개를 그림에 내려놓았는가. 놓기 전에는 빈 테두리이다
	let model = $state.raw<SceneModel | null>(null);

	const run = new Runner({
		rate: 1.2,
		step() { return model ? run.count + 1 < LAST : undefined; },
		reset() { pic = 'basket'; want = DOG; plain = false; lift(); }
	});
	function rewind() { run.pause(); run.count = 0; run.done = false; }
	function lift() { at = START; laid = false; }
	function put(x: number, y: number) { at = [clamp(Math.round(x), 0, EDGE), clamp(Math.round(y), 0, EDGE)]; laid = true; }

	/* ---------- 모델의 답과 지도 ---------- */
	const sc = $derived(scene(pic));
	const what = $derived(PICTURES.find((p) => p.key === pic)!);
	const feat = $derived(model?.backbone(sc.img));
	const first = $derived(model && feat ? model.present(feat).probs : null);
	const ans = $derived(model && laid ? model.present(model.backbone(cover(sc.img, at))).probs : first);
	const cam = $derived(model && feat ? gradCam(model, feat, want) : null);
	const phase = $derived(run.count || LAST);
	const sum = $derived.by(() => {
		if (!feat || !cam) return null;
		const t = blend(feat, cam.weight, phase < SUM ? SHOWN.slice(0, phase) : ALL);
		return phase > SUM ? t.map((v) => Math.max(0, v)) : t;
	});
	const cells = $derived(sum && stretch(sum, false));
	const smooth = $derived(phase === LAST && !plain);
	const shade = $derived(sum && (smooth ? stretch(sum) : cells));
	const top = $derived(cam ? Math.max(...cam.map) : 1);
	const sheets = $derived(SHOWN.map((c) => { if (!feat) return null; const a = feat.f12.data.slice(c * CELLS, (c + 1) * CELLS), m = Math.max(...a) || 1; return stretch(a.map((v) => v / m), false); }));

	/* ---------- 가리개 ---------- */
	const full = $derived(cam && stretch(cam.map));
	const mass = $derived(full ? full.reduce((a, v) => a + v, 0) : 1);
	const load = $derived(full && under(full));
	const hid = $derived(load && laid ? load(at) / mass : 0);
	const dark = $derived(full ? fullest(full) : START);
	const onDark = $derived(laid && at[0] === dark[0] && at[1] === dark[1]);
	/** 가장 짙은 자리에 무엇이 있는가 */
	const over = $derived.by(() => {
		const q = full ? peak(full) : 0, x = q % W, y = Math.floor(q / W), id = sc.seg(W)[q] - 2;
		const gap = (b: readonly number[]) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3]));
		const near = id >= 0 ? id : CLASSES.indexOf([...sc.objects].sort((a, b) => gap(a.box) - gap(b.box))[0].cls);
		return near === BALL ? what.ball : NAME[near];
	});
	const has = $derived(CLASSES.map((c) => sc.objects.some((o) => o.cls === c)));

	let hold: At | null = null;
	const spot = (e: PointerEvent | MouseEvent, el: Element): At => { const b = el.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * W]; };
	function down(e: PointerEvent) {
		const el = e.currentTarget as HTMLElement, p = spot(e, el.parentElement!);
		el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus({ preventScroll: true });
		hold = [p[0] - at[0], p[1] - at[1]];
	}
	function move(e: PointerEvent) { if (hold) { const p = spot(e, (e.currentTarget as HTMLElement).parentElement!); put(p[0] - hold[0], p[1] - hold[1]); } }
	/** 끌지 않고 누르기만 해도 그 자리에 내려놓는다 */
	function up() { if (hold && !laid) put(...at); hold = null; }
	function key(e: KeyboardEvent) {
		const d = e.shiftKey ? 8 : 2, go: Record<string, At> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d], Enter: [0, 0], ' ': [0, 0] }, v = go[e.key];
		if (v) { e.preventDefault(); put(at[0] + v[0], at[1] + v[1]); }
	}

	/* ---------- 144자리를 모두 가려 보기 (그래프). 화면이 멈추지 않게 조금씩 한다 ---------- */
	const done = new Map<Pic, Float32Array[]>();
	let falls = $state.raw<Float32Array[] | null>(null);
	$effect(() => {
		const p = pic, m = model, img = sc.img, base = first, old = done.get(p);
		falls = old ?? null;
		if (!m || !base || old) return;
		const list: Float32Array[] = [];
		let timer = setTimeout(go, 500);
		function go() {
			for (let n = 0; n < 2 && list.length < SPOTS.length; n++) list.push(Float32Array.from(m!.present(m!.backbone(cover(img, SPOTS[list.length]))).probs, (v, k) => base![k] - v));
			if (list.length < SPOTS.length) timer = setTimeout(go, 16);
			else { done.set(p, list); falls = list; }
		}
		return () => clearTimeout(timer);
	});
	const points = $derived(falls && load ? falls.map((d, i): [number, number] => [(100 * load(SPOTS[i])) / mass, 100 * d[want]]) : []);
	const mine = $derived<[number, number] | null>(laid && first && ans ? [100 * hid, 100 * (first[want] - ans[want])] : null);
	const reach = $derived(Math.max(40, Math.ceil(Math.max(0, ...points.map((p) => p[0]), mine?.[0] ?? 0) / 10) * 10));

	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (model) f(); else wake.push(f); };
	const begin = (p: Pic, k: number) => { rewind(); pic = p; want = k; plain = false; lift(); };
	onMount(() => { loadScene(['present']).then((m) => { model = m; wake.forEach((f) => f()); wake = []; }); });

	/* ---------- 보이기 ---------- */
	const said = (v: number) => (v > 0.9995 ? '99.9% 이상' : v < 0.001 ? '0.1% 미만' : pct(v, v > 0.99 || v < 0.01 ? 1 : 0));
	const signed = (v: number) => (Math.abs(v) < 0.005 ? '0.00' : `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`);
	const tell = (a: number, b: number) => (Math.abs(a - b) < 0.03 ? `${josa(said(b), '으로')} 거의 그대로입니다` : `${said(a)}에서 ${josa(said(b), '으로')} ${b < a ? '떨어졌습니다' : '올라갔습니다'}`);
	const others = $derived(first && ans && laid ? NAME.map((n, k) => ({ n, k, a: first[k], b: ans[k] })).filter((q) => q.k !== want && q.a - q.b > 0.15) : []);
	/** 가장 짙은 칸의 값을 보이는 여섯 장의 몫과 나머지 장의 몫으로 나눈다. 소수 둘째 자리로 적은 두 숫자를 더해도 결과와 맞도록, 뒤의 것은 반올림한 값끼리 뺀다 */
	const parts = $derived.by(() => { if (!feat || !cam) return null; const q = cam.map.indexOf(top), two = (v: number) => Math.round(100 * v) / 100, a = two(blend(feat, cam.weight, SHOWN)[q]), c = two(blend(feat, cam.weight, ALL)[q]); return { a, b: c - a, c }; });
	/** 96×96 지도를 칠한다. 양수는 파랑, 음수는 자홍. ground 를 주면 흐린 그림을 밑에 깐다 */
	const paint = (map: Float32Array | null, most: number, ground?: Float32Array) => (el: HTMLCanvasElement) => {
		const g = el.getContext('2d')!, im = g.createImageData(W, W), d = im.data, plus = rgba(theme.c.model, 1), minus = rgba(theme.c.err, 1), paper = rgba(theme.c.paper, 1);
		for (let i = 0; i < W * W; i++) {
			const v = map ? map[i] / most : 0, a = Math.min(1, Math.abs(v)) * 0.88, c = v < 0 ? minus : plus;
			const l = ground ? 255 * (0.3 * ground[i * 3] + 0.59 * ground[i * 3 + 1] + 0.11 * ground[i * 3 + 2]) : 0;
			for (let j = 0; j < 3; j++) d[i * 4 + j] = ground ? (paper[j] * 0.58 + l * 0.42) * (1 - a) + c[j] * a : c[j];
			d[i * 4 + 3] = ground ? 255 : 255 * a;
		}
		g.putImageData(im, 0, 0);
	};
	const title = $derived(run.count === 0 || run.count === LAST ? '점수를 올린 자리' : run.count < SUM ? `지도 (${run.count}장까지 더함)` : run.count === SUM ? '지도 (64장을 모두 더함)' : '지도 (0보다 작은 칸을 버림)');
	const rate = (k: number) => pct(RATES[k].on / RATES[k].right), total = (n: keyof Rate) => RATES.reduce((a, q) => a + q[n], 0), mean = (n: keyof Rate) => pct(total(n) / total('right'));
</script>

{#snippet art()}{#each sc.shapes as s, i (i)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}{/snippet}

<Sim
	legend={[
		{ tone: 'model', text: '점수를 올린 자리와 무게', mark: 'area' },
		{ tone: 'err', text: '점수를 내린 자리와 무게', mark: 'area' },
		{ tone: 'hand', text: '내가 고른 답과 가리개', mark: 'ring' },
		{ tone: 'ink', text: '가리기 전의 답', mark: 'line' }
	]}
	predict={{
		ask: '이 그림에는 가방이 없는데 모델은 86%로 있다고 답했습니다. 왜 가방이라고 했는지 물으면 어디가 칠해질까요?',
		options: ['농구공', '사람의 손', '그림 전체가 고르게', '아무 데도 칠해지지 않는다'],
		answer: 0,
		because: '‘가방’의 점수를 가장 많이 올린 자리는 농구공입니다. ‘공’을 물어도 같은 자리가 칠해집니다. 틀린 답에도 맞은 답처럼 또렷한 자리가 나오므로, 지도만 보고는 답이 맞았는지 알 수 없습니다.',
		check: '모델의 답에서 ‘가방’을 눌러 보세요.'
	}}
	tries={[
		{ title: '강아지를 가리고 다시 묻기', look: '강아지가 있을 확률이 99.8%에서 4%로 떨어지고 나머지 답은 거의 그대로입니다. 가리개를 하늘이나 빈 땅으로 옮기면 넓이는 같은데도 강아지의 답이 되살아납니다.', run: ready(() => { begin('basket', DOG); put(...dark); }) },
		{ title: '‘가방’ 자리를 가리고 다시 묻기', look: '농구공을 가리자 ‘가방’이 86%에서 13%로, ‘공’도 92%에서 27%로 함께 떨어집니다. 모델은 농구공 하나를 보고 공도 있고 가방도 있다고 답했습니다.', run: ready(() => { begin('basket', BAG); put(...dark); }) },
		{ title: '농구공을 축구공으로 바꾸기', look: '공의 종류만 바꾸었는데 ‘가방’이 86%에서 22%로 내려가 ‘없다’가 됩니다. 칠해진 자리는 여전히 공입니다. 농구공의 무엇이 가방처럼 보였는지는 지도에 나오지 않아 이렇게 바꾸어 보아야 압니다.', run: ready(() => begin('soccer', BAG)) },
		{ title: '가장 짙은 곳이 빗나간 그림 보기', look: '진짜 가방이 있는 그림인데 지도는 축구공을 가장 짙게 칠했습니다. 공을 가렸는데 ‘가방’은 94%에서 98%로 도리어 올라갑니다. 가리개를 가방 위로 옮기면 13%로 떨어집니다. LIME처럼 직접 가려 보아야 드러나는 잘못입니다.', run: ready(() => { begin('bag', BAG); put(21, EDGE); }) }
	]}
	change={{ from: 'lime', text: 'LIME은 모델 밖에서 그림을 수백 번 가려 물었습니다. Grad-CAM은 그림을 한 번만 보여 주고 모델 안의 계산을 거꾸로 따라가 자리를 찾습니다. 대신 모델의 속을 열어 볼 수 있어야 하고, 특징 지도를 내는 합성곱 신경망에 맞춘 방법입니다.' }}
	data={SCENE_SOURCE}
	pre="모델의 가중치, 그림 500장에서 센 비율과 평균"
>
	{#snippet intro()}
		<p>모델은 이 그림에 여섯 가지가 모두 있다고 답했습니다. 그런데 가방은 없습니다. 모델의 계산을 거꾸로 따라가, 답마다 그림의 어느 자리가 그 점수를 올렸는지 칠해 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lay">
			<div class="pic">
				<h3>‘{NAME[want]}’ {title}</h3>
				<div class="view" style:--card="{(100 * CARD) / W}%">
					<svg class={{ faint: shade }} viewBox="0 0 96 96" role="img" aria-label="운동장 그림. {sc.objects.map((o) => (o.cls === 'ball' ? what.ball : CLASS_KO[o.cls])).join(', ')}">
						{@render art()}
					</svg>
					{#if laid}<div class="mask" style:left="{(100 * at[0]) / W}%" style:top="{(100 * at[1]) / W}%"></div>{/if}
					{#if shade}<div class={['heat', { hard: !smooth }]} role="img" aria-label="{NAME[want]} 점수의 지도. 가장 짙은 자리는 {over}"><canvas width={W} height={W} {@attach paint(shade, top)}></canvas></div>{/if}
					<div class="tap" role="presentation" onclick={(e) => { const p = spot(e, e.currentTarget); put(p[0] - CARD / 2, p[1] - CARD / 2); }}></div>
					<div class={['card', { laid }]} style:left="{(100 * at[0]) / W}%" style:top="{(100 * at[1]) / W}%" data-grab role="slider" tabindex="0" aria-label="가리개" aria-valuemin={0} aria-valuemax={EDGE} aria-valuenow={at[0]} aria-valuetext="왼쪽에서 {at[0]}, 위에서 {at[1]}{laid ? `, 지도의 ${pct(hid)}를 가림` : ', 아직 놓지 않음'}" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => (hold = null)} onkeydown={key}>
						{#if !laid}<span>가리개<br />끌어서 놓기</span>{/if}
					</div>
				</div>
				<div class="hint">
					<span>{laid ? `가리개 안에 지도의 ${pct(hid)}` : '가리개를 놓으면 다시 답합니다'}</span>
					<span class="do"><button type="button" onclick={() => put(...dark)} disabled={!cam || onDark}>파란 자리 덮기</button><button type="button" onclick={lift} disabled={!laid}>치우기</button></span>
				</div>
			</div>

			<div class="ans" role="radiogroup" aria-label="까닭을 물을 답">
				<div class="top"><h3>모델의 답</h3><p class="sub">누르면 그 점수를 올린 자리를 칠합니다.</p></div>
				<div class="list">
					{#each NAME as n, k (k)}
						{const v = $derived(ans?.[k])}
						<label>
							<input type="radio" name="grad-cam-want" value={k} bind:group={want} onchange={rewind} />
							<span class="nm">{n}{#if !has[k]}<small>그림에 없음</small>{/if}</span>
							<span class="bar"><i style:width="{100 * (v ?? 0)}%"></i>{#if first}<u style:left="{100 * first[k]}%"></u>{/if}</span>
							<span class="val"><b class="num">{v === undefined ? '–' : said(v)}</b><span class={{ bad: v !== undefined && v > 0.5 !== has[k] && !(laid && has[k]) }}>{v === undefined ? '' : v > 0.5 ? '있다' : '없다'}</span></span>
						</label>
					{/each}
				</div>
			</div>

			<div class="sheets">
				<p class="cap"><b>특징 지도 {SHEETS}장 가운데 {SHOWN.length}장과 ‘{NAME[want]}’에 대한 무게.</b> 다른 답을 물으면 지도는 그대로이고 무게만 바뀝니다.</p>
				<div class="row">
					<figure class="put"><svg viewBox="0 0 96 96" role="img" aria-label="모델에 넣은 원래 색의 그림">{@render art()}</svg><figcaption>모델에 넣은 그림</figcaption></figure>
					<span class="to" aria-hidden="true">→</span>
					{#each SHOWN as c, i (c)}
						{const w = $derived(cam?.weight[c] ?? 0)}
						<figure class={{ on: run.count === i + 1, wait: run.count > 0 && run.count <= i }}>
							<div class="hard" role="img" aria-label="{i + 1}째 특징 지도"><canvas width={W} height={W} {@attach paint(sheets[i], 1, sc.img)}></canvas></div>
							<figcaption><span class="w"><i class={{ minus: w < 0 }} style:width="{Math.min(50, (50 * Math.abs(w)) / SPAN)}%"></i></span><b class="num">{cam ? signed(w) : '–'}</b></figcaption>
						</figure>
					{/each}
					<p class={['rest', { on: run.count === SUM, wait: run.count > 0 && run.count < SUM }]}>나머지<br />{SHEETS - SHOWN.length}장도<br />더하면 →</p>
					<figure class={['sum', { on: run.count > SUM }]}>
						<div class="hard" role="img" aria-label="무게를 곱해 더한 12×12칸 지도"><canvas width={W} height={W} {@attach paint(cells, top, sc.img)}></canvas></div>
						<figcaption>{run.count && run.count < SUM ? run.count : SHEETS}장을 더한 지도</figcaption>
					</figure>
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 더하기" step="한 장 더" always />
		<Choice label="그림" bind:value={pic} options={PICTURES.map((p) => ({ value: p.key, label: p.name }))} onchange={rewind} />
		<Toggle label="칸 보기" bind:checked={plain} />
	{/snippet}

	{#snippet now()}
		{#if !first || !ans || !cam}
			<p>모델을 불러오고 있습니다.</p>
		{:else if run.count && run.count < SUM}
			{const w = $derived(cam.weight[SHOWN[run.count - 1]])}
			<p>특징 지도 <b class="num">{run.count}</b>장을 더했습니다. 방금 더한 지도에 곱한 무게는 <b class="num">{signed(w)}</b>입니다.</p>
			<p>{Math.abs(w) < 0.03 ? '무게가 0에 가까워 그림이 거의 바뀌지 않습니다.' : w > 0 ? '무게가 0보다 커서 이 지도가 켜진 칸이 파란색으로 짙어집니다.' : '무게가 0보다 작아서 이 지도가 켜진 칸이 자홍색으로 기웁니다.'}</p>
		{:else if run.count === SUM}
			<p>나머지 {SHEETS - SHOWN.length}장까지 모두 더했습니다. 자홍색 칸은 더한 값이 0보다 작아서 ‘{NAME[want]}’ 점수를 내린 자리입니다.</p>
		{:else if run.count === SUM + 1}
			<p>점수를 올린 자리만 보려고 0보다 작은 칸을 버렸습니다. 다음에는 칸 사이를 부드럽게 이어 그림에 얹습니다.</p>
		{:else if laid}
			<p>가리개를 놓은 자리에 지도의 <b class="num">{pct(hid)}</b>가 들어 있습니다. {josa(NAME[want], '이')} 있을 확률은 <b>{tell(first[want], ans[want])}</b>.</p>
			{#if others.length}<p>함께 떨어진 답: {others.map((q) => `${q.n} ${said(q.a)} → ${said(q.b)}`).join(', ')}</p>{:else}<p>나머지 답 가운데 15%포인트 넘게 떨어진 것은 없습니다.</p>{/if}
		{:else}
			<p>{josa(NAME[want], '이')} 있을 확률은 <b class="num">{said(first[want])}</b>입니다. 점수를 가장 많이 올린 자리는 <b>{over}</b>입니다.</p>
			{#if !has[want] && first[want] > 0.5}<p>그림에 없는 것을 있다고 했으니 틀린 답입니다.</p>
			{:else if first[want] <= 0.5}<p>없다고 답했는데도 짙은 자리가 나옵니다. 가장 큰 칸을 언제나 가장 짙게 칠하기 때문입니다. 그 칸의 값은 {fmt(top)}로, 농구공이 있던 그림의 0.52보다 작습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델은 그림을 12×12칸짜리 <b>특징 지도</b> 64장으로 바꾼 다음 답을 냅니다. 지도 한 장에는 어떤 무늬가 어느 칸에 뚜렷한지가 적혀 있고, 여섯 가지 답이 이 지도들을 함께 씁니다.</p>
		<p>‘왜 강아지인가’를 물으면 지도 한 장의 칸 값을 조금 올릴 때 강아지의 점수가 얼마나 오르는지 계산합니다. 이것을 144칸에 걸쳐 평균한 값이 그 지도의 <b>무게</b>입니다. 지도마다 무게를 곱해 모두 더하고 0보다 작은 칸은 버립니다.</p>
		<p>남은 12×12칸을 그림 크기로 부드럽게 늘려 얹습니다. 그래서 칠해진 자리는 물건의 윤곽을 따라가지 않고 둘레로 번집니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\alpha_k}=\frac{1}{144}\sum_{i=1}^{144}\frac{\partial\,y}{\partial A_{k,i}}`} say="특징 지도 k의 무게는, 칸마다 값을 조금 올렸을 때 점수가 오르는 빠르기를 144칸에 걸쳐 평균한 값">
			<M t={itex`y`} />는 물어본 것의 점수입니다. 점수가 높을수록 확률이 100%에 가까워집니다. <M t={itex`A_{k,i}`} />는 <M t={itex`k`} />번째 특징 지도의 <M t={itex`i`} />번째 칸에 적힌 값이고, 분수는 그 값을 조금 올렸을 때 점수가 오르는 빠르기(기울기)입니다. 무게 <M t={itex`\model{\alpha_k}`} />가 0보다 크면 그 지도의 무늬가 답을 거들었다는 뜻입니다.
		</Formula>
		<Formula html={tex`L_i=\max\Bigl(0,\ \sum_{k=1}^{64}\model{\alpha_k}\,A_{k,i}\Bigr)=\live{a}{\text{–}}+\live{b}{\text{–}}=\model{\live{c}{\text{–}}}`} live={{ a: parts ? fmt(parts.a) : '–', b: parts ? (parts.b < 0 ? `(${fmt(parts.b)})` : fmt(parts.b)) : '–', c: parts ? fmt(parts.c) : '–' }} say="지도의 칸 i 는, 특징 지도 64장의 같은 칸에 무게를 곱해 모두 더한 값. 0보다 작으면 0으로 한다">
			지금 가장 짙은 칸 하나를 계산한 것입니다. 앞의 숫자는 화면에 보이는 {SHOWN.length}장에서, 뒤의 숫자는 나머지 {SHEETS - SHOWN.length}장에서 왔습니다. 이 칸을 가장 짙게 칠하고 나머지 칸은 이 값에 견주어 칠합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0, reach]} y={[-30, 100]} aspect={1.4} maxHeight={320} label="가리개를 144자리에 놓아 본 결과. 가로는 가려진 지도의 비율, 세로는 떨어진 확률" xlabel="가리개 안에 든 지도 (%)" ylabel="떨어진 확률 (%포인트)" draw={(g, s) => {
			g.strokeStyle = s.c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke();
			if (!points.length) text(g, '144자리를 가려 보는 중입니다', (s.l + s.r) / 2, (s.t + s.b) / 2, s.c.ink2, { size: 14, align: 'center' });
			for (const p of points) mark(g, s.x(p[0]), s.y(clamp(p[1], -30, 100)), 4, alpha(s.c.model, 0.6), s.c.paper);
			if (mine) mark(g, s.x(mine[0]), s.y(clamp(mine[1], -30, 100)), 7, s.c.hand, s.c.paper);
		}} />
		<p class="under">가리개를 144자리에 하나씩 놓아 본 결과입니다. 지도가 많이 든 자리일수록 ‘{NAME[want]}’의 확률이 크게 떨어지면 점들이 오른쪽 위로 모입니다. 주황색 점은 지금 내가 놓은 자리입니다.</p>
		<p class="under">처음 보는 그림 500장에서 ‘있다’고 맞힌 답 {int(total('right'))}개를 모두 이렇게 가려 보았습니다. 지도가 가장 많이 든 자리를 가리면 확률이 평균 {mean('before')}에서 {josa(mean('dark'), '으로')} 떨어지고, 아무 데나 가리면 {josa(mean('any'), '으로')} 떨어집니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>지도는 어디를 보았는지만 알려 줍니다. 그 자리의 색을 보았는지 무늬를 보았는지는 나오지 않습니다. 물건 위가 칠해져도 모델이 그 물건을 제대로 알아보았다는 뜻은 아닙니다. 칸이 거칠어 작은 물건은 바로 옆이 칠해지기도 하고, 엉뚱한 물건이 가장 짙을 때도 있습니다. 처음 보는 그림 500장에서 ‘있다’고 맞힌 답 가운데 가장 짙은 곳이 그 물건 위에 있던 비율은 사람이 {rate(0)}, 강아지가 {rate(DOG)}, 작은 공이 {rate(BALL)}였습니다.</p>
		<p>무게는 칸의 값을 아주 조금 바꿀 때를 계산한 것이라, 통째로 가렸을 때와 어긋나기도 합니다. 이 모델은 직접 그린 납작한 그림만 배웠고, 화면의 그림 세 장은 이런 일이 또렷이 보이는 것으로 골랐습니다. 지도는 이 모델이 어떻게 계산했는지를 보일 뿐, 세상의 까닭을 말하지 않습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2016년 10월 셀바라주와 동료들이 발표했습니다. 앞서 나온 CAM은 일부 구조의 합성곱 신경망에만 쓸 수 있었습니다. Grad-CAM은 무게를 기울기로 구해서, 다시 학습시키지 않고도 여러 합성곱 신경망에 쓸 수 있게 넓혔습니다.</p>
	{/snippet}
</Sim>

<style>
	.lay { display: grid; grid-template-columns: minmax(0, 380px) minmax(0, 1fr); gap: 12px 28px; }
	.sheets { grid-column: 1 / -1; }
	h3 { margin: 0 0 6px; font-family: var(--sans); font-size: 17px; font-weight: 650; line-height: 1.35; }
	.view { position: relative; aspect-ratio: 1; overflow: hidden; }
	.view svg, .heat, .tap { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
	.faint { opacity: 0.5; filter: grayscale(1); }
	canvas { display: block; width: 100%; height: auto; }
	.hard canvas { image-rendering: pixelated; }
	.tap { cursor: pointer; touch-action: manipulation; }
	.card { position: absolute; display: grid; place-items: center; box-sizing: border-box; border: 2.5px dashed var(--hand); cursor: grab; touch-action: none; font-size: 13px; font-weight: 600; line-height: 1.4; text-align: center; color: var(--hand-ink); background: color-mix(in srgb, var(--paper) 72%, transparent); }
	.card.laid { border-style: solid; background: transparent; }
	.mask, .card { width: var(--card); height: var(--card); }
	.mask { position: absolute; background: rgb(75% 75% 75%); }
	.heat { pointer-events: none; }
	.card:active { cursor: grabbing; }
	.card:focus-visible { outline: 3px solid var(--hand); outline-offset: 2px; }
	.hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin-top: 8px; font-size: 14px; color: var(--ink2); }
	.do { display: flex; gap: 6px; }
	.hint button { min-height: 36px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; font-weight: 550; cursor: pointer; }
	.hint button:disabled { color: var(--ink3); cursor: default; }
	.sub { margin: 0 0 10px; font-size: 14px; line-height: 1.45; color: var(--ink2); }
	.list { display: grid; gap: 7px; }
	label { position: relative; display: grid; grid-template-columns: 74px minmax(0, 1fr) 84px; align-items: center; gap: 10px; min-height: 54px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; cursor: pointer; }
	label:has(input:checked) { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); }
	label:has(input:focus-visible) { outline: 2px solid var(--hand); outline-offset: 2px; }
	@media (hover: hover) { label:hover { border-color: var(--ink3); } label:has(input:checked):hover { border-color: var(--hand); } }
	input { position: absolute; opacity: 0; pointer-events: none; }
	.nm { font-size: 16px; font-weight: 600; line-height: 1.3; }
	.nm small { display: block; font-size: 12px; font-weight: 500; color: var(--ink2); white-space: nowrap; }
	.bar { position: relative; height: 10px; background: var(--rule); }
	.bar i { display: block; height: 100%; background: var(--model); }
	.bar u { position: absolute; top: -4px; bottom: -4px; width: 2px; margin-left: -2px; background: var(--ink); }
	.val { display: grid; justify-items: end; font-size: 15px; line-height: 1.3; white-space: nowrap; }
	.val span { font-size: 13px; color: var(--ink2); }
	.val .bad { font-weight: 650; color: var(--err-ink); }
	.cap { margin: 0 0 8px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.cap b { color: var(--ink); font-weight: 600; }
	.row { display: grid; grid-template-columns: minmax(0, 1.25fr) 14px repeat(6, minmax(0, 1fr)) 56px minmax(0, 1.25fr); gap: 8px; align-items: start; }
	figure { margin: 0; }
	.put svg { display: block; width: 100%; height: auto; }
	.to { margin-top: 34px; font-size: 14px; line-height: 1; color: var(--ink2); }
	figcaption { margin-top: 5px; font-size: 13px; line-height: 1.35; text-align: center; color: var(--ink2); }
	figcaption .num { font-weight: 600; color: var(--ink); }
	.w { position: relative; display: block; height: 7px; margin-bottom: 2px; background: linear-gradient(var(--ink3), var(--ink3)) center / 1px 100% no-repeat var(--rule); }
	.w i { position: absolute; top: 0; bottom: 0; left: 50%; background: var(--model); }
	.w .minus { left: auto; right: 50%; background: var(--err); }
	.on canvas { outline: 2.5px solid var(--ink); outline-offset: -1px; }
	.wait canvas { opacity: 0.35; }
	.wait, .wait .num { color: var(--ink3); }
	.rest { margin: 20px 0 0; font-size: 13px; line-height: 1.4; text-align: center; color: var(--ink2); }
	.rest.on { font-weight: 650; color: var(--ink); }
	.under { margin: 8px 0 0; font-size: 14px; line-height: 1.55; color: var(--ink2); }
	@media (max-width: 719px) {
		.lay { grid-template-columns: minmax(0, 1fr); gap: 12px; }
		.pic { max-width: 360px; width: 100%; margin: 0 auto; }
		.view { max-width: 300px; margin: 0 auto; } /* 첫 화면에서 조작부가 공까지 가리지 않게 */
		.top { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; } .top h3, .sub { margin: 0; } .sub { font-size: 13px; }
		.list { grid-template-columns: 1fr 1fr; }
		label { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 6px; min-height: 54px; padding: 4px 10px; }
		label .bar { grid-column: 1 / -1; grid-row: 2; }
		.val { display: flex; align-items: baseline; gap: 4px; font-size: 14px; }
		.nm { font-size: 15px; white-space: nowrap; } .nm small { display: inline; margin-left: 4px; font-size: 11px; }
		.row { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 8px; }
		.to, .rest { display: none; }
	}
</style>
