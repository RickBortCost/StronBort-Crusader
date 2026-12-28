/* Fuoco: un fluido incomprimibile in due dimensioni, mosso dal calore, con vortici rinforzati.
 * fuoco uscita.raw W H seme (x y r)...   le sorgenti sono in frazioni di W e H (r di W); scrive W*H float, la temperatura. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static int W, H, N;
#define I(x, y) ((y) * W + (x))
static float *mk(void) { return calloc(N, sizeof(float)); }
static unsigned s;
static float rnd(void) { s = s * 1664525u + 1013904223u; return (s >> 8) / 16777216.f; }
static float samp(const float *f, float x, float y) {
  if (x < 0) x = 0; if (y < 0) y = 0; if (x > W - 1.001f) x = W - 1.001f; if (y > H - 1.001f) y = H - 1.001f;
  int i = x, j = y; float a = x - i, b = y - j; const float *p = f + I(i, j);
  return (p[0] * (1 - a) + p[1] * a) * (1 - b) + (p[W] * (1 - a) + p[W + 1] * a) * b;
}
/* trasporto con correzione dell'errore: le lingue restano nitide */
static void carry(float *out, const float *f, const float *u, const float *v, float dt, float *t1) {
  #pragma omp parallel for
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) t1[I(x, y)] = samp(f, x - dt * u[I(x, y)], y - dt * v[I(x, y)]);
  #pragma omp parallel for
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    int k = I(x, y); float px = x - dt * u[k], py = y - dt * v[k], back = samp(t1, x + dt * u[k], y + dt * v[k]), r = t1[k] + .5f * (f[k] - back);
    int i = px < 0 ? 0 : px > W - 2 ? W - 2 : px, j = py < 0 ? 0 : py > H - 2 ? H - 2 : py; const float *p = f + I(i, j);
    float lo = fminf(fminf(p[0], p[1]), fminf(p[W], p[W + 1])), hi = fmaxf(fmaxf(p[0], p[1]), fmaxf(p[W], p[W + 1]));
    out[k] = r < lo ? lo : r > hi ? hi : r;
  }
}
int main(int c, char **a) {
  W = atoi(a[2]); H = atoi(a[3]); s = atoi(a[4]) * 7919u; N = W * H;
  int n = (c - 5) / 3; float *u = mk(), *v = mk(), *t = mk(), *u2 = mk(), *v2 = mk(), *t2 = mk(), *p = mk(), *d = mk(), *w = mk(), *tmp = mk(), *src = mk();
  const float dt = .5f; const int STEPS = 420;
  for (int f = 0; f < STEPS; f++) {
    /* sorgenti: puntini caldi che si spostano sull'orlo di ogni rosa */
    memset(src, 0, N * sizeof(float));
    for (int q = 0; q < n; q++) {
      float X = atof(a[5 + q * 3]) * W, Y = atof(a[6 + q * 3]) * H, R = atof(a[7 + q * 3]) * W;
      for (int m = 0; m < 7; m++) {
        float an = 6.2832f * (m / 7.f + .04f * sinf(f * .05f + q * 2 + m)) , rr = R * (.62f + .22f * sinf(f * .083f + m * 1.7f + q)), r = R * (.17f + .09f * sinf(f * .11f + m * 2.3f));
        float cx = X + cosf(an) * rr, cy = Y + sinf(an) * rr * .8f; if (r < 1.5f) r = 1.5f;
        for (int y = cy - 3 * r; y <= cy + 3 * r; y++) for (int x = cx - 3 * r; x <= cx + 3 * r; x++) if (x >= 0 && y >= 0 && x < W && y < H) {
          float g = expf(-((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r)); if (g > src[I(x, y)]) src[I(x, y)] = g;
        }
      }
    }
    #pragma omp parallel for
    for (int k = 0; k < N; k++) {
      if (src[k] > .05f) { t[k] = fmaxf(t[k], src[k] * 1.2f); }
      v[k] -= dt * .62f * t[k];
    }
    if (f % 3 == 0) for (int q = 0; q < n * 2; q++) {   /* soffi casuali */
      int z = q % n; float X = (atof(a[5 + z * 3])) * W + (rnd() - .5f) * 60, Y = atof(a[6 + z * 3]) * H - rnd() * 70, fx = (rnd() - .5f) * 1.8f, r = 8 + rnd() * 12;
      for (int y = Y - 2 * r; y < Y + 2 * r; y++) for (int x = X - 2 * r; x < X + 2 * r; x++) if (x >= 0 && y >= 0 && x < W && y < H) u[I(x, y)] += fx * expf(-((x - X) * (x - X) + (y - Y) * (y - Y)) / (r * r));
    }
    /* vortici */
    #pragma omp parallel for
    for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) w[I(x, y)] = .5f * (v[I(x + 1, y)] - v[I(x - 1, y)] - u[I(x, y + 1)] + u[I(x, y - 1)]);
    #pragma omp parallel for
    for (int y = 2; y < H - 2; y++) for (int x = 2; x < W - 2; x++) {
      float gx = fabsf(w[I(x + 1, y)]) - fabsf(w[I(x - 1, y)]), gy = fabsf(w[I(x, y + 1)]) - fabsf(w[I(x, y - 1)]), l = sqrtf(gx * gx + gy * gy) + 1e-4f;
      u[I(x, y)] += dt * .16f * gy / l * w[I(x, y)]; v[I(x, y)] -= dt * .16f * gx / l * w[I(x, y)];
    }
    /* pressione */
    #pragma omp parallel for
    for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) d[I(x, y)] = .5f * (u[I(x + 1, y)] - u[I(x - 1, y)] + v[I(x, y + 1)] - v[I(x, y - 1)]);
    for (int it = 0; it < 70; it++) for (int red = 0; red < 2; red++) {
      #pragma omp parallel for
      for (int y = 1; y < H - 1; y++) for (int x = 1 + ((y + red) & 1); x < W - 1; x += 2) {
        int k = I(x, y); float g = .25f * (p[k - 1] + p[k + 1] + p[k - W] + p[k + W] - d[k]); p[k] += 1.75f * (g - p[k]);
      }
    }
    #pragma omp parallel for
    for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) { int k = I(x, y); u[k] = (u[k] - .5f * (p[k + 1] - p[k - 1])) * .995f; v[k] = (v[k] - .5f * (p[k + W] - p[k - W])) * .995f; }
    carry(u2, u, u, v, dt, tmp); carry(v2, v, u, v, dt, tmp); carry(t2, t, u, v, dt, tmp);
    float *x = u; u = u2; u2 = x; x = v; v = v2; v2 = x; x = t; t = t2; t2 = x;
    #pragma omp parallel for
    for (int k = 0; k < N; k++) { t[k] -= dt * (.022f + .024f * t[k]); if (t[k] < 0) t[k] = 0; }   /* raffreddamento */
  }
  FILE *o = fopen(a[1], "wb"); fwrite(t, sizeof(float), N, o); fclose(o); return 0;
}
