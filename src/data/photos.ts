/*
  사진 다섯 장을 정사각형으로 잘라 줄인 것. 누구나 자유롭게 쓸 수 있는 사진만 골랐다.
  scikit-image 0.25.2 가 나눠 주는 시험용 사진 (CC0 또는 공공 영역). 사진마다의 출처는 PHOTOS 의 credit 에 있다.
  https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data · 줄인 스크립트는 tools/train/data_photos.py

  쓰는 법은 두 가지다.
  - 계산에 쓸 때: gray96(이름) 이 96×96 회색 값을 곧바로 준다. 어느 브라우저에서나 값이 똑같다. 색이 필요하면 photos-rgb.ts 의 rgb96(이름).
  - 크게 보여 줄 때: photoUrl(이름) 을 <img src> 에, photo(이름) 을 캔버스에 쓴다. 192×192 컬러(JPEG)이고 부를 때 따로 내려받으므로 await 한다.
*/
import GRAY from './photos/gray96.json';

export type PhotoName = 'cat' | 'coffee' | 'rocket' | 'galaxy' | 'brick';
export interface PhotoInfo { name: PhotoName; title: string; /** 화면 낭독기가 읽어 줄 설명 */ alt: string; credit: string; /** 컬러 사진인가. 벽돌은 처음부터 흑백이다 */ color: boolean }
export const PHOTOS: readonly PhotoInfo[] = [
	{ name: 'cat', title: '고양이', alt: '가까이서 찍은 줄무늬 고양이의 얼굴', credit: 'Stefan van der Walt, CC0', color: true },
	{ name: 'coffee', title: '커피', alt: '빨간 받침에 놓인 커피 잔과 숟가락', credit: 'Rachel Michetti, CC0', color: true },
	{ name: 'rocket', title: '로켓', alt: '어스름한 하늘 아래 발사대에 선 로켓', credit: 'SpaceX, 공공 영역', color: true },
	{ name: 'galaxy', title: '은하', alt: '검은 하늘에 흩어진 크고 작은 은하들', credit: 'NASA 허블 우주 망원경, 공공 영역', color: true },
	{ name: 'brick', title: '벽돌', alt: '비스듬히 바라본 벽돌담', credit: 'CC0Textures, CC0', color: false }
];
export const PHOTO_SOURCE = 'scikit-image 시험용 사진 (CC0·공공 영역)';

/** base64 글자를 0…255 숫자로 */
export const toBytes = (s: string): Uint8Array<ArrayBuffer> => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/** 96×96 회색 사진. 0(검정)…1(흰색) 값 9,216개를 왼쪽 위부터 가로로 읽은 차례. 부를 때마다 새 배열을 준다 */
export const gray96 = (name: PhotoName): Float32Array => Float32Array.from(toBytes(GRAY[name]), (v) => v / 255);

const FILES = {
	cat: () => import('./photos/cat.json'),
	coffee: () => import('./photos/coffee.json'),
	rocket: () => import('./photos/rocket.json'),
	galaxy: () => import('./photos/galaxy.json'),
	brick: () => import('./photos/brick.json')
};
/** 192×192 사진의 주소(data:). <img src> 에 바로 넣는다 */
export async function photoUrl(name: PhotoName): Promise<string> { const { type, data } = (await FILES[name]()).default; return `data:${type};base64,${data}`; }
/** 브라우저가 풀어 놓은 192×192 사진. 캔버스의 drawImage 에 바로 쓴다 (브라우저에서만) */
export async function photo(name: PhotoName): Promise<ImageBitmap> { const { type, data } = (await FILES[name]()).default; return createImageBitmap(new Blob([toBytes(data)], { type })); }
/** 192×192 사진의 값 (브라우저에서만). rgb 는 0…1 값 110,592개(점마다 빨강·초록·파랑), gray 는 36,864개. JPEG 를 푸는 방식에 따라 브라우저마다 조금 다를 수 있다 */
export async function pixels192(name: PhotoName): Promise<{ rgb: Float32Array; gray: Float32Array }> {
	const im = await photo(name), cv = document.createElement('canvas');
	cv.width = cv.height = 192;
	const g = cv.getContext('2d', { willReadFrequently: true })!;
	g.drawImage(im, 0, 0);
	im.close();
	const d = g.getImageData(0, 0, 192, 192).data, rgb = new Float32Array(192 * 192 * 3), gray = new Float32Array(192 * 192);
	for (let i = 0; i < gray.length; i++) { for (let k = 0; k < 3; k++) rgb[i * 3 + k] = d[i * 4 + k] / 255; gray[i] = luma(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); }
	return { rgb, gray };
}
/** 색을 밝기 하나로. gray96 도 이 식으로 만들었다 */
export const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
