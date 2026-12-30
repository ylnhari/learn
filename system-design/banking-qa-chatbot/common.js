/* Shared tiny UI & SVG helpers for banking-qa-chatbot core page and deep-dive sub-pages. */
(() => {
  'use strict';

  const q = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const num = (v, d = 1) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => `${num(100 * v, d)}%`;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const metrics = (sel, rows) => {
    const el = typeof sel === 'string' ? q(sel) : sel;
    if (!el) return;
    el.innerHTML = rows
      .map(([value, label, cls]) => `<div class="metric ${cls || ''}"><b>${value}</b><span>${label}</span></div>`)
      .join('');
  };
  const tbl = (head, rows) =>
    `<table class="mini-tbl"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>` +
    `${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
  const kv = rows => `<table class="mini-tbl">${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table>`;
  const wire = (p, st, n, render, init) => {
    const on = (id, f) => { const el = q(id); if (el) el.onclick = f; };
    on(`#${p}-prev`, () => { st.step = Math.max(1, st.step - 1); render(); });
    on(`#${p}-next`, () => { st.step = Math.min(n, st.step + 1); render(); });
    on(`#${p}-reset`, () => { Object.assign(st, init); render(); });
  };

  /* ---------- generic flow diagram ---------- */
  const KIND = {
    plain: { fill: 'var(--surface-2)', stroke: 'var(--line)', ink: 'var(--ink)', sub: 'var(--muted)' },
    accent: { fill: 'var(--accent-soft)', stroke: 'var(--accent)', ink: 'var(--ink)', sub: 'var(--muted)' },
    gate: { fill: 'color-mix(in srgb,var(--rose) 12%,var(--surface))', stroke: 'var(--rose)', ink: 'var(--rose)', sub: 'var(--rose)' },
    good: { fill: 'color-mix(in srgb,var(--good) 12%,var(--surface))', stroke: 'var(--good)', ink: 'var(--good)', sub: 'var(--good)' },
    warn: { fill: 'color-mix(in srgb,var(--amber) 12%,var(--surface))', stroke: 'var(--amber)', ink: 'var(--amber)', sub: 'var(--amber)' }
  };

  function arrow(svg, pts, style, headColor) {
    const st = style || 'stroke:var(--muted);stroke-width:1.6';
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
    S('path', { d, fill: 'none', style: st }, svg);
    const [x, y] = pts[pts.length - 1], [px, py] = pts[pts.length - 2];
    const ang = Math.atan2(y - py, x - px);
    const len = 6.5, wid = 4.2;
    const x1 = x - len * Math.cos(ang) - wid * Math.sin(ang);
    const y1 = y - len * Math.sin(ang) + wid * Math.cos(ang);
    const x2 = x - len * Math.cos(ang) + wid * Math.sin(ang);
    const y2 = y - len * Math.sin(ang) - wid * Math.cos(ang);
    const hc = headColor || (st.match(/stroke:([^;]+)/) || [])[1] || 'var(--muted)';
    S('path', { d: `M${x1.toFixed(1)},${y1.toFixed(1)} L${x},${y} L${x2.toFixed(1)},${y2.toFixed(1)}`, fill: 'none', style: `stroke:${hc};stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round` }, svg);
  }

  function fitText(el, maxW, minFs) {
    let fs = parseFloat(el.style.fontSize) || 11;
    const floor = minFs || 10;
    while (el.getComputedTextLength && el.getComputedTextLength() > maxW && fs > floor) {
      fs -= 0.5;
      el.style.fontSize = fs + 'px';
    }
  }

  function flow(sel, nodes, opts) {
    opts = opts || {};
    const svg = typeof sel === 'string' ? q(sel) : sel;
    if (!svg) return;
    clear(svg);
    const act = new Set(opts.active || []);
    const perRow = opts.perRow || 6, count = Math.min(perRow, nodes.length), gap = count > 5 ? 10 : 16, bw = Math.min(132, Math.floor((756 - (count - 1) * gap) / count)), bh = 64, top = 14, rowGap = 34, W = 760;
    const rows = Math.ceil(nodes.length / perRow);
    const H = top + rows * bh + (rows - 1) * rowGap + (opts.note ? 40 : 16);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const pos = nodes.map((n, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const inRow = Math.min(perRow, nodes.length - r * perRow);
      const total = inRow * bw + (inRow - 1) * gap;
      return { x: (W - total) / 2 + c * (bw + gap), y: top + r * (bh + rowGap), r };
    });
    nodes.forEach((n, i) => {
      if (i > 0) {
        const a = pos[i - 1], b = pos[i];
        if (a.r === b.r) arrow(svg, [[a.x + bw + 2, a.y + bh / 2], [b.x - 2, b.y + bh / 2]]);
        else {
          const my = a.y + bh + rowGap / 2;
          arrow(svg, [[a.x + bw / 2, a.y + bh + 2], [a.x + bw / 2, my], [b.x + bw / 2, my], [b.x + bw / 2, b.y - 2]]);
        }
      }
    });
    nodes.forEach((n, i) => {
      const k = KIND[n.k || 'plain'], p = pos[i], on = act.has(i);
      R(svg, p.x, p.y, bw, bh, `fill:${on ? 'var(--accent-soft)' : k.fill};stroke:${on ? 'var(--accent)' : k.stroke};stroke-width:${on ? 3 : 1.4}`, { rx: 9 });
      const t = T(svg, p.x + bw / 2, p.y + 27, n.t, { 'text-anchor': 'middle', style: `font-size:11px;font-weight:800;fill:${k.ink}` });
      const s = T(svg, p.x + bw / 2, p.y + 48, n.sub || '', { 'text-anchor': 'middle', style: `font-size:10px;font-weight:600;fill:${k.sub}` });
      fitText(t, bw - 8, 9.5);
      fitText(s, bw - 8, 9.5);
    });
    if (opts.note) {
      T(svg, W / 2, H - 14, opts.note, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--muted)' });
    }
  }

  /* ---------- mini-lab initializer ---------- */
  function initMinis(defs) {
    all('.mini[data-mini]').forEach(box => {
      const cfg = defs[box.dataset.mini];
      if (!cfg) return;
      const state = { ...cfg.def };
      function renderMini() {
        const res = cfg.render(state);
        box.querySelector('.mini-output').textContent = res.out;
        box.querySelector('.failure').textContent = res.note;
      }
      box.innerHTML =
        `<div class="lab-head"><span class="badge ${cfg.badge}">${cfg.badgeText}</span><b>${cfg.title}</b><button type="button" class="mini-rst">Reset</button></div>` +
        `<p class="predict">${cfg.predict}</p>` +
        `<div class="control-grid">${cfg.controls.map(c =>
          `<label>${c.label}<select data-k="${c.id}">${c.opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`
        ).join('')}</div>` +
        `<div class="mini-output" aria-live="polite"></div>` +
        `<div class="failure"></div>`;
      cfg.controls.forEach(c => {
        const sel = box.querySelector(`select[data-k="${c.id}"]`);
        sel.value = String(state[c.id]);
        sel.onchange = () => { state[c.id] = sel.value; renderMini(); };
      });
      box.querySelector('.mini-rst').onclick = () => {
        Object.assign(state, cfg.def);
        cfg.controls.forEach(c => { box.querySelector(`select[data-k="${c.id}"]`).value = String(state[c.id]); });
        renderMini();
      };
      renderMini();
    });
  }

  /* ---------- glossary registry (only registers terms present in current DOM) ---------- */
  const ALL_GLOSSARY = [
    ['ontology', 'ontology'],
    ['methodology catalog', 'methodology-catalog'],
    ['metric catalog', 'methodology-catalog'],
    ['semantic layer', 'semantic-layer'],
    ['text-to-sql', 'text-to-sql'],
    ['rag', 'rag'],
    ['progressive skill disclosure', 'progressive-disclosure'],
    ['progressive disclosure', 'progressive-disclosure'],
    ['skill registry', 'skill-registry'],
    ['entitlements', 'entitlement'],
    ['entitlement', 'entitlement'],
    ['chinese walls', 'chinese-wall'],
    ['information barriers', 'chinese-wall'],
    ['checkpointing', 'checkpoint']
  ];

  function initGlossary() {
    const active = ALL_GLOSSARY.filter(([, id]) => !!document.getElementById(`g-${id}`));
    SD.setGlossary(active);
  }

  window.__BQ = { q, all, num, pct, esc, metrics, tbl, kv, wire, arrow, fitText, flow, initMinis, initGlossary };
})();
