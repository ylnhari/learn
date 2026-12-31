/* Original synthetic Northstar Marketplace simulations. No requests, dependencies, or real data. */
(() => {
  'use strict';

  const q = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const num = (v, d = 1) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => `${num(100 * v, d)}%`;
  const sum = a => a.reduce((s, v) => s + v, 0);
  const quantile = (a, p) => [...a].sort((x, y) => x - y)[Math.max(0, Math.ceil(p * a.length) - 1)];
  const sigmoid = a => 1 / (1 + Math.exp(-a));
  const bce = (y, p) => -y * Math.log(Math.max(1e-12, p)) - (1 - y) * Math.log(Math.max(1e-12, 1 - p));
  const metrics = (sel, rows) => {
    q(sel).innerHTML = rows
      .map(([value, label, cls]) => `<div class="metric ${cls || ''}"><b>${value}</b><span>${label}</span></div>`)
      .join('');
  };

  SD.setGlossary([
    ['CTCVR', 'ctcvr'],
    ['CTR', 'ctr'],
    ['CVR', 'cvr'],
    ['ESMM', 'esmm'],
    ['BCE', 'bce'],
    ['p99', 'p99'],
    ['QPS', 'qps'],
    ['fan-out', 'fanout'],
    ['calibration', 'calibration'],
    ['propensity', 'propensity'],
    ['censoring', 'censoring'],
    ['expected value', 'ev']
  ]);

  /* ==================== HERO GLANCE & TRY IT FIRST ==================== */
  SD.glance('#glance', {
    nodes: [
      { id: 'c', label: 'Client', sub: 'req + render', kind: 'client' },
      { id: 'gw', label: 'Gateway', sub: '≤100 ms SLA', kind: 'edge' },
      { id: 'rec', label: 'Recall', sub: '1M → top 500', kind: 'service' },
      { id: 'kv', label: 'Filter + KV', sub: '150 cand.', kind: 'cache' },
      { id: 'rk', label: 'ESMM Rank', sub: 'pCTCVR × V', kind: 'service' },
      { id: 'pol', label: 'Policy', sub: '10 slots', kind: 'service' }
    ],
    edges: [
      { from: 'c', to: 'gw' },
      { from: 'gw', to: 'rec' },
      { from: 'rec', to: 'kv' },
      { from: 'kv', to: 'rk' },
      { from: 'rk', to: 'pol' }
    ],
    branch: {
      label: 'Event log',
      sub: 'render ack · async',
      kind: 'queue',
      edgeLabel: 'async from Client',
      dashed: true
    },
    caption: 'Final shape: parallel recall and multitask ranking narrow 1M items to 10 slots inside 100 ms; the client logs render-acknowledged feedback asynchronously.'
  });

  SD.tryfirst('#tryfirst', {
    prompt: 'Before scrolling, sketch a real-time ranking pipeline that narrows 1,000,000 items to 10 slots inside 100 ms p99 — and decide whether it should optimize clicks or expected value.',
    checklist: [
      'Split fast parallel retrieval from heavy ranking so rich models score hundreds, not a million items.',
      'Separate served responses from render-acknowledged impressions so unviewed items never become unclicked negatives.',
      'Model conversion across all impressions (click probability × conversion given click), not clicked rows alone.',
      'Bound feature timeouts with cached defaults while keeping stock and safety eligibility fail-closed.'
    ]
  });

  /* ==================== SECTION 03: CAPACITY ESTIMATOR ==================== */
  const estInputs = [
    { id: 'dau', label: 'Daily active users', min: 100000, max: 5000000, step: 100000, value: 500000 },
    { id: 'requests', label: 'Requests / user / day', min: 2, max: 30, step: 2, value: 10 },
    { id: 'peak', label: 'Peak / average traffic', min: 1.5, max: 6, step: 0.5, value: 3.5 },
    { id: 'days', label: 'Event retention (days)', min: 7, max: 90, step: 1, value: 30 },
    { id: 'row', label: 'Bytes / exposure event', min: 200, max: 1000, step: 50, value: 500, fmt: SD.fmt.bytes },
    { id: 'response', label: 'Bytes / response', min: 500, max: 6000, step: 250, value: 1500, fmt: SD.fmt.bytes },
    { id: 'items', label: 'Eligible catalog items', min: 200000, max: 5000000, step: 200000, value: 1000000 },
    { id: 'hot', label: 'Hot item fraction', min: 0.05, max: 0.30, step: 0.05, value: 0.10, fmt: v => pct(v, 0) },
    { id: 'feature', label: 'Bytes / feature record', min: 256, max: 2048, step: 128, value: 512, fmt: SD.fmt.bytes },
    { id: 'capacity', label: 'Assumed QPS / server', min: 50, max: 1000, step: 50, value: 200 }
  ];

  const estimate = v => {
    const qps = (v.dau * v.requests) / 86400;
    const peak = qps * v.peak;
    return {
      qps,
      peak,
      storage: v.dau * v.requests * 10 * v.row * v.days,
      bandwidth: peak * v.response,
      cache: v.items * v.hot * v.feature,
      servers: Math.ceil(peak / v.capacity)
    };
  };

  const estValues = () => Object.fromEntries(estInputs.map((x, i) => [x.id, +all('#est input')[i].value]));

  SD.estimator('#est', {
    svg: '#est-svg',
    inputs: estInputs,
    outputs: [
      {
        label: 'Average QPS',
        f: v => estimate(v).qps,
        fmt: 'qps',
        formula: 'DAU × requests ÷ 86,400',
        decision: x => ({
          text: x > 250 ? 'Run active-active across zones from day one' : 'Single primary region with warm standby suffices',
          flag: x > 250
        })
      },
      {
        label: 'Peak QPS',
        f: v => estimate(v).peak,
        fmt: 'qps',
        formula: 'average QPS × peak factor',
        warn: x => x > 2000,
        decision: x => ({
          text: x > 2000 ? 'Add admission control, load shedding, and retry budget' : 'Standard autoscaling absorbs bursts with bounded queues',
          flag: x > 2000
        })
      },
      {
        label: 'Event log storage',
        f: v => estimate(v).storage,
        fmt: 'bytes',
        formula: 'DAU × requests × 10 slots × event bytes × days',
        decision: x => ({
          text: x > 5e12 ? 'Tier cold logs to object storage after 14d (×3 replication)' : 'Keep full window in hot columnar storage (×3 replication)',
          flag: x > 5e12
        })
      },
      {
        label: 'Peak egress / s',
        f: v => estimate(v).bandwidth,
        fmt: 'bytes_s',
        formula: 'peak QPS × response bytes',
        decision: x => ({
          text: x > 5e6 ? 'Compress slate responses and trim debug metadata' : 'Plain JSON slate stays inside standard NIC headroom',
          flag: x > 5e6
        })
      },
      {
        label: 'Hot feature cache',
        f: v => estimate(v).cache,
        fmt: 'bytes',
        formula: 'items × hot fraction × feature bytes',
        decision: x => ({
          text: x > 5e8 ? 'Shard online KV cache and add L1 in-process RAM cache' : 'Hot feature working set fits inside one replicated KV node',
          flag: x > 5e8
        })
      },
      {
        label: 'Serving instances',
        f: v => estimate(v).servers,
        fmt: 'num',
        formula: 'ceil(peak QPS ÷ assumed QPS/server)',
        warn: x => x > 25,
        decision: x => ({
          text: x > 25 ? 'Split recall and ranker pools with blue-green rollouts' : 'Run co-located serving pool with N+1 redundancy',
          flag: x > 25
        })
      }
    ]
  });

  all('#est input').forEach((el, i) => {
    el.id = `est-${estInputs[i].id}`;
  });

  function syncEst() {
    const v = estValues();
    const r = estimate(v);
    q('#scale-summary').innerHTML =
      `<span class="badge t-derived">Derived</span> ${num(r.qps)} avg QPS; ${num(r.peak)} peak QPS; ` +
      `${SD.fmt.bytes(r.storage)} raw events; ${SD.fmt.bytes(r.cache)} hot cache; ` +
      `${r.servers} serving instance${r.servers === 1 ? '' : 's'} before N+1 redundancy.`;
  }

  all('#est input').forEach(el => el.addEventListener('input', () => {
    syncEst();
    renderFunnel();
    renderMini('scale');
  }));
  q('#est-reset').onclick = () => {
    all('#est input').forEach((el, i) => {
      el.value = estInputs[i].value;
      el.dispatchEvent(new Event('input'));
    });
  };
  syncEst();

  /* ==================== SECTION 06: ARCHITECTURE DIAGRAM ==================== */
  const archSpec = {
    viewBox: [900, 440],
    controls: '#arch-ctl',
    note: '#arch-note',
    nodes: [
      { id: 'client', label: 'Client', sub: 'render + acknowledge', x: 20, y: 30, w: 155, h: 62, kind: 'client' },
      { id: 'serve', label: 'Serving gateway', sub: 'admit + orchestrate', x: 225, y: 30, w: 165, h: 62, kind: 'service' },
      { id: 'recall', label: 'Recall branches', sub: 'fan-out + merge', x: 440, y: 30, w: 165, h: 62, kind: 'service' },
      { id: 'feature', label: 'Online features', sub: 'batched KV + timeout', x: 695, y: 30, w: 185, h: 62, kind: 'store' },
      { id: 'policy', label: 'Policy + eligibility', sub: 'EV + cap + fail-closed', x: 225, y: 160, w: 165, h: 62, kind: 'service' },
      { id: 'rank', label: 'Multitask ranker', sub: 'pCTR × pCVR × V', x: 440, y: 160, w: 165, h: 62, kind: 'service' },
      { id: 'log', label: 'Durable event log', sub: 'event_id dedup', x: 20, y: 295, w: 155, h: 62, kind: 'queue' },
      { id: 'train', label: 'Join + PIT train', sub: 'mature labels', x: 355, y: 295, w: 175, h: 62, kind: 'worker' },
      { id: 'model', label: 'Versioned snapshots', sub: 'models + index', x: 695, y: 295, w: 185, h: 62, kind: 'store' }
    ],
    edges: [
      { from: 'client', to: 'serve' },
      { from: 'serve', to: 'recall' },
      { from: 'recall', to: 'feature' },
      { from: 'feature', to: 'rank' },
      { from: 'rank', to: 'policy' },
      { from: 'policy', to: 'client' },
      { from: 'serve', to: 'policy', dashed: true },
      { from: 'client', to: 'log', dashed: true },
      { from: 'log', to: 'train' },
      { from: 'train', to: 'model' },
      { from: 'model', to: 'feature', dashed: true }
    ],
    flows: [
      {
        name: 'Live read',
        steps: [
          { from: 'client', to: 'serve', label:'Admit',meta: ['≤ 100 ms p99', 'limit: 10'], note: 'Admit the recommendation request only if queue depth and remaining deadline allow.' },
          { from: 'serve', to: 'recall', label:'Recall',meta: ['1M → K=500', '2 ms merge'], note: 'Fan out to parallel retrieval branches; merge, deduplicate, and keep top K candidates.' },
          { from: 'recall', to: 'feature', label:'Features',meta: ['Filter 2 ms', '30 ms timeout'], note: 'Filter obvious restrictions, then batch online feature lookups under a strict timeout.' },
          { from: 'feature', to: 'rank', label:'Score',meta: ['150 scored (30% of K=500)', 'batch 64'], note: 'Score pCTR and pCVR|click; compute pCTCVR = pCTR × pCVR|click and stamp model version.' },
          { from: 'rank', to: 'policy', label:'Re-rank',meta: ['policy 2 ms', '10 slots'], note: 'Sort by expected value, apply category caps, and recheck authoritative eligibility.' },
          { from: 'policy', to: 'client', label:'Return 10',meta: ['10 slots', '1,500 B resp.'], note: 'Return 10 slots and impression IDs; only rendered slots become exposure events.' }
        ]
      },
      {
        name: 'Durable feedback',
        steps: [
          { from: 'client', to: 'log', label:'Log events',meta: ['500 B/event', '202 Accepted'], note: 'Append render_ack, click, and conversion events with unique event_id; ack 202 after durable write.' },
          { from: 'log', to: 'train', label:'Join labels',meta: ['event_id dedup', 'PIT label join'], note: 'Deduplicate by event_id, join on impression_id, and mature conversion labels using point-in-time joins.' },
          { from: 'train', to: 'model', label:'Publish',meta: ['rank-v14'], note: 'Validate calibration on temporal holdouts and publish a versioned model + index bundle.' },
          { from: 'model', to: 'feature', label:'Roll out',meta: ['512 B/record'], note: 'Roll out updated feature tables and scorer weights asynchronously without blocking live reads.' }
        ]
      },
      {
        name: 'Feature timeout fallback',
        steps: [
          { from: 'client', to: 'serve', label:'Request',meta: ['≤ 100 ms p99'], note: 'Request arrives during a feature-store latency spike.' },
          { from: 'serve', to: 'recall', label:'Recall',meta: ['K=500', '2 ms merge'], note: 'Bounded recall returns K candidate IDs within budget.' },
          { from: 'recall', to: 'feature', label:'Timeout',meta: ['30 ms timeout'], note: 'Batched feature lookup hits the configured timeout deadline; abort waiting and substitute cached defaults.' },
          { from: 'feature', to: 'rank', label:'Defaults',meta: ['degraded: true'], note: 'Score candidates using versioned fallback defaults and tag response metadata degraded: true.' },
          { from: 'rank', to: 'policy', label:'Eligibility',meta: ['policy 2 ms'], note: 'Authoritative eligibility check still runs; never bypass safety or stock gates.' },
          { from: 'policy', to: 'client', label:'Safe slate',meta: ['10 slots', '≤ 100 ms'], note: 'Serve a safe degraded slate within the 100 ms SLA rather than timing out.' }
        ]
      }
    ]
  };
  const arch = SD.arch('#arch-svg', archSpec);
  q('#arch-reset').onclick = () => {
    const first = q('#arch-ctl .seg button');
    if (first) first.click();
    else arch.setFlow(0);
  };

  /* ==================== SHARED BUILD-UP ARCHITECTURE (SECTIONS 02–09) ==================== */
  const buildSpec = {
    viewBox: [760, 400],
    label: 'Northstar real-time ranking architecture build-up across sections 02 to 09',
    nodes: [
      { id: 'client', label: 'Client', sub: 'request + render', x: 28, y: 22, w: 164, h: 50, kind: 'client' },
      { id: 'serve', label: 'Gateway', sub: 'admit + rate cap', x: 298, y: 22, w: 164, h: 50, kind: 'edge' },
      { id: 'policy', label: 'Policy + gate', sub: 'EV · cap · stock', x: 568, y: 22, w: 164, h: 50, kind: 'service' },
      { id: 'log', label: 'Event log', sub: 'dedup events', x: 28, y: 124, w: 164, h: 50, kind: 'queue' },
      { id: 'recall', label: 'Recall shards', sub: 'parallel ANN', x: 298, y: 124, w: 164, h: 50, kind: 'service' },
      { id: 'rank', label: 'ESMM ranker', sub: 'pCTR × pCVR × V', x: 568, y: 124, w: 164, h: 50, kind: 'service' },
      { id: 'pit', label: 'PIT store', sub: 'mature joins', x: 28, y: 226, w: 164, h: 50, kind: 'store' },
      { id: 'replica', label: 'Hot L1 cache', sub: 'shard replicas', x: 298, y: 226, w: 164, h: 50, kind: 'cache' },
      { id: 'feat', label: 'Feature KV', sub: 'online multi-get', x: 568, y: 226, w: 164, h: 50, kind: 'store' },
      { id: 'model', label: 'ESMM trainer', sub: 'versioned bundle', x: 28, y: 328, w: 164, h: 50, kind: 'worker' },
      { id: 'fb', label: 'Fallback cache', sub: 'degraded defaults', x: 568, y: 328, w: 164, h: 50, kind: 'cache' }
    ],
    edges: [
      { from: 'client', to: 'serve', label: 'HTTPS' },
      { from: 'serve', to: 'recall', label: 'fan-out' },
      { from: 'client', to: 'log', label: 'events', dashed: true },
      { from: 'log', to: 'pit', label: 'dedup' },
      { from: 'recall', to: 'rank', label: 'top K' },
      { from: 'rank', to: 'feat', label: 'lookup' },
      { from: 'rank', to: 'policy', label: 'scores' },
      { from: 'policy', to: 'serve', label: '10 slots' },
      { from: 'pit', to: 'model', label: 'PIT join' },
      { from: 'replica', to: 'recall', label: 'L1 hit', dashed: true },
      { from: 'replica', to: 'feat', label: 'hot keys', dashed: true },
      { from: 'feat', to: 'fb', label: 'timeout', dashed: true },
      { from: 'model', to: 'fb', label: 'defaults', dashed: true }
    ],
    stages: [
      { id: 'requirements', label: 'Requirements', adds: ['client', 'serve', 'client>serve'], note: 'Section 02: client requests 10 eligible slots under a 100 ms server p99 target.' },
      { id: 'estimates', label: 'Estimates', adds: ['recall', 'serve>recall'], note: 'Section 03: peak QPS and 1M catalog items size the parallel retrieval tier.' },
      { id: 'api', label: 'API', adds: ['log', 'client>log'], note: 'Section 04: only render-acknowledged exposures write to the event log with unique IDs.' },
      { id: 'data', label: 'Data', adds: ['pit', 'feat', 'log>pit'], note: 'Section 05: split offline point-in-time history, online batched features, and authoritative stock/safety state (checked at the policy gate).' },
      { id: 'architecture', label: 'Architecture', adds: ['rank', 'policy', 'recall>rank', 'rank>feat', 'rank>policy', 'policy>serve'], note: 'Section 06: connect multitask scoring, policy caps, and authoritative eligibility into the live read loop, returning 10 slots through the gateway.' },
      { id: 'deep-dive', label: 'Deep dive', adds: ['model', 'pit>model'], note: 'Section 07: train pCTR and pCTCVR jointly over the entire impression space and publish versioned bundles.' },
      { id: 'scaling', label: 'Scaling', adds: ['replica', 'replica>recall', 'replica>feat'], note: 'Section 08: add L1 hot caches and zone-local shard replicas to absorb 10×–100× load without tail blowups.' },
      { id: 'failures', label: 'Failures', adds: ['fb', 'feat>fb', 'model>fb'], note: 'Section 09: bound feature timeouts with versioned fallback defaults while eligibility fails closed.' }
    ],
    ghost: true
  };
  SD.buildup('#buildup-arch', Object.assign({}, buildSpec, { initial: 'architecture' }));
  SD.buildup.at('#bu-req', buildSpec, 'requirements');
  SD.buildup.at('#bu-est', buildSpec, 'estimates');
  SD.buildup.at('#bu-api', buildSpec, 'api');
  SD.buildup.at('#bu-data', buildSpec, 'data');
  SD.buildup.at('#bu-deep', buildSpec, 'deep-dive');
  SD.buildup.at('#bu-scale', buildSpec, 'scaling');
  SD.buildup.at('#bu-fail', buildSpec, 'failures');

  /* ==================== HELPERS FOR SLIDERS ==================== */
  function controls(sel, prefix, defs, render) {
    q(sel).innerHTML = defs.map(([id, label, values, index, format]) =>
      `<label for="${prefix}-${id}">${label}<output id="${prefix}-${id}-value">${format(values[index])}</output>` +
      `<input id="${prefix}-${id}" type="range" min="0" max="${values.length - 1}" step="1" value="${index}"></label>`
    ).join('');
    defs.forEach(([id, _l, values, _idx, format]) => {
      q(`#${prefix}-${id}`).oninput = () => {
        q(`#${prefix}-${id}-value`).textContent = format(values[+q(`#${prefix}-${id}`).value]);
        render();
      };
    });
  }
  const values = (prefix, defs) => Object.fromEntries(defs.map(([id, _l, vs]) => [id, vs[+q(`#${prefix}-${id}`).value]]));
  function setControls(prefix, defs, indices) {
    defs.forEach(([id, _l, vs, initial, format], i) => {
      const idx = indices ? indices[i] : initial;
      q(`#${prefix}-${id}`).value = idx;
      q(`#${prefix}-${id}-value`).textContent = format(vs[idx]);
    });
  }

  /* ==================== SIMULATION 1: FUNNEL & TRACE TAIL LATENCY ==================== */
  const funnelDefs = [
    ['qps', 'Requests / second', [50, 150, 300, 500, 800, 1200, 2000], 1, v => num(v, 0)],
    ['k', 'Retrieval K', [100, 200, 300, 400, 500, 600, 800, 1000], 4, v => num(v, 0)],
    ['timeout', 'Feature timeout (ms)', [10, 15, 20, 25, 30, 40, 50, 60], 4, v => num(v, 0)],
    ['batch', 'Ranker batch size', [16, 32, 64, 128], 2, v => num(v, 0)],
    ['branches', 'Parallel recall branches', [1, 2, 3, 4], 0, v => num(v, 0)]
  ];

  function simulateFunnel(v) {
    const rand = mulberry32(104729);
    const exp = s => -Math.log(1 - rand()) * s;
    const traces = [];
    for (let i = 0; i < 2000; i++) {
      const queue = exp(v.qps / 150);
      // Always draw 4 branches so common random numbers isolate branch-count tail amplification.
      const allBranches = Array.from({ length: 4 }, () => 8 + v.k / 100 + exp(6) + (rand() < 0.03 ? 35 : 0));
      const branches = allBranches.slice(0, v.branches);
      const recall = Math.max(...branches) + 2;
      const singleBranchRecall = allBranches[0] + 2;
      const rawFeature = 4 + exp(16);
      const feature = Math.min(v.timeout, rawFeature);
      const rank = 4 + Math.ceil((0.3 * v.k) / v.batch) * 2 + v.batch / 32 + exp(3);
      const filter = 2;
      const policy = 2;
      const total = queue + recall + filter + feature + rank + policy;
      const singleBranchTotal = queue + singleBranchRecall + filter + feature + rank + policy;
      traces.push({
        id: i,
        queue,
        branches,
        branch1: allBranches[0],
        recall,
        filter,
        feature,
        rank,
        policy,
        fallback: rawFeature > v.timeout,
        total,
        singleBranchTotal
      });
    }
    const totals = traces.map(t => t.total);
    const singleTotals = traces.map(t => t.singleBranchTotal);
    const naiveP99Sum =
      quantile(traces.map(t => t.queue), 0.99) +
      quantile(traces.map(t => t.branch1), 0.99) + 2 +
      2 +
      quantile(traces.map(t => t.feature), 0.99) +
      quantile(traces.map(t => t.rank), 0.99) +
      2;

    const sortedIdx = traces.map((t, i) => [t.total, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    return {
      traces,
      p50: quantile(totals, 0.50),
      p95: quantile(totals, 0.95),
      p99: quantile(totals, 0.99),
      singleBranchP99: quantile(singleTotals, 0.99),
      naiveP99Sum,
      miss: totals.filter(x => x > 100).length / 2000,
      fallback: traces.filter(t => t.fallback).length / 2000,
      pickIdx: {
        p50: sortedIdx[Math.ceil(0.50 * 2000) - 1],
        p95: sortedIdx[Math.ceil(0.95 * 2000) - 1],
        p99: sortedIdx[Math.ceil(0.99 * 2000) - 1],
        max: sortedIdx[1999]
      }
    };
  }

  let traceResult;
  let selectedTraceIdx = 0;

  function selectTrace(idx) {
    selectedTraceIdx = Math.max(0, Math.min(1999, idx));
    const sel = q('#trace-id');
    const opt = [...sel.options].find(o => +o.value === selectedTraceIdx);
    if (!opt) {
      let custom = sel.querySelector('option[data-custom="1"]');
      if (!custom) {
        custom = document.createElement('option');
        custom.dataset.custom = '1';
        sel.appendChild(custom);
      }
      custom.value = String(selectedTraceIdx);
      custom.textContent = `Trace #${selectedTraceIdx + 1} (${num(traceResult.traces[selectedTraceIdx].total)} ms)`;
    }
    sel.value = String(selectedTraceIdx);
    traceDetail();
  }

  function histogram() {
    if (!traceResult) return;
    const svg = q('#latency-svg');
    const W = 760, H = 250, left = 44, right = 18, top = 54, bottom = 204;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clear(svg);

    const maxLat = Math.ceil(Math.max(...traceResult.traces.map(t => t.total), 115) / 20) * 20;
    const binWidth = maxLat / 20;
    const bins = Array.from({ length: 20 }, () => []);
    traceResult.traces.forEach((t, i) => {
      const b = Math.min(19, Math.floor((t.total / maxLat) * 20));
      bins[b].push(i);
    });
    const peak = Math.max(1, ...bins.map(b => b.length));
    const plotW = W - left - right;
    const bw = plotW / 20;
    const plotH = bottom - top;

    T(svg, left, 20, 'Simulated whole-request latency distribution (2,000 traces; click/Enter a bar to inspect)', {
      style: 'fill:var(--ink);font-size:12px;font-weight:700'
    });

    bins.forEach((ids, i) => {
      const count = ids.length;
      const bh = (count / peak) * plotH;
      const x = left + i * bw;
      const y = bottom - bh;
      const isOver = (i + 0.5) * binWidth > 100;
      const hasSelected = ids.includes(selectedTraceIdx);
      const fill = isOver ? 'var(--rose)' : 'var(--accent)';
      const stroke = hasSelected ? 'var(--ink)' : 'none';
      const extra = count > 0
        ? {
            rx: 2,
            class: 'hist-bar',
            tabindex: '0',
            role: 'button',
            'aria-label': `${num(i * binWidth, 0)} to ${num((i + 1) * binWidth, 0)} ms: ${count} traces`
          }
        : { rx: 2 };
      const rect = R(svg, x + 1, y, Math.max(2, bw - 3), bh, `fill:${fill};stroke:${stroke};stroke-width:${hasSelected ? 2 : 0}`, extra);
      S('title', null, rect).textContent = `${num(i * binWidth, 0)}–${num((i + 1) * binWidth, 0)} ms: ${count} traces`;
      if (count > 0) {
        const pick = ids[Math.floor(ids.length / 2)];
        const activate = () => {
          selectTrace(pick);
          histogram();
        };
        rect.addEventListener('click', activate);
        rect.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        });
      }
    });

    L(svg, left, bottom, W - right, bottom, 'stroke:var(--muted);stroke-width:1.2');
    [0, maxLat * 0.25, maxLat * 0.5, maxLat * 0.75, maxLat].forEach((x, idx) => {
      const tx = left + (x / maxLat) * plotW;
      const anchor = idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle';
      T(svg, tx, bottom + 18, `${num(x, 0)} ms`, {
        'text-anchor': anchor,
        style: 'fill:var(--muted);font-size:11px'
      });
    });

    // 100 ms SLA line (label on top-level row y=38)
    const sx = left + (100 / maxLat) * plotW;
    L(svg, sx, 44, sx, bottom, 'stroke:var(--rose);stroke-width:2;stroke-dasharray:5 3');
    T(svg, Math.min(W - right - 4, Math.max(left + 72, sx)), 38, '100 ms SLA', {
      'text-anchor': sx > W - 110 ? 'end' : 'middle',
      style: 'fill:var(--rose);font-size:11.5px;font-weight:700'
    });

    // Whole-trace p99 marker (label placed cleanly at bottom-right or offset row y=238 to never collide with SLA label)
    const px = left + (Math.min(maxLat, traceResult.p99) / maxLat) * plotW;
    L(svg, px, 50, px, bottom, 'stroke:var(--amber);stroke-width:2;stroke-dasharray:2 3');
    T(svg, Math.min(W - right - 4, Math.max(left + 60, px)), bottom + 36, `Whole p99: ${num(traceResult.p99)} ms`, {
      'text-anchor': px > W - 130 ? 'end' : px < left + 90 ? 'start' : 'middle',
      style: 'fill:var(--amber);font-size:11.5px;font-weight:700'
    });
  }

  function traceDetail() {
    const t = traceResult.traces[selectedTraceIdx];
    const bList = t.branches.map((x, i) => `b${i + 1}=${num(x)}`).join(', ');
    q('#trace-detail').innerHTML =
      `<div><b>Trace #${t.id + 1}:</b> Recall = max(${bList}) + 2.0 merge = <b>${num(t.recall)} ms</b> (vs. 1-branch ${num(t.branch1 + 2)} ms)</div>` +
      `<div>Total = ${num(t.queue)} queue + ${num(t.recall)} recall + 2.0 filter + ${num(t.feature)} features + ${num(t.rank)} rank + 2.0 policy = <b>${num(t.total)} ms</b></div>` +
      `<div>Feature read: <b>${t.fallback ? 'timed out → cached defaults (degraded: true)' : 'fresh response'}</b></div>`;
  }

  function renderFunnel() {
    if (!q('#f-qps')) return;
    const v = values('f', funnelDefs);
    traceResult = simulateFunnel(v);
    const kept = Math.floor(0.3 * v.k);
    const shown = Math.min(10, kept);

    q('#funnel').innerHTML = [
      [SD.fmt.num(estValues().items), 'Catalog'],
      [num(v.k, 0), `Retrieved (${v.branches}×)`],
      [num(kept, 0), 'Filtered (30%)'],
      [num(kept, 0), 'Scored'],
      [num(shown, 0), 'Policy → shown']
    ].map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');

    metrics('#trace-stats', [
      [`${num(traceResult.p50)} ms`, 'Whole-trace p50'],
      [`${num(traceResult.p95)} ms`, 'Whole-trace p95'],
      [`${num(traceResult.p99)} ms`, 'Whole-trace p99', traceResult.p99 > 100 ? 'bad' : 'good'],
      [`${num(traceResult.naiveP99Sum)} ms`, 'Naive Σ component p99s', 'warn'],
      [pct(traceResult.miss), 'Requests > 100 ms', traceResult.miss > 0.01 ? 'bad' : 'good'],
      [pct(traceResult.fallback), 'Feature fallbacks', traceResult.fallback > 0.2 ? 'warn' : '']
    ]);

    const amp = traceResult.p99 - traceResult.singleBranchP99;
    q('#funnel-compare').innerHTML =
      `<div><b>Parallel tail amplification (${v.branches} branch${v.branches === 1 ? '' : 'es'}):</b> ` +
      `1-branch whole p99 = <b>${num(traceResult.singleBranchP99)} ms</b> → ` +
      `${v.branches}-branch whole p99 = <b>${num(traceResult.p99)} ms</b> (${amp >= 0 ? '+' : ''}${num(amp)} ms).</div>` +
      `<div><b>Why naive component sums mislead:</b> summing independent stage p99s yields <b>${num(traceResult.naiveP99Sum)} ms</b>, ` +
      `ignoring both joint trace correlation and parallel <code>max(branch_1…branch_${v.branches})</code> skew.</div>`;

    histogram();
    traceDetail();

    q('#trace-decision').innerHTML =
      `<b>Failure → decision.</b> ${
        traceResult.p99 > 100
          ? `Simulated whole-trace p99 (${num(traceResult.p99)} ms) breaches the 100 ms SLA. Cap candidate depth K, add admission control, or trim parallel branch fan-out before adding retries.`
          : `Simulated whole-trace p99 (${num(traceResult.p99)} ms) stays within the 100 ms SLA under these synthetic assumptions.`
      } ${pct(traceResult.fallback)} of requests hit the ${v.timeout} ms feature deadline and serve cached defaults.`;
  }

  controls('#funnel-controls', 'f', funnelDefs, renderFunnel);
  q('#trace-id').onchange = () => {
    selectTrace(+q('#trace-id').value);
    histogram();
  };
  all('[data-jump]').forEach(btn => {
    btn.onclick = () => {
      if (!traceResult) return;
      selectTrace(traceResult.pickIdx[btn.dataset.jump]);
      histogram();
    };
  });
  renderFunnel();

  /* ==================== SIMULATION 2: MULTITASK ESMM LAB ==================== */
  const esmmDefs = [
    ['bias', 'Sample selection bias b', [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1], 3, v => num(v, 2)],
    ['delay', 'Conversion delay (hidden d)', [0, 0.1, 0.25, 0.4, 0.6, 0.75], 0, v => pct(v, 0)],
    ['lambda', 'Conversion loss weight λ', [0, 0.25, 0.5, 1, 2, 4], 3, v => num(v, 2)]
  ];

  function simulateESMM(v) {
    const random = mulberry32(2718);
    const groups = [
      { name: 'Accessories', p: 0.2 + 0.15 * v.bias, c: 0.12, n: 400, clicks: 0, truth: 0, observed: 0 },
      { name: 'Gear', p: 0.2 - 0.15 * v.bias, c: 0.55, n: 400, clicks: 0, truth: 0, observed: 0 }
    ];
    let invariantOk = true;
    groups.forEach(g => {
      for (let i = 0; i < g.n; i++) {
        const clicked = random() < g.p;
        const converted = random() < g.c;
        const visible = random() >= v.delay;
        g.clicks += +clicked;
        g.truth += +(clicked && converted);
        g.observed += +(clicked && converted && visible);
      }
      const yc = g.clicks / g.n;
      const yt = g.observed / g.n;
      let a = Math.log(0.2 / 0.8);
      let b = Math.log(0.25 / 0.75);
      const initial = bce(yc, 0.2) + v.lambda * bce(yt, 0.05);
      for (let step = 0; step < 600; step++) {
        const p = sigmoid(a);
        const c = sigmoid(b);
        const joint = p * c;
        if (!(0 <= joint && joint <= p && p <= 1)) invariantOk = false;
        const common = (joint - yt) / (1 - joint);
        a -= 0.4 * ((p - yc) + v.lambda * common * (1 - p));
        b -= 0.4 * v.lambda * common * (1 - c);
      }
      g.ctr = sigmoid(a);
      g.cvr = sigmoid(b);
      g.joint = g.ctr * g.cvr;
      if (!(0 <= g.joint && g.joint <= g.ctr && g.ctr <= 1)) invariantOk = false;
      g.clickedCVR = (g.observed + 1) / (g.clicks + 4);
      g.clickedJoint = yc * g.clickedCVR;
      g.clickLoss = bce(yc, g.ctr);
      g.jointLoss = bce(yt, g.joint);
      g.loss = g.clickLoss + v.lambda * g.jointLoss;
      g.initial = initial;
    });
    return {
      groups,
      invariantOk,
      loss: sum(groups.map(g => g.loss)) / 2,
      initial: sum(groups.map(g => g.initial)) / 2,
      clickLoss: sum(groups.map(g => g.clickLoss)) / 2,
      jointLoss: sum(groups.map(g => g.jointLoss)) / 2
    };
  }

  let esmmResult;

  function renderESMMChart() {
    if (!esmmResult) return;
    const svg = q('#esmm-svg');
    const W = 760, H = 205, left = 195, right = 72;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clear(svg);

    const gs = esmmResult.groups;
    const rows = [];
    gs.forEach(g => {
      rows.push({ label: `${g.name} · True pCTCVR`, val: g.p * g.c, col: 'var(--good)' });
      rows.push({ label: `${g.name} · Clicked-only`, val: g.clickedJoint, col: 'var(--blue)' });
      rows.push({ label: `${g.name} · ESMM`, val: g.joint, col: 'var(--accent)' });
    });

    const maxV = Math.max(0.14, ...rows.map(r => r.val)) * 1.08;
    const plotW = W - left - right;
    T(svg, 12, 18, 'Joint conversion rate per impression (pCTCVR = pCTR × pCVR|click)', {
      style: 'fill:var(--ink);font-size:12px;font-weight:700'
    });

    rows.forEach((r, idx) => {
      const groupGap = idx >= 3 ? 12 : 0;
      const y = 32 + idx * 25 + groupGap;
      const w = Math.max(3, (r.val / maxV) * plotW);
      T(svg, left - 10, y + 14, r.label, {
        'text-anchor': 'end',
        style: 'fill:var(--muted);font-size:11.5px'
      });
      R(svg, left, y + 2, w, 16, `fill:${r.col}`, { rx: 4 });
      T(svg, left + w + 8, y + 14, pct(r.val, 2), {
        style: 'fill:var(--ink);font-size:11.5px;font-weight:700'
      });
    });
  }

  function renderESMM() {
    const v = values('e', esmmDefs);
    esmmResult = simulateESMM(v);
    const gs = esmmResult.groups;
    const maxScale = Math.max(0.15, ...gs.flatMap(g => [g.p * g.c, g.clickedJoint, g.joint])) * 1.1;

    q('#cohort-view').innerHTML = gs.map(g =>
      `<article class="cohort"><h3>${g.name}</h3>` +
      `<p class="small">${g.n} impressions → ${g.clicks} clicks (${pct(g.clicks / g.n)}) → ${g.observed} observed conversions` +
      ` · ${g.truth - g.observed} true conversions hidden by delay</p>` +
      `<div class="bars">${[
        [g.p * g.c, 'True pCTCVR', 'true'],
        [g.clickedJoint, 'Clicked-only product', 'click'],
        [g.joint, 'Entire-space ESMM', '']
      ].map(([p, l, c]) =>
        `<div><div class="bar-label"><span>${l}</span><b>${pct(p, 2)}</b></div>` +
        `<div class="bar-track"><i class="${c}" style="width:${Math.min(100, (100 * p) / maxScale)}%"></i></div></div>`
      ).join('')}</div>` +
      `<p class="small">ESMM: pCTR ${pct(g.ctr)} × pCVR ${pct(g.cvr)} = <b>${pct(g.joint, 2)}</b>` +
      ` · Clicked-only: pCTR ${pct(g.clicks / g.n)} × pCVR ${pct(g.clickedCVR)} = <b>${pct(g.clickedJoint, 2)}</b></p></article>`
    ).join('');

    const clicks = sum(gs.map(g => g.clicks));
    const observed = sum(gs.map(g => g.observed));
    metrics('#esmm-stats', [
      [`${clicks} / 800`, 'Clicked-only training rows'],
      [`${observed} / 800`, 'Observed joint conversions'],
      [num(esmmResult.loss, 4), 'Mean weighted BCE'],
      [esmmResult.invariantOk ? 'PASS' : 'FAIL', '0 ≤ pCTCVR ≤ pCTR ≤ 1', esmmResult.invariantOk ? 'good' : 'bad']
    ]);

    q('#esmm-math').innerHTML =
      `<div><b>L = BCE(y<sub>click</sub>, pCTR) + λ × BCE(y<sub>joint</sub>, pCTR × pCVR)</b></div>` +
      `<div>Mean L = ${num(esmmResult.clickLoss, 4)} + ${num(v.lambda, 2)} × ${num(esmmResult.jointLoss, 4)} = <b>${num(esmmResult.loss, 4)}</b> (init ${num(esmmResult.initial, 4)}).</div>` +
      `<div>Accessories supply <b>${pct(gs[0].clicks / Math.max(1, clicks))}</b> of clicked training rows despite being 50.0% of impressions. ` +
      `${v.lambda === 0 ? 'With λ = 0, the CVR head stays frozen at its 25.0% initialization.' : ''}</div>` +
      `<div>Hand fixture: 0.2 × 0.3 = 0.06; for a clicked conversion at λ = 1, L = −ln(0.2) − ln(0.06) = <b>${num(bce(1, 0.2) + bce(1, 0.06), 6)}</b>.</div>`;

    renderESMMChart();
    refreshLadderPane();
  }

  let ladderPaneRef = null;
  let ladderApiRef = null;
  function paintLadderOption(tier, pane, api) {
    if (!esmmResult) return;
    const gs = esmmResult.groups;
    const acc = gs[0];
    const gear = gs[1];
    const totalClicks = acc.clicks + gear.clicks;
    const observed = acc.observed + gear.observed;
    const hidden = (acc.truth + gear.truth) - observed;
    const delayVal = values('e', esmmDefs).delay;

    if (tier === 'bad') {
      const evBase = rankPolicy('ev', 10);
      const ctrSlate = rankPolicy('ctr', 10);
      const drop = evBase.ev - ctrSlate.ev;
      const dropPct = (1 - ctrSlate.ev / evBase.ev) * 100;
      api.bars({
        label: '12-item slate expected value vs EV optimum',
        max: Math.ceil(evBase.ev),
        unit: ' cr',
        fmt: v => v.toFixed(2),
        series: [
          {
            name: 'CTR-only slate',
            value: ctrSlate.ev,
            tone: 'bad',
            note: `Loses ${num(drop, 2)} credits (−${num(dropPct, 1)}%) as clicky Accessories crowd out Gear.`
          },
          {
            name: 'EV-ranked slate',
            value: evBase.ev,
            tone: 'ok',
            note: 'Reference when calibrated pCTCVR × V is available.'
          }
        ]
      });
      api.bars({
        label: 'Click share bias (50% of impressions each)',
        max: 50,
        unit: '%',
        series: [
          {
            name: 'Accessories clicks',
            value: Number((100 * acc.clicks / Math.max(1, totalClicks)).toFixed(1)),
            tone: 'bad',
            note: `${acc.clicks} of ${totalClicks} clicks — dominates a click-only signal.`
          },
          {
            name: 'Gear clicks',
            value: Number((100 * gear.clicks / Math.max(1, totalClicks)).toFixed(1)),
            tone: 'muted',
            note: `${gear.clicks} of ${totalClicks} clicks despite 55% true CVR|click.`
          }
        ]
      });
      return;
    }

    if (tier === 'good') {
      const gearCvrErr = Math.abs(gear.clickedCVR - gear.c) * 100;
      const accCvrErr = Math.abs(acc.clickedCVR - acc.c) * 100;
      api.bars({
        label: 'Training rows visible to CVR head (800 total impressions)',
        max: 800,
        unit: ' rows',
        series: [
          {
            name: 'Gear clicked rows',
            value: gear.clicks,
            tone: 'bad',
            note: `Only ${gear.clicks} / 400 Gear impressions survive selection.`
          },
          {
            name: 'Accessories rows',
            value: acc.clicks,
            tone: 'warn',
            note: `${acc.clicks} / 400 Accessories impressions.`
          },
          {
            name: 'Unclicked dropped',
            value: 800 - totalClicks,
            tone: 'muted',
            note: 'Discarded instead of training pCTCVR across the full space.'
          }
        ]
      });
      api.bars({
        label: 'Conditional pCVR error vs 3 pp tolerance',
        max: 3,
        unit: ' pp',
        series: [
          {
            name: 'Gear |est − true|',
            value: Number(gearCvrErr.toFixed(1)),
            note: `Clicked-only ${pct(gear.clickedCVR)} vs true ${pct(gear.c)}.`
          },
          {
            name: 'Accessories error',
            value: Number(accCvrErr.toFixed(1)),
            tone: accCvrErr > 3 ? 'bad' : 'accent',
            note: `Clicked-only ${pct(acc.clickedCVR)} vs true ${pct(acc.c)}.`
          }
        ]
      });
      return;
    }

    const accJointErr = Math.abs(acc.joint - acc.p * acc.c) * 100;
    const gearJointErr = Math.abs(gear.joint - gear.p * gear.c) * 100;
    api.bars({
      label: 'Entire-space training coverage (800 total impressions)',
      max: 800,
      unit: ' rows',
      series: [
        {
          name: 'All impressions used',
          value: 800,
          tone: 'ok',
          note: 'Enforces 0 ≤ pCTCVR ≤ pCTR ≤ 1 on every impression.'
        },
        {
          name: 'Observed conversions',
          value: observed,
          tone: delayVal > 0 ? 'warn' : 'accent',
          note: delayVal > 0 ? `${hidden} true conversions hidden by delay d = ${pct(delayVal, 0)}.` : 'All conversions matured in this window.'
        }
      ]
    });
    api.bars({
      label: 'Joint pCTCVR error vs 1.0 pp tolerance (live from sliders)',
      max: 1.0,
      unit: ' pp',
      fmt: v => v.toFixed(2),
      series: [
        {
          name: 'Accessories error',
          value: Number(accJointErr.toFixed(2)),
          tone: accJointErr > 1 ? 'bad' : 'ok',
          note: `ESMM ${pct(acc.joint, 2)} vs true ${pct(acc.p * acc.c, 2)}.`
        },
        {
          name: 'Gear error',
          value: Number(gearJointErr.toFixed(2)),
          tone: gearJointErr > 1 ? 'bad' : 'ok',
          note: `ESMM ${pct(gear.joint, 2)} vs true ${pct(gear.p * gear.c, 2)}.`
        }
      ]
    });
  }

  function refreshLadderPane() {
    if (!ladderPaneRef || !ladderApiRef) return;
    ladderPaneRef.innerHTML = '';
    paintLadderOption(ladderApiRef.tier, ladderPaneRef, ladderApiRef);
  }

  controls('#esmm-controls', 'e', esmmDefs, renderESMM);
  renderESMM();

  SD.ladder('#esmm-ladder', {
    title: 'Deep-dive options: estimating post-click conversion value',
    options: [
      {
        tier: 'bad',
        name: 'CTR-only click proxy',
        approach: 'Rank or value items by click probability alone and skip CVR modeling.',
        sinks: 'High-click Accessories crowd out high-converting Gear, crashing slate value.',
        live: (pane, api) => {
          ladderPaneRef = pane;
          ladderApiRef = api;
          paintLadderOption('bad', pane, api);
        }
      },
      {
        tier: 'good',
        name: 'Clicked-only CVR model',
        approach: 'Train pCVR on clicked impressions only, then multiply by pCTR.',
        sinks: 'Sample selection bias discards unclicked rows and starves low-click Gear.',
        live: (pane, api) => {
          ladderPaneRef = pane;
          ladderApiRef = api;
          paintLadderOption('good', pane, api);
        }
      },
      {
        tier: 'great',
        name: 'Entire-space ESMM',
        approach: 'Train pCTR and pCTCVR = pCTR × pCVR jointly over all impressions.',
        sinksLabel: 'Remaining limit',
        sinks: 'Still cannot recover delayed conversions (d > 0) or remove position bias.',
        pick: true,
        live: (pane, api) => {
          ladderPaneRef = pane;
          ladderApiRef = api;
          paintLadderOption('great', pane, api);
        }
      }
    ]
  });

  /* ==================== SECTION 08: REAL STORY (META ADS) ==================== */
  SD.story('#meta-story', {
    title: 'Shaving retrieval p99 tail latency at Meta Ads',
    source: {
      label: 'Engineering at Meta · Modernizing the Meta Ads Service With an Open-Source Kernel Scheduler',
      href: 'https://engineering.fb.com/2026/07/13/ml-applications/modernizing-the-meta-ads-service-with-an-open-source-kernel-scheduler/'
    },
    date: '13 Jul 2026',
    badge: 'measured',
    numbers: [
      { v: '> 5M/s', l: 'average entry requests (> 400B/day)' },
      { v: '−28%', l: 'retrieval-path service p99 latency' },
      { v: '+1.1%', l: 'weighted ads retrieved and ranked' },
      { v: '3.28 MW', l: 'fleet power savings (derived, launch backtest)' }
    ],
    lesson: 'Reducing p99 tail latency on the retrieval path lets the ranker evaluate more candidates inside the same deadline.'
  });

  /* ==================== SIMULATION 3: RANKING POLICY & EV SANDBOX ==================== */
  const items = [
    ['Bright key clip', 'Accessories', 0.90, 0.015, 6],
    ['Sticker bundle', 'Accessories', 0.85, 0.020, 5],
    ['Pocket compass', 'Accessories', 0.48, 0.160, 18],
    ['Trail mug', 'Accessories', 0.44, 0.180, 22],
    ['Camp lantern', 'Gear', 0.30, 0.300, 80],
    ['Water filter', 'Gear', 0.28, 0.380, 90],
    ['Trail shelter', 'Gear', 0.12, 0.500, 250],
    ['Sleeping quilt', 'Gear', 0.10, 0.550, 280],
    ['Rain shell', 'Apparel', 0.25, 0.320, 100],
    ['Hiking boots', 'Apparel', 0.22, 0.400, 120],
    ['Wool base layer', 'Apparel', 0.20, 0.350, 75],
    ['Sun hat', 'Apparel', 0.35, 0.200, 35]
  ].map(([name, category, ctr, cvr, value], id) => ({
    id,
    name,
    category,
    ctr,
    cvr,
    value,
    ctcvr: ctr * cvr,
    ev: ctr * cvr * value
  }));

  function rankPolicy(policy, cap) {
    const key = policy === 'diverse' ? 'ev' : policy;
    const sorted = [...items].sort((a, b) => b[key] - a[key] || a.id - b.id);
    const slate = [];
    const counts = {};
    sorted.forEach(item => {
      if (slate.length < 10 && (policy !== 'diverse' || (counts[item.category] || 0) < cap)) {
        slate.push(item);
        counts[item.category] = (counts[item.category] || 0) + 1;
      }
    });
    return {
      slate,
      excluded: sorted.filter(i => !slate.includes(i)),
      clicks: sum(slate.map(i => i.ctr)),
      purchases: sum(slate.map(i => i.ctcvr)),
      ev: sum(slate.map(i => i.ev)),
      categories: Object.keys(counts).length
    };
  }

  let policyResult;
  let inspectedItemId = null;

  function renderPolicyChart(r) {
    const svg = q('#policy-svg');
    const W = 760, H = 278, left = 152, mid = 438, right = 68;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clear(svg);

    const ordered = [...r.slate, ...r.excluded];
    const maxEV = Math.max(...items.map(i => i.ev));
    const maxCTR = 1.0;
    const evPlotW = mid - left - 62;
    const ctrPlotW = W - mid - right;

    T(svg, left, 16, 'Expected Value (credits / impression)', { style: 'fill:var(--ink);font-size:11.5px;font-weight:700' });
    T(svg, mid, 16, 'Click probability (pCTR)', { style: 'fill:var(--ink);font-size:11.5px;font-weight:700' });

    ordered.forEach((item, idx) => {
      const y = 26 + idx * 20;
      const inSlate = idx < r.slate.length;
      const active = inspectedItemId === item.id;
      const evW = Math.max(2, (item.ev / maxEV) * evPlotW);
      const ctrW = Math.max(2, (item.ctr / maxCTR) * ctrPlotW);
      const labelTxt = `${inSlate ? `#${idx + 1}` : 'OUT'} ${item.name}`;

      T(svg, left - 8, y + 13, labelTxt, {
        'text-anchor': 'end',
        style: `fill:${inSlate ? 'var(--ink)' : 'var(--muted)'};font-size:11px;font-weight:${active ? 800 : 500}`
      });

      const evRect = R(svg, left, y + 2, evW, 14, `fill:${inSlate ? 'var(--good)' : 'var(--muted)'};opacity:${inSlate ? 1 : 0.45};stroke:${active ? 'var(--ink)' : 'none'};stroke-width:1.5`, {
        rx: 3,
        class: 'hist-bar',
        tabindex: '0',
        role: 'button',
        'aria-label': `${item.name}: ${num(item.ev, 2)} EV credits, ${pct(item.ctr, 0)} CTR, ${inSlate ? 'Slot ' + (idx + 1) : 'Excluded'}`
      });
      T(svg, left + evW + 6, y + 13, num(item.ev, 2), {
        style: `fill:${inSlate ? 'var(--ink)' : 'var(--muted)'};font-size:11px;font-weight:600`
      });

      const ctrRect = R(svg, mid, y + 2, ctrW, 14, `fill:${inSlate ? 'var(--accent)' : 'var(--muted)'};opacity:${inSlate ? 1 : 0.45}`, { rx: 3 });
      T(svg, mid + ctrW + 6, y + 13, pct(item.ctr, 0), {
        style: `fill:${inSlate ? 'var(--ink)' : 'var(--muted)'};font-size:11px;font-weight:600`
      });

      const inspect = () => {
        inspectedItemId = item.id;
        renderPolicy();
      };
      evRect.addEventListener('click', inspect);
      evRect.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inspect();
        }
      });
      ctrRect.addEventListener('click', inspect);
    });
  }

  function renderPolicy() {
    const policy = q('#policy').value;
    const cap = +q('#cap').value;
    policyResult = rankPolicy(policy, cap);
    q('#cap').disabled = policy !== 'diverse';

    const base = rankPolicy('ev', 10);
    const ctr = rankPolicy('ctr', 10);
    const r = policyResult;

    const clickDelta = (r.clicks / base.clicks - 1) * 100;
    const evDelta = (r.ev / base.ev - 1) * 100;
    const ctrClickLift = (ctr.clicks / base.clicks - 1) * 100;
    const ctrEvDrop = (ctr.ev / base.ev - 1) * 100;

    metrics('#policy-stats', [
      [num(r.clicks, 3), 'Expected clicks / slate'],
      [num(r.purchases, 3), 'Expected purchases / slate'],
      [num(r.ev, 2), 'Expected credits / slate', evDelta < -5 ? 'bad' : 'good'],
      [`${r.slate.length} / 10`, 'Slots filled', r.slate.length < 10 ? 'warn' : 'good']
    ]);

    q('#policy-comparison').innerHTML =
      `<div><b>vs. unconstrained EV:</b> clicks <b>${clickDelta >= 0 ? '+' : ''}${num(clickDelta)}%</b>; ` +
      `expected value <b>${evDelta >= 0 ? '+' : ''}${num(evDelta)}%</b>.</div>` +
      `<div><b>CTR-only trap (computed from these 12 items):</b> ranking by clicks lifts clicks by <b>+${num(ctrClickLift)}%</b> ` +
      `while crashing expected value by <b>${num(ctrEvDrop)}%</b> (${num(ctr.ev, 2)} vs. ${num(base.ev, 2)} credits).</div>`;

    q('#slate').innerHTML = [...r.slate, ...r.excluded].map((item, i) =>
      `<article class="item ${i >= r.slate.length ? 'excluded' : ''}">` +
      `<span class="position">${i < r.slate.length ? `SLOT ${i + 1}` : 'NOT SHOWN'} · ${item.category}</span>` +
      `<h3>${item.name}</h3>` +
      `<p class="small">CTR ${pct(item.ctr)} · CVR|click ${pct(item.cvr)} · CTCVR ${pct(item.ctcvr)} · Value ${num(item.value, 0)} credits</p>` +
      `<b>${num(item.ev, 2)} EV credits</b></article>`
    ).join('');

    const focus = items.find(x => x.id === inspectedItemId) || r.slate[0];
    q('#policy-math').innerHTML =
      `<b>${focus.name}:</b> ${num(focus.ctr, 2)} pCTR × ${num(focus.cvr, 3)} pCVR|click × ${focus.value} credits = ` +
      `<b>${num(focus.ev, 2)} expected credits</b>. Slate EV sums the ${r.slate.length} shown slots; cap is ${policy === 'diverse' ? cap : 'inactive'}.`;

    q('#policy-decision').innerHTML =
      `<b>Failure → decision.</b> ${
        r.slate.length < 10
          ? `A strict cap of ${cap} per category leaves ${10 - r.slate.length} slot(s) empty across 3 categories. Explicitly decide whether to relax the cap or return shorter slates.`
          : policy === 'ctr'
            ? `Cheap, high-CTR Accessories displaced high-value Gear. A click-lift A/B gate would ship the wrong objective.`
            : `Expected-value ranking preserves high-margin gear while respecting eligibility and diversity constraints. Always audit with position-aware exposure models.`
      }`;

    renderPolicyChart(r);
  }

  q('#policy').onchange = renderPolicy;
  q('#cap').onchange = renderPolicy;
  renderPolicy();

  /* ==================== SECTION 11: 45-MIN INTERVIEW PACING SVG ==================== */
  function renderPace() {
    const svg = q('#pace-svg');
    if (!svg) return;
    const W = 760, H = 118;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clear(svg);
    const segs = [
      { t: '0–5m', sub: 'Clarify', mins: 5, fill: 'var(--g2)' },
      { t: '5–10m', sub: 'Scale math', mins: 5, fill: 'var(--g1)' },
      { t: '10–25m', sub: 'API · Data · Arch', mins: 15, fill: 'var(--accent-soft)' },
      { t: '25–40m', sub: 'ESMM & Latency', mins: 15, fill: 'var(--g3)' },
      { t: '40–45m', sub: 'Failures', mins: 5, fill: 'var(--g0)' }
    ];
    let x = 20;
    const pxPerMin = 16;
    const ticks = [20];
    segs.forEach(s => {
      const w = s.mins * pxPerMin;
      R(svg, x, 14, w - 4, 58, `fill:${s.fill};stroke:var(--line)`, { rx: 8 });
      T(svg, x + (w - 4) / 2, 36, s.t, { 'text-anchor': 'middle', style: 'font-size:12px;font-weight:800;fill:var(--on-fill)' });
      T(svg, x + (w - 4) / 2, 58, s.sub, { 'text-anchor': 'middle', style: 'font-size:11px;fill:var(--on-fill)' });
      x += w;
      ticks.push(x);
    });
    ['0m', '5m', '10m', '25m', '40m', '45m'].forEach((lbl, i) => {
      T(svg, ticks[i], 94, lbl, {
        'text-anchor': i === 0 ? 'start' : i === 5 ? 'end' : 'middle',
        style: 'font-size:11px;fill:var(--muted)'
      });
    });
  }
  renderPace();

  SD.levels('#levels', {
    rows: [
      { level: 'Mid', breadth: 80, depth: 20, show: 'Cover the two-stage flow, APIs, core stores, and why clicks differ from conversions.' },
      { level: 'Senior', breadth: 60, depth: 40, show: 'Drive live sizing decisions, trace parallel tail latency, and explain ESMM selection bias.' },
      { level: 'Staff', breadth: 40, depth: 60, show: 'Defend expected value vs. click lift, delayed labels, fail-closed policy, and multi-region failover.' }
    ]
  });

  /* ==================== 8 CHAPTER MINI-LABS ==================== */
  const minis = {
    objective: {
      title: 'One-slot value check',
      prompt: 'Predict: can an item with half the click rate still win on expected value?',
      label: 'Purchase contribution (credits)',
      values: [10, 50, 100],
      initial: 1,
      run: v => ({
        value: `${num(0.2 * 0.3 * v, 2)} expected credits`,
        math: `0.20 click × 0.30 CVR|click × ${v} credits = ${num(0.06 * v, 2)} credits (vs. clickbait at 0.40 × 0.05 × 10 = 0.20).`,
        failure: 'Click-rate optimization omits unit economics. Define the value objective before training the scorer.'
      })
    },
    availability: {
      title: 'Monthly availability error budget',
      prompt: 'Predict: how many minutes of downtime per 30-day month fit inside 99.9%?',
      label: 'Illustrative monthly availability (%)',
      values: [99, 99.9, 99.99],
      initial: 1,
      run: v => ({
        value: `${num(30 * 24 * 60 * (1 - v / 100), 2)} minutes / 30d`,
        math: `30 days × 24 hours × 60 min × (1 − ${v}/100) = ${num(43200 * (1 - v / 100), 2)} min.`,
        failure: 'Fast error responses do not preserve availability, and slow 200 responses still breach latency SLOs. Alert on both.'
      })
    },
    dedup: {
      title: 'Event replay without duplicate purchases',
      prompt: 'Predict: if a mobile client retries an event upload 3 times, how many purchases should join?',
      label: 'Extra network retries per event',
      values: [0, 1, 3],
      initial: 1,
      run: v => ({
        value: `${3 * (v + 1)} deliveries → 3 unique events`,
        math: `[render, click, purchase] × ${v + 1} deliveries; dedup on event_id = 1 purchase (naive count = ${v + 1}).`,
        failure: 'Mobile retries inflate conversion labels unless event_id deduplication runs before attribution.'
      })
    },
    shards: {
      title: 'Sharding the retrieval index',
      prompt: 'Predict: does splitting 1M items across 16 shards shrink total cluster vectors?',
      label: 'Illustrative ANN shard count',
      values: [1, 4, 16],
      initial: 1,
      run: v => ({
        value: `${num(1000000 / v, 0)} items / shard`,
        math: `1,000,000 items ÷ ${v} shards = ${num(1000000 / v, 0)}/shard; total remains 1,000,000 before replication.`,
        failure: 'Uniform item hashing cuts per-shard search work, but every fan-out waits for the slowest shard.'
      })
    },
    scale: {
      title: 'Traffic multiplier sizing',
      prompt: 'Predict: how many stateless serving instances does 10× or 100× peak QPS demand?',
      label: 'Traffic multiplier (coupled to Section 03)',
      values: [1, 10, 100],
      initial: 0,
      run: v => {
        const e = estimate(estValues());
        const cap = estValues().capacity;
        return {
          value: `${Math.ceil((e.peak * v) / cap)} serving instances`,
          math: `ceil(${num(e.peak)} peak QPS × ${v} ÷ ${cap} QPS/server) before N+1 redundancy.`,
          failure: 'Stateless servers scale linearly until shared feature-KV hotspots or shard fan-out saturate.'
        };
      }
    },
    failure: {
      title: 'Fail-closed eligibility policy',
      prompt: 'Predict: if the eligibility service goes down, should we serve a cached slate?',
      label: 'Dependency state',
      values: ['Healthy', 'Features down', 'Eligibility down'],
      initial: 0,
      run: v => {
        const safe = v === 'Eligibility down' ? 0 : 10;
        const defaulted = v === 'Features down' ? 10 : 0;
        return {
          value: `${safe} safe slots · ${defaulted} default-scored`,
          math: `10 candidate slots × ${v === 'Eligibility down' ? 0 : 1} verified-eligible = ${safe}.`,
          failure: 'Never trade safety or stock correctness for slot fill rate. Return an empty safe slate if eligibility is unknown.'
        };
      }
    },
    time: {
      title: 'Interview time budget',
      prompt: 'Predict: what does spending 15 minutes on back-of-the-envelope math crowd out?',
      label: 'Minutes spent on Section 03 sizing',
      values: [5, 10, 15],
      initial: 0,
      run: v => ({
        value: `${45 - 5 - v - 15 - 5} minutes left for deep dive`,
        math: `45 total − 5 clarify − ${v} sizing − 15 API/data/arch − 5 failures = ${45 - 5 - v - 15 - 5} min.`,
        failure: 'Over-indexing on arithmetic steals time from ESMM probability and tail-latency trade-offs.'
      })
    },
    calibration: {
      title: 'Single-bin calibration gap',
      prompt: 'Predict: does predicting 6% CTCVR guarantee 6 conversions in 100 impressions?',
      label: 'Observed conversions / 100 impressions',
      values: [2, 6, 12],
      initial: 1,
      run: v => ({
        value: `${num(Math.abs(0.06 - v / 100) * 100, 1)} pp gap`,
        math: `Predicted: 0.20 × 0.30 = 0.06. Observed: ${v}/100 = ${num(v / 100, 2)}. Gap = ${num(Math.abs(0.06 - v / 100) * 100, 1)} percentage points.`,
        failure: 'One small sample bin is noisy; evaluate calibration on mature temporal holdouts with reliability curves.'
      })
    }
  };

  function renderMini(key) {
    const spec = minis[key];
    const el = q(`[data-mini="${key}"]`);
    if (!el || !el.querySelector('select')) return;
    const v = spec.values[+el.querySelector('select').value];
    const r = spec.run(v);
    el.querySelector('.mini-output').textContent = r.value;
    el.querySelector('.formula').textContent = r.math;
    el.querySelector('.failure').innerHTML = `<b>Failure → decision.</b> ${r.failure}`;
  }

  Object.entries(minis).forEach(([key, s]) => {
    const el = q(`[data-mini="${key}"]`);
    el.innerHTML =
      `<div class="lab-head"><span class="badge t-derived">Derived</span><b>${s.title}</b><button type="button">Reset</button></div>` +
      `<p class="predict">${s.prompt}</p>` +
      `<label for="mini-${key}"><span>${s.label}</span><select id="mini-${key}">${s.values.map((v, i) => `<option value="${i}" ${i === s.initial ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` +
      `<div class="mini-output" aria-live="polite"></div>` +
      `<div class="formula"></div>` +
      `<div class="failure"></div>`;
    el.querySelector('select').onchange = () => renderMini(key);
    el.querySelector('button').onclick = () => {
      el.querySelector('select').value = s.initial;
      renderMini(key);
    };
    renderMini(key);
  });

  /* ==================== PRESETS & THEME REDRAW ==================== */
  const preset = name => {
    if (name.startsWith('funnel')) {
      setControls('f', funnelDefs, name.endsWith('fail') ? [6, 7, 7, 0, 3] : name.endsWith('edge') ? [0, 0, 0, 3, 3] : null);
      renderFunnel();
    } else if (name.startsWith('esmm')) {
      setControls('e', esmmDefs, name.endsWith('fail') ? [6, 4, 3] : name.endsWith('edge') ? [6, 0, 0] : null);
      renderESMM();
    } else {
      q('#policy').value = name.endsWith('fail') ? 'ctr' : name.endsWith('edge') ? 'diverse' : 'ev';
      q('#cap').value = name.endsWith('edge') ? '2' : '4';
      renderPolicy();
    }
  };

  all('[data-preset]').forEach(b => (b.onclick = () => preset(b.dataset.preset)));
  all('[data-reset]').forEach(b => (b.onclick = () => preset(`${b.dataset.reset}-default`)));

  addEventListener('learn:theme', () => {
    arch.render();
    histogram();
    renderESMMChart();
    renderPolicy();
    renderPace();
  });
  addEventListener('resize', () => {
    histogram();
  });

  window.Northstar = {
    estimate,
    simulateFunnel,
    simulateESMM,
    rankPolicy,
    bce,
    quantile,
    items,
    estInputs,
    funnelDefs,
    esmmDefs,
    get state() {
      return { trace: traceResult, esmm: esmmResult, policy: policyResult };
    },
    renderFunnel,
    renderESMM,
    renderPolicy,
    renderMini
  };

  SD.finish();
})();
