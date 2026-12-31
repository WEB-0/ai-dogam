/*
  그림 한 장과, 그 그림을 본 모델의 답. 그림을 바꾸거나 물체를 옮기면 답도 다시 낸다.
    const shot = new Shot(FIRST, (m, f) => m.yolo(f));          두 모델을 견줄 때는 (m, f) => ({ yolo: m.yolo(f), rcnn: rcnn(m, f) })
    onMount(() => { shot.load(['yolo']).then(…); return shot.stop; });
    shot.scene   지금 그림          shot.out   모델의 답 (가중치를 읽는 동안 null)         shot.ms   그림 한 장을 보는 데 걸린 시간(밀리초)
    shot.show(picture)  그림 바꾸기      shot.put(scene)  만든 장면 넣기      shot.later(spec)  끄는 동안처럼 잦은 변화: 화면 한 장에 한 번만 셈한다
*/
import { loadScene, type Feat, type Head, type SceneModel } from '../scene/model.ts';
import { buildScene, type Scene, type SceneSpec } from '../scene/scene.ts';
import { open, type Picture } from './pictures.ts';

export class Shot<T> {
	scene = $state.raw<Scene>(null!);
	out = $state.raw<T | null>(null);
	/** 최근 아홉 번의 가운데 값. 처음 몇 번은 브라우저가 코드를 다듬느라 느리다 */
	ms = $state(0);
	#see: (m: SceneModel, f: Feat) => T;
	#model: SceneModel | null = null;
	#log: number[] = [];
	#next: SceneSpec | null = null;
	#raf = 0;

	constructor(pic: Picture, see: (m: SceneModel, f: Feat) => T) { this.#see = see; this.scene = open(pic); }
	/** onMount 에서 한 번 부른다 */
	async load(heads: readonly Head[]) { this.#model = await loadScene(heads); for (let i = 0; i < 4; i++) this.#look(); }
	show = (pic: Picture) => this.put(open(pic));
	put = (s: Scene) => { this.stop(); this.scene = s; this.#look(); };
	later = (spec: SceneSpec) => { this.#next = spec; this.#raf ||= requestAnimationFrame(() => { const s = this.#next; this.#raf = 0; if (s) this.put(buildScene(s)); }); };
	stop = () => { if (this.#raf) cancelAnimationFrame(this.#raf); this.#raf = 0; this.#next = null; };
	#look() {
		const m = this.#model, img = this.scene.img;
		if (!m) return;
		const t = performance.now(), out = this.#see(m, m.backbone(img));
		this.#log = [...this.#log.slice(-8), performance.now() - t];
		this.ms = [...this.#log].sort((a, b) => a - b)[this.#log.length >> 1];
		this.out = out;
	}
}
