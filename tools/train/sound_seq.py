"""인코더-디코더 어텐션 받아쓰기 모델. src/worlds/sound/seq.json 을 만든다.

로그 멜 → 합성곱 둘 → 셀프 어텐션 인코더 → 디코더. 디코더는 <받아쓰기> 나 <한국어로> 를 첫 글자로 받아 한 글자씩 잇는다.

    python tools/train/sound_seq.py <작업 폴더> [저장할 json]
"""
import json, math, sys, time
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F
from sound_data import KOREAN, WORDS, MELS, Mels, conditions, load_split, log_mel
from export_weights import pack, save, unpacked

END, WRITE, KO = 0, 1, 2
TOKENS = ['<끝>', '<받아쓰기>', '<한국어로>'] + sorted(set(''.join(WORDS))) + sorted(set(''.join(KOREAN)))
D, HEADS, ENC, DEC, MLP, KERNEL, LEN = 64, 4, 1, 1, 128, 5, 8
code = lambda s: [TOKENS.index(c) for c in s]


def sinus(n, d):
    """몇 번째 칸인지 알려 주는 사인·코사인 무늬"""
    f = torch.exp(-math.log(10000) * torch.arange(d // 2) / (d // 2 - 1)); a = torch.arange(n)[:, None] * f[None]
    return torch.cat([a.sin(), a.cos()], 1)


class Attn(nn.Module):
    def __init__(self, d, h):
        super().__init__(); self.h = h
        self.q, self.k, self.v, self.o = nn.Linear(d, d), nn.Linear(d, d, bias=False), nn.Linear(d, d), nn.Linear(d, d)

    def forward(self, x, m, causal=False):
        s = lambda t: t.unflatten(-1, (self.h, -1)).transpose(1, 2)
        q, k, v = s(self.q(x)), s(self.k(m)), s(self.v(m))
        a = q @ k.transpose(-1, -2) / q.shape[-1] ** 0.5
        if causal:
            a = a.masked_fill(torch.ones(a.shape[-2:], dtype=torch.bool).triu(1), -torch.inf)
        a = a.softmax(-1); self.seen = a  # [묶음, 머리, 쓰는 글자, 시간]
        return self.o((a @ v).transpose(1, 2).flatten(2))


class Block(nn.Module):
    def __init__(self, d, h, mlp, cross):
        super().__init__()
        self.n1, self.self_ = nn.LayerNorm(d), Attn(d, h)
        if cross:
            self.nx, self.cross = nn.LayerNorm(d), Attn(d, h)
        self.n2, self.up, self.down = nn.LayerNorm(d), nn.Linear(d, mlp), nn.Linear(mlp, d)

    def forward(self, x, mem=None):
        y = self.n1(x); x = x + self.self_(y, y, mem is not None)
        if mem is not None:
            x = x + self.cross(self.nx(x), mem)
        return x + self.down(F.gelu(self.up(self.n2(x)), approximate='tanh'))


class Seq(nn.Module):
    def __init__(self, d=D, h=HEADS, enc=ENC, dec=DEC, mlp=MLP, k=KERNEL):
        super().__init__()
        self.conv1, self.conv2 = nn.Conv1d(MELS, d, k, 1, k // 2), nn.Conv1d(d, d, k, 2, k // 2)
        self.enc = nn.ModuleList(Block(d, h, mlp, False) for _ in range(enc)); self.ne = nn.LayerNorm(d)
        self.emb, self.pos = nn.Parameter(torch.randn(len(TOKENS), d) * 0.05), nn.Parameter(torch.randn(LEN, d) * 0.02)
        self.dec = nn.ModuleList(Block(d, h, mlp, True) for _ in range(dec)); self.nd = nn.LayerNorm(d)
        self.register_buffer('time', sinus(50, d), persistent=False)

    def encode(self, m):
        g = lambda t: F.gelu(t, approximate='tanh')
        x = g(self.conv2(g(self.conv1(m)))).transpose(1, 2) + self.time
        for b in self.enc:
            x = b(x)
        return self.ne(x)

    def decode(self, mem, t):
        x = self.emb[t] + self.pos[:t.shape[1]]
        for b in self.dec:
            x = b(x, mem)
        return self.nd(x) @ self.emb.T

    def weights(self):
        """브라우저로 보낼 가중치. 선형 층은 [들어오는 쪽, 나가는 쪽] 으로 뒤집고, 합성곱은 2차원 꼴로 맞춘다"""
        out = {}
        for n, p in self.state_dict().items():
            n = n.replace('self_', 'self').replace('.weight', '.w').replace('.bias', '.b')
            out[n] = p[:, :, None] if n.startswith('conv') and p.dim() == 3 else p.T.contiguous() if p.dim() == 2 and n not in ('emb', 'pos') else p
        return out

    def put(self, w):
        """줄였다가 되돌린 가중치를 넣는다"""
        now = self.state_dict()
        for n in now:
            v = torch.as_tensor(w[n.replace('self_', 'self').replace('.weight', '.w').replace('.bias', '.b')])
            now[n] = v[:, :, 0] if v.dim() == 4 else v.T if v.dim() == 2 and n not in ('emb', 'pos') else v
        self.load_state_dict(now); return self


@torch.no_grad()
def write(net, m, task):
    """가장 그럴듯한 글자를 하나씩 이어 붙인다"""
    out = []
    for b in m.split(512):
        mem = net.encode(b); t = torch.full((len(b), 1), task)
        for _ in range(LEN - 1):
            t = torch.cat([t, net.decode(mem, t)[:, -1].argmax(1, keepdim=True)], 1)
        for r in t[:, 1:].tolist():
            out.append(''.join(TOKENS[k] for k in (r[:r.index(END)] if END in r else r)))
    return out


def score(net, m, y):
    a, b = write(net, m, WRITE), write(net, m, KO)
    return sum(s == WORDS[k] for s, k in zip(a, y)) / len(y), sum(s == KOREAN[k] for s, k in zip(b, y)) / len(y)


def table():
    """[낱말(마지막은 빈 문장), 과제] → 디코더에 넣을 글자들과 맞혀야 할 글자들"""
    I, O = torch.zeros(9, 2, LEN - 1, dtype=torch.long), torch.full((9, 2, LEN - 1), -100)
    for w in range(9):
        for j, lst in enumerate((WORDS, KOREAN)):
            c = code(lst[w]) if w < 8 else []
            I[w, j, :len(c) + 1] = torch.tensor([WRITE + j] + c); O[w, j, :len(c) + 1] = torch.tensor(c + [END])
    return I, O


def guide(y, span, width=0.2):
    """어텐션이 가면 안 되는 정도 [묶음, 과제, 글자, 시간]. 받아쓰기는 글자 차례대로 앞에서 뒤로, 번역은 말이 있는 곳 어디든.
    낱말이 여덟뿐이라 첫 글자만 알면 나머지를 외워 쓸 수 있다. 그러면 소리를 다시 보지 않으므로 이렇게 살짝 이끈다."""
    a, b = span[:, :1] / 2, span[:, 1:] / 2
    x = (torch.arange(50)[None] + 0.5 - a) / (b - a).clamp(min=4)  # 말의 시작이 0, 끝이 1
    n = torch.tensor([len(w) + 1 for w in WORDS] + [1])[y][:, None]
    want = (torch.arange(LEN - 1)[None] + 0.5) / n
    one = 1 - torch.exp(-(x[:, None] - want[:, :, None]) ** 2 / (2 * width ** 2))
    out = (x - x.clamp(0, 1)).abs(); any_ = (1 - torch.exp(-out ** 2 / (2 * (width / 2) ** 2)))[:, None].expand_as(one)
    return torch.stack([one, any_], 1) * (y >= 0)[:, None, None, None]


def train(work, epochs=16, lr=3e-3, seed=0, lead=1.0, forget=0.3, log=print, **shape):
    torch.manual_seed(seed); torch.set_flush_denormal(True)
    data, net = Mels(work, seed), Seq(**shape); I, O = table()
    vx, vy, _ = load_split(work, 'val'); vm = torch.cat([log_mel(b) for b in vx.split(512)])
    opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=0.03, betas=(0.9, 0.98), fused=True); n, N = 0, epochs * len(data)
    log(f'가중치 {sum(p.numel() for p in net.parameters()):,}개'); t0, c0 = time.time(), time.process_time()
    for e in range(epochs):
        net.train(); tot = np.zeros(2)
        for m, y, span in data.epoch():
            for g in opt.param_groups:
                g['lr'] = lr * min(1, (n + 1) / 300) * (1 - 0.98 * n / N)
            i, o, w = I[y].transpose(0, 1).flatten(0, 1), O[y].transpose(0, 1).flatten(0, 1), guide(y, span).transpose(0, 1).flatten(0, 1)
            # 앞에 쓴 글자 열에 셋을 엉뚱한 글자로 바꾼다: 앞글자만 믿지 않고 소리를 듣게
            bad = torch.rand(i.shape) < forget; bad[:, 0] = False
            z = net.decode(net.encode(m).repeat(2, 1, 1), torch.where(bad, torch.randint(3, len(TOKENS), i.shape), i))
            loss = F.cross_entropy(z.flatten(0, 1), o.flatten(), ignore_index=-100, label_smoothing=0.03)
            off = (net.dec[-1].cross.seen.mean(1) * w).sum(-1)[o >= 0].mean()
            opt.zero_grad(); (loss + lead * off).backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step(); tot += [loss.item(), off.item()]; n += 1
        net.eval(); a, b = score(net, vm, vy)
        log(f'{e + 1:2d}  손실 {tot[0] / len(data):.4f}  벗어난 어텐션 {tot[1] / len(data):.3f}  검증 받아쓰기 {a:.4f}  한국어로 {b:.4f}  {time.time() - t0:.0f}초 (계산 {time.process_time() - c0:.0f}초)', flush=True)
    return net


def report(net, work, log=print):
    """시험 자료(학습 때 들은 적 없는 사람들)로 잰다. 8비트로 줄이기 전과 뒤"""
    x, y, _ = load_split(work, 'test'); small = Seq(); small.put(unpacked(pack(net.weights()))).eval(); res = {}
    for name, m in conditions(x):
        a, b = score(net, m, y); a8, b8 = score(small, m, y)
        res[name] = [round(v, 4) for v in (a, b, a8, b8)]
        log(f'{name:12s} 받아쓰기 {a:.4f} → 줄인 뒤 {a8:.4f}   한국어로 {b:.4f} → {b8:.4f}', flush=True)
    return res


if __name__ == '__main__':
    torch.set_num_threads(1)  # 묶음이 작아 여러 갈래로 나누면 도리어 느리다
    net = train(sys.argv[1])
    torch.save(net.state_dict(), f'{sys.argv[1]}/seq.pt')
    if len(sys.argv) > 2:
        save(net.weights(), sys.argv[2])
    json.dump(report(net, sys.argv[1]), open(f'{sys.argv[1]}/seq_report.json', 'w'), ensure_ascii=False)
