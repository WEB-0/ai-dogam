/* 기억 칸의 색. 0 보다 크면 파랑, 작으면 자홍이고 0 에서 멀수록 짙다. 글자색은 칸 위에서 더 잘 보이는 쪽을 고른다 */
import { mix, type Colors } from '#kit';

export const tint = (c: Colors, v: number) => mix(c.paper, v >= 0 ? c.model : c.err, 0.85 * Math.min(1, Math.abs(v)));
const light = ([r, g, b]: readonly number[]) => [r, g, b].reduce((s, v, i) => { const u = v / 255; return s + [0.2126, 0.7152, 0.0722][i] * (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4); }, 0);
/** 검정과 흰색 가운데 더 잘 보이는 쪽. 이렇게 고르면 어떤 바탕에서도 대비가 4.5:1 을 넘는다 */
export const ink = (css: string) => (light(css.match(/\d+/g)!.map(Number)) + 0.05 > Math.sqrt(1.05 * 0.05) ? 'black' : 'white');
