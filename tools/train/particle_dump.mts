/* 바깥 기준(particle_ref.py)과 견줄 자료: 어림한 걸음, 잰 거리, 점 2만 개로 얻은 방마다의 확률.
   node tools/train/particle_dump.mts 자료.json  다음에  python tools/train/particle_ref.py 자료.json */
import fs from 'node:fs';
import { Film, roomOf, ROOMS, trip, WALLS, type Shot } from '../../src/sims/particle/algo.ts';
const share = (s: Shot, f: (x: number, y: number) => boolean) => { let a = 0, b = 0; for (let i = 0; i < s.fit.length; i++) { a += s.fit[i]; if (f(s.moved.x[i], s.moved.y[i])) b += s.fit[i]; } return b / a; };
const runs = [1, 2, 3].map((seed) => {
	const st = trip(24, [], seed), M = 3, rooms = st.map(() => [0, 0, 0, 0, 0]), near = st.map(() => 0);
	for (let k = 0; k < M; k++) {
		const f = new Film(20000, 900 + k + seed * 10, st);
		for (let t = 0; t <= 24; t++) { const s = f.at(t); for (let j = 0; j < 5; j++) rooms[t][j] += share(s, (x, y) => roomOf(x, y) === j) / M; near[t] += share(s, (x, y) => Math.hypot(x - st[t].robot.x, y - st[t].robot.y) < 1) / M; }
	}
	return { seed, odo: st.map((s) => s.odo), z: st.map((s) => s.z), robot: st.map((s) => [s.robot.x, s.robot.y]), rooms, near };
});
fs.writeFileSync(process.argv[2], JSON.stringify({ walls: WALLS, rooms: ROOMS, runs }));
