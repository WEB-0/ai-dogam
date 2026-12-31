import { error } from '@sveltejs/kit';
import type { Component } from 'svelte';
import { ENTRIES } from '#data/catalog.ts';
import type { PageLoad } from './$types';

const sims = import.meta.glob<{ default: Component }>('/src/sims/*/index.svelte');

export const entries = () => ENTRIES.filter((e) => `/src/sims/${e.slug}/index.svelte` in sims).map((e) => ({ slug: e.slug }));

export const load: PageLoad = async ({ params }) => {
	const open = sims[`/src/sims/${params.slug}/index.svelte`];
	const entry = ENTRIES.find((e) => e.slug === params.slug);
	if (!open || !entry) error(404, '없는 시뮬레이션입니다');
	return { entry, component: (await open()).default };
};
