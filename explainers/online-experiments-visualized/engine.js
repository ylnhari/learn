/* Online experiments engine: seeded randomness, normal distribution, two-proportion tests,
   sample-size math, repeated-look simulation (fixed, peeking, always-valid mSPRT), CUPED, SRM. */
(function (root) {
  'use strict';
  const S = {};

  S.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  S.gauss = function (r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  // complementary error function (Numerical Recipes erfcc, |relative error| < 1.2e-7)
  function erfc(x) {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }
  S.erfc = erfc;
  S.normCdf = x => 0.5 * erfc(-x / Math.SQRT2);
  // Acklam inverse normal CDF (relative error < 1.2e-9)
  S.normInv = function (p) {
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };

  /* ----- two-proportion test (unpooled SE for the CI, as in a difference-of-proportions Wald interval) ----- */
  S.twoProp = function (xa, na, xb, nb) {
    const pa = xa / na, pb = xb / nb, diff = pb - pa;
    const se = Math.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb);
    const pp = (xa + xb) / (na + nb), sep = Math.sqrt(pp * (1 - pp) * (1 / na + 1 / nb));
    const z = sep > 0 ? diff / sep : 0;
    return { pa, pb, diff, rel: pa > 0 ? diff / pa : NaN, se, lo: diff - 1.959964 * se, hi: diff + 1.959964 * se, z, p: erfc(Math.abs(z) / Math.SQRT2), smallN: Math.min(xa, xb, na - xa, nb - xb) < 10 };
  };
  S.binom = function (r, n, p) { if (n > 60) { const m = n * p, sd = Math.sqrt(n * p * (1 - p)); return Math.max(0, Math.min(n, Math.round(m + sd * S.gauss(r)))); } let k = 0; for (let i = 0; i < n; i++) if (r() < p) k++; return k; };

  /* ----- sample size: n per arm for a two-sided two-proportion z-test ----- */
  S.nPerArm = function (p0, relMde, alpha, power) {
    const p1 = p0 * (1 + relMde), za = S.normInv(1 - alpha / 2), zb = S.normInv(power), pbar = (p0 + p1) / 2;
    const num = za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p0 * (1 - p0) + p1 * (1 - p1));
    return Math.ceil(num * num / ((p1 - p0) ** 2));
  };
  S.powerAt = function (p0, relMde, alpha, n) {
    const p1 = p0 * (1 + relMde), za = S.normInv(1 - alpha / 2), pbar = (p0 + p1) / 2;
    const se0 = Math.sqrt(2 * pbar * (1 - pbar) / n), se1 = Math.sqrt((p0 * (1 - p0) + p1 * (1 - p1)) / n);
    return S.normCdf((Math.abs(p1 - p0) - za * se0) / se1);
  };

  /* ----- repeated looks on a normal metric (sigma = 1) -----
     Returns, per simulated experiment, whether each method ever declares significance. */
  S.lookSim = function (seed, reps, nMax, looks, delta, tau) {
    const r = S.rng(seed), step = nMax / looks, za = S.normInv(0.975);
    let fixed = 0, peek = 0, seq = 0, firstPeek = [], traces = [];
    for (let e = 0; e < reps; e++) {
      let sa = 0, sb = 0, n = 0, pk = false, sq = false, fx = false, minP = 1;
      const tr = e < 8 ? [] : null;
      for (let l = 1; l <= looks; l++) {
        for (let i = 0; i < step; i++) { sa += S.gauss(r); sb += S.gauss(r) + delta; }
        n += step;
        const d = (sb - sa) / n, V = 2 / n, z = d / Math.sqrt(V);
        const pz = erfc(Math.abs(z) / Math.SQRT2);
        if (Math.abs(z) > za) pk = true;
        const lam = Math.sqrt(V / (V + tau * tau)) * Math.exp(tau * tau * d * d / (2 * V * (V + tau * tau)));
        minP = Math.min(minP, Math.min(1, 1 / lam));
        if (minP <= 0.05) sq = true;
        if (l === looks && Math.abs(z) > za) fx = true;
        if (tr) tr.push({ n, p: pz, av: minP });
      }
      if (fx) fixed++; if (pk) peek++; if (sq) seq++;
      if (tr) traces.push(tr);
    }
    return { fixed: fixed / reps, peek: peek / reps, seq: seq / reps, traces };
  };

  /* ----- CUPED ----- */
  S.cupedData = function (seed, n, rho, lift) {
    const r = S.rng(seed), X = [], Y = [], T = [];
    for (let i = 0; i < n; i++) {
      const t = i % 2, x = S.gauss(r) * 10 + 50, e = S.gauss(r);
      const y = 50 + rho * (x - 50) + Math.sqrt(1 - rho * rho) * 10 * e + (t ? lift : 0);
      X.push(x); Y.push(y); T.push(t);
    }
    return { X, Y, T };
  };
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const vari = a => { const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); };
  S.mean = mean; S.vari = vari;
  S.cuped = function (d) {
    const mx = mean(d.X);
    let cov = 0; const my = mean(d.Y);
    for (let i = 0; i < d.X.length; i++) cov += (d.X[i] - mx) * (d.Y[i] - my);
    cov /= d.X.length - 1;
    const theta = cov / vari(d.X), adj = d.Y.map((y, i) => y - theta * (d.X[i] - mx));
    const est = arr => { const a = [], b = []; arr.forEach((y, i) => (d.T[i] ? b : a).push(y)); const diff = mean(b) - mean(a), se = Math.sqrt(vari(a) / a.length + vari(b) / b.length); return { diff, se, lo: diff - 1.959964 * se, hi: diff + 1.959964 * se }; };
    return { theta, raw: est(d.Y), adj: est(adj), varRatio: vari(adj) / vari(d.Y), rhoHat: cov / Math.sqrt(vari(d.X) * vari(d.Y)), adjY: adj };
  };

  /* ----- SRM: chi-square goodness of fit, 1 degree of freedom ----- */
  S.srm = function (n1, n2, expect1) {
    const n = n1 + n2, e1 = n * expect1, e2 = n * (1 - expect1);
    const chi = (n1 - e1) ** 2 / e1 + (n2 - e2) ** 2 / e2;
    return { chi, p: erfc(Math.sqrt(chi / 2)) };
  };

  /* ----- deterministic hash bucketing (FNV-1a 32-bit plus a murmur3 finalizer so low bits mix) ----- */
  S.fnv = function (str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; return h >>> 0; };
  S.bucket = (user, salt, nb) => S.fnv(salt + ':' + user) % nb;

  /* ----- beta-binomial clustered A/A for the randomization-unit demo ----- */
  function gammaSample(r, k) { if (k < 1) return gammaSample(r, k + 1) * Math.pow(r(), 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { x = S.gauss(r); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = r(); if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } }
  S.beta = (r, a, b) => { const x = gammaSample(r, a), y = gammaSample(r, b); return x / (x + y); };
  S.clusteredAA = function (seed, reps, users, views, p0, icc) {
    const r = S.rng(seed); let fpViews = 0, fpUsers = 0;
    for (let e = 0; e < reps; e++) {
      const arm = [[], []];
      for (let g = 0; g < 2; g++) for (let u = 0; u < users; u++) {
        const pu = icc <= 0 ? p0 : S.beta(r, p0 * (1 - icc) / icc, (1 - p0) * (1 - icc) / icc);
        arm[g].push(S.binom(r, views, pu));
      }
      const xs = arm.map(a => a.reduce((s, v) => s + v, 0));
      if (S.twoProp(xs[0], users * views, xs[1], users * views).p < 0.05) fpViews++;
      const m0 = mean(arm[0]), m1 = mean(arm[1]), se = Math.sqrt(vari(arm[0]) / users + vari(arm[1]) / users);
      if (se > 0 && Math.abs(m1 - m0) / se > 1.959964) fpUsers++;
    }
    return { views: fpViews / reps, users: fpUsers / reps };
  };

  root.ExpEngine = S;
  if (typeof module !== 'undefined') module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
