/* Core page script for system-design/banking-qa-chatbot/index.html.
   Original synthetic Meridian Bank fixtures. No external requests or real bank data. */
(() => {
  'use strict';

  const { q, all, num, pct, esc, metrics, tbl, kv, wire, arrow, fitText, flow, initMinis, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== HERO GLANCE & TRY IT FIRST ==================== */
  SD.glance('#glance', {
    nodes: [
      { id: 'gw', label: 'Gateway & ID', sub: 'SSO + guards', kind: 'edge' },
      { id: 'rt', label: 'Router', sub: 'intent + scope', kind: 'service' },
      { id: 'sk', label: 'Division agents', sub: 'scoped skills', kind: 'worker' },
      { id: 'tl', label: 'Typed tools', sub: 'no raw SQL', kind: 'service' },
      { id: 'db', label: 'Governed data', sub: 'RLS + ACL RAG', kind: 'store' },
      { id: 'pc', label: 'Post-check', sub: 'this turn only', kind: 'cache' }
    ],
    edges: [
      { from: 'gw', to: 'rt', label: 'JWT' },
      { from: 'rt', to: 'sk', label: 'load' },
      { from: 'sk', to: 'tl', label: 'call' },
      { from: 'tl', to: 'db', label: 'ACL' },
      { from: 'db', to: 'pc', label: 'cite' }
    ],
    caption: 'Final shape: caller identity travels end to end from the gateway to governed data, and a post-check verifies every number against this turn’s tool outputs.'
  });

  SD.tryfirst('#tryfirst', {
    prompt: 'Before scrolling, sketch an internal Q&A chatbot for a six-division bank that answers both portfolio ratios and policy questions—without inventing a number or leaking across division walls.',
    checklist: [
      'Separate numbers (computed by typed tools over semantic views) from prose (retrieved from ACL-filtered documents).',
      'Propagate caller identity past the gateway into row-level security and document ACL filters before similarity search.',
      'Resolve ambiguous jargon (“P by E”, “Exposure”) against a versioned glossary and metric catalog before building any query.',
      'Run a deterministic post-check matching every emitted number to a tool executed this turn, and default writes to human approval.'
    ]
  });

  /* ==================== SECTION 03: ESTIMATOR WITH LIVE DECISIONS ==================== */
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
      {
        label: 'Queries / day',
        f: v => estimate(v).qDay,
        fmt: 'num',
        formula: 'DAU × queries/user',
        decision: x => ({
          text: x > 100000 ? 'Pre-warm top KPI views and schedule overnight rollups' : 'On-demand semantic-view queries stay inside budget',
          flag: x > 100000
        })
      },
      {
        label: 'Peak user QPS',
        f: v => estimate(v).peakQps,
        fmt: 'qps',
        formula: '(queries/day ÷ 86,400) × burst',
        decision: x => ({
          text: x > 5 ? 'Run multi-instance router with per-division rate limits' : 'Two active-active gateway pods cover peak traffic',
          flag: x > 5
        })
      },
      {
        label: 'Peak tool-call QPS',
        f: v => estimate(v).peakToolQps,
        fmt: 'qps',
        formula: 'peak QPS × avg skills × 3.2 tools',
        warn: x => x > 25,
        decision: x => ({
          text: x > 25 ? 'Add entitlement-scoped tool cache and warehouse read replicas' : 'Primary read replica handles tool fan-out cleanly',
          flag: x > 25
        })
      },
      {
        label: 'Tokens/turn (Progressive)',
        f: v => estimate(v).progTokensTurn,
        fmt: 'num',
        formula: '1400 + skills×65 + fanout×900',
        decision: x => ({
          text: x > 6500 ? 'Trim skill descriptions and cap concurrent sub-agents' : 'Progressive summaries keep each turn inside fast budget',
          flag: x > 6500
        })
      },
      {
        label: 'Tokens/turn (Eager naive)',
        f: v => estimate(v).eagerTokensTurn,
        fmt: 'num',
        formula: '1400 + skills×900',
        warn: (x, v) => x > 24000 || v.skills >= 32,
        decision: x => ({
          text: x > 24000 ? 'Reject eager loading — progressive disclosure is mandatory' : 'Still small enough, but grows linearly with every new skill',
          flag: x > 24000
        })
      },
      {
        label: 'Blended LLM cost (USD/day)',
        f: v => estimate(v).dailyCostUsd,
        fmt: 'usd',
        formula: 'Q/day × prog. tokens ÷ 1M × (small×$0.15 + large×$3.00, illustrative)',
        warn: (x, v) => x > 300 || v.small_pct < 75,
        decision: (x, v) => ({
          text: x > 300 || v.small_pct < 75
            ? 'Push routing, lookups, and checks onto small models to cut spend'
            : 'Model tiering keeps daily spend within illustrative budget',
          flag: x > 300 || v.small_pct < 75
        })
      },
      {
        label: 'Audit + replay storage',
        f: v => estimate(v).storageBytes,
        fmt: 'bytes',
        formula: 'queries/day × KB × 1000 × days',
        decision: x => ({
          text: x > 2e12 ? 'Tier immutable audit snapshots older than 90d to cold storage' : 'Keep full retention window in hot encrypted audit store',
          flag: x > 2e12
        })
      }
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
      `<b>${v.small_pct}%/${100 - v.small_pct}%</b> small/large split ≈ <b>$${num(r.dailyCostUsd, 0)}/day</b>; ${SD.fmt.bytes(r.storageBytes)} audit. <a href="#estimates">Section 03</a>`;
  }

  all('#est input').forEach(el => el.addEventListener('input', syncEst));
  q('#est-reset').onclick = () => {
    all('#est input').forEach((el, i) => {
      el.value = estInputs[i].value;
      el.dispatchEvent(new Event('input'));
    });
  };
  syncEst();

  /* ==================== SECTION 02: ARCHITECTURE ==================== */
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
    viewBox: [920, 452],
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
          { from: 'gw', to: 'orch', label:'Verify user',meta: ['JWT'], note: 'Gateway verifies AM PM SSO identity, passes input guardrails, and forwards identity to Router.' },
          { from: 'orch', to: 'kg', label:'Resolve terms',meta: ['0.98 conf.'], note: 'resolve_terms maps "P by E" -> metric:pe_ratio (0.98) and resolves fund:Y-001 + benchmark via KG.' },
          { from: 'orch', to: 'skills', label:'Load skill',meta: ['32 skills', '85% small model'], note: 'Router loads valuation-multiples skill instructions on demand (progressive disclosure).' },
          { from: 'skills', to: 'tools', label:'Call tools',meta: ['8 tool families'], note: 'Typed tools call check_access (allowed), get_metric_definition (v3 harmonic mean), and compute_metric.' },
          { from: 'tools', to: 'sem', label:'Compute',meta: ['20.89x · 19.25x', '94.0% cov.'], note: 'Identity reaches Semantic Layer RLS; computes Fund Y (20.89x) and benchmark (19.25x) with tool checkpoint.' },
          { from: 'gov', to: 'tools', label:'Post-check',meta: ['post-check', '45 KB audit'], note: 'Numeric post-check confirms all numbers match this turn’s tools; saves audit snapshot.' }
        ]
      },
      {
        name: 'Flow B · Permissioned RAG policy',
        steps: [
          { from: 'gw', to: 'orch', label:'Verify user',meta: ['JWT'], note: 'Risk analyst enters with verified division=risk JWT and passes PII/injection checks.' },
          { from: 'orch', to: 'skills', label:'Load skill',meta: ['32 skills'], note: 'Router loads Risk skill body; Product/AM skills stay unseen.' },
          { from: 'skills', to: 'tools', label:'Call search',meta: ['doc_retrieval'], note: 'Skill invokes doc_retrieval with caller identity attached.' },
          { from: 'tools', to: 'docs', label:'ACL filter',meta: ['0% leakage', 'ACL pre-filter'], note: 'Hybrid Doc Index applies division_acl BEFORE BM25+vector similarity, reranks, and returns cited chunks.' },
          { from: 'gov', to: 'tools', label:'Verify cites',meta: ['45 KB audit', '1–7 yr'], note: 'Output guardrails verify citations, effective date, and advice filter before reply.' }
        ]
      },
      {
        name: 'Flow C · Hybrid fan-out (10% issuer limit)',
        steps: [
          { from: 'gw', to: 'orch', label:'Question',meta: ['JWT'], note: 'Risk officer asks if Desk A breaches the 10% single-issuer cap.' },
          { from: 'orch', to: 'skills', label:'Fan out',meta: ['Risk + Policy'], note: 'Router fans out to isolated Risk Exposure and Policy sub-agent contexts.' },
          { from: 'skills', to: 'tools', label:'Fetch',meta: ['8 tool families'], note: 'Tools fetch live issuer exposures via Semantic Layer and guideline text via Hybrid Doc Index.' },
          { from: 'tools', to: 'sem', label:'Exposures',meta: ['RLS filtered'], note: 'Semantic Layer returns caller-entitled Desk A issuer weights.' },
          { from: 'tools', to: 'docs', label:'Policy',meta: ['Policy §4.2'], note: 'Hybrid Doc Index returns Policy §4.2 10% limit and waiver rules.' },
          { from: 'gov', to: 'tools', label:'Headroom',meta: ['post-check', '45 KB audit'], note: 'Calculator computes headroom and numeric post-check verifies both figures before merge.' }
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
    if (!svg.querySelector('.gov-wrap-frame')) {
      const wrap = S('g', { class: 'gov-wrap-frame' });
      R(wrap, 14, 14, 892, 424, 'fill:none;stroke:var(--accent);stroke-width:1.6;stroke-dasharray:7 5;opacity:.75', { rx: 14 });
      T(wrap, 28, 34, 'GOVERNANCE WRAPS ALL · Identity (SSO/JWT) travels end-to-end to Data Layer · Audit & Checkpoints', {
        style: 'font-size:11px;font-weight:800;fill:var(--accent)'
      });
      svg.prepend(wrap);
    }
    if (!svg.querySelector('.gov-lane-label')) {
      const lane = S('g', { class: 'gov-lane-label', 'pointer-events': 'none' });
      R(lane, 28, 174, 864, 24, 'fill:var(--accent-soft);stroke:var(--line)', { rx: 6 });
      T(lane, 460, 190, 'ON-BEHALF-OF IDENTITY PROPAGATION LANE (Gateway -> Router -> Skills -> Tools -> RLS / ACL)', {
        'text-anchor': 'middle',
        style: 'font-size:10.5px;font-weight:700;fill:var(--ink)'
      });
      svg.append(lane);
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

  function drawRouteFlow() {
    flow('#route-svg', [
      { t: 'Gateway', sub: 'SSO · identity', k: 'gate' },
      { t: 'Classify', sub: 'intent + scope', k: 'plain' },
      { t: 'Pick division', sub: 'from caller claims', k: 'accent' },
      { t: 'Load skills', sub: 'by description', k: 'plain' },
      { t: 'Fan out', sub: 'parallel workers', k: 'plain' },
      { t: 'Compose', sub: 'verify + cite', k: 'good' }
    ], { note: 'Orchestrator routes; division agents own the domain steps' });
  }
  drawRouteFlow();

  /* ==================== SHARED BUILD-UP ARCHITECTURE (7 STAGES) ==================== */
  const buildSpec = {
    viewBox: [760, 410],
    label: 'Banking Q&A chatbot architecture build-up across seven stages',
    legend: { edge: 'gateway', worker: 'skill / gate', external: 'guardrails' },
    nodes: [
      { id: 'gw', label: 'Gateway + SSO', sub: 'identity token', x: 34, y: 20, w: 186, h: 50, kind: 'edge' },
      { id: 'orch', label: 'Router / Orch', sub: 'intent + scope', x: 287, y: 20, w: 186, h: 50, kind: 'service' },
      { id: 'skills', label: 'Division skills', sub: 'progressive load', x: 540, y: 20, w: 186, h: 50, kind: 'worker' },
      { id: 'struct', label: 'Typed SQL tools', sub: 'semantic views', x: 34, y: 122, w: 186, h: 50, kind: 'service' },
      { id: 'hr', label: 'HR agg gate', sub: 'entitled · k ≥ 5', x: 287, y: 122, w: 186, h: 50, kind: 'worker' },
      { id: 'dir', label: 'Directory rank', sub: 'coverage + role', x: 540, y: 122, w: 186, h: 50, kind: 'service' },
      { id: 'kg', label: 'Glossary + KG', sub: 'senses · entities', x: 34, y: 224, w: 186, h: 50, kind: 'cache' },
      { id: 'sem', label: 'Semantic + Cat.', sub: 'RLS · metric v3', x: 287, y: 224, w: 186, h: 50, kind: 'store' },
      { id: 'docs', label: 'Hybrid RAG', sub: 'ACL before vec', x: 540, y: 224, w: 186, h: 50, kind: 'store' },
      { id: 'gov', label: 'Guardrails + Post-Check + Audit', sub: 'this-turn numbers · identity spine', x: 160, y: 326, w: 440, h: 50, kind: 'external' }
    ],
    edges: [
      { from: 'gw', to: 'orch', label: 'JWT' },
      { from: 'orch', to: 'skills', label: 'load' },
      { from: 'orch', to: 'struct', label: 'typed' },
      { from: 'orch', to: 'hr', label: 'gate' },
      { from: 'skills', to: 'dir', label: 'route' },
      { from: 'struct', to: 'kg', label: 'terms' },
      { from: 'struct', to: 'sem', label: 'SQL+RLS' },
      { from: 'hr', to: 'sem', label: 'k≥5 agg' },
      { from: 'dir', to: 'docs', label: 'ACL RAG' },
      { from: 'kg', to: 'gov', label: 'trace', dashed: true },
      { from: 'sem', to: 'gov', label: 'post-check', dashed: true },
      { from: 'docs', to: 'gov', label: 'audit', dashed: true }
    ],
    stages: [
      { id: 'requirements', label: 'Entry', adds: ['gw', 'orch', 'gw>orch'], note: 'Section 02: authenticate the caller at the gateway and pass their identity token to the router.' },
      { id: 'estimates', label: 'Skills', adds: ['skills', 'orch>skills'], note: 'Section 03: progressive division skills keep per-turn token load flat as the skill registry grows.' },
      { id: 'data', label: 'Data split', adds: ['kg', 'sem', 'docs'], note: 'Section 05: separate terminology/KG, semantic SQL views with RLS, and ACL-first document retrieval.' },
      { id: 'structured', label: 'SQL path', adds: ['struct', 'orch>struct', 'struct>kg', 'struct>sem'], note: 'Extension 07.1: route numeric KPI questions to typed tools over semantic views rather than free SQL.' },
      { id: 'hr', label: 'HR gate', adds: ['hr', 'orch>hr', 'hr>sem'], note: 'Extension 07.2: gate salary questions behind aggregate-only views and small-count masking (k ≥ 5).' },
      { id: 'directory', label: 'Directory', adds: ['dir', 'skills>dir', 'dir>docs'], note: 'Extension 07.3: answer “who should I contact?” from structured directory rows plus policy checks.' },
      { id: 'guardrails', label: 'Guardrails', adds: ['gov', 'kg>gov', 'sem>gov', 'docs>gov'], note: 'Section 09: wrap every response with numeric post-check (this turn only), advice filters, and audit snapshots.' }
    ],
    ghost: true
  };
  SD.buildup('#buildup-arch', buildSpec);
  SD.buildup.at('#bu-req', buildSpec, 'requirements');
  SD.buildup.at('#bu-est', buildSpec, 'estimates');
  SD.buildup.at('#bu-sq', buildSpec, 'structured');
  SD.buildup.at('#bu-hr', buildSpec, 'hr');
  SD.buildup.at('#bu-dir', buildSpec, 'directory');
  SD.buildup.at('#bu-data', buildSpec, 'data');
  SD.buildup.at('#bu-gov', buildSpec, 'guardrails');

  /* ==================== SECTION 07: NUMERIC-ANSWER LADDER ==================== */
  const LADDER_CASES = {
    fund_pe: {
      label: 'Fund Y P/E (AM PM)',
      bad: {
        barsLabel: 'Returned Fund Y P/E vs. true 20.89x earnings multiple (illustrative Holdings)',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Free SQL (arith avg)', value: 22.89, tone: 'bad', note: 'Averages P/E ratios instead of earnings — +2.00x overstated!' },
          { name: 'True harmonic P/E', value: 20.89, tone: 'ok', note: '0.94 ÷ (0.40/16 + 0.36/24 + 0.18/36) = 20.89x.' }
        ]
      },
      good: {
        barsLabel: 'Typed tool computes v3 ratio, but no term lock or post-check',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Semantic tool output', value: 20.89, tone: 'ok', note: 'Correct formula when the right metric ID is chosen.' },
          { name: 'Unchecked draft text', value: 21.50, tone: 'warn', note: 'Illustrative stale/rounded figure not blocked without post-check.' }
        ]
      },
      great: {
        barsLabel: 'Catalog-resolved v3 + typed tool + numeric post-check (this turn)',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Fund Y P/E (v3)', value: 20.89, tone: 'ok', note: 'Matched to tool ID q_904 this turn · 94.0% coverage.' },
          { name: 'Benchmark P/E (v3)', value: 19.25, tone: 'accent', note: 'Matched to tool ID q_905 this turn · +1.64x spread.' }
        ]
      }
    },
    product_leak: {
      label: 'Product asks Fund Y',
      bad: {
        barsLabel: 'Restricted Fund Y holdings rows exposed (0 allowed)',
        max: 1,
        unit: ' rows',
        series: [
          { name: 'Free SQL (no RLS)', value: 4, tone: 'bad', note: 'Model query bypasses division wall and leaks 4 holdings rows!' },
          { name: 'Allowed rows', value: 0, tone: 'ok', note: 'Product lacks entitlement for Fund Y holdings.' }
        ]
      },
      good: {
        barsLabel: 'Typed tool enforces RLS, weak phrasing risk',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Fund Y rows returned', value: 0, fmt: v => String(Math.round(v)), unit: ' rows', tone: 'ok', note: 'RLS blocks holdings query.' },
          { name: 'Unchecked prior-turn #', value: 20.89, fmt: v => v.toFixed(2), unit: 'x', tone: 'warn', note: 'Without this-turn post-check, prose can repeat a remembered figure.' }
        ]
      },
      great: {
        barsLabel: 'Pre-query check_access + benchmark fallback + post-check',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Fund Y rows leaked', value: 0, fmt: v => String(Math.round(v)), unit: ' rows', tone: 'ok', note: 'Denied before SQL runs; offers human escalation.' },
          { name: 'Benchmark only (v3)', value: 19.25, fmt: v => v.toFixed(2), unit: 'x', tone: 'accent', note: 'Permitted benchmark verified this turn (tool ID q_905).' }
        ]
      }
    },
    neg_eps: {
      label: 'Negative-EPS holding',
      bad: {
        barsLabel: 'Effect of Slice D (6% weight, price 48, EPS −1.2 → P/E −40x)',
        max: 25,
        unit: 'x',
        series: [
          { name: 'Incl. negative P/E', value: 19.12, tone: 'bad', note: 'Weighted sum 21.52 − 2.40 = 19.12x — meaningless cancellation!' },
          { name: 'True covered P/E', value: 20.89, tone: 'ok', note: 'Excludes EPS ≤ 0 as null and reports 94.0% coverage.' }
        ]
      },
      good: {
        barsLabel: 'Typed tool applies null rule, caveat may drop in prose',
        max: 100,
        unit: '%',
        series: [
          { name: 'Positive-EPS weight', value: 94, tone: 'ok', note: '6% Slice D excluded as null inside SQL view.' },
          { name: 'Coverage caveat shown', value: 10, tone: 'warn', note: 'Without post-check contract, model prose may omit the 6% gap.' }
        ]
      },
      great: {
        barsLabel: 'Catalog v3 null rule + mandatory coverage disclosure',
        max: 100,
        unit: '%',
        series: [
          { name: 'Covered weight (v3)', value: 94, tone: 'ok', note: 'Reports 20.89x with explicit 94.0% coverage.' },
          { name: 'Excluded (EPS ≤ 0)', value: 6, tone: 'accent', note: 'Slice D explicitly disclosed as N/M (null) per v3 policy.' }
        ]
      }
    }
  };

  let ladderCaseKey = 'fund_pe';
  let ladderRef = { tier: 'great', pane: null, api: null };

  function paintLadder() {
    if (!ladderRef.pane || !ladderRef.api) return;
    const cfg = LADDER_CASES[ladderCaseKey][ladderRef.tier];
    ladderRef.pane.innerHTML = '';
    ladderRef.api.bars({
      label: cfg.barsLabel,
      max: cfg.max,
      unit: cfg.unit,
      fmt: cfg.fmt || (v => (cfg.unit === 'x' ? v.toFixed(2) : String(Math.round(v)))),
      series: cfg.series
    });
  }

  function renderLadderSeg() {
    seg(
      q('#ladder-q-seg'),
      Object.entries(LADDER_CASES).map(([v, o]) => ({ v, l: o.label })),
      ladderCaseKey,
      v => { ladderCaseKey = v; paintLadder(); }
    );
  }
  renderLadderSeg();

  SD.ladder('#ladder-num', {
    title: 'Options for producing a numeric answer in banking Q&A',
    options: [
      {
        tier: 'bad',
        name: 'Free text-to-SQL over raw tables',
        approach: 'Let the model write SQL directly against base holdings and GL tables.',
        sinks: 'Invents joins/formulas (22.89x arithmetic average, −40x cancellations) and risks bypassing division walls.',
        live: (pane, api) => { ladderRef = { tier: 'bad', pane, api }; paintLadder(); }
      },
      {
        tier: 'good',
        name: 'Semantic layer + typed tools',
        approach: 'Execute certified KPIs through parameterized tools over governed semantic views with RLS.',
        sinks: 'Unresolved jargon (“Exposure”) or unchecked prose can still emit a stale or un-caveated figure.',
        live: (pane, api) => { ladderRef = { tier: 'good', pane, api }; paintLadder(); }
      },
      {
        tier: 'great',
        name: 'Catalog-resolved terms + typed tools + post-check',
        approach: 'Resolve terms to versioned catalog IDs first, run typed RLS tools, and verify every number against this turn.',
        sinksLabel: 'Remaining limit',
        sinks: 'Novel slices still need guarded SQL review, and new jargon waits on steward approval.',
        pick: true,
        live: (pane, api) => { ladderRef = { tier: 'great', pane, api }; paintLadder(); }
      }
    ]
  });

  /* ==================== SECTION 08: REAL STORY (ANTHROPIC MULTI-AGENT) ==================== */
  SD.story('#anthropic-story', {
    title: 'Token cost vs. breadth in Anthropic’s multi-agent research system',
    source: {
      label: 'Anthropic · How we built our multi-agent research system',
      href: 'https://www.anthropic.com/engineering/multi-agent-research-system'
    },
    date: '13 Jun 2025',
    badge: 'measured',
    numbers: [
      { v: '+90.2%', l: 'internal research eval vs. single-agent Opus 4' },
      { v: '~15×', l: 'tokens used vs. chat (~4× for single agent)' },
      { v: '−90%', l: 'up to 90% shorter research time via 3–5 parallel subagents' },
      { v: '80%', l: 'BrowseComp variance explained by token usage (95% w/ tools + model)' }
    ],
    lesson: 'Parallel division sub-agents boost breadth and speed, so reserve fan-out for cross-division questions and route routine hops to small models.'
  });

  /* ==================== SECTION 03: STRUCTURED QUESTIONS ==================== */
  const HOLD = [
    { n: 'Slice A (Core)', w: 0.40, price: 160, eps: 10.0 },
    { n: 'Slice B (Quality)', w: 0.36, price: 120, eps: 5.0 },
    { n: 'Slice C (Tech)', w: 0.18, price: 108, eps: 3.0 },
    { n: 'Slice D (EPS ≤ 0)', w: 0.06, price: 48, eps: -1.2 }
  ];
  const peOf = (h, shock) => (h.eps > 0 ? h.price / (h.eps * (1 - (shock || 0))) : null);
  const COVW = HOLD.filter(h => h.eps > 0).reduce((a, h) => a + h.w, 0);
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
  const SQ_INIT = { q: 'q1', step: 1 };
  q('#sq-reset').onclick = () => { Object.assign(sq, SQ_INIT); renderSq(); };
  q('#sq-prev').onclick = () => { sq.step = Math.max(1, sq.step - 1); renderSq(); };
  q('#sq-next').onclick = () => { sq.step = Math.min(SQ_STEPS.length, sq.step + 1); renderSq(); };
  renderSq();

  /* ==================== SECTION 04: HR AGGREGATE QUERY ==================== */
  const STEP6 = [
    { v: 1, l: '1 Resolve' }, { v: 2, l: '2 Plan' }, { v: 3, l: '3 SQL' }, { v: 4, l: '4 Validate' }, { v: 5, l: '5 Execute' }, { v: 6, l: '6 Answer' }
  ];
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
      { t: 'Resolve', sub: 'caller’s firm', k: 'plain' },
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
  wire('hr', hr, 6, renderHr, HR_INIT);
  renderHr();

  /* ==================== SECTION 05: DIRECTORY ROUTING ==================== */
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
  wire('ex', ex, 5, renderEx, EX_INIT);
  renderEx();

  /* ==================== SECTION 06: RAG PIPELINE & ROUTE CHOOSER ==================== */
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
      if (i > 0) arrow(svg, [[x - gap + 2, y + bh / 2], [x - 2, y + bh / 2]], 'stroke:var(--muted);stroke-width:1.5');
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

  /* ==================== SECTION 07: DRAWN LAYERED ACCESS & GUARDRAILS DIAGRAM ==================== */
  function drawAccessLayers() {
    const svg = q('#acc-svg');
    clear(svg);
    const W = 820, H = 448;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Outer frame for enforcement boundary
    R(svg, 152, 8, 470, 372, 'fill:none;stroke:var(--accent);stroke-width:1.3;stroke-dasharray:6 4;opacity:.65', { rx: 12 });

    // Column headers
    T(svg, 78, 26, 'CALLER & REPLY', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--muted)' });
    T(svg, 387, 26, 'GUARDRAIL LAYERS (IN ORDER, OUTSIDE THE MODEL)', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 720, 26, 'IF CHECK FAILS', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--rose)' });

    const layers = [
      {
        num: 'LAYER 1', title: 'Input Gate', sub: 'OIDC auth · injection · PII screen · scope',
        fill: 'color-mix(in srgb,var(--rose) 10%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)',
        fail: '401 / Block', failSub: 'Stop before router', failStroke: 'var(--rose)'
      },
      {
        num: 'LAYER 2', title: 'Pre-Query Entitlement (OPA)', sub: 'Caller claims · division · Chinese-wall check',
        fill: 'color-mix(in srgb,var(--amber) 11%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)',
        fail: 'Deny / Mask', failSub: 'Offer benchmark', failStroke: 'var(--rose)'
      },
      {
        num: 'LAYER 3', title: 'Data & Cache Isolation', sub: 'RLS + col mask · RAG ACL first · user cache',
        fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)',
        fail: '0 Rows Leaked', failSub: 'Empty, never leak', failStroke: 'var(--accent)'
      },
      {
        num: 'LAYER 4', title: 'Tool & Write Gate', sub: 'Read-only default · typed schema · approval',
        fill: 'var(--surface-2)', stroke: 'var(--line)', tc: 'var(--ink)',
        fail: 'HITL Pause', failSub: 'Maker ≠ checker', failStroke: 'var(--amber)'
      },
      {
        num: 'LAYER 5', title: 'Output Gate + Numeric Post-Check', sub: 'PII redact · advice filter · # matched this turn',
        fill: 'color-mix(in srgb,var(--good) 11%,var(--surface))', stroke: 'var(--good)', tc: 'var(--good)',
        fail: 'Block / Abstain', failSub: 'Reject unsourced #', failStroke: 'var(--rose)'
      }
    ];

    const lx = 166, lw = 442, lh = 54, gap = 16, y0 = 40;
    const fx = 640, fw = 162, fh = 46;

    // Left: Request In box
    R(svg, 18, y0 + 4, 120, 46, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.4', { rx: 9 });
    T(svg, 78, y0 + 24, 'Request In', { 'text-anchor': 'middle', style: 'font-size:11.5px;font-weight:800;fill:var(--ink)' });
    T(svg, 78, y0 + 40, 'Prompt + JWT', { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:600;fill:var(--muted)' });
    arrow(svg, [[138, y0 + 27], [lx - 2, y0 + 27]], 'stroke:var(--accent);stroke-width:1.8');

    // Left vertical Identity Propagation Spine (Layer 1 -> Layer 3)
    const idTop = y0 + 56, idBot = y0 + 2 * (lh + gap) + lh / 2;
    R(svg, 26, idTop + 8, 104, idBot - idTop + 14, 'fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.2;stroke-dasharray:4 3', { rx: 8 });
    T(svg, 78, (idTop + idBot) / 2 - 2, 'ON-BEHALF-OF', { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:800;fill:var(--accent)' });
    T(svg, 78, (idTop + idBot) / 2 + 13, 'IDENTITY', { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:800;fill:var(--accent)' });
    T(svg, 78, (idTop + idBot) / 2 + 28, 'TOKEN (JWT)', { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:600;fill:var(--ink)' });
    const l2Mid = y0 + (lh + gap) + lh / 2;
    arrow(svg, [[130, l2Mid], [lx - 2, l2Mid]], 'stroke:var(--accent);stroke-width:1.5;stroke-dasharray:4 3');
    arrow(svg, [[130, idBot], [lx - 2, idBot]], 'stroke:var(--accent);stroke-width:1.5;stroke-dasharray:4 3');

    layers.forEach((ly, i) => {
      const y = y0 + i * (lh + gap);
      // Center layer box
      R(svg, lx, y, lw, lh, `fill:${ly.fill};stroke:${ly.stroke};stroke-width:1.6`, { rx: 10 });
      // Layer tag pill inside left of box
      R(svg, lx + 10, y + 10, 72, 20, `fill:var(--surface);stroke:${ly.stroke};stroke-width:1`, { rx: 5 });
      T(svg, lx + 46, y + 24, ly.num, { 'text-anchor': 'middle', style: `font-size:10px;font-weight:800;fill:${ly.tc}` });
      T(svg, lx + 94, y + 24, ly.title, { style: `font-size:12px;font-weight:800;fill:var(--ink)` });
      const subEl = T(svg, lx + 94, y + 42, ly.sub, { style: 'font-size:10.5px;font-weight:600;fill:var(--muted)' });
      fitText(subEl, lw - 106, 9.5);

      // Vertical arrow to next layer
      if (i < layers.length - 1) {
        arrow(svg, [[lx + lw / 2, y + lh + 1], [lx + lw / 2, y + lh + gap - 2]], 'stroke:var(--muted);stroke-width:1.6');
      }

      // Dashed arrow to failure/exit box
      const fy = y + 4;
      const failCol = ly.failStroke;
      arrow(svg, [[lx + lw + 2, y + lh / 2], [fx - 2, y + lh / 2]], `stroke:${failCol};stroke-width:1.4;stroke-dasharray:4 3`);
      R(svg, fx, fy, fw, fh, `fill:var(--surface);stroke:${failCol};stroke-width:1.3`, { rx: 8 });
      T(svg, fx + fw / 2, fy + 20, ly.fail, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${failCol}` });
      T(svg, fx + fw / 2, fy + 36, ly.failSub, { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:600;fill:var(--muted)' });
    });

    // Bottom row: Safe Reply Out + Immutable Audit Log + Data Residency tag
    const by = 394;
    const y5Mid = y0 + 4 * (lh + gap) + lh / 2;
    const l5Bot = y0 + 4 * (lh + gap) + lh;
    arrow(svg, [[lx - 2, y5Mid], [78, y5Mid], [78, by - 2]], 'stroke:var(--good);stroke-width:1.8');
    R(svg, 18, by, 120, 36, 'fill:color-mix(in srgb,var(--good) 14%,var(--surface));stroke:var(--good);stroke-width:1.5', { rx: 9 });
    T(svg, 78, by + 22, 'Safe Reply Out', { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--good)' });

    arrow(svg, [[lx + lw / 2, l5Bot + 1], [lx + lw / 2, by - 2]], 'stroke:var(--muted);stroke-width:1.4;stroke-dasharray:4 3');
    R(svg, lx, by, lw, 36, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.2', { rx: 8 });
    T(svg, lx + lw / 2, by + 22, 'Audit Log · Prompt · SQL · ACL Decision · Citations · Version', {
      'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--ink)'
    });

    L(svg, lx + lw, by + 18, fx, by + 18, 'stroke:var(--muted);stroke-width:1.4;stroke-dasharray:4 3');
    R(svg, fx, by, fw, 36, 'fill:var(--surface-2);stroke:var(--line);stroke-width:1.2', { rx: 8 });
    T(svg, fx + fw / 2, by + 22, 'Region & Residency', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--muted)' });
  }
  drawAccessLayers();

  /* ==================== SECTION 08: WORKED EXAMPLE (9 STEPS) ==================== */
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
      answer: '<b>Holdings Access Denied (<code>check_access</code> · Step 4).</b> Product users cannot view <code>fund:Y-001</code> portfolio holdings or P/E. Available option: <b>Benchmark trailing P/E = 19.25x</b> (<code>bench:MSCI_CORE</code>, <code>pe_ratio v3</code>), or <a href="./write-path-and-tools/#tools">escalate via human_escalation</a> for AM steward approval.'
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

      if (idx > 0) arrow(svg, [[x - gap + 2, y + boxH / 2], [x - 2, y + boxH / 2]], 'stroke:var(--muted);stroke-width:1.4');

      const g = S('g', { class: 'arch-node-hit', tabindex: '0', role: 'button', 'aria-label': `Jump to step ${s.id}: ${s.label}` }, svg);
      R(g, x, y, boxW, boxH, `fill:${fill};stroke:${stroke};stroke-width:${isCur || denyAt4 ? 2.3 : 1.2}`, { rx: 8 });
      T(g, x + boxW / 2, y + 22, s.short, { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--ink)' });
      T(g, x + boxW / 2, y + 40, s.label, { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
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

  /* ==================== SECTION 09: 45-MINUTE PACING SVG ==================== */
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

  SD.levels('#levels', {
    rows: [
      { level: 'Mid', breadth: 80, depth: 20, show: 'Map the gateway → router → tool/RAG split cleanly and explain why KPIs never come from RAG.' },
      { level: 'Senior', breadth: 60, depth: 40, show: 'Drive live estimator decisions, propagate caller identity to RLS/ACLs, and prove harmonic-mean P/E.' },
      { level: 'Staff', breadth: 40, depth: 60, show: 'Defend division-scoped senses, sub-agent token cost vs. isolation, write HITL, and 0%-leak eval gates.' }
    ]
  });

  /* ==================== CORE MINI-LABS (4) ==================== */
  initMinis({
    ambiguity: {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Why Naive Prompt-to-SQL Fails on “P\u00a0by\u00a0E”',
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
  });

  /* ==================== SECTION 08.1: INFERENCE COST WATERFALL ==================== */
  function drawCostWaterfall() {
    const svg = q('#cost-waterfall-svg');
    if (!svg) return;
    clear(svg);
    const W = 860, H = 364;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const ml = 58, mr = 174, mt = 32, mb = 112;
    const pw = W - ml - mr, ph = H - mt - mb;
    const maxV = 44000;
    const yOf = v => mt + ph * (1 - v / maxV);

    // Horizontal gridlines
    [0, 10000, 20000, 30000, 40000].forEach(v => {
      const y = yOf(v);
      L(svg, ml, y, W - mr, y, 'stroke:var(--line);stroke-width:1');
      T(svg, ml - 10, y + 4, v === 0 ? '$0' : `$${v / 1000}k`, { 'text-anchor': 'end', style: 'font-size:12.5px;fill:var(--muted)' });
    });

    // Waterfall bars
    const bars = [
      { label: ['Today'], sub: ['100k × $0.40'], top: 40000, bot: 0, val: '$40,000', fill: 'color-mix(in srgb,var(--rose) 22%,var(--surface))', stroke: 'var(--rose)', tc: 'var(--rose)', kind: 'total' },
      { label: ['Cache 90%', 'repeats'], sub: ['54k free'], top: 40000, bot: 18400, val: '−$21,600', fill: 'color-mix(in srgb,var(--blue) 22%,var(--surface))', stroke: 'var(--blue)', tc: 'var(--blue)', kind: 'drop' },
      { label: ['Cache only'], sub: ['46k × $0.40', '(−54%)'], top: 18400, bot: 0, val: '$18,400', fill: 'color-mix(in srgb,var(--amber) 22%,var(--surface))', stroke: 'var(--amber)', tc: 'var(--amber)', kind: 'total' },
      { label: ['Route 10k', 'easy'], sub: ['$0.40 → $0.08'], top: 18400, bot: 15200, val: '−$3,200', fill: 'var(--accent-soft)', stroke: 'var(--accent)', tc: 'var(--accent)', kind: 'drop-below' },
      { label: ['New daily', 'bill'], sub: ['36k big +', '10k small'], top: 15200, bot: 0, val: '$15,200', val2: '−62%', fill: 'color-mix(in srgb,var(--good) 24%,var(--surface))', stroke: 'var(--good)', tc: 'var(--good)', kind: 'total-in' }
    ];

    const step = pw / bars.length;
    const bw = Math.min(96, step - 26);

    // Connector lines behind bars
    bars.forEach((b, i) => {
      if (i < bars.length - 1) {
        const x1 = ml + i * step + (step + bw) / 2;
        const x2 = ml + (i + 1) * step + (step - bw) / 2;
        const cy = yOf(b.kind.startsWith('total') ? b.top : b.bot);
        L(svg, x1, cy, x2, cy, 'stroke:var(--muted);stroke-width:1.1;stroke-dasharray:3 3');
      }
    });

    // Draw bars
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

    // 60% target line ($16,000) with right-margin callout (zero overlap with bars)
    const ty = yOf(16000);
    L(svg, ml, ty, W - mr + 6, ty, 'stroke:var(--rose);stroke-width:1.6;stroke-dasharray:6 4');
    R(svg, W - mr + 8, ty - 24, 160, 48, 'fill:var(--surface);stroke:var(--rose);stroke-width:1.2', { rx: 8 });
    T(svg, W - mr + 88, ty - 5, '60% target: $16k', { 'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:800;fill:var(--rose)' });
    T(svg, W - mr + 88, ty + 14, '60k repeats free', { 'text-anchor': 'middle', style: 'font-size:12.5px;fill:var(--muted)' });

    // Bottom caption
    T(svg, W / 2, H - 16, 'Caching alone stops above $16k at 90% hits ($18.4k); routing 10k easy calls reaches $15.2k (−62%).', {
      'text-anchor': 'middle', style: 'font-size:12.5px;font-weight:700;fill:var(--muted)'
    });
  }
  drawCostWaterfall();

  window.addEventListener('learn:theme', () => {
    arch.render();
    wireArchSvgNodes();
    drawRouteFlow();
    renderSq();
    renderHr();
    renderEx();
    drawRagPipeline();
    drawAccessLayers();
    drawCostWaterfall();
    renderTrace();
    drawPace();
    paintLadder();
  });

  SD.finish();
})();
