/* 실제로 만들어진 시뮬레이션. 아직 없는 것에는 링크를 걸지 않는다. */
import { ENTRIES } from './catalog';
const files = import.meta.glob('/src/sims/*/index.svelte');
export const READY = ENTRIES.filter((e) => `/src/sims/${e.slug}/index.svelte` in files);
export const isReady = (slug: string) => `/src/sims/${slug}/index.svelte` in files;
