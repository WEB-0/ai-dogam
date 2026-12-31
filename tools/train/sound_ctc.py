"""CTC 받아쓰기 모델: 로그 멜 → 합성곱 → 20ms 마다 글자 확률. src/worlds/sound/ctc.json 을 만든다.

    python tools/train/sound_ctc.py <작업 폴더> [저장할 json]
"""
import json, sys, time
import torch, torch.nn as nn, torch.nn.functional as F
from sound_data import WORDS, MELS, Mels, conditions, load_split
from export_weights import pack, save, unpacked

LETTERS = '·' + ''.join(sorted(set(''.join(WORDS))))  # 0번은 빈칸
CH, SHAPE = 64, ((5, 1), (5, 2), (5, 4), (5, 2))  # (칸 수, 벌림)


class Ctc(nn.Module):
    """시간 방향 합성곱을 건너뛰기로 쌓는다. 20ms 마다 한 번씩, 앞뒤 0.38초를 보고 글자를 정한다"""

    def __init__(self, ch=CH, shape=SHAPE):
        super().__init__()
        self.conv = nn.ModuleList([nn.Conv1d(MELS, ch, 5, 2, 2, bias=False)] + [nn.Conv1d(ch, ch, k, 1, k // 2 * d, d, bias=False) for k, d in shape])
        self.bn = nn.ModuleList(nn.BatchNorm1d(ch) for _ in self.conv)
        self.head = nn.Conv1d(ch, len(LETTERS), 1)

    def forward(self, m):
        x = 0
        for c, b in zip(self.conv, self.bn):
            y = F.relu(b(c(m))); x = m = x + y
        return self.head(x)  # [B, 글자, 50]

    def fused(self):
        """배치 정규화를 앞의 합성곱에 녹여 넣은 가중치 (추론에는 합성곱과 ReLU 만 남는다)"""
        out = {}
        for i, (c, b) in enumerate(zip(self.conv, self.bn)):
            s = b.weight / torch.sqrt(b.running_var + b.eps)
            out[f'conv{i}.w'] = (c.weight * s[:, None, None])[:, :, None]
            out[f'conv{i}.b'] = b.bias - b.running_mean * s
        out['head.w'], out['head.b'] = self.head.weight[:, :, None], self.head.bias
        return {k: v.detach() for k, v in out.items()}


def run_fused(w, m, shape=SHAPE):
    """녹인 가중치로 계산 (브라우저 쪽과 같은 셈)"""
    w = {k: torch.as_tensor(v) for k, v in w.items()}
    x = m = F.relu(F.conv1d(m, w['conv0.w'][:, :, 0], w['conv0.b'], 2, 2))
    for i, (k, d) in enumerate(shape, 1):
        x = x + F.relu(F.conv1d(x, w[f'conv{i}.w'][:, :, 0], w[f'conv{i}.b'], 1, k // 2 * d, d))
    return F.conv1d(x, w['head.w'][:, :, 0], w['head.b'])


def greedy(logits):
    """시간마다 가장 그럴듯한 글자를 고르고, 이어진 같은 글자를 합치고, 빈칸을 지운다"""
    out = []
    for p in logits.argmax(1).tolist():
        out.append(''.join(LETTERS[k] for i, k in enumerate(p) if k and (i == 0 or p[i - 1] != k)))
    return out


def edits(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        q, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            q, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, q + (x != y))
    return d[-1]


def score(f, m, y):
    with torch.no_grad():
        got = [t for b in m.split(512) for t in greedy(f(b))]
    want = [WORDS[k] for k in y]
    return sum(a == b for a, b in zip(got, want)) / len(want), sum(edits(a, b) for a, b in zip(got, want)) / sum(map(len, want)), got


def train(work, epochs=20, lr=3e-3, seed=0, ch=CH, shape=SHAPE, log=print):
    torch.manual_seed(seed); torch.set_flush_denormal(True)
    from sound_data import log_mel
    data, net = Mels(work, seed), Ctc(ch, shape)
    vx, vy, _ = load_split(work, 'val'); vm = torch.cat([log_mel(b) for b in vx.split(512)])
    code = [torch.tensor([LETTERS.index(c) for c in w]) for w in WORDS] + [torch.zeros(0, dtype=torch.long)]
    opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=0.02, fused=True)
    log(f'가중치 {sum(p.numel() for p in net.parameters()):,}개'); t0, c0, n, N = time.time(), time.process_time(), 0, epochs * len(data)
    for e in range(epochs):
        net.train(); tot = 0
        for m, y, _ in data.epoch():
            for g in opt.param_groups:  # 처음 200걸음은 천천히 키우고, 그 뒤로는 끝까지 고르게 줄인다
                g['lr'] = lr * min(1, (n + 1) / 200) * (1 - 0.98 * n / N)
            tg = [code[k] for k in y.tolist()]; n += 1
            with torch.autocast('cpu', torch.bfloat16):
                z = net(m)
            lp = z.float().log_softmax(1).permute(2, 0, 1)
            loss = F.ctc_loss(lp, torch.cat(tg), torch.full((len(y),), lp.shape[0]), torch.tensor([len(t) for t in tg]), zero_infinity=True)
            opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(), 1.0); opt.step(); tot += loss.item()
        net.eval(); a, c, _ = score(net, vm, vy)
        log(f'{e + 1:2d}  손실 {tot / len(data):.4f}  검증 정확도 {a:.4f}  글자 오류 {c:.4f}  {time.time() - t0:.0f}초 (계산 {time.process_time() - c0:.0f}초)', flush=True)
    return net


def report(net, work, log=print):
    """시험 자료(학습 때 들은 적 없는 사람들)로 잰다. 8비트로 줄이기 전과 뒤"""
    x, y, _ = load_split(work, 'test'); w = net.fused(); q = unpacked(pack(w)); res = {}
    for name, m in conditions(x):
        a, c, _ = score(lambda b: run_fused(w, b), m, y); a8, c8, _ = score(lambda b: run_fused(q, b), m, y)
        res[name] = [round(a, 4), round(c, 4), round(a8, 4), round(c8, 4)]
        log(f'{name:12s} 정확도 {a:.4f} → 줄인 뒤 {a8:.4f}   글자 오류 {c:.4f} → {c8:.4f}', flush=True)
    return res


if __name__ == '__main__':
    torch.set_num_threads(1)  # 묶음이 작아 여러 갈래로 나누면 도리어 느리다
    net = train(sys.argv[1])
    torch.save(net.state_dict(), f'{sys.argv[1]}/ctc.pt')
    if len(sys.argv) > 2:
        save(net.fused(), sys.argv[2])
    json.dump(report(net, sys.argv[1]), open(f'{sys.argv[1]}/ctc_report.json', 'w'), ensure_ascii=False)
