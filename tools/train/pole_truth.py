"""막대 세우기(src/worlds/cartpole/trial.ts)의 정답 지도를 촘촘한 격자에서 값 반복으로 구한다.
DQN 과 점수표가 배운 지도를 견줄 바깥 기준이다. 물리는 행렬식을 NumPy 로 푼 것이라 TypeScript 의 식과 따로다.

    OMP_NUM_THREADS=1 python tools/train/pole_truth.py > tests/pole.ref.json
"""
import json
import numpy as np

G, CART, POLE, HALF, FORCE, DT = 9.8, 1.0, 0.1, 0.5, 10.0, 0.02
RUB_CART, RUB_POLE, TIP, WIDE = 0.0005, 0.000002, np.radians(12), np.radians(150)
BLOW, GUST, GAMMA = 0.01, 1.6, 0.97


def accel(v, a, w, F):
    """[수레, 막대]의 운동 방정식을 2×2 연립방정식으로 놓고 푼다."""
    M = np.array([[CART + POLE, POLE * HALF * np.cos(a)], [POLE * HALF * np.cos(a), 4 / 3 * POLE * HALF**2]])
    b = np.array([F + POLE * HALF * w * w * np.sin(a) - RUB_CART * np.sign(v), POLE * G * HALF * np.sin(a) - RUB_POLE * w])
    return np.linalg.solve(M, b)


def main():
    r = np.random.default_rng(0)
    phys = []
    for _ in range(12):
        v, a, w, F = r.uniform(-2, 2), r.uniform(-1.4, 1.4), r.uniform(-3, 3), r.uniform(-10, 10)
        phys.append([float(x) for x in (v, a, w, F, *accel(v, a, w, F))])

    na, nw = 161, 281                      # 기울기 ±12도, 빠르기 ±300도/초
    A, W = np.linspace(-TIP, TIP, na), np.linspace(-2 * WIDE, 2 * WIDE, nw)
    aa, ww = np.meshgrid(A, W, indexing="ij")
    push = {}
    for k, F in ((0, -FORCE), (1, FORCE)):
        acc = np.array([[accel(0.0, x, y, F)[1] for y in W] for x in A])
        push[k] = (aa + DT * ww, ww + DT * acc)

    def look(V, a, w):
        i = np.clip((a + TIP) / (2 * TIP) * (na - 1), 0, na - 1.000001)
        j = np.clip((w + 2 * WIDE) / (4 * WIDE) * (nw - 1), 0, nw - 1.000001)
        i0, j0 = i.astype(int), j.astype(int)
        u, v = i - i0, j - j0
        return (1 - u) * (1 - v) * V[i0, j0] + u * (1 - v) * V[i0 + 1, j0] + (1 - u) * v * V[i0, j0 + 1] + u * v * V[i0 + 1, j0 + 1]

    gx, gw = np.polynomial.legendre.leggauss(12)
    V = np.zeros((na, nw))
    for it in range(2000):
        Q = []
        for k in (0, 1):
            a, w = push[k]
            fell = np.abs(a) > TIP
            calm = look(V, a, w)
            blown = sum(q * look(V, a, w + GUST * x) for x, q in zip(gx, gw)) / 2
            Q.append(np.where(fell, 0.0, 3 * (1 - np.abs(a) / TIP) + GAMMA * ((1 - BLOW) * calm + BLOW * blown)))
        new = np.maximum(*Q)
        gap = np.abs(new - V).max()
        V = new
        if gap < 1e-6:
            break
    n = 24
    c = (np.arange(n) + 0.5) / n * 2 - 1
    ca, cw = np.meshgrid(c * TIP, c * WIDE, indexing="xy")   # 줄 = 빠르기, 칸 = 기울기
    L, R = look(Q[0], ca, cw), look(Q[1], ca, cw)
    print(json.dumps({"physics": phys, "n": n, "left": np.round(L, 2).tolist(), "right": np.round(R, 2).tolist(), "sweeps": it + 1}))


if __name__ == "__main__":
    main()
