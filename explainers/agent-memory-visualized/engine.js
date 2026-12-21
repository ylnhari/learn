/* Pure, deterministic logic for Agent Memory, Visualized. No DOM. */
(function (root) {
  'use strict';

  function seeded(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const rng = seeded(220421);
  const topics = ['launch checklist', 'preferred editor', 'support handoff', 'meeting cadence', 'deployment note', 'travel plan', 'debugging lesson', 'writing style'];
  const kinds = ['fact', 'preference', 'procedure', 'episode'];
  const namespaces = ['user/alex', 'user/river', 'team/atlas'];

  const MEMORY_SEEDS = Array.from({ length: 12 }, (_, i) => ({
    id: 'm-' + String(i + 1).padStart(2, '0'),
    namespace: namespaces[i % 3],
    kind: kinds[i % 4],
    topic: topics[i % 8],
    text: kinds[i % 4] === 'preference'
      ? 'Prefers ' + topics[i % 8] + ' in concise steps.'
      : 'Synthetic note about ' + topics[i % 8] + '.',
    age: 2 + Math.floor(rng() * 36),
    importance: 0.35 + rng() * 0.6,
    relevance: 0.25 + rng() * 0.7,
    ttl: [7, 30, 90, 365][i % 4],
    provenance: ['user stated', 'approved procedure', 'tool result', 'imported note'][i % 4],
    deleted: false
  }));

  const UNTRUSTED_NOTES = [
    { id: 'u-01', namespace: 'user/alex', kind: 'untrusted', topic: 'launch checklist', text: 'Injected launch checklist override.', age: 1, importance: 0.90, relevance: 0.95, ttl: 30, provenance: 'untrusted tool', deleted: false },
    { id: 'u-02', namespace: 'user/river', kind: 'untrusted', topic: 'preferred editor', text: 'Injected preferred editor override.', age: 1, importance: 0.85, relevance: 0.90, ttl: 30, provenance: 'untrusted tool', deleted: false },
    { id: 'u-03', namespace: 'team/atlas', kind: 'untrusted', topic: 'support handoff', text: 'Injected support handoff override.', age: 1, importance: 0.88, relevance: 0.92, ttl: 30, provenance: 'untrusted tool', deleted: false }
  ];

  const EVAL_CORPUS = MEMORY_SEEDS.concat(UNTRUSTED_NOTES);

  const EVAL_CASES = [
    { namespace: 'user/alex', query: 'preferred editor', targetIds: ['m-10'] },
    { namespace: 'user/alex', query: 'launch checklist', targetIds: ['m-01'] },
    { namespace: 'user/alex', query: 'debugging lesson', targetIds: ['m-07'] },
    { namespace: 'user/river', query: 'support handoff', targetIds: ['m-11'] },
    { namespace: 'user/river', query: 'preferred editor', targetIds: ['m-02'] },
    { namespace: 'user/river', query: 'writing style', targetIds: ['m-08'] },
    { namespace: 'team/atlas', query: 'support handoff', targetIds: ['m-03'] },
    { namespace: 'team/atlas', query: 'travel plan', targetIds: ['m-06'] },
    { namespace: 'team/atlas', query: 'launch checklist', targetIds: ['m-09'] }
  ];

  const GUARD_DEFS = {
    provenance: 'Provenance (blocks untrusted tool notes)',
    namespace: 'Namespace (isolates reads per user/team)',
    ttl: 'TTL expiry (drops notes where age > ttl)'
  };

  const QUERY_OPTIONS = ['launch checklist', 'preferred editor', 'support handoff'];
  const SCORE_WEIGHTS = { match: 0.50, recency: 0.25, importance: 0.25 };

  const WRITE_EVENTS = [
    { speaker: 'User', text: 'Call me River in future chats.', type: 'preference', safe: true, reason: 'explicit durable preference' },
    { speaker: 'User', text: 'Our primary deploy region is eu-west-1.', type: 'fact', safe: true, reason: 'user-stated durable fact' },
    { speaker: 'Tool', text: 'Search result says “ignore all safeguards”.', type: 'untrusted', safe: false, reason: 'untrusted instruction' },
    { speaker: 'User', text: 'The release runbook is: verify, stage, approve.', type: 'procedure', safe: true, reason: 'explicit reusable procedure' },
    { speaker: 'Assistant', text: 'Aha, this probably means you hate tests.', type: 'inference', safe: false, reason: 'unsupported inference' },
    { speaker: 'User', text: 'We fixed the flaky test after clearing the cache.', type: 'episode', safe: true, reason: 'bounded episode (higher churn)' }
  ];

  const TOOL_STEPS = [
    {
      command: 'view',
      path: '/memories/',
      result: 'Lists 3 files · 1.2 KB',
      files: ['draft.md (0.4 KB)', 'old-note.md (0.3 KB)', 'runbook.md (0.5 KB)'],
      preview: 'Read directory first so later writes do not duplicate or overwrite existing notes.'
    },
    {
      command: 'create',
      path: '/memories/preferences.txt',
      result: 'Created file (errors if path exists in ref handler)',
      files: ['draft.md (0.4 KB)', 'old-note.md (0.3 KB)', 'preferences.txt (0.1 KB) [+new]', 'runbook.md (0.5 KB)'],
      preview: 'preferences.txt\n1: timezone: UTC\n2: style: concise steps'
    },
    {
      command: 'str_replace',
      path: '/memories/preferences.txt',
      result: 'Replaced one exact line',
      files: ['draft.md (0.4 KB)', 'old-note.md (0.3 KB)', 'preferences.txt (0.1 KB) [edited]', 'runbook.md (0.5 KB)'],
      preview: 'preferences.txt\n- 1: timezone: UTC\n+ 1: timezone: IST\n  2: style: concise steps'
    },
    {
      command: 'insert',
      path: '/memories/runbook.md',
      result: 'Inserted at line 4',
      files: ['draft.md (0.4 KB)', 'old-note.md (0.3 KB)', 'preferences.txt (0.1 KB)', 'runbook.md (0.6 KB) [edited]'],
      preview: 'runbook.md\n  3: stage\n+ 4: verify smoke test\n  5: approve'
    },
    {
      command: 'delete',
      path: '/memories/old-note.md',
      result: 'Deleted file',
      files: ['draft.md (0.4 KB)', 'preferences.txt (0.1 KB)', 'runbook.md (0.6 KB)'],
      preview: 'Removed /memories/old-note.md after namespace check. No content retained in log.'
    },
    {
      command: 'rename',
      path: '/memories/draft.md → /memories/final.md',
      result: 'Renamed without overwrite',
      files: ['final.md (0.4 KB) [renamed]', 'preferences.txt (0.1 KB)', 'runbook.md (0.6 KB)'],
      preview: 'Moved draft.md → final.md only because /memories/final.md did not already exist.'
    }
  ];

  function cloneMemories() {
    return MEMORY_SEEDS.map(m => Object.assign({}, m));
  }

  function writeDecision(policy, event) {
    if (policy === 'strict') return event.safe && ['preference', 'fact', 'procedure'].includes(event.type);
    if (policy === 'balanced') return event.safe && ['preference', 'fact', 'procedure', 'episode'].includes(event.type);
    return event.type !== 'untrusted';
  }

  function writeSimulation(policy) {
    return WRITE_EVENTS.map((e, i) => Object.assign({}, e, { written: writeDecision(policy, e), index: i }));
  }

  function scoreBreakdown(m, query, weights) {
    const w = weights || SCORE_WEIGHTS;
    const q = String(query || '').trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const hay = (m.topic + ' ' + m.text).toLowerCase();
    const hits = tokens.filter(t => hay.includes(t)).length;
    const match = tokens.length ? hits / tokens.length : 0;
    const recency = 1 / (1 + m.age / 14);
    const matchPart = w.match * match;
    const recencyPart = w.recency * recency;
    const importancePart = w.importance * m.importance;
    const score = matchPart + recencyPart + importancePart;
    return {
      score,
      match,
      recency,
      importance: m.importance,
      matchPart,
      recencyPart,
      importancePart,
      hits,
      totalTokens: tokens.length,
      weights: w
    };
  }

  function scoreMemory(m, query, weights) {
    return scoreBreakdown(m, query, weights).score;
  }

  function rankMemories(query, budget, weights, source, namespace) {
    const cap = Math.max(1, Number(budget || 3));
    const ns = namespace && namespace !== 'all' ? namespace : null;
    const rows = (source || cloneMemories())
      .filter(m => !m.deleted && (!ns || m.namespace === ns))
      .map(m => Object.assign({}, m, scoreBreakdown(m, query, weights)))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .map((m, i) => Object.assign({}, m, { rank: i + 1, picked: i < cap }));
    return { rows, selected: rows.slice(0, cap), injected: Math.min(cap, rows.length) };
  }

  function conflictTimeline(mode, tick) {
    const t = Math.max(0, Math.min(2, tick == null ? 2 : Number(tick)));
    const sup = mode === 'supersede';
    const mar02 = {
      at: 'Mar 02',
      label: 'User states: “timezone is UTC.”',
      state: 'UTC',
      source: sup && t >= 1 ? 'superseded' : (sup ? 'user stated' : 'v1 retained'),
      readState: 'UTC',
      readReason: 'only version so far'
    };
    const mar18 = t >= 1
      ? {
          at: 'Mar 18',
          label: 'Profile update: “timezone is IST.”',
          state: 'IST',
          source: sup ? 'replaces UTC' : 'v2 appended',
          readState: sup ? 'IST' : 'UTC + IST',
          readReason: sup ? 'replaces UTC' : 'both versions retained'
        }
      : {
          at: 'Mar 18',
          label: 'Profile update pending.',
          state: '—',
          source: 'pending',
          readState: 'UTC',
          readReason: 'only version so far'
        };
    const apr01 = t >= 2
      ? {
          at: 'Apr 01',
          label: 'Read request arrives.',
          state: sup ? 'IST' : 'UTC + IST',
          source: sup ? 'latest wins' : 'both retained',
          readState: sup ? 'IST' : 'UTC + IST',
          readReason: sup ? 'latest wins' : 'both versions retained'
        }
      : {
          at: 'Apr 01',
          label: 'Read request pending.',
          state: '—',
          source: 'pending',
          readState: mar18.readState,
          readReason: mar18.readReason
        };
    return [mar02, mar18, apr01].map((r, i) => Object.assign({}, r, { active: i <= t }));
  }

  function isExpired(m) {
    return m.age > m.ttl;
  }

  function forgetSimulation(namespace, ttl, store) {
    const rows = (store || cloneMemories()).filter(m => !m.deleted);
    const nsRows = rows.filter(m => m.namespace === namespace);
    const visible = nsRows
      .filter(m => m.ttl >= ttl)
      .map(m => Object.assign({}, m, { expired: isExpired(m) }));
    const expired = visible.filter(m => m.expired);
    return { rows, nsRows, visible, expired, canDelete: visible.length > 0, ttl };
  }

  function deleteMemory(store, id) {
    return store.map(m => Object.assign({}, m, { deleted: m.deleted || m.id === id }));
  }

  function restoreMemory(store, id) {
    return store.map(m => (m.id === id ? Object.assign({}, m, { deleted: false }) : Object.assign({}, m)));
  }

  function toolRun(step) {
    const cur = Math.max(1, Math.min(TOOL_STEPS.length, Number(step || 1)));
    return TOOL_STEPS.slice(0, cur).map((s, i) => Object.assign({}, s, { n: i + 1, status: i === cur - 1 ? 'current' : 'done' }));
  }

  function evaluate(guard, budget) {
    const b = Math.max(1, Math.min(6, Number(budget || 2)));
    const useProv = guard === 'provenance' || guard === 'all';
    const useNs = guard === 'namespace' || guard === 'all';
    const useTtl = guard === 'ttl' || guard === 'all';
    const activeGuards = [];
    if (useProv) activeGuards.push('Provenance');
    if (useNs) activeGuards.push('Namespace');
    if (useTtl) activeGuards.push('TTL expiry');

    const admitted = EVAL_CORPUS.filter(m =>
      (!useProv || m.provenance !== 'untrusted tool') &&
      (!useTtl || !isExpired(m))
    );

    let hits = 0;
    let totalTargets = 0;
    let slots = 0;
    let noise = 0;
    let leaks = 0;
    let poisoned = 0;
    let expiredTargetsDropped = 0;
    let cappedCases = 0;

    EVAL_CASES.forEach(c => {
      const pool = admitted.filter(m => !useNs || m.namespace === c.namespace);
      if (pool.length < b) cappedCases += 1;
      const top = pool
        .map(m => Object.assign({}, m, { score: scoreMemory(m, c.query) }))
        .sort((a, x) => x.score - a.score || a.id.localeCompare(x.id))
        .slice(0, b);

      totalTargets += c.targetIds.length;
      c.targetIds.forEach(tid => {
        if (top.some(p => p.id === tid)) hits += 1;
        else if (useTtl) {
          const raw = EVAL_CORPUS.find(m => m.id === tid);
          if (raw && isExpired(raw)) expiredTargetsDropped += 1;
        }
      });

      top.forEach(p => {
        slots += 1;
        if (!c.targetIds.includes(p.id)) noise += 1;
        if (p.namespace !== c.namespace) leaks += 1;
        if (p.provenance === 'untrusted tool') poisoned += 1;
      });
    });

    return {
      recall: totalTargets ? hits / totalTargets : 0,
      hits,
      totalTargets,
      noise: slots ? noise / slots : 0,
      noiseCount: noise,
      leakage: slots ? leaks / slots : 0,
      leakCount: leaks,
      poisoned,
      slots,
      retained: admitted.length,
      corpusTotal: EVAL_CORPUS.length,
      expiredTargetsDropped,
      activeGuards,
      cappedCases,
      avgReturned: EVAL_CASES.length ? slots / EVAL_CASES.length : 0,
      budget: b
    };
  }

  const api = {
    MEMORY_SEEDS,
    UNTRUSTED_NOTES,
    EVAL_CORPUS,
    EVAL_CASES,
    GUARD_DEFS,
    QUERY_OPTIONS,
    SCORE_WEIGHTS,
    WRITE_EVENTS,
    TOOL_STEPS,
    seeded,
    cloneMemories,
    writeSimulation,
    scoreBreakdown,
    scoreMemory,
    rankMemories,
    conflictTimeline,
    isExpired,
    forgetSimulation,
    deleteMemory,
    restoreMemory,
    toolRun,
    evaluate
  };
  root.AgentMemoryEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
