/* Standalone opening widget for notebooks/inference-engine/index.html.
   Uses only numbers from the notebook itself: page_size=4, 18 tokens in 10 blocks (2 layers),
   logit diff 0.00e+00, 60 generated tokens, k=4 draft tokens, measured 27 target passes (2.22x fewer). */
(() => {
  'use strict';

  const HOST_ID = 'nb-inference-engine-widget';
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
    .nbie-head {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px;
    }
    .nbie-head b {
      font: 700 15px/1.25 var(--site-f-display, system-ui, sans-serif);
    }
    .nbie-badge {
      font: 600 11px/1.25 var(--site-f-mono, monospace);
      padding: 3px 8px; border-radius: 999px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
      color: var(--site-muted, #57534e);
    }
    .nbie-rows { display: grid; gap: 10px; }
    .nbie-row {
      border: 1px solid var(--site-line, #d8d5ce);
      border-radius: 10px; padding: 12px;
      background: var(--site-surface-2, #f5f3ef);
      display: grid; gap: 9px; min-width: 0;
    }
    .nbie-row-head {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    }
    .nbie-sub {
      font: 700 11.5px/1.2 var(--site-f-mono, monospace);
      text-transform: uppercase; letter-spacing: .04em;
      color: var(--site-muted, #57534e);
    }
    .nbie-ctls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .nbie-seg {
      display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 2px;
      border-radius: 8px; background: var(--site-surface, #fff);
      border: 1px solid var(--site-line, #d8d5ce);
    }
    .nbie-seg button, .nbie-step {
      font: 600 11.5px/1.2 var(--site-f-mono, monospace);
      padding: 5px 9px; border: 0; border-radius: 6px;
      background: transparent; color: var(--site-ink, #1c1917); cursor: pointer;
    }
    .nbie-step {
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface, #fff);
    }
    .nbie-seg button[aria-pressed="true"] {
      background: var(--site-accent, #2563eb); color: var(--site-on-accent, #fff);
    }
    .nbie-seg button:focus-visible, .nbie-step:focus-visible, .nbie-links a:focus-visible {
      outline: 2px solid var(--site-accent, #2563eb); outline-offset: 2px;
    }
    .nbie-pool-bar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px;
      font: 600 11px/1.3 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbie-waste-pill[hidden] { display: none; }
    .nbie-waste-pill {
      padding: 2px 8px; border-radius: 999px;
      background: var(--site-surface, #fff);
      border: 1px solid var(--site-line, #d8d5ce);
      color: var(--site-ink, #1c1917);
      font-variant-numeric: tabular-nums;
    }
    .nbie-pills { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .nbie-slots {
      display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 0;
    }
    .nbie-slots.is-paged { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .nbie-page {
      border: 2px solid var(--site-muted, #57534e); border-radius: 10px; padding: 3px;
      display: grid; gap: 2px; min-width: 0;
    }
    .nbie-page-n { font: 600 11px/1.2 var(--site-f-mono, monospace); color: var(--site-muted, #57534e); text-align: center; }
    .nbie-page-s { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 2px; }
    .nbie-slot {
      position: relative; min-height: 34px; min-width: 0;
      display: grid; place-items: center;
      font: 700 11px/1 var(--site-f-mono, monospace);
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface, #fff);
      color: var(--site-muted, #57534e);
    }
    .nbie-slot small { font: 700 11px/1 var(--site-f-mono, monospace); white-space: nowrap; position: absolute; left: 3px; z-index: 1; }
    .nbie-page .nbie-slot { border-radius: 5px; }
    .nbie-slot s {
      position: absolute; inset: 0; display: grid; place-items: center; text-decoration: none;
      background: color-mix(in srgb, #1f7d52 35%, var(--site-surface, #fff)); color: var(--site-ink, #1c1917);
      animation: nbie-out .9s ease forwards;
    }
    .nbie-slot.is-in { animation: nbie-in .45s cubic-bezier(.2,.8,.3,1.2) both; }
    @keyframes nbie-out { 35% { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-22px); visibility: hidden; } }
    @keyframes nbie-in { from { opacity: 0; transform: translateY(-34px); } to { opacity: 1; transform: none; } }
    @keyframes nbie-shake { 20%, 60% { transform: translateX(-9px); } 40%, 80% { transform: translateX(9px); } }
    .nbie-d-blocked.is-shake { animation: nbie-shake .55s ease; }
    .nbie-slot.is-a { background: color-mix(in srgb, var(--site-accent, #2563eb) 22%, var(--site-surface, #fff)); border-color: var(--site-accent, #2563eb); color: var(--site-ink, #1c1917); }
    .nbie-slot.is-b { background: color-mix(in srgb, #1f7d52 22%, var(--site-surface, #fff)); border-color: #1f7d52; color: var(--site-ink, #1c1917); }
    .nbie-slot.is-c { background: color-mix(in srgb, #a86a00 22%, var(--site-surface, #fff)); border-color: #a86a00; color: var(--site-ink, #1c1917); }
    .nbie-slot.is-d { background: color-mix(in srgb, #7c3aed 22%, var(--site-surface, #fff)); border-color: #7c3aed; color: var(--site-ink, #1c1917); }
    .nbie-slot.is-waste {
      background: repeating-linear-gradient(-45deg, transparent, transparent 4px, color-mix(in srgb, #c9302c 20%, transparent) 4px, color-mix(in srgb, #c9302c 20%, transparent) 8px);
      border-style: dashed; border-color: #c9302c; color: #c9302c;
    }
    .nbie-slot.is-blocked {
      background: color-mix(in srgb, #c9302c 14%, var(--site-surface, #fff));
      border-color: #c9302c; border-style: dashed solid; color: #c9302c;
    }
    .nbie-d-blocked {
      display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px;
      padding: 7px 10px; border-radius: 8px;
      border: 1.5px dashed #c9302c;
      background: color-mix(in srgb, #c9302c 9%, var(--site-surface, #fff));
      font: 600 11.5px/1.3 var(--site-f-mono, monospace);
      color: #c9302c;
    }
    .nbie-d-blocked[hidden] { display: none; }
    .nbie-d-chips { display: inline-flex; gap: 3px; }
    .nbie-d-chips i {
      font-style: normal; display: grid; place-items: center;
      width: 22px; height: 22px; border-radius: 4px;
      background: color-mix(in srgb, #7c3aed 20%, var(--site-surface, #fff));
      border: 1px dashed #c9302c; color: var(--site-ink, #1c1917);
      font: 700 11px/1 var(--site-f-mono, monospace);
    }
    .nbie-bars { display: grid; gap: 8px; }
    .nbie-race {
      display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 4px 12px; align-items: center;
      font: 600 11.5px/1.3 var(--site-f-mono, monospace);
    }
    .nbie-race-lbl b { display: block; font-size: 14px; font-variant-numeric: tabular-nums; }
    .nbie-cells { display: grid; grid-template-columns: repeat(60, minmax(0, 1fr)); gap: 2px; }
    .nbie-cells i {
      height: 22px; border-radius: 3px; background: var(--site-surface, #fff);
      box-shadow: inset 0 0 0 1px var(--site-line, #d8d5ce);
    }
    .nbie-cells.is-serial i.on { background: #c9302c; box-shadow: none; }
    .nbie-cells.is-spec i.on { background: var(--site-accent, #2563eb); box-shadow: none; }
    .nbie-pass { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font: 600 11px/1.3 var(--site-f-mono, monospace); }
    .nbie-pass-lbl { color: var(--site-muted, #57534e); margin-right: 4px; }
    .nbie-tok { padding: 4px 8px; border-radius: 6px; border: 1.5px solid #1f7d52; background: color-mix(in srgb, #1f7d52 14%, var(--site-surface, #fff)); }
    .nbie-tok.is-fix { border-color: #c9302c; background: color-mix(in srgb, #c9302c 12%, var(--site-surface, #fff)); }
    .nbie-tok.is-drop { border: 1.5px dashed var(--site-line, #d8d5ce); background: transparent; color: var(--site-muted, #57534e); }
    .nbie-note {
      margin: 0; font: 500 11.5px/1.4 var(--site-f-mono, monospace);
      color: var(--site-muted, #57534e);
    }
    .nbie-links {
      display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center;
      padding-top: 6px; border-top: 1px solid var(--site-line, #d8d5ce);
      font-size: 13px;
    }
    .nbie-links a {
      font-weight: 600; text-decoration: none;
      color: var(--site-accent, #2563eb);
      padding: 4px 10px; border-radius: 8px;
      border: 1px solid var(--site-line, #d8d5ce);
      background: var(--site-surface-2, #f5f3ef);
    }
    .nbie-links a:hover { border-color: var(--site-accent, #2563eb); }
    @media (max-width: 720px) {
      .nbie-slots { grid-template-columns: repeat(8, minmax(0, 1fr)); row-gap: 4px; }
      .nbie-slots.is-paged { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .nbie-race { grid-template-columns: minmax(0, 1fr); }
      .nbie-race-lbl b { display: inline; margin-left: 8px; }
      .nbie-cells { grid-template-columns: repeat(20, minmax(0, 1fr)); }
      .nbie-cells i { height: 12px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .nbie-slot.is-in, .nbie-d-blocked.is-shake { animation: none; }
    }
    @media print {
      .nbie-ctls, .nbie-links { display: none !important; }
      #${HOST_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;
  document.head.appendChild(style);

  // State
  let memMode = 'contiguous'; // 'contiguous' | 'paged'
  let memStep = 0;            // 0 = A, B, C resident; 1 = B finishes; 2 = D arrives
  const D_LEN = 6;
  const MAX_PASS = 60, SPEC_PASS = 27;
  let tick = MAX_PASS;        // passes shown in Row B (all of them until replayed)
  let timer = null;
  const still = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Illustrative 16-slot pool: the same requests (A=4, B=3, C=4, then D=6) in both layouts.
  // Every contiguous sequence is ONE single run; every page holds AT MOST ONE owner.
  // '×' = unused tail of a page (counted in the × pill); '·' = free slot.
  const P = str => str.split('');
  const MEM_STATES = {
    contiguous: [
      { map: 'One run per request: A [0–3], B [4–6], C [7–10]', slots: P('AAAABBBCCCC·····'), blocked: false,
        note: 'Step 1/3 · Contiguous: A (4), B (3) and C (4) sit back to back. 5 slots are free.' },
      { map: 'B finished: its slots are free, but the free space is now in two pieces', slots: P('AAAA···CCCC·····'), blocked: false,
        note: 'Step 2/3 · B finishes. 8 slots are free, split into runs of 3 and 5.' },
      { map: 'D needs 6 adjacent slots; the longest free run is 5', slots: P('AAAA···CCCC·····'), blocked: true,
        note: 'Step 3/3 · D (6 tokens) is BLOCKED although 8 slots are free: no single run is long enough.' }
    ],
    paged: [
      { map: 'Block table · A → P0 · B → P1 · C → P2 · P3 free', slots: P('AAAABBB×CCCC····'), blocked: false,
        note: 'Step 1/3 · Paged (size 4): each request gets whole pages. B needs 3 slots, so 1 slot of its page is unused.' },
      { map: 'Block table · A → P0 · C → P2 · P1 and P3 free', slots: P('AAAA····CCCC····'), blocked: false,
        note: 'Step 2/3 · B finishes: page P1 goes back to the free list. Pages P1 and P3 are free, not next to each other.' },
      { map: 'Block table · A → P0 · D → P1, P3 · C → P2', slots: P('AAAADDDDCCCCDD××'), blocked: false,
        note: 'Step 3/3 · D (6 tokens) FITS in P1 and P3: the block table joins non-adjacent pages (2 slots of P3 unused).' }
    ]
  };

  const freeRuns = slots => {
    const runs = [];
    slots.forEach((c, i) => {
      if (c !== '·') return;
      const last = runs[runs.length - 1];
      if (last && last.end === i - 1) { last.end = i; last.len++; }
      else runs.push({ start: i, end: i, len: 1 });
    });
    return runs;
  };

  const root = document.createElement('section');
  root.id = HOST_ID;
  root.setAttribute('data-no-concept', '');
  root.setAttribute('aria-label', 'Paged KV-cache and speculative decoding preview');

  root.innerHTML = `
    <div class="nbie-head">
      <b>Two serving wins with identical output</b>
      <span class="nbie-badge">Notebook: page_size=4 · 18 tok in 10 blocks (2 layers) · logit diff 0.00e+00</span>
    </div>
    <div class="nbie-rows">
      <div class="nbie-row">
        <div class="nbie-row-head">
          <span class="nbie-sub">Row A · Memory (16-slot illustrative pool, page_size = 4)</span>
          <div class="nbie-ctls">
            <div class="nbie-seg" role="group" aria-label="KV memory layout" id="nbie-mem">
              <button type="button" data-mem="contiguous" aria-pressed="true">Contiguous</button>
              <button type="button" data-mem="paged" aria-pressed="false">Paged</button>
            </div>
            <button type="button" class="nbie-step" id="nbie-step">Step →</button>
          </div>
        </div>
        <div class="nbie-pool-bar">
          <span id="nbie-map-lbl"></span>
          <span class="nbie-pills">
            <span class="nbie-waste-pill">Free: <b id="nbie-free-v">5</b></span>
            <span class="nbie-waste-pill">Longest free run: <b id="nbie-run-v">5</b></span>
            <span class="nbie-waste-pill">Unused × in pages: <b id="nbie-waste-v">0</b></span>
          </span>
        </div>
        <div class="nbie-d-blocked" id="nbie-d-blocked" hidden>
          <span class="nbie-d-chips" aria-hidden="true">${'<i>D</i>'.repeat(D_LEN)}</span>
          <span>Waiting: D (6 tokens) — BLOCKED (longest free run is 5)</span>
        </div>
        <div class="nbie-slots" id="nbie-slots" role="img" aria-label="Memory slot allocation diagram"></div>
        <p class="nbie-note" id="nbie-mem-note"></p>
      </div>
      <div class="nbie-row">
        <div class="nbie-row-head">
          <span class="nbie-sub">Row B · Latency (measured: 60 generated tokens, draft k = 4)</span>
          <div class="nbie-ctls"><button type="button" class="nbie-step" id="nbie-race">Replay passes</button></div>
        </div>
        <p class="nbie-note">One square = one forward pass of the big target model.</p>
        <div class="nbie-bars" id="nbie-bars">
          <div class="nbie-race" id="nbie-row-serial">
            <span class="nbie-race-lbl">Greedy (1 token per pass)<b id="nbie-serial-v">60 passes</b></span>
            <div class="nbie-cells is-serial" aria-hidden="true">${'<i></i>'.repeat(MAX_PASS)}</div>
          </div>
          <div class="nbie-race" id="nbie-row-spec">
            <span class="nbie-race-lbl">Speculative (k = 4)<b id="nbie-spec-v">27 passes</b></span>
            <div class="nbie-cells is-spec" aria-hidden="true">${'<i></i>'.repeat(SPEC_PASS)}</div>
          </div>
        </div>
        <div class="nbie-pass" role="img" aria-label="Example of one speculative pass: the draft proposes four tokens, the target accepts two, replaces the third with its own token and drops the fourth">
          <span class="nbie-pass-lbl">Inside one pass (example): draft proposes 4</span>
          <span class="nbie-tok is-ok">t1 ✓ keep</span><span class="nbie-tok is-ok">t2 ✓ keep</span><span class="nbie-tok is-fix">t3 ✗ use target's</span><span class="nbie-tok is-drop">t4 dropped</span>
        </div>
        <p class="nbie-note" id="nbie-lat-note">Notebook result (In [5]): 2.22× fewer target passes, identical greedy output.</p>
      </div>
    </div>
    <div class="nbie-links">
      <span class="nbie-sub">Explore further:</span>
      <a href="../../3d/kv-cache-3d-prototype/">3D Paged KV cache →</a>
      <a href="../../explainers/llm-serving-visualized/">LLM Serving, Visualized →</a>
    </div>
  `;

  function mount() {
    const anchor = document.getElementById('cell-id=1c34cc92')
      || document.querySelector('.jp-CodeCell')
      || document.querySelector('main');
    if (!anchor || !anchor.parentNode) return;
    if (anchor.tagName === 'MAIN') anchor.prepend(root);
    else anchor.parentNode.insertBefore(root, anchor);

    root.querySelectorAll('#nbie-mem button').forEach(b => {
      b.addEventListener('click', () => { memMode = b.dataset.mem; render(true); });
    });
    document.getElementById('nbie-step').addEventListener('click', () => {
      memStep = (memStep + 1) % 3;
      render(true);
    });
    document.getElementById('nbie-race').addEventListener('click', race);
    window.addEventListener('beforeprint', () => { stopRace(); tick = MAX_PASS; renderRace(); });
    render(false);
    renderRace();
  }

  function stopRace() { if (timer) { clearInterval(timer); timer = null; } }

  function race() {
    stopRace();
    if (still()) { tick = MAX_PASS; renderRace(); return; }
    tick = 0;
    renderRace();
    timer = setInterval(() => {
      tick++;
      renderRace();
      if (tick >= MAX_PASS) stopRace();
    }, 70);
  }

  function renderRace() {
    [['serial', MAX_PASS], ['spec', SPEC_PASS]].forEach(([k, total]) => {
      const n = Math.min(tick, total);
      root.querySelectorAll(`.nbie-cells.is-${k} i`).forEach((c, i) => c.classList.toggle('on', i < n));
      document.getElementById(`nbie-${k}-v`).textContent =
        n < total ? `${n} / ${total} passes` : `${total} passes${tick < MAX_PASS ? ' · done, 60 tokens' : ''}`;
    });
  }

  function render(animate) {
    const st = MEM_STATES[memMode][memStep];
    const slots = st.slots;
    const prev = memStep > 0 ? MEM_STATES[memMode][memStep - 1].slots : null;
    const move = animate && !still();
    const runs = freeRuns(slots);
    const free = runs.reduce((n, r) => n + r.len, 0);

    const slotsEl = document.getElementById('nbie-slots');
    slotsEl.classList.toggle('is-paged', memMode === 'paged');
    slotsEl.classList.toggle('is-contiguous', memMode === 'contiguous');
    slotsEl.setAttribute('data-mode', memMode);
    slotsEl.setAttribute('data-step', String(memStep));
    let order = 0;
    const cell = (ch, i) => {
      const run = st.blocked && runs.find(r => i >= r.start && i <= r.end);
      let cls = 'nbie-slot';
      let extra = '';
      let text = ch;
      if ('ABCD'.includes(ch)) cls += ` is-${ch.toLowerCase()}`;
      else if (ch === '×') cls += ' is-waste';
      if (run) {
        cls += ' is-blocked';
        extra = ' data-blocked="true"';
        if (i === run.start) text = `<small>${run.len} free</small>`;
      }
      if (move && ch === 'D') { cls += ' is-in'; extra += ` style="animation-delay:${order++ * 90}ms"`; }
      const gone = move && ch === '·' && prev && prev[i] === 'B' ? `<s aria-hidden="true">B</s>` : '';
      return `<div class="${cls}" data-slot="${i}" data-page="${Math.floor(i / 4)}" data-val="${ch}"${extra} aria-label="slot ${i} ${ch}">${text}${gone}</div>`;
    };
    // Paged: four visibly separate pages. Contiguous: one unbroken array.
    slotsEl.innerHTML = memMode === 'paged'
      ? [0, 1, 2, 3].map(pg => `<div class="nbie-page"><span class="nbie-page-n">page P${pg}</span><div class="nbie-page-s">${slots.slice(pg * 4, pg * 4 + 4).map((c, i) => cell(c, pg * 4 + i)).join('')}</div></div>`).join('')
      : slots.map(cell).join('');

    document.getElementById('nbie-map-lbl').textContent = st.map;
    document.getElementById('nbie-free-v').textContent = String(free);
    document.getElementById('nbie-run-v').textContent = String(runs.reduce((n, r) => Math.max(n, r.len), 0));
    document.getElementById('nbie-waste-v').textContent = String(slots.filter(ch => ch === '×').length);
    document.getElementById('nbie-waste-v').parentElement.hidden = memMode !== 'paged'; // contiguous has no pages
    const tray = document.getElementById('nbie-d-blocked');
    tray.hidden = !st.blocked;
    tray.classList.toggle('is-shake', move && st.blocked);
    document.getElementById('nbie-mem-note').textContent = st.note;

    root.querySelectorAll('#nbie-mem button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mem === memMode)));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
