/* Deep-dive script for skills/index.html */
(() => {
  'use strict';

  const { q, num, pct, esc, metrics, tbl, flow, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== SECTION 01: SKILL REGISTRY & EXPOSURE LAB ==================== */
  function drawSkillRegFlow() {
    flow('#skillreg-svg', [
      { t: 'Registry', sub: '32 skills', k: 'plain' },
      { t: 'Division filter', sub: 'caller sees own', k: 'gate' },
      { t: 'Names in prompt', sub: '~65 tokens each', k: 'accent' },
      { t: 'Match', sub: 'by description', k: 'plain' },
      { t: 'Load body', sub: 'on demand', k: 'plain' },
      { t: 'References', sub: 'at the step', k: 'good' }
    ], { note: 'Progressive disclosure: names first, instructions on match, references when needed' });
  }
  drawSkillRegFlow();

  const DIV_SKILLS = {
    asset_mgmt: { label: 'Asset Mgmt', visible: 12, loaded: 1, blockedNote: 'M&A Advisory and Retail Pricing skills filtered out of AM registry.' },
    finance: { label: 'Finance', visible: 18, loaded: 2, blockedNote: 'Desk-level Alpha Holdings hidden; GL & CET1 skills exposed.' },
    risk: { label: 'Risk', visible: 22, loaded: 2, blockedNote: 'Issuer concentration, VaR, & EAD skills exposed; HR/Comp hidden.' },
    product: { label: 'Product', visible: 9, loaded: 1, blockedNote: 'Only Product eligibility & onboarding skills visible; 23 desk skills hidden.' }
  };

  let skillState = { div: 'asset_mgmt', mode: 'progressive' };
  function renderSkillLab() {
    seg(q('#skill-div-seg'), Object.entries(DIV_SKILLS).map(([v, o]) => ({ v, l: o.label })), skillState.div, v => {
      skillState.div = v; renderSkillLab();
    });
    seg(q('#skill-mode-seg'), [
      { v: 'progressive', l: 'Progressive Disclosure (Chosen)' },
      { v: 'eager', l: 'Eager Load All 32 Skills' }
    ], skillState.mode, v => {
      skillState.mode = v; renderSkillLab();
    });

    const d = DIV_SKILLS[skillState.div];
    const baseTok = 1400;
    const isProg = skillState.mode === 'progressive';
    const headerTok = isProg ? d.visible * 65 : 0;
    const bodyTok = isProg ? d.loaded * 900 : 32 * 900;
    const refTok = isProg ? d.loaded * 420 : 32 * 420;
    const totalTok = baseTok + headerTok + bodyTok + refTok;
    const eagerTotal = baseTok + 32 * (900 + 420);

    const svg = q('#skill-svg');
    clear(svg);
    const W = 700, H = 196;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 12, 10, W - 24, H - 20, 'fill:var(--surface-2);stroke:var(--line)', { rx: 12 });
    T(svg, 28, 34, `SKILL DISCLOSURE BUDGET · ${d.label.toUpperCase()} (${isProg ? 'PROGRESSIVE' : 'EAGER NAIVE'})`, {
      style: 'font-size:12px;font-weight:800;fill:var(--accent)'
    });

    const barX = 28, barW = 644, barY = 56, barH = 34;
    const segs = isProg
      ? [
          { l: `Base (${baseTok})`, v: baseTok, fill: 'var(--g3)' },
          { l: `Names+Desc (${headerTok})`, v: headerTok, fill: 'var(--g1)' },
          { l: `Matched Instructions (${bodyTok})`, v: bodyTok, fill: 'var(--accent-soft)' },
          { l: `Step References (${refTok})`, v: refTok, fill: 'var(--g2)' }
        ]
      : [
          { l: `Base (${baseTok})`, v: baseTok, fill: 'var(--g3)' },
          { l: `All 32 Instructions (${bodyTok})`, v: bodyTok, fill: 'var(--g0)' },
          { l: `All 32 References (${refTok})`, v: refTok, fill: 'var(--rose)' }
        ];

    R(svg, barX, barY, barW, barH, 'fill:var(--surface);stroke:var(--line)', { rx: 6 });
    let cx = barX;
    segs.forEach(s => {
      const w = (s.v / eagerTotal) * barW;
      if (w > 2) R(svg, cx, barY, w, barH, `fill:${s.fill};stroke:var(--line);stroke-width:0.8`, { rx: 4 });
      cx += w;
    });

    segs.forEach((s, idx) => {
      const rx = 28 + (idx % 2) * 320;
      const ry = 114 + Math.floor(idx / 2) * 26;
      R(svg, rx, ry - 11, 13, 13, `fill:${s.fill};stroke:var(--line)`, { rx: 3 });
      T(svg, rx + 20, ry, s.l, { style: 'font-size:11.5px;font-weight:600;fill:var(--ink)' });
    });

    T(svg, 28, 174, `Total per-turn skill overhead: ${SD.fmt.num(totalTok)} tokens (${pct(totalTok / eagerTotal, 0)} of eager ceiling)`, {
      style: `font-size:11.5px;font-weight:700;fill:${isProg ? 'var(--good)' : 'var(--rose)'}`
    });

    metrics('#skill-stats', [
      [`${isProg ? d.visible : 32} / 32`, 'Division-filtered skills visible', isProg ? 'good' : 'bad'],
      [`${isProg ? d.loaded : 32}`, 'Full skill bodies loaded', isProg ? 'good' : 'bad'],
      [`${SD.fmt.num(totalTok)} tok`, 'Prompt tokens / turn', isProg ? 'good' : 'bad'],
      [`${isProg ? pct(1 - totalTok / eagerTotal, 0) : '0%'}`, 'Token reduction vs. eager', isProg ? 'good' : 'warn']
    ]);

    q('#skill-note').innerHTML = isProg
      ? `<b>Progressive Disclosure (${d.label}).</b> ${d.blockedNote} Names+descriptions enter prompt; full instructions load on match; references load at the execution step.`
      : `<b>Failure → decision · EAGER BLOAT.</b> Dumping all 32 skills costs <b>${SD.fmt.num(eagerTotal)}</b> tokens/turn and leaks restricted instructions across divisions.`;
  }
  renderSkillLab();
  q('#skill-reset').onclick = () => { skillState = { div: 'asset_mgmt', mode: 'progressive' }; renderSkillLab(); };

  /* ==================== SECTION 02: DOMAIN PROCEDURES AS SKILLS ==================== */
  const HOLD = [
    { n: 'Slice A (Core)', w: 0.40, price: 160, eps: 10.0 },
    { n: 'Slice B (Quality)', w: 0.36, price: 120, eps: 5.0 },
    { n: 'Slice C (Tech)', w: 0.18, price: 108, eps: 3.0 },
    { n: 'Slice D (EPS ≤ 0)', w: 0.06, price: 48, eps: -1.2 }
  ];
  const peOf = (h, shock) => (h.eps > 0 ? h.price / (h.eps * (1 - (shock || 0))) : null);
  const COVW = HOLD.filter(h => h.eps > 0).reduce((a, h) => a + h.w, 0);
  const screen = (thr, shock) => {
    const rows = HOLD.map(h => {
      const pe = peOf(h, shock);
      return { ...h, pe, breach: pe !== null && pe > thr };
    });
    const bw = rows.filter(r => r.breach).reduce((a, r) => a + r.w, 0);
    return { rows, bw, ofCov: bw / COVW, ofTot: bw };
  };

  const MS = {
    stress: {
      label: 'Stress-scenario P/E screen',
      owner: 'Market Risk',
      steps: [
        { s: 'Match skill', tool: 'router', data: 'skill names + descriptions', ck: 'turn', node: 0, out: 'stress-pe-screen selected (division: Risk, AM).' },
        { s: 'Load procedure', tool: 'skill loader', data: 'SKILL.md body + references list', ck: '–', node: 1, out: 'Eight steps and allowed tools enter context; nothing else does.' },
        { s: 'Resolve scenario', tool: 'resolve_terms', data: 'scenario:critical_market v2', ck: 'step', node: 2, out: 'EPS −30% shock, prices held, owner Market Risk.' },
        { s: 'Check access', tool: 'check_access', data: 'fund:Y-001 holdings', ck: 'tool-call', node: 2, out: 'Allowed for this caller; ACL predicate attached.' },
        { s: 'Fetch methodology', tool: 'get_metric_definition + search_methodology', data: 'pe_ratio v3, stress memo §2', ck: 'tool-call', node: 2, out: 'Null when EPS ≤ 0; stressed EPS = eps × (1 − shock); cited.' },
        { s: 'Apply shock', tool: 'compute_metric (sandbox)', data: 'price ÷ (eps × (1 − shock)) per holding', ck: 'tool-call', node: 3, out: 'Stressed P/E per holding.' },
        { s: 'Screen + aggregate', tool: 'compute_metric', data: 'Σ breaching weight ÷ covered weight', ck: 'step', node: 3, out: 'Breach share of covered weight.' },
        { s: 'Review + audit', tool: 'human handoff · audit snapshot', data: 'breach share ≥ 50% → risk officer review', ck: 'HITL + snapshot', node: 4, out: 'Answer released after review when the share is high; snapshot stored.' }
      ]
    },
    exposure: {
      label: 'Counterparty exposure investigation',
      owner: 'Credit Risk',
      steps: [
        { s: 'Match skill', tool: 'router', data: 'skill names + descriptions', ck: 'turn', node: 0, out: 'exposure-investigation selected (division: Credit Risk).' },
        { s: 'Load procedure', tool: 'skill loader', data: 'SKILL.md body + references list', ck: '–', node: 1, out: 'Procedure and EAD references enter context.' },
        { s: 'Resolve “Exposure”', tool: 'resolve_terms', data: 'Credit Risk sense = EAD (Markets = notional)', ck: 'step', node: 2, out: 'Division-scoped sense chosen; no clarification needed.' },
        { s: 'Fetch methodology', tool: 'get_metric_definition', data: 'EAD = drawn + CCF × undrawn', ck: 'tool-call', node: 2, out: 'Formula, CCF table and version returned.' },
        { s: 'Query counterparties', tool: 'query tool (semantic view)', data: 'drawn, undrawn, limit by counterparty', ck: 'tool-call', node: 2, out: 'Three counterparties above a materiality floor.' },
        { s: 'Compute utilisation', tool: 'compute_metric (sandbox)', data: 'EAD ÷ limit', ck: 'step', node: 3, out: 'Utilisation per counterparty; flag above 100%.' },
        { s: 'Retrieve policy', tool: 'doc retrieval (ACL pre-filter)', data: 'limit policy §4.2 + waiver clauses', ck: 'tool-call', node: 3, out: 'Policy text with page-level citation.' },
        { s: 'Escalate + audit', tool: 'human handoff · audit snapshot', data: 'any breach → credit officer', ck: 'HITL + snapshot', node: 4, out: 'Breaches routed for approval; snapshot stored.' }
      ]
    }
  };
  const CPTY = [
    { n: 'Alpha Holdings', drawn: 80, undrawn: 40, limit: 90 },
    { n: 'Beta Corp', drawn: 50, undrawn: 100, limit: 150 },
    { n: 'Gamma Ltd', drawn: 120, undrawn: 0, limit: 130 }
  ];
  const ms = { sk: 'stress', step: 1, thr: 25, shock: 30, ccf: 5 };

  function msControls() {
    const box = q('#ms-ctl');
    if (ms.sk === 'stress') {
      box.innerHTML = `<label>P/E threshold <b id="ms-thr-v">${ms.thr}</b><input id="ms-thr" type="range" min="15" max="40" step="1" value="${ms.thr}"></label>
        <label>EPS shock <b id="ms-shock-v">−${ms.shock}%</b><input id="ms-shock" type="range" min="0" max="50" step="5" value="${ms.shock}"></label>`;
      q('#ms-thr').oninput = e => { ms.thr = +e.target.value; renderMs(true); };
      q('#ms-shock').oninput = e => { ms.shock = +e.target.value; renderMs(true); };
    } else {
      box.innerHTML = `<label>Credit conversion factor <b id="ms-ccf-v">${num(ms.ccf / 10, 1)}</b><input id="ms-ccf" type="range" min="2" max="10" step="1" value="${ms.ccf}"></label>`;
      q('#ms-ccf').oninput = e => { ms.ccf = +e.target.value; renderMs(true); };
    }
  }

  function msResult() {
    if (ms.sk === 'stress') {
      const r = screen(ms.thr, ms.shock / 100);
      const hitl = r.ofCov >= 0.5;
      return {
        main: pct(r.ofCov, 1), mainLabel: 'Of covered weight breaching', hitl,
        tbl: `<table class="mini-tbl"><tr><th>Holding</th><th>Weight</th><th>Stressed P/E</th><th>&gt; ${ms.thr}</th></tr>${r.rows.map(x => `<tr><td>${x.n}</td><td>${pct(x.w, 0)}</td><td>${x.pe === null ? 'null' : num(x.pe, 1) + 'x'}</td><td>${x.pe === null ? 'excluded' : x.breach ? '✔' : '–'}</td></tr>`).join('')}</table>`,
        line: `${num(r.bw * 100, 1)}% ÷ ${num(COVW * 100, 1)}% = ${num(r.ofCov * 100, 1)}%`,
        side: hitl ? 'Share ≥ 50%: execution pauses at a human-in-the-loop checkpoint for a risk officer.' : 'Share below 50%: answer released automatically with the audit snapshot.'
      };
    }
    const c = ms.ccf / 10;
    const rows = CPTY.map(x => { const ead = x.drawn + c * x.undrawn; return { ...x, ead, util: ead / x.limit }; });
    const br = rows.filter(x => x.util > 1);
    return {
      main: `${br.length} of ${rows.length}`, mainLabel: 'Counterparties above limit', hitl: br.length > 0,
      tbl: `<table class="mini-tbl"><tr><th>Counterparty</th><th>EAD $M</th><th>Limit $M</th><th>Utilisation</th></tr>${rows.map(x => `<tr><td>${x.n}</td><td>${num(x.ead, 1)}</td><td>${x.limit}</td><td>${num(x.util * 100, 1)}%${x.util > 1 ? ' ⚠' : ''}</td></tr>`).join('')}</table>`,
      line: `EAD = drawn + ${num(c, 1)} × undrawn; utilisation = EAD ÷ limit`,
      side: br.length ? 'A breach exists: the case goes to a credit officer through a human-in-the-loop checkpoint.' : 'No breach: answer released with the audit snapshot.'
    };
  }

  function renderMs(keepCtl) {
    const sk = MS[ms.sk];
    if (!keepCtl) msControls();
    if (q('#ms-thr-v')) q('#ms-thr-v').textContent = ms.thr;
    if (q('#ms-shock-v')) q('#ms-shock-v').textContent = '−' + ms.shock + '%';
    if (q('#ms-ccf-v')) q('#ms-ccf-v').textContent = num(ms.ccf / 10, 1);
    if (ms.step > sk.steps.length) ms.step = 1;
    seg(q('#ms-sk-seg'), Object.entries(MS).map(([v, o]) => ({ v, l: o.label })), ms.sk, v => { ms.sk = v; ms.step = 1; renderMs(); });
    seg(q('#ms-step-seg'), sk.steps.map((s, i) => ({ v: i + 1, l: `${i + 1} ${s.s}` })), ms.step, v => { ms.step = v; renderMs(true); });
    const cur = sk.steps[ms.step - 1];
    flow('#ms-svg', [
      { t: 'Router', sub: 'matches skill', k: 'plain' },
      { t: 'Skill loader', sub: 'body on demand', k: 'accent' },
      { t: 'Typed tools', sub: 'resolve · access', k: 'plain' },
      { t: 'Sandbox', sub: 'exact compute', k: 'plain' },
      { t: 'Checkpoint', sub: 'HITL · audit', k: 'gate' },
      { t: 'Answer', sub: 'cited · versioned', k: 'good' }
    ], { active: [cur.node, ...(ms.step === sk.steps.length ? [5] : [])], note: `${sk.label} · owner ${sk.owner}` });

    const r = msResult();
    q('#ms-cards').innerHTML = sk.steps.map((s, i) =>
      `<div class="ms-step${i + 1 === ms.step ? ' on' : ''}${i + 1 < ms.step ? ' done' : ''}"><span>${i + 1}</span><b>${s.s}</b><i>${esc(s.tool)}</i></div>`
    ).join('');
    q('#ms-detail').innerHTML = `<h4>Step ${ms.step}: ${cur.s}</h4><table class="mini-tbl"><tr><th>Tool</th><td><code>${esc(cur.tool)}</code></td></tr><tr><th>Metric / data</th><td>${esc(cur.data)}</td></tr><tr><th>Checkpoint</th><td>${cur.ck}</td></tr><tr><th>Output</th><td>${cur.out}</td></tr></table>`;
    q('#ms-result').innerHTML = `<h4>Result so far</h4>${r.tbl}<p><code>${r.line}</code></p><p class="${r.hitl ? 'ms-hitl' : ''}">${r.side}</p>`;
    metrics('#ms-stats', [
      [r.main, r.mainLabel, 'good'],
      [r.hitl ? 'Pause' : 'Auto', 'Human-in-the-loop gate', r.hitl ? 'warn' : ''],
      [`${ms.step} / ${sk.steps.length}`, 'Procedure step', ''],
      [cur.ck, 'Checkpoint written', '']
    ]);
  }
  q('#ms-reset').onclick = () => { Object.assign(ms, { sk: 'stress', step: 1, thr: 25, shock: 30, ccf: 5 }); renderMs(); };
  q('#ms-prev').onclick = () => { ms.step = Math.max(1, ms.step - 1); renderMs(true); };
  q('#ms-next').onclick = () => { ms.step = Math.min(MS[ms.sk].steps.length, ms.step + 1); renderMs(true); };
  renderMs();

  /* ==================== PROCEDURE DISCOVERY ==================== */
  const PD = { scale: 'Discovery by scale', recipe: 'Recipe and loop', route: 'Two-stage routing' };
  const PD_INIT = { tab: 'scale', ni: 3, proc: 'nii', step: 1, edge: 'no', skip: 'no', term: 'exposure', stage: 'filter', dom: 'Credit Risk' };
  const pd = { ...PD_INIT };
  let pdPlayTimer = null, pdPointerInCtl = false, pdTermDirty = false, pdTermBlurTimer = null;
  const NS = [20, 50, 100, 150, 300, 500, 1000, 2000];
  const PROC = {
    pe: { name: 'pe-ratio-fund', label: 'P/E ratio', short: 'P/E', aliases: 'P/E, PE, price-earnings', tools: 'query_view → compute_metric', formula: 'Σw ÷ Σ(w ÷ PE) harmonic; EPS ≤ 0 excluded', edges: 'null EPS · coverage · stale price', verify: 'denominator 0 → N/A', right: '20.89x', naive: '22.89x', why: 'a plain weighted average overstates P/E' },
    nii: { name: 'net-interest-margin', label: 'NII and margin', short: 'NII', aliases: 'NII, NIM, net interest income', tools: 'query_view → compute_metric', formula: 'NII = interest income − interest expense; NIM = NII ÷ average earning assets × 4', edges: 'Act/360 day count · non-accrual loans · FX translation', verify: 'average assets 0 → N/A', right: '2.89%', naive: '0.72%', why: 'forgetting to annualise the quarter' },
    ead: { name: 'counterparty-exposure-ead', label: 'Counterparty exposure', short: 'exposure', aliases: 'exposure, EAD, utilisation', tools: 'query_view → compute_metric', formula: 'EAD = drawn + CCF × undrawn; utilisation = EAD ÷ limit', edges: 'netting · CCF table by product · currency', verify: 'limit 0 → N/A', right: '111.1% (breach)', naive: '88.9% (no breach)', why: 'using drawn only misses the undrawn commitment' }
  };
  const TERMS = {
    exposure: [['Credit Risk', 'counterparty-exposure-ead', 0.91], ['Market Risk', 'fx-position-exposure', 0.88], ['Treasury / ALM', 'liquidity-gap-exposure', 0.74], ['Compliance', 'sanctions-exposure-screen', 0.69]],
    margin: [['Treasury / ALM', 'net-interest-margin', 0.90], ['Markets', 'trading-margin', 0.87], ['Finance', 'contribution-margin', 0.80], ['Wealth', 'advisory-fee-margin', 0.66]],
    yield: [['Treasury / ALM', 'portfolio-yield', 0.89], ['Wealth', 'dividend-yield', 0.86], ['Credit Risk', 'loan-yield-at-risk', 0.71], ['Finance', 'cost-of-funds-yield', 0.63]]
  };
  const DOMAINS = ['Credit Risk', 'Market Risk', 'Treasury / ALM', 'Finance', 'Compliance', 'Wealth', 'Markets', 'Operations'];
  const DOMPICK = ['Credit Risk', 'Market Risk', 'Treasury / ALM', 'Markets', 'Wealth'];
  const pdFocusRoots = () => [q('#pd-tab-seg'), q('#pd-ctl')].filter(Boolean);
  const inPdFocusScope = el => !!el && pdFocusRoots().some(root => root.contains(el));
  const capturePdFocus = () => {
    const el = document.activeElement;
    if (!inPdFocusScope(el)) return null;
    const isText = el.tagName === 'INPUT' && el.type === 'text';
    return {
      id: el.id || null,
      key: (el.dataset && el.dataset.key) || null,
      selStart: isText ? el.selectionStart : null,
      selEnd: isText ? el.selectionEnd : null,
      selDir: isText ? el.selectionDirection : null
    };
  };
  const restorePdFocus = st => {
    if (!st) return;
    const roots = pdFocusRoots();
    if (!roots.length) return;
    let target = st.id ? q(`#${st.id}`) : null;
    if (!target && st.key) {
      for (const root of roots) {
        target = [...root.querySelectorAll('[data-key]')].find(el => el.dataset.key === st.key) || null;
        if (target) break;
      }
    }
    if (!target || !inPdFocusScope(target) || target.disabled) return;
    try { target.focus({ preventScroll: true }); } catch { target.focus(); }
    if (st.selStart !== null && typeof target.setSelectionRange === 'function') {
      const len = target.value.length;
      const start = Math.max(0, Math.min(st.selStart, len));
      const end = Math.max(start, Math.min(st.selEnd ?? start, len));
      try { target.setSelectionRange(start, end, st.selDir || 'none'); } catch {}
    }
  };
  const clearPdTermTimer = () => { if (pdTermBlurTimer) { clearTimeout(pdTermBlurTimer); pdTermBlurTimer = null; } };
  const pdSeg = (sel, opts, cur, cb) => {
    const el = q(sel);
    seg(el, opts, cur, cb);
    [...el.children].forEach((b, i) => { b.dataset.key = `${sel.slice(1)}:${opts[i].v}`; });
  };
  const toolbar = html => {
    const oldInp = q('#pd-term-input');
    if (oldInp) { oldInp.oninput = null; oldInp.onchange = null; oldInp.onblur = null; oldInp.onkeydown = null; }
    q('#pd-ctl').innerHTML = html;
  };
  const pdLabEl = q('#pd-lab');
  if (pdLabEl) {
    const markPointer = e => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn && inPdFocusScope(btn)) pdPointerInCtl = true;
    };
    const clearPointer = () => {
      if (!pdPointerInCtl) return;
      pdPointerInCtl = false;
      if (pdTermDirty && pd.tab === 'route') {
        clearPdTermTimer();
        pdTermBlurTimer = setTimeout(() => {
          pdTermBlurTimer = null;
          if (!pdPointerInCtl && pdTermDirty && pd.tab === 'route') {
            pdTermDirty = false;
            renderPd();
          }
        }, 0);
      }
    };
    pdLabEl.addEventListener('pointerdown', markPointer, true);
    pdLabEl.addEventListener('mousedown', markPointer, true);
    window.addEventListener('pointerup', clearPointer, true);
    window.addEventListener('pointercancel', clearPointer, true);
    window.addEventListener('mouseup', clearPointer, true);
  }
  const stopPdPlay = () => { if (pdPlayTimer) { clearInterval(pdPlayTimer); pdPlayTimer = null; } };

  function pdScale() {
    const n = NS[pd.ni], tokCat = n * 25, tokSearch = 450;
    const mode = n <= 150 ? 'cat' : 'search';
    toolbar(`<label>Procedures in the library <b>${n}</b><input id="pd-n" type="range" min="0" max="7" step="1" value="${pd.ni}" aria-label="Number of procedures"></label>`);
    q('#pd-n').oninput = e => { pd.ni = +e.target.value; renderPd(); };
    flow('#pd-svg', mode === 'cat' ? [
      { t: 'Question', sub: 'user asks NII', k: 'plain' }, { t: 'Catalog', sub: 'name + 1 line', k: 'accent' }, { t: 'load_procedure', sub: '(name)', k: 'plain' }, { t: 'Recipe', sub: 'steps · formula', k: 'plain' }, { t: 'Tools', sub: 'run_sql · APIs', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ] : [
      { t: 'Question', sub: 'user asks NII', k: 'plain' }, { t: 'search_procedures', sub: '(query)', k: 'accent' }, { t: 'Hybrid index', sub: 'BM25 + vector', k: 'plain' }, { t: 'Top 3 to 5', sub: 'with synonyms', k: 'plain' }, { t: 'Load + run', sub: 'tools', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ], { active: [1], note: mode === 'cat' ? 'About 50 to 150 procedures: names in the prompt' : '150 to 1,000+ procedures: search, then load' });
    const cards = [
      ['cat', 'Catalog in prompt', '~50 to 150', 'Names + one-line descriptions in the system prompt; the model calls <code>load_procedure(name)</code>.', 'A long catalog crowds the prompt.'],
      ['search', 'Hybrid search', '150 to 1,000+', '<code>search_procedures(query)</code> over BM25 + vector with synonyms returns the top 3 to 5.', 'A missing synonym hides the right recipe.'],
      ['sem', 'Semantic layer or MCP', 'Enterprise metrics', '<code>get_metric_definition(name)</code> from dbt or Cube returns SQL formula, grain and caveats.', 'A stale definition silently changes numbers.']
    ];
    q('#pd-body').innerHTML = `<div class="trace-split">${cards.map(c => `<div class="trace-panel"><h4>${c[1]}${c[0] === mode ? ' · fits now' : ''}</h4><p><b>${c[2]}</b></p><p>${c[3]}</p><p class="small"><b>Failure:</b> ${c[4]}</p></div>`).join('')}</div><p class="small">Size bands are design rules of thumb, not vendor limits. Skills load by name and description first (Anthropic Agent Skills).</p>`;
    metrics('#pd-stats', [[num(tokCat, 0), 'Catalog tokens in prompt (25 per line)', tokCat > 4000 ? 'bad' : 'good'], [`~${tokSearch}`, 'Search tokens per call', ''], [mode === 'cat' ? 'Catalog' : 'Search', 'Pattern that fits', 'good'], ['Layer', 'Metrics: semantic layer in both', '']]);
  }

  function pdRecipe() {
    const P = PROC[pd.proc], st = pd.step, zero = pd.edge === 'yes', skip = pd.skip === 'yes';
    toolbar(`<div class="ev-toolbar"><div class="ev-pick"><span class="ev-lbl">Procedure</span><div class="seg" id="pd-proc-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Loop step</span><div class="seg" id="pd-step-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Edge case</span><div class="seg" id="pd-edge-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Know-how</span><div class="seg" id="pd-skip-seg"></div></div></div><div class="preset-group" aria-label="Animate procedure steps"><button id="pd-prev" type="button">◀ Prev</button><button id="pd-play" type="button" aria-pressed="${String(!!pdPlayTimer)}">${pdPlayTimer ? 'Pause' : 'Play'}</button><button id="pd-next" type="button">Next ▶</button></div>`);
    pdSeg('#pd-proc-seg', Object.entries(PROC).map(([v, o]) => ({ v, l: o.label })), pd.proc, v => { pd.proc = v; renderPd(); });
    pdSeg('#pd-step-seg', [1, 2, 3, 4, 5, 6].map(v => ({ v, l: String(v) })), st, v => { stopPdPlay(); pd.step = v; renderPd(); });
    pdSeg('#pd-edge-seg', [{ v: 'no', l: 'Normal' }, { v: 'yes', l: 'Zero denominator' }], pd.edge, v => { pd.edge = v; renderPd(); });
    pdSeg('#pd-skip-seg', [{ v: 'no', l: 'Loaded' }, { v: 'yes', l: 'Skipped' }], pd.skip, v => { pd.skip = v; renderPd(); });
    q('#pd-prev').onclick = () => { stopPdPlay(); pd.step = Math.max(1, pd.step - 1); renderPd(); };
    q('#pd-next').onclick = () => { stopPdPlay(); pd.step = Math.min(6, pd.step + 1); renderPd(); };
    q('#pd-play').onclick = () => {
      if (pdPlayTimer) { stopPdPlay(); renderPd(); return; }
      if (pd.step >= 6) pd.step = 1;
      pdPlayTimer = setInterval(() => {
        if (pd.step >= 6) { stopPdPlay(); renderPd(); return; }
        pd.step += 1;
        if (pd.step >= 6) stopPdPlay();
        renderPd();
      }, 750);
      renderPd();
    };
    flow('#pd-svg', [
      { t: 'Question', sub: P.short, k: 'plain' }, { t: 'No formula', sub: 'tool, no know-how', k: 'gate' }, { t: 'Find', sub: 'search or load', k: 'accent' }, { t: 'Read recipe', sub: 'steps + formula', k: 'plain' }, { t: 'Run + verify', sub: 'sandbox', k: 'plain' }, { t: 'Answer', sub: 'cited version', k: 'good' }
    ], { active: [st - 1], note: 'Tools do things; procedures say how. Know-how loads on demand' });
    const card = `<h4>Recipe: <code>${P.name}</code></h4><table class="mini-tbl"><tr><th>aliases</th><td>${P.aliases}</td></tr><tr><th>tools</th><td><code>${P.tools}</code></td></tr><tr><th>formula</th><td>${P.formula}</td></tr><tr><th>edge cases</th><td>${P.edges}</td></tr><tr><th>verify</th><td>${P.verify}</td></tr></table>`;
    const out = skip ? `<b>${P.naive}</b> (wrong: ${P.why})` : zero ? '<b>N/A</b> (verification: zero denominator)' : `<b>${P.right}</b>`;
    const msg = ['The user asks. The agent has run_sql but no formula for this term.', 'It notices it has the tool but no definition. It must not guess.', skip ? 'Skipped: the agent improvises a formula.' : 'It searches or loads the procedure by name or alias.', skip ? 'Nothing read.' : 'It reads aliases, tool order, formula and edge cases.', skip ? 'It runs its own guess, with no verification step.' : 'It runs the query with that logic, then verifies.', 'The answer carries the value and the procedure version.'][st - 1];
    q('#pd-body').innerHTML = `<div class="trace-split"><div class="trace-panel">${card}</div><div class="trace-panel"><h4>Step ${st}</h4><p>${msg}</p><h4>Result</h4><p>${st >= 5 ? out : 'Not computed yet.'}</p></div></div>`;
    metrics('#pd-stats', [[st >= 5 ? (skip ? P.naive : zero ? 'N/A' : P.right) : '–', skip ? 'Without the procedure' : 'With the procedure', skip ? 'bad' : 'good'], [`${st} / 6`, 'Loop step', ''], [skip ? 'none' : 'v3', 'Procedure version cited', ''], [zero ? 'N/A' : 'ok', 'Verification', zero ? 'warn' : '']]);
  }

  function pdRoute() {
    const termValue = esc(pd.term).replace(/"/g, '&quot;');
    toolbar(`<div class="ev-toolbar"><div class="ev-pick"><span class="ev-lbl">Ambiguous term</span><div class="seg" id="pd-term-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Search</span><div class="seg" id="pd-stage-seg"></div></div><div class="ev-pick"><span class="ev-lbl">Domain</span><div class="seg" id="pd-dom-seg"></div></div></div><label class="term-field"><span>Type or pick a term</span><input id="pd-term-input" list="pd-term-options" type="text" value="${termValue}" autocomplete="off" spellcheck="false"><datalist id="pd-term-options">${Object.keys(TERMS).map(v => `<option value="${v}">`).join('')}</datalist></label>`);
    pdSeg('#pd-term-seg', Object.keys(TERMS).map(v => ({ v, l: v })), pd.term, v => { pd.term = v; renderPd(); });
    pdSeg('#pd-stage-seg', [{ v: 'flat', l: 'One flat index' }, { v: 'filter', l: 'Domain, then search' }], pd.stage, v => { pd.stage = v; renderPd(); });
    pdSeg('#pd-dom-seg', DOMPICK.map(v => ({ v, l: v })), pd.dom, v => { pd.dom = v; renderPd(); });
    const readTerm = () => { const inp = q('#pd-term-input'); return inp ? (inp.value.trim().toLowerCase() || 'exposure') : pd.term; };
    const commitTerm = () => { pdTermDirty = false; clearPdTermTimer(); pd.term = readTerm(); renderPd(); };
    const scheduleTermCommit = () => {
      clearPdTermTimer();
      pdTermBlurTimer = setTimeout(() => {
        pdTermBlurTimer = null;
        if (!pdPointerInCtl && pd.tab === 'route') { pdTermDirty = false; renderPd(); }
      }, 0);
    };
    const termInp = q('#pd-term-input');
    termInp.oninput = () => { pdTermDirty = true; };
    termInp.onchange = () => {
      const nextTerm = readTerm();
      if (!pdTermDirty && nextTerm === pd.term) return;
      pd.term = nextTerm;
      if (pdPointerInCtl) { pdTermDirty = true; return; }
      pdTermDirty = false;
      scheduleTermCommit();
    };
    termInp.onblur = e => {
      if (!pdTermDirty) return;
      pd.term = readTerm();
      if (pdPointerInCtl) return;
      if (e.relatedTarget && inPdFocusScope(e.relatedTarget)) { scheduleTermCommit(); return; }
      scheduleTermCommit();
    };
    termInp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commitTerm(); } };
    const allT = TERMS[pd.term] || [], flat = pd.stage === 'flat';
    const list = flat ? allT : allT.filter(r => r[0] === pd.dom);
    const amb = flat && allT.length > 1 && allT[0][0] !== allT[1][0] && allT[0][2] - allT[1][2] < 0.05;
    flow('#pd-svg', [
      { t: 'Question', sub: `“${pd.term}”`, k: 'plain' }, { t: 'Domain index', sub: '~10 names in prompt', k: 'accent' }, { t: 'Pick domain', sub: flat ? 'skipped' : pd.dom, k: flat ? 'gate' : 'plain' }, { t: 'search_procedures', sub: flat ? '(query)' : '(query, domain)', k: 'plain' }, { t: 'Top matches', sub: flat ? 'mixed domains' : 'one domain', k: flat ? 'gate' : 'good' }
    ], { perRow: 5, active: [flat ? 3 : 2], note: 'Overlapping metrics are separated by domain before search' });
    q('#pd-body').innerHTML = `<div class="trace-split"><div class="trace-panel"><h4>Candidates ${flat ? '(all domains)' : `(${pd.dom} only)`}</h4>${list.length ? tbl(['Procedure', 'Domain', 'Score'], list.map(r => [`<code>${r[1]}</code>`, r[0], num(r[2], 2)])) : `<p>No indexed procedure matches <code>${esc(pd.term)}</code> in the chosen domain. Pick another term or domain.</p>`}</div><div class="trace-panel"><h4>Outcome</h4><p>${flat ? (amb ? '<span class="ms-hitl">Ambiguous: the top two are from different domains and almost tied. The agent must clarify or use the caller’s domain.</span>' : list.length ? 'The top match leads, but other domains still crowd the list.' : 'No indexed term matched; ask for clarification.') : list.length ? `<b>${list[0][1]}</b> loads. The domain filter removed ${allT.length - list.length} look-alike procedures.` : 'Nothing matches inside this domain.'}</p><p class="small">Domain index: ${DOMAINS.join(' · ')}.</p></div></div>`;
    metrics('#pd-stats', [[String(list.length), 'Candidates', 'good'], [flat ? (amb ? 'Ambiguous' : 'Crowded') : 'Clear', 'Routing', flat && amb ? 'bad' : 'good'], ['2', 'Stages: domain, then search', ''], [String(DOMAINS.length), 'Domains in prompt', '']]);
  }

  function renderPd() {
    clearPdTermTimer();
    pdTermDirty = false;
    const saved = capturePdFocus();
    if (pd.tab !== 'recipe') stopPdPlay();
    pdSeg('#pd-tab-seg', Object.entries(PD).map(([v, l]) => ({ v, l })), pd.tab, v => { pd.tab = v; renderPd(); });
    (pd.tab === 'scale' ? pdScale : pd.tab === 'recipe' ? pdRecipe : pdRoute)();
    restorePdFocus(saved);
  }
  const rb = q('#pd-reset'); if (rb) rb.onclick = () => { stopPdPlay(); Object.assign(pd, PD_INIT); renderPd(); };
  renderPd();

  window.addEventListener('learn:theme', () => {
    drawSkillRegFlow();
    renderSkillLab();
    renderMs(true);
    renderPd();
  });

  SD.finish();
})();
