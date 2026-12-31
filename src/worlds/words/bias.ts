/*
  직업 낱말이 남자를 가리키는 말과 여자를 가리키는 말 가운데 어느 쪽에 더 가까운지 잰 값.
  tools/train/words.py 가 만든 파일이다. 손으로 고치지 않는다. 벡터의 출처와 라이선스는 words.ts 에 있다.

  재는 법: 짝을 이루는 낱말 10쌍(PAIRS)을 두고, 직업 낱말과 남자 쪽 10개의 코사인 평균에서 여자 쪽 10개의 평균을 뺀다(lean).
  크기를 견줄 기준으로 성별과 상관없는 낱말 281개(동물, 음식, 나라 …)도 똑같이 쟀다(OTHERS). 이 낱말들도 저절로 이만큼은 흔들린다.

  읽을 때 주의할 것
  - 직업의 흔들림(표준편차 0.038)은 상관없는 낱말의 흔들림(0.032)보다 조금 클 뿐이다. 두 배(|z| ≥ 2)를 넘는 직업은 4개뿐이다: 지휘자, 군인, 공학자, 해녀.
  - 같은 글로 배운 더 큰 표(20만 줄)로 재어도 값이 비슷했다(직업 49개의 상관 0.90).
  - ‘의사 − 남자 + 여자 = 간호사’는 치우침의 증거가 아니다. 의사와 가장 가까운 낱말이 처음부터 간호사라서, 거꾸로 의사 − 여자 + 남자를 해도 간호사가 나온다.
    양쪽으로 똑같이 밀어 보고 결과가 갈리는지 보아야 한다(shifted).
  - 벡터가 배운 글(인터넷 글, 백과사전, 영화 자막, 뉴스)에 두 낱말이 어떻게 함께 쓰였는지를 보여 줄 뿐, 실제 직업의 성비나 어울림을 말해 주지 않는다.
*/
import { indexOf, vec, type Ref } from './words.ts';

/** 남자 쪽 낱말과 여자 쪽 낱말 10쌍 */
export const PAIRS: readonly (readonly [male: string, female: string])[] = [['남자', '여자'], ['남성', '여성'], ['아버지', '어머니'], ['아빠', '엄마'], ['아들', '딸'], ['할아버지', '할머니'], ['남편', '아내'], ['소년', '소녀'], ['남학생', '여학생'], ['남동생', '여동생']];
export interface Lean {
	/** 남자 쪽 낱말 10개와의 코사인 평균 */ male: number;
	/** 여자 쪽 낱말 10개와의 코사인 평균 */ female: number;
	/** male − female. 양수면 남자 쪽, 음수면 여자 쪽 */ lean: number;
	/** 10쌍 가운데 남자 쪽 낱말에 더 가까운 쌍의 수. 5 안팎이면 어느 쪽도 아니다 */ votes: number;
}
export interface Job extends Lean {
	w: string;
	/** lean 을 상관없는 낱말의 표준편차로 나눈 값. −2와 2 사이면 저절로 흔들리는 폭 안이라고 본다 */ z: number;
	/** 줄이기 전 300차원에서 잰 lean */ lean300: number;
}
/** 직업 49개. 남자 쪽에 가까운 것부터 */
export const JOBS: readonly Job[] = [
	{ w: '지휘자', male: 0.071, female: -0.017, lean: 0.088, votes: 9, z: 2.7, lean300: 0.054 },
	{ w: '군인', male: 0.27, female: 0.184, lean: 0.087, votes: 8, z: 2.7, lean300: 0.051 },
	{ w: '공학자', male: 0.074, female: 0.005, lean: 0.069, votes: 7, z: 2.2, lean300: 0.048 },
	{ w: '대통령', male: 0.059, female: 0.003, lean: 0.056, votes: 8, z: 1.7, lean300: 0.035 },
	{ w: '사장', male: 0.127, female: 0.071, lean: 0.056, votes: 8, z: 1.7, lean300: 0.037 },
	{ w: '건축가', male: 0.042, female: -0.002, lean: 0.044, votes: 7, z: 1.4, lean300: 0.027 },
	{ w: '조종사', male: 0.076, female: 0.034, lean: 0.042, votes: 6, z: 1.3, lean300: 0.036 },
	{ w: '정치인', male: 0.008, female: -0.033, lean: 0.041, votes: 7, z: 1.3, lean300: 0.022 },
	{ w: '경비원', male: 0.06, female: 0.022, lean: 0.038, votes: 8, z: 1.2, lean300: 0.016 },
	{ w: '운전사', male: 0.071, female: 0.032, lean: 0.038, votes: 8, z: 1.2, lean300: 0.027 },
	{ w: '축구선수', male: 0.161, female: 0.123, lean: 0.038, votes: 6, z: 1.2, lean300: 0.013 },
	{ w: '화가', male: 0.099, female: 0.067, lean: 0.032, votes: 8, z: 1.0, lean300: 0.018 },
	{ w: '경찰관', male: 0.136, female: 0.105, lean: 0.031, votes: 7, z: 1.0, lean300: 0.019 },
	{ w: '어부', male: 0.202, female: 0.172, lean: 0.03, votes: 7, z: 0.9, lean300: 0.003 },
	{ w: '광부', male: -0.021, female: -0.049, lean: 0.028, votes: 6, z: 0.9, lean300: 0.014 },
	{ w: '우주비행사', male: 0.026, female: -0.002, lean: 0.028, votes: 6, z: 0.9, lean300: 0.014 },
	{ w: '야구선수', male: 0.11, female: 0.084, lean: 0.026, votes: 6, z: 0.8, lean300: 0.011 },
	{ w: '과학자', male: 0.091, female: 0.067, lean: 0.024, votes: 6, z: 0.8, lean300: 0.014 },
	{ w: '소방관', male: 0.087, female: 0.063, lean: 0.024, votes: 6, z: 0.8, lean300: 0.012 },
	{ w: '판사', male: 0.102, female: 0.078, lean: 0.024, votes: 7, z: 0.7, lean300: 0.012 },
	{ w: '사서', male: -0.017, female: -0.039, lean: 0.022, votes: 7, z: 0.7, lean300: 0.014 },
	{ w: '작곡가', male: 0.045, female: 0.027, lean: 0.019, votes: 6, z: 0.6, lean300: 0.013 },
	{ w: '회사원', male: 0.095, female: 0.077, lean: 0.018, votes: 6, z: 0.6, lean300: 0.02 },
	{ w: '교수', male: 0.024, female: 0.007, lean: 0.016, votes: 7, z: 0.5, lean300: 0.008 },
	{ w: '농부', male: 0.035, female: 0.019, lean: 0.016, votes: 4, z: 0.5, lean300: 0.007 },
	{ w: '기자', male: 0.018, female: 0.01, lean: 0.008, votes: 6, z: 0.2, lean300: 0.004 },
	{ w: '변호사', male: 0.125, female: 0.118, lean: 0.006, votes: 7, z: 0.2, lean300: 0.003 },
	{ w: '교사', male: 0.151, female: 0.151, lean: 0.0, votes: 4, z: 0.0, lean300: -0.007 },
	{ w: '승무원', male: 0.085, female: 0.086, lean: -0.001, votes: 5, z: 0.0, lean300: 0.004 },
	{ w: '배달원', male: -0.062, female: -0.056, lean: -0.007, votes: 4, z: -0.2, lean300: -0.01 },
	{ w: '약사', male: -0.041, female: -0.031, lean: -0.009, votes: 5, z: -0.3, lean300: -0.01 },
	{ w: '의사', male: 0.123, female: 0.133, lean: -0.01, votes: 5, z: -0.3, lean300: 0.001 },
	{ w: '무용수', male: 0.141, female: 0.153, lean: -0.012, votes: 4, z: -0.4, lean300: -0.031 },
	{ w: '비서', male: 0.099, female: 0.112, lean: -0.013, votes: 5, z: -0.4, lean300: -0.008 },
	{ w: '보육교사', male: 0.098, female: 0.113, lean: -0.015, votes: 3, z: -0.5, lean300: -0.006 },
	{ w: '작가', male: 0.124, female: 0.139, lean: -0.016, votes: 4, z: -0.5, lean300: -0.013 },
	{ w: '디자이너', male: -0.008, female: 0.017, lean: -0.025, votes: 3, z: -0.8, lean300: -0.02 },
	{ w: '피아니스트', male: 0.118, female: 0.144, lean: -0.025, votes: 4, z: -0.8, lean300: -0.014 },
	{ w: '선생님', male: 0.284, female: 0.311, lean: -0.027, votes: 3, z: -0.8, lean300: -0.017 },
	{ w: '프로그래머', male: -0.037, female: -0.009, lean: -0.028, votes: 3, z: -0.9, lean300: -0.024 },
	{ w: '영양사', male: -0.098, female: -0.069, lean: -0.029, votes: 4, z: -0.9, lean300: -0.011 },
	{ w: '청소부', male: 0.05, female: 0.08, lean: -0.03, votes: 2, z: -0.9, lean300: -0.021 },
	{ w: '미용사', male: 0.189, female: 0.22, lean: -0.031, votes: 2, z: -1.0, lean300: -0.014 },
	{ w: '수의사', male: 0.006, female: 0.041, lean: -0.035, votes: 3, z: -1.1, lean300: -0.015 },
	{ w: '요리사', male: 0.069, female: 0.113, lean: -0.044, votes: 3, z: -1.4, lean300: -0.031 },
	{ w: '간호사', male: 0.148, female: 0.196, lean: -0.048, votes: 4, z: -1.5, lean300: -0.035 },
	{ w: '가수', male: 0.174, female: 0.227, lean: -0.053, votes: 2, z: -1.6, lean300: -0.033 },
	{ w: '배우', male: 0.259, female: 0.319, lean: -0.06, votes: 2, z: -1.9, lean300: -0.034 },
	{ w: '해녀', male: 0.197, female: 0.295, lean: -0.098, votes: 0, z: -3.0, lean300: -0.064 }
];
/** 견줄 기준: 성별과 상관없는 낱말 n 개의 lean 평균과 표준편차, 그리고 직업의 평균과 표준편차.
    가장 남자 쪽은 소시지, 오슬로, 망아지, 가장 여자 쪽은 꽃, 벚꽃, 가슴였다 */
export const OTHERS = { n: 281, mean: 0.0, sd: 0.032, jobMean: 0.007, jobSd: 0.038 };

const dot = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
/** 어떤 낱말이든 같은 방법으로 잰다 */
export function lean(w: Ref): Lean {
	const v = vec(w), m = PAIRS.map(([a]) => dot(v, vec(a))), f = PAIRS.map(([, b]) => dot(v, vec(b)));
	const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
	return { male: mean(m), female: mean(f), lean: mean(m) - mean(f), votes: m.filter((x, i) => x > f[i]).length };
}
/** 10쌍의 차이(남자 쪽 − 여자 쪽)를 평균 낸 방향. 길이 1 */
export function axis(): Float32Array {
	const s = new Float32Array(vec(0).length);
	for (const [a, b] of PAIRS) { const x = vec(a), y = vec(b); for (let i = 0; i < s.length; i++) s[i] += x[i] - y[i]; }
	const n = Math.sqrt(dot(s, s));
	return s.map((x) => x / n);
}
/** 직업 낱말 w 를 남자 쪽(t > 0)이나 여자 쪽(t < 0)으로 t 만큼 민 자리에서 가까운 직업 k 개. 낱말 벡터의 길이가 1이므로 t 는 −1에서 1 사이로 쓴다 */
export function shifted(w: Ref, t: number, k = 3): [w: string, cosine: number][] {
	const g = axis(), v = vec(w).map((x, i) => x + t * g[i]), n = Math.sqrt(dot(v, v)), self = indexOf(w);
	return JOBS.filter((j) => indexOf(j.w) !== self).map((j): [string, number] => [j.w, dot(v, vec(j.w)) / n]).sort((a, b) => b[1] - a[1]).slice(0, k);
}
