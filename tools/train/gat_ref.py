"""그래프 어텐션(src/sims/gat)을 PyTorch Geometric 의 GATConv 와 견주기 위한 값.

    python tools/train/gat_ref.py   # tests/gat.ref.json 을 적는다

화면이 쓰는 처음 숫자를 node 로 꺼내 GATConv 에 넣고, 자동 미분과 torch.optim.Adam 으로 200번 고친다.
사람마다의 숫자 h 는 GATConv 가 저마다 다른 번호(one-hot)에 곱하는 W 의 줄이다. 듣는 쪽 a₁ 은 att_dst, 말하는 쪽 a₂ 는 att_src 에 든다.
같은 비율로 섞기(pick 이 거짓)는 a₁ 과 a₂ 를 0에 묶어 둔 것이다. torch_geometric 은 따로 깔아야 한다(pip install torch_geometric).
"""
import json, pathlib, subprocess
import torch
from torch_geometric.nn import GATConv
torch.set_num_threads(1); torch.set_default_dtype(torch.float64)
ROOT = pathlib.Path(__file__).resolve().parents[2]
KNOWN, CASES = [0, 33], [(80, True), (80, False), (3, True), (17, True)]
JS = """
import { KARATE, KARATE_EDGES } from './src/data/karate.ts';
import { neighbors } from './src/worlds/karate/graph.ts';
import { Gat, WIDTH } from './src/sims/gat/algo.ts';
const side = KARATE.map((m) => m.side), near = neighbors(34, KARATE_EDGES);
console.log(JSON.stringify({ edges: KARATE_EDGES, side, near, width: WIDTH, start: CASES.map((seed) => [...new Gat(near, [0, 33], side, seed).H]) }));
""".replace('CASES', json.dumps([c[0] for c in CASES]))
D = json.loads(subprocess.run(['node', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
y, E, X = torch.tensor(D['side']), torch.tensor(D['edges']).T, torch.eye(34)
E = torch.cat([E, E.flip(0)], 1)   # 윗줄이 말하는 사람, 아랫줄이 듣는 사람. 자기 자신은 GATConv 가 더한다

rows = []
for (seed, pick), start in zip(CASES, D['start']):
    conv, read = GATConv(34, D['width'], heads=1, negative_slope=0.2, bias=False), torch.nn.Linear(D['width'], 2)
    with torch.no_grad():
        conv.lin.weight.copy_(torch.tensor(start).view(34, -1).T)
        for w in (conv.att_src, conv.att_dst, read.weight, read.bias): w.zero_()
    conv.att_src.requires_grad_(pick); conv.att_dst.requires_grad_(pick)
    opt, loss = torch.optim.Adam([w for w in [*conv.parameters(), *read.parameters()] if w.requires_grad], lr=0.01), []
    for _ in range(200):
        opt.zero_grad(); l = torch.nn.functional.cross_entropy(read(conv(X, E))[KNOWN], y[KNOWN]); l.backward(); opt.step(); loss.append(l.item())
    h, (pair, a) = conv(X, E, return_attention_weights=True); p = torch.softmax(read(h), -1)[:, 1]
    share = {(int(j), int(i)): float(v) for j, i, v in zip(*pair, a[:, 0].detach())}
    rows.append({'seed': seed, 'pick': pick, 'loss': [round(loss[k], 12) for k in (0, 9, 99, 199)], 'p': [round(v, 10) for v in p.tolist()],
                 'share': [[round(share[j, i], 10) for j in [i, *f]] for i, f in enumerate(D['near'])]})
f = ROOT / 'tests/gat.ref.json'; f.write_text(json.dumps(rows)); print(f, f.stat().st_size // 1024, 'KB', [(r['seed'], r['pick'], r['loss'][-1], round(r['p'][1], 4)) for r in rows])
