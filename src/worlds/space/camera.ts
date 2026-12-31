/*
  모형의 둘레를 도는 카메라와, 사진을 찍은 자리들.
  az 는 위에서 내려다본 방향(도): 0 이 집 앞, 90 이 오른쪽, 180 이 뒤, 270 이 왼쪽. el 은 올려다본 높이(도).
*/
export interface Pose { az: number; el: number }
/** e 눈의 자리, r 오른쪽, u 위쪽, f 앞쪽(길이가 초점 거리). 화면의 (a, b) 를 지나는 빛줄기는 f + a·r + b·u 로 나간다. a 는 −ASPECT…ASPECT, b 는 −1…1 */
export interface Cam { e: Float64Array; r: Float64Array; u: Float64Array; f: Float64Array; /** 초점 거리 */ F: number }

/** 사진의 가로 ÷ 세로 */
export const ASPECT = 1.25;
/** 모형 한가운데에서 카메라까지의 거리 */
export const FAR = 3.5;
/** 카메라가 바라보는 자리의 높이 */
export const AIM = 0.17;
const FOCAL = 1 / Math.tan((17.3 * Math.PI) / 180);

export function orbit({ az, el }: Pose): Cam {
	const a = (az * Math.PI) / 180, b = (el * Math.PI) / 180, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
	return {
		e: Float64Array.of(FAR * sa * cb, -FAR * ca * cb, AIM + FAR * sb),
		r: Float64Array.of(ca, sa, 0),
		u: Float64Array.of(-sa * sb, ca * sb, cb),
		f: Float64Array.of(-sa * cb * FOCAL, ca * cb * FOCAL, -sb * FOCAL),
		F: FOCAL
	};
}
/** 화면의 자리 (가로 0…1, 세로 0…1) 로 나가는 빛줄기의 방향 (길이 1) */
export function rayAt(c: Cam, sx: number, sy: number): [number, number, number] {
	const a = (2 * sx - 1) * ASPECT, b = 1 - 2 * sy, d = [0, 1, 2].map((i) => c.f[i] + a * c.r[i] + b * c.u[i]), l = Math.hypot(...d);
	return [d[0] / l, d[1] / l, d[2] / l];
}
/** 두 방향 사이의 각도 (도). 0…180 */
export const apart = (a: Pose, b: Pose) => {
	const k = Math.PI / 180, c = Math.sin(a.el * k) * Math.sin(b.el * k) + Math.cos(a.el * k) * Math.cos(b.el * k) * Math.cos((a.az - b.az) * k);
	return Math.acos(Math.max(-1, Math.min(1, c))) / k;
};
export const wrap = (az: number) => ((az % 360) + 360) % 360;
/** 그 방향을 부르는 말 */
export const side = (az: number) => ['앞', '오른쪽 앞', '오른쪽', '오른쪽 뒤', '뒤', '왼쪽 뒤', '왼쪽', '왼쪽 앞'][Math.round(wrap(az) / 45) % 8];
/** 카메라를 올리고 내릴 수 있는 높이(도) */
export const LOW = 5, TOP = 70;
