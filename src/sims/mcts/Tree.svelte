<script lang="ts">
	/* 지금까지 자란 나무. 굵기는 그 가지를 시험한 횟수, 깊이는 몇 수 앞까지 뻗었는지.
	   한 단계씩 볼 때는 이번 모의 대국이 지나간 길을 덧그린다. */
	import { fit, text, theme, alpha, fmt } from '#kit';
	import { W } from '../../worlds/boardgame/four.ts';
	import type { Uct } from '../../worlds/boardgame/uct.ts';
	import { place, trunk } from './grow';

	interface Props { u: Uct; ver: number; phase: number; pick: number; height?: number; levels: number }
	let { u, ver, phase, pick, height = 372, levels }: Props = $props();
	let cv = $state<HTMLCanvasElement>(), width = $state(0);

	const FIRST = 50, TOP = 6, LEFT = 44;
	const say = $derived.by(() => { void ver; return `모의 대국 ${u.games}번으로 자란 나무. 많이 시험한 가지일수록 굵습니다`; });
	$effect(() => {
		void ver;
		if (!cv || !width) return;
		const g = fit(cv, width, height), c = theme.c, q = place(u), N = Math.max(1, u.games);
		const row = Math.min(26, (height - TOP - FIRST - 14) / Math.max(1, levels - 1));
		const Y = (d: number) => (d === 0 ? TOP : TOP + FIRST + (d - 1) * row), X = (i: number) => LEFT + q.x[i] * (width - LEFT - 6);
		const T = Math.min(14 + 16 * Math.log10(N + 1), width * 0.2), thick = (v: number) => (T * v) / N;

		// 몇 수째인지 알려 주는 눈금
		for (const d of new Set([1, 5, 10, 15, levels])) if (d === levels || (d < levels - 1 && d > 0)) {
			g.strokeStyle = c.rule; g.lineWidth = 1; g.beginPath(); g.moveTo(LEFT, Y(d)); g.lineTo(width, Y(d)); g.stroke();
			text(g, `${d}수째`, 0, Y(d), c.ink3, { size: 13 });
		}
		if (levels > 2 && phase < 3) text(g, '판이 참', width, Y(levels) - 9, c.ink3, { size: 13, align: 'right' });
		const ends = (j: number) => {
			const i = u.up[j], t = thick(u.visits[j]), y0 = Y(q.depth[i]), y1 = Y(q.depth[j]);
			return { x0: X(i) - thick(u.visits[i]) / 2 + thick(q.from[j]) + t / 2, y0, x1: X(j), y1, k: (y1 - y0) * 0.55 };
		};
		const line = (j: number) => { const { x0, y0, x1, y1, k } = ends(j); g.moveTo(x0, y0); g.bezierCurveTo(x0, y0 + k, x1, y1 - k, x1, y1); };
		/* 굵은 가지는 양 옆을 따로 그려 채운다. 굽은 데서도 굵기가 고르다 */
		const band = (j: number, color: string, least: number) => {
			const e = ends(j), { x0, x1, k } = e, y0 = e.y0 - 0.5, y1 = e.y1 + 0.5, h = Math.max(least, thick(u.visits[j])) / 2; // 이어지는 가지 사이에 실금이 비치지 않게 조금 겹친다
			g.fillStyle = color; g.beginPath(); g.moveTo(x0 - h, y0); g.bezierCurveTo(x0 - h, y0 + k, x1 - h, y1 - k, x1 - h, y1); g.lineTo(x1 + h, y1); g.bezierCurveTo(x1 + h, y1 - k, x0 + h, y0 + k, x0 + h, y0); g.closePath(); g.fill();
		};
		// 가는 가지는 굵기별로 모아서 한꺼번에, 굵은 가지는 하나씩
		const main = new Set(phase ? [] : trunk(u, pick, Math.max(2, N * 0.02))), path = new Set(phase ? u.path(u.fresh < 0 || phase === 1 ? u.stop : u.fresh) : []);
		g.lineCap = 'butt';
		const bins: number[][] = [[], [], []], big: number[] = [];
		for (let j = 1; j < u.size; j++) { if (main.has(j) || path.has(j)) continue; const v = u.visits[j], t = thick(v); if (t > 1.6) big.push(j); else bins[t > 0.9 ? 2 : t > 0.45 ? 1 : 0].push(j); }
		bins.forEach((list, k) => { g.strokeStyle = alpha(c.ink3, [0.42, 0.6, 0.8][k]); g.lineWidth = [0.7, 1, 1.4][k]; g.beginPath(); list.forEach(line); g.stroke(); });
		for (const j of big) band(j, c.rule2, 0);
		for (const j of main) band(j, c.model, 2);
		// 마디. 적을 때만 점을 찍는다
		if (u.size < 160) for (let j = 1; j < u.size; j++) { g.beginPath(); g.arc(X(j), Y(q.depth[j]), 2.6, 0, 7); g.fillStyle = main.has(j) ? c.model : c.ink3; g.fill(); }

		if (phase) {
			for (const j of path) if (j > 0) band(j, c.model, 3);
			const list = u.path(phase === 1 || u.fresh < 0 ? u.stop : u.fresh), end = list[list.length - 1];
			for (const j of list) { g.beginPath(); g.arc(X(j), Y(q.depth[j]), 4.5, 0, 7); g.fillStyle = c.model; g.strokeStyle = c.paper; g.lineWidth = 2; g.stroke(); g.fill(); }
			if (phase === 2 && u.fresh > 0) { g.beginPath(); g.arc(X(end), Y(q.depth[end]), 9, 0, 7); g.strokeStyle = c.model; g.lineWidth = 2; g.stroke(); }
			if (phase >= 3) {
				const y = Y(q.depth[end] + u.looseN), x = X(end), tone = u.result === 1 ? c.good : u.result === 0 ? c.err : c.ink3;
				if (u.looseN) { g.setLineDash([3, 4]); g.strokeStyle = c.ink2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, Y(q.depth[end]) + 6); g.lineTo(x, y - 6); g.stroke(); g.setLineDash([]); }
				g.beginPath(); g.rect(x - 6, y - 6, 12, 12); g.fillStyle = tone; g.strokeStyle = c.paper; g.lineWidth = 2; g.stroke(); g.fill();
				const right = x > width - 110;
				text(g, u.result === 1 ? '내가 이김' : u.result === 0 ? '내가 짐' : '비김', x + (right ? -12 : 12), y, c.ink, { size: 13, weight: 600, align: right ? 'right' : 'left', halo: c.paper });
			}
			if (phase === 4) for (const j of list) if (j) { // 첫 가지에는 이름 상자가 있어 그 위쪽, 가지가 들어오지 않는 편에 적는다
				const first = q.depth[j] === 1, left = first ? X(j) < X(0) : X(j) > width - 50, x = X(j) + (left ? -1 : 1) * (first ? 8 : 10);
				text(g, `+${fmt(u.result, u.result === 0.5 ? 1 : 0)}`, x, Y(q.depth[j]) + (first ? -21 : 1), c.ink, { size: 13, weight: 650, align: left ? 'right' : 'left', halo: c.paper });
			}
		}
		// 다섯 가지의 이름
		for (let k = 0; k < W; k++) {
			const j = u.kid[k]; if (!j) continue;
			const on = phase ? path.has(j) : k === pick, x = X(j), y = Y(1);
			g.fillStyle = c.paper; g.strokeStyle = on ? c.model : c.rule2; g.lineWidth = on ? 2 : 1; g.beginPath(); g.rect(x - 19, y - 12, 38, 24); g.fill(); g.stroke();
			text(g, `${k + 1}열`, x, y + 1, c.ink, { size: 14, weight: on ? 700 : 500, align: 'center' });
		}
		g.beginPath(); g.arc(X(0), Y(0), 4.5, 0, 7); g.fillStyle = c.ink; g.fill();
	});
</script>

<div class="tree" bind:clientWidth={width} style:height="{height}px" role="img" aria-label={say}>
	<canvas bind:this={cv} style:width="{width}px" style:height="{height}px" aria-hidden="true"></canvas>
</div>

<style>
	.tree { position: relative; width: 100%; min-width: 0; }
	canvas { position: absolute; inset: 0; }
</style>
