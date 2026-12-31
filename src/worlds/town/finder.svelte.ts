/* 지도 위에서 한 칸씩 길을 찾아가는 상태. 세 시뮬레이션이 함께 쓴다. */
import { Runner } from '#kit';
import { begin, expand, HOME_TOWN, type Snapshot, type Town, type Way } from './search';

export class Finder {
	town = $state.raw<Town>(HOME_TOWN);
	snap = $state.raw<Snapshot>(begin(HOME_TOWN));
	brush = $state(2);
	private wait: number[] = [HOME_TOWN.start];
	run: Runner;

	constructor(private how: () => { way: Way; w?: number }, rate = 14) {
		this.run = new Runner({
			rate,
			step: () => { const { way, w } = how(); this.snap = expand(this.town, this.snap, this.wait, way, w ?? 0); return this.snap.path === undefined; },
			reset: () => this.clear()
		});
	}
	private clear() { this.snap = begin(this.town); this.wait = [this.town.start]; }
	/** 지도가 바뀌면 처음부터 다시 */
	edit = (t: Town) => { this.town = t; this.run.reset(); };
	/** 단번에 끝까지 */
	finish = () => { this.run.reset(); this.run.skip(this.town.rows * this.town.cols + 1); };
}
