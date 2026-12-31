<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Btn, Toggle, Pixels, Chart, Formula, Runner, tex, fmt, int, josa } from '#kit';
	import Grip from '../../worlds/boxes/Grip.svelte';
	import Photo from '../../worlds/boxes/Photo.svelte';
	import { judge, KO, nameOf, percent, tagOf, truthOf } from '../../worlds/boxes/judge.ts';
	import type { Mark } from '../../worlds/boxes/marks.ts';
	import { Shot } from '../../worlds/boxes/shot.svelte.ts';
	import { area, iou, maskPath } from '../../worlds/scene/geom.ts';
	import { rcnn, type Feat, type RoiOut, type SceneModel } from '../../worlds/scene/model.ts';
	import { buildScene, type Box, type SceneSpec } from '../../worlds/scene/scene.ts';
	import { topOf } from '../faster-rcnn/algo.ts';
	import { binOf, blobs, cutOf, duoOf, hiddenOf, lead, line, pairAt, PAIRS, rangeOf, sceneOf, setGap, shareOf, spread, touching, wiped, type Cut, type Duo, type Pair } from './algo.ts';
	import { RATES } from './rates.ts';

	/* 사람마다의 색. 나머지 물체는 모두 파랑 */
	const INK = ['c2', 'c4', 'c3', 'c5'] as const, HOLE = 28;
	type Want = { box: Box; cls: number };
	/** 종류마다의 지도를 덩어리로 묶는다 */
	const group = (maps: readonly Float32Array[], side: number) => maps.flatMap((on, cls) => blobs(on, side).map((b) => ({ cls, box: b.box, d: maskPath(b.map, b.side), map: spread(b) })));
	/** 그림 한 장을 본 답. 오린 조각은 적어 두었다가 다시 쓴다 */
	function look(m: SceneModel, f: Feat) {
		const all = rcnn(m, f, { conf: 0.5 }), prob = m.unet(f).prob, kept = new WeakMap<Want, (Cut & { d: string })[]>();
		const make = (d: Want, round: boolean) => { const c = cutOf(m, f, d, round); return { ...c, d: maskPath(c.prob, HOLE, HOLE, 0.5, c.box) }; };
		const cut = (d: Want, round: boolean) => { const q = kept.get(d) ?? []; kept.set(d, q); return (q[Number(round)] ??= make(d, round)); };
		return { found: line(all.found), looks: all.seen, lumps: group(KO.map((_, k) => lead(prob, 2 + k)), 48), cut, see: (box: Box) => m.roi(f, box) };
	}
	type Look = ReturnType<typeof look>;
	let model: SceneModel | null = null;
	const shot = new Shot<Look>(PAIRS[0], (m, f) => look((model = m), f));
	let turn = 0, gap = $state(0), duo = $state.raw<Duo>({ back: 0, front: 0, side: 1 }), range = $state.raw({ near: 1, far: 30 });
	/* 고른 물체(그림 속 번호. 음수면 -1-찾은 차례)이거나, 손으로 끌어다 놓은 자리(free) */
	let who = $state(0), free = $state.raw<Box | null>(null), round = $state(false), exact = $state(false);

	const run = new Runner({
		rate: 0.7,
		/* 상자를 하나씩 오린다. 다 오리면 멈춘 화면으로 돌아와 다시 재생할 수 있다 */
		step() { free = null; if (run.count >= (out?.found.length ?? 0)) { run.pause(); run.count = -1; return; } who = idOf(run.count); },
		reset() { turn = 0; show(PAIRS[0]); }
	});
	const still = () => { run.pause(); run.count = 0; };
	function another() { show(pairAt(++turn)); }
	function show(p: Pair, to?: number) {
		still(); free = null; round = false; exact = false;
		const s = sceneOf({ ...p, gap: to ?? p.gap }); duo = duoOf(s)!; range = rangeOf(s, duo); gap = to ?? p.gap; who = duo.front; shot.put(s);
		base = s.spec; seen = new Map(); note();
	}

	/* ---------- 두 사람 사이 ---------- */
	/* 사이를 끄는 동안 모델을 돌리면 느린 전화기에서 뚝뚝 끊긴다. 사이마다의 답을 적어 두고, 쉬는 틈에 가까운 사이부터 미리 본다 */
	let base: SceneSpec, seen = new Map<number, Look>(), wish = 0, frame = 0, idle: ReturnType<typeof setTimeout> | undefined;
	function view(v: number) { const s = buildScene(setGap(base, duo, v)); if (model && !seen.has(v)) seen.set(v, look(model, model.backbone(s.img))); return s; }
	const slide = (v: number) => { still(); free = null; wish = v; frame ||= requestAnimationFrame(() => { frame = 0; shot.scene = view(wish); shot.out = seen.get(wish) ?? null; }); };
	function* ahead() {
		const from = gap, all = Array.from({ length: range.far - range.near + 1 }, (_, i) => range.near + i).sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
		for (const v of all) { if (!seen.has(v)) { view(v); yield; } const o = seen.get(v); for (const d of o?.found ?? []) { o!.cut(d, false); yield; } }
	}
	const rest = (g: Generator) => { idle = setTimeout(() => { if (!g.next().done) rest(g); }, 25); };
	/** 지금 보이는 답을 적어 두고 나머지를 미리 보기 시작한다 */
	function note() { halt(); if (shot.out) { seen.set(gap, shot.out); rest(ahead()); } }
	function halt() { shot.stop(); clearTimeout(idle); if (frame) cancelAnimationFrame(frame); frame = 0; }
	show(PAIRS[0]);

	/* ---------- 두 방법 ---------- */
	const out = $derived(shot.out), scene = $derived(shot.scene), truth = $derived(truthOf(scene)), inst = $derived(scene.inst()), graded = $derived(out ? judge(out.found, truth) : null);
	const bySeg = $derived.by(() => { const seg = scene.seg(); return KO.map((_, k) => Float32Array.from(seg, (v) => Number(v === 2 + k))); });
	const hid = $derived(hiddenOf(scene, duo)), touch = $derived(touching(bySeg[0], inst, scene, duo)), bin = $derived(binOf(touch, hid)), rate = $derived(RATES.pairs[bin]);
	const left = $derived((exact ? group(bySeg, 96) : (out?.lumps ?? [])).map((b) => ({ ...b, heads: b.cls ? 0 : truth.filter((t) => t.cls === 0 && shareOf(b.map, inst, scene, t.i).cover > 0.2).length })));
	const lumps = $derived(left.filter((b) => b.cls === 0)), kind = $derived(bin ? `${10 * bin - 10}–${10 * bin}% 가려진` : '두 사람이 떨어진');
	const cut = (d: Want, r: boolean) => { const c = out!.cut(d, r); return { ...c, share: shareOf(c.map, inst, scene) }; };
	const cuts = $derived(out ? out.found.map((d) => cut(d, round)) : []);
	const names = $derived((out?.found ?? []).map((d, i, all) => { const same = all.filter((q) => q.cls === d.cls); return same.length > 1 ? `${KO[d.cls]} ${same.indexOf(d) + 1}` : KO[d.cls]; }));
	const tone = (i: number) => (out?.found[i]?.cls === 0 ? INK[i % INK.length] : 'model');
	const idOf = (i: number) => { const v = graded?.list[i]; return v && v.of >= 0 ? v.of : -1 - i; };
	const k = $derived(run.count > 0 ? run.count : cuts.length);
	/** 주황 상자가 두른 것의 차례. 고른 물체를 찾지 못했으면 그 자리에 가장 가까운 상자 */
	const at = $derived.by(() => {
		if (!graded || !graded.list.length) return -1;
		if (run.count > 0) return run.count - 1;
		const i = who < 0 ? -1 - who : graded.list.findIndex((v) => v.of === who);
		if (i >= 0 && i < graded.list.length) return i;
		const b = scene.objects[Math.max(0, who)]?.box, near = graded.list.map((v) => (b ? iou(v.d.box, b) : 0));
		return near.indexOf(Math.max(...near));
	});
	const hand = $derived(free ?? out?.found[at]?.box ?? null), asked = $derived<RoiOut | null>(out && free ? out.see(free) : null);
	const here = $derived(free ? (asked && topOf(asked) ? cut({ box: free, cls: asked.cls }, round) : null) : (cuts[at] ?? null));
	/** 같은 상자를 반올림하지 않고 읽었을 때 */
	const plain = $derived(round && here && hand ? cut({ box: hand, cls: here.cls }, false) : null);

	/* ---------- 만지기 ---------- */
	const take = (i: number) => { still(); free = null; who = idOf(i); };
	const move = (b: Box) => { still(); free = b; };
	/* 누른 점을 칠한 상자를 고른다. 없으면 그 점을 두른 가장 작은 상자, 그것도 없으면 주황 상자를 그리로 옮긴다 */
	function tap(x: number, y: number) {
		const p = Math.floor(y) * 96 + Math.floor(x), on = cuts.findIndex((c) => c.map[p] > 0.5), inside = cuts.map((c, i) => ({ i, b: c.box })).filter(({ b }) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]).sort((a, b) => area(a.b) - area(b.b))[0];
		if (on >= 0 || inside) return take(on >= 0 ? on : inside.i);
		const w = hand ? hand[2] - hand[0] : 24, h = hand ? hand[3] - hand[1] : 48, a = Math.max(0, Math.min(96 - w, x - w / 2)), b = Math.max(0, Math.min(96 - h, y - h / 2));
		if (out) move([a, b, a + w, b + h]);
	}
	const press = (el: HTMLElement) => {
		const on = (e: MouseEvent) => { if ((e.target as Element).closest('[data-grab]')) return; const r = el.getBoundingClientRect(); tap(((e.clientX - r.left) / r.width) * 96, ((e.clientY - r.top) / r.height) * 96); };
		el.addEventListener('click', on); return () => el.removeEventListener('click', on);
	};
	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (shot.out) f(); else wake.push(f); };
	onMount(() => { shot.load(['rcnn', 'mask', 'unet']).then(() => { note(); wake.forEach((f) => f()); wake = []; }); return halt; });

	/* ---------- 보이기 ---------- */
	const uid = $props.id(), art = `${uid}-art`;
	const verdict = (o: RoiOut) => (topOf(o) ? tagOf(o) : `배경 ${percent(o.probs[0])}`);
	const tags = $derived(left.map((b): Mark => ({ box: b.box, kind: exact ? 'missed' : 'plain', text: KO[b.cls], bare: true, tone: exact || b.cls ? undefined : 'c2' })));
	const marks = $derived.by((): Mark[] => (!graded ? [] : [
		...(run.count ? [] : graded.missed.map((t): Mark => ({ box: t.box, kind: 'missed', text: `놓친 ${KO[t.cls]}` }))),
		...graded.list.slice(0, k).map((v, i): Mark => ({ box: v.d.box, kind: v.ok ? 'right' : 'wrong', text: v.ok ? names[i] : `${names[i]} 틀림`, tone: v.ok && !v.d.cls ? tone(i) : undefined })).filter((_, i) => i !== at),
		...(round && here ? [{ box: here.read, kind: 'gone' as const, text: '읽은 자리' }] : []),
		...(hand ? [{ box: hand, kind: 'pick' as const, text: free && asked ? verdict(asked) : names[at] }] : [])
	]));
	/** 오려 낸 것들. 주황 상자를 손으로 옮겼으면 그 조각으로 바꾼다 */
	const bits = $derived(cuts.slice(0, k).map((c, i) => ({ c: free && i === at ? here : c, name: free && i === at ? '주황 상자' : names[i], tone: free && i === at ? hue : tone(i), on: i === at })));
	const people = $derived(cuts.slice(0, k).filter((c) => c.cls === 0).length);
	/** 물체를 부르는 말. 찾은 것이면 이름표대로. 두 사람 가운데 하나만 찾았으면 앞뒤로 부른다 */
	const call = (i: number) => {
		const v = graded?.list.findIndex((q) => q.of === i) ?? -1, t = truth.find((q) => q.i === i), pair = i === duo.back ? '뒷사람' : i === duo.front ? '앞사람' : '';
		return v >= 0 && !(pair && seat.includes(-1)) ? names[v] : pair || (t ? nameOf(t, truth) : KO[0]);
	};
	const seat = $derived([duo.back, duo.front].map((i) => graded?.list.findIndex((v) => v.of === i) ?? -1));
	const top = $derived.by(() => {
		if (!graded || !out) return '';
		const n = lumps.length, flat = `${exact ? '정답을 그대로 옮겨도, 종류만 칠하면' : '종류만 칠하면'} ${n > 1 ? `사람이 ${n}덩어리로 나옵니다` : '둘이 한 덩어리로 나옵니다'}.`, near = hid > 0.005 ? `두 사람이 겹쳐 뒷사람이 ${percent(hid)} 가려졌습니다.` : '두 사람이 닿아 있습니다.';
		if (!touch) return n > 1 ? '두 사람이 떨어져 있어 종류만 칠해도 두 덩어리로 나옵니다. 이럴 때는 어느 쪽으로 칠해도 사람을 셀 수 있습니다.' : '두 사람이 닿지는 않았지만 바짝 붙어 있어, 종류만 칠하면 한 덩어리로 나옵니다.';
		const gone = seat[0] < 0 ? duo.back : seat[1] < 0 ? duo.front : -1, more = graded.list.filter((v) => !v.ok && v.d.cls === 0).length;
		if (gone < 0) return `${near} ${flat} 상자마다 칠하면 ${seat.some((i) => cuts[i].share.iou <= 0.5) ? '상자는 둘이지만, 모양은 제대로 나누지 못했습니다' : '두 조각으로 나뉩니다'}.${more ? ` 잘못 친 사람 상자도 ${more}개 있습니다.` : ''}`;
		/* 상자를 잃은 까닭: 알아보고도 옆 사람의 상자와 겹쳐 지웠는가 */
		const b = truth.find((t) => t.i === gone)?.box, who = gone === duo.back ? '뒷사람' : '앞사람';
		if (!b) return `${near} ${flat} 뒷사람은 거의 보이지 않아 정답에서도 세지 않습니다.`;
		const saw = wiped(out.looks, out.found, b, scene.objects[gone === duo.back ? duo.front : duo.back].box), over = saw ? Math.max(0, ...out.found.filter((d) => d.cls === 0).map((d) => iou(d.box, saw.box))) : 0;
		return `${near} 상자마다 칠해도 한 사람을 잃었습니다. ${saw && over > 0.5 ? `${who}도 알아보았지만, 두 상자가 ${percent(over)} 겹쳐 같은 사람으로 보고 하나를 지웠습니다.` : `${who}에게는 따로 상자를 치지 못했습니다.`} 상자가 없으면 모양도 그리지 못합니다.`;
	});
	const mine = $derived.by(() => {
		if (free && asked && !topOf(asked)) return `주황 상자를 놓은 자리는 배경(${percent(asked.probs[0])})이라고 보고 아무것도 칠하지 않습니다.`;
		if (!here || here.share.own < 0) return '';
		const s = here.share, own = call(s.own), kin = scene.objects.some((o) => o.i !== s.own && o.cls === scene.objects[s.own].cls), mix = kin ? (s.mixed >= 0.005 ? ` 조각의 ${josa(percent(s.mixed), '은')} 옆 ${KO[here.cls]}입니다.` : '') : '';
		if (free && s.iou < 0.3 && truth.filter((t) => t.cls === here.cls && iou(t.box, free!) > 0.15).length > 1) return `주황 상자가 두 ${KO[here.cls]} 사이에 걸쳐 있어 어느 쪽이 주인인지 애매합니다. 어느 쪽도 제대로 칠하지 못했습니다.`;
		const head = free && asked ? `주황 상자를 ${josa(tagOf(asked), '으로')} 보고 ${who >= 0 && s.own !== who ? `이제 ${josa(own, '을')}` : josa(own, '을')} 칠했습니다.` : `주황 상자의 조각은 ${own}의 ${josa(percent(s.cover), '을')} 담았습니다.`;
		return `${head}${mix} 정답과 겹친 비율은 ${fmt(s.iou, 2)}입니다.`;
	});
	const rounded = $derived.by(() => {
		if (!round || !here || !plain || !hand) return '';
		const own = plain.share.own, a = plain.share.iou, b = own < 0 ? 0 : shareOf(here.map, inst, scene, own).iou, slip = Math.max(...hand.map((v, i) => Math.abs(v - here.read[i])));
		return `자리를 반올림해 많게는 ${fmt(slip, 1)}화소 어긋난 곳을 읽었습니다. 겹친 비율이 ${fmt(a, 2)}에서 ${fmt(b, 2)}${b < a - 0.03 ? '로 떨어졌습니다' : b > a + 0.03 ? '로 올랐습니다' : '로, 거의 그대로입니다'}.`;
	});
	/* 주황 상자의 조각은 지금 칠한 사람의 색을 따른다. 상자를 옆 사람에게 끌고 가면 색이 바뀐다 */
	const hue = $derived.by(() => { const i = here && graded ? graded.list.findIndex((v) => v.of === here.share.own) : -1; return here?.cls ? 'model' : tone(i >= 0 ? i : Math.max(0, at)); });
	const cells = $derived(here ? here.prob.reduce((a, v) => a + Number(v > 0.5), 0) : 0);

	/* ---------- 재어 둔 것 ---------- */
	const X = [5, 15, 25, 35, 45, 55], curve = (key: 'blob' | 'cut') => X.map((x, i): [number, number] => [x, 100 * RATES.pairs[i + 1][key]]);
	/* 뒷사람이 50–60% 가려진 그림 */
	const half = RATES.pairs[6];
	/* 작은 물체부터 */
	const rows = [1, 3, 2, 0, 5, 4].map((c) => ({ name: KO[c], a: RATES.align.exact.by[c], b: RATES.align.round.by[c] }));
	const edge = $derived(hand?.[0] ?? 0), wide = $derived(hand ? hand[2] - hand[0] : 1), snapped = $derived(8 * Math.round(edge / 8));
</script>

{#snippet piece(d: string, b: Box, ink: string, id: string, side: number)}
	{const w = $derived(b[2] - b[0] + 3)}
	{const h = $derived(b[3] - b[1] + 3)}
	{const s = $derived(Math.min(side / h, (side * 1.1) / w, side / 26))}
	<svg class="piece" width={w * s} height={h * s} viewBox="{b[0] - 1.5} {b[1] - 1.5} {w} {h}" aria-hidden="true">
		<clipPath id="{uid}-{id}"><path {d} clip-rule="evenodd" /></clipPath>
		<path class="edge" {d} style:stroke="var(--{ink})" />
		<g clip-path="url(#{uid}-{id})"><use href="#{art}" width="96" height="96" /></g>
	</svg>
{/snippet}

<Sim
	legend={[...(exact ? [{ tone: 'good', text: '정답', mark: 'area' }] as const : []), { tone: 'c2', text: '사람', mark: 'area' }, ...(people > 1 ? [{ tone: 'c4', text: '둘째 사람', mark: 'area' }] as const : []), { tone: 'model', text: '다른 물체', mark: 'area' }, ...(graded?.missed.length && !run.count ? [{ tone: 'good', text: '놓친 물체', mark: 'dash' }] as const : []), { tone: 'hand', text: '끌어 옮기는 상자', mark: 'ring' }]}
	predict={{
		ask: '종류만 칠하는 모델은 점마다 ‘사람인가’에 답합니다. 이 답이 한 점도 틀리지 않으면, 겹쳐 선 두 사람을 따로 오려 낼 수 있을까요?',
		options: ['따로 오려 낼 수 있다', '그래도 한 덩어리로 나온다'],
		answer: 1,
		because: '두 사람이 맞닿은 자리의 점은 어느 쪽이든 ‘사람’이 맞습니다. 모두 맞혀도 어디까지가 누구인지는 답에 없습니다. 따로 오리려면 점마다 ‘누구의 몸인가’를 물어야 합니다.',
		check: '아래 ‘해 보기’에서 ‘종류만 칠하기에 정답 주기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '상자를 옆 사람에게 옮기기', look: '그림은 그대로인데 칠하는 사람이 바뀝니다. 누구를 칠할지는 상자가 정합니다.', run: ready(() => { show(PAIRS[0]); const b = scene.objects[duo.back].box; free = [b[0], b[1], b[2], b[3]]; }) },
		{ title: '종류만 칠하기에 정답 주기', look: '한 점도 틀리지 않았는데 두 사람은 여전히 한 덩어리입니다.', run: ready(() => { show(PAIRS[0]); exact = true; }) },
		{ title: '강아지의 자리를 반올림하기', look: '읽는 자리가 겨우 몇 화소 밀렸을 뿐인데 강아지의 등이 잘리고 배 아래의 풀밭까지 칠합니다.', run: ready(() => { show(PAIRS[0]); round = true; who = scene.objects.findIndex((o) => o.cls === 'dog'); }) },
		{ title: '절반 넘게 가려진 사람 보기', look: '상자를 하나만 쳤습니다. 그 한 조각에 두 사람의 몸이 함께 들어 있어, 세어 보면 한 사람입니다.', run: ready(() => show(PAIRS[2])) }
	]}
	change={{ from: 'faster-rcnn', text: '상자를 찾는 데서 멈추지 않고, 상자마다 그 안의 점 하나하나에 ‘이 상자의 주인인가’를 묻는 갈래를 하나 더 답니다.' }}
	data="운동장 그림 (직접 만듦, CC0)"
	pre="신경망의 가중치(운동장 그림 6천 장과, 사람이 바짝 모여 선 그림 5천 장으로 미리 배움), 시험 그림으로 잰 두 사람을 따로 오려 낸 비율과 겹친 비율"
>
	{#snippet intro()}
		<p>Faster R-CNN은 물체마다 네모난 상자를 칩니다. 상자 안에는 배경도, 옆 사람의 팔도 들어 있습니다. Mask R-CNN은 상자마다 그 안에서 주인의 모양만 따로 칠합니다.</p>
	{/snippet}

	{#snippet stage()}
		<svg class="src" width="0" height="0" aria-hidden="true"><symbol id={art} viewBox="0 0 96 96">{#each scene.shapes as s, i (i)}<path d={s.d} fill={s.fill} opacity={s.opacity} />{/each}</symbol></svg>
		<div class="two">
			<div class={['one', { exact }]}>
				<p class="cap">종류만 칠하기 <span>{exact ? '정답을 그대로 칠함' : '점마다 무엇인지 답함'}</span></p>
				<Photo {scene} marks={tags} label="점마다 종류만 칠한 운동장 그림. 사람은 {lumps.length}덩어리">
					{#snippet under()}{#each left as b, i (i)}<path class="halo" d={b.d} /><path class="paint" d={b.d} style:--t="var(--{exact ? 'good' : b.cls ? 'model' : 'c2'})" />{/each}{/snippet}
				</Photo>
				<p class="note">{kind} 시험 그림에서 따로 오린 비율 <b class="num">{int(100 * rate.blob)}%</b></p>
			</div>
			<div class="ans">
				<p class="cap">상자마다 따로 칠하기 <span class="tip">상자의 주인만 칠함</span><button type="button" class="again" onclick={another}>다른 그림</button></p>
				<Photo {scene} {marks} attach={press} label="상자마다 따로 칠한 운동장 그림. {marks.filter((m) => m.text).map((m) => m.text).join(', ')}">
					{#snippet under()}
						{#each cuts.slice(0, k) as c, i (i)}{#if !(free && i === at)}<path class="halo" d={c.d} /><path class={['paint', { back: free }]} d={c.d} style:--t="var(--{tone(i)})" />{/if}{/each}
						{#if free && here}<path class="halo" d={here.d} /><path class="paint" d={here.d} style:--t="var(--{hue})" />{/if}
					{/snippet}
					{#if hand && out}<Grip box={hand} label="주황 상자" say={asked ? verdict(asked) : names[at]} onmove={move} />{/if}
				</Photo>
				<p class="note">{kind} 시험 그림에서 따로 오린 비율 <b class="num">{int(100 * rate.cut)}%</b></p>
			</div>
			<div class="bits">
				<div class="stuck">
					<p class="cap">종류만 칠하면 <span>사람 {lumps.length}조각</span></p>
					<div class="row">{#each lumps as b, i (i)}<span class="bit">{@render piece(b.d, b.box, exact ? 'good' : 'c2', `l${i}`, 84)}<em>{b.heads > 1 ? `${['두', '세', '네'][b.heads - 2] ?? b.heads} 사람이 붙음` : '사람'}</em></span>{:else}<span class="wait">{out ? '사람이 없습니다.' : '모델을 불러오고 있습니다.'}</span>{/each}</div>
				</div>
				<div class="loose">
					<p class="cap">상자마다 칠하면 <span>사람 {people}조각</span></p>
					<div class="row">{#each bits as b, i (i)}<button type="button" class={['bit', { on: b.on }]} aria-pressed={b.on} onclick={() => take(i)}>{#if b.c}{@render piece(b.c.d, b.c.box, b.tone, `r${i}`, 84)}{:else}<span class="none">배경</span>{/if}<em>{b.name}</em></button>{/each}</div>
				</div>
			</div>
			<div class="lens">
				<p class="cap">주황 상자 안 <span>28×28칸의 답</span></p>
				<div class="read">
					{#if here}
						<Pixels data={here.prob} w={HOLE} h={HOLE} size={84} mode="model" label="주황 상자 안 28×28칸이 저마다 상자의 주인인지 답한 확률" />
						<svg class="arrow" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6h9M6.5 2.5 10 6 6.5 9.5" /></svg>
						{@render piece(here.d, here.box, hue, 'lens', 84)}
					{:else}<span class="wait">{out ? '배경이라 칠하지 않습니다.' : ''}</span>{/if}
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="하나씩 오리기" step="다음" reset="처음으로" always />
		<Slider label="두 사람 사이" bind:value={gap} min={range.near} max={range.far} f={() => (hid > 0.005 ? `뒷사람 ${percent(hid)} 가림` : touch ? '닿아 있음' : '떨어져 있음')} onchange={slide} />
		<Toggle label="자리 반올림" bind:checked={round} />
		<span class="wide"><Btn onclick={another}>다른 그림</Btn></span>
	{/snippet}

	{#snippet now()}
		{#if !out || !graded}
			<p>모델을 불러오고 있습니다. 잠시 뒤 두 그림이 칠해집니다.</p>
		{:else if run.count > 0}
			<p><b>{k}번째 상자.</b> {josa(tagOf(out.found[at]), '이라')}고 보고, 상자를 나눈 784칸 가운데 <b class="num">{int(cells)}</b>칸을 상자의 주인으로 칠했습니다.</p>
			<p>{mine}</p>
			{#if k === cuts.length}<p>찾은 상자 {k}개를 모두 오렸습니다.</p>{/if}
		{:else}
			<p>{top}</p>
			{#if mine}<p>{mine}</p>{/if}
			{#if rounded}<p>{rounded}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>상자를 찾는 데까지는 Faster R-CNN과 같습니다. 그다음 상자마다 특징 지도(신경망이 그림에서 뽑아낸 칸칸의 값)를 14×14칸으로 읽고 28×28칸으로 늘려, 칸마다 답을 냅니다. 묻는 것은 ‘사람인가’가 아니라 ‘이 상자의 주인인가’입니다. 그래서 상자 안에 들어온 옆 사람의 몸은 칠하지 않습니다. 이 답을 상자의 크기로 늘려 그림에 놓으면 모양이 됩니다.</p>
		<p>전에는 상자의 자리를 특징 지도의 칸에 맞춰 반올림했습니다. 이름을 맞히는 데는 괜찮았지만 모양은 어긋납니다. Mask R-CNN은 반올림하지 않고, 이웃한 네 칸의 값을 거리에 맞게 섞어 읽습니다. 이것을 RoIAlign이라고 부릅니다.</p>
		<p>점마다 종류만 칠하는 일은 의미 분할, 물체마다 따로 칠하는 일은 인스턴스 분할이라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{겹친 비율}=\frac{\text{조각과 정답이 겹친 넓이}}{\text{조각과 정답을 합친 넓이}}=\model{\live{v}{0.00}}`} live={{ v: fmt(here?.share.iou ?? 0, 2) }} say="겹친 비율은 조각과 정답이 겹친 넓이를 합친 넓이로 나눈 값">
			주황 상자의 조각을 채점한 값입니다. 두 사람을 한꺼번에 담은 조각은 두 사람 모두와 0.5를 넘게 겹칠 수 없습니다. 그래서 두 사람에게 저마다 0.5를 넘는 조각이 있을 때만 <span class="k-model">따로 오려 낸 것</span>으로 셉니다.
		</Formula>
		<Formula html={tex`\frac{\left|\,8\,[\,x\div 8\,]-x\,\right|}{\text{상자의 너비}}=\frac{|\live{a}{40}-\hand{\live{x}{43.2}}|}{\live{w}{9.1}}=\err{\live{r}{35}}\%`} live={{ a: String(snapped), x: fmt(edge, 1), w: fmt(wide, 1), r: int((100 * Math.abs(snapped - edge)) / wide) }} say="왼쪽 끝 x를 8로 나누어 반올림한 뒤 다시 8을 곱한 값과 x의 차이를 상자의 너비로 나눈 값">
			주황 상자의 왼쪽 끝을 반올림하면 상자 너비의 몇 %가 어긋나는지입니다. 대괄호는 반올림이고, 8은 가장 거친 특징 지도의 한 칸이 덮는 화소의 수입니다. 같은 3화소라도 큰 사람에게는 작고 공에게는 큽니다.
		</Formula>
		<Formula html={tex`L=L_{\text{종류}}+L_{\text{상자}}+L_{\text{모양}}`} say="손실은 종류가 틀린 정도, 상자가 틀린 정도, 모양이 틀린 정도를 더한 값">
			학습하면서 줄여 가는 틀린 정도(손실)입니다. 종류와 상자가 틀린 정도는 Faster R-CNN에도 있고, 모양이 틀린 정도가 새로 붙었습니다. 모양은 종류마다 한 장씩 따로 그리고, 상자의 종류에 맞는 한 장만 채점합니다. 그래서 모양을 그리는 갈래는 무엇인지 따지지 않고 주인인지 아닌지만 배웁니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="뒷사람이 가려진 비율에 따라 두 사람을 따로 오려 낸 비율" height={230} x={[0, 60]} y={[0, 100]} xlabel="뒷사람이 가려진 비율 (%)" ylabel="따로 오려 낸 비율 (%)" fx={(v) => int(v)} fy={(v) => int(v)} vline={hid > 0.005 && hid <= 0.6 ? { at: 100 * hid, text: `지금 ${percent(hid)}` } : undefined}
			series={[{ name: '상자마다 칠하기 (Mask R-CNN)', data: curve('cut'), tone: 'model' }, { name: '종류만 칠하기 (U-Net)', data: curve('blob'), tone: 'ink' }]} />
		<p class="say">사람 둘이 모여 선 시험 그림 {int(RATES.pairs.reduce((a, v) => a + v.n, 0))}장으로 쟀습니다. 두 사람이 닿지 않을 때는 종류만 칠해도 {int(100 * RATES.pairs[0].blob)}%를 따로 오려 냅니다(상자마다 칠하면 {int(100 * RATES.pairs[0].cut)}%). 닿는 순간 두 방법이 갈립니다.</p>
		<table class="tbl">
			<thead><tr><th scope="col">조각이 정답과 겹친 비율</th><th scope="col" class="n">그대로 읽기</th><th scope="col" class="n">반올림</th></tr></thead>
			<tbody>{#each rows as r (r.name)}<tr><th scope="row">{r.name}</th><td class="n">{fmt(r.a, 2)}</td><td class="n">{fmt(r.b, 2)}</td></tr>{/each}</tbody>
		</table>
		<p class="say">시험 그림 {int(RATES.align.pictures)}장의 물체 {int(RATES.align.things)}개에 정답 상자를 주고 쟀습니다. 작은 물체부터 적었습니다. 공은 가장 작지만 늘 상자를 꽉 채운 동그라미라 덜 떨어지고, 자세마다 모양이 다른 사람과 강아지가 가장 많이 떨어집니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>많이 겹치면 잘 나누지 못합니다. 뒷사람이 절반 넘게 가려진(50–60%) 시험 그림에서는 {int(100 * half.cut)}%만 따로 오려 냈습니다. {int(100 * half.lost)}%에서는 한 사람에게 상자가 남지 않아 모양을 그릴 기회조차 없었습니다. 그 가운데 {int((100 * half.wiped) / half.lost)}%는 두 사람을 모두 알아보고도, 많이 겹친 두 상자를 같은 사람으로 여겨 하나를 지운 것입니다. 그럴 때 남은 조각에는 두 사람의 몸이 섞이곤 합니다.</p>
		<p>하늘이나 잔디처럼 몇 개인지 셀 수 없는 것에는 상자를 치지 못합니다. 그런 곳까지 빠짐없이 칠하려면 점마다 종류를 맞히는 방법이 낫습니다. 또 보이는 부분만 오릴 뿐, 가려진 팔다리를 그려 주지는 않습니다. 이 모델은 직접 그린 운동장 그림만 배운 작은 신경망이라 실제 사진은 알아보지 못합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 3월 허카이밍과 동료들이 발표했습니다. 물체를 찾는 Faster R-CNN에 갈래를 하나 더 달아, 물체마다 그 모양까지 따라 칠하게 했습니다. 갈래를 더해도 크게 느려지지 않아 사진을 1초에 5장 보았습니다. 같은 갈래에 관절의 자리를 묻자 사람의 자세도 알아냈습니다. 물체의 모양대로 칠한 그림을 마스크라고 불러 이런 이름이 붙었습니다.</p>
	{/snippet}
</Sim>

<style>
	.src { position: absolute; }
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 26px; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.again { display: none; margin-left: auto; min-height: 34px; padding: 0 10px; border: 1px solid var(--rule); border-radius: 3px; background: none; font-size: 14px; font-weight: 600; cursor: pointer; }
	.again:hover { border-color: var(--ink); }
	.wide { display: contents; }
	.note { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); min-height: 20px; } .note b { color: var(--ink2); }
	.ans :global(.photo) { cursor: pointer; }
	.paint { fill: var(--t); fill-opacity: 0.5; stroke: var(--t); stroke-width: 2px; stroke-linejoin: round; fill-rule: evenodd; vector-effect: non-scaling-stroke; } .paint.back { fill-opacity: 0.2; }
	.halo { fill: none; stroke: var(--paper); stroke-width: 4.5px; stroke-linejoin: round; opacity: 0.8; vector-effect: non-scaling-stroke; }
	.bits, .lens { min-width: 0; }
	.two > .bits { grid-column: 1 / -1; grid-row: 2; display: flex; gap: 26px; padding-right: 226px; } .two > .lens { grid-column: 2; grid-row: 2; justify-self: end; width: 204px; }
	.stuck { flex: none; min-width: 150px; } .loose { flex: 1; min-width: 0; }
	.row { display: flex; gap: 4px 12px; align-items: flex-end; min-height: 108px; }
	.bit { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; min-width: 44px; margin: 0; padding: 0 2px 2px; border: 0; background: none; font: inherit; color: var(--ink2); } button.bit { cursor: pointer; }
	.bit em { font-style: normal; font-size: 13px; line-height: 18px; white-space: nowrap; border-bottom: 2px solid transparent; } .bit.on em { color: var(--ink); font-weight: 650; border-color: var(--hand); }
	.piece { display: block; overflow: visible; } .edge { fill: none; stroke-width: 5px; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
	.none { font-size: 13px; color: var(--ink3); line-height: 40px; }
	.read { display: flex; align-items: center; gap: 8px; min-height: 90px; }
	.arrow { flex: none; fill: none; stroke: var(--ink3); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
	.wait { font-size: 13px; color: var(--ink3); align-self: center; }
	.say { margin: 4px 0 26px; font-size: 14px; line-height: 1.6; color: var(--ink2); } .say:last-child { margin: 10px 0 0; }
	table { width: 100%; }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); gap: 16px; }
		/* 휴대전화에서는 종류만 칠한 그림을 빼고 그 조각만 보인다. 정답을 줄 때는 그 그림이 이야기의 중심이라 꺼낸다 */
		.one:not(.exact) { display: none; }
		/* 조작부가 세 줄이 되어 첫 화면의 그림을 가리지 않게, ‘다른 그림’은 그림 제목 줄에 놓는다 */
		.again { display: block; } .wide { display: none; }
		.cap { align-items: center; }
		.two > .bits { flex-direction: column; padding-right: 0; gap: 14px; } .row { min-height: 0; } .loose .row { flex-wrap: wrap; } .two > .lens { grid-column: 1; grid-row: auto; justify-self: stretch; width: auto; }
	}
	@media (max-width: 345px) { .tip { display: none; } }
</style>
