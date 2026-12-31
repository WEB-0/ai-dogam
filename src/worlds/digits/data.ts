/*
  손글씨 숫자 그림. MNIST 에서 골라 4비트(16단계)로 줄였다.
  출처: MNIST (Yann LeCun, Corinna Cortes), CC BY-SA 3.0. 줄인 자료 네 파일도 같은 조건으로 나눈다. 만드는 법은 tools/train/digits.py

  묶음마다 파일이 따로 있어서 쓰는 것만 import 하면 그 파일만 내려받는다. 나중에 받으려면 그 파일을 직접 부른다:
    const { digits28 } = await import('../../worlds/digits/digits28');
  부를 때마다 새로 풀어 주므로 한 번 불러 두고 쓴다. 고쳐 써도 다른 화면에 번지지 않는다.
  네 묶음 모두 열 장마다 0…9 가 한 번씩 (섞인 차례로) 나온다. 앞에서 10·50·100장만 잘라 써도 숫자마다 수가 같다.
  시험 그림(digits28, digits8)과 학습 그림(train28, train8)은 겹치지 않는다.
*/
export const SOURCE = 'MNIST 손글씨 숫자에서 골라 줄임 (Yann LeCun·Corinna Cortes, CC BY-SA 3.0)';

/** 28×28 시험 그림 600장. 숫자마다 60장 (307KB) */
export { digits28 } from './digits28.ts';
/** 28×28 학습 그림 200장. 숫자마다 20장. 화면에서 직접 가르칠 때 쓴다 (103KB) */
export { train28 } from './train28.ts';
/** 8×8 시험 그림 1,000장. 숫자마다 100장. 앞의 600장은 digits28 의 같은 번호 그림을 줄인 것이다 (43KB) */
export { digits8 } from './digits8.ts';
/** 8×8 학습 그림 200장. train28 의 같은 번호 그림을 줄인 것이다 (9KB) */
export { train8 } from './train8.ts';
export { one, shrink, type Digits } from './image.ts';
