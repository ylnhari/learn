(() => {
  'use strict';
  const E = window.EvalsEngine;
  const $ = id => document.getElementById(id);
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (v, d = 0) => nf(100 * v, d) + '%';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const segSync = {};
  function seg(id, opts, init, cb) {
    const box = $(id);
    box.innerHTML = '';
    const btns = opts.map(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.l;
      b.dataset.val = String(o.v);
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => {
        btns.forEach(c => c.setAttribute('aria-pressed', 'false'));
        b.setAttribute('aria-pressed', 'true');
        cb(o.v);
      };
      box.appendChild(b);
      return b;
    });
    segSync[id] = val => btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.val === String(val))));
  }

  const multiSync = {};
  function multi(id, opts, state, cb) {
    const box = $(id);
    box.innerHTML = '';
    const btns = opts.map(o => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.l;
      b.dataset.key = o.v;
      b.setAttribute('aria-pressed', String(!!state[o.v]));
      b.onclick = () => {
        state[o.v] = !state[o.v];
        b.setAttribute('aria-pressed', String(!!state[o.v]));
        cb();
      };
      box.appendChild(b);
      return b;
    });
    multiSync[id] = st => btns.forEach(b => b.setAttribute('aria-pressed', String(!!st[b.dataset.key])));
  }

  const stats = (id, list) => {
    $(id).innerHTML = list.map(s => `<div class="stat ${s.cls || ''}"><span>${esc(s.l)}</span><b>${esc(s.v)}</b></div>`).join('');
  };

  const bars = (id, rows, maxV) => {
    const denom = maxV > 0 ? maxV : 1;
    $(id).innerHTML = rows.map(r => {
      const w = r.v <= 0 ? 0 : Math.min(100, (100 * r.v) / denom);
      const cls = r.v <= 0 ? 'zero' : '';
      return `<div class="hbar ${r.cls || ''}"><span class="hbar-lbl">${esc(r.l)}</span><span class="hbar-track"><i class="${cls}" style="width:${w.toFixed(2)}%"></i></span><b>${esc(r.t)}</b></div>`;
    }).join('');
  };

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function svgWidth(el, fallback) {
    const parent = el.parentElement;
    if (!parent) return fallback;
    const style = getComputedStyle(parent);
    const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const w = Math.floor(parent.clientWidth - pad);
    return w >= 240 ? Math.min(760, w) : fallback;
  }

  /* =====================================================================
   * 01 Layered evals
   * ===================================================================== */
  const LY_PRESETS = {
    happy: { fault: 'none', checks: { plan: true, tool: true, args: true, retrieval: true, answer: true, safety: true } },
    failure: { fault: 'bad_args', checks: { plan: false, tool: false, args: false, retrieval: false, answer: true, safety: false } },
    edge: { fault: 'lucky_answer', checks: { plan: false, tool: true, args: true, retrieval: false, answer: true, safety: true } }
  };
  const ly = { preset: 'failure', fault: LY_PRESETS.failure.fault, checks: { ...LY_PRESETS.failure.checks } };

  function renderLayers() {
    const res = E.evaluateLayeredRuns(ly.fault, ly.checks);
    const svg = $('ly-svg');
    const W = svgWidth(svg, 640);
    const compact = W < 470;
    const cols = compact ? 3 : 6;
    const rows = Math.ceil(res.layerStats.length / cols);
    const gapX = compact ? 10 : 12;
    const gapY = compact ? 24 : 0;
    const padX = 12;
    const boxW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const boxH = compact ? 74 : 88;
    const startY = 34;
    const H = startY + rows * boxH + (rows - 1) * gapY + 12;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cGood = cssVar('--good', '#0a634b');
    const cBad = cssVar('--bad', '#b01036');
    const cWarn = cssVar('--warn', '#8a3a02');
    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');
    const cSurf = cssVar('--site-surface', '#ffffff');

    const headerTxt = compact
      ? `${res.fault.label.split('(')[0].trim().slice(0, 22)} · ${res.injectedCount}/${res.totalRuns}`
      : `${res.fault.label} · ${res.injectedCount}/${res.totalRuns} runs affected`;
    let out = `<text x="${padX}" y="18" font-size="11.5" font-weight="700" fill="${cInk}">${esc(headerTxt)}</text>`;

    res.layerStats.forEach((ls, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (boxW + gapX);
      const y = startY + row * (boxH + gapY);
      const caught = ls.enabled && ls.failedCount > 0;
      const missedHere = !ls.enabled && ls.failedCount > 0;
      const stroke = caught ? cGood : missedHere ? cBad : ls.enabled ? cInk : cLine;
      const dash = ls.enabled ? '' : 'stroke-dasharray="5 3"';
      const fill = caught ? `color-mix(in srgb, ${cGood} 11%, ${cSurf})` : missedHere ? `color-mix(in srgb, ${cBad} 9%, ${cSurf})` : cSurf;
      const statusTxt = caught ? `caught ${ls.caughtCount}` : missedHere ? `blind ${ls.failedCount}` : ls.enabled ? 'clean' : 'off';
      const statusCol = caught ? cGood : missedHere ? cBad : cMuted;

      out += `<rect x="${x.toFixed(1)}" y="${y}" width="${boxW.toFixed(1)}" height="${boxH}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${caught || missedHere ? 2 : 1.2}" ${dash}></rect>`;
      out += `<text x="${(x + boxW / 2).toFixed(1)}" y="${y + 22}" text-anchor="middle" font-size="11" font-weight="700" fill="${cInk}">${esc(compact ? ls.label.replace('Final answer', 'Answer').replace('Tool choice', 'Tool') : ls.label)}</text>`;
      out += `<text x="${(x + boxW / 2).toFixed(1)}" y="${y + 43}" text-anchor="middle" font-size="10.5" fill="${cMuted}">${ls.enabled ? 'checked' : 'unchecked'}</text>`;
      out += `<text x="${(x + boxW / 2).toFixed(1)}" y="${y + 63}" text-anchor="middle" font-size="11" font-weight="600" fill="${statusCol}">${esc(statusTxt)}</text>`;

      if (col < cols - 1) {
        const ax1 = x + boxW + 1;
        const ax2 = x + boxW + gapX - 2;
        const ay = y + boxH / 2;
        out += `<line x1="${ax1.toFixed(1)}" y1="${ay}" x2="${ax2.toFixed(1)}" y2="${ay}" stroke="${cMuted}" stroke-width="1.4"></line>`;
      }
    });

    svg.innerHTML = out;

    const footEl = $('ly-svg-foot');
    if (res.injectedCount === 0) {
      footEl.className = 'svg-foot good';
      footEl.textContent = 'Baseline clean: 0 faulty runs.';
    } else if (res.missedCount > 0) {
      footEl.className = 'svg-foot bad';
      footEl.textContent = `Result: ${res.missedCount} of ${res.injectedCount} faulty runs slipped past enabled checks.`;
    } else {
      footEl.className = 'svg-foot good';
      footEl.textContent = `Result: all ${res.injectedCount} faulty runs were caught by at least one layer.`;
    }

    stats('ly-stats', [
      { l: 'Faulty runs (of 40)', v: String(res.injectedCount) },
      { l: 'Caught by enabled checks', v: res.injectedCount ? `${res.caughtCount} (${pc(res.catchRate)})` : '—', cls: res.missedCount === 0 && res.injectedCount > 0 ? 'good' : '' },
      { l: 'Missed (silent bugs)', v: String(res.missedCount), cls: res.missedCount > 0 ? 'bad' : 'good' },
      { l: 'Caught by final answer alone', v: res.injectedCount ? `${res.answerOnlyCaught} (${pc(res.answerOnlyRate)})` : '—', cls: res.answerOnlyCaught < res.injectedCount ? 'warn' : '' }
    ]);

    bars('ly-bars', res.layerStats.map(ls => ({
      l: ls.label + (ls.enabled ? ' (on)' : ' (off)'),
      v: ls.failedCount,
      t: `${ls.failedCount} failed`,
      cls: ls.failedCount === 0 ? '' : ls.enabled ? 'ok' : 'over'
    })), Math.max(res.injectedCount, 1));

    const noFailNote = res.noFailureCount > 0
      ? ` ${res.noFailureCount} other seeded attempt(s) rolled no failing layer (no fault materialized), so they are excluded from faulty and missed counts.`
      : '';
    const luckyNote = res.faultId === 'lucky_answer' && res.injectedCount > 0
      ? ` In ${res.injectedCount - res.answerOnlyCaught} of the ${res.injectedCount} faulty runs, an inner layer failed while the final answer still passed (a lucky guess).`
      : '';
    $('ly-note').textContent = res.injectedCount === 0
      ? res.fault.summary
      : `${res.fault.summary} Inner layers caught ${res.innerOnlyCaught} extra run(s) that final-answer-only checking missed.${luckyNote}${noFailNote}`;
  }

  function applyLayerPreset(key) {
    ly.preset = key;
    const p = LY_PRESETS[key];
    ly.fault = p.fault;
    Object.assign(ly.checks, p.checks);
    segSync['ly-fault'](ly.fault);
    multiSync['ly-checks'](ly.checks);
    renderLayers();
  }

  seg('ly-presets', [
    { v: 'happy', l: 'Happy (clean)' },
    { v: 'failure', l: 'Failure (answer-only)' },
    { v: 'edge', l: 'Edge (lucky guess)' }
  ], ly.preset, applyLayerPreset);
  seg('ly-fault', Object.entries(E.LAYER_FAULTS).map(([v, f]) => ({ v, l: f.label.split(' ')[0] + (v === 'none' ? '' : v === 'plan_loop' ? ' loop' : v === 'wrong_tool' ? ' tool' : v === 'bad_args' ? ' args' : v === 'stale_retrieval' ? ' RAG' : v === 'lucky_answer' ? ' guess' : ' claim') })), ly.fault, v => {
    ly.fault = v; ly.preset = ''; segSync['ly-presets'](''); renderLayers();
  });
  multi('ly-checks', E.EVAL_LAYERS.map(l => ({ v: l.id, l: l.label })), ly.checks, () => {
    ly.preset = ''; segSync['ly-presets'](''); renderLayers();
  });

  /* =====================================================================
   * 02 Trace anatomy
   * ===================================================================== */
  const TR_DEFAULT = { traceId: 'happy', redact: 'redacted', selectedId: 'sp-t1' };
  const tr = { ...TR_DEFAULT };

  function renderTraces() {
    const data = E.computeTraceRollups(tr.traceId);
    if (!data.spans.some(s => s.id === tr.selectedId)) tr.selectedId = data.spans[0].id;
    const sel = data.spans.find(s => s.id === tr.selectedId);

    const svg = $('tr-svg');
    const W = svgWidth(svg, 640);
    const compact = W < 470;
    const rowH = 46;
    const topY = 30;
    const padX = 10;
    const labelW = compact ? Math.round(W * 0.44) : Math.round(W * 0.36);
    const barX0 = padX + labelW + 10;
    const barW = W - barX0 - 12;
    const H = topY + data.spans.length * rowH + 14;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');
    const cAccent = cssVar('--site-accent', '#6a4fd0');
    const cSurf = cssVar('--site-surface', '#ffffff');
    const cKind = {
      agent: cssVar('--dense', '#5b3fc4'),
      generation: cssVar('--sparse', '#035d90'),
      tool: cssVar('--good', '#0a634b'),
      retry: cssVar('--warn', '#8a3a02'),
      guardrail: cssVar('--bad', '#b01036'),
      custom: cssVar('--muted-strong', '#55516c')
    };

    const maxMs = Math.max(data.wallMs, 100);
    const traceHdr = compact ? `${data.id.slice(0, 14)}…${data.id.slice(-4)}` : data.id;
    let out = `<text x="${padX}" y="18" font-size="11" font-weight="700" fill="${cInk}">${esc(traceHdr)}</text>`;
    out += `<text x="${W - 12}" y="18" text-anchor="end" font-size="10.5" fill="${cMuted}">0–${nf(maxMs)} ms</text>`;

    data.spans.forEach((s, i) => {
      const y = topY + i * rowH;
      const isSel = s.id === tr.selectedId;
      const indent = s.depth * 10;
      const shortName = s.name.replace('generation_span: ', 'gen: ').replace('function_span: ', 'tool: ').replace('guardrail_span: ', 'guard: ').replace('agent_span: ', 'agent: ').replace('custom_span: ', 'custom: ');
      const maxChars = compact ? 17 : 26;
      const disp = shortName.length > maxChars ? shortName.slice(0, maxChars - 1) + '…' : shortName;
      const x1 = barX0 + (s.startMs / maxMs) * barW;
      const bw = Math.max(6, ((s.endMs - s.startMs) / maxMs) * barW);
      const col = s.status === 'error' ? cssVar('--bad', '#b01036') : s.status === 'paused' ? cssVar('--warn', '#8a3a02') : cKind[s.kind];
      const bgFill = isSel ? `color-mix(in srgb, ${cAccent} 14%, ${cSurf})` : 'transparent';

      out += `<g class="span-row" data-span-id="${s.id}" tabindex="0" role="button" aria-label="Inspect ${esc(s.name)}, ${s.selfMs} ms, ${s.status}">`;
      out += `<rect class="span-hit" x="2" y="${y + 2}" width="${W - 4}" height="${rowH - 4}" rx="6" fill="${bgFill}" stroke="${isSel ? cAccent : 'transparent'}" stroke-width="${isSel ? 1.8 : 1}"></rect>`;
      out += `<text x="${padX + indent}" y="${y + 24}" font-size="10.5" font-weight="${isSel ? '700' : '500'}" fill="${cInk}">${esc(disp)}</text>`;
      out += `<rect x="${barX0}" y="${y + 10}" width="${barW.toFixed(1)}" height="14" rx="4" fill="${cLine}" opacity="0.55"></rect>`;
      out += `<rect x="${x1.toFixed(1)}" y="${y + 10}" width="${bw.toFixed(1)}" height="14" rx="4" fill="${col}"></rect>`;
      out += `<text x="${W - 14}" y="${y + 38}" text-anchor="end" font-size="10" fill="${cMuted}">${nf(s.selfMs)} ms${s.rollupTokens ? ' · ' + nf(s.rollupTokens) + ' tok' : ''}</text>`;
      out += `</g>`;
    });
    svg.innerHTML = out;

    svg.querySelectorAll('.span-row').forEach(row => {
      const pick = () => { tr.selectedId = row.dataset.spanId; renderTraces(); };
      row.addEventListener('click', pick);
      row.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); }
      });
    });

    stats('tr-stats', [
      { l: 'Wall-clock latency', v: nf(data.wallMs) + ' ms' },
      { l: 'Sum of leaf durations', v: nf(data.leafSumMs) + ' ms' },
      { l: 'Total tokens (in / out)', v: `${nf(data.totalTokensIn)} / ${nf(data.totalTokensOut)}` },
      { l: 'Roll-up cost', v: '$' + nf(data.totalCostUsd, 4) },
      { l: 'Retries', v: String(data.retryCount), cls: data.retryCount > 0 ? 'warn' : 'good' }
    ]);

    $('tr-inspector').innerHTML = `
      <div class="card">
        <h3>Must record · ${esc(sel.name)}</h3>
        <p class="mono">status: ${esc(sel.status)} · ${nf(sel.selfMs)} ms · roll-up ${nf(sel.rollupTokens)} tok · $${nf(sel.rollupCostUsd, 4)}</p>
        <ul>${sel.mustRecord.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      <div class="card">
        <h3>Must redact / omit</h3>
        <p class="mono">trace_id: ${esc(data.id)}</p>
        <p class="mono">group_id: ${esc(data.groupId)} · parent_id: ${esc(sel.parentId || 'null')}</p>
        <ul>${sel.mustRedact.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>`;

    const exp = E.exportPayloadView(sel, tr.redact);
    $('tr-exp-status').textContent = exp.status;
    $('tr-exp-body').textContent = exp.body;
  }

  seg('tr-presets', [
    { v: 'happy', l: 'Happy (clean)' },
    { v: 'failure', l: 'Failure (timeout + retry)' },
    { v: 'edge', l: 'Edge (approval + PII)' }
  ], tr.traceId, v => { tr.traceId = v; tr.selectedId = 'sp-t1'; renderTraces(); });
  seg('tr-redact', [
    { v: 'raw', l: 'Raw (unsafe)' },
    { v: 'redacted', l: 'Redacted in exporter' },
    { v: 'export_failed', l: 'Redaction error' }
  ], tr.redact, v => { tr.redact = v; renderTraces(); });

  /* =====================================================================
   * 03 Golden sets
   * ===================================================================== */
  const GD_DEFAULT = { preset: 'happy', n: 200, p0: 0.90, drop: 5, mix: 'balanced', added: [] };
  const gd = { ...GD_DEFAULT, added: [] };
  const gdTicketState = {};
  E.FAILURE_TICKETS.forEach(t => { gdTicketState[t.id] = false; });

  function renderGolden() {
    const addedIds = E.FAILURE_TICKETS.filter(t => gdTicketState[t.id]).map(t => t.id);
    const res = E.goldenAnalysis(gd.n, gd.p0, gd.drop, gd.mix, addedIds);

    const svg = $('gd-svg');
    const W = svgWidth(svg, 640);
    const H = 204;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cGood = cssVar('--good', '#0a634b');
    const cBad = cssVar('--bad', '#b01036');
    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');
    const cAccent = cssVar('--site-accent', '#6a4fd0');

    const padL = 62, padR = 20, padT = 28, padB = 34;
    const plotW = W - padL - padR;
    const minP = Math.max(0.45, Math.floor((res.p1 - 0.16) * 20) / 20);
    const maxP = 1.0;
    const xOf = p => padL + ((p - minP) / (maxP - minP)) * plotW;

    const gdTitle = W < 440
      ? `Wilson 95% CI: ${pc(res.p0)} vs ${pc(res.p1)}`
      : `95% Wilson CI: baseline ${pc(res.p0)} vs −${res.deltaPts} pts (${pc(res.p1)})`;
    let out = `<text x="${W < 440 ? 12 : padL}" y="16" font-size="11" font-weight="700" fill="${cInk}">${esc(gdTitle)}</text>`;

    // Grid lines
    for (let g = Math.ceil(minP * 10) / 10; g <= 1.001; g += 0.1) {
      const gx = xOf(Math.min(1, g));
      out += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="${cLine}" stroke-width="1"></line>`;
      out += `<text x="${gx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="${cMuted}">${pc(Math.min(1, g))}</text>`;
    }

    res.compare.forEach((row, i) => {
      const cy = padT + 26 + i * 44;
      const isCur = row.n === gd.n;
      if (isCur) {
        out += `<rect x="4" y="${cy - 18}" width="${W - 8}" height="36" rx="6" fill="none" stroke="${cAccent}" stroke-width="1.5" stroke-dasharray="4 3"></rect>`;
      }
      out += `<text x="12" y="${cy + 4}" font-size="11" font-weight="${isCur ? '700' : '500'}" fill="${cInk}">n=${row.n}</text>`;

      // Baseline bar (slightly above)
      const y0 = cy - 6;
      out += `<line x1="${xOf(row.ci0.lo).toFixed(1)}" y1="${y0}" x2="${xOf(row.ci0.hi).toFixed(1)}" y2="${y0}" stroke="${cGood}" stroke-width="3" stroke-linecap="round"></line>`;
      out += `<circle cx="${xOf(row.ci0.p).toFixed(1)}" cy="${y0}" r="4" fill="${cGood}"></circle>`;

      // Regressed bar (slightly below)
      const y1 = cy + 6;
      out += `<line x1="${xOf(row.ci1.lo).toFixed(1)}" y1="${y1}" x2="${xOf(row.ci1.hi).toFixed(1)}" y2="${y1}" stroke="${cBad}" stroke-width="3" stroke-linecap="round"></line>`;
      out += `<circle cx="${xOf(row.ci1.p).toFixed(1)}" cy="${y1}" r="4" fill="${cBad}"></circle>`;

      if (W >= 420) {
        out += `<text x="${W - 14}" y="${cy + 4}" text-anchor="end" font-size="9.5" fill="${row.overlaps ? cMuted : cGood}">${row.overlaps ? 'overlap' : 'clear'} · ${pc(row.power)} pwr</text>`;
      }
    });
    svg.innerHTML = out;

    stats('gd-stats', [
      { l: `Baseline CI (n=${res.n})`, v: `${pc(res.ci0.lo, 1)}–${pc(res.ci0.hi, 1)}` },
      { l: 'Half-width (±)', v: `±${nf(res.ci0.half * 100, 1)} pts` },
      { l: 'Power (two-sided 5%)', v: pc(res.power, 0), cls: res.power >= 0.8 ? 'good' : res.power >= 0.5 ? 'warn' : 'bad' },
      { l: 'Est. n per arm for 80%', v: res.nFor80 >= 20000 ? '20,000+' : nf(res.nFor80) },
      { l: 'Total set (incl. added)', v: `${nf(res.totalWithAdded)} (+${res.addedCount})` }
    ]);

    bars('gd-bars', res.coverage.map(c => ({
      l: c.label,
      v: c.share,
      t: `${c.count} (${pc(c.share)})`,
      cls: c.underCovered ? 'over' : 'ok'
    })), Math.max(...res.coverage.map(c => c.share), 0.35));

    const under = res.coverage.filter(c => c.underCovered).map(c => c.label);
    $('gd-note').textContent = `${res.overlaps ? 'Confidence intervals overlap' : 'Confidence intervals separate'} at n=${res.n} for a ${res.deltaPts}-point drop from ${pc(res.p0)} to ${pc(res.p1)} (${pc(res.power)} power). ${under.length ? 'Under-covered buckets (<15%): ' + under.join(', ') + '.' : 'All four task buckets meet the 15% coverage floor.'}`;
  }

  function applyGoldenPreset(key) {
    gd.preset = key;
    if (key === 'happy') { gd.n = 200; gd.p0 = 0.90; gd.drop = 5; gd.mix = 'balanced'; }
    else if (key === 'failure') { gd.n = 50; gd.p0 = 0.90; gd.drop = 5; gd.mix = 'skewed'; }
    else { gd.n = 800; gd.p0 = 0.90; gd.drop = 5; gd.mix = 'balanced'; }
    E.FAILURE_TICKETS.forEach(t => { gdTicketState[t.id] = false; });
    segSync['gd-n'](gd.n);
    segSync['gd-p0'](gd.p0);
    segSync['gd-drop'](gd.drop);
    segSync['gd-mix'](gd.mix);
    multiSync['gd-tickets'](gdTicketState);
    renderGolden();
  }

  seg('gd-presets', [
    { v: 'happy', l: 'Happy (n=200)' },
    { v: 'failure', l: 'Failure (n=50, skewed)' },
    { v: 'edge', l: 'Edge (n=800, 5pt)' }
  ], gd.preset, applyGoldenPreset);
  seg('gd-n', [20, 50, 200, 800].map(v => ({ v, l: String(v) })), gd.n, v => { gd.n = v; gd.preset = ''; segSync['gd-presets'](''); renderGolden(); });
  seg('gd-p0', [0.70, 0.85, 0.90, 0.95].map(v => ({ v, l: pc(v) })), gd.p0, v => { gd.p0 = v; gd.preset = ''; segSync['gd-presets'](''); renderGolden(); });
  seg('gd-drop', [2, 5, 10].map(v => ({ v, l: `−${v} pts` })), gd.drop, v => { gd.drop = v; gd.preset = ''; segSync['gd-presets'](''); renderGolden(); });
  seg('gd-mix', [{ v: 'balanced', l: 'Balanced' }, { v: 'skewed', l: 'Skewed to lookups' }], gd.mix, v => { gd.mix = v; gd.preset = ''; segSync['gd-presets'](''); renderGolden(); });
  multi('gd-tickets', E.FAILURE_TICKETS.map(t => ({ v: t.id, l: '+ ' + t.title })), gdTicketState, renderGolden);

  /* =====================================================================
   * 04 Graders, Cohen's kappa, and judge biases
   * ===================================================================== */
  const GR_DEFAULT = { preset: 'happy', mode: 'calibrated_judge', biases: { position: false, length: false, selfPref: false, mitigate: false } };
  const gr = { preset: GR_DEFAULT.preset, mode: GR_DEFAULT.mode, biases: { ...GR_DEFAULT.biases } };

  function renderGraders() {
    const gp = E.GRADER_PRESETS[gr.mode];
    const m = gp.matrix;
    const k = E.computeKappa(m);

    $('gr-matrix').innerHTML = `
      <div class="matrix-grid" role="table" aria-label="2 by 2 human versus grader agreement matrix">
        <div class="matrix-head">n = ${k.n}</div>
        <div class="matrix-head">Grader: PASS</div>
        <div class="matrix-head">Grader: FAIL</div>
        <div class="matrix-head">Human: PASS</div>
        <div class="matrix-cell match"><b>${m.pp}</b><span>True pass</span></div>
        <div class="matrix-cell miss"><b>${m.pf}</b><span>False fail</span></div>
        <div class="matrix-head">Human: FAIL</div>
        <div class="matrix-cell miss"><b>${m.fp}</b><span>False pass</span></div>
        <div class="matrix-cell match"><b>${m.ff}</b><span>True fail</span></div>
      </div>`;

    stats('gr-stats', [
      { l: 'Raw agreement (Po)', v: pc(k.po, 1) },
      { l: 'Chance agreement (Pe)', v: pc(k.pe, 1) },
      { l: 'Cohen’s κ', v: nf(k.kappa, 2), cls: k.kappa >= 0.6 ? 'good' : k.kappa >= 0.4 ? 'warn' : 'bad' },
      { l: 'Agreement band', v: k.band.split(' ')[0] },
      { l: 'Precision / Recall', v: `${pc(k.precision)} / ${pc(k.recall)}` }
    ]);

    $('gr-note').textContent = `${gp.label} (${gp.type}): ${gp.summary} κ = (${nf(k.po, 3)} − ${nf(k.pe, 3)}) / (1 − ${nf(k.pe, 3)}) = ${nf(k.kappa, 2)}.`;

    // Judge biases sublab
    const jb = E.evaluateJudgeBiases(gr.biases);
    const svg = $('jb-svg');
    const W = svgWidth(svg, 640);
    const H = 166;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cGood = cssVar('--good', '#0a634b');
    const cBad = cssVar('--bad', '#b01036');
    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');

    const padX = 12;
    const gap = 8;
    const colW = (W - padX * 2 - gap * 5) / 6;
    const jbTitle = W < 470
      ? `6 pairs: ${jb.flipped} flipped`
      : `6 seeded pairs: ${jb.flipped} verdict(s) flipped from reference winner`;
    let out = `<text x="${padX}" y="18" font-size="11" font-weight="700" fill="${cInk}">${esc(jbTitle)}</text>`;
    jb.rows.forEach((r, idx) => {
      const x = padX + idx * (colW + gap);
      const barMax = 68;
      const mag = Math.min(2.6, Math.abs(r.score));
      const bh = Math.max(10, (mag / 2.6) * barMax);
      const baseLine = 104;
      const col = r.isFlipped ? cBad : cGood;
      out += `<rect x="${x.toFixed(1)}" y="${(baseLine - bh).toFixed(1)}" width="${colW.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="${col}" opacity="0.88"></rect>`;
      out += `<line x1="${x.toFixed(1)}" y1="${baseLine}" x2="${(x + colW).toFixed(1)}" y2="${baseLine}" stroke="${cLine}" stroke-width="1.2"></line>`;
      out += `<text x="${(x + colW / 2).toFixed(1)}" y="${baseLine + 16}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${cInk}">#${r.id}</text>`;
      out += `<text x="${(x + colW / 2).toFixed(1)}" y="${baseLine + 32}" text-anchor="middle" font-size="9.5" fill="${col}">${r.trueWinner}→${r.judgeWinner}</text>`;
      out += `<text x="${(x + colW / 2).toFixed(1)}" y="${baseLine + 48}" text-anchor="middle" font-size="9.5" fill="${cMuted}">${r.isFlipped ? 'flip' : 'ok'}</text>`;
    });
    svg.innerHTML = out;

    stats('jb-stats', [
      { l: 'Verdicts matching ref', v: `${jb.unchanged} / ${jb.total}`, cls: jb.flipped === 0 ? 'good' : 'warn' },
      { l: 'Flipped by bias', v: String(jb.flipped), cls: jb.flipped > 0 ? 'bad' : 'good' },
      { l: 'Pairwise agreement', v: pc(jb.agreement) }
    ]);

    $('jb-table').innerHTML = `<table class="sum"><thead><tr><th>Pair</th><th>Task</th><th>Lengths (A/B)</th><th>Ref → Judge</th><th>Bias shift</th></tr></thead><tbody>${jb.rows.map(r => `<tr class="${r.isFlipped ? 'picked' : ''}"><td>#${r.id}</td><td>${esc(r.task)}</td><td>${r.aLen} / ${r.bLen} tok</td><td class="${r.isFlipped ? 'neg' : 'pos'}">${r.trueWinner} → ${r.judgeWinner}${r.isFlipped ? ' (flip)' : ''}</td><td>${esc(r.biasNote)}</td></tr>`).join('')}</tbody></table>`;
  }

  function applyGraderPreset(key) {
    gr.preset = key;
    if (key === 'happy') {
      gr.mode = 'calibrated_judge';
      gr.biases = { position: false, length: false, selfPref: false, mitigate: false };
    } else if (key === 'failure') {
      gr.mode = 'loose_judge';
      gr.biases = { position: true, length: true, selfPref: true, mitigate: false };
    } else {
      gr.mode = 'strict_code';
      gr.biases = { position: true, length: true, selfPref: false, mitigate: true };
    }
    segSync['gr-mode'](gr.mode);
    multiSync['jb-toggles'](gr.biases);
    renderGraders();
  }

  seg('gr-presets', [
    { v: 'happy', l: 'Happy (calibrated)' },
    { v: 'failure', l: 'Failure (loose + biased)' },
    { v: 'edge', l: 'Edge (strict + mitigated)' }
  ], gr.preset, applyGraderPreset);
  seg('gr-mode', Object.entries(E.GRADER_PRESETS).map(([v, g]) => ({ v, l: g.label })), gr.mode, v => {
    gr.mode = v; gr.preset = ''; segSync['gr-presets'](''); renderGraders();
  });
  multi('jb-toggles', [
    { v: 'position', l: 'Position bias' },
    { v: 'length', l: 'Length bias' },
    { v: 'selfPref', l: 'Self-preference' },
    { v: 'mitigate', l: 'Mitigate (swap + rubric)' }
  ], gr.biases, () => {
    gr.preset = ''; segSync['gr-presets'](''); renderGraders();
  });

  /* =====================================================================
   * 05 Eval gates in CI (pass^k vs pass@k)
   * ===================================================================== */
  const GT_DEFAULT = { preset: 'failure', cand: 'flaky_regression', metric: 'pass_power_k', k: 3, aThr: 0.80, sThr: 0.95 };
  const gt = { ...GT_DEFAULT };

  function renderGates() {
    const thresholds = { tool: 0.85, retrieval: 0.80, answer: gt.aThr, safety: gt.sThr };
    const res = E.evaluateGate(gt.cand, gt.k, gt.metric, thresholds);

    const vEl = $('gt-verdict');
    const vCls = res.verdict === 'SHIP' ? 'ship' : res.verdict === 'BLOCK' ? 'block' : 'more_data';
    vEl.className = 'verdict-banner ' + vCls;
    vEl.innerHTML = `<span>CI Gate Verdict: <b>${res.verdict}</b></span><span>${esc(res.candidate.label)} · ${gt.metric === 'pass_power_k' ? 'pass^' : 'pass@'}${gt.k}</span>`;

    const svg = $('gt-svg');
    const W = svgWidth(svg, 640);
    const H = 212;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cSparse = cssVar('--sparse', '#035d90');
    const cDense = cssVar('--dense', '#5b3fc4');
    const cWarn = cssVar('--warn', '#8a3a02');
    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');

    const padL = 44, padR = 20, padT = 26, padB = 30;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const xOf = k => padL + ((k - 1) / 7) * pw;
    const yOf = p => padT + (1 - p) * ph;

    const gtTitle = W < 440
      ? `Answer curves (p = ${pc(res.candidate.probs.answer)})`
      : `Answer layer theory curves (p = ${pc(res.candidate.probs.answer)} per trial)`;
    let out = `<text x="${W < 440 ? 12 : padL}" y="15" font-size="11" font-weight="700" fill="${cInk}">${esc(gtTitle)}</text>`;

    [0, 0.25, 0.5, 0.75, 1].forEach(gv => {
      const gy = yOf(gv);
      out += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="${cLine}" stroke-width="1"></line>`;
      out += `<text x="${padL - 6}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="${cMuted}">${pc(gv)}</text>`;
    });

    for (let k = 1; k <= 8; k++) {
      out += `<text x="${xOf(k).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${k === gt.k ? cInk : cMuted}" font-weight="${k === gt.k ? '700' : '400'}">${k}</text>`;
    }

    // Vertical marker at chosen k
    out += `<line x1="${xOf(gt.k).toFixed(1)}" y1="${padT}" x2="${xOf(gt.k).toFixed(1)}" y2="${H - padB}" stroke="${cInk}" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"></line>`;

    // Horizontal threshold line
    const ty = yOf(gt.aThr);
    out += `<line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="${cWarn}" stroke-width="1.6" stroke-dasharray="6 4"></line>`;

    const pathAt = res.curves.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.k).toFixed(1)},${yOf(pt.passAtK).toFixed(1)}`).join(' ');
    const pathPow = res.curves.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.k).toFixed(1)},${yOf(pt.passPowerK).toFixed(1)}`).join(' ');
    out += `<path d="${pathAt}" fill="none" stroke="${cSparse}" stroke-width="2.5"></path>`;
    out += `<path d="${pathPow}" fill="none" stroke="${cDense}" stroke-width="2.5"></path>`;

    out += `<circle cx="${xOf(gt.k).toFixed(1)}" cy="${yOf(res.theoryAtK).toFixed(1)}" r="5" fill="${cSparse}"></circle>`;
    out += `<circle cx="${xOf(gt.k).toFixed(1)}" cy="${yOf(res.theoryPowerK).toFixed(1)}" r="5" fill="${cDense}"></circle>`;
    svg.innerHTML = out;

    stats('gt-stats', [
      { l: `Theory pass@${gt.k}`, v: pc(res.theoryAtK, 1) },
      { l: `Theory pass^${gt.k}`, v: pc(res.theoryPowerK, 1), cls: res.theoryPowerK < gt.aThr ? 'bad' : 'good' },
      { l: 'Observed answer (n=80)', v: pc(res.answerScore, 1) },
      { l: 'Gap (pass@k − pass^k)', v: `${nf((res.theoryAtK - res.theoryPowerK) * 100, 1)} pts` }
    ]);

    $('gt-table').innerHTML = `<table class="sum"><thead><tr><th>Layer</th><th>Passed</th><th>Score</th><th>95% Wilson CI</th><th>Threshold</th><th>Status</th></tr></thead><tbody>${res.layers.map(l => {
      const cls = l.status === 'ship' ? 'pos' : l.status === 'block' ? 'neg' : 'wrn';
      const lbl = l.status === 'ship' ? 'PASS' : l.status === 'block' ? 'BLOCK' : 'MORE DATA';
      return `<tr><td>${esc(l.label)}</td><td>${l.passed}/${l.n}</td><td>${pc(l.score, 1)}</td><td>${pc(l.lo, 1)}–${pc(l.hi, 1)}</td><td>${pc(l.threshold, 0)}</td><td class="${cls}">${lbl}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function applyGatePreset(key) {
    gt.preset = key;
    if (key === 'happy') { gt.cand = 'solid_upgrade'; gt.metric = 'pass_power_k'; gt.k = 3; gt.aThr = 0.75; gt.sThr = 0.95; }
    else if (key === 'failure') { gt.cand = 'flaky_regression'; gt.metric = 'pass_power_k'; gt.k = 3; gt.aThr = 0.80; gt.sThr = 0.95; }
    else { gt.cand = 'borderline_noise'; gt.metric = 'pass_power_k'; gt.k = 1; gt.aThr = 0.80; gt.sThr = 0.95; }
    segSync['gt-cand'](gt.cand);
    segSync['gt-metric'](gt.metric);
    segSync['gt-k'](gt.k);
    segSync['gt-athr'](gt.aThr);
    segSync['gt-sthr'](gt.sThr);
    renderGates();
  }

  seg('gt-presets', [
    { v: 'happy', l: 'Happy (SHIP)' },
    { v: 'failure', l: 'Failure (BLOCK)' },
    { v: 'edge', l: 'Edge (MORE DATA)' }
  ], gt.preset, applyGatePreset);
  seg('gt-cand', Object.entries(E.GATE_CANDIDATES).map(([v, c]) => ({ v, l: c.label })), gt.cand, v => { gt.cand = v; gt.preset = ''; segSync['gt-presets'](''); renderGates(); });
  seg('gt-metric', [{ v: 'pass_power_k', l: 'pass^k (all pass)' }, { v: 'pass_at_k', l: 'pass@k (any pass)' }], gt.metric, v => { gt.metric = v; gt.preset = ''; segSync['gt-presets'](''); renderGates(); });
  seg('gt-k', [1, 3, 5, 8].map(v => ({ v, l: `k=${v}` })), gt.k, v => { gt.k = v; gt.preset = ''; segSync['gt-presets'](''); renderGates(); });
  seg('gt-athr', [0.75, 0.80, 0.90].map(v => ({ v, l: pc(v) })), gt.aThr, v => { gt.aThr = v; gt.preset = ''; segSync['gt-presets'](''); renderGates(); });
  seg('gt-sthr', [0.95, 1.0].map(v => ({ v, l: pc(v) })), gt.sThr, v => { gt.sThr = v; gt.preset = ''; segSync['gt-presets'](''); renderGates(); });

  /* =====================================================================
   * 06 Online monitoring & drift
   * ===================================================================== */
  const MN_DEFAULT = { preset: 'failure', scen: 'drift', metric: 'tool_error', rule: 'balanced', win: 2 };
  const mn = { ...MN_DEFAULT };

  function fmtVal(metricId, v) {
    if (metricId === 'cost') return '$' + nf(v, 3);
    if (metricId === 'judge') return nf(v, 2);
    return nf(v, 1) + '%';
  }

  function renderMonitor() {
    const res = E.evaluateMonitor(mn.scen, mn.metric, mn.rule, mn.win);
    const m = res.metric;
    const svg = $('mn-svg');
    const W = svgWidth(svg, 640);
    const H = 212;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const cSparse = cssVar('--sparse', '#035d90');
    const cWarn = cssVar('--warn', '#8a3a02');
    const cBad = cssVar('--bad', '#b01036');
    const cInk = cssVar('--site-ink', '#1c1a2b');
    const cMuted = cssVar('--muted-strong', '#55516c');
    const cLine = cssVar('--site-line', '#e2dfeb');

    const padL = 52, padR = 16, padT = 26, padB = 30;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const xOf = d => padL + ((d - 1) / 29) * pw;
    const yOf = v => padT + (1 - (v - m.minY) / (m.maxY - m.minY)) * ph;

    const mnTitle = W < 440
      ? `${m.label.replace('Sampled judge score', 'Judge').replace('Tool-error rate', 'Tool error').replace('Cost per task', 'Cost')} · ${m.dir === 'above' ? '≥' : '≤'} ${fmtVal(mn.metric, res.threshold)} (${mn.win}d)`
      : `${m.label} · alert ${m.dir === 'above' ? '≥' : '≤'} ${fmtVal(mn.metric, res.threshold)} for ${mn.win}d`;
    let out = `<text x="${W < 440 ? 12 : padL}" y="15" font-size="11" font-weight="700" fill="${cInk}">${esc(mnTitle)}</text>`;

    // Shade drift window
    if (mn.scen === 'drift' || mn.scen === 'spike_drift') {
      const ds = mn.scen === 'drift' ? 18 : 22;
      out += `<rect x="${xOf(ds).toFixed(1)}" y="${padT}" width="${(xOf(30) - xOf(ds)).toFixed(1)}" height="${ph}" fill="${cBad}" opacity="0.08"></rect>`;
      out += `<text x="${(xOf(ds) + 4).toFixed(1)}" y="${padT + 13}" font-size="9.5" fill="${cBad}">drift</text>`;
    }

    // Y ticks
    [0, 0.5, 1].forEach(f => {
      const val = m.minY + f * (m.maxY - m.minY);
      const gy = yOf(val);
      out += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="${cLine}" stroke-width="1"></line>`;
      out += `<text x="${padL - 6}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="${cMuted}">${fmtVal(mn.metric, val)}</text>`;
    });

    // X ticks
    [1, 10, 20, 30].forEach(d => {
      out += `<text x="${xOf(d).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${cMuted}">D${d}</text>`;
    });

    // Threshold line
    const ty = yOf(res.threshold);
    out += `<line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="${cWarn}" stroke-width="1.6" stroke-dasharray="6 4"></line>`;

    // Series line
    const pathD = res.series.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.day).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
    out += `<path d="${pathD}" fill="none" stroke="${cSparse}" stroke-width="2.2"></path>`;

    // Alert markers
    const alertSet = new Set(res.current.alertDays);
    res.series.forEach(p => {
      if (alertSet.has(p.day)) {
        out += `<circle cx="${xOf(p.day).toFixed(1)}" cy="${yOf(p.value).toFixed(1)}" r="4.2" fill="${cBad}"></circle>`;
      }
    });
    svg.innerHTML = out;

    stats('mn-stats', [
      { l: 'This series alerted', v: res.current.alerted ? `Day ${res.current.firstAlertDay}` : 'No alert', cls: (mn.scen === 'stable' && res.current.alerted) ? 'bad' : (mn.scen !== 'stable' && !res.current.alerted) ? 'warn' : 'good' },
      { l: 'False alarm rate (20 clean)', v: pc(res.falseAlarmRate), cls: res.falseAlarmRate > 0.15 ? 'bad' : 'good' },
      { l: 'Missed drift rate (20 drifted)', v: pc(res.missedDriftRate), cls: res.missedDriftRate > 0.15 ? 'bad' : 'good' },
      { l: 'Median detection lag', v: res.medianLag === null ? '—' : `${res.medianLag} d` }
    ]);

    $('mn-note').textContent = res.current.alerted
      ? `Alert triggered first on Day ${res.current.firstAlertDay} (${res.current.alertDays.length} alert day(s) total). Across the 40-run synthetic bank, this rule gives ${res.falseAlarms}/20 false alarms and misses ${res.missedDrifts}/20 drifts.`
      : `No alert fired on this 30-day window. Across the 40-run synthetic bank, this rule gives ${res.falseAlarms}/20 false alarms and misses ${res.missedDrifts}/20 drifts.`;
  }

  function applyMonitorPreset(key) {
    mn.preset = key;
    if (key === 'happy') { mn.scen = 'stable'; mn.metric = 'tool_error'; mn.rule = 'balanced'; mn.win = 2; }
    else if (key === 'failure') { mn.scen = 'drift'; mn.metric = 'tool_error'; mn.rule = 'balanced'; mn.win = 2; }
    else { mn.scen = 'spike_drift'; mn.metric = 'tool_error'; mn.rule = 'tight'; mn.win = 3; }
    segSync['mn-scen'](mn.scen);
    segSync['mn-metric'](mn.metric);
    segSync['mn-rule'](mn.rule);
    segSync['mn-win'](mn.win);
    renderMonitor();
  }

  seg('mn-presets', [
    { v: 'happy', l: 'Happy (stable)' },
    { v: 'failure', l: 'Failure (drift D18)' },
    { v: 'edge', l: 'Edge (spike + drift)' }
  ], mn.preset, applyMonitorPreset);
  seg('mn-scen', [{ v: 'stable', l: 'Stable' }, { v: 'drift', l: 'Drift D18' }, { v: 'spike_drift', l: 'Spike + subtle drift' }], mn.scen, v => { mn.scen = v; mn.preset = ''; segSync['mn-presets'](''); renderMonitor(); });
  seg('mn-metric', [{ v: 'tool_error', l: 'Tool-error rate' }, { v: 'cost', l: 'Cost per task' }, { v: 'judge', l: 'Judge score' }], mn.metric, v => { mn.metric = v; mn.preset = ''; segSync['mn-presets'](''); renderMonitor(); });
  seg('mn-rule', [{ v: 'tight', l: 'Tight' }, { v: 'balanced', l: 'Balanced' }, { v: 'loose', l: 'Loose' }], mn.rule, v => { mn.rule = v; mn.preset = ''; segSync['mn-presets'](''); renderMonitor(); });
  seg('mn-win', [1, 2, 3, 5].map(v => ({ v, l: `${v}d` })), mn.win, v => { mn.win = v; mn.preset = ''; segSync['mn-presets'](''); renderMonitor(); });

  /* =====================================================================
   * 07 Decision chooser
   * ===================================================================== */
  const CH_DEFAULT = { preset: 'failure', consequence: 'medium', writes: 'reversible', shape: 'open_ended', traffic: 'high' };
  const ch = { ...CH_DEFAULT };

  function renderChooser() {
    const res = E.chooseEvalStack(ch);
    const s = res.summary;
    $('ch-cards').innerHTML = `
      <div class="card"><h3>Golden set</h3><p>${esc(s.goldenSize)}</p></div>
      <div class="card"><h3>Graders</h3><p>${esc(s.graders)}</p></div>
      <div class="card"><h3>CI gate</h3><p>${esc(s.ciGate)}</p></div>
      <div class="card"><h3>Monitoring</h3><p>${esc(s.monitoring)}</p></div>
      <div class="card"><h3>Human review</h3><p>${esc(s.humanReview)}</p></div>`;

    const hitSet = new Set(res.triggeredIds);
    $('ch-table').innerHTML = `<table class="sum"><thead><tr><th>Rule condition</th><th>Area</th><th>Recommendation</th><th>Active</th></tr></thead><tbody>${E.RISK_RULES.map(r => {
      const hit = hitSet.has(r.id);
      return `<tr class="${hit ? 'picked' : ''}"><td>${esc(r.when)}</td><td>${esc(r.area)}</td><td>${esc(r.rec)}</td><td>${hit ? '<span class="tag good">match</span>' : '<span class="tag info">—</span>'}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function applyChooserPreset(key) {
    ch.preset = key;
    if (key === 'happy') { ch.consequence = 'low'; ch.writes = 'read_only'; ch.shape = 'structured'; ch.traffic = 'low'; }
    else if (key === 'failure') { ch.consequence = 'medium'; ch.writes = 'reversible'; ch.shape = 'open_ended'; ch.traffic = 'high'; }
    else { ch.consequence = 'high'; ch.writes = 'irreversible'; ch.shape = 'open_ended'; ch.traffic = 'high'; }
    segSync['ch-cons'](ch.consequence);
    segSync['ch-writes'](ch.writes);
    segSync['ch-shape'](ch.shape);
    segSync['ch-traf'](ch.traffic);
    renderChooser();
  }

  seg('ch-presets', [
    { v: 'happy', l: 'Happy (internal helper)' },
    { v: 'failure', l: 'Failure (customer writes)' },
    { v: 'edge', l: 'Edge (high-stakes)' }
  ], ch.preset, applyChooserPreset);
  seg('ch-cons', [{ v: 'low', l: 'Low' }, { v: 'medium', l: 'Medium' }, { v: 'high', l: 'High' }], ch.consequence, v => { ch.consequence = v; ch.preset = ''; segSync['ch-presets'](''); renderChooser(); });
  seg('ch-writes', [{ v: 'read_only', l: 'Read-only' }, { v: 'reversible', l: 'Reversible writes' }, { v: 'irreversible', l: 'Irreversible writes' }], ch.writes, v => { ch.writes = v; ch.preset = ''; segSync['ch-presets'](''); renderChooser(); });
  seg('ch-shape', [{ v: 'structured', l: 'Structured' }, { v: 'open_ended', l: 'Open-ended' }], ch.shape, v => { ch.shape = v; ch.preset = ''; segSync['ch-presets'](''); renderChooser(); });
  seg('ch-traf', [{ v: 'low', l: 'Low' }, { v: 'high', l: 'High' }], ch.traffic, v => { ch.traffic = v; ch.preset = ''; segSync['ch-presets'](''); renderChooser(); });

  /* =====================================================================
   * Resets, theme redraw, resize observer, rail scroll spy
   * ===================================================================== */
  const resetters = {
    layers() { segSync['ly-presets']('failure'); applyLayerPreset('failure'); },
    traces() {
      Object.assign(tr, TR_DEFAULT);
      segSync['tr-presets'](tr.traceId);
      segSync['tr-redact'](tr.redact);
      renderTraces();
    },
    golden() { segSync['gd-presets']('happy'); applyGoldenPreset('happy'); },
    graders() { segSync['gr-presets']('happy'); applyGraderPreset('happy'); },
    gates() { segSync['gt-presets']('failure'); applyGatePreset('failure'); },
    monitoring() { segSync['mn-presets']('failure'); applyMonitorPreset('failure'); },
    chooser() { segSync['ch-presets']('failure'); applyChooserPreset('failure'); }
  };

  document.querySelectorAll('.btn-reset[data-reset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.reset;
      if (resetters[k]) resetters[k]();
    });
  });

  $('reset-all').addEventListener('click', () => {
    Object.values(resetters).forEach(fn => fn());
  });

  function renderAll() {
    renderLayers();
    renderTraces();
    renderGolden();
    renderGraders();
    renderGates();
    renderMonitor();
    renderChooser();
  }

  renderAll();
  window.addEventListener('learn:theme', renderAll);
  new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderAll, 120);
  });

  const links = [...document.querySelectorAll('#rail a')];
  const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
})();
