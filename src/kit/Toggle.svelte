<script lang="ts">
	interface Props { label: string; checked: boolean; onchange?: (v: boolean) => void; disabled?: boolean }
	let { label, checked = $bindable(), onchange, disabled = false }: Props = $props();
</script>

<label class={{ disabled }}><input type="checkbox" role="switch" {disabled} bind:checked onchange={() => onchange?.(checked)} /><span class="track"></span>{label}</label>

<style>
	label { position: relative; display: inline-flex; align-items: center; gap: 10px; min-height: 44px; font-size: 15px; font-weight: 550; line-height: 1.4; cursor: pointer; }
	input { position: absolute; opacity: 0; width: 40px; height: 24px; margin: 0; cursor: pointer; }
	.track { flex: none; width: 40px; height: 24px; border-radius: 12px; background: var(--rule2); position: relative; transition: background 0.15s; }
	.track::after { content: ''; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--paper); transition: transform 0.15s; }
	input:checked + .track { background: var(--hand); }
	input:checked + .track::after { transform: translateX(16px); }
	input:focus-visible + .track { outline: 2px solid var(--hand); outline-offset: 3px; }
	.disabled { opacity: 0.45; cursor: default; }
</style>
