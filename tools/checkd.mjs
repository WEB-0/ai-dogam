/* 타입 검사를 한 번에 하나씩만 돌리는 작은 서버. 여러 사람이 동시에 부르면 한 번 돌린 결과를 함께 받는다. */
import http from 'node:http';
import { spawn } from 'node:child_process';
const cwd = new URL('..', import.meta.url).pathname;
let running = false, waiting = [];
function run() {
	if (running || !waiting.length) return;
	running = true; const mine = waiting; waiting = []; let out = '';
	const c = spawn('npx', ['svelte-check', '--tsconfig', './tsconfig.json', '--output', 'human'], { cwd });
	c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
	c.on('close', () => { running = false; for (const r of mine) r.end(out); setTimeout(run, 50); });
}
http.createServer((q, r) => { waiting.push(r); setTimeout(run, 400); }).listen(5199, '127.0.0.1');
