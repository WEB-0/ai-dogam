<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Toggle, Btn, Formula, M, Runner, tex, itex, rng, fmt, alpha, mark, text, type Scale } from '#kit';
	import { SHAPES, draw as pick, noise, onShape, perGroup } from '../../worlds/dots/shapes';
	import { clearing, ddpm, guess, when, type FieldKey, type Trip } from '../../worlds/dots/field';
	import { FRAME, chosen, cloud, specks, track } from '../../worlds/dots/paint';
	import { LEVELS, SPLITS, asked, breadth, cloudAt, mixed, mixing, placeOf, whereabouts } from './algo';

	const N = 400;
	let shape = $state<'heart' | 'ring'>('heart');
	let seed = $state(3);
	let split = $state<number>(20);
	/** 시간. −1 진짜 점, 0 모두 잡음(여기서 점을 새로 뿌린다), 1 다 걷은 뒤 */
	let time = $state(-1);
	let me = $state(126);
	let hint = $state(false);
	/** 점을 새로 뿌리기 전에 고른 점이 앉았던 자리 */
	let last = $state.raw<[number, number] | null>(null);
	let wait = 0, stop = 1;

	const net = $derived<FieldKey>(shape === 'heart' ? 'denoise-heart' : 'denoise-ring');
	const name = $derived(shape === 'heart' ? '하트' : '여덟 무리');
	const real = $derived(mixing(pick(SHAPES[shape], N, rng(11), true), rng(12)));
	const trips = $derived.by(() => { const start = noise(N, seed); return SPLITS.map((n) => clearing(net, start, n)); });
	const back = $derived(time >= 0);
	const s = $derived(1 - Math.abs(time));
	const truth = $derived(mixed(real, s));
	const clouds = $derived(trips.map((t) => (back ? cloudAt(t, s) : t.start)));
	const at = $derived(SPLITS.indexOf(split as 20));
	const now0 = $derived(back ? clouds[at] : truth);
	const seat = $derived(placeOf(split, s));
	const on = $derived(clouds.map((c) => onShape(SHAPES[shape], c)));
	const onReal = $derived(onShape(SHAPES[shape], truth));

	/* 모델이 짐작한 원래 자리. 한 번 걷는 동안에는 바뀌지 않는다. 걷기 시작할 때 한 번만 묻기 때문이다 */
	const hunch = $derived.by(() => {
		if (back) return seat.k < split ? asked(trips[at], seat.k) : null;
		return hint && s > 0 ? guess(net, truth, Math.sqrt(1 - s * s), s).from : null;
	});
	const narrowed = $derived(back && hunch ? breadth(hunch) / breadth(real[0]) : 1);
	const nextMix = $derived(ddpm(1 - Math.min(split, (back ? seat.k : 0) + 1) / split));
	const times = (n: number) => (n === 1 ? '한 번에' : `${n}번에 나누어`);

	const run = new Runner({
		rate: 60,
		step() {
			if (time < 0) { time = Math.min(0, time + 1 / 100); if (time === 0) wait = 36; }
			else if (wait > 0) { wait--; warm(); warm(); }
			else { time = Math.min(1, time + 1 / (split === 1 ? 120 : 220)); if (stop < 1 && time >= stop) { stop = 1; run.pause(); } }
			return time < 1;
		},
		reset() { time = -1; wait = 0; stop = 1; last = null; }
	});
	function seek() { run.pause(); wait = 0; stop = 1; run.count = 1; run.done = time >= 1; }
	/** 뿌린 점에서부터 걷는다. until 이 있으면 그 시간에 멈춘다 */
	function clear(n: number, until = 1) { split = n; time = 0; seek(); wait = 32; stop = until; run.play(); }
	function again(show: boolean) { if (show) { const p = trips[at].get(split); last = [p[2 * me], p[2 * me + 1]]; } else last = null; seed++; clear(split); }
	function choose(p: { x: number; y: number }) { let b = Infinity; for (let i = 0; i < N; i++) { const d = (now0[2 * i] - p.x) ** 2 + (now0[2 * i + 1] - p.y) ** 2; if (d < b) { b = d; me = i; } } last = null; }

	/* 100번 걷는 길은 계산할 것이 많고, 그 절반이 출발하자마자 몰려 있다. 출발을 기다리는 동안과 화면이 쉬는 틈에 가장 덜 나아간 길부터 미리 해 둔다 */
	const done = (t: Trip) => (t.at.length - 1) / t.n;
	function warm(): boolean { const t = trips.reduce((a, b) => (done(b) < done(a) ? b : a)); if (t.full) return false; t.get(t.at.length); return true; }
	$effect(() => {
		void trips; let id: ReturnType<typeof setTimeout>;
		const work = () => { if (run.playing) id = setTimeout(work, 300); else if (warm()) id = setTimeout(work, 8); };
		id = setTimeout(work, 500);
		return () => clearTimeout(id);
	});

	function big(g: CanvasRenderingContext2D, q: Scale) {
		const c = q.c, p = now0, tone = back ? c.model : c.good, ask = hint ? hunch : null;
		if (time === 1) cloud(g, q, real[0], alpha(c.good, 0.28), 2.4);
		if (ask) {
			g.lineWidth = 1; g.strokeStyle = alpha(c.model, 0.45);
			g.beginPath(); for (let i = 0; i < N; i += 4) { g.moveTo(q.x(p[2 * i]), q.y(p[2 * i + 1])); g.lineTo(q.x(ask[2 * i]), q.y(ask[2 * i + 1])); } g.stroke();
		}
		if (ask) cloud(g, q, p, alpha(tone, 0.16), 3); else cloud(g, q, p, tone, 3.2, c.paper);
		if (ask) for (let i = 0; i < N; i += 4) mark(g, q.x(p[2 * i]), q.y(p[2 * i + 1]), 3.2, tone, c.paper);
		if (ask) for (let i = 0; i < N; i += 4) { g.beginPath(); g.arc(q.x(ask[2 * i]), q.y(ask[2 * i + 1]), 3, 0, 7); g.fillStyle = c.paper; g.fill(); g.lineWidth = 1.5; g.strokeStyle = c.model; g.stroke(); }
		/* 고른 점이 지나온 길 */
		const x = p[2 * me], y = p[2 * me + 1], way = [...(back ? trips[at].at.slice(0, seat.k + 1) : real.slice(0, Math.floor(s * LEVELS) + 1)).map((w) => [w[2 * me], w[2 * me + 1]] as const), [x, y] as const];
		track(g, q, way, tone);
		/* 한 번 걷을 때마다 멈춘 자리. 속이 빈 동그라미는 모델의 짐작에만 쓴다 */
		if (back && split <= 20) for (const w of way) mark(g, q.x(w[0]), q.y(w[1]), 3, tone);
		if (last && back) {
			const u = q.x(last[0]), v = q.y(last[1]), left = last[0] < 0;
			g.setLineDash([3, 3]); g.lineWidth = 2; g.strokeStyle = c.hand; g.beginPath(); g.arc(u, v, 8, 0, 7); g.stroke(); g.setLineDash([]);
			text(g, '앞서 앉은 자리', u + (left ? -14 : 14), v, c.ink, { size: 13, align: left ? 'right' : 'left', halo: c.paper });
		}
		if (ask) { track(g, q, [[x, y], [ask[2 * me], ask[2 * me + 1]]], c.model, 1.5); mark(g, q.x(ask[2 * me]), q.y(ask[2 * me + 1]), 4.5, c.paper, c.model); }
		chosen(g, q, x, y, tone);
	}

	const curve = (i: 0 | 1) => Array.from({ length: 51 }, (_, k) => [k * 20, ddpm(k / 50)[i]] as const);
	const keepLine = curve(0), noiseLine = curve(1);
	let wide = $state(0);
	const narrow = $derived(wide > 0 && wide < 560);
	const mine = $derived([now0[2 * me], now0[2 * me + 1]] as const);
	const groups = $derived(shape === 'ring' ? perGroup(now0).filter((v) => v >= 12).length : 0);
</script>

<Sim
	legend={[{ tone: 'good', text: '진짜 점' }, { tone: 'model', text: '모델이 옮기는 점' }, { tone: 'hand', text: '고른 점과 지나온 길 (다른 점을 눌러 바꾸기)', mark: 'ring' }, ...(hint && hunch ? [{ tone: 'model' as const, text: '모델이 짐작한 원래 자리', mark: 'ring' as const }] : [])]}
	predict={{
		ask: '아무 데나 뿌린 점 400개에서 잡음을 한 번에 다 걷어 내면 무엇이 나올까요?',
		options: ['하트가 더 빨리 나온다', '조금 흐릿한 하트가 나온다', '하트 한가운데에 뭉친 덩어리가 나온다'],
		answer: 2,
		because: '잡음뿐인 점을 보고는 원래 어느 그림이었는지 알 길이 없습니다. 덜 틀리려면 모든 그림의 평균을 답해야 하는데, 하트의 평균은 텅 빈 한가운데입니다.',
		check: '‘섞고 걷어 내기’가 끝나면 ‘1번’ 칸과 ‘20번’ 칸을 견주어 보세요.'
	}}
	change={{ from: 'gan', text: '가려내는 쪽과 겨루는 대신, 진짜에 잡음을 섞어 놓고 무엇이 섞였는지 맞히는 문제로 배웁니다.' }}
	tries={[
		{ title: '한 번에 다 걷기', look: '점들이 곧장 하트 한가운데로 모여 한 덩어리가 됩니다. 하트 위에 앉은 점은 하나도 없습니다.', run: () => { shape = 'heart'; seed = 3; hint = false; last = null; clear(1); } },
		{ title: '모델의 짐작을 켜고 중간에 멈추기', look: '선 끝의 동그라미가 모델이 짐작한 원래 자리입니다. 처음에는 모두 한가운데였다가 이만큼 갈라졌습니다. 시간 손잡이를 앞뒤로 끌어 보면 잡음이 짙을수록 짐작이 가운데로 모입니다.', run: () => { shape = 'heart'; seed = 3; hint = true; last = null; clear(20, 0.3); } },
		{ title: '점을 새로 뿌려 다시 걷기', look: '하트는 또 나오지만 고른 점은 앞서 앉은 자리(점선 고리)와 다른 곳에 앉습니다. 뿌린 점 속에 정해진 그림이 숨어 있던 것이 아닙니다.', run: () => { shape = 'heart'; hint = false; split = 20; again(true); } },
		{ title: '여덟 무리로 바꾸기', look: 'GAN에서 만드는 쪽을 10번씩 배우게 했을 때 점이 한곳에 몰리던 그 모양입니다. 여기서는 여덟 무리에 모두 점이 앉습니다.', run: () => { shape = 'ring'; seed = 3; hint = false; last = null; clear(20); } }
	]}
	pre="점을 옮기는 신경망의 가중치(진짜 점으로 미리 배워 둔 것)"
>
	{#snippet intro()}
		<p>여기서는 점 하나가 그림 한 장입니다. 사진은 숫자 수십만 개지만 이 점은 가로와 세로, 두 개뿐입니다. 진짜 그림은 모두 하트 위에 있습니다. 아무 데나 뿌린 점을 하트 위로 옮기면 새 그림이 한 장 생깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="show" bind:clientWidth={wide}>
			<div>
				<p class="cap">{#if time === -1}<b>진짜 {name}</b>{:else if !back}<b>잡음 섞기</b> 진짜 {name}에서 시작{:else if time === 0}<b>새로 뿌린 점</b> 앞의 점은 모두 버렸습니다{:else if time < 1}<b>잡음 걷기</b> 새로 뿌린 점에서 {times(split)}{:else}<b>다 걷은 뒤</b> {times(split)} 걷은 결과{/if}<button type="button" class="swap" onclick={() => { shape = shape === 'heart' ? 'ring' : 'heart'; last = null; }}>{shape === 'heart' ? '여덟 무리로' : '하트로'} 바꾸기</button></p>
				<Plot {...FRAME} square axes={false} maxHeight={narrow ? 250 : 400} label="{back ? '모델이 옮기는' : '진짜'} 점 400개. 잡음의 세기 {fmt(s)}" draw={big} onpress={choose} cursor="pointer" />
			</div>
			<div>
				<p class="cap"><b>몇 번에 나누어 걷을까</b> 눌러서 고르기</p>
				<div class="grid">
					{#each SPLITS as n, i (n)}
						<button type="button" class={{ on: split === n }} aria-pressed={split === n} onclick={() => (split = n)}>
							<Plot {...FRAME} square axes={false} maxHeight={narrow ? 84 : 104} label="{times(n)} 걷는 점들" draw={(g, q) => specks(g, q, clouds[i], q.c.model)} />
							<span class="n">{n}번</span><span class="num">{time === 1 ? `${Math.round(on[i] / 4)}%` : ''}</span>
						</button>
					{/each}
					<div class="real">
						<Plot {...FRAME} square axes={false} maxHeight={narrow ? 84 : 104} label="진짜 점에 같은 세기의 잡음을 섞은 모습" draw={(g, q) => specks(g, q, truth, q.c.good)} />
						<span class="n">진짜</span><span class="num">{time === 1 ? `${Math.round(onReal / 4)}%` : ''}</span>
					</div>
				</div>
				<p class="note">{time === 1 ? `%는 ${name} 위에 앉은 점의 비율` : back ? '여섯 칸 모두 잡음의 세기가 같을 때' : '다섯 칸은 같은 점에서 출발을 기다리는 중'}</p>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="섞고 걷어 내기" step={false} />
		<Btn onclick={() => again(time === 1)}>새로 뿌리기</Btn>
		<Slider label="시간" bind:value={time} min={-1} max={1} step={0.01} f={(v) => (v === -1 ? '진짜 점' : v < 0 ? `섞는 중, 잡음 ${fmt(1 + v)}` : v === 0 ? '모두 잡음' : v < 1 ? `걷는 중, 잡음 ${fmt(1 - v)}` : '다 걷음')} ends={['진짜 점', '모델이 만든 점']} onchange={seek} />
		<Toggle label="모델의 짐작 보기" bind:checked={hint} />
	{/snippet}

	{#snippet now()}
		{#if time === -1}
			<p>{name} 모양으로 놓인 진짜 점 400개입니다. ‘섞고 걷어 내기’를 누르면 먼저 잡음을 섞어 흩뜨리고, 그다음 새로 뿌린 점에서 잡음을 걷습니다.</p>
		{:else if !back}
			<p>진짜 점에 잡음을 섞는 중입니다. 잡음의 세기는 <b class="num">{fmt(s)}</b>이고, {name} 위에 남은 점은 <b class="num">{onReal}</b>개입니다.</p>
			<p>모델은 이런 점을 보고 섞인 잡음과 원래 자리를 알아맞히는 연습을 했습니다.</p>
		{:else if time === 0}
			<p>{name}에서 온 점은 모두 버리고 400개를 아무 데나 새로 뿌렸습니다. 이 안에 {name}는 숨어 있지 않습니다.</p>
		{:else if time < 1}
			<p>잡음의 세기가 <b class="num">{fmt(s)}</b>까지 줄었습니다. {split === 1 ? '처음에 한 번 물은 답으로 곧장 가는 중입니다.' : `${split}번 가운데 ${seat.k + 1}번째로 잡음을 걷는 중입니다.`}</p>
			<p>모델이 짐작한 원래 자리는 진짜 {name}의 <b class="num">{Math.round(narrowed * 100)}</b>% 크기로 퍼져 있습니다. {narrowed < 0.35 ? '거의 모두 한가운데를 답했습니다.' : narrowed < 0.85 ? '답이 갈라지는 중입니다.' : '저마다 다른 자리를 답했습니다.'}</p>
		{:else}
			<p>{times(split)} 걷었더니 400개 가운데 <b class="num">{on[at]}</b>개가 {name} 위에 앉았습니다.{shape === 'ring' ? ` 점이 앉은 무리는 여덟 가운데 ${groups}개입니다.` : ''}</p>
			<p>{split === 1 ? '모두 같은 답, 곧 평균 자리로 갔습니다.' : split === 100 ? `20번이면 ${on[3]}개입니다. 계산은 다섯 배로 늘었습니다.` : `한 번에 걷으면 ${on[0]}개입니다.`} 주황 고리의 점은 {whereabouts(...mine)}에 있습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>배울 때는 진짜 점에 잡음을 섞어 놓고 <b>무엇이 섞였는지</b> 맞히게 합니다. 우리가 섞었으니 정답을 압니다. 섞인 잡음을 알면 그만큼 빼서 원래 자리도 구합니다. 옅은 잡음부터 짙은 잡음까지 고루 연습합니다.</p>
		<p>그릴 때는 아무 데나 뿌린 점에서 시작합니다. 모델이 섞인 잡음을 짐작하면 다 빼지 않고 <b>조금만</b> 뺍니다. 점이 조금 옮겨 갔으니 다시 묻고, 또 조금 뺍니다.</p>
		<p>잡음이 짙을 때 모델의 짐작은 모든 그림의 평균이라 흐릿합니다. 하트 쪽으로 조금 다가가면 어디서 온 점인지 좁혀지고 짐작도 또렷해집니다. 그래서 한 번에 가지 않고 나누어 갑니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`x_t=\sqrt{\bar\alpha_t}\,\good{x_0}+\sqrt{1-\bar\alpha_t}\,\varepsilon=\live{a}{0.00}\,\good{x_0}+\live{s}{1.00}\,\varepsilon`} live={{ a: fmt(Math.sqrt(1 - s * s)), s: fmt(s) }} say="잡음이 섞인 자리는, 진짜 자리에 남은 몫을 곱하고 잡음에 잡음의 몫을 곱해 더한 값">
			섞는 식입니다. <M t={itex`\good{x_0}`} />는 <span class="k-good">진짜 점</span>의 자리, <M t={itex`\varepsilon`} />은 잡음(아무 데나 찍은 점), <M t={itex`x_t`} />는 둘을 섞은 자리입니다. <M t={itex`\bar\alpha_t`} />는 섞을수록 1에서 0으로 줄어드는 수라서, 앞 숫자는 작아지고 뒤 숫자, 곧 잡음의 세기는 커집니다.
		</Formula>
		<Formula html={tex`x_{\text{다음}}=\live{a}{1.00}\,\model{\hat x_0}+\live{s}{0.00}\,\model{\hat\varepsilon}`} live={{ a: fmt(nextMix[0]), s: fmt(nextMix[1]) }} say="다음 자리는, 모델이 짐작한 원래 자리와 짐작한 잡음을 다시 섞은 값">
			걷는 식입니다. 모델이 짐작한 <span class="k-model">원래 자리</span>와 <span class="k-model">잡음</span>을, 이번에는 잡음을 조금 덜 섞어 다시 합칩니다. 한 번에 걷으면 두 수가 1과 0이라 첫 짐작 자리로 곧장 갑니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="1,000번에 나누어 섞는 동안 진짜 자리와 잡음의 몫" x={[0, 1000]} y={[0, 1]} xlabel="잡음을 섞은 횟수" ylabel="세기" series={[{ name: '남은 진짜 자리', data: keepLine, tone: 'good' }, { name: '잡음', data: noiseLine, tone: 'ink2' }]} vline={s > 0 && s < 1 ? { at: 1000 * when(s), text: '지금' } : undefined} />
		<p class="cap2">2020년 DDPM이 쓴 차례입니다. 절반쯤 섞으면 거의 다 잡음이라, 거꾸로 걷을 때 앞쪽 절반은 별로 달라지는 것이 없습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>그림 한 장을 그리려면 걷는 횟수만큼 신경망을 계산해야 합니다. 크기가 같은 신경망으로 한 번에 그리는 GAN과 견주면, 20번에 나눌 때 20배가 듭니다.</p>
		<p>2020년의 방법은 걷을 때마다 새 잡음을 조금 보태서 시작이 같아도 결과가 달라지는데, 여기서는 길이 잘 보이도록 새 잡음 없이 걷는 방법(DDIM)을 썼습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2015년 3월 솔딕스타인 연구팀이 물리학의 비평형 통계역학에서 생각을 얻어 발표했습니다. 자료의 모양을 천천히 허문 다음, 그 과정을 되돌리는 법을 배우게 했습니다. 2020년에는 호, 제인, 아빌이 U-Net을 써서 품질 좋은 그림을 만드는 DDPM을 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.show { display: grid; gap: 14px 22px; }
	@media (min-width: 760px) { .show { grid-template-columns: minmax(0, 1.72fr) minmax(0, 1fr); } }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 1.4em; }
	.cap b { color: var(--ink); margin-right: 4px; }
	.swap { float: right; min-height: 34px; margin-block: -7px; padding: 0 4px; border: 0; background: none; font-size: 14px; font-weight: 500; color: var(--ink2); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.swap:hover { color: var(--ink); }
	.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
	@media (min-width: 760px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; } }
	.grid > * { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: baseline; padding: 2px 2px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; }
	.grid > * > :global(:first-child) { grid-column: 1 / 3; min-width: 0; }
	.grid button { cursor: pointer; }
	.grid button:hover { border-color: var(--ink3); }
	.grid button.on { border-color: var(--hand); }
	.grid .real { border-style: dashed; }
	.n { padding-left: 5px; font-weight: 650; }
	.grid .num { padding-right: 5px; color: var(--ink2); }
	.note { margin: 6px 0 0; font-size: 13px; color: var(--ink2); }
	.cap2 { margin: 6px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
