<script lang="ts">
	/* 견줄 두 답. 나은 쪽을 누르면 onpick(고른 답, 버린 답)을 부른다. 채점 모델을 두는 편과 두지 않는 편이 함께 쓴다.
	     pair   [왼쪽 답, 오른쪽 답] (answers.ts 의 번호)
	     turn   지금까지 고른 횟수. 바뀔 때마다 새 답이 스르르 나타난다
	     guess  주면 두 답 아래에 띠를 그린다. 모델이 왼쪽을 고를 것으로 보는 확률(0…1)이고, who 는 짐작하는 쪽의 이름 */
	import { pct } from '#kit';
	import { text } from './answers';
	interface Props { pair: readonly [number, number]; turn: number; onpick: (win: number, lose: number) => void; guess?: number; who?: string }
	let { pair, turn, onpick, guess, who = '모델' }: Props = $props();
	/* 버튼을 새로 만들면 키보드 초점을 잃으므로, 이름만 다른 두 움직임을 번갈아 걸어 다시 나타나게 한다 */
	const fresh = $derived(turn ? (turn % 2 ? 'odd' : 'even') : '');
</script>

<div class="pair" role="group" aria-label="견줄 두 답">
	<button type="button" onclick={() => onpick(pair[0], pair[1])}><span class={fresh}>{text(pair[0])}</span></button>
	<button type="button" onclick={() => onpick(pair[1], pair[0])}><span class={fresh}>{text(pair[1])}</span></button>
</div>
{#if guess !== undefined}
	<p class="guess num"><span class="who">{who}의 짐작</span><span>왼쪽 {pct(guess)}</span><span class="lane"><i style:width="{(guess * 100).toFixed(1)}%"></i></span><span>오른쪽 {pct(1 - guess)}</span></p>
{/if}

<style>
	.pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
	/* 두 줄짜리 답이 올라와도 아래 표가 밀리지 않게 두 줄 높이를 잡아 둔다 */
	button { min-height: 58px; padding: 5px 14px; border: 1.5px solid var(--hand); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 17px; font-weight: 550; line-height: 1.35; cursor: pointer; text-wrap: balance; word-break: keep-all; }
	button:hover { background: var(--hand-wash); }
	button:active { box-shadow: inset 0 0 0 1.5px var(--hand); }
	button span { display: block; }
	.odd { animation: in-a 0.32s ease-out; }
	.even { animation: in-b 0.32s ease-out; }
	@keyframes in-a { from { opacity: 0; transform: translateY(5px); } }
	@keyframes in-b { from { opacity: 0; transform: translateY(5px); } }
	.guess { display: flex; align-items: center; gap: 10px; margin: 6px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); white-space: nowrap; }
	.lane { flex: 1; height: 8px; min-width: 30px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.3s ease; }
	@media (max-width: 640px) {
		.pair { gap: 8px; }
		button { min-height: 76px; padding: 5px 9px; font-size: 16px; }
		.guess { gap: 7px; font-size: 13px; }
	}
</style>
