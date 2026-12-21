/* Pure, deterministic logic for the guardrails and access explainer. No DOM. */
(function (root) {
  'use strict';

  const LAYERS = [
    { id: 'input', name: 'Input guardrail', at: 'before the first model call', protects: 'prompt injection, unsupported requests', source: 'OpenAI calls this an input guardrail.' },
    { id: 'tool', name: 'Tool-call check', at: 'around every guarded tool', protects: 'bad arguments, unsafe side effects, data boundaries', source: 'Tool guardrails are the per-call boundary.' },
    { id: 'output', name: 'Output guardrail', at: 'before the final answer leaves', protects: 'unsupported claims, unsafe content, leaked fields', source: 'OpenAI attaches output guardrails to the final agent output.' },
    { id: 'approval', name: 'Human approval', at: 'before a risky write', protects: 'high-impact or irreversible actions', source: 'Approval is a product control; names vary by SDK.' },
    { id: 'audit', name: 'Audit trail', at: 'beside the loop', protects: 'reconstruction, review, accountability', source: 'The page treats audit as a design layer, not a model instruction.' }
  ];

  function seeded(seed) {
    let t = seed >>> 0;
    return function () {
      t += 0x6D2B79F5;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function guardrailRun(prompt, mode) {
    const blocked = prompt === 'injection';
    const guardMs = 160;
    const modelMs = 720;
    const outputMs = 120;
    const toolMs = 280;
    const steps = [];
    if (mode === 'blocking') {
      steps.push({ name: 'Input check', status: blocked ? 'tripwire' : 'pass', ms: guardMs, note: blocked ? 'halts before the model starts' : 'clears the request' });
      if (blocked) return { blocked, mode, latency: guardMs, wastedTokens: 0, tools: 0, steps };
      steps.push({ name: 'Model + tool', status: 'pass', ms: modelMs + toolMs, note: 'the model can now call the tool' });
      steps.push({ name: 'Output check', status: 'pass', ms: outputMs, note: 'final answer is checked' });
      return { blocked, mode, latency: guardMs + modelMs + toolMs + outputMs, wastedTokens: 0, tools: 1, steps };
    }
    steps.push({ name: 'Input check', status: blocked ? 'tripwire' : 'pass', ms: guardMs, note: blocked ? 'parallel check trips' : 'parallel check clears' });
    steps.push({ name: 'Model + tool', status: blocked ? 'cancelled' : 'pass', ms: blocked ? guardMs : modelMs + toolMs, note: blocked ? 'started before the tripwire arrived' : 'runs alongside the check' });
    if (blocked) return { blocked, mode, latency: guardMs, wastedTokens: 420, tools: guardMs >= modelMs ? 1 : 0, steps };
    steps.push({ name: 'Output check', status: 'pass', ms: outputMs, note: 'final answer is checked' });
    return { blocked, mode, latency: Math.max(guardMs, modelMs + toolMs) + outputMs, wastedTokens: 0, tools: 1, steps };
  }

  const USERS = [
    { id: 'alex', name: 'Alex', team: 'Northstar', columns: ['title', 'team', 'summary'], docs: ['northstar', 'shared'] },
    { id: 'mira', name: 'Mira', team: 'Bluebird', columns: ['title', 'team', 'summary'], docs: ['bluebird', 'shared'] }
  ];

  function syntheticRows(seed) {
    const r = seeded(seed || 22);
    const northstar = ['Q4 launch brief', 'Experiment notes', 'Support themes', 'Roadmap draft'];
    const bluebird = ['Search quality memo', 'Research protocol', 'Evaluation notes', 'Roadmap draft'];
    const rows = [];
    [northstar, bluebird].forEach((titles, teamIndex) => {
      const team = teamIndex === 0 ? 'Northstar' : 'Bluebird';
      const slug = team.toLowerCase();
      titles.forEach((title, i) => {
        rows.push({
          id: `${slug}-${i + 1}`,
          team,
          doc: i === 3 ? 'shared' : slug,
          title,
          summary: `${Math.floor(18 + r() * 70)} words · synthetic summary`,
          owner: i % 2 ? 'team lead' : 'analyst',
          classification: i === 1 ? 'restricted' : 'internal'
        });
      });
    });
    return rows;
  }

  function accessView(userId, rows) {
    const user = USERS.find(u => u.id === userId) || USERS[0];
    const visible = rows.filter(row => user.docs.indexOf(row.doc) >= 0);
    const fields = user.columns;
    return {
      user,
      rows: visible.map(row => {
        const out = {};
        fields.forEach(key => { out[key] = row[key]; });
        return out;
      }),
      hiddenRows: rows.length - visible.length,
      hiddenColumns: ['owner', 'classification']
    };
  }

  const COUNTS = [
    [12, 4, 8, 9],
    [9, 1, 7, 5],
    [3, 6, 2, 10]
  ];

  function suppression(threshold, complementary) {
    const k = Number(threshold);
    const primary = COUNTS.map(row => row.map(v => v < k));
    const hiddenRows = primary.map(row => row.some(Boolean));
    const hiddenCols = [0, 1, 2, 3].map(c => primary.some(row => row[c]));
    const display = COUNTS.map((row, ri) => row.map((value, ci) => primary[ri][ci] ? '—' : value));
    const target = { row: 0, col: 1, value: COUNTS[0][1] };
    const leak = primary[target.row][target.col] && !complementary;
    const suppressed = primary.flat().filter(Boolean).length + (complementary ? hiddenRows.filter(Boolean).length + hiddenCols.filter(Boolean).length : 0);
    return { k, display, primary, hiddenRows, hiddenCols, leak, suppressed, target };
  }

  const TOOL_NUMBERS = { active: 48, queued: 7, total: 55 };
  function numericCheck(mode) {
    const answer = mode === 'invented'
      ? 'The tool found 48 active users and 9 queued requests, for 57 total.'
      : 'The tool found 48 active users and 7 queued requests, for 55 total.';
    const numberMatches = [...answer.matchAll(/\b\d+(?:\.\d+)?\b/g)];
    const claims = [...answer.matchAll(/\b(\d+(?:\.\d+)?)\s+(active|queued|total)\b/gi)].map(match => ({
      start: match.index,
      field: match[2].toLowerCase(),
      value: Number(match[1]),
      toolValue: TOOL_NUMBERS[match[2].toLowerCase()]
    }));
    const traceStarts = new Set(claims.map(claim => claim.start));
    const untraced = numberMatches.filter(match => !traceStarts.has(match.index)).map(match => Number(match[0]));
    const mismatched = claims.filter(claim => claim.value !== claim.toolValue);
    const recomputed = TOOL_NUMBERS.active + TOOL_NUMBERS.queued;
    const totalClaim = claims.find(claim => claim.field === 'total');
    const totalMismatch = !totalClaim || totalClaim.value !== recomputed;
    return { answer, numbers: numberMatches.map(match => Number(match[0])), trace: claims, untraced, mismatched, recomputed, valid: untraced.length === 0 && mismatched.length === 0 && !totalMismatch, totalMismatch };
  }

  const ACTIONS = [
    { id: 'read', label: 'Read a profile', tier: 'low', score: 1, approval: false, effect: 'Read-only, reversible' },
    { id: 'export', label: 'Export filtered rows', tier: 'medium', score: 2, approval: true, effect: 'Copies data outside the workspace' },
    { id: 'publish', label: 'Publish a report', tier: 'high', score: 3, approval: true, effect: 'External audience; hard to retract' },
    { id: 'delete', label: 'Delete a workspace', tier: 'critical', score: 4, approval: true, effect: 'Destructive and difficult to undo' }
  ];

  const api = { LAYERS, USERS, ACTIONS, COUNTS, TOOL_NUMBERS, seeded, guardrailRun, syntheticRows, accessView, suppression, numericCheck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GuardrailsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
