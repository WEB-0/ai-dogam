<script lang="ts">
	import { Sim, Plot, Player, Slider, Toggle, Formula, M, Runner, tex, itex, fmt, int, pct, mark, text, type Scale } from '#kit';
	import { orbit, rayAt, side, wrap, type Pose } from '../../worlds/space/camera';
	import { off, spots } from '../../worlds/space/photos';
	import { CM, photo, SPACE_SOURCE, touch } from '../../worlds/space/scene';
	import { beam, NUMBERS } from '../../worlds/space/net';
	import { done, march } from '../../worlds/space/volume';
	import { differ } from '../../worlds/space/compare';
	import Picture from '../../worlds/space/Picture.svelte';
	import Spots from '../../worlds/space/Spots.svelte';
	import View, { type Paint } from '../../worlds/space/View.svelte';
	import Ray from './Ray.svelte';
	import { books, draw, KINDS, net, SPIN, STILL, sweep, title, TURN, type Books, type Kind } from './algo';

	const START: Pose = { az: 0, el: 25 }, FIRST = { x: 0.3, y: 0.55 };
	let kind = $state<Kind>(2);
	let pose = $state.raw<Pose>(START);
	let pick = $state.raw<{ x: number; y: number } | null>(FIRST);
	let show = $state(false);

	/* 신경망마다 모형의 자리를 하나하나 물어 표에 적는다. 화면이 멈추지 않게 조금씩 나누어 하고, 도는 동안에는 그림에 자리를 내준다 */
	let vols = $state.raw<Books>({}), alive = $state(false);
	function bit<T>(job: Generator<T | null, unknown>, got: (v: T) => void, rest: number) {
		let id: ReturnType<typeof setTimeout>;
		const work = () => {
			for (const t = performance.now(); performance.now() - t < 12; ) { const r = job.next(); if (r.done) return; if (r.value) { got(r.value); break; } }
			id = setTimeout(work, moving ? rest : 0);
		};
		id = setTimeout(work, 0);
		return () => clearTimeout(id);
	}
	$effect(() => { alive = true; return bit(books(() => kind), ([k, v]) => (vols = { ...vols, [k]: v }), 12); });
	/* 표를 다 적고 그래프가 가까이 오면, 한 바퀴 돌며 얼마나 다른지 잰다 */
	let round = $state.raw<Record<Kind, number[]> | null>(null), close = $state(false);
	const full = $derived(KINDS.every((k) => { const v = vols[k]; return v && done(v); }));
	$effect(() => { if (full && close) return bit(sweep(vols as Required<Books>, START.el), (r) => (round = r), 40); });
	function watch(e: HTMLElement) { const o = new IntersectionObserver((r) => { if (r.some((q) => q.isIntersecting)) { close = true; o.disconnect(); } }, { rootMargin: '900px' }); o.observe(e); return () => o.disconnect(); }

	/* 움직이는 동안에는 작은 그림들을 더 작게 그린다 */
	let moving = $state(false);
	$effect(() => { void pose; moving = true; const id = setTimeout(() => (moving = false), 220); return () => clearTimeout(id); });
	const size = $derived(moving ? SPIN : STILL);
	const real = $derived(alive ? photo(pose, ...size) : null);
	/* 사진 수마다 그림 한 장과, 실제와 다른 곳. 표를 곱게 다 적기 전에는 견주지 않는다 */
	const cells = KINDS.map((k) => {
		const v = $derived(vols[k]);
		const shot = $derived(v && alive ? draw(v, pose, size[0], size[1]) : null);
		const gap = $derived(v && done(v) && shot && real ? differ(shot.data, real.data) : null);
		return { k, get shot() { return shot; }, get gap() { return gap; } };
	});
	const gap = $derived(cells.find((c) => c.k === kind)!.gap);
	const volume = $derived(vols[kind]);
	const paint = $derived.by<Paint | null>(() => { const v = volume; return v ? (cam, w, h, out, y0, y1) => march(v, cam, w, h, out, y0, y1) : null; });
	const mask = $derived(show && gap ? { data: gap.mask, w: size[0], h: size[1] } : null);

	/* 고른 점에서 나간 빛줄기 하나 */
	const cam = $derived(orbit(pose)), way = $derived(rayAt(cam, pick!.x, pick!.y));
	const ray = $derived(beam(net(kind), cam, pick!.x, pick!.y));
	const hit = $derived(touch(cam.e, way));
	const reach = $derived(ray.half ?? ray.to), goal = $derived(reach ? { x: cam.e[0] + reach * way[0], y: cam.e[1] + reach * way[1] } : null);
	/* 그 줄기에서 색을 가장 많이 보탠 자리 */
	const peak = $derived(ray.stops.reduce<(typeof ray.stops)[number] | null>((m, q) => (!m || q.left * q.a > m.left * m.a ? q : m), null));
	const where = $derived(peak ? cam.e.map((v, i) => (v + peak.t * way[i]) * CM) : null);

	/* 한 바퀴 돌기 */
	let left = 360;
	const run = new Runner({
		rate: 30,
		step() { const d = Math.min(1.2, left); left -= d; pose = { az: wrap(pose.az + d), el: pose.el }; if (left <= 0.001) { run.pause(); left = 360; queueMicrotask(() => (run.count = 0)); } },
		reset() { pose = START; pick = FIRST; left = 360; }
	});
	const stop = () => { run.pause(); run.count = 0; left = 360; };
	/** 사진 k 장으로 배운 모델을 az 에서 시작해 by 도만큼 돌며 본다 */
	function go(k: Kind, az: number, by: number, at: { x: number; y: number }) { run.reset(); kind = k; show = false; pick = at; pose = { az, el: 25 }; left = by; run.play(); }

	const near = $derived(off(pose, spots(kind)));
	const percent = (v: number) => Math.round(v * 100);
	const cm = (t: number) => fmt(t * CM, 1);

	const told = $derived.by(() => {
		const real = hit ? `고른 점의 빛줄기는 실제로 ${cm(hit.t)} cm 떨어진 ${hit.name}에 닿습니다.` : '고른 점의 빛줄기는 실제로 아무것에도 닿지 않습니다.', h = ray.half;
		if (h === null) return `${real} 모델에서는 빛의 ${Math.round(ray.rest * 100)}%가 막히지 않고 지나갑니다.`;
		return `${real} 모델에서${hit && Math.abs(h - hit.t) * CM < 0.75 ? '도' : '는'} ${cm(h)} cm에서 빛의 절반이 막힙니다.`;
	});

	const names = ['앞', '오른쪽', '뒤', '왼쪽', '앞'];
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, by = round;
		if (!by) { text(g, '한 바퀴 돌며 재는 중', (s.l + s.r) / 2, (s.t + s.b) / 2, c.ink2, { size: 14, align: 'center', halo: c.paper }); return; }
		const line = (k: Kind, color: string, w: number) => { g.strokeStyle = color; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); by[k].forEach((v, i) => g.lineTo(s.x(TURN[i]), s.y(v))); g.stroke(); };
		const seen = KINDS.filter((k) => k === kind || k !== 'front');
		for (const k of seen) if (k !== kind) line(k, c.ink3, 1.25);
		line(kind, c.model, 2.75);
		/* 이름은 서로 겹치지 않는 방향에 적는다. 거의 겹치는 8장과 32장은 나란히 적는다 */
		if (by[2].length > 41) for (const k of seen) {
			const i = { 2: 12, 4: 41, 8: 30, 32: 30, front: 24 }[k], v = k === 8 || k === 32 ? Math.max(by[8][i], by[32][i]) : by[k][i];
			text(g, title(k), s.x(TURN[i]) + (k === 8 ? -18 : k === 32 ? 18 : 0), s.y(v) - 11, k === kind ? c.model : c.ink2, { size: 13, weight: k === kind ? 700 : 500, align: 'center', halo: c.paper });
		}
		for (const p of spots(kind)) for (const az of p.az ? [p.az] : [0, 360]) mark(g, s.x(az), s.b, 3.6, c.ink, c.paper);
		g.setLineDash([5, 4]); g.lineWidth = 1.75; g.strokeStyle = c.hand; g.beginPath(); g.moveTo(s.x(pose.az), s.t); g.lineTo(s.x(pose.az), s.b); g.stroke(); g.setLineDash([]);
	}
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '사진을 찍은 자리' }, { tone: 'hand', text: '지금 보는 자리' }, { tone: 'hand', text: '고른 점', mark: 'ring' },
		...(show ? [{ tone: 'err' as const, text: '실제와 색이 뚜렷이 다른 곳', mark: 'area' as const }] : [])
	]}
	predict={{
		ask: '집 앞에서 한 장, 뒤에서 한 장, 사진 두 장만 보고 배웠습니다. 이 모델에게 집의 옆모습을 그리게 하면 어떻게 될까요?',
		options: ['조금 흐릿해도 옆모습이 나온다', '앞모습이 그대로 나온다', '나무와 지붕이 늘어지고 뭉개진다'],
		answer: 2,
		because: '앞과 뒤에서만 보면 나무가 얼마나 멀리 있고 앞뒤로 얼마나 두꺼운지 가늠할 실마리가 모자랍니다. 나무를 앞뒤로 길게 늘여 놓아도 사진 두 장에는 꼭 맞으니, 모델은 틀린 줄 모릅니다.',
		check: '‘2장’을 고른 채 ‘한 바퀴 돌기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '두 장으로 배우고 옆으로 돌기', look: '나무가 앞뒤로 길게 늘어나고 지붕이 부풀어 오릅니다. 앞 사진과 뒤 사진에는 꼭 맞던 모습입니다.', run: () => go(2, 0, 75, FIRST) },
		{ title: '같은 길을 32장으로 돌기', look: '멈춘 방향에서 찍은 사진은 없는데도 나무와 지붕이 제 모양입니다.', run: () => go(32, 0, 75, FIRST) },
		{ title: '앞쪽에서만 16장 찍고 뒤로 가기', look: '실제 모습에 있는 노란 자동차가 없습니다. 앞쪽에서 찍은 사진에서는 집에 가려 보이지 않기 때문입니다. 얼룩진 뒷벽은 모델이 지어낸 것입니다.', run: () => go('front', 60, 120, { x: 0.5, y: 0.6 }) },
		{ title: '나무에 가린 집 찾기', look: '빛은 나뭇잎에서 다 막힙니다. 그 뒤로 32 cm부터 또 막힌 자리가 있는데, 나무에 가린 집입니다. 거기까지 남은 빛이 없어 집의 색은 들어가지 않습니다.', run: () => go(32, 80, 10, { x: 0.55, y: 0.5 }) }
	]}
	data={SPACE_SOURCE}
	pre="신경망 다섯 개의 가중치(모형을 찍은 사진으로 미리 배워 둔 것)"
>
	{#snippet intro()}
		<p>컴퓨터 안에 만든 지름 20 cm짜리 모형의 둘레를 돌며 사진을 찍었습니다. 모델이 받은 것은 그 사진과 찍은 자리뿐이고, 모형의 생김새는 따로 알려 주지 않았습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="show">
			<div class="big">
				<p class="cap"><b>{kind === 'front' ? '앞쪽에서 찍은 사진 16장' : `사진 ${kind}장`}으로 배운 모델의 그림</b> 끌면 돌아갑니다</p>
				<View bind:pose bind:pick {paint} {mask} label="{title(kind)}으로 배운 모델의 그림" onmove={stop} />
			</div>
			<div class="all">
				<p class="cap"><b>몇 장으로 배웠나</b> 눌러서 고르기</p>
				<div class="grid">
					{#each cells as c (c.k)}
						<button type="button" class={{ on: kind === c.k }} aria-pressed={kind === c.k} onclick={() => (kind = c.k)}>
							<Picture data={c.shot?.data ?? null} w={size[0]} h={size[1]} label="같은 방향에서 그린 그림," />
							<span class="n">{title(c.k)}</span><span class="num">{c.gap ? `${percent(c.gap.share)}%` : '…'}</span>
						</button>
					{/each}
					<div class="real">
						<Picture data={real?.data ?? null} w={size[0]} h={size[1]} label="같은 방향에서 본 실제 모형" />
						<span class="n">실제 모습</span>
					</div>
				</div>
				<div class="note"><span>%는 모형이 보이는 곳 가운데 실제와 색이 뚜렷이 다른 곳</span><Toggle label="큰 그림에 칠하기" bind:checked={show} /></div>
			</div>
			<div class="way">
				<Spots bind:pose spots={spots(kind)} to={goal} onmove={stop} />
				<div class="line">
					<p class="cap"><b>고른 점의 빛줄기</b> 카메라에서 잰 거리</p>
					<Ray beam={ray} real={hit} />
				</div>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 바퀴 돌기" step={false} always />
		<Slider label="보는 방향" bind:value={() => Math.round(pose.az), (v) => { stop(); pose = { az: v, el: pose.el }; }} min={0} max={359} f={(v) => `${side(v)} ${v}°`} ends={['앞', '오른쪽, 뒤, 왼쪽을 지나 다시 앞']} />
	{/snippet}

	{#snippet now()}
		<p>{near < 1 ? '사진을 찍은 바로 그 자리입니다.' : `가장 가까운 사진에서 ${Math.round(near)}° 떨어진 자리입니다.`}{#if gap}{' '}모델의 그림은 <b class="num">{percent(gap.share)}%</b>가 실제와 다릅니다.{:else}{' '}실제와 얼마나 다른지는 재는 중입니다.{/if}</p>
		<p>{told}</p>
	{/snippet}

	{#snippet how()}
		<p>그림의 점 하나마다 카메라에서 빛줄기를 하나 내보냅니다. 줄기를 따라가며 자리마다 신경망에게 <b>여기가 얼마나 막혀 있고 무슨 색인지</b> 묻고, 앞에서부터 막힌 만큼 색을 더해 점 하나의 색을 정합니다.</p>
		<p>배울 때는 그렇게 만든 색을 사진 속 점의 색과 견주고, 다른 만큼 신경망의 숫자를 고칩니다. 벽이 어디 있고 나무가 얼마나 두꺼운지는 아무도 알려 주지 않습니다. 여러 방향의 사진에 한꺼번에 맞는 답을 찾다 보면 벽은 벽 자리에 놓입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{F}(\live{x}{0.0},\,\live{y}{0.0},\,\live{z}{0.0})=(\live{a}{0.50},\ \live{r}{0.50},\,\live{g}{0.50},\,\live{b}{0.50})`} live={{ x: fmt(where?.[0] ?? 0, 1), y: fmt(where?.[1] ?? 0, 1), z: fmt(where?.[2] ?? 0, 1), a: fmt(peak?.a ?? 0), r: fmt(peak?.c[0] ?? 0), g: fmt(peak?.c[1] ?? 0), b: fmt(peak?.c[2] ?? 0) }} say="신경망 에프에 자리 세 숫자를 넣으면, 막히는 비율과 빨강, 초록, 파랑이 나온다">
			신경망입니다. 모형 한가운데에서 잰 자리 세 숫자(cm)를 넣으면 빛이 2 mm를 지날 때 막히는 비율, 그리고 빨강, 초록, 파랑이 나옵니다. 고른 빛줄기에서 색을 가장 많이 보탠 자리를 넣어 보았습니다.
		</Formula>
		<Formula html={tex`C=\sum_i T_i\,\model{\alpha_i}\,\model{c_i}+T_{\text{끝}}\,c_{\text{배경}}`} say="점의 색은, 자리마다 남은 빛과 막히는 비율과 색을 곱해 모두 더하고, 끝까지 남은 빛에 배경색을 곱해 보탠 값">
			더하는 식입니다. 자리마다 거기까지 남은 빛 <M t={itex`T_i`} />, 막히는 비율 <M t={itex`\model{\alpha_i}`} />, 색 <M t={itex`\model{c_i}`} />를 곱해 모두 더합니다. 끝까지 남은 빛에는 배경색이 들어갑니다.
		</Formula>
		<Formula html={tex`T_i=\prod_{j<i}(1-\model{\alpha_j})=\live{t}{0.50}`} live={{ t: fmt(peak?.left ?? 1) }} say="남은 빛은, 앞에 있는 자리마다 막히지 않은 비율을 모두 곱한 값">
			남은 빛의 식입니다. 앞에 있는 자리마다 막히지 않은 비율을 모두 곱합니다. 앞에서 다 막히면 0이 되니 뒤에 무엇이 있든 색에 들어가지 않습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="title">25° 위에서 내려다보며 돌 때 실제와 다른 곳의 비율</p>
		<div {@attach watch}><Plot x={[0, 360]} y={[0, 0.6]} aspect={1.7} maxHeight={250} xticks={[0, 90, 180, 270, 360]} yticks={[0, 0.2, 0.4, 0.6]} fx={(v) => names[v / 90]} fy={(v) => pct(v)} grid label="사진 수마다, 보는 방향에 따라 실제와 다른 곳의 비율" draw={curve} /></div>
		<p class="say">검은 점은 고른 모델의 사진을 찍은 방향입니다. 2장으로 배운 모델은 사진을 찍은 앞과 뒤에서만 맞고, 옆으로 가면 절반까지 다릅니다. 이 높이에서는 8장이면 어느 방향에서나 7%쯤에 그쳐 32장과 비슷합니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>어느 사진에도 찍히지 않은 곳은 알 수 없습니다. 모델은 그런 곳을 비워 두지 않고 그럴듯한 색으로 채우며, 어디가 지어낸 곳인지 알려 주지도 않습니다.</p>
		<p>8장이면 된다는 것은 이 작은 모형의 이야기입니다. 논문은 실제 장면 하나마다 휴대전화로 사진을 20장에서 62장 찍었습니다.</p>
		<p>신경망 하나는 장면 하나만 압니다. 다른 모형을 보려면 처음부터 다시 배워야 합니다.</p>
		<p>여기 있는 신경망은 숫자가 {Math.floor(NUMBERS / 10000)}만 {int(NUMBERS % 10000)}개로 작고, 원래 방법과 달리 보는 방향에 따라 바뀌는 반짝임은 배우지 않았습니다. 끌 때 끊기지 않도록 그림은 신경망의 답을 가로세로 97칸, 높이 49칸의 표에 미리 적어 두고 그리며, 빛줄기는 신경망에 바로 묻습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2020년 3월 밀든홀, 스리니바산, 탠식 등 여섯 사람이 발표했습니다. 여러 곳에서 찍은 사진으로 찍지 않은 방향의 모습을 만들려고, 장면 하나를 다층 신경망에 담았습니다. 그림 한 장을 그리려면 신경망에 1억 5천만 번 넘게 물어야 해서 그래픽 카드로도 30초쯤 걸렸습니다.</p>
	{/snippet}
</Sim>

<style>
	.show { display: grid; gap: 14px 22px; grid-template-areas: 'big' 'all' 'way'; }
	.show > * { min-width: 0; }
	.big { grid-area: big; } .all { grid-area: all; } .way { grid-area: way; }
	@media (min-width: 760px) { .show { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); grid-template-rows: auto 1fr; grid-template-areas: 'big all' 'way all'; } }
	.cap { margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); min-height: 1.4em; }
	.cap b { color: var(--ink); margin-right: 4px; }
	.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
	@media (min-width: 760px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 10px; } }
	.grid > * { display: grid; grid-template-columns: auto auto; justify-content: space-between; align-items: baseline; padding: 2px 2px 3px; border: 2px solid var(--rule); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.35; text-align: left; min-width: 0; }
	.grid > * > :global(:first-child) { grid-column: 1 / 3; min-width: 0; margin-bottom: 3px; }
	.grid button { cursor: pointer; }
	.grid button:hover { border-color: var(--ink3); }
	.grid button.on { border-color: var(--hand); }
	.grid .real { border-style: dashed; }
	.n { padding-left: 5px; font-weight: 650; }
	.real .n { grid-column: 1 / 3; }
	.grid .num { padding-right: 5px; color: var(--ink2); }
	.note { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 14px; margin-top: 8px; font-size: 13px; line-height: 1.5; color: var(--ink2); }
	.way { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 14px; align-items: center; }
	.line { min-width: 0; }
	.way .cap { margin-bottom: 0; }
	.title { margin: 0 0 10px; font-size: 16px; font-weight: 600; line-height: 1.5; }
	.say { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (max-width: 640px) { .way { grid-template-columns: 108px minmax(0, 1fr); gap: 8px; } }
</style>
