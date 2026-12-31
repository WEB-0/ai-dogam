/* 홀트-윈터스 지수평활(더하기 꼴).
   값을 높이 + 기울기 + 되풀이되는 무늬로 나누고, 새 값이 올 때마다 셋을 조금씩 고친다. */

export interface Weights { /** 높이 */ alpha: number; /** 기울기 */ beta: number; /** 무늬 */ gamma: number }
export interface State { level: number; slope: number; /** 되풀이 한 번의 무늬. t % m 번째가 그 시각의 몫 */ season: Float64Array }

/** 값 y 하나를 보고 셋을 고친다. 보기 전에 말했을 예측을 돌려준다 */
export function update(st: State, y: number, i: number, w: Weights): number {
	const old = st.season[i], guess = st.level + st.slope;
	const level = w.alpha * (y - old) + (1 - w.alpha) * guess;
	st.slope = w.beta * (level - st.level) + (1 - w.beta) * st.slope;
	st.season[i] = w.gamma * (y - guess) + (1 - w.gamma) * old;
	st.level = level;
	return guess + old;
}

export interface Run {
	/** 되풀이 길이 */ m: number;
	/** 시각마다 고친 뒤의 높이, 기울기, 무늬 */ level: Float64Array; slope: Float64Array; season: Float64Array;
	/** 한 시간 전까지만 보고 말한 예측. 처음 잡는 구간은 비어 있다 */ said: Float64Array;
	/** 그 시각의 무늬를 빼고 본 값 y − s */ bare: Float64Array;
}

/** 처음 warm 시간의 평균으로 높이와 무늬를 잡고, 그다음부터 한 시간씩 고쳐 나간다 */
export function smooth(y: ArrayLike<number>, m: number, w: Weights, warm = 168): Run {
	const n = y.length, level = new Float64Array(n), slope = new Float64Array(n), season = new Float64Array(n), bare = new Float64Array(n), said = new Float64Array(n).fill(NaN);
	const st: State = { level: 0, slope: 0, season: new Float64Array(m) };
	for (let t = 0; t < warm; t++) st.level += y[t] / warm;
	for (let t = 0; t < warm; t++) st.season[t % m] += (y[t] - st.level) / (warm / m);
	for (let t = 0; t < warm; t++) { level[t] = st.level; season[t] = st.season[t % m]; bare[t] = y[t] - season[t]; }
	for (let t = warm; t < n; t++) {
		const i = t % m;
		bare[t] = y[t] - st.season[i];
		said[t] = Math.max(0, update(st, y[t], i, w));
		level[t] = st.level; slope[t] = st.slope; season[t] = st.season[i];
	}
	return { m, level, slope, season, said, bare };
}

/** now 시각 바로 앞까지의 값만 보고 앞으로 H 시간을 말한다. 대여 수는 0보다 작을 수 없으므로 0에서 자른다 */
export function ahead(r: Run, now: number, H: number): Float64Array {
	const out = new Float64Array(H), t = now - 1;
	for (let h = 1; h <= H; h++) out[h - 1] = Math.max(0, r.level[t] + h * r.slope[t] + r.season[t + h - r.m * Math.ceil(h / r.m)]);
	return out;
}

/** 지금의 높이 가운데 열에 아홉을 정한 최근 값의 개수. 값마다 몫이 α, α(1−α), α(1−α)² … 로 줄어든다 */
export const memory = (alpha: number) => (alpha >= 1 ? 1 : Math.ceil(Math.log(0.1) / Math.log(1 - alpha)));
