(() => {
  'use strict';
  const E = window.DataAccessEngine;
  const $ = id => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';
  const col = () => ({
    ink: css('--site-ink'),
    muted: css('--site-muted'),
    line: css('--site-line'),
    surf: css('--site-surface'),
    surf2: css('--site-surface-2'),
    acc: css('--site-accent'),
    good: css('--good'),
    bad: css('--bad'),
    warn: css('--warn'),
    dense: css('--dense'),
    sparse: css('--sparse')
  });

  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (v, d = 0) => nf(100 * v, d) + '%';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const trunc = (s, n) => {
    if (s.length <= n) return s;
    const cut = s.slice(0, n - 1);
    const sp = cut.lastIndexOf(' ');
    return (sp > n * 0.5 ? cut.slice(0, sp) : cut).trimEnd() + '…';
  };

  const svgEl = (tag, attrs, parent, text) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };

  function seg(id, opts, init, cb) {
    const box = $(id);
    box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.l;
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => {
        [...box.children].forEach(c => c.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true');
        cb(o.v);
      };
      box.appendChild(b);
    });
  }

  const stats = (id, list) => {
    $(id).innerHTML = list.map(s => `<div class="stat ${s.cls || ''}"><span>${esc(s.l)}</span><b>${esc(s.v)}</b></div>`).join('');
  };

  /* ==================== 01: FOUR APPROACHES ==================== */
  const ap = { approach: 'rag', qtype: 'doc_lookup' };
  function renderApproaches() {
    const c = col();
    const res = E.approachFit(ap.approach, ap.qtype);
    const a = res.approach, q = res.questionType, v = res.verdict;
    const statusColor = v.status === 'best' ? c.good : v.status === 'ok' ? c.warn : c.bad;
    const statusLabel = v.status === 'best' ? 'BEST FIT' : v.status === 'ok' ? 'PARTIAL FIT' : 'POOR FIT';

    const svg = $('ap-svg');
    svg.innerHTML = '';
    a.steps.forEach((st, i) => {
      const x = 4 + i * 100, y = 20, w = 90, h = 56;
      const isLast = i === 3;
      svgEl('rect', {
        x, y, width: w, height: h, rx: 8,
        fill: c.surf,
        stroke: isLast ? statusColor : c.line,
        'stroke-width': isLast ? 2 : 1.2
      }, svg);
      svgEl('text', {
        x: x + w / 2, y: y + 20, 'text-anchor': 'middle',
        fill: c.muted, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace'
      }, svg, 'step ' + (i + 1));
      svgEl('text', {
        x: x + w / 2, y: y + 42, 'text-anchor': 'middle',
        fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif'
      }, svg, st);
      if (i < 3) {
        svgEl('line', { x1: x + w + 2, y1: y + h / 2, x2: x + w + 8, y2: y + h / 2, stroke: c.muted, 'stroke-width': 1.5 }, svg);
      }
    });
    svgEl('text', {
      x: 200, y: 108, 'text-anchor': 'middle',
      fill: statusColor, 'font-size': 12, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace'
    }, svg, q.label.toUpperCase() + ' -> ' + statusLabel);

    $('ap-detail').innerHTML =
      `<h3>${esc(a.name)}</h3>` +
      `<p><b>Also called:</b> ${esc(a.aka)}</p>` +
      `<p><b>Input:</b> ${esc(a.input)}</p>` +
      `<p><b>Engine:</b> ${esc(a.engine)}</p>` +
      `<p><b>Output:</b> ${esc(a.output)}</p>`;

    $('ap-fit').innerHTML =
      `<h3>Fit for "${esc(q.label)}" <span class="tag ${v.status}">${statusLabel}</span></h3>` +
      `<p><b>Example:</b> ${esc(q.example)}</p>` +
      `<p>${esc(v.note)}</p>` +
      `<p><b>Watch out:</b> ${esc(a.watchOut)}</p>`;
  }

  function initApproaches() {
    seg('ap-pick', E.APPROACHES.map(a => ({ v: a.id, l: a.name })), ap.approach, v => { ap.approach = v; renderApproaches(); });
    seg('ap-qtype', E.QUESTION_TYPES.map(q => ({ v: q.id, l: q.label })), ap.qtype, v => { ap.qtype = v; renderApproaches(); });
    renderApproaches();
  }
  $('ap-reset').onclick = () => { ap.approach = 'rag'; ap.qtype = 'doc_lookup'; initApproaches(); };

  /* ==================== 02: CHOOSER ==================== */
  const ch = { preset: 'q_policy', flags: { ...E.CHOOSER_QUESTIONS[0].flags } };
  function syncChooserPresets() {
    seg('ch-presets', E.CHOOSER_QUESTIONS.map((q, i) => ({ v: q.id, l: 'Q' + (i + 1) })), ch.preset, v => {
      const q = E.CHOOSER_QUESTIONS.find(x => x.id === v);
      ch.preset = v;
      ch.flags = { ...q.flags };
      syncChooserFlags();
      renderChooser();
    });
  }
  function syncChooserFlags() {
    seg('ch-src', [{ v: 'docs', l: 'Docs' }, { v: 'tables', l: 'Tables' }, { v: 'both', l: 'Both' }], ch.flags.source, v => {
      ch.flags.source = v; ch.preset = null; syncChooserPresets(); renderChooser();
    });
    seg('ch-exact', [{ v: false, l: 'No' }, { v: true, l: 'Yes' }], ch.flags.exactId, v => {
      ch.flags.exactId = v; ch.preset = null; syncChooserPresets(); renderChooser();
    });
    seg('ch-gov', [{ v: false, l: 'No' }, { v: true, l: 'Yes' }], ch.flags.governed, v => {
      ch.flags.governed = v; ch.preset = null; syncChooserPresets(); renderChooser();
    });
    seg('ch-pat', [{ v: 'fixed', l: 'Fixed / recurring' }, { v: 'adhoc', l: 'Ad-hoc slice' }], ch.flags.pattern, v => {
      ch.flags.pattern = v; ch.preset = null; syncChooserPresets(); renderChooser();
    });
  }
  function renderChooser() {
    const qObj = E.CHOOSER_QUESTIONS.find(q => q.id === ch.preset);
    $('ch-qtext').textContent = qObj
      ? 'Question: "' + qObj.text + '"'
      : 'Custom rule check: ' + ch.flags.source + ' · exact ID = ' + (ch.flags.exactId ? 'yes' : 'no') + ' · governed KPI = ' + (ch.flags.governed ? 'yes' : 'no') + ' · ' + ch.flags.pattern;

    const r = E.chooseDataAccess(ch.flags);
    $('ch-out').innerHTML =
      `<div class="card ok"><h3>Primary path (${esc(r.ruleId)})</h3><p><b>${esc(r.primary)}</b></p><p>${esc(r.why)}</p></div>` +
      `<div class="card"><h3>Implementation</h3><p><b>${esc(r.secondary)}</b></p><p>Matched deterministic rule ${esc(r.ruleId)} from the table below.</p></div>` +
      `<div class="card"><h3>Required guardrails</h3><p>${r.guardrails.map(g => '• ' + esc(g)).join('<br>')}</p></div>`;

    $('ch-rules').innerHTML =
      `<table class="sum"><thead><tr><th>Rule</th><th>Condition</th><th>Primary path</th><th>Why</th></tr></thead><tbody>` +
      E.CHOOSER_RULES.map(rule =>
        `<tr class="${rule.id === r.ruleId ? 'sel-row' : ''}"><td><b>${esc(rule.id)}</b></td><td>${esc(rule.condition)}</td><td>${esc(rule.primary)}</td><td>${esc(rule.why)}</td></tr>`
      ).join('') +
      `</tbody></table>`;
  }
  function initChooser() {
    syncChooserPresets();
    syncChooserFlags();
    renderChooser();
  }
  $('ch-reset').onclick = () => { ch.preset = 'q_policy'; ch.flags = { ...E.CHOOSER_QUESTIONS[0].flags }; initChooser(); };

  /* ==================== 03: TEXT-TO-SQL FAILURES ==================== */
  const sqlDataset = E.makeSqlDataset(2203);
  const sq = { mode: 'fanout' };
  function renderSql() {
    const c = col();
    const res = E.runSqlLab(sqlDataset, sq.mode);
    const badge = $('sql-data-badge');
    if (badge) badge.textContent = 'Computed live over ' + sqlDataset.orders.length + ' orders & ' + sqlDataset.orderItems.length + ' line items';
    $('sql-q').textContent = 'Question: "' + res.question + '"';
    $('sql-wrong').textContent = res.wrongSql;
    $('sql-right').textContent = res.rightSql;
    $('sql-note').textContent = res.cause;
    const assump = $('sql-assumption');
    if (res.assumptions) {
      $('sql-assumption-text').textContent = res.assumptions;
      assump.hidden = false;
    } else {
      assump.hidden = true;
    }

    stats('sql-stats', [
      { l: 'Buggy SQL result', v: res.wrongLabel, cls: 'bad' },
      { l: 'Correct SQL result', v: res.rightLabel, cls: 'ok' },
      { l: 'Silent error delta', v: res.deltaLabel, cls: 'warn' },
      { l: 'SQL syntax errors', v: '0 (valid!)' }
    ]);

    $('sql-tbl').innerHTML =
      `<table class="sum"><thead><tr><th>Slice</th><th>Buggy SQL</th><th>Corrected SQL</th><th>Delta</th></tr></thead><tbody>` +
      res.rows.map(rw => `<tr><td>${esc(rw.k)}</td><td class="neg">${esc(rw.wrong)}</td><td class="pos">${esc(rw.right)}</td><td>${esc(rw.diff)}</td></tr>`).join('') +
      `</tbody></table>`;

    const svg = $('sql-svg');
    svg.innerHTML = '';
    res.nodes.forEach((nd, i) => {
      const x = 6 + i * 90, y = 20, w = 82, h = 56;
      const stroke = nd.role === 'bad' ? c.bad : c.good;
      svgEl('rect', { x, y, width: w, height: h, rx: 8, fill: c.surf, stroke, 'stroke-width': 1.8 }, svg);
      svgEl('text', { x: x + w / 2, y: y + 20, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, nd.name.slice(0, 12));
      svgEl('text', { x: x + w / 2, y: y + 42, 'text-anchor': 'middle', fill: stroke, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace' }, svg, String(nd.rows));
    });
    // Outcome box on right
    const bx = res.svgBox;
    const cx = bx.x + bx.w / 2;
    svgEl('rect', { x: bx.x, y: bx.y, width: bx.w, height: bx.h, rx: 8, fill: c.surf, stroke: c.line, 'stroke-width': 1.2 }, svg);
    bx.lines.forEach((ln, idx) => {
      const attrs = {
        x: cx,
        y: bx.y + 22 + idx * 24,
        'text-anchor': 'middle',
        fill: c[ln.color] || c.ink,
        'font-size': 12,
        'font-family': 'JetBrains Mono, monospace'
      };
      if (ln.bold) attrs['font-weight'] = 700;
      svgEl('text', attrs, svg, ln.text);
    });
    svgEl('text', { x: 6, y: 122, fill: c.muted, 'font-size': 12, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, res.title);
  }
  function initSql() {
    seg('sql-mode', [
      { v: 'fanout', l: 'Join fan-out' },
      { v: 'ambiguous', l: 'Ambiguous column' },
      { v: 'missing_filter', l: 'Missing filter' },
      { v: 'no_limit', l: 'No LIMIT' }
    ], sq.mode, v => { sq.mode = v; renderSql(); });
    renderSql();
  }
  $('sql-reset').onclick = () => { sq.mode = 'fanout'; initSql(); };

  /* ==================== 04: SEMANTIC LAYER ==================== */
  const semAccounts = E.makeSemanticDataset(2204);
  const sm = { mode: 'semantic', includeTrial: false };
  function renderSemantic() {
    const c = col();
    const r = E.runSemanticLab(semAccounts, sm.mode, sm.includeTrial);

    stats('sm-stats', [
      { l: 'Active customers (selected)', v: String(r.activeTotal), cls: sm.mode === 'semantic' ? 'ok' : 'warn' },
      { l: 'Active MRR (selected)', v: '$' + nf(r.activeMrr) },
      { l: 'SQL login vs paid gap', v: r.totalLogin + ' vs ' + r.totalPaid, cls: 'bad' },
      { l: 'Prompt definition spread', v: pc(r.driftPct, 0), cls: 'warn' }
    ]);

    const defs = {
      sql_login: 'SELECT COUNT(*)\nFROM accounts\nWHERE web_logins_30d > 0;\n-- Misses API-only paid accounts;\n-- counts free & cancelled logins.',
      sql_paid: `SELECT COUNT(*)\nFROM accounts\nWHERE billing = 'paid'${sm.includeTrial ? " OR billing = 'trial'" : ''};\n-- Counts dormant paid accounts\n-- with zero usage.`,
      semantic: `metric: active_customer\ntype: simple (count)\nfilter: |\n  billing = 'paid'${sm.includeTrial ? " OR billing = 'trial'" : ''}\n  AND (web_logins_30d > 0 OR api_calls_30d > 0)`
    };
    $('sm-def').textContent = defs[sm.mode];

    $('sm-explain').innerHTML =
      `<h3>Why the numbers differ</h3>` +
      `<p><b>Ad-hoc SQL (web logins):</b> ${r.totalLogin} accounts. Includes free, trial, and cancelled accounts that visited the UI, while missing API-only enterprise customers.</p>` +
      `<p><b>Ad-hoc SQL (billing status):</b> ${r.totalPaid} accounts. Counts dormant accounts with zero web or API activity.</p>` +
      `<p><b>Semantic Layer (governed):</b> ${r.totalCanon} accounts. Every team and agent compiles the exact same metric definition.</p>`;

    // Grouped horizontal bar chart SVG
    const svg = $('sm-svg');
    svg.innerHTML = '';
    const leg = [
      ['Logins SQL', c.bad, 8],
      ['Paid SQL', c.warn, 136],
      ['Semantic Layer', c.good, 256]
    ];
    leg.forEach(([lbl, clr, lx]) => {
      svgEl('rect', { x: lx, y: 8, width: 10, height: 10, rx: 2, fill: clr }, svg);
      svgEl('text', { x: lx + 15, y: 17, fill: c.ink, 'font-size': 12, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, lbl);
    });

    const maxBar = Math.max(...r.byPlan.map(p => Math.max(p.loginCount, p.paidCount, p.canonCount)), 1);
    r.byPlan.forEach((p, gi) => {
      const gy = 38 + gi * 72;
      svgEl('text', { x: 8, y: gy + 32, fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'JetBrains Mono, monospace' }, svg, p.plan);
      const bars = [
        [p.loginCount, c.bad, 0],
        [p.paidCount, c.warn, 21],
        [p.canonCount, c.good, 42]
      ];
      bars.forEach(([val, clr, dy]) => {
        const bw = val > 0 ? Math.max(4, (val / maxBar) * 256) : 0;
        if (bw > 0) {
          svgEl('rect', { x: 96, y: gy + dy, width: bw, height: 12, rx: 3, fill: clr }, svg);
        }
        svgEl('text', { x: 96 + (bw > 0 ? bw + 8 : 0), y: gy + dy + 11, fill: c.ink, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace' }, svg, String(val));
      });
    });

    $('sm-tbl').innerHTML =
      `<table class="sum"><thead><tr><th>Account</th><th>Plan</th><th>Billing</th><th>Web / API (30d)</th><th>Login SQL</th><th>Paid SQL</th><th>Semantic</th></tr></thead><tbody>` +
      r.samples.map(s =>
        `<tr><td>${esc(s.id)}</td><td>${esc(s.plan)}</td><td>${esc(s.billing)}</td><td>${s.web} / ${s.api}</td>` +
        `<td class="${s.inLogin ? 'pos' : ''}">${s.inLogin ? 'IN' : 'out'}</td>` +
        `<td class="${s.inPaid ? 'pos' : ''}">${s.inPaid ? 'IN' : 'out'}</td>` +
        `<td class="${s.inCanon ? 'pos' : ''}">${s.inCanon ? 'IN' : 'out'}</td></tr>`
      ).join('') +
      `</tbody></table>`;
  }
  function initSemantic() {
    seg('sm-mode', [
      { v: 'sql_login', l: 'SQL: web logins' },
      { v: 'sql_paid', l: 'SQL: billing paid' },
      { v: 'semantic', l: 'Semantic layer' }
    ], sm.mode, v => { sm.mode = v; renderSemantic(); });
    seg('sm-trial', [{ v: false, l: 'No (canonical)' }, { v: true, l: 'Yes' }], sm.includeTrial, v => { sm.includeTrial = v; renderSemantic(); });
    renderSemantic();
  }
  $('sm-reset').onclick = () => { sm.mode = 'semantic'; sm.includeTrial = false; initSemantic(); };

  /* ==================== 05: TYPED QUERY TOOLS ==================== */
  const tv = { preset: 'valid', strict: true, call: { ...E.TOOL_CALL_PRESETS[0].call } };
  function syncSelects() {
    $('tv-table').value = tv.call.table;
    $('tv-region').value = tv.call.region;
    $('tv-limit').value = String(tv.call.limit);
    $('tv-date').value = tv.call.date_from;
  }
  function renderValidator() {
    const r = E.validateToolCall(tv.call, tv.strict);
    $('tv-gates').innerHTML = r.gates.map(g =>
      `<div class="gate ${g.status}">${esc(g.name)}<span class="tag ${g.status}">${g.status.toUpperCase()}</span></div>`
    ).join('');
    $('tv-msg').textContent = r.message;
    $('tv-sql').textContent = r.boundSql;
  }
  function populateSelects() {
    const fill = (id, vals) => {
      $(id).innerHTML = vals.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    };
    fill('tv-table', ['orders', 'subscriptions', 'tickets_public', 'payroll_salaries', 'orders; DROP TABLE orders--']);
    fill('tv-region', ['ALL', 'EMEA', 'NA', 'APAC', 'MARS']);
    fill('tv-limit', ['10', '20', '25', '100', '50000']);
    fill('tv-date', ['2026-10-01', '2026-12-01', 'last quarter', '2026-99-99']);

    const onEdit = () => {
      tv.preset = null;
      tv.call = {
        table: $('tv-table').value,
        region: $('tv-region').value,
        limit: Number($('tv-limit').value),
        date_from: $('tv-date').value
      };
      syncValidatorPresets();
      renderValidator();
    };
    $('tv-table').onchange = onEdit;
    $('tv-region').onchange = onEdit;
    $('tv-limit').onchange = onEdit;
    $('tv-date').onchange = onEdit;
  }
  function syncValidatorPresets() {
    seg('tv-presets', E.TOOL_CALL_PRESETS.map(p => ({ v: p.id, l: p.label })), tv.preset, v => {
      const p = E.TOOL_CALL_PRESETS.find(x => x.id === v);
      tv.preset = v;
      tv.call = { ...p.call };
      syncSelects();
      renderValidator();
    });
  }
  function initValidator() {
    syncValidatorPresets();
    seg('tv-strict', [
      { v: true, l: 'Strict schema + code validator' },
      { v: false, l: 'Prompt rules only (no code check)' }
    ], tv.strict, v => { tv.strict = v; renderValidator(); });
    syncSelects();
    renderValidator();
  }
  populateSelects();
  $('tv-reset').onclick = () => { tv.preset = 'valid'; tv.strict = true; tv.call = { ...E.TOOL_CALL_PRESETS[0].call }; initValidator(); };

  /* ==================== 06: ACL PRE-FILTER, RLS & SUPPRESSION ==================== */
  const aclCorpus = E.makeAclCorpus(2206);
  const rlsRows = E.makeRlsDataset(2207);
  const ac = { role: 'support', rag: 'post', rls: true, sup: true };
  function renderAccess() {
    const c = col();
    const res = E.runAccessLab(aclCorpus, rlsRows, ac.role, ac.rag, ac.rls, ac.sup);

    const supTeams = res.teamCounts.filter(t => t.suppressed);
    const supCount = supTeams.length;
    const exposedSmall = res.teamCounts.filter(t => !ac.sup && t.rawCount > 0 && t.rawCount < res.minCell);
    const tenantBCount = rlsRows.filter(r => r.tenant !== 'tenant_a').length;

    stats('ac-stats', [
      { l: 'RAG docs leaked', v: String(res.leaks), cls: res.leaks > 0 ? 'bad' : 'ok' },
      { l: 'Authorized top-4 recall', v: pc(res.recall, 0), cls: res.recall < 1 ? 'warn' : 'ok' },
      { l: 'Cross-tenant SQL rows leaked', v: String(res.crossTenantLeaks), cls: res.crossTenantLeaks > 0 ? 'bad' : 'ok' },
      { l: 'Small cells (<5) suppressed', v: supCount + (supCount === 1 ? ' team' : ' teams'), cls: ac.sup ? 'ok' : 'warn' }
    ]);

    const sqlCardTitle = ac.rls ? 'SQL team counts (tenant_a)' : 'SQL team counts (tenant_a + leaked tenant_b)';
    const sqlCard = $('ac-sql-tbl').closest('.card');
    if (sqlCard) {
      const h3 = sqlCard.querySelector('h3');
      if (h3) h3.textContent = sqlCardTitle;
    }

    $('ac-sql-tbl').innerHTML =
      `<table class="sum" style="min-width:0"><thead><tr><th>Team</th><th>Visible rows</th></tr></thead><tbody>` +
      res.teamCounts.map(t =>
        `<tr><td>${esc(t.team)}</td><td class="${!ac.sup && t.rawCount > 0 && t.rawCount < res.minCell ? 'neg' : ''}">${esc(t.display)}</td></tr>`
      ).join('') +
      `</tbody></table>`;

    const rlsNote = ac.rls
      ? `PostgreSQL RLS USING(tenant_id = current_setting(...)) blocked all ${tenantBCount} tenant_b ${tenantBCount === 1 ? 'row' : 'rows'}.`
      : `Without RLS, ${res.crossTenantLeaks} tenant_b ${res.crossTenantLeaks === 1 ? 'row' : 'rows'} leaked into the query result.`;
    const cellNote = ac.sup
      ? (supTeams.length > 0
        ? supTeams.map(t => `${t.team} (count ${t.rawCount})`).join(', ') + ` ${supTeams.length === 1 ? 'is' : 'are'} masked as < ${res.minCell}.`
        : `No team count is below ${res.minCell}, so no cells are suppressed.`)
      : (exposedSmall.length > 0
        ? exposedSmall.map(t => `${t.team} exposes exact count ${t.rawCount}`).join(', ') + ', risking individual re-identification.'
        : `No team count is below ${res.minCell} in the current result.`);

    $('ac-note').innerHTML =
      `<h3>What happened</h3>` +
      `<p><b>RAG (${esc(ac.rag)}):</b> ${res.leaks > 0 ? res.leaks + ' unauthorized document(s) reached the prompt.' : res.recall < 1 ? '0 leaks, but filtering after top-k dropped unauthorized hits and left only ' + res.returned.length + ' of ' + res.idealCount + ' permitted docs.' : 'Filtering by ACL before ranking kept 0 leaks and 100% authorized top-4 recall.'}</p>` +
      `<p><b>SQL RLS + suppression:</b> ${esc(rlsNote)} ${esc(cellNote)}</p>`;

    // SVG ranked doc visualization (top 5 scored docs in corpus + returned status)
    const svg = $('ac-svg');
    svg.innerHTML = '';
    svgEl('text', { x: 8, y: 16, fill: c.muted, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace' }, svg, 'Document (ranked)');
    svgEl('text', { x: 232, y: 16, fill: c.muted, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace' }, svg, 'ACL');
    svgEl('text', { x: 388, y: 16, 'text-anchor': 'end', fill: c.muted, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace' }, svg, 'Outcome');

    const retIds = new Set(res.returned.map(d => d.id));
    const rankById = new Map(res.corpusScored.map((d, idx) => [d.id, idx + 1]));
    const topShow = res.corpusScored.slice(0, 5);
    const displayDocs = ac.rag === 'pre'
      ? res.corpusScored.filter(d => retIds.has(d.id) || !d.acl.includes(ac.role)).slice(0, 5)
      : topShow;

    displayDocs.forEach((d, i) => {
      const y = 28 + i * 35;
      const perm = d.acl.includes(ac.role);
      const inRet = retIds.has(d.id);
      const rawRank = rankById.get(d.id) || 0;
      let status = 'BLOCKED', clr = c.muted;
      if (inRet && !perm) { status = 'LEAK!'; clr = c.bad; }
      else if (inRet && perm) { status = 'RETURNED'; clr = c.good; }
      else if (ac.rag === 'pre') { status = perm ? 'outside top-k' : 'BLOCKED'; clr = c.muted; }
      else if (rawRank > res.k) { status = 'outside top-k'; clr = c.muted; }
      else if (!perm && ac.rag === 'post') { status = 'DROPPED'; clr = c.warn; }

      svgEl('rect', { x: 4, y, width: 392, height: 29, rx: 6, fill: c.surf, stroke: status === 'LEAK!' || status === 'RETURNED' ? clr : c.line, 'stroke-width': 1.3 }, svg);
      const titleEl = svgEl('text', { x: 10, y: y + 19, fill: c.ink, 'font-size': 11, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, d.id + ' · ' + trunc(d.title, 24));
      svgEl('title', {}, titleEl, d.id + ' · ' + d.title);
      svgEl('text', { x: 232, y: y + 19, fill: c.muted, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace' }, svg, d.acl[0]);
      svgEl('text', { x: 388, y: y + 19, 'text-anchor': 'end', fill: clr, 'font-size': 11, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, svg, status);
    });
  }
  function initAccess() {
    seg('ac-role', [{ v: 'support', l: 'Support Rep' }, { v: 'finance', l: 'Finance Analyst' }, { v: 'exec', l: 'Executive' }], ac.role, v => { ac.role = v; renderAccess(); });
    seg('ac-rag', [{ v: 'none', l: 'No ACL' }, { v: 'post', l: 'Post-filter top-4' }, { v: 'pre', l: 'Pre-filter before rank' }], ac.rag, v => { ac.rag = v; renderAccess(); });
    seg('ac-rls', [{ v: false, l: 'RLS off' }, { v: true, l: 'Postgres RLS on' }], ac.rls, v => { ac.rls = v; renderAccess(); });
    seg('ac-sup', [{ v: false, l: 'Raw counts' }, { v: true, l: 'Suppress < 5' }], ac.sup, v => { ac.sup = v; renderAccess(); });
    renderAccess();
  }
  $('ac-reset').onclick = () => { ac.role = 'support'; ac.rag = 'post'; ac.rls = true; ac.sup = true; initAccess(); };

  /* ==================== 07: HYBRID QUESTIONS ==================== */
  const hy = { sc: 'sla_breach', st: 'hybrid_parallel' };
  function renderHybrid() {
    const c = col();
    const res = E.runHybridPlan(hy.sc, hy.st);
    const sc = res.scenario;
    $('hy-q').textContent = 'Question: "' + sc.question + '"';
    $('hy-ans').textContent = res.answer + ' Citations: ' + res.citations.join(', ');

    $('hy-steps').innerHTML = res.steps.map(st =>
      `<div class="card ${st.state === 'ok' ? 'ok' : 'warn'}"><h3>${esc(st.name)} <span class="tag ${st.state}">${st.state.toUpperCase()}</span></h3><p>${esc(st.detail)}</p></div>`
    ).join('');

    const svg = $('hy-svg');
    svg.innerHTML = '';
    const ragOk = res.strategy !== 'query_only';
    const sqlOk = res.strategy !== 'rag_only';
    const mergeOk = res.status === 'verified';

    // Left: Question
    svgEl('rect', { x: 6, y: 52, width: 82, height: 48, rx: 8, fill: c.surf, stroke: c.acc, 'stroke-width': 1.6 }, svg);
    svgEl('text', { x: 47, y: 80, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, 'Question');

    // Top branch: RAG
    svgEl('line', { x1: 88, y1: 68, x2: 112, y2: 38, stroke: ragOk ? c.good : c.line, 'stroke-width': 1.6 }, svg);
    svgEl('rect', { x: 112, y: 12, width: 148, height: 54, rx: 8, fill: c.surf, stroke: ragOk ? c.good : c.warn, 'stroke-width': 1.6 }, svg);
    svgEl('text', { x: 186, y: 32, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, 'RAG (ACL filter)');
    svgEl('text', { x: 186, y: 54, 'text-anchor': 'middle', fill: ragOk ? c.good : c.warn, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace' }, svg, ragOk ? sc.docChunk.id : 'skipped');

    // Bottom branch: Query/Metric
    svgEl('line', { x1: 88, y1: 84, x2: 112, y2: 114, stroke: sqlOk ? c.good : c.line, 'stroke-width': 1.6 }, svg);
    svgEl('rect', { x: 112, y: 88, width: 148, height: 54, rx: 8, fill: c.surf, stroke: sqlOk ? c.good : c.warn, 'stroke-width': 1.6 }, svg);
    svgEl('text', { x: 186, y: 108, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, 'Metric / Typed');
    svgEl('text', { x: 186, y: 130, 'text-anchor': 'middle', fill: sqlOk ? c.good : c.warn, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace' }, svg, sqlOk ? res.svgMetricText : 'skipped');

    // Merge node
    svgEl('line', { x1: 260, y1: 38, x2: 284, y2: 68, stroke: ragOk ? c.good : c.line, 'stroke-width': 1.6 }, svg);
    svgEl('line', { x1: 260, y1: 114, x2: 284, y2: 84, stroke: sqlOk ? c.good : c.line, 'stroke-width': 1.6 }, svg);
    svgEl('rect', { x: 284, y: 46, width: 110, height: 62, rx: 8, fill: c.surf, stroke: mergeOk ? c.good : c.warn, 'stroke-width': 1.8 }, svg);
    svgEl('text', { x: 339, y: 68, 'text-anchor': 'middle', fill: c.ink, 'font-size': 12, 'font-weight': 600, 'font-family': 'IBM Plex Sans, sans-serif' }, svg, 'Code Merge');
    svgEl('text', { x: 339, y: 92, 'text-anchor': 'middle', fill: mergeOk ? c.good : c.warn, 'font-size': 12, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, svg, mergeOk ? 'VERIFIED' : 'INCOMPLETE');
  }
  function initHybrid() {
    seg('hy-sc', E.HYBRID_SCENARIOS.map(s => ({ v: s.id, l: s.label })), hy.sc, v => { hy.sc = v; renderHybrid(); });
    seg('hy-st', [
      { v: 'rag_only', l: 'RAG only' },
      { v: 'query_only', l: 'Query tool only' },
      { v: 'hybrid_parallel', l: 'Parallel hybrid + cite' }
    ], hy.st, v => { hy.st = v; renderHybrid(); });
    renderHybrid();
  }
  $('hy-reset').onclick = () => { hy.sc = 'sla_breach'; hy.st = 'hybrid_parallel'; initHybrid(); };

  /* ==================== BOOT & THEME ==================== */
  function initAll() {
    initApproaches();
    initChooser();
    initSql();
    initSemantic();
    initValidator();
    initAccess();
    initHybrid();
  }
  function redrawSvgs() {
    renderApproaches();
    renderSql();
    renderSemantic();
    renderAccess();
    renderHybrid();
  }

  initAll();
  window.addEventListener('learn:theme', redrawSvgs);
  new MutationObserver(redrawSvgs).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const links = [...document.querySelectorAll('#rail a')];
  const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
})();
