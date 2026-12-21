/* Vector index engine: seeded data, exact search, HNSW, IVF, product quantization, IVF-PQ + rerank.
   The page deliberately uses separate fixtures: a 240 x 2D navigation set and a 1,000 x 32D
   empirical frontier set. Every number the page shows is computed here. */
(function (root) {
  'use strict';
  const E = {};

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    let u = 0, v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  E.rng = rng; E.gauss = gauss;

  /* ---------- dataset ---------- */
  E.makeData = function (seed, N, d, clusters, nq) {
    const r = rng(seed);
    const centers = [];
    for (let c = 0; c < clusters; c++) { const v = new Float32Array(d); for (let j = 0; j < d; j++) v[j] = gauss(r) * 2.2; centers.push(v); }
    const X = new Float32Array(N * d), label = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const c = Math.floor(r() * clusters); label[i] = c;
      for (let j = 0; j < d; j++) X[i * d + j] = centers[c][j] + gauss(r) * 0.75;
    }
    const Q = [];
    for (let k = 0; k < nq; k++) {
      const base = Math.floor(r() * N), q = new Float32Array(d);
      for (let j = 0; j < d; j++) q[j] = X[base * d + j] + gauss(r) * 0.5;
      Q.push(q);
    }
    return { N, d, X, label, Q, clusters };
  };
  E.makeData2D = function (seed, N, clusters, nq) {
    const r = rng(seed), X = new Float32Array(N * 2), label = new Uint8Array(N);
    const centers = [];
    for (let c = 0; c < clusters; c++) {
      const a = 2 * Math.PI * c / clusters, radius = c % 2 ? 5.2 : 3.6;
      centers.push([Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    for (let i = 0; i < N; i++) {
      const c = Math.floor(r() * clusters), spread = 0.42 + (c % 3) * 0.08;
      label[i] = c;
      X[i * 2] = centers[c][0] + gauss(r) * spread;
      X[i * 2 + 1] = centers[c][1] + gauss(r) * spread;
    }
    const Q = [];
    for (let k = 0; k < nq; k++) {
      const base = Math.floor(r() * N), q = new Float32Array(2);
      q[0] = X[base * 2] + gauss(r) * 0.28;
      q[1] = X[base * 2 + 1] + gauss(r) * 0.28;
      Q.push(q);
    }
    return { N, d: 2, X, label, Q, clusters };
  };

  function dist2(X, d, i, q) {
    let s = 0; const o = i * d;
    for (let j = 0; j < d; j++) { const t = X[o + j] - q[j]; s += t * t; }
    return s;
  }
  E.dist2 = dist2;

  E.exact = function (ds, q, K) {
    const { N, d, X } = ds, arr = new Array(N);
    for (let i = 0; i < N; i++) arr[i] = [dist2(X, d, i, q), i];
    arr.sort((a, b) => a[0] - b[0]);
    return { ids: arr.slice(0, K).map(a => a[1]), dists: arr.slice(0, K).map(a => a[0]), dist: N, ops: N * d };
  };
  E.recall = function (found, truth) {
    const s = new Set(truth); let h = 0;
    for (const f of found) if (s.has(f)) h++;
    return h / truth.length;
  };

  /* ---------- HNSW (Malkov & Yashunin 2016), simple neighbour selection ---------- */
  E.buildHNSW = function (ds, M, efC, seed) {
    const { N, d, X } = ds, r = rng(seed || 7), mL = 1 / Math.log(M);
    const level = new Int8Array(N), links = [];
    for (let i = 0; i < N; i++) level[i] = Math.floor(-Math.log(1 - r()) * mL);
    const maxLvl = Math.max(...level);
    for (let l = 0; l <= maxLvl; l++) links.push(new Array(N));
    let entry = -1, top = -1, buildDist = 0;
    const q = new Float32Array(d);

    function searchLayer(qv, eps, ef, l, counter) {
      const seen = new Set(), cand = [], res = [];
      for (const e of eps) { const dd = dist2(X, d, e, qv); counter.n++; seen.add(e); cand.push([dd, e]); res.push([dd, e]); }
      cand.sort((a, b) => a[0] - b[0]); res.sort((a, b) => a[0] - b[0]);
      while (cand.length) {
        const c = cand.shift();
        if (res.length >= ef && c[0] > res[res.length - 1][0]) break;
        const nb = links[l][c[1]] || [];
        for (const n of nb) {
          if (seen.has(n)) continue; seen.add(n);
          const dd = dist2(X, d, n, qv); counter.n++;
          if (res.length < ef || dd < res[res.length - 1][0]) {
            let p = cand.length; while (p > 0 && cand[p - 1][0] > dd) p--; cand.splice(p, 0, [dd, n]);
            p = res.length; while (p > 0 && res[p - 1][0] > dd) p--; res.splice(p, 0, [dd, n]);
            if (res.length > ef) res.pop();
          }
        }
      }
      return { res, seen };
    }
    const cnt = { n: 0 };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < d; j++) q[j] = X[i * d + j];
      const li = level[i];
      for (let l = 0; l <= li; l++) links[l][i] = [];
      if (entry < 0) { entry = i; top = li; continue; }
      let ep = [entry];
      for (let l = top; l > li; l--) ep = [searchLayer(q, ep, 1, l, cnt).res[0][1]];
      for (let l = Math.min(li, top); l >= 0; l--) {
        const W = searchLayer(q, ep, efC, l, cnt).res;
        const mmax = l === 0 ? 2 * M : M;
        const sel = W.slice(0, M);
        links[l][i] = sel.map(s => s[1]);
        for (const s of sel) {
          const nb = links[l][s[1]]; nb.push(i);
          if (nb.length > mmax) {
            const sc = nb.map(n => [dist2(X, d, n, X.subarray(s[1] * d, s[1] * d + d)), n]).sort((a, b) => a[0] - b[0]);
            links[l][s[1]] = sc.slice(0, mmax).map(a => a[1]);
          }
        }
        ep = W.map(w => w[1]);
      }
      if (li > top) { top = li; entry = i; }
    }
    let edges = 0; for (let i = 0; i < N; i++) edges += (links[0][i] || []).length;
    return { M, efC, level, links, entry, top, buildDist: cnt.n, edges0: edges };
  };
  E.searchHNSW = function (h, ds, q, K, ef) {
    const { d, X } = ds, cnt = { n: 0 };
    ef = Math.max(ef, K);
    function layer(eps, efl, l) {
      const seen = new Set(), cand = [], res = [];
      for (const e of eps) { const dd = dist2(X, d, e, q); cnt.n++; seen.add(e); cand.push([dd, e]); res.push([dd, e]); }
      cand.sort((a, b) => a[0] - b[0]); res.sort((a, b) => a[0] - b[0]);
      while (cand.length) {
        const c = cand.shift();
        if (res.length >= efl && c[0] > res[res.length - 1][0]) break;
        for (const n of (h.links[l][c[1]] || [])) {
          if (seen.has(n)) continue; seen.add(n);
          const dd = dist2(X, d, n, q); cnt.n++;
          if (res.length < efl || dd < res[res.length - 1][0]) {
            let p = cand.length; while (p > 0 && cand[p - 1][0] > dd) p--; cand.splice(p, 0, [dd, n]);
            p = res.length; while (p > 0 && res[p - 1][0] > dd) p--; res.splice(p, 0, [dd, n]);
            if (res.length > efl) res.pop();
          }
        }
      }
      return { res, seen };
    }
    let ep = [h.entry];
    const path = [h.entry];
    for (let l = h.top; l > 0; l--) { ep = [layer(ep, 1, l).res[0][1]]; path.push(ep[0]); }
    const out = layer(ep, ef, 0);
    return { ids: out.res.slice(0, K).map(a => a[1]), dist: cnt.n, ops: cnt.n * d, visited: [...out.seen], path };
  };

  /* ---------- k-means, IVF ---------- */
  E.kmeans = function (data, n, dim, k, iters, seed) {
    const r = rng(seed || 3), C = new Float32Array(k * dim), asg = new Int32Array(n);
    k = Math.min(k, n);
    const first = Math.floor(r() * n);
    for (let j = 0; j < dim; j++) C[j] = data[first * dim + j];
    const best = new Float64Array(n).fill(Infinity);
    for (let c = 1; c < k; c++) {                       // k-means++ seeding
      let tot = 0;
      for (let i = 0; i < n; i++) {
        let s = 0; for (let j = 0; j < dim; j++) { const t = data[i * dim + j] - C[(c - 1) * dim + j]; s += t * t; }
        if (s < best[i]) best[i] = s; tot += best[i];
      }
      let x = r() * tot, pick = n - 1;
      for (let i = 0; i < n; i++) { x -= best[i]; if (x <= 0) { pick = i; break; } }
      for (let j = 0; j < dim; j++) C[c * dim + j] = data[pick * dim + j];
    }
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n; i++) {
        let bd = Infinity, bc = 0;
        for (let c = 0; c < k; c++) { let s = 0; for (let j = 0; j < dim; j++) { const t = data[i * dim + j] - C[c * dim + j]; s += t * t; } if (s < bd) { bd = s; bc = c; } }
        asg[i] = bc;
      }
      const sum = new Float64Array(k * dim), cn = new Int32Array(k);
      for (let i = 0; i < n; i++) { cn[asg[i]]++; for (let j = 0; j < dim; j++) sum[asg[i] * dim + j] += data[i * dim + j]; }
      for (let c = 0; c < k; c++) if (cn[c]) for (let j = 0; j < dim; j++) C[c * dim + j] = sum[c * dim + j] / cn[c];
    }
    for (let i = 0; i < n; i++) {
      let bd = Infinity, bc = 0;
      for (let c = 0; c < k; c++) { let s = 0; for (let j = 0; j < dim; j++) { const t = data[i * dim + j] - C[c * dim + j]; s += t * t; } if (s < bd) { bd = s; bc = c; } }
      asg[i] = bc;
    }
    return { C, asg, k };
  };
  E.buildIVF = function (ds, nlist) {
    const km = E.kmeans(ds.X, ds.N, ds.d, nlist, 10, 11), lists = Array.from({ length: km.k }, () => []);
    for (let i = 0; i < ds.N; i++) lists[km.asg[i]].push(i);
    return { nlist: km.k, cent: km.C, asg: km.asg, lists };
  };
  function nearestLists(ivf, d, q, nprobe) {
    const a = [];
    for (let c = 0; c < ivf.nlist; c++) { let s = 0; for (let j = 0; j < d; j++) { const t = ivf.cent[c * d + j] - q[j]; s += t * t; } a.push([s, c]); }
    a.sort((x, y) => x[0] - y[0]);
    return a.slice(0, nprobe).map(x => x[1]);
  }
  E.searchIVF = function (ivf, ds, q, K, nprobe) {
    const probed = nearestLists(ivf, ds.d, q, nprobe), cand = [];
    let scanned = 0;
    for (const c of probed) for (const i of ivf.lists[c]) { cand.push([dist2(ds.X, ds.d, i, q), i]); scanned++; }
    cand.sort((a, b) => a[0] - b[0]);
    return { ids: cand.slice(0, K).map(a => a[1]), dist: ivf.nlist + scanned, ops: (ivf.nlist + scanned) * ds.d, probed, scanned };
  };

  /* ---------- Product quantization + ADC (Jegou, Douze, Schmid 2011) ---------- */
  E.trainPQ = function (ds, m, b) {
    const { N, d, X } = ds, dsub = d / m, k = 1 << b, cb = [], codes = new Uint8Array(N * m);
    for (let j = 0; j < m; j++) {
      const sub = new Float32Array(N * dsub);
      for (let i = 0; i < N; i++) for (let t = 0; t < dsub; t++) sub[i * dsub + t] = X[i * d + j * dsub + t];
      const km = E.kmeans(sub, N, dsub, k, 8, 100 + j);
      cb.push(km.C);
      for (let i = 0; i < N; i++) codes[i * m + j] = km.asg[i];
    }
    return { m, b, k, dsub, cb, codes, N, d };
  };
  E.trainPQArray = function (data, N, d, m, b) {
    return E.trainPQ({ N, d, X: data }, m, b);
  };
  E.trainResidualPQ = function (ivf, ds, m, b) {
    const residual = new Float32Array(ds.N * ds.d);
    for (let i = 0; i < ds.N; i++) {
      const c = ivf.asg[i];
      for (let j = 0; j < ds.d; j++) residual[i * ds.d + j] = ds.X[i * ds.d + j] - ivf.cent[c * ds.d + j];
    }
    const p = E.trainPQArray(residual, ds.N, ds.d, m, b);
    p.residual = true;
    return p;
  };
  E.adcTable = function (pq, q) {
    const { m, k, dsub, cb } = pq, T = new Float32Array(m * k);
    for (let j = 0; j < m; j++) for (let c = 0; c < k; c++) {
      let s = 0; for (let t = 0; t < dsub; t++) { const v = q[j * dsub + t] - cb[j][c * dsub + t]; s += v * v; }
      T[j * k + c] = s;
    }
    return T;
  };
  E.adc = function (pq, T, i) { let s = 0; for (let j = 0; j < pq.m; j++) s += T[j * pq.k + pq.codes[i * pq.m + j]]; return s; };
  E.searchPQ = function (pq, ds, q, K) {               // PQ only, full scan
    const T = E.adcTable(pq, q), a = [];
    for (let i = 0; i < ds.N; i++) a.push([E.adc(pq, T, i), i]);
    a.sort((x, y) => x[0] - y[0]);
    return { ids: a.slice(0, K).map(x => x[1]), ops: pq.k * ds.d + ds.N * pq.m };
  };
  E.searchIVFPQ = function (ivf, pq, ds, q, K, nprobe, R) {
    const probed = nearestLists(ivf, ds.d, q, nprobe), T = E.adcTable(pq, q), cand = [];
    let scanned = 0;
    for (const c of probed) for (const i of ivf.lists[c]) { cand.push([E.adc(pq, T, i), i]); scanned++; }
    cand.sort((a, b) => a[0] - b[0]);
    const approxIds = cand.slice(0, K).map(a => a[1]);
    let ids = approxIds, rer = 0;
    if (R > 0) {
      const top = cand.slice(0, Math.max(R, K)).map(a => [dist2(ds.X, ds.d, a[1], q), a[1]]);
      rer = top.length; top.sort((a, b) => a[0] - b[0]); ids = top.slice(0, K).map(a => a[1]);
    }
    const ops = ivf.nlist * ds.d + pq.k * ds.d + scanned * pq.m + rer * ds.d;
    return { ids, approxIds, probed, scanned, rer, ops };
  };
  E.searchIVFPQResidual = function (ivf, pq, ds, q, K, nprobe, R) {
    const probed = nearestLists(ivf, ds.d, q, nprobe), cand = [], tables = new Map();
    let scanned = 0;
    for (const c of probed) {
      const qr = new Float32Array(ds.d);
      for (let j = 0; j < ds.d; j++) qr[j] = q[j] - ivf.cent[c * ds.d + j];
      tables.set(c, E.adcTable(pq, qr));
      for (const i of ivf.lists[c]) { cand.push([E.adc(pq, tables.get(c), i), i]); scanned++; }
    }
    cand.sort((a, b) => a[0] - b[0]);
    const approxIds = cand.slice(0, K).map(a => a[1]);
    let ids = approxIds, rer = 0;
    if (R > 0) {
      const top = cand.slice(0, Math.max(R, K)).map(a => [dist2(ds.X, ds.d, a[1], q), a[1]]);
      rer = top.length; top.sort((a, b) => a[0] - b[0]); ids = top.slice(0, K).map(a => a[1]);
    }
    const ops = ivf.nlist * ds.d + probed.length * pq.k * ds.d + scanned * pq.m + rer * ds.d;
    return { ids, approxIds, probed, scanned, rer, ops };
  };

  /* ---------- 2-D PCA view ---------- */
  E.pca2 = function (ds) {
    const { N, d, X } = ds, mu = new Float64Array(d);
    for (let i = 0; i < N; i++) for (let j = 0; j < d; j++) mu[j] += X[i * d + j] / N;
    const C = new Float64Array(d * d);
    for (let i = 0; i < N; i++) for (let a = 0; a < d; a++) { const va = X[i * d + a] - mu[a]; for (let b = 0; b < d; b++) C[a * d + b] += va * (X[i * d + b] - mu[b]) / N; }
    const vecs = [];
    for (let comp = 0; comp < 2; comp++) {
      let v = new Float64Array(d).map((_, j) => Math.sin(j + 1 + comp));
      for (let it = 0; it < 80; it++) {
        const w = new Float64Array(d);
        for (let a = 0; a < d; a++) { let s = 0; for (let b = 0; b < d; b++) s += C[a * d + b] * v[b]; w[a] = s; }
        for (const u of vecs) { let dp = 0; for (let j = 0; j < d; j++) dp += w[j] * u[j]; for (let j = 0; j < d; j++) w[j] -= dp * u[j]; }
        let n = 0; for (let j = 0; j < d; j++) n += w[j] * w[j]; n = Math.sqrt(n) || 1;
        for (let j = 0; j < d; j++) v[j] = w[j] / n;
      }
      vecs.push(v);
    }
    const proj = (vec) => { const o = [0, 0]; for (let c = 0; c < 2; c++) { let s = 0; for (let j = 0; j < d; j++) s += (vec[j] - mu[j]) * vecs[c][j]; o[c] = s; } return o; };
    const P = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const o = proj(X.subarray(i * d, i * d + d)); P[i * 2] = o[0]; P[i * 2 + 1] = o[1]; }
    return { P, proj };
  };

  /* ---------- memory model (bytes per vector) ---------- */
  E.bytesPerVector = {
    exact: (d) => 4 * d,
    hnsw: (d, M) => 4 * d + 8 * M,                 // Faiss guide: d*4 + M*2*4
    ivfflat: (d) => 4 * d + 8,                     // vector + 8-byte id
    ivfpq: (m, b) => m * b / 8 + 8                 // code + 8-byte id (Faiss IVFPQ)
  };

  root.VectorEngine = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
