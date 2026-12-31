/*
  GRPO 편의 셈. 문제와 답은 worlds/align 에 있다.

  대답하는 모델은 DPO 편과 같다. 문장마다 미는 값 θ 를 들고 있고, 답의 확률은 처음 확률 × e^(그 답에 든 문장의 θ 를 더한 값)에 비례한다.
  한 묶음을 배우는 법
    1. 지금 확률대로 같은 문제를 G 번 푼다 (draw).
    2. 답마다 0점이나 1점을 준다. 보통은 마지막 답만 보고, strict 이면 풀이까지 본다 (judge).
    3. A = (점수 − 묶음의 평균) ÷ 묶음의 표준편차(G 로 나눈 분산의 제곱근). 점수가 모두 같으면 0 이다.
    4. θ 에 STEP ÷ G × Σ A × (그 답에 든 문장의 수)를 더한다 (learn). 논문의 목적식을 한 번만 따라 올라간 것과 같다 (tests/grpo.test.ts).
  A 를 모두 더하면 0 이라서 기울기에 있는 ‘평균 문장 수’는 지워진다.

  답마다 따로 미는 값을 두면(RLHF 편의 대답하는 모델) 처음에 흔하던 답이 앞서가서, 우연히 맞힌 답 4 는 도리어 줄 때가 더 많다.
  문장을 나누어 쓰는 이 모델에서는 풀이가 틀린 답도 ‘10개예요.’를 함께 써서 거의 언제나 는다. 실제 언어 모델도 글자 조각을 나누어 쓴다.
*/
import { dot, sum } from '#kit/math.ts';
import { rng } from '#kit/rng.ts';
import { exp } from '../../worlds/cartpole/exact.ts';
import { ANSWERS, COUNT, FIRST, LINES } from '../../worlds/align/answers.ts';

/** 모두 배우는 묶음의 수, 한 문제를 푸는 횟수의 끝, 한 번에 고치는 크기 α */
export const LAST = 40, MOST = 12, STEP = 0.2;
/** 풀이가 틀렸는데 우연히 맞힌 답 */
export const LUCKY = 4;

/** θ 를 가진 모델이 답마다 할 확률. 묶음을 거듭하며 쌓이는 셈이라 어느 브라우저에서나 같은 exp 를 쓴다 */
export function policy(theta: readonly number[]): number[] {
	const push = COUNT.map((c) => dot(c, theta)), top = Math.max(...push), e = push.map((v, i) => FIRST[i] * exp(v - top)), s = sum(e);
	return e.map((v) => v / s);
}
export const score = (i: number, strict: boolean): number => ((strict ? ANSWERS[i].good : ANSWERS[i].ten) ? 1 : 0);
/** 1점을 받을 확률 */
export const win = (p: readonly number[], strict: boolean): number => p.reduce((s, v, i) => s + v * score(i, strict), 0);
const WORDS = ['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
/** 횟수를 우리말로: 한 번, 여덟 번 (1 … MOST) */
export const times = (n: number): string => `${WORDS[n - 1]} 번`;
/** 0 이상 1 미만의 수 u 로 답을 하나 뽑는다 */
export function draw(p: readonly number[], u: number): number {
	for (let i = 0; i < p.length - 1; i++) { u -= p[i]; if (u < 0) return i; }
	return p.length - 1;
}

export interface Group {
	/** 뽑힌 답의 번호와 점수 */
	picks: readonly number[]; marks: readonly number[];
	mean: number; sd: number;
	/** 1점을 받은 답과 0점을 받은 답의 A */
	up: number; down: number;
}
export function judge(picks: readonly number[], strict: boolean): Group {
	const marks = picks.map((i) => score(i, strict)), mean = sum(marks) / marks.length, sd = Math.sqrt(mean * (1 - mean));
	return { picks, marks, mean, sd, up: sd ? (1 - mean) / sd : 0, down: sd ? -mean / sd : 0 };
}
/** 문장 k 를 미는 힘: 묶음의 답마다 A × (그 답에 든 문장 k 의 수)를 더한 것 */
export const force = (g: Group, k: number): number => g.picks.reduce((s, i, j) => s + (g.marks[j] ? g.up : g.down) * COUNT[i][k], 0);
export const learn = (theta: readonly number[], g: Group): readonly number[] => (g.sd ? theta.map((v, k) => v + (STEP / g.picks.length) * force(g, k)) : theta);

/** 운. 묶음마다 뽑기에 쓸 수를 MOST 개씩 적어 둔다. 푸는 횟수를 바꾸어도 앞의 답은 같은 수로 뽑는다 */
export type Luck = readonly (readonly number[])[];
export const luck = (seed: number): Luck => { const r = rng(seed); return Array.from({ length: LAST }, () => Array.from({ length: MOST }, () => r.next())); };

export interface Course {
	/** n 묶음을 배운 뒤의 확률과 θ (n = 0 … LAST) */
	p: readonly (readonly number[])[]; theta: readonly (readonly number[])[];
	/** 묶음마다 뽑은 답과 채점 */
	groups: readonly Group[];
}
/** 한 문제를 size 번씩 푸는 묶음을 끝까지 배운다 */
export function course(size: number, strict: boolean, u: Luck): Course {
	let t: readonly number[] = LINES.map(() => 0);
	const theta = [t], p = [policy(t)], groups: Group[] = [];
	for (let n = 0; n < LAST; n++) {
		const now = p[n], g = judge(u[n].slice(0, size).map((v) => draw(now, v)), strict), next = learn(t, g);
		groups.push(g); theta.push(next); p.push(next === t ? now : policy(next));
		t = next;
	}
	return { p, theta, groups };
}

/* ── 운을 바꾸어 가며 되풀이하기 ── */
/** sum[푸는 횟수 − 1][배운 묶음] = 1점을 받을 확률을 runs 판만큼 더한 것 */
export interface Tally { runs: number; sum: readonly Float64Array[] }
export const tally = (): Tally => ({ runs: 0, sum: Array.from({ length: MOST }, () => new Float64Array(LAST + 1)) });
/** 새 운으로 한 판씩 더 배운다. 푸는 횟수마다 같은 운을 쓴다 */
export function more(t: Tally, strict: boolean): void {
	const u = luck(1000 + ++t.runs);
	t.sum.forEach((s, i) => course(i + 1, strict, u).p.forEach((p, n) => { s[n] += win(p, strict); }));
}
