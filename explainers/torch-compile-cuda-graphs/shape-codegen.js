/* Chapter 10 · Why shape changes the machine code. Teaching model, not a benchmark. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('sg-svg')) return;

  // Published figures: dense FP16 Tensor Core TFLOPS, memory bandwidth GB/s, SM count, max shared memory/SM (KB).
  // L4 242 and H100 1,979 are quoted with sparsity on NVIDIA pages, so halved to dense here.
  // SMEM/SM from NVIDIA CUDA Turing/Ada/Ampere/Hopper tuning guides.
  const GPUS = {
    T4:   { sm: 40,  bw: 320,  tf: 65,  smem: 64,  arch: 'Turing, 2nd-gen TC', dtypes: 'FP16 (FP32 accum); no native BF16/FP8 TC' },
    L4:   { sm: 58,  bw: 300,  tf: 121, smem: 100, arch: 'Ada, 4th-gen TC',    dtypes: 'FP16, BF16, FP8 (FP32 accum)' },
    A100: { sm: 108, bw: 2039, tf: 312, smem: 164, arch: 'Ampere, 3rd-gen TC', dtypes: 'FP16, BF16 (FP32 accum); no native FP8 TC' },
    H100: { sm: 132, bw: 3350, tf: 989, smem: 228, arch: 'Hopper, 4th-gen TC', dtypes: 'FP16, BF16, FP8 (FP32 accum)' }
  };
  const TILES = [[128, 128], [128, 64], [64, 128], [64, 64], [32, 64], [16, 64]]; // large to small
  const SYM_TILE = [64, 128];
  const BUCKET_L = [64, 256, 640, 2048];
  const THRESH = 512;
  const S = { gpu: 'T4', mode: 'static', B: 4, L: 64, D: 768, branch: 'off' };

  // Consistent precision: 0 decimals (with commas) for integer counts & %; 1 decimal for rates/ratios/sizes.
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = v => nf(100 * v, 0) + '%';
  const fmtBytes = bytes => {
    const mib = bytes / (1024 * 1024);
    return mib >= 1 ? `${nf(mib, 1)} MiB` : `${nf(bytes / 1024, 1)} KiB`;
  };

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

  // Create buttons once so focus never drops on click/Enter/Space.
  const segGroups = {};
  function initSeg(id, opts, onPick) {
    const box = $(id);
    if (!box) return;
    box.innerHTML = '';
    const btns = [];
    opts.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = o.l;
      b.dataset.val = String(o.v);
      b.addEventListener('click', () => onPick(o.v));
      box.appendChild(b);
      btns.push(b);
    });
    segGroups[id] = btns;
  }
  function syncSeg(id, val) {
    const btns = segGroups[id];
    if (!btns) return;
    const sv = String(val);
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === sv)));
  }

  const stats = (box, list) => { box.innerHTML = list.map(s => `<div class="stat ${s.c || ''}"><b>${s.v}</b><span>${s.l}</span></div>`).join(''); };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => { const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (parent) parent.appendChild(e); return e; };
  const txt = (svg, x, y, s, attrs) => { const t = el('text', Object.assign({ x, y }, attrs || {}), svg); t.textContent = s; return t; };

  // Exact geometry helpers for collision-free SVG label placement.
  function segIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    const checks = [[-dx, x1 - rx], [dx, rx + rw - x1], [-dy, y1 - ry], [dy, ry + rh - y1]];
    for (const [p, q] of checks) {
      if (p === 0) { if (q < 0) return false; }
      else {
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
    }
    return t0 <= t1;
  }
  function circleIntersectsRect(cx, cy, r, rx, ry, rw, rh) {
    const nx = Math.max(rx, Math.min(cx, rx + rw));
    const ny = Math.max(ry, Math.min(cy, ry + rh));
    return (cx - nx) ** 2 + (cy - ny) ** 2 <= r * r;
  }
  function rectsOverlap(a, b, pad = 2) {
    return !(a.x + a.width + pad < b.x || b.x + b.width + pad < a.x ||
             a.y + a.height + pad < b.y || b.y + b.height + pad < a.y);
  }
  function boxInBounds(b, minX, minY, maxX, maxY) {
    return b.x >= minX && b.y >= minY && b.x + b.width <= maxX && b.y + b.height <= maxY;
  }
  function segRectDist(x1, y1, x2, y2, b) {
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / len2));
    const px = x1 + t * dx, py = y1 + t * dy;
    const nx = Math.max(b.x, Math.min(px, b.x + b.width));
    const ny = Math.max(b.y, Math.min(py, b.y + b.height));
    return Math.hypot(px - nx, py - ny);
  }

  function roofline(g, ai, attain) {
    const svg = $('sg-svg'); svg.innerHTML = '';
    const W = 400, H = 220, L = 46, R = 12, T = 20, Bm = 38;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const xMin = 0, xMax = Math.log10(8192), yMin = Math.log10(0.5), yMax = Math.log10(4200);
    const X = a => L + (Math.log10(Math.max(a, 1)) - xMin) / (xMax - xMin) * (W - L - R);
    const Y = t => H - Bm - (Math.log10(Math.max(t, 0.5)) - yMin) / (yMax - yMin) * (H - Bm - T);

    [1, 8, 64, 512, 4096].forEach(a => {
      el('line', { x1: X(a), y1: T, x2: X(a), y2: H - Bm, style: 'stroke:var(--line);stroke-width:1' }, svg);
      txt(svg, X(a), H - Bm + 15, nf(a), { 'text-anchor': 'middle', style: 'font-size:10.8px;fill:var(--muted);font-family:var(--f-mono)' });
    });
    [1, 10, 100, 1000].forEach(t => {
      el('line', { x1: L, y1: Y(t), x2: W - R, y2: Y(t), style: 'stroke:var(--line);stroke-width:1' }, svg);
      txt(svg, L - 6, Y(t) + 3.5, nf(t), { 'text-anchor': 'end', style: 'font-size:10.8px;fill:var(--muted);font-family:var(--f-mono)' });
    });
    txt(svg, (L + W - R) / 2, H - 6, 'Arithmetic intensity (FLOP per byte, log scale)', { 'text-anchor': 'middle', style: 'font-size:10.8px;fill:var(--muted);font-family:var(--f-mono)' });
    txt(svg, L + 4, T - 4, 'TFLOPS', { style: 'font-size:10.8px;fill:var(--muted);font-family:var(--f-mono)' });

    const ridge = g.tf * 1000 / g.bw;
    const a0 = 1, a1 = 8192;
    const s1 = [X(a0), Y(a0 * g.bw / 1000), X(ridge), Y(g.tf)];
    const s2 = [X(ridge), Y(g.tf), X(a1), Y(g.tf)];
    const pts = `${s1[0].toFixed(1)},${s1[1].toFixed(1)} ${s1[2].toFixed(1)},${s1[3].toFixed(1)} ${s2[2].toFixed(1)},${s2[3].toFixed(1)}`;
    // Subtle vertical ridge guide
    const rGuide = [s1[2], s1[3], s1[2], H - Bm];
    el('line', { x1: rGuide[0], y1: rGuide[1], x2: rGuide[2], y2: rGuide[3], style: 'stroke:var(--accent);stroke-width:1;stroke-dasharray:3 3;opacity:.45' }, svg);
    el('polyline', { points: pts, fill: 'none', style: 'stroke:var(--accent);stroke-width:2.4' }, svg);

    const dx = X(ai), dy = Y(attain);
    const dotR = 6, dotPad = 5, linePad = 3.5, guidePad = 3;
    const plotMinX = L + 2, plotMinY = T + 2, plotMaxX = W - R - 2, plotMaxY = H - Bm - 2;

    el('circle', { cx: dx, cy: dy, r: dotR, style: 'fill:var(--bad);stroke:var(--surface);stroke-width:2' }, svg);

    // Measure and place ridge label away from the dot, polyline, and dashed ridge guide.
    const rText = txt(svg, s1[2], s1[3] - 9, `ridge ${nf(ridge, 1)}`, { 'text-anchor': 'middle', style: 'font-size:10.8px;font-weight:700;fill:var(--accent);font-family:var(--f-mono)' });
    const rCands = [
      [0, -9, 'middle'], [-10, -9, 'end'], [10, -9, 'start'],
      [0, -21, 'middle'], [-12, -21, 'end'], [12, -21, 'start'],
      [8, 17, 'start'], [-8, 17, 'end'],
      [10, 26, 'start'], [-10, 26, 'end'],
      [12, 36, 'start'], [-12, 36, 'end'],
      [8, 48, 'start'], [-8, 48, 'end']
    ];
    let bestR = null, bestRScore = -Infinity;
    for (const [ox, oy, anch] of rCands) {
      rText.setAttribute('x', s1[2] + ox);
      rText.setAttribute('y', s1[3] + oy);
      rText.setAttribute('text-anchor', anch);
      const b = rText.getBBox();
      const inB = boxInBounds(b, plotMinX, plotMinY, plotMaxX, plotMaxY);
      const hitDot = circleIntersectsRect(dx, dy, dotR + dotPad, b.x, b.y, b.width, b.height);
      const hitL = segIntersectsRect(...s1, b.x - linePad, b.y - linePad, b.width + 2 * linePad, b.height + 2 * linePad) ||
                   segIntersectsRect(...s2, b.x - linePad, b.y - linePad, b.width + 2 * linePad, b.height + 2 * linePad);
      const hitG = segIntersectsRect(...rGuide, b.x - guidePad, b.y - guidePad, b.width + 2 * guidePad, b.height + 2 * guidePad);
      const dDot = Math.hypot(dx - Math.max(b.x, Math.min(dx, b.x + b.width)), dy - Math.max(b.y, Math.min(dy, b.y + b.height)));
      const dLine = Math.min(segRectDist(...s1, b), segRectDist(...s2, b));
      const dGuide = segRectDist(...rGuide, b);
      const score = (inB ? 2000 : 0) + (!hitDot ? 1000 : 0) + (!hitL ? 1000 : 0) + (!hitG ? 1000 : 0) + Math.min(dDot, 30) + Math.min(dLine, 12) + Math.min(dGuide, 12);
      if (score > bestRScore) { bestRScore = score; bestR = { ox, oy, anch }; }
    }
    rText.setAttribute('x', s1[2] + bestR.ox);
    rText.setAttribute('y', s1[3] + bestR.oy);
    rText.setAttribute('text-anchor', bestR.anch);
    const rBox = rText.getBBox();

    // Measure and place "this layer" label in collision-free open space away from ridge guide.
    const lText = txt(svg, dx, dy - 12, 'this layer', { 'text-anchor': 'start', style: 'font-size:10.8px;font-weight:700;fill:var(--bad);font-family:var(--f-mono)' });
    const lCands = [
      [11, 20, 'start'], [-11, -12, 'end'], [11, -12, 'start'], [-11, 20, 'end'],
      [0, 24, 'middle'], [0, -14, 'middle'], [14, 4, 'start'], [-14, 4, 'end'],
      [12, 32, 'start'], [-12, 32, 'end'], [12, -24, 'start'], [-12, -24, 'end'],
      [0, 38, 'middle'], [0, -28, 'middle'], [20, 44, 'start'], [-20, 44, 'end'],
      [18, -34, 'start'], [-18, -34, 'end'], [0, 52, 'middle'], [26, 20, 'start'],
      [-26, -12, 'end'], [26, -18, 'start'], [-26, 24, 'end'],
      [-34, 18, 'end'], [34, 18, 'start'], [-34, -20, 'end'], [34, -20, 'start'],
      [-14, 40, 'end'], [14, 40, 'start'], [-14, -38, 'end'], [14, -38, 'start']
    ];
    let bestL = null, bestLScore = -Infinity;
    for (const [ox, oy, anch] of lCands) {
      lText.setAttribute('x', dx + ox);
      lText.setAttribute('y', dy + oy);
      lText.setAttribute('text-anchor', anch);
      const b = lText.getBBox();
      const inB = boxInBounds(b, plotMinX, plotMinY, plotMaxX, plotMaxY);
      const hitDot = circleIntersectsRect(dx, dy, dotR + dotPad, b.x, b.y, b.width, b.height);
      const hitR = rectsOverlap(b, rBox, 4);
      const hitL = segIntersectsRect(...s1, b.x - linePad, b.y - linePad, b.width + 2 * linePad, b.height + 2 * linePad) ||
                   segIntersectsRect(...s2, b.x - linePad, b.y - linePad, b.width + 2 * linePad, b.height + 2 * linePad);
      const hitG = segIntersectsRect(...rGuide, b.x - guidePad, b.y - guidePad, b.width + 2 * guidePad, b.height + 2 * guidePad);
      const dDot = Math.hypot(dx - Math.max(b.x, Math.min(dx, b.x + b.width)), dy - Math.max(b.y, Math.min(dy, b.y + b.height)));
      const dLine = Math.min(segRectDist(...s1, b), segRectDist(...s2, b));
      const dGuide = segRectDist(...rGuide, b);
      const score = (inB ? 2000 : 0) + (!hitDot ? 1000 : 0) + (!hitR ? 1000 : 0) + (!hitL ? 1000 : 0) + (!hitG ? 1000 : 0) + Math.min(dLine, 20) * 2 + Math.min(dGuide, 12) - Math.min(dDot, 50) * 0.25;
      if (score > bestLScore) { bestLScore = score; bestL = { ox, oy, anch }; }
    }
    lText.setAttribute('x', dx + bestL.ox);
    lText.setAttribute('y', dy + bestL.oy);
    lText.setAttribute('text-anchor', bestL.anch);
  }

  function codeStatic(M, N, K, p, stages) {
    const tilesN = Math.ceil(N / p.bn);
    const maskLine = M % p.bm === 0
      ? `# M % ${p.bm} == 0 -> no M mask`
      : `# mask last tile (M=${M} % ${p.bm} != 0)`;
    return [
      `# M=${nf(M)}, K=${nf(K)}, N=${nf(N)} (const ints)`,
      `# num_stages=${stages}, unroll K (${Math.ceil(K / 64)} trips)`,
      `pid_m = pid // ${tilesN}`,
      `pid_n = pid % ${tilesN}`,
      `offs_m = pid_m*${p.bm} + arange(0, ${p.bm})`,
      maskLine,
      `for k in range(0, ${K}, 64):`,
      `    a = load(A + offs_m*${K} + k)`,
      `# grid=(${nf(p.base)}${p.sk > 1 ? `*${p.sk} splitK` : ''},) -> ${nf(p.tiles)} blks`,
      `# stride K=${K} folded at compile time`
    ].join('\n');
  }

  function codeSym(N, K) {
    const tilesN = Math.ceil(N / SYM_TILE[1]);
    return [
      `# M=ks0=B*L runtime; K=${nf(K)} static`,
      `# num_stages=2, runtime loop/strides`,
      `def kernel(A, W, C, ks0, sa0):`,
      `    pid_m = pid // ${tilesN}`,
      `    offs_m = pid_m*${SYM_TILE[0]} + arange(0, ${SYM_TILE[0]})`,
      `    mask = offs_m < ks0  # every ld/st`,
      `    for k in range(0, ${K}, 64):`,
      `        a = load(A+offs_m*sa0+k, mask)`,
      `# grid=cdiv(ks0,${SYM_TILE[0]})*${tilesN} (at launch)`,
      `# outer stride sa0 passed at runtime`
    ].join('\n');
  }

  function render() {
    syncSeg('sg-gpu', S.gpu);
    syncSeg('sg-mode', S.mode);
    syncSeg('sg-b', S.B);
    syncSeg('sg-l', S.L);
    syncSeg('sg-d', S.D);
    syncSeg('sg-br', S.branch);

    const g = GPUS[S.gpu];
    const M = S.B * S.L, K = S.D, N = 4 * S.D;
    const flops = 2 * M * K * N, bytes = 2 * (M * K + K * N + M * N);
    const ai = flops / bytes, ridge = g.tf * 1000 / g.bw;
    const attain = Math.min(g.tf, ai * g.bw / 1000);
    const bw = ai < ridge;
    const stages = M >= 1024 ? (g.smem >= 164 ? 4 : 3) : 2;
    const shownStages = S.mode === 'symbolic' ? 2 : stages;

    roofline(g, ai, attain);
    stats($('sg-stats'), [
      { v: nf(M), l: 'M = B × L rows' },
      { v: `${nf(ai, 1)} FLOP/B`, l: `intensity (ridge ${nf(ridge, 1)})` },
      { v: bw ? 'Bandwidth-bound' : 'Compute-bound', l: bw ? 'skinny: memory limits it' : 'fat: Tensor Cores limit it', c: bw ? 'tight' : 'good' },
      { v: `${nf(attain, 1)} TFLOPS`, l: `roofline cap (peak ${nf(g.tf, 1)})` }
    ]);

    const st = pickStatic(M, N, g.sm), sy = plan(M, N, g.sm, SYM_TILE[0], SYM_TILE[1], 1);
    const stWhy = st.sk > 1
      ? `M known: small M, split-K=${st.sk} fills ${pc(st.util)} across ${nf(st.waves)} wave${st.waves > 1 ? 's' : ''}`
      : st.waves === 1
        ? `M known: largest tile fitting 1 wave (${pc(st.util)} SM slots busy)`
        : `M known: largest tile (${nf(st.waves)} waves, ${pc(st.util)} SM slots busy)`;
    const syWhy = `M unknown: fixed compromise tile, masked (${nf(sy.waves)} wave${sy.waves > 1 ? 's' : ''}, ${pc(sy.util)} busy)`;
    const row = (name, p, on, note) => `<tr class="${on ? 'sel-row' : ''}"><td class="k">${name}</td><td>${p.bm}×${p.bn}${p.sk > 1 ? ' + split-K ' + p.sk : ''}</td><td>${nf(p.tiles)}</td><td>${nf(p.waves)}</td><td>${pc(p.util)}</td><td>${pc(p.pad)}</td><td>${note}</td></tr>`;
    $('sg-tbl').innerHTML = `<thead><tr><th>Compile mode</th><th>Tile</th><th>Blocks</th><th>Waves on ${nf(g.sm)} SMs</th><th>SM slots busy</th><th>Padded rows</th><th>Why</th></tr></thead><tbody>` +
      row('Static', st, S.mode === 'static', stWhy) +
      row('Symbolic', sy, S.mode === 'symbolic', syWhy) + '</tbody>';

    // Side-by-side pseudo-code panes.
    $('sg-code-static').textContent = codeStatic(M, N, K, st, stages);
    $('sg-code-sym').textContent = codeSym(N, K);
    $('sg-pane-static').classList.toggle('active', S.mode === 'static');
    $('sg-pane-sym').classList.toggle('active', S.mode === 'symbolic');
    $('sg-tag-static').textContent = S.mode === 'static' ? 'Selected' : 'Compare';
    $('sg-tag-sym').textContent = S.mode === 'symbolic' ? 'Selected' : 'Compare';

    // Dynamic lab note covering num_stages, SMEM, loop unrolling, runtime strides, and cuBLAS vs max-autotune.
    $('sg-lab-note').innerHTML =
      `<b>Current config (${S.gpu}, M=${nf(M)}, ${S.mode}):</b> ` +
      (bw
        ? `at ${nf(ai, 1)} FLOP/B (below ${S.gpu}'s ridge of ${nf(ridge, 1)}), this layer is memory-bandwidth bound; shallow pipelining (<code>num_stages=${shownStages}</code>) ${st.sk > 1 ? `and <b>split-K=${st.sk}</b> keep SMs fed without bloating shared memory.` : 'keeps shared-memory staging lean.'} `
        : `at ${nf(ai, 1)} FLOP/B (above ${S.gpu}'s ridge of ${nf(ridge, 1)}), this layer is compute-bound; big Tensor Core tiles with ${shownStages > 2 ? 'deeper' : 'basic'} software pipelining (<code>num_stages=${shownStages}</code> into ${nf(g.smem)} KB SMEM/SM) hide HBM latency across loop iterations. `) +
      (S.mode === 'static'
        ? `Static bounds allow compile-time unrolling of the <code>K=${nf(K)}</code> loop and constant offsets. `
        : `Symbolic <code>ks0</code> emits a runtime mask on every load/store and passes dynamic outer stride <code>sa0</code> at launch, while model constant <code>K=${nf(K)}</code> stays static. `) +
      `Note: tile sizes illustrate Triton <code>max-autotune</code> templates; by default Inductor calls cuBLAS for matmuls, which picks kernels at runtime.`;

    // Fusion buffer sizing (RMSNorm + bias + RoPE on [B, L, D] FP16 = 2 bytes/elem).
    const actBytes = S.B * S.L * S.D * 2;
    $('sg-fuse-unfused').innerHTML = `2 intermediate <code>[${nf(S.B)}, ${nf(S.L)}, ${nf(S.D)}]</code> FP16 buffers (${fmtBytes(actBytes)} each) written &amp; re-read → <b>${fmtBytes(6 * actBytes)}</b> total HBM traffic.`;
    $('sg-fuse-fused').innerHTML = `0 intermediate HBM buffers; reads <code>x</code> once and writes <code>out</code> once → <b>${fmtBytes(2 * actBytes)}</b> HBM traffic (<b>3× less</b>, saves ${fmtBytes(4 * actBytes)} per call).`;

    // Reductions table (Inductor choices.py).
    const ok = '<b style="color:var(--ok)">persistent</b>', lp = '<b style="color:var(--warn)">looped</b>';
    const rmsOk = S.D <= 1024;
    const smStaticOk = S.L <= 1024;
    $('sg-red').innerHTML =
      `<tr><td class="k">RMSNorm / LayerNorm (inner)</td><td>D = ${nf(S.D)}</td><td>${rmsOk ? ok : lp}</td><td>D is a model constant; compared with INNER threshold 1,024</td></tr>` +
      `<tr><td class="k">Softmax over keys (inner)</td><td>L = ${nf(S.L)}</td><td>${S.mode === 'static' ? (smStaticOk ? ok : lp) : lp}</td><td>${S.mode === 'static' ? `static L=${nf(S.L)} ${smStaticOk ? '≤' : '>'} 1,024 INNER threshold` : 'unbounded s0 cannot be proven ≤ 1,024, so a loop is emitted'}</td></tr>` +
      `<tr><td class="k">Softmax, symbolic max=512</td><td>L ≤ 512</td><td>${ok}</td><td>explicit upper bound lets the ≤ 1,024 check pass</td></tr>` +
      `<tr><td class="k">Non-inner / outer reduction</td><td>rnumel</td><td>${lp}</td><td>stricter threshold <b>64</b>; also requires equal power-of-2 bounds (unless OUTER_TINY)</td></tr>`;

    $('sg-red-note').innerHTML =
      `<b>Register budget &amp; Inductor multipliers:</b> Persistent reductions keep the row in registers/SMEM for a single pass. If <code>rnumel</code> exceeds the threshold (or register budget), Inductor falls back to a looped multi-pass reduction with spill/reload. In <code>choices.py</code>, <code>cooperative_reduction</code> scales the threshold by <code>32 // min(hint, 32)</code>, and <code>config.triton.multi_kernel</code> scales it by <b>×16</b> (benchmarking both).`;

    // Graphs, sliding window & branches.
    const sides = new Set(BUCKET_L.map(l => (l > THRESH ? 'hi' : 'lo'))).size;
    const nStatic = Math.min(BUCKET_L.length, 8), nSym = S.branch === 'on' ? sides : 1;
    const taken = S.L > THRESH;
    $('sg-graphs').innerHTML =
      `<div class="mini-card"><b>Graphs for L ∈ {${BUCKET_L.join(', ')}}</b><span>Static: <strong>${nStatic}</strong> compiled graphs (one per shape, limit 8). Symbolic: <strong>${nSym}</strong>${S.branch === 'on' ? ' (two ranges: 64..512 and 640..2048)' : ' (one graph for all L)'}.</span></div>` +
      `<div class="mini-card"><b>What happens to the branch</b><span>${S.branch === 'off'
        ? 'No threshold branch in model code. Tensor-value checks or unbacked <code>reshape(B, L // 2, ...)</code> still graph-break.'
        : S.mode === 'static'
          ? `Resolved at trace time: L=${nf(S.L)} so <code>L &gt; ${THRESH}</code> is <strong>${taken}</strong>. No branch remains in the graph (window mask applied only when needed).`
          : `Dynamo follows the <strong>${taken}</strong> path, installs guard <code>s0 ${taken ? '&gt;' : '≤'} ${THRESH}</code>, and compiles a second graph for the other side (e.g. sliding-window ranges 64..512 vs 640..2048).`}</span></div>`;

    $('sg-br-note').innerHTML = S.branch === 'on'
      ? `<b>Guard vs graph break:</b> A shape check like <code>if L &gt; ${THRESH}</code> (e.g. switching sliding-window attention on past the window size) creates a <strong>guard</strong> and two symbolic graphs (64..512 and 640..2048) — it does <em>not</em> graph-break. By contrast, a data-dependent branch (tensor value) or unbacked <code>reshape(B, L // 2, ...)</code> forces a <strong>graph break</strong>, which kills both fusion and CUDA Graph capture across the break.`
      : `<b>Guards &amp; unbacked shapes:</b> With no branch active, one symbolic graph covers all 4 bucket lengths. If model code adds <code>reshape(B, L // 2, ...)</code> on a symbolic <code>L</code>, Dynamo guards on divisibility (<code>L % 2 == 0</code>) — or graph-breaks if <code>L</code> comes from a tensor value, killing fusion and CUDA Graph capture.`;

    // Model parameters & hardware cards.
    const heads = S.D / 64; // illustrative head_dim=64
    const kvHeads = Math.max(1, heads / 4); // illustrative 4:1 GQA
    const winLabel = S.branch === 'on' && S.L > THRESH ? `window=${THRESH} mask active` : 'full causal mask (or no window)';
    $('sg-const').innerHTML =
      `<div class="mini-card"><b>Hidden size D = ${nf(S.D)}</b><span>FFN width <code>${nf(4 * S.D)}</code>. Multiple of 8 FP16 elements → 16 B vector loads (unaligned D falls back to scalar loads).</span></div>` +
      `<div class="mini-card"><b>Attention &amp; window mask</b><span>Illustrative <code>head_dim=64</code>, <code>${nf(heads)}</code> Q heads (<code>${nf(kvHeads)}</code> KV heads at 4:1 GQA) set grid <code>(B, H, q_tiles)</code>; ${winLabel}.</span></div>` +
      `<div class="mini-card"><b>${S.gpu} hardware &amp; SMEM</b><span>${g.arch}; <strong>${nf(g.sm)}</strong> SMs, <strong>${nf(g.smem)} KB</strong> shared mem/SM, ${nf(g.bw)} GB/s, ${nf(g.tf, 1)} dense FP16 TFLOPS.</span></div>` +
      `<div class="mini-card"><b>dtype &amp; Tensor Cores</b><span>${g.dtypes}. Lower precision shrinks weights &amp; HBM bytes, shifting the roofline ridge right.</span></div>`;
  }

  initSeg('sg-gpu', Object.keys(GPUS).map(v => ({ v, l: v })), v => { S.gpu = v; render(); });
  initSeg('sg-mode', [{ v: 'static', l: 'Static (dynamic=False)' }, { v: 'symbolic', l: 'Symbolic (dynamic=True)' }], v => { S.mode = v; render(); });
  initSeg('sg-b', [1, 4, 16, 64].map(v => ({ v, l: String(v) })), v => { S.B = v; render(); });
  initSeg('sg-l', [8, 64, 512, 2048].map(v => ({ v, l: String(v) })), v => { S.L = v; render(); });
  initSeg('sg-d', [768, 2048, 4096].map(v => ({ v, l: String(v) })), v => { S.D = v; render(); });
  initSeg('sg-br', [{ v: 'off', l: 'No branch' }, { v: 'on', l: `if L > ${THRESH}` }], v => { S.branch = v; render(); });

  render();
  window.addEventListener('learn:theme', render);
})();
