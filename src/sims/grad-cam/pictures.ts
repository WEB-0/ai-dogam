/*
  화면에서 고르는 그림 세 장. 모두 직접 그린 운동장 그림이고, 모델은 이 그림들을 배운 적이 없다.
    basket  여섯 가지 가운데 가방만 없다. 모델은 농구공을 보고 가방도 있다고 답한다
    soccer  같은 그림에서 공만 축구공으로 바꾼다. 나머지는 화소 잡음까지 같다
    bag     가방이 정말 있다. ‘가방’ 지도는 가방보다 축구공을 더 짙게 칠하지만, 공을 가리거나 아예 빼도 답은 그대로이고 가방을 가리면 무너진다
  이런 일이 일어나는 그림을 골라 자리를 다듬은 것이다. 흔한 일인지는 rates.ts 에 따로 재어 두었다.
*/
import { buildScene, type Scene, type SceneSpec } from '../../worlds/scene/scene.ts';

export type Pic = 'basket' | 'soccer' | 'bag';
export const PICTURES: readonly { key: Pic; name: string; ball: string }[] = [
	{ key: 'basket', name: '농구공', ball: '농구공' },
	{ key: 'soccer', name: '축구공', ball: '축구공' },
	{ key: 'bag', name: '진짜 가방', ball: '축구공' }
];
const YARD: SceneSpec = {
	seed: 787, bg: { horizon: 36.56, ground: 0, look: 834397 }, noise: 0.02,
	items: [
		{ cls: 'goal', x: 31.05, y: 43.36, z: 43.36, size: 40, look: 656735 },
		{ cls: 'tree', x: 70.05, y: 44.72, z: 44.72, size: 42, look: 433162 },
		{ cls: 'person', x: 42.64, y: 63.79, z: 63.79, size: 27, look: 748977, poseName: 'throw', pose: { yaw: -65, lean: -0.48, tilt: -0.51, armL: [53.74, 11.65, 111.24, -6.62], armR: [-55.38, 86.75, -48, 143.72], legL: [34.38, 7.49, 14.82, 9.55], legR: [-20.24, -0.79, -37.52, 2.47], spin: 0.84, lift: 0 } },
		{ cls: 'dog', x: 79.92, y: 62, z: 62, size: 20.13, look: 55047, kind: 0, face: -1 },
		{ cls: 'ball', x: 18.11, y: 65.28, z: 71.42, size: 6.13, look: 136327, kind: 1, floor: 71.4 }
	]
};
const HELD: SceneSpec = {
	seed: 906080, bg: { horizon: 33.7, ground: 2, look: 283984 }, noise: 0.02,
	items: [
		{ cls: 'goal', x: 53.96, y: 46.25, z: 46.25, size: 46.22, look: 657784 },
		{ cls: 'tree', x: 92.38, y: 40.69, z: 40.69, size: 43.2, look: 373152 },
		{ cls: 'person', x: 69.8, y: 84.51, z: 84.51, size: 46.1, look: 173799, poseName: 'stand', pose: { yaw: -74, lean: 3.62, tilt: -5.29, armL: [5.73, -9, 28.13, 3.68], armR: [8.05, 2.51, 16.8, 2], legL: [0.28, 1.7, -6.33, 8.9], legR: [-13.3, 5.94, 10.21, 5.23], spin: -5.91, lift: 0 } },
		{ cls: 'person', x: 54.44, y: 92, z: 92, size: 56.92, look: 713546, poseName: 'stand', pose: { yaw: 10, lean: -5.39, tilt: 3.58, armL: [26, -0.46, 30.87, -2.97], armR: [6, 14.12, 20.32, 4.38], legL: [0.76, 4.91, -9.06, 6.84], legR: [4.9, -3, 6.27, 1.34], spin: -1.95, lift: 0 } },
		{ cls: 'bag', x: 62.39, y: 80.31, z: 92.01, size: 16.6, look: 219230, kind: 1, rot: -0.03, on: 3 },
		{ cls: 'dog', x: 12.63, y: 69.09, z: 77.09, size: 24, look: 408901, kind: 2, face: -1 },
		{ cls: 'ball', x: 32.65, y: 86.55, z: 91.75, size: 5.18, look: 953914, kind: 0, floor: 91.73 }
	]
};
export function spec(p: Pic): SceneSpec {
	if (p === 'bag') return HELD;
	return p === 'basket' ? YARD : { ...YARD, items: YARD.items.map((q) => (q.cls === 'ball' ? { ...q, kind: 0 } : q)) };
}
const made = new Map<Pic, Scene>();
/** 그림을 만든다. 한 번 만든 것은 다시 쓴다 */
export function scene(p: Pic): Scene { let s = made.get(p); if (!s) made.set(p, (s = buildScene(spec(p)))); return s; }
