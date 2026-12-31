<script lang="ts">
	import { Sim, Player, Choice, Formula, M, Runner, tex, itex, fmt, pct, josa, argmax, mix, rgb, theme } from '#kit';
	import Arcs from '../../worlds/attention/Arcs.svelte';
	import Mini from '../../worlds/attention/Mini.svelte';
	import Story from './Story.svelte';
	import { answer, BOAT, DH, FIT, HEADS, isHeld, LEAD, NETS, truth, type Part, type Piece } from './algo';

	type Key = 'fit' | 'boat' | 'twice';
	/* 문장. swaps 는 바꿔 끼울 수 있는 자리, ask 는 처음 고를 낱말, dot 은 마침표가 붙는 자리 */
	const TEXT: Record<Key, { words: Piece[]; swaps: Record<number, string[]>; ask: number; dot: number[]; vary: number }> = {
		fit: { words: FIT('가방', '책', '안', '크다'), swaps: { 0: ['가방', '상자'], 1: ['책', '공'], 2: ['안', '잘'], 6: ['크다', '작다'] }, ask: 4, dot: [3, 6], vary: 6 },
		boat: { words: BOAT('탔다'), swaps: { 3: ['탔다', '먹었다', '문질렀다'] }, ask: 2, dot: [3], vary: 3 },
		twice: { words: [...BOAT('탔다'), ['오늘', ''], ['배', '을'], ['먹었다', '']], swaps: {}, ask: 2, dot: [3, 6], vary: -1 }
	};
	let key = $state<Key>('fit'), words = $state.raw<Piece[]>(TEXT.fit.words), at = $state(4), net = $state(0), layer = $state(LEAD[0].it[0]), head = $state(LEAD[0].it[1]);
	const run = new Runner({ rate: 0.55, max: 4, step() {}, reset() {} });
	/** 0 과 4 는 다 계산한 화면. 1 물음, 2 점수, 3 비율 */
	const phase = $derived(run.count === 0 ? 4 : run.count);

	const PAIR: Record<Part, Parameters<typeof josa>[1] | ''> = { '': '', 에: '', 이: '이', 을: '을' };
	const show = ([w, p]: Piece) => (PAIR[p] ? josa(w, PAIR[p] as Parameters<typeof josa>[1]) : w + p);
	const full = $derived(words.map(show));
	const read = $derived(NETS[net].read(words)), look = $derived(read.looks[layer]);
	const ratio = $derived(look.ratio[head][at]), score = $derived(look.score[head][at]), q = $derived(look.q[head][at]), K = $derived(look.k[head]), V = $derived(look.v[head]), mixed = $derived(look.mixed[head][at]);
	const top = $derived(argmax(ratio)), said = $derived(answer(read, words, at));
	const items = $derived(words.map((w, i) => ({ text: full[i], after: TEXT[key].dot.includes(i) ? '.' : '', swaps: TEXT[key].swaps[i]?.filter((s) => s !== w[0]).map((s) => show([s, w[1]])) })));
	const big = $derived(Math.max(1.5, ...q.map(Math.abs), ...K.flat().map(Math.abs))), bigV = $derived(Math.max(1, ...V.flat().map(Math.abs)));

	/* 낱말 하나만 바꿔 넣었을 때 고른 낱말이 갖게 되는 숫자. 고른 낱말이 바로 그 자리이면 다른 자리를 바꾸고, 바꿀 자리가 없으면 읽은 뒤의 숫자 하나만 보인다 */
	const others = $derived.by(() => {
		const t = TEXT[key], v = at !== t.vary ? t.vary : key === 'fit' ? 2 : -1;
		const list = key === 'twice' && words[at][0] === '배' ? [2, 5].map((i) => ({ name: i === 2 ? '앞의 배' : '뒤의 배', on: i === at, ws: words, i })) : v < 0 ? [{ name: '읽은 뒤', on: true, ws: words, i: at }] : t.swaps[v].map((s) => ({ name: s, on: words[v][0] === s, ws: words.map((w, i) => (i === v ? ([s, w[1]] as const) : w)), i: at }));
		return list.map((o) => { const r = NETS[net].read(o.ws); return { ...o, x: r.after[o.i], a: answer(r, o.ws, o.i) }; });
	});
	const wide = $derived(Math.max(1, ...read.before[at].map(Math.abs), ...others.flatMap((o) => o.x.map(Math.abs))));

	const go = (l: number, h: number) => { layer = l; head = h; run.reset(); };
	function lead(k: Key = key, n = net) { const [l, h] = k === 'fit' ? LEAD[n].it : LEAD[n].verb; layer = l; head = h; }
	function open(k: Key) { key = k; words = TEXT[k].words; at = TEXT[k].ask; run.reset(); lead(k); }
	function swap(i: number, s: string) { const w = TEXT[key].swaps[i].find((x) => show([x, words[i][1]]) === s)!; words = words.map((q, j) => (j === i ? [w, q[1]] : q)); run.reset(); }
	function set(o: { key: Key; net?: number; at?: number; words?: Record<number, string>; look?: [number, number] }) {
		net = o.net ?? 0; open(o.key); if (o.at !== undefined) at = o.at; if (o.look) [layer, head] = o.look;
		if (o.words) words = words.map((w, i) => (o.words![i] ? [o.words![i], w[1]] : w));
	}
	/* 칸의 색과 그 위에서 잘 보이는 글자색. 비율이 작은 낱말의 칸은 옅게 칠한다 */
	const tint = (t: number) => mix(theme.c.paper, t >= 0 ? theme.c.model : theme.c.err, Math.min(1, Math.abs(t)));
	function ink(css: string) { const [r, g, b] = css.match(/\d+/g)!.map((v) => { const c = +v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#17181a' : '#ffffff'; }
	const par = (v: number) => (v < 0 ? `(${fmt(v, 1)})` : fmt(v, 1));
</script>

{#snippet cells(v: readonly number[], m: number, seen = 1, tone = '')}
	<span class={['cells', tone]}>{#each v as a, i (i)}{const bg = $derived(tint((a / m) * 0.8 * (0.12 + 0.88 * Math.sqrt(seen))))}<i style:background={bg} style:color={ink(bg)}>{fmt(a, 1)}</i>{/each}</span>
{/snippet}

<Sim
	legend={[{ tone: 'model', text: '본 비율 (굵을수록 많이 봄)', mark: 'line' }, { tone: 'hand', text: '고른 낱말, 바꿔 끼울 낱말', mark: 'ring' }, { tone: 'model', text: '0보다 큰 칸', mark: 'square' }, { tone: 'err', text: '0보다 작은 칸', mark: 'square' }]}
	predict={{
		ask: '이 모델에는 문장을 저마다 따로 훑는 ‘머리’가 여덟 개 있습니다. 같은 문장들로 처음부터 세 번 따로 배우게 하면, 그때마다 ‘탔다’ 같은 동사를 가장 많이 보는 머리는 어느 것일까요?',
		options: ['세 번 모두 같은 머리', '번호는 달라도 늘 머리 하나가 도맡는다', '배울 때마다 다르고, 여럿이 나누어 맡기도 한다'],
		answer: 2,
		because: '머리에게 할 일을 정해 준 사람은 없습니다. 아무 숫자에서나 시작해 답을 맞히는 쪽으로 고쳐질 뿐입니다. ‘동사 담당’ 같은 이름은 다 배운 뒤에 사람이 들여다보고 붙인 것입니다.',
		check: '문장을 ‘배’로 바꾸고, 모델을 둘째와 셋째로 바꾸면서 작은 그림 여덟 개를 견주어 보세요.'
	}}
	tries={[
		{ title: '‘크다’는 두고 ‘안’을 ‘잘’로 바꾸기', look: '잘 들어가는데 크다면 큰 것은 가방입니다. 굵은 줄이 ‘가방에’로 옮겨 갑니다. ‘크다’는 그대로인데 답이 바뀌었으니, 앞의 ‘잘’까지 함께 읽고 정한 것입니다.', run: () => set({ key: 'fit', words: { 2: '잘' } }) },
		{ title: '같은 ‘배’를 먹어 보기', look: '맨 아래 색칠한 줄들을 견주어 보세요. 읽기 전에는 같은 ‘배’였는데 ‘탔다’, ‘먹었다’, ‘문질렀다’ 가운데 무엇과 함께 왔느냐에 따라 다른 숫자가 되었습니다.', run: () => set({ key: 'boat', words: { 3: '먹었다' } }) },
		{ title: '둘째 모델의 1층 2번 머리 보기', look: '답은 가방인데 이 머리의 굵은 줄은 ‘책이’로 갑니다. 배울 때 보지 않은 문장 64개를 이 머리를 끄고 다시 풀게 해도 답은 하나도 바뀌지 않았습니다. 줄이 굵다고 해서 그 낱말이 답의 까닭인 것은 아닙니다.', run: () => set({ key: 'fit', net: 1, words: { 6: '작다' }, look: [0, 1] }) },
		{ title: '배를 두 번 넣기', look: '탄 배와 먹은 배인데 두 ‘배를’의 줄도 숫자도 똑같습니다. 이 계산에는 낱말의 순서가 들어 있지 않습니다. 순서를 알려 주는 방법은 다음의 위치 인코딩에서 봅니다.', run: () => set({ key: 'twice' }) }
	]}
	change={{ from: 'attention', text: '옮긴 문장이 원문을 보는 대신, 한 문장 안의 낱말끼리 서로를 봅니다.' }}
	data="문장 1,160개 (직접 만듦, CC0)"
	pre="세 모델과 GPT의 가중치, 글에 적은 정답률과 평균"
>
	{#snippet intro()}
		<p>가방에 책이 안 들어갑니다. ‘그것이 아주 크다’의 그것은 책이고, ‘그것이 아주 작다’의 그것은 가방입니다. 맨 끝 낱말 하나로 뜻이 바뀌니, ‘그것’까지만 읽어서는 무엇인지 정할 수 없습니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap">{#if said}모델의 답: ‘{words[at][0]}’{josa(words[at][0], '은').slice(words[at][0].length)} <b class="ans">{said.text}</b> <span class="num">{pct(said.p)}</span>{:else}‘{full[at]}’{josa(full[at], '이').slice(full[at].length)} 다른 낱말을 본 비율{/if}<small>주황 낱말을 누르면 바꿔 끼웁니다<span class="more">. 문장 속 낱말을 누르면 그 낱말이 본 줄이 나옵니다</span></small></p>
		<Arcs words={items} from={at} weights={phase > 2 ? ratio : ratio.map(() => 0)} label="문장. 낱말을 고르면 그 낱말이 다른 낱말을 본 비율이 호의 굵기로 나온다" onpick={(i) => { at = i; run.reset(); }} onswap={swap} />

		<div class="lower">
			<div class="side">
			<table class="calc">
				<thead><tr><th scope="col">낱말</th><th scope="col">이름표 K</th><th scope="col" class="r">점수</th><th scope="col">비율</th><th scope="col">내용 V</th></tr></thead>
				<tbody>
					<tr class="ask"><th scope="row">물음 Q</th><td>{@render cells(q, big, 1, 'q')}</td><td colspan="3" class="say">‘{full[at]}’의 물음. 이름표와 칸끼리 곱해 더하고 2로 나누면 점수</td></tr>
					{#each words as _, i (i)}
						<tr class={{ top: phase > 2 && i === top }}>
							<th scope="row">{full[i]}</th>
							<td class={{ wait: phase < 2 }}>{@render cells(K[i], big)}</td>
							<td class={['r num', { wait: phase < 2 }]}>{fmt(score[i], 1)}</td>
							<td class={{ wait: phase < 3 }}><span class="lane"><i style:width="{(ratio[i] * 100).toFixed(1)}%"></i></span><span class="num">{pct(ratio[i])}</span></td>
							<td class={{ wait: phase < 4 }}>{@render cells(V[i], bigV, ratio[i])}</td>
						</tr>
					{/each}
					<tr class="mix"><th scope="row" colspan="4">비율만큼 섞은 결과</th><td class={{ wait: phase < 4 }}>{@render cells(mixed, bigV)}</td></tr>
				</tbody>
			</table>
			</div>
			<div class="heads" role="group" aria-label="머리 고르기">
				<h3>머리 여덟 개가 본 곳</h3>
				{#each read.looks as l, a (a)}
					<p>{a + 1}층</p>
					{#each { length: HEADS }, h (h)}<button type="button" class={{ on: a === layer && h === head }} aria-pressed={a === layer && h === head} onclick={() => go(a, h)}><span>{h + 1}번<span class="vh"> 머리, {a + 1}층</span></span><Mini n={words.length} from={at} weights={l.ratio[h][at]} /></button>{/each}
				{/each}
			</div>
		</div>

		<div class="strips">
			<p class="cap">‘{full[at]}’의 숫자 16개<small>두 층을 지나면 함께 온 낱말에 따라 달라집니다</small></p>
			<div class="strip"><span>읽기 전</span><span class="bar">{#each read.before[at] as a, i (i)}<i style:background={tint(a / wide)}></i>{/each}</span><span></span></div>
			{#each others as o (o.name)}<div class={['strip', { now: o.on }]}><span>{o.name}</span><span class="bar">{#each o.x as a, i (i)}<i style:background={tint(a / wide)}></i>{/each}</span><span>{#if o.a}<b>{o.a.text}</b> {pct(o.a.p)}{/if}</span></div>{/each}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="계산 차례로 보기" />
		<Choice label="문장" bind:value={key} options={[{ value: 'fit', label: '가방과 책' }, { value: 'boat', label: '배' }]} onchange={open} />
		<Choice label="처음부터 다시 배운 모델" bind:value={net} options={[{ value: 0, label: '첫째' }, { value: 1, label: '둘째' }, { value: 2, label: '셋째' }]} onchange={() => run.reset()} />
	{/snippet}

	{#snippet now()}
		{#if run.count === 1}
			<p><b>물음.</b> ‘{full[at]}’의 숫자 16개{layer ? '(1층을 지나며 바뀐 것)' : ''}로 물음 Q {DH}개를 만들었습니다. 무엇을 찾는지 적은 것입니다.</p>
		{:else if run.count === 2}
			<p><b>점수.</b> 물음을 낱말마다의 이름표 K와 칸끼리 곱해 더하고 2로 나눴습니다. 가장 높은 것은 ‘{full[top]}’의 <b class="num">{fmt(score[top], 1)}</b>입니다.</p>
		{:else if run.count === 3}
			<p><b>비율.</b> 점수를 비율로 바꿨습니다. 모두 더하면 100%입니다. ‘{full[top]}’의 몫이 <b class="num">{pct(ratio[top])}</b>입니다.</p>
		{:else if run.count === 4}
			<p><b>섞기.</b> 비율만큼 내용 V를 섞었습니다. 머리 네 개가 섞은 것을 이어 붙여 숫자 16개로 만든 뒤, ‘{full[at]}’의 숫자에 {layer ? (said ? '더합니다. 여기서 답을 읽습니다.' : '더합니다.') : '더해 2층으로 넘깁니다.'}</p>
		{:else}
			<p>{layer + 1}층 {head + 1}번 머리에서 ‘{full[at]}’{josa(full[at], '은').slice(full[at].length)} {top === at ? '자기 자신' : `‘${full[top]}’`}{top === at ? '을' : josa(full[top], '을').slice(full[top].length)} 가장 많이 봅니다(<b class="num">{pct(ratio[top])}</b>).</p>
			{#if said}<p>두 층을 다 지난 모델은 ‘{words[at][0]}’{josa(words[at][0], '을').slice(words[at][0].length)} <b>{said.text}</b>{josa(said.text, '으로').slice(said.text.length)} 읽었습니다.{#if key === 'twice' && words[at][0] === '배'}{' '}다른 ‘배’도 똑같이 읽어서 둘 가운데 하나는 틀렸습니다.{/if}</p>{/if}
			{#if key === 'fit' && at === 4 && isHeld(words[0][0], words[1][0]) && said?.text === words[truth(words[2][0], words[6][0])][0]}<p>‘{words[0][0]}’에 ‘{words[1][0]}’{josa(words[1][0], '을').slice(words[1][0].length)} 넣는 문장은 배울 때 나오지 않았는데도 맞혔습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>낱말은 저마다 숫자 16개로 되어 있습니다. 그 숫자로 세 가지를 만듭니다. 찾는 것을 적은 <b>물음(Q)</b>, 남이 나를 찾을 때 볼 <b>이름표(K)</b>, 찾아온 낱말에게 건넬 <b>내용(V)</b>입니다. 물음을 모든 낱말의 이름표와 맞대어 점수를 내고, 점수를 비율로 바꾸고, 그 비율로 내용을 섞어 자기 숫자에 더합니다. 모든 낱말이 이 일을 동시에 합니다.</p>
		<p>이 계산 한 벌을 <b>머리</b>라고 부릅니다. 여기서는 머리 네 개가 저마다 다른 물음으로 문장을 보고, 네 개씩 나온 결과를 이어 붙여 다시 숫자 16개로 만듭니다. 이 일을 두 층에서 되풀이합니다. 1층에서 ‘안’과 ‘크다’를 보고 온 ‘그것이’는 숫자가 달라져서, 2층에서는 물음도 달라지고 줄도 옮겨 갑니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{점수}=\frac{\hand{q}\cdot\model{k}}{\sqrt{4}}=\frac{\live{a}{0}+\live{b}{0}+\live{c}{0}+\live{d}{0}}{2}=\live{s}{0}`} live={{ a: par(q[0] * K[top][0]), b: par(q[1] * K[top][1]), c: par(q[2] * K[top][2]), d: par(q[3] * K[top][3]), s: fmt(score[top], 1) }} say="점수는 물음과 이름표를 칸끼리 곱해 더한 값을 칸 수 4의 제곱근으로 나눈 것">
			지금 고른 ‘{full[at]}’의 <span class="k-hand">물음</span>과 ‘{full[top]}’의 <span class="k-model">이름표</span>를 넣은 식입니다. 칸이 많을수록 더한 값이 커지기 쉬워서 칸 수의 제곱근으로 나눕니다.
		</Formula>
		<Formula html={tex`a_j=\frac{e^{\,\text{점수}_j}}{\sum_i e^{\,\text{점수}_i}}\qquad \model{z}=\sum_j a_j\,v_j`} say="비율은 소프트맥스로 구하고, 결과 z는 비율 a와 내용 v를 곱해 모두 더한 것">
			왼쪽은 점수를 합이 1인 비율로 바꾸는 소프트맥스입니다. 오른쪽은 그 비율로 내용을 섞는 식입니다. <M t={itex`a_j`} />는 <M t={itex`j`} />번째 낱말을 본 비율, <M t={itex`v_j`} />는 그 낱말의 내용이고, 표의 맨 아래 줄이 <span class="k-model">z</span>입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}<Story />{/snippet}

	{#snippet limit()}
		<p>굵은 줄만 보고 답의 까닭을 말할 수는 없습니다. 세 모델의 머리 스물네 개를 하나씩 꺼 보아도, 배울 때 보지 않은 문장 64개 가운데 적어도 61개는 맞혔습니다. 배우는 동안 머리마다 열 번에 한 번꼴로 꺼 둔 덕도 있습니다.</p>
		<p>문장 틀 세 가지만 배운 작은 모델이라 다른 문장의 ‘그것’은 풀지 못합니다. 1층 뒤에는 낱말마다 따로 숫자를 고치는 작은 신경망이 하나 있는데 그림에서는 뺐습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>한 문장 안의 낱말끼리 서로 살펴보게 하는 방법은 2016년 청, 둥, 라파타의 글 읽기 연구에서 먼저 쓰였습니다. 2017년 바스와니와 동료들은 앞에서부터 차례로 읽는 순환 구조 없이 이 방법을 중심에 둔 트랜스포머를 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 2px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	.cap small { font-size: 13.5px; font-weight: 400; color: var(--ink2); }
	.ans { color: var(--model-ink); font-weight: 750; }
	.lower { display: grid; grid-template-columns: minmax(0, 1fr) 204px; gap: 20px; margin-top: 10px; align-items: start; }
	.side { overflow-x: auto; }
	.calc { border-collapse: collapse; width: 100%; font-size: 15px; line-height: 1.2; }
	.calc th { font-weight: 500; text-align: left; white-space: nowrap; padding: 0 8px 0 0; }
	.calc thead th { font-size: 13.5px; color: var(--ink2); padding-bottom: 3px; }
	.calc td { padding: 1px 10px 1px 0; height: 24px; white-space: nowrap; }
	.calc .r { text-align: right; padding-right: 14px; }
	.calc .say { font-size: 13.5px; color: var(--ink2); white-space: normal; }
	.ask th { color: var(--hand-ink); font-weight: 650; }
	.top th { font-weight: 700; }
	.calc .mix th { text-align: right; padding-right: 12px; font-size: 14px; font-weight: 600; }
	.wait { visibility: hidden; }
	.cells { display: inline-grid; grid-template-columns: repeat(4, 38px); gap: 2px; vertical-align: middle; }
	.cells i { font-style: normal; text-align: center; font-size: 13px; line-height: 22px; font-variant-numeric: tabular-nums; border-radius: 1px; transition: background 0.4s; box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--rule2) 50%, transparent); }
	.q i { box-shadow: inset 0 0 0 1px var(--hand); }
	.lane { display: inline-block; width: 74px; height: 12px; margin-right: 6px; vertical-align: middle; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.5s; }
	.lane + .num { display: inline-block; min-width: 2.6em; font-size: 14px; }
	.heads { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 8px; }
	.heads h3, .heads p { grid-column: 1 / -1; margin: 0; font-family: var(--sans); font-size: 13.5px; font-weight: 600; line-height: 1.35; }
	.heads p { font-size: 13px; font-weight: 500; color: var(--ink2); margin-bottom: -3px; }
	.heads button { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 3px; padding: 1px 3px 1px 5px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 12.5px; line-height: 1.3; color: var(--ink2); cursor: pointer; }
	.heads button:hover { border-color: var(--hand); }
	.heads .on { outline: 2.5px solid var(--hand); outline-offset: -1px; color: var(--hand-ink); font-weight: 650; }
	.strips { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--rule); }
	.strip { display: grid; grid-template-columns: 74px minmax(0, 480px) 1fr; align-items: center; gap: 10px; height: 21px; font-size: 14.5px; color: var(--ink2); }
	.now { color: var(--ink); }
	.now > span:first-child { font-weight: 700; color: var(--hand-ink); }
	.bar { display: grid; grid-template-columns: repeat(16, 1fr); gap: 2px; }
	.bar i { height: 17px; border-radius: 1px; box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--rule2) 50%, transparent); transition: background 0.4s; }
	@media (max-width: 720px) {
		.more { display: none; }
		.lower { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.heads { grid-template-columns: repeat(4, 1fr); }
		.heads button { grid-template-columns: 1fr; gap: 0; padding: 2px 4px; }
		.heads button > span { order: 1; text-align: center; }
		.calc { font-size: 13px; }
		.calc th { padding-right: 4px; }
		.calc td { padding-right: 5px; }
		.calc .r { padding-right: 5px; }
		.calc thead th { font-size: 12.5px; }
		.calc th, .calc td, .calc .r { padding-right: 3px; }
		.cells { grid-template-columns: repeat(4, 24px); gap: 1px; }
		.cells i { font-size: 11px; }
		.lane { width: 24px; margin-right: 3px; }
		.lane + .num { font-size: 12.5px; min-width: 2.4em; }
		.strip { grid-template-columns: 52px minmax(0, 1fr) 82px; gap: 6px; font-size: 13px; }
		.bar { gap: 1px; }
	}
</style>
