/*
  tools/train/mobilenet.py 가 재어 적은 숫자. 손으로 고치지 않는다.
  학습에 쓰지 않은 MNIST 시험 그림 10,000장에서 맞힌 비율(0…1). 씨앗 5개로 따로 배웠다.
*/
/** seed 화면에 실은 모델의 씨앗, shown 그 모델의 정답률, mean·low·high 씨앗 5개의 평균·최저·최고, warped 굵기·회전·크기·자리를 크게 바꾼 그림에서의 평균 */
export const accuracy = {
	full: { seed: 0, shown: 0.9805, mean: 0.98, low: 0.9787, high: 0.9807, warped: 0.9171 },
	split: { seed: 4, shown: 0.9645, mean: 0.9641, low: 0.9605, high: 0.9664, warped: 0.8579 }
} as const;
/** 보통 합성곱 모델을 가운데 놓인 원래 그림만으로 배우게 하고, 시험 그림을 0…8칸 옆으로 옮겼을 때의 정답률 평균. CNN 편의 그래프에 쓴다 */
export const still_shift = [0.983, 0.9817, 0.98, 0.978, 0.9746, 0.9643, 0.9446, 0.9107, 0.8566] as const;
/** 화면에 실은 두 모델에 가로세로 side 칸짜리 그림을 넣고 PyTorch 2.15.0 로 한 장을 읽는 시간을 잰 것(밀리초, 인텔 서버의 코어 하나) */
export const clock = { side: 224, full: 1.26, split: 1.18 } as const;
