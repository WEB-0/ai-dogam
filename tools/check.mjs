/* 타입 검사에서 내 파일의 문제만 골라 보여 준다.  node tools/check.mjs sims/k-means worlds/town …  (이름이 없으면 전부) */
import { spawnSync } from 'node:child_process';
const pick = process.argv.slice(2);
let text = '';
try { text = await (await fetch('http://127.0.0.1:5199/', { signal: AbortSignal.timeout(170000) })).text(); }
catch { const r = spawnSync('npx', ['svelte-check', '--tsconfig', './tsconfig.json', '--output', 'human'], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname }); text = r.stdout + r.stderr; }
/* Svelte 는 전역 함수 호출(Array.from 등)을 바뀌지 않는 값으로 본다. 그 안의 화살표 함수에서만 상태를 읽으면
   화면이 갱신되지 않는다. 템플릿에 바로 쓴 것을 찾아 script 의 $derived 로 옮기게 한다. */
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
function trap(file) {
	const src = fs.readFileSync(file, 'utf8'), blank = (m) => m.replace(/[^\n]/g, ' '), out = [];
	const body = src.replace(/<script[\s\S]*?<\/script>/g, blank).replace(/<style[\s\S]*?<\/style>/g, blank);
	for (const m of body.matchAll(/\{(?:#each |#if |const [\w\s:[\],{}]+= )?(Array\.from|Array\.of|Object\.\w+|Math\.\w+|JSON\.\w+|String|Number)\(/g)) {
		let i = m.index + m[0].length, d = 1; while (i < body.length && d) { if (body[i] === '(') d++; else if (body[i] === ')') d--; i++; }
		const args = body.slice(m.index + m[0].length, i - 1);
		if (!args.includes('=>') || !/^\s*(as |[,}])/.test(body.slice(i)) || !/^\s*(\.\.\.)?(Array\.from\()?\s*(\{\s*length:\s*\d+\s*\}|\[|\()/.test(args)) continue;
		out.push(`${file}:${body.slice(0, m.index).split('\n').length}\nError: 템플릿에 바로 쓴 ${m[1]}(… => …) 는 화면이 갱신되지 않는다. script 에서 $derived 로 만들어 넘긴다. (svelte)`);
	}
	return out;
}
const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.svelte')).map((f) => path.join(root, 'src', f));
text += '\n' + files.flatMap(trap).join('\n');
const blocks = text.split(/\n(?=\/)/).filter((b) => b.startsWith('/'));
const mine = blocks.filter((b) => !pick.length || pick.some((p) => b.split('\n')[0].includes(`/${p}`)));
console.log(mine.map((b) => b.replace(/\n=+\n[\s\S]*$/, '').trim()).join('\n\n') || '문제 없음');
console.log(`(고른 것 ${mine.length}건, 전체 ${blocks.length}건)`);
process.exit(mine.length ? 1 : 0);
