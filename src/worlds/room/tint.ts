import { alpha, type Colors } from '#kit';
/** −1…1 의 값을 칸의 바탕색으로. 0보다 크면 파랑, 작으면 자홍. 위에 적은 먹색 숫자가 읽히도록 가장 진해도 절반만 칠한다 */
export const tint = (c: Colors, v: number, most = 0.56) => alpha(v < 0 ? c.err : c.model, Math.min(1, Math.abs(v)) * most);
