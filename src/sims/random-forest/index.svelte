<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Btn, Formula, Runner, tex, contours, fmt, int, josa, mean, pct, rgba, text, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import Plane from '../../worlds/trees/Plane.svelte';
	import { dots } from '../../worlds/trees/paint';
	import { ALL, FRESH, LEARN, SEX, WORLD } from '../../worlds/trees/sexed';
	import { Grove } from './algo';
	import Maps from './Maps.svelte';

	const NX = 152, NY = 112, MOST = 100, START = { x: 3800, y: 196 };
	let seed = $state(1);
	let varied = $state(true);
	let n = $state(1);
	let me = $state.raw(START);
	let picked = $state<number | null>(null);

	/* 심은 숲은 그대로 두었다가 다시 쓴다 */
	const planted = new Map<string, Grove>();
	const wood = $derived.by(() => {
		const key = varied ? String(seed) : 'same';
		let g = planted.get(key);
		if (!g) { if (planted.size > 8) planted.clear(); planted.set(key, (g = new Grove({ d: ALL, learn: LEARN, fresh: FRESH, world: WORLD, seed, habit: { redraw: varied, lottery: varied }, NX, NY }))); }
		return g;
	});
	const run = new Runner({ rate: 10, step() { n++; return n < MOST; }, reset() { n = 1; varied = true; picked = null; me = START; } });
	function set(k: number) { run.pause(); n = k; run.count = k - 1; run.done = k >= MOST; picked = null; }
	function again(k = n) { seed++; varied = true; set(k); }

	const solo = $derived((wood.upTo(n), wood.solo.slice(0, n)));
	const voted = $derived((wood.upTo(n), wood.voted.slice(0, n)));
	const maps = $derived((wood.upTo(n), wood.tiles.slice(0, n)));
	const answers = $derived(wood.answers(n, [me.x, me.y]));
	const male = $derived(answers.reduce((s, v) => s + v, 0));
	const p = $derived(male / n);
	const verdict = $derived(2 * male > n ? 1 : 0);
	const share = $derived.by(() => { let s = 0; return answers.map((v, i) => [i + 1, (s += v) / (i + 1)] as const); });
	/* 떼어 둔 펭귄마다 숲이 한 답 */
	const forestSays = $derived.by(() => { wood.upTo(n); const t = new Map<number, number>(); FRESH.forEach((i, j) => { let s = 0; for (let k = 0; k < n; k++) s += wood.said[k][j]; t.set(i, 2 * s > n ? 1 : 0); }); return t; });
	const best = $derived(solo.indexOf(Math.max(...solo)));
	const better = $derived(solo.filter((v) => v > voted[n - 1]).length);
	/* 표가 한 번도 엇갈리지 않은 몇 그루로는 흔들리는 폭을 어림할 수 없다 */
	const sway = $derived(varied && n < 10 && (male === 0 || male === n) ? '–' : fmt(Math.sqrt((p * (1 - p)) / n), 3));

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const one = picked !== null && picked < n ? picked : null, grid = one === null ? wood.votes(n) : wood.maps[one], full = one === null ? n : 1;
		const tint = [s.c.c1, s.c.c2].map((c) => rgba(c, 1)), off = document.createElement('canvas');
		off.width = NX; off.height = NY;
		const q = off.getContext('2d')!, im = q.createImageData(NX, NY);
		for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
			const v = grid[(NY - 1 - j) * NX + i] / full, c = tint[v > 0.5 ? 1 : 0], k = 4 * (j * NX + i);
			im.data[k] = c[0]; im.data[k + 1] = c[1]; im.data[k + 2] = c[2]; im.data[k + 3] = 20 + 70 * Math.abs(2 * v - 1);
		}
		q.putImageData(im, 0, 0);
		g.imageSmoothingEnabled = true;
		g.drawImage(off, s.l, s.t, s.r - s.l, s.b - s.t);
		contours(g, s, (x, y) => { const i = Math.min(NX - 1, Math.max(0, Math.floor(((x - WORLD[0]) / (WORLD[1] - WORLD[0])) * NX))), j = Math.min(NY - 1, Math.max(0, Math.floor(((y - WORLD[2]) / (WORLD[3] - WORLD[2])) * NY))); return grid[j * NX + i] / full; }, [0.5], s.c.model, 1.75, 3);
		dots(g, s, FRESH, { r: 4, wrong: (i) => (one === null ? forestSays.get(i) : wood.said[one][FRESH.indexOf(i)]) !== ALL.y[i] });
	}
	function drawScores(g: CanvasRenderingContext2D, s: Scale) {
		const m = mean(solo);
		g.strokeStyle = s.c.ink3; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(s.x(1), s.y(m)); g.lineTo(s.r, s.y(m)); g.stroke(); g.setLineDash([]);
		g.fillStyle = s.c.ink3;
		solo.forEach((v, k) => { g.beginPath(); g.arc(s.x(k + 1), s.y(v), k === picked ? 5 : 2.6, 0, 7); g.fill(); });
		g.strokeStyle = s.c.model; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); voted.forEach((v, k) => (k ? g.lineTo(s.x(k + 1), s.y(v)) : g.moveTo(s.x(1), s.y(v)))); g.stroke();
		g.fillStyle = s.c.model; g.strokeStyle = s.c.paper; g.lineWidth = 2; g.beginPath(); g.arc(s.x(n), s.y(voted[n - 1]), 5.5, 0, 7); g.stroke(); g.fill();
		const right = n > 72;
		text(g, `투표 ${pct(voted[n - 1])}`, s.x(n) + (right ? -4 : 10), s.y(voted[n - 1]) - 15, s.c.ink, { weight: 650, align: right ? 'right' : 'left', halo: s.c.paper });
		if (n > 1) text(g, `한 그루씩 채점하면 평균 ${pct(m)}`, right ? s.l + 8 : s.r, s.b - 10, s.c.ink2, { align: right ? 'left' : 'right', halo: s.c.paper });
	}
</script>

<Sim
	legend={[{ tone: 'c1', text: '암컷' }, { tone: 'c2', text: '수컷', mark: 'tri' }, { tone: 'err', text: '틀린 펭귄', mark: 'ring' }, { tone: 'hand', text: '새 펭귄 (끌어서 옮기기)' }, { tone: 'model', text: '투표 결과', mark: 'line' }, { tone: 'ink3', text: '나무 한 그루의 점수' }]}
	predict={{
		ask: '나무 한 그루는 처음 보는 펭귄을 평균 76% 맞힙니다. 백 그루가 투표하면 어떻게 될까요?',
		options: ['평균을 낸 셈이니 그대로 76%쯤이다', '80% 언저리까지 오르고 거기서 멈춘다', '나무를 더할수록 100%에 가까워진다'],
		answer: 1,
		because: '나무마다 다르게 저지르는 실수는 표를 모으면 묻힙니다. 그래서 처음 몇 그루에서 점수가 부쩍 오릅니다. 하지만 나무 대부분이 함께 틀리는 펭귄은 표를 아무리 모아도 틀립니다.',
		check: '‘나무 심기’를 누르고 아래 그래프의 파란 선을 보세요.'
	}}
	change={{ from: 'decision-tree', text: '나무 하나를 공들여 고르지 않고, 조금씩 다르게 배운 나무 여럿에게 묻습니다.' }}
	tries={[
		{ title: '한 그루짜리 숲을 다시 심기', look: '여러 번 눌러 보세요. 그때마다 큰 지도가 통째로 바뀌고 점수도 크게 오르내립니다.', run: () => again(1) },
		{ title: '백 그루짜리 숲을 다시 심기', look: '작은 지도 백 장은 모두 바뀌는데 큰 지도와 점수는 거의 그대로입니다.', run: () => again(MOST) },
		{ title: '백 그루를 똑같이 배우게 하기', look: '작은 지도 백 장이 모두 같고 점수는 처음부터 끝까지 77%입니다. 서로 다른 답이 없으면 투표는 아무 일도 하지 않습니다.', run: () => { varied = false; set(MOST); } },
		{ title: '숲보다 잘 맞힌 나무 찾기', look: '이 숲에서 점수가 가장 높은 나무는 혼자서 86%를 맞힙니다. 백 그루가 투표한 81%보다 높습니다. 다만 떼어 둔 펭귄으로 채점해 보기 전에는 어느 나무가 그럴지 알 수 없습니다.', run: () => { seed = 8; varied = true; set(MOST); picked = best; } }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>‘4,000g보다 무거운가?’ 같은 질문을 이어 펭귄의 암수를 맞히는 나무는, 배운 자료가 조금만 달라져도 전혀 다르게 자랍니다. 그래서 한 그루만 믿지 않고, 조금씩 다른 펭귄으로 배운 여러 그루에게 물어 더 많이 나온 답을 고릅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div>
				<p class="cap">{picked === null || picked >= n ? (n === 1 ? '나무 한 그루의 지도' : `나무 ${n}그루가 투표한 지도`) : `${picked + 1}번 나무가 혼자 그린 지도 (${pct(solo[picked])})`}<span>바탕색이 그 자리의 답</span></p>
				<Plane {draw} aspect={1.36} maxHeight={350} label="떼어 둔 펭귄과 숲이 그린 지도. 바탕색은 그 자리에 있는 펭귄에게 숲이 하는 답" onpress={(q) => (me = { x: Math.round(q.x), y: Math.round(q.y * 2) / 2 })}>
					{#snippet children(s)}
						<Handle {s} x={me.x} y={me.y} label="새 펭귄" onmove={(q) => (me = { x: Math.round(q.x), y: Math.round(q.y * 2) / 2 })} />
					{/snippet}
				</Plane>
			</div>
			<div>
				<p class="cap">나무마다 그린 지도<span>짚으면 크게 보입니다</span></p>
				<Maps tiles={maps} {n} me={[me.x, me.y]} world={WORLD} {picked} onpick={(k) => (picked = k)} label="나무 {n}그루가 저마다 그린 작은 지도" />
				<div class="tally" role="img" aria-label="새 펭귄에 대한 표. 암컷 {n - male}, 수컷 {male}">
					{#if n - male}<span style:flex-grow={n - male} style:--t="var(--c1)"></span>{/if}{#if male}<span style:flex-grow={male} style:--t="var(--c2)"></span>{/if}
				</div>
				<p class="count"><span class={{ win: !verdict }}>암컷 <b class="num">{n - male}</b>표</span><span class={{ win: verdict }}>수컷 <b class="num">{male}</b>표</span></p>
			</div>
		</div>
		<Plot x={[0, 101]} y={[0.6, 0.9]} aspect={3.9} maxHeight={212} xticks={[1, 20, 40, 60, 80, 100]} yticks={[0.6, 0.7, 0.8, 0.9]} fx={int} fy={(v) => pct(v)} grid xlabel="심은 나무 수" ylabel="떼어 둔 133마리를 맞힌 비율" label="나무 수에 따라 맞힌 비율. 지금 {pct(voted[n - 1])}" draw={drawScores} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="나무 심기" step="한 그루 더" />
		<Slider label="나무 수" value={n} min={1} max={MOST} f={(v) => v + '그루'} onchange={set} />
		<Btn onclick={() => again()}>숲 다시 심기</Btn>
	{/snippet}

	{#snippet now()}
		{#if n === 1}
			<p>나무가 한 그루뿐이라 그 나무의 답이 곧 숲의 답입니다. 새 펭귄을 <b>{SEX[verdict]}</b>이라고 답합니다.</p>
			<p>그림의 점은 배울 때 보여 주지 않고 떼어 둔 133마리입니다. 그 가운데 <b class="num">{pct(voted[0])}</b>를 맞힙니다. 가늘고 긴 네모들은 배울 때 본 몇 마리를 맞히려다 생겼습니다.</p>
		{:else if !varied}
			<p>모두 같은 펭귄 200마리를 보고 같은 질문을 골랐습니다. {josa(n + '그루', '이')} 만장일치로 <b>{SEX[verdict]}</b>이라고 답합니다.</p>
			<p>맞힌 비율은 한 그루일 때와 똑같은 <b class="num">{pct(voted[n - 1])}</b>입니다.</p>
		{:else}
			<p>{n}그루 가운데 <b class="num">{verdict ? male : n - male}</b>그루가 새 펭귄을 {SEX[verdict]}으로 보았습니다. 숲의 답은 <b>{SEX[verdict]}</b>입니다.</p>
			<p>떼어 둔 133마리를 투표로는 <b class="num">{pct(voted[n - 1])}</b> 맞힙니다. 한 그루씩 따로 채점하면 평균 {pct(mean(solo))}입니다.{#if n >= 30 && better > 0}&ensp;투표보다 잘 맞힌 나무도 {josa(better + '그루', '이')} 있습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>나무를 심을 때마다 배울 펭귄을 다시 뽑습니다. 200마리에서 한 마리를 뽑고 도로 넣기를 200번 하므로, 어떤 펭귄은 여러 번 들어가고 셋에 하나쯤은 빠집니다. 질문을 고를 때도 몸무게와 날개 길이 가운데 하나를 제비로 뽑아 그것만 살펴봅니다. 그래서 나무마다 지도가 다릅니다.</p>
		<p>답할 때는 모든 나무가 한 표씩 던집니다. 한두 그루만 가진 이상한 네모는 표에서 지고, 많은 나무가 함께 그은 경계만 남습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\hat p}=\frac{1}{\hand{B}}\sum_{b=1}^{\hand{B}}h_b(x)=\frac{\live{a}{00}}{\hand{\live{n}{000}}}=\model{\live{p}{0.00}}`} live={{ a: male, n, p: fmt(p) }} say="p는 나무 B그루의 답을 모두 더해 B로 나눈 값">
			b번째 나무의 답이 h<sub>b</sub>입니다. 새 펭귄을 수컷으로 보면 1, 암컷으로 보면 0입니다. 평균이 0.5보다 크면 숲은 수컷이라고 답합니다.
		</Formula>
		<Formula html={tex`\sqrt{\frac{\model{\hat p}\,(1-\model{\hat p})}{\hand{B}}}=\live{e}{0.000}`} live={{ e: sway }} say="p 곱하기 1 빼기 p를 나무 수 B로 나누고 제곱근을 씌운 값">
			숲을 새로 심을 때마다 그 비율이 흔들리는 폭을 어림한 값입니다.{#if sway === '–'}&ensp;표가 아직 엇갈린 적이 없어 어림할 수 없습니다.{/if}&ensp;나무를 <b>네 배</b>로 늘려야 흔들림이 절반이 됩니다. 뒤로 갈수록 한 그루 더 심는 보람이 작아지는 까닭입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="새 펭귄을 수컷으로 본 나무의 비율" height={250} x={[0, 100]} y={[0, 1]} fy={(v) => pct(v)} fx={(v) => String(Math.round(v))} xlabel="심은 나무 수" ylabel="새 펭귄을 수컷으로 본 나무의 비율" series={[{ name: '수컷 표의 비율', data: share, tone: 'model' }]} hline={{ at: 0.5, text: '절반' }} />
	{/snippet}

	{#snippet limit()}
		<p>백 그루에 든 질문을 모두 더하면 삼천 개가 넘어서, 왜 그렇게 답했는지 한 그루짜리 나무처럼 따라가 볼 수 없습니다.</p>
		<p>이 자료에서는 나무 한 그루도 질문을 세 번만 하고 멈추면 81%를 맞힙니다. 숲이 나은 점은 어디서 멈출지 고르지 않고 끝까지 길러도 그만큼 맞힌다는 데 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1994년 통계학자 리오 브라이먼은 자료를 다시 뽑아 여러 번 배우게 하는 ‘배깅’을 보고서로 내놓았습니다. 이듬해 벨 연구소의 틴 캄 호는 나무마다 특징을 일부만 보여 주는 숲으로 손글씨 숫자를 읽었습니다. 브라이먼은 2001년에 질문마다 특징을 제비로 뽑는 방법까지 더해 ‘랜덤 포레스트’를 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 6px 28px; align-items: start; margin-bottom: 8px; }
	.cap { margin: 0 0 6px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	.cap span { margin-left: 10px; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.tally { display: flex; gap: 2px; height: 20px; margin-top: 14px; }
	.tally span { background: var(--t); min-width: 2px; }
	.count { display: flex; justify-content: space-between; margin: 5px 0 0; font-size: 15px; line-height: 1.5; color: var(--ink2); }
	.win { color: var(--ink); font-weight: 650; }
	@media (max-width: 640px) { .two { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
</style>
