"""Node2Vec(src/sims/node2vec)의 걷기와 배우기를 바깥 도구와 견주기 위한 값.

    pip install node2vec gensim        # 0.5.0, 4.4.0 으로 만들었다
    python tools/train/node2vec_ref.py # tests/node2vec.ref.json 을 적는다

걷기: node2vec 꾸러미가 미리 셈해 두는 확률표. 그 표로 사범에게서 출발해 열째로 적힐 사람의 확률까지 셈한다.
배우기: 화면이 쓰는 문장 340개와 처음 자리를 node 로 꺼내, 같은 모델을 PyTorch 자동 미분과 torch.optim.Adam 으로 다시 배운다.
견주기: 같은 문장을 gensim 의 Word2Vec(스킵그램, 네거티브 샘플링)으로 배운 자리.
"""
import json, pathlib, subprocess
import networkx as nx, torch
from gensim.models import Word2Vec
from node2vec import Node2Vec

ROOT = pathlib.Path(__file__).resolve().parents[2]
JS = """
import { KARATE_EDGES } from './src/data/karate.ts';
import { neighbors } from './src/worlds/karate/graph.ts';
import { SEEDS, fresh, habit, learn } from './src/sims/node2vec/algo.ts';
const M = fresh(34, SEEDS.start), b = learn(neighbors(34, KARATE_EDGES), habit(0), SEEDS);
console.log(JSON.stringify({ edges: KARATE_EDGES, walks: b.walks, v: [...M.v], u: [...M.u] }));
"""
D = json.loads(subprocess.run(['node', '--input-type=module', '-e', JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
n, G = 34, nx.Graph(); G.add_nodes_from(range(n)); G.add_edges_from(D['edges'])
out = {'walk': []}

for p, q in [(0.25, 4), (1, 1), (4, 0.25)]:
    g = Node2Vec(G, dimensions=2, walk_length=2, num_walks=1, p=p, q=q, quiet=True).d_graph
    far = {(0, x): 1 / G.degree(0) for x in G[0]}      # (앞사람, 지금 사람)의 확률
    for _ in range(8):
        nxt = {}
        for (a, b), w in far.items():
            for x, c in zip(g[b]['neighbors'], g[b]['probabilities'][a]): nxt[b, x] = nxt.get((b, x), 0) + w * float(c)
        far = nxt
    end = [0.0] * n
    for (_, b), w in far.items(): end[b] += w
    pairs = [(0, 2), (8, 2), (33, 13), (6, 5), (2, 32)]
    out['walk'].append({'p': p, 'q': q, 'tenth': [round(v, 10) for v in end], 'next': [{'prev': a, 'now': b, 'to': [int(x) for x in g[b]['neighbors']], 'chance': [round(float(c), 10) for c in g[b]['probabilities'][a]]} for a, b in pairs]})

torch.set_default_dtype(torch.float64)
T = lambda x: torch.tensor(x).view(n, 2).requires_grad_()
v, u, b, C, loss = T(D['v']), T(D['u']), torch.zeros(n, requires_grad=True), torch.zeros(n, n), []
opt = torch.optim.Adam([v, u, b], lr=0.03)
for w in D['walks']:
    for i, a in enumerate(w):
        for j, c in enumerate(w):
            if i != j and abs(i - j) <= 3: C[a, c] += 1
    opt.zero_grad(); l = -(C * torch.log_softmax(v @ u.T + b, 1)).sum() / C.sum(); l.backward(); opt.step(); loss.append(l.item())
out['learn'] = {'loss': [loss[k] for k in (0, 9, 99, 339)], 'v': [round(x, 9) for x in v.flatten().tolist()]}

out['gensim'] = []
for dim in (2, 16):
    for seed in range(1, 6):
        W = Word2Vec([[str(x) for x in w] for w in D['walks']], vector_size=dim, window=3, sg=1, negative=5, min_count=1, sample=0, epochs=60, seed=seed, workers=1).wv
        out['gensim'].append({'dim': dim, 'seed': seed, 'v': [[round(float(x), 4) for x in W[str(i)]] for i in range(n)]})
f = ROOT / 'tests/node2vec.ref.json'
f.write_text(json.dumps(out)); print(f, f.stat().st_size // 1024, 'KB', '손실', out['learn']['loss'])
