/* 링크를 나눌 때 보이는 그림(static/og.jpg)을 실제 시뮬레이션 화면으로 만든다.
   개발 서버를 띄운 뒤  node tools/og.mjs  (Playwright 가 필요하다) */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), port = process.env.PORT ?? '5173';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/usr/lib/node_modules/')('playwright'); }
let b; try { b = await pw.chromium.connect(fs.readFileSync(path.join(root, '.svelte-kit/browser.txt'), 'utf8'), { timeout: 4000 }); } catch { b = await pw.chromium.launch(); }
const NAME = fs.readFileSync(path.join(root, 'src/data/site.ts'), 'utf8').match(/NAME = '([^']+)'/)[1];
/* [쪽, 누를 해 보기(없으면 −1), 기다릴 시간(초), 그림의 가로 자리 0…1] */
const PLATES = [['a-star', 0, 16, 0.5], ['gradient-descent', 0, 16, 0.35], ['svm', -1, 0, 0.5], ['gmm', -1, 0, 0.6], ['cnn', -1, 0, 0], ['attention', -1, 0, 0.5]];
const W = 1200, H = 630, w = 232, h = 236;

const shots = await Promise.all(PLATES.map(async ([slug, t, wait, at]) => {
	const c = await b.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 2 }), p = await c.newPage();
	await p.goto(`http://127.0.0.1:${port}/sim/${slug}/`, { timeout: 60000 });
	await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
	if (t >= 0) await p.locator('.tries button').nth(t).click();
	await p.waitForTimeout(800 + wait * 1000);
	const box = await p.evaluate(() => { let top = null, a = 0; for (const e of document.querySelectorAll('.figure svg, .figure canvas')) { const r = e.getBoundingClientRect(); if (r.width * r.height > a) { a = r.width * r.height; top = [r.x, r.y + scrollY, r.width, r.height]; } } return top; });
	const k = Math.min(box[2] / w, box[3] / h), cw = w * k, ch = h * k;
	const shot = await p.screenshot({ fullPage: true, clip: { x: box[0] + (box[2] - cw) * at, y: box[1] + (box[3] - ch) / 2, width: cw, height: ch } });
	const name = await p.locator('h1').first().evaluate((e) => (e.firstChild.textContent ?? '').trim());
	await c.close();
	return { name, src: `data:image/png;base64,${shot.toString('base64')}` };
}));
const font = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(root, `static/fonts/${f}.woff2`)).toString('base64')}`;
const c = await b.newContext({ viewport: { width: W, height: H } }), p = await c.newPage();
await p.setContent(`<style>
@font-face { font-family: P; src: url(${font('pretendard')}); font-weight: 400 700; }
@font-face { font-family: S; src: url(${font('hahmlet')}); font-weight: 600 700; }
* { margin: 0; box-sizing: border-box; }
body { width: ${W}px; height: ${H}px; background: #fff; color: #16181d; font-family: P; display: grid; grid-template-columns: 1fr ${w * 3 + 32}px; }
.say { padding: 56px 0 0 48px; border-top: 6px solid #16181d; }
h1 { font: 700 84px/1.15 S; letter-spacing: -0.03em; }
p { margin-top: 22px; font-size: 27px; line-height: 1.6; word-break: keep-all; color: #3c4149; }
.plates { border-top: 6px solid #16181d; padding: 28px 24px 0 0; display: grid; grid-template-columns: repeat(3, ${w}px); gap: 16px 4px; align-content: start; }
figure { width: ${w - 4}px; } img { display: block; width: 100%; height: ${h}px; object-fit: cover; border: 1px solid #d9dce1; }
figcaption { font-size: 19px; line-height: 1.9; color: #3c4149; }
</style><div class="say"><h1>${NAME}</h1><p>직접 움직여 보는<br>알고리즘 175가지</p></div><div class="plates">${shots.map((s) => `<figure><img src="${s.src}"><figcaption>${s.name}</figcaption></figure>`).join('')}</div>`);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: path.join(root, 'static/og.jpg'), type: 'jpeg', quality: 88 });
console.log('static/og.jpg', (fs.statSync(path.join(root, 'static/og.jpg')).size / 1024).toFixed(0), 'KB', shots.map((s) => s.name).join(', '));
await c.close();
process.exit(0);
