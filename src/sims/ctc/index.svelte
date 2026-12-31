<script lang="ts">
	import { Sim, Btn, Choice, Handle, Plot, Player, Slider, Formula, M, Runner, alpha, clamp, screen, tex, itex, fmt, int, type Scale } from '#kit';
	import { unpack, type Packed } from '#kit/nn.ts';
	import weights from '../../worlds/sound/ctc.json';
	import { SOUND_SOURCE } from '../../worlds/sound/audio.ts';
	import { CtcModel, LETTERS } from '../../worlds/sound/model.ts';
	import { picture } from '../../worlds/sound/picture.ts';
	import Listen from '../../worlds/sound/Listen.svelte';
	import Spectrogram from '../../worlds/sound/Spectrogram.svelte';
	import Sheet from './Sheet.svelte';
	import RATES from './rates.json';
	import { alone, cut, leaders, ranked, read, score, spell, T, TAKES, ways, type Word } from './algo.ts';

	/* hello 는 모델이 배운 적 없는 낱말이라 소리 없이 글자만 놓는다 */
	type Key = Word | 'hello';
	const HELLO = 'hheelllloo', MID = 5, L = LETTERS.indexOf('l');
	const model = new CtcModel(unpack(weights as unknown as Packed));

	let pick = $state<Key>('go');
	/** 말소리의 몇 배로 잡음을 섞는가 */
	let loud = $state(0);
	/** 독자가 고친 길. 없으면 칸마다 1등을 이은 길 */
	let own = $state.raw<number[] | null>(null);
	let head = $state<number | null>(null);

	const take = $derived(pick === 'hello' ? null : TAKES[pick]);
	const sound = $derived(take && cut(take, loud));
	/* 그림의 진하기는 잡음이 없는 소리에 맞춘다 */
	const ref = $derived(take ? picture(cut(take).eye, { win: 512, hop: 64, top: take.top }).ref * 0.35 : 1);
	const pic = $derived(take && sound ? picture(sound.eye, { win: 512, hop: 64, top: take.top, ref }) : null);
	const heard = $derived(sound ? model.run(sound.ear) : null), P = $derived(heard?.probs);
	const first = $derived(heard ? heard.path : spell(HELLO));

	/* 확률이 큰 길부터 하나씩 더한다. 마지막 걸음에는 나머지를 한꺼번에 더하고 처음 길로 돌아온다 */
	const MANY = 24;
	const all = $derived(P ? ranked(P, MANY) : []);
	const run = new Runner({ rate: 3, max: MANY + 1, step() { own = null; }, reset() { own = null; } });
	const n = $derived(run.count), adding = $derived(n > 0 && n <= MANY);
	const path = $derived(adding ? all[n - 1].path : (own ?? first));
	const text = $derived(read(path)), was = $derived(read(first)), moved = $derived(path.filter((k, t) => k !== first[t]).length);

	const mine = $derived(P ? alone(P, path) : 0), sum = $derived(P ? score(P, text) : 0);
	const tops = $derived(P ? leaders(P, 4) : []);
	/** 앞의 k개까지 글마다 더한 확률 */
	const tally = (k: number) => { const m = new Map<string, number>(); for (const q of all.slice(0, k)) { const s = read(q.path); m.set(s, (m.get(s) ?? 0) + q.p); } return m; };
	const front = (m: Map<string, number>) => [...m].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
	const sums = $derived(adding ? tally(n) : null);
	const passed = $derived(sums && n > 1 && front(sums) !== front(tally(n - 1)) ? [front(tally(n - 1)), front(sums)] : null);
	/* 막대: 점수가 큰 글 넷. 독자가 만든 글이 거기 없으면 넷째 자리에 넣는다 */
	const bars = $derived.by(() => {
		if (!P) return [];
		const list = !adding && !tops.some((q) => q.text === text) ? [...tops.slice(0, 3), { text, p: sum }] : tops;
		const rows = list.map((q) => ({ text: q.text, p: sums ? (sums.get(q.text) ?? 0) : q.p, on: q.text === text }));
		const total = sums ? [...sums.values()].reduce((a, b) => a + b, 0) : 1;
		return [...rows, { text: null, p: Math.max(0, total - rows.reduce((a, r) => a + r.p, 0)), on: !rows.some((r) => r.on) }];
	});

	function choose(k: Key, r = 0) { pick = k; loud = r; run.reset(); }
	function edit(cells: readonly (readonly [number, number])[]) {
		const next = [...path];
		if (run.count) run.reset();
		for (const [t, k] of cells) next[t] = k;
		own = next.some((k, t) => k !== first[t]) ? next : null;
	}

	const big = $derived(screen.wide), LEFT = $derived(big ? 128 : 36);
	const rows = $derived([{ k: 0, name: '빈칸' }, ...[...(take ? take.rows : 'helo')].map((c) => ({ k: LETTERS.indexOf(c), name: c })), ...(take ? [{ k: null, name: '그 밖' }] : [])]);
	const opts = $derived(([...(Object.keys(TAKES) as Word[]), ...(pick === 'hello' ? ['hello'] : [])] as Key[]).map((k) => ({ value: k, label: k })));
	const pc = (v: number) => `${(100 * v).toFixed(1)}%`;
	/** 글 속의 확률. 아주 작은 값도 0.0%로 뭉개지 않는다 */
	const much = (v: number) => (v >= 0.0005 ? pc(v) : v >= 5e-7 ? `${(100 * v).toFixed(4)}%` : '거의 0%');
	const tag = (s: string) => `‘${s || '글자 없음'}’`;
	const twin = $derived([...text].find((c, i) => c === text[i - 1]));

	/* 두 칸짜리 소리: 두 칸 모두 빈칸이 q, ‘아’가 1 - q */
	let q = $state(0.6);
	const none = $derived(q * q);
	function tiles(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, box = (x0: number, x1: number, y0: number, y1: number, ink: string) => { g.fillStyle = ink; g.fillRect(s.x(x0) + 1, s.y(y1) + 1, (x1 - x0) * s.ux - 2, (y1 - y0) * s.uy - 2); };
		box(0, q, 0, q, alpha(c.ink3, 0.24)); box(q, 1, 0, q, alpha(c.model, 0.42)); box(0, q, q, 1, alpha(c.model, 0.42)); box(q, 1, q, 1, alpha(c.model, 0.62));
	}
	const four = $derived([{ x: q / 2, y: q / 2, w: q, h: q, t: '빈칸, 빈칸' }, { x: (1 + q) / 2, y: q / 2, w: 1 - q, h: q, t: '아, 빈칸' }, { x: q / 2, y: (1 + q) / 2, w: q, h: 1 - q, t: '빈칸, 아' }, { x: (1 + q) / 2, y: (1 + q) / 2, w: 1 - q, h: 1 - q, t: '아, 아' }]);
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '지금 길 (눌러서 바꿈)', mark: 'line' },
		...(P ? [{ tone: 'model' as const, text: '글자 칸이 진할수록 큰 확률', mark: 'square' as const }] : [])
	]}
	predict={{
		ask: '소리 두 칸에서 모델이 똑같이 ‘빈칸 60%, 아 40%’라고 답했습니다. 받아쓴다면 어느 쪽이 더 그럴듯할까요?',
		options: ['글자 없음. 두 칸 모두 빈칸이 앞서니까', '‘아’', '둘이 똑같다'],
		answer: 1,
		because: '글자가 없으려면 두 칸이 모두 빈칸이어야 해서 0.6 × 0.6 = 36%입니다. ‘아’가 되는 길은 셋입니다. 두 칸 모두 아 16%, 앞 칸만 아 24%, 뒤 칸만 아 24%를 더하면 64%입니다.',
		check: '‘수식과 그래프’의 네모에서 넓이로 견주어 보세요. ‘해 보기’의 세 번째 단추를 누르면 실제 녹음에서도 같은 일이 벌어집니다.'
	}}
	change={{ from: 'hmm', text: '가장 그럴듯한 길 하나만 고르지 않고, 같은 글이 되는 길을 모두 더합니다.' }}
	tries={[
		{ title: 'g는 일찍, o는 길게 늘이기', look: '칸 아홉 개를 바꾸었는데도 글은 그대로 ‘go’입니다. 이어진 g가 다섯 칸이든 두 칸이든 하나로 합쳐집니다.', run: () => { choose('go'); own = spell('··ggggg·oooooooo··'); } },
		{ title: 'hello의 l 두 개 적기', look: 'l을 네 칸에 놓았는데도 글은 ‘helo’입니다. 가운데 l 하나를 빈칸으로 바꾸면 ‘hello’가 됩니다. 빈칸이 없다면 같은 글자를 잇달아 적을 길이 없습니다.', run: () => choose('hello') },
		{ title: '칸마다 1등만 고르면 틀리는 때', look: '잡음에 s가 흐려져 두 칸에서 46%와 35%로 빈칸에 졌습니다. 그래서 1등만 이으면 ‘top’입니다. 길을 더해 가면 아홉 번째에서 ‘stop’이 앞지릅니다.', run: () => { choose('stop', 0.75); run.play(); } },
		{ title: '잡음을 말소리만큼 키우기', look: '이번에는 길을 모두 더해도 ‘top’이 앞섭니다. 이 녹음의 s는 뒤따르는 소리보다 훨씬 작아서 잡음에 먼저 묻힙니다.', run: () => choose('stop', 1) }
	]}
	data={SOUND_SOURCE}
	pre="모델의 가중치(여덟 낱말을 말한 녹음으로 미리 배움), 그래프 아래에 적은 {int(RATES.runs)}번 받아쓴 결과"
>
	{#snippet intro()}
		<p>소리를 0.02초씩 잘라 칸마다 무슨 글자로 들리는지 모델에게 묻습니다. 사람마다 말하는 빠르기가 달라 칸의 수와 글자의 수는 맞지 않습니다. 칸마다 나온 답을 글 하나로 줄여야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pick">
			<Choice label="낱말 고르기" hideLabel value={pick} options={opts} onchange={(k) => choose(k)} />
		</div>
		{#if sound && pic}
			<div class="sound">
				<div class="cap"><b>소리 0.36초</b><Listen x={sound.ear} bind:head /><span>사람이 말한 ‘{pick}’</span></div>
				<Spectrogram {...pic} sec={T * 0.02} label="사람이 말한 ‘{pick}’의 스펙트로그램{loud ? '. 잡음이 섞였다' : ''}" height={big ? 90 : 54} left={LEFT} yticks={[]} bottom={1}>
					{#snippet children(s)}{#if head !== null}<line class="head" x1={s.x(head + 0.01)} x2={s.x(head + 0.01)} y1={s.t} y2={s.b} />{/if}{/snippet}
				</Spectrogram>
			</div>
		{/if}
		<Sheet {rows} {path} {P} left={LEFT} {big} {head} onpick={edit} />
		{#if P}
			<div class="score" style:--l="{big ? LEFT - 8 : 66}px">
				<p><b>글마다 더한 확률</b> <span>{adding ? `확률이 큰 길 ${n}개까지` : '주황은 지금 길 하나의 몫'}</span></p>
				{#each bars as b, i (i)}
					<span class={{ name: true, on: b.on, few: b.text === null }}>{b.text === null ? '그 밖의 글' : b.text || '글자 없음'}</span>
					<span class="bar"><i style:width="{(100 * b.p).toFixed(2)}%"></i>{#if b.on}<em style:left="{(adding ? 100 * Math.max(0, b.p - mine) : 0).toFixed(2)}%" style:width="{(100 * mine).toFixed(2)}%"></em>{/if}</span>
					<span class="num">{pc(b.p)}</span>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#snippet controls()}
		{#if P}
			<Player {run} play="길 더하기" step="길 하나" always={!!own} />
			<Slider label="잡음" bind:value={loud} min={0} max={2} step={0.25} f={(v) => (v ? `말소리의 ${v}배` : '없음')} ends={['조용함', '시끄러움']} onchange={() => run.reset()} />
		{:else}
			<Btn main onclick={() => edit([[MID, path[MID] ? 0 : L]])}>{path[MID] ? '가운데 l을 빈칸으로' : '빈칸을 다시 l로'}</Btn>
			<Btn onclick={() => choose('go')}>녹음한 go로 돌아가기</Btn>
		{/if}
	{/snippet}

	{#snippet now()}
		{#if !P}
			{#if text === 'helo'}
				<p>l을 <b class="num">{path.filter((k) => k === L).length}칸</b>에 놓았지만 이어져 있어 하나로 합쳐집니다. 글은 ‘helo’입니다.</p>
			{:else if text === 'hello'}
				<p>두 l 사이에 빈칸이 끼어 따로 남았습니다. 글은 ‘hello’입니다.</p>
			{:else}
				<p>합치고 지우면 지금 글은 {text ? `‘${text}’입니다.` : '글자가 하나도 없습니다.'}</p>
			{/if}
		{:else if adding}
			<p>확률이 큰 길부터 <b class="num">{n}번째</b>입니다. 합치고 지운 글은 {tag(text)}이므로 그 막대에 <b class="num">{much(mine)}</b>를 더합니다.</p>
			{#if passed}<p>이 길에서 {tag(passed[1])} 막대가 {tag(passed[0])} 막대를 앞질렀습니다.</p>{/if}
		{:else if own}
			{#if text === was}
				<p>칸 <b class="num">{moved}개</b>를 바꾸었는데도 합치고 지우면 그대로 ‘{text}’입니다.</p>
			{:else if twin}
				<p>글이 ‘{text}’로 바뀌었습니다. 두 {twin} 사이에 빈칸이 있으면 하나로 합쳐지지 않습니다.</p>
			{:else}
				<p>칸 {moved}개를 바꾸어 {text ? `글이 ‘${text}’로 바뀌었습니다.` : '글자가 모두 사라졌습니다.'}</p>
			{/if}
			<p>이 길 하나의 확률은 {mine < 5e-7 ? '거의 0%이지만' : `${much(mine)}이고`}, 같은 글이 되는 길을 모두 더하면 <b class="num">{much(sum)}</b>입니다.</p>
		{:else if !text && !tops[0].text}
			<p>모든 칸에서 빈칸이 1등이라 아무 글자도 적지 못했습니다. 말소리가 잡음에 묻혔습니다.</p>
		{:else if tops[0].text === text}
			{#if run.done}<p>길 {MANY}개를 하나씩 더하고, 나머지 길도 한꺼번에 더했습니다.</p>{/if}
			<p>칸마다 1등인 글자를 이으면 ‘{text}’입니다. 이 길 하나의 확률은 <b class="num">{much(mine)}</b>입니다.</p>
			<p>같은 글로 합쳐지는 길 {int(ways(T, text))}개를 모두 더하면 <b class="num">{much(sum)}</b>입니다.</p>
		{:else}
			{#if run.done}<p>길 {MANY}개를 하나씩 더하고, 나머지 길도 한꺼번에 더했습니다.</p>{/if}
			<p>칸마다 1등인 글자를 이으면 {tag(text)}입니다. 그런데 길을 모두 더하면 {tag(tops[0].text)} <b class="num">{much(tops[0].p)}</b>, {tag(text)} <b class="num">{much(sum)}</b>로 순서가 뒤집힙니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>맨 위의 파란 무늬는 소리를 그린 스펙트로그램입니다. 위로 갈수록 높은 소리이고, 진할수록 셉니다. 모델은 이 소리를 듣고 칸마다 글자 열여섯 개와 빈칸(·)의 확률을 냅니다. 빈칸은 조용하다는 뜻이 아니라 새로 적을 글자가 없다는 표시입니다. 칸마다 하나씩 골라 이은 것이 길입니다. 길에서 이어진 같은 글자를 하나로 합치고 빈칸을 지우면 글이 됩니다.</p>
		<p>g가 조금 일찍 시작하거나 o가 길어져도 글은 같습니다. 그래서 같은 글이 되는 길의 확률을 모두 더해 그 글의 점수로 삼습니다.</p>
		<p>배울 때도 이 점수를 씁니다. 사람은 녹음마다 낱말만 적어 주고, 어느 칸이 g인지는 표시하지 않습니다. 맞는 낱말의 점수가 커지도록 가중치를 고치면 글자가 놓일 자리는 모델이 스스로 찾습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\hand{p(\pi)}=\prod_{t}\model{y_t(\pi_t)}=\hand{\live{p}{0.638}}`} live={{ p: P ? fmt(mine, 3) : '–' }} say="길 파이의 확률은 칸마다 고른 글자의 확률을 모두 곱한 값">
			<M t={itex`\hand{\pi}`} />는 지금 길, <M t={itex`\model{y_t}`} />는 모델이 <M t={itex`t`} />번째 칸에서 낸 글자 확률입니다. 칸마다 고른 글자의 확률을 모두 곱합니다.
		</Formula>
		<Formula html={tex`\model{P(w)}=\sum_{B(\pi)=w}\hand{p(\pi)}=\model{\live{P}{0.955}}`} live={{ P: P ? fmt(sum, 3) : '–' }} say="글 w의 점수는 합치고 지우면 w가 되는 모든 길의 확률을 더한 값">
			<M t={itex`B`} />는 합치고 지우는 두 걸음, <M t={itex`w`} />는 지금 글 {tag(text)}입니다. {path.length}칸에서 이 글이 되는 길은 {int(ways(path.length, text))}개입니다. 칸마다, 그때까지 적은 글이 같은 길끼리 먼저 더하며 나아가면 하나씩 세지 않아도 됩니다.
		</Formula>
		<Formula html={tex`L=-\ln \model{P(w)}=\err{\live{L}{0.046}}`} live={{ L: P && sum > 0 ? fmt(-Math.log(sum), 3) : '–' }} say="틀린 정도 L은 점수의 자연로그에 음수를 붙인 값">
			지금 글이 정답이라면 이만큼이 <span class="k-err">틀린 정도(손실)</span>입니다. 배울 때는 이것을 줄입니다. 점수가 1이면 0이고, 점수가 0에 가까울수록 커집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="top">두 칸짜리 소리의 길 네 개. 넓이가 확률</p>
		<Plot x={[-0.2, 1.02]} y={[-0.13, 1.02]} square axes={false} aspect={1.06} maxHeight={290} label="두 칸짜리 소리에서 길 네 개의 확률을 넓이로 그린 네모. 글자 없음 {pc(none)}, 아 {pc(1 - none)}" draw={tiles}>
			{#snippet children(s)}
				{#each four as f (f.t)}
					{#if f.w * s.ux > 74 && f.h * s.uy > 40}<text class="tile" x={s.x(f.x)} y={s.y(f.y) - 3} text-anchor="middle">{f.t}</text><text class="tile num" x={s.x(f.x)} y={s.y(f.y) + 15} text-anchor="middle">{pc(f.w * f.h)}</text>{/if}
				{/each}
				<text class="side" x={s.x(q / 2)} y={s.y(0) + 18} text-anchor="middle">앞 칸이 빈칸</text>
				<text class="side" x={s.x((1 + q) / 2)} y={s.y(0) + 18} text-anchor="middle">아</text>
				<text class="side" x={s.x(0) - 7} y={s.y(q / 2)} text-anchor="end">뒤 칸이</text><text class="side" x={s.x(0) - 7} y={s.y(q / 2) + 17} text-anchor="end">빈칸</text>
				<text class="side" x={s.x(0) - 7} y={s.y((1 + q) / 2) + 5} text-anchor="end">아</text>
				<Handle {s} x={q} y={q} bx={[0.3, 0.9]} by={[0.3, 0.9]} label="빈칸의 확률 {Math.round(100 * q)}%" onmove={(p) => (q = Math.round(50 * clamp(p.x + p.y, 0.6, 1.8)) / 100)} />
			{/snippet}
		</Plot>
		<p class="note">두 칸 모두 빈칸이 {Math.round(100 * q)}%입니다. 파란 세 조각은 ‘아’가 되는 길이고, 더하면 <b class="num">{pc(1 - none)}</b>입니다. {none < 0.5 ? (q > 0.5 ? '빈칸이 칸마다 앞서는데도 ‘아’가 이깁니다.' : '') : '빈칸이 71% 이상이면 글자 없음이 이깁니다.'}</p>
		<p class="note">모델이 배울 때 듣지 못한 세 사람의 녹음 24개에 잡음을 달리 섞어 {int(RATES.runs)}번 받아쓰게 했더니, 칸마다 1등만 이으면 {int(RATES.each)}번, 길을 모두 더하면 {int(RATES.sum)}번 맞았습니다. 더해서 새로 맞은 것이 {RATES.only}번, 더하는 바람에 틀린 것이 {RATES.worse}번입니다. ‘해 보기’에는 그 차이가 잘 드러나는 녹음을 골랐습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>칸마다 따로 답해서 앞에 적은 글자를 보고 다음 글자를 고르지 못합니다. 그래서 ‘gno’처럼 없는 낱말에도 점수가 갑니다. 한 칸에 글자를 하나까지만 적으므로 칸보다 글자가 많은 글은 적을 수 없습니다.</p>
		<p>여기서 쓴 것은 영어 낱말 여덟 개만 배운 작은 모델입니다. 문장을 받아쓰는 실제 모델은 훨씬 크고, 훨씬 많은 목소리와 문장으로 배웁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2006년 그레이브스와 동료들이 국제 기계학습 학회(ICML)에서 발표했습니다. 입력의 어느 부분이 어느 글자에 해당하는지 미리 표시해 두지 않고도 순환 신경망을 학습시키려고 만든 방법입니다.</p>
	{/snippet}
</Sim>

<style>
	.pick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 10px; }
	.sound { position: relative; margin-bottom: 4px; }
	.cap { position: absolute; left: 0; top: 0; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 7px; font-size: 15px; line-height: 1.35; }
	.cap b { font-weight: 600; } .cap span { font-size: 13px; color: var(--ink2); }
	.head { stroke: var(--ink); stroke-width: 2; }
	.score { display: grid; grid-template-columns: var(--l) minmax(0, 1fr) 52px; gap: 3px 8px; align-items: center; margin-top: 8px; font-size: 15px; line-height: 1.35; }
	.score p { grid-column: 1 / -1; margin: 0 0 2px; }
	.score p b { font-weight: 600; }
	.score p span { margin-left: 6px; font-size: 13px; color: var(--ink2); }
	.name { text-align: right; font-weight: 500; }
	.name.on { font-weight: 700; }
	.few { font-size: 13px; color: var(--ink2); }
	.bar { position: relative; height: 16px; background: var(--paper2); }
	.bar i, .bar em { position: absolute; top: 0; bottom: 0; left: 0; background: var(--model); }
	.bar em { background: var(--hand); }
	.score .num { font-size: 14px; text-align: right; font-variant-numeric: tabular-nums; }
	.top { margin: 0 0 6px; font-size: 14px; font-weight: 600; }
	.tile, .side { font-size: 13px; fill: var(--ink); paint-order: stroke; pointer-events: none; }
	.tile { font-weight: 600; }
	.side { fill: var(--ink2); }
	.note { font-size: 14px; line-height: 1.6; color: var(--ink2); margin-top: 6px; }
	@media (max-width: 699px) {
		.pick { margin-bottom: 6px; }
		.cap { position: static; flex-direction: row; align-items: center; margin-bottom: 4px; font-size: 14px; }
		.score { font-size: 14px; gap: 2px 8px; } .score p span { font-size: 12px; } .few { font-size: 12px; } .bar { height: 14px; }
	}
</style>
