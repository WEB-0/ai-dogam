/*
  사진 수마다 따로 배운 신경망 다섯 개로 같은 모형을 그리고, 실제 모습과 얼마나 다른지 잰다.
  신경망에게 자리마다 묻는 일은 worlds/space/net.ts, 물은 것을 표에 적고 빛줄기를 보내 그리는 일은 worlds/space/volume.ts 에 있다.
*/
import weights from '../../worlds/space/nets.json' with { type: 'json' };
import type { Packed } from '#kit/nn.ts';
import { orbit, type Pose } from '../../worlds/space/camera.ts';
import { differ } from '../../worlds/space/compare.ts';
import { open, type Net } from '../../worlds/space/net.ts';
import { photo } from '../../worlds/space/scene.ts';
import { bake, march, type Volume } from '../../worlds/space/volume.ts';

export const KINDS = [2, 4, 8, 32, 'front'] as const;
export type Kind = (typeof KINDS)[number];
export const title = (k: Kind) => (k === 'front' ? '앞쪽 16장' : `${k}장`);

const packs = weights as unknown as Record<string, Packed>, opened = new Map<Kind, Net>();
/** 사진 k 장으로 배운 신경망 */
export function net(k: Kind): Net { let n = opened.get(k); if (!n) opened.set(k, (n = open(packs[k]))); return n; }

export type Books = Partial<Record<Kind, Volume>>;
/** 다섯 신경망의 표를 조금씩 적는 일. 먼저 다섯 개를 모두 거칠게 적고, 그다음 first() 가 가리키는 것부터 곱게 적는다. 표가 하나 나올 때마다 [무엇, 표], 그 밖에는 null 을 내놓는다 */
export function* books(first: () => Kind): Generator<[Kind, Volume] | null> {
	const jobs = KINDS.map((k) => ({ k, job: bake(net(k)), level: 0, done: false }));
	while (jobs.some((j) => !j.done)) {
		const left = jobs.filter((j) => !j.done), low = Math.min(...left.map((j) => j.level)), now = first();
		const j = low === 0 ? (left.find((q) => q.k === now && !q.level) ?? left.find((q) => !q.level)!) : (left.find((q) => q.k === now) ?? left[0]);
		const r = j.job.next();
		if (r.value) { j.level++; yield [j.k, r.value]; } else yield null;
		if (r.done) j.done = true;
	}
}

export interface Shot { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number }
export function draw(v: Volume, p: Pose, w: number, h: number, pace = 0.75): Shot {
	const data = new Uint8ClampedArray(w * h * 4);
	march(v, orbit(p), w, h, data, 0, h, pace);
	return { data, w, h };
}

/** 멈춰 있을 때 화면에 적는 %는 언제나 이 크기의 그림으로 잰다. 배울 때 쓴 사진과 같은 크기다 */
export const MW = 100, MH = 80;
/** 작은 그림의 [가로, 세로, 실제 모습을 찍을 때 화소 하나를 가로세로 몇 번 나누는가]. 도는 동안에는 크기만 반으로 줄인다. 나누는 수까지 1로 줄이면 물건의 가장자리가 거칠어져, 같은 자리의 %가 멈춘 뒤보다 11%p까지 크게 나온다 */
export const STILL: [number, number, number] = [MW, MH, 2], SPIN: [number, number, number] = [MW / 2, MH / 2, 2];
/** 한 바퀴를 7.5°씩 돌며 잰다 */
export const TURN = Array.from({ length: 49 }, (_, i) => i * 7.5);
/** 높이 el 에서 한 바퀴 돌며, 실제와 색이 뚜렷이 다른 화소의 비율을 잰다. 방향 하나를 다 잴 때마다 지금까지 잰 것을 내놓고, 그 사이에는 null 을 내놓는다 */
export function* sweep(b: Required<Books>, el: number): Generator<Record<Kind, number[]> | null> {
	const out = Object.fromEntries(KINDS.map((k) => [k, []])) as unknown as Record<Kind, number[]>;
	for (const az of TURN.slice(0, -1)) {
		const p = { az, el }, real = photo(p, MW, MH, 2).data;
		yield null;
		for (const k of KINDS) { out[k].push(differ(draw(b[k], p, MW, MH).data, real).share); yield null; }
		yield { ...out };
	}
	for (const k of KINDS) out[k].push(out[k][0]);
	yield { ...out };
}
