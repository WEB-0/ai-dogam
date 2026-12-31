/* 토픽 모델에 넣을 글 묶음. 이야기 200편 가운데 세 주제 60편을 골라 뒤섞고, 셀 낱말에 번호를 붙인다 */
import { rng } from '../../kit/rng.ts';
import { STORIES, type Topic } from '../../worlds/story/corpus.ts';
import { PASSAGES, type Word } from '../../worlds/counts/texts.ts';

/** 고른 주제. 쓰는 말이 서로 뚜렷이 다르다. 화면에는 다 돌린 뒤에만 보인다 */
export const PICK: readonly Topic[] = ['잃어버린 물건', '책', '꽃밭'];
/** 어느 이야기에나 나와서 세지 않는 말의 갈래 */
export const COMMON: readonly string[] = ['조사', '이름', '사람', '가리킴', '이음', '꾸밈', '때', '수'];
/** 글마다 묶음에, 묶음마다 낱말에 미리 넣어 두는 몫 */
export const PRIOR = { alpha: 1, beta: 0.2 };

export interface Item extends Word {
	/** 이 글에서 센 낱말 가운데 몇 번째인가. 세지 않은 말은 -1 */
	at: number;
}
export interface Pile {
	/** 글마다 낱말 번호들 */
	docs: number[][];
	/** 번호 → 낱말 이름 */
	names: string[];
	/** 글마다 본문. 세지 않는 말과 마침표도 들어 있다 */
	texts: Item[][];
	/** 센 낱말의 수 */
	size: number;
}
/** 글들(STORIES 의 번호)의 낱말에 번호를 붙인다. skip 에 든 갈래는 세지 않는다 */
export function gather(ids: readonly number[], skip: readonly string[]): Pile {
	const id = new Map<string, number>(), docs: number[][] = [];
	const texts = ids.map((i) => {
		const doc: number[] = []; docs.push(doc);
		return PASSAGES[i].map((w) => {
			if (w.mark || skip.includes(w.kind)) return { ...w, at: -1 };
			if (!id.has(w.key)) id.set(w.key, id.size);
			return { ...w, at: doc.push(id.get(w.key)!) - 1 };
		});
	});
	return { docs, names: [...id.keys()], texts, size: docs.reduce((s, d) => s + d.length, 0) };
}
/** 주제 차례로 놓여 있던 이야기를 뒤섞은 60편 (STORIES 의 번호) */
export const CHOSEN: readonly number[] = rng(86).shuffle(STORIES.map((_, i) => i).filter((i) => PICK.includes(STORIES[i].topic)));
/** 글마다 실제 주제 (PICK 의 번호) */
export const TRUTH: readonly number[] = CHOSEN.map((i) => PICK.indexOf(STORIES[i].topic));
