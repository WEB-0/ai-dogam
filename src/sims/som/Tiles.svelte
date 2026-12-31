<script lang="ts">
	/* 그물을 반듯하게 펴 놓은 지도. 칸마다 그물코에 적힌 숫자 64개를 8×8칸 그림으로 그리고, 그 칸과 가장 닮은 글씨의 숫자로 바탕을 칠한다.
	   숫자가 다른 칸 사이는 틈을 벌려서 같은 숫자끼리 모인 곳이 한 땅으로 보이게 하고, 땅마다 어떤 숫자인지 찍는다. */
	import { Plot, screen, text, type Scale } from '#kit';
	import { rgb } from '#kit/theme.svelte.ts';
	import { DIM, SIDE, TONE } from '../../worlds/dimension/digits.ts';
	import { ready } from '../../worlds/dimension/stamp.ts';
	import { EDGES, lands, LINE, NODES } from './algo.ts';

	interface Props {
		W: Float64Array;
		/** 칸마다 가장 닮은 글씨의 숫자 */
		name: readonly number[];
		label: string;
		/** 고른 글씨가 든 칸과, 그 글씨와 비슷한 글씨들이 든 칸 */
		home: number;
		links: readonly number[];
		/** 배우는 중이라 쉴 새 없이 바뀌는 때. 땅의 이름을 찍지 않는다 */
		busy: boolean;
		/** 방금 이긴 칸 */
		win?: number;
		onpick: (cell: number) => void;
	}
	let { W, name, label, home, links, busy, win = -1, onpick }: Props = $props();
	const SPAN = LINE * SIDE, BOX: [number, number] = [0, LINE];
	let tile: HTMLCanvasElement | undefined;
	/* 글꼴이 늦게 오면 한 번 더 그린다 */
	let fonts = $state(0);
	$effect(() => { if (!ready()) document.fonts.ready.then(() => fonts++); });

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		void fonts;
		const c = s.c, paper = rgb(c.paper), ink = rgb(c.ink), im = new ImageData(SPAN, SPAN), u = s.ux;
		for (let j = 0; j < NODES; j++) {
			const tone = rgb(c[TONE[name[j]]]), back = paper.map((p, q) => p + (tone[q] - p) * 0.3), left = (j % LINE) * SIDE, top = Math.floor(j / LINE) * SIDE;
			for (let k = 0; k < DIM; k++) {
				const v = W[j * DIM + k], o = 4 * ((top + Math.floor(k / SIDE)) * SPAN + left + (k % SIDE));
				for (let q = 0; q < 3; q++) im.data[o + q] = back[q] + (ink[q] - back[q]) * v;
				im.data[o + 3] = 255;
			}
		}
		tile ??= Object.assign(document.createElement('canvas'), { width: SPAN, height: SPAN });
		tile.getContext('2d')!.putImageData(im, 0, 0);
		const X = (col: number) => s.x(col), Y = (row: number) => s.y(LINE - row);
		g.imageSmoothingEnabled = false;
		g.drawImage(tile, X(0), Y(0), u * LINE, u * LINE);
		g.strokeStyle = c.paper;
		for (const same of [true, false]) {
			g.lineWidth = same ? 1 : Math.max(3, u * 0.1); g.beginPath();
			for (const [a, b] of EDGES) {
				if ((name[a] === name[b]) !== same) continue;
				const col = b % LINE, row = Math.floor(b / LINE);
				g.moveTo(X(col), Y(row));
				if (b === a + 1) g.lineTo(X(col), Y(row + 1)); else g.lineTo(X(col + 1), Y(row));
			}
			g.stroke();
		}
		/* 땅의 이름은 첫 칸의 귀퉁이를 비우고 먹색으로 적는다 */
		if (!busy) for (const j of lands(name)) { const x = X(j % LINE), y = Y(Math.floor(j / LINE)); g.fillStyle = c.paper; g.fillRect(x - 1, y - 1, 15, 16); text(g, String(name[j]), x + 6, y + 6.5, c.ink, { size: 13, weight: 750, align: 'center' }); }
		const mid = (j: number) => [X((j % LINE) + 0.5), Y(Math.floor(j / LINE) + 0.5)] as const;
		const frame = (j: number, color: string, w: number) => { const x = X(j % LINE), y = Y(Math.floor(j / LINE)); g.strokeStyle = c.paper; g.lineWidth = w + 3; g.strokeRect(x + 1, y + 1, u - 2, u - 2); g.strokeStyle = color; g.lineWidth = w; g.strokeRect(x + 1, y + 1, u - 2, u - 2); };
		if (win >= 0) frame(win, c.ink, 2.5);
		if (home < 0) return;
		const cells = [...new Set(links)].filter((j) => j !== home), [hx, hy] = mid(home);
		for (const [color, w] of [[c.paper, 5], [c.ink, 1.8]] as const) { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); for (const j of cells) { g.moveTo(hx, hy); g.lineTo(...mid(j)); } g.stroke(); }
		for (const j of cells) { const [x, y] = mid(j); g.fillStyle = c.ink; g.strokeStyle = c.paper; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.stroke(); }
		/* 고른 칸의 글씨는 선에 가리지 않게 다시 그린다 */
		g.drawImage(tile, (home % LINE) * SIDE, Math.floor(home / LINE) * SIDE, SIDE, SIDE, X(home % LINE), Y(Math.floor(home / LINE)), u, u);
		frame(home, c.hand, 3.5);
	}
	function press(p: { x: number; y: number }) {
		const col = Math.floor(p.x), row = Math.floor(LINE - p.y);
		if (col >= 0 && col < LINE && row >= 0 && row < LINE) onpick(row * LINE + col);
	}
</script>

<!-- 손을 뗄 때 누른 것으로 친다. 휴대전화에서 지도 위를 쓸어 쪽을 넘겨도 고른 글씨가 바뀌지 않는다 -->
<Plot x={BOX} y={BOX} square axes={false} aspect={1} maxHeight={screen.wide ? 420 : 300} {label} {draw} onpress={() => {}} onrelease={(p, e) => { if (e.type === 'pointerup') press(p); }} cursor="pointer" />
