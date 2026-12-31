<script lang="ts">
	import { Sim, Board, Plot, Chart, Player, Slider, Choice, Formula, Runner, tex, fmt, int, mark, text, alpha, type Scale } from '#kit';
	import { advance, BLANK, countEach, countEnd, finish, pairs, spots, trace, type Queens, type Search, type Spot, type When } from './algo';

	let n = $state(4);
	let when = $state<When>('each');
	let s = $state.raw<Search>(BLANK);
	let mine = $state.raw<readonly Spot[]>([[0, 1], [1, 3], [2, 0], [3, 1]]); // 독자가 놓은 말
	let width = $state(0);
	const stacked = $derived(width > 0 && width < 620); // 좁은 화면에서는 판 아래에 가지 그림

	/* 많이 놓아 봐야 하는 판은 한 화면에 여러 번씩 놓아서, 어느 판이든 열두 초쯤이면 끝나게 한다 */
	const total = $derived(finish(n, when).tries);
	const run = new Runner({
		rate: 2.5,
		step() { s = advance(n, s, when, run.playing ? Math.max(1, Math.ceil(total / 720)) : 1); return !s.end; },
		reset() { s = BLANK; run.rate = Math.min(60, Math.max(2.5, total / 12)); }
	});
	/** 판이나 확인하는 때를 바꾸면 처음부터. 이미 끝난 그림을 보고 있었으면 바꾼 뒤의 끝난 그림을 바로 보인다 */
	function renew() {
		const was = run.done, live = run.playing;
		run.reset();
		if (was) { s = finish(n, when); run.count = s.tries; run.done = true; } else if (live) run.play();
	}
	function begin(size: number, w: When) { n = size; when = w; run.reset(); run.play(); }

	const hand = $derived(run.count === 0);
	const shown = $derived<readonly Spot[]>(hand ? mine.filter(([r, c]) => r < n && c < n) : spots(s.q));
	const row = $derived(s.q.length), col = $derived((s.q[row - 1] ?? 0) + 1);
	/* 놓을 때마다 확인하면 방금 놓은 말만, 다 놓고 나서 확인하면 판이 다 찼을 때에만 본다 */
	const fights = $derived(hand || when === 'each' || row === n ? pairs(shown) : []);
	const solved = $derived(hand ? shown.length === n && !fights.length : s.end === 'found');
	const other = $derived(run.done ? finish(n, when === 'each' ? 'end' : 'each').tries : 0);
	const fast = $derived(run.playing && run.rate > 6);
	const most = $derived(finish(n, 'end').tries);
	const times = $derived(Math.max(other, s.tries) / Math.max(1, Math.min(other, s.tries)));

	const O = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째'];
	/** 방금 되돌아왔다면 놓을 칸이 없던 줄들 */
	const stuck = $derived(s.back < 3 ? O.slice(row, row + s.back).join(' 줄과 ') + ' 줄에' : `${O[row]} 줄부터 ${O[row + s.back - 1]} 줄까지`);
	/* 식에 넣을 줄: 방금 부딪힌 줄. 없으면 둘째 줄을 예로 든다 */
	const skip = $derived(!hand && when === 'each' && fights.length && row < n ? row : 2);

	function put(r: number, c: number, first: boolean) {
		if (!first) return;
		const old = shown;
		run.reset();
		mine = old.some((p) => p[0] === r && p[1] === c) ? old.filter((p) => p[0] !== r || p[1] !== c) : [...old, [r, c]];
	}

	/* 가지 그림: 모든 갈래를 0…1 에 고르게 펼친 자리에 그린다. 첫 답이 나오는 데까지만 보인다 */
	const log = $derived(trace(n));
	const lo = (q: Queens) => q.reduce((v, c, i) => v + c / n ** (i + 1), 0);
	const answer = $derived(finish(n, 'each').q);
	const end = $derived(answer.length ? Math.min(1, (lo(answer) + n ** -n) * 1.05) : 1);

	function tree(g: CanvasRenderingContext2D, z: Scale) {
		const c = z.c, H = z.b - z.t, eps = 1e-12;
		const X = (v: number) => z.l + 8 + (Math.min(v, end) / end) * (z.r - z.l - 16);
		/* 판과 나란히 놓일 때는 층의 높이를 판의 줄에 맞춘다 */
		const Y = (level: number) => (stacked ? z.t + 6 + (level / n) * (H - 32) : level ? z.t + ((level - 0.5) / n) * H : z.t + 6);
		const mid = (a: number, level: number) => X((a + Math.min(a + n ** -level, end)) / 2);
		const spot = (q: Queens) => [mid(lo(q), q.length), Y(q.length)] as const;
		const gap = (level: number) => (z.r - z.l - 16) / end / n ** level;
		/* 가지를 층마다 뻗는다. 너무 촘촘해지면 선 대신 면으로 칠한다 */
		function grow(a: number, level: number, x: number, upto: (v: number, lv: number) => boolean, till: number) {
			if (level === n) return;
			const w = n ** -(level + 1);
			if (gap(level + 1) < 1.6) {
				const r = X(Math.min(a + n ** -level, till));
				g.beginPath(); g.moveTo(x, Y(level)); g.lineTo(X(a), Y(level + 1)); g.lineTo(X(a), Y(n)); g.lineTo(r, Y(n)); g.lineTo(r, Y(level + 1)); g.closePath(); g.fill();
				return;
			}
			for (let k = 0; k < n; k++) {
				const v = a + k * w;
				if (v >= end - eps || !upto(v, level + 1)) break;
				const cx = mid(v, level + 1);
				g.beginPath(); g.moveTo(x, Y(level)); g.lineTo(cx, Y(level + 1)); g.stroke();
				grow(v, level + 1, cx, upto, till);
			}
		}
		const [rx, ry] = [X(end / 2), Y(0)];
		g.lineCap = 'round';
		g.strokeStyle = c.rule2; g.fillStyle = alpha(c.rule2, 0.42); g.lineWidth = 0.8;
		grow(0, 0, rx, () => true, end);

		if (when === 'end' && !hand) {
			const cur = s.end === 'none' ? 1 : lo(s.q), deep = s.end === 'none' ? n : row;
			g.strokeStyle = alpha(c.model, 0.55); g.fillStyle = alpha(c.model, 0.42); g.lineWidth = 1.1;
			grow(0, 0, rx, (v, lv) => (lv <= deep ? v <= cur + eps : v < cur - eps), cur + n ** -deep);
			// 다 놓고 나서야 틀린 것을 안 판들
			const fails = deep === n ? cur : cur - eps;
			g.strokeStyle = g.fillStyle = c.err; g.lineWidth = 1.4;
			if (gap(n) < 2.4) { if (fails > 0) g.fillRect(X(0), Y(n) + 2, X(fails) - X(0), 5); }
			else for (let v = 0; v < fails - eps || (v <= fails + eps && s.end !== 'found' && deep === n); v += n ** -n) { const x = mid(v, n); g.beginPath(); g.moveTo(x, Y(n) + 2); g.lineTo(x, Y(n) + 8); g.stroke(); }
		}
		if (when === 'each' && !hand) for (let i = 0; i < Math.min(s.tries, log.length); i++) {
			const { q, bad } = log[i], [x, y] = spot(q), [px, py] = q.length > 1 ? spot(q.slice(0, -1)) : [rx, ry], room = gap(q.length);
			g.strokeStyle = alpha(bad ? c.err : c.model, bad ? 0.6 : 0.5); g.lineWidth = bad ? 1.1 : 1.6;
			g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke();
			if (bad && room > 3) mark(g, x, y, Math.min(4, room * 0.32), c.err, undefined, 'cross');
		}
		// 지금 판에 놓인 말들이 지나온 가지
		if (!hand && row) {
			const bad = fights.length > 0;
			g.lineJoin = 'round'; g.strokeStyle = c.model; g.lineWidth = 3;
			g.beginPath(); g.moveTo(rx, ry); for (let k = 1; k <= row; k++) g.lineTo(...spot(s.q.slice(0, k))); g.stroke();
			for (let k = 1; k <= row; k++) { const [x, y] = spot(s.q.slice(0, k)); mark(g, x, y, k === row ? 6 : 4.5, k < row ? c.model : solved ? c.good : bad ? c.err : c.model, c.paper); }
			if (solved) { const [x, y] = spot(s.q); text(g, '답', x, y + 19, c['good-ink'], { size: 14, weight: 650, align: 'center', halo: c.paper }); }
		}
		mark(g, rx, ry, 4, c.ink2, c.paper);
	}

	/* 여왕 말 모양: 구슬 다섯 개가 달린 관과 받침 */
	const TIP = [[-0.98, -0.36], [-0.52, -0.72], [0, -0.86], [0.52, -0.72], [0.98, -0.36]] as const;
	const CROWN = 'M-.66 .46-.9-.3-.4 .1-.48-.62-.12 0 0-.76 .12 0 .48-.62 .4 .1 .9-.3 .66 .46ZM-.68 .6H.68V.86H-.68Z' + TIP.map(([x, y]) => `M${x - 0.13} ${y}a.13 .13 0 1 0 .26 0a.13 .13 0 1 0-.26 0Z`).join('');

	/* 판의 크기에 따른 횟수. 세로축은 횟수의 자릿수 */
	const SIZE = Array.from({ length: 17 }, (_, i) => i + 4);
	const EACH = SIZE.map((k) => [k, Math.log10(countEach(k))] as const), END = SIZE.slice(0, 5).map((k) => [k, Math.log10(countEnd(k))] as const);
	const TEN = ['1', '10', '100', '1천', '1만', '10만', '100만', '1천만'];
	const ten = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 && TEN[Math.round(v)]) || int(10 ** v) + '번';
</script>

<Sim
	legend={[
		{ tone: hand ? 'hand' : 'model', text: hand ? '내가 놓은 말' : '기계가 놓은 말과 지나온 가지' }, { tone: 'err', text: hand ? '서로 공격하는 말' : when === 'each' ? '서로 공격하는 말과 버린 가지' : '서로 공격하는 말과 틀린 판', mark: 'line' },
		{ tone: 'rule2', text: '가 보지 않은 가지', mark: 'line' },
		...(solved ? [{ tone: 'good' as const, text: '조건을 모두 지킨 답' }] : [])
	]}
	predict={{
		ask: '8칸 판에서 여덟 개를 다 놓고 나서 조건을 확인하면, 답을 찾기까지 말을 1,485,548번 놓아 봐야 합니다. 하나 놓을 때마다 확인하면 몇 번으로 줄까요?',
		options: ['70만 번쯤. 절반으로 준다', '10만 번쯤. 열 배 넘게 준다', '천 번이 안 된다'],
		answer: 2,
		because: '876번입니다. 맨 위의 두 말이 이미 서로 공격하면 그 아래에 무엇을 놓아도 답이 되지 않습니다. 둘째 줄에서 바로 알아채면 아래 여섯 줄을 채우는 262,144가지를 한꺼번에 건너뜁니다.',
		check: '판의 크기를 8로 바꾸고 두 방법으로 찾아보세요.'
	}}
	change={{ from: 'bfs-dfs', text: '한 길로 깊이 내려가는 것은 깊이 우선과 같지만, 조건을 어긴 순간 그 아래는 보지 않고 되돌아옵니다.' }}
	tries={[
		{ title: '4칸 판에서 다 놓고 나서 확인하기', look: '이미 공격하는 말이 있어도 모르고 맨 아랫줄까지 놓습니다. 가지가 바닥까지 빽빽하게 차고, 26번이면 될 일에 154번이 걸립니다.', run: () => begin(4, 'end') },
		{ title: '8칸 판에서 다 놓고 나서 확인하기', look: '아래쪽 말은 눈에 보이지 않을 만큼 빨리 바뀌는데 윗줄의 말은 좀처럼 움직이지 않습니다. 끝나면 ‘놓을 때마다’로 바꾸어 횟수를 견주어 보세요.', run: () => begin(8, 'end') },
		{ title: '답이 없는 3칸 판', look: '어디에 놓아도 막힙니다. 답이 없다는 것도 남은 갈래를 모두 확인한 뒤에야 알 수 있습니다.', run: () => begin(3, 'each') }
	]}
	pre="‘여기까지만 된다’에 적은 145번(막힌 칸을 미리 지우는 방법으로 20칸 판을 푼 횟수)"
>
	{#snippet intro()}
		<p>여왕 말은 가로, 세로, 대각선으로 끝까지 공격합니다. 4칸 판에 여왕 네 개를 서로 공격하지 않게 놓아야 합니다. 칸을 눌러 직접 놓아 본 다음, 기계가 찾는 모습을 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two" bind:clientWidth={width}>
			<Board rows={n} cols={n} maxHeight={stacked ? 256 : 372} label="{n}칸 판. 칸을 누르면 여왕 말을 놓거나 뺍니다" tap onpaint={put}
				fill={(r, c) => (solved && shown.some((p) => p[0] === r && p[1] === c) ? 'var(--good-wash)' : (r + c) % 2 ? 'var(--paper2)' : undefined)}
				cellText={(r, c) => `${r + 1}번째 줄 ${c + 1}번째 칸${shown.some((p) => p[0] === r && p[1] === c) ? ', 여왕 있음' : ''}`}>
				{#snippet children(b)}
					{#each fights as [p, q], i (i)}<line class="fight" x1={b.cx(p[1])} y1={b.cy(p[0])} x2={b.cx(q[1])} y2={b.cy(q[0])} />{/each}
					{#each shown as [r, c] (r * 10 + c)}<path class={['queen', { hand }]} d={CROWN} transform="translate({b.cx(c)} {b.cy(r)}) scale({b.cell * 0.3})" />{/each}
				{/snippet}
			</Board>
			<div>
				<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={1} maxHeight={stacked ? 200 : 372} label="말을 놓아 본 순서를 위에서 아래로 뻗은 가지로 그린 그림" draw={tree} />
			</div>
		</div>
		<p class="cap">가지 하나가 말 하나를 놓아 본 것입니다. 가지의 층은 판의 줄과 같고, 첫 답이 나오는 곳까지만 그렸습니다.</p>
		<dl class="count" aria-label="말을 놓아 본 횟수">
			{#each [['each', '놓을 때마다 확인'], ['end', '다 놓고 나서 확인']] as const as [k, name] (k)}
				{const v = $derived(when === k ? s.tries : other)}
				<dt class={{ off: !v && when !== k }}>{name}</dt>
				<dd><i class={k} style:width="{((100 * v) / most).toFixed(3)}%"></i></dd>
				<dd class={['num', { off: !v }]}>{v ? int(v) + '번' : '–'}</dd>
			{/each}
		</dl>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="찾기" step="한 번 놓기" />
		<Choice label="조건을 확인하는 때" bind:value={when} options={[{ value: 'each', label: '놓을 때마다' }, { value: 'end', label: '다 놓고 나서' }]} onchange={renew} />
		<Slider label="판의 크기" bind:value={n} min={3} max={8} f={(v) => v + '칸'} onchange={renew} />
	{/snippet}

	{#snippet now()}
		{#if hand}
			{#if solved}
				<p>여왕 {n}개를 모두 놓았고 서로 공격하는 짝이 없습니다. 조건을 모두 지킨 답입니다.</p>
				<p>‘찾기’를 눌러 기계는 몇 번 만에 찾는지 보세요.</p>
			{:else}
				<p>여왕 <b class="num">{shown.length}</b>개를 놓았고, 서로 공격하는 짝이 <b class="num">{fights.length}</b>쌍 있습니다.</p>
				<p>말을 누르면 빠지고 빈칸을 누르면 놓입니다. {fights.length ? '자홍색 선이 없어지게 옮겨 보세요.' : `${n}개가 될 때까지 더 놓아 보세요.`}</p>
			{/if}
		{:else if s.end === 'found'}
			<p><b class="num">{int(s.tries)}</b>번 놓아 보고 답을 찾았습니다.</p>
			<p>{when === 'each' ? `다 놓고 나서 확인하면 같은 답을 찾는 데 ${int(other)}번이 걸립니다. ${times < 10 ? fmt(times, 1) : int(times)}배입니다.` : `놓을 때마다 확인하면 ${int(other)}번 만에 같은 답을 찾습니다. ${int(Math.round(times))}분의 1쯤입니다.`}</p>
		{:else if s.end === 'none'}
			<p><b class="num">{int(s.tries)}</b>번 놓아 보고, {n}칸 판에는 답이 없다는 것을 알았습니다.</p>
			<p>가 볼 수 있는 갈래가 하나도 남지 않았습니다.</p>
		{:else if fast}
			<p>지금까지 <b class="num">{int(s.tries)}</b>번 놓아 보았습니다.</p>
			<p>맨 윗줄의 말은 아직 {O[s.q[0]]} 칸에 있습니다.</p>
		{:else if when === 'end'}
			<p><b class="num">{int(s.tries)}</b>번째로 놓은 말입니다.</p>
			<p>{row < n ? '아직 조건을 확인하지 않았습니다. 공격하는 말이 있어도 모르고 다음 줄로 내려갑니다.' : `다 놓고 보니 ${fights.length}쌍이 서로 공격합니다. 맨 아랫줄부터 다시 옮깁니다.`}</p>
		{:else}
			<p><b class="num">{s.tries}</b>번째로 놓아 본 말입니다. {s.back ? `${stuck} 놓을 칸이 더 없어서 ${O[row - 1]} 줄로 되돌아와 ${O[col - 1]} 칸으로 옮겼습니다.` : `${O[row - 1]} 줄 ${O[col - 1]} 칸입니다.`}</p>
			<p>{fights.length ? `${O[fights[0][0][0]]} 줄의 말이 공격하는 칸입니다. ${row < n ? `이 아래를 채우는 ${int(n ** (n - row))}가지는 보지 않고 건너뜁니다.` : '여기에는 놓을 수 없습니다.'}` : `${row > 1 ? '윗줄의 말이 공격하지 않는 칸이니' : '아직 부딪힐 말이 없으니'} 다음 줄로 내려갑니다.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>조건을 모두 지키는 답을 찾는 문제를 <b>제약 충족</b> 문제라고 합니다. 스도쿠나 시간표 짜기도 여기에 듭니다. 여왕은 한 줄에 하나밖에 놓지 못하니 위에서부터 한 줄씩 채웁니다. 윗줄의 말이 공격하는 칸이면 옆 칸으로 옮기고, 그 줄에 놓을 칸이 하나도 없으면 윗줄로 되돌아가 그 말을 옮깁니다. 막히면 되돌아가는 이 방법이 <b>백트래킹</b>입니다.</p>
		<p>위의 두 말이 이미 서로 공격하면 아래에 무엇을 놓아도 답이 되지 않습니다. 놓자마자 확인하면 그 아래 갈래를 통째로 건너뜁니다. 다 놓고 나서 확인하면 그 갈래도 끝까지 놓아 봅니다. 횟수는 말을 판에 올려놓을 때마다 하나씩 셌습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`q_i\neq q_j,\qquad |q_i-q_j|\neq|i-j|`} say="큐 아이와 큐 제이가 같지 않고, 그 둘의 차이가 줄 번호의 차이와도 같지 않다">
			두 말이 지켜야 하는 조건입니다. q는 말이 선 칸의 번호, i와 j는 줄의 번호입니다. 앞의 식은 세로로, 뒤의 식은 대각선으로 부딪히지 않는다는 뜻입니다.
		</Formula>
		<Formula html={tex`\hand{\live{n}{4}}^{\,\hand{\live{n}{4}}-\model{\live{r}{2}}}=\live{k}{16}`} live={{ n, r: skip, k: int(n ** (n - skip)) }} say="판의 크기 엔을 엔 빼기 알 번 곱한 수">
			<span class="k-hand">{n}칸</span> 판의 <span class="k-model">{O[skip - 1]} 줄</span>에서 부딪힌 것을 바로 알면, 그 아래 {n - skip}줄을 채우는 {int(n ** (n - skip))}가지를 건너뜁니다. 위쪽에서 일찍 알아챌수록 많이 건너뜁니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="판의 크기에 따라 첫 답까지 놓아 본 횟수" height={260} y={[1, 7]} fy={ten} xlabel="판의 크기 (칸)" ylabel="놓아 본 횟수 (눈금 하나에 백 배)" fx={(v) => String(v)}
			series={[{ name: '놓을 때마다 확인', data: EACH, tone: 'model' }, { name: '다 놓고 나서 확인 (8칸까지)', data: END, tone: 'ink3', dash: true }]} vline={{ at: Math.max(4, n), text: `지금 ${n}칸` }} />
	{/snippet}

	{#snippet limit()}
		<p>작은 판이 금방 풀린다고 큰 판도 그런 것은 아닙니다. 놓을 때마다 확인해도 20칸 판에서는 첫 답까지 3,992,510번이 걸립니다. 그래서 실제 프로그램은 막힌 칸을 미리 지우고 남은 칸이 가장 적은 줄부터 채웁니다. 그러면 20칸 판도 145번 만에 풀립니다.</p>
		<p>조건은 사람이 빠짐없이 적어 주어야 합니다. 대각선 조건을 빠뜨리면 기계는 대각선으로 부딪히는 판을 답이라고 내놓습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>여덟 여왕 문제는 1848년 체스 문제를 만들던 막스 베첼이 냈고, 1850년에 프란츠 나우크가 답을 발표했습니다. ‘백트랙’이라는 이름은 1950년대에 수학자 데릭 레머가 붙였다고 전해집니다. 1965년 솔로몬 골롬과 레너드 보머트가 이 방법을 여러 문제에 두루 쓸 수 있게 정리한 논문을 냈습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 372px) minmax(0, 1fr); gap: 28px; align-items: start; }
	.fight { stroke: var(--err); stroke-width: 3; stroke-linecap: round; pointer-events: none; }
	.queen { fill: var(--model); stroke: var(--paper); stroke-width: 2.5; vector-effect: non-scaling-stroke; stroke-linejoin: round; paint-order: stroke; pointer-events: none; }
	.queen.hand { fill: var(--hand); }
	.count { display: grid; grid-template-columns: 8.4em minmax(40px, 1fr) 6.2em; column-gap: 12px; row-gap: 4px; align-items: center; margin: 0; font-size: 15px; line-height: 1.7; }
	.count dd { margin: 0; }
	.count i { display: block; height: 14px; min-width: 1px; border-radius: 0 3px 3px 0; background: var(--ink3); }
	.count .each { background: var(--model); }
	.count .num { text-align: right; font-weight: 650; }
	.count .off { color: var(--ink3); font-weight: 400; }
	.cap { margin: 10px 0 8px; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	@media (max-width: 720px) { .two { grid-template-columns: minmax(0, 1fr); gap: 10px; } }
</style>
