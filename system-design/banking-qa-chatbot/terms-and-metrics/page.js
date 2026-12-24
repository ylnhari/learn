/* Deep-dive script for terms-and-metrics/index.html */
(() => {
  'use strict';

  const { q, all, num, pct, metrics, arrow, flow, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== SECTION 01: KG CHAIN & TERM RESOLVER ==================== */
  function drawKgChain() {
    const svg = q('#kg-svg');
    clear(svg);
    const W = 860, H = 152;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const nodes = [
      { k: 'METRIC', v: 'pe_ratio', sub: 'v3 · 2025-04-01' },
      { k: 'FORMULA', v: 'price / eps_ttm', sub: 'Harmonic mean' },
      { k: 'INPUTS', v: 'close + eps_ttm', sub: 'null if EPS<=0' },
      { k: 'TABLES', v: 'am.holdings_qtr', sub: 'fin.eps_ttm' },
      { k: 'OWNER', v: 'Equity Research', sub: 'Stewarded' },
      { k: 'DIVISIONS', v: 'AM · Fin · Risk', sub: 'Product: masked' }
    ];

    const bw = 124, gap = 15, sx = 20, y = 32, bh = 74;
    nodes.forEach((n, i) => {
      const x = sx + i * (bw + gap);
      if (i > 0) arrow(svg, [[x - gap + 2, y + bh / 2], [x - 2, y + bh / 2]], 'stroke:var(--accent);stroke-width:1.6');
      R(svg, x, y, bw, bh, `fill:${i === 0 ? 'var(--accent-soft)' : 'var(--surface-2)'};stroke:${i === 0 ? 'var(--accent)' : 'var(--line)'};stroke-width:1.3`, { rx: 9 });
      T(svg, x + bw / 2, y + 20, n.k, { 'text-anchor': 'middle', style: 'font-size:10px;font-weight:800;fill:var(--accent)' });
      T(svg, x + bw / 2, y + 40, n.v, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:800;fill:var(--ink)' });
      T(svg, x + bw / 2, y + 58, n.sub, { 'text-anchor': 'middle', style: 'font-size:10px;fill:var(--muted)' });
    });

    T(svg, 20, 134, 'Prompt holds only top 20–50 terms; resolve_terms queries the full versioned KG + Entity Registry first.', {
      style: 'font-size:11px;font-weight:600;fill:var(--muted)'
    });
  }
  drawKgChain();

  const TERM_DIVS = {
    asset_mgmt: 'Asset Mgmt',
    markets: 'Markets',
    credit_risk: 'Credit Risk',
    finance: 'Finance'
  };

  const TERM_PRESETS = ['P by E', 'PE', 'P/E', 'price-earnings', 'Exposure', 'CET1 ratio', 'adjusted vibe yield'];
  let termDiv = 'asset_mgmt';

  function resolveTerm(raw, div) {
    const norm = String(raw || '').toLowerCase().replace(/[’']/g, '').replace(/\bby\b/g, '/').replace(/[^a-z0-9/\s-]/g, ' ').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
    const compact = norm.replace(/[\s/-]/g, '');

    if (['p/e', 'pe', 'peratio', 'priceearnings', 'pricetoearnings', 'earningsmultiple'].includes(compact)) {
      const exact = ['p/e', 'pe', 'p by e', 'price-earnings'].includes(norm);
      return {
        hit: true,
        tier: exact ? 'Exact Map' : 'Fuzzy / Alias',
        conf: exact ? 0.98 : 0.93,
        id: 'metric:pe_ratio',
        sense: 'Canonical Equity Valuation (All Entitled Divisions)',
        lineage: 'pe_ratio -> price / eps_ttm -> eq_prices, eps_ttm -> am.holdings_qtr -> Equity Research -> AM/Fin/Risk',
        entity: 'e.g. fund:Y-001, bench:MSCI_CORE',
        version: 'v3 (eff. 2025-04-01)'
      };
    }
    if (compact.includes('exposure')) {
      const isCredit = div === 'credit_risk';
      return {
        hit: true,
        tier: 'Division-Scoped Sense',
        conf: div === 'asset_mgmt' || div === 'finance' ? 0.72 : 0.96,
        clarify: div === 'asset_mgmt' || div === 'finance',
        id: isCredit ? 'metric:exposure_ead' : 'metric:exposure_notional',
        sense: isCredit
          ? 'Credit Risk sense -> EAD (Exposure at Default = Drawn + CCF × Undrawn)'
          : div === 'markets'
            ? 'Markets sense -> Gross / Net Notional Exposure'
            : 'Ambiguous across divisions: Markets (Notional) vs. Credit Risk (EAD)',
        lineage: isCredit
          ? 'exposure_ead -> drawn + ccf*undrawn -> credit.facilities -> Credit Risk -> Credit Risk / Finance'
          : 'exposure_notional -> qty * spot_price -> mkt.positions -> Markets Desk -> Markets / Risk',
        entity: isCredit ? 'e.g. obligor:CORP_441' : 'e.g. desk:EQ_DERIV_02',
        version: 'v2 (steward-approved)'
      };
    }
    if (compact.includes('cet1')) {
      return {
        hit: true,
        tier: 'Exact Map',
        conf: 0.97,
        id: 'metric:cet1_ratio',
        sense: 'Basel III Common Equity Tier 1 Ratio',
        lineage: 'cet1_ratio -> cet1_capital / rwa_total -> fin.reg_cap, risk.rwa -> Treasury -> Finance/Risk',
        entity: 'entity:BANK_HOLDCO',
        version: 'v4 (eff. 2025-01-01)'
      };
    }
    if (compact.includes('priceearning') || compact.includes('earningmult')) {
      return {
        hit: true,
        tier: 'Embedding Fallback',
        conf: 0.84,
        id: 'metric:pe_ratio',
        sense: 'Matched via dense synonym embedding -> pe_ratio',
        lineage: 'pe_ratio -> price / eps_ttm -> eq_prices, eps_ttm -> am.holdings_qtr -> Equity Research -> AM/Fin/Risk',
        entity: 'e.g. fund:Y-001',
        version: 'v3 (eff. 2025-04-01)'
      };
    }
    return { hit: false, tier: 'Exact -> Fuzzy -> Embed (No Hit)', conf: 0.31, norm };
  }

  function renderTermResolver(phrase) {
    seg(q('#term-div-seg'), Object.entries(TERM_DIVS).map(([v, l]) => ({ v, l })), termDiv, v => {
      termDiv = v; renderTermResolver();
    });
    const input = q('#term-input');
    if (phrase !== undefined) input.value = phrase;
    const val = input.value;
    const res = resolveTerm(val, termDiv);

    q('#term-chips').innerHTML = TERM_PRESETS.map(p =>
      `<button type="button" class="chip" data-tp="${p}" aria-pressed="${p.toLowerCase() === val.trim().toLowerCase()}">${p}</button>`
    ).join('');
    all('#term-chips button').forEach(b => { b.onclick = () => renderTermResolver(b.dataset.tp); });

    const pipe = q('#term-pipeline');
    if (res.hit && !res.clarify) {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b>${res.tier} (${num(res.conf, 2)})</b><small>Exact -> Fuzzy -> Embedding cascade</small></div>` +
        `<div class="term-step"><span>2. Division-Scoped Sense</span><b>${TERM_DIVS[termDiv]}</b><small>${res.sense}</small></div>` +
        `<div class="term-step"><span>3. Canonical ID + Entity</span><b>${res.id}</b><small>${res.entity} · ${res.version}</small></div>` +
        `</div>` +
        `<div class="catalog-card">` +
        `<h4>Knowledge Graph Lineage · <code>${res.id}</code></h4>` +
        `<div class="catalog-grid">` +
        `<div><span>KG Path</span><code>${res.lineage}</code></div>` +
        `<div><span>Prompt Budget Rule</span>Only top 20–50 active terms sit in prompt; full map queried via <code>resolve_terms</code>.</div>` +
        `</div></div>`;
      q('#term-note').innerHTML =
        `<b>Resolved (${num(res.conf, 2)} confidence).</b> <code>"${val}"</code> in <b>${TERM_DIVS[termDiv]}</b> resolved deterministically to <code>${res.id}</code> before query planning.`;
    } else if (res.hit && res.clarify) {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b style="color:var(--amber)">${res.tier} (${num(res.conf, 2)})</b><small>Confidence below 0.85 threshold</small></div>` +
        `<div class="term-step"><span>2. Division Conflict</span><b>${TERM_DIVS[termDiv]}</b><small>${res.sense}</small></div>` +
        `<div class="term-step"><span>3. Action</span><b style="color:var(--amber)">CLARIFY WITH USER</b><small>Ask Markets Notional vs. Credit Risk EAD</small></div>` +
        `</div>`;
      q('#term-note').innerHTML =
        `<b>Low-Confidence Clarification.</b> Outside Markets or Credit Risk, <code>"Exposure"</code> has competing senses (Notional vs. EAD). The bot asks the caller to disambiguate instead of guessing.`;
    } else {
      pipe.innerHTML =
        `<div class="term-steps">` +
        `<div class="term-step"><span>1. resolve_terms Tier</span><b style="color:var(--rose)">NO_CANONICAL_MATCH (${num(res.conf, 2)})</b><small>Exact, fuzzy, and embedding all &lt; 0.70</small></div>` +
        `<div class="term-step"><span>2. User Action</span><b style="color:var(--amber)">CLARIFY + ABSTAIN</b><small>Never invent SQL or formula</small></div>` +
        `<div class="term-step"><span>3. Governance Loop</span><b>STEWARD QUEUE</b><small>Stewards approve new versioned synonym</small></div>` +
        `</div>`;
      q('#term-note').innerHTML =
        `<b>Failure → decision · STEWARD APPROVAL LOOP.</b> Failed resolution of <code>"${val}"</code> pauses numeric output, clarifies with the user, and logs a candidate synonym for data stewards to approve (versioned behind eval gate).`;
    }
  }

  q('#term-go').onclick = () => renderTermResolver();
  q('#term-input').addEventListener('keydown', e => { if (e.key === 'Enter') renderTermResolver(); });
  q('#term-reset').onclick = () => { termDiv = 'asset_mgmt'; renderTermResolver('P by E'); };
  renderTermResolver('P by E');

  /* ==================== SECTION 02: METRIC CATALOG & HARMONIC MEAN PROOF ==================== */
  function drawMetricFlow() {
    flow('#metric-svg', [
      { t: 'Metric spec', sub: 'formula · owner', k: 'plain' },
      { t: 'Review', sub: 'steward approves', k: 'gate' },
      { t: 'Catalog v3', sub: 'versioned · dated', k: 'accent' },
      { t: 'Semantic layer', sub: 'views + joins', k: 'plain' },
      { t: 'Typed tools', sub: 'get · compute', k: 'plain' },
      { t: 'Answer', sub: 'value + version', k: 'good' }
    ], { note: 'One definition feeds every tool; a new version never rewrites history' });
  }
  drawMetricFlow();

  const HARM_SCENARIOS = {
    two_stock: {
      label: '2-Stock Proof (10x & 100x)',
      holdings: [
        { name: 'Stock A (Value)', w: 0.50, price: 100, eps: 10, pe: 10.0 },
        { name: 'Stock B (Growth)', w: 0.50, price: 100, eps: 1, pe: 100.0 }
      ],
      note: 'Two $100 holdings: total portfolio price is $200 and total earnings are $11 ($10 + $1). True portfolio P/E is $200 ÷ $11 = 18.18x—NOT the naive average (10 + 100) / 2 = 55.00x!'
    },
    fund_y: {
      label: 'Fund Y (with EPS <= 0 -> null)',
      holdings: [
        { name: 'Slice A (Core)', w: 0.40, price: 160, eps: 10.0, pe: 16.0 },
        { name: 'Slice B (Quality)', w: 0.36, price: 120, eps: 5.0, pe: 24.0 },
        { name: 'Slice C (Tech)', w: 0.18, price: 108, eps: 3.0, pe: 36.0 },
        { name: 'Slice D (EPS <= 0)', w: 0.06, price: 48, eps: -1.2, pe: null }
      ],
      note: 'Slice D (6.0% weight) has EPS = -$1.20 <= 0, so catalog v3 marks it null and excludes it. Weighted harmonic mean over the 94.0% covered weight gives 20.89x (vs. naive arithmetic 22.89x).'
    }
  };

  let activeHarmId = 'two_stock';
  function renderHarmonicLab() {
    seg(q('#harm-seg'), Object.entries(HARM_SCENARIOS).map(([v, o]) => ({ v, l: o.label })), activeHarmId, v => {
      activeHarmId = v; renderHarmonicLab();
    });

    const sc = HARM_SCENARIOS[activeHarmId];
    const covered = sc.holdings.filter(h => h.pe !== null && h.eps > 0);
    const covWeight = covered.reduce((a, h) => a + h.w, 0);
    const naiveMean = covered.reduce((a, h) => a + (h.w / covWeight) * h.pe, 0);
    const invSum = covered.reduce((a, h) => a + (h.w / h.pe), 0);
    const harmMean = covWeight / invSum;
    const errorPct = (naiveMean - harmMean) / harmMean;

    const svg = q('#harm-svg');
    clear(svg);
    const W = 740, H = 196;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    R(svg, 12, 10, W - 24, H - 20, 'fill:var(--surface-2);stroke:var(--line)', { rx: 12 });
    T(svg, 28, 34, `PORTFOLIO P/E AGGREGATION · ${sc.label.toUpperCase()}`, { style: 'font-size:12px;font-weight:800;fill:var(--accent)' });

    const maxVal = Math.max(naiveMean, harmMean, 25);
    const barX = 210, maxW = 360;

    const wNaive = (naiveMean / maxVal) * maxW;
    T(svg, 28, 76, 'Naive Arithmetic Mean', { style: 'font-size:12px;font-weight:700;fill:var(--rose)' });
    R(svg, barX, 58, wNaive, 26, 'fill:color-mix(in srgb,var(--rose) 25%,var(--surface));stroke:var(--rose);stroke-width:1.6', { rx: 6 });
    T(svg, barX + wNaive + 10, 76, `${num(naiveMean, 2)}x (WRONG +${pct(errorPct, 0)})`, { style: 'font-size:12px;font-weight:800;fill:var(--rose)' });

    const wHarm = (harmMean / maxVal) * maxW;
    T(svg, 28, 120, 'Weighted Harmonic Mean', { style: 'font-size:12px;font-weight:700;fill:var(--good)' });
    R(svg, barX, 102, wHarm, 26, 'fill:color-mix(in srgb,var(--good) 24%,var(--surface));stroke:var(--good);stroke-width:1.8', { rx: 6 });
    T(svg, barX + wHarm + 10, 120, `${num(harmMean, 2)}x (TRUE · v3 Catalog)`, { style: 'font-size:12px;font-weight:800;fill:var(--good)' });

    T(svg, 28, 164, `Holdings coverage: ${pct(covWeight, 1)} positive EPS · Rule: pe_ratio = null if EPS <= 0 · Owner: Equity Research`, {
      style: 'font-size:11px;font-weight:600;fill:var(--muted)'
    });

    metrics('#harm-stats', [
      [`${num(harmMean, 2)}x`, 'Weighted Harmonic Mean (True)', 'good'],
      [`${num(naiveMean, 2)}x`, 'Naive Arithmetic Mean (Wrong)', 'bad'],
      [`+${pct(errorPct, 1)}`, 'Naive upward distortion', 'warn'],
      [`${pct(covWeight, 1)}`, 'Positive-EPS weight coverage', '']
    ]);

    q('#harm-formula').innerHTML =
      `<div><b>Harmonic Formula</b> = ${num(covWeight, 2)} ÷ (${covered.map(h => `${num(h.w, 2)}/${num(h.pe, 0)}`).join(' + ')}) = ${num(covWeight, 2)} ÷ ${num(invSum, 4)} = <b>${num(harmMean, 2)}x</b></div>` +
      `<div><b>Naive (Wrong)</b> = ${covered.map(h => `${num(h.w / covWeight, 2)}×${num(h.pe, 0)}`).join(' + ')} = <b>${num(naiveMean, 2)}x</b></div>`;
    q('#harm-note').innerHTML = `<b>Mathematical Proof.</b> ${sc.note}`;
  }
  renderHarmonicLab();
  q('#harm-reset').onclick = () => { activeHarmId = 'two_stock'; renderHarmonicLab(); };

  window.addEventListener('learn:theme', () => {
    drawKgChain();
    drawMetricFlow();
    renderHarmonicLab();
  });

  SD.finish();
})();
