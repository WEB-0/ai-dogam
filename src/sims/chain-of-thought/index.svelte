<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Toggle, Choice, Btn, Tokens, Chart, Formula, Runner, openSvg, rng, tex, fmt, josa } from '#kit';
	import { unpack, type Packed } from '#kit/nn.ts';
	import { Gpt } from '../../worlds/story/model';
	import { ANS, EOS, EQ, NUM, VOCAB, amiss, distract, luck, miscount, problem, read, sentence, slip, sum, value, votes, writer, type Step } from './algo';
	import { FIRST, HOME, HOME_RUNS, TRICK } from './first';
	import RATES from './rates.json';

	const MOST = 30, WHO = { chain: '풀이를 적는 모델', direct: '답만 적는 모델' } as const, NTH = ['첫', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
	type Who = keyof typeof WHO;
	/** 바로 앞에 굵은 글자로 쓴 수에 붙일 조사 */
	const tail = (v: number, j: Parameters<typeof josa>[1]) => josa(v, j).slice(String(v).length);
	const upto = (k: number) => Array.from({ length: k }, (_, i) => i);

	let steps = $state(HOME.steps), seed = $state(HOME.seed), trap = $state(false), n = $state(20);
	/** 펼쳐 볼 풀이의 번호 */
	let seen = $state(19);
	/** 고쳐 적은 숫자: 풀이의 몇째 조각을 얼마로 */
	let fix = $state<{ at: number; v: number } | null>(null);
	const p = $derived.by(() => { const q = problem(rng(steps * 1000 + seed), steps); return trap ? distract(q, rng(seed)) : q; });

	/* 두 모델의 가중치는 화면이 보인 뒤에 받는다. 첫 화면에 쓸 풀이는 미리 담아 두었다 */
	let gpts = $state.raw<Record<Who, Gpt> | null>(null), fail = $state(false);
	onMount(() => {
		const open = (m: { default: unknown }) => new Gpt(unpack(m.default as Packed), 4);
		Promise.all([import('./chain.json'), import('./direct.json')]).then(([a, b]) => { gpts = { chain: open(a), direct: open(b) }; }).catch(() => (fail = true));
	});
	const pens = $derived(gpts && { chain: writer(gpts.chain, p.ids), direct: writer(gpts.direct, p.ids) });
	const runs = $derived.by((): Record<Who, readonly (readonly number[])[]> | null => {
		if (!pens) return steps === HOME.steps && seed === HOME.seed && !trap ? HOME_RUNS : null;
		const draw = (m: Who) => upto(MOST).map((k) => pens[m](luck(seed, k)));
		return { chain: draw('chain'), direct: draw('direct') };
	});
	const got = $derived(runs && { chain: runs.chain.map((x) => read(x)), direct: runs.direct.map((x) => read(x)) });
	const poll = $derived(got && { chain: votes(got.chain.slice(0, n).map((w) => w.answer)), direct: votes(got.direct.slice(0, n).map((w) => w.answer)) });
	const right = (m: Who) => got![m].slice(0, n).filter((w) => w.answer === p.answer).length;

	const run = new Runner({
		rate: 1.8,
		step() {
			if (!runs) return !fail;
			n = n >= MOST ? 1 : n + 1; seen = n - 1; fix = null;
			if (n < MOST) return;
			queueMicrotask(() => { run.count = 0; run.done = false; }); // 다 뽑으면 바로 다시 볼 수 있게 둔다
			return false;
		},
		reset() { n = 1; seen = 0; fix = null; }
	});
	function set(o: { steps?: number; seed?: number; trap?: boolean; n?: number; seen?: number; fix?: typeof fix }) {
		run.pause(); run.count = 0; run.done = false;
		if (o.steps) steps = o.steps;
		if (o.seed !== undefined) seed = o.seed;
		if (o.trap !== undefined) trap = o.trap;
		if (o.n) n = o.n;
		seen = o.seen ?? n - 1; fix = o.fix ?? null;
	}

	/* ---------- 펼쳐 본 풀이 ---------- */
	const base = $derived(runs?.chain[seen] ?? []);
	const fixed = $derived(!!fix && !!pens && fix.v !== value(base[fix.at]));
	/* 숫자를 고치면 그 자리까지만 남기고, 나머지는 모델이 1등 조각으로 다시 쓴다 */
	const text = $derived(fixed ? pens!.chain(null, [...base.slice(0, fix!.at), NUM + fix!.v]) : base);
	const work = $derived(read(text)), bad = $derived(slip(p, work.steps)), odds = $derived(amiss(p, work.steps));
	/** 답을 적은 자리. 그 뒤에 더 쓴 글은 세지 않으니 줄임표로 줄인다 */
	const ends = $derived(text.includes(ANS) ? text.indexOf(ANS) : Infinity);
	const lines = $derived.by(() => {
		const out: number[][] = [[]];
		text.forEach((id, i) => { if (id === EOS || i > ends + 1) return; if (id === ANS && out.at(-1)!.length) out.push([]); out.at(-1)!.push(i); if (text[i - 1] === EQ) out.push([]); });
		return out.filter((l) => l.length).slice(0, 10);
	});
	/** 한 줄이 다 나온 뒤에 판정을 보이려고 기다리는 시간 */
	const after = (l: number[]) => Math.max(0, l.at(-1)! - (fixed ? fix!.at : -1)) * 14;
	/** 줄 끝에서 갈리지 않게 붙여 쓴 셈 */
	const line = (s: Step) => `${s.a}\u00a0${VOCAB[s.op]}\u00a0${s.b}`;
	const verdict = (a: number | null) => `${a ?? '답 없음'}(${a === p.answer ? '맞음' : '틀림'})`;
	/** 틀린 답이 한곳에 몰렸는지, 흩어졌는지 */
	const astray = $derived.by(() => {
		const miss = poll?.chain.filter(([a]) => a !== p.answer) ?? [], all = miss.reduce((s, v) => s + v[1], 0);
		if (!all) return '';
		const [[top, most]] = miss, says = top === null ? '답을 적지 못했습니다' : `${josa(top, '이라')}고 답합니다`;
		return all === 1 ? `틀린 한 번은 ${says}.` : most === all ? `틀린 ${all}번은 모두 ${says}.` : most * 2 > all ? `틀린 ${all}번 가운데 ${most}번이 똑같이 ${says}.` : `틀린 ${all}번은 답이 ${miss.length}가지로 흩어졌습니다.`;
	});
	const nudge = (d: number) => { if (fix) fix = { at: fix.at, v: Math.min(99, Math.max(0, fix.v + d)) }; };

	/* ---------- 나온 답 ---------- */
	let W = $state(500);
	/* 가로축은 서른 번을 다 뽑았을 때의 답에 맞추어 둔다. 그래야 뽑는 횟수를 바꾸어도 막대가 제자리에 있다 */
	const span = $derived.by(() => {
		const all = [p.answer, ...(got ? [...got.chain, ...got.direct].flatMap((w) => (w.answer === null ? [] : [w.answer])) : [])], lo = Math.min(...all) - 1, hi = Math.max(...all) + 1, more = Math.max(0, 24 - (hi - lo));
		return [Math.max(0, lo - Math.floor(more / 2)), Math.max(0, lo - Math.floor(more / 2)) + Math.max(24, hi - lo)] as const;
	});
	const unit = $derived(W / (span[1] - span[0] + 1)), sx = (a: number) => (a - span[0] + 0.5) * unit, wide = $derived(Math.min(18, unit * 0.82));
	const ticks = $derived.by(() => { const s = span[1] - span[0] > 45 ? 10 : 5; return upto(20).map((i) => (Math.ceil(span[0] / s) + i) * s).filter((v) => v <= span[1]); });
	/** 표 하나의 높이. 두 그림이 같은 자를 쓴다 */
	const tall = $derived.by(() => { const top = (m: Who) => (got ? Math.max(1, ...votes(got[m].map((w) => w.answer)).map((v) => v[1])) : 1); return Math.min(6, (ROOM.chain - 44) / top('chain'), (ROOM.direct - 44) / top('direct')); });
	const ROOM = $derived(W < 420 ? { chain: 120, direct: 96 } : { chain: 212, direct: 136 });
	const cols = (m: Who) => (poll ? poll[m].flatMap(([a]) => (a === null ? [] : [{ a, ks: upto(n).filter((k) => got![m][k].answer === a) }])).sort((x, y) => x.a - y.a) : []);
	let focus = $state<number | null>(null);
	/** 막대를 누를 때마다 그 답을 낸 풀이를 하나씩 차례로 펼친다 */
	const open = (ks: number[]) => { run.pause(); fix = null; seen = ks[(ks.indexOf(seen) + 1) % ks.length]; focus = got!.chain[seen].answer; };
	function key(e: KeyboardEvent, i: number, list: ReturnType<typeof cols>) {
		const to = list[i + ({ ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0)];
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(list[i].ks); }
		else if (to && to !== list[i]) { e.preventDefault(); focus = to.a; (e.currentTarget as SVGElement).ownerSVGElement?.querySelector<SVGElement>(`[data-a="${to.a}"]`)?.focus(); }
	}

	/* 지금까지 뽑은 풀이에서 한 줄을 맞게 적은 비율: 맞게 적은 줄 / (맞게 적은 줄 + 처음 틀린 줄) */
	const q = $derived.by(() => { let ok = 0, all = 0; for (const w of got?.chain.slice(0, n) ?? []) { const s = slip(p, w.steps); ok += s < 0 ? w.steps.length : s; all += s < 0 ? w.steps.length : s + 1; } return ok / Math.max(1, all); });
	const rate = (who: keyof typeof RATES & string) => (RATES[who as Who][steps - 1] as number[]).map((v, i) => [i + 1, v] as const);
	/* 문제를 문장마다 나눈다. 상관없는 숫자가 든 문장에는 밑줄을 긋는다 */
	const asked = $derived(sentence(p.ids).reduce<[string, boolean][][]>((all, [t, num]) => { (num ? [t] : t.split(/(?<=\.) /)).forEach((x, i) => { if (i) all.push([]); if (x) all.at(-1)!.push([x, num]); }); return all; }, [[]]));
	const odd = $derived(p.says.findIndex(([kind]) => kind === 'big' || kind === 'own'));
</script>

<Sim
	legend={[{ tone: 'model', text: '모델의 글', mark: 'square' }, { tone: 'good', text: '맞는 답', mark: 'square' }, { tone: 'err', text: '틀린 답', mark: 'square' }, { tone: 'hand', text: '내가 고친 곳', mark: 'square' }]}
	predict={{
		ask: '모델이 적은 풀이 첫 줄의 결과를 다른 숫자로 고쳐 적습니다. 모델에게 그 뒤를 이어 쓰게 하면 어떻게 될까요?',
		options: ['문제를 다시 읽고 맞는 수로 되돌린다', '고친 숫자를 그대로 이어 써서 답까지 틀린다', '풀이는 틀려도 답은 맞게 적는다'],
		answer: 1,
		because: '모델은 한 조각을 쓸 때마다 앞에 적힌 글을 읽습니다. 적어 둔 중간 값이 기억 노릇을 하는 셈이라, 틀린 수가 적혀 있어도 거기서부터 이어 계산합니다.',
		check: '풀이 첫 줄의 마지막 숫자를 누르고 + 단추를 눌러 보세요.'
	}}
	change={{ from: 'beam-search', text: '빔 서치는 글 전체의 확률이 가장 높은 것을 고릅니다. 여기서는 풀이까지 적게 해 여러 번 뽑고, 마지막에 적은 답끼리 모아 셉니다.' }}
	tries={[
		{ title: '한 번만 뽑기', look: '둘 다 틀립니다. 풀이를 적는 모델은 넷째 줄에서 이미 맞는 답 21을 얻고도, 방금 뺀 5를 도로 더해 26이라고 답합니다.', run: () => set({ ...HOME, trap: false, n: 1 }) },
		{ title: '서른 번 뽑아 투표하기', look: '풀이를 적는 모델은 서른 번 가운데 열다섯 번만 맞습니다. 그래도 틀린 답이 여섯 가지로 흩어져 21이 이깁니다. 답만 적는 모델은 바로 옆의 22를 고릅니다.', run: () => set({ ...HOME, trap: false, n: 30 }) },
		{ title: '적은 숫자 고치기', look: '첫 줄의 14를 17로 고쳤습니다. 모델은 17에서부터 이어 계산해 24라고 답합니다. 3을 더 적었더니 답도 3만큼 커졌습니다.', run: () => set({ ...HOME, trap: false, n: 20, fix: { at: 4, v: 17 } }) },
		{ title: '상관없는 숫자 끼우기', look: '‘그중 2개는 아주 크다’를 끼웠습니다. 계산에 쓸 일이 없는 수인데도 서른 번 가운데 스물여덟 번이 2를 더해 22라고 답합니다. 이 문장을 빼면 서른 번 모두 맞힙니다.', run: () => set({ ...TRICK, trap: true, n: 30 }) }
	]}
	data="계산 문제와 맞는 풀이 (직접 만듦, CC0). 화면에 나오는 문제는 두 모델이 배우지 않은 것입니다."
	pre="두 모델의 가중치, 첫 화면의 풀이, 식 옆의 그래프(계산하는 횟수마다 문제 {RATES.problems}개)"
>
	{#snippet intro()}
		<p>크기도 배운 문제도 같은 작은 모델 둘에게 계산 문제를 냅니다. 하나는 풀이를 적은 다음 답을 적고, 하나는 답만 적습니다. 같은 문제를 여러 번 풀게 하면서 답이 어디에 쌓이는지 견주어 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<div class="top">
			<span>계산<i>하는 횟수</i></span><Choice label="계산하는 횟수" hideLabel value={steps} options={[2, 3, 4, 5].map((v) => ({ value: v, label: `${v}번` }))} onchange={(v) => set({ steps: v, seed: FIRST[v as 2 | 3 | 4 | 5] })} />
			<Btn onclick={() => set({ seed: seed + 1 })}>다른 문제</Btn>
		</div>
		<p class="ask">{#each asked as s, i (i)}<span class={{ odd: i === odd }}>{#each s as [t, num], j (j)}{#if num}<b>{t}</b>{:else}{t}{/if}{/each}</span>{' '}{/each}<span class="truth">맞는 답 <b>{p.answer}</b></span></p>
		{#if runs && poll}
			<div class="row">
				<div class="paper">
					<h3>{WHO.chain}<small>{#if fixed}고친 풀이{:else}<i></i>{seen + 1}번째 풀이{/if}</small></h3>
					{#key [seed, steps, trap, seen, fixed && [fix!.at, fix!.v]].join()}
						<ol class={['lines', { two: lines.length > 5 }]} aria-label="모델이 적은 풀이">
							{#each lines as l, i (i)}
								<li class={{ bad: i === bad && !fixed, end: text[l[0]] === ANS, ok: work.answer === p.answer }}>
									{#each l as at (at)}
										{const v = $derived(value(text[at])), from = $derived(fixed ? fix!.at : -1), late = $derived(Math.max(0, at - from) * 14)}
										{#if v !== null && text[l[0]] !== ANS}
											<button type="button" class={{ still: at <= from, sel: fix?.at === at, moved: fixed && at > fix!.at && text[at] !== base[at], slip: !fixed && i === bad && odds.includes(at - l[0]) }} aria-pressed={fix?.at === at} style:animation-delay="{late}ms" onclick={() => { run.pause(); fix = { at, v }; }}>{v}</button>
										{:else}<span class={{ still: at <= from, n: v !== null }} style:animation-delay="{late}ms">{VOCAB[text[at]]}</span>{/if}
									{/each}
									{#if text[l[0]] === ANS}{#if text.length > ends + 3}<span>…</span>{/if}<em class={{ ok: work.answer === p.answer }} style:animation-delay="{after(l)}ms">{work.answer === p.answer ? '맞음' : '틀림'}</em>
									{:else if i === bad && !fixed && work.steps[i] && lines.length <= 5}<em style:animation-delay="{after(l)}ms">{odds.includes(4) ? (miscount(work.steps[i]) ? `맞게 계산하면 ${sum(work.steps[i])}` : '문제와 다른 계산') : '숫자를 잘못 옮김'}</em>{/if}
								</li>
							{/each}
						</ol>
					{/key}
					<div class="fix">
						{#if fix}
							<button type="button" aria-label="1 줄이기" onclick={() => nudge(-1)}>−</button><b class="num">{fix.v}</b><button type="button" aria-label="1 늘리기" onclick={() => nudge(1)}>+</button>
							<Btn onclick={() => (fix = null)}>되돌리기</Btn>
						{:else}<span>숫자를 누르면 고쳐 적을 수 있습니다.</span>{/if}
					</div>
				</div>
				<div class="poll" bind:clientWidth={W}><p>적은 답마다 표를 쌓았습니다. 막대를 누르면 그 답을 낸 풀이가 펼쳐집니다.</p>{@render plot('chain')}</div>
			</div>
			<div class="row second">
				<div class="paper">
					<h3>{WHO.direct}<small><i></i>{seen + 1}번째 답</small></h3>
					<Tokens label="모델이 적은 답" items={runs.direct[seen].filter((id) => id !== EOS).map((id) => ({ text: VOCAB[id], tone: 'model' as const, w: 0.16 }))} />
					<p class="note">계산 {steps}번을 적지 않고 한 번에 끝냅니다.</p>
				</div>
				<div class="poll">{@render plot('direct')}</div>
			</div>
		{:else}
			<p class="wait" role="status">{fail ? '모델 파일을 받지 못해 다른 문제를 낼 수 없습니다. 연결을 확인하고 이 쪽을 새로 고쳐 주세요.' : '모델을 받는 중입니다.'}</p>
		{/if}
	{/snippet}

	{#snippet controls()}
		<Player {run} play={n >= MOST ? '처음부터 뽑기' : '이어 뽑기'} step="한 번 더" reset="한 번만" always />
		<div class="wide"><Slider label="뽑는 횟수" bind:value={n} min={1} max={MOST} f={(v) => `${v}번`} onchange={() => set({})} /></div>
		<Toggle label="상관없는 숫자 끼우기" checked={trap} onchange={(v) => set({ trap: v })} />
	{/snippet}

	{#snippet now()}
		{#if !got || !poll}
			<p>{fail ? '모델을 받지 못했습니다.' : '모델을 받고 있습니다.'}</p>
		{:else if fixed}
			<p>{NTH[lines.findIndex((l) => l.includes(fix!.at))]}째 줄의 {josa(value(base[fix!.at])!, '을')} <b class="num">{fix!.v}</b>{tail(fix!.v, '으로')} 고쳐 적었습니다. 그 뒤는 모델이 다시 썼습니다.</p>
			<p>{work.answer === null ? '이번에는 답을 적지 못했습니다.' : work.answer === p.answer ? `그래도 답은 ${josa(p.answer, '으로')} 맞았습니다.` : `답은 ${josa(work.answer, '이')} 되었습니다. 맞는 답은 ${p.answer}입니다.`}</p>
		{:else}
			{#if n === 1}<p>한 번씩 뽑았습니다. 풀이를 적는 모델의 답은 {verdict(got.chain[0].answer)}, 답만 적는 모델의 답은 {verdict(got.direct[0].answer)}입니다.</p>
			{:else}
				<p>{n}번씩 뽑아 투표하면 풀이를 적는 모델은 <b class="num">{verdict(poll.chain[0][0])}</b>, 답만 적는 모델은 <b class="num">{verdict(poll.direct[0][0])}</b>{poll.direct[0][0] === null ? '을' : tail(poll.direct[0][0], '을')} 고릅니다.{#if [poll.chain, poll.direct].some((v) => v[1]?.[1] === v[0][1])}{' '}표가 같으면 먼저 나온 답을 고릅니다.{/if}</p>
				{const ok = $derived(right('chain')), ways = $derived(new Set(got.chain.slice(0, n).filter((w) => slip(p, w.steps) < 0).map((w) => JSON.stringify(w.steps))).size)}
				<p>{#if astray}풀이를 적는 모델이 {astray}{/if} {#if ok > 1}맞은 {ok}번은 {ways > 1 ? `푼 길이 ${ways}가지인데도 답은 하나입니다` : '푼 길도 같습니다'}.{/if}</p>
			{/if}
			{#if work.answer !== p.answer}
				<p>펼친 {seen + 1}번째 풀이는 {#if bad >= 0 && work.steps[bad]}{NTH[bad]}째 줄에서 틀렸습니다. {miscount(work.steps[bad]) ? `${line(work.steps[bad])}의 답을 ${josa(work.steps[bad].c, '으로')} 적었습니다.` : `${josa(line(work.steps[bad]), '은')} 문제와 맞지 않는 셈입니다.`}{:else if bad >= 0}계산을 다 하지 않고 답을 적었습니다.{:else}풀이는 맞았는데 답을 잘못 옮겼습니다.{/if}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델은 한 조각을 쓸 때마다 앞에 적힌 글을 모두 다시 읽습니다. 그래서 중간 계산을 적어 두면 다음 줄에서 그 수를 그대로 가져다 쓸 수 있습니다. 답만 적는 모델은 모든 계산을 한 번에 끝내야 해서, 맞는 답 둘레를 어림하는 데 그칩니다. 풀이를 먼저 적게 하는 이 방법을 <b>사고의 사슬</b>이라고 부릅니다.</p>
		<p>풀이를 적어도 한 줄이 틀리면 대개 답까지 틀립니다. 그래서 같은 문제를 여러 번 풀게 하고 가장 많이 나온 답을 고릅니다. 맞는 풀이는 푸는 길이 달라도 한 답에 닿고, 틀린 풀이는 저마다 다른 줄에서 틀려 답이 흩어지기 때문입니다. 이렇게 고르는 방법이 <b>자기 일관성</b>입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{고른 답}=\operatorname*{arg\,max}_{a}\,\bigl(\text{답이 }a\text{인 풀이의 수}\bigr)=\model{\live{a}{36}}`} live={{ a: String(poll?.chain[0]?.[0] ?? '–') }} say="고른 답은 풀이의 수를 가장 크게 하는 에이">
			arg max는 괄호 안을 가장 크게 하는 a를 고르라는 뜻입니다. 지금은 {josa(poll?.chain[0]?.[0] ?? '–', '이')} {poll?.chain[0]?.[1] ?? '–'}표로 가장 많습니다.
		</Formula>
		<Formula html={tex`q^{\,k}=\live{q}{0.90}^{\,\live{k}{4}}=\model{\live{r}{0.66}}`} live={{ q: fmt(q, 2), k: steps, r: fmt(q ** steps, 2) }} say="큐를 케이 번 곱한 값">
			q는 지금까지 뽑은 풀이에서 한 줄을 맞게 적은 비율, k는 계산을 하는 횟수입니다. 모든 줄이 맞아야 답이 맞는다고 보면, 한 번에 맞힐 확률은 계산이 늘수록 작아집니다. 실제로는 {n}번 가운데 {got ? right('chain') : '–'}번 맞았습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="뽑는 횟수에 따라 투표로 맞힌 문제의 비율" series={[{ name: '풀이 적기', tone: 'model', data: rate('chain') }, { name: '풀이 적기, 상관없는 숫자가 끼었을 때', tone: 'err', dash: true, data: rate('trap') }, { name: '답만 적기', tone: 'ink2', data: rate('direct') }]} x={[1, MOST]} y={[0, 100]} height={240} xlabel="뽑는 횟수" ylabel="계산을 {steps}번 하는 문제에서 투표로 맞힌 비율 (%)" fx={(v) => fmt(v, 0)} fy={(v) => fmt(v, 0)} vline={{ at: n, text: `지금 ${n}번` }} />
		<Chart label="계산을 하는 횟수에 따라 투표로 맞힌 문제의 비율" series={(['chain', 'direct'] as const).map((k) => ({ name: k === 'chain' ? '풀이 적기' : '답만 적기', tone: k === 'chain' ? ('model' as const) : ('ink2' as const), data: RATES[k].map((v, i) => [i + 1, v[n - 1]] as const) }))} x={[1, 5]} y={[0, 100]} height={200} xlabel="문제마다 계산을 하는 횟수" ylabel="{n}번 뽑아 투표로 맞힌 비율 (%)" fx={(v) => (Number.isInteger(v) ? fmt(v, 0) : '')} fy={(v) => fmt(v, 0)} vline={{ at: steps, text: `지금 문제` }} />
	{/snippet}

	{#snippet limit()}
		<p>많이 뽑기만 한다고 맞지는 않습니다. 모델이 같은 실수를 되풀이하는 문제에서는 표를 늘릴수록 틀린 답이 더 확실하게 이깁니다. 뽑는 횟수만큼 계산도 더 듭니다.</p>
		<p>여기 나온 두 모델은 이런 계산 문제만 배운 아주 작은 모델이고, 실수가 보이도록 일부러 짧게 배우게 했습니다. 상관없는 숫자가 든 문장은 배운 적이 없습니다. 큰 언어 모델도 이런 문장에 흔들립니다. 2023년 구글이 함께한 연구에서 초등학교 수학 문제에 상관없는 문장을 하나씩 끼웠더니 맞힌 비율이 크게 떨어졌습니다.</p>
		<p>큰 언어 모델은 풀이가 담긴 예시를 몇 개 보여 주거나 차근차근 풀라고 시키면 풀이를 적습니다. 적힌 풀이가 모델이 답을 정한 진짜 까닭이라는 보장은 없습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2022년 1월 구글의 제이슨 웨이 연구팀이 풀이 과정을 담은 예시를 보여 주는 방법을 발표했습니다. 언어 모델이 수학 문장제처럼 여러 단계를 거치는 문제를 더 잘 풀게 하려는 것이었습니다. 같은 해 3월 쉐즈 왕 연구팀은 풀이를 여러 번 뽑아 가장 많이 나온 답을 고르는 자기 일관성을 내놓았습니다.</p>
	{/snippet}
</Sim>

{#snippet plot(m: Who)}
	{const H = $derived(ROOM[m]), list = $derived(cols(m)), lead = $derived(poll![m].find((v) => v[0] !== null)), up = $derived((lead?.[1] ?? 0) * tall), lx = $derived(lead ? Math.min(W - 34, Math.max(34, sx(lead[0]!))) : 0), ly = $derived(H - 28 - up)}
	<svg role="img" aria-label="{WHO[m]}이 {n}번 적은 답. {poll![m].slice(0, 4).map(([a, c]) => `${a ?? '답 없음'} ${c}표`).join(', ')}" width={W} height={H} viewBox="0 0 {W} {H}">
		<line class="truth" x1={sx(p.answer)} x2={sx(p.answer)} y1="4" y2={H - 20} />
		{#if lead}<rect class="back" x={lx - 34} y={ly - 14} width="68" height="18" />{/if}
		{#each list as c, i (c.a)}
			{#snippet bars()}{#each c.ks as k, j (k)}<rect class={['vote', { now: k === seen }]} x={sx(c.a) - wide / 2} y={H - 21 - (j + 1) * tall} width={wide} height={tall - 1} />{/each}{/snippet}
			{#if m === 'chain'}
				<g class={['col', { ok: c.a === p.answer }]} role="button" data-a={c.a} tabindex={c.a === focus || (!list.some((x) => x.a === focus) && !i) ? 0 : -1} aria-label="답 {c.a}, {c.ks.length}표. 이 답을 낸 풀이 펼치기" onclick={() => open(c.ks)} onkeydown={(e) => key(e, i, list)} {@attach openSvg}>
					<rect class="hit" x={sx(c.a) - unit / 2} y="0" width={unit} height={H - 20} />{@render bars()}
				</g>
			{:else}<g class={['col', { ok: c.a === p.answer }]}>{@render bars()}</g>{/if}
		{/each}
		<line class="floor" x1="0" x2={W} y1={H - 20.5} y2={H - 20.5} />
		{#each ticks as t (t)}<text class="tick" x={sx(t)} y={H - 5} text-anchor="middle">{t}</text>{/each}
		{#if lead}<text class={['lead', { ok: lead[0] === p.answer }]} x={lx} y={ly} text-anchor="middle">{josa(lead[0]!, '이')} {lead[1]}표</text>{/if}
	</svg>
{/snippet}

<style>
	.top { display: flex; align-items: center; gap: 12px; }
	.top > span { font-size: 15px; font-weight: 600; white-space: nowrap; }
	.top i { font-style: normal; }
	.top :global(> :last-child) { margin-left: auto; }
	.ask { margin: 12px 0 14px; font-size: 17px; line-height: 1.6; word-break: keep-all; }
	.ask .odd { text-decoration: underline 2px var(--hand); text-underline-offset: 5px; }
	.ask span:nth-last-child(2) { margin-right: 6px; }
	.ask .truth { white-space: nowrap; color: var(--good-ink); }
	.row { display: grid; grid-template-columns: 308px minmax(0, 1fr); gap: 0 28px; }
	.second { margin-top: 8px; padding-top: 12px; border-top: 1px solid var(--rule); }
	h3 { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 8px; font-size: 15px; font-weight: 700; line-height: 1.4; }
	h3 small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	h3 i { display: inline-block; width: 12px; height: 7px; margin-right: 6px; border: 2px solid var(--ink); vertical-align: 0.08em; }
	.lines { overflow: clip; overflow-clip-margin: 3px; display: grid; grid-template-rows: repeat(5, 34px); align-content: start; gap: 4px 16px; height: 186px; margin: 0; padding: 0; list-style: none; }
	.lines.two { grid-auto-flow: column; grid-auto-columns: max-content; }
	.lines li { display: flex; align-items: center; gap: 2px; }
	.lines button, .lines span { display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; padding: 0 5px; font: inherit; font-size: 16px; font-variant-numeric: tabular-nums; color: var(--ink); animation: pop 0.18s ease-out backwards; }
	.lines span { min-width: 16px; padding: 0 1px; color: var(--ink2); }
	.lines button, .lines span.n { border: 1px solid color-mix(in srgb, var(--model) 40%, var(--paper)); border-radius: 3px; background: var(--model-wash); }
	.lines button { cursor: pointer; }
	.lines button:hover { border-color: var(--hand); }
	.lines .slip { border-color: var(--err); background: var(--err-wash); font-weight: 700; }
	.lines .moved { border-color: var(--hand); background: var(--hand-wash); }
	.lines .sel { border-color: var(--hand); background: color-mix(in srgb, var(--hand) 26%, var(--paper)); outline: 2px solid var(--hand); outline-offset: -1px; font-weight: 700; }
	.lines .end span:first-child { min-width: 34px; font-weight: 700; color: var(--ink); }
	.lines .end .n { min-width: 34px; border-color: var(--err); background: var(--err-wash); font-weight: 700; color: var(--ink); }
	.lines .end.ok .n { border-color: var(--good); background: var(--good-wash); }
	.lines em { animation: pop 0.18s ease-out backwards; margin-left: 10px; font-size: 14px; font-style: normal; color: var(--err-ink); white-space: nowrap; }
	.lines em.ok { color: var(--good-ink); }
	.lines .still { animation: none; }
	@keyframes pop { from { opacity: 0; transform: translateY(3px); } }
	.fix { display: flex; align-items: center; gap: 8px; height: 40px; margin-top: 2px; font-size: 14px; color: var(--ink2); }
	.fix > button { width: 36px; height: 36px; border: 1px solid var(--hand); border-radius: 3px; background: var(--paper); font: inherit; font-size: 18px; color: var(--ink); cursor: pointer; }
	.fix b { min-width: 24px; text-align: center; font-size: 16px; color: var(--ink); }
	.poll { min-width: 0; }
	.poll p, .note { margin: 0 0 4px; font-size: 14px; line-height: 1.45; color: var(--ink2); }
	.note { margin-top: 8px; }
	svg { display: block; overflow: visible; }
	line.truth { stroke: var(--good); stroke-width: 1.5px; stroke-dasharray: 4 4; }
	.floor { stroke: var(--ink3); }
	.back { fill: var(--paper); }
	.tick { font-size: 13px; fill: var(--ink2); }
	.vote { fill: var(--err); animation: drop 0.22s ease-out backwards; }
	.ok .vote { fill: var(--good); }
	.vote.now { stroke: var(--ink); stroke-width: 2px; paint-order: stroke; }
	@keyframes drop { from { transform: translateY(-16px); opacity: 0; } }
	.col { cursor: pointer; outline: none; }
	.second .col { cursor: default; }
	.hit { fill: transparent; }
	.col:hover .hit { fill: color-mix(in srgb, var(--hand) 8%, transparent); }
	.col:focus-visible .hit { stroke: var(--hand); stroke-width: 2px; }
	.lead { font-size: 15px; font-weight: 700; fill: var(--err-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.lead.ok { fill: var(--good-ink); }
	.wait { display: grid; place-items: center; height: 380px; margin: 0; color: var(--ink2); }
	.wide { flex: 1 1 200px; min-width: 0; max-width: 320px; }
	.wide :global(> *) { width: 100%; }
	@media (max-width: 640px) {
		.ask { margin: 8px 0 10px; font-size: 16px; }
		h3 { margin-bottom: 2px; }
		.top i { display: none; }
		.top { gap: 8px; }
		/* 좁은 화면에서는 쌓인 표를 먼저 보이고 펼친 풀이를 그 아래에 둔다 */
		.row { grid-template-columns: minmax(0, 1fr); gap: 4px; }
		.paper { display: contents; }
		.poll { order: 1; display: flex; flex-direction: column; }
		.poll p { order: 1; margin: 2px 0 6px; }
		.paper > :global(:not(h3)) { order: 2; }
		.wide { flex-basis: 100%; }
	}
</style>
