<script lang="ts">
	import { Sim, Player, Slider, Choice, Toggle, Btn, Chart, Formula, Runner, tex, fmt, josa, linspace } from '#kit';
	import Room from '../../worlds/room/Room.svelte';
	import { FLOOR, follow, GOAL, MOVE_NAME, next, pay, PIT, SNACK, WALL, type Kind, type Room as Rooms } from '../../worlds/room/room';
	import { four } from '../../worlds/room/plan';
	import { byPolicy, byValue, errors, HOME, only, SLIP, steps } from './algo';

	let cell = $state.raw<readonly Kind[]>(HOME.cell), robot = $state(HOME.start), slip = $state(false), gamma = $state(0.9), way = $state<'value' | 'policy'>('value');
	const room: Rooms = $derived({ ...HOME, cell, rules: { ...HOME.rules, slip: slip ? SLIP : 0 } });

	/* 되풀이한 모습을 끝까지 미리 만들어 두고 k번째를 보여 준다. 끝난 뒤에는 할인율이나 방을 바꾸면 끝난 모습이 바로 바뀐다 */
	const V1 = $derived(byValue(room, gamma)), V2 = $derived(byPolicy(room, gamma));
	const frames = $derived(way === 'value' ? V1 : V2), end = $derived(frames.length - 1);
	const run = new Runner({ rate: 1.7, step() { run.rate = run.count < 14 ? 1.7 : 4; return run.count + 1 < end; }, reset() { run.rate = 1.7; } });
	const k = $derived(run.done ? end : Math.min(run.count, end)), f = $derived(frames[k]);
	const turn = $derived(way === 'value' ? k : Math.ceil(k / 2));

	const walk = $derived(follow(room, f.arrow, robot)), last = $derived(walk.path[walk.path.length - 1]), walks = $derived(walk.path.length - 1);
	const show = $derived(way === 'value' ? f.V[robot] > 0 : k > 0);
	const changed = $derived(f.hot.filter(Boolean).length);
	const nth = (n: number) => (n <= 10 ? '첫 두 세 네 다섯 여섯 일곱 여덟 아홉 열'.split(' ')[n - 1] + ' 번째' : `${n}번째`);
	const minus = $derived(f.V.some((v) => v < -0.5));

	/* 식에 넣을 숫자: 로봇이 선 칸에서 네 방향으로 갈 때의 값 */
	const q = $derived(four(room, f.V, robot, gamma)), top = $derived(q.indexOf(Math.max(...q))), to = $derived(next(room, robot, top));

	function press(i: number) {
		if (i === robot || cell[i] === GOAL || cell[i] === SNACK) return;
		const c = cell.slice(); c[i] = c[i] === FLOOR ? WALL : c[i] === WALL ? PIT : FLOOR; cell = c;
	}
	const mine = $derived(cell !== HOME.cell);
	function home() { cell = HOME.cell; robot = HOME.start; }
	function go(set: { g?: number; s?: boolean; w?: 'value' | 'policy' }) { home(); gamma = set.g ?? 0.9; slip = set.s ?? false; way = set.w ?? 'value'; run.restart(); }

	/* 할인율마다, 한쪽 목표만 있을 때 로봇이 선 칸의 값 */
	const G = linspace(0.5, 1, 26);
	const near = $derived(G.map((g) => only(room, SNACK, g))), far = $derived(G.map((g) => only(room, GOAL, g)));
	const nearLine = $derived(G.map((g, i) => [g, near[i][robot]] as [number, number])), farLine = $derived(G.map((g, i) => [g, far[i][robot]] as [number, number]));
	const dn = $derived(steps(room, robot, SNACK)), df = $derived(steps(room, robot, GOAL));
	const e1 = $derived(errors(room, gamma, V1)), e2 = $derived(errors(room, gamma, V2));
</script>

<Sim
	legend={[
		{ tone: 'model', text: '칸의 값 (앞으로 받을 점수의 어림)', mark: 'area' }, ...(minus ? [{ tone: 'err' as const, text: '0보다 작은 값', mark: 'area' as const }] : []),
		{ tone: 'good', text: '목표', mark: 'square' }, { tone: 'err', text: '웅덩이', mark: 'square' }, { tone: 'ink2', text: '벽', mark: 'square' },
		...(show ? [{ tone: 'model' as const, text: '로봇이 갈 길', mark: 'line' as const }] : []), { tone: 'hand', text: '로봇 (끌어서 옮길 수 있음)', mark: 'ring' }
	]}
	predict={{
		ask: '실행을 누르면 목표의 점수가 온 방으로 번집니다. 값이 다 번질 때까지 로봇은 몇 걸음이나 걸을까요?',
		options: ['한 걸음도 걷지 않는다', '열 걸음쯤 걷는다', '백 걸음 넘게 헤맨다'],
		answer: 0,
		because: '지도와 규칙을 모두 알고 있으므로 걸어 보지 않고 앉아서 계산만 합니다. 계산이 끝나면 어느 칸에 놓아도 갈 길이 이미 정해져 있습니다.',
		check: '실행하는 동안 로봇을 지켜보고, 끝난 뒤 로봇을 끌어 옮겨 보세요.'
	}}
	change={{ from: 'bandit', text: '한 번 고를 때마다 서 있는 자리가 바뀝니다. 그래서 지금 받는 점수에 다음 자리의 값까지 더해서 견줍니다.' }}
	tries={[
		{ title: '할인율을 0.7로 낮추기', look: '파란색이 목표 둘레에만 남고, 로봇은 세 걸음 앞의 30점으로 갑니다. 열 걸음 뒤의 100점은 4점으로 깎여 보입니다.', run: () => go({ g: 0.7 }) },
		{ title: '바닥을 미끄럽게 하기', look: '웅덩이 바로 위를 지나던 길이 한 줄 위로 올라갑니다. 두 걸음을 더 걷더라도 빠질 위험이 없는 길의 값이 더 큽니다.', run: () => go({ s: true }) },
		{ title: '미끄러운 방을 정책 반복으로 풀기', look: '처음에는 모두 오른쪽만 봅니다. 값을 매겨 웅덩이로 가는 칸이 자홍색으로 드러나면 화살표를 돌립니다. 가치 반복은 값을 28번, 정책 반복은 화살표를 5번 고치고 같은 답에 닿습니다.', run: () => go({ s: true, w: 'policy' }) },
		{ title: '조금도 깎지 않기 (할인율 1)', look: '이번에는 길을 찾지 못합니다. 모든 칸이 100이 되어 목표가 얼마나 먼지 값에 남지 않습니다. 로봇은 방 끝에 막혀 섭니다.', run: () => go({ g: 1 }) }
	]}
>
	{#snippet intro()}
		<p>로봇은 이 방의 지도와 규칙을 모두 압니다. 초록 칸에 들어가면 점수를 받고 웅덩이에 빠지면 100점을 잃습니다. 멀리 있는 100점을 보고 지금 어느 쪽으로 가야 할지 알려면, 가운데 칸들에도 값을 매겨야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Room {room} label="로봇 방의 지도. 칸마다 값이 적혀 있다" value={(i) => f.V[i]} arrow={(i) => f.arrow[i]} hot={(i) => f.hot[i] && !run.done} path={show ? walk.path : []} {robot} onrobot={(i) => (robot = i)} onpress={press} maxHeight={498} />
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 번" />
		<Slider label="할인율 γ" bind:value={gamma} min={0.5} max={1} step={0.01} f={(v) => fmt(v, 2)} ends={['가까운 점수만 본다', '먼 점수도 본다']} />
		<Choice label="세는 방법" bind:value={way} options={[{ value: 'value', label: '가치 반복' }, { value: 'policy', label: '정책 반복' }]} onchange={() => run.reset()} />
		<Toggle label="미끄러운 바닥" bind:checked={slip} />
		{#if mine}<Btn onclick={home}>처음 방으로</Btn>{/if}
	{/snippet}

	{#snippet now()}
		{#if k === 0}
			<p>{way === 'value' ? '아직 아무 칸도 세지 않아 모두 0입니다. 아는 것은 목표와 웅덩이의 점수뿐입니다.' : '화살표를 모두 오른쪽으로 놓고 시작합니다. 좋은 화살표인지는 값을 매겨 봐야 압니다.'}</p>
			<p>칸을 누르면 벽, 웅덩이, 바닥으로 차례로 바뀝니다.</p>
		{:else if run.done}
			<p>{way === 'policy' ? `화살표를 ${turn - 1}번 고치고 나니 더 바꿀 것이 없습니다.` : `값을 ${turn - 1}번 고치고 나니 ${slip ? '0.05 넘게' : '더'} 바뀌는 칸이 없습니다.`}</p>
			{#if walk.done}<p>로봇이 선 칸의 값은 <b class="num">{fmt(f.V[robot], 1)}</b>입니다. {slip ? '미끄러지지 않고 ' : ''}화살표를 따라 <b class="num">{walks}</b>걸음 가면 {fmt(pay(room, last), 0)}점짜리 칸에 닿습니다. {slip || walks < 2 ? '' : `${fmt(pay(room, last), 0)}에 할인율 ${josa(fmt(gamma, 2), '을')} ${walks - 1}번 곱한 값입니다.`}</p>
			{:else}<p>화살표를 따라가도 목표에 닿지 못합니다. {gamma === 1 ? '이웃 칸의 값이 모두 같아서 어느 쪽이 가까운지 알 수 없습니다.' : '갈 수 있는 목표가 없습니다.'}</p>{/if}
			<p>할인율이나 방을 바꾸면 값도 바로 바뀝니다.</p>
		{:else if way === 'value'}
			<p>{nth(k)}로 모든 칸을 고쳤습니다. 테두리를 두른 <b class="num">{changed}</b>칸의 값이 바뀌었습니다. {slip ? '' : `목표에서 ${k}걸음 안쪽까지 값이 번졌습니다.`}</p>
			<p>{f.V[robot] > 0 ? `로봇이 선 칸의 값은 ${fmt(f.V[robot], 1)}입니다.` : '로봇이 선 칸에는 아직 아무 값도 닿지 않았습니다.'}</p>
		{:else if f.phase === 'evaluate'}
			<p><b>{nth(turn)} 값 매기기.</b> 지금 화살표대로만 걸을 때 칸마다 얼마를 받게 되는지 계산했습니다. {minus ? `자홍색 칸에서 출발하면 웅덩이에 ${slip ? '빠지기 쉽습니다' : '빠집니다'}.` : `이제 웅덩이${slip ? '에 빠지기 쉬운' : '로 가는'} 칸은 없습니다.`}</p>
		{:else}
			<p><b>{nth(turn)} 화살표 고치기.</b> 테두리를 두른 <b class="num">{changed}</b>칸의 화살표를 값이 더 큰 쪽으로 돌렸습니다.</p>
		{/if}
		{#if slip}<p>바닥이 미끄러워서 다섯 번에 한 번은 고른 방향의 왼쪽이나 오른쪽으로 갑니다.</p>{/if}
	{/snippet}

	{#snippet how()}
		<p>칸의 값은 거기서 출발하면 앞으로 받게 될 점수입니다. 목표 바로 옆 칸은 100입니다. 한 걸음 늦게 받을 때마다 점수를 조금 깎는데, 이때 곱하는 수를 할인율이라고 합니다. 할인율이 0.9라면 그 옆 칸은 90이고, 또 그 옆은 81입니다. 모든 칸을 이웃의 값으로 고치기를 되풀이하면 값이 한 칸씩 번져 나갑니다. 이것이 <b>가치 반복</b>입니다.</p>
		<p>다 번지고 나면 칸마다 어느 쪽으로 가야 가장 많이 받는지 정해집니다. 칸 안의 작은 화살표가 그 방향입니다. 바닥이 미끄러우면 옆으로 미끄러지는 경우도 함께 계산하므로, 웅덩이 가까이에서는 값이 더 큰 칸을 두고 돌아가기도 합니다.</p>
		<p><b>정책 반복</b>은 화살표부터 정합니다. 화살표대로 걸으면 얼마를 받는지 정확히 계산하고, 그 값을 보고 화살표를 고칩니다. 되풀이하는 횟수는 적지만 한 번에 하는 계산이 많습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{V(s)}=\max_{a}\ \bigl(\good{r}+\hand{\gamma}\,\model{V(s')}\bigr)`} say="칸 에스의 값은, 갈 수 있는 방향 가운데, 받는 점수 알에 감마 곱하기 다음 칸의 값을 더한 것이 가장 큰 값">
			s는 지금 칸, a는 갈 방향입니다. <span class="k-good">r</span>은 그쪽으로 갈 때 바로 받는 점수, <span class="k-model">V(s′)</span>은 다음 칸의 값입니다. 할인율 <span class="k-hand">γ</span>는 한 걸음 늦을 때마다 곱하는 수입니다. 네 방향을 모두 세어 보고 가장 큰 것을 적습니다.
		</Formula>
		<Formula html={tex`\max\left(\live{u}{0},\ \live{r}{0},\ \live{d}{0},\ \live{l}{0}\right)=\model{\live{v}{0}}`} live={{ u: fmt(q[0], 1), r: fmt(q[1], 1), d: fmt(q[2], 1), l: fmt(q[3], 1), v: fmt(q[top], 1) }} say="로봇이 선 칸에서 위, 오른쪽, 아래, 왼쪽으로 갈 때의 값 가운데 가장 큰 것">
			로봇이 선 칸에서 위, 오른쪽, 아래, 왼쪽으로 갈 때의 값입니다. {#if slip}미끄러지는 경우까지 확률로 평균 냈습니다.{:else if q[top] > 0}{josa(MOVE_NAME[top], '은')} {fmt(pay(room, to), 0)} + {fmt(gamma, 2)} × {fmt(f.V[to], 1)}입니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="할인율에 따라 로봇이 선 칸에서 본 두 목표의 값" height={230} x={[0.5, 1]} y={[0, 100]} ylabel="로봇이 선 칸에서 본 값" xlabel="할인율 γ" vline={{ at: gamma, text: `지금 ${fmt(gamma, 2)}` }}
			series={[...(df === null ? [] : [{ name: `100점 (${df}걸음)`, data: farLine, tone: 'good' as const }]), ...(dn === null ? [] : [{ name: `30점 (${dn}걸음)`, data: nearLine, tone: 'ink3' as const, dash: true }])]} empty="갈 수 있는 목표가 없습니다" />
		<Chart label="되풀이할 때마다 정답과 가장 많이 다른 칸의 차이" height={210} zero ylabel="정답과 가장 많이 다른 칸의 차이" xlabel="되풀이한 횟수" series={[{ name: '가치 반복', data: e1, tone: 'model' }, { name: '정책 반복', data: e2, tone: 'c4' }]} />
	{/snippet}

	{#snippet limit()}
		<p>어디로 가면 무엇이 나오는지 모두 알아야 쓸 수 있습니다. 지도를 모르는 로봇은 직접 걸어 보며 값을 어림해야 합니다.</p>
		<p>칸이 많아져도 어렵습니다. 바둑은 돌이 놓이는 모양이 너무 많아서 모양마다 값을 적어 둘 곳이 없습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1957년 리처드 벨먼이 낡은 장비를 언제 바꿀지 정하는 문제에서 나온 식을 다루며 가치 반복의 바탕을 세웠습니다. 정책 반복은 로널드 하워드가 유통회사 시어스의 상품 안내책을 어떤 손님에게 보낼지 정하다가 만들었고, 1960년에 책으로 발표했습니다. 안내책을 보내는 비용과 그 손님이 다음 철에 살 물건까지 함께 따져야 하는 문제였습니다.</p>
	{/snippet}
</Sim>
