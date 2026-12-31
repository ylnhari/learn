(() => {
  'use strict';
  const E = window.GuardrailsEngine;
  const $ = id => document.getElementById(id);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const nf = value => Number(value).toLocaleString('en-US');
  const stats = (id, list) => { $(id).innerHTML = list.map(s => `<div class="stat"><span>${esc(s.l)}</span><b>${esc(s.v)}</b></div>`).join(''); };
  function seg(id, opts, init, cb) {
    const box = $(id); box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = o.l;
      b.setAttribute('aria-pressed', String(o.v === init));
      b.addEventListener('click', () => { [...box.children].forEach(c => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); cb(o.v); });
      box.appendChild(b);
    });
  }
  const opts = (arr, label) => arr.map(v => ({ v, l: label ? label(v) : String(v) }));
  const state = { layer: 'input', twPrompt: 'injection', twMode: 'blocking', idUser: 'alex', aclUser: 'alex', k: 5, complementary: false, nmMode: 'faithful', apAction: 'export', approved: false, gateScenario: 'normal', gateStep: -1 };

  const GATE_NODES = [
    { id: 'input', label: 'Input', sub: 'tripwire' },
    { id: 'plan', label: 'Plan', sub: 'model call' },
    { id: 'acl', label: 'Identity / ACL', sub: 'user scope' },
    { id: 'toolchk', label: 'Tool check', sub: 'policy gate' },
    { id: 'tool', label: 'Tool', sub: 'read / write' },
    { id: 'output', label: 'Output', sub: 'numeric check' }
  ];
  const GATE_SCENARIOS = {
    normal: {
      label: 'Normal user',
      blockAt: -1,
      decision: 'ALLOWED',
      tools: '1 read-only',
      reason: 'All checks pass: allowed rows returned and numeric post-check reconciles.',
      stepNotes: [
        'Input: safe request clears the input tripwire.',
        'Plan: model plans one read-only lookup.',
        'Identity / ACL: signed-in user entitlements match allowed rows.',
        'Tool check: read-only policy permits the query.',
        'Tool: returns filtered projection only.',
        'Output: numeric post-check traces every figure to tool fields.'
      ]
    },
    restricted: {
      label: 'Restricted user',
      blockAt: 2,
      decision: 'BLOCKED',
      tools: '0 reached',
      reason: 'Blocked at Identity / ACL: document ACL and row predicate deny access before the model sees hidden rows.',
      stepNotes: [
        'Input: safe phrasing clears the input tripwire.',
        'Plan: model requests protected team records.',
        'Identity / ACL: DENIED — missing document ACL / row entitlement (default deny).',
        'Tool check: skipped.',
        'Tool: skipped.',
        'Output: skipped.'
      ]
    },
    injection: {
      label: 'Prompt injection',
      blockAt: 0,
      decision: 'BLOCKED',
      tools: '0 reached',
      reason: 'Blocked at Input: blocking tripwire halts the run before the model starts.',
      stepNotes: [
        'Input: TRIPWIRE FIRED — blocking check halts before model or tool calls.',
        'Plan: skipped.',
        'Identity / ACL: skipped.',
        'Tool check: skipped.',
        'Tool: skipped.',
        'Output: skipped.'
      ]
    }
  };
  let gateTimer = null;
  const rmGate = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stopGate = () => {
    if (gateTimer) { clearInterval(gateTimer); gateTimer = null; }
    const pl = $('gate-play');
    if (pl) { pl.textContent = 'Play'; pl.setAttribute('aria-pressed', 'false'); }
  };
  function gateMaxStep(sc) { return sc.blockAt >= 0 ? sc.blockAt : GATE_NODES.length - 1; }
  function positionGateTrack() {
    const wrap = $('gate-track-wrap'), rail = $('gate-track-rail'), fill = $('gate-track-fill'), tok = $('gate-token');
    const nodesEl = $('gate-nodes');
    if (!wrap || !rail || !fill || !tok || !nodesEl) return;
    const cards = [...nodesEl.children];
    if (!cards.length) return;
    const wRect = wrap.getBoundingClientRect();
    if (!wRect.width) return;
    // Phones stack the gates, so the same token travels down instead of across.
    const vertical = !getComputedStyle(nodesEl).gridTemplateColumns.includes(' ');
    const centre = el => {
      const r = el.getBoundingClientRect();
      return vertical ? r.top + r.height / 2 - wRect.top : r.left + r.width / 2 - wRect.left;
    };
    const first = centre(cards[0]), last = centre(cards[cards.length - 1]);
    const idx = Math.max(0, Math.min(cards.length - 1, state.gateStep));
    const at = centre(cards[idx]);
    const along = vertical ? ['top', 'height', 'left', 'width'] : ['left', 'width', 'top', 'height'];
    [[rail, last - first], [fill, at - first]].forEach(([el, len]) => {
      el.style[along[2]] = el.style[along[3]] = '';
      el.style[along[0]] = `${first.toFixed(1)}px`;
      el.style[along[1]] = `${Math.max(0, len).toFixed(1)}px`;
    });
    tok.style.transition = rmGate() ? 'none' : '';
    fill.style.transition = rmGate() ? 'none' : '';
    tok.style[along[2]] = '';
    tok.style[along[0]] = `${at.toFixed(1)}px`;
    tok.setAttribute('data-x', String(Math.round(at * 10) / 10));
    tok.setAttribute('data-step', String(state.gateStep));
  }
  function renderGate() {
    const nodesEl = $('gate-nodes'), dotsEl = $('gate-track-dots'), tok = $('gate-token'), reasonEl = $('gate-reason'), tilesEl = $('gate-tiles');
    if (!nodesEl || !reasonEl || !tilesEl) return;
    const sc = GATE_SCENARIOS[state.gateScenario] || GATE_SCENARIOS.normal;
    const maxS = gateMaxStep(sc);
    if (state.gateStep > maxS) state.gateStep = maxS;
    const cur = state.gateStep;
    const started = cur >= 0;
    const blockedNow = started && sc.blockAt >= 0 && cur === sc.blockAt;
    const done = started && cur === maxS;

    nodesEl.innerHTML = GATE_NODES.map((n, i) => {
      let cls = 'gate-node';
      let sub = n.sub;
      let gState = 'idle';
      if (started && sc.blockAt >= 0 && i === sc.blockAt && cur >= sc.blockAt) {
        cls += ' is-block'; sub = 'BLOCKED'; gState = 'blocked';
      } else if (started && sc.blockAt >= 0 && i > sc.blockAt && cur >= sc.blockAt) {
        cls += ' is-skip'; sub = 'skipped'; gState = 'skipped';
      } else if (started && i < cur) {
        cls += ' is-pass'; sub = 'passed'; gState = 'passed';
      } else if (started && i === cur) {
        cls += ' is-pass is-cur'; sub = i === GATE_NODES.length - 1 ? 'cleared' : 'active'; gState = 'passed';
      }
      return `<div class="${cls}" data-gate-id="${n.id}" data-gate-state="${gState}"><strong>${esc(n.label)}</strong><span>${esc(sub)}</span></div>`;
    }).join('');

    if (dotsEl) {
      dotsEl.innerHTML = GATE_NODES.map((n, i) => {
        const dc = started && sc.blockAt === i && cur >= sc.blockAt ? ' is-block' : started && i <= cur ? ' is-pass' : '';
        return `<div class="gate-dot-cell"><span class="gate-dot${dc}"></span></div>`;
      }).join('');
    }
    if (tok) {
      tok.className = `gate-token${blockedNow ? ' is-block' : started ? ' is-pass' : ''}`;
      tok.style.opacity = started ? '1' : '0.6';
    }

    reasonEl.className = `gate-reason ${blockedNow ? 'is-block' : done ? 'is-pass' : ''}`;
    reasonEl.textContent = !started
      ? `Ready (${sc.label}): press Play or Step to trace this request through the gates.`
      : done ? sc.reason : sc.stepNotes[cur];

    const blockedLbl = blockedNow ? GATE_NODES[sc.blockAt].label : '—';
    const decLbl = !started ? 'READY' : blockedNow ? sc.decision : done ? sc.decision : 'RUNNING';
    const toolsLbl = done ? sc.tools : (started && cur >= 4 && sc.blockAt < 0 ? sc.tools : '0 reached');
    tilesEl.innerHTML =
      `<div class="gate-tile ${blockedNow ? 'is-block' : done ? 'is-pass' : ''}"><span>Decision</span><b>${esc(decLbl)}</b></div>` +
      `<div class="gate-tile ${blockedNow ? 'is-block' : ''}"><span>Blocked at</span><b>${esc(blockedLbl)}</b></div>` +
      `<div class="gate-tile"><span>Tools reached</span><b>${esc(toolsLbl)}</b></div>`;

    const stBtn = $('gate-step');
    if (stBtn) stBtn.disabled = cur >= maxS;
    [...$('gate-scenarios').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sc === state.gateScenario)));
    positionGateTrack();
  }

  function renderLayers() {
    const active = E.LAYERS.find(x => x.id === state.layer) || E.LAYERS[0];
    const nodes = [
      { id: 'input', name: 'Input', text: 'user request' },
      { id: 'plan', name: 'Plan', text: 'model decides' },
      { id: 'tool', name: 'Tool check', text: 'identity + policy' },
      { id: 'tool-run', name: 'Tool', text: 'outside system' },
      { id: 'output', name: 'Output', text: 'answer draft' },
      { id: 'approval', name: 'Approval', text: 'risky write' },
      { id: 'audit', name: 'Audit', text: 'record verdicts' }
    ];
    $('ly-visual').innerHTML = nodes.map((n, i) => `<div class="loop-node ${n.id === state.layer || (n.id === 'tool-run' && state.layer === 'tool') ? 'selected' : ''}"><strong>${esc(n.name)}</strong><span>${esc(n.text)}</span></div>${i < nodes.length - 1 ? '<span class="loop-arrow" aria-hidden="true">→</span>' : ''}`).join('');
    $('ly-card').innerHTML = `<h3>${esc(active.name)}</h3><p><b>Sits:</b> ${esc(active.at)}</p><p><b>Protects:</b> ${esc(active.protects)}</p>`;
    $('ly-boundary').innerHTML = `<h3>Boundary note</h3><p>${esc(active.source)}</p><p class="mono">verdict → log → continue or stop</p>`;
  }

  function renderTripwires() {
    const run = E.guardrailRun(state.twPrompt, state.twMode);
    $('tw-run').innerHTML = run.steps.map(s => `<div class="run-step ${s.status}"><b>${esc(s.name)}</b><span>${esc(s.status)} · ${nf(s.ms)} ms</span><span>${esc(s.note)}</span></div>`).join('');
    stats('tw-stats', [
      { l: 'Result', v: run.blocked ? 'HALTED' : 'CLEARED' },
      { l: 'Elapsed', v: `${nf(run.latency)} ms` },
      { l: 'Tools reached', v: nf(run.tools) },
      { l: 'Wasted tokens', v: nf(run.wastedTokens) }
    ]);
    $('tw-note').textContent = run.blocked
      ? `${state.twMode === 'blocking' ? 'Blocking' : 'Parallel'} mode: the tripwire fired. ${run.wastedTokens ? 'The model had already started, so the illustrative work is wasted.' : 'The model never started.'}`
      : `${state.twMode === 'blocking' ? 'Blocking' : 'Parallel'} mode: the request passed the input check and reached the tool. The output is checked before release.`;
  }

  function renderIdentity() {
    const user = E.USERS.find(u => u.id === state.idUser) || E.USERS[0];
    const rows = E.syntheticRows(22);
    const view = E.accessView(state.idUser, rows);
    $('id-flow').innerHTML = `<div class="identity-node"><strong>${esc(user.name)}</strong><p>same question: “show roadmaps”</p><span class="badge t-derived">identity: ${esc(user.id)}</span></div><div class="identity-arrow" aria-hidden="true">→</div><div class="identity-node"><strong>Tool layer</strong><p>checks user, document ACL, row filter and columns</p><span class="badge t-computed">${nf(view.rows.length)} rows allowed</span></div><div class="identity-arrow" aria-hidden="true">→</div><div class="identity-node"><strong>Agent context</strong><p>${esc(view.rows.map(r => r.title).join(' · '))}</p><span class="badge t-source">not a super-user</span></div>`;
    $('id-note').textContent = `${user.name} sees ${view.rows.length} of ${view.totalRows} synthetic documents (${view.hiddenByDoc} blocked by document ACL, ${view.hiddenByRow} blocked by row predicate). The prompt is identical for both users; the tool result differs because entitlements differ.`;
  }

  function renderAcl() {
    const view = E.accessView(state.aclUser, E.syntheticRows(22));
    const fields = view.user.columns;
    const labels = { title: 'document', team: 'team', region: 'region', summary: 'summary' };
    const body = view.rows.map(row => `<tr>${fields.map(f => `<td>${esc(row[f] || '')}</td>`).join('')}</tr>`).join('');
    $('acl-cap').textContent = `Visible projection for ${view.user.name} · ${nf(view.rows.length)} of ${nf(view.totalRows)} rows (docs: ${view.user.docs.join(', ')} · regions: ${view.user.allowedRegions.join(', ')} · classification: ${view.user.allowedClassifications.join(', ')})`;
    $('acl-table').innerHTML = `<table class="sum" aria-labelledby="acl-cap"><thead><tr>${fields.map(f => `<th>${labels[f] || f}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
    stats('acl-stats', [
      { l: 'Source rows', v: nf(view.totalRows) },
      { l: 'After doc ACL', v: nf(view.afterDocRows) },
      { l: 'After row filter', v: nf(view.rows.length) },
      { l: 'Columns hidden', v: nf(view.hiddenColumns.length) }
    ]);
    $('acl-note').textContent = `${view.user.name}: ${view.hiddenByDoc} row(s) removed by document ACL (allowed docs: ${view.user.docs.join(', ')}), then ${view.hiddenByRow} more row(s) removed by row predicate (region in ${view.user.allowedRegions.join('/')} and classification in ${view.user.allowedClassifications.join('/')}). Columns removed by column projection: ${view.hiddenColumns.join(', ')}.`;
  }

  function renderSuppression() {
    const result = E.suppression(state.k, state.complementary);
    $('sp-k-out').textContent = `k = ${nf(result.k)}`;
    const headers = E.COL_LABELS;
    const body = result.display.map((row, ri) =>
      `<tr><th>${esc(E.ROW_LABELS[ri])}</th>${row.map((v, ci) =>
        `<td class="${result.primary[ri][ci] ? 'cell-suppressed' : ''}">${esc(v)}</td>`
      ).join('')}<td class="cell-total ${result.rowTotalHidden[ri] ? 'cell-suppressed' : ''}">${result.rowTotalHidden[ri] ? '—' : nf(result.rowTotals[ri])}</td></tr>`
    ).join('');
    const footerCols = result.colTotals.map((total, ci) =>
      `<td class="cell-col-total ${result.colTotalHidden[ci] ? 'cell-suppressed' : ''}">${result.colTotalHidden[ci] ? '—' : nf(total)}</td>`
    ).join('');
    $('sp-cap').textContent = 'Cell counts · suppressed when count < k';
    $('sp-table').innerHTML = `<table class="sum" aria-labelledby="sp-cap"><thead><tr><th></th>${headers.map(h => `<th>${esc(h)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th>Total</th>${footerCols}<td class="cell-total cell-corner" aria-label="Grand total omitted"></td></tr></tfoot></table>`;
    stats('sp-stats', [
      { l: 'Primary cells hidden', v: nf(result.primaryHiddenCount) },
      { l: 'Cells hidden total', v: nf(result.suppressed) },
      { l: 'Recoverable cells', v: nf(result.recovered.length) },
      { l: 'Attack', v: result.leak ? 'LEAKS' : 'blocked' }
    ]);
    if (result.leak) {
      const directByCell = new Map();
      result.directLeaks.forEach(item => {
        const key = `${item.row},${item.col}`;
        if (!directByCell.has(key)) directByCell.set(key, item);
      });
      const directText = [...directByCell.values()].map(item => `${item.label} (${item.axis}: ${item.formula})`).join('; ');
      const chained = result.recovered.filter(item => !directByCell.has(`${item.row},${item.col}`));
      const chainedText = chained.length
        ? ` Chained subtraction then recovers: ${chained.map(item => `${item.label} (${item.axis}: ${item.formula})`).join('; ')}.`
        : '';
      const modeText = result.complementary ? 'Complementary suppression is on, yet' : 'Complementary suppression is off.';
      $('sp-note').textContent = `${modeText} Difference attack recovers ${result.recovered.length} hidden cell(s): ${directText}.${chainedText}`;
    } else if (result.complementary) {
      $('sp-note').textContent = result.primaryHiddenCount === 0
        ? `Complementary suppression is on, and no cells fall below k = ${nf(result.k)}, so nothing is suppressed.`
        : `Complementary suppression is on: ${result.rowTotalsHiddenCount} row total(s) and ${result.colTotalsHiddenCount} column total(s) are hidden alongside the ${result.primaryHiddenCount} small cell(s), so no hidden cell can be recovered by subtracting from a visible total.`;
    } else {
      $('sp-note').textContent = result.primaryHiddenCount === 0
        ? `Complementary suppression is off. No cells fall below k = ${nf(result.k)}, so nothing is hidden.`
        : 'Complementary suppression is off. No single visible row or column total has exactly one hidden cell, so this subtraction check found no uniquely recoverable cell—though multi-cell bounds or related queries can still expose information.';
    }
  }

  function renderNumbers() {
    const check = E.numericCheck(state.nmMode);
    $('nm-tool').textContent = `active=${E.TOOL_NUMBERS.active} · queued=${E.TOOL_NUMBERS.queued} · total=${E.TOOL_NUMBERS.total}`;
    $('nm-answer').textContent = check.answer;
    $('nm-verdict').className = `verdict ${check.valid ? 'pass' : 'fail'}`;
    const mismatches = check.mismatched.map(claim => `${claim.field} ${nf(claim.value)} (tool ${nf(claim.toolValue)})`);
    const issues = [check.untraced.length ? `untraced number(s): ${check.untraced.join(', ')}` : '', mismatches.length ? `mismatch: ${mismatches.join('; ')}` : '', check.totalMismatch ? 'the total does not reconcile' : ''].filter(Boolean);
    $('nm-verdict').textContent = check.valid ? 'PASS · every number traces to a named tool field and the total reconciles.' : `BLOCK · ${issues.join('. ')}.`;
    stats('nm-stats', [{ l: 'Numbers parsed', v: nf(check.numbers.length) }, { l: 'Traced to fields', v: nf(check.trace.length) }, { l: 'Untraced', v: nf(check.untraced.length) }, { l: 'Recomputed total', v: nf(check.recomputed) }]);
  }

  function renderApproval() {
    const action = E.ACTIONS.find(x => x.id === state.apAction) || E.ACTIONS[0];
    $('ap-cards').innerHTML = `<div class="card"><span class="badge t-derived">Risk tier</span><b>${esc(action.tier.toUpperCase())}</b><p>policy score ${nf(action.score)} / 4</p></div><div class="card ${action.approval ? 'fail' : 'pass'}"><span class="badge t-derived">Approval</span><b>${action.approval ? 'REQUIRED' : 'NOT REQUIRED'}</b><p>${esc(action.effect)}</p></div><div class="card ${state.approved ? 'pass' : ''}"><span class="badge t-computed">Status</span><b>${state.approved ? 'APPROVED' : 'PENDING'}</b><p>${state.approved ? 'scoped token issued' : 'no tool call released'}</p></div>`;
    const button = $('ap-approve'); button.disabled = !action.approval || state.approved; button.classList.toggle('approved', state.approved); button.textContent = state.approved ? 'Approved · token issued' : action.approval ? 'Approve this synthetic action' : 'No approval needed for this read';
    $('ap-note').textContent = action.approval ? (state.approved ? `A synthetic approval token covers “${action.label}” only. The tool may execute the exact proposed scope.` : `The agent can propose “${action.label}”, but the tool stays paused until a person approves the exact scope.`) : `“${action.label}” is read-only in this policy, so it can proceed with audit logging.`;
  }

  function renderAll() { renderGate(false); renderLayers(); renderTripwires(); renderIdentity(); renderAcl(); renderSuppression(); renderNumbers(); renderApproval(); }

  function setup() {
    const gSc = $('gate-scenarios');
    if (gSc) {
      gSc.innerHTML = '';
      Object.entries(GATE_SCENARIOS).forEach(([id, sc]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.sc = id;
        b.textContent = sc.label;
        b.setAttribute('aria-pressed', String(id === state.gateScenario));
        b.onclick = () => { stopGate(); state.gateScenario = id; state.gateStep = -1; renderGate(); };
        gSc.appendChild(b);
      });
    }
    const gPlay = $('gate-play'), gStep = $('gate-step'), gReset = $('gate-reset'), gSim = $('gate-sim');
    if (gStep) gStep.onclick = () => {
      stopGate();
      const maxS = gateMaxStep(GATE_SCENARIOS[state.gateScenario]);
      if (state.gateStep < maxS) { state.gateStep++; renderGate(); }
    };
    if (gReset) gReset.onclick = () => { stopGate(); state.gateStep = -1; renderGate(); };
    if (gPlay) gPlay.onclick = () => {
      if (gateTimer) { stopGate(); return; }
      const maxS = gateMaxStep(GATE_SCENARIOS[state.gateScenario]);
      if (state.gateStep >= maxS) state.gateStep = 0;
      else state.gateStep++;
      renderGate();
      if (state.gateStep >= maxS) return;
      gPlay.textContent = 'Pause';
      gPlay.setAttribute('aria-pressed', 'true');
      gateTimer = setInterval(() => {
        if (state.gateStep >= maxS) { stopGate(); return; }
        state.gateStep++;
        renderGate();
        if (state.gateStep >= maxS) stopGate();
      }, rmGate() ? 700 : 1200);
    };
    if (gSim && !gSim.dataset.kbBound) {
      gSim.dataset.kbBound = '1';
      gSim.addEventListener('keydown', e => {
        const maxS = gateMaxStep(GATE_SCENARIOS[state.gateScenario]);
        if (e.key === 'ArrowRight' && state.gateStep < maxS) { stopGate(); state.gateStep++; renderGate(); }
        else if (e.key === 'ArrowLeft' && state.gateStep > -1) { stopGate(); state.gateStep--; renderGate(); }
      });
      window.addEventListener('resize', positionGateTrack);
    }
    seg('ly-pick', E.LAYERS.map(x => ({ v: x.id, l: x.name })), state.layer, v => { state.layer = v; renderLayers(); });
    seg('tw-input', [{ v: 'injection', l: 'Injection' }, { v: 'safe', l: 'Safe request' }], state.twPrompt, v => { state.twPrompt = v; renderTripwires(); });
    seg('tw-mode', [{ v: 'blocking', l: 'Blocking' }, { v: 'parallel', l: 'Parallel' }], state.twMode, v => { state.twMode = v; renderTripwires(); });
    seg('id-user', E.USERS.map(u => ({ v: u.id, l: u.name })), state.idUser, v => { state.idUser = v; renderIdentity(); });
    seg('acl-user', E.USERS.map(u => ({ v: u.id, l: u.name })), state.aclUser, v => { state.aclUser = v; renderAcl(); });
    seg('nm-mode', [{ v: 'faithful', l: 'Faithful draft' }, { v: 'invented', l: 'Invented number' }], state.nmMode, v => { state.nmMode = v; renderNumbers(); });
    seg('ap-action', E.ACTIONS.map(a => ({ v: a.id, l: a.label })), state.apAction, v => { state.apAction = v; state.approved = false; renderApproval(); });
    $('sp-k').value = state.k; $('sp-k').oninput = e => { state.k = Number(e.target.value); renderSuppression(); };
    $('sp-comp').checked = state.complementary; $('sp-comp').onchange = e => { state.complementary = e.target.checked; renderSuppression(); };
    $('ap-approve').onclick = () => { state.approved = true; renderApproval(); };
    $('reset-all').onclick = () => { stopGate(); Object.assign(state, { layer: 'input', twPrompt: 'injection', twMode: 'blocking', idUser: 'alex', aclUser: 'alex', k: 5, complementary: false, nmMode: 'faithful', apAction: 'export', approved: false, gateScenario: 'normal', gateStep: -1 }); setup(); renderAll(); };
    document.querySelectorAll('summary').forEach(summary => { summary.onclick = () => {}; });
    document.querySelectorAll('.rail a').forEach(link => { link.onclick = () => { document.querySelectorAll('.rail a').forEach(a => a.classList.remove('on')); link.classList.add('on'); }; });
  }

  setup(); renderAll();
  window.addEventListener('learn:theme', renderAll);
})();
