(function () {
  'use strict';

  const cssVar = (name, fb) => (getComputedStyle(document.documentElement).getPropertyValue(name) || fb).trim() || fb;
  const pal = () => ({
    bg: cssVar('--bg', '#f6f5f9'),
    surface: cssVar('--surface', '#ffffff'),
    surface2: cssVar('--surface-2', '#efedf5'),
    ink: cssVar('--ink', '#1c1a2b'),
    muted: cssVar('--muted', '#585470'),
    line: cssVar('--line', '#e2dfeb'),
    accent: cssVar('--accent', '#6a4fd0'),
    indigo: cssVar('--sim-indigo', '#6a4fd0'),
    ok: cssVar('--sim-ok', '#0b6b52'),
    warn: cssVar('--sim-warn', '#9a4204'),
    bad: cssVar('--sim-bad', '#be123c'),
    cyan: cssVar('--sim-cyan', '#0369a1'),
    teal: cssVar('--sim-teal', '#0f766e'),
    idle: cssVar('--sim-idle', '#d9d6e3')
  });

  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  /* ==================== CH1: 6 CONTEXT TYPES ANATOMY ==================== */
  (function initCh1() {
    const svg = document.getElementById('ch1-svg');
    const titleEl = document.getElementById('ch1-slot-title');
    const chipEl = document.getElementById('ch1-slot-chip');
    const descEl = document.getElementById('ch1-slot-desc');
    const kvEl = document.getElementById('ch1-slot-kv');
    const jsonEl = document.getElementById('ch1-slot-json');
    const resetBtn = document.getElementById('ch1-reset');

    const SLOTS = [
      {
        id: 'system',
        num: '1',
        name: 'Static / System & Tool Schemas',
        sub: 'Pinned at byte 0 · Cacheable prefix',
        badge: 'PINNED',
        chipCls: 'st-KEEP',
        colorKey: 'indigo',
        cacheable: 'High (Prefix)',
        growth: 'Constant',
        evict: 'Never evict',
        desc: 'System instructions, safety invariants, and canonical JSON tool schemas. Must stay identical at the front of the prompt so KV prefix caching hits across every turn.',
        payload: {
          slot: 'system_and_tools',
          tokens: 2400,
          cache_control: 'ephemeral_prefix',
          eviction_priority: 'never',
          rule: 'Sort tools canonically; keep dynamic timestamps out of this block.'
        }
      },
      {
        id: 'memory',
        num: '2',
        name: 'Long-Term User Memory',
        sub: 'Durable preferences & workspace facts',
        badge: 'JIT / CAP',
        chipCls: 'st-KEEP',
        colorKey: 'ok',
        cacheable: 'Session-stable',
        growth: 'Slow',
        evict: 'Prune stale / unused',
        desc: 'Cross-session facts such as user preferences, environment targets, and resolved architectural rules. Retrieve selectively JIT or keep within a tight token cap.',
        payload: {
          slot: 'long_term_memory',
          tokens: 1200,
          retrieval: 'jit_top_k',
          items: [
            'deploy_region = eu-west-2 only',
            'python = 3.12 + uv',
            'do_not_restart = auth-db'
          ]
        }
      },
      {
        id: 'docs',
        num: '3',
        name: 'Retrieved Docs (RAG)',
        sub: 'Runbooks, codebase excerpts, API specs',
        badge: 'CAP + RERANK',
        chipCls: 'st-COMPACT',
        colorKey: 'cyan',
        cacheable: 'Per-query',
        growth: 'Bursting',
        evict: 'Drop low-score chunks',
        desc: 'External documents fetched via hybrid or vector retrieval. Uncapped top-k injection quickly floods the middle of the context window and induces context rot.',
        payload: {
          slot: 'retrieved_docs',
          tokens: 5600,
          top_k: 4,
          policy: 'rerank + hard_cap(6000 tok)',
          handles: ['runbook://db-pool.md#L18-L62', 'src/worker/pool.py#L30-L88']
        }
      },
      {
        id: 'session',
        num: '4',
        name: 'Session / Conversation History',
        sub: 'Multi-turn user & assistant dialogue',
        badge: 'COMPACT',
        chipCls: 'st-COMPACT',
        colorKey: 'indigo',
        cacheable: 'Append-only prefix',
        growth: 'Linear / Turn',
        evict: 'Window or Compact',
        desc: 'Running dialogue turns. Grows every turn and causes O(T^2) cumulative input billing unless older turns are windowed or compacted into structured summaries.',
        payload: {
          slot: 'session_history',
          tokens: 7200,
          turns: 10,
          policy: 'compact_every(5 turns) + pin_constraints'
        }
      },
      {
        id: 'tools',
        num: '5',
        name: 'Tool Results',
        sub: 'Logs, file reads, grep dumps, JSON outputs',
        badge: 'OFFLOAD',
        chipCls: 'st-OFFLOAD',
        colorKey: 'warn',
        cacheable: 'Low (Volatile)',
        growth: 'Spikes',
        evict: 'Clear / Offload handle',
        desc: 'Raw outputs returned by tool calls. The #1 cause of sudden context blowups: offload bulky outputs to file handles and clear stale raw payloads after synthesis.',
        payload: {
          slot: 'tool_results',
          raw_tokens: 14200,
          in_prompt_tokens: 140,
          handle: 'artifact://logs/run_408_errors.json',
          preview: '184 TimeoutError rows; top frame config/pool.yaml:42'
        }
      },
      {
        id: 'scratchpad',
        num: '6',
        name: 'Scratchpad / Working Memory',
        sub: 'Active plan, checklist & output reserve',
        badge: 'ACTIVE RAM',
        chipCls: 'st-KEEP',
        colorKey: 'teal',
        cacheable: 'Volatile (End)',
        growth: 'Bounded',
        evict: 'Reset per task',
        desc: 'Current sub-goal, verification checklist, and structured hypothesis placed near the end of the prompt (recency zone), alongside reserved headroom for output tokens.',
        payload: {
          slot: 'working_scratchpad',
          tokens: 1600,
          position: 'end_of_prompt',
          checklist: ['verified commit a8f3c19', 'pending patch review']
        }
      }
    ];

    let selected = 'tools';

    function draw() {
      const p = pal();
      let out = '';
      SLOTS.forEach((s, i) => {
        const y = 8 + i * 64;
        const active = s.id === selected;
        const c = p[s.colorKey] || p.indigo;
        out += '<g class="focus-node" tabindex="0" role="button" data-slot="' + s.id + '" aria-pressed="' + active + '" aria-label="' + s.num + '. ' + s.name + '">' +
          '<rect x="10" y="' + y + '" width="400" height="54" rx="9" fill="' + (active ? p.surface : p.surface2) + '" stroke="' + (active ? c : p.line) + '" stroke-width="' + (active ? 2.5 : 1.3) + '"/>' +
          '<rect x="10" y="' + y + '" width="7" height="54" rx="3.5" fill="' + c + '"/>' +
          '<text x="26" y="' + (y + 21) + '" font-size="12.5" font-weight="700" fill="' + p.ink + '">' + s.num + ' · ' + s.name + '</text>' +
          '<text x="26" y="' + (y + 43) + '" font-size="11.5" fill="' + p.muted + '">' + s.sub + '</text>' +
          '<text x="398" y="' + (y + 21) + '" text-anchor="end" font-size="11" font-weight="700" fill="' + c + '">' + s.badge + '</text>' +
        '</g>';
      });
      svg.innerHTML = out;
      svg.querySelectorAll('[data-slot]').forEach(el => {
        const pick = () => { selected = el.dataset.slot; draw(); updatePane(); };
        el.addEventListener('click', pick);
        el.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
        });
      });
    }

    function updatePane() {
      const s = SLOTS.find(x => x.id === selected) || SLOTS[4];
      titleEl.textContent = s.num + ' · ' + s.name;
      chipEl.textContent = s.badge;
      chipEl.className = 'st-chip ' + s.chipCls;
      descEl.textContent = s.desc;
      kvEl.innerHTML =
        '<div class="stat"><b>' + s.cacheable + '</b><span>Cacheability</span></div>' +
        '<div class="stat"><b>' + s.growth + '</b><span>Growth Pattern</span></div>' +
        '<div class="stat indigo"><b>' + s.evict + '</b><span>Overflow Policy</span></div>';
      jsonEl.textContent = JSON.stringify(s.payload, null, 2);
    }

    resetBtn.addEventListener('click', () => { selected = 'tools'; draw(); updatePane(); });
    window.addEventListener('learn:theme', draw);
    draw();
    updatePane();
  })();

  /* ==================== CH2: INTERACTIVE (A) TOKEN BUDGET VISUALIZER ==================== */
  (function initSim1() {
    const wEl = document.getElementById('sim1-w');
    const wLbl = document.getElementById('sim1-w-lbl');
    const routEl = document.getElementById('sim1-rout');
    const routLbl = document.getElementById('sim1-rout-lbl');
    const techEl = document.getElementById('sim1-tech');
    const techLbl = document.getElementById('sim1-tech-lbl');
    const sliders = [0, 1, 2, 3, 4, 5].map(i => ({
      el: document.getElementById('sim1-s' + i),
      lbl: document.getElementById('sim1-s' + i + '-lbl')
    }));
    const presets = document.querySelectorAll('#sim1-presets .chip');
    const resetBtn = document.getElementById('sim1-reset');
    const svg = document.getElementById('sim1-svg');
    const slotsEl = document.getElementById('sim1-slots');
    const statsEl = document.getElementById('sim1-stats');
    const formulaEl = document.getElementById('sim1-formula');

    const SLOT_META = [
      { key: 'system', name: 'System & Tools', capFrac: 0.16, colorKey: 'indigo' },
      { key: 'memory', name: 'Long-Term Memory', capFrac: 0.10, colorKey: 'ok' },
      { key: 'docs', name: 'Retrieved Docs', capFrac: 0.24, colorKey: 'cyan' },
      { key: 'session', name: 'Session History', capFrac: 0.28, colorKey: 'indigo' },
      { key: 'tools', name: 'Tool Results', capFrac: 0.14, colorKey: 'warn' },
      { key: 'scratchpad', name: 'Scratchpad', capFrac: 0.08, colorKey: 'teal' }
    ];

    const PRESETS = {
      balanced: { w: '32000', rout: '4000', tech: 'perslot', vals: [2400, 1200, 5600, 7200, 3600, 1600] },
      tool_dump: { w: '32000', rout: '4000', tech: 'offload', vals: [2400, 1200, 4800, 12000, 19200, 1600] },
      rag_flood: { w: '32000', rout: '4000', tech: 'perslot', vals: [2400, 2400, 18400, 8800, 5600, 1600] },
      long_chat: { w: '32000', rout: '4000', tech: 'compaction', vals: [2400, 1600, 4000, 22400, 7200, 1600] }
    };

    const TECH_NAMES = {
      none: 'None (Raw Unmanaged)',
      truncate: 'Hard Truncation (Head/Tail Cut)',
      sliding: 'Rolling / Sliding Window',
      compaction: 'Compaction / Summarisation',
      offload: 'Tool-Result Offloading (Handles)',
      perslot: 'Per-Slot Caps + Offload'
    };

    function computeSlots(rawVals, Bin, tech) {
      const results = rawVals.map((raw, idx) => ({
        name: SLOT_META[idx].name,
        colorKey: SLOT_META[idx].colorKey,
        raw,
        kept: raw,
        saved: 0,
        action: 'KEEP',
        chip: 'st-KEEP',
        note: 'Fits cleanly inside budget.'
      }));

      const rawSum = rawVals.reduce((a, b) => a + b, 0);

      if (tech === 'none') {
        if (rawSum > Bin) {
          results[5].note = 'Overflow! Request rejected (400 context_length_exceeded) or output reserve crushed.';
        }
        return { results, overflow: Math.max(0, rawSum - Bin), lossyRisk: rawSum > Bin ? 'CRITICAL' : 'Low' };
      }

      if (tech === 'truncate') {
        if (rawSum > Bin) {
          let rem = rawSum - Bin;
          // Blind tail/middle cut starting from tools & docs & session
          for (const idx of [4, 3, 2, 1]) {
            if (rem <= 0) break;
            const cut = Math.min(results[idx].kept, rem);
            results[idx].kept -= cut;
            results[idx].saved += cut;
            rem -= cut;
            if (cut > 0) {
              results[idx].action = 'TRUNCATED';
              results[idx].chip = 'st-EVICT';
              results[idx].note = 'Blindly sliced ' + fmt(cut) + ' tok; mid-JSON or constraints may break.';
            }
          }
        }
        return { results, overflow: 0, lossyRisk: rawSum > Bin ? 'High (Silent Cuts)' : 'Low' };
      }

      if (tech === 'sliding') {
        const recentFloor = 2400;
        if (rawSum > Bin) {
          let excess = rawSum - Bin;
          const evictSession = Math.min(Math.max(0, results[3].kept - recentFloor), excess);
          if (evictSession > 0) {
            results[3].kept -= evictSession;
            results[3].saved += evictSession;
            excess -= evictSession;
            results[3].action = 'EVICT FIFO';
            results[3].chip = 'st-EVICT';
            results[3].note = 'Oldest turns dropped FIFO; keeps latest ~' + fmt(results[3].kept) + ' tok.';
          }
          if (excess > 0) {
            const evictTools = Math.min(Math.max(0, results[4].kept - 800), excess);
            results[4].kept -= evictTools;
            results[4].saved += evictTools;
            excess -= evictTools;
            if (evictTools > 0) {
              results[4].action = 'EVICT OLD';
              results[4].chip = 'st-EVICT';
              results[4].note = 'Old tool outputs dropped alongside old turns.';
            }
          }
        }
        return { results, overflow: Math.max(0, results.reduce((s, r) => s + r.kept, 0) - Bin), lossyRisk: results[3].saved > 0 ? 'Medium (Early Turns Lost)' : 'Low' };
      }

      if (tech === 'compaction') {
        if (results[3].raw > 3600) {
          const target = Math.max(1800, Math.round(results[3].raw * 0.25));
          results[3].saved = results[3].raw - target;
          results[3].kept = target;
          results[3].action = 'COMPACTED';
          results[3].chip = 'st-COMPACT';
          results[3].note = 'Older turns summarized (~4:1 lossy compression); exact IDs risk drift.';
        }
        if (results[4].raw > 2000) {
          const targetT = Math.max(800, Math.round(results[4].raw * 0.30));
          results[4].saved = results[4].raw - targetT;
          results[4].kept = targetT;
          results[4].action = 'CLEARED/SUM';
          results[4].chip = 'st-COMPACT';
          results[4].note = 'Old tool outputs replaced with compact findings.';
        }
        const curSum = results.reduce((s, r) => s + r.kept, 0);
        return { results, overflow: Math.max(0, curSum - Bin), lossyRisk: (results[3].saved > 0 || results[4].saved > 0) ? 'Moderate (Lossy Summary)' : 'Low' };
      }

      if (tech === 'offload') {
        if (results[4].raw > 1200) {
          const handleTok = 320;
          results[4].saved = results[4].raw - handleTok;
          results[4].kept = handleTok;
          results[4].action = 'OFFLOADED';
          results[4].chip = 'st-OFFLOAD';
          results[4].note = 'Bulk written to handle://artifacts/tool_out.json; 320-tok pointer kept.';
        }
        if (results[2].raw > 8000) {
          const docHandle = 4800;
          results[2].saved = results[2].raw - docHandle;
          results[2].kept = docHandle;
          results[2].action = 'INDEXED JIT';
          results[2].chip = 'st-OFFLOAD';
          results[2].note = 'Excess docs kept as file/chunk handles until requested.';
        }
        const curSum = results.reduce((s, r) => s + r.kept, 0);
        return { results, overflow: Math.max(0, curSum - Bin), lossyRisk: 'Low (Handles Reversible)' };
      }

      // perslot: Per-Slot Caps + Offload
      SLOT_META.forEach((m, idx) => {
        const cap = Math.round(Bin * m.capFrac);
        if (idx === 0) {
          if (results[0].raw > cap) {
            results[0].action = 'OVER CAP';
            results[0].chip = 'st-WARN';
            results[0].note = 'System exceeds ' + fmt(cap) + ' tok cap; trim unused tool schemas.';
          }
          return;
        }
        if (results[idx].raw > cap) {
          results[idx].kept = cap;
          results[idx].saved = results[idx].raw - cap;
          results[idx].action = idx === 4 ? 'OFFLOAD CAP' : (idx === 3 ? 'COMPACT CAP' : 'SLOT CAP');
          results[idx].chip = idx === 4 ? 'st-OFFLOAD' : 'st-COMPACT';
          results[idx].note = 'Capped at ' + fmt(cap) + ' tok (' + Math.round(m.capFrac * 100) + '% of B_in); surplus ' + (idx === 4 ? 'offloaded to handle.' : 'pruned/compacted.');
        }
      });
      const curSum = results.reduce((s, r) => s + r.kept, 0);
      return { results, overflow: Math.max(0, curSum - Bin), lossyRisk: 'Low (Protected Slots)' };
    }

    function render() {
      const W = Number(wEl.value);
      const Rout = Number(routEl.value);
      const Bin = Math.max(2000, W - Rout);
      const tech = techEl.value;

      wLbl.textContent = fmt(W) + ' tok';
      routLbl.textContent = fmt(Rout) + ' tok';
      techLbl.textContent = TECH_NAMES[tech];

      const rawVals = sliders.map((s, idx) => {
        const v = Number(s.el.value);
        s.lbl.textContent = fmt(v) + ' tok';
        return v;
      });
      const rawSum = rawVals.reduce((a, b) => a + b, 0);
      const out = computeSlots(rawVals, Bin, tech);
      const effSum = out.results.reduce((s, r) => s + r.kept, 0);
      const savedSum = out.results.reduce((s, r) => s + r.saved, 0);
      const utilPct = (effSum / Bin) * 100;
      const rotZone = utilPct > 85 ? 'HIGH (Middle Rot Zone)' : (utilPct > 65 ? 'Moderate' : 'Clean');

      presets.forEach(b => {
        const pr = PRESETS[b.dataset.p];
        const match = pr && pr.w === wEl.value && pr.rout === routEl.value && pr.tech === tech &&
          pr.vals.every((v, i) => v === rawVals[i]);
        b.setAttribute('aria-pressed', String(!!match));
      });

      // Draw SVG stacked bars
      const p = pal();
      const barX = 14, barW = 492;
      const maxScale = Math.max(W, rawSum + Rout);
      const scale = (tok) => (tok / maxScale) * barW;

      let svgOut = '';
      svgOut += '<text x="14" y="20" font-size="13.5" font-weight="700" fill="' + p.ink + '">1 · Raw Demand: ' + fmt(rawSum) + ' tok + R_out ' + fmt(Rout) + ' tok</text>';
      let cx = barX;
      out.results.forEach(r => {
        const w = Math.max(0, scale(r.raw));
        if (w > 0.5) {
          const c = p[r.colorKey] || p.indigo;
          svgOut += '<rect x="' + cx.toFixed(1) + '" y="30" width="' + w.toFixed(1) + '" height="34" fill="' + c + '" fill-opacity="0.24" stroke="' + c + '" stroke-width="1.2"/>';
          cx += w;
        }
      });
      const rw = scale(Rout);
      svgOut += '<rect x="' + cx.toFixed(1) + '" y="30" width="' + rw.toFixed(1) + '" height="34" fill="' + p.idle + '" fill-opacity="0.45" stroke="' + p.muted + '" stroke-dasharray="3,2"/>';

      // Window limit marker line
      const limX = barX + scale(W);
      svgOut += '<line x1="' + limX.toFixed(1) + '" y1="26" x2="' + limX.toFixed(1) + '" y2="68" stroke="' + p.bad + '" stroke-width="2" stroke-dasharray="4,3"/>';
      svgOut += '<line x1="' + limX.toFixed(1) + '" y1="100" x2="' + limX.toFixed(1) + '" y2="150" stroke="' + p.bad + '" stroke-width="2" stroke-dasharray="4,3"/>';
      svgOut += '<text x="' + Math.min(498, limX).toFixed(1) + '" y="164" text-anchor="' + (limX > 420 ? 'end' : 'middle') + '" font-size="13" font-weight="700" fill="' + p.bad + '">Window W = ' + fmt(W) + '</text>';

      // Bar 2: After management
      svgOut += '<text x="14" y="94" font-size="13.5" font-weight="700" fill="' + (out.overflow > 0 ? p.bad : p.ok) + '">2 · After ' + TECH_NAMES[tech].split(' (')[0] + ': ' + fmt(effSum) + ' / ' + fmt(Bin) + '</text>';
      let cx2 = barX;
      out.results.forEach(r => {
        const w = Math.max(0, scale(r.kept));
        if (w > 0.5) {
          const c = p[r.colorKey] || p.indigo;
          svgOut += '<rect x="' + cx2.toFixed(1) + '" y="104" width="' + w.toFixed(1) + '" height="34" fill="' + c + '" fill-opacity="0.42" stroke="' + c + '" stroke-width="1.4"/>';
          cx2 += w;
        }
      });
      svgOut += '<rect x="' + cx2.toFixed(1) + '" y="104" width="' + rw.toFixed(1) + '" height="34" fill="' + p.idle + '" fill-opacity="0.45" stroke="' + p.muted + '" stroke-dasharray="3,2"/>';

      svgOut += '<text x="14" y="192" font-size="13" fill="' + p.ink + '">Saved/Offloaded: ' + fmt(savedSum) + ' tok</text>';
      svgOut += '<text x="270" y="192" font-size="13" fill="' + (out.overflow > 0 ? p.bad : p.ok) + '">Overflow: ' + (out.overflow > 0 ? fmt(out.overflow) + ' tok!' : '0 tok (Fits)') + '</text>';
      svg.innerHTML = svgOut;

      slotsEl.innerHTML = out.results.map(r =>
        '<div class="slot-card">' +
          '<div class="slot-card-head"><span class="slot-card-name">' + r.name + '</span><span class="st-chip ' + r.chip + '">' + r.action + '</span></div>' +
          '<div class="slot-card-nums">' + fmt(r.raw) + ' → <strong>' + fmt(r.kept) + ' tok</strong>' + (r.saved > 0 ? ' (−' + fmt(r.saved) + ')' : '') + '</div>' +
          '<div style="color:var(--muted);margin-top:3px;font-size:12px;line-height:1.35">' + r.note + '</div>' +
        '</div>'
      ).join('');

      statsEl.innerHTML =
        '<div class="stat ' + (out.overflow > 0 ? 'bad' : 'ok') + '"><b>' + fmt(effSum) + ' / ' + fmt(Bin) + '</b><span>Effective Input vs B_in</span></div>' +
        '<div class="stat indigo"><b>' + fmt(savedSum) + ' tok</b><span>Trimmed / Offloaded / Compacted</span></div>' +
        '<div class="stat ' + (utilPct > 85 ? 'warn' : 'ok') + '"><b>' + utilPct.toFixed(1) + '%</b><span>B_in Utilization (' + rotZone + ')</span></div>' +
        '<div class="stat ' + (out.lossyRisk.startsWith('Low') ? 'ok' : 'warn') + '"><b>' + out.lossyRisk + '</b><span>Information Loss Risk</span></div>';

      formulaEl.innerHTML =
        '<b>B<sub>in</sub> = W − R<sub>out</sub></b> = ' + fmt(W) + ' − ' + fmt(Rout) + ' = <b>' + fmt(Bin) + ' tok</b> · ' +
        'Raw Σs<sub>i</sub> = ' + fmt(rawSum) + ' tok · Active Σkept<sub>i</sub> = <b>' + fmt(effSum) + ' tok</b>' +
        (out.overflow > 0 ? ' · <span style="color:var(--sim-bad)">Overflow = ' + fmt(out.overflow) + ' tok</span>' : ' · <span style="color:var(--sim-ok)">Output Reserve Intact</span>');
    }

    presets.forEach(b => b.addEventListener('click', () => {
      const pr = PRESETS[b.dataset.p];
      if (!pr) return;
      wEl.value = pr.w;
      routEl.value = pr.rout;
      techEl.value = pr.tech;
      pr.vals.forEach((v, i) => { sliders[i].el.value = String(v); });
      render();
    }));

    [wEl, routEl, techEl].concat(sliders.map(s => s.el)).forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    resetBtn.addEventListener('click', () => {
      const pr = PRESETS.balanced;
      wEl.value = pr.w;
      routEl.value = pr.rout;
      techEl.value = pr.tech;
      pr.vals.forEach((v, i) => { sliders[i].el.value = String(v); });
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH3: CONTEXT ROT & LOST IN THE MIDDLE ==================== */
  (function initCh3() {
    const posStart = document.getElementById('ch3-pos-start');
    const posMid = document.getElementById('ch3-pos-mid');
    const posEnd = document.getElementById('ch3-pos-end');
    const noiseEl = document.getElementById('ch3-noise');
    const noiseLbl = document.getElementById('ch3-noise-lbl');
    const resetBtn = document.getElementById('ch3-reset');
    const svg = document.getElementById('ch3-svg');
    const statsEl = document.getElementById('ch3-stats');

    const NOISE_MODES = [
      { label: 'Clean Focused Context (6k tok)', dip: 10, base: 96 },
      { label: 'Moderate Retrieval Noise (28k tok)', dip: 24, base: 92 },
      { label: 'Heavy Raw Logs (68k tok)', dip: 42, base: 86 }
    ];

    let pos = 'mid';

    function recallAt(u, mode) {
      // U-shaped illustrative curve: high at u=0 and u=1, lowest around u=0.52
      const bowl = Math.sin(Math.PI * Math.pow(u, 0.95));
      const recencyBonus = u > 0.7 ? 2 * (u - 0.7) / 0.3 : 0;
      return Math.max(25, Math.min(99, mode.base - mode.dip * bowl + recencyBonus));
    }

    function render() {
      posStart.setAttribute('aria-pressed', String(pos === 'start'));
      posMid.setAttribute('aria-pressed', String(pos === 'mid'));
      posEnd.setAttribute('aria-pressed', String(pos === 'end'));

      const nIdx = Number(noiseEl.value);
      const mode = NOISE_MODES[nIdx] || NOISE_MODES[2];
      noiseLbl.textContent = mode.label;

      const targetU = pos === 'start' ? 0.06 : (pos === 'mid' ? 0.50 : 0.94);
      const targetVal = recallAt(targetU, mode);

      const p = pal();
      const padL = 56, padR = 18, padT = 40, padB = 42;
      const W = 520 - padL - padR;
      const H = 226 - padT - padB;
      let out = '';

      out += '<text x="14" y="22" font-size="13.5" font-weight="700" fill="' + (targetVal < 65 ? p.bad : (targetVal < 82 ? p.warn : p.ok)) + '">Illustrative Recall at Target Position: ~' + targetVal.toFixed(0) + '%</text>';

      [25, 50, 75, 100].forEach(pct => {
        const y = padT + H * (1 - (pct - 20) / 80);
        out += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (padL + W) + '" y2="' + y.toFixed(1) + '" stroke="' + p.line + '" stroke-dasharray="3,3"/>';
        out += '<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="13" fill="' + p.muted + '">' + pct + '%</text>';
      });

      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        const val = recallAt(u, mode);
        const x = padL + u * W;
        const y = padT + H * (1 - (val - 20) / 80);
        pts.push(x.toFixed(1) + ',' + y.toFixed(1));
      }
      out += '<polyline fill="none" stroke="' + p.indigo + '" stroke-width="3" points="' + pts.join(' ') + '"/>';

      const tx = padL + targetU * W;
      const ty = padT + H * (1 - (targetVal - 20) / 80);
      const tc = targetVal < 65 ? p.bad : (targetVal < 82 ? p.warn : p.ok);
      out += '<line x1="' + tx.toFixed(1) + '" y1="' + padT + '" x2="' + tx.toFixed(1) + '" y2="' + (padT + H) + '" stroke="' + tc + '" stroke-width="1.5" stroke-dasharray="4,3"/>';
      out += '<circle cx="' + tx.toFixed(1) + '" cy="' + ty.toFixed(1) + '" r="6.5" fill="' + tc + '" stroke="' + p.surface + '" stroke-width="2"/>';

      out += '<text x="' + padL + '" y="' + (padT + H + 26) + '" text-anchor="start" font-size="13" fill="' + p.muted + '">Start (Prefix)</text>';
      out += '<text x="' + (padL + W / 2) + '" y="' + (padT + H + 26) + '" text-anchor="middle" font-size="13" fill="' + p.muted + '">Middle (Buried)</text>';
      out += '<text x="' + (padL + W) + '" y="' + (padT + H + 26) + '" text-anchor="end" font-size="13" fill="' + p.muted + '">End (Recency)</text>';
      svg.innerHTML = out;

      const zoneName = pos === 'start' ? 'Primacy (Prefix)' : (pos === 'mid' ? 'Middle Valley' : 'Recency (Tail)');
      statsEl.innerHTML =
        '<div class="stat"><b>' + zoneName + '</b><span>Target Fact Placement</span></div>' +
        '<div class="stat ' + (targetVal < 65 ? 'bad' : (targetVal < 82 ? 'warn' : 'ok')) + '"><b>~' + targetVal.toFixed(0) + '% (Illustrative)</b><span>Relative Recall Strength</span></div>' +
        '<div class="stat indigo"><b>' + (pos === 'mid' ? 'Pin to Prefix or Restate at Tail' : 'High Attention Zone') + '</b><span>Placement Guidance</span></div>';
    }

    posStart.addEventListener('click', () => { pos = 'start'; render(); });
    posMid.addEventListener('click', () => { pos = 'mid'; render(); });
    posEnd.addEventListener('click', () => { pos = 'end'; render(); });
    noiseEl.addEventListener('input', render);
    resetBtn.addEventListener('click', () => { pos = 'mid'; noiseEl.value = '2'; render(); });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH4: TECHNIQUES MATRIX ==================== */
  (function initCh4() {
    const chips = document.querySelectorAll('#ch4-chips .chip');
    const resetBtn = document.getElementById('ch4-reset');
    const sumEl = document.getElementById('ch4-summary');
    const beforeBadge = document.getElementById('ch4-before-badge');
    const afterBadge = document.getElementById('ch4-after-badge');
    const beforeEl = document.getElementById('ch4-before');
    const afterEl = document.getElementById('ch4-after');
    const statsEl = document.getElementById('ch4-stats');
    const riskEl = document.getElementById('ch4-risk');

    const TECHS = {
      sliding: {
        title: 'Rolling / Sliding Window',
        desc: 'Retain the static system prefix plus only the last K turns (or token budget). Zero extra LLM calls, predictable latency, and safe tail size.',
        controls: 'Lossless within recent K turns · Evicts older turns FIFO',
        badge: ['EVICT OLDEST', 'st-EVICT'],
        before: 'System (2.4k)\nTurn 1: Deploy only to eu-west-2\nTurn 2..7: 14,500 tok intermediate search\nTurn 8: Latest test failure output',
        after: 'System (2.4k)\n[Evicted Turns 1..5]\nTurn 6..8: Last 3 turns (4,100 tok)',
        stats: [['0 LLM calls', 'Overhead'], ['High (Early turns)', 'Loss Risk'], ['Breaks prefix after shift', 'Cache Impact']],
        riskTitle: 'Failure Mode · Silent Goal & Constraint Amnesia',
        riskBody: 'Once Turn 1 falls out of the window, the agent silently violates early constraints ("eu-west-2 only") unless pinned outside the sliding slice.',
        decision: 'Pin system rules and critical invariants above the sliding boundary.'
      },
      truncation: {
        title: 'Hard Truncation (Head / Tail Cut)',
        desc: 'Slice strings or message arrays when serialized tokens cross a hard byte/token limit.',
        controls: 'Fastest emergency fuse · Can corrupt JSON, code fences, or instructions',
        badge: ['HARD CUT', 'st-EVICT'],
        before: '{\n  "tool": "query_logs",\n  "rows": [ ... 18,400 tokens ... ],\n  "critical_footer": "root cause: pool.yaml:42"\n}',
        after: '{\n  "tool": "query_logs",\n  "rows": [ ... cut at 4,000 tok ... // TRUNCATED',
        stats: [['0 LLM calls', 'Overhead'], ['Severe (Mid/End cut)', 'Loss Risk'], ['Syntax breaks', 'Failure Mode']],
        riskTitle: 'Failure Mode · Broken Schemas & Lost Conclusions',
        riskBody: 'Tail truncation drops closing braces and final error summaries; head truncation slices off instructions.',
        decision: 'Never use raw string truncation as primary memory management; reserve only as a last-resort circuit breaker.'
      },
      compaction: {
        title: 'Compaction / Summarisation (Anthropic & OpenAI)',
        desc: 'Distill older history into a dense summary (Anthropic compaction) or an opaque encrypted compaction item (OpenAI server-side compaction via context_management and compact_threshold, or standalone compaction).',
        controls: 'Preserves narrative continuity · Lossy on exact IDs & negative rules',
        badge: ['LOSSY SUMMARY', 'st-COMPACT'],
        before: 'Turn 2: commit a8f3c19 touched batch.py\nTurn 4: retry=3, timeout=1500ms\nTurn 6: Do NOT restart auth-db\n(Total: 19,400 tok)',
        after: '[Compacted Summary · 1,100 tok]\n"Investigated batch.py commit; configured retries; avoid restarting auth-db."\n(Notice: exact hash a8f3c19 & 1500ms dropped!)',
        stats: [['~4x–8x (illustrative)', 'Space Gain'], ['Moderate (IDs drift)', 'Loss Risk'], ['Re-anchors prefix', 'Cache Impact']],
        riskTitle: 'Failure Mode · Detail Drift Across Repeated Compactions',
        riskBody: 'Summarizing a summary gradually erases commit hashes, line numbers, and numeric thresholds.',
        decision: 'Pass an explicit schema of "must-preserve exact fields" or offload exact facts to structured external notes.'
      },
      offload: {
        title: 'Tool-Result Trimming & Offloading to Handles',
        desc: 'Anthropic highlights tool-result clearing as one of the lightest, safest compaction steps: store raw tool dumps in artifact files and keep a compact handle + summary in context.',
        controls: 'Reversible (agent can re-open handle) · Cuts bulk without losing facts',
        badge: ['HANDLE POINTER', 'st-OFFLOAD'],
        before: 'read_file("logs/run_408.json") -> 14,200 tokens of stack frames and timestamps inside messages[]',
        after: '{\n  "handle": "artifact://logs/run_408.json",\n  "lines": 920,\n  "summary": "184x TimeoutError; top frame config/pool.yaml:42"\n}  // 64 tokens',
        stats: [['95%+ logs (illustrative)', 'Token Savings'], ['Low (Re-readable)', 'Loss Risk'], ['High (Prefix stays clean)', 'Cache Impact']],
        riskTitle: 'Failure Mode · Unbounded Raw Payloads Polluting Every Later Turn',
        riskBody: 'Leaving one 14k-token tool output in messages[] forces every subsequent turn to re-pay and re-attend over dead log lines.',
        decision: 'Cap inline tool responses (e.g., <= 1k tok) and write full outputs to addressable handles.'
      },
      jit: {
        title: 'Just-In-Time (JIT) Loading / Progressive Disclosure',
        desc: 'Keep lightweight metadata, file paths, or table schemas in context; fetch full file slices or memory entries only at the exact turn they are needed.',
        controls: 'Minimal upfront tokens · High precision when paired with search tools',
        badge: ['PROGRESSIVE JIT', 'st-OFFLOAD'],
        before: 'Eagerly preload all 12 repo config files + 4 runbooks (24,800 tok) before user asks a specific question.',
        after: 'Preload 180-tok file index.\nStep 3: open_slice("config/pool.yaml", lines=[35, 65]) -> 210 tok on demand.',
        stats: [['Minimal bloat', 'Token Profile'], ['Low (On-demand)', 'Loss Risk'], ['+1 tool hop', 'Latency Trade-off']],
        riskTitle: 'Failure Mode · Blind Exploration Without an Index',
        riskBody: 'Pure JIT fails if the agent lacks lightweight directory/symbol indexes and wastes turns guessing paths.',
        decision: 'Provide a compact structural index upfront, then load full chunks progressively.'
      },
      isolation: {
        title: 'Sub-Agent Context Isolation',
        desc: 'Run noisy multi-step search or verification inside an isolated sub-agent context window, returning only a concise, handle-backed report to the coordinator.',
        controls: 'Isolates dead exploration tokens · Parallelizable across branches',
        badge: ['ISOLATED WORKER', 'st-KEEP'],
        before: 'Main coordinator runs 11 grep/read turns: 28,000 dead exploration tokens accumulate in main window.',
        after: 'Worker runs 28,000 tok search in disposable context -> returns 340-tok verified finding + path:line handles.',
        stats: [['~90% cleaner (illustrative)', 'Coordinator Gain'], ['Low with handles', 'Loss Risk'], ['Isolated caches', 'Cache Impact']],
        riskTitle: 'Failure Mode · Unverified Summary Handoff',
        riskBody: 'If a sub-agent returns vague claims without file/line handles, the coordinator cannot spot hallucinations.',
        decision: 'Enforce structured handoff schemas with exact file paths, line numbers, and command outputs.'
      },
      perslot: {
        title: 'Per-Slot Token Budgets',
        desc: 'Assign hard upper bounds to each context type (e.g., Docs <= 24%, Tools <= 14%, Memory <= 10%) so one noisy retriever never starves system rules or scratchpad.',
        controls: 'Deterministic isolation across slots · Prevents single-source starvation',
        badge: ['QUOTA GUARD', 'st-KEEP'],
        before: 'RAG returns 18k tok -> crowds out session history and pushes output reserve below safe floor.',
        after: 'RAG capped at 7.5k tok (top-3 reranked); History, System, and Output Reserve remain untouched.',
        stats: [['Zero starvation', 'Guarantee'], ['Deterministic', 'Predictability'], ['Protects prefix', 'Cache Impact']],
        riskTitle: 'Failure Mode · Overly Tight Static Caps on Variable Tasks',
        riskBody: 'Fixed rigid caps can under-allocate docs on pure research queries while leaving session slots unused.',
        decision: 'Pair per-slot caps with a small elastic overflow pool or task-profile presets.'
      }
    };

    function render(key) {
      const t = TECHS[key] || TECHS.compaction;
      chips.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.t === key)));
      sumEl.innerHTML =
        '<div class="rec-kicker">Technique Profile</div>' +
        '<div class="rec-title">' + t.title + '</div>' +
        '<p style="margin:0 0 6px;font-size:14px">' + t.desc + '</p>' +
        '<div style="font:600 12px var(--f-mono);color:var(--ink)">Trade-off: ' + t.controls + '</div>';
      beforeBadge.textContent = 'RAW INPUT';
      afterBadge.textContent = t.badge[0];
      afterBadge.className = 'st-chip ' + t.badge[1];
      beforeEl.textContent = t.before;
      afterEl.textContent = t.after;
      statsEl.innerHTML = t.stats.map(s => '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>').join('');
      riskEl.innerHTML = '<strong>' + t.riskTitle + '</strong>' + t.riskBody +
        '<span class="decision"><b>Engineering Decision</b> ' + t.decision + '</span>';
    }

    chips.forEach(c => c.addEventListener('click', () => render(c.dataset.t)));
    resetBtn.addEventListener('click', () => render('compaction'));
    render('compaction');
  })();

  /* ==================== CH5: INTERACTIVE (B) 12-TURN RECALL SIMULATOR ==================== */
  (function initSim2() {
    const btnSliding = document.getElementById('sim2-strat-sliding');
    const btnCompact = document.getElementById('sim2-strat-compact');
    const btnJit = document.getElementById('sim2-strat-jit');
    const turnEl = document.getElementById('sim2-turn');
    const turnLbl = document.getElementById('sim2-turn-lbl');
    const t1Btn = document.getElementById('sim2-t1');
    const nextBtn = document.getElementById('sim2-next');
    const endBtn = document.getElementById('sim2-end');
    const resetBtn = document.getElementById('sim2-reset');
    const svg = document.getElementById('sim2-svg');
    const winTurnEl = document.getElementById('sim2-win-turn');
    const winBadgeEl = document.getElementById('sim2-win-badge');
    const winListEl = document.getElementById('sim2-window-list');
    const quizScoreEl = document.getElementById('sim2-quiz-score');
    const quizEl = document.getElementById('sim2-quiz');
    const statsEl = document.getElementById('sim2-stats');
    const formulaEl = document.getElementById('sim2-formula');

    // Scripted 12-turn session (general engineering workspace)
    const TURNS = [
      { t: 1, title: 'T1 · Deployment Scope Constraint', delta: 900, factId: 'f1' },
      { t: 2, title: 'T2 · Git Bisect Commit Lookup', delta: 1400, factId: 'f2' },
      { t: 3, title: 'T3 · Noisy Test Runner Output', delta: 2400, factId: null },
      { t: 4, title: 'T4 · Retry & Timeout SLA Rule', delta: 1100, factId: 'f3' },
      { t: 5, title: 'T5 · Dependency Graph Inspection', delta: 1800, factId: null },
      { t: 6, title: 'T6 · Negative Safety Constraint', delta: 950, factId: 'f4' },
      { t: 7, title: 'T7 · Large Raw Error Log Fetch', delta: 3100, factId: null },
      { t: 8, title: 'T8 · Root-Cause Config File Line', delta: 1300, factId: 'f5' },
      { t: 9, title: 'T9 · Patch Diff Draft & Lint', delta: 1500, factId: null },
      { t: 10, title: 'T10 · Canary Verification Metric', delta: 1100, factId: 'f6' },
      { t: 11, title: 'T11 · Secondary Smoke Suite', delta: 1400, factId: null },
      { t: 12, title: 'T12 · Final Release Sign-off Quiz', delta: 850, factId: null }
    ];

    const FACTS = [
      { id: 'f1', turn: 1, q: 'Target region constraint?', exact: 'eu-west-2 only', drift: 'European region (unpinned)' },
      { id: 'f2', turn: 2, q: 'Bug-introducing commit hash?', exact: 'commit a8f3c19', drift: 'recent batch commit (hash lost)' },
      { id: 'f3', turn: 4, q: 'Exact retry & timeout bounds?', exact: 'retry=3, timeout=1500ms', drift: 'bounded retries (ms lost)' },
      { id: 'f4', turn: 6, q: 'Forbidden action (negative rule)?', exact: 'Do NOT restart auth-db', drift: 'Avoid touching auth service' },
      { id: 'f5', turn: 8, q: 'Config file path & line?', exact: 'config/pool.yaml:42 (max_conns=64)', drift: 'pool config file (line lost)' },
      { id: 'f6', turn: 10, q: 'Canary p95 improvement?', exact: '410ms -> 48ms', drift: 'latency improved ~8x (exact ms lost)' }
    ];

    const BASE_SYS = 2200;

    function simTrajectory(strat) {
      const series = [];
      let cum = 0;
      for (let t = 1; t <= 12; t++) {
        let active = BASE_SYS;
        if (strat === 'sliding') {
          const start = Math.max(1, t - 3);
          for (let i = start; i <= t; i++) active += TURNS[i - 1].delta;
        } else if (strat === 'compact') {
          const compCount = Math.floor((t - 1) / 5);
          const summaryTok = compCount * 950;
          const tailStart = compCount * 5 + 1;
          active += summaryTok;
          for (let i = tailStart; i <= t; i++) active += TURNS[i - 1].delta;
        } else {
          // JIT + offloaded handles + structured notes: notes grow ~120 tok/fact, raw dumps offloaded to 180 tok handles
          for (let i = 1; i <= t; i++) {
            const tr = TURNS[i - 1];
            const isRecent = i >= t - 1;
            active += isRecent ? Math.min(tr.delta, 1100) : (tr.factId ? 140 : 90);
          }
        }
        cum += active;
        series.push({ t, active, cum });
      }
      return series;
    }

    function evalFact(fact, currentTurn, strat) {
      if (fact.turn > currentTurn) {
        return { state: 'PENDING', chip: 'st-NEUTRAL', score: 0, detail: 'Not yet introduced (appears at Turn ' + fact.turn + ').' };
      }
      if (strat === 'sliding') {
        const inWindow = fact.turn >= Math.max(1, currentTurn - 3);
        if (inWindow) {
          return { state: 'EXACT', chip: 'st-KEEP', score: 1, detail: 'In recent 4-turn window: "' + fact.exact + '".' };
        }
        return { state: 'LOST', chip: 'st-EVICT', score: 0, detail: 'Evicted FIFO after Turn ' + (fact.turn + 3) + '; agent has zero record of "' + fact.exact + '".' };
      }
      if (strat === 'compact') {
        const compactedCutoff = Math.floor((currentTurn - 1) / 5) * 5;
        if (fact.turn > compactedCutoff) {
          return { state: 'EXACT', chip: 'st-KEEP', score: 1, detail: 'Still verbatim in uncompacted tail: "' + fact.exact + '".' };
        }
        const rounds = Math.floor((currentTurn - 1) / 5) - Math.floor((fact.turn - 1) / 5);
        if (rounds >= 2 && (fact.id === 'f2' || fact.id === 'f3')) {
          return { state: 'LOST (DRIFT)', chip: 'st-EVICT', score: 0, detail: '2x summary rounds dropped exact token -> "' + fact.drift + '".' };
        }
        return { state: 'LOSSY', chip: 'st-WARN', score: 0.5, detail: 'Compressed in summary: "' + fact.drift + '" (exact detail blurred).' };
      }
      // JIT + Offloaded Notes
      return { state: 'EXACT (JIT)', chip: 'st-OFFLOAD', score: 1, detail: 'Pinned in structured note + handle://notes.md -> "' + fact.exact + '".' };
    }

    let strat = 'compact';
    let turn = 12;

    function render() {
      btnSliding.setAttribute('aria-pressed', String(strat === 'sliding'));
      btnCompact.setAttribute('aria-pressed', String(strat === 'compact'));
      btnJit.setAttribute('aria-pressed', String(strat === 'jit'));
      turnEl.value = String(turn);
      turnLbl.textContent = 'Turn ' + turn + ' / 12';
      winTurnEl.textContent = 'Turn ' + turn;

      const sSliding = simTrajectory('sliding');
      const sCompact = simTrajectory('compact');
      const sJit = simTrajectory('jit');
      const activeSeries = strat === 'sliding' ? sSliding : (strat === 'compact' ? sCompact : sJit);
      const curPoint = activeSeries[turn - 1];

      // Draw SVG trajectory
      const p = pal();
      const padL = 56, padR = 16, padT = 44, padB = 40;
      const W = 520 - padL - padR;
      const H = 226 - padT - padB;
      const maxY = 14000;
      let out = '';

      out += '<text x="56" y="18" font-size="13" font-weight="700" fill="' + p.warn + '">● Sliding</text>';
      out += '<text x="150" y="18" font-size="13" font-weight="700" fill="' + p.indigo + '">● Compaction</text>';
      out += '<text x="276" y="18" font-size="13" font-weight="700" fill="' + p.ok + '">● JIT+Notes</text>';
      out += '<text x="394" y="18" font-size="13" font-weight="600" fill="' + p.bad + '">-- 10k Cap</text>';

      [0, 5000, 10000, 14000].forEach(v => {
        const y = padT + H * (1 - v / maxY);
        out += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (padL + W) + '" y2="' + y.toFixed(1) + '" stroke="' + p.line + '" stroke-dasharray="3,3"/>';
        out += '<text x="' + (padL - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="13" fill="' + p.muted + '">' + (v / 1000) + 'k</text>';
      });
      const capY = padT + H * (1 - 10000 / maxY);
      out += '<line x1="' + padL + '" y1="' + capY.toFixed(1) + '" x2="' + (padL + W) + '" y2="' + capY.toFixed(1) + '" stroke="' + p.bad + '" stroke-width="1.5" stroke-dasharray="5,4"/>';

      const poly = (arr, color, isSel) => {
        const pts = arr.slice(0, turn).map(pt => {
          const x = padL + ((pt.t - 1) / 11) * W;
          const y = padT + H * (1 - Math.min(maxY, pt.active) / maxY);
          return x.toFixed(1) + ',' + y.toFixed(1);
        }).join(' ');
        return '<polyline fill="none" stroke="' + color + '" stroke-width="' + (isSel ? 3 : 1.6) + '" stroke-opacity="' + (isSel ? 1 : 0.45) + '" points="' + pts + '"/>';
      };

      out += poly(sSliding, p.warn, strat === 'sliding');
      out += poly(sCompact, p.indigo, strat === 'compact');
      out += poly(sJit, p.ok, strat === 'jit');

      for (let i = 1; i <= 12; i++) {
        const x = padL + ((i - 1) / 11) * W;
        out += '<text x="' + x.toFixed(1) + '" y="' + (padT + H + 24) + '" text-anchor="middle" font-size="13" font-weight="' + (i === turn ? '700' : '400') + '" fill="' + (i === turn ? p.accent : p.muted) + '">' + i + '</text>';
      }
      const curX = padL + ((turn - 1) / 11) * W;
      const curY = padT + H * (1 - Math.min(maxY, curPoint.active) / maxY);
      const curColor = strat === 'sliding' ? p.warn : (strat === 'compact' ? p.indigo : p.ok);
      out += '<circle cx="' + curX.toFixed(1) + '" cy="' + curY.toFixed(1) + '" r="5.5" fill="' + curColor + '" stroke="' + p.surface + '" stroke-width="2"/>';
      svg.innerHTML = out;

      // Active window list
      const rows = [];
      rows.push({ badge: 'PINNED', chip: 'st-KEEP', title: 'System Prompt + Tool Schemas', meta: fmt(BASE_SYS) + ' tok' });
      if (strat === 'sliding') {
        const start = Math.max(1, turn - 3);
        if (start > 1) rows.push({ badge: 'EVICTED', chip: 'st-EVICT', title: 'Turns 1..' + (start - 1) + ' dropped FIFO', meta: '0 tok' });
        for (let i = start; i <= turn; i++) {
          const tr = TURNS[i - 1];
          rows.push({ badge: 'RAW', chip: 'st-NEUTRAL', title: tr.title, meta: fmt(tr.delta) + ' tok' });
        }
        winBadgeEl.textContent = 'SLIDING (K=4)';
        winBadgeEl.className = 'st-chip st-WARN';
      } else if (strat === 'compact') {
        const compCount = Math.floor((turn - 1) / 5);
        if (compCount > 0) {
          rows.push({ badge: 'SUMMARY x' + compCount, chip: 'st-COMPACT', title: 'Compacted summary of Turns 1..' + (compCount * 5), meta: fmt(compCount * 950) + ' tok' });
        }
        for (let i = compCount * 5 + 1; i <= turn; i++) {
          const tr = TURNS[i - 1];
          rows.push({ badge: 'TAIL', chip: 'st-NEUTRAL', title: tr.title, meta: fmt(tr.delta) + ' tok' });
        }
        winBadgeEl.textContent = compCount > 0 ? 'COMPACTED' : 'PRE-COMPACT';
        winBadgeEl.className = 'st-chip st-COMPACT';
      } else {
        if (turn > 2) {
          let notesTok = 0;
          for (let i = 1; i < turn - 1; i++) {
            notesTok += TURNS[i - 1].factId ? 140 : 90;
          }
          rows.push({ badge: 'NOTES', chip: 'st-OFFLOAD', title: 'Structured Notes (Turns 1..' + (turn - 2) + ' offloaded)', meta: fmt(notesTok) + ' tok' });
        }
        if (turn > 1) {
          const prev = TURNS[turn - 2];
          rows.push({ badge: 'RECENT', chip: 'st-KEEP', title: prev.title + ' (JIT slice)', meta: fmt(Math.min(prev.delta, 1100)) + ' tok' });
        }
        rows.push({ badge: 'ACTIVE', chip: 'st-KEEP', title: TURNS[turn - 1].title + ' (JIT slice)', meta: fmt(Math.min(TURNS[turn - 1].delta, 1100)) + ' tok' });
        winBadgeEl.textContent = 'JIT + HANDLES';
        winBadgeEl.className = 'st-chip st-OFFLOAD';
      }

      winListEl.innerHTML = rows.map(r =>
        '<div class="trace-row" role="listitem">' +
          '<span class="st-chip ' + r.chip + '">' + r.badge + '</span>' +
          '<span>' + r.title + '</span>' +
          '<span class="trace-meta">' + r.meta + '</span>' +
        '</div>'
      ).join('');

      // Fact recall quiz
      let score = 0;
      let introduced = 0;
      const quizHtml = FACTS.map(f => {
        const res = evalFact(f, turn, strat);
        if (f.turn <= turn) { introduced++; score += res.score; }
        return '<div class="quiz-item">' +
          '<div class="quiz-item-head"><span>Q' + f.turn + ': ' + f.q + '</span><span class="st-chip ' + res.chip + '">' + res.state + '</span></div>' +
          '<div class="quiz-item-note">' + res.detail + '</div>' +
        '</div>';
      }).join('');
      quizEl.innerHTML = quizHtml;

      const scoreStr = score.toFixed(score % 1 === 0 ? 0 : 1) + ' / ' + Math.max(1, introduced);
      quizScoreEl.textContent = scoreStr + ' recalled';
      quizScoreEl.className = 'st-chip ' + (score === introduced ? 'st-KEEP' : (score >= introduced * 0.7 ? 'st-WARN' : 'st-EVICT'));

      statsEl.innerHTML =
        '<div class="stat ' + (score === introduced ? 'ok' : (score >= introduced * 0.7 ? 'warn' : 'bad')) + '"><b>' + scoreStr + '</b><span>Fact Recall Quiz Score</span></div>' +
        '<div class="stat indigo"><b>' + fmt(curPoint.active) + ' tok</b><span>Active Prompt at Turn ' + turn + '</span></div>' +
        '<div class="stat"><b>' + fmt(curPoint.cum) + ' tok</b><span>Cumulative Input (T=1..' + turn + ')</span></div>';

      formulaEl.innerHTML =
        '<b>Turn ' + turn + ' Cumulative Tokens:</b> Σ<sub>t=1..' + turn + '</sub> active_prompt(t) = <b>' + fmt(curPoint.cum) + ' tok</b> · ' +
        'Compare at Turn 12: Sliding = ' + fmt(sSliding[11].cum) + ' tok (loses early facts) vs Compaction = ' + fmt(sCompact[11].cum) + ' tok (lossy IDs) vs JIT+Notes = <b>' + fmt(sJit[11].cum) + ' tok</b> (6/6 exact).';
    }

    btnSliding.addEventListener('click', () => { strat = 'sliding'; render(); });
    btnCompact.addEventListener('click', () => { strat = 'compact'; render(); });
    btnJit.addEventListener('click', () => { strat = 'jit'; render(); });
    turnEl.addEventListener('input', () => { turn = Number(turnEl.value); render(); });
    t1Btn.addEventListener('click', () => { turn = 1; render(); });
    nextBtn.addEventListener('click', () => { turn = Math.min(12, turn + 1); render(); });
    endBtn.addEventListener('click', () => { turn = 12; render(); });
    resetBtn.addEventListener('click', () => { strat = 'compact'; turn = 12; render(); });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH6: SUB-AGENT ISOLATION ==================== */
  (function initCh6() {
    const btnMono = document.getElementById('ch6-mono');
    const btnIso = document.getElementById('ch6-iso');
    const resetBtn = document.getElementById('ch6-reset');
    const svg = document.getElementById('ch6-svg');
    const statsEl = document.getElementById('ch6-stats');
    let isolated = true;

    const GOAL_TOK = 2400;
    const ACTIVE_TOK = 2800;
    const WORKER_A_TOK = 14000;
    const WORKER_B_TOK = 12000;
    const DEAD_TOK = WORKER_A_TOK + WORKER_B_TOK;
    const FIND_A_TOK = 190;
    const FIND_B_TOK = 190;
    const HANDOFF_TOK = FIND_A_TOK + FIND_B_TOK;
    const MONO_TOTAL = GOAL_TOK + ACTIVE_TOK + DEAD_TOK;
    const MONO_SNR = ((GOAL_TOK + ACTIVE_TOK) / MONO_TOTAL) * 100;
    const ISO_TOTAL = GOAL_TOK + ACTIVE_TOK + HANDOFF_TOK;
    const ISO_CUT_PCT = Math.round(((MONO_TOTAL - ISO_TOTAL) / MONO_TOTAL) * 100);

    function render() {
      btnMono.setAttribute('aria-pressed', String(!isolated));
      btnIso.setAttribute('aria-pressed', String(isolated));
      const p = pal();
      let out = '';

      if (!isolated) {
        out += '<rect x="14" y="16" width="492" height="196" rx="12" fill="' + p.surface2 + '" stroke="' + p.bad + '" stroke-width="2"/>';
        out += '<text x="28" y="44" font-size="13.5" font-weight="700" fill="' + p.bad + '">Monolithic Coordinator Window (' + fmt(MONO_TOTAL) + ' tok)</text>';
        out += '<rect x="28" y="58" width="90" height="64" rx="6" fill="' + p.indigo + '" fill-opacity="0.22" stroke="' + p.indigo + '"/><text x="73" y="95" text-anchor="middle" font-size="13" font-weight="700" fill="' + p.ink + '">Goal 2.4k</text>';
        out += '<rect x="124" y="58" width="314" height="64" rx="6" fill="' + p.bad + '" fill-opacity="0.20" stroke="' + p.bad + '"/><text x="281" y="83" text-anchor="middle" font-size="13" font-weight="700" fill="' + p.bad + '">Dead Search Traces (' + fmt(DEAD_TOK) + ' tok)</text><text x="281" y="109" text-anchor="middle" font-size="13" fill="' + p.muted + '">30 grep outputs + 6 full files</text>';
        out += '<rect x="444" y="58" width="48" height="64" rx="6" fill="' + p.ok + '" fill-opacity="0.22" stroke="' + p.ok + '"/><text x="468" y="95" text-anchor="middle" font-size="13" font-weight="700" fill="' + p.ink + '">2.8k</text>';
        out += '<text x="28" y="156" font-size="13" fill="' + p.ink + '">Every turn re-sends ' + fmt(DEAD_TOK) + ' dead tokens.</text>';
        out += '<text x="28" y="186" font-size="13" font-weight="700" fill="' + p.bad + '">Useful Signal Ratio: ' + MONO_SNR.toFixed(1) + '% · Rot Risk: HIGH</text>';
      } else {
        out += '<rect x="12" y="14" width="224" height="200" rx="12" fill="' + p.surface2 + '" stroke="' + p.ok + '" stroke-width="2"/>';
        out += '<text x="24" y="40" font-size="13" font-weight="700" fill="' + p.ok + '">Coordinator (' + fmt(ISO_TOTAL) + ' tok)</text>';
        out += '<text x="24" y="68" font-size="13" fill="' + p.ink + '">Goal + Plan: ' + fmt(GOAL_TOK) + '</text>';
        out += '<text x="24" y="92" font-size="13" fill="' + p.ink + '">Active Code: ' + fmt(ACTIVE_TOK) + '</text>';
        out += '<text x="24" y="116" font-size="13" fill="' + p.ink + '">Finding A: ' + fmt(FIND_A_TOK) + ' tok</text>';
        out += '<text x="24" y="140" font-size="13" fill="' + p.ink + '">Finding B: ' + fmt(FIND_B_TOK) + ' tok</text>';
        out += '<text x="24" y="164" font-size="13" fill="' + p.muted + '">+ path:line handles</text>';
        out += '<text x="24" y="196" font-size="13" font-weight="700" fill="' + p.ok + '">Dead Tokens: 0 (0%)</text>';

        out += '<rect x="266" y="14" width="242" height="94" rx="10" fill="' + p.surface2 + '" stroke="' + p.cyan + '" stroke-width="1.6"/>';
        out += '<text x="278" y="40" font-size="13" font-weight="700" fill="' + p.cyan + '">Worker A (Disposable)</text>';
        out += '<text x="278" y="66" font-size="13" fill="' + p.muted + '">14k tok search → discarded</text>';
        out += '<text x="278" y="92" font-size="13" font-weight="700" fill="' + p.ok + '">Returns ' + FIND_A_TOK + ' tok + handle</text>';

        out += '<rect x="266" y="120" width="242" height="94" rx="10" fill="' + p.surface2 + '" stroke="' + p.indigo + '" stroke-width="1.6"/>';
        out += '<text x="278" y="146" font-size="13" font-weight="700" fill="' + p.indigo + '">Worker B (Disposable)</text>';
        out += '<text x="278" y="172" font-size="13" fill="' + p.muted + '">12k tok logs → discarded</text>';
        out += '<text x="278" y="198" font-size="13" font-weight="700" fill="' + p.ok + '">Returns ' + FIND_B_TOK + ' tok + handle</text>';

        out += '<line x1="266" y1="61" x2="236" y2="112" stroke="' + p.ok + '" stroke-width="2"/>';
        out += '<line x1="266" y1="167" x2="236" y2="136" stroke="' + p.ok + '" stroke-width="2"/>';
      }
      svg.innerHTML = out;

      if (!isolated) {
        statsEl.innerHTML =
          '<div class="stat bad"><b>' + fmt(MONO_TOTAL) + ' tok</b><span>Coordinator Prompt Size</span></div>' +
          '<div class="stat bad"><b>' + fmt(DEAD_TOK) + ' tok</b><span>Dead Search Weight Retained</span></div>' +
          '<div class="stat warn"><b>' + MONO_SNR.toFixed(1) + '%</b><span>Useful Signal Ratio</span></div>';
      } else {
        statsEl.innerHTML =
          '<div class="stat ok"><b>' + fmt(ISO_TOTAL) + ' tok</b><span>Coordinator Prompt Size (−' + ISO_CUT_PCT + '%)</span></div>' +
          '<div class="stat ok"><b>0 tok</b><span>Dead Search Weight Retained</span></div>' +
          '<div class="stat indigo"><b>' + fmt(HANDOFF_TOK) + ' tok</b><span>Verified Handoffs + Handles</span></div>';
      }
    }

    btnMono.addEventListener('click', () => { isolated = false; render(); });
    btnIso.addEventListener('click', () => { isolated = true; render(); });
    resetBtn.addEventListener('click', () => { isolated = true; render(); });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH7: INTERACTIVE (C) PROMPT CACHING ORDERING ==================== */
  (function initSim3() {
    const slotEl = document.getElementById('sim3-slot');
    const slotLbl = document.getElementById('sim3-slot-lbl');
    const provEl = document.getElementById('sim3-prov');
    const provLbl = document.getElementById('sim3-prov-lbl');
    const turnsEl = document.getElementById('sim3-turns');
    const turnsLbl = document.getElementById('sim3-turns-lbl');
    const puEl = document.getElementById('sim3-pu');
    const presets = document.querySelectorAll('#sim3-presets .chip');
    const resetBtn = document.getElementById('sim3-reset');
    const svg = document.getElementById('sim3-svg');
    const statsEl = document.getElementById('sim3-stats');
    const formulaEl = document.getElementById('sim3-formula');

    const BLOCKS = [
      { label: 'SYS+TOOLS', tokens: 1800 },
      { label: 'MEM', tokens: 450 },
      { label: 'DOCS', tokens: 2200 },
      { label: 'HIST', tokens: 1400 }
    ];
    const VOL_TOK = 60;
    const TOTAL_IN = BLOCKS.reduce((s, b) => s + b.tokens, 0) + VOL_TOK; // 5,910

    const PROVIDERS = {
      anthropic_5m: { name: 'Anthropic 5m TTL', minTok: 1024, step: 1, writeMult: 1.25, readMult: 0.10, note: 'Standard 0.1× read (0.05× Opus/Sonnet 5.5; 0.025× Fable/Mythos 5.1/5.2).' },
      anthropic_1h: { name: 'Anthropic 1h TTL', minTok: 1024, step: 1, writeMult: 2.00, readMult: 0.10, note: '2.0× write rate breaks even at ≥3 turns (0.1× standard read).' },
      openai_gpt56: { name: 'OpenAI GPT-5.6+ 30m TTL', minTok: 1024, step: 1, writeMult: 1.25, readMult: 0.10, note: '12h Responses TTL uses 2.5× write; 0.05× read on GPT-6.3/6.2/6.1 models.' },
      openai_auto: { name: 'OpenAI earlier auto (128-tok step)', minTok: 1024, step: 128, writeMult: 1.00, readMult: 0.25, note: 'No write surcharge, rounds down to 128 tok (0.25× read is illustrative).' }
    };

    const SLOT_DESCS = [
      'Byte 0 (0 cached)',
      'After System+Tools',
      'After Memory',
      'After Pinned Docs',
      'End of Prompt (Max)'
    ];

    function render() {
      const slot = Number(slotEl.value);
      const prov = PROVIDERS[provEl.value] || PROVIDERS.anthropic_5m;
      const turns = Number(turnsEl.value);
      const Pu = Math.max(0.1, Number(puEl.value) || 3.0);

      let rawPrefix = 0;
      for (let i = 0; i < slot; i++) rawPrefix += BLOCKS[i].tokens;
      let cachedTok = 0;
      if (rawPrefix >= prov.minTok) {
        cachedTok = prov.step > 1 ? Math.floor(rawPrefix / prov.step) * prov.step : rawPrefix;
      }
      const uncachedTok = TOTAL_IN - cachedTok;
      const hitPct = (cachedTok / TOTAL_IN) * 100;

      slotLbl.textContent = SLOT_DESCS[slot] + ' (' + fmt(cachedTok) + ' tok cached)';
      provLbl.textContent = prov.name;
      turnsLbl.textContent = turns + (turns === 1 ? ' turn' : ' turns');
      presets.forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.slot) === slot)));

      // Costs over N turns (Turn 1 writes cacheable prefix at writeMult; Turns 2..N read at readMult)
      const turn1Cost = ((cachedTok * prov.writeMult + uncachedTok) / 1e6) * Pu;
      const laterTurnCost = ((cachedTok * prov.readMult + uncachedTok) / 1e6) * Pu;
      const sessionCost = turn1Cost + Math.max(0, turns - 1) * laterTurnCost;
      const noCacheCost = (turns * TOTAL_IN / 1e6) * Pu;
      const savePct = noCacheCost > 0 ? ((noCacheCost - sessionCost) / noCacheCost) * 100 : 0;

      const p = pal();
      const ordered = [];
      for (let i = 0; i < BLOCKS.length; i++) {
        if (i === slot) ordered.push({ label: 'VOL', tokens: VOL_TOK, cached: false, isVol: true });
        ordered.push({ label: BLOCKS[i].label, tokens: BLOCKS[i].tokens, cached: i < slot && cachedTok > 0, isVol: false });
      }
      if (slot === BLOCKS.length) ordered.push({ label: 'VOL', tokens: VOL_TOK, cached: false, isVol: true });

      const barX = 14, barW = 492, barY = 50, barH = 60;
      let svgOut = '';
      if (cachedTok > 0) {
        const cw = Math.max(12, (cachedTok / TOTAL_IN) * barW);
        svgOut += '<rect x="' + barX + '" y="32" width="' + cw.toFixed(1) + '" height="7" rx="3.5" fill="' + p.ok + '" fill-opacity="0.82"/>';
        svgOut += '<text x="' + barX + '" y="22" font-size="13.5" font-weight="700" fill="' + p.ok + '">PREFIX CACHE HIT: ' + fmt(cachedTok) + ' tok (' + hitPct.toFixed(1) + '%)</text>';
      } else {
        svgOut += '<text x="' + barX + '" y="22" font-size="13.5" font-weight="700" fill="' + p.bad + '">0% CACHE HIT — Volatile token at byte 0 busts prefix</text>';
      }

      // Compute proportional widths with minimum floor for readability
      const volW = 14;
      const availW = barW - volW;
      const rawNonVol = ordered.filter(s => !s.isVol).reduce((a, s) => a + s.tokens, 0);
      const minW = 54;
      const baseWidths = ordered.map(s => s.isVol ? volW : Math.max(minW, (s.tokens / rawNonVol) * availW));
      const totalNonVolW = baseWidths.reduce((a, w, i) => ordered[i].isVol ? a : a + w, 0);
      const scaleF = availW / totalNonVolW;

      let cx = barX;
      ordered.forEach((seg, idx) => {
        const w = seg.isVol ? volW : baseWidths[idx] * scaleF;
        const fill = seg.isVol ? p.bad : (seg.cached ? p.ok : p.warn);
        svgOut += '<rect x="' + cx.toFixed(1) + '" y="' + barY + '" width="' + w.toFixed(1) + '" height="' + barH + '" rx="4" fill="' + fill + '" fill-opacity="' + (seg.isVol ? 0.85 : 0.14) + '" stroke="' + fill + '" stroke-width="1.5"/>';
        if (!seg.isVol) {
          svgOut += '<text x="' + (cx + w / 2).toFixed(1) + '" y="' + (barY + 24) + '" text-anchor="middle" font-size="13" font-weight="700" fill="' + p.ink + '">' + seg.label + '</text>';
          svgOut += '<text x="' + (cx + w / 2).toFixed(1) + '" y="' + (barY + 46) + '" text-anchor="middle" font-size="13" font-weight="600" fill="' + p.ink + '">' + fmt(seg.tokens) + '</text>';
        } else {
          const anchor = cx < 65 ? 'start' : (cx > 445 ? 'end' : 'middle');
          svgOut += '<text x="' + (cx + w / 2).toFixed(1) + '" y="' + (barY + barH + 22) + '" text-anchor="' + anchor + '" font-size="13" font-weight="700" fill="' + p.bad + '">VOL (60)</text>';
        }
        cx += w;
      });

      svgOut += '<text x="14" y="166" font-size="13" fill="' + p.ok + '">■ Cached (' + prov.readMult + '× read / ' + prov.writeMult + '× write)</text>';
      svgOut += '<text x="315" y="166" font-size="13" fill="' + p.warn + '">■ Uncached (1.0×)</text>';
      svgOut += '<text x="14" y="190" font-size="13" fill="' + p.bad + '">■ Volatile Timestamp / ID (60 tok)</text>';
      svg.innerHTML = svgOut;

      statsEl.innerHTML =
        '<div class="stat ' + (hitPct > 60 ? 'ok' : (hitPct === 0 ? 'bad' : 'warn')) + '"><b>' + hitPct.toFixed(1) + '%</b><span>Cached Prefix Share</span></div>' +
        '<div class="stat"><b>' + fmt(cachedTok) + ' / ' + fmt(uncachedTok) + '</b><span>Cached / Uncached Tokens</span></div>' +
        '<div class="stat indigo"><b>$' + sessionCost.toFixed(4) + '</b><span>' + turns + '-Turn Session Cost</span></div>' +
        '<div class="stat ' + (savePct > 0 ? 'ok' : (savePct < 0 ? 'bad' : 'warn')) + '"><b>' + savePct.toFixed(1) + '%</b><span>Net Savings vs Uncached</span></div>';

      const breakEven = prov.writeMult > 1 ? Math.ceil((prov.writeMult - prov.readMult) / (1 - prov.readMult)) : 2;
      formulaEl.innerHTML =
        '<b>Turn 1 (Write):</b> $' + turn1Cost.toFixed(5) + ' · ' +
        '<b>Turns 2..' + turns + ' (Read):</b> ' + Math.max(0, turns - 1) + ' × $' + laterTurnCost.toFixed(5) +
        ' · <b>Uncached Baseline:</b> $' + noCacheCost.toFixed(5) +
        ' → <b>Net Savings: ' + savePct.toFixed(1) + '%</b>' +
        ' · <b>Break-even:</b> ≥' + breakEven + ' turns' +
        (savePct < 0 && cachedTok > 0 ? ' <span style="color:var(--sim-bad)">(Below break-even: write rate exceeds savings!)</span>' : '') +
        ' <span style="color:var(--muted)">— ' + prov.note + '</span>';
    }

    presets.forEach(b => b.addEventListener('click', () => { slotEl.value = b.dataset.slot; render(); }));
    [slotEl, provEl, turnsEl, puEl].forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    resetBtn.addEventListener('click', () => {
      slotEl.value = '3';
      provEl.value = 'anthropic_5m';
      turnsEl.value = '8';
      puEl.value = '3.00';
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH8: INTERACTIVE (D) MEMORY TIER FLOW ==================== */
  (function initSim4() {
    const writeEl = document.getElementById('sim4-write');
    const writeLbl = document.getElementById('sim4-write-lbl');
    const readEl = document.getElementById('sim4-read');
    const readLbl = document.getElementById('sim4-read-lbl');
    const decayEl = document.getElementById('sim4-decay');
    const decayLbl = document.getElementById('sim4-decay-lbl');
    const evCountEl = document.getElementById('sim4-ev-count');
    const ev1Btn = document.getElementById('sim4-ev1');
    const nextBtn = document.getElementById('sim4-next');
    const allBtn = document.getElementById('sim4-all');
    const presets = document.querySelectorAll('#sim4-presets .chip');
    const resetBtn = document.getElementById('sim4-reset');
    const svg = document.getElementById('sim4-svg');
    const colsEl = document.getElementById('sim4-cols');
    const statsEl = document.getElementById('sim4-stats');
    const logEl = document.getElementById('sim4-log');

    const EVENTS = [
      { id: 'e1', day: 1, kind: 'pref', key: 'lang_pref', salience: 0.92, text: 'Pref: Use TypeScript strict mode', ep: 'S1: User set TS strict preference' },
      { id: 'e2', day: 1, kind: 'noise', key: null, salience: 0.15, text: 'Debug print: console.log(tmp=42)', ep: 'S1: Ran local print check' },
      { id: 'e3', day: 4, kind: 'fact', key: 'db_pool', salience: 0.88, text: 'Fact: station-db pool cap = 64', ep: 'S2: Incident #408 fixed pool cap' },
      { id: 'e4', day: 5, kind: 'noise', key: null, salience: 0.22, text: 'Transient 504 retry #2 succeeded', ep: 'S2: Transient 504 recovered' },
      { id: 'e5', day: 12, kind: 'pref', key: 'lang_pref', salience: 0.95, text: 'Pref: Switch project to Python 3.12 + uv', ep: 'S3: User migrated repo to Python 3.12' },
      { id: 'e6', day: 45, kind: 'tick', key: null, salience: 0, text: '30+ days elapsed since S2 db_pool debug', ep: 'Clock tick: Day 45 idle sweep' }
    ];

    let stepCount = 6;

    function runSimulation(nEvents, writePol, readPol, decayPol) {
      const curDay = EVENTS[Math.max(0, nEvents - 1)].day;
      const activeTask = curDay <= 1
        ? 'Active task (Day 1): Initialize workspace & lint config'
        : (curDay <= 5
          ? 'Active task (Day ' + curDay + '): Debug station-db incident #408'
          : (curDay <= 12
            ? 'Active task (Day 12): Migrate repo to Python 3.12 + uv'
            : 'Active task (Day 45): Review PR #419 (Python API)'));
      let working = [activeTask];
      const episodic = [];
      let semantic = [];
      let pendingBatch = [];
      let distillPasses = 0;
      let lastAction = '';

      const flushDistillBatch = (triggerLabel, isLastEvent) => {
        if (!pendingBatch.length) return 0;
        distillPasses++;
        let promoted = 0;
        pendingBatch.forEach(item => {
          if (item.salience >= 0.85) {
            if (decayPol === 'overwrite' && item.key) {
              semantic = semantic.filter(s => s.key !== item.key);
            }
            semantic.push({
              key: item.key,
              text: '[Distilled] ' + item.text,
              day: item.day,
              pinned: item.kind === 'pref',
              distilled: true,
              stale: false,
              isNew: isLastEvent
            });
            promoted++;
          }
        });
        pendingBatch = [];
        episodic.forEach(e => { e.queued = false; });
        return promoted;
      };

      for (let i = 0; i < nEvents; i++) {
        const ev = EVENTS[i];
        const prevSessionDay = i > 0 ? EVENTS[i - 1].day : ev.day;
        const isNewSession = writePol === 'distill' && i > 0 && (ev.day - prevSessionDay) >= 3;

        if (writePol === 'distill' && isNewSession && pendingBatch.length) {
          const prom = flushDistillBatch('session close', i === nEvents - 1);
          lastAction = 'Post-session distillation pass #' + distillPasses + ' consolidated ' + prom + ' durable rule(s) from prior session.';
        }

        if (ev.kind === 'tick') {
          if (decayPol === 'overwrite') {
            const before = semantic.length;
            semantic = semantic.filter(item => (ev.day - item.day) <= 30 || item.pinned);
            const dropped = before - semantic.length;
            lastAction = (writePol === 'distill' && distillPasses > 0 ? 'Pass #' + distillPasses + ' distilled pending session & ' : '') +
              'Day 45 TTL sweep expired ' + dropped + ' stale semantic item(s) older than 30d.';
          } else {
            semantic.forEach(item => { if (ev.day - item.day > 30) item.stale = true; });
            lastAction = 'Day 45 tick: Append-Only retained old items without expiration (stale drift risk).';
          }
          continue;
        }

        // Episodic always records concise event trace
        const epEntry = { text: ev.ep, day: ev.day, isNew: i === nEvents - 1, queued: writePol === 'distill' };
        episodic.push(epEntry);

        if (writePol === 'distill') {
          // Mark previously flushed episodic items as no longer queued
          if (isNewSession) {
            episodic.forEach((e, idx) => { if (idx < episodic.length - 1) e.queued = false; });
          }
          pendingBatch.push(ev);
          lastAction = 'Buffered "' + ev.text + '" in session queue (' + pendingBatch.length + ' pending post-session distillation).';
          continue;
        }

        const shouldPromote = writePol === 'all' || (writePol === 'gated' && ev.salience >= 0.7);
        if (shouldPromote) {
          if (decayPol === 'overwrite' && ev.key) {
            semantic = semantic.filter(item => item.key !== ev.key);
          }
          semantic.push({
            key: ev.key,
            text: ev.text,
            day: ev.day,
            pinned: ev.kind === 'pref',
            distilled: false,
            stale: false,
            isNew: i === nEvents - 1
          });
          lastAction = 'Promoted "' + ev.text + '" to Semantic store.';
        } else {
          lastAction = 'Filtered out low-salience noise ("' + ev.text + '") from Semantic store; kept in Episodic log only.';
        }
      }

      // Read policy determines what gets injected into Working Memory for the current turn
      const injected = readPol === 'always'
        ? semantic.map(s => s.text)
        : semantic.filter(s => s.pinned || s.text.includes('Python')).map(s => '[JIT] ' + s.text);
      working = working.concat(injected);

      const noiseCount = semantic.filter(s => s.text.includes('console.log') || s.text.includes('504')).length;
      const hasConflict = semantic.some(s => s.text.includes('TypeScript')) && semantic.some(s => s.text.includes('Python'));
      const staleCount = semantic.filter(s => s.stale).length;

      return { working, episodic, semantic, pendingCount: pendingBatch.length, distillPasses, injectedCount: injected.length, noiseCount, hasConflict, staleCount, lastAction };
    }

    function render() {
      const writePol = writeEl.value;
      const readPol = readEl.value;
      const decayPol = decayEl.value;

      writeLbl.textContent = writePol === 'all' ? 'Write-All' : (writePol === 'gated' ? 'Importance-Gated' : 'Background Distill');
      readLbl.textContent = readPol === 'always' ? 'Always-Inject All' : 'JIT Query Top-K';
      decayLbl.textContent = decayPol === 'append' ? 'Append-Only' : 'Overwrite + 30d TTL';
      evCountEl.textContent = stepCount + ' / 6';

      presets.forEach(b => {
        const k = b.dataset.p;
        const on = (k === 'noisy' && writePol === 'all' && readPol === 'always' && decayPol === 'append') ||
          (k === 'gated' && writePol === 'gated' && readPol === 'jit' && decayPol === 'overwrite') ||
          (k === 'dream' && writePol === 'distill' && readPol === 'jit' && decayPol === 'overwrite');
        b.setAttribute('aria-pressed', String(on));
      });

      const sim = runSimulation(stepCount, writePol, readPol, decayPol);
      const p = pal();

      let svgOut = '';
      const boxes = [
        { x: 10, title: '1 · Working', sub: sim.working.length + ' active items', foot: 'Active prompt', color: p.indigo },
        { x: 186, title: '2 · Episodic', sub: sim.episodic.length + ' logged events', foot: 'Event timeline', color: p.cyan },
        { x: 362, title: '3 · Semantic', sub: sim.semantic.length + ' durable rules', foot: decayPol === 'overwrite' ? 'Overwrite+TTL' : 'Append-only', color: p.ok }
      ];
      boxes.forEach(b => {
        svgOut += '<rect x="' + b.x + '" y="16" width="148" height="106" rx="10" fill="' + p.surface2 + '" stroke="' + b.color + '" stroke-width="1.8"/>';
        svgOut += '<text x="' + (b.x + 10) + '" y="42" font-size="13" font-weight="700" fill="' + b.color + '">' + b.title + '</text>';
        svgOut += '<text x="' + (b.x + 10) + '" y="68" font-size="13.5" font-weight="700" fill="' + p.ink + '">' + b.sub + '</text>';
        svgOut += '<text x="' + (b.x + 10) + '" y="96" font-size="13" fill="' + p.muted + '">' + b.foot + '</text>';
      });
      // Arrows
      svgOut += '<line x1="158" y1="54" x2="186" y2="54" stroke="' + p.muted + '" stroke-width="2"/><text x="172" y="46" text-anchor="middle" font-size="13" fill="' + p.muted + '">log</text>';
      svgOut += '<line x1="334" y1="54" x2="362" y2="54" stroke="' + p.ok + '" stroke-width="2"/><text x="348" y="46" text-anchor="middle" font-size="13" fill="' + p.ok + '">gate</text>';
      svgOut += '<path d="M 434 122 L 434 148 L 86 148 L 86 122" fill="none" stroke="' + p.accent + '" stroke-width="2" stroke-dasharray="4,3"/>';
      svgOut += '<text x="260" y="166" text-anchor="middle" font-size="13" font-weight="700" fill="' + p.accent + '">Read Policy (' + (readPol === 'jit' ? 'JIT Query Top-K' : 'Always-Inject All') + ') → Working Prompt</text>';
      svg.innerHTML = svgOut;

      colsEl.innerHTML =
        '<div class="tier-col"><div class="tier-col-head"><span>Working Memory</span><span class="st-chip st-KEEP">' + sim.working.length + '</span></div>' +
          sim.working.map(w => '<div class="mem-pill">' + w + '</div>').join('') +
        '</div>' +
        '<div class="tier-col"><div class="tier-col-head"><span>Episodic Log</span><span class="st-chip st-OFFLOAD">' + sim.episodic.length + (sim.pendingCount ? ' · ' + sim.pendingCount + ' queued' : '') + '</span></div>' +
          sim.episodic.map(e => '<div class="mem-pill' + (e.isNew ? ' is-new' : '') + '">' + e.text + '<div class="mem-pill-meta"><span>Day ' + e.day + '</span><span>' + (e.queued ? 'Queued (End)' : 'External') + '</span></div></div>').join('') +
        '</div>' +
        '<div class="tier-col"><div class="tier-col-head"><span>Semantic Store</span><span class="st-chip ' + (sim.hasConflict ? 'st-EVICT' : 'st-KEEP') + '">' + sim.semantic.length + '</span></div>' +
          (sim.semantic.length ? sim.semantic.map(s => '<div class="mem-pill' + (s.isNew ? ' is-new' : '') + (s.stale ? ' is-stale' : '') + '">' + s.text + '<div class="mem-pill-meta"><span>Day ' + s.day + '</span><span>' + (s.stale ? 'STALE' : (s.distilled ? 'Batch Distilled' : (s.pinned ? 'Pinned' : 'TTL 30d'))) + '</span></div></div>').join('') : '<div class="mem-pill">' + (sim.pendingCount ? 'Empty (waiting for session close)' : 'Empty') + '</div>') +
        '</div>';

      statsEl.innerHTML =
        '<div class="stat ' + (sim.injectedCount <= 2 ? 'ok' : 'warn') + '"><b>' + sim.injectedCount + ' items</b><span>Injected into Active Prompt</span></div>' +
        '<div class="stat ' + (sim.noiseCount > 0 ? 'bad' : 'ok') + '"><b>' + sim.noiseCount + '</b><span>Noisy Debug Items Promoted</span></div>' +
        '<div class="stat ' + (sim.hasConflict ? 'bad' : 'ok') + '"><b>' + (sim.hasConflict ? 'CONFLICT (TS + Py)' : 'Consistent') + '</b><span>Preference Integrity</span></div>' +
        '<div class="stat ' + (sim.staleCount > 0 ? 'warn' : 'ok') + '"><b>' + (writePol === 'distill' ? sim.pendingCount + ' queued / ' + sim.distillPasses + ' runs' : sim.staleCount) + '</b><span>' + (writePol === 'distill' ? 'Batch Queue / Distill Runs' : 'Expired / Stale Items Retained') + '</span></div>';

      logEl.innerHTML = '<b>Latest Transition (Event ' + stepCount + '):</b> ' + sim.lastAction;
    }

    presets.forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.p;
      if (k === 'noisy') { writeEl.value = 'all'; readEl.value = 'always'; decayEl.value = 'append'; }
      else if (k === 'gated') { writeEl.value = 'gated'; readEl.value = 'jit'; decayEl.value = 'overwrite'; }
      else if (k === 'dream') { writeEl.value = 'distill'; readEl.value = 'jit'; decayEl.value = 'overwrite'; }
      stepCount = 6;
      render();
    }));

    [writeEl, readEl, decayEl].forEach(el => el.addEventListener('change', render));
    ev1Btn.addEventListener('click', () => { stepCount = 1; render(); });
    nextBtn.addEventListener('click', () => { stepCount = Math.min(6, stepCount + 1); render(); });
    allBtn.addEventListener('click', () => { stepCount = 6; render(); });
    resetBtn.addEventListener('click', () => {
      writeEl.value = 'gated'; readEl.value = 'jit'; decayEl.value = 'overwrite'; stepCount = 6;
      render();
    });
    window.addEventListener('learn:theme', render);
    render();
  })();

  /* ==================== CH9: STRATEGY PLAYBOOK RECOMMENDER ==================== */
  (function initCh9() {
    const horEl = document.getElementById('ch9-horizon');
    const horLbl = document.getElementById('ch9-horizon-lbl');
    const bulkY = document.getElementById('ch9-bulk-y');
    const bulkN = document.getElementById('ch9-bulk-n');
    const memY = document.getElementById('ch9-mem-y');
    const memN = document.getElementById('ch9-mem-n');
    const exactY = document.getElementById('ch9-exact-y');
    const exactN = document.getElementById('ch9-exact-n');
    const resetBtn = document.getElementById('ch9-reset');
    const recEl = document.getElementById('ch9-rec');

    const st = { horizon: 'long', bulk: true, mem: true, exact: true };

    function render() {
      horEl.value = st.horizon;
      horLbl.textContent = st.horizon === 'short' ? 'Short Q&A (1–3 turns)' : (st.horizon === 'long' ? 'Long Multi-Turn (10+ steps)' : 'Broad Explore');
      bulkY.setAttribute('aria-pressed', String(st.bulk));
      bulkN.setAttribute('aria-pressed', String(!st.bulk));
      memY.setAttribute('aria-pressed', String(st.mem));
      memN.setAttribute('aria-pressed', String(!st.mem));
      exactY.setAttribute('aria-pressed', String(st.exact));
      exactN.setAttribute('aria-pressed', String(!st.exact));

      let title = '';
      let desc = '';
      let stack = [];

      if (st.horizon === 'short') {
        title = 'Cache-Ordered Prompt + Per-Slot RAG Cap';
        desc = 'Short sessions rarely need compaction. Focus on byte-0 prefix caching (System + Tools first) and cap retrieved chunks so middle-context rot never degrades answers.';
        stack.push('Prefix order: System+Tools -> Pinned Docs -> Query/Timestamp');
      } else if (st.horizon === 'explore') {
        title = 'Sub-Agent Isolation + Progressive Disclosure (JIT)';
        desc = 'Keep bulky search traces out of the coordinator. Spawn disposable workers to inspect files and return compact structured summaries with exact file:line handles.';
        stack.push('Coordinator stays <25% window (illustrative); Workers discard noisy grep traces');
      } else {
        title = st.exact ? 'Tool Offloading + Structured Notes + Selective Compaction' : 'Tool-Result Clearing + Rolling Compaction';
        desc = st.exact
          ? 'Long sessions with exact IDs/constraints cannot rely on pure lossy summarisation. Offload raw outputs to handles, pin exact constraints outside summaries, and compact older dialogue.'
          : 'Clear stale tool results after synthesis and run periodic compaction when active tokens cross ~70% (illustrative) of usable input budget.';
        stack.push('Per-slot caps + Compaction trigger at 70% B_in (illustrative)');
      }

      if (st.bulk) stack.push('Offload tool payloads > 1,000 tok (illustrative) to artifact handles');
      if (st.mem) stack.push('3-tier memory: Importance-gated semantic store + JIT read + 30d TTL');
      else stack.push('Stateless working memory only (no cross-session drift)');

      recEl.innerHTML =
        '<div class="rec-kicker">Recommended Context Stack</div>' +
        '<div class="rec-title">' + title + '</div>' +
        '<p style="margin:0 0 8px;font-size:14px">' + desc + '</p>' +
        '<div style="font:600 12.5px var(--f-mono);color:var(--ink)">Controls: ' + stack.join(' · ') + '</div>';
    }

    horEl.addEventListener('change', () => { st.horizon = horEl.value; render(); });
    bulkY.addEventListener('click', () => { st.bulk = true; render(); });
    bulkN.addEventListener('click', () => { st.bulk = false; render(); });
    memY.addEventListener('click', () => { st.mem = true; render(); });
    memN.addEventListener('click', () => { st.mem = false; render(); });
    exactY.addEventListener('click', () => { st.exact = true; render(); });
    exactN.addEventListener('click', () => { st.exact = false; render(); });
    resetBtn.addEventListener('click', () => {
      st.horizon = 'long'; st.bulk = true; st.mem = true; st.exact = true;
      render();
    });
    render();
  })();

  /* ==================== SCROLL SPY ==================== */
  (function initScrollSpy() {
    const links = [...document.querySelectorAll('nav.rail a')];
    const mobLinks = [...document.querySelectorAll('#mob-nav a')];
    const secs = [...document.querySelectorAll('main section[id]')];
    let cur = null, tick = 0;

    function upd() {
      tick = 0;
      const line = innerHeight * 0.34;
      let act = null;
      for (const s of secs) {
        if (s.getBoundingClientRect().top <= line) act = s;
        else break;
      }
      if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 24 && secs.length) {
        act = secs[secs.length - 1];
      }
      if (act === cur) return;
      cur = act;
      const id = act ? '#' + act.id : '';
      links.forEach(l => l.classList.toggle('on', !!id && l.getAttribute('href') === id));
      mobLinks.forEach(l => l.classList.toggle('on', !!id && l.getAttribute('href') === id));
    }
    addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(upd); }, { passive: true });
    addEventListener('resize', upd);
    upd();
  })();
})();
