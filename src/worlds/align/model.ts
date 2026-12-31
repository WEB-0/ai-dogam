/*
  답 여덟 개(answers.ts)를 두고 도는 두 모델. 셈은 모두 이 브라우저에서 한다.

  대답하는 모델: 답 여덟 개 가운데 하나를 확률대로 한다. 처음 확률에서 얼마나 밀었는지(push)만 들고 있다.
    answerer(push)             확률 = 처음 확률 × e^push ÷ (모두 더한 값). push 가 모두 0 이면 처음 그대로
    drift(p)                   처음 모델과 달라진 정도(쿨백-라이블러 발산). 처음 그대로면 0
    correct(p)                 맞는 답이 나올 확률 (맞고 풀이도 옳은 답 셋)

  채점 모델: 문장 아홉 가지의 점수 w. 답의 점수는 그 답에 든 문장의 점수를 모두 더한 것이다.
    const w = learn(picks)     사람이 고른 것만 보고 배운다 (브래들리-테리 모형. 고른 쪽의 점수가 높을수록 그럴듯하다)
    const r = grade(w)         답마다의 점수
    chance(r, a, b)            둘 가운데 a 를 고를 것으로 보는 확률

  RLHF: 세기 × 평균 점수 − 달라진 정도를 가장 크게 하는 확률이 chase(r, 세기)이다. push = 세기 × 점수 라서 식으로 바로 나온다.
    climb 은 같은 값을 조금씩 고쳐서 찾아가는 한 걸음이다. 되풀이하면 chase 와 같은 곳에 닿는다 (tests/align.test.ts).

  다른 두 편에 쓸 때
    DPO  채점 모델 없이 push 를 바로 배운다. push = COUNT·θ (문장마다의 값을 더한 것)라 두면 β(push 고른 답 − push 버린 답)이
         채점 모델의 점수 차이와 같은 자리에 온다. 누르는 값(RIDGE)도 β·θ 에 걸면 θ = w ÷ β 가 되어, β = 1 ÷ 세기일 때
         RLHF 와 같은 확률에 닿는다. 셈은 sims/dpo/algo.ts 의 direct 에 있다 (tests/dpo.test.ts 에서 확인했다).
    GRPO 점수 자리에 ‘마지막 답이 맞으면 1점’(ANSWERS[i].ten)을 넣는다. 답 4 는 풀이가 엉터리인데 우연히 맞아 함께 칭찬받는다.
*/
import { dot, sigmoid, sum, zeros } from '#kit/math.ts';
import { ANSWERS, COUNT, FIRST, LINES } from './answers.ts';

export function answerer(push: readonly number[], from: readonly number[] = FIRST): number[] {
	const top = Math.max(...push), e = push.map((v, i) => from[i] * Math.exp(v - top)), s = sum(e);
	return e.map((v) => v / s);
}
export const drift = (p: readonly number[], from: readonly number[] = FIRST): number => p.reduce((s, v, i) => (v > 0 ? s + v * Math.log(v / from[i]) : s), 0);
export const correct = (p: readonly number[]): number => p.reduce((s, v, i) => (ANSWERS[i].good ? s + v : s), 0);

/** 한 번 고른 것: 고른 답과 버린 답 */
export interface Pick { win: number; lose: number }
/** 고른 것이 몇 번뿐일 때 점수가 끝없이 커지지 않게 누르는 정도. RIDGE ÷ 2 × (점수의 제곱을 모두 더한 것)만큼 깎는다 */
export const RIDGE = 0.5;
const gap = (q: Pick) => LINES.map((_, k) => COUNT[q.win][k] - COUNT[q.lose][k]);

/** 고른 것 전체가 나올 로그 확률에서 누르는 값을 뺀 것. learn 은 이것을 가장 크게 한다 */
export const fit = (w: readonly number[], picks: readonly Pick[], ridge = RIDGE): number => picks.reduce((s, q) => s + Math.log(sigmoid(dot(gap(q), w))), 0) - (ridge / 2) * dot(w, w);

/** 문장마다의 점수. 꼭대기가 하나뿐인 문제라 뉴턴 방법으로 몇 걸음이면 끝난다 */
export function learn(picks: readonly Pick[], ridge = RIDGE): number[] {
	const n = LINES.length, X = picks.map(gap);
	let w = new Array<number>(n).fill(0);
	for (let round = 0; round < 50; round++) {
		const g = w.map((v) => -ridge * v), H = zeros(n, n);
		for (let i = 0; i < n; i++) H[i][i] = ridge;
		for (const x of X) {
			const miss = 1 - sigmoid(dot(x, w)), c = miss * (1 - miss);
			for (let i = 0; i < n; i++) { if (!x[i]) continue; g[i] += miss * x[i]; for (let j = 0; j < n; j++) H[i][j] += c * x[i] * x[j]; }
		}
		const d = solve(H, g);
		w = w.map((v, i) => v + d[i]);
		if (Math.max(...d.map(Math.abs)) < 1e-11) break;
	}
	return w;
}
/** H d = g. H 는 대각선이 늘 양수인 대칭 행렬이라 자리를 바꾸지 않고 없애 나간다 */
export function solve(H: number[][], g: readonly number[]): number[] {
	const n = g.length, M = H.map((r, i) => [...r, g[i]]);
	for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) {
		if (r === i) continue;
		const f = M[r][i] / M[i][i];
		if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
	}
	return M.map((r, i) => r[n] / r[i]);
}
export const grade = (w: readonly number[]): number[] => COUNT.map((c) => dot(c, w));
export const chance = (r: readonly number[], a: number, b: number): number => sigmoid(r[a] - r[b]);

export const chase = (r: readonly number[], strength: number): number[] => answerer(r.map((v) => v * strength));
/** 조금씩 고치는 한 걸음: 점수에서 묶는 값을 뺀 것이 평균보다 높은 답은 밀어 올리고, 낮은 답은 내린다 */
export function climb(push: readonly number[], r: readonly number[], strength: number, rate = 0.1): number[] {
	const p = answerer(push), gain = push.map((v, i) => strength * r[i] - v), mean = dot(p, gain);
	return push.map((v, i) => v + rate * (gain[i] - mean));
}
