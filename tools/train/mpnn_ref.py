"""메시지 패싱 신경망(src/sims/mpnn)을 PyTorch Geometric 의 NNConv 와 견주기 위한 값.

    python tools/train/mpnn_ref.py [torch_geometric 을 깐 폴더] [rdkit 을 깐 폴더]   # tests/mpnn.ref.json 을 적는다

화면이 쓰는 가중치를 node 로 꺼내 NNConv(8, 8, nn=Linear(3, 64), aggr='add') 에 넣는다. nn 이 결합의 종류(one-hot)에서 만드는 8 x 8 표가 A, 자기 숫자에 곱하는 lin 이 W 다.
분자는 RDKit 이 SMILES 에서 읽고 수소를 붙인다. 원자의 차례와 이웃 목록까지 화면의 것과 따로 만든 것이다.
"""
import json, pathlib, subprocess, sys
sys.path[:0] = sys.argv[1:]
import torch
from rdkit import Chem
from torch_geometric.nn import NNConv, global_add_pool
torch.set_num_threads(1); torch.set_default_dtype(torch.float64)
ROOT = pathlib.Path(__file__).resolve().parents[2]
JS = """
import { NETS, WIDTH } from './src/sims/mpnn/algo.ts';
import { TAUGHT, UNSEEN } from './src/sims/mpnn/molecules.ts';
console.log(JSON.stringify({ D: WIDTH, nets: NETS, mols: ['O', ...UNSEEN.map((m) => m[0]), ...TAUGHT.map((m) => m[0]).filter((_, i) => i % 9 === 0)] }));
"""
J = json.loads(subprocess.run(['node', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
D, KIND = J['D'], {Chem.BondType.SINGLE: 0, Chem.BondType.DOUBLE: 1, Chem.BondType.TRIPLE: 2}
el, edge, kind, which = [], [], [], []
for g, s in enumerate(J['mols']):
    m, base = Chem.AddHs(Chem.MolFromSmiles(s)), len(el)
    el += [{'C': 0, 'H': 1, 'O': 2}[a.GetSymbol()] for a in m.GetAtoms()]; which += [g] * m.GetNumAtoms()
    for b in m.GetBonds():
        i, j = b.GetBeginAtomIdx() + base, b.GetEndAtomIdx() + base; edge += [(i, j), (j, i)]; kind += [KIND[b.GetBondType()]] * 2
el, which, E, K = torch.tensor(el), torch.tensor(which), torch.tensor(edge).T, torch.eye(3)[torch.tensor(kind)]
rows = []
with torch.no_grad():
    for T, n in enumerate(J['nets']):
        t = {k: torch.tensor(v) for k, v in n.items()}; conv = NNConv(D, D, torch.nn.Linear(3, D * D, bias=False), aggr='add', root_weight=True, bias=True)
        conv.nn.weight.copy_(t['A'].view(3, D * D).T); conv.lin.weight.copy_(t['W'].view(D, D).T); conv.bias.copy_(t['b'])
        h = t['emb'].view(3, D)[el]
        for _ in range(T): h = torch.relu(conv(h, E, K))
        rows.append([round(v, 9) for v in (100 * global_add_pool(h @ t['r'], which).sqrt() - 273.15).tolist()])
f = ROOT / 'tests/mpnn.ref.json'; f.write_text(json.dumps({'mols': J['mols'], 'temp': rows})); print(f, f.stat().st_size // 1024, 'KB', len(J['mols']), '개', [r[:3] for r in rows])
