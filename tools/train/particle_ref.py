"""격자 위의 정확한 베이즈 필터(뽑기 없음)를 NumPy 로 따로 짜서, 점 2만 개짜리 파티클 필터와 견준다. 자료는 particle_dump.mts 가 만든다."""
import json, sys, numpy as np
D = json.load(open(sys.argv[1])); H = 0.05; NX, NY = int(16 / H), int(8 / H)
X, Y = np.meshgrid((np.arange(NX) + .5) * H, (np.arange(NY) + .5) * H)          # [y, x]
W = np.array(D['walls'], float); REACH, SLACK, SHAKE = 3.5, .4, .1
solid = (X > 2.6) & (X < 10.6) & (Y < 1.8)
# 벽까지의 거리: 광선과 선분이 만나는 매개변수를 모든 칸에서 한꺼번에 구한다
def cast(dx, dy):
    best = np.full(X.shape, REACH)
    for ax, ay, bx, by in W:
        ex, ey = bx - ax, by - ay; den = dx * ey - dy * ex
        if abs(den) < 1e-12: continue
        s = ((ax - X) * ey - (ay - Y) * ex) / den; u = ((ax - X) * dy - (ay - Y) * dx) / den
        hit = (s >= 0) & (u >= -1e-9) & (u <= 1 + 1e-9); best = np.where(hit & (s < best), s, best)
    return best
B = [cast(1, 0), cast(0, 1), cast(-1, 0), cast(0, -1)]
def crosses(x0, y0, x1, y1):
    out = np.zeros(np.broadcast(x0, x1).shape, bool)
    for ax, ay, bx, by in W:
        ex, ey = bx - ax, by - ay; side = lambda px, py: ex * (py - ay) - ey * (px - ax)
        s0, s1 = side(x0, y0), side(x1, y1); dx, dy = x1 - x0, y1 - y0
        t0 = dx * (ay - y0) - dy * (ax - x0); t1 = dx * (by - y0) - dy * (bx - x0)
        out |= (s0 * s1 <= 0) & (t0 * t1 <= 0) & ((np.abs(dx) + np.abs(dy)) > 0)
    return out
def inside(x, y): return (x > 0) & (x < 16) & (y > 0) & (y < 8) & ~((x > 2.6) & (x < 10.6) & (y < 1.8))
# 흩어 뿌리기: 정규분포를 칸 넓이만큼 적분한 알맹이. 벽을 넘는 몫은 제자리에 둔다
R = 8; from math import erf
k1 = np.array([.5 * (erf((i + .5) * H / SHAKE / 2 ** .5) - erf((i - .5) * H / SHAKE / 2 ** .5)) for i in range(-R, R + 1)]); k1 /= k1.sum()
moves = [(i, j, k1[i + R] * k1[j + R]) for i in range(-R, R + 1) for j in range(-R, R + 1) if k1[i + R] * k1[j + R] > 1e-7]
OK = {}
for i, j, _ in moves:
    x1, y1 = X + i * H, Y + j * H; OK[i, j] = inside(x1, y1) & ~crosses(X, Y, x1, y1) if (i or j) else np.ones(X.shape, bool)
def roll(P, i, j):
    out = np.zeros_like(P); a = slice(max(0, j), NY + min(0, j)); b = slice(max(0, i), NX + min(0, i)); c = slice(max(0, -j), NY + min(0, -j)); d = slice(max(0, -i), NX + min(0, -i)); out[a, b] = P[c, d]; return out
def blur(P):
    out = np.zeros_like(P)
    for i, j, w in moves: ok = OK[i, j]; out += roll(P * ok * w, i, j) + P * ~ok * w
    return out
def shift(P, ox, oy):
    P = P * (inside(X + ox, Y + oy) & ~crosses(X, Y, X + ox, Y + oy)); fx, fy = ox / H, oy / H; i, j = int(np.floor(fx)), int(np.floor(fy)); a, b = fx - i, fy - j
    return sum(roll(P * w, i + p, j + q) for p, q, w in ((0, 0, (1 - a) * (1 - b)), (1, 0, a * (1 - b)), (0, 1, (1 - a) * b), (1, 1, a * b)))
rooms = [(X >= r['x0']) & (X < r['x1']) & (Y >= r['y0']) & (Y < r['y1']) for r in D['rooms']]
for run in D['runs']:
    P = np.where(solid, 0., 1.); P /= P.sum(); worst = 0; wn = 0
    for t in range(25):
        if t: P = shift(P, *run['odo'][t]); P[solid] = 0
        L = 1.
        for d in range(4): L = L * np.exp(-.5 * ((B[d] - run["z"][t][d]) / SLACK) ** 2)
        P = P * L; P /= P.sum(); S = [float(P[m].sum()) for m in rooms]; near = float(P[(X - run['robot'][t][0]) ** 2 + (Y - run['robot'][t][1]) ** 2 < 1].sum())
        worst = max(worst, max(abs(a - b) for a, b in zip(S, run['rooms'][t]))); wn = max(wn, abs(near - run['near'][t]))
        if run['seed'] == 1 and t % 3 == 0: print(t, '격자', [round(v, 3) for v in S], round(near, 3), '점', [round(v, 3) for v in run['rooms'][t]], round(run['near'][t], 3))
        P = blur(P)
    print('씨앗', run['seed'], '방마다 몫의 가장 큰 차이', round(worst, 4), '1 m 안의 몫 차이', round(wn, 4))
