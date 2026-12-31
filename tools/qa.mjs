/* 자동 점검.  node tools/qa.mjs k-means a-star …   (이름이 없으면 전부)   --port 5173  --json 결과파일
   컴퓨터 화면에서: 열기, 실행, 보기 고르기, 해 보기 단추, 모든 슬라이더의 양 끝, 고르기 단추를 직접 눌러 본다.
   휴대전화 화면에서: 가로 넘침, 너무 작은 글자와 단추를 찾는다. 글에서는 쓰지 않기로 한 말을 찾는다. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/usr/lib/node_modules/')('playwright'); }
const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const port = opt('port', '5173'), json = opt('json', ''), base = opt('base', `http://127.0.0.1:${port}/`);
let slugs = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
if (!slugs.length) slugs = fs.readdirSync(path.join(root, 'src/sims')).filter((d) => fs.existsSync(path.join(root, 'src/sims', d, 'index.svelte')));

/* 글 점검: [찾을 것, 까닭] */
const WORDS = [
	[/—/, '긴 줄표(—) 대신 문장을 나누거나 쉼표를 쓴다'], [/!/, '느낌표를 쓰지 않는다'], [/[\u{1F300}-\u{1FAFF}\u2728\u2B50]/u, '그림 문자를 쓰지 않는다'],
	[/혁신|놀라운|놀랍게도|마법|여정|강력한|손쉽게|한눈에|비밀은|핵심은 바로|바로 이것/, '광고 투의 말'], [/알아보겠습니다|살펴보겠습니다|알아봅시다|살펴봅시다|함께 떠나/, '하겠다는 예고 대신 내용을 바로 쓴다'],
	[/단순히 .{1,30}(이|가) 아니라|뿐만 아니라/, '‘단순히 ~가 아니라’ 꼴'], [/되어집|보여집|지게 됩니다/, '이중 피동'], 
	[/‘(여기까지만 된다|언제 나왔나|어떻게 움직이나|식으로 보면)’/, '소제목 이름이 바뀌었다. ‘한계’, ‘역사’, ‘작동 원리’, ‘수식과 그래프’로 부른다'],
	[/NaN|undefined|\[object|Infinity/, '계산되지 않은 값이 화면에 나왔다']
];
let b, shared = false;
try { b = await pw.chromium.connect(fs.readFileSync(path.join(root, '.svelte-kit/browser.txt'), 'utf8'), { timeout: 4000 }); shared = true; } catch { b = await pw.chromium.launch(); }

/* 다른 사람이 파일을 고칠 때 Vite 가 이 창을 새로 고치지 않도록, 새 소식을 받는 통로를 막는다 */
const quiet = () => { window.WebSocket = class extends EventTarget { send() {} close() {} }; };
async function open(ctx, slug, errs) {
	const p = await ctx.newPage();
	await p.addInitScript(quiet);
	p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /svelte|hydrat/i.test(m.text()))) errs.add(m.text().slice(0, 240)); });
	p.on('pageerror', (e) => errs.add('예외: ' + String(e.stack ?? e).split('\n').slice(0, 3).join(' | ').slice(0, 400)));
	await p.goto(base + `sim/${slug}/`, { waitUntil: 'load', timeout: 20000 });
	await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 12000 });
	await p.waitForTimeout(250);
	return p;
}
const textOf = (p) => p.evaluate(() => document.querySelector('main')?.innerText ?? '');
async function one(slug) {
	const bad = [], warn = [], errs = new Set();
	const say = (list, s) => { if (!list.includes(s)) list.push(s); };
	const scan = (t, where) => { for (const [re, why] of WORDS) { const m = t.match(re); if (m) say(/NaN/.test(re.source) ? bad : warn, `${where}: “${t.slice(Math.max(0, m.index - 14), m.index + m[0].length + 14).replace(/\s+/g, ' ')}” (${why})`); } };
	let ctx;
	try {
		ctx = await b.newContext({ viewport: { width: 1366, height: 860 } });
		const p = await open(ctx, slug, errs);
		scan(await textOf(p), '처음 화면');
		const g = await p.evaluate(() => { const bar = document.querySelector('.controls'); if (bar) bar.style.position = 'static'; /* 붙어 있는 조작부의 제자리를 잰다 */ const r = (q) => document.querySelector(q)?.getBoundingClientRect(); const f = r('.figure'), s = r('.stage'), c = r('.controls'); if (bar) bar.style.position = ''; return { fig: f?.height, stage: s?.height, low: c && f ? c.bottom - f.top : s && f ? s.bottom - f.top : 0, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, secs: [...document.querySelectorAll('.text h2')].map((e) => e.textContent) }; });
		if (g.low > 790) say(warn, `그림과 조작부가 한 화면에 들어오지 않는다 (${Math.round(g.low)}px > 790px)`);
		if (g.over > 0) say(bad, `컴퓨터 화면에서 가로로 ${g.over}px 넘친다`);
		if (!g.secs.some((s) => /수식|그래프/.test(s))) say(warn, '수식도 그래프도 없다');
		/* 만들다 만 글이 남지 않았는지 본다 */
		const thin = await p.evaluate(() => { const n = (e) => e?.innerText.replace(/\s+/g, '').length ?? 0, out = []; if (n(document.querySelector('.intro')) < 25) out.push('상황 설명'); for (const s of document.querySelectorAll('.text section')) if (n(s) < 45) out.push(s.querySelector('h2')?.textContent); for (const b of document.querySelectorAll('.predict ul button')) if (n(b) < 2) out.push('예상 보기'); if (n(document.querySelector('.predict')) < 40) out.push('먼저 예상하기'); return [...new Set(out)]; });
		if (thin.length) say(bad, `글이 비었거나 너무 짧다: ${thin.join(', ')}`);
		const now0 = await p.locator('.figure > .now').innerText();
		const go = p.locator('.player button.go').first();
		if (await go.count()) {
			await go.click({ timeout: 2500 }).catch(() => say(bad, '실행 단추를 누를 수 없다'));
			await p.waitForTimeout(1300);
			if ((await p.locator('.figure > .now').innerText()) === now0) say(warn, '실행해도 ‘지금 화면에서는’의 글이 바뀌지 않는다');
			scan(await textOf(p), '실행 뒤');
		}
		const picks = p.locator('.figure > .predict ul button');
		if (!(await picks.count())) say(bad, '먼저 예상하기의 보기가 없다');
		else { await picks.first().click({ timeout: 2500 }); await p.getByRole('button', { name: '답과 이유 보기' }).click({ timeout: 2500 }); scan(await p.locator('.figure > .predict').innerText(), '답과 이유'); }
		const tries = p.locator('.tries button'), nt = await tries.count();
		if (nt < 2) say(warn, `해 보기 단추가 ${nt}개뿐이다`);
		for (let i = 0; i < nt; i++) { const name = (await tries.nth(i).innerText()).slice(0, 24); await tries.nth(i).click({ timeout: 2500 }).catch(() => say(bad, `‘${name}’을 누를 수 없다`)); await p.waitForTimeout(900); scan(await textOf(p), `해 보기 ‘${name}’`); }
		const sl = p.locator('.figure input[type=range]'), ns = await sl.count();
		if (ns > 4) say(warn, `슬라이더가 ${ns}개다. 셋을 넘기지 않는다`);
		for (let i = 0; i < ns; i++) for (const k of ['min', 'max']) { await sl.nth(i).evaluate((e, k) => { e.value = e[k]; e.dispatchEvent(new Event('input', { bubbles: true })); }, k).catch(() => {}); await p.waitForTimeout(220); scan(await textOf(p), `슬라이더 ${i + 1} ${k === 'min' ? '왼쪽 끝' : '오른쪽 끝'}`); if (await go.count()) { await go.click({ timeout: 900 }).catch(() => {}); await p.waitForTimeout(450); scan(await textOf(p), `슬라이더 ${i + 1} 끝에서 실행`); } }
		const rad = p.locator('.figure fieldset label'), nr = Math.min(12, await rad.count());
		for (let i = 0; i < nr; i++) { await rad.nth(i).click({ timeout: 900 }).catch(() => {}); await p.waitForTimeout(160); }
		scan(await textOf(p), '고르기 단추 뒤');
		await ctx.close();
		ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
		const q = await open(ctx, slug, errs);
		const m = await q.evaluate(() => {
			const W = document.documentElement.clientWidth, out = { over: document.documentElement.scrollWidth - W, wide: [], small: [], tap: [] };
			const hid = (e) => { const s = getComputedStyle(e); return s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0; };
			for (const e of document.querySelectorAll('main *')) {
				const r = e.getBoundingClientRect(); if (!r.width || hid(e)) continue;
				if (r.right > W + 1.5 && !e.closest('.scroll,.eq') && out.wide.length < 3 && !(e.closest('svg') && e.tagName !== 'svg')) out.wide.push(e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') ?? '').slice(0, 20));
				const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
				if (own && parseFloat(getComputedStyle(e).fontSize) < 11 && !e.closest('.katex') && out.small.length < 3) out.small.push(e.textContent.trim().slice(0, 14) + ' ' + getComputedStyle(e).fontSize);
				if (/^(BUTTON|A)$/.test(e.tagName) && e.closest('.figure') && r.height < 34 && out.tap.length < 3) out.tap.push(e.textContent.trim().slice(0, 14) + ' ' + Math.round(r.height) + 'px');
			}
			return out;
		});
		if (m.over > 0) say(bad, `휴대전화에서 가로로 ${m.over}px 넘친다: ${m.wide.join(', ')}`);
		if (m.small.length) say(warn, `너무 작은 글자: ${m.small.join(', ')}`);
		if (m.tap.length) say(warn, `누르기 작은 단추: ${m.tap.join(', ')}`);
	} catch (e) { say(bad, '점검이 멈췄다: ' + String(e).split('\n')[0].slice(0, 200)); }
	await ctx?.close().catch(() => {});
	for (const e of errs) say(bad, '콘솔: ' + e);
	return { slug, bad, warn };
}
const res = [], queue = [...slugs];
await Promise.all(Array.from({ length: Math.min(3, slugs.length) }, async () => { while (queue.length) { const r = await one(queue.shift()); res.push(r); console.log(`${r.bad.length ? '✗' : r.warn.length ? '△' : '✓'} ${r.slug}${r.bad.map((s) => '\n    ✗ ' + s).join('')}${r.warn.map((s) => '\n    △ ' + s).join('')}`); } }));
if (json) fs.writeFileSync(json, JSON.stringify(res, null, 1));
console.log(`\n${res.length}개 가운데 문제 없음 ${res.filter((r) => !r.bad.length && !r.warn.length).length}, 확인할 것 ${res.filter((r) => !r.bad.length && r.warn.length).length}, 고칠 것 ${res.filter((r) => r.bad.length).length}`);
if (shared) process.exit(0);
await b.close();
