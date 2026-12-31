<script lang="ts">
	/* 층을 지나는 그림 한 장. 맨 위는 층 수마다 맞힌 그림의 수를 세우는 자, 그 아래는 지름길 없는 신경망과 있는 신경망이다.
	   셋이 가로축(층)을 함께 써서, 자의 주황 점을 오른쪽으로 끌면 그 아래의 두 신경망이 그만큼 길어진다.
	     작은 그림   고른 그림이 층 두 개(묶음)를 지날 때마다 나온 값 64개
	     막대        그 자리의 값으로 견주었을 때 짝이 맞는 그림의 수 (algo.ts 의 pairs) */
	import { Handle, Plot, clamp, mix, openSvg, type Scale } from '#kit';
	import { N } from '../../worlds/depth/digits.ts';
	import { DEEPEST } from './algo.ts';

	export interface Row {
		/** 묶음마다 칠할 짙기 0…1. 64개씩 */
		tiles: readonly ArrayLike<number>[];
		pairs: readonly number[];
		/** 신경망의 답과 맞힌 그림의 수. 배우기 전에는 null */
		say: number | null;
		right: number | null;
		/** 층을 빼기 전에 맞힌 수 */
		was?: number;
	}
	interface Props {
		rows: readonly Row[];
		depth: number;
		/** 넣은 그림 64칸과 그 정답 */
		ink: ArrayLike<number>;
		truth: number;
		picked: number;
		gone: boolean;
		/** 다 배운 층 수마다 맞힌 수 [지름길 없음, 있음] */
		runs: readonly { depth: number; right: readonly number[] }[];
		/** 배우는 동안 맞힌 수 */
		live: readonly number[] | null;
		note: string;
		touched: boolean;
		label: string;
		onmove: (depth: number) => void;
		onpick: (b: number) => void;
		onswap: () => void;
	}
	let { rows, depth, ink, truth, picked, gone, runs, live, note, touched, label, onmove, onpick, onswap }: Props = $props();
	const NAME = ['지름길 없음', '지름길 있음'];
	let wide = $state(true);

	function lay(s: Scale) {
		const small = s.w < 560, u = 2 * s.ux, tile = clamp(Math.floor((u - (small ? 3 : 12)) / 8) * 8, 16, 40), big = small ? 24 : 40;
		const p0 = small ? 25 : 33, p1 = p0 + (small ? 52 : 98), grip = p1 + (small ? 14 : 17), top = grip + (small ? 17 : 21);
		const cap = small ? 19 : 25, lab = small ? 15 : 20, gap = small ? 4 : 8, bar = small ? 32 : 56, num = small ? 15 : 18, tall = cap + lab + big + gap + bar + num;
		return {
			small, u, tile, big, lab, bar, num, p0, p1, grip,
			row(k: number) { const y = top + k * (tall + (small ? 3 : 8)), t0 = y + cap + lab; return { cap: y + (small ? 13 : 16), t0, mid: t0 + big / 2, v1: t0 + big + gap + bar }; },
			/** 묶음의 왼쪽 끝 */
			left: (b: number) => s.x(2 * b) + tile / 2 + 1,
			y: (v: number) => p1 - (v / N) * (p1 - p0)
		};
	}
	const half = $derived(depth / 2);
	const all = $derived([...runs, ...(live ? [{ depth, right: live }] : [])].sort((a, b) => a.depth - b.depth));
	const now = $derived(all.find((r) => r.depth === depth)?.right);
	/* 좁은 화면에서는 층 이름과 막대 아래의 수를 고른 묶음에서부터 띄엄띄엄 적는다 */
	const told = (b: number, small: boolean) => !small || b === half - 1 || ((b - picked) % 2 === 0 && b !== half - 2);
	const named = (b: number, small: boolean) => !small || b === picked || ((b + 1) % 5 === 0 && Math.abs(b - picked) > 2);

	function square(g: CanvasRenderingContext2D, x: number, y: number, size: number, color: (k: number) => string, edge: string) {
		const q = size / 8;
		for (let k = 0; k < 64; k++) { g.fillStyle = color(k); g.fillRect(x + (k % 8) * q, y + (k >> 3) * q, q, q); }
		g.strokeStyle = edge; g.lineWidth = 1; g.strokeRect(x - 0.5, y - 0.5, size + 1, size + 1);
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, a = lay(s), x0 = Math.round(s.l) + 1;
		const empty = (x: number, y: number, w: number, h: number) => { g.strokeStyle = c.ink3; g.lineWidth = 1; g.setLineDash([3, 3]); g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); g.setLineDash([]); };
		rows.forEach((r, k) => {
			const { t0, mid, v1 } = a.row(k), m = Math.round(mid) + 0.5, ty = Math.round(mid - a.tile / 2);
			g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 + a.big, m); g.lineTo(s.x(depth) + a.tile / 2 + (a.small ? 4 : 9), m); g.stroke();
			square(g, x0, Math.round(t0), a.big, (i) => mix(c.paper, c.ink, ink[i]), c.rule2);
			r.tiles.forEach((v, b) => {
				const x = Math.round(s.x(2 * b + 2) - a.tile / 2), w = a.small ? 13 : a.tile, y = (r.pairs[b] / N) * a.bar, bx = Math.round(s.x(2 * b + 2) - w / 2);
				if (gone && b === picked) { empty(x, ty, a.tile, a.tile); return; }
				if (!a.small) for (const dx of [10, 6]) { g.fillStyle = c.ink2; g.fillRect(x - dx, ty, 3, a.tile); } // 층 두 개
				g.fillStyle = c.paper; g.fillRect(x, ty, a.tile, a.tile);
				square(g, x, ty, a.tile, (i) => mix(c.paper, c.model, clamp(v[i], 0, 1)), c.rule2);
				g.fillStyle = c.paper2; g.fillRect(bx, v1 - a.bar, w, a.bar);
				g.fillStyle = c.model; g.fillRect(bx, v1 - y, w, y);
			});
			if (k) for (let b = 0; b < half; b++) {
				const from = b ? s.x(2 * b) : x0 + a.big / 2, to = s.x(2 * b + 2), y = ty - 2, up = a.small ? 13 : 21;
				g.strokeStyle = g.fillStyle = c.ink; g.lineWidth = a.small ? 1.25 : 1.75;
				g.beginPath(); g.moveTo(from, b ? y : t0 - 2); g.bezierCurveTo(from + 2, y - up, to - 2, y - up, to, y - 3); g.stroke();
				g.beginPath(); g.moveTo(to, y); g.lineTo(to - 3.5, y - 6); g.lineTo(to + 3.5, y - 6); g.fill();
			}
		});
	}
	const press = (e: KeyboardEvent, f: () => void) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
</script>

<div bind:clientWidth={null, (w) => (wide = (w ?? 800) >= 560)}>
	<Plot x={[-3.6, 33]} y={[0, 1]} axes={false} aspect={0.8} maxHeight={wide ? 512 : 330} {label} {draw}>
		{#snippet children(s)}
			{const a = $derived(lay(s))}
			{const x = $derived(s.x(depth))}
			<g class={{ small: a.small }}>
				<text class="name" x={s.l} y={a.small ? 12 : 15}>층 수마다 맞힌 그림</text>
				<text class="score" x={s.r} y={a.small ? 12 : 15} text-anchor="end">{note}</text>
				{#each [100, 200] as v (v)}<line class="rule" x1={s.x(0)} x2={s.r} y1={a.y(v)} y2={a.y(v)} /><text class="tick" x={s.x(0) - 6} y={a.y(v) + 4} text-anchor="end">{v}</text>{/each}
				<line class="axis" x1={s.x(0)} x2={s.r} y1={a.p1} y2={a.p1} />
				<text class="tick" x={s.l} y={a.grip + 5}>층 수</text>
				{#each [2, 10, 20, 30] as v (v)}{#if Math.abs(v - depth) > (a.small ? 2 : 0)}<text class="tick" x={s.x(v)} y={a.grip + 5} text-anchor="middle">{v}</text>{/if}{/each}
				<line class="at" x1={x} x2={x} y1={a.p0} y2={a.grip} />
				{#each [0, 1] as k (k)}<polyline class={['way', { none: !k }]} points={all.map((r) => `${s.x(r.depth)},${a.y(r.right[k])}`).join(' ')} />{/each}
				{#each all as r (r.depth)}
					{const rx = $derived(s.x(r.depth))}
					<path class="plain dot" d="M{rx} {a.y(r.right[0]) - 10}l9 15.5h-18z" /><circle class="skip dot" cx={rx} cy={a.y(r.right[1])} r="5.5" />
				{/each}
				{#if now}
					{const far = $derived(depth > 26)}
					{const near = $derived(Math.abs(a.y(now[0]) - a.y(now[1])) < 17)}
					<text class="count" x={x + (far ? -13 : 13)} y={a.y(now[1]) + (near ? -2 : 5)} text-anchor={far ? 'end' : 'start'}>{now[1]}장</text>
					<text class="count" x={x + (far ? -13 : 13)} y={a.y(now[0]) + (near ? 15 : 5)} text-anchor={far ? 'end' : 'start'}>{now[0]}장</text>
				{:else if !touched}
					{const far = $derived(depth > 22)}
					<text class="pull" x={x + (far ? -10 : 10)} y={a.p1 - 8} text-anchor={far ? 'end' : 'start'}>끌어 보세요</text>
				{/if}

				{#each rows as r, k (k)}
					{const y = $derived(a.row(k))}
					{const size = $derived(a.small ? 16 : 28)}
					{const ax = $derived(x + a.tile / 2 + (a.small ? 5 : 10))}
					{const rise = $derived(k ? a.lab : 16)}
					{#if k}<circle class="skip" cx={s.l + 7} cy={y.cap - 4.5} r="5.5" />{:else}<path class="plain" d="M{s.l + 7} {y.cap - 11}l6 10.5h-12z" />{/if}
					<text class="name" x={s.l + 19} y={y.cap}>{NAME[k]}</text>
					<text class="score" x={s.r} y={y.cap} text-anchor="end">{#if r.right === null}아직 배우지 않음{:else if r.was !== undefined}빼기 전 {r.was}장, 지금 <tspan>{r.right}장</tspan>{:else}{N}장 가운데 <tspan>{r.right}장</tspan> 맞힘{/if}</text>
					<text class="tick" x={s.l} y={y.v1 - (a.small ? 16 : 26)}>{a.small ? '짝이' : '짝이 맞은'}</text>
					<text class="tick" x={s.l} y={y.v1 - (a.small ? 3 : 10)}>{a.small ? '맞음' : '그림'}</text>
					{#if !k && !a.small}<text class="tick" x={s.l} y={y.t0 - 4}>‘{truth}’ 그림</text>{/if}
					<rect class="pick" x={a.left(picked)} y={y.t0 - rise} width={a.u} height={y.v1 + a.num - y.t0 + rise} />
					{#each r.pairs as v, b (b)}
						{#if !k && named(b, a.small)}<text class="tick" x={s.x(2 * b + 2)} y={y.t0 - 4} text-anchor="middle">{2 * b + 2}층</text>{/if}
						{#if told(b, a.small) && !(gone && b === picked)}<text class={['n', { end: b === half - 1 }]} x={s.x(2 * b + 2)} y={y.v1 + a.num - 4} text-anchor="middle">{v}</text>{/if}
					{/each}
					<rect class={['say', { ask: r.say === null, bad: r.say !== null && r.say !== truth }]} x={ax} y={y.mid - size / 2} width={size} height={size} />
					<text class="digit" x={ax + size / 2} y={y.mid + (a.small ? 4.5 : 7)} text-anchor="middle">{r.say ?? '?'}</text>
				{/each}

				<g {@attach openSvg} class="tap swap" role="button" tabindex="0" aria-label="넣은 ‘{truth}’ 그림 바꾸기" onclick={onswap} onkeydown={(e) => press(e, onswap)}>
					{#each rows as _, k (k)}{const y = $derived(a.row(k))}<rect x={s.l} y={y.t0 - 1} width={a.big + 2} height={a.big + 2} /><rect class="hit" x={s.l - 1} y={y.t0 - 10} width={a.big + 10} height={a.big + 20} />{/each}
				</g>
				{#each { length: half }, b (b)}
					<g {@attach openSvg} class="tap" role="button" tabindex="0" aria-pressed={b === picked} aria-label="{2 * b + 1}층과 {2 * b + 2}층 고르기" onclick={() => onpick(b)} onkeydown={(e) => press(e, () => onpick(b))}>
						<rect class="hit" x={a.left(b)} y={a.row(0).t0 - 16} width={a.u} height={a.row(1).v1 + a.num - a.row(0).t0 + 16} />
					</g>
				{/each}
				<Handle s={{ ...s, grid: 2 }} x={depth} y={s.iy(a.grip)} by={[s.iy(a.grip), s.iy(a.grip)]} bx={[2, DEEPEST]} r={12} inner={String(depth)} label="층 수 {depth}" onmove={(p) => onmove(p.x)} />
			</g>
		{/snippet}
	</Plot>
</div>

<style>
	text { font-size: 13px; fill: var(--ink2); pointer-events: none; }
	.small text { font-size: 12px; }
	.name { font-size: 15px; font-weight: 650; fill: var(--ink); }
	.score { font-size: 14px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.score tspan { font-size: 16px; font-weight: 700; fill: var(--ink); }
	.small .name { font-size: 14px; }
	.small .score { font-size: 13px; }
	.small .score tspan { font-size: 14px; }
	.tick, .small .tick { font-size: 12px; fill: var(--ink3); }
	.n { font-variant-numeric: tabular-nums; }
	.small .n { font-size: 11px; }
	.small .tick, .small .n { paint-order: stroke; stroke: var(--paper); stroke-width: 3px; stroke-linejoin: round; } /* 좁은 화면에서는 주황 테두리가 글자보다 좁다 */
	.end { fill: var(--ink); font-weight: 700; }
	.plain { fill: var(--ink3); }
	.skip { fill: var(--model); }
	.dot { stroke: var(--paper); stroke-width: 1.5; }
	.pick { fill: none; stroke: var(--hand); stroke-width: 2; }
	.say { fill: none; stroke: var(--good); stroke-width: 2; }
	.bad { stroke: var(--err); }
	.ask { stroke: var(--rule2); stroke-dasharray: 3 3; }
	.digit { font-size: 18px; font-weight: 650; fill: var(--ink); }
	.small .digit { font-size: 13px; }
	.rule { stroke: var(--rule); }
	.axis { stroke: var(--rule2); stroke-width: 1.5; }
	.at { stroke: var(--hand); stroke-width: 1.5; }
	.way { fill: none; stroke: var(--model); stroke-width: 2; }
	.none { stroke: var(--ink3); }
	.count, .pull { font-size: 14px; font-weight: 700; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.pull { font-weight: 600; fill: var(--hand-ink); }
	.tap { cursor: pointer; outline: none; touch-action: manipulation; }
	.swap rect { fill: none; stroke: var(--hand); stroke-width: 2; }
	rect.hit, .swap rect.hit { fill: transparent; stroke: none; }
	.tap:hover .hit, .tap:focus-visible .hit { fill: var(--hand); fill-opacity: 0.14; }
</style>
