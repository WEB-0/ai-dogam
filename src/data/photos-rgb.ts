/*
  photos.ts 의 사진 다섯 장을 96×96 컬러 값 그대로 담은 것. 184KB라서 색이 필요한 화면만 부르도록 따로 두었다.
  scikit-image 가 나눠 주는 시험용 사진 (CC0 또는 공공 영역). 사진마다의 출처는 photos.ts 의 PHOTOS 에 있다.
*/
import RGB from './photos/rgb96.json';
import { toBytes, type PhotoName } from './photos';
export { PHOTO_SOURCE } from './photos';

/** 96×96 컬러 사진. 0…1 값 27,648개. 점마다 빨강·초록·파랑 차례 (부품 Pixels 의 mode="rgb" 에 그대로 넣는다). 부를 때마다 새 배열을 준다 */
export const rgb96 = (name: PhotoName): Float32Array => Float32Array.from(toBytes(RGB[name]), (v) => v / 255);
