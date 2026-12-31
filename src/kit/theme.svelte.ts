/* 캔버스에 쓸 색을 app.css 의 변수에서 읽어 온다. 화면 밝기가 바뀌면 theme.c 를 읽는 그림이 모두 다시 그려진다. */
export const TONES = ['paper', 'paper2', 'ink', 'ink2', 'ink3', 'rule', 'rule2', 'model', 'model-ink', 'model-wash', 'hand', 'hand-ink', 'hand-wash', 'err', 'err-ink', 'err-wash', 'good', 'good-ink', 'good-wash', 'c1', 'c2', 'c3', 'c4', 'c5'] as const;
export type Tone = (typeof TONES)[number];
export type Colors = Record<Tone, string>;

const FALLBACK: Colors = {
	paper: '#ffffff', paper2: '#f5f5f6', ink: '#17181a', ink2: '#505359', ink3: '#6d7177', rule: '#e2e3e5', rule2: '#b9bcc1',
	model: '#1f5fe0', 'model-ink': '#1a52c4', 'model-wash': '#e8eefc', hand: '#e8590c', 'hand-ink': '#bd4508', 'hand-wash': '#fdeee5',
	err: '#c81e5b', 'err-ink': '#b3174f', 'err-wash': '#fbe8ef', good: '#1f9a78', 'good-ink': '#11735a', 'good-wash': '#e3f4ef',
	c1: '#1f9a78', c2: '#bb77d0', c3: '#8e2b67', c4: '#b38600', c5: '#194305'
};

/* 빌드하면 스타일의 #ffffff 가 #fff 로 줄어든다. 색을 섞는 곳은 모두 여섯 자리로 읽으므로 읽어 올 때 늘려 둔다 */
export const sixDigits = (v: string): string => (/^#[\da-f]{3}$/i.test(v) ? v.replace(/[\da-f]/gi, '$&$&') : v);

class Theme {
	dark = $state(false);
	c = $state.raw<Colors>(FALLBACK);

	/** 지금 화면의 색을 다시 읽는다 (레이아웃이 시작할 때와 밝기를 바꿀 때 부른다) */
	read() {
		const root = document.documentElement;
		this.dark = root.getAttribute('data-theme') === 'dark';
		const css = getComputedStyle(root);
		const next = {} as Colors;
		for (const t of TONES) next[t] = sixDigits(css.getPropertyValue('--' + t).trim()) || FALLBACK[t];
		this.c = next;
	}
	toggle() {
		const next = this.dark ? 'light' : 'dark';
		document.documentElement.setAttribute('data-theme', next);
		try { localStorage.setItem('theme', next); } catch { /* 저장이 막힌 브라우저 */ }
		this.read();
	}
}
export const theme = new Theme();

/** 무리 번호 → 색 이름. 0번부터. 여섯 무리가 넘으면 색만으로 구별하지 말고 번호를 함께 쓴다. */
export const GROUP: Tone[] = ['c1', 'c2', 'c3', 'c4', 'c5'];

const cache = new Map<string, [number, number, number]>();
export function rgb(hex: string): [number, number, number] {
	let v = cache.get(hex);
	if (!v) {
		const h = sixDigits(hex).replace('#', '');
		v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
		cache.set(hex, v);
	}
	return v;
}
export function alpha(hex: string, a: number): string {
	const [r, g, b] = rgb(hex);
	return `rgba(${r},${g},${b},${a})`;
}
/** 두 색을 섞는다. t=0 이면 a, t=1 이면 b */
export function mix(a: string, b: string, t: number): string {
	const p = rgb(a), q = rgb(b), k = Math.max(0, Math.min(1, t));
	return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * k)).join(',')})`;
}
/** 0…1 → 종이색에서 색으로 짙어지는 한 색 척도 */
export const ramp = (c: Colors, t: number, tone: Tone = 'model') => mix(c.paper, c[tone], Math.max(0, Math.min(1, t)));
/** -1…1 → 자홍(음수) · 종이색(0) · 파랑(양수) */
export const diverge = (c: Colors, t: number) => (t >= 0 ? mix(c.paper, c.model, Math.min(1, t)) : mix(c.paper, c.err, Math.min(1, -t)));
