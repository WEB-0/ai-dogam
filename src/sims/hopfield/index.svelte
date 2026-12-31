<script lang="ts">
	import { Sim, Board, Pixels, Player, Slider, Chart, Formula, M, Runner, rng, tex, itex, clamp, int, josa } from '#kit';
	import Slope from './Slope.svelte';
	import { after, BLANK, differ, energy, HURT, judge, learn, LETTERS, levels, MEASURED, mess, N, opposite, recall, SETS, SIDE, SMILE, STRAY, tally, wipe, type Cells, type Letter } from './algo.ts';

	const SHOWN = LETTERS.slice(0, 8), FIRST = LETTERS[1], HALF = N / 2;

	let count = $state(3); // 외운 글자 수
	let noise = $state(0); // 아무 데나 뒤집은 칸
	let mine = $state.raw<Letter | null>(null); // 독자가 외우게 한 그림
	let origin = $state.raw<Letter | null>(FIRST); // 왼쪽에 넣은 글자. 빈 종이에서 시작했으면 null
	let base = $state.raw<Cells>(wipe(FIRST.cells, HALF)); // 뒤집기 전의 왼쪽 그림
	let t = $state(0); // 지금까지 바뀐 칸
	let spot = $state.raw<{ i: number; hand: boolean } | null>(null); // 받은 표를 보일 칸. hand 면 독자가 골랐다
	let drawing = $state(false), dirty = $state(false);

	const known = $derived<Letter[]>([...SHOWN.slice(0, count), ...(mine ? [mine] : [])]);
	const web = $derived(learn(known.map((l) => l.cells)));
	const start = $derived(mess(base, noise));
	/** 되살리는 차례는 씨앗을 고정해 늘 같다 */
	const revive = (s: Cells) => recall(web, s, rng(1));
	const flips = $derived(revive(start));
	const now_ = $derived(after(start, flips, t));
	const energies = $derived(levels(web, start, flips));
	const low = $derived(Math.min(energies[energies.length - 1], ...known.map((l) => energy(web, l.cells))));
	const arrived = $derived(t >= flips.length);

	const from = $derived(origin ? known.indexOf(origin) : -1);
	const hurt = $derived(origin ? differ(origin.cells, start) : 0);
	const likeAt = (s: Cells) => known.map((l) => N - differ(l.cells, s));
	const like = $derived(likeAt(now_)), like0 = $derived(likeAt(start));
	const best = $derived(like.indexOf(Math.max(...like))), best0 = $derived(like0.indexOf(Math.max(...like0)));
	const end = $derived(judge(after(start, flips), known.map((l) => l.cells), from));
	const near = $derived(known[end.near].name);
	/** 외운 것마다 똑같이 망가뜨려 넣어 본 결과 */
	const trials = $derived(known.map((l) => { const s = mess(l.cells, noise), out = after(s, revive(s)); return { out, ok: differ(out, l.cells) === 0 }; }));
	const lost = $derived(trials.filter((q) => !q.ok).length);
	const slots = $derived([...SHOWN.map((l, i) => ({ l, k: i < count ? i : -1 })), { l: mine ?? { name: '직접', cells: BLANK }, k: mine ? count : -1 }]);

	/** 표를 들여다볼 칸: 고른 칸, 없으면 다음에 바뀔 칸, 다 바뀌었으면 마지막에 바뀐 칸 */
	const probe = $derived(spot?.i ?? flips[t]?.i ?? flips[t - 1]?.i ?? 44);
	const poll = $derived(tally(web, now_, probe)), sum = $derived(poll.on - poll.off);
	const rays = $derived(spot ? Array.from(now_, (v, j) => ({ j, a: web[spot!.i * N + j] * v })).filter((q) => q.a) : []);
	const row = (i: number) => Math.floor(i / SIDE), col = (i: number) => i % SIDE;

	/** 왼쪽 그림에서 손을 떼는 때처럼 저절로 도는 중. ‘되살리기’를 누르면 처음 세 칸은 받은 표와 함께 천천히 보인다 */
	let quick = false;
	const run = new Runner({
		step() {
			if (arrived) t = 0; // 끝까지 간 뒤에 누르면 넣은 그림에서 다시
			if (flips.length) {
				const show = !run.playing || (!quick && t < 3);
				spot = show ? { i: flips[t].i, hand: false } : null;
				run.rate = show ? 1.3 : clamp(flips.length / 1.8, 5, 24);
				t++;
			}
			if (t < flips.length) return;
			if (run.playing) spot = null;
			queueMicrotask(() => { run.count = 0; run.done = quick = false; });
			return false;
		},
		reset() { count = 3; noise = 0; mine = null; origin = FIRST; base = wipe(FIRST.cells, HALF); t = 0; spot = null; dirty = false; }
	});
	/** 넣은 그림으로 돌아가 멈춘다 */
	function ready() { run.pause(); run.count = 0; run.done = false; t = 0; spot = null; dirty = true; }
	function go() { ready(); quick = true; run.play(); }
	/** 뒤집는 칸 수를 바꾸면 온전한 글자에서 다시 뒤집는다 */
	function shake() { if (origin) base = origin.cells; go(); }

	let brush = 1;
	function paint(r: number, c: number, first: boolean) {
		const i = r * SIDE + c;
		if (first) { ready(); drawing = true; brush = -start[i]; }
		if (start[i] === brush) return;
		const next = base.slice();
		next[i] = -next[i];
		base = next;
	}
	function lift() { if (drawing) { drawing = false; go(); } }
	function put(l: Letter) { origin = l; base = l.cells; go(); }
	function sheet() { origin = null; base = BLANK; noise = 0; ready(); }
	function half() { base = wipe(start, HALF); noise = 0; go(); }
	function keep() { mine = { name: '내 그림', cells: start }; noise = 0; put(mine); }
	function forget() { mine = null; go(); }
	function ask(i: number) { run.pause(); spot = spot?.i === i ? null : { i, hand: true }; }
	/** 해 보기: 외운 것과 넣을 것을 한꺼번에 정한다 */
	function scene(n: number, l: Letter, k: number, own: Letter | null = null) { count = n; mine = own; noise = k; put(l); }

	/** 굵게 쓴 낱말 뒤에 따로 붙일 조사 */
	const j = (word: string, p: Parameters<typeof josa>[1]) => josa(word, p).slice(word.length);

	/* 그림의 크기. 좁은 화면에서는 두 그림을 나란히 놓고 언덕을 그 밑에 둔다 */
	let wide = $state(828);
	const upright = $derived(wide < 560), P = $derived(upright ? Math.floor((wide - 14) / 2) : Math.min(272, Math.round(wide * 0.33)));

	const place = (i: number) => `${row(i) + 1}번째 줄 ${col(i) + 1}번째 칸`;
	const curve = (v: readonly number[]) => v.map((q, i) => [i + 1, q * 100] as const);
</script>

<svelte:window onpointerup={lift} onpointercancel={lift} onkeyup={lift} />

<Sim
	legend={[{ tone: 'ink', text: '넣은 그림', mark: 'square' }, { tone: 'hand', text: '망가뜨린 칸' }, { tone: 'model', text: '되살린 그림', mark: 'square' }]}
	predict={{
		ask: 'ㄱ, ㄴ, ㅁ을 외운 신경망에 아래 반을 지운 ㅁ을 넣습니다. 무엇이 나올까요?',
		options: ['온전한 ㅁ', '온전한 ㄱ', '지운 모양 그대로'],
		answer: 1,
		because: '신경망은 어디가 지워졌는지 모릅니다. 지운 자리도 꺼진 칸으로 보고 100칸을 통째로 견줍니다. 아래 반이 없는 ㅁ은 온전한 ㅁ과 68칸이 같지만 ㄱ과는 84칸이 같아서 ㄱ으로 갑니다.',
		check: '‘외운 글자’에서 ㅁ을 누르고 ‘아래 반 지우기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '외우지 않은 ㅇ 넣기', look: '외운 글자 가운데 가장 닮은 ㅁ이 됩니다.', run: () => scene(3, LETTERS[4], 0) },
		{ title: '켜짐과 꺼짐을 뒤바꾼 ㄴ 넣기', look: '15칸을 망가뜨려도 뒤바뀐 ㄴ으로 돌아갑니다. ㄴ을 외우면 뒤바뀐 ㄴ도 함께 외워집니다.', run: () => scene(3, { name: '뒤바뀐 ㄴ', cells: opposite(FIRST.cells) }, 15) },
		{ title: '웃는 얼굴도 외우게 하기', look: '한 번 보고 외웁니다. 30칸을 뒤집어 넣어도 웃는 얼굴로 돌아옵니다.', run: () => scene(3, SMILE, 30, SMILE) },
		{ title: '글자 여덟 개를 외우게 하기', look: '온전한 ㄹ을 넣었는데 ㅁ이 됩니다. 맨 아래 파란 줄에서 제 모습으로 남은 글자는 ㅁ뿐입니다.', run: () => scene(8, LETTERS[5], 0) }
	]}
	change={{ from: 'mlp', text: '값이 한 방향으로 흐르지 않고, 서로 이어진 칸들이 더 바뀔 것이 없을 때까지 서로를 고칩니다.' }}
	data="글자와 그림은 직접 만듦, CC0"
	pre="‘수식과 그래프’의 그래프(외울 그림을 {int(SETS)}번씩 바꾸어 잰 평균), 글자 다섯 개를 외우게 했을 때 섞인 그림에서 멈춘 비율"
>
	{#snippet intro()}
		<p>노래 첫 소절만 들어도 나머지가 떠오르곤 합니다. 칸 100개를 서로 이은 이 신경망은 글자 몇 개를 외웠습니다. 왼쪽 칸을 문질러 글자를 망가뜨리고, 신경망이 원래 모습을 되살리는지 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class={['flow', { upright }]} style:--p="{P}px" bind:clientWidth={wide}>
			<p class="a"><b>넣은 그림</b>{#if P >= 250}<span class="hint">문질러 바꾸기</span>{/if}<button type="button" class="small" onclick={half}>아래 반 지우기</button></p>
			<div class="in">
				<Board rows={SIDE} cols={SIDE} maxHeight={P} label="넣은 그림. 칸을 누르거나 문질러 켜고 끕니다" fill={(r, c) => (start[r * SIDE + c] > 0 ? 'var(--ink)' : undefined)} onpaint={paint}>
					{#snippet children(s)}
						{#if origin}{#each start as v, i (i)}{#if v !== origin.cells[i]}<circle class="hurt" cx={s.cx(col(i))} cy={s.cy(row(i))} r={s.cell * 0.17} />{/if}{/each}{/if}
					{/snippet}
				</Board>
			</div>
			<p class="m"><b>에너지</b> <span class="now-dot"></span><span class="num">{int(energies[t])}</span></p>
			<div class="mid"><Slope levels={energies} {t} {low} w={upright ? wide : wide - 2 * P - 32} h={upright ? 124 : P} end={end.kind === 'mixed' ? '외운 적 없는 골짜기' : `${end.kind === 'inverse' ? '뒤바뀐 ' : ''}${near}의 골짜기`} votes={spot ? poll : null} /></div>
			<p class="b"><b>{arrived ? '되살린 그림' : t || run.playing ? '되살리는 중' : '되살리기 전'}</b><button type="button" class={['small', { on: spot }]} aria-pressed={!!spot} onclick={() => (spot ? ask(spot.i) : ask(probe))}>받은 표</button></p>
			<div class="out">
				<Board rows={SIDE} cols={SIDE} maxHeight={P} tap label="되살리는 그림. 칸을 누르면 그 칸이 받은 표를 봅니다" fill={(r, c) => (now_[r * SIDE + c] < 0 ? undefined : spot && spot.i !== r * SIDE + c ? 'var(--pale)' : 'var(--model)')} onpaint={(r, c) => ask(r * SIDE + c)}>
					{#snippet children(s)}
						{#if spot}
							{#each rays as q (q.j)}<line class={q.a > 0 ? 'yes' : 'no'} x1={s.cx(col(q.j))} y1={s.cy(row(q.j))} x2={s.cx(col(spot.i))} y2={s.cy(row(spot.i))} stroke-width={0.4 + (1.2 * Math.abs(q.a)) / known.length} />{/each}
							{#each rays as q (q.j)}<circle class={q.a > 0 ? 'yes' : 'no'} cx={s.cx(col(q.j))} cy={s.cy(row(q.j))} r={s.cell * (0.08 + (0.17 * Math.abs(q.a)) / known.length)} />{/each}
							<rect class={['spot', { hand: spot.hand }]} x={col(spot.i) * s.cell} y={row(spot.i) * s.cell} width={s.cell} height={s.cell} fill={now_[spot.i] > 0 ? 'var(--model)' : 'var(--paper)'} />
						{:else if run.playing && t}
							<rect class="spot" x={col(flips[t - 1].i) * s.cell} y={row(flips[t - 1].i) * s.cell} width={s.cell} height={s.cell} fill="none" />
						{/if}
					{/snippet}
				</Board>
			</div>
		</div>

		<div class="head">
			<p><b>외운 글자 {count}개{mine ? `와 ${mine.name}` : ''}</b> 눌러서 왼쪽에 넣기</p>
			{#if mine}<button type="button" class="small" onclick={forget}>{mine.name} 잊기</button>{:else}<button type="button" class="small" onclick={keep} disabled={like0.includes(N) || start.every((v) => v < 0)}>왼쪽 그림도 외우기</button>{/if}
		</div>
		<div class="row">
			{#each slots as q, i (i)}
				<button type="button" class={['tile', { new: q.k < 0, me: origin === q.l || (!origin && i === 8) }]} aria-pressed={origin === q.l || (!origin && i === 8)} aria-label={i === 8 && !mine ? '직접 그리기' : `${q.l.name} 넣기, ${q.k < 0 ? '아직 외우지 않음' : `${like[q.k]}칸 같음`}`} onclick={() => (i === 8 && !mine ? sheet() : put(q.l))}>
					<Pixels data={q.l.cells} w={SIDE} h={SIDE} label="" frame={false} max={q.k < 0 ? 4 : 1} />
					{#if q.k >= 0}<span class={['num', { best: (arrived && end.kind === 'inverse' ? end.near : best) === q.k, full: like[q.k] === N }]}>{like[q.k]}칸</span>{:else}<span aria-hidden={i < 8}>{#if i === 8}직접<span class="more">&nbsp;그리기</span>{:else}–{/if}</span>{/if}
				</button>
			{/each}
		</div>
		<p class="mid-note"><b>저마다 {noise ? `${noise}칸을 뒤집어` : '그대로'} 넣으면</b> {#if lost}{known.length}개 중 <span class="k-err">{lost}개가 다른 그림</span>이 됩니다{:else}모두 제 모습이 나옵니다{/if}</p>
		<div class="row">
			{#each slots as q, i (i)}
				{#if q.k >= 0}<span class={['res', { bad: !trials[q.k].ok }]}><Pixels data={trials[q.k].out} w={SIDE} h={SIDE} mode="model" frame={false} label="{josa(q.l.name, '을')} 넣어 나온 그림" /></span>{:else}<span></span>{/if}
			{/each}
		</div>
		<p class="note">글자 밑의 칸 수는 오른쪽 그림과 100칸 가운데 몇 칸이 같은지입니다. 점선 글자는 아직 외우지 않았습니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="되살리기" always={dirty} />
		<div class="pair">
			<Slider label="아무 칸이나 뒤집기" bind:value={noise} min={0} max={50} f={(v) => v + '칸'} onchange={shake} />
			<Slider label="외운 글자 수" bind:value={count} min={1} max={8} f={(v) => v + '개'} onchange={go} />
		</div>
	{/snippet}

	{#snippet now()}
		{#if spot}
			<p>{place(spot.i)}은 나머지 99칸에서 <span class="k-model">켜라는 표</span>를 <b class="num">{poll.on}</b>, <span class="k-err">끄라는 표</span>를 <b class="num">{poll.off}</b> 받았습니다.</p>
			{#if !spot.hand}
				<p>{sum > 0 ? '켜라는 표가 많아 켜졌고,' : '끄라는 표가 많아 꺼졌고,'} 에너지가 <b class="num">{int(2 * Math.abs(sum))}</b> 내려갔습니다.</p>
			{:else if sum === 0}
				<p>표가 똑같이 갈렸으니 지금 모습을 그대로 둡니다.</p>
			{:else if sum > 0 === now_[spot.i] > 0}
				<p>지금도 {sum > 0 ? '켜져' : '꺼져'} 있으니 그대로 둡니다.</p>
			{:else}
				<p>지금은 {sum > 0 ? '꺼져' : '켜져'} 있습니다. 차례가 오면 {sum > 0 ? '켜집니다' : '꺼집니다'}.</p>
			{/if}
		{:else if !origin && start.every((v) => v < 0)}
			<p>빈 종이입니다. 왼쪽 칸을 문질러 그림을 그려 보세요.</p>
			<p>손을 떼면 오른쪽에서 무엇으로 바뀌는지 보입니다. ‘왼쪽 그림도 외우기’를 누르면 그 그림도 외웁니다.</p>
		{:else if !arrived}
			{#if t || run.playing}
				<p><b class="num">{t}</b>칸을 바꾸었습니다. 지금 가장 닮은 것은 <b class="num">{like[best]}</b>칸이 같은 {known[best].name}입니다.</p>
				<p>에너지는 {int(energies[0])}에서 <b class="num">{int(energies[t])}</b>까지 내려왔습니다.</p>
			{:else}
				<p>{#if origin}{origin.name}에서 <b class="num">{hurt}</b>칸을 망가뜨려 넣었습니다.{:else}직접 그린 그림을 넣었습니다.{/if} 외운 것 가운데 가장 닮은 것은 <b class="num">{like0[best0]}</b>칸이 같은 {known[best0].name}입니다.</p>
				<p>‘되살리기’를 누르면 칸이 하나씩 바뀌며 공이 굴러 내려갑니다.</p>
			{/if}
		{:else if end.kind === 'same' && !hurt}
			<p>{josa(near, '은')} 외운 것이라 한 칸도 바뀌지 않습니다. 공이 이미 골짜기 바닥에 있습니다.</p>
			<p>왼쪽 그림을 문질러 망가뜨려 보세요.</p>
		{:else if end.kind === 'same'}
			<p><b class="num">{hurt}</b>칸을 망가뜨린 {josa(near, '이')} 온전한 <b>{near}</b>{j(near, '으로')} 돌아왔습니다.</p>
			<p>에너지가 {int(energies[0])}에서 <b class="num">{int(energies[t])}</b>{j(int(energies[t]), '으로')} 내려갔고, 이제 바뀌려는 칸이 없습니다.</p>
		{:else if end.kind === 'other'}
			<p>{#if !origin}직접 그린 그림이{:else if from < 0}외운 적 없는 {josa(origin.name, '이')}{:else if hurt}<b class="num">{hurt}</b>칸을 망가뜨린 {josa(origin.name, '이')}{:else}온전한 {josa(origin.name, '이')}{/if} <b>{near}</b>{j(near, '이')} 되었습니다.</p>
			{#if from >= 0 && !hurt}
				<p>글자 {known.length}개를 같은 가중치에 겹쳐 적다 보니 서로 섞여, {known[from].name}의 골짜기가 없어졌습니다.</p>
			{:else if from >= 0}
				<p>넣은 그림은 {josa(known[from].name, '과')} <b class="num">{like0[from]}</b>칸, {josa(near, '과')} <b class="num">{like0[end.near]}</b>칸이 같았습니다. {like0[end.near] > like0[from] ? '더 닮은 쪽으로 갔습니다.' : '많이 망가지면 덜 닮은 쪽으로 가기도 합니다.'}</p>
			{:else if best0 === end.near}
				<p>넣은 그림과 <b class="num">{like0[end.near]}</b>칸이 같아, 외운 것 가운데 가장 닮은 글자였습니다.</p>
			{:else}
				<p>넣은 그림과 같은 칸은 <b class="num">{like0[end.near]}</b>칸이었습니다. 늘 가장 닮은 글자로 가지는 않습니다.</p>
			{/if}
		{:else if end.kind === 'inverse'}
			<p>켜진 칸과 꺼진 칸이 뒤바뀐 <b>{near}</b>에서 멈췄습니다. 외우게 한 적은 없는 그림입니다.</p>
			<p>에너지가 {josa(near, '과')} 똑같은 <b class="num">{int(energies[t])}</b>{j(int(energies[t]), '이라')} 여기도 골짜기 바닥입니다.</p>
		{:else}
			<p>외운 적 없는 그림에서 멈췄습니다. 가장 닮은 {josa(near, '과')}도 <b class="num">{end.gap}</b>칸이 다릅니다.</p>
			<p>여러 글자의 가중치가 겹치면서 생긴 엉뚱한 골짜기입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>그림의 칸 100개가 모두 서로 이어져 있습니다. 켜진 칸은 1, 꺼진 칸은 −1입니다. 외운 글자는 그림이 아니라 두 칸 사이의 가중치로 남습니다. 함께 켜지거나 함께 꺼진 글자가 많으면 두 칸의 가중치는 양수, 엇갈린 글자가 많으면 음수입니다.</p>
		<p>되살릴 때는 칸을 아무 차례로나 하나씩 보고, 나머지 99칸에게 표를 받습니다. 가중치가 양수면 나처럼, 음수면 나와 반대로 되라는 표입니다. 그 칸은 표가 많은 쪽을 따릅니다. ‘한 단계’를 누르면 이 표가 보입니다.</p>
		<p>칸이 바뀔 때마다 에너지라는 값이 내려갑니다. 글자를 몇 개만 외웠을 때는 외운 글자가 저마다 골짜기 바닥입니다. 망가진 글자는 공처럼 굴러 내려가 대개 가장 닮은 글자에서 멈춥니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`w_{ij}=\sum_{p}\,p_i\,p_j`} say="가중치 w i j는 외운 글자마다 i번 칸과 j번 칸의 값을 곱해 모두 더한 수">
			외우는 계산입니다. <M t={itex`p`} say="피" />는 외운 글자, <M t={itex`p_i`} say="피 아이" />는 그 글자의 <M t={itex`i`} say="아이" />번 칸(1 또는 −1)입니다. 두 칸의 값이 같은 글자마다 1을 더하고 다른 글자마다 1을 뺍니다. 글자마다 한 번 더하면 끝이라, 다층 신경망처럼 되풀이해 학습시키지 않습니다.
		</Formula>
		<Formula html={tex`\model{h_i}=\sum_{j\neq i} w_{ij}\,s_j=\live{a}{0}-\live{b}{0}=\model{\live{h}{0}}`} live={{ a: poll.on, b: poll.off, h: int(sum) }} say="i번 칸이 받은 표의 합 h i는 나머지 칸마다 가중치와 지금 값을 곱해 더한 수">
			<M t={itex`s`} say="에스" />는 지금 그림입니다. {place(probe)}이 받은 켜라는 표에서 끄라는 표를 뺐습니다. 이 값이 0보다 크면 켜고, 작으면 끕니다. 오른쪽 그림에서 다른 칸을 누르면 그 칸의 표로 바뀝니다.
		</Formula>
		<Formula html={tex`E=-\frac{1}{2}\sum_i\sum_{j\neq i} w_{ij}\,s_i\,s_j=\live{E}{0}`} live={{ E: int(energies[t]) }} say="에너지 E는 이어진 두 칸마다 가중치와 두 칸의 값을 곱해 더하고 부호를 바꾼 값">
			칸이 표를 따라 바뀔 때마다 <M t={itex`E`} say="이" />는 <M t={itex`2|h_i|`} say="h i의 크기의 두 배" />만큼 내려갑니다. 올라가는 일이 없으니 언젠가 멈춥니다. 켜짐과 꺼짐을 모두 뒤바꾸면 <M t={itex`s_i\,s_j`} say="s i 곱하기 s j" />의 부호가 그대로라 에너지도 같습니다. 뒤바뀐 글자까지 함께 외워지는 까닭입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="외운 그림의 수에 따라 온전히 되살린 비율" height={290} x={[1, 20]} y={[0, 100]} xlabel="외운 그림의 수" ylabel="온전히 되살린 비율 (%)" fy={(v) => int(v)} vline={{ at: 0.14 * N, text: '칸 수의 0.14배' }}
			series={[{ name: '칸마다 동전을 던져 만든 그림', data: curve(MEASURED.random), tone: 'c2' }, { name: '서로 닮은 한글 자음', data: curve(MEASURED.alike), tone: 'model' }]} />
		<p class="cap">칸 100개에 그림을 외우게 하고, 한 장마다 {HURT}칸을 뒤집어 넣어 한 칸도 틀리지 않고 되살린 비율을 쟀습니다. 닮은 그림은 한글 자음 열두 개에서 골랐습니다. 점선은 칸이 아주 많은 신경망에서 몇 칸 틀리는 것은 봐줄 때의 한계로 알려진 값입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>원래 무엇이었는지가 아니라 지금 무엇과 닮았는지만 봅니다. 그래서 맞지 않는 글자를 되살리기도 하고, 외운 적 없는 글자를 넣어도 모른다고 하지 않습니다.</p>
		<p>많이 외우지도 못합니다. 서로 닮지 않은 그림이라도 칸 수의 0.14배쯤이 한계로 알려져 있고, 닮은 그림은 훨씬 적습니다. 여기 있는 글자는 다섯 개째부터 섞입니다. 다섯 개를 외우게 하고 {HURT}칸씩 뒤집어 넣어 보니, 100번에 {int(100 * STRAY)}번은 외운 적 없는 섞인 그림에서 멈췄습니다.</p>
		<p>에너지 언덕은 이번에 바뀐 차례대로 에너지를 이은 옆모습입니다. 칸을 살피는 차례가 다르면 다른 길로 내려갑니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1982년 물리학자 존 홉필드는 단순한 신경 세포가 많이 모이면 기억 같은 능력이 저절로 생기는지 살펴보다가, 일부만 주어도 전체를 되살리는 이 모형을 발표했습니다. 비슷한 모형을 1972년에 아마리 슌이치도 내놓은 적이 있습니다. 홉필드는 이 연구로 2024년 제프리 힌턴과 함께 노벨 물리학상을 받았습니다.</p>
	{/snippet}
</Sim>

<style>
	.flow { --pale: color-mix(in srgb, var(--model) 20%, var(--paper)); display: grid; grid-template: 'a m b' auto 'in mid out' auto / var(--p) minmax(0, 1fr) var(--p); gap: 6px 16px; }
	.flow p { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; min-height: 26px; margin: 0; font-size: 14px; line-height: 1.4; }
	.a { grid-area: a; } .b { grid-area: b; } .m { grid-area: m; } .in { grid-area: in; } .out { grid-area: out; } .mid { grid-area: mid; min-width: 0; }
	.flow .m { justify-content: flex-start; }
	.in, .out { width: var(--p); height: var(--p); }
	.in { outline: 2px solid var(--hand); }
	.out { outline: 1px solid var(--rule2); }
	.hint { flex: 1; font-size: 13px; color: var(--ink2); }
	.now-dot { width: 10px; height: 10px; margin-left: 2px; border-radius: 50%; background: var(--model); }
	.flow.upright { grid-template: 'a b' auto 'in out' auto 'm m' auto 'mid mid' auto / var(--p) var(--p); justify-content: space-between; column-gap: 0; }
	.hurt { fill: var(--hand); stroke: var(--paper); stroke-width: 1; pointer-events: none; }
	line.yes { stroke: var(--model); } line.no { stroke: var(--err); }
	line { opacity: 0.45; pointer-events: none; }
	circle.yes { fill: var(--model); } circle.no { fill: var(--err); }
	circle, .spot { pointer-events: none; }
	.spot { stroke: var(--ink); stroke-width: 3; }
	.spot.hand { stroke: var(--hand); }
	.small { flex: none; padding: 0 8px; min-height: 26px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13px; font-weight: 550; line-height: 1.2; color: var(--ink); cursor: pointer; }
	.small:hover:not(:disabled) { border-color: var(--ink); }
	.small:disabled { color: var(--ink3); border-color: var(--rule); cursor: default; }
	.small.on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); background: var(--hand-wash); color: var(--hand-ink); }
	.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; margin: 16px 0 7px; }
	.head p { margin: 0; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.head b { margin-right: 5px; color: var(--ink); }
	.row { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 8px; }
	.tile { display: grid; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: none; overflow: hidden; cursor: pointer; }
	.tile:hover { border-color: var(--ink); }
	.tile > span { font-size: 13px; line-height: 23px; text-align: center; color: var(--ink2); }
	.tile .best { font-weight: 700; color: var(--ink); }
	.tile .full { background: var(--model); color: var(--paper); }
	.new { border-style: dashed; }
	.me { border-color: var(--hand); box-shadow: 0 0 0 1px var(--hand); }
	.res { border: 1px solid var(--rule2); border-radius: 3px; overflow: hidden; }
	.bad { border-color: var(--err); box-shadow: 0 0 0 1px var(--err); }
	.mid-note { margin: 10px 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.mid-note b { color: var(--ink); }
	.note { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.flow b { white-space: nowrap; }
	.pair { display: contents; }
	@media (max-width: 340px) { .flow .small { padding: 0 5px; } }
	@media (max-width: 700px) {
		.more { display: none; }
		.small, .flow p { min-height: 34px; }
		.flow .m { min-height: 22px; }
		.row { gap: 4px; }
		.tile > span { font-size: 12px; }
		/* 막대 둘을 한 줄에 놓아, 첫 화면에서 조작부가 그림을 덜 가리게 한다 */
		.pair { display: grid; flex: 1 1 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 18px; align-items: end; }
	}
</style>
