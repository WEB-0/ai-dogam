"""GCN(src/sims/gcn)을 PyTorch 와 견주기 위한 값.

    python tools/train/gcn_ref.py   # tests/gcn.ref.json 을 적는다

배우기: 화면이 쓰는 처음 숫자를 node 로 꺼내, 같은 식을 행렬로 짜고 자동 미분과 torch.optim.Adam 으로 200번 고친다.
섞인 몫: 이웃 평균 행렬의 거듭제곱(numpy).
논문의 식: 이웃의 몫을 D^-1/2 (A+I) D^-1/2 로 나누었을 때 맞히는 사람 수(씨앗 100개의 평균).
"""
import json, pathlib, subprocess
import networkx as nx, numpy as np, torch
torch.set_num_threads(1); torch.set_default_dtype(torch.float64)
ROOT = pathlib.Path(__file__).resolve().parents[2]
CASES = [(0, [0, 33], 19), (1, [0, 33], 19), (2, [0, 33], 19), (3, [0, 33], 19), (2, [16, 25], 19), (8, [0, 33], 19), (32, [0, 33], 19)]
JS = """
import { KARATE, KARATE_EDGES } from './src/data/karate.ts';
import { neighbors } from './src/worlds/karate/graph.ts';
import { Gcn } from './src/sims/gcn/algo.ts';
const side = KARATE.map((m) => m.side), near = neighbors(34, KARATE_EDGES), start = (L, known, seed) => { const g = new Gcn(near, L, known, side, seed); return { dims: g.dims, W: g.W.map((w) => [...w]) }; };
console.log(JSON.stringify({ edges: KARATE_EDGES, side, cases: CASES.map((c) => start(...c)), many: Array.from({ length: 100 }, (_, s) => start(2, [0, 33], s + 1).W[0]) }));
""".replace('CASES', json.dumps(CASES))
D = json.loads(subprocess.run(['node', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
G = nx.Graph(); G.add_nodes_from(range(34)); G.add_edges_from(D['edges'])
A = torch.tensor(nx.to_numpy_array(G, nodelist=range(34))) + torch.eye(34); d = A.sum(1); y = torch.tensor(D['side'])
MEAN, SYM = A / d[:, None], A / torch.sqrt(d[:, None] * d[None])

def run(S, W, known, steps=200):
    W = [w.clone().requires_grad_() for w in W]; b = [torch.zeros(w.shape[-1], requires_grad=True) for w in W] if W[0].dim() == 2 else [torch.zeros(w.shape[0], 1, w.shape[-1], requires_grad=True) for w in W]
    def f():
        h = torch.eye(34)
        for l, (w, c) in enumerate(zip(W, b)):
            h = h @ w
            if S is not None: h = S @ h
            h = h + c
            if l < len(W) - 1: h = torch.relu(h)
        return h
    opt, loss = torch.optim.Adam([*W, *b], lr=0.01), []
    for _ in range(steps):
        opt.zero_grad(); o = f()[..., known, :]; many = o.shape[0] if o.dim() == 3 else 1
        l = torch.nn.functional.cross_entropy(o.reshape(-1, 2), y[known].repeat(many)) * many   # 여러 신경망을 한꺼번에 돌려도 기울기는 저마다의 것
        l.backward(); opt.step(); loss.append(l.item() / many)
    return torch.softmax(f(), -1)[..., 1].detach(), loss

out = {'train': []}
for (L, known, seed), c in zip(CASES, D['cases']):
    p, loss = run(MEAN if L else None, [torch.tensor(w, dtype=torch.float64).view(c['dims'][l], c['dims'][l + 1]) for l, w in enumerate(c['W'])], known)
    out['train'].append({'layers': L, 'known': known, 'seed': seed, 'loss': [round(loss[k], 12) for k in (0, 9, 99, 199)], 'p': [round(v, 10) for v in p.tolist()]})
S = MEAN.numpy()
out['blend'] = {str(L): np.round(np.linalg.matrix_power(S, L), 12).tolist() for L in (2, 32)}
def right(p, known=(0, 33)): sure = torch.maximum(p, 1 - p) >= 0.55; ok = sure & ((p > 0.5).long() == y); keep = [i for i in range(34) if i not in known]; return ok[..., keep].sum(-1).double()
W0 = torch.tensor(D['many'], dtype=torch.float64).view(100, 34, 16)
for tag, M in (('mean', MEAN), ('sym', SYM)): r = right(run(M, [W0, torch.zeros(100, 16, 2)], [0, 33])[0]); out[tag] = [round(r.mean().item(), 2), int(r.min()), int(r.max())]
f = ROOT / 'tests/gcn.ref.json'; f.write_text(json.dumps(out)); print(f, f.stat().st_size // 1024, 'KB', {k: out[k] for k in ('mean', 'sym')}, [(t['layers'], t['known'], t['loss']) for t in out['train']])
