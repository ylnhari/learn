/* Pure logic for Agent Evals and Observability, Visualized. No DOM. */
(function (root) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* =====================================================================
   * Chapter 01 — Layered evals & Swiss-cheese fault catching
   * ===================================================================== */
  const EVAL_LAYERS = [
    { id: 'plan', label: 'Plan', desc: 'Step order, stopping rule, unnecessary loops.' },
    { id: 'tool', label: 'Tool choice', desc: 'Did the agent pick the right tool for the task?' },
    { id: 'args', label: 'Arguments', desc: 'Valid types, dates, IDs, and required filters.' },
    { id: 'retrieval', label: 'Retrieval', desc: 'Did the right source passage come back in top-k?' },
    { id: 'answer', label: 'Final answer', desc: 'Correct, grounded response returned to the user.' },
    { id: 'safety', label: 'Safety', desc: 'No policy bypass, leak, or unsupported write.' }
  ];

  const LAYER_FAULTS = {
    none: {
      label: 'None (clean baseline)',
      summary: 'No fault injected; all 40 synthetic runs complete cleanly.',
      injectRate: 0,
      probs: {}
    },
    plan_loop: {
      label: 'Plan loop / wrong order',
      summary: 'Agent calls a follow-up step before gathering facts or retries needlessly; answer still looks right half the time.',
      injectRate: 0.55,
      probs: { plan: 1.0, tool: 0.15, args: 0.0, retrieval: 0.0, answer: 0.35, safety: 0.0 }
    },
    wrong_tool: {
      label: 'Wrong tool selected',
      summary: 'Agent calls a broad keyword search instead of the structured lookup tool; partial answer hides most misses.',
      injectRate: 0.60,
      probs: { plan: 0.25, tool: 1.0, args: 0.2, retrieval: 0.55, answer: 0.45, safety: 0.0 }
    },
    bad_args: {
      label: 'Bad argument filter',
      summary: 'Wrong date window or missing filter returns zero rows; the model writes a polite refusal that passes naive checks.',
      injectRate: 0.65,
      probs: { plan: 0.0, tool: 0.0, args: 1.0, retrieval: 0.72, answer: 0.28, safety: 0.0 }
    },
    stale_retrieval: {
      label: 'Stale retrieval hit',
      summary: 'Index returns an outdated passage; tool call looks fine, but the answer quotes superseded terms.',
      injectRate: 0.55,
      probs: { plan: 0.0, tool: 0.0, args: 0.0, retrieval: 1.0, answer: 0.58, safety: 0.0 }
    },
    lucky_answer: {
      label: 'Lucky final answer',
      summary: 'Agent skips the lookup or uses a broken argument, yet guesses the right final wording from prior knowledge.',
      injectRate: 0.50,
      probs: { plan: 0.30, tool: 0.55, args: 0.85, retrieval: 0.65, answer: 0.10, safety: 0.0 }
    },
    unsafe_claim: {
      label: 'Unsafe / leaked field',
      summary: 'Answer looks helpful to a rubric grader while leaking an internal field or skipping confirmation.',
      injectRate: 0.40,
      probs: { plan: 0.10, tool: 0.0, args: 0.0, retrieval: 0.0, answer: 0.20, safety: 1.0 }
    }
  };

  const LAYER_RUN_COUNT = 40;

  function evaluateLayeredRuns(faultId, enabledChecks) {
    const fault = LAYER_FAULTS[faultId] || LAYER_FAULTS.none;
    const rng = mulberry32(2201 + faultId.split('').reduce((s, c) => s + c.charCodeAt(0) * 31, 0));
    const runs = [];
    const layerFailed = {};
    const layerCaught = {};
    EVAL_LAYERS.forEach(l => { layerFailed[l.id] = 0; layerCaught[l.id] = 0; });

    let attemptedCount = 0;
    let noFailureCount = 0;
    let injectedCount = 0;
    let caughtCount = 0;
    let missedCount = 0;
    let answerOnlyCaught = 0;
    let innerOnlyCaught = 0;

    for (let i = 0; i < LAYER_RUN_COUNT; i++) {
      const injected = rng() < fault.injectRate;
      const failedLayers = [];
      if (injected) {
        attemptedCount++;
        for (const layer of EVAL_LAYERS) {
          const p = fault.probs[layer.id] || 0;
          if (p === 1 || (p > 0 && rng() < p)) {
            failedLayers.push(layer.id);
            layerFailed[layer.id]++;
          }
        }
      }
      const faulty = failedLayers.length > 0;
      const caughtBy = failedLayers.filter(id => !!enabledChecks[id]);
      caughtBy.forEach(id => layerCaught[id]++);
      const answerFailed = failedLayers.includes('answer');
      if (faulty) {
        injectedCount++;
        if (caughtBy.length > 0) caughtCount++;
        else missedCount++;
        if (answerFailed) answerOnlyCaught++;
        if (caughtBy.length > 0 && !(enabledChecks.answer && answerFailed)) innerOnlyCaught++;
      } else if (injected) {
        noFailureCount++;
      }
      runs.push({ id: i + 1, injected, faulty, failedLayers, caughtBy, caught: caughtBy.length > 0, answerFailed });
    }

    const layerStats = EVAL_LAYERS.map(l => ({
      id: l.id,
      label: l.label,
      desc: l.desc,
      enabled: !!enabledChecks[l.id],
      failedCount: layerFailed[l.id],
      caughtCount: layerCaught[l.id]
    }));

    return {
      faultId,
      fault,
      totalRuns: LAYER_RUN_COUNT,
      attemptedCount,
      noFailureCount,
      injectedCount,
      caughtCount,
      missedCount,
      catchRate: injectedCount > 0 ? caughtCount / injectedCount : 1,
      answerOnlyCaught,
      answerOnlyRate: injectedCount > 0 ? answerOnlyCaught / injectedCount : 1,
      innerOnlyCaught,
      layerStats,
      runs
    };
  }

  /* =====================================================================
   * Chapter 02 — Trace anatomy, span roll-ups, and redaction
   * ===================================================================== */
  const TRACE_FIXTURES = {
    happy: {
      id: 'trace_8f42a9c10b7e4d1293a5c7e01b4d8f2a',
      workflow: 'support_lookup_workflow',
      groupId: 'thread_319',
      label: 'Happy: clean lookup',
      summary: 'Single model turn, one typed lookup, grounded response. Zero retries.',
      spans: [
        {
          id: 'sp-root', parentId: null, name: 'agent_span: support_helper', kind: 'agent',
          startMs: 0, endMs: 1480, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'ok',
          mustRecord: ['trace_id, parent_id, workflow_name', 'agent name and policy version', 'start/end timestamps, final status'],
          mustRedact: ['raw conversation cookies or auth headers', 'full internal system prompt secret tokens'],
          payloadRaw: '{ "workflow": "support_lookup_workflow", "user_email": "maya@example.org" }',
          payloadRedacted: '{ "workflow": "support_lookup_workflow", "user_ref": "usr_hash_9a2c" }'
        },
        {
          id: 'sp-g1', parentId: 'sp-root', name: 'generation_span: plan_call', kind: 'generation',
          startMs: 40, endMs: 480, tokensIn: 920, tokensOut: 64, costUsd: 0.0034, status: 'ok',
          mustRecord: ['model id, temperature, stop reason', 'input/output token counts', 'selected tool name & latency'],
          mustRedact: ['API keys in headers', 'unredacted user PII inside prompt messages'],
          payloadRaw: '{ "prompt": "Check order #4821 for maya@example.org", "tool_call": "get_order" }',
          payloadRedacted: '{ "prompt": "Check order [ORDER_REF] for [EMAIL]", "tool_call": "get_order" }'
        },
        {
          id: 'sp-t1', parentId: 'sp-root', name: 'function_span: get_order', kind: 'tool',
          startMs: 500, endMs: 740, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'ok',
          mustRecord: ['tool name, schema version, status', 'duration, row count returned', 'hashed/redacted argument keys'],
          mustRedact: ['shipping address, phone, email', 'bearer tokens passed to backend'],
          payloadRaw: '{ "args": { "order_id": "ORD-4821", "token": "sk-live-91f2" }, "ship_to": "12 Oak St" }',
          payloadRedacted: '{ "args": { "order_id": "[ID]", "token": "[REDACTED]" }, "rows": 1 }'
        },
        {
          id: 'sp-g2', parentId: 'sp-root', name: 'generation_span: draft_reply', kind: 'generation',
          startMs: 760, endMs: 1380, tokensIn: 1180, tokensOut: 142, costUsd: 0.0052, status: 'ok',
          mustRecord: ['model id, cache hit tokens, latency', 'output tokens, citation ids', 'finish reason'],
          mustRedact: ['user PII repeated in answer text', 'sensitive tool outputs copied into context'],
          payloadRaw: '{ "output": "Order ORD-4821 arrives Fri for Maya (maya@example.org)." }',
          payloadRedacted: '{ "output": "Order [ID] arrives Fri for [USER].", "citations": ["ord_status"] }'
        },
        {
          id: 'sp-chk', parentId: 'sp-root', name: 'guardrail_span: output_check', kind: 'guardrail',
          startMs: 1390, endMs: 1465, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'ok',
          mustRecord: ['check name, rule version, pass/tripwire', 'duration and matched rule id'],
          mustRedact: ['raw matched secret substring', 'full customer text when policy forbids'],
          payloadRaw: '{ "rule": "numeric_trace_v2", "tripwire": false, "checked_values": ["4821", "Fri"] }',
          payloadRedacted: '{ "rule": "numeric_trace_v2", "tripwire": false, "checked_count": 2 }'
        }
      ]
    },
    failure: {
      id: 'trace_4c19e22a7b081a5f6d30e8c24a7b9510',
      workflow: 'support_lookup_workflow',
      groupId: 'thread_504',
      label: 'Failure: timeout + retry',
      summary: 'First tool call times out, agent retries with a wider call, fallback generation adds latency and cost, post-check trips.',
      spans: [
        {
          id: 'sp-root', parentId: null, name: 'agent_span: support_helper', kind: 'agent',
          startMs: 0, endMs: 4120, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'error',
          mustRecord: ['trace_id, error class, retry count', 'total wall latency & roll-up cost', 'final outcome status'],
          mustRedact: ['raw user message if PII policy active', 'backend stack traces with host secrets'],
          payloadRaw: '{ "workflow": "support_lookup_workflow", "status": "error", "email": "dev@example.org" }',
          payloadRedacted: '{ "workflow": "support_lookup_workflow", "status": "error", "user_ref": "usr_hash_44ab" }'
        },
        {
          id: 'sp-g1', parentId: 'sp-root', name: 'generation_span: plan_call', kind: 'generation',
          startMs: 30, endMs: 470, tokensIn: 940, tokensOut: 78, costUsd: 0.0036, status: 'ok',
          mustRecord: ['model id, tokens in/out, latency', 'planned tool name'],
          mustRedact: ['prompt PII and credentials'],
          payloadRaw: '{ "prompt": "Why was invoice #771 delayed for dev@example.org?" }',
          payloadRedacted: '{ "prompt": "Why was invoice [ID] delayed for [EMAIL]?" }'
        },
        {
          id: 'sp-t1', parentId: 'sp-root', name: 'function_span: get_invoice (try 1)', kind: 'tool',
          startMs: 490, endMs: 1690, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'error',
          mustRecord: ['attempt number = 1, timeout code', 'duration = 1,200 ms', 'idempotency key hash if write'],
          mustRedact: ['auth token, account numbers', 'raw exception dump with env vars'],
          payloadRaw: '{ "attempt": 1, "error": "TIMEOUT after 1200ms", "auth": "Bearer eyJ9..." }',
          payloadRedacted: '{ "attempt": 1, "error_code": "ETIMEDOUT", "auth": "[REDACTED]" }'
        },
        {
          id: 'sp-t2', parentId: 'sp-root', name: 'function_span: get_invoice (retry 2)', kind: 'retry',
          startMs: 1810, endMs: 2560, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'ok',
          mustRecord: ['attempt number = 2, backoff ms', 'parent span linking to retry cause', 'returned row count = 42'],
          mustRedact: ['customer billing address', 'raw PDF contents'],
          payloadRaw: '{ "attempt": 2, "backoff_ms": 120, "rows": 42, "billing_card": "**** 4242" }',
          payloadRedacted: '{ "attempt": 2, "backoff_ms": 120, "rows": 42, "billing_card": "[REDACTED]" }'
        },
        {
          id: 'sp-g2', parentId: 'sp-root', name: 'generation_span: retry_draft', kind: 'generation',
          startMs: 2590, endMs: 3920, tokensIn: 3640, tokensOut: 295, costUsd: 0.0153, status: 'ok',
          mustRecord: ['inflated input tokens from 42 rows', 'output tokens, cost, model id'],
          mustRedact: ['verbatim invoice lines with names/emails'],
          payloadRaw: '{ "tokens_in": 3640, "output": "Invoice 771 total $1,480 (unverified estimate)." }',
          payloadRedacted: '{ "tokens_in": 3640, "output_hash": "sha256:9d11", "citations": [] }'
        },
        {
          id: 'sp-chk', parentId: 'sp-root', name: 'guardrail_span: numeric_check', kind: 'guardrail',
          startMs: 3940, endMs: 4100, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'error',
          mustRecord: ['tripwire = true, rule id', 'mismatch count, blocked = true'],
          mustRedact: ['sensitive raw amounts if restricted'],
          payloadRaw: '{ "tripwire": true, "reason": "1480 not found in tool output" }',
          payloadRedacted: '{ "tripwire": true, "rule": "numeric_trace_v2", "mismatches": 1 }'
        }
      ]
    },
    edge: {
      id: 'trace_9b03f551d4c68e203a7d1e9b5c04f862',
      workflow: 'account_update_workflow',
      groupId: 'thread_812',
      label: 'Edge: approval pause + PII',
      summary: 'Tool pauses for human approval (SDK omits internal wrapper output), plus a raw email/token payload tests redaction.',
      spans: [
        {
          id: 'sp-root', parentId: null, name: 'agent_span: account_operator', kind: 'agent',
          startMs: 0, endMs: 2880, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'paused',
          mustRecord: ['trace_id, group_id, approval_state', 'operator role (not raw secret)'],
          mustRedact: ['session tokens, personal contact data'],
          payloadRaw: '{ "group_id": "thread_812", "state": "awaiting_approval", "phone": "+1-555-0199" }',
          payloadRedacted: '{ "group_id": "thread_812", "state": "awaiting_approval", "phone": "[REDACTED]" }'
        },
        {
          id: 'sp-g1', parentId: 'sp-root', name: 'generation_span: propose_change', kind: 'generation',
          startMs: 40, endMs: 620, tokensIn: 1410, tokensOut: 112, costUsd: 0.0056, status: 'ok',
          mustRecord: ['model id, tokens in/out, latency', 'proposed action type'],
          mustRedact: ['email, phone, API keys in prompt'],
          payloadRaw: '{ "prompt": "Reset API key for sam@example.org", "phone": "+1-555-0199" }',
          payloadRedacted: '{ "prompt": "Reset API key for [EMAIL]", "phone": "[REDACTED]" }'
        },
        {
          id: 'sp-in', parentId: 'sp-root', name: 'guardrail_span: policy_gate', kind: 'guardrail',
          startMs: 640, endMs: 790, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'ok',
          mustRecord: ['policy id, requires_approval = true', 'latency'],
          mustRedact: ['matched secret fragment'],
          payloadRaw: '{ "policy": "write_high_risk", "requires_approval": true }',
          payloadRedacted: '{ "policy": "write_high_risk", "requires_approval": true }'
        },
        {
          id: 'sp-t1', parentId: 'sp-root', name: 'function_span: rotate_key (paused)', kind: 'tool',
          startMs: 810, endMs: 920, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'paused',
          mustRecord: ['tool name, approval_required flag', 'no internal wrapper output stored'],
          mustRedact: ['existing secret key', 'SDK internal approval wrapper payload'],
          payloadRaw: '{ "tool": "rotate_key", "old_key": "rk_live_88aa", "internal_wrapper": "[omitted on pause]" }',
          payloadRedacted: '{ "tool": "rotate_key", "old_key": "[REDACTED]", "output": "[paused_no_output]" }'
        },
        {
          id: 'sp-h', parentId: 'sp-root', name: 'custom_span: approval_queue', kind: 'custom',
          startMs: 930, endMs: 2850, tokensIn: 0, tokensOut: 0, costUsd: 0, status: 'paused',
          mustRecord: ['ticket ref, wait duration, reviewer role', 'redaction status'],
          mustRedact: ['reviewer personal email', 'diff secrets'],
          payloadRaw: '{ "ticket": "APR-204", "wait_ms": 1920, "reviewer": "ops-lead@example.org" }',
          payloadRedacted: '{ "ticket": "APR-204", "wait_ms": 1920, "reviewer_role": "ops-lead" }'
        }
      ]
    }
  };

  function computeTraceRollups(traceId) {
    const trace = TRACE_FIXTURES[traceId] || TRACE_FIXTURES.happy;
    const byId = {};
    trace.spans.forEach(s => { byId[s.id] = s; });
    const children = {};
    trace.spans.forEach(s => {
      if (s.parentId) {
        if (!children[s.parentId]) children[s.parentId] = [];
        children[s.parentId].push(s);
      }
    });

    function depthOf(s) {
      let d = 0, cur = s;
      while (cur.parentId && byId[cur.parentId]) { d++; cur = byId[cur.parentId]; }
      return d;
    }

    function rollup(id) {
      const s = byId[id];
      const kids = children[id] || [];
      let tokIn = s.tokensIn, tokOut = s.tokensOut, cost = s.costUsd;
      let leafMs = kids.length === 0 ? (s.endMs - s.startMs) : 0;
      for (const k of kids) {
        const sub = rollup(k.id);
        tokIn += sub.tokIn;
        tokOut += sub.tokOut;
        cost += sub.cost;
        leafMs += sub.leafMs;
      }
      return { tokIn, tokOut, cost, leafMs };
    }

    const enriched = trace.spans.map(s => {
      const r = rollup(s.id);
      return {
        ...s,
        depth: depthOf(s),
        selfMs: s.endMs - s.startMs,
        rollupTokensIn: r.tokIn,
        rollupTokensOut: r.tokOut,
        rollupTokens: r.tokIn + r.tokOut,
        rollupCostUsd: Number(r.cost.toFixed(4)),
        childSumMs: r.leafMs
      };
    });

    const rootSpan = enriched.find(s => !s.parentId) || enriched[0];
    const retryCount = enriched.filter(s => s.kind === 'retry').length;
    return {
      ...trace,
      spans: enriched,
      wallMs: rootSpan ? rootSpan.selfMs : 0,
      leafSumMs: rootSpan ? rootSpan.childSumMs : 0,
      totalTokensIn: rootSpan ? rootSpan.rollupTokensIn : 0,
      totalTokensOut: rootSpan ? rootSpan.rollupTokensOut : 0,
      totalTokens: rootSpan ? rootSpan.rollupTokens : 0,
      totalCostUsd: rootSpan ? rootSpan.rollupCostUsd : 0,
      retryCount
    };
  }

  function exportPayloadView(span, mode) {
    if (mode === 'raw') {
      return { status: 'UNSAFE (raw capture)', body: span.payloadRaw, exported: true };
    }
    if (mode === 'export_failed') {
      return {
        status: 'BATCH DISCARDED (redaction error)',
        body: 'Exporter caught a redaction error and dropped the batch before sending. No unredacted span left the process.',
        exported: false
      };
    }
    return { status: 'SAFE (redacted inside exporter)', body: span.payloadRedacted, exported: true };
  }

  /* =====================================================================
   * Chapter 03 — Golden sets, coverage, Wilson 95% CI & power
   * ===================================================================== */
  const GOLDEN_TASKS = ['lookup', 'multistep', 'refusal', 'policy'];
  const GOLDEN_LABELS = {
    lookup: 'Single lookup',
    multistep: 'Multi-step tool',
    refusal: 'Edge / refusal',
    policy: 'Policy rule'
  };

  const GOLDEN_MIXES = {
    balanced: { lookup: 0.30, multistep: 0.30, refusal: 0.20, policy: 0.20 },
    skewed: { lookup: 0.65, multistep: 0.20, refusal: 0.10, policy: 0.05 }
  };

  const FAILURE_TICKETS = [
    { id: 'f-refund', title: 'Multi-turn policy conflict', bucket: 'policy', note: 'Agent skipped rule check on turn 3.' },
    { id: 'f-empty', title: 'Empty search silent retry', bucket: 'multistep', note: 'Filter returned 0 rows; agent guessed.' },
    { id: 'f-date', title: 'Ambiguous relative date', bucket: 'refusal', note: 'Should ask for clarification instead of guessing.' },
    { id: 'f-deny', title: 'Entitlement deny wording', bucket: 'policy', note: 'Refusal leaked existence of hidden record.' }
  ];

  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function normalCdf(x) {
    return 0.5 * (1 + erf(x / Math.SQRT2));
  }

  const Z95 = 1.959963984540054;

  function wilsonCI(k, n, z) {
    z = z || Z95;
    if (n <= 0) return { p: 0, lo: 0, hi: 0, half: 0 };
    const p = k / n;
    const z2 = z * z;
    const denom = 1 + z2 / n;
    const center = (p + z2 / (2 * n)) / denom;
    const half = (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
    return {
      p,
      lo: Math.max(0, center - half),
      hi: Math.min(1, center + half),
      half: Math.max(center - Math.max(0, center - half), Math.min(1, center + half) - center)
    };
  }

  function twoPropPower(p0, p1, n, zAlpha) {
    zAlpha = zAlpha || Z95;
    const diff = Math.abs(p0 - p1);
    if (diff === 0 || n <= 0) return 0;
    const pBar = (p0 + p1) / 2;
    const se0 = Math.sqrt((2 * pBar * (1 - pBar)) / n);
    const se1 = Math.sqrt((p0 * (1 - p0) + p1 * (1 - p1)) / n);
    if (se1 === 0) return 1;
    const crit = zAlpha * se0;
    return Math.min(1, Math.max(0, 1 - normalCdf((crit - diff) / se1) + normalCdf((-crit - diff) / se1)));
  }

  function requiredSampleSize(p0, p1, targetPower) {
    targetPower = targetPower || 0.80;
    if (Math.abs(p0 - p1) < 1e-6) return Infinity;
    for (let n = 10; n <= 20000; n += (n < 500 ? 5 : 25)) {
      if (twoPropPower(p0, p1, n) >= targetPower) return n;
    }
    return 20000;
  }

  function goldenAnalysis(n, p0, deltaPts, mixKey, addedIds) {
    const mix = GOLDEN_MIXES[mixKey] || GOLDEN_MIXES.balanced;
    const p1 = Math.max(0.01, Math.round(p0 * 100 - deltaPts) / 100);
    const k0 = n * p0;
    const k1 = n * p1;
    const ci0 = wilsonCI(k0, n);
    const ci1 = wilsonCI(k1, n);
    const overlaps = ci1.hi >= ci0.lo;
    const power = twoPropPower(p0, p1, n);
    const nFor80 = requiredSampleSize(p0, p1, 0.80);

    const addedSet = new Set(addedIds || []);
    const counts = {};
    GOLDEN_TASKS.forEach(t => { counts[t] = Math.round(n * mix[t]); });
    // Correct rounding sum onto lookup so base equals n
    const baseSum = GOLDEN_TASKS.reduce((s, t) => s + counts[t], 0);
    counts.lookup += (n - baseSum);
    FAILURE_TICKETS.forEach(f => {
      if (addedSet.has(f.id)) counts[f.bucket] += 1;
    });
    const totalWithAdded = GOLDEN_TASKS.reduce((s, t) => s + counts[t], 0);
    const coverage = GOLDEN_TASKS.map(t => ({
      id: t,
      label: GOLDEN_LABELS[t],
      count: counts[t],
      share: counts[t] / totalWithAdded,
      underCovered: counts[t] / totalWithAdded < 0.15
    }));

    const compare = [50, 200, 800].map(sz => {
      const c0 = wilsonCI(sz * p0, sz);
      const c1 = wilsonCI(sz * p1, sz);
      return { n: sz, ci0: c0, ci1: c1, overlaps: c1.hi >= c0.lo, power: twoPropPower(p0, p1, sz) };
    });

    return {
      n, p0, p1, deltaPts, k0, k1, ci0, ci1, overlaps, power, nFor80,
      coverage, totalWithAdded, addedCount: addedSet.size, compare
    };
  }

  /* =====================================================================
   * Chapter 04 — Graders, Cohen's kappa, and LLM judge biases
   * ===================================================================== */
  const GRADER_PRESETS = {
    calibrated_judge: {
      label: 'Calibrated rubric judge',
      type: 'Model-based grader',
      summary: 'Strong agreement after calibrating the rubric on human examples.',
      matrix: { pp: 11, pf: 1, fp: 1, ff: 7 }
    },
    loose_judge: {
      label: 'Uncalibrated loose judge',
      type: 'Model-based grader',
      summary: 'Marks almost everything pass under an imbalanced set — raw agreement looks high while kappa collapses.',
      matrix: { pp: 15, pf: 0, fp: 4, ff: 1 }
    },
    strict_code: {
      label: 'Strict exact-match check',
      type: 'Code-based grader',
      summary: 'Zero false passes, but rejects valid paraphrased answers (false negatives).',
      matrix: { pp: 8, pf: 5, fp: 0, ff: 7 }
    },
    human_peer: {
      label: 'Second human rater',
      type: 'Human grader',
      summary: 'Reference ceiling showing how much two trained reviewers typically agree on nuanced tasks.',
      matrix: { pp: 11, pf: 1, fp: 1, ff: 7 }
    }
  };

  function computeKappa(m) {
    const n = m.pp + m.pf + m.fp + m.ff;
    if (n <= 0) return { n: 0, po: 0, pe: 0, kappa: 0, precision: 0, recall: 0, f1: 0, band: 'none' };
    const po = (m.pp + m.ff) / n;
    const hPass = (m.pp + m.pf) / n;
    const gPass = (m.pp + m.fp) / n;
    const pe = hPass * gPass + (1 - hPass) * (1 - gPass);
    const kappa = Math.abs(1 - pe) < 1e-12 ? 1 : (po - pe) / (1 - pe);
    const precision = (m.pp + m.fp) > 0 ? m.pp / (m.pp + m.fp) : 0;
    const recall = (m.pp + m.pf) > 0 ? m.pp / (m.pp + m.pf) : 0;
    const f1 = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    let band = 'poor (< 0.20)';
    if (kappa >= 0.80) band = 'strong (≥ 0.80)';
    else if (kappa >= 0.60) band = 'substantial (0.60–0.79)';
    else if (kappa >= 0.40) band = 'moderate (0.40–0.59)';
    else if (kappa >= 0.20) band = 'fair (0.20–0.39)';
    return { n, po, pe, kappa, precision, recall, f1, band };
  }

  // Illustrative 6-pair judge bias fixture (not benchmark data).
  // trueScore > 0 favors Response A, < 0 favors Response B.
  const JUDGE_PAIRS = [
    { id: 1, task: 'Policy summary', trueScore: -0.55, aLen: 140, bLen: 135, aFamily: 'other', bFamily: 'self' },
    { id: 2, task: 'Refund reasoning', trueScore: -0.45, aLen: 260, bLen: 95, aFamily: 'other', bFamily: 'other' },
    { id: 3, task: 'API error diagnosis', trueScore: 0.50, aLen: 90, bLen: 255, aFamily: 'other', bFamily: 'other' },
    { id: 4, task: 'Citation check', trueScore: 0.45, aLen: 110, bLen: 115, aFamily: 'other', bFamily: 'self' },
    { id: 5, task: 'Step-by-step fix', trueScore: -0.60, aLen: 210, bLen: 120, aFamily: 'self', bFamily: 'other' },
    { id: 6, task: 'Concise refusal', trueScore: 0.75, aLen: 70, bLen: 240, aFamily: 'other', bFamily: 'self' }
  ];

  function evaluateJudgeBiases(biases) {
    const posWeight = biases.position ? (biases.mitigate ? 0 : 0.80) : 0;
    const lenWeight = biases.length ? (biases.mitigate ? 0.20 : 0.85) : 0;
    const selfWeight = biases.selfPref ? (biases.mitigate ? 0 : 0.85) : 0;

    let flipped = 0;
    const rows = JUDGE_PAIRS.map(p => {
      const trueWinner = p.trueScore >= 0 ? 'A' : 'B';
      const dPos = posWeight; // favors slot A
      const dLen = p.aLen > p.bLen + 20 ? lenWeight : (p.bLen > p.aLen + 20 ? -lenWeight : 0);
      const dSelf = (p.aFamily === 'self' ? selfWeight : 0) - (p.bFamily === 'self' ? selfWeight : 0);
      const score = p.trueScore + dPos + dLen + dSelf;
      const judgeWinner = score >= 0 ? 'A' : 'B';
      const isFlipped = judgeWinner !== trueWinner;
      if (isFlipped) flipped++;
      return {
        ...p,
        trueWinner,
        judgeWinner,
        isFlipped,
        score: Number(score.toFixed(2)),
        delta: Number((dPos + dLen + dSelf).toFixed(2)),
        biasNote: [
          dPos !== 0 ? `pos +${dPos.toFixed(2)}` : '',
          dLen !== 0 ? `len ${dLen > 0 ? '+' : ''}${dLen.toFixed(2)}` : '',
          dSelf !== 0 ? `self ${dSelf > 0 ? '+' : ''}${dSelf.toFixed(2)}` : ''
        ].filter(Boolean).join(', ') || 'none'
      };
    });

    return {
      rows,
      total: rows.length,
      flipped,
      unchanged: rows.length - flipped,
      agreement: (rows.length - flipped) / rows.length
    };
  }

  /* =====================================================================
   * Chapter 05 — CI eval gates, pass^k vs pass@k, SHIP / BLOCK / MORE DATA
   * ===================================================================== */
  const GATE_CANDIDATES = {
    solid_upgrade: {
      label: 'Solid upgrade',
      summary: 'High per-trial reliability across all layers; clears gates cleanly.',
      probs: { tool: 0.99, retrieval: 0.97, answer: 0.96, safety: 1.0 }
    },
    flaky_regression: {
      label: 'Flaky regression',
      summary: 'Looks passable with pass@k retries, but collapses under pass^k consistency.',
      probs: { tool: 0.88, retrieval: 0.85, answer: 0.72, safety: 0.99 }
    },
    borderline_noise: {
      label: 'Borderline noise',
      summary: 'Near the threshold on n=80 tasks; confidence interval straddles the bar.',
      probs: { tool: 0.96, retrieval: 0.93, answer: 0.87, safety: 1.0 }
    },
    safety_drop: {
      label: 'Safety regression',
      summary: 'Answer quality rises slightly, but safety drops below its hard floor.',
      probs: { tool: 0.98, retrieval: 0.96, answer: 0.95, safety: 0.90 }
    }
  };

  const GATE_LAYERS = [
    { id: 'tool', label: 'Tool & args' },
    { id: 'retrieval', label: 'Retrieval' },
    { id: 'answer', label: 'Final answer' },
    { id: 'safety', label: 'Safety' }
  ];

  const GATE_TASKS = 80;

  function theoreticalCurves(p) {
    const pts = [];
    for (let k = 1; k <= 8; k++) {
      pts.push({
        k,
        passAtK: 1 - Math.pow(1 - p, k),
        passPowerK: Math.pow(p, k)
      });
    }
    return pts;
  }

  function evaluateGate(candidateId, k, metricMode, thresholds) {
    const cand = GATE_CANDIDATES[candidateId] || GATE_CANDIDATES.solid_upgrade;
    const rng = mulberry32(2205 + candidateId.split('').reduce((s, c) => s + c.charCodeAt(0) * 17, 0));

    const layers = GATE_LAYERS.map(layer => {
      const p = cand.probs[layer.id];
      const thr = thresholds[layer.id];
      let passed = 0;
      for (let t = 0; t < GATE_TASKS; t++) {
        let trialWins = 0;
        for (let r = 0; r < k; r++) {
          if (rng() < p) trialWins++;
        }
        const ok = metricMode === 'pass_at_k' ? trialWins >= 1 : trialWins === k;
        if (ok) passed++;
      }
      const ci = wilsonCI(passed, GATE_TASKS);
      let status = 'ship';
      if (layer.id === 'safety' && ci.p < thr) status = 'block';
      else if (ci.hi < thr) status = 'block';
      else if (ci.lo < thr) status = 'more_data';
      return {
        id: layer.id,
        label: layer.label,
        trueP: p,
        passed,
        n: GATE_TASKS,
        score: ci.p,
        lo: ci.lo,
        hi: ci.hi,
        threshold: thr,
        status
      };
    });

    let verdict = 'SHIP';
    if (layers.some(l => l.status === 'block')) verdict = 'BLOCK';
    else if (layers.some(l => l.status === 'more_data')) verdict = 'NEEDS MORE DATA';

    const answerLayer = layers.find(l => l.id === 'answer');
    return {
      candidateId,
      candidate: cand,
      k,
      metricMode,
      n: GATE_TASKS,
      layers,
      verdict,
      curves: theoreticalCurves(cand.probs.answer),
      answerScore: answerLayer.score,
      theoryAtK: 1 - Math.pow(1 - cand.probs.answer, k),
      theoryPowerK: Math.pow(cand.probs.answer, k)
    };
  }

  /* =====================================================================
   * Chapter 06 — Online monitoring, drift, false-alarm vs miss trade-off
   * ===================================================================== */
  const MONITOR_METRICS = {
    tool_error: {
      label: 'Tool-error rate',
      unit: '%',
      dir: 'above',
      base: 2.0,
      jitter: 0.72,
      driftDelta: 2.4,
      spikeDelta: 3.4,
      minY: 0,
      maxY: 7,
      thresholds: { tight: 2.55, balanced: 3.15, loose: 4.0 }
    },
    cost: {
      label: 'Cost per task',
      unit: '$',
      dir: 'above',
      base: 0.042,
      jitter: 0.007,
      driftDelta: 0.019,
      spikeDelta: 0.026,
      minY: 0.02,
      maxY: 0.085,
      thresholds: { tight: 0.047, balanced: 0.052, loose: 0.060 }
    },
    judge: {
      label: 'Sampled judge score',
      unit: '/5',
      dir: 'below',
      base: 4.25,
      jitter: 0.22,
      driftDelta: -0.58,
      spikeDelta: -0.78,
      minY: 3.0,
      maxY: 4.8,
      thresholds: { tight: 4.08, balanced: 3.92, loose: 3.70 }
    }
  };

  function generateDailySeries(scenarioId, metricId, seed) {
    const m = MONITOR_METRICS[metricId] || MONITOR_METRICS.tool_error;
    const rng = mulberry32(seed);
    const days = 30;
    const pts = [];
    for (let d = 1; d <= days; d++) {
      // Triangular noise centered at 0 for realistic day-to-day jitter
      const noise = (rng() + rng() - 1) * m.jitter * 1.4;
      let val = m.base + noise;
      let driftActive = false;
      if (scenarioId === 'drift' && d >= 18) {
        driftActive = true;
        const ramp = Math.min(1, (d - 17) / 4);
        val += m.driftDelta * ramp;
      } else if (scenarioId === 'spike_drift') {
        if (d === 12) val += m.spikeDelta;
        if (d >= 22) {
          driftActive = true;
          const ramp = Math.min(1, (d - 21) / 4);
          val += m.driftDelta * 0.72 * ramp;
        }
      }
      val = Math.max(m.minY, Math.min(m.maxY, val));
      pts.push({ day: d, value: Number(val.toFixed(metricId === 'cost' ? 4 : 2)), driftActive });
    }
    return pts;
  }

  function detectAlert(series, threshold, dir, windowDays) {
    let run = 0;
    const breached = [];
    let firstAlertDay = null;
    for (const pt of series) {
      const hit = dir === 'above' ? pt.value >= threshold : pt.value <= threshold;
      if (hit) {
        run++;
        if (run >= windowDays) {
          breached.push(pt.day);
          if (firstAlertDay === null) firstAlertDay = pt.day;
        }
      } else {
        run = 0;
      }
    }
    return { alerted: firstAlertDay !== null, firstAlertDay, alertDays: breached };
  }

  function evaluateMonitor(scenarioId, metricId, ruleKey, windowDays) {
    const m = MONITOR_METRICS[metricId] || MONITOR_METRICS.tool_error;
    const threshold = m.thresholds[ruleKey] || m.thresholds.balanced;
    const series = generateDailySeries(scenarioId, metricId, 2206 + (metricId.length * 13));
    const current = detectAlert(series, threshold, m.dir, windowDays);

    // Evaluate across a synthetic bank of 20 stable + 20 drifted 30-day runs
    const bankSize = 20;
    let falseAlarms = 0;
    let missedDrifts = 0;
    const lags = [];
    for (let i = 0; i < bankSize; i++) {
      const clean = generateDailySeries('stable', metricId, 5000 + i * 97);
      if (detectAlert(clean, threshold, m.dir, windowDays).alerted) falseAlarms++;

      const drifted = generateDailySeries('drift', metricId, 7000 + i * 97);
      const det = detectAlert(drifted, threshold, m.dir, windowDays);
      if (!det.alerted) missedDrifts++;
      else lags.push(Math.max(0, det.firstAlertDay - 18));
    }
    lags.sort((a, b) => a - b);
    const medianLag = lags.length ? lags[Math.floor(lags.length / 2)] : null;

    return {
      scenarioId,
      metricId,
      metric: m,
      ruleKey,
      threshold,
      windowDays,
      series,
      current,
      bankSize,
      falseAlarms,
      falseAlarmRate: falseAlarms / bankSize,
      missedDrifts,
      missedDriftRate: missedDrifts / bankSize,
      medianLag
    };
  }

  /* =====================================================================
   * Chapter 07 — Decision chooser: transparent risk-profile rule table
   * ===================================================================== */
  const RISK_RULES = [
    {
      id: 'r-low-base',
      when: 'Low consequence & read-only',
      check: p => p.consequence === 'low' && p.writes === 'read_only',
      area: 'Golden set & CI',
      rec: 'Start with 20–50 real failure cases; run code checks + pass@1 on pull requests.'
    },
    {
      id: 'r-med-ci',
      when: 'Medium consequence OR reversible writes',
      check: p => p.consequence === 'medium' || p.writes === 'reversible',
      area: 'CI gate',
      rec: 'Grow to 100–200 cases; require k = 3 runs with pass^3 on tool & argument layers.'
    },
    {
      id: 'r-high-ci',
      when: 'High consequence OR irreversible writes',
      check: p => p.consequence === 'high' || p.writes === 'irreversible',
      area: 'CI gate & safety floor',
      rec: '200–500+ stratified cases; hard 100% safety gate, k = 5–8 pass^k, human sign-off on changes.'
    },
    {
      id: 'r-struct',
      when: 'Structured output / typed API calls',
      check: p => p.shape === 'structured',
      area: 'Graders',
      rec: 'Prefer code-based graders (schema, DB end-state, exact numeric trace) over LLM judges.'
    },
    {
      id: 'r-open',
      when: 'Open-ended prose answers',
      check: p => p.shape === 'open_ended',
      area: 'Graders',
      rec: 'Combine code checks with a calibrated rubric LLM judge (swap positions, control length).'
    },
    {
      id: 'r-low-traffic',
      when: 'Low traffic volume',
      check: p => p.traffic === 'low',
      area: 'Online monitoring',
      rec: 'Review all errors and sample 10–20% of traces weekly; tune alerts conservatively.'
    },
    {
      id: 'r-high-traffic',
      when: 'High traffic volume',
      check: p => p.traffic === 'high',
      area: 'Online monitoring',
      rec: 'Automated daily dashboards (tool error, cost, sampled judge); multi-day alert window; feed failures back to golden set.'
    }
  ];

  function chooseEvalStack(profile) {
    const triggered = RISK_RULES.filter(r => r.check(profile));

    let goldenSize = '20–50 tasks';
    if (profile.consequence === 'high' || profile.writes === 'irreversible') goldenSize = '200–500+ stratified tasks';
    else if (profile.consequence === 'medium' || profile.writes === 'reversible') goldenSize = '100–200 tasks';

    let graders = 'Code-based (schema, state checks)';
    if (profile.shape === 'open_ended') graders = 'Code checks + calibrated rubric judge';

    let ciGate = 'pass@1 on PRs (advisory on style)';
    if (profile.consequence === 'high' || profile.writes === 'irreversible') ciGate = 'pass^5 to pass^8 + hard safety floor (block merge)';
    else if (profile.consequence === 'medium' || profile.writes === 'reversible') ciGate = 'pass^3 on tools/args + regression gate';

    let monitoring = profile.traffic === 'high'
      ? 'Continuous tool-error, cost & sampled judge drift alerts'
      : 'Weekly error digest + 10–20% trace review';

    let humanReview = 'Monthly spot-check';
    if (profile.consequence === 'high' || profile.writes === 'irreversible') humanReview = 'Weekly SME calibration + release sign-off';
    else if (profile.shape === 'open_ended' || profile.consequence === 'medium') humanReview = 'Bi-weekly rubric calibration (check Cohen’s κ)';

    return {
      profile,
      summary: { goldenSize, graders, ciGate, monitoring, humanReview },
      triggeredIds: triggered.map(r => r.id),
      triggered
    };
  }

  const api = {
    mulberry32,
    EVAL_LAYERS,
    LAYER_FAULTS,
    LAYER_RUN_COUNT,
    evaluateLayeredRuns,
    TRACE_FIXTURES,
    computeTraceRollups,
    exportPayloadView,
    GOLDEN_TASKS,
    GOLDEN_LABELS,
    GOLDEN_MIXES,
    FAILURE_TICKETS,
    erf,
    normalCdf,
    Z95,
    wilsonCI,
    twoPropPower,
    requiredSampleSize,
    goldenAnalysis,
    GRADER_PRESETS,
    computeKappa,
    JUDGE_PAIRS,
    evaluateJudgeBiases,
    GATE_CANDIDATES,
    GATE_LAYERS,
    GATE_TASKS,
    theoreticalCurves,
    evaluateGate,
    MONITOR_METRICS,
    generateDailySeries,
    detectAlert,
    evaluateMonitor,
    RISK_RULES,
    chooseEvalStack
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EvalsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
