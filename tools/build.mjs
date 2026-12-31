/* 배포할 사이트를 만든다.
   npm run build          → build/          웹 서버나 GitHub Pages 에 그대로 올리는 여러 쪽짜리 사이트
   npm run build:single   → build-single/   인터넷 없이 두 번 눌러 여는 HTML 파일 하나 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), single = process.argv.includes('--single'), out = single ? 'build-single' : 'build';
/* 파일 이름은 사이트 이름(src/data/site.ts)을 따른다 */
const FILE = fs.readFileSync(path.join(root, 'src/data/site.ts'), 'utf8').match(/NAME = '([^']+)'/)[1].replace(/\s+/g, '-') + '.html';
/* 한 파일짜리 판은 주소의 # 뒤로 쪽을 고른다. SvelteKit 은 이때 “쪽마다 미리 그리기” 설정을 받지 않으므로 그 줄만 뺀 복사본으로 만든다 */
const copy = path.join(root, 'src/.routes-single');
const clean = () => fs.rmSync(copy, { recursive: true, force: true });
if (single) {
	clean();
	fs.cpSync(path.join(root, 'src/routes'), copy, { recursive: true });
	for (const f of fs.readdirSync(copy, { recursive: true })) {
		if (!/\+(page|layout)\.ts$/.test(f)) continue;
		const p = path.join(copy, f);
		fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/^export const (prerender|trailingSlash|entries) = .*$/gm, ''));
	}
	process.on('exit', clean);
}
const run = (file, ...args) => {
	const r = spawnSync(process.execPath, [path.join(root, file), ...args], { cwd: root, stdio: 'inherit', env: { ...process.env, SINGLE: single ? '1' : '' } });
	if (r.status) process.exit(r.status);
};
run('tools/fonts.mjs');
run('node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn');
run('tools/fonts.mjs', out);
if (single) {
	const dir = path.join(root, out);
	let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
	for (const f of fs.readdirSync(path.join(dir, 'fonts'))) {
		const data = `url(data:font/woff2;base64,${fs.readFileSync(path.join(dir, 'fonts', f)).toString('base64')})`;
		html = html.replace(new RegExp(`url\\((\\\\?["'])?[^)"']*fonts/${f.replace('.', '\\.')}(\\\\?["'])?\\)`, 'g'), () => data);
	}
	for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true });
	fs.writeFileSync(path.join(dir, FILE), html);
	console.log(`${out}/${FILE} ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB`);
}
