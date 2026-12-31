<script lang="ts">
	/* 이야기 이어 쓰기만 배운 GPT 의 ‘그것’. ‘그것’ 바로 뒤의 조사 자리에서 2층 4번 머리가 보는 곳 */
	import { Choice } from '#kit';
	import Arcs from '../../worlds/attention/Arcs.svelte';
	import { begin, loadGpt, tokenize } from '../../worlds/story/model';
	const LINES = [
		{ name: '아이스크림', text: '은호는 가게에 가서 아이스크림을 샀다. 그것은' },
		{ name: '편지', text: '지우는 할머니에게 편지를 썼다. 지우는 그것을' },
		{ name: '떡', text: '할머니가 서아에게 떡을 주셨다. 서아는 그것을' }
	];
	let at = $state(0), rows = $state.raw<number[][] | null>(null);
	const words = $derived([{ text: '시작' }, ...tokenize(LINES[at].text).map((t) => ({ text: t.text, glue: t.glue }))]);
	$effect(() => { loadGpt().then((g) => (rows = LINES.map((l) => g.forward(begin(l.text)).attn[1][3].at(-1)!))); });
</script>

<div>
	<p class="t">이야기 이어 쓰기만 배운 GPT의 ‘그것’<small>‘시작’은 글머리 표시</small></p>
	<Arcs {words} from={words.length - 1} weights={rows?.[at] ?? words.map(() => 0)} show={!!rows} big={17} tall={96} label="이야기 GPT가 ‘그것’ 바로 뒤에서 앞 낱말들을 본 비율" />
	<div class="pick"><Choice label="이야기" hideLabel bind:value={at} options={LINES.map((l, value) => ({ value, label: l.name }))} /></div>
	<p class="s">‘그것’이 무엇인지 알려 준 적이 없고, 다음 말만 맞히며 배운 모델입니다. 그래도 이 모델의 2층 4번 머리는 ‘그것’ 바로 뒤에서 가리키는 낱말을 자주 봅니다. 배우지 않은 이야기 1,200편에서 평균 33%였고, 고르게 보았다면 6%입니다. ‘떡’에서는 비율이 여러 낱말로 흩어집니다. 이 머리가 ‘그것’만 맡은 것도 아니어서, 앞에 나온 이름을 다시 쓸 자리에서는 그 이름을 91% 봅니다.</p>
</div>

<style>
	.t { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0; font-size: 15px; font-weight: 600; }
	small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.pick { margin-top: 12px; }
	.s { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
</style>
