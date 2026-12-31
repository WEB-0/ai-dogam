import { resolve } from '$app/paths';

/* 미리 만들어 둔 쪽의 주소는 빗금(/)으로 끝난다. 주소를 고쳐 주지 않는 서버에서도 열리게 링크도 똑같이 적는다.
   한 파일짜리 판은 # 뒤로 쪽을 고르므로 그대로 둔다. */
const end = (u: string) => (u.includes('#') || u.endsWith('/') ? u : `${u}/`);
/** 시뮬레이션 쪽의 주소 */
export const toSim = (slug: string) => end(resolve('/sim/[slug]', { slug }));
/** 그 밖의 쪽의 주소 */
export const toPage = (to: '/' | '/flow' | '/find' | '/credits') => end(resolve(to));
