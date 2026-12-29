/* Deep-dive script for semantic-caching/index.html */
(() => {
  'use strict';

  const { q, esc, metrics, arrow, fitText, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== 01: FOUR CACHES MAP ==================== */
  function drawCaches() {
    const svg = q('#caches-svg');
    clear(svg);
    const W = 820, H = 228;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // User question box
    R(svg, 16, 62, 114, 68, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 9 });
    T(svg, 73, 91, 'User question', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--ink)' });
    T(svg, 73, 110, 'after login', { 'text-anchor': 'middle', style: 'font-size:11px;fill:var(--muted)' });
    arrow(svg, [[132, 96], [160, 96]], 'stroke:var(--muted);stroke-width:1.5');

    // Group 1: BEFORE the model is called
    R(svg, 162, 16, 326, 160, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.3;stroke-dasharray:5 3', { rx: 10 });
    T(svg, 325, 36, 'BEFORE the model is called', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 325, 52, 'Hit = skip the whole LLM call', { 'text-anchor': 'middle', style: 'font-size:11px;fill:var(--muted)' });

    R(svg, 176, 64, 132, 66, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.6', { rx: 9 });
    T(svg, 242, 92, '1. Exact cache', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--good)' });
    T(svg, 242, 111, 'same words / key', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    arrow(svg, [[310, 97], [340, 97]], 'stroke:var(--muted);stroke-width:1.5');
    T(svg, 325, 89, 'miss', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--muted)' });

    R(svg, 342, 64, 134, 66, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.6', { rx: 9 });
    T(svg, 409, 92, '2. Semantic cache', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 409, 111, 'same meaning & scope', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });
    T(svg, 325, 156, 'Hits return cached text without calling the model', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    // Miss arrow into Model call
    arrow(svg, [[490, 97], [522, 97]], 'stroke:var(--muted);stroke-width:1.6');
    T(svg, 506, 89, 'miss', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--muted)' });

    // Group 2: INSIDE every model call (no fallback arrow between 3 and 4)
    R(svg, 524, 16, 280, 160, 'fill:var(--surface);stroke:var(--blue);stroke-width:1.3;stroke-dasharray:5 3', { rx: 10 });
    T(svg, 664, 36, 'INSIDE every model call', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--blue)' });
    T(svg, 664, 52, 'Model runs; reuses past work', { 'text-anchor': 'middle', style: 'font-size:11px;fill:var(--muted)' });

    R(svg, 540, 64, 248, 46, 'fill:color-mix(in srgb,var(--blue) 14%,var(--surface));stroke:var(--blue);stroke-width:1.6', { rx: 8 });
    T(svg, 664, 84, '3. Prompt cache', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--blue)' });
    T(svg, 664, 101, 'unchanged input prefix', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    R(svg, 540, 118, 248, 46, 'fill:color-mix(in srgb,var(--amber) 14%,var(--surface));stroke:var(--amber);stroke-width:1.6', { rx: 8 });
    T(svg, 664, 138, '4. KV cache', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--amber)' });
    T(svg, 664, 155, 'earlier tokens, every call', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    T(svg, W / 2, 206, 'Exact and semantic misses reach the model; prompt and KV caches run inside every model call.', {
      'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:700;fill:var(--muted)'
    });
  }

  /* ==================== 02: HOW SEMANTIC CACHING WORKS ==================== */
  function drawSemFlow() {
    const svg = q('#sem-flow-svg');
    clear(svg);
    const W = 860, H = 264;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const steps = [
      { x: 16, w: 126, t: '1. Check scope', sub: 'entitlement scope', fill: 'color-mix(in srgb,var(--rose) 11%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)' },
      { x: 166, w: 124, t: '2. Embed text', sub: 'words → numbers', fill: 'var(--surface-2)', stroke: 'var(--line)', tc: 'var(--ink)' },
      { x: 314, w: 136, t: '3. Nearest match', sub: 'same scope & ver.', fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)' },
      { x: 474, w: 146, t: '4. Score ≥ cutoff?', sub: 'all exact checks', fill: 'color-mix(in srgb,var(--amber) 13%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)' }
    ];

    const y = 78, h = 68;
    steps.forEach((s, i) => {
      if (i > 0) arrow(svg, [[steps[i - 1].x + steps[i - 1].w + 2, y + h / 2], [s.x - 2, y + h / 2]], 'stroke:var(--muted);stroke-width:1.5');
      R(svg, s.x, y, s.w, h, `fill:${s.fill};stroke:${s.stroke};stroke-width:1.6`, { rx: 9 });
      const tt = T(svg, s.x + s.w / 2, y + 29, s.t, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${s.tc}` });
      const st = T(svg, s.x + s.w / 2, y + 48, s.sub, { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });
      fitText(tt, s.w - 10, 10);
      fitText(st, s.w - 10, 10);
    });

    // Hit branch (top right)
    arrow(svg, [[622, 98], [652, 52]], 'stroke:var(--good);stroke-width:1.7');
    R(svg, 654, 16, 190, 72, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.8', { rx: 9 });
    T(svg, 749, 39, 'YES → Hit', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--good)' });
    T(svg, 749, 57, 'policy / definition text', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--ink)' });
    T(svg, 749, 73, 'tagged with source version', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    // Miss branch (bottom right)
    arrow(svg, [[622, 126], [652, 152]], 'stroke:var(--muted);stroke-width:1.7');
    R(svg, 654, 106, 190, 114, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 9 });
    T(svg, 749, 128, 'NO → Miss', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--ink)' });
    T(svg, 749, 146, 'call model + tools for', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });
    T(svg, 749, 160, 'any data numbers', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });
    R(svg, 666, 170, 166, 38, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.3', { rx: 7 });
    T(svg, 749, 187, 'Output checks pass?', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 749, 201, 'save only if passed', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    T(svg, W / 2, 246, 'Never cache a failure, denial, or error. Data numbers still run a tool this turn and pass post-check.', {
      'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--muted)'
    });
  }

  /* ==================== 03: INTERACTIVE THRESHOLD SLIDER ==================== */
  const PAIRS = [
    {
      a: 'What is our P/E formula?',
      b: 'How do we calculate price-to-earnings?',
      score: 0.96, same: true,
      why: 'Same policy definition, just reworded.'
    },
    {
      a: 'Policy limit for Fund A?',
      b: 'Policy limit for Fund B?',
      score: 0.94, same: false,
      why: 'One swapped letter (Fund A vs. B) — wrong fund answer!'
    },
    {
      a: 'When does a write need maker-checker approval?',
      b: 'Which changes require a second reviewer?',
      score: 0.93, same: true,
      why: 'Same governance rule, different phrasing.'
    },
    {
      a: 'Holiday trading hours for 2024?',
      b: 'Holiday trading hours for 2025?',
      score: 0.91, same: false,
      why: 'Different year — stale schedule served as current!'
    },
    {
      a: 'What does Exposure mean in Credit Risk?',
      b: 'Define Credit Risk exposure.',
      score: 0.89, same: true,
      why: 'Same division and same definition.'
    },
    {
      a: 'What is Exposure in Markets?',
      b: 'What is Exposure in Credit Risk?',
      score: 0.87, same: false,
      why: 'Different division sense (notional vs. exposure at default, EAD).'
    },
    {
      a: 'Can external customers use this chatbot?',
      b: 'Is this bot open to retail clients?',
      score: 0.84, same: true,
      why: 'Same scope rule, plain synonyms.'
    },
    {
      a: 'Can I delete an audit record?',
      b: 'Can I read an audit record?',
      score: 0.82, same: false,
      why: 'Opposite action — dangerous permission confusion!'
    }
  ];

  const slider = q('#thr-range');
  const thrOut = q('#thr-val');

  const BAR_MIN = 0.75, BAR_MAX = 1.00;
  const barPct = v => Math.max(0, Math.min(100, ((v - BAR_MIN) / (BAR_MAX - BAR_MIN)) * 100));

  function renderThreshold() {
    const t = parseFloat(slider.value);
    const cutPct = barPct(t);
    thrOut.textContent = t.toFixed(2);

    let trueHits = 0, missed = 0, wrongHits = 0;
    const rows = PAIRS.map(p => {
      const hit = p.score >= t;
      let cls = '', badge = 'MISS';
      if (hit && p.same) { trueHits++; cls = 'is-hit'; badge = 'GOOD HIT'; }
      else if (hit && !p.same) { wrongHits++; cls = 'is-wrong'; badge = 'WRONG HIT'; }
      else if (!hit && p.same) { missed++; cls = 'is-miss'; badge = 'MISSED'; }
      else { cls = 'is-blocked'; badge = 'BLOCKED ✓'; }
      return `<div class="thr-row ${cls}">` +
        `<div class="thr-q"><b>“${esc(p.a)}” ↔ “${esc(p.b)}”</b><small>${esc(p.why)}</small></div>` +
        `<div class="thr-score"><span>Score ${p.score.toFixed(2)}</span><div class="thr-bar"><i style="width:${barPct(p.score).toFixed(1)}%"></i><span class="thr-cut" style="left:${cutPct.toFixed(1)}%" aria-hidden="true"></span></div></div>` +
        `<div class="thr-pill">${badge}</div>` +
      `</div>`;
    });

    metrics('#thr-stats', [
      [`${trueHits} / 4`, 'Good hits (saved calls)', trueHits >= 3 ? 'good' : 'warn'],
      [`${missed} / 4`, 'Missed repeats (paid again)', missed > 1 ? 'warn' : ''],
      [`${wrongHits} / 4`, 'Dangerous wrong hits', wrongHits > 0 ? 'bad' : 'good']
    ]);

    q('#thr-list').innerHTML = rows.join('');
  }

  slider.addEventListener('input', renderThreshold);
  q('#thr-reset').onclick = () => { slider.value = '0.90'; renderThreshold(); };
  renderThreshold();

  /* ==================== 04: EXPIRY & ACCESS SCOPE ==================== */
  function drawScopeExpiry() {
    const svg = q('#scope-svg');
    clear(svg);
    const W = 820, H = 282;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Left panel: Access scope isolation
    R(svg, 16, 16, 384, 248, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.3', { rx: 12 });
    T(svg, 208, 42, '1. CHECK ACCESS FIRST, THEN SEARCH', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--rose)' });

    R(svg, 112, 56, 192, 32, 'fill:var(--surface);stroke:var(--rose);stroke-width:1.4', { rx: 7 });
    T(svg, 208, 76, 'Caller SSO + entitlement', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--ink)' });

    arrow(svg, [[156, 88], [108, 118]], 'stroke:var(--good);stroke-width:1.5');
    arrow(svg, [[260, 88], [308, 118]], 'stroke:var(--amber);stroke-width:1.5');

    R(svg, 26, 120, 168, 76, 'fill:var(--surface);stroke:var(--good);stroke-width:1.4', { rx: 8 });
    const s1 = T(svg, 110, 142, 'Scope A: AM, fund list 1', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--good)' });
    fitText(s1, 156, 9.5);
    T(svg, 110, 161, 'Policy text · source ver.', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
    T(svg, 110, 178, 'Data #: tool this turn', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    L(svg, 208, 118, 208, 198, 'stroke:var(--rose);stroke-width:2;stroke-dasharray:4 3');

    R(svg, 222, 120, 168, 76, 'fill:var(--surface);stroke:var(--amber);stroke-width:1.4', { rx: 8 });
    const s2 = T(svg, 306, 142, 'Scope B: AM, fund list 2', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--amber)' });
    fitText(s2, 156, 9.5);
    T(svg, 306, 161, 'Policy text · source ver.', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
    T(svg, 306, 178, 'Data #: tool this turn', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    T(svg, 208, 224, 'Same division can have different access scopes.', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--ink)' });
    T(svg, 208, 241, 'No match can ever cross the dashed wall.', { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });

    // Right panel: Expiry & invalidation
    R(svg, 420, 16, 384, 248, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.3', { rx: 12 });
    T(svg, 612, 42, '2. EXPIRY & INSTANT INVALIDATION', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--accent)' });

    R(svg, 436, 62, 162, 54, 'fill:var(--surface);stroke:var(--good);stroke-width:1.4', { rx: 8 });
    T(svg, 517, 84, 'Morning (v3)', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--good)' });
    T(svg, 517, 101, 'policy_v3 · TTL 24h', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    L(svg, 612, 56, 612, 132, 'stroke:var(--rose);stroke-width:2.2');
    R(svg, 568, 134, 88, 22, 'fill:color-mix(in srgb,var(--rose) 12%,var(--surface));stroke:var(--rose);stroke-width:1.1', { rx: 11 });
    T(svg, 612, 149, 'Noon: v4', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--rose)' });

    R(svg, 626, 62, 162, 54, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.4', { rx: 8 });
    T(svg, 707, 84, 'After flush (v4)', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--accent)' });
    T(svg, 707, 101, 'policy_v4 · fresh', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    R(svg, 434, 168, 356, 80, 'fill:var(--surface);stroke:var(--line);stroke-width:1.1', { rx: 8 });
    T(svg, 612, 188, 'Clear cached answers when any of these happen:', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--ink)' });
    T(svg, 612, 207, '• Time to live (TTL) runs out · Policy ver. or as_of changes', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
    T(svg, 612, 225, '• Doc permission change · System prompt or model change', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
  }

  /* ==================== 05A: MODEL ROUTING SPLIT ==================== */
  function drawRouteCost() {
    const svg = q('#route-cost-svg');
    clear(svg);
    const W = 820, H = 152;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 20, 44, 190, 62, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 10 });
    T(svg, 115, 70, '46,000 misses / day', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--ink)' });
    T(svg, 115, 89, 'after 54,000 cache hits', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    arrow(svg, [[212, 65], [274, 42]], 'stroke:var(--good);stroke-width:1.8');
    arrow(svg, [[212, 85], [274, 108]], 'stroke:var(--accent);stroke-width:1.8');

    R(svg, 276, 16, 152, 50, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.5', { rx: 9 });
    T(svg, 352, 37, 'Easy / common', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--good)' });
    T(svg, 352, 54, '10,000 calls', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    arrow(svg, [[430, 41], [478, 41]], 'stroke:var(--good);stroke-width:1.6');

    R(svg, 480, 16, 320, 50, 'fill:var(--surface);stroke:var(--good);stroke-width:1.5', { rx: 9 });
    T(svg, 640, 37, 'Smaller model ($0.08 each)', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--good)' });
    T(svg, 640, 54, '10,000 × $0.08 = $800 / day', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    R(svg, 276, 84, 152, 50, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.5', { rx: 9 });
    T(svg, 352, 105, 'Hard / unusual', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--accent)' });
    T(svg, 352, 122, '36,000 calls', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    arrow(svg, [[430, 109], [478, 109]], 'stroke:var(--accent);stroke-width:1.6');

    R(svg, 480, 84, 320, 50, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.5', { rx: 9 });
    T(svg, 640, 105, 'More capable model ($0.40 each)', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 640, 122, '36,000 × $0.40 = $14,400 / day', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
  }

  /* ==================== 05B: COST WATERFALL ==================== */
  function drawCostWaterfall() {
    const svg = q('#sc-waterfall-svg');
    clear(svg);
    const W = 860, H = 330;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const ml = 62, mr = 166, mt = 32, mb = 78;
    const pw = W - ml - mr, ph = H - mt - mb;
    const maxV = 44000;
    const yOf = v => mt + ph * (1 - v / maxV);

    [0, 10000, 20000, 30000, 40000].forEach(v => {
      const y = yOf(v);
      L(svg, ml, y, W - mr, y, 'stroke:var(--line);stroke-width:1');
      T(svg, ml - 10, y + 4, v === 0 ? '$0' : `$${v / 1000}k`, { 'text-anchor': 'end', style: 'font-size:10.5px;fill:var(--muted)' });
    });

    const bars = [
      { label: 'Today', sub: '100k × $0.40', top: 40000, bot: 0, val: '$40,000', fill: 'color-mix(in srgb,var(--rose) 22%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)', kind: 'total' },
      { label: 'Cache 90% repeats', sub: '54k free (−$21.6k)', top: 40000, bot: 18400, val: '−$21,600', fill: 'color-mix(in srgb,var(--blue) 22%,var(--surface))', stroke: 'var(--blue)', tc: 'var(--blue)', kind: 'drop' },
      { label: 'Cache only', sub: '46k × $0.40 (−54%)', top: 18400, bot: 0, val: '$18,400', fill: 'color-mix(in srgb,var(--amber) 22%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)', kind: 'total' },
      { label: 'Route 10k easy', sub: '$0.40 → $0.08', top: 18400, bot: 15200, val: '−$3,200', fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)', kind: 'drop-below' },
      { label: 'New daily bill', sub: '36k big + 10k small', top: 15200, bot: 0, val: '$15,200', val2: '−62%', fill: 'color-mix(in srgb,var(--good) 24%,var(--surface))', stroke: 'var(--good)', tc: 'var(--good)', kind: 'total-in' }
    ];

    const step = pw / bars.length;
    const bw = Math.min(96, step - 26);

    bars.forEach((b, i) => {
      if (i < bars.length - 1) {
        const x1 = ml + i * step + (step + bw) / 2;
        const x2 = ml + (i + 1) * step + (step - bw) / 2;
        const cy = yOf(b.kind.startsWith('total') ? b.top : b.bot);
        L(svg, x1, cy, x2, cy, 'stroke:var(--muted);stroke-width:1.1;stroke-dasharray:3 3');
      }
    });

    bars.forEach((b, i) => {
      const x = ml + i * step + (step - bw) / 2;
      const y1 = yOf(b.top), y2 = yOf(b.bot);
      const bh = Math.max(4, y2 - y1);
      R(svg, x, y1, bw, bh, `fill:${b.fill};stroke:${b.stroke};stroke-width:1.8`, { rx: 6 });

      if (b.kind === 'total-in') {
        T(svg, x + bw / 2, y1 + 26, b.val, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${b.tc}` });
        T(svg, x + bw / 2, y1 + 43, b.val2, { 'text-anchor': 'middle', style: `font-size:10.5px;font-weight:700;fill:${b.tc}` });
      } else if (b.kind === 'drop-below') {
        T(svg, x + bw / 2, y2 + 16, b.val, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${b.tc}` });
      } else if (b.kind === 'drop') {
        T(svg, x + bw / 2, y1 + bh / 2 + 4, b.val, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${b.tc}` });
      } else {
        T(svg, x + bw / 2, y1 - 8, b.val, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${b.tc}` });
      }

      T(svg, x + bw / 2, mt + ph + 20, b.label, { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--ink)' });
      T(svg, x + bw / 2, mt + ph + 35, b.sub, { 'text-anchor': 'middle', style: 'font-size:9.5px;fill:var(--muted)' });
    });

    const ty = yOf(16000);
    L(svg, ml, ty, W - mr + 6, ty, 'stroke:var(--rose);stroke-width:1.6;stroke-dasharray:6 4');
    R(svg, W - mr + 8, ty - 20, 148, 38, 'fill:var(--surface);stroke:var(--rose);stroke-width:1.2', { rx: 8 });
    T(svg, W - mr + 82, ty - 4, '60% target: $16k', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--rose)' });
    T(svg, W - mr + 82, ty + 11, 'all 60k repeats free', { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });

    T(svg, W / 2, H - 16, 'Caching alone stops above $16k at 90% hits ($18.4k); routing 10k easy calls reaches $15.2k (−62%).', {
      'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--muted)'
    });
  }

  function drawAll() {
    drawCaches();
    drawSemFlow();
    drawScopeExpiry();
    drawRouteCost();
    drawCostWaterfall();
  }
  drawAll();

  window.addEventListener('learn:theme', drawAll);

  SD.finish();
})();
