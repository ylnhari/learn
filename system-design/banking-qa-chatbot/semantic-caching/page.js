/* Deep-dive script for semantic-caching/index.html */
(() => {
  'use strict';

  const { q, esc, metrics, arrow, fitText, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== 01: FOUR CACHES MAP ==================== */
  function drawCaches() {
    const svg = q('#caches-svg');
    clear(svg);
    const W = 820, H = 242;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // User question box
    R(svg, 12, 62, 112, 72, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 9 });
    T(svg, 68, 93, 'User question', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--ink)' });
    T(svg, 68, 113, 'after login', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    arrow(svg, [[126, 98], [150, 98]], 'stroke:var(--muted);stroke-width:1.5');

    // Group 1: BEFORE the model is called
    R(svg, 152, 14, 342, 178, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.3;stroke-dasharray:5 3', { rx: 10 });
    T(svg, 323, 36, 'BEFORE the model is called', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--accent)' });
    T(svg, 323, 54, 'Hit = skip the whole LLM call', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    R(svg, 164, 66, 138, 74, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.6', { rx: 9 });
    T(svg, 233, 96, '1. Exact cache', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--good)' });
    T(svg, 233, 116, 'same words / key', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    arrow(svg, [[304, 103], [342, 103]], 'stroke:var(--muted);stroke-width:1.5');
    T(svg, 323, 93, 'miss', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--muted)' });

    R(svg, 344, 66, 138, 74, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.6', { rx: 9 });
    T(svg, 413, 92, '2. Semantic cache', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--accent)' });
    T(svg, 413, 110, 'same meaning', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 413, 126, '& scope', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 323, 161, 'Hits return cached text', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 323, 177, 'without calling the model', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    // Miss arrow into Model call
    arrow(svg, [[496, 103], [534, 103]], 'stroke:var(--muted);stroke-width:1.6');
    T(svg, 515, 93, 'miss', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--muted)' });

    // Group 2: INSIDE every model call (no fallback arrow between 3 and 4)
    R(svg, 536, 14, 272, 178, 'fill:var(--surface);stroke:var(--blue);stroke-width:1.3;stroke-dasharray:5 3', { rx: 10 });
    T(svg, 672, 36, 'INSIDE every model call', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--blue)' });
    T(svg, 672, 54, 'Model runs; reuses past work', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    R(svg, 550, 66, 244, 52, 'fill:color-mix(in srgb,var(--blue) 14%,var(--surface));stroke:var(--blue);stroke-width:1.6', { rx: 8 });
    T(svg, 672, 88, '3. Prompt cache', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--blue)' });
    T(svg, 672, 107, 'unchanged input prefix', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    R(svg, 550, 126, 244, 52, 'fill:color-mix(in srgb,var(--amber) 14%,var(--surface));stroke:var(--amber);stroke-width:1.6', { rx: 8 });
    T(svg, 672, 148, '4. KV cache', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--amber)' });
    T(svg, 672, 167, 'earlier tokens, every call', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    T(svg, W / 2, 220, 'Exact and semantic misses reach the model; prompt and KV caches run inside every model call.', {
      'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--muted)'
    });
  }

  /* ==================== 02: HOW SEMANTIC CACHING WORKS ==================== */
  function drawSemFlow() {
    const svg = q('#sem-flow-svg');
    clear(svg);
    const W = 860, H = 270;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const steps = [
      { x: 12, w: 142, t: '1. Check scope', sub: 'entitlement scope', fill: 'color-mix(in srgb,var(--rose) 11%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)' },
      { x: 170, w: 126, t: '2. Embed text', sub: 'words → numbers', fill: 'var(--surface-2)', stroke: 'var(--line)', tc: 'var(--ink)' },
      { x: 312, w: 144, t: '3. Nearest match', sub: 'same scope & ver.', fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)' },
      { x: 472, w: 154, t: '4. Score ≥ cutoff?', sub: 'and all 4 checks', fill: 'color-mix(in srgb,var(--amber) 13%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)' }
    ];

    const y = 78, h = 74;
    steps.forEach((s, i) => {
      if (i > 0) arrow(svg, [[steps[i - 1].x + steps[i - 1].w + 2, y + h / 2], [s.x - 2, y + h / 2]], 'stroke:var(--muted);stroke-width:1.5');
      R(svg, s.x, y, s.w, h, `fill:${s.fill};stroke:${s.stroke};stroke-width:1.6`, { rx: 9 });
      const tt = T(svg, s.x + s.w / 2, y + 30, s.t, { 'text-anchor': 'middle', style: `font-size:12.5px;font-weight:800;fill:${s.tc}` });
      const st = T(svg, s.x + s.w / 2, y + 52, s.sub, { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });
      fitText(tt, s.w - 10, 12);
      fitText(st, s.w - 10, 12);
    });

    // Hit branch (top right)
    arrow(svg, [[628, 102], [650, 56]], 'stroke:var(--good);stroke-width:1.7');
    R(svg, 652, 14, 196, 82, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.8', { rx: 9 });
    T(svg, 750, 38, 'YES → Hit', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--good)' });
    T(svg, 750, 57, 'policy / definition text', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--ink)' });
    T(svg, 750, 76, 'tagged: source version', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });

    // Miss branch (bottom right)
    arrow(svg, [[628, 130], [650, 158]], 'stroke:var(--muted);stroke-width:1.7');
    R(svg, 652, 108, 196, 124, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 9 });
    T(svg, 750, 131, 'NO → Miss', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--ink)' });
    T(svg, 750, 150, 'call model + tools for', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });
    T(svg, 750, 167, 'any data numbers', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });
    R(svg, 662, 177, 176, 46, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.3', { rx: 7 });
    T(svg, 750, 197, 'Output checks pass?', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 750, 214, 'save only if passed', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });

    T(svg, W / 2, 254, 'Never cache a failure, denial, or error. Data numbers still run a tool this turn and pass post-check.', {
      'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:700;fill:var(--muted)'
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
    const W = 820, H = 296;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Left panel: Access scope isolation
    R(svg, 12, 14, 390, 268, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.3', { rx: 12 });
    T(svg, 207, 40, '1. CHECK ACCESS FIRST, THEN SEARCH', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--rose)' });

    R(svg, 92, 54, 230, 36, 'fill:var(--surface);stroke:var(--rose);stroke-width:1.4', { rx: 7 });
    T(svg, 207, 76, 'Caller SSO + entitlement', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--ink)' });

    arrow(svg, [[156, 90], [110, 116]], 'stroke:var(--good);stroke-width:1.5');
    arrow(svg, [[258, 90], [304, 116]], 'stroke:var(--amber);stroke-width:1.5');

    R(svg, 22, 118, 176, 88, 'fill:var(--surface);stroke:var(--good);stroke-width:1.4', { rx: 8 });
    const s1 = T(svg, 110, 139, 'Scope A: AM', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--good)' });
    fitText(s1, 166, 12);
    T(svg, 110, 156, 'fund list 1', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--good)' });
    T(svg, 110, 176, 'Policy text + ver.', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 110, 194, 'Data #: tool this turn', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    L(svg, 207, 116, 207, 208, 'stroke:var(--rose);stroke-width:2;stroke-dasharray:4 3');

    R(svg, 216, 118, 176, 88, 'fill:var(--surface);stroke:var(--amber);stroke-width:1.4', { rx: 8 });
    const s2 = T(svg, 304, 139, 'Scope B: AM', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--amber)' });
    fitText(s2, 166, 12);
    T(svg, 304, 156, 'fund list 2', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--amber)' });
    T(svg, 304, 176, 'Policy text + ver.', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 304, 194, 'Data #: tool this turn', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    T(svg, 207, 234, 'Same division can have different access scopes.', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--ink)' });
    T(svg, 207, 255, 'No match can ever cross the dashed wall.', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    // Right panel: Expiry & invalidation
    R(svg, 418, 14, 390, 268, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.3', { rx: 12 });
    T(svg, 613, 40, '2. EXPIRY & INSTANT INVALIDATION', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--accent)' });

    R(svg, 430, 60, 172, 58, 'fill:var(--surface);stroke:var(--good);stroke-width:1.4', { rx: 8 });
    T(svg, 516, 84, 'Morning (v3)', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--good)' });
    T(svg, 516, 103, 'policy_v3 · TTL 24h', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    L(svg, 613, 56, 613, 132, 'stroke:var(--rose);stroke-width:2.2');
    R(svg, 563, 132, 100, 26, 'fill:color-mix(in srgb,var(--rose) 12%,var(--surface));stroke:var(--rose);stroke-width:1.1', { rx: 13 });
    T(svg, 613, 149, 'Noon: v4', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--rose)' });

    R(svg, 624, 60, 172, 58, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.4', { rx: 8 });
    T(svg, 710, 84, 'After flush (v4)', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--accent)' });
    T(svg, 710, 103, 'policy_v4 · fresh', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    R(svg, 428, 170, 370, 100, 'fill:var(--surface);stroke:var(--line);stroke-width:1.1', { rx: 8 });
    T(svg, 613, 192, 'Clear cached answers when any happen:', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:700;fill:var(--ink)' });
    T(svg, 613, 212, '• Time to live (TTL) runs out', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 613, 231, '• Policy ver. or as_of changes', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
    T(svg, 613, 250, '• Doc perm., prompt, or model changes', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
  }

  /* ==================== 05A: MODEL ROUTING SPLIT ==================== */
  function drawRouteCost() {
    const svg = q('#route-cost-svg');
    clear(svg);
    const W = 820, H = 156;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 16, 45, 204, 64, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.5', { rx: 10 });
    T(svg, 118, 72, '46,000 misses / day', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--ink)' });
    T(svg, 118, 92, 'after 54,000 cache hits', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    arrow(svg, [[222, 66], [270, 42]], 'stroke:var(--good);stroke-width:1.8');
    arrow(svg, [[222, 88], [270, 112]], 'stroke:var(--accent);stroke-width:1.8');

    R(svg, 272, 16, 158, 52, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.5', { rx: 9 });
    T(svg, 351, 38, 'Easy / common', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--good)' });
    T(svg, 351, 56, '10,000 calls', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    arrow(svg, [[432, 42], [476, 42]], 'stroke:var(--good);stroke-width:1.6');

    R(svg, 478, 16, 326, 52, 'fill:var(--surface);stroke:var(--good);stroke-width:1.5', { rx: 9 });
    T(svg, 641, 38, 'Smaller model ($0.08 each)', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--good)' });
    T(svg, 641, 56, '10,000 × $0.08 = $800 / day', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    R(svg, 272, 86, 158, 52, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.5', { rx: 9 });
    T(svg, 351, 108, 'Hard / unusual', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--accent)' });
    T(svg, 351, 126, '36,000 calls', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });

    arrow(svg, [[432, 112], [476, 112]], 'stroke:var(--accent);stroke-width:1.6');

    R(svg, 478, 86, 326, 52, 'fill:var(--surface);stroke:var(--accent);stroke-width:1.5', { rx: 9 });
    T(svg, 641, 108, 'More capable model ($0.40 each)', { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--accent)' });
    T(svg, 641, 126, '36,000 × $0.40 = $14,400 / day', { 'text-anchor': 'middle', style: 'font-size:12px;fill:var(--muted)' });
  }

  /* ==================== 05B: COST WATERFALL ==================== */
  function drawCostWaterfall() {
    const svg = q('#sc-waterfall-svg');
    clear(svg);
    const W = 860, H = 364;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const ml = 58, mr = 174, mt = 32, mb = 112;
    const pw = W - ml - mr, ph = H - mt - mb;
    const maxV = 44000;
    const yOf = v => mt + ph * (1 - v / maxV);

    [0, 10000, 20000, 30000, 40000].forEach(v => {
      const y = yOf(v);
      L(svg, ml, y, W - mr, y, 'stroke:var(--line);stroke-width:1');
      T(svg, ml - 10, y + 4, v === 0 ? '$0' : `$${v / 1000}k`, { 'text-anchor': 'end', style: 'font-size:12.5px;fill:var(--muted)' });
    });

    const bars = [
      { label: ['Today'], sub: ['100k × $0.40'], top: 40000, bot: 0, val: '$40,000', fill: 'color-mix(in srgb,var(--rose) 22%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)', kind: 'total' },
      { label: ['Cache 90%', 'repeats'], sub: ['54k free'], top: 40000, bot: 18400, val: '−$21,600', fill: 'color-mix(in srgb,var(--blue) 22%,var(--surface))', stroke: 'var(--blue)', tc: 'var(--blue)', kind: 'drop' },
      { label: ['Cache only'], sub: ['46k × $0.40', '(−54%)'], top: 18400, bot: 0, val: '$18,400', fill: 'color-mix(in srgb,var(--amber) 22%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)', kind: 'total' },
      { label: ['Route 10k', 'easy'], sub: ['$0.40 → $0.08'], top: 18400, bot: 15200, val: '−$3,200', fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)', kind: 'drop-below' },
      { label: ['New daily', 'bill'], sub: ['36k big +', '10k small'], top: 15200, bot: 0, val: '$15,200', val2: '−62%', fill: 'color-mix(in srgb,var(--good) 24%,var(--surface))', stroke: 'var(--good)', tc: 'var(--good)', kind: 'total-in' }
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
        T(svg, x + bw / 2, y1 + 31, b.val, { 'text-anchor': 'middle', style: `font-size:13px;font-weight:800;fill:${b.tc}` });
        T(svg, x + bw / 2, y1 + 52, b.val2, { 'text-anchor': 'middle', style: `font-size:12.5px;font-weight:700;fill:${b.tc}` });
      } else if (b.kind === 'drop-below') {
        T(svg, x + bw / 2, y2 + 20, b.val, { 'text-anchor': 'middle', style: `font-size:12.5px;font-weight:800;fill:${b.tc}` });
      } else if (b.kind === 'drop') {
        T(svg, x + bw / 2, y1 + bh / 2 + 4, b.val, { 'text-anchor': 'middle', style: `font-size:12.5px;font-weight:800;fill:${b.tc}` });
      } else {
        T(svg, x + bw / 2, y1 - 10, b.val, { 'text-anchor': 'middle', style: `font-size:13px;font-weight:800;fill:${b.tc}` });
      }

      b.label.forEach((ln, li) => {
        T(svg, x + bw / 2, mt + ph + 20 + li * 16, ln, { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:700;fill:var(--ink)' });
      });
      b.sub.forEach((ln, li) => {
        T(svg, x + bw / 2, mt + ph + 54 + li * 16, ln, { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });
      });
    });

    const ty = yOf(16000);
    L(svg, ml, ty, W - mr + 6, ty, 'stroke:var(--rose);stroke-width:1.6;stroke-dasharray:6 4');
    R(svg, W - mr + 8, ty - 24, 160, 48, 'fill:var(--surface);stroke:var(--rose);stroke-width:1.2', { rx: 8 });
    T(svg, W - mr + 88, ty - 5, '60% target: $16k', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--rose)' });
    T(svg, W - mr + 88, ty + 14, '60k repeats free', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });

    T(svg, W / 2, H - 16, 'Caching alone stops above $16k at 90% hits ($18.4k); routing 10k easy calls reaches $15.2k (−62%).', {
      'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:700;fill:var(--muted)'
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
