<script lang="ts">
	interface Props { label: string; value: number; min: number; max: number; step?: number; f?: (v: number) => string; /** 양 끝이 무엇을 뜻하는지 */ ends?: [string, string]; onchange?: (v: number) => void; disabled?: boolean }
	let { label, value = $bindable(), min, max, step = 1, f = (v) => String(v), ends, onchange, disabled = false }: Props = $props();
	const id = $props.id();
</script>

<div class={['slider', { disabled }]}>
	<label for={id}>{label}</label><output for={id} class="num">{f(value)}</output>
	<input {id} type="range" {min} {max} {step} {disabled} value={value} aria-valuetext={f(value)} style:--p="{((value - min) / (max - min)) * 100}%" oninput={(e) => { value = Number(e.currentTarget.value); onchange?.(value); }} />
	{#if ends}<span class="ends"><span>{ends[0]}</span><span>{ends[1]}</span></span>{/if}
</div>

<style>
	.slider { display: grid; grid-template-columns: 1fr auto; column-gap: 12px; min-width: min(200px, 100%); flex: 1 1 220px; max-width: 340px; font-size: 15px; line-height: 1.4; }
	label { font-weight: 550; }
	output { font-weight: 650; color: var(--hand-ink); }
	input { grid-column: 1 / -1; -webkit-appearance: none; appearance: none; width: 100%; height: 32px; margin: 0; background: none; cursor: pointer; }
	input::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--hand) var(--p), var(--rule2) var(--p)); }
	input::-moz-range-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, var(--hand) var(--p), var(--rule2) var(--p)); }
	input::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -9px; border-radius: 50%; background: var(--hand); border: 3px solid var(--paper); box-shadow: 0 0 0 1px var(--hand); }
	input::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; background: var(--hand); border: 3px solid var(--paper); box-shadow: 0 0 0 1px var(--hand); }
	/* 초점 테두리는 손잡이에만 둘러 양 끝 글자를 가로지르지 않게 한다 */
	input:focus-visible { outline: none; }
	input:focus-visible::-webkit-slider-thumb { outline: 3px solid var(--ink); outline-offset: 1px; }
	input:focus-visible::-moz-range-thumb { outline: 3px solid var(--ink); outline-offset: 1px; }
	.ends { grid-column: 1 / -1; display: flex; justify-content: space-between; font-size: 13px; color: var(--ink3); margin-top: -4px; }
	.disabled { opacity: 0.45; }
</style>
