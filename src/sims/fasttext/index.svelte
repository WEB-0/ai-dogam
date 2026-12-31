<script lang="ts">
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Plot, Choice, Btn, Bars, Formula, Runner, tex, fmt, pct, josa, mark, arrow, text, rng, type Scale } from '#kit';
	import { SOURCE, WORDS, find, vec } from '../../worlds/words/words';
	import Tags from '../../worlds/words/Tags.svelte';
	import type { Tag } from '../../worlds/words/labels';
	import { MODES, PIECES, TEST, close, cut, frame, load, right, shares, total, trial, uses, type Mode } from './algo';

	const LONGEST = 10, ALL = 99;
	let ready = $state(false);
	onMount(() => { load().then(() => (ready = true)); });

	let typed = $state('딸기우유'), word = $state('딸기우유');
	/** 빈 문자열은 조각을 하나씩 손수 고른 때 */
	let mode = $state<Mode | ''>('모두'), own = $state.raw<string[]>([]);
	/** 앞에서부터 몇 개까지 더했나 */
	let added = $state(ALL);
	/** 몫을 나누어 볼 이웃. 비어 있으면 가장 가까운 낱말 */
	let aim = $state(''), hot = $state('');

	const parts = $derived(ready ? cut(word) : cut(word).map((p) => ({ ...p })));
	const live = $derived(parts.map((p) => !!p.vec && (mode ? uses(mode, p) : own.includes(p.id))));
	const n = $derived(live.filter(Boolean).length);
	const on = $derived.by(() => { let k = 0; return live.map((l) => +(l && k++ < added)); });
	const m = $derived(on.reduce((a, b) => a + b, 0));
	const sum = $derived(total(parts, (_, i) => on[i])), whole = $derived(total(parts));
	const near = $derived(sum.length ? close(sum.vec, 6, [word]) : []);
	const goal = $derived(near.find((d) => d.w === aim) ?? near[0]);
	const pulls = $derived(goal ? shares(parts, sum, goal.w, (_, i) => on[i]) : []);
	const ranked = $derived(pulls.map((v, i) => ({ v, text: parts[i].text })).sort((a, b) => b.v - a.v));
	/** 식에 적을 네 수. 마지막은 적힌 합에서 앞의 셋을 뺀 나머지라서 적힌 대로 더하면 맞는다. 음수는 괄호로 묶는다 */
	const terms = $derived.by(() => { const r2 = (x: number) => Number(x.toFixed(2)), t = [0, 1, 2].map((i) => r2(ranked[i]?.v ?? 0)); return [...t, r2(goal?.v ?? 0) - t[0] - t[1] - t[2]].map((x) => (Number(x.toFixed(2)) < 0 ? `(${fmt(x)})` : fmt(x))); });
	/** 조각을 모두 더했나. 이때만 그림의 가로 자리가 곧 가까운 정도다 */
	const every = $derived(parts.every((p, i) => !p.vec || on[i] >= 1));
	const missing = $derived(ready ? parts.filter((p) => !p.vec).length : 0);
	const known = $derived(find(word) >= 0), exam = $derived(TEST.find((t) => t.w === word));

	const run = new Runner({ rate: 5, step() { added++; return added < n; }, reset() { added = 0; } });
	function replay() { if (prefersReducedMotion.current) { run.pause(); added = ALL; } else run.restart(); }
	function put(w: string, how_: Mode = '모두') { typed = w; word = w; mode = how_; aim = ''; replay(); }
	function type(value: string) {
		typed = value; const w = [...value.normalize('NFC')].filter((c) => /[가-힣]/.test(c)).slice(0, LONGEST).join('');
		if (w && w !== word) { run.pause(); added = ALL; aim = ''; word = w; if (!mode) mode = '모두'; }
	}
	function flip(i: number) { run.pause(); own = parts.filter((_, k) => (k === i ? !live[k] : live[k])).map((p) => p.id); mode = ''; added = ALL; }
	function use(to: Mode | '') { run.pause(); mode = to; added = ALL; }

	/** 단추를 누를 때마다 하나씩 꺼낼 시험 낱말. 앞의 몇 개만 골라 두고 나머지는 섞는다 */
	const deck = (() => { const first = ['이탈리아어', '고래밥', '영화배우', '학교에서', '컴퓨타', '책꽂이', '수영장', '소나무']; return [...first.map((w) => TEST.find((t) => t.w === w)!), ...rng(4).shuffle(TEST.filter((t) => !first.includes(t.w) && t.w !== '딸기우유'))]; })();
	let drawn = $state(0), hits = $state(0);
	function draw1() { const t = deck[drawn % deck.length]; drawn++; if (right(t)) hits++; put(t.w); }

	/* 그림. 앞쪽 조각의 합과 뒤쪽 조각의 합이 함께 놓이는 평면이다 */
	const AS = 1.3;
	const F = $derived(frame(parts)), some = (v: ReturnType<typeof total>, k: number) => (v.length ? close(v.vec, k, [word]).map((d) => d.w) : []);
	/** 길이는 뜻이 없으므로, 다 더한 끝이 이웃 낱말들과 나란한 곳에 오게 맞춘다 */
	const k = $derived.by(() => { const c = whole.length ? close(whole.vec, 3, [word]) : []; return c.length ? c.reduce((a, d) => a + d.v, 0) / 3 / whole.length : 0; });
	const steady = $derived([...new Set([...some(whole, 5), ...some(total(parts, (p) => +(p.side < 0)), 3), ...some(total(parts, (p) => +(p.side > 0)), 3)])]);
	const named = $derived(new Map([...new Set([...near.slice(0, 5).map((d) => d.w), ...steady])].slice(0, 12).map((w) => [w, F.at(vec(w))] as const)));
	const cloud = $derived(whole.length ? WORDS.map((w) => F.at(vec(w.w))) : []);
	const arms = $derived(parts.map((p) => (p.vec ? F.at(p.vec, k) : ([0, 0] as [number, number]))));
	const half = $derived(1.17 * Math.max(0.44, ...steady.map((w) => Math.abs(F.at(vec(w))[1])), ...steady.map((w) => (F.at(vec(w))[0] - 0.4) / AS)));

	const SLOTS = 24, pad = (a: readonly number[]) => Array.from({ length: SLOTS }, (_, i) => a[i] ?? 0);
	const grow = new Tween(pad([]), { easing: cubicOut });
	let last = '';
	$effect(() => { const jump = word !== last || prefersReducedMotion.current; last = word; grow.set(pad(on), { duration: jump ? 0 : 220 }); });
	const path = $derived.by(() => { let x = 0, y = 0; return arms.map((a, i) => { const from: [number, number] = [x, y], g = grow.current[i]; x += a[0] * g; y += a[1] * g; return { from, to: [x, y] as [number, number], g }; }); });
	const end = $derived(path.at(-1)?.to ?? [0, 0]);

	const px = (s: Scale, q: readonly number[]): [number, number] => [s.x(q[0]), s.y(q[1])];
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, o = px(s, [0, 0]), e = px(s, end), far = Math.hypot(e[0] - o[0], e[1] - o[1]);
		g.fillStyle = c.rule2; for (const q of cloud) { g.beginPath(); g.arc(...px(s, q), 1.6, 0, 7); g.fill(); }
		if (far > 12) { const t = (s.w * 2) / far; g.save(); g.beginPath(); g.rect(s.l, s.t, s.w, s.h); g.clip(); g.setLineDash([2, 6]); g.lineWidth = 1.6; g.strokeStyle = c.ink3; g.beginPath(); g.moveTo(...e); g.lineTo(o[0] + (e[0] - o[0]) * t, o[1] + (e[1] - o[1]) * t); g.stroke(); g.restore(); }
		path.forEach((a, i) => { const p = px(s, a.from), q = px(s, a.to), len = Math.hypot(p[0] - q[0], p[1] - q[1]), me = parts[i].id === hot; if (len > 1) arrow(g, ...p, ...q, me ? c.ink : c.model, me ? 4.5 : 2.6, Math.min(me ? 11 : 8, len * 0.6)); });
		g.beginPath(); g.arc(...o, 4, 0, 7); g.fillStyle = c.paper; g.fill(); g.lineWidth = 2; g.strokeStyle = c.ink2; g.stroke();
		for (const [w, q] of named) mark(g, ...px(s, q), w === near[0]?.w ? 6 : 4.5, w === near[0]?.w ? c.ink : c.ink3, c.paper);
		if (m) mark(g, ...e, 8.5, c.hand, c.paper);
		if (whole.length) { const size = s.w < 460 ? 12 : 13.5; text(g, '위: 앞쪽 조각이 끄는 쪽', s.l + 8, s.t + 14, c.ink3, { size }); text(g, '아래: 뒤쪽 조각이 끄는 쪽', s.l + 8, s.b - 12, c.ink3, { size }); }
	}
	function tagsOf(s: Scale): Tag[] {
		const small = s.w < 460, at = (q: readonly number[]) => { const [x, y] = px(s, q); return { x, y }; }, out: Tag[] = [];
		if (m) out.push({ id: '=', text: word, ...at(end), r: 9, size: small ? 15.5 : 18, look: 'hand' });
		for (const [w, q] of [...named].slice(0, small ? 9 : 12)) { const r = near.findIndex((d) => d.w === w); out.push({ id: w, text: w, ...at(q), r: 5, size: small ? 12.5 : r === 0 ? 16 : 14.5, look: r === 0 ? 'main' : r > 0 && r < 5 ? 'plain' : 'soft' }); }
		path.forEach((a, i) => { const p = px(s, a.from), q = px(s, a.to), len = Math.hypot(p[0] - q[0], p[1] - q[1]); if (a.g > 0.6 && (parts[i].id === hot || len > (small ? 26 : 34))) out.push({ id: parts[i].id, text: parts[i].text, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, r: 3, size: parts[i].id === hot ? 15 : small ? 12 : 13, look: parts[i].id === hot ? 'main' : 'model', may: parts[i].id !== hot }); });
		return out;
	}
	/** 구석에 적은 글도 이름이 가리지 않게 한다 */
	const corner = (s: Scale) => [s.t + 14, s.b - 12].flatMap((y) => [0, 1, 2, 3, 4, 5].map((i) => ({ x: s.l + 16 + i * 26, y, r: 8 })));
	const dotsOf = (s: Scale) => [...corner(s), ...[...named.values()].map((q) => ({ x: s.x(q[0]), y: s.y(q[1]), r: 5 })), { x: s.x(end[0]), y: s.y(end[1]), r: 9 },
		...path.flatMap((a) => { const p = px(s, a.from), q = px(s, a.to), c = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / 14)); return Array.from({ length: c }, (_, i) => ({ x: p[0] + ((q[0] - p[0]) * (i + 0.5)) / c, y: p[1] + ((q[1] - p[1]) * (i + 0.5)) / c, r: 3 })); })];

	const memo = new Map<Mode, ReturnType<typeof trial>>();
	const kind = $derived<Mode>(mode || '모두');
	const scores = $derived.by(() => { if (!ready) return []; let t = memo.get(kind); if (!t) memo.set(kind, (t = trial(kind))); return t; });
	const okAll = $derived(scores.reduce((a, t) => a + t.ok, 0));
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const ROWS: [number, string][] = [[2, '두 글자'], [3, '세 글자'], [0, '통째로']];
	const seen = $derived(ROWS.filter(([size]) => parts.some((p) => p.n === size)));
</script>

<Sim
	legend={[{ tone: 'model', text: '조각 화살표', mark: 'line' }, { tone: 'hand', text: '다 더한 자리' }, { tone: 'ink3', text: '다 더한 방향', mark: 'dash' }, { tone: 'ink2', text: '배운 낱말' }]}
	predict={{
		ask: '‘배추벌레’는 배운 적이 없는 말입니다. 글자 조각을 더하면 어떤 낱말 곁에 놓일까요?',
		options: ['거미, 나비 같은 벌레', '배추, 양파 같은 채소', '아무 데도 놓이지 않는다'],
		answer: 1,
		because: '‘배추’가 든 조각이 채소 쪽으로 세게 끕니다. ‘벌레’ 조각은 ‘거미’와 ‘개구리’ 쪽을 가리키지만 이기지 못합니다. 더하는 것은 생김새뿐이라, 배추를 먹는 벌레라는 뜻은 어디에도 들어 있지 않습니다.',
		check: '낱말 칸에 ‘배추벌레’를 써 넣고 가장 가까운 낱말을 보세요.'
	}}
	change={{ from: 'word2vec', text: 'Word2Vec은 낱말마다 벡터를 하나씩 둡니다. 그래서 배우지 않은 낱말에는 줄 벡터가 없습니다. FastText는 글자 조각마다 벡터를 두고, 낱말의 벡터는 조각 벡터를 더해서 만듭니다.' }}
	tries={[
		{ title: '‘딸기우유’ 넣기', look: '앞쪽 조각은 ‘딸기’가 있는 위로, 뒤쪽 조각은 ‘우유’가 있는 아래로 끕니다. 다 이은 끝은 둘 사이이고, 가장 가까운 낱말도 ‘우유’와 ‘딸기’입니다.', run: () => put('딸기우유') },
		{ title: '틀리게 쓴 ‘초콜렛’ 넣기', look: '‘초콜릿’이 1위입니다. 가까운 정도의 절반 넘게 ‘초콜’과 ‘<초콜’ 두 조각에서 나옵니다. 한 글자를 틀려도 나머지 조각이 자리를 잡아 줍니다.', run: () => put('초콜렛') },
		{ title: '‘떡뽁이’가 가는 곳', look: '‘거북이’가 ‘떡볶이’를 조금 앞섭니다. ‘이’로 끝난다는 표시인 ‘이>’ 조각 하나가 혼자 멀리 끌고 갔기 때문입니다. ‘이>’를 눌러 빼면 ‘떡볶이’, ‘라면’, ‘떡’이 앞에 섭니다.', run: () => put('떡뽁이') },
		{ title: '‘고등어’에서 앞쪽 조각만 더하기', look: '‘고등학교’와 ‘중학교’ 곁으로 갑니다. 앞부분 글자가 같을 뿐 뜻은 아무 관계가 없습니다. ‘모두’로 바꾸면 뒤쪽 조각까지 더해져 ‘문어’, ‘소고기’, ‘생선’ 쪽으로 돌아옵니다.', run: () => put('고등어', '앞쪽') }
	]}
	data="{SOURCE}. 글자 조각의 벡터도 같은 자료에서 뽑음. 실을 조각을 고르는 데 wordfreq 3.1.1의 한국어 빈도 목록을 씀(CC BY-SA 4.0)"
	pre="낱말 {WORDS.length}개와 글자 조각 {PIECES.toLocaleString()}개의 벡터"
>
	{#snippet intro()}
		<p>컴퓨터가 배운 낱말에 ‘딸기우유’는 없습니다. 그 대신 글자 조각마다 화살표를 하나씩 배워 두었습니다. 처음 보는 말도 조각으로 잘라 화살표를 이어 붙이면 자리가 생깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="all">
		<div class="top">
			<label class="ask"><span>처음 보는 낱말</span><input type="text" value={typed} oninput={(e) => type(e.currentTarget.value)} maxlength={LONGEST} spellcheck="false" autocomplete="off" placeholder="한글 낱말" /></label>
			<div class="chips">
				{#each seen as [size, name] (size)}
					<div class="row" role="group" aria-label="{name} 조각">
						<span class="n">{name}</span>
						{#each parts as p, i (p.id)}
							{#if p.n === size}
								<button type="button" class={{ off: ready && !!p.vec && !live[i], wait: live[i] && !on[i], none: ready && !p.vec }} disabled={ready && !p.vec} aria-pressed={live[i]} aria-label="조각 {p.text}{ready && !p.vec ? ', 표에 없음' : ''}" onclick={() => flip(i)} onpointerenter={() => (hot = p.id)} onpointerleave={() => (hot = '')} onfocus={() => (hot = p.id)} onblur={() => (hot = '')}>
									{#if p.text.startsWith('<')}<s>&lt;</s>{/if}{p.text.replace(/[<>]/g, '')}{#if p.text.endsWith('>')}<s>&gt;</s>{/if}
									<i style:width="{Math.max(0, Math.min(1, on[i] && goal ? pulls[i] / goal.v : 0)) * 100}%"></i>
								</button>
							{/if}
						{/each}
					</div>
				{/each}
			</div>
		</div>
		<p class="hint tell">‘&lt;’는 낱말의 시작, ‘&gt;’는 끝입니다. 조각을 누르면 빼거나 다시 넣습니다. 조각 밑의 파란 막대는 {#if goal}‘{goal.w}’ 쪽으로 끈 몫이고, 가까운 낱말을 누르면 그쪽으로 끈 몫으로 바뀝니다.{:else}이웃 쪽으로 끈 몫입니다.{/if}{#if typed.trim() && !/[가-힣]/.test(typed)}{' '}<b>한글 낱말만 자를 수 있습니다.</b>{/if}</p>
		<div class="two">
			<Plot x={[0.4 - half * AS, 0.4 + half * AS]} y={[-half, half]} aspect={AS} axes={false} maxHeight={400} label="‘{word}’의 조각 화살표를 이어 붙인 지도" {draw}>
				{#snippet children(s)}<Tags {s} tags={tagsOf(s)} dots={dotsOf(s)} />{/snippet}
			</Plot>
			<div class="side">
				<p class="cap">‘{word}’&#8288;{jo(word, '과')} 가까운 낱말</p>
				{#if near.length}<Bars label="{word}에 가까운 낱말과 가까운 정도" max={1} items={near.map((d) => ({ label: d.w, value: d.v }))} onpick={(i) => (aim = near[i].w)} picked={near.indexOf(goal)} />{:else}<p class="hint">{ready ? '더한 조각이 없어 자리가 없습니다.' : '조각 표를 받아 오는 중입니다.'}</p>{/if}
				<p class="other"><b>Word2Vec이라면</b> {#if known}‘{word}’에도 자리가 있습니다. 배운 낱말이기 때문입니다.{:else}‘{word}’에 줄 자리가 없습니다. 배운 낱말 {WORDS.length}개에 없기 때문입니다.{/if}</p>
			</div>
		</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Btn main onclick={draw1}>시험 낱말 꺼내기</Btn>
		<Btn onclick={replay}>조각 하나씩 더하기</Btn>
		<Choice label="더할 조각" value={mode} options={MODES} onchange={use} />
	{/snippet}

	{#snippet now()}
		{#if !ready}
			<p>글자 조각 {PIECES.toLocaleString()}개의 벡터를 받아 오는 중입니다.</p>
		{:else if !near.length}
			<p>{whole.length ? '더한 조각이 없습니다. 조각을 하나라도 넣으면 자리가 생깁니다.' : `‘${word}’의 조각은 실어 둔 표에 하나도 없어 자리를 정하지 못합니다.`}</p>
		{:else}
			<p>‘{word}’의 조각 {#if m === parts.length}<b class="num">{m}</b>개를 모두{:else}{parts.length}개 가운데 <b class="num">{m}</b>개를{/if} 더했습니다. 가장 가까운 낱말은 <b>‘{near[0].w}’</b>, 다음은 ‘{near[1].w}’입니다(가까운 정도 <b class="num">{fmt(near[0].v)}</b>, <b class="num">{fmt(near[1].v)}</b>).{#if missing}{' '}조각 {missing}개는 표에 없어 뺐습니다.{/if}</p>
			{#if ranked[0].v > goal.v}
				<p>‘{goal.w}’ 쪽으로 가장 세게 끈 것은 <span class="nb">‘{ranked[0].text}’</span> 조각입니다(<b class="num">{fmt(ranked[0].v)}</b>). 반대로 민 조각도 있어 모두 합치면 {fmt(goal.v)}입니다.</p>
			{:else}
				<p>‘{goal.w}’&#8288;{jo(goal.w, '과')} 가까운 정도 {fmt(goal.v)} 가운데 <b class="num">{fmt(ranked[0].v)}</b>{jo(fmt(ranked[0].v), '이')} <span class="nb">‘{ranked[0].text}’</span> 조각에서 나왔습니다.</p>
			{/if}
			{#if exam && mode === '모두' && m === n}<p>‘{word}’&#8288;{jo(word, '은')} 시험 낱말입니다. 뜻으로 본 갈래를 사람이 미리 적어 두었고, 그 갈래(<b>{exam.kinds.join(', ')}</b>)와 {right(exam) ? '맞았습니다' : '어긋났습니다'}.{#if drawn}{' '}지금까지 {drawn}개를 꺼내 {hits}개가 맞았습니다.{/if}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>낱말 앞에 ‘&lt;’, 뒤에 ‘&gt;’를 붙이고 이웃한 두 칸과 세 칸을 모두 잘라 냅니다. 이 조각마다 벡터(숫자 묶음)가 하나씩 있습니다. 낱말의 벡터는 조각 벡터를 모두 더한 것입니다. 벡터 하나를 화살표 하나로 그리면, 더하기는 화살표를 이어 붙이는 일이 됩니다.</p>
		<p>배우는 방법은 Word2Vec과 같습니다. 곁에 나온 낱말은 당기고 아무렇게나 뽑은 낱말은 밉니다. 다만 낱말 하나를 옮길 때 그 낱말의 조각들을 함께 옮깁니다. ‘딸기잼’을 배울 때도, ‘딸기밭’을 배울 때도 ‘딸기’ 조각이 움직입니다. 그래서 조각을 함께 쓰는 낱말끼리 가까워집니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\hand{v_{w}}=\sum_{g\,\in\,w}\model{z_g}`} say="낱말 w의 벡터는 낱말에서 잘라 낸 조각 g의 벡터 z를 모두 더한 것">
			낱말 w의 <span class="k-hand">벡터</span>는 그 낱말에서 잘라 낸 <span class="k-model">조각 g의 벡터</span>를 모두 더한 것입니다. ‘{word}’에서는 조각이 {parts.length}개 나옵니다. 배운 낱말이면 낱말 전체도 조각 하나로 칩니다.
		</Formula>
		<Formula html={tex`\begin{aligned}c&=\sum_{g}\frac{\model{z_g}\cdot u}{\lVert\hand{v_w}\rVert}\\&=\live{a}{0.23}+\live{b}{0.15}+\live{c}{0.14}+\live{d}{0.18}\\&=\live{s}{0.70}\end{aligned}`} live={{ a: terms[0], b: terms[1], c: terms[2], d: terms[3], s: fmt(goal?.v ?? 0) }} say="가까운 정도 c는 조각마다 이웃 낱말의 벡터 u와 곱해 더한 값을 v의 길이로 나누어 모두 합한 것">
			c는 가까운 정도, u는 ‘{goal?.w ?? '우유'}’의 벡터(길이 1)입니다. 세로줄 두 쌍은 벡터의 길이라는 뜻입니다. 두 화살표의 방향이 같으면 c가 1이고, 서로 관계가 없으면 0에 가깝습니다. {#if every}그림에서는 점선 쪽으로 멀리 나가 있는 낱말일수록 c가 큽니다.{:else}조각을 일부만 더하면 방향이 그림의 평면에 다 담기지 않아, 점선 쪽으로 멀리 나간 낱말과 c가 큰 낱말이 다를 수 있습니다.{/if} 앞의 세 수는 크게 끈 차례로 {#each ranked.slice(0, 3) as d, i (i)}{i ? ', ' : ''}<span class="nb">‘{d.text}’</span>{/each} 조각의 몫이고, 네 번째는 나머지를 모은 것입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="cap">시험 낱말 {TEST.length}개를 넣었을 때 가장 가까운 낱말이 옳은 갈래인 비율</p>
		<Bars label="낱말의 종류마다 옳은 갈래를 맞힌 비율" max={1} f={(v) => pct(v)} labelWidth="10.5em" items={scores.map((t) => ({ label: t.type, value: t.ok / t.n, note: `${t.ok}/${t.n}` }))} />
		<p class="hint">더한 조각: <b>{kind}</b>. 모두 합쳐 {okAll}개가 맞았습니다. 합친 말은 뒤쪽 조각이, 조사가 붙은 말은 앞쪽 조각이 갈래를 더 잘 맞힙니다. 옳은 갈래는 결과를 보기 전에 사람이 정했습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>생김새로 하는 짐작이라 자주 속습니다. 시험 낱말 148개 가운데 118개는 가장 가까운 낱말이 옳은 갈래였지만, 틀리게 쓴 말은 21개 가운데 9개만 맞았습니다. 여기서 ‘처음 보는 말’은 실어 둔 낱말 {WORDS.length}개에 없다는 뜻이고, 조각 벡터를 배운 원래 글에는 나왔을 수도 있습니다.</p>
		<p>논문은 글자 셋에서 여섯까지를 한 조각으로 잘랐습니다. 여기 실은 한국어 벡터는 두세 글자씩 잘랐고, 조각의 표를 줄여 담는 floret이라는 FastText의 변형으로 배운 것입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2016년 페이스북의 보야노프스키와 동료들이 학습 자료에 없던 낱말에도 벡터를 주려고 FastText를 발표했습니다. 낱말을 짧은 글자 조각으로 나누고, 조각의 벡터를 더하는 방법입니다.</p>
	{/snippet}
</Sim>

<style>
	.all { display: flex; flex-direction: column; }
	.top { display: flex; flex-wrap: wrap; gap: 8px 26px; align-items: flex-start; }
	.ask { display: grid; gap: 4px; font-size: 14px; color: var(--ink2); }
	input { width: 230px; height: 50px; padding: 0 12px; border: 2px solid var(--hand); border-radius: 3px; background: var(--paper); color: var(--hand-ink); font: inherit; font-size: 24px; font-weight: 700; }
	.chips { display: grid; gap: 6px; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
	.n { width: 3.8em; font-size: 14px; color: var(--ink2); }
	.row button { position: relative; min-width: 44px; height: 36px; padding: 0 8px 3px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 16px; font-weight: 600; cursor: pointer; overflow: hidden; }
	.row button:hover:not(:disabled) { border-color: var(--ink); }
	s { color: var(--ink3); font-weight: 400; text-decoration: none; }
	i { position: absolute; left: 0; bottom: 0; height: 4px; background: var(--model); }
	.off { color: var(--ink3) !important; background: var(--paper2) !important; text-decoration: line-through; }
	.wait { color: var(--ink3) !important; }
	.none { border-style: dotted !important; color: var(--ink3) !important; background: none !important; cursor: default !important; }
	.hint { margin: 8px 0 0; font-size: 14px; line-height: 1.55; color: var(--ink2); }
	.two { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 8px 22px; align-items: start; margin-top: 6px; }
	.cap { margin: 4px 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.nb { white-space: nowrap; }
	.other { margin: 14px 0 0; padding-top: 10px; border-top: 1px solid var(--rule); font-size: 14px; line-height: 1.55; color: var(--ink2); }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); }
		.ask, .chips { width: 100%; } .ask span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } .tell { order: 3; } input { width: 100%; height: 46px; }
		.row { gap: 4px; } .n { width: 3.4em; font-size: 13px; } .row button { min-width: 38px; padding: 0 5px 3px; font-size: 15px; }
	}
</style>
