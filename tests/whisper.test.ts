/* 듣고 이어 쓰기. PyTorch 로 한 글자씩 쓴 값과 견주고(만드는 법 tools/train/whisper_ref.py), 글에 쓴 사실이 정말 그런지 본다. */
import { describe, expect, test } from 'vitest';
import RATES from '../src/sims/whisper/rates.json';
import { answer, called, CELLS, chance, END, focus, judge, KEYS, mixed, percent, read, TAKES, write, type Key } from '../src/sims/whisper/algo.ts';
import { count, LOUD } from '../src/sims/whisper/count.ts';
import { load, SPEAKERS, WORDS, type SoundName } from '../src/worlds/sound/audio.ts';
import { addHiss } from '../src/worlds/sound/dsp.ts';
import { loadCtc, loadSeq, TOKENS, type Task } from '../src/worlds/sound/model.ts';
import ref from './fixtures/whisper.json';

const model = await loadSeq(), ctc = await loadCtc(), id = (c: string) => TOKENS.indexOf(c);
const line = (k: Key, loud = 0, task: Task = '받아쓰기', first?: string) => write(model, model.encode(mixed(TAKES[k], loud)), task, first ? [id(first)] : []);
const say = (...a: Parameters<typeof line>) => read(line(...a)), heard = (k: Key, loud = 0) => ctc.run(mixed(TAKES[k], loud)).text;
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);

describe('PyTorch 로 쓴 것과 같다', () => {
	/* 두 쪽이 똑같이 만들 수 있는 잡음 */
	const hum = (x: Float32Array, times: number) => {
		if (!times) return x;
		const n = Array.from(x, (_, i) => Math.sin(0.37 * i * i + i)), k = times * Math.sqrt(sum(Array.from(x, (v) => v * v)) / sum(n.map((v) => v * v)));
		return x.map((v, i) => v + k * n[i]);
	};
	test(`소리 ${ref.cases.length}가지: 글자, 확률, 들은 자리`, () => {
		expect(ref.tokens).toEqual([...TOKENS]); let p = 0, a = 0;
		for (const c of ref.cases) {
			const w = write(model, model.encode(hum(load(c.clip as SoundName), c.times)), c.task as Task, (c.own as (string | null)[]).map((q) => (q ? id(q) : null)));
			expect(w.map((q) => q.id), `${c.clip} ${c.times} ${c.task}`).toEqual(c.ids);
			w.forEach((q, i) => (p = Math.max(p, Math.abs(q.p - c.p[i])))); c.probs.forEach((v, k) => (p = Math.max(p, Math.abs(w[0].probs[k] - v)))); c.cross.forEach((v, t) => (a = Math.max(a, Math.abs(w[0].cross[t] - v))));
		}
		console.log('PyTorch 와의 가장 큰 차이: 확률', p.toExponential(1), '들은 비율', a.toExponential(1)); expect(p).toBeLessThan(2e-3); expect(a).toBeLessThan(2e-3);
	});
});

describe('쓰기와 갈래', () => {
	test('글자를 바꾸지 않으면 함께 쓰는 모델의 run 과 같다', () => {
		for (const k of ['stop', 'other', 'bell'] as const) for (const task of ['받아쓰기', '한국어로'] as const) {
			const x = mixed(TAKES[k], 1), r = model.run(x, task), w = write(model, model.encode(x), task); expect(read(w)).toBe(r.text);
			for (const q of w) { expect(q.own).toBe(false); expect(q.p).toBe(Math.max(...q.probs)); expect(sum([...q.probs])).toBeCloseTo(1, 5); expect(q.cross.length).toBe(CELLS); expect(sum([...q.cross])).toBeCloseTo(1, 5); expect(KEYS[task]).toContain(q.id); }
		}
	});
	test('고를 수 있는 글자 밖에는 확률이 거의 없다', () => {
		expect(KEYS.받아쓰기.length).toBe(17); expect(KEYS.한국어로.length).toBe(14);
		for (const task of ['받아쓰기', '한국어로'] as const) for (const loud of [0, 1, 2, 3]) for (const q of line('stop', loud, task)) expect(1 - sum(KEYS[task].map((k) => q.probs[k]))).toBeLessThan(0.03);
	});
	test('글 가르기, 들은 구간, 조사', () => {
		expect([judge('stop', 'stop'), judge('left', 'stop'), judge('ltop', 'stop'), judge('', 'stop'), judge('', null), judge('down', null), judge('멈춰', 'stop', '한국어로')]).toEqual(['right', 'word', 'broken', 'none', 'right', 'word', 'right']);
		expect(answer('no', '한국어로')).toBe('아니오'); expect(answer(null)).toBe('');
		const c = Array(50).fill(0); c[20] = 0.5; c[21] = 0.4; c[40] = 0.1; const f = focus(c); expect(f.at).toBeCloseTo(0.4, 9); expect(f.from).toBeCloseTo(0.39, 9); expect(f.to).toBeCloseTo(0.43, 9);
		expect(['stop', 'left', 'down', '왼쪽', '멈춰'].map((w) => called(w).replace('\u2060', ''))).toEqual(['‘stop’이라고', '‘left’라고', '‘down’이라고', '‘왼쪽’이라고', '‘멈춰’라고']);
		expect([0.4249, 0.0312, 0.00001].map(percent)).toEqual(['42%', '3.1%', '거의 0%']);
	});
});

describe('글에 쓴 사실', () => {
	test('첫 화면과 시킨 일: 멈춰. 받아쓸 때는 좁게, 옮길 때는 넓게 듣는다', () => {
		const w = line('stop'), k = line('stop', 0, '한국어로'), wide = (l: typeof w) => sum(l.filter((q) => q.id !== END).map((q) => { const f = focus(q.cross); return f.to - f.from; })) / (l.length - 1);
		expect(read(w)).toBe('stop'); expect(read(k)).toBe('멈춰'); expect(chance(w).toFixed(3)).toBe('0.872'); expect(Math.max(...w[0].cross).toFixed(2)).toBe('0.45');
		console.log('한 글자가 듣는 폭(초): 받아쓰기', wide(w).toFixed(3), '한국어로', wide(k).toFixed(3)); expect(wide(k)).toBeGreaterThan(1.8 * wide(w));
		const at = w.slice(0, 4).map((q) => focus(q.cross).at); expect(at).toEqual([...at].sort((a, b) => a - b));
	});
	test('잡음이 말소리의 2배면 left, CTC 는 to', () => {
		const w = line('stop', 2); expect(read(w)).toBe('left'); expect(heard('stop', 2)).toBe('to'); expect(w[0].p).toBeLessThan(0.7); expect(Math.min(...w.slice(1).map((q) => q.p))).toBeGreaterThan(0.9); expect(say('stop', 2, '한국어로')).toBe('왼쪽');
	});
	test('첫 글자를 l 로 바꾸면 조용할 때 ltop, 잡음 0.5배에서 left', () => { expect(say('stop', 0, '받아쓰기', 'l')).toBe('ltop'); expect(say('stop', 0.5, '받아쓰기', 'l')).toBe('left'); expect(say('stop', 0.5)).toBe('stop'); });
	test('종소리: down. y 는 yes, s 는 stop. CTC 는 빈 글', () => { expect(say('bell')).toBe('down'); expect(say('bell', 0, '한국어로')).toBe('아래로'); expect(say('bell', 0, '받아쓰기', 'y')).toBe('yes'); expect(say('bell', 0, '받아쓰기', 's')).toBe('stop'); expect(heard('bell')).toBe(''); });
	test('두 사람의 no 에 같은 잡음', () => {
		expect(TAKES.no.seed).toBe(TAKES.other.seed); expect(say('other')).toBe('no'); expect(say('other', 0.5)).toBe('down'); for (const v of LOUD.filter((v) => v <= 2)) expect(say('no', v), String(v)).toBe('no');
		expect(SPEAKERS[1]).toBe('목소리가 높은 사람');
	});
	test('치직거리는 잡음만 들려주면 아무것도 쓰지 않는다(그렇게 배웠다)', () => { const quiet = new Float32Array(16000).fill(1e-4); for (let s = 1; s <= 6; s++) { const x = addHiss(quiet, 300, s); expect(read(write(model, model.encode(x), '받아쓰기')), String(s)).toBe(''); } });
});

describe('미리 센 횟수', () => {
	const runs = sum(RATES.runs), of = (t: number[][], k: number) => sum(t.map((r) => r[k]));
	test('이 모델은 배운 낱말이 아닌 글을 쓰지 않는다', () => {
		expect(LOUD.length).toBe(RATES.runs.length); expect(RATES.runs[0]).toBe(24); expect(of(RATES.seq, 2)).toBe(0); expect(of(RATES.ko, 2)).toBe(0); expect(of(RATES.ctc, 2)).toBeGreaterThan(200);
		for (const t of [RATES.seq, RATES.ko, RATES.ctc]) t.forEach((r, i) => expect(sum(r)).toBe(RATES.runs[i])); expect(RATES.seq[0][0]).toBe(24); expect(RATES.ctc[0][0]).toBe(24);
		expect(RATES.first).toBeLessThan(RATES.rest - 0.2);
		/* 1.5배부터는 이 모델이, 그보다 약한 잡음에서는 CTC 가 더 많이 맞힌다. 잡음이 커질수록 앞 글자를 더 따라간다 */
		LOUD.forEach((v, i) => { if (v) expect(RATES.seq[i][0] > RATES.ctc[i][0], String(v)).toBe(v >= 1.5); if (i) expect(RATES.pull[i]).toBeGreaterThan(RATES.pull[i - 1]); });
		console.log('받아쓴 횟수', runs, '이 모델', [0, 1, 2, 3].map((k) => of(RATES.seq, k)).join(' '), 'CTC', [0, 1, 2, 3].map((k) => of(RATES.ctc, k)).join(' '), '첫 글자', RATES.first, '그 뒤', RATES.rest, '앞 글자를 따라간 비율', RATES.pull.join(' '), '사람마다', RATES.people.map((p) => (p[1] / p[0]).toFixed(3)).join(' '));
	});
	test('씨앗 하나를 다시 세면 같다', async () => { const r = await count([1]); expect(r.bySeed[1]).toEqual(RATES.bySeed[1]); expect(r.seq[0]).toEqual(RATES.seq[0]); }, 240000);
	test('배운 낱말은 여덟 개', () => expect(WORDS.length).toBe(8));
});
