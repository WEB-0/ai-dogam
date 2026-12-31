import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { texPlugin } from './tools/tex-plugin.ts';
import { unitsPlugin } from './tools/units-plugin.ts';

// SINGLE=1 이면 인터넷 없이 더블클릭으로 여는 한 파일짜리 판을 만든다.
const single = process.env.SINGLE === '1';
const out = single ? 'build-single' : 'build';

/* 식 글꼴은 woff2 한 벌만 남긴다 */
const trim = (): Plugin => ({
	name: 'trim-for-build',
	enforce: 'pre',
	transform(code, id) {
		if (/katex[^?]*\.css/.test(id)) return { code: code.replace(/,\s*url\([^)]*\.(woff|ttf)\)\s*format\(["'][^"']+["']\)/g, ''), map: null };
	}
});

export default defineConfig({
	/* 링크를 나눌 때 보이는 그림은 온전한 주소로 적어야 한다. 올리는 쪽이 SITE_URL 로 알려 주면 넣고, 모르면 뺀다 */
	define: { __SITE_URL__: JSON.stringify(single ? '' : (process.env.SITE_URL ?? '').replace(/\/+$/, '')) },
	plugins: [
		trim(),
		texPlugin(),
		unitsPlugin(),
		sveltekit({
			adapter: adapter({ pages: out, assets: out, fallback: single ? 'index.html' : '404.html' }),
			files: single ? { routes: 'src/.routes-single' } : {},
			paths: { relative: true, base: (process.env.BASE_PATH ?? '') as '' | `/${string}` },
			output: { bundleStrategy: single ? 'inline' : 'split' },
			router: { type: single ? 'hash' : 'pathname' },
			// 시뮬레이션마다 자기 CSS 를 스스로 넣게 한다. 그러지 않으면 175개의 CSS 가 모든 쪽에 실린다.
			dynamicCompileOptions({ filename }: { filename: string }) {
				if (/\/src\/(sims|worlds)\//.test(filename)) return { css: 'injected' as const };
			}
		})
	],
	build: { assetsInlineLimit: single ? 100_000_000 : 2048, chunkSizeWarningLimit: 1500 },
	server: { fs: { allow: ['..'] } },
	test: { include: ['tests/**/*.test.ts', 'src/**/*.test.ts'], environment: 'node', testTimeout: 60_000 }
});
