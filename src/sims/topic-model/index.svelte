<script lang="ts">
	import { Sim, Player, Slider, Toggle, Chart, Formula, Runner, tex, fmt, pct, josa, GROUP } from '#kit';
	import { STORY_SOURCE } from '../../worlds/story/corpus';
	import { nameOf } from '../../worlds/counts/texts';
	import Passage from '../../worlds/counts/Passage.svelte';
	import StoryMap from '../../worlds/counts/StoryMap.svelte';
	import { Topics, cross, matched } from './algo';
	import { CHOSEN, COMMON, PICK, PRIOR, TRUTH, gather } from './pile';

	/* 흔한 말을 빼고 센 것과 모두 센 것 */
	const FINE = gather(CHOSEN, COMMON), ROUGH = gather(CHOSEN, []), N = CHOSEN.length, ORDER = CHOSEN.map((_, d) => d);
	const L = ['A', 'B', 'C', 'D', 'E'], LAST = 120, LIST = 6;
	/** 처음 펼쳐 둘 글(꽃이 고개를 든 이야기)과, 두 주제가 섞인 글(도서관에 책을 두고 온 이야기) */
	const ROSE = CHOSEN.indexOf(168), LEFT = CHOSEN.indexOf(58);
	const blank = () => ['', '', '', '', ''];

	let K = $state(3), shave = $state(true), truth = $state(false), names = $state(blank());
	let seed = 7;
	/* 낱말들의 자리는 model 안에서 바뀐다. 바뀔 때마다 beat 를 올려 화면을 다시 그린다 */
	let pile = $state.raw(FINE), model = $state.raw(new Topics(FINE.docs, FINE.names.length, 3, PRIOR, 7)), beat = $state(0);
	let line = $state.raw<{ focus: [number, number][]; moved: [number, number][] }>({ focus: [], moved: [] });

	const seat = (d: number, key: string) => FINE.texts[d].findIndex((w) => w.key === key);
	/** 펼친 글과, 그 글에서 고른 낱말의 자리 */
	let at = $state(ROSE), pick = $state(seat(ROSE, '들었다'));

	const run = new Runner({
		rate: 2, max: LAST,
		step() {
			const n = run.count + 1, start: [number, number][] = n === 1 ? [[0, model.focus() * 100]] : line.focus;
			const moved = (model.sweep() / pile.size) * 100;
			line = { focus: [...start, [n, model.focus() * 100]], moved: [...line.moved, [n, moved]] };
			beat++;
			if (n === 4) run.rate = 14; // 처음 몇 바퀴는 천천히 보인다
		},
		reset() {
			seed++; run.rate = 2; truth = false; names = blank(); line = { focus: [], moved: [] };
			pile = shave ? FINE : ROUGH;
			model = new Topics(pile.docs, pile.names.length, K, PRIOR, seed);
			if (pile.texts[at][pick].at < 0) pick = first(at);
			beat++;
		}
	});
	/* 묶음의 수나 셀 낱말을 바꾸면 처음부터 다시 한다. 이미 돌려 본 뒤라면 바로 이어서 돌린다 */
	function remake() { const again = run.playing || run.count > 0; run.reset(); if (again) run.play(); }

	/** 글을 펼쳤을 때 고를 낱말. 앞에서 고른 낱말이 있으면 그것, 없으면 60편에 가장 자주 나온 낱말 */
	function first(d: number, key?: string): number {
		const often = (i: number) => model.inTopic.reduce((s, c) => s + c[pile.docs[d][pile.texts[d][i].at]], 0);
		const can = pile.texts[d].map((_, i) => i).filter((i) => pile.texts[d][i].at >= 0);
		return can.find((i) => pile.texts[d][i].key === key) ?? can.reduce((a, b) => (often(b) > often(a) ? b : a));
	}
	function open(d: number) { const key = items[pick].key; at = d; pick = first(d, key); }
	/** 해 보기: 정해 둔 씨앗으로 끝까지 돌린 화면을 만든다 */
	function set(o: { K?: number; seed: number; shave?: boolean; at?: number; word?: string; truth?: boolean }) {
		K = o.K ?? 3; shave = o.shave ?? true; seed = o.seed - 1; // reset 이 씨앗을 하나 올린다
		run.reset(); run.skip(LAST);
		at = o.at ?? ROSE; pick = first(at, o.word ?? '들었다'); truth = o.truth ?? false;
	}

	const items = $derived(pile.texts[at]), word = $derived(items[pick]), name = $derived(nameOf(word.key));
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const tone = (k: number) => `var(--${GROUP[k]})`;
	/* 어느 묶음이든 뽑힐 길이 조금은 남아 있어서, 반올림해 100%가 되는 값은 99.9%까지만 적는다. 끝의 글자는 뒤따르는 조사가 다음 줄로 떨어지지 않게 한다 */
	const odd = (p: number) => (p > 0.995 ? `${(Math.floor(p * 1000) / 10).toFixed(1)}%` : pct(p, p < 0.005 ? 1 : 0)) + '\u2060';
	const tags = $derived.by(() => { void beat; return Array.from(model.at[at]); });
	const odds = $derived.by(() => { void beat; return model.odds(at, word.at); });
	const top = $derived(odds.reduce((b, o, k) => (o.p > odds[b].p ? k : b), 0)), best = $derived(odds[top]);
	const sum = $derived(odds.reduce((s, o) => s + o.weight, 0)), same = $derived(odds.reduce((s, o) => s + o.there, 0));
	const main = $derived.by(() => { void beat; return model.main(); });
	const groups = $derived.by(() => { void beat; return L.slice(0, model.K).map((letter, k) => ({ letter, k, heads: model.heads(k, LIST), docs: main.filter((m) => m === k).length })); });
	const most = $derived(Math.max(...groups.flatMap((g) => g.heads.map((h) => h.n))));
	const focus = $derived.by(() => { void beat; return model.focus(); });
	/* 글마다 묶음이 차지한 몫을 아래부터 쌓은 색 */
	const shades = $derived.by(() => { void beat; return model.inDoc.map((c, d) => { let s = 0; const part = 100 / model.docs[d].length; return `linear-gradient(to top, ${Array.from(c, (n, k) => `${tone(k)} 0 ${((s += n) * part).toFixed(1)}%`).join(', ')})`; }); });

	/* 실제 주제와 견주기 */
	const lines = $derived(truth ? PICK.map((label, h) => ({ label, items: ORDER.filter((d) => TRUTH[d] === h).sort((a, b) => main[a] - main[b] || a - b) })) : null);
	const verdict = $derived.by(() => {
		const t = cross(main, TRUTH, model.K, PICK.length), good = matched(t), BIG = 4, out: string[] = []; // 네 편보다 적게 든 것은 섞였다고 치지 않는다
		t.forEach((row, k) => { const has = PICK.map((p, h) => ({ p, n: row[h] })).filter((x) => x.n >= BIG); if (has.length > 1) out.push(`묶음 ${L[k]}에는 ${has.map((x) => `‘${x.p}’ 이야기 ${x.n}편`).join('과 ')}이 함께 들었습니다.`); });
		PICK.forEach((p, h) => { const has = t.map((row, k) => ({ k, n: row[h] })).filter((x) => x.n >= BIG); if (has.length > 1) out.push(`‘${p}’ 이야기는 ${has.map((x) => `${L[x.k]}에 ${x.n}편`).join(', ')}으로 갈라졌습니다.`); });
		/* 묶음의 수가 주제의 수와 같은데도 섞이는 때가 드물게 있다 (300번에 8번). 하나하나 늘어놓지 않고 까닭과 할 일을 알린다 */
		if (out.length && model.K === PICK.length) return `이번에는 ${N}편 가운데 ${good}편만 주제끼리 모였습니다. 처음에 낱말마다 어느 묶음을 붙였느냐에 따라 이렇게 섞인 채 멈추기도 합니다. ‘다시 뒤섞기’를 누르고 한 번 더 돌려 보세요.`;
		return out.length ? out.join(' ') : `실제 주제와 견주면 ${N}편 가운데 ${good}편이 주제끼리 모였습니다. 컴퓨터가 붙인 이름은 여전히 ${groups.map((g) => g.letter).join(', ')}뿐입니다.`;
	});
</script>

<Sim
	legend={[{ tone: 'c1', text: '색과 글자는 낱말이 지금 든 묶음', mark: 'area' }, { tone: 'hand', text: '고른 낱말, 펼친 글', mark: 'ring' }]}
	predict={{
		ask: '서로 다른 세 주제의 이야기를 섞어 두었습니다. 묶음을 다섯 개로 정하고 돌리면 어떻게 될까요?',
		options: ['두 묶음은 빈 채로 남는다', '한 주제가 여러 묶음으로 갈라진다', '세 개면 된다고 알려 준다'],
		answer: 1,
		because: '컴퓨터는 주제가 몇 가지인지 모릅니다. 정해 준 수만큼 묶음을 채울 뿐입니다. 200번 돌려 보았더니 빈 묶음은 한 번도 나오지 않았고, 200번 모두 한 주제가 둘 이상으로 갈라졌습니다.',
		check: '‘묶음의 수’를 5개로 옮겨 돌리고, 멈추면 ‘실제 주제와 견주기’를 켜 보세요.'
	}}
	tries={[
		{ title: '도서관에 책을 두고 온 글', look: '‘책’과 ‘도서관’은 책 이야기의 색이고, ‘두고’, ‘왔다’, ‘잃어버리지’는 잃어버린 물건 이야기의 색입니다. 글 한 편을 한 묶음에 통째로 넣지 않고, 섞인 비율로 나타냅니다.', run: () => set({ seed: 6, at: LEFT, word: '책' }) },
		{ title: '묶음을 둘로 줄이기', look: '한 목록에 ‘책’과 ‘꽃’이 나란히 올라옵니다. 칸이 모자라 서로 다른 두 주제가 한 묶음에 들어갔습니다.', run: () => set({ K: 2, seed: 5, word: '꽃', truth: true }) },
		{ title: '묶음을 다섯으로 늘리기', look: '꽃밭 이야기는 꽃을 돌본 글과 텃밭에서 먹을 것을 기른 글로, 책 이야기는 혼자 읽은 글과 누가 읽어 준 글로 갈라졌습니다. 이렇게 잘게 나눈 것도 틀린 답은 아니어서, 몇 묶음이 알맞은지는 사람이 정합니다.', run: () => set({ K: 5, seed: 65, truth: true }) },
		{ title: '조사까지 모두 세기', look: '세 목록의 앞 세 자리를 모두 조사가 차지합니다. 글은 여전히 비슷한 것끼리 모였는데, 목록만 보고는 이름을 붙이기 어렵습니다.', run: () => set({ seed: 8, shave: false, word: '##는' }) }
	]}
	change={{ from: 'tf-idf', text: '낱말마다 따로 점수를 매기지 않고, 같은 글에 함께 나오는 낱말끼리 묶습니다.' }}
	data="{STORY_SOURCE}. 200편 가운데 세 주제의 60편."
	pre="예상하기 답에 적은 200번의 결과, ‘여기까지만 된다’에 적은 300번의 결과와 이야기 200편의 결과(20번 평균)"
>
	{#snippet intro()}
		<p>제목 없는 이야기 60편이 뒤섞여 있습니다. 읽지 않고 낱말만 세어 비슷한 이야기끼리 모으려고 합니다. 어떤 주제가 있는지, 주제마다 어떤 낱말을 쓰는지는 알려 주지 않습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="top">
			<div>
				<p class="cap">{at + 1}번 글{#if truth}{' '}<span>실제 주제 ‘{PICK[TRUTH[at]]}’</span>{/if}<small>{shave ? '낱말을 눌러 고릅니다. 흐린 글자는 세지 않는 말' : '낱말을 눌러 고릅니다. 조사와 이름까지 모두 셉니다'}</small></p>
				<Passage {items} size={22} room={20} label="펼친 글. 낱말을 고르면 그 낱말이 어느 묶음으로 갈지 보입니다" can={(w) => w.at >= 0} picked={(_, i) => i === pick} onpick={(_, i) => (pick = i)} css={(w) => (w.at < 0 ? 'color:var(--ink3)' : `--k:${tone(tags[w.at])};background:color-mix(in oklab, var(--k) 24%, var(--paper))`)}>
					{#snippet under(w)}{#if w.at >= 0}<i class="under"><span class="vh"> 묶음 </span>{L[tags[w.at]]}</i>{/if}{/snippet}
				</Passage>
			</div>
			<div>
				<p class="cap">‘{name}’{jo(name, '을')} 떼었다가 다시 넣으면</p>
				<table aria-label="고른 낱말이 묶음마다 뽑힐 확률">
					<thead><tr><th scope="col">묶음</th><th scope="col">이 글의<br />다른 낱말</th><th scope="col">다른 곳의<br />‘{name}’</th><th scope="col">뽑힐 확률</th></tr></thead>
					<tbody>
						{#each odds as o, k (k)}
							<tr class={{ own: k === tags[word.at] }}><th scope="row"><span class="chip" style:--k={tone(k)}>{L[k]}</span></th><td class="num">{o.here}개</td><td class="num">{o.there}개</td><td class="odds"><span><i style:width="{(o.p * 100).toFixed(1)}%"></i></span><b class="num">{odd(o.p)}</b></td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>

		<p class="cap gap">묶음마다 많이 든 낱말<small>이름은 목록을 보고 사람이 붙입니다</small></p>
		<ol class="groups" style:--n={model.K}>
			{#each groups as g (g.k)}
				<li style:--k={tone(g.k)}>
					<div class="head"><span class="chip">{g.letter}</span><input type="text" bind:value={names[g.k]} maxlength="12" spellcheck="false" autocomplete="off" placeholder="이름 붙이기" aria-label="묶음 {g.letter}에 붙일 이름" /></div>
					<ol class="words">
						{#each g.heads as h, i (i)}<li class={{ on: pile.names[h.w] === word.key }}><span>{nameOf(pile.names[h.w])}</span><i style:width="{((h.n / most) * 100).toFixed(1)}%"></i><b class="num">{h.n}</b></li>{/each}
					</ol>
				</li>
			{/each}
		</ol>

		<p class="cap gap">글 {N}편{#if truth}{' '}<span>실제 주제대로 줄 세운 것</span>{/if}<small>한 칸이 글 한 편, 색의 높이는 묶음이 차지한 몫. 누르면 펼칩니다</small></p>
		<StoryMap label="글 60편. 칸의 색은 그 글에서 묶음마다 차지한 몫" order={ORDER} {lines} fill={(d) => shades[d]} picked={at} onpick={open} title={(d) => `${d + 1}번 글, 가장 많은 묶음 ${L[main[d]]}`} tall={34} cols={30} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="재생" step="한 바퀴" reset="다시 뒤섞기" always />
		<Slider label="묶음의 수" bind:value={K} min={2} max={5} f={(v) => `${v}개`} onchange={remake} />
		<div class="pair">
			<Toggle label="흔한 말 빼고 세기" bind:checked={shave} onchange={remake} />
			<Toggle label="실제 주제와 견주기" bind:checked={truth} disabled={!run.done} />
		</div>
	{/snippet}

	{#snippet now()}
		{#if !run.count}
			<p>낱말 {pile.size.toLocaleString('en-US')}개에 묶음 {model.K}개 가운데 하나씩을 아무렇게나 붙였습니다. 그래서 목록끼리 같은 낱말이 겹치고, 글마다 색이 뒤섞여 있습니다.</p>
		{:else if !run.done}
			<p><b class="num">{run.count}바퀴</b> 돌았습니다. 이번 바퀴에 낱말의 {fmt(line.moved.at(-1)![1], 0)}%가 다른 묶음으로 옮겨 갔습니다. 글마다 가장 많은 색이 평균 <b class="num">{pct(focus)}</b>를 차지합니다.</p>
		{:else if truth}
			<p>{verdict}</p>
		{:else}
			<p>{LAST}바퀴에서 멈췄습니다. 글마다 가장 많은 색이 평균 <b class="num">{pct(focus)}</b>를 차지합니다. 목록을 보고 묶음마다 이름을 붙인 다음, ‘실제 주제와 견주기’를 켜 보세요.</p>
		{/if}
		<p>‘{name}’{jo(name, '을')} 다시 뽑으면 <b class="num">{odd(best.p)}</b>의 확률로 묶음 {L[top]}에 들어갑니다. {#if same}이 글의 다른 낱말은 {tags.length - 1}개 가운데 {best.here}개, 다른 곳의 ‘{name}’{jo(name, '은')} {same}개 가운데 {best.there}개가 {L[top]}에 있습니다.{:else}이 글의 다른 낱말 {tags.length - 1}개 가운데 {best.here}개가 {L[top]}에 있고, ‘{name}’{jo(name, '은')} 다른 곳에 나오지 않습니다.{/if}</p>
	{/snippet}

	{#snippet how()}
		<p>처음에는 낱말마다 아무 묶음이나 붙입니다. 그다음 하나씩 떼었다가 확률에 따라 다시 넣습니다. 모두 한 번씩 넣으면 한 바퀴입니다. <b>이 글의 다른 낱말</b>이 많이 든 묶음일수록, <b>다른 곳의 같은 낱말</b>이 많이 든 묶음일수록 잘 뽑힙니다.</p>
		<p>그러면 한 글에 함께 나온 ‘꽃’과 ‘물’이 같은 묶음으로 끌리고, 그 ‘꽃’을 따라 다른 글의 ‘싹’도 모여듭니다. 이런 낱말 묶음이 <b>토픽</b>입니다. 글마다 토픽이 섞인 비율까지 찾는 이 방법이 LDA(잠재 디리클레 할당)이고, 하나씩 다시 뽑는 계산이 깁스 표집입니다. 선형판별분석도 LDA라고 줄여 쓰지만 다른 방법입니다.</p>
		<p>조사, 이름, 꾸미는 말처럼 어느 글에나 나오는 말은 빼고 셉니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{P(k)}\ \propto\ \underbrace{(n_{\text{글},k}+\alpha)}_{\text{이 글의 다른 낱말}}\times\underbrace{\frac{n_{k,\text{낱말}}+\beta}{n_k+V\beta}}_{\text{다른 곳의 같은 낱말}}`} say="묶음 k로 뽑힐 확률은, 이 글에서 묶음 k에 든 낱말의 수에 알파를 더한 것과, 묶음 k에서 이 낱말이 차지한 몫을 곱한 값에 비례한다">
			떼어 낸 낱말이 묶음 k로 뽑힐 확률은 오른쪽 값에 비례합니다(∝). n은 그 낱말을 뺀 나머지를 센 수로, 차례대로 이 글에서 k에 든 낱말, 모든 글에서 k에 든 같은 낱말, k에 든 낱말 전체입니다. V는 낱말의 가짓수입니다. α와 β는 아직 비어 있는 묶음에도 들어갈 길을 조금 남겨 두는 수로, 여기서는 1과 0.2를 씁니다.
		</Formula>
		<Formula html={tex`(\live{a}{16}+1)\times\frac{\live{b}{7}+0.2}{\live{c}{312}+\live{v}{38.2}}=\model{\live{s}{0.3475}}`} live={{ a: best.here, b: best.there, c: best.all, v: fmt(model.V * PRIOR.beta, 1), s: fmt(best.weight, 4) }} say="지금 고른 낱말이 가장 잘 뽑히는 묶음의 숫자를 넣은 식">
			지금 고른 ‘{name}’{jo(name, '이')} 묶음 {L[top]}로 갈 값입니다. 묶음 {model.K}개의 값을 모두 더한 {josa(fmt(sum, 4), '으로')} 나누면 확률 {odd(best.p)}가 됩니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="바퀴마다 글 한 편이 한 색으로 모이는 정도와, 다른 묶음으로 옮긴 낱말의 비율" series={[{ name: '글마다 가장 많은 색의 몫', data: line.focus, tone: 'model' }, { name: '다른 묶음으로 옮긴 낱말', data: line.moved, tone: 'ink2', dash: true }]} x={[0, LAST]} y={[0, 100]} height={230} xlabel="바퀴" fy={(v) => `${v}%`} empty="재생하면 여기에 그려집니다" />
	{/snippet}

	{#snippet limit()}
		<p>나오는 것은 낱말 목록뿐이라, 이름을 붙이고 묶음의 수를 정하는 일은 사람이 합니다. 낱말이 놓인 차례도 보지 않습니다. 처음에 묶음을 어떻게 붙였느냐에 따라 결과가 달라지기도 합니다. 묶음 셋으로 300번 돌려 보니 8번은 세 주제가 제대로 나뉘지 않았습니다.</p>
		<p>여기서는 쓰는 말이 서로 뚜렷이 다른 세 주제를 골랐습니다. 열 가지 주제의 200편을 모두 넣고 묶음을 열 개로 하면, 스무 번 돌려 평균 107편만 제 주제끼리 모입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>블라이, 응, 조던이 2001년 학회에서 먼저 발표하고 2003년 학술지에 자세한 논문을 실었습니다. 앞서 나온 호프만의 방법에는 글마다 묶음이 섞이는 비율이 어떻게 정해지는지를 설명하는 확률 모형이 없었고, 이들은 그 점을 풀려고 했습니다. 여기서 쓴 깁스 표집은 2004년 그리피스와 스타이버스가 과학 논문의 초록을 나눌 때 쓴 계산법입니다.</p>
	{/snippet}
</Sim>

<style>
	.top { display: grid; grid-template-columns: minmax(0, 1fr) 296px; gap: 10px 30px; align-items: start; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; text-align: left; }
	.cap small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.cap span { font-weight: 550; color: var(--ink2); }
	.gap { margin-top: 16px; }
	.pair { display: flex; flex-wrap: wrap; gap: 0 28px; }
	.under { position: absolute; left: 1px; right: 1px; bottom: 0; height: 19px; border-top: 5px solid var(--k); font-size: 12px; font-style: normal; font-weight: 600; line-height: 14px; text-align: center; color: var(--ink2); }
	.chip { display: inline-block; flex: none; width: 27px; height: 27px; border-bottom: 5px solid var(--k); background: color-mix(in oklab, var(--k) 24%, var(--paper)); font-size: 15px; font-weight: 650; line-height: 22px; text-align: center; }

	table { width: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.25; }
	thead th { padding: 0 0 5px; font-size: 13px; font-weight: 400; color: var(--ink2); text-align: right; vertical-align: bottom; white-space: nowrap; }
	thead th:first-child { text-align: left; }
	tbody tr { height: 34px; border-top: 1px solid var(--rule); }
	tbody th { width: 38px; padding: 3px 0 2px; text-align: left; }
	td { text-align: right; }
	.own td { font-weight: 650; }
	.odds { width: 124px; white-space: nowrap; }
	.odds span { display: inline-block; width: 56px; height: 11px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.odds i { display: block; height: 100%; background: var(--model); }
	.odds b { display: inline-block; width: 58px; font-weight: inherit; }

	ol { list-style: none; margin: 0; padding: 0; }
	.groups { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 12px 24px; }
	.head { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; }
	input { flex: 1; min-width: 0; width: 100%; height: 34px; padding: 0 9px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 550; }
	input::placeholder { color: var(--ink3); font-weight: 400; font-size: 15px; }
	input:hover, input:focus { border-color: var(--hand); }
	.words li { display: grid; grid-template-columns: 4.7em minmax(0, 1fr) 1.6em; align-items: center; gap: 8px; height: 23px; font-size: 15px; line-height: 1.3; white-space: nowrap; }
	.words i { height: 12px; background: var(--k); }
	.words b { font-weight: 500; text-align: right; }
	.on span, .words .on b { font-weight: 700; color: var(--hand-ink); }
	@media (max-width: 640px) {
		.top { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.groups { grid-template-columns: minmax(0, 1fr); gap: 10px; }
		.words { display: flex; flex-wrap: wrap; gap: 0 11px; height: 24px; overflow: hidden; }
		.words li { display: flex; gap: 4px; height: 24px; }
		.words i { display: none; }
		.words b { color: var(--ink2); }
	}
</style>
