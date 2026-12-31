import { expect, test } from 'vitest';
import { glueTemplate, glueUnits } from '../tools/units-plugin.ts';

const dot = (s: string) => glueUnits(s).replace(/\u00a0/g, '·');

test('숫자와 단위 사이를 띄우고 줄이 바뀌지 않게 한다', () => {
	expect(dot('그때마다 15 m쯤')).toBe('그때마다 15·m쯤');
	expect(dot('3.2mm 떨어졌고')).toBe('3.2·mm 떨어졌고');
	expect(dot('`${fmt(x)}mm`')).toBe('`${fmt(x)}·mm`');
	expect(dot('<b>{x}</b>km입니다')).toBe('<b>{x}</b>·km입니다');
	expect(dot('{fmt(v, 1)}mm {넓어졌나 ? 1 : 2}')).toBe('{fmt(v, 1)}·mm {넓어졌나 ? 1 : 2}');
	expect(dot('30g씩 200 ms마다')).toBe('30·g씩 200·ms마다');
	expect(dot("fmt(v, 1) + 'mm보다'")).toBe("fmt(v, 1) + '·mm보다'");
	expect(glueUnits("'\\u00a0m'")).toBe("'\\u00a0m'");
});

test('그림 좌표, 코드, CSS 는 건드리지 않는다', () => {
	for (const s of ['d="M0 0m5 5h3m-2 1"', 'd="M{x} {y} m {a} 0"', 'd="M{x} {y}m{a} 0"', 'd={`M${x} ${y} m ${a} 0`}', 'if (a) { b } m += 2;', 'x > m && 3', 'transition: 200ms', "'12px'", "unit: 'mm'", "d + 'm5 5'", '5G', '3-gram']) expect(glueUnits(s)).toBe(s);
});

test('부호 뒤의 조사가 다음 줄로 떨어지지 않게 붙인다', () => {
	const bar = (s: string) => glueTemplate(s).replace(/\u2060/g, '|');
	expect(bar('<p>‘기차’를 (라쏘)는 8%의 {pct(p)}가 <b>{pct(p)}</b>로 A*는 “네”라고</p>')).toBe('<p>‘기차’|를 (라쏘)|는 8%|의 {pct(p)}|가 <b>{pct(p)}</b>|로 A*|는 “네”|라고</p>');
	expect(bar('<p><M t={x} />가 (<M t={y} />) <b><M t={z} /></b>는 <M t={w} />, 끝</p>')).toBe('<p><M t={x} />|가 (|<M t={y} />) <b><M t={z} /></b>|는 <M t={w} />, 끝</p>');
	expect(bar('<script>const a = `${n}%의`;</script>')).toBe('<script>const a = `${n}%|의`;</script>');
	for (const s of ['<script>const r = /^([가-힣]+)은 (.*)원$/, q = s.replace(/[’”]을/g, ""); // (칸)은</script>', '<script>if (/(기차)를/.test(a)) b();</script>', '<style>/* (칸)은 */</style>', '<p>‘기차’ 를 8% 늘고 {n}개</p>', '{#if (a)}가{/if}']) expect(bar(s)).toBe(s);
});

test('이름 속 붙임표에서 줄이 바뀌지 않게 하고, 주소와 class 는 그대로 둔다', () => {
	const bar = (s: string) => glueTemplate(s).replace(/\u2060/g, '|');
	expect(bar('<p>K-평균과 t-SNE, Q-러닝, TF-IDF, VQ-VAE, 3-gram, GPT-2, Top-k, Mask R-CNN</p>')).toBe('<p>K-|평균과 t-|SNE, Q-|러닝, TF-|IDF, VQ-|VAE, 3-|gram, GPT-|2, Top-|k, Mask R-|CNN</p>');
	for (const s of ['<a href="/sim/n-gram/">글</a>', '<p class="top-k u-net">1-2</p>', '<script>const K = "K-평균";</script>', '<p>{a-b} {K-1} {N-n}</p>']) expect(glueTemplate(s)).toBe(s);
});
