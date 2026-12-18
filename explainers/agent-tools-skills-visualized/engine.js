/* Pure logic for the agent tools and skills explainer. No DOM. */
(function (root) {
  'use strict';

  /* Tool taxonomy: Data / Action / Orchestration follows OpenAI's practical guide to agents. */
  const KINDS = [
    { id: 'lookup', name: 'Lookup', group: 'Data', sig: 'get_account_summary(account_ref)', returns: 'A small, named record', risk: 'read', fail: 'Returns a raw row with internal IDs, so the model quotes the wrong field.', guard: 'Return names and labels first; IDs only on request.' },
    { id: 'schema', name: 'Schema discovery', group: 'Data', sig: 'describe_table(name)', returns: 'Columns, types, meanings', risk: 'read', fail: 'Dumps the whole catalogue, so context is spent before the question starts.', guard: 'One table per call, with a short meaning for each column.' },
    { id: 'query', name: 'Query / compute', group: 'Data', sig: 'run_metric(metric, filters)', returns: 'A number or a small table', risk: 'read', fail: 'Free-form SQL lets the model invent joins and miss row limits.', guard: 'Typed arguments over a governed definition; a row cap.' },
    { id: 'retrieval', name: 'Retrieval', group: 'Data', sig: 'search_docs(query, k)', returns: 'Ranked passages with source ids', risk: 'read', fail: 'Returns long chunks with no source, so nothing can be cited.', guard: 'Return k short passages with a source id each.' },
    { id: 'sandbox', name: 'Code sandbox', group: 'Action', sig: 'run_python(code)', returns: 'stdout, files, errors', risk: 'write', fail: 'Runs with network or file access it does not need.', guard: 'Isolated runtime, no secrets, time and memory limits.' },
    { id: 'entitle', name: 'Entitlement check', group: 'Action', sig: 'can_access(user, resource)', returns: 'allow / deny and why', risk: 'read', fail: 'Left optional, so the model skips it.', guard: 'Enforce in the tool layer, not in the prompt.' },
    { id: 'cite', name: 'Citation', group: 'Data', sig: 'get_source(doc_id, span)', returns: 'The exact text and its location', risk: 'read', fail: 'The answer cites a document that never said it.', guard: 'Resolve citations from ids the retrieval tool returned.' },
    { id: 'handoff', name: 'Human handoff', group: 'Action', sig: 'escalate(case, reason)', returns: 'A ticket id', risk: 'write', fail: 'Escalates with no context, so the person starts from zero.', guard: 'Attach the question, evidence and what was tried.' }
  ];

  /* Chapter 2: how much context a tool response uses. Token sizes are assumptions. */
  const TOK = { concise: 25, detailed: 70, hint: 40 };
  function responseTokens(design, n, k) {
    k = k || 5;
    if (design === 'list_all') return n * TOK.detailed;
    if (design === 'search_detailed') return Math.min(n, k) * TOK.detailed + TOK.hint;
    return Math.min(n, k) * TOK.concise + TOK.hint; // search_concise
  }
  const CAP = 25000; // Claude Code's default cap on a tool response, per Anthropic
  function capped(tokens) { return { used: Math.min(tokens, CAP), truncated: tokens > CAP }; }

  /* Chapter 3: an error message as a set of properties. */
  function errorQuality(p) {
    const score = (p.field ? 1 : 0) + (p.format ? 1 : 0) + (p.example ? 1 : 0) + (p.next ? 1 : 0);
    const retryReady = !!(p.field && p.format);
    return { score, retryReady, selfCorrecting: !!(retryReady && (p.example || p.next)) };
  }
  const BAD_CALLS = {
    date: { call: 'get_orders(since="last week")', field: 'since', format: 'a date in YYYY-MM-DD form', example: 'since="2026-12-11"', next: 'Compute the date from today and call again.', opaque: 'Error 400: invalid request' },
    id: { call: 'get_customer(id="")', field: 'id', format: 'a customer id like C-10482', example: 'id="C-10482"', next: 'Call search_customers(name) to find the id first.', opaque: 'Error: validation failed' },
    broad: { call: 'search_logs(query="error")', field: 'query', format: 'a query matching fewer than 200 lines (this one matched 48,213)', example: 'query="error service:payments after:12:00"', next: 'Add a service name or time range, then call again.', opaque: 'Error: result too large' }
  };
  function composeError(callKey, p) {
    const c = BAD_CALLS[callKey];
    if (!p.field && !p.format && !p.example && !p.next) return c.opaque;
    const parts = [];
    parts.push(p.field ? `Invalid "${c.field}".` : 'Invalid input.');
    if (p.format) parts.push(`Expected ${c.format}.`);
    if (p.example) parts.push(`Example: ${c.example}.`);
    if (p.next) parts.push(c.next);
    return parts.join(' ');
  }

  /* Chapter 4: a write tool whose response is lost, so the agent retries. */
  function writeRun(mode, failure) {
    const amount = 200, start = 1000, ledger = [];
    const attempts = failure === 'lost' ? 2 : 1;
    let balance = start, seen = {};
    if (mode === 'approve') {
      ledger.push({ t: 'propose_transfer', note: 'dry run only, nothing written', delta: 0 });
      ledger.push({ t: 'human approves diff', note: 'approval token issued once', delta: 0 });
    }
    for (let a = 1; a <= attempts; a++) {
      const key = mode === 'plain' ? null : 'txn-7731';
      if (key && seen[key]) { ledger.push({ t: `execute attempt ${a}`, note: 'same key, returns the first result', delta: 0, dup: false }); continue; }
      if (key) seen[key] = true;
      balance -= amount;
      ledger.push({ t: `execute attempt ${a}`, note: failure === 'lost' && a === 1 ? 'written, response lost' : 'written', delta: -amount, dup: a > 1 });
    }
    return { start, balance, ledger, duplicated: balance < start - amount };
  }

  /* Chapter 5: context cost of skills. Token sizes are assumptions. */
  function skillCost(n, bodyTok, extraRead, metaTok) {
    metaTok = metaTok || 100;
    const extraTok = 2000;
    const eager = n * (bodyTok + metaTok);
    const idle = n * metaTok;
    const triggered = idle + bodyTok + extraRead * extraTok;
    return { eager, idle, triggered, saved: 1 - triggered / eager };
  }

  /* Chapter 6: which mechanism fits (editorial rules of thumb). */
  function chooseMechanism(q) {
    const out = [];
    if (q.isolate) out.push({ id: 'subagent', why: 'Reading a lot of material would crowd the main context, so give a sub-agent its own context and take back a short summary.' });
    if (q.live && q.shared) out.push({ id: 'mcp', why: 'It reaches a live system and several agents or apps need it, so publish it once behind a standard protocol.' });
    else if (q.live || q.code) out.push({ id: 'function', why: q.live ? 'It reaches one system for this app, so a typed function tool is enough.' : 'It is deterministic code with typed inputs, so expose it as a function tool.' });
    if (q.know) out.push({ id: 'skill', why: 'It is procedure the model should follow, so package it as instructions, loaded only when the task needs them.' });
    if (!out.length) out.push({ id: 'prompt', why: 'Nothing here needs a mechanism: a clear instruction in the prompt is enough.' });
    return out;
  }
  const MECH = {
    function: { name: 'Function tool', what: 'A typed call the model requests; your code runs it.', cost: 'Its schema sits in context on every turn.', src: 'OpenAI Agents SDK, Anthropic tool writing' },
    mcp: { name: 'MCP server', what: 'A standard connection from an AI application to an outside system.', cost: 'Every tool it exposes adds schema tokens, and each server is a trust boundary.', src: 'Model Context Protocol docs' },
    skill: { name: 'Skill', what: 'A folder of instructions, scripts and resources; only the name and description are always loaded.', cost: 'Small when idle; the body is read when triggered.', src: 'Anthropic Agent Skills' },
    subagent: { name: 'Sub-agent as a tool', what: 'An agent the orchestrator calls like a tool; the orchestrator keeps control, unlike a handoff.', cost: 'Extra model calls, and only a summary comes back.', src: 'OpenAI Agents SDK, Anthropic' },
    prompt: { name: 'Prompt only', what: 'Instructions in the system prompt.', cost: 'Always in context.', src: 'Anthropic, building effective agents' }
  };

  /* Chapter 7: which tools an agent sees. Schema size is an assumption. */
  const ROLE_SHARE = { support: 0.25, analyst: 0.4, admin: 1 };
  const SCHEMA_TOK = 150;
  function visibleTokens(total, role, mode) {
    if (mode === 'all') return total * SCHEMA_TOK;
    if (mode === 'entitled') return Math.round(total * ROLE_SHARE[role]) * SCHEMA_TOK;
    return Math.min(5, Math.round(total * ROLE_SHARE[role])) * SCHEMA_TOK + 120; // deferred: a few loaded on demand + a search tool
  }

  const api = { KINDS, TOK, CAP, responseTokens, capped, errorQuality, BAD_CALLS, composeError, writeRun, skillCost, chooseMechanism, MECH, ROLE_SHARE, SCHEMA_TOK, visibleTokens };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ToolsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
