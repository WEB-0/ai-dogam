/*
  동적 시간 워핑 쪽(src/sims/dtw)의 그래프에 싣는 숫자를 잰다. 화면에서 도는 것과 같은 코드로 낱말을 찾아 보고 src/sims/dtw/rates.json 을 만든다.

    node --experimental-transform-types tools/train/dtw_rates.mts <Speech Commands 를 푼 폴더> [고른 녹음을 적어 둘 파일]

  자료: Speech Commands v0.02 (Pete Warden, Google, CC BY 4.0) 가운데 여덟 낱말.
  여덟 낱말을 저마다 두 번 이상 쓸 만하게 녹음한 사람만 쓴다. 낱말마다 가장 짧게 말한 것이 ‘빠른 말’(본보기), 가장 길게 말한 것이 ‘느린 말’(묻는 말)이다.
    same   그 사람이 빠르게 말한 여덟 낱말 가운데서 찾을 때 맞힌 비율. 허용할 시간 차이 0…40칸(한 칸 0.02초)마다
    other  다음 사람이 빠르게 말한 여덟 낱말 가운데서 찾을 때
    flip   띠를 0.08초에서 0.40초로 넓힐 때 [새로 맞힌 수, 새로 틀린 수]
  tools/train/dtw_ref.py 가 앞의 몇 사람을 파이썬으로 따로 재고, tests/dtw.test.ts 가 견준다.
*/
import fs from 'node:fs';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { return next(s + '.ts', c); } }`));
const { compare, cut, distance, least, N } = await import('../../src/sims/dtw/algo.ts');
const { logMel, RATE, speechSpan } = await import('../../src/worlds/sound/dsp.ts');
const WORDS = ['yes', 'no', 'up', 'down', 'left', 'right', 'go', 'stop'], [DIR, LIST] = process.argv.slice(2);

function wav(file: string): Float32Array {
	const b = fs.readFileSync(file); let p = 12;
	while (b.toString('latin1', p, p + 4) !== 'data') p += 8 + b.readUInt32LE(p + 4);
	const n = b.readUInt32LE(p + 4) >> 1, x = new Float32Array(RATE), off = Math.max(0, (RATE - n) >> 1);
	for (let i = 0; i < Math.min(n, RATE); i++) x[off + i] = b.readInt16LE(p + 8 + 2 * i) / 32768;
	return x;
}
interface Take { file: string; long: number; from: number }
/** 쓸 만한 녹음: 찌그러지지 않았고, 배경이 조용하고, 0.18초에서 0.78초 사이의 말이 잘리지 않고 다 들어왔다 */
function take(file: string): Take | null {
	const x = wav(`${DIR}/${file}`); let top = 0;
	for (const v of x) top = Math.max(top, Math.abs(v));
	const [a, b] = speechSpan(x);
	if (top < 0.08 || top > 0.985 || a < 3 || b > 97 || b - a < 18 || b - a > 78) return null;
	const M = logMel(x, 20), hush = M.map((r) => r.reduce((s, v) => s + v, 0) / 20).sort((p, q) => p - q)[10];
	return (Math.max(...M.map((r) => Math.max(...r))) - hush) * 80 < 38 ? null : { file, long: b - a, from: a };
}
const people = new Map<string, Map<string, string[]>>();
for (const w of WORDS) for (const f of fs.readdirSync(`${DIR}/${w}`).sort()) { const id = f.split('_')[0], m = people.get(id) ?? new Map<string, string[]>(); people.set(id, m); m.set(w, [...(m.get(w) ?? []), `${w}/${f}`]); }
const sets: { fast: Take[]; slow: Take[] }[] = [];
for (const id of [...people.keys()].sort()) {
	const m = people.get(id)!, fast: Take[] = [], slow: Take[] = [];
	if (m.size < 8 || [...m.values()].some((v) => v.length < 2)) continue;
	for (const w of WORDS) { const all = m.get(w)!.slice(0, 10).map(take).filter((q) => q !== null).sort((p, q) => p.long - q.long); if (all.length < 2) break; fast.push(all[0]); slow.push(all[all.length - 1]); }
	if (fast.length === 8) sets.push({ fast, slow });
}
if (LIST) fs.writeFileSync(LIST, JSON.stringify(sets.map((s) => ({ fast: s.fast.map((q) => [q.file, q.from]), slow: s.slow.map((q) => [q.file, q.from]) }))));
console.log(`${sets.length}명을 골랐다`);
const column = (v: Take[]) => v.map((q) => cut(wav(`${DIR}/${q.file}`)).S), book = sets.map((s) => column(s.fast)), asks = sets.map((s) => column(s.slow));
const same = Array<number>(N + 1).fill(0), other = Array<number>(N + 1).fill(0), some = { same: Array<number>(N + 1).fill(0), other: Array<number>(N + 1).fill(0) }, FEW = 24, flip = { same: [0, 0], other: [0, 0] };
asks.forEach((slow, i) => { for (const [hit, few, fast, turn] of [[same, some.same, book[i], flip.same], [other, some.other, book[(i + 1) % book.length], flip.other]] as const) slow.forEach((q, w) => { const T = fast.map((t) => compare(t, q)), [a, b] = [4, 20].map((r) => least(T.map((c) => distance(c, N, r))) === w); if (a !== b) turn[b ? 0 : 1]++; for (let r = 0; r <= N; r++) if (least(T.map((c) => distance(c, N, r))) === w) { hit[r]++; if (i < FEW) few[r]++; } }); });
const ratio = sets.flatMap((s) => s.slow.map((q, w) => q.long / s.fast[w].long)).sort((a, b) => a - b), n = sets.length * 8;
const out = { people: sets.length, asked: n, ratio: +ratio[ratio.length >> 1].toFixed(2), same: same.map((v) => +(v / n).toFixed(4)), other: other.map((v) => +(v / n).toFixed(4)), flip, few: { people: FEW, ...some } };
fs.writeFileSync(new URL('../../src/sims/dtw/rates.json', import.meta.url), JSON.stringify(out) + '\n');
console.log(out);
