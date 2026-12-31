<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Btn, Chart, Formula, Runner, tex, fmt, int, josa } from '#kit';
	import Grip from '../../worlds/boxes/Grip.svelte';
	import Photo from '../../worlds/boxes/Photo.svelte';
	import { judge, KO, marksOf, nameOf, percent, tagOf, truthOf, type Truth } from '../../worlds/boxes/judge.ts';
	import type { Mark } from '../../worlds/boxes/marks.ts';
	import { FIRST, pictureAt, type Picture } from '../../worlds/boxes/pictures.ts';
	import { Shot } from '../../worlds/boxes/shot.svelte.ts';
	import { area, iou } from '../../worlds/scene/geom.ts';
	import { detect, type RoiOut } from '../../worlds/scene/model.ts';
	import type { Box } from '../../worlds/scene/scene.ts';
	import { choose, grade, lost, MOST, needs, settle, STEPS, topOf, type Look } from './algo.ts';
	import { RATES } from './rates.ts';

	/* 차례표에 한 번에 보이는 자리의 수, 처음에 볼 자리의 수, 처음에 주황 상자를 놓는 빈 풀밭, 앵커의 수 */
	const SHOW = 12, HOME = STEPS.indexOf(5), SPARE: Box = [38, 22, 50, 46], ANCHORS = 432;
	const shot = new Shot(FIRST, (m, f, lap) => {
		const props = lap('rpn', () => choose(m.rpn(f)));
		return {
			yolo: lap('yolo', () => detect(m.yolo(f), { conf: 0.5 })),
			ranked: lap('roi', () => props.map((p, rank): Look => ({ rank, box: p.box, out: m.roi(f, p.box) }))),
			see: (box: Box) => m.roi(f, box)
		};
	});
	let dial = $state(HOME), turn = 0, left = $state(0);
	/* 주황 상자: 차례표에서 고른 자리(pick)이거나, 손으로 끌어다 놓은 자리(free) */
	let pick = $state(0), free = $state.raw<Box | null>(SPARE);

	const n = $derived(STEPS[dial]), out = $derived(shot.out), truth = $derived(truthOf(shot.scene)), ranked = $derived(out?.ranked ?? []);
	const run = new Runner({
		rate: 1.1,
		/* 한 번에 한 자리씩 본다. 다 보면 멈춘 화면으로 돌아와 다시 재생할 수 있다 */
		step() {
			if (run.count >= n) { run.pause(); run.count = -1; return; }
			free = null; pick = run.count; run.rate = n > SHOW ? (pick < SHOW - 1 ? 2.5 : 14) : 1.1;
		},
		reset() { turn = 0; home(); }
	});
	const still = () => { run.pause(); run.count = 0; };
	function show(p: Picture, box: Box | null = null, at = 0) { still(); free = box; pick = at; shot.show(p); }
	function home(count = 5) { dial = STEPS.indexOf(count); show(FIRST, SPARE); }

	/* ---------- 두 단계 ---------- */
	const k = $derived(run.count > 0 ? run.count : n);
	const hand = $derived(free ?? ranked[pick]?.box ?? null);
	const mine = $derived<Look | null>(out && free ? { rank: -1, box: free, out: out.see(free) } : (ranked[pick] ?? null));
	/** 주황 상자가 첫째 단계가 넘긴 자리가 아닌가 */
	const extra = $derived(!!mine && (mine.rank < 0 || mine.rank >= k));
	const looks = $derived(mine && extra ? [...ranked.slice(0, k), mine] : ranked.slice(0, k)), me = $derived(extra ? looks.length - 1 : pick);
	const ends = $derived(settle(looks)), got = $derived(out ? grade(looks, truth, ends) : null);
	const bare = $derived(extra ? grade(ranked.slice(0, k), truth) : got), rival = $derived(out ? judge(out.yolo, truth) : null);
	const filming = $derived(run.count > 0 && !free && pick === run.count - 1);

	/* ---------- 만지기 ---------- */
	const take = (i: number) => { run.pause(); free = null; pick = i; };
	const move = (b: Box) => { run.pause(); free = b; };
	/* 누른 곳을 두른 가장 작은 파란 상자를 고른다. 없으면 주황 상자를 그리로 옮긴다 */
	function tap(x: number, y: number) {
		let best = -1;
		ranked.slice(0, k).forEach(({ box: b }, i) => { if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && (best < 0 || area(b) < area(ranked[best].box))) best = i; });
		if (best >= 0) return take(best);
		if (!hand) return;
		const w = hand[2] - hand[0], h = hand[3] - hand[1], a = Math.max(0, Math.min(96 - w, x - w / 2)), b = Math.max(0, Math.min(96 - h, y - h / 2));
		move([a, b, a + w, b + h]);
	}
	const press = (el: HTMLElement) => {
		const on = (e: MouseEvent) => { if ((e.target as Element).closest('[data-grab]')) return; const r = el.getBoundingClientRect(); tap(((e.clientX - r.left) / r.width) * 96, ((e.clientY - r.top) / r.height) * 96); };
		el.addEventListener('click', on); return () => el.removeEventListener('click', on);
	};
	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (shot.out) f(); else wake.push(f); };
	onMount(() => {
		/* 막 불러온 코드는 느리므로, 시간을 제대로 재도록 같은 그림을 몇 번 더 본다 */
		let warm: ReturnType<typeof setTimeout>[] = [];
		shot.load(['yolo', 'rcnn']).then(() => { wake.forEach((f) => f()); wake = []; warm = [1, 2, 3].map((i) => setTimeout(() => shot.put(shot.scene), 150 * i)); });
		return () => { warm.forEach(clearTimeout); shot.stop(); };
	});

	/* ---------- 보이기 ---------- */
	const uid = $props.id(), art = `${uid}-art`, hole = `${uid}-hole`;
	/** 둘째 단계의 답 한마디: ‘사람 98%’, ‘배경 97%’ */
	const verdict = (o: RoiOut) => (topOf(o) ? tagOf(o) : `배경 ${percent(o.probs[0])}`);
	const what = (o: RoiOut) => (o.score > 0.5 ? KO[o.cls] : topOf(o) ? '모름' : '배경');
	const first = $derived.by((): Mark[] => [
		...ranked.slice(0, k).map((l, i): Mark => ({ box: l.box, kind: i < SHOW ? 'plain' : 'wait', text: i < SHOW ? String(i + 1) : undefined })).filter((_, i) => extra || i !== pick),
		...(mine ? [{ box: mine.box, kind: 'pick' as const, text: verdict(mine.out) }] : [])
	]);
	const second = $derived.by((): Mark[] => (!got || !mine ? [] : [
		...marksOf(got).filter((m) => run.count === 0 || m.kind !== 'missed'),
		{ box: mine.box, kind: 'pick', text: ends.fate[me]?.how === 'kept' ? undefined : verdict(mine.out) }
	]));
	const page = $derived(Math.floor(pick / SHOW) * SHOW);
	const cells = $derived(ranked.slice(page, page + SHOW).map((l, i) => { const r = page + i, on = r < k || (!free && r === pick); return { r, box: l.box, on, cut: r === k - 1, picked: !free && r === pick, thing: on && l.out.score > 0.5, what: on ? what(l.out) : '안 봄' }; }));
	const tops = $derived(mine ? mine.out.probs.map((p, i) => ({ name: i ? KO[i - 1] : '배경', p })).sort((a, b) => b.p - a.p).slice(0, 3) : []);
	/* 부르는 말이 같은 물체가 여럿이면 묶는다: ‘가운데의 강아지 둘’ */
	const names = (ts: Truth[]) => { const all = ts.map((t) => nameOf(t, truth)); return [...new Set(all)].map((v) => { const m = all.filter((q) => q === v).length; return m > 1 ? `${v} ${['둘', '셋', '넷'][m - 2] ?? `${m}개`}` : v; }).join(', '); };
	const whose = (l: Look) => (l.rank < 0 ? '주황 상자' : `${l.rank + 1}번째 자리`);

	/** 재생 중에 지금 자리의 끝 */
	const told = $derived.by(() => {
		const f = ends.fate[me];
		if (!mine || !f) return '';
		if (f.how === 'low') return topOf(mine.out) ? `둘째 단계의 답은 ${tagOf(mine.out)}입니다. 문턱 50%를 넘지 못해 버렸습니다.` : `둘째 단계는 배경(${percent(mine.out.probs[0])})이라고 보고 버렸습니다.`;
		const says = `둘째 단계의 답은 ${tagOf(mine.out)}입니다.`, old = looks.findIndex((_, i) => { const g = ends.fate[i]; return g.how === 'gone' && g.by === me; });
		if (f.how === 'gone') return `${says} ${whose(looks[f.by])}에서 찾은 상자와 ${percent(f.iou)} 겹쳐, 같은 물체로 보고 지웠습니다.`;
		const fine = got?.list.find((v) => v.d === mine.out)?.ok;
		return `${says} ${old < 0 ? (fine ? '새로 찾은 물체라 답으로 남겼습니다.' : '겹치는 상자가 없어 답으로 남겼지만, 틀린 상자입니다.') : `${whose(looks[old])}의 상자보다 더 확신해서 그 상자를 대신합니다.`}`;
	});
	/** 첫째 단계가 넘기지 않은 자리에 주황 상자를 놓았을 때 */
	const shown = $derived.by(() => {
		const f = ends.fate[me];
		if (!mine || !extra || !got || !bare || !f) return '';
		const gain = bare.missed.filter((t) => !got.missed.some((q) => q.i === t.i));
		if (gain.length) return `주황 상자가 놓인 자리를 보여 주자 둘째 단계가 ${josa(names(gain), '을')} 찾았습니다. 첫째 단계가 넘기지 않았을 뿐, 보기만 하면 알아봅니다.`;
		if (f.how === 'low') return '';
		if (f.how === 'gone') return `주황 상자가 놓인 자리도 ${tagOf(mine.out)}라고 답했지만, 이미 찾은 상자와 ${percent(f.iou)} 겹쳐 지웠습니다.`;
		return got.list.find((v) => v.d === mine.out)?.ok ? `주황 상자가 놓인 자리의 답 ${tagOf(mine.out)}가 이미 찾은 상자를 대신합니다.` : `주황 상자가 놓인 자리는 ${tagOf(mine.out)}라고 답했지만, 틀렸습니다.`;
	});
	const missing = $derived.by(() => {
		if (!got) return '';
		if (!got.missed.length) return '';
		const t = got.missed[0], who = nameOf(t, truth), w = lost(looks, ends, t, truth), q = needs(ranked, t, truth), head = got.missed.length > 1 ? `놓친 것은 ${names(got.missed)}입니다. ` : '', later = q > k ? ` ${q}번째 자리까지 보면 찾습니다.` : '';
		if (w.how === 'never') return `${head}${josa(who, '을')} 짚은 자리는 ${k}곳에 들지 못했습니다.${later || ` ${MOST}곳까지 늘려도 찾지 못합니다.`}`;
		const o = looks[w.i].out, over = iou(o.box, t.box), seen = `${head}${josa(who, '과')} 겹친 자리도`;
		if (w.how === 'gone') return `${head}${who}도 ${percent(o.score)}로 알아보았지만, ${tagOf(looks[w.by].out)} 상자와 ${percent(w.iou)} 겹쳐 같은 물체로 보고 지웠습니다.${later}`;
		if (topOf(o) !== t.cls + 1) return `${seen} 보았지만, 둘째 단계의 답은 ${verdict(o)}였습니다.${later}`;
		if (o.score <= 0.5) return `${seen} 보았지만, ${tagOf(o)}라서 문턱 50%를 넘지 못했습니다.${later}`;
		return `${seen} 보고 ${tagOf(o)}라고 답했지만, ${truth.some((c) => c.i !== t.i && c.cls === t.cls && iou(o.box, c.box) > over) ? `그 상자는 곁에 있는 다른 ${KO[t.cls]}에 더 가까웠습니다.` : `상자가 절반도 겹치지 않아(${Math.floor(100 * over)}%) 찾은 것으로 치지 않았습니다.`}${later}`;
	});

	const other = $derived(rival ? `YOLO는 ${rival.right}개를 ${rival.wrong ? '찾았고' : '찾았습니다'}${rival.missed.length ? `(놓친 것: ${names(rival.missed)})` : ''}${rival.wrong ? ` 틀린 상자도 ${rival.wrong}개 남겼습니다` : ''}.` : '');

	/* ---------- 재어 둔 것과 지금 재는 것 ---------- */
	const E = RATES.even, D = E.duel, laps = $derived(shot.laps), each = $derived((laps.roi ?? 0) / Math.max(1, ranked.length));
	const took = (count: number) => (laps.eye ?? 0) + (laps.rpn ?? 0) + count * each, solo = $derived((laps.eye ?? 0) + (laps.yolo ?? 0));
	const sec = (v: number) => (out ? `${fmt(v / 1000, 3)}초` : '–');
	/* 작은 물체부터 */
	const rows = [1, 3, 2, 0, 5, 4].map((c) => ({ name: KO[c], a: E.yolo.by[c], b: E.faster.by[c] }));
	const reach = $derived(RATES.reach[k - 1]), found = $derived(RATES.found[k - 1]);
	const line = (key: 'reach' | 'found') => RATES[key].map((v, i): [number, number] => [i + 1, 100 * v]);
	/* 곱셈의 수. 만 번을 단위로 반올림해 더한다 */
	const C = { eye: Math.round(RATES.cost.eye / 1e4), rpn: Math.round(RATES.cost.rpn / 1e4), roi: Math.round(RATES.cost.roi / 1e3) / 10 };
	/* 만 번으로 센 수를 억과 만으로 끊어 읽는다: 11833 → ‘1억 1,833만’ */
	const big = (v: number) => { const all = Math.round(v), up = Math.floor(all / 1e4); return up ? `${int(up)}억 ${int(all % 1e4)}만` : `${int(all)}만`; };
	const share = (v: number) => int(100 * v / E.pictures);
</script>

{#snippet crop(b: Box, side: number, five = false)}
	{const w = $derived(b[2] - b[0])}
	{const h = $derived(b[3] - b[1])}
	{const s = $derived(side / Math.max(w, h))}
	<svg class="crop" width={w * s} height={h * s} viewBox="{b[0]} {b[1]} {w} {h}" preserveAspectRatio="none" aria-hidden="true">
		<use href="#{art}" width="96" height="96" />
		{#if five}<path class="five" d={[1, 2, 3, 4].map((i) => `M${b[0] + (w * i) / 5} ${b[1]}v${h}M${b[0]} ${b[1] + (h * i) / 5}h${w}`).join('')} />{/if}
	</svg>
{/snippet}

<Sim
	legend={[{ tone: 'model', text: '모델이 낸 상자', mark: 'line' }, ...(got?.wrong ? [{ tone: 'err', text: '틀린 상자', mark: 'line' }] as const : []), { tone: 'good', text: '놓친 물체', mark: 'dash' }, { tone: 'hand', text: '끌어 옮기는 상자', mark: 'ring' }]}
	predict={{
		ask: '자리를 5곳만 보는 지금은 학교 앞에 선 사람을 놓쳤습니다. 무엇을 바꾸면 이 사람을 찾을까요?',
		options: ['둘째 단계를 더 정확한 모델로 바꾼다', '살펴볼 자리를 늘린다', '둘 가운데 어느 쪽을 바꾸어도 된다'],
		answer: 1,
		because: '사람을 제대로 두른 자리는 8번째라 둘째 단계로 넘어간 5곳에 들지 못했습니다. 보지 않은 사람은 아무리 정확한 모델도 찾지 못합니다. 지금의 둘째 단계도 그 자리만 보여 주면 98%로 사람이라고 답합니다.',
		check: '주황 상자를 끌어 사람 위에 놓아 보세요. ‘살펴볼 자리’를 8곳으로 늘려도 찾습니다.'
	}}
	tries={[
		{ title: '빠뜨린 사람 위에 상자 놓기', look: '둘째 단계가 곧바로 사람이라고 답합니다(98%). 알아볼 줄 아는 사람을 놓친 까닭은 첫째 단계가 이 자리를 넘기지 않았기 때문입니다.', run: ready(() => { home(); free = [21, 22, 34, 48]; }) },
		{ title: 'YOLO가 헷갈린 창문 보기', look: 'YOLO는 이 학교 창문을 32%로 공이라고 보았습니다. 문턱 50%를 넘지 못해 답에서는 빠졌을 뿐입니다. 같은 자리를 다시 본 둘째 단계는 공은 11%, 배경은 78%라고 답합니다.', run: ready(() => { home(); free = null; pick = 10; }) },
		{ title: '자리를 100곳으로 늘리기', look: '여섯 물체를 모두 찾습니다. 그런데 8곳만 볼 때도 이미 여섯을 다 찾았습니다. 100곳 가운데 80곳은 물체로 보지 않고 버렸고, 걸린 시간만 늘었습니다.', run: ready(() => { home(MOST); free = null; }) },
		{ title: 'YOLO가 이기는 그림', look: '나란히 선 두 사람을 YOLO는 둘 다 찾습니다. 여기서는 오른쪽 사람도 96%로 알아보고는, 옆 사람의 상자와 68% 겹쳐 같은 사람으로 보고 지웠습니다.', run: ready(() => { dial = STEPS.indexOf(24); show({ seed: 3541 }, null, 8); }) }
	]}
	change={{ from: 'yolo', text: '칸이 낸 답을 그대로 쓰지 않고, 고른 자리마다 특징을 한 번 더 읽어 이름을 정하고 상자를 다듬습니다.' }}
	data="운동장 그림 (직접 만듦, CC0)"
	pre="신경망의 가중치(운동장 그림 6천 장으로 미리 배움), 시험 그림 600장과 3,000장으로 잰 비율"
>
	{#snippet intro()}
		<p>YOLO는 그림을 칸으로 나누고 모든 칸이 한꺼번에 답해서 빠르지만, 작은 물체를 곧잘 놓칩니다. Faster R-CNN은 일을 둘로 나눕니다. 첫째 단계에서 물체가 있을 만한 자리를 고르고, 둘째 단계에서 그 자리만 오려 다시 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<svg class="src" width="0" height="0" aria-hidden="true"><symbol id={art} viewBox="0 0 96 96">{#each shot.scene.shapes as s, i (i)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}</symbol></svg>
		<div class="two">
			<div class="one" bind:clientWidth={left}>
				<p class="cap">첫째 단계가 고른 자리 {k}곳 <span>번호는 점수 차례</span></p>
				<Photo scene={shot.scene} marks={first} tags={SHOW + 1} attach={press} label="운동장 그림 위에 첫째 단계가 고른 자리 {k}곳">
					{#if hand && out && left}<Grip box={hand} label="주황 상자" say={mine ? verdict(mine.out) : ''} onmove={move} />{/if}
				</Photo>
				<p class="note">시험 그림 600장에서는 물체의 <b class="num">{int(100 * reach)}%</b>를 짚습니다.</p>
			</div>
			<div class="ans">
				<p class="cap">둘째 단계가 찾은 물체 {got ? `${got.right}개` : ''} <span>흐린 곳은 보지 않은 곳</span></p>
				<Photo scene={shot.scene} marks={second} attach={press} label="고른 자리만 보이는 운동장 그림. {second.filter((m) => m.text).map((m) => m.text).join(', ')}">
					{#snippet under()}
						{#if out}
							<mask id={hole} maskUnits="userSpaceOnUse" x="0" y="0" width="96" height="96"><rect class="all" width="96" height="96" />{#each looks as l, i (i)}<rect class="cut" x={l.box[0]} y={l.box[1]} width={l.box[2] - l.box[0]} height={l.box[3] - l.box[1]} />{/each}</mask>
							<rect class="veil" width="96" height="96" mask="url(#{hole})" />
							<path class="seat" d={looks.map(({ box: b }) => `M${b[0].toFixed(1)} ${b[1].toFixed(1)}H${b[2].toFixed(1)}V${b[3].toFixed(1)}H${b[0].toFixed(1)}Z`).join('')} />
						{/if}
					{/snippet}
					{#if hand && out}<Grip box={hand} label="다시 볼 주황 상자" say={mine ? verdict(mine.out) : ''} onmove={move} />{/if}
				</Photo>
				<p class="note">시험 그림 600장에서는 물체의 <b class="num">{int(100 * found)}%</b>를 찾습니다.</p>
			</div>
			<div class="queue">
				<p class="cap">점수 차례 {page + 1}–{page + SHOW}번째 자리 <span>둘째 단계의 답{cells.some((c) => !c.on) ? '. 주황 줄 뒤는 보지 않습니다' : ''}</span></p>
				<div class="cells">
					{#each cells as c (c.r)}
						<button type="button" class={['cell', { off: !c.on, cut: c.cut, picked: c.picked }]} aria-pressed={c.picked} onclick={() => take(c.r)}>
							<span class="no">{c.r + 1}</span><span class="pic">{@render crop(c.box, 42)}</span><span class={['what', { thing: c.thing }]}>{c.what}</span>
						</button>
					{:else}<p class="wait">모델을 불러오고 있습니다.</p>{/each}
				</div>
			</div>
			<div class="lens">
				<p class="cap">주황 상자를 끌어 보세요</p>
				<div class="read">
					<span class="big">{#if hand}{@render crop(hand, 76, true)}{/if}</span>
					<ul aria-label="둘째 단계가 매긴 확률">{#each tops as t, i (i)}<li class={{ top: i === 0 }}><span>{t.name}</span><b class="num">{percent(t.p)}</b><i style:--p={t.p}></i></li>{/each}</ul>
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 자리씩 보기" step="다음 자리" reset="처음으로" always />
		<Slider label="살펴볼 자리" bind:value={dial} min={0} max={STEPS.length - 1} f={(v) => `${STEPS[v]}곳`} onchange={() => { still(); if (!free && pick >= STEPS[dial]) pick = 0; }} />
		<Btn onclick={() => show(pictureAt(++turn))}>다른 그림</Btn>
	{/snippet}

	{#snippet now()}
		{#if !out || !got || !mine || !rival}
			<p>모델을 불러오고 있습니다. 잠시 뒤 상자가 나타납니다.</p>
		{:else if filming}
			<p><b>{k}번째 자리.</b> {told}</p>
			<p>지금까지 물체 {got.total}개 가운데 <b class="num">{got.right}</b>개를 찾았습니다.{#if k === n}{' '}넘겨받은 {n}곳을 다 보았습니다.{/if}</p>
		{:else}
			<p>{run.count > 0 ? `넘겨받은 ${n}곳 가운데 ${k}곳까지 보았습니다.` : `첫째 단계가 ${ANCHORS}곳 가운데 ${k}곳을 골라 넘겼습니다.`} 둘째 단계는 {extra ? `그 자리와 주황 상자(${verdict(mine.out)})만` : '그 자리만'} 보고 물체 {#if got.right === got.total}<b class="num">{got.total}</b>개를 모두 찾았습니다.{:else}{got.total}개 가운데 <b class="num">{got.right}</b>개를 찾았습니다.{/if}{#if got.wrong}{' '}틀린 상자도 {got.wrong}개 남겼습니다.{/if}</p>
			{#if shown}<p>{shown}</p>{/if}
			{#if missing}<p>{missing}</p>{/if}
			<p>같은 그림에서 {other} 걸린 시간은 YOLO {sec(solo)}, Faster R-CNN <b class="num">{sec(took(k))}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>첫째 단계는 이름을 묻지 않습니다. 그림을 12×12칸으로 나누고, 칸마다 작은 것, 세로로 긴 것, 가로로 긴 것 세 가지 상자를 미리 깔아 둡니다(앵커). 이 {ANCHORS}곳마다 물체가 있을 것 같은 정도를 점수로 매기고, 상자를 물체에 맞게 옮기고 늘립니다. 거의 같은 자리는 하나만 남겨 점수가 높은 차례로 넘깁니다. 이 신경망을 RPN(영역 제안 신경망)이라고 부릅니다.</p>
		<p>둘째 단계는 넘겨받은 자리를 크기와 상관없이 5×5칸으로 읽고, 배경인지 여섯 물체 가운데 무엇인지 확률로 답하면서 상자를 한 번 더 다듬습니다. 어느 물체의 확률도 문턱(50%)을 넘지 못하면 버립니다. 같은 물체를 두른 상자가 여럿이면 가장 확신하는 것만 남깁니다.</p>
		<p>먼저 나온 R-CNN은 자리마다 신경망을 처음부터 돌렸습니다. 여기서는 그림 전체를 한 번만 통과시켜 특징 지도를 만들고, 두 단계가 그것을 나누어 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\text{찾은 비율}&=\model{\text{짚은 비율}}\times\text{알아본 비율}\\&=\model{\live{a}{0.000}}\times\live{b}{0.000}=\live{c}{0.000}\end{aligned}`} live={{ a: fmt(reach, 3), b: fmt(found / reach, 3), c: fmt(found, 3) }} say="찾은 비율은 첫째 단계가 짚은 비율에 둘째 단계가 알아본 비율을 곱한 값">
			시험 그림 600장에서 자리를 {k}곳 보았을 때입니다. 고른 자리 하나라도 물체와 30% 넘게 겹치면 <span class="k-model">짚은</span> 것으로 쳤습니다. 알아본 비율이 1이 되어도 찾은 비율은 짚은 비율을 넘지 못합니다.
		</Formula>
		<Formula html={tex`\text{곱셈}\approx\underbrace{2{,}356}_{\text{특징 뽑기}}+\underbrace{807}_{\text{자리 고르기}}+\live{n}{100}\times\underbrace{10.6}_{\text{다시 보기}}=\live{t}{4{,}223}\text{만 번}`} live={{ n: String(k), t: int(C.eye + C.rpn + k * C.roi) }} say="곱셈의 수는 특징을 뽑는 데 2356만, 자리를 고르는 데 807만, 자리 하나를 다시 볼 때마다 10만 6천">
			그림 한 장에 드는 곱셈의 수를 만 번 단위로 적었습니다(YOLO는 {int((RATES.cost.eye + RATES.cost.yolo) / 1e4)}만 번). 가장 무거운 특징 뽑기는 한 번만 하고 모든 자리가 나누어 씁니다. 자리마다 특징부터 새로 뽑는다면 {k}곳에 {big(k * (C.eye + C.roi))} 번이 듭니다. 이 화면은 자리를 하나씩 차례로 보느라 자리마다 준비하는 시간이 더 들어, 걸린 시간은 곱셈의 수보다 빠르게 늘어납니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="살펴볼 자리의 수에 따라 짚은 물체와 찾은 물체의 비율" height={230} x={[0, MOST]} y={[0, 100]} xlabel="살펴볼 자리 (곳)" ylabel="비율 (%)" fx={(v) => int(v)} fy={(v) => int(v)} vline={{ at: k, text: `지금 ${k}곳` }}
			series={[{ name: '첫째 단계가 짚은 물체', data: line('reach'), tone: 'model' }, { name: '끝에 찾은 물체', data: line('found'), tone: 'good' }]} />
		<p class="say">스무 곳을 넘기면 두 선 모두 거의 오르지 않습니다. 24곳에서 100곳으로 늘리면 틀린 상자만 그림 열 장에 {int(10 * RATES.wrong[23])}개에서 {int(10 * RATES.wrong[99])}개로 늘어납니다.</p>
		<table class="tbl">
			<thead><tr><th scope="col">견준 것</th><th scope="col" class="n">YOLO</th><th scope="col" class="n">Faster R-CNN</th></tr></thead>
			<tbody>
				<tr><th scope="row">그림 한 장에 걸린 시간</th><td class="n">{sec(solo)}</td><td class="n">{sec(took(RATES.some))}</td></tr>
				<tr><th scope="row">찾은 물체 모두</th><td class="n">{int(100 * E.yolo.all)}%</td><td class="n">{int(100 * E.faster.all)}%</td></tr>
				{#each rows as r (r.name)}<tr><th scope="row" class="in">{r.name}</th><td class="n">{int(100 * r.a)}%</td><td class="n">{int(100 * r.b)}%</td></tr>{/each}
			</tbody>
		</table>
		<p class="say">찾은 비율은 시험 그림 {int(E.pictures)}장에서 남긴 상자의 90%가 맞도록 두 모델의 문턱을 맞추고 쟀습니다. 시간은 지금 이 브라우저가 쟀고, 자리는 {RATES.some}곳을 보았습니다. 작은 물체부터 적었습니다. 공과 가방에서는 차이가 크고, 사람과 골대와 나무는 거의 같습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>두 번 본다고 늘 더 정확하지는 않습니다. 위의 표와 같은 문턱으로 시험 그림 {int(E.pictures)}장마다 놓친 물체와 틀린 상자를 세어 견주면, Faster R-CNN이 덜 틀린 그림이 {share(D.faster)}%, YOLO가 덜 틀린 그림이 {share(D.yolo)}%이고 나머지는 비겼습니다. 두 모델이 처음 나왔을 때는 Faster R-CNN이 더 정확하고 YOLO가 더 빨랐습니다. 뒤에 나온 한 번에 찾는 모델들은 정확도도 따라잡았습니다.</p>
		<p>그림을 오려 본다고 적었지만 실제로는 특징 지도에서 그 자리의 칸을 읽습니다. 그 칸에는 둘레의 모습도 조금 섞여 있습니다. 이 모델은 직접 그린 운동장 그림만 배운 작은 신경망이라 실제 사진은 알아보지 못합니다. 논문은 칸마다 앵커를 아홉 개 깔고 자리를 300곳 보았습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 6월 런사오칭과 동료들이 발표했습니다. 그때 널리 쓰던 방법은 물체가 있을 만한 곳을 고르는 데만 사진 한 장에 2초쯤 걸렸습니다. 그 일도 같은 합성곱 특징을 나누어 쓰는 신경망에 맡기자 그래픽 카드로 0.01초면 되었고, 두 단계를 합쳐 1초에 사진 5장을 보았습니다. 이름의 R은 영역(region)에서 왔고, R-CNN과 Fast R-CNN을 잇는 세 번째 방법입니다.</p>
	{/snippet}
</Sim>

<style>
	.src { position: absolute; }
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 26px; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.note { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); min-height: 20px; } .note b { color: var(--ink2); }
	.one :global(.photo), .ans :global(.photo) { cursor: pointer; }
	.all { fill: white; } .cut { fill: black; }
	.veil { fill: var(--paper); opacity: 0.86; }
	/* 휴대전화에서는 첫째 그림을 빼는 대신 고른 자리를 둘째 그림에 가늘게 긋는다 */
	.seat { display: none; fill: none; stroke: var(--model); stroke-width: 1px; opacity: 0.7; vector-effect: non-scaling-stroke; }
	.queue, .lens { min-width: 0; }
	.two > .queue { grid-column: 1 / -1; grid-row: 2; padding-right: 212px; } .two > .lens { grid-column: 2; grid-row: 2; justify-self: end; width: 188px; }
	.cells { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); }
	.cell { position: relative; display: block; min-width: 0; margin: 0; padding: 0 0 2px; border: 0; background: none; font: inherit; color: var(--ink2); text-align: center; cursor: pointer; }
	.no { display: block; font-size: 12px; line-height: 16px; color: var(--ink3); font-variant-numeric: tabular-nums; }
	.pic { display: flex; align-items: center; justify-content: center; height: 44px; }
	.crop { display: block; outline: 1px solid var(--rule2); }
	.off .crop { opacity: 0.45; }
	.what { display: block; font-size: 13px; line-height: 20px; white-space: nowrap; color: var(--ink3); } .what.thing { color: var(--model-ink); font-weight: 650; }
	.picked .crop { outline: 3px solid var(--hand); }
	.cell.cut::after { content: ''; position: absolute; top: 2px; bottom: 2px; right: -1.5px; width: 3px; fill: none; background: var(--hand); }
	.read { display: flex; gap: 12px; align-items: center; min-height: 82px; }
	.big { flex: none; display: flex; align-items: center; justify-content: center; width: 80px; height: 80px; } .big .crop { outline: 3px solid var(--hand); }
	.five { fill: none; stroke: var(--ink); stroke-width: 1px; vector-effect: non-scaling-stroke; opacity: 0.4; }
	ul { flex: 1; list-style: none; margin: 0; padding: 0; min-width: 0; }
	li { display: grid; grid-template-columns: 1fr auto; font-size: 13px; line-height: 18px; color: var(--ink2); padding-bottom: 5px; } li b { font-weight: 550; } li.top { color: var(--ink); } li.top b { font-weight: 700; }
	li i { grid-column: 1 / -1; height: 4px; background: linear-gradient(to right, var(--model) calc(var(--p) * 100%), var(--rule) calc(var(--p) * 100%)); }
	.wait { grid-column: 1 / -1; margin: 0; min-height: 82px; font-size: 13px; color: var(--ink3); }
	.say { margin: 4px 0 26px; font-size: 15px; line-height: 1.65; color: var(--ink2); } .say:last-child { margin: 10px 0 0; }
	table { width: 100%; } .in { padding-left: 1em; }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); gap: 16px; }
		.one { display: none; } .seat { display: block; }
		.two > .queue { padding-right: 0; } .two > .lens { grid-column: 1; grid-row: auto; justify-self: stretch; width: auto; }
		.cells { grid-template-columns: repeat(6, minmax(0, 1fr)); row-gap: 6px; }
	}
</style>
