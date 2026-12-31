<script lang="ts">
	import { Sim, Player, Choice, Btn, Chart, Formula, M, Runner, tex, itex, fmt, pct, josa } from '#kit';
	import { INK, N, SOURCE } from '../../worlds/depth/digits.ts';
	import Layers from '../../worlds/depth/Layers.svelte';
	import { HE, type Act } from '../../worlds/depth/net.ts';
	import Ruler from '../../worlds/depth/Ruler.svelte';
	import { look, type Look } from '../../worlds/depth/train.ts';
	import { columns, one, sizeText } from '../../worlds/depth/view.ts';
	import { DEPTH, gain, PLACES, SAME, spec, STEPS, teach } from './algo.ts';

	const IDS = Array.from({ length: 40 }, (_, i) => i), SLOW = 4, NAME: Record<Act, string> = { relu: 'ReLU', tanh: 'tanh' };
	let sd = $state(HE);
	let act = $state<Act>('relu');
	let seed = $state(1);
	let same = $state(false); // 뽑지 않고 모두 같은 숫자로 시작한다
	let pic = $state(12); // 층마다 따라가 볼 그림
	let touched = $state(false);

	let lesson = teach(spec('relu', HE));
	let seen = $state.raw<Look>(look(lesson.net, IDS));
	let fixed = $state(0);
	let right = $state<number | null>(null);
	let broken = $state(false);
	let runs = $state.raw<{ sd: number; act: Act; seed: number; right: number; broken: boolean }[]>([]);
	let tour = $state(false); // 여러 자리에서 차례로 배우는 중이거나 막 끝났다

	/** 지금 크기로 신경망을 새로 만든다 */
	function begin() { lesson = teach(spec(act, same ? SAME : sd, seed, same)); seen = look(lesson.net, IDS); fixed = 0; right = null; broken = ready = shown = false; }
	let queue: number[] = [], rest = 0, hold = 0, beat = 0, ready = false, shown = false, frame: CSSNumberish | null = null;
	const run = new Runner({
		rate: 2,
		step() {
			/* 느린 기기에서는 밀린 차례가 한 화면에 몰려 더 느려진다. 한 화면에 셈을 하나만 한다: 처음 세기, 고치기, 들여다보기, 시험 */
			const now = document.timeline.currentTime;
			if (now === frame) return true;
			frame = now;
			if (hold) { hold--; return true; } // 고치기 전의 모습을 잠깐 보인다
			if (rest) { if (--rest === 0) { sd = queue.shift()!; begin(); } return true; }
			if (!ready) { ready = true; run.rate = 60; void lesson.right; return true; } // 맞힌 수를 처음부터 센다
			if (!shown) {
				/* 처음 네 번은 한 번씩 천천히, 그 뒤로는 한 번에 6ms 어치씩 고친다. 그림은 고치지 않는 차례에 새로 그린다 */
				const slow = !tour && fixed < SLOW, end = broken || fixed >= STEPS;
				run.rate = slow && fixed < SLOW - 1 && !end ? 2 : 60;
				if (end || (!slow && beat++ % 6 === 5)) { peek(); shown = end; return true; }
				const from = performance.now(), room = tour ? 10 : 6, least = tour ? fixed + 2 : 0; // 일곱 번 이어 배울 때는 느린 기기에서도 적어도 두 번씩
				do lesson.step(); while (!slow && !lesson.broken && lesson.fixed < STEPS && (lesson.fixed < least || performance.now() - from < room));
				fixed = lesson.fixed; broken = lesson.broken; right = broken ? null : lesson.right;
				if (slow && !broken) peek();
				return true;
			}
			if (!broken) right = lesson.test().right;
			if (!same) runs = [...runs.filter((r) => r.sd !== sd || r.act !== act || r.seed !== seed), { sd, act, seed, right: right ?? 0, broken }];
			if (!queue.length) return false;
			rest = 14; return true;
		},
		reset() { queue = []; rest = hold = 0; tour = false; runs = []; same = false; begin(); }
	});
	/** 숫자가 넘치기 전의 마지막 모습을 남긴다 */
	function peek() { const v = look(lesson.net, IDS); if (v.logits.every(Number.isFinite)) seen = v; }
	function again() { run.pause(); run.done = false; run.count = 0; run.rate = 2; queue = []; rest = hold = 0; tour = false; begin(); }
	function move(v: number) { sd = v; same = false; touched = true; again(); }
	function show(f: Act, size: number, more: number[] = [], alike = false) { act = f; sd = size; seed = 1; same = alike; touched = true; again(); queue = more; tour = more.length > 0; hold = tour ? 0 : 3; run.play(); }

	const cols = $derived(columns(seen, act));
	const first = $derived(cols[0]), last = $derived(cols[DEPTH - 1]);
	const each = $derived((last.size / first.size) ** (1 / (DEPTH - 1))); // 한 층마다 값의 크기가 몇 배가 되었나
	const mode = $derived(last.size < 0.05 ? 'low' : act === 'relu' ? (last.size > 3 ? 'high' : 'mid') : last.edge > 0.3 ? 'high' : 'mid');
	const dead = $derived(cols.findIndex((c) => c.off > 0.999) + 1); // 칸이 모두 0으로 꺼진 층의 번호. 아주 작게 시작해 배우면 10층이 이렇게 된다
	const g = $derived(gain(act, sd));
	const good = $derived(runs.filter((r) => r.act === act && r.seed === seed && r.right >= 195).map((r) => r.sd).sort((a, b) => a - b));
	const lines = $derived([
		{ name: '앞으로 가는 값', tone: 'model' as const, data: [[0, 0] as const, ...cols.map((c, l) => [l + 1, Math.log10(c.size || NaN)] as const)] },
		...(same ? [] : [{ name: '배우기 전을 식으로 계산한 값', tone: 'ink3' as const, dash: true, data: [0, DEPTH].map((l) => [l, (l * Math.log10(g)) / 2] as const) }]),
		{ name: '뒤로 돌아온 탓', tone: 'err' as const, data: cols.map((c, l) => [l + 1, Math.log10(c.back || NaN)] as const) }
	]);
	const top = $derived(Math.max(6.5, ...lines.flatMap((q) => q.data.map((d) => d[1] + 0.8)).filter(Number.isFinite))); // 넘치기 바로 앞에는 10²⁹까지도 간다
</script>

<Sim
	legend={[
		{ tone: 'model', text: '앞으로 가는 값 (짙을수록 크고, 넓을수록 많음)', mark: 'square' }, { tone: 'err', text: '뒤로 돌아온 탓', mark: 'square' }, { tone: 'hand', text: '시작하는 숫자의 크기' }
	]}
	predict={{
		ask: '지금은 열 층을 지나도 값의 크기가 거의 그대로입니다. 시작하는 숫자를 절반으로 줄이면 10층에는 지금의 얼마가 남을까요?',
		options: ['2분의 1쯤', '20분의 1쯤', '1000분의 1쯤'],
		answer: 2,
		because: '한 층을 지날 때마다 값이 절반이 됩니다. 열 층이면 2로 열 번 나누니 1024분의 1이 남습니다. 두 배로 키우면 거꾸로 1024배가 됩니다.',
		check: '주황 점을 0.177에서 0.088 가까이로 끌고, 10층 아래에 적힌 크기를 견주어 보세요.'
	}}
	tries={[
		{ title: '허의 자리에서 1.4배만 키우기', look: '값이 층마다 1.4배씩 커져 10층에서는 28로 시작합니다. 탓도 앞층으로 오며 커집니다. 한 번 고칠 때마다 값이 훌쩍 뛰더니, 세 번 고치고 나면 계산할 수 있는 크기를 넘어 멈춥니다.', run: () => show('relu', PLACES[4]) },
		{ title: 'ReLU로 일곱 자리에서 배우기', look: '200장을 다 맞히는 자리는 허 하나뿐입니다. 자비에의 자리에서는 59장에 그치고, 허보다 크게 시작하면 두세 번 고치고 나서 숫자가 넘쳐 멈춥니다.', run: () => show('relu', PLACES[0], PLACES.slice(1)) },
		{ title: 'tanh로 일곱 자리에서 배우기', look: 'tanh는 자비에부터 네 자리에서 거의 다 맞힙니다. 크게 시작해도 값이 1을 넘지 못해 숫자가 넘치지 않으니 배우는 자리가 넓습니다.', run: () => show('tanh', PLACES[0], PLACES.slice(1)) },
		{ title: '모두 같은 숫자로 시작하기', look: '층마다 칸 64개가 모두 같은 색입니다. 시작할 때 값의 크기가 열 층 내내 같은데도 300번을 고친 뒤 40장밖에 못 맞힙니다. 같은 값을 내고 같은 탓을 받는 칸들은 똑같이 움직여 하나나 다름없습니다.', run: () => { pic = 12; show('relu', HE, [], true); } }
	]}
	change={{ from: 'backprop', text: '탓을 나누어 고치는 방법은 그대로 두고, 고치기 전에 놓아 두는 가중치의 크기를 정합니다.' }}
	data={SOURCE}
>
	{#snippet intro()}
		<p>손글씨 숫자를 읽는 열 층짜리 신경망입니다. 신경망은 값에 곱하는 숫자인 가중치를 아무렇게나 뽑아 놓고 배우기 시작합니다. 얼마나 큰 숫자를 뽑을지는 사람이 정합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Layers {cols} {act} ink={INK.subarray(pic * 64, pic * 64 + 64)} cells={one(seen, pic)} onswap={() => (pic = (pic + 1) % IDS.length)} label="열 층을 지나는 값. 크기가 1층 {sizeText(first.size)}, 10층 {sizeText(last.size)}. 1층에 돌아온 탓은 10층의 {sizeText(first.back)}배" />
		<div class="bar">
			<p>{#if same}모두 똑같은 숫자로 시작 <b class="num k-hand">{fmt(SAME, 3)}</b>{:else}시작하는 숫자의 크기 <b class="num k-hand">{fmt(sd, 3)}</b>{/if}</p>
			<p class="so">{#if fixed}<span class="num">{fixed}번 고침</span>{#if broken}<b>숫자가 넘쳐 멈춤</b>{:else}<b class="num">{right}/{N}장 맞힘</b>{/if}{:else}<span>아직 배우지 않음</span>{/if}</p>
		</div>
		<div class={{ idle: same }}><Ruler {sd} {act} {touched} onmove={move} live={same ? null : right} runs={runs.map((r) => ({ ...r, mine: r.act === act }))} other="세모는 {act === 'relu' ? 'tanh' : 'ReLU'}" hint={same ? undefined : '학습시키면 맞힌 그림 수가 여기에 섭니다'} /></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step={false} always />
		<Choice label="활성 함수" hideLabel bind:value={act} options={[{ value: 'relu', label: 'ReLU' }, { value: 'tanh', label: 'tanh' }]} onchange={again} />
		<Btn onclick={() => { seed++; same = false; again(); }}>가중치 다시 뽑기</Btn>
	{/snippet}

	{#snippet now()}
		{#if same}
			{#if run.done}
				<p>300번을 고쳤지만 한 층의 칸 64개는 여전히 서로 똑같습니다. 칸 하나나 다름없는 층이라 {N}장 가운데 <b class="num">{right}</b>장만 맞힙니다.</p>
			{:else}
				<p>가중치 4만 1,600개를 모두 {fmt(SAME, 3)}으로 놓고 시작했습니다. 한 층의 칸 64개가 같은 값을 내고 같은 탓을 받으니 고쳐지는 만큼도 같습니다.</p>
			{/if}
			<p>주황 점이 있는 자는 지금 쓰지 않습니다. 점을 옮기면 다시 저마다 다른 숫자를 뽑아 시작합니다.</p>
		{:else if run.done && tour}
			<p>{josa(NAME[act], '으로')} 일곱 자리에서 따로따로 배웠습니다. 거의 다 맞힌 자리는 <b class="num">{good.map((v) => fmt(v, 3)).join(', ')}</b>입니다.</p>
		{:else if tour}
			<p>{josa(NAME[act], '으로')} 시작하는 크기를 바꾸어 가며 일곱 번 배웁니다. 지금은 <b class="num">{fmt(sd, 3)}</b>에서 시작해 {N}장 가운데 {right ?? 0}장을 맞힙니다.</p>
		{:else if broken}
			<p>{fixed ? `${fixed}번 고치고 나니` : '한 번도 고치지 못하고'} 숫자가 계산할 수 있는 크기를 넘었습니다. 그림은 그 바로 앞의 모습입니다.</p>
			<p>탓이 크면 가중치가 한 번에 크게 바뀌고, 커진 가중치가 값과 탓을 다시 키웁니다.</p>
		{:else if run.done && right !== null}
			{#if right >= 195}
				<p>300번 고치니 배운 그림 {N}장 가운데 <b class="num">{right}</b>장을 맞힙니다. 값과 탓이 열 층을 모두 지나다녀서 어느 층이나 고쳐졌습니다.</p>
			{:else if right <= 30 && dead}
				<p>300번을 고치는 사이에 {dead}층의 칸 64개가 모두 0으로 꺼졌습니다. 꺼진 층은 값도 탓도 지나가지 못하게 막습니다. {N}장 가운데 <b class="num">{right}</b>장만 맞히는데, 아무거나 찍어도 20장은 맞으니 배운 것이 없습니다.</p>
			{:else if right <= 30}
				<p>300번을 고쳤는데도 {N}장 가운데 <b class="num">{right}</b>장만 맞힙니다. 0부터 9까지 아무거나 찍어도 20장은 맞으니 배운 것이 없습니다.</p>
			{:else}
				<p>300번 고친 뒤 {N}장 가운데 <b class="num">{right}</b>장을 맞힙니다. 아무거나 찍는 것(20장)보다는 낫지만 다 배우지 못했습니다.</p>
			{/if}
		{:else if fixed}
			<p><b class="num">{fixed}</b>번 고쳤습니다. 가장 최근에 넣었을 때 맞힌 그림은 {N}장 가운데 <b class="num">{right}</b>장입니다. 10층에 닿는 값의 크기는 {sizeText(last.size)}입니다.</p>
		{:else if mode === 'low'}
			<p>한 층을 지날 때마다 값이 {fmt(each)}배쯤으로 줄어 10층에는 <b class="num">{sizeText(last.size)}</b>만 남습니다.</p>
			<p>뒤에서 돌아온 탓도 줄어 1층에는 10층의 <b class="num">{sizeText(first.back)}</b>배가 닿습니다. 뒤층에는 값이, 앞층에는 탓이 거의 없습니다.</p>
		{:else if mode === 'mid'}
			<p>{each > 0.95 && each < 1.05 ? '한 층을 지나도 값의 크기가 거의 그대로입니다.' : `한 층을 지날 때마다 값이 ${fmt(each)}배쯤이 됩니다.`} 1층에서 {sizeText(first.size)}, 10층에서 <b class="num">{sizeText(last.size)}</b>입니다.</p>
			<p>뒤에서 돌아온 탓은 1층에 10층의 <b class="num">{sizeText(first.back)}</b>배로 닿습니다.</p>
		{:else if act === 'relu'}
			<p>한 층을 지날 때마다 값이 {fmt(each)}배쯤으로 커져 10층에서는 <b class="num">{sizeText(last.size)}</b>입니다.</p>
			<p>뒤에서 돌아온 탓도 커져 1층에는 10층의 <b class="num">{sizeText(first.back)}</b>배가 닿습니다.</p>
		{:else}
			<p>tanh가 −1과 1 사이로 누르니 값이 끝없이 커지지는 않고 양 끝에 몰립니다. 10층에서는 값의 <b class="num">{pct(last.edge)}</b>가 끝에 붙었습니다(0.95를 넘음).</p>
			<p>뒤에서 돌아온 탓은 앞층으로 오며 커져 1층에는 10층의 <b class="num">{sizeText(first.back)}</b>배가 닿습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>층마다 칸이 64개 있습니다. 칸 하나는 앞 층의 값 64개에 저마다 다른 가중치를 곱해 더한 뒤 <b>활성 함수</b>를 거쳐 내보냅니다. ReLU는 0보다 작은 값을 0으로 바꾸고, tanh는 −1과 1 사이로 누릅니다. 시작하는 숫자의 <b>크기</b>는 뽑은 가중치가 0에서 보통 얼마나 떨어져 있는지(표준편차)입니다.</p>
		<p>가중치가 작으면 다음 층에 작은 값이 가고, 거기에 또 작은 가중치가 곱해집니다. <span class="k-err">탓</span>(기울기)도 같은 가중치를 거꾸로 지나오니 앞층으로 갈수록 작아집니다. 가중치는 들어온 값과 돌아온 탓을 곱한 만큼 고쳐집니다. 뒤층에는 값이 없고 앞층에는 탓이 없으면 어느 층도 배우지 못합니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if act === 'relu'}
			<Formula html={tex`\begin{aligned}\frac{\model{\text{다음 층의 퍼짐}}}{\model{\text{앞 층의 퍼짐}}}&=\frac12\cdot n\cdot\hand{\mathrm{Var}(w)}\\&=\frac12\times64\times\hand{\live{v}{0.0313}}=\live{g}{1.00}\end{aligned}`} live={{ v: fmt(sd * sd, 4), g: sizeText(g) }} say="다음 층의 퍼짐을 앞 층의 퍼짐으로 나눈 값은 2분의 1 곱하기 n 곱하기 가중치의 분산">
				퍼짐은 값을 제곱해 평균 낸 것입니다. 칸 하나에 선이 <M t={itex`n`} />개(여기서는 64개) 들어오니 더하면서 64배가 되고, 가중치의 퍼짐(분산) <M t={itex`\hand{\mathrm{Var}(w)}`} />를 곱한 만큼 바뀝니다. ½은 ReLU가 칸의 절반을 0으로 만드는 몫입니다. 그림에 적힌 크기는 퍼짐의 제곱근이라 한 층에 {sizeText(Math.sqrt(g))}배, 열 층이면 <b class="num">{sizeText(g ** 5)}</b>배입니다.
			</Formula>
		{:else}
			<Formula html={tex`\begin{aligned}\frac{\model{\text{다음 층의 퍼짐}}}{\model{\text{앞 층의 퍼짐}}}&=n\cdot\hand{\mathrm{Var}(w)}\\&=64\times\hand{\live{v}{0.0156}}=\live{g}{1.00}\end{aligned}`} live={{ v: fmt(sd * sd, 4), g: sizeText(g) }} say="다음 층의 퍼짐을 앞 층의 퍼짐으로 나눈 값은 n 곱하기 가중치의 분산">
				퍼짐은 값을 제곱해 평균 낸 것입니다. 칸 하나에 선이 <M t={itex`n`} />개(여기서는 64개) 들어오니 더하면서 64배가 되고, 가중치의 퍼짐(분산) <M t={itex`\hand{\mathrm{Var}(w)}`} />를 곱한 만큼 바뀝니다. tanh는 작은 값은 거의 그대로 두고 큰 값만 누르므로 값이 작을 때 맞는 식입니다. 그림에 적힌 크기는 퍼짐의 제곱근이라 한 층에 {sizeText(Math.sqrt(g))}배입니다.
			</Formula>
		{/if}
		<Formula html={tex`\hand{\mathrm{Var}(w)}=\underset{\text{자비에}}{\frac{1}{n}}\qquad\hand{\mathrm{Var}(w)}=\underset{\text{허}}{\frac{2}{n}}`} say="자비에는 가중치의 분산을 n분의 1로, 허는 n분의 2로 정한다">
			퍼짐이 한 층에 꼭 1배가 되게 한 값입니다. 자비에는 tanh처럼 ½이 붙지 않는 함수에, 허는 ReLU에 맞추었습니다. <M t={itex`n`} />이 64면 크기로는 0.125와 0.177입니다. 자비에의 원래 식은 들어오는 선과 나가는 선의 수를 평균해 <M t={itex`n`} />으로 씁니다. 탓이 거꾸로 올 때도 크기를 지키려는 것입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="층마다 값과 탓의 크기" height={280} x={[0, DEPTH]} y={[-6.5, top]} fy={(v) => (v === 0 ? '1' : v === -5 ? '1/10만' : sizeText(10 ** v))} xlabel="층 (0은 넣은 그림)" ylabel={top > 6.5 ? '크기' : '크기 (한 눈금에 10만 배)'} series={lines} />
	{/snippet}

	{#snippet limit()}
		<p>ReLU에서 배우는 자리가 이렇게 좁은 데에는 탓에 정해진 학습률을 곱해 고치는 경사하강법의 몫도 있습니다. 가중치마다 걸음 폭을 스스로 맞추는 Adam으로 고치면 시작 크기가 조금 어긋나도 배울 때가 많습니다.</p>
		<p>자비에와 허 가운데 하나가 늘 낫지는 않습니다. 여기서는 tanh에 허의 크기를 써도 잘 배우지만, 층이 수십 겹으로 늘면 탓이 앞층으로 오며 점점 커집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2010년 자비에 글로로와 요슈아 벤지오는 층이 깊은 신경망이 아무렇게나 정한 첫 값에서는 왜 잘 배우지 못하는지 알아보려고 연구했습니다. 층마다 값과 기울기가 어떻게 변하는지 살핀 뒤 새로운 방법을 내놓았습니다. ReLU에 맞춘 방법은 2015년 허카이밍과 동료들이 냈습니다. 두 방법의 이름은 글로로의 이름과 허카이밍의 성에서 왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.bar { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 14px; margin-top: 10px; }
	.bar p { margin: 0; font-size: 15px; font-weight: 550; line-height: 1.5; }
	.bar .so { font-size: 14px; font-weight: 500; color: var(--ink3); text-align: right; }
	.so b { margin-left: 8px; color: var(--ink); }
	.idle { opacity: 0.45; } /* 모두 같은 숫자로 시작했을 때는 자에서 고른 크기를 쓰지 않는다 */
	@media (max-width: 560px) { .bar { margin-top: 4px; } .bar .so { font-size: 13px; } }
</style>
