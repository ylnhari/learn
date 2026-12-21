(() => {
  'use strict';
  const E = window.VectorEngine, $ = id => document.getElementById(id), SVGNS = 'http://www.w3.org/2000/svg';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';
  const col = () => ({ ink: css('--site-ink'), muted: css('--site-muted'), line: css('--site-line'), acc: css('--site-accent'), good: css('--good'), bad: css('--bad'), warn: css('--warn'), dense: css('--dense'), sparse: css('--sparse'), surf: css('--site-surface-2'), bg: css('--site-surface') });
  const nf = (v, d = 0) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = v => nf(100 * v, 0) + '%';
  const svg = (tag, attrs, parent, text) => { const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (text != null) e.textContent = text; parent.appendChild(e); return e; };
  const stats = (id, list) => $(id).innerHTML = list.map(s => `<div class="stat"><span>${s.l}</span><b>${s.v}</b></div>`).join('');
  const segments = {};
  function seg(id, opts, init, cb) {
    segments[id] = { opts, init, cb, value: init };
    const box = $(id);
    box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.l;
      b.dataset.value = String(o.v);
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => {
        [...box.children].forEach(x => x.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true');
        segments[id].value = o.v;
        cb(o.v);
      };
      box.appendChild(b);
    });
  }
  const labSegs = [
    ['ex-n', 'ex-d', 'ex-bw'],
    ['mt-metric', 'mt-norm'],
    ['nv-method', 'nv-q', 'nv-k', 'nv-m', 'nv-efc', 'nv-ef', 'nv-nlist', 'nv-nprobe'],
    ['iv-nlist', 'iv-nprobe'],
    ['pq-m', 'pq-b', 'pq-v'],
    ['ip-np', 'ip-r'],
    ['sc-eta', 'sc-new'],
    ['fr-n', 'fr-d']
  ];
  function syncLabSegments(index) {
    (labSegs[index] || []).forEach(id => {
      const s = segments[id], box = $(id);
      if (!s || !box) return;
      [...box.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === String(s.value))));
    });
  }
  function setStagePill(index, name) {
    const strip = document.querySelectorAll('.stage-strip')[index];
    if (!strip) return;
    strip.querySelectorAll('button:not(.reset-lab)').forEach(b => b.setAttribute('aria-pressed', String(b.textContent === name)));
  }

  /* Separate seeded fixtures so every lab's counts stay truthful. */
  const N = 1500, D = 16, NQ = 24, K0 = 10;
  const ds = E.makeData(42, N, D, 12, NQ), exactAll = ds.Q.map(q => E.exact(ds, q, 50));
  const truthK = (qi, k) => exactAll[qi].ids.slice(0, k), ivCache = {};
  const getIVF = n => ivCache[n] || (ivCache[n] = E.buildIVF(ds, n));
  const navDs = E.makeData2D(24042, 240, 8, 12), navHCache = {}, navIvCache = {}, ivVorCache = {};
  const getNavH = (m, e) => navHCache[m + '_' + e] || (navHCache[m + '_' + e] = E.buildHNSW(navDs, m, e, 17));
  const getNavIVF = n => navIvCache[n] || (navIvCache[n] = E.buildIVF(navDs, n));
  const pqDs = E.makeData(8008, 256, 8, 8, 12), pqCache2 = {};
  const getPqLab = (m, b) => pqCache2[m + '_' + b] || (pqCache2[m + '_' + b] = E.trainPQ(pqDs, m, b));
  const frontierDs = E.makeData(32042, 1000, 32, 16, 24), frontierTruth = (qi, k) => E.exact(frontierDs, frontierDs.Q[qi], k).ids;
  const frontierH = E.buildHNSW(frontierDs, 16, 100, 31), frontierIVF = E.buildIVF(frontierDs, 32), frontierPQ = E.trainResidualPQ(frontierIVF, frontierDs, 8, 8);
  const SC_SEEDS = [12, 2, 6, 8, 10], SX = [2.6, 1.3], SC_CODEWORDS = 14;

  /* Keep dynamic fixture badges aligned with engine datasets. */
  if ($('hero-fixture-badge')) $('hero-fixture-badge').textContent = `Seeded fixtures · nav ${nf(navDs.N)}×${navDs.d}D (24042) · PQ ${nf(pqDs.N)}×${pqDs.d}D (8008) · IVF-PQ ${nf(ds.N)}×${ds.d}D (42) · frontier ${nf(frontierDs.N)}×${frontierDs.d}D (32042)`;
  if ($('nv-badge')) $('nv-badge').textContent = `Computed · exact vs HNSW vs IVF · ${nf(navDs.N)}×${navDs.d}D, ${navDs.Q.length} queries`;
  if ($('iv-badge')) $('iv-badge').textContent = `Computed · k-means cells, ${nf(navDs.N)}×${navDs.d}D, mean of ${navDs.Q.length} queries, K = ${K0}`;
  if ($('pq-badge')) $('pq-badge').textContent = `Computed · codebooks trained on ${nf(pqDs.N)}×${pqDs.d}D vectors (${pqDs.Q.length} queries)`;
  if ($('ip-badge')) $('ip-badge').textContent = `Computed · ${nf(ds.N)}×${ds.d}D (seed 42), IVF 32 lists + residual PQ m = 8, b = 8, ${NQ} queries, K = ${K0}`;
  if ($('sc-badge')) $('sc-badge').textContent = `Computed · 2-D, 1 data point, ${SC_CODEWORDS} seeded codewords (0 queries simulated)`;
  if ($('fr-badge')) $('fr-badge').textContent = `Computed frontier · ${nf(frontierDs.N)}×${frontierDs.d}D fixture · ${frontierDs.Q.length} queries, K = ${K0}`;

  /* 01 · Exact search */
  const ex = { n: 1e7, d: 768, bw: 300 };
  function renderExact() {
    const bytes = 4 * ex.n * ex.d, ms = bytes / (ex.bw * 1e9) * 1000;
    stats('ex-stats', [
      { l: 'Bytes read per query', v: nf(bytes / 1e9, bytes / 1e9 < 10 ? 2 : 1) + ' GB' },
      { l: 'Time per query', v: ms < 1000 ? nf(ms, ms < 10 ? 2 : 0) + ' ms' : nf(ms / 1000, 1) + ' s' },
      { l: 'Queries per second', v: nf(1000 / ms, ms > 100 ? 2 : 0) },
      { l: 'Fits 50 ms?', v: ms <= 50 ? 'Yes' : 'No' }
    ]);
    const rows = [[1e4, '10K'], [1e5, '100K'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M'], [1e9, '1B']];
    const lg = v => Math.log10(Math.max(v, .01)), lo = lg(.01), hi = lg(1e5);
    $('ex-bars').innerHTML = rows.map(([n, label]) => {
      const t = 4 * n * ex.d / (ex.bw * 1e9) * 1000, w = Math.max(1, 100 * (lg(t) - lo) / (hi - lo));
      return `<div class="hbar ${t > 50 ? 'over' : 'ok'}"><span>${label} vectors</span><i style="width:${w}%"></i><b>${t < 1000 ? nf(t, t < 10 ? 2 : 0) + ' ms' : nf(t / 1000, 1) + ' s'}</b></div>`;
    }).join('') + '<p class="muted">Bars are log scale. Bandwidth is an assumed figure, not a measurement.</p>';
  }
  seg('ex-n', [[1e4, '10K'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M']].map(([v, l]) => ({ v, l })), ex.n, v => { ex.n = v; renderExact(); });
  seg('ex-d', [128, 768, 1536].map(v => ({ v, l: String(v) })), ex.d, v => { ex.d = v; renderExact(); });
  seg('ex-bw', [[50, '50 GB/s'], [300, '300 GB/s'], [2000, '2,000 GB/s']].map(([v, l]) => ({ v, l })), ex.bw, v => { ex.bw = v; renderExact(); });

  /* 02 · Metrics */
  const mt = { metric: 'cos', norm: 'unit' };
  const pol = (r, deg) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
  const MQ = pol(2.8, 21), MC = [pol(3, 8), pol(1.4, 32), pol(2.2, 46), pol(1, 64), pol(2.9, 82), pol(2, -16), pol(1.2, -36)];
  function renderMetrics() {
    const c = col(), norm = v => Math.hypot(v[0], v[1]);
    const q = mt.norm === 'unit' ? MQ.map(x => x / norm(MQ)) : MQ;
    const cs = MC.map(v => mt.norm === 'unit' ? v.map(x => x / norm(v)) : v);
    const order = m => cs.map((v, i) => [m === 'l2' ? -((v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2) : m === 'cos' ? (v[0] * q[0] + v[1] * q[1]) / (norm(v) * norm(q)) : v[0] * q[0] + v[1] * q[1], i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    const ord = order(mt.metric), s = $('mt-svg');
    s.innerHTML = '';
    const sc = mt.norm === 'unit' ? 130 : 66, ox = 34, oy = mt.norm === 'unit' ? 196 : 226;
    const X = v => ox + v[0] * sc, Y = v => oy - v[1] * sc;
    svg('line', { x1: ox, y1: oy, x2: 392, y2: oy, stroke: c.line }, s);
    svg('line', { x1: ox, y1: 8, x2: ox, y2: 292, stroke: c.line }, s);
    cs.forEach((v, i) => {
      const rank = ord.indexOf(i), n = norm(v);
      svg('line', { x1: X([0, 0]), y1: Y([0, 0]), x2: X(v), y2: Y(v), stroke: rank === 0 ? c.good : c.muted, 'stroke-width': rank === 0 ? 2.4 : 1.2 }, s);
      svg('circle', { cx: X(v), cy: Y(v), r: rank === 0 ? 6 : 4, fill: rank === 0 ? c.good : c.muted }, s);
      svg('text', { x: X(v) + 13 * v[0] / n, y: Y(v) - 13 * v[1] / n + 4, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12 }, s, String.fromCharCode(65 + i));
    });
    svg('line', { x1: X([0, 0]), y1: Y([0, 0]), x2: X(q), y2: Y(q), stroke: c.acc, 'stroke-width': 2.6 }, s);
    svg('circle', { cx: X(q), cy: Y(q), r: 6, fill: c.acc }, s);
    svg('text', { x: X(q) + 11, y: Y(q) + 4, fill: c.acc, 'font-size': 12, 'font-weight': 700 }, s, 'query');
    const label = {
      l2: v => 'distance² ' + nf((v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2, 2),
      cos: v => 'cos ' + nf((v[0] * q[0] + v[1] * q[1]) / (norm(v) * norm(q)), 3),
      ip: v => 'q·v ' + nf(v[0] * q[0] + v[1] * q[1], 2)
    }[mt.metric];
    $('mt-rank').innerHTML = ord.map((i, r) => `<div class="${r === 0 ? 'top' : ''}"><b>${r + 1}</b><span>${String.fromCharCode(65 + i)}</span><span>${label(cs[i])}</span></div>`).join('');
    const same = ['l2', 'cos', 'ip'].map(order), agree = same.every(o => o.join() === same[0].join());
    $('mt-note').innerHTML = (mt.norm === 'unit' ? 'After normalizing, ‖a−b‖² = 2 − 2·cos(a,b) and q·v = cos(q,v). ' : 'Raw vectors have different lengths, so the metrics can disagree. ') + 'All three ' + (agree ? '<b>agree</b>' : '<b>disagree</b>') + ' here; top hit L2 / cosine / inner product: ' + same.map(o => String.fromCharCode(65 + o[0])).join(' / ') + '.';
  }
  seg('mt-metric', [{ v: 'l2', l: 'L2 distance' }, { v: 'cos', l: 'Cosine' }, { v: 'ip', l: 'Inner product' }], mt.metric, v => { mt.metric = v; renderMetrics(); });
  seg('mt-norm', [{ v: 'raw', l: 'Raw lengths' }, { v: 'unit', l: 'Normalized to length 1' }], mt.norm, v => { mt.norm = v; renderMetrics(); });

  /* 03 · Interactive navigator (240 x 2D) */
  const nv = { method: 'hnsw', q: 0, k: 10, M: 16, efc: 100, ef: 40, nlist: 32, nprobe: 4, query: new Float32Array(navDs.Q[0]), step: Infinity };
  const bounds = (() => {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (let i = 0; i < navDs.N; i++) {
      a = Math.min(a, navDs.X[i * 2]); b = Math.max(b, navDs.X[i * 2]);
      c = Math.min(c, navDs.X[i * 2 + 1]); d = Math.max(d, navDs.X[i * 2 + 1]);
    }
    return { a: a - .6, b: b + .6, c: c - .6, d: d + .6 };
  })();
  const map2 = (cv, pad) => {
    const s = Math.min((cv.width - 2 * pad) / (bounds.b - bounds.a), (cv.height - 2 * pad) / (bounds.d - bounds.c));
    const ox = (cv.width - s * (bounds.b - bounds.a)) / 2, oy = (cv.height - s * (bounds.d - bounds.c)) / 2;
    const toPx = (x, y) => [ox + (x - bounds.a) * s, oy + (bounds.d - y) * s];
    toPx.inv = (px, py) => [bounds.a + (px - ox) / s, bounds.d - (py - oy) / s];
    return toPx;
  };
  const navTruth = (q, k) => E.exact(navDs, q, k).ids;
  function navRun(method, q, k) {
    if (method === 'exact') return { ids: E.exact(navDs, q, k).ids, dist: navDs.N, all: true };
    if (method === 'hnsw') return E.searchHNSW(getNavH(nv.M, nv.efc), navDs, q, k, nv.ef);
    const ivf = getNavIVF(nv.nlist), r = E.searchIVF(ivf, navDs, q, k, nv.nprobe), vis = [];
    r.probed.forEach(c => ivf.lists[c].forEach(i => vis.push(i)));
    r.visited = vis;
    return r;
  }
  function renderNav() {
    const c = col(), cv = $('nv-cv'), g = cv.getContext('2d'), map = map2(cv, 26);
    const res = navRun(nv.method, nv.query, nv.k), truth = navTruth(nv.query, nv.k);
    const missed = new Set(truth.filter(i => !res.ids.includes(i)));
    const ordered = res.visited || [];
    const shown = Number.isFinite(nv.step) ? ordered.slice(0, nv.step) : ordered;
    const vis = res.all ? new Set([...Array(navDs.N).keys()]) : new Set(shown);
    document.querySelectorAll('#hnsw .ctl-row[data-for]').forEach(r => { r.hidden = r.dataset.for !== (nv.method === 'exact' ? '' : nv.method); });
    const stepBtn = $('nv-step'), playBtn = $('nv-play');
    stepBtn.disabled = nv.method === 'exact';
    playBtn.disabled = nv.method === 'exact';
    stepBtn.textContent = nv.method === 'ivf' ? 'Step probed cells' : 'Step queue';
    g.clearRect(0, 0, cv.width, cv.height);
    for (let i = 0; i < navDs.N; i++) {
      const [x, y] = map(navDs.X[i * 2], navDs.X[i * 2 + 1]);
      g.fillStyle = missed.has(i) ? c.bad : vis.has(i) ? c.warn : c.muted;
      g.globalAlpha = missed.has(i) ? .95 : vis.has(i) ? .75 : .28;
      g.beginPath(); g.arc(x, y, missed.has(i) ? 4.8 : vis.has(i) ? 3.8 : 2.8, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    if (nv.method === 'ivf') {
      const ivf = getNavIVF(nv.nlist);
      for (let ci = 0; ci < ivf.nlist; ci++) {
        const [x, y] = map(ivf.cent[ci * 2], ivf.cent[ci * 2 + 1]);
        g.strokeStyle = res.probed.includes(ci) ? c.warn : c.line;
        g.lineWidth = res.probed.includes(ci) ? 2 : 1.2;
        g.strokeRect(x - 6, y - 6, 12, 12);
      }
    }
    if (nv.method === 'hnsw' && res.path) {
      g.strokeStyle = c.dense; g.lineWidth = 2; g.beginPath();
      res.path.forEach((id, i) => { const [x, y] = map(navDs.X[id * 2], navDs.X[id * 2 + 1]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    }
    truth.forEach(i => {
      const [x, y] = map(navDs.X[i * 2], navDs.X[i * 2 + 1]);
      g.strokeStyle = missed.has(i) ? c.bad : c.good; g.lineWidth = 2.4;
      g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke();
    });
    res.ids.forEach(i => {
      const [x, y] = map(navDs.X[i * 2], navDs.X[i * 2 + 1]);
      g.fillStyle = c.acc; g.beginPath(); g.arc(x, y, 4.6, 0, 7); g.fill();
    });
    const [qx, qy] = map(nv.query[0], nv.query[1]);
    g.strokeStyle = c.surf; g.lineWidth = 6; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();
    g.strokeStyle = c.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();
    $('nv-legend').innerHTML = [[c.muted, 'Not touched'], [c.warn, 'Visited / queue'], [c.good, 'True top K'], [c.bad, 'Missed true neighbour'], [c.acc, 'Returned'], [c.ink, 'Query ×']].map(([k, t]) => `<span style="--c:${k}"><i></i>${t}</span>`).join('');
    let mean = 0;
    for (let i = 0; i < navDs.Q.length; i++) {
      const r = navRun(nv.method, navDs.Q[i], nv.k);
      mean += E.recall(r.ids, navTruth(navDs.Q[i], nv.k));
    }
    mean /= navDs.Q.length;
    stats('nv-stats', [
      { l: `Recall@${nv.k}, this query`, v: pct(E.recall(res.ids, truth)) },
      { l: `Recall mean of ${navDs.Q.length}`, v: pct(mean) },
      { l: 'Distances, this query', v: nf(res.dist) },
      { l: 'Work vs exact scan', v: pct(res.dist / navDs.N) }
    ]);
    $('nv-note').textContent = nv.method === 'hnsw'
      ? `Step ${Math.min(shown.length, ordered.length)} / ${ordered.length} visited nodes. Rose rings are exact neighbours not returned.`
      : nv.method === 'ivf'
        ? `${nv.nlist} cells; step ${Math.min(shown.length, ordered.length)} / ${nf(res.scanned)} scanned vectors across ${nv.nprobe} probed cells.`
        : `Exact scan: ${navDs.N} distances, recall 100% by definition.`;
    $('nv-queue').textContent = nv.method === 'hnsw'
      ? 'Priority queue: ' + (shown.length ? shown.slice(-6).map(i => '#' + (i + 1)).join(' → ') : 'empty') + (shown.length < ordered.length ? ' | next #' + (ordered[shown.length] + 1) : ' | exhausted')
      : nv.method === 'ivf'
        ? `Probed cells: ${shown.length} / ${ordered.length} nodes across ${res.probed.length} cells` + (shown.length < ordered.length ? ` | next #${ordered[shown.length] + 1}` : ' | complete')
        : `Exact scan: all ${navDs.N} nodes scored`;
  }
  seg('nv-method', [{ v: 'exact', l: 'Exact scan' }, { v: 'hnsw', l: 'HNSW' }, { v: 'ivf', l: 'IVF' }], nv.method, v => { nv.method = v; nv.step = Infinity; renderNav(); });
  seg('nv-q', [0, 1, 2, 3, 4, 5].map(v => ({ v, l: '#' + (v + 1) })), 0, v => { nv.q = v; nv.query = new Float32Array(navDs.Q[v]); nv.step = Infinity; renderNav(); });
  seg('nv-k', [5, 10].map(v => ({ v, l: String(v) })), nv.k, v => { nv.k = v; renderNav(); });
  seg('nv-m', [8, 16, 32].map(v => ({ v, l: String(v) })), nv.M, v => { nv.M = v; renderNav(); });
  seg('nv-efc', [40, 100, 200].map(v => ({ v, l: String(v) })), nv.efc, v => { nv.efc = v; renderNav(); });
  seg('nv-ef', [10, 20, 40, 80, 160].map(v => ({ v, l: String(v) })), nv.ef, v => { nv.ef = v; renderNav(); });
  seg('nv-nlist', [16, 32, 64].map(v => ({ v, l: String(v) })), nv.nlist, v => { nv.nlist = v; renderNav(); });
  seg('nv-nprobe', [1, 2, 4, 8].map(v => ({ v, l: String(v) })), nv.nprobe, v => { nv.nprobe = v; renderNav(); });
  $('nv-cv').tabIndex = 0;
  $('nv-cv').addEventListener('pointerdown', e => {
    $('nv-cv').setPointerCapture(e.pointerId);
    const cv = $('nv-cv'), r = cv.getBoundingClientRect(), map = map2(cv, 26);
    const [wx, wy] = map.inv((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height);
    nv.query[0] = wx; nv.query[1] = wy;
    nv.step = nv.method === 'exact' ? Infinity : 0;
    renderNav();
  });
  $('nv-cv').addEventListener('pointermove', e => { if (e.buttons) $('nv-cv').dispatchEvent(new PointerEvent('pointerdown', e)); });
  $('nv-cv').addEventListener('keydown', e => {
    const step = e.shiftKey ? .8 : .25;
    if (e.key === 'ArrowLeft') nv.query[0] -= step;
    else if (e.key === 'ArrowRight') nv.query[0] += step;
    else if (e.key === 'ArrowUp') nv.query[1] += step;
    else if (e.key === 'ArrowDown') nv.query[1] -= step;
    else if (e.key === 'Home') { nv.query = new Float32Array(navDs.Q[0]); nv.q = 0; segments['nv-q'].value = 0; syncLabSegments(2); }
    else return;
    e.preventDefault();
    nv.step = nv.method === 'exact' ? Infinity : 0;
    renderNav();
  });
  $('nv-step').onclick = () => {
    if (nv.method === 'exact') return;
    const r = navRun(nv.method, nv.query, nv.k), len = (r.visited || []).length;
    if (!len) return;
    const inc = Math.max(1, Math.ceil(len / 8));
    nv.step = Number.isFinite(nv.step) ? Math.min(len, nv.step + inc) : inc;
    renderNav();
  };
  $('nv-play').onclick = () => { nv.step = Infinity; renderNav(); };

  /* 04 · IVF with Voronoi cell shading, boundaries, and centroids */
  const iv = { nlist: 32, nprobe: 4 };
  function getVoronoiGrid(nlist, cv, map, step) {
    const key = `${nlist}_${cv.width}_${cv.height}_${step}`;
    if (ivVorCache[key]) return ivVorCache[key];
    const ivf = getNavIVF(nlist), cols = Math.ceil(cv.width / step), rows = Math.ceil(cv.height / step);
    const grid = new Int16Array(cols * rows);
    for (let gy = 0; gy < rows; gy++) {
      const py = gy * step + step * 0.5;
      for (let gx = 0; gx < cols; gx++) {
        const [wx, wy] = map.inv(gx * step + step * 0.5, py);
        let best = 0, bestD = Infinity;
        for (let ci = 0; ci < ivf.nlist; ci++) {
          const dx = wx - ivf.cent[ci * 2], dy = wy - ivf.cent[ci * 2 + 1], d2 = dx * dx + dy * dy;
          if (d2 < bestD) { bestD = d2; best = ci; }
        }
        grid[gy * cols + gx] = best;
      }
    }
    ivVorCache[key] = { cols, rows, step, grid };
    return ivVorCache[key];
  }
  function renderIVF() {
    const c = col(), cv = $('iv-cv'), g = cv.getContext('2d'), map = map2(cv, 24);
    const ivf = getNavIVF(iv.nlist), probe = E.searchIVF(ivf, navDs, navDs.Q[0], K0, iv.nprobe).probed;
    const probedSet = new Set(probe);
    const { cols, rows, step, grid } = getVoronoiGrid(iv.nlist, cv, map, 4);
    g.clearRect(0, 0, cv.width, cv.height);

    /* Subtle tint per Voronoi cell, stronger for probed cells. */
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const cell = grid[gy * cols + gx], on = probedSet.has(cell);
        g.fillStyle = `hsl(${(cell * 137) % 360} 62% ${on ? 52 : 56}%)`;
        g.globalAlpha = on ? .15 : .035;
        g.fillRect(gx * step, gy * step, step, step);
      }
    }
    /* Voronoi cell boundaries between differing adjacent grid samples. */
    g.globalAlpha = 1;
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const a = grid[gy * cols + gx];
        if (gx + 1 < cols) {
          const b = grid[gy * cols + gx + 1];
          if (a !== b) {
            const hot = probedSet.has(a) || probedSet.has(b);
            g.fillStyle = hot ? c.warn : c.line;
            g.globalAlpha = hot ? .75 : .65;
            g.fillRect((gx + 1) * step - 0.75, gy * step, hot ? 2 : 1.2, step);
          }
        }
        if (gy + 1 < rows) {
          const b = grid[(gy + 1) * cols + gx];
          if (a !== b) {
            const hot = probedSet.has(a) || probedSet.has(b);
            g.fillStyle = hot ? c.warn : c.line;
            g.globalAlpha = hot ? .75 : .65;
            g.fillRect(gx * step, (gy + 1) * step - 0.75, step, hot ? 2 : 1.2);
          }
        }
      }
    }
    /* Data points. */
    for (let i = 0; i < navDs.N; i++) {
      const [x, y] = map(navDs.X[i * 2], navDs.X[i * 2 + 1]), cell = ivf.asg[i], on = probedSet.has(cell);
      g.fillStyle = `hsl(${(cell * 137) % 360} 65% ${on ? 48 : 58}%)`;
      g.globalAlpha = on ? .95 : .28;
      g.beginPath(); g.arc(x, y, on ? 4 : 2.8, 0, 7); g.fill();
    }
    /* Centroid markers for all Voronoi cells. */
    g.globalAlpha = 1;
    for (let ci = 0; ci < ivf.nlist; ci++) {
      const [cx, cy] = map(ivf.cent[ci * 2], ivf.cent[ci * 2 + 1]), on = probedSet.has(ci);
      g.save();
      g.translate(cx, cy);
      g.rotate(Math.PI / 4);
      const sz = on ? 6 : 4;
      g.fillStyle = on ? `hsl(${(ci * 137) % 360} 70% 45%)` : c.bg;
      g.strokeStyle = on ? c.ink : c.muted;
      g.lineWidth = on ? 2 : 1.4;
      g.fillRect(-sz, -sz, sz * 2, sz * 2);
      g.strokeRect(-sz, -sz, sz * 2, sz * 2);
      g.restore();
    }
    /* Query marker with halo. */
    const [qx, qy] = map(navDs.Q[0][0], navDs.Q[0][1]);
    g.strokeStyle = c.bg; g.lineWidth = 6; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();
    g.strokeStyle = c.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(qx - 9, qy - 9); g.lineTo(qx + 9, qy + 9); g.moveTo(qx + 9, qy - 9); g.lineTo(qx - 9, qy + 9); g.stroke();

    $('iv-legend').innerHTML = [
      [c.warn, 'Probed cell boundary'],
      [c.line, 'Cell boundary'],
      [c.ink, '◆ Probed centroid / Query ×'],
      [c.acc, 'Chart: Recall@10'],
      [c.warn, 'Chart: Work vs exact']
    ].map(([k, t]) => `<span style="--c:${k}"><i></i>${t}</span>`).join('');

    const pts = [1, 2, 4, 8, 16, 32].filter(n => n <= iv.nlist).map(np => {
      let r = 0, w = 0;
      for (let i = 0; i < navDs.Q.length; i++) {
        const z = E.searchIVF(ivf, navDs, navDs.Q[i], K0, np);
        r += E.recall(z.ids, navTruth(navDs.Q[i], K0));
        w += z.dist;
      }
      return { np, rec: r / navDs.Q.length, work: w / navDs.Q.length / navDs.N };
    });
    const s = $('iv-chart');
    s.innerHTML = '';
    const L = 44, R = 14, T = 16, B = 52, W = 400, H = 228;
    const yMax = Math.max(1.06, ...pts.map(p => p.work)) * 1.04;
    const X = i => L + i * (W - L - R) / Math.max(1, pts.length - 1);
    const Y = v => H - B - (v / yMax) * (H - B - T);
    [0, .5, 1].forEach(v => {
      svg('line', { x1: L, y1: Y(v), x2: W - R, y2: Y(v), stroke: c.line }, s);
      svg('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', fill: c.muted, 'font-size': 11 }, s, pct(v));
    });
    pts.forEach((p, i) => svg('text', { x: X(i), y: H - B + 22, 'text-anchor': 'middle', fill: c.muted, 'font-size': 11 }, s, String(p.np)));
    svg('text', { x: (L + W - R) / 2, y: H - 6, 'text-anchor': 'middle', fill: c.muted, 'font-size': 11 }, s, 'nprobe');
    [['rec', c.acc], ['work', c.warn]].forEach(([key, color]) => {
      svg('polyline', { points: pts.map((p, i) => `${X(i)},${Y(p[key])}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.4 }, s);
      pts.forEach((p, i) => svg('circle', { cx: X(i), cy: Y(p[key]), r: p.np === iv.nprobe ? 5.5 : 3, fill: color }, s));
    });
    const cur = pts.find(p => p.np === iv.nprobe) || pts[0];
    stats('iv-stats', [
      { l: 'Recall@10 mean', v: pct(cur.rec) },
      { l: 'Work vs exact', v: pct(cur.work) },
      { l: 'Cells probed / total', v: iv.nprobe + ' / ' + iv.nlist },
      { l: 'Share of cells', v: pct(iv.nprobe / iv.nlist) }
    ]);
  }
  seg('iv-nlist', [16, 32, 64].map(v => ({ v, l: String(v) })), iv.nlist, v => { iv.nlist = v; renderIVF(); });
  seg('iv-nprobe', [1, 2, 4, 8, 16].map(v => ({ v, l: String(v) })), iv.nprobe, v => { iv.nprobe = v; renderIVF(); });

  /* 05 · Product quantization (256 x 8D) */
  const pq = { m: 4, b: 8, v: 0, q: new Float32Array(pqDs.Q[0].map(v => Number(v.toFixed(2)))) };
  function syncPqEditor() {
    [...$('pq-editor').querySelectorAll('label')].forEach((label, i) => {
      const val = Number(pq.q[i]).toFixed(2);
      label.querySelector('input').value = val;
      label.querySelector('output').value = val;
      label.querySelector('output').textContent = val;
    });
  }
  function renderPQ() {
    const c = col(), P = getPqLab(pq.m, pq.b), T = E.adcTable(P, pq.q), vi = [3, 77, 141, 220][pq.v], s = $('pq-heat');
    s.innerHTML = '';
    const L = 44, R = 10, W = 400, gap = 4, topPad = 14, botPad = 14;
    const rowH = pq.m <= 4 ? 24 : 19;
    const H = Math.ceil(topPad + pq.m * rowH + (pq.m - 1) * gap + botPad);
    s.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const cw = (W - L - R) / P.k;
    for (let j = 0; j < pq.m; j++) {
      let mx = 0;
      for (let k = 0; k < P.k; k++) mx = Math.max(mx, T[j * P.k + k]);
      mx = mx || 1;
      const y = topPad + j * (rowH + gap);
      svg('text', { x: L - 6, y: y + rowH * .7, 'text-anchor': 'end', fill: c.muted, 'font-size': 11 }, s, 'j=' + (j + 1));
      for (let k = 0; k < P.k; k++) {
        svg('rect', { x: L + k * cw, y, width: Math.max(cw - 1, .8), height: rowH, fill: c.acc, 'fill-opacity': .12 + .88 * (1 - T[j * P.k + k] / mx) }, s);
      }
      const code = P.codes[vi * pq.m + j];
      svg('rect', { x: Math.max(L - 1, Math.min(W - R - Math.max(cw, 3) - 1, L + code * cw - 1)), y: y - 2, width: Math.max(cw, 3) + 2, height: rowH + 4, fill: 'none', stroke: c.bad, 'stroke-width': 2 }, s);
    }
    let sum = 0;
    const rows = [];
    for (let j = 0; j < pq.m; j++) {
      const code = P.codes[vi * pq.m + j], t = T[j * P.k + code];
      sum += t;
      const qSub = Array.from({ length: P.dsub }, (_, k) => nf(pq.q[j * P.dsub + k], 2)).join(', ');
      rows.push(`<tr><td>${j + 1}</td><td>${qSub}</td><td>${code}</td><td>${nf(t, 3)}</td></tr>`);
    }
    const tru = E.dist2(pqDs.X, pqDs.d, vi, pq.q);
    $('pq-tbl').innerHTML = `<thead><tr><th>Sub-vector</th><th>Editable q<sub>j</sub> (${P.dsub}D)</th><th>Codebook id</th><th>LUT entry</th></tr></thead><tbody>${rows.join('')}<tr class="tot"><td colspan="3">Approximate d̂²</td><td>${nf(sum, 3)}</td></tr><tr><td colspan="3">True d²</td><td>${nf(tru, 3)}</td></tr></tbody>`;

    const packed = pq.m * pq.b / 8, raw = pqDs.d * 4, codebook = P.k * pqDs.d * 4 / pqDs.N, ids = 8, edges = 0;
    const totalPQ = packed + ids + codebook + edges;
    const maxB = Math.max(raw, totalPQ);
    const segs = [
      { cls: 'packed', label: `Packed code ${packed} B`, bytes: packed },
      { cls: 'ids', label: `IDs ${ids} B`, bytes: ids },
      { cls: 'overhead', label: `Codebook ${nf(codebook, 1)} B/vec`, bytes: codebook },
      { cls: 'edges', label: `Graph edges ${edges} B`, bytes: edges }
    ];
    const barSegs = segs.filter(x => x.bytes > 0).map(x => `<i class="${x.cls}" style="width:${(x.bytes / maxB * 100).toFixed(2)}%" title="${x.label}"></i>`).join('');
    const legendHtml = `<span class="memory-legend"><span><b class="raw"></b>Raw FP32 ${raw} B</span>${segs.map(x => `<span><b class="${x.cls}"></b>${x.label}</span>`).join('')}</span>`;
    $('pq-memory').innerHTML = `<div class="memory-row"><span class="memory-row-label">Raw FP32 vector (${raw} B/vector)</span><div class="memorybar"><i class="raw" style="width:${(raw / maxB * 100).toFixed(2)}%" title="Raw FP32 ${raw} B"></i></div></div><div class="memory-row"><span class="memory-row-label">PQ-only footprint (${nf(totalPQ, 1)} B/vector at N = ${nf(pqDs.N)})</span><div class="memorybar">${barSegs}</div></div>${legendHtml}`;

    const caveat = $('pq-note');
    if (P.k >= pqDs.N) {
      caveat.hidden = false;
      caveat.textContent = `Toy-scale caveat: with b = ${pq.b} (k = ${P.k} codewords) and only N = ${pqDs.N} vectors, every vector gets its own codeword — so d̂² equals d², Recall@10 hits 100%, and codebook overhead (${nf(codebook, 1)} B/vector) equals raw FP32 (${raw} B). Try b = 4 or b = 6 to see real compression error; at 1M+ vectors the 256-codeword table amortises to < 0.01 B/vector.`;
    } else {
      caveat.hidden = true;
      caveat.textContent = '';
    }

    let r = 0;
    for (let i = 0; i < pqDs.Q.length; i++) r += E.recall(E.searchPQ(P, pqDs, pqDs.Q[i], K0).ids, E.exact(pqDs, pqDs.Q[i], K0).ids);
    stats('pq-stats', [
      { l: 'Bytes raw → packed code', v: raw + ' → ' + packed },
      { l: 'Codebook overhead (N=' + pqDs.N + ')', v: nf(codebook, 1) + ' B/vec' },
      { l: 'IDs + graph edges', v: ids + ' B + ' + edges + ' B' },
      { l: 'Compression (code only)', v: nf(raw / packed, 1) + '×' },
      { l: 'PQ-only Recall@10', v: pct(r / pqDs.Q.length) }
    ]);
  }
  seg('pq-m', [2, 4, 8].map(v => ({ v, l: String(v) })), pq.m, v => { pq.m = v; renderPQ(); });
  seg('pq-b', [4, 6, 8].map(v => ({ v, l: String(v) })), pq.b, v => { pq.b = v; renderPQ(); });
  seg('pq-v', [0, 1, 2, 3].map(v => ({ v, l: '#' + [4, 78, 142, 221][v] })), pq.v, v => { pq.v = v; renderPQ(); });
  [...Array(8).keys()].forEach(j => {
    const label = document.createElement('label');
    const val = Number(pq.q[j]).toFixed(2);
    label.innerHTML = `<span>q${j + 1} <output>${val}</output></span>`;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '-6';
    input.max = '6';
    input.step = '0.01';
    input.value = val;
    input.setAttribute('aria-label', 'Editable query dimension ' + (j + 1));
    input.oninput = () => {
      pq.q[j] = Number(input.value);
      const out = label.querySelector('output');
      out.value = Number(input.value).toFixed(2);
      out.textContent = Number(input.value).toFixed(2);
      renderPQ();
    };
    label.appendChild(input);
    $('pq-editor').appendChild(label);
  });

  /* 06 · Residual IVF-PQ + exact rerank (1,500 x 16D) */
  const ip = { np: 4, r: 40 };
  const residualPQ = E.trainResidualPQ(getIVF(32), ds, 8, 8);
  function renderIVFPQ() {
    const ivf = getIVF(32), P = residualPQ;
    let rec = 0, rec0 = 0, ops = 0, sc = 0, rr = 0;
    for (let i = 0; i < NQ; i++) {
      const a = E.searchIVFPQResidual(ivf, P, ds, ds.Q[i], K0, ip.np, ip.r);
      const n0 = E.searchIVFPQResidual(ivf, P, ds, ds.Q[i], K0, ip.np, 0);
      rec += E.recall(a.ids, truthK(i, K0));
      rec0 += E.recall(n0.ids, truthK(i, K0));
      ops += a.ops; sc += a.scanned; rr += a.rer;
    }
    rec /= NQ; rec0 /= NQ; ops /= NQ; sc /= NQ; rr /= NQ;
    $('ip-flow').innerHTML = `<div><b>32</b><span>centroid distances</span></div><div class="arrow">→</div><div><b>${nf(sc)}</b><span>residual codes scored with ADC</span></div><div class="arrow">→</div><div><b>${ip.r || 'none'}</b><span>best residual candidates kept</span></div><div class="arrow">→</div><div><b>${nf(rr)}</b><span>exact FP32 rerank</span></div><div class="arrow">→</div><div><b>${K0}</b><span>returned</span></div>`;
    stats('ip-stats', [
      { l: 'Recall@10, residual codes', v: pct(rec0) },
      { l: 'Recall@10, with rerank', v: pct(rec) },
      { l: 'Work vs exact', v: pct(ops / (N * D)) },
      { l: 'RAM per vector: code + id', v: '16 B' },
      { l: 'Full vector for rerank', v: ip.r ? '+64 B' : 'not needed' }
    ]);
    $('ip-note').textContent = 'Residual IVF-PQ: each list stores PQ codes for x − centroid(list); the query is shifted by the same centroid before ADC scoring, then retained candidates are reranked with exact FP32 distances.';
  }
  seg('ip-np', [1, 2, 4, 8, 16].map(v => ({ v, l: String(v) })), ip.np, v => { ip.np = v; renderIVFPQ(); });
  seg('ip-r', [[0, 'none'], [10, '10'], [40, '40'], [160, '160']].map(([v, l]) => ({ v, l })), ip.r, v => { ip.r = v; renderIVFPQ(); });

  /* 07 · ScaNN anisotropic residual decomposition */
  const sc = { eta: 4, seed: 12 };
  function scModel() {
    const r = E.rng(900 + sc.seed), cbk = [];
    for (let i = 0; i < SC_CODEWORDS; i++) cbk.push([SX[0] + E.gauss(r) * .6, SX[1] + E.gauss(r) * .6]);
    const xn = Math.hypot(...SX), u = [SX[0] / xn, SX[1] / xn];
    const res = cbk.map(cw => {
      const rv = [SX[0] - cw[0], SX[1] - cw[1]], par = rv[0] * u[0] + rv[1] * u[1], perp = rv[0] * -u[1] + rv[1] * u[0];
      return { cw, rv, par, perp };
    });
    return { cbk, u, res };
  }
  function renderScann() {
    const c = col(), M = scModel();
    const pick = eta => M.res.reduce((b, r) => eta * r.par ** 2 + r.perp ** 2 < eta * b.par ** 2 + b.perp ** 2 ? r : b);
    const iso = pick(1), an = pick(sc.eta), s = $('sc-svg');
    s.innerHTML = '';
    const W = 400, H = 300, PAD = 22, u = M.u;
    const extPts = [
      SX,
      ...M.cbk,
      [SX[0] - iso.par * u[0], SX[1] - iso.par * u[1]],
      [SX[0] - an.par * u[0], SX[1] - an.par * u[1]]
    ];
    const xs = extPts.map(p => p[0]), ys = extPts.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const S = Math.min((W - 2 * PAD) / Math.max(maxX - minX, 1e-6), (H - 2 * PAD) / Math.max(maxY - minY, 1e-6));
    const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
    const X = v => W / 2 + (v[0] - mx) * S, Y = v => H / 2 - (v[1] - my) * S;
    const ox = X(SX), oy = Y(SX), ux = u[0], uy = -u[1];
    let t0 = -Infinity, t1 = Infinity;
    if (ux !== 0) { const a = (4 - ox) / ux, b = (W - 4 - ox) / ux; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    if (uy !== 0) { const a = (4 - oy) / uy, b = (H - 4 - oy) / uy; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
    svg('line', { x1: ox + t0 * ux, y1: oy + t0 * uy, x2: ox + t1 * ux, y2: oy + t1 * uy, stroke: c.line, 'stroke-dasharray': '5 4' }, s);
    M.cbk.forEach(w => svg('circle', { cx: X(w), cy: Y(w), r: 4, fill: c.muted, 'fill-opacity': .55 }, s));
    [[iso, c.sparse], [an, c.acc]].forEach(([r, color]) => {
      svg('line', { x1: X(SX), y1: Y(SX), x2: X(r.cw), y2: Y(r.cw), stroke: color, 'stroke-width': 2.4 }, s);
      const par = [SX[0] - r.par * u[0], SX[1] - r.par * u[1]];
      svg('line', { x1: X(SX), y1: Y(SX), x2: X(par), y2: Y(par), stroke: color, 'stroke-width': 5, 'stroke-opacity': .55 }, s);
      svg('line', { x1: X(par), y1: Y(par), x2: X(r.cw), y2: Y(r.cw), stroke: color, 'stroke-width': 2, 'stroke-dasharray': '3 2' }, s);
      svg('circle', { cx: X(r.cw), cy: Y(r.cw), r: 7, fill: 'none', stroke: color, 'stroke-width': 2.6 }, s);
    });
    svg('circle', { cx: X(SX), cy: Y(SX), r: 7, fill: c.ink }, s);
    $('sc-legend').innerHTML = [[c.ink, 'Data point x'], [c.muted, 'Codewords'], [c.sparse, 'Isotropic choice'], [c.acc, 'Anisotropic choice']].map(([k, t]) => `<span style="--c:${k}"><i></i>${t}</span>`).join('') + '<span>Thick = parallel error; dashed = orthogonal error</span>';
    stats('sc-stats', [
      { l: 'Isotropic |r∥| / |r⊥|', v: nf(Math.abs(iso.par), 2) + ' / ' + nf(Math.abs(iso.perp), 2) },
      { l: `η = ${sc.eta} |r∥| / |r⊥|`, v: nf(Math.abs(an.par), 2) + ' / ' + nf(Math.abs(an.perp), 2) },
      { l: 'Chosen codeword changed?', v: iso === an ? 'No' : 'Yes' }
    ]);
    $('sc-note').textContent = 'The thick segment is the parallel residual and the dashed segment is orthogonal. Anisotropic loss weights the parallel component because it changes inner-product scores most.';
  }
  seg('sc-eta', [1, 2, 4, 8, 16].map(v => ({ v, l: v === 1 ? '1 (isotropic)' : String(v) })), sc.eta, v => { sc.eta = v; renderScann(); });
  seg('sc-new', SC_SEEDS.map((v, i) => ({ v, l: 'ABCDE'[i] })), sc.seed, v => { sc.seed = v; renderScann(); });

  /* 08 · Frontier (1,000 x 32D) */
  const fr = { n: 1e8, d: 768 }; let frData = null;
  function frontier() {
    if (frData) return frData;
    const mean = fn => {
      let r = 0, w = 0;
      for (let i = 0; i < frontierDs.Q.length; i++) {
        const o = fn(i);
        r += E.recall(o.ids, frontierTruth(i, K0));
        w += o.ops;
      }
      return { rec: r / frontierDs.Q.length, work: w / frontierDs.Q.length / (frontierDs.N * frontierDs.d) };
    };
    const out = (name, color, pts) => ({ name, color, pts });
    frData = [
      out('Exact scan', 'ink', [{ rec: 1, work: 1, mem: E.bytesPerVector.exact(frontierDs.d) }]),
      out('HNSW (M 16)', 'dense', [10, 20, 40, 80, 160].map(ef => Object.assign({ mem: E.bytesPerVector.hnsw(frontierDs.d, 16) }, mean(i => E.searchHNSW(frontierH, frontierDs, frontierDs.Q[i], K0, ef))))),
      out('IVF-Flat (32 lists)', 'sparse', [1, 2, 4, 8, 16].map(np => Object.assign({ mem: E.bytesPerVector.ivfflat(frontierDs.d) }, mean(i => E.searchIVF(frontierIVF, frontierDs, frontierDs.Q[i], K0, np))))),
      out('Residual IVF-PQ + rerank 40', 'good', [1, 2, 4, 8, 16].map(np => Object.assign({ mem: E.bytesPerVector.ivfpq(8, 8) }, mean(i => E.searchIVFPQResidual(frontierIVF, frontierPQ, frontierDs, frontierDs.Q[i], K0, np, 40)))))
    ];
    return frData;
  }
  function renderFrontier() {
    const c = col(), data = frontier(), s = $('fr-svg');
    s.innerHTML = '';
    const L = 44, R = 16, T = 16, B = 42, W = 400, H = 260;
    const lx = v => Math.log10(Math.max(v, .02)), x0 = lx(.05), x1 = lx(6);
    const X = v => L + (lx(v) - x0) / (x1 - x0) * (W - L - R);
    const Y = r => H - B - (r - .4) / .7 * (H - B - T);
    [.5, .75, 1].forEach(r => {
      svg('line', { x1: L, y1: Y(r), x2: W - R, y2: Y(r), stroke: c.line }, s);
      svg('text', { x: L - 6, y: Y(r) + 4, 'text-anchor': 'end', fill: c.muted, 'font-size': 11 }, s, pct(r));
    });
    [.1, 1, 5].forEach(v => {
      svg('line', { x1: X(v), y1: T, x2: X(v), y2: H - B, stroke: c.line }, s);
      svg('text', { x: X(v), y: H - B + 16, 'text-anchor': 'middle', fill: c.muted, 'font-size': 11 }, s, pct(v));
    });
    svg('text', { x: (L + W - R) / 2, y: H - 5, 'text-anchor': 'middle', fill: c.muted, 'font-size': 11 }, s, 'Work vs exact scan (log scale)');
    svg('text', { x: L + 4, y: T + 8, fill: c.muted, 'font-size': 11 }, s, 'Recall@10');
    data.forEach(series => {
      const color = c[series.color];
      svg('polyline', { points: series.pts.map(p => `${X(p.work)},${Y(p.rec)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.2 }, s);
      series.pts.forEach(p => svg('circle', { cx: X(p.work), cy: Y(p.rec), r: Math.max(4, Math.min(14, 4 + Math.log2(p.mem / 4))), fill: color, 'fill-opacity': .8 }, s));
    });
    $('fr-legend').innerHTML = data.map(x => `<span style="--c:${c[x.color]}"><i></i>${x.name}</span>`).join('');
    const maxResPqWork = data[3].pts[data[3].pts.length - 1].work;
    const n = fr.n, d = fr.d, m = d / 8, B_ = E.bytesPerVector;
    const gb = b => { const v = b * n / 1e9; return v >= 1000 ? nf(v / 1000, 1) + ' TB' : nf(v, v < 10 ? 2 : 0) + ' GB'; };
    const rows = [
      ['Exact (flat)', B_.exact(d), 'none'],
      ['HNSW, M = 16', B_.hnsw(d, 16), 'efSearch'],
      ['IVF-Flat', B_.ivfflat(d), 'nprobe'],
      [`Residual IVF-PQ, m = ${m}, b = 8`, B_.ivfpq(m, 8), 'nprobe, rerank count'],
      ['Residual IVF-PQ + full vectors for rerank (SSD)', B_.ivfpq(m, 8), 'RAM above; +' + gb(B_.exact(d)) + ' disk']
    ];
    $('fr-tbl').innerHTML = `<caption>Empirical points use the fixed ${nf(frontierDs.N)} × ${frontierDs.d}D fixture (Residual IVF-PQ nprobe=16 hits ${pct(maxResPqWork)} work because building 16 residual ADC tables dominates at toy scale); table projection uses N and d controls.</caption><thead><tr><th>Index</th><th>Bytes/vector</th><th>Total at N = ${nf(n)}</th><th>Recall knob</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${nf(r[1], r[1] % 1 ? 1 : 0)}</td><td>${gb(r[1])}</td><td>${r[2]}</td></tr>`).join('')}</tbody>`;
  }
  seg('fr-n', [[1e6, '1M'], [1e8, '100M'], [1e9, '1B']].map(([v, l]) => ({ v, l })), fr.n, v => { fr.n = v; renderFrontier(); });
  seg('fr-d', [128, 768, 1536].map(v => ({ v, l: String(v) })), fr.d, v => { fr.d = v; renderFrontier(); });

  /* Shared stage chips and scoped Reset per lab */
  const defaults = {
    ex: { ...ex },
    mt: { ...mt },
    nv: { method: 'hnsw', q: 0, k: 10, M: 16, efc: 100, ef: 40, nlist: 32, nprobe: 4 },
    iv: { nlist: 32, nprobe: 4 },
    pq: { m: 4, b: 8, v: 0 },
    ip: { np: 4, r: 40 },
    sc: { eta: 4, seed: 12 },
    fr: { n: 1e8, d: 768 }
  };
  const renders = [renderExact, renderMetrics, renderNav, renderIVF, renderPQ, renderIVFPQ, renderScann, renderFrontier];
  function resetLab(index) {
    if (index === 0) Object.assign(ex, defaults.ex);
    if (index === 1) Object.assign(mt, defaults.mt);
    if (index === 2) { Object.assign(nv, defaults.nv); nv.query = new Float32Array(navDs.Q[0]); nv.step = Infinity; }
    if (index === 3) Object.assign(iv, defaults.iv);
    if (index === 4) { Object.assign(pq, defaults.pq); pq.q = new Float32Array(pqDs.Q[0].map(v => Number(v.toFixed(2)))); syncPqEditor(); }
    if (index === 5) Object.assign(ip, defaults.ip);
    if (index === 6) Object.assign(sc, defaults.sc);
    if (index === 7) Object.assign(fr, defaults.fr);
    (labSegs[index] || []).forEach(id => { segments[id].value = segments[id].init; });
    syncLabSegments(index);
    setStagePill(index, 'Happy Path');
    renders[index]();
  }
  function stage(index, name) {
    setStagePill(index, name);
    if (index === 0) {
      Object.assign(ex, defaults.ex);
      if (name === 'Failure Mode') ex.n = 1e8;
      if (name === 'Edge Case') ex.d = 1536;
      segments['ex-n'].value = ex.n; segments['ex-d'].value = ex.d; segments['ex-bw'].value = ex.bw;
    }
    if (index === 1) {
      if (name === 'Happy Path') { mt.metric = 'cos'; mt.norm = 'unit'; }
      else if (name === 'Failure Mode') { mt.metric = 'ip'; mt.norm = 'raw'; }
      else { mt.metric = 'l2'; mt.norm = 'raw'; }
      segments['mt-metric'].value = mt.metric; segments['mt-norm'].value = mt.norm;
    }
    if (index === 2) {
      if (name === 'Happy Path') {
        Object.assign(nv, defaults.nv);
      } else if (name === 'Failure Mode') {
        Object.assign(nv, defaults.nv, { method: 'hnsw', q: 2, M: 8, ef: 10 });
      } else {
        Object.assign(nv, defaults.nv, { method: 'ivf', q: 2, nlist: 32, nprobe: 1 });
      }
      nv.query = new Float32Array(navDs.Q[nv.q]);
      nv.step = Infinity;
      segments['nv-method'].value = nv.method; segments['nv-q'].value = nv.q; segments['nv-k'].value = nv.k;
      segments['nv-m'].value = nv.M; segments['nv-efc'].value = nv.efc; segments['nv-ef'].value = nv.ef;
      segments['nv-nlist'].value = nv.nlist; segments['nv-nprobe'].value = nv.nprobe;
    }
    if (index === 3) {
      if (name === 'Happy Path') Object.assign(iv, defaults.iv);
      else if (name === 'Failure Mode') { iv.nlist = 32; iv.nprobe = 1; }
      else { iv.nlist = 16; iv.nprobe = 16; }
      segments['iv-nlist'].value = iv.nlist; segments['iv-nprobe'].value = iv.nprobe;
    }
    if (index === 4) {
      if (name === 'Happy Path') {
        Object.assign(pq, defaults.pq);
        pq.q = new Float32Array(pqDs.Q[0].map(v => Number(v.toFixed(2))));
        syncPqEditor();
      } else if (name === 'Failure Mode') { pq.m = 2; pq.b = 4; }
      else { pq.m = 8; pq.b = 8; }
      segments['pq-m'].value = pq.m; segments['pq-b'].value = pq.b; segments['pq-v'].value = pq.v;
    }
    if (index === 5) {
      ip.np = name === 'Failure Mode' ? 1 : name === 'Edge Case' ? 16 : 4;
      ip.r = name === 'Failure Mode' ? 0 : name === 'Edge Case' ? 160 : 40;
      segments['ip-np'].value = ip.np; segments['ip-r'].value = ip.r;
    }
    if (index === 6) {
      sc.eta = name === 'Failure Mode' ? 1 : name === 'Edge Case' ? 16 : 4;
      sc.seed = 12;
      segments['sc-eta'].value = sc.eta; segments['sc-new'].value = sc.seed;
    }
    if (index === 7) {
      if (name === 'Happy Path') { fr.n = 1e8; fr.d = 768; }
      else if (name === 'Failure Mode') { fr.n = 1e9; fr.d = 1536; }
      else { fr.n = 1e6; fr.d = 128; }
      segments['fr-n'].value = fr.n; segments['fr-d'].value = fr.d;
    }
    syncLabSegments(index);
    renders[index]();
  }
  document.querySelectorAll('.lab').forEach((lab, i) => {
    const strip = document.createElement('div');
    strip.className = 'stage-strip';
    strip.innerHTML = '<span>Stage</span><button type="button" aria-pressed="true">Happy Path</button><button type="button" aria-pressed="false">Failure Mode</button><button type="button" aria-pressed="false">Edge Case</button><button type="button" class="reset-lab">Reset</button>';
    strip.querySelectorAll('button:not(.reset-lab)').forEach(b => b.onclick = () => stage(i, b.textContent));
    strip.querySelector('.reset-lab').onclick = () => resetLab(i);
    lab.querySelector('.labhead').appendChild(strip);
  });

  function renderAll() { renderExact(); renderMetrics(); renderNav(); renderIVF(); renderPQ(); renderIVFPQ(); renderScann(); renderFrontier(); }
  renderAll();
  window.addEventListener('learn:theme', renderAll);
  new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
