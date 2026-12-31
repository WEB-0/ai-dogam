<script lang="ts">
	import { Sim, Plot, Choice, Formula, tex, mark, mean, pct, fmt, text, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import { FRESH, LEARN, SEXED } from '../../worlds/trees/sexed';
	import { alone, judge, learnTrust, outOfFold, overlap, train, vote, weigh, type Spec } from './algo';
	import Cells from './Cells.svelte';
	import Thumb from './Thumb.svelte';

	/* 부리 길이, 부리 두께, 날개 길이, 몸무게 */
	const d = { x: [1, 2, 3, 4].map((c) => Float64Array.from(SEXED, (p) => p[c])), y: Uint8Array.from(SEXED, (p) => p[5]) };
	const SIGHT = ['부리 길이', '부리 두께', '날개 길이', '몸무게'], SPAN = [[32, 60], [13, 21.6], [170, 233], [2600, 6400]];
	const TEAM: { name: string; spec: Spec }[] = [
		{ name: '이웃 9마리에게 묻기', spec: { kind: 'near', see: [0, 2], k: 9 } },
		{ name: '이웃 15마리에게 묻기', spec: { kind: 'near', see: [0, 2], k: 15 } },
		{ name: '이웃 25마리에게 묻기', spec: { kind: 'near', see: [0, 2], k: 25 } },
		{ name: '질문 네 번 하는 나무', spec: { kind: 'tree', see: [0, 3], k: 4 } },
		{ name: '직선으로 가르기', spec: { kind: 'line', see: [0, 1] } },
		{ name: '직선으로 가르기', spec: { kind: 'line', see: [1, 3] } }
	];
	const models = TEAM.map((t) => train(t.spec, d, LEARN)), said = models.map((m) => judge(m, d, FRESH));
	const truth = FRESH.map((i) => d.y[i]), N = FRESH.length;
	const bad = said.map((p) => p.map((v, j) => (v > 0.5 ? 1 : 0) !== truth[j])), score = bad.map((b) => 1 - b.filter(Boolean).length / N);
	const view = (k: number) => (u: number, v: number) => { const [a, b] = TEAM[k].spec.see, x = [0, 0, 0, 0]; x[a] = SPAN[a][0] + u * (SPAN[a][1] - SPAN[a][0]); x[b] = SPAN[b][0] + v * (SPAN[b][1] - SPAN[b][0]); return models[k](x); };
	const views = TEAM.map((_, k) => view(k));

	/* 스태킹에 쓸, 자기가 배우지 않은 묶음에 대한 답. 처음 필요할 때 한 번만 만든다 */
	let folds: number[][] | null = null;
	const byFolds = () => (folds ??= TEAM.map((t) => outOfFold(t.spec, d, LEARN, 5, 1)));
	const learned = LEARN.map((i) => d.y[i]);

	const FIRST = [1, 3, 4];
	let on = $state.raw(TEAM.map((_, k) => FIRST.includes(k)));
	let way = $state<'vote' | 'stack'>('vote');
	const crew = $derived(TEAM.map((_, k) => k).filter((k) => on[k]));
	const M = $derived(crew.length);
	const trust = $derived(way === 'stack' ? learnTrust(crew.map((k) => byFolds()[k]), learned) : null);
	const lean = $derived(TEAM.map((_, k) => (!on[k] ? 0 : trust ? trust[crew.indexOf(k)] : 1)));
	const LONG = 3.2;
	let room = $state(740);
	const lost = $derived(truth.map((y, j) => { const ps = crew.map((k) => said[k][j]); return (trust ? weigh(trust, ps) : vote(ps)) !== y; }));
	const result = $derived(1 - lost.filter(Boolean).length / N);

	/* 많이 틀린 펭귄부터 줄을 세운다. 틀린 모델이 같은 펭귄끼리 모인다 */
	const misses = $derived(truth.map((_, j) => crew.filter((k) => bad[k][j]).length));
	const order = $derived.by(() => { const key = (j: number) => misses[j] * 1e6 + crew.reduce((s, k) => 2 * s + (bad[k][j] ? 1 : 0), 0) * 64 + TEAM.reduce((s, _, k) => 2 * s + (bad[k][j] ? 1 : 0), 0); return truth.map((_, j) => j).sort((a, b) => key(b) - key(a)); });
	const groups = $derived([misses.filter((m) => 2 * m > M).length, misses.filter((m) => m && 2 * m <= M).length, misses.filter((m) => !m).length]);
	const names = $derived(M === 1 ? ['틀림', '', '맞힘'] : M === 2 ? ['둘 다 틀림', '하나만 틀림', '모두 맞힘'] : M === 3 ? ['둘 이상 틀림', '하나만 틀림', '모두 맞힘'] : ['절반 넘게 틀림', '일부만 틀림', '모두 맞힘']);
	/* 칸이 좁아 이름이 들어가지 않는 무리는 위의 글줄에서 말한다 */
	const fits = (n: number) => !room || (n * room) / N > 88;
	const top = $derived(crew.reduce((b, k) => (score[k] > score[b] ? k : b), crew[0]));
	const robbed = $derived(truth.filter((_, j) => !bad[top][j] && lost[j]).length), saved = $derived(truth.filter((_, j) => misses[j] > 0 && !lost[j]).length);
	const boss = $derived(lean.indexOf(Math.max(...lean)));
	const gain = $derived(Math.round(100 * result) - Math.round(100 * score[top]));

	function pick(ks: number[], w: 'vote' | 'stack') { on = TEAM.map((_, k) => ks.includes(k)); way = w; }
	function flip(k: number) { if (on[k] && M === 1) return; on = on.map((v, j) => (j === k ? !v : v)); }

	/* 여섯 가운데 셋을 고르는 스무 가지: 틀린 펭귄이 겹치는 정도와 투표로 얻은 것 */
	const trios = TEAM.flatMap((_, a) => TEAM.flatMap((_, b) => (b > a ? TEAM.flatMap((_, c) => (c > b ? [[a, b, c]] : [])) : []))).map((t) => ({
		t, x: mean([overlap(bad[t[0]], bad[t[1]]), overlap(bad[t[0]], bad[t[2]]), overlap(bad[t[1]], bad[t[2]])]),
		y: 100 * (truth.filter((y, j) => vote(t.map((k) => said[k][j])) === y).length / N - mean(t.map((k) => score[k])))
	}));
	const here = $derived(M === 3 ? trios.find((q) => q.t.every((k) => on[k])) : undefined);
	function drawTrios(g: CanvasRenderingContext2D, s: Scale) {
		g.strokeStyle = s.c.ink2; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke(); g.setLineDash([]);
		text(g, '셋의 평균과 같음', s.r, s.y(0) - 10, s.c.ink2, { align: 'right', halo: s.c.paper });
		for (const q of trios) if (q !== here) mark(g, s.x(q.x), s.y(q.y), 5, s.c.model, s.c.paper);
		if (here) { mark(g, s.x(here.x), s.y(here.y), 7.5, s.c.hand, s.c.paper); text(g, '지금', s.x(here.x) + 12, s.y(here.y), s.c.ink, { weight: 650, halo: s.c.paper }); }
	}
	function near(p: { x: number; y: number }) { const q = trios.reduce((b, v) => (Math.hypot((v.x - p.x) / 0.9, (v.y - p.y) / 16) < Math.hypot((b.x - p.x) / 0.9, (b.y - p.y) / 16) ? v : b)); if (Math.hypot((q.x - p.x) / 0.9, (q.y - p.y) / 16) < 0.08) pick(q.t, 'vote'); }
</script>

<Sim
	legend={[{ tone: 'err', text: '틀린 펭귄 (한 칸이 한 마리)', mark: 'square' }, { tone: 'rule2', text: '맞힌 펭귄', mark: 'square' }, { tone: 'c1', text: '작은 지도: 암컷이라고 답하는 자리', mark: 'area' }, { tone: 'c2', text: '수컷이라고 답하는 자리', mark: 'area' }]}
	predict={{
		ask: '이웃 9마리, 15마리, 25마리에게 묻는 모델이 저마다 75%쯤 맞힙니다. 셋이 투표하면 몇 %를 맞힐까요?',
		options: ['85%쯤으로 오른다', '75%쯤 그대로다', '셋의 답이 엇갈려 65%쯤으로 떨어진다'],
		answer: 1,
		because: '셋은 같은 것을 보고 같은 방법으로 답하므로 틀리는 펭귄도 거의 같습니다. 다 같이 틀린 펭귄은 바로잡아 줄 모델이 없습니다. 비슷한 점수라도 방법이 다른 셋을 모으면 85%까지 오릅니다.',
		check: '해 보기의 ‘닮은 모델 셋 모으기’를 누르고 자홍색 칸이 어떻게 줄을 서는지 보세요.'
	}}
	change={{ from: 'random-forest', text: '나무만 여럿 심는 대신, 보는 것도 배우는 방법도 다른 모델을 모읍니다.' }}
	tries={[
		{ title: '닮은 모델 셋 모으기', look: '이웃에게 묻는 세 줄의 자홍색 칸이 나란히 섭니다. 다 같이 틀린 펭귄은 투표로 고칠 수 없어 결과가 75%에 머뭅니다.', run: () => pick([0, 1, 2], 'vote') },
		{ title: '뛰어난 하나와 닮은 둘이 투표하기', look: '맨 아래 직선은 혼자서 89%를 맞힙니다. 그런데 닮은 둘이 함께 틀릴 때마다 표에서 져서 결과가 77%로 떨어집니다.', run: () => pick([0, 1, 5], 'vote') },
		{ title: '같은 셋을 스태킹으로 모으기', look: '뛰어난 직선의 파란 막대가 길어지고 결과가 91%로 오릅니다. 닮은 둘이 함께 틀려도 더 믿는 쪽의 답을 따릅니다.', run: () => pick([0, 1, 5], 'stack') },
		{ title: '닮은 셋에 나무와 직선을 더해 스태킹하기', look: '이웃에게 묻는 셋 가운데 하나만 막대가 남고 둘은 0이 됩니다. 같은 말을 세 번 세지 않으므로 87%가 됩니다. 한 표씩 투표로 바꾸면 77%입니다.', run: () => pick([0, 1, 2, 3, 4], 'stack') }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>펭귄 200마리로 암수 가리기를 배운 모델이 여섯 있습니다. 저마다 치수 두 가지만 보고, 닮은 이웃에게 묻거나 선을 긋거나 질문을 이어 답합니다. 처음 보는 133마리에서 틀리는 펭귄은 모델마다 다릅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="table">
			<div class="top"><span class="hint">모델을 눌러 켜고 끕니다. 위아래로 같은 자리의 칸은 같은 펭귄입니다.{#each groups as n, k (k)}{#if n && !fits(n)}{' '}{['왼쪽', '가운데', '오른쪽'][k]} {n}마리는 {names[k]}.{/if}{/each}</span><span class="col">{way === 'stack' ? '배운 믿음' : '믿는 정도'}</span><span class="pc">맞힘</span></div>
			<div class="span" bind:clientWidth={room}>{#each groups as n, k (k)}{#if n}<span style:flex="{n} 1 0"><b class="num">{n}</b>{#if fits(n)}&thinsp;{names[k]}{/if}</span>{/if}{/each}</div>
			{#each TEAM as t, k (k)}
				<div class={['row', { off: !on[k] }]}>
					<Thumb ask={views[k]} dim={!on[k]} label="{t.name}. {SIGHT[t.spec.see[0]]}와 {SIGHT[t.spec.see[1]]}로 그린 지도" />
					<div class="body">
						<div class="line">
							<button type="button" aria-pressed={on[k]} onclick={() => flip(k)}><i aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2 6.2 5 9l5-6" /></svg></i>{t.name}</button>
							<span class="see">{SIGHT[t.spec.see[0]]}, {SIGHT[t.spec.see[1]]}</span>
							<span class="lean"><span class="bar"><span style:width="{Math.min(100, (lean[k] / LONG) * 100)}%"></span></span><span class="num">{!on[k] ? '' : trust ? fmt(lean[k], 2) : '한 표'}</span></span>
							<span class="pc num">{pct(score[k])}</span>
						</div>
						<Cells bad={bad[k]} {order} {groups} dim={!on[k]} label="{t.name}이 틀린 펭귄 {bad[k].filter(Boolean).length}마리" />
					</div>
				</div>
			{/each}
			<div class="row sum">
				<span></span>
				<div class="body">
					<div class="line"><b class="tag">{way === 'stack' ? '스태킹' : '투표'}로 모은 답</b><b class="big num">{pct(result)}</b></div>
					<Cells bad={lost} {order} {groups} height={24} label="모은 결과가 틀린 펭귄 {lost.filter(Boolean).length}마리" />
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Choice label="답을 모으는 방법" bind:value={way} options={[{ value: 'vote', label: '한 표씩 투표' }, { value: 'stack', label: '스태킹 (얼마나 믿을지 배우기)' }]} />
	{/snippet}

	{#snippet now()}
		{#if M === 1}
			<p>모델이 하나뿐이라 모을 것이 없습니다. 결과는 그 모델과 똑같이 <b class="num">{pct(score[top])}</b>입니다.</p>
		{:else}
			<p>켜 둔 모델 {M}개를 모아 <b class="num">{pct(result)}</b>를 맞힙니다. {#if gain > 0}가장 잘한 모델 하나({pct(score[top])})보다 {gain}%포인트 높습니다.{:else if gain === 0}가장 잘한 모델 하나와 같은 점수입니다.{:else}가장 잘한 모델 하나({pct(score[top])})보다 {-gain}%포인트 낮습니다.{/if}</p>
			{#if trust}
				<p>가장 믿는 모델은 {SIGHT[TEAM[boss].spec.see[0]]}와 {SIGHT[TEAM[boss].spec.see[1]]}를 보는 {TEAM[boss].spec.kind === 'near' ? '이웃' : TEAM[boss].spec.kind === 'tree' ? '나무' : '직선'}입니다.</p>
			{:else if M === 2}
				<p>둘의 답이 갈린 펭귄은 {groups[1]}마리입니다. 더 확신하는 쪽을 따라 그 가운데 {saved}마리를 맞혔습니다.</p>
			{:else if gain < -1}
				<p>그 모델이 맞힌 펭귄 가운데 {robbed}마리를 투표에서는 틀렸습니다. 나머지가 함께 틀려서 옳은 답이 표에서 졌습니다.</p>
			{:else if groups[0] > 2 * groups[1]}
				<p>누군가 틀린 {groups[0] + groups[1]}마리 가운데 {groups[0]}마리를 {M === 3 ? '둘 이상이' : '절반 넘게'} 함께 틀렸습니다. 고쳐 줄 표가 없습니다.</p>
			{:else}
				<p>누군가 틀린 {groups[0] + groups[1]}마리 가운데 {saved}마리는 나머지가 바로잡았습니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p><b>투표</b>에서는 켜 둔 모델이 한 표씩 던지고 많은 쪽을 따릅니다. 표가 같으면 더 확신하는 쪽을 따릅니다. 한 모델만 틀린 펭귄은 나머지가 바로잡지만, 절반 넘게 틀린 펭귄은 고칠 수 없습니다.</p>
		<p><b>스태킹</b>에서는 모델들의 답을 다시 자료로 삼아, 누구 말을 얼마나 믿을지 한 번 더 배웁니다. 이미 본 펭귄으로 채점하면 답을 외운 모델을 너무 믿게 됩니다. 그래서 배우는 200마리를 다섯 묶음으로 나누어, 한 묶음을 빼놓고 배운 모델이 그 묶음에 한 답만 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P=\sum_{k>M/2}\Pr(\text{M개 가운데 k개가 맞음})=\live{ind}{00\%}`} live={{ ind: pct(alone(crew.map((k) => score[k]))) }} say="절반 넘는 모델이 맞을 확률을 모두 더한 값">
			모델들이 <b>서로 상관없이</b> 틀린다고 치고 저마다의 점수만으로 계산한 투표 점수입니다. 지금 켜 둔 모델이 실제로 투표하면 <span class="k-model">{pct(truth.filter((y, j) => vote(crew.map((k) => said[k][j])) === y).length / N)}</span>입니다. {#if M % 2}틀리는 펭귄이 겹칠수록 계산한 값에 못 미칩니다.{:else}표가 반으로 갈린 경우는 절반만 맞힌다고 계산했습니다. 실제로는 더 확신하는 쪽을 따르므로 계산한 값보다 높을 때도 있습니다.{/if}
		</Formula>
		<Formula html={tex`s=\sum_{m}\model{w_m}\,(2p_m-1)+\model{w_0}`} say="s는 모델마다 믿음 w와 답의 세기를 곱해 모두 더한 값">
			스태킹이 답을 정하는 식입니다. p<sub>m</sub>은 모델 m이 말한 수컷일 확률입니다. 2p<sub>m</sub>−1은 틀림없이 수컷이라고 하면 1, 반반이라고 하면 0, 틀림없이 암컷이라고 하면 −1이 됩니다. <span class="k-model">w<sub>m</sub></span>은 그 모델을 믿는 정도로, 0보다 작아지지 않게 두었습니다. <span class="k-model">w<sub>0</sub></span>은 모두 반반이라고 할 때 어느 쪽으로 기울지 정하는 수입니다. s가 0보다 크면 수컷이라고 답합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0, 0.9]} y={[-6, 11]} aspect={1.55} maxHeight={300} xticks={[0, 0.2, 0.4, 0.6, 0.8]} yticks={[-5, 0, 5, 10]} fx={(v) => pct(v)} fy={(v) => (v > 0 ? '+' : '') + fmt(v, 0)} xlabel="틀린 펭귄이 겹치는 정도" ylabel="투표로 얻은 것 (셋의 평균보다 몇 %포인트)" label="셋을 고르는 스무 가지. 틀린 펭귄이 겹칠수록 투표로 얻는 것이 적다" draw={drawTrios} onpress={near} cursor="pointer" />
		<p class="cap">점 하나가 모델 셋을 고르는 한 가지 방법이고, 누르면 그 셋이 켜집니다. 겹치는 정도는 두 모델 중 하나라도 틀린 펭귄 가운데 둘 다 틀린 펭귄의 비율입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>답 하나를 얻으려고 모델을 모두 돌려야 하므로 계산이 그만큼 늘어납니다.</p>
		<p>스태킹이 늘 이기지도 않습니다. 나무와 맨 아래 직선 둘만 켜면 스태킹은 88%로, 직선 혼자일 때의 89%보다 조금 낮습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1785년 콩도르세는 저마다 절반 넘게 맞히는 사람들이 서로 상관없이 판단하면, 사람이 많을수록 다수결이 옳을 확률이 높아진다는 것을 보였습니다. 1992년 데이비드 월퍼트는 여러 모델의 답을 다시 자료로 삼아 한 번 더 배우는 스태킹을 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.table { display: grid; gap: 7px; }
	.top, .span { margin-left: 72px; display: flex; align-items: baseline; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.top { gap: 14px; }
	.hint { flex: 1; }
	.col { width: 128px; }
	.pc { width: 44px; text-align: right; }
	.span { gap: 8px; font-size: 13px; }
	.span span { min-width: 0; white-space: nowrap; border-bottom: 2px solid var(--rule2); padding-bottom: 2px; }
	.row { display: grid; grid-template-columns: 58px minmax(0, 1fr); gap: 0 14px; align-items: center; }
	.body { min-width: 0; }
	.line { display: flex; align-items: center; gap: 14px; margin-bottom: 2px; }
	button { display: inline-flex; align-items: center; gap: 9px; padding: 0; min-height: 26px; border: 0; background: none; font-size: 16px; font-weight: 600; line-height: 1.3; text-align: left; cursor: pointer; }
	button:hover i { border-color: var(--hand); }
	i { flex: none; display: grid; place-items: center; width: 20px; height: 20px; border: 2px solid var(--rule2); border-radius: 3px; }
	i svg { width: 14px; height: 14px; fill: none; stroke: transparent; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
	[aria-pressed='true'] i { background: var(--hand); border-color: var(--hand); }
	[aria-pressed='true'] svg { stroke: var(--paper); }
	.see { flex: 1; font-size: 14px; color: var(--ink2); }
	.lean { display: flex; align-items: center; gap: 8px; width: 128px; font-size: 14px; color: var(--ink2); }
	.bar { flex: 1; height: 8px; background: var(--rule); }
	.bar span { display: block; height: 100%; background: var(--model); transition: width 0.25s; }
	.lean .num { width: 32px; text-align: right; }
	.line .pc { font-size: 16px; font-weight: 600; }
	.off button, .off .pc, .off .see { color: var(--ink3); font-weight: 500; }
	.sum { border-top: 2px solid var(--ink); padding-top: 6px; }
	.tag { flex: 1; font-size: 17px; line-height: 1.3; }
	.big { font-size: 26px; line-height: 1.15; }
	.cap { margin: 4px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 640px) {
		.table { gap: 10px; }
		.top, .span { margin-left: 0; }
		.top .col, .top .pc { display: none; }
		.span { margin-left: 68px; }
		.row { gap: 0 10px; }
		.row:not(.sum) .line { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 10px; margin-bottom: 4px; }
		.line .pc { justify-self: end; }
		.see, .lean { grid-row: 2; }
		.lean { width: 110px; }
		button { min-height: 36px; }
	}
</style>
