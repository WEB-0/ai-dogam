/* 루뱅 알고리즘. 한 명씩 이웃의 무리로 옮겨 보고, 모듈성이 가장 많이 오르는 곳으로 옮긴다.
   더 옮길 사람이 없으면 무리를 점 하나로 접고 점으로 같은 일을 되풀이한다.
   group[사람] 은 무리의 이름표다. 이름표는 그 무리에 처음 혼자 있던 사람의 번호를 쓴다. */
import { connected, neighbors, type Line } from '../../worlds/karate/graph.ts';
import { rng } from '../../kit/rng.ts';

export interface Score {
	/** 모듈성 = 안쪽 줄의 비율 − 우연의 몫 */
	q: number;
	/** 양 끝이 같은 무리에 든 줄의 수 */
	inside: number;
	/** 우연의 몫: 친구 수는 그대로 두고 줄을 아무렇게나 이었을 때 안쪽에 들 비율 */
	chance: number;
}
export function modularity(lines: readonly Line[], group: readonly number[]): Score {
	const m = lines.length, ends = new Array<number>(group.length).fill(0);
	if (!m) return { q: 0, inside: 0, chance: 0 };
	let inside = 0;
	for (const [a, b] of lines) { if (group[a] === group[b]) inside++; ends[group[a]]++; ends[group[b]]++; }
	const chance = ends.reduce((s, d) => s + (d / (2 * m)) ** 2, 0);
	return { q: inside / m - chance, inside, chance };
}

export interface Option { /** 옮겨 볼 무리 */ to: number; /** 그 무리와 이어진 줄 */ lines: number; /** 그 무리 사람들의 친구 수를 더한 값 */ sum: number; /** 옮기면 모듈성이 달라지는 만큼 */ gain: number }
export interface Look {
	from: number;
	/** 옮길 사람(들)의 친구 수를 더한 값 */
	k: number;
	/** 지금 무리의 나머지 사람들과 이어진 줄, 그리고 그 사람들의 친구 수를 더한 값 */
	lines: number; sum: number;
	/** 이어진 무리마다 하나. 많이 오르는 차례, 같으면 이름표가 작은 차례 */
	options: Option[];
}
/** who 를 통째로 옮겨 보면 모듈성이 어떻게 달라지는가. who 는 한 명이거나, 접은 점 하나에 든 사람 모두다 */
export function look(lines: readonly Line[], group: readonly number[], who: readonly number[]): Look {
	const n = group.length, m = lines.length, from = group[who[0]], mine = new Uint8Array(n), link = new Int32Array(n), sum = new Int32Array(n);
	for (const i of who) mine[i] = 1;
	let k = 0;
	for (const [a, b] of lines) {
		if (mine[a]) k++; else sum[group[a]]++;
		if (mine[b]) k++; else sum[group[b]]++;
		if (mine[a] !== mine[b]) link[group[mine[a] ? b : a]]++;
	}
	/* 2m² 을 곱한 값은 정수라서 똑같이 오르는 두 곳을 정확히 가려낸다 */
	const whole = (g: number) => 2 * m * link[g] - k * sum[g], stay = whole(from), options: (Option & { up: number })[] = [];
	for (let g = 0; g < n; g++) if (g !== from && link[g]) { const up = whole(g) - stay; options.push({ to: g, lines: link[g], sum: sum[g], gain: up / (2 * m * m), up }); }
	options.sort((a, b) => b.up - a.up || a.to - b.to);
	return { from, k, lines: link[from], sum: sum[from], options: options.map(({ to, lines, sum, gain }) => ({ to, lines, sum, gain })) };
}

export type Kind = 'move' | 'fold' | 'end';
/** 화면에 보일 만한 일 하나. 옮겨도 오르지 않아 그대로 둔 사람은 passed 로 세기만 한다 */
export interface Event {
	kind: Kind;
	/** 몇 번 접었나 */
	level: number;
	/** 옮긴 사람(들)과 간 곳, 옮기기 전에 견주어 본 것 */
	who: number[]; to: number; look: Look | null;
	passed: number;
	/** 이 일이 끝난 뒤의 무리와 모듈성 */
	group: number[]; q: number;
	/** 접은 점의 이름표. 접지 않은 그림이면 null */
	dots: number[] | null;
}
export interface Trace { start: number[]; events: Event[]; group: number[]; q: number }

/**
 * start 를 주면 그 무리에서 이어서 옮긴다. 주지 않으면 모두 혼자에서 시작한다.
 * 살펴보는 차례는 친구가 적은 쪽부터(같으면 번호 차례)이고, order 를 주면 그 차례를 따른다.
 */
export function louvain(n: number, lines: readonly Line[], order: readonly number[] | null = null, start: readonly number[] | null = null): Trace {
	const alone = Array.from({ length: n }, (_, i) => i), first = start ? start.slice() : alone, events: Event[] = [];
	const deg = neighbors(n, lines).map((v) => v.length);
	let dots = alone, group = first.slice();
	const push = (e: Partial<Event> & Pick<Event, 'kind' | 'level' | 'passed'>) => events.push({ who: [], to: -1, look: null, dots: null, ...e, group, q: modularity(lines, group).q });
	for (let level = 0; ; level++) {
		const members = new Map<number, number[]>();
		for (const i of order ?? alone) { const d = dots[i]; if (members.has(d)) members.get(d)!.push(i); else members.set(d, [i]); }
		const turn = [...members.values()], weight = (v: readonly number[]) => v.reduce((s, i) => s + deg[i], 0);
		if (!order) turn.sort((a, b) => weight(a) - weight(b) || dots[a[0]] - dots[b[0]]);
		let passed = 0;
		for (let again = true; again; ) {
			again = false;
			for (const who of turn) {
				const v = look(lines, group, who), best = v.options[0];
				if (!best || best.gain <= 0) { passed++; continue; }
				group = group.slice();
				for (const i of who) group[i] = best.to;
				push({ kind: 'move', level, passed, who: [...who].sort((a, b) => a - b), to: best.to, look: v, dots: level ? dots : null });
				passed = 0; again = true;
			}
		}
		if (count(group) === turn.length) { push({ kind: 'end', level, passed }); return { start: first, events, group, q: events[events.length - 1].q }; }
		dots = group;
		push({ kind: 'fold', level, passed, dots });
	}
}
/** 저마다 친구 수는 그대로 두고 누구와 이어지는지만 아무렇게나 뒤섞은 연결망. 줄 둘을 골라 한쪽 끝을 맞바꾸는 일을 되풀이한다. 모두 한 덩어리로 이어져 있을 때 멈춘다 */
export function rewire(n: number, lines: readonly Line[], seed: number): Line[] {
	const r = rng(seed), out = lines.map(([a, b]) => [a, b] as [number, number]), key = (a: number, b: number) => Math.min(a, b) * n + Math.max(a, b), has = new Set(out.map(([a, b]) => key(a, b)));
	for (let swaps = 0; swaps < 20 * lines.length || !connected(n, out); ) {
		const p = out[r.int(out.length)], q = out[r.int(out.length)], [a, b] = p, [c, d] = r.next() < 0.5 ? q : [q[1], q[0]];
		if (new Set([a, b, c, d]).size < 4 || has.has(key(a, d)) || has.has(key(c, b))) continue;
		has.delete(key(a, b)); has.delete(key(c, d)); has.add(key(a, d)); has.add(key(c, b));
		p[1] = d; q[0] = c; q[1] = b; swaps++;
	}
	return out;
}
/** 가라테 동아리를 rewire 로 뒤섞은 연결망 1,000개(씨앗 1…1000)에 루뱅을 돌려 얻은 모듈성. from 부터 0.01 폭으로 나누어 센 것 */
export const MIXED = { runs: 1000, from: 0.24, counts: [2, 12, 51, 137, 229, 227, 160, 121, 40, 17, 4] } as const;
/** 무리의 수 */
export const count = (group: readonly number[]): number => new Set(group).size;
/** 아무렇게나 섞은 차례 */
export const shuffled = (n: number, seed: number): number[] => rng(seed).shuffle(Array.from({ length: n }, (_, i) => i));

const crowd = (group: readonly number[]): Map<number, number[]> => { const m = new Map<number, number[]>(); group.forEach((g, i) => { const v = m.get(g); if (v) v.push(i); else m.set(g, [i]); }); return m; };
/** 두 나눔에서 많이 겹치는 무리끼리 짝지었을 때, 짝이 아닌 무리로 간 사람들. 이름표가 달라도 같은 사람들이면 같은 무리로 본다 */
export function differ(old: readonly number[], now: readonly number[]): number[] {
	const pairs = new Map<string, number[]>(), mate = new Map<number, number>(), taken = new Set<number>();
	old.forEach((g, i) => { const k = `${g},${now[i]}`; pairs.set(k, [...(pairs.get(k) ?? []), i]); });
	for (const [i] of [...pairs.values()].sort((a, b) => b.length - a.length || a[0] - b[0])) if (!mate.has(old[i]) && !taken.has(now[i])) { mate.set(old[i], now[i]); taken.add(now[i]); }
	return old.flatMap((g, i) => (mate.get(g) === now[i] ? [] : [i]));
}
/**
 * 화면마다, 사람마다 칠할 색(0…4). 두 명 아래인 무리와 다섯 색이 모자라 못 칠한 무리는 −1.
 * 같은 무리는 화면이 바뀌어도 같은 색이다. memory 는 앞서 보이던 색이고, back 이면 마지막 화면을 그 색에 맞춘 뒤 거꾸로 물려준다.
 */
export function paint(groups: readonly (readonly number[])[], memory: readonly number[] = [], back = true): number[][] {
	const out = new Array<number[]>(groups.length);
	let hint = groups[0].map((_, i) => memory[i] ?? -1), kept = new Map<number, number>();
	for (let s = 0; s < groups.length; s++) {
		const t = back ? groups.length - 1 - s : s, big = [...crowd(groups[t])].filter(([, v]) => v.length > 2).sort((a, b) => b[1].length - a[1].length || a[0] - b[0]), now = new Map<number, number>(), used = new Set<number>();
		const give = (g: number, c: number) => { if (c >= 0 && !used.has(c) && !now.has(g)) { now.set(g, c); used.add(c); } };
		for (const [g] of big) give(g, kept.get(g) ?? -1);
		const votes = big.flatMap(([g, v]) => [0, 1, 2, 3, 4].map((c) => ({ g, c, n: v.filter((i) => hint[i] === c).length }))).filter((v) => v.n).sort((a, b) => b.n - a.n);
		for (const { g, c } of votes) give(g, c);
		for (const [g] of big) for (let c = 0; c < 5; c++) give(g, c);
		out[t] = hint = groups[t].map((g) => now.get(g) ?? -1);
		kept = now;
	}
	return out;
}

/** 뒤섞은 연결망을 놓을 자리. 두 사람 사이의 거리가 줄을 따라 건너가는 횟수에 가까워지도록 맞춘다. 가라테 동아리와 같은 범위(x ±1, y ±0.68)에 넣는다 */
export function layout(n: number, lines: readonly Line[]): [x: number, y: number][] {
	if (!connected(n, lines)) throw new Error('따로 떨어진 사람이 있다');
	const near = neighbors(n, lines);
	const hops = near.map((_, s) => { const d = new Array<number>(n).fill(0), seen = new Set([s]); let edge = [s]; for (let t = 1; edge.length; t++) { const next: number[] = []; for (const v of edge) for (const w of near[v]) if (!seen.has(w)) { seen.add(w); d[w] = t; next.push(w); } edge = next; } return d; });
	let p = hops.map((_, i) => [Math.cos(i * 2.4) * Math.sqrt(i + 1), Math.sin(i * 2.4) * Math.sqrt(i + 1)] as [number, number]);
	for (let t = 0; t < 150; t++) p = p.map(([x, y], i) => {
		let sx = 0, sy = 0, w = 0;
		p.forEach(([u, v], j) => { if (i === j) return; const d = hops[i][j], r = Math.hypot(x - u, y - v) || 1e-9, s = 1 / (d * d); sx += s * (u + (d * (x - u)) / r); sy += s * (v + (d * (y - v)) / r); w += s; });
		return [sx / w, sy / w];
	});
	/* 가장 길게 퍼진 쪽을 가로로 눕힌다 */
	const mid = (k: 0 | 1) => p.reduce((s, v) => s + v[k], 0) / n, mx = mid(0), my = mid(1);
	let xx = 0, yy = 0, xy = 0; for (const [x, y] of p) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
	const turn = 0.5 * Math.atan2(2 * xy, xx - yy), c = Math.cos(turn), s = Math.sin(turn);
	p = p.map(([x, y]) => [(x - mx) * c + (y - my) * s, (y - my) * c - (x - mx) * s]);
	const fit = () => { for (const [k, half] of [[0, 1], [1, 0.68]] as const) { const v = p.map((q) => q[k]), lo = Math.min(...v), hi = Math.max(...v); for (const q of p) q[k] = ((q[k] - lo) / (hi - lo || 1) - 0.5) * 2 * half; } };
	fit();
	/* 너무 가까운 두 사람은 밀어 벌린다 */
	for (let t = 0, hit = true; hit && t < 200; t++) {
		hit = false;
		for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
			const dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1], r = Math.hypot(dx, dy) || 1e-9, push = (0.18 - r) / 2;
			if (push > 0.001) { hit = true; const ux = (dx / r) * push, uy = (dy / r) * push; p[i][0] -= ux; p[i][1] -= uy; p[j][0] += ux; p[j][1] += uy; }
		}
		for (const q of p) { q[0] = Math.max(-1, Math.min(1, q[0])); q[1] = Math.max(-0.68, Math.min(0.68, q[1])); }
	}
	return p;
}
/** 접은 점을 놓을 자리. 무리의 한가운데(p)가 돌아가며 놓인 차례를 지키면서 타원 둘레에 고르게 벌린다. 그래서 어느 줄도 다른 점 위를 지나지 않는다 */
export function ring(p: readonly (readonly [number, number])[], w = 0.76, h = 0.5): [x: number, y: number][] {
	const k = p.length, mean = (j: 0 | 1) => p.reduce((s, v) => s + v[j], 0) / k, mx = mean(0), my = mean(1);
	const angle = p.map(([x, y]) => Math.atan2((y - my) / h, (x - mx) / w)), turn = angle.map((_, i) => i).sort((i, j) => angle[i] - angle[j]), step = (2 * Math.PI) / k;
	let c = 0, s = 0; turn.forEach((i, t) => { c += Math.cos(angle[i] - t * step); s += Math.sin(angle[i] - t * step); });
	const from = Math.atan2(s, c), out = new Array<[number, number]>(k);
	turn.forEach((i, t) => { out[i] = [w * Math.cos(from + t * step), h * Math.sin(from + t * step)]; });
	return out;
}
