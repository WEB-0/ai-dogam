# 시뮬레이션 만드는 법

이 사이트는 중·고등학생과 AI가 궁금한 어른을 위한 “움직이는 교과서”다. 한 쪽은 알고리즘 하나를 다루고, 그 알고리즘에서 가장 중요한 사실 **하나**가 독자의 손끝에서 드러나야 한다.

본보기로 먼저 읽을 파일(차례대로): `src/sims/k-means/index.svelte`, `src/sims/k-means/algo.ts`, `src/sims/a-star/index.svelte`, `src/sims/gradient-descent/index.svelte`, `src/sims/mlp/index.svelte`, `src/sims/mlp/net.ts`, `tests/k-means.test.ts`. 이만큼 되어야 한다. 이보다 못하면 다시 만든다.

## 1. 파일

| 무엇 | 어디 |
|---|---|
| 화면 | `src/sims/<slug>/index.svelte` (slug 는 `src/data/catalog.ts` 의 것을 그대로) |
| 계산 | `src/sims/<slug>/algo.ts` (화면과 떼어 놓은 순수 함수. 서로 부를 때 `.ts` 까지 적는다) |
| 여러 편이 함께 쓰는 자료·그림 | `src/worlds/<이름>/` |
| 시험 | `tests/<slug>.test.ts` (여러 편을 한 파일에 묶어도 된다) |
| 미리 학습하는 파이썬 | `tools/train/<이름>.py` |

`src/kit`, `src/routes`, `src/styles`, `src/data/catalog.ts`, `package.json`, 설정 파일, 남이 만든 시뮬레이션과 worlds 는 고치지 않는다. 고쳐야 할 것이 있으면 결과 보고에 적는다. 자기 묶음의 `src/worlds/<이름>/` 은 새로 만들어도 된다. 파일을 지우거나 되돌리는 git 명령은 쓰지 않는다(다른 사람이 같은 폴더에서 함께 일한다).

## 2. 한 쪽의 짜임

`Sim` 부품 하나가 쪽 전체를 그린다. 제목, 질문, 같은 묶음의 목록과 나온 해, 앞뒤 이동은 목차(`catalog.ts`)에서 저절로 나온다. 채울 것:

| 자리 | 쓰는 법 |
|---|---|
| `intro` | 상황 한두 문장. 왜 이 방법이 필요한지. 60–130자. 질문(`question`)을 되풀이하지 않는다 |
| `stage` | 그림. 첫 화면부터 볼 것이 있어야 한다(빈 그림 금지) |
| `controls` | `Player` 하나와 조작 두세 개. 슬라이더는 셋을 넘기지 않는다. 가장 중요한 조작이 하나 있어야 하고, 그것을 움직이면 그림이 **눈에 띄게** 바뀌어야 한다 |
| `legend` | 그림에 나오는 색과 모양의 뜻. 그림에 없는 것은 적지 않는다. `mark` 는 `dot ring line dash area tri square diamond hatch` 가운데 그림과 같은 것 |
| `predict` | 해 보기 전에 답할 수 있고, 많은 사람이 틀릴 만한 질문. 보기 2–4개. `because` 는 까닭 1–3문장, `check` 는 화면에서 확인하는 법 |
| `now` | **지금 화면의 실제 숫자**로 쓰는 문장 1–3개. 상태(시작 전, 진행 중, 끝, 끝 값)마다 다르게 |
| `change` | 같은 묶음에서 앞의 방법과 달라진 점 한 문장. `{ from: 'slug', text }`. 억지스러우면 뺀다 |
| `how` | 단계를 말로. 1–3문단, 150–350자. 처음 나오는 말은 그 자리에서 풀어 준다 |
| `formula` | 식 1–3개. 식마다 바로 아래에 한국어로 읽는 법. 될 수 있으면 하나는 **지금 화면의 숫자를 넣은 식**(`live`) |
| `graph` | 식이 말하는 것을 보여 주는 그래프 1개(학습 곡선, 함수 모양, 바꾼 값에 따른 결과). 뻔하거나 그림과 겹치면 뺀다 |
| `tries` | 해 보기 단추 2–4개. 누르면 `run` 이 화면을 **실제로 그 상태로 만든다**. `look` 에는 무엇이 보이는지 쓴다. 하나는 이 방법이 실패하거나 앞의 방법이 이기는 경우로 한다 |
| `limit` | 이 방법이 못 하는 것 1–3문장. 줄인 모델이면 실제와 다른 점도 여기에 솔직하게 쓴다 |
| `history` | 언제, 누가, 무슨 문제를 풀려고. 2–3문장. **확인한 사실만** (7절) |
| `data` | 실제 자료를 썼으면 출처. `penguins.ts` 의 `PENGUIN_SOURCE` 처럼 |
| `pre` | 미리 계산해 두고 싣는 그래프나 숫자가 있으면 무엇인지 짧게. 예: `식 옆의 그래프(로봇 300대 평균)`. 쪽 아래에 ‘화면의 숫자는 지금 이 브라우저가 계산합니다. 미리 계산해 둔 것: …’으로 나온다. 지금 계산하는 것처럼 보이면 안 되는 숫자는 빠짐없이 적는다 |

상태를 바꾸는 조작에는 `onchange={() => run.reset()}` 처럼 처음으로 돌리는 처리를 붙인다. 그림과 조작부를 더한 높이는 790px 을 넘기지 않는다(1366×860 화면에서 조금만 내리면 한눈에 보여야 한다). 그림이 화면보다 길면 조작부가 화면 아래에 저절로 붙으니, 조작부는 두 줄을 넘기지 않는다. 자주 쓰는 것 하나와 재생 단추만 첫 줄에 두고, 한 번 해 보면 되는 것은 ‘해 보기’로 보낸다.

휴대전화(390×844)에서는 그림 → 먼저 예상하기 → 조작 → 지금 화면에서는 차례로 놓이고, 조작부는 화면 아래에 붙어 있다. 조작부 높이가 화면의 32%(270px)를 넘으면 붙지 않고 그림 바로 밑에 놓인다. 되도록 넘기지 않게 한다. 그림(`stage`)은 첫 화면에서 바로 보여야 하니, 그림 앞에 긴 글이나 표를 두지 않는다. 범례는 여섯 개를 넘기지 않는다.

## 3. 부품 (`import { … } from '#kit'`)

좌표평면과 그림
- `Plot {x:[a,b], y:[a,b], label, aspect=1.45, square, axes=true|false|'x'|'y', grid, xlabel, ylabel, xticks, yticks, fx, fy, draw(g,s), children(s), onpress(p), ondrag(p), onrelease(p), cursor, maxHeight=420}`. 많은 점과 색칠은 `draw`(캔버스), 끌 수 있는 점과 글자는 `children`(SVG). `s` 는 `Scale`: `s.x(v) s.y(v)` 값→px, `s.ix s.iy` px→값, `s.l s.r s.t s.b` 안쪽 네 변, `s.c` 지금 화면의 색(16진수). `label` 은 화면 낭독기용이라 보이지 않는다.
- `Handle {s, x, y, label, onmove({x,y}), onend, axis, r=9, bx, by, text, tone, inner}` 끌어 옮기는 점(항상 주황). `Plot`/`Board` 의 children 안에서.
- `Board {rows, cols, label, fill(r,c), text(r,c), textColor, lines, onpaint(r,c,first), tap(끌어서 칠하지 않고 누르기만 할 때. 휴대전화에서 판 위를 쓸어 쪽을 넘길 수 있다), children(s), maxHeight=440}` 칸으로 된 판. `s.cx(c) s.cy(r) s.cell`.
- `Graph {nodes:GNode[], edges:GEdge[], label, x=[0,1], y=[0,1], aspect=1.7, maxHeight=420, r=13, max, picked, onpick(id), draw, children(s)}` 마디와 선(신경망, 친구 관계, 나무, 규칙). `GNode {id,x,y,inner,label,side,tone,value(−1…1),r,shape:'dot'|'square'|'box',ring,off}`, `GEdge {a,b,w(부호 있는 세기),tone,width,dash,arrow,off,label}`.
- `Pixels {data, w, h, label, mode:'ink'|'gray'|'rgb'|'div'|'model', size, max, onpaint(x,y,first), onend, smooth, frame, selected, version}` 작은 그림. `Matrix {data(2차원), label, rows, cols, rowTitle, colTitle, mode:'seq'|'div', tone, max, digits|false, size, mark:{r,c}, onpick, onhover}` 표를 색으로. `Tokens {items:[{text,w,tone,sub,off}], label, picked, onpick, onhover}` 낱말 줄.

그래프
- `Chart {series:[{name, data:number[]|[x,y][], tone, dash, area}], label, height=220, x, y, zero, log, xlabel, ylabel, hline:{at,text}, vline:{at,text}, empty}` 선 그래프. 축은 하나만. 단위가 다른 두 가지는 그래프를 나눈다. 다섯 줄을 넘기지 않는다.
- `Bars {items:[{label,value,tone,off,note}], max, f, label, labelWidth, tone, onpick, picked}` 가로 막대. 확률, 순위에.

조작
- `Player {run, play='재생', step='한 단계'|false, reset='처음으로', always}`, `Slider {label, value(bind), min, max, step, f(v)=>글자, ends:['왼쪽 뜻','오른쪽 뜻'], onchange, disabled}`, `Choice {label, value(bind), options:[{value,label}], onchange, hideLabel, disabled}`, `Toggle {label, checked(bind), onchange, disabled}`, `Btn {onclick, disabled, on, main, label}` (글자는 children).
- `new Runner({ step, reset, rate=2, max })`: `step()` 이 한 단계를 계산하고 더 할 일이 없으면 `false` 를 돌려준다. `run.play() pause() step() skip(n) reset() restart() count playing done rate`. 재생 속도는 눈으로 따라갈 수 있게(설명하는 단계는 초당 1–4, 학습은 초당 20–60). 애니메이션을 직접 만들지 말고 `Runner` 를 쓴다.

식과 글
- `Formula {html={tex`…`}, live, say, children}` 과 글 속의 `M {t={itex`…`}, say}`. `tex`/`itex` 는 빌드할 때 KaTeX 로 바뀌므로 **`${}` 를 넣을 수 없다**. 바뀌는 숫자는 식에 `\live{이름}{0.00}` 자리를 만들고 `live={{ 이름: fmt(v) }}` 로 넣는다. 색은 `\model{} \hand{} \err{} \good{} \dim{}`, 무리는 `\ca{} \cb{} \cc{} \cd{}`. `say` 는 식을 소리 내어 읽은 한국어 문장.
- 글 속에서 그림의 색을 가리킬 때 `<span class="k-model">`, `k-hand`, `k-err`, `k-good`. 표는 `<table class="tbl">`, 넓으면 `<div class="scroll">` 로 감싼다. 숫자가 바뀌는 자리는 `<b class="num">`.

계산과 그리기
- `rng(seed)`: `.next()` 0–1, `.normal(평균, 표준편차)`, `.int(n)`, `.range(a,b)`, `.shuffle(배열)`, `.pick(배열)`, `.weighted(가중치)`→번호. `Math.random()` 은 쓰지 않는다(같은 화면이 다시 나와야 한다).
- `src/kit/math.ts`(clamp, sum, mean, dist2, softmax 등), `format.ts`(`fmt(v,자리) int pct auto josa('경로','을')`), `canvas.ts`(`mark(g,x,y,r,색,테두리,'dot'|'tri'|'square'|'diamond'|'cross')`, `MARKS`, `paintField(g,s,(x,y)=>[r,g,b,a],칸px,부드럽게)`, `contours(g,s,f,높이들,색)`, `arrow`, `text(g,글,x,y,색,{size,weight,align,halo})`, `rgba(hex,a)`→숫자 배열(캔버스 픽셀용)), `theme.svelte.ts`(`theme.c`, `alpha(hex,a)`→CSS 글자, `ramp`, `diverge`, `GROUP`).
- `#kit/nn.ts`: 작은 자동 미분. `T, tensor, param, randn, matmul, conv2d, softmax, crossEntropy, Adam, SGD, MLP, unpack …`. 파이썬에서 학습한 가중치는 `tools/train/export_weights.py` 의 `save(state_dict, path)` 로 내보내고 `unpack` 으로 읽는다. 2차원 점처럼 작은 것은 직접 짠 반복문이 더 빠르고 읽기 쉽다.

부품에 필요한 기능이 없으면 자기 파일 안에서 SVG 나 캔버스로 직접 그린다. 이때도 아래 색과 글자 크기를 지킨다. 직접 그린 `<svg role="img" aria-label="…">` 안에 누르거나 끄는 것이 있으면 그 요소에 `{@attach openSvg}`(`#kit`)를 붙이고 `role`, `aria-label`, `tabindex`, 키보드 조작을 넣는다. 화면 낭독기는 그래야 안으로 들어간다. 이름표(`aria-label`)에는 눈에 보이는 글자가 그대로 들어 있어야 한다. 글자를 흐리게 할 때는 opacity 대신 `var(--ink3)` 을 쓴다.

## 4. Svelte 5.63 문법

`$state $derived $effect $props` 룬과 snippet 을 쓴다. `<slot>`, `on:click`, `export let`, `class:이름`, `{@const}` 는 쓰지 않는다. 대신 `class={{ off: 조건 }}`, 템플릿 안 변수는 `{const p = $derived(…)}`. snippet 이름(`now` `how` `stage` `intro` `limit` `history` `graph` `formula` `controls`)과 같은 변수를 script 에 만들지 않는다. 큰 배열은 `$state.raw` 로 두고 통째로 바꿔 넣는다. 계산은 될 수 있으면 `$derived` 로. `$effect` 는 브라우저가 해야만 하는 일에만 쓴다. 쪽은 빌드할 때 서버에서도 한 번 그려지므로 script 맨 위에서 `window`, `document`, 캔버스를 만지지 않는다.

**함정:** 템플릿 속성에 `items={Array.from({ length: 10 }, (_, i) => 바뀌는값[i])}` 처럼 전역 함수를 바로 쓰면 Svelte 가 바뀌지 않는 값으로 보고 화면을 갱신하지 않는다. script 에서 `const items = $derived(Array.from(…))` 로 만들어 넘긴다(`tools/check.mjs` 가 찾아 준다). `배열.map(…)` 은 괜찮다.

첫 그림은 0.3초 안에 떠야 한다. 재생 중 한 단계는 8ms 를 넘기지 않는다. 오래 걸리는 학습은 `Runner` 로 나누어 돌리거나, 미리 학습해 가중치를 싣는다. 한 편이 싣는 자료는 300KB 안쪽(함께 쓰는 worlds 제외).

## 5. 색과 그림

색의 뜻은 사이트 전체에서 하나다. **파랑 `model`** 모델이 계산한 것, **주황 `hand`** 독자가 움직이거나 고르는 것(다른 데 쓰지 않는다), **자홍 `err`** 틀린 만큼, **초록 `good`** 정답·목표·보상, `c1…c5` 무리(차례대로, 다섯까지), 먹색 `ink` 자료·축·글자. 양수와 음수를 함께 보일 때는 파랑(+)과 자홍(−). 무리는 색과 모양(`MARKS`)을 함께 바꾼다. 색은 이름(`tone`)이나 `s.c.…` 로만 쓰고 16진수를 적지 않는다. 어두운 화면에서도 저절로 맞는다.

선은 1.5–2.5px, 점 반지름은 4–7px 에 종이색 테두리, 그림 속 글자는 13px 이상(좁은 칸이라도 11px 이상). 글자는 먹색 계열로 쓰고 자료의 색으로 쓰지 않는다. 숫자를 모든 점에 붙이지 않는다. 장식용 그림, 그러데이션, 그림자, 둥근 카드, 아이콘, 그림 문자를 쓰지 않는다. 한 화면에 그림이 여러 개면 가장 중요한 것이 가장 커야 한다.

## 6. 글

읽는 이는 중학생일 수도 있다. ‘합니다’체로, 짧고 구체적으로 쓴다. 다음을 지킨다.

- 문장마다 새 정보가 하나 있다. 그림을 보며 읽을 때 무엇을 가리키는지 바로 알 수 있어야 한다.
- 전문 용어는 처음 나올 때 풀어 준다. 예: “재구성 오차, 곧 되살린 그림이 원래와 다른 만큼”.
- **화면이 정말 그렇게 되는지 직접 실행해 보고 쓴다.** “7걸음 만에 멈춥니다” 같은 숫자는 고정된 씨앗으로 확인한 값만 쓰거나 화면의 값을 넣는다.
- 쓰지 않는 것: 긴 줄표(—), 느낌표, 그림 문자, “혁신적인·놀라운·강력한·마법·여정·비밀”, “알아보겠습니다·살펴봅시다”, “핵심은·중요한 것은”, “단순히 ~가 아니라”, “~뿐만 아니라”, “결론적으로·즉”, 이중 피동(되어집니다), 독자를 부르는 말(여러분), 세 개씩 늘어놓는 버릇, 문단 끝의 교훈 한 줄.
- 비유는 하나만, 그림에 실제로 보이는 것으로. 비유가 계산과 어긋나면 쓰지 않는다.
- 문장 끝을 “~할 수 있습니다”로 되풀이하지 않는다. 영어 번역투(~에 의해, ~를 가지다, ~하는 것이 가능하다)를 피한다.
- 화면에서 함께 쓰는 그림을 가리킬 때 ‘무대’, ‘월드’, ‘시각화’ 같은 만든 이의 말을 쓰지 않는다. ‘지도’, ‘표’, ‘점’처럼 보이는 대로 부른다.
- 숫자와 단위는 ‘15 m’, ‘3.2 mm’처럼 띄어 쓴다. 붙여 써도 화면에는 띄어 나오고, 그 사이에서 줄이 바뀌지도 않는다(`tools/units-plugin.ts`). %와 °는 붙인다. ‘기차’를, 8%의처럼 부호 뒤에 붙은 토씨도 저절로 앞말과 붙어 다닌다. 만 단위는 ‘34만’, 그보다 작으면 ‘3,712’처럼 쓴다.
- 사람 이름은 외래어 표기법을 따르고 이미 굳은 것은 굳은 대로 쓴다. 온 사이트에서 똑같이: 루멜하트, 힌턴, 르쿤, 벤지오, 호흐라이터, 슈미트후버, 서튼, 바토, 브라이먼, 바프니크, 다익스트라, 매카시, 민스키, 패퍼트, 섀넌, 로젠블랫, 새뮤얼, 타일, 브라이들, 귀용, 프로인드, 샤피어, 버크슨, 손퀴스트.
- 같은 것은 어느 쪽에서나 같은 말로 부른다. 은·는·을·를은 ‘조사’(토씨 아님), `err` 색은 ‘자홍색’(심홍색 아님). 자료 하나에서 답과 예측의 차이는 ‘틀린 만큼’(앞날을 맞히는 편에서는 ‘빗나간 만큼’), 그것을 모두 모은 하나의 값은 ‘틀린 정도’이고 처음 나올 때 ‘틀린 정도(손실)’로 적는다. 길 찾기에서는 ‘적어 둔 칸’과 ‘꺼내 본 칸’. 아직 값이 없는 식의 자리는 ‘–’.
- 참고한 다른 시뮬레이션 사이트의 이름은 쪽에도 코드에도 적지 않는다. 자료 출처와 논문 이야기는 괜찮다.
- 쪽의 글에는 이 사이트의 이름을 쓰지 않는다. 직접 만든 자료의 출처는 “직접 만듦, CC0” 라고 적는다.
- 다른 편을 가리킬 때는 장 번호가 아니라 그 편의 이름으로 부른다. 장 번호는 바뀔 수 있다.
- 본문에 나오는 식의 글자는 `<i>x</i>` 가 아니라 `<M t={itex`x`} />` 로 쓴다. 식과 같은 글꼴로 보인다.

## 7. 맞는지 확인하기

1. **계산.** 알고리즘을 진짜로 돌린다. 그럴듯한 가짜 숫자나 미리 정한 결말은 넣지 않는다. 시험은 자기 코드로 자기 코드를 확인하지 말고 바깥 기준과 견준다. 파이썬의 scikit-learn, SciPy, PyTorch(CPU)에서 얻은 값을 시험 파일에 적어 비교하거나, 완전 탐색·수치 미분처럼 틀릴 수 없는 방법과 견준다. 씨앗 여러 개로 돌려 결과가 설명과 맞는지 센다.
2. **사실.** 이름, 해, 숫자는 기억으로 쓰지 말고 찾아서 확인한다. `ToolSearch` 로 `WebSearch`, `WebFetch` 를 불러 쓸 수 있다. 논문의 해는 처음 공개된 해(아카이브 포함)로 하고 `catalog.ts` 의 `year` 와 다르면 보고에 적는다. 확인하지 못한 것은 쓰지 않는다. 검색어에 사용자나 이 프로젝트에 관한 정보를 넣지 않는다.
3. **타입.** `node tools/check.mjs sims/<slug> worlds/<이름>` 이 “문제 없음”.
4. **시험.** `npx vitest run tests/<파일>`.
5. **자동 점검.** `node tools/qa.mjs <slug> <slug> …` 가 모든 단추와 슬라이더를 눌러 본다. ✗ 는 모두 고친다. △ 는 고치거나 그대로 둔 까닭을 보고에 적는다.
6. **눈으로 보기.** `node tools/shot.mjs <slug> --do "단추 글자" --wait 3000 --out <자기 폴더>` 로 찍어 `Read` 로 **직접 본다**. 적어도 처음 화면 `--full`, 해 보기 단추마다 한 장, `--phone --full`, `--dark`. 겹친 글자, 잘린 이름표, 빈 그림, 너무 작은 것, 뜻이 안 보이는 색, 어색한 줄바꿈을 찾는다. 처음 보는 중학생이 10초 안에 “무엇을 움직이면 무엇이 바뀌는지” 알 수 있는지 스스로 묻는다.
   여러 너비는 `node tools/widths.mjs <slug>` 가 본다. 폭 320부터 1920까지의 처음 모습과, ‘해 보기’를 하나씩 누른 뒤의 모습에서 넘치거나 잘린 글자를 찾는다. 아주 좁은 화면에서만 넘치면 `@media (max-width: 345px)` 로 글자나 간격을 줄인다.
7. **손가락.** 끌 수 있는 것은 휴대전화에서 손가락으로 끌어도 끊기지 않고 쪽이 함께 밀리지 않아야 한다(`touch-action: none`). 누르기만 하는 것에는 `data-grab` 을 달지 않고 `touch-action: manipulation` 으로 둔다. 그러지 않으면 그 위에서 쪽을 넘길 수 없다.
8. **어느 브라우저에서나 같은 결과.** `Math.exp/log/sin/cos/pow` 와 `**` 는 브라우저마다 끝자리가 다르다. 수백 번 되먹이는 계산에서는 결과가 갈리니 `src/worlds/cartpole/exact.ts` 의 함수나 `Math.fround` 로 맞춘다.
9. **빌드한 사이트.** 빌드하면 글꼴이 줄고 스타일이 짧아져 개발 화면과 달라질 수 있다. 오류가 없다는 것만으로 넘어가지 말고, 올리기 전에 첫 화면과 고친 편을 빌드한 판에서 눈으로 본다.

개발 서버는 이미 `http://127.0.0.1:5173` 에 떠 있고 브라우저도 함께 쓴다. 새로 띄우지 않고, 끄지도 않는다. 컴퓨터는 코어 네 개를 여럿이 나눠 쓴다. 파이썬 학습은 `OMP_NUM_THREADS=1`, 10분 안쪽으로 한다. 오래 걸리는 명령은 나누어 돌린다.

## 8. 자주 생기는 문제

- 처음 화면이 비어 있거나 아무 일도 없다 → 의미 있는 상태로 시작한다.
- 조작해도 티가 안 난다 → 값의 범위를 넓히거나 자료를 바꾼다. 중요한 차이는 두 결과를 나란히 보인다.
- 글이 화면과 다르다 → 실행해 보고 고친다. 반대되는 결과가 나오면 자료나 설정이 틀린 것이다. 글로 덮지 않는다.
- 설명이 길다 → 그림이 말하게 하고 글을 줄인다.
- 식만 덩그러니 있다 → 식의 기호가 화면의 무엇인지 하나하나 짚어 준다.
