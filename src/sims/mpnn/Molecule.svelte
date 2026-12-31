<script lang="ts">
	/* 구조식. 주황 산소를 끌어 다른 결합에 끼우고, 결합을 눌러 겹을 바꾸고, 원자를 눌러 그 원자의 소식이 퍼지는 것을 본다.
	   자리와 결합은 chain.ts 의 draw 가 정하고 여기서는 그리고 손을 받는다.
	   u 는 소식이 퍼진 거리(결합 수)다. sending 인 동안 u 가 0에서 T 로 오르면 결합마다 쪽지 두 장이 엇갈려 간다. */
	import { cubicInOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { openSvg, Plot, type Scale } from '#kit';
	import { C, H, O, steps } from './algo';
	import { draw, raise, seats, type Drawn, type Plan, type Seat } from './chain';
	interface Props {
		plan: Plan; label: string;
		/** 고른 원자의 id */
		picked: string;
		/** 쪽지를 주고받은 횟수. 0이면 모델이 모르는 결합이라 점선으로 그린다 */
		T: number; u: number; sending: boolean; maxHeight?: number;
		onpick: (id: string) => void;
		/** 산소를 옮겼을 때 */
		onmove: (p: Plan) => void;
		/** 결합의 겹을 바꿨을 때 */
		onraise: (p: Plan) => void;
	}
	let { plan, label, picked, T, u, sending, maxHeight = 290, onpick, onmove, onraise }: Props = $props();

	const NAME = ['탄소', '수소', '산소'], KIND = ['단일', '이중', '삼중'];
	const IDS = ['o', ...[0, 1, 2, 3, 4].flatMap((c) => [`c${c}`, ...[0, 1, 2, 3].map((w) => `h${c}${w}`)])], SLOT = new Map(IDS.map((id, i) => [id, 3 * i]));

	/* 산소를 집어 든 동안에는 산소가 빠지고 다시 이어진 분자를 그린다 */
	let held = $state(false), lifted = $state(false), quiet = $state(false), tip = $state.raw({ x: 0, y: 0 }), onto = $state(-1), press = { x: 0, y: 0 };
	const bare = $derived<Plan>({ ...plan, o: null }), d = $derived(draw(lifted && plan.n ? bare : plan)), drops = $derived(lifted ? seats(bare) : []);
	/* 원자마다 [x, y, 보이는 정도]. 떨어져 나간 수소는 제 탄소 속으로 숨는다 */
	const lay = (d: Drawn): number[] => { const at = new Map(d.atoms.map((a) => [a.id, a])); return IDS.flatMap((id) => { const a = at.get(id); if (a) return [a.x, a.y, 1]; const c = at.get(id[0] === 'h' ? 'c' + id[1] : ''); return [c?.x ?? 0, c?.y ?? 0, 0]; }); };
	const aim = $derived(lay(d)), pos = Tween.of(() => aim, { duration: () => (prefersReducedMotion.current ? 0 : 420), easing: cubicInOut });

	const reach = $derived(steps(d.mol, Math.max(0, d.atoms.findIndex((a) => a.id === picked))));
	function scene(s: Scale) {
		const U = s.ux, big = Math.max(13, Math.min(24, 0.28 * U)), small = Math.max(10, Math.min(17, 0.2 * U)), v = pos.current, still = !(lifted && plan.n);
		const put = (id: string, el: number) => { const i = SLOT.get(id)!, up = lifted && id === 'o'; return { id, el, r: el === H ? small : big, x: up ? tip.x : s.x(v[i]), y: up ? tip.y : s.y(v[i + 1]), show: up ? 1 : v[i + 2] }; };
		const atoms = d.atoms.map((a) => put(a.id, a.el)), gone = IDS.filter((id) => id[0] === 'h' && v[SLOT.get(id)! + 2] > 0.03 && !d.atoms.some((a) => a.id === id)).map((id) => put(id, H));
		const ways = d.bonds.map((b) => { const p = atoms[b.a], q = atoms[b.b], L = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { b, p, q, L, x: (q.x - p.x) / L, y: (q.y - p.y) / L }; });
		const lines = ways.map(({ b, p, q, L, x, y }) => ({ b, show: Math.min(p.show, q.show), hit: `M${p.x + x * p.r} ${p.y + y * p.r}L${q.x - x * q.r} ${q.y - y * q.r}`, d: (b.kind === 2 ? [-1, 0, 1] : b.kind ? [-0.6, 0.6] : [0]).map((k) => { const g = k * Math.max(4, 0.085 * U); return L > p.r + q.r ? `M${p.x + x * p.r - y * g} ${p.y + y * p.r + x * g}L${q.x - x * q.r - y * g} ${q.y - y * q.r + x * g}` : ''; }).join('') }));
		/* 소식이 닿은 곳: 고른 원자에서 결합을 따라 u 만큼 */
		const me = atoms.find((a) => a.id === picked), wave = !still || !me ? '' : `M${me.x} ${me.y}h0.01` + ways.map(({ b, p, q }) => { const [n, f, k] = reach[b.a] < reach[b.b] ? [p, q, reach[b.a]] : [q, p, reach[b.b]], go = Math.max(0, Math.min(1, u - k)); return go ? `M${n.x} ${n.y}L${n.x + (f.x - n.x) * go} ${n.y + (f.y - n.y) * go}` : ''; }).join('');
		/* 쪽지: 결합마다 두 장이 엇갈려 간다. 보내는 원자에 소식이 이미 닿았으면 그 소식도 실려 있다 */
		const t = Math.floor(u), go = u - t, notes = !sending || !still || go < 0.02 ? [] : ways.flatMap(({ b, p, q, L, x, y }) => [[p, b.a, 1, 0], [q, b.b, -1, 0]].map(([from, i, k]) => { const a = from as typeof p, z = k as number, to = z > 0 ? q : p, w = a.r + 3 + (L - a.r - to.r - 6) * go; return { x: a.x + z * x * w - z * y * 6.5, y: a.y + z * y * w + z * x * 6.5, hot: reach[i as number] <= t }; })).sort((a, b) => +a.hot - +b.hot);
		const goals = drops.map((o: Seat) => { const p = put(`c${o.at}`, C), q = o.gap ? put(`c${o.at + 1}`, C) : put(`h${o.at}${o.way}`, H); return { d: `M${p.x} ${p.y}L${q.x} ${q.y}`, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; });
		/* 산소는 집어 든 동안에도 손을 놓치지 않도록 늘 같은 요소로 따로 그린다 */
		return { rest: atoms.filter((a) => a.id !== 'o'), o: atoms.find((a) => a.id === 'o') ?? put('o', O), gone, lines, wave, notes, goals, wide: 2 * big + 13 };
	}

	const spot = (e: PointerEvent, s: Scale) => { const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * s.w, y: ((e.clientY - b.top) / b.height) * s.h }; };
	function down(e: PointerEvent, s: Scale) { const el = e.currentTarget as SVGElement; held = true; lifted = false; onto = -1; press = tip = spot(e, s); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); e.preventDefault(); quiet = true; }
	function move(e: PointerEvent, s: Scale) {
		if (!held) return;
		tip = spot(e, s); if (!lifted && Math.hypot(tip.x - press.x, tip.y - press.y) < 5) return;
		lifted = true; let best = 0.72 * s.ux; onto = -1;
		scene(s).goals.forEach((g, k) => { const far = Math.hypot(g.x - tip.x, g.y - tip.y); if (far < best) { best = far; onto = k; } });
	}
	function up(s: Scale) {
		if (!held) return;
		held = false; if (!lifted) return onpick('o');
		const to = drops[onto], v = [...pos.current]; [v[0], v[1], v[2]] = [s.ix(tip.x), s.iy(tip.y), 1]; pos.set(v, { duration: 0 }); // 놓은 자리에서 새 자리로 움직이게 한다
		lifted = false; onto = -1; if (to) onmove({ ...plan, o: to });
	}
	function drop() { held = lifted = false; onto = -1; }
	const enter = (e: KeyboardEvent, f: () => void) => { quiet = false; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };
	function key(e: KeyboardEvent) {
		const go = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], all = seats(bare), o = plan.o;
		if (!go || !all.length || !o) return enter(e, () => onpick('o'));
		e.preventDefault(); quiet = false;
		const k = all.findIndex((a) => a.at === o.at && !!a.gap === !!o.gap && (o.gap || a.way === o.way)), i = k < 0 ? all.findIndex((a) => a.at === o.at) : k; onmove({ ...plan, o: all[(i + go + all.length) % all.length] });
	}
	/** 결합을 눌렀을 때 될 분자. 바뀌지 않으면 null */
	const next = (tap: number | 'o' | null) => { if (tap === null) return null; const q = raise(plan, tap); return JSON.stringify(q) === JSON.stringify(plan) ? null : q; };
	const kind = (p: Plan, tap: number | 'o') => KIND[tap === 'o' ? +!!p.o?.twin : p.ties[tap] - 1];
	const half = $derived(Math.max(2.45, (plan.n + 2) / 2 + 0.35 + 0.05 * plan.n)); // 사슬이 길면 원자가 작아져도 물결의 굵기가 남으니 가장자리를 조금 더 비운다
</script>

<Plot x={[-half, half]} y={[-1.68, 1.68]} square axes={false} aspect={1.77} {maxHeight} {label}>
	{#snippet children(s)}
		{const g = $derived(scene(s))}
		<path class="rim" d={g.wave} stroke-width={g.wide + 3} /><path class="wave" d={g.wave} stroke-width={g.wide} />
		{#each g.lines as l, k (k)}<path class={['bond', { dim: !T }]} d={l.d} opacity={l.show} />{/each}
		{#if lifted}{#each g.goals as p, k (k)}<path class={['goal', { on: k === onto }]} d={p.d} />{/each}
		{:else}
			{#each g.lines as l, k (k)}
				{const to = $derived(next(l.b.tap))}
				{#if to && l.b.tap !== null}<path {@attach openSvg} class="tap" d={l.hit} role="button" tabindex="0" aria-label="탄소와 {l.b.tap === 'o' ? '산소' : '탄소'} 사이의 {kind(plan, l.b.tap)} 결합. 누르면 {kind(to, l.b.tap)} 결합으로 바뀝니다" onclick={() => onraise(to)} onkeydown={(e) => enter(e, () => onraise(to))} />{/if}
			{/each}
		{/if}
		{#each g.notes as n, k (k)}<rect class={['note', { hot: n.hot }]} x={n.x - 4.5} y={n.y - 4.5} width="9" height="9" />{/each}
		{#each g.gone as a (a.id)}<g transform="translate({a.x} {a.y})" opacity={a.show}><circle class="h" r={a.r} /></g>{/each}
		{#each g.rest as a (a.id)}{@render atom(a, s)}{/each}
		{@render atom(g.o, s)}
	{/snippet}
</Plot>

{#snippet atom(a: { id: string; el: number; r: number; x: number; y: number; show: number }, s: Scale)}
	{const me = $derived(a.id === 'o')}
	<g {@attach openSvg} data-grab={me && plan.n ? '' : undefined} class={['atom', { o: me, quiet, held: me && held }]} transform="translate({a.x} {a.y})" opacity={a.show} role="button" tabindex="0" aria-label="{'CHO'[a.el]} {NAME[a.el]}{me && plan.n ? '. 끌거나 화살표를 눌러 다른 결합으로 옮깁니다' : ', 누르면 받은 쪽지를 보입니다'}"
		onpointerdown={(e) => { quiet = true; if (me && plan.n) down(e, s); }} onpointermove={(e) => { if (me) move(e, s); }} onpointerup={() => { if (me) up(s); }} onpointercancel={drop}
		onclick={() => { if (!me || !plan.n) onpick(a.id); }} onkeydown={(e) => (me ? key(e) : enter(e, () => onpick(a.id)))} onblur={() => (quiet = false)}>
		<circle class="hit" r={Math.max(a.r, 19)} />
		{#if a.id === picked && !lifted}<circle class="ring" r={a.r + 4.5} />{/if}
		<circle class="seen" r={a.r + 8} />
		<circle class={'cho'[a.el]} r={a.r} />
		<text class={'cho'[a.el]} text-anchor="middle" dy="0.36em" font-size={a.el === H ? Math.max(11.5, Math.min(14, a.r)) : Math.max(13.5, Math.min(18, 0.9 * a.r))}>{'CHO'[a.el]}</text>
	</g>
{/snippet}

<style>
	.rim, .wave { fill: none; stroke-linecap: round; stroke-linejoin: round; }
	.rim { stroke: color-mix(in srgb, var(--hand) 45%, var(--paper)); }
	.wave { stroke: var(--hand-wash); }
	.bond { fill: none; stroke: var(--ink2); stroke-width: 2.4; pointer-events: none; }
	.dim { stroke: var(--ink3); stroke-width: 1.6; stroke-dasharray: 3 4; }
	.tap { fill: none; stroke: transparent; stroke-width: 24px; cursor: pointer; outline: none; touch-action: manipulation; }
	.tap:hover { stroke: var(--hand); stroke-opacity: 0.25; }
	.tap:focus-visible { stroke: var(--ink); stroke-opacity: 0.25; }
	.goal { fill: none; stroke: color-mix(in srgb, var(--hand) 38%, var(--paper)); stroke-width: 9; }
	.goal.on { stroke: var(--hand); stroke-width: 13; }
	.note { fill: var(--paper); stroke: var(--ink2); stroke-width: 1.4; pointer-events: none; }
	.hot { fill: var(--hand); stroke: var(--paper); }
	.atom { cursor: pointer; outline: none; touch-action: manipulation; }
	.atom[data-grab] { cursor: grab; touch-action: none; }
	.atom.held { cursor: grabbing; }
	.hit { fill: transparent; }
	circle.c { fill: var(--ink2); }
	circle.h { fill: var(--paper); stroke: var(--ink3); stroke-width: 1.6; }
	circle.o { fill: var(--hand); }
	.ring { fill: none; stroke: var(--hand); stroke-width: 2.5; }
	.seen { fill: none; stroke: none; }
	.atom:not(.quiet):focus-visible .seen { stroke: var(--ink); stroke-width: 2; }
	text { font-weight: 700; pointer-events: none; }
	text.c { fill: var(--paper); }
	text.h { fill: var(--ink); }
	text.o { fill: var(--paper); }
</style>
