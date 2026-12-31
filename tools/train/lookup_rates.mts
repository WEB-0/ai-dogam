/*
  도구를 하나씩 끄고 물음 70개를 풀게 해 맞힌 비율을 센다. 에이전트 쪽의 표에 쓰는 src/sims/react/rates.json 을 만든다.
  open 은 도구를 모두 켜고 ‘5월 며칠에 어디는 문을 여나요?’를 모든 곳과 날(4–31일)로 물은 수와 틀린 수다. 문을 여는 날이 훨씬 많아 짐작으로도 거의 맞으므로 표에는 넣지 않는다.
  화면에서 도는 것과 같은 코드(고리, 도구, 작은 언어모델)를 그대로 부른다.

    node --experimental-transform-types tools/train/lookup_rates.mts [틀린 답 찍기: show]
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const { Agent, SPOTS, TOOLS, judge, real, wording } = await import('../../src/sims/react/algo.ts');
type Ask = import('../../src/sims/react/algo.ts').Ask;
const cols: { name: string; asks: [Ask, number][] }[] = [
	{ name: '어른 요금', asks: SPOTS.price.map((place): [Ask, number] => [{ kind: 'price', place }, 3]).filter(([q]) => real(q) !== null) },
	{ name: '모두 얼마', asks: SPOTS.total.flatMap((place) => [[2, 3], [1, 2], [4, 1], [3, 5]].map(([a, b]): [Ask, number] => [{ kind: 'total', place, a, b }, 3])).filter(([q]) => real(q) !== null) },
	{ name: '돌려줄 날', asks: SPOTS.due.flatMap((place) => Array.from({ length: 10 }, (_, i): [Ask, number] => [{ kind: 'due', place }, 1 + 3 * i])) }
];
const rows = [{ name: '모두 켬', off: '' }, ...TOOLS.map((t) => ({ name: `${t} 끔`, off: t as string })), { name: '모두 끔', off: '찾기 계산기 달력' }], data: number[][] = [];
for (const r of rows) {
	const line: number[] = [], bad: string[] = [];
	let odd = 0;
	for (const c of cols) {
		let ok = 0;
		for (const [q, today] of c.asks) { const a = new Agent(wording(q), TOOLS.filter((t) => !r.off.includes(t)), 5, {}, today).run(); if (judge(q, a.answer, today)) ok++; else bad.push(`${wording(q)} → ${a.answer} / ${real(q, today)}`); if (a.log.some((l) => l.kind === '결과' && l.tool === null)) odd++; }
		line.push(Math.round((100 * ok) / c.asks.length));
	}
	data.push(line); console.log(r.name, line.join(' '), odd ? `꺼 둔 도구를 부른 물음 ${odd}` : '', process.argv[2] === 'show' ? '\n   ' + bad.slice(0, 12).join('\n   ') : '');
}
const open = [0, 0];
for (const place of SPOTS.open) for (let d = 4; d <= 31; d++) { const q: Ask = { kind: 'open', place, d }; open[0]++; if (!judge(q, new Agent(wording(q), TOOLS, 5).run().answer)) open[1]++; }
console.log('그날 여는지', open);
fs.writeFileSync(new URL('../../src/sims/react/rates.json', import.meta.url), JSON.stringify({ rows: rows.map((r) => r.name), cols: cols.map((c) => c.name), counts: cols.map((c) => c.asks.length), data, open }) + '\n');
