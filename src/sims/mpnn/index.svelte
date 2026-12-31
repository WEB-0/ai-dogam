<script lang="ts">
	import { linear } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Player, Slider, Formula, M, Runner, fmt, itex, josa, mark, pct, screen, tex, text, type Scale } from '#kit';
	import { answer, batch, H, MOST, NETS, note, own, parse, RUNS, same, steps, temps, toSum, WIDTH, type Mol, type Read } from './algo';
	import { atomsOf, draw, isomers, raise, start, written, type Plan } from './chain';
	import Molecule from './Molecule.svelte';
	import { MOLECULE_SOURCE, TAUGHT, UNSEEN } from './molecules';

	const ELEMENT = ['탄소', '수소', '산소'], KIND = ['단일', '이중', '삼중'], key = (smiles: string) => same(parse(smiles));
	/* 화면에서 만들 수 있는 분자의 실제 끓는점과 이름. 물은 탄소가 없어 자료에 없으므로 따로 적는다 */
	const REAL = new Map([...UNSEEN, ['O', 100] as const].map(([s, v]) => [key(s), v]));
	const NAME = new Map(Object.entries({
		O: '물', CO: '메탄올', CCO: '에탄올', COC: '다이메틸 에테르', CCCO: '1-프로판올', 'CC(C)O': '2-프로판올', CCOC: '에틸 메틸 에테르', CCCCO: '1-뷰탄올', 'CCC(C)O': '2-뷰탄올', CCCOC: '메틸 프로필 에테르', CCOCC: '다이에틸 에테르',
		CCCCCO: '1-펜탄올', 'CCCC(C)O': '2-펜탄올', 'CCC(O)CC': '3-펜탄올', CCCCOC: '뷰틸 메틸 에테르', CCCOCC: '에틸 프로필 에테르', 'C=O': '폼알데하이드', 'CC=O': '아세트알데하이드', 'CCC=O': '프로판알', 'CC(C)=O': '아세톤',
		'CCCC=O': '뷰탄알', 'CCC(C)=O': '뷰탄온', 'CCCCC=O': '펜탄알', 'CCCC(C)=O': '2-펜탄온', 'CCC(=O)CC': '3-펜탄온', 'C=CCO': '알릴 알코올', 'C=CC=O': '아크롤레인'
	}).map(([s, v]) => [key(s), v]));
	interface View { plan: Plan; key: string; mol: Mol; ids: string[]; name: string; text: string; real?: number }
	function view(plan: Plan): View { const d = draw(plan), k = same(d.mol), t = written(plan); return { plan, key: k, mol: d.mol, ids: d.atoms.map((a) => a.id), name: NAME.get(k) ?? t, text: t, real: REAL.get(k) }; }
	const deg = (v: number) => fmt(v, 0) + '\u00a0°C';

	let plan = $state.raw(start(2)), before = $state.raw<Plan | null>(null), T = $state(0), chosen = $state('o'); // before: 결합을 바꾸기 전의 분자
	const cur = $derived(view(plan)), picked = $derived(cur.ids.includes(chosen) ? chosen : 'o'), me = $derived(cur.ids.indexOf(picked)), who = $derived(ELEMENT[cur.mol.el[me]]), one = $derived(picked === 'o' ? who : `고른 ${who}`);
	const got = $derived(answer(cur.mol, T)), reach = $derived(steps(cur.mol, me).filter((k) => k <= T).length);

	/* 소식이 퍼진 거리. T번을 주고받으면 T걸음까지 간다 */
	const u = new Tween(0, { easing: linear }); let sending = $state(false), turn = 0;
	async function spread(from: number) {
		const mine = ++turn, ms = prefersReducedMotion.current ? 0 : (T - from) * (T - from > 1 ? 700 : 1100);
		sending = ms > 0; await u.set(from, { duration: 0 }); await u.set(T, { duration: ms }); if (mine === turn) sending = false;
	}
	const run: Runner = new Runner({ rate: 0.6, step() { if (T >= MOST) return false; T++; spread(T - 1); return T < MOST; }, reset() { T = 0; spread(0); } });
	function turnTo(v: number) { const old = T; run.pause(); T = v; run.count = v; run.done = v === MOST; spread(Math.min(old, v)); }
	function build(next: Plan, o: { T?: number; before?: Plan; picked?: string } = {}) { if (o.T !== undefined) turnTo(o.T); before = o.before ?? null; chosen = o.picked ?? 'o'; plan = next; spread(0); }

	/* 막대. 원자마다의 점수를 이어 붙이면 그 끝이 모델의 답이다. 탄소에 붙은 수소는 한 조각으로 모은다 */
	const FAR = toSum(176), TICKS = [-200, -100, 0, 50, 100, 150], at = (temp: number) => (100 * toSum(temp)) / FAR;
	function parts(v: View, r: Read) {
		const held = v.mol.near[v.ids.indexOf('o')].map(([, w]) => w).filter((w) => v.mol.el[w] === H), rest = v.ids.flatMap((id, i) => (id[0] === 'h' && !held.includes(i) ? [i] : [])), one = (id: string) => v.ids.flatMap((a, i) => (a === id ? [i] : []));
		return [['o', one('o')], ['oh', held], ...['c0', 'c1', 'c2', 'c3', 'c4'].map((id) => [id, one(id)] as const), ['h', rest]].map(([id, all]) => ({ id: id as string, text: (id === 'oh' ? 'H' : (id as string)[0].toUpperCase()) + (all.length > 1 ? `×${all.length}` : ''), sum: (all as number[]).reduce((s, i) => s + r.score[i], 0), mine: v === cur && all.length === 1 && v.ids[all[0] as number] === picked }));
	}
	/* 이중 결합이 있으면 자리가 아홉 군데까지 늘어난다. 지금 분자와, 실제 끓는점을 아는 것부터 넷이나 다섯만 견준다 */
	const near = $derived.by(() => { const all = isomers(plan).map(view), rank = (v: View) => (v.key === cur.key ? 0 : v.real !== undefined ? 1 : 2), some = new Set(all.toSorted((a, b) => rank(a) - rank(b)).slice(0, before ? 4 : 5)); return all.filter((v) => some.has(v)); });
	const rows = $derived([...(before ? [view(before)] : []), ...near].map((v) => { const w = v.key === cur.key ? cur : v, r = answer(w.mol, T); return { ...w, on: w === cur, old: !!before && w.plan === before, temp: r.temp, pieces: parts(w, r) }; }));
	const kin = $derived(rows.filter((r) => !r.old)), twin = $derived(T ? kin.filter((r) => r.on || Math.abs(r.temp - got.temp) < 1e-9) : []), was = $derived(rows.find((r) => r.old));

	/* 고른 원자가 마지막에 받은 쪽지 */
	const mail = $derived.by(() => {
		const after = got.h[T][me]; if (!T) return { notes: [], mine: null, after, top: Math.max(...after.map(Math.abs)) };
		const net = NETS[T], h = got.h[T - 1], notes = cur.mol.near[me].map(([k, w]) => ({ id: cur.ids[w], from: `${KIND[k]} 결합 ${ELEMENT[cur.mol.el[w]]}`, v: note(net, h[w], k) })), mine = own(net, h[me]);
		return { notes, mine, after, top: Math.max(...[...notes.map((n) => n.v), mine, after].flat().map(Math.abs)) };
	});
	const shade = (v: number) => `color-mix(in srgb, var(--${v < 0 ? 'err' : 'model'}) ${Math.round((100 * Math.abs(v)) / mail.top)}%, var(--paper))`;

	/* 그래프: 학습한 분자와 처음 보는 분자의 실제 끓는점과 모델의 답 */
	const REALS = [...TAUGHT, ...UNSEEN].map(([, v]) => v), MOLS = batch([...TAUGHT, ...UNSEEN].map(([s]) => parse(s))), told = new Map<number, number[]>();
	const guess = (t: number) => { if (!told.has(t)) told.set(t, temps(NETS[t], MOLS, t)); return told.get(t)!; };
	const dots = $derived(guess(T)), off = $derived(UNSEEN.map(([, real], i) => Math.abs(dots[TAUGHT.length + i] - real))), typical = $derived(off.reduce((a, b) => a + b, 0) / off.length); // off: 처음 보는 분자에서 틀린 만큼
	const SPAN: [number, number] = [-185, 345];
	function drawFit(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c; g.strokeStyle = c.good; g.lineWidth = 2; g.beginPath(); g.moveTo(s.x(SPAN[0]), s.y(SPAN[0])); g.lineTo(s.x(SPAN[1]), s.y(SPAN[1])); g.stroke();
		REALS.forEach((v, i) => (i < TAUGHT.length ? mark(g, s.x(v), s.y(dots[i]), 2.2, c.ink3) : mark(g, s.x(v), s.y(dots[i]), 4, c.model, c.paper)));
		if (cur.real !== undefined) { const x = s.x(cur.real), y = s.y(got.temp); g.strokeStyle = c.hand; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke(); text(g, cur.name, x + 13, y + 14, c.ink, { size: 13, weight: 650, halo: c.paper }); }
	}

	/* 해 보기와 글에 쓰는 분자. 숫자는 신경망에서 바로 읽는다 */
	const ETHANOL = start(2), ETHER: Plan = { n: 2, ties: [1], o: { at: 0, way: 0, gap: true } }, ALDEHYDE = raise(ETHANOL, 'o'), PENTANOL: Plan = { ...start(5), o: { at: 3, way: 0 } };
	const say = (p: Plan, t: number) => deg(answer(draw(p).mol, t).temp), piece = (p: Plan, t: number) => { const v = view(p); return parts(v, answer(v.mol, t)); }, OH = piece(ETHANOL, 2), OC = piece(ETHER, 2), ONE = piece(ETHANOL, 1);
</script>

<Sim
	data={MOLECULE_SOURCE}
	pre="신경망의 가중치(쪽지 횟수마다 하나씩, 분자 {TAUGHT.length}개로 학습), 그래프 아래의 표와 물의 답이 흩어진 폭(시작 가중치를 바꾸어 {RUNS.seeds}번씩 학습), ‘한계’에 적은 분자 {RUNS.few.known}개로만 학습한 결과({RUNS.few.runs}번 평균)"
	change={{ from: 'gat', text: '이웃의 숫자에 몫만 매기는 대신 결합의 종류에 맞추어 쪽지를 적고, 원자마다 답하는 대신 모든 원자의 점수를 더해 분자 하나의 답을 냅니다.' }}
	legend={[
		{ tone: 'hand', text: '산소' }, { tone: 'ink2', text: '탄소' }, { tone: 'ink3', text: '수소', mark: 'ring' },
		{ tone: 'hand', text: '소식이 닿은 곳', mark: 'area' }, { tone: 'model', text: '원자의 점수', mark: 'square' }, { tone: 'good', text: '실제 끓는점', mark: 'line' }
	]}
	predict={{
		ask: '에탄올과 다이메틸 에테르는 원자가 똑같습니다. 모델이 두 분자를 구별하려면 쪽지를 적어도 몇 번 주고받아야 할까요?',
		options: ['한 번', '두 번', '산소의 소식이 분자 끝까지 닿는 세 번'],
		answer: 0,
		because: '한 번이면 산소는 바로 옆에 누가 있는지 압니다. 에탄올의 산소 옆에는 탄소와 수소가 있고, 다이메틸 에테르의 산소 옆에는 탄소만 둘 있습니다. 받은 쪽지가 다르니 산소의 숫자도 달라지고, 모든 원자의 점수를 더한 분자의 답까지 갈라집니다.',
		check: '‘한 번 더’를 누르고 두 막대의 끝을 견주어 보세요.'
	}}
	tries={[
		{ title: '산소를 두 탄소 사이로 옮기기', look: `원자는 하나도 바뀌지 않았는데 모델의 답이 ${say(ETHANOL, 2)}에서 ${say(ETHER, 2)}로 떨어집니다. 산소와 거기 붙은 수소가 내던 ${fmt(OH[0].sum + OH[1].sum, 1)}점이, 탄소 사이에 낀 산소에서는 ${fmt(OC[0].sum, 1)}점으로 줄었습니다.`, run: () => build(ETHER, { T: 2 }) },
		{ title: '결합 하나를 이중 결합으로 바꾸기', look: `탄소와 산소가 두 겹으로 이어지면서 수소 두 개가 떨어졌습니다. 산소가 탄소에게 받는 쪽지도 이중 결합의 것으로 바뀝니다. 분자 전체의 답은 ${say(ETHANOL, 2)}에서 ${say(ALDEHYDE, 2)}로 내려갑니다.`, run: () => build(ALDEHYDE, { T: 2, before: ETHANOL }) },
		{ title: '산소에 붙은 수소 고르기', look: `쪽지를 주고받기 전에는 어느 수소나 숫자가 같았습니다. 한 번 주고받고 나면 산소에 붙은 수소는 혼자서 ${fmt(ONE[1].sum, 1)}점을 내는데, 탄소에 붙은 수소 다섯은 모두 0점입니다. 받은 쪽지가 달랐기 때문입니다.`, run: () => build(ETHANOL, { T: 1, picked: 'h11' }) },
		{ title: '한 번만 주고받고 2-펜탄올과 3-펜탄올 견주기', look: `2-펜탄올과 3-펜탄올의 답이 ${say(PENTANOL, 1)}로 똑같습니다. 바로 옆만 보면 두 분자에 든 원자들의 이웃이 하나도 다르지 않아, 모델은 둘을 구별하지 못합니다. ‘한 번 더’를 누르면 답이 갈라집니다.`, run: () => build(PENTANOL, { T: 1 }) }
	]}
>
	{#snippet intro()}
		<p>에탄올과 다이메틸 에테르는 원자가 똑같은데 끓는점은 78&nbsp;°C와 −25&nbsp;°C입니다. 이것을 맞히려면 원자들이 어떻게 이어졌는지 알아야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="all">
			<div class="mol">
				<p class="head">{cur.name} <span>{cur.name === cur.text ? atomsOf(cur.mol) : cur.text}</span></p>
				<Molecule {plan} {picked} {T} u={u.current} {sending} maxHeight={screen.wide ? 290 : 224} onpick={(id) => (chosen = id)} onmove={(p) => build(p)} onraise={(p) => build(p, { before: plan })}
					label="{cur.name}의 구조식. 주황 점이 산소이고, 쪽지를 {T}번 주고받아 {who}의 소식이 다른 원자 {reach - 1}개에 닿았다" />
				<p class="note tip">산소를 끌어 다른 결합에 끼우거나, 결합을 눌러 이중, 삼중으로 바꿔 보세요. 쪽지를 주고받으면 결합마다 작은 네모가 오갑니다. 주황 네모에는 고른 원자의 소식이 들어 있습니다.</p>
			</div>
			<div class="bars">
				<div class="row caps"><span>{#if was || kin.length < 2}분자{:else}원자가 똑같은 분자 <em>{atomsOf(cur.mol)}</em>{/if}</span><span class="wide">원자마다의 점수를 이은 막대. 끝이 모델의 답</span><span class="n">모델</span><span class="n">실제</span></div>
				{#each rows as r (r.key)}
					<button type="button" class={['row', { on: r.on }]} aria-pressed={r.on} onclick={() => build(r.plan)}>
						<span class="nm">{#if r.old}<small>바꾸기 전</small>{/if}<span class="name">{r.name}</span>{#if r.name !== r.text}<span class="fx">{r.text}</span>{/if}</span>
						<span class="bar">{#each TICKS as v (v)}<s style:left="{at(v)}%"></s>{/each}{#each r.pieces as p (p.id)}<i class={{ mine: p.mine, none: !p.sum }} style:width="{(100 * p.sum) / FAR}%"><em class={{ many: p.text.length > 1 }}>{p.text}</em></i>{/each}{#if r.real !== undefined}<u style:left="{at(r.real)}%"></u>{/if}</span>
						<span class="n num"><b>{deg(r.temp)}</b></span><span class="n num">{r.real === undefined ? '–' : deg(r.real)}</span>
					</button>
				{/each}
				<div class="row axis" aria-hidden="true"><span class="nm"></span><span class="bar">{#each TICKS as v (v)}<b style:left="{at(v)}%">{fmt(v, 0)}{v === 150 ? '\u00a0°C' : ''}</b>{/each}</span></div>
			</div>
			<div class="box">
				<p class="head">{josa(one, '이')} 받은 쪽지 <span>{T ? `${T}번째` : '아직 없음'}</span></p>
				<div class="mail">
					{#each mail.notes as n (n.id)}{@render line(n.from, n.v)}{/each}
					{#if mail.mine}{@render line('자기 숫자에서', mail.mine)}<hr />{/if}
					{@render line(T ? '더해서 고친 숫자' : `${who}의 처음 숫자`, mail.after)}
					<p class="pt">점수</p><p class="pt num"><b>{fmt(got.score[me], 2)}</b> (분자 전체의 {pct(got.score[me] / got.sum)})</p>
				</div>
				<p class="note">{T ? '칸 하나가 숫자 하나이고, 파랑은 양수, 자홍은 음수입니다. 고친 숫자가 음수면 0으로 둡니다. 다른 원자를 누르면 그 원자가 받은 쪽지로 바뀝니다.' : `칸 하나가 숫자 하나입니다. ${who}라면 어느 분자의 어느 자리에서나 이 숫자로 시작합니다.`}</p>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="쪽지 주고받기" step="한 번 더" />
		<Slider label="쪽지를 주고받는 횟수" bind:value={() => T, turnTo} min={0} max={MOST} f={(v) => v + '번'} ends={screen.wide ? ['자기만 안다', '세 걸음까지 안다'] : undefined} />
		<Slider label="탄소의 수" bind:value={() => plan.n, (n) => build(start(n))} min={0} max={5} f={(v) => (v ? v + '개' : '0개, 물')} ends={screen.wide ? ['물', '긴 사슬'] : undefined} />
	{/snippet}

	{#snippet now()}
		{const all = $derived(cur.ids.length)}
		{#if !T}
			<p>쪽지를 아직 주고받지 않았습니다. 원자는 자기가 탄소인지 수소인지 산소인지만 압니다.</p>
			{#if kin.length > 1}<p>원자가 똑같은 분자 {kin.length}개의 답이 모두 <b class="num">{deg(got.temp)}</b>입니다. {#if cur.real !== undefined && kin.some((r) => !r.on && r.real !== undefined)}{const other = $derived(kin.findLast((r) => !r.on && r.real !== undefined)!)}실제로는 {josa(cur.name, '은')} {deg(cur.real)}, {josa(other.name, '은')} {deg(other.real!)}에서 끓습니다.{/if}</p>
			{:else}<p>모델의 답은 <b class="num">{deg(got.temp)}</b>{cur.real === undefined ? '입니다.' : `이고, 실제 끓는점은 ${deg(cur.real)}입니다.`}</p>{/if}
		{:else}
			<p>쪽지를 <b class="num">{T}</b>번 주고받았습니다. {josa(one, '은')} {reach === all ? `다른 원자 ${all - 1}개의 소식을 모두 들었습니다.` : `원자 ${all}개 가운데 ${T === 1 ? '바로 옆' : `${T}걸음 안`}에 있는 ${reach - 1}개의 소식을 들었습니다.`}</p>
			{#if twin.length > 1}<p>{josa(twin.map((r) => r.name).join(', '), '은')} 답이 <b class="num">{deg(got.temp)}</b>로 똑같습니다. {T === 1 ? '바로 옆' : `${T}걸음 안`}만 보아서는 구별되지 않는 분자입니다.</p>
			{:else if !plan.n}<p>모델이 답한 물의 끓는점은 <b class="num">{deg(got.temp)}</b>입니다. 실제 값 {deg(100)}에 가깝더라도 우연입니다. 탄소가 없는 분자는 학습한 적이 없어서, 시작 가중치를 바꾸어 {RUNS.seeds}번 학습해 보면 답이 {deg(RUNS.water[T][0])}부터 {deg(RUNS.water[T][1])}까지 흩어집니다.</p>
			{:else if was}<p>결합 하나를 바꾸자 모델의 답이 {deg(was.temp)}에서 <b class="num">{deg(got.temp)}</b>로 바뀌었습니다. {cur.real === undefined ? '이 분자의 끓는점은 자료에 없습니다.' : `실제로는 ${was.real === undefined ? '' : `${deg(was.real)}에서 `}${deg(cur.real)}입니다.`}</p>
			{:else}<p>모델의 답은 <b class="num">{deg(got.temp)}</b>입니다. {cur.real === undefined ? '이 분자의 끓는점은 자료에 없습니다.' : `실제 끓는점 ${deg(cur.real)}와 ${deg(Math.abs(Math.round(got.temp) - Math.round(cur.real)))} 차이가 납니다.`}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>원자마다 숫자를 {WIDTH}개씩 지닙니다. 처음 숫자는 어느 원소인지만 보고 정합니다. 그다음 모든 원자가 한꺼번에, 결합으로 이어진 이웃에게 자기 숫자로 적은 쪽지(메시지)를 보냅니다. 쪽지의 내용은 어떤 결합을 지나느냐에 따라 달라집니다. 원자는 받은 쪽지를 모두 더해 자기 숫자를 고칩니다. 두 번째 쪽지에는 이웃이 앞서 들은 소식도 섞여 있어서 두 걸음 떨어진 원자, 곧 이웃의 이웃까지 알게 됩니다.</p>
		<p>정해진 횟수가 끝나면 원자마다 점수를 내고, 분자 안의 점수를 모두 더해 끓는점 하나로 바꿉니다. 모델은 끓는점이 알려진 분자 {TAUGHT.length}개로 미리 학습했습니다. 횟수마다 신경망을 따로 학습했고, 화면에서 만들 수 있는 분자는 하나도 보여 주지 않았습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}m_v&=\sum_{w}A_{\text{결합}(v,w)}\,\model{h_w}\\\model{h_v'}&=\mathrm{ReLU}(W\model{h_v}+m_v+b)\end{aligned}`} say="v가 받은 쪽지의 합 m은, 이웃 w마다 결합의 종류에 맞는 A를 w의 숫자에 곱해 더한 것. v의 새 숫자는 W 곱하기 v의 숫자에 m과 b를 더해 ReLU에 넣은 것">
			<M t={itex`h_w`} />는 원자 <M t={itex`v`} />와 결합으로 이어진 이웃 <M t={itex`w`} />의 숫자 {WIDTH}개입니다. <M t={itex`A`} />는 숫자 {WIDTH}개를 쪽지로 바꾸는 표이고, 단일, 이중, 삼중 결합마다 하나씩 따로 배웁니다. 그래서 같은 탄소가 보낸 쪽지도 결합이 바뀌면 달라집니다. 자기 숫자에는 다른 표 <M t={itex`W`} />를 곱해 더하고, ReLU는 0보다 작은 수를 0으로 바꿉니다.
		</Formula>
		<Formula html={tex`\begin{aligned}S&=\sum_v r\cdot\model{h_v}=\live{s}{00.00}\\\text{끓는점}&=100\sqrt{S}-273.15=\model{\live{t}{000.0}}\ {}^\circ\mathrm{C}\end{aligned}`} live={{ s: fmt(got.sum, 2), t: fmt(got.temp, 1) }} say="S는 원자마다 배운 수 r과 숫자를 곱해 더한 점수의 합이고, 끓는점은 100 곱하기 루트 S 빼기 273.15">
			원자의 숫자 {WIDTH}개에 배운 수 <M t={itex`r`} />를 자리마다 곱해 더하면 그 원자의 점수입니다. 분자 안의 점수를 모두 더한 것이 <M t={itex`S`} />입니다. 273.15를 빼는 것은 절대온도를 섭씨로 바꾸는 계산입니다. 탄소가 한 줄로 이어진 탄화수소는 끓는점(절대온도)의 제곱이 탄소 하나마다 거의 같은 만큼씩 늘어나므로, 더한 점수에 제곱근을 씌우면 잘 맞습니다.
		</Formula>
		<div class="scroll">
			<table class="tbl">
				<thead><tr><th scope="col">모델</th><th scope="col">이웃이 보내는 쪽지</th><th scope="col">마지막 답</th></tr></thead>
				<tbody>
					<tr><th scope="row">그래프 합성곱(GCN)</th><td>숫자를 이웃 수에 맞추어 나눈 것</td><td>점마다 하나</td></tr>
					<tr><th scope="row">그래프 어텐션(GAT)</th><td>숫자에 스스로 정한 몫 <M t={itex`\alpha`} />를 곱한 것</td><td>점마다 하나</td></tr>
					<tr><th scope="row">여기의 모델</th><td>숫자에 결합마다 배운 표 <M t={itex`A`} />를 곱한 것</td><td>모두 더해 하나</td></tr>
				</tbody>
			</table>
		</div>
		<p class="note after">표에서 점은 원자나 사람 하나를 가리킵니다. 쪽지를 적고, 받은 쪽지로 숫자를 고치고, 마지막에 답을 내는 차례는 셋이 같습니다. 이 차례에 붙인 이름이 메시지 패싱이고, GCN과 GAT는 그 빈칸을 저마다 다르게 채운 모델입니다.</p>
	{/snippet}

	{#snippet graph()}
		<Plot x={SPAN} y={SPAN} xticks={[-100, 0, 100, 200, 300]} yticks={[-100, 0, 100, 200, 300]} xlabel="실제 끓는점(°C)" ylabel="모델의 답(°C)" aspect={1.3} maxHeight={340} label="가로는 실제 끓는점, 세로는 모델의 답. 쪽지를 {T}번 주고받은 모델에서 처음 보는 분자 {UNSEEN.length}개에서 평균 {fmt(typical, 1)}도 틀렸다" draw={drawFit} />
		<p class="note">회색 점은 학습한 분자 {TAUGHT.length}개, 파란 점은 처음 보는 분자 {UNSEEN.length}개입니다. 초록 선 위에 있으면 정확히 맞힌 것입니다. 횟수를 올리면 점들이 선으로 모입니다. 학습한 분자에서는 횟수를 올릴수록 덜 틀리지만, 처음 보는 분자에서는 두 번을 넘기면 거의 나아지지 않습니다. 표는 시작 가중치를 바꾸어 {RUNS.seeds}번씩 학습한 평균입니다.</p>
		<div class="scroll">
			<table class="tbl">
				<thead><tr><th scope="col">틀린 만큼(°C)</th>{#each RUNS.unseen as _, t (t)}<th scope="col" class={['n', { cur: t === T }]}>{t}번</th>{/each}</tr></thead>
				<tbody>
					<tr><th scope="row">학습한 분자</th>{#each RUNS.taught as v, t (t)}<td class={['n', { cur: t === T }]}>{fmt(v, 1)}</td>{/each}</tr>
					<tr><th scope="row">처음 보는 분자</th>{#each RUNS.unseen as v, t (t)}<td class={['n', { cur: t === T }]}>{fmt(v, 1)}</td>{/each}</tr>
				</tbody>
			</table>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>모델이 내는 끓는점은 연습용 값입니다. 쪽지를 {T}번 주고받는 모델은 처음 보는 분자 {UNSEEN.length}개에서 평균 {fmt(typical, 1)}&nbsp;°C, 많게는 {fmt(Math.max(...off), 0)}&nbsp;°C 틀렸습니다. 막대 조각의 길이를 그 원자가 실제로 끓는점을 올리는 힘으로 읽으면 안 됩니다. 시작 가중치를 바꾸어 다시 학습하면 산소와 거기 붙은 수소가 점수를 다르게 나누어 냅니다.</p>
		<p>보고 배울 분자가 적으면 외워 버립니다. 분자 {RUNS.few.known}개로만 학습한 모델은 그 {RUNS.few.known}개에서는 평균 {fmt(RUNS.few.taught, 1)}&nbsp;°C만 틀리지만, 처음 보는 분자에서는 {fmt(RUNS.few.unseen, 1)}&nbsp;°C 틀립니다. {TAUGHT.length}개로 학습하면 {fmt(RUNS.taught[2], 1)}&nbsp;°C와 {fmt(RUNS.unseen[2], 1)}&nbsp;°C입니다(모두 쪽지 두 번).</p>
		<p>이 모델은 무엇이 무엇과 어떤 결합으로 이어졌는지만 봅니다. 그래서 이어진 차례가 같고 입체 모양만 다른 시스와 트랜스 분자에는 똑같은 답을 냅니다. 논문의 모델은 원자 사이의 거리도 쪽지에 담았고, 숫자를 고칠 때는 더하기 대신 GRU를 썼습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 길머와 동료들이 분자의 양자역학적 성질을 예측하려고 발표했습니다. 이들은 이미 나와 있던 여러 그래프 신경망을 하나의 틀로 묶고 메시지 패싱 신경망이라고 불렀습니다.</p>
	{/snippet}
</Sim>

{#snippet line(from: string, v: readonly number[])}
	<p>{from}</p><div class="nums" role="img" aria-label="{from}: {v.map((x) => fmt(x, 1)).join(', ')}">{#each v as x, q (q)}<i style:background={shade(x)}></i>{/each}</div>
{/snippet}

<style>
	.all { display: grid; grid-template-columns: minmax(0, 1fr) 290px; gap: 10px 24px; align-items: start; }
	.bars { grid-column: 1 / -1; grid-row: 2; padding-top: 8px; border-top: 1px solid var(--rule); }
	.head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; font-size: 15px; font-weight: 650; }
	.head span { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.tip { margin-top: 4px; }
	.after { margin-top: 8px; }
	.mail { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 5px 10px; align-items: center; margin-bottom: 8px; font-size: 14px; line-height: 1.35; }
	.mail p { margin: 0; white-space: nowrap; }
	.mail hr { grid-column: 1 / -1; width: 100%; margin: 1px 0; border: 0; border-top: 1px solid var(--rule2); }
	.mail .pt { padding-top: 2px; }
	.nums { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; }
	.nums i { height: 22px; border: 1px solid var(--rule2); transition: background 0.4s; }
	.row { display: grid; grid-template-columns: 278px minmax(0, 1fr) 58px 58px; gap: 0 12px; align-items: center; width: 100%; min-height: 30px; margin: 0; padding: 0 0 0 9px; border: 0; border-left: 3px solid transparent; background: none; color: var(--ink); font: inherit; font-size: 14px; line-height: 1.3; text-align: left; white-space: nowrap; }
	button.row { cursor: pointer; }
	button.row:hover .nm { text-decoration: underline; text-underline-offset: 3px; }
	button.on { border-left-color: var(--hand); }
	.on .nm { font-weight: 650; }
	.fx { margin-left: 8px; font-weight: 400; color: var(--ink2); }
	small { margin-right: 7px; padding: 0 5px; border: 1px solid var(--rule2); font-size: 13px; font-weight: 400; color: var(--ink2); }
	.caps { min-height: 0; padding-bottom: 3px; color: var(--ink2); }
	.caps em { font-style: normal; color: var(--ink); }
	.n { text-align: right; }
	.bar { position: relative; display: flex; height: 20px; overflow-x: clip; }
	.bar s { position: absolute; top: -5px; bottom: -5px; border-left: 1px solid var(--rule); }
	.bar i { position: relative; flex: none; box-sizing: border-box; height: 100%; container-type: inline-size; background: var(--model); border-right: 1px solid var(--paper); color: var(--paper); font-size: 12px; font-weight: 650; font-style: normal; line-height: 20px; text-align: center; overflow: hidden; transition: width 0.5s; }
	.bar em { font-style: normal; }
	.bar .many { display: block; padding-left: 5px; text-align: left; }
	.bar .none { border: 0; }
	.mine { outline: 2.5px solid var(--hand); outline-offset: -2px; }
	.bar u { position: absolute; top: -4px; bottom: -4px; width: 4px; margin-left: -2px; background: var(--good); outline: 1px solid var(--paper); }
	.axis { min-height: 20px; }
	.axis .bar { height: 16px; overflow: visible; }
	.axis b { position: absolute; font-size: 13px; font-weight: 400; line-height: 16px; color: var(--ink2); transform: translateX(-50%); }
	.cur { background: var(--hand-wash); }
	@container (max-width: 13px) { em { display: none; } }
	@container (max-width: 34px) { .bar .many { display: none; } }
	@media (max-width: 760px) {
		.all { grid-template-columns: minmax(0, 1fr); }
		.bars, .box { grid-row: auto; }
		.box { padding-top: 8px; border-top: 1px solid var(--rule); }
		.row { grid-template-columns: minmax(0, 1fr) 52px 56px; gap: 2px 8px; padding: 4px 0 4px 8px; }
		.bar { grid-row: 2; grid-column: 1 / -1; height: 18px; }
		.bar i { line-height: 18px; }
		.wide { grid-row: 2; grid-column: 1 / -1; }
		.nm { white-space: normal; }
		.nm small, .name { display: inline-block; white-space: nowrap; }
		.fx { display: none; }
		.axis { padding-top: 0; }
	}
	@media (prefers-reduced-motion: reduce) { .bar i, .nums i { transition: none; } }
</style>
