/* Standalone opening widget for notebooks/kv-cache/index.html.
   Uses only numbers and formulas from the notebook itself. */
(() => {
  'use strict';

  const HOST_ID = 'nb-kv-cache-widget';
  if (document.getElementById(HOST_ID)) return;

  const style = document.createElement('style');
  style.textContent = `
    #${HOST_ID} {
      margin: 18px 0 22px;
      padding: 16px;
      border: 1px solid var(--site-line, #d8d5ce);
      border-radius: 14px;
      background: var(--site-surface, #fff);
      color: var(--site-ink, #1c1917);
      font-family: var(--site-f-body, system-ui, sans-serif);
      display: grid;
      gap: 12px;
      box-sizing: border-box;
      width: 100%;
    }
    #${HOST_ID} * { box-sizing: border-box; }
    .nbkv-head {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
    }
    .nbkv-head b {
      font: 700 15px/1.25 var(--site-f-display, system-ui, sans-serif);
    }
    .nbkv-badge {
      font: 600 11px/1.25 var(--site-f-mono, monospace);
      padding: 3px 8px; border-radius: 999px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
      color: var(--site-muted, #57534e);
    }
    .nbkv-ctls {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px;
    }
    .nbkv-seg {
      display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 3px;
      border-radius: 10px; background: var(--site-surface-2, #f5f3ef);
      border: 1px solid var(--site-line, #d8d5ce);
    }
    .nbkv-seg button {
      font: 600 12px/1.2 var(--site-f-mono, monospace);
      padding: 6px 10px; border: 0; border-radius: 7px;
      background: transparent; color: var(--site-ink, #1c1917); cursor: pointer;
    }
    .nbkv-seg button[aria-pressed="true"] {
      background: var(--site-accent, #2563eb); color: var(--site-on-accent, #fff);
    }
    .nbkv-seg button:focus-visible, .nbkv-slider input:focus-visible, .nbkv-links a:focus-visible {
      outline: 2px solid var(--site-accent, #2563eb); outline-offset: 2px;
    }
    .nbkv-slider {
      display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px;
      font: 600 12px/1.2 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
      flex: 1 1 220px; min-width: 0;
    }
    .nbkv-slider input {
      flex: 1 1 120px; min-width: 100px; accent-color: var(--site-accent, #2563eb);
    }
    .nbkv-slider output {
      color: var(--site-ink, #1c1917); min-width: 52px; text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .nbkv-grid {
      display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px;
      align-items: stretch;
    }
    .nbkv-panel {
      border: 1px solid var(--site-line, #d8d5ce);
      border-radius: 10px; padding: 12px;
      background: var(--site-surface-2, #f5f3ef);
      display: grid; gap: 10px; min-width: 0; align-content: start;
    }
    .nbkv-sub {
      font: 600 11px/1.3 var(--site-f-mono, monospace);
      text-transform: uppercase; letter-spacing: .04em;
      color: var(--site-muted, #57534e);
    }
    .nbkv-tri { display: block; width: 100%; height: clamp(220px, 22vw, 340px); }
    .nbkv-tri rect.is-redo { fill: #c9302c; }
    .nbkv-tri rect.is-new { fill: #1f7d52; }
    .nbkv-tri rect.is-reuse { fill: color-mix(in srgb, #1f7d52 20%, var(--site-surface, #fff)); }
    .nbkv-tri rect.is-later { fill: color-mix(in srgb, var(--site-muted, #57534e) 10%, transparent); }
    .nbkv-tri rect.is-row { animation: nbkv-drop .22s ease both; }
    @keyframes nbkv-drop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    :root[data-theme="dark"] .nbkv-tri rect.is-redo, :root[data-theme="dark"] .nbkv-leg i.is-redo { fill: #ff6b6b; background: #ff6b6b; }
    :root[data-theme="dark"] .nbkv-tri rect.is-new, :root[data-theme="dark"] .nbkv-leg i.is-new { fill: #5fd39a; background: #5fd39a; }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .nbkv-tri rect.is-redo, :root:not([data-theme="light"]) .nbkv-leg i.is-redo { fill: #ff6b6b; background: #ff6b6b; }
      :root:not([data-theme="light"]) .nbkv-tri rect.is-new, :root:not([data-theme="light"]) .nbkv-leg i.is-new { fill: #5fd39a; background: #5fd39a; }
    }
    .nbkv-axis {
      display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px;
      font: 600 11px/1.3 var(--site-f-mono, monospace); color: var(--site-muted, #57534e);
    }
    .nbkv-now { margin: 0; font: 700 12.5px/1.4 var(--site-f-mono, monospace); }
    .nbkv-leg {
      display: flex; flex-wrap: wrap; gap: 8px 14px;
      font: 600 11px/1.2 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbkv-leg span { display: inline-flex; align-items: center; gap: 5px; }
    .nbkv-leg i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
    .nbkv-leg i.is-redo { background: #c9302c; }
    .nbkv-leg i.is-new { background: #1f7d52; }
    .nbkv-leg i.is-reuse { background: color-mix(in srgb, #1f7d52 20%, var(--site-surface, #fff)); box-shadow: inset 0 0 0 1px #1f7d52; }
    .nbkv-leg [hidden] { display: none; }
    .nbkv-play {
      font: 600 12px/1.2 var(--site-f-mono, monospace); padding: 7px 12px; border-radius: 8px;
      border: 1px solid var(--site-line, #d8d5ce); background: var(--site-surface-2, #f5f3ef);
      color: var(--site-ink, #1c1917); cursor: pointer;
    }
    .nbkv-play:focus-visible { outline: 2px solid var(--site-accent, #2563eb); outline-offset: 2px; }
    .nbkv-code {
      margin: 0; padding: 10px; border-radius: 8px;
      background: var(--site-surface, #fff);
      border: 1px solid var(--site-line, #d8d5ce);
      font: 500 11px/1.55 var(--site-f-mono, monospace);
      white-space: pre-wrap; word-break: break-word;
    }
    .nbkv-line { display: block; padding: 1px 5px; border-radius: 4px; }
    .nbkv-line.is-hot {
      background: color-mix(in srgb, #c9302c 16%, transparent);
      color: var(--site-ink, #1c1917); font-weight: 700;
    }
    .nbkv-line.is-saved {
      background: color-mix(in srgb, #1f7d52 16%, transparent);
      color: var(--site-ink, #1c1917); font-weight: 700;
    }
    .nbkv-tiles {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
    }
    .nbkv-tile {
      padding: 8px 10px; border-radius: 8px;
      background: var(--site-surface, #fff);
      border: 1px solid var(--site-line, #d8d5ce);
    }
    .nbkv-tile span {
      display: block; font: 600 11px/1.2 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbkv-tile b {
      display: block; font: 700 15.5px/1.3 var(--site-f-mono, monospace);
      font-variant-numeric: tabular-nums; margin-top: 2px;
    }
    .nbkv-note {
      margin: 0; font: 500 11.5px/1.45 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbkv-links {
      display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center;
      padding-top: 4px; border-top: 1px solid var(--site-line, #d8d5ce);
      font-size: 13px;
    }
    .nbkv-links a {
      font-weight: 600; text-decoration: none;
      color: var(--site-accent, #2563eb);
      padding: 4px 10px; border-radius: 8px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
    }
    .nbkv-links a:hover { border-color: var(--site-accent, #2563eb); }
    .nbkv-loop { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
    .nbkv-loop > .nbkv-sub { grid-column: 1 / -1; }
    .nbkv-side { display: grid; gap: 10px; min-width: 0; }
    @media (max-width: 720px) {
      .nbkv-loop { grid-template-columns: minmax(0, 1fr); }
    }
    @media (prefers-reduced-motion: reduce) {
      .nbkv-tri rect.is-row { animation: none; }
      #nbkv-play { display: none; }
    }
    @media print {
      .nbkv-ctls, .nbkv-links { display: none !important; }
      #${HOST_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;
  document.head.appendChild(style);

  const PRESETS = [4, 8, 16, 32];
  let tVal = 16;
  let mode = 'uncached';
  let step = 16;              // generation step shown; t = the whole run
  let timer = null;

  const root = document.createElement('section');
  root.id = HOST_ID;
  root.setAttribute('data-no-concept', '');
  root.setAttribute('aria-label', 'Interactive KV cache work comparison');

  root.innerHTML = `
    <div class="nbkv-head">
      <b>Why caching K and V skips O(n²) prefix recomputation</b>
      <span class="nbkv-badge">Notebook (80 generated tokens): 164.5 ms → 22.4 ms · 7.3× · diff 8.88e-15</span>
    </div>
    <div class="nbkv-ctls">
      <div class="nbkv-seg" role="group" aria-label="Generation mode" id="nbkv-mode">
        <button type="button" data-mode="uncached" aria-pressed="true">Uncached</button>
        <button type="button" data-mode="cached" aria-pressed="false">Cached</button>
      </div>
      <div class="nbkv-seg" role="group" aria-label="Token count presets" id="nbkv-presets">
        ${PRESETS.map(p => `<button type="button" data-t="${p}" aria-pressed="${p === tVal}">t = ${p}</button>`).join('')}
      </div>
      <div class="nbkv-seg" role="group" aria-label="Playback">
        <button type="button" id="nbkv-play" aria-pressed="false">Play</button>
        <button type="button" id="nbkv-step">Step →</button>
      </div>
      <label class="nbkv-slider" for="nbkv-range">
        <span>tokens (t)</span>
        <input id="nbkv-range" type="range" min="4" max="32" step="1" value="${tVal}">
        <output id="nbkv-out" for="nbkv-range">${tVal} tok</output>
      </label>
    </div>
    <div class="nbkv-grid">
      <div class="nbkv-panel">
        <div class="nbkv-sub">K,V projections, one row per generation step</div>
        <p class="nbkv-now" id="nbkv-now"></p>
        <div class="nbkv-axis"><span>token t0 →</span><span id="nbkv-axis-end">t15</span></div>
        <svg class="nbkv-tri" id="nbkv-tri" preserveAspectRatio="none" role="img"></svg>
        <div class="nbkv-leg">
          <span data-leg="uncached"><i class="is-redo"></i>Computed this way every step</span>
          <span data-leg="cached" hidden><i class="is-new"></i>Computed (new token)</span>
          <span data-leg="cached" hidden><i class="is-reuse"></i>Read from cache</span>
        </div>
      </div>
      <div class="nbkv-panel nbkv-loop">
        <div class="nbkv-sub">Generation loop</div>
        <pre class="nbkv-code" id="nbkv-code"></pre>
        <div class="nbkv-side">
        <div class="nbkv-tiles">
          <div class="nbkv-tile"><span>Uncached, all t steps</span><b id="nbkv-naive-v">0</b></div>
          <div class="nbkv-tile"><span>Cached, all t steps</span><b id="nbkv-cached-v">0</b></div>
        </div>
        <p class="nbkv-note" id="nbkv-note" aria-live="polite"></p>
        </div>
      </div>
    </div>
    <div class="nbkv-links">
      <span class="nbkv-sub">Interactive companions:</span>
      <a href="../../explainers/kv-cache/motion.html">Watch 3D motion explainer →</a>
      <a href="../../3d/kv-cache-3d-prototype/">Open 3D KV cache →</a>
    </div>
  `;

  function mount() {
    const anchor = document.getElementById('cell-id=95964103')
      || document.querySelector('.jp-CodeCell')
      || document.querySelector('main');
    if (!anchor || !anchor.parentNode) return;
    if (anchor.tagName === 'MAIN') anchor.prepend(root);
    else anchor.parentNode.insertBefore(root, anchor);
    bind();
    render();
  }

  const tri = n => (n * (n + 1)) / 2;

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    const b = document.getElementById('nbkv-play');
    if (b) { b.textContent = 'Play'; b.setAttribute('aria-pressed', 'false'); }
  }

  function grid(fresh) {
    const svg = document.getElementById('nbkv-tri');
    svg.setAttribute('viewBox', `0 0 ${tVal * 10} ${tVal * 10}`);
    svg.setAttribute('aria-label', `Step ${step} of ${tVal}, ${mode}: ${mode === 'uncached' ? tri(step) : step} K,V projections so far`);
    let out = '';
    for (let r = 0; r < tVal; r++) {
      for (let c = 0; c <= r; c++) {
        const kind = r >= step ? 'later' : mode === 'uncached' ? 'redo' : c === r ? 'new' : 'reuse';
        const row = fresh && r === step - 1 ? ' is-row' : '';
        out += `<rect class="is-${kind}${row}" data-r="${r}" data-c="${c}" x="${c * 10 + 0.6}" y="${r * 10 + 0.8}" width="8.8" height="8.4" rx="1.4"/>`;
      }
    }
    svg.innerHTML = out;
  }

  function render(fresh) {
    const naive = tri(tVal);
    const cached = tVal;
    const ratio = (naive / cached).toFixed(1);

    document.getElementById('nbkv-out').textContent = `${tVal} tok`;
    document.getElementById('nbkv-range').value = String(tVal);
    document.getElementById('nbkv-axis-end').textContent = `t${tVal - 1}`;
    document.getElementById('nbkv-naive-v').textContent = `${naive} projections`;
    document.getElementById('nbkv-cached-v').textContent = `${cached} projections`;
    grid(fresh === true);

    const so = mode === 'uncached' ? tri(step) : step;
    const old = step - 1;
    document.getElementById('nbkv-now').textContent = mode === 'uncached'
      ? `Step ${step}/${tVal}: project t0…t${step - 1}${old ? ` (${old} of them again)` : ''} · ${so} so far`
      : `Step ${step}/${tVal}: project only t${step - 1}${old ? `, reuse ${old}` : ''} · ${so} so far`;

    const codeEl = document.getElementById('nbkv-code');
    if (mode === 'uncached') {
      codeEl.innerHTML =
        `<span class="nbkv-line">for step in range(t):</span>` +
        `<span class="nbkv-line is-hot">  K, V = project(prefix) # repeats</span>` +
        `<span class="nbkv-line">  attn = causal_attn(Q,K,V) # O(t²)</span>` +
        `<span class="nbkv-line">  append_next_token()</span>`;
    } else {
      codeEl.innerHTML =
        `<span class="nbkv-line">for step in range(t):</span>` +
        `<span class="nbkv-line is-saved">  q, k, v = project(new) # 1 tok</span>` +
        `<span class="nbkv-line is-saved">  cache.append(k, v)     # reuse</span>` +
        `<span class="nbkv-line">  attn = attend(q, cache) # O(t)</span>`;
    }

    document.getElementById('nbkv-note').textContent =
      `At t = ${tVal}: ${ratio}× fewer K,V projections (${naive} vs ${cached}). Dense causal attention drops from O(t²)/token to O(t)/token.`;

    root.querySelectorAll('[data-leg]').forEach(el => { el.hidden = el.dataset.leg !== mode; });
    root.querySelectorAll('#nbkv-mode button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    });
    root.querySelectorAll('#nbkv-presets button').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.t) === tVal));
    });
  }

  function setT(v) { stop(); tVal = v; step = v; render(); }

  function bind() {
    root.querySelectorAll('#nbkv-mode button').forEach(b => {
      b.addEventListener('click', () => { mode = b.dataset.mode; render(); });
    });
    root.querySelectorAll('#nbkv-presets button').forEach(b => {
      b.addEventListener('click', () => setT(Number(b.dataset.t)));
    });
    document.getElementById('nbkv-range').addEventListener('input', e => setT(Number(e.target.value)));
    document.getElementById('nbkv-step').addEventListener('click', () => {
      stop();
      step = step >= tVal ? 1 : step + 1;
      render(true);
    });
    document.getElementById('nbkv-play').addEventListener('click', e => {
      if (timer) { stop(); return; }
      step = step >= tVal ? 1 : step + 1;
      render(true);
      e.currentTarget.textContent = 'Pause';
      e.currentTarget.setAttribute('aria-pressed', 'true');
      timer = setInterval(() => {
        if (step >= tVal) { stop(); return; }
        step++;
        render(true);
      }, Math.max(110, Math.round(3200 / tVal)));
    });
    window.addEventListener('beforeprint', () => { stop(); step = tVal; render(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
