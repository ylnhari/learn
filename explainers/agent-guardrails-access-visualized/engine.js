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
    {
      id: 'alex',
      name: 'Alex',
      team: 'Northstar',
      columns: ['title', 'team', 'region', 'summary'],
      docs: ['northstar', 'shared'],
      allowedRegions: ['US', 'Global'],
      allowedClassifications: ['internal']
    },
    {
      id: 'mira',
      name: 'Mira',
      team: 'Bluebird',
      columns: ['title', 'team', 'region', 'summary'],
      docs: ['bluebird', 'shared'],
      allowedRegions: ['EU', 'Global'],
      allowedClassifications: ['internal']
    }
  ];

  function syntheticRows(seed) {
    const r = seeded(seed || 22);
    const northstar = [
      { title: 'Q4 launch brief', region: 'US', classification: 'internal' },
      { title: 'Experiment notes', region: 'US', classification: 'restricted' },
      { title: 'Support themes', region: 'US', classification: 'internal' },
      { title: 'Northstar roadmap draft', region: 'Global', classification: 'internal' }
    ];
    const bluebird = [
      { title: 'Search quality memo', region: 'EU', classification: 'internal' },
      { title: 'Research protocol', region: 'EU', classification: 'restricted' },
      { title: 'Evaluation notes', region: 'US', classification: 'internal' },
      { title: 'Bluebird roadmap draft', region: 'Global', classification: 'internal' }
    ];
    const rows = [];
    [northstar, bluebird].forEach((items, teamIndex) => {
      const team = teamIndex === 0 ? 'Northstar' : 'Bluebird';
      const slug = team.toLowerCase();
      items.forEach((item, i) => {
        rows.push({
          id: `${slug}-${i + 1}`,
          team,
          doc: i === 3 ? 'shared' : slug,
          region: item.region,
          title: item.title,
          summary: `${Math.floor(18 + r() * 70)} words · synthetic summary`,
          owner: i % 2 ? 'team lead' : 'analyst',
          classification: item.classification
        });
      });
    });
    return rows;
  }

  function accessView(userId, rows) {
    const user = USERS.find(u => u.id === userId) || USERS[0];
    const afterDoc = rows.filter(row => user.docs.indexOf(row.doc) >= 0);
    const afterRow = afterDoc.filter(
      row =>
        user.allowedRegions.indexOf(row.region) >= 0 &&
        user.allowedClassifications.indexOf(row.classification) >= 0
    );
    const fields = user.columns;
    const allKeys = rows.length ? Object.keys(rows[0]) : [];
    const hiddenColumns = allKeys.filter(key => fields.indexOf(key) < 0);
    return {
      user,
      totalRows: rows.length,
      afterDocRows: afterDoc.length,
      rows: afterRow.map(row => {
        const out = {};
        fields.forEach(key => { out[key] = row[key]; });
        return out;
      }),
      hiddenByDoc: rows.length - afterDoc.length,
      hiddenByRow: afterDoc.length - afterRow.length,
      hiddenRows: rows.length - afterRow.length,
      hiddenColumns
    };
  }

  const COUNTS = [
    [12, 4, 8, 9],
    [9, 1, 7, 5],
    [3, 6, 2, 10]
  ];
  const ROW_LABELS = ['Group 1', 'Group 2', 'Group 3'];
  const COL_LABELS = ['North', 'East', 'South', 'West'];

  function suppression(threshold, complementary) {
    const k = Number(threshold);
    const comp = Boolean(complementary);
    const nRows = COUNTS.length;
    const nCols = COUNTS[0].length;
    const rowTotals = COUNTS.map(row => row.reduce((a, b) => a + b, 0));
    const colTotals = Array.from({ length: nCols }, (_, c) =>
      COUNTS.reduce((sum, row) => sum + row[c], 0)
    );
    const primary = COUNTS.map(row => row.map(v => v < k));
    const hiddenRows = primary.map(row => row.some(Boolean));
    const hiddenCols = Array.from({ length: nCols }, (_, c) => primary.some(row => row[c]));
    const rowTotalHidden = hiddenRows.map(h => Boolean(comp && h));
    const colTotalHidden = hiddenCols.map(h => Boolean(comp && h));
    const display = COUNTS.map((row, ri) =>
      row.map((value, ci) => (primary[ri][ci] ? '—' : value))
    );

    const directLeaks = [];
    for (let ri = 0; ri < nRows; ri++) {
      if (rowTotalHidden[ri]) continue;
      const missing = [];
      for (let ci = 0; ci < nCols; ci++) if (primary[ri][ci]) missing.push(ci);
      if (missing.length === 1) {
        const ci = missing[0];
        const siblings = COUNTS[ri].filter((_, idx) => idx !== ci);
        directLeaks.push({
          axis: 'row',
          row: ri,
          col: ci,
          label: `${ROW_LABELS[ri]} ${COL_LABELS[ci]}`,
          value: COUNTS[ri][ci],
          total: rowTotals[ri],
          siblings,
          formula: `${rowTotals[ri]} − ${siblings.join(' − ')} = ${COUNTS[ri][ci]}`
        });
      }
    }
    for (let ci = 0; ci < nCols; ci++) {
      if (colTotalHidden[ci]) continue;
      const missing = [];
      for (let ri = 0; ri < nRows; ri++) if (primary[ri][ci]) missing.push(ri);
      if (missing.length === 1) {
        const ri = missing[0];
        const siblings = COUNTS.filter((_, idx) => idx !== ri).map(row => row[ci]);
        directLeaks.push({
          axis: 'col',
          row: ri,
          col: ci,
          label: `${ROW_LABELS[ri]} ${COL_LABELS[ci]}`,
          value: COUNTS[ri][ci],
          total: colTotals[ci],
          siblings,
          formula: `${colTotals[ci]} − ${siblings.join(' − ')} = ${COUNTS[ri][ci]}`
        });
      }
    }

    const known = primary.map(row => row.map(isHidden => !isHidden));
    const recovered = [];
    const recoveredKeys = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (let ri = 0; ri < nRows; ri++) {
        if (rowTotalHidden[ri]) continue;
        const missing = [];
        for (let ci = 0; ci < nCols; ci++) if (!known[ri][ci]) missing.push(ci);
        if (missing.length === 1) {
          const ci = missing[0];
          known[ri][ci] = true;
          changed = true;
          const key = `${ri},${ci}`;
          if (!recoveredKeys.has(key)) {
            recoveredKeys.add(key);
            const siblings = COUNTS[ri].filter((_, idx) => idx !== ci);
            recovered.push({
              axis: 'row',
              row: ri,
              col: ci,
              label: `${ROW_LABELS[ri]} ${COL_LABELS[ci]}`,
              value: COUNTS[ri][ci],
              formula: `${rowTotals[ri]} − ${siblings.join(' − ')} = ${COUNTS[ri][ci]}`
            });
          }
        }
      }
      for (let ci = 0; ci < nCols; ci++) {
        if (colTotalHidden[ci]) continue;
        const missing = [];
        for (let ri = 0; ri < nRows; ri++) if (!known[ri][ci]) missing.push(ri);
        if (missing.length === 1) {
          const ri = missing[0];
          known[ri][ci] = true;
          changed = true;
          const key = `${ri},${ci}`;
          if (!recoveredKeys.has(key)) {
            recoveredKeys.add(key);
            const siblings = COUNTS.filter((_, idx) => idx !== ri).map(row => row[ci]);
            recovered.push({
              axis: 'col',
              row: ri,
              col: ci,
              label: `${ROW_LABELS[ri]} ${COL_LABELS[ci]}`,
              value: COUNTS[ri][ci],
              formula: `${colTotals[ci]} − ${siblings.join(' − ')} = ${COUNTS[ri][ci]}`
            });
          }
        }
      }
    }

    const leak = recovered.length > 0;
    const primaryHiddenCount = primary.flat().filter(Boolean).length;
    const rowTotalsHiddenCount = rowTotalHidden.filter(Boolean).length;
    const colTotalsHiddenCount = colTotalHidden.filter(Boolean).length;
    const suppressed = primaryHiddenCount + rowTotalsHiddenCount + colTotalsHiddenCount;
    const target = { row: 0, col: 1, value: COUNTS[0][1] };
    return {
      k,
      complementary: comp,
      display,
      primary,
      rowTotals,
      colTotals,
      hiddenRows,
      hiddenCols,
      rowTotalHidden,
      colTotalHidden,
      directLeaks,
      recovered,
      leak,
      primaryHiddenCount,
      rowTotalsHiddenCount,
      colTotalsHiddenCount,
      suppressed,
      target
    };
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

  const api = { LAYERS, USERS, ACTIONS, COUNTS, ROW_LABELS, COL_LABELS, TOOL_NUMBERS, seeded, guardrailRun, syntheticRows, accessView, suppression, numericCheck };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GuardrailsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
