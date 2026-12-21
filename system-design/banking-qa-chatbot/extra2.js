/* HR aggregate query, expert routing, write-path tool design, procedure discovery. Synthetic Meridian Bank fixtures only. */
(() => {
  'use strict';
  const { q, num, esc, metrics, flow } = window.__ui;
  const tbl = (head, rows) => `<table class="mini-tbl"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const kv = rows => `<table class="mini-tbl">${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;
  const wire = (p, st, n, render, init) => {
    const on = (id, f) => { const el = q(id); if (el) el.onclick = f; };
    on(`#${p}-prev`, () => { st.step = Math.max(1, st.step - 1); render(); });
    on(`#${p}-next`, () => { st.step = Math.min(n, st.step + 1); render(); });
    on(`#${p}-reset`, () => { Object.assign(st, init); render(); });
  };
  const STEP6 = [
    { v: 1, l: '1 Resolve' }, { v: 2, l: '2 Plan' }, { v: 3, l: '3 SQL' }, { v: 4, l: '4 Validate' }, { v: 5, l: '5 Execute' }, { v: 6, l: '6 Answer' }
  ];

  /* ============ HR AGGREGATE QUERY ============ */
  const LV = { 3: { n: 18, base: 62 }, 4: { n: 16, base: 84 }, 5: { n: 12, base: 112 }, 6: { n: 8, base: 150 }, 7: { n: 4, base: 210 } };
  const salaries = L => Array.from({ length: LV[L].n }, (_, i) => Math.round(LV[L].base + (((i * 37 + L * 11) % 21) - 10) * 2.5));
  const hrCount = (L, x) => salaries(L).filter(s => s > x).length;
  const K = 5;
  const HR_INIT = { caller: 'hr', lvl: 5, x: 120, step: 1 };
  const hr = { ...HR_INIT };

  function renderHr() {
    const ok = hr.caller === 'hr', c = hrCount(hr.lvl, hr.x), total = LV[hr.lvl].n, sup = ok && c > 0 && c < K;
    seg(q('#hr-caller-seg'), [{ v: 'hr', l: 'HR analyst' }, { v: 'mgr', l: 'Branch manager' }], hr.caller, v => { hr.caller = v; renderHr(); });
    seg(q('#hr-lvl-seg'), [3, 4, 5, 6, 7].map(v => ({ v, l: 'L' + v })), hr.lvl, v => { hr.lvl = v; renderHr(); });
    seg(q('#hr-step-seg'), STEP6, hr.step, v => { hr.step = v; renderHr(); });
    q('#hr-x-v').textContent = '$' + hr.x + 'k';
    const sl = q('#hr-x'); sl.value = hr.x; sl.oninput = e => { hr.x = +e.target.value; renderHr(); };
    const st = hr.step;
    flow('#hr-svg', [
      { t: 'Resolve', sub: '“my firm” = caller', k: 'plain' },
      { t: 'HR view', sub: 'aggregate only', k: 'accent' },
      { t: 'Governed SQL', sub: 'COUNT, no salary', k: 'plain' },
      { t: 'Access gate', sub: 'entitled · k ≥ 5', k: 'gate' },
      { t: 'Execute', sub: 'RLS by entity', k: 'plain' },
      { t: 'Answer', sub: ok ? 'count or “<5”' : 'denied', k: ok ? 'good' : 'gate' }
    ], { active: [st - 1], note: `“How many employees in my firm earn more than $${hr.x}k at level L${hr.lvl}?”` });
    let left, right;
    if (st === 1) {
      left = `<h4>Terms resolved</h4>${tbl(['Phrase', 'Resolves to', 'How'], [
        ['“my firm”', '<code>entity:MBK</code>', 'From caller identity, never guessed'],
        ['“earn”', '<code>hr.base_salary</code> USD, annual', 'Glossary · excludes bonus'],
        ['“level L' + hr.lvl + '”', `<code>grade = L${hr.lvl}</code>`, 'HR grade ladder'],
        [`“more than $${hr.x}k”`, `<code>&gt; ${hr.x}000</code>`, 'Strict greater-than']])}`;
      right = '<h4>Why it matters</h4><p>“My firm” comes from the signed-in identity. The model cannot widen it to the group.</p>';
    } else if (st === 2) {
      left = `<h4>Semantic plan</h4>${kv([['View', '<code>sem.hr_headcount</code> (aggregate view, no salary column)'], ['Measure', 'headcount'], ['Filter', `entity = caller entity · grade = L${hr.lvl} · salary &gt; ${hr.x}k`], ['Disclosure', 'k-anonymity: mask counts below 5']])}`;
      right = '<h4>Why it matters</h4><p>Individual salaries are not selectable at all. The view only exposes counts.</p>';
    } else if (st === 3) {
      left = `<h4>Governed SQL</h4><pre class="sqlbox">${esc(`SELECT COUNT(*) AS headcount\nFROM   sem.hr_headcount\nWHERE  entity_id = :caller_entity   -- injected\n  AND  grade     = 'L${hr.lvl}'\n  AND  base_salary_usd > ${hr.x}000;\n-- tool masks 1..4 before returning`)}</pre>`;
      right = '<h4>Why it matters</h4><p>The entity predicate and the small-count rule live in the tool, not in the prompt.</p>';
    } else if (st === 4) {
      left = `<h4>Gate</h4><ul class="chk"><li>${ok ? '✔' : '✖'} Caller holds <code>hr:aggregate</code> (${ok ? 'HR analyst: yes' : 'Branch manager: no'})</li><li>✔ No salary column selected</li><li>✔ Entity scope from identity</li><li>${sup ? '⚠' : '✔'} Small-count rule k ≥ 5 ${sup ? '(will mask)' : ''}</li><li>✔ Audit entry: who, what, filters</li></ul>`;
      right = ok ? '<h4>Why it matters</h4><p>Entitlement is checked before any query runs.</p>' : '<h4>Denied before any query</h4><p>The branch manager is not entitled to HR data, so no SQL is built. The agent points to the HR business partner.</p>';
    } else if (st === 5) {
      left = ok ? `<h4>Executed</h4>${tbl(['Group', 'Rows', 'Result'], [[`Level L${hr.lvl}, my firm`, total + ' employees', `${c} above $${hr.x}k`], ['Disclosed', '', sup ? '“fewer than 5”' : String(c)]])}` : '<h4>Not executed</h4><p>Blocked at the gate. Nothing reached the warehouse.</p>';
      right = '<h4>Rule</h4><p>Counts of 1 to 4 are masked so a person cannot be identified by combining filters.</p>';
    } else {
      left = `<h4>Answer</h4><p>${!ok ? 'You are not entitled to HR data. Ask your HR business partner.' : sup ? `<b>Fewer than 5</b> employees at L${hr.lvl} earn more than $${hr.x}k (masked to protect individuals).` : `<b>${c}</b> of ${total} L${hr.lvl} employees earn more than $${hr.x}k.`}</p>`;
      right = '<h4>What the model did not do</h4><p>It saw no individual salary and chose no scope. The tool returned a count or a refusal.</p>';
    }
    q('#hr-detail').innerHTML = left; q('#hr-answer').innerHTML = right;
    metrics('#hr-stats', [[!ok ? 'Denied' : sup ? '< 5' : String(c), 'Disclosed result', ok ? 'good' : 'bad'], [String(total), 'Employees at level in my firm', ''], ['k ≥ 5', 'Small-count rule', ''], [ok ? 'hr:aggregate' : 'none', 'Caller entitlement', '']]);
  }

  /* ============ EXPERT / DIRECTORY ROUTING ============ */
  const PEOPLE = [
    { n: 'Ana Ribeiro', role: 'Relationship manager', cov: ['BR', 'AR', 'CL'], branch: 'Sao Paulo', region: 'AMER', div: 'Wealth', away: false },
    { n: 'Marco Alves', role: 'Desk: EM sales', cov: ['MX', 'BR', 'CO'], branch: 'New York', region: 'AMER', div: 'Markets', away: false },
    { n: 'Leila Haddad', role: 'Research analyst', cov: ['BR', 'MX'], branch: 'London', region: 'EMEA', div: 'Research', away: false },
    { n: 'Kenji Mori', role: 'Relationship manager', cov: ['JP', 'KR'], branch: 'Tokyo', region: 'APAC', div: 'Wealth', away: true },
    { n: 'Yuki Tan', role: 'Desk: APAC sales', cov: ['JP', 'SG', 'HK'], branch: 'Singapore', region: 'APAC', div: 'Markets', away: false },
    { n: 'Amara Okoye', role: 'Relationship manager', cov: ['NG', 'KE', 'GH'], branch: 'Lagos', region: 'EMEA', div: 'Wealth', away: false }
  ];
  const CTRY = { BR: 'Brazil', JP: 'Japan', KE: 'Kenya', RX: 'Restricted market' };
  const DIV = { wealth: { l: 'Wealth advisor', region: 'AMER', branch: 'New York' }, trading: { l: 'Markets trader', region: 'AMER', branch: 'New York' } };
  const EX_INIT = { c: 'BR', d: 'wealth', step: 1 };
  const ex = { ...EX_INIT };
  const ROLEPTS = r => (r.startsWith('Relationship') ? 25 : r.startsWith('Desk') ? 20 : 5);
  function rank() {
    const me = DIV[ex.d];
    return PEOPLE.filter(p => p.cov.includes(ex.c)).map(p => {
      const cover = p.cov[0] === ex.c ? 40 : 30, role = ROLEPTS(p.role), avail = p.away ? 0 : 15, prox = p.branch === me.branch ? 20 : p.region === me.region ? 10 : 5;
      const barred = ex.d === 'trading' && p.div === 'Research';
      return { ...p, cover, role, avail, prox, score: cover + role + avail + prox, barred };
    }).sort((a, b) => b.score - a.score);
  }
  function renderEx() {
    const restricted = ex.c === 'RX', list = restricted ? [] : rank(), ok = list.filter(p => !p.barred), top = ok[0];
    seg(q('#ex-c-seg'), Object.entries(CTRY).map(([v, l]) => ({ v, l })), ex.c, v => { ex.c = v; renderEx(); });
    seg(q('#ex-d-seg'), Object.entries(DIV).map(([v, o]) => ({ v, l: o.l })), ex.d, v => { ex.d = v; renderEx(); });
    seg(q('#ex-step-seg'), [{ v: 1, l: '1 Resolve' }, { v: 2, l: '2 Directory' }, { v: 3, l: '3 Rank' }, { v: 4, l: '4 Policy' }, { v: 5, l: '5 Answer' }], ex.step, v => { ex.step = v; renderEx(); });
    const st = ex.step;
    flow('#ex-svg', [
      { t: 'Resolve', sub: 'country · intent', k: 'plain' },
      { t: 'Directory', sub: 'coverage · role', k: 'accent' },
      { t: 'Rank', sub: 'score + reasons', k: 'plain' },
      { t: 'Policy RAG', sub: 'barriers · sanctions', k: 'gate' },
      { t: 'Answer', sub: restricted ? 'compliance desk' : 'person or desk', k: restricted ? 'gate' : 'good' }
    ], { active: [st - 1], perRow: 5, note: `“I want to invest in ${CTRY[ex.c]}. Whom should I contact?”` });
    let left, right;
    if (st === 1) {
      left = `<h4>Resolved</h4>${tbl(['Phrase', 'Resolves to'], [['“invest in”', '<code>intent: advisory contact</code>'], [`“${CTRY[ex.c]}”`, `<code>country:${ex.c}</code>`], ['caller', `${DIV[ex.d].l} · ${DIV[ex.d].branch}`]])}`;
      right = '<h4>Why it matters</h4><p>The answer is a person or desk from the directory, never a name the model remembers.</p>';
    } else if (st === 2) {
      left = restricted ? '<h4>Directory</h4><p>No coverage rows: the market is on the restricted list.</p>' : `<h4>Directory rows covering ${ex.c}</h4>${tbl(['Name', 'Role', 'Branch', 'Status'], list.map(p => [p.n, p.role, p.branch, p.away ? 'away' : 'available']))}`;
      right = '<h4>Source</h4><p><code>dir.coverage</code> joined to <code>dir.people</code>. Structured data first.</p>';
    } else if (st === 3) {
      left = restricted ? '<h4>Rank</h4><p>Nothing to rank.</p>' : `<h4>Score = coverage + role + availability + proximity</h4>${tbl(['Name', 'Cover', 'Role', 'Avail', 'Near', 'Score'], list.map(p => [p.n, p.cover, p.role, p.avail, p.prox, '<b>' + p.score + '</b>']))}`;
      right = '<h4>Why it matters</h4><p>Every point has a visible reason, so the answer can say why this person.</p>';
    } else if (st === 4) {
      left = restricted ? '<h4>Policy check</h4><p>Sanctions policy §3: no relationship-manager contact. Route to the Financial Crime Compliance desk.</p>'
        : `<h4>Policy retrieval (RAG)</h4><ul class="chk"><li>✔ Information-barrier policy §2 retrieved</li>${list.some(p => p.barred) ? '<li>✖ Research analysts are off limits to a Markets trader (excluded)</li>' : '<li>✔ No barrier between caller and candidates</li>'}<li>✔ Market is open for advice</li></ul>`;
      right = '<h4>Why it matters</h4><p>Policy text decides who is allowed. Retrieval is filtered by the caller’s entitlements.</p>';
    } else {
      left = `<h4>Answer</h4><p>${restricted ? '<b>Financial Crime Compliance desk.</b> This market is restricted, so no relationship manager can take this request.' : `<b>${top.n}</b> (${top.role}, ${top.branch}). Score ${top.score}: covers ${CTRY[ex.c]}${top.cover === 40 ? ' as primary market' : ' as secondary market'}, ${top.away ? 'currently away' : 'available now'}, ${top.branch === DIV[ex.d].branch ? 'same branch' : top.region === DIV[ex.d].region ? 'same region' : 'different region'}.${ok[1] ? ` Backup: ${ok[1].n}.` : ''}`}</p>`;
      right = '<h4>What the model did not do</h4><p>It invented no name and ranked nobody by feel. The tool returned contacts with reasons.</p>';
    }
    q('#ex-detail').innerHTML = left; q('#ex-answer').innerHTML = right;
    metrics('#ex-stats', [[restricted ? 'Compliance' : (top ? top.n : 'None'), 'Recommended', 'good'], [String(list.length), 'Directory matches', ''], [String(list.filter(p => p.barred).length), 'Excluded by barrier', list.some(p => p.barred) ? 'warn' : ''], [restricted ? 'Blocked' : 'Open', 'Market policy', restricted ? 'bad' : '']]);
  }

  /* ============ WRITE PATH (SQL MERGE) ============ */
  const WP_INIT = { n: 30, checker: 'ok', fault: 'no', retry: 'no', step: 1 };
  const wp = { ...WP_INIT };
  const CAP = 50;
  function renderWp() {
    const upd = Math.round(wp.n * 0.7), ins = wp.n - upd, over = wp.n > CAP;
    const approved = wp.checker === 'ok', st = wp.step;
    seg(q('#wp-chk-seg'), [{ v: 'ok', l: 'Entitled checker' }, { v: 'noent', l: 'Not entitled' }, { v: 'same', l: 'Same person' }], wp.checker, v => { wp.checker = v; renderWp(); });
    seg(q('#wp-fault-seg'), [{ v: 'no', l: 'No fault' }, { v: 'yes', l: 'Fail at row 18' }], wp.fault, v => { wp.fault = v; renderWp(); });
    seg(q('#wp-retry-seg'), [{ v: 'no', l: 'First run' }, { v: 'yes', l: 'Retry same key' }], wp.retry, v => { wp.retry = v; renderWp(); });
    seg(q('#wp-step-seg'), [{ v: 1, l: '1 Propose' }, { v: 2, l: '2 Dry run' }, { v: 3, l: '3 Approve' }, { v: 4, l: '4 Execute' }], wp.step, v => { wp.step = v; renderWp(); });
    q('#wp-n-v').textContent = wp.n + ' rows';
    const sl = q('#wp-n'); sl.value = wp.n; sl.oninput = e => { wp.n = +e.target.value; renderWp(); };
    flow('#wp-svg', [
      { t: 'Agent', sub: 'propose_upsert', k: 'plain' },
      { t: 'Tool server', sub: 'builds MERGE', k: 'accent' },
      { t: 'Dry run', sub: 'diff · no change', k: over ? 'gate' : 'plain' },
      { t: 'Checker', sub: 'maker ≠ checker', k: !approved ? 'gate' : 'plain' },
      { t: 'Transaction', sub: 'idem · cap · audit', k: 'plain' },
      { t: 'Warehouse', sub: 'rollback ready', k: 'good' }
    ], { active: [[0, 1], [2], [3], [4, 5]][st - 1], note: 'The model fills parameters; the server owns the MERGE' });
    let left, right;
    if (st === 1) {
      left = `<h4>Typed write tool</h4><pre class="sqlbox">${esc(`propose_upsert(\n  entity     = "counterparty_limit",\n  match_keys = ["cpty_id"],\n  fields     = {limit_usd, review_date},\n  rows       = ${wp.n}\n)`)}</pre>`;
      right = '<h4>Why not raw SQL</h4><p>The model never sees a MERGE. The server builds it from an approved template, a stored procedure or an API.</p>';
    } else if (st === 2) {
      left = `<h4>Dry run: diff only</h4>${tbl(['Action', 'Rows'], [['Insert', ins], ['Update', upd], ['Delete', '0 (not allowed)']])}<p>${over ? `<span class="ms-hitl">Blocked: ${wp.n} rows exceeds the cap of ${CAP}. Nothing changed. Split the request.</span>` : `Cap ${CAP}: ok. Sample: Alpha limit 90 → 100 (update), Delta new limit 60 (insert).`}</p>`;
      right = '<h4>Why it matters</h4><p>A human reviews exactly what would change before anything is written.</p>';
    } else if (st === 3) {
      left = `<h4>Maker-checker</h4><p>${over ? 'Not reached: the dry run was blocked.' : approved ? '<b>Approved</b> by an entitled steward who is not the requester.' : wp.checker === 'same' ? '<span class="ms-hitl">Rejected: the maker cannot approve their own change.</span>' : '<span class="ms-hitl">Rejected: this checker lacks the <code>data_steward:limits</code> entitlement.</span>'}</p>`;
      right = '<h4>Why it matters</h4><p>This is the standard bank control for data changes.</p>';
    } else {
      const done = !over && approved;
      left = `<h4>Execute</h4><p>${!done ? 'Not executed: an earlier gate stopped the change.' : wp.retry === 'yes' ? '<b>No-op.</b> Idempotency key <code>idem-7f3a</code> was already applied; the original receipt is returned and 0 rows change.' : wp.fault === 'yes' ? '<span class="ms-hitl">Failed at row 18. The whole transaction rolled back: 0 rows changed. The audit log records the failure.</span>' : `<b>Committed</b> in one transaction: ${ins} inserted, ${upd} updated. Audit entry written, rollback script stored.`}</p>`;
      right = `<h4>Safeguards</h4><ul class="chk"><li>✔ One transaction</li><li>✔ Idempotency key</li><li>✔ Row cap ${CAP}</li><li>✔ Audit log</li><li>✔ Rollback path</li></ul>`;
    }
    q('#wp-detail').innerHTML = left; q('#wp-answer').innerHTML = right;
    const done = !over && approved && st >= 4;
    metrics('#wp-stats', [[over ? 'Blocked' : `${ins} + ${upd}`, 'Insert + update', over ? 'bad' : 'good'], [String(CAP), 'Row cap', ''], [over ? 'n/a' : !approved ? 'Rejected' : 'Approved', 'Maker-checker', !approved && !over ? 'bad' : ''], [done ? (wp.retry === 'yes' ? '0 (no-op)' : wp.fault === 'yes' ? '0 (rolled back)' : String(wp.n)) : '–', 'Rows changed', '']]);
  }

  /* ============ PROCEDURE DISCOVERY ============ */
  const PD = { scale: 'Discovery by scale', recipe: 'Recipe and loop', route: 'Two-stage routing' };
  const PD_INIT = { tab: 'scale', ni: 3, proc: 'nii', step: 1, edge: 'no', skip: 'no', term: 'exposure', stage: 'filter', dom: 'Credit Risk' };
  const pd = { ...PD_INIT };
  let pdPlayTimer = null, pdPointerInCtl = false, pdTermDirty = false, pdTermBlurTimer = null;
  const NS = [20, 50, 100, 150, 300, 500, 1000, 2000];
  const PROC = {
    pe: { name: 'pe-ratio-fund', label: 'P/E ratio', short: 'P/E', aliases: 'P/E, PE, price-earnings', tools: 'query_view → compute_metric', formula: 'Σw ÷ Σ(w ÷ PE) harmonic; EPS ≤ 0 excluded', edges: 'null EPS · coverage · stale price', verify: 'denominator 0 → N/A', right: '20.89x', naive: '22.89x', why: 'a plain weighted average overstates P/E' },
    nii: { name: 'net-interest-margin', label: 'NII and margin', short: 'NII', aliases: 'NII, NIM, net interest income', tools: 'query_view → compute_metric', formula: 'NII = interest income − interest expense; NIM = NII ÷ average earning assets × 4', edges: 'Act/360 day count · non-accrual loans · FX translation', verify: 'average assets 0 → N/A', right: '2.89%', naive: '0.72%', why: 'forgetting to annualise the quarter' },
    ead: { name: 'counterparty-exposure-ead', label: 'Counterparty exposure', short: 'exposure', aliases: 'exposure, EAD, utilisation', tools: 'query_view → compute_metric', formula: 'EAD = drawn + CCF × undrawn; utilisation = EAD ÷ limit', edges: 'netting · CCF table by product · currency', verify: 'limit 0 → N/A', right: '111.1% (breach)', naive: '88.9% (no breach)', why: 'using drawn only misses the undrawn commitment' }
  };
  const TERMS = {
    exposure: [['Credit Risk', 'counterparty-exposure-ead', 0.91], ['Market Risk', 'fx-position-exposure', 0.88], ['Treasury / ALM', 'liquidity-gap-exposure', 0.74], ['Compliance', 'sanctions-exposure-screen', 0.69]],
    margin: [['Treasury / ALM', 'net-interest-margin', 0.90], ['Markets', 'trading-margin', 0.87], ['Finance', 'contribution-margin', 0.80], ['Wealth', 'advisory-fee-margin', 0.66]],
    yield: [['Treasury / ALM', 'portfolio-yield', 0.89], ['Wealth', 'dividend-yield', 0.86], ['Credit Risk', 'loan-yield-at-risk', 0.71], ['Finance', 'cost-of-funds-yield', 0.63]]
  };
  const DOMAINS = ['Credit Risk', 'Market Risk', 'Treasury / ALM', 'Finance', 'Compliance', 'Wealth', 'Markets', 'Operations'];
  const DOMPICK = ['Credit Risk', 'Market Risk', 'Treasury / ALM', 'Markets', 'Wealth'];
  const pdFocusRoots = () => [q('#pd-tab-seg'), q('#pd-ctl')].filter(Boolean);
  const inPdFocusScope = el => !!el && pdFocusRoots().some(root => root.contains(el));
  const capturePdFocus = () => {
    const el = document.activeElement;
    if (!inPdFocusScope(el)) return null;
    const isText = el.tagName === 'INPUT' && el.type === 'text';
    return {
      id: el.id || null,
      key: (el.dataset && el.dataset.key) || null,
      selStart: isText ? el.selectionStart : null,
      selEnd: isText ? el.selectionEnd : null,
      selDir: isText ? el.selectionDirection : null
    };
  };
  const restorePdFocus = st => {
    if (!st) return;
    const roots = pdFocusRoots();
    if (!roots.length) return;
    let target = st.id ? q(`#${st.id}`) : null;
    if (!target && st.key) {
      for (const root of roots) {
        target = [...root.querySelectorAll('[data-key]')].find(el => el.dataset.key === st.key) || null;
        if (target) break;
      }
    }
    if (!target || !inPdFocusScope(target) || target.disabled) return;
    try { target.focus({ preventScroll: true }); } catch { target.focus(); }
    if (st.selStart !== null && typeof target.setSelectionRange === 'function') {
      const len = target.value.length;
      const start = Math.max(0, Math.min(st.selStart, len));
      const end = Math.max(start, Math.min(st.selEnd ?? start, len));
      try { target.setSelectionRange(start, end, st.selDir || 'none'); } catch {}
    }
  };
  const clearPdTermTimer = () => {
    if (pdTermBlurTimer) { clearTimeout(pdTermBlurTimer); pdTermBlurTimer = null; }
  };
  const pdSeg = (sel, opts, cur, cb) => {
    const el = q(sel);
    seg(el, opts, cur, cb);
    [...el.children].forEach((b, i) => { b.dataset.key = `${sel.slice(1)}:${opts[i].v}`; });
  };
  const toolbar = html => {
    const oldInp = q('#pd-term-input');
    if (oldInp) { oldInp.oninput = null; oldInp.onchange = null; oldInp.onblur = null; oldInp.onkeydown = null; }
    q('#pd-ctl').innerHTML = html;
  };
  const pdLabEl = q('#pd-lab');
  if (pdLabEl) {
    const markPointer = e => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn && inPdFocusScope(btn)) pdPointerInCtl = true;
    };
    const clearPointer = () => {
      if (!pdPointerInCtl) return;
      pdPointerInCtl = false;
      if (pdTermDirty && pd.tab === 'route') {
        clearPdTermTimer();
        pdTermBlurTimer = setTimeout(() => {
          pdTermBlurTimer = null;
          if (!pdPointerInCtl && pdTermDirty && pd.tab === 'route') {
            pdTermDirty = false;
            renderPd();
          }
        }, 0);
      }
    };
    pdLabEl.addEventListener('pointerdown', markPointer, true);
    pdLabEl.addEventListener('mousedown', markPointer, true);
    window.addEventListener('pointerup', clearPointer, true);
    window.addEventListener('pointercancel', clearPointer, true);
    window.addEventListener('mouseup', clearPointer, true);
  }
  const stopPdPlay = () => {
    if (pdPlayTimer) { clearInterval(pdPlayTimer); pdPlayTimer = null; }
  };

  function pdScale() {
    const n = NS[pd.ni], tokCat = n * 25, tokSearch = 450;
    const mode = n <= 150 ? 'cat' : 'search';
    toolbar(`<label>Procedures in the library <b>${n}</b><input id="pd-n" type="range" min="0" max="7" step="1" value="${pd.ni}" aria-label="Number of procedures"></label>`);
    q('#pd-n').oninput = e => { pd.ni = +e.target.value; renderPd(); };
    flow('#pd-svg', mode === 'cat' ? [
      { t: 'Question', sub: 'user asks NII', k: 'plain' }, { t: 'Catalog', sub: 'name + 1 line', k: 'accent' }, { t: 'load_procedure', sub: '(name)', k: 'plain' }, { t: 'Recipe', sub: 'steps · formula', k: 'plain' }, { t: 'Tools', sub: 'run_sql · APIs', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ] : [
      { t: 'Question', sub: 'user asks NII', k: 'plain' }, { t: 'search_procedures', sub: '(query)', k: 'accent' }, { t: 'Hybrid index', sub: 'BM25 + vector', k: 'plain' }, { t: 'Top 3 to 5', sub: 'with synonyms', k: 'plain' }, { t: 'Load + run', sub: 'tools', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ], { active: [1], note: mode === 'cat' ? 'About 50 to 150 procedures: names in the prompt' : '150 to 1,000+ procedures: search, then load' });
    const cards = [
      ['cat', 'Catalog in prompt', '~50 to 150', 'Names + one-line descriptions in the system prompt; the model calls <code>load_procedure(name)</code>.', 'A long catalog crowds the prompt.'],
      ['search', 'Hybrid search', '150 to 1,000+', '<code>search_procedures(query)</code> over BM25 + vector with synonyms returns the top 3 to 5.', 'A missing synonym hides the right recipe.'],
      ['sem', 'Semantic layer or MCP', 'Enterprise metrics', '<code>get_metric_definition(name)</code> from dbt or Cube returns SQL formula, grain and caveats.', 'A stale definition silently changes numbers.']
    ];
    q('#pd-body').innerHTML = `<div class="trace-split">${cards.map(c => `<div class="trace-panel"><h4>${c[1]}${c[0] === mode ? ' · fits now' : ''}</h4><p><b>${c[2]}</b></p><p>${c[3]}</p><p class="small"><b>Failure:</b> ${c[4]}</p></div>`).join('')}</div><p class="small">Size bands are design rules of thumb, not vendor limits. Skills load by name and description first (Anthropic Agent Skills).</p>`;
    metrics('#pd-stats', [[num(tokCat, 0), 'Catalog tokens in prompt (25 per line)', tokCat > 4000 ? 'bad' : 'good'], [`~${tokSearch}`, 'Search tokens per call', ''], [mode === 'cat' ? 'Catalog' : 'Search', 'Pattern that fits', 'good'], ['Layer', 'Metrics: semantic layer in both', '']]);
  }

  function pdRecipe() {
    const P = PROC[pd.proc], st = pd.step, zero = pd.edge === 'yes', skip = pd.skip === 'yes';
    toolbar(`<div class="ev-toolbar"><div class="ev-pick"><span class="ev-lbl">Procedure</span><div class="seg" id="pd-proc-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Loop step</span><div class="seg" id="pd-step-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Edge case</span><div class="seg" id="pd-edge-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Know-how</span><div class="seg" id="pd-skip-seg"></div></div></div><div class="preset-group" aria-label="Animate procedure steps"><button id="pd-prev" type="button">◀ Prev</button><button id="pd-play" type="button" aria-pressed="${String(!!pdPlayTimer)}">${pdPlayTimer ? 'Pause' : 'Play'}</button><button id="pd-next" type="button">Next ▶</button></div>`);
    pdSeg('#pd-proc-seg', Object.entries(PROC).map(([v, o]) => ({ v, l: o.label })), pd.proc, v => { pd.proc = v; renderPd(); });
    pdSeg('#pd-step-seg', [1, 2, 3, 4, 5, 6].map(v => ({ v, l: String(v) })), st, v => { stopPdPlay(); pd.step = v; renderPd(); });
    pdSeg('#pd-edge-seg', [{ v: 'no', l: 'Normal' }, { v: 'yes', l: 'Zero denominator' }], pd.edge, v => { pd.edge = v; renderPd(); });
    pdSeg('#pd-skip-seg', [{ v: 'no', l: 'Loaded' }, { v: 'yes', l: 'Skipped' }], pd.skip, v => { pd.skip = v; renderPd(); });
    q('#pd-prev').onclick = () => { stopPdPlay(); pd.step = Math.max(1, pd.step - 1); renderPd(); };
    q('#pd-next').onclick = () => { stopPdPlay(); pd.step = Math.min(6, pd.step + 1); renderPd(); };
    q('#pd-play').onclick = () => {
      if (pdPlayTimer) { stopPdPlay(); renderPd(); return; }
      if (pd.step >= 6) pd.step = 1;
      pdPlayTimer = setInterval(() => {
        if (pd.step >= 6) { stopPdPlay(); renderPd(); return; }
        pd.step += 1;
        if (pd.step >= 6) stopPdPlay();
        renderPd();
      }, 750);
      renderPd();
    };
    flow('#pd-svg', [
      { t: 'Question', sub: P.short, k: 'plain' }, { t: 'No formula', sub: 'tool, no know-how', k: 'gate' }, { t: 'Find', sub: 'search or load', k: 'accent' }, { t: 'Read recipe', sub: 'steps + formula', k: 'plain' }, { t: 'Run + verify', sub: 'sandbox', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ], { active: [st - 1], note: 'Tools do things; procedures say how. Know-how loads on demand' });
    const card = `<h4>Recipe: <code>${P.name}</code></h4><table class="mini-tbl"><tr><th>aliases</th><td>${P.aliases}</td></tr><tr><th>tools</th><td><code>${P.tools}</code></td></tr><tr><th>formula</th><td>${P.formula}</td></tr><tr><th>edge cases</th><td>${P.edges}</td></tr><tr><th>verify</th><td>${P.verify}</td></tr></table>`;
    const out = skip ? `<b>${P.naive}</b> (wrong: ${P.why})` : zero ? '<b>N/A</b> (verification: zero denominator)' : `<b>${P.right}</b>`;
    const msg = ['The user asks. The agent has run_sql but no formula for this term.', 'It notices it has the tool but no definition. It must not guess.', skip ? 'Skipped: the agent improvises a formula.' : 'It searches or loads the procedure by name or alias.', skip ? 'Nothing read.' : 'It reads aliases, tool order, formula and edge cases.', skip ? 'It runs its own guess, with no verification step.' : 'It runs the query with that logic, then verifies.', 'The answer carries the value and the procedure version.'][st - 1];
    q('#pd-body').innerHTML = `<div class="trace-split"><div class="trace-panel">${card}</div><div class="trace-panel"><h4>Step ${st}</h4><p>${msg}</p><h4>Result</h4><p>${st >= 5 ? out : 'Not computed yet.'}</p></div></div>`;
    metrics('#pd-stats', [[st >= 5 ? (skip ? P.naive : zero ? 'N/A' : P.right) : '–', skip ? 'Without the procedure' : 'With the procedure', skip ? 'bad' : 'good'], [`${st} / 6`, 'Loop step', ''], [skip ? 'none' : 'v3', 'Procedure version cited', ''], [zero ? 'N/A' : 'ok', 'Verification', zero ? 'warn' : '']]);
  }

  function pdRoute() {
    const termValue = esc(pd.term).replace(/"/g, '&quot;');
    toolbar(`<div class="ev-toolbar"><div class="ev-pick"><span class="ev-lbl">Ambiguous term</span><div class="seg" id="pd-term-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Search</span><div class="seg" id="pd-stage-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Domain</span><div class="seg" id="pd-dom-seg"></div></div></div><label class="term-field"><span>Type or pick a term</span><input id="pd-term-input" list="pd-term-options" type="text" value="${termValue}" autocomplete="off" spellcheck="false"><datalist id="pd-term-options">${Object.keys(TERMS).map(v => `<option value="${v}">`).join('')}</datalist></label>`);
    pdSeg('#pd-term-seg', Object.keys(TERMS).map(v => ({ v, l: v })), pd.term, v => { pd.term = v; renderPd(); });
    pdSeg('#pd-stage-seg', [{ v: 'flat', l: 'One flat index' }, { v: 'filter', l: 'Domain, then search' }], pd.stage, v => { pd.stage = v; renderPd(); });
    pdSeg('#pd-dom-seg', DOMPICK.map(v => ({ v, l: v })), pd.dom, v => { pd.dom = v; renderPd(); });
    const readTerm = () => {
      const inp = q('#pd-term-input');
      return inp ? (inp.value.trim().toLowerCase() || 'exposure') : pd.term;
    };
    const commitTerm = () => {
      pdTermDirty = false;
      clearPdTermTimer();
      pd.term = readTerm();
      renderPd();
    };
    const scheduleTermCommit = () => {
      clearPdTermTimer();
      pdTermBlurTimer = setTimeout(() => {
        pdTermBlurTimer = null;
        if (!pdPointerInCtl && pd.tab === 'route') {
          pdTermDirty = false;
          renderPd();
        }
      }, 0);
    };
    const termInp = q('#pd-term-input');
    termInp.oninput = () => { pdTermDirty = true; };
    termInp.onchange = () => {
      const nextTerm = readTerm();
      if (!pdTermDirty && nextTerm === pd.term) return;
      pd.term = nextTerm;
      if (pdPointerInCtl) {
        pdTermDirty = true;
        return;
      }
      pdTermDirty = false;
      scheduleTermCommit();
    };
    termInp.onblur = e => {
      if (!pdTermDirty) return;
      pd.term = readTerm();
      if (pdPointerInCtl) return;
      // Moving focus to another control (keyboard Tab) or outside: defer so any in-flight click finishes.
      if (e.relatedTarget && inPdFocusScope(e.relatedTarget)) {
        scheduleTermCommit();
        return;
      }
      scheduleTermCommit();
    };
    termInp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commitTerm(); } };
    const all = TERMS[pd.term] || [], flat = pd.stage === 'flat';
    const list = flat ? all : all.filter(r => r[0] === pd.dom);
    const amb = flat && all.length > 1 && all[0][0] !== all[1][0] && all[0][2] - all[1][2] < 0.05;
    flow('#pd-svg', [
      { t: 'Question', sub: `“${pd.term}”`, k: 'plain' }, { t: 'Domain index', sub: '~10 names in prompt', k: 'accent' }, { t: 'Pick domain', sub: flat ? 'skipped' : pd.dom, k: flat ? 'gate' : 'plain' }, { t: 'search_procedures', sub: flat ? '(query)' : '(query, domain)', k: 'plain' }, { t: 'Top matches', sub: flat ? 'mixed domains' : 'one domain', k: flat ? 'gate' : 'good' }
    ], { perRow: 5, active: [flat ? 3 : 2], note: 'Overlapping metrics are separated by domain before search' });
    q('#pd-body').innerHTML = `<div class="trace-split"><div class="trace-panel"><h4>Candidates ${flat ? '(all domains)' : `(${pd.dom} only)`}</h4>${list.length ? tbl(['Procedure', 'Domain', 'Score'], list.map(r => [`<code>${r[1]}</code>`, r[0], num(r[2], 2)])) : `<p>No indexed procedure matches <code>${esc(pd.term)}</code> in the chosen domain. Pick another term or domain.</p>`}</div><div class="trace-panel"><h4>Outcome</h4><p>${flat ? (amb ? '<span class="ms-hitl">Ambiguous: the top two are from different domains and almost tied. The agent must clarify or use the caller’s domain.</span>' : list.length ? 'The top match leads, but other domains still crowd the list.' : 'No indexed term matched; ask for clarification.') : list.length ? `<b>${list[0][1]}</b> loads. The domain filter removed ${all.length - list.length} look-alike procedures.` : 'Nothing matches inside this domain.'}</p><p class="small">Domain index: ${DOMAINS.join(' · ')}.</p></div></div>`;
    metrics('#pd-stats', [[String(list.length), 'Candidates', 'good'], [flat ? (amb ? 'Ambiguous' : 'Crowded') : 'Clear', 'Routing', flat && amb ? 'bad' : 'good'], ['2', 'Stages: domain, then search', ''], [String(DOMAINS.length), 'Domains in prompt', '']]);
  }

  function renderPd() {
    clearPdTermTimer();
    pdTermDirty = false;
    const saved = capturePdFocus();
    if (pd.tab !== 'recipe') stopPdPlay();
    pdSeg('#pd-tab-seg', Object.entries(PD).map(([v, l]) => ({ v, l })), pd.tab, v => { pd.tab = v; renderPd(); });
    (pd.tab === 'scale' ? pdScale : pd.tab === 'recipe' ? pdRecipe : pdRoute)();
    restorePdFocus(saved);
  }

  wire('hr', hr, 6, renderHr, HR_INIT); wire('ex', ex, 5, renderEx, EX_INIT); wire('wp', wp, 4, renderWp, WP_INIT);
  const rb = q('#pd-reset'); if (rb) rb.onclick = () => { stopPdPlay(); Object.assign(pd, PD_INIT); renderPd(); };
  renderHr(); renderEx(); renderWp(); renderPd();
  window.addEventListener('learn:theme', () => { renderHr(); renderEx(); renderWp(); renderPd(); });
})();
