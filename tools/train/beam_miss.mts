/*
  빔 서치 쪽의 그래프: 후보를 몇 개 들고 가야 전체 1등 문장을 놓치지 않는지 센다. 화면에서 도는 것과 같은 코드와 모델을 그대로 부른다.
  앞말은 이야기 200편의 문장마다 앞에서 0–2어절까지를 남긴 것이다. 모델이 한 번에 보는 64조각을 넘지 않게 46조각까지만 쓴다.
  찍힌 [후보 수, 놓친 비율(%)] 을 src/sims/beam-search/first.ts 의 MISS 에 옮긴다. 1분쯤 걸린다.

    node --experimental-transform-types tools/train/beam_miss.mts
*/
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { const r = next(s, c); if (r.url.endsWith('.json')) r.importAttributes = { type: 'json' }; return r; } });
const { EOS, begin, loadGpt, piece } = await import('../../src/worlds/story/model.ts'), { STORIES } = await import('../../src/worlds/story/corpus.ts');
const { Pen } = await import('../../src/worlds/nextword/pen.ts'), { beam, best } = await import('../../src/sims/beam-search/algo.ts');
type Next = import('../../src/sims/beam-search/algo.ts').Next;

const pen = new Pen(await loadGpt()), stop = (id: number) => id === EOS || piece(id) === '.', WIDTHS = [1, 2, 3, 4, 5, 6, 8, 10], miss = WIDTHS.map(() => 0);
const all = [...new Set(STORIES.flatMap((s) => { const q = s.text.split(/(?<=\.) /); return q.flatMap((x, i) => x.split(' ').slice(0, 3).map((_, k, w) => [...q.slice(0, i), ...w.slice(0, k)].join(' '))); }))].filter((c) => begin(c).length <= 46);
for (const c of all) {
	const head = begin(c), memo = new Map<string, ReturnType<Next>>();
	const next: Next = (ids) => { const k = ids.join(); let v = memo.get(k); if (!v) memo.set(k, (v = pen.next([...head, ...ids]).map((p, id) => [id, p] as const).sort((a, b) => b[1] - a[1]))); return v; };
	const top = best(next, stop).ids.join();
	WIDTHS.forEach((w, i) => { if (beam(next, stop, w).at(-1)!.keep[0].ids.join() !== top) miss[i]++; });
}
console.log(all.length, JSON.stringify(WIDTHS.map((w, i) => [w, +((miss[i] / all.length) * 100).toFixed(2)])));
