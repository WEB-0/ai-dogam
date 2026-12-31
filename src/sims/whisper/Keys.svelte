<script lang="ts">
	/* 고른 자리에 올 글자들. 칸이 차오른 높이가 확률이고, 누르면 onpick(글자 번호). 화살표로도 옮긴다 */
	import { TOKENS } from '../../worlds/sound/model';
	import { END, percent } from './algo';
	interface Props { keys: readonly number[]; probs: ArrayLike<number>; value: number; own: boolean; title: string; left: number; onpick: (k: number) => void }
	let { keys, probs, value, own, title, left, onpick }: Props = $props();
	const group = $props.id();
	const name = (k: number) => (k === END ? '끝' : TOKENS[k]);
</script>

<!-- 한 줄에 놓기에 좁으면 두 줄로 나눈다 -->
<div class="room"><fieldset style:padding-left="{left}px" style:--all={keys.length} style:--half={Math.ceil(keys.length / 2)}>
	<legend><b>{title}</b> <span>눌러서 바꾸기</span></legend>
	<div class="row">
		{#each keys as k (k)}
			<label class={{ on: k === value, own: own && k === value }}><input type="radio" name={group} value={k} checked={k === value} onchange={() => onpick(k)} aria-label="{name(k)}, {percent(probs[k])}" /><i style:height="{(100 * probs[k]).toFixed(1)}%"></i><b>{name(k)}</b><span class="num">{probs[k] >= 0.01 ? `${Math.round(100 * probs[k])}%` : ''}</span></label>
		{/each}
	</div>
</fieldset></div>

<style>
	fieldset { position: relative; border: 0; margin: 10px 0 0; padding: 0; min-width: 0; }
	legend { position: absolute; left: 0; top: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; font-size: 15px; line-height: 1.35; }
	legend b { font-weight: 600; } legend span { font-size: 13px; color: var(--ink2); }
	.room { container-type: inline-size; }
	.row { display: grid; gap: 4px; grid-template-columns: repeat(var(--all), minmax(0, 1fr)); }
	@container (max-width: 700px) { .row { grid-template-columns: repeat(var(--half), minmax(0, 1fr)); } }
	label { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 46px; border: 1px solid var(--rule2); border-radius: 3px; cursor: pointer; overflow: hidden; }
	@media (hover: hover) { label:hover { border-color: var(--hand); } }
	label i { position: absolute; left: 0; right: 0; bottom: 0; background: var(--model); opacity: 0.32; }
	label b { position: relative; font-size: 17px; font-weight: 600; line-height: 1.15; }
	label span { position: relative; height: 15px; font-size: 13px; line-height: 15px; }
	label span:empty { height: 0; }
	input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
	.on { border-color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--ink); }
	.own { border-color: var(--hand); box-shadow: inset 0 0 0 1.5px var(--hand); background: var(--hand-wash); color: var(--hand-ink); }
	label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 2px; }
	@media (max-width: 699px) {
		fieldset { margin-top: 8px; }
		legend { position: static; flex-direction: row; align-items: baseline; gap: 8px; margin-bottom: 5px; font-size: 14px; }
		label { height: 40px; } label b { font-size: 16px; } label span { font-size: 12px; height: 13px; line-height: 13px; }
	}
</style>
