/* Structured-first walkthrough, methodology skills, and per-section system diagrams. Original synthetic Meridian Bank fixtures. */
(() => {
  'use strict';

  const q = s => document.querySelector(s);
  const num = (v, d = 1) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => `${num(100 * v, d)}%`;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const metrics = (sel, rows) => {
    q(sel).innerHTML = rows
      .map(([value, label, cls]) => `<div class="metric ${cls || ''}"><b>${value}</b><span>${label}</span></div>`)
      .join('');
  };

  /* ---------- generic flow diagram ---------- */
  const KIND = {
    plain: { fill: 'var(--surface-2)', stroke: 'var(--line)', ink: 'var(--ink)', sub: 'var(--muted)' },
    accent: { fill: 'var(--accent-soft)', stroke: 'var(--accent)', ink: 'var(--ink)', sub: 'var(--muted)' },
    gate: { fill: 'color-mix(in srgb,var(--rose) 12%,var(--surface))', stroke: 'var(--rose)', ink: 'var(--rose)', sub: 'var(--rose)' },
    good: { fill: 'color-mix(in srgb,var(--good) 12%,var(--surface))', stroke: 'var(--good)', ink: 'var(--good)', sub: 'var(--good)' }
  };

  function arrow(svg, pts) {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
    S('path', { d, fill: 'none', style: 'stroke:var(--muted);stroke-width:1.6' }, svg);
    const [x, y] = pts[pts.length - 1], [px, py] = pts[pts.length - 2];
    const horiz = Math.abs(x - px) > Math.abs(y - py);
    const a = horiz ? `M${x - 6},${y - 4} L${x},${y} L${x - 6},${y + 4}` : `M${x - 4},${y - 6} L${x},${y} L${x + 4},${y - 6}`;
    S('path', { d: a, fill: 'none', style: 'stroke:var(--muted);stroke-width:1.6' }, svg);
  }

  function flow(sel, nodes, opts) {
    opts = opts || {};
    const svg = typeof sel === 'string' ? q(sel) : sel;
    if (!svg) return;
    clear(svg);
    const act = new Set(opts.active || []);
    const perRow = opts.perRow || 6, bw = 110, gap = 16, bh = 64, top = 14, rowGap = 34, W = 760;
    const rows = Math.ceil(nodes.length / perRow);
    const H = top + rows * bh + (rows - 1) * rowGap + (opts.note ? 40 : 16);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const pos = nodes.map((n, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const inRow = Math.min(perRow, nodes.length - r * perRow);
      const total = inRow * bw + (inRow - 1) * gap;
      return { x: (W - total) / 2 + c * (bw + gap), y: top + r * (bh + rowGap), r };
    });
    nodes.forEach((n, i) => {
      if (i > 0) {
        const a = pos[i - 1], b = pos[i];
        if (a.r === b.r) arrow(svg, [[a.x + bw + 2, a.y + bh / 2], [b.x - 2, b.y + bh / 2]]);
        else {
          const my = a.y + bh + rowGap / 2;
          arrow(svg, [[a.x + bw / 2, a.y + bh + 2], [a.x + bw / 2, my], [b.x + bw / 2, my], [b.x + bw / 2, b.y - 2]]);
        }
      }
    });
    nodes.forEach((n, i) => {
      const k = KIND[n.k || 'plain'], p = pos[i], on = act.has(i);
      R(svg, p.x, p.y, bw, bh, `fill:${on ? 'var(--accent-soft)' : k.fill};stroke:${on ? 'var(--accent)' : k.stroke};stroke-width:${on ? 3 : 1.4}`, { rx: 9 });
      const t = T(svg, p.x + bw / 2, p.y + 27, n.t, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${k.ink}` });
      const s = T(svg, p.x + bw / 2, p.y + 48, n.sub || '', { 'text-anchor': 'middle', style: `font-size:10px;font-weight:600;fill:${k.sub}` });
      [t, s].forEach(el => {
        let fs = parseFloat(el.style.fontSize);
        while (el.getComputedTextLength && el.getComputedTextLength() > bw - 8 && fs > 9) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
      });
    });
    if (opts.note) {
      T(svg, W / 2, H - 14, opts.note, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--muted)' });
    }
  }

  window.__ui = { q, num, pct, esc, metrics, flow };

  /* ---------- fixtures ---------- */
  const HOLD = [
    { n: 'Slice A (Core)', w: 0.40, price: 160, eps: 10.0 },
    { n: 'Slice B (Quality)', w: 0.36, price: 120, eps: 5.0 },
    { n: 'Slice C (Tech)', w: 0.18, price: 108, eps: 3.0 },
    { n: 'Slice D (EPS ≤ 0)', w: 0.06, price: 48, eps: -1.2 }
  ];
  const peOf = (h, shock) => (h.eps > 0 ? h.price / (h.eps * (1 - (shock || 0))) : null);
  const COVW = HOLD.filter(h => h.eps > 0).reduce((a, h) => a + h.w, 0); // 0.94
  const screen = (thr, shock) => {
    const rows = HOLD.map(h => {
      const pe = peOf(h, shock);
      return { ...h, pe, breach: pe !== null && pe > thr };
    });
    const bw = rows.filter(r => r.breach).reduce((a, r) => a + r.w, 0);
    return { rows, bw, ofCov: bw / COVW, ofTot: bw };
  };
  const FUNDS = [
    { id: 'Fund Z', pe: 33.1 }, { id: 'Fund K', pe: 30.4 }, { id: 'Fund M', pe: 26.2 }, { id: 'Fund Y', pe: 20.89 }, { id: 'Fund R', pe: 18.7 }
  ];

  /* ==================== SECTION 03: STRUCTURED QUESTIONS END TO END ==================== */
  const SQ_Q = {
    q1: { label: '% of Fund Y above P/E 25', text: 'What % of Fund Y has a P/E above 25?', thr: 25, shock: 0, kind: 'pct' },
    q2: { label: 'Funds above P/E 30', text: 'Which funds have a P/E above 30?', thr: 30, shock: 0, kind: 'list' },
    q3: { label: 'Breach under stress', text: 'What % of Fund Y breaches P/E 25 under critical market conditions?', thr: 25, shock: 0.30, kind: 'pct' }
  };
  const SQ_STEPS = [
    { id: 1, short: '1 Resolve', node: 'Resolve terms' },
    { id: 2, short: '2 Plan', node: 'Semantic plan' },
    { id: 3, short: '3 SQL', node: 'Governed SQL' },
    { id: 4, short: '4 Validate', node: 'Validate' },
    { id: 5, short: '5 Execute', node: 'Execute' },
    { id: 6, short: '6 Answer', node: 'Answer' }
  ];
  const sq = { q: 'q1', step: 1 };

  function sqResolveRows(d) {
    const rows = [];
    if (d.kind === 'pct') rows.push(['“%”', 'unit:percent_of_weight', 'Glossary · exact']);
    if (d.kind === 'list') rows.push(['“funds”', 'entity_type:fund', 'Entity registry · exact']);
    if (d.kind === 'pct') rows.push(['“Fund Y”', 'fund:Y-001', 'Entity registry · exact']);
    rows.push(['“P/E”', 'metric:pe_ratio v3', 'Synonym map · <span class="badge t-illustrative">0.98 illustrative</span>']);
    rows.push([`“above ${d.thr}”`, `predicate pe_ratio > ${d.thr.toFixed(1)}`, 'Ratio, no unit conversion']);
    if (d.shock) rows.push(['“critical market conditions”', 'scenario:critical_market v2', 'Scenario catalog · fuzzy <span class="badge t-illustrative">0.91 illustrative</span> · EPS −30%, prices held']);
    return rows;
  }

  function sqPlan(d) {
    const p = [
      ['Metric', 'pe_ratio v3 = price ÷ eps_ttm (null when EPS ≤ 0)'],
      ['Grain', d.kind === 'list' ? 'one row per fund (fund-level harmonic aggregate)' : 'one row per holding slice, weighted by NAV weight'],
      ['Filter', `pe_ratio > ${d.thr.toFixed(1)}`],
      ['Denominator', d.kind === 'list' ? 'funds visible to the caller (entitled)' : 'covered weight only (positive EPS), coverage reported']
    ];
    if (d.shock) p.splice(1, 0, ['Scenario overlay', 'critical_market v2 · eps × (1 − 0.30) · owner Market Risk']);
    return p;
  }

  function sqSql(d) {
    if (d.kind === 'list') {
      return `SELECT fund_id, pe_ratio\nFROM   sem.fund_pe              -- semantic view, metric v3\nWHERE  as_of = DATE '2026-12-17'\n  AND  pe_ratio > ${d.thr.toFixed(1)}\n  AND  division_acl && :caller_acl  -- injected by the tool, not the LLM\nORDER  BY pe_ratio DESC\nLIMIT  500;`;
    }
    if (d.shock) {
      return `SELECT SUM(weight) FILTER (WHERE pe_stressed > ${d.thr.toFixed(1)})\n         / SUM(weight)               AS pct_of_covered\nFROM   sem.fund_holdings_pe_scenario(\n         scenario => 'critical_market', ver => 2)\nWHERE  fund_id = 'fund:Y-001'\n  AND  as_of = DATE '2026-12-17'\n  AND  pe_stressed IS NOT NULL;     -- EPS ≤ 0 excluded`;
    }
    return `SELECT SUM(weight) FILTER (WHERE pe_ratio > ${d.thr.toFixed(1)})\n         / SUM(weight)               AS pct_of_covered\nFROM   sem.fund_holdings_pe       -- semantic view, metric v3\nWHERE  fund_id = 'fund:Y-001'\n  AND  as_of = DATE '2026-12-17'\n  AND  pe_ratio IS NOT NULL;        -- EPS ≤ 0 excluded`;
  }

  const SQ_CHECKS = [
    'AST: SELECT only, one statement',
    'Reads semantic views only, never raw tables',
    'Read-only database role',
    'LIMIT ≤ 500 rows',
    'Dry-run scan <span class="badge t-illustrative">0.4 MB ≤ 50 MB illustrative cap</span>',
    'Entitlement predicate injected by the tool'
  ];

  function sqExec(d) {
    if (d.kind === 'list') {
      const hits = FUNDS.filter(f => f.pe > d.thr);
      return {
        table: `<table class="mini-tbl"><tr><th>Fund</th><th>P/E v3</th><th>&gt; ${d.thr}</th></tr>${FUNDS.map(f => `<tr><td>${f.id}</td><td>${num(f.pe, f.id === 'Fund Y' ? 2 : 1)}x</td><td>${f.pe > d.thr ? '✔' : '–'}</td></tr>`).join('')}</table>`,
        formula: `${hits.length} of ${FUNDS.length} entitled funds exceed ${d.thr}`,
        main: hits.map(f => f.id).join(', '), mainLabel: 'Funds above threshold', cov: '5 of 5 funds visible', n: hits.length
      };
    }
    const r = screen(d.thr, d.shock);
    const col = d.shock ? 'Stressed P/E' : 'P/E';
    return {
      table: `<table class="mini-tbl"><tr><th>Holding</th><th>Weight</th><th>${col}</th><th>&gt; ${d.thr}</th></tr>${r.rows.map(x => `<tr><td>${x.n}</td><td>${pct(x.w, 0)}</td><td>${x.pe === null ? 'null' : num(x.pe, 1) + 'x'}</td><td>${x.pe === null ? 'excluded' : x.breach ? '✔' : '–'}</td></tr>`).join('')}</table>`,
      formula: `Σ breaching weight ${num(r.bw * 100, 1)}% ÷ covered weight ${num(COVW * 100, 1)}% = ${num(r.ofCov * 100, 1)}%`,
      main: pct(r.ofCov, 1), mainLabel: 'Of covered weight', cov: pct(COVW, 1), n: r.rows.filter(x => x.breach).length, ofTot: r.ofTot
    };
  }

  function sqAnswer(d, e) {
    if (d.kind === 'list') {
      return `<b>${e.main}</b> have a trailing P/E above ${d.thr} (${e.n} of 5 funds you are entitled to see). Metric <code>pe_ratio v3</code>, as-of 2026-12-17, query <code>q_8841</code>.`;
    }
    return `<b>${e.main}</b> of Fund Y’s covered weight${d.shock ? ' breaches a P/E of ' + d.thr + ' under <code>critical_market v2</code> (EPS −30%)' : ' has a P/E above ' + d.thr} (<b>${pct(e.ofTot, 1)}</b> of total fund weight). Coverage ${e.cov}: Slice D has EPS ≤ 0, so v3 returns null and excludes it. As-of 2026-12-17, query <code>q_8841</code>.`;
  }

  function renderSq() {
    const d = SQ_Q[sq.q], st = sq.step;
    seg(q('#sq-q-seg'), Object.entries(SQ_Q).map(([v, o]) => ({ v, l: o.label })), sq.q, v => { sq.q = v; renderSq(); });
    seg(q('#sq-step-seg'), SQ_STEPS.map(s => ({ v: s.id, l: s.short })), st, v => { sq.step = v; renderSq(); });
    flow('#sq-svg', SQ_STEPS.map((s, i) => ({
      t: s.node, k: i === 3 ? 'gate' : i === 5 ? 'good' : i === 1 ? 'accent' : 'plain',
      sub: ['glossary + KG', 'metric catalog', 'typed / guarded', 'AST · RO · limit', 'warehouse + RLS', 'cited + versioned'][i]
    })), { active: [st - 1], note: `“${d.text}”` });

    const e = sqExec(d);
    let left = '', right = '';
    if (st === 1) {
      left = `<h4>Terms resolved before any query</h4><table class="mini-tbl"><tr><th>Phrase</th><th>Resolves to</th><th>How</th></tr>${sqResolveRows(d).map(r => `<tr><td>${r[0]}</td><td><code>${esc(r[1])}</code></td><td>${r[2]}</td></tr>`).join('')}</table>`;
      right = `<h4>Why it matters</h4><p>“%”, the threshold and the market condition are governed definitions, not model guesses. Confidence below <span class="badge t-illustrative">0.85 illustrative</span> triggers a clarifying question instead of a query.</p>`;
    } else if (st === 2) {
      left = `<h4>Semantic-layer plan</h4><table class="mini-tbl">${sqPlan(d).map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;
      right = `<h4>Why it matters</h4><p>The plan is built from catalog entries. The model chooses metric, filter and scenario; it never writes the formula.</p>`;
    } else if (st === 3) {
      left = `<h4>Governed SQL</h4><pre class="sqlbox">${esc(sqSql(d))}</pre>`;
      right = `<h4>Why it matters</h4><p>Top 80% of questions use a typed tool that fills this template. The long tail gets guarded text-to-SQL over the same semantic views.</p>`;
    } else if (st === 4) {
      left = `<h4>Validator gate</h4><ul class="chk">${SQ_CHECKS.map(c => `<li>✔ ${c}</li>`).join('')}</ul>`;
      right = `<h4>Why it matters</h4><p>A failed check returns an actionable error to the agent. It never runs a partial query.</p>`;
    } else if (st === 5) {
      left = `<h4>Executed on the warehouse</h4>${e.table}`;
      right = `<h4>Computed by the tool</h4><p><code>${e.formula}</code></p>`;
    } else {
      left = `<h4>Answer</h4><p>${sqAnswer(d, e)}</p>`;
      right = `<h4>What the model did not do</h4><p>It computed no number. Every figure traces to <code>q_8841</code> and metric version v3${d.shock ? ', scenario v2' : ''}.</p>`;
    }
    q('#sq-detail').innerHTML = left;
    q('#sq-answer').innerHTML = right;
    metrics('#sq-stats', [
      [e.main || '–', e.mainLabel || 'Result', 'good'],
      [e.cov, d.kind === 'list' ? 'Visibility' : 'Coverage', ''],
      ['v3' + (d.shock ? ' · s2' : ''), 'Metric · scenario version', ''],
      ['0.4 MB', '<span class="badge t-illustrative">Illustrative</span> Dry-run scan', '']
    ]);
  }

  /* ==================== SECTION 08: METHODOLOGY SKILLS ==================== */
  const MS = {
    stress: {
      label: 'Stress-scenario P/E screen',
      owner: 'Market Risk',
      steps: [
        { s: 'Match skill', tool: 'router', data: 'skill names + descriptions', ck: 'turn', node: 0, out: 'stress-pe-screen selected (division: Risk, AM).' },
        { s: 'Load procedure', tool: 'skill loader', data: 'SKILL.md body + references list', ck: '–', node: 1, out: 'Eight steps and allowed tools enter context; nothing else does.' },
        { s: 'Resolve scenario', tool: 'resolve_terms', data: 'scenario:critical_market v2', ck: 'step', node: 2, out: 'EPS −30% shock, prices held, owner Market Risk.' },
        { s: 'Check access', tool: 'check_access', data: 'fund:Y-001 holdings', ck: 'tool-call', node: 2, out: 'Allowed for this caller; ACL predicate attached.' },
        { s: 'Fetch methodology', tool: 'get_metric_definition + search_methodology', data: 'pe_ratio v3, stress memo §2', ck: 'tool-call', node: 2, out: 'Null when EPS ≤ 0; stressed EPS = eps × (1 − shock); cited.' },
        { s: 'Apply shock', tool: 'compute_metric (sandbox)', data: 'price ÷ (eps × (1 − shock)) per holding', ck: 'tool-call', node: 3, out: 'Stressed P/E per holding.' },
        { s: 'Screen + aggregate', tool: 'compute_metric', data: 'Σ breaching weight ÷ covered weight', ck: 'step', node: 3, out: 'Breach share of covered weight.' },
        { s: 'Review + audit', tool: 'human handoff · audit snapshot', data: 'breach share ≥ 50% → risk officer review', ck: 'HITL + snapshot', node: 4, out: 'Answer released after review when the share is high; snapshot stored.' }
      ]
    },
    exposure: {
      label: 'Counterparty exposure investigation',
      owner: 'Credit Risk',
      steps: [
        { s: 'Match skill', tool: 'router', data: 'skill names + descriptions', ck: 'turn', node: 0, out: 'exposure-investigation selected (division: Credit Risk).' },
        { s: 'Load procedure', tool: 'skill loader', data: 'SKILL.md body + references list', ck: '–', node: 1, out: 'Procedure and EAD references enter context.' },
        { s: 'Resolve “Exposure”', tool: 'resolve_terms', data: 'Credit Risk sense = EAD (Markets = notional)', ck: 'step', node: 2, out: 'Division-scoped sense chosen; no clarification needed.' },
        { s: 'Fetch methodology', tool: 'get_metric_definition', data: 'EAD = drawn + CCF × undrawn', ck: 'tool-call', node: 2, out: 'Formula, CCF table and version returned.' },
        { s: 'Query counterparties', tool: 'query tool (semantic view)', data: 'drawn, undrawn, limit by counterparty', ck: 'tool-call', node: 2, out: 'Three counterparties above a materiality floor.' },
        { s: 'Compute utilisation', tool: 'compute_metric (sandbox)', data: 'EAD ÷ limit', ck: 'step', node: 3, out: 'Utilisation per counterparty; flag above 100%.' },
        { s: 'Retrieve policy', tool: 'doc retrieval (ACL pre-filter)', data: 'limit policy §4.2 + waiver clauses', ck: 'tool-call', node: 3, out: 'Policy text with page-level citation.' },
        { s: 'Escalate + audit', tool: 'human handoff · audit snapshot', data: 'any breach → credit officer', ck: 'HITL + snapshot', node: 4, out: 'Breaches routed for approval; snapshot stored.' }
      ]
    }
  };
  const CPTY = [
    { n: 'Alpha Holdings', drawn: 80, undrawn: 40, limit: 90 },
    { n: 'Beta Corp', drawn: 50, undrawn: 100, limit: 150 },
    { n: 'Gamma Ltd', drawn: 120, undrawn: 0, limit: 130 }
  ];
  const ms = { sk: 'stress', step: 1, thr: 25, shock: 30, ccf: 5 };

  function msControls() {
    const box = q('#ms-ctl');
    if (ms.sk === 'stress') {
      box.innerHTML = `<label>P/E threshold <b id="ms-thr-v">${ms.thr}</b><input id="ms-thr" type="range" min="15" max="40" step="1" value="${ms.thr}"></label>
        <label>EPS shock <b id="ms-shock-v">−${ms.shock}%</b><input id="ms-shock" type="range" min="0" max="50" step="5" value="${ms.shock}"></label>`;
      q('#ms-thr').oninput = e => { ms.thr = +e.target.value; renderMs(true); };
      q('#ms-shock').oninput = e => { ms.shock = +e.target.value; renderMs(true); };
    } else {
      box.innerHTML = `<label>Credit conversion factor <b id="ms-ccf-v">${num(ms.ccf / 10, 1)}</b><input id="ms-ccf" type="range" min="2" max="10" step="1" value="${ms.ccf}"></label>`;
      q('#ms-ccf').oninput = e => { ms.ccf = +e.target.value; renderMs(true); };
    }
  }

  function msResult() {
    if (ms.sk === 'stress') {
      const r = screen(ms.thr, ms.shock / 100);
      const hitl = r.ofCov >= 0.5;
      return {
        main: pct(r.ofCov, 1), mainLabel: 'Of covered weight breaching', hitl,
        tbl: `<table class="mini-tbl"><tr><th>Holding</th><th>Weight</th><th>Stressed P/E</th><th>&gt; ${ms.thr}</th></tr>${r.rows.map(x => `<tr><td>${x.n}</td><td>${pct(x.w, 0)}</td><td>${x.pe === null ? 'null' : num(x.pe, 1) + 'x'}</td><td>${x.pe === null ? 'excluded' : x.breach ? '✔' : '–'}</td></tr>`).join('')}</table>`,
        line: `${num(r.bw * 100, 1)}% ÷ ${num(COVW * 100, 1)}% = ${num(r.ofCov * 100, 1)}%`,
        side: hitl ? 'Share ≥ 50%: execution pauses at a human-in-the-loop checkpoint for a risk officer.' : 'Share below 50%: answer released automatically with the audit snapshot.'
      };
    }
    const c = ms.ccf / 10;
    const rows = CPTY.map(x => { const ead = x.drawn + c * x.undrawn; return { ...x, ead, util: ead / x.limit }; });
    const br = rows.filter(x => x.util > 1);
    return {
      main: `${br.length} of ${rows.length}`, mainLabel: 'Counterparties above limit', hitl: br.length > 0,
      tbl: `<table class="mini-tbl"><tr><th>Counterparty</th><th>EAD $M</th><th>Limit $M</th><th>Utilisation</th></tr>${rows.map(x => `<tr><td>${x.n}</td><td>${num(x.ead, 1)}</td><td>${x.limit}</td><td>${num(x.util * 100, 1)}%${x.util > 1 ? ' ⚠' : ''}</td></tr>`).join('')}</table>`,
      line: `EAD = drawn + ${num(c, 1)} × undrawn; utilisation = EAD ÷ limit`,
      side: br.length ? 'A breach exists: the case goes to a credit officer through a human-in-the-loop checkpoint.' : 'No breach: answer released with the audit snapshot.'
    };
  }

  function renderMs(keepCtl) {
    const sk = MS[ms.sk];
    if (!keepCtl) msControls();
    if (q('#ms-thr-v')) q('#ms-thr-v').textContent = ms.thr;
    if (q('#ms-shock-v')) q('#ms-shock-v').textContent = '−' + ms.shock + '%';
    if (q('#ms-ccf-v')) q('#ms-ccf-v').textContent = num(ms.ccf / 10, 1);
    if (ms.step > sk.steps.length) ms.step = 1;
    seg(q('#ms-sk-seg'), Object.entries(MS).map(([v, o]) => ({ v, l: o.label })), ms.sk, v => { ms.sk = v; ms.step = 1; renderMs(); });
    seg(q('#ms-step-seg'), sk.steps.map((s, i) => ({ v: i + 1, l: `${i + 1} ${s.s}` })), ms.step, v => { ms.step = v; renderMs(true); });
    const cur = sk.steps[ms.step - 1];
    flow('#ms-svg', [
      { t: 'Router', sub: 'matches skill', k: 'plain' },
      { t: 'Skill loader', sub: 'body on demand', k: 'accent' },
      { t: 'Typed tools', sub: 'resolve · access', k: 'plain' },
      { t: 'Sandbox', sub: 'exact compute', k: 'plain' },
      { t: 'Checkpoint', sub: 'HITL · audit', k: 'gate' },
      { t: 'Answer', sub: 'cited · versioned', k: 'good' }
    ], { active: [cur.node, ...(ms.step === sk.steps.length ? [5] : [])], note: `${sk.label} · owner ${sk.owner}` });

    const r = msResult();
    const cards = sk.steps.map((s, i) => `<div class="ms-step${i + 1 === ms.step ? ' on' : ''}${i + 1 < ms.step ? ' done' : ''}"><span>${i + 1}</span><b>${s.s}</b><i>${esc(s.tool)}</i></div>`).join('');
    q('#ms-cards').innerHTML = cards;
    q('#ms-detail').innerHTML = `<h4>Step ${ms.step}: ${cur.s}</h4><table class="mini-tbl"><tr><th>Tool</th><td><code>${esc(cur.tool)}</code></td></tr><tr><th>Metric / data</th><td>${esc(cur.data)}</td></tr><tr><th>Checkpoint</th><td>${cur.ck}</td></tr><tr><th>Output</th><td>${cur.out}</td></tr></table>`;
    q('#ms-result').innerHTML = `<h4>Result so far</h4>${r.tbl}<p><code>${r.line}</code></p><p class="${r.hitl ? 'ms-hitl' : ''}">${r.side}</p>`;
    metrics('#ms-stats', [
      [r.main, r.mainLabel, 'good'],
      [r.hitl ? 'Pause' : 'Auto', 'Human-in-the-loop gate', r.hitl ? 'warn' : ''],
      [`${ms.step} / ${sk.steps.length}`, 'Procedure step', ''],
      [cur.ck, 'Checkpoint written', '']
    ]);
  }

  /* ==================== PER-SECTION SYSTEM DIAGRAMS ==================== */
  function drawFocused() {
    flow('#route-svg', [
      { t: 'Gateway', sub: 'SSO · identity', k: 'gate' },
      { t: 'Classify', sub: 'intent + scope', k: 'plain' },
      { t: 'Pick division', sub: 'from caller claims', k: 'accent' },
      { t: 'Load skills', sub: 'by description', k: 'plain' },
      { t: 'Fan out', sub: 'parallel workers', k: 'plain' },
      { t: 'Compose', sub: 'verify + cite', k: 'good' }
    ], { note: 'Orchestrator routes; division agents own the domain steps' });
    flow('#metric-svg', [
      { t: 'Metric spec', sub: 'formula · owner', k: 'plain' },
      { t: 'Review', sub: 'steward approves', k: 'gate' },
      { t: 'Catalog v3', sub: 'versioned · dated', k: 'accent' },
      { t: 'Semantic layer', sub: 'views + joins', k: 'plain' },
      { t: 'Typed tools', sub: 'get · compute', k: 'plain' },
      { t: 'Answer', sub: 'value + version', k: 'good' }
    ], { note: 'One definition feeds every tool; a new version never rewrites history' });
    flow('#skillreg-svg', [
      { t: 'Registry', sub: '32 skills', k: 'plain' },
      { t: 'Division filter', sub: 'caller sees own', k: 'gate' },
      { t: 'Names in prompt', sub: '~65 tokens each', k: 'accent' },
      { t: 'Match', sub: 'by description', k: 'plain' },
      { t: 'Load body', sub: 'on demand', k: 'plain' },
      { t: 'References', sub: 'at the step', k: 'good' }
    ], { note: 'Progressive disclosure: names first, instructions on match, references when needed' });
    flow('#toolsys-svg', [
      { t: 'Agent', sub: 'chooses a tool', k: 'plain' },
      { t: 'Tool gateway', sub: 'schema validation', k: 'accent' },
      { t: 'Identity', sub: 'caller injected', k: 'gate' },
      { t: '8 tool kinds', sub: 'typed contracts', k: 'plain' },
      { t: 'Data layer', sub: 'RLS · ACL', k: 'plain' },
      { t: 'Small result', sub: 'handle + summary', k: 'good' }
    ], { note: 'No free-form SQL on raw tables; errors tell the agent how to retry' });
    flow('#ckptstore-svg', [
      { t: 'Agent state', sub: 'messages · handles', k: 'plain' },
      { t: 'Serializer', sub: 'delta or full', k: 'plain' },
      { t: 'Encrypt', sub: 'per-tenant key', k: 'gate' },
      { t: 'Hot store', sub: 'in-memory / Redis', k: 'accent' },
      { t: 'Durable store', sub: 'Postgres', k: 'plain' },
      { t: 'Audit store', sub: 'object, immutable', k: 'good' }
    ], { note: 'Same entitlements and retention as the data the checkpoint contains' });
    flow('#acc-svg', [
      { t: 'Caller JWT', sub: 'division + role', k: 'plain' },
      { t: 'Input guard', sub: 'injection · PII', k: 'gate' },
      { t: 'Entitlement', sub: 'before any query', k: 'gate' },
      { t: 'Row / column', sub: 'filters pushed down', k: 'accent' },
      { t: 'Output guard', sub: 'PII · advice', k: 'gate' },
      { t: 'Numeric check', sub: 'tool-sourced only', k: 'good' }
    ], { note: 'Enforced in code outside the model; the model never decides access' });
  }

  /* ---------- wiring ---------- */
  const on = (id, f) => { const el = q(id); if (el) el.onclick = f; };
  on('#sq-reset', () => { sq.q = 'q1'; sq.step = 1; renderSq(); });
  on('#sq-prev', () => { sq.step = Math.max(1, sq.step - 1); renderSq(); });
  on('#sq-next', () => { sq.step = Math.min(SQ_STEPS.length, sq.step + 1); renderSq(); });
  on('#ms-reset', () => { Object.assign(ms, { sk: 'stress', step: 1, thr: 25, shock: 30, ccf: 5 }); renderMs(); });
  on('#ms-prev', () => { ms.step = Math.max(1, ms.step - 1); renderMs(true); });
  on('#ms-next', () => { ms.step = Math.min(MS[ms.sk].steps.length, ms.step + 1); renderMs(true); });

  drawFocused();
  renderSq();
  renderMs();
  window.addEventListener('learn:theme', () => { drawFocused(); renderSq(); renderMs(true); });
})();
