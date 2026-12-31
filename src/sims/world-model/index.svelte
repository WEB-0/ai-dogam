<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Choice, Btn, Chart, Formula, Runner, tex, fmt, int, josa, type Tone } from '#kit';
	import { FLOOR, GOAL, MOVE_NAME, WALL, type Kind } from '../../worlds/room/room';
	import Maps from './Maps.svelte';
	import { Dyna, HOME, MOVED, RATE, replay, SHORT, type Edit } from './algo';
	import { look, shortest } from './look';

	/* 판마다 걸린 걸음 수가 여러 운으로 돌린 가운데값에 가까운 운을 골랐다 */
	const SEED = 2362, FIRST = 14, LAST = 30, NS = [0, 5, 50] as const;
	/** 같은 운으로 머릿속 연습 없이 걸은 로봇. 벽에 부딪친 횟수를 견준다 */
	const plain = replay(0, SEED, LAST, []);
	const TONE: Record<number, Tone> = { 0: 'ink3', 5: 'c4', 50: 'model' };

	let n = $state<number>(5), edits = $state.raw<Edit[]>([]), refused = $state(false);
	/** 해 본 연습 횟수마다 판마다 걸린 걸음 수 */
	let tried = $state.raw<Record<number, number[]>>({});
	const fresh = (k: number, walk = FIRST) => { const d = new Dyna(HOME, k, SEED); for (let t = 0; t < walk; t++) d.step(); return d; };
	let bot = fresh(5), tick = $state(0);
	const v = $derived.by(() => { void tick; return look(bot); }), room = $derived.by(() => { void tick; return bot.room; }), short = $derived(shortest(room)), rounds = $derived(v.steps.length);

	const run = new Runner({
		rate: 6,
		step() {
			if (bot.step()) note();
			/* 판이 길어질수록, 판이 거듭될수록 빨리 걷는다 */
			run.rate = Math.min(420, 7 * 1.12 ** Math.max(0, bot.steps.length - 1) * 1.03 ** (bot.trail.length - 1));
			tick++; refused = false;
			return bot.steps.length < last();
		},
		reset() { cut(edits[0]?.at); edits = []; bot = fresh(n); run.rate = 6; refused = false; tick++; }
	});
	/** 방을 바꾼 뒤에는 스무 판을 더 걷는다 */
	const last = () => Math.max(LAST, (edits.at(-1)?.at ?? 0) + 20);
	const note = () => { if (edits.length || (tried[n]?.length ?? 0) < bot.steps.length) tried = { ...tried, [n]: bot.steps.slice() }; };
	/** 방이 바뀐 뒤의 기록은 다른 연습 횟수의 기록과 견줄 수 없으므로 지운다 */
	const cut = (at?: number) => { if (at !== undefined) tried = Object.fromEntries(Object.entries(tried).map(([k, s]) => [k, s.slice(0, at)]).filter(([, s]) => s.length)); };

	/** 이번 판을 끝까지 */
	function round() {
		run.pause();
		const e = bot.steps.length; let k = 0;
		while (k < 60000 && bot.steps.length === e) { bot.step(); k++; }
		if (bot.steps.length > e) note();
		run.count += k; run.done = bot.steps.length >= last(); tick++; refused = false;
	}
	/** 같은 운으로, 같은 판 수만큼 다시 걸은 모습으로 바꾼다 */
	function choose(k: number) {
		const e = bot.steps.length;
		bot = e || edits.length ? replay(k, SEED, e, edits) : fresh(k, bot.walked);
		if (e) note();
		tick++;
	}
	function change(cell: readonly Kind[]) {
		const at = bot.steps.length;
		cut(at); edits = [...edits.filter((x) => x.at !== at), { at, cell }];
		bot.room = { ...bot.room, cell }; run.done = false; tick++;
	}
	function press(i: number) {
		if (i === HOME.start || i === bot.i || room.cell[i] === GOAL) return;
		const cell = room.cell.slice(); cell[i] = cell[i] === WALL ? FLOOR : WALL;
		refused = !shortest({ ...room, cell });
		if (!refused) change(cell);
	}
	/** 해 보기: 방을 처음으로 돌리고 연습 횟수와 판 수를 맞춘다 */
	function go(k: number, e: number, cell?: readonly Kind[]) { run.reset(); n = k; choose(k); for (let t = 0; t < e; t++) round(); if (cell) change(cell); run.rate = 6; run.play(); }

	/* 연습하지 않은 로봇의 기록은 견줄 바탕으로 늘 그려 둔다 */
	const far = $derived(Math.max(rounds, ...Object.values(tried).map((s) => s.length)));
	const lines = $derived(NS.flatMap((k) => {
		const s = tried[k] ?? (k ? [] : plain.steps.slice(0, Math.min(far, edits[0]?.at ?? LAST)));
		return s.length ? [{ name: k ? `머릿속 연습 ${k}번` : '머릿속 연습 없음', data: s.map((x, i) => [i + 1, x] as [number, number]), tone: TONE[k], dash: k !== n }] : [];
	}));
	const moved = $derived(edits.length > 0), wrong = $derived(v.wrong.length + v.gone.length), found = $derived(v.path.length - 1);
	const list = $derived(v.steps.slice(-4).map(int).join(', ')), from = $derived(rounds - Math.min(4, rounds) + 1);

	/* 책의 그림처럼 서른 번씩 돌린 평균. 화면이 뜬 뒤 조금씩 나누어 계산한다 */
	const RUNS = 30, SWEEP = [0, 1, 2, 3, 5, 10, 20, 50];
	let book = $state.raw<Record<number, { steps: number[]; bump: number; walk: number }>>({});
	onMount(() => {
		let timer: ReturnType<typeof setTimeout>;
		const jobs = [0, 5, 50, 1, 2, 3, 10, 20].flatMap((k) => Array.from({ length: RUNS }, (_, s) => [k, s + 1] as const)), sum: typeof book = {};
		const work = () => {
			const end = performance.now() + 6;
			while (jobs.length && !run.playing && performance.now() < end) {
				const [k, s] = jobs.shift()!, a = (sum[k] ??= { steps: new Array(LAST).fill(0), bump: 0, walk: 0 }), d = new Dyna(HOME, k, s);
				let b0 = 0, w0 = 0;
				for (let e = 0; e < LAST; e++) { d.finish(); a.steps[e] += d.steps[e] / RUNS; if (!e) { b0 = d.bumped; w0 = d.walked; } if (e === 9) { a.bump += (d.bumped - b0) / RUNS; a.walk += (d.walked - w0) / RUNS; } }
				if (s === RUNS) book = { ...book, [k]: a };
			}
			if (jobs.length) timer = setTimeout(work, run.playing ? 250 : 4);
		};
		timer = setTimeout(work, 300);
		return () => clearTimeout(timer);
	});
	const mean = $derived(NS.flatMap((k) => (book[k] ? [{ name: k ? `${k}번` : '연습 없음', data: book[k].steps.slice(1).map((s, i) => [i + 2, s] as [number, number]), tone: TONE[k], dash: k === 0 }] : [])));
	const bumps = $derived(SWEEP.flatMap((k) => (book[k] ? [[k, book[k].bump] as [number, number]] : [])));

	const f = $derived(n ? v.last : v.real), at = $derived(f ? `${Math.floor(f.i / HOME.cols) + 1}행 ${(f.i % HOME.cols) + 1}열에서 ${josa(MOVE_NAME[f.a], '으로')}` : '');
</script>

<Sim
	legend={[
		{ tone: 'ink2', text: '벽', mark: 'square' }, ...(moved ? [] : [{ tone: 'good' as const, text: '목표', mark: 'square' as const }]), { tone: 'rule2', text: '아직 모르는 칸 (빗금)', mark: 'area' },
		...(rounds ? [{ tone: 'model' as const, text: '칸의 값 (받을 점수의 어림)과 나은 방향', mark: 'area' as const }] : []),
		...(n ? [{ tone: 'model' as const, text: '머릿속에서 되풀이한 걸음 (옅은 화살표)', mark: 'line' as const }] : []),
		...(wrong ? [{ tone: 'err' as const, text: '이제는 틀린 기억', mark: 'line' as const }] : []), ...(moved ? [{ tone: 'hand' as const, text: '바꾼 칸', mark: 'ring' as const }] : [])
	]}
	predict={{
		ask: '로봇은 첫 판에 671걸음을 헤맨 끝에 목표를 처음 찾습니다. 한 걸음 걸을 때마다 지난 걸음 가운데 50개를 골라 머릿속에서 되풀이하면, 셋째 판에는 몇 걸음쯤 걸릴까요?',
		options: ['500걸음쯤', '100걸음쯤', '20걸음이 안 걸린다'],
		answer: 2,
		because: '15걸음입니다. 가장 짧은 길이 14걸음이니 거의 헤매지 않습니다. 목표에서 받은 점수가 머릿속에서 출발점까지 번져서, 실제로 다시 헤맬 필요가 없습니다. 연습하지 않은 로봇은 셋째 판에도 348걸음을 걷습니다.',
		check: '‘50번’을 고르고 셋째 판까지 걷게 해 보세요. ‘한 판 끝까지’를 누르면 금방 갑니다.'
	}}
	change={{ from: 'q-learning', text: '실제로 걸은 걸음을 적어 두었다가 머릿속에서 여러 번 되풀이합니다.' }}
	tries={[
		{ title: '연습 없이 세 판 걷기', look: '셋째 판을 마쳐도 머릿속 지도에는 목표 옆 몇 칸에만 값이 있습니다. 한 걸음 걸을 때 한 칸만 배우기 때문입니다. 연습 횟수를 50번으로 바꾸면 같은 세 판이 어떻게 달라지는지 바로 보입니다.', run: () => go(0, 3) },
		{ title: '목표를 찾은 직후부터 50번씩 연습하기', look: '둘째 판이 시작되면 값과 화살표가 목표에서 출발점 쪽으로 번져 옵니다. 로봇이 실제로 걷는 것은 35걸음뿐입니다.', run: () => go(50, 1) },
		{ title: '목표 바로 옆 벽을 허물기', look: '10걸음짜리 지름길이 생겼지만 로봇은 쓰지 않습니다. 머릿속 지도에는 벽이 그대로 있고(자홍색 선), 로봇은 이미 아는 길에 만족해서 그 벽을 다시 확인하지 않습니다.', run: () => go(50, 10, SHORT.cell) },
		{ title: '다니던 길을 막고 위쪽을 열기', look: '막힌 곳은 몇 번 부딪치고 압니다. 위쪽이 열린 것은 모릅니다. 머릿속으로 아무리 연습해도 벽으로 적힌 곳은 길이 되지 않습니다. 1,676걸음이 걸려서, 아무것도 모르던 첫 판보다도 오래 헤맵니다.', run: () => go(50, 10, MOVED.cell) }
	]}
>
	{#snippet intro()}
		<p>로봇은 벽도 목표도 모르는 방에 들어왔습니다. 부딪쳐 보며 배울 수는 있지만 실제 로봇은 부딪칠 때마다 조금씩 망가집니다. 그래서 한 번 겪은 일을 머릿속 지도에 적어 두고 그 안에서도 걸어 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Maps {room} {v} onpress={press} />
		<div class="log"><Chart label="판마다 목표까지 걸린 걸음 수" series={lines} zero height={lines.length ? 150 : 179} x={[1, Math.max(12, rounds)]} y={lines.length ? undefined : [0, 700]} ylabel="목표까지 걸린 걸음 수" xlabel="판" empty="한 판을 마칠 때마다 점이 하나씩 찍힙니다" /></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 걸음" always={moved || rounds > 0} />
		<Btn onclick={round} disabled={run.done}>한 판 끝까지</Btn>
		<Choice label="한 걸음 걸을 때마다 머릿속 연습" bind:value={n} options={NS.map((k) => ({ value: k as number, label: k ? k + '번' : '안 함' }))} onchange={choose} />
	{/snippet}

	{#snippet now()}
		{#if refused}
			<p>그 칸까지 막으면 목표로 가는 길이 없어서 막지 않았습니다.</p>
		{:else if !rounds}
			<p>로봇은 목표가 어디 있는지 모른 채 아무 데나 걷고 있습니다. <b class="num">{int(v.walked)}</b>걸음을 걸었고 벽에 {int(v.bumped)}번 부딪쳤습니다.</p>
			<p>머릿속 지도에는 걸어 본 <b class="num">{v.count}</b>칸만 있습니다. {n ? '아직 점수를 받은 적이 없어서 되풀이해도 배우는 것이 없습니다.' : ''}</p>
			<p>실제 방의 칸을 누르면 벽을 세우거나 허뭅니다.</p>
		{:else if moved}
			<p>방이 바뀐 뒤 {rounds > edits[0].at ? `${rounds - edits[0].at}판을 마쳤습니다. 마지막 판은 ${josa(int(v.steps[rounds - 1]) + '걸음', '이')} 걸렸습니다.` : `이번 판에 ${int(v.k)}걸음을 걸었습니다.`} 지금 방에서 가장 짧은 길은 {short}걸음입니다.</p>
			{#if wrong}<p>머릿속 지도에는 <span class="k-err">틀린 기억</span>이 <b class="num">{wrong}</b>곳 남아 있습니다. 그 자리에 다시 가 보기 전에는 고쳐지지 않습니다.</p>
			{:else}<p>머릿속 지도에 남은 틀린 기억이 없습니다.</p>{/if}
		{:else}
			<p>{josa(rounds + '판', '을')} 마쳤습니다. {rounds > 4 ? '마지막 네 판은' : rounds > 1 ? '판마다' : '첫 판에'} {list}걸음이 걸렸습니다.</p>
			<p>벽에는 모두 <b class="num">{int(v.bumps[rounds - 1])}</b>번 부딪쳤습니다.{#if n}{' '}연습하지 않은 로봇은 {rounds === 1 ? '첫 판에 똑같이' : `같은 ${rounds}판 동안`} {int(plain.bumps[rounds - 1])}번 부딪칩니다.{/if}</p>
			<p>{found === short ? `화살표를 따라가면 가장 짧은 ${short}걸음 길이 나옵니다.` : found > 0 ? `화살표가 목표까지 이어졌습니다. ${found}걸음 길입니다.` : '화살표가 아직 출발점에서 목표까지 이어지지 않았습니다.'}</p>
			{#if run.done}<p>연습 횟수를 바꾸면 같은 서른 판을 다시 걸은 결과가 바로 나옵니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>로봇은 걸을 때마다 ‘이 칸에서 이쪽으로 갔더니 저 칸에 닿았고 몇 점을 받았다’고 적어 둡니다. 이렇게 모은 기록이 <b>월드 모델</b>, 곧 스스로 그린 세상입니다. 실제로 한 걸음 걷고 나면 적어 둔 것 가운데 아무거나 골라 다시 걸었다고 치고 칸의 값, 곧 그 칸에서 앞으로 받을 점수의 어림을 고칩니다. 이 방법이 <b>다이나(Dyna)</b>입니다.</p>
		<p>첫 판은 연습 횟수가 몇 번이든 똑같습니다. 점수를 받은 적이 없으면 되풀이해도 배울 것이 없기 때문입니다. 목표에 한 번 닿고 나면 달라집니다. 연습하지 않으면 값이 한 판에 한 칸쯤만 뒤로 번지지만, 50번씩 되풀이하면 둘째 판을 걷는 동안 온 방에 번집니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{Q(s,a)}\leftarrow\model{Q(s,a)}+\alpha\Bigl(\good{r}+\gamma\max_{a'}\model{Q(s',a')}-\model{Q(s,a)}\Bigr)`} say="큐 에스 에이를, 원래 값에 알파 곱하기 괄호 안의 값을 더한 것으로 바꾼다. 괄호 안은 받은 점수 알 더하기 감마 곱하기 다음 칸에서 가장 큰 큐 값 빼기 원래 값">
			칸 s에서 a쪽으로 가는 것의 <span class="k-model">값</span>을 고치는 식입니다. 실제로 걸을 때도 머릿속에서 되풀이할 때도 같은 식을 씁니다. 받은 점수 <span class="k-good">r</span>과 다음 칸 s′을 방이 알려 주느냐, 적어 둔 기록에서 읽느냐만 다릅니다.
		</Formula>
		<Formula html={tex`\live{old}{0.0}+0.5\times\left(\good{\live{r}{0}}+0.95\times\live{b}{0.0}-\live{old}{0.0}\right)=\model{\live{now}{0.0}}`} live={{ old: fmt(f?.old ?? 0, 1), r: fmt(f?.pay ?? 0, 0), b: fmt(f?.best ?? 0, 1), now: fmt(f?.now ?? 0, 1) }} say="방금 고친 값에 숫자를 넣은 식">
			{n ? '방금 머릿속에서 마지막으로 되풀이한 걸음' : '방금 실제로 걸은 걸음'}입니다. {at} 간 것의 값을 고쳤습니다. α는 한 번에 고치는 정도로 {fmt(RATE.alpha, 1)}, γ는 한 걸음 늦을 때마다 점수에 곱하는 할인율로 {fmt(RATE.gamma, 2)}입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="둘째 판부터 판마다 걸린 걸음 수, 서른 번 돌린 평균" height={230} zero x={[2, LAST]} series={mean} ylabel="걸린 걸음 수 (운을 바꿔 30번 돌린 평균)" xlabel="판 (첫 판은 셋이 같아서 뺐다)" empty="계산하는 중입니다" />
		<Chart label="머릿속 연습 횟수에 따라 실제로 벽에 부딪친 횟수" height={190} zero x={[0, 50]} series={[{ name: '벽에 부딪친 횟수', data: bumps, tone: 'err' }]} ylabel="둘째~열째 판에 실제로 벽에 부딪친 횟수" xlabel="한 걸음마다 머릿속 연습 횟수" empty="계산하는 중입니다" />
	{/snippet}

	{#snippet limit()}
		<p>머릿속 지도는 겪은 만큼만 맞습니다. 세상이 바뀌어도 저절로 고쳐지지 않고, 낡은 지도로는 아무리 연습해도 새 길이 나오지 않습니다. 오래 가 보지 않은 곳에 덤을 주어 가끔 다시 확인하게 하는 방법이 있습니다.</p>
		<p>이 방은 작아서 겪은 일을 표에 모두 적을 수 있었습니다. 카메라 화면처럼 나올 수 있는 모습이 끝없이 많으면 표로는 안 됩니다. <b>드리머(Dreamer)</b>는 표 대신 신경망이 세상을 흉내 내게 하고, 그 신경망이 상상한 앞날 속에서 연습합니다. 이 화면에서 도는 것은 드리머가 아니라 다이나입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1990년 리처드 서튼이 직접 해 보며 배우는 일과 머릿속으로 계획하는 일을 하나로 묶으려고 다이나를 발표했습니다. 화면의 미로는 서튼과 앤드루 바토가 함께 쓴 강화학습 교과서에 나오는 것입니다. 드리머는 2019년 12월 하프너(Hafner)와 동료들이 공개했습니다.</p>
	{/snippet}
</Sim>

<style>
	.log { margin-top: 14px; }
</style>
