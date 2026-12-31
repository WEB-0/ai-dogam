"""메시지 패싱 편(src/sims/mpnn)이 쓰는 분자와 끓는점. src/sims/mpnn/molecules.ts 를 적는다.

    pip download chemicals==1.5.2 --no-deps; pip install rdkit
    python tools/train/data_molecules.py chemicals-1.5.2-py3-none-any.whl [rdkit 을 깐 폴더]

끓는점은 파이썬 꾸러미 chemicals 1.5.2 (Caleb Bell, MIT) 에 든 네 표에서 읽는다: CRC 핸드북, NIST WebBook, Yaws, 위키데이터.
고르는 법: 탄소·수소·산소로만 되고 고리가 없으며 수소를 뺀 원자가 8개 이하인 분자. 두 표 이상에 있고, 절반이 넘는 표가 2도 안에서 맞아야 한다.
값은 표들의 가운데 값이다(5도 넘게 벗어난 표가 있으면 서로 맞는 표들의 가운데 값). 시스·트랜스처럼 이음이 같고 모양만 다른 것은 하나로 모은다.
UNSEEN 은 화면에서 만들 수 있는 분자(탄소 다섯 개까지의 곧은 사슬에 산소 하나)로, 하나도 학습에 쓰지 않는다.
"""
import csv, io, pathlib, statistics as st, sys, zipfile
if len(sys.argv) > 2: sys.path.insert(0, sys.argv[2])
from rdkit import Chem, RDLogger
RDLogger.DisableLog('rdApp.*')
Z = zipfile.ZipFile(sys.argv[1]); text = lambda f: io.StringIO(Z.read('chemicals/' + f).decode('utf8')); cas = lambda s: s.replace('-', '').strip()
def table(f):
    out = {}
    for r in csv.DictReader(text(f), delimiter='\t'):
        try: out[cas(r['CAS'])] = float(r['Tb'])
        except (TypeError, ValueError): pass
    return out
TABLES = [table(f) for f in ('Misc/Physical Constants of Organic Compounds.csv', 'Misc/webbook_constants.tsv', 'Phase Change/Yaws Boiling Points.tsv', 'Misc/wikidata_properties.tsv')]
found = {}
for f in ('example user db', 'pubchem small', 'pubchem large'):
    for line in text(f'Identifiers/chemical identifiers {f}.tsv'):
        p = line.rstrip('\n').split('\t'); m = Chem.MolFromSmiles(p[4]) if not set(p[2]) - set('CHO0123456789') and '.' not in p[4] else None
        if m is None or m.GetNumHeavyAtoms() > 8 or m.GetRingInfo().NumRings(): continue
        a = list(m.GetAtoms())
        if {x.GetSymbol() for x in a} - {'C', 'O'} or not any(x.GetSymbol() == 'C' for x in a) or any(x.GetFormalCharge() or x.GetNumRadicalElectrons() or x.GetIsotope() for x in a): continue
        found.setdefault(Chem.MolToSmiles(m, isomericSmiles=False), set()).add(cas(p[1]))
def degrees(ids):
    v = sorted(st.median(x) for x in ([t[c] for c in ids if c in t] for t in TABLES) if x)
    if len(v) < 2: return None
    best = max(([b for b in v if 0 <= b - a <= 2] for a in v), key=len)
    return None if 2 * len(best) <= len(v) else round(st.median(v if v[-1] - v[0] <= 5 else best) - 273.15, 1)
def chain(m):
    """탄소 다섯 개까지의 곧은 사슬에 산소 하나"""
    a = list(m.GetAtoms()); o = [x for x in a if x.GetSymbol() == 'O']
    if len(o) != 1 or len(a) > 6: return False
    line = {x.GetIdx() for x in a if x.GetSymbol() == 'C'} | ({o[0].GetIdx()} if o[0].GetDegree() == 2 else set())
    return all(sum(n.GetIdx() in line for n in a[i].GetNeighbors()) <= 2 for i in line)
rows = [(m.GetNumHeavyAtoms(), s, t, chain(m)) for s, ids in found.items() if (t := degrees(ids)) is not None for m in [Chem.MolFromSmiles(s)]]; rows.sort()
line = lambda new: ';'.join(f'{s} {t:g}' for _, s, t, c in rows if c == new); n = [sum(r[3] == new for r in rows) for new in (False, True)]
pathlib.Path(__file__).resolve().parents[2].joinpath('src/sims/mpnn/molecules.ts').write_text(f"""/* 탄소·수소·산소로 된 사슬 모양 분자 {sum(n)}개의 끓는점(°C, 1기압). tools/train/data_molecules.py 가 만든 파일이다. 손으로 고치지 않는다.
   값은 파이썬 꾸러미 chemicals 1.5.2 (Caleb Bell, MIT, https://github.com/CalebBell/chemicals) 에 든 CRC 핸드북, NIST WebBook, Yaws, 위키데이터 표의 가운데 값이다.
   분자는 SMILES 로 적었다: C 와 O 가 이어진 차례대로 놓이고, = 은 이중, # 은 삼중 결합, 괄호는 가지이고 수소는 적지 않는다. */
export const MOLECULE_SOURCE = '분자 {sum(n)}개의 끓는점: CRC 핸드북, NIST, Yaws, 위키데이터 표의 가운데 값 (chemicals 1.5.2, MIT)';
const list = (s: string): readonly (readonly [smiles: string, temp: number])[] => s.split(';').map((v) => {{ const [a, b] = v.split(' '); return [a, Number(b)]; }});
/** 학습에 쓴 {n[0]}개 */
export const TAUGHT = list('{line(False)}');
/** 학습에 쓰지 않은 {n[1]}개. 화면에서 만들 수 있는 분자 가운데 끓는점이 알려진 것 모두 */
export const UNSEEN = list('{line(True)}');
""", encoding='utf8'); print(n)
