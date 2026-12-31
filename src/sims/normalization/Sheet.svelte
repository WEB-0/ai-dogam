<script module lang="ts">
	import { clamp, fmt } from '#kit';
	import { CELLS } from '../../worlds/depth/net.ts';
	import { sizeText } from '../../worlds/depth/view.ts';

	/** 평균과 폭을 짧게. 아주 작거나 큰 값도 읽을 수 있게 적는다 */
	export const short = (v: number) => (v === 0 || (Math.abs(v) >= 0.01 && Math.abs(v) < 1000) ? fmt(v) : (v < 0 ? '−' : '') + sizeText(Math.abs(v)));

	/** 그림의 폭 w 와 줄 수에서 표와 점 그림의 자리(px)를 정한다. span 은 표의 왼쪽과 오른쪽 끝 */
	export function frame(w: number, rows: number) {
		const small = w < 560, room = small ? 120 : 180, line = Math.min(small ? 40 : 58, room / rows);
		const pic = line < 8 ? 0 : Math.min(Math.floor(line - 1), small ? 32 : 40);
		const left = pic ? Math.max(small ? 22 : 30, pic + 8) : 0, panel = small ? w : 284, right = small ? w - 1 : w - panel - 36;
		const cw = (right - left) / CELLS, low = Math.round(rows * line);
		return {
			small, line, pic, left, right, cw, low, span: [left, right] as const,
			/** 표에서 칸이 시작하는 자리 */
			x: (j: number) => Math.round(left + j * cw), y: (i: number) => Math.round(i * line),
			/** 한 줄을 꺼내 보이는 점 그림 */
			dots: small ? { x: 0, y: room + 26, w, h: 138 } : { x: w - panel, y: 0, w: panel, h: room + 20 },
			height: small ? room + 26 + 138 : room + 20
		};
	}
</script>

<script lang="ts">
	/* 한 층에서 나온 값의 표와, 그 가운데 한 줄을 꺼내 정규화 전과 뒤를 견주는 점 그림.
	   표의 가로줄은 함께 넣은 그림, 세로줄은 그 층의 칸 64개다. 배치 정규화는 표를 세로로, 층 정규화는 가로로 잘라 놓아 무엇끼리 맞추는지 보인다.
	   표를 누르거나 쓸면 그 자리의 줄을 꺼낸다. */
	import { alpha, diverge, mix, openSvg, Plot, type Scale } from '#kit';
	import { INK, Y } from '../../worlds/depth/digits.ts';
	import type { Norm } from '../../worlds/depth/net.ts';
	import type { Fixed } from './algo.ts';

	interface Props {
		/** 정규화하기 전의 값. 그림마다 64개 */
		before: Float32Array;
		fixed: Fixed;
		how: Norm;
		/** 가로줄마다 넣은 그림의 번호 */
		ids: readonly number[];
		at: { r: number; c: number };
		onpick: (r: number, c: number) => void;
		/** 다 배운 뒤라 배치 정규화가 모아 둔 평균과 폭을 쓴다 */
		stored?: boolean;
	}
	let { before, fixed, how, ids, at, onpick, stored = false }: Props = $props();

	let w = $state(800);
	const rows = $derived(ids.length);
	const f = $derived(frame(w, rows));
	const down = $derived(how !== 'layer');
	const k = $derived(down ? at.c : at.r);
	/** 꺼낸 줄에 든 값들의 자리 */
	const line = $derived(Array.from({ length: down ? rows : CELLS }, (_, i) => (down ? i * CELLS + at.c : at.r * CELLS + i)));
	const me = $derived(at.r * CELLS + at.c);
	const mean = $derived(fixed.mean[k]), sd = $derived(fixed.sd[k]);

	/** 표에서 가장 짙은 색이 되는 값 */
	const FULL = 2.2;
	/** 점 그림의 눈금 끝. 값이 넘치면 두 배씩 넓힌다 */
	const END = $derived(3.5 * 2 ** Math.max(0, Math.ceil(Math.log2(Math.max(Math.abs(mean) + sd, ...line.map((i) => Math.max(Math.abs(before[i]), Math.abs(fixed.z[i])))) / 3.5))));

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, slit = f.small ? 1.4 : 2, z = fixed.z;
		for (let i = 0; i < rows; i++) {
			const y0 = f.y(i), y1 = f.y(i + 1) - (how === 'layer' ? (f.line > 8 ? 2.5 : 1.8) : 0);
			for (let j = 0; j < CELLS; j++) {
				const x0 = f.x(j), v = z[i * CELLS + j];
				g.fillStyle = diverge(c, Number.isFinite(v) ? v / FULL : 1);
				g.fillRect(x0, y0, f.x(j + 1) - x0 - (how === 'batch' ? slit : 0), y1 - y0);
			}
			if (f.pic) {
				const q = f.pic / 8, y = y0 + (f.line - 1 - f.pic) / 2, from = ids[i] * 64;
				for (let p = 0; p < 64; p++) { g.fillStyle = mix(c.paper, c.ink, INK[from + p]); g.fillRect((p % 8) * q, y + (p >> 3) * q, q + 0.3, q + 0.3); }
			}
		}
		if (how === 'none') { g.strokeStyle = c.rule2; g.lineWidth = 1; g.strokeRect(f.left + 0.5, 0.5, f.right - f.left - 1, f.low - 1); }
		/* 꺼낸 줄 */
		g.strokeStyle = c.hand; g.lineWidth = 2;
		const [x0, x1] = down ? [f.x(at.c), f.x(at.c + 1)] : [f.left, f.right], [y0, y1] = down ? [0, f.low] : [f.y(at.r), f.y(at.r + 1)];
		g.strokeRect(x0 - 1.5, y0 - 0.5, x1 - x0 + 1.5, y1 - y0 + (down ? 1 : 0));
		g.lineWidth = 1.5; g.strokeRect(f.x(at.c) - 1.5, f.y(at.r) - 0.5, f.x(at.c + 1) - f.x(at.c) + 1.5, f.y(at.r + 1) - f.y(at.r));

		const d = f.dots, mid = d.x + d.w / 2, u = (d.w / 2 - 8) / END, X = (v: number) => mid + clamp(Number.isFinite(v) ? v : END, -END, END) * u, up = d.y + (f.small ? 56 : 60), lo = d.y + (f.small ? 100 : 140);
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(mid, up - 14); g.lineTo(mid, lo + 14); g.stroke(); g.setLineDash([]);
		g.strokeStyle = alpha(c.ink3, line.length > 30 ? 0.28 : 0.45);
		for (const i of line) { g.beginPath(); g.moveTo(X(before[i]), up); g.lineTo(X(z[i]), lo); g.stroke(); }
		g.strokeStyle = c.hand; g.lineWidth = 2; g.beginPath(); g.moveTo(X(before[me]), up); g.lineTo(X(z[me]), lo); g.stroke();
		const band = (m: number, r: number, y: number) => {
			g.strokeStyle = g.fillStyle = c.ink; g.lineWidth = 2;
			g.beginPath(); g.moveTo(X(m - r), y); g.lineTo(X(m + r), y); g.moveTo(X(m - r), y - 4); g.lineTo(X(m - r), y + 4); g.moveTo(X(m + r), y - 4); g.lineTo(X(m + r), y + 4); g.stroke();
			g.beginPath(); g.arc(X(m), y, 3.5, 0, 7); g.fill();
		};
		for (const [v, y] of [[before, up], [z, lo]] as const) for (const i of line) {
			g.beginPath(); g.arc(X(v[i]), y, line.length > 30 ? 3 : 4, 0, 7);
			g.fillStyle = alpha(c.model, 0.55); g.fill();
			if (i === me) { g.strokeStyle = c.hand; g.lineWidth = 2; g.beginPath(); g.arc(X(v[i]), y, 6, 0, 7); g.stroke(); }
		}
		band(mean, sd, up - 14);
		if (!stored || how === 'layer') { if (how === 'none') band(mean, sd, lo + 14); else band(0, 1, lo + 14); }
	}

	/** 그림 안의 자리(px)에 있는 줄을 꺼낸다 */
	function pick(px: number, py: number) {
		if (px < f.left - 6 || px > f.right + 6 || py < -4 || py > f.low + 4) return;
		const r = clamp(Math.floor(py / f.line), 0, rows - 1), c = clamp(Math.floor((px - f.left) / f.cw), 0, CELLS - 1);
		if (r !== at.r || c !== at.c) onpick(r, c);
	}
	function over(e: PointerEvent) { const b = (e.currentTarget as Element).getBoundingClientRect(); pick(e.clientX - b.left, e.clientY - b.top); }
	/** 화살표 단추로는 한 줄씩 옮긴다 */
	const STEP: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
	function keys(e: KeyboardEvent) {
		const d = STEP[e.key];
		if (!d) return;
		e.preventDefault(); onpick(clamp(at.r + d[0], 0, rows - 1), clamp(at.c + d[1], 0, CELLS - 1));
	}
	const turn = $derived(how === 'none' ? '' : down ? '세로로 맞추기: ' : '가로로 맞추기: ');
	const name = $derived(down ? `${at.c + 1}번 칸의 값 ${rows}개` : `‘${Y[ids[at.r]]}’ 그림의 값 ${CELLS}개`);
</script>

<div class="sheet" role="presentation" bind:clientWidth={null, (v) => (w = v || 800)} onpointermove={over}>
	<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={1} maxHeight={f.height} cursor="crosshair" {draw} onpress={(p) => pick(1 + p.x * (w - 2), f.height - 1 - p.y * (f.height - 2))}
		label="표. 가로줄은 그림 {rows}장, 세로줄은 칸 {CELLS}개. 꺼낸 줄은 {turn}{name}. 정규화하기 전의 평균 {short(mean)}, 폭 {short(sd)}">
		{#snippet children(s)}
			{const d = $derived(f.dots)}
			<g class={{ small: f.small }}>
				<text x={f.small ? 0 : f.left} y={f.low + 16}>가로줄은 {rows === 1 ? '그림 한 장' : `${f.small ? '' : '함께 넣은 '}그림 ${rows}장`}, 세로줄은 칸 {CELLS}개. 눌러서 줄을 고릅니다</text>
				<text class="strong" x={d.x} y={d.y + 12}>{turn}{name}</text>
				<text x={d.x} y={d.y + 32}>정규화 전</text>
				<text class="n" x={d.x + d.w} y={d.y + 32} text-anchor="end">{stored && how === 'batch' ? '모아 둔 ' : ''}평균 {short(mean)}, 폭 {short(sd)}</text>
				<text x={d.x} y={d.y + d.h - 6}>{how === 'none' ? '그대로 넘김' : '정규화 뒤'}</text>
				<text class="n" x={d.x + d.w} y={d.y + d.h - 6} text-anchor="end">{how === 'none' ? `평균 ${short(mean)}, 폭 ${short(sd)}` : stored && how === 'batch' ? short(fixed.z[me]) : '평균 0, 폭 1'}</text>
				<text class="zero" x={d.x + d.w / 2} y={d.y + (f.small ? 132 : 172)} text-anchor="middle">0</text>
				<g {@attach openSvg} class="reach" role="slider" tabindex="0" aria-label="꺼낸 {down ? '세로줄' : '가로줄'}" aria-valuemin={1} aria-valuemax={down ? CELLS : rows} aria-valuenow={k + 1} aria-valuetext={name} onkeydown={keys}>
					<rect x={down ? f.x(at.c) - 4 : f.left - 4} y={down ? -2 : f.y(at.r) - 4} width={(down ? f.x(at.c + 1) - f.x(at.c) : f.right - f.left) + 6} height={(down ? f.low : f.y(at.r + 1) - f.y(at.r)) + 6} />
				</g>
			</g>
		{/snippet}
	</Plot>
</div>

<style>
	/* 가로로 쓸면 줄을 고르고, 세로로 밀면 쪽이 움직인다 */
	.sheet :global(svg) { touch-action: pan-y !important; }
	.reach { outline: none; pointer-events: none; }
	.reach rect { fill: none; }
	.reach:focus-visible rect { stroke: var(--ink); stroke-width: 2; }
	text { font-size: 13px; fill: var(--ink2); pointer-events: none; }
	.small text { font-size: 12px; }
	.zero { fill: var(--ink3); }
	.strong { fill: var(--ink); font-weight: 650; }
	.n { fill: var(--ink); font-variant-numeric: tabular-nums; }
</style>
