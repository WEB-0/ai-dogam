<script lang="ts">
	/* 상태와 상태 사이의 화살표. 굵기가 넘어갈 확률이다. 화살표를 누르면 그 확률을 고른다. */
	import { openSvg, Plot, pct, type Scale } from '#kit';
	import type { Sky } from './weather';
	interface Props {
		P: readonly (readonly number[])[];
		sky: readonly Sky[];
		/** 상태의 자리. 왼쪽 위가 (0, 0), 오른쪽 아래가 (1, 1) */
		at: readonly (readonly [number, number])[];
		/** 자기에게 돌아오는 화살표를 붙일 쪽(도). 0 오른쪽, 90 아래 */
		loop: readonly number[];
		/** 이름을 적을 쪽 */
		side: readonly ('left' | 'right' | 'above' | 'below')[];
		/** 이름을 위아래로 옮길 px */
		lift?: readonly number[];
		label: string;
		height?: number; width?: number;
		/** 화살표가 휘는 정도 */
		bend?: number;
		/** 숫자를 붙일 자리 (0 출발, 1 도착) */
		tag?: readonly (readonly number[])[];
		pick?: readonly [number, number] | null;
		onpick?: (i: number, j: number) => void;
	}
	let { P, sky, at, loop, side, lift, label, height = 400, width = 250, bend = 0.1, tag, pick = null, onpick }: Props = $props();
	const R = 15;
	type V = readonly [number, number];
	interface Way { i: number; j: number; p: number; d: string; head: string; w: number; tx: number; ty: number; on: boolean }

	const bez = (p: V[], t: number): V => { const u = 1 - t; return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k]) as unknown as V; };
	function ways(s: Scale): Way[] {
		const c = at.map(([x, y]) => [x * s.w, y * s.h] as V), out: Way[] = [];
		P.forEach((row, i) => row.forEach((p, j) => {
			const on = pick?.[0] === i && pick?.[1] === j, w = p > 0 ? 1.2 + 8 * p : 1.5;
			let q: V[], tx: number, ty: number, t0 = 0, t1 = 1;
			if (i === j) {
				const a = (loop[i] * Math.PI) / 180, u = (k: number, r: number): V => [c[i][0] + Math.cos(a + k) * r, c[i][1] + Math.sin(a + k) * r];
				q = [u(-0.62, R + 3), u(-0.72, R + 42), u(0.72, R + 42), u(0.62, R + 4)];
				[tx, ty] = u(0, R + 47);
			} else {
				const [ax, ay] = c[i], [bx, by] = c[j], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), nx = dy / L, ny = -dx / L, k = bend * L;
				q = [c[i], [ax + dx / 3 + nx * k, ay + dy / 3 + ny * k], [ax + (2 * dx) / 3 + nx * k, ay + (2 * dy) / 3 + ny * k], c[j]];
				const far = (t: number, z: V) => { const m = bez(q, t); return Math.hypot(m[0] - z[0], m[1] - z[1]); };
				while (far(t0, c[i]) < R + 4) t0 += 0.005;
				while (far(t1, c[j]) < R + 5) t1 -= 0.005;
				const m = bez(q, tag?.[i][j] ?? 0.5); tx = m[0] + nx * (14 + w / 2 + 5 * Math.abs(nx)); ty = m[1] + ny * (12 + w / 2);
			}
			/* 화살촉 길이만큼 선을 짧게 끊는다 */
			const H = 8 + w * 0.9, end = bez(q, t1); let tb = t1;
			while (tb > t0 && Math.hypot(bez(q, tb)[0] - end[0], bez(q, tb)[1] - end[1]) < H) tb -= 0.005;
			const base = bez(q, tb), L = Math.hypot(end[0] - base[0], end[1] - base[1]) || 1, ex = (end[0] - base[0]) / L, ey = (end[1] - base[1]) / L, half = 4 + w * 0.62;
			let d = ''; const n = 24;
			for (let k = 0; k <= n; k++) { const m = bez(q, t0 + ((Math.min(t1, tb + 0.01) - t0) * k) / n); d += (k ? 'L' : 'M') + m[0].toFixed(1) + ' ' + m[1].toFixed(1); }
			out.push({ i, j, p, d, w, on, tx, ty, head: `M${end[0].toFixed(1)} ${end[1].toFixed(1)}L${(base[0] - ey * half).toFixed(1)} ${(base[1] + ex * half).toFixed(1)}L${(base[0] + ey * half).toFixed(1)} ${(base[1] - ex * half).toFixed(1)}Z` });
		}));
		return out.sort((a, b) => Number(a.on) - Number(b.on));
	}
	const say = (i: number, j: number) => (i === j ? `${sky[i].day} 다음 날 또 ${sky[j].will} 확률` : `${sky[i].day} 다음 날 ${sky[j].will} 확률`);
</script>

<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={width / height} maxHeight={height} {label}>
	{#snippet children(s)}
		{#each ways(s) as w (`${w.i}${w.j}`)}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<g {@attach onpick && openSvg} class={{ on: w.on, off: w.p === 0, can: onpick }} role={onpick ? 'button' : undefined} tabindex={onpick ? 0 : undefined} aria-label={onpick ? `${say(w.i, w.j)} ${pct(w.p)}` : undefined} aria-pressed={onpick ? w.on : undefined}
				onclick={() => onpick?.(w.i, w.j)} onkeydown={(e) => { if (onpick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onpick(w.i, w.j); } }}>
				<path class="hit" d={w.d} />
				<path class="line" d={w.d} stroke-width={w.w} />
				<path class="head" d={w.head} />
				<text class="num" x={w.tx} y={w.ty + 5} text-anchor="middle">{pct(w.p)}</text>
			</g>
		{/each}
		{#each sky as k, i (k.name)}
			{const x = $derived(at[i][0] * s.w)}
			{const y = $derived(at[i][1] * s.h)}
			{#if k.mark === 'dot'}<circle class="node" cx={x} cy={y} r={R - 1} fill="var(--{k.tone})" />
			{:else if k.mark === 'tri'}<path class="node" d="M{x} {y - R - 1}L{x + R + 1} {y + R - 3}L{x - R - 1} {y + R - 3}Z" fill="var(--{k.tone})" />
			{:else}<rect class="node" x={x - R + 2} y={y - R + 2} width={2 * R - 4} height={2 * R - 4} fill="var(--{k.tone})" />{/if}
			<text class="name" x={x + (side[i] === 'left' ? -R - 7 : side[i] === 'right' ? R + 7 : 0)} y={y + (side[i] === 'above' ? -R - 8 : side[i] === 'below' ? R + 19 : 5.5) + (lift?.[i] ?? 0)} text-anchor={side[i] === 'left' ? 'end' : side[i] === 'right' ? 'start' : 'middle'}>{k.name}</text>
		{/each}
	{/snippet}
</Plot>

<style>
	.hit { fill: none; stroke: transparent; stroke-width: 24; }
	.line { fill: none; stroke: var(--ink3); }
	.head { fill: var(--ink3); }
	.off .line { stroke-dasharray: 3 4; stroke: var(--rule2); }
	.off .head { fill: var(--rule2); }
	.on .line { stroke: var(--hand); }
	.on .head { fill: var(--hand); }
	.can { cursor: pointer; outline-offset: 2px; }
	.can:hover:not(.on) .line { stroke: var(--ink); }
	.can:hover:not(.on) .head { fill: var(--ink); }
	.can:hover .num { text-decoration: underline; }
	text { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.num { font-size: 14px; font-weight: 550; fill: var(--ink2); }
	.on .num { fill: var(--hand-ink); font-weight: 700; font-size: 16px; }
	.name { font-size: 15px; font-weight: 650; fill: var(--ink); }
</style>
