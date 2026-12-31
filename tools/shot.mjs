/* 화면 확인용 사진.  node tools/shot.mjs k-means [--dark] [--phone] [--full] [--do "실행,한 단계"] [--wait 1500] [--out 폴더] [--port 5173]
   --do: 버튼 글자나 이름표를 차례로 누른다. 콘솔 오류와 가로 넘침도 함께 알려 준다. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/usr/lib/node_modules/')('playwright')); }
const a = process.argv.slice(2);
const opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]?.startsWith('--') || a[i + 1] === undefined ? true : a[i + 1]; };
const slug = a[0], port = opt('port', '5173'), out = opt('out', '/tmp/shots');
const phone = !!opt('phone', false), dark = !!opt('dark', false), full = !!opt('full', false), wait = Number(opt('wait', 900));
const acts = String(opt('do', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
fs.mkdirSync(out, { recursive: true });
let b, shared = false;
try { b = await chromium.connect(fs.readFileSync(new URL('../.svelte-kit/browser.txt', import.meta.url), 'utf8'), { timeout: 4000 }); shared = true; } catch { b = await chromium.launch(); }
const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 860 }, colorScheme: dark ? 'dark' : 'light', hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
const p = await ctx.newPage();
/* 다른 사람이 파일을 고칠 때 Vite 가 이 창을 새로 고치지 않도록, 새 소식을 받는 통로를 막는다 */
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { send() {} close() {} }; });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /svelte|hydrat/i.test(m.text()))) errs.push(m.text().slice(0, 300)); });
p.on('pageerror', (e) => errs.push('예외: ' + String(e.stack ?? e).slice(0, 500)));
const url = `http://127.0.0.1:${port}/` + (slug === 'home' ? '' : slug.startsWith('/') ? slug.slice(1) : `sim/${slug}/`);
await p.goto(url, { waitUntil: 'load' });
await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 12000 }).catch(() => errs.push('화면이 준비되지 않았습니다 (12초)'));
await p.evaluate(() => document.fonts.ready);
for (const t of acts) {
	const btn = p.getByRole('button', { name: t, exact: false }).first();
	try { await (await btn.count() ? btn : p.getByText(t, { exact: false }).first()).click({ timeout: 3000 }); } catch { errs.push(`누를 수 없음: "${t}"`); }
	await p.waitForTimeout(350);
}
await p.waitForTimeout(wait);
const over = await p.evaluate(() => { const w = document.documentElement.clientWidth, bad = []; for (const e of document.querySelectorAll('main *')) { const r = e.getBoundingClientRect(); if (r.right > w + 1 && r.width > 0 && !e.closest('.scroll,.eq,svg')) { bad.push(e.tagName + '.' + (e.getAttribute('class') ?? '').slice(0, 30) + ' ' + Math.round(r.right)); if (bad.length > 5) break; } } return { sw: document.documentElement.scrollWidth, w, bad }; });
/* 화면 아래에 붙는 조작부는 긴 사진에서 그림을 가린 것처럼 찍힌다. 긴 사진에서만 제자리에 둔다 */
if (full) await p.addStyleTag({ content: '.stick{position:static!important}' });
if (full) await p.evaluate(() => window.scrollTo(0, 0));
if (full) await p.waitForTimeout(500);
const f = `${out}/${slug.replace(/\W+/g, '-')}${phone ? '-phone' : ''}${dark ? '-dark' : ''}.png`;
await p.screenshot({ path: f, fullPage: full });
console.log(f, errs.length ? '\n콘솔 오류:\n' + [...new Set(errs)].join('\n') : '콘솔 오류 없음', over.sw > over.w ? `\n가로 넘침 ${over.sw} > ${over.w}: ${over.bad.join(' | ')}` : '가로 넘침 없음');
await ctx.close();
if (shared) process.exit(0);
await b.close();
