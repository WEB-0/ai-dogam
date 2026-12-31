<script lang="ts">
	import { Sim, Plot, Handle, Player, Slider, Formula, Runner, screen, openSvg, tex, fmt, josa, type Scale } from '#kit';
	import { ahead, back, fix, parts, shake, slope, type Case, type W } from './algo.ts';

	const HOME: W = [0.3, -1.9, 0.2, -0.6, 1.6, -1.5], SPOT = [0.8, -0.6] as const, LR = 0.2, MOST = 30;
	let w = $state.raw<W>(HOME);
	let x = $state.raw<readonly [number, number]>(SPOT);
	/* 0 방금 고침, 1 숨은 칸까지, 2 답까지, 3 답의 탓, 4 오른쪽 선과 숨은 칸의 탓, 5 왼쪽 선의 탓 */
	let phase = $state(2);
	let fixes = $state(0);
	let old = $state.raw<W | null>(null); // 바로 앞에 고치기 전의 가중치
	let first = $state.raw<{ y: number; L: number } | null>(null); // 고치기 시작할 때의 답
	let quick = $state(false);
	let pick = $state(2);
	let touched = $state(false);

	const c = $derived<Case>({ x, t: -1 });
	const a = $derived(ahead(w, c));
	const b = $derived(back(w, c, a));
	const swung = $derived(shake(w, c));
	const NEXT = ['앞으로 한 층', '앞으로 한 층', '뒤로 한 층', '뒤로 한 층', '뒤로 한 층', '한 번 고치기'];

	function mend() { if (!first) first = { y: a.y, L: a.L }; old = w; w = fix(w, b, LR); fixes++; }
	/* 처음 두 바퀴는 한 층씩 천천히, 그 뒤로는 한 바퀴를 한꺼번에 */
	const run = new Runner({
		rate: 1.1,
		step() {
			const fast = run.playing && (quick || fixes >= 2);
			if (phase < 5) phase++;
			else { mend(); if (!fast) phase = 0; }
			run.rate = fast ? 6 : 1.1;
			return fixes < MOST || phase < 2;
		},
		reset() { set(HOME); }
	});
	function set(v: W, at: readonly [number, number] = SPOT) { w = v; x = at; phase = 2; fixes = 0; old = null; first = null; quick = false; run.rate = 1.1; }
	/** 고른 선의 가중치를 손으로 바꾼다. 나와 있던 탓은 그 자리에서 다시 센다 */
	function turn(v: number) { run.pause(); run.done = false; fixes = 0; old = null; first = null; quick = false; touched = true; if (phase < 2) phase = 2; w = w.map((q, i) => (i === pick ? Math.round(v * 100) / 100 : q)); }
	function show(v: W, at: readonly [number, number], line: number, end: number) { run.reset(); set(v, at); pick = line; run.count = 1; phase = end; }

	/* 그림 */
	const XY = { x: [0.07, 0.765], y: [0.07, 0.235], h1: [0.4, 0.765], h2: [0.4, 0.235], o: [0.69, 0.5] } as const;
	type Id = keyof typeof XY;
	/* ‘숨은 칸 1’이 좁은 칸에서 갈라지지 않게 빈칸을 \u00a0 으로 적는다 */
	const LINES: { a: Id; b: Id; at: number; name: string }[] = [
		{ a: 'x', b: 'h1', at: 0.62, name: '가로 → 숨은\u00a0칸\u00a01' }, { a: 'y', b: 'h1', at: 0.28, name: '세로 → 숨은\u00a0칸\u00a01' },
		{ a: 'x', b: 'h2', at: 0.28, name: '가로 → 숨은\u00a0칸\u00a02' }, { a: 'y', b: 'h2', at: 0.62, name: '세로 → 숨은\u00a0칸\u00a02' },
		{ a: 'h1', b: 'o', at: 0.5, name: '숨은\u00a0칸\u00a01 → 답' }, { a: 'h2', b: 'o', at: 0.5, name: '숨은\u00a0칸\u00a02 → 답' }
	];
	const known = (i: number) => phase >= (i > 3 ? 4 : 5); // 이 선의 탓이 나왔나
	const thin = (g: number) => 1 + 7 * Math.min(1.3, Math.abs(g));
	const cells = $derived([
		{ id: 'h1' as Id, name: '숨은 칸 1', v: a.h[0], on: phase > 0, g: b.h[0], hit: phase > 3, up: true },
		{ id: 'h2' as Id, name: '숨은 칸 2', v: a.h[1], on: phase > 0, g: b.h[1], hit: phase > 3, up: false },
		{ id: 'o' as Id, name: '답', v: a.y, on: phase > 1, g: b.y, hit: phase > 2, up: true }
	]);
	const small = (s: Scale) => s.w < 440;
	const size = (s: Scale) => (small(s) ? 21 : 27);
	/** 마디 가장자리. 탓 고리가 있으면 그 바깥 */
	const rim = (s: Scale, id: Id) => { const n = cells.find((q) => q.id === id); return size(s) + 4 + (n?.hit ? thin(n.g) + 1 : 0); };
	/** 선 하나를 나란한 두 길로: 위쪽은 앞으로 가는 값, 아래쪽은 뒤로 가는 탓 */
	function road(s: Scale, i: number) {
		const q = LINES[i], [px, py] = XY[q.a], [rx, ry] = XY[q.b], ax = s.x(px), ay = s.y(py), bx = s.x(rx), by = s.y(ry), D = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / D, uy = (by - ay) / D;
		const p = (d: number, k: number) => ({ x: ax + ux * d + uy * k, y: ay + uy * d - ux * k });
		const A = rim(s, q.a), B = rim(s, q.b), tb = 1 + 1.7 * Math.min(3, Math.abs(w[i])), tm = thin(b.w[i]), kb = tb / 2 + 1, km = -(tm / 2 + 1), hb = 6 + tb * 0.7, hm = 6 + tm * 0.7;
		const head = (d: number, k: number, h: number, dir: number) => { const t = p(d, k), l = p(d - dir * h * 1.3, k + h * 0.72), r = p(d - dir * h * 1.3, k - h * 0.72); return `M${t.x} ${t.y}L${l.x} ${l.y}L${r.x} ${r.y}Z`; };
		const half = small(s) ? 17 : 20, gap = half * Math.abs(uy) + 8 * Math.abs(ux) + 4, f = small(s) && q.at > 0.5 ? 0.47 : q.at;
		return { tb, tm, ends: [p(A, 0), p(D - B, 0)], fore: [p(A, kb), p(D - B - hb, kb)], foreHead: head(D - B, kb, hb, 1), rear: [p(D - B, km), p(A + hm, km)], rearHead: head(A, km, hm, -1), wt: p(D * f, tb + gap), bl: p(D * f, -tm - gap) };
	}
	const GX = 0.825, lift = (v: number) => 0.5 + 0.36 * v;

	/* 고른 가중치만 바꿔 가며 앞으로 계산한 틀린 정도 */
	const bend = $derived(Array.from({ length: 121 }, (_, k) => { const v = -3 + k / 20; return [v, ahead(w.map((q, i) => (i === pick ? v : q)), c).L] as const; }));
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip(); g.lineJoin = g.lineCap = 'round';
		g.strokeStyle = s.c.model; g.lineWidth = 2.5; g.beginPath(); bend.forEach(([v, L], k) => (k ? g.lineTo(s.x(v), s.y(L)) : g.moveTo(s.x(v), s.y(L)))); g.stroke();
		if (known(pick)) { const X = s.x(w[pick]), Y = s.y(a.L), dx = s.ux, dy = -b.w[pick] * s.uy, m = 78 / Math.hypot(dx, dy); g.strokeStyle = s.c.err; g.lineWidth = 3; g.beginPath(); g.moveTo(X - dx * m, Y - dy * m); g.lineTo(X + dx * m, Y + dy * m); g.stroke(); }
		g.restore();
	}
	/** 접선에 가리지 않는 쪽에 글자를 놓는다. 내리막이면 오른쪽 위나 왼쪽 아래, 오르막이면 그 반대 */
	function tag(s: Scale, wide: number) {
		const X = s.x(w[pick]), Y = s.y(a.L), down = b.w[pick] < 0, low = Y + 30 > s.b, high = Y - 26 < s.t;
		/* 거의 다 내려와 접선이 누웠으면 곡선이 낮은 쪽 가장자리에 놓는다 */
		if (low && (down ? X + wide > s.r : X - wide < s.l)) return { x: down ? s.r : s.l, y: Y - 26, anchor: down ? ('end' as const) : ('start' as const) };
		let r = down, up = true;
		if (low) up = true; else if (high || (r ? X + wide > s.r : X - wide < s.l)) { up = false; r = !r; }
		if (r ? X + wide > s.r : X - wide < s.l) r = !r;
		return { x: X + (r ? 13 : -13), y: Y + (up ? -14 : 26), anchor: r ? ('start' as const) : ('end' as const) };
	}

	const it = $derived(parts(pick, c, a, b));
	const g0 = $derived(b.w[pick]);
	const top = $derived(b.w.reduce((m, v, i) => (Math.abs(v) > Math.abs(b.w[m]) ? i : m), 0));
	const fat = $derived(w.reduce((m, v, i) => (Math.abs(v) > Math.abs(w[m]) ? i : m), 0));
	const twin = $derived(w[0] === w[2] && w[1] === w[3] && w[4] === w[5]);
	const side = $derived(pick > 3 ? pick - 4 : pick >> 1); // 고른 선에 딸린 숨은 칸
	/* 적힌 숫자끼리 셈해도 맞는 자릿수. 작은 수는 둘째 자리까지만 적으면 곱셈이 어긋나 보인다 */
	const cut = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
	const fit = (out: number, calc: (r: (v: number) => number) => number) => [2, 3, 4].find((d) => cut(calc((v) => cut(v, d)), d) === cut(out, d)) ?? 4;
	const d1 = $derived(fit(g0, (r) => r(it.from) * r(it.slope) * r(it.into)));
	const d2 = $derived(fit(b.h[side], (r) => r(b.y) * r(slope(a.y)) * r(w[4 + side])));
	const d3 = $derived(fit(w[pick] - LR * g0, (r) => r(w[pick]) - LR * r(g0)));
	const par = (v: number, d = 2) => (v < 0 ? `(${fmt(v, d)})` : fmt(v, d));
	const to = (v: number, d = 2) => josa(fmt(v, d), '으로');
	const wide = $derived(screen.wide);
</script>

<Sim
	legend={[{ tone: 'model', text: '앞으로 가는 값 (굵을수록 큰 가중치)', mark: 'line' }, { tone: 'err', text: '뒤로 가는 탓 (굵을수록 큰 탓)', mark: 'line' }, { tone: 'hand', text: '고른 선 (눌러서 바꿈)', mark: 'line' }]}
	predict={{
		ask: '역전파로 탓을 모두 나누고 나면 가중치 여섯 개는 어떻게 되어 있을까요?',
		options: ['모두 덜 틀리는 쪽으로 바뀌어 있다', '탓이 큰 것만 바뀌어 있다', '하나도 바뀌지 않았다'],
		answer: 2,
		because: '역전파는 어느 쪽으로 얼마나 고치면 되는지 계산할 뿐입니다. 그 숫자를 받아 가중치를 옮기는 일은 경사하강법이 따로 합니다.',
		check: '‘뒤로 한 층’을 세 번 눌러 자홍색 숫자가 다 나올 때까지 검은 가중치 숫자가 그대로인지 보고, 이어서 ‘한 번 고치기’를 눌러 견주어 보세요.'
	}}
	tries={[
		{ title: '가로로 들어오는 값을 0으로 놓기', look: '가로에서 나온 두 선의 탓이 0입니다. 답이 아무리 틀려도 지나간 값이 없는 선에는 탓이 없습니다. 세로에서 나온 두 선은 그대로 탓을 받습니다.', run: () => show(HOME, [0, -0.6], 0, 5) },
		{ title: '숨은 칸 1을 끝까지 누르기', look: '앞의 두 가중치를 3과 −3으로 키우니 숨은 칸 1의 값이 1.00에 붙었습니다. 탓 1.36이 이 칸까지 넘어왔지만 칸의 기울기가 거의 0이라 두 선에는 0.00만 남습니다. 이런 칸 앞에 있는 선은 좀처럼 배우지 못합니다.', run: () => show([3, -3, 0.2, -0.6, 1.6, -1.5], SPOT, 0, 5) },
		{ title: '두 숨은 칸을 똑같이 놓고 서른 번 고치기', look: '두 칸은 언제나 같은 탓을 받으니 서른 번을 고쳐도 서로 똑같습니다. 칸이 두 개여도 하나와 다름없습니다. 처음 가중치를 저마다 다르게 뿌려 두는 까닭입니다.', run: () => { show([0.5, -0.5, 0.5, -0.5, 0.7, 0.7], SPOT, 0, 5); quick = true; run.play(); } },
		{ title: '처음 자리에서 서른 번 고치기', look: '답이 0.60에서 −0.88까지 내려와 정답 −1에 다가갑니다. 틀린 만큼이 줄면서 탓도 줄어 자홍색 선이 가늘어집니다.', run: () => { show(HOME, SPOT, 2, 5); quick = true; run.play(); } }
	]}
	change={{ from: 'gradient-descent', text: '기울기를 따라 내려가는 방법이 아니라, 내려갈 때 쓸 기울기를 구하는 방법입니다.' }}
>
	{#snippet intro()}
		<p>점 하나의 가로와 세로 자리를 넣으면 동그라미인지 세모인지 답하는 신경망이 틀린 답을 냈습니다. 선 여섯 개가 함께 만든 답이라, 고치려면 먼저 저마다 얼마나 잘못했는지 탓을 나누어야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="pair">
			<div>
				<ol class="turns" aria-label="되풀이하는 차례">
					<li aria-current={phase === 1 || phase === 2 ? 'step' : undefined}>앞으로</li><li aria-current={phase > 2 ? 'step' : undefined}>뒤로</li><li aria-current={phase === 0 ? 'step' : undefined}>고치기</li>
				</ol>
				<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={wide ? 1.52 : 1.2} maxHeight={380} label="입력 두 개, 숨은 칸 두 개, 답 하나를 선 여섯 개로 이은 신경망">
					{#snippet children(s)}
						{const R = $derived(size(s))}
						{const gx = $derived(s.x(GX))}
						{const at = $derived(s.y(lift(a.y)))}
						{const goal = $derived(s.y(lift(c.t)))}
						{#each LINES as q, i (i)}
							{const r = $derived(road(s, i))}
							<g class="lane">
								{#if pick === i}<line class="halo" x1={r.ends[0].x} y1={r.ends[0].y} x2={r.ends[1].x} y2={r.ends[1].y} stroke-width={r.tb + (known(i) ? r.tm : 0) + 16} />{/if}
								<g class={['go', { wait: phase < (i > 3 ? 2 : 1) }]}><line x1={r.fore[0].x} y1={r.fore[0].y} x2={r.fore[1].x} y2={r.fore[1].y} stroke-width={r.tb} /><path d={r.foreHead} /></g>
								{#if known(i)}<g class="back"><line x1={r.rear[0].x} y1={r.rear[0].y} x2={r.rear[1].x} y2={r.rear[1].y} stroke-width={r.tm} /><path d={r.rearHead} /></g>{/if}
							</g>
						{/each}
						{#each LINES as q, i (i)}
							{const r = $derived(road(s, i))}
							<g {@attach openSvg} class={['road', { small: small(s) }]} role="button" tabindex="0" aria-pressed={pick === i} aria-label="{q.name} 선, 가중치 {fmt(w[i])}{known(i) ? `, 탓 ${fmt(b.w[i])}` : ''}" onclick={() => (pick = i)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick = i; } }}>
								<line class="hit" x1={r.ends[0].x} y1={r.ends[0].y} x2={r.ends[1].x} y2={r.ends[1].y} />
								<text class={['wt', { on: pick === i }]} x={r.wt.x} y={r.wt.y + 5}>{fmt(w[i])}</text>
								{#if known(i)}<text class="bl" x={r.bl.x} y={r.bl.y + 5}>{fmt(b.w[i])}</text>{/if}
							</g>
						{/each}
						{#each ['x', 'y'] as const as id, j (id)}
							<g transform="translate({s.x(XY[id][0])} {s.y(XY[id][1])})">
								<rect class="in" x={-R} y={-R * 0.72} width={2 * R} height={R * 1.44} rx="3" />
								<text class="v ink" y="5">{fmt(x[j], 1)}</text>
								<text class="name" y={j ? R * 0.72 + 19 : -R * 0.72 - 9}>{j ? '세로' : '가로'}</text>
							</g>
						{/each}
						<!-- 답이 어디쯤인지 보이는 자 -->
						<line class="rule" x1={gx} x2={gx} y1={s.y(lift(1))} y2={s.y(lift(-1))} />
						{#each [1, 0, -1] as v (v)}<line class="rule" x1={gx - 5} x2={gx + 5} y1={s.y(lift(v))} y2={s.y(lift(v))} />{#if v !== c.t}<text class="tick" x={gx + 11} y={s.y(lift(v)) + 4}>{v}</text>{/if}{/each}
						{#if first && phase > 1}<circle class="was" cx={gx} cy={s.y(lift(first.y))} r="6" />{/if}
						{#if phase > 1}
							<line class="wire" x1={s.x(XY.o[0]) + R + 3} y1={s.y(0.5)} x2={gx} y2={at} />
							<line class="miss" x1={gx} x2={gx} y1={at} y2={goal} />
							<circle class="mine" cx={gx} cy={at} r="7" />
							<text class="gap" x={gx + 12} y={Math.min((at + goal) / 2, goal - 48)}>{#if !small(s)}<tspan x={gx + 12}>틀린 만큼</tspan>{/if}<tspan class="big" x={gx + 12} dy={small(s) ? 0 : 19}>{fmt(a.e)}</tspan></text>
						{/if}
						<circle class="goal" cx={gx} cy={goal} r="7" />
						<text class="end" x={gx + 13} y={goal + 5}>정답 {fmt(c.t, 0)}</text>
						{#each cells as n (n.id)}
							<g transform="translate({s.x(XY[n.id][0])} {s.y(XY[n.id][1])})">
								{#if n.hit}<circle class="ring" r={R + 2 + thin(n.g) / 2} stroke-width={thin(n.g)} />{/if}
								<circle class={['cell', { blank: !n.on }]} r={R} />
								<text class="v" y="5">{n.on ? fmt(n.v) : '–'}</text>
								<text class="name" y={n.up ? -R - 14 : R + 25}>{n.name}</text>
								{#if n.hit}<text class="bl" y={n.id === 'o' ? R + 27 : n.up ? -R - 32 : R + 43}>탓 {fmt(n.g)}</text>{/if}
							</g>
						{/each}
					{/snippet}
				</Plot>
				<div class="eq">
					<p>고른 선<b>{LINES[pick].name}</b></p>
					<div><b class="num k-err">{known(pick) ? fmt(g0, d1) : '–'}</b><span>이 선의 탓</span></div><i>=</i>
					<div><b class="num k-err">{phase >= (pick > 3 ? 3 : 4) ? fmt(it.from, known(pick) ? d1 : 2) : '–'}</b><span>넘어온 탓</span></div><i>×</i>
					<div><b class="num">{phase >= (pick > 3 ? 2 : 1) ? fmt(it.slope, known(pick) ? d1 : 2) : '–'}</b><span>칸의 기울기</span></div><i>×</i>
					<div><b class="num k-model">{pick < 4 || phase > 0 ? fmt(it.into, known(pick) ? d1 : 2) : '–'}</b><span>들어온 값</span></div>
				</div>
			</div>
			<div>
				<Plot x={[-3, 3]} y={[0, 2.08]} aspect={wide ? 0.8 : 1.75} maxHeight={350} draw={curve} xlabel="고른 선의 가중치" ylabel="틀린 정도" xticks={[-3, -2, -1, 0, 1, 2, 3]} yticks={[0, 0.5, 1, 1.5, 2]} label="고른 가중치를 바꿀 때 틀린 정도가 그리는 곡선">
					{#snippet children(s)}
						{const t = $derived(tag(s, 96))}
						{#if known(pick)}<text class="bl" x={t.x} y={t.y} style:text-anchor={t.anchor}>기울기 {fmt(g0)}</text>
						{:else if !touched && run.count === 0}<text class="pull" x={t.x} y={t.y} style:text-anchor={t.anchor}>끌어 보세요</text>{/if}
						<Handle {s} axis="x" x={w[pick]} y={a.L} label="{LINES[pick].name} 선의 가중치" onmove={(p) => turn(p.x)} />
					{/snippet}
				</Plot>
				<p class="cap"><span class="k-model">파란 곡선</span>은 이 가중치만 바꿔 가며 앞으로 계산한 틀린 정도입니다. <span class="k-err">자홍색 직선</span>은 뒤에서 온 탓을 기울기로 삼아 그은 선입니다.</p>
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 보기" step={NEXT[phase]} always />
		<Slider label="고른 선의 가중치" value={w[pick]} min={-3} max={3} step={0.05} f={(v) => fmt(v)} onchange={turn} />
	{/snippet}

	{#snippet now()}
		{#if phase === 0 && old}
			<p>여섯 선을 모두 탓의 반대쪽으로 조금씩 옮겼습니다. 고른 선은 {fmt(old[pick])}에서 <b class="num">{to(w[pick])}</b> 바뀌었습니다.</p>
			<p>가중치가 바뀌었으니 왼쪽부터 다시 계산해야 합니다.</p>
		{:else if phase === 1}
			<p>새 가중치로 숨은 칸 두 개의 값을 구했습니다. 다음은 답을 구할 차례입니다.</p>
		{:else if first && (phase === 2 || run.playing || run.done)}
			<p><b class="num">{fixes}</b>번 고쳤습니다. 답은 {fmt(first.y)}에서 <b class="num">{to(a.y)}</b>, 틀린 정도는 {fmt(first.L)}에서 <b class="num">{to(a.L)}</b> 줄었습니다.</p>
			{#if twin}<p>두 숨은 칸에 붙은 가중치는 여전히 서로 똑같습니다.</p>{:else if phase === 2}<p>값이 달라졌으니 탓도 처음부터 다시 나누어야 합니다.</p>{/if}
		{:else if phase === 2}
			<p>이 점은 세모라서 −1이 나와야 하는데 신경망은 <b class="num">{fmt(a.y)}</b>{josa(fmt(a.y), '이라').slice(fmt(a.y).length)}고 답했습니다. 틀린 만큼은 {fmt(a.e)}입니다.</p>
			<p>어느 선의 탓인지는 아직 모릅니다.</p>
		{:else if a.e < 0.06}
			<p>답이 <b class="num">{fmt(a.y)}</b>{josa(fmt(a.y), '이라').slice(fmt(a.y).length)}서 정답 −1과 거의 같습니다. 틀린 만큼이 {fmt(a.e)}뿐이니 나눌 탓도 거의 없습니다.</p>
		{:else if phase === 3}
			<p>답 칸의 탓은 틀린 만큼과 같은 <b class="num">{fmt(b.y)}</b>입니다. 양수라서, 답을 키우면 더 틀리고 줄이면 덜 틀립니다.</p>
		{:else if phase === 4}
			<p>탓이 선을 거슬러 숨은 칸으로 넘어왔습니다. 숨은 칸 1은 <b class="num">{fmt(b.h[0])}</b>, 숨은 칸 2는 <b class="num">{fmt(b.h[1])}</b>입니다.</p>
			<p>{w[4] < 0 || w[5] < 0 ? '가중치가 음수인 선을 건너면 탓의 부호가 뒤집힙니다.' : '가중치가 큰 선을 건너면 탓도 커집니다.'}</p>
		{:else}
			<p>여섯 선의 탓이 모두 나왔습니다. 가장 큰 것은 ‘{LINES[top].name}’의 {fmt(b.w[top])}입니다.{top !== fat ? ' 가중치가 가장 큰 선은 아닙니다.' : ''}</p>
			{#if Math.abs(g0) < 0.005}
				<p>고른 선을 0.01 키워 다시 계산해도 틀린 정도는 {fmt(a.L, 3)} 그대로입니다. 탓도 {fmt(g0)}입니다.</p>
			{:else}
				<p>고른 선을 0.01 키워 앞으로 다시 계산하면 틀린 정도가 {fmt(a.L, 4)}에서 {to(a.L + swung.g[pick] * 0.01, 4)} 변합니다. 변한 만큼을 0.01로 나누면 <b class="num">{fmt(swung.g[pick], 3)}</b>입니다. 뒤에서부터 곱해 온 탓 <b class="num">{fmt(g0, 3)}</b>{josa(fmt(g0, 3), '과').slice(fmt(g0, 3).length)} 거의 같습니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p><b>앞으로</b> 갈 때는 들어온 값에 선마다 붙은 가중치를 곱하고, 칸에서 모두 더한 뒤 −1과 1 사이로 누릅니다. 마지막 칸의 값이 답이고, 여기서 정답을 뺀 것이 틀린 만큼입니다.</p>
		<p><b>뒤로</b> 갈 때는 탓을 나릅니다. 어떤 값의 <b>탓</b>은 그 값을 조금 키울 때 틀린 정도(손실)가 변하는 빠르기, 곧 기울기입니다. 틀린 정도를 틀린 만큼의 제곱의 절반으로 정해 두면 답 칸의 탓이 틀린 만큼과 같아집니다. 여기에 칸의 기울기와 선으로 들어온 값을 곱하면 그 선의 탓이 됩니다. 들어온 값 대신 가중치를 곱하면 왼쪽 칸의 탓이 되고, 거기서 같은 일을 되풀이합니다.</p>
		<p>탓이 모두 나오면 경사하강법이 가중치를 탓의 반대쪽으로 조금 옮깁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\err{\frac{\partial L}{\partial w}}&=\err{\delta}\,(1-h^2)\,\model{a}\\&=\err{\live{d}{0}}\times\live{s}{0}\times\model{\live{x}{0}}\\&=\err{\live{g}{0}}\end{aligned}`} live={{ d: par(it.from, d1), s: par(it.slope, d1), x: par(it.into, d1), g: fmt(g0, d1) }} say="선의 탓은 넘어온 탓 델타 곱하기 1 빼기 h의 제곱 곱하기 들어온 값 a">
			고른 선 ‘{LINES[pick].name}’의 탓입니다. ∂L/∂w는 가중치 w를 조금 키울 때 틀린 정도 L이 변하는 빠르기를 뜻합니다. <span class="k-err">δ</span>는 선 끝의 칸까지 넘어온 탓, h는 그 칸의 값, <span class="k-model">a</span>는 선으로 들어온 값입니다. 1−h²는 칸의 기울기, 곧 칸에 모인 합을 조금 키울 때 칸의 값이 변하는 빠르기입니다(누르는 함수가 tanh일 때). 칸의 값이 −1이나 1에 붙으면 0에 가까워집니다.
		</Formula>
		<Formula html={tex`\begin{aligned}\err{\delta_{\text{왼쪽}}}&=\err{\delta_{\text{오른쪽}}}\,(1-h^2)\,\model{w}\\&=\err{\live{d}{0}}\times\live{s}{0}\times\model{\live{w}{0}}\\&=\err{\live{g}{0}}\end{aligned}`} live={{ d: par(b.y, d2), s: par(slope(a.y), d2), w: par(w[4 + side], d2), g: fmt(b.h[side], d2) }} say="왼쪽 칸의 탓은 오른쪽 칸의 탓 곱하기 1 빼기 h의 제곱 곱하기 가중치 w">
			탓이 답 칸에서 숨은 칸 {side + 1}로 넘어가는 셈입니다. 이번에는 들어온 값 대신 <span class="k-model">가중치 w</span>를 곱합니다. 층이 더 있어도 이 곱셈을 왼쪽으로 이어 가면 되고, 이미 구한 탓을 다시 쓰니 처음부터 셀 필요가 없습니다.
		</Formula>
		<Formula html={tex`\begin{aligned}\model{w}\ &\leftarrow\ \model{w}-\eta\,\err{\frac{\partial L}{\partial w}}\\&=\model{\live{w}{0}}-0.2\times\err{\live{g}{0}}=\model{\live{n}{0}}\end{aligned}`} live={{ w: fmt(w[pick], d3), g: par(g0, d3), n: fmt(w[pick] - LR * g0, d3) }} say="가중치에서 학습률 에타 곱하기 탓을 뺀 값으로 가중치를 바꾼다">
			‘한 번 고치기’가 하는 경사하강법입니다. 탓에 학습률 η를 곱해 뺍니다. 여기서는 η를 0.2로 두었습니다. 가중치는 이때만 바뀝니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div class="scroll"><table class="tbl">
			<thead><tr><th scope="col">선</th><th scope="col" class="n">0.01 키워 잰 기울기</th><th scope="col" class="n">역전파로 구한 탓</th></tr></thead>
			<tbody>{#each LINES as q, i (i)}<tr><th scope="row">{q.name}</th><td class="n">{fmt(swung.g[i], 3)}</td><td class="n">{fmt(b.w[i], 3)}</td></tr>{/each}</tbody>
			<tfoot><tr><th scope="row">계산한 횟수</th><td class="n">앞으로 {swung.passes}번</td><td class="n">앞으로 1번, 뒤로 1번</td></tr></tfoot>
		</table></div>
		<p class="note">선을 하나씩 키워 가며 재려면 원래 값으로 한 번, 선마다 한 번씩 앞으로 계산해야 합니다. 가중치가 100만 개면 100만 1번입니다. 역전파는 가중치가 아무리 많아도 앞으로 한 번, 뒤로 한 번에 모든 탓을 구합니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>탓은 지금 자리에서 조금 움직일 때만 맞습니다. 가중치를 크게 바꾸면 곡선이 휘어서 직선과 멀어집니다. 또 칸의 기울기는 1보다 클 수 없어서, 층을 많이 지날수록 탓이 자꾸 작아져 앞쪽 선이 잘 배우지 못하기도 합니다.</p>
		<p>그림에서는 숫자를 줄이려고 칸마다 더하는 수(편향)를 뺐고 점도 하나만 넣었습니다. 실제로는 점 여러 개의 탓을 평균 내어 한 번에 고칩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>바탕이 되는 계산법은 1970년 핀란드 헬싱키 대학의 린나인마가 쓴 석사 논문에 이미 나왔습니다. 계산하면서 생긴 반올림 오차가 답에 얼마나 번지는지 계산하려던 것입니다. 1986년 데이비드 루멜하트, 제프리 힌턴, 로널드 윌리엄스가 신경망의 출력과 정답의 차이를 줄이는 학습 방법으로 『네이처』에 발표하면서 널리 알려졌습니다.</p>
	{/snippet}
</Sim>

<style>
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 14px 22px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 640px) { .pair { grid-template-columns: minmax(0, 1fr) 256px; } }
	.turns { display: flex; gap: 6px; list-style: none; margin: 0; padding: 0; font-size: 14px; line-height: 1.5; color: var(--ink3); }
	.turns li:not(:last-child)::after { content: '→'; margin-left: 6px; color: var(--ink3); font-weight: 400; }
	.turns [aria-current] { color: var(--ink); font-weight: 650; }
	.lane { pointer-events: none; }
	.halo { stroke: var(--hand); stroke-opacity: 0.24; stroke-linecap: round; }
	.go line { stroke: var(--model); } .go path { fill: var(--model); }
	.wait { opacity: 0.35; }
	.back line { stroke: var(--err); } .back path { fill: var(--err); }
	.road { cursor: pointer; outline: none; }
	.hit { stroke: transparent; stroke-width: 34; stroke-linecap: round; }
	.road:hover .hit, .road:focus-visible .hit { stroke: var(--hand); stroke-opacity: 0.14; }
	text { text-anchor: middle; font-size: 14px; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; font-variant-numeric: tabular-nums; pointer-events: none; }
	.wt { fill: var(--ink); font-weight: 600; }
	.wt.on { fill: var(--hand-ink); font-weight: 700; }
	.bl { fill: var(--err-ink); font-weight: 650; }
	.small text { font-size: 13px; }
	.pull { fill: var(--hand-ink); font-weight: 600; }
	.in { fill: var(--paper); stroke: var(--ink2); stroke-width: 1.5; }
	.cell { fill: var(--model-wash); stroke: var(--model); stroke-width: 2; }
	.blank { fill: var(--paper); stroke: var(--rule2); }
	.ring { fill: none; stroke: var(--err); }
	.v { font-size: 15px; font-weight: 650; fill: var(--ink); stroke: none; }
	.name { fill: var(--ink2); }
	.rule { stroke: var(--rule2); stroke-width: 1.5; }
	.tick { text-anchor: start; font-size: 12px; fill: var(--ink3); }
	.wire { stroke: var(--model); stroke-width: 1.5; stroke-dasharray: 3 4; }
	.miss { stroke: var(--err); stroke-width: 7; }
	.mine { fill: var(--model); stroke: var(--paper); stroke-width: 2; }
	.goal { fill: var(--good); stroke: var(--paper); stroke-width: 2; }
	.was { fill: var(--paper); stroke: var(--model); stroke-width: 1.5; stroke-dasharray: 2 2; }
	.gap, .end { text-anchor: start; }
	.gap { fill: var(--err-ink); font-size: 13px; }
	.big { font-size: 16px; font-weight: 700; }
	.end { fill: var(--good-ink); font-size: 13px; font-weight: 600; }
	.eq { display: flex; flex-wrap: wrap; align-items: end; gap: 4px 12px; margin-top: 4px; padding-top: 10px; border-top: 1px solid var(--rule); }
	.eq p { margin: 0 14px 0 0; font-size: 13px; line-height: 1.4; color: var(--ink3); }
	.eq p b { display: block; font-size: 15px; color: var(--hand-ink); }
	.eq div { display: grid; justify-items: center; }
	.eq div b { font-size: 20px; line-height: 1.25; font-variant-numeric: tabular-nums; }
	.eq div span { font-size: 13px; line-height: 1.4; color: var(--ink3); }
	.eq i { font-style: normal; font-size: 18px; line-height: 1.4; padding-bottom: 18px; color: var(--ink3); }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	tfoot th, tfoot td { font-weight: 650; }
	@media (max-width: 560px) { .eq { justify-content: space-between; gap: 4px; } .eq p { flex: 1 0 100%; } .eq p b { display: inline; margin-left: 8px; } }
</style>
