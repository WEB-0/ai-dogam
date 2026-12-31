/** 식을 쓰는 표시. 빌드할 때 tools/tex-plugin.ts 가 HTML 문자열로 바꾼다. tex = 한 줄 식, itex = 문장 속 식 */
export function tex(_: TemplateStringsArray): string {
	throw new Error('tex`` 는 빌드할 때 처리됩니다. vite 설정의 texPlugin을 확인하세요.');
}
export const itex = tex;
