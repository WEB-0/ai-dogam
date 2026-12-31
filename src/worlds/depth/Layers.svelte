<script lang="ts">
	/* 여러 겹을 지나는 값. 가중치 초기화(73), 배치·층 정규화(75), ResNet(106)이 함께 쓴다.
	   층을 왼쪽에서 오른쪽으로 기둥처럼 늘어놓고, 층마다 위에서 아래로 다음을 보인다.
	     작은 그림   고른 그림 한 장이 그 층의 칸 64개에서 낸 값. 짙을수록 0에서 멀다
	     값의 모양   여러 장을 넣었을 때 값이 퍼진 모양. 세로가 값이고, 넓을수록 그 값을 낸 칸이 많다. ReLU 가 0으로 끈 칸은 뺐다.
	                 눈금(view.ts 의 SPAN)을 넘친 값은 꼭대기의 짧은 막대와 세모로 나온다
	     크기        그 값들이 0에서 보통 얼마나 떨어져 있나
	     탓          뒤에서 돌아온 탓(기울기)의 크기. 맨 뒤층을 1로 보고, 2를 넘으면 위로 자른다

	   쓰는 법
	     const net = new Deep({ depth: 10, act: 'relu', sd: HE, norm: 'none', skip: false, seed: 1 });   // net.ts
	     const seen = look(net, ids);                                                                    // train.ts
	     <Layers cols={columns(seen, 'relu')} act="relu" ink={그림 64칸} cells={one(seen, 0)} label="…" />   // columns, one 은 view.ts
	   ink 와 cells 를 빼면 작은 그림 줄이 없어지고, back={false} 면 탓 줄이 없어진다. 층은 서른 개까지 들어간다(좁으면 이름과 숫자를 건너뛰며 적는다).
	   skip 을 켜면 층 두 개마다 건너뛰는 지름길을 호로 그린다. onpick 을 주면 층 두 개 묶음을 누를 수 있고, gone 에 든 묶음은 빈 자리로 그린다
	   (묶음을 빼도 지름길은 남아 값이 그리로 지나간다). look 에도 같은 gone 을 넘겨야 뒤층의 값이 맞는다.
	   picked 를 주면 그 층(0부터)에 주황 테두리를 두르고, onlayer 를 주면 층을 눌러 고를 수 있다. 고른 층을 바로 아래 그림에서 크게 보일 때는
	   그 그림의 왼쪽과 오른쪽 끝을 fan 으로 알려 주면 테두리에서 거기로 퍼지는 두 줄을 긋는다(75).
	   글자는 모두 화면 폭에 맞춰 놓이니 높이만 height 로 바꾼다. [넓은 화면, 좁은 화면] 으로 따로 줄 수도 있다. */
	import { Plot, openSvg, alpha, arrow, clamp, mix, type Scale } from '#kit';
	import { roughWidth } from '#kit/scale.ts';
	import type { Act } from './net.ts';
	import { BINS, sizeText, SPAN, type Column } from './view.ts';

	interface Props {
		cols: readonly Column[];
		act: Act;
		/** 화면을 읽어 주는 사람에게 들려줄 설명 */
		label: string;
		/** 넣은 그림 64칸 (0 빈 종이 … 1 먹) */
		ink?: ArrayLike<number>;
		/** 층마다 그 그림이 낸 값 64개 */
		cells?: readonly ArrayLike<number>[];
		/** 넣은 그림을 누르면 부른다. 주면 그림의 테두리가 주황이 된다 */
		onswap?: () => void;
		back?: boolean;
		skip?: boolean;
		/** 빼 버린 묶음(층 두 개)의 번호 */
		gone?: ReadonlySet<number>;
		onpick?: (block: number) => void;
		/** 골라 놓은 층(0부터) */
		picked?: number;
		onlayer?: (l: number) => void;
		/** 폭 w 를 받아, 고른 층을 크게 보이는 아래 그림의 [왼쪽 끝, 오른쪽 끝](px)을 돌려준다 */
		fan?: (w: number) => readonly [number, number];
		/** 그림의 높이(px) 또는 [넓은 화면, 좁은 화면] 의 높이. 없으면 화면 폭에 맞춘다 */
		height?: number | readonly [number, number];
	}
	let { cols, act, label, ink, cells, onswap, back = true, skip = false, gone, onpick, picked, onlayer, fan, height }: Props = $props();

	const n = $derived(cols.length);
	let wide = $state(true);
	const tall = $derived(typeof height === 'object' ? height[wide ? 0 : 1] : (height ?? (wide ? 366 : 200)));
	const TICKS: Record<Act, number[]> = { tanh: [1, 0, -1], relu: [4, 2, 0] };
	/** 작은 그림에서 가장 짙은 색이 되는 값 */
	const FULL: Record<Act, number> = { tanh: 1, relu: 2.5 };
	const out = (l: number) => gone?.has(l >> 1) ?? false;

	/** 폭과 높이에서 줄마다의 자리를 정한다 */
	function lay(s: Scale) {
		const small = s.w < 560, x0 = s.l + (small ? 38 : 84), cw = (s.r - x0) / n, num = small ? 15 : 18, bar = back ? (small ? 26 : 48) : 0;
		const pic = cells ? Math.floor(Math.min(small ? 28 : 48, cw - 4) / 8) * 8 : 0, pics = pic >= 16;
		const arc = s.t + 17, p0 = arc + (skip ? 18 : 2), v0 = p0 + (pics ? pic + (small ? 7 : 12) : 4);
		const b1 = s.b - num - (fan ? (small ? 12 : 16) : 0), v1 = back ? b1 - bar - (small ? 7 : 12) - num : b1;
		const [lo, hi] = SPAN[act], top = v0 + (act === 'relu' ? 12 : 6), low = v1 - 7;
		return {
			small, x0, cw, num, bar, pic, pics, arc, p0, v0, v1, b1, half: Math.min(cw * 0.43, 34),
			cx: (l: number) => x0 + (l + 0.5) * cw, y: (v: number) => low - ((v - lo) / (hi - lo)) * (low - top), bin: (low - top) / (act === 'relu' ? BINS : BINS - 1),
			/** 이름과 숫자를 몇 층마다 적나 */
			each: (need: number) => Math.max(1, Math.ceil(need / cw))
		};
	}
	const told = (l: number, k: number) => (n - 1 - l) % k === 0;
	/** 숫자는 고른 층의 것을 먼저 적고, 거기에 닿을 이웃은 뺀다 */
	const said = (l: number, k: number) => (picked === undefined ? told(l, k) : l === picked ? n - 1 - l >= k || l === n - 1 : told(l, k) && Math.abs(l - picked) >= k);
	/** 적을 숫자 가운데 가장 긴 것의 폭. 좁으면 이만큼 떨어지게 건너뛰며 적는다 */
	const longest = $derived(0.94 * Math.max(...cols.map((q) => Math.max(roughWidth(sizeText(q.size)), roughWidth(sizeText(q.back))))));
	/** 가운데가 x 인 글자가 그림 밖으로 나가지 않게 민다 */
	const keep = (s: Scale, x: number, t: string) => { const w = roughWidth(t) / 2 + 2; return clamp(x, s.l + w, s.r - w); };

	function tile(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: (k: number) => string) {
		const q = size / 8;
		for (let k = 0; k < 64; k++) { g.fillStyle = color(k); g.fillRect(x + (k % 8) * q, y + (k >> 3) * q, q, q); }
	}
	function tip(g: CanvasRenderingContext2D, x: number, y: number) { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x - 5, y); g.lineTo(x + 5, y); g.fill(); }

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, a = lay(s), relu = act === 'relu';
		g.lineWidth = 1;
		for (const v of TICKS[act]) { const y = Math.round(a.y(v)) + 0.5; g.strokeStyle = v ? c.rule : c.rule2; g.beginPath(); g.moveTo(a.x0 - 3, y); g.lineTo(s.r, y); g.stroke(); }
		if (a.pics) {
			const y = Math.round(a.p0);
			if (ink) tile(g, Math.round(s.l) + 1, y, a.pic, (k) => mix(c.paper, c.ink, ink[k]));
			cells!.forEach((v, l) => {
				if (out(l)) return;
				const x = Math.round(a.cx(l) - a.pic / 2);
				tile(g, x, y, a.pic, (k) => alpha(c.model, clamp(Math.abs(v[k]) / FULL[act], 0, 1)));
				g.strokeStyle = c.rule2; g.strokeRect(x - 0.5, y - 0.5, a.pic + 1, a.pic + 1);
			});
			if (!a.small && a.cw > a.pic + 18) for (let l = 0; l < n; l++) if (!out(l)) { const x1 = a.cx(l) - a.pic / 2 - 5, from = l ? a.cx(l - 1) + a.pic / 2 + 5 : s.l + a.pic + 7; arrow(g, Math.max(from, x1 - 18), y + a.pic / 2, x1, y + a.pic / 2, c.ink3, 1.5, 6); }
		}
		cols.forEach((q, l) => {
			const x = a.cx(l);
			if (out(l)) { g.strokeStyle = c.ink3; g.setLineDash([3, 4]); g.strokeRect(x - a.half, a.v0 + 6, 2 * a.half, a.v1 - a.v0 - 12); g.setLineDash([]); return; }
			const most = Math.max(q.over, ...q.bins) || 1;
			g.fillStyle = c.model;
			q.bins.forEach((p, i) => {
				if (!p) return;
				const w = Math.max(1, (p / most) * 2 * a.half), y = relu ? a.y(0) - (i + 1) * a.bin : a.y(SPAN[act][0]) - (i + 0.5) * a.bin;
				g.fillRect(x - w / 2, y, w, Math.max(1, a.bin - (a.bin > 3 ? 0.7 : 0.3)));
			});
			if (q.over > 0.004) { const w = Math.max(2, (q.over / most) * 2 * a.half), y = a.y(SPAN[act][1]) - 5; g.fillRect(x - w / 2, y, w, 4); tip(g, x, y - 1); }
			if (!back) return;
			const w = Math.min(a.cw * 0.5, 30), t = q.back > 2 ? a.bar - 6 : (q.back / 2) * (a.bar - 6);
			g.fillStyle = c.err;
			if (q.back > 0) g.fillRect(x - w / 2, a.b1 - 1 - Math.max(1, t), w, Math.max(1, t));
			if (q.back > 2) tip(g, x, a.b1 - 1 - t);
		});
		arrow(g, a.x0 - 3, a.v1, s.r, a.v1, c.model, 1.5, 7);
		if (back) arrow(g, s.r, a.b1, a.x0 - 3, a.b1, c.err, 1.5, 7);
		if (skip) for (let b = 0; 2 * b + 1 < n; b++) {
			const from = a.cx(2 * b) - a.cw * 0.4, to = a.cx(2 * b + 1) + a.cw * 0.4, y = a.arc + 14;
			g.strokeStyle = g.fillStyle = c.ink2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(from, y); g.bezierCurveTo(from, y - 15, to, y - 15, to, y - 3); g.stroke();
			g.beginPath(); g.moveTo(to, y + 1); g.lineTo(to - 3.5, y - 5); g.lineTo(to + 3.5, y - 5); g.fill();
		}
		if (picked !== undefined) {
			const half = Math.max(a.cw / 2 - 2, 14), x0 = a.cx(picked) - half, x1 = x0 + 2 * half, y1 = a.v1 + a.num + 2; // 좁아도 아래 숫자가 테두리 안에 든다
			g.strokeStyle = c.hand; g.lineWidth = 2; g.strokeRect(x0, s.t, x1 - x0, y1 - s.t);
			if (fan) { const [l, r] = fan(s.w); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, y1); g.lineTo(l, s.h); g.moveTo(x1, y1); g.lineTo(r, s.h); g.stroke(); }
		}
	}
	const press = (e: KeyboardEvent, f: () => void) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
</script>

<div bind:clientWidth={null, (w) => (wide = (w ?? 800) >= 560)}>
	<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={1} maxHeight={tall} {label} {draw}>
		{#snippet children(s)}
			{const a = $derived(lay(s))}
			{const names = $derived(a.each(a.small ? 24 : 30))}
			{const nums = $derived(a.each(Math.max(a.small ? 66 : 50, longest + 6) + Math.max(0, (longest - a.cw) / 2)))}
			<g class={{ small: a.small }}>
				{#if a.pics && ink}
					<text x={s.l} y={s.t + 12}>{a.small ? '그림' : '넣은 그림'}</text>
					{#if onswap}
						<g {@attach openSvg} class="swap" role="button" tabindex="0" aria-label="넣은 그림 바꾸기" onclick={onswap} onkeydown={(e) => press(e, onswap)}>
							<rect x={s.l} y={a.p0 - 1} width={a.pic + 2} height={a.pic + 2} /><rect class="hit" x={s.l - 1} y={a.p0 - 14} width={Math.max(44, a.pic + 4)} height={a.pic + 24} />
						</g>
					{/if}
				{/if}
				{#each cols as q, l (l)}
					{#if told(l, names)}<text class={{ gone: out(l) }} x={a.cx(l)} y={s.t + 12} text-anchor="middle">{l + 1}{a.cw < 24 ? '' : '층'}</text>{/if}
					{#if said(l, nums) && !out(l)}
						{const size = $derived(sizeText(q.size))}
						{const blame = $derived(sizeText(q.back))}
						<text class={['n', { end: l === n - 1 }]} x={keep(s, a.cx(l), size)} y={a.v1 + a.num - 2} text-anchor="middle">{size}</text>
						{#if back}<text class={['n', { end: l === 0 }]} x={keep(s, a.cx(l), blame)} y={a.b1 + a.num - 2} text-anchor="middle">{blame}</text>{/if}
					{/if}
				{/each}
				{#each TICKS[act] as v (v)}<text class="tick" x={a.x0 - 8} y={a.y(v) + 4} text-anchor="end">{v < 0 ? '−' + -v : v}</text>{/each}
				<text x={s.l} y={(a.y(SPAN[act][0]) + a.y(SPAN[act][1])) / 2 + 4}>{a.small ? '값' : '칸의 값'}</text>
				<text x={s.l} y={a.v1 + a.num - 2}>크기</text>
				{#if back}<text x={s.l} y={a.b1 - a.bar / 2 + 6}>{a.small ? '탓' : '돌아온 탓'}</text>{/if}
				{#if back && !a.small}<text class="tick" x={s.l} y={a.b1 + a.num - 2}>{n}층이 1</text>{/if}
				{#if onlayer}
					{#each cols as _, l (l)}
						<g {@attach openSvg} class="block" role="button" tabindex="0" aria-pressed={picked === l} aria-label="{l + 1}층의 표 보기" onclick={() => onlayer(l)} onkeydown={(e) => press(e, () => onlayer(l))}>
							<rect class="hit" x={a.x0 + l * a.cw} y={s.t} width={a.cw} height={a.v1 + a.num - s.t} />
						</g>
					{/each}
				{/if}
				{#if onpick}
					{#each { length: n >> 1 }, b (b)}
						<g {@attach openSvg} class="block" role="button" tabindex="0" aria-pressed={!gone?.has(b)} aria-label="{2 * b + 1}층 {2 * b + 2}층" onclick={() => onpick(b)} onkeydown={(e) => press(e, () => onpick(b))}>
							<rect class="hit" x={a.x0 + 2 * b * a.cw} y={s.t} width={2 * a.cw} height={a.v1 - s.t} />
						</g>
					{/each}
				{/if}
			</g>
		{/snippet}
	</Plot>
</div>

<style>
	text { font-size: 13px; fill: var(--ink2); pointer-events: none; }
	.small text { font-size: 12px; }
	.n { font-variant-numeric: tabular-nums; }
	.end { fill: var(--ink); font-weight: 700; }
	.gone { fill: var(--ink3); text-decoration: line-through; }
	.tick { font-size: 12px; fill: var(--ink3); }
	.swap, .block { cursor: pointer; outline: none; }
	.swap rect { fill: none; stroke: var(--hand); stroke-width: 2; }
	rect.hit, .swap rect.hit { fill: transparent; stroke: none; }
	.swap:hover .hit, .swap:focus-visible .hit, .block:hover .hit, .block:focus-visible .hit { fill: var(--hand); fill-opacity: 0.14; }
</style>
