<script lang="ts">
	import { Sim, Slider, Toggle, Btn, Formula, Runner, tex, fmt, pct, josa } from '#kit';
	import Belief from '../../worlds/belief/Belief.svelte';
	import { sure } from '../../worlds/belief/sure';
	import Pushes from './Pushes.svelte';
	import { read, tally, together } from './algo';
	import { TEXTS, WORDS } from './texts';

	const T = tally(TEXTS, WORDS.length), FULL = 6, SIZE = WORDS.length;
	const key = (...w: string[]) => w.map((x) => (WORDS as readonly string[]).indexOf(x));

	let picked = $state.raw<readonly number[]>(key('무료', '쿠폰', '엄마'));
	let prior = $state(40), plus = $state(true);
	let queue: number[] = [];
	/* 해 보기에서 낱말을 하나씩 차례로 넣는다 */
	const run = new Runner({
		rate: 1.6,
		step() { const k = queue.shift(); if (k === undefined) return false; picked = [...picked, k]; return queue.length > 0; },
		reset() { picked = []; prior = 40; plus = true; }
	});
	function put(words: string[], more = true) { run.reset(); plus = more; queue = key(...words); run.play(); }
	function toggle(k: number) { run.pause(); picked = picked.includes(k) ? picked.filter((v) => v !== k) : [...picked, k]; }

	const steps = $derived(read(T, picked, prior / 100, plus ? 1 : 0));
	const rows = $derived(steps.map((s) => ({ ...s, name: WORDS[s.k], spam: T.spam[s.k], plain: T.plain[s.k] })));
	const last = $derived(rows.at(-1));
	const p = $derived(last ? last.after : prior / 100);
	const direct = $derived(together(TEXTS, picked));
	const seen = $derived(last ? TEXTS.filter((t) => t.word.includes(last.k)) : []);
	/** 낱말 뒤에 붙을 조사만 */
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const start = $derived(fmt(prior / (100 - prior), 2));
	const odds = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? fmt(v, 1) : v >= 0.01 || v === 0 ? fmt(v, 2) : fmt(v, 4));
</script>

<Sim
	legend={[{ tone: 'model', text: '지금까지의 믿음' }, { tone: 'c2', text: '스팸 쪽으로 미는 증거', mark: 'square' }, { tone: 'c1', text: '보통 쪽으로 미는 증거', mark: 'square' }, { tone: 'rule2', text: '옅은 막대는 마지막 낱말을 넣기 전', mark: 'square' }]}
	predict={{
		ask: '‘당첨’이 든 문자는 스팸일 확률이 73%로 나옵니다. ‘당첨’과 늘 함께 나오는 ‘축하’, ‘경품’까지 넣으면 어떻게 될까요?',
		options: ['새로 알게 된 것이 없으니 73% 그대로다', '98%까지 오른다', '73%보다 조금 내려간다'],
		answer: 1,
		because: '사람이 보면 셋은 단서 하나나 마찬가지입니다. 이 방법은 낱말끼리 상관없다고 치므로 같은 단서를 세 번 곱합니다.',
		check: '해 보기에서 ‘늘 붙어 다니는 세 낱말’을 눌러 보세요.'
	}}
	change={{ from: 'bayes', text: '후보가 스팸과 보통 둘뿐이고, 증거의 종류마다 곱할 배수를 예전 문자에서 세어 둡니다.' }}
	tries={[
		{ title: '스팸 낱말만 모으기', look: '‘무료’ 하나로는 40%가 73%로 오를 뿐입니다. 다섯 낱말을 차례로 곱하면 99.9%를 넘습니다.', run: () => put(['무료', '쿠폰', '링크', '할인', '대출']) },
		{ title: '늘 붙어 다니는 세 낱말', look: '‘축하’, ‘경품’, ‘당첨’은 문자 60통에서 언제나 함께 나왔습니다. 단서는 하나인 셈인데 세 번 곱해 98%가 됩니다. 셋이 모두 든 문자를 직접 세면 86%입니다.', run: () => put(['당첨', '경품', '축하']) },
		{ title: '다정한 낱말 섞기', look: '스팸 낱말 셋으로 99%까지 갔다가 ‘엄마’, ‘숙제’, ‘내일’을 섞자 34%로 내려옵니다. 보내는 사람이 낱말을 골라 넣으면 이 방법은 쉽게 속습니다.', run: () => put(['무료', '쿠폰', '링크', '엄마', '숙제', '내일']) },
		{ title: '한 번씩 더 세지 않기', look: '‘대출’은 보통 문자에서 한 번도 못 본 낱말이라, 하나만 넣어도 곧바로 100%가 됩니다. 스팸에서 한 번도 못 본 ‘숙제’까지 넣으면 양쪽 다 0이 되어 답이 없습니다.', run: () => put(['대출', '숙제'], false) }
	]}
	data="문자 60통은 이 쪽을 위해 지어낸 것입니다. 실제로 받은 문자가 아닙니다. 스팸 24통, 보통 문자 36통입니다."
>
	{#snippet intro()}
		<p>예전 문자 60통에서 낱말마다 스팸과 보통 문자에 몇 번 나왔는지 세어 두었습니다. 낱말을 눌러 새 문자를 만들면, 그 문자가 스팸일 확률을 계산합니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="ask">낱말을 눌러 새 문자를 만드세요 <span>낱말 밑의 막대는 보통 문자(왼쪽)와 스팸(오른쪽)에 나온 횟수</span></p>
		<div class="words" role="group" aria-label="새 문자에 넣을 낱말">
			{#each WORDS as word, k (word)}
				{const on = $derived(picked.includes(k))}
				<button type="button" class={{ on }} aria-pressed={on} aria-label="{word}, 스팸 {T.spam[k]}번, 보통 문자 {T.plain[k]}번" disabled={!on && picked.length >= FULL} onclick={() => toggle(k)}>
					{word}<span class="counts" aria-hidden="true"><i class="plain" style:width="{T.plain[k] * 5}%"></i><i class="spam" style:width="{T.spam[k] * 5}%"></i></span>
				</button>
			{/each}
		</div>
		<Pushes prior={prior / 100} {rows} slots={FULL} />
		<div class="answer">
			<Belief title="고른 낱말이 모두 든 문자가 스팸일 확률" nameWidth="7.4em" rows={[
				Number.isNaN(p) ? { name: '낱말마다 곱하면', p: null, note: '0을 0으로 나눌 수 없어 답이 없음' } : { name: '낱말마다 곱하면', p, was: last?.before },
				direct.all && last ? { name: '직접 세면', p: direct.spam / direct.all, tone: 'ink3', note: `문자 ${direct.all}통 가운데 스팸 ${direct.spam}통` } : { name: '직접 세면', p: null, note: last ? '모두 든 문자가 한 통도 없어 셀 수 없음' : '낱말을 고르면 그 낱말이 든 문자를 셈' }
			]} />
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="처음 믿음 (스팸이 오는 비율)" bind:value={prior} min={5} max={95} step={5} f={(v) => v + '%'} ends={['드물다', '거의 스팸']} />
		<Toggle label="낱말마다 한 번씩 더 세기" bind:checked={plus} />
		<Btn onclick={() => { run.pause(); picked = []; }} disabled={!picked.length}>낱말 모두 빼기</Btn>
	{/snippet}

	{#snippet now()}
		{#if !last}
			<p>아직 낱말을 고르지 않아 처음 믿음 <b class="num">{prior}%</b>에 머물러 있습니다. {#if prior === 40}문자 60통 가운데 24통이 스팸이라 40%에서 시작합니다.{/if}</p>
			<p>위에서 낱말 하나를 눌러 믿음이 어느 쪽으로 밀리는지 보세요.</p>
		{:else if Number.isNaN(p)}
			<p>스팸 쪽 곱도 0, 보통 쪽 곱도 0이 되었습니다. 어느 쪽이 더 그럴듯한지 견줄 수 없어 답이 없습니다.</p>
			<p>‘낱말마다 한 번씩 더 세기’를 켜면 0이 사라지고 답이 다시 나옵니다.</p>
		{:else if p === 0 || p === 1}
			<p>한쪽에서 한 번도 못 본 낱말이 있어 0을 곱했습니다. 낱말 하나 때문에 확률이 <b class="num">{sure(p)}</b>&NoBreak;가 되고, 양쪽에서 다 본 낱말은 더 넣어도 이 답을 움직이지 못합니다.</p>
		{:else}
			<p>‘{last.name}’{jo(last.name, '은')} {#if !last.spam}스팸에는 한 번도 없고 보통 문자에만 {last.plain}번{:else if !last.plain}보통 문자에는 한 번도 없고 스팸에만 {last.spam}번{:else}스팸에 {last.spam}번, 보통 문자에 {last.plain}번{/if} 나왔습니다. {#if Math.abs(Math.log(last.times)) < 0.2}양쪽에 비슷하게 나와 믿음을 거의 밀지 못합니다.{:else}믿음을 {last.times > 1 ? '스팸' : '보통'} 쪽으로 <b class="num">{fmt(last.times > 1 ? last.times : 1 / last.times, 1)}배</b> 밉니다.{/if} 스팸일 확률은 {sure(last.before)}&NoBreak;에서 <b class="num">{sure(p)}</b>&NoBreak;가 되었습니다.</p>
			{#if rows.length > 1}
				<p>{#if !direct.all}고른 낱말 {rows.length}개가 모두 든 문자는 한 통도 없습니다. 직접 세어서는 답을 낼 수 없지만, 낱말마다 따로 곱하면 답이 나옵니다.{:else if prior !== 40}고른 낱말 {rows.length}개가 모두 든 문자는 {direct.all}통입니다. 직접 센 {pct(direct.spam / direct.all)}&NoBreak;는 스팸이 40%인 이 60통에서 나온 값이라 처음 믿음을 바꾸어도 그대로입니다.{:else if direct.all >= 5 && p - direct.spam / direct.all > 0.05}고른 낱말 {rows.length}개가 모두 든 문자를 직접 세면 {direct.all}통 가운데 {direct.spam}통, {pct(direct.spam / direct.all)}&NoBreak;가 스팸입니다. 곱한 답은 그보다 한쪽으로 더 쏠렸습니다.{:else}고른 낱말 {rows.length}개가 모두 든 문자는 60통 가운데 {direct.all}통뿐입니다. 이렇게 적으면 직접 센 비율은 한 통만 달라져도 크게 흔들립니다.{/if}</p>
			{:else if prior === 40 && direct.all && Math.abs(p - direct.spam / direct.all) >= 0.05}
				<p>이 낱말이 든 문자 {direct.all}통을 직접 세면 {pct(direct.spam / direct.all)}&NoBreak;가 스팸입니다. 낱말이 하나인데도 답이 다른 것은 {plus ? '낱말마다 한 번씩 더 세고, ' : ''}문자 수가 아니라 낱말 수로 나누기 때문입니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>스팸에 더 자주 나온 낱말은 믿음을 오른쪽으로, 보통 문자에 더 자주 나온 낱말은 왼쪽으로 밉니다. 두 곳에 나온 빈도의 비가 <b>곱하는 배수</b>입니다. 처음 믿음에서 시작해 낱말마다 자기 배수를 한 번씩 곱합니다. 눈금도 배수에 맞춰 두어, 배수가 같으면 어디서 시작하든 같은 길이를 밉니다.</p>
		<p>고른 낱말이 모두 든 문자를 직접 세려고 하면, 낱말이 늘수록 그런 문자가 금세 사라집니다. 낱말 {SIZE}개는 넣고 빼는 조합만 {Math.floor(2 ** SIZE / 1e4).toLocaleString('en-US')}만 가지가 넘습니다. 스팸은 스팸끼리, 보통 문자는 보통 문자끼리 놓고 볼 때 낱말들이 서로 <b>상관없이</b> 나온다고 치면, 낱말마다 두 곳에서 모두 {2 * SIZE}번만 세면 됩니다.</p>
		<p>한쪽에서 한 번도 못 본 낱말은 0을 곱하게 됩니다. 그래서 모든 낱말을 한 번씩 더 본 셈 칩니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\frac{\text{스팸}}{\text{보통}}=\frac{P(\text{스팸})}{P(\text{보통})}\times\prod_{i}\frac{P(w_i\mid\text{스팸})}{P(w_i\mid\text{보통})}`} say="스팸일 믿음과 보통일 믿음의 비는, 처음의 비에 낱말마다 스팸에서 나올 확률과 보통 문자에서 나올 확률의 비를 모두 곱한 값">
			왼쪽은 스팸일 믿음을 보통일 믿음으로 나눈 비입니다. w는 고른 낱말이고, 기호 ∏는 낱말마다 뒤의 분수를 모두 곱하라는 뜻입니다. 분수 하나가 그림의 화살표 하나입니다.
		</Formula>
		{#if last && Number.isFinite(p)}
			<Formula html={tex`\live{o}{0.67}\times\live{f}{4.10\times4.69}=\live{r}{12.8}`} live={{ o: start, f: rows.map((r) => (Number.isFinite(r.times) ? odds(r.times) : '∞')).join(' × '), r: Number.isFinite(last.odds) ? odds(last.odds) : '∞' }} say="처음의 비에 지금 고른 낱말의 배수를 모두 곱한 값">
				지금 고른 낱말을 넣은 식입니다. 처음의 비 {start}{jo(start, '은')} {prior}% ÷ {100 - prior}%입니다. {#if Number.isFinite(last.odds)}곱한 비를 확률로 바꾸면 {odds(last.odds)} ÷ (1 + {odds(last.odds)}), 곧 <span class="k-model">{sure(p)}</span>입니다.{:else}보통 쪽이 0이 되어 비를 숫자로 쓸 수 없습니다.{/if}
			</Formula>
			<Formula html={tex`\frac{(\live{s}{7}+\hand{\live{a}{1}})\div(\live{S}{75}+\hand{\live{v}{24}})}{(\live{h}{1}+\hand{\live{a}{1}})\div(\live{H}{92}+\hand{\live{v}{24}})}=\live{t}{4.69}`} live={{ s: last.spam, h: last.plain, S: T.nSpam, H: T.nPlain, a: plus ? 1 : 0, v: plus ? SIZE : 0, t: Number.isFinite(last.times) ? odds(last.times) : '∞' }} say="낱말의 배수는, 스팸에서 그 낱말이 차지하는 몫을 보통 문자에서 차지하는 몫으로 나눈 값">
				‘{last.name}’의 배수입니다. 스팸에서 센 낱말은 {T.nSpam}개, 보통 문자에서 센 낱말은 {T.nPlain}개입니다. <span class="k-hand">주황 숫자</span>는 한 번씩 더 센 몫입니다.{last.times > 0 && last.times < 1 ? ` 1보다 작은 배수는 뒤집어서, 그림에는 ÷${fmt(1 / last.times, 1)}처럼 적었습니다.` : ''}
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		{#if last}
			<p class="title">‘{last.name}’{jo(last.name, '이')} 든 문자 {seen.length}통</p>
			<ul class="mails">
				{#each seen as t (t)}<li><span class={['side', t.spam ? 'spam' : 'plain']}>{t.spam ? '스팸' : '보통'}</span><span>{#each t.parts as part, i (i)}{#if picked.includes(t.word[i])}<mark>{part}</mark>{:else}{part}{/if}{' '}{/each}</span></li>{/each}
			</ul>
		{:else}
			<p class="title">낱말을 고르면 그 낱말이 든 문자가 여기에 나옵니다</p>
		{/if}
	{/snippet}

	{#snippet limit()}
		<p>99.9%라고 나와도 천 번에 한 번만 틀린다는 뜻으로 읽을 수 없습니다. 함께 다니는 낱말을 따로따로 곱해서 숫자가 한쪽으로 쏠립니다. 어느 쪽이 더 그럴듯한지 고르는 데에는 쓸 만하지만, 얼마나 확실한지는 다른 방법으로 확인해야 합니다.</p>
		<p>낱말의 차례와 뜻도 보지 않습니다. ‘무료가 아닙니다’라고 써도 ‘무료’로 셉니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1961년 미국의 매런이 문서를 주제에 따라 자동으로 나누는 실험을 발표했습니다. 문서에 나온 실마리 낱말을 보고 베이즈의 식으로 알맞은 주제를 골랐습니다. 같은 제목의 보고서는 한 해 앞서 1960년에 랜드 연구소에서 나왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { margin: 0 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.ask span { margin-left: 6px; font-size: 14px; font-weight: 400; color: var(--ink2); }
	.words { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 6px; }
	.words button { display: grid; place-items: center; gap: 4px; min-height: 46px; padding: 6px 0 7px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 550; line-height: 1.3; cursor: pointer; }
	.words button:hover:not(:disabled) { border-color: var(--hand); }
	.words button:disabled { color: var(--ink3); border-color: var(--rule); cursor: default; }
	.words .on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); color: var(--hand-ink); }
	.counts { position: relative; width: calc(100% - 12px); height: 5px; }
	.counts::after { content: ''; position: absolute; left: 50%; top: -1px; bottom: -1px; width: 1px; margin-left: -0.5px; background: var(--ink3); }
	.counts i { position: absolute; top: 0; bottom: 0; }
	.counts .plain { right: 50%; background: var(--c1); }
	.counts .spam { left: 50%; background: var(--c2); }
	.answer { min-height: 118px; }
	.title { margin: 0 0 8px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	.mails { list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.5; }
	.mails li { display: grid; grid-template-columns: 3em 1fr; gap: 8px; padding: 5px 0; border-top: 1px solid var(--rule); }
	.side { align-self: start; font-size: 13px; font-weight: 600; line-height: 1.7; padding-left: 7px; border-left: 4px solid; }
	.side.spam { border-color: var(--c2); }
	.side.plain { border-color: var(--c1); }
	mark { background: var(--hand-wash); color: var(--hand-ink); font-weight: 600; padding: 0 2px; }
	@media (max-width: 640px) {
		.words { grid-template-columns: repeat(6, minmax(0, 1fr)); }
		.ask span { display: block; margin: 2px 0 0; }
	}
</style>
