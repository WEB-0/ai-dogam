<script lang="ts">
	import { Sim, Plot, Player, Slider, Btn, Chart, Formula, Runner, screen, openSvg, tex, rng, fmt, josa, clamp, alpha, mark, text, type Scale } from '#kit';
	import { answer, DOTS, EDGE, H, half, learn, make, newGap, scatter, seenGap, STEPS, toss, truth, type Net, type Pt } from './algo.ts';
	import { FRESH, SEEN, TIMES, WINS } from './runs.ts';

	const HOME = 2, TOP = 2.35, LURE = 5, TEN = 160, BACK = 0.6 * STEPS; // BACK: 점을 옮기면 이 걸음부터 이어서 배운다
	let seed = $state(HOME);
	let pts = $state.raw<Pt[]>(scatter(1000 + HOME));
	let tenth = $state(5); // 끄는 비율, 열에 몇
	const p = $derived(tenth / 10);
	let all = $state.raw<Net>(make(HOME)); // 모두 켜고 배우는 신경망
	let some = $state.raw<Net>(make(HOME)); // 끄며 배우는 신경망
	let dice = rng(77 + HOME);
	let mask = $state.raw<Uint8Array | null>(null); // 이번 걸음에 켜진 칸. 답을 낼 때는 null
	let cut = $state.raw<Uint8Array | null>(null); // 다 배운 뒤 두 신경망에서 똑같이 끈 칸
	let moved = $state<number | null>(null); // 독자가 옮긴 점
	let touched = $state(false);
	const many = $derived(pts.length > DOTS);

	/* 처음 다섯 걸음은 하나씩 보여 주고, 그 뒤로는 한 번에 여러 걸음씩 배운다 */
	let pace = 1, beat = 0, swift = false, after: (() => void) | null = null;
	const done = new Map<number, Net>(); // 지금 점으로 이미 다 배워 둔 비율
	const run = new Runner({
		rate: 2.5,
		step() {
			const solo = !run.playing, slow = !solo && !swift && some.t < 5, from = performance.now();
			if (!solo && !slow) pace = Math.min(60, pace * 1.3 + 0.4);
			let on = mask;
			/* 느린 기기에서도 끊기지 않게 한 번에 7ms 까지만 배운다. 제비는 차례대로 뽑으니 끝난 모습은 같다 */
			for (let i = solo || slow ? 1 : Math.floor(pace); i > 0 && performance.now() - from < 7; i--) {
				if (all.t < STEPS) learn(all, pts);
				if (some.t < STEPS) { on = toss(dice, p); learn(some, pts, p ? on : null, 1 / (1 - p)); }
			}
			all = { ...all }; some = { ...some }; cut = null; run.rate = slow ? 2.5 : 30;
			if (solo || slow || beat++ % 8 === 0) mask = on; // 너무 빨리 깜박이지 않게
			if (all.t < STEPS || some.t < STEPS) return true;
			mask = null; done.set(tenth, some); after?.(); after = null;
			return false;
		},
		reset() { fresh(scatter(1000 + seed)); }
	});
	const first = () => (p ? toss(rng(77 + seed), p) : null);
	/** 점을 새로 놓고 두 신경망을 배우기 전으로 */
	function fresh(q: Pt[]) { run.pause(); pts = q; moved = null; done.clear(); all = make(seed); some = make(seed); dice = rng(77 + seed); cut = null; after = null; mask = first(); swift = false; pace = 1; beat = 0; run.count = 0; run.done = false; run.rate = 2.5; }
	fresh(scatter(1000 + HOME));
	function hurry(from: number) { swift = true; pace = from; run.done = false; run.rate = 30; run.play(); }
	function setRate(v: number) {
		tenth = v; cut = null; after = null; dice = rng(77 + seed);
		const old = done.get(v);
		some = old ?? make(seed); mask = old ? null : first();
		if (all.t === 0) return;
		if (old && all.t >= STEPS) { run.pause(); run.done = true; } else hurry(20);
	}
	function another() { seed++; const q = many ? scatter(1000 + seed, TEN) : scatter(1000 + seed); fresh(q); hurry(1); }
	/** 다 배운 두 신경망에서 똑같은 자리의 절반을 끈다 */
	const chop = () => { cut = half(rng(500)); };
	/** 해 보기: 정해진 자리에서 처음부터 빨리 배운다 */
	function show(v: number, q: Pt[] = scatter(1000 + HOME), then?: () => void) { run.pause(); seed = HOME; tenth = v; touched = true; fresh(q); after = then ?? null; hurry(1); }

	/* 점 끌기. 배운 뒤라면 지금 자리에서 이어서 배운다 */
	let held = $state<number | null>(null);
	function put(i: number, x: number, y: number) {
		pts = pts.map((q, k) => (k === i ? { x: clamp(x, -EDGE, EDGE), y: clamp(y, -TOP + 0.15, TOP - 0.15) } : q)); moved = i; touched = true; cut = null; after = null; done.clear();
		if (all.t === 0) return;
		all.t = Math.min(all.t, BACK); some.t = Math.min(some.t, BACK); hurry(30);
	}
	function grab(e: PointerEvent, i: number) { held = i; (e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault(); }
	function pull(e: PointerEvent, i: number, s: Scale) { if (held !== i) return; const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); put(i, s.ix(((e.clientX - b.left) / b.width) * s.w), s.iy(((e.clientY - b.top) / b.height) * s.h)); }
	function key(e: KeyboardEvent, i: number) { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key]; if (!d) return; e.preventDefault(); put(i, pts[i].x + d[0] * 0.1, pts[i].y + d[1] * 0.2); }

	/* 두 신경망의 답과 틀린 만큼 */
	const XS = Array.from({ length: 201 }, (_, i) => -EDGE + (2 * EDGE * i) / 200);
	const up = $derived(cut ? 2 : 1);
	const sides = $derived([all, some].map((n, i) => ({
		id: i, name: i ? ' 끄고 배우기' : '모두 켜고 배우기', on: cut ?? (i ? mask : null),
		line: XS.map((x) => answer(n, x, cut, up)), at: pts.map((q) => answer(n, q.x, cut, up)), seen: seenGap(n, pts, cut, up), fresh: newGap(n, cut, up)
	})));
	const [L, R] = $derived(sides);
	const dark = $derived(mask ? H - mask.reduce((a, v) => a + v, 0) : 0);

	function curve(g: CanvasRenderingContext2D, s: Scale, q: (typeof sides)[number]) {
		const c = s.c, X = s.x, Y = (v: number) => clamp(s.y(v), -999, 1999);
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip(); g.lineJoin = 'round';
		g.fillStyle = alpha(c.err, 0.2); g.beginPath(); XS.forEach((x, i) => (i ? g.lineTo(X(x), Y(q.line[i])) : g.moveTo(X(x), Y(q.line[i])))); for (let i = XS.length - 1; i >= 0; i--) g.lineTo(X(XS[i]), Y(truth(XS[i]))); g.fill();
		g.strokeStyle = c.good; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); XS.forEach((x, i) => (i ? g.lineTo(X(x), Y(truth(x))) : g.moveTo(X(x), Y(truth(x))))); g.stroke(); g.setLineDash([]);
		g.strokeStyle = c.err; g.lineWidth = many ? 1 : 2; g.beginPath(); pts.forEach((d, i) => { g.moveTo(X(d.x), Y(d.y)); g.lineTo(X(d.x), Y(q.at[i])); }); g.stroke();
		g.strokeStyle = c.model; g.lineWidth = 2.5; g.beginPath(); XS.forEach((x, i) => (i ? g.lineTo(X(x), Y(q.line[i])) : g.moveTo(X(x), Y(q.line[i])))); g.stroke();
		if (many) for (const d of pts) mark(g, X(d.x), Y(d.y), 2.6, c.ink, c.paper);
		g.restore(); g.strokeStyle = c.rule2; g.lineWidth = 1; g.strokeRect(s.l + 0.5, s.t + 0.5, s.r - s.l - 1, s.b - s.t - 1);
	}
	/** 신경망: 위의 입력에서 칸으로, 칸에서 아래의 답으로. 꺼진 칸은 선도 없다 */
	function fan(g: CanvasRenderingContext2D, s: Scale, on: Uint8Array | null) {
		const c = s.c, w = s.r - s.l, h = s.b - s.t, n = H / 2, step = w / (n + 0.5), bw = step * 0.72, bh = Math.min(15, h * 0.17), mid = s.l + w / 2, y0 = s.t + 9, y1 = s.b - 9;
		const at = (k: number) => [s.l + step * (0.5 + Math.floor(k / 2) + (k % 2) * 0.5), s.t + h * (k % 2 ? 0.61 : 0.39)];
		g.strokeStyle = alpha(c.model, 0.34); g.lineWidth = 1; g.beginPath();
		for (let k = 0; k < H; k++) if (!on || on[k]) { const [x, y] = at(k); g.moveTo(mid, y0); g.lineTo(x, y); g.lineTo(mid, y1); }
		g.stroke();
		for (let k = 0; k < H; k++) {
			const [x, y] = at(k), lit = !on || on[k] === 1; g.beginPath(); g.roundRect(x - bw / 2, y - bh / 2, bw, bh, 2);
			g.fillStyle = lit ? c.model : c.paper; g.fill(); g.strokeStyle = lit ? c.paper : c.ink3; g.lineWidth = 1; g.setLineDash(lit ? [] : [2, 2]); g.stroke(); g.setLineDash([]);
		}
		mark(g, mid, y0, 5.5, c.ink, c.paper, 'square'); mark(g, mid, y1, 6, c.model, c.paper);
		const o = { size: wide ? 13 : 12, halo: c.paper }, lit = on ? on.reduce((a, v) => a + v, 0) : H;
		text(g, `켜진 칸 ${lit}개`, s.l + 1, y0, on ? c.ink : c.ink2, { ...o, weight: on ? 700 : 500 });
		text(g, '가로 자리', mid + 12, y0, c.ink2, o); text(g, '답한 높이', mid + 12, y1, c.ink2, o);
	}
	const chart = $derived([
		{ name: '처음 보는 자리', data: FRESH.map((v, i) => [i * 10, v] as const), tone: 'err' as const },
		{ name: '배운 점', data: SEEN.map((v, i) => [i * 10, v] as const), tone: 'ink2' as const, dash: true }
	]);
	const wide = $derived(screen.wide);
	const own = $derived(pts.reduce((a, q) => a + Math.abs(q.y - truth(q.x)), 0) / pts.length); // 정답 곡선이 배운 점에서 틀리는 만큼
	const grow = $derived(String(+(1 / (1 - p)).toFixed(2))); // 켜진 칸을 키우는 배수
	const pc = $derived(tenth * 10 + '%');
	const far = (q: (typeof sides)[number]) => (moved === null ? 0 : Math.abs(q.at[moved] - pts[moved].y));
</script>

<Sim
	legend={[{ tone: 'ink', text: '배운 점' }, { tone: 'model', text: '신경망의 답', mark: 'line' }, { tone: 'good', text: '정답 곡선', mark: 'dash' }, { tone: 'err', text: '배운 점에서 틀린 만큼', mark: 'line' }, { tone: 'err', text: '처음 보는 자리에서 틀린 만큼', mark: 'area' }]}
	predict={{
		ask: '한 신경망은 배운 점을 모두 맞히고, 다른 신경망은 배운 점도 조금씩 틀립니다. 처음 보는 자리에서는 어느 쪽이 덜 틀릴까요?',
		options: ['배운 점을 모두 맞힌 쪽', '배운 점도 조금씩 틀린 쪽', '둘이 비슷하다'],
		answer: 1,
		because: `배운 점은 저마다 흔들려 있습니다. 모두 맞힌 쪽은 흔들린 만큼까지 외우느라 점과 점 사이에서 곡선이 튑니다. 점 묶음 ${TIMES}개로 해 보니 처음 보는 자리에서 틀린 만큼은 모두 맞힌 쪽이 평균 ${fmt(FRESH[0])}, 조금씩 틀린 쪽이 ${fmt(FRESH[5])}입니다.`,
		check: '‘학습시키기’를 누르고, 다 배운 뒤 두 그림 아래의 막대를 견주어 보세요.'
	}}
	tries={[
		{ title: '끄는 비율을 90%로 올리기', look: '걸음마다 다섯 칸 안팎만 남으니 곡선이 거의 펴집니다. 배운 점에서도 처음 보는 자리에서도 모두 켜고 배운 쪽보다 더 틀립니다. 너무 많이 끄면 배우지 못합니다.', run: () => show(9) },
		{ title: '다 배운 뒤 둘 다 절반을 꺼 보기', look: '모두 켜고 배운 쪽은 곡선이 그림 밖으로 튀어 나가고, 끄며 배운 쪽은 거의 그대로입니다. 왼쪽 칸들은 서로 기대어 답을 만들었고, 오른쪽 칸들은 짝이 없어도 답을 내도록 배웠습니다.', run: () => show(5, undefined, chop) },
		{ title: '점 하나를 높이 끌어 올리기', look: '왼쪽 곡선은 그 점 하나를 지나려고 뾰족하게 솟습니다. 오른쪽 곡선은 조금 들릴 뿐 점까지 따라가지 않습니다.', run: () => { show(5, scatter(1000 + HOME).map((q, i) => (i === LURE ? { x: q.x, y: 1.6 } : q))); moved = LURE; } },
		{ title: '점을 열 배로 늘리기', look: '점이 160개면 흔들린 것까지 다 외울 수 없어서 모두 켜고 배운 곡선도 얌전해집니다. 이때는 절반을 끈 쪽이 오히려 더 틀립니다. 드롭아웃은 점이 모자랄 때 쓸모가 큽니다.', run: () => show(5, scatter(1000 + HOME, TEN)) }
	]}
	change={{ from: 'mlp', text: '숨은 칸을 늘 모두 쓰지 않고, 한 걸음 배울 때마다 몇 칸씩 쉬게 합니다.' }}
	pre="식 옆의 그래프와 ‘먼저 예상하기’의 답에 나오는 평균(점 묶음 {TIMES}개로 저마다 배운 값)"
>
	{#snippet intro()}
		<p>매끄러운 곡선에서 고른 점 {DOTS}개가 저마다 위아래로 조금씩 흔들렸습니다. 숨은 칸이 많은 신경망은 흔들린 만큼까지 외워 버립니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			{#each sides as q (q.id)}
				<div>
					<p class="ttl">{#if q.id}<b class="k-hand">{pc}</b>{/if}{q.name}</p>
					<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={4} maxHeight={wide ? 104 : 76} draw={(g, s) => fan(g, s, q.on)} label="숨은 칸 {H}개가 두 줄로 선 신경망. {q.on ? `${H - q.on.reduce((a, v) => a + v, 0)}개가 꺼져 있음` : '모두 켜져 있음'}" />
					<Plot x={[-EDGE, EDGE]} y={[-TOP, TOP]} axes={false} aspect={wide ? 1.42 : 1.05} maxHeight={290} draw={(g, s) => curve(g, s, q)} label="배운 점과 신경망의 답, 정답 곡선">
						{#snippet children(s)}
							{#if !many}
								{#each pts as d, i (i)}
									<g {@attach openSvg} class={['pt', { held: held === i }]} transform="translate({s.x(d.x)} {s.y(d.y)})" tabindex={i === LURE ? 0 : -1} role="slider" aria-label="배운 점 {i + 1}" aria-valuenow={d.y} aria-valuetext="높이 {fmt(d.y)}" onpointerdown={(e) => grab(e, i)} onpointermove={(e) => pull(e, i, s)} onpointerup={() => (held = null)} onpointercancel={() => (held = null)} onkeydown={(e) => key(e, i)}>
										<circle class="hit" r={wide ? 16 : 12} />
										{#if (i === LURE && !touched) || held === i || (moved === i && held === null)}<circle class="lure" r={wide ? 9 : 7.5} />{/if}
										<circle class="dot" r={wide ? 5 : 4} />
									</g>
								{/each}
								{#if !touched && q.id === 0}<text class="pull" x={s.x(pts[LURE].x) + 15} y={s.y(pts[LURE].y) + 5}>끌어 보세요</text>{/if}
							{/if}
						{/snippet}
					</Plot>
					<div class="gap">
						<span>배운 점{wide ? '에서 평균' : ''}</span><i style:--v={Math.min(1, q.seen / 0.8)}></i><b class="num">{fmt(q.seen)}</b>
						<span>처음 보는 자리{wide ? '에서 평균' : ''}</span><i style:--v={Math.min(1, q.fresh / 0.8)}></i><b class="num">{fmt(q.fresh)}</b>
					</div>
				</div>
			{/each}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 걸음" always />
		<Slider label="걸음마다 끄는 비율" value={tenth} min={0} max={9} step={1} f={(v) => v * 10 + '%'} ends={['끄지 않는다', '거의 다 끈다']} onchange={setRate} />
		<Btn onclick={another}>다른 점으로 다시</Btn>
	{/snippet}

	{#snippet now()}
		{#if cut}
			<p>두 신경망에서 똑같은 자리의 칸 {H / 2}개를 끄고, 남은 칸의 값을 두 배로 키웠습니다.</p>
			<p>처음 보는 자리에서 모두 켜고 배운 쪽은 평균 <b class="num">{fmt(L.fresh)}</b>, 끄며 배운 쪽은 <b class="num">{fmt(R.fresh)}</b> 틀립니다.</p>
		{:else if all.t === 0}
			<p>아직 배우지 않아 두 곡선이 점과 상관없이 놓여 있습니다. 두 신경망은 칸 {H}개의 처음 값까지 똑같습니다.</p>
			<p>{tenth ? `오른쪽은 첫 걸음에 칸 ${dark}개를 끕니다. 칸마다 따로 제비를 뽑으니 꼭 ${pc}가 되지는 않습니다.` : '끄는 비율이 0이라 오른쪽도 칸을 모두 씁니다.'}</p>
		{:else if !run.done}
			<p><b class="num">{some.t}</b>걸음째입니다. {tenth ? `오른쪽은 이번에 칸 ${josa(dark + '개', '을')} 끄고 나머지 ${H - dark}개로만 배웠습니다.` : '오른쪽도 칸을 모두 켜고 배웁니다.'}</p>
			<p>처음 보는 자리에서 틀린 만큼은 왼쪽이 <b class="num">{fmt(L.fresh)}</b>, 오른쪽이 <b class="num">{fmt(R.fresh)}</b>입니다.</p>
		{:else if tenth === 0}
			<p>끄는 비율이 0이라 두 신경망이 똑같이 배웠습니다. 배운 점에서는 평균 {fmt(L.seen)}, 처음 보는 자리에서는 {fmt(L.fresh)} 틀립니다.</p>
		{:else}
			{#if moved !== null}<p>옮긴 점에서 왼쪽 곡선은 <b class="num">{fmt(far(L))}</b>, 오른쪽 곡선은 <b class="num">{fmt(far(R))}</b> 떨어져 있습니다.</p>{/if}
			<p>끄며 배운 쪽은 배운 점에서 평균 {fmt(R.seen)} 틀려 왼쪽({fmt(L.seen)})보다 못합니다. 처음 보는 자리에서는 <b class="num">{fmt(R.fresh)}</b>{josa(fmt(R.fresh), '으로').slice(fmt(R.fresh).length)} 왼쪽({fmt(L.fresh)})보다 {R.fresh < L.fresh ? '덜 틀립니다.' : '더 틀립니다.'}</p>
			{#if moved === null}<p>지금은 답을 내는 때라 오른쪽도 칸을 모두 켰습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>왼쪽 신경망은 언제나 숨은 칸 {H}개를 모두 씁니다. 두 줄로 그렸지만 한 층입니다. 오른쪽은 한 걸음 배울 때마다 제비를 뽑아 칸 몇 개를 끄고, 남은 칸만으로 답을 내고 남은 칸만 고칩니다. 이렇게 배우는 법이 드롭아웃입니다. 다 배우고 답을 낼 때는 칸을 모두 켭니다.</p>
		<p>칸이 많으면 여러 칸이 서로 맞물려 점 하나만 지나는 뾰족한 굽이를 만듭니다. 짝이 언제 꺼질지 모르면 그런 굽이는 오래가지 못하고, 짝이 없어도 쓸모 있는 완만한 굽이가 남습니다.</p>
		<p>점이 흔들려 있으니 <span class="k-good">정답 곡선</span>도 배운 점에서는 평균 <b class="num">{fmt(own)}</b> 틀립니다. 하나도 틀리지 않은 곡선은 흔들린 만큼까지 외운 것입니다. 그래서 처음 보는 자리에서는 흔들린 점이 아니라 정답 곡선과 견줍니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{배울 때}\quad \model{h_k}\ \rightarrow\ \begin{cases}0 & \text{확률 }\hand{\live{p}{0.5}}\\[4pt] \dfrac{\model{h_k}}{1-\hand{\live{p}{0.5}}}=\live{u}{2}\,\model{h_k} & \text{확률 }\live{q}{0.5}\end{cases}`} live={{ p: fmt(p, 1), q: fmt(1 - p, 1), u: grow }} say="배울 때 숨은 칸의 값은 끄는 비율의 확률로 0이 되고, 나머지 확률로 1 빼기 끄는 비율로 나눈 만큼 커진다">
			<span class="k-model">h<sub>k</sub></span>는 k번째 숨은 칸의 값입니다. 걸음마다 칸이 저마다 <span class="k-hand">끄는 비율</span>의 확률로 0이 됩니다. 켜진 칸은 빈자리를 메우려고 {grow}배로 키웁니다.
		</Formula>
		<Formula html={tex`\text{답할 때}\quad \text{답}=\sum_{k=1}^{48}v_k\,\model{h_k}+c`} say="답할 때는 숨은 칸 48개의 값에 가중치 v를 곱해 모두 더하고 c를 더한다">
			칸을 모두 켜고, 키우지 않은 값을 씁니다. 배울 때 한 칸이 내보낸 값을 평균 내면 {fmt(p, 1)}×0 + {fmt(1 - p, 1)}×h/{fmt(1 - p, 1)} = h라서 크기가 맞습니다. v와 c는 다층 신경망 편과 마찬가지로 칸마다 곱하는 수와 끝에 더하는 수입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="끄는 비율에 따라 평균 틀린 만큼" zero height={270} x={[0, 90]} xlabel="끄는 비율 (%)" ylabel="평균 틀린 만큼" vline={{ at: tenth * 10, text: `지금 ${pc}` }} series={chart} />
		<p class="note">점 묶음 {TIMES}개로 저마다 끝까지 배워 평균 낸 것입니다. 처음 보는 자리에서 끄지 않은 것보다 덜 틀린 것은 절반을 끄면 {TIMES}번 가운데 {WINS[5]}번, 70%를 끄면 {WINS[7]}번입니다. 한 번만 해 보면 거꾸로 나올 때도 있어서 여러 번 해 보고 견줍니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>알맞은 비율은 자료마다 달라서, 실제로는 떼어 둔 자료로 재어 보며 고릅니다. 걸음마다 일부만 배우니 같은 곳까지 가는 데 걸음도 더 듭니다. 이 그림은 한 걸음에 제비를 한 번만 뽑아 모든 점에 함께 썼지만, 원래 방법은 점마다 따로 뽑습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2012년 7월 제프리 힌턴과 동료들이, 큰 신경망이 훈련 자료에만 지나치게 맞춰지는 문제를 줄이려고 발표했습니다. 이들은 훈련할 때마다 숨은 층의 절반을 무작위로 쉬게 했습니다. 실험을 더해 정리한 논문은 2014년 학술지에 실렸습니다.</p>
	{/snippet}
</Sim>

<style>
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 28px; }
	.ttl { margin: 0 0 4px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	.pt { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.dot { fill: var(--ink); stroke: var(--paper); stroke-width: 1.5; }
	.lure { fill: none; stroke: var(--hand); stroke-width: 2.5; }
	.pt:hover .hit, .pt:focus-visible .hit { fill: var(--hand); opacity: 0.2; }
	.pull { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; pointer-events: none; }
	.gap { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 2px 10px; margin-top: 8px; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.gap i { height: 9px; background: linear-gradient(to right, var(--err) calc(var(--v) * 100%), var(--rule) 0); }
	.gap b { color: var(--ink); }
	@media (max-width: 560px) { .two { gap: 0 14px; } .ttl { font-size: 15px; } .gap { font-size: 13px; gap: 2px 6px; } }
</style>
