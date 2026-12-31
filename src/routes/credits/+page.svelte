<script lang="ts">
	import Head from '../Head.svelte';
	import { KARATE_LICENSE } from '#data/karate.ts';
	import { MOLECULE_LICENSE } from '../../sims/mpnn/license';
	import hahmlet from '../../../tools/fonts-src/Hahmlet-OFL.txt?raw';
	import svelte from '../../../node_modules/svelte/LICENSE.md?raw';
	import kit from '../../../node_modules/@sveltejs/kit/LICENSE?raw';
	import katex from '../../../node_modules/katex/LICENSE?raw';

	const REAL = [
		{ what: '서울시 공공자전거 대여 기록', use: '선형회귀, 지수평활, 아이솔레이션 포레스트 등', from: 'Seoul Bike Sharing Demand (UCI 자료 저장소, 2017.12–2018.11)', url: 'https://archive.ics.uci.edu/dataset/560/seoul+bike+sharing+demand', terms: 'CC BY 4.0' },
		{ what: '남극 파머 군도의 펭귄 342마리', use: 'K-평균, 로지스틱 회귀, 의사결정나무 등', from: 'palmerpenguins (Horst, Hill, Gorman 2020)', url: 'https://allisonhorst.github.io/palmerpenguins/', terms: 'CC0' },
		{ what: '유방 종괴의 세포핵 측정값 569건', use: '혼동 행렬·ROC 곡선, SMOTE', from: 'Breast Cancer Wisconsin (Diagnostic) (Wolberg 외 1993, UCI 자료 저장소)', url: 'https://archive.ics.uci.edu/dataset/17/breast+cancer+wisconsin+diagnostic', terms: 'CC BY 4.0' },
		{ what: '독자 24명이 책 16권에 준 별점', use: '협업 필터링, 행렬 분해', from: 'goodbooks-10k (Zajac 2017)에서 뽑음', url: 'https://github.com/zygmuntz/goodbooks-10k', terms: 'CC BY-SA 4.0' },
		{ what: '가라테 동아리 34명의 친구 관계', use: '페이지랭크, 루뱅, 그래프 신경망', from: 'Zachary 1977, NetworkX에 실린 것', url: 'https://networkx.org/documentation/stable/reference/generated/networkx.generators.social.karate_club_graph.html', terms: 'BSD 3-Clause' },
		{ what: '분자 605개의 끓는점', use: '메시지 패싱 신경망', from: 'chemicals 1.5.2 (Caleb Bell)에 실린 CRC 핸드북, NIST, Yaws, 위키데이터 표의 가운데 값', url: 'https://github.com/CalebBell/chemicals', terms: 'MIT' },
		{ what: '손글씨 숫자', use: 'CNN, 오토인코더, LIME 등', from: 'MNIST (Yann LeCun, Corinna Cortes)에서 골라 줄임', url: 'https://en.wikipedia.org/wiki/MNIST_database', terms: 'CC BY-SA 3.0' },
		{ what: '한국어 낱말 559개와 글자 조각의 벡터', use: 'Word2Vec·GloVe, FastText 등', from: 'spaCy 한국어 모델 ko_core_news_md 3.8.0 (Explosion)에서 골라 줄임', url: 'https://github.com/explosion/spacy-models/releases/tag/ko_core_news_md-3.8.0', terms: 'CC BY-SA 4.0' },
		{ what: '한국어 낱말 빈도 목록', use: 'FastText에 실을 글자 조각 고르기', from: 'wordfreq 3.1.1 (Robyn Speer)', url: 'https://github.com/rspeer/wordfreq', terms: 'CC BY-SA 4.0' },
		{ what: '낱말 녹음', use: '스펙트로그램, CTC, 동적 시간 워핑 등', from: 'Speech Commands (Pete Warden, Google)', url: 'https://arxiv.org/abs/1804.03209', terms: 'CC BY 4.0' },
		{ what: '고양이, 커피, 벽돌 사진', use: 'SVD, 합성곱 필터, 스타일 변환 등', from: 'scikit-image 시험용 사진 (Stefan van der Walt, Rachel Michetti, CC0Textures)', url: 'https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data', terms: 'CC0' },
		{ what: '로켓, 은하 사진', use: '위와 같음', from: 'SpaceX, NASA 허블 우주 망원경 (scikit-image에 실린 것)', url: 'https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data', terms: '공공 영역' }
	];
	const TEXTS = [
		{ name: 'NetworkX (가라테 동아리 자료)', text: KARATE_LICENSE },
		{ name: 'chemicals (분자의 끓는점)', text: MOLECULE_LICENSE },
		{ name: 'Hahmlet, Pretendard, KaTeX 글꼴 (SIL Open Font License 1.1)', text: 'Hahmlet: Copyright The Hahmlet Project Authors\nPretendard: Copyright (c) 2021, Kil Hyung-jin, with Reserved Font Name Pretendard.\n\n' + hahmlet },
		{ name: 'KaTeX', text: katex },
		{ name: 'Svelte, SvelteKit', text: svelte + '\n\n' + kit }
	];
</script>

<Head title="자료와 출처" text="시뮬레이션에 쓴 자료가 어디에서 왔는지, 어떤 조건으로 쓰는지 밝힙니다." />

<div class="wrap">
	<h1>자료와 출처</h1>
	<p class="lead">계산은 모두 보고 있는 기기 안에서 합니다. 쓴 숫자, 고른 답, 적은 글은 어디로도 보내지 않습니다. 여기 나오는 모델은 원리를 보이려고 작게 줄인 것이라, 실제 제품에 쓰이는 모델보다 훨씬 작고 자주 틀립니다.</p>

	<section>
		<h2>실제 자료</h2>
		<div class="scroll">
			<table class="tbl">
				<thead><tr><th scope="col">자료</th><th scope="col">쓰는 곳</th><th scope="col">출처</th><th scope="col">이용 조건</th></tr></thead>
				<tbody>{#each REAL as r (r.what)}<tr><th scope="row">{r.what}</th><td>{r.use}</td><td><a href={r.url} rel="external">{r.from}</a></td><td>{r.terms}</td></tr>{/each}</tbody>
			</table>
		</div>
		<p>원자료를 화면에 맞게 줄이거나 고른 것입니다. 별점표와 낱말 벡터는 CC BY-SA 4.0, 손글씨 숫자는 CC BY-SA 3.0이라 이 세 자료를 고쳐 쓸 때는 같은 조건을 따라야 합니다. 종괴 자료로 만든 화면은 채점하는 법을 배우는 데 쓰는 것이며 진단에 쓸 수 없습니다.</p>
	</section>

	<section>
		<h2>직접 만든 자료</h2>
		<p>운동장 그림, 짧은 이야기, 낱말 뜻을 배우는 문장, 음절을 읽는 목소리, 편의점 영수증, 문자 메시지는 이 사이트를 위해 만들었습니다. 지어낸 자료를 쓴 쪽에는 그렇게 적어 두었습니다.</p>
	</section>

	<section>
		<h2>글꼴과 도구</h2>
		<p>제목은 함렛(Hahmlet), 본문은 프리텐다드(Pretendard)로 적었습니다. 식은 KaTeX로 그렸고, 화면은 Svelte와 SvelteKit으로 만들었습니다.</p>
		{#each TEXTS as t (t.name)}<details><summary>{t.name}</summary><pre>{t.text}</pre></details>{/each}
	</section>
</div>

<style>
	h1 { font-size: clamp(30px, 4vw, 42px); padding-top: 32px; }
	.lead { margin: 8px 0 0; color: var(--ink2); max-width: 42em; }
	section { margin-top: 40px; border-top: 1px solid var(--rule); padding-top: 24px; }
	section:last-of-type { margin-bottom: 72px; }
	section h2 { font-size: 23px; margin-bottom: 10px; }
	section > p { max-width: 42em; margin: 12px 0; }
	table { min-width: 820px; width: 100%; }
	th, td { text-align: left; vertical-align: top; }
	td:last-child { white-space: nowrap; }
	details { border-top: 1px solid var(--rule); }
	details:last-child { border-bottom: 1px solid var(--rule); }
	summary { padding: 10px 0; cursor: pointer; }
	pre { margin: 0 0 16px; max-height: 320px; overflow: auto; white-space: pre-wrap; font: 13px/1.6 ui-monospace, Menlo, Consolas, monospace; color: var(--ink2); }
</style>
