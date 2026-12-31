/*
  곁에 둔 안내문 수를 바꿔 가며 물음 50개를 모두 묻고 맞힌 수를 센다. RAG 쪽의 둘째 그래프와 ‘여기까지만 된다’에 쓰는 src/sims/rag/hits.json 을 만든다.
    found  k장을 두었을 때 답이 적힌 안내문이 곁에 있는 물음. ‘미술관과 같습니다’처럼 미루기만 한 것은 답이 적힌 것으로 치지 않는다
    right  k장을 두었을 때 맞힌 물음
    cited  답이 적힌 안내문을 빼고 그다음으로 가까운 3장을 두었을 때, 그 가운데 하나를 출처로 단 물음
  화면에서 도는 것과 같은 코드(찾기, 작은 언어모델)를 그대로 부른다.

    node --experimental-transform-types tools/train/lookup_hits.mts [보기 글 찍기: show]
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const V = await import('../../src/worlds/lookup/village.ts'), { reply, right } = await import('../../src/worlds/lookup/reader.ts');
const asks = V.asks(), near = V.shelf(), show = process.argv[2] === 'show', out = { found: [] as number[], right: [] as number[], cited: 0 };
const put = (is: number[]) => is.map((i) => ({ n: V.NOTES[i].n, text: V.NOTES[i].text }));
for (let k = 0; k <= 8; k++) {
	let found = 0, ok = 0;
	const bad: string[] = [];
	for (const a of asks) {
		const top = near.rank(a.text).slice(0, k).map((m) => m.i), r = reply(a.text, put(top)), good = right(r.says, a.what, V.truth(a.place, a.what)!);
		if (top.includes(V.holder(a.place, a.what))) found++;
		if (good) ok++; else bad.push(`${a.text} → ${r.says} ${r.source ?? ''}`);
	}
	out.found.push(found); out.right.push(ok);
	console.log(k, '장: 안내문이 든 물음', found, '맞힌 물음', ok, show ? '\n   ' + bad.join('\n   ') : '');
}
for (const a of asks) if (reply(a.text, put(near.rank(a.text).map((m) => m.i).filter((i) => i !== V.holder(a.place, a.what)).slice(0, 3))).source !== null) out.cited++;
console.log('답이 적힌 안내문을 빼도 출처를 단 물음', out.cited);
fs.writeFileSync(new URL('../../src/sims/rag/hits.json', import.meta.url), JSON.stringify(out) + '\n');
