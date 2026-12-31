/*
  ‘모델 경량화’의 편들이 함께 쓰는 것. 지식 증류, 양자화, 전문가 혼합, KV 캐시, 추측 디코딩.

  Ledger.svelte  크기, 계산한 양, 맞힌 비율 세 숫자를 견주는 표. 다섯 편 모두 그림의 맨 아래에 둔다. 쓰는 법은 그 파일의 머리말에.
  Sheet.svelte   숫자 그림 여러 장을 0…9 열 줄로 세운 시험지. 틀린 그림이 자홍색이 된다. 쓰는 법은 그 파일의 머리말에.
  byDigit        시험지에 놓을 그림을 숫자마다 골라 늘어놓는다
  share          기준의 몇 배, 몇 분의 1인지를 짧은 말로
*/
import { fmt, int } from '../../kit/format.ts';

/** v 가 base 의 몇 배인지 짧게. ‘21분의 1’, ‘0.4배’, ‘3배’. 같거나 잴 수 없으면 빈 글자 */
export function share(v: number, base: number): string {
	if (!(base > 0) || !(v > 0) || v === base) return '';
	const r = v / base, n = Math.round(1 / r);
	/* 딱 떨어지지 않는 작은 수(2.5분의 1)는 ‘몇 분의 1’로 적으면 크게 틀리므로 배로 적는다 */
	if (n >= 2 && Math.abs(1 / r / n - 1) < 0.06) return `${int(n)}분의 1`;
	const near = Math.round(r);
	return near >= 2 && Math.abs(r / near - 1) < 0.02 ? `${int(near)}배` : `${fmt(r, r < 0.1 || (r > 0.95 && r < 1.05) ? 2 : 1)}배`;
}

/** 숫자 0…9 를 왼쪽부터 세우고, 숫자마다 앞에서부터 rows×wide 장을 놓는다. [줄][칸] 이 그림의 번호. wide 는 숫자 하나가 차지하는 칸 수 */
export function byDigit(labels: readonly number[], rows: number, wide = 1): number[][] {
	const of = Array.from({ length: 10 }, (_, d) => labels.flatMap((l, i) => (l === d ? [i] : [])));
	return Array.from({ length: rows }, (_, r) => of.flatMap((ids) => Array.from({ length: wide }, (_, k) => ids[r * wide + k] ?? -1)));
}
