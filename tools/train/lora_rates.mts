/*
  좁은 표를 붙인 모델이 가르친 일을 얼마나 해내는지, 화면과 같은 코드로 이야기 1,000편씩 써 보고 센다. src/sims/lora/measured.ts 를 만든다.
  먼저 story_lora.py 를 learn, export 까지 돌린다. LORA_OUT 에 모든 가중치를 고친 모델(echo-all.json, zoo-all.json)과 judge.json 이 있어야 한다.

    LORA_OUT=폴더 node --experimental-transform-types tools/train/lora_rates.mts            # 재어서 measured.ts 를 쓴다
    node --experimental-transform-types tools/train/lora_rates.mts show 1 40                 # 씨앗 1–40 으로 쓴 글을 폭마다 찍어 본다
    node --experimental-transform-types tools/train/lora_rates.mts first 288                 # 처음 화면의 글(씨앗 288, 메아리, 폭 4칸)을 first.ts 에 적어 둔다
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const A = await import('../../src/sims/lora/algo.ts'), { Gpt, decode, loadGpt } = await import('../../src/worlds/story/model.ts'), { unpack } = await import('../../src/kit/nn.ts');
const gpt = await loadGpt(), strips = await A.loadStrips(), PAGES = 1000, JOBS = ['echo', 'zoo'] as const;
if (process.argv[2] === 'show') {
	const [a, b] = process.argv.slice(3).map(Number), made = (['echo', 'zoo'] as const).map((job) => A.RANKS.map((r) => A.attach(gpt, strips[job][r])));
	for (let s = a; s <= b; s++) {
		const base = A.write(gpt, s); console.log(`\n${s} 원래 (${base.length}) ${decode(base)}`);
		JOBS.forEach((job, j) => A.RANKS.forEach((r, i) => { const ids = A.write(made[j][i], s), t = A.tally(ids, job, base); console.log(`   ${job} ${String(r).padStart(2)} ${t.right}/${t.all} (${ids.length}) ${A.bits(ids, job, base).map((x) => (x.kind === 'plain' ? x.text : { right: `[${x.text}]`, wrong: `<${x.text}>`, none: '<없음>' }[x.kind])).join('')}`); }));
	}
} else if (process.argv[2] === 'first') {
	const seed = Number(process.argv[3]);
	fs.writeFileSync(new URL('../../src/sims/lora/first.ts', import.meta.url), `/* 모델을 받기 전에 먼저 보여 줄 글. 씨앗 HOME 으로 원래 모델(old)과 폭 4칸짜리 메아리 표를 덧붙인 모델(now)이 쓴 조각 번호다. tools/train/lora_rates.mts first 가 적었고, tests/lora.test.ts 가 모델이 쓴 것과 같은지 견준다 */
export const HOME = ${seed};
export const FIRST: { old: readonly number[]; now: readonly number[] } = {
	old: ${JSON.stringify(A.write(gpt, seed)).replaceAll(',', ', ')},
	now: ${JSON.stringify(A.write(A.attach(gpt, strips.echo[4]), seed)).replaceAll(',', ', ')}
};
`);
} else {
	const dir = process.env.LORA_OUT ?? '.', judge = JSON.parse(fs.readFileSync(`${dir}/judge.json`, 'utf8'));
	const rate = (m: InstanceType<typeof Gpt>, job: (typeof JOBS)[number]) => { let a = 0, b = 0; for (let s = 1; s <= PAGES; s++) { const [p, q] = A.mark(A.write(m, 5000 + s), job); a += p; b += q; } return [a, b] as const; };
	const out = Object.fromEntries(JOBS.map((job) => {
		const all = new Gpt(unpack(JSON.parse(fs.readFileSync(`${dir}/${job}-all.json`, 'utf8'))), 4), rows = [[0, gpt], ...A.RANKS.map((r) => [r, A.attach(gpt, strips[job][r])] as const), ['all', all]] as const;
		return [job, Object.fromEntries(rows.map(([k, m]) => { const [a, b] = rate(m, job); console.log(job, k, a, b, (a / b).toFixed(4)); return [k, [a, b]]; }))];
	}));
	fs.writeFileSync(new URL('../../src/sims/lora/measured.ts', import.meta.url), `/* tools/train/lora_rates.mts 가 만든 파일. 모델마다 이야기 ${PAGES}편을 써 보고 셌다 */
export const PAGES = ${PAGES};
/** 붙인 표의 폭마다 [가르친 대로 한 것, 모두]. 0 은 아무것도 붙이지 않은 원래 모델, all 은 표를 붙이지 않고 가중치를 모두 고친 모델. echo 는 문장의 수, zoo 는 아이 이름이 하나도 없는 이야기의 수 */
export const COUNT = ${JSON.stringify(out)} as const;
/** 배우지 않은 이야기 1,000편에서 잰, 원래 이야기에 있던 조각 하나의 평균 손실. 새 일을 배우며 원래 솜씨가 얼마나 흐려졌는지 본다 */
export const SKILL = ${JSON.stringify(judge)} as const;
`);
}
process.exit(0);
