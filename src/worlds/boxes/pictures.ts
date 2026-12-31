/*
  물체를 찾는 세 편(111 YOLO, 112 Faster R-CNN, 114 Mask R-CNN)이 함께 쓰는 그림. 같은 그림을 써야 세 방법의 답을 견줄 수 있다.
    open(FIRST)             처음 보이는 그림. 물체 6개. YOLO 는 문턱 50% 에서 하늘의 작은 공을 놓치고, 문턱을 낮추면 학교 창문을 공이라 한다
    open(CROWD)             앞뒤로 겹쳐 선 두 사람과 떨어져 선 강아지, 공. YOLO 는 겹친 상자를 지우다가 한 사람을 잃는다
    open(PAIR)              왼쪽 사람 앞에 공이 있어 둘의 한가운데가 한 칸에 놓인다. YOLO 는 공을 놓치고, 공을 옆으로 떼면 둘 다 찾는다
    open(pictureAt(n))      ‘다른 그림’ 단추. 0, 1, 2 … 를 넣으면 골라 둔 그림을 차례로 주고, 다 쓰면 시드로 새로 만든다
    carry(scene, i, dx, dy) i번 물체를 옮긴 새 설명서. 옮긴 것이 맨 앞에 온다. buildScene 에 넣으면 그림이 된다
  시드는 모두 100000 아래라 모델이 배우지 않은 그림이다.
*/
import { centerOf } from '../scene/geom.ts';
import { buildScene, makeScene, moveItem, type Scene, type SceneOpt, type SceneSpec } from '../scene/scene.ts';

export interface Picture { seed: number; opt?: SceneOpt; /** 물체 하나를 조금 옮긴다: [번호, 가로, 세로] */ move?: readonly [number, number, number] }
/** 앉은 강아지의 한가운데가 칸의 모서리에 걸려 있어, 칸 안쪽으로 조금 옮겨 둔다 */
export const FIRST: Picture = { seed: 1588, move: [3, 2.5, 4.5] };
export const CROWD: Picture = { seed: 207, opt: { crowd: true, people: 3, goals: 0, bags: 0, dogs: 1 } };
export const PAIR: Picture = { seed: 5034 };
/** 다 찾는 그림과 하나씩 놓치는 그림을 번갈아 둔다 */
export const PICTURES: readonly Picture[] = [FIRST, { seed: 3040 }, { seed: 3358 }, { seed: 3170 }, CROWD, { seed: 3002 }, PAIR, { seed: 3153 }, { seed: 3169 }, { seed: 3188 }];

export const open = (p: Picture): Scene => { const s = makeScene(p.seed, p.opt); return p.move ? buildScene(moveItem(s.spec, ...p.move)) : s; };
export function pictureAt(n: number): Picture {
	if (n < PICTURES.length) return PICTURES[n];
	/* 물체가 셋은 있는 그림이 나올 때까지 */
	let seed = 4000 + 7 * n;
	while (makeScene(seed).objects.length < 3) seed++;
	return { seed };
}

/** 물체의 한가운데가 그림 안(가장자리에서 2 넘게 안쪽)에 머무는 만큼만 옮긴다 */
export function carry(s: Scene, i: number, dx: number, dy: number): SceneSpec {
	const [x, y] = centerOf(s.objects[i].box), keep = (v: number) => Math.max(2, Math.min(94, v)), spec = moveItem(s.spec, i, keep(x + dx) - x, keep(y + dy) - y);
	const front = Math.max(...spec.items.map((it, k) => (k === i || it.on === i ? 0 : it.z))) + 1, up = Math.max(0, front - spec.items[i].z);
	return { ...spec, items: spec.items.map((it, k) => (k === i || it.on === i ? { ...it, z: it.z + up } : it)) };
}
