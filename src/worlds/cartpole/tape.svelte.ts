/* 배우는 과정을 보여 주는 법. 다섯 편이 똑같이 쓴다.

   배우는 쪽(Pupil)은 go() 로 한 걸음 겪고 배우며 한 판이 끝나면 true 를 돌려준다. save() 는 지금 배운 것을 베껴 둔 것이다.
   Tape 는 판이 끝날 때마다 save() 를 적어 두는 테이프다. 계산은 화면을 그리는 사이사이에 조금씩 한다. 그래서 어느 판으로든 되돌아가 볼 수 있다.
   Lesson 은 지금 몇 판까지 배운 모습을 보고 있는지(n)와 재생 단추(run)를 맡는다.

   const tape = new Tape(new Dqn(seed), 150);
   const lesson = new Lesson(() => [tape], 150, () => ride.auto());   셋째는 단추로 배우기를 시작할 때 할 일(없어도 된다)
   tape.at[lesson.n]          n 판을 배운 뒤의 모습 (0 은 배우기 전)
   tape.out                   판마다 버틴 시간(초). 계산이 끝난 데까지
   lesson.run                 <Player run={lesson.run} play="학습시키기" step="한 판" />
   lesson.rush()              설정을 바꾼 뒤 처음부터 되도록 빨리 끝까지. rush(61) 이면 끝까지 계산하고 나서 61판을 배운 때로 간다
   lesson.seek(n)             그 판으로 간다 (Rounds 의 주황 점을 끌면 부른다)
   넷째 { one, pace }          one(n): ‘한 판’을 눌러 n 판째를 배운 때 할 일(예: 그 판을 ride.replay 로 보여 주기). pace(n): 1초에 몇 판씩 보여 줄까 */
import { Runner } from '#kit/runner.svelte.ts';

export interface Pupil<T> { go(): boolean; readonly out: readonly number[]; save(): T }

export class Tape<T> {
	readonly at: T[];
	out = $state.raw<readonly number[]>([]);
	readonly total: number;
	#p: Pupil<T>;
	constructor(p: Pupil<T>, total: number) { this.#p = p; this.total = total; this.at = [p.save()]; }
	/** 계산이 끝난 판 수 */
	get ready() { return this.at.length - 1; }
	/** until 판까지, 길어도 ms 동안 배운다 */
	work(ms: number, until = this.total) {
		const p = this.#p, end = performance.now() + ms, most = Math.min(until, this.total), from = this.ready;
		for (let i = 1; this.ready < most; i++) { if (p.go()) this.at.push(p.save()); if (i % 40 === 0 && performance.now() > end) break; }
		if (this.ready > from) this.out = p.out.slice(0, this.ready);
	}
}

/** 1초에 몇 판씩 보여 줄까. 처음 몇 판은 천천히 */
const pace = (n: number) => Math.min(12, 2.5 + n * 0.22);

export class Lesson {
	/** 지금 보고 있는 모습: n 판을 배운 뒤 */
	n = $state(0);
	readonly total: number;
	readonly run: Runner;
	#tapes: () => readonly Pick<Tape<unknown>, 'ready' | 'work'>[];
	#begin?: () => void;
	#one?: (n: number) => void;
	#pace: (n: number) => number;
	#pos = 0;
	#rush = false;
	#goal = 0;
	constructor(tapes: () => readonly Pick<Tape<unknown>, 'ready' | 'work'>[], total: number, begin?: () => void, o: { one?: (n: number) => void; pace?: (n: number) => number } = {}) {
		this.#tapes = tapes; this.total = total; this.#begin = begin; this.#one = o.one; this.#pace = o.pace ?? pace;
		this.run = new Runner({ rate: 60, step: () => this.#step(), reset: () => { this.n = this.#pos = 0; this.#rush = false; } });
	}
	#step() {
		const T = this.#tapes(), least = () => Math.min(...T.map((t) => t.ready));
		if (this.run.count === 0 && !this.#rush) this.#begin?.();
		if (!this.run.playing) { this.#rush = false; for (const t of T) t.work(Infinity, this.n + 1); this.n = this.#pos = Math.min(this.total, this.n + 1); this.#one?.(this.n); }
		else {
			if (this.#rush) this.#pos = this.total; else this.#pos = Math.max(this.n, Math.min(this.#pos, this.n + 1)) + this.#pace(this.n) / 60;
			for (const t of T) t.work((this.#rush ? 13 : 8) / T.length, this.#rush ? this.total : Math.ceil(this.#pos) + 2);
			this.n = Math.min(this.total, Math.floor(this.#pos), least());
			if (this.#rush && this.n >= this.total && this.#goal < this.total) { this.seek(this.#goal); return true; }
		}
		return this.n < this.total;
	}
	rush = (goal = this.total) => { this.run.reset(); this.#rush = true; this.#goal = goal; this.run.play(); };
	/** 그 판으로 간다. 아직 계산하지 않은 판이면 계산이 끝난 데까지만 간다 */
	seek = (n: number) => {
		this.run.pause(); this.#rush = false;
		this.n = this.#pos = Math.max(0, Math.min(Math.round(n), ...this.#tapes().map((t) => t.ready)));
		this.run.count = this.n; this.run.done = this.n >= this.total;
	};
	/** 그 판까지 그 자리에서 계산하고 간다. 짧은 판이 이어지는 앞쪽에서만 쓴다 */
	jump = (n: number) => { for (const t of this.#tapes()) t.work(Infinity, n); this.seek(n); };
}

/** 최근 열 판의 평균. n 판을 마친 때의 값 */
export function recent(out: readonly number[], n: number, w = 10): number {
	const a = Math.max(0, n - w); let s = 0;
	for (let i = a; i < n; i++) s += out[i];
	return n > a ? s / (n - a) : 0;
}
