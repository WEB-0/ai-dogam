<script lang="ts">
	/* 실행하기 전에 먼저 예상해 보는 문제. 고르지 않아도 시뮬레이션은 쓸 수 있다. */
	export interface PredictProps {
		ask: string;
		options: string[];
		/** 맞는 보기 번호 (0부터) */
		answer: number;
		/** 왜 그런지. 두 문장 안팎 */
		because: string;
		/** 무엇을 해 보면 확인할 수 있는지 */
		check: string;
	}
	let { ask, options, answer, because, check }: PredictProps = $props();
	let picked = $state<number | null>(null);
	let open = $state(false);
</script>

<section class="predict">
	<h2>먼저 예상하기</h2>
	<p class="ask">{ask}</p>
	<ul>
		{#each options as o, i (i)}
			<li>
				<button type="button" class={{ picked: picked === i, right: open && i === answer, wrong: open && picked === i && i !== answer }} disabled={open} aria-pressed={picked === i} onclick={() => (picked = i)}>
					<span class="box" aria-hidden="true">{#if open && i === answer}✓{:else if open && picked === i}✗{/if}</span>{o}
				</button>
			</li>
		{/each}
	</ul>
	{#if picked !== null && !open}
		<p class="check">{check}</p>
		<button type="button" class="reveal" onclick={() => (open = true)}>답과 이유 보기</button>
	{:else if open}
		<p class="because"><b>{picked === answer ? '예상이 맞았습니다.' : '예상과 다릅니다.'}</b> {because}</p>
		<button type="button" class="reveal" onclick={() => { open = false; picked = null; }}>다시 고르기</button>
	{/if}
</section>

<style>
	h2 { font-size: 18px; margin-bottom: 8px; }
	.ask { margin: 0 0 10px; font-size: 16px; line-height: 1.6; }
	ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--rule); }
	li { border-bottom: 1px solid var(--rule); }
	li button { display: grid; grid-template-columns: 20px 1fr; gap: 10px; align-items: start; width: 100%; min-height: 44px; padding: 10px 0; background: none; border: 0; text-align: left; font-size: 16px; line-height: 1.5; cursor: pointer; }
	li button:hover:not(:disabled) .box { border-color: var(--hand); }
	li button:disabled { cursor: default; color: var(--ink2); }
	.box { width: 18px; height: 18px; margin-top: 3px; border: 1.5px solid var(--rule2); border-radius: 50%; display: grid; place-items: center; font-size: 13px; line-height: 1; font-weight: 700; }
	.picked { font-weight: 600; color: var(--ink) !important; }
	.picked .box { border: 5.5px solid var(--hand); }
	.right .box, .wrong .box { border: 0; width: 20px; }
	.right { color: var(--good-ink) !important; font-weight: 600; }
	.wrong { color: var(--err-ink) !important; }
	.check, .because { margin: 12px 0 0; font-size: 16px; line-height: 1.65; }
	.check { color: var(--ink2); }
	.reveal { margin-top: 8px; padding: 6px 0; min-height: 40px; background: none; border: 0; font-size: 15px; font-weight: 600; color: var(--hand-ink); text-decoration: underline; text-underline-offset: 0.25em; text-decoration-thickness: 1px; cursor: pointer; }
</style>
