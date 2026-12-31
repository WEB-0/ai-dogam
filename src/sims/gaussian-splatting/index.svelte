<script lang="ts">
	import { Sim, Player, Slider, Choice, Formula, M, Runner, tex, itex, fmt, int, rng } from '#kit';
	import type { Packed } from '#kit/nn.ts';
	import { orbit, type Pose } from '../../worlds/space/camera';
	import { differ } from '../../worlds/space/compare';
	import { open, type Net } from '../../worlds/space/net';
	import { off, spots } from '../../worlds/space/photos';
	import { CM, photo, SPACE_SOURCE } from '../../worlds/space/scene';
	import Picture from '../../worlds/space/Picture.svelte';
	import View from '../../worlds/space/View.svelte';
	import { album, clock, COUNTS, develop, easel, shot, slowly, type Count, type Films, type Slow } from './algo';
	import { Fit, scatter } from './fit';
	import { blobs } from './sets';
	import { exp, flat, flatten, MH, MW, NUMS, pile } from './splat';
	import Strip from './Strip.svelte';

	const START: Pose = { az: 330, el: 25 }, FIRST = { x: 0.48, y: 0.36 };
	let n = $state<Count>(100), films = $state<Films>(32), size = $state(100), part = $state(100);
	let pose = $state.raw<Pose>(START), pick = $state.raw<{ x: number; y: number } | null>(FIRST);

	/* 처음부터 학습. 흩어진 덩어리가 모이는 처음은 천천히, 그 뒤는 빠르게 보여 준다. 느린 컴퓨터에서는 화면이 끊기지 않을 만큼만 한다. 다 마치면 같은 단추로 다시 처음부터 할 수 있다 */
	const LESSON = 1000;
	let fit = $state.raw<Fit | null>(null), pace = 3;
	const run = new Runner({
		rate: 12,
		step() {
			if (!fit || fit.at >= LESSON) { const r = rng(1); fit = new Fit(scatter(n, r), album(films), r); brush.pause(); size = part = 100; }
			const t = performance.now(), f = fit;
			f.step();
			pace += 0.15 * (performance.now() - t - pace);
			run.rate = Math.min(12 + f.at / 2, 130, 600 / Math.max(0.1, pace));
			return f.at < LESSON;
		},
		reset() { brush.pause(); fit = null; n = 100; films = 32; size = part = 100; pose = START; pick = FIRST; }
	});
	const rest = () => { run.pause(); run.count = 0; run.done = false; };
	$effect(() => { if (run.done) rest(); });
	/** 학습하던 것을 치우고 미리 배운 덩어리로 돌아간다 */
	function drop() { rest(); fit = null; }
	/** 먼 것부터 덮어 그리는 차례를 천천히 보인다 */
	const brush = new Runner({ rate: 40, step() { part = Math.min(100, part + 0.5); return part < 100; }, reset() { part = 0; } });

	/** 지금 그리는 덩어리들. 학습하는 동안에는 숫자가 그 자리에서 바뀐다 */
	const now14 = $derived(fit ? fit.b : blobs(films, n));
	const upto = $derived(Math.round((n * part) / 100));
	const lesson = $derived.by(() => { void run.count; return fit ? { at: fit.at, which: fit.which + 1, over: fit.at >= LESSON } : null; });
	const stand = easel();
	const paint = $derived.by(() => { void run.count; return stand(now14, size / 100, upto); });

	/* 고른 점을 덮은 덩어리들과, 색을 가장 많이 낸 하나. 학습하는 동안에는 보던 덩어리가 크게 밀리지 않으면 계속 그것을 보인다. 그래야 숫자가 바뀌는 것을 눈으로 좇을 수 있다 */
	const W = 400, H = 320, spare = flat(COUNTS[COUNTS.length - 1]);
	let held = -1;
	const look = $derived.by(() => {
		void run.count;
		const b = now14, cam = orbit(pose), f = flatten(b, cam, W, H, spare, size / 100), layers = pile(f, pick!.x, pick!.y, upto).filter((q) => q.a >= 0.01);
		const far = (i: number) => Math.hypot(b[NUMS * i] - cam.e[0], b[NUMS * i + 1] - cam.e[1], b[NUMS * i + 2] - cam.e[2]) * CM;
		const last = upto ? far(f.order[upto - 1]) : 0, best = layers.reduce<(typeof layers)[number] | null>((m, q) => (!m || q.part > m.part ? q : m), null);
		const same = run.playing ? layers.find((q) => q.i === held) : undefined, top = same && same.part > 0.6 * best!.part ? same : best;
		held = top?.i ?? -1;
		if (!top) return { layers, last, top, egg: null, nums: null };
		const i = top.i, A = f.A[i], B = f.B[i], D = f.D[i], mid = (A + D) / 2, gap = Math.sqrt(((A - D) / 2) ** 2 + B * B), r = (v: number) => Math.max(4, 1.6 * Math.sqrt(Math.max(0, v)));
		const v = b.subarray(NUMS * i, NUMS * (i + 1)), l = Math.hypot(v[6], v[7], v[8], v[9]);
		return {
			layers, last, top,
			egg: { x: f.x[i] + 0.5, y: f.y[i] + 0.5, a: r(mid + gap), b: r(mid - gap), turn: (Math.atan2(2 * B, A - D) * 90) / Math.PI },
			nums: { at: [...v.subarray(0, 3)].map((q) => fmt(q * CM, 1)), wide: [...v.subarray(3, 6)].map((q) => fmt((exp(q) * CM * size) / 10, 1)), way: [...v.subarray(6, 10)].map((q) => fmt(q / l)), color: [...v.subarray(10, 13)].map((q) => fmt(q)), css: `rgb(${[...v.subarray(10, 13)].map((q) => Math.round(q * 255)).join(' ')})`, o: fmt(f.o[i]) }
		};
	});

	/* 작은 그림들. 덩어리로 그린 것은 돌리는 동안에도 그때그때 다시 그린다 */
	let alive = $state(false), moving = $state(false);
	$effect(() => { alive = true; });
	$effect(() => { void pose; moving = true; const id = setTimeout(() => (moving = false), 220); return () => clearTimeout(id); });
	const real = $derived(!alive ? null : moving ? photo(pose, 50, 40, 1) : photo(pose, MW, MH, 2));
	const wrong = (d: Uint8ClampedArray | null | undefined) => (d && real && d.length === real.data.length ? Math.round(differ(d, real.data).share * 100) : null);
	const cells = COUNTS.map((k) => {
		const pic = $derived.by(() => { if (!alive) return null; if (fit && k === n) { void run.count; return shot(fit.b, pose); } return shot(blobs(films, k), pose); });
		const bad = $derived(wrong(pic?.data));
		return { k, get pic() { return pic; }, get bad() { return bad; } };
	});
	const bad = $derived(cells.find((c) => c.k === n)!.bad);

	/* 한 장 그리는 데 걸린 시간을 이 컴퓨터에서 잰다. 다른 일에 밀려 늦어진 것을 빼려고, 개수를 번갈아 가며 스무 번씩 짧게 재어 가장 빠른 것을 쓴다.
	   덩어리가 적은 그림이 더 오래 걸릴 수는 없으니, 많은 쪽이 더 빨리 끝났으면 적은 쪽도 그 시간으로 본다 */
	const ROUNDS = 20;
	let speed = $state.raw<Partial<Record<Count, number>>>({});
	$effect(() => {
		const f = films, best: Partial<Record<Count, number>> = {};
		let id: ReturnType<typeof setTimeout>, turn = 0;
		const work = () => {
			const k = COUNTS[turn++ % COUNTS.length], ms = clock(blobs(f, k));
			for (const q of COUNTS) if (q <= k) best[q] = Math.min(best[q] ?? Infinity, ms);
			if ([3, 8, ROUNDS].includes(turn / COUNTS.length)) speed = { ...best };
			if (turn < ROUNDS * COUNTS.length) id = setTimeout(work, 30);
		};
		id = setTimeout(work, 400);
		return () => clearTimeout(id);
	});
	/* NeRF 로도 같은 그림을 그린다. 화소마다 신경망에 물어야 해서 조금씩 나누어 한다. 학습하는 동안에는 쉰다 */
	let nets = $state.raw<Record<Films, Net> | null>(null), slow = $state.raw<Slow | null>(null);
	$effect(() => { import('../../worlds/space/nets.json').then((m) => { const p = m.default as unknown as Record<string, Packed>; nets = { 32: open(p[32]), 4: open(p[4]) }; }); });
	$effect(() => {
		const net = nets?.[films], at = pose;
		slow = null;
		if (!net || moving) return;
		const job = slowly(net, at);
		let id: ReturnType<typeof setTimeout>;
		const work = () => {
			if (run.playing || brush.playing) { id = setTimeout(work, 200); return; }
			let got: Slow | null = null;
			for (const t = performance.now(); performance.now() - t < 10; ) { const r = job.next(); if (r.done) break; got = r.value; }
			if (!got) return;
			slow = { ...got, data: got.data.slice() };
			id = setTimeout(work, 0);
		};
		id = setTimeout(work, 60);
		return () => clearTimeout(id);
	});
	const ready = $derived(slow?.rows === MH ? slow : null), badNet = $derived(wrong(ready?.data));
	/* 학습에 쓸 사진을 틈틈이 찍어 둔다 */
	$effect(() => { let id: ReturnType<typeof setTimeout>; const work = () => { if (develop()) id = setTimeout(work, 40); }; id = setTimeout(work, 2500); return () => clearTimeout(id); });

	/** 앞의 몇 자리만 남긴다 */
	const round = (v: number, digits: number) => { const k = 10 ** (Math.floor(Math.log10(v)) + 1 - digits); return Math.round(v / k) * k; };
	/** 1초에 그리는 장수 */
	function rate(ms: number | undefined) { if (!ms || !Number.isFinite(ms)) return '재는 중'; const q = round(1000 / ms, 2); return `초당 ${q >= 10 ? int(q) : fmt(q, 1)}장`; }
	/** NeRF 보다 몇 배 빠른지 */
	const faster = $derived.by(() => { const v = ready && speed[n] ? ready.ms / speed[n]! : 0; return v > 0 && Number.isFinite(v) ? round(v, 1) : null; });
	const near = $derived(Math.round(off(pose, spots(films))));
	const percent = (v: number) => Math.round(v * 100);
</script>

<Sim
	legend={[{ tone: 'hand', text: '고른 점', mark: 'ring' }, { tone: 'hand', text: '그 점의 색을 가장 많이 낸 덩어리', mark: 'line' }]}
	predict={{
		ask: '덩어리는 모두 가장자리가 흐릿합니다. 이런 것만 겹쳐서 창틀이나 지붕 모서리처럼 또렷한 선을 그릴 수 있을까요?',
		options: ['흐린 것을 겹치면 더 흐려질 뿐이다', '덩어리를 수천 개로 늘리면 또렷해진다', '마지막에 신경망이 다듬어 주어야 한다'],
		answer: 1,
		because: '덩어리가 작으면 흐려지는 폭도 그만큼 좁습니다. 납작하거나 가늘고 긴 덩어리를 모서리를 따라 늘어놓으면 눈에는 선으로 보입니다. 10개뿐일 때는 지붕의 한쪽 면을 덩어리 하나가 다 맡아야 해서 그렇게 할 수 없습니다. 신경망은 그릴 때도 학습할 때도 쓰지 않습니다.',
		check: '덩어리 수를 10개부터 4,000개까지 바꾸며 창과 지붕 모서리를 보세요.'
	}}
	change={{ from: 'nerf', text: '빛줄기를 따라 신경망에 묻지 않습니다. 자리와 크기, 색을 적어 둔 덩어리를 화면에 바로 뿌립니다.' }}
	tries={[
		{ title: '흩어진 덩어리를 처음부터 학습시키기', look: '아무렇게나 흩어 놓은 덩어리 1,000개가 몇 초 만에 집과 나무로 모입니다. 사진과 견줄 때마다 고른 덩어리의 숫자 14개도 바뀝니다.', run: () => { run.reset(); n = 1000; run.play(); } },
		{ title: '덩어리를 낱낱이 떼어 보기', look: '집이 물감 자국 같은 타원으로 흩어집니다. 땅의 가장자리에는 작고 가는 덩어리가, 잔디에는 크고 넓적한 덩어리가 놓여 있습니다.', run: () => { run.reset(); n = 1000; size = 30; pick = { x: 0.481, y: 0.714 }; } },
		{ title: '먼 것부터 그리는 차례 보기', look: '집 뒤에 있는 노란 자동차가 먼저 나타났다가 집에 덮여 사라집니다. 카메라를 돌리면 멀고 가까운 것이 바뀌므로 차례를 다시 정합니다.', run: () => { run.reset(); n = 1000; brush.restart(); } },
		{ title: '사진을 4장으로 줄이기', look: '찍은 적 없는 방향에서 보면 지붕이 찢어지고 조각이 떠다닙니다. 덩어리를 4,000개로 늘려도 나아지지 않습니다. 같은 사진 4장으로 배운 NeRF는 흐릿해도 집의 모양을 지킵니다.', run: () => { run.reset(); n = 1000; films = 4; pose = { az: 45, el: 25 }; } }
	]}
	data={SPACE_SOURCE}
	pre="덩어리 여덟 벌의 숫자(같은 사진으로 5,000번씩 학습해 둔 것), NeRF 신경망 두 개의 가중치"
>
	{#snippet intro()}
		<p>모형을 여러 방향에서 찍은 사진만 보고 찍지 않은 방향의 모습까지 그립니다. 자리마다 신경망에 색을 묻는 NeRF와 달리, 가장자리로 갈수록 흐려지는 타원 덩어리(3차원 가우시안)를 겹쳐 그리기만 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="show">
			<div class="big">
				<p class="cap"><b>{films === 4 ? '사진 4장에 맞춘 ' : ''}덩어리 {int(n)}개로 그린 그림</b> 끌면 돌고, 누르면 점을 고릅니다</p>
				<div class="pane">
					<View bind:pose bind:pick {paint} label="덩어리 {int(n)}개로 그린 그림" />
					<svg viewBox="0 0 {W} {H}" aria-hidden="true">{#if look.egg}<g transform="translate({look.egg.x} {look.egg.y}) rotate({look.egg.turn})"><ellipse class="halo" rx={look.egg.a} ry={look.egg.b} /><ellipse class="egg" rx={look.egg.a} ry={look.egg.b} /></g>{/if}</svg>
				</div>
				<div class="pair">
					<Slider label="덩어리 크기" bind:value={size} min={10} max={100} step={5} f={(v) => (v === 100 ? '원래대로' : `${v}%`)} />
					<Slider label="먼 덩어리부터 그리기" bind:value={part} min={0} max={100} step={0.5} f={() => (part === 100 ? `${int(n)}개 모두` : `${int(upto)}개까지`)} onchange={() => brush.pause()} />
				</div>
			</div>
			<div class="all">
				<p class="cap"><b>덩어리 수별 그림과 NeRF</b> 눌러서 고르기</p>
				<div class="grid">
					{#each cells as c (c.k)}
						<button type="button" class={{ on: n === c.k }} aria-pressed={n === c.k} onclick={() => { drop(); n = c.k; }}>
							<Picture data={c.pic?.data ?? null} w={MW} h={MH} label="같은 방향에서 그린 그림," />
							<span class="n">{int(c.k)}개</span><span class="num">{c.bad === null ? '…' : `${c.bad}%`}</span>
							<span class="t">{rate(speed[c.k])}</span>
						</button>
					{/each}
					<div>
						<Picture data={slow?.data ?? null} w={MW} h={MH} label="같은 방향에서 NeRF로 그린 그림" />
						<span class="n">NeRF</span><span class="num">{badNet === null ? '…' : `${badNet}%`}</span>
						<span class="t">{ready ? rate(ready.ms) : run.playing ? '학습 뒤에 그림' : '그리는 중'}</span>
					</div>
					<div>
						<Picture data={real?.data ?? null} w={real?.w ?? MW} h={real?.h ?? MH} label="같은 방향에서 본 실제 모형" />
						<span class="n">실제 모습</span>
					</div>
				</div>
				<p class="note">%는 실제와 색이 뚜렷이 다른 곳, 장수는 지금 이 기기에서 잰 빠르기입니다.</p>
			</div>
			<div class="nums">
				<p class="cap"><b>주황 테두리 덩어리의 숫자 14개</b> {int(n)}개면 {int(n * NUMS)}개, 이것이 장면의 전부입니다</p>
				{#if look.nums}
					{const v = $derived(look.nums)}
					<dl class="num">
						<div><dt>자리 (cm)</dt><dd>{#each v.at as q, i (i)}<span>{q}</span>{/each}</dd></div>
						<div><dt>세 축의 폭 (mm)</dt><dd>{#each v.wide as q, i (i)}<span>{q}</span>{/each}</dd></div>
						<div><dt>불투명도</dt><dd><span>{v.o}</span></dd></div>
						<div><dt>방향</dt><dd>{#each v.way as q, i (i)}<span>{q}</span>{/each}</dd></div>
						<div><dt>색 (빨강, 초록, 파랑)</dt><dd><i style:background={v.css}></i>{#each v.color as q, i (i)}<span>{q}</span>{/each}</dd></div>
					</dl>
				{:else}<p class="none">고른 점을 덮은 덩어리가 없습니다. 주황 고리를 옮겨 보세요.</p>{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 학습" step={false} always />
		<Choice label="덩어리 수" bind:value={n} options={COUNTS.map((k) => ({ value: k, label: int(k) }))} onchange={drop} />
		<Choice label="학습에 쓴 사진" bind:value={films} options={[{ value: 32, label: '32장' }, { value: 4, label: '4장' }]} onchange={drop} />
	{/snippet}

	{#snippet now()}
		{#if lesson && !lesson.over}
			<p>{lesson.which}번 사진과 견주어 덩어리 {int(n)}개를 모두 조금씩 고쳤습니다. <b class="num">{lesson.at}</b>번째입니다.{#if bad !== null}{' '}이 방향에서 실제와 다른 곳은 <b class="num">{bad}%</b>입니다.{/if}</p>
		{:else if size < 100}
			<p>덩어리의 폭을 모두 <b class="num">{size}%</b>로 줄여 그렸습니다. 자리와 방향, 색, 불투명도는 그대로입니다.</p>
		{:else if part < 100}
			<p>{upto ? `카메라에서 먼 것부터 ${int(upto)}개를 그렸습니다. 마지막에 그린 덩어리는 ${fmt(look.last, 1)} cm 떨어져 있습니다.` : '아직 하나도 그리지 않아 배경만 보입니다.'}</p>
		{:else if films === 4}
			<p>{near < 1 ? '사진을 찍은 바로 그 방향입니다.' : `사진 4장 가운데 가장 가까운 것에서 ${near}° 떨어진 방향입니다.`}{#if bad !== null}{' '}실제와 다른 곳은 덩어리 {int(n)}개가 <b class="num">{bad}%</b>{badNet === null ? '입니다.' : `, NeRF가 ${badNet}%입니다.`}{/if}</p>
		{:else}
			<p>{lesson ? `${int(lesson.at)}번 고치고 멈췄습니다.` : `덩어리 ${int(n)}개를 먼 것부터 차례로 덮어 그렸습니다.`}{#if bad !== null}{' '}이 방향에서 실제와 다른 곳은 <b class="num">{bad}%</b>{badNet === null ? '입니다.' : `이고, NeRF는 ${badNet}%입니다.`}{/if}</p>
		{/if}
		{#if ready && size === 100 && part === 100 && (!lesson || lesson.over)}<p>NeRF는 이 그림 한 장에 신경망을 {Math.round(ready.asked / 1e4)}만 번 불렀습니다. 한 번 부를 때마다 곱하기를 1만 5천 번 합니다.{#if faster}{' '}덩어리 {int(n)}개로 그리는 것이 약 <b class="num">{int(faster)}배</b> 빠릅니다.{/if}</p>{/if}
		{#if look.top}<p>고른 점은 덩어리 {look.layers.length}개가 덮었습니다. 주황 테두리를 두른 것이 이 점의 색 가운데 <b class="num">{percent(look.top.part)}%</b>를 냅니다.</p>{/if}
	{/snippet}

	{#snippet how()}
		<p>장면은 덩어리의 목록입니다. 덩어리마다 자리, 크기, 방향, 색, 불투명도를 적은 숫자 14개가 있습니다. 방향은 어느 축으로 얼마나 돌렸는지를 숫자 네 개로 적은 것입니다. 그릴 때는 덩어리를 하나씩 화면에 눌러 납작한 타원으로 만들고, <b>카메라에서 먼 것부터 차례로 덮어</b> 그립니다. 물감 덩이가 화면에 철퍼덕(splat) 부딪혀 퍼지는 모습과 닮아 스플래팅이라고 부릅니다.</p>
		<p>학습은 아무렇게나 흩어 놓은 덩어리에서 시작합니다. 사진 한 장을 골라 같은 방향의 그림을 그리고, 색이 다른 곳을 덮은 덩어리의 숫자를 <b>직접</b> 조금씩 고칩니다. 되풀이하면 잔디에는 넓적한 덩어리가, 모서리에는 가늘고 긴 덩어리가 자리를 잡습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\alpha}=\model{o}\,\exp\!\left(-\tfrac{d^2}{2}\right)=\live{o}{0.97}\times\exp\!\left(-\tfrac{\live{d}{1.20}^2}{2}\right)=\live{a}{0.47}`} live={{ o: look.nums?.o ?? '–', d: look.top ? fmt(look.top.d) : '–', a: look.top ? fmt(look.top.a) : '–' }} say="덮는 비율 알파는, 불투명도 오에, 마이너스 거리의 제곱 나누기 2의 지수함수 값을 곱한 것">
			덩어리 하나가 점을 덮는 비율입니다. <M t={itex`d`} />는 덩어리 한가운데에서 점까지의 거리이고, 그쪽으로 퍼진 폭을 1로 놓고 잽니다. 한가운데에서는 불투명도 <M t={itex`\model{o}`} />만큼 덮고, 멀어질수록 빠르게 옅어집니다. 주황 테두리 덩어리의 값을 넣었습니다.
		</Formula>
		<Formula html={tex`C\ \leftarrow\ \model{\alpha}\,\model{c}+(1-\model{\alpha})\,C`} say="점의 색 시를, 알파 곱하기 덩어리의 색과, 1 빼기 알파 곱하기 지금까지의 색을 더한 값으로 바꾼다">
			덩어리를 하나 덮을 때마다 점의 색 <M t={itex`C`} />가 이렇게 바뀝니다. 덩어리의 색 <M t={itex`\model{c}`} />를 <M t={itex`\model{\alpha}`} />만큼 섞고, 먼저 있던 색은 그만큼 옅어집니다. 처음의 <M t={itex`C`} />는 배경색입니다. 먼 것부터 덮는 이 식은, 가까운 곳부터 더해 가는 NeRF의 식과 답이 같습니다.
		</Formula>
		<Formula html={tex`\model{\theta}\ \leftarrow\ \model{\theta}-\eta\,\frac{\partial \err{L}}{\partial \model{\theta}},\qquad \err{L}=\operatorname{평균}\,\lvert C-\good{C_{\text{사진}}}\rvert`} say="덩어리의 숫자 세타에서, 틀린 정도 엘을 세타로 미분한 값에 에타를 곱해 뺀다. 엘은 그린 색과 사진 색의 차이를 평균한 값">
			학습하는 식입니다. <M t={itex`\err{L}`} />은 틀린 정도(손실), 곧 그린 색과 사진의 색이 다른 만큼을 평균한 값입니다. <M t={itex`\model{\theta}`} />는 덩어리에 적힌 숫자 하나하나입니다. 그 숫자를 조금 늘릴 때 <M t={itex`\err{L}`} />이 바뀌는 만큼이 기울기 <M t={itex`\partial \err{L}/\partial \model{\theta}`} say="엘을 세타로 미분한 값" />이고, 그 반대쪽으로 옮기면 <M t={itex`\err{L}`} />이 줄어듭니다. 옮기는 폭 <M t={itex`\eta`} />는 Adam이라는 방법으로 숫자마다 맞춥니다. 신경망에서 가중치가 있던 자리에 덩어리의 숫자가 있습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="title">고른 점의 색이 정해지는 차례</p>
		<Strip layers={look.layers} top={look.top} />
		<p class="under">막대의 색이 덩어리의 색, 높이가 그 점을 덮는 비율입니다. 1% 넘게 덮은 것만 그렸습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>사진이 적으면 크게 무너집니다. 덩어리는 저마다 따로 고쳐져서, 사진을 찍은 방향에서만 맞으면 엉뚱한 허공에 떠 있어도 틀린 정도가 줄기 때문입니다. 이 모형을 사진 4장으로 배웠을 때는 NeRF가 덜 무너졌습니다. NeRF는 신경망 하나가 장면을 통째로 맡아, 가까운 자리에는 비슷한 답을 내놓습니다.</p>
		<p>덩어리마다 숫자를 따로 적으니 저장 공간을 많이 차지합니다. 4,000개면 숫자가 5만 6천 개로, 같은 모형을 배운 NeRF 신경망(1만 5,300개)의 3.7배입니다. 방이나 거리처럼 큰 장면에는 덩어리를 수백만 개 씁니다.</p>
		<p>원래 방법은 사진들에서 미리 찾아낸 점의 자리에서 시작하고, 학습하는 동안 덩어리를 쪼개 수를 늘립니다. 보는 방향에 따라 색도 달라집니다. 여기서는 정해 둔 수만큼 아무 데나 흩어 놓고 시작해 투명해진 것만 모자란 곳으로 옮겼고, 색은 덩어리마다 하나입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2023년 케르블, 코파나스, 라임퀼러, 드레타키스가 컴퓨터 그래픽스 학회 시그래프에서 발표했습니다. NeRF 같은 방법으로는 어려웠던 고화질 실시간 화면을 만들려고, 장면을 수많은 3차원 가우시안으로 나타냈습니다. 가로 1,920화소 화면을 1초에 30장 이상 그립니다. 흐린 점을 화면에 뿌려 그리는 방법 자체는 2001년 츠비커 등의 연구에도 있습니다.</p>
	{/snippet}
</Sim>

<style>
	.show { display: grid; gap: 14px 22px; grid-template-areas: 'big' 'all' 'nums'; }
	.show > * { min-width: 0; }
	.big { grid-area: big; } .all { grid-area: all; } .nums { grid-area: nums; }
	@media (min-width: 760px) { .show { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); grid-template-rows: auto 1fr; grid-template-areas: 'big all' 'nums all'; } }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 1.4em; }
	.cap b { color: var(--ink); margin-right: 4px; }
	.pane { position: relative; }
	.pane > svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
	ellipse { fill: none; vector-effect: non-scaling-stroke; }
	.halo { stroke: var(--paper); stroke-width: 5; }
	.egg { stroke: var(--hand); stroke-width: 2.25; }
	.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 4px 20px; margin-top: 8px; }
	.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
	@media (min-width: 760px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; } }
	.grid > * { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-content: start; align-items: baseline; padding: 2px 2px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; }
	.grid > * > :global(:first-child) { grid-column: 1 / 3; min-width: 0; margin-bottom: 3px; }
	.grid button { cursor: pointer; }
	.grid button:hover { border-color: var(--ink3); }
	.grid button.on { border-color: var(--hand); }
	.grid > div { border-style: dashed; } /* 누를 수 없는 칸 */
	.n { padding-left: 5px; font-weight: 650; }
	.grid .num { padding-right: 5px; color: var(--ink2); }
	.t { grid-column: 1 / 3; padding-left: 5px; font-size: 13px; color: var(--ink2); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.note { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	dl { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 0; font-size: 14px; line-height: 1.4; }
	@media (min-width: 760px) { dl { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: 6px 26px; } }
	dt { font-size: 13px; color: var(--ink2); }
	dd { display: flex; align-items: center; gap: 6px; margin: 0; }
	dd span { min-width: 2.35em; }
	dd i { width: 14px; height: 14px; border: 1px solid var(--rule2); }
	.none { min-height: 82px; margin: 0; font-size: 14px; color: var(--ink2); }
	.title { margin: 0 0 10px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	.under { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
