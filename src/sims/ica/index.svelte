<script lang="ts">
	import { onDestroy } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Chart, Choice, Player, Toggle, Formula, M, Runner, screen, tex, itex, fmt, josa, pct } from '#kit';
	import { load, play, RATE, SOUND_SOURCE } from '../../worlds/sound/audio.ts';
	import Cloud from './Cloud.svelte';
	import Room from './Room.svelte';
	import Track from './Track.svelte';
	import { apply, CLOSE, falls, far, hear, HOME, ica, inv, later, made, MIDDLE, mul, owners, PEAK, pointed, rain, spin, unit, type Mat2, type Pair, type Point } from './algo.ts';

	type Key = 'voice' | 'water';
	const top = (s: readonly Float32Array[]) => { let t = 0; for (const x of s) for (const v of x) t = Math.max(t, Math.abs(v)); return t; };
	/* names 는 그림에, call 은 글에 쓰는 이름. fit 은 퍼진 정도가 1 인 물결을 그림에 담을 때 곱하는 수 */
	const kind = (src: Pair<Float32Array>, o: { label: string; say: string; names: Pair<string>; call: Pair<string> }) => { const fit = PEAK / top(src), low = (x: Float32Array) => x.map((v) => v * fit); return { ...o, src, fit, who: owners(src), shown: [low(src[0]), low(src[1])] as const }; };
	const KIND = {
		voice: kind([unit(load('yes2')), unit(later(load('no3'), 0.1))], { label: '두 목소리', say: '따로 녹음한 두 목소리를 마이크까지의 거리에 맞추어 섞었습니다.', names: ['yes', 'no'], call: ['yes', 'no'] }),
		water: kind([rain(), falls()], { label: '비와 폭포', say: '컴퓨터로 만든 빗소리와 폭포 소리를 같은 방법으로 섞었습니다.', names: ['비', '폭포'], call: ['빗소리', '폭포 소리'] })
	};

	let pick = $state<Key>('voice');
	let mics = $state.raw<Pair<Point>>(HOME);
	let echo = $state(false);
	/** 마지막에 옮긴 마이크. 점선은 다른 쪽 마이크를 지난다 */
	let held = $state<0 | 1>(1);

	const it = $derived(KIND[pick]);
	const h = $derived(hear(it.src, mics, echo)), u = $derived(ica(h.x));
	/* 편 다음 돌려 간 각도들. 답에서 0.5도 안쪽으로 들어온 뒤의 작은 걸음은 하나로 모은다 */
	const turns = $derived.by(() => { const z = u.path[u.path.length - 1], n = Math.min(8, u.path.findIndex((v) => Math.abs(v - z) < 0.5)); return [0, ...u.path.slice(1, Math.max(1, n)), z]; });
	/* 단계: 0 섞인 그대로, 1 편 것, 2부터는 한 번씩 돌린 것 */
	const last = $derived(turns.length);
	const p = new Tween(99, { duration: 0 });
	const glide = (to: number) => void p.set(to, { duration: prefersReducedMotion.current ? 0 : 750, easing: cubicInOut });
	/* 처음과 끝에는 다 나눈 모습을 보인다. 누르면 섞인 모습으로 돌아가 한 단계씩 다시 나눈다 */
	const run = new Runner({
		rate: 0.7,
		step() { const to = run.count; hush(); if (!to) void p.set(last, { duration: 0 }); glide(to); return to < last; },
		reset() { hush(); void p.set(99, { duration: 0 }); mics = HOME; held = 1; }
	});
	const phase = $derived(run.count ? run.count - 1 : last), deg = $derived(phase ? turns[phase - 1] : 0);
	const settle = () => { hush(); run.pause(); run.count = 0; run.done = false; void p.set(99, { duration: 0 }); };

	/* 섞인 값에 곱해 오른쪽 그림에 찍을 표 */
	const D = $derived.by((): Mat2 => {
		const q = Math.min(p.current, last), f = it.fit, [a, b, c, d] = u.V;
		if (q < 1) return [1 + (a * f - 1) * q, b * f * q, c * f * q, 1 + (d * f - 1) * q];
		const i = Math.floor(q), from = turns[i - 1], to = turns[Math.min(i, last - 1)];
		return mul(spin(from + (to - from) * (q - i)), [a * f, b * f, c * f, d * f]);
	});
	const back = $derived(inv(D)), out = $derived(apply(h.x, D, u.mean));
	const axes = $derived<Pair<Pair<number>>>([[back[0], back[2]], [back[1], back[3]]]);
	/** 소리 k 가 마이크 m 에 들어온 크기 */
	const size = (k: 0 | 1, m: 0 | 1) => Math.sqrt(h.parts[k][m * 2]);
	const dirs = $derived<Pair<Pair<number>> | null>(echo ? null : [[size(0, 0), size(0, 1)], [size(1, 0), size(1, 1)]]);
	const inMix = $derived([made(1, 0, h.parts), made(0, 1, h.parts)] as const), outMix = $derived([made(D[0], D[1], h.parts), made(D[2], D[3], h.parts)] as const);

	/* 들려주기 */
	let heard = $state.raw<{ key: string; t: number } | null>(null), stop: (() => void) | undefined;
	function hush() { stop?.(); stop = undefined; heard = null; }
	function sound(key: string, x: Float32Array) {
		const again = heard?.key === key; hush();
		if (again) return;
		/* 어느 물결이나 비슷한 크기로 들려준다 */
		const g = Math.min(0.8 / top([x]), 0.1 / Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)); heard = { key, t: 0 };
		stop = play(x.map((v) => v * g), RATE, { ontime: (t) => (heard = { key, t }), onend: () => { heard = null; stop = undefined; } });
	}
	onDestroy(hush);
	const at = (key: string) => (heard?.key === key ? heard.t : null);

	function move(i: 0 | 1, q: Point) { settle(); held = i; mics = i ? [mics[0], q] : [q, mics[1]]; }
	function show(o: { pick?: Key; mics?: Pair<Point>; echo?: boolean }) { settle(); pick = o.pick ?? 'voice'; mics = o.mics ?? HOME; echo = o.echo ?? false; held = 1; }

	/* 글과 식에 쓰는 값. 움직이는 그림이 아니라 답 u.M 에서 셈한다 */
	const [YES, NO] = $derived(it.call);
	const end = $derived([made(u.M[0], u.M[1], h.parts), made(u.M[2], u.M[3], h.parts)] as const);
	/** 나눈 소리마다 덜 지워진 다른 소리의 이름과 몫 */
	const left = $derived(end.map((v) => { const k = v[0] < v[1] ? 0 : 1; return { k, name: it.call[k], v: v[k] }; }));
	const rest = $derived(Math.max(left[0].v, left[1].v)), noisy = $derived(Math.max(end[0][2], end[1][2]));
	const how1 = $derived(echo ? 'echo' : noisy > 0.8 ? 'same' : pick === 'water' ? 'round' : noisy > 0.12 ? 'near' : 'good');
	const together = $derived(far(mics[0], mics[1]) < 0.05);
	/** 더해서 1.00 이 되게 맞춘 두 자리 수 */
	const two = (v: readonly number[]) => { const a = Math.round(v[0] * 100), b = Math.round(v[1] * 100); return [a / 100, b / 100, (100 - a - b) / 100]; };
	const m1 = $derived(two(inMix[0])), m2 = $derived(two(inMix[1]));
	/** 식 둘째 줄의 곱하는 수. 마이크마다 맞춘 크기를 되돌려 첫째 식의 수와 바로 견줄 수 있게 한다 */
	const cut = $derived.by(() => { const g = [0, 1].map((m) => h.parts.reduce((s, v) => s + Math.sqrt(v[m * 2]), 0)); return [(u.M[1] * g[1]) / (u.M[0] * g[0]), (u.M[2] * g[0]) / (u.M[3] * g[1])]; });
	const signed = (v: number) => `${v < 0 ? '−' : '+'} ${fmt(Math.abs(v), 2)}`;
	const sharp = $derived(pointed(u.m, u.path[u.path.length - 1])), sum = (d: number) => { const [a, b] = pointed(u.m, d); return a + b; };
	const hill = $derived(Array.from({ length: 51 }, (_, i) => [i * 2 - 50, sum(i * 2 - 50)] as const));
	const did = $derived(phase === 0 ? '아직 섞인 그대로' : phase === 1 ? '고르게 편 것' : `펴고 ${fmt(Math.abs(deg), 0)}도 돌린 것`);
	const tall = $derived(screen.wide ? 44 : 34);
	const one = (v: number) => fmt(Math.round(v * 10) / 10 + 0, 1);
	const flat = $derived(how1 === 'echo' ? '점이 줄로 모이지 않아 두 축을 맞출 데가 뚜렷하지 않습니다.' : how1 === 'same' ? '한 줄로 겹친 점에는 폭이 없습니다. 옆으로 늘어난 것은 마이크의 잡음입니다.' : how1 === 'round' ? '둥근 구름이 되어, 어느 쪽으로 돌려야 할지 알려 줄 것이 없습니다.' : `두 줄 사이가 직각이 되었습니다. ${Math.abs(turns[last - 1]) < 2 ? '이번에는 두 축과 벌써 거의 나란합니다.' : '두 축은 아직 줄과 나란하지 않습니다.'}`);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '마이크 (끌어서 옮김)', mark: 'ring' },
		...(echo ? [] : [{ tone: 'ink' as const, text: `마이크 ${2 - held}${held ? '과' : '와'} 같은 비율로 들리는 자리`, mark: 'dash' as const }]),
		...(pick === 'voice' ? [{ tone: 'c1' as const, text: 'yes만 들릴 때' }, { tone: 'c2' as const, text: 'no만 들릴 때' }] : []),
		{ tone: 'ink3', text: pick === 'voice' ? '함께 들릴 때' : '한 순간의 두 값' },
		{ tone: 'model', text: 'ICA가 찾은 두 축', mark: 'line' }
	]}
	predict={{
		ask: '두 마이크를 모두 yes라고 말하는 사람 곁에 놓습니다. 어느 마이크에나 yes가 더 크게 들립니다. 멀리서 말하는 no도 깨끗이 되찾을 수 있을까요?',
		options: ['아니요. no가 더 크게 들리는 마이크가 하나는 있어야 한다', '조금 나아지지만 yes가 절반쯤 남는다', '네. no만 따로 나온다'],
		answer: 2,
		because: '필요한 것은 큰 소리가 아니라 서로 다른 비율입니다. 한 마이크에서 다른 마이크를 알맞게 줄여 빼면 yes가 지워지고 no만 남습니다. 남은 no가 작아 크게 키우다 보니 잡음도 함께 커집니다.',
		check: '‘두 마이크를 모두 yes 곁에 놓기’를 누르고 나눈 소리 2를 들어 보세요.'
	}}
	change={{ from: 'pca', text: '점이 가장 넓게 퍼진 방향이 아니라, 소리마다 점이 늘어서는 방향을 찾습니다. 두 방향이 직각이 아니어도 됩니다.' }}
	tries={[
		{ title: '두 마이크를 모두 yes 곁에 놓기', look: '두 마이크에 다 yes가 더 크게 들리는데도 나눈 소리 2에는 no만 남습니다. yes의 몫이 75%와 62%로 조금만 달라도 두 줄이 갈라집니다.', run: () => show({ mics: CLOSE }) },
		{ title: '자리는 다르고 비율은 같게 놓기', look: '두 마이크는 1.4 m 떨어져 있지만, 어느 쪽에서나 두 사람까지의 거리가 같습니다. 한자리에 둔 것처럼 점이 한 줄로 겹치고, 나눈 소리 하나는 섞인 채로, 다른 하나는 잡음만 남습니다.', run: () => show({ mics: MIDDLE }) },
		{ title: '두 사람 대신 비와 폭포를 틀기', look: '마이크는 처음 자리 그대로인데 나뉘지 않습니다. 점이 둥근 구름으로 퍼져 줄이 보이지 않고, 파란 축은 진짜 방향인 초록과 보라 띠에서 벗어났습니다.', run: () => show({ pick: 'water' }) },
		{ title: '교실처럼 소리가 울리게 하기', look: 'yes만 들릴 때의 초록 점도 한 줄에 모이지 않고 흩어집니다. 나눈 소리 둘은 두 마이크의 소리와 다를 바 없이 섞여 있습니다.', run: () => show({ echo: true }) }
	]}
	data="{SOUND_SOURCE}. 비와 폭포 소리는 직접 만듦, CC0"
	pre="‘한계’에 적은 녹음 168짝과 비·폭포 400짝의 결과"
>
	{#snippet intro()}
		<p>두 사람이 한꺼번에 말하고 마이크 두 개가 그 소리를 듣습니다. 어느 쪽을 틀어도 두 목소리가 섞여 나옵니다. 누가 어디에 있는지 모른 채, 두 마이크의 소리만 가지고 목소리를 하나씩 떼어 냅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pick">
			<Choice label="소리 고르기" hideLabel value={pick} options={(['voice', 'water'] as const).map((k) => ({ value: k, label: KIND[k].label }))} onchange={(k) => { settle(); pick = k; }} />
			<p>{echo ? '멀리서 난 소리는 늦게 닿고, 벽에 부딪혀 되돌아온 소리도 겹칩니다.' : it.say}</p>
		</div>
		<div class="lab">
			<section>
				<p class="cap"><b>방</b><span>띠가 굵을수록 크게 들림</span></p>
				<div class="room">
					<Room {mics} names={it.names} mix={inMix} {echo} {held} onmove={move} />
					<div>{#each [0, 1] as const as k (k)}<Track name={it.names[k]} x={it.shown[k]} tone={k ? 'c2' : 'c1'} names={it.names} head={at(`s${k}`)} height={tall} onplay={() => sound(`s${k}`, it.src[k])} />{/each}</div>
				</div>
			</section>
			<section>
				<p class="cap"><b>두 마이크의 값</b><span>한 순간이 점 하나</span></p>
				<Cloud x={h.x} mean={u.mean} M={[1, 0, 0, 1]} who={it.who} {dirs} names={it.names} {axes} across="마이크 1" up="마이크 2" head={heard?.t ?? null} label="두 마이크의 값을 가로와 세로로 찍은 점" />
				{#each [0, 1] as const as k (k)}<Track name="마이크 {k + 1}" x={h.x[k]} mix={inMix[k]} names={it.names} head={at(`m${k}`)} height={tall} onplay={() => sound(`m${k}`, h.x[k])} />{/each}
			</section>
			<section>
				<p class="cap"><b>나눈 값</b><span>{did}</span></p>
				<Cloud x={h.x} mean={u.mean} M={D} who={it.who} {dirs} names={it.names} {axes} across="나눈 소리 1" up="나눈 소리 2" head={heard?.t ?? null} label="나눈 두 소리의 값을 가로와 세로로 찍은 점. {did}" />
				{#each [0, 1] as const as k (k)}<Track name="나눈 소리 {k + 1}" x={out[k]} tone="model" mix={outMix[k]} names={it.names} head={at(`y${k}`)} height={tall} onplay={() => sound(`y${k}`, out[k])} />{/each}
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="나누기" always />
		<Toggle label="교실처럼 울리게" bind:checked={echo} onchange={settle} />
	{/snippet}

	{#snippet now()}
		{#if run.count && !run.done}
			{#if phase === 0}
				<p>섞인 모습으로 돌아왔습니다. 오른쪽 그림은 아직 두 마이크의 값 그대로입니다.</p>
			{:else if phase === 1}
				<p><b>펴기.</b> 점이 길게 퍼진 쪽은 줄이고 좁게 모인 쪽은 늘려, 어느 쪽으로나 고르게 퍼지게 했습니다.</p>
				<p>{flat}</p>
			{:else}
				<p><b>돌리기.</b> 편 점들을 <b class="num">{one(Math.abs(deg))}도</b> 돌렸습니다. 두 축의 뾰족한 정도를 더한 값이 {one(sum(0))}에서 <b class="num">{one(sum(deg))}</b>{josa(one(sum(deg)), '으로').slice(one(sum(deg)).length)}{sum(deg) - sum(0) > 0.1 ? ' 커졌습니다.' : ', 거의 그대로입니다.'}</p>
			{/if}
		{:else}
			{#if run.done}
				<p>더 돌려도 두 축이 움직이지 않아 멈췄습니다.</p>
			{:else if how1 === 'echo'}
				<p>한 소리만 날 때에도 두 마이크의 비율이 순간마다 달라져, 점이 한 줄로 모이지 않습니다.</p>
			{:else if how1 === 'same'}
				<p>{together ? '두 마이크가 한자리에 있어 똑같은 소리를 듣습니다. 점이 한 줄로 겹쳤습니다.' : `자리는 다르지만 어느 마이크에나 두 소리가 ${pct(inMix[0][0] / (inMix[0][0] + inMix[0][1]))}와 ${pct(inMix[0][1] / (inMix[0][0] + inMix[0][1]))}로 들어와, 점이 한 줄로 겹쳤습니다. 한 소리를 지우면 다른 소리도 함께 지워집니다.`}</p>
			{:else if how1 === 'round'}
				<p>빗소리와 폭포 소리는 값이 종 모양으로 퍼져, 펴고 나면 둥근 구름이 됩니다. 어느 쪽으로 돌려도 똑같아 보입니다.</p>
			{:else if how1 === 'near'}
				<p>yes의 몫이 {pct(inMix[0][0])}와 {pct(inMix[1][0])}로 비슷해 두 줄이 거의 겹쳤습니다. 한 목소리를 지우면 다른 목소리도 대부분 지워집니다.</p>
			{:else}
				<p>마이크 1에는 yes가 <b class="num">{pct(inMix[0][0])}</b>, 마이크 2에는 <b class="num">{pct(inMix[1][0])}</b> 섞여 들어옵니다. 비율이 달라 점이 두 줄로 벌어졌고, ICA가 찾은 두 축은 그 줄과 나란합니다.</p>
			{/if}
			<p>{#if how1 === 'echo'}나눈 소리 1에 {left[0].name}가 <b class="num">{pct(left[0].v)}</b> 남았습니다. 나누기 전 마이크 1에는 {pct(inMix[0][left[0].k])} 섞여 있었습니다.
				{:else if how1 === 'same'}나눈 소리 하나는 섞인 그대로이고, 다른 하나는 <b>잡음뿐</b>입니다.
				{:else if how1 === 'round'}나눈 소리 1에 {left[0].name}가 <b class="num">{pct(left[0].v)}</b> 남았고, 마이크를 옮겨도 나아지지 않습니다.
				{:else if how1 === 'near'}남은 것을 크게 키우느라 잡음이 <b class="num">{pct(noisy)}</b>까지 커졌습니다.
				{:else}나눈 소리에 남은 다른 목소리는 많아야 <b class="num">{pct(rest, 1)}</b>입니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>yes만 들릴 때는 두 마이크의 값이 늘 같은 비율이라, 점이 모두 한 줄 위에 놓입니다. no만 들릴 때의 점은 다른 줄 위에 놓입니다. 줄의 방향을 알면 한 마이크에서 다른 마이크를 몇 배로 줄여 빼야 그 목소리가 지워지는지도 압니다.</p>
		<p>ICA에는 색칠하지 않은 점만 줍니다. 먼저 점들을 <b>펴서</b> 두 줄을 직각으로 벌리고, 그다음 통째로 <b>돌립니다</b>. 소리가 섞일수록 값은 종 모양(정규분포)에 가깝게 퍼지고, 한 목소리만 남으면 0 둘레에 뾰족하게 몰립니다. 그래서 두 축의 값이 가장 뾰족해지는 각도를 찾습니다. 이때 두 소리는 서로 독립이라고 봅니다. 한쪽 값을 알아도 다른 쪽 값을 짐작할 수 없다는 뜻입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}x_1&=\live{a}{0.71}\,\ca{s_1}+\live{b}{0.28}\,\cb{s_2}+\live{n}{0.01}\,\dim{n_1}\\x_2&=\live{c}{0.45}\,\ca{s_1}+\live{d}{0.54}\,\cb{s_2}+\live{m}{0.01}\,\dim{n_2}\end{aligned}`} live={{ a: fmt(m1[0], 2), b: fmt(m1[1], 2), n: fmt(m1[2], 2), c: fmt(m2[0], 2), d: fmt(m2[1], 2), m: fmt(m2[2], 2) }} say="마이크의 값은 두 소리의 값에 저마다의 몫을 곱해 더하고 잡음을 조금 더한 값">
			<M t={itex`x_1`} say="엑스 일" />과 <M t={itex`x_2`} say="엑스 이" />는 두 마이크의 값, <M t={itex`s_1`} say="에스 일" />은 {YES}, <M t={itex`s_2`} say="에스 이" />는 {NO}, <M t={itex`n`} say="엔" />은 마이크의 잡음입니다. {echo ? '울리는 방에서는 조금 전에 난 소리까지 겹쳐, 한 순간의 값만으로는 이렇게 적을 수 없습니다.' : '모르는 소리가 둘이고 식도 둘이니 연립방정식과 닮았습니다. 다만 앞에 곱한 수까지 모릅니다. 두 마이크가 한자리에 있어 비율이 같으면, 같은 식을 두 번 적은 셈이라 풀 수 없습니다.'}
		</Formula>
		<Formula html={tex`\model{y_1}=x_1\ \live{p}{-0.52}\,x_2,\qquad \model{y_2}=x_2\ \live{q}{-0.64}\,x_1`} live={{ p: signed(cut[0]), q: signed(cut[1]) }} say="나눈 소리는 한 마이크의 값에서 다른 마이크의 값을 줄여 뺀 값">
			<span class="k-model">나눈 소리</span>입니다. 크기는 맞추지 않고 적었습니다. {how1 === 'good' ? `마이크 1에서 마이크 2의 ${fmt(-cut[0], 2)}배를 빼면 ${left[0].name}의 몫이 ${fmt(left[0].name === NO ? m1[1] : m1[0], 2)} − ${fmt(-cut[0], 2)} × ${fmt(left[0].name === NO ? m2[1] : m2[0], 2)}, 곧 거의 0이 되어 지워집니다.` : how1 === 'same' ? '마이크 2에서 마이크 1을 빼면 두 소리가 한꺼번에 지워집니다. 남는 것은 두 마이크의 잡음입니다.' : 'ICA가 찾은 두 축을 식으로 적은 것입니다. 이번에는 어느 소리도 깨끗이 지우지 못했습니다.'}
		</Formula>
		<Formula html={tex`K=\frac{1}{T}\sum_{t=1}^{T}\model{y_1(t)}^{4}-3=\live{k}{11.7}`} live={{ k: one(sharp[0]) }} say="뾰족한 정도 K는 나눈 값의 네제곱을 평균 내고 3을 뺀 값">
			뾰족한 정도(첨도)입니다. <M t={itex`\model{y_1(t)}`} say="와이 일 티" />는 나눈 소리 1의 <M t={itex`t`} say="티" />번째 값이며, 퍼진 정도를 1로 맞추어 넣습니다. <M t={itex`T`} say="티" />는 1초를 잘게 나눈 순간의 수 16,000입니다. 종 모양으로 퍼진 값에서는 0이 나오고, 0 둘레에 몰려 있다가 가끔 크게 튀는 값에서는 큰 수가 나옵니다. 나눈 소리 2는 {one(sharp[1])}입니다. ICA는 이 둘의 합이 가장 커지는 각도를 찾습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="편 점들을 돌린 각도마다 두 축의 뾰족한 정도를 더한 값" height={230} x={[-50, 50]} y={[-1, 18]} ylabel="두 축의 뾰족한 정도를 더한 값" xlabel="편 다음 돌린 각도 (도)" series={[{ name: '뾰족한 정도의 합', data: hill, tone: 'model' }]} vline={phase ? { at: deg, text: phase === last ? '멈춘 각도' : '지금 각도' } : undefined} />
	{/snippet}

	{#snippet limit()}
		<p>교실에서 녹음한 소리는 이렇게 깨끗이 나뉘지 않습니다. 이 방에서는 소리가 두 마이크에 동시에 닿고 벽에서 되돌아오지 않는다고 쳤습니다. 말하는 사람이 마이크보다 많아도 나누지 못합니다.</p>
		<p>비와 폭포처럼 종 모양으로 퍼진 소리가 둘이면 어느 각도에서 멈출지는 운입니다. 난수를 바꾸어 400짝을 만들어 보니, 30짝은 우연히 각도가 맞아 다른 소리가 5% 아래로 남았습니다. 이 화면에는 맞지 않은 짝을 실었습니다.</p>
		<p>나눈 소리의 원래 크기와 순서는 알 수 없습니다. 녹음이 짧으면 운도 탑니다. 다른 사람이 말한 다른 낱말로 168짝을 섞어 보니, 다른 목소리가 5% 아래로 남은 것은 140짝이었습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1980년대 중반 프랑스의 에로와 쥐탕이 섞인 신호를 원래 신호로 나누는 신경망을 발표했지만, 왜 되는지는 분명하지 않았습니다. 1994년 코몽이 이 문제를 수학으로 또렷하게 정의한 논문을 냈습니다.</p>
	{/snippet}
</Sim>

<style>
	.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-bottom: 8px; }
	.pick p { margin: 0; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.lab { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
	section { min-width: 0; }
	.cap { margin: 0; min-height: 30px; font-size: 15px; line-height: 1.35; display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
	.cap b { font-weight: 600; }
	.cap span { font-size: 13px; color: var(--ink3); }
	@media (max-width: 699px) {
		.lab { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
		section:first-child { grid-column: 1 / -1; }
		.room { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 12px; }
		.pick { margin-bottom: 4px; } .pick p { font-size: 13px; }
		.cap { font-size: 14px; min-height: 26px; gap: 6px; } .cap span { font-size: 12px; }
	}
</style>
