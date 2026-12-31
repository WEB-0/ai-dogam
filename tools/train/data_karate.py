"""재커리의 가라테 동아리 연결망을 화면용 파일로 만든다. 좌표는 힘 기반 배치에서 출발해 겹침과 선 교차를 줄여 고정한다.

    python -I tools/train/data_karate.py <프로젝트의 src/data> [씨앗]

자료: networkx 3.7 의 karate_club_graph() (BSD 3-Clause). 원 논문 Zachary (1977), J. Anthropological Research 33, 452–473.
씨앗 0–7 을 모두 돌려 보았고, 선 교차가 가장 적은 7번(34곳)을 쓴다. 누가 어느 편인지는 배치에 쓰지 않고, 다 놓은 뒤 가로로 눕히는 데만 썼다.
"""
import pathlib, re, sys
import networkx as nx, numpy as np

out, seed = pathlib.Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 7
G = nx.karate_club_graph()
n, E = 34, np.array(sorted(tuple(sorted(e)) for e in G.edges()))
m = len(E)
side = np.array([0 if G.nodes[i]['club'] == 'Mr. Hi' else 1 for i in range(n)])
D = np.array(nx.floyd_warshall_numpy(G, weight=None))
I, J = np.triu_indices(m, 1)
share = (E[I, 0] == E[J, 0]) | (E[I, 0] == E[J, 1]) | (E[I, 1] == E[J, 0]) | (E[I, 1] == E[J, 1])
I, J = I[~share], J[~share]
iu = np.triu_indices(n, 1)
d, w = D[iu], D[iu] ** -2.0
NE = np.array([(k, e) for k in range(n) for e in range(m) if k not in E[e]])


def crossings(P):
    a, b, c, e = P[E[I, 0]], P[E[I, 1]], P[E[J, 0]], P[E[J, 1]]
    o = lambda p, q, r: (q[:, 0] - p[:, 0]) * (r[:, 1] - p[:, 1]) - (q[:, 1] - p[:, 1]) * (r[:, 0] - p[:, 0])
    return int(((o(a, b, c) * o(a, b, e) < 0) & (o(c, e, a) * o(c, e, b) < 0)).sum())


def node_node(P):
    q = P[iu[0]] - P[iu[1]]
    return np.hypot(q[:, 0], q[:, 1])


def node_edge(P):
    p, a, b = P[NE[:, 0]], P[E[NE[:, 1], 0]], P[E[NE[:, 1], 1]]
    ab = b - a
    t = np.clip(((p - a) * ab).sum(1) / ((ab ** 2).sum(1) + 1e-12), 0, 1)
    return np.hypot(*(p - a - t[:, None] * ab).T)


def cost(P):
    """용수철 힘(가까운 사이는 가깝게) + 겹침 벌점 + 교차 벌점 + 종이(2 × 1.4) 밖으로 나간 벌점"""
    r = node_node(P)
    box = (np.maximum(0, np.abs(P[:, 0]) - 1) ** 2).sum() + (np.maximum(0, np.abs(P[:, 1]) - .7) ** 2).sum()
    return (w * (r - .4 * d) ** 2).sum() / 40 + 60 * (np.maximum(0, .17 - r) ** 2).sum() + 60 * (np.maximum(0, .055 - node_edge(P)) ** 2).sum() + .02 * crossings(P) + 60 * box


rg = np.random.default_rng(seed)
pos = nx.kamada_kawai_layout(G, weight=None) if seed == 0 else nx.spring_layout(G, seed=seed, iterations=300, weight=None)
P = np.array([pos[i] for i in range(n)])
P = P - P.mean(0)
v = P[side == 1].mean(0) - P[side == 0].mean(0)
a = np.arctan2(v[1], v[0])
P = P @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]).T
P = P / np.abs(P).max(0) * np.array([1, .7])
if P[1, 1] < 0:
    P[:, 1] *= -1
c, N = cost(P), 26000
best = (c, P.copy())
for k in range(N):
    heat, step = .02 * (1 - k / N) ** 2 + 1e-5, .25 * (1 - k / N) + .012
    i = rg.integers(n)
    q = P[i].copy()
    P[i] += rg.normal(0, step, 2)
    c2 = cost(P)
    if c2 < c or rg.random() < np.exp((c - c2) / heat):
        c = c2
    else:
        P[i] = q
    if c < best[0]:
        best = (c, P.copy())
P = np.round(best[1], 3)
print(f'씨앗 {seed}: 벌점 {cost(P):.4f}, 교차 {crossings(P)}, 점 사이 최소 {node_node(P).min():.3f}, 점과 남의 선 사이 최소 {node_edge(P).min():.3f}, x {P[:, 0].min()}…{P[:, 0].max()}, y {P[:, 1].min()}…{P[:, 1].max()}')

real = [set(np.where(side == s)[0].tolist()) for s in (0, 1)]
q_real = nx.community.modularity(G, real, weight=None)
parts = max((nx.community.louvain_communities(G, weight=None, seed=s) for s in range(200)), key=lambda p: nx.community.modularity(G, p, weight=None))
parts = sorted(parts, key=min)
q_best = nx.community.modularity(G, parts, weight=None)
label = ''.join(str(next(k for k, p in enumerate(parts) if i in p)) for i in range(n))
pr = nx.pagerank(G, alpha=.85, weight=None, tol=1e-14, max_iter=1000)
print('실제 편 Q', q_real, '루뱅 200번 가운데 최고 Q', q_best, [len(p) for p in parts], '삼각형', sum(nx.triangles(G).values()) // 3, '편을 넘는 줄', nx.cut_size(G, *real))

num = lambda v, k=3: f'{v:.{k}f}'.rstrip('0').rstrip('.').replace('-0.', '-.').replace('0.', '.') if abs(v) < 1 and v != 0 else f'{v:g}'
lines = lambda it, per: '\n'.join('\t' + ','.join(it[i:i + per]) + ',' for i in range(0, len(it), per))
notice = pathlib.Path(nx.__file__).parent.parent / f'networkx-{nx.__version__}.dist-info/licenses/LICENSE.txt'
text = notice.read_text().split('::', 1)[1].strip('\n')
text = '\n'.join(re.sub(r'\s*<[^>]*>', '', l).strip() for l in text.splitlines())  # 메일 주소만 뺀다
assert '`' not in text and '$' not in text and '\\' not in text
(out / 'karate.ts').write_text(f'''/*
  어느 대학 가라테 동아리 회원 34명과, 동아리 밖에서도 어울린 사이를 이은 줄 78개. 1970년대에 사범과 회장이 다투다 동아리가 둘로 갈라졌다.
  Zachary (1977), Journal of Anthropological Research 33. 자료는 networkx {nx.__version__} 에 든 것 (BSD 3-Clause, © NetworkX Developers)
  https://networkx.org/documentation/stable/reference/generated/networkx.generators.social.karate_club_graph.html
  tools/train/data_karate.py 가 만든 파일이다. 손으로 고치지 않는다.
  번호는 0부터 센다(논문은 1부터). 사범은 0번, 회장은 33번이다. side 는 갈라진 뒤에 실제로 들어간 동아리다.
  8번(논문의 9번)은 회장 쪽 사람이었는데도 갈라질 때 사범 편으로 갔다. 줄만 보고 편을 맞히는 방법들이 자주 틀리는 자리다.
*/
export const KARATE_SOURCE = '재커리의 가라테 동아리 (Zachary 1977, networkx 자료, BSD 3-Clause)';
export const KARATE_SIDES = ['사범 편', '회장 편'] as const;
export const INSTRUCTOR = 0, PRESIDENT = 33;

export interface Member {{
	/** 0…33 */
	id: number;
	/** 갈라진 뒤 들어간 곳. 0 사범 편(17명), 1 회장 편(17명) */
	side: 0 | 1;
	/** 화면 자리. x 는 −1…1, y 는 −0.7…0.7 (위가 양수). 서로 {node_node(P).min():.3f} 이상 떨어져 있다 */
	x: number; y: number;
}}
/* [편, x, y]. 힘 기반 배치에서 출발해 겹침과 선 교차를 줄인 고정 자리 (교차 {crossings(P)}곳) */
const ROWS: readonly (readonly [0 | 1, number, number])[] = [
{lines([f'[{side[i]},{num(P[i, 0])},{num(P[i, 1])}]' for i in range(n)], 10)}
];
export const KARATE: readonly Member[] = ROWS.map(([side, x, y], id) => ({{ id, side, x, y }}));
/** 줄 78개. [작은 번호, 큰 번호] */
export const KARATE_EDGES: readonly (readonly [a: number, b: number])[] = [
{lines([f'[{a},{b}]' for a, b in E], 16)}
];
/** 같은 차례의 78개. 둘이 동아리 밖에서 함께한 자리가 몇 가지인가 (1–7) */
export const KARATE_WEIGHTS: readonly number[] = [
{lines([str(G[a][b]['weight']) for a, b in E], 39)}
];
/** 저마다 줄로 이어진 사람들 */
export const KARATE_NEIGHBORS: readonly (readonly number[])[] = KARATE.map(({{ id }}) => KARATE_EDGES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])));

/** 계산이 맞는지 견주어 보는 기준값 (networkx {nx.__version__}, 줄의 무게는 쓰지 않음) */
export const KARATE_CHECK = {{
	/** 실제로 갈라진 두 편의 모듈성 */
	realQ: {q_real:.6f},
	/** 루뱅을 200번 돌려 얻은 가장 높은 모듈성과 그때의 묶음 ({len(parts)}개) */
	bestQ: {q_best:.6f},
	bestGroups: '{label}',
	/** 페이지랭크 (따라갈 확률 0.85, 모두 더하면 1) */
	pagerank: [{','.join(f'{pr[i]:.6f}'.lstrip('0') for i in range(n))}]
}} as const;

/** 자료를 다시 나눠 줄 때 함께 실어야 하는 글. 빌드하면 주석이 사라지므로 출처 화면에서 이 값을 보여 준다 (원문에서 메일 주소만 뺐다) */
export const KARATE_LICENSE = `{text}`;
''')
print('karate.ts', (out / 'karate.ts').stat().st_size)
