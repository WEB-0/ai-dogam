<script lang="ts">
	/* 로봇 방의 그림. 칸의 색과 숫자, 네 방향의 색, 화살표, 길, 로봇을 필요한 것만 골라 그린다. 규칙은 room.ts 에 있다. */
	import type { Snippet } from 'svelte';
	import { Board, Handle, fmt, theme, type BoardScale, type Tone } from '#kit';
	import { DIR, ends, FLOOR, GOAL, KIND_NAME, pay, PIT, SNACK, WALL, type Room } from './room';
	import { tint } from './tint';

	interface Props {
		room: Room;
		label: string;
		/** 칸의 값. 색으로 칠하고 숫자로 적는다 */
		value?: (i: number) => number | undefined;
		/** 숫자 대신 적을 글자 */
		text?: (i: number) => string | undefined;
		/** 네 방향(위, 오른쪽, 아래, 왼쪽)의 색. 칸을 네 조각으로 나누어 칠한다 */
		quad?: (i: number) => readonly (string | undefined)[] | undefined;
		/** 칸마다 화살표의 방향. −1 이면 그리지 않는다 */
		arrow?: (i: number) => number;
		/** 방금 바뀐 칸 */
		hot?: (i: number) => boolean;
		/** 굵게 이을 길 (칸 번호 차례대로) */
		path?: readonly number[];
		/** 지나온 자취 */
		trail?: readonly number[];
		robot?: number;
		/** 있으면 로봇을 끌어 옮길 수 있다 */
		onrobot?: (i: number) => void;
		/** 있으면 칸을 눌러 바꿀 수 있다 */
		onpress?: (i: number) => void;
		/** 들어가면 끝나는 칸에 적을 글자. 없으면 받는 점수를 적는다 */
		endText?: (i: number) => string;
		maxHeight?: number;
		children?: Snippet<[BoardScale]>;
	}
	let { room, label, value, text, quad, arrow, hot, path = [], trail = [], robot, onrobot, onpress, endText, maxHeight = 440, children: outer }: Props = $props();

	const cols = $derived(room.cols), at = (r: number, c: number) => r * room.cols + c;
	const row = (i: number) => Math.floor(i / cols), col = (i: number) => i % cols;
	const plus = (v: number) => (v > 0 ? '+' : '') + fmt(v, 0);

	const FILL: Record<number, Tone> = { [WALL]: 'ink2', [GOAL]: 'good', [PIT]: 'err', [SNACK]: 'good-wash' };
	function fill(r: number, c: number) {
		const i = at(r, c), k = room.cell[i];
		if (k !== FLOOR) return theme.c[FILL[k]];
		const v = value?.(i);
		return v === undefined ? undefined : tint(theme.c, v / 100);
	}
	function write(r: number, c: number) {
		const i = at(r, c);
		return i === robot || room.cell[i] !== FLOOR ? undefined : note(i);
	}
	const note = (i: number) => { const v = value?.(i); return text ? text(i) : v === undefined ? undefined : fmt(v, 0); };
	function ink(r: number, c: number) {
		return Math.abs(value?.(at(r, c)) ?? 1) < 0.5 ? 'var(--ink3)' : 'var(--ink)';
	}
	/* 들어가면 끝나는 칸의 글자와 그 색 */
	const mark = (i: number) => endText?.(i) ?? plus(pay(room, i));
	const shade = (i: number) => `var(--${room.cell[i] === SNACK ? 'good-ink' : ends(room, i) ? 'paper' : 'ink'})`;
	/* 길 위의 칸은 작은 화살표 대신 옆 칸으로 넘어가는 굵은 화살표를 그린다 */
	const onpath = $derived(new Set(path.slice(0, -1)));
	const head = (s: BoardScale, i: number, a: number) => {
		const [dr, dc] = DIR[a], m = s.cell * 0.43, h = Math.max(4, s.cell * 0.085), x = s.cx(col(i)) + dc * m, y = s.cy(row(i)) + dr * m;
		return `M${x} ${y}L${x - dc * h * 1.3 - dr * h} ${y - dr * h * 1.3 - dc * h}L${x - dc * h * 1.3 + dr * h} ${y - dr * h * 1.3 + dc * h}Z`;
	};
	const bold = (s: BoardScale, i: number, j: number) => {
		const dr = row(j) - row(i), dc = col(j) - col(i), w = Math.max(2.5, s.cell * 0.05), h = Math.max(5, s.cell * 0.13), a = s.cell * (s.cell < 45 ? 0.15 : 0.2), x = (s.cx(col(i)) + s.cx(col(j))) / 2, y = (s.cy(row(i)) + s.cy(row(j))) / 2;
		const p = (u: number, v: number) => `${(x + dc * u - dr * v).toFixed(1)} ${(y + dr * u + dc * v).toFixed(1)}`;
		return `M${p(-a, -w)}L${p(a - h, -w)}L${p(a - h, -h)}L${p(a, 0)}L${p(a - h, h)}L${p(a - h, w)}L${p(-a, w)}Z`;
	};
	const line = (s: BoardScale, p: readonly number[]) => p.map((i, k) => `${k ? 'L' : 'M'}${s.cx(col(i))} ${s.cy(row(i))}`).join('');
	const wedge = (s: BoardScale, i: number, a: number) => {
		const x = col(i) * s.cell, y = row(i) * s.cell, q = s.cell, p = [[x, y], [x + q, y], [x + q, y + q], [x, y + q]], u = p[a], v = p[(a + 1) % 4];
		return `M${u[0]} ${u[1]}L${v[0]} ${v[1]}L${x + q / 2} ${y + q / 2}Z`;
	};
	const cells = $derived(room.cell.map((_, i) => i));
	const name = (i: number) => `${row(i) + 1}행 ${col(i) + 1}열 ${KIND_NAME[room.cell[i]]}${room.cell[i] === FLOOR && value ? ' ' + fmt(value(i) ?? 0, 0) : ''}`;
	/* 숫자가 있는 칸에서는 로봇을 조금 올리고 숫자를 그 아래에 적는다 */
	const lift = (s: BoardScale, on: boolean) => (on ? { ...s, y: (v: number) => s.y(v) - s.cell * 0.13 } : s);
</script>

<Board rows={room.rows} {cols} {label} {fill} text={write} textColor={ink} tap onpaint={onpress && ((r, c, first) => first && onpress(at(r, c)))} cellText={(r, c) => name(at(r, c))} lines={!quad} {maxHeight}>
	{#snippet children(s)}
		{#if quad}
			{#each cells as i (i)}
				{const q = $derived(room.cell[i] === FLOOR ? quad(i) : undefined)}
				{#if q}{#each q as f, a (a)}{#if f}<path class="wedge" d={wedge(s, i, a)} fill={f} />{/if}{/each}{/if}
			{/each}
			<path class="lines" d={cells.map((i) => (room.cell[i] === FLOOR ? `M${col(i) * s.cell} ${row(i) * s.cell}h${s.cell}v${s.cell}h${-s.cell}z` : '')).join('')} />
		{/if}
		{#if hot}{#each cells as i (i)}{#if hot(i)}<rect class="hot" x={col(i) * s.cell + 1.5} y={row(i) * s.cell + 1.5} width={s.cell - 3} height={s.cell - 3} />{/if}{/each}{/if}
		{#if arrow}{#each cells as i (i)}{const a = $derived(arrow(i))}{#if a >= 0 && !onpath.has(i)}<path class="arrow" d={head(s, i, a)} />{/if}{/each}{/if}
		{#if trail.length > 1}<path class="trail" d={line(s, trail)} />{/if}
		{#each path.slice(1) as j, k (k)}{#if j !== path[k]}<path class="path" d={bold(s, path[k], j)} />{/if}{/each}
		{#each cells as i (i)}{#if ends(room, i) && i !== robot}<text class="end" x={s.cx(col(i))} y={s.cy(row(i))} dy="0.35em" text-anchor="middle" style:fill={shade(i)} style:font-size="{Math.max(11, Math.min(16, s.cell * 0.3))}px">{mark(i)}</text>{/if}{/each}
		{@render outer?.(s)}
		{#if robot !== undefined}
			{const n = $derived(ends(room, robot) ? mark(robot) : note(robot))}{const r = $derived(Math.max(7, s.cell * (n ? 0.2 : 0.26)))}{const p = $derived(lift(s, !!n))}
			{#if n}<text class="under" x={s.cx(col(robot)) - (path[1] === robot + cols ? s.cell * 0.31 : 0)} y={s.cy(row(robot)) + s.cell * 0.32} dy="0.35em" text-anchor="middle" style:fill={shade(robot)} style:font-size="{Math.max(11, Math.min(16, s.cell * 0.3))}px">{n}</text>{/if}
			{#if onrobot}<Handle s={p} x={col(robot)} y={row(robot)} {r} tone="ink" label="로봇" onmove={(q) => { const i = at(q.y, q.x); if (i !== robot && room.cell[i] === FLOOR) onrobot(i); }} />
			{:else}<circle class="robot" cx={p.x(col(robot))} cy={p.y(row(robot))} {r} />{/if}
			<path class="eyes" d="M{p.x(col(robot)) - r * 0.36} {p.y(row(robot)) - r * 0.22}v{r * 0.36}M{p.x(col(robot)) + r * 0.36} {p.y(row(robot)) - r * 0.22}v{r * 0.36}" style:stroke-width={r * 0.24} />
		{/if}
	{/snippet}
</Board>

<style>
	path, rect, circle, text { pointer-events: none; }
	.lines { stroke: var(--rule2); stroke-width: 1; fill: none; }
	.hot { fill: none; stroke: var(--model); stroke-width: 2.5; }
	.arrow { fill: var(--ink2); }
	.path { fill: var(--model); stroke: var(--paper); stroke-width: 1.5; paint-order: stroke; }
	.trail { fill: none; stroke: var(--ink3); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
	.robot { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.eyes { stroke: var(--paper); stroke-linecap: round; fill: none; }
	.under, .end { font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
