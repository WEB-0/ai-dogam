/* 같은 설정으로 저마다 배우는 수레 여러 대. 운에 따라 얼마나 달라지는지 보일 때 쓴다. 수레마다 판마다의 곡선만 적어 두므로 가볍다(20대를 400판 가르쳐 0.3 MB).

   const crew = new Crew(20, 400, (i) => new Reinforce(i + 1, 0.03));   배우는 쪽은 go(), out, curve, doubt 를 갖춘 것이면 된다
   crew.work(ms, 100)                 모두 100판까지, 길어도 ms 동안 배운다. crew.ready 는 모두가 마친 판 수. Lesson 에 그대로 넘겨도 된다
   crew.outs                          수레마다, 판마다 버틴 시간 → <Rounds lines={[{ …, crowd: crew.outs }]} /> 로 겹쳐 그린다
   crew.look(100)                     100판을 마친 때의 모습들 → <Carts items={…} />

   스무 대를 화면에서 가르치면 느린 휴대전화에서 몇 초에서 몇십 초가 걸린다. 처음 설정의 기록은 미리 구해 싣고(pack), 화면에서는 풀어 쓴다: band(기록, 20) 은 Crew 처럼 outs, ready, work 를 갖는다 */
import type { Curve } from './curve.ts';
import { KNOTS } from './curve.ts';
import { DT } from './physics.ts';

export interface Learner { go(): boolean; readonly out: readonly number[]; readonly curve: Curve; /** 방금 판에서 걸음마다 반대쪽을 해 볼 확률(둘 가운데 작은 확률)의 평균 */ readonly doubt: number }
/** up 세움: 최근 열 판을 평균 5초 넘게 버틴다. stuck 굳음: 1초도 못 버티는데 반대쪽을 해 볼 확률이 평균 10%도 안 된다. going 그 밖 */
export type Fate = 'up' | 'stuck' | 'going';
export const fate = (time: number, doubt: number): Fate => (time >= 5 ? 'up' : time < 1 && doubt < 0.1 ? 'stuck' : 'going');
/** 수레 한 대의 모습: 곡선, 최근 열 판에서 버틴 시간의 평균(초), 반대쪽을 해 볼 확률의 평균 */
export interface Look { h: ArrayLike<number>; time: number; doubt: number; fate: Fate }

const K = KNOTS.length;
export class Crew {
	readonly size: number; readonly total: number;
	ready = 0;
	#team: Learner[]; #at = 0;
	/** 수레마다, 판마다 [θ 일곱, 버틴 시간, 반대쪽을 해 볼 확률] */
	#log: Float32Array | null = null;
	constructor(size: number, total: number, make: (i: number) => Learner) { this.size = size; this.total = total; this.#team = Array.from({ length: size }, (_, i) => make(i)); }
	get outs(): readonly (readonly number[])[] { return this.#team.map((c) => c.out); }
	#write(i: number, n: number) { const c = this.#team[i], k = (i * (this.total + 1) + n) * (K + 2); this.#log!.set(c.curve.h, k); this.#log![k + K] = n ? c.out[n - 1] : 0; this.#log![k + K + 1] = c.doubt; }
	work(ms: number, until = this.total) {
		const end = performance.now() + ms, most = Math.min(until, this.total);
		if (!this.#log && most > 0) { this.#log = new Float32Array(this.size * (this.total + 1) * (K + 2)); for (let i = 0; i < this.size; i++) this.#write(i, 0); }
		while (this.ready < most) {
			while (!this.#team[this.#at].go());
			this.#write(this.#at, this.ready + 1);
			if (++this.#at === this.size) { this.#at = 0; this.ready++; }
			if (performance.now() > end) break;
		}
	}
	look(n: number, w = 10): Look[] {
		return this.#team.map((c, i) => {
			const log = this.#log, k = (i * (this.total + 1) + n) * (K + 2);
			if (!log) return { h: Float32Array.from(c.curve.h), time: 0, doubt: c.doubt, fate: 'going' };
			let t = 0, d = 0; const m = Math.min(n, w);
			for (let j = 0; j < m; j++) { t += log[k + K - j * (K + 2)]; d += log[k + K + 1 - j * (K + 2)]; }
			const time = m ? t / m : 0, doubt = m ? d / m : 0.5;
			return { h: log.subarray(k, k + K), time, doubt, fate: m ? fate(time, doubt) : 'going' };
		});
	}
}

/* 한 판에 버틴 걸음 수(500까지)를 64진수 두 글자로 적는다 */
const DIGIT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const pack = (outs: readonly (readonly number[])[], total: number) => outs.flatMap((o) => o.slice(0, total).map((t) => { const k = Math.round(t / DT); return DIGIT[k >> 6] + DIGIT[k & 63]; })).join('');
/** 수레 size 대의 기록을 푼다: 수레마다, 판마다 버틴 시간(초) */
export function unpack(s: string, size: number): number[][] {
	const total = s.length / 2 / size;
	return Array.from({ length: size }, (_, i) => Array.from({ length: total }, (_, n) => { const k = 2 * (i * total + n); return (DIGIT.indexOf(s[k]) * 64 + DIGIT.indexOf(s[k + 1])) * DT; }));
}
/** 배우는 과정(Lesson)에 넘길 수 있는 수레 여러 대. 미리 구한 기록이면 벌써 끝까지 배운 것과 같다 */
export type Band = Pick<Crew, 'ready' | 'outs' | 'work'>;
export const band = (s: string, size: number): Band => { const outs = unpack(s, size); return { ready: outs[0].length, outs, work() {} }; };
