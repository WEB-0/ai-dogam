/* 화면의 폭. 창의 innerWidth 는 넘치는 그림이 하나만 있어도 휴대전화에서 크게 읽히므로 쓰지 않는다. */
import { MediaQuery } from 'svelte/reactivity';

/** 폭이 700px 이상인 화면인지: `const wide = $derived(screen.wide)`. 미리 그려 둔 쪽에서는 넓은 화면으로 친다 */
const query = new MediaQuery('min-width: 700px', true);
export const screen = { get wide(): boolean { return query.current; } };
