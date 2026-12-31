<script lang="ts">
	/* 본 것에 따라 모습이 바뀌는 화분. 잎은 등줄기를 휘어 가며 그리므로 처지는 모습도 이어서 움직인다. */
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import type { Seen } from './algo';
	let { seen }: { seen: ReadonlySet<Seen> } = $props();

	const sag = Tween.of(() => (seen.has('droop') ? 1 : 0), { duration: () => (prefersReducedMotion.current ? 0 : 700) });
	const X = 110, Y = 176; // 잎이 돋는 자리
	/* [기운 각도, 길이, 너비, 처질 때 휘는 각도]. 뒤에 있는 잎부터 */
	const LEAF = [[-9, 150, 13, 138], [14, 156, 14, 136], [-34, 142, 15, 118], [38, 146, 15, 136], [-60, 126, 15, 122], [63, 124, 15, 100], [-88, 98, 13, 92], [90, 100, 13, 104]] as const;
	const N = 26, STEM = 0.34;

	interface Leaf { body: string; vein: string; stem: string; tip: string; dots: [number, number][]; at: (i: number, k: number) => [number, number] }
	function leaf([tilt, len, w, hang]: (typeof LEAF)[number], droop: number): Leaf {
		const side = Math.sign(tilt), a = Math.abs(tilt), from = 90 - a * (0.42 + 0.12 * droop), bend = 12 + a * 0.62 + droop * hang;
		const p: { x: number; y: number; nx: number; ny: number; half: number }[] = [];
		let x = X + side * 3, y = Y;
		for (let i = 0; i <= N; i++) {
			const u = i / N, h = ((from - bend * u ** (1.2 - 0.25 * droop)) * Math.PI) / 180, v = Math.max(0, (u - STEM) / (1 - STEM));
			p.push({ x, y, nx: Math.sin(h), ny: side * Math.cos(h), half: w * (1 - 0.22 * droop) * Math.sin(Math.PI * v ** 0.82) ** 0.85 });
			x += (side * Math.cos(h) * len) / N; y -= (Math.sin(h) * len) / N;
		}
		const at = (i: number, k: number): [number, number] => [p[i].x + p[i].nx * p[i].half * k, p[i].y + p[i].ny * p[i].half * k];
		const run = (a: number, b: number, k: number) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => xy(at(a + Math.sign(b - a) * i, k)));
		const first = Math.floor(STEM * N), cut = N - 5;
		return {
			body: 'M' + [...run(first, N, 1), ...run(N, first, -1)].join('L') + 'Z',
			tip: 'M' + [...run(cut, N, 1), ...run(N, cut, -1)].join('L') + 'Z',
			vein: 'M' + run(first, N - 1, 0).join('L'),
			stem: 'M' + run(0, first + 1, 0).join('L'),
			dots: [12, 14, 16, 18, 20, 22].flatMap((i, j) => [at(i + (j % 2), 0.55), at(i + ((j + 1) % 2), -0.5)]),
			at
		};
	}
	const xy = (p: readonly number[]) => p[0].toFixed(1) + ' ' + p[1].toFixed(1);
	const leaves = $derived(LEAF.map((l) => leaf(l, sag.current)));
	const yellow = (i: number) => seen.has('yellow') && i >= 6; // 아래쪽 두 잎
	/** 가운데 두 잎 사이에 걸린 거미줄: 가로로 늘어진 줄과 위아래로 뻗은 줄 */
	const web = $derived.by(() => {
		const row = [15, 18, 21, 24].map((up, j) => Math.round(up + (4 + 2.6 * j - up) * sag.current)).map((i) => [leaves[0].at(i, 1), leaves[1].at(i, -1)]);
		const on = ([p, q]: number[][], f: number) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f + 16 * f * (1 - f)];
		const across = row.map((r) => `M${xy(r[0])}Q${xy([(r[0][0] + r[1][0]) / 2, (r[0][1] + r[1][1]) / 2 + 8])} ${xy(r[1])}`);
		return [...across, ...[0.25, 0.5, 0.75].map((f) => 'M' + row.map((r) => xy(on(r, f))).join('L'))].join('');
	});
	const DROP = [[84, 200], [104, 194], [126, 201], [140, 192], [94, 219], [116, 222], [133, 217], [103, 236], [121, 239]];
	const SPECK = [[82, 198], [99, 206], [118, 196], [136, 203], [90, 222], [109, 230], [128, 224]];
	const LABEL: Record<Seen, string> = { wet: '젖은 흙', tray: '물이 고인 받침', yellow: '노란 아래쪽 잎', droop: '축 처진 잎', dry: '갈라진 흙', tip: '마른 잎 끝', spot: '잔점이 난 잎', web: '거미줄' };
	const say = $derived([...seen].map((s) => LABEL[s]).join(', '));
</script>

<svg viewBox="-8 18 240 258" role="img" aria-label="화분 그림. {say || '아픈 데가 없는 모습'}">
	<!-- 화분을 반으로 자른 모습: 흙이 보인다 -->
	<path class="soil" d="M62 182H158L147 248H73Z" />
	{#if seen.has('wet')}{#each DROP as [x, y] (x)}<path class="drop" d="M{x} {y - 5}C{x + 4} {y} {x + 4} {y + 5} {x} {y + 5}S{x - 4} {y} {x} {y - 5}Z" />{/each}
	{:else if seen.has('dry')}<path class="crack" d="M78 182l5 13-6 10 8 15M104 182l-4 11 9 12-5 16 4 9M131 182l4 14-9 11 7 17M150 182l-5 12 3 9" />
	{:else}{#each SPECK as [x, y] (x)}<circle class="speck" cx={x} cy={y} r="1.6" />{/each}{/if}
	<path class="pot" d="M54 176L70 251H150L166 176" />
	{#if seen.has('tray')}<path class="water" d="M44 259H176L169 270H51Z" /><path class="wave" d="M46 259q8-4 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0" />{/if}
	<path class="pot" d="M40 254L50 272H170L180 254" />
	{#each leaves as l, i (i)}
		<path class="stem" d={l.stem} />
		<path class={['leaf', { yellow: yellow(i) }]} d={l.body} />
		{#if seen.has('tip')}<path class="tip" d={l.tip} />{/if}
		<path class="vein" d={l.vein} />
		{#if seen.has('spot') && i < 6}{#each l.dots as [x, y], k (k)}<circle class="dot" cx={x} cy={y} r="1.7" />{/each}{/if}
	{/each}
	{#if seen.has('web')}<path class="web" d={web} />{/if}
</svg>

<style>
	svg { width: 100%; height: 100%; }
	path, circle { stroke-linejoin: round; stroke-linecap: round; }
	.pot { fill: none; stroke: var(--ink2); stroke-width: 4; }
	.soil { fill: var(--rule); }
	.drop { fill: var(--ink2); }
	.speck { fill: var(--ink3); }
	.crack { fill: none; stroke: var(--ink2); stroke-width: 1.6; }
	.water { fill: var(--rule2); }
	.wave { fill: none; stroke: var(--ink2); stroke-width: 1.6; }
	.leaf { fill: var(--rule); stroke: var(--ink2); stroke-width: 1.5; transition: fill 0.4s; }
	.leaf.yellow { fill: color-mix(in srgb, var(--c4) 62%, var(--paper)); }
	.stem { fill: none; stroke: var(--ink2); stroke-width: 2.4; }
	.vein { fill: none; stroke: var(--ink3); stroke-width: 1; }
	.tip { fill: var(--ink2); }
	.dot { fill: var(--paper); stroke: var(--ink2); stroke-width: 0.9; }
	.web { fill: none; stroke: var(--ink3); stroke-width: 0.9; }
</style>
