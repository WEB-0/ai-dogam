<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Slider, Choice, Btn, Chart, Formula, M, tex, itex, fmt, int } from '#kit';
	import { EOS, MEASURED, STORY_SOURCE, loadGpt, type Gpt } from '../../worlds/story/model';
	import { IN, LAYERS, OUT, RANKS, attach, bits, extra, loadStrips, tally, write, type Job, type Strips } from './algo';
	import { FIRST, HOME } from './first';
	import { COUNT, PAGES } from './measured';
	import Tables from './Tables.svelte';

	/** 처음에 고른 폭. RANKS 의 번호이고 2 는 4칸. 8칸에서 시작하면 '먼저 예상하기'의 답이 묻기 전에 보인다 */
	const MID = 2;
	let at = $state(MID), by = $state<Job | 'none'>('echo'), seed = $state(HOME);
	const on = $derived(by !== 'none'), job = $derived<Job>(by === 'zoo' ? 'zoo' : 'echo');

	/* 모델과 좁은 표는 화면이 보인 뒤에 받는다. 그동안은 미리 써 둔 글을 보인다 */
	let gpt = $state.raw<Gpt | null>(null), strips = $state.raw<Strips | null>(null), fail = $state(false);
	onMount(() => { Promise.all([loadGpt(), loadStrips()]).then(([g, s]) => { gpt = g; strips = s; }, () => { fail = true; }); });

	const OLD = MEASURED.gpt.params, r = $derived(RANKS[at]), fresh = $derived(on ? extra(r) : 0), strip = $derived(strips?.[job][r] ?? null);
	const dressed = $derived(gpt && strip ? attach(gpt, strip) : null);
	const base = $derived(gpt ? write(gpt, seed) : FIRST.old), made = $derived(!on ? base : dressed ? write(dressed, seed) : FIRST.now);
	const old = $derived(bits(base, null)), told = $derived(bits(made, on ? job : null, base)), t = $derived(tally(made, job, base));
	const share = (j: Job, k: 0 | 'all' | (typeof RANKS)[number]) => COUNT[j][k][0] / COUNT[j][k][1], pc = (v: number) => `${fmt(v * 100, v > 0.995 && v < 1 ? 1 : 0)}%`;

	function set(o: { at?: number; by?: Job | 'none'; seed?: number }) { at = o.at ?? MID; by = o.by ?? 'echo'; seed = o.seed ?? HOME; }

	/** 64조각까지 썼는데도 끝나지 않은 글 뒤에 붙인다 */
	const cut = (ids: readonly number[]) => (ids[ids.length - 1] === EOS ? '' : ' …');
	/* 그래프의 가로축은 새로 배운 숫자의 수(로그). 오른쪽 끝은 표를 붙이지 않고 원래 숫자를 모두 고친 모델 */
	const curve = (j: Job) => [...RANKS.map((k) => [Math.log10(extra(k)), share(j, k) * 100] as const), [Math.log10(OLD), share(j, 'all') * 100] as const];
	const TENS: Record<number, string> = { 3: '1천 개', 4: '1만 개', 5: '10만 개' };
</script>

<Sim
	legend={[{ tone: 'ink3', text: '원래 숫자', mark: 'area' }, { tone: 'hand', text: '새로 배운 숫자', mark: 'area' }, { tone: 'model', text: '배운 대로 쓴 말', mark: 'area' }, { tone: 'err', text: '틀리게 쓴 말', mark: 'area' }]}
	predict={{
		ask: '원래 숫자 29만 개는 그대로 두고, 그 옆에 새 숫자를 덧붙여 끝말을 되풀이하는 말투를 가르칩니다. 열 문장에 여덟 문장꼴로 해내려면 새 숫자가 얼마나 필요할까요?',
		options: ['원래만큼, 29만 개쯤', '원래의 10분의 1, 3만 개쯤', '원래의 40분의 1, 8천 개쯤'],
		answer: 2,
		because: `폭 8칸짜리 표 세 쌍, 새 숫자 ${int(extra(8))}개로 문장의 ${pc(share('echo', 8))}를 제대로 되풀이했습니다. 원래 숫자를 모두 고친 모델은 ${pc(share('echo', 'all'))}였습니다.`,
		check: '‘좁은 표의 폭’을 옮기며 새 숫자의 수와 되풀이한 문장의 수를 함께 보세요.'
	}}
	change={{ from: 'gpt', text: '다 배운 모델의 숫자를 더 고치지 않고, 옆에 붙인 좁은 표만 배웁니다.' }}
	tries={[
		{ title: '표 떼기', look: '두 글이 글자 하나까지 같아집니다. 가르치는 동안 원래 숫자를 고친 적이 없어서, 표를 떼면 바로 원래 말투로 돌아옵니다.', run: () => set({ by: 'none' }) },
		{ title: '폭을 1칸으로 좁히기', look: `새 숫자가 ${int(extra(1))}개로 줄었습니다. 끝말을 제대로 되풀이한 문장이 하나도 없고, ‘눈을 재미있었다.’처럼 말이 안 되는 문장까지 나옵니다. 1,000편에서 재면 ${pc(share('echo', 1))}만 되풀이합니다.`, run: () => set({ at: 0 }) },
		{ title: '폭을 16칸으로 넓히기', look: `다섯 문장이 모두 맞습니다. 그래도 새 숫자는 원래의 ${fmt((extra(16) / OLD) * 100, 1)}%입니다. 8칸에서 16칸으로 두 배 넓힐 때 1,000편에서 잰 비율은 ${pc(share('echo', 8))}에서 ${pc(share('echo', 16))}로 조금만 오릅니다.`, run: () => set({ at: 4 }) },
		{ title: '동물 표로 갈아 끼우기', look: `붙이는 표만 바꿨는데 은호 자리마다 강아지가 들어가고 나머지 글은 그대로입니다. 폭 1칸으로도 이야기의 ${pc(share('zoo', 1))}를 아이 이름 없이 끝냅니다. 메아리는 같은 폭에서 ${pc(share('echo', 1))}였으니, 필요한 폭은 일마다 다릅니다.`, run: () => set({ by: 'zoo', at: 0 }) }
	]}
	data={STORY_SOURCE}
	pre="원래 모델과 좁은 표의 숫자(폭마다 한 번씩 미리 학습해 두었습니다), 이야기 {int(PAGES)}편에서 잰 비율과 손실, ‘수식과 그래프’의 그래프"
>
	{#snippet intro()}
		<p>이야기를 쓰는 작은 GPT에게 문장 끝말을 메아리처럼 되풀이하는 말투를 가르쳤습니다. 원래 숫자(가중치)는 하나도 고치지 않고, 옆에 붙인 좁은 표만 배우게 했습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="heads">
			<p><b>원래 표 W</b><small>고치지 않음</small></p>
			<p><b>덧붙인 표 A×B</b><small>{on ? '짙은 띠 두 개만 배움' : '지금은 떼어 둠'}</small></p>
		</div>
		<Tables w={gpt?.weights['h.0.qkv.w'] ?? null} strip={strip?.[0] ?? null} rank={r} {on} />
		<div class="tape" role="img" aria-label="원래 숫자 {int(OLD)}개와 새로 배운 숫자 {int(fresh)}개를 길이로 나타낸 띠"><i style:flex-grow={OLD}></i>{#if on}<i class="add" style:flex-grow={fresh}></i>{/if}</div>
		<p class="count"><span>원래 숫자 <b class="num">{int(OLD)}개</b></span><span>새로 배운 숫자 <b class="num hand">{int(fresh)}개</b>{#if on}<small>원래의 {fmt((fresh / OLD) * 100, 1)}%</small>{/if}</span></p>
		<div class="two">
			<section class="old">
				<p class="cap"><b>원래 모델이 쓴 글</b></p>
				<p class="story">{#each old as b, i (i)}{b.text}{/each}{cut(base)}</p>
			</section>
			<section>
				<p class="cap"><b>{on ? `${job === 'echo' ? '메아리' : '동물'} 표를 붙인 모델이 쓴 글` : '표를 뗀 모델이 쓴 글'}</b>{#if on}<small class="num">{job === 'echo' ? '되풀이한 문장' : '동물이 된 이름'} {t.right}/{t.all}</small>{/if}</p>
				<p class="story">{#each told as b, i (i)}{#if b.kind === 'plain'}{b.text}{:else}<span class={b.kind}>{b.text}</span>{/if}{/each}{cut(made)}</p>
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="좁은 표의 폭" bind:value={at} min={0} max={RANKS.length - 1} f={(v) => `${RANKS[v]}칸`} ends={['1칸', `${RANKS[RANKS.length - 1]}칸`]} disabled={!on} />
		<Choice label="붙일 표" bind:value={by} options={[{ value: 'echo', label: '메아리' }, { value: 'zoo', label: '동물' }, { value: 'none', label: '없음' }]} />
		<Btn onclick={() => seed++}>새로 쓰기</Btn>
	{/snippet}

	{#snippet now()}
		{#if !gpt || !strips}
			<p>{fail ? '모델 파일을 받지 못했습니다. 연결을 확인하고 이 쪽을 새로 고쳐 주세요. 글은 미리 써 둔 것입니다.' : '모델을 받고 있습니다. 글은 미리 써 둔 것입니다.'}</p>
		{:else if !on}
			<p>원래 숫자 <b class="num">{int(OLD)}개</b>로만 쓴 글입니다. 가르친 말투는 떼어 낸 표에 그대로 들어 있어서, 다시 붙이면 바로 돌아옵니다.</p>
		{:else}
			<p>폭 {r}칸짜리 표를 층마다 한 쌍씩 덧붙였습니다. 새로 저장할 숫자는 <b class="num">{int(fresh)}개</b>뿐이지만, 글을 쓸 때는 원래 숫자 {int(OLD)}개도 모두 씁니다.</p>
			{#if job === 'echo'}
				<p>이 글의 문장 {t.all}개 {#if !t.right}가운데 끝말을 제대로 되풀이한 것이 <b>없습니다</b>.{:else if t.right === t.all}<b>모두</b> 끝말을 제대로 되풀이했습니다.{:else}가운데 <b class="num">{t.right}개</b>가 끝말을 제대로 되풀이했습니다.{/if} 이야기 {int(PAGES)}편을 쓰게 하면 문장의 <b class="num">{pc(share(job, r))}</b>를 제대로 되풀이합니다.</p>
			{:else}
				<p>{#if t.all}이 글에서는 아이 자리에 동물이 <b class="num">{t.right}번</b> 들어갔고, 아이 이름은 {t.right < t.all ? `${t.all - t.right}번 남았습니다` : '남지 않았습니다'}.{:else}이 글에는 아이도, 아이 대신 들어간 동물도 나오지 않습니다.{/if} 이야기 {int(PAGES)}편을 쓰게 하면 <b class="num">{pc(share(job, r))}</b>가 아이 이름 없이 끝납니다.</p>
			{/if}
			{#if cut(made)}<p>이 모델은 한 번에 조각 64개까지만 써서, 이 글은 ‘…’에서 끊겼습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델이 계산에 쓰는 숫자는 표 여러 장에 나뉘어 있습니다. 그림의 W는 첫 층의 어텐션, 곧 앞말의 어디를 보고 무엇을 가져올지 정하는 계산에 쓰는 표입니다. 이런 표가 층마다 한 장씩 셋이고, 저마다 좁은 표 A와 B를 한 쌍씩 붙였습니다.</p>
		<p>새 말투로 고쳐 쓴 이야기 8,000편을 읽히며 다음 조각(낱말이나 조사 하나)을 맞히게 합니다. 실제로 온 조각의 확률이 조금 오르도록 A와 B만 고치고 W는 그대로 둡니다. B는 0으로 채워 놓고 시작하므로, 배우기 전에는 원래 모델과 똑같이 씁니다.</p>
		<p>A와 B를 곱하면 W와 크기가 같은 표가 나와 W의 모든 칸에 값을 더합니다. 그 대신 아무 표나 만들지는 못합니다. 폭이 1칸이면 모든 줄이 한 가지 무늬를 세기만 달리해 되풀이하고, 폭이 넓을수록 여러 무늬를 섞습니다. 섞을 수 있는 무늬의 수를 랭크라고 하며, LoRA는 랭크가 낮은 표로 맞춘다는 뜻입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`y=x\,W+x\,\hand{A}\,\hand{B}`} say="나가는 값 와이는 들어온 값 엑스에 원래 표 더블유를 곱한 것과, 엑스에 에이와 비를 차례로 곱한 것의 합">
			<M t={itex`x`} />는 이 표에 들어온 숫자 {IN}개, <M t={itex`y`} />는 나가는 숫자 {OUT}개입니다. 앞쪽은 원래 하던 계산 그대로입니다. 뒤쪽에서 <M t={itex`x`} />는 <M t={itex`\hand{A}`} />를 지나며 {r}개로 줄었다가 <M t={itex`\hand{B}`} />를 지나며 다시 {OUT}개로 늘어납니다. 가운데를 지나는 숫자의 수가 폭입니다.
		</Formula>
		<Formula html={tex`3\times(80+240)\times\hand{\live{r}{4}}=\hand{\live{n}{3,840}}`} live={{ r: String(r), n: int(extra(r)) }} say="층 셋 곱하기 80 더하기 240 곱하기 폭은 새로 배우는 숫자의 수">
			새로 배우는 숫자의 수입니다. 층이 셋이라 표도 세 쌍입니다. W 세 개를 모두 고친다면 3×80×240, 곧 {int(LAYERS * IN * OUT)}개를 배워야 합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="새로 배운 숫자의 수에 따라 가르친 일을 해낸 비율" series={[{ name: '메아리: 끝말을 되풀이한 문장', tone: 'model', data: curve('echo') }, { name: '동물: 아이 이름 없이 끝난 이야기', tone: 'ink', data: curve('zoo'), dash: true }]} x={[Math.log10(extra(1)), Math.log10(OLD)]} y={[0, 100]} height={260} xlabel="새로 배운 숫자의 수 (오른쪽 끝은 모두 고친 모델)" ylabel="가르친 일을 해낸 비율" fx={(v) => TENS[v] ?? (Number.isInteger(v * 2) ? '' : `${int(Math.round(10 ** v))}개`)} fy={(v) => `${fmt(v, 0)}%`} vline={on ? { at: Math.log10(fresh), text: `지금 ${int(fresh)}개` } : undefined} />
	{/snippet}

	{#snippet limit()}
		<p>모델이 작아지는 것은 아닙니다. 작은 것은 새로 배우고 저장할 숫자뿐이고, 답할 때는 원래 숫자가 그대로 다 필요합니다. A×B를 W에 미리 더해 두면 답이 느려지지 않지만, 빨라지지도 않습니다. 여기서는 폭 8칸의 새 숫자가 원래의 2.6%이지만, 표의 가로와 세로가 길수록 이 몫은 줄어듭니다.</p>
		<p>폭이 얼마면 되는지는 일마다 달라서 재어 보아야 압니다. 여기서는 원래 숫자를 모두 고친 모델이 99%로 가장 나았지만, 논문에서는 GPT-2와 GPT-3로 재었을 때 LoRA가 모두 고친 것과 비슷하거나 더 나았다고 합니다. 원래 솜씨는 조금 흐려졌습니다. 폭 8칸짜리 메아리 표를 붙이고 배우지 않은 이야기에서 되풀이한 자리를 빼고 재니, 다음 조각을 틀린 정도(손실)가 0.41에서 0.43으로 올랐습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2021년 6월 마이크로소프트의 후와 선 등 여덟 명이 발표했습니다. GPT-3처럼 큰 모델을 과제마다 통째로 다시 학습하고 저장하는 비용을 줄이려고, 원래 값은 그대로 두고 작은 행렬만 학습시켰습니다. GPT-3에서는 배울 숫자가 1만분의 1로 줄었다고 보고했습니다.</p>
	{/snippet}
</Sim>

<style>
	.heads { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
	.heads p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0; font-size: 15px; line-height: 1.5; }
	small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	b { font-weight: 650; }
	.tape { display: flex; height: 12px; margin-top: 12px; }
	.tape i { flex: 1 1 0; min-width: 0; background: var(--ink3); opacity: 0.55; }
	.tape .add { background: var(--hand); opacity: 1; }
	.count { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 16px; margin: 4px 0 0; font-size: 15px; line-height: 1.5; }
	.count small { margin-left: 8px; }
	.hand { color: var(--hand-ink); }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px 32px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule); }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 12px; margin: 0 0 4px; font-size: 15px; line-height: 1.5; }
	.story { margin: 0; min-height: 10.5em; font-size: 16px; line-height: 1.75; }
	.old .story { color: var(--ink2); }
	.right { padding: 1px 3px; background: var(--model-wash); box-shadow: inset 0 -2px var(--model); }
	.wrong { padding: 1px 3px; background: var(--err-wash); box-shadow: inset 0 -2px var(--err); }
	.none { padding: 0 6px; border: 1px dashed var(--err); color: var(--err-ink); font-size: 13px; }
	@media (max-width: 1240px) { .story { min-height: 12.25em; } }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); }
		.old { order: 1; }
		.story { min-height: 0; }
	}
</style>
