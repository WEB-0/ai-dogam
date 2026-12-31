import { fmt } from '../../kit/format.ts';
/** 믿음의 정도를 글자로. 0과 100에 바짝 붙을수록 소수 자리를 늘리고, 정말 0이나 1일 때만 0%·100% 라고 쓴다.
    소수 계산이 1로 뭉개질 만큼 1에 가까운 값은 부르는 쪽에서 open 으로 감싸 ‘거의 100%’로 보이게 한다 */
export function sure(p: number): string {
	if (!Number.isFinite(p)) return '–';
	if (p <= 0) return '0%';
	if (p >= 1) return '100%';
	const far = Math.min(p, 1 - p);
	if (far < 0.0001) return p < 0.5 ? '거의 0%' : '거의 100%';
	return fmt(p * 100, far < 0.001 ? 2 : far < 0.01 ? 1 : 0) + '%';
}
/** 결코 0이나 1이 될 수 없는 믿음을 소수 계산이 뭉개지 않게 한다 */
export const open = (p: number): number => Math.min(1 - 1e-12, Math.max(1e-12, p));
