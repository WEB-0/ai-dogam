<script lang="ts">
	import { Sim, Graph, Bars, Player, Choice, Btn, Formula, Runner, tex, josa, type GEdge, type GNode } from '#kit';
	import Plant from './Plant.svelte';
	import { infer, knownBy, RULES, SEEN, stuck, survey, trace, type Id, type Seen } from './algo';

	/* 상자에 쓰는 말, ‘~고’, ‘~으니’, ‘~으면’ */
	const SAY: Record<Id, readonly [is: string, and: string, so: string, when: string]> = {
		wet: ['흙이 젖어 있다', '흙이 젖어 있고', '흙이 젖어 있으니', '흙이 젖어 있으면'],
		tray: ['받침에 물이 고였다', '받침에 물이 고였고', '받침에 물이 고였으니', '받침에 물이 고였으면'],
		yellow: ['아래쪽 잎이 노랗다', '아래쪽 잎이 노랗게 변했고', '아래쪽 잎이 노랗게 변했으니', '아래쪽 잎이 노랗게 변했으면'],
		droop: ['잎이 축 처졌다', '잎이 축 처졌고', '잎이 축 처졌으니', '잎이 축 처졌으면'],
		dry: ['흙이 바싹 말랐다', '흙이 바싹 말랐고', '흙이 바싹 말랐으니', '흙이 바싹 말랐으면'],
		tip: ['잎 끝이 말랐다', '잎 끝이 말랐고', '잎 끝이 말랐으니', '잎 끝이 말랐으면'],
		spot: ['잎에 잔점이 많다', '잎에 잔점이 많고', '잎에 잔점이 많으니', '잎에 잔점이 많으면'],
		web: ['거미줄이 보인다', '거미줄이 보이고', '거미줄이 보이니', '거미줄이 보이면'],
		air: ['뿌리가 숨을 못 쉰다', '뿌리가 숨을 못 쉬고', '뿌리가 숨을 못 쉬니', '뿌리가 숨을 못 쉬면'],
		root: ['뿌리가 상했다', '뿌리가 상했고', '뿌리가 상했으니', '뿌리가 상했으면'],
		thirst: ['잎에 물이 모자라다', '잎에 물이 모자라고', '잎에 물이 모자라니', '잎에 물이 모자라면'],
		over: ['과습: 물을 끊는다', '', '', ''], under: ['물 부족: 물을 준다', '', '', ''], mite: ['응애: 잎을 씻는다', '', '', '']
	};
	const ILL = ['over', 'under', 'mite'] as const;
	const NAME = { over: '과습', under: '물 부족', mite: '응애' }, DO = { over: '물을 끊으라고', under: '물을 주라고', mite: '잎을 물로 씻으라고' };
	const isIll = (c: Id): c is (typeof ILL)[number] => (ILL as readonly Id[]).includes(c);
	const called = (c: Id) => (isIll(c) ? josa(NAME[c], '이라') + '고' : SAY[c][0] + '고');
	const cond = (r: number, end: 2 | 3) => RULES[r].if.map((c, i, a) => SAY[c][i < a.length - 1 ? 1 : end]).join(' ');

	const POT: Record<string, readonly Seen[]> = { wet: ['wet', 'tray', 'yellow', 'droop'], dry: ['droop', 'dry', 'tip'], mite: ['spot', 'web'] };
	const SIX: readonly number[] = [0, 1, 2, 3, 4, 5];
	let seen = $state.raw<readonly Seen[]>(POT.wet);
	let on = $state.raw(SIX);
	let shown = $state(99); // 켜진 규칙 가운데 몇 개까지 보였나
	let goal = $state<Id | null>(null), back = $state(0); // ‘왜?’라고 물은 결론과 거꾸로 짚은 규칙 수

	const all = $derived(infer(seen, on));
	const fired = $derived(all.slice(0, shown));
	const known = $derived(knownBy(seen, fired));
	const ill = $derived(ILL.filter((d) => known.has(d)));
	const clash = $derived(known.has('over') && known.has('under'));

	const run = new Runner({
		rate: 0.9,
		step() { goal = null; back = 0; shown = run.count === 0 ? 1 : shown + 1; return shown < all.length; },
		reset() { seen = POT.wet; on = SIX; shown = 99; goal = null; back = 0; }
	});
	/** 본 것이나 규칙을 바꾸면 끝까지 따진 결과를 바로 보인다 */
	function settle() { run.pause(); run.count = 0; run.done = false; shown = 99; goal = null; back = 0; }
	const pot = $derived(Object.keys(POT).find((k) => POT[k].length === seen.length && POT[k].every((f) => seen.includes(f))) ?? '');
	function show(facts: readonly Seen[], rules: readonly number[] = SIX) { seen = facts; on = rules; settle(); }

	/* 왜? 결론에서 거꾸로 규칙을 하나씩 짚는다 */
	const path = $derived(goal ? trace(goal, fired) : []);
	const told = $derived(path.slice(0, back));
	const lit = $derived(goal && new Set<Id | string>([goal, ...told.flatMap((r) => ['r' + r, ...RULES[r].if])]));
	function why() {
		run.pause();
		if (!goal) { goal = ill[0] ?? RULES[fired[fired.length - 1]].then; back = 1; } else if (back < path.length) back++; else { goal = null; back = 0; }
	}

	function tap(id: string | number) {
		const name = String(id);
		if ((SEEN as readonly string[]).includes(name)) {
			const f = name as Seen, foe = f === 'wet' ? 'dry' : f === 'dry' ? 'wet' : null; // 젖은 채로 바싹 마를 수는 없다
			seen = seen.includes(f) ? seen.filter((s) => s !== f) : [...seen.filter((s) => s !== foe), f];
			settle();
		} else if (name[0] === 'r' && /\d/.test(name)) {
			const r = +name.slice(1);
			on = on.includes(r) ? on.filter((k) => k !== r) : [...on, r].sort();
			settle();
		} else if (known.has(name as Id)) { run.pause(); goal = name as Id; back = 1; }
	}

	/* 자리: 왼쪽에 본 것, 가운데에 규칙, 오른쪽에 알아낸 것 */
	let width = $state(0);
	const W = $derived(width || 590), narrow = $derived(W < 460), H = 424;
	const ROW: Record<string, number> = { wet: 24, tray: 76, yellow: 130, droop: 188, dry: 246, tip: 296, spot: 350, web: 402, r0: 50, r1: 116, r2: 178, r6: 226, r3: 271, r4: 322, r5: 376, air: 50, root: 116, over: 178, thirst: 249, under: 322, mite: 376 };
	const col = $derived({ seen: 70, rule: narrow ? W / 2 - 1 : W * 0.46, out: W - 72 });

	const nodes = $derived.by((): GNode[] => {
		const dim = (id: string) => !!lit && !lit.has(id);
		return [
			...SEEN.map((f): GNode => ({ id: f, x: col.seen, y: ROW[f], inner: SAY[f][0], shape: 'box', tone: seen.includes(f) ? 'hand-wash' : undefined, ring: seen.includes(f) ? 'hand' : 'rule2', off: dim(f) })),
			...RULES.map((_, r): GNode => ({ id: 'r' + r, x: col.rule, y: ROW['r' + r], inner: (narrow ? '' : '규칙 ') + (r + 1) + (on.includes(r) ? '' : ' 끔'), shape: 'box', tone: fired.includes(r) ? 'model' : undefined, ring: fired.includes(r) ? 'model' : on.includes(r) ? 'ink2' : 'rule2', off: dim('r' + r) })),
			...(['air', 'root', 'thirst', ...ILL] as const).map((c): GNode => ({ id: c, x: col.out, y: ROW[c], inner: SAY[c][0], shape: 'box', tone: !known.has(c) ? undefined : clash && (c === 'over' || c === 'under') ? 'err' : isIll(c) ? 'model' : 'model-wash', ring: !known.has(c) ? 'rule2' : clash && (c === 'over' || c === 'under') ? 'err' : 'model', off: dim(c) }))
		];
	});
	const edges = $derived(RULES.flatMap((rule, r): GEdge[] => {
		const live = fired.includes(r), use = on.includes(r);
		const dim = !!lit && !lit.has('r' + r);
		return [...rule.if.map((c): GEdge => ({ a: c, b: 'r' + r, tone: live ? 'model' : known.has(c) && use ? 'ink3' : 'rule2', width: live ? 2.4 : 1.5, arrow: true, off: dim || !use })), { a: 'r' + r, b: rule.then, tone: live ? 'model' : 'rule2', width: live ? 2.4 : 1.5, arrow: true, off: dim || !use }];
	}));

	const block = $derived(stuck(known, on));
	/** 모자란 결론을 알려 줄 수 있었는데 꺼 둔 규칙 */
	const muted = $derived(block && RULES.findIndex((q, r) => !on.includes(r) && q.then === block.lack && q.if.every((c) => known.has(c))));
	const last = $derived(fired[fired.length - 1]);
	const three = $derived(survey(on));
	/** 진단에 이르기까지 정말로 거친 규칙의 수. 켜졌지만 진단에 이어지지 않은 규칙은 빼고 센다 */
	const used = $derived(new Set(ill.flatMap((d) => trace(d, fired))).size);
	const example = $derived(goal ? told[told.length - 1] : (last ?? 1));
</script>

<Sim
	legend={[{ tone: 'hand', text: '본 것' }, { tone: 'model', text: '켜진 규칙과 알아낸 것' }, { tone: 'rule2', text: '아직 모르거나 꺼 둔 것' }, ...(clash ? [{ tone: 'err' as const, text: '서로 어긋나는 진단' }] : [])]}
	predict={{
		ask: '젖은 화분은 규칙 1, 2, 3을 차례로 거쳐 과습이라는 진단에 이릅니다. 가운데 있는 규칙 2 하나를 끄면 어떻게 될까요?',
		options: ['같은 진단이 나오되 덜 확실해진다', '진단이 나오지 않는다', '다른 규칙을 거쳐 같은 진단이 나온다'],
		answer: 1,
		because: '진단이 사라집니다. 규칙 3은 ‘뿌리가 상했다’를 알아야 켜지는데 그것을 알려 주는 규칙은 2번뿐입니다. 본 것은 하나도 바뀌지 않았는데 사슬이 가운데에서 끊깁니다.',
		check: '그림에서 규칙 2를 눌러 꺼 보세요.'
	}}
	change={{ from: 'logic', text: '모든 경우를 늘어놓고 지우는 대신, 조건이 다 갖추어진 규칙을 하나씩 켜서 아는 것을 늘려 갑니다.' }}
	tries={[
		{ title: '규칙 2 끄기', look: '뿌리가 숨을 못 쉰다는 데까지만 알아내고 멈춥니다. 화분은 그대로 시들어 있는데 진단이 나오지 않습니다.', run: () => show(POT.wet, SIX.filter((r) => r !== 1)) },
		{ title: '규칙 7 더 넣기', look: '잎이 처졌으면 물이 모자라다는 규칙을 더했습니다. 그 말만 보면 그럴듯한데, 젖은 화분에 물을 끊으라는 진단과 물을 주라는 진단이 함께 나옵니다.', run: () => show(POT.wet, [...SIX, 6]) },
		{ title: '규칙에 없는 화분', look: '아래쪽 잎만 노란 화분입니다. 조건이 다 맞는 규칙이 없어 아무 말도 하지 못합니다. 짐작이라도 해 보는 일은 하지 않습니다.', run: () => show(['yellow']) }
	]}
>
	{#snippet intro()}
		<p>시든 화분에서 본 것을 넣으면, 원예가의 지식을 적은 규칙들이 차례로 켜지며 진단에 이릅니다. 그림에서 본 것과 규칙을 눌러 하나씩 끄고 켜면서 진단이 어떻게 바뀌는지 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pair">
			<div class="plant"><Plant seen={new Set(seen)} /></div>
			<div class="chain" bind:clientWidth={width}>
				{#if width}<Graph {nodes} {edges} x={[0, W]} y={[H, 0]} aspect={W / H} maxHeight={H} onpick={tap} label="왼쪽의 본 것에서 가운데의 규칙을 거쳐 오른쪽의 결론으로 이어지는 사슬" />{/if}
			</div>
		</div>
		<p class="cap">본 것과 규칙은 누르면 켜지고 꺼집니다. 규칙 7은 처음에 꺼 두었습니다. 오른쪽의 알아낸 것을 누르면 그 까닭을 짚어 줍니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 보기" step="한 규칙씩" always />
		<Btn onclick={why} disabled={!fired.length} on={!!goal}>{!goal ? '왜?' : back < path.length ? '그건 왜?' : '그만 묻기'}</Btn>
		<Choice label="시든 모습" bind:value={() => pot, (v) => show(POT[v], on)} options={[{ value: 'wet', label: '젖은 흙' }, { value: 'dry', label: '마른 흙' }, { value: 'mite', label: '잔점 난 잎' }]} />
	{/snippet}

	{#snippet now()}
		{#if goal}
			{#each told as r, i (r)}
				<p><b>규칙 {r + 1}</b> {cond(r, 2)} {called(RULES[r].then)} {i ? '보았습니다' : '진단했습니다'}.</p>
			{/each}
			{const more = $derived(RULES[told[told.length - 1]].if.filter((c) => !(SEEN as readonly Id[]).includes(c)))}
			<p class="note">{back < path.length ? (more.length ? `‘${SAY[more[0]][0]}’는 본 것이 아니라 알아낸 것입니다. 왜 그런지 또 물을 수 있습니다.` : '아직 짚지 않은 규칙이 있습니다.') : '나머지는 모두 눈으로 본 것입니다. 더 물을 것이 없습니다.'}</p>
		{:else if run.count && !run.done}
			<p><b>규칙 {last + 1}</b>{josa(String(last + 1), '이').slice(1)} 켜졌습니다. {cond(last, 2)} {SAY[RULES[last].then][0]}고 봅니다.</p>
			<p>처음에 본 것은 {seen.length}가지였는데 이제 아는 것이 <b class="num">{known.size}</b>가지입니다.</p>
		{:else if clash}
			<p>‘물을 끊는다’와 ‘물을 준다’가 <b>함께 나왔습니다</b>.</p>
			<p>규칙은 저마다 적힌 대로 움직였을 뿐이라, 어느 쪽이 맞는지 기계는 가리지 못합니다.</p>
		{:else if ill.length}
			<p>규칙 <b class="num">{used}</b>개를 거쳐 <b>{ill.map((d) => NAME[d]).join(', ')}</b>{josa(NAME[ill[ill.length - 1]], '이라').slice(NAME[ill[ill.length - 1]].length)}고 진단했습니다. {ill.map((d) => DO[d]).join(', 또 ')} 합니다.</p>
			<p>‘왜?’를 누르면 거친 규칙을 거꾸로 하나씩 짚어 줍니다.</p>
		{:else}
			<p>{fired.length ? `‘${SAY[RULES[last].then][0]}’까지 알아내고 멈췄습니다.` : seen.length ? '켜지는 규칙이 하나도 없습니다.' : '본 것이 없습니다.'} <b>진단이 나오지 않습니다.</b></p>
			{#if block}
				<p>규칙 {josa(String(block.rule + 1), '은')} ‘{SAY[block.lack][0]}’는 것을 {(SEEN as readonly Id[]).includes(block.lack) ? '보지 못해' : '몰라서'} 켜지지 않았습니다.{muted !== undefined && muted >= 0 ? ` 그것을 알려 줄 규칙 ${josa(String(muted + 1), '을')} 꺼 두었습니다.` : ''}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>전문가에게 물어 ‘이러이러하면 이렇다’는 꼴로 적은 것이 <b>규칙</b>입니다. 기계는 규칙마다 조건이 다 갖추어졌는지 봅니다. 갖추어졌으면 그 규칙을 켜고 결론을 아는 것에 보탭니다. 새로 알아낸 것이 다른 규칙의 조건이 되어 다음 규칙이 켜집니다. 더 켜질 규칙이 없으면 멈춥니다. 이렇게 만든 프로그램을 <b>전문가 시스템</b>이라고 합니다.</p>
		<p>답에 이른 길이 규칙으로 남아 있어 까닭을 물으면 그대로 보여 줍니다. 그 대신 적어 두지 않은 것은 모릅니다. 규칙 하나가 빠지면 그 뒤에 이어진 규칙도 함께 멈춥니다.</p>
	{/snippet}

	{#snippet formula()}
		{const r = $derived(RULES[example])}
		{const a = $derived(SAY[r.if[0]][0])}
		{const c = $derived(SAY[r.then][0].split(':')[0])}
		{#if r.if[1]}
			<Formula html={tex`\live{a}{조건}\;\land\;\live{b}{조건}\;\Rightarrow\;\model{\live{c}{결론}}`} live={{ a, b: SAY[r.if[1]][0], c }} say="두 조건이 모두 맞으면 결론을 안다">
				규칙 {example + 1}입니다. ∧는 ‘그리고’, ⇒는 ‘그러면’입니다. 두 조건이 모두 맞아야 켜집니다. 하나만 맞아서는 아무 일도 일어나지 않습니다.
			</Formula>
		{:else}
			<Formula html={tex`\live{a}{조건}\;\Rightarrow\;\model{\live{c}{결론}}`} live={{ a, c }} say="조건이 맞으면 결론을 안다">
				규칙 {example + 1}입니다. ⇒는 ‘그러면’입니다. 조건이 하나뿐이라 다른 것을 살피지 않고 바로 켜집니다.
			</Formula>
		{/if}
		<Formula html={tex`\model{F}\;\leftarrow\;\model{F}\cup\{c\}\qquad \hand{\live{n}{4}}+\model{\live{m}{3}}=\live{k}{7}`} live={{ n: seen.length, m: fired.length, k: known.size }} say="아는 것의 모임에 결론을 하나씩 보탠다">
			F는 지금까지 아는 것을 모은 것입니다. 규칙이 켜질 때마다 결론 c를 F에 보탭니다. 지금은 <span class="k-hand">본 것 {seen.length}가지</span>에 <span class="k-model">알아낸 것 {fired.length}가지</span>가 더해졌습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="survey">본 것을 켜고 끄는 조합은 192가지입니다. 지금 켜 둔 규칙 {on.length}개로 하나하나 모두 진단해 보았습니다.</p>
		<Bars label="192가지 화분을 진단한 결과" max={192} labelWidth="11.5em" f={(v) => v + '가지'} items={[{ label: '진단이 나온다', value: three.told, tone: 'model' }, { label: '젖은 흙에 물을 주라고 한다', value: three.harm, tone: 'err' }, { label: '아무 진단도 못 한다', value: three.mute, tone: 'ink3' }]} />
		<p class="survey">{!on.includes(4) ? '규칙 7이 알아내는 ‘잎에 물이 모자라다’를 이어받을 규칙 5가 꺼져 있어, 규칙 7을 켜든 끄든 결과가 같습니다.' : on.includes(6) ? '규칙 7이 있어서 진단이 나오는 화분은 많지만, 젖은 흙에 물을 주라는 잘못된 처방도 함께 나옵니다.' : '규칙 7을 켜면 진단이 나오는 화분은 늘지만 잘못된 처방도 함께 생깁니다.'}</p>
	{/snippet}

	{#snippet limit()}
		<p>사람이 규칙을 하나하나 적어야 합니다. 컴퓨터 부품을 짜 맞추던 전문가 시스템 XCON은 7년 만에 규칙이 6,200개로 늘었고, 해마다 그 절반가량을 고쳐야 했습니다.</p>
		<p>규칙을 많이 넣는다고 더 똑똑해지지도 않습니다. 새 규칙이 옛 규칙과 어긋나면 서로 맞지 않는 답이 함께 나옵니다. 규칙마다 얼마나 확신하는지를 수로 적어 이런 충돌을 덜어 낸 시스템도 있었습니다. 또 ‘잎이 조금 처졌다’처럼 정도가 있는 말은 담지 못하고, 처졌거나 아니거나 둘 가운데 하나로만 적습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1965년 스탠퍼드 대학에서 에드워드 파이겐바움과 조슈아 레더버그 등이 화학자의 지식을 규칙으로 옮겨 분자의 구조를 알아내는 덴드럴을 만들기 시작했습니다. 1970년대 초 같은 대학의 에드워드 쇼틀리프 등이 만든 마이신은 세균 감염을 진단하고, 의사가 ‘왜(WHY)’라고 물으면 쓰고 있는 규칙을 보여 주었습니다. 1979년에 뇌수막염 사례 열 건으로 견준 평가에서 마이신의 처방은 65%가 알맞다는 판정을 받았고, 전문의 다섯 명은 42.5–62.5%였습니다.</p>
	{/snippet}
</Sim>

<style>
	.pair { display: grid; grid-template-columns: 208px minmax(0, 1fr); gap: 24px; align-items: center; }
	.plant { height: 262px; }
	.chain { min-height: 424px; }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	.note { color: var(--ink2); }
	.survey { margin: 0 0 12px; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	:global(.bars) + .survey { margin-top: 12px; }
	@media (max-width: 760px) { .pair { grid-template-columns: minmax(0, 1fr); gap: 12px; } .plant { height: 150px; } }
</style>
