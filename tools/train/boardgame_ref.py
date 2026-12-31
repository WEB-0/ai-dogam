"""알파제로 편의 신경망과 탐색을 파이썬으로 따로 짜서 견줄 값을 만든다 (tests/alphazero.test.ts 에 옮겨 적는다).

    python tools/train/boardgame_ref.py [탐색 횟수=100] > 적을_줄들.txt

판은 글자 목록으로, 신경망은 PyTorch 로, 나무는 파이썬 객체로 둔다. 자바스크립트 쪽의 비트판·배열 나무와 코드를 나누어 쓰지 않는다.
한 줄: 둔 열들, 세대, 첫 느낌 다섯(만분율), 판세(만분율), 열마다 시험한 횟수, 탐색 뒤의 판세(만분율)
"""
import base64, json, math, pathlib, random, sys
import numpy as np
import torch

HERE = pathlib.Path(__file__).resolve().parents[2]
W, H, C = 5, 4, 1.5
KIND = {8: '<i1', 16: '<i2', 32: '<f4'}
NET = {k: torch.tensor(np.frombuffer(base64.b64decode(v['data']), KIND[v['bits']]).astype(np.float64).reshape(v['shape']) * v['scale']) for k, v in json.loads((HERE / 'src/sims/alphazero/nets.json').read_text()).items()}
HID = NET['b1'].shape[1]


def drop(board, col, who):
    """board[행][열], 맨 아래가 0행. 돌을 떨어뜨린 새 판"""
    new = [r[:] for r in board]
    for r in range(H):
        if new[r][col] == '.':
            new[r][col] = who
            return new
    raise ValueError('꽉 찬 열')


def four(b, who):
    for r in range(H):
        for c in range(W):
            for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                if all(0 <= r + dr * k < H and 0 <= c + dc * k < W and b[r + dr * k][c + dc * k] == who for k in range(4)):
                    return True
    return False


def free(b):
    return [c for c in range(W) if b[H - 1][c] == '.']


def look(g, b, me, you):
    """입력은 열마다 아래에서 위로: 내 돌 20칸, 상대 돌 20칸"""
    x = torch.tensor([float(b[r][c] == who) for who in (me, you) for c in range(W) for r in range(H)], dtype=torch.float64)
    a = torch.relu(x @ NET['w1'][g].reshape(2 * W * H, HID) + NET['b1'][g])
    a = torch.relu(a @ NET['w2'][g].reshape(HID, HID) + NET['b2'][g])
    z = a @ NET['wo'][g].reshape(HID, W + 1) + NET['bo'][g]
    mask = torch.tensor([0.0 if c in free(b) else -math.inf for c in range(W)], dtype=torch.float64)
    return torch.softmax(z[:W] + mask, 0).tolist(), math.tanh(float(z[W]))


class Node:
    def __init__(self, board, me, you, prior):
        self.board, self.me, self.you, self.prior = board, me, you, prior
        self.n, self.total, self.kids = 0, 0.0, {}


def visit(node, g):
    """한 번 내려갔다 올라온다. 이 마디에서 둘 쪽이 본 값을 돌려준다"""
    node.n += 1
    if four(node.board, node.you):
        return -1.0
    if not free(node.board):
        return 0.0
    if not node.kids:
        p, v = look(g, node.board, node.me, node.you)
        node.kids = {c: Node(drop(node.board, c, node.me), node.you, node.me, p[c]) for c in free(node.board)}
        return v
    N = node.n - 1  # 이번을 빼고 이 마디를 지나간 횟수
    best = max(node.kids.values(), key=lambda k: (k.total / k.n if k.n else 0.0) + C * k.prior * math.sqrt(N + 1) / (1 + k.n))
    v = -visit(best, g)
    best.total += v
    return v


def main():
    sims = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    rnd, rows = random.Random(7), []
    lines = ['101233', '323340', '142440', '030303', '']
    while len(lines) < 16:
        line, b, me, you = '', [['.'] * W for _ in range(H)], 'x', 'o'
        for _ in range(rnd.randrange(2, 13)):
            c = rnd.choice(free(b))
            b, line, me, you = drop(b, c, me), line + str(c), you, me
            if four(b, you):
                break
        if not four(b, you):
            lines.append(line)
    last = NET['b1'].shape[0] - 1
    for i, line in enumerate(lines):
        b, me, you = [['.'] * W for _ in range(H)], 'x', 'o'
        for c in line:
            b, me, you = drop(b, int(c), me), you, me
        for g in ((0, last // 2, last) if i < 5 else ((i * 3) % (last + 1),)):
            p, v = look(g, b, me, you)
            root = Node(b, me, you, 1.0)
            root.kids = {c: Node(drop(b, c, me), you, me, p[c]) for c in free(b)}
            total = 0.0
            for _ in range(sims):
                total += visit(root, g)
            print(line or '-', g, ' '.join(str(round(1e4 * q)) for q in p), round(1e4 * v), ' '.join(str(root.kids[c].n if c in root.kids else 0) for c in range(W)), round(1e4 * total / sims), sep='|')


main()
