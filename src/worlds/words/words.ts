/*
  한국어 낱말 559개와 그 벡터(64차원), 그리고 2차원 지도에 놓을 자리.
  출처: spaCy 한국어 모델 ko_core_news_md 3.8.0 (Explosion, CC BY-SA 4.0) 에 든 낱말 벡터.
        벡터의 원래 출처는 Explosion Vectors (OSCAR 2109·위키백과·OpenSubtitles·WMT News Crawl 로 배움, CC0).
        골라 줄인 vectors.json 과 pieces.json 도 CC BY-SA 4.0 으로 나눈다. 만드는 법은 tools/train/words.py

  원래 벡터는 낱말을 글자 조각으로 나눠 조각 벡터를 평균 낸 것이다(floret. FastText 와 같은 생각에 표 크기만 줄였다).
  그래서 뜻이 가까운 말뿐 아니라 끝 글자가 같은 말도 가까워진다. 고양이와 가장 가까운 낱말은 강아지가 아니라 원숭이이고,
  둘의 코사인 0.72 가운데 0.67이 끝 조각 ‘이>’ 하나에서 나온다(pieces.ts 의 why). 엉뚱한 낱말 곁에 놓인 것에는 weird 로 까닭을 적었다.

  줄인 방법: 300차원 벡터의 길이를 1로 맞추고, 낱말 모두가 함께 가진 방향 하나를 지운 뒤, 주성분 64개만 남겨 8비트로 담았다.
  얼마나 남았는지는 MEASURED 에 있다. 함께 가진 방향을 지웠기 때문에 상관없는 두 낱말의 코사인은 0 근처다.
*/
import { svd } from '#kit/math.ts';
import { unpack, type Packed } from '#kit/nn.ts';
import file from './vectors.json';

export const SOURCE = '한국어 낱말 벡터 ko_core_news_md 3.8.0에서 559개를 골라 줄임 (Explosion, CC BY-SA 4.0)';

export interface Weird {
	/** 뜻: 글자가 같은 다른 말과 섞임. 글자: 글자 조각이 닮은 말에 끌려감. 쓰임: 뜻은 멀어도 함께 자주 나옴. 흐림: 까닭이나 자리가 또렷하지 않음 */ by: '뜻' | '글자' | '쓰임' | '흐림';
	/** 화면에 그대로 쓸 수 있는 설명 */ note: string;
}
export interface Word {
	w: string;
	/** 갈래 (KINDS 가운데 하나). 사람이 붙인 이름이고 벡터를 만들 때는 쓰이지 않았다 */ kind: string;
	/** 지도에서의 자리(t-SNE). 가로 −1…1, 세로는 XY_TOP 까지. 가로세로 배율이 같다. 가까이 있으면 닮은 낱말이지만 먼 거리에는 뜻이 없다 */ xy: [number, number];
	/** 엉뚱한 낱말 곁에 놓인 것에만 있다 */ weird?: Weird;
}
const odd = file.weird as unknown as Record<string, [Weird['by'], string]>;
export const WORDS: readonly Word[] = (file.words as [string, string, number, number][]).map(([w, kind, x, y]) => ({ w, kind, xy: [x, y], ...(odd[w] && { weird: { by: odd[w][0], note: odd[w][1] } }) }));
/** 갈래 25가지 */
export const KINDS: readonly string[] = [...new Set(WORDS.map((d) => d.kind))];
/** 지도의 세로 끝. y 는 −XY_TOP…XY_TOP */
export const XY_TOP = Math.max(...WORDS.map((d) => Math.abs(d.xy[1])));
/** 파이썬에서 잰 값. 비율은 모두 0–1
    variance: 64차원에 남은 분산. keep10: 원래 300차원의 가까운 이웃 10개 가운데 그대로인 몫. keep10flat: 함께 가진 방향을 지운 300차원과 견준 것. keep10bits: 8비트로 담기 전후를 견준 것
    kind10: 가까운 10개 가운데 갈래가 같은 몫(kind10in300 은 줄이기 전, kind10chance 는 아무렇게나 골랐을 때)
    xyKeep10, xyKind10, xyTrust: 2차원 지도에서 이웃 10개가 64차원과 겹치는 몫, 갈래가 같은 몫, 신뢰도 */
export const MEASURED = file.measured;

const [N, DIM_] = file.vec.shape;
/** 벡터의 길이(차원) */
export const DIM = DIM_;
const M = unpack({ vec: file.vec } as unknown as Packed).vec.data;
for (let i = 0; i < N; i++) { let s = 0; for (let d = 0; d < DIM; d++) s += M[i * DIM + d] ** 2; s = Math.sqrt(s); for (let d = 0; d < DIM; d++) M[i * DIM + d] /= s; }

const INDEX = new Map(WORDS.map((d, i) => [d.w, i]));
/** 낱말을 번호로도, 글자로도 가리킬 수 있다: vec(0), vec('고양이') */
export type Ref = number | string;
/** 낱말의 번호. 목록에 없으면 −1 */
export const find = (w: string): number => INDEX.get(w.trim()) ?? -1;
/** 낱말의 번호. 목록에 없으면 오류를 낸다. 사람이 적은 글자는 find 로 먼저 확인한다 */
export function indexOf(w: Ref): number {
	const i = typeof w === 'number' ? w : find(w);
	if (!WORDS[i]) throw new Error(`목록에 없는 낱말입니다: ${w}`);
	return i;
}

/** 낱말 벡터. 길이 1 */
export function vec(i: Ref): Float32Array { const k = indexOf(i); return M.slice(k * DIM, (k + 1) * DIM); }
/** 두 낱말의 코사인 (−1…1). 상관없는 낱말끼리는 0 근처, 가까운 낱말끼리는 0.6–0.9 */
export function similarity(a: Ref, b: Ref): number {
	const i = indexOf(a) * DIM, j = indexOf(b) * DIM;
	let s = 0;
	for (let d = 0; d < DIM; d++) s += M[i + d] * M[j + d];
	return s;
}
/** 벡터 v 와 가까운 낱말 k 개를 [번호, 코사인] 으로. except 에 적은 낱말은 뺀다. v 자리에 낱말을 넣으면 그 낱말 자신은 저절로 빠진다 */
export function nearest(v: ArrayLike<number> | Ref, k = 10, except: Ref | readonly Ref[] = []): [index: number, cosine: number][] {
	const word = typeof v === 'number' || typeof v === 'string', q: ArrayLike<number> = word ? vec(v) : v;
	const skip = new Set((Array.isArray(except) ? except : [except]).map(indexOf));
	if (word) skip.add(indexOf(v));
	let len = 0;
	for (let d = 0; d < DIM; d++) len += q[d] * q[d];
	len = Math.sqrt(len) || 1;
	const all: [number, number][] = [];
	for (let i = 0; i < N; i++) {
		if (skip.has(i)) continue;
		let s = 0;
		for (let d = 0; d < DIM; d++) s += M[i * DIM + d] * q[d];
		all.push([i, s / len]);
	}
	return all.sort((a, b) => b[1] - a[1]).slice(0, k);
}
/** 낱말 여러 개를 더하고 뺀 벡터(길이 1). mix([['왕', 1], ['남자', -1], ['여자', 1]]) */
export function mix(terms: readonly (readonly [w: Ref, weight: number])[]): Float32Array {
	const o = new Float32Array(DIM);
	for (const [w, k] of terms) { const i = indexOf(w) * DIM; for (let d = 0; d < DIM; d++) o[d] += k * M[i + d]; }
	let s = 0;
	for (const x of o) s += x * x;
	s = Math.sqrt(s) || 1;
	return o.map((x) => x / s);
}
/** 낱말 셈 a − b + c 의 답에 가까운 낱말 k 개. analogy('왕', '남자', '여자', 5). 셈에 쓴 세 낱말은 답에서 뺀다.
    빼지 않으면 대개 셈에 쓴 낱말 자신이 1위다. 빼지 않은 결과는 nearest(mix(…), k) 로 볼 수 있다 */
export function analogy(a: Ref, b: Ref, c: Ref, k = 5): [index: number, cosine: number][] {
	return nearest(mix([[a, 1], [b, -1], [c, 1]]), k, [a, b, c]);
}

export interface Plane {
	/** 낱말마다의 자리. 넣은 차례대로 */ xy: [number, number][];
	/** 두 축에 남은 분산의 몫 (0–1) */ kept: number;
	/** 다른 벡터를 같은 평면에 놓는다. at(vec('서울')) */ at: (v: ArrayLike<number>) => [number, number];
}
/** 고른 낱말만 평면에 놓는다(주성분 분석). 셈의 화살표를 그릴 때는 이것을 쓴다.
    WORDS 의 xy 는 가까운 것끼리 모으려고 거리를 휘어 놓은 지도라서 화살표의 방향과 길이에 뜻이 없다. 이 평면에서는 더하기와 빼기가 그대로 통한다.
    analogies.ts 의 나라와 수도 24쌍을 넣으면 화살표가 거의 나란하다(평균 방향에서 벗어난 각도의 가운뎃값 6도) */
export function plane(words: readonly Ref[]): Plane {
	const X = words.map((w) => [...vec(w)]), m = X[0].map((_, d) => X.reduce((s, x) => s + x[d], 0) / X.length);
	const C = X.map((x) => x.map((v, d) => v - m[d])), { S, V } = svd(C);
	/* 축의 방향은 어느 쪽이든 되므로, 가장 큰 값이 양수가 되게 고정한다 */
	const axes = [0, 1].map((k) => { const v = V[k], big = v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0); return v.map((x) => (big < 0 ? -x : x)); });
	const at = (v: ArrayLike<number>) => axes.map((a) => a.reduce((s, x, d) => s + x * (v[d] - m[d]), 0)) as [number, number];
	return { xy: X.map(at), kept: (S[0] ** 2 + S[1] ** 2) / (S.reduce((s, x) => s + x * x, 0) || 1), at };
}
