import katex from 'katex';
import type { Plugin } from 'vite';

/*
  tex`...` 로 쓴 식을 빌드할 때 미리 HTML로 바꾼다. 브라우저에는 KaTeX 코드를 보내지 않는다.

  색 약속 (그림과 같은 색을 식에도 쓴다)
    \model{..}  모델이 계산한 것    \hand{..}  내가 움직이는 것
    \err{..}    틀린 만큼           \good{..}  정답·보상
    \ca \cb \cc \cd{..}  무리 1~4
  살아 있는 숫자
    \live{이름}{0.00}   → <Formula values={{이름: '3.14'}}> 로 값이 바뀐다
*/
const macros: Record<string, string> = {
	'\\model': '\\htmlClass{t-model}{#1}',
	'\\hand': '\\htmlClass{t-hand}{#1}',
	'\\err': '\\htmlClass{t-err}{#1}',
	'\\good': '\\htmlClass{t-good}{#1}',
	'\\dim': '\\htmlClass{t-dim}{#1}',
	'\\ca': '\\htmlClass{t-c1}{#1}',
	'\\cb': '\\htmlClass{t-c2}{#1}',
	'\\cc': '\\htmlClass{t-c3}{#1}',
	'\\cd': '\\htmlClass{t-c4}{#1}',
	'\\live': '\\htmlData{v=#1}{#2}',
	'\\argmin': '\\operatorname*{arg\\,min}',
	'\\argmax': '\\operatorname*{arg\\,max}',
	'\\softmax': '\\operatorname{softmax}',
	'\\R': '\\mathbb{R}',
	'\\E': '\\mathbb{E}'
};

export function renderTex(src: string, display = true): string {
	return katex.renderToString(src, {
		displayMode: display,
		output: 'html',
		trust: true,
		strict: false,
		throwOnError: true,
		macros: { ...macros }
	});
}

export function texPlugin(): Plugin {
	const re = /\b(tex|itex)`([^`]*)`/g;
	return {
		name: 'pre-render-tex',
		enforce: 'pre',
		transform(code, id) {
			if (id.includes('node_modules') || !/\.(svelte|ts)(\?|$)/.test(id) || /tex-plugin|kit\/tex\.ts/.test(id)) return;
			if (!/\b(tex|itex)`/.test(code)) return;
			const out = code.replace(re, (_, kind: string, body: string) => {
				if (body.includes('${')) throw new Error(`${id}: tex 안에는 \${} 를 쓸 수 없습니다. \\live{이름}{0} 를 쓰세요.`);
				try {
					return JSON.stringify(renderTex(body.trim(), kind === 'tex'));
				} catch (e) {
					throw new Error(`${id}: 식을 읽을 수 없습니다 → ${body}\n${(e as Error).message}`);
				}
			});
			return { code: out, map: null };
		}
	};
}
