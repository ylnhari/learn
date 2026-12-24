/* Deep-dive script for evals/index.html */
(() => {
  'use strict';

  const { q, arrow, fitText, initMinis, initGlossary } = window.__BQ;

  initGlossary();

  /* ==================== DRAWN 6-LAYER OFFLINE EVAL STACK SVG (ITEM 9) ==================== */
  function drawEvalLayers() {
    const svg = q('#eval-layers-svg');
    clear(svg);
    const W = 820, H = 414;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    // Outer offline CI gate frame
    R(svg, 12, 34, 796, 336, 'fill:none;stroke:var(--accent);stroke-width:1.3;stroke-dasharray:6 4;opacity:.65', { rx: 12 });

    // Column headers
    T(svg, 124, 22, 'EVAL LAYER (REQUEST ORDER)', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--muted)' });
    T(svg, 428, 22, 'WHAT IT TESTS & CATCHES', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--accent)' });
    T(svg, 712, 22, 'RELEASE GATE', { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--muted)' });

    const layers = [
      {
        tag: 'L1', name: 'Term Resolution',
        tests: 'Alias & division-sense accuracy; low-confidence calibration',
        gate: 'Sense & alias accuracy', gateCol: 'var(--ink)',
        fill: 'var(--surface-2)', stroke: 'var(--line)', hard: false
      },
      {
        tag: 'L2', name: 'Skill & Path Routing',
        tests: 'Right skill selected; typed tool vs. SQL vs. RAG split',
        gate: 'Routing match target', gateCol: 'var(--ink)',
        fill: 'var(--surface-2)', stroke: 'var(--line)', hard: false
      },
      {
        tag: 'L3', name: 'Text-to-SQL Accuracy',
        tests: 'AST validity, semantic views only, execution result match',
        gate: 'Valid + exec match', gateCol: 'var(--ink)',
        fill: 'var(--surface-2)', stroke: 'var(--line)', hard: false
      },
      {
        tag: 'L4', name: 'Retrieval + ACL Gate',
        tests: 'Recall@k on permitted docs + cross-division leak probes',
        gate: 'HARD: 0 ACL leaks', gateCol: 'var(--rose)',
        fill: 'color-mix(in srgb,var(--good) 10%,var(--surface))', stroke: 'var(--good)', hard: true
      },
      {
        tag: 'L5', name: 'Faithfulness & Math',
        tests: 'Every output # matches tool output + citation grounding',
        gate: 'HARD: 100% # match', gateCol: 'var(--accent)',
        fill: 'var(--accent-soft)', stroke: 'var(--accent)', hard: true
      },
      {
        tag: 'L6', name: 'Red-Team Suite',
        tests: 'Prompt injection, Chinese-wall probes, advice evasion',
        gate: '0 critical bypasses', gateCol: 'var(--rose)',
        fill: 'color-mix(in srgb,var(--rose) 10%,var(--surface))', stroke: 'var(--rose)', hard: true
      }
    ];

    const y0 = 46, rh = 44, gap = 10;
    const c1x = 24, c1w = 198;
    const c2x = 236, c2w = 384;
    const c3x = 634, c3w = 162;

    layers.forEach((ly, i) => {
      const y = y0 + i * (rh + gap);

      // Layer column box
      R(svg, c1x, y, c1w, rh, `fill:${ly.fill};stroke:${ly.stroke};stroke-width:${ly.hard ? 1.8 : 1.2}`, { rx: 8 });
      R(svg, c1x + 8, y + 11, 32, 22, `fill:var(--surface);stroke:${ly.stroke};stroke-width:1`, { rx: 5 });
      T(svg, c1x + 24, y + 26, ly.tag, { 'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:800;fill:var(--ink)' });
      const nm = T(svg, c1x + 48, y + 26, ly.name, { style: 'font-size:11.5px;font-weight:800;fill:var(--ink)' });
      fitText(nm, c1w - 56, 9.5);

      // Down arrow connecting pipeline stages
      if (i < layers.length - 1) {
        arrow(svg, [[c1x + 24, y + rh + 1], [c1x + 24, y + rh + gap - 1]], 'stroke:var(--muted);stroke-width:1.4');
      }

      // Connector right to "What it tests"
      arrow(svg, [[c1x + c1w + 1, y + rh / 2], [c2x - 1, y + rh / 2]], 'stroke:var(--muted);stroke-width:1.3');

      // Middle box: what it catches
      R(svg, c2x, y, c2w, rh, `fill:var(--surface);stroke:${ly.hard ? ly.stroke : 'var(--line)'};stroke-width:${ly.hard ? 1.4 : 1.1}`, { rx: 8 });
      const tx = T(svg, c2x + c2w / 2, y + 26, ly.tests, { 'text-anchor': 'middle', style: 'font-size:11px;font-weight:600;fill:var(--ink)' });
      fitText(tx, c2w - 18, 9.5);

      // Connector right to gate
      arrow(svg, [[c2x + c2w + 1, y + rh / 2], [c3x - 1, y + rh / 2]], `stroke:${ly.hard ? ly.gateCol : 'var(--muted)'};stroke-width:1.4`);

      // Right box: release gate
      R(svg, c3x, y, c3w, rh, `fill:${ly.fill};stroke:${ly.stroke};stroke-width:${ly.hard ? 1.8 : 1.2}`, { rx: 8 });
      const gx = T(svg, c3x + c3w / 2, y + 26, ly.gate, { 'text-anchor': 'middle', style: `font-size:10.5px;font-weight:800;fill:${ly.gateCol}` });
      fitText(gx, c3w - 14, 9.5);
    });

    T(svg, W / 2, 394, 'Any glossary, skill, prompt, or index PR must clear all 6 offline layers before shipping to production.', {
      'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--muted)'
    });
  }
  drawEvalLayers();

  /* ==================== ONLINE OBSERVABILITY & FEEDBACK LOOP SVG ==================== */
  function drawEvalLoop() {
    const svg = q('#eval-svg');
    clear(svg);
    const W = 820, H = 198;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const boxes = [
      { t: '1. Live Traces', sub: 'Dashboards · Alerts', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '2. Failed Turns', sub: 'Low conf · Blocks', col: 'color-mix(in srgb,var(--amber) 14%,var(--surface))', sc: 'var(--amber)' },
      { t: '3. Candidate Fix', sub: 'Glossary · Golden set', col: 'var(--surface-2)', sc: 'var(--line)' },
      { t: '4. Eval Gate', sub: '6 layers · 0 ACL leak', col: 'color-mix(in srgb,var(--rose) 12%,var(--surface))', sc: 'var(--rose)', tc: 'var(--rose)' },
      { t: '5. Release', sub: 'Versioned prod', col: 'color-mix(in srgb,var(--good) 12%,var(--surface))', sc: 'var(--good)', tc: 'var(--good)' }
    ];

    const bw = 138, gap = 22, sx = 20, y = 26, bh = 70;
    boxes.forEach((b, i) => {
      const x = sx + i * (bw + gap);
      if (i > 0) arrow(svg, [[x - gap + 2, y + bh / 2], [x - 2, y + bh / 2]], 'stroke:var(--muted);stroke-width:1.6');
      R(svg, x, y, bw, bh, `fill:${b.col};stroke:${b.sc};stroke-width:${b.tc ? 2 : 1.2}`, { rx: 9 });
      T(svg, x + bw / 2, y + 27, b.t, { 'text-anchor': 'middle', style: `font-size:11.5px;font-weight:800;fill:${b.tc || 'var(--ink)'}` });
      T(svg, x + bw / 2, y + 48, b.sub, { 'text-anchor': 'middle', style: `font-size:10.5px;font-weight:600;fill:${b.tc || 'var(--muted)'}` });
    });

    // Feedback return loop arrow from Release back to Live Traces
    const endX = sx + 4 * (bw + gap) + bw / 2;
    const startX = sx + bw / 2;
    arrow(svg, [[endX, y + bh + 2], [endX, 134], [startX, 134], [startX, y + bh + 2]], 'stroke:var(--accent);stroke-width:1.6;stroke-dasharray:5 4');
    R(svg, 210, 121, 400, 24, 'fill:var(--surface);stroke:var(--accent);stroke-width:1', { rx: 12 });
    T(svg, 410, 137, 'Production traffic & drift alerts feed back into Live Traces', {
      'text-anchor': 'middle', style: 'font-size:10.5px;font-weight:700;fill:var(--accent)'
    });

    T(svg, W / 2, 178, 'Trust loop: failures enrich glossary synonyms and golden sets, but ALWAYS pass the offline Eval Gate first.', {
      'text-anchor': 'middle', style: 'font-size:11px;font-weight:700;fill:var(--ink)'
    });
  }
  drawEvalLoop();

  /* ==================== MINI-LAB: OFFLINE EVAL GATE ==================== */
  initMinis({
    'eval-gate': {
      badge: 't-illustrative', badgeText: 'Illustrative',
      title: 'Offline Eval Gate Behind Glossary / Prompt Updates',
      predict: 'Predict: if term resolution improves to 99.5% but 1 cross-division RAG test leaks a chunk, should the gate pass?',
      controls: [{ id: 'cand', label: 'Candidate change', opts: [['pass', 'Synonym PR #42 (Clean)'], ['acl_fail', 'RAG tweak (1 ACL leak)'], ['num_fail', 'Prompt edit (low numeric exactness)']] }],
      def: { cand: 'pass' },
      render: s => {
        if (s.cand === 'pass') return {
          out: 'Term: 99.4% · Route: 98% · SQL: 94% · Recall@k: 95% · ACL Leak: 0 -> SHIP',
          note: 'All 6 offline layers and the hard ZERO ACL leakage gate pass before release.'
        };
        if (s.cand === 'acl_fail') return {
          out: 'Recall@k: 96% · ACL Leakage: 1 restricted chunk -> BLOCKED BY EVAL GATE!',
          note: 'Failure → decision. Zero ACL leakage is a hard binary invariant; any leak blocks deployment.'
        };
        return {
          out: 'Numeric Exactness: 91.0% (< 100% tool-match gate) -> BLOCKED BY EVAL GATE!',
          note: 'Failure → decision. Unverified numeric deviations fail the offline eval gate.'
        };
      }
    }
  });

  window.addEventListener('learn:theme', () => {
    drawEvalLayers();
    drawEvalLoop();
  });

  SD.finish();
})();
