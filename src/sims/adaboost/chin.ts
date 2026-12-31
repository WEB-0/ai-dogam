/* 펭귄 342마리에서 턱끈펭귄만 가려내기. 가로 부리 길이, 세로 몸무게.
   턱끈은 “부리가 길고 가벼운” 오른쪽 아래 모서리에 모여 있어서 선 하나로는 가를 수 없다. */
import { PENGUINS } from '../../data/penguins.ts';
import { rng } from '../../kit/rng.ts';
import type { Data } from '../../worlds/trees/tree.ts';

export const BILL: [number, number] = [31, 61];
export const MASS: [number, number] = [2550, 6450];
/** x[0] 부리 길이 mm, x[1] 몸무게 g, y 1 턱끈 · 0 나머지 */
export const CHIN: Data = { x: [Float64Array.from(PENGUINS, (p) => p[1]), Float64Array.from(PENGUINS, (p) => p[4])], y: Uint8Array.from(PENGUINS, (p) => (p[0] === 1 ? 1 : 0)) };

/* 200마리로 배우고 142마리는 점수를 잴 때만 쓴다. 나누는 방법 200가지로 돌려 보고,
   선의 수에 따른 점수가 그 평균과 가장 비슷한 것을 골랐다 (tests/trees.test.ts) */
const order = rng(194).shuffle(PENGUINS.map((_, i) => i));
export const LEARN = order.slice(0, 200).sort((a, b) => a - b);
export const FRESH = order.slice(200).sort((a, b) => a - b);
