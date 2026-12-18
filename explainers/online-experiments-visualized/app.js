(() => {
  'use strict';
  const S = window.ExpEngine;
  const $ = id => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';
  const col = () => ({ ink: css('--site-ink'), muted: css('--site-muted'), line: css('--site-line'), acc: css('--site-accent'), good: css('--good'), bad: css('--bad'), warn: css('--warn'), dense: css('--dense'), sparse: css('--sparse') });
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (v, d = 0) => nf(100 * v, d) + '%';
  const compact = n => n >= 1e6 ? nf(n / 1e6, 1) + 'M' : n >= 1e3 ? nf(n / 1e3, n >= 1e5 ? 0 : 1) + 'K' : nf(n);
  const MONO = 'JetBrains Mono, monospace';
  const el = (tag, attrs, parent, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const txt = (svg, x, y, s, fill, extra) => el('text', Object.assign({ x, y, fill, 'font-size': 10.5, 'font-family': MONO }, extra || {}), svg, s);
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
  const bars = (id, rows, maxV) => { $(id).innerHTML = rows.map(r => `<div class="hbar ${r.cls || ''}"><span>${r.l}</span><i style="width:${Math.max(1, 100 * r.v / maxV)}%"></i><b>${r.t}</b></div>`).join(''); };
  const opts = (arr, f) => arr.map(v => ({ v, l: f ? f(v) : String(v) }));

  /* ---------- 02 unit of analysis ---------- */
  const ou = { m: 20, icc: 0.1 }, ouCache = {};
  function renderUnit() {
    const key = ou.m + '_' + ou.icc;
    const r = ouCache[key] || (ouCache[key] = S.clusteredAA(11, 600, 200, ou.m, 0.05, ou.icc));
    const deff = 1 + (ou.m - 1) * ou.icc;
    bars('ou-bars', [
      { l: 'Analyze page views (wrong unit)', v: r.views, t: pc(r.views, 1), cls: r.views > 0.075 ? 'over' : 'ok' },
      { l: 'Analyze users (right unit)', v: r.users, t: pc(r.users, 1), cls: r.users > 0.075 ? 'over' : 'ok' }
    ], 0.6);
    stats('ou-stats', [
      { l: 'Planned false-positive rate', v: '5%' },
      { l: 'Design effect', v: nf(deff, 2) },
      { l: 'Noise understated by', v: '×' + nf(Math.sqrt(deff), 2) },
      { l: 'Effective views per 1,000', v: nf(1000 / deff, 0) }
    ]);
  }
  seg('ou-m', opts([1, 5, 20]), ou.m, v => { ou.m = v; renderUnit(); });
  seg('ou-icc', opts([0, 0.1, 0.5]), ou.icc, v => { ou.icc = v; renderUnit(); });

  /* ---------- 03 assignment ---------- */
  const as = { salt: 'diff' };
  function renderAssign() {
    const NU = 20000, ov = [[0, 0], [0, 0]], b10 = new Array(10).fill(0), saltB = as.salt === 'same' ? 'exp-17' : 'exp-18';
    for (let u = 0; u < NU; u++) { ov[S.bucket(u, 'exp-17', 2)][S.bucket(u, saltB, 2)]++; b10[S.bucket(u, 'exp-17', 10)]++; }
    $('as-table').innerHTML = `<table class="sum"><thead><tr><th>Users</th><th>B control</th><th>B treatment</th></tr></thead><tbody><tr><td>A control</td><td>${nf(ov[0][0])}</td><td>${nf(ov[0][1])}</td></tr><tr><td>A treatment</td><td>${nf(ov[1][0])}</td><td>${nf(ov[1][1])}</td></tr></tbody></table>`;
    bars('as-bars', b10.map((n, i) => ({ l: 'Bucket ' + i, v: n, t: nf(n), cls: 'ok' })), 2400);
    const both = ov[1][1] / NU;
    $('as-note').textContent = `Treatment in both experiments: ${pc(both, 1)} of users (independent salts give about 25%). ` + (as.salt === 'same' ? 'The same salt puts the same users in treatment for both, so the two effects cannot be separated.' : 'Different salts make the assignments independent, so each experiment sees an even mix of the other\u2019s arms.') + ' Ten buckets of the same hash hold 1,850 to 2,152 users each (expected 2,000).';
  }
  seg('as-salt', [{ v: 'same', l: 'The same salt' }, { v: 'diff', l: 'A new salt' }], as.salt, v => { as.salt = v; renderAssign(); });

  /* ---------- 04 effect and noise ---------- */
  const ef = { p0: 0.05, lift: 0.05, n: 2000, seed: 1 };
  function renderEffect() {
    const c = col(), r = S.rng(1000 + ef.seed * 17), pB = ef.p0 * (1 + ef.lift);
    const xa = S.binom(r, ef.n, ef.p0), xb = S.binom(r, ef.n, pB), t = S.twoProp(xa, ef.n, xb, ef.n);
    const svg = $('ef-ci'); svg.innerHTML = '';
    const rng = Math.max(Math.abs(t.lo), Math.abs(t.hi), Math.abs(pB - ef.p0)) * 1.25, X = v => 200 + v / rng * 170;
    el('line', { x1: 30, y1: 60, x2: 370, y2: 60, stroke: c.line }, svg);
    el('line', { x1: X(0), y1: 20, x2: X(0), y2: 90, stroke: c.ink, 'stroke-width': 1.5 }, svg);
    txt(svg, X(0), 106, 'no difference', c.muted, { 'text-anchor': 'middle' });
    el('line', { x1: X(pB - ef.p0), y1: 24, x2: X(pB - ef.p0), y2: 86, stroke: c.good, 'stroke-width': 2, 'stroke-dasharray': '4 3' }, svg);
    txt(svg, X(pB - ef.p0), 14, 'true', c.good, { 'text-anchor': 'middle' });
    const ex0 = t.lo > 0 || t.hi < 0;
    el('line', { x1: X(t.lo), y1: 60, x2: X(t.hi), y2: 60, stroke: ex0 ? c.acc : c.warn, 'stroke-width': 7, 'stroke-linecap': 'round' }, svg);
    el('circle', { cx: X(t.diff), cy: 60, r: 6, fill: c.ink }, svg);
    stats('ef-stats', [
      { l: 'Rate A / rate B', v: pc(t.pa, 2) + ' / ' + pc(t.pb, 2) },
      { l: 'Absolute lift (95% CI)', v: nf(100 * t.diff, 2) + ' pp [' + nf(100 * t.lo, 2) + ', ' + nf(100 * t.hi, 2) + ']' },
      { l: 'Relative lift', v: (t.rel >= 0 ? '+' : '') + pc(t.rel, 1) },
      { l: 'p-value (two-sided z)', v: t.p < 0.001 ? '<0.001' : nf(t.p, 3) }
    ]);
    $('ef-note').textContent = (ex0 ? 'The interval excludes 0: significant at 5%.' : 'The interval includes 0: the data do not rule out no effect.') + (t.smallN ? ' Fewer than 10 events in a cell, so the normal approximation is weak here.' : '') + ' The true absolute lift is ' + nf(100 * (pB - ef.p0), 2) + ' pp.';
    // 300 repeats
    const r2 = S.rng(5000 + ef.seed), rel = []; let sig = 0;
    for (let i = 0; i < 300; i++) { const a = S.binom(r2, ef.n, ef.p0), b = S.binom(r2, ef.n, pB), q = S.twoProp(a, ef.n, b, ef.n); if (isFinite(q.rel)) rel.push(q.rel); if (q.p < 0.05) sig++; }
    rel.sort((a, b) => a - b);
    const lo = rel[Math.floor(rel.length * 0.025)], hi = rel[Math.floor(rel.length * 0.975)];
    const h = $('ef-hist'); h.innerHTML = '';
    const L = 30, W = 400, H = 190, B = 32, T = 14, a0 = Math.min(lo, -0.1) - 0.05, a1 = Math.max(hi, ef.lift + 0.1) + 0.05, nb = 28, cnt = new Array(nb).fill(0);
    rel.forEach(v => { const k = Math.min(nb - 1, Math.max(0, Math.floor((v - a0) / (a1 - a0) * nb))); cnt[k]++; });
    const mx = Math.max(...cnt), X2 = v => L + (v - a0) / (a1 - a0) * (W - L - 8), bw = (W - L - 8) / nb;
    cnt.forEach((n, k) => el('rect', { x: L + k * bw + 0.5, y: H - B - n / mx * (H - B - T), width: bw - 1, height: n / mx * (H - B - T), fill: c.acc, 'fill-opacity': 0.75 }, h));
    el('line', { x1: X2(0), y1: T, x2: X2(0), y2: H - B, stroke: c.ink, 'stroke-width': 1.5 }, h);
    el('line', { x1: X2(ef.lift), y1: T, x2: X2(ef.lift), y2: H - B, stroke: c.good, 'stroke-width': 2, 'stroke-dasharray': '4 3' }, h);
    [lo, hi].forEach(v => el('line', { x1: X2(v), y1: H - B + 3, x2: X2(v), y2: H - B + 9, stroke: c.warn, 'stroke-width': 2 }, h));
    txt(h, L, H - 6, '300 repeats: middle 95% of observed lift ' + pc(lo, 0) + ' to ' + pc(hi, 0), c.muted);
    if (ef.lift === 0) txt(h, X2(0) + 4, T + 8, '0 = true', c.good); else { txt(h, X2(0) + 4, T + 8, '0', c.ink); txt(h, X2(ef.lift) + 4, T + 20, 'true', c.good); }
    $('ef-note').textContent += ` Over 300 repeats, ${pc(sig / 300, 0)} reached p < 0.05 and the observed relative lift ranged ${pc(lo, 0)} to ${pc(hi, 0)} (middle 95%).`;
  }
  seg('ef-p0', opts([0.02, 0.05, 0.1], v => pc(v)), ef.p0, v => { ef.p0 = v; renderEffect(); });
  seg('ef-lift', opts([0, 0.05, 0.1], v => (v ? '+' : '') + pc(v)), ef.lift, v => { ef.lift = v; renderEffect(); });
  seg('ef-n', opts([200, 2000, 20000, 200000], v => nf(v)), ef.n, v => { ef.n = v; renderEffect(); });
  seg('ef-seed', opts([1, 2, 3, 4, 5], v => '#' + v), ef.seed, v => { ef.seed = v; renderEffect(); });

  /* ---------- 05 power ---------- */
  const pw = { p0: 0.05, mde: 0.1, pw: 0.8, tr: 10000 };
  function renderPower() {
    const c = col(), n = S.nPerArm(pw.p0, pw.mde, 0.05, pw.pw), nHalf = S.nPerArm(pw.p0, pw.mde / 2, 0.05, pw.pw);
    const r = S.rng(77), pB = pw.p0 * (1 + pw.mde); let hit = 0;
    for (let i = 0; i < 400; i++) { const t = S.twoProp(S.binom(r, n, pw.p0), n, S.binom(r, n, pB), n); if (t.p < 0.05) hit++; }
    const svg = $('pw-svg'); svg.innerHTML = '';
    const L = 38, W = 400, H = 220, B = 36, T = 14, lo = Math.log10(n / 6), hi = Math.log10(n * 3), X = v => L + (Math.log10(v) - lo) / (hi - lo) * (W - L - 10), Y = p => H - B - p * (H - B - T);
    [0, 0.5, 0.8, 1].forEach(p => { el('line', { x1: L, y1: Y(p), x2: W - 10, y2: Y(p), stroke: c.line }, svg); txt(svg, L - 5, Y(p) + 4, pc(p), c.muted, { 'text-anchor': 'end' }); });
    const pts = []; for (let i = 0; i <= 50; i++) { const nn = Math.pow(10, lo + (hi - lo) * i / 50); pts.push(`${X(nn)},${Y(S.powerAt(pw.p0, pw.mde, 0.05, nn))}`); }
    el('polyline', { points: pts.join(' '), fill: 'none', stroke: c.acc, 'stroke-width': 2.4 }, svg);
    el('circle', { cx: X(n), cy: Y(pw.pw), r: 6, fill: c.bad }, svg);
    [n / 4, n, n * 2].forEach(v => txt(svg, X(v), H - B + 15, compact(Math.round(v)), c.muted, { 'text-anchor': 'middle' }));
    txt(svg, (L + W) / 2, H - 4, 'users per arm (log scale)', c.muted, { 'text-anchor': 'middle' });
    const days = 2 * n / pw.tr;
    stats('pw-stats', [
      { l: 'Users per arm', v: nf(n) },
      { l: 'Total users', v: nf(2 * n) },
      { l: 'Days at this traffic', v: days < 1 ? '<1' : nf(days, days < 10 ? 1 : 0) },
      { l: 'Empirical power (400 runs)', v: pc(hit / 400, 0) },
      { l: 'Half the lift needs', v: '×' + nf(nHalf / n, 1) + ' users' }
    ]);
  }
  seg('pw-p0', opts([0.02, 0.05, 0.1], v => pc(v)), pw.p0, v => { pw.p0 = v; renderPower(); });
  seg('pw-mde', opts([0.02, 0.05, 0.1, 0.2], v => '+' + pc(v)), pw.mde, v => { pw.mde = v; renderPower(); });
  seg('pw-pw', opts([0.8, 0.9], v => pc(v)), pw.pw, v => { pw.pw = v; renderPower(); });
  seg('pw-tr', opts([1000, 10000, 100000], v => nf(v)), pw.tr, v => { pw.tr = v; renderPower(); });

  /* ---------- 06 peeking ---------- */
  const pk = { delta: 0, looks: 20, trace: 0 }, pkCache = {};
  function renderPeek() {
    const c = col(), key = pk.delta + '_' + pk.looks, sim = pkCache[key] || (pkCache[key] = S.lookSim(42, 1000, 2000, pk.looks, pk.delta, 0.1));
    const nullW = pk.delta === 0, what = nullW ? 'false positives' : 'declared significant';
    bars('pk-bars', [
      { l: 'One look at the end', v: sim.fixed, t: pc(sim.fixed, 1), cls: nullW && sim.fixed > 0.075 ? 'over' : 'ok' },
      { l: 'Stop at first p < 0.05', v: sim.peek, t: pc(sim.peek, 1), cls: nullW && sim.peek > 0.075 ? 'over' : nullW ? 'ok' : '' },
      { l: 'Always-valid (mSPRT)', v: sim.seq, t: pc(sim.seq, 1), cls: nullW && sim.seq > 0.075 ? 'over' : 'ok' }
    ], 1);
    const tr = sim.traces[pk.trace], svg = $('pk-svg'); svg.innerHTML = '';
    const L = 38, W = 400, H = 220, B = 34, T = 14, ymax = 4, X = i => L + i * (W - L - 10) / (tr.length - 1), Y = v => H - B - Math.min(v, ymax) / ymax * (H - B - T), nl = p => -Math.log10(Math.max(p, 1e-6));
    [0, 1, 2, 3, 4].forEach(v => { el('line', { x1: L, y1: Y(v), x2: W - 10, y2: Y(v), stroke: c.line }, svg); txt(svg, L - 5, Y(v) + 4, nf(v), c.muted, { 'text-anchor': 'end' }); });
    el('line', { x1: L, y1: Y(nl(0.05)), x2: W - 10, y2: Y(nl(0.05)), stroke: c.bad, 'stroke-dasharray': '5 4', 'stroke-width': 1.6 }, svg);
    txt(svg, W - 12, Y(nl(0.05)) - 5, 'p = 0.05', c.bad, { 'text-anchor': 'end' });
    el('polyline', { points: tr.map((t, i) => `${X(i)},${Y(nl(t.p))}`).join(' '), fill: 'none', stroke: c.warn, 'stroke-width': 2.2 }, svg);
    el('polyline', { points: tr.map((t, i) => `${X(i)},${Y(nl(t.av))}`).join(' '), fill: 'none', stroke: c.acc, 'stroke-width': 2.4 }, svg);
    const first = tr.findIndex(t => t.p < 0.05);
    if (first >= 0) { el('circle', { cx: X(first), cy: Y(nl(tr[first].p)), r: 6, fill: c.bad }, svg); }
    txt(svg, L + 4, T + 4, '\u2212log10 p', c.muted);
    txt(svg, (L + W) / 2, H - 4, 'look number (users per arm grows each look)', c.muted, { 'text-anchor': 'middle' });
    $('pk-note').innerHTML = `<span style="color:${c.warn}">Orange</span>: the ordinary p-value at each look. <span style="color:${c.acc}">Blue</span>: the always-valid p-value (running minimum). ` + (first >= 0 ? `This test first crossed 0.05 at look ${first + 1} (red dot), so a peeking analyst would have stopped there${nullW ? ', on a pure-noise test' : ''}.` : 'This test never crossed 0.05, so peeking would not have fired.') + ` Rates shown are ${what}; the planned level is 5%.`;
  }
  seg('pk-world', [{ v: 0, l: 'None (A/A)' }, { v: 0.06, l: '+0.06 σ' }, { v: 0.1, l: '+0.10 σ' }], pk.delta, v => { pk.delta = v; renderPeek(); });
  seg('pk-looks', opts([5, 20]), pk.looks, v => { pk.looks = v; renderPeek(); });
  seg('pk-trace', opts([0, 1, 2, 3, 4, 5, 6, 7], v => '#' + (v + 1)), pk.trace, v => { pk.trace = v; renderPeek(); });

  /* ---------- 07 CUPED ---------- */
  const cu = { rho: 0.6 };
  function renderCuped() {
    const c = col(), d = S.cupedData(5, 4000, cu.rho, 1), r = S.cuped(d);
    const sc = $('cu-sc'); sc.innerHTML = '';
    const L = 36, W = 400, H = 230, B = 30, T = 10, X = v => L + (v - 15) / 70 * (W - L - 10), Y = v => H - B - (v - 5) / 90 * (H - B - T);
    el('line', { x1: L, y1: H - B, x2: W - 10, y2: H - B, stroke: c.line }, sc); el('line', { x1: L, y1: T, x2: L, y2: H - B, stroke: c.line }, sc);
    for (let i = 0; i < 260; i++) el('circle', { cx: X(d.X[i]), cy: Y(d.Y[i]), r: 2.4, fill: d.T[i] ? c.acc : c.muted, 'fill-opacity': 0.55 }, sc);
    const mx = S.mean(d.X), my = S.mean(d.Y);
    el('line', { x1: X(20), y1: Y(my + r.theta * (20 - mx)), x2: X(80), y2: Y(my + r.theta * (80 - mx)), stroke: c.bad, 'stroke-width': 2.2 }, sc);
    txt(sc, W - 12, H - 10, 'X: metric before the test', c.muted, { 'text-anchor': 'end' }); txt(sc, L + 4, T + 8, 'Y: metric during the test', c.muted);
    const ci = $('cu-ci'); ci.innerHTML = '';
    const X2 = v => 40 + (v + 1) / 4 * 330;
    [-1, 0, 1, 2, 3].forEach(v => { el('line', { x1: X2(v), y1: 14, x2: X2(v), y2: 74, stroke: c.line }, ci); txt(ci, X2(v), 92, String(v), c.muted, { 'text-anchor': 'middle' }); });
    el('line', { x1: X2(1), y1: 10, x2: X2(1), y2: 78, stroke: c.good, 'stroke-width': 2, 'stroke-dasharray': '4 3' }, ci);
    [[r.raw, 28, c.warn, 'raw'], [r.adj, 58, c.acc, 'CUPED']].forEach(([e, y, color, lab]) => { el('line', { x1: X2(e.lo), y1: y, x2: X2(e.hi), y2: y, stroke: color, 'stroke-width': 7, 'stroke-linecap': 'round' }, ci); el('circle', { cx: X2(e.diff), cy: y, r: 5, fill: c.ink }, ci); txt(ci, X2(e.hi) + 8, y + 4, lab, color); });
    const w0 = r.raw.hi - r.raw.lo, w1 = r.adj.hi - r.adj.lo;
    stats('cu-stats', [
      { l: 'θ = Cov(Y,X)/Var(X)', v: nf(r.theta, 3) },
      { l: 'Variance after / before', v: nf(r.varRatio, 3) },
      { l: 'Theory 1 − ρ²', v: nf(1 - cu.rho * cu.rho, 3) },
      { l: 'Interval width, raw → CUPED', v: nf(w0, 2) + ' → ' + nf(w1, 2) },
      { l: 'Same width needs fewer users by', v: pc(1 - r.varRatio, 0) }
    ]);
  }
  seg('cu-rho', opts([0, 0.3, 0.6, 0.9]), cu.rho, v => { cu.rho = v; renderCuped(); });

  /* ---------- 08 launch scorecard ---------- */
  const SC = {
    win: { name: 'Clean win', nA: 40000, nB: 40000, xa: 2000, xb: 2180, lat: 1 },
    lat: { name: 'Latency regression', nA: 40000, nB: 40000, xa: 2000, xb: 2180, lat: 14 },
    srm: { name: 'Sample ratio mismatch', nA: 40000, nB: 38300, xa: 2000, xb: 2087, lat: 1 },
    flat: { name: 'Flat', nA: 40000, nB: 40000, xa: 2000, xb: 2020, lat: 0.5 }
  };
  const ln = { sc: 'win' }, LAT_SD = 120, LAT_LIMIT = 5;
  function renderLaunch() {
    const s = SC[ln.sc], t = S.twoProp(s.xa, s.nA, s.xb, s.nB), m = S.srm(s.nA, s.nB, 0.5);
    const se = LAT_SD * Math.sqrt(1 / s.nA + 1 / s.nB), lLo = s.lat - 1.959964 * se, lHi = s.lat + 1.959964 * se;
    const srmBad = m.p < 0.001, latBad = lHi > LAT_LIMIT, primUp = t.lo > 0, primDown = t.hi < 0;
    $('ln-cards').innerHTML =
      `<div class="card ${srmBad ? 'fail' : 'pass'}"><h3>1 · Sample ratio</h3><b>${nf(s.nA)} / ${nf(s.nB)}</b><p>Planned 50/50. χ² = ${nf(m.chi, 1)}, p ${m.p < 0.001 ? '< 0.001' : '= ' + nf(m.p, 3)}.</p></div>` +
      `<div class="card ${latBad ? 'fail' : 'pass'}"><h3>2 · Latency guardrail</h3><b>${s.lat >= 0 ? '+' : ''}${nf(s.lat, 1)} ms</b><p>95% CI [${nf(lLo, 1)}, ${nf(lHi, 1)}]; block if the upper end passes +${LAT_LIMIT} ms.</p></div>` +
      `<div class="card ${primUp ? 'pass' : primDown ? 'fail' : ''}"><h3>3 · Primary metric</h3><b>${t.diff >= 0 ? '+' : ''}${nf(100 * t.diff, 2)} pp</b><p>95% CI [${nf(100 * t.lo, 2)}, ${nf(100 * t.hi, 2)}] pp; relative ${t.rel >= 0 ? '+' : ''}${pc(t.rel, 1)}.</p></div>`;
    let cls, msg;
    if (srmBad) { cls = 'stop'; msg = 'STOP · The groups are not what was randomized. Find the assignment or logging cause before reading any metric.'; }
    else if (latBad) { cls = 'hold'; msg = 'HOLD · The primary metric is ' + (primUp ? 'up' : 'unclear') + ', but the latency guardrail is breached. Fix latency or accept the trade-off explicitly.'; }
    else if (primUp) { cls = 'ship'; msg = 'SHIP · Trust checks pass, the guardrail holds, and the interval for the primary metric excludes zero.'; }
    else if (primDown) { cls = 'stop'; msg = 'REJECT · The interval is below zero: the change hurts the primary metric.'; }
    else { cls = 'hold'; msg = 'NO DECISION · The interval includes zero. Either the effect is smaller than this test could see or there is none; do not read the point estimate as a win.'; }
    $('ln-decision').className = 'verdict ' + cls; $('ln-decision').textContent = msg;
  }
  seg('ln-sc', Object.keys(SC).map(k => ({ v: k, l: SC[k].name })), ln.sc, v => { ln.sc = v; renderLaunch(); });

  /* ---------- 09 novelty and long-term ---------- */
  const lt = { nov: 0.5, tau: 7, read: 14 };
  function renderLong() {
    const c = col(), L0 = 0.06, Linf = (1 - lt.nov) * L0, tau = lt.tau / Math.LN2, f = t => Linf + (L0 - Linf) * Math.exp(-t / tau);
    const svg = $('lt-svg'); svg.innerHTML = '';
    const Lm = 40, W = 400, H = 220, B = 34, T = 14, X = d => Lm + d / 56 * (W - Lm - 10), Y = v => H - B - v / 0.07 * (H - B - T);
    [0, 0.02, 0.04, 0.06].forEach(v => { el('line', { x1: Lm, y1: Y(v), x2: W - 10, y2: Y(v), stroke: c.line }, svg); txt(svg, Lm - 5, Y(v) + 4, pc(v), c.muted, { 'text-anchor': 'end' }); });
    [0, 14, 28, 42, 56].forEach(d => txt(svg, X(d), H - B + 15, String(d), c.muted, { 'text-anchor': 'middle' }));
    txt(svg, (Lm + W) / 2, H - 4, 'day of the experiment', c.muted, { 'text-anchor': 'middle' });
    let avg = 0; for (let d = 1; d <= lt.read; d++) avg += f(d); avg /= lt.read;
    el('rect', { x: X(0), y: T, width: X(lt.read) - X(0), height: H - B - T, fill: c.warn, 'fill-opacity': 0.1 }, svg);
    el('line', { x1: Lm, y1: Y(Linf), x2: W - 10, y2: Y(Linf), stroke: c.good, 'stroke-width': 1.8, 'stroke-dasharray': '5 4' }, svg);
    el('line', { x1: X(0), y1: Y(avg), x2: X(lt.read), y2: Y(avg), stroke: c.warn, 'stroke-width': 2.2, 'stroke-dasharray': '5 4' }, svg);
    const pts = []; for (let d = 0; d <= 56; d++) pts.push(`${X(d)},${Y(f(d))}`);
    el('polyline', { points: pts.join(' '), fill: 'none', stroke: c.acc, 'stroke-width': 2.6 }, svg);
    txt(svg, W - 12, Y(Linf) - 6, 'long-run level', c.good, { 'text-anchor': 'end' });
    stats('lt-stats', [
      { l: `Average lift read at day ${lt.read}`, v: pc(avg, 1) },
      { l: 'Long-run lift', v: pc(Linf, 1) },
      { l: 'The read overstates by', v: Linf > 0 ? '×' + nf(avg / Linf, 2) : 'all of it' },
      { l: 'Initial lift on day 0', v: pc(L0, 1) }
    ]);
  }
  seg('lt-nov', opts([0, 0.5, 0.8], v => pc(v)), lt.nov, v => { lt.nov = v; renderLong(); });
  seg('lt-tau', opts([3, 7, 14], v => v + ' days'), lt.tau, v => { lt.tau = v; renderLong(); });
  seg('lt-read', opts([7, 14, 28], v => 'day ' + v), lt.read, v => { lt.read = v; renderLong(); });

  /* ---------- rail + theme ---------- */
  const links = [...document.querySelectorAll('#rail a')], secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
  const all = () => { renderUnit(); renderAssign(); renderEffect(); renderPower(); renderPeek(); renderCuped(); renderLaunch(); renderLong(); };
  all();
  window.addEventListener('learn:theme', all);
  new MutationObserver(all).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
