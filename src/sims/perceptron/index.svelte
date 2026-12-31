<script lang="ts">
	import { Sim, Plot, Player, Slider, Btn, Chart, Formula, Runner, openSvg, screen, tex, fmt, int, arrow, clamp, mean, alpha, type Scale } from '#kit';
	import { ASIDE, begin, CROSS, FIRST, fix, GAP, HOME, INTRUDER, LURE, misses, room, run as finish, seat, seek, shuffled, unseat, wrong, type Dot, type Line, type Seat } from './algo.ts';

	let seats = $state.raw<Seat[]>(HOME);
	let gap = $state(GAP);
	let slide = $state(false); // 선을 옆으로도 밀 수 있나
	let turn = $state(FIRST); // 점을 보는 차례를 정하는 씨앗
	const dots = $derived(seats.map((q) => seat(q, gap)));
	const order = $derived(shuffled(dots.length, turn));

	let w = $state.raw<Line>(begin(HOME.map((q) => seat(q, GAP)), shuffled(20, FIRST), false));
	let at = 1; // 차례에서 다음에 볼 자리
	let turns = $state(0); // 처음 선을 그은 뒤로 고친 횟수
	let rest = $state.raw<number[]>([]);
	let picked = $state<number | null>(null); // 지금 짚은 틀린 점
	let was = $state.raw<{ w: Line; i: number } | null>(null); // 바로 앞의 선과 그때 고친 점
	let olds = $state.raw<Line[]>([]); // 순서를 바꾸기 전에 멈춘 선들
	let touched = $state(false);

	/* 처음에는 짚기와 고치기를 나누어 천천히, 많이 고친 뒤에는 둘을 한꺼번에 빨리 */
	const SLOW = 14;
	const run = new Runner({
		rate: 1.8,
		step() {
			const fast = run.playing && turns >= SLOW;
			if (picked === null) {
				was = null;
				const k = seek(w, dots, order, at);
				if (k < 0) return false;
				at = k; picked = order[k];
				if (!fast) return;
			}
			was = { w, i: picked };
			w = fix(w, dots[picked], slide);
			at = (at + 1) % order.length; turns++; picked = null;
			rest = [...rest, misses(w, dots)];
			run.rate = turns >= SLOW ? 5 : 1.8;
		},
		reset() { seats = HOME; gap = GAP; slide = false; turn = FIRST; olds = []; touched = false; start(); }
	});
	/** 지금 놓인 점으로 처음부터 */
	function start() { run.pause(); run.count = 0; run.done = false; run.rate = 1.8; w = begin(dots, order, slide); at = 1; turns = 0; rest = [misses(w, dots)]; picked = null; was = null; }
	start();
	function set(q: Seat[], g = GAP, push = false, seed = FIRST) { seats = q; gap = g; slide = push; turn = seed; olds = []; touched = true; start(); }
	function setGap(v: number) { if (seats.length < 20 || seats === ASIDE) { seats = HOME; slide = false; } gap = v; olds = []; start(); }
	function reorder() { if (run.done) olds = [...olds.slice(-11), w]; turn++; start(); run.play(); }

	/* 점 끌기. 고치던 가운데면 선은 그대로 두고, 손을 놓으면 이어서 고친다 */
	let held = $state<number | null>(null);
	function grab(e: PointerEvent, i: number) { held = i; (e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault(); run.pause(); olds = []; touched = true; }
	function put(i: number, x: number, y: number, s: Scale) {
		const m = 0.12;
		x = clamp(x, s.xd[0] + m, s.xd[1] - m); y = clamp(y, s.yd[0] + m, s.yd[1] - m);
		seats = seats.map((q, k) => (k === i ? unseat(x, y, q[2], gap) : q));
		if (run.count === 0) start(); else { run.done = false; picked = null; was = null; turns = 0; rest = [misses(w, dots)]; } // 옮긴 자리에서 횟수를 새로 센다
	}
	function pull(e: PointerEvent, i: number, s: Scale) { if (held !== i) return; const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); put(i, s.ix(((e.clientX - b.left) / b.width) * s.w), s.iy(((e.clientY - b.top) / b.height) * s.h), s); }
	function drop() { if (held === null) return; held = null; if (run.count > 0) run.play(); }
	function key(e: KeyboardEvent, i: number, s: Scale) {
		const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key];
		if (!d) return;
		e.preventDefault(); run.pause(); olds = []; touched = true;
		put(i, dots[i].x + d[0] * 0.2, dots[i].y + d[1] * 0.2, s);
	}

	const wide = $derived(screen.wide);
	const n = $derived(dots.length);
	const left = $derived(misses(w, dots));
	const least = $derived(Math.min(...rest));
	const deg = (l: Line) => (Math.atan2(l.b, l.a) * 180) / Math.PI;
	const swing = $derived(was ? Math.abs(((deg(w) - deg(was.w) + 540) % 360) - 180) : 0);
	const free = $derived(room(dots, slide));
	const can = $derived(free.g > 1e-3);
	const most = $derived((free.R / free.g) ** 2); // 수렴 정리가 정한 한계
	const close = $derived(Math.min(...dots.map((p) => (p.t * (w.a * p.x + w.b * p.y + w.c)) / Math.hypot(w.a, w.b)))); // 선에서 가장 가까운 점까지
	const roomy = $derived(slide ? NaN : free.g);
	const fan = $derived.by(() => { const a = [...olds, w].map(deg); return Math.max(...a) - Math.min(...a); });
	const name = (p: Dot) => (p.t > 0 ? '동그라미' : '세모');
	const first = $derived(dots[order[0]]);
	const seen = $derived(picked !== null ? dots[picked] : was ? dots[was.i] : null);

	/* 틈마다 순서를 바꿔 백 번씩 끝까지 고쳐 본 결과. 끌고 있는 동안에는 다시 세지 않는다 */
	let settled = $state.raw<Seat[]>(HOME);
	$effect(() => { if (held === null) settled = seats; });
	const sweep = $derived.by(() => {
		if (settled.length < 20) return [];
		return Array.from({ length: 29 }, (_, k) => (k - 8) / 10).flatMap((g) => {
			const d = settled.map((q) => seat(q, g));
			if (room(d, slide).g < 0.02) return [];
			const f = Array.from({ length: 100 }, (_, k) => finish(d, shuffled(20, k + 1), slide, 1000).fixes - 1);
			return [{ g, avg: mean(f), top: Math.max(...f) }];
		});
	});

	/* 그림 밖으로 나가는 긴 화살표는 함께 줄여 그린다 */
	const shrink = (s: Scale) => { const f = (l: Line) => Math.min(1, (0.93 * s.xd[1]) / Math.max(1e-6, Math.abs(l.a)), (0.93 * s.yd[1]) / Math.max(1e-6, Math.abs(l.b))); return Math.min(f(w), was ? f(was.w) : 1); };
	/** 점의 고리에 닿기 직전까지만 */
	const upTo = (x0: number, y0: number, x1: number, y1: number, gapPx: number) => { const L = Math.hypot(x1 - x0, y1 - y0) || 1, k = Math.max(0.3, (L - gapPx) / L); return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k] as const; };

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, X = s.x, Y = s.y, far = 40;
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		const foot = (l: Line) => { const L = Math.hypot(l.a, l.b) || 1e-9, ux = l.a / L, uy = l.b / L, d = -l.c / L; return { ux, uy, px: ux * d, py: uy * d }; };
		/* 선의 양쪽: 화살표가 가리키는 쪽이 동그라미 */
		const e = foot(w);
		for (const [side, tone] of [[1, c.c1], [-1, c.c2]] as const) {
			g.fillStyle = alpha(tone, 0.13);
			g.beginPath();
			for (const [u, v] of [[far, 0], [-far, 0], [-far, far], [far, far]]) g.lineTo(X(e.px - e.uy * u + side * e.ux * v), Y(e.py + e.ux * u + side * e.uy * v));
			g.fill();
		}
		g.lineWidth = 1;
		const rule = (v: number) => (g.strokeStyle = alpha(c.ink3, v ? 0.15 : 0.55));
		for (let v = Math.ceil(s.xd[0]); v <= s.xd[1]; v++) { rule(v); g.beginPath(); g.moveTo(X(v), s.t); g.lineTo(X(v), s.b); g.stroke(); }
		for (let v = Math.ceil(s.yd[0]); v <= s.yd[1]; v++) { rule(v); g.beginPath(); g.moveTo(s.l, Y(v)); g.lineTo(s.r, Y(v)); g.stroke(); }
		const line = (l: Line, color: string, width: number, dash: number[] = []) => {
			const q = foot(l);
			g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
			g.beginPath(); g.moveTo(X(q.px - q.uy * far), Y(q.py + q.ux * far)); g.lineTo(X(q.px + q.uy * far), Y(q.py - q.ux * far)); g.stroke(); g.setLineDash([]);
		};
		for (const l of olds) line(l, alpha(c.ink2, 0.6), 1.5);
		if (was) line(was.w, alpha(c.model, 0.5), 2, [7, 6]);
		line(w, c.model, 3);
		const k = shrink(s), tip = (l: Line) => [X(l.a * k), Y(l.b * k)] as const, [nx, ny] = tip(w);
		if (was) { const [ox, oy] = tip(was.w); arrow(g, X(0), Y(0), ox, oy, alpha(c.model, 0.45), 3, 12); }
		arrow(g, X(0), Y(0), nx, ny, c.model, 4.5, 15);
		if (was) { const [ox, oy] = tip(was.w); arrow(g, ox, oy, nx, ny, c.err, 3, 12); }
		if (picked !== null) { const p = dots[picked], [px, py] = upTo(X(0), Y(0), X(p.x), Y(p.y), 15); arrow(g, X(0), Y(0), px, py, c.err, 3, 12); }
		g.fillStyle = c.ink2; g.beginPath(); g.arc(X(0), Y(0), 3.5, 0, 7); g.fill();
		g.restore();
	}
	/** 화살표 곁에 붙이는 말. 점과 화살표를 피해 가장 가까운 자리에 놓는다 */
	function tag(s: Scale) {
		const k = shrink(s);
		let a = [0, 0], b = [w.a * k, w.b * k], text = '가중치 화살표', tone = 'model';
		if (picked !== null) { const p = dots[picked]; b = [p.x, p.y]; text = p.t > 0 ? '더할 화살표' : '뺄 화살표'; tone = 'err'; }
		else if (was) { a = [was.w.a * k, was.w.b * k]; text = dots[was.i].t > 0 ? '더한 화살표' : '거꾸로 붙인 화살표'; tone = 'err'; }
		else if (run.count > 0) return null;
		const x0 = s.x(a[0]), y0 = s.y(a[1]), x1 = s.x(b[0]), y1 = s.y(b[1]), L = Math.hypot(x1 - x0, y1 - y0);
		if (L < 26) return null;
		/* 글자가 피할 것: 점과 화살표들 */
		const half = text.length * 6.6, O = [s.x(0), s.y(0)], T = [s.x(w.a * k), s.y(w.b * k)], W = was && [s.x(was.w.a * k), s.y(was.w.b * k)];
		const avoid = [...dots.map((p) => [s.x(p.x), s.y(p.y), wrong(w, p) ? 13 : 8]), ...[[O, T], ...(W ? [[O, W], [W, T]] : [[[x0, y0], [x1, y1]]])].flatMap(([p, q]) => Array.from({ length: 13 }, (_, i) => [p[0] + ((q[0] - p[0]) * i) / 12, p[1] + ((q[1] - p[1]) * i) / 12, i === 12 ? 9 : 3]))];
		let best = { x: 0, y: 0, score: -1e9 };
		for (const side of [1, -1]) for (const f of [0.5, 0.35, 0.65, 0.2, 0.8, 1]) for (const far of [15, 24, 34, 46, 60]) {
			const ux = (-(y1 - y0) / L) * side, uy = ((x1 - x0) / L) * side, cx = x0 + (x1 - x0) * f + ux * (far + Math.abs(ux) * half), cy = y0 + (y1 - y0) * f + uy * far;
			if (cx - half < s.l + 4 || cx + half > s.r - 4 || cy < s.t + 10 || cy > s.b - 10) continue;
			const near = Math.min(...avoid.map(([px, py, r]) => Math.hypot(Math.max(0, Math.abs(px - cx) - half), Math.max(0, Math.abs(py - cy) - 8)) - r));
			const score = Math.min(near, 5) * 5 - Math.abs(f - 0.5) * 8 - far * 0.3;
			if (score > best.score) best = { x: cx, y: cy + 5, score };
		}
		return { ...best, text, tone };
	}
</script>

<Sim
	legend={[{ tone: 'c1', text: '동그라미 무리' }, { tone: 'c2', text: '세모 무리', mark: 'tri' }, { tone: 'model', text: '선과 가중치 화살표', mark: 'line' }, { tone: 'model', text: '고치기 전', mark: 'dash' }, { tone: 'err', text: '틀린 점', mark: 'ring' }, { tone: 'hand', text: '점은 모두 끌 수 있습니다', mark: 'ring' }]}
	predict={{
		ask: '틀린 점 하나를 맞히려고 선을 돌렸습니다. 틀린 점의 수는 어떻게 될까요?',
		options: ['반드시 줄어든다', '줄거나 그대로다. 늘지는 않는다', '줄기도 하고 늘기도 한다'],
		answer: 2,
		because: '한 점을 맞히려고 선을 돌리면 맞던 점이 반대쪽으로 넘어가기도 합니다. 처음 화면에서는 두 번째로 고칠 때 틀린 점이 1개에서 7개로 늘어납니다. 그래도 일곱 번 만에 0개가 됩니다.',
		check: '고치기를 시작하고 틀린 점의 수를 나타낸 선이 오르내리는지 보세요.'
	}}
	tries={[
		{ title: '보는 순서만 바꿔 열 번 하기', look: '열 선이 모두 한 점도 틀리지 않고 두 무리를 가르지만, 방향은 33도까지 벌어집니다. 멈춘 선은 가장 좋은 선이 아니라 처음으로 틀린 점이 없어진 선입니다.', run: () => { set(HOME, 1.4, false, 10); olds = Array.from({ length: 9 }, (_, i) => finish(dots, shuffled(20, i + 1), false).w); run.skip(400); } },
		{ title: '세모 하나를 동그라미 속에 넣기', look: '아무리 고쳐도 틀린 점이 0개가 되지 않습니다. 그 세모를 맞히려고 돌린 선이 나머지를 거의 다 틀리게 할 때도 있습니다. 세모를 끌어 제 무리로 돌려보내면 곧 멈춥니다.', run: () => { set(INTRUDER); run.play(); } },
		{ title: '네 점을 엇갈려 놓기', look: '이번에는 선이 옆으로도 밀리게 했습니다. 그래도 네 점을 다 맞히는 선은 없어서 끝없이 돕니다. 선 하나로 모자란 이런 문제는 다층 신경망(MLP)이 선 여러 개로 풉니다.', run: () => { set(CROSS, GAP, true, 2); run.play(); } },
		{ title: '두 무리를 한쪽으로 몰아 놓기', look: '한가운데를 지나는 선으로는 가를 수 없는 자리입니다. 선을 옆으로 미는 숫자를 하나 더 두고 똑같이 고치면 선이 돌면서 밀려, 두 무리 사이를 찾아 들어갑니다.', run: () => { set(ASIDE, 1, true, 9); run.play(); } }
	]}
	change={{ from: 'logistic', text: '모든 점의 확률을 보며 선을 조금씩 옮기는 대신, 틀린 점이 나올 때만 선을 고칩니다.' }}
>
	{#snippet intro()}
		<p>동그라미와 세모를 선 하나로 가르려고 합니다. 어디에 그어야 할지 모르니 우선 점 하나만 보고 긋습니다. 그리고 나머지 점을 차례로 보다가, 틀린 점이 나올 때마다 선을 고칩니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="pair">
			<Plot x={[-4.3, 4.3]} y={[-3.25, 3.25]} square axes={false} aspect={1.42} maxHeight={390} {draw} label="동그라미와 세모 무리, 두 무리를 가르는 선과 가중치 화살표">
				{#snippet children(s)}
					{const t = $derived(tag(s))}
					{#each dots as p, i (i)}
						<g {@attach openSvg} data-grab class={['pt', { held: held === i }]} transform="translate({s.x(p.x)} {s.y(p.y)})" tabindex={i === LURE || n < 20 ? 0 : -1} role="slider" aria-label="{name(p)} {i + 1}번 점" aria-valuenow={p.x} aria-valuetext="가로 {fmt(p.x, 1)}, 세로 {fmt(p.y, 1)}" onpointerdown={(e) => grab(e, i)} onpointermove={(e) => pull(e, i, s)} onpointerup={drop} onpointercancel={drop} onkeydown={(e) => key(e, i, s)}>
							<circle class="hit" r="17" />
							{#if wrong(w, p)}<circle class={['miss', { now: picked === i }]} r={picked === i ? 13 : 12} />{/if}
							{#if i === LURE || held === i}<circle class="lure" r="10" />{/if}
							{#if p.t > 0}<circle class="c1" r="6.5" />{:else}<path class="c2" d="M0 -8 7.2 5.4H-7.2Z" />{/if}
						</g>
					{/each}
					{#if !touched && run.count === 0}<text class="tag hand" x={s.x(dots[LURE].x) + 17} y={s.y(dots[LURE].y) + 5}>끌어 보세요</text>{/if}
					{#if t}<text class={['tag', t.tone]} x={t.x} y={t.y} text-anchor="middle">{t.text}</text>{/if}
				{/snippet}
			</Plot>
			<Chart label="고칠 때마다 남은 틀린 점의 수" series={[{ name: '틀린 점', data: rest.slice(-200).map((v, i) => [Math.max(0, rest.length - 200) + i, v]), tone: 'err' }]} y={[0, n]} height={wide ? 390 : 170} xlabel="고친 횟수" ylabel="틀린 점의 수" x={[Math.max(0, rest.length - 200), Math.max(10, rest.length - 1)]} />
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="고치기" step="한 단계" always />
		<Slider label="두 무리 사이의 틈" value={gap} min={-0.8} max={2} step={0.1} f={(v) => (v < -0.001 ? `${fmt(-v, 1)}칸 겹침` : `${fmt(v, 1)}칸`)} ends={['겹친다', '멀리 떨어진다']} onchange={setGap} />
		<Btn onclick={reorder}>보는 순서 바꿔 다시</Btn>
	{/snippet}

	{#snippet now()}
		{#if picked !== null && seen}
			<p>{name(seen)} 하나가 선의 반대쪽에 있어 틀렸습니다. 이 점까지 그은 화살표를 가중치 화살표{seen.t > 0 ? '에 더할' : '에서 뺄'} 차례입니다.</p>
		{:else if was && seen && turns < SLOW}
			<p>{seen.t > 0 ? '동그라미의 화살표를 이어 붙였더니' : '세모의 화살표를 거꾸로 이어 붙였더니'} {swing > 90 ? '가중치 화살표가' : '선이'} <b class="num">{fmt(swing, 0)}</b>도 {swing > 90 ? '돌아 선의 두 쪽이 뒤바뀌었습니다' : '돌았습니다'}.</p>
			<p>{turns}번 고쳤고, 틀린 점은 {rest[rest.length - 2]}개에서 <b class="num">{left}</b>{left < rest[rest.length - 2] ? '개로 줄었습니다.' : left > rest[rest.length - 2] ? '개로 늘었습니다. 맞던 점이 반대쪽으로 넘어갔습니다.' : '개로 그대로입니다.'}</p>
		{:else if run.done && olds.length}
			<p>순서만 바꿔 {olds.length + 1}번 그은 선입니다. 어느 선에도 틀린 점이 없습니다.</p>
			<p>보는 순서에 따라 방향이 달라서, 가장 많이 다른 두 선은 <b class="num">{fmt(fan, 0)}</b>도 벌어져 있습니다.</p>
		{:else if run.done}
			{#if turns}<p>틀린 점이 없어 <b class="num">{turns}</b>번 고치고 멈췄습니다.</p>{:else}<p>이 선에는 틀린 점이 없어 고칠 것이 없습니다.</p>{/if}
			<p>{close < 0.005 ? '선에 거의 붙어 있는 점도 있습니다.' : `선에서 가장 가까운 점은 ${fmt(close, 2)}칸 떨어져 있습니다.`} {roomy > close + 0.05 ? `더 넉넉하게 ${fmt(roomy, 2)}칸까지 띄울 수도 있지만, 틀린 점이 없으면 더 고치지 않습니다.` : '틀린 점이 없으면 더 고치지 않습니다.'}</p>
		{:else if run.count === 0}
			<p>{first.t > 0 ? '첫 점인 동그라미의 화살표를 그대로' : '첫 점인 세모의 화살표를 뒤집어'} 가중치 화살표로 삼았습니다. 이 선은 점 {n}개 가운데 <b class="num">{left}</b>개를 틀립니다.</p>
			<p>{can ? `지금 자리라면 많아야 ${int(Math.floor(most))}번 고치면 반드시 멈춥니다.` : `${slide ? '다 맞히는 선이 없는' : '한가운데를 지나는 선으로는 다 맞힐 수 없는'} 자리라 고치기가 끝나지 않습니다.`}</p>
		{:else if turns >= SLOW}
			<p><b class="num">{int(turns)}</b>번 고쳤고 틀린 점은 <b class="num">{left}</b>개입니다. {can ? '틈이 좁을수록 오래 걸립니다.' : `가장 적었을 때도 ${least}개였습니다.`}</p>
			{#if !can}<p>{slide ? '다 맞히는 선이 없는 자리라' : '한가운데를 지나는 선으로는 다 맞힐 수 없는 자리라'} 영원히 멈추지 않습니다.</p>{/if}
		{:else}
			<p>틀린 점은 <b class="num">{left}</b>개입니다. {left ? '이어서 고칠 수 있습니다.' : '고칠 것이 없습니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한가운데에서 <b>가중치 화살표</b>가 뻗어 있고, 선은 언제나 이 화살표와 직각입니다. 화살표가 가리키는 쪽에 있는 점은 동그라미, 반대쪽에 있는 점은 세모라고 답합니다.</p>
		<p>점을 차례로 보다가 틀린 점을 만나면 한가운데에서 그 점까지 화살표를 긋습니다. 동그라미를 틀렸으면 그 화살표를 가중치 화살표 끝에 이어 붙이고, 세모를 틀렸으면 방향을 뒤집어 붙입니다. 새 가중치 화살표는 틀린 동그라미 쪽으로, 또는 틀린 세모에서 먼 쪽으로 기울고 선도 함께 돕니다.</p>
		<p>맞힌 점은 그냥 지나갑니다. 한 바퀴를 다 돌아도 틀린 점이 없으면 멈춥니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={slide ? tex`\model{w_1}\,x+\model{w_2}\,y+\model{b}>0\ \Rightarrow\ \text{동그라미}` : tex`\model{w_1}\,x+\model{w_2}\,y>0\ \Rightarrow\ \text{동그라미}`} say={slide ? '가중치 1 곱하기 x 더하기 가중치 2 곱하기 y 더하기 b가 0보다 크면 동그라미' : '가중치 1 곱하기 x 더하기 가중치 2 곱하기 y가 0보다 크면 동그라미'}>
			점의 가로 자리 x와 세로 자리 y에 <span class="k-model">가중치</span>를 하나씩 곱해 더합니다. 0보다 크면 동그라미, 작으면 세모라고 답하고, 꼭 0인 자리가 선입니다. 두 가중치는 가중치 화살표 끝의 가로와 세로 자리입니다. 그림 밖으로 나갈 만큼 긴 화살표는 줄여 그립니다.{slide ? ' b는 선을 옆으로 미는 숫자(편향)입니다.' : ''}
		</Formula>
		{#if seen}
			{const from = $derived(was ? was.w : w)}
			{const to = $derived(fix(from, seen, slide))}
			<Formula html={slide ? (seen.t > 0 ? tex`\begin{aligned}\model{w_1}&:\ \live{a}{0}+\err{(\live{x}{0})}=\model{\live{na}{0}}\\ \model{w_2}&:\ \live{b}{0}+\err{(\live{y}{0})}=\model{\live{nb}{0}}\\ \model{b}&:\ \live{c}{0}+\err{1}=\model{\live{nc}{0}}\end{aligned}` : tex`\begin{aligned}\model{w_1}&:\ \live{a}{0}-\err{(\live{x}{0})}=\model{\live{na}{0}}\\ \model{w_2}&:\ \live{b}{0}-\err{(\live{y}{0})}=\model{\live{nb}{0}}\\ \model{b}&:\ \live{c}{0}-\err{1}=\model{\live{nc}{0}}\end{aligned}`) : seen.t > 0 ? tex`\begin{aligned}\model{w_1}&:\ \live{a}{0}+\err{(\live{x}{0})}=\model{\live{na}{0}}\\ \model{w_2}&:\ \live{b}{0}+\err{(\live{y}{0})}=\model{\live{nb}{0}}\end{aligned}` : tex`\begin{aligned}\model{w_1}&:\ \live{a}{0}-\err{(\live{x}{0})}=\model{\live{na}{0}}\\ \model{w_2}&:\ \live{b}{0}-\err{(\live{y}{0})}=\model{\live{nb}{0}}\end{aligned}`} live={{ a: fmt(from.a), b: fmt(from.b), x: fmt(seen.x), y: fmt(seen.y), na: fmt(to.a), nb: fmt(to.b), c: int(from.c), nc: int(to.c) }} say="두 가중치에 틀린 점의 자리를 더하거나 뺀 값">
				지금 짚은 {name(seen)}의 자리를 넣은 식입니다. 가중치에 <span class="k-err">틀린 점의 가로와 세로 자리</span>를 {seen.t > 0 ? '더합니다' : '뺍니다'}. 화살표를 {seen.t > 0 ? '이어 붙이는' : '거꾸로 이어 붙이는'} 일이 이 셈입니다.{slide ? ` b${seen.t > 0 ? '에는 1을 더합니다' : '에서는 1을 뺍니다'}.` : ''}
			</Formula>
		{:else}
			<Formula html={tex`\model{w}\ \leftarrow\ \model{w}\pm\err{(x,\ y)}`} say="가중치 화살표에 틀린 점의 화살표를 더하거나 뺀다">
				틀린 점이 동그라미면 그 점의 자리를 가중치에 <span class="k-err">더하고</span>, 세모면 뺍니다. 고치기를 시작하면 여기에 지금 숫자가 들어갑니다.
			</Formula>
		{/if}
		<Formula html={can ? tex`\text{고친 횟수}\ \le\ \left(\frac{R}{\gamma}\right)^{2}=\left(\frac{\live{R}{0}}{\live{g}{0}}\right)^{2}\approx\live{m}{0}` : tex`\text{고친 횟수}\ \le\ \left(\frac{R}{\gamma}\right)^{2}`} live={can ? { R: fmt(free.R, 4), g: fmt(free.g, 4), m: most < 1000 ? fmt(most, 1) : int(most) } : {}} say="고친 횟수는 R 나누기 감마의 제곱보다 크지 않다">
			두 무리를 다 맞히는 선이 있고 고치는 도중에 점을 옮기지 않으면, 이 횟수 안에 반드시 멈춘다는 수렴 정리입니다. R은 한가운데에서 가장 먼 점까지의 거리, γ는 가장 넉넉하게 그은 선에서 가장 가까운 점까지의 거리입니다.{!can ? ` 지금은 ${slide ? '다 맞히는 선이 없는' : '한가운데를 지나는 선으로는 다 맞힐 수 없는'} 자리라 γ를 잴 수 없고, 멈춘다는 약속도 없습니다.` : slide ? ' 지금은 선을 옆으로 미는 숫자까지 넣어 계산한 값입니다.' : ''}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="틈에 따라 고친 횟수" zero height={270} x={[-0.8, 2]} xlabel="두 무리 사이의 틈 (칸)" ylabel="멈출 때까지 고친 횟수" vline={sweep.length ? { at: gap, text: `지금 ${fmt(gap, 1)}칸` } : undefined} empty="이 자리에서는 고치기가 끝나지 않습니다"
			series={sweep.length ? [{ name: '순서를 바꿔 백 번 해 본 평균', data: sweep.map((s) => [s.g, s.avg]), tone: 'model' }, { name: '가장 오래 걸린 때', data: sweep.map((s) => [s.g, s.top]), tone: 'ink3', dash: true }] : []} />
		{#if sweep.length}<p class="note">왼쪽에 비어 있는 곳은 두 무리가 맞닿거나 섞인 틈입니다. 섞이면 영원히 멈추지 않습니다.</p>{/if}
	{/snippet}

	{#snippet limit()}
		<p>두 무리가 조금이라도 섞여 있으면 끝없이 고칩니다. 멈추더라도 그 선이 가장 좋다는 뜻은 아닙니다. 두 무리에서 가장 멀리 떨어진 선을 고르는 일은 서포트 벡터 머신이 합니다.</p>
		<p>화살표를 알아보기 쉽게 하려고 선이 한가운데를 지나게 했습니다. 실제로는 선을 옆으로 미는 숫자(편향)도 하나 더 두고 같은 방법으로 고칩니다. 해 보기의 뒤쪽 두 개는 그렇게 계산합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>미국 코넬 항공연구소의 심리학자 프랭크 로젠블랫이 1957년 보고서에서 처음 내놓고, 이듬해 논문으로 발표했습니다. 뇌가 정보를 어떻게 저장하고 정리하는지 설명하려던 연구였고, IBM 704라는 컴퓨터로 모의실험도 했습니다. 1969년에는 민스키와 패퍼트가 책 『퍼셉트론』에서 이 방법으로 풀 수 없는 문제들을 밝혔습니다.</p>
	{/snippet}
</Sim>


<style>
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 14px 22px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 620px) { .pair { grid-template-columns: minmax(0, 1fr) 236px; } }
	.pt { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.c1, .c2 { stroke: var(--paper); stroke-width: 2; stroke-linejoin: round; paint-order: stroke; }
	.c1 { fill: var(--c1); }
	.c2 { fill: var(--c2); }
	.lure { fill: none; stroke: var(--hand); stroke-width: 2.5; }
	.pt:hover .hit, .pt:focus-visible .hit { fill: var(--hand); opacity: 0.18; }
	.miss { fill: none; stroke: var(--err); stroke-width: 2; }
	.now { stroke-width: 4; }
	.tag { font-size: 14px; font-weight: 600; paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; pointer-events: none; }
	.err { fill: var(--err-ink); }
	.model { fill: var(--model-ink); }
	.hand { fill: var(--hand-ink); }
</style>
