<script lang="ts">
	import { onDestroy } from 'svelte';
	import { Sim, Chart, Choice, Handle, Player, Slider, Formula, M, Runner, screen, tex, itex, fmt, int, josa } from '#kit';
	import { load, play, RATE, record, SOUND_SOURCE } from '../../worlds/sound/audio.ts';
	import { level, picture } from '../../worlds/sound/picture.ts';
	import Lens from '../../worlds/sound/Lens.svelte';
	import Spectrogram from '../../worlds/sound/Spectrogram.svelte';
	import Spectrum from '../../worlds/sound/Spectrum.svelte';
	import Wave from '../../worlds/sound/Wave.svelte';
	import { above, ah, duet, evenness, GAP, hopOf, humps, inside, LONG, share, SHORT, SIZES, slice, STEP, strands, tally, valley, width, type Tone } from './algo.ts';

	type Key = 'duet' | 'scale' | 'a' | 'yes' | 'mine';
	/* 두 음을 칠할 때 가장 진한 색이 되는 세기 */
	const FULL = 0.5;
	/* top 은 세로축의 끝(Hz), home 은 창을 처음 놓는 때(초) */
	const KIND: Record<Key, { name: string; say: string; top: number; home: number }> = {
		duet: { name: '두 음', say: '이어지는 긴 음 하나와, 두 번 끊어 나는 짧은 음', top: 2000, home: 0.39 },
		scale: { name: '도레미', say: '도레미파솔을 0.2초에 한 음씩', top: 2000, home: 0.5 },
		a: { name: '아', say: '‘아’ 하고 한 음을 길게 낸 목소리 (만든 소리)', top: 2000, home: 0.3 },
		yes: { name: 'yes', say: '사람이 말한 ‘yes’ (녹음)', top: 8000, home: 0.22 },
		mine: { name: '내 소리', say: '방금 녹음한 내 소리', top: 8000, home: 0.5 }
	};
	const NOTES: [string, number][] = [['도', 523.25], ['레', 587.33], ['미', 659.26], ['파', 698.46], ['솔', 783.99]];
	const made = { scale: load('scale'), a: ah(), yes: load('yes2') };

	let pick = $state<Key>('duet');
	let long = $state.raw<Tone>(LONG), short = $state.raw<Tone>(SHORT);
	let notch = $state(3);
	/** 창의 한가운데(초) */
	let at = $state(KIND.duet.home);
	let mine = $state.raw<Float32Array>(new Float32Array(RATE));
	let own = $state(false);

	/* 창을 0.01초씩 옮기며 왼쪽부터 칠한다 */
	const ALL = 100;
	let filled = $state(ALL);
	const run = new Runner({
		rate: 20, max: ALL,
		step() { hush(); filled = run.count + 1; at = filled / ALL; },
		reset() { filled = ALL; at = KIND[pick].home; }
	});

	const win = $derived(SIZES[notch]), ms = $derived(win / 16), kind = $derived(KIND[pick]);
	const x = $derived(pick === 'duet' ? duet(long, short) : pick === 'mine' ? mine : made[pick]);
	/* 색은 소리마다 정한 세기에 맞춘다. 창의 길이를 바꾸어도 기준은 그대로다 */
	const ref = $derived(pick === 'duet' ? FULL : Math.max(0.01, picture(x, { win: 512, hop: 64, top: kind.top }).ref * (kind.top > 2000 ? 0.6 : 1)));
	const pic = $derived(picture(x, { win, hop: hopOf(win), top: kind.top, ref }));

	/* 들려주기. 소리가 나는 동안 창이 함께 움직이고, 끝나면 제자리로 돌아온다 */
	let head = $state<number | null>(null);
	let stop: (() => void) | undefined;
	function hush() { stop?.(); stop = undefined; head = null; }
	function hear() {
		if (head !== null) return hush();
		run.pause(); head = 0;
		stop = play(pick === 'duet' ? x.map((v) => v * 0.5) : x, RATE, { ontime: (t) => (head = t), onend: () => { head = null; stop = undefined; } });
	}
	onDestroy(hush);

	/* 녹음은 해도 되고 안 해도 된다 */
	let mic = $state<'off' | 'ask' | 'on'>('off'), sorry = $state('');
	async function rec() {
		hush(); mic = 'ask'; sorry = '';
		const r = await record(1, () => (mic = 'on'));
		mic = 'off';
		if (r.ok) { mine = r.samples; own = true; choose('mine'); } else sorry = r.message;
	}
	const say = $derived(mic === 'ask' ? '마이크를 써도 되는지 브라우저가 묻습니다. 소리는 이 기기 밖으로 나가지 않습니다.' : mic === 'on' ? '지금 1초 동안 소리를 내 보세요.' : sorry || kind.say);

	function choose(k: Key) { hush(); sorry = ''; pick = k; run.reset(); }
	function move(sec: number) { hush(); if (run.count) run.reset(); at = sec; }
	const tune = (p: { x: number; y: number }): Tone => { hush(); if (run.count) run.reset(); return { hz: Math.round(p.y / 10) * 10, amp: FULL * p.x * p.x }; };
	function show(o: { pick?: Key; short?: Tone; notch: number; at?: number }) { long = LONG; short = o.short ?? SHORT; notch = o.notch; choose(o.pick ?? 'duet'); if (o.at !== undefined) at = o.at; }

	const now0 = $derived(head ?? at), c = $derived(Math.round(now0 * RATE));
	const cut = $derived(inside(x, c, win));
	const bars = $derived(slice(x, c, win, kind.top).map((v) => level(v, ref)));

	/* 글과 식에 쓰는 값. 들려주는 동안에도 창을 놓아둔 자리의 값이다 */
	const v = $derived(slice(x, Math.round(at * RATE), win, kind.top));
	/* ‘아’는 여리게 섞인 줄까지, 두 음은 센 음 옆의 여린 음까지 센다 */
	const H = $derived(pick === 'a' ? strands(v, ref) : humps(v, ref, pick === 'duet' ? 0.12 : 0.18)), main = $derived(H.length ? H.reduce((a, b) => (b.up > a.up ? b : a)) : null);
	const still = $derived(!main), high = $derived(above(v, 3000));
	const wide = $derived(main ? width(v, main.hz) : 0), low = $derived(main ? valley(v, main.hz) : 0);
	/* 두 음: 저마다 제자리에 봉우리가 섰는가, 짧은 음이 창에 얼마나 들었는가, 끊긴 틈이 얼마나 메워졌는가 */
	const near = $derived(Math.abs(long.hz - short.hz)), part = $derived(share(at, win)), gap = $derived(Math.sqrt(share(GAP, win)));
	const apart = $derived([long, short].map((q) => H.filter((h) => Math.abs(h.hz - q.hz) < near / 4).sort((a, b) => b.up - a.up)[0]).filter((h) => h !== undefined).sort((a, b) => a.hz - b.hz));
	/* 도레미: 봉우리로 알아낸 음의 이름 */
	const notes = $derived(NOTES.filter(([, f]) => H.some((h) => Math.abs(h.hz / f - 1) < 0.012)).map(([n]) => n));
	const twice = $derived(main ? H.find((h) => Math.abs(h.hz / main.hz - 2) < 0.06) : undefined);

	const big = $derived(screen.wide), LEFT = $derived(big ? 44 : 38), TALL = $derived(big ? 300 : 214);
	const opts = $derived((['duet', 'scale', 'a', 'yes', ...(own ? ['mine'] : [])] as Key[]).map((k) => ({ value: k, label: KIND[k].name })));
	const pair = $derived([{ t: long, name: '긴 음', up: long.hz >= short.hz, set: (q: Tone) => (long = q) }, { t: short, name: '짧은 음', up: short.hz > long.hz, set: (q: Tone) => (short = q) }]);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '창 (끌어서 옮김)', mark: 'ring' },
		{ tone: 'model', text: '진할수록, 길수록 센 소리', mark: 'square' },
		...(pick === 'duet' ? [{ tone: 'hand' as const, text: '넣은 음 (끌어서 높낮이와 세기를 바꿈)', mark: 'dot' as const }] : [])
	]}
	predict={{
		ask: '‘아’ 하고 한 음을 길게 소리 냅니다. 스펙트로그램에는 줄이 몇 개 나타날까요?',
		options: ['한 개. 음이 하나니까', '두 개', '여덟 개쯤'],
		answer: 2,
		because: '목청이 1초에 223번 떨면 그 2배, 3배, 4배로 떠는 소리(배음)도 함께 납니다. 그림에 넣은 2,000 Hz까지만 세어도 여덟 줄쯤입니다. 줄이 하나인 것은 기계로 만든 ‘삐’처럼 한 높이로만 떠는 소리입니다.',
		check: '그림 위에서 ‘아’를 골라 줄을 세어 보세요.'
	}}
	change={{ from: 'convolution', text: '사진 대신 소리의 물결을 창으로 훑습니다. 필터의 숫자로는 한 높이로만 떠는 물결을, 높이를 바꾸어 가며 씁니다.' }}
	tries={[
		{ title: '‘아’ 하고 한 음만 내기', look: '음은 하나인데 창 안에 봉우리가 여덟 개 섰습니다. 가장 아래가 223 Hz이고, 나머지는 그 2배부터 8배 자리에 고르게 놓입니다.', run: () => show({ pick: 'a', notch: 3 }) },
		{ title: '가까운 두 음을 짧은 창으로 보기', look: '440 Hz와 490 Hz가 굵은 띠 하나로 붙었습니다. 창을 64 ms로 늘리면 두 줄로 갈라집니다.', run: () => show({ short: { hz: 490, amp: 0.25 }, notch: 2, at: 0.4 }) },
		{ title: '창을 가장 길게 늘리기', look: '줄이 실처럼 가늘어졌습니다. 대신 짧은 음이 두 번 난 것이 한 번처럼 이어지고, 시작과 끝도 번집니다. 높낮이와 때를 둘 다 또렷하게 보여 주는 창은 없습니다.', run: () => show({ notch: 6 }) },
		{ title: '사람이 말한 yes 보기', look: '앞쪽의 모음에는 줄무늬가, 뒤쪽의 ‘s’에는 높은 곳에 넓게 퍼진 얼룩이 있습니다. 창을 뒤로 끌면 줄지어 섰던 봉우리가 흩어집니다.', run: () => show({ pick: 'yes', notch: 3 }) }
	]}
	data="{SOUND_SOURCE}. 나머지 소리는 직접 만듦, CC0"
>
	{#snippet intro()}
		<p>여러 소리가 한꺼번에 나도 마이크에는 물결 한 줄만 남습니다. 그 물결에 창을 대고, 창 안에 어떤 높이의 소리가 얼마나 들었는지 재어 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pick">
			<Choice label="소리 고르기" hideLabel value={pick} options={opts} onchange={choose} />
			<button type="button" disabled={mic !== 'off'} onclick={rec}><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6" /></svg>{mic === 'off' ? '1초 녹음' : mic === 'ask' ? '기다리는 중' : '녹음하는 중'}</button>
			<p role="status">{say}</p>
		</div>
		<div class="lab">
			<div class="cap"><b>소리 1초</b><button type="button" onclick={hear}><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">{#if head === null}<path d="M3.5 1.8v12.4L14 8z" />{:else}<path d="M3 3h10v10H3z" />{/if}</svg>{head === null ? '들어 보기' : '멈추기'}</button></div>
			<div class="cap"><b>창 안</b><span>{ms} ms{big ? ', 양 끝은 약하게' : ''}</span></div>
			<Wave {x} label="{kind.say}의 물결" height={big ? 84 : 52} left={LEFT}>
				{#snippet children(s)}<Lens {s} at={now0} len={ms / 1000} label="창" onmove={move} />{/snippet}
			</Wave>
			<div class="in"><Wave x={cut} label="창 안의 물결을 크게 본 것" height={big ? 78 : 46} /></div>

			<div class="cap low"><b>스펙트로그램</b><span>{big ? '세로는 소리의 높낮이(Hz)' : '높낮이(Hz)'}</span></div>
			<div class="cap low"><b>창 안의 높낮이</b></div>
			<Spectrogram {...pic} sec={1} label="{kind.say}의 스펙트로그램" height={TALL} left={LEFT}>
				{#snippet children(s)}
					{#if filled < ALL}<rect class="todo" x={s.x(at)} y={s.t} width={s.r - s.x(at)} height={s.b - s.t} />{/if}
					<Lens {s} at={now0} onmove={move} />
				{/snippet}
			</Spectrogram>
			<Spectrum v={bars} top={kind.top} max={kind.top > 2000 ? 1.36 : 1.1} label="창 안의 소리를 높낮이마다 잰 세기" height={TALL}>
				{#snippet children(s)}
					{#if pick === 'duet'}
						{#each pair as p (p.name)}
							{const above = $derived(p.up ? s.y(p.t.hz) > 28 : s.y(p.t.hz) > s.b - 28)}
							<text class="tag" x={s.l + 6} y={s.y(p.t.hz) + (above ? -13 : 24)}>{p.name} {int(p.t.hz)} Hz</text>
							<Handle {s} x={level(p.t.amp, FULL)} y={p.t.hz} bx={[0.32, 1]} by={[100, 1900]} label="{p.name} {int(p.t.hz)} Hz" onmove={(q) => p.set(tune(q))} />
						{/each}
					{/if}
				{/snippet}
			</Spectrum>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="훑기" step="한 칸" />
		<Slider label="창의 길이" bind:value={notch} min={0} max={SIZES.length - 1} f={(i) => `${SIZES[i] / 16} ms`} ends={['때가 또렷', '높낮이가 또렷']} />
	{/snippet}

	{#snippet now()}
		{#if head !== null}
			<p>소리를 들려주는 동안 창이 함께 움직입니다. 오른쪽 봉우리가 어떻게 바뀌는지 보세요. 끝나면 창은 있던 자리로 돌아옵니다.</p>
		{:else if run.count && !run.done}
			<p>창이 <b class="num">{fmt(at, 2)}초</b> 자리를 지납니다. 창 안의 높낮이를 재어 세로 한 줄로 칠하고, 조금 옆으로 옮겨 또 잽니다.</p>
		{:else if run.done}
			<p>창을 {hopOf(win) / 16} ms씩 옮기며 1초를 다 훑었습니다. 그때마다 칠한 세로줄 <b class="num">{int(pic.S.length)}개</b>가 모여 스펙트로그램 한 장이 되었습니다.</p>
		{:else if still}
			<p>이때에는 거의 소리가 없습니다. 물결이 크게 떨리는 곳으로 창을 끌어 보세요.</p>
		{:else if pick === 'duet'}
			{#if part < 0.02}
				<p>{Math.abs(at - GAP) < 0.02 ? '짧은 음이 끊긴 틈입니다.' : '이때에는 긴 음만 납니다.'} 봉우리도 <b class="num">{int(main!.hz)} Hz</b>에만 섰습니다. 창을 옆으로 끌면 짧은 음이 나타납니다.</p>
			{:else if part < 0.6}
				<p>짧은 음이 창에 조금만 걸쳤습니다. 그래서 {int(short.hz)} Hz 쪽 봉우리가 낮습니다.</p>
			{:else if near < 10}
				<p>두 음의 높이가 같아 봉우리가 한자리에 겹쳤습니다. 높이가 같은 두 소리는 스펙트로그램으로도 나누지 못합니다.</p>
			{:else if apart.length > 1}
				<p>창 안의 물결은 하나로 뒤섞였지만, 봉우리는 <b class="num">{int(apart[0].hz)} Hz</b>와 <b class="num">{int(apart[1].hz)} Hz</b>에 따로 섰습니다.</p>
			{:else}
				<p>두 음은 <b class="num">{near} Hz</b> 떨어져 있습니다. 창이 {ms} ms면 봉우리 하나의 폭이 {int(2000 / ms)} Hz{near > 2000 / ms ? '쯤 되어 아직 서로 붙어 있습니다' : '나 되어 둘을 가르지 못합니다'}.</p>
				{#if near <= 2000 / ms}<p>{H.length > 1 ? '지금은 두 떨림이 서로 지우는 순간이라 봉우리가 엉뚱한 자리에 섰습니다.' : `띠에 난 세로무늬는 두 떨림이 1초에 ${near}번 서로 보탰다 지웠다 한 자국입니다.`}</p>{/if}
			{/if}
			{#if near > 2000 / ms && (part < 0.6 || apart.length > 1)}
				<p>창이 {ms} ms일 때 봉우리의 폭은 <b class="num">{int(wide)} Hz</b>입니다. {gap < 0.35 ? '짧은 음이 0.02초 끊긴 틈도 보입니다.' : gap < 0.75 ? '짧은 음이 0.02초 끊긴 틈은 흐릿합니다.' : '대신 짧은 음이 0.02초 끊긴 틈은 메워져 거의 보이지 않습니다.'}</p>
			{/if}
		{:else if pick === 'scale'}
			{#if notes.length > 1}
				<p>창이 두 음의 경계에 걸쳤습니다. {notes.map((n) => `‘${n}’`).join('와 ')}의 봉우리가 함께 섰습니다.</p>
			{:else if notes.length}
				<p>지금 창에 든 음은 ‘{notes[0]}’입니다. 가장 센 봉우리가 <b class="num">{int(main!.hz)} Hz</b>에 있습니다. {twice ? `그 두 배인 ${int(twice.hz)} Hz에도 작은 봉우리가 있습니다.` : ''}</p>
			{:else if ms <= 8}
				<p>창이 {ms} ms로 짧아 봉우리가 뭉툭합니다. 어느 음인지 가리기 어렵습니다.</p>
			{:else}
				<p>음이 바뀌는 자리입니다. 앞의 음과 뒤의 음이 창에 반씩 들어, 봉우리가 어느 음에도 맞지 않는 자리에 섰습니다.</p>
			{/if}
		{:else if pick === 'a' && ms <= 8}
			<p>창이 {ms} ms로 짧아 이웃한 줄끼리 붙었습니다. 여덟 개쯤이던 봉우리가 {H.length}개로 뭉쳤습니다.</p>
		{:else if pick === 'a' && H.length > 4}
			<p>한 음인데 봉우리가 <b class="num">{H.length}개</b>입니다. 가장 낮은 봉우리가 <b class="num">{int(H[0].hz)} Hz</b>이고, 나머지는 그 2배, 3배, 4배로 고르게 올라갑니다. 2,000 Hz 위에도 더 있지만 그리지 않았습니다.</p>
		{:else if pick === 'a'}
			<p>소리가 막 시작하거나 잦아드는 때라 봉우리가 낮습니다. 창을 가운데로 끌어 보세요.</p>
		{:else if high > 0.6}
			<p>소리 에너지의 <b class="num">{Math.round(high * 100)}%</b>가 3,000 Hz보다 높은 곳에 흩어져 있습니다. {pick === 'yes' ? '이와 혀 사이로 바람이 새는 ‘s’라서 고른 줄이 없습니다.' : '‘스’나 ‘쉬’처럼 바람이 새는 소리가 이렇게 보입니다.'}</p>
		{:else if H.length > 4}
			<p>가장 낮은 봉우리는 <b class="num">{int(H[0].hz)} Hz</b>{#if main === H[0]}이고, 이 봉우리가 가장 셉니다.{:else}, 가장 센 봉우리는 <b class="num">{int(main!.hz)} Hz</b>에 있습니다.{/if} {evenness(H) < 0.7 ? `봉우리 ${H.length}개의 간격은 들쭉날쭉합니다.` : pick === 'yes' ? `봉우리 ${H.length}개가 나란히 선 것은 목청이 떨리는 소리라는 표시입니다.` : `봉우리 ${H.length}개가 나란히 선 것은 목청이나 악기처럼 고르게 떨리는 소리라는 표시입니다.`}</p>
		{:else}
			<p>가장 센 봉우리가 <b class="num">{int(main!.hz)} Hz</b>에 있습니다. {ms <= 8 ? `창이 ${ms} ms로 짧아, 이웃한 줄들이 붙어 뭉툭한 봉우리가 되었습니다.` : ''}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>소리는 공기가 자주 떨수록 높습니다. 1초에 떠는 횟수를 Hz(헤르츠)로 적고, 한 높이로만 떠는 소리를 순음이라고 합니다. 창 안의 물결에 440 Hz 순음의 물결을 같은 자리끼리 곱해 모두 더합니다. 그러면 그 높이의 소리가 들었을 때만 값이 커집니다. 순음의 높이를 조금씩 바꾸며 되풀이하면 높낮이마다 소리가 얼마나 센지 나옵니다. 이 계산이 푸리에 변환입니다.</p>
		<p>잰 결과는 창 한가운데 자리에 세로 한 줄로 칠합니다. 창을 조금씩 옮기며 줄을 이어 붙인 그림이 스펙트로그램입니다.</p>
		<p>높낮이를 알려면 몇 번 떨었는지 세어야 하는데, 창이 짧으면 한두 번 떨다가 끝나 버립니다. 창이 길면 많이 셀 수 있지만, 그 안에서 언제 난 소리인지는 가려지지 않습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{S(f)}=\frac{4}{N}\sqrt{A^2+B^2}=\model{\live{S}{0.00}}`} live={{ S: main ? fmt(v[Math.round(main.hz / STEP)], 2) : '–' }} say="높이 f의 세기 S는 A의 제곱과 B의 제곱을 더해 제곱근을 씌우고 N분의 4를 곱한 값">
			높이 <M t={itex`f`} />의 소리가 얼마나 센지를 나타냅니다. <M t={itex`N`} />은 창에 든 숫자의 개수로, 지금은 {int(win)}개입니다. <M t={itex`4/N`} />는 순음의 크기가 그대로 세기로 나오게 맞추는 값입니다. 오른쪽 숫자는 가장 센 봉우리{main ? ` ${int(main.hz)} Hz` : ''}의 세기입니다.
		</Formula>
		<Formula html={tex`A=\sum_{n}\hand{w_n}\,x_n\cos(2\pi f t_n),\ \ B=\sum_{n}\hand{w_n}\,x_n\sin(2\pi f t_n)`} say="A는 창의 숫자와 소리와 코사인 물결을 같은 자리끼리 곱해 더한 값, B는 사인 물결로 똑같이 한 값">
			<M t={itex`x_n`} />은 창에 든 소리의 <M t={itex`n`} />번째 숫자, <M t={itex`t_n`} />은 그 숫자를 잰 때(초), <M t={itex`\hand{w_n}`} />은 가운데가 1이고 양 끝이 0인 창의 숫자입니다. 합성곱 필터처럼 같은 자리끼리 곱해 더합니다. cos과 sin은 1초에 <M t={itex`f`} />번 떠는, 서로 어긋난 두 물결입니다. 소리의 마루가 창의 어디에 올지 모르므로 둘로 재어 합칩니다.
		</Formula>
		<Formula html={tex`\Delta f\approx\frac{2}{\hand{T}}=\frac{2}{\hand{\live{T}{0.032}}}=\model{\live{d}{62.5}}`} live={{ T: String(ms / 1000), d: fmt(2000 / ms, 1) }} say="가릴 수 있는 높낮이 차이는 2 나누기 창의 길이 T">
			<M t={itex`\hand{T}`} />는 창의 길이(초)입니다. 두 음의 높낮이가 {fmt(2000 / ms, 1)} Hz보다 가까우면 한 줄로 붙기 쉽습니다. 창을 두 배로 늘리면 이 값은 절반이 됩니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		{#if main}
			<Chart label="창 안의 물결에 순음을 곱해 차례로 더해 온 값" height={250} x={[0, ms]} zero ylabel="곱해서 더해 온 값" xlabel="창의 왼쪽 끝에서부터 지난 시간 (ms)" series={[{ name: `봉우리 ${int(main.hz)} Hz로 곱할 때`, data: tally(x, Math.round(at * RATE), win, main.hz), tone: 'model' }, { name: `그 옆의 골 ${int(low)} Hz로 곱할 때`, data: tally(x, Math.round(at * RATE), win, low), tone: 'ink3', dash: true }]} />
			<p class="note">들어 있는 높이로 곱하면 더할수록 커집니다. 봉우리에서 벗어난 높이로 곱하면 더한 것이 서로 지워져 0 가까이로 돌아옵니다.</p>
		{/if}
	{/snippet}

	{#snippet limit()}
		<p>창 하나로는 높낮이와 때를 둘 다 또렷하게 볼 수 없습니다. 줄이 어느 악기의 것인지도 알려 주지 않습니다. 두 악기가 같은 높이의 음을 내면 줄들이 같은 자리에 겹칩니다. 물결의 마루가 정확히 언제 오는지는 그림에 남지 않아, 그림만 보고 소리를 똑같이 되돌리기도 어렵습니다.</p>
		<p>약한 소리도 보이게 하려고 색과 길이는 세기의 제곱근에 맞추었습니다. ‘아’는 목소리를 흉내 내어 만든 소리라 진짜 목소리보다 단조롭습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1946년 벨 전화 연구소의 쾨니그, 던, 레이시가 소리를 이런 그림으로 종이에 그려 주는 장치를 논문으로 발표했습니다. 소리의 에너지가 시간과 주파수(1초에 떠는 횟수)에 따라 어떻게 퍼져 있는지 눈으로 보려는 것이었습니다. 논문은 이 방법을 처음 제안한 사람이 포터라고 밝힙니다.</p>
	{/snippet}
</Sim>

<style>
	.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
	.pick p { margin: 0 0 0 8px; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	button { display: inline-flex; align-items: center; gap: 7px; min-height: 36px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; font-weight: 550; line-height: 1.3; cursor: pointer; white-space: nowrap; }
	button:hover:not(:disabled) { border-color: var(--ink); }
	button:disabled { color: var(--ink3); cursor: default; }
	button svg { fill: currentColor; }
	.pick button { min-height: 40px; font-size: 15px; }
	.lab { display: grid; grid-template-columns: minmax(0, 1fr) 216px; gap: 6px 22px; }
	.cap { display: flex; align-items: center; gap: 4px 10px; min-height: 36px; font-size: 15px; line-height: 1.35; }
	.cap b { font-weight: 600; }
	.cap span { font-size: 13px; color: var(--ink3); }
	.in { border: 3px solid var(--hand); overflow: hidden; align-self: start; }
	.todo { fill: var(--paper2); }
	.tag { font-size: 13px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.note { font-size: 14px; line-height: 1.6; color: var(--ink2); margin-top: 6px; }
	@media (max-width: 699px) {
		.lab { grid-template-columns: minmax(0, 1fr) 112px; gap: 4px 10px; }
		.cap { font-size: 14px; gap: 8px; } .cap span { font-size: 12px; } .low { min-height: 28px; }
		.pick { margin-bottom: 4px; } .pick p { flex-basis: 100%; margin: 0; font-size: 13px; }
		.pick button { padding: 0 10px; }
		.tag { font-size: 12px; }
	}
</style>
