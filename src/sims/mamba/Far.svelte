<script lang="ts">
	/*
	  긴 이야기를 멀리서 본 그림. 첫 문장만 제 높이로 두고 나머지 119문장은 한 줄을 2.6px 로 줄인다. 칸의 너비가 Reading.svelte 와 같아서
	  12문장 그림에서 뒤로 물러난 것처럼 보인다. 기억의 세로줄이 아래로 갈수록 옅어지면 그만큼 흐려진 것이다.
	*/
	import type { Snippet } from 'svelte';
	import { alpha, Handle, Plot, screen, text, type Scale } from '#kit';
	import { best } from '../../worlds/memory/cells';
	import { LENGTH, PEOPLE, PLACES, truth, type Line } from '../../worlds/memory/tale';
	import { tint } from '../../worlds/memory/tint';
	import { LONG } from './algo';
	interface Props {
		lines: readonly Line[];
		/** 묻는 자리: 여기까지 읽는다 */
		at: number;
		/** 지금까지 읽은 문장 수 */
		seen: number;
		/** 문장 t 를 읽은 뒤의 기억 −1…1. 아직 안 읽었으면 null */
		mem: (t: number) => ArrayLike<number> | null;
		/** 낱말 i 를 써넣는 비율 0…1 */
		write: (i: number) => number;
		groups: readonly { name: string; n: number }[];
		/** 기계마다의 답. 읽는 중이면 p 가 null */
		answers: readonly { name: string; p: readonly (readonly number[])[] | null }[];
		tally: Snippet; onplace: (to: number) => void; onat: () => void;
	}
	let { lines, at = $bindable(), seen, mem, write, groups, answers, tally, onplace, onat }: Props = $props();
	const TOP = -9.82; // 세로축은 문장 번호. 위 끝을 여기 두면 첫 문장의 높이가 28px 이 된다
	const real = $derived(truth(lines, at));
	function put(k: number) { const v = Math.max(1, Math.min(LONG - 1, k)); if (v !== at) { at = v; onat(); } }

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, wide = screen.wide, gap = wide ? 18 : 8, sw = s.w * (wide ? 0.34 : 0.18), rest = s.w - sw - 2 * gap, say = wide ? Math.max(186, (rest * 0.9) / 2.15) : 146;
		const hole = wide ? 8 : 7, cw = (rest - say - hole * (groups.length - 1)) / 24, letter = wide ? 10 : 8.5, top = (t: number) => (t ? s.y(t) : 0);
		for (let t = 0; t < LONG; t++) {
			const y = top(t), h = top(t + 1) - y, m = mem(t);
			if (t) {
				let x = 3;
				lines[t].words.forEach((w, k) => { const q = m ? write(3 * t + k) : 0, len = w.length * letter; g.fillStyle = q > 0.05 ? alpha(c.model, 0.3 + 0.7 * q) : alpha(c.ink3, m ? 0.4 : 0.2); g.fillRect(x, y + h * 0.18, len, h * 0.6); x += len + letter * 0.7; });
			}
			let x = say + gap, j = 0;
			for (const q of groups) { for (let k = 0; k < q.n; k++, j++, x += cw) { g.fillStyle = m ? tint(c, m[j]) : c.paper2; g.fillRect(x, y, cw - (wide ? 1.5 : 1), h + 0.3); } x += hole; }
		}
		/* 맘바가 할 일은 낱말마다 한 칸이라 곧은 파란 줄, 셀프 어텐션이 볼 낱말은 읽을수록 늘어 세모가 된다 */
		if (!seen) return;
		const x0 = s.w - sw, one = wide ? 7 : 4, x1 = x0 + one + (wide ? 8 : 4), px = (sentences: number) => x1 + ((s.w - x1) * sentences) / LONG;
		const wedge = (n: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.moveTo(px(0), 0); g.lineTo(px(1), 0); g.lineTo(px(1), top(1)); g.lineTo(px(n), top(n)); g.lineTo(px(0), top(n)); g.fill(); };
		g.fillStyle = c.model; g.fillRect(x0, 0, one, top(seen));
		wedge(seen, alpha(c.ink3, 0.4));
		if (seen > LENGTH) { wedge(LENGTH, alpha(c.ink3, 0.75)); text(g, wide ? '앞의 12문장' : '12문장', px(LENGTH) + 8, top(8), c.ink2, { size: 12 }); }
	}
</script>

<div class="far">
	<div class="head">
		<span>이야기 {LONG}문장</span>
		<span class="names">{#each groups as g (g.name)}<span style:flex={g.n}>{g.name}</span>{/each}</span>
		<span class="own">{@render tally()}</span>
	</div>
	<div class="fig">
		<Plot x={[0, 1]} y={[LONG, TOP]} axes={false} aspect={1.9} maxHeight={336} {draw} label="이야기 {LONG}문장을 읽는 동안의 기억 24칸과, 셀프 어텐션이 견줄 짝">
			{#snippet children(s)}
				<line x1={0} x2={s.w} y1={s.y(at + 1)} y2={s.y(at + 1)} />
				<Handle {s} x={s.ix(12)} y={at + 1} axis="y" by={[2, LONG]} label="여기서 묻기, {at + 1}번째 문장까지 읽고" text="여기서 묻기" onmove={(p) => put(Math.round(p.y) - 1)} />
			{/snippet}
		</Plot>
		<span class="say"><b style:--bar="{(write(0) * 100).toFixed(0)}%">{lines[0].words[0]}</b>
			<span class="pick" style:--bar="{(write(1) * 100).toFixed(0)}%"><select aria-label="첫 문장에서 민수가 간 곳" value={lines[0].to} onchange={(e) => onplace(Number(e.currentTarget.value))}>{#each PLACES as p, i (p)}<option value={i}>{p}에</option>{/each}</select><svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg></span>
			<b style:--bar="{(write(2) * 100).toFixed(0)}%">{lines[0].words[2]}</b></span>
	</div>
	<table>
		<thead><tr><th scope="col">{at + 1}문장 읽고</th>{#each PEOPLE as p (p)}<th scope="col">{p}가 있는 곳은?</th>{/each}</tr></thead>
		<tbody>
			{#each answers as a (a.name)}
				<tr><th scope="row">{a.name}</th>{#each PEOPLE as p, i (p)}
					{const k = $derived(a.p ? best(a.p[i]) : -1)}
					<td>{#if !a.p}<span class="wait">읽는 중</span>{:else if real[i] < 0}<span class="wait">아직 안 나옴</span>{:else}<b>{PLACES[k]}</b> <span class={k === real[i] ? 'yes' : 'no'}>{k === real[i] ? '맞음' : '틀림'}</span>{/if}</td>
				{/each}</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.far { font-size: 16px; line-height: 1.3; }
	.head { display: grid; grid-template-columns: minmax(186px, 0.9fr) 1.25fr 34%; column-gap: 18px; align-items: end; padding-bottom: 5px; font-size: 13px; font-weight: 500; color: var(--ink2); }
	.names { display: flex; gap: 8px; }
	.names span { min-width: 0; text-align: center; white-space: nowrap; line-height: 26px; }
	.fig { position: relative; }
	.fig line { stroke: var(--hand); stroke-width: 2; }
	.say { position: absolute; top: 0; left: 0; height: 28px; display: flex; align-items: center; gap: 1px; white-space: nowrap; }
	.say b, .pick { padding: 0 3px; border-radius: 3px; line-height: 24px; font-weight: 400; background: linear-gradient(90deg, var(--model) var(--bar), color-mix(in srgb, var(--ink3) 28%, transparent) 0) 0 100% / 100% 4px no-repeat; background-origin: content-box; }
	.pick { position: relative; display: inline-flex; align-items: center; box-shadow: 0 0 0 1px var(--hand); }
	select { appearance: none; border: 0; background: none; padding: 0 13px 0 0; margin: 0; height: 24px; font: inherit; line-height: 24px; color: inherit; cursor: pointer; border-radius: 3px; }
	option { color: var(--ink); background: var(--paper); }
	.pick svg { position: absolute; right: 4px; pointer-events: none; }
	.pick path { fill: none; stroke: var(--hand-ink); stroke-width: 1.8; }
	table { width: 100%; margin-top: 8px; border-collapse: collapse; table-layout: fixed; }
	th, td { padding: 2px 8px 2px 0; text-align: left; font-weight: 400; white-space: nowrap; }
	thead th { font-size: 13px; color: var(--ink2); }
	tbody th { font-size: 15px; font-weight: 600; }
	td b { font-size: 17px; font-weight: 700; color: var(--model-ink); }
	.wait { font-size: 14px; color: var(--ink3); }
	.yes, .no { font-size: 14px; font-weight: 600; }
	.yes { color: var(--good-ink); }
	.no { color: var(--err-ink); }
	@media (max-width: 700px) {
		.far { font-size: 13px; }
		.head { grid-template-columns: 146px 1fr 18%; column-gap: 8px; font-size: 12px; }
		.own { grid-column: 1 / -1; order: -1; margin-bottom: 3px; }
		.names { gap: 7px; }
		.names span { line-height: 22px; }
		.say b, .pick { padding: 0 2px; }
		table { table-layout: auto; }
		thead th { font-size: 12px; }
		tbody th { font-size: 14px; }
		td b { font-size: 15px; }
		.yes, .no { font-size: 13px; }
	}
	@media (max-width: 345px) { .head { grid-template-columns: 132px minmax(0, 1fr) 16%; } th, td { padding-right: 4px; } tbody th { font-size: 13px; } thead th { font-size: 12px; white-space: normal; word-break: keep-all; vertical-align: bottom; } td b { font-size: 14px; } .yes, .no { font-size: 12px; } }
</style>
