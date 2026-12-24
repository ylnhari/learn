/* Original synthetic Meridian Bank simulations. No external requests or real bank data. */
(() => {
  'use strict';

  const q = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const num = (v, d = 1) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => `${num(100 * v, d)}%`;
  const metrics = (sel, rows) => {
    q(sel).innerHTML = rows
      .map(([value, label, cls]) => `<div class="metric ${cls || ''}"><b>${value}</b><span>${label}</span></div>`)
      .join('');
  };

  SD.setGlossary([
    ['ontology', 'ontology'],
    ['methodology catalog', 'methodology-catalog'],
    ['metric catalog', 'methodology-catalog'],
    ['semantic layer', 'semantic-layer'],
    ['text-to-SQL', 'text-to-sql'],
    ['RAG', 'rag'],
    ['progressive skill disclosure', 'progressive-disclosure'],
    ['progressive disclosure', 'progressive-disclosure'],
    ['skill registry', 'skill-registry'],
    ['entitlements', 'entitlement'],
    ['entitlement', 'entitlement'],
    ['Chinese walls', 'chinese-wall'],
    ['information barriers', 'chinese-wall'],
    ['checkpointing', 'checkpoint']
  ]);

  /* ==================== SECTION 01: SCALE & SMALL/LARGE COST ESTIMATOR ==================== */
  const estInputs = [
    { id: 'dau', label: 'Daily active employees', min: 1000, max: 25000, step: 1000, value: 6000 },
    { id: 'qpd', label: 'Queries / active user / day', min: 2, max: 20, step: 1, value: 8 },
    { id: 'peak', label: 'Peak / average burst', min: 1.5, max: 6.0, step: 0.5, value: 3.5 },
    { id: 'skills', label: 'Total bank skills in registry', min: 8, max: 64, step: 4, value: 32 },
    { id: 'fanout', label: 'Skills invoked / query (avg)', min: 1.0, max: 3.0, step: 0.2, value: 1.4, fmt: v => num(v, 1) },
    { id: 'small_pct', label: 'Small-model hop share (%)', min: 50, max: 95, step: 5, value: 85, fmt: v => `${v}%` },
    { id: 'audit_kb', label: 'Audit + checkpoint KB / turn', min: 15, max: 120, step: 15, value: 45 },
    { id: 'days', label: 'Audit retention (days)', min: 90, max: 2555, step: 5, value: 365 }
  ];

  const estimate = v => {
    const qDay = v.dau * v.qpd;
    const avgQps = qDay / 86400;
    const peakQps = avgQps * v.peak;
    const peakToolQps = peakQps * v.fanout * 3.2;
    const progTokensTurn = 1400 + v.skills * 65 + v.fanout * 900;
    const eagerTokensTurn = 1400 + v.skills * 900;
    // Illustrative blended cost: small model ~$0.15/1M tok, large model ~$3.00/1M tok
    const smallShare = v.small_pct / 100;
    const blendedPerM = smallShare * 0.15 + (1 - smallShare) * 3.0;
    const dailyCostUsd = (qDay * progTokensTurn / 1e6) * blendedPerM;
    const storageBytes = qDay * v.audit_kb * 1000 * v.days;
    return { qDay, avgQps, peakQps, peakToolQps, progTokensTurn, eagerTokensTurn, dailyCostUsd, storageBytes };
  };

  const estValues = () => Object.fromEntries(estInputs.map((x, i) => [x.id, +all('#est input')[i].value]));

  SD.estimator('#est', {
    svg: '#est-svg',
    inputs: estInputs,
    outputs: [
      { label: 'Queries / day', f: v => estimate(v).qDay, fmt: 'num', formula: 'DAU × queries/user' },
      { label: 'Peak user QPS', f: v => estimate(v).peakQps, fmt: 'qps', formula: '(queries/day ÷ 86,400) × burst' },
      { label: 'Peak tool-call QPS', f: v => estimate(v).peakToolQps, fmt: 'qps', formula: 'peak QPS × avg skills × 3.2 tools' },
      { label: 'Tokens/turn (Progressive)', f: v => estimate(v).progTokensTurn, fmt: 'num', formula: '1400 + skills×65 + fanout×900' },
      { label: 'Tokens/turn (Eager naive)', f: v => estimate(v).eagerTokensTurn, fmt: 'num', formula: '1400 + skills×900', warn: (x, v) => x > 24000 || v.skills >= 32 },
      { label: 'Audit + replay storage', f: v => estimate(v).storageBytes, fmt: 'bytes', formula: 'queries/day × KB × 1000 × days' }
    ]
  });

  all('#est input').forEach((el, i) => { el.id = `est-${estInputs[i].id}`; });

  function syncEst() {
    const v = estValues();
    const r = estimate(v);
    const savings = 1 - r.progTokensTurn / r.eagerTokensTurn;
    q('#scale-summary').innerHTML =
      `<span class="badge t-derived">Derived</span> <b>${SD.fmt.num(r.qDay)}</b> queries/day (<b>${num(r.peakQps, 2)}</b> peak queries/s, ` +
      `${num(r.peakToolQps, 1)} tool calls/s); progressive disclosure saves <b>${pct(savings, 0)}</b>/turn; ` +
      `<b>${v.small_pct}%/${100 - v.small_pct}%</b> small/large split ≈ <b>$${num(r.dailyCostUsd, 0)}/day</b>; ${SD.fmt.bytes(r.storageBytes)} audit. <a href="#estimator">Estimator</a>`;
  }

  all('#est input').forEach(el => el.addEventListener('input', syncEst));
  q('#est-reset').onclick = () => {
    all('#est input').forEach((el, i) => {
      el.value = estInputs[i].value;
      el.dispatchEvent(new Event('input'));
    });
  };
  syncEst();

  /* ==================== SECTION 02: ARCHITECTURE (GOVERNANCE WRAPS ALL + IDENTITY TO DATA) ==================== */
  const NODE_META = {
    gw: {
      name: 'Gateway (SSO + Identity + Input Guardrails)',
      role: 'Authenticates caller via corporate SSO/OIDC, strips injection attempts & PII, checks scope, and mints an immutable on-behalf-of identity token.',
      disclosure: 'Identity claims travel untouched to every downstream tool and data store.',
      fallback: 'Invalid JWT -> 401; prompt injection or out-of-scope query -> blocked before orchestrator.'
    },
    orch: {
      name: 'Router / Orchestrator',
      role: 'Reads division-filtered Tier-1 skill summaries, runs resolve_terms first, routes to single skill or fans out across divisions, and composes cited output.',
      disclosure: 'Uses small fast model for routing; never holds raw table schemas or restricted division prompts.',
      fallback: 'Low-confidence intent triggers user clarification instead of blind tool execution.'
    },
    skills: {
      name: 'Division Agents with Skills (AM · Product · Risk · Finance)',
      role: 'Domain-scoped skills (e.g. valuation-multiples, issuer-concentration) loaded progressively with allowed tools and references.',
      disclosure: 'Isolated skill/sub-agent contexts prevent cross-division instruction or row leakage.',
      fallback: 'Cross-wall requests route to denial + benchmark-only or human escalation.'
    },
    tools: {
      name: 'Typed Tool Layer (8 Governed Families)',
      role: 'Exposes strict JSON-schema tools: resolve_terms, get_metric_definition, compute_metric, guarded_sql, doc_retrieval, calculator_sandbox, check_access, citation_binder.',
      disclosure: 'Carries caller on-behalf-of identity; enforces read-only default and small bounded outputs.',
      fallback: 'Actionable structured errors tell the agent what failed without leaking stack traces.'
    },
    sem: {
      name: 'Semantic Layer + Metrics Catalog',
      role: 'Certified metrics (pe_ratio = price / eps_ttm, v3 harmonic mean, Equity Research) + guarded text-to-SQL semantic views with RLS.',
      disclosure: 'Enforces row/column entitlements directly from caller identity.',
      fallback: 'Negative/zero EPS returns null (N/M) + coverage %; missing data escalates.'
    },
    kg: {
      name: 'Glossary + Knowledge Graph',
      role: 'Maps synonyms ("P by E" -> pe_ratio), division senses ("Exposure" notional vs. EAD), and metric->formula->inputs->tables->owner->divisions.',
      disclosure: 'Top 20–50 terms in prompt; full ontology via resolve_terms.',
      fallback: 'Failed matches queue for steward approval behind an eval gate.'
    },
    docs: {
      name: 'Hybrid Doc Index (Permissioned RAG)',
      role: 'Structured chunks with metadata + BM25 + dense vector + reranker for policy rules, methodology docs, and PM commentary.',
      disclosure: 'Caller division ACL filters applied strictly BEFORE similarity scoring.',
      fallback: 'Zero accessible chunks reports explicit coverage gap without guessing.'
    },
    gov: {
      name: 'Governance Plane (Wraps All Layers)',
      role: 'Enforces OPA entitlements, input/output/advice filters, numeric post-check, encrypted 6-type checkpoints, and offline/online eval telemetry.',
      disclosure: 'Runs out-of-band from LLM reasoning across every hop from gateway to data.',
      fallback: 'Any unsourced numeric token or ACL mismatch blocks output and alerts.'
    }
  };

  const archSpec = {
    viewBox: [920, 490],
    controls: '#arch-ctl',
    note: '#arch-note',
    nodes: [
      { id: 'gw', label: 'Gateway', sub: 'SSO + Guardrails', x: 34, y: 66, w: 146, h: 56, kind: 'edge' },
      { id: 'orch', label: 'Router / Orch', sub: 'Tier-1 skills', x: 222, y: 66, w: 152, h: 56, kind: 'service' },
      { id: 'skills', label: 'Division Skills', sub: 'AM · Prod · Risk · Fin', x: 420, y: 66, w: 164, h: 56, kind: 'worker' },
      { id: 'tools', label: 'Typed Tool Layer', sub: '8 tools + calc', x: 630, y: 66, w: 164, h: 56, kind: 'service' },
      { id: 'sem', label: 'Semantic + Catalog', sub: 'RLS + pe_ratio v3', x: 180, y: 238, w: 184, h: 58, kind: 'store' },
      { id: 'kg', label: 'Glossary + KG', sub: 'Senses + Entities', x: 416, y: 238, w: 172, h: 58, kind: 'cache' },
      { id: 'docs', label: 'Hybrid Doc Index', sub: 'ACL before vector', x: 640, y: 238, w: 172, h: 58, kind: 'store' },
      { id: 'gov', label: 'Governance Plane', sub: 'ACL · PostCheck · Ckpt', x: 368, y: 342, w: 224, h: 54, kind: 'external' }
    ],
    edges: [
      { from: 'gw', to: 'orch' },
      { from: 'orch', to: 'skills' },
      { from: 'skills', to: 'tools' },
      { from: 'tools', to: 'sem' },
      { from: 'tools', to: 'kg' },
      { from: 'tools', to: 'docs' },
      { from: 'orch', to: 'kg', dashed: true },
      { from: 'gov', to: 'tools', dashed: true }
    ],
    flows: [
      {
        name: 'Flow A · Certified metric (P by E)',
        steps: [
          { from: 'gw', to: 'orch', note: 'Gateway verifies AM PM SSO identity, passes input guardrails, and forwards identity to Router.' },
          { from: 'orch', to: 'kg', note: 'resolve_terms maps "P by E" -> metric:pe_ratio (0.98) and resolves fund:Y-001 + benchmark via KG.' },
          { from: 'orch', to: 'skills', note: 'Router loads valuation-multiples skill instructions on demand (progressive disclosure).' },
          { from: 'skills', to: 'tools', note: 'Typed tools call check_access (allowed), get_metric_definition (v3 harmonic mean), and compute_metric.' },
          { from: 'tools', to: 'sem', note: 'Identity reaches Semantic Layer RLS; computes Fund Y (20.89x) and benchmark (19.25x) with tool checkpoint.' },
          { from: 'gov', to: 'tools', note: 'Numeric post-check confirms all numbers match this turn’s tools; saves audit snapshot.' }
        ]
      },
      {
        name: 'Flow B · Permissioned RAG policy',
        steps: [
          { from: 'gw', to: 'orch', note: 'Risk analyst enters with verified division=risk JWT and passes PII/injection checks.' },
          { from: 'orch', to: 'skills', note: 'Router loads Risk skill body; Product/AM skills stay unseen.' },
          { from: 'skills', to: 'tools', note: 'Skill invokes doc_retrieval with caller identity attached.' },
          { from: 'tools', to: 'docs', note: 'Hybrid Doc Index applies division_acl BEFORE BM25+vector similarity, reranks, and returns cited chunks.' },
          { from: 'gov', to: 'tools', note: 'Output guardrails verify citations, effective date, and advice filter before reply.' }
        ]
      },
      {
        name: 'Flow C · Hybrid fan-out (10% issuer limit)',
        steps: [
          { from: 'gw', to: 'orch', note: 'Risk officer asks if Desk A breaches the 10% single-issuer cap.' },
          { from: 'orch', to: 'skills', note: 'Router fans out to isolated Risk Exposure and Policy sub-agent contexts.' },
          { from: 'skills', to: 'tools', note: 'Tools fetch live issuer exposures via Semantic Layer and guideline text via Hybrid Doc Index.' },
          { from: 'tools', to: 'sem', note: 'Semantic Layer returns caller-entitled Desk A issuer weights.' },
          { from: 'tools', to: 'docs', note: 'Hybrid Doc Index returns Policy §4.2 10% limit and waiver rules.' },
          { from: 'gov', to: 'tools', note: 'Calculator computes headroom and numeric post-check verifies both figures before merge.' }
        ]
      }
    ]
  };

  let activeNodeId = 'orch';
  function renderNodeInspector(id) {
    activeNodeId = id;
    const m = NODE_META[id];
    if (!m) return;
    all('#node-pills button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.node === id)));
    q('#node-detail').innerHTML =
      `<div style="font:700 14px var(--f-display);margin-bottom:8px;color:var(--accent)">${m.name}</div>` +
      `<div class="node-detail-grid">` +
      `<div><span>Responsibility</span>${m.role}</div>` +
      `<div><span>Identity &amp; Boundary</span>${m.disclosure}</div>` +
      `<div><span>Failure Fallback</span>${m.fallback}</div>` +
      `</div>`;
  }

  q('#node-pills').innerHTML = archSpec.nodes
    .map(n => `<button type="button" data-node="${n.id}" aria-pressed="${n.id === activeNodeId}">${n.label}</button>`)
    .join('');
  all('#node-pills button').forEach(b => { b.onclick = () => renderNodeInspector(b.dataset.node); });

  function wireArchSvgNodes() {
    const svg = q('#arch-svg');
    // Prepend Governance Wrapper frame + Identity-to-Data lane cleanly behind nodes
    if (!svg.querySelector('.gov-wrap-frame')) {
      const wrap = S('g', { class: 'gov-wrap-frame' });
      R(wrap, 14, 14, 892, 424, 'fill:none;stroke:var(--accent);stroke-width:1.6;stroke-dasharray:7 5;opacity:.75', { rx: 14 });
      T(wrap, 28, 34, 'GOVERNANCE WRAPS ALL · Identity (SSO/JWT) travels end-to-end to Data Layer · Audit & Checkpoints', {
        style: 'font-size:11px;font-weight:800;fill:var(--accent)'
      });
      R(wrap, 28, 174, 864, 24, 'fill:var(--accent-soft);stroke:var(--line)', { rx: 6 });
      T(wrap, 460, 190, 'ON-BEHALF-OF IDENTITY PROPAGATION LANE (Gateway -> Router -> Skills -> Tools -> RLS / ACL)', {
        'text-anchor': 'middle',
        style: 'font-size:10.5px;font-weight:700;fill:var(--ink)'
      });
      svg.prepend(wrap);
    }

    const rects = [...svg.querySelectorAll('rect')];
    archSpec.nodes.forEach(n => {
      const r = rects.find(el => +el.getAttribute('x') === n.x && +el.getAttribute('y') === n.y);
      if (!r) return;
      r.classList.add('arch-node-hit');
      r.setAttribute('tabindex', '0');
      r.setAttribute('role', 'button');
      r.setAttribute('aria-label', `Inspect ${n.label}`);
      r.onclick = () => renderNodeInspector(n.id);
      r.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); renderNodeInspector(n.id); }
      };
    });
  }

  const arch = SD.arch('#arch-svg', archSpec);
  new MutationObserver(() => wireArchSvgNodes()).observe(q('#arch-svg'), { childList: true });
  wireArchSvgNodes();
  renderNodeInspector(activeNodeId);

  q('#arch-reset').onclick = () => {
    const first = q('#arch-ctl .seg button');
    if (first) first.click(); else arch.setFlow(0);
    renderNodeInspector('orch');
  };

  /* ==================== SECTION 03: RAG PIPELINE SVG & ROUTE CHOOSER ==================== */
  function drawRagPipeline() {
    const svg = q('#rag-svg');
    clear(svg);
    const W = 860, H = 166;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const steps = [
      { t: '1. Parse', sub: 'PDF / tables', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '2. Chunk', sub: 'By structure', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '3. Metadata', sub: 'doc + ACL[]', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: 'ACL Gate', sub: 'PRE-FILTER', col: 'color-mix(in srgb,var(--rose) 12%,var(--surface))', sc: 'var(--rose)', tc: 'var(--rose)' },
      { t: '4. Embed+BM25', sub: 'Hybrid search', col: 'var(--accent-soft)', sc: 'var(--accent)' },
      { t: '5. Rerank', sub: 'Top-k cross', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '6. Cite', sub: 'Doc + page', col: 'color-mix(in srgb,var(--good) 12%,var(--surface))', sc: 'var(--good)', tc: 'var(--good)' }
    ];

    const bw = 104, gap = 14, sx = 20, y = 38, bh = 68;
    steps.forEach((s, i) => {
      const x = sx + i * (bw + gap);
      if (i > 0) L(svg, x - gap + 2, y + bh / 2, x - 2, y + bh / 2, 'stroke:var(--muted);stroke-width:1.6');
      R(svg, x, y, bw, bh, `fill:${s.col};stroke:${s.sc};stroke-width:${s.tc ? 2 : 1.2}`, { rx: 9 });
      T(svg, x + bw / 2, y + 27, s.t, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${s.tc || 'var(--ink)'}` });
      T(svg, x + bw / 2, y + 48, s.sub, { 'text-anchor': 'middle', style: `font-size:10px;font-weight:600;fill:${s.tc || 'var(--muted)'}` });
    });

    T(svg, 20, 138, 'Invariant: division_acl[] filters the candidate set BEFORE vector + BM25 similarity scoring.', {
      style: 'font-size:11.5px;font-weight:700;fill:var(--rose)'
    });
  }
  drawRagPipeline();

  const ROUTE_QUESTIONS = [
    {
      id: 'pe',
      q: '1. Fund Y P/E vs. benchmark',
      cards: [
        { title: 'Typed Tool (Top 80%)', tag: 'RECOMMENDED', cls: 'ok', win: true,
          body: 'compute_metric(pe_ratio, v3) fetches price / eps_ttm via Semantic Layer using weighted harmonic mean.' },
        { title: 'Guarded Text-to-SQL', tag: 'AVOID', cls: 'warn', win: false,
          body: 'Unnecessary risk of arithmetic average error or missing EPS <= 0 null exclusion.' },
        { title: 'Permissioned RAG', tag: 'WRONG FIT', cls: 'no', win: false,
          body: 'Never RAG over holdings rows or quarterly snapshot PDFs for live ratios.' }
      ],
      note: 'Certified KPIs hit typed semantic tools (top 80% of structured queries).'
    },
    {
      id: 'adhoc',
      q: '2. Ad-hoc Q3 fee by cohort',
      cards: [
        { title: 'Typed Tool (Top 80%)', tag: 'MISSING SLICE', cls: 'warn', win: false,
          body: 'Novel onboarding cohort × fee tier slice is not in the pre-built parametric tools.' },
        { title: 'Guarded Text-to-SQL', tag: 'RECOMMENDED', cls: 'ok', win: true,
          body: 'Generates SQL over semantic views with AST validator, read-only role, row limits, and dry-run cost cap.' },
        { title: 'Permissioned RAG', tag: 'WRONG FIT', cls: 'no', win: false,
          body: 'Cannot group and sum live warehouse records across arbitrary date cohorts.' }
      ],
      note: 'Long-tail 20% uses guarded text-to-SQL over the semantic layer (never raw tables).'
    },
    {
      id: 'underperf',
      q: '3. Hybrid: Fund Y underperformance',
      cards: [
        { title: 'Typed Tool (Attribution)', tag: 'HYBRID PART A', cls: 'ok', win: true,
          body: 'Queries sector/security attribution numbers deterministically from Semantic Layer.' },
        { title: 'Guarded Text-to-SQL', tag: 'NOT NEEDED', cls: 'warn', win: false,
          body: 'Attribution metrics already exist in typed portfolio query tools.' },
        { title: 'Permissioned RAG', tag: 'HYBRID PART B', cls: 'ok', win: true,
          body: 'Retrieves PM quarterly commentary memos (ACL filtered before similarity) for qualitative drivers.' }
      ],
      note: 'Hybrid case: underperformance = query attribution + PM commentary.'
    },
    {
      id: 'elig',
      q: '4. Hybrid: Client eligibility',
      cards: [
        { title: 'Typed Tool (Client Attrs)', tag: 'HYBRID PART A', cls: 'ok', win: true,
          body: 'Queries client accreditation tier, jurisdiction, and risk profile from governed CRM/KYC view.' },
        { title: 'Guarded Text-to-SQL', tag: 'OPTIONAL', cls: 'warn', win: false,
          body: 'Only if a novel attribute join is missing from typed client lookup.' },
        { title: 'Permissioned RAG', tag: 'HYBRID PART B', cls: 'ok', win: true,
          body: 'Retrieves product suitability policy rules with exact section citations.' }
      ],
      note: 'Hybrid case: eligibility = policy (RAG) + client attributes (structured query).'
    },
    {
      id: 'issuer',
      q: '5. Hybrid: 10% issuer limit',
      cards: [
        { title: 'Typed Tool (Exposures)', tag: 'HYBRID PART A', cls: 'ok', win: true,
          body: 'Computes live single-issuer weight / NAV across caller-entitled books via Semantic Layer.' },
        { title: 'Guarded Text-to-SQL', tag: 'NOT NEEDED', cls: 'warn', win: false,
          body: 'Issuer concentration exposure is a certified Risk metric.' },
        { title: 'Permissioned RAG', tag: 'HYBRID PART B', cls: 'ok', win: true,
          body: 'Retrieves investment policy 10% issuer limit clause & active waiver conditions.' }
      ],
      note: 'Hybrid case: 10% issuer limit = policy (RAG) + exposures (structured query).'
    }
  ];

  let activeRouteId = 'pe';
  function renderRouteChooser() {
    q('#route-q-list').innerHTML = ROUTE_QUESTIONS.map(r =>
      `<button type="button" class="btn" data-rq="${r.id}" aria-pressed="${r.id === activeRouteId}">${r.q}</button>`
    ).join('');
    all('#route-q-list button').forEach(b => { b.onclick = () => { activeRouteId = b.dataset.rq; renderRouteChooser(); }; });
    const cur = ROUTE_QUESTIONS.find(r => r.id === activeRouteId) || ROUTE_QUESTIONS[0];
    q('#route-cards').innerHTML = cur.cards.map(c =>
      `<div class="route-card ${c.win ? 'win' : 'lose'}">` +
      `<div class="route-card-head"><h4>${c.title}</h4><span class="route-tag ${c.cls}">${c.tag}</span></div>` +
      `<p>${c.body}</p></div>`
    ).join('');
    q('#route-note').innerHTML = `<b>Routing Decision.</b> ${cur.note}`;
  }
  renderRouteChooser();
  q('#route-reset').onclick = () => { activeRouteId = 'pe'; renderRouteChooser(); };

  /* ==================== SECTION 04: KG SVG & TERMINOLOGY RESOLVER ==================== */
  function drawKgChain() {
    const svg = q('#kg-svg');
    clear(svg);
    const W = 860, H = 152;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const nodes = [
      { k: 'METRIC', v: 'pe_ratio', sub: 'v3 · 2025-04-01' },
      { k: 'FORMULA', v: 'price / eps_ttm', sub: 'Harmonic mean' },
      { k: 'INPUTS', v: 'close + eps_ttm', sub: 'null if EPS<=0' },
      { k: 'TABLES', v: 'am.holdings_qtr', sub: 'fin.eps_ttm' },
      { k: 'OWNER', v: 'Equity Research', sub: 'Stewarded' },
      { k: 'DIVISIONS', v: 'AM · Fin · Risk', sub: 'Product: masked' }
    ];

    const bw = 124, gap = 15, sx = 20, y = 32, bh = 74;
    nodes.forEach((n, i) => {
      const x = sx + i * (bw + gap);
      if (i > 0) L(svg, x - gap + 2, y + bh / 2, x - 2, y + bh / 2, 'stroke:var(--accent);stroke-width:1.6');
      R(svg, x, y, bw, bh, `fill:${i === 0 ? 'var(--accent-soft)' : 'var(--surface-2)'};stroke:${i === 0 ? 'var(--accent)' : 'var(--line)'};stroke-width:1.3`, { rx: 9 });
      T(svg, x + bw / 2, y + 20, n.k, { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:800;fill:var(--accent)' });
      T(svg, x + bw / 2, y + 40, n.v, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--ink)' });
      T(svg, x + bw / 2, y + 58, n.sub, { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
    });

    T(svg, 20, 134, 'Prompt holds only top 20–50 terms; resolve_terms queries the full versioned KG + Entity Registry first.', {
      style: 'font-size:11px;font-weight:600;fill:var(--muted)'
    });
  }
  drawKgChain();

  const TERM_DIVS = {
    asset_mgmt: 'Asset Mgmt',
    markets: 'Markets',
    credit_risk: 'Credit Risk',
    finance: 'Finance'
  };

  const TERM_PRESETS = ['P by E', 'PE', 'P/E', 'price-earnings', 'Exposure', 'CET1 ratio', 'adjusted vibe yield'];

  let termDiv = 'asset_mgmt';

  function resolveTerm(raw, div) {
    const norm = String(raw || '').toLowerCase().replace(/[’']/g, '').replace(/\bby\b/g, '/').replace(/[^a-z0-9/\s-]/g, ' ').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
    const compact = norm.replace(/[\s/-]/g, '');

    if (['p/e', 'pe', 'peratio', 'priceearnings', 'pricetoearnings', 'earningsmultiple'].includes(compact)) {
      const exact = ['p/e', 'pe', 'p by e', 'price-earnings'].includes(norm);
      return {
        hit: true,
        tier: exact ? 'Exact Map' : 'Fuzzy / Alias',
        conf: exact ? 0.98 : 0.93,
        id: 'metric:pe_ratio',
        sense: 'Canonical Equity Valuation (All Entitled Divisions)',
        lineage: 'pe_ratio -> price / eps_ttm -> eq_prices, eps_ttm -> am.holdings_qtr -> Equity Research -> AM/Fin/Risk',
        entity: 'e.g. fund:Y-001, bench:MSCI_CORE',
        version: 'v3 (eff. 2025-04-01)'
      };
    }
    if (compact.includes('exposure')) {
      const isCredit = div === 'credit_risk';
      return {
        hit: true,
        tier: 'Division-Scoped Sense',
        conf: div === 'asset_mgmt' || div === 'finance' ? 0.72 : 0.96,
        clarify: div === 'asset_mgmt' || div === 'finance',
        id: isCredit ? 'metric:exposure_ead' : 'metric:exposure_notional',
        sense: isCredit
          ? 'Credit Risk sense -> EAD (Exposure at Default = Drawn + CCF × Undrawn)'
          : div === 'markets'
            ? 'Markets sense -> Gross / Net Notional Exposure'
            : 'Ambiguous across divisions: Markets (Notional) vs. Credit Risk (EAD)',
        lineage: isCredit
          ? 'exposure_ead -> drawn + ccf*undrawn -> credit.facilities -> Credit Risk -> Credit Risk / Finance'
          : 'exposure_notional -> qty * spot_price -> mkt.positions -> Markets Desk -> Markets / Risk',
        entity: isCredit ? 'e.g. obligor:CORP_441' : 'e.g. desk:EQ_DERIV_02',
        version: 'v2 (steward-approved)'
      };
    }
    if (compact.includes('cet1')) {
      return {
        hit: true,
        tier: 'Exact Map',
        conf: 0.97,
        id: 'metric:cet1_ratio',
        sense: 'Basel III Common Equity Tier 1 Ratio',
        lineage: 'cet1_ratio -> cet1_capital / rwa_total -> fin.reg_cap, risk.rwa -> Treasury -> Finance/Risk',
        entity: 'entity:BANK_HOLDCO',
        version: 'v4 (eff. 2025-01-01)'
      };
    }
    if (compact.includes('priceearning') || compact.includes('earningmult')) {
      return {
        hit: true,
        tier: 'Embedding Fallback',
        conf: 0.84,
        id: 'metric:pe_ratio',
        sense: 'Matched via dense synonym embedding -> pe_ratio',
        lineage: 'pe_ratio -> price / eps_ttm -> eq_prices, eps_ttm -> am.holdings_qtr -> Equity Research -> AM/Fin/Risk',
        entity: 'e.g. fund:Y-001',
        version: 'v3 (eff. 2025-04-01)'
      };
    }
    return { hit: false, tier: 'Exact -> Fuzzy -> Embed (No Hit)', conf: 0.31, norm };
  }

  function renderTermResolver(phrase) {
    seg(q('#term-div-seg'), Object.entries(TERM_DIVS).map(([v, l]) => ({ v, l })), termDiv, v => {
      termDiv = v; renderTermResolver();
    });
    const input = q('#term-input');
    if (phrase !== undefined) input.value = phrase;
    const val = input.value;
    const res = resolveTerm(val, termDiv);

    q('#term-chips').innerHTML = TERM_PRESETS.map(p =>
      `<button type="button" class="chip" data-tp="${p}" aria-pressed="${p.toLowerCase() === val.trim().toLowerCase()}">${p}</button>`
    ).join('');
    all('#term-chips button').forEach(b => { b.onclick = () => renderTermResolver(b.dataset.tp); });

    const pipe = q('#term-pipeline');
    if (res.hit && !res.clarify) {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b>${res.tier} (${num(res.conf, 2)})</b><small>Exact -> Fuzzy -> Embedding cascade</small></div>` +
        `<div class="term-step"><span>2. Division-Scoped Sense</span><b>${TERM_DIVS[termDiv]}</b><small>${res.sense}</small></div>` +
        `<div class="term-step"><span>3. Canonical ID + Entity</span><b>${res.id}</b><small>${res.entity} · ${res.version}</small></div>` +
        `</div>` +
        `<div class="catalog-card">` +
        `<h4>Knowledge Graph Lineage · <code>${res.id}</code></h4>` +
        `<div class="catalog-grid">` +
        `<div><span>KG Path</span><code>${res.lineage}</code></div>` +
        `<div><span>Prompt Budget Rule</span>Only top 20–50 active terms sit in prompt; full map queried via <code>resolve_terms</code>.</div>` +
        `</div></div>`;
      q('#term-note').innerHTML =
        `<b>Resolved (${num(res.conf, 2)} confidence).</b> <code>"${val}"</code> in <b>${TERM_DIVS[termDiv]}</b> resolved deterministically to <code>${res.id}</code> before query planning.`;
    } else if (res.hit && res.clarify) {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b style="color:var(--amber)">${res.tier} (${num(res.conf, 2)})</b><small>Confidence below 0.85 threshold</small></div>` +
        `<div class="term-step"><span>2. Division Conflict</span><b>${TERM_DIVS[termDiv]}</b><small>${res.sense}</small></div>` +
        `<div class="term-step"><span>3. Action</span><b style="color:var(--amber)">CLARIFY WITH USER</b><small>Ask Markets Notional vs. Credit Risk EAD</small></div>` +
        `</div>`;
      q('#term-note').innerHTML =
        `<b>Low-Confidence Clarification.</b> Outside Markets or Credit Risk, <code>"Exposure"</code> has competing senses (Notional vs. EAD). The bot asks the caller to disambiguate instead of guessing.`;
    } else {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b style="color:var(--rose)">NO_CANONICAL_MATCH (${num(res.conf, 2)})</b><small>Exact, fuzzy, and embedding all &lt; 0.70</small></div>` +
        `<div class="term-step"><span>2. User Action</span><b style="color:var(--amber)">CLARIFY + ABSTAIN</b><small>Never invent SQL or formula</small></div>` +
        `<div class="term-step"><span>3. Governance Loop</span><b>STEWARD QUEUE</b><small>Stewards approve new versioned synonym</small></div>` +
        `</div>`;
      q('#term-note').innerHTML =
        `<b>Failure → decision · STEWARD APPROVAL LOOP.</b> Failed resolution of <code>"${val}"</code> pauses numeric output, clarifies with the user, and logs a candidate synonym for data stewards to approve (versioned behind eval gate).`;
    }
  }

  q('#term-go').onclick = () => renderTermResolver();
  q('#term-input').addEventListener('keydown', e => { if (e.key === 'Enter') renderTermResolver(); });
  q('#term-reset').onclick = () => { termDiv = 'asset_mgmt'; renderTermResolver('P by E'); };
  renderTermResolver('P by E');

  /* ==================== SECTION 05: WHY NAIVE AVERAGE OF P/Es IS WRONG ==================== */
  const HARM_SCENARIOS = {
    two_stock: {
      label: '2-Stock Proof (10x & 100x)',
      holdings: [
        { name: 'Stock A (Value)', w: 0.50, price: 100, eps: 10, pe: 10.0 },
        { name: 'Stock B (Growth)', w: 0.50, price: 100, eps: 1, pe: 100.0 }
      ],
      note: 'Two $100 holdings: total portfolio price is $200 and total earnings are $11 ($10 + $1). True portfolio P/E is $200 ÷ $11 = 18.18x—NOT the naive average (10 + 100) / 2 = 55.00x!'
    },
    fund_y: {
      label: 'Fund Y (with EPS <= 0 -> null)',
      holdings: [
        { name: 'Slice A (Core)', w: 0.40, price: 160, eps: 10.0, pe: 16.0 },
        { name: 'Slice B (Quality)', w: 0.36, price: 120, eps: 5.0, pe: 24.0 },
        { name: 'Slice C (Tech)', w: 0.18, price: 108, eps: 3.0, pe: 36.0 },
        { name: 'Slice D (EPS <= 0)', w: 0.06, price: 48, eps: -1.2, pe: null }
      ],
      note: 'Slice D (6.0% weight) has EPS = -$1.20 <= 0, so catalog v3 marks it null and excludes it. Weighted harmonic mean over the 94.0% covered weight gives 20.89x (vs. naive arithmetic 22.89x).'
    }
  };

  let activeHarmId = 'two_stock';
  function renderHarmonicLab() {
    seg(q('#harm-seg'), Object.entries(HARM_SCENARIOS).map(([v, o]) => ({ v, l: o.label })), activeHarmId, v => {
      activeHarmId = v; renderHarmonicLab();
    });

    const sc = HARM_SCENARIOS[activeHarmId];
    const covered = sc.holdings.filter(h => h.pe !== null && h.eps > 0);
    const covWeight = covered.reduce((a, h) => a + h.w, 0);
    const naiveMean = covered.reduce((a, h) => a + (h.w / covWeight) * h.pe, 0);
    const invSum = covered.reduce((a, h) => a + (h.w / h.pe), 0);
    const harmMean = covWeight / invSum;
    const errorPct = (naiveMean - harmMean) / harmMean;

    const svg = q('#harm-svg');
    clear(svg);
    const W = 740, H = 196;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 12, 10, W - 24, H - 20, 'fill:var(--surface-2);stroke:var(--line)', { rx: 12 });
    T(svg, 28, 34, `PORTFOLIO P/E AGGREGATION · ${sc.label.toUpperCase()}`, { style: 'font-size:12px;font-weight:800;fill:var(--accent)' });

    const maxVal = Math.max(naiveMean, harmMean, 25);
    const barX = 210, maxW = 360;

    // Row 1: Naive Arithmetic Mean (WRONG)
    const wNaive = (naiveMean / maxVal) * maxW;
    T(svg, 28, 76, 'Naive Arithmetic Mean', { style: 'font-size:12px;font-weight:700;fill:var(--rose)' });
    R(svg, barX, 58, wNaive, 26, 'fill:color-mix(in srgb,var(--rose) 25%,var(--surface));stroke:var(--rose);stroke-width:1.6', { rx: 6 });
    T(svg, barX + wNaive + 10, 76, `${num(naiveMean, 2)}x (WRONG +${pct(errorPct, 0)})`, { style: 'font-size:12px;font-weight:800;fill:var(--rose)' });

    // Row 2: Weighted Harmonic Mean (TRUE)
    const wHarm = (harmMean / maxVal) * maxW;
    T(svg, 28, 120, 'Weighted Harmonic Mean', { style: 'font-size:12px;font-weight:700;fill:var(--good)' });
    R(svg, barX, 102, wHarm, 26, 'fill:color-mix(in srgb,var(--good) 24%,var(--surface));stroke:var(--good);stroke-width:1.8', { rx: 6 });
    T(svg, barX + wHarm + 10, 120, `${num(harmMean, 2)}x (TRUE · v3 Catalog)`, { style: 'font-size:12px;font-weight:800;fill:var(--good)' });

    T(svg, 28, 164, `Holdings coverage: ${pct(covWeight, 1)} positive EPS · Rule: pe_ratio = null if EPS <= 0 · Owner: Equity Research`, {
      style: 'font-size:11px;font-weight:600;fill:var(--muted)'
    });

    metrics('#harm-stats', [
      [`${num(harmMean, 2)}x`, 'Weighted Harmonic Mean (True)', 'good'],
      [`${num(naiveMean, 2)}x`, 'Naive Arithmetic Mean (Wrong)', 'bad'],
      [`+${pct(errorPct, 1)}`, 'Naive upward distortion', 'warn'],
      [`${pct(covWeight, 1)}`, 'Positive-EPS weight coverage', '']
    ]);

    q('#harm-formula').innerHTML =
      `<div><b>Harmonic Formula</b> = ${num(covWeight, 2)} ÷ (${covered.map(h => `${num(h.w, 2)}/${num(h.pe, 0)}`).join(' + ')}) = ${num(covWeight, 2)} ÷ ${num(invSum, 4)} = <b>${num(harmMean, 2)}x</b></div>` +
      `<div><b>Naive (Wrong)</b> = ${covered.map(h => `${num(h.w / covWeight, 2)}×${num(h.pe, 0)}`).join(' + ')} = <b>${num(naiveMean, 2)}x</b></div>`;
    q('#harm-note').innerHTML = `<b>Mathematical Proof.</b> ${sc.note}`;
  }
  renderHarmonicLab();
  q('#harm-reset').onclick = () => { activeHarmId = 'two_stock'; renderHarmonicLab(); };

  /* ==================== SECTION 06: SKILL EXPOSURE LAB ==================== */
  const DIV_SKILLS = {
    asset_mgmt: { label: 'Asset Mgmt', visible: 12, loaded: 1, blockedNote: 'M&A Advisory and Retail Pricing skills filtered out of AM registry.' },
    finance: { label: 'Finance', visible: 18, loaded: 2, blockedNote: 'Desk-level Alpha Holdings hidden; GL & CET1 skills exposed.' },
    risk: { label: 'Risk', visible: 22, loaded: 2, blockedNote: 'Issuer concentration, VaR, & EAD skills exposed; HR/Comp hidden.' },
    product: { label: 'Product', visible: 9, loaded: 1, blockedNote: 'Only Product eligibility & onboarding skills visible; 23 desk skills hidden.' }
  };

  let skillState = { div: 'asset_mgmt', mode: 'progressive' };
  function renderSkillLab() {
    seg(q('#skill-div-seg'), Object.entries(DIV_SKILLS).map(([v, o]) => ({ v, l: o.label })), skillState.div, v => {
      skillState.div = v; renderSkillLab();
    });
    seg(q('#skill-mode-seg'), [
      { v: 'progressive', l: 'Progressive Disclosure (Chosen)' },
      { v: 'eager', l: 'Eager Load All 32 Skills' }
    ], skillState.mode, v => {
      skillState.mode = v; renderSkillLab();
    });

    const d = DIV_SKILLS[skillState.div];
    const baseTok = 1400;
    const isProg = skillState.mode === 'progressive';
    const headerTok = isProg ? d.visible * 65 : 0;
    const bodyTok = isProg ? d.loaded * 900 : 32 * 900;
    const refTok = isProg ? d.loaded * 420 : 32 * 420;
    const totalTok = baseTok + headerTok + bodyTok + refTok;
    const eagerTotal = baseTok + 32 * (900 + 420);

    const svg = q('#skill-svg');
    clear(svg);
    const W = 700, H = 196;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 12, 10, W - 24, H - 20, 'fill:var(--surface-2);stroke:var(--line)', { rx: 12 });
    T(svg, 28, 34, `SKILL DISCLOSURE BUDGET · ${d.label.toUpperCase()} (${isProg ? 'PROGRESSIVE' : 'EAGER NAIVE'})`, {
      style: 'font-size:12px;font-weight:800;fill:var(--accent)'
    });

    const barX = 28, barW = 644, barY = 56, barH = 34;
    const segs = isProg
      ? [
          { l: `Base (${baseTok})`, v: baseTok, fill: 'var(--g3)' },
          { l: `Names+Desc (${headerTok})`, v: headerTok, fill: 'var(--g1)' },
          { l: `Matched Instructions (${bodyTok})`, v: bodyTok, fill: 'var(--accent-soft)' },
          { l: `Step References (${refTok})`, v: refTok, fill: 'var(--g2)' }
        ]
      : [
          { l: `Base (${baseTok})`, v: baseTok, fill: 'var(--g3)' },
          { l: `All 32 Instructions (${bodyTok})`, v: bodyTok, fill: 'var(--g0)' },
          { l: `All 32 References (${refTok})`, v: refTok, fill: 'var(--rose)' }
        ];

    R(svg, barX, barY, barW, barH, 'fill:var(--surface);stroke:var(--line)', { rx: 6 });
    let cx = barX;
    segs.forEach(s => {
      const w = (s.v / eagerTotal) * barW;
      if (w > 2) R(svg, cx, barY, w, barH, `fill:${s.fill};stroke:var(--line);stroke-width:0.8`, { rx: 4 });
      cx += w;
    });

    segs.forEach((s, idx) => {
      const rx = 28 + (idx % 2) * 320;
      const ry = 114 + Math.floor(idx / 2) * 26;
      R(svg, rx, ry - 11, 13, 13, `fill:${s.fill};stroke:var(--line)`, { rx: 3 });
      T(svg, rx + 20, ry, s.l, { style: 'font-size:11.5px;font-weight:600;fill:var(--ink)' });
    });

    T(svg, 28, 174, `Total per-turn skill overhead: ${SD.fmt.num(totalTok)} tokens (${pct(totalTok / eagerTotal, 0)} of eager ceiling)`, {
      style: `font-size:11.5px;font-weight:700;fill:${isProg ? 'var(--good)' : 'var(--rose)'}`
    });

    metrics('#skill-stats', [
      [`${isProg ? d.visible : 32} / 32`, 'Division-filtered skills visible', isProg ? 'good' : 'bad'],
      [`${isProg ? d.loaded : 32}`, 'Full skill bodies loaded', isProg ? 'good' : 'bad'],
      [`${SD.fmt.num(totalTok)} tok`, 'Prompt tokens / turn', isProg ? 'good' : 'bad'],
      [`${isProg ? pct(1 - totalTok / eagerTotal, 0) : '0%'}`, 'Token reduction vs. eager', isProg ? 'good' : 'warn']
    ]);

    q('#skill-note').innerHTML = isProg
      ? `<b>Progressive Disclosure (${d.label}).</b> ${d.blockedNote} Names+descriptions enter prompt; full instructions load on match; references load at the execution step.`
      : `<b>Failure → decision · EAGER BLOAT.</b> Dumping all 32 skills costs <b>${SD.fmt.num(eagerTotal)}</b> tokens/turn and leaks restricted instructions across divisions.`;
  }
  renderSkillLab();
  q('#skill-reset').onclick = () => { skillState = { div: 'asset_mgmt', mode: 'progressive' }; renderSkillLab(); };

  /* ==================== SECTION 07: 8 TOOL FAMILIES ==================== */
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

  /* ==================== SECTION 08: CONTEXT BUDGETS (8k / 1k / 12k / 10k) & TECHNIQUES ==================== */
  const CTX_TECHNIQUES = [
    {
      id: 'budgets',
      label: '1. Per-Slot Budgets (8k/1k/12k/10k)',
      slots: [
        { l: 'System/Static Cached (8k)', tok: 8000, col: 'var(--g3)' },
        { l: 'Long-Term User Memory (1k)', tok: 1000, col: 'var(--g1)' },
        { l: 'Retrieved RAG/Catalog (12k)', tok: 12000, col: 'var(--accent-soft)' },
        { l: 'Session + Tool + Scratch (10k)', tok: 10000, col: 'var(--g2)' }
      ],
      pros: 'Hard per-slot ceilings stop retrieved PDFs or tool tables from evicting system rules or typed session state.',
      cons: 'Requires trimming/offloading when a single SQL query or RAG fetch exceeds its 12k/10k slot.',
      when: 'Always active across every turn (31k total working budget; 8k static slot prompt-cached).'
    },
    {
      id: 'compaction',
      label: '2. Compaction',
      slots: [
        { l: 'System/Static Cached (8k)', tok: 8000, col: 'var(--g3)' },
        { l: 'User Memory (1k)', tok: 1000, col: 'var(--g1)' },
        { l: 'Retrieved (12k)', tok: 12000, col: 'var(--accent-soft)' },
        { l: 'Compacted Summary + State (6k)', tok: 6000, col: 'var(--g2)' }
      ],
      pros: 'Summarizes older dialogue turns cleanly while keeping canonical metric_ids pinned outside prose.',
      cons: 'Never summarize raw numbers into prose—keep exact values in typed session state or re-query.',
      when: 'Sessions exceeding 8+ turns of multi-step portfolio follow-ups.'
    },
    {
      id: 'windowing',
      label: '3. Windowing',
      slots: [
        { l: 'System/Static Cached (8k)', tok: 8000, col: 'var(--g3)' },
        { l: 'User Memory (1k)', tok: 1000, col: 'var(--g1)' },
        { l: 'Retrieved (12k)', tok: 12000, col: 'var(--accent-soft)' },
        { l: 'Last K=4 Verbatim Turns (7k)', tok: 7000, col: 'var(--g2)' }
      ],
      pros: 'Zero summarization latency and predictable prompt size.',
      cons: 'Drops earlier entity constraints unless backed by typed session state.',
      when: 'Fast, single-topic Q&A exchanges.'
    },
    {
      id: 'jit',
      label: '4. Just-in-Time Loading',
      slots: [
        { l: 'System/Static Cached (8k)', tok: 8000, col: 'var(--g3)' },
        { l: 'User Memory (1k)', tok: 1000, col: 'var(--g1)' },
        { l: 'JIT Skill + Def + Docs (8k)', tok: 8000, col: 'var(--accent-soft)' },
        { l: 'Session + Tool + Scratch (10k)', tok: 10000, col: 'var(--g2)' }
      ],
      pros: 'Loads skill instructions, catalog definitions, and references only when routed.',
      cons: 'Adds 1 lightweight lookup hop per newly entered division skill.',
      when: 'Default strategy for skills, catalog defs, and methodology docs.'
    },
    {
      id: 'offload',
      label: '5. Result Offloading w/ Handles',
      slots: [
        { l: 'System/Static Cached (8k)', tok: 8000, col: 'var(--g3)' },
        { l: 'User Memory (1k)', tok: 1000, col: 'var(--g1)' },
        { l: 'Retrieved (12k)', tok: 12000, col: 'var(--accent-soft)' },
        { l: 'Handle + Top-5 Summary (4k)', tok: 4000, col: 'var(--g2)' }
      ],
      pros: 'Stores 10,000-row holdings results outside context under artifact://qid_402 with a compact summary handle.',
      cons: 'Drill-downs on excluded rows query the handle instead of scanning chat history.',
      when: 'Any holdings, transactions, or multi-period SQL result > 20 rows.'
    },
    {
      id: 'isolation',
      label: '6. Sub-Agent Isolation + Typed State',
      slots: [
        { l: 'Orch Static + State (9k)', tok: 9000, col: 'var(--g3)' },
        { l: 'Sub-Agent AM (Isol. 11k)', tok: 11000, col: 'var(--accent-soft)' },
        { l: 'Sub-Agent Risk (Isol. 11k)', tok: 11000, col: 'var(--g1)' }
      ],
      pros: 'Runs each division fan-out in an isolated window; typed session state preserves {metric:pe_ratio, fund:Y-001, as_of} cleanly.',
      cons: 'Orchestrator sees only verified summary claims and citations from sub-agents.',
      when: 'Cross-division comparisons (e.g., Fund Y P/E vs. Risk concentration policy).'
    }
  ];

  let activeCtxId = 'budgets';
  function renderCtxLab() {
    seg(q('#ctx-seg'), CTX_TECHNIQUES.map(c => ({ v: c.id, l: c.label })), activeCtxId, v => {
      activeCtxId = v; renderCtxLab();
    });
    const c = CTX_TECHNIQUES.find(x => x.id === activeCtxId) || CTX_TECHNIQUES[0];
    const total = c.slots.reduce((a, s) => a + s.tok, 0);
    const maxCap = 31000;

    const svg = q('#ctx-svg');
    clear(svg);
    const W = 700, H = 164;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 12, 10, W - 24, H - 20, 'fill:var(--surface-2);stroke:var(--line)', { rx: 12 });
    T(svg, 28, 34, `${c.label.toUpperCase()} · ${SD.fmt.num(total)} / 31k BUDGET`, { style: 'font-size:12px;font-weight:800;fill:var(--accent)' });

    const bx = 28, bw = 644, by = 52, bh = 32;
    R(svg, bx, by, bw, bh, 'fill:var(--surface);stroke:var(--line)', { rx: 6 });
    let cx = bx;
    c.slots.forEach(s => {
      const w = (s.tok / maxCap) * bw;
      R(svg, cx, by, w, bh, `fill:${s.col};stroke:var(--line);stroke-width:0.9`, { rx: 4 });
      cx += w;
    });

    c.slots.forEach((s, idx) => {
      const rx = 28 + (idx % 2) * 320;
      const ry = 112 + Math.floor(idx / 2) * 24;
      R(svg, rx, ry - 10, 12, 12, `fill:${s.col};stroke:var(--line)`, { rx: 3 });
      T(svg, rx + 18, ry, s.l, { style: 'font-size:11px;font-weight:600;fill:var(--ink)' });
    });

    q('#ctx-detail').innerHTML =
      `<div class="node-detail-grid">` +
      `<div><span>Benefit</span>${c.pros}</div>` +
      `<div><span>Guardrail / Caveat</span>${c.cons}</div>` +
      `<div><span>Applied When</span>${c.when}</div>` +
      `</div>`;
  }
  renderCtxLab();
  q('#ctx-reset').onclick = () => { activeCtxId = 'budgets'; renderCtxLab(); };

  /* ==================== SECTION 09: 6 CHECKPOINT TYPES ==================== */
  const CKPT_MODES = {
    turn: {
      label: '1. Per-Turn',
      desc: 'Commits state only when the full turn completes. Mid-run crash loses prior tool results.',
      hitlPause: false,
      reusesUpTo: () => 0,
      audit: 'Encrypted · Same ACLs · Turn-end transcript retention.'
    },
    node: {
      label: '2. Step / Graph Node',
      desc: 'Persists orchestrator graph-node state after each completed reasoning/routing stage.',
      hitlPause: false,
      reusesUpTo: crashAt => crashAt - 1,
      audit: 'Encrypted · Same ACLs · Resumes exact graph node without re-routing.'
    },
    tool: {
      label: '3. Tool-Call',
      desc: 'Persists immutable output after every idempotent tool return (e.g. compute_metric SQL).',
      hitlPause: false,
      reusesUpTo: crashAt => crashAt - 1,
      audit: 'Encrypted · Same ACLs · Reuses cached SQL output (0 ms on replay).'
    },
    hitl: {
      label: '4. HITL Interrupt',
      desc: 'Pauses cleanly at access/write approval gates with zero idle compute until human resumes.',
      hitlPause: true,
      reusesUpTo: crashAt => crashAt - 1,
      audit: 'Encrypted · Same ACLs · Stores approver identity + signed pause token.'
    },
    longrun: {
      label: '5. Long-Running Task',
      desc: 'Async lease + durable cursor for slow multi-minute batch scans; survives worker restarts.',
      hitlPause: false,
      reusesUpTo: crashAt => crashAt - 1,
      audit: 'Encrypted · Same ACLs · Worker lease heartbeats + bounded TTL.'
    },
    audit: {
      label: '6. Immutable Audit Snapshot',
      desc: 'WORM regulatory replay bundle: prompt SHA, catalog v3, tool outputs, ACL decision, citations.',
      hitlPause: false,
      reusesUpTo: crashAt => crashAt - 1,
      audit: 'Encrypted · Same ACLs · Immutable 7-yr regulatory retention.'
    }
  };

  const CKPT_STEPS = [
    { id: 1, label: '1. Resolve', ms: 160, sql: false },
    { id: 2, label: '2. Check ACL', ms: 110, sql: false },
    { id: 3, label: '3. Compute ($)', ms: 3200, sql: true },
    { id: 4, label: '4. Post-Check', ms: 90, sql: false },
    { id: 5, label: '5. Audit Seal', ms: 240, sql: false }
  ];

  let ckptState = { mode: 'tool', faultAt: 4, phase: 'idle', curStep: 0, timer: null };
  function stopCkptTimer() {
    if (ckptState.timer) { clearInterval(ckptState.timer); ckptState.timer = null; }
  }

  function renderCkpt() {
    seg(q('#ckpt-type-seg'), Object.entries(CKPT_MODES).map(([v, o]) => ({ v, l: o.label })), ckptState.mode, v => {
      stopCkptTimer(); ckptState.mode = v; ckptState.phase = 'idle'; ckptState.curStep = 0; renderCkpt();
    });
    seg(q('#ckpt-fault-seg'), [
      { v: 2, l: 'Fault/Pause @ Step 2' },
      { v: 3, l: 'Fault/Pause @ Step 3 (Compute)' },
      { v: 4, l: 'Fault/Pause @ Step 4 (After SQL)' }
    ], ckptState.faultAt, v => {
      stopCkptTimer(); ckptState.faultAt = v; ckptState.phase = 'idle'; ckptState.curStep = 0; renderCkpt();
    });

    q('#ckpt-run').disabled = ckptState.phase === 'running';
    q('#ckpt-kill').disabled = ckptState.phase === 'killed';
    q('#ckpt-resume').disabled = ckptState.phase !== 'killed';

    const m = CKPT_MODES[ckptState.mode];
    const reusedMax = ckptState.phase === 'resumed' ? m.reusesUpTo(ckptState.faultAt) : 0;

    const svg = q('#ckpt-svg');
    clear(svg);
    const W = 740, H = 176;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const bw = 122, gap = 22, sx = 18, y = 38, bh = 74;
    let wastedMs = 0, savedMs = 0, dupSql = 0;

    CKPT_STEPS.forEach((s, idx) => {
      const x = sx + idx * (bw + gap);
      let fill = 'var(--surface-2)', stroke = 'var(--line)', badge = 'READY', bcol = 'var(--muted)';

      if (ckptState.phase === 'running') {
        if (s.id < ckptState.curStep) { fill = 'color-mix(in srgb,var(--good) 12%,var(--surface))'; stroke = 'var(--good)'; badge = 'DONE'; bcol = 'var(--good)'; }
        else if (s.id === ckptState.curStep) { fill = 'var(--accent-soft)'; stroke = 'var(--accent)'; badge = 'RUNNING'; bcol = 'var(--accent)'; }
      } else if (ckptState.phase === 'killed') {
        if (s.id < ckptState.faultAt) {
          const saved = m.reusesUpTo(ckptState.faultAt) >= s.id;
          fill = saved ? 'color-mix(in srgb,var(--good) 12%,var(--surface))' : 'color-mix(in srgb,var(--amber) 12%,var(--surface))';
          stroke = saved ? 'var(--good)' : 'var(--amber)';
          badge = saved ? 'SAVED CKPT' : 'VOLATILE';
          bcol = saved ? 'var(--good)' : 'var(--amber)';
        } else if (s.id === ckptState.faultAt) {
          fill = 'color-mix(in srgb,var(--rose) 14%,var(--surface))';
          stroke = 'var(--rose)';
          badge = m.hitlPause ? 'HITL PAUSE' : 'KILLED';
          bcol = 'var(--rose)';
        } else { badge = 'WAITING'; }
      } else if (ckptState.phase === 'resumed') {
        if (s.id <= reusedMax) {
          fill = 'color-mix(in srgb,var(--good) 14%,var(--surface))'; stroke = 'var(--good)'; badge = 'REUSED (0ms)'; bcol = 'var(--good)'; savedMs += s.ms;
        } else if (s.id < ckptState.faultAt) {
          fill = 'color-mix(in srgb,var(--amber) 14%,var(--surface))'; stroke = 'var(--amber)'; badge = 'RE-RUN (!)'; bcol = 'var(--amber)';
          wastedMs += s.ms; if (s.sql) dupSql++;
        } else {
          fill = 'var(--accent-soft)'; stroke = 'var(--accent)';
          badge = ckptState.mode === 'audit' && s.id === 5 ? 'WORM SEAL' : 'COMPLETED';
          bcol = 'var(--accent)';
        }
      }

      if (idx > 0) L(svg, x - gap + 2, y + bh / 2, x - 2, y + bh / 2, 'stroke:var(--muted);stroke-width:1.5');
      R(svg, x, y, bw, bh, `fill:${fill};stroke:${stroke};stroke-width:${badge === 'KILLED' || badge === 'HITL PAUSE' ? 2.4 : 1.3}`, { rx: 9 });
      T(svg, x + bw / 2, y + 22, s.label, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--ink)' });
      T(svg, x + bw / 2, y + 40, `${s.ms} ms`, { 'text-anchor': 'middle', style: 'font-size:10.5px;fill:var(--muted)' });
      T(svg, x + bw / 2, y + 60, badge, { 'text-anchor': 'middle', style: `font-size:10.5px;font-weight:800;fill:${bcol}` });
    });

    const statusLine = ckptState.phase === 'idle'
      ? 'Press "Run Pipeline" or "Kill Mid-Run" across any of the 6 checkpoint types.'
      : ckptState.phase === 'running'
        ? `Executing Step ${ckptState.curStep}/5… click "Kill Mid-Run" anytime.`
        : ckptState.phase === 'killed'
          ? `Interrupted at Step ${ckptState.faultAt} (${m.label}). Press "Resume" to inspect recovery.`
          : `Resumed! Reused ${reusedMax} checkpointed step(s); saved ${savedMs} ms; duplicate warehouse calls = ${dupSql}.`;

    T(svg, 18, 146, statusLine, { style: `font-size:11.5px;font-weight:700;fill:${ckptState.phase === 'killed' ? 'var(--rose)' : 'var(--ink)'}` });

    metrics('#ckpt-stats', [
      [ckptState.phase.toUpperCase(), 'Pipeline state', ckptState.phase === 'killed' ? 'bad' : ckptState.phase === 'resumed' ? 'good' : ''],
      [ckptState.phase === 'resumed' ? `${reusedMax} steps` : '—', 'Reused from checkpoint', reusedMax > 0 ? 'good' : ''],
      [ckptState.phase === 'resumed' ? `${dupSql} SQL` : '—', 'Duplicate warehouse queries', dupSql > 0 ? 'bad' : 'good'],
      [ckptState.phase === 'resumed' ? `${savedMs} ms` : '—', 'Latency saved on resume', savedMs > 0 ? 'good' : '']
    ]);

    q('#ckpt-detail').innerHTML =
      `<div class="node-detail-grid">` +
      `<div><span>Checkpoint Type</span><b>${m.label}</b> — ${m.desc}</div>` +
      `<div><span>Security &amp; Retention</span>${m.audit}</div>` +
      `</div>`;

    q('#ckpt-note').innerHTML = ckptState.phase === 'resumed' && dupSql > 0
      ? `<b>Failure → decision · PER-TURN LOST SQL WORK.</b> Crashes after Step 3 under Per-Turn only re-execute the <code>3,200 ms</code> query (<code>${wastedMs} ms</code> wasted).`
      : `<b>Encrypted &amp; Entitlement-Bound.</b> Node, tool-call, HITL interrupt, long-running, and audit checkpoints never re-bill completed queries and enforce caller entitlements on resume.`;
  }

  q('#ckpt-run').onclick = () => {
    stopCkptTimer(); ckptState.phase = 'running'; ckptState.curStep = 1; renderCkpt();
    ckptState.timer = setInterval(() => {
      if (ckptState.curStep >= ckptState.faultAt) { stopCkptTimer(); ckptState.phase = 'killed'; renderCkpt(); return; }
      ckptState.curStep += 1; renderCkpt();
    }, 650);
  };
  q('#ckpt-kill').onclick = () => {
    stopCkptTimer();
    if (ckptState.phase === 'running' && ckptState.curStep >= 1) ckptState.faultAt = Math.min(4, Math.max(2, ckptState.curStep));
    ckptState.phase = 'killed'; renderCkpt();
  };
  q('#ckpt-resume').onclick = () => { stopCkptTimer(); if (ckptState.phase === 'killed') { ckptState.phase = 'resumed'; renderCkpt(); } };
  q('#ckpt-reset').onclick = () => { stopCkptTimer(); ckptState = { mode: 'tool', faultAt: 4, phase: 'idle', curStep: 0, timer: null }; renderCkpt(); };
  renderCkpt();

  /* ==================== SECTION 11: EVAL & OBSERVABILITY SVG ==================== */
  function drawEvalLoop() {
    const svg = q('#eval-svg');
    clear(svg);
    const W = 840, H = 160;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const boxes = [
      { t: '1. Live Traces', sub: 'Dashboards + Alerts', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '2. Failed Turns', sub: 'Low conf / blocks', col: 'color-mix(in srgb,var(--amber) 14%,var(--surface))', sc: 'var(--amber)' },
      { t: '3. Candidate Fix', sub: 'Glossary + Golden', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '4. Eval Gate', sub: '6 layers + 0 ACL', col: 'color-mix(in srgb,var(--rose) 12%,var(--surface))', sc: 'var(--rose)', tc: 'var(--rose)' },
      { t: '5. Release', sub: 'Versioned prod', col: 'color-mix(in srgb,var(--good) 12%,var(--surface))', sc: 'var(--good)', tc: 'var(--good)' }
    ];

    const bw = 142, gap = 22, sx = 20, y = 32, bh = 70;
    boxes.forEach((b, i) => {
      const x = sx + i * (bw + gap);
      if (i > 0) L(svg, x - gap + 2, y + bh / 2, x - 2, y + bh / 2, 'stroke:var(--muted);stroke-width:1.6');
      R(svg, x, y, bw, bh, `fill:${b.col};stroke:${b.sc};stroke-width:${b.tc ? 2 : 1.2}`, { rx: 9 });
      T(svg, x + bw / 2, y + 26, b.t, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${b.tc || 'var(--ink)'}` });
      T(svg, x + bw / 2, y + 48, b.sub, { 'text-anchor': 'middle', style: `font-size:10.5px;font-weight:600;fill:${b.tc || 'var(--muted)'}` });
    });

    T(svg, 20, 134, 'Trust loop: production failures enrich glossary synonyms and golden sets, but ALWAYS pass the offline Eval Gate first.', {
      style: 'font-size:11px;font-weight:700;fill:var(--ink)'
    });
  }
  drawEvalLoop();

  /* ==================== SECTION 12: WORKED EXAMPLE (9 EXACT STEPS) ==================== */
  const TRACE_DIVS = {
    am_pm: {
      label: 'AM PM (Allowed)',
      allowed: true,
      mode: 'ALLOW · Full Holdings + Benchmark',
      entNote: 'AM Portfolio Manager owns fund:Y-001; full positive-EPS holdings and benchmark accessible.',
      fundPe: 20.89,
      benchPe: 19.25,
      cov: 94.0,
      answer: 'Fund Y (<code>fund:Y-001</code>) trailing P/E is <b>20.89x</b> vs. benchmark <b>19.25x</b> (<b>+1.64x</b> premium), computed via <code>metric:pe_ratio</code> <code>v3</code> weighted harmonic mean (eff. <code>2025-04-01</code>, as-of <code>2026-12-18</code>). <i>Caveat: 94.0% weight covered; 6.0% holding with EPS ≤ 0 excluded as null.</i>'
    },
    finance: {
      label: 'Finance (Col Masked)',
      allowed: true,
      mode: 'ALLOW · Aggregate Only (Holdings Masked)',
      entNote: 'Finance receives fund-level harmonic aggregate and benchmark; constituent CUSIPs masked by RLS.',
      fundPe: 20.89,
      benchPe: 19.25,
      cov: 94.0,
      answer: 'Fund Y trailing P/E is <b>20.89x</b> vs. benchmark <b>19.25x</b> (<b>+1.64x</b>) under <code>metric:pe_ratio</code> <code>v3</code> (as-of <code>2026-12-18</code>, 94.0% coverage; security-level holdings masked per Finance RLS).'
    },
    risk: {
      label: 'Risk (Policy Overlay)',
      allowed: true,
      mode: 'ALLOW · Fund + Benchmark + Limit',
      entNote: 'Risk sees Fund Y, benchmark, and internal valuation dispersion policy threshold.',
      fundPe: 20.89,
      benchPe: 19.25,
      cov: 94.0,
      answer: 'Fund Y trailing P/E is <b>20.89x</b> vs. benchmark <b>19.25x</b> (<b>+1.64x</b>; within Risk +4.00x valuation band) under <code>metric:pe_ratio</code> <code>v3</code> (94.0% positive-EPS coverage).'
    },
    product: {
      label: 'Product (Denied Holdings)',
      allowed: false,
      mode: 'DENY Holdings · Offer Benchmark-Only / Escalate',
      entNote: 'Product user lacks fund:Y-001 holdings entitlement at check_access (Step 4). Holdings aborted; benchmark-only + escalation offered.',
      fundPe: null,
      benchPe: 19.25,
      cov: null,
      answer: '<b>Holdings Access Denied (<code>check_access</code> · Step 4).</b> Product users cannot view <code>fund:Y-001</code> portfolio holdings or P/E. Available option: <b>Benchmark trailing P/E = 19.25x</b> (<code>bench:MSCI_CORE</code>, <code>pe_ratio v3</code>), or <a href="#tools">escalate via human_escalation</a> for AM steward approval.'
    }
  };

  const TRACE_STEPS = [
    { id: 1, short: '1. Guard', label: 'SSO+Scope' },
    { id: 2, short: '2. Skill', label: 'val-mult' },
    { id: 3, short: '3. Resolve', label: 'Term+KG' },
    { id: 4, short: '4. Access', label: 'check_acc' },
    { id: 5, short: '5. Def v3', label: 'Harmonic' },
    { id: 6, short: '6. Compute', label: 'Both+Ckpt' },
    { id: 7, short: '7. Method', label: 'Opt Doc' },
    { id: 8, short: '8. Answer', label: 'PostCheck' },
    { id: 9, short: '9. Audit', label: 'Turn+WORM' }
  ];

  let traceState = { div: 'am_pm', step: 9, timer: null };
  function stopTraceTimer() {
    if (traceState.timer) { clearInterval(traceState.timer); traceState.timer = null; q('#trace-play').textContent = 'Play'; }
  }

  function renderTrace() {
    const d = TRACE_DIVS[traceState.div];
    const st = traceState.step;

    seg(q('#trace-div-seg'), Object.entries(TRACE_DIVS).map(([v, o]) => ({ v, l: o.label })), traceState.div, v => {
      stopTraceTimer(); traceState.div = v; renderTrace();
    });
    seg(q('#trace-step-seg'), TRACE_STEPS.map(s => ({ v: s.id, l: s.short })), st, v => {
      stopTraceTimer(); traceState.step = v; renderTrace();
    });

    const svg = q('#trace-svg');
    clear(svg);
    const W = 960, H = 176;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const boxW = 92, gap = 12, startX = 16, y = 34, boxH = 76;
    TRACE_STEPS.forEach((s, idx) => {
      const x = startX + idx * (boxW + gap);
      const isCur = s.id === st;
      const isDone = s.id < st;
      const denyAt4 = !d.allowed && s.id === 4 && st >= 4;
      const bmkOnly = !d.allowed && (s.id === 5 || s.id === 6 || s.id === 7) && st >= 4;

      let fill = 'var(--surface-2)', stroke = 'var(--line)', statusTxt = 'PENDING', statusCol = 'var(--muted)';
      if (denyAt4) {
        fill = 'color-mix(in srgb,var(--rose) 14%,var(--surface))'; stroke = 'var(--rose)'; statusTxt = 'DENY Y'; statusCol = 'var(--rose)';
      } else if (bmkOnly) {
        fill = 'color-mix(in srgb,var(--amber) 12%,var(--surface))'; stroke = 'var(--amber)'; statusTxt = 'BMK ONLY'; statusCol = 'var(--amber)';
      } else if (isCur) {
        fill = 'var(--accent-soft)'; stroke = 'var(--accent)'; statusTxt = 'ACTIVE'; statusCol = 'var(--accent)';
      } else if (isDone) {
        fill = 'color-mix(in srgb,var(--good) 12%,var(--surface))'; stroke = 'var(--good)'; statusTxt = 'DONE'; statusCol = 'var(--good)';
      }

      if (idx > 0) L(svg, x - gap + 2, y + boxH / 2, x - 2, y + boxH / 2, 'stroke:var(--muted);stroke-width:1.4');

      const g = S('g', { class: 'arch-node-hit', tabindex: '0', role: 'button', 'aria-label': `Jump to step ${s.id}: ${s.label}` }, svg);
      R(g, x, y, boxW, boxH, `fill:${fill};stroke:${stroke};stroke-width:${isCur || denyAt4 ? 2.3 : 1.2}`, { rx: 8 });
      T(g, x + boxW / 2, y + 22, s.short, { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--ink)' });
      T(g, x + boxW / 2, y + 40, s.label, { 'text-anchor': 'middle', style: 'font-size:9.5px;fill:var(--muted)' });
      T(g, x + boxW / 2, y + 62, statusTxt, { 'text-anchor': 'middle', style: `font-size:10px;font-weight:800;fill:${statusCol}` });
      g.onclick = () => { stopTraceTimer(); traceState.step = s.id; renderTrace(); };
      g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stopTraceTimer(); traceState.step = s.id; renderTrace(); } };
    });

    T(svg, 16, 142, `Caller: ${d.label} · Gate: ${d.mode} · Step ${st}/9: ${TRACE_STEPS[st - 1].label}`, {
      style: `font-size:11.5px;font-weight:700;fill:${d.allowed ? 'var(--ink)' : 'var(--rose)'}`
    });

    const stepPayloads = {
      1: `gateway.input_guardrails(query="What's the P by E of fund Y vs benchmark?", identity="${traceState.div}")\n-> Injection check: PASS · PII check: PASS · Scope: banking_qa · Identity token attached.`,
      2: `router.load_skill(division="${traceState.div}", intent="fund_valuation")\n-> Progressive disclosure loads skill: valuation-multiples (instructions + allowed tools).`,
      3: `resolve_terms("P by E") -> metric:pe_ratio (confidence: 0.98, Exact Map)\nresolve_entity("fund Y") -> fund:Y-001\nKG edge lookup(fund:Y-001 -> benchmark) -> bench:MSCI_CORE`,
      4: `check_access(identity="${traceState.div}", targets=["fund:Y-001", "bench:MSCI_CORE"])\n-> ${d.mode}\n-> ${d.entNote}`,
      5: `get_metric_definition("pe_ratio")\n-> formula: price / eps_ttm · variants: [forward_pe, cape]\n-> agg: weighted_harmonic_mean · null_rule: EPS <= 0 -> null\n-> version: v3 · effective: 2025-04-01 · owner: Equity Research`,
      6: d.allowed
        ? `compute_metric("pe_ratio", ["fund:Y-001", "bench:MSCI_CORE"], as_of="2026-12-18")\n-> fund:Y-001 = 20.89x (coverage 94.0%, 6.0% EPS<=0 null) · query_id=q_904\n-> bench:MSCI_CORE = 19.25x (coverage 98.5%) · query_id=q_905\n-> Tool-call checkpoint saved (ckpt_tool_06).`
        : `compute_metric("pe_ratio", ["bench:MSCI_CORE"], as_of="2026-12-18")\n-> fund:Y-001 SKIPPED (denied at Step 4)\n-> bench:MSCI_CORE = 19.25x · escalation ticket option prepared.\n-> Tool-call checkpoint saved.`,
      7: `search_methodology("pe_ratio harmonic mean negative EPS") [optional]\n-> Retrieved EqRes-Meth-v3 §2.1: explains negative-EPS exclusion & coverage reporting.`,
      8: d.allowed
        ? `numeric_post_check(draft_numbers=[20.89, 19.25, 1.64, 94.0, 6.0], turn_tool_ids=["q_904","q_905","calc_01"])\n-> 100% matched THIS turn! Attached as-of=2026-12-18, v3, coverage caveat, citations.`
        : `numeric_post_check(draft_numbers=[19.25], turn_tool_ids=["q_905"])\n-> Verified zero fund:Y-001 holdings leaked; offers benchmark-only (19.25x) or escalation.`,
      9: `checkpoint.commit(type=["per_turn", "immutable_audit_snapshot"])\n-> Encrypted KMS bundle stored with caller entitlements, prompt SHA, v3 catalog ref, and citations.`
    };

    q('#trace-io').innerHTML =
      `<h4>Step ${st} Trace (${d.label})</h4>` +
      `<pre class="trace-code">${stepPayloads[st]}</pre>`;

    const ansReady = st >= 8 || (!d.allowed && st >= 4);
    q('#trace-answer').innerHTML =
      `<h4>${d.allowed ? 'User-Facing Answer + Post-Check' : 'Denial Path (Benchmark-Only / Escalate)'}</h4>` +
      `<div class="trace-answer-box ${d.allowed ? '' : 'denied'}">` +
      (ansReady ? d.answer : `<em>Executing step ${st} of 9… advance to Step 8 to inspect the post-checked final answer.</em>`) +
      `</div>` +
      `<div class="cite-row">` +
      `<span class="cite-pill">pe_ratio · v3 (2025-04-01)</span>` +
      `<span class="cite-pill">as-of: 2026-12-18</span>` +
      `<span class="cite-pill">${d.allowed ? 'post-check: PASS' : 'access: BENCHMARK_OR_ESCALATE'}</span>` +
      `</div>`;

    metrics('#trace-stats', [
      [d.allowed ? `${num(d.fundPe, 2)}x` : 'DENIED', 'Fund Y P/E (harmonic)', d.allowed ? 'good' : 'bad'],
      [`${num(d.benchPe, 2)}x`, 'Benchmark P/E (v3)', 'good'],
      [d.allowed ? `+${num(d.fundPe - d.benchPe, 2)}x` : 'ESCALATE', 'Spread / fallback action', d.allowed ? '' : 'warn'],
      [d.cov ? `${num(d.cov, 1)}% cov` : '0 rows', 'Fund holdings coverage', d.allowed ? 'good' : 'bad']
    ]);

    q('#trace-formula').innerHTML = d.allowed
      ? `<div><b>Fund Y Harmonic Mean</b> = 0.94 ÷ (0.40/16 + 0.36/24 + 0.18/36) = <b>20.89x</b> (6.0% EPS ≤ 0 excluded as <code>null</code>) · <b>Spread</b> = 20.89x − 19.25x = <b>+1.64x</b></div>`
      : `<div><b>Product Denial Path</b> = <code>check_access</code> blocked <code>fund:Y-001</code> at Step 4 before SQL ran; offered <code>bench:MSCI_CORE</code> (<b>19.25x</b>) or <code>human_escalation</code>.</div>`;

    q('#trace-decision').innerHTML = d.allowed
      ? `<b>Exact 9-Step Execution.</b> Guardrails → <code>valuation-multiples</code> → <code>resolve_terms</code> (0.98) + KG → <code>check_access</code> → <code>get_metric_definition</code> (v3 harmonic) → <code>compute_metric</code> + tool ckpt → optional methodology doc → post-checked answer → turn + audit snapshot.`
      : `<b>Failure → decision · DENY HOLDINGS, NEVER BLUFF.</b> Product callers cannot trigger Fund Y SQL; the system cleanly offers benchmark-only data or steward escalation.`;
  }

  q('#trace-prev').onclick = () => { stopTraceTimer(); traceState.step = Math.max(1, traceState.step - 1); renderTrace(); };
  q('#trace-next').onclick = () => { stopTraceTimer(); traceState.step = Math.min(9, traceState.step + 1); renderTrace(); };
  q('#trace-play').onclick = () => {
    if (traceState.timer) { stopTraceTimer(); return; }
    q('#trace-play').textContent = 'Pause';
    if (traceState.step >= 9) traceState.step = 1;
    renderTrace();
    traceState.timer = setInterval(() => {
      if (traceState.step >= 9) { stopTraceTimer(); return; }
      traceState.step += 1; renderTrace();
      if (traceState.step >= 9) stopTraceTimer();
    }, 1250);
  };
  q('#trace-reset').onclick = () => { stopTraceTimer(); traceState.div = 'am_pm'; traceState.step = 9; renderTrace(); };
  renderTrace();

  /* ==================== SECTION 13: 45-MINUTE PACING SVG ==================== */
  function drawPace() {
    const svg = q('#pace-svg');
    clear(svg);
    svg.setAttribute('viewBox', '0 0 820 116');
    const segs = [
      { t: '0–5m', sub: '10-Pt Anchor', mins: 5, fill: 'var(--g2)', tc: 'var(--on-fill)' },
      { t: '5–12m', sub: 'Arch + Data Split', mins: 7, fill: 'var(--g1)', tc: 'var(--on-fill)' },
      { t: '12–24m', sub: 'Terms + Catalog + Skills', mins: 12, fill: 'var(--accent-soft)', tc: 'var(--ink)' },
      { t: '24–36m', sub: 'Ctx + Ckpt + ACL/Math', mins: 12, fill: 'var(--g3)', tc: 'var(--on-fill)' },
      { t: '36–45m', sub: 'Fund Y Trace + Evals', mins: 9, fill: 'var(--g0)', tc: 'var(--on-fill)' }
    ];
    let x = 20;
    const pxPerMin = 17.2;
    const ticks = [20];
    segs.forEach(s => {
      const w = s.mins * pxPerMin;
      R(svg, x, 18, w - 4, 54, `fill:${s.fill};stroke:var(--line)`, { rx: 9 });
      T(svg, x + (w - 4) / 2, 40, s.t, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${s.tc}` });
      T(svg, x + (w - 4) / 2, 58, s.sub, { 'text-anchor': 'middle', style: `font-size:10px;fill:${s.tc};opacity:.9` });
      x += w;
      ticks.push(x);
    });
    ['0m', '5m', '12m', '24m', '36m', '45m'].forEach((lbl, i) => {
      const anchor = i === 0 ? 'start' : i === 5 ? 'end' : 'middle';
      T(svg, ticks[i], 96, lbl, { 'text-anchor': anchor, style: 'font-size:11px;fill:var(--muted)' });
    });
  }
  drawPace();

  /* ==================== 4 CHAPTER MINI-LABS ==================== */
  const MINIS = {
    ambiguity: {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Why Naive Prompt-to-SQL Fails on “P by E”',
      predict: 'Predict: without an ontology and metric catalog, what happens when AM, Risk, and Finance ask for "P by E"?',
      controls: [{ id: 'mode', label: 'Resolution mode', opts: [['naive', 'Naive Text-to-SQL (no catalog)'], ['governed', 'resolve_terms + Metric Catalog v3']] }],
      def: { mode: 'naive' },
      render: s => s.mode === 'naive'
        ? {
            out: 'AM: 22.89x (arith avg) · Finance: 19.40x (fwd EPS) · Risk: -12.0x (neg EPS) -> 3 broken numbers!',
            note: 'Failure → decision. Without resolve_terms and Equity Research catalog v3, prompts hallucinate formulas and average P/Es arithmetically.'
          }
        : {
            out: 'All permitted divisions -> price-to-earnings v3 (harmonic mean, null if EPS<=0) = 20.89x',
            note: 'Governed design: ontology + versioned metric catalog guarantees one bank-wide definition.'
          }
    },
    'numeric-rule': {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Numeric Post-Check Gate (This Turn Only)',
      predict: 'Predict: what happens if the draft cites a number from memory or an earlier turn instead of this turn’s tools?',
      controls: [{ id: 'path', label: 'Numeric emission path', opts: [['llm', 'Unsourced / Stale Number in Draft'], ['tool', 'Tool-Minted This Turn + Post-Check']] }],
      def: { path: 'tool' },
      render: s => s.path === 'tool'
        ? {
            out: 'Post-check: 20.89x & 19.25x match tool IDs q_904/q_905 this turn + as-of + v3 -> PASS',
            note: 'Chosen invariant: every number must trace to a tool executed THIS turn, with as-of date, catalog version, and citations.'
          }
        : {
            out: 'Draft says "~21.5x" (0 matching tool outputs this turn) -> BLOCKED by post-check!',
            note: 'Failure → decision. Post-check blocks any unsourced figure and escalates on missing data.'
          }
    },
    'eval-gate': {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Offline Eval Gate Behind Glossary / Prompt Updates',
      predict: 'Predict: if term resolution improves to 99.5% but 1 cross-division RAG test leaks a chunk, should the gate pass?',
      controls: [{ id: 'cand', label: 'Candidate change', opts: [['pass', 'Synonym PR #42 (Clean)'], ['acl_fail', 'RAG tweak (1 ACL leak)'], ['num_fail', 'Prompt edit (low numeric exactness)']] }],
      def: { cand: 'pass' },
      render: s => {
        if (s.cand === 'pass') return {
          out: 'Term: 99.4% · Route: 98% · SQL: 94% · Recall@k: 95% · ACL Leak: 0 -> SHIP',
          note: 'All 6 offline layers and the hard ZERO ACL leakage gate pass before release.'
        };
        if (s.cand === 'acl_fail') return {
          out: 'Recall@k: 96% · ACL Leakage: 1 restricted chunk -> BLOCKED BY EVAL GATE!',
          note: 'Failure → decision. Zero ACL leakage is a hard binary invariant; any leak blocks deployment.'
        };
        return {
          out: 'Numeric Exactness: 91.0% (< 100% tool-match gate) -> BLOCKED BY EVAL GATE!',
          note: 'Failure → decision. Unverified numeric deviations fail the offline eval gate.'
        };
      }
    },
    'tradeoff-probe': {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Identity Propagation & Information Barrier Probe',
      predict: 'Predict: can prompt rules enforce Chinese walls if caller identity stops at the gateway?',
      controls: [{ id: 'gate', label: 'Identity boundary', opts: [['prompt', 'Gateway-only Auth + Prompt Rules'], ['e2e', 'On-Behalf-Of Identity to Data Layer']] }],
      def: { gate: 'e2e' },
      render: s => s.gate === 'e2e'
        ? {
            out: 'SSO identity -> OPA check_access -> Warehouse RLS & RAG pre-filter -> 0 cross-wall leaks',
            note: 'Chosen design: identity travels all the way to the data layer; per-user caches isolate responses.'
          }
        : {
            out: 'Prompt injection bypasses soft prompt refusal -> restricted desk rows leaked!',
            note: 'Failure → decision. Never enforce security via LLM instructions.'
          }
    },
    pacing: {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'First 5 Minutes Interview Anchor Check',
      predict: 'Predict: what differentiates a Staff banking Q&A design in the first 5 minutes?',
      controls: [{ id: 'style', label: 'Opening framing', opts: [['func', '10-Point Governance & Routing Anchor'], ['infra', 'Generic Vector DB + GPU Sizing']] }],
      def: { style: 'func' },
      render: s => s.style === 'func'
        ? {
            out: 'Covers scope, numbers-from-tools, data split, division senses, harmonic catalog, skills, security, trust loop.',
            note: 'Anchor on functional governance in the first 5 minutes, then walk the Fund Y vs. benchmark trace cleanly.'
          }
        : {
            out: 'Misses division senses, harmonic P/E math, ACL-before-similarity, numeric post-check, and eval gates!',
            note: 'Failure → decision. Keep the whiteboard functional and governed.'
          }
    }
  };

  all('.mini[data-mini]').forEach(box => {
    const key = box.dataset.mini;
    const cfg = MINIS[key];
    if (!cfg) return;
    const state = { ...cfg.def };

    function renderMini() {
      const res = cfg.render(state);
      box.querySelector('.mini-output').textContent = res.out;
      box.querySelector('.failure').textContent = res.note;
    }

    box.innerHTML =
      `<div class="lab-head"><span class="badge ${cfg.badge}">${cfg.badgeText}</span><b>${cfg.title}</b><button type="button" class="mini-rst">Reset</button></div>` +
      `<p class="predict">${cfg.predict}</p>` +
      `<div class="control-grid">${cfg.controls.map(c =>
        `<label>${c.label}<select data-k="${c.id}">${c.opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`
      ).join('')}</div>` +
      `<div class="mini-output" aria-live="polite"></div>` +
      `<div class="failure"></div>`;

    cfg.controls.forEach(c => {
      const sel = box.querySelector(`select[data-k="${c.id}"]`);
      sel.value = String(state[c.id]);
      sel.onchange = () => { state[c.id] = sel.value; renderMini(); };
    });
    box.querySelector('.mini-rst').onclick = () => {
      Object.assign(state, cfg.def);
      cfg.controls.forEach(c => { box.querySelector(`select[data-k="${c.id}"]`).value = String(state[c.id]); });
      renderMini();
    };
    renderMini();
  });

  /* ==================== THEME REDRAW ==================== */
  window.addEventListener('learn:theme', () => {
    arch.render();
    wireArchSvgNodes();
    drawRagPipeline();
    drawKgChain();
    renderHarmonicLab();
    renderSkillLab();
    renderCtxLab();
    renderCkpt();
    drawEvalLoop();
    renderTrace();
    drawPace();
  });

  SD.finish();
})();
