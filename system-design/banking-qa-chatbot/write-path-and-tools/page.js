/* Deep-dive script for write-path-and-tools/index.html */
(() => {
  'use strict';

  const { q, all, esc, metrics, tbl, wire, flow, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== SECTION 01: WRITE PATH (SQL MERGE) ==================== */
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
  wire('wp', wp, 4, renderWp, WP_INIT);
  renderWp();

  /* ==================== SECTION 02: 8 TOOL FAMILIES ==================== */
  function drawToolSysFlow() {
    flow('#toolsys-svg', [
      { t: 'Agent', sub: 'chooses a tool', k: 'plain' },
      { t: 'Tool gateway', sub: 'schema validation', k: 'accent' },
      { t: 'Identity', sub: 'caller injected', k: 'gate' },
      { t: '8 tool kinds', sub: 'typed contracts', k: 'plain' },
      { t: 'Data layer', sub: 'RLS · ACL', k: 'plain' },
      { t: 'Small result', sub: 'handle + summary', k: 'good' }
    ], { note: 'No free-form SQL on raw tables; errors tell the agent how to retry' });
  }
  drawToolSysFlow();

  const TOOL_KINDS = [
    {
      id: 'glossary_lookup',
      name: '1. Glossary / Entity Lookup',
      role: 'resolve_terms · resolve_entity',
      schema: 'resolve_terms(phrase, division) -> { metric_id, confidence, sense }',
      rule: 'Runs FIRST via exact -> fuzzy -> embedding cascade; resolves entities (fund:Y-001) via Entity Registry.',
      fallback: 'Low confidence or no match clarifies with user and queues candidate synonym for steward.'
    },
    {
      id: 'schema_discovery',
      name: '2. Catalog / Schema Discovery',
      role: 'get_metric_def · search_method',
      schema: 'get_metric_definition(metric_id) -> { formula, variants, harmonic, v3, eff_date, owner }',
      rule: 'Fetches governed formula, variants, and division-permitted semantic views; never exposes raw warehouse tables.',
      fallback: 'Returns actionable MISSING_CATALOG_ENTRY error rather than letting LLM guess columns.'
    },
    {
      id: 'query_compute',
      name: '3. Query / Compute',
      role: 'compute_metric · guarded_sql',
      schema: 'compute_metric(metric_id, entity_ids[], as_of) -> { val, inputs, ver, query_id, coverage }',
      rule: '80% typed semantic queries; 20% guarded text-to-SQL over semantic views (AST validator, read-only, row cap, dry-run cost).',
      fallback: 'Dry-run cost or AST rejection returns explicit actionable hint to narrow date/filter scope.'
    },
    {
      id: 'doc_retrieval',
      name: '4. Doc Retrieval',
      role: 'Permissioned Hybrid RAG',
      schema: 'doc_retrieval(query, identity_acl[], eff_date) -> { chunks[], doc_ids[], pages[] }',
      rule: 'Structure-chunked hybrid BM25 + vector + rerank with caller ACLs applied BEFORE similarity.',
      fallback: 'Zero permitted chunks reports explicit documentation gap.'
    },
    {
      id: 'calculator_sandbox',
      name: '5. Calculator Sandbox',
      role: 'Deterministic Math',
      schema: 'calculator_sandbox(expr, inputs{}, precision=2) -> { value, formula_trace }',
      rule: 'Executes weighted harmonic means, spreads vs. benchmark, and bps deltas deterministically.',
      fallback: 'EPS <= 0 or division by zero returns null (N/M) + coverage caveat.'
    },
    {
      id: 'entitlement_check',
      name: '6. Entitlement Check',
      role: 'check_access (OPA / ABAC)',
      schema: 'check_access(identity_jwt, resource_id) -> { allow|mask|deny, rls_predicates }',
      rule: 'Runs deterministically before any data query; enforces row/col/doc ACLs and Chinese walls.',
      fallback: 'Fail-closed DENY on policy error; returns benchmark-only or escalation options.'
    },
    {
      id: 'citation_binder',
      name: '7. Citation / Provenance',
      role: 'Numeric Post-Check',
      schema: 'verify_citations(draft, turn_tool_ids[]) -> { pass|block, citations[], as_of, ver }',
      rule: 'Checks every number in the draft against tool outputs minted THIS turn; blocks unsourced figures.',
      fallback: 'Mismatch blocks response and triggers tool re-verification or abstention.'
    },
    {
      id: 'human_escalation',
      name: '8. Escalation / Human Handoff',
      role: 'Steward + Access Handoff',
      schema: 'human_escalation(reason, checkpoint_id, target_owner) -> { ticket_id, hitl_pause }',
      rule: 'Handles access denials, low-confidence terminology, missing data, or write-action approvals.',
      fallback: 'Preserves encrypted HITL checkpoint so caller resumes immediately upon approval.'
    }
  ];

  let activeToolId = 'glossary_lookup';
  function renderToolGrid() {
    q('#tool-grid').innerHTML = TOOL_KINDS.map(t =>
      `<button type="button" class="tool-btn" data-tool="${t.id}" aria-pressed="${t.id === activeToolId}">` +
      `<b>${t.name}</b><span>${t.role}</span></button>`
    ).join('');
    all('#tool-grid button').forEach(b => { b.onclick = () => { activeToolId = b.dataset.tool; renderToolGrid(); }; });
    const t = TOOL_KINDS.find(x => x.id === activeToolId) || TOOL_KINDS[0];
    q('#tool-detail').innerHTML =
      `<div style="font:700 14px var(--f-display);color:var(--accent);margin-bottom:8px">${t.name} · ${t.role}</div>` +
      `<div class="node-detail-grid">` +
      `<div><span>Typed Input / Output</span><code>${t.schema}</code></div>` +
      `<div><span>Contract Invariant</span>${t.rule}</div>` +
      `<div><span>Actionable Error / Fallback</span>${t.fallback}</div>` +
      `</div>`;
  }
  renderToolGrid();
  q('#tools-reset').onclick = () => { activeToolId = 'glossary_lookup'; renderToolGrid(); };

  window.addEventListener('learn:theme', () => {
    renderWp();
    drawToolSysFlow();
  });

  SD.finish();
})();
