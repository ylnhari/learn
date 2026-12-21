(() => {
  'use strict';
  const E = window.ToolsEngine;
  const $ = id => document.getElementById(id);
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (v, d = 0) => nf(100 * v, d) + '%';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const segSync = {};
  function seg(id, opts, init, cb) {
    const box = $(id); box.innerHTML = '';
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
    const box = $(id); box.innerHTML = '';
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
    $(id).innerHTML = list.map(s => `<div class="stat"><span>${s.l}</span><b>${s.v}</b></div>`).join('');
  };

  const bars = (id, rows, maxV) => {
    const denom = maxV > 0 ? maxV : 1;
    $(id).innerHTML = rows.map(r => {
      const w = r.v <= 0 ? 0 : Math.min(100, (100 * r.v) / denom);
      const cls = r.v <= 0 ? 'zero' : '';
      return `<div class="hbar ${r.cls || ''}"><span class="hbar-lbl">${esc(r.l)}</span><span class="hbar-track"><i class="${cls}" style="width:${w.toFixed(4)}%"></i></span><b>${esc(r.t)}</b></div>`;
    }).join('');
  };

  const opts = (arr, f) => arr.map(v => ({ v, l: f ? f(v) : String(v) }));

  /* 01 kinds + typed inputs */
  const KD_DEFAULT = { id: 'lookup', tiPreset: 'valid' };
  const kd = { id: KD_DEFAULT.id, tiPreset: KD_DEFAULT.tiPreset };

  function renderKinds() {
    const k = E.KINDS.find(x => x.id === kd.id);
    $('kd-card').innerHTML = `<h3>${esc(k.name)} <span class="tag ${k.risk}">${k.risk}</span></h3><p class="mono">${esc(k.sig)}</p><p><b>Group:</b> ${esc(k.group)} · <b>Returns:</b> ${esc(k.returns)}</p>`;
    $('kd-risk').innerHTML = `<h3>Where it goes wrong</h3><p>${esc(k.fail)}</p><p><b>Guard:</b> ${esc(k.guard)}</p>`;
  }

  function renderSchemaValidator() {
    const out = $('ti-result');
    let parsed;
    try {
      parsed = JSON.parse($('ti-input').value);
    } catch (err) {
      out.className = 'verdict fail';
      out.textContent = 'Invalid JSON: ' + err.message;
      return;
    }
    const res = E.validateToolInput(parsed);
    if (res.valid) {
      out.className = 'verdict pass';
      out.textContent = 'Valid: matches strict schema (all required fields present, enum ok, no extra keys).';
    } else {
      out.className = 'verdict fail';
      out.textContent = 'Rejected: ' + res.errors.join(' ');
    }
  }

  function applyToolPreset(key) {
    kd.tiPreset = key;
    $('ti-input').value = JSON.stringify(E.TOOL_INPUT_PRESETS[key], null, 2);
    renderSchemaValidator();
  }

  $('ti-schema').textContent = JSON.stringify(E.STRICT_TOOL_SCHEMA, null, 2);
  seg('kd-pick', E.KINDS.map(k => ({ v: k.id, l: k.name })), kd.id, v => { kd.id = v; renderKinds(); });
  seg('ti-presets', [
    { v: 'valid', l: 'Valid call' },
    { v: 'bad_enum', l: 'Bad enum' },
    { v: 'missing', l: 'Missing required' },
    { v: 'extra', l: 'Extra key' }
  ], kd.tiPreset, applyToolPreset);
  $('ti-input').addEventListener('input', () => {
    kd.tiPreset = '';
    segSync['ti-presets']('');
    renderSchemaValidator();
  });

  /* 02 size */
  const SZ_DEFAULT = { n: 10000, d: 'list_all' };
  const sz = { ...SZ_DEFAULT };

  function renderSize() {
    const tok = E.responseTokens(sz.d, sz.n);
    const c = E.capped(tok);
    const label = {
      list_all: 'list_contacts() returns all',
      search_detailed: `search_contacts(name, limit ${E.DEFAULT_K}), detailed`,
      search_concise: `search_contacts(name, limit ${E.DEFAULT_K}), concise`
    };
    const rows = ['list_all', 'search_detailed', 'search_concise'].map(d => {
      const t = E.responseTokens(d, sz.n);
      return { l: label[d], v: t, t: nf(t) + ' tok', cls: d === sz.d ? (t > E.CAP ? 'over' : 'ok') : '' };
    });
    const maxAll = Math.max(...rows.map(r => r.v), 1);
    bars('sz-bars', rows, maxAll);

    const detTok = E.responseTokens('search_detailed', sz.n);
    const conTok = E.responseTokens('search_concise', sz.n);
    const kShown = Math.min(sz.n, E.DEFAULT_K);
    const recRatio = E.TOK.detailed / E.TOK.concise;
    const totalRatio = detTok / conTok;
    $('sz-zoom-lbl').textContent = `Zoomed: search designs only (not to list_all scale · ${nf(kShown)} results + ${nf(E.TOK.hint)} tok hint)`;
    bars('sz-zoom', [
      { l: label.search_detailed, v: detTok, t: nf(detTok) + ' tok', cls: sz.d === 'search_detailed' ? (detTok > E.CAP ? 'over' : 'ok') : '' },
      { l: label.search_concise, v: conTok, t: nf(conTok) + ' tok', cls: sz.d === 'search_concise' ? (conTok > E.CAP ? 'over' : 'ok') : '' }
    ], Math.max(detTok, conTok, 1));

    stats('sz-stats', [
      { l: 'Tokens returned', v: nf(tok) },
      { l: `Share of a ${nf(E.BUDGET_TOK)}-token budget (assumed)`, v: pc(tok / E.BUDGET_TOK, 1) },
      { l: 'Cap on a tool response (Claude Code default)', v: nf(E.CAP) },
      { l: 'Cut by the cap', v: c.truncated ? nf(tok - c.used) + ' tok' : 'nothing' }
    ]);

    $('sz-note').textContent = c.truncated
      ? `The response exceeds the ${nf(E.CAP)}-token cap (${pc(tok / E.BUDGET_TOK, 1)} of the assumed ${nf(E.BUDGET_TOK)}-token budget), so most of it is cut off and the agent may never see the person it wanted. A truncation message should tell it to filter or page.`
      : (sz.d === 'search_concise'
        ? `Concise results leave room for the next step. Detailed is ${nf(recRatio, 2)}× per record (${E.TOK.detailed} vs ${E.TOK.concise} tok) and ${nf(totalRatio, 2)}× per ${kShown}-result response with the assumed ${E.TOK.hint}-token hint (${nf(detTok)} vs ${nf(conTok)} tok).`
        : `Fits under the cap, but detailed is ${nf(recRatio, 2)}× per record (${E.TOK.detailed} vs ${E.TOK.concise} tok) and ${nf(totalRatio, 2)}× per ${kShown}-result response with the assumed ${E.TOK.hint}-token hint (${nf(detTok)} vs ${nf(conTok)} tok).`);
  }

  seg('sz-n', opts([100, 1000, 10000], nf), sz.n, v => { sz.n = v; renderSize(); });
  seg('sz-d', [
    { v: 'list_all', l: 'List everything' },
    { v: 'search_detailed', l: 'Search, detailed' },
    { v: 'search_concise', l: 'Search, concise' }
  ], sz.d, v => { sz.d = v; renderSize(); });

  /* 03 errors */
  const ER_DEFAULT = { call: 'date', p: { field: false, format: false, example: false, next: false } };
  const er = { call: ER_DEFAULT.call, p: { ...ER_DEFAULT.p } };

  function renderErrors() {
    const c = E.BAD_CALLS[er.call];
    const q = E.errorQuality(er.p);
    $('er-sent').textContent = c.call;
    $('er-msg').textContent = E.composeError(er.call, er.p);
    bars('er-bar', [{
      l: 'Clues in the message',
      v: q.score,
      t: q.score + ' of 4',
      cls: q.selfCorrecting ? 'ok' : q.retryReady ? '' : 'over'
    }], 4);
    $('er-note').textContent = q.selfCorrecting
      ? 'The agent knows what was wrong, what is valid and what to do next. It can correct itself.'
      : q.retryReady
        ? 'The agent can usually fix the call, but an example or a next step would make it reliable.'
        : 'The agent has to guess. Expect a repeated call or a wrong fix.';
  }

  seg('er-call', [
    { v: 'date', l: 'Vague date' },
    { v: 'id', l: 'Empty id' },
    { v: 'broad', l: 'Too broad' }
  ], er.call, v => { er.call = v; renderErrors(); });
  multi('er-parts', [
    { v: 'field', l: 'Which field' },
    { v: 'format', l: 'Expected format' },
    { v: 'example', l: 'An example' },
    { v: 'next', l: 'Next step' }
  ], er.p, renderErrors);

  /* 04 writes */
  const WR_DEFAULT = { fail: 'lost', mode: 'plain' };
  const wr = { ...WR_DEFAULT };

  function renderWrites() {
    const r = E.writeRun(wr.mode, wr.fail);
    stats('wr-stats', [
      { l: 'Starting balance', v: nf(r.start) },
      { l: 'Final balance', v: nf(r.balance) },
      { l: 'Transfers written', v: String((r.start - r.balance) / E.WRITE_AMOUNT) },
      { l: 'Duplicate', v: r.duplicated ? 'YES' : 'no' }
    ]);
    $('wr-ledger').innerHTML = `<table class="sum"><thead><tr><th>Step</th><th>Result</th></tr></thead><tbody>${r.ledger.map(l => `<tr><td>${esc(l.t)}</td><td class="${l.dup ? 'neg' : ''}">${esc(l.note)}${l.delta ? ' · ' + nf(l.delta) : ''}${l.dup ? ' (duplicate)' : ''}</td></tr>`).join('')}</tbody></table>`;
    $('wr-note').textContent = wr.fail === 'none'
      ? 'No failure, so every mode gives the same result. The difference only shows when something is retried.'
      : wr.mode === 'plain'
        ? 'The first write landed, the reply was lost, and the retry wrote again. The customer was charged twice.'
        : wr.mode === 'key'
          ? 'The retry carried the same key, so the tool returned the first result instead of writing again.'
          : 'A person approved the exact change once, and the execute step is idempotent, so the retry is harmless and the action is on record.';
  }

  seg('wr-fail', [
    { v: 'none', l: 'Reply arrives' },
    { v: 'lost', l: 'Reply lost, agent retries' }
  ], wr.fail, v => { wr.fail = v; renderWrites(); });
  seg('wr-mode', [
    { v: 'plain', l: 'Plain write' },
    { v: 'key', l: 'With idempotency key' },
    { v: 'approve', l: 'Propose, approve, execute' }
  ], wr.mode, v => { wr.mode = v; renderWrites(); });

  /* 05 skills */
  const SK_DEFAULT = { n: 50, b: 3000, x: 1 };
  const sk = { ...SK_DEFAULT };

  function renderSkills() {
    const c = E.skillCost(sk.n, sk.b, sk.x);
    bars('sk-bars', [
      { l: 'Everything in the prompt', v: c.eager, t: nf(c.eager) + ' tok', cls: 'over' },
      { l: 'Skills idle (names only)', v: c.idle, t: nf(c.idle) + ' tok', cls: 'ok' },
      { l: 'One skill triggered', v: c.triggered, t: nf(c.triggered) + ' tok', cls: 'ok' }
    ], c.eager);
    stats('sk-stats', [
      { l: 'Idle cost per turn', v: nf(c.idle) + ' tok' },
      { l: 'One skill used', v: nf(c.triggered) + ' tok' },
      { l: 'Saved versus everything inline', v: pc(c.saved, 0) },
      { l: 'Metadata / extra file (assumed)', v: `${nf(E.SKILL_META_TOK)} / ${nf(E.SKILL_EXTRA_TOK)} tok` }
    ]);
  }

  seg('sk-n', opts([5, 20, 50]), sk.n, v => { sk.n = v; renderSkills(); });
  seg('sk-b', opts([1000, 3000, 8000], nf), sk.b, v => { sk.b = v; renderSkills(); });
  seg('sk-x', opts([0, 1, 2]), sk.x, v => { sk.x = v; renderSkills(); });

  /* 06 choose */
  const CH_DEFAULT = { live: false, shared: false, code: false, know: true, isolate: false };
  const ch = { ...CH_DEFAULT };

  function renderChoose() {
    const res = E.chooseMechanism(ch);
    $('ch-out').innerHTML = res.map((r, i) => {
      const m = E.MECH[r.id];
      return `<div class="card"><h3>${i === 0 ? 'Best fit: ' : 'Also: '}${esc(m.name)}</h3><p>${esc(r.why)}</p><p><b>Cost:</b> ${esc(m.cost)}</p></div>`;
    }).join('');
    const ids = new Set(res.map(r => r.id));
    $('ch-table').innerHTML = `<table class="sum"><thead><tr><th>Mechanism</th><th>What it is</th><th>Source</th></tr></thead><tbody>${Object.keys(E.MECH).map(k => `<tr class="${ids.has(k) ? 'picked' : ''}"><td>${esc(E.MECH[k].name)}</td><td>${esc(E.MECH[k].what)}</td><td>${esc(E.MECH[k].src)}</td></tr>`).join('')}</tbody></table>`;
  }

  const yn = (id, key) => seg(id, [{ v: false, l: 'No' }, { v: true, l: 'Yes' }], ch[key], v => { ch[key] = v; renderChoose(); });
  yn('ch-live', 'live');
  yn('ch-shared', 'shared');
  yn('ch-code', 'code');
  yn('ch-know', 'know');
  yn('ch-iso', 'isolate');

  /* 07 registry */
  const RG_DEFAULT = { n: 500, role: 'support', mode: 'all' };
  const rg = { ...RG_DEFAULT };
  // 12 sample tools matching ROLE_SHARE counts at n=12: support 3 (25%), analyst 5 (round(12*0.4)=5), admin 12 (100%).
  const TOOLS = [
    ['crm_search', 1, 1, 1],
    ['crm_update', 0, 0, 1],
    ['kb_search', 1, 1, 1],
    ['ticket_create', 1, 0, 1],
    ['metrics_query', 0, 1, 1],
    ['sql_readonly', 0, 1, 1],
    ['refund_issue', 0, 0, 1],
    ['user_admin', 0, 0, 1],
    ['logs_search', 0, 1, 1],
    ['report_export', 0, 0, 1],
    ['deploy_trigger', 0, 0, 1],
    ['audit_read', 0, 0, 1]
  ];

  function renderRegistry() {
    const idx = { support: 1, analyst: 2, admin: 3 }[rg.role];
    $('rg-chips').innerHTML = TOOLS.map(t => {
      const allowed = !!t[idx];
      const show = rg.mode === 'all' || allowed;
      return `<span class="chip ${show ? (allowed ? 'on' : '') : 'off'} ${rg.mode === 'deferred' && allowed ? 'def' : ''}" title="${allowed ? 'allowed' : 'not allowed'}">${t[0]}</span>`;
    }).join('');
    const tok = E.visibleTokens(rg.n, rg.role, rg.mode);
    const full = E.visibleTokens(rg.n, rg.role, 'all');
    const share = E.ROLE_SHARE[rg.role];
    const entitledCount = Math.round(rg.n * share);
    const loadedCount = Math.min(E.DEFERRED_LOAD_K, entitledCount);
    stats('rg-stats', [
      { l: 'Tool schemas in context', v: nf(tok) + ' tok' },
      { l: 'Showing every tool', v: nf(full) + ' tok' },
      { l: 'Reduction', v: pc(1 - tok / full, 0) },
      { l: `Tools this role may call (${pc(share, 0)} share)`, v: nf(entitledCount) }
    ]);
    $('rg-note').textContent = rg.mode === 'all'
      ? `The model sees all ${nf(rg.n)} tool schemas (${nf(E.SCHEMA_TOK)} tok each, assumed), including tools it may not call. Some will be called anyway and refused, and the list blurs the choices.`
      : rg.mode === 'entitled'
        ? `The list is cut in code to the ${nf(entitledCount)} entitled tools (${pc(share, 0)} of ${nf(rg.n)}, rounded). Hiding a tool is for focus; the tool itself must still check access.`
        : `Only the search tool (${nf(E.SEARCH_TOOL_TOK)} tok, assumed) starts loaded. The model loads up to ${E.DEFERRED_LOAD_K} entitled tools on demand (${nf(loadedCount)} × ${nf(E.SCHEMA_TOK)} + ${nf(E.SEARCH_TOOL_TOK)} = ${nf(tok)} tok).`;
  }

  seg('rg-n', opts([12, 100, 500]), rg.n, v => { rg.n = v; renderRegistry(); });
  seg('rg-role', [
    { v: 'support', l: 'Support agent' },
    { v: 'analyst', l: 'Analyst' },
    { v: 'admin', l: 'Admin' }
  ], rg.role, v => { rg.role = v; renderRegistry(); });
  seg('rg-mode', [
    { v: 'all', l: 'All tools' },
    { v: 'entitled', l: 'Only entitled' },
    { v: 'deferred', l: 'Entitled, loaded on demand' }
  ], rg.mode, v => { rg.mode = v; renderRegistry(); });

  /* Resets */
  const resetters = {
    kinds() {
      kd.id = KD_DEFAULT.id;
      segSync['kd-pick'](kd.id);
      renderKinds();
      segSync['ti-presets'](KD_DEFAULT.tiPreset);
      applyToolPreset(KD_DEFAULT.tiPreset);
    },
    size() {
      Object.assign(sz, SZ_DEFAULT);
      segSync['sz-n'](sz.n);
      segSync['sz-d'](sz.d);
      renderSize();
    },
    errors() {
      er.call = ER_DEFAULT.call;
      Object.assign(er.p, ER_DEFAULT.p);
      segSync['er-call'](er.call);
      multiSync['er-parts'](er.p);
      renderErrors();
    },
    writes() {
      Object.assign(wr, WR_DEFAULT);
      segSync['wr-fail'](wr.fail);
      segSync['wr-mode'](wr.mode);
      renderWrites();
    },
    skills() {
      Object.assign(sk, SK_DEFAULT);
      segSync['sk-n'](sk.n);
      segSync['sk-b'](sk.b);
      segSync['sk-x'](sk.x);
      renderSkills();
    },
    choose() {
      Object.assign(ch, CH_DEFAULT);
      segSync['ch-live'](ch.live);
      segSync['ch-shared'](ch.shared);
      segSync['ch-code'](ch.code);
      segSync['ch-know'](ch.know);
      segSync['ch-iso'](ch.isolate);
      renderChoose();
    },
    registry() {
      Object.assign(rg, RG_DEFAULT);
      segSync['rg-n'](rg.n);
      segSync['rg-role'](rg.role);
      segSync['rg-mode'](rg.mode);
      renderRegistry();
    }
  };

  document.querySelectorAll('.btn-reset[data-reset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.reset;
      if (resetters[key]) resetters[key]();
    });
  });

  $('reset-all').addEventListener('click', () => {
    Object.values(resetters).forEach(fn => fn());
  });

  /* Initial render */
  renderKinds();
  applyToolPreset(KD_DEFAULT.tiPreset);
  renderSize();
  renderErrors();
  renderWrites();
  renderSkills();
  renderChoose();
  renderRegistry();

  const links = [...document.querySelectorAll('#rail a')];
  const secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
})();
