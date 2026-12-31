/* 두 이야기의 마디와 규칙. 숫자는 모두 이야기를 위해 정한 것이고 실제 통계가 아니다.
   천 번으로 치면 모든 경우가 딱 떨어지는 수가 되게 골랐다. */
import type { Facts, Net } from './algo.ts';

export interface Spot { /** 표의 머리글 */ short: string; /** 마디에 쓰는 문장 */ title: string; /** 놓는 자리. 0 왼쪽, 0.5 가운데, 1 오른쪽 */ x: number; row: number; /** 규칙표에서 무엇의 확률인지 */ rule: string; /** 까닭의 조합마다 이름 */ when: readonly string[] }
export interface Story { name: string; net: Net; spots: readonly Spot[]; /** 궁금한 마디 */ want: number; /** 결과 마디와 다른 까닭 */ seen: number; other: number; /** 표에서 줄을 세우는 차례 */ order: readonly number[]; /** 천 번을 세는 말 */ unit: string; /** 궁금한 마디가 그럴 때와 아닐 때를 부르는 말 */ yes: string; no: string; ask: string; start: Facts }

export const STORIES: Record<'grass' | 'cough', Story> = {
	grass: {
		name: '젖은 잔디', want: 2, seen: 3, other: 1, order: [3, 1, 2, 0], unit: '일', yes: '비 온 날', no: '비 안 온 날', ask: '비가 왔을 확률', start: [null, null, null, 1],
		net: [{ from: [], yes: [0.5] }, { from: [0], yes: [0.5, 0.1] }, { from: [0], yes: [0.2, 0.8] }, { from: [1, 2], yes: [0, 0.9, 0.9, 1] }],
		spots: [
			{ short: '흐림', title: '하늘이 흐렸다', x: 0.5, row: 0, rule: '흐릴 확률', when: ['본래'] },
			{ short: '물', title: '물을 뿌렸다', x: 0, row: 1, rule: '물을 뿌릴 확률', when: ['맑으면', '흐리면'] },
			{ short: '비', title: '비가 왔다', x: 1, row: 1, rule: '비가 올 확률', when: ['맑으면', '흐리면'] },
			{ short: '젖음', title: '잔디가 젖었다', x: 0.5, row: 2, rule: '잔디가 젖을 확률', when: ['둘 다 아니면', '비만 오면', '물만 뿌리면', '둘 다면'] }
		]
	},
	cough: {
		name: '기침', want: 0, seen: 2, other: 1, order: [2, 1, 0], unit: '명', yes: '감기인 사람', no: '감기가 아닌 사람', ask: '감기에 걸렸을 확률', start: [null, null, 1],
		net: [{ from: [], yes: [0.1] }, { from: [], yes: [0.2] }, { from: [0, 1], yes: [0.05, 0.5, 0.8, 0.9] }],
		spots: [
			{ short: '감기', title: '감기에 걸렸다', x: 0, row: 0, rule: '감기에 걸릴 확률', when: ['본래'] },
			{ short: '알레르기', title: '알레르기가 있다', x: 1, row: 0, rule: '알레르기가 있을 확률', when: ['본래'] },
			{ short: '기침', title: '기침을 한다', x: 0.5, row: 1, rule: '기침을 할 확률', when: ['둘 다 아니면', '알레르기만 있으면', '감기만 걸리면', '둘 다면'] }
		]
	}
};
