<script lang="ts">
	import { Sim, Bars, Slider, Choice, Btn, Formula, Runner, tex, fmt, int, pct, josa } from '#kit';
	import { sure } from '../../worlds/belief/sure';
	import Map from './Map.svelte';
	import Count from './Count.svelte';
	import { ask, cases, fits, parts, type Facts, type Net } from './algo';
	import { STORIES } from './stories';

	type Key = keyof typeof STORIES;
	const blank = (k: Key): Facts => STORIES[k].spots.map(() => null);
	const FIRST: Record<Key, string> = { grass: '1-0', cough: '2-1' };

	let key = $state<Key>('grass');
	let nets = $state.raw<Record<Key, Net>>({ grass: STORIES.grass.net, cough: STORIES.cough.net });
	let facts = $state.raw<Facts>(STORIES.grass.start);
	let before = $state.raw<Facts>(blank('grass')); // 바로 앞에 알던 것
	let pick = $state(FIRST.grass); // 고칠 규칙: 마디 번호-칸 번호

	const story = $derived(STORIES[key]), net = $derived(nets[key]);
	const [node, spot] = $derived(pick.split('-').map(Number));
	const all = $derived(cases(net, story.order));
	const answer = $derived(ask(all, facts)), past = $derived(ask(all, before));
	const changed = $derived(net !== story.net);
	const one = $derived(net[node]?.yes[spot] ?? 0);

	function know(next: Facts) { before = facts; facts = next; }
	function set(i: number, v: 0 | 1) { run.pause(); know(facts.map((f, j) => (j === i ? (f === v ? null : v) : f))); }
	function open_(k: Key) { run.pause(); key = k; facts = STORIES[k].start; before = blank(k); pick = FIRST[k]; }
	function rule(v: number) { nets = { ...nets, [key]: net.map((r, i) => (i === node ? { ...r, yes: r.yes.map((y, c) => (c === spot ? v : y)) } : r)) }; }
	function restore() { nets = { ...nets, [key]: story.net }; }

	/* 해 보기에서 아는 사실을 하나씩 차례로 넣는다 */
	let queue: Facts[] = [];
	const run = new Runner({ rate: 0.8, step() { const f = queue.shift(); if (!f) return false; know(f); return queue.length > 0; }, reset() {} });
	function play(k: Key, list: Facts[]) { run.reset(); key = k; nets = { ...nets, [k]: STORIES[k].net }; pick = FIRST[k]; facts = blank(k); before = facts; queue = list; run.step(); if (queue.length) run.play(); }

	const NAMES = $derived(story.spots.flatMap((s, i) => s.when.map((w, c) => ({ value: `${i}-${c}`, label: s.when.length > 1 ? `${w} ${s.rule}` : s.rule }))));
	const known = $derived(story.spots.flatMap((s, i) => (facts[i] === null ? [] : [facts[i] ? s.title : no(s.title)])));
	/** ‘비가 왔다’ → ‘비가 오지 않았다’ */
	function no(t: string) { return ({ '하늘이 흐렸다': '하늘이 맑았다', '물을 뿌렸다': '물을 뿌리지 않았다', '비가 왔다': '비가 오지 않았다', '잔디가 젖었다': '잔디가 젖지 않았다', '감기에 걸렸다': '감기에 걸리지 않았다', '알레르기가 있다': '알레르기가 없다', '기침을 한다': '기침을 하지 않는다' } as Record<string, string>)[t]; }

	const w = $derived(story.want), p = $derived(answer.p ? answer.p[w] : null), was = $derived(past.p ? past.p[w] : null);
	/** 다른 까닭이 밝혀져 의심이 줄어든 참인지 */
	const away = $derived(facts[story.seen] === 1 && facts[story.other] === 1 && before[story.other] === null && p !== null && was !== null && p < was - 0.01);
	const days = (v: number) => int(v * 1000) + story.unit;
	/* 가장 흔한 남은 경우를 식의 보기로 쓴다 */
	const big = $derived(all.filter((c) => fits(c.v, facts)).reduce((a, b) => (b.p > a.p ? b : a), all.find((c) => fits(c.v, facts))!));
	const by = $derived([
		{ label: '아무것도 모를 때', f: blank(key) },
		{ label: key === 'grass' ? '물을 뿌린 것만 알 때' : '알레르기가 있는 것만 알 때', f: withFact([[story.other, 1]]) },
		{ label: key === 'grass' ? '잔디가 젖은 것만 알 때' : '기침하는 것만 알 때', f: withFact([[story.seen, 1]]) },
		{ label: key === 'grass' ? '젖었고, 물도 뿌렸을 때' : '기침하고, 알레르기도 있을 때', f: withFact([[story.seen, 1], [story.other, 1]]) },
		{ label: key === 'grass' ? '젖었고, 물은 안 뿌렸을 때' : '기침하고, 알레르기는 없을 때', f: withFact([[story.seen, 1], [story.other, 0]]) }
	].flatMap((b) => { const a = ask(all, b.f).p; return a ? [{ label: b.label, value: a[story.want] }] : []; })); // 일어날 수 없는 일은 답이 없으니 뺀다
	function withFact(list: [number, 0 | 1][]): Facts { return story.spots.map((_, i) => list.find((l) => l[0] === i)?.[1] ?? null); }
</script>

<Sim
	legend={[{ tone: 'hand', text: '내가 아는 사실', mark: 'square' }, { tone: 'model', text: '계산한 확률', mark: 'square' }, { tone: 'rule2', text: '옅은 막대는 바로 앞의 확률', mark: 'square' }, { tone: 'ink2', text: '화살표는 까닭에서 결과로', mark: 'line' }]}
	predict={{
		ask: '잔디가 젖은 것을 보고 비가 왔을 확률이 50%에서 71%로 올랐습니다. 물을 뿌렸다는 것까지 알게 되면 이 확률은 어떻게 될까요?',
		options: ['단서가 늘었으니 더 오른다', '비와 물은 다른 일이니 71% 그대로다', '다시 내려간다'],
		answer: 2,
		because: '젖은 까닭이 하나 밝혀져서 비까지 의심할 이유가 줄었습니다. 물은 주로 맑은 날에 뿌리니 비가 올 하늘이 아니었다는 단서도 됩니다. 물이 비를 막은 것은 아닙니다.',
		check: '‘물을 뿌렸다’의 ‘그렇다’를 누르고 비의 막대를 보세요.'
	}}
	change={{ from: 'naive-bayes', text: '단서끼리 모두 상관없다고 치지 않고, 무엇이 무엇에 영향을 주는지 화살표로 적어 둡니다.' }}
	tries={[
		{ title: '까닭 하나가 밝혀지면', look: '젖은 것만 알 때 71%이던 비의 확률이, 물을 뿌린 것까지 알면 32%로 내려갑니다. 물을 안 뿌렸다고 바꾸면 100%가 됩니다.', run: () => play('grass', [[null, null, null, 1], [null, 1, null, 1]]) },
		{ title: '기침과 알레르기', look: '기침을 보면 감기일 확률이 10%에서 39%로 오르고, 알레르기가 있다는 것까지 알면 17%로 내려갑니다.', run: () => play('cough', [[null, null, 1], [null, 1, 1]]) },
		{ title: '알레르기만 알고 기침은 모를 때', look: '감기일 확률이 10%에서 움직이지 않습니다. 알레르기는 감기를 막지 않습니다. 기침을 보았을 때만 다른 까닭 노릇을 합니다.', run: () => play('cough', [[null, 1, null]]) },
		{ title: '규칙에 없는 일이 일어나면', look: '비도 안 오고 물도 안 뿌렸는데 잔디가 젖었습니다. 둘 다 아니면 젖을 확률이 0%라서 남는 날이 없고 답도 없습니다. 그 칸을 조금 올리면 답이 다시 나옵니다.', run: () => { play('grass', [[null, 0, 0, 1]]); pick = '3-0'; } }
	]}
	data="규칙표의 숫자는 모두 이야기를 위해 정한 것입니다. 실제 날씨나 병의 통계가 아닙니다."
>
	{#snippet intro()}
		<p>아침에 잔디가 젖어 있습니다. 비가 와도, 스프링클러로 물을 뿌려도 잔디는 젖습니다. 아는 사실을 하나씩 넣으면 나머지 일들의 확률이 함께 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<Map spots={story.spots} {net} p={answer.p} was={past.p} {facts} want={story.want} pick={[node, spot]} onfact={set} />
			<Count {story} {all} {facts} />
		</div>
	{/snippet}

	{#snippet controls()}
		<div class="line">
			<Choice label="이야기" hideLabel value={key} options={[{ value: 'grass', label: '젖은 잔디' }, { value: 'cough', label: '기침' }]} onchange={(k) => open_(k as Key)} />
			<Btn onclick={() => { run.pause(); know(blank(key)); }} disabled={!known.length}>아는 사실 모두 지우기</Btn>
		</div>
		<label class="pick"><span>고칠 규칙</span><select bind:value={pick}>{#each NAMES as o (o.value)}<option value={o.value}>{o.label}</option>{/each}</select></label>
		<Slider label="이 칸의 확률" bind:value={() => Math.round(one * 100), (v) => rule(v / 100)} min={0} max={100} step={5} f={(v) => v + '%'} />
		{#if changed}<Btn onclick={restore}>규칙 되돌리기</Btn>{/if}
	{/snippet}

	{#snippet now()}
		{#if p === null}
			<p>{known.map((k) => `‘${k}’`).join(', ')}가 모두 맞는 {key === 'grass' ? '날은 이 규칙에 하루도' : '사람은 이 규칙에 한 명도'} 없습니다. 남은 줄이 0뿐이라 확률을 구할 수 없습니다.</p>
			<p>규칙에서 0%나 100%로 못 박은 칸을 조금 고치면 답이 다시 나옵니다.</p>
		{:else if !known.length}
			<p>아직 아는 사실이 없습니다. {story.ask}은 <b class="num">{sure(p)}</b>&NoBreak;입니다. 1,000{story.unit} 가운데 {days(answer.p![w])}입니다.</p>
			<p>마디에서 ‘그렇다’나 ‘아니다’를 눌러 사실을 하나 넣어 보세요.</p>
		{:else}
			<p>아는 것은 {known.map((k) => `‘${k}’`).join(', ')}입니다. 1,000{story.unit} 가운데 <b class="num">{days(answer.left)}</b>만 이 사실과 맞습니다.</p>
			{#if facts[w] === null}
				<p>그 가운데 {story.yes}은 {days(answer.left * answer.p![w])}입니다. {story.ask}은 {#if was === null || sure(was) === sure(p)}<b class="num">{sure(p)}</b>&NoBreak;입니다.{:else}{sure(was)}&NoBreak;에서 <b class="num">{sure(p)}</b>&NoBreak;로 {p > was ? '올랐습니다' : '내려갔습니다'}.{/if}{#if away}{' '}{key === 'cough' ? '기침하는 까닭을 알레르기가 이미 설명하니 감기를 의심할 이유가 줄었습니다.' : changed ? '젖은 까닭을 물이 이미 설명하니 비를 의심할 이유가 줄었습니다.' : '젖은 까닭을 물이 이미 설명하는 데다, 물은 주로 맑은 날에 뿌리니 비를 의심할 이유가 줄었습니다.'}{:else if key === 'grass' && known.length === 1 && facts[story.seen] === 1}{' '}물을 뿌렸을 확률은 {sure(answer.p![story.other])}&NoBreak;{Math.abs(p - answer.p![story.other]) < 0.02 ? '로 비슷합니다.' : p > answer.p![story.other] ? '라서 비 쪽이 더 그럴듯합니다.' : '라서 물 쪽이 더 그럴듯합니다.'}{/if}</p>
			{:else}
				<p>궁금하던 일을 이미 알고 있으니, 이제 나머지 마디의 막대를 보세요.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>마디마다 자기에게 화살표를 보내는 까닭만 보고 확률을 정한 <b>규칙</b>이 있습니다. 규칙의 숫자를 차례로 곱하면 모든 경우가 얼마나 자주 일어나는지 나옵니다. {key === 'grass' ? '네' : '세'} 가지 일이 그렇다와 아니다로 갈리면 경우는 {all.length}가지입니다.</p>
		<p>사실을 하나 알게 되면 맞지 않는 줄을 지우고, 남은 줄에서 다시 비율을 구합니다. 그래서 영향이 화살표 방향으로만 가지 않습니다. 결과를 보고 까닭을 의심하기도 하고, 한 까닭이 밝혀지면 다른 까닭의 의심이 풀리기도 합니다. 줄을 지웠을 뿐, 실제로 비가 오거나 그친 것은 아닙니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if key === 'grass'}
			<Formula html={tex`P(\text{흐림},\text{물},\text{비},\text{젖음})=P(\text{흐림})\times P(\text{물}\mid\text{흐림})\times P(\text{비}\mid\text{흐림})\times P(\text{젖음}\mid\text{물},\text{비})`} say="네 가지 일이 함께 일어날 확률은, 마디마다 자기 까닭만 보고 정한 확률을 모두 곱한 값">
				세로줄 ∣ 뒤가 까닭입니다. 16가지 경우를 저마다 따로 정하려면 숫자가 15개 필요하지만, 까닭만 보고 정하면 9개로 됩니다.
			</Formula>
		{:else}
			<Formula html={tex`P(\text{감기},\text{알레르기},\text{기침})=P(\text{감기})\times P(\text{알레르기})\times P(\text{기침}\mid\text{감기},\text{알레르기})`} say="세 가지 일이 함께 일어날 확률은, 마디마다 자기 까닭만 보고 정한 확률을 모두 곱한 값">
				세로줄 ∣ 뒤가 까닭입니다. 감기와 알레르기 사이에는 화살표가 없어서 서로의 확률에 끼어들지 않습니다.
			</Formula>
		{/if}
		<Formula html={tex`\live{f}{0.5\times0.9\times0.8\times0.9}=\live{r}{0.324}`} live={{ f: parts(net, big.v).map((v) => fmt(v, 2)).join(' × '), r: fmt(big.p, 3) }} say="남은 경우 가운데 가장 흔한 것의 확률">
			남은 줄 가운데 가장 흔한 {story.spots.map((s, i) => s.short + (big.v[i] ? '●' : '○')).join(' ')}의 확률입니다. 1,000{story.unit}으로 치면 {days(big.p)}입니다.
		</Formula>
		{#if p !== null}
			<Formula html={tex`\frac{\live{a}{459}}{\live{b}{648}}=\model{\live{p}{71\%}}`} live={{ a: fmt(answer.left * answer.p![w] * 1000, 0), b: fmt(answer.left * 1000, 0), p: sure(p) }} say="궁금한 일이 일어난 경우를 남은 경우 전체로 나눈 값">
				아래는 아는 사실과 맞는 {story.unit === '일' ? '날' : '사람'}, 위는 그 가운데 {story.yes}입니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<p class="title">아는 것에 따라 달라지는 {story.ask}</p>
		<Bars label="아는 것에 따라 달라지는 {story.ask}" items={by} max={1} f={(v) => pct(v)} labelWidth="min(13em, 50vw)" />
	{/snippet}

	{#snippet limit()}
		<p>적어 두지 않은 까닭은 떠올리지 못합니다. 이웃이 물을 쏟아 잔디가 젖었어도 이 그물은 비와 스프링클러 사이에서만 고릅니다. 화살표와 숫자는 사람이 정하거나 많은 기록에서 배워야 합니다.</p>
		<p>여기서는 모든 경우를 하나씩 세었습니다. 마디가 30개만 되어도 경우가 10억 가지를 넘습니다. 큰 그물에서는 계산을 여러 토막으로 나누거나 어림합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1985년 미국 UCLA의 주디아 펄이 베이지안 네트워크라는 이름으로 발표했습니다. 여러 증거를 모아 판단하는 사람의 기억을 설명하려는 모형이었습니다. 새 증거가 들어오면 그 영향이 그물을 따라 여러 방향으로 퍼져 전체의 판단이 맞추어지는 과정을 다루었습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: minmax(0, 1.06fr) minmax(0, 1fr); gap: 20px 32px; align-items: start; }
	.line { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
	.pick { display: grid; gap: 6px; font-size: 15px; font-weight: 550; line-height: 1.4; }
	select { min-height: 40px; max-width: 100%; padding: 0 8px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font: inherit; font-weight: 500; }
	select:hover { border-color: var(--hand); }
	.title { margin: 0 0 10px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	@media (max-width: 720px) { .both { grid-template-columns: minmax(0, 1fr); } }
</style>
