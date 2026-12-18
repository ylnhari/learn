(() => {
  'use strict';
  const E = window.ToolsEngine;
  const $ = id => document.getElementById(id);
  const nf = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const pc = (v, d = 0) => nf(100 * v, d) + '%';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function seg(id, opts, init, cb) {
    const box = $(id); box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = o.l;
      b.setAttribute('aria-pressed', String(o.v === init));
      b.onclick = () => { [...box.children].forEach(c => c.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); cb(o.v); };
      box.appendChild(b);
    });
  }
  function multi(id, opts, state, cb) {
    const box = $(id); box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = o.l;
      b.setAttribute('aria-pressed', String(!!state[o.v]));
      b.onclick = () => { state[o.v] = !state[o.v]; b.setAttribute('aria-pressed', String(!!state[o.v])); cb(); };
      box.appendChild(b);
    });
  }
  const stats = (id, list) => { $(id).innerHTML = list.map(s => `<div class="stat"><span>${s.l}</span><b>${s.v}</b></div>`).join(''); };
  const bars = (id, rows, maxV) => { $(id).innerHTML = rows.map(r => `<div class="hbar ${r.cls || ''}"><span>${r.l}</span><i style="width:${Math.max(1, 100 * r.v / maxV)}%"></i><b>${r.t}</b></div>`).join(''); };
  const opts = (arr, f) => arr.map(v => ({ v, l: f ? f(v) : String(v) }));

  /* 01 kinds */
  const kd = { id: 'lookup' };
  function renderKinds() {
    const k = E.KINDS.find(x => x.id === kd.id);
    $('kd-card').innerHTML = `<h3>${esc(k.name)} <span class="tag ${k.risk}">${k.risk}</span></h3><p class="mono">${esc(k.sig)}</p><p><b>Group:</b> ${k.group} · <b>Returns:</b> ${esc(k.returns)}</p>`;
    $('kd-risk').innerHTML = `<h3>Where it goes wrong</h3><p>${esc(k.fail)}</p><p><b>Guard:</b> ${esc(k.guard)}</p>`;
  }
  seg('kd-pick', E.KINDS.map(k => ({ v: k.id, l: k.name })), kd.id, v => { kd.id = v; renderKinds(); });

  /* 02 size */
  const sz = { n: 10000, d: 'list_all' };
  function renderSize() {
    const tok = E.responseTokens(sz.d, sz.n), c = E.capped(tok), budget = 100000;
    const label = { list_all: 'list_contacts() returns all', search_detailed: 'search_contacts(name, limit 5), detailed', search_concise: 'search_contacts(name, limit 5), concise' };
    const rows = ['list_all', 'search_detailed', 'search_concise'].map(d => { const t = E.responseTokens(d, sz.n); return { l: label[d], v: Math.min(t, 140000), t: nf(t) + ' tok', cls: d === sz.d ? (t > E.CAP ? 'over' : 'ok') : '' }; });
    bars('sz-bars', rows, Math.max(...rows.map(r => r.v), 1));
    stats('sz-stats', [
      { l: 'Tokens returned', v: nf(tok) },
      { l: 'Share of a 100,000-token budget', v: pc(Math.min(tok, budget) / budget, 1) },
      { l: 'Cap on a tool response (Claude Code default)', v: nf(E.CAP) },
      { l: 'Cut by the cap', v: c.truncated ? nf(tok - c.used) + ' tok' : 'nothing' }
    ]);
    $('sz-note').textContent = c.truncated
      ? 'The response exceeds the cap, so most of it is cut off and the agent may never see the person it wanted. A truncation message should tell it to filter or page.'
      : (sz.d === 'search_concise' ? 'Concise results leave room for the next step. If the agent needs an ID for a follow-up call, it can ask for the detailed form.' : 'Fits, but detailed records cost about 3 times as much as concise ones.');
  }
  seg('sz-n', opts([100, 1000, 10000], nf), sz.n, v => { sz.n = v; renderSize(); });
  seg('sz-d', [{ v: 'list_all', l: 'List everything' }, { v: 'search_detailed', l: 'Search, detailed' }, { v: 'search_concise', l: 'Search, concise' }], sz.d, v => { sz.d = v; renderSize(); });

  /* 03 errors */
  const er = { call: 'date', p: { field: false, format: false, example: false, next: false } };
  function renderErrors() {
    const c = E.BAD_CALLS[er.call], q = E.errorQuality(er.p);
    $('er-sent').textContent = c.call;
    $('er-msg').textContent = E.composeError(er.call, er.p);
    bars('er-bar', [{ l: 'Clues in the message', v: q.score, t: q.score + ' of 4', cls: q.selfCorrecting ? 'ok' : q.retryReady ? '' : 'over' }], 4);
    $('er-note').textContent = q.selfCorrecting ? 'The agent knows what was wrong, what is valid and what to do next. It can correct itself.' : q.retryReady ? 'The agent can usually fix the call, but an example or a next step would make it reliable.' : 'The agent has to guess. Expect a repeated call or a wrong fix.';
  }
  seg('er-call', [{ v: 'date', l: 'Vague date' }, { v: 'id', l: 'Empty id' }, { v: 'broad', l: 'Too broad' }], er.call, v => { er.call = v; renderErrors(); });
  multi('er-parts', [{ v: 'field', l: 'Which field' }, { v: 'format', l: 'Expected format' }, { v: 'example', l: 'An example' }, { v: 'next', l: 'Next step' }], er.p, renderErrors);

  /* 04 writes */
  const wr = { fail: 'lost', mode: 'plain' };
  function renderWrites() {
    const r = E.writeRun(wr.mode, wr.fail);
    stats('wr-stats', [
      { l: 'Starting balance', v: nf(r.start) },
      { l: 'Final balance', v: nf(r.balance) },
      { l: 'Transfers written', v: String((r.start - r.balance) / 200) },
      { l: 'Duplicate', v: r.duplicated ? 'YES' : 'no' }
    ]);
    $('wr-ledger').innerHTML = `<table class="sum"><thead><tr><th>Step</th><th>Result</th></tr></thead><tbody>${r.ledger.map(l => `<tr><td>${esc(l.t)}</td><td class="${l.dup ? 'neg' : ''}">${esc(l.note)}${l.delta ? ' · ' + nf(l.delta) : ''}${l.dup ? ' (duplicate)' : ''}</td></tr>`).join('')}</tbody></table>`;
    $('wr-note').textContent = wr.fail === 'none' ? 'No failure, so every mode gives the same result. The difference only shows when something is retried.' :
      wr.mode === 'plain' ? 'The first write landed, the reply was lost, and the retry wrote again. The customer was charged twice.' :
        wr.mode === 'key' ? 'The retry carried the same key, so the tool returned the first result instead of writing again.' :
          'A person approved the exact change once, and the execute step is idempotent, so the retry is harmless and the action is on record.';
  }
  seg('wr-fail', [{ v: 'none', l: 'Reply arrives' }, { v: 'lost', l: 'Reply lost, agent retries' }], wr.fail, v => { wr.fail = v; renderWrites(); });
  seg('wr-mode', [{ v: 'plain', l: 'Plain write' }, { v: 'key', l: 'With idempotency key' }, { v: 'approve', l: 'Propose, approve, execute' }], wr.mode, v => { wr.mode = v; renderWrites(); });

  /* 05 skills */
  const sk = { n: 50, b: 3000, x: 1 };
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
      { l: 'Metadata per skill', v: '100 tok (assumed)' }
    ]);
  }
  seg('sk-n', opts([5, 20, 50]), sk.n, v => { sk.n = v; renderSkills(); });
  seg('sk-b', opts([1000, 3000, 8000], nf), sk.b, v => { sk.b = v; renderSkills(); });
  seg('sk-x', opts([0, 1, 2]), sk.x, v => { sk.x = v; renderSkills(); });

  /* 06 choose */
  const ch = { live: false, shared: false, code: false, know: true, isolate: false };
  function renderChoose() {
    const res = E.chooseMechanism(ch);
    $('ch-out').innerHTML = res.map((r, i) => { const m = E.MECH[r.id]; return `<div class="card"><h3>${i === 0 ? 'Best fit: ' : 'Also: '}${esc(m.name)}</h3><p>${esc(r.why)}</p><p><b>Cost:</b> ${esc(m.cost)}</p></div>`; }).join('');
    const ids = new Set(res.map(r => r.id));
    $('ch-table').innerHTML = `<table class="sum"><thead><tr><th>Mechanism</th><th>What it is</th><th>Source</th></tr></thead><tbody>${Object.keys(E.MECH).map(k => `<tr${ids.has(k) ? ' style="font-weight:600"' : ''}><td>${esc(E.MECH[k].name)}</td><td>${esc(E.MECH[k].what)}</td><td>${esc(E.MECH[k].src)}</td></tr>`).join('')}</tbody></table>`;
  }
  const yn = (id, key) => seg(id, [{ v: false, l: 'No' }, { v: true, l: 'Yes' }], ch[key], v => { ch[key] = v; renderChoose(); });
  yn('ch-live', 'live'); yn('ch-shared', 'shared'); yn('ch-code', 'code'); yn('ch-know', 'know'); yn('ch-iso', 'isolate');

  /* 07 registry */
  const rg = { n: 500, role: 'support', mode: 'all' };
  const TOOLS = [['crm_search', 1, 1, 1], ['crm_update', 1, 0, 1], ['kb_search', 1, 1, 1], ['ticket_create', 1, 0, 1], ['metrics_query', 0, 1, 1], ['sql_readonly', 0, 1, 1], ['refund_issue', 0, 0, 1], ['user_admin', 0, 0, 1], ['logs_search', 0, 1, 1], ['report_export', 0, 1, 1], ['deploy_trigger', 0, 0, 1], ['audit_read', 0, 0, 1]];
  function renderRegistry() {
    const idx = { support: 1, analyst: 2, admin: 3 }[rg.role];
    $('rg-chips').innerHTML = TOOLS.map(t => { const allowed = !!t[idx]; const show = rg.mode === 'all' || allowed; return `<span class="chip ${show ? (allowed ? 'on' : '') : 'off'} ${rg.mode === 'deferred' && allowed ? 'def' : ''}" title="${allowed ? 'allowed' : 'not allowed'}">${t[0]}</span>`; }).join('');
    const tok = E.visibleTokens(rg.n, rg.role, rg.mode), full = E.visibleTokens(rg.n, rg.role, 'all');
    stats('rg-stats', [
      { l: 'Tool schemas in context', v: nf(tok) + ' tok' },
      { l: 'Showing every tool', v: nf(full) + ' tok' },
      { l: 'Reduction', v: pc(1 - tok / full, 0) },
      { l: 'Tools this role may call', v: nf(Math.round(rg.n * E.ROLE_SHARE[rg.role])) }
    ]);
    $('rg-note').textContent = rg.mode === 'all' ? 'The model sees tools it may not call. Some will be called anyway and refused, and the list is long enough to blur the choices.' :
      rg.mode === 'entitled' ? 'The list is cut to what this caller may use, in code. Hiding a tool is for focus; the tool itself must still check access.' :
        'Only a search step is listed. The model asks for tools by need and loads a handful (assumed five), so the rest cost nothing this turn.';
  }
  seg('rg-n', opts([12, 100, 500]), rg.n, v => { rg.n = v; renderRegistry(); });
  seg('rg-role', [{ v: 'support', l: 'Support agent' }, { v: 'analyst', l: 'Analyst' }, { v: 'admin', l: 'Admin' }], rg.role, v => { rg.role = v; renderRegistry(); });
  seg('rg-mode', [{ v: 'all', l: 'All tools' }, { v: 'entitled', l: 'Only entitled' }, { v: 'deferred', l: 'Entitled, loaded on demand' }], rg.mode, v => { rg.mode = v; renderRegistry(); });

  renderKinds(); renderSize(); renderErrors(); renderWrites(); renderSkills(); renderChoose(); renderRegistry();

  const links = [...document.querySelectorAll('#rail a')], secs = links.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach(s => io.observe(s));
  }
})();
