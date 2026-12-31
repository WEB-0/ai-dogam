# AI 도감

AI의 바탕이 되는 알고리즘 175가지를 직접 움직여 보는 그림으로 모은 한국어 웹입니다. 길 찾기와 회귀부터 신경망, 강화학습, 그림 생성, 언어 모델까지 한 편에 하나씩 다룹니다. 설치할 것이 없고, 계산은 모두 보는 사람의 브라우저 안에서 합니다.

TypeScript와 Svelte로 만들었습니다. 빌드하면 서버가 필요 없는 정적 파일이 나옵니다.

## 실행

Node.js 22 이상이 필요합니다.

```bash
npm install
```

```bash
npm run dev
```

브라우저에서 http://localhost:5173 을 엽니다.

## GitHub Pages에 올리기

1. 저장소의 Settings > Pages에서 Source를 ‘GitHub Actions’로 고릅니다. 처음 한 번만 하면 됩니다.
2. `main`에 올리면(push) `.github/workflows/deploy.yml`이 사이트를 만들어 `https://이름.github.io/저장소/`에 올립니다.

무료 계정에서는 공개(Public) 저장소여야 GitHub Pages를 쓸 수 있습니다.

## 직접 빌드하기

```bash
npm run build
```

`build/` 폴더가 완성본입니다. Netlify, Cloudflare Pages, 학교 서버 등 정적 파일을 올릴 수 있는 곳이면 어디든 됩니다. 주소가 `https://이름.github.io/저장소/` 처럼 하위 폴더라면 빌드할 때 그 폴더를 알려 줍니다.

```bash
BASE_PATH=/저장소 npm run build
```

메신저에 링크를 보낼 때 그림도 보이게 하려면 사이트의 온전한 주소를 `SITE_URL=https://이름.github.io/저장소` 로 함께 알려 줍니다. GitHub Pages에 올릴 때는 저절로 들어갑니다.

인터넷 없이 파일 하나로 열어야 할 때는 다음을 씁니다. `build-single/AI-도감.html` 을 두 번 누르면 열립니다.

```bash
npm run build:single
```

## 구조

| 자리 | 무엇 |
|---|---|
| `src/data/catalog.ts` | 목차. 이름, 질문, 나온 해, 장과 묶음 |
| `src/data/lineage.ts` | 어떤 생각이 어떤 생각을 이어받았는지 |
| `src/sims/<이름>/` | 시뮬레이션 한 편. `index.svelte` 가 화면, `algo.ts` 가 계산 |
| `src/worlds/` | 여러 편이 함께 쓰는 자료, 그림, 미리 배운 작은 모델 |
| `src/kit/` | 그래프, 손잡이, 재생기, 식 같은 공통 부품 |
| `src/routes/` | 첫 화면, 역사, 찾아보기, 자료와 출처 |
| `tools/train/` | 작은 모델을 배우게 한 파이썬 코드 |
| `docs/authoring.md` | 새 시뮬레이션을 만드는 법 |

새 편을 만들려면 `catalog.ts` 에 적힌 이름으로 `src/sims/<이름>/index.svelte` 를 만들면 됩니다. 목차와 역사, 찾아보기에 저절로 나타납니다.

## 검사

```bash
npm run check
```

```bash
npm test
```

`npm run qa -- <이름>` 은 화면을 열어 조작해 보고 오류, 넘침, 접근성을 살핍니다. `npm run widths -- <이름>` 은 휴대전화부터 큰 모니터까지 여러 너비에서 잘린 곳을 찾습니다. 둘 다 Playwright가 필요하고, `npm run dev` 를 켜 둔 채로 돌립니다.

## 자료와 이용 조건

쓴 자료와 글꼴의 출처, 이용 조건은 화면의 ‘자료와 출처’(`src/routes/credits/`)에 모두 적었습니다. 책 별점과 낱말 벡터는 CC BY-SA 4.0, 손글씨 숫자는 CC BY-SA 3.0입니다. 이 자료를 고쳐 다시 나눌 때는 같은 조건을 따라야 합니다.
