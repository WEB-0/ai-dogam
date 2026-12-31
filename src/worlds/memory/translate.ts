/*
  한국어 문장을 영어로 옮기는 아주 작은 모델. 92번(Seq2Seq)과 93번(어텐션)이 함께 쓴다.
  학습은 tools/train/translate.py, 가중치는 seq.json 과 att.json.

    const s = say(cut(FULL[0], 9));                     // 아홉 낱말짜리 문장: s.ko, s.en
    const rows = net.read(s.ko);                        // 낱말을 하나씩 읽은 뒤의 숫자 줄들
    const w = net.write(rows.at(-1)!);                  // 마지막 줄만 받아 영어를 쓴다
    const w = net.write(rows.at(-1)!, rows);            // 어텐션: 쓸 때마다 모든 줄을 다시 본다 (w.looks)
    slots(w.words, s.en)                                // 바른 번역과 견주기
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';
import { argmax, sigmoid, softmax } from '#kit/math.ts';

type Word = readonly [ko: string, en: string];
export const WHO: readonly Word[] = [['지우는', 'Jiwoo'], ['민수는', 'Minsu'], ['유나는', 'Yuna'], ['하준이는', 'Hajun'], ['엄마는', 'Mom'], ['아빠는', 'Dad'], ['할머니는', 'Grandma'], ['나는', 'I'], ['우리는', 'we'], ['선생님은', 'the teacher']];
export const WHEN: readonly Word[] = [['어제', 'yesterday'], ['아침에', 'in the morning'], ['저녁에', 'in the evening'], ['밤에', 'at night'], ['일요일에', 'on Sunday'], ['지난주에', 'last week'], ['여름에', 'in the summer']];
export const WHERE: readonly Word[] = [['공원에서', 'in the park'], ['시장에서', 'at the market'], ['학교에서', 'at school'], ['집에서', 'at home'], ['도서관에서', 'at the library'], ['바닷가에서', 'at the beach'], ['가게에서', 'at the store'], ['숲에서', 'in the forest']];
export const HOW: readonly Word[] = [['빨간', 'red'], ['노란', 'yellow'], ['파란', 'blue'], ['하얀', 'white'], ['작은', 'small'], ['큰', 'big'], ['낡은', 'old'], ['예쁜', 'pretty']];
export const WHAT: readonly Word[] = [['공을', 'ball'], ['우산을', 'umbrella'], ['모자를', 'hat'], ['가방을', 'bag'], ['인형을', 'doll'], ['꽃을', 'flower'], ['그림을', 'picture'], ['의자를', 'chair'], ['상자를', 'box'], ['시계를', 'clock'], ['연을', 'kite'], ['책을', 'book']];
/** 줄기. 앞마디에서는 ‘고’, 뒷마디에서는 ‘다’가 붙는다 */
export const DID: readonly Word[] = [['샀', 'bought'], ['팔았', 'sold'], ['골랐', 'chose'], ['찾았', 'found'], ['보았', 'saw'], ['잃어버렸', 'lost'], ['그렸', 'drew'], ['만들었', 'made'], ['숨겼', 'hid']];

/** 한 마디: 누가 [언제] [어디서] [어떤] 무엇을 했다. 표의 번호. 없는 자리는 null */
export type Clause = readonly [who: number, when: number | null, where: number | null, how: number | null, what: number, did: number];
export interface Pair {
	ko: string[]; en: string[];
	/** 한국어 낱말마다 그 뜻이 담긴 영어 낱말의 자리 */
	at: number[];
}
/** 가린 낱말 */
export const COVER = '■';

export function say(cs: readonly Clause[]): Pair {
	const ko: string[] = [], en: string[] = [], at: number[] = [];
	cs.forEach(([s, t, p, a, o, v], i) => {
		if (i) en.push('and');
		en.push(...WHO[s][1].split(' ')); const who = en.length - 1; en.push(DID[v][1]);
		const noun = [...(a === null ? [] : [HOW[a][1]]), WHAT[o][1]]; en.push(/^[aeiou]/.test(noun[0]) ? 'an' : 'a', ...noun);
		const what = en.length - 1; let where = 0, when = 0;
		if (p !== null) { en.push(...WHERE[p][1].split(' ')); where = en.length - 1; }
		if (t !== null) { en.push(...WHEN[t][1].split(' ')); when = en.length - 1; }
		ko.push(WHO[s][0]); at.push(who);
		if (t !== null) { ko.push(WHEN[t][0]); at.push(when); }
		if (p !== null) { ko.push(WHERE[p][0]); at.push(where); }
		if (a !== null) { ko.push(HOW[a][0]); at.push(what - 1); }
		ko.push(WHAT[o][0], DID[v][0] + (i === cs.length - 1 ? '다' : '고')); at.push(what, who + 1);
	});
	return { ko, en, at };
}
/** 두 마디 열두 낱말짜리 문장을 n낱말로 줄인다. 6낱말까지는 앞마디만 쓰고, 그 뒤로는 앞마디부터 채운다 */
export function cut(full: readonly Clause[], n: number): Clause[] {
	const some = ([s, t, p, a, o, v]: Clause, k: number): Clause => [s, k > 5 ? t : null, k > 4 ? p : null, k > 3 ? a : null, o, v];
	return n <= 6 ? [some(full[0], n)] : [some(full[0], Math.min(6, n - 3)), some(full[1], Math.max(3, n - 6))];
}
export const LONG = 12, SHORT = 3;

/** 문장으로 읽히게 첫 글자를 크게 */
export const upper = (w: string) => w[0].toUpperCase() + w.slice(1);

export interface Written {
	words: string[];
	/** 쓴 낱말에 준 확률 */
	p: number[];
	/** 쓴 낱말마다 원문의 낱말들을 본 비율. 어텐션이 없으면 비어 있다 */
	looks: number[][];
	/** 비율로 바꾸기 전의 점수(물음과 이름표를 곱해 더한 것) */
	scores: number[][];
	/** 쓴 낱말마다 비율만큼 섞은 숫자 줄 */
	mixed: number[][];
}
export interface File { ko: string[]; en: string[]; net: Packed }

export class Net {
	readonly cells: number;
	readonly att: boolean;
	private w: Record<string, T>;
	private ko: readonly string[]; private en: readonly string[];
	constructor(ko: readonly string[], en: readonly string[], packed: Packed) {
		this.ko = ko; this.en = en; this.w = unpack(packed); this.cells = this.w['read.weight_hh_l0'].shape[1]; this.att = 'q.weight' in this.w;
	}
	get count() { return Object.values(this.w).reduce((s, t) => s + t.n, 0); }
	private vec(name: 'ko' | 'en', i: number) { const { data, shape: [, d] } = this.w[name + '.weight']; return Array.from(data.subarray(i * d, (i + 1) * d)); }
	private lin(name: string, x: readonly number[]): number[] {
		const { data, shape: [n, m] } = this.w[name + '.weight'], b = this.w[name + '.bias']?.data, y = new Array<number>(n);
		for (let i = 0; i < n; i++) { let s = b ? b[i] : 0; for (let j = 0; j < m; j++) s += data[i * m + j] * x[j]; y[i] = s; }
		return y;
	}
	/** 문이 달린 순환 칸(GRU). 새 낱말 x 를 보고 숫자 줄 h 를 고쳐 쓴다 */
	private gru(name: 'read' | 'write', x: readonly number[], h: readonly number[]): number[] {
		const W = this.w[name + '.weight_ih_l0'].data, U = this.w[name + '.weight_hh_l0'].data, a = this.w[name + '.bias_ih_l0'].data, b = this.w[name + '.bias_hh_l0'].data, H = h.length, E = x.length;
		const fx = (r: number) => { let s = a[r]; for (let j = 0; j < E; j++) s += W[r * E + j] * x[j]; return s; }, fh = (r: number) => { let s = b[r]; for (let j = 0; j < H; j++) s += U[r * H + j] * h[j]; return s; };
		return h.map((old, i) => { const r = sigmoid(fx(i) + fh(i)), z = sigmoid(fx(H + i) + fh(H + i)), n = Math.tanh(fx(2 * H + i) + r * fh(2 * H + i)); return (1 - z) * n + z * old; });
	}
	/** 읽는 쪽. 낱말을 하나 읽을 때마다의 숫자 줄 */
	read(ko: readonly string[]): number[][] {
		let h: number[] = new Array(this.cells).fill(0);
		return ko.map((w) => { const i = this.ko.indexOf(w); if (i < 0) throw new Error('모르는 낱말: ' + w); return (h = this.gru('read', this.vec('ko', i), h)); });
	}
	/** 쓰는 쪽. 넘겨받은 한 줄(line)로 시작해 끝 표시가 나올 때까지 한 낱말씩 쓴다 */
	write(line: readonly number[], rows: readonly (readonly number[])[] = [], max = 24): Written {
		let s: number[] = [...line], last = this.en.length;
		const out: Written = { words: [], p: [], looks: [], scores: [], mixed: [] }, keys = this.att ? rows.map((r) => this.lin('k', r)) : [];
		for (let t = 0; t < max; t++) {
			s = this.gru('write', [...this.vec('en', last), ...line], s);
			let top = s, eye: { a: number[]; z: number[]; m: number[] } | null = null;
			if (this.att) {
				const q = this.lin('q', s), z = keys.map((k) => k.reduce((u, v, i) => u + v * q[i], 0)), a = softmax(z), m = line.map((_, i) => rows.reduce((u, r, j) => u + a[j] * r[i], 0));
				eye = { a, z, m }; top = this.lin('mix', [...s, ...m]).map(Math.tanh);
			}
			const p = softmax(this.lin('out', top)); last = argmax(p);
			if (last === 0) break;
			out.words.push(this.en[last]); out.p.push(p[last]);
			if (eye) { out.looks.push(eye.a); out.scores.push(eye.z); out.mixed.push(eye.m); }
		}
		return out;
	}
}

export type Kind = 'who' | 'did' | 'how' | 'what' | 'where' | 'when' | 'a' | 'and' | 'etc';
/** 뜻 하나를 이루는 영어 낱말들. ‘in the park’는 한 덩어리다. from–to 는 문장에서의 자리 */
export interface Phrase { text: string; kind: Kind; from: number; to: number }
const TABLE: readonly (readonly [Kind, readonly Word[]])[] = [['who', WHO], ['did', DID], ['how', HOW], ['what', WHAT], ['where', WHERE], ['when', WHEN]];
const LIST = [...TABLE.flatMap(([kind, t]) => t.map((w) => ({ kind, words: w[1].split(' ') }))), { kind: 'a' as Kind, words: ['a'] }, { kind: 'a' as Kind, words: ['an'] }, { kind: 'and' as Kind, words: ['and'] }].sort((a, b) => b.words.length - a.words.length);
/** 덩어리의 앞부분을 이렇게 썼을 때 이어질 수 있는 낱말들. on 다음은 Sunday 하나뿐이다 */
export const follow = (start: readonly string[]) => [...new Set(LIST.filter((l) => l.words.length > start.length && start.every((w, k) => l.words[k] === w)).map((l) => l.words[start.length]))];
export function phrases(words: readonly string[]): Phrase[] {
	const out: Phrase[] = [];
	for (let i = 0; i < words.length; ) {
		const m = LIST.find((l) => l.words.every((w, k) => words[i + k] === w)), n = m?.words.length ?? 1;
		out.push({ text: words.slice(i, i + n).join(' '), kind: m?.kind ?? 'etc', from: i, to: i + n }); i += n;
	}
	return out;
}
/** 쓴 덩어리와 바른 덩어리를 고칠 곳이 가장 적게 짝지은 것. 갈래가 다른 것끼리는 짝짓지 않는다. 어느 한쪽이 없으면 null */
export interface Slot { got: Phrase | null; want: Phrase | null; ok: boolean }
export function slots(got: readonly string[], want: readonly string[]): Slot[] {
	const a = phrases(got), b = phrases(want), n = a.length, m = b.length;
	/* a 와 an 은 뒤에 오는 낱말을 따라가므로 다르다고 치지 않는다 */
	const same = (p: Phrase, q: Phrase) => p.text === q.text || (p.kind === 'a' && q.kind === 'a'), swap = (i: number, j: number) => (same(a[i - 1], b[j - 1]) ? 0 : a[i - 1].kind === b[j - 1].kind ? 1.25 : 9);
	const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
	for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + swap(i, j), D[i - 1][j] + 1, D[i][j - 1] + 1);
	const out: Slot[] = [];
	for (let i = n, j = m; i || j; ) {
		if (i && j && D[i][j] === D[i - 1][j - 1] + swap(i, j)) { i--; j--; out.push({ got: a[i], want: b[j], ok: same(a[i], b[j]) }); }
		else if (i && D[i][j] === D[i - 1][j] + 1) { i--; out.push({ got: a[i], want: null, ok: false }); }
		else { j--; out.push({ got: null, want: b[j], ok: false }); }
	}
	return out.reverse();
}
/** 한국어 낱말마다 제대로 옮겼는가 (그 뜻을 담은 덩어리가 제자리에 있는가) */
export function check(s: readonly Slot[], pair: Pair): boolean[] {
	const w = s.filter((q) => q.want);
	return pair.at.map((k) => w.find((q) => q.want!.from <= k && k < q.want!.to)!.ok);
}
