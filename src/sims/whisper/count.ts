/* 잡음을 키우면 두 방법이 어떤 글을 쓰는지 센다. tools/train/whisper_rates.mts 와 시험이 부른다 (화면에서는 쓰지 않는다) */
import { addHiss, CLIPS, load, WORDS } from '../../worlds/sound/audio.ts';
import { loadCtc, loadSeq, TOKENS } from '../../worlds/sound/model.ts';
import { END, judge, KINDS, read, write } from './algo.ts';

/** 잡음의 크기. 말소리의 몇 배 */
export const LOUD = Array.from({ length: 13 }, (_, i) => i / 4);
/** 넷씩 묶은 수는 [맞음, 다른 낱말, 깨진 글, 글자 없음] */
export interface Rates {
	/** 잡음 단계마다 받아쓴 횟수 */
	runs: number[];
	/** [잡음 단계][넷] */
	seq: number[][]; ko: number[][]; ctc: number[][];
	/** 다른 낱말을 썼을 때 첫 글자에 준 확률의 평균과 그 뒤 글자들의 평균 */
	first: number; rest: number;
	/** 첫 글자를 다른 낱말의 첫 글자로 바꾸어 놓았을 때, 배운 낱말을 끝까지 쓴 비율 [잡음 단계] */
	pull: number[];
	/** 사람마다 [받아쓴 횟수, 이 모델이 맞힌 수, CTC 가 맞힌 수] */
	people: number[][];
	/** 씨앗마다 잡음 단계를 모두 더한 [이 모델 넷, CTC 넷] */
	bySeed: Record<string, [number[], number[]]>;
}
const four = () => KINDS.map(() => 0), first = [...new Set(WORDS.map((w) => w[0]))].map((c) => TOKENS.indexOf(c));
/** pullSeeds 는 첫 글자를 바꾸어 보는 실험에만 쓸 씨앗. 오래 걸려서 따로 적게 준다 */
export async function count(seeds: readonly number[], pullSeeds: readonly number[] = []): Promise<Rates> {
	const seq = await loadSeq(), ctc = await loadCtc();
	const r: Rates = { runs: LOUD.map(() => 0), seq: LOUD.map(four), ko: LOUD.map(four), ctc: LOUD.map(four), first: 0, rest: 0, pull: LOUD.map(() => 0), people: [1, 2, 3].map(() => [0, 0, 0]), bySeed: Object.fromEntries(seeds.map((s) => [s, [four(), four()]])) };
	let words = 0, later = 0;
	const tried = LOUD.map(() => 0);
	for (const [i, loud] of LOUD.entries()) for (const c of CLIPS) {
		/* 잡음이 없으면 씨앗이 달라도 같은 소리다 */
		for (const seed of loud ? seeds : seeds.slice(0, 1)) {
			const x = addHiss(load(c.name), loud, seed), m = seq.encode(x), a = write(seq, m, '받아쓰기'), k = KINDS.indexOf(judge(read(a), c.word)), z = KINDS.indexOf(judge(ctc.run(x).text, c.word));
			r.runs[i]++; r.seq[i][k]++; r.ctc[i][z]++; r.ko[i][KINDS.indexOf(judge(read(write(seq, m, '한국어로')), c.word, '한국어로'))]++;
			if (loud) { const p = r.people[c.speaker - 1]; p[0]++; if (!k) p[1]++; if (!z) p[2]++; r.bySeed[seed][0][k]++; r.bySeed[seed][1][z]++; }
			if (KINDS[k] === 'word') { r.first += a[0].p; words++; for (const q of a.slice(1)) if (q.id !== END) { r.rest += q.p; later++; } }
		}
		for (const seed of loud ? pullSeeds : pullSeeds.slice(0, 1)) {
			const m = seq.encode(addHiss(load(c.name), loud, seed));
			for (const id of first) if (TOKENS[id] !== c.word[0]) { tried[i]++; if ((WORDS as readonly string[]).includes(read(write(seq, m, '받아쓰기', [id])))) r.pull[i]++; }
		}
	}
	const round = (v: number) => Math.round(v * 1e4) / 1e4;
	r.first = round(r.first / Math.max(1, words)); r.rest = round(r.rest / Math.max(1, later)); r.pull = r.pull.map((v, i) => round(v / Math.max(1, tried[i])));
	return r;
}
