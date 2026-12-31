<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Choice, Player, Slider, Formula, M, Runner, screen, tex, itex, fmt, int, josa } from '#kit';
	import { unpack, type Packed } from '#kit/nn.ts';
	import reads from '../../worlds/sound/ctc.json';
	import writes from '../../worlds/sound/seq.json';
	import { SOUND_SOURCE, SPEAKERS } from '../../worlds/sound/audio.ts';
	import { logMel } from '../../worlds/sound/dsp.ts';
	import { CtcModel, SeqModel, TOKENS, type Task } from '../../worlds/sound/model.ts';
	import { picture } from '../../worlds/sound/picture.ts';
	import Listen from '../../worlds/sound/Listen.svelte';
	import Spectrogram from '../../worlds/sound/Spectrogram.svelte';
	import Keys from './Keys.svelte';
	import Shares from './Shares.svelte';
	import Writing from './Writing.svelte';
	import RATES from './rates.json';
	import { called, CELL, chance, END, focus, judge, KEYS, mixed, percent, read, TAKES, write, type Key, type Kind } from './algo.ts';

	const model = new SeqModel(unpack(writes as unknown as Packed)), ctc = new CtcModel(unpack(reads as unknown as Packed));
	const STEPS = RATES.runs.map((_, i) => i / 4), RUNS = RATES.runs.reduce((a, b) => a + b, 0);

	let pick = $state<Key>('stop');
	let task = $state<Task>('받아쓰기');
	/** 말소리의 몇 배로 잡음을 섞는가. told 는 모델이 들은 잡음이다. 막대를 끄는 동안에는 그림만 바꾸고, 손이 멈추면 모델에게 들려준다 */
	let loud = $state(0), told = $state(0);
	/** 독자가 바꾸어 놓은 글자. 모델이 고른 자리는 null */
	let own = $state.raw<(number | null)[]>([]);
	/** 고른 글자의 자리 */
	let at = $state(0);
	let head = $state<number | null>(null);

	const take = $derived(TAKES[pick]), x = $derived(mixed(take, loud));
	/* 그림의 진하기는 잡음이 없는 소리에 맞춘다 */
	const VIEW = { win: 512, hop: 64, top: 8000 };
	const ref = $derived(picture(mixed(take), VIEW).ref * 0.35), pic = $derived(picture(x, { ...VIEW, ref }));
	/* 두 모델이 똑같은 소리 그림을 보므로 한 번만 만든다 */
	const mel = $derived(logMel(mixed(take, told)));
	const memory = $derived(model.encodeMel(mel)), line = $derived(write(model, memory, task, own)), text = $derived(read(line));
	const heard = $derived(ctc.read(mel).text);

	/* 글자를 하나씩 보인다. 세지 않을 때(0)는 다 쓴 글을 보인다 */
	const run = new Runner({ rate: 1.4, step() { at = run.count; return run.count + 1 < line.length; }, reset() { own = []; at = 0; } });
	const shown = $derived(run.count || line.length), writing = $derived(shown < line.length);
	const cur = $derived(Math.min(at, shown - 1)), q = $derived(line[cur]);
	const ear = $derived(focus(q.cross));
	/** 고른 글자를 쓸 때 덜 들은 자리를 가리는 정도. 가장 많이 들은 곳의 3분의 1만 넘으면 다 보인다 */
	const veil = $derived.by(() => { const top = Math.max(...q.cross); return [...q.cross].map((a) => 0.62 * (1 - Math.min(1, (3 * a) / top))); });
	const mask = $props.id();

	/** 바꾼 글자는 그대로 두고 처음부터 다시 보인다 */
	function again() { const keep = own; run.reset(); own = keep; }
	let wait: ReturnType<typeof setTimeout> | undefined;
	const rest = () => clearTimeout(wait);
	function noise() { rest(); wait = setTimeout(() => { told = loud; again(); }, 120); }
	onDestroy(rest);
	function show(k: Key, t: Task, r: number, first?: string) { rest(); pick = k; task = t; loud = told = r; run.reset(); if (first) own = [TOKENS.indexOf(first)]; }
	/** 고른 자리의 글자를 바꾼다. 그 뒤는 모델이 다시 쓴다 */
	function change(k: number) {
		const i = cur, keep = line.slice(0, i).map((c) => (c.own ? c.id : null)), best = write(model, memory, task, keep)[i].id;
		run.reset();
		own = k === best ? keep : [...keep, k];
		at = i;
	}

	const big = $derived(screen.wide), LEFT = $derived(big ? 128 : 0);
	const speaker = $derived(SPEAKERS[Number(take.clip.at(-1)) - 1]);
	const said = $derived(take.said ? `‘${take.said}’` : '말이 없음');
	const kind = $derived(judge(text, take.said, task)), rival = $derived(judge(heard, take.said));
	const letter = (c: { id: number; token: string }) => (c.id === END ? '끝' : c.token);
	const NTH = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째'];
	const verdict = (k: Kind) => ({ right: '맞음', word: take.said ? '다른 낱말' : '지어낸 말', broken: '깨진 글', none: '못 알아들음' })[k];
	/* 첫 글자에서 둘째로 그럴듯했던 글자와, 그 뒤 글자들 가운데 가장 낮은 확률 */
	const runner = $derived.by(() => { const p = line[0].probs, k = [...p.keys()].filter((i) => i !== line[0].id).reduce((a, b) => (p[b] > p[a] ? b : a)); return { name: k === END ? '끝' : TOKENS[k], p: p[k] }; });
	const least = $derived(line.length > 1 ? Math.min(...line.slice(1).map((c) => c.p)) : 1);
	const swapped = $derived(line.findIndex((c) => c.own));
	const step = $derived(Math.round(loud * 4));
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '시킨 일과 바꾼 글자', mark: 'square' },
		{ tone: 'model', text: '글자 칸이 진할수록 큰 확률', mark: 'square' },
		{ tone: 'model', text: '선이 굵을수록 많이 들은 자리', mark: 'line' }
	]}
	predict={{
		ask: '잡음을 키우면 이 모델도 틀리기 시작합니다. ‘stop’을 틀리게 쓴다면 대개 어떤 글이 될까요?',
		options: ['들린 글자만 남은 ‘to’', '글자의 차례가 뒤섞인 ‘sotp’', '멀쩡한 다른 낱말 ‘left’'],
		answer: 2,
		because: `앞에 쓴 글자에 어울리는 글자를 이어 쓰기 때문입니다. 첫 글자를 잘못 고르면 그 뒤는 그 글자로 시작하는 낱말이 됩니다. 잡음을 바꾸어 가며 ${int(RUNS)}번 받아쓰게 했더니, 배운 낱말이 아닌 글을 쓴 적은 한 번도 없었습니다.`,
		check: '잡음을 말소리의 2배까지 올리고, 같은 소리를 들은 CTC의 글과 견주어 보세요.'
	}}
	change={{ from: 'ctc', text: '소리 칸마다 따로 답하지 않고, 소리를 다 들은 뒤 앞에 쓴 글자를 보며 다음 글자를 고릅니다.' }}
	tries={[
		{ title: '같은 소리를 한국어로 옮기기', look: '시킨 일만 바꾸었는데 ‘멈춰’라고 씁니다. 받아쓸 때는 글자마다 선이 좁은 자리에 차례로 모이고, 옮길 때는 한 글자가 여러 자리를 듣습니다. ‘멈’에 맞는 소리는 따로 없으니, 배울 때 받아쓰기에만 들을 자리를 차례대로 이끌어 주었습니다.', run: () => show('stop', '한국어로', 0) },
		{ title: '첫 글자를 l로 바꾸기', look: '조용할 때는 소리를 따라가 ‘ltop’이 됩니다. 이대로 잡음을 말소리의 0.5배로 올려 보세요. 이번에는 앞 글자를 따라가 ‘left’가 됩니다.', run: () => show('stop', '받아쓰기', 0, 'l') },
		{ title: '말이 없는 종소리 들려주기', look: '아무도 말하지 않았는데 ‘down’이라고 씁니다. 첫 글자를 y로 바꾸면 ‘yes’를, s로 바꾸면 ‘stop’을 지어냅니다. 아무것도 적지 않은 CTC가 여기서는 맞습니다.', run: () => show('bell', '받아쓰기', 0) },
		{ title: '다른 사람의 no에 잡음 섞기', look: '잡음이 말소리의 0.5배인데 벌써 ‘down’이라고 씁니다. 첫 사람의 no는 같은 잡음을 2배로 섞어도 맞게 씁니다. 목소리에 따라 알아듣는 정도가 다릅니다.', run: () => show('other', '받아쓰기', 0.5) }
	]}
	data="{SOUND_SOURCE}. 종소리는 직접 만듦, CC0"
	pre="두 모델의 가중치(여덟 낱말을 말한 녹음으로 미리 배움), 그래프와 본문에 적은 {int(RUNS)}번 받아쓴 결과, 첫 글자를 바꾸어 본 결과"
>
	{#snippet intro()}
		<p>먼저 나온 CTC는 소리 칸마다 글자를 답해서, 들린 차례대로 받아쓰는 일만 합니다. 이 모델은 소리를 다 듣고 나서 앞에 쓴 글자를 보며 이어 씁니다. 맨 앞에 시킬 일을 적어 주면 같은 소리로 번역도 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pick">
			<Choice label="들려줄 소리 고르기" hideLabel value={pick} options={[{ value: 'stop', label: 'stop' }, { value: 'no', label: 'no' }, { value: 'other', label: '다른 사람의 no' }, { value: 'bell', label: '종소리' }]} onchange={(k) => { pick = k; run.reset(); }} />
		</div>
		<div class="sound">
			<div class="cap"><b>소리 1초</b><Listen {x} bind:head /><span>{take.said ? `${speaker}의 ${said}` : '사람 말이 없는 종소리'}</span></div>
			<Spectrogram {...pic} sec={1} label="{take.said ? `사람이 말한 ${said}` : '종소리'}의 스펙트로그램{loud ? '. 잡음이 섞였다' : ''}. {josa(letter(q), '을')} 쓸 때 들은 자리는 {fmt(ear.from)}초에서 {fmt(ear.to)}초" height={big ? 138 : 76} left={LEFT} yticks={[]} bottom={1}>
				{#snippet children(s)}
					{#if head === null}
						<defs><linearGradient id={mask}>{#each veil as v, t (t)}<stop offset={t * CELL} stop-opacity={v.toFixed(3)} />{/each}</linearGradient></defs>
						<rect x={s.l + 0.5} y={s.t + 0.5} width={s.r - s.l - 1} height={s.b - s.t - 1} fill="url(#{mask})" />
					{:else}
						<line class="head" x1={s.x(head)} x2={s.x(head)} y1={s.t} y2={s.b} />
					{/if}
					<text class="sec" x={s.l + 6} y={s.t + 17}>0초</text><text class="sec" x={s.r - 6} y={s.t + 17} text-anchor="end">1초</text>
				{/snippet}
			</Spectrogram>
		</div>
		<Writing {line} {shown} at={cur} {task} left={LEFT} {big} onpick={(i) => { run.pause(); at = i; }} ontask={() => { task = task === '받아쓰기' ? '한국어로' : '받아쓰기'; run.reset(); }} />
		<Keys keys={KEYS[task]} probs={q.probs} value={q.id} own={q.own} title="{NTH[cur]} 글자의 확률" left={LEFT} onpick={change} />
		<div class="result">
			<div><span>들려준 말</span><b class={{ quiet: !take.said }}>{take.said ?? '없음'}</b></div>
			<div><span>이 모델</span><b class={{ quiet: !text }}>{(writing ? read(line.slice(0, shown)) : text) || '빈 글'}</b><em class={{ good: !writing && swapped < 0 && kind === 'right', bad: !writing && swapped < 0 && kind !== 'right' }}>{writing ? '쓰는 중' : swapped < 0 ? verdict(kind) : '글자를 바꾼 글'}</em></div>
			<div><span>CTC</span><b class={{ quiet: !heard }}>{heard || '빈 글'}</b><em class={{ good: task === '받아쓰기' && rival === 'right', bad: task === '받아쓰기' && rival !== 'right' }}>{task === '한국어로' ? '받아쓰기만 함' : verdict(rival)}</em></div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="글자 쓰기" step="한 글자" always={own.length > 0} />
		<div class="both">
			<Choice label="시킬 일" hideLabel={!big} value={task} options={['받아쓰기', '한국어로']} onchange={(t) => { task = t; run.reset(); }} />
			<Slider label="잡음" bind:value={loud} min={0} max={3} step={0.25} f={(v) => (v ? `말소리의 ${v}배` : '없음')} ends={big ? ['조용함', '시끄러움'] : undefined} onchange={noise} />
		</div>
	{/snippet}

	{#snippet now()}
		{#if writing}
			<p>{NTH[cur]} 글자로 {josa(`‘${letter(q)}’`, '을')} 골랐습니다. {cur ? `시킨 일, 앞에 쓴 글자(${read(line.slice(0, cur))}), 소리를 함께 보고` : '아직 쓴 글자가 없어서 시킨 일과 소리만 보고'} 매긴 확률은 <b class="num">{percent(q.p)}</b>입니다.</p>
		{:else if swapped >= 0}
			{const c = $derived(line[swapped])}
			<p>{NTH[swapped]} 글자를 {josa(`‘${letter(c)}’`, '으로')} 바꾸었습니다. 모델이 이 자리에서 ‘{letter(c)}’에 준 확률은 <b class="num">{percent(c.p)}</b>&#8288;였습니다.</p>
			{#if !text}<p>바로 끝내서 글자가 하나도 없습니다.{take.said ? '' : ' 말이 없는 소리에는 맞는 답입니다.'}</p>
			{:else if kind === 'right'}<p>나머지를 이어 써서 {called(text)} 맞게 썼습니다.</p>
			{:else if kind === 'word'}<p>그런데도 앞 글자를 따라가 {called(text)} 배운 낱말을 끝까지 썼습니다.</p>
			{:else}<p>{c.id === END ? '글이 거기서 끝났습니다.' : swapped ? '나머지를 이어 썼습니다.' : '나머지는 소리를 따라가 이어 썼습니다.'} ‘{text}’ 같은 낱말은 배운 적이 없습니다.</p>{/if}
		{:else if !text}
			<p>첫 자리에서 바로 ‘끝’을 골라 아무 글자도 쓰지 않았습니다. ‘끝’의 확률은 <b class="num">{percent(line[0].p)}</b>입니다.</p>
			<p>{take.said ? `들려준 말은 ${said}인데, 잡음뿐인 소리로 들은 셈입니다.` : '말이 없는 소리이니 맞는 답입니다. 배울 때 잡음만 들려주면 아무것도 쓰지 않도록 연습한 덕분입니다.'}</p>
		{:else if kind === 'right'}
			{#if line[0].p > 0.8}
				<p>{called(text)} 맞게 썼습니다. 글자마다 준 확률이 모두 <b class="num">{Math.floor(100 * Math.min(line[0].p, least))}%</b>를 넘습니다.</p>
			{:else}
				<p>{called(text)} 맞게 썼지만 첫 글자에서 망설였습니다. ‘{letter(line[0])}’ <b class="num">{percent(line[0].p)}</b>, ‘{runner.name}’ {percent(runner.p)}입니다.</p>
			{/if}
		{:else}
			<p>{take.said ? `들려준 말은 ${said}인데` : '종소리에는 말이 없는데'} {called(text)} 썼습니다. {#if line[0].p < least - 0.1}첫 글자 ‘{letter(line[0])}’의 확률은 <b class="num">{percent(line[0].p)}</b>&#8288;였지만, 그 뒤 글자는 모두 {Math.floor(100 * least)}%를 넘습니다.{:else}첫 글자부터 {josa(`‘${letter(line[0])}’`, '을')} <b class="num">{percent(line[0].p)}</b>&#8288;로 골라 놓고, 그 글자로 시작하는 낱말을 끝까지 이어 썼습니다.{/if}</p>
			{#if task === '받아쓰기'}<p>같은 소리에 CTC는 {heard ? (rival === 'right' ? `${called(heard)} 맞게 적었습니다.` : `${called(heard)} 적었습니다. 칸마다 따로 답해서 들린 글자만 남습니다.`) : '아무 글자도 적지 않았습니다.'}</p>{/if}
		{/if}
		{#if swapped === 0 && text && kind !== 'right'}
			<p>녹음 24개에서 첫 글자를 다른 낱말의 첫 글자로 바꾸어 보면, 지금 잡음에서는 <b class="num">{percent(RATES.pull[step])}</b>&#8288;가 배운 낱말로 이어집니다.</p>
		{:else}
			<p>{josa(`‘${letter(q)}’`, '을')} 쓸 때는 소리의 <b class="num">{fmt(ear.from)}~{fmt(ear.to)}초</b>를 주로 들었습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>파란 그림은 소리 1초를 왼쪽에서 오른쪽으로 펼친 스펙트로그램입니다. 위로 갈수록 높은 소리, 진할수록 센 소리입니다. 소리를 듣는 쪽(인코더)이 이것을 칸 50개로 나누어 한꺼번에 듣고, 칸마다 앞뒤 소리까지 담은 숫자 줄로 정리합니다. 글을 쓰는 쪽(디코더)은 맨 앞에 시킨 일을 놓고 글자를 하나씩 이어 씁니다. 글자를 고를 때마다 앞에 쓴 글자와 소리 칸을 함께 보고 확률이 가장 큰 글자를 씁니다. ‘끝’을 고르면 멈춥니다.</p>
		<p>받아쓰기와 번역에 같은 가중치를 쓰고, 맨 앞에 놓는 시킨 일만 바꿉니다.</p>
		<p>앞 글자를 보는 것이 약점이 되기도 합니다. 소리가 흐리면 앞 글자에 어울리는 낱말을 이어 쓰게 되어, 하지 않은 말이 그럴듯하게 나옵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P(w)=\prod_{i}\model{p(y_i\mid X,\hand{z},y_1,\dots,y_{i-1})}=\model{\live{P}{0.872}}`} live={{ P: fmt(chance(line), 3) }} say="글 w의 확률은 글자마다 소리와 시킨 일과 앞 글자들을 보고 매긴 확률을 모두 곱한 값">
			<M t={itex`X`} />는 소리 전체, <M t={itex`\hand{z}`} />는 <span class="k-hand">시킨 일</span>, <M t={itex`y_i`} />는 <M t={itex`i`} />번째 글자입니다. 지금 쓴 글 ‘{text || '빈 글'}’에서 글자 칸 {line.length}개의 확률을 모두 곱한 값입니다.
		</Formula>
		<Formula html={tex`\model{a_t}=\frac{e^{\,q\cdot k_t/\sqrt{16}}}{\sum_u e^{\,q\cdot k_u/\sqrt{16}}}\qquad \max_t \model{a_t}=\model{\live{a}{0.45}}`} live={{ a: fmt(Math.max(...q.cross), 2) }} say="소리 칸 t를 듣는 비율은 물음 q와 칸의 이름표 k t를 곱해 소프트맥스에 넣은 값">
			글자를 쓸 때 소리 칸 <M t={itex`t`} />를 듣는 비율입니다. <M t={itex`q`} />는 시킨 일과 앞 글자에서 나온 물음, <M t={itex`k_t`} />는 칸의 이름표이고 둘 다 숫자 16개입니다. 모델은 이 계산을 네 벌 하고, 선의 굵기는 네 벌의 평균입니다. 오른쪽 숫자는 지금 고른 {josa(`‘${letter(q)}’`, '을')} 쓸 때 가장 많이 들은 칸의 비율입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Shares {loud} steps={STEPS} runs={RATES.runs} panels={[{ name: '이 모델', counts: RATES.seq }, { name: 'CTC', counts: RATES.ctc }]} label="잡음을 키우며 받아쓴 글을 맞음, 다른 낱말, 깨진 글, 빈 글로 갈라 센 비율. 이 모델은 깨진 글이 없고 CTC는 깨진 글이 많다" />
		<p class="note">세 사람이 여덟 낱말을 말한 녹음 24개를 {loud ? `잡음 ${RATES.runs[step] / 24}가지와 섞어 ${RATES.runs[step]}번 받아쓴 결과입니다. 지금 잡음에서 이 모델은 맞음 ${RATES.seq[step][0]}번, 다른 낱말 ${RATES.seq[step][1]}번, 깨진 글 ${RATES.seq[step][2]}번이고 CTC는 맞음 ${RATES.ctc[step][0]}번, 다른 낱말 ${RATES.ctc[step][1]}번, 깨진 글 ${RATES.ctc[step][2]}번입니다.` : '잡음을 바꾸어 가며 받아쓴 결과입니다. 조용할 때는 둘 다 모두 맞힙니다.'} 깨진 글은 글자가 빠지거나 섞여서 배운 낱말이 아닌 글입니다.</p>
		<p class="note">이 모델이 다른 낱말을 쓸 때 첫 글자의 확률은 평균 {percent(RATES.first)}, 그 뒤 글자는 {percent(RATES.rest)}&#8288;였습니다. 잡음이 약할 때는 CTC가 더 많이 맞히고, 말소리의 1.5배부터는 이 모델이 더 많이 맞힙니다. 다만 이 모델은 틀린 글도 멀쩡한 낱말이라 알아차리기 어렵습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>누구의 말이든 똑같이 알아듣지는 못합니다. 같은 잡음을 섞어도 세 사람의 말을 맞힌 비율이 {percent(Math.min(...RATES.people.map((p) => p[1] / p[0])))}&#8288;에서 {percent(Math.max(...RATES.people.map((p) => p[1] / p[0])))}&#8288;까지 달랐습니다. 실제 Whisper도 억양과 사투리, 나이에 따라 정확도가 다르다고 만든 이들이 밝혔습니다.</p>
		<p>여기서 쓴 것은 영어 낱말 여덟 개와 그 번역만 배운 작은 모델이고, 소리를 1초씩 듣습니다. 선이 가지런한 것은 배울 때 어디를 들을지 이끌어 준 덕분입니다. 실제 Whisper는 30초씩 듣고 여러 나라 말을 받아쓰지만 번역은 영어로만 합니다. 말을 지어내는 일은 실제 모델에서도 일어납니다. 2024년 한 연구에서는 받아쓴 글의 약 1%에 하지 않은 말이 통째로 들어 있었고, 말 사이가 길게 끊기는 사람일수록 잦았습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2022년 오픈AI의 래드퍼드와 동료들이 발표했습니다. 웹에서 모은 68만 시간 분량의 음성과 받아쓴 글로 학습시켜, 자료마다 따로 조정하지 않아도 잘 알아듣는 음성 인식을 만들려고 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
	.sound { position: relative; }
	.cap { position: absolute; left: 0; top: 0; z-index: 1; width: 120px; display: flex; flex-direction: column; align-items: flex-start; gap: 7px; font-size: 15px; line-height: 1.35; }
	.cap b { flex: none; font-weight: 600; } .cap span { font-size: 13px; color: var(--ink2); }
	stop { stop-color: var(--paper); }
	.head { stroke: var(--ink); stroke-width: 2; }
	.sec { font-size: 13px; fill: var(--ink3); paint-order: stroke; stroke: var(--paper); stroke-width: 3px; }
	.both { display: contents; }
	.result { display: grid; grid-template-columns: 116px 1fr 1fr; gap: 0 12px; margin-top: 12px; padding-top: 9px; border-top: 1px solid var(--rule); }
	.result div { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; min-width: 0; }
	.result span { flex: 0 0 100%; font-size: 13px; line-height: 1.4; color: var(--ink2); }
	.result b { font-size: 24px; font-weight: 700; line-height: 1.35; } .result .quiet { font-size: 17px; font-weight: 500; line-height: 32px; color: var(--ink2); }
	.result em { font-style: normal; font-size: 14px; font-weight: 600; color: var(--ink2); }
	.result .good { color: var(--good-ink); } .result .bad { color: var(--err-ink); }
	.note { font-size: 14px; line-height: 1.6; color: var(--ink2); margin-top: 6px; }
	@media (max-width: 699px) {
		/* 시킬 일과 잡음을 한 줄에 놓아, 조작부가 글자 칸을 가리지 않게 한다 */
		.both { display: flex; flex: 1 0 100%; align-items: flex-end; gap: 16px; }
		.both :global(.slider) { flex: 1 1 0; min-width: 0; }
		.pick { margin-bottom: 6px; }
		.pick :global(label) { padding: 0 11px; }
		.cap { position: static; width: auto; flex-direction: row; align-items: center; margin-bottom: 4px; font-size: 14px; }
		.result { grid-template-columns: repeat(3, 1fr); gap: 0 8px; margin-top: 10px; padding-top: 7px; }
		.result div { flex-direction: column; } .result span { flex: none; } .result b { font-size: 21px; } .result .quiet { font-size: 16px; line-height: 28px; } .result em { font-size: 13px; }
	}
</style>
