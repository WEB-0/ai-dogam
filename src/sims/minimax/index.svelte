<script lang="ts">
	import { Sim, Player, Toggle, Btn, Chart, Formula, M, Runner, tex, itex, fmt, int, josa } from '#kit';
	import Tree from './Tree.svelte';
	import Fan from './Fan.svelte';
	import { num, PLACE, verdict, word } from './words';
	import { beats, best, blanks, ended, grow, judge, known, parse, put, reply, row, skim, survey, think, upto, type Board, type Known, type Order } from './algo';

	const START = parse('OXO/O../X..'), EMPTY = parse('.../.../...'), NONE: Known = { lo: -1, hi: 1 };
	let board = $state.raw<Board>(START);
	let prune = $state(false), reveal = $state(false), order = $state<Order>('plain');
	let k = $state(-1); // 차례로 보는 중이면 몇 번째 단계까지 왔는지. −1 은 다 본 그림
	let last = $state(-1); // 상대가 방금 둔 칸
	let width = $state(0);
	const W = $derived(width || 828), inset = $derived(W < 620 ? 0 : 84);

	const end = $derived(ended(board.x, board.o)), three = $derived(row(board));
	const small = $derived(blanks(board).length <= 4); // 가지를 하나하나 그릴 수 있는가
	/* 두 방법을 모두 계산해 두고 견준다 */
	const tree = $derived(small ? grow(board, order) : []);
	const both = $derived(small && end === null ? [think(tree, false), think(tree, true)] : null);
	const skims = $derived(!small ? [skim(board, false, order), skim(board, true, order)] : null);
	const t = $derived(both?.[prune ? 1 : 0]), sk = $derived(skims?.[prune ? 1 : 0]);
	const marks = $derived(t ? beats(tree, t) : []);
	const total = $derived(t ? marks.length : (sk?.kids.filter((f) => f.seen).length ?? 0));
	const step = $derived(t && k > 0 ? t.steps[marks[k - 1]] : null);
	const view = $derived(t ? upto(tree, t, k < 0 ? t.steps.length : k > 0 ? marks[k - 1] + 1 : 0) : null);
	const know = $derived(view ? known(tree, view.seen) : []);
	const way = $derived(t ? best(tree, t) : new Set<number>());
	const pass = $derived(sk ? (k < 0 ? sk.kids.length : k) : 0);

	/* 두 방법의 결과표 */
	const table = $derived([0, 1].map((i) => {
		const a = both?.[i], b = skims?.[i], live = (i === 1) === prune && k >= 0;
		return { name: i ? '가지치기' : '모두 보기', order: i && order !== 'plain' ? (order === 'good' ? '좋은 수부터' : '나쁜 수부터') : '', on: (i === 1) === prune, seen: live ? (view?.seen.size ?? 1 + (sk?.kids.slice(0, pass).reduce((s, f) => s + f.seen, 0) ?? 0)) : a ? a.seen.size : (b?.seen ?? 1), at: a ? tree[a.pick].at : (b?.pick ?? -1), value: a?.value ?? b?.value ?? 0, live: live && k < total };
	}));
	const [allOf, cutOf] = $derived(table);
	const now2 = $derived(table[prune ? 1 : 0]);

	/* 칸마다의 판정: 첫 갈래의 값 */
	const cells = $derived.by(() => {
		const out = new Array<Known | null>(9).fill(null);
		if (end !== null) return out;
		if (t) for (const i of tree[0].kids) out[tree[i].at] = reveal && view?.cut.has(i) ? { lo: tree[i].truth, hi: tree[i].truth } : view?.seen.has(i) ? know[i] : NONE;
		sk?.kids.forEach((f, i) => (out[f.at] = i < pass && f.seen ? f.known : reveal ? { lo: f.truth, hi: f.truth } : NONE));
		return out;
	});
	const picked = $derived(k >= 0 && k < total ? -1 : now2.at);
	const tone = (q: Known | null) => (!q || q.lo !== q.hi ? '' : q.lo > 0 ? 'win' : q.lo < 0 ? 'lose' : 'draw');

	const run = new Runner({
		rate: 2,
		step() {
			if (k < 0 || k >= total) k = 0;
			k++;
			if (k < total) return true;
			// 끝까지 왔으면 마지막 걸음을 보인 채로 다시 누를 수 있게 한다
			queueMicrotask(() => { run.count = 0; run.done = false; });
			return false;
		},
		reset() { k = -1; }
	});
	function start(b: Board) { board = b; last = -1; run.reset(); }
	function place(i: number) {
		if (end !== null || !blanks(board).includes(i)) return;
		let b = put(board, i);
		last = -1;
		if (ended(b.x, b.o) === null) { last = reply(b); b = put(b, last); }
		board = b;
		run.reset();
		run.done = ended(b.x, b.o) !== null; // 끝난 판에는 차례로 볼 것이 없다
	}

	/** 자르는 까닭을 말로. mine 은 자르는 판이 내 차례인가 */
	function why(mine: boolean, b: number, lo: number, hi: number): string {
		if (mine) return b > 0 ? '이기는 수를 찾았으니 더 나은 수는 없습니다.' : `이 판은 ${num(b)} 이상인데 상대는 이미 값을 ${num(hi)}으로 막는 길을 찾았습니다. 상대가 이 판으로 오지 않습니다.`;
		return b < 0 ? '상대가 이기는 수가 나왔으니 더 작아질 수 없습니다.' : `이 판은 ${num(b)} 이하인데 나는 이미 다른 칸에서 ${num(lo)}을 확보했습니다.`;
	}

	/* 안 본 판들의 값 */
	const hidden = $derived.by(() => { const c = [0, 0, 0]; if (both) for (const i of both[1].cut) c[tree[i].truth + 1]++; return { lose: c[0], draw: c[1], win: c[2], all: c[0] + c[1] + c[2] }; });
	const count = $derived(blanks(board).length);
	const bad = $derived(blanks(board).filter((i) => judge(put(board, i)).value < 0).length);
	const same = $derived(new Set(blanks(board).map((i) => judge(put(board, i)).value)).size === 1 && count > 1); // 어디에 두어도 결과가 같은가
	const RESULT = ['내가 집니다', '비깁니다', '내가 이깁니다'] as const;
	const who = $derived(step ? tree[step.up] : null), from = $derived(step ? tree[step.id] : null);
	const values = $derived(t ? tree[0].kids.map((i) => word(know[i])).join(', ') : (sk?.kids.map((f, i) => (i < pass && f.seen ? word(f.known) : '?')).join(', ') ?? num(end ?? 0)));

	const TEN = ['1', '10', '100', '1천', '1만', '10만', '100만'];
	const grid = survey();
	const curve = (f: (r: (typeof grid)[number]) => number) => grid.map((r) => [r.left, Math.log10(f(r))] as const);
	const FULL = curve((r) => r.full), CUT = curve((r) => r.pruned);
</script>

{#snippet sign(i: number, mine: boolean)}
	<svg viewBox="-1 -1 2 2" aria-hidden="true"><path class={{ x: mine, bold: three.includes(i) }} d={mine ? 'M-.5 -.5L.5 .5M.5 -.5L-.5 .5' : 'M-.56 0a.56 .56 0 1 0 1.12 0a.56 .56 0 1 0-1.12 0'} /></svg>
{/snippet}

<Sim
	legend={[
		{ tone: 'hand', text: '내 말 X (상대는 O)' }, { tone: 'good', text: '내가 이김 +1', mark: 'square' }, { tone: 'ink3', text: '비김 0', mark: 'square' }, { tone: 'err', text: '내가 짐 −1', mark: 'square' },
		{ tone: 'model', text: k >= 0 && k < total ? '방금 올라온 값' : '고른 길', mark: 'line' }, ...(prune ? [{ tone: 'ink3', text: '안 본 가지', mark: 'dash' } as const] : [])
	]}
	predict={{
		ask: '가지치기를 켜면 57판 가운데 30판은 보지도 않습니다. 그 30판에는 내가 이기는 판도 섞여 있습니다. 고르는 칸은 어떻게 될까요?',
		options: ['더 나쁜 칸을 고를 때가 있다', '값이 똑같은 칸을 고른다', '더 좋은 칸을 찾아낸다'],
		answer: 1,
		because: '비길 수 있는 칸을 이미 찾았는데 지금 보는 칸은 비김을 넘지 못한다는 것이 드러났다고 합시다. 나머지 결과가 무엇이든 이 칸을 고를 까닭이 없습니다. 이렇게 결론을 바꾸지 못하는 가지만 건너뜁니다.',
		check: '가지치기를 켰다 끄면서 파란 테두리를 두른 칸과 살펴본 판의 수를 견주어 보세요.'
	}}
	tries={[
		{ title: '안 본 가지의 값 들추어 보기', look: '흐린 가지 속에도 +1이 있습니다. 상대가 피해 갈 판이거나 이미 찾은 이기는 길과 값이 같은 판이라, 알아도 고르는 칸은 그대로입니다.', run: () => { order = 'plain'; prune = true; reveal = true; start(START); } },
		{ title: '나쁜 수부터 살펴보기', look: '가지치기를 켰는데도 57판 가운데 46판을 봅니다. 좋은 수를 늦게 만나면 자를 근거도 늦게 생깁니다.', run: () => { order = 'bad'; prune = true; reveal = false; start(START); } },
		{ title: '좋은 수부터 살펴보기', look: '답을 미리 알고 좋은 수부터 늘어놓으면 이기는 수를 처음에 만나 8판 만에 끝납니다. 실제 프로그램은 답을 모르니 그럴듯한 수부터 살펴봅니다.', run: () => { order = 'good'; prune = true; reveal = false; start(START); } },
		{ title: '빈 판에서 기계와 두기', look: '아홉 칸 모두 비김입니다. 적힌 결과를 보며 두면 지지 않습니다. ‘짐’이라고 적힌 칸에 일부러 두면 기계가 놓치지 않고 이깁니다.', run: () => { order = 'plain'; prune = false; reveal = false; start(EMPTY); } }
	]}
>
	{#snippet intro()}
		<p>세 칸을 나란히 먼저 이으면 이깁니다. 한가운데가 좋아 보이지만 상대가 잘 막으면 비깁니다. 어디가 정말 좋은지 알려면 상대가 어떻게 받을지 끝까지 따져 보아야 합니다. 빈칸을 누르면 기계가 응수합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="fig" bind:clientWidth={width} style:--inset="{inset}px">
			<div class="say">
				{#if end === null}
					<p><b>내 차례: 값이 가장 큰 칸을 고릅니다.</b></p>
					<p>칸에 적힌 말은 거기에 둔 뒤 둘 다 끝까지 최선을 다했을 때의 결과입니다.{last >= 0 ? ` 상대는 방금 ${PLACE[last]}에 두었습니다.` : ''}</p>
				{:else}
					<p><b>{['내가 졌습니다.', '비겼습니다.', '내가 이겼습니다.'][end + 1]}</b></p>
					<p>{end === 0 ? '빈칸이 없고 이어진 줄도 없습니다.' : end > 0 ? '내 말 세 개가 이어졌습니다.' : `상대가 ${last >= 0 ? PLACE[last] + '에 두어 ' : ''}세 칸을 이었습니다.`}</p>
				{/if}
			</div>
			<div class="board" role="group" aria-label="세 칸 잇기 판">
				{#each cells as q, i (i)}
					{#if q}
						<button type="button" class={['cell', tone(q), { picked: i === picked }]} onclick={() => place(i)} aria-label="{PLACE[i]}, {verdict(q)}. 여기에 두기"><span class={{ dim: q.lo === -1 && q.hi === 1 }}>{verdict(q)}</span></button>
					{:else}
						<div class={['cell', { last: i === last && end === null, win: three.includes(i) && end === 1, lose: three.includes(i) && end === -1 }]}>{#if (board.x | board.o) & (1 << i)}{@render sign(i, !!(board.x & (1 << i)))}{/if}</div>
					{/if}
				{/each}
			</div>
			<div class="btns"><Btn onclick={() => { order = 'plain'; start(START); }} disabled={board === START && order === 'plain'}>처음 판으로</Btn><Btn onclick={() => start(EMPTY)} disabled={board === EMPTY}>빈 판에서</Btn></div>
			<div class="side">
				<table class="sum">
					<thead><tr><th>방법</th><th>살펴본 판</th><th>고른 칸</th></tr></thead>
					<tbody>
						{#each table as r (r.name)}
							<tr class={{ on: r.on }}>
								<th>{r.name}{#if r.order}<small>{r.order}</small>{/if}</th>
								<td><span class="num">{int(r.seen)}</span><i style:width="{(100 * r.seen) / Math.max(1, allOf.seen, cutOf.seen)}%"></i></td>
								<td>{#if r.live || end !== null}–{:else}{PLACE[r.at]} <span class="num">{num(r.value)}</span>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="tree">
				{#if view}<Tree {tree} {know} seen={view.seen} cut={view.cut} now={step} way={k < 0 || k >= total ? way : new Set()} {reveal} width={W} {inset} />
				{:else if sk}<Fan kids={sk.kids} upto={pass} pick={picked} reveal={reveal && prune} now={k > 0 && k < total} width={W} {inset} />
				{:else}<p class="over">끝난 판이라 더 뻗을 가지가 없습니다.</p>{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Toggle label="가지치기" bind:checked={prune} onchange={(v) => { if (!v) reveal = false; run.reset(); }} />
		<Toggle label="안 본 가지의 값 보기" bind:checked={reveal} disabled={!prune || end !== null} />
		<Player {run} play="차례로 보기" reset="다 본 그림" />
	{/snippet}

	{#snippet now()}
		{#if end !== null}
			<p>끝난 판이고 값은 <b class="num">{num(end)}</b>입니다. ‘처음 판으로’나 ‘빈 판에서’를 누르면 다시 둘 수 있습니다.</p>
		{:else if step && who && from}
			<p>{from.end === null ? `${PLACE[from.at]}에 둔 판의` : from.end > 0 ? '내가 한 줄을 이은 판의' : from.end < 0 ? '상대가 한 줄을 이은 판의' : '비긴 판의'} 값 <b class="num">{num(step.value)}</b>이 위로 올라왔습니다.</p>
			<p>{who.board.mine ? `내 차례라서 지금까지 본 값 가운데 가장 큰 ${num(step.best)}을 적습니다.` : `상대 차례라서 지금까지 본 값 가운데 가장 작은 ${num(step.best)}을 적습니다.`}</p>
			{#if step.cut.length}<p><b>여기서 자릅니다.</b> {why(who.board.mine, step.best, step.lo, step.hi)} 남은 {step.cut.length}갈래는 보지 않습니다.</p>{/if}
		{:else if sk && k > 0 && k < total}
			<p>{PLACE[sk.kids[k - 1].at]}에 둔 판 아래에서 <b class="num">{int(sk.kids[k - 1].seen)}</b>판을 보고 {josa(`‘${verdict(sk.kids[k - 1].known)}’`, '이라')}고 적었습니다.</p>
		{:else if !prune}
			<p>{small ? '작은 그림들은' : '세모 속에는'} 빈칸 {count}개를 {count > 1 ? '번갈아 ' : ''}채워 나올 수 있는 판{small ? '입니다' : '이 들어 있습니다'}. 지금 판까지 <b class="num">{int(allOf.seen)}</b>판을 모두 보았습니다. {same ? '어느 칸에' : PLACE[now2.at] + '에'} {same ? '두어도' : '두면'} {RESULT[now2.value + 1]}.</p>
			<p>{last >= 0 && bad ? `‘짐’이라고 적힌 ${bad}칸에 두면 그 뒤에 어떻게 두어도 상대가 이깁니다.` : '가지치기를 켜고 살펴본 판의 수와 고른 칸을 견주어 보세요.'}</p>
		{:else}
			<p>{int(allOf.seen)}판 가운데 <b class="num">{int(cutOf.seen)}</b>판만 보았습니다. 고른 칸은 {PLACE[now2.at]}, 값은 {num(now2.value)}입니다. 모두 보았을 때와 같습니다.</p>
			{#if small && hidden.all}<p>안 본 {hidden.all}판에는 값이 +1인 판 <b class="num">{hidden.win}</b>개가 섞여 있습니다. 값을 알아도 고르는 칸이 달라지지 않아서 보지 않았습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>판이 끝날 때까지 번갈아 두어 보고, 끝난 판에 값을 매깁니다. 내가 이기면 +1, 비기면 0, 지면 −1입니다. 그 값을 한 층씩 위로 올립니다. 내 차례인 판은 아래 값 가운데 <b>가장 큰 것</b>을, 상대 차례인 판은 <b>가장 작은 것</b>을 받습니다. 상대도 자기에게 가장 좋은 수를 둔다고 보기 때문입니다. 이렇게 가장 작은 값(미니)과 가장 큰 값(맥스)을 번갈아 고른다고 해서 <b>미니맥스</b>라고 합니다.</p>
		<p>가지치기는 올라온 값을 기억해 두었다가, 지금 보는 판이 이미 찾은 것보다 나아질 수 없다는 것이 드러나면 거기서 멈춥니다. 자른 가지가 나쁜 자리라는 뜻은 아닙니다. 값이 무엇이든 고를 칸이 바뀌지 않을 뿐입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`V(s)=\begin{cases}\max_a V(s_a)&\text{내 차례}\\ \min_a V(s_a)&\text{상대 차례}\\ +1,\ 0,\ -1&\text{끝난 판}\end{cases}`} say="판 s의 값 V는 내 차례이면 다음 판들의 값 가운데 가장 큰 것, 상대 차례이면 가장 작은 것, 끝난 판이면 이김 1, 비김 0, 짐 마이너스 1">
			<M t={itex`s_a`} say="에스 에이" />는 판 <M t={itex`s`} say="에스" />에서 칸 <M t={itex`a`} say="에이" />에 둔 다음 판입니다. 아래에서 올라온 값 가운데 큰 것과 작은 것을 번갈아 고릅니다.
		</Formula>
		<Formula html={tex`V(\text{지금 판})=\max(\live{kids}{0,\ 0,\ +1,\ 0})=\model{\live{v}{+1}}`} live={{ kids: values, v: end !== null ? num(end) : k >= 0 && k < total ? '?' : num(now2.value) }} say="지금 판의 값은 빈칸마다 올라온 값 가운데 가장 큰 것">
			지금 화면의 빈칸들에서 올라온 값입니다. ≤0은 ‘0이거나 그보다 작다’까지만 알고 멈춘 칸이고, 물음표는 보지 않은 칸입니다.
		</Formula>
		<Formula html={tex`\alpha\ge\beta\ \Rightarrow\ \text{남은 가지를 보지 않는다}`} say="알파가 베타보다 크거나 같으면 남은 가지를 보지 않는다">
			<M t={itex`\alpha`} say="알파" />는 내가 이미 확보한 값으로 −1에서, <M t={itex`\beta`} say="베타" />는 상대가 이미 확보한 값으로 +1에서 시작합니다. 알파베타 가지치기의 알파와 베타가 이 두 값입니다. 둘이 만나면 더 나은 수가 있을 수 없거나, 이 판에 오기 전에 둘 중 하나가 다른 길로 갑니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="빈칸 수에 따라 살펴보는 판의 수" series={[{ name: '모두 보기', data: FULL, tone: 'ink3' }, { name: '가지치기', data: CUT, tone: 'model' }]} x={[1, 9]} y={[0, 6]} height={250} xlabel="빈칸 수" ylabel="살펴보는 판의 수 (평균)" fy={(v) => (Number.isInteger(v) ? TEN[v] : int(10 ** v))} vline={count ? { at: count, text: `지금 ${count}칸` } : undefined} />
		<p class="note">눈금 한 칸마다 100배입니다. 빈 판에서 시작하면 {int(grid[8].full)}판이고, 왼쪽 위 칸부터 보며 가지치기를 하면 {int(grid[8].pruned)}판입니다. 모양이 같아도 둔 차례가 다르면 따로 셉니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>세 칸 잇기는 끝까지 볼 수 있지만 체스는 그럴 수 없습니다. 그런 게임에서는 몇 수 앞에서 멈추고 판세를 점수로 어림해야 하고, 점수가 틀리면 고르는 수도 틀릴 수 있습니다.</p>
		<p>상대가 언제나 최선을 다한다고 보기 때문에, 상대가 실수하기 쉬운 자리와 그렇지 않은 자리를 구별하지 않습니다. 둘 다 비김이면 똑같은 비김입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1950년 클로드 섀넌이 체스 두는 컴퓨터를 구상한 논문에서 이 방법을 썼습니다. 체스의 대국을 10의 120제곱 가지쯤으로 어림하고, 끝까지 보는 대신 몇 수 앞에서 멈추어 판세를 점수로 매기자고 했습니다.</p>
		<p>가지치기는 1950년대 후반부터 여러 사람이 따로 생각해 냈고, 1975년 도널드 커누스와 로널드 무어가 자세히 분석했습니다.</p>
	{/snippet}
</Sim>

<style>
	.fig { display: grid; grid-template-columns: calc((100% + var(--inset)) / 2 - 126px) 204px minmax(0, 1fr); column-gap: 24px; }
	.say { grid-area: 1 / 1; align-self: end; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.say p { margin: 0 0 4px; }
	.say b { color: var(--ink); }
	.btns { grid-area: 2 / 1; display: flex; flex-wrap: wrap; align-content: start; gap: 8px; margin-top: 10px; }
	.btns :global(button) { min-height: 38px; font-size: 15px; padding: 4px 12px; }
	.board { grid-area: 1 / 2 / 3; align-self: center; display: grid; grid-template-columns: repeat(3, 68px); grid-auto-rows: 68px; }
	.cell { display: grid; place-items: center; margin: 0 -1.5px -1.5px 0; padding: 0; border: 1.5px solid var(--rule2); background: var(--paper); font-size: 15px; font-weight: 600; line-height: 1.25; }
	button.cell { cursor: pointer; position: relative; }
	button.cell span { width: 2.4em; }
	button.cell:hover { box-shadow: inset 0 0 0 3px var(--hand); z-index: 2; }
	button.cell:focus-visible { z-index: 3; outline-offset: -3px; }
	.win { background: var(--good-wash); }
	.lose { background: var(--err-wash); }
	.draw { background: var(--paper2); }
	.picked { box-shadow: inset 0 0 0 3px var(--model); }
	.dim { color: var(--ink3); font-weight: 500; }
	.cell svg { width: 46px; height: 46px; }
	.cell path { fill: none; stroke: var(--ink); stroke-width: 0.2; stroke-linecap: round; }
	.cell .x { stroke: var(--hand); }
	.cell .bold { stroke-width: 0.32; }
	.last { background: var(--paper2); }
	.side { grid-area: 1 / 3 / 3; align-self: center; }
	.sum { border-collapse: collapse; width: 100%; font-size: 15px; line-height: 1.4; }
	.sum th { text-align: left; font-weight: 500; padding: 7px 8px 7px 0; color: var(--ink2); white-space: nowrap; vertical-align: top; }
	.sum thead th { font-size: 13px; padding-block: 0 5px; border-bottom: 1px solid var(--rule); }
	.sum small { display: block; font-size: 13px; font-weight: 500; }
	.sum td { padding: 7px 8px 7px 0; vertical-align: top; color: var(--ink2); }
	.sum tr + tr > * { border-top: 1px solid var(--rule); }
	.sum .on > * { color: var(--ink); font-weight: 650; }
	.sum i { display: block; height: 7px; margin-top: 5px; background: var(--rule2); min-width: 2px; }
	.sum .on i { background: var(--model); }
	.sum td:nth-child(2) { width: 40%; }
	.tree { grid-column: 1 / -1; margin-top: 4px; min-height: 300px; }
	.over { padding-top: 60px; text-align: center; color: var(--ink3); }
	.note { margin: 6px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 700px) {
		.fig { grid-template-columns: minmax(0, 1fr); }
		.fig > * { grid-area: auto; }
		.say { margin-bottom: 8px; }
		.board { justify-self: center; }
		.tree { order: 1; }
		.side { order: 2; margin-top: 16px; }
		.btns { order: 3; margin-top: 14px; }
	}
</style>
