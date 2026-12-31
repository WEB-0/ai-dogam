/*
  synth.ts 로 만든 목소리를 파이썬 학습에 쓸 수 있게 파일로 내보낸다.
      node tools/train/sound_voice.mjs <작업 폴더>
  voice.f32: 8000Hz 소리(다섯 홀소리를 높낮이와 씨앗을 바꿔 가며 네 벌), voice.u8: 표본마다 어느 홀소리인지(0…4)
  voice_test.*: 배우지 않은 높낮이로 한 벌 더
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rolldown } from 'rolldown';

const out = process.argv[2], here = path.dirname(new URL(import.meta.url).pathname), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-'));
const b = await rolldown({ input: ['synth', 'dsp'].map((f) => path.join(here, '../../src/worlds/sound', f + '.ts')) });
await b.write({ dir, format: 'esm', entryFileNames: '[name].mjs' });
const { speak } = await import(path.join(dir, 'synth.mjs')), { resample } = await import(path.join(dir, 'dsp.mjs'));
fs.rmSync(dir, { recursive: true });

const save = (name, pitches, seed) => {
	const sound = [], label = [];
	for (const [take, pitch] of pitches.entries()) [...'아에이오우'].forEach((v, k) => {
		const { samples } = speak(v, { pitch: pitch / 0.97, lengths: [4.6], seed: seed + take * 5 + k }), x = resample(samples, 16000, 8000);
		/* 시작과 끝을 잘라 고르게 이어지는 가운데 1초만 쓴다 */
		const from = Math.floor((x.length - 8000) / 2), cut = x.subarray(from, from + 8000), r = Math.sqrt(cut.reduce((s, q) => s + q * q, 0) / 8000);
		for (const q of cut) { sound.push((q * 0.16) / r); label.push(k); }
	});
	fs.writeFileSync(path.join(out, name + '.f32'), Buffer.from(Float32Array.from(sound).buffer));
	fs.writeFileSync(path.join(out, name + '.u8'), Buffer.from(Uint8Array.from(label)));
	console.log(name, sound.length, '표본,', sound.length / 8000, '초, 최댓값', sound.reduce((m, q) => Math.max(m, Math.abs(q)), 0).toFixed(3));
};
save('voice', [118, 124, 112, 130], 11);
save('voice_test', [121], 91);
