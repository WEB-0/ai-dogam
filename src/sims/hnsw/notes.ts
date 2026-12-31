/* 직접 지어낸 안내문 1,000장과 물음 200개. notes.json 은 tools/train/lookup_many.py, measured.json 은 tools/train/lookup_deep.mts 가 쓴다.
   지도 위의 자리는 안내문마다 만든 숫자 128개짜리 벡터를 평면에 눌러 편 것이다. 물음은 벡터가 가장 가까운 안내문 곁에 놓았다. */
import file from './notes.json';
import table from './measured.json';
import type { Net, Points } from './algo.ts';

export const WIDE = 1.75, COUNT = 1000;
const raw = atob(file.xy), xy = Array.from({ length: raw.length / 2 }, (_, i) => { const v = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8); return ((v > 32767 ? v - 65536 : v) / 32000) * WIDE; });
/** 안내문 1,000장이 지도에 놓인 자리. 가로 0–1.75, 세로 0–1 */
export const MAP: Points = { n: COUNT, dim: 2, x: Float64Array.from(xy.slice(0, 2 * COUNT)) };
/** 물음 200개가 지도에 놓인 자리 */
export const ASKS = file.asks.map((_, i) => [xy[2 * (COUNT + i)], xy[2 * (COUNT + i) + 1]]);
export const TOPICS = file.topics.map((t) => t[0]);
export const topicOf = (i: number) => file.notes[i][1];
const last = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0;
export const noteText = (i: number) => { const [p, t, v] = file.notes[i]; return `${file.places[p]} ${file.topics[t][0]}: ${file.topics[t][1].replace('{v}', v > 999 ? v.toLocaleString('en-US') : String(v))}`; };
export const askText = (k: number) => { const [p, t] = file.notes[file.asks[k]], w = file.places[p]; return file.topics[t][2].replace('{p}', w).replace('{은}', last(w) ? '은' : '는'); };
/** 물음 k 가 묻는 안내문 */
export const askOf = (k: number) => file.asks[k];
/** 갈래마다 안내문이 모인 자리의 한가운데 */
export const CENTERS = TOPICS.map((name, t) => { let x = 0, y = 0, n = 0; file.notes.forEach((q, i) => { if (q[1] === t) { x += xy[2 * i]; y += xy[2 * i + 1]; n++; } }); return { name, x: x / n, y: y / n }; });

/** 지도의 안내문을 이은 그물. build(MAP, rng(7), 8, 60) 과 같다 */
export const NET: Net = (() => {
	const level = Array.from(table.net.level, Number), top = Math.max(...level), links: number[][][] = Array.from({ length: top + 1 }, () => []), b = atob(table.net.links);
	let at = 0;
	const next = () => { const v = b.charCodeAt(at) | (b.charCodeAt(at + 1) << 8); at += 2; return v; };
	level.forEach((l, i) => { for (let c = 0; c <= l; c++) links[c][i] = Array.from({ length: next() }, next); });
	return { pts: MAP, M: 8, level, links, entry: table.net.entry, top };
})();
export interface Deep { miss: string[]; cost: number[] }
/** 물음 200개를 숫자 128개짜리 벡터로 찾은 결과. miss[후보 수 − 1] 은 물음마다 '.' 찾음 또는 'x' 놓침 */
export const VEC: Deep = table.vec, VEC_FLAT: Deep = table.vecFlat, ON_MAP: Deep = table.map, ON_MAP_FLAT: Deep = table.mapFlat;
/** 점이 천, 만, 십만, 백만 개일 때 재 본 점의 수 */
export const GROW = table.grow;
