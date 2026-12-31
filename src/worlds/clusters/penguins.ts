/* 펭귄의 날개 길이와 부리 길이. 두 길이는 눈금이 달라서, 342마리 모두로 평균 0·표준편차 1 로 맞춘 뒤 거리를 잰다 (K-평균 편과 같다). */
import { PENGUINS } from '../../data/penguins.ts';
import { mean, std } from '../../kit/math.ts';
import { rng } from '../../kit/rng.ts';
export type Pt = readonly [number, number];

const wing = PENGUINS.map((p) => p[3]), bill = PENGUINS.map((p) => p[1]);
const mx = mean(wing), sx = std(wing), my = mean(bill), sy = std(bill);
export const toMm = (c: Pt): Pt => [c[0] * sx + mx, c[1] * sy + my];
export const fromMm = (x: number, y: number): Pt => [(x - mx) / sx, (y - my) / sy];
/** 눈금 하나(표준편차 1)가 몇 mm 인지 */
export const UNIT = { wing: sx, bill: sy };
/** 342마리의 자리 (눈금을 맞춘 값) */
export const PTS: Pt[] = PENGUINS.map((p) => [(p[3] - mx) / sx, (p[1] - my) / sy]);
export const WING: [number, number] = [169, 234], BILL: [number, number] = [30.5, 61];

/** 종마다 per 마리씩 뽑는다. 그림에서 겹쳐 보일 만큼 붙은 펭귄은 건너뛴다 */
export function sample(per: number, seed: number, apart = 0.17): number[] {
	const r = rng(seed), out: number[] = [];
	for (const s of [0, 1, 2]) {
		let c = 0;
		for (const i of r.shuffle(PENGUINS.map((_, k) => k).filter((k) => PENGUINS[k][0] === s))) {
			if (c === per) break;
			if (out.every((j) => Math.hypot(PTS[i][0] - PTS[j][0], PTS[i][1] - PTS[j][1]) >= apart)) { out.push(i); c++; }
		}
	}
	return out;
}
