<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Formula, Runner, tex, fmt, clamp, GROUP, type Scale } from '#kit';
	import Fan from './Fan.svelte';
	import { ALL, degrees, hard, HIGH, hour, LOW, POWER, shape, soft, sway, type Hour } from './algo';

	const SPAN: [number, number] = [16, 34];
	const WORD = ['서늘하다', '알맞다', '덥다'], WHEN = ['서늘하면', '알맞으면', '더우면'], DO = ['끈다', '약하게', '세게'], AT = [18, 25, 32];
	const MINUTE = 1 / 15; // 한 단계에 흐르는 시간(분). 한 시간을 30초에 본다

	let T = $state(27.2); // 독자가 맞춘 방 온도
	let w = $state(4); // 이웃한 두 말이 겹치는 폭
	let on = $state.raw(ALL);
	let spin = $state.raw([0, 0]); // 두 선풍기 날개의 각도
	/* 지금 맞춘 온도, 폭, 규칙으로 선풍기를 틀기 시작한 때. 도중에 하나라도 바꾸면 처음부터 다시 잰다 */
	const setting = $derived([T, w, on].join());
	let began = $state.raw({ setting: '', at: 0 });

	const TURN = 0.22; // 세기 1%에 한 단계마다 도는 각도
	const run = new Runner({
		rate: 30,
		step() { if (began.setting !== setting) began = { setting, at: run.count }; spin = [spin[0] + (main ?? 0) * TURN, spin[1] + (cut ?? 0) * TURN]; },
		reset() { T = 27.2; w = 4; on = ALL; spin = [0, 0]; began = { setting: '', at: 0 }; }
	});
	const live = $derived(run.playing || began.setting === setting); // 멈춘 뒤에도 무엇을 바꾸기 전까지는 보던 것을 그대로 둔다
	const minutes = $derived(began.setting === setting ? (run.count - began.at) * MINUTE : 0);
	const clock = $derived(minutes % 60), laps = $derived(Math.floor(minutes / 60)); // 흔들림은 한 시간마다 되풀이된다
	const temp = $derived(live ? clamp(T + sway(clock), ...SPAN) : T); // 온도계가 가리키는 온도
	const mu = $derived(degrees(temp, w));
	const main = $derived(soft(temp, w, on)), cut = $derived(hard(temp, on));

	/* 두 자리로 줄여 써도 더하면 1이 되게 */
	const r2 = (v: number) => Math.round(v * 100) / 100;
	const seen = $derived([r2(mu[0]), 1 - r2(mu[0]) - r2(mu[2]), r2(mu[2])]);

	const line = (p: [number, number][], s: Scale) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${s.x(x).toFixed(1)} ${s.y(y).toFixed(1)}`).join('');
	/** 온도를 훑으며 그은 선. 답이 없는 곳은 끊고, 뛰는 곳은 곧게 세운다 */
	function sweepLine(f: (t: number) => number | null, s: Scale) {
		let d = '', old: number | null = null;
		for (let i = 0; i <= 360; i++) {
			const t = SPAN[0] + i / 20, v = f(t), x = s.x(t).toFixed(1);
			if (v !== null) d += old === null ? `M${x} ${s.y(v).toFixed(1)}` : `${Math.abs(v - old) > 5 ? `H${x}` : ''}L${x} ${s.y(v).toFixed(1)}`;
			old = v;
		}
		return d;
	}

	let width = $state(0);
	const small = $derived(width > 0 && width < 620);
	const move = (x: number) => { T = clamp(Math.round(x * 5) / 5, ...SPAN); };
	const flip = (i: number) => { on = on.map((v, j) => (j === i ? !v : v)); };

	/* 글에 쓸 것 */
	const both = $derived([0, 1, 2].filter((i) => mu[i] > 0));
	const active = $derived(both.filter((i) => on[i]));
	const later = $derived([soft(T + 1, w, on), hard(T + 1, on)]);
	const record = $derived(hour(T, w, on));
	const holes = (h: Hour) => [...h.soft, ...h.hard].some((p) => Number.isNaN(p[1]));
	const past = $derived(live ? hour(T, w, on, clock) : null);
	const range = $derived(laps ? record : past); // 튼 뒤로 오르내린 폭
	const turns = $derived((past?.flips ?? 0) + laps * record.flips); // 튼 뒤로 딱 자른 쪽이 세기를 바꾼 횟수
	const say = (v: number | null, playing = false) => (v === null ? '모름' : fmt(v, playing || Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1) + '%');
	/* 식은 맞춘 온도로 쓴다. 정도가 0보다 클 수 있는 이웃한 두 말만 넣는다 */
	const raw = $derived(w ? (T - (HIGH - w / 2)) / w : 0);
	const pair = $derived.by(() => {
		const i = T > (LOW + HIGH) / 2 ? 1 : 0, m = degrees(T, w), b = r2(m[i + 1]), q = [on[i] ? 1 - b : 0, on[i + 1] ? b : 0];
		return { p: fmt(q[0]), a: String(POWER[i]), q: fmt(q[1]), b: String(POWER[i + 1]), s: fmt(q[0] + q[1]) };
	});
	const still = $derived(soft(T, w, on));
</script>

<!-- 숫자와 조사가 줄 끝에서 갈리지 않게 -->
{#snippet keep(v: string, tail: string)}<span class="keep"><b class="num">{v}</b>{tail}</span>{/snippet}

<Sim
	legend={[
		{ tone: 'hand', text: '맞춘 방 온도' },
		{ tone: 'model', text: '정도로 정한 세기', mark: 'line' },
		{ tone: 'ink3', text: '딱 잘라 정한 세기', mark: 'line' },
		...(live ? [{ tone: 'ink' as const, text: '온도계가 가리키는 온도', mark: 'line' as const }] : [])
	]}
	predict={{
		ask: '29도는 ‘덥다’에 0.75, ‘알맞다’에 0.25만큼 들어맞습니다. 이 두 수를 보고 세기를 정하는 선풍기를 29도인 방에서 백 번 켜면 어떻게 될까요?',
		options: ['75번은 세게, 25번은 약하게 돈다', '백 번 모두 세게 돈다', '백 번 모두 똑같이, 세게와 약하게의 사이로 돈다'],
		answer: 2,
		because: '0.75는 더울 확률이 아니라 ‘덥다’는 말에 들어맞는 정도입니다. 온도가 같으면 정도도 같으니 몇 번을 켜도 82.5%로 똑같이 돕니다. 약하게 30%와 세게 100%를 0.25와 0.75만큼씩 섞은 세기입니다.',
		check: '주황 점을 29도로 옮겨 파란 선풍기의 세기를 읽어 보세요.'
	}}
	change={{ from: 'expert-system', text: '규칙이 켜지거나 꺼지거나 둘 중 하나였는데, 여기서는 들어맞는 만큼만 켜지고 여러 규칙의 답이 섞입니다.' }}
	tries={[
		{ title: '28도에서 선풍기 틀기', look: '방 온도가 28도 위아래로 조금씩 흔들립니다. 회색 선풍기는 약하게와 세게를 오락가락하고, 파란 선풍기는 그 사이에서 천천히 바뀝니다.', run: () => { run.reset(); T = 28; run.play(); } },
		{ title: '겹치는 폭을 0도로', look: '파란 선이 회색 계단 위에 그대로 겹칩니다. 두 말에 함께 걸치는 온도가 없으니 섞을 것도 없습니다.', run: () => { run.reset(); w = 0; } },
		{ title: '‘알맞으면’ 규칙 빼고 25도', look: '25도에 들어맞는 규칙이 없어 세기를 정하지 못합니다. 26도를 넘으면 ‘더우면’ 규칙 하나만 남아 조금만 들어맞아도 단번에 100%가 됩니다.', run: () => { run.reset(); T = 25; on = [true, false, true]; } }
	]}
>
	{#snippet intro()}
		<p>‘28도부터 세게’라고 딱 잘라 적으면 27.8도에서 약하게 돌던 선풍기가 28도가 되는 순간 세게 돕니다. 주황 점을 끌어 방 온도를 바꾸면서 두 선풍기를 견주어 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<div class="four" bind:clientWidth={width}>
			<div class="words">
				<Plot x={SPAN} y={[0, 1.16]} aspect={2.7} maxHeight={small ? 164 : 206} axes="y" yticks={[0, 0.5, 1]} ylabel="말에 들어맞는 정도" label="온도마다 서늘하다, 알맞다, 덥다에 들어맞는 정도. 지금 {fmt(temp, 1)}도는 {both.map((i) => WORD[i] + ' ' + fmt(seen[i], 2)).join(', ')}">
					{#snippet children(s)}
						{#each WORD as word, i (word)}
							<g style:--k="var(--{GROUP[i]})" class={{ mute: !on[i] }}>
								<path class="fill" d="{line(shape(i, 1, w, SPAN), s)}Z" />
								{#if mu[i] > 0}<path class="level" d="{line(shape(i, mu[i], w, SPAN), s)}Z" />{/if}
								<path class="edge" d={line(shape(i, 1, w, SPAN).slice(i ? 0 : 1, i > 1 ? 3 : 4), s)} />
							</g>
							<text class="word" x={s.x(AT[i])} y={s.y(1) - 9} text-anchor="middle">{word}</text>
						{/each}
						<line class="base" x1={s.l} x2={s.r} y1={s.b} y2={s.b} />
						<line class="set" x1={s.x(T)} x2={s.x(T)} y1={s.y(1.02)} y2={s.b + 18} />
						{#if live}<line class="read" x1={s.x(temp)} x2={s.x(temp)} y1={s.y(1.02)} y2={s.b} />{/if}
						{#each both as i, k (i)}
							{const left = $derived(both.length > 1 ? k === 0 : temp > 31)}
							<circle class="dot" cx={s.x(temp)} cy={s.y(mu[i])} r="5.5" style:fill="var(--{GROUP[i]})" />
							{#if !run.playing}<text class="deg" x={s.x(temp) + (left ? -11 : 11)} y={Math.max(s.y(mu[i]), s.y(1) + 14) + 5} text-anchor={left ? 'end' : 'start'}>{fmt(seen[i], 2)}</text>{/if}
						{/each}
						<Handle {s} x={T} y={s.iy(s.b + 18)} axis="x" label="방 온도 {fmt(T, 1)}도" onmove={(p) => move(p.x)} />
						<text class="temp" x={s.x(T) + (T > 28.5 ? -18 : 18)} y={s.b + 23} text-anchor={T > 28.5 ? 'end' : 'start'}>방 온도 {fmt(T, 1)}도</text>
					{/snippet}
				</Plot>
			</div>

			<div class="speed">
				<Plot x={SPAN} y={[0, 104]} aspect={2.4} maxHeight={small ? 176 : 236} xticks={[16, 19, 22, 25, 28, 31, 34]} yticks={[0, 30, 100]} xlabel="방 온도(도)" ylabel="선풍기 세기(%)" label="온도에 따른 선풍기 세기. 정도로 정하면 {say(main)}, 딱 자르면 {say(cut)}">
					{#snippet children(s)}
						<line class="set" x1={s.x(T)} x2={s.x(T)} y1={s.x(T) < 92 ? s.t - 6 : -20} y2={s.b} />
						{#if live}<line class="read" x1={s.x(temp)} x2={s.x(temp)} y1={s.t} y2={s.b} />{/if}
						<path class="cut" d={sweepLine((t) => hard(t, on), s)} />
						<path class="soft" d={sweepLine((t) => soft(t, w, on), s)} />
						{#if cut !== null}<circle class="dot" cx={s.x(temp)} cy={s.y(cut)} r="5.5" style:fill="var(--ink3)" />{/if}
						{#if main !== null}<circle class="dot" cx={s.x(temp)} cy={s.y(main)} r="6.5" style:fill="var(--model)" />{/if}
					{/snippet}
				</Plot>
			</div>

			<div class="fans">
				<Fan name="정도로 정하기" power={main} text={say(main, live)} angle={spin[0]} sweep={run.playing ? (main ?? 0) * TURN : 0} tone="model" />
				<Fan name="딱 잘라 정하기" power={cut} text={say(cut, live)} angle={spin[1]} sweep={run.playing ? (cut ?? 0) * TURN : 0} tone="ink3" />
			</div>

			<div class="rules" role="group" aria-label="규칙 켜고 끄기">
				<p>규칙마다 지금 들어맞는 정도</p>
				{#each WHEN as when, i (when)}
					<button type="button" aria-pressed={on[i]} onclick={() => flip(i)} style:--k="var(--{GROUP[i]})">
						<span><b>{when}</b> {DO[i]} <small>{POWER[i]}%</small></span><span class="num">{on[i] ? fmt(seen[i], 2) : '끔'}</span>
						<i><i style:width="{on[i] ? mu[i] * 100 : 0}%"></i></i>
					</button>
				{/each}
			</div>
		</div>
		<p class="cap">위 그림에서는 말마다 들어맞는 높이까지 색이 찹니다. 규칙은 누르면 꺼집니다.</p>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="선풍기 틀기" step={false} always />
		<Slider label="방 온도" bind:value={T} min={SPAN[0]} max={SPAN[1]} step={0.2} f={(v) => fmt(v, 1) + '도'} />
		<Slider label="말이 겹치는 폭" bind:value={w} min={0} max={6} f={(v) => (v ? v + '도' : '0도, 딱 자르기')} />
	{/snippet}

	{#snippet now()}
		{#if range}
			<p>방 온도를 {fmt(T, 1)}도에 맞추었지만 문을 여닫을 때마다 조금씩 흔들립니다. <b class="num">{Math.floor(minutes)}</b>분이 지났습니다.</p>
			{#if holes(range)}
				<p>들어맞는 규칙이 꺼져 있는 온도에서는 세기를 정하지 못해 <b>‘모름’</b>이 됩니다.</p>
			{:else}
				<p>딱 자른 선풍기는 그동안 세기를 {#if turns}<b class="num">{turns}</b>번 바꾸었습니다.{:else}한 번도 바꾸지 않았습니다.{/if} {#if !w && turns}겹치는 폭이 0이라 정도로 정한 선풍기도 똑같이 바뀌었습니다.{:else if fmt(range.lo, 0) === fmt(range.hi, 0)}정도로 정한 선풍기{turns ? '는' : '도'} {fmt(range.lo, 0)}% 그대로입니다.{:else}정도로 정한 선풍기는 {@render keep(fmt(range.lo, 0) + '%', '에서')} <b class="num">{fmt(range.hi, 0)}%</b> 사이를 {w > 1 ? '천천히 ' : ''}오갔습니다.{/if}</p>
			{/if}
		{:else if main === null}
			<p>{fmt(T, 1)}도에 들어맞는 규칙이 꺼져 있어 <b>세기를 정하지 못합니다</b>.</p>
			<p>정도로 나타내도 사람이 적어 두지 않은 규칙이 생기지는 않습니다.</p>
		{:else}
			{#if both.length > 1}
				<p>{fmt(T, 1)}도는 ‘{WORD[both[0]]}’에 <b class="num">{fmt(seen[both[0]], 2)}</b>, ‘{WORD[both[1]]}’에 <b class="num">{fmt(seen[both[1]], 2)}</b>만큼 들어맞습니다. {#if active.length > 1}{POWER[both[0]]}%와 {POWER[both[1]]}%를 그만큼씩 섞어 {@render keep(say(main), '로')} 돕니다.{:else}그런데 ‘{WHEN[both[0] === active[0] ? both[1] : both[0]]}’ 규칙이 꺼져 있어 ‘{WHEN[active[0]]}’의 답만 남습니다. {fmt(seen[active[0]], 2)}만큼만 들어맞는데도 {@render keep(say(main), '가')} 됩니다.{/if}</p>
			{:else}
				<p>{fmt(T, 1)}도는 ‘{WORD[both[0]]}’에만 들어맞습니다. {w ? '섞을 것이 없어' : '겹치는 폭이 0이면 어느 온도에서나 섞을 것이 없어'} 두 선풍기 모두 {@render keep(say(main), '입니다.')}</p>
			{/if}
			{#if later[0] !== null && later[1] !== null && cut !== null}
				<p>{#if later[0] === main && later[1] === cut}여기서 1도 올라도 두 선풍기 모두 그대로입니다.{:else if !w}여기서 1도 오르면 두 선풍기 모두 {@render keep(say(later[0]), '로')} 뜁니다.{:else}여기서 1도 오르면 정도로 정한 선풍기는 {#if later[0] === main}그대로이고,{:else}{@render keep(say(later[0]), '가')} 되고,{/if} 딱 자른 선풍기는 {#if later[1] === cut}{say(cut)} 그대로입니다.{:else}{say(cut)}에서 {@render keep(say(later[1]), '로')} 뜁니다.{/if}{/if}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>온도마다 ‘덥다’는 말에 얼마나 들어맞는지를 0에서 1 사이의 수로 적어 둡니다. 처음 화면에서는 26도까지 0이고 30도부터 1입니다. 그 사이에 있는 27.2도는 ‘덥다’에 0.3만큼, ‘알맞다’에 0.7만큼 들어맞습니다. 사람이라면 ‘조금 덥다’고 할 온도입니다. 규칙은 들어맞는 만큼만 켜지고, 선풍기 세기는 켜진 규칙의 답을 그 비율로 섞어 정합니다. 이렇게 참과 거짓 사이의 정도를 다루는 방법이 <b>퍼지 논리</b>입니다. 퍼지(fuzzy)는 가장자리가 흐릿하다는 뜻입니다.</p>
		<p>이 수는 확률이 아닙니다. 확률 0.3은 열 번에 세 번꼴로 일어난다는 말이지만, 27.2도는 몇 번을 재어도 늘 ‘덥다’에 0.3만큼 들어맞습니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if w}
			<Formula html={tex`\mu_{\text{덥다}}=\frac{\hand{\live{t}{27.2}}-\live{a}{26}}{\live{w}{4}}=\live{r}{0.30}`} live={{ t: fmt(T, 1), a: fmt(HIGH - w / 2, w % 2 ? 1 : 0), w: String(w), r: raw < 0 ? `${fmt(raw)} → 0` : raw > 1 ? `${fmt(raw)} → 1` : fmt(raw) }} say="덥다에 들어맞는 정도는 온도에서 곡선이 시작하는 온도를 빼고 겹치는 폭으로 나눈 값">
				μ는 ‘뮤’라고 읽고, 온도가 말에 들어맞는 정도를 가리킵니다. {fmt(HIGH - w / 2, w % 2 ? 1 : 0)}도에서 0, {fmt(HIGH + w / 2, w % 2 ? 1 : 0)}도에서 1이 되도록 곧게 이었습니다. 0보다 작으면 0, 1보다 크면 1로 봅니다.
			</Formula>
		{:else}
			<Formula html={tex`\mu_{\text{덥다}}=\live{r}{0}`} live={{ r: T < HIGH ? '0' : '1' }} say="덥다에 들어맞는 정도">
				겹치는 폭이 0이면 28도부터 1이고 그 아래는 모두 0입니다. 사이의 값이 없습니다.
			</Formula>
		{/if}
		<Formula html={tex`\text{세기}=\frac{\live{p}{0.70}\times\live{a}{30}+\live{q}{0.30}\times\live{b}{100}}{\live{s}{1.00}}=\model{\live{v}{51}}`} live={{ ...pair, v: say(still).replace('%', '') }} say="규칙이 시킨 세기에 들어맞는 정도를 곱해 더하고 정도의 합으로 나눈다">
			{pair.a}%와 {pair.b}%는 규칙이 시킨 세기입니다. 들어맞는 정도를 곱해 더한 뒤 정도의 합으로 나눕니다. 정도가 0인 나머지 규칙은 더해도 그대로라 뺐습니다.{still === null ? ' 지금은 나누는 수가 0이라 답이 없습니다.' : on.includes(false) ? ' 꺼 둔 규칙은 정도를 0으로 칩니다.' : ''}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="survey">방 온도를 {fmt(T, 1)}도에 맞추고 한 시간을 둡니다. 문을 여닫을 때마다 온도가 1도 안팎으로 흔들린다고 쳤습니다.</p>
		<Chart label="한 시간 동안 두 선풍기의 세기" series={[{ name: '딱 잘라 정한 세기', data: record.hard, tone: 'ink3' }, { name: '정도로 정한 세기', data: record.soft, tone: 'model' }]} x={[0, 60]} y={[0, 119]} height={220} xlabel="분" ylabel="선풍기 세기(%)" empty="들어맞는 규칙이 꺼져 있습니다" vline={live ? { at: clock, text: '지금' } : undefined} />
		<p class="survey">{#if record.hi < record.lo}이 온도에 들어맞는 규칙이 꺼져 있어 그릴 세기가 없습니다.{:else if holes(record)}선이 끊긴 곳은 들어맞는 규칙이 꺼져 있어 세기를 정하지 못하는 때입니다.{:else if !record.flips && record.hi - record.lo < 1}이 온도에서는 두 선풍기 모두 거의 바뀌지 않습니다. 28도에 맞춰 보세요.{:else if record.flips && !w}겹치는 폭이 0이라 두 선이 하나로 겹칩니다. 둘 다 한 시간에 <b class="num">{record.flips}</b>번 세기를 바꿉니다.{:else if record.flips}딱 자른 쪽은 한 시간에 <b class="num">{record.flips}</b>번 세기를 바꿉니다. 정도로 정한 쪽은 {fmt(record.lo, 0)}%와 {fmt(record.hi, 0)}% 사이를 끊김 없이 오르내립니다.{:else}이 온도에서는 딱 자른 쪽이 가만히 있고 정도로 정한 쪽만 조금씩 바뀝니다. 28도에 맞추면 딱 자른 쪽이 오르내립니다.{/if}</p>
	{/snippet}

	{#snippet limit()}
		<p>말의 경계와 규칙은 모두 사람이 정하고, 자료를 보고 스스로 고치지 않습니다. 습도와 시각까지 세 말씩 나누어 넣으면 적을 규칙이 3×3×3, 27개로 늘어납니다.</p>
		<p>오락가락하는 것만 막으려면 켜는 온도와 끄는 온도를 조금 다르게 두어도 됩니다. 실제 온도 조절기는 대개 그렇게 합니다. 또 여기서는 규칙의 답을 30%처럼 수 하나로 두었는데, ‘약하게’도 곡선으로 그리고 그 무게중심을 세기로 삼는 방식이 많이 쓰입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1965년 버클리 대학의 로트피 자데가 ‘퍼지 집합’이라는 논문에서 ‘키 큰 사람들’처럼 가장자리가 흐린 모임에 속하는 정도를 0에서 1 사이의 수로 나타냈습니다. 1974년 영국의 맘다니와 아실리안은 사람이 적은 규칙을 이 방법으로 섞어 작은 증기 기관을 조종했습니다. 1987년에 문을 연 일본 센다이 지하철은 출발하고 멈추는 데 퍼지 제어를 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.four { display: grid; grid-template-columns: minmax(0, 1fr) 236px; grid-template-areas: 'words rules' 'speed fans'; gap: 34px 28px; }
	.words { grid-area: words; min-width: 0; position: relative; z-index: 1; /* 손잡이가 아래 그림의 세로선보다 위에 오게 */ } .speed { grid-area: speed; min-width: 0; }
	.fans { grid-area: fans; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-content: end; }
	.rules { grid-area: rules; display: grid; align-content: end; }
	.rules p { margin: 0 0 6px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	button { display: grid; grid-template-columns: 1fr auto; gap: 5px 8px; width: 100%; min-height: 50px; padding: 8px 0 9px; border: 0; border-top: 1px solid var(--rule); background: none; font-size: 15px; line-height: 1.4; text-align: left; color: var(--ink2); cursor: pointer; }
	button b { font-weight: 600; color: var(--ink); } button .num { font-weight: 650; color: var(--ink); } small { font-size: 14px; }
	button:hover b { text-decoration: underline; text-underline-offset: 0.2em; }
	button[aria-pressed='false'], button[aria-pressed='false'] :is(b, .num) { color: var(--ink3); }
	button[aria-pressed='false'] b { text-decoration: line-through; }
	button > i { grid-column: 1 / -1; height: 6px; background: var(--rule); }
	button > i > i { display: block; height: 100%; background: var(--k); }
	.fill { fill: var(--k); opacity: 0.1; } .level { fill: var(--k); opacity: 0.42; } .edge { fill: none; stroke: var(--k); stroke-width: 2; }
	.mute { opacity: 0.3; }
	.word { font-size: 15px; font-weight: 600; fill: var(--ink); }
	.deg { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; font-variant-numeric: tabular-nums; }
	.base { stroke: var(--rule2); }
	.set, .read { stroke-width: 1.5; pointer-events: none; } .set { stroke: var(--hand); } .read { stroke: var(--ink); }
	.dot { stroke: var(--paper); stroke-width: 2; }
	.temp { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; font-variant-numeric: tabular-nums; pointer-events: none; }
	.cut { fill: none; stroke: var(--ink3); stroke-width: 2; } .soft { fill: none; stroke: var(--model); stroke-width: 2.5; stroke-linejoin: round; }
	.keep { white-space: nowrap; }
	.cap { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	.survey { margin: 0 0 12px; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 760px) {
		.four { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'words' 'speed' 'fans' 'rules'; gap: 34px 0; }
		.fans { max-width: 300px; margin: -18px auto 0; width: 100%; } .rules { margin-top: -16px; }
	}
</style>
