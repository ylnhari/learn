/* Chapter 10 · Why shape changes the machine code. Teaching model, not a benchmark. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('sg-svg')) return;

  // Published figures: dense FP16 Tensor Core TFLOPS, memory bandwidth GB/s, SM count.
  // NVIDIA data-center pages (T4, L4, A100 80GB SXM, H100 SXM). L4 242 and H100 1,979 are quoted with sparsity, so halved to dense.
  const GPUS = {
    T4: { sm: 40, bw: 320, tf: 65, arch: 'Turing, 2nd-gen Tensor Cores' },
    L4: { sm: 58, bw: 300, tf: 121, arch: 'Ada, 4th-gen Tensor Cores' },
    A100: { sm: 108, bw: 2039, tf: 312, arch: 'Ampere, 3rd-gen Tensor Cores' },
    H100: { sm: 132, bw: 3350, tf: 989, arch: 'Hopper, 4th-gen Tensor Cores' }
  };
  const TILES = [[128, 128], [128, 64], [64, 128], [64, 64], [32, 64], [16, 64]]; // large to small
  const SYM_TILE = [64, 128];
  const BUCKET_L = [64, 256, 640, 2048];
  const THRESH = 512;
  const S = { gpu: 'T4', mode: 'static', B: 4, L: 64, D: 768, branch: 'off' };
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = v => nf(100 * v, 0) + '%';

  function plan(M, N, sm, bm, bn, sk) {
    const tm = Math.ceil(M / bm), tn = Math.ceil(N / bn), base = tm * tn, tiles = base * sk, waves = Math.ceil(tiles / sm);
    return { bm, bn, sk, base, tiles, waves, util: tiles / (sm * waves), pad: 1 - M / (tm * bm) };
  }
  function pickStatic(M, N, sm) {
    for (const [bm, bn] of TILES) { const p = plan(M, N, sm, bm, bn, 1); if (p.base >= sm) return p; }
    const [bm, bn] = TILES[TILES.length - 1];
    const base = Math.ceil(M / bm) * Math.ceil(N / bn);
    return plan(M, N, sm, bm, bn, Math.min(8, Math.ceil(sm / base)));
  }
  function seg(box, opts, init, cb) {
    box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.textContent = o.l;
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => { [...box.children].forEach(c => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); cb(o.v); };
      box.appendChild(b);
    });
  }
  const stats = (box, list) => { box.innerHTML = list.map(s => `<div class="stat ${s.c || ''}"><b>${s.v}</b><span>${s.l}</span></div>`).join(''); };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => { const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (parent) parent.appendChild(e); return e; };
  const txt = (svg, x, y, s, attrs) => { const t = el('text', Object.assign({ x, y }, attrs || {}), svg); t.textContent = s; return t; };

  function roofline(g, ai, attain) {
    const svg = $('sg-svg'); svg.innerHTML = '';
    const W = 400, H = 220, L = 44, R = 12, T = 14, Bm = 38;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const xMin = 0, xMax = Math.log10(8192), yMin = Math.log10(0.5), yMax = Math.log10(2000);
    const X = a => L + (Math.log10(Math.max(a, 1)) - xMin) / (xMax - xMin) * (W - L - R);
    const Y = t => H - Bm - (Math.log10(Math.max(t, 0.5)) - yMin) / (yMax - yMin) * (H - Bm - T);
    [1, 8, 64, 512, 4096].forEach(a => {
      el('line', { x1: X(a), y1: T, x2: X(a), y2: H - Bm, style: 'stroke:var(--line);stroke-width:1' }, svg);
      txt(svg, X(a), H - Bm + 15, nf(a), { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted);font-family:var(--f-mono)' });
    });
    [1, 10, 100, 1000].forEach(t => {
      el('line', { x1: L, y1: Y(t), x2: W - R, y2: Y(t), style: 'stroke:var(--line);stroke-width:1' }, svg);
      txt(svg, L - 6, Y(t) + 3, nf(t), { 'text-anchor': 'end', style: 'font-size:10.5px;fill:var(--muted);font-family:var(--f-mono)' });
    });
    txt(svg, (L + W - R) / 2, H - 6, 'Arithmetic intensity (FLOP per byte, log scale)', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted);font-family:var(--f-mono)' });
    txt(svg, L + 4, T - 3, 'TFLOPS', { style: 'font-size:10.5px;fill:var(--muted);font-family:var(--f-mono)' });
    const ridge = g.tf * 1000 / g.bw;
    const a0 = 1, a1 = 8192;
    const pts = [[a0, a0 * g.bw / 1000], [ridge, g.tf], [a1, g.tf]].map(([a, t]) => `${X(a).toFixed(1)},${Y(t).toFixed(1)}`).join(' ');
    el('polyline', { points: pts, fill: 'none', style: 'stroke:var(--accent);stroke-width:2.4' }, svg);
    txt(svg, X(ridge), Y(g.tf) - 7, 'ridge ' + nf(ridge, 0), { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--accent);font-family:var(--f-mono)' });
    el('circle', { cx: X(ai), cy: Y(attain), r: 6, style: 'fill:var(--bad);stroke:var(--surface);stroke-width:2' }, svg);
    const left = X(ai) > W * 0.6;
    txt(svg, X(ai) + (left ? -10 : 10), Y(attain) + (attain > g.tf * 0.5 ? 18 : -9), 'this layer', { 'text-anchor': left ? 'end' : 'start', style: 'font-size:10.5px;font-weight:700;fill:var(--bad);font-family:var(--f-mono)' });
  }

  function code(kind, M, N, K, p) {
    if (kind === 'static') {
      const tilesN = Math.ceil(N / p.bn), mask = M % p.bm === 0 ? 'no M mask: M divides evenly' : `mask only the last tile (M=${M} not a multiple of ${p.bm})`;
      return `# static: M=${M}, K=${K}, N=${N} are plain ints at trace time\n` +
        `pid_m = pid // ${tilesN}      # ${tilesN} = ceil(N/${p.bn}), constant\n` +
        `pid_n = pid %  ${tilesN}\n` +
        `offs_m = pid_m*${p.bm} + arange(0, ${p.bm})   # ${mask}\n` +
        `for k in range(0, ${K}, 64):      # ${Math.ceil(K / 64)} trips, known\n` +
        `    a = load(A + offs_m*${K} + k)  # stride ${K} is a constant\n` +
        `# grid = (${p.base}${p.sk > 1 ? ' x splitK ' + p.sk : ''},)  -> ${p.tiles} blocks`;
    }
    return `# symbolic: M is a runtime argument ks0 = B*L\n` +
      `def kernel(A, W, C, ks0):\n` +
      `    pid_m = pid // ${Math.ceil(N / SYM_TILE[1])}\n` +
      `    offs_m = pid_m*${SYM_TILE[0]} + arange(0, ${SYM_TILE[0]})\n` +
      `    mask_m = offs_m < ks0          # on every load and store\n` +
      `    for k in range(0, ${K}, 64):   # K = hidden dim stays static\n` +
      `        a = load(A + offs_m*${K} + k, mask=mask_m)\n` +
      `# grid = cdiv(ks0, ${SYM_TILE[0]}) * ${Math.ceil(N / SYM_TILE[1])}, computed at launch`;
  }

  function render() {
    const g = GPUS[S.gpu];
    const M = S.B * S.L, K = S.D, N = 4 * S.D;
    const flops = 2 * M * K * N, bytes = 2 * (M * K + K * N + M * N);
    const ai = flops / bytes, ridge = g.tf * 1000 / g.bw;
    const attain = Math.min(g.tf, ai * g.bw / 1000);
    const bw = ai < ridge;
    seg($('sg-gpu'), Object.keys(GPUS).map(v => ({ v, l: v })), S.gpu, v => { S.gpu = v; render(); });
    seg($('sg-mode'), [{ v: 'static', l: 'Static (dynamic=False)' }, { v: 'symbolic', l: 'Symbolic (dynamic=True)' }], S.mode, v => { S.mode = v; render(); });
    seg($('sg-b'), [1, 4, 16, 64].map(v => ({ v, l: String(v) })), S.B, v => { S.B = v; render(); });
    seg($('sg-l'), [8, 64, 512, 2048].map(v => ({ v, l: String(v) })), S.L, v => { S.L = v; render(); });
    seg($('sg-d'), [768, 2048, 4096].map(v => ({ v, l: String(v) })), S.D, v => { S.D = v; render(); });
    seg($('sg-br'), [{ v: 'off', l: 'No branch' }, { v: 'on', l: `if L > ${THRESH}` }], S.branch, v => { S.branch = v; render(); });
    roofline(g, ai, attain);
    stats($('sg-stats'), [
      { v: nf(M), l: 'M = B × L rows' },
      { v: nf(ai, 0) + ' FLOP/B', l: `intensity (ridge ${nf(ridge, 0)})` },
      { v: bw ? 'Bandwidth-bound' : 'Compute-bound', l: bw ? 'skinny: memory limits it' : 'fat: Tensor Cores limit it', c: bw ? 'tight' : 'good' },
      { v: nf(attain, attain < 10 ? 1 : 0) + ' TFLOPS', l: `roofline cap (peak ${g.tf})` }
    ]);

    const st = pickStatic(M, N, g.sm), sy = plan(M, N, g.sm, SYM_TILE[0], SYM_TILE[1], 1);
    const row = (name, p, on, note) => `<tr class="${on ? 'sel-row' : ''}"><td class="k">${name}</td><td>${p.bm}×${p.bn}${p.sk > 1 ? ' + split-K ' + p.sk : ''}</td><td>${nf(p.tiles)}</td><td>${p.waves}</td><td>${pc(p.util)}</td><td>${pc(p.pad)}</td><td>${note}</td></tr>`;
    $('sg-tbl').innerHTML = `<thead><tr><th>Compile mode</th><th>Tile</th><th>Blocks</th><th>Waves on ${g.sm} SMs</th><th>SM slots busy</th><th>Padded rows</th><th>Why</th></tr></thead><tbody>` +
      row('Static', st, S.mode === 'static', 'M known: pick the largest tile that fills one wave') +
      row('Symbolic', sy, S.mode === 'symbolic', 'M unknown: one fixed compromise tile, masked') + '</tbody>';
    const act = S.mode === 'static' ? st : sy;
    $('sg-code').textContent = code(S.mode, M, N, K, act);

    // reductions
    const rn = (n, thr) => n <= thr;
    const ok = '<b style="color:var(--ok)">persistent</b>', lp = '<b style="color:var(--warn)">looped</b>';
    const ln = S.L;
    const rms = rn(S.D, 1024), sm_static = rn(ln, 1024);
    $('sg-red').innerHTML = `<tr><td class="k">RMSNorm / LayerNorm</td><td>reduces over D = ${nf(S.D)}</td><td>${rms ? ok : lp}</td><td>D is a model constant, so it is static in both modes</td></tr>` +
      `<tr><td class="k">Softmax over keys</td><td>reduces over L = ${nf(ln)}</td><td>${S.mode === 'static' ? (sm_static ? ok : lp) : lp}</td><td>${S.mode === 'static' ? 'static L is compared with the threshold (1,024 for inner reductions)' : 'unbounded s0 cannot be proven ≤ 1,024, so a loop is emitted'}</td></tr>` +
      `<tr><td class="k">Softmax, symbolic with max=512</td><td>L ≤ 512 is provable</td><td>${ok}</td><td>an upper bound on the range lets the check pass</td></tr>`;

    // graphs & branches
    const sides = new Set(BUCKET_L.map(l => (l > THRESH ? 'hi' : 'lo'))).size;
    const nStatic = Math.min(BUCKET_L.length, 8), nSym = S.branch === 'on' ? sides : 1;
    const taken = S.L > THRESH;
    $('sg-graphs').innerHTML = `<div class="mini-card"><b>Graphs for L ∈ {${BUCKET_L.join(', ')}}</b><span>Static: <strong>${nStatic}</strong> compiled graphs (one per shape, limit 8). Symbolic: <strong>${nSym}</strong>${S.branch === 'on' ? ' (one per side of the branch)' : ''}.</span></div>` +
      `<div class="mini-card"><b>What the branch becomes</b><span>${S.branch === 'off' ? 'No data-dependent branch in the model code.' : S.mode === 'static' ? `Resolved while tracing: L=${S.L} so <code>L &gt; ${THRESH}</code> is ${taken ? 'true' : 'false'}. The graph has no branch at all.` : `Dynamo takes the ${taken ? 'true' : 'false'} side, installs a guard on <code>s0 ${taken ? '&gt;' : '≤'} ${THRESH}</code>, and recompiles when a call falls on the other side. Data-dependent values would graph-break instead.`}</span></div>`;

    // constants
    const align = S.D % 8 === 0;
    $('sg-const').innerHTML = `<div class="mini-card"><b>Hidden size D = ${nf(S.D)}</b><span>FFN width ${nf(4 * S.D)}; ${align ? 'multiple of 8 FP16 elements, so 16-byte vector loads are possible' : 'not a multiple of 8: scalar loads'}.</span></div>` +
      `<div class="mini-card"><b>FP16 on ${S.gpu}</b><span>${g.arch}; ${g.sm} SMs, ${nf(g.bw)} GB/s, ${g.tf} dense FP16 TFLOPS.</span></div>`;
  }
  render();
  window.addEventListener('learn:theme', render);
})();
