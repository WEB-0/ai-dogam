/* 칸마다 1등만 고른 글과 점수가 가장 큰 글이 얼마나 맞는지 센다. tools/train/ctc_rates.mts 와 시험이 부른다 (화면에서는 쓰지 않는다) */
import { CLIPS, load, type ClipName } from '../../worlds/sound/audio.ts';
import { loadCtc } from '../../worlds/sound/model.ts';
import { cut, leaders, T } from './algo.ts';

export const LOUD = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
/** runs 받아쓴 횟수, each 칸마다 1등만 골라 맞힌 수, sum 모두 더해 맞힌 수, only 더해야만 맞은 수, worse 더해서 도리어 틀린 수. bySeed 는 씨앗마다의 [each, sum] */
export interface Rates { runs: number; each: number; sum: number; only: number; worse: number; bySeed: Record<string, [number, number]> }
export async function count(seeds: readonly number[]): Promise<Rates> {
	const model = await loadCtc(), r: Rates = { runs: 0, each: 0, sum: 0, only: 0, worse: 0, bySeed: {} };
	/* 잡음이 없을 때 적은 글자들이 18칸의 한가운데 오게 자른다 */
	const from = (name: ClipName) => { const p = model.run(load(name)).path, a = p.findIndex((k) => k), b = p.findLastIndex((k) => k); return Math.max(0, Math.min(50 - T, a - Math.floor((T - (b - a + 1)) / 2))); };
	const at = CLIPS.map((c) => ({ clip: c.name, word: c.word, from: from(c.name) }));
	for (const seed of seeds) {
		const q: [number, number] = (r.bySeed[seed] = [0, 0]);
		for (const c of at) for (const times of LOUD) {
			const h = model.run(cut({ ...c, seed }, times).ear), a = h.text === c.word, b = leaders(h.probs, 1)[0].text === c.word;
			r.runs++; if (a) { r.each++; q[0]++; } if (b) { r.sum++; q[1]++; } if (b && !a) r.only++; if (a && !b) r.worse++;
		}
	}
	return r;
}
