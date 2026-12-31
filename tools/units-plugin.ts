import type { Plugin } from 'vite';

/*
  숫자와 단위 사이를 모든 쪽에서 똑같이 띄우고(15 m), 그 자리에서 줄이 바뀌지 않게 한다.
  원고에 “15 m” 라고 쓰든 “15m” 라고 쓰든 화면에는 ‘줄이 바뀌지 않는 빈칸’(U+00A0)을 넣은 “15 m” 로 나온다.
  앞은 숫자, 값을 넣는 자리의 닫는 괄호 }, 닫는 태그 </b> 이고, 뒤는 단위다.
  SVG 의 d="M0 0m5 5" 와 헷갈리지 않게 뒤에 숫자나 부호, { 가 오면 두고 간다. CSS 에도 쓰는 px 와 ms 는 붙여 쓴 것을 건드리지 않는다.
*/
const LONG = 'km\\/h|m\\/s|km|cm|mm|kg|mg|g|KB|MB|GB|TB|kHz|Hz|dB|°C', BOTH = LONG + '|m';
/** 단위 뒤에 와도 되는 것. ‘m {값}’은 SVG 길(d="M0 0 m {x} 3")일 수 있어서 m 만 더 까다롭게 본다 */
const NOT = '[A-Za-z0-9_(=;:{\\[]|\\.[A-Za-z0-9_]| *<[ =0-9]| *[-+*/%=>&|?0-9$\\[(]';
const END = `(?!${NOT})`, STRICT = `(?!${NOT}| *\\{)`;
/* 원고에 직접 적은 \\u00a0 의 끝 0 은 숫자가 아니다 */
const BEFORE = '((?<!\\\\u00a)[0-9}]|</[a-z]+>|/>)';
const SPACED = new RegExp(`${BEFORE} (?=(?:${LONG}|ms)${END}|m${STRICT})`, 'g');
const TIGHT = new RegExp(`${BEFORE}(?=(?:${LONG})${END}|m${STRICT})`, 'g');
/** fmt(v, 1) + 'mm' 처럼 더하기로 이은 단위 */
const ADDED = new RegExp(`(\\+ ?['"\`])(?=(?:${BOTH})(?:['"\`,.)]|[ 가-힣]))`, 'g');

const glue = (text: string): string => text.replace(SPACED, '$1\u00a0').replace(TIGHT, '$1\u00a0').replace(ADDED, '$1\u00a0');
export const glueUnits = (code: string): string => code.split(/(<style[\s\S]*?<\/style>)/).map((part, i) => (i % 2 ? part : glue(part))).join('');

/*
  부호 뒤에 바로 붙은 조사가 다음 줄로 떨어지지 않게 한다. ‘기차’를, (라쏘)는, 8%의, 30°로, A*는.
  브라우저는 한글끼리는 줄을 바꾸지 않지만 부호와 한글 사이에서는 바꾸므로, 그 사이에 줄이 바뀌지 않는 빈틈없는 글자(U+2060)를 넣는다.
  식 기호 <M … /> 는 앞뒤 어디서나 줄이 바뀔 수 있어서 뒤의 조사와도, 앞의 여는 괄호·따옴표와도 붙인다.
  .svelte 에만 쓴다. script 안에서는 따옴표 안의 글만 붙이고, style 과 글을 자료로 쓰는 .ts 는 건드리지 않는다.
*/
const tailRule = (names: string[]) => new RegExp(`([%)’”\\]°℃×]|\\bA\\*|\\{[^{}]*\\b(?:${['pct', 'percent', ...names].join('|')})\\([^{}]*\\})((?:</[a-z]+>)*)(?=[가-힣]|\\$?\\{(?:(?:jo|J|josa)\\(|[^{}?'"\`]*\\? ['"\`][가-힣]))`, 'g');
const TAIL = tailRule([]);
/** ‘45%’처럼 % 로 끝나는 글을 돌려주는 짧은 함수. const share = (v) => pct(v), per = (v) => `${v}%`, much = (v) => (v > 0 ? pct(v) : '거의 0%') */
const PERCENT = /\b(\w+) = (?:\([^)]*\)|\w+)(?:: string)? => (?:(?!, \w+ = )[^;\n])*?(?:%[`'"]|\bpct\()/g;
const SYMBOL = /(\/>(?:<\/[a-z]+>)*)(?=[가-힣])/g, OPEN = /([(‘“\[−])(?=<M )/g;
/* 이름 속 붙임표에서도 줄이 바뀌지 않게 한다. t-SNE, K-평균, Q-러닝, TF-IDF. 주소나 class 로도 쓰는 소문자 이름은 건드리지 않는다 */
const HYPHEN = /(?<![\w/#.-])((?:t|K|Q|N|\d|TF|VQ|R|U|GPT|Top)-)(?=(?:SNE|평균|겹|러닝|gram|IDF|VAE|CNN|Net)|(?<=GPT-)\d|(?<=Top-)[kp]\b)/g;
export const glueTails = (text: string, tail = TAIL): string => text.replace(tail, '$1$2\u2060').replace(SYMBOL, '$1\u2060').replace(OPEN, '$1\u2060').replace(HYPHEN, '$1\u2060');
/* script 에서는 따옴표 안의 글만 붙인다. 주석과 정규식은 앞에서 먼저 집어 그대로 둔다 */
const LITERAL = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|(?<=[(,=:[!&|?{};\n]\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*|(['"])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\.|[^`\\])*`/g;
const glueScript = (code: string, tail: RegExp): string => code.replace(LITERAL, (part) => (/^['"`]/.test(part) ? part.replace(tail, '$1$2\u2060') : part));
export const glueTemplate = (code: string): string => {
	const names = [...code.matchAll(PERCENT)].map((m) => m[1]), tail = names.length ? tailRule(names) : TAIL;
	return code.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->)/).map((part, i) => (i % 2 ? (part.startsWith('<script') ? glueScript(part, tail) : part) : glueTails(part, tail))).join('');
};

export function unitsPlugin(): Plugin {
	return {
		name: 'glue-units',
		enforce: 'pre',
		transform(code, id) {
			// 스타일만 따로 들어올 때가 있다(First.svelte?type=style). svelte-17vk53g 같은 이름의 ‘53g’를 단위로 읽으면 안 된다
			if (/[?&]type=style\b|\.css(\?|$)/.test(id)) return;
			if (id.includes('node_modules') || !/\/src\/(sims|routes|data|worlds)\/.*\.(svelte|ts)(\?|$)/.test(id)) return;
			// 글자로 담은 큰 자료(base64)가 든 파일은 건드리지 않는다
			if (/[^\s]{400,}/.test(code)) return;
			const spaced = glueUnits(code), out = /\.svelte(\?|$)/.test(id) && !/[?&]type=/.test(id) ? glueTemplate(spaced) : /\/data\/(catalog|lineage)\.ts/.test(id) ? glueTails(spaced) : spaced;
			return out === code ? undefined : { code: out, map: null };
		}
	};
}
