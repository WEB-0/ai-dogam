/* 점 대신 찍는 숫자 도장. 모양(글자)이 어떤 숫자인지 말해 주고, 색은 무리를 찾기 쉽게 거든다. */
import type { Colors } from '#kit/theme.svelte.ts';
import { TONE } from './digits.ts';

const cache = new Map<string, HTMLCanvasElement>();
let font = false;
/** 글꼴이 다 내려왔는지. 그 앞에 만든 도장은 버리고 다시 만든다 */
export const ready = () => (font ||= document.fonts.check('700 13px Pretendard'));

/** 숫자 d 를 (x, y) 에 찍는다. 겹쳐도 읽히게 종이색 테두리를 두른다 */
export function stamp(g: CanvasRenderingContext2D, c: Colors, d: number, x: number, y: number, size = 14, a = 1) {
	const k = Math.min(3, window.devicePixelRatio || 1), color = c[TONE[d]], key = `${d}|${size}|${k}|${color}|${c.paper}|${ready()}`;
	let im = cache.get(key);
	const w = Math.ceil(size * 0.62) + 6, h = size + 4;
	if (!im) {
		if (cache.size > 400) cache.clear();
		im = document.createElement('canvas');
		im.width = Math.ceil(w * k); im.height = Math.ceil(h * k);
		const q = im.getContext('2d')!;
		q.scale(k, k);
		q.font = `750 ${size}px Pretendard, sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round';
		q.strokeStyle = c.paper; q.lineWidth = 3; q.strokeText(String(d), w / 2, h / 2 + size * 0.04);
		q.fillStyle = color; q.fillText(String(d), w / 2, h / 2 + size * 0.04);
		cache.set(key, im);
	}
	g.globalAlpha = a;
	g.drawImage(im, x - w / 2, y - h / 2, w, h);
	g.globalAlpha = 1;
}
