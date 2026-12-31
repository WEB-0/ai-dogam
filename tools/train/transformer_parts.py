"""트랜스포머에서 부품을 하나씩 빼고 배우면 무엇이 무너지는가.

    python tools/train/transformer_parts.py easy 2 800     # 거꾸로 쓰기, 2층
    python tools/train/transformer_parts.py hard 8 800     # 거꾸로 쓰면서 바로 앞 수와 더해 끝자리 쓰기, 8층
    python tools/train/transformer_parts.py story 6 1200   # 이야기 이어 쓰기, 6층 (작은 이야기 세계의 자료)

  숫자 8개(0–9)를 한꺼번에 읽고 자리마다 답을 하나씩 낸다. d 32, 머리 4개, 두 겹 신경망 64칸, 자리는 배우는 벡터로 알려 준다.
  씨앗 3개를 한꺼번에 배우고, 새로 만든 2,000줄에서 숫자 하나하나를 맞힌 비율을 찍는다. 찍으면 10%.
  story 는 d 48, 머리 4개. 배우지 않은 이야기 600편에서 다음 조각을 맞힌 비율과 손실을 찍는다.
"""
import sys, time, torch
import torch.nn as nn, torch.nn.functional as F
L, V, D, H, FF, S = 8, 10, 32, 4, 64, 3


class Net(nn.Module):
    def __init__(self, layers, no):
        super().__init__(); self.no, self.n = no, layers; g = torch.Generator().manual_seed(5); r = lambda *s, std=.02: nn.Parameter(torch.randn(S, *s, generator=g) * std)
        self.wte, self.wpe, self.read = r(V, D, std=.3), r(L, D, std=.3), r(D, V, std=D ** -.5)
        small = 1 if no == 'skip' else (2 * layers) ** -.5
        self.b = nn.ModuleList(nn.ParameterDict(dict(qkv=r(D, 3 * D, std=D ** -.5), out=r(D, D, std=D ** -.5 * small), up=r(D, FF, std=D ** -.5), upb=nn.Parameter(torch.zeros(S, 1, 1, FF)), down=r(FF, D, std=FF ** -.5 * small))) for _ in range(layers))
        self.g = nn.Parameter(torch.ones(S, 2 * layers + 1, D)); self.c = nn.Parameter(torch.zeros(S, 2 * layers + 1, D))
    def norm(self, x, i): return x if self.no == 'norm' else F.layer_norm(x, (D,)) * self.g[:, i, None, None] + self.c[:, i, None, None]
    def forward(self, w):
        B = w.shape[1]; m = lambda x, k: torch.einsum('sbtd,sde->sbte', x, k); x = torch.stack([self.wte[s][w[s]] for s in range(S)]) + self.wpe[:, None]; skip = 0 if self.no == 'skip' else 1
        for i, b in enumerate(self.b):
            if self.no != 'attn':
                q, k, v = (t.view(S, B, L, H, D // H).transpose(2, 3) for t in m(self.norm(x, 2 * i), b['qkv']).split(D, -1))
                x = skip * x + m(F.scaled_dot_product_attention(q, k, v).transpose(2, 3).reshape(S, B, L, D), b['out'])
            if self.no != 'mlp': x = skip * x + m(F.gelu(m(self.norm(x, 2 * i + 1), b['up']) + b['upb']), b['down'])
        return m(self.norm(x, 2 * self.n), self.read)


TABLE = torch.randint(V, (V, V), generator=torch.Generator().manual_seed(8))


def data(kind, B, g):
    """easy: 거꾸로 쓰기. hard: 거꾸로 쓰며 바로 앞에 쓴 수와 더한 끝자리. code: 거꾸로 쓰며 바로 앞에 쓴 수와 짝지어 아무렇게나 만든 10×10 암호표에서 찾기"""
    x = torch.randint(V, (S, B, L), generator=g); y = x.flip(-1); before = F.pad(y[..., :-1], (1, 0))
    return x, dict(easy=lambda: y, hard=lambda: (y + before) % V, code=lambda: TABLE[y, before])[kind]()


class Tale(nn.Module):
    """이야기 이어 쓰기 모델. 부품 하나를 뺀다. 지름길을 뺄 때는 신호가 줄지 않게 처음 숫자를 크게 잡는다"""
    def __init__(self, V, layers, no, d=48, ctx=64):
        super().__init__(); from story_gpt import Lin
        self.no, self.d = no, d; big = d ** -.5 if no == 'skip' else None; o = big or .02 / (2 * layers) ** .5; i = big or .02
        self.wte, self.wpe = nn.Parameter(torch.randn(V, d) * .02), nn.Parameter(torch.randn(ctx, d) * .02); ln = lambda: nn.Identity() if no == 'norm' else nn.LayerNorm(d)
        self.b = nn.ModuleList(nn.ModuleDict(dict(ln1=ln(), qkv=Lin(d, 3 * d, i), out=Lin(d, d, o), ln2=ln(), up=Lin(d, 4 * d, i), down=Lin(4 * d, d, o if no != 'skip' else (4 * d) ** -.5))) for _ in range(layers)); self.ln = ln()
    def forward(self, ids):
        x = self.wte[ids] + self.wpe[:ids.shape[1]]; B, T, d = x.shape; skip = 0 if self.no == 'skip' else 1
        for b in self.b:
            if self.no != 'attn':
                q, k, v = (t.view(B, T, 4, d // 4).transpose(1, 2) for t in b['qkv'](b['ln1'](x)).split(d, -1))
                x = skip * x + b['out'](F.scaled_dot_product_attention(q, k, v, is_causal=True).transpose(1, 2).reshape(B, T, d))
            if self.no != 'mlp': x = skip * x + b['down'](F.gelu(b['up'](b['ln2'](x)), approximate='tanh'))
        return self.ln(x) @ self.wte.T


def story(layers, steps, only, seed=0):
    from story_common import PAD, fit, load, padded
    D = load(20000); rows = padded(D.ids(D.test[:600]))
    for no in only:
        torch.manual_seed(seed); t0 = time.time(); m = Tale(len(D.tok.pieces) if hasattr(D.tok, 'pieces') else D.tok.V, layers, no)
        try: hist = fit(m, D, steps=steps, seed=seed, log=steps, threads=1)
        except OverflowError: hist = [(0, 0, float('nan'))]
        with torch.no_grad(): z = m(rows)[:, :-1]; y = rows[:, 1:]; ok = ((z.argmax(-1) == y) & (y != PAD)).sum() / (y != PAD).sum()
        print(f'이야기 {layers}층 | {no or "그대로":6s} | 맞힌 비율 {ok.item():.4f} | 손실 {hist[-1][2]:.4f} | {time.time() - t0:.0f}초', flush=True)


if __name__ == '__main__':
    torch.set_num_threads(1); kind, layers = sys.argv[1], int(sys.argv[2]); steps = int(sys.argv[3]) if len(sys.argv) > 3 else 1500; only = sys.argv[4].split(',') if len(sys.argv) > 4 else ['', 'attn', 'mlp', 'norm', 'skip']
    if kind == 'story': story(layers, steps, only, int(sys.argv[5]) if len(sys.argv) > 5 else 0); sys.exit()
    for no in only:
        t0 = time.time(); net = Net(layers, no); opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-2); sch = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, steps, pct_start=.15); g = torch.Generator().manual_seed(1)
        for s in range(steps):
            x, y = data(kind, 96, g); loss = S * F.cross_entropy(net(x).flatten(0, 2), y.flatten()); opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 3.); opt.step(); sch.step()
        with torch.no_grad(): x, y = data(kind, 2000, torch.Generator().manual_seed(99)); ok = (net(x).argmax(-1) == y).float().mean((1, 2)).tolist()
        print(f'{kind} {layers}층 | {no or "그대로":6s} | ' + ' '.join(f'{v:.4f}' for v in ok) + f' | {time.time() - t0:.0f}초', flush=True)
