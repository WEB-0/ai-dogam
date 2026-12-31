/*
  DPO 편의 셈. 문제와 답, 대답하는 모델은 worlds/align 에 있다.

  채점 모델을 만들지 않는다. 답의 확률이 처음의 몇 배가 되었는지(배수)만 보고 문장마다 미는 값 θ 를 바로 고친다.
    손실 = −Σ ln σ( β × (ln 고른 답의 배수 − ln 버린 답의 배수) )
  여기에 RLHF 편의 채점 모델과 똑같이 누르는 값(RIDGE)을 β·θ 에 건다. 고른 것이 몇 번뿐일 때 차이가 끝없이 벌어지지 않게 한다.
*/
import { argmax, dot, sigmoid, sum, zeros } from '#kit/math.ts';
import { fmt, int } from '#kit/format.ts';
import { COMMON, COUNT, FIRST, LINES, PAIRS } from '../../worlds/align/answers.ts';
import { RIDGE, answerer, climb, correct, grade, learn, solve, type Pick } from '../../worlds/align/model.ts';

/** θ 를 가진 모델이 답마다 할 확률 */
export const answers = (theta: readonly number[]): number[] => answerer(grade(theta));
/** 답마다 확률이 처음의 몇 배인가 */
export const fold = (p: readonly number[]): number[] => p.map((v, i) => v / FIRST[i]);
/** 고른 답의 배수가 버린 답의 배수의 몇 배인가. 처음에는 1 */
export const spread = (p: readonly number[], q: Pick): number => p[q.win] / FIRST[q.win] / (p[q.lose] / FIRST[q.lose]);
/** 모델이 보기에 사람이 그 답을 고를 확률 */
export const agree = (p: readonly number[], q: Pick, beta: number): number => sigmoid(beta * Math.log(spread(p, q)));
/** 틀린 정도(손실): 고른 것마다 −ln agree 를 더한 것 */
export const loss = (p: readonly number[], picks: readonly Pick[], beta: number): number => sum(picks.map((q) => -Math.log(agree(p, q, beta))));

const gap = (q: Pick) => LINES.map((_, k) => COUNT[q.win][k] - COUNT[q.lose][k]);
/** 손실이 가장 빨리 줄어드는 쪽 (누르는 값까지 넣은 기울기의 반대) */
function pull(theta: readonly number[], picks: readonly Pick[], beta: number): number[] {
	const p = answers(theta), g = theta.map((v) => -RIDGE * beta * beta * v);
	for (const q of picks) { const miss = 1 - agree(p, q, beta); gap(q).forEach((v, k) => (g[k] += beta * miss * v)); }
	return g;
}
/** DPO 로 조금 고치는 한 걸음 */
export const nudge = (theta: readonly number[], picks: readonly Pick[], beta: number, rate: number): number[] => { const g = pull(theta, picks, beta); return theta.map((v, k) => v + rate * g[k]); };
/** DPO 로 끝까지 고친 θ. 바닥이 하나뿐인 문제라 뉴턴 방법으로 몇 걸음이면 끝난다 */
export function direct(picks: readonly Pick[], beta: number): number[] {
	const n = LINES.length, X = picks.map(gap);
	let theta = new Array<number>(n).fill(0);
	for (let round = 0; round < 50; round++) {
		const p = answers(theta), H = zeros(n, n);
		for (let i = 0; i < n; i++) H[i][i] = RIDGE * beta * beta;
		X.forEach((x, t) => { const a = agree(p, picks[t], beta), c = a * (1 - a) * beta * beta; for (let i = 0; i < n; i++) if (x[i]) for (let j = 0; j < n; j++) H[i][j] += c * x[i] * x[j]; });
		const d = solve(H, pull(theta, picks, beta));
		theta = theta.map((v, k) => v + d[k]);
		if (Math.max(...d.map(Math.abs)) * beta < 1e-11) break;
	}
	return theta;
}

export interface Roads {
	/** [고친 횟수, 맞는 답이 나올 확률 %] */
	dpo: (readonly [number, number])[]; rlhf: (readonly [number, number])[];
	/** RLHF 가 채점 모델을 다 배운 때 */
	ready: number;
	end: number;
}
/** 같은 고르기로 두 방법이 모델을 조금씩 고쳐 가는 길. DPO 는 처음부터 대답하는 모델을 고친다.
    RLHF 는 똑같은 걸음으로 채점 모델부터 배우고(점수가 끝 값과 1% 안으로 가까워질 때까지), 그 점수를 세기 1 ÷ β 로 좇아 대답하는 모델을 고친다 */
export function roads(picks: readonly Pick[], beta: number): Roads {
	const start = 100 * correct(FIRST);
	if (!picks.length) return { dpo: [[0, start], [60, start]], rlhf: [[0, start], [60, start]], ready: 0, end: 60 };
	/* 이보다 크게 걸으면 바닥을 지나칠 수 있다 */
	const rate = 1 / (RIDGE + sum(picks.map((q) => dot(gap(q), gap(q)))) / 4), goal = learn(picks), near = 0.01 * Math.max(...goal.map(Math.abs));
	let theta: number[] = goal.map(() => 0), w = theta, ready = 0;
	const dpo: [number, number][] = [[0, start]], rlhf: [number, number][] = [[0, start]];
	const go = () => { theta = nudge(theta, picks, beta, rate / (beta * beta)); dpo.push([dpo.length, 100 * correct(answers(theta))]); };
	while (ready < 600 && w.some((v, k) => Math.abs(v - goal[k]) > near)) { w = nudge(w, picks, 1, rate); ready++; go(); rlhf.push([ready, start]); }
	const r = grade(w), last = answerer(r.map((v) => v / beta));
	let push: number[] = r.map(() => 0);
	for (let i = 0; i < 200 && answerer(push).some((v, k) => Math.abs(v - last[k]) > 1e-3); i++) { push = climb(push, r, 1 / beta); go(); rlhf.push([rlhf.length, 100 * correct(answerer(push))]); }
	return { dpo, rlhf, ready, end: dpo.length - 1 };
}

/** 답 i 와 나란히 놓을 답: 처음부터 자주 나오던 답 가운데 지금 모델이 가장 자주 하는 것 */
const beside = (i: number, p: readonly number[]): number => argmax(p.map((v, j) => (j < COMMON && j !== i ? v : -1)));
/** 견줄 두 답. 표에서 누른 답(called)이 둘이면 그 둘, 하나면 가장 자주 하는 답과 짝짓는다. 없으면 열다섯 쌍을 차례로, 다 보면 1등과 그다음 답을 보인다 */
export function next(turn: number, called: readonly number[], p: readonly number[]): readonly [number, number] {
	if (called.length > 1) return [called[0], called[1]];
	if (!called.length && turn < PAIRS.length) return PAIRS[turn];
	const i = called[0] ?? argmax(p);
	return [i, beside(i, p)];
}
/** 표에서 답 i 를 눌렀을 때 부른 답의 목록. 다시 누르면 빼고, 둘이 차 있으면 먼저 부른 것을 내보낸다 */
export const summon = (called: readonly number[], i: number): readonly number[] => (called.includes(i) ? called.filter((c) => c !== i) : [...called.slice(-1), i]);

/* ── 배수를 그리고 적는 법 ── */
/** 그림에 세로줄로 남기는 고르기의 수 */
export const SHOW = PAIRS.length;
/** 로그 눈금의 양 끝과 그 사이의 눈금. 위아래로 적어도 열 배씩은 보인다 */
export function frame(v: readonly number[]): { low: number; top: number; ticks: number[] } {
	const l = v.map(Math.log10), top = Math.max(1, Math.ceil(Math.max(0, ...l) - 0.02)), low = Math.min(-1, Math.floor(Math.min(0, ...l) + 0.02)), each = top - low > 5 ? 2 : 1;
	const ticks: number[] = [];
	for (let k = Math.floor(top / each) * each; k >= low; k -= each) ticks.push(k);
	return { low, top, ticks };
}
const short = (v: number) => (v < 9.95 && Math.abs(v - Math.round(v)) >= 0.05 ? fmt(v, 1) : int(v));
/** 큰 수를 짧게: 13, 3,700, 1.2만, 4천만, 1.6억 */
export const big = (v: number): string => (v >= 0.95e8 ? `${short(v / 1e8)}억` : v >= 0.95e7 ? `${int(v / 1e7)}천만` : v >= 0.99995e4 ? `${short(v / 1e4)}만` : short(v));
/** 처음의 몇 배인지: 2.5배, 0.56배, 1/16 */
export const says = (v: number): string => (v >= 9.95 ? `${big(v)}배` : v >= 0.995 ? `${fmt(v, 1)}배` : v >= 0.0995 ? `${fmt(v, 2)}배` : `1/${big(1 / v)}`);
export const tick = (k: number): string => (k > 0 ? `${big(10 ** k)}배` : k ? `1/${big(10 ** -k)}` : '처음 그대로');
