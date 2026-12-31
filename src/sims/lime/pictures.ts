/* 화면에서 고르는 그림 세 장. 잔디밭의 강아지 한 장에서 땅만 바꾸거나 강아지만 뺀다. 나머지는 화소 잡음까지 같다 */
import { buildScene, removeItem, type Scene, type SceneSpec } from '../../worlds/scene/scene.ts';

export type Pic = 'lawn' | 'sand' | 'empty';
export const PICTURES: readonly { key: Pic; name: string; dog: boolean }[] = [
	{ key: 'lawn', name: '잔디밭의 강아지', dog: true },
	{ key: 'sand', name: '모래밭의 강아지', dog: true },
	{ key: 'empty', name: '빈 잔디밭', dog: false }
];
const BASE: SceneSpec = {
	seed: 58, bg: { horizon: 41.95, ground: 1, look: 632639 }, noise: 0.016,
	items: [
		{ cls: 'tree', x: 87.07, y: 76.45, z: 76.45, size: 78.6, look: 744542 },
		{ cls: 'person', x: 65.95, y: 70.42, z: 70.42, size: 35.42, look: 244838, poseName: 'cheer', pose: { yaw: 6, lean: -5.78, tilt: 1.79, armL: [17.24, 127.27, -3.97, 161.61], armR: [1.28, 138.01, -7.14, 171.43], legL: [4.48, 9.08, -6.12, 0], legR: [0.22, 6.71, -14.66, 8.05], spin: -5.35, lift: 0 } },
		{ cls: 'dog', x: 27.43, y: 84.59, z: 84.59, size: 24.85, look: 167332, kind: 0, face: 1 }
	]
};
export const spec = (p: Pic): SceneSpec => (p === 'empty' ? removeItem(BASE, 2) : { ...BASE, bg: { ...BASE.bg, ground: p === 'sand' ? 0 : 1 } });
const made = new Map<Pic, Scene>();
/** 그림을 만든다. 한 번 만든 것은 다시 쓴다 */
export function scene(p: Pic): Scene { let s = made.get(p); if (!s) made.set(p, (s = buildScene(spec(p)))); return s; }
