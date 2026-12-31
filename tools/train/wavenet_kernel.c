/*
  층마다 앞을 보는 간격이 두 배가 되는 인과 팽창 합성곱을 가르친다 (한 가닥, AVX-512). wavenet_depth.py 가 옮겨서 부른다.
  tools/train/sound_wavenet.py 의 Wave 와 같은 계산이다(손실과 기울기가 PyTorch 와 1e-6 안에서 같다. wavenet_depth.py check). 채널은 16, 스킵은 32로 못 박아 레지스터 하나(실수 16개)에 맞춘다.
  가중치의 차례: inW[16] inB[16], 층마다 { past[16][32] now[16][32] bias[32] res[16][16] resB[16] skip[16][32] skipB[32] cond[K][32] }, o1[32][32] b1[32] o2[32][256] b2[256]
*/
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
typedef float V __attribute__((vector_size(64), aligned(4), may_alias));
typedef int32_t I __attribute__((vector_size(64), aligned(4), may_alias));
#define LD(p) (*(const V *)(p))
#define ST(p) (*(V *)(p))
#define C 16
#define S 32
#define Q 256
#define H (2 * C)
static inline V bc(float a) { return (V){0} + a; }
static inline V sel(I m, V a, V b) { return (V)(((I)a & m) | ((I)b & ~m)); }
static inline V vexp(V x) {
	x = sel(x < bc(-87.f), bc(-87.f), sel(x > bc(88.f), bc(88.f), x));
	V z = x * 1.44269504088896341f; I n = __builtin_convertvector(z + sel(z < bc(0), bc(-0.5f), bc(0.5f)), I); V f = __builtin_convertvector(n, V);
	V r = x - f * 0.693145751953125f - f * 1.428606765330187e-06f;
	V p = bc(1.f / 5040); p = p * r + 1.f / 720; p = p * r + 1.f / 120; p = p * r + 1.f / 24; p = p * r + 1.f / 6; p = p * r + 0.5f; p = p * r + 1.f; p = p * r + 1.f;
	return p * (V)((n + 127) << 23);
}
static inline float hsum(V a) { float s = 0; for (int i = 0; i < 16; i++) s += a[i]; return s; }

/* Y[n][no] += X[n][ni] W[ni][no] */
static void mul(const float *restrict X, const float *restrict W, float *restrict Y, long n, int ni, int no) {
	for (long t = 0; t < n; t += 6) {
		int R = n - t < 6 ? n - t : 6;
		const float *x = X + t * ni; float *y = Y + t * no;
		for (int o = 0; o < no; o += 32) {
			int two = o + 16 < no; const float *w = W + o; V a[6], b[6];
			for (int r = 0; r < R; r++) { a[r] = LD(y + r * no + o); if (two) b[r] = LD(y + r * no + o + 16); }
			if (R == 6 && two) for (int i = 0; i < ni; i++) { V p = LD(w + i * no), q = LD(w + i * no + 16);
				V u; u = bc(x[i]); a[0] += u * p; b[0] += u * q; u = bc(x[ni + i]); a[1] += u * p; b[1] += u * q; u = bc(x[2 * ni + i]); a[2] += u * p; b[2] += u * q;
				u = bc(x[3 * ni + i]); a[3] += u * p; b[3] += u * q; u = bc(x[4 * ni + i]); a[4] += u * p; b[4] += u * q; u = bc(x[5 * ni + i]); a[5] += u * p; b[5] += u * q; }
			else for (int i = 0; i < ni; i++) { V p = LD(w + i * no); for (int r = 0; r < R; r++) a[r] += bc(x[r * ni + i]) * p; if (two) { V q = LD(w + i * no + 16); for (int r = 0; r < R; r++) b[r] += bc(x[r * ni + i]) * q; } }
			for (int r = 0; r < R; r++) { ST(y + r * no + o) = a[r]; if (two) ST(y + r * no + o + 16) = b[r]; }
		}
	}
}
/* G[ni][no] += X[n][ni]^T E[n][no] */
static void outer(const float *restrict X, const float *restrict E, float *restrict G, long n, int ni, int no) {
	for (int o = 0; o < no; o += 16) for (int i = 0; i < ni; i += 8) {
		V a[8]; for (int r = 0; r < 8; r++) a[r] = LD(G + (i + r) * no + o);
		for (long t = 0; t < n; t++) { V e = LD(E + t * no + o); const float *x = X + t * ni + i;
			a[0] += bc(x[0]) * e; a[1] += bc(x[1]) * e; a[2] += bc(x[2]) * e; a[3] += bc(x[3]) * e; a[4] += bc(x[4]) * e; a[5] += bc(x[5]) * e; a[6] += bc(x[6]) * e; a[7] += bc(x[7]) * e; }
		for (int r = 0; r < 8; r++) ST(G + (i + r) * no + o) = a[r];
	}
}
static void flip(const float *W, float *T, int ni, int no) { for (int i = 0; i < ni; i++) for (int o = 0; o < no; o++) T[o * ni + i] = W[i * no + o]; }
static void addb(float *g, const float *E, long n, int no) { for (long t = 0; t < n; t++) for (int o = 0; o < no; o += 16) ST(g + o) += LD(E + t * no + o); }

long size(int L, int K) { return 2 * C + (long)L * (2 * C * 2 * C + 2 * C + C * C + C + C * S + S + K * 2 * C) + S * S + S + S * Q + Q; }

/* in[B][T] 넣는 번호, out[B][T] 맞힐 번호, c[B] 조건. 앞의 from 자리는 손실에 넣지 않는다. g 가 있으면 기울기(평균 손실의)를 채우고, nll 이 있으면 자리마다의 손실을 적는다 */
double run(const float *w, float *g, float *nll, const uint8_t *in, const uint8_t *out, const int *c, int B, long T, int from, int L, int K) {
	const int per = C * H * 2 + H + C * C + C + C * S + S + K * H;
	static float *mem; static long cap; long need = (long)(L + 1) * T * C + (long)L * T * (H + C) + T * (S * 4 + H + C + Q) + 64;
	if (need > cap) { free(mem); mem = aligned_alloc(64, ((need * 4 + 63) / 64) * 64); cap = need; }
	float *xs = mem, *hs = xs + (long)(L + 1) * T * C, *zs = hs + (long)L * T * H, *k = zs + (long)L * T * C, *a = k + T * S, *b = a + T * S, *e = b + T * S, *dh = e + T * S, *dx = dh + T * H, *p = dx + T * C;
	const float *inW = w, *inB = w + C, *lay = w + 2 * C, *o1 = lay + (long)L * per, *b1 = o1 + S * S, *o2 = b1 + S, *b2 = o2 + S * Q;
	static _Alignas(64) float t1[S * S], t2[Q * S], tp[32][H * C], tn[32][H * C], tr[32][C * C], tk[32][S * C];
	if (g) { memset(g, 0, size(L, K) * 4); flip(o1, t1, S, S); flip(o2, t2, S, Q); for (int l = 0; l < L; l++) { const float *q = lay + (long)l * per; flip(q, tp[l], C, H); flip(q + C * H, tn[l], C, H); flip(q + 2 * C * H + H, tr[l], C, C); flip(q + 2 * C * H + H + C * C + C, tk[l], C, S); } }
	double sum = 0; const long M = T - from; const float unit = 1.f / (float)(B * M);
	for (int s = 0; s < B; s++) {
		const uint8_t *q = in + (long)s * T, *y = out + (long)s * T;
		for (long t = 0; t < T; t++) ST(xs + t * C) = LD(inW) * ((2.f * q[t]) / 255.f - 1.f) + LD(inB);
		for (long t = 0; t < T; t++) { ST(k + t * S) = bc(0); ST(k + t * S + 16) = bc(0); }
		for (int l = 0; l < L; l++) {
			const float *W = lay + (long)l * per, *bias = W + 2 * C * H, *res = bias + H, *rb = res + C * C, *sk = rb + C, *sb = sk + C * S, *cd = sb + S + c[s] * H; long gap = 1L << l;
			float *x = xs + (long)l * T * C, *nx = x + T * C, *h = hs + (long)l * T * H, *z = zs + (long)l * T * C;
			V h0 = LD(bias) + LD(cd), h1 = LD(bias + 16) + LD(cd + 16);
			for (long t = 0; t < T; t++) { ST(h + t * H) = h0; ST(h + t * H + 16) = h1; }
			if (T > gap) mul(x, W, h + gap * H, T - gap, C, H);
			mul(x, W + C * H, h, T, C, H);
			for (long t = 0; t < T; t++) { V u = 1.f - 2.f / (vexp(2.f * LD(h + t * H)) + 1.f), v = 1.f / (1.f + vexp(-LD(h + t * H + 16))); ST(h + t * H) = u; ST(h + t * H + 16) = v; ST(z + t * C) = u * v; }
			for (long t = 0; t < T; t++) { ST(nx + t * C) = LD(x + t * C) + LD(rb); ST(k + t * S) += LD(sb); ST(k + t * S + 16) += LD(sb + 16); }
			mul(z, res, nx, T, C, C); mul(z, sk, k, T, C, S);
		}
		float *kk = k + (long)from * S, *aa = a, *bb = b;
		for (long t = 0; t < M; t++) for (int o = 0; o < S; o += 16) { V v = LD(kk + t * S + o); ST(aa + t * S + o) = sel(v > bc(0), v, bc(0)); ST(bb + t * S + o) = LD(b1 + o); }
		mul(aa, o1, bb, M, S, S);
		for (long t = 0; t < M * S; t += 16) { V v = LD(bb + t); ST(bb + t) = sel(v > bc(0), v, bc(0)); }
		for (long t = 0; t < M; t++) for (int o = 0; o < Q; o += 16) ST(p + t * Q + o) = LD(b2 + o);
		mul(bb, o2, p, M, S, Q);
		for (long t = 0; t < M; t++) {
			float *r = p + t * Q; V m = LD(r); for (int o = 16; o < Q; o += 16) { V v = LD(r + o); m = sel(v > m, v, m); } float top = m[0]; for (int i = 1; i < 16; i++) if (m[i] > top) top = m[i];
			V z = bc(0); for (int o = 0; o < Q; o += 16) { V v = vexp(LD(r + o) - top); z += v; ST(r + o) = v; }
			float tot = hsum(z), hit = r[y[from + t]] / tot, loss = -logf(hit > 1e-30f ? hit : 1e-30f); sum += loss; if (nll) nll[(long)s * M + t] = loss;
			if (g) { V f = bc(unit / tot); for (int o = 0; o < Q; o += 16) ST(r + o) *= f; r[y[from + t]] -= unit; }
		}
		if (!g) continue;
		float *gl = g + 2 * C, *go1 = gl + (long)L * per, *gb1 = go1 + S * S, *go2 = gb1 + S, *gb2 = go2 + S * Q;
		outer(bb, p, go2, M, S, Q); addb(gb2, p, M, Q);
		memset(e, 0, (size_t)M * S * 4); mul(p, t2, e, M, Q, S);
		for (long t = 0; t < M * S; t += 16) ST(e + t) = sel(LD(bb + t) > bc(0), LD(e + t), bc(0));
		outer(aa, e, go1, M, S, S); addb(gb1, e, M, S);
		memset(bb, 0, (size_t)M * S * 4); mul(e, t1, bb, M, S, S);
		/* k 에 스킵의 기울기를 놓는다. 앞쪽 from 자리는 0 */
		for (long t = 0; t < M; t++) for (int o = 0; o < S; o += 16) ST(e + t * S + o) = sel(LD(kk + t * S + o) > bc(0), LD(bb + t * S + o), bc(0));
		memset(k, 0, (size_t)from * S * 4); memcpy(kk, e, (size_t)M * S * 4);
		memset(dx, 0, (size_t)T * C * 4);
		for (int l = L - 1; l >= 0; l--) {
			long gap = 1L << l; float *G = gl + (long)l * per, *gb = G + 2 * C * H, *gr = gb + H, *grb = gr + C * C, *gk = grb + C, *gkb = gk + C * S, *gc = gkb + S + c[s] * H;
			float *x = xs + (long)l * T * C, *h = hs + (long)l * T * H, *z = zs + (long)l * T * C, *dz = e;
			outer(z, dx, gr, T, C, C); addb(grb, dx, T, C); outer(z, k, gk, T, C, S); addb(gkb, k, T, S);
			memset(dz, 0, (size_t)T * C * 4); mul(dx, tr[l], dz, T, C, C); mul(k, tk[l], dz, T, S, C);
			for (long t = 0; t < T; t++) { V u = LD(h + t * H), v = LD(h + t * H + 16), d = LD(dz + t * C); ST(dh + t * H) = d * v * (1.f - u * u); ST(dh + t * H + 16) = d * u * v * (1.f - v); }
			if (T > gap) outer(x, dh + gap * H, G, T - gap, C, H);
			outer(x, dh, G + C * H, T, C, H); addb(gb, dh, T, H); addb(gc, dh, T, H);
			if (T > gap) mul(dh + gap * H, tp[l], dx, T - gap, H, C);
			mul(dh, tn[l], dx, T, H, C);
		}
		for (long t = 0; t < T; t++) { ST(g) += LD(dx + t * C) * ((2.f * q[t]) / 255.f - 1.f); ST(g + C) += LD(dx + t * C); }
	}
	return sum / ((double)B * M);
}

/* 한 표본씩 이어 만든다. head 를 먼저 그대로 넣고 n개를 뽑는다. u 는 0…1 의 무작위 수 n개 */
void grow(const float *w, const uint8_t *head, int nh, uint8_t *made, const double *u, int n, int c, float temp, int L, int K) {
	const int per = C * H * 2 + H + C * C + C + C * S + S + K * H; const float *lay = w + 2 * C, *o1 = lay + (long)L * per, *b1 = o1 + S * S, *o2 = b1 + S, *b2 = o2 + S * Q;
	float *past = calloc((size_t)(1L << L) * C, 4);
	for (int t = 0; t < nh + n - 1; t++) {
		int q = t < nh ? head[t] : made[t - nh]; V x = LD(w) * ((2.f * q) / 255.f - 1.f) + LD(w + C), s0 = bc(0), s1 = bc(0); float *at = past;
		for (int l = 0; l < L; l++) {
			const float *W = lay + (long)l * per, *bias = W + 2 * C * H, *res = bias + H, *rb = res + C * C, *sk = rb + C, *sb = sk + C * S, *cd = sb + S + c * H; long gap = 1L << l; float *old = at + (t % gap) * C; at += gap * C;
			V a = LD(bias) + LD(cd), b = LD(bias + 16) + LD(cd + 16);
			for (int i = 0; i < C; i++) { a += old[i] * LD(W + i * H) + x[i] * LD(W + (C + i) * H); b += old[i] * LD(W + i * H + 16) + x[i] * LD(W + (C + i) * H + 16); }
			ST(old) = x; V z = (1.f - 2.f / (vexp(2.f * a) + 1.f)) / (1.f + vexp(-b));
			x += LD(rb); s0 += LD(sb); s1 += LD(sb + 16); for (int i = 0; i < C; i++) { x += z[i] * LD(res + i * C); s0 += z[i] * LD(sk + i * S); s1 += z[i] * LD(sk + i * S + 16); }
		}
		if (t < nh - 1) continue;
		V d0 = LD(b1), d1 = LD(b1 + 16); for (int i = 0; i < S; i++) { float v = i < 16 ? s0[i] : s1[i - 16]; if (v > 0) { d0 += v * LD(o1 + i * S); d1 += v * LD(o1 + i * S + 16); } }
		_Alignas(64) float p[Q]; memcpy(p, b2, sizeof p); for (int i = 0; i < S; i++) { float v = i < 16 ? d0[i] : d1[i - 16]; if (v > 0) for (int o = 0; o < Q; o += 16) ST(p + o) += v * LD(o2 + i * Q + o); }
		float top = p[0]; for (int o = 1; o < Q; o++) if (p[o] > top) top = p[o];
		double tot = 0; for (int o = 0; o < Q; o++) tot += p[o] = expf((p[o] - top) / temp);
		double r = u[t - nh + 1] * tot; int o = 0; while (o < Q - 1 && (r -= p[o]) >= 0) o++; made[t - nh + 1] = o;
	}
	free(past);
}

/* ---------- 학습 (Adam, 한 바퀴 도는 학습률, 가중치의 움직이는 평균) ---------- */
static uint64_t st;
static uint64_t rnd(void) { uint64_t z = (st += 0x9e3779b97f4a7c15ull); z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull; z = (z ^ (z >> 27)) * 0x94d049bb133111ebull; return z ^ (z >> 31); }
static double uni(void) { return (rnd() >> 11) * 0x1.0p-53; }
static double gauss(void) { return sqrt(-2 * log(1 - uni())) * cos(6.283185307179586 * uni()); }

/* 소리 q[N][len] 과 조건 c[N] 에서 T칸씩 잘라 배운다. w 는 처음 값을 받아 배운 값(움직이는 평균)으로 바꾼다. bas[M][256] 가 있으면 마지막 층을 그 바탕들의 섞음으로 배운다(그래도 돌려주는 가중치는 보통 꼴이다). curve 에는 100걸음마다의 평균 손실 */
void learn(float *w, const uint8_t *q, const int *c, int N, long len, int L, int K, int steps, float lr, int B, long T, int from, float wobble, const float *bas, int M, uint64_t seed, float *curve) {
	long n = size(L, K), body = n - S * Q - Q, m = bas ? body + (S + 1) * M : n; st = seed * 1000003 + 17;
	float *th = calloc(m, 4), *m1 = calloc(m, 4), *m2 = calloc(m, 4), *em = calloc(m, 4), *g = calloc(n, 4), *gg = calloc(m, 4); uint8_t *in = malloc((size_t)B * T), *out = malloc((size_t)B * T); int cs[64]; double tot = 0;
	memcpy(th, w, (bas ? body : n) * 4);
	if (bas) for (long i = body; i < body + S * M; i++) th[i] = (float)((2 * uni() - 1) * 0.3 / sqrt(S));
	for (int s = 1; s <= steps; s++) {
		for (int b = 0; b < B; b++) { int a = rnd() % N; long o = rnd() % (len - T); double amp = 3 * wobble * uni(); cs[b] = c[a]; const uint8_t *p = q + (long)a * len + o;
			for (long t = 0; t < T; t++) { int v = p[t] + (int)lround(gauss() * amp); in[(long)b * T + t] = v < 0 ? 0 : v > 255 ? 255 : v; out[(long)b * T + t] = p[t + 1]; } }
		if (bas) { memcpy(w, th, body * 4); memset(w + body, 0, (S * Q + Q) * 4); for (int i = 0; i <= S; i++) for (int j = 0; j < M; j++) { float a = th[body + i * M + j]; float *y = w + body + i * Q; const float *z = bas + j * Q; for (int o = 0; o < Q; o++) y[o] += a * z[o]; } }
		else memcpy(w, th, n * 4);
		tot += run(w, g, 0, in, out, cs, B, T, from, L, K);
		if (bas) { memcpy(gg, g, body * 4); for (int i = 0; i <= S; i++) for (int j = 0; j < M; j++) { float a = 0; const float *y = g + body + i * Q, *z = bas + j * Q; for (int o = 0; o < Q; o++) a += y[o] * z[o]; gg[body + i * M + j] = a; } } else memcpy(gg, g, n * 4);
		double nn = 0; for (long i = 0; i < m; i++) nn += (double)gg[i] * gg[i]; float cut = nn > 1 ? 1 / sqrt(nn) : 1;
		double p = (double)s / steps, r = lr * (p < 0.1 ? p / 0.1 : 0.5 * (1 + cos(M_PI * (p - 0.1) / 0.9)) * 0.998 + 0.002), k1 = 1 - pow(0.9, s), k2 = 1 - pow(0.999, s); float a = r / k1, z2 = 1 / k2, keep = s < 50 ? 0.9f : 0.99f;
		for (long i = 0; i < m; i++) { float d = gg[i] * cut; m1[i] += 0.1f * (d - m1[i]); m2[i] += 0.001f * (d * d - m2[i]); th[i] -= a * m1[i] / (sqrtf(m2[i] * z2) + 1e-8f); em[i] = s == 1 ? th[i] : keep * em[i] + (1 - keep) * th[i]; }
		if (curve && s % 100 == 0) { curve[s / 100 - 1] = tot / 100; tot = 0; }
	}
	memcpy(w, em, (bas ? body : n) * 4);
	if (bas) { memset(w + body, 0, (S * Q + Q) * 4); for (int i = 0; i <= S; i++) for (int j = 0; j < M; j++) { float a = em[body + i * M + j]; float *y = w + body + i * Q; const float *z = bas + j * Q; for (int o = 0; o < Q; o++) y[o] += a * z[o]; } }
	free(th); free(m1); free(m2); free(em); free(g); free(gg); free(in); free(out);
}
