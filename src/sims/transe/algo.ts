/*
  TransE: 사실을 (앞, 관계, 뒤) 세 칸으로 두고, 앞 + 관계 ≈ 뒤 가 되게 점과 화살표를 배운다.
  점 하나를 숫자 두 개로 두었으므로 그림에 보이는 자리와 화살표가 모델 그 자체다.
  손실은 max(0, 여유 + d(앞+관계, 뒤) − d(틀린 앞+관계, 틀린 뒤)), d 는 두 점 사이의 거리.
  점들이 한없이 퍼지지 않게 그림의 네모 안에 가둔다.
*/
import { rng, type Rng } from '#kit/rng.ts';

/** 나라, 수도, 그 나라와 그 도시에서 가장 많이 쓰는 말 */
export const LANDS = [
	['한국', '서울', '한국어'], ['일본', '도쿄', '일본어'], ['중국', '베이징', '중국어'], ['몽골', '울란바토르', '몽골어'], ['태국', '방콕', '태국어'], ['베트남', '하노이', '베트남어'],
	['러시아', '모스크바', '러시아어'], ['튀르키예', '앙카라', '튀르키예어'], ['그리스', '아테네', '그리스어'], ['이탈리아', '로마', '이탈리아어'], ['프랑스', '파리', '프랑스어'], ['독일', '베를린', '독일어'],
	['폴란드', '바르샤바', '폴란드어'], ['헝가리', '부다페스트', '헝가리어'], ['스웨덴', '스톡홀름', '스웨덴어'], ['핀란드', '헬싱키', '핀란드어']
] as const;
export type Land = (typeof LANDS)[number][0];
/** 수도 말고 더 가르칠 도시 */
export const TOWNS: Partial<Record<Land, readonly string[]>> = { 한국: ['부산', '대구', '인천'], 일본: ['오사카', '교토', '나고야'], 중국: ['상하이', '톈진', '시안'], 이탈리아: ['밀라노', '나폴리', '베네치아'], 프랑스: ['마르세유', '리옹', '니스'] };

export const RELATIONS = ['수도', '나라의 말', '도시의 말', '에 있는 도시'] as const;
export type Relation = (typeof RELATIONS)[number];
export type Kind = '나라' | '도시' | '말';
/** (앞, 관계, 뒤) */
export type Fact = readonly [head: string, relation: Relation, tail: string];

export const capital = (l: string): string => LANDS.find((d) => d[0] === l)![1];
/** 가르칠 수 있는 사실 모두 */
export function factsOf(towns: boolean): Fact[] {
	return [
		...LANDS.flatMap(([l, c, t]): Fact[] => [[l, '수도', c], [l, '나라의 말', t], [c, '도시의 말', t]]),
		...(towns ? LANDS.flatMap(([l, c, t]): Fact[] => (TOWNS[l] ? [[l, '에 있는 도시', c], ...TOWNS[l].flatMap((w): Fact[] => [[l, '에 있는 도시', w], [w, '도시의 말', t]])] : [])) : [])
	];
}
export const key = (f: Fact): string => f.join('|');

export const MARGIN = 0.4, FAKES = 12, LAP = 200, BOX = [1.3, 1] as const;
const RATE = 0.05, REST = 0.001;

export class TransE {
	readonly names: string[]; readonly kinds: Kind[];
	readonly index = new Map<string, number>();
	/** 점의 자리(두 칸씩)와 관계 화살표(두 칸씩) */
	P: Float64Array; R: Float64Array;
	readonly #facts: [number, number, number][]; readonly #known = new Set<number>(); readonly #r: Rng;
	/** 사실을 훑은 횟수 */ age = 0;
	constructor(seed: number, facts: readonly Fact[], towns = false) {
		const all: [string, Kind][] = [...LANDS.map((l): [string, Kind] => [l[0], '나라']), ...LANDS.map((l): [string, Kind] => [l[1], '도시']), ...LANDS.map((l): [string, Kind] => [l[2], '말']), ...(towns ? Object.values(TOWNS).flat().map((t): [string, Kind] => [t, '도시']) : [])];
		this.names = all.map((a) => a[0]); this.kinds = all.map((a) => a[1]); this.names.forEach((n, i) => this.index.set(n, i));
		const r = (this.#r = rng(700 + seed));
		this.P = Float64Array.from({ length: 2 * all.length }, (_, i) => r.range(-0.92, 0.92) * BOX[i % 2]);
		this.R = Float64Array.from({ length: 2 * RELATIONS.length }, () => r.range(-0.5, 0.5));
		this.#facts = facts.map(([h, k, t]) => [this.index.get(h)!, RELATIONS.indexOf(k), this.index.get(t)!]);
		for (const f of this.#facts) this.#known.add(this.#code(...f));
	}
	#code(h: number, k: number, t: number) { return (h * 100 + k) * 100 + t; }
	/** 앞 + 관계 에서 뒤까지의 거리 */
	far(h: number, k: number, t: number): number { return Math.hypot(this.P[2 * h] + this.R[2 * k] - this.P[2 * t], this.P[2 * h + 1] + this.R[2 * k + 1] - this.P[2 * t + 1]); }
	/** 맞는 사실 (h, k, t) 와 틀린 사실 (h2, k, t2) 로 한 걸음 배운다. 옮기기 전의 손실을 돌려준다 */
	learn(h: number, k: number, t: number, h2: number, t2: number, rate: number): number {
		const { P, R } = this, a = this.far(h, k, t), b = this.far(h2, k, t2), loss = MARGIN + a - b; if (loss <= 0) return 0;
		for (let d = 0; d < 2; d++) {
			const ga = (P[2 * h + d] + R[2 * k + d] - P[2 * t + d]) / Math.max(a, 0.02), gb = (P[2 * h2 + d] + R[2 * k + d] - P[2 * t2 + d]) / Math.max(b, 0.02);
			this.#tmp[d] = ga; this.#tmp[2 + d] = gb;
		}
		for (let d = 0; d < 2; d++) { const ga = this.#tmp[d] * rate, gb = this.#tmp[2 + d] * rate; P[2 * h + d] -= ga; P[2 * t + d] += ga; P[2 * h2 + d] += gb; P[2 * t2 + d] -= gb; R[2 * k + d] -= ga - gb; }
		for (const e of [h, t, h2, t2]) for (let d = 0; d < 2; d++) P[2 * e + d] = Math.max(-BOX[d], Math.min(BOX[d], P[2 * e + d]));
		return loss;
	}
	readonly #tmp = new Float64Array(4);
	/** 사실을 모두 한 번씩 훑는다. 사실마다 앞이나 뒤를 아무거나로 바꾼 틀린 사실 열두 개와 견준다 */
	epoch(): number {
		const n = this.names.length, r = this.#r, rate = Math.max(REST, RATE * (1 - this.age / LAP)); let loss = 0;
		for (const [h, k, t] of r.shuffle(this.#facts)) for (let i = 0; i < FAKES; i++) {
			let h2 = h, t2 = t;
			do { if (r.next() < 0.5) { h2 = r.int(n); t2 = t; } else { h2 = h; t2 = r.int(n); } } while (this.#known.has(this.#code(h2, k, t2)));
			loss += this.learn(h, k, t, h2, t2, rate);
		}
		this.age++; return loss / this.#facts.length / FAKES;
	}
	train(epochs = LAP): this { for (let i = 0; i < epochs; i++) this.epoch(); return this; }
	look(): Look { return new Look(this); }
}

/** 어느 순간의 점과 화살표 */
export class Look {
	readonly names: readonly string[]; readonly kinds: readonly Kind[]; readonly P: Float64Array; readonly R: Float64Array; readonly age: number;
	readonly #index: ReadonlyMap<string, number>;
	constructor(m: TransE) { this.names = m.names; this.kinds = m.kinds; this.#index = m.index; this.P = Float64Array.from(m.P); this.R = Float64Array.from(m.R); this.age = m.age; }
	has(name: string): boolean { return this.#index.has(name); }
	at(name: string): [number, number] { const i = this.#index.get(name)! * 2; return [this.P[i], this.P[i + 1]]; }
	arrow(r: Relation): [number, number] { const i = RELATIONS.indexOf(r) * 2; return [this.R[i], this.R[i + 1]]; }
	/** 화살표의 끝 */
	tip(head: string, r: Relation = '수도'): [number, number] { const [x, y] = this.at(head), [a, b] = this.arrow(r); return [x + a, y + b]; }
	/** 자리에서 가까운 점부터. 자기 자신은 뺀다 */
	near(q: readonly [number, number], except = '', kind?: Kind): { name: string; far: number }[] {
		return this.names.flatMap((name, i) => (name === except || (kind && this.kinds[i] !== kind) ? [] : [{ name, far: Math.hypot(this.P[2 * i] - q[0], this.P[2 * i + 1] - q[1]) }])).sort((a, b) => a.far - b.far);
	}
	answer(land: string): { name: string; far: number } { return this.near(this.tip(land), land)[0]; }
	/** 화살표 끝에서 진짜 수도까지의 거리 */
	miss(land: string): number { const [x, y] = this.tip(land), [a, b] = this.at(capital(land)); return Math.hypot(x - a, y - b); }
	/** 도시들 사이의 평균 거리 */
	apart(names: readonly string[]): number { let s = 0, c = 0; for (let i = 0; i < names.length; i++) for (let j = 0; j < i; j++) { const a = this.at(names[i]), b = this.at(names[j]); s += Math.hypot(a[0] - b[0], a[1] - b[1]); c++; } return s / (c || 1); }
}
