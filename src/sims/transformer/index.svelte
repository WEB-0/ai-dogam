<script lang="ts">
	import { Sim, Bars, Btn, Choice, Formula, M, Player, Runner, tex, itex, clamp, fmt, josa, pct } from '#kit';
	import { arc, rise, strong, thick } from '../../worlds/attention/arcs';
	import Mini from '../../worlds/attention/Mini.svelte';
	import { loadGpt, STORY_SOURCE, tokenize, type Gpt } from '../../worlds/story/model';
	import { full, guess, HEADS, heads, ids, LAYERS, LEVELS, look, PARTS, text, WHAT, WHO, without, type Parts, type Tale } from './algo';

	const TOP = LEVELS - 1, ALL = Array.from({ length: LAYERS * HEADS }, (_, i) => [Math.floor(i / HEADS), i % HEADS] as [number, number]);
	let gpt = $state.raw<Gpt | null>(null), lost = $state(false);
	$effect(() => { loadGpt().then((g) => (gpt = g), () => (lost = true)); });
	let tale = $state<Tale>('night'), who = $state(WHO[0]), what = $state(WHAT.night[0]), parts = $state.raw<Parts>(full()), pick = $state(-1), level = $state(TOP), near = $state<{ l: number; h: number } | null>(null);

	/* ---- 문장: 낱말마다 조각 하나나 둘. 맨 앞은 <시작> ---- */
	const words = $derived.by(() => {
		const out: { text: string; pieces: string[]; first: number }[] = [{ text: '시작', pieces: ['시작'], first: 0 }];
		tokenize(text(tale, who, what)).forEach((t, i) => { if (t.glue) { const w = out[out.length - 1]; w.text += t.text; w.pieces.push(t.text); } else out.push({ text: t.text, pieces: [t.text], first: i + 1 }); });
		return out;
	});
	const chosen = $derived(pick < 0 ? words.length - 1 : pick), here = $derived(words[chosen]), at = $derived(here.first + here.pieces.length - 1);
	const names = $derived(words.flatMap((w) => w.pieces));
	const view = $derived(gpt ? look(gpt, ids(tale, who, what), parts) : null);
	const reads = $derived(gpt && view ? Array.from({ length: LEVELS }, (_, k) => guess(gpt!, view, k, at)) : null);
	const usual = $derived(gpt ? guess(gpt, look(gpt, ids(tale, who, what), full()), TOP, at, 1)[0] : null);
	const cutHeads = $derived(heads(parts)), cutCalc = $derived(parts.calc.flatMap((v, l) => (v ? [] : [l]))), cuts = $derived(cutHeads.length + cutCalc.length);
	const say = (t: string) => (t === '<끝>' ? '이야기 끝' : t), name = (t: string) => (t === '.' ? '마침표' : say(t));

	/* ---- 한 걸음씩 ---- */
	let fresh = true;
	const run = new Runner({ step: () => { level = fresh ? 0 : level + 1; fresh = false; return level < TOP; }, reset: () => { level = TOP; fresh = true; }, rate: 0.7 });
	function go(v: number) { const to = clamp(Math.round(v), 0, TOP); if (to === level && run.count === 0) return; run.reset(); level = to; fresh = to === TOP; }
	const flip = (l: number, h: number) => (parts = { ...parts, head: parts.head.map((r, a) => r.map((v, b) => (a === l && b === h ? !v : v))) });
	const flipCalc = (l: number) => (parts = { ...parts, calc: parts.calc.map((v, a) => (a === l ? !v : v)) });
	function set(o: { tale?: Tale; who?: string; what?: string; parts?: Parts }) { tale = o.tale ?? 'night'; who = o.who ?? WHO[0]; what = o.what ?? WHAT[tale][0]; parts = o.parts ?? full(); pick = -1; run.reset(); }

	/* ---- 그림의 치수 ---- */
	let wide = $state(829), box = $state<HTMLElement>();
	const W = $derived(Math.max(300, wide || 0)), small = $derived(W < 760), X0 = $derived(small ? 0 : 150), X1 = $derived(small ? W : W - 216);
	const A = $derived(small ? 136 : 98), C = $derived(small ? 42 : 46), GAP = 9, TALL = $derived(small ? 46 : 62);
	/** 높이 k 의 줄이 시작하는 y (위에서부터 3층 계산, 3층 어텐션, 2층 계산, …) */
	const top = $derived((k: number) => { const l = Math.ceil(k / 2), above = LAYERS - l; return GAP + above * (A + C + GAP) + (k % 2 ? C : 0); });
	const base = $derived(GAP + LAYERS * (A + C + GAP)), end = $derived(base + 84), dot = $derived((l: number) => top(2 * l + 1) + A - 11);
	const stop = $derived((k: number) => (k === 0 ? base - 1 : k % 2 ? top(k) : top(k) - GAP / 2));
	const lay = $derived.by(() => {
		const em = (s: string) => [...s].reduce((a, c) => a + (c === '.' ? 0.3 : 0.88), 0), pad = small ? 3 : 7, tail = small ? 30 : 42, least = small ? 26 : 30, room = X1 - X0 - tail;
		let fs = small ? 17 : 19; const need = () => words.reduce((s, w) => s + Math.max(least, em(w.text) * fs + 2 * pad), 0) + (words.length - 1) * (small ? 3 : 6);
		while (fs > 11 && need() > room) fs -= 0.25;
		const gap = Math.min(small && W < 480 ? 9 : small ? 40 : 16, (small ? 3 : 6) + (room - need()) / (words.length - 1)), box: { x: number; w: number }[] = [], mid: number[] = [];
		let x = X0 + (small ? 1 : 4);
		for (const w of words) { const wide = Math.max(least, em(w.text) * fs + 2 * pad); box.push({ x, w: wide }); let p = x + (wide - em(w.text) * fs) / 2; for (const q of w.pieces) { mid.push(p + (em(q) * fs) / 2); p += em(q) * fs; } x += wide + gap; }
		return { fs, box, mid };
	});
	const cx = $derived(lay.mid[at]), span = $derived(X1 - X0), high = (h: number) => TALL * (0.64 + 0.12 * h);
	/** 층마다 가장 굵은 줄 하나에 이름을 단다 */
	const best = $derived(Array.from({ length: LAYERS }, (_, l) => { let b = { h: -1, j: 0, w: 0 }; if (view) view.attn[l].forEach((t, h) => { if (parts.head[l][h]) t[at].forEach((w, j) => { if (w > b.w) b = { h, j, w }; }); }); return b; }));

	/* ---- 높이 끌기 ---- */
	let held = $state(false);
	function drag(e: PointerEvent) { if (!held || !box) return; const y = e.clientY - box.getBoundingClientRect().top; let b = 0; for (let k = 1; k < LEVELS; k++) if (Math.abs(stop(k) - y) < Math.abs(stop(b) - y)) b = k; go(b); }
	function keys(e: KeyboardEvent) { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(level + d); } }

	const step = (k: number) => (k === 0 ? '읽기 전' : `${Math.ceil(k / 2)}층 ${k % 2 ? '어텐션' : '계산'}`);
	const J = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const l0 = $derived(Math.ceil(level / 2) - 1), now1 = $derived(reads?.[level][0]);
	/* 부품 하나를 빼고 처음부터 배운 결과: 씨앗 셋의 평균 */
	const bars = (k: 'easy' | 'story') => PARTS.map((p) => { const value = (100 * p[k].reduce((a, b) => a + b, 0)) / p[k].length; return { label: p.name, value, tone: (value < (k === 'easy' ? 90 : 75) ? 'err' : 'model') as 'err' | 'model' }; });
</script>

<Sim
	legend={[{ tone: 'hand', text: '고른 자리, 바꿔 끼울 낱말', mark: 'ring' }, { tone: 'model', text: '머리가 본 비율 (굵을수록 많이 봄)', mark: 'line' }, { tone: 'model', text: '모두 켰을 때 고르는 말', mark: 'square' }]}
	predict={{
		ask: '어텐션을 모두 끄고 자리마다 하는 계산만 남깁니다. 문장 앞의 ‘서아’를 ‘민수’로 바꾸면, 맨 끝 ‘되자’ 자리에서 고르는 다음 말은 어떻게 될까요?',
		options: ['서아에서 민수로 바뀐다', '확률이 조금 달라진다', '소수점 아래까지 똑같다'],
		answer: 2,
		because: '앞자리의 소식을 끝자리로 나르는 길은 어텐션뿐입니다. 그 길을 막으면 끝자리는 자기 낱말과 자리 번호만 압니다.',
		check: '‘어텐션 모두 끄기’를 누르고 ‘서아는’ 아래의 ‘민수는’을 눌러 보세요.'
	}}
	tries={[
		{ title: '2층 4번 머리 하나만 끄기', look: '사람 이름이 온다는 것은 아는데 누구인지를 모르게 됩니다. 앞에 나온 이름을 가져오던 머리입니다.', run: () => set({ parts: without([[1, 3]]) }) },
		{ title: '2·3층에서 2층 4번 머리만 남기기', look: '나머지 일곱 개를 껐는데도 답은 그대로 ‘서아’이고 99%입니다. 이 답에는 없어도 되는 머리들입니다.', run: () => set({ parts: without(ALL.filter(([l, h]) => l > 0 && !(l === 1 && h === 3))) }) },
		{ title: '어텐션을 모두 끄고 이름을 민수로', look: '첫째가 ‘유나’ 11%입니다. ‘서아는’을 눌러 되돌려도 숫자가 하나도 바뀌지 않습니다. 앞에 나온 이름을 알 길이 없습니다.', run: () => set({ who: WHO[1], parts: without(ALL) }) },
		{ title: '1층 계산 끄기', look: '어텐션은 모두 켜 두었는데도 답이 무너집니다. 1층이 넘긴 숫자가 달라져 위층이 엉뚱한 값을 받습니다.', run: () => set({ parts: without([], [0]) }) }
	]}
	change={{ from: 'self-attention', text: '낱말끼리 보는 계산 뒤에 자리마다 하는 계산을 붙이고, 그 둘을 층층이 쌓습니다.' }}
	data={STORY_SOURCE}
	pre="GPT의 가중치, 부품을 빼고 배운 정답률(세 번씩 평균)"
>
	{#snippet intro()}
		<p>이야기를 이어 쓰는 작은 GPT의 속입니다. 세 층을 오르는 동안 어텐션은 앞 낱말의 숫자를 가져오고, 계산은 제자리의 숫자를 고칩니다. 걸음마다 멈추고 다음 말을 짐작하게 해 보았습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="cap" style:--side={small ? 'auto' : '206px'}><p>‘{here.text.replace('.', '')}’ 다음에 올 말<small>{small ? '줄마다 거기서 멈추면 고를 말을 적었습니다. 주황 손잡이를 끌고, 머리를 눌러 꺼 보세요' : '주황 손잡이를 위아래로 끌고, 머리와 계산을 눌러 꺼 보세요'}</small></p>{#if !small}<p>여기서 멈추면</p>{/if}</div>
		<div class={['fig', { small }]} bind:clientWidth={wide} bind:this={box} style:height="{end}px">
			<svg width={W} height={end} role="img" aria-label="문장이 아래에서 위로 세 층을 지나는 그림. ‘{here.text}’ 자리가 층마다 앞의 낱말을 본다">
				{#each { length: LAYERS }, l (l)}
					<rect class="floor" x="0.5" y={top(2 * l + 2) - 0.5} width={W - 1} height={A + C + 1} rx="3" /><line class="half" x1="0" x2={W} y1={top(2 * l + 1)} y2={top(2 * l + 1)} />
				{/each}
				{#each lay.mid as x, i (i)}<line class="col" x1={x} x2={x} y1={GAP / 2} y2={base} />{/each}
				<line class="mine wait" x1={cx} x2={cx} y1={GAP / 2} y2={base} /><line class="mine" x1={cx} x2={cx} y1={stop(level)} y2={base} />
				{#each { length: LAYERS }, l (l)}
					{const on = $derived(level >= 2 * l + 1)}{const y = $derived(dot(l))}
					<g class={['arcs', { on: on && !!view }]}>
						{#each { length: HEADS }, h (h)}{#each lay.mid as x, j (j)}{const w = $derived(j <= at && parts.head[l][h] ? (view?.attn[l][h][at][j] ?? 0) : 0)}<path d={arc(cx, x, y, high(h), span)} style:stroke-width={thick(w, small ? 7 : 9)} style:opacity={w < 0.02 ? 0 : near?.l === l && near.h !== h ? 0.07 : strong(w)} />{/each}{/each}
						{#if best[l].w > 0.3 && best[l].j !== at}{const b = $derived(best[l])}{const mx = $derived((cx + lay.mid[b.j]) / 2)}<text class="tag" x={mx} y={y - rise(cx - lay.mid[b.j], high(b.h), span) - thick(b.w, small ? 7 : 9) / 2 - 4}>{b.h + 1}번 {pct(b.w)}</text>{/if}
					</g>
					{#each lay.mid as x, i (i)}<circle class="dot" cx={x} cy={y} r="2.6" />{/each}
					<g class={['plus', { on: on && parts.head[l].some(Boolean) }]}><circle cx={cx} cy={y} r="8" /><path d="M{cx - 4},{y}h8M{cx},{y - 4}v8" /></g>
					{const cy = $derived(top(2 * l + 2) + C / 2)}{const lit = $derived(level >= 2 * l + 2 && parts.calc[l])}
					{#each lay.mid as x, i (i)}{#if i !== at && !small}<rect class={['calc', { cut: !parts.calc[l] }]} x={x - 5} y={cy - 5} width="10" height="10" rx="1.5" />{/if}{/each}
					<g class={['mlp', { on: lit, cut: !parts.calc[l] }]}><path d="M{cx},{cy + 17}h{small ? 17 : 24}v-8M{cx + (small ? 17 : 24)},{cy - 9}v-5h{small ? -9 : -16}" /><rect x={cx + (small ? 7 : 12)} y={cy - 9} width={small ? 20 : 24} height="18" rx="2" /></g>
					<g class={['plus', { on: lit }]}><circle cx={cx} cy={cy - 14} r="8" /><path d="M{cx - 4},{cy - 14}h8M{cx},{cy - 18}v8" /></g>
				{/each}
			</svg>
			{#each { length: LAYERS }, l (l)}
				<div class="tools" style:top="{top(2 * l + 1)}px" role="group" aria-label="{l + 1}층 머리 켜고 끄기">
					<span class="lab">{l + 1}층 어텐션</span>
					<div class="four">{#each { length: HEADS }, h (h)}<button type="button" class={{ off: !parts.head[l][h] }} aria-pressed={parts.head[l][h]} onclick={() => flip(l, h)} onpointerenter={(e) => { if (e.pointerType === 'mouse') near = { l, h }; }} onpointerleave={() => (near = null)}><b>{h + 1}<span class="vh">번 머리, {l + 1}층</span></b><Mini n={names.length} from={at} weights={view ? view.attn[l][h][at] : names.map(() => 0)} /></button>{/each}</div>
				</div>
				<div class="tools one" style:top="{top(2 * l + 2)}px"><span class="lab">{l + 1}층 계산</span><button type="button" class={{ off: !parts.calc[l] }} aria-pressed={parts.calc[l]} onclick={() => flipCalc(l)}><span class="vh">{l + 1}층 계산 </span>{parts.calc[l] ? '켜짐' : '꺼짐'}</button></div>
			{/each}
			{#each { length: LEVELS }, k (k)}{#if k || !small}
				<div class={['read', { gone: k > level, last: k === level, line: small || k === 0, calc: k > 0 && k % 2 === 0 }]} style:top="{k === 0 ? base + 6 : small && k % 2 ? top(k) + 38 : top(k)}px" style:height="{k === 0 ? 30 : small ? (k % 2 ? 22 : C - 2) : k % 2 ? A : C}px">
					{#if reads}{#each reads[k].slice(0, small || k === 0 ? 1 : k % 2 ? 3 : 2) as g (g.id)}<p class={{ goal: g.id === usual?.id }}><span class="w">{say(g.text)}</span><span class="lane"><i style:width="{(g.p * 100).toFixed(1)}%"></i></span><span class="p">{pct(g.p)}</span></p>{/each}{:else if k === TOP}<p class="load">{lost ? '모델을 불러오지 못했습니다' : '불러오는 중'}</p>{/if}
				</div>
			{/if}			{/each}
			{#each words as w, i (i)}
				{const b = $derived(lay.box[i])}
				{#if i === 0}<span class="word start" style:left="{b.x}px" style:width="{b.w}px" style:top="{base + 4}px">시작</span>
				{:else}<button type="button" class={['word', { on: i === chosen }]} aria-pressed={i === chosen} style:left="{b.x}px" style:width="{b.w}px" style:top="{base + 4}px" style:font-size="{lay.fs}px" onclick={() => (pick = i)}>{w.text}</button>{/if}
				{#if i === 1}{const other = $derived(WHO.find((v) => v !== who)!)}<button type="button" class="swap" style:left="{b.x}px" style:width="{b.w}px" style:top="{base + 46}px" style:font-size="{lay.fs}px" onclick={() => (who = other)}>{josa(other, '은')}</button>{/if}
				{#if i === 2}{const other = $derived(WHAT[tale].find((v) => v !== what)!)}<button type="button" class="swap" style:left="{b.x}px" style:width="{b.w}px" style:top="{base + 46}px" style:font-size="{lay.fs}px" onclick={() => (what = other)}>{josa(other, '을')}</button>{/if}
			{/each}
			<div class={['knob', { held }]} role="slider" tabindex="0" aria-orientation="vertical" aria-label="어디까지 지나게 할지" aria-valuemin="0" aria-valuemax={TOP} aria-valuenow={level} aria-valuetext={level ? step(level) + '까지' : '읽기 전'} style:left="{cx - 18}px" style:top="{stop(level) - 18}px" onpointerdown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus(); held = true; }} onpointermove={drag} onpointerup={() => (held = false)} onpointercancel={() => (held = false)} onkeydown={keys}></div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="올려 보기" always />
		<Choice label="문장" bind:value={tale} options={[{ value: 'night', label: '밤이 되자' }, { value: 'home', label: '집에 와서' }]} onchange={(t) => { what = WHAT[t][0]; pick = -1; }} />
		<div class="btns"><Btn onclick={() => (parts = without(ALL, cutCalc))} disabled={cutHeads.length === ALL.length}>어텐션 모두 끄기</Btn><Btn onclick={() => (parts = full())} disabled={cuts === 0}>모두 켜기</Btn></div>
	{/snippet}

	{#snippet now()}
		{#if !view || !now1}
			<p>{lost ? '모델을 불러오지 못했습니다. 쪽을 새로 고쳐 보세요.' : '모델을 불러오고 있습니다.'}</p>
		{:else}
			{#if level === 0}
				<p>‘{names[at]}’{J(names[at], '을')} 숫자 80개로 바꾸기만 했습니다. 다른 자리의 소식이 아직 없어서, 읽으면 자기 낱말이 그대로 나옵니다.</p>
			{:else if level % 2}
				{#if best[l0].h < 0}<p>{l0 + 1}층 머리를 모두 꺼서 다른 자리에서 가져온 것이 없습니다.</p>
				{:else}<p>{l0 + 1}층 어텐션까지 지났습니다. 다른 자리의 숫자를 섞어 와 더했습니다. {best[l0].h + 1}번 머리는 ‘{names[best[l0].j]}’{J(names[best[l0].j], '을')} {pct(best[l0].w)} 봅니다.</p>{/if}
			{:else if !parts.calc[l0]}<p>{l0 + 1}층 계산을 꺼서 숫자가 고쳐지지 않고 지나갑니다.</p>
			{:else}<p>{l0 + 1}층 계산까지 지났습니다. ‘{names[at]}’ 자리의 숫자만 보고 고칠 값을 구해 더했습니다.</p>{/if}
			<p>여기서 멈추면 다음 말은 <b>{name(now1.text)}</b> <span class="num">{pct(now1.p)}</span>입니다.</p>
			{#if cuts && usual}<p>{cutHeads.length === ALL.length ? '어텐션이 모두 꺼져 있습니다. ' : `${[cutHeads.length && `머리 ${cutHeads.length}개`, cutCalc.length && `계산 ${cutCalc.length}개`].filter(Boolean).join(', ')}를 껐습니다. `}모두 켜고 끝까지 가면 {name(usual.text)} {pct(usual.p)}입니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>층 하나는 두 걸음입니다. <b>어텐션</b>은 다른 자리의 숫자를 섞어 옵니다. 다음 말을 맞히는 모델이라 앞에 나온 자리만 봅니다. <b>계산</b>은 그 자리의 숫자만 두 겹 신경망에 넣어 고칠 값을 구합니다. 두 걸음 모두 원래 숫자를 지우지 않고 그 위에 더합니다. 원래 숫자가 그대로 지나가는 길을 지름길이라고 합니다.</p>
		<p>모델은 원래 맨 위에서만 다음 말을 고릅니다. 여기서는 그 마지막 계산을 중간 숫자에도 대어 보았습니다. ‘되자’ 자리는 1층을 지나면 할아버지나 할머니처럼 사람을 떠올리고, 2층에서 앞의 이름을 가져온 뒤에야 누구인지 압니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`x'=x+\sum_{h=1}^{4}\model{\mathrm{head}_h}(x_1,\dots,x_t),\qquad x''=x'+\model{\mathrm{mlp}}(x')`} say="어텐션 뒤의 숫자는 원래 숫자에 머리 네 개가 가져온 것을 더한 것이고, 계산 뒤의 숫자는 거기에 그 자리에서 계산한 것을 더한 것">
			<M t={itex`x`} />는 한 자리의 숫자 80개, head는 머리, mlp는 계산입니다. 다른 자리 <M t={itex`x_1,\dots,x_t`} />가 들어가는 곳은 머리뿐입니다. 머리와 계산에 넣을 때마다 숫자의 크기를 고르게 맞추지만 식에서는 뺐습니다.
		</Formula>
		<Formula html={tex`\max\ \mathrm{softmax}\bigl(W\,\mathrm{LN}(\model{x})\bigr)=\model{\live{p}{0}}`} live={{ p: now1 ? fmt(now1.p, 3) : '…' }} say="그 자리의 숫자를 고르게 맞추고 낱말마다의 점수로 바꾼 뒤 비율로 만들어 가장 큰 값">
			{step(level)}{level ? '까지 지난' : '의'} 숫자를 다음 말의 확률로 읽은 값입니다. 1등은 {now1 ? name(now1.text) : '…'}입니다. LN은 숫자의 크기를 고르게 맞추는 정규화이고, <M t={itex`W`} />는 낱말마다 점수를 매기는 표입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div class="parts">
			<p>부품 하나를 빼고 처음부터 배우면</p>
			<p class="q">쉬운 문제: 수 8개를 거꾸로 쓰기, 2층</p>
			<Bars label="쉬운 문제에서 부품을 빼고 배운 정답률" items={bars('easy')} max={100} f={(v) => fmt(v, 0) + '%'} labelWidth="6em" />
			<p class="q">어려운 문제: 이야기 이어 쓰기, 6층</p>
			<Bars label="어려운 문제에서 부품을 빼고 배운 정답률" items={bars('story')} max={100} f={(v) => fmt(v, 1) + '%'} labelWidth="6em" />
			<p class="s">쉬운 문제만 보면 어텐션 말고는 필요 없는 부품 같습니다. 층을 깊게 쌓고 어려운 문제를 주면 지름길과 정규화(숫자의 크기를 고르게 맞추는 일)를 뺀 모델이 크게 떨어집니다. 계산을 뺀 모델도 세 번 모두 1%포인트 넘게 낮았습니다. 막대는 세 번씩 배워 새 문제를 맞힌 비율의 평균입니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>이 GPT는 좁은 이야기 세계만 배워서, 원리는 같아도 아는 것은 큰 언어 모델과 견줄 수 없습니다. 중간에서 읽은 짐작은 맨 위의 계산을 빌려 본 것이라, 모델이 그 층에서 실제로 고른 말은 아닙니다. 굵은 줄이 늘 답의 까닭인 것도 아니어서, ‘밤’을 72% 보는 1층 1번 머리를 꺼도 답은 바뀌지 않습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 바스와니와 동료들이 발표했습니다. 순환 신경망은 앞에서부터 차례대로 계산해야 해서 한꺼번에 처리하기 어려웠습니다. 이들은 순환과 합성곱을 빼고 어텐션만으로 번역 모델을 만들었습니다. 그 모델은 원문을 읽는 쪽과 옮겨 쓰는 쪽으로 나뉘어 있었고, GPT는 쓰는 쪽만 남긴 것입니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: grid; grid-template-columns: minmax(0, 1fr) var(--side); align-items: baseline; }
	.cap p { margin: 0 0 2px; font-size: 16px; font-weight: 650; line-height: 1.5; display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; }
	.cap p + p { font-size: 14px; }
	small { font-size: 13.5px; font-weight: 400; color: var(--ink2); }
	.fig { position: relative; }
	svg { position: absolute; inset: 0 auto auto 0; overflow: visible; }
	.floor { fill: var(--paper2); stroke: var(--rule); }
	.half { stroke: var(--rule); }
	.col { stroke: var(--rule2); stroke-width: 1; }
	.mine { stroke: var(--hand); stroke-width: 4; transition: y1 0.3s; }
	.wait { stroke: var(--rule2); stroke-width: 2; }
	.arcs { opacity: 0; transition: opacity 0.35s; }
	.arcs.on { opacity: 1; }
	.arcs path { fill: none; stroke: var(--model); transition: stroke-width 0.35s, opacity 0.35s; }
	.tag { font-size: 13.5px; font-weight: 650; text-anchor: middle; fill: var(--ink); paint-order: stroke; stroke: var(--paper2); stroke-width: 5px; stroke-linejoin: round; }
	.dot { fill: var(--ink3); }
	.calc { fill: var(--paper); stroke: var(--rule2); }
	.plus circle { fill: var(--paper); stroke: var(--rule2); stroke-width: 1.5; }
	.plus path { stroke: var(--ink3); stroke-width: 1.8; }
	.plus.on circle { fill: var(--model); stroke: var(--model); }
	.plus.on path { stroke: var(--paper); }
	.mlp path { fill: none; stroke: var(--rule2); stroke-width: 2; }
	.mlp rect { fill: var(--paper); stroke: var(--rule2); stroke-width: 1.5; }
	.mlp.on path { stroke: var(--model); }
	.mlp.on rect { fill: var(--model); stroke: var(--model); }
	.cut { opacity: 0.35; }
	.tools { position: absolute; left: 8px; width: 136px; }
	.lab { display: block; font-size: 14px; font-weight: 600; line-height: 22px; }
	.four { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 4px; }
	.tools button { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 3px; height: 34px; padding: 0 4px 0 6px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13px; line-height: 1; cursor: pointer; color: var(--ink); }
	.tools button:hover { border-color: var(--hand); }
	.tools .off { border-style: dashed; color: var(--ink3); background: linear-gradient(to top right, transparent calc(50% - 1px), var(--ink3) calc(50% - 1px), var(--ink3) calc(50% + 0.5px), transparent calc(50% + 0.5px)), var(--paper2); }
	.off :global(svg) { opacity: 0.25; }
	.one { display: flex; align-items: center; justify-content: space-between; height: 46px; }
	.one button { display: block; width: 58px; padding: 0; font-weight: 600; }
	.read { position: absolute; right: 8px; width: 198px; display: flex; flex-direction: column; justify-content: center; transition: opacity 0.25s; }
	.read p { display: grid; grid-template-columns: 62px minmax(0, 1fr) 38px; align-items: center; gap: 6px; margin: 0; font-size: 14px; line-height: 19px; color: var(--ink2); white-space: nowrap; }
	.goal { font-weight: 650; }
	.read .goal { color: var(--ink); }
	.w { overflow: hidden; text-overflow: ellipsis; }
	.lane { height: 10px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--ink3); transition: width 0.35s; }
	.goal i { background: var(--model); }
	.p { text-align: right; font-variant-numeric: tabular-nums; }
	.gone { opacity: 0; }
	.word, .swap { position: absolute; display: flex; align-items: center; justify-content: center; height: 36px; padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-weight: 550; line-height: 1; white-space: nowrap; color: var(--ink); cursor: pointer; }
	.word:hover { border-color: var(--hand); }
	.word.on { outline: 2.5px solid var(--hand); outline-offset: -1px; font-weight: 700; }
	.start { border-style: none; background: none; font-size: 13px; font-weight: 400; color: var(--ink2); cursor: default; }
	.swap { height: 34px; border: 1.5px dashed var(--hand); color: var(--hand-ink); }
	.swap:hover { background: var(--hand-wash); }
	.knob { position: absolute; width: 36px; height: 36px; cursor: ns-resize; touch-action: none; border-radius: 50%; transition: top 0.3s; }
	.knob::before { content: ''; position: absolute; inset: 9px; border-radius: 50%; background: var(--hand); border: 2.5px solid var(--paper); box-shadow: 0 0 0 1.5px var(--hand); }
	.held { transition: none; cursor: grabbing; }
	.btns { display: flex; flex-wrap: wrap; gap: 6px; align-self: end; }
	.parts p { margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.parts .q { margin-top: 8px; font-size: 14px; font-weight: 400; color: var(--ink2); }
	.parts .s { margin-top: 10px; font-size: 14.5px; font-weight: 400; line-height: 1.65; color: var(--ink2); }
	.small .tools { left: 6px; width: auto; display: flex; align-items: center; gap: 8px; height: 38px; }
	.small .four { grid-template-columns: repeat(4, 52px); }
	.small .one { height: 40px; }
	.small .tools, .small .read { background: var(--paper2); }
	.small .read { left: 6px; right: auto; width: 232px; }
	.small .read.calc { left: 138px; width: 142px; margin-top: 1px; }
	.small .read.calc p { grid-template-columns: 52px minmax(0, 1fr) 36px; }
</style>
