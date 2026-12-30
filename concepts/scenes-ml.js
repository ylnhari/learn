/* Vector search, retrieval, training, classical and alignment visuals. */
(function () {
  'use strict';
  var C = window.CX, f = C.f, sum = C.sum, mean = C.mean, R = C.range, def = C.def, line = C.line;
  var deg = Math.PI / 180;
  var sig = function (z) { return 1 / (1 + Math.exp(-z)); };
  function softmax(a, t) { var m = Math.max.apply(null, a); var e = a.map(function (v) { return Math.exp((v - m) / (t || 1)); }); var s = sum(e); return e.map(function (v) { return v / s; }); }
  function bars(labels, vals, max, d, cls) { return labels.map(function (l, i) { return { l: l, bar: vals[i] / (max || 1), v: f(vals[i], d), cls: cls ? cls[i] : 'a' }; }); }
  function stepper(id, frames, label) {
    def(id, { c: [['i', label || 'step', 1, frames.length, 1, 1]], play: 'i', f: function (s) { return frames[s.i - 1]; } });
  }

  /* ---------- vectors ---------- */
  var arc = function (r, to) { return line(0, to, 36, function () { return 0; }).map(function (q) { return [r * Math.cos(q[0] * deg), r * Math.sin(q[0] * deg)]; }); };
  var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1]; };
  var len = function (a) { return Math.sqrt(dot(a, a)); };
  function twoVec(id, extra, calc) {
    def(id, { c: [['a', 'angle of b (degrees)', 0, 180, 5, 40], ['m', 'length of b', 0.5, 3, 0.25, 2]], f: function (s) {
      var a = [2, 0], b = [s.m * Math.cos(s.a * deg), s.m * Math.sin(s.a * deg)];
      var plot = { eq: true, spatial: true, h: 250, x: [-3.2, 3.2], y: [-0.6, 3.2], lines: [{ pts: arc(s.m, 180), cls: 'm', dash: true }],
        seg: [[0, 0, a[0], a[1], 'a'], [0, 0, b[0], b[1], 'g']], dots: [[a[0], a[1], 'a', 'a'], [b[0], b[1], 'g', 'b']], labels: [] };
      extra(plot, a, b, s);
      return { plot: plot, calc: calc(a, b) };
    } });
  }
  twoVec('cosine-similarity', function (plot, a, b, s) {
    plot.lines.push({ pts: arc(0.7, s.a), cls: 'w' });
    plot.labels.push([0.7 * Math.cos(s.a * deg / 2), 0.7 * Math.sin(s.a * deg / 2), 'angle ' + s.a + '°']);
  }, function (a, b) { return ['cos = a·b / (|a||b|) = ' + f(dot(a, b)) + ' / (' + f(len(a)) + ' × ' + f(len(b)) + ') = ' + f(dot(a, b) / len(a) / len(b))]; });
  twoVec('dot-product', function (plot, a, b) {
    plot.seg.push([b[0], b[1], b[0], 0, 'm'], [0, -0.25, b[0], -0.25, 'w']);
    plot.labels.push([b[0] / 2, -0.25, "b's shadow on a"]);
  }, function (a, b) { return ['a·b = |a| × shadow of b on a = 2 × ' + f(b[0]) + ' = ' + f(dot(a, b))]; });
  twoVec('l2-distance', function (plot, a, b) {
    plot.seg.push([a[0], a[1], b[0], b[1], 'b']);
    plot.labels.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'distance']);
  }, function (a, b) { return ['√((a₁−b₁)² + (a₂−b₂)²) = ' + f(Math.hypot(a[0] - b[0], a[1] - b[1]))]; });

  var PTS = [[1, 1], [2, 2], [1.5, 3], [3, 1.5], [6, 7], [7, 6], [8, 8], [7.5, 7], [8, 2], [9, 3], [7, 1.5], [4.6, 4.4], [2, 8], [3, 9], [1.5, 7]];
  var dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  var QX = ['qx', 'query x', 0, 10, 0.5, 5], QY = ['qy', 'query y', 0, 10, 0.5, 5];
  def('exact-search', { c: [QX, QY], f: function (s) {
    var q = [s.qx, s.qy], sorted = PTS.slice().sort(function (a, b) { return dist(q, a) - dist(q, b); });
    return { plot: { eq: true, spatial: true, x: [0, 10], y: [0, 10], h: 260, seg: sorted.slice(0, 3).map(function (p) { return [q[0], q[1], p[0], p[1], 'g']; }), dots: PTS.map(function (p) { return [p[0], p[1], sorted.indexOf(p) < 3 ? 'g' : 'm']; }).concat([[q[0], q[1], 'b', 'query']]) },
      calc: ['distances computed: ' + PTS.length + ' of ' + PTS.length, 'nearest 3 at ' + sorted.slice(0, 3).map(function (p) { return f(dist(q, p), 1); }).join(', ')] };
  } });
  var CEN = [[2, 2], [7.2, 7], [8, 2.2], [2.2, 8]];
  var cell = function (p) { return CEN.map(function (c, i) { return [dist(p, c), i]; }).sort(function (a, b) { return a[0] - b[0]; })[0][1]; };
  def('ivf', { c: [['n', 'cells probed (nprobe)', 1, 4, 1, 1], QX, QY], f: function (s) {
    var q = [s.qx, s.qy], order = CEN.map(function (c, i) { return [dist(q, c), i]; }).sort(function (a, b) { return a[0] - b[0]; }).slice(0, s.n).map(function (x) { return x[1]; });
    var scanned = PTS.filter(function (p) { return order.indexOf(cell(p)) >= 0; });
    var truth = PTS.slice().sort(function (a, b) { return dist(q, a) - dist(q, b); }).slice(0, 3);
    var found = truth.filter(function (p) { return scanned.indexOf(p) >= 0; }).length;
    var tint = ['a', 'g', 'w', 'b'], cells = [];
    R(20).forEach(function (i) { R(20).forEach(function (j) { var c = cell([i / 2 + 0.25, j / 2 + 0.25]); cells.push([i / 2, j / 2, 0.5, 0.5, tint[c] + (order.indexOf(c) >= 0 ? ' cx-probed' : ' cx-gh')]); }); });
    return { plot: { eq: true, spatial: true, x: [0, 10], y: [0, 10], h: 260, rects: cells, dots: PTS.map(function (p) { return [p[0], p[1], scanned.indexOf(p) >= 0 ? (truth.indexOf(p) >= 0 ? 'g' : 'a') : (truth.indexOf(p) >= 0 ? 'b' : 'm')]; }).concat(CEN.map(function (c) { return [c[0], c[1], 'w', '', 8]; })).concat([[q[0], q[1], 'b', 'query']]) },
      calc: ['shaded regions: one cell per centre (big dots)', 'compared with ' + CEN.length + ' centres + ' + scanned.length + ' of ' + PTS.length + ' points', 'recall@3 = ' + found + ' / 3 = ' + f(found / 3)] };
  } });
  (function () {
    var seed = 11, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647 * 10; };
    var pts = R(160).map(function () { return [rnd(), rnd()]; }), qs = R(30).map(function () { return [rnd(), rnd()]; });
    var mids = [].concat.apply([], R(4).map(function (i) { return R(4).map(function (j) { return [i * 2.5 + 1.25, j * 2.5 + 1.25]; }); }));
    var near = function (q, list) { return list.slice().sort(function (a, b) { return dist(q, a) - dist(q, b); }); };
    var home = pts.map(function (p) { return mids.indexOf(near(p, mids)[0]); });
    var curve = R(16).map(function (k) {
      var seen = 0, hit = 0;
      qs.forEach(function (q) {
        var probe = near(q, mids).slice(0, k + 1).map(function (m) { return mids.indexOf(m); });
        var sub = pts.filter(function (p, i) { return probe.indexOf(home[i]) >= 0; });
        seen += sub.length;
        hit += near(q, pts).slice(0, 10).filter(function (p) { return sub.indexOf(p) >= 0; }).length;
      });
      return [seen / (30 * 160), hit / 300];
    });
    def('ann', { c: [['n', 'search effort', 1, 16, 1, 2]], play: 'n', f: function (s) {
      var at = curve[s.n - 1];
      return { plot: { x: [0, 1], y: [0, 1], xl: 'share of points compared', yl: 'recall@10', lines: [{ pts: [[0, 0]].concat(curve) }, { pts: [[0, 0], [1, 1]], cls: 'm', dash: true }], dots: [[at[0], at[1], 'b']] },
        calc: ['compare ' + Math.round(at[0] * 100) + '% of 160 points, recall ' + f(at[1]), 'dashed: picking points at random', 'mean of 30 queries, computed here'] };
    } });
  })();
  def('k-means', { c: [['i', 'step', 0, 6, 1, 0]], play: 'i', f: function (s) {
    var cen = [[1, 9], [3, 1], [5, 5]], who = [];
    var assign = function () { who = PTS.map(function (p) { return cen.map(function (c, i) { return [dist(p, c), i]; }).sort(function (a, b) { return a[0] - b[0]; })[0][1]; }); };
    assign();
    for (var k = 1; k <= s.i; k++) {
      if (k % 2) cen = cen.map(function (c, i) { var m = PTS.filter(function (p, j) { return who[j] === i; }); return m.length ? [mean(m.map(function (p) { return p[0]; })), mean(m.map(function (p) { return p[1]; }))] : c; });
      else assign();
    }
    var cls = ['a', 'g', 'w'];
    return { plot: { eq: true, spatial: true, x: [0, 10], y: [0, 10], h: 260, dots: PTS.map(function (p, i) { return [p[0], p[1], cls[who[i]]]; }).concat(cen.map(function (c, i) { return [c[0], c[1], cls[i], '×' + (i + 1), 9]; })) },
      calc: [s.i === 0 ? 'start: each point joins its nearest centre' : s.i % 2 ? 'move each centre to the mean of its points' : 're-assign points', 'total squared distance ' + f(sum(PTS.map(function (p, i) { return Math.pow(dist(p, cen[who[i]]), 2); })), 1)] };
  } });
  (function () {
    var node = { A: [0.5, 8], B: [3, 3], C: [5, 7], D: [6.5, 2.5], E: [8, 6], F: [9.3, 3.5], G: [2, 6], H: [6, 5] };
    var layers = [['A', 'E'], ['A', 'C', 'E', 'D'], ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']];
    var edges = [[['A', 'E']], [['A', 'C'], ['C', 'E'], ['C', 'D'], ['D', 'E']], [['A', 'G'], ['G', 'B'], ['G', 'C'], ['B', 'D'], ['C', 'H'], ['H', 'D'], ['H', 'E'], ['E', 'F'], ['D', 'F']]];
    var q = [9, 2.5], cur = 'A', frames = [];
    layers.forEach(function (nodes, L) {
      var moved = true;
      var push = function (note) {
        var seg = function (list, tone) { return list.map(function (e) { return [node[e[0]][0], node[e[0]][1], node[e[1]][0], node[e[1]][1], tone]; }); };
        var below = L < 2 ? seg(edges[2], 'm gh') : [];
        var hidden = layers[2].filter(function (n) { return nodes.indexOf(n) < 0; }).map(function (n) { return [node[n][0], node[n][1], 'm gh']; });
        frames.push({ plot: { eq: true, spatial: true, x: [0, 10], y: [0, 10], h: 260, seg: below.concat(seg(edges[L], 'm')), dots: hidden.concat(nodes.map(function (n) { return [node[n][0], node[n][1], n === cur ? 'g' : 'a', n, n === cur ? 8 : 5]; })).concat([[q[0], q[1], 'b', 'query']]) },
          calc: ['layer ' + (2 - L) + ' of layers 2, 1, 0: ' + nodes.length + ' of 8 points (faint = layer 0)', note] });
      };
      push('enter at ' + cur + ', distance ' + f(dist(node[cur], q), 1));
      while (moved) {
        moved = false;
        var best = cur;
        edges[L].forEach(function (e) {
          var other = e[0] === cur ? e[1] : e[1] === cur ? e[0] : null;
          if (other && dist(node[other], q) < dist(node[best], q)) best = other;
        });
        if (best !== cur) { cur = best; moved = true; push('hop to the closer neighbour ' + cur + ', distance ' + f(dist(node[cur], q), 1)); }
      }
    });
    frames.push(Object.assign({}, frames[frames.length - 1], { calc: ['no neighbour is closer: answer ' + cur] }));
    stepper('hnsw', frames, 'hop');
  })();
  (function () {
    var books = [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [2, 0], [0, 2], [2, 2]], [[0, 0], [-1, 0], [0, -1], [-1, -1]]];
    def('product-quantization', { c: [['v', 'vector', ['one', 'two'], 'one']], f: function (s) {
      var v = s.v === 'one' ? [0.9, 0.2, 1.8, 2.1, -0.2, -0.9] : [0.1, 0.8, 2.2, 0.3, -0.8, -0.7];
      var codes = books.map(function (b, i) { var p = [v[2 * i], v[2 * i + 1]]; return b.map(function (c, j) { return [dist(p, c), j]; }).sort(function (a, c) { return a[0] - c[0]; })[0][1]; });
      var back = [].concat.apply([], codes.map(function (c, i) { return books[i][c]; }));
      return { rows: [{ l: 'vector', nw: true, c: v.map(String) }, { l: 'codes', nw: true, span: 2, c: codes.map(function (c) { return ['#' + c, 'a']; }) }, { l: 'rebuilt', nw: true, c: back.map(function (x) { return [String(x), 'g']; }) }],
        calc: ['6 floats × 32 bits = 192 bits', '3 codes × 2 bits = 6 bits (32× smaller, codebooks aside)', 'error = ' + f(Math.sqrt(sum(v.map(function (x, i) { return Math.pow(x - back[i], 2); }))))] };
    } });
  })();
  def('scann', { c: [['e', 'weight on parallel error η', 1, 8, 0.5, 4]], f: function (s) {
    var x = [3, 1], a = [2.6, 1.9], b = [2.2, 0.75];
    var parts = function (c) { var r = [x[0] - c[0], x[1] - c[1]], n2 = dot(x, x), k = dot(r, x) / n2, par = k * k * n2, tot = dot(r, r); return { par: par, orth: tot - par, loss: s.e * par + (tot - par) }; };
    var pa = parts(a), pb = parts(b), win = pa.loss < pb.loss ? 'A' : 'B';
    return { plot: { eq: true, x: [0, 4], y: [0, 2.5], h: 220, seg: [[0, 0, 3, 1, 'a'], [3, 1, a[0], a[1], 'g'], [3, 1, b[0], b[1], 'w']], dots: [[3, 1, 'a', 'x'], [a[0], a[1], 'g', 'code A'], [b[0], b[1], 'w', 'code B']] },
      calc: ['loss = η × (error along x)² + (error across x)²', 'A: ' + f(pa.loss) + '   B: ' + f(pb.loss) + '   picks ' + win] };
  } });

  /* ---------- text retrieval ---------- */
  var DOCS = [['the cat sat on the mat', 'd1'], ['the dog sat', 'd2'], ['cat and cat toys for your cat at the cat store today', 'd3']];
  var words = function (d) { return d[0].split(' '); };
  var df = function (w) { return DOCS.filter(function (d) { return words(d).indexOf(w) >= 0; }).length; };
  var tfn = function (w, d) { return words(d).filter(function (x) { return x === w; }).length; };
  def('tf-idf', { c: [['w', 'word', ['cat', 'the', 'dog'], 'cat']], f: function (s) {
    var idf = Math.log(DOCS.length / df(s.w)), v = DOCS.map(function (d) { return tfn(s.w, d) * idf; });
    return { rows: DOCS.map(function (d, i) { return { l: d[1] + ': ' + tfn(s.w, d) + '×', bar: v[i] / 4.4, v: f(v[i]) }; }), calc: ['idf = ln(N / df) = ln(3 / ' + df(s.w) + ') = ' + f(idf), 'score = count × idf'] };
  } });
  def('bm25', { c: [['k', 'k1 (repeat gain)', 0, 3, 0.3, 1.2], ['b', 'b (length penalty)', 0, 1, 0.25, 0.75]], f: function (s) {
    var idf = Math.log(1 + (3 - df('cat') + 0.5) / (df('cat') + 0.5)), avg = mean(DOCS.map(function (d) { return words(d).length; }));
    var v = DOCS.map(function (d) { var t = tfn('cat', d); return t ? idf * t * (s.k + 1) / (t + s.k * (1 - s.b + s.b * words(d).length / avg)) : 0; });
    return { rows: DOCS.map(function (d, i) { return { l: d[1] + ': ' + tfn('cat', d) + '× in ' + words(d).length + ' words', bar: v[i] / 1.6, v: f(v[i]) }; }),
      calc: ['query "cat", IDF = ln(1 + (N − df + 0.5)/(df + 0.5)) = ' + f(idf), 'score = IDF · tf(k1+1) / (tf + k1(1 − b + b·len/avg))'] };
  } });
  def('inverted-index', { c: [['q', 'query', ['cat', 'sat', 'cat sat'], 'cat sat']], f: function (s) {
    var qs = s.q.split(' ');
    var post = function (w) { return DOCS.filter(function (d) { return words(d).indexOf(w) >= 0; }).map(function (d) { return d[1]; }); };
    var hit = qs.map(post).reduce(function (a, b) { return a.filter(function (x) { return b.indexOf(x) >= 0; }); });
    return { rows: ['cat', 'dog', 'sat', 'mat'].map(function (w) { return { l: w, c: post(w).map(function (d) { return [d, qs.indexOf(w) >= 0 ? (hit.indexOf(d) >= 0 ? 'g' : 'a') : 'm']; }) }; }),
      calc: ['read only the lists for the query words', 'documents with all of them: ' + (hit.join(', ') || 'none')] };
  } });
  var LA = ['A', 'B', 'C', 'D'], LB = ['C', 'A', 'E', 'B'];
  def('rrf', { c: [['k', 'k', 1, 80, 1, 60]], f: function (s) {
    var all = ['A', 'B', 'C', 'D', 'E'];
    var sc = all.map(function (d) { return [LA, LB].reduce(function (t, l) { var i = l.indexOf(d); return t + (i < 0 ? 0 : 1 / (s.k + i + 1)); }, 0); });
    var order = all.map(function (d, i) { return [d, sc[i]]; }).sort(function (a, b) { return b[1] - a[1]; });
    return { rows: [{ l: 'keyword', c: LA }, { l: 'vector', c: LB }].concat(order.map(function (o) { return { l: 'fused ' + o[0], bar: o[1] / (order[0][1]), v: f(o[1], 4) }; })),
      calc: ['score(A) = 1/(' + s.k + '+1) + 1/(' + s.k + '+2) = ' + f(sc[0], 4)] };
  } });
  def('hybrid-search', { c: [['m', 'show', ['keyword', 'vector', 'fused'], 'fused']], f: function (s) {
    var kw = ['error E42 guide', 'E42 release note'], vec = ['fix a failed start', 'error E42 guide', 'boot problems'];
    var fused = {};
    [kw, vec].forEach(function (l) { l.forEach(function (d, i) { fused[d] = (fused[d] || 0) + 1 / (61 + i); }); });
    var list = s.m === 'keyword' ? kw : s.m === 'vector' ? vec : Object.keys(fused).sort(function (a, b) { return fused[b] - fused[a]; });
    var from = function (d) { return [['keyword', kw], ['vector', vec]].filter(function (x) { return x[1].indexOf(d) >= 0; }).map(function (x) { return x[0] + ' #' + (x[1].indexOf(d) + 1); }).join(' + '); };
    return { rows: list.map(function (d, i) { return { l: '#' + (i + 1) + (s.m === 'fused' ? ': ' + from(d) : ''), c: [[d, d.indexOf('E42') >= 0 ? 'g' : 'a']] }; }), calc: ['query: "E42 will not start"', s.m === 'keyword' ? 'matches the code, misses the meaning' : s.m === 'vector' ? 'matches the meaning, ranks the code lower' : 'found by both rises to the top'] };
  } });
  def('reranking', { c: [['st', 'stage', ['retrieve', 're-rank'], 'retrieve']], f: function (s) {
    var d = [['pricing page', 0.81, 0.2], ['refund policy', 0.79, 0.94], ['terms', 0.74, 0.55], ['blog', 0.7, 0.1]];
    var j = s.st === 'retrieve' ? 1 : 2;
    var o = d.slice().sort(function (a, b) { return b[j] - a[j]; });
    return { rows: o.map(function (x) { return { l: x[0], bar: x[j], v: f(x[j]), cls: x[0] === 'refund policy' ? 'g' : 'a' }; }), calc: ['query: "can I get my money back?"', s.st === 'retrieve' ? 'fast score: answer is second' : 'slow model reads each pair: answer first'] };
  } });
  stepper('cross-encoder', [1, 2, 3].map(function (i) {
    var docs = ['doc A', 'doc B', 'doc C'], sc = [0.12, 0.91, 0.4];
    return { rows: docs.map(function (d, j) { return { l: 'pass ' + (j + 1), c: [['query', 'a'], [d, 'g'], '→ model →', [j < i ? f(sc[j]) : '?', j < i ? 'w' : 'm']] }; }), calc: ['one full model pass per pair: ' + i + ' of 3', '1000 documents would need 1000 passes per query'] };
  }), 'pairs scored');
  def('two-tower', { c: [['u', 'user likes', ['running', 'cooking'], 'running']], f: function (s) {
    var u = s.u === 'running' ? [0.9, 0.1] : [0.1, 0.9], items = [['shoes', [0.95, 0.05]], ['pan', [0.05, 0.9]], ['bottle', [0.6, 0.4]]];
    var sc = items.map(function (i) { return u[0] * i[1][0] + u[1] * i[1][1]; });
    return { rows: [{ l: 'query tower', c: u.map(function (v) { return [String(v), 'a']; }) }].concat(items.map(function (i, j) { return { l: i[0] + ' [' + i[1] + ']', bar: sc[j], v: f(sc[j]) }; })), calc: ['score = query vector · item vector', 'item vectors are computed once, ahead of time'] };
  } });
  def('late-interaction', { c: [['q', 'query token', 1, 3, 1, 1]], play: 'q', f: function (s) {
    var q = ['fast', 'red', 'car'], d = ['the', 'quick', 'crimson', 'sedan'];
    var m = [[0.1, 0.9, 0.2, 0.2], [0.1, 0.1, 0.8, 0.2], [0.1, 0.2, 0.2, 0.85]];
    var best = m.map(function (r) { return Math.max.apply(null, r); });
    return { rows: q.map(function (w, i) { return { l: w, c: d.map(function (t, j) { return [t + ' ' + m[i][j], i < s.q && m[i][j] === best[i] ? 'g' : i === s.q - 1 ? 'a' : 'm']; }) }; }),
      calc: ['score = Σ over query tokens of the best match (MaxSim)', '= ' + best.slice(0, s.q).join(' + ') + ' = ' + f(sum(best.slice(0, s.q)))] };
  } });
  var flow = function (id, steps) {
    stepper(id, steps.map(function (st, i) {
      return { rows: steps.map(function (x, j) { return { l: String(j + 1), c: [[x[0], j === i ? 'a' : j < i ? 'g' : 'm']] }; }), calc: [st[1]] };
    }));
  };
  flow('hyde', [['question: "why is the sky red at dusk?"', 'the question is short and unlike any passage'], ['model drafts an answer', '"Long paths through air scatter blue away…" (may contain errors)'], ['embed the draft, not the question', 'draft looks like a real passage'], ['retrieve real passages', 'only real passages go on to the answer']]);
  flow('rag', [['question: "what is our refund window?"', 'the model alone does not know your policy'], ['retrieve top passages', 'policy §4: "refunds within 30 days"'], ['put them in the prompt', 'context + question'], ['answer with citation', '"30 days (policy §4)"']]);
  flow('graph-rag', [['question: "who approves loans for Asha\'s branch?"', 'the answer spans two documents'], ['find entity: Asha → works at → Pune branch', 'from HR record'], ['follow: Pune branch → approver → R. Iyer', 'from policy record'], ['answer from the path', 'R. Iyer, with both sources']]);
  def('chunking', { c: [['s', 'chunk size', 4, 12, 1, 6], ['o', 'overlap', 0, 3, 1, 1]], f: function (s) {
    var t = 'Refunds are allowed within 30 days . Opened software is excluded . Keep the receipt .'.split(' ').filter(function (w) { return w !== '.'; });
    var out = [];
    for (var i = 0; i < t.length; i += s.s - s.o) { out.push(t.slice(i, i + s.s)); if (i + s.s >= t.length) break; }
    return { rows: out.map(function (c, i) { return { l: 'chunk ' + (i + 1), c: c.map(function (w, j) { return [w, i && j < s.o ? 'w' : 'a']; }) }; }), calc: [out.length + ' chunks, ' + s.o + (s.o === 1 ? ' word' : ' words') + ' repeated between neighbours'] };
  } });
  def('filtered-search', { c: [['m', 'filter', ['after search', 'before search'], 'after search']], f: function (s) {
    var d = [['HR 0.95', 0], ['HR 0.93', 0], ['Sales 0.90', 1], ['HR 0.88', 0], ['Sales 0.80', 1], ['Sales 0.75', 1]];
    var res = s.m === 'after search' ? d.slice(0, 3).filter(function (x) { return x[1]; }) : d.filter(function (x) { return x[1]; }).slice(0, 3);
    return { rows: [{ l: 'ranked', c: d.map(function (x) { return [x[0], x[1] ? 'g' : 'b']; }) }, { l: 'returned', c: res.map(function (x) { return [x[0], 'g']; }) }], calc: ['user may read Sales only, k = 3', 'got ' + res.length + ' of 3'] };
  } });

  /* ---------- losses and training ---------- */
  def('softmax', { c: [['t', 'temperature', 0.2, 3, 0.2, 1]], f: function (s) {
    var z = [2, 1, 0], p = softmax(z, s.t);
    return { rows: bars(['cat (2)', 'dog (1)', 'cow (0)'], p, 1, 3), calc: ['p_i = e^(z_i/T) / Σ e^(z_j/T), T = ' + s.t, 'sum = ' + f(sum(p))] };
  } });
  def('sigmoid', { c: [['z', 'score z', -6, 6, 0.5, 1]], f: function (s) {
    return { plot: { x: [-6, 6], y: [0, 1], xl: 'z', lines: [{ pts: line(-6, 6, 80, sig) }], dots: [[s.z, sig(s.z), 'b']] }, calc: ['σ(z) = 1 / (1 + e^−z) = ' + f(sig(s.z), 3), 'slope = σ(1 − σ) = ' + f(sig(s.z) * (1 - sig(s.z)), 3)] };
  } });
  def('cross-entropy', { c: [['z', 'score of the right word', -2, 5, 0.5, 2]], f: function (s) {
    var p = softmax([s.z, 1, 0]);
    return { rows: bars(['right', 'other', 'other'], p, 1, 3, ['g', 'm', 'm']), calc: ['loss = −ln p(right) = −ln ' + f(p[0], 3) + ' = ' + f(-Math.log(p[0]), 3)] };
  } });
  def('perplexity', { c: [['p', 'chance given to each right token', 0.05, 1, 0.05, 0.25]], f: function (s) {
    var ps = [s.p, 0.5, 0.25, 0.8], h = -mean(ps.map(Math.log));
    return { rows: bars(['token 1', 'token 2', 'token 3', 'token 4'], ps, 1, 2), calc: ['cross-entropy = −mean ln p = ' + f(h, 3), 'perplexity = e^H = ' + f(Math.exp(h))] };
  } });
  def('infonce', { c: [['s', 'match similarity', 0, 1, 0.05, 0.6], ['t', 'temperature', 0.05, 0.5, 0.05, 0.1]], f: function (s) {
    var sims = [s.s, 0.4, 0.2, 0.1], p = softmax(sims, s.t);
    return { rows: bars(['the pair', 'negative', 'negative', 'negative'], p, 1, 3, ['g', 'b', 'b', 'b']), calc: ['loss = −ln( e^(s⁺/T) / Σ e^(s/T) ) = ' + f(-Math.log(p[0]), 3)] };
  } });
  def('gradient-descent', { c: [['lr', 'step size', 0.05, 1.05, 0.05, 0.25], ['n', 'steps', 0, 12, 1, 4]], play: 'n', f: function (s) {
    var w = 4, path = [[4, 16]];
    R(s.n).forEach(function () { w -= s.lr * 2 * w; path.push([Math.max(-6, Math.min(6, w)), Math.min(36, w * w)]); });
    return { plot: { x: [-6, 6], y: [0, 36], xl: 'weight', yl: 'loss = w²', lines: [{ pts: line(-6, 6, 60, function (x) { return x * x; }), cls: 'm' }, { pts: path }], dots: path.map(function (p) { return [p[0], p[1], 'a', '', 4]; }) },
      calc: ['w ← w − η · 2w', 'after ' + s.n + ' steps w = ' + w.toPrecision(3) + (s.lr > 1 ? ' (diverging)' : '')] };
  } });
  def('adam', { c: [['n', 'steps', 1, 30, 1, 10]], play: 'n', f: function (s) {
    var run = function (adam) {
      var w = [3, 3], m = [0, 0], v = [0, 0], path = [[3, 3]];
      for (var t = 1; t <= s.n; t++) {
        var g = [w[0] * 0.1, w[1] * 4];
        w = w.map(function (x, i) {
          if (!adam) return x - 0.4 * g[i];
          m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
          return x - 0.3 * (m[i] / (1 - Math.pow(0.9, t))) / (Math.sqrt(v[i] / (1 - Math.pow(0.999, t))) + 1e-8);
        });
        path.push([w[0], Math.max(-4, Math.min(4, w[1]))]);
      }
      return path;
    };
    return { plot: { x: [-1, 4], y: [-4, 4], h: 230, xl: 'flat direction', yl: 'steep', lines: [{ pts: run(false), cls: 'm' }, { pts: run(true), cls: 'a' }], dots: [[0, 0, 'g', 'minimum']] },
      calc: ['grey: plain gradient descent zig-zags and crawls', 'purple: step = η · m̂ / (√v̂ + ε), similar pace in both'] };
  } });
  def('learning-rate', { c: [['lr', 'learning rate', 0.01, 1.05, 0.01, 0.1]], f: function (s) {
    var w = 4, pts = R(21).map(function (i) { var p = [i, Math.min(20, w * w)]; w -= s.lr * 2 * w; return p; });
    return { plot: { x: [0, 20], y: [0, 20], xl: 'step', yl: 'loss', lines: [{ pts: pts }] }, calc: [s.lr > 1 ? 'diverges' : s.lr < 0.05 ? 'crawls' : s.lr > 0.55 ? 'overshoots back and forth' : 'converges', 'loss at step 20: ' + Math.pow(4 * Math.pow(1 - 2 * s.lr, 20), 2).toPrecision(2)] };
  } });
  flow('backpropagation', [['forward: x = 2, w = 3 → y = wx = 6', 'target t = 10'], ['loss = (y − t)² = 16', 'measure the miss'], ['dloss/dy = 2(y − t) = −8', 'start at the end'], ['dloss/dw = dloss/dy × x = −16', 'chain rule'], ['w ← 3 − 0.05 × (−16) = 3.8', 'new loss (7.6 − 10)² = 5.76']]);
  def('regularization', { c: [['l', 'penalty λ', 0, 10, 0.5, 2], ['k', 'type', ['L2', 'L1'], 'L2']], f: function (s) {
    var w = [4, 1.5, 0.4], out = w.map(function (v) { return s.k === 'L2' ? v / (1 + s.l / 5) : Math.max(0, v - s.l * 0.2); });
    return { rows: bars(['w1', 'w2', 'w3'], out, 4, 2), calc: [s.k === 'L2' ? 'L2 (ridge): w = w₀ / (1 + λ/5): all shrink' : 'L1 (lasso): w = max(0, w₀ − λ/5): small ones become exactly 0', 'for uncorrelated standardised features'] };
  } });
  def('overfitting', { c: [['c', 'model complexity', 1, 10, 1, 4]], f: function (s) {
    var tr = function (c) { return 8 / c; }, va = function (c) { return 8 / c + 0.12 * c * c / 2; };
    return { plot: { x: [1, 10], y: [0, 9], xl: 'complexity', yl: 'error', lines: [{ pts: line(1, 10, 60, tr), cls: 'm' }, { pts: line(1, 10, 60, va), cls: 'b' }], vx: s.c }, calc: ['illustrative curves: training ' + f(tr(s.c), 1) + ', validation ' + f(va(s.c), 1), s.c < 4 ? 'underfit' : s.c > 6 ? 'overfit' : 'near the sweet spot'] };
  } });
  def('early-stopping', { c: [['p', 'patience', 1, 5, 1, 2]], f: function (s) {
    var v = [9, 7, 5.5, 4.6, 4.8, 4.3, 4.4, 4.5, 4.7, 4.9, 5.2, 5.6];
    var best = 0, stop = v.length - 1;
    for (var i = 1; i < v.length; i++) { if (v[i] < v[best]) best = i; else if (i - best >= s.p) { stop = i; break; } }
    return { plot: { x: [1, 12], y: [3, 10], xl: 'round', yl: 'validation loss', lines: [{ pts: v.map(function (y, i) { return [i + 1, y]; }) }], dots: [[best + 1, v[best], 'g', 'keep'], [stop + 1, v[stop], 'b', 'stop']] }, calc: ['stops at round ' + (stop + 1) + ', keeps round ' + (best + 1) + ' (loss ' + v[best] + ')'] };
  } });
  def('cross-validation', { c: [['i', 'fold held out', 1, 4, 1, 1]], play: 'i', f: function (s) {
    var sc = [0.82, 0.78, 0.85, 0.79];
    return { rows: R(4).map(function (r) { return { l: 'run ' + (r + 1), nw: true, c: R(4).map(function (c) { return [c === r ? 'test' : 'train', r < s.i ? (c === r ? 'w' : 'a') : 'm']; }), v: r < s.i ? f(sc[r]) : '–' }; }), calc: ['score = mean of folds so far = ' + f(mean(sc.slice(0, s.i)), 3)] };
  } });
  def('hyperparameter-search', { c: [['m', 'method', ['grid', 'random'], 'grid']], f: function (s) {
    var pts = s.m === 'grid' ? [].concat.apply([], [1, 5, 9].map(function (x) { return [1, 5, 9].map(function (y) { return [x, y]; }); })) : [[0.6, 7], [1.7, 2], [2.8, 9], [3.9, 4], [4.6, 6], [5.8, 1], [6.9, 8], [8.1, 3], [9.4, 5]];
    var score = function (p) { return 0.9 - 0.004 * Math.pow(p[0] - 6.5, 2) - 0.0003 * Math.pow(p[1] - 5, 2); };
    var best = pts.reduce(function (a, b) { return score(b) > score(a) ? b : a; });
    return { plot: { x: [0, 10], y: [0, 10], h: 230, xl: 'setting that matters', yl: 'one that barely does', vx: 6.5, dots: pts.map(function (p) { return [p[0], p[1], p === best ? 'g' : 'a']; }) }, calc: [new Set(pts.map(function (p) { return p[0]; })).size + ' distinct values of the important setting in 9 trials', 'best score ' + f(score(best), 3)] };
  } });
  def('learning-to-rank', { c: [['o', 'order', ['bad', 'fixed one swap', 'ideal'], 'bad']], f: function (s) {
    var g = { bad: [0, 1, 3], 'fixed one swap': [3, 1, 0], ideal: [3, 1, 0] }[s.o];
    if (s.o === 'fixed one swap') g = [1, 0, 3];
    var dcg = function (a) { return sum(a.map(function (x, i) { return (Math.pow(2, x) - 1) / Math.log2(i + 2); })); };
    var swapTop = dcg([3, 1, 0]) - dcg([0, 1, 3]), swapLow = dcg([1, 0, 3]) - dcg([0, 1, 3]);
    return { rows: g.map(function (x, i) { return { l: '#' + (i + 1), c: [['grade ' + x, x === 3 ? 'g' : x ? 'a' : 'm']] }; }), calc: ['NDCG = ' + f(dcg(g) / dcg([3, 1, 0]), 3), 'LambdaRank weights each pair by how much swapping it changes NDCG:', 'swap #1↔#3: +' + f(swapTop) + ' DCG; swap #1↔#2: +' + f(swapLow)] };
  } });
  def('esmm', { c: [['ctr', 'pCTR', 0.01, 0.2, 0.01, 0.05], ['cvr', 'pCVR', 0.01, 0.3, 0.01, 0.1]], f: function (s) {
    return { rows: [{ l: 'CTR tower', bar: s.ctr * 5, v: f(s.ctr) }, { l: 'CVR tower', bar: s.cvr * 3.3, v: f(s.cvr), cls: 'g' }, { l: 'product pCTCVR', bar: s.ctr * s.cvr * 40, v: f(s.ctr * s.cvr, 4), cls: 'w' }], calc: ['pCTCVR = pCTR × pCVR', 'losses on click and click-and-buy, both over every impression'] };
  } });
  def('mmoe', { c: [['t', 'task', ['click', 'watch time'], 'click']], f: function (s) {
    var g = s.t === 'click' ? softmax([2, 0.5, 0]) : softmax([0, 0.5, 2]), e = [0.8, 0.4, 0.2];
    return { rows: bars(['gate → expert 1', 'gate → expert 2', 'gate → expert 3'], g, 1, 2), calc: ['task input = Σ gate × expert output', '= ' + g.map(function (w, i) { return f(w) + '×' + e[i]; }).join(' + ') + ' = ' + f(sum(g.map(function (w, i) { return w * e[i]; })))] };
  } });

  /* ---------- classical ---------- */
  var XS = [1, 2, 3, 4, 5, 6], YS = [2, 3, 5, 4, 7, 8];
  def('linear-regression', { c: [['o', 'outlier y', 0, 20, 1, 8]], f: function (s) {
    var y = YS.slice(0, 5).concat(s.o), mx = mean(XS), my = mean(y);
    var b = sum(XS.map(function (x, i) { return (x - mx) * (y[i] - my); })) / sum(XS.map(function (x) { return (x - mx) * (x - mx); })), a = my - b * mx;
    return { plot: { x: [0, 7], y: [0, 20], lines: [{ pts: [[0, a], [7, a + 7 * b]] }], seg: XS.map(function (x, i) { return [x, y[i], x, a + b * x, 'b']; }), dots: XS.map(function (x, i) { return [x, y[i], 'a']; }) }, calc: ['y = ' + f(a) + ' + ' + f(b) + ' x', 'slope = Σ(x−x̄)(y−ȳ) / Σ(x−x̄)²'] };
  } });
  def('logistic-regression', { c: [['w', 'weight', 0.2, 4, 0.2, 1.4], ['b', 'boundary', 1, 9, 0.5, 5]], f: function (s) {
    var x = [1, 2, 3, 4, 5.5, 6, 7, 8], y = [0, 0, 0, 1, 0, 1, 1, 1], p = function (v) { return sig(s.w * (v - s.b)); };
    var loss = -mean(x.map(function (v, i) { return Math.log(y[i] ? p(v) : 1 - p(v)); }));
    return { plot: { x: [0, 10], y: [0, 1], xl: 'x', yl: 'p(yes)', lines: [{ pts: line(0, 10, 80, p) }], dots: x.map(function (v, i) { return [v, y[i], y[i] ? 'g' : 'm']; }), vx: s.b }, calc: ['p = σ(w (x − boundary))', 'log loss = ' + f(loss, 3)] };
  } });
  def('poisson-regression', { c: [['x', 'temperature index x', 0, 5, 0.5, 2]], f: function (s) {
    var lam = Math.exp(0.2 + 0.4 * s.x), fact = 1, pts = R(16).map(function (k) { if (k) fact *= k; return Math.exp(-lam) * Math.pow(lam, k) / fact; });
    return { plot: { x: [-0.5, 15.5], xt: [0, 15], y: [0, 0.4], xl: 'count', yl: 'chance', rects: pts.map(function (p, k) { return [k - 0.4, 0, 0.8, Math.min(0.4, p), 'a']; }) }, calc: ['expected count = e^(0.2 + 0.4x) = ' + f(lam), 'variance equals the mean in Poisson'] };
  } });
  var TREE = [[2, 0], [3, 0], [4, 0], [5, 1], [6, 0], [7, 1], [8, 1], [9, 1]];
  var gini = function (a) { if (!a.length) return 0; var p = mean(a.map(function (r) { return r[1]; })); return 1 - p * p - (1 - p) * (1 - p); };
  var H = function (a) { var p = mean(a.map(function (q) { return q[1]; })); return p === 0 || p === 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p); };
  var SPLIT = ['c', 'split: hours ≤', 2.5, 8.5, 1, 4.5];
  var sides = function (c) { return [TREE.filter(function (r) { return r[0] <= c; }), TREE.filter(function (x) { return x[0] > c; })]; };
  def('decision-tree', { c: [SPLIT], f: function (s) {
    var side = sides(s.c);
    var leaf = function (a) { return mean(a.map(function (q) { return q[1]; })) >= 0.5 ? 'pass' : 'fail'; };
    var show = function (a) { return a.map(function (q) { return [q[0] + 'h ' + (q[1] ? 'pass' : 'fail'), q[1] ? 'g' : 'b']; }); };
    return { rows: [{ l: 'question', c: [['hours ≤ ' + s.c + '?', 'a']] }, { l: 'yes → ' + leaf(side[0]), c: show(side[0]) }, { l: 'no → ' + leaf(side[1]), c: show(side[1]) }],
      calc: ['a new student with 3 hours: ' + leaf(sides(s.c)[3 <= s.c ? 0 : 1])] };
  } });
  def('gini-impurity', { c: [SPLIT], f: function (s) {
    var side = sides(s.c), l = side[0], r = side[1], w = (l.length * gini(l) + r.length * gini(r)) / 8;
    return { rows: [{ l: 'parent', bar: 1, v: '0.500', cls: 'm' }, { l: 'left (' + l.length + ')', bar: gini(l) / 0.5, v: f(gini(l), 3) }, { l: 'right (' + r.length + ')', bar: gini(r) / 0.5, v: f(gini(r), 3), cls: 'g' }, { l: 'after split', bar: w / 0.5, v: f(w, 3), cls: 'w' }],
      calc: ['Gini = 1 − Σ p², weighted by node size', 'entropy gain = ' + f(1 - (l.length * H(l) + r.length * H(r)) / 8, 3) + ' bits'] };
  } });
  def('random-forest', { c: [['n', 'trees', 1, 9, 1, 3]], play: 'n', f: function (s) {
    var v = [14, 8, 11, 13, 7, 10, 12, 9, 9.5], sub = v.slice(0, s.n);
    return { rows: sub.map(function (x, i) { return { l: 'tree ' + (i + 1), bar: x / 15, v: String(x), cls: 'm' }; }).concat([{ l: 'average', bar: mean(sub) / 15, v: f(mean(sub)), cls: 'g' }]), calc: ['each tree sees a resample of rows and random features', 'true value 10, average error ' + f(Math.abs(mean(sub) - 10))] };
  } });
  def('gradient-boosting', { c: [['n', 'trees', 0, 8, 1, 2]], play: 'n', f: function (s) {
    var y = [2, 3, 8, 9, 7, 4], pred = y.map(function () { return mean(y); });
    R(s.n).forEach(function () {
      var res = y.map(function (v, i) { return v - pred[i]; }), best = null;
      R(5).forEach(function (c) { var l = res.slice(0, c + 1), r = res.slice(c + 1); var e = sum(l.map(function (v) { return Math.pow(v - mean(l), 2); })) + sum(r.map(function (v) { return Math.pow(v - mean(r), 2); })); if (!best || e < best[0]) best = [e, c, mean(l), mean(r)]; });
      pred = pred.map(function (p, i) { return p + 0.5 * (i <= best[1] ? best[2] : best[3]); });
    });
    return { plot: { x: [0, 7], y: [0, 10], lines: [{ pts: [].concat.apply([], pred.map(function (p, i) { return [[i + 0.5, p], [i + 1.5, p]]; })) }], seg: y.map(function (v, i) { return [i + 1, v, i + 1, pred[i], 'b']; }), dots: y.map(function (v, i) { return [i + 1, v, 'a']; }) }, calc: ['prediction += 0.5 × a one-split tree fitted to the residuals', 'MSE = ' + f(mean(y.map(function (v, i) { return Math.pow(v - pred[i], 2); })), 3)] };
  } });
  def('stacking', { c: [['w', 'weight on model A', 0, 1, 0.1, 0.5]], f: function (s) {
    var y = [10, 20, 30, 40], a = [12, 23, 33, 41], b = [8, 18, 26, 38];
    var mix = a.map(function (v, i) { return s.w * v + (1 - s.w) * b[i]; });
    var mae = function (p) { return mean(p.map(function (v, i) { return Math.abs(v - y[i]); })); };
    return { rows: [{ l: 'A alone', bar: mae(a) / 4, v: f(mae(a)) }, { l: 'B alone', bar: mae(b) / 4, v: f(mae(b)) }, { l: 'blend', bar: mae(mix) / 4, v: f(mae(mix)), cls: 'g' }], calc: ['MAE; A runs high, B runs low, so mixing cancels', 'stacking learns this weight from out-of-fold predictions'] };
  } });
  def('shap', { c: [['o', 'order', ['income first', 'debt first'], 'income first']], f: function (s) {
    var v = { none: 50, inc: 70, debt: 40, both: 50 };
    var phiI = ((v.inc - v.none) + (v.both - v.debt)) / 2, phiD = ((v.debt - v.none) + (v.both - v.inc)) / 2;
    var steps = s.o === 'income first' ? [['+ income', v.inc - v.none], ['+ debt', v.both - v.inc]] : [['+ debt', v.debt - v.none], ['+ income', v.both - v.debt]];
    return { rows: [{ l: 'base', c: [['50', 'm']] }].concat(steps.map(function (x) { return { l: x[0], c: [[(x[1] >= 0 ? '+' : '') + x[1], x[1] >= 0 ? 'g' : 'b']] }; })), calc: ['average over both orders:', 'φ income = ' + phiI + ', φ debt = ' + phiD, '50 + ' + phiI + ' + (' + phiD + ') = ' + v.both] };
  } });
  def('permutation-importance', { c: [['f', 'shuffle', ['nothing', 'income', 'shoe size'], 'income']], f: function (s) {
    var acc = s.f === 'income' ? 0.62 : s.f === 'shoe size' ? 0.89 : 0.9;
    var col = [20, 90, 35, 70], sh = s.f === 'income' ? [70, 20, 90, 35] : col;
    return { rows: [{ l: 'income column', c: sh.map(function (v) { return [String(v), s.f === 'income' ? 'b' : 'a']; }) }, { l: 'accuracy', bar: acc, v: f(acc), cls: 'g' }], calc: ['importance = 0.90 − ' + f(acc) + ' = ' + f(0.9 - acc), 'example scores for one fitted model'] };
  } });
  def('target-encoding', { c: [['a', 'smoothing', 0, 10, 1, 2]], f: function (s) {
    var cats = [['Pune', 8, 10], ['Goa', 1, 1], ['Agra', 1, 5]], prior = 10 / 16;
    return { rows: cats.map(function (c) { var e = (c[1] + s.a * prior) / (c[2] + s.a); return { l: c[0] + ' ' + c[1] + '/' + c[2], bar: e, v: f(e) }; }), calc: ['(positives + a × overall rate) / (rows + a), overall ' + f(prior), 'rare categories are pulled toward the overall rate'] };
  } });
  def('platt-scaling', { c: [['t', 'temperature T', 0.5, 4, 0.25, 2]], f: function (s) {
    var z = [4, 1, 0], p1 = softmax(z), p = softmax(z, s.t);
    return { rows: bars(['raw class 1', 'class 1 / T', 'class 2 / T', 'class 3 / T'], [p1[0]].concat(p), 1, 3, ['m', 'a', 'g', 'w']), calc: ['temperature: divide scores by T before softmax; the winner stays', 'Platt: p = σ(a·score + b). Isotonic: any non-decreasing step curve'] };
  } });

  /* ---------- LLM training ---------- */
  flow('sft', [['prompt: "Capital of France?"', 'a human-written pair'], ['target answer: "Paris."', 'loss only on the answer tokens'], ['model predicts each next token', 'cross-entropy against the target'], ['update weights', 'repeat over many pairs']]);
  flow('rlhf', [['two answers to one prompt', 'A and B'], ['a person picks A', 'preference label'], ['reward model learns to score A above B', 'now any answer gets a score'], ['policy is optimised for reward, with a KL penalty', 'so it does not drift far from where it began']]);
  def('ppo', { c: [['adv', 'advantage', ['good', 'bad'], 'good']], f: function (s) {
    var A = s.adv === 'good' ? 1 : -1, obj = function (r) { return Math.min(r * A, Math.max(0.8, Math.min(1.2, r)) * A); };
    return { plot: { x: [0, 2], y: [-2, 2], xl: 'ratio new/old probability', yl: 'objective', lines: [{ pts: line(0, 2, 100, obj) }, { pts: [[0, 0], [2, 2 * A]], cls: 'm', dash: true }], vx: A > 0 ? 1.2 : 0.8 }, calc: ['min(r·A, clip(r, 0.8, 1.2)·A)', A > 0 ? 'no extra reward beyond r = 1.2' : 'no extra reward below r = 0.8'] };
  } });
  def('dpo', { c: [['d', 'margin (chosen − rejected)', -3, 3, 0.5, 0]], f: function (s) {
    return { plot: { x: [-3, 3], y: [0, 3.2], xl: 'log-ratio margin', yl: 'loss', lines: [{ pts: line(-3, 3, 60, function (m) { return -Math.log(sig(m)); }) }], dots: [[s.d, -Math.log(sig(s.d)), 'b']] }, calc: ['margin = β [ln π(chosen)/π_ref − ln π(rejected)/π_ref]', 'loss = −ln σ(margin) = ' + f(-Math.log(sig(s.d)), 3)] };
  } });
  def('grpo', { c: [['r', 'reward of answer 1', 0, 1, 1, 1]], f: function (s) {
    var r = [s.r, 0, 0, 1], m = mean(r), sd = Math.sqrt(mean(r.map(function (v) { return (v - m) * (v - m); })));
    var a = r.map(function (v) { return sd ? (v - m) / sd : 0; });
    return { rows: r.map(function (v, i) { return { l: 'answer ' + (i + 1), c: [[v ? 'correct' : 'wrong', v ? 'g' : 'b'], [(a[i] >= 0 ? '+' : '') + f(a[i]), 'a']] }; }), calc: ['advantage = (reward − group mean) / group std', 'mean ' + f(m) + ', std ' + f(sd)] };
  } });
  def('lora', { c: [['r', 'rank r', 1, 64, 1, 8]], f: function (s) {
    var d = 4096, full = d * d, add = 2 * d * s.r;
    return { rows: [{ l: 'frozen W', bar: 1, v: (full / 1e6).toFixed(1) + 'M', cls: 'm' }, { l: 'A and B', bar: add / full, v: (add / 1e6).toFixed(3) + 'M', cls: 'a' }], calc: ['output = Wx + B(Ax), with A r×d and B d×r', 'd = 4096: train 2dr = ' + add.toLocaleString('en-US') + ' (' + f(100 * add / full) + '%)', 'QLoRA also stores W in 4 bits'] };
  } });
  def('distillation', { c: [['t', 'temperature', 1, 5, 0.5, 2]], f: function (s) {
    var T = softmax([5, 3, 1], s.t), S = softmax([3, 3, 1], s.t);
    var kl = sum(T.map(function (p, i) { return p * Math.log(p / S[i]); }));
    var rows = [];
    ['cat', 'lynx', 'car'].forEach(function (n, i) { rows.push({ l: 'teacher ' + n, bar: T[i], v: f(T[i]) }, { l: 'student ' + n, bar: S[i], v: f(S[i]), cls: 'g' }); });
    return { rows: rows, calc: ['loss = KL(teacher ‖ student) = ' + f(kl, 3), 'higher T shows which wrong answers are nearly right'] };
  } });
  def('mixed-precision', { c: [['s', 'loss scale 2^', 0, 16, 1, 0]], f: function (s) {
    var g = 2e-8, scaled = g * Math.pow(2, s.s), min = Math.pow(2, -24);
    var kept = scaled >= min / 2;
    return { rows: [{ l: 'true gradient', c: [['2e-8', 'a']] }, { l: 'scaled ×' + Math.pow(2, s.s), c: [[scaled.toExponential(1), 'a']] }, { l: 'in FP16', c: [[kept ? 'kept' : 'rounds to 0', kept ? 'g' : 'b']] }], calc: ['smallest FP16 subnormal = 2⁻²⁴ ≈ 6e-8', 'unscale in FP32 before the weight update'] };
  } });
  def('gradient-checkpointing', { c: [['k', 'keep every k-th layer', 1, 8, 1, 4]], f: function (s) {
    var n = 16, keep = Math.ceil(n / s.k);
    return { rows: [{ l: 'layers', c: R(n).map(function (i) { return [String(i + 1), i % s.k === 0 ? 'a' : 'm']; }) }], calc: ['activations stored: ' + keep + ' of ' + n, 'others are recomputed in the backward pass (extra forward work)'] };
  } });
  def('gradient-clipping', { c: [['c', 'max norm', 1, 10, 0.5, 2]], f: function (s) {
    var g = [6, 8], n = 10, k = Math.min(1, s.c / n);
    return { plot: { eq: true, x: [0, 8], y: [0, 9], h: 220, seg: [[0, 0, 6, 8, 'm'], [0, 0, g[0] * k, g[1] * k, 'a']], dots: [[6, 8, 'm', 'g'], [g[0] * k, g[1] * k, 'a', 'clipped']] }, calc: ['g ← g × min(1, max / |g|) = [' + f(6 * k, 1) + ', ' + f(8 * k, 1) + ']', 'same direction, shorter'] };
  } });

  /* ---------- evals ---------- */
  def('faithfulness', { t: { a: true, b: true, c: false }, f: function (s) {
    var claims = [['a', 'refunds within 30 days'], ['b', 'receipt needed'], ['c', 'shipping refunded too']];
    var n = claims.filter(function (c) { return s.t[c[0]]; }).length;
    return { rows: claims.map(function (c) { return { l: s.t[c[0]] ? 'supported' : 'not found', c: [[c[1], s.t[c[0]] ? 'g' : 'b', c[0]]] }; }), calc: ['faithfulness = supported claims / all claims = ' + n + ' / 3 = ' + f(n / 3)] };
  } });
  def('llm-judge', { c: [['o', 'shown first', ['answer A', 'answer B'], 'answer A']], f: function (s) {
    var a = s.o === 'answer A';
    return { rows: [{ l: 'prompt', c: [[a ? 'A, then B' : 'B, then A', 'm']] }, { l: 'judge picks', c: [[a ? 'A' : 'B', 'w']] }], calc: ['an illustrated position bias: the verdict follows the order', 'fix: judge both orders and count disagreement as a tie'] };
  } });
  def('pass-at-k', { c: [['p', 'one-try success p', 0.05, 0.95, 0.05, 0.7], ['k', 'tries k', 1, 10, 1, 3]], f: function (s) {
    var at = 1 - Math.pow(1 - s.p, s.k), hat = Math.pow(s.p, s.k);
    return { plot: { x: [1, 10], y: [0, 1], xl: 'k', lines: [{ pts: line(1, 10, 45, function (k) { return 1 - Math.pow(1 - s.p, k); }), cls: 'g' }, { pts: line(1, 10, 45, function (k) { return Math.pow(s.p, k); }), cls: 'b' }], vx: s.k }, calc: ['independent tries assumed', 'pass@k = 1 − (1−p)^k = ' + f(at, 3), 'pass^k = p^k = ' + f(hat, 3)] };
  } });
  def('cohens-kappa', { c: [['d', 'disagreements', 0, 30, 2, 10]], f: function (s) {
    var n = 100, both = 90 - s.d, neither = 10, po = (both + neither) / n;
    var a = (both + s.d / 2) / n, pe = a * a + (1 - a) * (1 - a), k = (po - pe) / (1 - pe);
    return { rows: [{ l: 'both yes', bar: both / n, v: String(both), cls: 'g' }, { l: 'both no', bar: neither / n, v: String(neither), cls: 'a' }, { l: 'split', bar: s.d / n, v: String(s.d), cls: 'b' }], calc: ['observed agreement ' + f(po) + ', chance agreement ' + f(pe), 'κ = (po − pe) / (1 − pe) = ' + f(k)] };
  } });
  def('benchmark-scores', { c: [['n', 'tasks', 100, 4000, 100, 500]], f: function (s) {
    var a = 0.6, b = 0.63, one = function (p) { return 1.96 * Math.sqrt(p * (1 - p) / s.n); };
    var gap = 1.96 * Math.sqrt((a * (1 - a) + b * (1 - b)) / s.n);
    return { rows: [{ l: 'model X 60%', bar: a, v: '±' + f(100 * one(a), 1) }, { l: 'model Y 63%', bar: b, v: '±' + f(100 * one(b), 1), cls: 'g' }],
      calc: ['95% margin of the gap, separate task sets: ±' + f(100 * gap, 1) + ' points', 'a 3-point gap is ' + (gap > b - a ? 'within the noise' : 'larger than the noise'), 'same tasks for both: use a paired test instead'] };
  } });
})();
