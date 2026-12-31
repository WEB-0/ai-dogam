<script lang="ts">
	import { Sim, Chart, Bars, Player, Slider, Toggle, Btn, Formula, Runner, tex, rng, fmt, int, pct } from '#kit';
	import { RAIN, SKY, SUN } from '../../worlds/weather/weather';
	import { allRight, alone, DAYS, draw, every, HOME, lead, sees, START, trace, TRUE, turns, viterbi, type Model } from './algo';

	const TWO = [SKY[SUN], SKY[RAIN]]; // 숨은 날씨는 맑음 0, 비 1
	const LAST = DAYS - 1;

	let obs = $state.raw<number[]>(START);
	let sky = $state.raw<number[]>(TRUE);
	let stay = $state(HOME.stay);
	let open = $state(false); // 진짜 날씨를 보이는가
	let seed = $state(0);
	/* 방금 바꾼 우산과, 바꾸기 전의 답 */
	let poke = $state.raw<{ d: number; was: number[] } | null>(null);
	const model = $derived<Model>({ ...HOME, stay });

	/* count 는 셈을 마친 날 수. 0이면 아직 이어서 본 답이 없다 */
	const run = new Runner({ rate: 0.8, max: DAYS, step() { poke = null; }, reset() { poke = null; } });
	const t = $derived(run.count);
	const table = $derived(viterbi(model, obs));
	const path = $derived(t ? trace(table, t - 1) : []);
	const one = $derived(alone(model, obs));
	const differ = $derived(path.flatMap((x, d) => (x === one[d] ? [] : [d])));
	/* 하루를 더 보고 나서 답이 바뀐 지난 날 */
	const flips = $derived.by(() => { if (t < 2) return []; const old = trace(table, t - 2); return old.flatMap((x, d) => (x === path[d] ? [] : [d])); });
	const shifted = $derived(poke ? path.flatMap((x, d) => (x === poke!.was[d] ? [] : [d])) : []);
	const share = (d: number, x: number) => table.v[d][x] / (table.v[d][0] + table.v[d][1]);
	const hits = (a: readonly number[]) => a.filter((x, d) => x === sky[d]).length;

	/* 바꾸면 끝까지 셈한 답을 곧바로 보여 준다 */
	const full = () => { if (!run.done && !run.playing) run.skip(DAYS); };
	function flip(d: number) { const was = trace(table); obs = obs.map((u, i) => (i === d ? 1 - u : u)); full(); poke = run.done ? { d, was } : null; }
	function fresh() { const q = draw(model, rng(98 + ++seed)); sky = q.sky; obs = q.obs; full(); poke = null; }
	function set(o: { obs?: number[]; sky?: number[]; stay?: number; open?: boolean }) { obs = o.obs ?? START; sky = o.sky ?? TRUE; stay = o.stay ?? HOME.stay; open = o.open ?? false; run.reset(); }

	/** [2, 3, 4] → ‘3일째부터 5일째까지’ */
	function span(d: readonly number[]): string {
		const n = d.map((v) => v + 1);
		if (n.length === 1) return `${n[0]}일째`;
		if (n.length > 2 && n[n.length - 1] - n[0] === n.length - 1) return `${n[0]}일째부터 ${n[n.length - 1]}일째까지`;
		return n.length === 2 ? `${n[0]}일째와 ${n[1]}일째` : `${n.join(', ')}일째`;
	}

	const rank = $derived(every(model, obs));
	const chance = Array.from({ length: 10 }, (_, i) => { const v = 0.5 + i * 0.05; return { v, ...allRight({ ...HOME, stay: v }) }; });

	/* 격자. 가로는 화면의 px, 세로는 맑음 줄과 비 줄 */
	let width = $state(0);
	const W = $derived(width || 828), phone = $derived(W < 560), X0 = $derived(phone ? 0 : 148), U = $derived((W - X0) / DAYS);
	const Y = $derived(phone ? [50, 128] : [48, 156]), H = $derived(phone ? 180 : 204);
	const px = (d: number) => X0 + (d + 0.5) * U;
	const line = $derived(path.map((x, d) => `${d ? 'L' : 'M'}${px(d).toFixed(1)} ${Y[x]}`).join(''));
	const small = (v: number) => (v >= 0.001 ? fmt(v, 4) : v.toFixed(6));
	/* 식에 넣을 칸. 하루씩 셈하는 동안은 그날, 아니면 4일째 */
	const f = $derived.by(() => { const d = t && !run.done ? Math.max(1, t - 1) : 3, x = trace(table, d)[d], v = table.v[d - 1]; return { d, x, a: v[0], b: turns(model, 0, x), c: v[1], e: turns(model, 1, x), s: sees(model, x, obs[d]), v: table.v[d][x] }; });
</script>

{#snippet weather(x: number, r: number)}
	<svg class="mk" viewBox="-14 -14 28 28" width="28" height="28" aria-hidden="true">
		{#if x}<rect x={-r * 0.9} y={-r * 0.9} width={r * 1.8} height={r * 1.8} fill="var(--{TWO[1].tone})" />{:else}<circle r={r} fill="var(--{TWO[0].tone})" />{/if}
	</svg>
{/snippet}

<Sim
	legend={[...TWO.map((k) => ({ tone: k.tone, text: k.name, mark: k.mark })), { tone: 'hand', text: '우산 (눌러서 바꿈)', mark: 'area' }, { tone: 'model', text: '이어서 본 답', mark: 'line' }, { tone: 'ink3', text: '칸마다 남긴 길', mark: 'line' }]}
	predict={{
		ask: '3일째 하루만 우산을 들었고 그 앞뒤 날에는 들지 않았습니다. 열흘을 이어서 보면 3일째 날씨는 무엇이라고 보는 편이 더 그럴듯할까요?',
		options: ['비. 우산을 들었으니까', '맑음. 앞뒤 날이 맑아 보이니까', '반반이라 정할 수 없다'],
		answer: 1,
		because: '비가 3일째에만 왔다면 날씨가 이틀 잇달아 바뀐 것입니다. 하루에 바뀔 확률이 20%라 그런 일은 4%뿐입니다. 맑은데도 우산을 들었다고 보는 편이 3.6배 그럴듯합니다.',
		check: '계산하기를 누르고 4일째로 넘어갈 때 3일째의 파란 선을 보세요.'
	}}
	change={{ from: 'markov', text: '이번에는 날씨가 보이지 않습니다. 날씨에 따라 달라지는 우산만 보고 숨은 날씨를 거꾸로 짐작합니다.' }}
	tries={[
		{ title: '4일째에도 우산을 들게 하기', look: '우산 하나를 더했을 뿐인데 3일째부터 5일째까지 사흘의 답이 한꺼번에 비로 바뀝니다. 5일째에는 우산을 들지 않았는데도 그렇습니다.', run: () => { set({}); run.skip(DAYS); if (!obs[3]) flip(3); } },
		{ title: '어제와 오늘 날씨가 상관없다면', look: '같을 확률을 50%로 낮추면 두 답이 똑같아집니다. 어제 날씨가 오늘에 대해 아무것도 알려 주지 않으면 이어서 볼 까닭이 없습니다.', run: () => { set({ stay: 0.5 }); run.skip(DAYS); } },
		{ title: '날씨가 정말 하루걸러 바뀌었다면', look: '하루만 본 답은 열흘을 모두 맞히고, 이어서 본 답은 엿새만 맞힙니다. 날씨가 이어진다는 짐작이 틀리면 답도 틀립니다.', run: () => { const z = Array.from({ length: DAYS }, (_, d) => d % 2); set({ obs: z, sky: z, open: true }); run.skip(DAYS); } }
	]}
>
	{#snippet intro()}
		<p>창문 없는 방에서 열흘을 보냈습니다. 바깥 날씨는 볼 수 없고, 룸메이트가 우산을 들고 왔는지만 보았습니다. 비 오는 날에는 열에 아홉 번 들지만, 맑은 날에도 열에 두 번은 듭니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="grid">
			<span class="name head"></span>
			{#each obs as _, d (d)}<span class={{ d: true, cur: run.count > 0 && !run.done && d === t - 1 }}>{d + 1}일</span>{/each}

			<span class="name"><b>진짜 날씨</b><i>{open ? '창밖에서 본 날씨' : '방 안에서는 모름'}</i></span>
			{#each sky as x, d (d)}<span class="cell">{#if open}{@render weather(x, 9)}{:else}<span class="q" aria-label="모름">?</span>{/if}</span>{/each}

			<span class="name"><b>룸메이트의 우산</b><i>눌러서 바꾸기</i></span>
			{#each obs as u, d (d)}
				<span class="cell"><button type="button" class={{ umb: true, on: u }} aria-pressed={u === 1} aria-label="{d + 1}일째 우산" onclick={() => flip(d)}>
					<svg viewBox="-20 -20 40 40" width="38" height="38" aria-hidden="true"><path class="top" d="M-15 0A15 13.5 0 0 1 15 0Q11.2 -4 7.5 0Q3.8 -4 0 0Q-3.8 -4 -7.5 0Q-11.2 -4 -15 0Z" /><path class="stick" d="M0 -13.5V-16.5M0 0V11A3.6 3.6 0 0 1 -7.2 11" /></svg>
				</button></span>
			{/each}

			<span class="name"><b>하루만 본 답</b><i>{open ? `열흘 가운데 ${hits(one)}일 맞음` : '그날 우산만 보고'}</i></span>
			{#each one as x, d (d)}<span class={{ cell: true, two: true, band: d < t && path[d] !== x }}>{@render weather(x, 8)}<span class={{ n: true, bad: open && x !== sky[d] }}>{open && x !== sky[d] ? '틀림' : pct(sees(model, x, obs[d]) / (sees(model, 0, obs[d]) + sees(model, 1, obs[d])))}</span></span>{/each}
		</div>
		<div class="lattice" bind:clientWidth={width}>
			{#if phone}<p class="over"><b>이어서 본 답</b> <i>{open && run.done ? `열흘 가운데 ${hits(path)}일 맞음` : '열흘을 이어 보고'}</i></p>{/if}
			<svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="날마다 맑음 칸과 비 칸을 놓고, 가장 그럴듯한 길을 이은 그림. {path.map((x) => TWO[x].name).join(', ')}">
				{#each differ as d (d)}<rect class="band" x={X0 + d * U} y="0" width={U} height={H} />{/each}
				{#if !phone}
					<text class="big" x="0" y={(Y[0] + Y[1]) / 2 - 4}>이어서 본 답</text>
					<text class="sub" x="0" y={(Y[0] + Y[1]) / 2 + 15}>{open && run.done ? `열흘 가운데 ${hits(path)}일 맞음` : '열흘을 이어 보고'}</text>
					{#if t}<text class="sub" x="0" y={(Y[0] + Y[1]) / 2 + 33}>%는 그날까지만 본 값</text>{/if}
					{#each TWO as k, x (x)}<text class="lane" x={X0 - 8} y={Y[x] + 5} text-anchor="end">{k.name}</text>{/each}
				{:else}
					{#each TWO as k, x (x)}<text class="lane" x="0" y={x ? H - 4 : 13}>{k.name}</text>{/each}
				{/if}
				{#each { length: LAST } as _, i (i)}
					{#each [0, 1] as x (x)}
						{const from = $derived(table.from[i + 1][x])}
						{#if i + 1 < t}
							<line class="kept" x1={px(i)} y1={Y[from]} x2={px(i + 1)} y2={Y[x]} />
							{#if i + 2 === t && !run.done}<line class="lost" x1={px(i)} y1={Y[1 - from]} x2={px(i + 1)} y2={Y[x]} />{/if}
						{:else}
							{#each [0, 1] as a (a)}<line class="maybe" x1={px(i)} y1={Y[a]} x2={px(i + 1)} y2={Y[x]} />{/each}
						{/if}
					{/each}
				{/each}
				<path class="way" d={line} />
				{#each obs as _, d (d)}
					{#each TWO as k, x (x)}
						{const on = $derived(d < t && path[d] === x)}
						{const r = $derived(on ? (phone ? 9 : 11) : phone ? 6 : 7)}
						<g class={{ node: true, off: !on }}>
							{#if x}<rect x={px(d) - r * 0.9} y={Y[x] - r * 0.9} width={r * 1.8} height={r * 1.8} fill="var(--{k.tone})" />{:else}<circle cx={px(d)} cy={Y[x]} {r} fill="var(--{k.tone})" />{/if}
						</g>
						{const wrong = $derived(on && open && run.done && sky[d] !== x)}
						{#if d < t}<text class={{ n: true, lead: share(d, x) >= 0.5, wrong }} x={px(d)} y={x ? Y[x] + 29 : Y[x] - (wrong ? 22 : 18)} text-anchor="middle">{wrong ? '틀림' : pct(share(d, x))}</text>{/if}
						{#if wrong}<circle class="miss" cx={px(d)} cy={Y[x]} r={phone ? 13 : 16} />{/if}
					{/each}
				{/each}
			</svg>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="계산하기" step="하루" />
		<Slider label="오늘과 내일 날씨가 같을 확률" bind:value={stay} min={0.5} max={0.95} step={0.05} f={(v) => pct(v)} onchange={() => { full(); poke = null; }} />
		<Btn onclick={fresh}>새 열흘 뽑기</Btn>
		<Toggle label="진짜 날씨 보기" bind:checked={open} />
	{/snippet}

	{#snippet now()}
		{#if t === 0}
			<p>{obs.some((u) => u) ? `우산을 든 날은 ${span(obs.flatMap((u, d) => (u ? [d] : [])))}입니다.` : '열흘 내내 우산을 들지 않았습니다.'} 하루만 따로 보면 우산을 든 날은 모두 비라고 답하게 됩니다.</p>
		{:else if !run.done}
			<p><b class="num">{t}일째</b>에는 우산을 {obs[t - 1] ? '들었습니다' : '들지 않았습니다'}. 여기까지 이은 길은 맑음으로 끝나는 쪽과 비로 끝나는 쪽이 <span class="nb"><b class="num">{Math.round(share(t - 1, 0) * 100)} 대 {100 - Math.round(share(t - 1, 0) * 100)}</b>입니다.</span></p>
			{#if flips.length}<p>이 날을 보고 나서 {span(flips)}의 답이 {flips.length === 1 ? `${TWO[1 - path[flips[0]]].name}에서 ${TWO[path[flips[0]]].name}${path[flips[0]] ? '로' : '으로'}` : '한꺼번에'} 바뀌었습니다.</p>{/if}
		{:else}
			{#if poke}<p>{poke.d + 1}일째 우산을 {obs[poke.d] ? '들게' : '들지 않게'} 했더니 {shifted.length ? `${span(shifted)}의 답이 바뀌었습니다.` : '이어서 본 답은 하루도 바뀌지 않았습니다.'}</p>{/if}
			{#if differ.length > 2}<p>{span(differ)}는 두 답이 다릅니다.</p>
			{:else}{#each differ as d (d)}<p>{d + 1}일째에는 우산{obs[d] ? '을 들었지만' : '이 없었지만'}, 가장 그럴듯한 길끼리 견주면 {path[d] ? '비가 맑음보다' : '맑음이 비보다'} <b class="num">{fmt(lead(model, obs, d), 1)}배</b> 그럴듯합니다.</p>{:else}<p>두 답이 열흘 모두 같습니다.</p>{/each}{/if}
			{#if open}<p>진짜 날씨와 견주면 하루만 본 답은 <b class="num">{hits(one)}일</b>, 이어서 본 답은 <span class="nb"><b class="num">{hits(path)}일</b> 맞았습니다.</span></p>
			{:else}<p>가장 그럴듯한 길이지만, 열흘이 모두 맞을 확률은 <span class="nb"><b class="num">{pct(rank[0].p)}</b>입니다.</span></p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>어느 칸이든 전날에서 오는 길은 두 갈래입니다. 둘 가운데 더 그럴듯한 길만 남기고 하나는 버립니다. 그럴듯한 정도는 <b>전날 칸의 값</b>에 <b>날씨가 그렇게 이어질 확률</b>과 <b>그 날씨에 우산이 그렇게 보일 확률</b>을 곱한 값입니다. 마지막 날에 값이 큰 칸을 고르고, 남긴 길을 거꾸로 따라가면 답이 나옵니다.</p>
		<p>열흘의 날씨는 1,024가지나 되지만 하루에 네 갈래만 견주면 됩니다. 마르코프 연쇄에서는 내일이 오늘에만 달렸습니다. 그래서 오늘 같은 칸에서 만난 두 길은 앞으로 곱할 값이 똑같고, 지금 진 길은 뒤집을 수 없습니다.</p>
		<p>상태가 숨어 있는 이런 마르코프 연쇄를 숨은 마르코프 모형(HMM), 가장 그럴듯한 길을 찾는 이 계산법을 비터비 알고리즘이라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{v_t(x)}=\max_{y}\big[\,v_{t-1}(y)\cdot P(y\to x)\,\big]\cdot P(u_t\mid x)`} say="t일째 x 칸의 값은, 전날 y 칸의 값과 y에서 x로 넘어갈 확률을 곱한 것 가운데 큰 쪽에, x일 때 그 우산이 보일 확률을 곱한 값">
			<span class="k-model">v<sub>t</sub>(x)</span>는 t일째 x 칸의 값, 곧 그날 날씨가 x로 끝나는 길 가운데 가장 그럴듯한 길의 확률입니다. x와 y는 맑음이나 비, u는 그날의 우산입니다. {f.d + 1}일째 {TWO[f.x].name} 칸이라면 이렇습니다.
		</Formula>
		<Formula html={tex`\max(\live{a}{0.0000}\times\live{b}{0.00},\ \live{c}{0.0000}\times\live{e}{0.00})\times\live{s}{0.0}=\model{\live{v}{0.0000}}`} live={{ a: small(f.a), b: fmt(f.b, 2), c: small(f.c), e: fmt(f.e, 2), s: fmt(f.s, 1), v: small(f.v) }} say="두 갈래 가운데 큰 쪽에 우산이 보일 확률을 곱한다">
			괄호 안의 앞은 전날이 맑음일 때, 뒤는 비일 때입니다. 칸에 적은 %는 그날 두 칸의 값을 더해 100%가 되게 맞춘 것입니다. 그날까지의 우산만 본 값이라, 뒤에 본 우산이 답을 뒤집으면 파란 선이 %가 작은 칸을 지나기도 합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="cap">날씨 1,024가지의 확률을 모두 계산해 큰 것부터 다섯 개</p>
		<Bars label="가장 그럴듯한 날씨 다섯 가지의 확률" labelWidth="10.6em" f={(v) => pct(v)} max={Math.max(0.3, rank[0].p)} items={rank.slice(0, 5).map((a, i) => ({ label: a.path.map((x) => (x ? '비' : '맑')).join(''), value: a.p, tone: i ? 'ink3' as const : 'model' as const }))} />
		<p class="rest">나머지 1,019가지를 더하면 {pct(1 - rank.slice(0, 5).reduce((s, a) => s + a.p, 0))}입니다.</p>
		<Chart label="오늘과 내일 날씨가 같을 확률에 따라, 열흘을 모두 맞힐 확률" height={210} x={[0.5, 0.95]} y={[0, 0.8]} fx={(v) => pct(v)} fy={(v) => pct(v)} ylabel="열흘을 모두 맞힐 확률" xlabel="오늘과 내일 날씨가 같을 확률" vline={{ at: stay, text: '지금' }}
			series={[{ name: '이어서', data: chance.map((c) => [c.v, c.joined] as const), tone: 'model' }, { name: '하루만', data: chance.map((c) => [c.v, c.alone] as const), tone: 'ink3', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>가장 그럴듯한 길 하나를 고른 것이지 진짜 날씨를 알아낸 것은 아닙니다. 날씨가 같을 확률이 80%일 때 열흘을 모두 맞힐 확률은 하루만 보면 20%, 이어서 보면 32%입니다. 맞힌 날수로 세면 평균 8.5일과 8.6일로 거의 같습니다.</p>
		<p>날씨가 이어질 확률과 우산을 들 확률을 미리 알아야 계산할 수 있습니다. 실제로는 이 숫자들도 모아 둔 자료에서 찾아야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1966년 레너드 바움과 테드 페트리가 상태가 숨은 마르코프 연쇄를 다룬 논문을 냈습니다. 이듬해 앤드루 비터비가 잡음이 섞인 신호에서 원래 부호를 되찾는 계산법을 발표했고, 그 계산법은 휴대전화와 위성 통신, 음성 인식에 쓰였습니다.</p>
	{/snippet}
</Sim>

<style>
	.grid { display: grid; grid-template-columns: 148px repeat(10, minmax(0, 1fr)); align-items: stretch; }
	.name { display: flex; flex-direction: column; justify-content: center; line-height: 1.35; }
	.name b, .over b { font-size: 15px; font-weight: 650; }
	i { font-style: normal; font-size: 13px; color: var(--ink2); }
	.d { font-size: 13px; color: var(--ink2); text-align: center; padding-bottom: 2px; }
	.d.cur { color: var(--model-ink); font-weight: 700; }
	.cell { display: flex; align-items: center; justify-content: center; min-height: 50px; }
	.two { flex-direction: column; padding: 8px 0 4px; margin-top: 10px; }
	.q { font-size: 17px; color: var(--ink3); }
	.umb { display: flex; align-items: center; justify-content: center; width: calc(100% - 8px); max-width: 60px; height: 54px; padding: 0; background: var(--paper); border: 1px solid var(--rule2); border-radius: 3px; cursor: pointer; }
	.umb.on { border-color: var(--hand); background: var(--hand-soft); }
	.umb:hover { border-color: var(--hand); }
	.top { fill: none; stroke: var(--rule2); stroke-width: 1.5; }
	.stick { fill: none; stroke: var(--rule2); stroke-width: 2; stroke-linecap: round; }
	.on .top { fill: var(--hand); stroke: var(--hand); }
	.on .stick { stroke: var(--hand); }
	.n { font-size: 13px; color: var(--ink2); fill: var(--ink2); line-height: 1.3; font-variant-numeric: tabular-nums; }
	.n.lead { fill: var(--ink); font-weight: 650; }
	.bad { color: var(--err); font-weight: 650; }
	span.band { background: var(--paper2); }
	rect.band { fill: var(--paper2); }
	.lattice { overflow: hidden; }
	.lattice svg { display: block; }
	.big { font-size: 15px; font-weight: 650; fill: var(--ink); }
	.sub { font-size: 13px; fill: var(--ink2); }
	.lane { font-size: 13px; font-weight: 550; fill: var(--ink2); }
	.maybe { stroke: var(--rule); stroke-width: 1; }
	.kept { stroke: var(--ink3); stroke-width: 1.5; }
	.lost { stroke: var(--ink3); stroke-width: 1.5; stroke-dasharray: 3 4; opacity: 0.7; }
	.way { fill: none; stroke: var(--model); stroke-width: 5; stroke-linejoin: round; stroke-linecap: round; }
	.node { stroke: var(--paper); stroke-width: 2; }
	.off { opacity: 0.35; }
	.miss { fill: none; stroke: var(--err); stroke-width: 2.5; }
	.n.wrong { fill: var(--err); font-weight: 650; }
	.nb { white-space: nowrap; }
	.cap { font-size: 14px; line-height: 1.6; color: var(--ink2); margin: 0 0 4px; }
	.rest { font-size: 14px; line-height: 1.6; color: var(--ink2); margin: 2px 0 20px; }
	.over { margin: 10px 0 0; }
	@media (max-width: 619px) {
		.grid { grid-template-columns: repeat(10, minmax(0, 1fr)); }
		.name { grid-column: 1 / -1; flex-direction: row; justify-content: flex-start; align-items: baseline; gap: 8px; padding-top: 10px; }
		.head { display: none; }
		.umb { width: calc(100% - 3px); height: 44px; }
		.umb svg { width: 28px; height: 28px; }
		.cell { min-height: 32px; }
		.two { margin-top: 0; padding-top: 2px; }
		.n { font-size: 12px; }
	}
</style>
