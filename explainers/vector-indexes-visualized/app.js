(() => {
  'use strict';
  const E = window.VectorEngine;
  const $ = id => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';
  const col = () => ({ ink: css('--site-ink'), muted: css('--site-muted'), line: css('--site-line'), acc: css('--site-accent'), good: css('--good'), bad: css('--bad'), warn: css('--warn'), dense: css('--dense'), sparse: css('--sparse'), surf: css('--site-surface-2') });
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = v => nf(100 * v, 0) + '%';
  const el = (tag, attrs, parent, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  function seg(id, opts, init, cb) {
    const box = $(id); box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = o.l;
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => { [...box.children].forEach(c => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); cb(o.v); };
      box.appendChild(b);
    });
  }
  const stats = (id, list) => { $(id).innerHTML = list.map(s => `<div class="stat"><span>${s.l}</span><b>${s.v}</b></div>`).join(''); };

  /* ---------- data (seeded, toy scale) ---------- */
  const N = 1500, D = 16, NQ = 24, K0 = 10;
  const ds = E.makeData(42, N, D, 12, NQ);
  const exactAll = ds.Q.map(q => E.exact(ds, q, 50));
  const truthK = (qi, K) => exactAll[qi].ids.slice(0, K);
  const pca = E.pca2(ds);
  const hCache = {}, ivCache = {}, pqCache = {};
  const getH = (M, efc) => { const k = M + '_' + efc; if (!hCache[k]) { const t = performance.now(); const h = E.buildHNSW(ds, M, efc, 7); h.ms = performance.now() - t; hCache[k] = h; } return hCache[k]; };
  const getIVF = nl => ivCache[nl] || (ivCache[nl] = E.buildIVF(ds, nl));
  const getPQ = (m, b) => { const k = m + '_' + b; if (!pqCache[k]) pqCache[k] = E.trainPQ(ds, m, b); return pqCache[k]; };

  /* ---------- 01 exact ---------- */
  const ex = { n: 1e7, d: 768, bw: 300 };
  function renderExact() {
    const bytes = 4 * ex.n * ex.d, ms = bytes / (ex.bw * 1e9) * 1000, budget = 50;
    stats('ex-stats', [
      { l: 'Bytes read per query', v: nf(bytes / 1e9, bytes / 1e9 < 10 ? 2 : 1) + ' GB' },
      { l: 'Time per query', v: ms < 1000 ? nf(ms, ms < 10 ? 2 : 0) + ' ms' : nf(ms / 1000, 1) + ' s' },
      { l: 'Queries per second (one stream)', v: nf(1000 / ms, ms > 100 ? 2 : 0) },
      { l: 'Fits a 50 ms budget?', v: ms <= budget ? 'Yes' : 'No' }
    ]);
    const rows = [[1e4, '10K'], [1e5, '100K'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M'], [1e9, '1B']];
    const lg = v => Math.log10(Math.max(v, 0.01));
    const lo = lg(0.01), hi = lg(1e5);
    $('ex-bars').innerHTML = rows.map(([n, label]) => {
      const t = 4 * n * ex.d / (ex.bw * 1e9) * 1000, w = Math.max(1, 100 * (lg(t) - lo) / (hi - lo));
      return `<div class="hbar ${t > budget ? 'over' : 'ok'}"><span>${label} vectors</span><i style="width:${w}%"></i><b>${t < 1000 ? nf(t, t < 10 ? 2 : 0) + ' ms' : nf(t / 1000, 1) + ' s'}</b></div>`;
    }).join('') + '<p class="muted">Bars are log scale. Green fits 50 ms, red does not. Bandwidth is an assumed figure for one memory channel set, not a measurement.</p>';
  }
  seg('ex-n', [[1e4, '10K'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M']].map(([v, l]) => ({ v, l })), ex.n, v => { ex.n = v; renderExact(); });
  seg('ex-d', [128, 768, 1536].map(v => ({ v, l: String(v) })), ex.d, v => { ex.d = v; renderExact(); });
  seg('ex-bw', [[50, '50 GB/s'], [300, '300 GB/s'], [2000, '2,000 GB/s']].map(([v, l]) => ({ v, l })), ex.bw, v => { ex.bw = v; renderExact(); });

  /* ---------- 02 metrics ---------- */
  const mt = { metric: 'l2', norm: 'raw' };
  const pol = (r, deg) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
  const MQ = pol(2.8, 21);
  const MC = [pol(3.0, 8), pol(1.4, 32), pol(2.2, 46), pol(1.0, 64), pol(2.9, 82), pol(2.0, -16), pol(1.2, -36)];
  function renderMetrics() {
    const c = col(), nrm = v => Math.hypot(v[0], v[1]);
    const q = mt.norm === 'unit' ? MQ.map(x => x / nrm(MQ)) : MQ;
    const cs = MC.map(v => mt.norm === 'unit' ? v.map(x => x / nrm(v)) : v);
    const order = m => cs.map((v, i) => [(m === 'l2' ? -((v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2) : m === 'cos' ? (v[0] * q[0] + v[1] * q[1]) / (nrm(v) * nrm(q)) : v[0] * q[0] + v[1] * q[1]), i]).sort((a, b) => b[0] - a[0]).map(a => a[1]);
    const ord = order(mt.metric);
    const svg = $('mt-svg'); svg.innerHTML = '';
    const sc = mt.norm === 'unit' ? 130 : 66, ox = 34, oy = mt.norm === 'unit' ? 196 : 226, X = v => ox + v[0] * sc, Y = v => oy - v[1] * sc;
    el('line', { x1: ox, y1: oy, x2: 392, y2: oy, stroke: c.line }, svg);
    el('line', { x1: ox, y1: 8, x2: ox, y2: 292, stroke: c.line }, svg);
    if (mt.norm === 'unit') el('path', { d: `M ${X([1, 0])} ${Y([0, 0])} A ${sc} ${sc} 0 0 0 ${X([0, 1])} ${Y([0, 1])}`, fill: 'none', stroke: c.line, 'stroke-dasharray': '4 3' }, svg);
    cs.forEach((v, i) => {
      const rank = ord.indexOf(i), n = nrm(v);
      el('line', { x1: X([0, 0]), y1: Y([0, 0]), x2: X(v), y2: Y(v), stroke: rank === 0 ? c.good : c.muted, 'stroke-width': rank === 0 ? 2.4 : 1.2 }, svg);
      el('circle', { cx: X(v), cy: Y(v), r: rank === 0 ? 6 : 4, fill: rank === 0 ? c.good : c.muted }, svg);
      el('text', { x: X(v) + 13 * v[0] / n, y: Y(v) - 13 * v[1] / n + 4, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace' }, svg, String.fromCharCode(65 + i));
    });
    el('line', { x1: X([0, 0]), y1: Y([0, 0]), x2: X(q), y2: Y(q), stroke: c.acc, 'stroke-width': 2.6 }, svg);
    el('circle', { cx: X(q), cy: Y(q), r: 6, fill: c.acc }, svg);
    el('text', { x: X(q) + 11, y: Y(q) + 4, 'text-anchor': 'start', fill: c.acc, 'font-size': 12, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, svg, 'query');
    const label = { l2: v => 'distance² ' + nf((v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2, 2), cos: v => 'cos ' + nf((v[0] * q[0] + v[1] * q[1]) / (nrm(v) * nrm(q)), 3), ip: v => 'q·v ' + nf(v[0] * q[0] + v[1] * q[1], 2) }[mt.metric];
    $('mt-rank').innerHTML = ord.map((i, r) => `<div class="${r === 0 ? 'top' : ''}"><b>${r + 1}</b><span>${String.fromCharCode(65 + i)}</span><span>${label(cs[i])}</span></div>`).join('');
    const same = ['l2', 'cos', 'ip'].map(order);
    const agree = same.every(o => o.join() === same[0].join());
    $('mt-note').innerHTML = (mt.norm === 'unit' ? 'After normalizing, ‖a−b‖² = 2 − 2·cos(a,b) and q·v = cos(q,v), so all three metrics must give one order. ' : 'Vectors have different lengths, so L2 prefers nearby points, cosine prefers the same direction, and inner product also rewards long vectors. ') + 'All three metrics ' + (agree ? '<b>agree</b>' : '<b>disagree</b>') + ' on the full ranking here; top hit by L2 / cosine / inner product: ' + same.map(o => String.fromCharCode(65 + o[0])).join(' / ') + '.';
  }
  seg('mt-metric', [{ v: 'l2', l: 'L2 distance' }, { v: 'cos', l: 'Cosine' }, { v: 'ip', l: 'Inner product' }], mt.metric, v => { mt.metric = v; renderMetrics(); });
  seg('mt-norm', [{ v: 'raw', l: 'Raw lengths' }, { v: 'unit', l: 'Normalized to length 1' }], mt.norm, v => { mt.norm = v; renderMetrics(); });

  /* ---------- 03 navigate ---------- */
  const nv = { method: 'hnsw', q: 0, k: 10, M: 16, efc: 100, ef: 40, nlist: 32, nprobe: 4 };
  const bounds = (() => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < N; i++) { const x = pca.P[i * 2], y = pca.P[i * 2 + 1]; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return { a, b, c, d }; })();
  function mapper(cv, pad) {
    const W = cv.width, H = cv.height, sx = (W - 2 * pad) / (bounds.b - bounds.a), sy = (H - 2 * pad) / (bounds.d - bounds.c), s = Math.min(sx, sy);
    const ox = (W - s * (bounds.b - bounds.a)) / 2, oy = (H - s * (bounds.d - bounds.c)) / 2;
    return (x, y) => [ox + (x - bounds.a) * s, oy + (bounds.d - y) * s];
  }
  function runMethod(method, qi, K, p) {
    const q = ds.Q[qi];
    if (method === 'exact') return { ids: exactAll[qi].ids.slice(0, K), dist: N, visited: null, all: true };
    if (method === 'hnsw') { const r = E.searchHNSW(getH(p.M, p.efc), ds, q, K, p.ef); return { ids: r.ids, dist: r.dist, visited: r.visited, path: r.path }; }
    const r = E.searchIVF(getIVF(p.nlist), ds, q, K, p.nprobe);
    const vis = []; r.probed.forEach(c => getIVF(p.nlist).lists[c].forEach(i => vis.push(i)));
    return { ids: r.ids, dist: r.dist, visited: vis, probed: r.probed, scanned: r.scanned };
  }
  function renderNav() {
    const c = col(), cv = $('nv-cv'), g = cv.getContext('2d'), map = mapper(cv, 26);
    document.querySelectorAll('#hnsw .ctl-row[data-for]').forEach(r => { r.hidden = r.dataset.for !== (nv.method === 'exact' ? '' : nv.method); });
    const res = runMethod(nv.method, nv.q, nv.k, nv), truth = truthK(nv.q, nv.k), rec = E.recall(res.ids, truth);
    let mean = 0, work = 0;
    for (let i = 0; i < NQ; i++) { const r = runMethod(nv.method, i, nv.k, nv); mean += E.recall(r.ids, truthK(i, nv.k)); work += r.dist; }
    mean /= NQ; work /= NQ;
    g.clearRect(0, 0, cv.width, cv.height);
    const vis = res.all ? new Set(Array.from({ length: N }, (_, i) => i)) : new Set(res.visited);
    for (let i = 0; i < N; i++) { const [x, y] = map(pca.P[i * 2], pca.P[i * 2 + 1]); g.fillStyle = vis.has(i) ? c.warn : c.muted; g.globalAlpha = vis.has(i) ? 0.75 : 0.28; g.beginPath(); g.arc(x, y, vis.has(i) ? 3.4 : 2.6, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    if (nv.method === 'ivf') { const iv = getIVF(nv.nlist); for (let ci = 0; ci < iv.nlist; ci++) { let sx = 0, sy = 0, n = 0; iv.lists[ci].forEach(i => { sx += pca.P[i * 2]; sy += pca.P[i * 2 + 1]; n++; }); if (!n) continue; const [x, y] = map(sx / n, sy / n); g.strokeStyle = res.probed.includes(ci) ? c.warn : c.line; g.lineWidth = 2; g.strokeRect(x - 5, y - 5, 10, 10); } }
    if (nv.method === 'hnsw' && res.path) { g.strokeStyle = c.dense; g.lineWidth = 2; g.beginPath(); res.path.forEach((id, k) => { const [x, y] = map(pca.P[id * 2], pca.P[id * 2 + 1]); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); const [ex_, ey] = map(pca.P[res.path[0] * 2], pca.P[res.path[0] * 2 + 1]); g.fillStyle = c.dense; g.fillRect(ex_ - 6, ey - 6, 12, 12); }
    truth.forEach(i => { const [x, y] = map(pca.P[i * 2], pca.P[i * 2 + 1]); g.strokeStyle = c.good; g.lineWidth = 2.4; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke(); });
    res.ids.forEach(i => { const [x, y] = map(pca.P[i * 2], pca.P[i * 2 + 1]); g.fillStyle = c.acc; g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fill(); });
    const qp = pca.proj(ds.Q[nv.q]), [qx, qy] = map(qp[0], qp[1]);
    g.strokeStyle = c.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();
    $('nv-legend').innerHTML = [[c.muted, 'Not touched'], [c.warn, nv.method === 'ivf' ? 'In a probed list' : 'Distance computed'], [c.good, 'True top K (ring)'], [c.acc, 'Returned'], [c.ink, 'Query ×']].concat(nv.method === 'hnsw' ? [[c.dense, 'Entry and upper-layer path']] : []).map(([k, t]) => `<span style="--c:${k}"><i></i>${t}</span>`).join('');
    stats('nv-stats', [
      { l: `Recall@${nv.k}, this query`, v: pct(rec) },
      { l: `Recall@${nv.k}, mean of 24`, v: pct(mean) },
      { l: 'Distances, this query', v: nf(res.dist) },
      { l: 'Work vs exact scan', v: pct(res.dist / N) }
    ]);
    let note = '';
    if (nv.method === 'exact') note = 'Exact scan: 1,500 distances, recall 100% by definition. It is the ground truth the other methods are scored against.';
    if (nv.method === 'hnsw') { const h = getH(nv.M, nv.efc); note = `Graph: ${h.top + 1} layer${h.top ? 's' : ''}, built with ${nf(h.buildDist)} distance computations in ${nf(h.ms)} ms; average layer-0 degree ${nf(h.edges0 / N, 1)} (cap 2M = ${2 * nv.M}). The query descends the upper layers greedily, then keeps a list of ${Math.max(nv.ef, nv.k)} candidates on layer 0. Mean work over 24 queries: ${nf(work)} distances. Neighbour selection here is the simple closest-M rule.`; }
    if (nv.method === 'ivf') note = `${nv.nlist} cells; ${nv.nlist} centroid distances, then ${nf(res.scanned)} vectors in the ${nv.nprobe} nearest cell${nv.nprobe > 1 ? 's' : ''}. Mean work over 24 queries: ${nf(work)} distances.`;
    $('nv-note').textContent = note;
  }
  seg('nv-method', [{ v: 'exact', l: 'Exact scan' }, { v: 'hnsw', l: 'HNSW' }, { v: 'ivf', l: 'IVF' }], nv.method, v => { nv.method = v; renderNav(); });
  seg('nv-q', [0, 1, 2, 3, 4, 5].map(v => ({ v, l: '#' + (v + 1) })), 0, v => { nv.q = v; renderNav(); });
  seg('nv-k', [5, 10].map(v => ({ v, l: String(v) })), nv.k, v => { nv.k = v; renderNav(); });
  seg('nv-m', [8, 16, 32].map(v => ({ v, l: String(v) })), nv.M, v => { nv.M = v; renderNav(); });
  seg('nv-efc', [40, 100, 200].map(v => ({ v, l: String(v) })), nv.efc, v => { nv.efc = v; renderNav(); });
  seg('nv-ef', [10, 20, 40, 80, 160].map(v => ({ v, l: String(v) })), nv.ef, v => { nv.ef = v; renderNav(); });
  seg('nv-nlist', [16, 32, 64].map(v => ({ v, l: String(v) })), nv.nlist, v => { nv.nlist = v; renderNav(); });
  seg('nv-nprobe', [1, 2, 4, 8].map(v => ({ v, l: String(v) })), nv.nprobe, v => { nv.nprobe = v; renderNav(); });

  /* ---------- 04 IVF ---------- */
  const iv = { nlist: 32, nprobe: 4 };
  function renderIVF() {
    const c = col(), cv = $('iv-cv'), g = cv.getContext('2d'), map = mapper(cv, 24), ivf = getIVF(iv.nlist);
    const probe = E.searchIVF(ivf, ds, ds.Q[0], K0, iv.nprobe).probed;
    g.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < N; i++) { const [x, y] = map(pca.P[i * 2], pca.P[i * 2 + 1]), cell = ivf.asg[i], on = probe.includes(cell); g.fillStyle = `hsl(${(cell * 137) % 360} 62% ${on ? 52 : 60}%)`; g.globalAlpha = on ? 0.95 : 0.22; g.beginPath(); g.arc(x, y, on ? 3.6 : 2.6, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    const qp = pca.proj(ds.Q[0]), [qx, qy] = map(qp[0], qp[1]);
    g.strokeStyle = c.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();
    const pts = [1, 2, 4, 8, 16, 32].filter(n => n <= iv.nlist).map(np => { let r = 0, w = 0; for (let i = 0; i < NQ; i++) { const s = E.searchIVF(ivf, ds, ds.Q[i], K0, np); r += E.recall(s.ids, truthK(i, K0)); w += s.dist; } return { np, rec: r / NQ, work: w / NQ / N }; });
    const svg = $('iv-chart'); svg.innerHTML = '';
    const L = 40, R = 10, T = 14, B = 34, W = 400, H = 210, X = i => L + i * (W - L - R) / (pts.length - 1), Y = v => H - B - v * (H - B - T) / 1.0;
    [0, 0.5, 1].forEach(v => { el('line', { x1: L, y1: Y(v), x2: W - R, y2: Y(v), stroke: c.line }, svg); el('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, pct(v)); });
    pts.forEach((p, i) => el('text', { x: X(i), y: H - B + 15, 'text-anchor': 'middle', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, String(p.np)));
    el('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, 'nprobe');
    [['rec', c.acc, 'Recall@10'], ['work', c.warn, 'Work vs exact']].forEach(([k, color], si) => {
      el('polyline', { points: pts.map((p, i) => `${X(i)},${Y(Math.min(p[k], 1))}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.4 }, svg);
      pts.forEach((p, i) => el('circle', { cx: X(i), cy: Y(Math.min(p[k], 1)), r: p.np === iv.nprobe ? 5.5 : 3, fill: color }, svg));
    });
    el('text', { x: L + 8, y: T + 6, fill: c.acc, 'font-size': 10.5, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, svg, 'recall');
    el('text', { x: L + 62, y: T + 6, fill: c.warn, 'font-size': 10.5, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, svg, 'work (capped at 100%)');
    const cur = pts.find(p => p.np === iv.nprobe) || pts[0];
    stats('iv-stats', [{ l: 'Recall@10 (mean of 24)', v: pct(cur.rec) }, { l: 'Work vs exact', v: pct(cur.work) }, { l: 'Cells probed / total', v: iv.nprobe + ' / ' + iv.nlist }, { l: 'Share of cells probed', v: pct(iv.nprobe / iv.nlist) }]);
  }
  seg('iv-nlist', [16, 32, 64].map(v => ({ v, l: String(v) })), iv.nlist, v => { iv.nlist = v; renderIVF(); });
  seg('iv-nprobe', [1, 2, 4, 8, 16].map(v => ({ v, l: String(v) })), iv.nprobe, v => { iv.nprobe = v; renderIVF(); });

  /* ---------- 05 PQ ---------- */
  const pq = { m: 8, b: 8, v: 0 };
  function renderPQ() {
    const c = col(), P = getPQ(pq.m, pq.b), q = ds.Q[0], T = E.adcTable(P, q), vi = [3, 77, 412, 900][pq.v];
    const svg = $('pq-heat'); svg.innerHTML = '';
    const L = 44, W = 400, rowH = Math.min(18, 150 / pq.m), cw = (W - L - 8) / P.k;
    for (let j = 0; j < pq.m; j++) {
      let mx = 0; for (let k = 0; k < P.k; k++) mx = Math.max(mx, T[j * P.k + k]);
      el('text', { x: L - 6, y: 14 + j * (rowH + 4) + rowH * 0.7, 'text-anchor': 'end', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, 'j=' + (j + 1));
      for (let k = 0; k < P.k; k++) el('rect', { x: L + k * cw, y: 14 + j * (rowH + 4), width: Math.max(cw - (P.k > 64 ? 0 : 1), 0.8), height: rowH, fill: c.acc, 'fill-opacity': 0.12 + 0.88 * (1 - T[j * P.k + k] / mx) }, svg);
      const code = P.codes[vi * pq.m + j];
      el('rect', { x: L + code * cw - 1, y: 12 + j * (rowH + 4), width: Math.max(cw, 3) + 2, height: rowH + 4, fill: 'none', stroke: c.bad, 'stroke-width': 2 }, svg);
    }
    let sum = 0;
    const rows = [];
    for (let j = 0; j < pq.m; j++) {
      const code = P.codes[vi * pq.m + j], t = T[j * P.k + code]; sum += t;
      const qs = Array.from(q.subarray(j * P.dsub, j * P.dsub + Math.min(2, P.dsub))).map(v => nf(v, 2)).join(', ') + (P.dsub > 2 ? ', …' : '');
      rows.push(`<tr><td>${j + 1}</td><td>(${qs})</td><td>${code}</td><td>${nf(t, 3)}</td></tr>`);
    }
    const tru = E.dist2(ds.X, D, vi, q);
    $('pq-tbl').innerHTML = `<thead><tr><th>Sub-vector j</th><th>Query part q<sub>j</sub></th><th>Code of vector #${vi + 1}</th><th>Table entry ‖q<sub>j</sub> − c‖²</th></tr></thead><tbody>${rows.join('')}<tr class="tot"><td colspan="3">Approximate d̂² (sum of ${pq.m} lookups)</td><td>${nf(sum, 3)}</td></tr><tr><td colspan="3">True d² (all ${D} dimensions)</td><td>${nf(tru, 3)}</td></tr></tbody>`;
    let r = 0, re = 0, n = 0;
    for (let i = 0; i < NQ; i++) { r += E.recall(E.searchPQ(P, ds, ds.Q[i], K0).ids, truthK(i, K0)); const Ti = E.adcTable(P, ds.Q[i]); for (let k = 0; k < 40; k++) { const t = E.dist2(ds.X, D, k, ds.Q[i]); re += Math.abs(E.adc(P, Ti, k) - t) / t; n++; } }
    const packed = pq.m * pq.b / 8, raw = 4 * D;
    stats('pq-stats', [
      { l: 'Bytes per vector, raw → code', v: raw + ' → ' + nf(packed, packed % 1 ? 1 : 0) },
      { l: 'Compression', v: nf(raw / packed, 1) + '×' },
      { l: 'Codebook memory (k·d·4)', v: nf(P.k * D * 4 / 1024, 1) + ' KB' },
      { l: 'Mean distance error (40 vectors)', v: pct(re / n) },
      { l: 'PQ-only Recall@10', v: pct(r / NQ) }
    ]);
  }
  seg('pq-m', [2, 4, 8].map(v => ({ v, l: String(v) })), pq.m, v => { pq.m = v; renderPQ(); });
  seg('pq-b', [4, 6, 8].map(v => ({ v, l: String(v) })), pq.b, v => { pq.b = v; renderPQ(); });
  seg('pq-v', [0, 1, 2, 3].map(v => ({ v, l: '#' + [4, 78, 413, 901][v] })), pq.v, v => { pq.v = v; renderPQ(); });

  /* ---------- 06 IVF-PQ ---------- */
  const ip = { np: 4, r: 40 };
  function renderIVFPQ() {
    const ivf = getIVF(32), P = getPQ(8, 8);
    let rec = 0, recNo = 0, ops = 0, sc = 0, rr = 0;
    for (let i = 0; i < NQ; i++) {
      const a = E.searchIVFPQ(ivf, P, ds, ds.Q[i], K0, ip.np, ip.r), n0 = E.searchIVFPQ(ivf, P, ds, ds.Q[i], K0, ip.np, 0);
      rec += E.recall(a.ids, truthK(i, K0)); recNo += E.recall(n0.ids, truthK(i, K0)); ops += a.ops; sc += a.scanned; rr += a.rer;
    }
    rec /= NQ; recNo /= NQ; ops /= NQ; sc /= NQ; rr /= NQ;
    $('ip-flow').innerHTML = `<div><b>32</b><span>centroid distances (d = 16 each)</span></div><div class="arrow">→</div><div><b>${nf(sc)}</b><span>vectors scored with 8 table lookups</span></div><div class="arrow">→</div><div><b>${ip.r || 'none'}</b><span>best by compressed score kept</span></div><div class="arrow">→</div><div><b>${nf(rr)}</b><span>exact distances on full vectors</span></div><div class="arrow">→</div><div><b>10</b><span>returned</span></div>`;
    stats('ip-stats', [
      { l: 'Recall@10, no rerank', v: pct(recNo) },
      { l: 'Recall@10, with rerank', v: pct(rec) },
      { l: 'Work vs exact (multiply-adds)', v: pct(ops / (N * D)) },
      { l: 'RAM per vector: codes + id', v: '16 B' },
      { l: 'Full vector kept for rerank', v: ip.r ? '+64 B' : 'not needed' }
    ]);
    $('ip-note').textContent = 'Simplified: PQ encodes the raw vector. Faiss IVFPQ encodes the residual from the list centroid, which is more accurate. The cost model counts a full distance as d = 16 multiply-adds and a code lookup as m = 8 additions; the 8 × 256 lookup table costs k·d = 4,096.';
  }
  seg('ip-np', [1, 2, 4, 8, 16].map(v => ({ v, l: String(v) })), ip.np, v => { ip.np = v; renderIVFPQ(); });
  seg('ip-r', [[0, 'none'], [10, '10'], [40, '40'], [160, '160']].map(([v, l]) => ({ v, l })), ip.r, v => { ip.r = v; renderIVFPQ(); });

  /* ---------- 07 ScaNN anisotropic ---------- */
  const sc = { eta: 4, seed: 12 };
  const SC_SEEDS = [12, 2, 6, 8, 10];
  const SX = [2.6, 1.3];
  function scModel() {
    const r = E.rng(900 + sc.seed), cbk = [];
    for (let i = 0; i < 14; i++) cbk.push([SX[0] + E.gauss(r) * 0.6, SX[1] + E.gauss(r) * 0.6]);
    const xn = Math.hypot(SX[0], SX[1]), u = [SX[0] / xn, SX[1] / xn];
    const res = cbk.map(cw => { const rv = [SX[0] - cw[0], SX[1] - cw[1]], par = rv[0] * u[0] + rv[1] * u[1], perp = rv[0] * -u[1] + rv[1] * u[0]; return { cw, rv, par, perp }; });
    return { cbk, u, res };
  }
  function renderScann() {
    const c = col(), M = scModel(), pick = eta => M.res.reduce((b, r) => (eta * r.par ** 2 + r.perp ** 2 < eta * b.par ** 2 + b.perp ** 2 ? r : b));
    const iso = pick(1), an = pick(sc.eta);
    const hi = [], all = [];
    for (let k = 0; k < 400; k++) { const th = 2 * Math.PI * k / 400, q = [Math.cos(th), Math.sin(th)], cosx = q[0] * M.u[0] + q[1] * M.u[1]; all.push(q); if (cosx >= 0.9) hi.push(q); }
    const err = (s, qs) => qs.reduce((a, q) => a + Math.abs(q[0] * s.rv[0] + q[1] * s.rv[1]), 0) / qs.length;
    const svg = $('sc-svg'); svg.innerHTML = '';
    const sx = 105, X = v => 200 + (v[0] - SX[0]) * sx, Y = v => 150 - (v[1] - SX[1]) * sx;
    el('line', { x1: X([SX[0] - 3 * M.u[0], SX[1] - 3 * M.u[1]]), y1: Y([SX[0] - 3 * M.u[0], SX[1] - 3 * M.u[1]]), x2: X([SX[0] + 3 * M.u[0], SX[1] + 3 * M.u[1]]), y2: Y([SX[0] + 3 * M.u[0], SX[1] + 3 * M.u[1]]), stroke: c.line, 'stroke-dasharray': '5 4' }, svg);
    M.cbk.forEach(cw => el('circle', { cx: X(cw), cy: Y(cw), r: 4, fill: c.muted, 'fill-opacity': 0.55 }, svg));
    [[iso, c.sparse, 'isotropic'], [an, c.acc, 'anisotropic']].forEach(([s, color, name], i) => {
      el('line', { x1: X(SX), y1: Y(SX), x2: X(s.cw), y2: Y(s.cw), stroke: color, 'stroke-width': 2.4 }, svg);
      el('circle', { cx: X(s.cw), cy: Y(s.cw), r: 7, fill: 'none', stroke: color, 'stroke-width': 2.6 }, svg);
    });
    el('circle', { cx: X(SX), cy: Y(SX), r: 7, fill: c.ink }, svg);
    $('sc-legend').innerHTML = [[c.ink, 'Data point x'], [c.muted, 'Codewords'], [c.sparse, 'Chosen by isotropic loss'], [c.acc, 'Chosen by anisotropic loss']].map(([k, t]) => `<span style="--c:${k}"><i></i>${t}</span>`).join('') + '<span>Dashed line: direction of x</span>';
    stats('sc-stats', [
      { l: 'Isotropic: |r∥| / |r⊥|', v: nf(Math.abs(iso.par), 2) + ' / ' + nf(Math.abs(iso.perp), 2) },
      { l: `η = ${sc.eta}: |r∥| / |r⊥|`, v: nf(Math.abs(an.par), 2) + ' / ' + nf(Math.abs(an.perp), 2) },
      { l: 'Score error, high-scoring queries: isotropic → η', v: nf(err(iso, hi), 3) + ' → ' + nf(err(an, hi), 3) },
      { l: 'Score error, all queries: isotropic → η', v: nf(err(iso, all), 3) + ' → ' + nf(err(an, all), 3) }
    ]);
    $('sc-note').textContent = iso === an ? 'Both losses picked the same codeword. Raise η or try another codebook.' : 'The anisotropic loss gave up some total distance to shrink the error along x. High-scoring queries (within about 26° of x) feel the parallel error most; queries far from x do not, so the all-query error can rise.';
  }
  seg('sc-eta', [1, 2, 4, 8, 16].map(v => ({ v, l: v === 1 ? '1 (isotropic)' : String(v) })), sc.eta, v => { sc.eta = v; renderScann(); });
  seg('sc-new', SC_SEEDS.map((v, i) => ({ v, l: 'ABCDE'[i] })), sc.seed, v => { sc.seed = v; renderScann(); });

  /* ---------- 08 frontier ---------- */
  const fr = { n: 1e8, d: 768 };
  let frData = null;
  function frontier() {
    if (frData) return frData;
    const T = qi => truthK(qi, K0), full = N * D, h = getH(16, 100), ivf = getIVF(32), P = getPQ(8, 8);
    const mean = fn => { let r = 0, w = 0; for (let i = 0; i < NQ; i++) { const o = fn(i); r += E.recall(o.ids, T(i)); w += o.ops; } return { rec: r / NQ, work: w / NQ / full }; };
    frData = [
      { name: 'Exact scan', color: 'ink', pts: [{ lab: '', rec: 1, work: 1 }] },
      { name: 'HNSW (M 16), efSearch 10…160', color: 'dense', pts: [10, 20, 40, 80, 160].map(ef => Object.assign({ lab: 'ef ' + ef }, mean(i => E.searchHNSW(h, ds, ds.Q[i], K0, ef)))) },
      { name: 'IVF-Flat (32 lists), nprobe 1…16', color: 'sparse', pts: [1, 2, 4, 8, 16].map(np => Object.assign({ lab: 'np ' + np }, mean(i => E.searchIVF(ivf, ds, ds.Q[i], K0, np)))) },
      { name: 'IVF-PQ + rerank 40, nprobe 1…16', color: 'good', pts: [1, 2, 4, 8, 16].map(np => Object.assign({ lab: 'np ' + np }, mean(i => E.searchIVFPQ(ivf, P, ds, ds.Q[i], K0, np, 40)))) }
    ];
    return frData;
  }
  function renderFrontier() {
    const c = col(), data = frontier(), svg = $('fr-svg'); svg.innerHTML = '';
    const L = 40, R = 12, T = 12, B = 34, W = 400, H = 260, lx = v => Math.log10(Math.max(v, 0.02)), x0 = lx(0.05), x1 = lx(3), X = v => L + (lx(v) - x0) / (x1 - x0) * (W - L - R), y0 = 0.4, Y = r => H - B - (r - y0) / (1.1 - y0) * (H - B - T);
    [0.5, 0.75, 1].forEach(r => { el('line', { x1: L, y1: Y(r), x2: W - R, y2: Y(r), stroke: c.line }, svg); el('text', { x: L - 6, y: Y(r) + 4, 'text-anchor': 'end', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, pct(r)); });
    [0.1, 1].forEach(v => { el('line', { x1: X(v), y1: T, x2: X(v), y2: H - B, stroke: c.line }, svg); el('text', { x: X(v), y: H - B + 15, 'text-anchor': 'middle', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, pct(v)); });
    el('text', { x: (L + W - R) / 2, y: H - 4, 'text-anchor': 'middle', fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, 'Work vs exact scan (log scale, multiply-adds)');
    el('text', { x: L + 4, y: T + 8, fill: c.muted, 'font-size': 10.5, 'font-family': 'JetBrains Mono, monospace' }, svg, 'Recall@10');
    data.forEach(s => {
      const color = c[s.color];
      el('polyline', { points: s.pts.map(p => `${X(p.work)},${Y(p.rec)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.2 }, svg);
      s.pts.forEach(p => el('circle', { cx: X(p.work), cy: Y(p.rec), r: 4, fill: color }, svg));
    });
    $('fr-legend').innerHTML = data.map(s => `<span style="--c:${c[s.color]}"><i></i>${s.name}</span>`).join('');
    const n = fr.n, d = fr.d, m = d / 8, M = 16, B_ = E.bytesPerVector;
    const gb = b => { const v = b * n / 1e9; return v >= 1000 ? nf(v / 1000, 1) + ' TB' : nf(v, v < 10 ? 2 : 0) + ' GB'; };
    const rows = [
      ['Exact (flat)', B_.exact(d), 'none: scans everything'],
      ['HNSW, M = 16', B_.hnsw(d, M), 'efSearch'],
      ['IVF-Flat', B_.ivfflat(d), 'nprobe'],
      [`IVF-PQ, m = ${m}, b = 8`, B_.ivfpq(m, 8), 'nprobe, rerank count'],
      [`IVF-PQ + full vectors for rerank (SSD)`, B_.ivfpq(m, 8), 'RAM as above; +' + gb(B_.exact(d)) + ' on disk']
    ];
    $('fr-tbl').innerHTML = `<thead><tr><th>Index</th><th>Bytes per vector</th><th>Total at N = ${nf(n)}</th><th>Recall knob</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${nf(r[1], r[1] % 1 ? 1 : 0)}</td><td>${gb(r[1])}</td><td>${r[2]}</td></tr>`).join('')}</tbody>`;
  }
  seg('fr-n', [[1e6, '1M'], [1e8, '100M'], [1e9, '1B']].map(([v, l]) => ({ v, l })), fr.n, v => { fr.n = v; renderFrontier(); });
  seg('fr-d', [128, 768, 1536].map(v => ({ v, l: String(v) })), fr.d, v => { fr.d = v; renderFrontier(); });

  /* ---------- rail + theme ---------- */
  const links = [...document.querySelectorAll('#rail a')];
  const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
  function renderAll() { renderExact(); renderMetrics(); renderNav(); renderIVF(); renderPQ(); renderIVFPQ(); renderScann(); renderFrontier(); }
  renderAll();
  window.addEventListener('learn:theme', renderAll);
  new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
