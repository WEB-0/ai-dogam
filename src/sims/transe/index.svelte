<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { Sim, Plot, Handle, Player, Choice, Chart, Formula, Runner, tex, fmt, josa, mark, arrow, type Scale } from '#kit';
	import Tags from '../../worlds/words/Tags.svelte';
	import type { Tag } from '../../worlds/words/labels';
	import { BOX, LANDS, LAP, TOWNS, TransE, capital, factsOf, key, type Fact, type Land, type Look } from './algo';

	const SEED = 4044, ALL = LANDS.map((l) => l[0]), wordOf = (l: Land) => LANDS.find((d) => d[0] === l)![2];
	type Few = '0' | '1' | '8';
	/** 수도를 알려 주지 않을 나라의 사실들. 여덟 곳을 알려 줄 때는 하나 걸러 하나씩 */
	const veil = (few: Few) => ALL.filter((l, i) => !(few === '1' ? l === '한국' : few === '8' && i % 2 === 0)).map((l) => key([l, '수도', capital(l)]));

	let towns = $state<'one' | 'four'>('one'), veiled = $state.raw<readonly string[]>(veil('1'));
	const others = $derived(veiled.filter((k) => !k.includes('|수도|')));
	const few = $derived((['0', '1', '8'] as const).find((p) => { const v = veil(p); return v.length === veiled.length - others.length && v.every((k) => veiled.includes(k)); }) ?? '');
	const facts = $derived(factsOf(towns === 'four').filter((f) => !veiled.includes(key(f))));
	const hid = (l: Land) => veiled.includes(key([l, '수도', capital(l)]));

	const start = new TransE(SEED, factsOf(false).filter((f) => !veil('1').includes(key(f)))), first = start.look();
	let net = $state.raw(start), now_ = $state.raw<Look>(first);
	const mean = (m: Look, side: readonly Land[]) => side.reduce((a, l) => a + m.miss(l), 0) / (side.length || 1);
	const grade = (m: Look) => ({ told: mean(m, ALL.filter((l) => !hid(l))), veiled: mean(m, ALL.filter(hid)) });
	let trace = $state.raw([grade(first)]);

	const run = new Runner({
		rate: 40,
		step() { net.epoch(); now_ = net.look(); trace = [...trace, grade(now_)]; return net.age < LAP; },
		reset() { net = new TransE(SEED, facts, towns === 'four'); now_ = net.look(); trace = [grade(now_)]; }
	});
	/** 가르칠 사실을 바꾸면 처음부터 다시 배운다 */
	function again() { if (prefersReducedMotion.current) { run.reset(); run.skip(LAP); } else run.restart(); }
	function tell(to: Few | '') { if (to) { veiled = [...veil(to), ...others]; again(); } }
	function flip(f: Fact) { const k = key(f); veiled = veiled.includes(k) ? veiled.filter((v) => v !== k) : [...veiled, k]; again(); }
	function scene(f: Few, t: 'one' | 'four', l: Land, more: readonly string[] = []) { towns = t; veiled = [...veil(f), ...more]; land = l; held = null; again(); }

	/* 손에 든 ‘수도’ 화살표 */
	let land = $state<Land>('한국'), held = $state.raw<[number, number] | null>(null), keyed = false;
	/** 끌고 있는 동안에는 꼬리에서 가장 가까운 나라 */
	const base = $derived(held ? (now_.near(held, '', '나라')[0].name as Land) : land);
	const tail = $derived(held ?? now_.at(land)), r = $derived(now_.arrow('수도')), tip = $derived<[number, number]>([tail[0] + r[0], tail[1] + r[1]]);
	const near = $derived(now_.near(tip, base).slice(0, 3)), hit = $derived(near[0].name), truth = $derived(capital(base));
	function drop() {
		if (!held) return;
		if (keyed) { /* 자판으로는 그 방향에서 가장 가까운 나라로 건너간다 */
			const [x, y] = now_.at(land), dx = held[0] - x, dy = held[1] - y, d = Math.hypot(dx, dy) || 1;
			const to = ALL.filter((l) => l !== land).map((l) => { const [a, b] = now_.at(l), vx = a - x, vy = b - y, v = Math.hypot(vx, vy); return { l, v, on: (vx * dx + vy * dy) / d / (v || 1) }; }).filter((q) => q.on > 0.6).sort((a, b) => a.v - b.v)[0];
			if (to) land = to.l;
		} else land = base;
		held = null;
	}
	function tap(p: { x: number; y: number }) { const n = now_.near([p.x, p.y], '', '나라')[0]; if (n.far < 0.2) land = n.name as Land; }

	const mine = $derived(factsOf(false).filter((f) => f[0] === base || f[0] === truth));
	const covered = $derived(ALL.filter(hid)), good = $derived(covered.filter((l) => now_.answer(l).name === capital(l)).length);
	const tied = $derived(mine.filter((f) => f[1] !== '수도' && !veiled.includes(key(f))).map((f) => f[0]));
	const crowd = $derived(towns === 'four' && TOWNS[base] ? [truth, ...TOWNS[base]!] : []);

	/* 지도 */
	const X: [number, number] = [-BOX[0] - 0.12, BOX[0] + 0.12], Y: [number, number] = [-BOX[1] - 0.09, BOX[1] + 0.09], AS = (X[1] - X[0]) / (Y[1] - Y[0]);
	const px = (s: Scale, q: readonly number[]): [number, number] => [s.x(q[0]), s.y(q[1])];
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, at = (n: string) => px(s, now_.at(n)), line = (a: [number, number], b: [number, number]) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
		g.lineWidth = 1.6; g.strokeStyle = c.ink3;
		for (const f of mine) if (f[1] !== '수도' && !veiled.includes(key(f))) line(at(f[0]), at(f[2]));
		for (const l of ALL) { const h = hid(l); g.setLineDash(h ? [6, 4] : []); g.globalAlpha = h ? 0.75 : 1; const a = at(l), b = at(capital(l)), d = Math.hypot(b[0] - a[0], b[1] - a[1]), cut = Math.max(0, 1 - 7 / (d || 1)); if (d > 16) arrow(g, ...a, a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut, c.model, h ? 1.7 : 2.8, h ? 8 : 10); }
		g.setLineDash([]); g.globalAlpha = 1;
		now_.names.forEach((n, i) => { const k = now_.kinds[i], [x, y] = at(n), extra = i >= 3 * ALL.length; mark(g, x, y, k === '나라' ? 5 : extra ? 3.6 : 4.8, k === '나라' ? c.c1 : k === '도시' ? c.c2 : c.c4, c.paper, k === '나라' ? 'dot' : k === '도시' ? 'square' : 'tri'); });
		arrow(g, ...px(s, tail), ...px(s, tip), c.hand, 4.5, 14);
		g.beginPath(); g.arc(...at(hit), 10.5, 0, 7); g.lineWidth = 2.6; g.strokeStyle = hit === truth ? c.good : c.err; g.stroke();
	}
	function tagsOf(s: Scale): Tag[] {
		const small = s.w < 460, out: Tag[] = [], have = new Set<string>();
		const put = (n: string, look: Tag['look'], size: number, may = false) => { if (have.has(n)) return; have.add(n); const [x, y] = px(s, now_.at(n)); out.push({ id: n, text: n, x, y, r: n === base || n === hit ? 10 : 5, size, look, may }); };
		put(base, 'hand', small ? 15 : 17); put(hit, 'main', small ? 14 : 16); put(truth, 'plain', small ? 13 : 15); for (const t of crowd) put(t, 'plain', small ? 13 : 15); put(wordOf(base), 'soft', small ? 12 : 14);
		for (const l of ALL) put(l, 'plain', small ? 11.5 : 14); for (const l of ALL) put(capital(l), 'soft', small ? 11 : 13, true);
		return out;
	}
	const dotsOf = (s: Scale) => { const a = px(s, tail), b = px(s, tip); return [...now_.names.map((n) => { const [x, y] = px(s, now_.at(n)); return { x, y, r: 5 }; }), { x: a[0], y: a[1], r: 9 }, ...[0.25, 0.5, 0.75, 1].map((t) => ({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, r: 5 }))]; };

	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const pair = (q: readonly number[]) => `(${fmt(q[0])}, ${fmt(q[1])})`;
	/** 적힌 두 수를 더한 값. 따로 반올림하면 식에 적힌 대로 더해도 답이 0.01 어긋나 보인다 */
	const plus = (a: number, b: number) => fmt(Number(a.toFixed(2)) + Number(b.toFixed(2)));
</script>

<Sim
	legend={[{ tone: 'c1', text: '나라' }, { tone: 'c2', text: '도시', mark: 'square' }, { tone: 'c4', text: '말', mark: 'tri' }, { tone: 'model', text: '알려 준 수도', mark: 'line' }, { tone: 'model', text: '가려 둔 수도', mark: 'dash' }, { tone: 'hand', text: '‘수도’ 화살표', mark: 'line' }]}
	predict={{
		ask: '나라와 도시에서 쓰는 말은 모두 가르치지만, 수도는 한국의 서울 하나만 알려 줍니다. 다 배운 뒤 한국에서 서울로 가는 화살표를 일본에 대면 끝은 어디에 닿을까요?',
		options: ['서울', '도쿄', '아무것도 없는 곳'],
		answer: 1,
		because: '‘일본의 말은 일본어’와 ‘도쿄의 말은 일본어’는 가르쳤습니다. 그래서 일본, 도쿄, 일본어가 한국, 서울, 한국어와 같은 방향과 간격으로 놓이고, 한국에서 쓰던 화살표가 일본에도 맞습니다.',
		check: '학습이 끝난 뒤 주황 화살표를 ‘일본’으로 끌어 보세요.'
	}}
	change={{ from: 'word2vec', text: 'Word2Vec에서 ‘왕 − 남자 + 여자’ 같은 화살표는 글을 배우다 저절로 생긴 것입니다. TransE는 처음부터 관계마다 화살표를 하나씩 두고, 앞 점에 더하면 뒤 점이 되도록 배웁니다. 배울 자료도 문장 대신 (앞, 관계, 뒤) 세 칸짜리 사실입니다.' }}
	tries={[
		{ title: '화살표를 일본에 대기', look: '배우고 나면 나라에서 수도로 가는 선이 모두 나란해집니다. 알려 준 수도는 서울 하나뿐인데, 일본에 댄 화살표 끝이 ‘도쿄’에 닿습니다.', run: () => scene('1', 'one', '일본') },
		{ title: '도쿄의 말도 가리기', look: '‘도쿄’를 일본과 이어 주던 사실이 없어져, ‘도쿄’가 화살표 끝에서 먼 곳에 남습니다. 가려 둔 사실을 맞히려면 둘을 이어 주는 다른 사실이 있어야 합니다.', run: () => scene('1', 'one', '일본', [key(['도쿄', '도시의 말', '일본어'])]) },
		{ title: '수도를 하나도 알려 주지 않기', look: '선들은 이번에도 나란해집니다. 그런데 ‘수도’ 화살표는 배울 거리가 없어 처음 뽑힌 방향 그대로입니다. 열여섯 나라를 모두 틀립니다.', run: () => scene('0', 'one', '한국') },
		{ title: '한 나라에 도시를 넷씩 가르치기', look: '‘도쿄’, ‘오사카’, ‘교토’, ‘나고야’가 거의 한 점에 겹칩니다. 넷은 일본에 있다는 것도 말이 일본어라는 것도 같아서, 관계마다 하나뿐인 화살표가 모두 같은 자리를 가리킵니다. 그래서 일본의 수도를 ‘오사카’라고 답합니다.', run: () => scene('1', 'four', '일본') }
	]}
	data="나라, 수도, 말에 관한 사실은 직접 적음"
	pre="처음 자리를 바꿔 가며 다시 배운 성적(가려 둔 수도 96%, 도시를 넷씩 가르쳤을 때 25%)"
>
	{#snippet intro()}
		<p>‘일본의 말은 일본어’, ‘도쿄의 말은 일본어’ 같은 사실을 가르치고, 수도는 ‘한국의 수도는 서울’ 하나만 알려 줍니다. 나머지 열다섯 곳을 맞히는지 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div>
				<Plot x={X} y={Y} aspect={AS} axes={false} maxHeight={440} label="나라, 도시, 말 {now_.names.length}개를 놓은 지도. ‘수도’ 화살표를 {base}에 대었음" {draw} onpress={tap} cursor="pointer">
					{#snippet children(s)}
						<Tags {s} tags={tagsOf(s)} dots={dotsOf(s)} glide />
						<g role="presentation" onkeydowncapture={() => (keyed = true)} onpointerdowncapture={() => (keyed = false)}>
							<Handle {s} x={tail[0]} y={tail[1]} r={8} label="‘수도’ 화살표. 지금 {base}에 대었음" onmove={(p) => (held = [p.x, p.y])} onend={drop} />
						</g>
					{/snippet}
				</Plot>
				<p class="hint">주황 화살표를 끌어 다른 나라에 대 보세요. 동그라미는 화살표 끝에서 가장 가까운 점이고, 진짜 수도면 초록색입니다.{#if tied.length}{' '}회색 선은 {tied.length > 1 ? `${josa(tied[0], '과')} ${josa(tied[1], '을')}` : josa(tied[0], '을')} {wordOf(base)}에 이어 주는 사실입니다.{/if}</p>
			</div>
			<div class="side">
				<p class="cap">화살표를 댈 나라 <small>가린 수도를 ○ 맞힘 × 틀림</small></p>
				<div class="lands">
					{#each ALL as l (l)}
						{const ok = $derived(now_.answer(l).name === capital(l))}
						<button type="button" class={{ on: l === base, told: !hid(l), ok: hid(l) && ok }} aria-pressed={l === base} aria-label="{l}, {hid(l) ? `가려 둔 수도를 ${ok ? '맞힘' : '틀림'}` : '수도를 알려 줌'}" onclick={() => { land = l; held = null; }}>{l}{#if hid(l)}<i>{ok ? '○' : '×'}</i>{/if}</button>
					{/each}
				</div>
				<p class="cap">{base}에 관한 사실 <small>누르면 가리거나 알려 줍니다</small></p>
				<ul class="facts">
					{#each mine as f (key(f))}
						{const off = $derived(veiled.includes(key(f)))}
						<li><button type="button" class={{ off }} aria-pressed={!off} onclick={() => flip(f)}><span>{f[0]}</span><em>{f[1]}</em><span>{f[2]}</span><b>{off ? '가림' : '알려 줌'}</b></button></li>
					{/each}
				</ul>
				<p class="cap">화살표 끝에서 가까운 점 <small>숫자는 거리</small></p>
				<ol class="near">{#each near as d (d.name)}<li class={{ yes: d.name === truth }}><span>{d.name}</span><b class="num">{fmt(d.far)}</b></li>{/each}</ol>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 번 훑기" />
		<Choice label="수도를 알려 줄 나라" value={few} options={[{ value: '0', label: '없음' }, { value: '1', label: '한국만' }, { value: '8', label: '여덟 곳' }]} onchange={tell} />
		<Choice label="가르칠 도시" value={towns} options={[{ value: 'one', label: '수도만' }, { value: 'four', label: '다섯 나라는 넷씩' }]} onchange={(v) => { towns = v; again(); }} />
	{/snippet}

	{#snippet now()}
		{#if !now_.age}
			<p>점 {now_.names.length}개를 아무 데나 흩어 놓았고, ‘수도’ 화살표도 아직 아무 방향입니다. {base}에 댄 화살표 끝에서 가장 가까운 점은 <b>‘{hit}’</b>입니다. 재생을 누르면 사실 {facts.length}개를 배웁니다.</p>
		{:else}
			<p>‘수도’ 화살표를 {base}에 대니 끝에서 가장 가까운 점은 <b>‘{hit}’</b>입니다(거리 <b class="num">{fmt(near[0].far)}</b>). {#if hit === truth}{hid(base) ? '가르치지 않은 사실인데 맞았습니다.' : '가르친 사실입니다.'}{:else}진짜 수도인 ‘{truth}’까지는 {fmt(now_.miss(base))} 떨어져 있습니다.{/if}</p>
			<p>사실 {facts.length}개를 <b class="num">{now_.age}</b>번 훑었습니다. {#if covered.length}수도를 가려 둔 {covered.length}곳 {#if good === covered.length}<b>모두</b>{:else}가운데 <b class="num">{good}</b>곳{/if}에서 화살표 끝이 진짜 수도에 가장 가깝습니다.{:else}가려 둔 수도가 없습니다.{/if}{#if others.length}{' '}{others.map((k) => `‘${k.split('|')[0]}의 말’`).join(', ')}도 가려 두었습니다.{/if}{#if run.done && base === '한국' && !hid('한국') && hid('일본')}{' '}주황 화살표를 ‘일본’으로 끌어 보세요.{/if}</p>
			{#if crowd.length}<p>{crowd.join(', ')} 사이의 거리는 평균 <b class="num">{fmt(now_.apart(crowd), 3)}</b>입니다. 수도끼리는 평균 {fmt(now_.apart(ALL.map(capital)))} 떨어져 있습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>사실 하나를 (한국, 수도, 서울)처럼 세 칸으로 적습니다. 나라와 도시와 말은 지도 위의 점이 되고, ‘수도’ 같은 관계는 화살표가 됩니다. 앞 점에 화살표를 대었을 때 끝이 뒤 점에 가까우면 맞는 사실로 봅니다. 배울 때는 맞는 사실의 화살표 끝과 뒤 점을 당기고, ‘한국의 수도는 로마’처럼 한 칸을 아무거나로 바꾼 사실은 밀어냅니다.</p>
		<p>화살표는 관계마다 하나뿐이라 열여섯 나라가 함께 씁니다. 그래서 점들이 화살표에 맞춰 자리를 옮깁니다. 나라에서 말로, 도시에서 말로 가는 화살표가 정해지면 나라에서 수도로 가는 방향도 나라마다 같아집니다. 처음 자리를 400번 바꿔 배우니 가려 둔 수도의 96%를 맞혔습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\model{h}+\hand{r}&=\model{(\live{a}{0},\,\live{b}{0})}+\hand{(\live{c}{0},\,\live{d}{0})}\\&=(\live{e}{0},\,\live{f}{0})\\d&=\lVert\model{h}+\hand{r}-\model{t}\rVert=\live{g}{0}\end{aligned}`} live={{ a: fmt(tail[0]), b: fmt(tail[1]), c: fmt(r[0]), d: fmt(r[1]), e: plus(tail[0], r[0]), f: plus(tail[1], r[1]), g: fmt(Math.hypot(tip[0] - now_.at(truth)[0], tip[1] - now_.at(truth)[1])) }} say="앞 점 h에 관계 화살표 r을 더한 곳에서 뒤 점 t까지의 거리 d">
			<span class="k-model">h</span>는 {base}의 자리, <span class="k-hand">r</span>은 ‘수도’ 화살표, <span class="k-model">t</span>는 {truth}의 자리 <span class="nb">{pair(now_.at(truth))}</span>입니다. 화살표 끝에서 t까지의 거리 d가 짧을수록 맞는 사실로 봅니다.
		</Formula>
		<Formula html={tex`\begin{aligned}L=\max\big(0,\ 0.4&+d(h+r,\,t)\\&-d(h'+r,\,t')\big)\end{aligned}`} say="손실 L은 0.4에 맞는 사실의 거리를 더하고 틀린 사실의 거리를 뺀 값이며, 0보다 작으면 0으로 한다">
			′가 붙은 것은 앞이나 뒤를 아무거나로 바꾼 틀린 사실입니다. 맞는 사실의 거리가 틀린 사실보다 0.4 넘게 짧으면 손실 L이 0이라 그대로 둡니다. 아니면 점과 화살표를 조금씩 옮깁니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="‘수도’ 화살표 끝에서 진짜 수도까지의 거리" series={[...(covered.length < ALL.length ? [{ name: '알려 준 나라', tone: 'model' as const, data: trace.map((t) => t.told) }] : []), ...(covered.length ? [{ name: '가려 둔 나라', tone: 'model' as const, dash: true, data: trace.map((t) => t.veiled) }] : [])]} x={[0, LAP]} zero xlabel="사실을 훑은 횟수" ylabel="떨어진 거리(평균)" />
	{/snippet}

	{#snippet limit()}
		<p>화살표 하나는 한 곳만 가리킵니다. ‘일본에 있는 도시’나 ‘말이 일본어인 도시’처럼 답이 여럿이면 답들이 한곳에 겹쳐 구별되지 않습니다. 다섯 나라에 도시를 넷씩 가르치고 처음 자리를 바꿔 가며 300번 다시 배워 보니, 그 가운데 수도를 가려 둔 네 나라에서는 맞힌 비율이 25%로, 도시 넷 가운데 하나를 찍은 것과 같았습니다.</p>
		<p>지도에 그대로 찍으려고 점마다 숫자를 두 개만 두었습니다. 점들이 한없이 퍼지지 않게 논문은 점의 벡터마다 길이를 1로 맞추고, 여기서는 네모 안에 가둡니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2013년 보르드와 동료들이 아주 큰 지식 데이터베이스에도 쓸 수 있는 단순하고 배우기 쉬운 모델을 만들려고 TransE를 발표했습니다. 이들은 100만 개의 대상과 2만 5천 가지 관계가 든 자료로 학습해 보였습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 10px 22px; align-items: start; }
	.cap { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.cap small { margin-left: 4px; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.hint { margin: 6px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.lands { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 12px; }
	.lands button { min-height: 36px; padding: 0 6px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; font-weight: 550; cursor: pointer; }
	.lands button:hover { border-color: var(--ink); }
	.lands i { margin-left: 2px; font-style: normal; font-weight: 700; color: var(--err-ink); }
	.lands .ok i { color: var(--good-ink); }
	.lands .told { box-shadow: inset 0 -3px 0 var(--model); }
	.lands .on { border-color: var(--hand); outline: 1.5px solid var(--hand); color: var(--hand-ink); font-weight: 700; }
	.facts, .near { list-style: none; margin: 0 0 12px; padding: 0; }
	.facts button { display: grid; grid-template-columns: 4.6em 1fr 4.8em 3.4em; align-items: center; width: 100%; min-height: 36px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--rule); background: none; color: var(--ink); font-size: 14px; text-align: left; cursor: pointer; }
	.facts button:hover { background: var(--paper2); }
	em { font-style: normal; color: var(--ink2); }
	.facts b { text-align: right; font-weight: 600; color: var(--model-ink); }
	.facts .off { color: var(--ink3); } .facts .off em, .facts .off b { color: var(--ink3); }
	.near li { display: flex; justify-content: space-between; padding: 3px 2px; font-size: 14px; color: var(--ink2); }
	.near li:first-child { color: var(--ink); font-size: 16px; font-weight: 650; }
	.near .yes span { text-decoration: underline; text-decoration-color: var(--good); text-decoration-thickness: 2.5px; text-underline-offset: 3px; }
	.nb { white-space: nowrap; }
	@media (max-width: 640px) { .two { grid-template-columns: minmax(0, 1fr); } }
</style>
