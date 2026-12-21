/* DOM rendering for Agent Memory, Visualized. */
(function () {
  'use strict';

  const E = window.AgentMemoryEngine;
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const pct = n => Math.round(n * 100) + '%';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function seg(id, options, value, change) {
    const h = $(id);
    h.innerHTML = '';
    options.forEach(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.l;
      b.dataset.value = String(o.v);
      b.setAttribute('aria-pressed', String(String(o.v) === String(value)));
      b.addEventListener('click', () => change(o.v));
      h.appendChild(b);
    });
  }

  function stats(id, rows) {
    $(id).innerHTML = rows.map(r => `<div class="stat"><span>${esc(r.l)}</span><b>${esc(r.v)}</b></div>`).join('');
  }

  function bars(id, rows) {
    $(id).innerHTML = rows.map(r => `<div class="barrow"><span>${esc(r.l)}</span><i style="width:${Math.max(2, Math.min(100, r.v))}%"></i><b>${esc(r.t)}</b></div>`).join('');
  }

  function el(name, attrs, text, parent) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.keys(attrs || {}).forEach(k => n.setAttribute(k, attrs[k]));
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  function colors() {
    const s = getComputedStyle(document.documentElement);
    const v = name => s.getPropertyValue(name).trim();
    return {
      ink: v('--site-ink'),
      muted: v('--site-muted'),
      line: v('--site-line'),
      surface: v('--site-surface'),
      surface2: v('--site-surface-2'),
      accent: v('--site-accent'),
      accentSoft: v('--site-accent-soft'),
      good: v('--good'),
      bad: v('--bad'),
      warn: v('--warn')
    };
  }

  function sync(id, value) {
    document.querySelectorAll('#' + id + ' button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.value === String(value)));
    });
  }

  /* Live hero count */
  function updateHeroCount(store) {
    const active = (store || E.MEMORY_SEEDS).filter(m => !m.deleted).length;
    const total = E.MEMORY_SEEDS.length;
    $('hero-count').textContent = `${active} of ${total} active notes`;
  }

  /* 01 / Architecture map (keyboard operable, Policy boundary gates reads & writes) */
  const mapState = { selected: 'session' };
  const MAP_NODES = [
    { id: 'session', x: 18, y: 14, w: 176, h: 70, title: 'Session / thread', body: 'turns + tool results', note: 'current run' },
    { id: 'context', x: 226, y: 14, w: 176, h: 70, title: 'Context window', body: 'ranked injection', note: 'next model call' },
    { id: 'policy', x: 18, y: 116, w: 384, h: 58, title: 'Policy boundary', body: 'gates every write · read · forget', note: 'application-owned' },
    { id: 'store', x: 18, y: 206, w: 384, h: 54, title: 'Long-term store', body: 'selected durable notes (across runs)', note: 'namespaced + TTL' }
  ];

  function renderMap(restoreFocusId) {
    const svg = $('map-svg');
    svg.innerHTML = '';
    const c = colors();
    const defs = el('defs', {}, null, svg);
    const mk = el('marker', { id: 'map-arrow', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' }, null, defs);
    el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: c.accent }, null, mk);

    const arrows = [
      { x1: 194, y1: 49, x2: 225, y2: 49, label: null },
      { x1: 106, y1: 84, x2: 106, y2: 114, label: { x: 114, y: 104, text: 'write', anchor: 'start' } },
      { x1: 314, y1: 116, x2: 314, y2: 86, label: { x: 322, y: 104, text: 'inject', anchor: 'start' } },
      { x1: 138, y1: 174, x2: 138, y2: 204, label: { x: 130, y: 194, text: 'write / delete', anchor: 'end' } },
      { x1: 282, y1: 206, x2: 282, y2: 176, label: { x: 290, y: 194, text: 'ranked read', anchor: 'start' } }
    ];
    arrows.forEach(a => {
      el('line', { x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, stroke: c.muted, 'stroke-width': 1.8, 'marker-end': 'url(#map-arrow)' }, null, svg);
      if (a.label) {
        el('text', { x: a.label.x, y: a.label.y, 'text-anchor': a.label.anchor, fill: c.muted, 'font-size': 11.5, 'font-family': 'JetBrains Mono, monospace' }, a.label.text, svg);
      }
    });

    MAP_NODES.forEach(n => {
      const active = n.id === mapState.selected;
      const g = el('g', {
        class: 'map-node',
        role: 'button',
        tabindex: '0',
        'data-node': n.id,
        'aria-pressed': String(active),
        'aria-label': `${n.title}: ${n.body}, ${n.note}`
      }, null, svg);
      el('rect', {
        x: n.x, y: n.y, width: n.w, height: n.h, rx: 11,
        fill: active ? c.accentSoft : c.surface,
        stroke: active ? c.accent : c.muted,
        'stroke-width': active ? 2.5 : 1.2
      }, null, g);
      if (n.w > 220) {
        el('text', { x: n.x + 14, y: n.y + 23, fill: c.ink, 'font-size': 13, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, n.title, g);
        el('text', { x: n.x + n.w - 14, y: n.y + 23, 'text-anchor': 'end', fill: c.muted, 'font-size': 11.5, 'font-family': 'JetBrains Mono, monospace' }, n.note, g);
        el('text', { x: n.x + 14, y: n.y + 44, fill: c.ink, 'font-size': 12, 'font-family': 'IBM Plex Sans, sans-serif' }, n.body, g);
      } else {
        el('text', { x: n.x + 12, y: n.y + 22, fill: c.ink, 'font-size': 12.5, 'font-weight': 700, 'font-family': 'JetBrains Mono, monospace' }, n.title, g);
        el('text', { x: n.x + 12, y: n.y + 41, fill: c.ink, 'font-size': 11.5, 'font-family': 'IBM Plex Sans, sans-serif' }, n.body, g);
        el('text', { x: n.x + 12, y: n.y + 59, fill: c.muted, 'font-size': 11.5, 'font-family': 'JetBrains Mono, monospace' }, n.note, g);
      }
      g.addEventListener('click', () => {
        mapState.selected = n.id;
        renderMap();
      });
      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          mapState.selected = n.id;
          renderMap(n.id);
        }
      });
    });

    const chosen = MAP_NODES.find(n => n.id === mapState.selected) || MAP_NODES[0];
    $('map-readout').textContent = `${chosen.title}: ${chosen.body}. Scope: ${chosen.note}.`;
    stats('map-stats', [
      { l: 'Current turn', v: '1 thread' },
      { l: 'Durable notes', v: fmt(E.MEMORY_SEEDS.length) },
      { l: 'Injected now', v: 'Capped' }
    ]);

    if (restoreFocusId) {
      const target = svg.querySelector(`.map-node[data-node="${restoreFocusId}"]`);
      if (target) target.focus();
    }
  }

  /* 02 / Write policy */
  const write = { policy: 'balanced' };
  function renderWrite() {
    const rows = E.writeSimulation(write.policy);
    $('wr-script').innerHTML = rows.map(r =>
      `<div class="script-row ${r.written ? 'kept' : 'blocked'}">` +
      `<span class="speaker">${esc(r.speaker)}</span>` +
      `<span>${esc(r.text)}</span>` +
      `<b>${r.written ? 'WRITE' : 'SKIP'}</b>` +
      `<small>${esc(r.type)} · ${esc(r.reason)}</small>` +
      `</div>`
    ).join('');
    stats('wr-stats', [
      { l: 'Candidates', v: rows.length },
      { l: 'Written', v: rows.filter(r => r.written).length },
      { l: 'Blocked', v: rows.filter(r => !r.written).length }
    ]);
    sync('wr-policy', write.policy);
  }
  seg('wr-policy', [
    { v: 'strict', l: 'Strict' },
    { v: 'balanced', l: 'Balanced' },
    { v: 'permissive', l: 'Permissive' }
  ], write.policy, v => { write.policy = v; renderWrite(); });

  /* 03 / Read policy */
  const read = { query: E.QUERY_OPTIONS[0], budget: 3, namespace: 'all' };
  function renderRead() {
    const ranked = E.rankMemories(read.query, read.budget, E.SCORE_WEIGHTS, null, read.namespace);
    $('rd-list').innerHTML = ranked.rows.slice(0, 7).map(m =>
      `<div class="rank-row ${m.picked ? 'picked' : ''}">` +
      `<span>${m.rank}</span>` +
      `<div><b>${esc(m.topic)} <span class="ns-tag">${esc(m.namespace)}</span></b>` +
      `<small>m=${m.match.toFixed(2)} (×0.50=${m.matchPart.toFixed(2)}) · r=${m.recency.toFixed(2)} (×0.25=${m.recencyPart.toFixed(2)}) · i=${m.importance.toFixed(2)} (×0.25=${m.importancePart.toFixed(2)})</small>` +
      `<small>${esc(m.kind)} · ${esc(m.provenance)} · ${m.age}d old</small></div>` +
      `<div class="score-col"><strong>${m.score.toFixed(2)}</strong><em>${m.picked ? 'INJECT' : 'SKIP'}</em></div>` +
      `</div>`
    ).join('');
    stats('rd-stats', [
      { l: 'Ranked', v: ranked.rows.length },
      { l: 'Injected', v: ranked.injected },
      { l: 'Budget used', v: read.budget + ' slots' }
    ]);
    sync('rd-query', read.query);
    sync('rd-ns', read.namespace);
    sync('rd-budget', read.budget);
  }
  seg('rd-query', E.QUERY_OPTIONS.map(q => ({ v: q, l: q })), read.query, v => { read.query = v; renderRead(); });
  seg('rd-ns', [
    { v: 'all', l: 'All namespaces' },
    { v: 'user/alex', l: 'user/alex' },
    { v: 'user/river', l: 'user/river' },
    { v: 'team/atlas', l: 'team/atlas' }
  ], read.namespace, v => { read.namespace = v; renderRead(); });
  seg('rd-budget', [
    { v: 2, l: '2 notes' },
    { v: 3, l: '3 notes' },
    { v: 5, l: '5 notes' }
  ], read.budget, v => { read.budget = Number(v); renderRead(); });

  /* 04 / Conflicts & staleness */
  const conflict = { mode: 'supersede', tick: 2 };
  function renderConflict() {
    const svg = $('cf-svg');
    svg.innerHTML = '';
    const tick = Number.isInteger(conflict.tick) ? Math.max(0, Math.min(2, conflict.tick)) : 2;
    conflict.tick = tick;
    const c = colors();
    const rows = E.conflictTimeline(conflict.mode, tick);
    el('line', { x1: 30, y1: 110, x2: 390, y2: 110, stroke: c.muted, 'stroke-width': 2 }, null, svg);
    rows.forEach((r, i) => {
      const x = 68 + i * 142;
      const fill = i <= tick ? (i === 1 ? c.warn : c.accent) : c.surface;
      const stroke = i <= tick ? fill : c.muted;
      el('circle', { cx: x, cy: 110, r: 9, fill, stroke, 'stroke-width': 2 }, null, svg);
      el('text', { x, y: 74, 'text-anchor': 'middle', fill: i <= tick ? c.ink : c.muted, 'font-size': 12, 'font-weight': i <= tick ? 700 : 400, 'font-family': 'JetBrains Mono, monospace' }, r.at, svg);
      el('text', { x, y: 144, 'text-anchor': 'middle', fill: i <= tick ? c.ink : c.muted, 'font-size': 12, 'font-family': 'IBM Plex Sans, sans-serif' }, r.state, svg);
      el('text', { x, y: 168, 'text-anchor': 'middle', fill: c.muted, 'font-size': 11, 'font-family': 'JetBrains Mono, monospace' }, r.source, svg);
    });
    const current = rows[tick] || rows[rows.length - 1];
    $('cf-out').textContent = `${current.at} — ${current.label} Read returns: ${current.readState} (${current.readReason}).`;
    $('cf-tick-label').textContent = (tick + 1) + ' / 3';
    sync('cf-mode', conflict.mode);
  }
  seg('cf-mode', [
    { v: 'supersede', l: 'Supersede' },
    { v: 'append', l: 'Append versions' }
  ], conflict.mode, v => { conflict.mode = v; renderConflict(); });
  $('cf-tick').addEventListener('input', e => { conflict.tick = Number(e.target.value); renderConflict(); });

  /* 05 / Forget & privacy */
  const forget = { namespace: 'user/alex', ttl: 7, store: E.cloneMemories(), selected: null, history: [], feedback: null };
  function renderForget() {
    const f = E.forgetSimulation(forget.namespace, forget.ttl, forget.store);
    const visible = f.visible;
    if (!forget.selected || !visible.some(m => m.id === forget.selected)) {
      forget.selected = visible[0]?.id || null;
    }
    $('fg-store').innerHTML = visible.length
      ? visible.map(m =>
          `<button type="button" class="store-row ${m.id === forget.selected ? 'selected' : ''} ${m.expired ? 'is-expired' : ''}" data-id="${esc(m.id)}">` +
          `<span>${esc(m.id)}</span>` +
          `<b>${esc(m.topic)}</b>` +
          `<small>age ${m.age}d / TTL ${m.ttl}d <em class="ttl-badge ${m.expired ? 'expired' : 'active'}">${m.expired ? 'EXPIRED' : 'active'}</em></small>` +
          `</button>`
        ).join('')
      : `<div class="readout">No active memories remain in ${esc(forget.namespace)} with TTL ≥ ${forget.ttl}d.</div>`;

    document.querySelectorAll('#fg-store button').forEach(b => b.addEventListener('click', () => {
      forget.selected = b.dataset.id;
      forget.feedback = null;
      renderForget();
    }));

    stats('fg-stats', [
      { l: 'Visible notes', v: visible.length },
      { l: 'Expired', v: f.expired.length },
      { l: 'Selected', v: forget.selected || 'none' }
    ]);

    $('fg-delete').disabled = !f.canDelete || !forget.selected;
    $('fg-undo').disabled = forget.history.length === 0;

    if (forget.feedback) {
      $('fg-note').textContent = forget.feedback;
    } else if (forget.selected) {
      $('fg-note').textContent = `Delete is scoped to ${forget.namespace}. Selected: ${forget.selected}.`;
    } else {
      $('fg-note').textContent = `No memory matches ${forget.namespace} with TTL ≥ ${forget.ttl}d. Delete is disabled.`;
    }
    updateHeroCount(forget.store);
    sync('fg-ns', forget.namespace);
    sync('fg-ttl', forget.ttl);
  }
  seg('fg-ns', [
    { v: 'user/alex', l: 'user/alex' },
    { v: 'user/river', l: 'user/river' },
    { v: 'team/atlas', l: 'team/atlas' }
  ], forget.namespace, v => { forget.namespace = v; forget.selected = null; forget.feedback = null; renderForget(); });
  seg('fg-ttl', [
    { v: 7, l: 'TTL ≥ 7d' },
    { v: 30, l: 'TTL ≥ 30d' },
    { v: 90, l: 'TTL ≥ 90d' }
  ], forget.ttl, v => { forget.ttl = Number(v); forget.feedback = null; renderForget(); });
  $('fg-delete').addEventListener('click', () => {
    if (!forget.selected) return;
    const item = forget.store.find(m => m.id === forget.selected);
    if (!item || item.namespace !== forget.namespace) return;
    forget.store = E.deleteMemory(forget.store, item.id);
    forget.history.push({ id: item.id, topic: item.topic, namespace: item.namespace });
    forget.feedback = `Deleted ${item.id} (${item.topic}) from ${item.namespace}. Undo restores it; other namespaces are untouched.`;
    forget.selected = null;
    renderForget();
  });
  $('fg-undo').addEventListener('click', () => {
    const last = forget.history.pop();
    if (!last) return;
    forget.store = E.restoreMemory(forget.store, last.id);
    forget.namespace = last.namespace;
    forget.selected = last.id;
    forget.feedback = `Restored ${last.id} (${last.topic}) to ${last.namespace}.`;
    renderForget();
  });

  /* 06 / Memory tool */
  const tool = { step: 1 };
  function renderTool() {
    const rows = E.toolRun(tool.step);
    const cur = rows[rows.length - 1];
    $('mt-run').innerHTML = rows.map(r =>
      `<div class="tool-step ${r.status}"><span>${r.n}</span><code>${esc(r.command)}</code><small>${esc(r.path)}</small><b>${esc(r.result)}</b></div>`
    ).join('');
    $('mt-file').innerHTML =
      `<div class="file-head">/memories/ after step ${cur.n} (${esc(cur.command)}) · root &amp; path validated</div>` +
      `<ul class="file-list">${cur.files.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` +
      `<pre>${esc(cur.preview)}</pre>`;
    sync('mt-steps', tool.step);
  }
  seg('mt-steps', E.TOOL_STEPS.map((s, i) => ({ v: i + 1, l: (i + 1) + '. ' + s.command })), tool.step, v => { tool.step = Number(v); renderTool(); });

  /* 07 / Failure modes & evaluation (computed live over 15-note synthetic corpus) */
  const evalState = { guard: 'provenance', budget: 2 };
  function renderEval() {
    const r = E.evaluate(evalState.guard, evalState.budget);
    $('ev-grid').innerHTML = [
      ['Recall', pct(r.recall), 'good'],
      ['Noise', pct(r.noise), 'warn'],
      ['Leakage', pct(r.leakage), 'bad'],
      ['Corpus kept', `${r.retained}/${r.corpusTotal}`, 'accent']
    ].map(x => `<div class="eval-card ${x[2]}"><span>${esc(x[0])}</span><b>${esc(x[1])}</b></div>`).join('');
    bars('ev-bars', [
      { l: 'Recall', v: r.recall * 100, t: `${r.hits}/${r.totalTargets}` },
      { l: 'Noise', v: r.noise * 100, t: pct(r.noise) },
      { l: 'Wrong-user leakage', v: r.leakage * 100, t: pct(r.leakage) },
      { l: 'Poisoned slots', v: r.slots ? (r.poisoned / r.slots) * 100 : 0, t: `${r.poisoned}/${r.slots}` }
    ]);
    const guardLabel = r.activeGuards.length ? r.activeGuards.join(' + ') : 'None';
    const parts = [
      `Guards: ${guardLabel}.`,
      `Retrieved ${r.slots} total slots across ${E.EVAL_CASES.length} queries (avg ${r.avgReturned.toFixed(1)} per query).`
    ];
    if (r.expiredTargetsDropped > 0) {
      parts.push(`TTL dropped ${r.expiredTargetsDropped} expired target note(s), explaining recall < 100%.`);
    }
    if (r.cappedCases > 0) {
      parts.push(`${r.cappedCases} of ${E.EVAL_CASES.length} queries returned fewer than ${r.budget} notes because the filtered pool was smaller.`);
    }
    $('ev-note').textContent = parts.join(' ');
    sync('ev-guard', evalState.guard);
    $('ev-budget-label').textContent = evalState.budget;
  }
  seg('ev-guard', [
    { v: 'none', l: 'No guards' },
    { v: 'provenance', l: 'Provenance' },
    { v: 'namespace', l: 'Namespace' },
    { v: 'all', l: 'All three' }
  ], evalState.guard, v => { evalState.guard = v; renderEval(); });
  $('ev-budget').addEventListener('input', e => { evalState.budget = Number(e.target.value); renderEval(); });

  /* Scroll spy */
  const links = [...document.querySelectorAll('#rail a')];
  const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }

  function renderAll() {
    renderMap();
    renderWrite();
    renderRead();
    renderConflict();
    renderForget();
    renderTool();
    renderEval();
  }
  renderAll();
  window.addEventListener('learn:theme', renderAll);
  new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
