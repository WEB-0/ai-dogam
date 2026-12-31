<script lang="ts">
	import { Sim, Btn, Chart, Formula, M, Player, Runner, Slider, tex, itex, fmt, josa, pct } from '#kit';
	import type { Packed } from '#kit/nn.ts';
	import { rng } from '../../kit/rng';
	import Reading from '../../worlds/memory/Reading.svelte';
	import { best, kept, Machine, score, type Hold } from '../../worlds/memory/cells';
	import { move, PEOPLE, PLACES, quiz, tale, truth } from '../../worlds/memory/tale';
	import measured from '../../worlds/memory/measured.json';
	import packed from '../../worlds/memory/lstm.json';

	const m = new Machine('lstm', packed as Packed);
	/* 칸은 맡은 사람 차례로 늘어놓았다: 민수, 유나, 태오, 나머지 */
	const N = measured.blocks.lstm, FROM = N.map((_, i) => N.slice(0, i).reduce((a, b) => a + b, 0));
	const GROUPS = N.map((n, i) => ({ name: i < 3 ? `${PEOPLE[i]} 칸` : '나머지', n })), OWNER = N.flatMap((n, i) => new Array<number>(n).fill(i));
	const mean10 = (c: number[][]) => c[0].map((_, k) => (c.reduce((s, r) => s + r[k], 0) / c.length) * 100);
	const RNN = mean10(measured.rnn), LSTM = mean10(measured.lstm);
	const STORIES = quiz(rng(7), 160), GATES = ['keep', 'write', 'show'] as const, SAMPLE = [4, 6, 15];

	let seed = $state(16);
	let to = $state<number | null>(null);
	let at = $state(6);
	let who = $state(0);
	/** 모든 문을 같은 비율로 맞춘 값(문장 하나를 읽는 동안 남는 비율, %). 기계에게 맡기면 null */
	let all = $state<number | null>(null);
	let level = $state(50);
	/** 하나씩 손으로 바꾼 문. ‘문장-묶음’ → 0(닫음) 또는 1(열어 둠) */
	let hand = $state.raw<Record<string, number>>({});
	let pos = $state<number | null>(null);

	const lines = $derived.by(() => { const s = tale(seed); return to === null ? s : s.with(0, move(0, to)); });
	const flips = $derived(Object.entries(hand).map(([k, v]) => { const [t, g] = k.split('-').map(Number); return { t, g, v }; }).filter((f) => f.t <= at));
	const hold = $derived.by((): Hold | undefined => {
		if (all === null && !Object.keys(hand).length) return undefined;
		const each = all === null ? null : Math.cbrt(all / 100), own = hand;
		return (t, j) => own[`${t}-${OWNER[j]}`] ?? each;
	});
	const steps = $derived(m.read(lines, hold));
	const end = $derived(3 * (at + 1)), read = $derived(pos ?? end);
	const cells = $derived(lines.map((_, t) => (read > 3 * t && t <= at ? steps[Math.min(read, 3 * t + 3) - 1].mem : null)));
	const answer = $derived(read >= end ? m.answer(steps[end - 1]) : null);
	const keep = (t: number, g: number) => kept(steps, t, FROM[g], FROM[g] + N[g], Math.max(1, Math.min(3, read - 3 * t)));
	const gate = (t: number, g: number) => (t === 0 ? null : { keep: keep(t, g), hand: all !== null || `${t}-${g}` in hand });
	function flip(t: number, g: number) {
		const k = `${t}-${g}`, { [k]: old, ...rest } = hand;
		hand = old === undefined ? { ...hand, [k]: kept(steps, t, FROM[g], FROM[g] + N[g]) > 0.5 ? 0 : 1 } : rest;
		if (g < 3) who = g;
		run.reset();
	}
	/** 고른 사람의 칸에서 낱말마다 문 셋이 열린 정도 */
	const open = $derived(steps.map((s) => GATES.map((g) => { let v = 0; for (let j = FROM[who]; j < FROM[who] + N[who]; j++) v += s[g]![j]; return v / N[who]; })));

	const run = new Runner({
		rate: 3,
		step() { pos = (pos ?? 0) + 1; if (pos >= end) { queueMicrotask(run.reset); return false; } },
		reset() { pos = null; }
	});
	function show(o: { at: number; all?: number; hand?: Record<string, number>; who?: number }) { seed = 16; to = null; at = o.at; all = o.all ?? null; if (o.all !== undefined) level = o.all; hand = o.hand ?? {}; who = o.who ?? 0; run.reset(); }
	const free = $derived(all === null && !Object.keys(hand).length);

	const real = $derived(truth(lines, at)), said = $derived(answer ? answer.map(best) : null);
	const known = $derived(PEOPLE.map((_, i) => i).filter((i) => real[i] >= 0));
	const ok = $derived(said ? known.filter((i) => said[i] === real[i]) : []), bad = $derived(said ? known.filter((i) => said[i] !== real[i]) : []);
	const names = (list: number[]) => list.map((i) => PEOPLE[i]).join('와 ');
	const result = $derived(!said ? '' : !bad.length ? (known.length === 1 ? `${names(ok)}의 자리를 맞힙니다.` : `${known.length === 3 ? '세 사람' : names(ok)}의 자리를 모두 맞힙니다.`)
		: bad.length === 1 ? `${names(bad)}가 ${PLACES[said[bad[0]]]}에 있다고 답합니다. 틀렸습니다. ${names(bad)}는 ${PLACES[real[bad[0]]]}에 있습니다.`
		: ok.length ? `${names(ok)}의 자리만 맞히고 ${names(bad)}의 자리는 틀립니다.` : '누구의 자리도 맞히지 못합니다.');
	/** 손으로 바꾼 문 하나가 답을 바꾸지 못했을 때의 까닭 */
	function why({ t, g, v }: { t: number; g: number; v: number }): string {
		if (g > 2 || bad.includes(g)) return '';
		const before = lines.some((l, i) => i < t && l.who === g), after = lines.some((l, i) => i >= t && i <= at && l.who === g);
		if (!before) return v ? ` ${PEOPLE[g]}가 처음 움직인 문장이라 지울 옛 자리가 없었습니다.` : ` 아직 ${PEOPLE[g]}의 자리를 적기 전이라 지울 것이 없었습니다.`;
		return v ? '' : after ? ` ${PEOPLE[g]}가 그 뒤에 움직인 자리는 새로 적었습니다.` : ' 닫기 바로 앞에 내보낸 값과 다른 칸에 남은 흔적으로 되살렸습니다.';
	}
	const last = $derived(lines[at]);
	const t0 = $derived(Math.floor((read - 1) / 3)), w0 = $derived((read - 1) % 3), line0 = $derived(lines[t0]);
	/** 식에 넣을 낱말: 재생 중에는 지금 읽는 낱말, 다 읽었으면 마지막 문장의 첫 낱말. 적힌 숫자끼리 셈이 맞도록 둘째 자리까지 반올림한 값으로 계산한다 */
	const k0 = $derived(pos === null ? 3 * at : read - 1);
	const two = (v: number) => Math.round(v * 100) / 100;
	const sums = $derived(SAMPLE.map((j) => { const f = two(steps[k0].keep![j]), c = two(k0 ? steps[k0 - 1].line![j] : 0), i = two(steps[k0].write![j]), g = two(steps[k0].fresh![j]); return { f, c, i, g, v: f * c + i * g }; }));
	/** 모든 문을 같은 비율로 맞췄을 때 처음 보는 이야기에서 맞힌 비율 */
	const same = $derived(all === null ? null : score(m, STORIES, () => Math.cbrt(all! / 100)));
	const series = $derived([{ name: 'RNN', data: RNN, tone: 'ink3' as const, dash: true }, { name: 'LSTM', data: LSTM, tone: 'model' as const }, ...(same ? [{ name: `모든 문을 ${all}%로`, data: same.by.map((v) => v * 100), tone: 'hand' as const }] : [])]);
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '문(눌러 여닫기)', mark: 'line' },
		{ tone: 'hand', text: '손으로 바꾼 문', mark: 'line' },
		{ tone: 'model', text: '양수', mark: 'square' },
		{ tone: 'err', text: '음수', mark: 'square' }
	]}
	predict={{
		ask: '유나가 병원으로 옮겨 갔다는 문장을 읽습니다. 기계는 기억 24칸을 어떻게 다룰까요?',
		options: ['모두 지우고 새로 적는다', '유나의 자리가 적힌 칸만 지우고 새로 적는다', '지우지 않고 빈칸을 찾아 적는다'],
		answer: 1,
		because: '이 문장에서 유나 칸은 앞의 기억을 거의 다 지우고, 민수 칸과 태오 칸은 90%쯤 남깁니다. 어느 칸에 누구를 적을지는 사람이 정해 주지 않았습니다.',
		check: '띠를 가로막은 문을 찾아보세요. 유나가 움직인 문장에서는 유나 칸의 문이, 태오가 움직인 문장에서는 태오 칸의 문이 닫혀 있습니다.'
	}}
	tries={[
		{ title: '민수 칸의 문 하나 닫기', look: '태오가 학교에 간 문장에서 민수 칸의 문을 닫았습니다. 거기서 세로줄이 끊기고, 민수도 태오처럼 학교에 있다고 답합니다.', run: () => show({ at: 6, hand: { '5-0': 0 } }) },
		{ title: '유나 칸을 못 지우게 하기', look: '유나가 병원으로 옮긴 문장에서 유나 칸의 문을 열어 두었습니다. 옛 자리가 그대로 남아 유나가 아직 공원에 있다고 답합니다.', run: () => show({ at: 6, hand: { '6-1': 1 }, who: 1 }) },
		{ title: '모든 문을 닫아 두기', look: '문장마다 앞의 기억이 모두 지워집니다. 방금 움직인 태오만 맞힙니다. 그래프의 주황 줄은 RNN보다도 빨리 떨어집니다.', run: () => show({ at: 8, all: 0 }) },
		{ title: '모든 문을 열어 두기', look: '아무것도 지우지 않습니다. 맨 먼저 적힌 민수만 맞히고, 빵집으로 옮긴 태오는 아직 학교에 있다고 답합니다. 주황 줄은 거꾸로 방금 움직인 쪽이 낮습니다.', run: () => show({ at: 8, all: 100, who: 2 }) }
	]}
	change={{ from: 'rnn', text: '기억을 통째로 다시 계산하지 않고, 칸마다 문을 달아 앞의 값을 얼마나 남길지 정합니다.' }}
	pre="식 옆의 그래프에서 RNN과 LSTM의 줄(저마다 기계 10대가 처음 보는 이야기 4,000편을 읽은 평균), GRU와 48칸 RNN, 120문장짜리 이야기에서 맞힌 비율"
>
	{#snippet intro()}
		<p><span class="long">RNN처럼 이야기를 한 낱말씩 읽으며 세 사람의 자리를 기억합니다.</span> 기억 칸마다 문이 있어, 닫히면 앞의 기억이 지워지고 열려 있으면 아래로 그대로 이어집니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="fit"><Reading {lines} bind:at {cells} {answer} title="기억 24칸" groups={GROUPS} group={who} ongroup={(g) => (who = g)} {gate} ongate={flip} narrow reading={pos === null ? null : read - 1}
			onat={() => run.reset()} onplace={(p) => { to = p; run.reset(); }}>
			{#snippet sideHead()}<span class="top">{PEOPLE[who]} 칸의 문 세 개(진할수록 열림)</span><span class="gates tag"><span>남기기</span><span>쓰기</span><span>내보내기</span></span>{/snippet}
			{#snippet side(t)}
				<span class="gates" role="img" aria-label="{PEOPLE[who]} 칸의 문이 낱말마다 열린 정도. 남기기 {[0, 1, 2].map((w) => pct(open[3 * t + w][0])).join(', ')}. 쓰기 {[0, 1, 2].map((w) => pct(open[3 * t + w][1])).join(', ')}. 내보내기 {[0, 1, 2].map((w) => pct(open[3 * t + w][2])).join(', ')}">
					{#each GATES as g, i (g)}<span>{#each [0, 1, 2] as w (w)}<i class={{ mine: i === 0 && t > 0 && (all !== null || `${t}-${who}` in hand) }} style:--v="{read > 3 * t + w ? (open[3 * t + w][i] * 100).toFixed(0) : 0}%"></i>{/each}</span>{/each}
				</span>
			{/snippet}
		</Reading></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 읽기" step="한 낱말" reset="끝까지" />
		<div class="one">
			<Slider label="모든 문의 남기는 비율" bind:value={level} min={0} max={100} step={10} f={(v) => (all === null ? '기계가 정함' : v + '%')} ends={['모두 지우기', '모두 남기기']} onchange={() => { all = level; hand = {}; run.reset(); }} />
			<Btn disabled={free} onclick={() => { all = null; hand = {}; run.reset(); }}>되돌리기</Btn>
		</div>
	{/snippet}

	{#snippet now()}
		{#if !said}
			<p>{josa(`‘${line0.words[w0]}’`, '을')} 읽었습니다. {t0 === 0 && w0 !== 1 ? '아직 지우거나 남길 앞의 기억이 없습니다.' : line0.who >= 0 && w0 === 0 ? `${PEOPLE[line0.who]} 칸은 앞의 기억을 ${pct(keep(t0, line0.who))}${keep(t0, line0.who) < 0.5 ? '만' : ''} 남깁니다.` : line0.who >= 0 && w0 === 1 ? `${PEOPLE[line0.who]} 칸에 새 자리를 적습니다.` : `앞의 기억을 민수 칸은 ${pct(keep(t0, 0))}, 유나 칸은 ${pct(keep(t0, 1))}, 태오 칸은 ${pct(keep(t0, 2))} 남깁니다.`}</p>
		{:else if all !== null}
			<p>모든 문을 <b class="num">{all}%</b>로 맞췄습니다. {all === 0 ? '문장을 읽을 때마다 앞의 기억이 모두 지워집니다.' : all === 100 ? '아무것도 지우지 않아 새 자리가 옛 자리 위에 겹쳐 쌓입니다.' : `문장을 하나 읽을 때마다 앞의 기억이 ${all}%로 줄어듭니다.`}</p>
			<p>{result}</p>
			<p>처음 보는 이야기 {STORIES.length}편에서 재면 <b class="num">{pct(same!.all)}</b>를 맞힙니다. 문을 기계에게 맡기면 100%입니다.</p>
		{:else if flips.length}
			<p>{flips.length === 1 ? `‘${lines[flips[0].t].words.join(' ')}’에서 ${flips[0].g < 3 ? PEOPLE[flips[0].g] : '나머지'} 칸의 문을 손으로 ${flips[0].v ? '열었습니다' : '닫았습니다'}.` : `문 ${flips.length}개를 손으로 바꿨습니다.`}</p>
			<p>{result}{flips.length === 1 ? why(flips[0]) : ''}</p>
		{:else}
			<p>{result}</p>
			{#if at > 0}<p>방금 읽은 {last.who < 0 ? '풍경 문장에서 앞의 기억을 ' : '문장에서 앞의 기억을 '}{[last.who, ...[0, 1, 2].filter((i) => i !== last.who)].filter((i) => i >= 0).map((i) => `${PEOPLE[i]} 칸은 ${pct(keep(at, i))}`).join(', ')} 남겼습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>세로줄 하나가 기억 칸 하나이고, 그 값은 위에서 아래로 내려옵니다. 낱말을 읽을 때마다 문 세 개가 0%에서 100% 사이로 열려, 앞의 값을 얼마나 남길지, 새 내용을 얼마나 쓸지, 밖으로 얼마나 내보낼지 정합니다. <span class="long">그림 오른쪽 표에 그 열린 정도가 있습니다. 한 문장에 세 칸씩인 것은 낱말이 셋이기 때문입니다.</span></p>
		<p>남기는 문의 본래 이름은 ‘잊기 문(forget gate)’입니다. 이름과 거꾸로 1이면 다 남기고 0이면 다 지웁니다. 어느 낱말에서 문을 닫을지는 배우면서 스스로 정했습니다. 화면에는 같은 사람을 맡은 칸끼리 모아 그렸고, 누구를 맡았는지 뚜렷하지 않은 칸은 ‘나머지’에 넣었습니다.</p>
		<p>GRU는 문을 두 개로 줄여, 쓰는 비율이 1에서 남기는 비율을 뺀 값으로 저절로 정해집니다. 이 문제에서는 GRU 열 대도 모두 100%를 맞혔습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\hand{f_t}=\sigma(W_f\,x_t+U_f\,h_{t-1}+b_f)`} say="남기는 비율 f t는 방금 읽은 낱말과 바로 앞의 기억에 가중치를 곱해 더한 값을 시그모이드에 넣은 것">
			<M t={itex`\hand{f}`} />가 남기는 비율입니다. 방금 읽은 낱말 <M t={itex`x`} />와 바로 앞에서 내보낸 값 <M t={itex`h`} />에 배운 가중치 <M t={itex`W,U`} />를 곱해 더하고, <M t={itex`\sigma`} />가 그 합을 0과 1 사이로 누릅니다. <M t={itex`b`} />는 늘 더하는 값입니다. 쓰는 비율 <M t={itex`i`} />와 내보내는 비율 <M t={itex`o`} />도 가중치만 다른 같은 식입니다.
		</Formula>
		<Formula html={tex`\model{c_t}=\hand{f_t}\,c_{t-1}+i_t\,g_t\qquad h_t=o_t\tanh(c_t)`} say="새 기억 c t는 남기는 비율에 앞의 기억을 곱하고, 쓰는 비율에 새 내용을 곱해 더한 값. 내보내는 값 h t는 내보내는 비율에 c t의 하이퍼볼릭 탄젠트를 곱한 값">
			<M t={itex`\model{c}`} />는 기억 칸의 값, <M t={itex`g`} />는 방금 읽은 낱말로 만든 새 내용입니다. 띠에는 <M t={itex`\model{c}`} />를 <M t={itex`\tanh`} />로 눌러 −1과 1 사이로 만든 값을 칠했습니다. 내보낸 <M t={itex`h`} />는 답을 고르고 다음 낱말의 문을 계산하는 데 씁니다. 아래는 ‘{lines[Math.floor(k0 / 3)].words[k0 % 3]}’{josa(lines[Math.floor(k0 / 3)].words[k0 % 3], '을').slice(-1)} 읽을 때 칸 셋의 계산입니다.
			<span class="sums">
				{#each sums as s, i (i)}<span>{PEOPLE[i]} 칸 하나</span><span class="num"><b class="k-hand">{fmt(s.f, 2)}</b> × {s.c < 0 ? `(${fmt(s.c, 2)})` : fmt(s.c, 2)} + {fmt(s.i, 2)} × {s.g < 0 ? `(${fmt(s.g, 2)})` : fmt(s.g, 2)} = <b class="k-model">{fmt(s.v, 2)}</b></span>{/each}
			</span>
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="움직인 뒤 지나간 문장 수에 따라 자리를 맞힌 비율" height={290} x={[0, 11]} y={[0, 100]} xlabel="그 사람이 움직인 뒤 지나간 문장" ylabel="맞힌 비율 (%)" fy={(v) => fmt(v, 0) + '%'} hline={{ at: 12.5, text: '아무 데나 찍으면 12.5%' }} {series} />
	{/snippet}

	{#snippet limit()}
		<p>문을 계산하느라 가중치가 5,124개로, RNN의 두 배가 넘습니다. 가중치 수를 비슷하게 맞춘 48칸짜리 RNN과 견주면 열한 문장 뒤에는 100%와 {pct(measured.rnn48.by[11])}, 120문장 뒤에는 {pct(measured.long.lstm)}와 {pct(measured.rnn48.long)}입니다. 앞 낱말의 계산이 끝나야 다음 낱말을 읽을 수 있다는 점은 RNN과 같습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>호흐라이터와 슈미트후버가 순환 신경망이 오래전 정보를 잘 배우지 못하는 문제를 풀려고 1995년에 보고서로 먼저 내고, 고쳐서 1997년 학술지에 발표했습니다. 호흐라이터가 1991년에 분석한 대로, 배울 때 되돌려 보내는 오차 신호가 앞쪽으로 갈수록 줄어드는 것이 원인이라고 보았습니다. 남기는 문은 1999년에 게르스와 슈미트후버, 커민스가 더했고, GRU는 2014년 조경현 연구진이 번역에 쓰려고 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.top { display: block; padding-left: 4px; }
	.gates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; width: 100%; height: 100%; padding: 0 0 0 4px; }
	.gates > span { display: flex; min-width: 0; }
	.gates i { flex: 1; margin-right: 1.5px; background: color-mix(in srgb, var(--model) var(--v), var(--paper2)); }
	.gates i.mine { background: color-mix(in srgb, var(--hand) var(--v), var(--paper2)); }
	.tag { font-size: 12px; height: auto; font-weight: 400; white-space: nowrap; }
	.sums { display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; margin-top: 8px; }
	.sums .num { white-space: nowrap; }
	/* 폭 360px 휴대전화에서도 막대와 단추가 한 줄에 들어, 조작부가 화면 아래에 붙어 있게 */
	.one { display: flex; flex: 1 1 300px; align-items: flex-end; gap: 14px; min-width: 0; }
	.one > :global(:first-child) { flex: 1 1 0; min-width: 0; }
	/* 휴대전화 첫 화면에서 답 줄까지 보이도록 */
	@media (max-width: 700px) {
		.long { display: none; }
		.fit :global(.reading) { --rh: 26px; }
		.fit :global(.grip) { min-height: 28px; }
	}
</style>
