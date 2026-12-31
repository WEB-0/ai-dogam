<script lang="ts" generics="T extends string | number">
	/* 몇 가지 중 하나 고르기 */
	interface Props { label: string; value: T; options: readonly (T | { value: T; label: string })[]; onchange?: (v: T) => void; hideLabel?: boolean; disabled?: boolean }
	let { label, value = $bindable(), options, onchange, hideLabel = false, disabled = false }: Props = $props();
	const name = $props.id();
	const opts = $derived(options.map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) })));
</script>

<fieldset {disabled}>
	<legend class={{ vh: hideLabel }}>{label}</legend>
	<div class="row">
		{#each opts as o (o.value)}
			<label class={{ on: o.value === value }}><input type="radio" {name} value={o.value} checked={o.value === value} onchange={() => { value = o.value; onchange?.(o.value); }} />{o.label}</label>
		{/each}
	</div>
</fieldset>

<style>
	fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
	legend { padding: 0; font-size: 15px; font-weight: 550; line-height: 1.4; margin-bottom: 6px; }
	.row { display: flex; flex-wrap: wrap; gap: 6px; }
	label { position: relative; display: inline-flex; align-items: center; min-height: 40px; padding: 0 13px; border: 1px solid var(--rule2); border-radius: 3px; font-size: 15px; font-weight: 500; line-height: 1.3; cursor: pointer; }
	label:hover { border-color: var(--hand); }
	.on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); color: var(--hand-ink); font-weight: 650; background: var(--hand-wash); }
	input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
	label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 2px; }
	fieldset:disabled { opacity: 0.45; }
	@media (min-width: 1040px) { label { padding: 0 11px; } }
</style>
