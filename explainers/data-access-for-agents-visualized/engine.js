/* Pure logic and deterministic synthetic data for the data-access-for-agents explainer. No DOM. */
(function (root) {
  'use strict';

  /* Seeded Mulberry32 PRNG */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ==================== CH1: FOUR APPROACHES ==================== */
  const APPROACHES = [
    {
      id: 'rag',
      name: 'RAG (Retrieval)',
      aka: 'OpenAI File Search / Vector Stores; Anthropic Contextual Retrieval',
      input: 'Natural-language query + metadata/ACL filters',
      engine: 'Hybrid search (BM25 + vector index) + optional reranker',
      output: 'Ranked text passages with doc IDs and spans',
      bestFor: 'Unstructured prose: policies, contracts, manuals, support docs',
      watchOut: 'Cannot reliably sum, count, or join across thousands of tabular rows.',
      steps: ['Query', 'ACL pre-filter', 'BM25 + Vector', 'Top-k chunks']
    },
    {
      id: 'sql',
      name: 'Text-to-SQL',
      aka: 'Natural-language SQL generation over warehouse / RDBMS schemas',
      input: 'Question + pruned table/column schemas',
      engine: 'LLM generates SQL, executed read-only against database',
      output: 'Tabular result rows or ad-hoc aggregates',
      bestFor: 'Exploratory, one-off slicing across relational columns',
      watchOut: 'Silent errors from join fan-out, ambiguous columns, missing filters, or unindexed scans.',
      steps: ['Question', 'Prune schema', 'Write SQL', 'DB rows']
    },
    {
      id: 'semantic',
      name: 'Semantic Layer',
      aka: 'dbt Semantic Layer (MetricFlow); Cube (cubes, measures, securityContext)',
      input: 'Metric name(s), dimensions, time grain, filters',
      engine: 'Deterministic metric compiler generates governed warehouse SQL',
      output: 'Consistent KPI numbers sliced by approved dimensions',
      bestFor: 'Governed business metrics where every caller must agree on the formula',
      watchOut: 'Requires upfront modeling; cannot answer questions about unmodeled prose.',
      steps: ['Metric + dims', 'Metric graph', 'Compiled SQL', 'Governed KPI']
    },
    {
      id: 'typed',
      name: 'Typed Query Tools',
      aka: 'OpenAI strict function calling; Anthropic task-shaped ACI tools',
      input: 'Validated JSON arguments (IDs, enums, ISO dates, row cap)',
      engine: 'Application code binds parameters into fixed query templates',
      output: 'Small, predictable record or bounded list',
      bestFor: 'Exact lookups, high-frequency operational reads, strict validation & caps',
      watchOut: 'Inflexible for arbitrary ad-hoc groupings not exposed as parameters.',
      steps: ['JSON args', 'Schema + cap', 'Bound query', 'Small record']
    }
  ];

  const QUESTION_TYPES = [
    {
      id: 'doc_lookup',
      label: 'Doc fact lookup',
      example: 'What is the hardware replacement SLA in our enterprise agreement?',
      best: 'rag',
      fit: {
        rag: { status: 'best', note: 'Best fit: retrieves the exact policy clause with a document citation.' },
        sql: { status: 'poor', note: 'Poor fit: unstructured PDFs and markdown policies do not live in relational columns.' },
        semantic: { status: 'poor', note: 'Poor fit: semantic layers govern numeric metrics, not prose clauses.' },
        typed: { status: 'ok', note: 'Partial fit: only works if policies are already keyed by fixed section ID.' }
      }
    },
    {
      id: 'row_agg',
      label: 'Ad-hoc row aggregate',
      example: 'Compare EMEA vs APAC order counts where discount exceeded 15% last week.',
      best: 'sql',
      fit: {
        rag: { status: 'poor', note: 'Poor fit: top-k chunk retrieval misses rows and cannot compute exact sums or counts.' },
        sql: { status: 'best', note: 'Best fit: handles ad-hoc filters and groupings when guarded by read-only + row limits.' },
        semantic: { status: 'ok', note: 'Good if discount-band dimension is modeled; otherwise cannot slice arbitrarily.' },
        typed: { status: 'ok', note: 'Good if this exact slice is common enough to merit a dedicated parameter.' }
      }
    },
    {
      id: 'gov_metric',
      label: 'Governed KPI',
      example: 'What was Monthly Active Customers by plan tier in Q3?',
      best: 'semantic',
      fit: {
        rag: { status: 'poor', note: 'Poor fit: static reports go stale and cannot slice live rows by tier.' },
        sql: { status: 'poor', note: 'Risky: two prompts easily invent two different definitions of "active".' },
        semantic: { status: 'best', note: 'Best fit: one central metric definition guarantees identical numbers across callers.' },
        typed: { status: 'ok', note: 'Works if the KPI query is hardcoded in a dedicated tool, though harder to slice.' }
      }
    },
    {
      id: 'exact_fetch',
      label: 'Exact record fetch',
      example: 'Get status, owner, and shipping state for order #ORD-1042.',
      best: 'typed',
      fit: {
        rag: { status: 'poor', note: 'Poor fit: fuzzy semantic similarity can match #ORD-1043 instead of #ORD-1042.' },
        sql: { status: 'ok', note: 'Works, but lets the model write syntax when a single parameterized lookup suffices.' },
        semantic: { status: 'poor', note: 'Overkill: semantic layers are built for aggregated metrics, not single-ID CRUD reads.' },
        typed: { status: 'best', note: 'Best fit: validates the ID format, hits the primary key index, and caps output.' }
      }
    },
    {
      id: 'hybrid_q',
      label: 'Hybrid doc + number',
      example: 'Did EMEA Enterprise breach our 4-hour first-response SLA in Q4?',
      best: 'hybrid',
      fit: {
        rag: { status: 'ok', note: 'Supplies half the answer (the 4-hour SLA clause), not the live Q4 metric.' },
        sql: { status: 'ok', note: 'Can query response times, but does not know the contract threshold without docs.' },
        semantic: { status: 'ok', note: 'Supplies the governed p95 response metric, which must be paired with RAG for the SLA rule.' },
        typed: { status: 'ok', note: 'Can fetch ticket timings, then merges with retrieved SLA prose in a two-tool plan.' }
      }
    }
  ];

  function approachFit(approachId, qTypeId) {
    const ap = APPROACHES.find(a => a.id === approachId) || APPROACHES[0];
    const qt = QUESTION_TYPES.find(q => q.id === qTypeId) || QUESTION_TYPES[0];
    return { approach: ap, questionType: qt, verdict: qt.fit[ap.id] };
  }

  /* ==================== CH2: CHOOSER ==================== */
  const CHOOSER_QUESTIONS = [
    {
      id: 'q_policy',
      text: 'What is our hardware replacement warranty window for annual plans?',
      flags: { source: 'docs', exactId: false, governed: false, pattern: 'fixed' }
    },
    {
      id: 'q_record',
      text: 'Fetch status and assigned owner for ticket #T-4082.',
      flags: { source: 'tables', exactId: true, governed: false, pattern: 'fixed' }
    },
    {
      id: 'q_kpi',
      text: 'What was Active Customers by plan tier in Q3?',
      flags: { source: 'tables', exactId: false, governed: true, pattern: 'fixed' }
    },
    {
      id: 'q_adhoc',
      text: 'Compare EMEA vs APAC orders where discount > 15% and item count >= 3.',
      flags: { source: 'tables', exactId: false, governed: false, pattern: 'adhoc' }
    },
    {
      id: 'q_recurring',
      text: 'List the last 10 failed webhook deliveries for customer C-104.',
      flags: { source: 'tables', exactId: false, governed: false, pattern: 'fixed' }
    },
    {
      id: 'q_hybrid',
      text: 'Did EMEA Enterprise breach the first-response SLA in Q4?',
      flags: { source: 'both', exactId: false, governed: true, pattern: 'fixed' }
    }
  ];

  const CHOOSER_RULES = [
    {
      id: 'R1',
      condition: 'Source includes both docs and live tables',
      primary: 'Hybrid Plan (RAG + Semantic / Typed Query)',
      secondary: 'Verify comparison in code',
      why: 'Prose policies and live metrics live in separate stores; retrieve rules with ACLs, query numbers with a governed or typed tool, and merge with citations.'
    },
    {
      id: 'R2',
      condition: 'Unstructured docs only',
      primary: 'RAG (Hybrid BM25 + Vector + ACL Pre-filter)',
      secondary: 'Contextual chunks + reranker',
      why: 'Documents require chunking, lexical + semantic matching, and source citations rather than SQL joins.'
    },
    {
      id: 'R3',
      condition: 'Structured tables + exact ID lookup',
      primary: 'Typed Query Tool',
      secondary: 'Strict schema + primary-key lookup',
      why: 'Exact IDs should never be left to fuzzy similarity or free-form SQL; validate the ID format and return a concise record.'
    },
    {
      id: 'R4',
      condition: 'Structured tables + governed business KPI',
      primary: 'Semantic Layer',
      secondary: 'Fallback: Typed Metric Tool',
      why: 'Centralized metric definitions eliminate metric drift across prompts and enforce join paths and security context.'
    },
    {
      id: 'R5',
      condition: 'Structured tables + fixed recurring slice',
      primary: 'Typed Query Tool',
      secondary: 'Allow-listed table + row cap',
      why: 'High-frequency operational queries deserve typed arguments, parameterized binds, and a hard row cap instead of LLM-written SQL.'
    },
    {
      id: 'R6',
      condition: 'Structured tables + ad-hoc exploratory slice',
      primary: 'Guarded Text-to-SQL',
      secondary: 'Read-only + RLS + LIMIT + AST check',
      why: 'One-off analytical slices need SQL flexibility, bounded by schema pruning, read-only permissions, row-level security, and mandatory LIMIT.'
    }
  ];

  function chooseDataAccess(flags) {
    if (flags.source === 'both') {
      return {
        ruleId: 'R1',
        primary: 'Hybrid Plan (RAG + Query Tool)',
        secondary: flags.governed ? 'RAG + Semantic Layer' : 'RAG + Typed Query Tool',
        why: CHOOSER_RULES[0].why,
        guardrails: ['Pre-filter doc ACLs', 'Governed/typed numeric query', 'Cite both doc span and query ID']
      };
    }
    if (flags.source === 'docs') {
      return {
        ruleId: 'R2',
        primary: 'RAG (BM25 + Vector)',
        secondary: 'Contextual retrieval + reranker',
        why: CHOOSER_RULES[1].why,
        guardrails: ['Pre-filter ACL metadata before top-k', 'Attach doc_id and span for citations']
      };
    }
    if (flags.exactId) {
      return {
        ruleId: 'R3',
        primary: 'Typed Query Tool',
        secondary: 'Indexed lookup by ID',
        why: CHOOSER_RULES[2].why,
        guardrails: ['Strict regex/UUID check', 'Concise fields only', 'Enforce caller entitlement']
      };
    }
    if (flags.governed) {
      return {
        ruleId: 'R4',
        primary: 'Semantic Layer',
        secondary: 'MetricFlow / Cube API or MCP',
        why: CHOOSER_RULES[3].why,
        guardrails: ['Canonical metric YAML', 'Approved dimensions only', 'Security context RLS']
      };
    }
    if (flags.pattern === 'fixed') {
      return {
        ruleId: 'R5',
        primary: 'Typed Query Tool',
        secondary: 'Parameterized SQL template',
        why: CHOOSER_RULES[4].why,
        guardrails: ['Allow-listed tables', 'Hard row cap (e.g. <= 100)', 'Actionable validation errors']
      };
    }
    return {
      ruleId: 'R6',
      primary: 'Guarded Text-to-SQL',
      secondary: 'Pruned schema + read-only role',
      why: CHOOSER_RULES[5].why,
      guardrails: ['Read-only DB role + RLS', 'Inject LIMIT if missing', 'Inspect join cardinality']
    };
  }

  /* ==================== CH3: TEXT-TO-SQL FAILURE SIMULATOR ==================== */
  function makeSqlDataset(seed) {
    const r = rng(seed || 2203);
    const regions = ['EMEA', 'NA', 'APAC'];
    const customers = [];
    for (let i = 0; i < 12; i++) {
      customers.push({
        id: 'C-' + (101 + i),
        name: 'Account ' + (i + 1),
        region: regions[i % 3],
        status: i % 4 === 3 ? 'churned' : 'active'
      });
    }

    const orders = [];
    const orderItems = [];
    const orderStatuses = ['completed', 'completed', 'completed', 'pending', 'refunded', 'cancelled'];
    let itemSeq = 1;
    for (let i = 0; i < 24; i++) {
      const cust = customers[i % customers.length];
      const quarter = i < 10 ? 'Q3' : 'Q4';
      const status = orderStatuses[Math.floor(r() * orderStatuses.length)];
      const nItems = 1 + Math.floor(r() * 4); // 1..4 items creates 1-to-N fan-out
      let total = 0;
      const oid = 'O-' + (201 + i);
      for (let j = 0; j < nItems; j++) {
        const qty = 1 + Math.floor(r() * 3);
        const unitPrice = 120 + Math.floor(r() * 6) * 40;
        total += qty * unitPrice;
        orderItems.push({
          id: 'I-' + (300 + itemSeq++),
          order_id: oid,
          sku: 'SKU-' + (10 + ((i + j) % 8)),
          qty,
          unit_price: unitPrice
        });
      }
      orders.push({
        id: oid,
        customer_id: cust.id,
        region: cust.region,
        quarter,
        status,
        order_total: total
      });
    }
    return { customers, orders, orderItems };
  }

  function runSqlLab(ds, scenarioId) {
    const custById = Object.fromEntries(ds.customers.map(c => [c.id, c]));
    const ordById = Object.fromEntries(ds.orders.map(o => [o.id, o]));

    if (scenarioId === 'fanout') {
      const wrongByReg = { EMEA: 0, NA: 0, APAC: 0 };
      const rightByReg = { EMEA: 0, NA: 0, APAC: 0 };
      ds.orderItems.forEach(it => {
        const o = ordById[it.order_id];
        if (o.status === 'completed') wrongByReg[o.region] += o.order_total; // BUG: repeats order_total per item!
      });
      ds.orders.forEach(o => {
        if (o.status === 'completed') rightByReg[o.region] += o.order_total;
      });
      const wrongTotal = wrongByReg.EMEA + wrongByReg.NA + wrongByReg.APAC;
      const rightTotal = rightByReg.EMEA + rightByReg.NA + rightByReg.APAC;
      return {
        id: 'fanout',
        title: 'Join fan-out inflates SUM()',
        question: 'What is total completed order revenue by region?',
        wrongSql: 'SELECT c.region, SUM(o.order_total) AS revenue\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nJOIN order_items oi ON oi.order_id = o.id\nWHERE o.status = \'completed\'\nGROUP BY c.region;',
        rightSql: 'SELECT c.region, SUM(o.order_total) AS revenue\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.status = \'completed\'\nGROUP BY c.region;',
        wrongLabel: '$' + wrongTotal.toLocaleString('en-US'),
        rightLabel: '$' + rightTotal.toLocaleString('en-US'),
        wrongVal: wrongTotal,
        rightVal: rightTotal,
        deltaLabel: (wrongTotal / rightTotal).toFixed(2) + 'x inflated',
        svgBox: {
          x: 280, y: 14, w: 114, h: 84,
          lines: [
            { text: 'Wrong: $' + wrongTotal.toLocaleString('en-US'), color: 'bad', bold: true },
            { text: 'Right: $' + rightTotal.toLocaleString('en-US'), color: 'good', bold: true },
            { text: (wrongTotal / rightTotal).toFixed(2) + 'x inflated', color: 'warn', bold: false }
          ]
        },
        cause: 'Joining orders (1) to order_items (N) duplicates every order row N times before SUM(o.order_total) runs.',
        rows: ['EMEA', 'NA', 'APAC'].map(reg => ({
          k: reg,
          wrong: '$' + wrongByReg[reg].toLocaleString('en-US'),
          right: '$' + rightByReg[reg].toLocaleString('en-US'),
          diff: '+$' + (wrongByReg[reg] - rightByReg[reg]).toLocaleString('en-US')
        })),
        nodes: [
          { name: 'customers', rows: ds.customers.length, role: 'ok' },
          { name: 'orders', rows: ds.orders.filter(o => o.status === 'completed').length, role: 'ok' },
          { name: 'order_items', rows: ds.orderItems.filter(it => ordById[it.order_id].status === 'completed').length + ' (1:N)', role: 'bad' }
        ]
      };
    }

    if (scenarioId === 'ambiguous') {
      // Both customers.status and orders.status exist. Wrong query checks customer status for "active orders"
      const wrongMatches = ds.orders.filter(o => custById[o.customer_id].status === 'active');
      const rightMatches = ds.orders.filter(o => o.status === 'pending');
      return {
        id: 'ambiguous',
        title: 'Ambiguous column picks the wrong table',
        question: 'How many open (pending) orders do we have right now?',
        wrongSql: 'SELECT COUNT(*) AS open_orders\nFROM orders o\nJOIN customers c ON c.id = o.customer_id\nWHERE c.status = \'active\';  -- wrong status column!',
        rightSql: 'SELECT COUNT(*) AS open_orders\nFROM orders o\nWHERE o.status = \'pending\';',
        wrongLabel: wrongMatches.length + ' orders',
        rightLabel: rightMatches.length + ' orders',
        wrongVal: wrongMatches.length,
        rightVal: rightMatches.length,
        deltaLabel: '+' + (wrongMatches.length - rightMatches.length) + ' off',
        svgBox: {
          x: 224, y: 14, w: 170, h: 84,
          lines: [
            { text: 'Wrong: ' + wrongMatches.length + ' orders', color: 'bad', bold: true },
            { text: 'Right: ' + rightMatches.length + ' orders', color: 'good', bold: true },
            { text: '+' + (wrongMatches.length - rightMatches.length) + ' orders off', color: 'warn', bold: false }
          ]
        },
        cause: 'Both customers and orders have a column named "status". The model filtered c.status = \'active\' instead of o.status = \'pending\'.',
        rows: [
          { k: 'orders.status = pending (true open)', wrong: 'ignored', right: String(rightMatches.length), diff: 'ground truth' },
          { k: 'orders.status = completed (wrongly counted)', wrong: String(wrongMatches.filter(o => o.status === 'completed').length), right: '0', diff: 'false positive' },
          { k: 'orders.status = refunded/cancelled (counted)', wrong: String(wrongMatches.filter(o => o.status === 'refunded' || o.status === 'cancelled').length), right: '0', diff: 'false positive' }
        ],
        nodes: [
          { name: 'cust.status', rows: ds.customers.filter(c => c.status === 'active').length + ' active', role: 'bad' },
          { name: 'ord.status', rows: rightMatches.length + ' pending', role: 'ok' }
        ]
      };
    }

    if (scenarioId === 'missing_filter') {
      const q4All = ds.orders.filter(o => o.quarter === 'Q4');
      const q4Completed = q4All.filter(o => o.status === 'completed');
      const wrongSum = q4All.reduce((s, o) => s + o.order_total, 0);
      const rightSum = q4Completed.reduce((s, o) => s + o.order_total, 0);
      const leakedRefunded = q4All.filter(o => o.status === 'refunded').reduce((s, o) => s + o.order_total, 0);
      const leakedCancelled = q4All.filter(o => o.status === 'cancelled').reduce((s, o) => s + o.order_total, 0);
      const leakedPending = q4All.filter(o => o.status === 'pending').reduce((s, o) => s + o.order_total, 0);
      return {
        id: 'missing_filter',
        title: 'Missing status filter counts refunded rows',
        question: 'What is net completed revenue in Q4?',
        wrongSql: 'SELECT SUM(order_total) AS q4_revenue\nFROM orders\nWHERE quarter = \'Q4\';  -- omits status filter!',
        rightSql: 'SELECT SUM(order_total) AS q4_revenue\nFROM orders\nWHERE quarter = \'Q4\'\n  AND status = \'completed\';',
        wrongLabel: '$' + wrongSum.toLocaleString('en-US'),
        rightLabel: '$' + rightSum.toLocaleString('en-US'),
        wrongVal: wrongSum,
        rightVal: rightSum,
        deltaLabel: '+$' + (wrongSum - rightSum).toLocaleString('en-US') + ' phantom',
        svgBox: {
          x: 224, y: 14, w: 170, h: 84,
          lines: [
            { text: 'Wrong: $' + wrongSum.toLocaleString('en-US'), color: 'bad', bold: true },
            { text: 'Right: $' + rightSum.toLocaleString('en-US'), color: 'good', bold: true },
            { text: '+$' + (wrongSum - rightSum).toLocaleString('en-US') + ' phantom', color: 'warn', bold: false }
          ]
        },
        cause: 'Without WHERE status = \'completed\', refunded, cancelled, and pending orders are summed as realized revenue.',
        rows: [
          { k: 'Completed (valid)', wrong: '$' + rightSum.toLocaleString('en-US'), right: '$' + rightSum.toLocaleString('en-US'), diff: '$0' },
          { k: 'Refunded (leaked)', wrong: '$' + leakedRefunded.toLocaleString('en-US'), right: '$0', diff: '+$' + leakedRefunded.toLocaleString('en-US') },
          { k: 'Cancelled + Pending (leaked)', wrong: '$' + (leakedCancelled + leakedPending).toLocaleString('en-US'), right: '$0', diff: '+$' + (leakedCancelled + leakedPending).toLocaleString('en-US') }
        ],
        nodes: [
          { name: 'Q4 all rows', rows: q4All.length + ' orders', role: 'bad' },
          { name: 'Q4 completed', rows: q4Completed.length + ' orders', role: 'ok' }
        ]
      };
    }

    // no_limit
    const totalRows = ds.orderItems.length;
    const capRows = 10;
    const tokPerWideRow = 90;
    const tokPerNarrowRow = 45;
    const wrongTokens = totalRows * tokPerWideRow;
    const rightTokens = capRows * tokPerNarrowRow;
    const rowRatio = totalRows / capRows;
    const tokRatio = wrongTokens / rightTokens;
    return {
      id: 'no_limit',
      title: 'Missing LIMIT + SELECT * floods context',
      question: 'Show recent order line items for an audit spot-check.',
      wrongSql: 'SELECT *\nFROM order_items oi\nJOIN orders o ON o.id = oi.order_id;',
      rightSql: 'SELECT oi.id, oi.order_id, oi.sku, oi.qty, oi.unit_price\nFROM order_items oi\nORDER BY oi.id DESC\nLIMIT 10;',
      wrongLabel: totalRows + ' rows (' + wrongTokens.toLocaleString('en-US') + ' tok)',
      rightLabel: capRows + ' rows (' + rightTokens.toLocaleString('en-US') + ' tok)',
      wrongVal: wrongTokens,
      rightVal: rightTokens,
      deltaLabel: tokRatio.toFixed(1) + 'x context (' + rowRatio.toFixed(1) + 'x rows)',
      assumptions: 'Assumes ' + tokPerWideRow + ' tokens per wide SELECT * row and ' + tokPerNarrowRow + ' tokens per narrow projected row (not measured from a tokenizer).',
      svgBox: {
        x: 204, y: 12, w: 190, h: 88,
        lines: [
          { text: 'Rows: ' + totalRows + ' vs ' + capRows + ' (' + rowRatio.toFixed(1) + 'x)', color: 'bad', bold: true },
          { text: 'Tok: ' + wrongTokens.toLocaleString('en-US') + ' vs ' + rightTokens.toLocaleString('en-US'), color: 'good', bold: true },
          { text: tokRatio.toFixed(1) + 'x context (est.)', color: 'warn', bold: false }
        ]
      },
      cause: 'SELECT * with no LIMIT dumps all ' + totalRows + ' toy rows (and tens of thousands in production), blowing past tool response caps.',
      rows: [
        { k: 'Rows returned (toy DB)', wrong: String(totalRows), right: String(capRows), diff: '+' + (totalRows - capRows) + ' rows (' + rowRatio.toFixed(1) + 'x)' },
        { k: 'Est. tokens (' + tokPerWideRow + ' vs ' + tokPerNarrowRow + ' tok/row)', wrong: wrongTokens.toLocaleString('en-US') + ' tok', right: rightTokens.toLocaleString('en-US') + ' tok', diff: '+' + (wrongTokens - rightTokens).toLocaleString('en-US') + ' tok (' + tokRatio.toFixed(1) + 'x)' },
        { k: 'Scaled 1,000x prod table', wrong: (totalRows * 1000).toLocaleString('en-US') + ' rows', right: '10 rows (capped)', diff: 'Truncated / OOM' }
      ],
      nodes: [
        { name: 'Full scan', rows: totalRows + ' rows', role: 'bad' },
        { name: 'Capped slice', rows: capRows + ' rows', role: 'ok' }
      ]
    };
  }

  /* ==================== CH4: SEMANTIC LAYER ==================== */
  function makeSemanticDataset(seed) {
    const r = rng(seed || 2204);
    const plans = ['free', 'pro', 'enterprise'];
    const accounts = [];
    for (let i = 0; i < 40; i++) {
      const plan = i < 16 ? 'free' : i < 30 ? 'pro' : 'enterprise';
      let billing;
      if (plan === 'free') {
        billing = i % 5 === 0 ? 'cancelled' : 'free_tier';
      } else {
        const roll = r();
        billing = roll < 0.62 ? 'paid' : roll < 0.78 ? 'trial' : roll < 0.90 ? 'past_due' : 'cancelled';
      }
      // Some enterprise paid customers are API-only (0 web logins, high API calls)
      const apiOnly = plan === 'enterprise' && billing === 'paid' && i % 3 === 0;
      const webLogins = apiOnly ? 0 : (billing === 'cancelled' ? (i % 4 === 0 ? 2 : 0) : Math.floor(r() * 25));
      const apiCalls = apiOnly ? 1800 + Math.floor(r() * 4000) : (billing === 'paid' ? Math.floor(r() * 900) : Math.floor(r() * 60));
      const mrr = billing === 'paid' ? (plan === 'enterprise' ? 1200 : 180) : 0;
      accounts.push({
        id: 'A-' + (401 + i),
        name: 'Workspace ' + (i + 1),
        plan,
        billing,
        web_logins_30d: webLogins,
        api_calls_30d: apiCalls,
        mrr
      });
    }
    // Guarantee explicit edge-case coverage on first 4 slots if random missed one
    accounts[16] = { id: 'A-417', name: 'Workspace 17', plan: 'pro', billing: 'trial', web_logins_30d: 14, api_calls_30d: 25, mrr: 0 };
    accounts[30] = { id: 'A-431', name: 'Workspace 31', plan: 'enterprise', billing: 'paid', web_logins_30d: 0, api_calls_30d: 4200, mrr: 1200 };
    accounts[21] = { id: 'A-422', name: 'Workspace 22', plan: 'pro', billing: 'past_due', web_logins_30d: 6, api_calls_30d: 40, mrr: 0 };
    accounts[24] = { id: 'A-425', name: 'Workspace 25', plan: 'pro', billing: 'paid', web_logins_30d: 0, api_calls_30d: 0, mrr: 180 };
    return accounts;
  }

  function runSemanticLab(accounts, mode, includeTrial) {
    const isSqlLogin = a => a.web_logins_30d > 0; // Prompt A: "anyone who logged in"
    const isSqlPaid = a => a.billing === 'paid' || (includeTrial && a.billing === 'trial'); // Prompt B: "billing = paid"
    const isCanonical = a =>
      (a.billing === 'paid' || (includeTrial && a.billing === 'trial')) &&
      (a.web_logins_30d > 0 || a.api_calls_30d > 0); // Governed: paid + real product usage (web OR API)

    const pred = mode === 'sql_login' ? isSqlLogin : mode === 'sql_paid' ? isSqlPaid : isCanonical;

    const plans = ['free', 'pro', 'enterprise'];
    const byPlan = plans.map(p => {
      const sub = accounts.filter(a => a.plan === p);
      return {
        plan: p,
        total: sub.length,
        loginCount: sub.filter(isSqlLogin).length,
        paidCount: sub.filter(isSqlPaid).length,
        canonCount: sub.filter(isCanonical).length,
        activeCount: sub.filter(pred).length,
        mrr: sub.filter(pred).reduce((s, a) => s + a.mrr, 0)
      };
    });

    const totalLogin = accounts.filter(isSqlLogin).length;
    const totalPaid = accounts.filter(isSqlPaid).length;
    const totalCanon = accounts.filter(isCanonical).length;
    const activeTotal = accounts.filter(pred).length;
    const activeMrr = accounts.filter(pred).reduce((s, a) => s + a.mrr, 0);
    const maxC = Math.max(totalLogin, totalPaid, totalCanon);
    const minC = Math.min(totalLogin, totalPaid, totalCanon);
    const driftPct = maxC > 0 ? (maxC - minC) / totalCanon : 0;

    // Select 5 illuminating edge-case rows
    const samples = [
      accounts[0],  // free tier active login
      accounts[16], // pro trial logging in
      accounts[21], // pro past_due logging in
      accounts[30], // enterprise paid API-only (0 web logins)
      accounts[24]  // pro paid dormant (0 logins, 0 API)
    ].map(a => ({
      id: a.id,
      plan: a.plan,
      billing: a.billing,
      web: a.web_logins_30d,
      api: a.api_calls_30d,
      inLogin: isSqlLogin(a),
      inPaid: isSqlPaid(a),
      inCanon: isCanonical(a),
      inActive: pred(a)
    }));

    return {
      mode,
      includeTrial,
      totalAccounts: accounts.length,
      totalLogin,
      totalPaid,
      totalCanon,
      activeTotal,
      activeMrr,
      driftPct,
      byPlan,
      samples
    };
  }

  /* ==================== CH5: TYPED QUERY TOOLS & VALIDATOR ==================== */
  const ALLOWED_TABLES = ['orders', 'subscriptions', 'tickets_public'];
  const ALLOWED_REGIONS = ['ALL', 'EMEA', 'NA', 'APAC'];
  const MAX_ROW_CAP = 100;
  // Derived from the seeded synthetic datasets for orders & subscriptions, plus a fixed 18-row mock ticket table.
  const MOCK_TABLE_ROWS = {
    orders: makeSqlDataset(2203).orders.length,
    subscriptions: makeSemanticDataset(2204).length,
    tickets_public: 18
  };

  const TOOL_CALL_PRESETS = [
    {
      id: 'valid',
      label: 'Valid call',
      call: { table: 'orders', region: 'EMEA', limit: 25, date_from: '2026-10-01' }
    },
    {
      id: 'bad_table',
      label: 'Forbidden table',
      call: { table: 'payroll_salaries', region: 'EMEA', limit: 10, date_from: '2026-10-01' }
    },
    {
      id: 'over_cap',
      label: 'Row cap exceeded',
      call: { table: 'orders', region: 'ALL', limit: 50000, date_from: '2026-10-01' }
    },
    {
      id: 'bad_date',
      label: 'Vague date',
      call: { table: 'orders', region: 'NA', limit: 20, date_from: 'last quarter' }
    },
    {
      id: 'sql_inject',
      label: 'Injection attempt',
      call: { table: 'orders; DROP TABLE orders--', region: 'APAC', limit: 10, date_from: '2026-10-01' }
    }
  ];

  function validateToolCall(call, strictMode) {
    const isoRe = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
    const limitNum = Number(call.limit);
    const schemaOk = ALLOWED_REGIONS.includes(call.region) && isoRe.test(String(call.date_from)) && Number.isInteger(limitNum) && limitNum >= 1;
    const tableOk = ALLOWED_TABLES.includes(call.table);
    const capOk = Number.isInteger(limitNum) && limitNum >= 1 && limitNum <= MAX_ROW_CAP;

    if (!strictMode) {
      const hazard = !tableOk ? 'Unauthorized table read or SQL syntax error in database!' :
        !capOk ? 'Database scanned ' + limitNum.toLocaleString('en-US') + ' rows and blew past context cap!' :
        !schemaOk ? 'Malformed date passed straight to SQL engine and crashed query!' :
        'Executed cleanly (only because this call happened to be well-formed).';
      return {
        ok: schemaOk && tableOk && capOk,
        strictMode: false,
        bypassed: !(schemaOk && tableOk && capOk),
        failedGate: null,
        gates: [
          { name: '1. JSON Schema', status: 'skipped' },
          { name: '2. Table Allow-list', status: 'skipped' },
          { name: '3. Row Cap (<= 100)', status: 'skipped' },
          { name: '4. Parameterized Bind', status: schemaOk && tableOk && capOk ? 'pass' : 'danger' }
        ],
        message: hazard,
        boundSql: 'RAW STRING INTERPOLATED: SELECT * FROM ' + call.table + " WHERE created_at >= '" + call.date_from + "' LIMIT " + call.limit + ';'
      };
    }

    const errors = [];
    let failedGate = null;
    if (!tableOk) {
      failedGate = 2;
      errors.push('Invalid "table": "' + call.table + '". Expected one of: ' + ALLOWED_TABLES.join(', ') + '. Example: table="orders".');
    }
    if (!ALLOWED_REGIONS.includes(call.region)) {
      if (!failedGate) failedGate = 1;
      errors.push('Invalid "region": "' + call.region + '". Expected one of: ' + ALLOWED_REGIONS.join(', ') + '.');
    }
    if (!isoRe.test(String(call.date_from))) {
      if (!failedGate) failedGate = 1;
      errors.push('Invalid "date_from": "' + call.date_from + '". Expected ISO-8601 YYYY-MM-DD. Example: date_from="2026-10-01".');
    }
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > MAX_ROW_CAP) {
      if (!failedGate) failedGate = 3;
      errors.push('Invalid "limit": ' + call.limit + '. Must be an integer between 1 and ' + MAX_ROW_CAP + '. Use cursor pagination for more rows.');
    }

    const ok = errors.length === 0;
    const regionClause = call.region === 'ALL' ? '' : ' AND region = $2';
    const limParam = call.region === 'ALL' ? '$2' : '$3';
    const availableRows = MOCK_TABLE_ROWS[call.table] || 0;
    const returnedRows = Math.min(limitNum, availableRows);
    return {
      ok,
      strictMode: true,
      bypassed: false,
      failedGate,
      availableRows,
      returnedRows,
      gates: [
        { name: '1. JSON Schema', status: schemaOk ? 'pass' : 'fail' },
        { name: '2. Table Allow-list', status: tableOk ? 'pass' : 'fail' },
        { name: '3. Row Cap (<= 100)', status: capOk ? 'pass' : 'fail' },
        { name: '4. Parameterized Bind', status: ok ? 'pass' : 'blocked' }
      ],
      message: ok
        ? 'Accepted and executed safely. Returned ' + returnedRows + ' of ' + availableRows + ' simulated "' + call.table + '" rows (limit ' + limitNum + ') with column projection.'
        : errors.join(' '),
      boundSql: ok
        ? 'SELECT id, status, total, created_at FROM ' + call.table + ' WHERE created_at >= $1' + regionClause + ' ORDER BY created_at DESC LIMIT ' + limParam + ';'
        : '-- Query blocked before reaching database.'
    };
  }

  /* ==================== CH6: ACL PRE-FILTER, RLS & SMALL-COUNT SUPPRESSION ==================== */
  function makeAclCorpus(seed) {
    const r = rng(seed || 2206);
    const docs = [
      { id: 'DOC-01', title: 'Board M&A Contingency Memo', acl: ['exec'], score: 0.94 },
      { id: 'DOC-02', title: 'Executive Security Incident Postmortem', acl: ['exec'], score: 0.91 },
      { id: 'DOC-03', title: 'Q4 Margin & Churn Forecast (Confidential)', acl: ['finance', 'exec'], score: 0.88 },
      { id: 'DOC-04', title: 'Support SLA Escalation Matrix', acl: ['support', 'exec'], score: 0.84 },
      { id: 'DOC-05', title: 'Enterprise Pricing Discount Guardrails', acl: ['finance', 'exec'], score: 0.81 },
      { id: 'DOC-06', title: 'Password & SSO Reset Runbook', acl: ['public', 'support', 'finance', 'exec'], score: 0.79 },
      { id: 'DOC-07', title: 'API Rate-Limit & Key Rotation Guide', acl: ['public', 'support', 'finance', 'exec'], score: 0.76 },
      { id: 'DOC-08', title: 'Standard Refund Eligibility Policy', acl: ['support', 'finance', 'exec'], score: 0.73 },
      { id: 'DOC-09', title: 'Webhook Retry & Backoff Spec', acl: ['public', 'support', 'finance', 'exec'], score: 0.70 },
      { id: 'DOC-10', title: 'Annual SOC2 Security Whitepaper', acl: ['public', 'support', 'finance', 'exec'], score: 0.67 },
      { id: 'DOC-11', title: 'Invoice Tax Exemption Procedure', acl: ['finance', 'exec'], score: 0.63 },
      { id: 'DOC-12', title: 'Public Status Page Incident FAQ', acl: ['public', 'support', 'finance', 'exec'], score: 0.59 }
    ];
    // Touch rng slightly for deterministic jitter stability while keeping rank order crisp
    return docs.map(d => ({ ...d, score: Number((d.score + (r() - 0.5) * 0.004).toFixed(3)) }));
  }

  function makeRlsDataset(seed) {
    const r = rng(seed || 2207);
    const rows = [];
    // Tenant A: 20 rows across 4 teams; Security-Ops has 2 sensitive escalated rows (< 5 threshold!)
    const teamSpecsA = [
      { team: 'Platform', n: 7, sensitive: 5 },
      { team: 'Enterprise', n: 6, sensitive: 6 },
      { team: 'Billing', n: 5, sensitive: 5 },
      { team: 'Security-Ops', n: 2, sensitive: 2 } // Small cell!
    ];
    let idx = 1;
    teamSpecsA.forEach(sp => {
      for (let i = 0; i < sp.n; i++) {
        rows.push({ id: 'R-' + (100 + idx++), tenant: 'tenant_a', team: sp.team, amount: 100 + Math.floor(r() * 50) * 10 });
      }
    });
    // Tenant B: 8 rows that tenant_a caller must NEVER see
    for (let i = 0; i < 8; i++) {
      rows.push({ id: 'R-' + (100 + idx++), tenant: 'tenant_b', team: i < 5 ? 'Platform' : 'Security-Ops', amount: 200 + Math.floor(r() * 40) * 10 });
    }
    return rows;
  }

  function runAccessLab(corpus, rlsRows, role, ragMode, rlsEnabled, suppressSmall) {
    const k = 4;
    const minCell = 5;
    const sorted = [...corpus].sort((a, b) => b.score - a.score);
    const authorizedAll = sorted.filter(d => d.acl.includes(role));
    const idealTopK = authorizedAll.slice(0, k);

    let returned = [];
    if (ragMode === 'none') {
      returned = sorted.slice(0, k);
    } else if (ragMode === 'post') {
      returned = sorted.slice(0, k).filter(d => d.acl.includes(role));
    } else {
      // pre-filter before ranking top-k
      returned = authorizedAll.slice(0, k);
    }

    const leaks = returned.filter(d => !d.acl.includes(role)).length;
    const recall = idealTopK.length > 0
      ? returned.filter(d => idealTopK.some(g => g.id === d.id)).length / idealTopK.length
      : 1;

    // SQL RLS + small-count suppression (caller is tenant_a)
    const visibleSql = rlsEnabled ? rlsRows.filter(r => r.tenant === 'tenant_a') : rlsRows;
    const crossTenantLeaks = visibleSql.filter(r => r.tenant !== 'tenant_a').length;

    const teams = ['Platform', 'Enterprise', 'Billing', 'Security-Ops'];
    const teamCounts = teams.map(tm => {
      const rawCount = visibleSql.filter(r => r.team === tm).length;
      const suppressed = suppressSmall && rawCount > 0 && rawCount < minCell;
      return {
        team: tm,
        rawCount,
        suppressed,
        display: suppressed ? '< ' + minCell + ' (suppressed)' : String(rawCount)
      };
    });

    return {
      role,
      ragMode,
      k,
      minCell,
      corpusScored: sorted,
      returned,
      leaks,
      recall,
      idealCount: idealTopK.length,
      rlsEnabled,
      suppressSmall,
      visibleSqlCount: visibleSql.length,
      crossTenantLeaks,
      teamCounts
    };
  }

  /* ==================== CH7: HYBRID QUESTIONS ==================== */
  function fmtValUnit(val, unit) {
    return unit === '%' ? val + '%' : val + ' ' + unit;
  }

  const HYBRID_SCENARIOS = [
    {
      id: 'sla_breach',
      label: 'SLA compliance check',
      question: 'Did EMEA Enterprise breach our first-response SLA in Q4?',
      docChunk: {
        id: 'DOC-04 §3.1',
        title: 'Enterprise Support SLA Policy',
        excerpt: 'Enterprise tier tickets in all regions guarantee a first-response p95 of <= 4.0 hours.',
        thresholdVal: 4.0,
        thresholdDisplay: '4.0',
        unit: 'hours'
      },
      metricCall: {
        tool: 'run_metric("first_response_p95", region="EMEA", tier="enterprise", quarter="Q4")',
        sourceId: 'METRIC:first_response_p95',
        value: 4.8,
        valueDisplay: '4.8',
        unit: 'hours',
        shortUnit: 'hours',
        sampleSize: 142
      },
      check: (m, t) => ({
        breached: m > t,
        diff: Number((m - t).toFixed(1)),
        relation: m > t ? '>' : '<=',
        compareText: m.toFixed(1) + ' hours ' + (m > t ? '>' : '<=') + ' ' + t.toFixed(1) + ' hours (verified)'
      }),
      mergedAnswer: 'Yes: EMEA Enterprise Q4 p95 first response was 4.8 hours [METRIC:first_response_p95], breaching the 4.0-hour Enterprise SLA [DOC-04 §3.1] by +0.8 hours.'
    },
    {
      id: 'discount_audit',
      label: 'Discount policy audit',
      question: 'How many Q4 EMEA orders exceeded the self-serve discount cap?',
      docChunk: {
        id: 'DOC-05 §2.4',
        title: 'Sales Discount Guardrails',
        excerpt: 'Account reps may grant up to 15% discount without VP Finance approval.',
        thresholdVal: 15,
        thresholdDisplay: '15',
        unit: '%'
      },
      metricCall: {
        tool: 'query_orders(region="EMEA", quarter="Q4", discount_gt_pct=15, limit=50)',
        sourceId: 'QUERY:orders_q4_emea',
        value: 4,
        valueDisplay: '4',
        unit: 'orders (max 22%)',
        shortUnit: 'orders',
        sampleSize: 4
      },
      check: (m) => ({
        breached: m > 0,
        diff: m,
        relation: m > 0 ? '> 0' : '= 0',
        compareText: m + ' ' + (m === 1 ? 'order' : 'orders') + ' ' + (m > 0 ? '> 0' : '= 0') + ' above 15% cap (verified)'
      }),
      mergedAnswer: '4 Q4 EMEA orders exceeded the 15% self-serve discount cap [DOC-05 §2.4], reaching up to 22% [QUERY:orders_q4_emea].'
    },
    {
      id: 'refund_cost',
      label: 'Service credit check',
      question: 'Do Q4 uptime metrics trigger service credits under the 2026 guarantee?',
      docChunk: {
        id: 'DOC-08 §4.2',
        title: '2026 Service Credit Guarantee',
        excerpt: 'Service credits trigger automatically when monthly availability drops below 99.90%.',
        thresholdVal: 99.90,
        thresholdDisplay: '99.90',
        unit: '%'
      },
      metricCall: {
        tool: 'run_metric("monthly_availability_pct", quarter="Q4")',
        sourceId: 'METRIC:monthly_availability_pct',
        value: 99.94,
        valueDisplay: '99.94',
        unit: '%',
        shortUnit: '%',
        sampleSize: 43200
      },
      check: (m, t) => ({
        breached: m < t,
        diff: Number((m - t).toFixed(2)),
        relation: m >= t ? '>=' : '<',
        compareText: m.toFixed(2) + '% ' + (m >= t ? '>=' : '<') + ' ' + t.toFixed(2) + '% (verified)'
      }),
      mergedAnswer: 'No: Q4 availability was 99.94% [METRIC:monthly_availability_pct], which stays +0.04 points above the 99.90% guarantee threshold [DOC-08 §4.2].'
    }
  ];

  function runHybridPlan(scenarioId, strategy) {
    const sc = HYBRID_SCENARIOS.find(s => s.id === scenarioId) || HYBRID_SCENARIOS[0];
    const cmp = sc.check(sc.metricCall.value, sc.docChunk.thresholdVal);
    const threshText = fmtValUnit(sc.docChunk.thresholdDisplay, sc.docChunk.unit);
    const liveText = fmtValUnit(sc.metricCall.valueDisplay, sc.metricCall.unit);
    const svgMetricText = fmtValUnit(sc.metricCall.valueDisplay, sc.metricCall.shortUnit);

    if (strategy === 'rag_only') {
      return {
        scenario: sc,
        strategy,
        status: 'incomplete',
        svgMetricText,
        steps: [
          { name: 'search_docs(acl_filter)', state: 'ok', detail: 'Returned ' + sc.docChunk.id + ' (threshold: ' + threshText + ')' },
          { name: 'Live numeric query', state: 'missing', detail: 'Skipped — RAG has no live warehouse access' },
          { name: 'Deterministic check', state: 'missing', detail: 'Cannot compare without live metric' }
        ],
        citations: [sc.docChunk.id],
        answer: 'Policy says threshold is ' + threshText + ' [' + sc.docChunk.id + '], but live Q4 numbers are unavailable without a query tool.'
      };
    }

    if (strategy === 'query_only') {
      return {
        scenario: sc,
        strategy,
        status: 'incomplete',
        svgMetricText,
        steps: [
          { name: 'Document retrieval', state: 'missing', detail: 'Skipped — query tool cannot read PDF/policy prose' },
          { name: sc.metricCall.tool, state: 'ok', detail: 'Returned ' + liveText },
          { name: 'Deterministic check', state: 'missing', detail: 'Threshold unknown — model risks guessing the policy rule' }
        ],
        citations: [sc.metricCall.sourceId],
        answer: 'Measured value is ' + liveText + ' [' + sc.metricCall.sourceId + '], but compliance cannot be judged without retrieving the policy threshold.'
      };
    }

    return {
      scenario: sc,
      strategy,
      status: 'verified',
      svgMetricText,
      cmp,
      steps: [
        { name: 'search_docs(acl_filter)', state: 'ok', detail: sc.docChunk.id + ': threshold = ' + threshText },
        { name: sc.metricCall.tool, state: 'ok', detail: sc.metricCall.sourceId + ': live = ' + liveText },
        { name: 'Compare in code', state: 'ok', detail: cmp.compareText }
      ],
      citations: [sc.docChunk.id, sc.metricCall.sourceId],
      answer: sc.mergedAnswer
    };
  }

  const api = {
    rng,
    APPROACHES,
    QUESTION_TYPES,
    approachFit,
    CHOOSER_QUESTIONS,
    CHOOSER_RULES,
    chooseDataAccess,
    makeSqlDataset,
    runSqlLab,
    makeSemanticDataset,
    runSemanticLab,
    ALLOWED_TABLES,
    ALLOWED_REGIONS,
    MAX_ROW_CAP,
    MOCK_TABLE_ROWS,
    TOOL_CALL_PRESETS,
    validateToolCall,
    makeAclCorpus,
    makeRlsDataset,
    runAccessLab,
    HYBRID_SCENARIOS,
    runHybridPlan
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DataAccessEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
