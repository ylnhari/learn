(function () {
  'use strict';

  const cssVar = (name, fb) =>
    (getComputedStyle(document.documentElement).getPropertyValue(name) || fb).trim() || fb;

  const pal = () => ({
    bg: cssVar('--bg', '#f6f5f9'),
    surface: cssVar('--surface', '#ffffff'),
    surface2: cssVar('--surface-2', '#efedf5'),
    ink: cssVar('--ink', '#1c1a2b'),
    muted: cssVar('--muted', '#585470'),
    line: cssVar('--line', '#e2dfeb'),
    accent: cssVar('--accent', '#6a4fd0'),
    indigo: cssVar('--sim-indigo', '#6a4fd0'),
    ok: cssVar('--sim-ok', '#0b6b52'),
    warn: cssVar('--sim-warn', '#9a4204'),
    bad: cssVar('--sim-bad', '#be123c'),
    cyan: cssVar('--sim-cyan', '#0369a1'),
    idle: cssVar('--sim-idle', '#d9d6e3')
  });

  /* ==================== CH1: STATELESS VS CHECKPOINTED ==================== */
  (function initCh1() {
    const stage = document.getElementById('ch1-stage');
    const stats = document.getElementById('ch1-stats');
    const formula = document.getElementById('ch1-formula');
    const btnEph = document.getElementById('ch1-btn-ephemeral');
    const btnDur = document.getElementById('ch1-btn-durable');
    const resetBtn = document.getElementById('ch1-reset');
    let mode = 'ephemeral';

    function render() {
      btnEph.setAttribute('aria-pressed', String(mode === 'ephemeral'));
      btnDur.setAttribute('aria-pressed', String(mode === 'durable'));

      if (mode === 'ephemeral') {
        stage.innerHTML =
          '<div class="two-col">' +
            '<div class="pane">' +
              '<div class="pane-head"><span>Process RAM (Before Crash)</span><span class="st-chip st-CRASH">WIPED ON RESTART</span></div>' +
              '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55">' +
                '<li>Step 1: <code>lookup_order("ord-4819")</code> → in RAM</li>' +
                '<li>Step 2: <code>check_inventory("SENSOR-PRO-V2")</code> → in RAM</li>' +
                '<li>Step 3: <code>dispatch_replacement</code> → <strong>HTTP 200 OK</strong></li>' +
                '<li><strong>OOM / Pod Restart</strong> → RAM vanishes before reply</li>' +
              '</ul>' +
            '</div>' +
            '<div class="pane">' +
              '<div class="pane-head"><span>What Happens Next</span><span class="st-chip st-CRASH">AMNESIA + DUPE RISK</span></div>' +
              '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55">' +
                '<li><strong>Conversation state:</strong> Lost (user sees timeout / blank)</li>' +
                '<li><strong>Client auto-retries prompt:</strong> Starts from Step 1 again</li>' +
                '<li><strong>Warehouse API:</strong> Ships a <strong>2nd replacement</strong>!</li>' +
              '</ul>' +
            '</div>' +
          '</div>';
        stats.innerHTML =
          '<div class="stat bad"><b>0 / 3</b><span>Steps Preserved on Restart</span></div>' +
          '<div class="stat bad"><b>2x</b><span>Side-Effect Shipments</span></div>' +
          '<div class="stat warn"><b>100%</b><span>Wasted Recompute</span></div>' +
          '<div class="stat"><b>RAM Only</b><span>Persistence Scope</span></div>';
        formula.innerHTML =
          '<b>Recovery outcome:</b> saved_steps = <b>0</b> · re_executed_writes = <b>2</b> (blind client retry re-runs non-idempotent write).';
      } else {
        stage.innerHTML =
          '<div class="two-col">' +
            '<div class="pane">' +
              '<div class="pane-head"><span>Durable Store (thread_id: ord-4819)</span><span class="st-chip st-SAVED">CHECKPOINTED</span></div>' +
              '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55">' +
                '<li><code>ckpt_01</code>: <code>lookup_order</code> result saved</li>' +
                '<li><code>ckpt_02</code>: <code>check_inventory</code> result saved</li>' +
                '<li><code>ckpt_03</code>: <code>dispatch_replacement</code> + <code>idem_key</code></li>' +
                '<li><strong>OOM / Pod Restart</strong> → New worker loads <code>ckpt_03</code></li>' +
              '</ul>' +
            '</div>' +
            '<div class="pane">' +
              '<div class="pane-head"><span>What Happens Next</span><span class="st-chip st-REPLAY">EXACTLY-ONCE EFFECT</span></div>' +
              '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55">' +
                '<li><strong>Steps 1–2:</strong> Skipped (hydrated from checkpoint)</li>' +
                '<li><strong>Step 3 write:</strong> Deduped via <code>idem_key</code> (0 extra ships)</li>' +
                '<li><strong>Step 4 reply:</strong> Resumes cleanly &amp; delivers tracking ID</li>' +
              '</ul>' +
            '</div>' +
          '</div>';
        stats.innerHTML =
          '<div class="stat ok"><b>3 / 3</b><span>Steps Preserved on Restart</span></div>' +
          '<div class="stat ok"><b>1x</b><span>Side-Effect Shipments</span></div>' +
          '<div class="stat ok"><b>0%</b><span>Wasted Recompute</span></div>' +
          '<div class="stat cyan"><b>Postgres + Key</b><span>Persistence Scope</span></div>';
        formula.innerHTML =
          '<b>Recovery outcome:</b> saved_steps = <b>3</b> · re_executed_writes = <b>0</b> (new pod resumes from <code>ckpt_03</code> and honors idempotency key).';
      }
    }

    btnEph.addEventListener('click', () => { mode = 'ephemeral'; render(); });
    btnDur.addEventListener('click', () => { mode = 'durable'; render(); });
    resetBtn.addEventListener('click', () => { mode = 'ephemeral'; render(); });
    render();
  })();

  /* ==================== CH2: THE 8 CHECKPOINT TYPES ==================== */
  (function initCh2() {
    const cardsEl = document.getElementById('ch2-cards');
    const titleEl = document.getElementById('ch2-sel-title');
    const badgeEl = document.getElementById('ch2-sel-badge');
    const kvEl = document.getElementById('ch2-kv');
    const jsonEl = document.getElementById('ch2-json');
    const tbodyEl = document.getElementById('ch2-tbody');
    const resetBtn = document.getElementById('ch2-reset');

    const TYPES = [
      {
        id: 'turn',
        num: '01',
        name: 'Turn-Level',
        badge: 'PER TURN',
        chipCls: 'st-SAVED',
        scope: 'User ↔ Assistant',
        saved: 'Full messages[] list, system/prompt version, final assistant answer, and usage counters.',
        when: 'Once at the end of a completed user→assistant turn (not during intermediate tool loops).',
        granularity: 'Coarse (1 write per user turn)',
        resume: 'Loads completed turns on the next user message; an in-flight crash loses the entire active turn.',
        cost: 'Lowest write volume (~1 DB write/turn); payload grows with conversation length.',
        protects: 'Multi-turn continuity across user idle gaps or server restarts between turns.',
        shortProtect: 'Between-turn chat continuity',
        json: {
          type: 'turn_checkpoint',
          thread_id: 'ord-4819',
          turn_index: 3,
          messages_count: 8,
          last_role: 'assistant',
          summary: 'Checked order; awaiting next user prompt'
        }
      },
      {
        id: 'thread',
        num: '02',
        name: 'Conversation / Thread',
        badge: 'THREAD_ID',
        chipCls: 'st-SAVED',
        scope: 'Cross-Session',
        saved: 'Thread metadata, user/tenant ACL binding, active slot/memory state, and pointer to head checkpoint.',
        when: 'On thread creation, head pointer advance, or explicit session handoff.',
        granularity: 'Session-wide namespace (thread_id)',
        resume: 'Any stateless worker routes an incoming thread_id to its latest persisted state across days or devices.',
        cost: 'Very low write overhead; requires retention/TTL policy and tenant isolation.',
        protects: 'Cross-session continuity and horizontal worker routing without sticky sessions.',
        shortProtect: 'Multi-day session continuity',
        json: {
          type: 'thread_head',
          thread_id: 'ord-4819',
          tenant_id: 'atlas-ops',
          head_checkpoint_id: 'ckpt_04',
          ttl_expires_at: '2027-03-18T00:00:00Z'
        }
      },
      {
        id: 'superstep',
        num: '03',
        name: 'Step / Graph-Node (Superstep)',
        badge: 'SUPERSTEP',
        chipCls: 'st-REPLAY',
        scope: 'Graph Cycle',
        saved: 'All state channels, channel version map, completed node outputs, and next[] frontier nodes.',
        when: 'At every Pregel/LangGraph superstep barrier after parallel nodes finish updating channels.',
        granularity: 'Medium-fine (1 write per reasoning or tool step)',
        resume: 'Skips all completed supersteps and re-enters at the exact next[] node(s) in the graph.',
        cost: 'Medium (N writes per turn); benefits from channel deltas to avoid O(S²) payload bloat.',
        protects: 'Mid-turn worker crashes and LLM 429/500 timeouts during multi-hop reasoning.',
        shortProtect: 'Mid-turn crash recovery',
        json: {
          type: 'superstep_checkpoint',
          thread_id: 'ord-4819',
          superstep: 2,
          checkpoint_id: 'ckpt_02',
          channel_versions: { messages: 4, inventory_ok: 2 },
          next: ['hitl_approval_gate']
        }
      },
      {
        id: 'tool',
        num: '04',
        name: 'Tool-Call (Idempotency)',
        badge: 'SIDE EFFECT',
        chipCls: 'st-REPLAY',
        scope: 'Per Tool Call',
        saved: 'tool_call_id, normalized arguments, deterministic idempotency_key, status, and recorded output.',
        when: 'Pre-intent journal before calling external API + post-result commit immediately on tool return.',
        granularity: 'Finest execution boundary (single tool invocation)',
        resume: 'If recorded output exists, injects cached result without re-running the API; if pre-intent only, retries with same idempotency_key.',
        cost: 'Higher write rate (1–2 writes per tool call), essential only when tools are slow, costly, or mutating.',
        protects: 'Double-charging, double-shipping, and duplicate webhooks on at-least-once retries.',
        shortProtect: 'Duplicate side-effect prevention',
        json: {
          type: 'tool_call_checkpoint',
          tool_call_id: 'call_91a4',
          tool: 'dispatch_replacement',
          idempotency_key: 'ord-4819:step4:dispatch_replacement',
          status: 'COMMITTED',
          result_hash: 'sha256:88f1...c02e'
        }
      },
      {
        id: 'hitl',
        num: '05',
        name: 'HITL Interrupt',
        badge: 'PAUSE / EDIT',
        chipCls: 'st-PAUSE',
        scope: 'Human Gate',
        saved: 'Frozen graph state, pending action arguments, UI review schema, and allowed resume transitions.',
        when: 'Immediately when the runtime hits interrupt() or a policy approval gate.',
        granularity: 'Approval boundary (before mutating writes)',
        resume: 'Stays idle in DB for minutes/days; resumes with Command(resume=...) carrying approver ID and any edited args.',
        cost: '1 write on pause + 1 write on resume; zero GPU/RAM held while waiting.',
        protects: 'Unapproved writes and lost human-review queues across pod restarts or deploys.',
        shortProtect: 'Safe long waits & arg edits',
        json: {
          type: 'hitl_interrupt',
          thread_id: 'ord-4819',
          checkpoint_id: 'ckpt_03_paused',
          status: 'WAITING_HUMAN',
          pending_tool: 'dispatch_replacement',
          editable_fields: ['shipping', 'qty']
        }
      },
      {
        id: 'durable',
        num: '06',
        name: 'Long-Running Durable Task',
        badge: 'DURABLE EXEC',
        chipCls: 'st-REPLAY',
        scope: 'Hours / Days',
        saved: 'Append-only workflow event history (activities, timers, signals) plus optional periodic snapshots.',
        when: 'Every workflow command, timer firing, external webhook signal, and activity completion.',
        granularity: 'Event-sourced workflow timeline',
        resume: 'New worker replays deterministic workflow code from history, substituting recorded activity results without re-calling APIs.',
        cost: 'Append-only log IOPS; requires deterministic workflow code and periodic snapshots/Continue-As-New.',
        protects: 'Multi-hour/day workflows surviving rolling deploys, zone outages, and backoff timers.',
        shortProtect: 'Multi-day orchestration & timers',
        json: {
          type: 'durable_event_history',
          workflow_id: 'wf-ord-4819',
          events: [
            { id: 1, type: 'WorkflowStarted' },
            { id: 2, type: 'ActivityCompleted', name: 'check_inventory' },
            { id: 3, type: 'TimerFired', duration: '14h' }
          ]
        }
      },
      {
        id: 'audit',
        num: '07',
        name: 'Immutable Audit Snapshot',
        badge: 'WORM AUDIT',
        chipCls: 'st-SAVED',
        scope: 'Compliance',
        saved: 'Canonical prompt, model ID, tool schema digest, caller/tenant ACLs, tool evidence hashes, and parent SHA-256.',
        when: 'At decision/write milestones or turn completion into write-once (WORM) / append-only audit storage.',
        granularity: 'Milestone / compliance boundary',
        resume: 'Read-only deterministic replay for regulators or QA using frozen observations—never fires live tools.',
        cost: 'Moderate-high storage (long retention); PII separated via crypto-shredding.',
        protects: 'Silent tampering, unexplainable agent decisions, and compliance audit gaps.',
        shortProtect: 'Tamper-evident provenance',
        json: {
          type: 'audit_snapshot',
          checkpoint_id: 'ckpt_04_audit',
          caller_id: 'usr_ops_29',
          model: 'planner-v4.2',
          prompt_sha256: 'sha256:1b4d...9f01',
          immutable: true
        }
      },
      {
        id: 'branch',
        num: '08',
        name: 'Sub-Agent / Branch Fork',
        badge: 'FORK / TIME-TRAVEL',
        chipCls: 'st-FORK',
        scope: 'Branch DAG',
        saved: 'parent_checkpoint_id pointer, branch_id, patched state/prompt delta, and isolated sub-agent state.',
        when: 'When spawning an isolated sub-agent task or forking from a historical checkpoint for counterfactual replay.',
        granularity: 'DAG branch node (copy-on-write parent link)',
        resume: 'Explores alternative branch from parent_checkpoint_id without mutating or invalidating the original trunk.',
        cost: 'Low incremental cost via parent links; avoids duplicating shared prefix state.',
        protects: 'Speculative exploration, sub-agent context pollution, and destructive postmortem edits.',
        shortProtect: 'Safe counterfactuals & sub-agents',
        json: {
          type: 'branch_checkpoint',
          thread_id: 'ord-4819',
          branch_id: 'branch_out_of_stock',
          parent_checkpoint_id: 'ckpt_02',
          state_override: { inventory_ok: false }
        }
      }
    ];

    let selectedId = 'turn';

    function render() {
      const active = TYPES.find(t => t.id === selectedId) || TYPES[0];

      cardsEl.innerHTML = TYPES.map(t =>
        '<button type="button" class="ckpt-card" data-tid="' + t.id + '" aria-pressed="' + (t.id === active.id) + '">' +
          '<div class="ckpt-card-top">' +
            '<span class="ckpt-card-num">' + t.num + ' · ' + t.scope + '</span>' +
            '<span class="st-chip ' + t.chipCls + '">' + t.badge + '</span>' +
          '</div>' +
          '<div class="ckpt-card-name">' + t.name + '</div>' +
          '<div class="ckpt-card-protect">Protects: ' + t.shortProtect + '</div>' +
        '</button>'
      ).join('');

      cardsEl.querySelectorAll('[data-tid]').forEach(btn => {
        btn.addEventListener('click', () => {
          selectedId = btn.dataset.tid;
          render();
        });
      });

      titleEl.textContent = active.num + ' · ' + active.name;
      badgeEl.textContent = active.badge;
      badgeEl.className = 'st-chip ' + active.chipCls;

      kvEl.innerHTML =
        '<div class="kv-row"><b>What Is Saved</b><span>' + active.saved + '</span></div>' +
        '<div class="kv-row"><b>When Written</b><span>' + active.when + '</span></div>' +
        '<div class="kv-row"><b>Granularity</b><span>' + active.granularity + '</span></div>' +
        '<div class="kv-row"><b>Resume Semantics</b><span>' + active.resume + '</span></div>' +
        '<div class="kv-row"><b>Storage / Latency Cost</b><span>' + active.cost + '</span></div>' +
        '<div class="kv-row"><b>Failure Protected</b><span>' + active.protects + '</span></div>';

      jsonEl.textContent = JSON.stringify(active.json, null, 2);

      tbodyEl.innerHTML = TYPES.map(t =>
        '<tr class="click-row' + (t.id === active.id ? ' sel-row' : '') + '" data-row-tid="' + t.id + '" tabindex="0">' +
          '<td><strong>' + t.num + ' · ' + t.name + '</strong></td>' +
          '<td>' + t.when + '</td>' +
          '<td>' + t.granularity + '</td>' +
          '<td>' + t.resume + '</td>' +
          '<td>' + t.cost + '</td>' +
          '<td>' + t.shortProtect + '</td>' +
        '</tr>'
      ).join('');

      tbodyEl.querySelectorAll('[data-row-tid]').forEach(tr => {
        const pick = (restoreFocus) => {
          selectedId = tr.dataset.rowTid;
          render();
          if (restoreFocus) {
            const next = tbodyEl.querySelector('[data-row-tid="' + selectedId + '"]');
            if (next) next.focus();
          }
        };
        tr.addEventListener('click', () => pick(false));
        tr.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(true); }
        });
      });
    }

    resetBtn.addEventListener('click', () => { selectedId = 'turn'; render(); });
    render();
  })();

  /* ==================== SIM 1: CRASH RECOVERY & DOUBLE-SEND TIMELINE ==================== */
  (function initSim1() {
    const granEl = document.getElementById('sim1-gran');
    const crashEl = document.getElementById('sim1-crash');
    const granLbl = document.getElementById('sim1-gran-lbl');
    const crashLbl = document.getElementById('sim1-crash-lbl');
    const idemOffBtn = document.getElementById('sim1-idem-off');
    const idemOnBtn = document.getElementById('sim1-idem-on');
    const presets = document.querySelectorAll('#sim1-presets .chip');
    const resetBtn = document.getElementById('sim1-reset');
    const svg = document.getElementById('sim1-svg');
    const stepsEl = document.getElementById('sim1-steps');
    const jsonEl = document.getElementById('sim1-json');
    const outcomeChip = document.getElementById('sim1-outcome-chip');
    const statsEl = document.getElementById('sim1-stats');
    const formulaEl = document.getElementById('sim1-formula');
    const calloutEl = document.getElementById('sim1-callout');

    const RUN_STEPS = [
      { id: 1, key: 'msg', label: '1. User Msg', short: 'S1 Msg', kind: 'state', tokens: 900, sideEffect: false },
      { id: 2, key: 'read', label: '2. Read Order', short: 'S2 Read', kind: 'read', tokens: 1350, sideEffect: false },
      { id: 3, key: 'plan', label: '3. Plan Action', short: 'S3 Plan', kind: 'llm', tokens: 1650, sideEffect: false },
      { id: 4, key: 'write', label: '4. Dispatch Ship', short: 'S4 Write!', kind: 'write', tokens: 1850, sideEffect: true },
      { id: 5, key: 'notify', label: '5. Notify User', short: 'S5 Notify', kind: 'notify', tokens: 2050, sideEffect: true },
      { id: 6, key: 'done', label: '6. End Turn', short: 'S6 Done', kind: 'turn', tokens: 2200, sideEffect: false }
    ];

    const CRASH_INDEX = { step2: 2, step3: 3, step4_mid: 4, step5: 5 };
    const GRAN_LABELS = {
      none: 'None (RAM Only)',
      turn: 'Turn-Level (End of Turn)',
      step: 'Step / Superstep Barrier',
      tool: 'Tool-Call + Result Journal'
    };
    const CRASH_LABELS = {
      step2: 'After Step 2 (Read Order)',
      step3: 'After Step 3 (Plan)',
      step4_mid: 'Step 4 Mid-Write (Pre-Ack)',
      step5: 'After Step 5 (Notify)'
    };

    let idemEnabled = false;
    let selectedStep = 4;

    // Single source of truth for whether a checkpoint commits after step `st`
    function hasCkptAfter(gran, st) {
      if (gran === 'none') return false;
      if (gran === 'turn') return st.id === 6;
      if (gran === 'step') return st.id <= 6;
      if (gran === 'tool') {
        return st.kind === 'read' || st.kind === 'write' || st.kind === 'notify' || st.id === 6;
      }
      return false;
    }

    function computeModel() {
      const gran = granEl.value;
      const crash = crashEl.value;
      const crashAt = CRASH_INDEX[crash];

      // Determine last committed checkpoint strictly before crash point.
      // 'step4_mid' means Step 4 external API succeeded, but worker died BEFORE Step 4 checkpoint committed.
      const maxEligibleStep = crash === 'step4_mid' ? 3 : crashAt;
      let lastCkptStep = 0;
      for (const st of RUN_STEPS) {
        if (st.id <= maxEligibleStep && hasCkptAfter(gran, st)) {
          lastCkptStep = st.id;
        }
      }

      let lostSteps = 0;
      let reExecuted = 0;
      let shipCount = 0;
      let wastedTokens = 0;

      const stepResults = RUN_STEPS.map(st => {
        const ranBeforeCrash = st.id <= crashAt;
        const savedInCkpt = st.id <= lastCkptStep;
        let recovery = 'PENDING';
        let execCount = ranBeforeCrash ? 1 : 0;
        let note = '';

        if (!ranBeforeCrash) {
          recovery = 'FRESH';
          execCount = 1;
          note = 'Runs once after recovery.';
        } else if (savedInCkpt) {
          recovery = 'SKIPPED';
          execCount = 1;
          note = 'Loaded from checkpoint (0 re-execution).';
        } else if (st.id === 4 && crash === 'step4_mid') {
          if (idemEnabled) {
            recovery = 'DEDUPED';
            execCount = 1;
            note = 'Worker retries call with same idempotency_key; warehouse returns original tracking ID (1x shipment).';
          } else {
            recovery = 'DUPLICATED';
            execCount = 2;
            lostSteps += 1;
            reExecuted += 1;
            wastedTokens += st.tokens;
            note = 'HAZARD: API succeeded before crash, ckpt missing, naive retry ships a 2nd replacement!';
          }
        } else {
          // Ran before crash, not saved in checkpoint -> must re-execute
          lostSteps += 1;
          reExecuted += 1;
          wastedTokens += st.tokens;
          if (st.sideEffect && !idemEnabled) {
            recovery = 'DUPLICATED';
            execCount = 2;
            note = 'HAZARD: Side-effect re-executed without idempotency key (2x effect)!';
          } else if (st.sideEffect && idemEnabled) {
            recovery = 'DEDUPED';
            execCount = 1;
            note = 'Re-invoked on replay, but idempotency_key blocked duplicate external mutation.';
          } else {
            recovery = 'REPLAYED';
            execCount = 2;
            note = 'Read/LLM step lost on crash and recomputed after restart.';
          }
        }

        if (st.id === 4) {
          shipCount = execCount;
        }

        return {
          ...st,
          ranBeforeCrash,
          savedInCkpt,
          recovery,
          execCount,
          note
        };
      });

      const hasDupe = stepResults.some(s => s.recovery === 'DUPLICATED');
      return { gran, crash, crashAt, lastCkptStep, lostSteps, reExecuted, shipCount, wastedTokens, hasDupe, stepResults };
    }

    function render() {
      const m = computeModel();
      granLbl.textContent = GRAN_LABELS[m.gran];
      crashLbl.textContent = CRASH_LABELS[m.crash];
      idemOffBtn.setAttribute('aria-pressed', String(!idemEnabled));
      idemOnBtn.setAttribute('aria-pressed', String(idemEnabled));

      presets.forEach(b => {
        const p = b.dataset.p;
        const on =
          (p === 'none' && m.gran === 'none' && m.crash === 'step5' && !idemEnabled) ||
          (p === 'turn' && m.gran === 'turn' && m.crash === 'step5' && !idemEnabled) ||
          (p === 'midwrite_hazard' && m.gran === 'step' && m.crash === 'step4_mid' && !idemEnabled) ||
          (p === 'idempotent' && m.gran === 'tool' && m.crash === 'step4_mid' && idemEnabled);
        b.setAttribute('aria-pressed', String(on));
      });

      // Draw SVG timeline
      const c = pal();
      let out = '';
      // Top status header inside SVG
      if (m.hasDupe) {
        out += '<text x="14" y="22" font-size="14" font-weight="700" fill="' + c.bad + '">HAZARD: ' + m.shipCount + 'x dispatch_replacement (double-send!)</text>';
      } else {
        out += '<text x="14" y="22" font-size="14" font-weight="700" fill="' + c.ok + '">SAFE: ' + m.shipCount + 'x shipment · ' + m.lostSteps + ' lost step(s)</text>';
      }

      const startX = 14, gap = 8, boxW = 79, boxY = 54, boxH = 88;
      m.stepResults.forEach((sr, idx) => {
        const x = startX + idx * (boxW + gap);
        let stroke = c.line;
        let fill = c.surface2;
        let tag = sr.recovery;
        let tagCol = c.muted;

        if (sr.recovery === 'SKIPPED') {
          stroke = c.ok; fill = c.surface; tag = 'CKPT SKIP'; tagCol = c.ok;
        } else if (sr.recovery === 'DEDUPED') {
          stroke = c.cyan; fill = c.surface; tag = 'KEY DEDUP'; tagCol = c.cyan;
        } else if (sr.recovery === 'DUPLICATED') {
          stroke = c.bad; fill = c.surface; tag = '2x DUPE!'; tagCol = c.bad;
        } else if (sr.recovery === 'REPLAYED') {
          stroke = c.warn; fill = c.surface; tag = 'RE-RUN'; tagCol = c.warn;
        } else {
          stroke = c.indigo; fill = c.surface2; tag = 'RESUME'; tagCol = c.indigo;
        }

        const isSel = sr.id === selectedStep;
        out += '<g class="focus-node" tabindex="0" role="button" data-sim1-step="' + sr.id + '" aria-label="' + sr.label + ' ' + tag + '">' +
          '<rect x="' + x + '" y="' + boxY + '" width="' + boxW + '" height="' + boxH + '" rx="9" fill="' + fill + '" stroke="' + (isSel ? c.accent : stroke) + '" stroke-width="' + (isSel ? 2.6 : 1.6) + '"/>' +
          '<text x="' + (x + boxW / 2) + '" y="' + (boxY + 24) + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + c.ink + '">' + sr.short + '</text>' +
          '<text x="' + (x + boxW / 2) + '" y="' + (boxY + 50) + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + tagCol + '">' + tag + '</text>' +
          '<text x="' + (x + boxW / 2) + '" y="' + (boxY + 76) + '" text-anchor="middle" font-size="13.5" fill="' + c.muted + '">' + sr.execCount + 'x run</text>' +
        '</g>';

        // Draw checkpoint marker between boxes where checkpoint commits (same predicate as computeModel)
        if (hasCkptAfter(m.gran, sr) && sr.id < 6) {
          const mx = x + boxW + gap / 2;
          const committed = sr.id <= m.lastCkptStep;
          out += '<line x1="' + mx + '" y1="46" x2="' + mx + '" y2="149" stroke="' + (committed ? c.ok : c.muted) + '" stroke-width="1.5" stroke-dasharray="3,2"/>';
          out += '<text x="' + mx + '" y="166" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + (committed ? c.ok : c.muted) + '">C</text>';
        }
      });

      // Crash indicator marker — never crosses box labels or checkpoint "C" glyphs
      const crashIdx = m.crashAt - 1;
      const crashX = m.crash === 'step4_mid'
        ? startX + crashIdx * (boxW + gap) + boxW / 2
        : startX + crashIdx * (boxW + gap) + boxW + gap / 2;
      if (m.crash === 'step4_mid') {
        // Split marker strictly above and below Step 4 box so no line crosses interior text
        const bx = startX + crashIdx * (boxW + gap);
        out += '<rect x="' + (bx - 2) + '" y="' + (boxY - 2) + '" width="' + (boxW + 4) + '" height="' + (boxH + 4) + '" rx="10" fill="none" stroke="' + c.bad + '" stroke-width="1.8" stroke-dasharray="5,3"/>';
        out += '<line x1="' + crashX.toFixed(1) + '" y1="33" x2="' + crashX.toFixed(1) + '" y2="' + (boxY - 3) + '" stroke="' + c.bad + '" stroke-width="2.2"/>';
        out += '<line x1="' + crashX.toFixed(1) + '" y1="' + (boxY + boxH + 3) + '" x2="' + crashX.toFixed(1) + '" y2="177" stroke="' + c.bad + '" stroke-width="2.2"/>';
        out += '<text x="' + crashX.toFixed(1) + '" y="196" text-anchor="middle" font-size="14" font-weight="700" fill="' + c.bad + '">CRASH (pre-ack)</text>';
      } else {
        // Crash between boxes: top tick above gap and bottom pointer below "C" label row
        out += '<line x1="' + crashX.toFixed(1) + '" y1="33" x2="' + crashX.toFixed(1) + '" y2="49" stroke="' + c.bad + '" stroke-width="2.4"/>';
        out += '<line x1="' + crashX.toFixed(1) + '" y1="172" x2="' + crashX.toFixed(1) + '" y2="180" stroke="' + c.bad + '" stroke-width="2.4"/>';
        out += '<text x="' + crashX.toFixed(1) + '" y="196" text-anchor="middle" font-size="14" font-weight="700" fill="' + c.bad + '">CRASH</text>';
      }

      // Legend at bottom (clear y=224)
      out += '<text x="14" y="224" font-size="13.5" fill="' + c.ok + '">C = Checkpoint</text>';
      out += '<text x="168" y="224" font-size="13.5" fill="' + c.cyan + '">■ Keyed Dedup</text>';
      out += '<text x="326" y="224" font-size="13.5" fill="' + c.bad + '">■ Double-Send</text>';

      svg.innerHTML = out;
      svg.querySelectorAll('[data-sim1-step]').forEach(el => {
        const pick = (restoreFocus) => {
          selectedStep = Number(el.dataset.sim1Step);
          render();
          if (restoreFocus) {
            const next = svg.querySelector('[data-sim1-step="' + selectedStep + '"]');
            if (next) next.focus();
          }
        };
        el.addEventListener('click', () => pick(false));
        el.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(true); }
        });
      });

      outcomeChip.textContent = m.hasDupe ? 'DOUBLE-SEND HAZARD' : 'SAFE RECOVERY';
      outcomeChip.className = 'st-chip ' + (m.hasDupe ? 'st-CRASH' : 'st-SAVED');

      stepsEl.innerHTML = m.stepResults.map(sr => {
        const chipCls =
          sr.recovery === 'SKIPPED' ? 'st-SAVED' :
          sr.recovery === 'DEDUPED' ? 'st-REPLAY' :
          sr.recovery === 'DUPLICATED' ? 'st-CRASH' :
          sr.recovery === 'REPLAYED' ? 'st-PAUSE' : 'st-IDLE';
        return '<button type="button" class="trace-row" data-step-row="' + sr.id + '" aria-current="' + (sr.id === selectedStep ? 'step' : 'false') + '">' +
          '<span class="st-chip ' + chipCls + '">' + sr.recovery + '</span>' +
          '<span>' + sr.label + '</span>' +
          '<span class="trace-meta">' + sr.execCount + 'x</span>' +
        '</button>';
      }).join('');

      stepsEl.querySelectorAll('[data-step-row]').forEach(b => {
        b.addEventListener('click', () => {
          selectedStep = Number(b.dataset.stepRow);
          render();
        });
      });

      const selObj = m.stepResults.find(s => s.id === selectedStep) || m.stepResults[3];
      jsonEl.textContent = JSON.stringify({
        step: selObj.label,
        checkpoint_granularity: m.gran,
        crash_point: m.crash,
        last_committed_ckpt_step: m.lastCkptStep,
        idempotency_key: selObj.sideEffect
          ? (idemEnabled ? 'ord-4819:step' + selObj.id + ':' + selObj.key : null)
          : 'n/a (read or llm)',
        recovery_action: selObj.recovery,
        total_executions: selObj.execCount,
        explanation: selObj.note
      }, null, 2);

      statsEl.innerHTML =
        '<div class="stat ' + (m.lostSteps === 0 ? 'ok' : 'warn') + '"><b>' + m.lostSteps + '</b><span>Lost / Re-run Steps</span></div>' +
        '<div class="stat ' + (m.shipCount > 1 ? 'bad' : 'ok') + '"><b>' + m.shipCount + 'x</b><span>Warehouse Shipments</span></div>' +
        '<div class="stat ' + (m.wastedTokens > 0 ? 'warn' : 'ok') + '"><b>' + m.wastedTokens.toLocaleString('en-US') + '</b><span>Wasted Recompute Tokens</span></div>' +
        '<div class="stat cyan"><b>Step ' + m.lastCkptStep + '</b><span>Resume Anchor</span></div>';

      formulaEl.innerHTML =
        '<b>Resume Anchor = Step ' + m.lastCkptStep + '</b> · ' +
        're_executed_steps = <b>' + m.reExecuted + '</b> · ' +
        'dispatch_replacement calls = <b>' + m.shipCount + 'x</b> ' +
        (idemEnabled ? '(deduped at downstream API via <code>idempotency_key</code>).' : '(no idempotency key: any uncheckpointed write replays!).');

      if (m.hasDupe) {
        calloutEl.innerHTML =
          '<strong>Failure Mode · At-Least-Once Write Duplication</strong>' +
          'Recovering from Step ' + m.lastCkptStep + ' without an idempotency key re-executes <code>dispatch_replacement</code> (' + m.shipCount + 'x shipments).' +
          '<span class="decision"><b>Engineering Decision</b> Pair step/tool checkpoints with a deterministic <code>idempotency_key = hash(thread_id, step_id, tool_name)</code> enforced by the write API.</span>';
      } else {
        calloutEl.innerHTML =
          '<strong>Protected · Zero Duplicate Side Effects</strong>' +
          'Every external write executed at most once (1x) because either its checkpoint already committed or the downstream API deduped the retry using <code>idempotency_key</code>.' +
          '<span class="decision"><b>Engineering Decision</b> Combine superstep/tool checkpoints for low recompute loss with idempotency keys for mid-write crashes.</span>';
      }
    }

    presets.forEach(b => b.addEventListener('click', () => {
      const p = b.dataset.p;
      if (p === 'none') { granEl.value = 'none'; crashEl.value = 'step5'; idemEnabled = false; selectedStep = 4; }
      else if (p === 'turn') { granEl.value = 'turn'; crashEl.value = 'step5'; idemEnabled = false; selectedStep = 4; }
      else if (p === 'midwrite_hazard') { granEl.value = 'step'; crashEl.value = 'step4_mid'; idemEnabled = false; selectedStep = 4; }
      else if (p === 'idempotent') { granEl.value = 'tool'; crashEl.value = 'step4_mid'; idemEnabled = true; selectedStep = 4; }
      render();
    }));

    granEl.addEventListener('change', render);
    crashEl.addEventListener('change', render);
    idemOffBtn.addEventListener('click', () => { idemEnabled = false; render(); });
    idemOnBtn.addEventListener('click', () => { idemEnabled = true; render(); });
    resetBtn.addEventListener('click', () => {
      granEl.value = 'step';
      crashEl.value = 'step4_mid';
      idemEnabled = false;
      selectedStep = 4;
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== SIM 2: HITL PAUSE / APPROVE / EDIT / RESUME ==================== */
  (function initSim2() {
    const svg = document.getElementById('sim2-svg');
    const statusChip = document.getElementById('sim2-status-chip');
    const bannerEl = document.getElementById('sim2-worker-banner');
    const pidBadge = document.getElementById('sim2-pid-badge');
    const shipEl = document.getElementById('sim2-shipping');
    const qtyEl = document.getElementById('sim2-qty');
    const noteEl = document.getElementById('sim2-note');
    const restartBtn = document.getElementById('sim2-restart');
    const approveBtn = document.getElementById('sim2-approve');
    const editBtn = document.getElementById('sim2-edit-resume');
    const rejectBtn = document.getElementById('sim2-reject');
    const resetBtn = document.getElementById('sim2-reset');
    const jsonEl = document.getElementById('sim2-json');
    const statsEl = document.getElementById('sim2-stats');

    const DEFAULT_NOTE = 'Verified damaged sensor photo; approved standard tier.';

    let state = {
      phase: 'PAUSED', // PAUSED | RESUMED_APPROVED | RESUMED_EDITED | REJECTED
      workerPid: 4102,
      restarts: 0,
      elapsedHours: 0,
      shipping: 'overnight',
      qty: '1',
      committedShipping: null,
      committedQty: null,
      committedNote: null
    };

    function render() {
      const c = pal();
      const isPaused = state.phase === 'PAUSED';
      const effShip = isPaused ? shipEl.value : state.committedShipping;
      const effQty = isPaused ? qtyEl.value : state.committedQty;
      const effNote = isPaused ? noteEl.value.trim() : state.committedNote;

      const boxW = 97, gap = 8, startX = 11, boxY = 66, boxH = 74;
      const nodes = [
        { x: startX + 0 * (boxW + gap), label: '1. Order', sub: 'ckpt_01', st: 'done' },
        { x: startX + 1 * (boxW + gap), label: '2. Stock', sub: 'ckpt_02', st: 'done' },
        { x: startX + 2 * (boxW + gap), label: '3. HITL', sub: 'ckpt_03', st: isPaused ? 'paused' : 'done' },
        { x: startX + 3 * (boxW + gap), label: '4. Ship', sub: state.phase === 'REJECTED' ? 'aborted' : 'ckpt_04', st: isPaused ? 'idle' : (state.phase === 'REJECTED' ? 'bad' : 'done') },
        { x: startX + 4 * (boxW + gap), label: '5. Reply', sub: state.phase === 'REJECTED' ? 'abstain' : 'ckpt_05', st: isPaused ? 'idle' : (state.phase === 'REJECTED' ? 'warn' : 'done') }
      ];

      let out = '';
      nodes.forEach((n, i) => {
        if (i < nodes.length - 1) {
          out += '<line x1="' + (n.x + boxW) + '" y1="' + (boxY + boxH / 2) + '" x2="' + nodes[i + 1].x + '" y2="' + (boxY + boxH / 2) + '" stroke="' + c.muted + '" stroke-width="1.8"/>';
        }
        const stroke =
          n.st === 'done' ? c.ok :
          n.st === 'paused' ? c.warn :
          n.st === 'bad' ? c.bad :
          n.st === 'warn' ? c.warn : c.line;
        const fill = n.st === 'idle' ? c.surface2 : c.surface;
        out += '<rect x="' + n.x + '" y="' + boxY + '" width="' + boxW + '" height="' + boxH + '" rx="9" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
        out += '<text x="' + (n.x + boxW / 2) + '" y="' + (boxY + 28) + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + c.ink + '">' + n.label + '</text>';
        out += '<text x="' + (n.x + boxW / 2) + '" y="' + (boxY + 54) + '" text-anchor="middle" font-size="13.5" font-weight="600" fill="' + stroke + '">' + n.sub + '</text>';
      });

      const hdrColor = isPaused ? c.warn : (state.phase === 'REJECTED' ? c.bad : c.ok);
      const statusLine1 = isPaused
        ? 'PAUSED · ckpt_03_paused · PID #' + state.workerPid + ' (' + state.elapsedHours + 'h)'
        : state.phase === 'REJECTED'
        ? 'ABORTED · dispatch_replacement blocked'
        : 'RESUMED · ckpt_03_paused · PID #' + state.workerPid;
      const statusLine2 = isPaused
        ? '0 RAM held · waiting for operator decision'
        : state.phase === 'REJECTED'
        ? 'PID #' + state.workerPid + ' · agent abstained cleanly'
        : 'shipped (' + effShip + ', qty ' + effQty + ') · args locked';

      out += '<text x="12" y="22" font-size="14" font-weight="700" fill="' + hdrColor + '">' + statusLine1 + '</text>';
      out += '<text x="12" y="48" font-size="13.5" fill="' + c.muted + '">' + statusLine2 + '</text>';
      out += '<text x="12" y="172" font-size="13.5" fill="' + c.muted + '">thread_id: "ord-4819" · parent: "ckpt_02"</text>';
      out += '<text x="12" y="200" font-size="13.5" fill="' + c.muted + '">next: ["dispatch_replacement"]</text>';
      svg.innerHTML = out;

      if (isPaused) {
        statusChip.textContent = 'INTERRUPTED';
        statusChip.className = 'st-chip st-PAUSE';
        bannerEl.innerHTML = 'Worker PID <code>#' + state.workerPid + '</code> paused at <code>ckpt_03_paused</code> (' + state.elapsedHours + 'h elapsed). Pending: <code>dispatch_replacement</code>.';
      } else if (state.phase === 'REJECTED') {
        statusChip.textContent = 'REJECTED → ABSTAIN';
        statusChip.className = 'st-chip st-CRASH';
        bannerEl.innerHTML = 'Operator rejected write on PID <code>#' + state.workerPid + '</code>. Write skipped; inputs locked and audit checkpoint <code>ckpt_04_rejected</code> written.';
      } else {
        statusChip.textContent = state.phase === 'RESUMED_EDITED' ? 'EDITED & RESUMED' : 'APPROVED & RESUMED';
        statusChip.className = 'st-chip st-SAVED';
        bannerEl.innerHTML = 'Resumed directly at <code>dispatch_replacement</code> on PID <code>#' + state.workerPid + '</code> without re-running Steps 1–2. Committed inputs are locked.';
      }

      pidBadge.textContent = 'PID #' + state.workerPid + ' · Restarts: ' + state.restarts;

      // Lock args and action buttons once resumed or rejected so executed history cannot mutate retroactively
      approveBtn.disabled = !isPaused;
      editBtn.disabled = !isPaused;
      rejectBtn.disabled = !isPaused;
      restartBtn.disabled = !isPaused;
      shipEl.disabled = !isPaused;
      qtyEl.disabled = !isPaused;
      noteEl.disabled = !isPaused;

      const envelope = {
        thread_id: 'ord-4819',
        checkpoint_id: isPaused ? 'ckpt_03_paused' : (state.phase === 'REJECTED' ? 'ckpt_04_rejected' : 'ckpt_04_resumed'),
        parent_checkpoint_id: isPaused ? 'ckpt_02' : 'ckpt_03_paused',
        worker_pid: state.workerPid,
        restarts_survived: state.restarts,
        status: state.phase,
        immutable_after_resume: !isPaused,
        pending_or_executed_call: {
          tool: 'dispatch_replacement',
          original_args: { sku: 'SENSOR-PRO-V2', shipping: 'overnight', qty: 1 },
          effective_args: state.phase === 'REJECTED' ? null : { sku: 'SENSOR-PRO-V2', shipping: effShip, qty: Number(effQty) }
        },
        human_resume_command: isPaused ? null : {
          actor_id: 'ops_lead_07',
          decision: state.phase,
          note: effNote || '(none)'
        }
      };
      jsonEl.textContent = JSON.stringify(envelope, null, 2);

      statsEl.innerHTML =
        '<div class="stat ' + (state.restarts > 0 ? 'ok' : 'indigo') + '"><b>' + state.restarts + '</b><span>Worker Restarts Survived</span></div>' +
        '<div class="stat warn"><b>' + state.elapsedHours + ' hrs</b><span>Human Wait Window</span></div>' +
        '<div class="stat ok"><b>0</b><span>Steps 1–2 Re-Executed</span></div>' +
        '<div class="stat cyan"><b>' + (state.phase === 'REJECTED' ? 'BLOCKED' : effShip + ' ×' + effQty) + '</b><span>Effective Action</span></div>';
    }

    restartBtn.addEventListener('click', () => {
      if (state.phase !== 'PAUSED') return;
      state.restarts += 1;
      state.workerPid += 137;
      state.elapsedHours += 14;
      render();
    });

    function commitPhase(nextPhase) {
      if (state.phase !== 'PAUSED') return;
      state.phase = nextPhase;
      state.committedShipping = shipEl.value;
      state.committedQty = qtyEl.value;
      state.committedNote = noteEl.value.trim();
      render();
    }

    approveBtn.addEventListener('click', () => commitPhase('RESUMED_APPROVED'));
    editBtn.addEventListener('click', () => commitPhase('RESUMED_EDITED'));
    rejectBtn.addEventListener('click', () => commitPhase('REJECTED'));

    [shipEl, qtyEl, noteEl].forEach(el => el.addEventListener('input', render));
    [shipEl, qtyEl].forEach(el => el.addEventListener('change', render));

    resetBtn.addEventListener('click', () => {
      state = {
        phase: 'PAUSED',
        workerPid: 4102,
        restarts: 0,
        elapsedHours: 0,
        shipping: 'overnight',
        qty: '1',
        committedShipping: null,
        committedQty: null,
        committedNote: null
      };
      shipEl.value = 'overnight';
      qtyEl.value = '1';
      noteEl.value = DEFAULT_NOTE;
      render();
    });

    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== SIM 3: STORAGE SYSTEMS & WORKLOAD CHOOSER ==================== */
  (function initSim3() {
    const rpsEl = document.getElementById('sim3-rps');
    const kbEl = document.getElementById('sim3-kb');
    const retEl = document.getElementById('sim3-ret');
    const auditEl = document.getElementById('sim3-audit');
    const topoSingleBtn = document.getElementById('sim3-topo-single');
    const topoMultiBtn = document.getElementById('sim3-topo-multi');
    const rpsLbl = document.getElementById('sim3-rps-lbl');
    const kbLbl = document.getElementById('sim3-kb-lbl');
    const retLbl = document.getElementById('sim3-ret-lbl');
    const presets = document.querySelectorAll('#sim3-presets .chip');
    const resetBtn = document.getElementById('sim3-reset');
    const recEl = document.getElementById('sim3-rec');
    const formulaEl = document.getElementById('sim3-formula');
    const barsEl = document.getElementById('sim3-bars');
    const detailEl = document.getElementById('sim3-detail');
    const tbodyEl = document.getElementById('sim3-tbody');

    function clampScore(s, min, max, terms) {
      if (s > max) { terms.push('(capped ' + max + ')'); return max; }
      if (s < min) { terms.push('(floor ' + min + ')'); return min; }
      return s;
    }

    const STORES = [
      {
        id: 'memory',
        name: 'In-Process Memory',
        durability: 'Volatile (lost on restart)',
        latency: '<0.05 ms',
        concurrency: 'Single process only',
        sizeLimit: 'Pod RAM ceiling',
        ttl: 'Process lifetime',
        security: 'Process memory only',
        audit: 'None (no persistence)',
        evalScore(w) {
          if (w.multi || w.ret > 1 || w.audit === 'strict') {
            const why = [];
            if (w.multi) why.push('multi-worker');
            if (w.ret > 1) why.push('>1d retention');
            if (w.audit === 'strict') why.push('strict audit');
            return {
              score: 8,
              terms: ['disqualified → 8 (multi-worker, >1d retention, or strict audit)'],
              reasons: ['Disqualified for ' + why.join(', ') + ' (lost on restart).']
            };
          }
          let s = 92;
          const terms = ['base 92'];
          if (w.kb > 512) { s -= 25; terms.push('−25 (>512 KB)'); }
          if (w.audit === 'basic') { s -= 20; terms.push('−20 (basic audit)'); }
          return { score: clampScore(s, 10, 99, terms), terms, reasons: ['Zero-dependency RAM speed for local dev and unit tests.'] };
        }
      },
      {
        id: 'sqlite',
        name: 'SQLite (WAL)',
        durability: 'Local disk ACID',
        latency: '0.3–2 ms',
        concurrency: 'Single-writer lock',
        sizeLimit: '1–50 MB/row',
        ttl: 'Cron DELETE + VACUUM',
        security: 'File perms / SQLCipher',
        audit: 'Full SQL (single host)',
        evalScore(w) {
          let s = 78;
          const terms = ['base 78'];
          const r = [];
          if (w.multi) { s -= 48; terms.push('−48 (multi-worker)'); r.push('Single-node file lock blocks multi-worker writes.'); }
          if (w.rps > 60) { s -= 25; terms.push('−25 (>60 req/s)'); r.push('Write lock contention above ~60 req/s.'); }
          if (!w.multi && w.rps <= 60) r.push('Ideal embedded ACID store for single-node agents.');
          if (w.audit !== 'none' && !w.multi) { s += 12; terms.push('+12 (single + audit)'); }
          if (w.kb > 1024) { s -= 10; terms.push('−10 (>1,024 KB)'); r.push('Large >1 MB blobs bloat the local WAL file.'); }
          return { score: clampScore(s, 5, 98, terms), terms, reasons: r };
        }
      },
      {
        id: 'postgres',
        name: 'Postgres (JSONB)',
        durability: 'Replicated ACID',
        latency: '2–8 ms',
        concurrency: 'High (MVCC + row locks)',
        sizeLimit: 'Best <= 512 KB (TOAST >)',
        ttl: 'Partition drop / pg_cron',
        security: 'KMS + Row-Level Security (RLS)',
        audit: 'Rich SQL + tenant/time queries',
        evalScore(w) {
          let s = 82;
          const terms = ['base 82'];
          const r = [];
          if (w.multi) { s += 8; terms.push('+8 (multi-worker)'); r.push('Multi-worker MVCC + row-level tenant isolation (RLS).'); }
          if (w.audit === 'strict') { s += 10; terms.push('+10 (strict audit)'); r.push('Transactional SQL indexing for compliance audit.'); }
          if (w.kb > 512) { s -= 18; terms.push('−18 (>512 KB)'); r.push('Large >512 KB blobs trigger TOAST bloat; offload payload to S3.'); }
          if (w.rps > 300) { s -= 14; terms.push('−14 (>300 req/s)'); r.push('High write QPS needs connection pooling / partitioning.'); }
          if (r.length === 0) r.push('Balanced ACID default when workload stays moderate.');
          return { score: clampScore(s, 10, 99, terms), terms, reasons: r };
        }
      },
      {
        id: 'redis',
        name: 'Redis (AOF/RDB + TTL)',
        durability: 'RAM + AOF (eviction risk)',
        latency: '0.3–1.5 ms',
        concurrency: 'Very high (atomic Lua)',
        sizeLimit: '<= 64 KB ideal (RAM cost)',
        ttl: 'Native per-key TTL',
        security: 'TLS + ACL key prefixes',
        audit: 'Poor (key-value scan only)',
        evalScore(w) {
          let s = 72;
          const terms = ['base 72'];
          const r = [];
          if (w.rps >= 150) { s += 16; terms.push('+16 (≥150 req/s)'); r.push('Sub-ms writes handle high-QPS turn state cleanly.'); }
          if (w.ret <= 7) { s += 8; terms.push('+8 (≤7d ret)'); r.push('Native key TTL simplifies short-lived chat expiry.'); }
          if (w.ret > 30) { s -= 28; terms.push('−28 (>30d ret)'); r.push('Long retention in RAM is expensive and risks eviction.'); }
          if (w.kb > 256) { s -= 26; terms.push('−26 (>256 KB)'); r.push('Large payloads blow RAM budget and block single-thread loops.'); }
          if (w.audit === 'strict') { s -= 32; terms.push('−32 (strict audit)'); r.push('Lacks relational audit queryability and WORM guarantees.'); }
          if (r.length === 0) r.push('Fast ephemeral cache; keep retention short and payloads small.');
          return { score: clampScore(s, 5, 98, terms), terms, reasons: r };
        }
      },
      {
        id: 'object',
        name: 'Object Store (S3 + Index)',
        durability: '11-nines + Object Lock',
        latency: '20–90 ms',
        concurrency: 'High (immutable PUTs)',
        sizeLimit: 'MBs–GBs per snapshot',
        ttl: 'Lifecycle rules + WORM',
        security: 'Per-tenant KMS + bucket policy',
        audit: 'Metadata DB + immutable blobs',
        evalScore(w) {
          let s = 54;
          const terms = ['base 54'];
          const r = [];
          if (w.kb >= 256) { s += 28; terms.push('+28 (≥256 KB)'); r.push('Cheaply stores large >256 KB state/artifacts.'); }
          if (w.ret >= 180) { s += 14; terms.push('+14 (≥180d ret)'); r.push('Low cost for multi-year retention & WORM Object Lock.'); }
          if (w.audit === 'strict') { s += 8; terms.push('+8 (strict audit)'); r.push('Immutable object versions support compliance archive.'); }
          if (w.rps > 200 && w.kb < 64) { s -= 22; terms.push('−22 (>200 req/s & <64 KB)'); r.push('20–90 ms PUT latency hurts small high-QPS checkpoints.'); }
          if (r.length === 0) r.push('Pair with a metadata DB when payloads or retention grow.');
          return { score: clampScore(s, 5, 98, terms), terms, reasons: r };
        }
      },
      {
        id: 'eventlog',
        name: 'Append-Only Event Log + Snapshots',
        durability: 'Replicated log + WORM',
        latency: '2–12 ms append',
        concurrency: 'Partition-ordered parallel',
        sizeLimit: 'Small events + S3 snapshots',
        ttl: 'Compaction + tiered archive',
        security: 'Envelope KMS + crypto-shred',
        audit: 'Exact deterministic replay log',
        evalScore(w) {
          let s = 68;
          const terms = ['base 68'];
          const r = [];
          if (w.audit === 'strict') { s += 22; terms.push('+22 (strict audit)'); r.push('Immutable event stream enables exact audit replay.'); }
          if (w.multi) { s += 8; terms.push('+8 (multi-worker)'); r.push('Partitioned log scales across multi-worker fleets.'); }
          if (w.ret >= 90) { s += 8; terms.push('+8 (≥90d ret)'); r.push('Log compaction + tiered storage supports long retention.'); }
          if (w.audit === 'none' && !w.multi && w.rps < 20) { s -= 24; terms.push('−24 (simple single-node)'); r.push('Operational overhead outweighs need for simple single-node runs.'); }
          if (r.length === 0) r.push('Strong fit for auditability and deterministic replay.');
          return { score: clampScore(s, 5, 99, terms), terms, reasons: r };
        }
      }
    ];

    let isMulti = true;
    let selectedStoreId = 'postgres';

    function render() {
      const w = {
        rps: Number(rpsEl.value),
        kb: Number(kbEl.value),
        ret: Number(retEl.value),
        audit: auditEl.value,
        multi: isMulti
      };

      rpsLbl.textContent = w.rps + ' req/s';
      kbLbl.textContent = w.kb.toLocaleString('en-US') + ' KB';
      retLbl.textContent = w.ret + (w.ret === 1 ? ' day' : ' days');
      topoSingleBtn.setAttribute('aria-pressed', String(!w.multi));
      topoMultiBtn.setAttribute('aria-pressed', String(w.multi));

      presets.forEach(b => {
        const p = b.dataset.p;
        const on =
          (p === 'dev' && !w.multi && w.rps === 5 && w.kb === 20 && w.ret === 1 && w.audit === 'none') ||
          (p === 'chat' && w.multi && w.rps === 260 && w.kb === 20 && w.ret === 7 && w.audit === 'none') ||
          (p === 'prod' && w.multi && w.rps === 45 && w.kb === 48 && w.ret === 90 && w.audit === 'strict') ||
          (p === 'audit' && w.multi && w.rps === 120 && w.kb === 1024 && w.ret === 1825 && w.audit === 'strict');
        b.setAttribute('aria-pressed', String(on));
      });

      const ranked = STORES.map(st => {
        const ev = st.evalScore(w);
        return { ...st, score: ev.score, terms: ev.terms, reasons: ev.reasons };
      }).sort((a, b) => b.score - a.score);

      const top = ranked[0];
      const selStore = ranked.find(r => r.id === selectedStoreId) || top;
      const hybridTip = w.kb > 512
        ? (top.id === 'object'
            ? ' Hybrid note: keep lightweight thread metadata and search indexes in Postgres (or another ACID DB) while storing >512 KB state blobs in Object Storage.'
            : ' Hybrid note: store metadata/pointers in ' + top.name + ' and offload >512 KB state blobs to Object Storage.')
        : '';

      recEl.innerHTML =
        '<div class="rec-kicker">Recommended Checkpoint Store (Score ' + top.score + '/100)</div>' +
        '<div class="rec-title">' + top.name + '</div>' +
        '<p style="margin:0 0 6px;font-size:13.5px">' + (top.reasons[0] || '') + hybridTip + '</p>' +
        '<div style="font:600 12px var(--f-mono);color:var(--ink)">Latency: ' + top.latency + ' · Concurrency: ' + top.concurrency + '</div>';

      const dailyGB = (w.rps * 86400 * w.kb) / (1024 * 1024);
      formulaEl.innerHTML =
        '<b>Daily Raw Write Volume:</b> ' + w.rps + ' req/s × 86,400 s × ' + w.kb + ' KB = <b>' + dailyGB.toFixed(1) + ' GB/day</b> · ' +
        '<b>Top Score Breakdown (' + top.name + '):</b> ' + top.terms.join(' ') + ' = <b>' + top.score + '</b>.';

      barsEl.innerHTML = ranked.map(r => {
        const col = r.score >= 80 ? 'var(--sim-ok)' : (r.score >= 55 ? 'var(--sim-cyan)' : 'var(--sim-bad)');
        return '<button type="button" class="score-bar-row" data-store-id="' + r.id + '" aria-pressed="' + (r.id === selectedStoreId) + '">' +
          '<span>' + r.name + '</span>' +
          '<span class="score-track"><span class="score-fill" style="width:' + r.score + '%;background:' + col + '"></span></span>' +
          '<span style="text-align:right">' + r.score + '</span>' +
        '</button>';
      }).join('');

      detailEl.innerHTML =
        '<div class="store-detail-head"><span>Selected: ' + selStore.name + '</span><span>' + selStore.score + ' / 100</span></div>' +
        '<div class="score-math">' + selStore.terms.join(' ') + ' = ' + selStore.score + '</div>' +
        '<ul>' + selStore.reasons.map(msg => '<li>' + msg + '</li>').join('') + '</ul>';

      barsEl.querySelectorAll('[data-store-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          selectedStoreId = btn.dataset.storeId;
          render();
        });
      });

      tbodyEl.innerHTML = STORES.map(s =>
        '<tr class="click-row' + (s.id === selectedStoreId ? ' sel-row' : '') + '" data-tbl-store="' + s.id + '" tabindex="0">' +
          '<td><strong>' + s.name + '</strong></td>' +
          '<td>' + s.durability + '</td>' +
          '<td>' + s.latency + '</td>' +
          '<td>' + s.concurrency + '</td>' +
          '<td>' + s.sizeLimit + '</td>' +
          '<td>' + s.ttl + '</td>' +
          '<td>' + s.security + '</td>' +
          '<td>' + s.audit + '</td>' +
        '</tr>'
      ).join('');

      tbodyEl.querySelectorAll('[data-tbl-store]').forEach(tr => {
        const pick = () => { selectedStoreId = tr.dataset.tblStore; render(); };
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
        });
      });
    }

    presets.forEach(b => b.addEventListener('click', () => {
      const p = b.dataset.p;
      if (p === 'dev') { isMulti = false; rpsEl.value = '5'; kbEl.value = '20'; retEl.value = '1'; auditEl.value = 'none'; }
      else if (p === 'chat') { isMulti = true; rpsEl.value = '260'; kbEl.value = '20'; retEl.value = '7'; auditEl.value = 'none'; }
      else if (p === 'prod') { isMulti = true; rpsEl.value = '45'; kbEl.value = '48'; retEl.value = '90'; auditEl.value = 'strict'; }
      else if (p === 'audit') { isMulti = true; rpsEl.value = '120'; kbEl.value = '1024'; retEl.value = '1825'; auditEl.value = 'strict'; }
      render();
    }));

    [rpsEl, kbEl, retEl].forEach(el => el.addEventListener('input', render));
    auditEl.addEventListener('change', render);
    topoSingleBtn.addEventListener('click', () => { isMulti = false; render(); });
    topoMultiBtn.addEventListener('click', () => { isMulti = true; render(); });
    resetBtn.addEventListener('click', () => {
      isMulti = true;
      rpsEl.value = '45';
      kbEl.value = '48';
      retEl.value = '90';
      auditEl.value = 'strict';
      selectedStoreId = 'postgres';
      render();
    });
    render();
  })();

  /* ==================== CH6: SERIALIZATION, GROWTH & COMPACTION ==================== */
  (function initCh6() {
    const sEl = document.getElementById('ch6-s');
    const b0El = document.getElementById('ch6-b0');
    const dEl = document.getElementById('ch6-d');
    const kEl = document.getElementById('ch6-k');
    const piiEl = document.getElementById('ch6-pii');
    const sLbl = document.getElementById('ch6-s-lbl');
    const b0Lbl = document.getElementById('ch6-b0-lbl');
    const dLbl = document.getElementById('ch6-d-lbl');
    const kLbl = document.getElementById('ch6-k-lbl');
    const presets = document.querySelectorAll('#ch6-presets .chip');
    const resetBtn = document.getElementById('ch6-reset');
    const svg = document.getElementById('ch6-svg');
    const statsEl = document.getElementById('ch6-stats');
    const formulaEl = document.getElementById('ch6-formula');
    const truthBadgeEl = document.getElementById('ch6-truth-badge');

    let mode = 'full';

    function calcTotals(S, B0, D, K) {
      let fullKB = 0;
      let deltaKB = 0;
      for (let s = 1; s <= S; s++) {
        const curSize = B0 + (s - 1) * D;
        fullKB += curSize;
        if (s === 1 || s % K === 0) {
          deltaKB += curSize; // snapshot
        } else {
          deltaKB += D; // delta only
        }
      }
      // Illustrative heuristic: compacted retains 1 final snapshot + ~0.35x milestone overhead + 0.5 KB/step index
      const finalSize = B0 + (S - 1) * D;
      const compactedKB = finalSize * 1.35 + S * 0.5;
      return { fullKB, deltaKB, compactedKB, maxCkptKB: finalSize };
    }

    function render() {
      const S = Number(sEl.value);
      const B0 = Number(b0El.value);
      const D = Number(dEl.value);
      const K = Number(kEl.value);
      const pii = piiEl.value;

      sLbl.textContent = S + ' steps';
      b0Lbl.textContent = B0 + ' KB';
      dLbl.textContent = D + ' KB';
      kLbl.textContent = 'Every ' + K + ' steps';

      presets.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));

      if (truthBadgeEl) {
        if (mode === 'compacted') {
          truthBadgeEl.className = 'truth-badge t-illustrative';
          truthBadgeEl.textContent = 'Illustrative · Heuristic estimate';
        } else {
          truthBadgeEl.className = 'truth-badge t-computed';
          truthBadgeEl.textContent = 'Computed · Exact byte math';
        }
      }

      const res = calcTotals(S, B0, D, K);
      const activeKB = mode === 'full' ? res.fullKB : (mode === 'delta' ? res.deltaKB : res.compactedKB);
      const mbPer1k = (activeKB * 1000) / 1024;
      const fullMbPer1k = (res.fullKB * 1000) / 1024;
      const replayHops = mode === 'full' ? 0 : (mode === 'delta' ? Math.max(0, K - 1) : 1);

      const c = pal();
      const padL = 62, padR = 16, padT = 56, padB = 34;
      const W = 540 - padL - padR;
      const H = 236 - padT - padB;
      const maxVal = Math.max(res.fullKB, 1);

      let out = '';
      out += '<text x="14" y="22" font-size="14" font-weight="700" fill="' + c.ink + '">Cumulative Bytes Written per Run (Steps 1..' + S + ')</text>';

      [0, 0.5, 1].forEach(frac => {
        const y = padT + H * (1 - frac);
        const val = Math.round(maxVal * frac);
        out += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (padL + W) + '" y2="' + y.toFixed(1) + '" stroke="' + c.line + '" stroke-dasharray="3,3"/>';
        out += '<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="13.5" fill="' + c.muted + '">' + val + '</text>';
      });

      const bars = [
        { key: 'full', label: 'Full Snap/Step', val: res.fullKB, col: c.bad },
        { key: 'delta', label: 'Delta + Snap/' + K, val: res.deltaKB, col: c.cyan },
        { key: 'compacted', label: 'Compacted', val: res.compactedKB, col: c.ok }
      ];

      const bw = 96;
      const stepX = W / 3;
      bars.forEach((b, i) => {
        const cx = padL + i * stepX + (stepX - bw) / 2;
        const bh = Math.max(4, (b.val / maxVal) * H);
        const by = padT + H - bh;
        const isOn = b.key === mode;
        out += '<rect x="' + cx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + bw + '" height="' + bh.toFixed(1) + '" rx="6" fill="' + b.col + '" fill-opacity="' + (isOn ? 0.85 : 0.25) + '" stroke="' + b.col + '" stroke-width="' + (isOn ? 2.5 : 1.2) + '"/>';
        out += '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' + (by - 6).toFixed(1) + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + c.ink + '">' + Math.round(b.val) + ' KB</text>';
        out += '<text x="' + (cx + bw / 2).toFixed(1) + '" y="' + (padT + H + 22) + '" text-anchor="middle" font-size="13.5" font-weight="' + (isOn ? '700' : '500') + '" fill="' + (isOn ? c.accent : c.muted) + '">' + b.label + '</text>';
      });

      svg.innerHTML = out;

      const savingsPct = Math.max(0, ((res.fullKB - activeKB) / res.fullKB) * 100);
      const piiText = pii === 'shred'
        ? 'Per-subject KMS key deleted on GDPR request; audit hashes stay intact.'
        : 'All checkpoints hard-purged after 30-day TTL window.';

      statsEl.innerHTML =
        '<div class="stat ' + (mode === 'full' ? 'bad' : 'ok') + '"><b>' + Math.round(activeKB).toLocaleString('en-US') + ' KB</b><span>Per-Run Stored Bytes</span></div>' +
        '<div class="stat indigo"><b>' + mbPer1k.toFixed(1) + ' MB</b><span>Storage / 1,000 Runs</span></div>' +
        '<div class="stat ' + (savingsPct > 0 ? 'ok' : 'warn') + '"><b>' + savingsPct.toFixed(1) + '%</b><span>Saved vs. Full O(S²)</span></div>' +
        '<div class="stat cyan"><b>' + replayHops + (replayHops === 1 ? ' hop' : ' hops') + '</b><span>Max Replay Deltas on Read</span></div>';

      const activeFormula = mode === 'full'
        ? '<b>Full Snapshot Sum (exact):</b> Σ<sub>s=1..' + S + '</sub>(' + B0 + ' + (s−1)·' + D + ') = <b>' + Math.round(res.fullKB) + ' KB</b> (' + fullMbPer1k.toFixed(1) + ' MB / 1k runs).'
        : mode === 'delta'
        ? '<b>Delta + Snapshot/' + K + ' (exact):</b> full snapshot at s=1 and s mod ' + K + '=0, else Δ=' + D + ' KB → <b>' + Math.round(res.deltaKB) + ' KB</b> (vs. ' + Math.round(res.fullKB) + ' KB full).'
        : '<b>Compacted (illustrative heuristic):</b> 1.35 × final(' + res.maxCkptKB + ' KB) + 0.5 × ' + S + ' steps = <b>' + Math.round(res.compactedKB) + ' KB</b> (approx. final snapshot + milestone/index overhead; vs. ' + Math.round(res.fullKB) + ' KB full).';

      formulaEl.innerHTML = activeFormula + ' <b>PII Policy:</b> ' + piiText;
    }

    presets.forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; render(); }));
    [sEl, b0El, dEl, kEl].forEach(el => el.addEventListener('input', render));
    piiEl.addEventListener('change', render);
    resetBtn.addEventListener('click', () => {
      mode = 'full';
      sEl.value = '20';
      b0El.value = '12';
      dEl.value = '6';
      kEl.value = '5';
      piiEl.value = 'shred';
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== SIM 4: AUDIT REPLAY & BRANCH FORK ==================== */
  (function initSim4() {
    const svg = document.getElementById('sim4-svg');
    const authOkBtn = document.getElementById('sim4-auth-ok');
    const authDenyBtn = document.getElementById('sim4-auth-deny');
    const replayBtn = document.getElementById('sim4-btn-replay');
    const forkBtn = document.getElementById('sim4-btn-fork');
    const resetBtn = document.getElementById('sim4-reset');
    const nodeTitle = document.getElementById('sim4-node-title');
    const nodeBadge = document.getElementById('sim4-node-badge');
    const jsonEl = document.getElementById('sim4-json');
    const diffBadge = document.getElementById('sim4-diff-badge');
    const diffEl = document.getElementById('sim4-diff');
    const statsEl = document.getElementById('sim4-stats');

    const TRUNK_ORDER = ['ckpt_01', 'ckpt_02', 'ckpt_03', 'ckpt_04', 'ckpt_05'];
    const TRUNK_NODES = {
      ckpt_01: { id: 'ckpt_01', x: 54, y: 78, parent: null, label: '01 Msg', branch: 'main', hash: 'sha256:a11f...08c2', action: 'user_prompt("Sensor arrived cracked")', obs: 'tenant=atlas-ops, actor=usr_ops_29' },
      ckpt_02: { id: 'ckpt_02', x: 159, y: 78, parent: 'ckpt_01', label: '02 Order', branch: 'main', hash: 'sha256:b34d...19a4', action: 'lookup_order("ord-4819")', obs: 'paid=$149.00, sku=SENSOR-PRO-V2' },
      ckpt_03: { id: 'ckpt_03', x: 264, y: 78, parent: 'ckpt_02', label: '03 Stock', branch: 'main', hash: 'sha256:c78e...42f1', action: 'check_inventory("SENSOR-PRO-V2")', obs: 'in_stock=true (qty=14)' },
      ckpt_04: { id: 'ckpt_04', x: 369, y: 78, parent: 'ckpt_03', label: '04 Ship', branch: 'main', hash: 'sha256:d92a...77b0', action: 'dispatch_replacement(overnight)', obs: 'tracking=TRK-99021' },
      ckpt_05: { id: 'ckpt_05', x: 474, y: 78, parent: 'ckpt_04', label: '05 Done', branch: 'main', hash: 'sha256:e05c...51d8', action: 'notify_customer("TRK-99021")', obs: 'status=CLOSED' }
    };

    const FORK_LAYOUT = {
      ckpt_01: { b1x: 159, b2x: 289, label1: '01b Alt', action1: 'route_policy(override: skip_auto)', obs1: 'manual_triage=true', label2: '02b Credit', action2: 'issue_credit($149.00)', obs2: 'credit_id=CR-4410' },
      ckpt_02: { b1x: 264, b2x: 394, label1: '03b Empty', action1: 'check_inventory(override: qty=0)', obs1: 'in_stock=false (qty=0)', label2: '04b Refund', action2: 'issue_credit($149.00)', obs2: 'credit_id=CR-4410' },
      ckpt_03: { b1x: 332, b2x: 462, label1: '04b Hold', action1: 'escalate_to_ops(reason: fraud_check)', obs1: 'hold=true (review_req)', label2: '05b Refund', action2: 'issue_credit($149.00)', obs2: 'credit_id=CR-4410' },
      ckpt_04: { b1x: 332, b2x: 462, label1: '05b Void', action1: 'cancel_shipment("TRK-99021")', obs1: 'carrier_void=ok', label2: '06b Refund', action2: 'issue_credit($149.00)', obs2: 'credit_id=CR-4410' },
      ckpt_05: { b1x: 332, b2x: 462, label1: '06b Reopen', action1: 'reopen_case("ord-4819")', obs1: 'status=REOPENED', label2: '07b Refund', action2: 'issue_credit($149.00)', obs2: 'credit_id=CR-4410' }
    };

    let selectedId = 'ckpt_03';
    let authorized = true;
    let forkOrigin = null; // null or 'ckpt_01'..'ckpt_05'
    let actionMode = 'inspect'; // inspect | replay | fork

    function buildNodes() {
      const map = { ...TRUNK_NODES };
      const keys = [...TRUNK_ORDER];
      if (forkOrigin && FORK_LAYOUT[forkOrigin]) {
        const cfg = FORK_LAYOUT[forkOrigin];
        map.ckpt_b1 = {
          id: 'ckpt_b1',
          x: cfg.b1x,
          y: 170,
          w: 106,
          parent: forkOrigin,
          label: cfg.label1,
          branch: 'fork',
          hash: 'sha256:f14b...881a',
          action: cfg.action1,
          obs: cfg.obs1
        };
        map.ckpt_b2 = {
          id: 'ckpt_b2',
          x: cfg.b2x,
          y: 170,
          w: 106,
          parent: 'ckpt_b1',
          label: cfg.label2,
          branch: 'fork',
          hash: 'sha256:f99e...330c',
          action: cfg.action2,
          obs: cfg.obs2 + ' (original trunk untouched)'
        };
        keys.push('ckpt_b1', 'ckpt_b2');
      }
      return { map, keys };
    }

    function render() {
      authOkBtn.setAttribute('aria-pressed', String(authorized));
      authDenyBtn.setAttribute('aria-pressed', String(!authorized));

      const { map: NODES, keys: visibleKeys } = buildNodes();
      if (!visibleKeys.includes(selectedId)) selectedId = 'ckpt_03';

      const pendingForkOrigin = TRUNK_ORDER.includes(selectedId) ? selectedId : (forkOrigin || 'ckpt_02');
      forkBtn.textContent = 'Fork Branch from ' + pendingForkOrigin;

      const c = pal();
      let out = '';
      out += '<text x="14" y="24" font-size="14" font-weight="700" fill="' + (authorized ? c.ink : c.bad) + '">' +
        (authorized ? 'Checkpoint DAG · click node to inspect' : 'ACL DENIED · caller blocked pre-load') +
        '</text>';

      visibleKeys.forEach(k => {
        const n = NODES[k];
        if (n.parent && NODES[n.parent]) {
          const p = NODES[n.parent];
          out += '<line x1="' + p.x + '" y1="' + p.y + '" x2="' + n.x + '" y2="' + n.y + '" stroke="' + (n.branch === 'fork' ? c.indigo : c.muted) + '" stroke-width="2" ' + (n.branch === 'fork' ? 'stroke-dasharray="4,3"' : '') + '/>';
        }
      });

      visibleKeys.forEach(k => {
        const n = NODES[k];
        const rectW = n.w || 86;
        const isSel = n.id === selectedId;
        const col = n.branch === 'fork' ? c.indigo : c.ok;
        out += '<g class="focus-node" tabindex="0" role="button" data-dag-node="' + n.id + '" aria-label="' + n.id + ' ' + n.label + '">' +
          '<rect x="' + (n.x - rectW / 2) + '" y="' + (n.y - 27) + '" width="' + rectW + '" height="54" rx="9" fill="' + (isSel ? c.surface : c.surface2) + '" stroke="' + (isSel ? c.accent : col) + '" stroke-width="' + (isSel ? 2.6 : 1.6) + '"/>' +
          '<text x="' + n.x + '" y="' + (n.y - 6) + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="' + c.ink + '">' + n.label + '</text>' +
          '<text x="' + n.x + '" y="' + (n.y + 17) + '" text-anchor="middle" font-size="13.5" fill="' + col + '">' + n.branch + '</text>' +
        '</g>';
      });

      svg.innerHTML = out;
      svg.querySelectorAll('[data-dag-node]').forEach(el => {
        const pick = (restoreFocus) => {
          selectedId = el.dataset.dagNode;
          actionMode = 'inspect';
          render();
          if (restoreFocus) {
            const next = svg.querySelector('[data-dag-node="' + selectedId + '"]');
            if (next) next.focus();
          }
        };
        el.addEventListener('click', () => pick(false));
        el.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(true); }
        });
      });

      const node = NODES[selectedId];
      nodeTitle.textContent = 'Audit Snapshot · ' + node.id;

      if (!authorized) {
        nodeBadge.textContent = '403 FORBIDDEN';
        nodeBadge.className = 'st-chip st-CRASH';
        diffBadge.textContent = 'BLOCKED';
        diffBadge.className = 'st-chip st-CRASH';
        jsonEl.textContent = JSON.stringify({
          error: 'ENTITLEMENT_DENIED',
          requested_checkpoint: node.id,
          required_tenant: 'atlas-ops',
          caller_tenant: 'external-tenant-99',
          state_hydrated: false
        }, null, 2);
        diffEl.textContent = JSON.stringify({
          action: actionMode.toUpperCase(),
          allowed: false,
          reason: 'Checkpoint entitlements verified BEFORE decrypting or loading state.'
        }, null, 2);
      } else {
        nodeBadge.textContent = 'VERIFIED';
        nodeBadge.className = 'st-chip st-SAVED';
        jsonEl.textContent = JSON.stringify({
          checkpoint_id: node.id,
          parent_checkpoint_id: node.parent,
          branch_id: node.branch,
          snapshot_hash: node.hash,
          tenant_id: 'atlas-ops',
          model_version: 'planner-v4.2',
          action: node.action,
          frozen_observation: node.obs
        }, null, 2);

        if (actionMode === 'replay') {
          diffBadge.textContent = 'REPLAYED (0 API CALLS)';
          diffBadge.className = 'st-chip st-REPLAY';
          diffEl.textContent = JSON.stringify({
            mode: 'READ_ONLY_AUDIT_REPLAY',
            target_checkpoint: node.id,
            live_external_calls: 0,
            observations_substituted_from_snapshot: true,
            recomputed_hash: node.hash,
            hash_match: '100% DETERMINISTIC MATCH'
          }, null, 2);
        } else if (forkOrigin) {
          const originIdx = TRUNK_ORDER.indexOf(forkOrigin);
          const remainingTrunk = TRUNK_ORDER.slice(originIdx + 1).map(id => id + ' (' + TRUNK_NODES[id].action + ')');
          diffBadge.textContent = 'FORKED FROM ' + forkOrigin;
          diffBadge.className = 'st-chip st-FORK';
          diffEl.textContent = JSON.stringify({
            fork_origin: forkOrigin,
            original_trunk_after_origin: remainingTrunk.length ? remainingTrunk : ['(trunk closed at ' + forkOrigin + ')'],
            forked_branch: [NODES.ckpt_b1.label + ' (' + NODES.ckpt_b1.action + ')', NODES.ckpt_b2.label + ' (' + NODES.ckpt_b2.action + ')'],
            original_trunk_mutated: false
          }, null, 2);
        } else {
          diffBadge.textContent = 'INSPECT';
          diffBadge.className = 'st-chip st-REPLAY';
          diffEl.textContent = JSON.stringify({
            hint: 'Click "Run Audit Replay" to verify determinism with 0 live API calls, or "Fork Branch from ' + pendingForkOrigin + '" to test a counterfactual from the selected node.'
          }, null, 2);
        }
      }

      statsEl.innerHTML =
        '<div class="stat ' + (authorized ? 'ok' : 'bad') + '"><b>' + (authorized ? 'ALLOW' : '403 DENY') + '</b><span>Entitlement Check</span></div>' +
        '<div class="stat cyan"><b>0</b><span>Live API Calls on Replay</span></div>' +
        '<div class="stat indigo"><b>' + (forkOrigin ? '2 Branches' : '1 Trunk') + '</b><span>Immutable Lineage</span></div>' +
        '<div class="stat ok"><b>' + (authorized ? 'INTACT' : 'SEALED') + '</b><span>Original Audit Trail</span></div>';
    }

    authOkBtn.addEventListener('click', () => { authorized = true; render(); });
    authDenyBtn.addEventListener('click', () => { authorized = false; render(); });
    replayBtn.addEventListener('click', () => { actionMode = 'replay'; render(); });
    forkBtn.addEventListener('click', () => {
      if (authorized) {
        forkOrigin = TRUNK_ORDER.includes(selectedId) ? selectedId : (forkOrigin || 'ckpt_02');
        selectedId = 'ckpt_b2';
        actionMode = 'fork';
      } else {
        actionMode = 'fork';
      }
      render();
    });
    resetBtn.addEventListener('click', () => {
      selectedId = 'ckpt_03';
      authorized = true;
      forkOrigin = null;
      actionMode = 'inspect';
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH8: FRAMEWORK MAPPING ==================== */
  (function initCh8() {
    const bothBtn = document.getElementById('ch8-both');
    const lgBtn = document.getElementById('ch8-lg');
    const tempBtn = document.getElementById('ch8-temp');
    const resetBtn = document.getElementById('ch8-reset');
    const tbody = document.getElementById('ch8-tbody');

    const ROWS = [
      {
        concept: 'Thread / Run Scope',
        lg: 'config = {"configurable": {"thread_id": "..."}} isolates each stateful conversation or graph run.',
        temp: 'Workflow ID + Run ID uniquely identify each durable workflow execution in a namespace.'
      },
      {
        concept: 'Checkpoint Unit',
        lg: 'Superstep barrier: checkpointer writes channel state after all ready parallel nodes complete.',
        temp: 'Append-only Event History: every workflow command, timer, signal, and activity result appends an event.'
      },
      {
        concept: 'Storage Backends',
        lg: 'Built-in BaseCheckpointSaver implementations: InMemorySaver (alias: MemorySaver, RAM), SqliteSaver, PostgresSaver.',
        temp: 'Temporal Server persistence store (Cassandra, PostgreSQL, MySQL; SQLite for dev/testing only) + visibility store.'
      },
      {
        concept: 'Side-Effect Safety',
        lg: 'Wrap mutating tools with deterministic idempotency keys or isolate into dedicated tool nodes.',
        temp: 'Isolate non-deterministic I/O into Activities; retries are at-least-once so Activities use idempotency keys.'
      },
      {
        concept: 'HITL Pause & Resume',
        lg: 'interrupt() / interrupt_before pauses graph at checkpoint; Command(resume=...) resumes via thread_id.',
        temp: 'Workflow awaits Signal or Update (zero worker compute held) and resumes on arrival.'
      },
      {
        concept: 'Replay & Time Travel',
        lg: 'get_state_history() + update_state() lets you inspect or fork a new branch from any checkpoint_id.',
        temp: 'Automatic deterministic Replay re-runs Workflow code on crash, substituting recorded Activity results; Reset terminates the original execution and creates a new execution with the same Workflow ID and copied Event History up to the reset point.'
      }
    ];

    let view = 'both';

    function render() {
      bothBtn.setAttribute('aria-pressed', String(view === 'both'));
      lgBtn.setAttribute('aria-pressed', String(view === 'lg'));
      tempBtn.setAttribute('aria-pressed', String(view === 'temp'));

      document.querySelectorAll('.col-lg').forEach(el => {
        el.style.display = view === 'temp' ? 'none' : '';
      });
      document.querySelectorAll('.col-temp').forEach(el => {
        el.style.display = view === 'lg' ? 'none' : '';
      });

      tbody.innerHTML = ROWS.map(r =>
        '<tr>' +
          '<td><strong>' + r.concept + '</strong></td>' +
          (view === 'temp' ? '' : '<td>' + r.lg + '</td>') +
          (view === 'lg' ? '' : '<td>' + r.temp + '</td>') +
        '</tr>'
      ).join('');
    }

    bothBtn.addEventListener('click', () => { view = 'both'; render(); });
    lgBtn.addEventListener('click', () => { view = 'lg'; render(); });
    tempBtn.addEventListener('click', () => { view = 'temp'; render(); });
    resetBtn.addEventListener('click', () => { view = 'both'; render(); });
    render();
  })();

  /* ==================== SCROLL SPY ==================== */
  (function initScrollSpy() {
    const links = [...document.querySelectorAll('nav.rail a')];
    const mobLinks = [...document.querySelectorAll('#mob-nav a')];
    const secs = [...document.querySelectorAll('main section[id]')];
    let cur = null;
    let tick = 0;

    function upd() {
      tick = 0;
      const line = innerHeight * 0.34;
      let act = null;
      for (const s of secs) {
        if (s.getBoundingClientRect().top <= line) act = s;
        else break;
      }
      if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 24 && secs.length) {
        act = secs[secs.length - 1];
      }
      if (act === cur) return;
      cur = act;
      const id = act ? '#' + act.id : '';
      links.forEach(l => l.classList.toggle('on', !!id && l.getAttribute('href') === id));
      mobLinks.forEach(l => {
        const on = !!id && l.getAttribute('href') === id;
        l.classList.toggle('on', on);
      });
    }

    addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(upd); }, { passive: true });
    addEventListener('resize', upd);
    upd();
  })();
})();
