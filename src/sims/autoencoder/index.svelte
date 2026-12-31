<script lang="ts">
	import { Sim, Pixels, Player, Slider, Toggle, Chart, Formula, M, Runner, rng, tex, itex, fmt, int, josa, pct } from '#kit';
	import { SOURCE } from '../../worlds/digits/data.ts';
	import Dials from '../../worlds/restore/Dials.svelte';
	import Flow from '../../worlds/restore/Flow.svelte';
	import { differ } from '../../worlds/restore/sheets.ts';
	import measured from '../../worlds/restore/measured.json';
	import { apart, BARRED, dust, fitOf, loss, NOT, redraw, revive, sheetsOf, squeeze, WIDTHS, type Sheet } from './algo.ts';

	const FIRST = 7, SLOW = 0.9;
	/** 통로 폭. 그림 한 변의 몇 배로 그리나 */
	const GATE = [0.97, 0.88, 0.62, 0.44, 0.3];
	const name = $props.id();

	let at = $state(0); // 통로: WIDTHS[at]
	let set = $state(FIRST); // 0…9 저마다 다르게 쓴 그 숫자 네 장, NOT 숫자가 아닌 그림
	let sheets = $state.raw<readonly Sheet[]>(sheetsOf(FIRST));
	let me = $state(0); // 네 장 가운데 고른 것
	let rough = $state(false); // 잡음 섞기
	let mark = $state(false); // 달라진 칸 보기
	let edit = $state.raw<Float32Array | null>(null); // 독자가 바꾼 가운데 숫자
	let dial = $state(0);

	const k = $derived(WIDTHS[at]);
	const fits = $derived(sheets.map(fitOf));
	const shown = $derived(sheets.map((s, i) => (rough ? dust(s.img, i) : s.img)));
	/** 통로마다 되살린 네 장 */
	const all = $derived(WIDTHS.map((_, j) => shown.map((img, i) => redraw(j, img, fits[i]))));
	const far = $derived(all.map(apart)), far0 = $derived(apart(shown));
	const sheet = $derived(sheets[me]);
	const blank = $derived(!sheet.img.some((v) => v > 0));
	const code = $derived(squeeze(at, shown[me], fits[me]));
	const z = $derived(edit ?? code);
	const out = $derived(edit ? revive(at, edit, fits[me]) : all[at][me]);
	const off = $derived(differ(sheet.img, out));

	/** 해 보기가 대신 끌어 줄 값들 */
	let path: number[] = [];
	const run = new Runner({
		rate: SLOW,
		step() {
			if (path.length && run.playing) {
				move(dial, path.shift()!);
				if (!path.length) { run.pause(); queueMicrotask(still); }
				return;
			}
			calm(); edit = null;
			at = at === WIDTHS.length - 1 ? 0 : at + 1;
			return at < WIDTHS.length - 1;
		},
		reset() { calm(); at = 0; rough = mark = false; open(FIRST); }
	});
	function calm() { path = []; run.rate = SLOW; }
	/** 재생을 멈추고, 언제든 다시 좁혀 볼 수 있게 둔다 */
	function still() { run.pause(); calm(); run.count = 0; run.done = false; }
	function open(s: number) { set = s; sheets = sheetsOf(s); me = 0; edit = null; dial = 0; }
	/** 해 보기: 그림 묶음과 통로를 정하고 나머지는 처음으로 */
	function scene(s: number, j: number) { still(); rough = mark = false; open(s); at = j; }
	function narrow(j: number) { still(); at = j; edit = null; dial = 0; }
	/** 바꾼 숫자를 버리고 원래 숫자로 */
	function drop() { if (path.length) still(); edit = null; }
	function choose(i: number) { drop(); me = i; }
	function move(i: number, v: number) { const next = Float32Array.from(edit ?? code); next[i] = v; edit = next; dial = i; }
	/** 가운데 숫자를 모두 무작위 값으로 */
	let dice = rng(12);
	function toss() { still(); edit = Float32Array.from({ length: k }, () => dice.next()); }
	/** 왼쪽 칸에 쓴 것. 잡음이 섞여 있으면 새로 그은 획만 옮겨 적는다 */
	function write(next: Float32Array) {
		const was = shown[me], empty = !next.some((v) => v > 0);
		const img = rough && !empty ? sheet.img.map((v, i) => (next[i] > was[i] ? Math.max(v, next[i]) : v)) : next;
		drop(); sheets = sheets.map((s, i) => (i === me ? { img, own: true } : s));
	}

	const mine = $derived(sheet.own && !sheet.name), wrote = $derived(sheets.some((s) => s.own && !s.name));
	/** 독자가 바꾼 가운데 숫자의 수 */
	const turned = $derived(edit ? edit.reduce((n, v, i) => n + (Math.abs(v - code[i]) > 1e-6 ? 1 : 0), 0) : 0);
	const left = $derived(far[at] / far0);
	const line = (r: Record<string, { read: number; habit: number }>, key: 'read' | 'habit') => WIDTHS.map((n, j) => [j, r[n][key] * 100] as const);
</script>

{#snippet four(list: readonly Float32Array[], mode: 'ink' | 'model')}
	{#each list as p, i (i)}<Pixels data={p} w={28} h={28} {mode} label="" smooth frame={false} />{/each}
{/snippet}

<Sim
	legend={[{ tone: 'ink', text: '넣은 그림', mark: 'square' }, { tone: 'model', text: '되살린 그림', mark: 'square' }, { tone: 'hand', text: '끄는 손잡이', mark: 'line' }, ...(edit ? [{ tone: 'ink' as const, text: '바꾸기 전 값', mark: 'line' as const }] : []), ...(mark ? [{ tone: 'err' as const, text: '원래와 크게 달라진 칸', mark: 'square' as const }] : [])]}
	predict={{
		ask: '손으로 쓴 4를 가운데 숫자 두 개로 줄였다가 되살리면 무엇이 나올까요?',
		options: ['반듯한 4', '9처럼 보이는 모양', '알아볼 수 없는 얼룩'],
		answer: 1,
		because: `4와 9는 위가 트였는지 막혔는지만 빼면 많이 닮았습니다. 이 신경망의 숫자 두 개에는 그 차이가 남지 않아, 시험 그림의 4 가운데 ${pct(measured.ae['2'].nine)}가 9로 읽혔습니다.`,
		check: '숫자 줄에서 4를 고르고 ‘2개’ 칸을 눌러 보세요.'
	}}
	tries={[
		{ title: '숫자가 아닌 그림 넣기', look: '집과 웃는 얼굴은 0이 되고, 별은 흐릿한 얼룩이 됩니다.', run: () => scene(NOT, 4) },
		{ title: '잡음을 섞어 넣기', look: '흩뿌린 점은 걷힙니다. 그런데 굵게 쓴 5가 8이 됩니다. 그 옆의 가는 5도 8처럼 보입니다.', run: () => { scene(5, 2); me = 3; rough = true; } },
		{ title: '가운데 숫자 하나를 끝까지 끌기', look: '7이 9, 5, 6을 지나 0이 됩니다.', run: () => { scene(FIRST, 4); dial = 1; const v = code[1]; path = Array.from({ length: 60 }, (_, i) => v + ((1 - v) * (i + 1)) / 60); run.rate = 20; run.play(); } },
		{ title: '가운데 숫자 32개를 무작위로 바꾸기', look: '획은 나오는데 어떤 숫자도 아닙니다.', run: () => { scene(FIRST, 0); dice = rng(12); toss(); } }
	]}
	change={{ from: 'pca', text: '곧은 직선에 그림자를 떨어뜨려 줄이는 대신, 줄이는 신경망과 되살리는 신경망을 함께 학습시킵니다.' }}
	data="{SOURCE}. 숫자가 아닌 그림 넷은 직접 만듦, CC0"
	pre="신경망 다섯 개의 가중치(손글씨 6만 장으로 미리 배움), 배울 때 보지 못한 시험 그림 1만 장으로 잰 비율과 ‘수식과 그래프’의 그래프"
>
	{#snippet intro()}
		<p>28×28칸에 쓴 글씨 한 장은 숫자 784개입니다. 오토인코더는 이것을 숫자 몇 개로 줄였다가, 그 숫자만 보고 그림을 다시 그립니다. 적게 남길수록 무엇부터 사라지는지 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Flow img={shown[me]} {out} onwrite={write} gate={GATE[at]} least={k > 8 ? 0 : k * 34} against={mark ? sheet.img : undefined}>
			{#snippet before()}<b>{rough ? '잡음 섞은 그림' : mine ? '직접 쓴 그림' : '원래 그림'}</b><button type="button" class="small" onclick={() => write(new Float32Array(784))}>지우고 쓰기</button>{/snippet}
			{#snippet name()}<b>가운데 숫자 {k}개</b> <button type="button" class="small" onclick={toss}>무작위로 바꾸기</button>{#if edit} <button type="button" class="small" onclick={drop}>되돌리기</button>{/if}{/snippet}
			{#snippet after()}<b>되살린 그림</b><button type="button" class={['small', { on: mark }]} aria-pressed={mark} onclick={() => (mark = !mark)}>달라진 칸</button>{/snippet}
			{#snippet children({ w, h, upright })}<Dials values={z} marks={code} {w} {h} {upright} bind:picked={dial} onmove={(i, v) => { if (path.length) still(); move(i, v); }} />{/snippet}
		</Flow>

		<div class="head">
			<p><b>{wrote ? '넣어 볼 그림 넷' : set === NOT ? '숫자가 아닌 그림 넷' : `저마다 다르게 쓴 ${set}`}</b> 눌러서 그림과 통로 고르기</p>
			<fieldset class="sets">
				<legend class="vh">넣을 그림</legend>
				{#each { length: 11 } as _, s (s)}<label class={{ on: set === s, last: s === NOT }}><input type="radio" {name} value={s} checked={set === s} onchange={() => { still(); open(s); }} />{s === NOT ? '숫자 아님' : s}</label>{/each}
			</fieldset>
		</div>
		<div class="tiles">
			<div class="tile from">
				<div class="four">
					{#each shown as p, i (i)}<button type="button" class={{ on: me === i }} aria-pressed={me === i} aria-label="{i + 1}번째 그림 넣기" onclick={() => choose(i)}><Pixels data={p} w={28} h={28} label="" smooth frame={false} /></button>{/each}
				</div>
				<span class="n">{rough ? '넣은 것' : '원래'}</span><span class="num">{Math.round(far0)}칸</span>
			</div>
			{#each WIDTHS as n, j (n)}
				<button type="button" class={['tile', { on: at === j }]} aria-pressed={at === j} onclick={() => narrow(j)}>
					<span class="four">{@render four(all[j], 'model')}</span>
					<span class="n">{n}개</span><span class="num">{Math.round(far[j])}칸</span>
				</button>
			{/each}
		</div>
		<p class="note">그림 밑의 칸 수는 네 장이 서로 얼마나 다른지를 나타냅니다. 두 장씩 견주어 짙기가 절반 넘게 다른 칸을 세고 평균 냈습니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="통로 좁히기" always={at > 0 || set !== FIRST || me > 0 || rough || mark || !!edit || wrote} />
		<Slider label="가운데 숫자의 수" bind:value={() => at, narrow} min={0} max={WIDTHS.length - 1} f={(v) => WIDTHS[v] + '개'} ends={['넓은 통로', '좁은 통로']} />
		<Toggle label="잡음 섞기" bind:checked={rough} onchange={drop} />
	{/snippet}

	{#snippet now()}
		{#if edit && turned > 1}
			<p>{#if turned === k}가운데 숫자 {k}개를 모두 바꾸었습니다.{:else}가운데 숫자 {k}개 중 <b class="num">{turned}</b>개를 바꾸었습니다.{/if} 되살린 그림은 바꾸기 전과 <b class="num">{differ(all[at][me], out)}</b>칸이 크게 다릅니다.</p>
			{#if turned === k && k > 4}<p>배운 글씨에서는 나온 적이 없는 조합이라, 숫자가 되다 만 모양이 나오기 쉽습니다.</p>{/if}
		{:else if edit}
			<p>{dial + 1}번째 숫자를 {fmt(code[dial])}에서 <b class="num">{fmt(edit[dial])}</b>{josa(fmt(edit[dial]), '으로').slice(fmt(edit[dial]).length)} 바꾸었습니다. 되살린 그림은 바꾸기 전과 <b class="num">{differ(all[at][me], out)}</b>칸이 크게 다릅니다.</p>
			<p>숫자마다 무엇을 맡을지는 사람이 정하지 않았습니다. 배우는 동안 저절로 정해졌습니다.</p>
		{:else if blank && !rough}
			<p>빈 종이를 넣었습니다. 왼쪽 칸에 숫자를 쓰면 숫자 {k}개로 줄였다가 바로 되살립니다.</p>
		{:else if rough}
			<p>칸 열에 하나꼴로 아무 짙기나 뿌려 넣었습니다. 깨끗한 원래 글씨와 견주면 넣은 그림은 <b class="num">{differ(sheet.img, shown[me])}</b>칸, 되살린 그림은 <b class="num">{off}</b>칸이 다릅니다.</p>
		{:else}
			<p>{sheet.name ? `${josa(sheet.name, '을')} ` : '784칸의 짙기를 '}숫자 <b class="num">{k}</b>개로 줄였다가 되살렸습니다. 짙기가 절반 넘게 달라진 칸은 <b class="num">{off}</b>칸입니다.</p>
			{#if sheet.name}
				<p>이 신경망은 손글씨 숫자만 보고 배웠습니다. 무엇을 넣든 숫자를 그리던 획으로 다시 그립니다.</p>
			{:else if mine}
				<p>직접 쓴 글씨는 배운 글씨와 같은 크기와 자리로 맞추어 넣고, 되살린 그림을 쓴 자리로 되돌려 보입니다.</p>
			{:else}
				<p>네 장은 원래 서로 <b class="num">{Math.round(far0)}</b>칸이 달랐는데, 되살린 네 장은 <b class="num">{Math.round(far[at])}</b>칸이 다릅니다. {left > 0.9 ? '아직 저마다의 버릇이 보입니다.' : left > 0.6 ? '버릇이 옅어지면서 서로 닮아 갑니다.' : '어느 글씨에서 온 것인지 가리기 어려워졌습니다.'}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>앞쪽 신경망(인코더)이 784칸의 짙기를 숫자 몇 개로 줄이고, 뒤쪽 신경망(디코더)이 그 숫자만 받아 그림을 다시 그립니다. 둘을 이어 놓고 넣은 그림이 그대로 나오도록 함께 학습시킵니다. 정답이 넣은 그림 자신이라 사람이 답을 적어 줄 필요가 없습니다.</p>
		<p>통로가 좁으면 모두 실어 보낼 수 없습니다. 덜 틀리려면 많은 글씨에 되풀이되는 모양부터 담아야 하고, 몇 사람만 긋는 가로줄은 뒤로 밀립니다. 무엇을 버릴지 사람이 고르지 않습니다.</p>
		<p>압축 파일은 풀면 원본이 그대로 나옵니다. 이것은 배운 모양으로 다시 그린 그림이라 세부가 다릅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`x\ \longrightarrow\ \model{z}=(\live{a}{0.50},\ \live{b}{0.50}\live{c}{})\ \longrightarrow\ \model{\hat x}`} live={{ a: fmt(z[0]), b: fmt(z[1]), c: k > 2 ? ', …' : '' }} say="그림 x를 가운데 숫자 z로 줄이고, z에서 그림 x 햇을 되살린다">
			<M t={itex`x`} say="엑스" />는 넣은 그림의 짙기 784개, <span class="k-model"><M t={itex`z`} say="제트" /></span>는 가운데 숫자 {k}개, <span class="k-model"><M t={itex`\hat x`} say="엑스 햇" /></span>은 되살린 그림의 짙기 784개입니다. 배운 글씨에서 나온 값이 0과 1 사이에 들도록 숫자마다 눈금을 맞추었습니다.
		</Formula>
		<Formula html={tex`\err{L}=\frac{1}{784}\sum_{i=1}^{784}\bigl(x_i-\model{\hat x_i}\bigr)^2=\err{\live{L}{0.000}}`} live={{ L: fmt(loss(shown[me], out), 3) }} say="틀린 정도 L은 784칸마다 원래 짙기와 되살린 짙기의 차이를 제곱해 평균 낸 값">
			칸마다 <span class="k-err">틀린 만큼</span>을 제곱해 평균 낸 <span class="k-err">틀린 정도</span>(손실)입니다. 두 신경망은 손글씨 6만 장을 보며 이 값이 줄어드는 쪽으로 가중치를 조금씩 고쳤습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="가운데 숫자의 수에 따라 남는 것" height={290} x={[0, 4]} y={[0, 100]} xlabel="가운데 숫자의 수" ylabel="비율 (%)" fx={(v) => (Number.isInteger(v) ? WIDTHS[v] + '개' : '')} fy={(v) => int(v)} vline={{ at, text: '' }}
			series={[{ name: '되살려도 같은 숫자로 읽힘', data: line(measured.ae, 'read'), tone: 'model' }, { name: '남은 글씨 버릇', data: line(measured.ae, 'habit'), tone: 'c2' }, { name: 'PCA로 되살려 같은 숫자로 읽힘', data: line(measured.pca, 'read'), tone: 'ink3', dash: true }]} />
		<p class="cap">숫자 두 개로 줄여도 {pct(measured.ae['2'].read)}는 같은 숫자로 읽히지만, 글씨 버릇은 {pct(measured.ae['2'].habit)}만 남습니다. 숫자를 읽은 것은 따로 배운 CNN입니다. 글씨 버릇은 같은 숫자를 쓴 두 장이 서로 다른 칸의 수가 원래의 몇 %인지로 쟀습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>배운 것과 닮은 그림만 되살립니다. 새 글씨를 만들어 내는 데도 알맞지 않습니다. 가운데 숫자가 많을 때 ‘무작위로 바꾸기’를 누르면 숫자가 되다 만 모양이 나옵니다. 배운 글씨가 하나도 놓이지 않은 빈자리를 짚기 때문입니다. 빈자리에서도 그럴듯한 그림이 나오게 가르치는 방법은 VAE(변분 오토인코더)에서 다룹니다.</p>
		<p>잡음을 잘 지우게 하려면 잡음이 섞인 그림을 넣고 깨끗한 그림을 정답으로 주어 가르칩니다. 여기 있는 신경망은 깨끗한 글씨만 보고 배웠습니다.</p>
		<p>처음 화면의 7은 숫자 두 개로 줄여도 7로 남는 글씨를 고른 것입니다. 시험 그림에는 이렇게 가로줄을 그은 7이 {BARRED.n}장 있습니다. 두 개로 줄였더니 {BARRED.seven}장만 7로 읽히고 {BARRED.nine}장은 9로 읽혔습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1987년 코트렐, 먼로, 지프서는 그림을 작게 압축하려고, 그림 조각을 좁은 가운데 층(은닉층)에 통과시켜 그대로 되살리는 신경망을 역전파로 학습시켰습니다. 2006년에는 힌턴과 살라후트디노프가 층을 여러 개 쌓은 깊은 오토인코더를 학습시키는 방법을 《사이언스》에 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.small { padding: 0 8px; min-height: 26px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13px; font-weight: 550; line-height: 1.2; color: var(--ink); cursor: pointer; }
	.small:hover { border-color: var(--ink); }
	.small.on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); color: var(--hand-ink); }
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 20px; margin: 16px 0 7px; }
	.head p { margin: 0; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.head b { color: var(--ink); margin-right: 5px; }
	.sets { display: grid; grid-template-columns: repeat(10, 33px) auto; margin: 0; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; min-width: 0; }
	.sets label { position: relative; display: grid; place-items: center; min-height: 32px; padding: 0 4px; font-size: 15px; font-weight: 550; line-height: 1; font-variant-numeric: tabular-nums; cursor: pointer; }
	.sets .last { padding: 0 11px; font-size: 14px; border-left: 1px solid var(--rule); }
	.sets label:hover { background: var(--hand-wash); }
	.sets .on { background: var(--hand-wash); color: var(--hand-ink); box-shadow: inset 0 0 0 1.5px var(--hand); font-weight: 700; }
	.sets input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
	.sets label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 1px; z-index: 1; }
	.tiles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
	.tile { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: baseline; padding: 4px 4px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; }
	button.tile { cursor: pointer; }
	button.tile:hover { border-color: var(--ink3); }
	button.tile.on { border-color: var(--hand); }
	.from { border-style: dashed; }
	.four { grid-column: 1 / 3; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; margin-bottom: 3px; }
	.four button { padding: 0; border: 0; border-radius: 2px; background: none; cursor: pointer; outline: 2px solid transparent; }
	.four button:hover { outline-color: var(--ink3); }
	.four button.on { outline-color: var(--hand); }
	.four button:focus-visible { outline: 3px solid var(--hand); }
	.n { padding-left: 3px; font-weight: 650; }
	.tile .num { padding-right: 3px; color: var(--ink2); }
	.note, .cap { margin: 6px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.cap { font-size: 14px; line-height: 1.6; }
	@media (max-width: 700px) {
		.small { min-height: 34px; }
		.sets { grid-template-columns: repeat(6, 1fr); width: 100%; }
		.sets label { min-height: 38px; }
		.sets .last { grid-column: span 2; border-left: 0; }
		.tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
