/* 작은 CNN 을 가르치는 계산. src/sims/transfer/kernel.ts 에 base64 로 들어 있다.
   같은 계산을 읽기 쉽게 적은 것이 src/sims/transfer/net.ts 이고, 두 결과가 같은지는 tests/transfer.test.ts 가 본다. 다시 만들기:

     clang --target=wasm32 -O3 -msimd128 -ffp-contract=off -nostdlib -fno-builtin -Wl,--no-entry,--strip-all,-z,stack-size=16384 -o transfer.wasm tools/train/transfer_kernel.c && base64 -w0 transfer.wasm

   신경망(src/worlds/digits/model.ts 의 CNN 과 같다): 28×28 → 필터 8장 → 절반 → 필터 16장 → 절반 → 32칸 → 답 K개.
   그림은 거의 빈 종이이고 렐루를 지난 값도 절반은 0 이다. 0 인 값은 건너뛰고, 채널이 맨 안쪽에 오도록 가중치를 늘어놓아 네 칸씩 한꺼번에 계산한다.
   exp 까지 직접 적어 두어서, 씨앗이 같으면 어느 브라우저에서나 같은 결과가 나온다. */
#define C1 8
#define C2 16
#define H 32
#define KM 64    /* 답의 수의 끝 */
#define BM 64    /* 한 번에 넣는 그림 수의 끝 */
#define NETS 4
#define OUT(name) __attribute__((export_name(name)))
typedef float V __attribute__((vector_size(16)));
typedef int I __attribute__((vector_size(16)));

/* 가중치. w1 [자리 9][필터 8], w2 [필터 16][자리 9][채널 8], w3 [(세로, 가로, 채널) 784][32], w4 [답][32] */
typedef struct { V w1[9][2], b1[2], w2[C2][9][2], b2[4], w3[784][8], b3[8], w4[KM][8], b4[KM / 4]; } Par;
typedef struct { Par p, m, v; double t1, t2; } Net;
static Net nets[NETS];
static Par g;
static V turn[9][C1][4];                      /* w2 를 [자리][채널][필터 16] 으로 돌려놓은 것 */
static float X[BM][784], Y[BM][KM], HID[BM][H];
static int L[BM];

/* 그림 한 장을 넣었을 때 층마다의 값. 가장자리에 한 줄씩 덧댄 판을 쓴다 */
static float x0[30 * 30];
static V s1[30][30][2], q1[16][16][2], s2[16][16][4], q2[49][4], h3[8], d1[16][16][2];
static I i1[14][14][2], i2[49][4];

static inline V all(float a) { return (V){a, a, a, a}; }
static inline float sum(V a) { return (a[0] + a[2]) + (a[1] + a[3]); }
static inline V pick(I c, V a, V b) { return (V)(((I)a & c) | ((I)b & ~c)); }
static inline I ipick(I c, I a, I b) { return (a & c) | (b & ~c); }
void *memset(void *d, int c, unsigned long n) { char *p = d; while (n--) *p++ = c; return d; }
void *memcpy(void *d, const void *s, unsigned long n) { char *p = d; const char *q = s; while (n--) *p++ = *q++; return d; }
static inline void clear(V *a, int n) { for (int i = 0; i < n; i++) a[i] = all(0); }

static double ex(double x) {
	x = x > 700 ? 700 : x < -700 ? -700 : x;
	double q = x / 0.6931471805599453; int k = (int)(q + (q < 0 ? -0.5 : 0.5));
	double r = x - k * 0.6931471803691238 - k * 1.9082149292705877e-10, s = 1, b = k < 0 ? 0.5 : 2;
	for (int i = 14; i >= 1; i--) s = 1 + (s * r) / i;
	for (int n = k < 0 ? -k : k; n > 0; n >>= 1) { if (n & 1) s *= b; b *= b; }
	return s;
}

/* 2×2 칸에서 가장 큰 값과 그 자리(0…3). 0 보다 작으면 0 */
static inline void top(V a, V b, V c, V d, V *v, I *at) {
	I w = b > a; V m = pick(w, b, a); I k = w & (I){1, 1, 1, 1};
	w = c > m; m = pick(w, c, m); k = ipick(w, (I){2, 2, 2, 2}, k);
	w = d > m; m = pick(w, d, m); k = ipick(w, (I){3, 3, 3, 3}, k);
	*v = pick(m > all(0), m, all(0)); *at = k;
}
static void ready(const Par *p) { for (int k = 0; k < 9; k++) for (int c = 0; c < C1; c++) for (int o = 0; o < C2; o++) ((float *)turn[k][c])[o] = ((const float *)p->w2[o][k])[c]; }
static void forward(const Par *p, const float *x, int K, float *y) {
	for (int r = 0; r < 28; r++) for (int c = 0; c < 28; c++) x0[(r + 1) * 30 + c + 1] = x[r * 28 + c];
	for (int r = 0; r < 30; r++) for (int c = 0; c < 30; c++) { s1[r][c][0] = p->b1[0]; s1[r][c][1] = p->b1[1]; }
	/* 먹이 묻은 칸만 골라, 그 칸을 보는 아홉 자리에 더한다 */
	for (int r = 1; r <= 28; r++) for (int c = 1; c <= 28; c++) {
		float a = x0[r * 30 + c]; if (a == 0) continue; V v = all(a);
		for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { V *t = s1[r + 1 - i][c + 1 - j]; const V *w = p->w1[i * 3 + j]; t[0] += v * w[0]; t[1] += v * w[1]; }
	}
	for (int r = 0; r < 14; r++) for (int c = 0; c < 14; c++) for (int j = 0; j < 2; j++)
		top(s1[2 * r + 1][2 * c + 1][j], s1[2 * r + 1][2 * c + 2][j], s1[2 * r + 2][2 * c + 1][j], s1[2 * r + 2][2 * c + 2][j], &q1[r + 1][c + 1][j], &i1[r][c][j]);
	for (int r = 0; r < 16; r++) for (int c = 0; c < 16; c++) for (int j = 0; j < 4; j++) s2[r][c][j] = p->b2[j];
	for (int r = 1; r <= 14; r++) for (int c = 1; c <= 14; c++) for (int k = 0; k < C1; k++) {
		float a = ((float *)q1[r][c])[k]; if (a == 0) continue; V v = all(a);
		for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) { V *t = s2[r + 1 - i][c + 1 - j]; const V *w = turn[i * 3 + j][k]; t[0] += v * w[0]; t[1] += v * w[1]; t[2] += v * w[2]; t[3] += v * w[3]; }
	}
	for (int r = 0; r < 7; r++) for (int c = 0; c < 7; c++) for (int j = 0; j < 4; j++)
		top(s2[2 * r + 1][2 * c + 1][j], s2[2 * r + 1][2 * c + 2][j], s2[2 * r + 2][2 * c + 1][j], s2[2 * r + 2][2 * c + 2][j], &q2[r * 7 + c][j], &i2[r * 7 + c][j]);
	for (int j = 0; j < 8; j++) h3[j] = p->b3[j];
	const float *q = (const float *)q2;
	for (int i = 0; i < 784; i++) { if (q[i] == 0) continue; V v = all(q[i]); for (int j = 0; j < 8; j++) h3[j] += v * p->w3[i][j]; }
	for (int j = 0; j < 8; j++) h3[j] = pick(h3[j] > all(0), h3[j], all(0));
	for (int k = 0; k < K; k++) { V s = all(0); for (int j = 0; j < 8; j++) s += p->w4[k][j] * h3[j]; y[k] = sum(s) + ((const float *)p->b4)[k]; }
}
/* 뒤로: 답마다 고칠 방향 e 에서 거슬러 올라가며 기울기를 g 에 더한다. deep 이 0 이면 마지막 층에서 멈춘다 */
static void backward(const Par *p, const float *e, int K, int deep) {
	V d3[8]; clear(d3, 8);
	for (int k = 0; k < K; k++) { V v = all(e[k]); ((float *)g.b4)[k] += e[k]; for (int j = 0; j < 8; j++) { g.w4[k][j] += v * h3[j]; d3[j] += v * p->w4[k][j]; } }
	if (!deep) return;
	for (int j = 0; j < 8; j++) { d3[j] = pick(h3[j] > all(0), d3[j], all(0)); g.b3[j] += d3[j]; }
	clear(d1[0][0], 16 * 16 * 2);
	const float *q = (const float *)q2;
	for (int i = 0; i < 784; i++) {
		if (q[i] == 0) continue;
		V v = all(q[i]), s = all(0); for (int j = 0; j < 8; j++) { g.w3[i][j] += v * d3[j]; s += p->w3[i][j] * d3[j]; }
		float a = sum(s); if (a == 0) continue;
		int cell = i / C2, o = i % C2, at = ((const int *)i2[cell])[o], r = 2 * (cell / 7) + (at >> 1), c = 2 * (cell % 7) + (at & 1); v = all(a);
		((float *)g.b2)[o] += a;
		for (int k = 0; k < 9; k++) { V *in = q1[r + k / 3][c + k % 3], *back = d1[r + k / 3][c + k % 3], *w = g.w2[o][k]; const V *u = p->w2[o][k]; w[0] += v * in[0]; w[1] += v * in[1]; back[0] += v * u[0]; back[1] += v * u[1]; }
	}
	for (int r = 0; r < 14; r++) for (int c = 0; c < 14; c++) for (int o = 0; o < C1; o++) {
		if (((float *)q1[r + 1][c + 1])[o] == 0) continue;
		float a = ((float *)d1[r + 1][c + 1])[o]; if (a == 0) continue;
		int at = ((const int *)i1[r][c])[o], y = 2 * r + (at >> 1), x = 2 * c + (at & 1);
		((float *)g.b1)[o] += a;
		for (int k = 0; k < 9; k++) ((float *)g.w1[k])[o] += a * x0[(y + k / 3) * 30 + x + k % 3];
	}
}
/* Adam (β₁ 0.9, β₂ 0.999). decay 는 가중치를 줄이는 만큼(AdamW) */
static void adam(V *p, V *m, V *v, const V *q, int n, float lr, float c1, float c2, float decay) {
	V step = all(lr / c1), root = all(c2), eps = all(1e-8f), a = all(0.9f), b = all(1 - 0.9f), c = all(0.999f), d = all(1 - 0.999f), keep = all(1 - lr * decay);
	for (int i = 0; i < n; i++) {
		m[i] = a * m[i] + b * q[i]; v[i] = c * v[i] + d * q[i] * q[i];
		V s = v[i]; V w = (V){__builtin_sqrtf(s[0]), __builtin_sqrtf(s[1]), __builtin_sqrtf(s[2]), __builtin_sqrtf(s[3])};
		p[i] = p[i] * keep - step * m[i] / (w / root + eps);
	}
}
/* 가중치를 새로 채운 뒤에 부른다 */
OUT("fresh") void fresh(int net) { Net *q = &nets[net]; clear((V *)&q->m, sizeof(Par) / 16); clear((V *)&q->v, sizeof(Par) / 16); q->t1 = q->t2 = 1; }
/* X 에 넣어 둔 그림 n 장과 답 L 로 한 번 고친다 */
OUT("learn") void learn(int net, int n, int K, float lr, int deep, float decay) {
	Net *q = &nets[net]; float e[KM];
	ready(&q->p); clear((V *)&g, sizeof(Par) / 16);
	for (int i = 0; i < n; i++) {
		forward(&q->p, X[i], K, e);
		double hi = e[0], s = 0, w[KM]; for (int k = 1; k < K; k++) if (e[k] > hi) hi = e[k];
		for (int k = 0; k < K; k++) s += w[k] = ex(e[k] - hi);
		for (int k = 0; k < K; k++) e[k] = (float)((w[k] / s - (k == L[i])) / n);
		backward(&q->p, e, K, deep);
	}
	q->t1 *= 0.9; q->t2 *= 0.999;
	float c1 = (float)(1 - q->t1), c2 = __builtin_sqrtf((float)(1 - q->t2)); int from = deep ? 0 : (int)((V *)q->p.w4 - (V *)&q->p);
	adam((V *)&q->p + from, (V *)&q->m + from, (V *)&q->v + from, (V *)&g + from, sizeof(Par) / 16 - from, lr, c1, c2, decay);
}
/* X 에 넣어 둔 그림 n 장의 점수(Y)와 32칸의 값(HID)을 구한다 */
OUT("see") void see(int net, int n, int K) { Net *q = &nets[net]; ready(&q->p); for (int i = 0; i < n; i++) { forward(&q->p, X[i], K, Y[i]); for (int j = 0; j < H; j++) HID[i][j] = ((float *)h3)[j]; } }
/* 자리: 0 그림, 1 답, 2 점수, 3 32칸, 4 마지막에 본 그림의 첫 층(덧댄 30×30×8, 렐루 전), 8+k 신경망 k 의 가중치 */
OUT("at") void *at(int what) { return what == 0 ? (void *)X : what == 1 ? (void *)L : what == 2 ? (void *)Y : what == 3 ? (void *)HID : what == 4 ? (void *)s1 : (void *)&nets[what - 8].p; }
