/* 같은 실험을 씨앗만 바꿔 여러 번 되풀이해 센다. 화면이 멈추지 않도록 한 번에 8ms 어치씩 나누어 계산한다. */
export class Trials<T> {
	/** 지금까지 나온 결과. i 번째 실험의 결과가 got[i] 에 있다 */
	got = $state.raw<T[]>([]);
	busy = $state(false);
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** job(0) … job(total − 1) 을 차례로 계산한다. 앞서 하던 것은 버린다 */
	start = (job: (i: number) => T, total: number) => {
		this.stop();
		this.got = [];
		this.busy = true;
		const some = () => {
			const t0 = performance.now(), next = this.got.slice();
			while (next.length < total && performance.now() - t0 < 8) next.push(job(next.length));
			this.got = next;
			if (next.length < total) this.#timer = setTimeout(some, 0);
			else this.busy = false;
		};
		this.#timer = setTimeout(some, 0);
	};
	stop = () => { clearTimeout(this.#timer); this.busy = false; };
	clear = () => { this.stop(); this.got = []; };
}

/** 화면에 들어왔을 때 한 번 알려 준다. <div {@attach shown(() => …)}> */
export const shown = (then: () => void) => (node: Element) => {
	const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); then(); } }, { rootMargin: '200px' });
	io.observe(node);
	return () => io.disconnect();
};
