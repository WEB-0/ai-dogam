/*
  이야기 GPT(src/worlds/story)의 속을 반 층씩 읽는다. 층 하나는 두 걸음이다.
    어텐션  다른 자리의 숫자를 섞어 와 그 자리의 숫자에 더한다
    계산    그 자리의 숫자만 보고 고칠 값을 구해 더한다 (두 겹 신경망)
  걸음마다 숫자 80개에 마지막 출력 계산을 미리 대어 보면 '지금 멈추면 다음 말로 무엇을 고를까'가 나온다.
  견준 값은 tools/train/transformer_ref.py (PyTorch) → tests/transformer.ref.json.
*/
import { softmax } from '#kit/math.ts';
import { begin, piece, type Gpt } from '../../worlds/story/model.ts';

export const LAYERS = 3, HEADS = 4;
/** 읽는 높이의 수. 0 은 읽기 전, 2l + 1 은 l번째 층의 어텐션 뒤, 2l + 2 는 계산 뒤 (l 은 0부터) */
export const LEVELS = 2 * LAYERS + 1;
/** 켜 둔 부품 */
export interface Parts { head: boolean[][]; calc: boolean[] }
export const full = (): Parts => ({ head: Array.from({ length: LAYERS }, () => Array.from({ length: HEADS }, () => true)), calc: Array.from({ length: LAYERS }, () => true) });
/** full 에서 몇 가지만 끈다. 머리는 [층, 머리] (0부터) */
export function without(head: readonly (readonly [number, number])[] = [], calc: readonly number[] = []): Parts {
	const p = full();
	for (const [l, h] of head) p.head[l][h] = false;
	for (const l of calc) p.calc[l] = false;
	return p;
}
export const heads = (p: Parts, on = false) => p.head.flatMap((r, l) => r.flatMap((v, h) => (v === on ? [[l, h] as const] : [])));

export interface View {
	/** [층][머리][보는 자리][보이는 자리] */
	attn: number[][][][];
	/** [높이][자리 × d] 그 높이까지 지난 숫자 */
	flow: Float32Array[];
	d: number;
}
export function look(gpt: Gpt, ids: readonly number[], parts: Parts): View {
	const { d } = gpt.config, off = heads(parts), cut: (Float32Array | undefined)[] = [];
	/* 끈 '계산'이 더한 값을 층이 끝날 때 도로 뺀다. 앞 층을 빼면 뒤 층의 값이 달라지므로 아래층부터 하나씩 다시 센다 */
	const pass = () => gpt.forward(ids, { off, detail: true, edit: (l, x) => { const m = l > 0 && cut[l - 1]; if (m) for (let i = 0; i < x.length; i++) x[i] -= m[i]; } });
	let o = pass();
	parts.calc.forEach((on, l) => { if (!on) { cut[l] = o.detail!.mlp[l]; o = pass(); } });
	const flow = [o.resid[0]];
	for (let l = 0; l < LAYERS; l++) {
		const mid = o.resid[l].slice();
		for (const h of o.detail!.head[l]) for (let i = 0; i < mid.length; i++) mid[i] += h[i];
		flow.push(mid, o.resid[l + 1]);
	}
	return { attn: o.attn, flow, d };
}
export interface Guess { id: number; text: string; p: number }
/** 어느 높이의 어느 자리에서 멈췄을 때 고를 다음 말, 높은 것부터 k개 */
export function guess(gpt: Gpt, v: View, level: number, at: number, k = 3): Guess[] {
	const p = softmax(Array.from(gpt.lens(v.flow[level].slice(at * v.d, (at + 1) * v.d))));
	return p.map((_, i) => i).sort((a, b) => p[b] - p[a]).slice(0, k).map((id) => ({ id, text: piece(id), p: p[id] }));
}

/* ---------- 화면의 문장 ---------- */
export type Tale = 'night' | 'home';
export const WHO = ['서아', '민수'], WHAT: Record<Tale, readonly string[]> = { night: ['쿠키', '떡'], home: ['빵', '사과'] };
const eul = (w: string) => w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '을' : '를');
export const text = (tale: Tale, who: string, what: string) => (tale === 'night' ? `${who}는 ${eul(what)} 너무 많이 먹었다. 밤이 되자` : `${who}는 ${eul(what)} 샀다. 집에 와서`);
export const ids = (tale: Tale, who: string, what: string) => begin(text(tale, who, what));

/* ---------- 부품 하나를 빼고 처음부터 배운 결과. tools/train/transformer_parts.py 로 미리 잰 것 ----------
  씨앗 셋을 차례로 적었다. easy: 수 8개를 거꾸로 쓰기(2층, 800걸음, 새로 만든 2,000줄). story: 이야기 이어 쓰기(6층, 1,200걸음, 배우지 않은 600편의 다음 조각).
*/
export const PARTS: readonly { name: string; easy: readonly number[]; story: readonly number[] }[] = [
	{ name: '그대로', easy: [1, 1, 1], story: [0.7989, 0.8005, 0.7985] },
	{ name: '어텐션 빼기', easy: [0.0997, 0.1011, 0.1024], story: [0.5291, 0.5254, 0.5263] },
	{ name: '계산 빼기', easy: [1, 1, 1], story: [0.7866, 0.7857, 0.7829] },
	{ name: '정규화 빼기', easy: [1, 1, 1], story: [0.6032, 0.6982, 0.6592] },
	{ name: '지름길 빼기', easy: [1, 1, 1], story: [0.1217, 0.1217, 0.1217] }
];
