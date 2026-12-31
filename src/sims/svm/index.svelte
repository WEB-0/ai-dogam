<script lang="ts">
	import { Sim, Player, Slider, Toggle, Chart, Formula, Handle, Runner, tex, fmt, rgba, alpha, arrow, contours, text, type Scale } from '#kit';
	import Scatter from '../../worlds/penguins/Scatter.svelte';
	import { BILL, DEPTH, keep, only, paintRegions, PENGUINS, PENGUIN_SOURCE, SP_TONE, SPECIES, speciesLegend, type PenguinRow, type Species } from '../../worlds/penguins/penguins.ts';
	import { aim, along, pair, shadow } from '../lda/algo.ts';
	import { dots, holds, sample, scorer, solve, width } from './algo.ts';

	interface Bird { x: number; y: number; k: Species }
	const bird = (p: PenguinRow): Bird => ({ x: p[1], y: p[2], k: p[0] as Species });
	/* 깔끔하게 나뉘는 40마리. 아델리와 젠투에서 20마리씩 */
	const FEW = sample([only(0), only(2)]).map(bird);
	/* plus 종과 나머지를 가른다. lc 는 C 의 자릿수(10의 거듭제곱) */
	const JOBS = {
		few: { birds: FEW, plus: 0 as Species, kinds: [0, 2] as Species[], other: SP_TONE[2], lc: 1, curved: false, pick: 9, r: 6 },
		mix: { birds: only(1, 2).map(bird), plus: 1 as Species, kinds: [1, 2] as Species[], other: SP_TONE[2], lc: 0, curved: false, pick: 154, r: 4.5 },
		rest: { birds: PENGUINS.map(bird), plus: 1 as Species, kinds: [0, 1, 2] as Species[], other: 'ink3' as const, lc: 1, curved: true, pick: 18, r: 4.2 }
	};
	type Job = keyof typeof JOBS;
	const tidy = (v: number) => String(Number(v.toPrecision(2)));
	const GAMMA = 0.1; // 휜 길에서 ‘가깝다’의 기준. 2mm 떨어지면 0.67, 5mm 떨어지면 0.08
	const X: [number, number] = [31, 61], Y: [number, number] = [11.6, 23.4];

	let job = $state<Job>('few');
	let birds = $state.raw<readonly Bird[]>(FEW);
	let gone = $state.raw<ReadonlySet<number>>(new Set());
	let pick = $state(JOBS.few.pick); // 독자가 잡은 펭귄. −1 이면 없음
	let lc = $state(JOBS.few.lc);
	let curved = $state(false);
	let rival = $state(false); // LDA 의 경계를 함께 보일까
	let moved = $state(false);

	const J = $derived(JOBS[job]);
	const C = $derived(10 ** lc);
	const fit = (all: readonly Bird[], at: readonly number[], plus: Species) => solve(dots(at.map((i) => [all[i].x, all[i].y, all[i].k === plus ? 1 : -1] as const)), C, curved ? GAMMA : 0);
	const live = $derived(birds.map((_, i) => i).filter((i) => !gone.has(i)));
	const model = $derived(fit(birds, live, J.plus));
	const f = $derived(scorer(model));
	const wide = $derived(width(model));
	/* 펭귄마다: 힘(α), 제 쪽으로 떨어진 정도(1 이면 길가), 길을 정하는가 */
	const each = $derived.by(() => {
		const at = new Map(live.map((i, k) => [i, k]));
		return birds.map((b, i) => { const k = at.get(i); return { m: (b.k === J.plus ? 1 : -1) * f(b.x, b.y), hold: k !== undefined && holds(model, k), full: k !== undefined && model.a[k] > 0.999999 * C }; });
	});
	const held = $derived(live.filter((i) => each[i].hold).length);
	const inside = $derived(live.filter((i) => each[i].m < 1 - 1e-3).length);
	const miss = $derived(live.filter((i) => each[i].m < 0).length);
	/* 아무것도 옮기거나 빼지 않았을 때의 길 */
	const first = $derived(fit(J.birds, J.birds.map((_, i) => i), J.plus));
	const same = $derived.by(() => { const h = scorer(first); return [[33, 14], [40, 21], [45, 16], [50, 18], [58, 15]].every(([x, y]) => Math.abs(h(x, y) - f(x, y)) < 0.02); });

	/* 끄는 동안 그림 위 설명이 늘거나 줄면 그림이 밀린다. 놓은 뒤에 바꾼다 */
	let dragging = $state(false);
	let seen = { inside: false, moved: false, miss: false };
	const trace = $derived(!curved && !same && !rival && job !== 'rest'); // 처음 경계를 함께 보일까
	const marks = $derived.by(() => { if (!dragging) seen = { inside: !curved && inside > 0, moved: trace, miss: curved && miss > 0 }; return seen; });
	const keys = $derived.by(() => {
		const all = [
			...speciesLegend(...J.kinds),
			{ tone: 'hand' as const, text: '옮길 펭귄 (어느 점이나)', mark: 'ring' as const },
			{ tone: 'model' as const, text: '경계', mark: 'line' as const },
			{ tone: 'model' as const, text: '길을 정하는 점 (서포트 벡터)', mark: 'ring' as const },
			...(marks.inside ? [{ tone: 'err' as const, text: '길에 들어온 만큼', mark: 'line' as const }] : []),
			...(marks.miss ? [{ tone: 'err' as const, text: '틀린 펭귄', mark: 'ring' as const }] : []),
			...(marks.moved ? [{ tone: 'ink3' as const, text: '처음 경계', mark: 'line' as const }] : []),
			...(rival ? [{ tone: 'ink' as const, text: 'LDA의 경계', mark: 'dash' as const }] : [])
		];
		return all.length > 6 ? all.filter((l) => l.tone !== 'hand') : all; // 여섯을 넘으면 글로도 알 수 있는 주황을 뺀다
	});

	let batch = 1;
	const run = new Runner({
		rate: 7,
		/* 길에 힘을 쓰지 않는 펭귄을 먼 것부터 뺀다. 뺄 때마다 남은 펭귄만으로 다시 푼다 */
		step() {
			const idle = live.filter((i) => !each[i].hold).sort((a, b) => each[b].m - each[a].m);
			if (run.count === 0) batch = Math.max(1, Math.round(idle.length / 37));
			const out = idle.slice(0, batch);
			gone = new Set([...gone, ...out]);
			if (gone.has(pick)) pick = -1;
			return idle.length > batch;
		},
		reset() { load('few'); }
	});
	function hold() { run.pause(); run.count = 0; run.done = false; }
	function load(j: Job, spot?: { i: number; x: number; y: number }) {
		hold();
		const o = JOBS[j];
		job = j; lc = o.lc; curved = o.curved; pick = spot?.i ?? o.pick; gone = new Set(); moved = !!spot; rival = false;
		birds = spot ? o.birds.map((b, i) => (i === spot.i ? { ...b, x: spot.x, y: spot.y } : b)) : o.birds;
	}
	/* 봐주는 정도나 길의 모양이 바뀌면 뺐던 펭귄도 다시 필요할 수 있다 */
	function redo() { hold(); if (gone.size) gone = new Set(); if (pick < 0) pick = J.pick; }
	function shift(i: number, p: { x: number; y: number }) {
		hold(); moved = true; dragging = true;
		const x = Math.min(X[1], Math.max(X[0], Math.round(p.x * 10) / 10)), y = Math.min(Y[1], Math.max(Y[0], Math.round(p.y * 10) / 10));
		birds = birds.map((b, k) => (k === i ? { ...b, x, y } : b));
	}

	/* 아무 점이나 바로 잡아 끌기 */
	let grabbed = false;
	const spot = (e: PointerEvent, s: Scale) => { const svg = (e.currentTarget as SVGElement).ownerSVGElement!, b = svg.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * s.w, ((e.clientY - b.top) / b.height) * s.h] as const; };
	function press(e: PointerEvent, s: Scale) {
		const [x, y] = spot(e, s);
		let best = -1, near = 24;
		for (const i of live) { const d = Math.hypot(s.x(birds[i].x) - x, s.y(birds[i].y) - y); if (d < near) { near = d; best = i; } }
		if (best < 0) return;
		hold(); pick = best; grabbed = true;
		(e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault();
	}
	function drag(e: PointerEvent, s: Scale) { if (grabbed && pick >= 0) { const [x, y] = spot(e, s); shift(pick, { x: s.ix(x), y: s.iy(y) }); } }
	const drop = () => { grabbed = false; dragging = false; };

	const rows = $derived(birds.map((b): PenguinRow => [b.k, b.x, b.y, 0, 0, -1, 0]));
	/* LDA 의 경계 u·x + v·y = c */
	const lda = $derived.by(() => { if (!rival) return null; const p = pair(live.map((i) => [birds[i].x, birds[i].y, birds[i].k === J.plus ? 1 : 0] as const)), d = aim(p).deg, [u, v] = along(d); return { u, v, c: shadow(p, d).cut }; });
	let turn = 0;
	const stamp = $derived.by(() => { void model; return ++turn; });
	const back = keep();
	function under(g: CanvasRenderingContext2D, s: Scale) {
		const a = SP_TONE[J.plus], b = J.other;
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		if (curved) {
			back(g, s, `${stamp}`, (q) => {
				paintRegions(q, s, (x, y) => { const v = f(x, y); return v >= 1 ? 0 : v > -1 ? 1 : 2; }, [rgba(s.c[a], 0.2), [0, 0, 0, 0], rgba(s.c[b], b === 'ink3' ? 0.13 : 0.2)]);
				contours(q, s, f, [-1, 1], alpha(s.c.model, 0.75), 1.3, 5);
				contours(q, s, f, [0], s.c.model, 2.5, 5);
			});
		} else {
			/* 길은 w·x + b = 0 을 한가운데 두고 ±1 까지 */
			const [u, v] = model.w, n = Math.hypot(u, v), cx = (X[0] + X[1]) / 2, cy = (Y[0] + Y[1]) / 2, here = f(cx, cy);
			const at = (t: number, q: number) => { const d = (q - here) / n; return [s.x(cx + (u / n) * d - (v / n) * t), s.y(cy + (v / n) * d + (u / n) * t)] as const; };
			const slab = (p: number, q: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(...at(-60, p)); g.lineTo(...at(60, p)); g.lineTo(...at(60, q)); g.lineTo(...at(-60, q)); g.fill(); };
			slab(1, 1 + 60 * n, alpha(s.c[a], 0.17)); slab(-1, -1 - 60 * n, alpha(s.c[b], b === 'ink3' ? 0.12 : 0.17));
			if (trace) {
				const [p, q] = first.w, k = Math.hypot(p, q), d = -(p * cx + q * cy + first.b) / k, end = (t: number) => [s.x(cx + (p / k) * d - (q / k) * t), s.y(cy + (q / k) * d + (p / k) * t)] as const;
				g.strokeStyle = s.c.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...end(-60)); g.lineTo(...end(60)); g.stroke();
			}
			g.strokeStyle = s.c.model; g.lineWidth = 1.5; g.setLineDash([7, 5]);
			for (const q of [-1, 1]) { g.beginPath(); g.moveTo(...at(-60, q)); g.lineTo(...at(60, q)); g.stroke(); }
			g.setLineDash([]); g.lineWidth = 2.5; g.beginPath(); g.moveTo(...at(-60, 0)); g.lineTo(...at(60, 0)); g.stroke();
			/* 길 안으로 들어온 만큼 */
			g.strokeStyle = s.c.err; g.lineWidth = 2;
			for (const i of live) if (each[i].m < 1 - 1e-3) { const q = birds[i], w = (q.k === J.plus ? 1 : -1) * (1 - each[i].m); g.beginPath(); g.moveTo(s.x(q.x), s.y(q.y)); g.lineTo(s.x(q.x + (u * w) / (n * n)), s.y(q.y + (v * w) / (n * n))); g.stroke(); }
		}
		if (lda) {
			const { u, v, c } = lda;
			g.strokeStyle = s.c.ink; g.lineWidth = 1.8; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(s.x(u * c - v * 90), s.y(v * c + u * 90)); g.lineTo(s.x(u * c + v * 90), s.y(v * c - u * 90)); g.stroke(); g.setLineDash([]);
		}
		g.restore();
	}
	function over(g: CanvasRenderingContext2D, s: Scale) {
		if (pick >= 0 && each[pick].hold) { g.strokeStyle = s.c.model; g.lineWidth = 2; g.beginPath(); g.arc(s.x(birds[pick].x), s.y(birds[pick].y), 17.5, 0, 7); g.stroke(); }
		if (curved) return;
		/* 길을 따라가며 빈자리를 찾아 폭을 적는다. 글자는 화살표 오른쪽 끝의 길 바깥에 두어 어느 선에도 걸치지 않게 한다. 좁은 화면에서는 숫자만 */
		const small = s.r - s.l < 420, long = small ? 60 : 106;
		const [u, v] = model.w, n = Math.hypot(u, v), cx = (X[0] + X[1]) / 2, cy = (Y[0] + Y[1]) / 2, d = -f(cx, cy) / n;
		/* 길 한가운데에서 화살표 오른쪽 끝(hx, hy)까지, 글자의 왼쪽 가운데(tx, ty)까지 */
		const to = u ? Math.sign(u) : -Math.sign(v), hx = ((u / n) * s.ux * to) / n, hy = (-(v / n) * s.uy * to) / n;
		const tx = hx + 8, ty = hy + Math.sign(hy) * Math.max(0, 12 - (8 * hx) / Math.abs(hy || 1e-9));
		/* 함께 그린 다른 선까지의 거리 */
		const others: ((a: number, b: number) => number)[] = [];
		if (trace) { const [p, q] = first.w, k = Math.hypot(p, q); others.push((a, b) => ((p * s.ix(a) + q * s.iy(b) + first.b) / k) * s.ux); }
		if (lda) others.push((a, b) => (lda.u * s.ix(a) + lda.v * s.iy(b) - lda.c) * s.ux);
		let best = -Infinity, bx = 0, by = 0;
		for (let t = -40; t <= 40; t += 0.25) {
			const x = cx + (u / n) * d - (v / n) * t, y = cy + (v / n) * d + (u / n) * t, px = s.x(x), py = s.y(y);
			/* 화살표의 양 끝과 글자가 모두 그림 안에 */
			if (px - hx < s.l + 6 || px + tx + long > s.r - 4 || py - Math.abs(hy) < s.t + 6 || py + Math.abs(hy) > s.b - 6 || py + ty < s.t + 11 || py + ty > s.b - 11) continue;
			/* 화살표와 글자가 점에서 얼마나 떨어지는가 */
			let clear = 60;
			for (const i of live) {
				const qx = s.x(birds[i].x) - px, qy = s.y(birds[i].y) - py, k = Math.max(-1, Math.min(1, (qx * hx + qy * hy) / (hx * hx + hy * hy))), side = Math.max(tx + 6, Math.min(tx + long - 6, qx));
				clear = Math.min(clear, Math.hypot(qx - k * hx, qy - k * hy), Math.hypot(qx - side, qy - ty) - 6);
			}
			for (const gap of others) {
				const q = [0, long].flatMap((a) => [-9, 9].map((b) => gap(px + tx + a, py + ty + b))), lo = Math.min(...q), hi = Math.max(...q);
				clear = Math.min(clear, lo * hi < 0 ? 8 : Math.min(Math.abs(lo), Math.abs(hi)) + 8);
			}
			const score = clear - (rival ? s.r - px : px - s.l) * 0.02; // LDA 의 선이 있으면 오른쪽 빈자리에
			if (score > best) { best = score; bx = x; by = y; }
		}
		if (best === -Infinity) return;
		const h = 1 / n, a = [s.x(bx + (u / n) * h), s.y(by + (v / n) * h)] as const, b = [s.x(bx - (u / n) * h), s.y(by - (v / n) * h)] as const, m = [s.x(bx), s.y(by)] as const;
		arrow(g, m[0], m[1], a[0], a[1], s.c.ink, 1.8); arrow(g, m[0], m[1], b[0], b[1], s.c.ink, 1.8);
		text(g, small ? `${fmt(wide)}mm` : `길의 폭 ${fmt(wide)}mm`, m[0] + tx, m[1] + ty, s.c.ink, { size: 14, weight: 650, halo: s.c.paper });
	}

	const GRID = Array.from({ length: 61 }, (_, i) => -2 + i / 10);
	const hinge = GRID.map((t) => [t, Math.max(0, 1 - t)] as const), logit = GRID.map((t) => [t, Math.log(1 + Math.exp(-t))] as const);
	const me = $derived(pick >= 0 ? each[pick] : undefined);
	const slack = $derived(live.reduce((a, i) => a + Math.max(0, 1 - each[i].m), 0));
	const norm = $derived(Math.hypot(...model.w));
	const change2 = $derived(wide - width(first));
</script>

<Sim
	legend={keys}
	predict={{
		ask: '길에서 떨어져 있는 펭귄 한 마리를 더 멀리 옮기면 길은 어떻게 될까요?',
		options: ['그 펭귄 쪽으로 끌려간다', '더 넓어진다', '그대로다'],
		answer: 2,
		because: '길이 더 넓어지지 못하게 막는 것은 길가에 닿은 세 마리뿐입니다. 나머지는 길에 닿지 않는 한 어디에 있든 길을 바꾸지 못합니다.',
		check: '주황 테두리 펭귄을 이리저리 끌어 보세요. 그다음에는 파란 테두리 펭귄을 끌어 보세요.'
	}}
	change={{ from: 'lda', text: '모든 점의 평균과 퍼진 모양을 쓰지 않고, 경계에 가장 가까운 점 몇 개만으로 경계를 정합니다.' }}
	tries={[
		{ title: '먼 펭귄 옮기고 LDA와 견주기', look: '아델리 한 마리를 왼쪽으로 9mm 옮겼는데 길은 그대로입니다. 검은 점선은 모든 점의 평균으로 정하는 LDA의 경계입니다. 이 펭귄을 끌고 다니면 점선만 따라 기울어집니다.', run: () => { load('few', { i: 9, x: 37, y: 23 }); rival = true; } },
		{ title: '엉뚱한 자리에 젠투 한 마리 두기', look: '젠투 한 마리가 아델리 곁에 있습니다. 이 한 마리를 피하느라 길의 폭이 3.39mm에서 0.73mm로 줄었습니다. C를 1 아래로 내리면 이 한 마리를 봐주고 다시 넓은 길을 냅니다.', run: () => load('few', { i: 37, x: 40, y: 16.3 }) },
		{ title: '겹쳐 있는 턱끈과 젠투 가르기', look: '두 종이 섞여 있어 어떤 직선으로도 깔끔하게 나눌 수 없습니다. 길 안으로 들어온 만큼을 봐주면 길을 낼 수 있고, 191마리 가운데 7마리만 잘못 나뉩니다. C를 내릴수록 더 많이 봐주고 길의 폭도 넓어집니다.', run: () => load('mix') },
		{ title: '휜 길로 턱끈만 떼어 내기', look: '턱끈의 왼쪽에는 아델리가, 아래에는 젠투가 있습니다. 휜 길은 342마리 가운데 7마리만 잘못 나눕니다. ‘휜 길’을 끄면 곧은 길로는 40마리가 잘못 나뉩니다.', run: () => load('rest') }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>아델리와 젠투에서 20마리씩 골랐습니다. 둘을 가르는 직선은 얼마든지 그을 수 있습니다. 하지만 한쪽에 바짝 붙은 직선은 새 펭귄이 조금만 벗어나도 틀립니다. 그래서 선 대신 길을 냅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Scatter x={BILL} y={DEPTH} {rows} r={J.r} xr={X} yr={Y} square aspect={2.05} maxHeight={410} {under} {over} look={(i) => (gone.has(i) ? { faint: true } : each[i].hold ? { ring: curved && each[i].m < 0 ? 'err' : 'model' } : undefined)} label="펭귄의 부리 길이와 두께를 찍은 점들 사이에 낸 가장 넓은 길">
			{#snippet children(s)}
				{#each live as i (i)}
					<circle class="hit" cx={s.x(birds[i].x)} cy={s.y(birds[i].y)} r="15" role="presentation" onpointerdown={(e) => press(e, s)} onpointermove={(e) => drag(e, s)} onpointerup={drop} onpointercancel={drop} />
				{/each}
				{#if pick >= 0}
					<Handle {s} x={birds[pick].x} y={birds[pick].y} r={8} tone={SP_TONE[birds[pick].k]} text={moved ? undefined : '끌어 옮기기'} label="{SPECIES[birds[pick].k]} 한 마리" onmove={(p) => shift(pick, p)} onend={drop} />
				{/if}
			{/snippet}
		</Scatter>
	{/snippet}

	{#snippet controls()}
		<Slider label="길에 들어온 점을 따지는 정도 C" bind:value={lc} min={-2} max={1} step={0.25} f={(v) => tidy(10 ** v)} ends={['너그럽게', '엄격하게']} onchange={redo} />
		<Player {run} play="먼 펭귄부터 빼기" step={job === 'few' ? '한 마리' : '조금 더'} always />
		<Toggle label="휜 길" bind:checked={curved} onchange={redo} />
	{/snippet}

	{#snippet now()}
		{#if gone.size}
			<p>길에 닿지 않은 <b class="num">{gone.size}</b>마리를 뺐습니다. 남은 {live.length}마리로 다시 풀어도 {#if same}길은 처음과 똑같습니다.{:else}길이 나옵니다. 펭귄을 옮겨서 처음과는 다른 길입니다.{/if}</p>
			{#if live.length === held}<p>처음부터 이 {held}마리만 있었더라도 같은 {curved ? '경계' : `경계와 폭 ${fmt(wide)}mm`}를 얻었을 것입니다.</p>{/if}
		{:else}
			<p>{#if !curved}길의 폭은 <b class="num">{fmt(wide)}mm</b>입니다.{' '}{/if}{live.length}마리 가운데 <b class="num">{held}</b>마리가 이 길을 정했습니다.{#if inside}{' '}길 안으로 들어온 {inside}마리를 봐주었습니다.{#if miss}{' '}그 가운데 <b class="num">{miss}</b>마리는 경계를 넘어가 잘못 나뉩니다.{/if}{/if}</p>
			{#if me}
				<p>{#if me.m < 1 - 1e-3}주황 펭귄은 {me.m < 0 ? '경계를 넘어갔습니다' : '길 안으로 들어와 있습니다'}.{:else if me.hold}주황 펭귄은 길가에 닿아 있습니다. 조금만 옮겨도 길이 바뀝니다.{:else if curved}주황 펭귄은 길 밖에 있습니다. 길에 닿지 않는 한 옮겨도 길은 그대로입니다.{:else}주황 펭귄은 길가에서 <b class="num">{fmt((me.m - 1) / norm, 1)}mm</b> 떨어져 있습니다. {moved && same ? '옮겼지만 길은 그대로입니다.' : '길에 닿지 않는 한 옮겨도 길은 그대로입니다.'}{/if}
				{#if !curved && !same && Math.abs(change2) >= 0.05}{' '}길은 처음보다 {fmt(Math.abs(change2), 1)}mm {change2 > 0 ? '넓어졌습니다' : '좁아졌습니다'}.{/if}</p>
			{/if}
			{#if job === 'few' && lc < 1 && !curved && !inside && same}<p>C를 이만큼 낮추어도 길은 그대로입니다. 더 낮추면 몇 마리를 길 안에 들이는 대신 길을 넓힙니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>두 종 사이에 펭귄이 없는 길을 여러 방향으로 내 보고, 그 가운데 가장 넓은 길을 고릅니다. 길의 한가운데가 경계입니다. 이러면 가장 가까운 펭귄도 경계에서 가장 멀리 떨어집니다. 길가에 닿아 길을 막는 점을 <b>서포트 벡터</b>라고 합니다.</p>
		<p>두 종이 섞여 있으면 길 안으로 들어온 점을 봐줍니다. C가 크면 들어온 만큼 크게 따져서 길이 좁아지고, 작으면 봐주면서 넓은 길을 냅니다. 곧은 길로 안 될 때는 <b>커널</b>을 씁니다. 커널은 두 점이 얼마나 가까운지 재는 셈이고, 이것으로 길을 내면 휘어집니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if curved}
			<Formula html={tex`K(\model{p},\hand{q})=e^{-0.1\,d^2}`} say="커널은 e를 마이너스 0.1 곱하기 거리의 제곱만큼 거듭제곱한 값">
				두 펭귄이 가까운 정도입니다. d는 둘 사이의 거리(mm)입니다. 겹치면 1, 2mm 떨어지면 0.67, 5mm 떨어지면 0.08입니다. 어느 자리의 답은 <span class="k-model">서포트 벡터</span> {held}마리와 저마다 얼마나 가까운지로 정해집니다.
			</Formula>
		{:else}
			<Formula html={tex`\frac{2}{|w|}=\frac{2}{\live{n}{0}}=\model{\live{d}{0}}\,\mathrm{mm}`} live={{ n: fmt(norm, 3), d: fmt(wide) }} say="길의 폭은 2를 w의 크기로 나눈 값">
				길의 폭입니다. w는 길을 똑바로 가로지를 때 1mm마다 점수가 얼마나 바뀌는지입니다. 점수는 경계에서 0, 길의 양쪽 가장자리에서 1과 −1입니다. w가 작을수록 길이 넓습니다.
			</Formula>
			<Formula html={tex`\tfrac12|w|^2+C\sum_i\err{\xi_i}=\live{a}{0}+\live{c}{0}\times\err{\live{s}{0}}`} live={{ a: fmt((norm * norm) / 2, 3), c: tidy(C), s: fmt(slack) }} say="w 크기의 제곱의 절반에, 들어온 만큼을 모두 더해 C배한 값을 더한 것">
				이 값이 가장 작은 길을 고릅니다. 앞은 길이 좁을수록 커지고, 뒤는 <span class="k-err">길 안으로 들어온 만큼</span>을 모두 더한 것입니다. C는 뒤쪽을 얼마나 무겁게 볼지 정합니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<Chart label="떨어진 정도에 따른 벌점" height={270} y={[0, 3.2]} xlabel="제 쪽으로 떨어진 정도 (경계 0, 길가 1)" ylabel="벌점" vline={me ? { at: Math.min(4, Math.max(-2, me.m)), text: '주황 펭귄' } : undefined} series={[{ name: '서포트 벡터 머신', data: hinge, tone: 'model' }, { name: '로지스틱 회귀', data: logit, tone: 'ink', dash: true }]} />
		<p class="note">길가를 넘어서면 벌점이 정확히 0입니다. 그래서 먼 점은 경계를 당기지 않습니다. 로지스틱 회귀의 벌점은 멀어져도 0이 되지 않아 모든 점이 조금씩 경계를 당깁니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>젠투일 확률이 몇 퍼센트인지는 말하지 못하고 어느 쪽인지만 답합니다. C와 커널의 모양은 사람이 정하거나 여러 값을 시험해 골라야 합니다.</p>
		<p>커널을 쓰면 모든 점을 둘씩 짝지어 견줍니다. 점이 10배가 되면 견줄 짝은 100배가 되어, 점이 수만 개를 넘으면 느려서 쓰기 어렵습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>가장 넓은 길을 찾는 생각은 1960년대에 블라디미르 바프니크와 알렉세이 체르보넨키스가 먼저 내놓았습니다. 1992년에는 벨 연구소에서 함께 연구한 베른하르트 보저, 이자벨 귀용, 바프니크가 커널을 더해 휜 경계까지 내는 방법을 발표했습니다. 조금 틀리는 것을 봐주는 방법은 1995년 코리나 코르테스와 바프니크의 논문에 실렸습니다.</p>
	{/snippet}
</Sim>

<style>
	.hit { fill: transparent; cursor: grab; touch-action: none; }
	.hit:hover { fill: var(--hand); fill-opacity: 0.18; }
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
