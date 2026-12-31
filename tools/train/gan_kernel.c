/* 만드는 쪽과 가려내는 쪽이 겨루는 한 판의 셈. src/sims/gan/kernel.ts 에 base64 로 들어 있다.
   같은 셈을 읽기 쉽게 적은 것이 src/sims/gan/net.ts 이고, 두 결과가 같은지는 tests/gan.test.ts 가 본다. 다시 만들기:

     clang --target=wasm32 -O3 -msimd128 -ffp-contract=off -nostdlib -fno-builtin -Wl,--no-entry,--strip-all -o gan.wasm tools/train/gan_kernel.c && base64 -w0 gan.wasm

   신경망: 숫자 2개 → 32칸 → 32칸 → 숫자 O개. 네 칸씩 한꺼번에 셈하려고 가중치를 '들어오는 칸마다 나가는 32칸'의 차례로 놓았다.
   exp 까지 직접 적어 두어서, 씨앗이 같으면 어느 브라우저에서나 같은 결과가 나온다. */
#define H 32
#define Q (H / 4)
#define B 64
#define KMAX 10
#define RUNS 4
#define SIZE 1220 /* 가중치 수를 4의 배수로 올린 것 (만드는 쪽 1,218개, 가려내는 쪽 1,185개) */
#define OUT(name) __attribute__((export_name(name)))
typedef float V __attribute__((vector_size(16)));
typedef int I __attribute__((vector_size(16)));

typedef struct { V p[SIZE / 4], m[SIZE / 4], v[SIZE / 4]; double b1, b2; } Net;
static Net nets[2 * RUNS];                          /* 짝수: 만드는 쪽, 홀수: 가려내는 쪽 */
static V grad[SIZE / 4], a1[B * Q], a2[B * Q], b1[B * Q], b2[B * Q]; /* 숨은 칸의 값: a 는 만드는 쪽, b 는 가려내는 쪽 */
static float z[2 * B * (KMAX + 1)], real[2 * B], made[2 * B], dx[2 * B], say[B], dy[B];

static inline V all(float a) { return (V){a, a, a, a}; }
static inline float sum(V a) { return (a[0] + a[2]) + (a[1] + a[3]); }
static inline V pick(I c, V a, V b) { return (V)(((I)a & c) | ((I)b & ~c)); }
static inline V bend(V a, V leak) { return pick(a > all(0), a, a * leak); }

/* 앞으로: 점 n 개를 넣어 답을 구한다 */
static void forward(const V *p, int O, float leak, const float *x, int n, float *y, V *h1, V *h2) {
	const V *a = p, *b = a + Q, *c = b + Q, *W = c + Q, *d = W + H * Q, *U = d + Q, L = all(leak);
	const float *e = (const float *)(U + O * Q);
	for (int i = 0; i < n; i++) {
		V *u = h1 + i * Q, *w = h2 + i * Q, s[Q], x0 = all(x[2 * i]), x1 = all(x[2 * i + 1]);
		for (int j = 0; j < Q; j++) { u[j] = bend(a[j] * x0 + b[j] * x1 + c[j], L); s[j] = d[j]; }
		for (int k = 0; k < H; k++) { V t = all(((float *)u)[k]); for (int j = 0; j < Q; j++) s[j] += W[k * Q + j] * t; }
		for (int j = 0; j < Q; j++) w[j] = bend(s[j], L);
		for (int o = 0; o < O; o++) { V t = all(0); for (int j = 0; j < Q; j++) t += U[o * Q + j] * w[j]; y[i * O + o] = sum(t) + e[o]; }
	}
}
/* 뒤로: 답을 고칠 방향(d)에서 거슬러 올라간다. g 가 있으면 가중치의 기울기를 모으고, dx 가 있으면 넣은 점이 갈 방향을 적는다 */
static void backward(const V *p, int O, float leak, const float *x, int n, const V *h1, const V *h2, const float *d, V *g, float *out) {
	const V *a = p, *b = a + Q, *W = b + 2 * Q, *U = W + (H + 1) * Q, L = all(leak);
	V *gW = g + 3 * Q, *gd = gW + H * Q, *gU = gd + Q; float *ge = (float *)(gU + O * Q);
	for (int i = 0; i < n; i++) {
		const V *u = h1 + i * Q, *w = h2 + i * Q; V s[Q], t[Q];
		for (int j = 0; j < Q; j++) s[j] = all(0);
		for (int o = 0; o < O; o++) { float r = d[i * O + o]; V e = all(r); if (g) ge[o] += r; for (int j = 0; j < Q; j++) { if (g) gU[o * Q + j] += e * w[j]; s[j] += e * U[o * Q + j]; } }
		for (int j = 0; j < Q; j++) { s[j] = pick(w[j] > all(0), s[j], s[j] * L); if (g) gd[j] += s[j]; }
		for (int k = 0; k < H; k++) {
			V e = all(((const float *)u)[k]), r = all(0);
			for (int j = 0; j < Q; j++) { r += W[k * Q + j] * s[j]; if (g) gW[k * Q + j] += e * s[j]; }
			((float *)t)[k] = sum(r);
		}
		V x0 = all(x[2 * i]), x1 = all(x[2 * i + 1]), r0 = all(0), r1 = all(0);
		for (int j = 0; j < Q; j++) { V e = pick(u[j] > all(0), t[j], t[j] * L); if (g) { g[j] += e * x0; g[Q + j] += e * x1; g[2 * Q + j] += e; } r0 += e * a[j]; r1 += e * b[j]; }
		if (out) { out[2 * i] = sum(r0); out[2 * i + 1] = sum(r1); }
	}
}
/* 모은 기울기만큼 한 번 고친다 (Adam, β₁ 0.5, β₂ 0.99). 1e-20 은 값이 0 에 너무 가까워져 셈이 느려지는 일을 막는다 */
static void adam(Net *q, float lr) {
	q->b1 *= 0.5; q->b2 *= 0.99;
	V r = all((float)(lr / (1 - q->b1))), c = all((float)(1 / (1 - q->b2))), eps = all(1e-8f);
	for (int i = 0; i < SIZE / 4; i++) {
		V g = grad[i];
		q->m[i] = all(0.5f) * q->m[i] + all(0.5f) * g + all(1e-20f); q->v[i] = all(0.99f) * q->v[i] + all(0.01f) * g * g;
		q->p[i] -= r * q->m[i] / (__builtin_elementwise_sqrt(q->v[i] * c) + eps);
		grad[i] = all(0);
	}
}
/* 0 … 1 로 바꾼 답 */
static float chance(float a) {
	double x = a < -30 ? 30 : a > 30 ? -30 : -(double)a, f = x * 1.4426950408889634; int n = (int)(f < 0 ? f - 0.5 : f + 0.5);
	double r = x - n * 0.6931471805599453, e = 1 + r * (1 + r * (1 / 2. + r * (1 / 6. + r * (1 / 24. + r * (1 / 120. + r * (1 / 720. + r * (1 / 5040. + r / 40320.)))))));
	union { long long i; double d; } u; u.i = (long long)(n + 1023) << 52;
	return (float)(1 / (1 + e * u.d));
}

/* 한 판. real 에 진짜 점 64개, z 에 잡음 64개씩 (k + 1) 묶음을 넣어 두고 부른다 */
OUT("round") void one(int run, int k, float lr) {
	Net *maker = nets + 2 * run, *judge = maker + 1;
	/* 가려내는 쪽: 진짜에는 1, 만든 것에는 0 이라고 답하게 고친다 */
	forward(maker->p, 2, 0, z, B, made, a1, a2);
	forward(judge->p, 1, 0.2f, real, B, say, b1, b2); for (int i = 0; i < B; i++) dy[i] = (chance(say[i]) - 1) / B; backward(judge->p, 1, 0.2f, real, B, b1, b2, dy, grad, 0);
	forward(judge->p, 1, 0.2f, made, B, say, b1, b2); for (int i = 0; i < B; i++) dy[i] = chance(say[i]) / B; backward(judge->p, 1, 0.2f, made, B, b1, b2, dy, grad, 0);
	adam(judge, lr);
	/* 만드는 쪽: 가려내는 쪽이 1 이라고 답할 자리로 점을 민다 */
	for (int t = 1; t <= k; t++) {
		const float *q = z + 2 * B * t;
		forward(maker->p, 2, 0, q, B, made, a1, a2); forward(judge->p, 1, 0.2f, made, B, say, b1, b2);
		for (int i = 0; i < B; i++) dy[i] = (chance(say[i]) - 1) / B;
		backward(judge->p, 1, 0.2f, made, B, b1, b2, dy, 0, dx);
		backward(maker->p, 2, 0, q, B, a1, a2, dx, grad, 0);
		adam(maker, lr);
	}
}
/* 새 신경망으로: 가중치는 부르는 쪽이 채우고, 여기서는 고칠 때 쓰는 평균을 비운다 */
OUT("fresh") void fresh(int i) { nets[i].b1 = nets[i].b2 = 1; for (int j = 0; j < SIZE / 4; j++) nets[i].m[j] = nets[i].v[j] = all(0); }
/* 보기: 적어 둔 가중치(lens)를 다시 불러 점 n 개에 대한 답을 구한다. O 는 1이면 가려내는 쪽(0 … 1 로 바꾼 답), 2이면 만드는 쪽 */
#define MANY 4096
static V lens[SIZE / 4]; static float spot[2 * MANY], ans[2 * MANY];
OUT("see") void see(int O, int n) {
	for (int i = 0; i < n; i += B) forward(lens, O, O == 1 ? 0.2f : 0, spot + 2 * i, n - i < B ? n - i : B, ans + O * i, b1, b2);
	if (O == 1) for (int i = 0; i < n; i++) ans[i] = chance(ans[i]);
}
/* 자료가 놓인 자리 */
OUT("at") void *at(int what) { return what == 0 ? (void *)z : what == 1 ? (void *)real : what == 2 ? (void *)lens : what == 3 ? (void *)spot : what == 4 ? (void *)ans : (void *)(nets + what - 5); }
