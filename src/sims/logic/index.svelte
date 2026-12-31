<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Chart, Player, Toggle, Formula, M, Runner, tex, itex, josa } from '#kit';
	import { CASES, CLUES, WHO, chain, holds, remaining, verdicts, type Case, type Fact, type Verdict } from './algo';

	let on = $state.raw<readonly number[]>([0, 1]); // 켠 차례대로
	let pick = $state(8); // 들여다보는 경우. 처음에는 ‘민지만 먹었다’

	const run = new Runner({
		rate: 0.8,
		step() { const i = CLUES.findIndex((_, k) => !on.includes(k)); if (i >= 0) on = [...on, i]; return on.length < CLUES.length; },
		reset() { on = []; }
	});
	function set(list: readonly number[]) { run.pause(); on = list; run.done = list.length === CLUES.length; }
	const flip = (i: number, v: boolean) => set(v ? [...on, i] : on.filter((k) => k !== i));
	/** 몇 개를 켜 둔 채로 시작해 하나를 더 켠다. 켜기 앞뒤가 모두 보이게 잠깐 뜸을 들인다 */
	let wait: ReturnType<typeof setTimeout> | undefined;
	function then(first: readonly number[], next: number) { clearTimeout(wait); set(first); wait = setTimeout(() => { if (on === first) set([...first, next]); }, 1100); }

	onDestroy(() => clearTimeout(wait));

	const sorted = $derived([...on].sort());
	const left = $derived(remaining(on));
	const alive = $derived(new Set(left));
	const verdict = $derived(verdicts(left));
	const sure = $derived(verdict.filter((v) => v === 'yes' || v === 'no').length);
	const steps = $derived(chain(sorted));
	const broken = $derived(sorted.filter((i) => !holds(i, CASES[pick])));

	const SAY: Record<Verdict, string> = { yes: '먹었다', no: '안 먹었다', unknown: '아직 모른다', none: '남은 경우 없음' };
	const fact = ([w, ate]: Fact) => (ate ? `${josa(WHO[w], '이')} 먹었다` : `${josa(WHO[w], '은')} 안 먹었다`);
	function name(c: Case) {
		const ate = WHO.filter((_, w) => c[w]), not = WHO.filter((_, w) => !c[w]);
		return ate.length === 0 ? '아무도 먹지 않았다' : ate.length === 4 ? '네 사람 모두 먹었다' : ate.length === 3 ? `${not[0]}만 빼고 모두 먹었다` : ate.length === 2 ? `${josa(ate[0], '과')} ${ate[1]}만 먹었다` : `${ate[0]}만 먹었다`;
	}
	const list = (a: readonly number[]) => a.map((i) => i + 1).join(', ');

	const TEX = [
		{ t: itex`\text{민}\to\text{준}`, say: '민이면 준' }, { t: itex`\lnot(\text{준}\land\text{서})`, say: '준 그리고 서, 가 아니다' }, { t: itex`\text{서}\lor\text{도}`, say: '서 또는 도' },
		{ t: itex`\lnot\text{도}`, say: '도가 아니다' }, { t: itex`\text{민}`, say: '민' }
	];
	const INIT = ['민', '준', '서', '도'];
	/* 단서를 켠 차례대로 셈한 남은 경우와 확실해진 사람 */
	const past = $derived([0, ...on].map((_, n) => remaining(on.slice(0, n))));
	const counts = $derived(past.map((l, n) => [n, l.length] as const));
	const known = $derived(past.map((l, n) => [n, verdicts(l).filter((v) => v === 'yes' || v === 'no').length] as const));

	/** 표에서 누르거나 끈 자리의 세로줄을 고른다 */
	function choose(e: PointerEvent) {
		if (e.type === 'pointermove' && !e.buttons) return;
		const k = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.k;
		if (k) pick = +k;
	}
	function step(e: KeyboardEvent) {
		if (e.target !== e.currentTarget || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
		e.preventDefault(); pick = (pick + (e.key === 'ArrowLeft' ? CASES.length - 1 : 1)) % CASES.length;
	}
</script>

<Sim
	legend={[{ tone: 'ink', text: '먹었다' }, { tone: 'ink', text: '안 먹었다', mark: 'ring' }, { tone: 'hand', text: '고른 경우', mark: 'line' }, ...(sure ? [{ tone: 'model' as const, text: '남은 경우 모두에서 같아 확실한 것' }] : [])]}
	predict={{
		ask: '단서 1, 2, 3을 켜면 다섯 가지가 남고, 네 사람 가운데 확실한 사람은 아무도 없습니다. 도윤은 먹지 않았다는 단서 4를 더 켜면 몇 사람이 확실해질까요?',
		options: ['도윤 한 사람', '도윤과 서연 두 사람', '네 사람 모두'],
		answer: 2,
		because: '네 사람 모두입니다. 도윤이 안 먹었으니 단서 3에서 서연이 먹었습니다. 그러면 단서 2에서 준호는 안 먹었고, 단서 1에서 민지도 안 먹었습니다. 모르던 세 사람이 단서 하나로 함께 풀립니다.',
		check: '단서 3과 4를 차례로 켜 보세요.'
	}}
	change={{ from: 'backtracking', text: '답 하나를 찾고 멈추는 대신, 규칙을 지키는 경우를 모두 남깁니다. 그리고 그 모두에서 같은 것만 결론으로 삼습니다.' }}
	tries={[
		{ title: '단서 하나로 네 사람을 모두 알아내기', look: '단서 1, 2, 3만으로는 아무도 확실하지 않습니다. 잠시 뒤 단서 4가 켜지면 다섯 가지 가운데 한 가지만 남고 네 줄이 모두 파랗게 바뀝니다.', run: () => then([0, 1, 2], 3) },
		{ title: '단서 4 대신 단서 5를 켜기', look: '단서 4를 켰을 때는 서연만 먹은 경우가 남았는데, 단서 5를 켜면 서연만 안 먹은 경우가 남습니다. 마지막 단서가 무엇이냐에 따라 네 사람의 답이 모두 뒤집힙니다.', run: () => then([0, 1, 2], 4) },
		{ title: '중간 단서 하나 빼기', look: '단서 2를 끄면 서연에서 준호로 이어지던 고리가 끊깁니다. 서연과 도윤은 그대로 확실한데 준호와 민지는 다시 모르는 사람이 됩니다.', run: () => set([0, 2, 3]) },
		{ title: '다섯 단서를 모두 켜기', look: '어느 넷을 골라 켜도 한 가지는 남는데, 다섯을 모두 켜면 하나도 남지 않습니다. 이럴 때는 단서 가운데 적어도 하나가 틀린 것입니다.', run: () => then([0, 1, 2, 3], 4) }
	]}
>
	{#snippet intro()}
		<p>과자가 없어졌습니다. 네 사람이 저마다 먹었거나 안 먹었으니 있을 수 있는 경우는 16가지입니다. 단서를 켜고 끄면서 어떤 경우가 지워지고 무엇이 확실해지는지 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<div class="table" role="group" tabindex="0" aria-label="사람마다 먹었는지에 따른 16가지 경우와, 단서마다 어긋나는 경우. 왼쪽·오른쪽 화살표 키로 다른 경우를 고릅니다" onpointerdown={choose} onpointermove={choose} onkeydown={step}>
			<p class="lab head">결론</p>
			<p class="right head">세로 한 줄이 한 가지 경우. 16가지 가운데 <b class={['num', { zero: !left.length }]}>{left.length}가지</b>가 남았습니다</p>
			{#each WHO as who, w (who)}
				<p class={['lab', 'who', verdict[w]]}><b>{who}</b><span>{SAY[verdict[w]]}</span></p>
				{#each CASES as c, k (k)}<i class={['cell', { ate: c[w], gone: !alive.has(k), sure: verdict[w] === 'yes' || verdict[w] === 'no', pick: k === pick, top: w === 0 }]} data-k={k}></i>{/each}
			{/each}
			{#each CLUES as clue, i (i)}
				{const lit = $derived(on.includes(i))}
				<div class={['lab', 'clue', { lit, first: i === 0 }]}><Toggle label="{i + 1}. {clue.text}" checked={lit} onchange={(v) => flip(i, v)} /><M {...TEX[i]} /></div>
				{#each CASES as c, k (k)}<i class={['cell', { x: !holds(i, c), lit, gone: !alive.has(k), pick: k === pick, first: i === 0, last: i === CLUES.length - 1 }]} data-k={k}></i>{/each}
			{/each}
		</div>
		<p class="cap" aria-live="polite">주황 테두리는 ‘{name(CASES[pick])}’는 경우입니다. {broken.length ? `단서 ${josa(list(broken), '과')} 어긋나서(×) 지워졌습니다.` : on.length ? '켜 놓은 단서를 모두 지켜서 남아 있습니다.' : '켜 놓은 단서가 없어서 남아 있습니다.'} 다른 세로줄도 눌러 보세요.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="하나씩 켜기" step="하나 켜기" reset="모두 끄기" always />
	{/snippet}

	{#snippet now()}
		{#if !left.length}
			<p>다섯 단서를 모두 지키는 경우가 <b>하나도 없습니다</b>. 단서 가운데 적어도 하나는 틀렸습니다.</p>
		{:else if !on.length}
			<p>켜 놓은 단서가 없어 16가지가 모두 남아 있습니다. 아무것도 알 수 없습니다.</p>
		{:else}
			<p>단서 {josa(list(sorted), '을')}{on.length > 1 ? ' 모두' : ''} 지키는 경우는 <b class="num">{left.length === 1 ? '한 가지' : `${left.length}가지`}</b>{left.length === 1 ? '뿐' : ''}입니다. {sure === 4 ? '네 사람 모두 확실합니다.' : sure ? `확실한 사람은 ${sure}명입니다.` : '확실한 사람은 아직 없습니다.'}</p>
		{/if}
		{#if steps.length}
			<ol>
				{#each steps as s, i (i)}
					<li class={{ bad: !s.fact }}><b>단서 {s.clue + 1}</b> {s.fact ? `${i ? '그러면 ' : ''}${fact(s.fact)}` : `그런데 ${CLUES[s.clue].text}고 한다`}</li>
				{/each}
			</ol>
		{:else if on.length}
			{const w = $derived(verdict.indexOf('unknown'))}
			{const ate = $derived(left.filter((k) => CASES[k][w]).length)}
			<p>{josa(WHO[w], '이')} 먹은 경우가 {ate}가지, 안 먹은 경우가 {left.length - ate}가지 남아 있습니다. 먹었다는 결론이 나오지 않았다고 해서 안 먹은 것은 아닙니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>단서마다 어긋나는 경우가 있습니다. ‘민지가 먹었다면 준호도 먹었다’는 민지가 먹고 준호가 안 먹은 네 가지와 어긋납니다. 켜 놓은 단서와 하나라도 어긋나는 경우를 지우고, 남은 경우를 모두 살핍니다. 남은 경우 모두에서 먹은 사람은 먹은 것이 확실하고, 모두에서 안 먹은 사람은 안 먹은 것이 확실합니다. 이렇게 아는 사실에서 틀림없는 결론만 끌어내는 일이 <b>논리 추론</b>입니다.</p>
		<p>남은 경우끼리 서로 다르면 아직 모르는 것입니다. ‘거짓이다’와 ‘아직 모른다’는 다릅니다. 거짓은 남은 경우 어디에도 없다는 뜻이고, 모른다는 것은 있기도 하고 없기도 하다는 뜻입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{민}\to\text{준}\;=\;\lnot\text{민}\lor\text{준}`} say="민이면 준은, 민이 아니거나 준과 같다">
			단서 1을 식으로 쓴 것입니다. ‘민지가 먹었다면 준호도 먹었다’는 ‘민지가 안 먹었거나 준호가 먹었다’와 같은 말입니다. 그래서 민지가 안 먹은 경우는 준호가 어느 쪽이든 어긋나지 않습니다. →는 ‘~라면’, ¬은 ‘아니다’, ∨는 ‘또는’, ∧는 ‘그리고’입니다.
		</Formula>
		<Formula html={tex`\hand{\live{on}{1}}\;\models\;\model{\live{out}{1}}`} live={{ on: on.length ? '단서 ' + sorted.map((i) => i + 1).join(' ∧ ') : '단서 없음', out: !left.length ? '무엇이든' : sure ? verdict.flatMap((v, w) => (v === 'yes' ? [INIT[w]] : v === 'no' ? ['¬' + INIT[w]] : [])).join(' ∧ ') : '확실한 것 없음' }} say="켜 놓은 단서에서 확실한 결론이 나온다">
			{#if left.length}
				지금 화면을 한 줄로 쓴 것입니다. 기호 <M t={itex`\models`} say="따라 나온다" />는 <span class="k-hand">왼쪽 단서</span>를 모두 지키는 경우마다 <span class="k-model">오른쪽</span>도 참이라는 뜻입니다.{sure ? '' : ' 지금은 그런 사실이 하나도 없습니다.'}
			{:else}
				남은 경우가 하나도 없으면 ‘남은 경우 모두에서 참’이라는 말이 아무 데나 들어맞습니다. 그래서 어긋나는 단서에서는 어떤 결론도 믿을 수 없습니다.
			{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="단서를 켤 때마다 남은 경우의 수" height={158} x={[0, 5]} y={[0, 16]} ylabel="남은 경우 (가지)" fx={(v) => (Number.isInteger(v) ? String(v) : '')} fy={(v) => String(v)} series={[{ name: '남은 경우', data: counts, tone: 'ink2' }]} />
		<Chart label="단서를 켤 때마다 확실해진 사람의 수" height={168} x={[0, 5]} y={[0, 4]} ylabel="확실해진 사람 (명)" xlabel="켠 단서의 수 (켠 차례대로)" fx={(v) => (Number.isInteger(v) ? String(v) : '')} fy={(v) => String(v)} series={[{ name: '확실해진 사람', data: known, tone: 'model' }]} />
	{/snippet}

	{#snippet limit()}
		<p>참 아니면 거짓만 다룹니다. ‘아마 먹었을 것이다’ 같은 단서는 넣지 못합니다. 단서가 사실인지도 따지지 않으므로 틀린 단서를 넣으면 틀린 결론이 확실하다고 나옵니다. 문장을 식으로 옮겨 적는 일도 사람이 해야 합니다.</p>
		<p>사람이 한 명 늘 때마다 경우는 두 배가 됩니다. 스무 명이면 1,048,576가지여서 표로 늘어놓기 어렵습니다. 그래서 ‘지금 화면에서는’에 적힌 것처럼 단서에서 단서로 이어 가며 결론을 끌어내는 방법을 함께 씁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1956년 앨런 뉴얼, 허버트 사이먼, 클리프 쇼가 논리로 수학 정리를 증명하는 프로그램 ‘논리 이론가(Logic Theorist)’를 만들어 그해 여름 다트머스 모임에서 소개했습니다. 이 프로그램은 화이트헤드와 러셀이 쓴 『수학 원리』 2장의 처음 52개 정리 가운데 38개를 증명했습니다. 나올 수 있는 식을 차례로 다 뒤지지 않고, 사람이 문제를 풀 때처럼 어림짐작으로 될 만한 길을 골랐습니다.</p>
	{/snippet}
</Sim>

<style>
	.table { display: grid; grid-template-columns: minmax(0, 1fr) repeat(16, 29px); touch-action: pan-y; user-select: none; }
	.lab, .right { margin: 0; }
	.head { padding-bottom: 6px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.right { grid-column: 2 / -1; }
	.head b { color: var(--ink); }
	.head .zero { color: var(--err-ink); }
	.who { display: flex; align-items: center; gap: 12px; height: 40px; padding-right: 16px; border-top: 1px solid var(--rule); font-size: 16px; }
	.who span { margin-left: auto; color: var(--ink3); font-size: 15px; }
	.who.yes, .who.no { background: var(--model-wash); }
	.who.yes span, .who.no span { color: var(--model-ink); font-weight: 650; }
	.who.none span { color: var(--err-ink); }
	.who b { padding-left: 8px; }
	.clue { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-right: 14px; border-top: 1px solid var(--rule); color: var(--ink2); font-size: 15px; }
	.clue.first, .cell.first { border-top: 2px solid var(--ink2); }
	.clue.lit { color: var(--ink); }
	.clue :global(label) { min-height: 41px; font-weight: 450; }
	.clue.lit :global(label) { font-weight: 600; }

	/* 남은 경우는 위에서 아래까지 옅은 띠로 이어진다 */
	.cell { position: relative; display: block; border-top: 1px solid var(--rule); cursor: pointer; background: var(--paper2); transition: background 0.25s; --k: var(--ink); }
	.cell.gone { background: transparent; }
	.cell.sure { --k: var(--model); background: var(--model-wash); }
	/* 먹었으면 찬 동그라미, 안 먹었으면 빈 동그라미, 어긋나면 × */
	.cell::before { content: ''; position: absolute; inset: 0; margin: auto; width: 17px; height: 17px; border-radius: 50%; border: 2px solid var(--k); transition: opacity 0.25s, border-color 0.25s, background 0.25s; }
	.cell.ate::before { background: var(--k); }
	.cell.gone::before { opacity: 0.16; }
	.clue ~ .cell::before { width: 13px; height: 13px; border: 0; border-radius: 0; opacity: 0; }
	.clue ~ .cell.x::before { opacity: 0.5; background: linear-gradient(45deg, transparent 43%, var(--rule2) 43% 57%, transparent 57%), linear-gradient(-45deg, transparent 43%, var(--rule2) 43% 57%, transparent 57%); }
	.clue ~ .cell.x.lit::before { opacity: 1; background: linear-gradient(45deg, transparent 42%, var(--err) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--err) 42% 58%, transparent 58%); }
	/* 고른 세로줄 */
	.cell.pick::after { content: ''; position: absolute; inset: -1px 1px 0; border: solid var(--hand); border-width: 0 2px; pointer-events: none; }
	.cell.pick.top::after { border-top-width: 2px; border-radius: 4px 4px 0 0; }
	.cell.pick.last::after { border-bottom-width: 2px; border-radius: 0 0 4px 4px; }
	.cap { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	ol { list-style: none; margin: 0; padding: 0; font-size: 16px; line-height: 1.8; }
	ol b { margin-right: 0.4em; color: var(--ink2); font-weight: 500; }
	.bad { color: var(--err-ink); }

	@media (max-width: 1080px) { .table { grid-template-columns: minmax(0, 1fr) repeat(16, minmax(0, 24px)); } }
	/* 좁은 화면에서는 이름과 문장을 한 줄로 올리고, 칸을 그 아래에 가득 편다 */
	@media (max-width: 760px) {
		.table { grid-template-columns: repeat(16, minmax(0, 1fr)); }
		.lab, .right { grid-column: 1 / -1; }
		.lab.head { display: none; }
		.who { height: 28px; padding-right: 4px; }
		.who b { padding-left: 4px; }
		.cell { height: 24px; border-top: 0; }
		.cell.first { border-top: 0; }
		.clue ~ .cell { height: 18px; }
		.clue { padding-right: 2px; gap: 4px; }
		.cell::before { width: 14px; height: 14px; }
		.cap { min-height: 4.8em; }
		.cell.pick::after { inset: 0; border-width: 2px; border-radius: 3px; }
	}
</style>
