<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Formula, M, Runner, tex, itex, alpha, arrow, clamp, fmt, int, josa, mark, mix, pct, type Scale } from '#kit';
	import { sure } from '../../worlds/belief/sure';
	import { ask, crowd, epsilon, guess, missBy, MOST, reach, restore, sayYes, surveys, times, type Crowd } from './algo';

	/* 지어낸 학교. 씨앗은 이 조사가 보통 틀리는 만큼 틀리는 것으로 골랐다(아무렇게나 답할 확률 50%와 80%에서 평균의 0.6–1.3배) */
	const SIZES = [100, 400, 1600, 6400], SEEDS = [1704, 11, 38, 126], START = 0.3, PICK = 44, REPEAT = 200;

	let lie = $state(50); // 아무렇게나 답할 확률(%)
	let size = $state(0);
	let p = $state(START); // 진짜 비율
	let m = $state(1); // 한 사람에게 물은 횟수
	let pick = $state(PICK);

	const run = new Runner({ rate: 3, step() { m++; return m < MOST; }, reset() { m = 1; } });
	function set(l: number, s: number) { run.reset(); lie = l; size = 0; p = START; pick = PICK; if (s) grow(s); }

	const q = $derived(lie / 100), n = $derived(SIZES[size]), side = $derived(Math.sqrt(n)), k = $derived(Math.round(p * n));
	const kept: Crowd[] = [];
	const got = $derived(ask((kept[size] ??= crowd(n, SEEDS[size])), k, q, m));
	const share = $derived(got.total / (n * m)); // 모인 답 가운데 ‘예’
	const found = $derived(restore(share, q)); // 되살린 비율
	const off = $derived(found === null ? 0 : Math.abs(found - p));
	const again = $derived(surveys(n, k, q, m, REPEAT, 1));
	const miss = $derived(missBy(again, p));
	/* ‘예’라고 답한 횟수마다, 정말 ‘예’일 확률 */
	const odds = $derived(Array.from({ length: m + 1 }, (_, y) => guess(p, q, 2 * y - m)));
	const bare = (v: number) => v > 0.99 || v < 0.01; // 어느 쪽이든 99% 넘게 확신할 수 있으면 드러난 것으로 센다
	const known = $derived(got.yes.reduce((t, y) => t + (bare(odds[y]) ? 1 : 0), 0));
	const eps = $derived(epsilon(q));

	/* 고른 사람 */
	const fact = $derived(got.truth[pick] === 1), said = $derived(got.last[pick] === 1), loose = $derived(got.free[pick] === 1), yes = $derived(got.yes[pick]), hunch = $derived(odds[yes]);
	const span = $derived(reach(p, q, m));
	const word = (v: boolean) => (v ? '예' : '아니요');
	/** 사람 수를 바꾼다. 고른 사람은 그림의 같은 자리에서 사실과 답이 똑같은 사람으로 다시 고른다. 그래야 사람 수가 한 사람의 짐작을 바꾸지 않는다는 것이 보인다 */
	function grow(v: number) {
		const x = ((pick % side) + 0.5) / side, y = (Math.floor(pick / side) + 0.5) / side, was = { fact: got.truth[pick], said: got.last[pick], yes };
		size = v;
		let best = Infinity, who = 0;
		for (let i = 0; i < n; i++) {
			const far = Math.hypot(((i % side) + 0.5) / side - x, (Math.floor(i / side) + 0.5) / side - y) + (got.truth[i] === was.fact && got.last[i] === was.said ? 0 : 100) + 10 * Math.abs(got.yes[i] - was.yes);
			if (far < best) { best = far; who = i; }
		}
		pick = who;
	}

	/* 사람들이 앉은 칸. 화면의 점에 맞추어 칸 크기가 모두 같게 한다 */
	let pane = { w: 250, h: 250 };
	function seats(w: number, h: number) {
		const d = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, cell = Math.max(1, Math.floor((Math.min(w, h) * d) / side)) / d, mid = (v: number) => Math.round(((v - cell * side) / 2) * d) / d;
		return { d, cell, x: mid(w), y: mid(h) };
	}
	function sit(at: { x: number; y: number }) {
		const z = seats(pane.w, pane.h), i = (v: number, all: number, from: number) => clamp(Math.floor((1 + v * (all - 2) - from) / z.cell), 0, side - 1);
		pick = i(at.y, pane.h, z.y) * side + i(at.x, pane.w, z.x);
	}
	/** 사람들을 종류별로 모아 한꺼번에 그린다. 칸이 아주 작으면 네모로 */
	function people(g: CanvasRenderingContext2D, s: Scale, kind: Uint8Array, kinds: number, tone: (v: number, big: boolean) => [string, string]) {
		pane = { w: s.w, h: s.h };
		const z = seats(s.w, s.h), { cell, d } = z, r = cell * 0.35, w = Math.max(1, Math.round(cell * 0.74 * d)) / d, pad = Math.floor(((cell - w) / 2) * d) / d;
		const heap: number[][] = Array.from({ length: kinds }, () => []);
		kind.forEach((v, i) => heap[v].push(i));
		heap.forEach((ids, v) => {
			if (!ids.length) return;
			g.beginPath();
			for (const i of ids) {
				const x = z.x + (i % side) * cell, y = z.y + Math.floor(i / side) * cell;
				if (cell < 5) g.rect(x + pad, y + pad, w, w); else { g.moveTo(x + cell / 2 + r, y + cell / 2); g.arc(x + cell / 2, y + cell / 2, r, 0, 7); }
			}
			const [fill, edge] = tone(v, cell >= 8);
			g.fillStyle = fill; g.fill();
			if (cell >= 8) { g.strokeStyle = edge; g.lineWidth = cell > 16 ? 1.5 : 1.1; g.stroke(); }
		});
	}
	const plain = (s: Scale) => (v: number, big: boolean): [string, string] => (v ? [s.c.ink, s.c.ink] : [big ? s.c.paper : s.c.rule2, s.c.ink3]);
	const drawFact = (g: CanvasRenderingContext2D, s: Scale) => people(g, s, got.truth, 2, plain(s));
	const drawSaid = (g: CanvasRenderingContext2D, s: Scale) => people(g, s, got.last, 2, plain(s));
	const drawHunch = (g: CanvasRenderingContext2D, s: Scale) => people(g, s, got.yes, m + 1, (v, big) => [mix(big ? s.c.paper : s.c.rule2, s.c.model, odds[v]), mix(s.c.ink3, s.c.model, Math.min(1, odds[v] * 1.6))]);

	/* 비율의 자: 첫 줄은 모인 답, 둘째 줄은 되살린 비율, 바닥은 따로 해 본 조사들 */
	const LINE = [36, 66], ROOF = 86;
	function ruler(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, px = s.x(p), sx = s.x(share);
		if (again.length) {
			/* 나올 수 있는 값이 드문드문하면 값마다 한 무더기, 촘촘하면 점 하나 너비로 모아 쌓는다 */
			const D = s.w < 460 ? 4.6 : 6.4, gap = s.ux / (n * m * (1 - q)), sparse = gap >= D, per = sparse ? clamp(Math.floor((gap * 0.9) / D), 1, s.w < 460 ? 4 : 6) : 1, heap = new Map<number, { x: number; n: number }>();
			for (const v of again) { const x = s.x(v), key = Math.round(sparse ? v * 1e6 : (x - s.l) / D), o = heap.get(key); if (o) o.n++; else heap.set(key, { x: sparse ? x : s.l + key * D, n: 1 }); }
			const rows = Math.max(...[...heap.values()].map((o) => Math.ceil(o.n / per))), up = Math.min(D, (s.b - ROOF - D) / rows);
			g.fillStyle = alpha(c.model, 0.5); g.beginPath();
			for (const o of heap.values()) for (let i = 0; i < o.n; i++) {
				const row = Math.floor(i / per), here = Math.min(per, o.n - row * per), x = o.x + ((i % per) - (here - 1) / 2) * D, y = s.b - 1.5 - D / 2 - row * up;
				g.moveTo(x + D * 0.44, y); g.arc(x, y, D * 0.44, 0, 7);
			}
			g.fill();
		}
		g.strokeStyle = c.good; g.lineWidth = 2; g.beginPath(); g.moveTo(px, 20); g.lineTo(px, s.b); g.stroke();
		if (found !== null) {
			const fx = s.x(found);
			g.strokeStyle = c.err; g.lineWidth = 3.5; g.beginPath(); g.moveTo(fx, LINE[1]); g.lineTo(px, LINE[1]); g.stroke();
			arrow(g, sx, LINE[0] + 7, fx, LINE[1] - 9, c.ink3, 1.6, 6);
			mark(g, fx, LINE[1], 7, c.model, c.paper);
		}
		mark(g, sx, LINE[0], 5, c.ink, c.paper, 'diamond');
	}
	/** 점 옆의 글을 초록 선에서 먼 쪽에 붙인다. 자리가 없으면 초록 선 너머에 둔다 */
	function tag(s: Scale, v: number, width: number, gap: number): { x: number; a: 'start' | 'end' } {
		const x = s.x(v), px = s.x(p), right = v >= p;
		if (right ? x + gap + width < s.r + 8 : x - gap - width > s.l - 1) return right ? { x: x + gap, a: 'start' } : { x: x - gap, a: 'end' };
		return right ? { x: Math.min(x - gap, px - 8), a: 'end' } : { x: Math.max(x + gap, px + 8), a: 'start' };
	}

	/* 사람 수에 따라 얼마나 틀리는지. 조사 한 번에 한 사람에게 한 번씩 묻는다 */
	const STEPS = [0, 1, 2, 3, 4, 5, 6];
	const curve = (q: number) => STEPS.map((e) => { const people = 100 * 2 ** e; return [e, 100 * missBy(surveys(people, Math.round(p * people), q, 1, REPEAT, 1), p)] as const; });
	const refs = $derived([80, 20].map((v) => ({ name: `${v}%일 때`, data: curve(v / 100), tone: 'ink3' as const, dash: v === 80 })));
	const lines = $derived([...(q < 1 && q > 0 ? [{ name: `지금 ${lie}%`, data: curve(q), tone: 'model' as const }] : []), ...refs]);
	const roof = $derived(Math.max(22, 1.18 * Math.max(...lines.map((l) => l.data[0][1]))));
	const trim = (v: number, d = 1) => fmt(v, d).replace(/\.0+$/, '');
	const point = (v: number) => trim(v * 100) + '%포인트', fine = (v: number) => trim(v * 100, 2) + '%';
	const blind = $derived(Math.round((n * q) / 2)); // 아무렇게나 나온 ‘예’의 몫
</script>

{#snippet ring(s: Scale)}
	{const z = $derived(seats(s.w, s.h))}
	<g transform="translate({z.x + ((pick % side) + 0.5) * z.cell} {z.y + (Math.floor(pick / side) + 0.5) * z.cell})"><circle class="halo" r={Math.max(6, z.cell * 0.5)} /><circle class="ring" r={Math.max(6, z.cell * 0.5)} /></g>
{/snippet}

{#snippet scale(s: Scale)}
	{const a = $derived(tag(s, share, 84, 9))}
	{const b = $derived(tag(s, found ?? 0, 112, 12))}
	{const far = $derived(p > 0.5)}
	<text class="good" x={clamp(s.x(p), s.l + 46, s.r - 46)} y="14" text-anchor="middle">진짜 비율 {pct(p)}</text>
	<text x={a.x} y={LINE[0] + 5} text-anchor={a.a}>모인 답 {pct(share)}</text>
	{#if found === null}
		<text class="side" x={far ? s.l + 2 : s.r} y={ROOF + 12} text-anchor={far ? 'start' : 'end'}>답에 사실이 들어 있지 않아</text>
		<text class="side" x={far ? s.l + 2 : s.r} y={ROOF + 30} text-anchor={far ? 'start' : 'end'}>되살릴 수 없습니다</text>
	{:else}
		<text class="found" x={b.x} y={LINE[1] + 5} text-anchor={b.a}>되살린 비율 {pct(found)}</text>
		<text class="side" x={far ? s.l + 2 : s.r} y={ROOF + 12} text-anchor={far ? 'start' : 'end'}>이렇게 {REPEAT}번 조사하면</text>
		<text class="side" x={far ? s.l + 2 : s.r} y={ROOF + 30} text-anchor={far ? 'start' : 'end'}>{#if miss}평균 <tspan class="big">{fmt(miss * 100, 1)}%포인트</tspan> 틀립니다{:else}한 번도 틀리지 않습니다{/if}</text>
	{/if}
	<Handle {s} x={p} y={0} axis="x" bx={[0.05, 0.95]} label="진짜 비율 {pct(p)}" onmove={(v) => (p = Math.round(v.x * 100) / 100)} />
{/snippet}

<Sim
	legend={[
		{ tone: 'ink', text: '예' }, { tone: 'ink3', text: '아니요', mark: 'ring' }, { tone: 'model', text: '진할수록 ‘예’일 확률이 큼' },
		{ tone: 'hand', text: '고른 사람 (눌러서 고름)', mark: 'ring' }, { tone: 'good', text: '진짜 비율 (끌어서 바꿈)', mark: 'line' }, { tone: 'err', text: '틀린 만큼', mark: 'line' }
	]}
	change={{ from: 'federated', text: '자료를 기기에 남겨 두는 데 그치지 않고, 내보내는 답 자체에 잡음을 섞습니다.' }}
	predict={{
		ask: '같은 사람들에게 같은 질문을 스무 번 하고, 그때마다 동전을 새로 던지게 합니다. 답을 모두 모으면 한 사람 한 사람의 사실은 어떻게 될까요?',
		options: ['매번 동전을 던지니 계속 가려진다', '열 명에 한두 명만 드러난다', '거의 모두 드러난다'],
		answer: 2,
		because: '사실이 ‘예’인 사람은 네 번에 세 번꼴로, ‘아니요’인 사람은 네 번에 한 번꼴로 ‘예’라고 답합니다. 한 번 들어서는 구별하기 어렵지만, 스무 번이면 ‘예’가 15번쯤인 사람과 5번쯤인 사람으로 갈립니다.',
		check: '‘스무 번 묻기’를 누르고, 맨 오른쪽의 짐작이 맨 왼쪽의 사실과 같아지는지 보세요.'
	}}
	tries={[
		{ title: '같은 사람에게 스무 번 묻기', look: '가운데의 답은 물을 때마다 뒤바뀌는데, 오른쪽 짐작은 점점 왼쪽 사실과 같아집니다. 스무 번을 모으면 100명 가운데 94명은 사실을 99% 넘게 확신할 수 있습니다.', run: () => { set(50, 0); run.play(); } },
		{ title: '아무렇게나 답할 확률을 80%로 올리기', look: '짐작이 모두 비슷한 빛깔이 되어 누가 ‘예’인지 가려낼 수 없습니다. 그 대신 이번에 되살린 비율은 50%로 20%포인트나 틀렸고, 200번 조사한 점들도 0%에서 90%까지 흩어집니다.', run: () => set(80, 0) },
		{ title: '80%를 그대로 두고 6,400명에게 묻기', look: '짐작은 여전히 흐릿한데, 흩어졌던 점들은 진짜 비율 둘레로 모입니다. 평균 18%포인트쯤 틀리던 것이 2.4%포인트로 줄었습니다. 같은 사람에게 더 묻지 않고 사람을 늘리면 누구의 사실도 드러내지 않고 정확해집니다.', run: () => set(80, 3) }
	]}
	data="지어낸 설문 (직접 만듦, CC0). 처음 화면과 ‘해 보기’의 조사는 우연히 딱 맞거나 크게 빗나간 것을 피해, 틀린 만큼이 평균에 가까운 것으로 골랐습니다."
>
	{#snippet intro()}
		<p>‘숙제를 베낀 적이 있나요?’라고 물으면 솔직하게 답하기 어렵습니다. 그래서 저마다 남몰래 동전을 던집니다. 앞면이면 사실대로 답하고, 뒷면이면 한 번 더 던져 앞면은 ‘예’, 뒷면은 ‘아니요’라고 답합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="three">
			<div class="pane">
				<p class="cap"><b>사실</b> <span>본인만 압니다</span></p>
				<Plot x={[0, 1]} y={[1, 0]} axes={false} aspect={1} maxHeight={300} label="사람마다의 사실. ‘예’가 {int(k)}명" draw={drawFact} onpress={sit} cursor="pointer">{#snippet children(s)}{@render ring(s)}{/snippet}</Plot>
				<p class="sum">‘예’ <b class="num">{int(k)}</b>명</p>
			</div>
			<div class="pane">
				<svg class="to" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 6h15M11 1.5 16 6l-5 4.5" /></svg>
				<p class="cap"><b>답</b> <span>{lie === 0 ? '모두 사실대로' : lie === 100 ? '모두 아무렇게나' : `${lie}%는 아무렇게나`}</span></p>
				<Plot x={[0, 1]} y={[1, 0]} axes={false} aspect={1} maxHeight={300} label="사람마다의 답. ‘예’가 {int(got.now)}명" draw={drawSaid} onpress={sit} cursor="pointer">{#snippet children(s)}{@render ring(s)}{/snippet}</Plot>
				<p class="sum">{#if m > 1}<span class="more">{m}번째&ensp;</span>{/if}‘예’ <b class="num">{int(got.now)}</b>명</p>
			</div>
			<div class="pane">
				<svg class="to" viewBox="0 0 18 12" aria-hidden="true"><path d="M1 6h15M11 1.5 16 6l-5 4.5" /></svg>
				<p class="cap"><b>짐작</b> <span>답만 보고 어림</span></p>
				<Plot x={[0, 1]} y={[1, 0]} axes={false} aspect={1} maxHeight={300} label="답만 보고 짐작한 ‘예’일 확률. 99% 넘게 드러난 사람 {int(known)}명" draw={drawHunch} onpress={sit} cursor="pointer">{#snippet children(s)}{@render ring(s)}{/snippet}</Plot>
				<p class="sum"><span class="more">99% 넘게 드러난 사람</span><span class="less">드러남</span> <b class="num">{int(known)}</b>명</p>
			</div>
		</div>
		<div class="who">
			<p class="one"><b>고른 사람</b> <span>사실 <i class={{ yes: fact }}></i>{word(fact)}</span> {#if m === 1}<span class="how">{loose ? '아무렇게나' : '사실대로'}</span>{/if} <span>답 {#if m === 1}<i class={{ yes: said }}></i>{word(said)}{:else}<i class="yes"></i>{yes}번 <i></i>{m - yes}번{/if}</span></p>
			<p class="meter"><span>정말 ‘예’일 확률</span><span class="bar" aria-hidden="true"><i class="band" style:left="{span[0] * 100}%" style:width="{(span[1] - span[0]) * 100}%"></i><i class="was" style:left="{p * 100}%"></i><i class="is" style:left="{hunch * 100}%"></i></span><b class="num">{sure(hunch)}</b></p>
		</div>
		<p class="note">
			{#if lie === 0}모두 사실대로 답하면 답 하나로 짐작이 끝까지 움직입니다. 이때 <M t={itex`\varepsilon`} say="엡실론" />은 무한대입니다.
			{:else if lie === 100}어떤 답을 들어도 짐작은 전체 비율인 {pct(p)} 그대로입니다. 이때 <M t={itex`\varepsilon`} say="엡실론" />은 0입니다.
			{:else}세로 눈금은 답을 듣기 전의 짐작(전체 비율 {pct(p)}), 옅은 띠는 어떤 답이 나와도 벗어날 수 없는 범위입니다. 이 띠의 폭을 정하는 수 <span class="eps"><M t={itex`\varepsilon`} say="엡실론" />(엡실론)은</span> {m === 1 ? '지금' : `${m}번 쌓여`} <b>{fmt(eps * m, 1)}</b>입니다.{/if} ‘예’든 ‘아니요’든 99% 넘게 확신할 수 있으면 드러난 사람으로 셉니다.
		</p>
		<Plot x={[-0.03, 1.02]} y={[0, 1]} axes="x" xticks={[0, 0.25, 0.5, 0.75, 1]} fx={(v) => pct(v)} xlabel="‘예’의 비율" aspect={2.2} maxHeight={206} label="모인 답에서 되살린 비율과 진짜 비율. 같은 방법으로 200번 조사한 결과" draw={ruler}>{#snippet children(s)}{@render scale(s)}{/snippet}</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="스무 번 묻기" step="한 번 더" />
		<Slider label="아무렇게나 답할 확률" bind:value={lie} min={0} max={100} step={10} f={(v) => v + '%'} />
		<Slider label="사람 수" value={size} min={0} max={3} f={(v) => int(SIZES[v]) + '명'} onchange={grow} />
	{/snippet}

	{#snippet now()}
		{#if lie === 100}
			<p>모두 아무렇게나 답했습니다. 누구의 답을 들어도 짐작이 {pct(p)} 그대로이니 한 사람의 사실은 조금도 새지 않습니다.</p>
			<p>하지만 답에 사실이 들어 있지 않아 전체 비율도 되살릴 수 없습니다.</p>
		{:else if lie === 0}
			<p>모두 사실대로 답했습니다. 전체 비율은 {josa(pct(p), '으로')} 정확히 나오지만, 답을 보면 누가 ‘예’인지 그대로 드러납니다.</p>
		{:else if m === 1}
			<p>{#if got.now > blind}‘예’라고 답한 {int(got.now)}명에서 아무렇게나 나온 ‘예’ {int(blind)}명쯤을 덜면 {int(got.now - blind)}명이 남습니다. 사실대로 답한 {int(n * (1 - q))}명쯤{got.now - blind > Math.round(n * (1 - q)) ? '보다 많으니 되살린 비율은' : '과 견주면'}{:else}‘예’라고 답한 사람이 {int(got.now)}명뿐이라, 아무렇게나 나온 ‘예’ {int(blind)}명쯤을 덜면 남는 사람이 없습니다. 되살린 비율은{/if} <b class="num">{pct(found!)}</b>&NoBreak;로, 진짜 비율과 {off < 0.0005 ? '같습니다' : `${point(off)} 다릅니다`}.</p>
			{#if bare(hunch)}<p>아무렇게나 답할 확률이 {lie}%뿐이라 답 하나로도 고른 사람의 사실이 거의 드러납니다. 정말 ‘예’일 확률이 {pct(p)}에서 <b class="num">{sure(hunch)}</b>&NoBreak;로 {said ? '올라갔습니다' : '내려갔습니다'}.</p>
			{:else}<p>고른 사람의 답을 들은 뒤에도 정말 ‘예’일 확률을 {pct(p)}에서 <b class="num">{sure(hunch)}</b>&NoBreak;로 {said ? '올려' : '낮춰'} 볼 뿐, 확신하지는 못합니다.</p>{/if}
		{:else}
			<p>같은 사람들에게 {m}번 물어 되살린 비율은 <b class="num">{pct(found!)}</b>&NoBreak;로, 진짜 비율과 {off < 0.0005 ? '같습니다' : `${point(off)} 다릅니다`}.</p>
			<p>{#if known}그사이 {int(n)}명 가운데 <b class="num">{int(known)}</b>명은 사실을 99% 넘게 확신할 수 있게 되었습니다.{:else}아직 사실을 99% 넘게 확신할 수 있는 사람은 없습니다.{/if} 고른 사람은 ‘예’를 {yes}번, ‘아니요’를 {m - yes}번 답해, 정말 ‘예’일 확률이 <b class="num">{sure(hunch)}</b>&NoBreak;입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>조사하는 사람은 누가 아무렇게나 답했는지 모르니, ‘예’라는 답 하나로는 아무도 단정할 수 없습니다. 그래도 몇 명쯤이 그랬는지는 압니다. 100명이 동전을 던졌다면 50명쯤이고, 그 절반인 25명쯤은 사실과 상관없이 ‘예’라고 했을 것입니다. 이 몫을 덜어 내면 전체의 비율이 되살아납니다.</p>
		<p><b>차분 프라이버시</b>는 한 사람의 사실이 ‘예’에서 ‘아니요’로 바뀌어도 같은 답이 나올 확률이 조금만 달라지게 하겠다는 약속입니다. ‘차분’은 이 차이를 가리킵니다. 얼마까지 달라져도 되는지는 <M t={itex`\varepsilon`} say="엡실론" />(엡실론)으로 정합니다. 아무렇게나 답할 확률을 높이면 <M t={itex`\varepsilon`} say="엡실론" />이 줄어 한 사람을 가려내기 어려워지고, 그만큼 되살린 비율은 더 흔들립니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\frac{P(\text{답 ‘예’}\mid\text{사실 ‘예’})}{P(\text{답 ‘예’}\mid\text{사실 ‘아니요’})}=\frac{\live{a}{75\%}}{\live{b}{25\%}}=\live{r}{3.00}=e^{\,\live{e}{1.099}}`} live={{ a: pct(sayYes(true, q)), b: pct(sayYes(false, q)), r: fmt(q ? times(q) : Infinity), e: fmt(q ? eps : Infinity, 3) }} say="사실이 예인 사람이 예라고 답할 확률을, 사실이 아니요인 사람이 예라고 답할 확률로 나눈 값은 e의 엡실론 제곱">
			<M t={itex`P`} say="피" />는 확률이고, 세로줄 뒤는 그 사람의 사실입니다. {#if lie === 0}모두 사실대로 답하면 사실이 ‘아니요’인 사람은 결코 ‘예’라고 답하지 않아 <M t={itex`\varepsilon`} say="엡실론" />이 무한대가 됩니다.{:else if lie === 100}두 확률이 같으니 답을 들어도 둘을 구별할 수 없습니다. 이때 <M t={itex`\varepsilon`} say="엡실론" />은 0입니다.{:else}‘예’라는 답은 사실이 ‘예’인 사람에게서 {trim(times(q))}배 자주 나옵니다. 이 배수를 <M t={itex`e`} say="이" />(약 2.718)의 거듭제곱으로 적을 때 그 지수 {josa(fmt(eps, 3), '이')} <M t={itex`\varepsilon`} say="엡실론" />입니다.{/if} ‘아니요’라는 답에서도 배수는 같습니다.
		</Formula>
		<Formula html={tex`\model{\text{되살린 비율}}=\frac{\live{s}{43\%}-\live{h}{25\%}}{\live{t}{50\%}}=\model{\live{v}{36\%}}`} live={{ s: fine(share), h: pct(q / 2), t: pct(1 - q), v: found === null ? '–' : trim(found * 100) + '%' }} say="되살린 비율은, 모인 답에서 예의 비율에서 아무렇게나 나온 예의 몫을 빼고, 사실대로 답한 몫으로 나눈 값">
			모인 답의 ‘예’ {fine(share)}에서 아무렇게나 나온 ‘예’의 몫 {pct(q / 2)}를 빼고, 사실대로 답한 몫 {josa(pct(1 - q), '으로')} 나눕니다. {lie === 100 ? '0으로 나눌 수는 없으니 값이 나오지 않습니다.' : `모인 답이 1%포인트 흔들리면 되살린 비율은 ${trim(1 / (1 - q))}%포인트 흔들립니다. 더 섞을수록 이 배수가 커져 부정확해집니다.`}{found === 0 ? ' 계산한 값이 0%보다 작으면 0%로 둡니다.' : found === 1 ? ' 계산한 값이 100%보다 크면 100%로 둡니다.' : ''}
		</Formula>
		<Formula html={tex`\varepsilon_{\text{모두}}=\live{m}{1}\times\live{e}{1.099}=\live{t}{1.1}`} live={{ m, e: fmt(q ? eps : Infinity, 3), t: fmt(q ? eps * m : Infinity, 1) }} say="쌓인 엡실론은 물은 횟수 곱하기 엡실론">
			같은 사람에게 {#if m === 1}여러 번 물으면 <M t={itex`\varepsilon`} say="엡실론" />이 그만큼{:else}{m}번 물어 <M t={itex`\varepsilon`} say="엡실론" />이 {m}번{/if} 더해집니다. 그래서 실제로 쓸 때는 <M t={itex`\varepsilon`} say="엡실론" />의 합에 한도를 두고, 다 쓰면 더 묻지 않습니다. 이 한도를 <b>프라이버시 예산</b>이라고 부릅니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="사람 수에 따라 되살린 비율이 평균 얼마나 틀리는지" series={lines} height={270} x={[0, 6]} y={[0, roof]} fx={(v) => int(100 * 2 ** v)} fy={(v) => fmt(v, 0)} xlabel="사람 수" ylabel="평균 틀린 만큼 (%포인트)" vline={{ at: size * 2, text: `지금 ${int(n)}명` }} />
		<p class="cap2">한 사람에게 한 번씩 묻는 조사를 200번 되풀이해 평균을 냈습니다. 사람이 네 배가 되면 틀린 만큼은 절반으로 줄어듭니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>드문 일은 세기 어렵습니다. 100명 가운데 5명만 ‘예’인 일을 동전으로 물으면, 되살린 비율이 세 번에 한 번꼴로 0%가 됩니다.</p>
		<p>저마다 답에 잡음을 섞으면 답을 모으는 쪽을 믿지 않아도 되지만, 그만큼 많은 사람에게 물어야 합니다. 믿을 만한 곳이 사실을 그대로 모은 뒤 합계를 내놓을 때만 잡음을 더하는 방법도 있습니다. 동전 던지기와 같은 <M t={itex`\varepsilon`} say="엡실론" />으로 100명을 조사할 때, 여기서는 평균 7%포인트쯤 틀리지만 그 방법으로는 1%포인트쯤만 틀립니다.</p>
	{/snippet}

	{#snippet history()}
		<p>답에 우연을 섞어 민감한 일을 묻는 조사 방법은 1965년 스탠리 워너가 먼저 냈습니다. 2006년에는 드워크, 맥셰리, 니심, 스미스가 개인의 정보를 지키면서 자료의 통계를 내놓는 문제를 다룬 논문을 냈습니다. 이들은 한 사람의 자료가 결과를 바꿀 수 있는 크기에 맞추어 잡음을 더하자고 제안했습니다. 미국은 2020년 인구조사의 통계를 내면서, 주별 전체 인구처럼 그대로 두기로 한 몇 가지를 빼고 차분 프라이버시에 맞춘 잡음을 더했습니다.</p>
	{/snippet}
</Sim>

<style>
	.three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 34px; }
	.pane { position: relative; display: grid; grid-row: span 3; grid-template: subgrid / minmax(0, 1fr); min-width: 0; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 4px; font-size: 14px; line-height: 1.45; color: var(--ink2); }
	.cap b { font-size: 16px; font-weight: 650; color: var(--ink); }
	.sum { margin: 2px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); text-align: center; }
	.sum b { font-size: 17px; color: var(--ink); }
	.less { display: none; }
	.to { position: absolute; left: -26px; top: 50%; width: 18px; height: 12px; fill: none; stroke: var(--ink3); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
	.ring { fill: none; stroke: var(--hand); stroke-width: 3; }
	.halo { fill: none; stroke: var(--paper); stroke-width: 6; }

	.who { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 4px 28px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule); font-size: 15px; line-height: 1.5; }
	.who p { margin: 0; }
	.one { display: flex; flex-wrap: wrap; gap: 0 10px; }
	.one b { margin-right: 6px; color: var(--hand-ink); font-weight: 650; }
	.one i { display: inline-block; width: 12px; height: 12px; margin: 0 5px 0 4px; border: 1.5px solid var(--ink3); border-radius: 50%; vertical-align: -1px; }
	.how { color: var(--ink2); }
	.how::before, .how::after { content: '→'; margin: 0 6px 0 0; color: var(--ink3); }
	.how::after { margin: 0 0 0 6px; }
	.one i.yes { border-color: var(--ink); background: var(--ink); }
	.meter { display: grid; grid-template-columns: auto minmax(60px, 1fr) 4.4em; align-items: center; gap: 0 14px; }
	.meter b { font-size: 17px; white-space: nowrap; }
	.bar { position: relative; height: 16px; background: var(--paper2); }
	.bar i { position: absolute; top: 0; bottom: 0; }
	.bar .band { background: var(--model); opacity: 0.24; transition: left 0.25s, width 0.25s; }
	.bar .was { width: 2px; margin-left: -1px; top: -4px; bottom: -4px; background: var(--ink); }
	.bar .is { top: 50%; bottom: auto; width: 16px; height: 16px; margin: -8px 0 0 -8px; border: 2px solid var(--paper); border-radius: 50%; background: var(--model); transition: left 0.25s; }
	.note { margin: 4px 0 6px; font-size: 13px; line-height: 1.6; color: var(--ink3); }
	.note b { font-weight: 650; color: var(--ink); }
	.eps { white-space: nowrap; }

	text { font-size: 14px; font-weight: 550; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.good { fill: var(--good-ink); font-weight: 650; }
	.found { fill: var(--model-ink); font-weight: 650; }
	.side { font-size: 13px; fill: var(--ink2); font-weight: 500; }
	.big { font-weight: 700; fill: var(--ink); }
	.cap2 { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 640px) {
		.three { gap: 0 11px; }
		.to, .more { display: none; }
		.less { display: inline; }
		.cap { flex-direction: column; font-size: 13px; }
		.sum { font-size: 13px; }
		.sum b { font-size: 15px; }
		.who { grid-template-columns: minmax(0, 1fr); }
	}
	@media (max-width: 370px) {
		.one b { flex-basis: 100%; }
	}
</style>
