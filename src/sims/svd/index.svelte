<script lang="ts">
	import { Sim, Plot, Handle, Pixels, Player, Slider, Choice, Btn, Chart, Formula, Runner, tex, alpha, clamp, fmt, int, josa, pct, type Scale, type Tone } from '#kit';
	import { PHOTO_SOURCE } from '#data/photos.ts';
	import Cloth from './Cloth.svelte';
	import { cost, need, off, stack, type Layers } from './algo.ts';
	import { N, photo, SHOTS, type Shot } from './data.ts';

	const START = 2, TOP = 6, RAW = N * N;
	let shot = $state<Shot>('cat');
	let order = $state<'strong' | 'weak'>('strong');
	let k = $state(START); // 남긴 겹의 수
	let peek = $state(false);

	const P = $derived(photo(shot)), L = $derived(P.L);
	/* 남긴 겹은 from 부터 to 앞까지. 약한 겹부터 더하면 뒤쪽 k개다 */
	const from = $derived(order === 'strong' ? 0 : N - k), to = $derived(order === 'strong' ? k : N);
	const last = $derived(order === 'strong' ? k - 1 : N - k); // 방금 더한 겹
	const made = $derived(stack(L, from, to));
	const rest = $derived(P.A.map((v, i) => v - made[i]));
	const one = $derived(stack(L, last, last + 1));
	const col = $derived(L.u.subarray(last * N, (last + 1) * N)), row = $derived(L.v.subarray(last * N, (last + 1) * N));
	const miss = $derived(off(L, from, to)), before = $derived(order === 'strong' ? off(L, 0, k - 1) : off(L, N - k + 1, N));
	/** 두 값이 서로 다르게 적히는 자릿수 */
	const apart = $derived([1, 2, 3].find((d) => pct(before, d) !== pct(miss, d)) ?? 4);
	const paid = $derived(cost(N, k)), share = $derived(paid / RAW);
	const name = $derived(SHOTS.find((s) => s.value === shot)!.short);

	/* 저장할 줄을 늘어놓은 그림. 겹마다 세로줄 하나와 (세워 놓은) 가로줄 하나가 한 칸씩 자리를 차지한다 */
	const shelf = $derived.by(() => {
		const out = new Float64Array(2 * N * N);
		for (let q = 0; q < k; q++) { const j = order === 'strong' ? q : N - 1 - q; for (let i = 0; i < N; i++) { out[i * 2 * N + 2 * q] = L.u[j * N + i]; out[i * 2 * N + 2 * q + 1] = L.v[j * N + i]; } }
		return out;
	});

	const run = new Runner({ rate: 7, step() { peek = false; if (k < N) k++; return k < N; }, reset() { k = START; order = 'strong'; peek = false; } });
	function keep(n: number) { run.pause(); run.count = 0; run.done = false; peek = false; k = clamp(Math.round(n), 1, N); }
	const cut = (x: number) => keep(order === 'strong' ? x : N - x);

	function bars(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, w = Math.max(1.5, s.ux * 0.72);
		for (let j = 0; j < N; j++) {
			const on = j >= from && j < to, v = Math.min(TOP, L.s[j]), x = s.x(j + 1) - w / 2;
			g.fillStyle = on ? (j === last ? c['model-ink'] : c.model) : c.rule2;
			g.fillRect(x, s.y(v), w, Math.max(1, s.b - s.y(v)));
		}
		/* 첫 겹은 너무 세서 위를 잘라 그린다 */
		g.strokeStyle = c.paper; g.lineWidth = 3; g.beginPath(); g.moveTo(s.x(1) - w, s.y(TOP * 0.86) + 3); g.lineTo(s.x(1) + w, s.y(TOP * 0.86) - 3); g.stroke();
		const x = s.x(order === 'strong' ? k + 0.5 : N - k + 0.5);
		g.fillStyle = alpha(c.hand, 0.06); if (order === 'strong') g.fillRect(s.l, s.t, x - s.l, s.b - s.t); else g.fillRect(x, s.t, s.r - x, s.b - s.t);
		g.strokeStyle = c.hand; g.lineWidth = 2; g.beginPath(); g.moveTo(x, s.t); g.lineTo(x, s.b); g.stroke();
	}

	/* 식 옆의 그래프: 네 사진을 모두 나눈다. 첫 그림이 늦지 않게 화면이 뜬 다음 한 장씩 셈한다 */
	const TINT: Record<Shot, Tone> = { cat: 'c1', rocket: 'c2', brick: 'c3', wall: 'c4' };
	let known = $state.raw<Partial<Record<Shot, Layers>>>({ cat: photo('cat').L });
	$effect(() => {
		const next = SHOTS.find((s) => !known[s.value]);
		if (!next) return;
		const t = setTimeout(() => { known = { ...known, [next.value]: photo(next.value).L }; }, 120);
		return () => clearTimeout(t);
	});
	const lines = $derived(SHOTS.flatMap((s) => { const q = known[s.value]; return q ? [{ name: s.short, tone: TINT[s.value], data: Array.from({ length: 48 }, (_, i) => [i + 1, off(q, 0, i + 1) * 100] as const) }] : []; }));
	const wants = $derived(SHOTS.flatMap((s) => { const q = known[s.value]; return q ? [`${s.short} ${need(q, 0.03)}겹`] : []; }).join(', '));
</script>

<Sim
	legend={[{ tone: 'model', text: '밝게 하는 칸', mark: 'square' }, { tone: 'err', text: '어둡게 하는 칸', mark: 'square' }, { tone: 'hand', text: '남길 겹과 버릴 겹의 경계', mark: 'line' }]}
	predict={{
		ask: '겹 96개 가운데 절반인 48개만 남기면, 저장할 숫자는 원래 사진의 얼마쯤일까요?',
		options: ['4분의 1쯤', '절반쯤', '원래와 비슷하다'],
		answer: 2,
		because: '겹 하나를 적으려면 세로줄의 숫자 96개, 가로줄의 숫자 96개, 세기 1개가 듭니다. 48겹이면 9,264개라서 원래 사진의 9,216개를 조금 넘습니다. 눈에 띄게 아끼려면 절반보다 훨씬 많이 버려야 합니다.',
		check: '겹의 수를 48로 놓고 ‘저장할 숫자’의 네모가 꽉 차는지 보세요.'
	}}
	change={{ from: 'pca', text: '점들을 방향에 비추지 않고 숫자 표 하나를 그대로 나눕니다. 세로줄 하나와 가로줄 하나를 곱한 겹으로 쪼개고 센 것부터 남깁니다.' }}
	tries={[
		{ title: '벽돌담을 똑바로 펴기', look: '비스듬히 찍은 벽돌담을 컴퓨터로 펴서 정면에서 본 것처럼 만들었습니다. 2겹만으로 벽돌이 보입니다. 사진을 ‘벽돌담’으로 바꾸면 같은 2겹으로는 줄무늬만 나옵니다.', run: () => { run.reset(); shot = 'wall'; } },
		{ title: '절반만 남기기', look: '48겹이면 고양이는 원래 사진과 거의 같습니다. 그런데 저장할 숫자가 9,264개로 원래보다 많아서 아낀 것이 없습니다.', run: () => { run.reset(); shot = 'cat'; keep(48); } },
		{ title: '약한 겹부터 더하기', look: '똑같이 48겹을 더하고 똑같이 9,264개를 저장했지만 까만 화면뿐입니다. 사진의 거의 모든 것이 앞쪽 겹에 들어 있습니다.', run: () => { run.reset(); shot = 'cat'; order = 'weak'; keep(48); } }
	]}
	data={PHOTO_SOURCE}
>
	{#snippet intro()}
		<p>96×96칸 사진은 밝기를 적은 숫자 9,216개입니다. 이 사진을 무늬 96겹으로 나누어 놓고 센 겹부터 하나씩 쌓습니다. 처음 두 겹만으로는 무엇을 찍었는지 알아보기 어렵습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="box"><div class="pair">
			<figure class="big">
				<figcaption><b>{#if peek}원래 사진{:else if order === 'strong'}센 겹부터 <span class="num">{k}</span>겹을 쌓은 사진{:else}약한 겹부터 <span class="num">{k}</span>겹을 쌓은 사진{/if}</b><Btn on={peek} onclick={() => { run.pause(); peek = !peek; }}>원래 사진 보기</Btn></figcaption>
				<Pixels data={peek ? P.A : made} w={N} h={N} mode="gray" smooth label={peek ? `원래 ${name} 사진` : `${name} 사진을 ${k}겹으로 되살린 것`} />
			</figure>
			<div class="side">
				<div class="twin">
					<figure><figcaption>방금 쌓은 {last + 1}번째 겹<br /><span class="soft">왼쪽 줄 × 위쪽 줄</span></figcaption><Cloth data={one} w={N} h={N} max={0.2} {col} {row} label="{last + 1}번째 겹의 세로줄과 가로줄, 둘을 곱한 무늬" /></figure>
					<figure><figcaption>아직 남은 차이<br /><span class="soft">버린 겹을 모두 더한 것</span></figcaption><div class="edge"><Cloth data={rest} w={N} h={N} max={0.2} label="원래 사진에서 쌓은 사진을 뺀 차이" /></div></figure>
				</div>
				<figure>
					<figcaption>겹마다의 세기 <span class="soft">(경계를 끌어 보세요)</span></figcaption>
					<Plot x={[0.2, N + 0.8]} y={[0, TOP]} aspect={2.9} maxHeight={128} yticks={[0, 2, 4, 6]} xticks={[1, 24, 48, 72, 96]} draw={bars} onpress={(p) => cut(p.x)} cursor="pointer" label="겹 96개의 세기를 센 차례로 세운 막대">
						{#snippet children(s)}
							<text class="tag" x={s.r} y={s.t + 10} text-anchor="end">첫 겹은 {josa(fmt(L.s[0], 1), '이라')} 위를 잘라 그렸습니다</text>
							<Handle {s} x={order === 'strong' ? k + 0.5 : N - k + 0.5} y={TOP * 0.52} axis="x" bx={[0, N + 1]} label="남길 겹의 경계" onmove={(p) => cut(p.x - 0.5)} />
						{/snippet}
					</Plot>
				</figure>
				<figure>
					<figcaption>저장할 숫자</figcaption>
					<div class="store">
						<div class="shelf"><Cloth data={shelf} w={2 * N} h={N} max={0.28} label="저장할 세로줄 {k}개와 가로줄 {k}개" /><i></i><i class="over"></i></div>
						<p><b class="num">{int(paid)}개</b><br /><span class={['num', { more: share > 1 }]}>원래의 {pct(share)}</span><br /><span class="soft">네모 하나가 원래 사진의 9,216개</span></p>
					</div>
				</figure>
			</div>
		</div></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="겹 쌓기" step="한 겹 더" always={k !== START || order !== 'strong'} />
		<Slider label="남길 겹의 수" value={k} min={1} max={N} f={(v) => v + '겹'} onchange={keep} />
		<Choice label="사진" value={shot} options={SHOTS.map(({ value, label }) => ({ value, label }))} onchange={(v: Shot) => { run.pause(); peek = false; shot = v; }} />
	{/snippet}

	{#snippet now()}
		{#if k === N}
			<p>모든 겹을 쌓아 원래 사진과 똑같아졌습니다. 저장할 숫자는 <b class="num">{int(paid)}</b>개로 원래의 두 배가 넘습니다.</p>
		{:else if order === 'weak'}
			<p>가장 약한 것부터 <b class="num">{k}</b>겹을 쌓았습니다. 저장할 숫자는 센 겹 {k}개와 똑같은 {int(paid)}개인데, 밝기가 <b class="num">{pct(miss)}</b>쯤 어긋납니다.</p>
			<p>센 겹부터 {k}개를 쌓았다면 {pct(off(L, 0, k), 1)}만 어긋났을 것입니다.</p>
		{:else if share > 1}
			<p>저장할 숫자가 <b class="num">{int(paid)}</b>개로 원래 사진의 9,216개보다 많습니다. 밝기는 {pct(miss, 1)}만 어긋나지만 아낀 것이 없습니다.</p>
		{:else if k === 1}
			<p>첫째 겹은 사진 전체의 밝기를 담습니다. 세로줄 하나와 가로줄 하나를 곱한 무늬라 바둑판처럼 보입니다.</p>
			<p>칸마다 밝기가 <b class="num">{pct(miss, 1)}</b>쯤 어긋납니다.</p>
		{:else}
			<p>{name} 사진을 <b class="num">{k}</b>겹으로 되살렸습니다. 칸마다 밝기가 <b class="num">{pct(miss, 1)}</b>쯤 어긋나고, 저장할 숫자는 원래의 <b class="num">{pct(share)}</b>입니다.</p>
			<p>방금 쌓은 겹은 어긋난 정도를 {pct(before, apart)}에서 {pct(miss, apart)}로 줄였습니다{before - miss < 0.0015 ? '. 이제 한 겹이 더해 주는 것이 아주 적습니다.' : '.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>겹 하나는 세로줄 하나와 가로줄 하나로 만든 무늬입니다. 세로줄의 셋째 값과 가로줄의 다섯째 값을 곱하면 3행 5열의 밝기가 됩니다. 이런 무늬 가운데 원래 사진에 가장 가까운 것을 고릅니다. 사진에서 그 무늬를 빼고, 남은 차이에 가장 가까운 무늬를 또 고릅니다. 96번 되풀이하면 남는 것이 없습니다.</p>
		<p>이렇게 고른 겹마다 무늬를 얼마나 진하게 칠할지 정하는 <b>세기</b>가 붙고, 먼저 고른 겹일수록 셉니다. 이 세기를 수학에서는 특잇값, 이렇게 나누는 일을 <b>특잇값 분해</b>라고 합니다. SVD는 그 영어(singular value decomposition)의 머리글자입니다. 실제로는 96겹을 한꺼번에 계산합니다. 무늬가 늘 가로세로로 놓이기 때문에 반듯한 벽돌담은 몇 겹이면 되고, 비스듬한 선은 여러 겹을 겹쳐야 나옵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`A_{\hand{k}}=\sum_{j=1}^{\hand{k}}\sigma_j\,u_j\,v_j^{\top}`} say="k겹으로 되살린 사진은 겹마다 세기 시그마와 세로줄 u와 가로줄 v를 곱해 k번째까지 더한 것">
			j번째 겹은 세기 <b>σ</b>(시그마)에 세로줄 <b>u</b>와 가로줄 <b>v</b>를 곱한 무늬입니다. ⊤는 세로로 적은 v를 눕혀 가로줄로 쓴다는 표시입니다. 이것을 <span class="k-hand">남길 겹의 수 k</span>만큼 더한 것이 되살린 사진 A입니다.
		</Formula>
		<Formula html={tex`\hand{\live{k}{2}}\times(96+96+1)=\live{c}{386}`} live={{ k, c: int(paid) }} say="저장할 숫자는 겹의 수 곱하기 193">
			겹마다 세로줄 96개, 가로줄 96개, 세기 1개를 적습니다. 원래 사진은 96×96=9,216개입니다. 47겹이면 9,071개, 48겹이면 9,264개입니다.
		</Formula>
		<Formula html={tex`\sqrt{\frac{\sigma_{k+1}^2+\cdots+\sigma_{96}^2}{96\times96}}=\err{\live{e}{9.1\%}}`} live={{ e: pct(order === 'strong' ? miss : off(L, 0, k), 1) }} say="버린 겹의 세기를 제곱해 더하고 칸 수로 나누어 제곱근을 씌운 값이 어긋난 정도">
			센 겹부터 k개를 남겼을 때 <span class="k-err">칸마다 밝기가 어긋난 정도</span>는 버린 겹의 세기만으로 정해집니다. 무늬 k장을 어떻게 고르더라도 이보다 덜 어긋나게 할 수는 없습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="남긴 겹의 수에 따라 밝기가 어긋난 정도" series={lines} x={[1, 48]} y={[0, 11]} zero height={270} xlabel="남긴 겹의 수" ylabel="밝기가 어긋난 정도 (%)" hline={{ at: 3, text: '3%' }} vline={k <= 48 && order === 'strong' ? { at: k, text: `지금 ${k}겹` } : undefined} />
		<p class="note">밝기가 3%쯤 어긋나도 괜찮다면 남길 겹은 {wants}입니다. 나머지는 버려도 됩니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>겹의 무늬는 사진마다 새로 계산해 함께 저장해야 합니다. 흔히 쓰는 사진 파일(JPEG)은 그 대신 모든 사진에 똑같은 물결무늬를 써서 무늬마다의 세기만 적습니다. 줄에 적는 숫자는 소수라서 0부터 255까지의 정수로 적는 원래 밝기보다 자리도 더 차지합니다.</p>
		<p>이 나누기는 사진보다 별점표처럼 비슷한 줄이 많은 큰 표에서 쓸모가 큽니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1873년 이탈리아의 벨트라미가 이 나누기를 처음 발표했고, 1874년 프랑스의 조르당이 따로 같은 결과를 냈습니다. 두 사람이 다룬 것은 사진이 아니라 두 묶음의 변수를 곱해 더한 식이었습니다. 1936년에는 에카르트와 영이 큰 숫자 표를 더 단순한 표로 가장 가깝게 흉내 내는 문제에 이 나누기를 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.box { container-type: inline-size; }
	.pair { display: grid; gap: 20px 30px; grid-template-columns: minmax(0, 1fr); }
	@container (min-width: 640px) { .pair { grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr); } }
	figure { margin: 0; min-width: 0; }
	figcaption { font-size: 14px; font-weight: 600; line-height: 1.4; margin-bottom: 6px; color: var(--ink2); }
	.big figcaption { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 16px; color: var(--ink); }
	.big figcaption :global(button) { min-height: 36px; padding: 3px 12px; font-size: 14px; }
	.side { display: grid; gap: 14px; align-content: start; min-width: 0; }
	.twin { display: grid; grid-template-columns: 108fr 96fr; gap: 18px; align-items: end; }
	.edge { outline: 1px solid var(--rule2); }
	.soft { font-weight: 400; color: var(--ink3); }
	.store { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 16px; align-items: center; }
	.shelf { position: relative; }
	.shelf i { position: absolute; top: 0; bottom: 0; left: 0; width: 50%; border: 1.5px solid var(--ink); pointer-events: none; }
	.shelf .over { left: 50%; border: 1px dashed var(--rule2); border-left: 0; }
	.store p { margin: 0; font-size: 14px; line-height: 1.5; }
	.store b { font-size: 20px; }
	.more { color: var(--err-ink); font-weight: 650; }
	.tag { font-size: 13px; font-weight: 600; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.note { font-size: 14px; color: var(--ink2); margin: 8px 0 0; line-height: 1.6; }
</style>
