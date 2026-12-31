<script lang="ts">
	/* 물결 두 줄을 가로와 세로로 찍은 점. 한 순간이 점 하나다.
	   M 을 곱한 자리에 찍으므로, 섞인 그대로·편 것·돌린 것을 모두 이 그림으로 그린다 */
	import { clamp, fit, theme } from '#kit';
	import { frame } from '../../worlds/sound/picture.ts';
	import { RATE } from '../../worlds/sound/dsp.ts';
	import type { Mat2, Pair } from './algo.ts';
	interface Props {
		x: Pair<Float32Array>; mean: Pair<number>; M: Mat2; label: string;
		/** 때마다 어느 소리가 들리는가 (0 함께, 1 첫째만, 2 둘째만) */
		who: Uint8Array;
		/** 한 소리만 들릴 때 점이 놓이는 방향. 섞인 값에서의 방향이라 M 을 곱해 그린다 */
		dirs: Pair<Pair<number>> | null; names: Pair<string>;
		/** 찾아낸 두 축. 역시 섞인 값에서의 방향 */
		axes: Pair<Pair<number>>;
		across: string; up: string;
		/** 들려주는 동안의 때(초) */
		head: number | null;
	}
	let { x, mean, M, label, who, dirs, names, axes, across, up, head }: Props = $props();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const W = $derived(width || 260), s = $derived(frame(W, W, [-1, 1], [-1, 1], { l: 1, r: 1, t: 1, b: 1 }, theme.c));
	const put = ([p, q]: Pair<number>) => [M[0] * p + M[1] * q, M[2] * p + M[3] * q] as const;
	/** 가운데에서 그 방향으로 뻗어 테두리에 닿는 자리. side 는 줄에서 옆으로 비켜 놓을 거리(px) */
	const end = (d: Pair<number>, k = 1, side = 0) => { const [p, q] = put(d), t = k / Math.max(1e-9, Math.abs(p), Math.abs(q)), n = Math.hypot(p, q) || 1; return [s.x(p * t) + (side * q) / n, s.y(q * t) + (side * p) / n] as const; };
	/* 이름표는 두 줄의 바깥쪽에, 네 귀퉁이의 글자를 비켜 놓는다. 줄이 겹쳐도 이름은 겹치지 않는다 */
	const tags = $derived.by(() => {
		if (!dirs) return [];
		const [a, b] = dirs.map(put), left = a[0] * b[1] - a[1] * b[0] < 0 ? -1 : 1;
		return dirs.map((d, k) => { const [px, py] = end(d, 1 - 68 / W, (k ? -1 : 1) * left * 16), half = names[k].length * 4.5 + 4; return { name: names[k], x: clamp(px, s.l + half, s.r - half), y: clamp(py, s.t + 12, s.b - 10), tone: `c${k + 1}`, ends: [end(d), end([-d[0], -d[1]])] }; });
	});

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, W, W), [a, b] = x, r = W < 200 ? 0.9 : 1.1, tone = [s.c.ink3, s.c.c1, s.c.c2], see = [0.4, 0.75, 0.75];
		g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		/* 점마다 바뀌는 값(M, mean, who …)을 다시 읽으면 느리다. 먼저 꺼내어 화면의 px 로 바꾸는 수까지 곱해 둔다 */
		const on = who, [mx, my] = mean, ox = s.x(0), oy = s.y(0), [m0, m1, m2, m3] = [M[0] * s.ux, M[1] * s.ux, -M[2] * s.uy, -M[3] * s.uy];
		const px = (i: number) => ox + m0 * (a[i] - mx) + m1 * (b[i] - my), py = (i: number) => oy + m2 * (a[i] - mx) + m3 * (b[i] - my);
		for (const k of [0, 1, 2]) { g.fillStyle = tone[k]; g.globalAlpha = see[k]; for (let i = 0; i < a.length; i += 4) if (on[i] === k) g.fillRect(px(i) - r, py(i) - r, 2 * r, 2 * r); }
		g.globalAlpha = 1;
		if (head !== null) {
			/* 방금 들린 0.01초가 지나온 길 */
			const z = Math.min(a.length - 1, Math.round(head * RATE));
			g.strokeStyle = s.c.ink; g.lineWidth = 1.75; g.lineJoin = 'round'; g.beginPath();
			for (let i = Math.max(0, z - 160); i <= z; i += 2) g.lineTo(px(i), py(i));
			g.stroke(); g.fillStyle = s.c.ink; g.beginPath(); g.arc(px(z), py(z), 4.5, 0, 7); g.fill();
		}
	});
</script>

<div bind:clientWidth={width} style:height="{W}px">
	<svg viewBox="0 0 {W} {W}" width={W} height={W} aria-hidden="true">
		<line class="zero" x1={s.l} x2={s.r} y1={s.y(0)} y2={s.y(0)} /><line class="zero" x1={s.x(0)} x2={s.x(0)} y1={s.t} y2={s.b} />
		{#each tags as t (t.name)}<line class="band" x1={t.ends[0][0]} y1={t.ends[0][1]} x2={t.ends[1][0]} y2={t.ends[1][1]} style:stroke="var(--{t.tone})" />{/each}
		{#each axes as d, k (k)}{const p = $derived(end(d))}{const q = $derived(end([-d[0], -d[1]]))}<line class="axis" x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />{/each}
	</svg>
	<canvas bind:this={cv} style:width="{W}px" style:height="{W}px" aria-hidden="true"></canvas>
	<svg viewBox="0 0 {W} {W}" width={W} height={W} role="img" aria-label={label}>
		<rect class="edge" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
		<text class="name" x={s.r - 7} y={s.b - 8} text-anchor="end">{across}</text>
		<text class="name" x={s.l + 7} y={s.t + 18}>{up}</text>
		{#each tags as t (t.name)}<text class="tag" x={t.x} y={t.y + 5} text-anchor="middle">{t.name}</text>{/each}
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1; }
	.zero { stroke: var(--rule); stroke-width: 1; }
	.band { stroke-width: 9; opacity: 0.28; }
	.axis { stroke: var(--model); stroke-width: 2; }
	text { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.name { font-size: 13px; fill: var(--ink2); }
	.tag { font-size: 14px; font-weight: 650; fill: var(--ink); }
	@media (max-width: 699px) { .name { font-size: 12px; } .tag { font-size: 13px; } }
</style>
