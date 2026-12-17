/* UI for the synthetic field catalog. All scores and metrics come from engine.js. */
(() => {
'use strict';

const H = window.Hybrid;
const $ = id => document.getElementById(id);
const num = id => Number($(id).value);
const fmt = (x, n = 3) => x.toFixed(n);
const pct = x => `${fmt(x * 100, 1)}%`;
const doc = id => H.docs[id - 1];
const gradeNames = ['irrelevant', 'related', 'useful', 'ideal'];
const esc = s => String(s).replace(/[&<>"']/g, x => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[x]));
const set = (id, html) => { $(id).innerHTML = html; };
const stat = (label, value) => `<div class="stat"><span>${label}</span><b>${value}</b></div>`;
const svgNS = 'http://www.w3.org/2000/svg';
const svgText = (x, y, value, anchor = 'start', cls = '') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ''}>${esc(value)}</text>`;

const docOptions = H.docs
  .map(d => `<option value="${d.id}">${d.key} · ${esc(d.title)}</option>`)
  .join('');
set('document', docOptions);
set('vector-doc', docOptions);
set('query', H.queries.map((q, i) => `<option value="${i}">${esc(q.slice)} · ${esc(q.text)}</option>`).join(''));

let activeTerm = '';
let selected = 1;
let vectorDoc = 1;
let postingDoc = 1;
let frontierKey = '';
let frontierRows = [];

const retrieval = () => H.retrieve(num('query'), num('k1'), num('b'));
const fused = r => H.fuse(r, $('mode').value, num('c'), num('alpha'), num('depth'));

function highlightToken(text, token) {
  if (!token) return esc(text);
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^a-z0-9-])(${escaped})(?=$|[^a-z0-9-])`, 'gi');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    out += esc(text.slice(last, m.index + m[1].length));
    out += `<mark>${esc(m[2])}</mark>`;
    last = re.lastIndex;
  }
  out += esc(text.slice(last));
  return out;
}

function hitButton(id, rank, score) {
  const g = H.grade(num('query'), id);
  return `<button type="button" class="hit${id === selected ? ' selected' : ''}" data-doc="${id}" data-scope="search" aria-pressed="${id === selected}">` +
    `<span class="title">${rank}. ${esc(doc(id).title)}</span>` +
    `<span class="score">${doc(id).key} · score ${fmt(score, 6)}</span>` +
    `<span class="grade">Authored grade ${g} · ${gradeNames[g]}</span>` +
    `</button>`;
}

function bm25Breakdown(docId) {
  const d = doc(docId);
  const k1 = num('k1');
  const b = num('b');
  const terms = retrieval().terms;
  const length = H.normLength(d.tokens.length);
  const norm = H.lengthNorm(d.tokens.length, k1, b);
  const contributions = terms.map(t => ({
    t,
    tf: d.tf[t] || 0,
    df: (H.postings[t] || []).length,
    score: H.termScore(d.tf[t] || 0, (H.postings[t] || []).length, d.tokens.length, k1, b)
  }));
  const total = contributions.reduce((s, x) => s + x.score, 0);
  return { d, k1, b, length, norm, contributions, total };
}

function renderTermRows(bd) {
  return bd.contributions.map(x => {
    const idf = H.termIdf(x.df);
    const widthPct = bd.total > 0 ? (100 * x.score / bd.total) : 0;
    const eq = x.tf
      ? `${fmt(idf, 6)} × ${x.tf} / (${x.tf} + ${fmt(bd.norm, 6)})`
      : 'No match in document';
    return `<div class="termrow"><b>${esc(x.t)}</b> <span class="muted">· df ${x.df} · tf ${x.tf} · IDF ${fmt(idf, 6)}</span>` +
      `<div class="bar" aria-hidden="true"><i style="width:${widthPct.toFixed(2)}%"></i></div>` +
      `<div class="mono">${eq} → <b>${fmt(x.score, 6)}</b></div></div>`;
  }).join('');
}

function renderSearch() {
  const qi = num('query');
  const q = H.queries[qi];
  const r = retrieval();
  const hybrid = fused(r);

  set('query-summary',
    `<b>${esc(q.slice)}</b> · Query: “${esc(q.text)}”<br>` +
    `Target ${doc(q.target).key} (${esc(doc(q.target).title)}) ranks: ` +
    [['BM25', r.sparse], ['Dense', r.dense], ['Hybrid', hybrid]].map(([name, list]) => {
      const rank = list.findIndex(d => d.id === q.target);
      return `${name} <b>${rank < 0 ? 'absent' : `#${rank + 1}`}</b>`;
    }).join(' · ')
  );

  set('rankings', [['BM25', r.sparse], ['Dense cosine', r.dense], ['Hybrid', hybrid]]
    .map(([name, list]) =>
      `<div class="rankcol"><h3>${name}</h3>${list.slice(0, 3).map((x, i) => hitButton(x.id, i + 1, x.score)).join('') || '<p class="muted">No matching tokens.</p>'}</div>`
    ).join('')
  );

  const bd = bm25Breakdown(selected);
  const g = H.grade(qi, selected);
  const cos = H.cosine(q.v, bd.d.vector);
  set('query-inspector',
    `<div class="inspector-head">` +
      `<h4>Selected: ${bd.d.key} · ${esc(bd.d.title)}</h4>` +
      `<button type="button" class="btn-sm" data-jump="bm25">Open in Ch 03 BM25 Lab ↓</button>` +
    `</div>` +
    `<p class="docbody" style="margin:6px 0">${esc(bd.d.body)}</p>` +
    `<p class="mono" style="margin:6px 0;font-size:12.5px">` +
      `Group: ${esc(bd.d.category)} · Authored grade: ${g} (${gradeNames[g]}) · ` +
      `BM25 total: <b>${fmt(bd.total, 6)}</b> · Dense cosine: <b>${fmt(cos, 6)}</b>` +
    `</p>` +
    `<div class="termrows">${renderTermRows(bd)}</div>`
  );
}

function renderPostings(rebuild = false) {
  const terms = retrieval().terms;
  if (rebuild || !terms.includes(activeTerm)) {
    activeTerm = terms[0];
    set('term', terms.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join(''));
  }
  $('term').value = activeTerm;
  const ids = H.postings[activeTerm] || [];
  if (ids.length && !ids.includes(postingDoc)) postingDoc = ids[0];

  const idf = H.termIdf(ids.length);
  set('posting-summary',
    `Token “${esc(activeTerm)}” → df = ${ids.length} of ${H.docs.length} documents.<br>` +
    `IDF = ln(1 + (${H.docs.length} − ${ids.length} + 0.5) / (${ids.length} + 0.5)) = <b>${fmt(idf, 6)}</b>`
  );

  set('posting-list',
    ids.map(id =>
      `<button type="button" class="${id === postingDoc ? 'selected' : ''}" data-posting="${id}" aria-pressed="${id === postingDoc}" aria-label="Preview ${esc(doc(id).title)}">${doc(id).key} · tf ${doc(id).tf[activeTerm]}</button>`
    ).join('') || '<p class="muted">No postings. This token reaches zero documents.</p>'
  );

  if (!ids.length) {
    set('posting-preview',
      `<div class="inspector-head"><h4>No matching documents</h4></div>` +
      `<p class="muted" style="margin:4px 0">Token <code>${esc(activeTerm)}</code> does not appear in any title or body across the 48-document catalog, so sparse BM25 assigns zero score to every document for this term.</p>`
    );
  } else {
    const pd = doc(postingDoc);
    const g = H.grade(num('query'), pd.id);
    set('posting-preview',
      `<div class="inspector-head">` +
        `<h4>Posting preview: ${pd.key} · ${highlightToken(pd.title, activeTerm)}</h4>` +
        `<button type="button" class="btn-sm" data-jump-doc="${pd.id}">Inspect in Ch 03 BM25 Lab ↓</button>` +
      `</div>` +
      `<p class="docbody" style="margin:6px 0">${highlightToken(pd.body, activeTerm)}</p>` +
      `<p class="mono" style="margin:4px 0;font-size:12.5px">tf(“${esc(activeTerm)}”) = ${pd.tf[activeTerm]} · doc length = ${pd.tokens.length} tokens · authored grade = ${g} (${gradeNames[g]})</p>`
    );
  }
}

function renderBM25() {
  const bd = bm25Breakdown(selected);
  const g = H.grade(num('query'), selected);
  $('document').value = selected;
  $('k1-out').value = fmt(bd.k1, 1);
  $('b-out').value = fmt(bd.b, 2);

  set('document-text',
    `<h3>${esc(bd.d.title)}</h3><p>${esc(bd.d.body)}</p>` +
    `<p class="muted">${bd.d.key} · ${esc(bd.d.category)} · authored relevance: ${g} (${gradeNames[g]})</p>`
  );

  set('bm25-math',
    `<span class="badge t-computed">Computed</span> ` +
    `Tokens = ${bd.d.tokens.length}; decoded length = ${bd.length}; average = ${fmt(H.avg)}.<br>` +
    `Length norm = ${fmt(bd.k1, 1)} × (1 − ${fmt(bd.b, 2)} + ${fmt(bd.b, 2)} × ${bd.length} / ${fmt(H.avg)}) = ${fmt(bd.norm, 6)}.<br>` +
    `BM25 = ${bd.contributions.map(x => fmt(x.score, 6)).join(' + ')} = <b>${fmt(bd.total, 6)}</b>`
  );

  set('term-contributions', renderTermRows(bd));
}

function renderDense() {
  $('vector-doc').value = vectorDoc;
  const q = H.queries[num('query')].v;
  const d = doc(vectorDoc).vector;

  set('vectors', H.axes.map((axis, i) =>
    `<div class="dimension"><b>${axis}</b>` +
    `<p>Query ${fmt(q[i], 4)}</p><div class="bar"><i style="width:${(q[i] / 1.1 * 100).toFixed(2)}%"></i></div>` +
    `<p>Doc ${fmt(d[i], 4)}</p><div class="bar d"><i style="width:${(d[i] / 1.1 * 100).toFixed(2)}%"></i></div>` +
    `</div>`
  ).join(''));

  const dot = q.reduce((s, x, i) => s + x * d[i], 0);
  set('cosine-math',
    `<span class="badge t-computed">Computed · ${doc(vectorDoc).key}</span><br>` +
    `dot(query, doc) = ${q.map((x, i) => fmt(x * d[i], 4)).join(' + ')} = ${fmt(dot, 6)}<br>` +
    `Cosine = ${fmt(dot, 6)} / (${fmt(Math.hypot(...q), 6)} × ${fmt(Math.hypot(...d), 6)}) = <b>${fmt(H.cosine(q, d), 6)}</b><br>` +
    `Coordinates above are rounded to 4 decimals; cosine uses the full float values.`
  );
}

function renderOverlap() {
  const r = retrieval();
  const k = num('overlap');
  const a = r.sparse.slice(0, k).map(x => x.id);
  const b = r.dense.slice(0, k).map(x => x.id);
  const common = a.filter(x => b.includes(x));
  const onlyA = a.filter(x => !b.includes(x));
  const onlyB = b.filter(x => !a.includes(x));
  const union = [...new Set([...a, ...b])];
  const relevant = ids => ids.filter(id => H.grade(num('query'), id) > 0).length;

  set('overlap-stats',
    stat('Shared documents', common.length) +
    stat('Sparse-only relevant', relevant(onlyA)) +
    stat('Dense-only relevant', relevant(onlyB))
  );
  set('overlap-math',
    `Computed Jaccard overlap = |intersection| / |union| = ${common.length} / ${union.length} = <b>${fmt(union.length ? common.length / union.length : 0)}</b>.<br>` +
    `Relevant in union = ${relevant(union)} of ${Object.keys(H.queries[num('query')].labels).length} authored positives.`
  );
  set('overlap-docs',
    [['Shared', common], ['Sparse only', onlyA], ['Dense only', onlyB]]
      .map(([name, ids]) => `<p><b>${name}:</b> ${ids.map(id => doc(id).key).join(', ') || 'none'}</p>`)
      .join('')
  );
}

function renderBump(list) {
  const svg = $('bump');
  const shown = list.slice(0, 5);
  const max = num('depth');
  const y = rank => 60 + (rank - 1) / Math.max(1, max - 1) * 222;

  if (!svg.querySelector('.bump-base')) {
    svg.innerHTML =
      `<g class="bump-base">` +
        `${svgText(56, 24, 'Sparse', 'middle')}` +
        `${svgText(300, 24, 'Fused (top 5)', 'middle')}` +
        `${svgText(544, 24, 'Dense', 'middle')}` +
        `<path d="M56 44V290 M300 44V290 M544 44V290" stroke="var(--site-line)"/>` +
        `${svgText(42, 64, '#1', 'end', 'svg-muted')}` +
        `<text class="depth-tick svg-muted" x="42" y="286" text-anchor="end">#${max}</text>` +
        `${svgText(558, 64, '#1', 'start', 'svg-muted')}` +
        `<text class="depth-tick svg-muted" x="558" y="286" text-anchor="start">#${max}</text>` +
        `${svgText(42, 322, '—', 'end', 'svg-muted')}` +
        `${svgText(558, 322, '—', 'start', 'svg-muted')}` +
      `</g><g class="ribbons"></g>`;
  } else {
    svg.querySelectorAll('.depth-tick').forEach(el => { el.textContent = `#${max}`; });
  }

  const group = svg.querySelector('.ribbons');
  const keep = new Set();

  shown.forEach((d, i) => {
    keep.add(String(d.id));
    let g = group.querySelector(`[data-ribbon="${d.id}"]`);
    if (!g) {
      g = document.createElementNS(svgNS, 'g');
      g.classList.add('ribbon-node');
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.dataset.ribbon = d.id;
      g.dataset.fusionDoc = d.id;
      g.innerHTML = '<path/><path/><circle/><circle/><rect/><text/>';
      group.appendChild(g);
    }

    const cy = 62 + i * 48;
    const isSel = d.id === selected;
    const sTxt = d.ranks[0] ? `S${d.ranks[0]}` : 'S—';
    const dTxt = d.ranks[1] ? `D${d.ranks[1]}` : 'D—';
    g.setAttribute('aria-label', `Fused rank ${i + 1}: ${doc(d.id).key} ${doc(d.id).title}, Sparse ${d.ranks[0] ?? 'absent'}, Dense ${d.ranks[1] ?? 'absent'}`);
    g.setAttribute('aria-pressed', String(isSel));

    const paths = g.querySelectorAll('path');
    const circles = g.querySelectorAll('circle');
    [0, 1].forEach(j => {
      const sx = j ? 544 : 56;
      const ex = j ? 418 : 182;
      const sy = d.ranks[j] ? y(d.ranks[j]) : 318;
      paths[j].setAttribute('d', `M${sx} ${sy} C${j ? 480 : 120} ${sy},${j ? 460 : 140} ${cy},${ex} ${cy}`);
      paths[j].setAttribute('fill', 'none');
      paths[j].setAttribute('stroke', j ? 'var(--dense)' : 'var(--sparse)');
      paths[j].setAttribute('stroke-width', isSel ? '3.2' : '2');
      paths[j].setAttribute('stroke-dasharray', d.ranks[j] ? '' : '4 4');
      paths[j].setAttribute('opacity', isSel ? '1' : '0.82');

      circles[j].setAttribute('cx', sx);
      circles[j].setAttribute('cy', sy);
      circles[j].setAttribute('r', isSel ? '5' : '3.8');
      circles[j].setAttribute('fill', j ? 'var(--dense)' : 'var(--sparse)');
    });

    const rect = g.querySelector('rect');
    for (const [k, v] of Object.entries({
      x: 182, y: cy - 16, width: 236, height: 32, rx: 7,
      fill: isSel ? 'var(--site-accent-soft)' : 'var(--site-surface-2)',
      stroke: isSel ? 'var(--site-accent)' : 'var(--site-line)',
      'stroke-width': isSel ? '2' : '1'
    })) {
      rect.setAttribute(k, v);
    }

    const label = g.querySelector('text');
    label.setAttribute('x', 300);
    label.setAttribute('y', cy + 5);
    label.setAttribute('text-anchor', 'middle');
    label.textContent = `#${i + 1} ${doc(d.id).key} · ${sTxt}/${dTxt}`;
  });

  [...group.children].forEach(g => {
    if (!keep.has(g.dataset.ribbon)) g.remove();
  });
}

function renderFusionInspector(list) {
  const qi = num('query');
  const mode = $('mode').value;
  const cVal = num('c');
  const alphaVal = num('alpha');
  let entry = list.find(x => x.id === selected);
  if (!entry) entry = list[0];
  const rankIdx = list.indexOf(entry);
  const d = doc(entry.id);
  const g = H.grade(qi, entry.id);
  const sRank = entry.ranks[0] ?? 'absent';
  const dRank = entry.ranks[1] ?? 'absent';
  const equation = mode === 'rrf'
    ? entry.ranks.map(x => (x ? `1 / (${cVal} + ${x})` : '0 (absent)')).join(' + ')
    : `${fmt(alphaVal, 1)} × ${fmt(alphaVal > 0 ? entry.parts[0] / alphaVal : 0, 4)} + ${fmt(1 - alphaVal, 1)} × ${fmt(1 - alphaVal > 0 ? entry.parts[1] / (1 - alphaVal) : 0, 4)} = ${entry.parts.map(x => fmt(x, 6)).join(' + ')}`;

  set('fusion-inspector',
    `<div class="inspector-head">` +
      `<h4>Inspected fused #${rankIdx + 1}: ${d.key} · ${esc(d.title)}</h4>` +
      `<button type="button" class="btn-sm" data-jump-doc="${d.id}">Inspect in Ch 03 BM25 Lab ↓</button>` +
    `</div>` +
    `<p class="mono" style="margin:6px 0;font-size:12.5px">` +
      `Sparse rank: <b>${sRank}</b> · Dense rank: <b>${dRank}</b> · Authored grade: ${g} (${gradeNames[g]})<br>` +
      `${mode === 'rrf' ? 'RRF score' : 'Weighted score'} = ${equation} = <b>${fmt(entry.score, 6)}</b>` +
    `</p>`
  );
}

function renderFusion() {
  const r = retrieval();
  const list = fused(r);
  const mode = $('mode').value;
  $('c-out').value = num('c');
  $('alpha-out').value = fmt(num('alpha'), 1);
  $('c').disabled = mode !== 'rrf';
  $('alpha').disabled = mode !== 'weighted';

  renderBump(list);
  const winner = list[0];
  const ranks = winner.ranks.map(x => x ?? 'absent');

  set('fusion-math',
    `<span class="badge t-computed">Computed · ${mode === 'rrf' ? 'RRF' : 'weighted fusion'}</span> ` +
    `Leader ${doc(winner.id).key}: sparse rank ${ranks[0]}, dense rank ${ranks[1]}.<br>` +
    `${mode === 'rrf'
      ? winner.ranks.map(x => (x ? `1 / (${num('c')} + ${x})` : '0 (absent)')).join(' + ')
      : winner.parts.map(x => fmt(x, 6)).join(' + ')} = <b>${fmt(winner.score, 6)}</b>.<br>` +
    `Authored relevance: ${gradeNames[H.grade(num('query'), winner.id)]}. ${list.length} distinct candidates in the union.`
  );

  renderFusionInspector(list);

  set('fusion-table',
    `<table><caption>Computed leading ranks · select a document to inspect its fusion math</caption>` +
    `<thead><tr><th>Document</th><th>Sparse</th><th>Fused</th><th>Dense</th><th>Score</th></tr></thead>` +
    `<tbody>${list.slice(0, 5).map((d, i) =>
      `<tr class="${d.id === selected ? 'sel-row' : ''}">` +
        `<td><button type="button" data-fusion-doc="${d.id}" aria-pressed="${d.id === selected}">${doc(d.id).key}</button></td>` +
        `<td>${d.ranks[0] ?? '—'}</td><td>#${i + 1}</td><td>${d.ranks[1] ?? '—'}</td><td>${fmt(d.score, 6)}</td>` +
      `</tr>`
    ).join('')}</tbody></table>`
  );
}

function renderFrontier() {
  const qi = num('query');
  const source = $('source').value;
  const K = num('budget');
  const key = `${qi}/${source}`;
  if (key !== frontierKey) {
    frontierKey = key;
    frontierRows = Array.from({ length: 44 }, (_, i) => H.frontier(qi, source, i + 5));
  }

  const current = frontierRows[K - 5];
  $('budget-out').value = K;
  $('frontier').setAttribute('aria-valuenow', String(K));
  $('latency').setAttribute('aria-valuenow', String(K));

  set('frontier-stats',
    stat('Computed Recall@K', pct(current.recall)) +
    stat('Computed nDCG@10', fmt(current.ndcg)) +
    stat('Computed oracle', fmt(current.ceiling)) +
    stat('Illustrative latency', `${fmt(current.latency, 1)} ms`)
  );

  const x = k => 60 + (k - 5) / 43 * 496;
  const y = v => 230 - v * 172;
  const cx = x(K);
  const clampedLabelX = Math.max(82, Math.min(534, cx));

  const axes = [0, 0.5, 1].map(v =>
    `${svgText(46, y(v) + 4.5, String(v), 'end', 'svg-muted')}<path d="M60 ${y(v)}H556" stroke="var(--site-line)"/>`
  ).join('');

  const lines = [
    ['recall', 'var(--sparse)', ''],
    ['ndcg', 'var(--dense)', ''],
    ['ceiling', 'var(--good)', '6 4']
  ].map(([name, color, dash]) =>
    `<path d="${frontierRows.map((r, i) => `${i ? 'L' : 'M'}${x(i + 5).toFixed(1)} ${y(r[name]).toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="3" stroke-dasharray="${dash}"/>`
  ).join('');

  const dots = [
    ['recall', 'var(--sparse)', 5.5],
    ['ndcg', 'var(--dense)', 5.5],
    ['ceiling', 'var(--good)', 4]
  ].map(([name, color, r]) =>
    `<circle cx="${cx.toFixed(1)}" cy="${y(current[name]).toFixed(1)}" r="${r}" fill="${color}" stroke="var(--site-surface)" stroke-width="1.5"/>`
  ).join('');

  set('frontier',
    `${svgText(60, 22, 'Computed quality')}` +
    `${svgText(556, 22, `K = ${K}`, 'end')}` +
    `${axes}${lines}` +
    `<path d="M${cx.toFixed(1)} 48V234" stroke="var(--site-ink)" stroke-dasharray="3 5"/>` +
    `${dots}` +
    `${[5, 20, 35, 48].map(k => svgText(x(k), 256, String(k), 'middle', 'svg-muted')).join('')}` +
    `${svgText(308, 292, 'Candidate limit K', 'middle', 'svg-muted')}`
  );

  const ly = v => 126 - v / 35 * 76;
  const latY = ly(current.latency);
  const latTextX = K > 36 ? cx - 12 : cx + 12;
  const latAnchor = K > 36 ? 'end' : 'start';
  const latLabelY = current.latency > 20 ? latY + 18 : latY - 12;
  set('latency',
    `${svgText(60, 22, 'Illustrative latency · ms')}` +
    `${[0, 35].map(v => `${svgText(46, ly(v) + 4.5, String(v), 'end', 'svg-muted')}<path d="M60 ${ly(v)}H556" stroke="var(--site-line)"/>`).join('')}` +
    `<path d="M60 50V126" stroke="var(--site-line)"/>` +
    `<path d="${frontierRows.map((r, i) => `${i ? 'L' : 'M'}${x(i + 5).toFixed(1)} ${ly(r.latency).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--warn)" stroke-width="3"/>` +
    `<path d="M${cx.toFixed(1)} 46V128" stroke="var(--site-ink)" stroke-dasharray="3 5"/>` +
    `<circle cx="${cx.toFixed(1)}" cy="${latY.toFixed(1)}" r="5.5" fill="var(--warn)" stroke="var(--site-surface)" stroke-width="1.5"/>` +
    `${svgText(latTextX, latLabelY, `${fmt(current.latency, 1)} ms`, latAnchor)}` +
    `${[5, 20, 35, 48].map(k => svgText(x(k), 150, String(k), 'middle', 'svg-muted')).join('')}` +
    `${svgText(308, 186, 'Candidate limit K', 'middle', 'svg-muted')}`
  );

  set('rerank-math',
    `Computed candidates = ${current.candidates.length}; relevant retrieved = ${current.candidates.filter(id => H.grade(qi, id) > 0).length} / ${Object.keys(H.queries[qi].labels).length}.<br>` +
    `Illustrative latency = 4 + 0.6 × ${current.candidates.length} = <b>${fmt(current.latency, 1)} ms</b>.<br>` +
    `${doc(H.queries[qi].target).key} ${current.candidates.includes(H.queries[qi].target) ? 'is inside the candidate pool and available to rerank.' : 'is absent from Stage 1: even the oracle reranker cannot return it.'}`
  );

  set('rerank-list',
    `<p><b>Computed final leading documents:</b></p>` +
    `<ol>${current.final.slice(0, 3).map(id => `<li>${esc(doc(id).title)} <span class="muted">(${doc(id).key} · ${gradeNames[H.grade(qi, id)]})</span></li>`).join('')}</ol>`
  );
}

function renderEvaluation() {
  const qs = H.queries
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => $('slice').value === 'all' || q.slice === $('slice').value);

  const totals = [
    { name: 'BM25', recall: 0, mrr: 0, ndcg: 0 },
    { name: 'Dense', recall: 0, mrr: 0, ndcg: 0 },
    { name: 'Hybrid', recall: 0, mrr: 0, ndcg: 0 }
  ];

  qs.forEach(({ i }) => {
    const r = H.retrieve(i, num('k1'), num('b'));
    [r.sparse, r.dense, fused(r)].forEach((list, j) => {
      const m = H.metrics(list.map(x => x.id), i);
      ['recall', 'mrr', 'ndcg'].forEach(k => { totals[j][k] += m[k] / qs.length; });
    });
  });

  set('evaluation-table',
    `<table><caption>Computed means · ${qs.length} authored ${qs.length === 1 ? 'query' : 'queries'} · current BM25 and fusion settings</caption>` +
    `<thead><tr><th>Method</th><th>Recall@10</th><th>MRR@10</th><th>nDCG@10</th></tr></thead>` +
    `<tbody>${totals.map(t =>
      `<tr><th>${t.name}</th><td>${fmt(t.recall)}</td><td>${fmt(t.mrr)}</td><td>${fmt(t.ndcg)}</td></tr>`
    ).join('')}</tbody></table>`
  );

  const qi = num('query');
  const ids = fused(retrieval()).slice(0, 10).map(x => x.id);
  const ideal = H.docs.map(d => d.id).sort((a, b) => H.grade(qi, b) - H.grade(qi, a) || a - b);
  set('evaluation-math',
    `<span class="badge t-computed">Computed worked query · ${esc(H.queries[qi].slice)}</span><br>` +
    `Hybrid gains by rank: ${ids.map(id => (2 ** H.grade(qi, id)) - 1).join(', ')}.<br>` +
    `DCG@10 = ${fmt(H.dcg(ids, qi), 6)}; ideal DCG@10 = ${fmt(H.dcg(ideal, qi), 6)}.<br>` +
    `nDCG@10 = ${fmt(H.dcg(ids, qi), 6)} / ${fmt(H.dcg(ideal, qi), 6)} = <b>${fmt(H.metrics(ids, qi).ndcg, 6)}</b>.`
  );
}

set('labels', H.queries.map(q =>
  `<p><b>${esc(q.text)}</b> <span class="muted">(${esc(q.slice)})</span><br>` +
  `${Object.entries(q.labels).map(([id, g]) => `${doc(+id).key}: ${g}`).join(' · ')}</p>`
).join(''));

function renderAll(rebuild = false) {
  renderSearch();
  renderPostings(rebuild);
  renderBM25();
  renderDense();
  renderOverlap();
  renderFusion();
  renderFrontier();
  renderEvaluation();
}

function changeQuery() {
  selected = H.queries[num('query')].target;
  vectorDoc = selected;
  postingDoc = selected;
  renderAll(true);
}

function clearPresetPress(sectionEl) {
  if (!sectionEl) return;
  sectionEl.querySelectorAll('.presets button').forEach(b => b.removeAttribute('aria-pressed'));
}

const handlers = {
  query: changeQuery,
  term: () => { activeTerm = $('term').value; renderPostings(); },
  document: () => { selected = num('document'); renderBM25(); renderSearch(); renderFusion(); },
  'vector-doc': () => { vectorDoc = num('vector-doc'); renderDense(); },
  overlap: renderOverlap,
  source: renderFrontier,
  budget: renderFrontier,
  slice: renderEvaluation
};
['k1', 'b'].forEach(id => {
  handlers[id] = () => { renderSearch(); renderBM25(); renderOverlap(); renderFusion(); renderEvaluation(); };
});
['mode', 'depth', 'c', 'alpha'].forEach(id => {
  handlers[id] = () => { renderSearch(); renderFusion(); renderEvaluation(); };
});
Object.entries(handlers).forEach(([id, fn]) => {
  const el = $(id);
  el.addEventListener(el.type === 'range' ? 'input' : 'change', e => {
    clearPresetPress(e.target.closest('section.chapter'));
    fn();
  });
});

function selectDocAndScrollToBM25(docId) {
  selected = docId;
  $('document').value = selected;
  renderBM25();
  renderSearch();
  renderFusion();
  $('bm25').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' });
}

function activateRibbonOrFusionDoc(docId) {
  selected = docId;
  $('document').value = selected;
  renderBM25();
  renderSearch();
  renderFusion();
}

document.addEventListener('click', e => {
  const jumpBtn = e.target.closest('[data-jump]');
  if (jumpBtn) {
    $(jumpBtn.dataset.jump).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' });
    return;
  }

  const jumpDocBtn = e.target.closest('[data-jump-doc]');
  if (jumpDocBtn) {
    selectDocAndScrollToBM25(+jumpDocBtn.dataset.jumpDoc);
    return;
  }

  const searchHit = e.target.closest('[data-doc][data-scope="search"]');
  if (searchHit) {
    selected = +searchHit.dataset.doc;
    $('document').value = selected;
    renderBM25();
    renderSearch();
    renderFusion();
    return;
  }

  const postingBtn = e.target.closest('[data-posting]');
  if (postingBtn) {
    postingDoc = +postingBtn.dataset.posting;
    renderPostings();
    return;
  }

  const fusionBtn = e.target.closest('[data-fusion-doc]');
  if (fusionBtn) {
    activateRibbonOrFusionDoc(+fusionBtn.dataset.fusionDoc);
    return;
  }

  const reset = e.target.closest('[data-reset]');
  if (!reset) return;
  clearPresetPress(reset.closest('section.chapter'));
  switch (reset.dataset.reset) {
    case 'query':
      $('query').value = 0;
      changeQuery();
      break;
    case 'postings':
      renderPostings(true);
      break;
    case 'bm25':
      $('k1').value = 1.2;
      $('b').value = 0.75;
      selected = H.queries[num('query')].target;
      renderAll();
      break;
    case 'dense':
      vectorDoc = H.queries[num('query')].target;
      renderDense();
      break;
    case 'overlap':
      $('overlap').value = 10;
      renderOverlap();
      break;
    case 'fusion':
      $('mode').value = 'rrf';
      $('c').value = 60;
      $('alpha').value = 0.5;
      $('depth').value = 10;
      renderSearch();
      renderFusion();
      renderEvaluation();
      break;
    case 'reranking':
      $('source').value = 'hybrid';
      $('budget').value = 10;
      renderFrontier();
      break;
    case 'evaluation':
      $('slice').value = 'all';
      renderEvaluation();
      break;
  }
});

document.addEventListener('keydown', e => {
  const ribbon = e.target.closest('.ribbon-node[data-fusion-doc]');
  if (ribbon && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    activateRibbonOrFusionDoc(+ribbon.dataset.fusionDoc);
  }
});

// Interactive scrubbing on #frontier and #latency charts (pointer + keyboard)
function bindChartScrub(svgId) {
  const svg = $(svgId);
  let dragging = false;
  const setKFromClientX = clientX => {
    const rect = svg.getBoundingClientRect();
    const svgX = (clientX - rect.left) / rect.width * 600;
    const rawK = Math.round(5 + (svgX - 60) / 496 * 43);
    const clampedK = Math.max(5, Math.min(48, rawK));
    if (num('budget') !== clampedK) {
      $('budget').value = clampedK;
      clearPresetPress(svg.closest('section.chapter'));
      renderFrontier();
    }
  };
  svg.addEventListener('pointerdown', e => {
    dragging = true;
    setKFromClientX(e.clientX);
  });
  window.addEventListener('pointermove', e => {
    if (dragging) setKFromClientX(e.clientX);
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  svg.addEventListener('keydown', e => {
    const cur = num('budget');
    let next = cur;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(48, cur + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(5, cur - 1);
    else if (e.key === 'Home') next = 5;
    else if (e.key === 'End') next = 48;
    else return;
    e.preventDefault();
    if (next !== cur) {
      $('budget').value = next;
      clearPresetPress(svg.closest('section.chapter'));
      renderFrontier();
    }
  });
}
bindChartScrub('frontier');
bindChartScrub('latency');

function preset(qi, mode, alpha = 0.5) {
  $('query').value = qi;
  $('k1').value = 1.2;
  $('b').value = 0.75;
  $('mode').value = mode;
  $('c').value = 60;
  $('depth').value = 10;
  $('alpha').value = alpha;
  changeQuery();
}

function wirePresetButton(btn, fn) {
  btn.addEventListener('click', () => {
    const sec = btn.closest('section.chapter');
    clearPresetPress(sec);
    btn.setAttribute('aria-pressed', 'true');
    fn();
  });
}

wirePresetButton($('happy'), () => preset(1, 'rrf'));
wirePresetButton($('failure'), () => preset(0, 'rrf'));
wirePresetButton($('edge'), () => preset(0, 'weighted', 1));

const presets = {
  queries: [
    ['Happy path · exact words', () => preset(0, 'weighted', 1)],
    ['Failure · literal sticker', () => preset(1, 'rrf')],
    ['Edge · rare term', () => preset(2, 'rrf')]
  ],
  postings: [
    ['Happy path · SKU', () => preset(0, 'rrf')],
    ['Failure · no posting', () => { preset(1, 'rrf'); activeTerm = 'something'; renderPostings(); }],
    ['Edge · cold', () => { preset(1, 'rrf'); activeTerm = 'cold'; renderPostings(); }]
  ],
  bm25: [
    ['Happy path · manual', () => preset(0, 'rrf')],
    ['Failure · sticker', () => { preset(1, 'rrf'); selected = 9; renderBM25(); renderSearch(); renderFusion(); }],
    ['Edge · presence only', () => { $('k1').value = 0; handlers.k1(); }]
  ],
  dense: [
    ['Happy path · tumbler', () => preset(1, 'rrf')],
    ['Failure · wrong SKU', () => { preset(0, 'rrf'); vectorDoc = 4; renderDense(); }],
    ['Edge · unrelated shelter', () => { vectorDoc = 26; renderDense(); }]
  ],
  disagreement: [
    ['Happy path · complement', () => preset(1, 'rrf')],
    ['Failure · topic match', () => preset(0, 'rrf')],
    ['Edge · all candidates', () => { $('overlap').value = 48; renderOverlap(); }]
  ],
  reranking: [
    ['Happy path · full pool', () => { $('budget').value = 48; renderFrontier(); }],
    ['Failure · missing manual', () => { preset(0, 'rrf'); $('source').value = 'dense'; $('budget').value = 5; renderFrontier(); }],
    ['Edge · few sparse hits', () => { preset(0, 'rrf'); $('source').value = 'sparse'; $('budget').value = 48; renderFrontier(); }]
  ],
  evaluation: [
    ['Happy path · all queries', () => { $('slice').value = 'all'; renderEvaluation(); }],
    ['Failure · SKU slice', () => { $('slice').value = 'Exact SKU'; renderEvaluation(); }],
    ['Edge · paraphrases', () => { $('slice').value = 'Semantic paraphrase'; renderEvaluation(); }]
  ]
};

Object.entries(presets).forEach(([id, items]) => {
  const deck = document.createElement('div');
  deck.className = 'presets';
  items.forEach(([label, fn]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    wirePresetButton(button, fn);
    deck.appendChild(button);
  });
  $(id).querySelector('.labhead').after(deck);
});

window.addEventListener('learn:theme', () => {
  renderBump(fused(retrieval()));
  renderFrontier();
});

// Scroll spy on sticky rail (desktop vertical + mobile horizontal strip)
(function initScrollSpy() {
  const rail = $('rail');
  const links = [...rail.querySelectorAll('a')];
  const secs = links
    .map(a => document.querySelector(a.getAttribute('href')))
    .filter(Boolean);
  let cur = null;
  let tick = 0;

  function upd() {
    tick = 0;
    const line = window.innerHeight * 0.34;
    let act = secs[0] || null;
    for (const s of secs) {
      if (s.getBoundingClientRect().top <= line) act = s;
      else break;
    }
    if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 24 && secs.length) {
      act = secs[secs.length - 1];
    }
    if (act === cur) return;
    cur = act;
    const id = act ? `#${act.id}` : '';
    links.forEach(l => {
      const on = !!id && l.getAttribute('href') === id;
      l.classList.toggle('on', on);
      if (on) {
        l.setAttribute('aria-current', 'location');
        if (window.innerWidth <= 1179) {
          const targetLeft = l.offsetLeft - rail.clientWidth / 2 + l.clientWidth / 2;
          rail.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
        }
      } else {
        l.removeAttribute('aria-current');
      }
    });
  }

  window.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(upd); }, { passive: true });
  window.addEventListener('resize', upd, { passive: true });
  upd();
})();

renderAll(true);
})();
