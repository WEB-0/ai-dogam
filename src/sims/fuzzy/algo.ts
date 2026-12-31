/* 온도 하나를 ‘서늘하다, 알맞다, 덥다’에 들어맞는 정도로 바꾸고, 규칙 세 개의 답을 그만큼씩 섞어 선풍기 세기를 정한다. */
import { clamp } from '../../kit/math.ts';
import { rng } from '../../kit/rng.ts';

/** 말이 바뀌는 온도. 딱 잘라 정하면 여기서 뛴다 */
export const LOW = 22, HIGH = 28;
/** 규칙이 시키는 세기(%). 서늘하면 끄고, 알맞으면 약하게, 더우면 세게 */
export const POWER = [0, 30, 100] as const;
export type Three = readonly [number, number, number];
export const ALL: readonly boolean[] = [true, true, true];

/** 온도 t 가 세 말에 들어맞는 정도(0–1). 폭 w 안에서 앞말이 줄어드는 만큼 뒷말이 는다. w 가 0이면 0 아니면 1 */
export function degrees(t: number, w: number): Three {
	const up = (edge: number) => (w > 0 ? clamp((t - edge) / w + 0.5, 0, 1) : t >= edge ? 1 : 0);
	const a = up(LOW), b = up(HIGH);
	return [1 - a, a - b, b];
}
/** 켜 둔 규칙의 답을 들어맞는 정도만큼씩 섞는다. 들어맞는 규칙이 하나도 없으면 null */
export function blend(mu: Three, on: readonly boolean[]): number | null {
	let top = 0, sum = 0;
	for (let i = 0; i < 3; i++) if (on[i]) { top += mu[i] * POWER[i]; sum += mu[i]; }
	return sum > 1e-9 ? top / sum : null;
}
export const soft = (t: number, w: number, on: readonly boolean[] = ALL) => blend(degrees(t, w), on);
/** 딱 잘라 정한 세기. 온도가 속한 규칙 하나만 따른다 */
export const hard = (t: number, on: readonly boolean[] = ALL) => blend(degrees(t, 0), on);

/** i번째 말의 곡선에서 높이 h 아래만 남긴 도형의 꼭짓점 [온도, 정도]. h=1 이면 곡선 그대로 */
export function shape(i: number, h: number, w: number, [lo, hi]: readonly [number, number]): [number, number][] {
	const at = (edge: number, v: number) => edge + (v - 0.5) * w; // 뒷말의 정도가 v 가 되는 온도
	if (i === 0) return [[lo, 0], [lo, h], [at(LOW, 1 - h), h], [at(LOW, 1), 0]];
	if (i === 1) return [[at(LOW, 0), 0], [at(LOW, h), h], [at(HIGH, 1 - h), h], [at(HIGH, 1), 0]];
	return [[at(HIGH, 0), 0], [at(HIGH, h), h], [hi, h], [hi, 0]];
}

/** 한 시간(60분) 동안 방 온도가 흔들리는 모양(도). 4–20분마다 오르내리는 물결을 겹쳤고 60분마다 되풀이된다 */
export function swayOf(seed: number): (minute: number) => number {
	const r = rng(seed);
	const wave = Array.from({ length: 13 }, (_, i) => ({ k: i + 3, a: r.normal(), b: r.normal() }));
	const size = 0.4 / Math.sqrt(wave.reduce((s, q) => s + (q.a * q.a + q.b * q.b) / 2, 0)); // 흔들림의 표준편차를 0.4도로
	return (m) => { let s = 0; for (const q of wave) { const p = (2 * Math.PI * q.k * m) / 60; s += q.a * Math.cos(p) + q.b * Math.sin(p); } return s * size; };
}
export const sway = swayOf(17);

/** 온도를 t 에 맞추고 upto 분 동안 두었을 때의 두 세기 */
export interface Hour { soft: [number, number][]; hard: [number, number][]; /** 딱 자른 쪽이 세기를 바꾼 횟수 */ flips: number; lo: number; hi: number; /** 6초 사이에 정도로 정한 쪽이 가장 크게 바뀐 폭 */ jump: number }
export function hour(t: number, w: number, on: readonly boolean[] = ALL, upto = 60, wave = sway): Hour {
	const out: Hour = { soft: [], hard: [], flips: 0, lo: Infinity, hi: -Infinity, jump: 0 };
	let was: number | null = null, old: number | null = null;
	for (let k = 0; k <= Math.round(upto * 10); k++) {
		const m = k / 10, now = t + wave(m), s = soft(now, w, on), h = hard(now, on);
		out.soft.push([m, s ?? NaN]); out.hard.push([m, h ?? NaN]);
		if (k && h !== was) out.flips++;
		if (s !== null) { out.lo = Math.min(out.lo, s); out.hi = Math.max(out.hi, s); if (old !== null) out.jump = Math.max(out.jump, Math.abs(s - old)); }
		was = h; old = s;
	}
	return out;
}
