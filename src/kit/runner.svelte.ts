/* 한 단계씩 / 계속 / 멈춤 / 처음으로. 모든 시뮬레이션의 실행 방식이 같다. */
export interface RunnerOptions {
	/** 한 단계 계산. 더 할 일이 없으면 false 를 돌려준다 */
	step: () => boolean | void;
	reset?: () => void;
	/** 1초에 몇 단계 (기본 2). 60보다 크면 한 화면에 여러 단계를 계산한다 */
	rate?: number;
	/** 이 단계 수에서 저절로 멈춘다 */
	max?: number;
}
export class Runner {
	playing = $state(false);
	count = $state(0);
	done = $state(false);
	rate = $state(2);
	#o: RunnerOptions;
	#raf = 0;
	#last = 0;
	#acc = 0;
	constructor(o: RunnerOptions) { this.#o = o; if (o.rate) this.rate = o.rate; }

	/** 계산만 한 번 (재생 중이면 멈추고) */
	step = () => { this.pause(); this.#one(); };
	#one() {
		if (this.done) return;
		const more = this.#o.step();
		this.count++;
		if (more === false || (this.#o.max && this.count >= this.#o.max)) { this.done = true; this.pause(); }
	}
	/** 보여 주지 않고 n단계를 한꺼번에 */
	skip = (n: number) => { this.pause(); for (let i = 0; i < n && !this.done; i++) this.#one(); };
	play = () => {
		if (this.playing || this.done || typeof requestAnimationFrame === 'undefined') return;
		this.playing = true;
		this.#last = performance.now();
		this.#acc = 1; // 누르자마자 첫 단계가 보이게
		const loop = (t: number) => {
			if (!this.playing) return;
			const dt = Math.min(0.1, (t - this.#last) / 1000);
			this.#last = t;
			this.#acc += dt * this.rate;
			/* 느린 기기에서는 밀린 단계를 한 화면에 몰아 하지 않는다. 20 ms 가 넘으면 다음 화면으로 넘기고, 못 한 만큼은 천천히 간다 */
			let guard = 0;
			const began = performance.now();
			while (this.#acc >= 1 && this.playing && guard++ < 400) { this.#acc -= 1; this.#one(); if (performance.now() - began > 20) { this.#acc = Math.min(this.#acc, 1); break; } }
			if (this.playing) this.#raf = requestAnimationFrame(loop);
		};
		this.#raf = requestAnimationFrame(loop);
	};
	pause = () => { this.playing = false; if (this.#raf) cancelAnimationFrame(this.#raf); this.#raf = 0; };
	toggle = () => (this.playing ? this.pause() : this.play());
	reset = () => { this.pause(); this.count = 0; this.done = false; this.#acc = 0; this.#o.reset?.(); };
	/** 처음부터 다시 재생 */
	restart = () => { this.reset(); this.play(); };
}
