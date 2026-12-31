/* 작은 비전 트랜스포머(tools/train/vit.py 의 Vit)의 앞계산과 거꾸로 계산을 그림 한 장씩 하는 빠른 판. 코어 하나에서 PyTorch 보다 몇 배 빠르다.
   gcc -O3 -march=native -ffast-math -mprefer-vector-width=512 -shared -fPIC vit_kernel.c -o vit_kernel.so -lmvec -lm      (vit.py 가 알아서 한다)
   기울기는 `vit.py check` 가 PyTorch 와 견준다. 가중치는 한 줄로 이어 받는다. 차례는 vit.py 의 ORDER 와 같다. w 는 모두 [들어오는 수, 나가는 수]. */
#include <math.h>
#include <string.h>
#include <stdlib.h>
typedef struct { int side, n, d, L, H, m, where; } Cfg;
enum { MAXN = 200 };

/* 자주 쓰는 크기(48, 96, 144)는 상수로 못박아 컴파일러가 반복문을 풀게 한다 */
#define FIX(b, call) switch (b) { case 48: call(48); break; case 96: call(96); break; case 144: call(144); break; default: call(b); }
static inline __attribute__((always_inline)) void lin_(const float *X, int N, int a, const float *W, const float *B, const int b, float *Y) {
	for (int t = 0; t < N; t++) {
		const float *x = X + t * a; float *restrict y = Y + t * b; int i = 0;
		memcpy(y, B, b * sizeof(float));
		for (; i + 4 <= a; i += 4) { const float *w = W + i * b, p = x[i], q = x[i + 1], r = x[i + 2], s = x[i + 3]; for (int o = 0; o < b; o++) y[o] += p * w[o] + q * w[o + b] + r * w[o + 2 * b] + s * w[o + 3 * b]; }
		for (; i < a; i++) { const float *w = W + i * b, p = x[i]; for (int o = 0; o < b; o++) y[o] += p * w[o]; }
	}
}
static void lin(const float *X, int N, int a, const float *W, const float *B, int b, float *Y) {
	#define GO(b) lin_(X, N, a, W, B, b, Y)
	FIX(b, GO)
	#undef GO
}
static const float ZERO[1024];
/* dX = dY·Wᵀ (WT 는 뒤집어 둔 W. dX 가 0 이면 건너뛴다), dW += Xᵀ·dY, dB += dY */
static inline __attribute__((always_inline)) void outer_(const float *X, int N, int a, const int b, const float *dY, float *dW, float *dB) {
	for (int i = 0; i < a; i++) {
		float *restrict w = dW + i * b; int t = 0;
		for (; t + 4 <= N; t += 4) { const float *g = dY + t * b, p = X[t * a + i], q = X[(t + 1) * a + i], r = X[(t + 2) * a + i], s = X[(t + 3) * a + i]; for (int o = 0; o < b; o++) w[o] += p * g[o] + q * g[o + b] + r * g[o + 2 * b] + s * g[o + 3 * b]; }
		for (; t < N; t++) { const float *g = dY + t * b, p = X[t * a + i]; for (int o = 0; o < b; o++) w[o] += p * g[o]; }
	}
	for (int t = 0; t < N; t++) for (int o = 0; o < b; o++) dB[o] += dY[t * b + o];
}
static void lin_back(const float *X, int N, int a, const float *WT, int b, const float *dY, float *dX, float *dW, float *dB) {
	if (dX) lin(dY, N, b, WT, ZERO, a, dX);
	#define GO(b) outer_(X, N, a, b, dY, dW, dB)
	FIX(b, GO)
	#undef GO
}
static void norm(const float *X, int N, int d, const float *g, const float *b, float *Z, float *S, float *Y) {
	for (int t = 0; t < N; t++) {
		const float *x = X + t * d; float *restrict z = Z + t * d, *restrict y = Y + t * d, u = 0, v = 0;
		for (int i = 0; i < d; i++) u += x[i];
		u /= d;
		for (int i = 0; i < d; i++) v += (x[i] - u) * (x[i] - u);
		float s = S[t] = 1 / sqrtf(v / d + 1e-5f);
		for (int i = 0; i < d; i++) { z[i] = (x[i] - u) * s; y[i] = z[i] * g[i] + b[i]; }
	}
}
/* dX += … */
static void norm_back(const float *dY, int N, int d, const float *g, const float *Z, const float *S, float *dX, float *dG, float *dB) {
	for (int t = 0; t < N; t++) {
		const float *y = dY + t * d, *z = Z + t * d; float *x = dX + t * d, u = 0, v = 0, s = S[t];
		for (int i = 0; i < d; i++) { float q = y[i] * g[i]; u += q; v += q * z[i]; dG[i] += y[i] * z[i]; dB[i] += y[i]; }
		u /= d; v /= d;
		for (int i = 0; i < d; i++) x[i] += s * (y[i] * g[i] - u - z[i] * v);
	}
}

typedef struct { float *x0, *x1, *a, *z1, *s1, *q, *att, *y, *b, *z2, *s2, *u, *gu, *du; } Lay;
typedef struct { Lay l[8]; float *patch, *x, *z, *s, *o, *dx, *t1, *t2; } Desk;
static float *room(size_t n) { return aligned_alloc(64, (n * sizeof(float) + 127) / 64 * 64); }
static Desk *desk(const Cfg *c) {
	Desk *k = calloc(1, sizeof *k); int N = c->n + 1, d = c->d;
	for (int l = 0; l < c->L; l++) { Lay *q = &k->l[l]; q->x0 = room(N * d); q->x1 = room(N * d); q->a = room(N * d); q->z1 = room(N * d); q->s1 = room(N); q->q = room(3 * N * d); q->att = room(c->H * N * N); q->y = room(N * d); q->b = room(N * d); q->z2 = room(N * d); q->s2 = room(N); q->u = room(N * c->m); q->gu = room(N * c->m); q->du = room(N * c->m); }
	k->patch = room(c->n * c->side * c->side); k->x = room(N * d); k->z = room(d); k->s = room(1); k->o = room(N * d); k->dx = room(N * d); k->t1 = room(3 * N * d + N * c->m); k->t2 = room(3 * N * d + N * c->m);
	return k;
}
static void drop(Desk *k, const Cfg *c) { for (int l = 0; l < c->L; l++) { float **q = (float **)&k->l[l]; for (int i = 0; i < 14; i++) free(q[i]); } free(k->patch); free(k->x); free(k->z); free(k->s); free(k->o); free(k->dx); free(k->t1); free(k->t2); free(k); }

/* 서로 보기. K 와 V 를 [칸][자리] 로 돌려놓고 자리 쪽으로 한꺼번에 계산한다. M 은 16의 배수로 맞춘 자리 수 */
static inline __attribute__((always_inline)) void mix_(Lay *q, int N, int T, int d, int H, const int h, float root) {
	const int M = (N + 15) & ~15; float KT[64 * MAXN] __attribute__((aligned(64))), s[MAXN] __attribute__((aligned(64)));
	memset(q->y, 0, T * d * sizeof(float));
	for (int e = 0; e < H; e++) {
		memset(KT, 0, h * M * sizeof(float));
		for (int j = 0; j < N; j++) { const float *K = q->q + j * 3 * d + d + e * h; for (int i = 0; i < h; i++) KT[i * M + j] = K[i]; }
		for (int t = 0; t < T; t++) {
			const float *Q = q->q + t * 3 * d + e * h; float *restrict y = q->y + t * d + e * h, top = -1e30f, sum = 0, *restrict out = q->att + (e * N + t) * N;
			for (int j = 0; j < M; j++) s[j] = 0;
			for (int i = 0; i < h; i++) { const float *K = KT + i * M, v = Q[i] * root; for (int j = 0; j < M; j++) s[j] += v * K[j]; }
			for (int j = 0; j < N; j++) top = s[j] > top ? s[j] : top;
			for (int j = 0; j < M; j++) s[j] = expf(s[j] - top);
			for (int j = 0; j < N; j++) sum += s[j];
			sum = 1 / sum; for (int j = 0; j < N; j++) out[j] = s[j] * sum;
			for (int j = 0; j < N; j++) { const float *V = q->q + j * 3 * d + 2 * d + e * h, w = out[j]; for (int i = 0; i < h; i++) y[i] += w * V[i]; }
		}
	}
}
static inline __attribute__((always_inline)) void mix_back_(const Lay *q, const float *dy, float *dq, int N, int T, int d, int H, const int h, float root) {
	const int M = (N + 15) & ~15; float VT[64 * MAXN] __attribute__((aligned(64))), s[MAXN] __attribute__((aligned(64)));
	memset(dq, 0, 3 * N * d * sizeof(float));
	for (int e = 0; e < H; e++) {
		memset(VT, 0, h * M * sizeof(float));
		for (int j = 0; j < N; j++) { const float *V = q->q + j * 3 * d + 2 * d + e * h; for (int i = 0; i < h; i++) VT[i * M + j] = V[i]; }
		for (int t = 0; t < T; t++) {
			const float *a = q->att + (e * N + t) * N, *y = dy + t * d + e * h, *Q = q->q + t * 3 * d + e * h; float *restrict dQ = dq + t * 3 * d + e * h, sum = 0;
			for (int j = 0; j < M; j++) s[j] = 0;
			for (int i = 0; i < h; i++) { const float *V = VT + i * M, v = y[i]; for (int j = 0; j < M; j++) s[j] += v * V[j]; }
			for (int j = 0; j < N; j++) sum += a[j] * s[j];
			for (int j = 0; j < N; j++) { const float *K = q->q + j * 3 * d + d + e * h, r = a[j] * (s[j] - sum) * root, w = a[j]; float *restrict dK = dq + j * 3 * d + d + e * h, *restrict dV = dK + d; for (int i = 0; i < h; i++) { dQ[i] += r * K[i]; dK[i] += r * Q[i]; } for (int i = 0; i < h; i++) dV[i] += w * y[i]; }
		}
	}
}

/* 한 층의 앞계산. 마지막 층은 답 칸만 있으면 되므로 T 자리까지만 낸다 */
static const float *layer(const Cfg *c, const float *p, Lay *q, float *x, int N, int T) {
	int d = c->d, H = c->H, h = d / H, m = c->m; const float root = 1 / sqrtf(h);
	const float *g1 = p, *b1 = g1 + d, *qw = b1 + d, *qb = qw + 3 * d * d, *ow = qb + 3 * d, *ob = ow + d * d, *g2 = ob + d, *b2 = g2 + d, *uw = b2 + d, *ub = uw + d * m, *dw = ub + m, *db = dw + m * d;
	memcpy(q->x0, x, N * d * sizeof(float));
	norm(x, N, d, g1, b1, q->z1, q->s1, q->a); lin(q->a, N, d, qw, qb, 3 * d, q->q);
	if (h == 12) mix_(q, N, T, d, H, 12, root); else mix_(q, N, T, d, H, h, root);
	float *o = q->x1; lin(q->y, T, d, ow, ob, d, o);
	for (int i = 0; i < T * d; i++) o[i] += x[i];
	norm(o, T, d, g2, b2, q->z2, q->s2, q->b); lin(q->b, T, d, uw, ub, m, q->u);
	for (int i = 0; i < T * m; i++) { float v = q->u[i], a = tanhf(0.7978845608f * (v + 0.044715f * v * v * v)); q->gu[i] = 0.5f * v * (1 + a); q->du[i] = 0.5f * (1 + a) + 0.5f * v * (1 - a * a) * 0.7978845608f * (1 + 0.134145f * v * v); }
	lin(q->gu, T, m, dw, db, d, x);
	for (int i = 0; i < T * d; i++) x[i] += o[i];
	return db + d;
}
/* dx 는 [T × d] 로 들어와 [N × d] 로 나간다 */
static void layer_back(const Cfg *c, const float *p, const float *pt, float *g, Lay *q, float *dx, int N, int T, Desk *k) {
	int d = c->d, H = c->H, h = d / H, m = c->m; const float root = 1 / sqrtf(h);
	long g1 = 0, b1 = g1 + d, qw = b1 + d, qb = qw + 3 * d * d, ow = qb + 3 * d, ob = ow + d * d, g2 = ob + d, b2 = g2 + d, uw = b2 + d, ub = uw + d * m, dw = ub + m, db = dw + m * d;
	float *t1 = k->t1, *t2 = k->t2;
	lin_back(q->gu, T, m, pt + dw, d, dx, t1, g + dw, g + db);
	for (int i = 0; i < T * m; i++) t1[i] *= q->du[i];
	lin_back(q->b, T, d, pt + uw, m, t1, t2, g + uw, g + ub); norm_back(t2, T, d, p + g2, q->z2, q->s2, dx, g + g2, g + b2);
	lin_back(q->y, T, d, pt + ow, d, dx, t1, g + ow, g + ob);
	memset(dx + T * d, 0, (N - T) * d * sizeof(float));
	if (h == 12) mix_back_(q, t1, t2, N, T, d, H, 12, root); else mix_back_(q, t1, t2, N, T, d, H, h, root);
	lin_back(q->a, N, d, pt + qw, 3 * d, t2, t1, g + qw, g + qb); norm_back(t1, N, d, p + g1, q->z1, q->s1, dx, g + g1, g + b1);
}

/* 그림 한 장. slot[t] 는 t번째로 넣을 조각의 자리, from[t] 는 거기에 놓인 조각. y < 0 이면 점수만 낸다 */
static float one(const Cfg *c, const float *p, const float *pt, const unsigned char *img, const unsigned char *slot, const unsigned char *from, int K, int y, float *g, float *score, Desk *k) {
	int P = c->side, G = 28 / P, PP = P * P, d = c->d, N = K + 1; const float *cw = p, *cb = cw + PP * d, *cls = cb + d, *wpe = cls + d, *w = wpe + (c->where ? c->n * d : 0), *first = w;
	for (int t = 0; t < K; t++) { int f = from[t], r = f / G * P, q = f % G * P; for (int a = 0; a < P; a++) for (int b = 0; b < P; b++) k->patch[t * PP + a * P + b] = img[(r + a) * 28 + q + b] / 255.f; }
	memcpy(k->x, cls, d * sizeof(float)); lin(k->patch, K, PP, cw, cb, d, k->x + d);
	if (c->where) for (int t = 0; t < K; t++) for (int i = 0; i < d; i++) k->x[(t + 1) * d + i] += wpe[slot[t] * d + i];
	for (int l = 0; l < c->L; l++) w = layer(c, w, &k->l[l], k->x, N, l == c->L - 1 ? 1 : N);
	const float *lg = w, *lb = lg + d, *hw = lb + d, *hb = hw + 10 * d; float o[10], sum = 0, top = -1e30f;
	norm(k->x, 1, d, lg, lb, k->z, k->s, k->o); lin(k->o, 1, d, hw, hb, 10, o);
	if (score) memcpy(score, o, sizeof o);
	if (y < 0) return 0;
	for (int i = 0; i < 10; i++) top = o[i] > top ? o[i] : top;
	for (int i = 0; i < 10; i++) sum += o[i] = expf(o[i] - top);
	float loss = -logf(o[y] / sum + 1e-12f);
	if (!g) return loss;
	for (int i = 0; i < 10; i++) o[i] = o[i] / sum - (i == y);
	long at = hw - p; float dh[512]; lin_back(k->o, 1, d, pt + at, 10, o, dh, g + at, g + at + 10 * d);
	memset(k->dx, 0, N * d * sizeof(float)); at = lg - p; norm_back(dh, 1, d, lg, k->z, k->s, k->dx, g + at, g + at + d);
	long size = (w - first) / c->L;
	for (int l = c->L - 1; l >= 0; l--) { long f = (first - p) + l * size; layer_back(c, p + f, pt + f, g + f, &k->l[l], k->dx, N, l == c->L - 1 ? 1 : N, k); }
	for (int i = 0; i < d; i++) g[(cls - p) + i] += k->dx[i];
	if (c->where) for (int t = 0; t < K; t++) for (int i = 0; i < d; i++) g[(wpe - p) + slot[t] * d + i] += k->dx[(t + 1) * d + i];
	lin_back(k->patch, K, PP, NULL, d, k->dx + d, NULL, g, g + (cb - p));
	return loss;
}

/* w 마다 뒤집은 것을 같은 자리에 적는다 */
static void flip(const float *w, int a, int b, float *t) { for (int i = 0; i < a; i++) for (int o = 0; o < b; o++) t[o * a + i] = w[i * b + o]; }
static void turn(const Cfg *c, const float *p, float *pt) {
	int d = c->d, m = c->m; long at = c->side * c->side * d + 2 * d + (c->where ? c->n * d : 0);
	for (int l = 0; l < c->L; l++) {
		at += 2 * d; flip(p + at, d, 3 * d, pt + at); at += 3 * d * d + 3 * d; flip(p + at, d, d, pt + at); at += d * d + d;
		at += 2 * d; flip(p + at, d, m, pt + at); at += d * m + m; flip(p + at, m, d, pt + at); at += m * d + d;
	}
	at += 2 * d; flip(p + at, d, 10, pt + at);
}
static unsigned long long rs; static unsigned rnd(void) { rs ^= rs << 13; rs ^= rs >> 7; rs ^= rs << 17; return (unsigned)(rs >> 32); }
/* 묶음 하나의 기울기 (검사용) */
float grad(const Cfg *c, const float *p, float *g, long np, const unsigned char *img, const unsigned char *lab, int B, const unsigned char *keep, int K) {
	Desk *k = desk(c); float L = 0, *pt = room(np); memset(g, 0, np * sizeof(float)); turn(c, p, pt);
	for (int b = 0; b < B; b++) L += one(c, p, pt, img + b * 784, keep + b * K, keep + b * K, K, lab[b], g, NULL, k);
	for (long i = 0; i < np; i++) g[i] /= B;
	free(pt); drop(k, c); return L / B;
}
/* 그림마다의 점수. slot, from 은 [n × K] */
void scores(const Cfg *c, const float *p, const unsigned char *img, int n, const unsigned char *slot, const unsigned char *from, int K, float *out) {
	Desk *k = desk(c); for (int b = 0; b < n; b++) one(c, p, NULL, img + b * 784L, slot + b * K, from + b * K, K, -1, NULL, out + b * 10, k); drop(k, c);
}
/* AdamW 로 steps 걸음. idx [steps × B] 는 그림 번호, lr [steps]. out 이 0 보다 크면 절반의 묶음에서 조각을 여덟(절반)…n−1 장만 남긴다. 손실의 평균을 돌려준다 */
float train(const Cfg *c, float *p, float *m1, float *m2, long np, long at, const unsigned char *img, const unsigned char *lab, const int *idx, int B, int steps, const float *lr, float decay, int out, unsigned long long *seed) {
	Desk *k = desk(c); float *g = room(np), *pt = room(np), total = 0; unsigned char all[MAXN]; rs = *seed;
	for (int s = 0; s < steps; s++) {
		int K = c->n; float L = 0, sq = 0; memset(g, 0, np * sizeof(float)); turn(c, p, pt);
		if (out && rnd() & 1) K = c->n / 2 + rnd() % (c->n - c->n / 2);
		for (int b = 0; b < B; b++) {
			int j = idx[(long)s * B + b];
			for (int i = 0; i < c->n; i++) all[i] = i;
			if (K < c->n) for (int i = 0; i < K; i++) { int r = i + rnd() % (c->n - i); unsigned char v = all[i]; all[i] = all[r]; all[r] = v; }
			L += one(c, p, pt, img + j * 784L, all, all, K, lab[j], g, NULL, k);
		}
		for (long i = 0; i < np; i++) { g[i] /= B; sq += g[i] * g[i]; }
		float cut = sq > 1 ? 1 / sqrtf(sq) : 1, a = lr[s], c1 = 1 - powf(0.9f, at + s + 1), c2 = 1 - powf(0.999f, at + s + 1);
		for (long i = 0; i < np; i++) { float q = g[i] * cut; m1[i] = 0.9f * m1[i] + 0.1f * q; m2[i] = 0.999f * m2[i] + 0.001f * q * q; p[i] -= a * (decay * p[i] + m1[i] / c1 / (sqrtf(m2[i] / c2) + 1e-8f)); }
		total += L / B;
	}
	*seed = rs; free(g); free(pt); drop(k, c); return total / steps;
}
