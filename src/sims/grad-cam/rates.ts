/* tools/train/gradcam_rates.mts 가 만든 파일. 물건 여섯 가지(CLASSES 의 차례)마다 맞힌 답의 수와, 확률의 합 */
export interface Rate { right: number; on: number; before: number; dark: number; any: number }
export const RATES: readonly Rate[] = [{"right":483,"on":476,"before":478.1,"dark":426.2,"any":473.3},{"right":335,"on":235,"before":292.3,"dark":171.6,"any":284.6},{"right":244,"on":227,"before":232.8,"dark":62.7,"any":214.8},{"right":213,"on":173,"before":188.1,"dark":80.8,"any":177.9},{"right":332,"on":319,"before":331.7,"dark":238.2,"any":331.4},{"right":201,"on":198,"before":199.6,"dark":158.2,"any":189.7}];
/** 앞의 6장만 센 것. 시험이 다시 세어 견준다 */
export const FIRST: readonly Rate[] = [{"right":6,"on":6,"before":5.8,"dark":4.8,"any":5.8},{"right":3,"on":1,"before":2.2,"dark":1.3,"any":2},{"right":4,"on":4,"before":3.9,"dark":0.5,"any":3.9},{"right":2,"on":2,"before":1.8,"dark":0.4,"any":1.8},{"right":4,"on":4,"before":4,"dark":4,"any":4},{"right":3,"on":3,"before":3,"dark":2.1,"any":2.1}];
