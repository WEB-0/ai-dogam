<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Toggle, Btn, Pixels, Chart, Formula, M, Runner, openSvg, tex, itex, fmt, int, josa } from '#kit';
	import type { Packed } from '../../kit/nn.ts';
	import Photo from '../../worlds/boxes/Photo.svelte';
	import { percent, truthOf } from '../../worlds/boxes/judge.ts';
	import type { Mark } from '../../worlds/boxes/marks.ts';
	import { Shot } from '../../worlds/boxes/shot.svelte.ts';
	import { maskPath } from '../../worlds/scene/geom.ts';
	import { SEG, SEG_KO, SIZE } from '../../worlds/scene/scene.ts';
	import { blobs, lead } from '../mask-rcnn/algo.ts';
	import { along, answerOf, at, badOf, cellOf, cellValues, chancesAt, climb, DEEP, edgeOf, gradeOf, hasMid, hasTop, knownOf, mapOf, mixOf, NEAR, nearestOf, POINTS, readPaths, roomOf, shadesOf, showAt, spotOf, WAYS, wayOf, type Grade, type Spot, type Way } from './algo.ts';
	import paths from './paths.json';
	import { RATES } from './rates.ts';

	const EXTRA = readPaths(paths as Packed), NAME: Record<Way, string> = { none: '모두 끊음', mid: '아래쪽 길만', top: '위쪽 길만', both: '모두 이음' };
	/* 좁은 자리에 적는 종류의 이름과 색. 사람은 보라, 다른 물체는 파랑, 하늘과 땅은 먹색 */
	const KO = SEG_KO.map((v, k) => (k ? v : '하늘')), tone = (k: number) => (k === 2 ? 'c2' : k > 2 ? 'model' : 'ink3');
	const shot = new Shot(showAt(0), (m, f) => {
		const W = { ...m.weights, ...EXTRA }, one = (w: Way) => { const c = climb(W, f, w), on = SEG.map((_, k) => lead(c.prob, k)); return { ...c, ans: answerOf(c.prob), on, paint: on.map((v) => maskPath(v, 48)) }; };
		return { f, none: one('none'), mid: one('mid'), top: one('top'), both: one('both') };
	});

	const LAST = 6;
	let turn = 0, top = $state(false), mid = $state(false), wrong = $state(false), spot = $state.raw<Spot>([34, 47]);
	const run = new Runner({
		rate: 0.5,
		/* 답까지 나오면 멈춘 화면으로 돌아와 다시 따라갈 수 있다 */
		step() { wrong = false; if (run.count >= LAST) { run.pause(); run.count = -1; } },
		reset() { turn = 0; top = mid = wrong = false; show(0); }
	});
	const still = () => { run.pause(); run.count = 0; };
	/** 주황 점을, 길을 모두 끊으면 틀리고 모두 이으면 맞는 자리에 둔다 */
	const land = () => { const o = shot.out; if (o) spot = spotOf(o.none.ans, o.both.ans, shot.scene.seg(SIZE)); };
	function show(n: number) { still(); shot.show(showAt(n)); land(); }
	const choose = (w: Way) => { still(); top = hasTop(w); mid = hasMid(w); };
	const peek = (n: number) => { run.pause(); wrong = false; run.count = run.count === n ? 0 : n; };

	/* ---------- 네 모델의 답 ---------- */
	const out = $derived(shot.out), scene = $derived(shot.scene), truth = $derived(scene.seg(SIZE)), edge = $derived(edgeOf(truth));
	const way = $derived(wayOf(top, mid)), cur = $derived(out?.[way] ?? null), i = $derived(at(spot)), n = $derived(run.count), done = $derived(n === 0 || n >= LAST);
	const grades = $derived(out ? (Object.fromEntries(WAYS.map((w) => [w, gradeOf(out[w].ans.label, truth, edge)])) as Record<Way, Grade>) : null), grade = $derived(grades?.[way]);
	const maps = $derived(out && cur ? [out.f.f48, out.f.f24, out.f.f12, cur.a, cur.b].map((g) => mapOf(g, truth)) : []);
	const bad = $derived(wrong && out ? (Object.fromEntries(WAYS.map((w) => [w, badOf(out[w].ans.label, truth)])) as Record<Way, string>) : null);
	const lumps = $derived(cur ? cur.on.map((v, k) => (k > 1 ? blobs(v, 48) : [])) : []);
	const say = $derived.by(() => { if (!cur) return null; const k = cur.ans.label[i]; return { k, p: cur.ans.prob[k * POINTS + i], ok: k === truth[i] }; }), odds = $derived(cur ? chancesAt(cur.ans, i) : SEG.map(() => 0));

	/* ---------- U 모양 ---------- */
	const T = 92, H = 360, TILES = [{ n: 48, c: 16, x: 0, y: 20 }, { n: 24, c: 48, x: 44, y: 144 }, { n: 12, c: 64, x: 155, y: 268 }, { n: 24, c: 24, x: 266, y: 144 }, { n: 48, c: 16, x: 310, y: 20 }];
	let wide = $state(0);
	const k = $derived((wide || 402) / 402), tile = $derived(n > 0 && n < LAST ? TILES[n - 1] : null), size = $derived(tile ? SIZE / tile.n : 1);
	const cell = $derived(tile ? cellOf(spot, tile.n) : null), shades = $derived(tile && maps[n - 1] ? shadesOf(maps[n - 1], tile.n) : null);

	/* ---------- 주황 점 ---------- */
	let held = $state(false), from: { s: Spot; x: number; y: number } | null = null;
	const fit = (v: number) => Math.max(0, Math.min(SIZE - 1, Math.floor(v))), put = (x: number, y: number) => { spot = [fit(x), fit(y)]; };
	const place = (e: MouseEvent, el: Element) => { const r = el.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE }; };
	const press = (el: HTMLElement) => { const on = (e: MouseEvent) => { if ((e.target as Element).closest('[data-grab]')) return; const p = place(e, el); put(p.x, p.y); }; el.addEventListener('click', on); return () => el.removeEventListener('click', on); };
	const svgOf = (e: Event) => (e.currentTarget as SVGGElement).ownerSVGElement!;
	function down(e: PointerEvent) { if (e.button) return; e.preventDefault(); const g = e.currentTarget as SVGGElement; g.setPointerCapture(e.pointerId); g.focus({ preventScroll: true }); held = true; from = { s: spot, ...place(e, svgOf(e)) }; }
	function pull(e: PointerEvent) { if (!held || !from) return; const p = place(e, svgOf(e)); put(from.s[0] + 0.5 + p.x - from.x, from.s[1] + 0.5 + p.y - from.y); }
	const drop = () => { held = false; from = null; };
	function key(e: KeyboardEvent) { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const q = e.shiftKey ? 8 : 1; put(spot[0] + d[0] * q, spot[1] + d[1] * q); }
	const enter = (f: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };

	/* ---------- 보이기 ---------- */
	const uid = $props.id(), art = `${uid}-art`, WIN = 36, win = $derived([0, 1].map((q) => Math.max(0, Math.min(SIZE - WIN, spot[q] + 0.5 - WIN / 2))));
	const tags = $derived.by((): Mark[] => {
		if (!cur || !say || !done) return [];
		const pin: Mark = { box: [spot[0] - 2, spot[1] - 2, spot[0] + 3, spot[1] + 3], kind: 'pick', text: `${KO[say.k]} ${percent(say.p)}`, bare: true };
		if (wrong) return [pin];
		const back = [0, 1].flatMap((c): Mark[] => { const r = roomOf(cur.ans.label, c); return r ? [{ box: [r[0] - 6, r[1] - 1, r[0] + 6, r[1] + 2], kind: 'gone', text: SEG_KO[c], bare: true }] : []; });
		return [pin, ...lumps.flatMap((all, c) => all.map((b): Mark => ({ box: b.box, kind: 'plain', text: KO[c], bare: true, tone: tone(c) === 'model' ? undefined : tone(c) }))), ...back];
	});
	const count = ['', '하나', '둘', '셋', '넷'], mix = $derived(tile ? mixOf(truth, spot, tile.n) : []), mixed = $derived(mix.map((v) => `${KO[v.k]} ${v.n}점`));
	/** 보이는 물체마다, 절반 넘는 점에 제 이름을 붙였는가 */
	const known = $derived(cur ? knownOf(cur.ans.label, truth, scene.inst(), scene.objects.length) : []);
	/** 지금 답을 한눈에 */
	const head = $derived.by(() => {
		if (!grades || !grade) return '';
		const all = grades.both.wrong, cut = grades.none.wrong, deep = grade.deepWrong > 1 ? `${int(grade.deepWrong)}개만 틀렸습니다` : grade.deepWrong ? '하나만 틀렸습니다' : '하나도 틀리지 않았습니다';
		if (way === 'none') return `두 길을 모두 끊어, 점(화소) ${int(POINTS)}개 가운데 ${int(cut)}개를 틀렸습니다. 그래도 테두리에서 ${DEEP}화소 넘게 떨어진 ${int(grade.deep)}개는 ${deep}. ${known.every(Boolean) ? `물체 ${known.length}개가 어디쯤 있는지는 모두 맞혔습니다.` : `물체 ${known.length}개 가운데 ${known.filter(Boolean).length}개는 어디쯤 있는지 맞혔습니다.`}`;
		const less = cut > grade.wrong ? `${int(cut)}개에서 ${int(grade.wrong)}개로 줄었습니다` : `${int(grade.wrong)}개입니다`;
		if (way === 'both') return `두 길을 모두 이어, 틀린 점이 ${less}. ${grade.near === grade.wrong ? '남은 것은 모두' : `남은 것도 ${int(Math.min(99, (100 * grade.near) / grade.wrong))}%는`} 테두리에서 ${NEAR}화소 안에 있습니다.`;
		return `${way === 'top' ? '위쪽' : '아래쪽'} 길 하나만 이어도 틀린 점이 ${less}. 둘 다 이으면 ${int(all)}개입니다.`;
	});
	const dot = $derived(!say ? '' : say.ok ? `주황 점을 ${josa(KO[say.k], '이라')}고 맞혔습니다(확률 ${percent(say.p)}).` : `주황 점의 정답은 ${KO[truth[i]]}인데 ${josa(KO[say.k], '이라')}고 답했습니다(확률 ${percent(say.p)}).`);
	/** 길을 이어도 남는 잘못: 통째로 다른 것이라 한 물체, 한 덩어리가 된 사람들 */
	const rest = $derived.by(() => {
		if (!cur || !grades) return '';
		for (let c = 2; c < SEG.length; c++) {
			const mine = truth.reduce((a, v) => a + Number(v === c), 0);
			if (mine < 40 || grades[way].hit[c] > mine * 0.1) continue;
			const as = SEG.map((_, q) => truth.reduce((a, v, j) => a + Number(v === c && cur.ans.label[j] === q), 0)), q = as.indexOf(Math.max(...as));
			const what = as[q] < mine * 0.7 ? `${josa(KO[c], '은')} 거의 알아보지 못했습니다.` : `${josa(KO[c], '은')} 통째로 ${josa(KO[q], '이라')}고 잘못 보았습니다.`;
			return `${what}${way === 'none' ? '' : ' 건너온 값은 위치를 되살려 줄 뿐, 무엇인지 잘못 본 것까지 늘 고쳐 주지는 않습니다.'}`;
		}
		const men = truthOf(scene).filter((t) => t.cls === 0).length, one = lumps[2]?.length ?? 0;
		return men > one && one > 0 && way !== 'none' ? `사람은 ${count[men] ?? men}인데 보라색은 ${one === 1 ? '한' : count[one]} 덩어리입니다. 점마다 종류만 답하니 어디까지가 누구인지는 알 수 없습니다.` : '';
	});
	const focus = $derived(nearestOf(truth, spot)), row = $derived(Array.from({ length: SIZE }, (_, x): [number, number] => [x + 0.5, truth[spot[1] * SIZE + x] === focus ? 100 : 0])), other = $derived<Way>(way === 'none' ? 'both' : 'none');
	/** 길을 모두 끊은 모델은 먹색, 이은 모델은 파랑. 아래 그래프와 같은 색 */
	const ink = (w: Way) => (w === 'none' ? ('ink' as const) : ('model' as const));
	const lines = $derived(out && cur ? [{ name: '정답', data: row, tone: 'good' as const, area: true }, { name: `지금 (${NAME[way]})`, data: along(cur.ans, focus, spot[1]), tone: ink(way) }, { name: NAME[other], data: along(out[other].ans, focus, spot[1]), tone: ink(other), dash: true }] : []);
	const fromLow = $derived(cur ? cellValues(cur.high, spot) : []), across = $derived(out ? cellValues(out.f.f48, spot) : []);
	const far = (w: 'none' | 'both') => RATES[w].edge.map((v, d): [number, number] => [d + 1, 100 * v]);
	const table = [{ name: '모두 끊음', r: RATES.none }, { name: '모두 끊고 더 크게 만듦', r: RATES.wide }, { name: '아래쪽 길만 이음', r: RATES.mid }, { name: '위쪽 길만 이음', r: RATES.top }, { name: '모두 이음', r: RATES.both }];

	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (shot.out) f(); else wake.push(f); };
	onMount(() => { shot.load(['unet']).then(() => { land(); wake.forEach((f) => f()); wake = []; }); return shot.stop; });
</script>

{#snippet painted(w: Way)}
	{#if bad}<path class="bad" d={bad[w]} />
	{:else if out}
		<path class="line" d={out[w].paint[1]} clip-path="url(#{uid}-in)" />
		{#each out[w].paint as d, c (c)}{#if c > 1 && d}<path class="halo" {d} /><path class="paint" {d} style:--t="var(--{tone(c)})" />{/if}{/each}
	{/if}
{/snippet}

{#snippet bridge(name: string, on: boolean, flip: () => void, y: number, x0: number, x1: number, sheets: number)}
	<path class={['wire', { on }]} d="M{x0} {y}H175M227 {y}H{x1}" /><path class={['tip', { on }]} d="M{x1 - 6} {y - 5.5}l6 5.5-6 5.5" />
	<g {@attach openSvg} class={['gate', { on }]} role="button" tabindex="0" aria-pressed={on} onclick={flip} onkeydown={enter(flip)}>
		<rect class="hit" x="150" y={y - 46} width="102" height="78" />
		<text class="name" x="201" y={y - 36}>{name}</text>
		<g class="blade" style:transform-origin="175px {y}px"><path d="M175 {y}H223" /><circle cx="223" cy={y} r="5.5" /></g>
		<circle class="pole" cx="175" cy={y} r="3.5" />
		<text class="sub" x="201" y={y + 24}>{on ? `${sheets}장을 건넴` : '끊음'}</text>
	</g>
{/snippet}

<Sim
	legend={[{ tone: 'c2', text: '사람', mark: 'area' }, { tone: 'model', text: '다른 물체', mark: 'area' }, ...(wrong ? [{ tone: 'err', text: '틀린 점', mark: 'square' }] as const : []), { tone: 'hand', text: '누르거나 끄는 곳', mark: 'dot' }]}
	predict={{
		ask: '건너가는 길을 잇지 않고, 그 대신 올라오는 길의 신경망을 더 크게 만들어 다시 가르치면 테두리가 또렷해질까요?',
		options: ['커진 만큼 또렷해진다', '거의 그대로 뭉개져 있다'],
		answer: 1,
		because: `줄이면서 사라진 위치는 올라올 때 계산을 더 한다고 돌아오지 않습니다. 올라오는 길의 가중치를 ${int(RATES.none.weights)}개에서 ${int(RATES.wide.weights)}개로 늘려도 정답과 겹친 비율은 ${fmt(RATES.none.all, 2)}에서 ${josa(fmt(RATES.wide.all, 2), '이')} 되는 데 그쳤습니다. 길을 이으면 가중치 ${int(RATES.both.weights)}개로 ${fmt(RATES.both.all, 2)}입니다.`,
		check: '‘위쪽 길’이나 ‘아래쪽 길’을 이어 견주어 보세요.'
	}}
	tries={[
		{ title: '길을 모두 잇기', look: '뭉툭하던 사람에게서 팔과 다리가 갈라져 나오고, 강아지와 나무의 모양도 살아납니다.', run: ready(() => { show(0); top = mid = true; }) },
		{ title: '틀린 점만 보기', look: '길을 모두 끊어도 자홍색은 물체의 속이 아니라 테두리를 따라 늘어섭니다.', run: ready(() => { show(0); top = mid = false; wrong = true; }) },
		{ title: '붙어 선 두 사람 칠하기', look: '모든 길을 이었는데도 두 사람이 한 덩어리입니다. 점마다 ‘사람’이라고만 답하기 때문입니다.', run: ready(() => { show(3); top = mid = true; }) },
		{ title: '길을 이어도 틀리는 그림 보기', look: '왼쪽 사람 앞의 공까지 사람이라고 칠합니다. 사람의 테두리는 또렷한데 공의 이름을 틀렸습니다.', run: ready(() => { show(4); top = mid = true; }) }
	]}
	change={{ from: 'faster-rcnn', text: '물체를 두른 상자 대신, 그림의 점 하나하나가 무엇인지 답합니다.' }}
	data="운동장 그림 (직접 만듦, CC0)"
	pre="신경망의 가중치(운동장 그림 6천 장으로 미리 배움), 시험 그림 {RATES.pictures}장으로 잰 겹친 비율과 테두리에서의 거리마다 틀린 비율"
>
	{#snippet intro()}
		<p>물체를 모양대로 오리려면 상자로는 모자라고, 점마다 무엇인지 알아야 합니다. U-Net은 그림을 줄여 무엇인지 알아본 뒤, 다시 키우며 점마다 답합니다.</p>
	{/snippet}

	{#snippet stage()}
		<svg class="src" width="0" height="0" aria-hidden="true"><symbol id={art} viewBox="0 0 96 96">{#each scene.shapes as s, j (j)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}</symbol><clipPath id="{uid}-in"><rect x="1.3" y="0" width="93.4" height="94.7" /></clipPath></svg>
		<div class="two">
			<div class="walk">
				<p class="cap">줄였다가 다시 키우기 <span>왼쪽으로 내려가 오른쪽으로 올라옴</span></p>
				<div class="u" bind:clientWidth={wide} style:height="{H * k}px">
					<svg viewBox="0 0 402 {H}" role="img" aria-label="U 모양으로 이어진 다섯 층. 위쪽 길은 {top ? '이음' : '끊음'}, 아래쪽 길은 {mid ? '이음' : '끊음'}">
						<path class={['flow', { lit: n >= 2 }]} d="M20 115V190H39M33.5 184.5l5.5 5.5-5.5 5.5" />
						<path class={['flow', { lit: n >= 3 }]} d="M64 239V314H150M144.5 308.5l5.5 5.5-5.5 5.5" />
						<path class={['flow', { lit: n >= 4 }]} d="M250 314H338V241M332.5 246.5l5.5-5.5 5.5 5.5" />
						<path class={['flow', { lit: n >= 5 }]} d="M361 190H382V117M376.5 122.5l5.5-5.5 5.5 5.5" />
						<path class={['flow', 'exit', { lit: n >= LAST }]} d="M405 66H424M418.5 60.5l5.5 5.5-5.5 5.5" />
						<text class="sub start" x="0" y="336">절반으로 줄임</text><text class="sub end" x="402" y="336">두 배로 늘림</text>
						{@render bridge('위쪽 길', top, () => (top = !top), 66, 95, 306, 16)}
						{@render bridge('아래쪽 길', mid, () => (mid = !mid), 190, 139, 262, 48)}
					</svg>
					{#each TILES as t, j (j)}
						<button type="button" class={['tile', j === 2 ? 'mid' : j > 2 ? 'right' : 'left', { on: n === j + 1 }]} style:left="{t.x * k}px" style:top="{t.y * k}px" style:width="{T * k}px" style:height="{T * k}px" aria-pressed={n === j + 1} aria-label="{t.n}×{t.n}칸 {t.c}장, 큰 그림에 겹쳐 보기" onclick={() => peek(j + 1)}>
							<span><b>{t.n}×{t.n}칸</b> {t.c}장</span>
							{#if maps[j]}<Pixels data={maps[j]} w={t.n} h={t.n} mode="model" label="{t.n}×{t.n}칸의 값" />{/if}
						</button>
					{/each}
				</div>
				<p class="note">층마다 여러 장 가운데 땅의 모양과 가장 닮은 한 장입니다. 진할수록 큰 값입니다.</p>
			</div>
			<div class="ans">
				<p class="cap">{#if tile}{tile.n}×{tile.n}칸으로 본 그림 <span>한 칸이 {size}×{size}화소</span>{:else if wrong}틀린 점 <span>정답과 다르게 답한 점 {int(grade?.wrong ?? 0)}개</span>{:else}종류만 칠하기 <span>{way === 'none' ? '길을 모두 끊은' : way === 'both' ? '길을 모두 이은' : `${NAME[way]} 이은`} 모델의 답</span>{/if}<button type="button" class="swap" onclick={() => { const v = !wrong; still(); wrong = v; }}>{wrong ? '칠한 답 보기' : '틀린 점 보기'}</button></p>
				<Photo {scene} marks={tags} fade={wrong ? 0.55 : 1} attach={press} label="{tile ? `${tile.n}×${tile.n}칸의 값을 겹친` : '점마다 종류를 칠한'} 운동장 그림. {tags.map((m) => m.text).join(', ')}">
					{#snippet under()}
						{#if shades}<rect class="veil" width="96" height="96" />{#each shades as d, q (q)}{#if d}<path class="cells" {d} opacity={((q + 1) / shades.length) * 0.92} />{/if}{/each}
						{:else if done}{@render painted(way)}{/if}
					{/snippet}
					{#if cell}<rect class="cell" x={cell.x} y={cell.y} width={cell.size} height={cell.size} />{/if}
					<g {@attach openSvg} data-grab class={['dot', { held }]} transform="translate({spot[0] + 0.5} {spot[1] + 0.5})" role="slider" tabindex="0" aria-label="주황 점" aria-valuenow={spot[0]} aria-valuemin={0} aria-valuemax={SIZE - 1} aria-valuetext="왼쪽에서 {spot[0]}, 위에서 {spot[1]}. {say ? `${KO[say.k]} ${percent(say.p)}` : ''}"
						onpointerdown={down} onpointermove={pull} onpointerup={drop} onpointercancel={drop} onkeydown={key}><circle class="reach" r="5.6" /><circle class="knob" r="1.9" /></g>
				</Photo>
			</div>
			<div class="four">
				<p class="cap">주황 점 둘레 <span>길마다 따로 배운 네 모델. 겹친 비율은 시험 그림 {RATES.pictures}장에서 잰 값</span></p>
				<div class="row">
					{#each WAYS as w (w)}
						<button type="button" class={['crop', { on: w === way }]} aria-pressed={w === way} onclick={() => choose(w)}>
							<svg viewBox="{win[0]} {win[1]} {WIN} {WIN}" aria-hidden="true"><use href="#{art}" width="96" height="96" opacity={wrong ? 0.55 : 1} />{@render painted(w)}<circle class="knob" cx={spot[0] + 0.5} cy={spot[1] + 0.5} r="1.5" /></svg>
							<em>{NAME[w]}</em><span>겹친 비율 <b class="num">{fmt(RATES[w].all, 2)}</b></span>
						</button>
					{/each}
				</div>
			</div>
			<div class="chance">
				<p class="cap">주황 점의 확률 <span>정답은 {KO[truth[i]]}</span></p>
				<ul>{#each odds as p, c (c)}<li class={{ top: say?.k === c }}><span>{SEG_KO[c]}</span><i style:--p="{100 * p}%" style:--t="var(--{tone(c)})"></i><b class="num">{percent(p)}</b></li>{/each}</ul>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 층씩 보기" step="다음 층" reset="처음으로" always />
		<Toggle label="위쪽 길" bind:checked={top} />
		<Toggle label="아래쪽 길" bind:checked={mid} />
		<Btn onclick={() => show(++turn)}>다른 그림</Btn>
	{/snippet}

	{#snippet now()}
		{#if !cur || !grade}
			<p>모델을 불러오고 있습니다. 잠시 뒤 그림이 칠해집니다.</p>
		{:else if tile && n < 4}
			<p><b>{tile.n}×{tile.n}칸으로 줄이기.</b> 그림의 {size}×{size}화소가 한 칸이 되었고, 칸마다 값이 {tile.c}개입니다. {mix.length > 1 ? `주황 점이 든 칸에는 ${josa(mixed.slice(0, 2).join(', '), '이')} 섞여 있습니다. 칸이 클수록 어디서 갈리는지 흐려집니다.` : `주황 점이 든 칸은 모두 ${KO[mix[0].k]}입니다.`}</p>
		{:else if tile}
			<p><b>{tile.n}×{tile.n}칸으로 늘리기.</b> 아래에서 올라온 값을 가로세로 두 배로 늘렸습니다. {#if n === 4 ? mid : top}여기에 내려갈 때의 {tile.n}×{tile.n}칸 값 {n === 4 ? 48 : 16}장을 옆에 붙여 섞으니 물체의 모양이 다시 드러납니다.{:else}{n === 4 ? '아래쪽' : '위쪽'} 길이 끊겨, 잘아진 칸에 넣을 새 정보가 없습니다.{/if}</p>
		{:else if n >= LAST}
			<p><b>점마다 답하기.</b> 칸마다 여덟 종류의 확률을 내고 그림 크기로 늘려, 점마다 확률이 가장 큰 종류를 적었습니다. {head}</p>
		{:else}
			<p>{head}</p>
			<p>{dot}</p>
			{#if rest}<p>{rest}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>그림을 절반씩 줄이며 내려갑니다. 한 칸이 넓은 자리를 한꺼번에 보게 되어 무엇인지 알아보기 쉽지만, 그 칸의 어디였는지는 흐려집니다. 올라올 때는 칸을 두 배씩 늘립니다. 늘리기만 해서는 흐려진 위치가 돌아오지 않으므로, 줄이기 전의 값을 옆에서 건네받아 나란히 붙입니다. 이 길을 스킵 연결이라고 합니다.</p>
		<p>ResNet의 지름길도 앞의 값을 뒤로 넘기지만, 받은 값을 <b>더해서</b> 깊은 신경망이 잘 배우게 합니다. U-Net은 더하지 않고 <b>옆에 붙여서</b> 잃어버린 위치를 되살립니다. 점마다 종류만 답하는 일은 의미 분할이라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\text{U-Net}&:\ [\,a_1,\ \dots,\ a_{24},\ \model{s_1,\ \dots,\ s_{16}}\,]\\[4pt]\text{ResNet}&:\ [\,a_1+s_1,\ a_2+s_2,\ \dots\,]\end{aligned}`} say="U-Net은 a 1부터 a 24까지 옆에 s 1부터 s 16까지 붙인다. ResNet은 a 1 더하기 s 1, a 2 더하기 s 2처럼 같은 차례끼리 더한다">
			위쪽 길이 한 칸에서 하는 일입니다. <M t={itex`a`} />는 아래에서 올라온 값, <M t={itex`s`} />는 건너온 값입니다. 더하면 둘이 섞여 버리지만, 붙이면 40개가 그대로 남아 어느 값을 얼마나 볼지 배울 수 있습니다. 주황 점이 든 칸의 값은 이렇습니다.
			<span class="strip" role="img" aria-label="주황 점이 든 칸에 아래에서 올라온 값 24개{top ? '와 건너온 값 16개' : '. 위쪽 길이 끊겨 건너온 값은 없음'}">
				<span class="part"><span class="bits">{#each fromLow as v, j (j)}<i style:--v={v}></i>{/each}</span><small>올라온 값 24개</small></span>
				<span class="part"><span class="bits">{#each across as v, j (j)}<i class={{ gone: !top }} style:--v={top ? v : 0}></i>{/each}</span><small>{top ? '건너온 값 16개' : '위쪽 길이 끊겨 없음'}</small></span>
			</span>
		</Formula>
		<Formula html={tex`\text{겹친 비율}=\frac{\text{겹친 점}}{\text{합친 점}}=\frac{\live{a}{800}}{\live{b}{1400}}=\model{\live{v}{0.54}}`} live={{ a: int(grade?.hit[focus] ?? 0), b: int(grade?.all[focus] ?? 0), v: fmt(grade ? grade.hit[focus] / Math.max(1, grade.all[focus]) : 0, 2) }} say="겹친 비율은 칠한 곳과 정답이 겹친 점의 수를 칠한 곳과 정답을 합친 점의 수로 나눈 값">
			지금 그림에서 {josa(KO[focus], '을')} 칠한 곳을 채점한 값입니다. 칠한 곳과 정답이 겹친 점의 수를, 둘을 합친 점의 수로 나눕니다. YOLO에서 상자를 채점한 IoU와 같은 계산입니다. 맞힌 점의 비율로 재면 하늘과 땅이 워낙 넓어, 사람을 하나도 칠하지 못해도 점수가 높게 나옵니다. 그래서 종류마다 겹친 비율을 구해 평균합니다.
		</Formula>
		<table class="tbl">
			<thead><tr><th scope="col">올라오는 길</th><th scope="col" class="n">가중치</th><th scope="col" class="n">겹친 비율</th></tr></thead>
			<tbody>{#each table as t (t.name)}<tr><th scope="row">{t.name}</th><td class="n">{int(t.r.weights)}개</td><td class="n">{fmt(t.r.all, 2)}</td></tr>{/each}</tbody>
		</table>
		<p class="say">시험 그림 {RATES.pictures}장, 여덟 종류의 평균입니다. 올라오는 길을 키우는 것보다 건너가는 길을 하나라도 잇는 편이 훨씬 낫습니다.</p>
	{/snippet}

	{#snippet graph()}
		<Chart label="주황 점을 지나는 가로줄에서 {KO[focus]}일 확률" height={220} x={[0, SIZE]} y={[0, 116]} xlabel="왼쪽에서부터 (화소)" ylabel="{KO[focus]}일 확률 (%)" fx={(v) => int(v)} fy={(v) => int(v)} vline={{ at: spot[0] + 0.5, text: '주황 점' }} series={lines} />
		<p class="say">큰 그림의 주황 점을 지나는 가로줄입니다. 정답은 테두리에서 0과 100 사이를 단번에 건너뜁니다. 길을 끊은 모델은 비스듬히 오르내려, 팔과 몸 사이처럼 좁은 틈을 메워 버립니다.</p>
		<Chart label="정답 테두리에서의 거리마다 틀린 점의 비율" height={210} x={[1, 6]} y={[0, 45]} xlabel="정답 테두리에서의 거리 (화소)" ylabel="틀린 점의 비율 (%)" fx={(v) => fmt(v, Number.isInteger(v) ? 0 : 1)} fy={(v) => fmt(v, v % 1 ? 1 : 0)} series={[{ name: '모두 이음', data: far('both'), tone: 'model' }, { name: '모두 끊음', data: far('none'), tone: 'ink' }]} />
		<p class="say">배우지 않은 그림 {RATES.pictures}장으로 쟀습니다. 길을 끊은 모델도 테두리에서 멀어지면 거의 틀리지 않습니다. 20점 이상 보이는 물체 {int(RATES.things)}개 가운데 {int(100 * RATES.none.known)}%는 절반 넘는 점을 제 이름으로 칠했고, 모두 이으면 {int(100 * RATES.both.known)}%입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>종류만 답하므로 붙어 선 두 사람을 한 덩어리로 칠합니다. 몇 사람인지 세려면 Mask R-CNN처럼 물체마다 따로 칠해야 합니다. 길이 되살리는 것은 주로 위치라서, 공을 사람으로 잘못 보는 일은 길을 이어도 남습니다.</p>
		<p>화면의 비교는 길을 끊은 모델에 불리합니다. 네 모델이 함께 쓰는 내려가는 길은 모두 이은 모델을 가르칠 때 배운 것이고, 나머지 셋은 올라오는 길만 새로 배웠기 때문입니다. 내려가는 길까지 똑같이 더 가르치면 모두 끊은 모델도 겹친 비율이 {fmt(RATES.whole.none, 2)}까지 오릅니다. 12×12칸에 위치를 더 담아 넘기는 법을 배우기 때문입니다. 그래도 모두 이은 모델이 {josa(fmt(RATES.whole.both, 2), '으로')} 앞서고, 끊은 모델의 올라오는 길을 더 크게 만들어도 {fmt(RATES.whole.wide, 2)} 그대로입니다.</p>
		<p>‘모두 이음’과 ‘모두 끊음’은 먼저 배워 둔 것이라 다른 두 모델과 학습 방법이 조금 다릅니다. 같은 방법으로 다시 가르쳐도 {fmt(RATES.again.both, 2)}와 {fmt(RATES.again.none, 2)}로 거의 그대로였습니다.</p>
		<p>모두 이은 모델에서 다시 가르치지 않고 길만 떼면, 건너올 값을 믿고 배운 터라 사람의 겹친 비율이 {fmt(RATES.both.by[2], 2)}에서 {fmt(RATES.raw.by[2], 2)}로 무너집니다. 원래의 U-Net은 합성곱층이 23개인 훨씬 깊은 신경망입니다. 여기 있는 것은 직접 그린 운동장 그림만 배운 작은 모델이라 실제 사진은 알아보지 못합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 5월 프라이부르크 대학교의 로네베르거, 피셔, 브록스가 발표했습니다. 정답이 표시된 의학 영상이 아주 적어도 세포 같은 부분을 정확히 나누어 칠하려고 만들었습니다. 신경망의 모양이 알파벳 U를 닮아 이런 이름이 붙었습니다.</p>
	{/snippet}
</Sim>

<style>
	.src { position: absolute; }
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 26px; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.note { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); min-height: 20px; }
	.ans :global(.photo) { cursor: pointer; }
	.swap { margin: -8px -6px -8px auto; padding: 8px 6px; border: 0; background: none; font: inherit; font-size: 13px; font-weight: 600; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 0.25em; cursor: pointer; }
	.paint { fill: var(--t); fill-opacity: 0.5; stroke: var(--t); stroke-width: 2px; stroke-linejoin: round; fill-rule: evenodd; vector-effect: non-scaling-stroke; }
	.halo { fill: none; stroke: var(--paper); stroke-width: 4.5px; stroke-linejoin: round; opacity: 0.8; vector-effect: non-scaling-stroke; }
	.line { fill: none; stroke: var(--ink); stroke-width: 1px; opacity: 0.7; vector-effect: non-scaling-stroke; }
	.bad { fill: var(--err); shape-rendering: crispEdges; }
	.veil { fill: var(--paper); opacity: 0.55; } .cells { fill: var(--model); shape-rendering: crispEdges; }
	.cell { fill: none; stroke: var(--hand); stroke-width: 2.5px; vector-effect: non-scaling-stroke; pointer-events: none; }
	.dot { cursor: grab; touch-action: none; outline: none; } .held { cursor: grabbing; }
	.reach { fill: transparent; }
	.knob { fill: var(--hand); stroke: var(--paper); stroke-width: 2.5px; vector-effect: non-scaling-stroke; }
	.dot:hover .knob, .held .knob { r: 2.4px; } .dot:focus-visible .knob { stroke: var(--ink); stroke-width: 3px; }

	.u { position: relative; }
	.u svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.flow, .wire, .tip { fill: none; stroke: var(--ink3); stroke-width: 1.75px; stroke-linecap: round; stroke-linejoin: round; } .flow.lit { stroke: var(--model); stroke-width: 2.5px; }
	.wire, .tip { stroke: var(--rule2); stroke-width: 2.5px; } .wire:not(.on) { stroke-dasharray: 2 6; } .wire.on, .tip.on { stroke: var(--model); }
	.gate { cursor: pointer; touch-action: manipulation; outline: none; } .hit { fill: transparent; } .gate:focus-visible .hit { stroke: var(--ink); stroke-width: 2px; }
	.blade { transform: rotate(-28deg); transition: transform 0.18s; } .on .blade { transform: none; }
	.blade path { fill: none; stroke: var(--hand); stroke-width: 5px; stroke-linecap: round; } .blade circle { fill: var(--hand); stroke: var(--paper); stroke-width: 2px; } .pole { fill: var(--ink2); }
	.gate:hover .blade path { stroke-width: 7px; }
	.u text { font-size: 13px; fill: var(--ink3); text-anchor: middle; } .u text.start { text-anchor: start; } .u text.end { text-anchor: end; } .u text.name { font-size: 14px; font-weight: 650; fill: var(--ink); }
	.tile { position: absolute; margin: 0; padding: 0; border: 0; background: var(--paper2); font: inherit; cursor: pointer; }
	.tile span { position: absolute; bottom: calc(100% + 3px); white-space: nowrap; font-size: 13px; line-height: 18px; color: var(--ink3); } .tile b { font-weight: 600; color: var(--ink2); }
	.left span { left: 0; } .right span { right: 0; } .mid span { left: 50%; transform: translateX(-50%); }
	.tile.on { outline: 2.5px solid var(--ink); outline-offset: 2px; } .tile.on b { color: var(--ink); font-weight: 700; }

	.two > .four { grid-column: 1 / -1; grid-row: 2; padding-right: 296px; min-width: 0; } .two > .chance { grid-column: 2; grid-row: 2; justify-self: end; width: 270px; }
	.row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
	.crop { display: flex; flex-direction: column; align-items: flex-start; margin: 0; padding: 0; border: 0; background: none; font: inherit; text-align: left; cursor: pointer; color: var(--ink2); font-size: 13px; line-height: 18px; }
	.crop svg { display: block; width: 100%; aspect-ratio: 1; margin-bottom: 4px; background: var(--paper); outline: 1px solid var(--rule2); }
	.crop em { font-style: normal; font-weight: 600; border-bottom: 2px solid transparent; } .crop.on em { color: var(--ink); border-color: var(--hand); } .crop span { color: var(--ink3); white-space: nowrap; } .crop b { color: var(--ink2); }
	.chance ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; font-size: 13px; line-height: 19px; }
	.chance li { display: grid; grid-template-columns: 82px minmax(0, 1fr) 38px; column-gap: 8px; align-items: center; color: var(--ink3); } .chance .top { color: var(--ink); font-weight: 650; }
	.chance i { height: 10px; background: linear-gradient(var(--t), var(--t)) left / var(--p) 100% no-repeat; border-left: 1px solid var(--rule2); } .chance b { font-weight: inherit; text-align: right; }

	.strip { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 12px; } .part { display: grid; gap: 3px; } .strip small { font-size: 13px; color: var(--ink3); }
	.bits { display: flex; } .bits i { width: 11px; height: 22px; background: color-mix(in srgb, var(--model) calc(var(--v) * 100%), var(--paper)); box-shadow: inset 0 0 0 0.5px var(--rule2); } .bits .gone { background: none; }
	.say { margin: 4px 0 26px; font-size: 15px; line-height: 1.65; color: var(--ink2); } .say:last-child { margin: 10px 0 0; }
	table { width: 100%; margin-top: 18px; }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); gap: 18px; } .ans { order: -1; } .exit { display: none; }
		.two > .four { grid-column: 1; grid-row: auto; padding-right: 0; } .row { grid-template-columns: repeat(2, minmax(0, 1fr)); } .two > .chance { grid-column: 1; grid-row: auto; justify-self: stretch; width: auto; }
	}
</style>
