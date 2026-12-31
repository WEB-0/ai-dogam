<script lang="ts">
	/* 왼쪽은 로봇이 실제로 걷는 방, 오른쪽은 로봇의 머릿속 지도. 머릿속 지도에는 걸어 본 칸과 부딪쳐 본 벽만 있다. */
	import { int, type BoardScale } from '#kit';
	import Hatch from '../../worlds/unseen/Hatch.svelte';
	import Room from '../../worlds/room/Room.svelte';
	import { DIR, FLOOR, GOAL, WALL, type Kind, type Room as Rooms } from '../../worlds/room/room';
	import { HOME } from './algo';
	import type { Look } from './look';

	interface Props { room: Rooms; v: Look; onpress: (i: number) => void }
	let { room, v, onpress }: Props = $props();
	const id = $props.id(), C = HOME.cols, col = (i: number) => i % C, row = (i: number) => Math.floor(i / C);

	/* 머릿속 지도에는 벽 칸이 없다. 아는 것은 ‘이쪽으로 가면 제자리’뿐이라서 칸의 옆면에 벽을 긋는다 */
	const mind: Rooms = $derived({ ...room, cell: room.cell.map((_, i): Kind => (i === v.goal ? GOAL : FLOOR)) });
	const unknown = $derived(room.cell.map((_, i) => i).filter((i) => !v.known[i]));
	const mine = $derived(room.cell.map((_, i) => i).filter((i) => (room.cell[i] === WALL) !== (HOME.cell[i] === WALL)));

	/** 칸·4 + 방향 → 그 칸의 옆면에 긋는 선 */
	const side = (s: BoardScale, ks: readonly number[], w = 0) => ks.map((k) => {
		const i = k >> 2, [dr, dc] = DIR[k & 3], h = s.cell / 2, x = s.cx(col(i)) + dc * (h - w), y = s.cy(row(i)) + dr * (h - w), e = h - 1;
		return `M${x - dr * e} ${y - dc * e}L${x + dr * e} ${y + dc * e}`;
	}).join('');
	/** 머릿속에서 되풀이한 걸음: 칸의 가운데에서 닿은 칸 쪽으로 긋는 화살표. 벽에 부딪힌 걸음은 짧다 */
	const steps = (s: BoardScale, part: 'line' | 'head') => v.dream.map((k) => {
		const i = k >> 2, [dr, dc] = DIR[k & 3], q = s.cell, off = q * 0.17, far = v.to[k] === i ? 0.42 : 0.78, h = Math.max(4, q * 0.12);
		const x = s.cx(col(i)) - dr * off, y = s.cy(row(i)) + dc * off, a = q * 0.12, b = q * far;
		const X = x + dc * b, Y = y + dr * b;
		return part === 'line' ? `M${x + dc * a} ${y + dr * a}L${X - dc * h * 0.8} ${Y - dr * h * 0.8}` : `M${X} ${Y}L${X - dc * h * 1.3 - dr * h * 0.75} ${Y - dr * h * 1.3 - dc * h * 0.75}L${X - dc * h * 1.3 + dr * h * 0.75} ${Y - dr * h * 1.3 + dc * h * 0.75}Z`;
	}).join('');
</script>

<div class="pair">
	<div>
		<p><b>실제 방</b><span>{int(v.walked)}걸음 걷고 벽에 {int(v.bumped)}번 부딪침</span></p>
		<Room {room} label="로봇이 실제로 걷는 방. 칸을 누르면 벽이 생기거나 사라진다" trail={v.trail} robot={v.robot} {onpress}>
			{#snippet children(s)}
				{#each mine as i (i)}<rect class="mine" x={col(i) * s.cell + 2} y={row(i) * s.cell + 2} width={s.cell - 4} height={s.cell - 4} />{/each}
				{#if v.hit >= 0}<path class="hit" d={side(s, [v.hit], 3)} />{/if}
			{/snippet}
		</Room>
	</div>
	<div>
		<p><b>로봇의 머릿속 지도</b><span>머릿속에서 {int(v.dreamt)}걸음</span></p>
		<Room room={mind} label="로봇이 겪은 것만 그린 머릿속 지도. 걸어 본 칸 {v.count}개" value={(i) => (v.top[i] >= 0.5 ? v.top[i] : undefined)} arrow={(i) => v.best[i]} path={v.path} robot={v.robot}>
			{#snippet children(s)}
				<defs><Hatch id="{id}-h" /></defs>
				{#each unknown as i (i)}<rect x={col(i) * s.cell} y={row(i) * s.cell} width={s.cell} height={s.cell} fill="url(#{id}-h)" />{/each}
				<path class="wall" d={side(s, v.wall)} />
				<path class="line" d={steps(s, 'line')} /><path class="head" d={steps(s, 'head')} />
				<path class="wrong" d={side(s, v.wrong)} />
				{#each v.gone as i (i)}<path class="wrong thin" d="M{col(i) * s.cell + 5} {row(i) * s.cell + 5}h{s.cell - 10}v{s.cell - 10}h{10 - s.cell}Z" />{/each}
			{/snippet}
		</Room>
	</div>
</div>

<style>
	.pair { display: grid; gap: 18px 22px; }
	@media (min-width: 640px) { .pair { grid-template-columns: 1fr 1fr; } }
	p { margin: 0 0 6px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 12px; font-size: 15px; line-height: 1.5; }
	span { font-size: 14px; color: var(--ink2); font-variant-numeric: tabular-nums; }
	path, rect { pointer-events: none; }
	.mine { fill: none; stroke: var(--hand); stroke-width: 3; }
	.hit { stroke: var(--err); stroke-width: 5; stroke-linecap: round; }
	.wall { stroke: var(--ink2); stroke-width: 4; stroke-linecap: round; }
	.line { fill: none; stroke: var(--model); stroke-width: 2; stroke-linecap: round; opacity: 0.45; }
	.head { fill: var(--model); opacity: 0.45; }
	.wrong { fill: none; stroke: var(--err); stroke-width: 6; stroke-linecap: round; }
	.thin { stroke-width: 2.5; stroke-dasharray: 5 5; }
</style>
