/* Deep-dive script for context-and-checkpointing/index.html */
(() => {
  'use strict';

  const { q, metrics, arrow, flow, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== SECTION 01: CONTEXT BUDGETS & TECHNIQUES ==================== */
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

  /* ==================== SECTION 02: CHECKPOINTING (6 TYPES) ==================== */
  function drawCkptStoreFlow() {
    flow('#ckptstore-svg', [
      { t: 'Agent state', sub: 'messages · handles', k: 'plain' },
      { t: 'Serializer', sub: 'delta or full', k: 'plain' },
      { t: 'Encrypt', sub: 'per-tenant key', k: 'gate' },
      { t: 'Hot store', sub: 'in-memory / Redis', k: 'accent' },
      { t: 'Durable store', sub: 'Postgres', k: 'plain' },
      { t: 'Audit store', sub: 'object, immutable', k: 'good' }
    ], { note: 'Same entitlements and retention as the data the checkpoint contains' });
  }
  drawCkptStoreFlow();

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

      if (idx > 0) arrow(svg, [[x - gap + 2, y + bh / 2], [x - 2, y + bh / 2]], 'stroke:var(--muted);stroke-width:1.5');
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

  window.addEventListener('learn:theme', () => {
    renderCtxLab();
    drawCkptStoreFlow();
    renderCkpt();
  });

  SD.finish();
})();
