<script lang="ts">
	import { Sim, Choice, Slider, Chart, Formula, M, Matrix, tex, itex, argmax, fmt, josa, pct } from '#kit';
	import { arc, rise, strong, thick } from '../../worlds/attention/arcs';
	import { alike, ASKER, CURVE, KINDS, LEAD, MODELS, place, truth, TURN, WIDE, WORDS, type Kind, type Text } from './algo';

	const NAME: Record<Kind, string> = { none: '표시 없음', sin: '물결 더하기', rope: '화살표 돌리기' };
	let kind = $state<Kind>('sin'), text = $state<Text>('go'), at = $state.raw([3, 4, 5]), off = $state(0);
	/** 답을 읽는 낱말과 견줄 낱말. 마지막에 끈 것 */
	let mate = $state(0);
	/** 한 번이라도 옮긴 뒤에만 낱말이 미끄러진다. 쪽을 열 때 폭이 정해지면서 움직이지 않게 */
	let moved = $state(false);
	const words = $derived(WORDS[text]), asker = $derived(ASKER[text]), pos = $derived(at.map((a) => a + off));
	const outs = $derived(Object.fromEntries(KINDS.map((k) => [k, MODELS[k].read(words, pos)])) as Record<Kind, ReturnType<(typeof MODELS)['none']['read']>>);
	const look = $derived(outs[kind].ratio[LEAD[kind][text]][asker]), right = $derived(truth(text, at));
	const line = $derived(words.map((w, i) => ({ w, a: at[i] })).sort((a, b) => a.a - b.a).map((q) => q.w).join(' '));
	const [pa, pm] = $derived([pos[asker], pos[mate]]), far = $derived(Math.abs(pa - pm)), out = $derived(Math.max(...pos) >= WIDE);

	/* ---- 그림의 치수 ---- */
	let wide = $state(829), box = $state<HTMLElement>();
	const W = $derived(Math.max(300, wide || 0));
	const small = $derived(W < 560), L = $derived(small ? 0 : 92), cw = $derived((W - L) / WIDE), x = $derived((s: number) => L + (s + 0.5) * cw);
	const H = $derived(small ? 60 : 78), TY = $derived(H + 18), TH = $derived(small ? 36 : 40), RY = $derived(TY + TH + 24), RH = $derived(small ? 44 : 41), head = $derived(small ? 12 : 0), half = $derived((RH - head) / 2), low = $derived(RY + 4 * RH);
	const slots = Array.from({ length: WIDE }, (_, i) => i), rows = [0, 1, 2, 3];
	const mid = (r: number) => RY + r * RH + head + half;
	const wave = (r: number, f: (a: number) => number) => { let d = ''; for (let k = 0; k <= 96; k++) { const s = -0.5 + k / 8; d += `${k ? 'L' : 'M'}${x(s).toFixed(1)},${(mid(r) - f(((off + s) * TURN[r] * Math.PI) / 180) * (half - 5)).toFixed(1)}`; } return d; };
	/** 위를 보다가 시계 방향으로 deg 만큼 돈 화살표 */
	function hand(cx: number, cy: number, deg: number, len: number, tip = 5) { const a = (deg * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), X = cx + dx * len, Y = cy + dy * len; return `M${cx},${cy}L${X},${Y}M${X - dx * tip - dy * tip * 0.6},${Y - dy * tip + dx * tip * 0.6}L${X},${Y}L${X - dx * tip + dy * tip * 0.6},${Y - dy * tip - dx * tip * 0.6}`; }
	const wedge = (cx: number, cy: number, a: number, b: number, R: number) => { const p = (d: number) => [cx + R * Math.sin((d * Math.PI) / 180), cy - R * Math.cos((d * Math.PI) / 180)], turn = (((b - a) % 360) + 360) % 360, [u, v] = p(a), [s, t] = p(b); return `M${cx},${cy}L${u},${v}A${R},${R} 0 ${turn > 180 ? 1 : 0} 1 ${s},${t}Z`; };

	/* ---- 끌기 ---- */
	let held = $state<{ i: number; from: number[] } | null>(null);
	function move(i: number, from: readonly number[], slot: number) { const next = place(text, from, i, slot); if (next.some((v, j) => v !== at[j])) { at = next; moved = true; } if (i !== asker) mate = i; }
	function drag(e: PointerEvent) { if (held && box) move(held.i, held.from, Math.round((e.clientX - box.getBoundingClientRect().left - L) / cw - 0.5)); }
	function keys(e: KeyboardEvent, i: number) { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); let s = at[i] + d; if (text === 'minus' && i !== 1 && s === at[1]) s += d; if (s >= 0 && s < WIDE) move(i, at, s); }

	function set(o: { kind: Kind; text?: Text; at: number[]; off?: number }) { kind = o.kind; text = o.text ?? 'go'; at = o.at; off = o.off ?? 0; mate = 0; moved = true; }

	/* ---- 답 ---- */
	interface Said { text: string; p: number; half: boolean; bad: boolean }
	const yes = (p: number, ok: boolean, y: string, n: string): Said => { const half = Math.abs(p - 0.5) < 0.08; return { text: half ? '반반' : p > 0.5 ? y : n, p: Math.max(p, 1 - p), half, bad: !half && p > 0.5 !== ok }; };
	const said = $derived(Object.fromEntries(KINDS.map((k) => {
		const o = outs[k]; if (text === 'go') return [k, [yes(o.did[1], right.eat, '먹었다', '안 먹었다'), yes(o.did[2], right.go, '갔다', '안 갔다')]];
		const d = o.diff[1], t = argmax(d), half = Math.min(d[12], d[6]) > 0.4; return [k, [{ text: half ? '3과 −3 반반' : fmt(t - 9, 0), p: d[t], half, bad: !half && t - 9 !== right.diff }]];
	})) as Record<Kind, Said[]>);
	const heads = $derived(text === 'go' ? ['먹었나', '갔나'] : ['답']);
	const nos = $derived(slots.map((s) => String(off + s)));
	const grid = $derived(slots.map((r) => slots.map((c) => (kind === 'none' ? 1 : alike(r, c)))));
	const goes = (k: Kind) => CURVE[k].map(([a], i) => [i, a * 100] as [number, number]);
	const J = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
</script>

<Sim
	legend={[{ tone: 'hand', text: '끌어 옮길 낱말', mark: 'ring' }, ...(kind === 'sin' ? [{ tone: 'model' as const, text: '사인 물결', mark: 'line' as const }, { tone: 'model' as const, text: '코사인 물결', mark: 'dash' as const }, { tone: 'err' as const, text: '무늬가 반대인 자리', mark: 'square' as const }] : kind === 'rope' ? [{ tone: 'model' as const, text: '자리 번호만큼 돈 화살표', mark: 'line' as const }] : []), { tone: 'model', text: '본 비율 (굵을수록 많이 봄)', mark: 'area' }]}
	predict={{
		ask: '순서를 모르는 모델에게 문장을 두 개씩 보여 줍니다. 둘을 구별하지 못해서 뜻을 틀리는 쪽은 어느 것일까요?',
		options: ['‘철수가 영희를 도왔다’와 ‘영희를 철수가 도왔다’', '‘안 먹고 갔다’와 ‘먹고 안 갔다’', '두 쌍 모두'],
		answer: 1,
		because: '첫 쌍은 ‘가’와 ‘를’이 누가 누구를 도왔는지 알려 주어, 순서가 바뀌어도 뜻이 같습니다. 구별하지 못해도 틀리지 않습니다. 둘째 쌍은 글자가 모두 같고 ‘안’의 자리만 달라서, 순서를 모르면 뜻을 알 수 없습니다.',
		check: '‘안’을 끌어 ‘먹고’ 뒤로 옮기면서, 표 첫 줄 ‘표시 없음’의 답을 보세요.'
	}}
	tries={[
		{ title: '‘안’을 ‘먹고’ 뒤로 옮기기', look: '뜻이 뒤집혔는데 ‘표시 없음’의 답은 그대로 반반입니다. 낱말을 더 옮겨도 54%와 46%는 바뀌지 않습니다. 자리를 아는 두 모델은 답을 고쳤습니다.', run: () => set({ kind: 'none', at: [4, 3, 5] }) },
		{ title: '‘2 빼기 5’로 바꾸기', look: '자리를 모르면 3인지 −3인지 고르지 못합니다. 물결을 더하면 ‘빼기’ 앞에 있는 수가 어느 쪽인지 알아봅니다.', run: () => set({ kind: 'sin', text: 'minus', at: [5, 4, 3] }) },
		{ title: '문장을 통째로 10칸 뒤로 옮기기', look: '배울 때는 11번 자리까지만 보았습니다. 12번부터는 처음 보는 무늬라서 ‘물결 더하기’가 틀립니다. ‘화살표 돌리기’는 화살표 사이의 각도가 그대로라 답도 그대로입니다.', run: () => set({ kind: 'rope', at: [3, 4, 5], off: 10 }) }
	]}
	change={{ from: 'self-attention', text: '낱말이 몇 번째 자리에 있는지를 숫자로 함께 넣습니다.' }}
	data="문장 138개 (직접 만듦, CC0)"
	pre="세 모델의 가중치, 그래프와 글에 적은 정답률"
>
	{#snippet intro()}
		<p>셀프 어텐션은 모든 낱말을 한꺼번에 봅니다. 빠르지만, 어느 낱말이 먼저 왔는지는 계산 어디에도 없습니다. 그래서 낱말마다 몇 번째 자리에 있는지 숫자로 알려 줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap">‘{line}’<small>낱말을 끌어 자리를 옮겨 보세요. 호는 ‘{words[asker]}’{J(words[asker], '이')} 본 비율입니다</small></p>
		<div class="track" bind:clientWidth={wide} bind:this={box} style:height="{low + 2}px">
			<svg width={W} height={low + 2} role="img" aria-label="낱말이 놓인 자리와, 자리마다 다른 {kind === 'rope' ? '화살표' : '물결'}">
				{#each words as w, i (w)}<path class="arc" d={arc(x(at[asker]), x(at[i]), TY, H, small ? W : 620)} style:stroke-width={thick(look[i], small ? 9 : 12)} style:opacity={strong(look[i])} />{/each}
				{#each words as w, i (w)}{#if look[i] >= 0.1}<text class="tag" x={(x(at[asker]) + x(at[i])) / 2} y={TY - (i === asker ? H * 0.34 : rise(x(at[i]) - x(at[asker]), H, small ? W : 620)) - thick(look[i], small ? 9 : 12) / 2 - 4}>{pct(look[i])}</text>{/if}{/each}
				{#each slots as s (s)}<rect class="slot" x={x(s) - cw / 2 + 1.5} y={TY} width={cw - 3} height={TH} rx="2" /><text class={['no', { on: at.includes(s) }]} x={x(s)} y={TY + TH + 15}>{off + s}</text>{/each}
				{#each words as w, i (w)}<rect class="col" x={x(at[i]) - cw / 2 + 1.5} y={RY} width={cw - 3} height={RH * 4} />{/each}
				{#each rows as r (r)}
					<line class="base" x1={L} x2={W} y1={RY + r * RH} y2={RY + r * RH} />
					{#if kind === 'none'}
						<line class="flat" x1={L} x2={W} y1={mid(r)} y2={mid(r)} />{#each words as w, i (w)}<circle class="dot" cx={x(at[i])} cy={mid(r)} r="4" />{/each}
					{:else if kind === 'sin'}
						<path class="wave cos" d={wave(r, Math.cos)} /><path class="wave" d={wave(r, Math.sin)} />
						{#each words as w, i (w)}{const a = $derived((pos[i] * TURN[r] * Math.PI) / 180)}<circle class="dot hollow" cx={x(at[i])} cy={mid(r) - Math.cos(a) * (half - 5)} r="4" /><circle class="dot" cx={x(at[i])} cy={mid(r) - Math.sin(a) * (half - 5)} r="4.5" />{/each}
					{:else}
						{#each slots as s (s)}{const own = $derived(at.includes(s))}{#if own}<circle class="rim" cx={x(s)} cy={mid(r)} r={half - 3} />{/if}<path class={['hand', { own }]} d={hand(x(s), mid(r), (off + s) * TURN[r], half - (own ? 4 : 7), own ? 6 : 4)} />{/each}
					{/if}
					{#if kind !== 'none'}<text class="lab" x={small ? 1 : 0} y={small ? RY + r * RH + 12 : mid(r) + 4}>{kind === 'sin' ? `${360 / TURN[r]}칸마다 반복` : `한 칸에 ${TURN[r]}°`}</text>{/if}
				{/each}
				{#if kind === 'none'}<text class="none" x={(L + W) / 2} y={mid(1.5) + 5}>어느 자리나 똑같아서 낱말의 숫자에 보탤 것이 없습니다</text>{/if}
			</svg>
			{#each words as w, i (w)}
				<div class={['tile', { ask: i === asker, held: held?.i === i, moved }]} role="slider" tabindex="0" aria-label="‘{w}’의 자리" aria-valuemin={off} aria-valuemax={off + WIDE - 1} aria-valuenow={pos[i]} aria-valuetext="{pos[i]}번 자리" style:left="{x(at[i]) - cw / 2 + 1.5}px" style:width="{cw - 3}px" style:top="{TY}px" style:height="{TH}px"
					onpointerdown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus(); held = { i, from: at }; if (i !== asker) mate = i; }} onpointermove={drag} onpointerup={() => (held = null)} onpointercancel={() => (held = null)} onkeydown={(e) => keys(e, i)}>{w}</div>
			{/each}
		</div>

		<div class="two">
			<table class="said">
				<caption>세 모델이 읽은 뜻 <small>막대는 그 답에 준 확률</small></caption>
				<thead><tr><th scope="col">자리를 알리는 법</th>{#each heads as h (h)}<th scope="col">{h}</th>{/each}</tr></thead>
				<tbody>{#each KINDS as k (k)}<tr class={{ on: k === kind }}><th scope="row">{NAME[k]}</th>{#each said[k] as s, i (i)}<td><span class="lane"><i style:width="{(s.p * 100).toFixed(1)}%"></i></span><span class={{ half: s.half }}>{s.text}</span>{#if s.bad}<em>틀림</em>{/if}</td>{/each}</tr>{/each}</tbody>
			</table>
			<div class="pair">
				{#if kind === 'rope'}
					<p>‘{words[mate]}’{J(words[mate], '과')} ‘{words[asker]}’의 화살표를 겹치면<small>{far}칸 떨어진 만큼 벌어집니다</small></p>
					<div class="dials">{#each rows as r (r)}{const [a, b] = $derived([Math.min(pa, pm) * TURN[r], Math.max(pa, pm) * TURN[r]])}
						<svg viewBox="0 0 74 92" role="img" aria-label="{r + 1}째 화살표 사이 각도 {far * TURN[r]}도"><circle class="rim" cx="37" cy="37" r="33" /><path class="wedge" d={(far * TURN[r]) % 360 ? wedge(37, 37, a, b, 33) : ''} /><path class="hand own" d={hand(37, 37, a, 31, 7)} /><path class="hand own late" d={hand(37, 37, b, 31, 7)} /><text x="37" y="88">{fmt(far * TURN[r], far * TURN[r] % 1 ? 1 : 0)}°</text></svg>{/each}</div>
				{:else}
					<p>자리끼리 닮은 정도<small>{kind === 'none' ? '모든 자리가 똑같습니다' : `‘${words[mate]}’ 자리와 ‘${words[asker]}’ 자리는 ${fmt(alike(pa, pm), 2)}`}</small></p>
					<div class="mat"><Matrix data={grid} label="자리 {off}번부터 {off + WIDE - 1}번까지 서로 닮은 정도" rows={nos} cols={nos} mode="div" max={1} digits={false} size={16} rowTitle="자리" mark={kind === 'none' ? undefined : { r: at[mate], c: at[asker] }} /></div>
				{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Choice label="자리를 알리는 법" bind:value={kind} options={KINDS.map((k) => ({ value: k, label: NAME[k] }))} />
		<Slider label="문장 앞의 빈자리" bind:value={off} min={0} max={40} step={1} f={(v) => v + '칸'} />
		<Choice label="문장" bind:value={text} options={[{ value: 'go', label: '안 먹고 갔다' }, { value: 'minus', label: '5 빼기 2' }]} onchange={(t) => set({ kind, text: t, at: [3, 4, 5], off })} />
	{/snippet}

	{#snippet now()}
		{#if kind === 'none'}
			<p>‘{line}’의 차례로 놓았습니다. 그래도 ‘표시 없음’의 답은 낱말을 어디로 옮기든 소수점 아래까지 똑같습니다. 어떤 낱말이 모였는지만 알기 때문입니다.</p>
		{:else if kind === 'sin'}
			<p>‘{words[mate]}’{J(words[mate], '은')} {pm}번, ‘{words[asker]}’{J(words[asker], '은')} {pa}번 자리입니다. 그 자리의 물결 높이 여덟 개를 읽어 낱말의 숫자에 더합니다.</p>
			{#if out}<p>배울 때는 0번부터 11번 자리까지만 보았습니다. 더해 본 적 없는 무늬라서 {said.sin.some((s) => s.bad || s.half) ? '틀렸습니다' : '답이 흔들릴 수 있습니다'}.</p>{/if}
		{:else}
			<p>‘{words[mate]}’{J(words[mate], '과')} ‘{words[asker]}’{J(words[asker], '은')} {far}칸 떨어져 있어, 첫째 화살표가 <b class="num">{far * 60}°</b>{far >= 6 ? `, 곧 한 바퀴 돌고 ${far * 60 - 360}°만큼` : ''} 벌어졌습니다. {off ? `자리 번호가 ${off}씩 커졌어도 이 각도는 그대로입니다.` : '문장을 통째로 옮겨도 이 각도는 바뀌지 않습니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>어텐션의 점수는 두 낱말의 숫자만으로 정해집니다. 같은 낱말이 모이면 순서가 달라도 계산이 같습니다. 그래서 <b>물결 더하기</b>는 자리마다 다른 무늬를 만들어 낱말의 숫자에 더합니다. 빠르기가 다른 물결 네 벌의 높이를 그 자리에서 읽은 것입니다. 빠른 물결은 옆자리를, 느린 물결은 먼 자리를 구별해 줍니다.</p>
		<p><b>화살표 돌리기</b>(RoPE)는 아무것도 더하지 않습니다. 셀프 어텐션에서 만든 물음과 이름표의 숫자를 두 개씩 짝지어 화살표로 보고, 자리 번호만큼 돌립니다. 점수는 두 화살표의 길이와 그 사이의 각도로 정해집니다. 그래서 몇 번 자리인지는 사라지고, 어느 쪽으로 몇 칸 떨어졌는지만 남습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\bigl(\sin(\live{p}{0}\times60^\circ),\ \cos(\live{p}{0}\times60^\circ)\bigr)=\bigl(\model{\live{s}{0}},\ \model{\live{c}{0}}\bigr)`} live={{ p: pa, s: fmt(Math.sin((pa * Math.PI) / 3), 2), c: fmt(Math.cos((pa * Math.PI) / 3), 2) }} say="자리 번호에 60도를 곱한 각도의 사인과 코사인">
			지금 ‘{words[asker]}’{J(words[asker], '이')} 놓인 {pa}번 자리에서 가장 빠른 물결을 읽은 값입니다. 30°, 15°, 7.5°로도 똑같이 읽어 숫자 여덟 개를 만듭니다.
		</Formula>
		<Formula html={tex`q'\cdot k'=\sum_r \lVert q_r\rVert\,\lVert k_r\rVert\cos\bigl(\phi_r+(\hand{i}-\hand{j})\,\omega_r\bigr)`} say="돌린 물음과 이름표의 곱은 짝마다 두 길이의 곱에, 처음 각도 파이에 거리 곱하기 빠르기를 더한 것의 코사인을 곱해 모두 더한 값">
			RoPE의 점수(칸 수의 제곱근으로 나누기 전)입니다. <M t={itex`q'`} />과 <M t={itex`k'`} />은 돌린 뒤의 물음과 이름표이고, r은 네 벌의 번호입니다. <M t={itex`\lVert q_r\rVert`} />은 화살표의 길이, <M t={itex`\phi_r`} />은 돌리기 전 두 화살표 사이의 각도, <M t={itex`\omega_r`} />은 한 칸에 도는 각도입니다. 자리 <span class="k-hand">i</span>와 <span class="k-hand">j</span>는 둘의 차이로만 들어갑니다. 지금은 {pa} − {pm} = {fmt(pa - pm, 0)}입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="문장 앞에 빈자리를 붙였을 때 뜻을 맞힌 비율" height={250} x={[0, 40]} y={[0, 100]} xlabel="문장 앞의 빈자리" ylabel="뜻을 맞힌 비율" fx={(v) => `${Math.round(v)}칸`} fy={(v) => `${v}%`} series={[{ name: '화살표 돌리기', data: goes('rope'), tone: 'model' }, { name: '물결 더하기', data: goes('sin'), tone: 'c3' }, { name: '표시 없음', data: goes('none'), tone: 'ink3', dash: true }]} vline={off ? { at: off, text: `지금 ${off}칸` } : undefined} />
		<p class="more">‘안 먹고 갔다’ 꼴의 문장 48개에서 ‘먹었나’와 ‘갔나’를 둘 다 맞힌 비율입니다. 24칸 언저리에서 ‘물결 더하기’가 다시 오르는 것은 물결 네 벌 가운데 세 벌이 24칸마다 제자리로 돌아오기 때문입니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>화살표 돌리기도 낱말 사이가 배운 것의 세 배로 멀어지면 ‘안 먹고 갔다’ 같은 문장을 59%만 맞힙니다. 여기 모델은 낱말 22개와 자리 12칸만 배운 한 층짜리이고, 그림의 호는 머리 둘 가운데 순서에 따라 더 크게 바뀌는 쪽입니다. 물결 네 벌은 48칸이면 모두 제자리로 돌아오는데, 원래 논문의 가장 느린 물결은 한 바퀴에 약 6만 칸이 걸립니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 트랜스포머 논문에 사인파로 낱말의 위치를 알려 주는 방법이 함께 실렸습니다. 논문은 이 방법을 노엄 셰이저가 제안했다고 적었습니다. 2021년에는 수젠린과 동료들이 낱말 사이의 상대적인 위치까지 담으려고 회전 방식인 RoPE를 냈습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0; font-size: 16px; font-weight: 650; line-height: 1.5; }
	.cap small, .pair small, caption small { font-size: 13.5px; font-weight: 400; color: var(--ink2); }
	.track { position: relative; }
	.track > svg { position: absolute; inset: 0 auto auto 0; overflow: visible; }
	text { font-size: 13px; fill: var(--ink2); }
	.arc { fill: none; stroke: var(--model); transition: stroke-width 0.35s, opacity 0.35s; }
	.tag { font-size: 14px; font-weight: 650; text-anchor: middle; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; }
	.slot { fill: var(--paper2); }
	.no { text-anchor: middle; font-variant-numeric: tabular-nums; }
	.no.on { fill: var(--ink); font-weight: 700; }
	.col { fill: var(--hand-wash); opacity: 0.75; }
	.base { stroke: var(--rule); }
	.flat { stroke: var(--ink3); stroke-width: 1.5; }
	.wave { fill: none; stroke: var(--model); stroke-width: 2; }
	.cos { stroke-dasharray: 5 4; stroke-width: 1.5; }
	.dot { fill: var(--model); stroke: var(--paper); stroke-width: 1.5; }
	.hollow { fill: var(--paper); stroke: var(--model); stroke-width: 2; }
	.rim { fill: var(--paper); stroke: var(--rule2); }
	.hand { fill: none; stroke: var(--ink3); stroke-width: 1.2; opacity: 0.55; stroke-linecap: round; stroke-linejoin: round; }
	.own { stroke: var(--model); stroke-width: 2.6; opacity: 1; }
	.lab { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.none { text-anchor: middle; font-size: 15px; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 8px; stroke-linejoin: round; }
	.tile { position: absolute; display: flex; align-items: center; justify-content: center; border: 1.5px solid var(--hand); border-radius: 3px; background: var(--paper); font-size: 19px; font-weight: 600; white-space: nowrap; cursor: grab; touch-action: pan-y; user-select: none; }
	.moved { transition: left 0.16s; }
	.tile:hover, .held { background: var(--hand-wash); }
	.held { cursor: grabbing; }
	.ask { outline: 2px solid var(--hand); outline-offset: 0; }
	.tile:focus-visible { outline: 3px solid var(--hand); outline-offset: 1px; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 10px 34px; margin-top: 7px; align-items: start; }
	.said { border-collapse: collapse; width: 100%; font-size: 15px; line-height: 1.3; }
	.said caption, .pair p { margin: 0 0 4px; font-size: 15px; font-weight: 600; text-align: left; line-height: 1.5; display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; }
	.said caption { display: table-caption; }
	.said th { font-weight: 500; text-align: left; padding: 4px 8px 4px 0; white-space: nowrap; }
	.said thead th { font-size: 13.5px; color: var(--ink2); }
	.said tbody tr { border-top: 1px solid var(--rule); height: 40px; }
	.said td { padding: 4px 6px 4px 0; white-space: nowrap; }
	.said .on th { font-weight: 700; color: var(--hand-ink); }
	.lane { display: inline-block; width: 46px; height: 12px; margin-right: 7px; vertical-align: -1px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.35s; }
	.half { color: var(--ink2); }
	em { font-style: normal; font-size: 13.5px; font-weight: 650; color: var(--err-ink); margin-left: 6px; }
	.dials { display: grid; grid-template-columns: repeat(4, minmax(0, 76px)); gap: 8px; margin-top: 8px; }
	.dials text { text-anchor: middle; font-size: 15px; font-weight: 650; fill: var(--ink); }
	.wedge { fill: var(--model); opacity: 0.18; }
	.late { stroke: var(--ink); }
	.more { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.mat :global(th) { padding: 0; font-size: 13px; line-height: 15px; }
	.mat :global(tbody th) { padding-right: 4px; }
	@media (max-width: 720px) {
		.two { grid-template-columns: minmax(0, 1fr); }
		.tile { font-size: 13px; letter-spacing: -0.04em; }
		.track text { font-size: 11.5px; }
		.track .tag { font-size: 12.5px; }
		.track .none { font-size: 13px; }
		.lane { width: 30px; }
	}
	@media (max-width: 345px) { .said { font-size: 13.5px; } .said thead th { font-size: 12.5px; } .said th { padding-right: 5px; } .said td { padding-right: 3px; } }
</style>
