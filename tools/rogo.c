/* Rogo: un fluido incomprimibile in tre dimensioni, mosso dal calore; una catasta che arde, vista poi da davanti.
 * rogo uscita.raw N H seme passi   scrive N*N*H float (x, y, z dal basso): quanto gas arde ancora, da 0 a 1. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static int N, H; static long S;
#define I(x, y, z) ((long)(z) * N * N + (long)(y) * N + (x))
static float *mk(void) { return calloc(S, sizeof(float)); }
static float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
static float samp(const float *f, float x, float y, float z, float *lo, float *hi) {
  x = clampf(x, 0, N - 1.002f); y = clampf(y, 0, N - 1.002f); z = clampf(z, 0, H - 1.002f);
  int i = x, j = y, k = z; float a = x - i, b = y - j, c = z - k; const float *p = f + I(i, j, k); long Y = N, Z = (long)N * N;
  float q[8] = {p[0], p[1], p[Y], p[Y + 1], p[Z], p[Z + 1], p[Z + Y], p[Z + Y + 1]};
  if (lo) { *lo = *hi = q[0]; for (int m = 1; m < 8; m++) { if (q[m] < *lo) *lo = q[m]; if (q[m] > *hi) *hi = q[m]; } }
  float e = (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b, g = (q[4] * (1 - a) + q[5] * a) * (1 - b) + (q[6] * (1 - a) + q[7] * a) * b;
  return e * (1 - c) + g * c;
}
/* trasporto con correzione dell'errore: le lingue restano nitide */
static void carry(float *out, const float *f, const float *u, const float *v, const float *w, float *t) {
  #pragma omp parallel for
  for (int z = 0; z < H; z++) for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) { long k = I(x, y, z); t[k] = samp(f, x - u[k], y - v[k], z - w[k], 0, 0); }
  #pragma omp parallel for
  for (int z = 0; z < H; z++) for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) {
    long k = I(x, y, z); float lo, hi; samp(f, x - u[k], y - v[k], z - w[k], &lo, &hi);
    out[k] = clampf(t[k] + .5f * (f[k] - samp(t, x + u[k], y + v[k], z + w[k], 0, 0)), lo, hi);
  }
}
#define SWAP(a, b) { float *q = a; a = b; b = q; }
static float hash(int a, int b, int c) { unsigned n = a * 374761393u + b * 668265263u + c * 974634777u; n = (n ^ (n >> 13)) * 1274126177u; return ((n ^ (n >> 16)) & 0xffff) / 65535.f; }
static float smooth(float x, float y, int s) {
  int i = floorf(x), j = floorf(y); float a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b;
}
int main(int c, char **a) {
  N = atoi(a[2]); H = atoi(a[3]); int seed = atoi(a[4]), steps = atoi(a[5]); S = (long)N * N * H;
  float *u = mk(), *v = mk(), *w = mk(), *t = mk(), *b = mk(), *p = mk(), *d = mk(), *m = mk(), *q = mk(), g = N / 128.f;
  for (int f = 0; f < steps; f++) {
    float R = N * .25f; int base = ceilf(9 * g);
    #pragma omp parallel for
    for (int z = 2; z < base; z++) for (int y = 1; y < N - 1; y++) for (int x = 1; x < N - 1; x++) {   /* la catasta: arde a chiazze che cambiano */
      float r = hypotf(x - N * .5f, y - N * .5f) / R; if (r > 1) continue;
      int s = f / 9; float h = (f % 9) / 9.f, k = smooth(x / (9 * g), y / (9 * g), seed + s) * (1 - h) + smooth(x / (9 * g), y / (9 * g), seed + s + 1) * h;
      if (k > .46f + .3f * r * r) { long i = I(x, y, z); t[i] = 1; w[i] = fmaxf(w[i], .5f * g); }
    }
    #pragma omp parallel for
    for (long k = 0; k < S; k++) w[k] += .085f * g * t[k];
    /* vortici rinforzati */
    #pragma omp parallel for
    for (int z = 1; z < H - 1; z++) for (int y = 1; y < N - 1; y++) for (int x = 1; x < N - 1; x++) { long k = I(x, y, z), Y = N, Z = (long)N * N;
      float X = w[k + Y] - w[k - Y] - v[k + Z] + v[k - Z], W = u[k + Z] - u[k - Z] - w[k + 1] + w[k - 1], V = v[k + 1] - v[k - 1] - u[k + Y] + u[k - Y]; m[k] = .5f * sqrtf(X * X + W * W + V * V); }
    #pragma omp parallel for
    for (int z = 2; z < H - 2; z++) for (int y = 2; y < N - 2; y++) for (int x = 2; x < N - 2; x++) { long k = I(x, y, z), Y = N, Z = (long)N * N;
      float gx = m[k + 1] - m[k - 1], gy = m[k + Y] - m[k - Y], gz = m[k + Z] - m[k - Z], l = 1 / (sqrtf(gx * gx + gy * gy + gz * gz) + 1e-4f), e = .10f * .5f;
      float X = w[k + Y] - w[k - Y] - v[k + Z] + v[k - Z], W = u[k + Z] - u[k - Z] - w[k + 1] + w[k - 1], V = v[k + 1] - v[k - 1] - u[k + Y] + u[k - Y]; gx *= l; gy *= l; gz *= l;
      u[k] += e * (gy * V - gz * W); v[k] += e * (gz * X - gx * V); w[k] += e * (gx * W - gy * X); }
    #pragma omp parallel for
    for (int z = 1; z < H - 1; z++) for (int y = 1; y < N - 1; y++) for (int x = 1; x < N - 1; x++) { long k = I(x, y, z), Y = N, Z = (long)N * N;
      d[k] = .5f * (u[k + 1] - u[k - 1] + v[k + Y] - v[k - Y] + w[k + Z] - w[k - Z]) - .035f * t[k]; }      /* il gas che arde si espande */
    for (int it = 0; it < 26; it++) for (int red = 0; red < 2; red++) {
      #pragma omp parallel for
      for (int z = 1; z < H - 1; z++) for (int y = 1; y < N - 1; y++) for (int x = 1 + ((y + z + red) & 1); x < N - 1; x += 2) { long k = I(x, y, z), Y = N, Z = (long)N * N;
        float s = (p[k - 1] + p[k + 1] + p[k - Y] + p[k + Y] + (z == 1 ? p[k] : p[k - Z]) + p[k + Z] - d[k]) / 6; p[k] += 1.7f * (s - p[k]); }
    }
    #pragma omp parallel for
    for (int z = 1; z < H - 1; z++) for (int y = 1; y < N - 1; y++) for (int x = 1; x < N - 1; x++) { long k = I(x, y, z), Y = N, Z = (long)N * N;
      u[k] = (u[k] - .5f * (p[k + 1] - p[k - 1])) * .996f; v[k] = (v[k] - .5f * (p[k + Y] - p[k - Y])) * .996f; w[k] = z < 2 ? 0 : (w[k] - .5f * (p[k + Z] - p[k - Z])) * .996f; }
    carry(b, t, u, v, w, q); SWAP(t, b)
    for (long k = 0; k < S; k++) u[k] += .0016f * g * (k / ((long)N * N) > 12 * g);   /* un filo di vento */
    float *nu = d, *nv = m;                                       /* si riusano le griglie di servizio */
    carry(nu, u, u, v, w, q); carry(nv, v, u, v, w, q); carry(b, w, u, v, w, q);
    d = u; u = nu; m = v; v = nv; SWAP(w, b)
    #pragma omp parallel for
    for (long k = 0; k < S; k++) { t[k] -= (.0098f + .006f * t[k]) / g; if (t[k] < 0) t[k] = 0; }
  }
  FILE *o = fopen(a[1], "wb"); fwrite(t, sizeof(float), S, o); fclose(o); return 0;
}
