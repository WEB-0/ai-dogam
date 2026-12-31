/* 화면에서 움직이는 수레 한 대. 배운 대로 밀리거나(auto) 독자가 손이나 화살표 키로 민다(me).

   const ride = new Ride((s) => (net.right(s) ? FORCE : -FORCE));   지금 배운 대로라면 얼마나 밀까(N). 0.02초마다 묻는다
   <Pole {ride} label="…" />                                        수레 그림. 끌기, 누르기, 화살표 키를 알아서 받는다
   ride.auto() · ride.me()    배운 대로 달리기 · 독자가 밀기(첫 손짓을 기다린다)
   ride.nudge(1)              막대를 오른쪽으로 툭 친다(−1 은 왼쪽). 독자가 미는 중이면 아무 일도 없다
   ride.replay(round)         적어 둔 한 판(curve.ts 의 Round)을 그대로 다시 달리고 멈춘다. 달리는 동안 replaying 이 참이고 shown 이 지금까지 민 걸음 수다
   ride.go()                  멈춘 수레를 이어서 달리게 한다. 판이 끝나 멈췄으면 새로 세운다
   ride.hits lost forget()    독자가 친 횟수, 그러고 넘어진 횟수, 둘을 0으로
   ride.s time down trail     지금 모습, 버틴 시간(초), 넘어졌는가, 지도에 그릴 자취 [기울기, 빠르기]
   ride.soon                  곡선 그림에 찍을 ‘0.1초 뒤의 기울기’(도). 떨리지 않게 고른 것
   ride.calm                  0.5초에 한 번만 바뀌는 모습. 글과 식에 넣는 숫자는 이것으로 쓴다
   mine.best                  독자가 가장 오래 버틴 시간. 다섯 편이 함께 쓴다

   실제의 절반 빠르기로 보여 준다. 실제 빠르기로는 가만히 둔 막대가 0.5초면 넘어져 눈으로 따라가기 어렵다. 시간은 수레에게 흐른 시간으로 센다. */
import { Runner } from '#kit/runner.svelte.ts';
import { rng, type Rng } from '#kit/rng.ts';
import { clamp } from '#kit/math.ts';
import { lean, type Round } from './curve.ts';
import { DT, FORCE, glide, poke, start, step, tipped, type State } from './physics.ts';
import { wind } from './trial.ts';

/** 화면의 1초 동안 수레에게 흐르는 시간(초)과, 화면을 한 번 그릴 때(1초에 60번) 흐르는 시간 */
export const SPEED = 0.5;
const H = SPEED / 60;
/** 독자가 한 번 칠 때 막대가 도는 빠르기가 바뀌는 만큼(rad/s, 초당 80도) */
export const NUDGE = 1.4;
/** 수레가 화면 한가운데에서 이만큼(m) 벗어나면 화면이 따라간다 */
const ROOM = 0.75;

class Mine { best = $state(0); }
export const mine = new Mine();

export class Ride {
	s = $state.raw<State>([0, 0, 0.055, 0]);
	calm = $state.raw<State>([0, 0, 0.055, 0]);
	time = $state(0);
	down = $state(false);
	/** 독자가 민다 */
	mine = $state(true);
	/** 요즘 미는 쪽과 세기(−1…1). 0.1초쯤의 평균이라 떨리지 않는다 */
	push = $state(0);
	/** 방금 막대를 친 것. hand 이면 독자가, 아니면 바람이 쳤다 */
	hit = $state.raw<{ dw: number; hand: boolean } | null>(null);
	trail = $state.raw<readonly (readonly [number, number])[]>([]);
	/** 화면 한가운데가 길 위의 어디인가(m) */
	eye = $state(0);
	/** 독자가 친 횟수와, 그 가운데 1초 안에 넘어진 횟수. 1초가 지나거나 넘어져야 센다 */
	hits = $state(0); lost = $state(0);
	/** 적어 둔 판을 다시 달리는 중인가, 그 판에서 지금까지 민 걸음, 빨리 감는 배수(1이면 감지 않는다) */
	replaying = $state(false); shown = $state(0); quick = $state(1);
	/** 한 걸음 밀 때마다 각도가 1.7도쯤 튀므로, 화면 여덟 번(0.07초)의 평균 자리를 쓴다 */
	get soon() { const t = this.trail.slice(-8); return t.length ? t.reduce((q, [a, w]) => q + lean([0, 0, a, w]), 0) / t.length : lean(this.s); }
	readonly run: Runner;
	#push: (s: State) => number;
	#r: Rng;
	#windy: boolean;
	/** 지금 미는 힘, 다음에 밀 쪽을 정할 때까지 남은 시간, 그린 횟수, 친 때, 누워 있은 횟수 */
	#F = 0; #left = 0; #tick = 0; #hitAt = 0; #lain = 0;
	/** 쳤지만 아직 세지 않은 횟수, 마지막으로 친 뒤 흐른 시간 */
	#open = 0; #after = 0;
	/** 독자의 손: 누른 자리(화면 한가운데에서 m), 누르고 있는 화살표, 손을 따라가려는 자리(길 위의 m) */
	#at: number | null = null; #dir = 0; #hand = 0;
	/** 다시 달리는 판, 그 판의 끝자리까지 똑같은 모습, 이번 걸음에서 흐른 시간, 다음 바람의 자리. still: 그 판이 끝나 멈춰 있다 */
	#round: Round | null = null; #x: State = [0, 0, 0, 0]; #into = 0; #gust = 0; #still = false;

	constructor(push: (s: State) => number, o: { seed?: number; windy?: boolean } = {}) {
		this.#push = push; this.#r = rng(o.seed ?? 5); this.#windy = o.windy ?? true;
		this.run = new Runner({ rate: 60, step: () => this.#frame() });
	}
	#fresh() {
		const s = start(this.#r), lean = (0.035 + 0.025 * this.#r.next()) * (this.#r.next() < 0.5 ? -1 : 1);
		this.s = this.calm = this.mine ? [0, 0, lean, 0] : [0, s[1], s[2], s[3]];
		this.time = this.push = this.eye = this.#F = this.#left = this.#lain = this.#hand = 0;
		this.down = false; this.hit = null; this.trail = [];
		this.#leave(); this.quick = 1;
	}
	#leave() { this.#round = null; this.replaying = this.#still = false; this.#into = this.#left = 0; }
	/** 적어 둔 판을 처음부터 그대로 다시 달린다. 화면에서 most 초 안에 끝나도록 긴 판은 빨리 감는다 */
	replay = (r: Round, most = 4) => {
		this.mine = false; this.forget(); this.#fresh();
		this.#round = r; this.shown = this.#gust = 0; this.quick = Math.max(1, (r.push.length * DT) / SPEED / most);
		this.s = this.calm = this.#x = r.s; this.replaying = true; this.run.play();
	};
	go = () => { if (this.#still) this.auto(); else this.run.play(); };
	/** 배운 대로 달린다 */
	auto = () => { this.mine = false; this.forget(); this.#fresh(); this.run.play(); };
	/** 독자가 민다. 처음 손을 댈 때까지 멈춰 있다 */
	me = () => { this.run.pause(); this.mine = true; this.#at = null; this.#dir = 0; this.#fresh(); };
	/** 친 횟수를 지운다. 미는 쪽이 다른 것을 배운 뒤에 부른다 */
	forget = () => { this.hits = this.lost = this.#open = 0; };
	/** 넘어진 뒤 다 누웠으면 새로 세운다. 아직 쓰러지는 중이면 false */
	#ready() {
		if (this.down) { if (this.#lain < 25) return false; this.#fresh(); }
		this.run.play();
		return true;
	}
	/** 막대를 툭 친다 */
	nudge = (dir: number) => {
		if (this.mine) return;
		if (this.down) { if (this.#still && !this.run.playing) this.auto(); return; }
		if (this.#round || this.#still) this.#leave();
		this.run.play(); this.#open++; this.#after = 0;
		this.s = poke(this.s, dir * NUDGE); this.hit = { dw: dir * NUDGE, hand: true }; this.#hitAt = this.#tick;
	};
	/** 손가락이나 마우스가 화면 한가운데에서 x(m) 떨어진 곳을 눌렀다, 끌었다, 뗐다 */
	press = (x: number) => { if (!this.mine) this.nudge(x < this.s[0] - this.eye ? -1 : 1); else if (this.#ready()) this.#at = x; };
	drag = (x: number) => { if (this.#at !== null) this.#at = x; };
	release = () => { this.#at = null; };
	/** 화살표 키를 눌렀다(−1, 1), 뗐다(0) */
	key = (dir: number) => { if (!this.mine) { if (dir) this.nudge(dir); } else if (!dir || this.#ready()) this.#dir = dir; };

	#frame() {
		const tick = ++this.#tick;
		if (this.hit && tick - this.#hitAt > 40) this.hit = null;
		if (tick % 30 === 0) this.calm = this.s;
		if (this.down) return this.#lie();
		let s = this.s, flow = H;
		if (this.mine) {
			/* 손을 용수철처럼 따라간다. 힘은 컴퓨터와 같은 10 N 까지만 쓴다 */
			this.#hand = this.#at === null ? this.#hand + this.#dir * 1.2 * H : this.eye + this.#at;
			this.#hand = clamp(this.#hand, s[0] - 0.5, s[0] + 0.5);
			this.#F = clamp(70 * (this.#hand - s[0]) - 14 * s[1], -FORCE, FORCE);
			s = glide(s, this.#F, H);
		} else if (this.#round) { s = this.#again(this.#round); flow = 0; }
		else for (let rest = H; rest > 1e-9; ) {
			/* 배울 때와 똑같이 0.02초마다 한 번 미는 쪽을 정하고, 바람도 그때 분다 */
			if (this.#left < 1e-9) {
				const dw = this.#windy ? wind(this.#r) : 0;
				if (dw) { s = poke(s, dw); if (Math.abs(dw) > 0.4) { this.hit = { dw, hand: false }; this.#hitAt = tick; } }
				this.#F = this.#push(s); this.#left = DT;
			}
			const h = Math.min(rest, this.#left);
			s = glide(s, this.#F, h); rest -= h; this.#left -= h;
		}
		this.time += flow; this.#after += H;
		if (this.#open && this.#after >= 1) { this.hits += this.#open; this.#open = 0; }
		this.push += (this.#F / FORCE - this.push) * 0.14;
		this.eye = clamp(this.eye, s[0] - ROOM, s[0] + ROOM);
		this.trail = [...this.trail.slice(-60), [s[2], s[3]]];
		this.s = s;
		if (this.#round) return;
		if (this.#still && !tipped(s)) this.run.pause();
		if (tipped(s)) { this.down = true; this.calm = s; this.#lain = 0; this.#dir = 0; this.#at = null; this.push = 0; if (this.mine) mine.best = Math.max(mine.best, this.time); else if (this.#open) { this.hits += this.#open; this.lost++; this.#open = 0; } }
	}
	/** 적어 둔 판을 화면 한 번만큼 더 달린 모습. 걸음과 걸음 사이는 곧게 잇는다 */
	#again(r: Round): State {
		const force = () => (r.push[this.shown] ? FORCE : -FORCE);
		for (this.#into += H * this.quick; this.#into > DT - 1e-9 && this.shown < r.push.length; this.#into -= DT) {
			this.#x = step(this.#x, (this.#F = force()));
			if (r.gust[this.#gust] === this.shown) { const dw = r.gust[this.#gust + 1]; this.#gust += 2; this.#x = poke(this.#x, dw); if (Math.abs(dw) > 0.4) { this.hit = { dw, hand: false }; this.#hitAt = this.#tick; } }
			this.shown++;
		}
		if (this.shown >= r.push.length) { this.#leave(); this.#still = true; } else this.#F = force();
		this.time = this.shown * DT + this.#into;
		return this.#still ? this.#x : glide(this.#x, this.#F, this.#into);
	}
	/** 12도를 넘긴 뒤 바닥까지 쓰러지는 모습. 판은 이미 끝났다 */
	#lie() {
		const s = this.s;
		if (Math.abs(s[2]) < 1.45) this.s = glide(s, clamp(-9 * s[1], -FORCE, FORCE), H);
		else if (++this.#lain > 40) { if (this.mine || this.#still) this.run.pause(); else this.#fresh(); }
	}
}
