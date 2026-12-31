/* 깊은 신경망 셈을 PyTorch 와 견주려고, 시작하는 가중치와 넣는 차례를 파일로 내보낸다.
   node --experimental-transform-types tools/train/depth_export.mts 나갈파일.json
   이어서 tools/train/depth_check.py 가 같은 가중치로 같은 셈을 해서 tests/fixtures/depth.json 을 만든다. */
import fs from 'node:fs';
import { N, X, Y } from '../../src/worlds/depth/digits.ts';
import { Deep } from '../../src/worlds/depth/net.ts';
import { rng } from '../../src/kit/rng.ts';
import { CASES } from '../../tests/fixtures/depth-cases.ts';

const out = CASES.map((c) => {
	const net = new Deep(c.spec), r = rng(c.spec.seed + 100);
	/* Lesson 과 같은 차례로 섞는다 */
	let order = r.shuffle(Array.from({ length: N }, (_, i) => i)), at = 0;
	const steps: number[][] = [];
	for (let s = 0; s < c.steps; s++) { if (at + c.batch > N) { order = r.shuffle(order); at = 0; } steps.push(order.slice(at, (at += c.batch))); }
	return { ...c, W: net.W.map((t) => Array.from(t.data)), out: Array.from(net.out.data), order: steps };
});
fs.writeFileSync(process.argv[2], JSON.stringify({ X: Array.from(X), Y, cases: out }));
