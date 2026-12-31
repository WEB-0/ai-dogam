<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Btn, Chart, Formula, M, Runner, openSvg, tex, itex, fmt, int, josa } from '#kit';
	import Photo from '../../worlds/boxes/Photo.svelte';
	import Movers from '../../worlds/boxes/Movers.svelte';
	import { judge, KO, marksOf, nameOf, percent, tagOf, truthOf, type Truth } from '../../worlds/boxes/judge.ts';
	import type { Mark } from '../../worlds/boxes/marks.ts';
	import { CROWD, FIRST, PAIR, pictureAt, type Picture } from '../../worlds/boxes/pictures.ts';
	import { Shot } from '../../worlds/boxes/shot.svelte.ts';
	import { area, centerOf, iou, overlap } from '../../worlds/scene/geom.ts';
	import { CELL, GRID, type Cell } from '../../worlds/scene/model.ts';
	import type { SceneSpec } from '../../worlds/scene/scene.ts';
	import { cellAt, fateOf, frame, homeOf, lost, sift } from './algo.ts';
	import { RATES } from './rates.ts';

	const ALL = GRID * GRID, EACH = 5 + KO.length, START = 9 * GRID + 4; // 처음에는 앉은 강아지의 칸을 고른다
	const shot = new Shot(FIRST, (m, f) => m.yolo(f));
	let th = $state(50), turn = 0;
	/* 고른 칸. 물체의 점을 누르거나 끌면 그 물체의 한가운데가 놓인 칸을 따라간다 */
	let spot = $state(START), follow = $state(-1);

	const cells = $derived(shot.out);
	const truth = $derived(truthOf(shot.scene));
	const at = $derived(follow < 0 ? spot : cellAt(...centerOf(shot.scene.objects[follow].box)));
	const got = $derived(cells ? sift(cells, th / 100) : null);
	const end = $derived(cells && got ? judge(got.kept.map((i) => cells[i]), truth) : null);

	/* ---------- 겹친 상자 지우기의 재생 ---------- */
	const run = new Runner({
		rate: 1,
		/* 1 은 지우기 전, 그 뒤로 한 차례씩. 다 지우면 채점한 답으로 돌아와 다시 재생할 수 있다 */
		step() { const n = got?.rounds.length ?? 0; run.rate = n > 12 ? 8 : 0.9; if (run.count > n || !n) { run.pause(); run.count = -1; } },
		reset() { turn = 0; show(FIRST); pick(START); }
	});
	const film = $derived(got && run.count > 0 ? frame(got, run.count) : null);
	const still = () => { run.pause(); run.count = 0; };

	/* ---------- 만지기 ---------- */
	const place = (i: number) => `${Math.floor(i / GRID) + 1}번째 줄 ${(i % GRID) + 1}번째 칸`;
	const pick = (i: number) => { spot = i; follow = -1; };
	function show(p: Picture, v = 50) { still(); th = v; follow = -1; shot.show(p); pick(got?.kept[0] ?? spot); }
	function moved(spec: SceneSpec, i: number) { still(); follow = i; shot.later(spec); }
	const choose = (el: HTMLElement) => {
		const tap = (e: MouseEvent) => { if ((e.target as Element).closest('[data-grab]')) return; const r = el.getBoundingClientRect(); pick(cellAt(((e.clientX - r.left) / r.width) * 96, ((e.clientY - r.top) / r.height) * 96)); };
		el.addEventListener('click', tap); return () => el.removeEventListener('click', tap);
	};
	function key(e: KeyboardEvent) {
		const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], x = at % GRID, y = Math.floor(at / GRID);
		if (d && x + d[0] >= 0 && x + d[0] < GRID && y + d[1] >= 0 && y + d[1] < GRID) pick(at + d[0] + d[1] * GRID);
		if (d) e.preventDefault();
	}

	let wake: (() => void)[] = [];
	const ready = (f: () => void) => () => { if (shot.out) f(); else wake.push(f); };
	onMount(() => { shot.load(['yolo']).then(() => { wake.forEach((f) => f()); wake = []; }); return shot.stop; });

	/* ---------- 보이기 ---------- */
	const me = $derived(cells?.[at] ?? null);
	const mine = $derived(got ? fateOf(got, at) : null);
	const path = (list: Cell[]) => list.map((c) => `M${c.box[0].toFixed(1)} ${c.box[1].toFixed(1)}H${c.box[2].toFixed(1)}V${c.box[3].toFixed(1)}H${c.box[0].toFixed(1)}Z`).join('');
	const faint = $derived(cells ? path(cells.filter((c) => c.score <= th / 100)) : '');
	const bold = $derived(cells ? path(cells.filter((c) => c.score > th / 100)) : '');
	const picked = $derived<Mark[]>(me ? [{ box: me.box, kind: 'pick', text: tagOf(me) }] : []);
	const marks = $derived.by((): Mark[] => {
		if (!cells || !end) return [];
		if (!film) return marksOf(end);
		const last = film.round?.keep, of = (i: number, kind: Mark['kind']): Mark => ({ box: cells[i].box, kind });
		return [...film.wait.map((i) => of(i, 'wait')), ...film.gone.map((i) => of(i, 'gone')), ...film.kept.filter((i) => i !== last).concat(last ?? []).map((i) => ({ ...of(i, 'plain'), text: tagOf(cells[i]), strong: i === last }))];
	});
	/** 고른 상자와 가장 많이 겹치는, 같은 종류의 다른 상자 */
	const other = $derived.by(() => {
		if (!me || !cells || !mine) return null;
		if (mine.how === 'gone') return cells[mine.by];
		let best: Cell | null = null, v = 0;
		for (const c of cells) if (c !== me && c.cls === me.cls && c.score > 0.05) { const q = iou(c.box, me.box); if (q > v) { v = q; best = c; } }
		return best;
	});
	const both = $derived(me && other ? area(overlap(me.box, other.box)) : 0);
	const whole = $derived(me && other ? area(me.box) + area(other.box) - both : 0);
	const groups = $derived(me ? [
		{ name: '물체가 있는가', items: [{ k: '있다', v: percent(me.obj), p: me.obj }] },
		{ name: '상자의 자리와 크기 (화소)', items: [...centerOf(me.box).map((v, i) => ({ k: i ? '세로 자리' : '가로 자리', v: int(v), p: -1 })), { k: '너비', v: int(me.box[2] - me.box[0]), p: -1 }, { k: '높이', v: int(me.box[3] - me.box[1]), p: -1 }] },
		{ name: '무엇인가', items: KO.map((k, i) => ({ k, v: percent(me.probs[i]), p: me.probs[i] })) }
	] : []);
	/* 곱셈이 반올림 때문에 어긋나 보이지 않게 소수 한 자리까지 */
	const fine = (v: number) => `${fmt(100 * v, 1)}%`;
	const secs = $derived(shot.ms < 1 ? '0.001초도 안 되는 시간' : `약 ${fmt(shot.ms / 1000, 3)}초`);
	const names = (ts: Truth[]) => ts.map((t) => nameOf(t, truth)).join(', ');
	const why = (t: Truth) => {
		if (!cells || !got) return '';
		const q = lost(cells, got, t, truth), me = nameOf(t, truth), mate = truth.find((o) => o.i !== t.i && homeOf(o) === homeOf(t));
		if (q.how === 'low') return `${josa(me, '을')} 두른 상자는 점수가 ${percent(cells[q.i].score)}라서 문턱을 넘지 못했습니다.`;
		if (q.how === 'gone') { const f = fateOf(got, q.i); return f.how === 'gone' ? `${josa(me, '을')} 두른 ${tagOf(cells[q.i])} 상자도 있었지만, ${tagOf(cells[f.by])} 상자와 ${percent(f.iou)} 겹쳐서 지워졌습니다.` : ''; }
		return mate ? `${josa(me, '은')} 한가운데가 ${josa(nameOf(mate, truth), '과')} 같은 칸에 있습니다. 칸 하나는 상자를 하나만 내는데, 이 칸은 ${tagOf(cells[homeOf(t)])} 상자를 냈습니다.` : `${josa(me, '을')} 제대로 두른 칸은 하나도 없었습니다.`;
	};
	const wrongs = $derived(end ? end.list.filter((v) => !v.ok) : []);
	const TOLD = { twice: '이미 찾은 물체에 또 친 상자', name: '이름을 틀린 상자', shift: '자리가 어긋난 상자', none: '물체가 없는 곳에 친 상자' };
	const mids = RATES.bins.map((_, i) => 2.5 + 5 * i), curve = (k: 'hit' | 'iou') => RATES.bins.map((b, i): [number, number] => [mids[i], 100 * b[k]]);
	const rise = (k: 'found' | 'right') => RATES[k].map((v, i): [number, number] => [i, 100 * v]).slice(1);
	const loss = Math.round(100 * (1 - RATES.pair.both / RATES.pair.n));
</script>

<Sim
	legend={[{ tone: 'model', text: '모델이 낸 상자', mark: 'line' }, { tone: 'err', text: '틀린 상자', mark: 'line' }, { tone: 'good', text: '놓친 물체', mark: 'dash' }, { tone: 'hand', text: '물체의 한가운데', mark: 'dot' }, { tone: 'hand', text: '고른 칸과 그 칸의 상자', mark: 'ring' }]}
	predict={{
		ask: '문턱이 50%인 지금은 하늘에 뜬 작은 공을 놓쳤습니다. 문턱을 낮춰 이 공을 찾아내면 답은 어떻게 될까요?',
		options: ['여섯 물체를 모두 찾고, 틀린 상자도 없다', '공을 찾지만, 공이 없는 곳에도 상자가 생긴다', '아무리 낮춰도 이 공은 찾지 못한다'],
		answer: 1,
		because: '모델은 학교 창문을 공으로 보고 32%를 매겼습니다. 하늘의 진짜 공은 18%입니다. 진짜 공이 나올 만큼 문턱을 낮추면 창문의 가짜 공이 먼저 나옵니다. 이 그림에서는 어떤 문턱을 골라도 하나는 틀립니다.',
		check: '‘문턱’을 50%에서 15%까지 천천히 내려 보세요.'
	}}
	tries={[
		{ title: '문턱을 0%까지 내리기', look: '144칸의 상자가 모두 문턱을 넘습니다. 겹친 것을 지워도 101개가 남습니다. 물체 여섯 개는 다 찾았지만 나머지 95개는 틀린 상자입니다.', run: ready(() => show(FIRST, 0)) },
		{ title: '한 칸에 물체 둘', look: '왼쪽 사람과 그 앞의 공은 한가운데가 같은 칸에 놓였습니다. 사람만 찾고 공은 놓칩니다. 공의 주황 점을 끌어 옆으로 떼어 놓으면 둘 다 찾습니다.', run: ready(() => { show(PAIR); pick(homeOf(truth.find((t) => truth.some((o) => o.i !== t.i && homeOf(o) === homeOf(t)))!)); }) },
		{ title: '바짝 붙어 선 두 사람', look: '오른쪽 사람도 77%짜리 상자로 찾았습니다. 그런데 왼쪽 사람의 91% 상자와 56% 겹쳐서, 같은 사람을 두 번 찾은 것으로 보고 지웁니다.', run: ready(() => { show(CROWD); run.play(); }) }
	]}
	change={{ from: 'cnn', text: '그림 한 장에 이름 하나를 답하던 신경망이, 그림을 나눈 칸마다 이름과 상자를 하나씩 답합니다.' }}
	data="운동장 그림 (직접 만듦, CC0)"
	pre="신경망의 가중치(운동장 그림 6천 장으로 미리 배움), 시험 그림 600장으로 잰 비율"
>
	{#snippet intro()}
		<p>사진에 무엇이 있는지로는 모자라고, 어디에 있는지도 알아야 할 때가 있습니다. YOLO(욜로)는 그림을 칸으로 나누고, 모든 칸이 한꺼번에 상자 하나와 이름을 답하게 합니다. 그중 확신이 문턱을 넘는 것만 남깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div class="ans">
				<p class="cap">{#if film}겹친 상자 지우는 중 <span>남김 {film.kept.length}, 기다림 {film.wait.length}</span>{:else}남긴 답{end ? ` ${end.list.length}개` : ''} <span>{#if end}물체 {end.total}개 가운데 {end.right}개를 찾음, 틀린 상자 {end.wrong}개{/if}</span>{/if}</p>
				<Photo scene={shot.scene} {marks} label="운동장 그림 위에 남긴 상자. {marks.filter((m) => m.text).map((m) => m.text).slice(0, 12).join(', ')}" />
				<p class="note">시험 그림 600장에서 문턱을 {th}%로 하면 물체의 <b class="num">{int(100 * RATES.found[th])}%</b>를 찾고, 남긴 상자의 <b class="num">{int(100 * RATES.right[th])}%</b>가 맞습니다.</p>
			</div>
			<div class="raw">
				<p class="cap">칸마다 낸 상자 {ALL}개 <span>칸을 누르거나 주황 점을 끌어 보세요</span></p>
				<Photo scene={shot.scene} marks={picked} fade={0.5} grid={GRID} attach={choose} label="12×12칸으로 나눈 그림과 칸마다 낸 상자">
					{#snippet under()}
						{#if cells}
							{#each cells as c, i (i)}{#if c.score > 0.02}<rect class="glow" x={c.col * CELL} y={c.row * CELL} width={CELL} height={CELL} opacity={0.62 * c.score} />{/if}{/each}
							<path class="faint" d={faint} /><path class="bold" d={bold} />
						{/if}
					{/snippet}
					<Movers scene={shot.scene} onmove={moved} onpick={(i) => (follow = i)} />
					<g {@attach openSvg} class="sel" role="slider" tabindex="0" aria-label="고른 칸" aria-valuenow={at} aria-valuemin={0} aria-valuemax={ALL - 1} aria-valuetext="{place(at)}{me ? `, ${tagOf(me)}` : ''}" onkeydown={key}>
						<rect class="halo" x={(at % GRID) * CELL} y={Math.floor(at / GRID) * CELL} width={CELL} height={CELL} /><rect class="edge" x={(at % GRID) * CELL} y={Math.floor(at / GRID) * CELL} width={CELL} height={CELL} />
					</g>
				</Photo>
				<p class="note">점수가 높은 칸일수록 진합니다. 굵은 상자 <b class="num">{got?.over.length ?? 0}</b>개가 문턱을 넘었습니다.</p>
			</div>
			<div class="read">
				<p class="cap">{place(at)}이 낸 숫자 {EACH}개</p>
				<div class="nums">
					{#each groups as g (g.name)}
						<div class="g" style:flex-grow={g.items.length}><p>{g.name}</p><ul aria-label={g.name}>{#each g.items as q (q.k)}<li class={{ top: q.p > 0.5 }}><span>{q.k}</span><b class="num">{q.v}</b>{#if q.p >= 0}<i style:--p={q.p}></i>{/if}</li>{/each}</ul></div>
					{:else}<p class="wait">모델을 불러오고 있습니다.</p>{/each}
				</div>
				<p class="fate">{#if me && mine}있다 {fine(me.obj)} × {KO[me.cls]} {fine(me.probs[me.cls])} = <b class="k-model num">점수 {fine(me.score)}</b>. {#if mine.how === 'low'}문턱 {th}%를 넘지 못해 버렸습니다.{:else if mine.how === 'kept'}{mine.beat ? `이 상자와 절반 넘게 겹친 ${mine.beat}개를 지우고 남았습니다.` : '문턱을 넘어 남았습니다.'}{:else if cells}{place(mine.by)}의 {tagOf(cells[mine.by])} 상자와 {percent(mine.iou)} 겹쳐 지웠습니다.{/if}{:else}&nbsp;{/if}</p>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="겹친 상자 지우기" step="한 차례" reset="처음으로" always />
		<Slider label="문턱 (이만큼 확신해야 남김)" bind:value={th} min={0} max={95} f={(v) => `${v}%`} onchange={still} />
		<Btn onclick={() => show(pictureAt(++turn), th)}>다른 그림</Btn>
	{/snippet}

	{#snippet now()}
		{#if !end || !got || !cells}
			<p>모델을 불러오고 있습니다. 잠시 뒤 상자가 나타납니다.</p>
		{:else if film && !film.round}
			<p>문턱 {th}%를 넘은 상자 <b class="num">{got.over.length}</b>개를 모두 보입니다. 물체는 {end.total}개인데 상자가 더 많습니다. 한 물체를 가까운 칸 여럿이 함께 찾았기 때문입니다.</p>
			<p>이제 점수가 가장 높은 상자부터 하나씩 남기고, 그것과 절반 넘게 겹치는 같은 종류의 상자를 지웁니다.</p>
		{:else if film?.round}
			<p>{film.kept.length}번째 차례. 기다리던 상자 가운데 점수가 가장 높은 <b>{tagOf(cells[film.round.keep])}</b> 상자를 남겼습니다. {#if film.gone.length}{josa(KO[cells[film.round.keep].cls], '을')} 찾은 상자 {film.gone.length}개가 이것과 절반 넘게 겹쳐, 같은 물체를 또 찾은 것으로 보고 지웠습니다.{:else}이것과 절반 넘게 겹친 같은 종류의 상자는 없습니다.{/if}</p>
			<p>{film.wait.length ? `아직 ${film.wait.length}개가 차례를 기다립니다.` : '더 기다리는 상자가 없습니다.'}</p>
		{:else}
			<p>그림을 한 번 보는 데 {secs} 걸렸습니다. 그 한 번에 {ALL}칸이 상자를 하나씩 냈고, {got.over.length ? `${got.over.length}개가` : '하나도'} 문턱 {th}%를 {got.over.length ? '넘었습니다' : '넘지 못했습니다'}.{#if got.over.length}{' '}겹친 것을 지우고 <b class="num">{got.kept.length}</b>개를 남겼습니다.{/if}</p>
			<p>물체 {end.total}개 가운데 <b class="num">{end.right}</b>개를 찾았습니다.{#if end.missed.length === 1}{' '}{why(end.missed[0])}{:else if end.missed.length}{' '}놓친 것은 {names(end.missed)}입니다. {why(end.missed[0])}{/if}{#if end.wrong > 2}{' '}나머지 {end.wrong}개는 틀린 상자입니다.{:else}{#each wrongs as v, i (i)}{' '}{tagOf(v.d)}는 {TOLD[v.why ?? 'none']}입니다.{/each}{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>먼저 나온 R-CNN은 그림에서 조각 2천 개쯤을 잘라 하나씩 신경망에 넣었습니다. YOLO는 그림 전체를 합성곱 층에 한 번만 통과시켜 {GRID}×{GRID}칸으로 줄이고, 칸마다 숫자 {EACH}개를 읽습니다. 배울 때 물체의 한가운데가 놓인 칸이 그 물체를 맡게 했으므로, 칸의 답만 모아도 위치와 이름이 함께 나옵니다.</p>
		<p>한 물체에 상자가 여럿 나오면 점수가 가장 높은 것만 남기고, 그것과 절반 넘게 겹치는 같은 종류의 상자는 지웁니다. 이 일을 NMS(비최대 억제)라고 부릅니다.</p>
		<p>상자에 적힌 90%는 ‘열에 아홉은 맞는다’는 뜻이 아닙니다. 모델이 스스로 매긴 점수이고, 정답 상자와 그만큼 겹칠 것 같다는 어림에 가깝습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\text{점수}}=P(\text{물체})\times P(\text{종류})=\live{o}{0.000}\times\live{c}{0.000}=\model{\live{s}{0.000}}`} live={{ o: me ? fmt(me.obj, 3) : '–', c: me ? fmt(me.probs[me.cls], 3) : '–', s: me ? fmt(me.score, 3) : '–' }} say="점수는 물체가 있다는 확신에 가장 그럴듯한 종류의 확률을 곱한 값">
			고른 칸의 숫자입니다. <M t={itex`P(\text{물체})`} />는 물체가 있다는 확신, <M t={itex`P(\text{종류})`} />는 여섯 종류 가운데 가장 그럴듯한 것의 확률입니다. 물체가 있다고 믿어도 무엇인지 헷갈리면 점수가 낮아집니다. <span class="k-hand">문턱</span>은 이 점수와 견줍니다.
		</Formula>
		<Formula html={tex`\mathrm{IoU}=\frac{\text{겹친 넓이}}{\text{합친 넓이}}=\frac{\live{i}{0000}}{\live{u}{0000}}=\live{v}{0.00}`} live={{ i: whole ? int(both) : '–', u: whole ? int(whole) : '–', v: whole ? fmt(both / whole) : '–' }} say="두 상자가 겹친 비율은 겹친 넓이를 합친 넓이로 나눈 값">
			두 상자가 얼마나 겹쳤는지 재는 값입니다. 고른 칸의 상자와, 그것과 가장 많이 겹치는 같은 종류의 상자를 견주었습니다. 0.5를 넘으면 같은 물체를 두 번 찾은 것으로 봅니다.
		</Formula>
		<Formula html={tex`12\times12\times(1+4+6)=1{,}584`} say="한 번에 나오는 숫자는 12 곱하기 12 곱하기 11, 모두 1584개">
			그림을 한 번 통과시킬 때 나오는 숫자의 개수입니다. 칸마다 물체가 있는지 1개, 상자의 자리와 크기 4개, 종류마다의 확률 6개를 냅니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="문턱에 따라 찾은 물체와 맞은 상자의 비율" height={230} x={[0, 95]} y={[0, 100]} xlabel="문턱 (%)" ylabel="비율 (%)" fx={(v) => int(v)} fy={(v) => int(v)} vline={{ at: th, text: '지금 문턱' }}
			series={[{ name: '찾은 물체의 비율', data: rise('found'), tone: 'model' }, { name: '남긴 상자 가운데 맞은 비율', data: rise('right'), tone: 'good' }]} />
		<p class="say">맞은 상자란 정답 상자와 절반 넘게 겹치고 이름도 맞힌 상자입니다. 문턱을 낮추면 놓치는 물체는 줄지만 틀린 상자가 빠르게 늘어납니다.</p>
		<Chart label="상자에 적힌 점수와 실제" height={230} x={[0, 100]} y={[0, 100]} xlabel="상자에 적힌 점수 (%)" ylabel="비율 (%)" fx={(v) => int(v)} fy={(v) => int(v)} vline={me ? { at: 100 * me.score, text: '고른 상자' } : undefined}
			series={[{ name: '실제로 맞은 비율', data: curve('hit'), tone: 'good' }, { name: '정답과 겹친 비율의 평균', data: curve('iou'), tone: 'model' }, { name: '점수와 같다면', data: [[0, 0], [100, 100]], tone: 'ink3', dash: true }]} />
		<p class="say">점수가 50% 안팎인 상자는 열에 셋이나 넷만 맞았고, 70%를 넘은 상자는 거의 다 맞았습니다. 점수는 맞을 확률보다 정답 상자와 겹친 비율에 가깝습니다. 30%와 95% 사이에서는 둘의 차이가 5%포인트가 안 됩니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>한 칸은 상자를 하나만 냅니다. 떨어져 있을 때 둘 다 찾던 두 물체를 한 칸에 겹쳐 놓아 보았더니, {int(RATES.pair.n)}번 가운데 {loss}%에서 적어도 하나를 놓쳤습니다. 겹친 상자를 지우다가 바짝 붙어 선 다른 물체를 지우기도 합니다.</p>
		<p>이 모델은 직접 그린 운동장 그림만 배운 작은 신경망이라 실제 사진은 알아보지 못합니다. 논문의 YOLO는 사진을 7×7칸으로 나누고 칸마다 상자를 둘씩 냈습니다. 여기서는 작은 물체를 위해 {GRID}×{GRID}칸으로 나누고 상자는 하나씩 냅니다. 배울 때 한가운데 칸의 바로 옆 칸도 물체를 함께 맡게 했습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 6월 레드먼과 동료들이 실시간으로 물체를 찾으려고 발표했습니다. 신경망 하나가 이미지를 한 번만 보고 물체의 위치와 종류를 함께 예측하게 해서, 1초에 45장을 처리했습니다. 이름은 ‘한 번만 본다(You Only Look Once)’의 머리글자입니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 26px; }
	.raw { order: 1; } .ans { order: 2; } .read { order: 3; grid-column: 1 / -1; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink3); }
	.note { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); min-height: 39px; } .note b { color: var(--ink2); }
	rect, path { vector-effect: non-scaling-stroke; fill: none; }
	.glow { fill: var(--model); }
	.faint { stroke: var(--model); stroke-width: 0.8px; opacity: 0.36; }
	.bold { stroke: var(--model); stroke-width: 2px; }
	.halo { stroke: var(--paper); stroke-width: 6px; }
	.edge { stroke: var(--hand); stroke-width: 3px; }
	.sel { outline: none; pointer-events: none; } .sel:focus-visible .edge { stroke-width: 5px; }
	.raw :global(.photo) { cursor: pointer; }
	.nums { display: flex; flex-wrap: wrap; gap: 8px 22px; min-height: 74px; }
	.g { flex-basis: 0; min-width: 88px; }
	.g p, .wait { margin: 0 0 3px; font-size: 13px; line-height: 18px; color: var(--ink3); white-space: nowrap; }
	ul { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); border-top: 1px solid var(--rule2); }
	li { position: relative; padding: 5px 2px 6px; text-align: center; line-height: 1.3; color: var(--ink2); }
	li span { display: block; font-size: 13px; white-space: nowrap; } li b { font-size: 16px; font-weight: 550; color: var(--ink); }
	li i { position: absolute; left: 4px; right: 4px; bottom: 0; height: 4px; background: linear-gradient(to right, var(--model) calc(var(--p) * 100%), var(--rule) calc(var(--p) * 100%)); }
	.top b { color: var(--model-ink); font-weight: 700; }
	.fate { margin: 8px 0 0; font-size: 15px; line-height: 1.5; color: var(--ink2); min-height: 23px; }
	.say { margin: 4px 0 26px; font-size: 15px; line-height: 1.65; color: var(--ink2); } .say:last-child { margin-bottom: 0; }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); gap: 16px; }
		.ans { order: 1; } .raw { order: 2; } .note { min-height: 0; }
		.nums { gap: 10px 14px; } .g:last-child { flex-basis: 100%; }
		.fate { font-size: 14px; min-height: 42px; }
	}
</style>
