/* Standalone opening widget for notebooks/vllm-memory/index.html.
   Uses only numbers from the notebook's Llama-3.1-8B-Instruct on H100 80 GB worked example. */
(() => {
  'use strict';

  const HOST_ID = 'nb-vllm-memory-widget';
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
    .nbvm-head {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
    }
    .nbvm-head b {
      font: 700 15px/1.25 var(--site-f-display, system-ui, sans-serif);
    }
    .nbvm-badge {
      font: 600 11px/1.2 var(--site-f-mono, monospace);
      padding: 3px 8px; border-radius: 999px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
      color: var(--site-muted, #57534e);
    }
    .nbvm-seg {
      display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 3px;
      border-radius: 10px; background: var(--site-surface-2, #f5f3ef);
      border: 1px solid var(--site-line, #d8d5ce); width: fit-content; max-width: 100%;
    }
    .nbvm-seg button {
      font: 600 12px/1.2 var(--site-f-mono, monospace);
      padding: 6px 11px; border: 0; border-radius: 7px;
      background: transparent; color: var(--site-ink, #1c1917); cursor: pointer;
    }
    .nbvm-seg button[aria-pressed="true"] {
      background: var(--site-accent, #2563eb); color: var(--site-on-accent, #fff);
    }
    .nbvm-seg button:focus-visible, .nbvm-link a:focus-visible {
      outline: 2px solid var(--site-accent, #2563eb); outline-offset: 2px;
    }
    .nbvm-track-wrap { display: grid; gap: 6px; }
    .nbvm-track-labels {
      display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px;
      font: 600 11px/1.2 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbvm-track {
      position: relative; display: flex; height: 28px; width: 100%;
      border-radius: 8px; overflow: hidden;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
    }
    .nbvm-segbar {
      height: 100%; transition: width .2s ease;
    }
    .nbvm-segbar.is-w { background: #6366f1; }
    .nbvm-segbar.is-rt { background: #a86a00; }
    .nbvm-segbar.is-kv { background: #1f7d52; }
    .nbvm-segbar.is-res { background: color-mix(in srgb, #78716c 38%, transparent); }
    .nbvm-ceil {
      position: absolute; top: 0; bottom: 0; left: 92%;
      width: 2px; background: var(--site-ink, #1c1917); pointer-events: none;
    }
    .nbvm-leg {
      display: flex; flex-wrap: wrap; gap: 6px 14px;
      font: 600 11px/1.25 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbvm-leg span { display: inline-flex; align-items: center; gap: 5px; }
    .nbvm-leg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; }
    .nbvm-leg i.is-w { background: #6366f1; }
    .nbvm-leg i.is-rt { background: #a86a00; }
    .nbvm-leg i.is-kv { background: #1f7d52; }
    .nbvm-leg i.is-res { background: color-mix(in srgb, #78716c 38%, transparent); }
    .nbvm-tiles {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;
    }
    .nbvm-tile {
      padding: 8px 10px; border-radius: 8px;
      background: var(--site-surface-2, #f5f3ef);
      border: 1px solid var(--site-line, #d8d5ce);
    }
    .nbvm-tile span {
      display: block; font: 600 11px/1.2 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbvm-tile b {
      display: block; font: 700 15.5px/1.3 var(--site-f-mono, monospace);
      font-variant-numeric: tabular-nums; margin-top: 2px;
    }
    .nbvm-tile.is-ok b { color: #1f7d52; }
    :root[data-theme="dark"] .nbvm-tile.is-ok b { color: #5fd39a; }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) .nbvm-tile.is-ok b { color: #5fd39a; }
    }
    .nbvm-link {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
      padding-top: 6px; border-top: 1px solid var(--site-line, #d8d5ce);
      font: 500 12px/1.4 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbvm-link a {
      font: 600 13px/1.2 var(--site-f-body, system-ui, sans-serif);
      text-decoration: none; color: var(--site-accent, #2563eb);
      padding: 4px 10px; border-radius: 8px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
    }
    .nbvm-link a:hover { border-color: var(--site-accent, #2563eb); }
    .nbvm-reqs { display: grid; gap: 6px; font: 600 11px/1.3 var(--site-f-mono, monospace); color: var(--site-muted, #57534e); }
    .nbvm-slots { display: grid; grid-template-columns: repeat(17, minmax(0, 1fr)); gap: 4px; }
    .nbvm-slots i { height: 26px; border-radius: 5px; border: 1.5px solid #1f7d52; overflow: hidden; }
    .nbvm-slots i.is-empty { border: 1.5px dashed var(--site-line, #d8d5ce); }
    .nbvm-slots b { display: block; height: 100%; width: 0; background: #1f7d52; transition: width .25s ease; }
    @media (max-width: 600px) {
      .nbvm-slots { grid-template-columns: repeat(9, minmax(0, 1fr)); }
      .nbvm-tiles { grid-template-columns: 1fr; }
    }
    @media (prefers-reduced-motion: reduce) {
      .nbvm-segbar, .nbvm-slots b { transition: none !important; }
    }
    @media print {
      .nbvm-seg, .nbvm-link a { display: none !important; }
      #${HOST_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;
  document.head.appendChild(style);

  // Exact constants from notebooks/vllm-memory/index.html
  const GPU_TOTAL = 79.6;   // GiB reported for H100 80 GB
  const CEIL = 0.92 * GPU_TOTAL; // 73.23 GiB, as cell In [8] computes it
  const RESERVE = GPU_TOTAL - CEIL; // 6.4 GiB
  const NON_TORCH = 0.3;    // measured non-torch forward increase
  const SPIKE = 4.0;        // activation + sampler spike; the notebook marks this a placeholder
  const RUNTIME = NON_TORCH + SPIKE; // 4.3 GiB
  const KV_KIB_PER_TOK = 128; // 32 layers x 4,096 B (BF16 KV)
  const MAX_MODEL_LEN = 32768;

  const PRECISIONS = [
    { id: 'FP32', label: 'FP32 (4 B)', weights: 29.9 },
    { id: 'BF16', label: 'BF16 (2 B)', weights: 14.96 },
    { id: 'FP8',  label: 'FP8 (1 B)',  weights: 7.5 },
    { id: 'INT4', label: 'INT4 (0.5 B)', weights: 3.7 }
  ];

  const SLOTS = 17;         // INT4 fits 16.3
  let cur = 'BF16';

  const root = document.createElement('section');
  root.id = HOST_ID;
  root.setAttribute('data-no-concept', '');
  root.setAttribute('aria-label', 'H100 79.6 GiB precision and KV cache budget gauge');

  root.innerHTML = `
    <div class="nbvm-head">
      <b>H100 79.6 GiB budget · Llama-3.1-8B-Instruct (8.03 B params)</b>
      <span class="nbvm-badge">util = 0.92 · ceiling 73.2 GiB</span>
    </div>
    <div class="nbvm-seg" role="group" aria-label="Weight precision" id="nbvm-seg">
      ${PRECISIONS.map(p => `<button type="button" data-p="${p.id}" aria-pressed="${p.id === cur}">${p.label}</button>`).join('')}
    </div>
    <div class="nbvm-track-wrap">
      <div class="nbvm-track-labels">
        <span>0 GiB</span>
        <span>Ceiling: 73.2 GiB (92%)</span>
        <span>79.6 GiB</span>
      </div>
      <div class="nbvm-track" role="img" id="nbvm-track" aria-label="GPU memory allocation bar">
        <div class="nbvm-segbar is-w" id="nbvm-b-w"></div>
        <div class="nbvm-segbar is-rt" id="nbvm-b-rt"></div>
        <div class="nbvm-segbar is-kv" id="nbvm-b-kv"></div>
        <div class="nbvm-segbar is-res" id="nbvm-b-res"></div>
        <div class="nbvm-ceil" title="Utilization ceiling: 73.2 GiB"></div>
      </div>
      <div class="nbvm-leg">
        <span><i class="is-w"></i>Weights</span>
        <span><i class="is-rt"></i>Spike + non-torch (4.3 GiB, example value)</span>
        <span><i class="is-kv"></i>KV cache pool</span>
        <span><i class="is-res"></i>Outside budget (6.4 GiB)</span>
      </div>
    </div>
    <div class="nbvm-tiles">
      <div class="nbvm-tile"><span>Weights</span><b id="nbvm-w-v">14.96 GiB</b></div>
      <div class="nbvm-tile"><span>Left for KV</span><b id="nbvm-kv-v">54.0 GiB</b></div>
      <div class="nbvm-tile is-ok"><span>Full-32K reqs (BF16 KV)</span><b id="nbvm-fit-v">13.5×</b></div>
    </div>
    <div class="nbvm-reqs">
      <span>Full-length requests resident at once · each 32,768 tokens = 4.00 GiB of KV</span>
      <div class="nbvm-slots" id="nbvm-slots" role="img">${'<i><b></b></i>'.repeat(SLOTS)}</div>
    </div>
    <div class="nbvm-link">
      <span id="nbvm-note" aria-live="polite"></span>
      <a href="../../explainers/vllm-memory/visual/">Open vLLM Memory, Visualized →</a>
    </div>
  `;

  function mount() {
    const anchor = document.getElementById('cell-id=fd17290a')
      || document.querySelector('.jp-CodeCell')
      || document.querySelector('main');
    if (!anchor || !anchor.parentNode) return;
    if (anchor.tagName === 'MAIN') anchor.prepend(root);
    else anchor.parentNode.insertBefore(root, anchor);
    root.querySelectorAll('#nbvm-seg button').forEach(b => {
      b.addEventListener('click', () => { cur = b.dataset.p; render(); });
    });
    render();
  }

  function render() {
    const p = PRECISIONS.find(x => x.id === cur) || PRECISIONS[1];
    const kv = Math.max(0, CEIL - p.weights - RUNTIME);
    const tokens = Math.floor((kv * 1024 * 1024) / KV_KIB_PER_TOK);
    const reqs32k = (tokens / MAX_MODEL_LEN).toFixed(1);
    const fits = kv > 0;

    document.getElementById('nbvm-b-w').style.width = `${((p.weights / GPU_TOTAL) * 100).toFixed(2)}%`;
    document.getElementById('nbvm-b-rt').style.width = `${((RUNTIME / GPU_TOTAL) * 100).toFixed(2)}%`;
    document.getElementById('nbvm-b-kv').style.width = `${((kv / GPU_TOTAL) * 100).toFixed(2)}%`;
    document.getElementById('nbvm-b-res').style.width = `${((RESERVE / GPU_TOTAL) * 100).toFixed(2)}%`;

    const n = tokens / MAX_MODEL_LEN;
    const slots = document.getElementById('nbvm-slots');
    slots.setAttribute('aria-label', `${reqs32k} full-length requests fit with ${p.id} weights`);
    [...slots.children].forEach((el, i) => {
      const fill = Math.max(0, Math.min(1, n - i));
      el.classList.toggle('is-empty', fill === 0);
      el.firstChild.style.width = `${(fill * 100).toFixed(0)}%`;
      el.firstChild.style.transitionDelay = `${i * 28}ms`;
    });

    document.getElementById('nbvm-w-v').textContent = `${p.weights} GiB`;
    document.getElementById('nbvm-kv-v').textContent = `${kv.toFixed(1)} GiB`;
    document.getElementById('nbvm-fit-v').textContent = `${reqs32k}× (~${Math.round(tokens / 1000)}k tok)`;
    document.getElementById('nbvm-note').textContent =
      `${p.id} weights + 4.3 GiB example overhead (spike is measured per server) leaves ${kv.toFixed(1)} GiB for BF16 KV cache (~128 KiB/tok).`;

    root.querySelectorAll('#nbvm-seg button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.p === cur));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
