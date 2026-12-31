/* 여러 너비 점검.  node tools/widths.mjs k-means a-star …   (이름이 없으면 전부)   --port 5173  --part 1/3  --tries only|none
   처음 모습은 아홉 너비에서, ‘해 보기’를 누른 뒤의 모습은 네 너비에서 본다. 가로로 넘치거나, 글자가 화면이나 그림 밖으로 잘리거나, 아래에 붙은 조작부가 화면을 너무 많이 가리면 알려 준다.
   편이 많으면 오래 걸린다. --part 1/3, 2/3, 3/3 을 따로 돌리면 나누어 볼 수 있다. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/usr/lib/node_modules/')('playwright'); }
const root = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf('--' + n); return i < 0 ? d : argv[i + 1]; };
const base = opt('base', `http://127.0.0.1:${opt('port', '5173')}/`), tries = opt('tries', 'all'), [part, parts] = opt('part', '1/1').split('/').map(Number);
let slugs = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').startsWith('--'));
if (!slugs.length) slugs = fs.readdirSync(path.join(root, 'src/sims')).filter((d) => fs.existsSync(path.join(root, 'src/sims', d, 'index.svelte')));
slugs = slugs.filter((_, i) => i % parts === part - 1);

const FIRST = [[320, 640], [360, 720], [412, 860], [600, 960], [768, 1024], [820, 1180], [1024, 768], [1180, 820], [1920, 1080]];
const AFTER = [[320, 640], [390, 844], [768, 1024], [1024, 768]];
/** 아래에 붙은 조작부가 화면 높이에서 차지해도 되는 몫(%) */
const BAR = 36;

/* 화면 안에서 잰다: 가로로 넘친 만큼, 잘린 글자들, 붙은 조작부의 높이(화면의 %) */
function measure() {
	const W = document.documentElement.clientWidth, cut = new Set(), name = (e) => `‘${e.textContent.trim().slice(0, 14)}’`;
	/* 옆으로 밀어 볼 수 있는 칸 안의 것은 잘린 것이 아니다 */
	const slides = (e) => { for (let q = e.parentElement; q && q.tagName !== 'MAIN'; q = q.parentElement) if (/auto|scroll/.test(getComputedStyle(q).overflowX)) return true; return false; };
	for (const e of document.querySelectorAll('main svg text, main p, main span, main b, main button, main label')) {
		if (e.closest('.katex, [hidden], .sr')) continue;
		const r = e.getBoundingClientRect(), st = getComputedStyle(e);
		if (!r.width || !r.height || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
		if (r.right > W + 1 || r.left < -1) { if (!slides(e)) cut.add(`${name(e)} 화면 밖 ${Math.round(r.left)}…${Math.round(r.right)}`); continue; }
		if (e.tagName !== 'text') continue;
		const svg = e.closest('svg'), v = svg.getBoundingClientRect();
		if (getComputedStyle(svg).overflow !== 'visible' && (r.right > v.right + 1.5 || r.left < v.left - 1.5 || r.bottom > v.bottom + 3 || r.top < v.top - 3)) cut.add(`${name(e)} 그림 밖`);
	}
	const bar = document.querySelector('.controls'), stuck = bar && getComputedStyle(bar).position === 'sticky';
	return { over: document.documentElement.scrollWidth - W, cut: [...cut].slice(0, 3), bar: stuck ? Math.round((100 * bar.offsetHeight) / innerHeight) : 0 };
}
const fine = (m) => m.over <= 0 && !m.cut.length && m.bar <= BAR;

let b;
try { b = await pw.chromium.connect(fs.readFileSync(path.join(root, '.svelte-kit/browser.txt'), 'utf8').trim(), { timeout: 4000 }); } catch { b = await pw.chromium.launch(); }

async function one(p, slug) {
	const bad = [];
	const res = await p.goto(base + `sim/${slug}/`, { timeout: 45000 });
	if (!res?.ok()) throw new Error(`${slug} 편이 없다 (${res?.status()})`);
	await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 45000 });
	await p.waitForTimeout(300);
	const see = async (where, sizes) => {
		for (const [width, height] of sizes) {
			await p.setViewportSize({ width, height }); await p.waitForTimeout(140);
			let m = await p.evaluate(measure);
			/* 그림이 새 너비에 맞추어 다시 그려지는 동안일 수 있으니 조금 기다려 다시 잰다 */
			for (let i = 0; i < 4 && !fine(m); i++) { await p.waitForTimeout(450); m = await p.evaluate(measure); }
			if (m.over > 0) bad.push(`${where}${width}px: 가로로 ${m.over}px 넘침`);
			if (m.cut.length) bad.push(`${where}${width}px: ${m.cut.join(', ')}`);
			if (m.bar > BAR) bad.push(`${where}${width}px: 붙은 조작부가 화면의 ${m.bar}%`);
		}
	};
	if (tries !== 'only') await see('', FIRST);
	const n = tries === 'none' ? 0 : await p.locator('.tries button').count();
	for (let k = 0; k < n; k++) {
		await p.setViewportSize({ width: 390, height: 844 });
		await p.locator('.tries button').nth(k).click({ timeout: 4000 }).catch(() => {});
		await p.waitForTimeout(500);
		await see(`해 보기 ${k + 1}, `, AFTER);
	}
	return bad;
}

const t0 = Date.now(), rest = slugs.values(); let good = 0, wrong = 0;
await Promise.all([1, 2, 3].map(async () => {
	const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await ctx.newPage();
	for (const slug of rest) {
		/* 보는 동안 다른 사람이 파일을 고치면 쪽이 새로 열려 실패한다. 세 번까지 다시 본다 */
		for (let again = 1; again <= 3; again++) {
			try { const bad = await one(p, slug); if (bad.length) { wrong++; console.log(`✗ ${slug}\n    ${bad.join('\n    ')}`); } else good++; break; }
			catch (e) { if (again === 3) { wrong++; console.log(`✗ ${slug}\n    보지 못했다: ${String(e).split('\n')[0].slice(0, 120)}`); } await p.waitForTimeout(1500); }
		}
	}
	await ctx.close();
}));
console.log(`${good + wrong}개 가운데 문제 없음 ${good}, 고칠 것 ${wrong} (${Math.round((Date.now() - t0) / 1000)}초)`);
await b.close();
process.exitCode = wrong ? 1 : 0;
