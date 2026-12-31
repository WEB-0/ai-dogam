/* 미리 학습해 둔 덩어리 여덟 벌: 사진 32장과 4장으로, 덩어리 10, 100, 1,000, 4,000개씩. tools/train/space_splat.mjs 가 만든다 */
import packs from './blobs.json' with { type: 'json' };
import type { Packed } from '#kit/nn.ts';
import { read, type Count, type Films } from './algo.ts';
import type { Blobs } from './splat.ts';

const opened = new Map<string, Blobs>();
export function blobs(films: Films, n: Count): Blobs {
	const key = `${films}-${n}`;
	let b = opened.get(key);
	if (!b) opened.set(key, (b = read((packs as unknown as Record<string, Packed>)[key])));
	return b;
}
