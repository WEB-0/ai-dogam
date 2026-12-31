<script lang="ts">
	/* 손가락이나 마우스로 숫자를 쓰는 28×28 칸. 그리기 어려우면 아래 본보기 숫자에서 고른다. */
	import Pixels from '#kit/Pixels.svelte';
	import { glyph, paint, SIDE, stroke, STYLES } from './brush.ts';

	interface Props {
		/** 그린 그림. 0…1 값 784개, 1이 먹 */
		value?: Float32Array;
		label?: string;
		/** 그림판 한 변(px). 자리가 좁으면 줄어든다 */
		size?: number;
		/** 그림이 바뀔 때마다 불린다. 긋는 동안에도, clear() 와 show() 로 바뀔 때도 */
		onchange?: (value: Float32Array) => void;
		/** 비어 있을 때 칸 위에 보일 말 */
		hint?: string;
		/** 아래에 지우기와 본보기 숫자를 둔다 */
		tools?: boolean;
	}
	let { value = $bindable(new Float32Array(SIDE * SIDE)), label = '숫자를 쓰는 칸', size = 280, onchange, hint = '여기에 숫자를 쓰세요', tools = true }: Props = $props();
	const name = $props.id();

	const empty = $derived(!value.some((v) => v > 0));
	/** 지금 놓인 본보기. 독자가 덧그리면 풀린다 */
	let sample = $state.raw<{ digit: number; style: number; at: Float32Array } | null>(null);
	const shown = $derived(sample && sample.at === value ? sample.digit : -1);

	function put(next: Float32Array) { value = next; onchange?.(next); }
	let px = 0, py = 0;
	function draw(x: number, y: number, first: boolean) {
		const next = value.slice();
		if (first) { px = x; py = y; }
		stroke(next, px, py, x, y);
		px = x; py = y;
		put(next);
	}
	/** 모두 지운다 */
	export function clear(): void { put(new Float32Array(SIDE * SIDE)); }
	/** 본보기 숫자를 놓는다. style 은 0…2 (쓰는 버릇이 다르다) */
	export function show(digit: number, style = 0): void {
		const at = paint(glyph(digit, style));
		sample = { digit, style, at };
		put(at);
	}
	/* 같은 숫자를 다시 고르면 다른 글씨로 바꾼다 */
	const pick = (d: number) => show(d, shown === d ? (sample!.style + 1) % STYLES : 0);
	/* 이미 골라진 것은 브라우저가 다시 눌러 주지 않으므로 직접 받는다 */
	const again = (e: KeyboardEvent, d: number) => { if (shown === d && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); pick(d); } };
</script>

<div class="pad" role="group" aria-label={label} style:width="{size}px">
	<div class="cells">
		<Pixels data={value} w={SIDE} h={SIDE} {label} onpaint={draw} />
		<i aria-hidden="true"></i>
		{#if empty}<p aria-hidden="true">{hint}</p>{/if}
	</div>
	{#if tools}
		<div class="tools">
			<fieldset>
				<legend>본보기 숫자</legend>
				<div class={['row', { two: size < 260 }]}>
					{#each { length: 10 } as _, d (d)}
						<label class={{ on: shown === d }} title={shown === d ? '다시 누르면 다른 글씨' : undefined}><input type="radio" {name} value={d} checked={shown === d} onclick={() => pick(d)} onkeydown={(e) => again(e, d)} />{d}</label>
					{/each}
				</div>
			</fieldset>
			<button type="button" onclick={clear}>지우기</button>
		</div>
	{/if}
</div>

<style>
	.pad { max-width: 100%; }
	.cells { position: relative; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
	/* 칸의 경계. 종이 위에서만 옅게 보인다 */
	i { position: absolute; inset: 0; pointer-events: none; opacity: 0.5; background: linear-gradient(to right, var(--rule) 1px, transparent 1px) 0 0 / calc(100% / 28) 100%, linear-gradient(to bottom, var(--rule) 1px, transparent 1px) 0 0 / 100% calc(100% / 28); }
	p { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 12px; text-align: center; font-size: 15px; line-height: 1.5; color: var(--ink3); pointer-events: none; }
	.tools { position: relative; margin-top: 12px; --bar: 36px; }
	fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
	legend { padding: 0; height: var(--bar); font-size: 14px; font-weight: 550; line-height: var(--bar); }
	button { position: absolute; right: 0; top: 0; height: var(--bar); padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 14px; font-weight: 550; line-height: 1; cursor: pointer; }
	button:hover { border-color: var(--ink); }
	.row { display: grid; grid-template-columns: repeat(10, 1fr); margin-top: 6px; border: 1px solid var(--rule2); border-radius: 3px; }
	.two { grid-template-columns: repeat(5, 1fr); }
	label { position: relative; display: grid; place-items: center; min-height: 38px; font-size: 16px; font-weight: 550; line-height: 1; font-variant-numeric: tabular-nums; cursor: pointer; }
	label:hover { background: var(--hand-wash); }
	.on { background: var(--hand-wash); color: var(--hand-ink); box-shadow: inset 0 0 0 1.5px var(--hand); font-weight: 700; }
	input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
	label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 1px; z-index: 1; }
	@media (pointer: coarse) {
		.tools { --bar: 44px; }
		.row { grid-template-columns: repeat(5, 1fr); }
		label { min-height: 44px; }
	}
</style>
