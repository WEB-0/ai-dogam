<script lang="ts">
	import { Sim, Btn, Chart, Choice, Formula, Handle, M, Player, Plot, Runner, screen, tex, itex, fmt, int, josa, pct } from '#kit';
	import type { Packed } from '#kit/nn.ts';
	import Reading from '../../worlds/memory/Reading.svelte';
	import { best, Machine } from '../../worlds/memory/cells';
	import { LENGTH, move, PEOPLE, PLACES, tale, truth } from '../../worlds/memory/tale';
	import measured from '../../worlds/memory/measured.json';
	import packed from '../../worlds/memory/mamba.json';
	import plain from '../../worlds/memory/still.json';
	import lstm from '../../worlds/memory/lstm.json';
	import Far from './Far.svelte';
	import { left, LONG, longer, Mamba, merge, pairs, rounds } from './algo';

	const PICKY = new Mamba(packed as Packed, 20), STILL = new Mamba(plain as Packed, 8), LSTM = new Machine('lstm', lstm as Packed);
	/* 맘바의 칸은 맡은 사람 차례로 늘어놓았다: 민수, 유나, 태오, 나머지 */
	const N = measured.blocks.mamba, OWNER = N.flatMap((n, i) => new Array<number>(n).fill(i));
	const GROUPS = $derived(N.map((n, i) => ({ name: i < 3 ? PEOPLE[i] + (screen.wide ? ' 칸' : '') : '나머지', n }))), WHOLE = [{ name: '기억 24칸', n: 24 }];
	const fade = measured.fade, along = (v: number[]) => fade.at.map((t, i) => [t, v[i] * 100] as [number, number]), end = (v: number[]) => pct(v[v.length - 1]);

	let seed = $state(16);
	let to = $state<number | null>(null);
	let size = $state<'short' | 'long'>('short');
	let at = $state(5);
	let way = $state<'turn' | 'once'>('turn');
	/** 낱말마다 고르는 맘바인가, 똑같이 써넣게 묶어 가르친 기계인가 */
	let picky = $state(true);
	let pick = $state({ t: 5, w: 0 });
	/** 재생할 때: 차례로 읽으면 읽은 낱말 수, 한꺼번에 읽으면 합친 횟수. null 이면 다 읽은 모습 */
	let pos = $state<number | null>(null);

	const m = $derived(picky ? PICKY : STILL), once = $derived(way === 'once'), long = $derived(size === 'long');
	const short = $derived.by(() => { const s = tale(seed); return to === null ? s : s.with(0, move(0, to)); });
	const lines = $derived(long ? longer(short, seed) : short);
	const plan = $derived(m.plan(lines)), steps = $derived(m.run(plan));
	/** 묻는 자리까지의 낱말 수, 지금까지 읽은 낱말 수 */
	const n = $derived(3 * (at + 1)), seen = $derived(pos === null || once ? n : pos);
	const layers = $derived(once && pos !== null ? merge(plan.slice(0, n)) : null);
	const mem = $derived((t: number) => {
		if (t > at || seen <= 3 * t) return null;
		return layers ? m.shade(layers[Math.min(pos!, layers.length - 1)][3 * t + 2]) : steps[Math.min(seen, 3 * t + 3) - 1].mem;
	});
	const cells = $derived(lines.map((_, t) => mem(t)));
	/** 낱말마다 써넣은 비율. 맘바는 세 사람의 칸 가운데 가장 많이 써넣은 묶음 g 의 평균, 고르지 않는 기계는 24칸의 평균 */
	const share = $derived(plan.map(({ write }) => {
		const by = [0, 0, 0], all = write.reduce((s, v) => s + v, 0) / write.length;
		if (!picky) return { g: -1, v: all };
		OWNER.forEach((g, j) => { if (g < 3) by[g] += write[j] / N[g]; });
		return { g: best(by), v: Math.max(...by) };
	}));
	const mark = $derived((t: number, w: number) => (3 * t + w < seen ? share[3 * t + w].v : null));
	const answer = $derived(pos === null ? m.answer(steps[n - 1]) : null);
	const other = $derived(long ? LSTM.read(lines) : null), rival = $derived(other && pos === null ? LSTM.answer(other[n - 1]) : null);

	const run = new Runner({
		rate: 4,
		step() {
			const last = once ? rounds(n) : n, by = once ? 1 : long ? 3 : 1;
			pos = pos === null ? (once ? 0 : by) : pos + by;
			if (pos >= last) { queueMicrotask(run.reset); return false; } // 다 읽으면 바로 다시 틀 수 있게
		},
		reset() { pos = null; }
	});
	const fresh = () => { run.reset(); run.rate = way === 'once' ? 1.4 : size === 'long' ? 24 : 4; };
	function show(o: { at: number; size?: 'short' | 'long'; to?: number; way?: 'turn' | 'once'; picky?: boolean; play?: boolean }) {
		seed = 16; at = o.at; size = o.size ?? 'short'; to = o.to ?? null; way = o.way ?? 'turn'; picky = o.picky ?? true; pick = { t: 5, w: 0 }; fresh(); if (o.play) run.play();
	}

	const real = $derived(truth(lines, at)), known = $derived([0, 1, 2].filter((i) => real[i] >= 0));
	const verdict = $derived.by(() => {
		if (!answer) return '';
		const said = answer.map(best), bad = known.filter((i) => said[i] !== real[i]), who = bad[0];
		const twin = PEOPLE.findIndex((_, i) => i !== who && real[i] === said[who]);
		if (!bad.length) return known.length === 3 ? '세 사람의 자리를 모두 맞힙니다.' : `${known.map((i) => PEOPLE[i]).join('와 ')}의 자리를 ${known.length > 1 ? '모두 ' : ''}맞힙니다.`;
		return bad.length > 1 ? `${bad.map((i) => PEOPLE[i]).join('와 ')}의 자리를 틀립니다.` : `${PEOPLE[who]}가 ${PLACES[said[who]]}에 있다고 답합니다. 틀렸습니다. ${twin >= 0 && !long ? `${josa(PLACES[said[who]], '은')} ${PEOPLE[twin]}가 간 곳입니다.` : ''}`;
	});
	const lstmOk = $derived(rival ? known.every((i) => best(rival[i]) === real[i]) : false), ownOk = $derived(answer ? known.every((i) => best(answer[i]) === real[i]) : false);

	/* 칸 하나의 계산. 고른 낱말이 많이 바꾸면서도 앞의 값이 함께 남은 칸을 보인다 */
	let mine = $state<{ key: string; g: number } | null>(null);
	const toy = $derived.by(() => {
		const i = 3 * pick.t + pick.w, { write, fresh: v } = plan[i], h = i ? steps[i - 1].out : new Float64Array(24), key = `${seed} ${to} ${picky} ${i}`;
		const mixed = (k: number) => write[k] * (1 - write[k]) * Math.abs(v[k] - h[k]); const its = [...write.keys()].filter((k) => !picky || share[i].v < 0.05 || OWNER[k] === share[i].g), j = its.reduce((a, k) => (mixed(k) > mixed(a) ? k : a));
		const g = Math.round((mine?.key === key ? mine.g : write[j]) * 100) / 100, a = Math.round(h[j] * 10) / 10, b = Math.round(v[j] * 10) / 10, gap = Math.max(0.1, Math.abs(b - a)), lo = Math.min(a, b);
		return { key, g, a, b, now: a + (b - a) * g, box: [lo - gap * 0.06, lo + gap * 1.2] as [number, number], name: picky ? (OWNER[j] < 3 ? `${PEOPLE[OWNER[j]]} 칸 하나` : '나머지 칸 하나') : '칸 하나' };
	});
	const sign = (v: number) => (v < 0 ? `(${fmt(v, 1)})` : fmt(v, 1));
	const word = $derived(lines[pick.t].words[pick.w]), it = $derived(share[3 * pick.t + pick.w]), w0 = $derived(seen ? lines[Math.floor((seen - 1) / 3)].words[(seen - 1) % 3] : ''), s0 = $derived(share[Math.max(0, seen - 1)]);
</script>

{#snippet tally()}
	<span class="tally"><span><i class="one"></i>{picky ? '맘바' : '이 기계'} <b class="num">{int(seen)}</b>번</span><span><i class="look"></i>셀프 어텐션 <b class="num">{int(pairs(seen))}</b>번</span></span>
{/snippet}

<Sim
	legend={[
		{ tone: 'model', text: '써넣는 비율', mark: 'line' },
		{ tone: 'hand', text: '묻는 자리', mark: 'line' },
		{ tone: 'model', text: '양수', mark: 'square' },
		{ tone: 'err', text: '음수', mark: 'square' }
	]}
	predict={{
		ask: '이야기가 두 배로 길어집니다. 낱말마다 앞의 낱말을 모두 다시 보는 셀프 어텐션은 할 일이 몇 배쯤으로 늘까요?',
		options: ['두 배', '세 배', '네 배'],
		answer: 2,
		because: '낱말 수가 두 배가 되고, 낱말 하나가 다시 볼 낱말도 두 배쯤이 되니 곱하면 네 배쯤입니다. 맘바는 낱말마다 기억을 한 번 고칠 뿐이라 두 배만 늘어납니다.',
		check: '주황 줄을 맨 아래까지 끌어 보세요. 낱말이 18개에서 36개가 되면 회색 칸은 171개에서 666개가 됩니다.'
	}}
	tries={[
		{ title: '글을 두 배로 늘리기', look: '여섯 문장에서 열두 문장이 되었습니다. 파란 칸은 18개에서 36개로 두 배, 회색 칸은 171개에서 666개로 3.9배가 되었습니다. 맘바는 맨 처음에 나온 민수의 자리도 맞힙니다.', run: () => show({ at: LENGTH - 1 }) },
		{ title: '120문장을 한꺼번에 읽히기', look: '한 번 합칠 때마다 기억의 세로줄이 두 배로 길어져, 낱말 360개를 9번 만에 다 읽습니다. LSTM은 앞 낱말이 끝나야 다음 낱말을 읽으니 360번을 기다립니다.', run: () => show({ at: LONG - 1, size: 'long', way: 'once', play: true }) },
		{ title: '고르지 않는 기계로 바꾸기', look: '모든 낱말을 같은 비율로 써넣게 묶어 두고 똑같이 가르친 기계입니다. 바람이 불었다는 말까지 다 적느라 민수의 자리가 묻혔습니다. 태오가 방금 간 공원을 민수의 자리라고 답합니다.', run: () => show({ at: LENGTH - 1, picky: false }) },
		{ title: '120문장 뒤에 틀리는 이야기', look: `첫 문장을 ‘빵집에’로 바꿨습니다. 민수 칸의 색이 아래로 갈수록 옅어지고, 맘바는 민수가 놀이터에 있다고 답합니다. LSTM은 맞힙니다. 기계 열 대씩으로 재니, 이만큼 뒤에 맘바는 평균 ${end(fade.mamba)}, LSTM은 평균 ${end(fade.lstm)}를 맞혔습니다.`, run: () => show({ at: LONG - 1, size: 'long', to: 6 }) }
	]}
	change={{ from: 'lstm', text: '써넣는 비율을 정할 때 앞의 기억을 보지 않으므로, 모든 낱말을 한꺼번에 계산할 수 있습니다.' }}
	data="이야기 (직접 만듦, CC0)"
	pre="기계의 가중치(12문장짜리 이야기로 미리 배움), 식 옆의 그래프와 해 보기와 ‘한계’에 나오는 비율(기계 10대씩, 36칸 맘바는 5대가 처음 보는 이야기 400편을 읽은 평균)"
>
	{#snippet intro()}
		<p>요즘 언어 모델의 셀프 어텐션은 낱말마다 앞의 낱말을 모두 다시 봅니다. 맘바는 돌아보지 않고 기억 24칸만 고칩니다. 얼마나 써넣을지는 낱말마다 고릅니다.</p>
	{/snippet}

	{#snippet stage()}
		{#if long}
			<Far {lines} bind:at seen={Math.ceil(seen / 3)} {mem} write={(i) => (i < seen ? share[i].v : 0)} groups={picky ? GROUPS : WHOLE} {tally} onat={fresh} onplace={(p) => { to = p; fresh(); }}
				answers={[{ name: picky ? '맘바' : '고르지 않는 기계', p: answer }, { name: 'LSTM', p: rival }]} />
		{:else}
			<Reading --side-small="18%" --gap-small="7px" {lines} bind:at {cells} {answer} title="기억 24칸" groups={picky ? GROUPS : undefined} {mark} reading={pos === null || once ? null : pos - 1} picked={pick} onat={fresh}
				onpick={(t, w) => (pick = { t, w })} onplace={(p) => { to = p; fresh(); }} sideHead={tally}>
				{#snippet side(t)}
					<span class="stairs" role="img" aria-label="맘바는 낱말마다 한 번. 셀프 어텐션이라면 이 문장의 낱말 셋이 자기까지 {3 * t + 1}개, {3 * t + 2}개, {3 * t + 3}개를 본다">
						{#each [0, 1, 2] as w (w)}{#if 3 * t + w < seen}<i class="one"></i><i class={['all', { me: pick.t === t && pick.w === w }]} style:--k={3 * t + w + 1}></i>{/if}{/each}
					</span>
				{/snippet}
			</Reading>
		{/if}
	{/snippet}

	{#snippet controls()}
		<Player {run} play={once ? '한꺼번에 읽기' : '처음부터 읽기'} step={once ? '한 번 합치기' : long ? '한 문장' : '한 낱말'} reset="끝까지" />
		<div class="set">
			<Choice label="읽는 방법" hideLabel bind:value={way} options={[{ value: 'turn', label: '차례로' }, { value: 'once', label: '한꺼번에' }]} onchange={fresh} />
			<Choice label="이야기의 길이" hideLabel bind:value={size} options={[{ value: 'short', label: '12문장' }, { value: 'long', label: '120문장' }]} onchange={() => { at = (size === 'long' ? LONG : LENGTH) - 1; fresh(); }} />
			{#if picky}<Btn onclick={() => { seed++; to = null; fresh(); }}>다른 이야기</Btn>{:else}<Btn onclick={() => { picky = true; fresh(); }}>맘바로 돌아가기</Btn>{/if}
		</div>
	{/snippet}

	{#snippet now()}
		{#if pos !== null && once}
			{#if pos === 0}<p>낱말 {n}개의 써넣는 비율과 새 내용이 한꺼번에 나왔습니다. 아직 낱말끼리 합치지 않았습니다.</p>
			{:else}<p><b class="num">{pos}번</b> 합쳤습니다. 낱말마다 자기까지 낱말 {2 ** pos}개를 읽은 기억이 되었습니다.</p><p>앞쪽 낱말 {Math.min(n, 2 ** pos)}개는 벌써 다 읽은 셈입니다. 낱말은 모두 {n}개입니다.</p>{/if}
		{:else if pos !== null && long}
			<p>{Math.ceil(seen / 3)}번째 문장까지 읽었습니다. 차례로 읽으니 앞 낱말이 끝나야 다음 낱말로 넘어갑니다.</p>
		{:else if pos !== null}
			<p>{josa(`‘${w0}’`, '을')} 읽었습니다. {!picky ? `다른 낱말과 똑같이 칸마다 평균 ${pct(s0.v)}를 써넣습니다.` : s0.v > 0.05 ? `${PEOPLE[s0.g]} 칸에 평균 ${pct(s0.v)}를 써넣습니다.` : '기억에 거의 써넣지 않고 지나갑니다.'}</p>
		{:else}
			{#if once}<p><b class="num">{rounds(n)}번</b> 합쳐서 낱말 {n}개를 다 읽었습니다. 차례로 읽으면 {n}번 걸릴 일이고, 기억에 남은 값은 똑같습니다.</p>
			{:else}<p>낱말 {n}개를 읽었습니다. {picky ? '맘바' : '이 기계'}는 기억을 <b class="num">{n}번</b> 고쳤습니다. 셀프 어텐션이라면 낱말을 둘씩 <b class="num">{int(pairs(n))}번</b> 견줍니다.</p>{/if}
			{#if long}
				<p>{verdict}{lstmOk && !ownOk ? ' LSTM은 맞힙니다.' : lstmOk ? ' LSTM도 맞힙니다.' : ''}</p>
				{#if picky}<p>민수 칸에는 첫 문장을 읽고 적은 값의 <b class="num">{pct(left(plan, at, 0, N[0]))}</b>가 남았습니다.</p>{/if}
			{:else}
				<p>{verdict}</p>
				{#if pick.t <= at}<p>{josa(`‘${word}’`, '을')} 읽을 때는 {!picky ? `다른 낱말과 똑같이 칸마다 평균 ${pct(it.v)}를 써넣었습니다.` : it.v > 0.05 ? `${PEOPLE[it.g]} 칸에 평균 ${pct(it.v)}를 써넣었습니다.` : '기억에 거의 써넣지 않았습니다.'}</p>{/if}
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>낱말을 읽을 때마다 칸마다 써넣는 비율을 정합니다. 60%를 써넣으면 앞의 기억은 40%만 남습니다. 이름과 곳은 그 사람을 맡은 칸에 많이 써넣고 풍경은 거의 써넣지 않습니다. 어느 칸이 누구를 맡고 무엇을 흘려 읽을지는 배우면서 정해졌습니다. 화면에는 같은 사람을 맡은 칸끼리 모아 그렸습니다.</p>
		<p>LSTM의 문은 앞의 기억도 보고 여닫으니 차례를 기다려야 합니다. 맘바는 낱말만 보고 비율을 정하므로 모든 낱말의 비율이 한꺼번에 나옵니다. 그다음 이웃한 낱말의 계산을 둘씩 합치고, 합친 것끼리 또 합칩니다. 덮는 낱말이 두 배씩 늘어 360개도 9번이면 됩니다. 계산을 모두 더하면 오히려 많지만, 여럿을 한꺼번에 계산하는 그래픽 카드에서는 긴 글로도 빨리 배웁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\hand{g_t}=\sigma(D\,u_t+d)`} say="써넣는 비율 g t는 지금 낱말과 바로 앞 낱말 둘을 섞은 u t에 가중치 D를 곱하고 d를 더해 시그모이드에 넣은 값">
			<M t={itex`\hand{g_t}`} />가 써넣는 비율입니다. <M t={itex`u_t`} />는 지금 낱말과 바로 앞 낱말 둘을 섞은 숫자 묶음이고, <M t={itex`\sigma`} />는 결과를 0과 1 사이로 눌러 줍니다. LSTM의 식과 달리 앞의 기억 <M t={itex`h_{t-1}`} />이 들어 있지 않습니다.
		</Formula>
		<Formula html={tex`\model{h_t}=(1-\hand{g_t})\,h_{t-1}+\hand{g_t}\,v_t`} say="새 기억 h t는 앞의 기억에 1 빼기 g를 곱한 값과 새 내용 v에 g를 곱한 값의 합">
			<M t={itex`\model{h_t}`} />는 기억, <M t={itex`v_t`} />는 새 내용입니다. 이런 계산 둘을 잇달아 하면 다시 같은 꼴의 계산 하나가 되어, 낱말끼리 먼저 합쳐 둘 수 있습니다. 아래는 {josa(`‘${word}’`, '을')} 읽을 때 {toy.name}의 계산입니다. 주황 점을 끌면 써넣는 비율이 바뀝니다.
		</Formula>
		<div class="toy">
			<Plot x={toy.box} y={[0, 1]} axes={false} aspect={5} maxHeight={74} label="앞의 기억과 새 내용 사이에 놓이는 새 기억">
				{#snippet children(s)}
					<line x1={s.x(toy.a)} x2={s.x(toy.b)} y1="22" y2="22" />
					<circle cx={s.x(toy.a)} cy="22" r="5" /><rect x={s.x(toy.b) - 5} y="17" width="10" height="10" />
					<text x={s.x(toy.a) + (toy.a <= toy.b ? -5 : 5)} y="56" text-anchor={toy.a <= toy.b ? 'start' : 'end'}>앞의 기억 {fmt(toy.a, 1)}</text>
					<text x={s.x(toy.b) + (toy.a <= toy.b ? 5 : -5)} y="56" text-anchor={toy.a <= toy.b ? 'end' : 'start'}>새 내용 {fmt(toy.b, 1)}</text>
					<Handle {s} x={toy.now} y={s.iy(22)} axis="x" bx={[toy.a, toy.b]} label="새 기억. 써넣는 비율 {pct(toy.g)}" text={pct(toy.g)} onmove={(p) => (mine = { key: toy.key, g: toy.a === toy.b ? 0 : (p.x - toy.a) / (toy.b - toy.a) })} />
				{/snippet}
			</Plot>
			<p class="num">{fmt(1 - toy.g, 2)} × {sign(toy.a)} + <b class="k-hand">{fmt(toy.g, 2)}</b> × {sign(toy.b)} = <b class="k-model">{fmt(toy.now, 1)}</b></p>
		</div>
		<Formula html={tex`1+2+\cdots+\hand{n}=\frac{\hand{\live{n}{18}}\times\live{m}{19}}{2}=\live{p}{171}`} live={{ n, m: n + 1, p: int(pairs(n)) }} say="1부터 n까지 더한 값은 n 곱하기 n 더하기 1을 2로 나눈 것">
			셀프 어텐션이 견줄 짝의 수입니다. <M t={itex`n`} />번째 낱말은 자기까지 <M t={itex`n`} />개를 보기 때문입니다. <M t={itex`n`} />이 두 배가 되면 네 배쯤 커집니다. 맘바가 기억을 고치는 횟수는 <M t={itex`n`} />번입니다. 한 번에 드는 계산은 서로 다르므로, 여기서는 늘어나는 모양만 견줍니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="민수가 움직인 뒤 지나간 문장 수에 따라 민수의 자리를 맞힌 비율" height={320} x={[0, 119]} y={[0, 100]} xlabel="민수가 움직인 뒤 지나간 문장" ylabel="맞힌 비율 (%)" fy={(v) => fmt(v, 0) + '%'}
			hline={{ at: 12.5, text: '아무 데나 찍으면 12.5%' }} vline={{ at, text: '지금' }}
			series={[{ name: '맘바', data: along(fade.mamba), tone: 'model' }, { name: 'LSTM', data: along(fade.lstm), tone: 'ink' }, { name: '고르지 않는 기계', data: along(fade.still), tone: 'c4' }, { name: 'RNN', data: along(fade.rnn), tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>빠르다고 늘 나은 것은 아닙니다. 12문장짜리 이야기로 배운 맘바 열 대는 119문장 뒤에 평균 {end(fade.mamba)}를 맞혀 LSTM 열 대의 {end(fade.lstm)}보다 낮았습니다. 칸을 36개로 늘려 가중치 수를 LSTM과 맞춘 다섯 대도 평균 {pct(measured.mamba36.long)}였습니다. LSTM은 제 기억을 보고 옅어진 칸을 다시 채우는데, 맘바는 기억을 보지 않으니 채우지 못합니다.</p>
		<p>읽은 글을 정해진 칸에 눌러 담으므로, 앞의 글을 글자 그대로 되풀이하는 일은 지나간 낱말을 모두 들고 있는 셀프 어텐션보다 약한 편입니다.</p>
		<p>여기 있는 것은 칸마다 숫자 하나만 기억하는 한 층짜리입니다. 논문의 맘바는 칸마다 숫자를 16개씩 기억하고, 이런 층을 수십 개 쌓습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2023년 12월 앨버트 구와 트리 다오가 발표했습니다. 셀프 어텐션으로 만든 트랜스포머보다 긴 자료를 빠르게 다루려는 것이었습니다. 바탕은 지금까지의 일을 정해진 수의 칸에 담아 이어 가는 상태 공간 모델입니다. 앞서 나온 상태 공간 모델 S4는 무엇이 들어오든 같은 비율로 섞었는데, 맘바는 들어온 내용에 따라 무엇을 남길지 고르게 했습니다.</p>
	{/snippet}
</Sim>

<style>
	.tally { display: flex; flex-wrap: wrap; gap: 0 14px; line-height: 1.45; white-space: nowrap; }
	.tally b { font-size: 16px; color: var(--ink); }
	.tally i { display: inline-block; width: 10px; height: 10px; margin-right: 5px; }
	.look, .all { --grey: color-mix(in srgb, var(--ink3) 45%, var(--paper)); background: var(--grey); }
	.one { background: var(--model); }
	/* 낱말 하나가 한 줄. 왼쪽 파란 칸이 맘바의 일 하나, 오른쪽 회색 칸들이 셀프 어텐션이 볼 낱말 */
	.stairs { display: grid; grid-template: repeat(3, 1fr) / 7px 1fr; gap: 1px 8px; width: 100%; height: 100%; padding: 0.5px 0; }
	.all { width: calc(var(--k) / 36 * 100%); mask: repeating-linear-gradient(90deg, #000 0 calc(100% / var(--k) - 1px), transparent 0 calc(100% / var(--k))); }
	.me { background: var(--ink3); }
	.set { display: flex; flex-wrap: wrap; gap: 12px 20px; }
	.toy { margin: -6px 0 26px; }
	.toy line { stroke: var(--rule2); stroke-width: 2; }
	.toy circle { fill: var(--paper); stroke: var(--ink); stroke-width: 2; }
	.toy rect { fill: var(--ink); }
	.toy text { font-size: 13px; fill: var(--ink2); }
	.toy p { margin: 0; font-size: 15px; white-space: nowrap; }
	@media (max-width: 700px) {
		.stairs { grid-template-columns: 4px 1fr; column-gap: 4px; }
		.all { mask: none; }
	}
</style>
