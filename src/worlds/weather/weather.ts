/* 날씨 세 가지의 이름과 색과 모양. 마르코프 연쇄와 HMM 이 함께 쓴다. */
import type { Mark } from '../../kit/canvas.ts';
import type { Tone } from '../../kit/theme.svelte.ts';

export const SUN = 0, CLOUD = 1, RAIN = 2;
export interface Sky { name: string; /** 뒤에 ‘날’이 올 때 */ day: string; /** ‘~일 확률’ 꼴 */ will: string; tone: Tone; mark: Extract<Mark, 'dot' | 'tri' | 'square'> }
export const SKY: readonly Sky[] = [
	{ name: '맑음', day: '맑은', will: '맑을', tone: 'c1', mark: 'dot' },
	{ name: '흐림', day: '흐린', will: '흐릴', tone: 'c2', mark: 'tri' },
	{ name: '비', day: '비 온', will: '비가 올', tone: 'c3', mark: 'square' }
];
