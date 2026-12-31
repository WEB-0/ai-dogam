<script lang="ts">
	/* 시작하는 숫자의 크기를 고르는 자. 오른쪽으로 한 눈금 갈 때마다 두 배이고, 주황 점을 끌어 고른다. 자비에와 허의 자리는 이름을 누르면 그리로 간다.
	   그 크기에서 시작해 배운 결과를 같은 자 위에 막대로 세우니, 여러 번 배우게 하면 ‘어디에서 시작해야 배우는가’가 그림으로 쌓인다. 73, 75 가 함께 쓴다.

	   쓰는 법
	     <Ruler {sd} act="relu" onmove={(v) => 새 크기로 다시 시작} live={지금 배우는 신경망이 맞힌 수, 배우기 전이면 null}
	            runs={[{ sd: 0.125, right: 59, mine: true }, { sd: 0.25, right: 0, broken: true, mine: true }]} />
	   mine 은 지금 고른 방식으로 배운 것(파란 막대), 아니면 조금 옆에 회색 세모로 세운다. 세모가 있을 때 그 뜻을 other 에 짧게 적는다(‘세모는 tanh’).
	   broken 은 숫자가 넘쳐 멈춘 곳(마름모).
	   slim 을 켜면 결과를 세우지 않고 크기만 고르는 낮은 자가 된다(75).
	   act 에 맞는 이름(tanh 자비에, ReLU 허)이 굵게 나온다. hint 는 아직 결과가 없을 때 빈 자리에 보일 말(좁은 화면에서는 뺀다). */
	import { Handle, Plot, clamp, fmt, openSvg } from '#kit';
	import { HE, XAVIER, type Act } from './net.ts';

	interface Run { sd: number; right: number; broken?: boolean; mine: boolean }
	interface Props { sd: number; act: Act; onmove: (sd: number) => void; runs?: readonly Run[]; live?: number | null; hint?: string; other?: string; touched?: boolean; slim?: boolean }
	let { sd, act, onmove, runs = [], live = null, hint, other, touched = false, slim = false }: Props = $props();

	const LO = Math.log2(0.042), HI = Math.log2(0.74), KEY = (HI - LO) / 100;
	const at = $derived(Math.log2(sd));
	const marks = [{ name: '자비에', sd: XAVIER, act: 'tanh', side: -1 }, { name: '허', sd: HE, act: 'relu', side: 1 }] as const;
	/** 자비에와 허의 자리 가까이에서는 꼭 그 값에 붙는다. 화살표 단추로 한 칸씩 옮길 때는 붙지 않는다 */
	function move(v: number) {
		const step = Math.abs(v - at), byKey = Math.abs(step - KEY) < 1e-9 || Math.abs(step - 5 * KEY) < 1e-9;
		const near = byKey ? undefined : marks.find((m) => Math.abs(Math.log2(m.sd) - v) < 0.035);
		onmove(near ? near.sd : 2 ** v);
	}
	const press = (e: KeyboardEvent, v: number) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onmove(v); } };
	let wide = $state(true);
</script>

<div bind:clientWidth={null, (w) => (wide = (w ?? 800) >= 560)}>
	<Plot x={[LO, HI]} y={[0, 246]} xticks={[0.05, 0.1, 0.2, 0.4].map(Math.log2)} fx={(v) => fmt(2 ** v)} yticks={[20, 100, 200]} axes={slim ? 'x' : true} aspect={3} maxHeight={slim ? 56 : wide ? 146 : 102} label="시작하는 숫자의 크기를 고르는 자. 지금 {fmt(sd, 3)}">
		{#snippet children(s)}
			{const x = $derived(s.x(at))}
			{const y0 = $derived(s.y(0))}
			{const name = $derived(slim ? 10 : s.t + 10)}
			{#if !slim}<line class="luck" x1={s.l} x2={s.r} y1={s.y(20)} y2={s.y(20)} />{/if}
			{#if wide && !slim}<text class="hint" x={s.l + 6} y={s.y(20) - 5}>찍어도 20장</text>{/if}
			{#each marks as m (m.name)}
				{const mx = $derived(s.x(Math.log2(m.sd)))}
				<g {@attach openSvg} class={['mark', { fit: m.act === act }]} role="button" tabindex="0" aria-label="{m.name} {fmt(m.sd, 3)} 자리로 옮기기" onclick={() => onmove(m.sd)} onkeydown={(e) => press(e, m.sd)}>
					<line x1={mx} x2={mx} y1={slim ? 0 : s.t} y2={y0} />
					{#if !slim}<rect class="hit" x={mx - 9} y={s.t + 18} width="18" height={y0 - s.t - 18} />{/if}
					<rect x={m.side < 0 ? mx - (wide ? 92 : 48) : mx} y={slim ? -8 : s.t - 10} width={wide ? 92 : 48} height={slim ? 24 : 28} />
					<text x={mx + 6 * m.side} y={name} text-anchor={m.side < 0 ? 'end' : 'start'}>{m.name}{wide ? ' ' + fmt(m.sd, 3) : ''}</text>
				</g>
			{/each}
			{#if !slim}<text class="name" x={s.l + 6} y={s.t + 10}>맞힌 그림</text>{/if}
			{#if other && runs.some((r) => !r.mine)}<text class="hint" x={s.r} y={s.t + 10} text-anchor="end">{other}</text>{/if}
			{#if wide && hint && !runs.length && live === null}<text class="hint" x={s.r} y={s.y(120)} text-anchor="end">{hint}</text>{/if}
			{#each [...runs].sort((a, b) => Number(a.mine) - Number(b.mine)) as r, i (i)}
				{const rx = $derived(s.x(Math.log2(r.sd)) + (r.mine ? 0 : 8))}
				{const ry = $derived(s.y(r.right))}
				{#if r.broken}<path class={['burst', { other: !r.mine }]} d="M{rx} {y0 - 34}l7 7-7 7-7-7z" />{#if r.mine}<text class="over" x={rx + 11} y={y0 - 22}>넘침</text>{/if}
				{:else if r.mine}<line class="stem" x1={rx} x2={rx} y1={y0} y2={ry} /><circle class="dot" cx={rx} cy={ry} r="5.5" />
				{:else}<line class="stem other" x1={rx} x2={rx} y1={y0} y2={ry} /><path class="tri" d="M{rx} {ry - 6}l5.5 9.5h-11z" />{/if}
			{/each}
			{#if live !== null}
				{const y = $derived(s.y(live))}
				{const left = $derived(x > s.r - 54)}
				<line class="stem" x1={x} x2={x} y1={y0} y2={y} /><circle class="dot" cx={x} cy={y} r="5.5" />
				<text class="live" x={x + (left ? -11 : 11)} y={clamp(y + 5, s.t + (live > 150 ? 28 : 10), y0 - 14)} text-anchor={left ? 'end' : 'start'}>{live}장</text>
			{/if}
			{#if !touched && live === null}{const ahead = $derived(slim && x > 88)}<text class="pull" x={x + (ahead ? -16 : 17)} y={y0 - (slim ? 6 : 9)} text-anchor={ahead ? 'end' : 'start'}>끌어 보세요</text>{/if}
			<Handle {s} axis="x" x={at} y={0} r={10} label="시작하는 숫자의 크기 {fmt(sd, 3)}" onmove={(p) => move(p.x)} />
		{/snippet}
	</Plot>
</div>

<style>
	text { font-size: 13px; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.luck { stroke: var(--rule2); stroke-width: 1.5; stroke-dasharray: 2 4; }
	.mark { cursor: pointer; outline: none; }
	.mark line { stroke: var(--rule2); stroke-width: 1.5; stroke-dasharray: 5 4; }
	.mark rect { fill: transparent; }
	.mark text { fill: var(--ink3); }
	.fit line { stroke: var(--ink2); }
	.fit text { fill: var(--ink); font-weight: 700; }
	.mark:hover rect:not(.hit), .mark:focus-visible rect:not(.hit) { fill: var(--hand); fill-opacity: 0.14; }
	.name { fill: var(--ink2); }
	.hint { fill: var(--ink3); }
	.stem { stroke: var(--model); stroke-width: 3; }
	.dot { fill: var(--model); stroke: var(--paper); stroke-width: 1.5; }
	.stem.other { stroke: var(--rule2); stroke-width: 2; }
	.tri { fill: var(--ink3); stroke: var(--paper); stroke-width: 1.5; }
	.burst { fill: var(--err); stroke: var(--paper); stroke-width: 1.5; }
	.burst.other { fill: var(--ink3); }
	.over { fill: var(--err); }
	.live { font-size: 14px; font-weight: 700; fill: var(--ink); }
	.pull { font-size: 14px; font-weight: 600; fill: var(--hand-ink); }
</style>
