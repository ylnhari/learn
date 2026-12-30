/* Ranking, classification, error and experiment visuals. Every number is computed here. */
(function () {
  'use strict';
  var C = window.CX, f = C.f, sum = C.sum, mean = C.mean, R = C.range, def = C.def, line = C.line;
  var yes = function (on) { return on ? 'g' : 'm'; };

  /* ---------- ranked list: click a result to flip its relevance ---------- */
  var T = { 0: false, 1: true, 2: false, 3: true, 4: true, 5: true };
  function rel(s) { return R(6).map(function (i) { return s.t[i] ? 1 : 0; }); }
  function list(s, k, mark) {
    return { l: 'rank', c: rel(s).map(function (r, i) { return [(i + 1) + (r ? ' ✓' : ' ✗'), (i < k ? (r ? 'g' : 'b') : 'm') + (mark ? mark(r, i < k) : ''), i]; }) };
  }
  var K = ['k', 'k', 1, 6, 1, 3];
  def('precision-at-k', { t: T, c: [K], f: function (s) {
    var hit = sum(rel(s).slice(0, s.k));
    return { rows: [list(s, s.k, function (r, top) { return !top ? ' x' : r ? ' k' : ''; })], calc: ['precision@k = relevant in top k / k', '= ' + hit + ' / ' + s.k + ' = ' + f(hit / s.k), 'below k is ignored (faded)'] };
  } });
  def('recall-at-k', { t: T, c: [K], f: function (s) {
    var all = sum(rel(s)), hit = sum(rel(s).slice(0, s.k));
    return { rows: [list(s, s.k, function (r, top) { return !r ? ' x' : top ? ' k' : ' w'; })], calc: ['recall@k = relevant in top k / all relevant', all ? '= ' + hit + ' / ' + all + ' = ' + f(hit / all) : 'no relevant items: undefined', 'yellow = relevant but missed'] };
  } });
  def('hit-rate-at-k', { c: [K], f: function (s) {
    var held = [2, 5, 1], hits = held.filter(function (r) { return r <= s.k; }).length;
    return { rows: held.map(function (r, u) { return { l: 'user ' + (u + 1), v: r <= s.k ? 'hit' : 'miss', c: R(6).map(function (i) { return [String(i + 1) + (i + 1 === r ? ' ✓' : ''), i + 1 === r ? (r <= s.k ? 'g' : 'b') : i < s.k ? 'a' : 'm']; }) }; }),
      calc: ['each user has one held-out item (✓)', 'hit rate@' + s.k + ' = ' + hits + ' / 3 = ' + f(hits / 3)] };
  } });
  def('mrr', { t: T, f: function (s) {
    var q = [rel(s), [1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0]];
    var rr = q.map(function (r) { var i = r.indexOf(1); return i < 0 ? 0 : 1 / (i + 1); });
    var first = q[0].indexOf(1);
    return { rows: [list(s, first < 0 ? 0 : first + 1)].concat(q.slice(1).map(function (r, n) {
      return { l: 'query ' + (n + 2), c: r.map(function (v, i) { return [(i + 1) + (v ? ' ✓' : ''), v ? 'g' : 'm']; }) };
    })), calc: ['MRR = mean of 1 / rank of first hit', '= (' + rr.map(function (v) { return f(v); }).join(' + ') + ') / 3 = ' + f(mean(rr))] };
  } });
  function ap(r) {
    var hits = 0, ps = [];
    r.forEach(function (v, i) { if (v) { hits++; ps.push(hits / (i + 1)); } });
    return { ps: ps, ap: ps.length ? mean(ps) : 0 };
  }
  def('average-precision', { t: T, f: function (s) {
    var a = ap(rel(s)), other = [1, 0, 0, 1, 0, 0], b = ap(other);
    return { rows: [list(s, 6), { l: 'query 2', c: other.map(function (v, i) { return [(i + 1) + (v ? ' ✓' : ''), v ? 'g' : 'm']; }) }],
      calc: ['AP = mean of precision at each relevant rank', a.ps.length ? 'query 1: (' + a.ps.map(function (v) { return f(v); }).join(' + ') + ') / ' + a.ps.length + ' = ' + f(a.ap) : 'query 1 has no relevant items: AP counted as 0', 'MAP = (' + f(a.ap) + ' + ' + f(b.ap) + ') / 2 = ' + f((a.ap + b.ap) / 2)] };
  } });
  def('ndcg', { c: [['o', 'order', ['system', 'ideal', 'worst'], 'system']], f: function (s) {
    var g = [1, 3, 0, 2, 0];
    var shown = g.slice();
    if (s.o !== 'system') shown.sort(function (a, b) { return s.o === 'ideal' ? b - a : a - b; });
    var dcg = function (a) { return sum(a.map(function (x, i) { return (Math.pow(2, x) - 1) / Math.log2(i + 2); })); };
    var best = g.slice().sort(function (a, b) { return b - a; });
    return { rows: shown.map(function (x, i) {
      var v = (Math.pow(2, x) - 1) / Math.log2(i + 2);
      return { l: '#' + (i + 1) + ' grade ' + x, bar: v / 7, v: f(v), cls: x ? 'a' : 'm' };
    }), calc: ['DCG = Σ (2^grade − 1) / log₂(rank + 1) = ' + f(dcg(shown)), 'NDCG = DCG / ideal DCG = ' + f(dcg(shown)) + ' / ' + f(dcg(best)) + ' = ' + f(dcg(shown) / dcg(best), 3)] };
  } });
  def('ctr', { c: [['n', 'clicks', 0, 40, 1, 12]], f: function (s) {
    return { rows: [{ l: 'shown', bar: 1, v: '400', cls: 'm' }, { l: 'clicked', bar: s.n / 40 * 0.4, v: String(s.n), cls: 'a' }],
      calc: ['CTR = clicks / impressions = ' + s.n + ' / 400 = ' + f(s.n / 4, 1) + '%'] };
  } });
  def('cvr', { c: [['b', 'buys', 0, 20, 1, 3]], f: function (s) {
    return { rows: [{ l: 'shown', bar: 1, v: '1000', cls: 'm' }, { l: 'clicked', bar: 0.2, v: '50', cls: 'a' }, { l: 'bought', bar: s.b / 250, v: String(s.b), cls: 'g' }],
      calc: ['CVR = buys / clicks = ' + s.b + ' / 50 = ' + f(s.b * 2, 0) + '%', 'CTR × CVR = 0.05 × ' + f(s.b / 50) + ' = ' + f(s.b / 1000, 3) + ' buys per impression'] };
  } });
  def('diversity', { c: [['l', 'relevance weight λ', 0, 1, 0.1, 0.7]], f: function (s) {
    var items = [['shoe A', 0.95, 'shoe'], ['shoe B', 0.93, 'shoe'], ['shoe C', 0.9, 'shoe'], ['sock', 0.7, 'sock'], ['bag', 0.6, 'bag']];
    var sim = function (a, b) { return a[2] === b[2] ? 0.9 : 0.1; };
    var left = items.slice(), out = [];
    while (out.length < 3) {
      var score = function (i) { return s.l * i[1] - (1 - s.l) * (out.length ? Math.max.apply(null, out.map(function (o) { return sim(i, o); })) : 0); };
      left.sort(function (a, b) { return score(b) - score(a); });
      out.push(left.shift());
    }
    var tag = function (i) { return [i[0] + ' ' + f(i[1]), i[2] === 'shoe' ? 'a' : i[2] === 'sock' ? 'g' : 'w']; };
    return { rows: [{ l: 'by score', c: items.slice(0, 3).map(tag) }, { l: 'MMR', c: out.map(tag) }],
      calc: ['pick max of λ·relevance − (1 − λ)·similarity to picked', 'λ = ' + s.l + ' gives ' + new Set(out.map(function (i) { return i[2]; })).size + ' kinds in the top 3'] };
  } });

  /* ---------- threshold classifiers ---------- */
  var P = [[0.05, 0], [0.12, 0], [0.2, 0], [0.31, 0], [0.38, 1], [0.44, 0], [0.55, 1], [0.61, 0], [0.72, 1], [0.8, 1], [0.88, 0], [0.95, 1]];
  function at(t) {
    var c = { tp: 0, fp: 0, fn: 0, tn: 0 };
    P.forEach(function (p) { c[p[0] >= t ? (p[1] ? 'tp' : 'fp') : (p[1] ? 'fn' : 'tn')]++; });
    return c;
  }
  var TH = ['th', 'threshold', 0, 1, 0.05, 0.5];
  var kind = function (p, t) { return p[0] >= t ? (p[1] ? 'TP' : 'FP') : (p[1] ? 'FN' : 'TN'); };
  var KCLS = { TP: 'g', TN: 'm', FP: 'b', FN: 'w' };
  /* mark(kind): 'k' = in the numerator, 'x' = not used by this metric. */
  function dots(t, mark) {
    var cell = function (p) { var k = kind(p, t); return [f(p[0]) + ' ' + k, KCLS[k] + (mark[k] ? ' ' + mark[k] : '')]; };
    return [{ l: 'flagged', c: P.filter(function (p) { return p[0] >= t; }).map(cell) },
      { l: 'passed', c: P.filter(function (p) { return p[0] < t; }).map(cell) }];
  }
  function thr(id, mark, calc) {
    def(id, { c: [TH], f: function (s) {
      var c = at(s.th);
      return { rows: dots(s.th, mark), calc: calc(c, c.tp + c.fp ? c.tp / (c.tp + c.fp) : null, c.tp / (c.tp + c.fn)).concat('outlined = top of the fraction, faded = not used') };
    } });
  }
  def('confusion-matrix', { c: [TH], f: function (s) {
    var c = at(s.th);
    return { rows: [{ l: '', nw: true, c: [['flagged', 'm'], ['passed', 'm']] },
      { l: 'really yes', nw: true, c: [['TP ' + c.tp, 'g'], ['FN ' + c.fn, 'w']] },
      { l: 'really no', nw: true, c: [['FP ' + c.fp, 'b'], ['TN ' + c.tn, 'm']] }],
      calc: ['12 cases, each in exactly one box', 'raising the threshold moves cases from "flagged" to "passed"'] };
  } });
  thr('accuracy', { TP: 'k', TN: 'k' }, function (c) { return ['(TP + TN) / all = (' + c.tp + ' + ' + c.tn + ') / 12 = ' + f((c.tp + c.tn) / 12)]; });
  thr('precision', { TP: 'k', FN: 'x', TN: 'x' }, function (c, p) { return ['TP / (TP + FP)', p == null ? 'nothing flagged: undefined' : '= ' + c.tp + ' / (' + c.tp + ' + ' + c.fp + ') = ' + f(p)]; });
  thr('recall', { TP: 'k', FP: 'x', TN: 'x' }, function (c, p, r) { return ['TP / (TP + FN) = ' + c.tp + ' / (' + c.tp + ' + ' + c.fn + ') = ' + f(r)]; });
  def('f1-score', { c: [TH], f: function (s) {
    var f3 = function (x) { return f(x, 3); };
    var c = at(s.th), p = c.tp + c.fp ? c.tp / (c.tp + c.fp) : 0, r = c.tp / (c.tp + c.fn), v = p + r ? 2 * p * r / (p + r) : 0;
    return { rows: [{ l: 'precision', bar: p, v: f3(p) }, { l: 'recall', bar: r, v: f3(r), cls: 'g' }, { l: 'F1', bar: v, v: f3(v), cls: 'w' }, { l: 'plain mean', bar: (p + r) / 2, v: f3((p + r) / 2), cls: 'm' }],
      calc: ['F1 = 2PR / (P + R) = 2 × ' + f3(p) + ' × ' + f3(r) + ' / (' + f3(p) + ' + ' + f3(r) + ') = ' + f3(v), 'it sits closer to the weaker of the two'] };
  } });

  function points(kind) {
    var ts = P.map(function (p) { return p[0]; }).sort(function (a, b) { return b - a; });
    var out = kind === 'roc' ? [[0, 0]] : [];
    ts.forEach(function (t) { var c = at(t); out.push(kind === 'roc' ? [c.fp / (c.fp + c.tn), c.tp / (c.tp + c.fn)] : [c.tp / (c.tp + c.fn), c.tp / (c.tp + c.fp)]); });
    return out;
  }
  def('roc-auc', { c: [TH], f: function (s) {
    var c = at(s.th), pos = P.filter(function (p) { return p[1]; }), neg = P.filter(function (p) { return !p[1]; }), win = 0;
    pos.forEach(function (a) { neg.forEach(function (b) { if (a[0] > b[0]) win++; }); });
    var x = c.fp / neg.length, y = c.tp / pos.length;
    return { plot: { x: [0, 1], y: [0, 1], xl: 'false positive rate', yl: 'true positive rate', lines: [{ pts: points('roc') }, { pts: [[0, 0], [1, 1]], cls: 'm', dash: true }], dots: [[x, y, 'b']] },
      calc: ['at ' + f(s.th) + ': TPR ' + f(y) + ', FPR ' + f(x), 'AUC = positives outranking negatives = ' + win + ' / ' + pos.length * neg.length + ' = ' + f(win / (pos.length * neg.length))] };
  } });
  def('pr-auc', { c: [TH], f: function (s) {
    var c = at(s.th), pts = points('pr');
    var apv = 0, prev = 0;
    pts.forEach(function (q) { apv += (q[0] - prev) * q[1]; prev = q[0]; });
    return { plot: { x: [0, 1], y: [0, 1], xl: 'recall', yl: 'precision', lines: [{ pts: pts }, { pts: [[0, 5 / 12], [1, 5 / 12]], cls: 'm', dash: true }], dots: c.tp + c.fp ? [[c.tp / (c.tp + c.fn), c.tp / (c.tp + c.fp), 'b']] : [] },
      calc: ['area as average precision = Σ Δrecall × precision = ' + f(apv), 'random baseline = positive rate = 5 / 12 = ' + f(5 / 12)] };
  } });
  def('log-loss', { c: [['p', 'predicted chance p', 0.01, 0.99, 0.01, 0.8]], f: function (s) {
    var a = -Math.log(s.p), b = -Math.log(1 - s.p);
    return { plot: { x: [0, 1], y: [0, 5], xl: 'predicted chance', yl: 'loss', lines: [{ pts: line(0.007, 1, 80, function (x) { return Math.min(5, -Math.log(x)); }), cls: 'g' }, { pts: line(0, 0.993, 80, function (x) { return Math.min(5, -Math.log(1 - x)); }), cls: 'b' }], dots: [[s.p, a, 'g'], [s.p, b, 'b']], vx: s.p },
      calc: ['it happened: −ln ' + f(s.p) + ' = ' + f(a), 'it did not: −ln(1 − ' + f(s.p) + ') = ' + f(b)] };
  } });
  def('brier-score', { c: [['p', 'rainy-day forecast', 0, 1, 0.05, 0.7]], f: function (s) {
    var y = [1, 1, 0, 1, 0], p = [s.p, 0.6, 0.2, 0.9, 0.4];
    var e = y.map(function (v, i) { return Math.pow(p[i] - v, 2); });
    return { rows: y.map(function (v, i) { return { l: 'p ' + f(p[i]) + ' → ' + v, bar: e[i], v: f(e[i], 3), cls: 'b' }; }), calc: ['Brier = mean of (p − outcome)² = ' + f(mean(e), 3)] };
  } });
  def('calibration', { c: [['o', 'overconfidence', 0, 3, 0.1, 1]], f: function (s) {
    var truth = [0.1, 0.3, 0.5, 0.7, 0.9], n = [30, 25, 20, 15, 10];
    var said = truth.map(function (q) { var z = Math.log(q / (1 - q)) * (1 + s.o); return 1 / (1 + Math.exp(-z)); });
    var ece = sum(truth.map(function (q, i) { return n[i] / 100 * Math.abs(q - said[i]); }));
    return { plot: { x: [0, 1], y: [0, 1], xl: 'predicted', yl: 'observed', lines: [{ pts: [[0, 0], [1, 1]], cls: 'm', dash: true }, { pts: said.map(function (p, i) { return [p, truth[i]]; }) }], dots: said.map(function (p, i) { return [p, truth[i], 'a']; }) },
      calc: ['ECE = Σ (bin share × |observed − predicted|) = ' + f(ece, 3)] };
  } });

  /* ---------- regression errors ---------- */
  var Y = [10, 12, 14, 15, 40];
  var PRED = ['c', 'constant guess', 5, 40, 1, 14];
  function errs(c) { return Y.map(function (y) { return y - c; }); }
  function reg(id, name, each, total, note) {
    def(id, { c: [PRED], f: function (s) {
      var e = errs(s.c), v = e.map(each), max = Math.max.apply(null, v) || 1;
      return { rows: Y.map(function (y, i) { return { l: 'actual ' + y, bar: v[i] / max, v: f(v[i], 1), cls: 'b' }; }), calc: [name + ' = ' + total(v), note] };
    } });
  }
  reg('mse', 'MSE', function (e) { return e * e; }, function (v) { return f(mean(v)); }, 'lowest at the mean, ' + f(mean(Y), 1));
  reg('mae', 'MAE', Math.abs, function (v) { return f(mean(v)); }, 'lowest at the median, 14');
  def('rmse', { c: [PRED], f: function (s) {
    var e = errs(s.c).map(Math.abs), sq = mean(e.map(function (v) { return v * v; })), r = Math.sqrt(sq), top = Math.max.apply(null, e.concat(r)) || 1;
    return { rows: e.map(function (v, i) { return { l: '|error| at ' + Y[i], bar: v / top, v: f(v, 1), cls: 'b' }; }).concat([{ l: 'RMSE', bar: r / top, v: f(r), cls: 'w' }, { l: 'MAE', bar: mean(e) / top, v: f(mean(e)), cls: 'm' }]),
      calc: ['RMSE = √' + f(sq) + ' = ' + f(r), 'same unit as the target, pulled up by big misses'] };
  } });
  def('wape', { c: [PRED], f: function (s) {
    var miss = sum(errs(s.c).map(Math.abs)), all = sum(Y), top = Math.max(miss, all);
    return { rows: [{ l: 'all |errors|', bar: miss / top, v: f(miss, 0), cls: 'b' }, { l: 'all actuals', bar: all / top, v: String(all), cls: 'm' }],
      calc: ['WAPE = ' + f(miss, 0) + ' / ' + all + ' = ' + f(100 * miss / all, 1) + '%', 'Σ|actual − forecast| / Σ|actual|'] };
  } });
  def('r-squared', { c: [['b', 'slope', 0, 4, 0.1, 2]], f: function (s) {
    var x = [1, 2, 3, 4, 5], y = [3, 4, 8, 9, 11], a = mean(y) - s.b * mean(x);
    var res = sum(y.map(function (v, i) { return Math.pow(v - a - s.b * x[i], 2); }));
    var tot = sum(y.map(function (v) { return Math.pow(v - mean(y), 2); }));
    return { plot: { x: [0, 6], y: [0, 14], lines: [{ pts: [[0, a], [6, a + 6 * s.b]] }, { pts: [[0, mean(y)], [6, mean(y)]], cls: 'm', dash: true }], seg: x.map(function (v, i) { return [v, y[i], v, a + s.b * v, 'b']; }), dots: x.map(function (v, i) { return [v, y[i], 'a']; }) },
      calc: ['R² = 1 − residual SS / total SS = 1 − ' + f(res, 1) + ' / ' + f(tot, 1) + ' = ' + f(1 - res / tot)] };
  } });
  def('quantile-loss', { c: [['q', 'quantile τ', 0.1, 0.9, 0.1, 0.8]], f: function (s) {
    var y = [2, 3, 5, 6, 8, 9, 11, 14, 18, 30];
    var loss = function (g) { return mean(y.map(function (v) { var e = v - g; return Math.max(s.q * e, (s.q - 1) * e); })); };
    var pts = line(0, 30, 300, loss), best = pts.reduce(function (a, b) { return b[1] < a[1] ? b : a; });
    return { plot: { x: [0, 30], y: [0, 20], xl: 'forecast', yl: 'loss', lines: [{ pts: pts }], dots: [[best[0], best[1], 'b', 'best ' + f(best[0], 0)]] },
      calc: ['short by e costs τ·e = ' + s.q + 'e; over by e costs ' + f(1 - s.q, 1) + 'e', 'best forecast ≈ the ' + Math.round(s.q * 100) + '% quantile of past demand'] };
  } });
  def('huber-loss', { c: [['d', 'switch point δ', 0.5, 3, 0.5, 1]], f: function (s) {
    var h = function (e) { var a = Math.abs(e); return a <= s.d ? 0.5 * e * e : s.d * (a - 0.5 * s.d); };
    return { plot: { x: [-4, 4], y: [0, 8], xl: 'error', yl: 'loss', lines: [{ pts: line(-4, 4, 80, function (e) { return 0.5 * e * e; }), cls: 'm', dash: true }, { pts: line(-4, 4, 80, h) }] },
      calc: ['error 3: half squared = 4.50, Huber = ' + f(h(3))] };
  } });
  def('interval-coverage', { c: [['w', 'half width', 1, 8, 0.5, 3]], f: function (s) {
    var y = [12, 15, 9, 20, 14, 18, 11, 25, 16, 13], g = [13, 14, 12, 17, 15, 17, 12, 18, 15, 14];
    var inside = y.map(function (v, i) { return Math.abs(v - g[i]) <= s.w; }), n = sum(inside.map(Number));
    return { plot: { x: [0, 11], y: [0, 30], xl: 'day', seg: g.map(function (v, i) { return [i + 1, v - s.w, i + 1, v + s.w, 'a']; }), dots: y.map(function (v, i) { return [i + 1, v, inside[i] ? 'g' : 'b']; }) },
      calc: ['coverage = inside / all = ' + n + ' / 10 = ' + n * 10 + '%', 'mean width = ' + f(2 * s.w, 1)] };
  } });
  def('relative-error', { c: [['x', 'true value', 1, 100, 1, 4]], f: function (s) {
    return { rows: [{ l: 'true', bar: s.x / 101, v: String(s.x), cls: 'a' }, { l: 'stored', bar: (s.x + 0.5) / 101, v: f(s.x + 0.5, 1), cls: 'g' }],
      calc: ['same absolute error 0.5', 'relative = 0.5 / ' + s.x + ' = ' + f(50 / s.x, 1) + '%'] };
  } });
  def('dynamic-range', { c: [['e', 'exponent bits', 2, 7, 1, 5]], f: function (s) {
    var m = 7 - s.e, bias = Math.pow(2, s.e - 1) - 1;
    var max = Math.pow(2, bias) * (2 - Math.pow(2, -m)), min = Math.pow(2, 1 - bias);
    return { rows: [{ l: 'exponent', bar: s.e / 8, v: s.e + ' bits', cls: 'a' }, { l: 'mantissa', bar: m / 8, v: m + ' bits', cls: 'g' }],
      calc: ['IEEE-style float, 1 sign + ' + s.e + ' + ' + m + ' bits', 'largest ' + max.toPrecision(3) + ', smallest normal ' + min.toPrecision(3), 'gap between neighbours ≈ ' + f(100 * Math.pow(2, -m), 1) + '% of the value'] };
  } });

  /* ---------- experiments ---------- */
  function Phi(z) { var t = 1 / (1 + 0.2316419 * Math.abs(z)); var d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); var p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
  function ztest(a, b, n) { var p = (a + b) / 2, se = Math.sqrt(2 * p * (1 - p) / n), z = (b - a) / se; return { z: z, p: 2 * (1 - Phi(Math.abs(z))) }; }
  def('ab-test', { c: [['b', 'B conversion %', 8, 14, 0.5, 11]], f: function (s) {
    var r = ztest(0.1, s.b / 100, 5000);
    return { rows: [{ l: 'A (old)', bar: 10 / 15, v: '10%', cls: 'm' }, { l: 'B (new)', bar: s.b / 15, v: s.b + '%', cls: 'a' }],
      calc: ['5000 users each, lift = ' + f(s.b - 10, 1) + ' points', 'z = ' + f(r.z) + ', two-sided p = ' + f(r.p, 3)] };
  } });
  def('p-value', { c: [['z', 'observed z', 0, 4, 0.1, 2]], f: function (s) {
    var pdf = function (x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); };
    var shade = [];
    R(80).forEach(function (i) { var x = -4 + i * 0.1 + 0.05; if (Math.abs(x) >= s.z) shade.push([x - 0.05, 0, 0.1, pdf(x), 'b']); });
    return { plot: { x: [-4, 4], y: [0, 0.45], xl: 'z if there is no effect', rects: shade, lines: [{ pts: line(-4, 4, 80, pdf) }], vx: s.z },
      calc: ['p = area beyond ±' + f(s.z, 1) + ' = ' + f(2 * (1 - Phi(s.z)), 4)] };
  } });
  def('confidence-interval', { c: [['n', 'sample size', 50, 2000, 50, 200]], f: function (s) {
    var p = 0.3, half = 1.96 * Math.sqrt(p * (1 - p) / s.n);
    return { plot: { x: [0.15, 0.45], y: [0, 1], h: 130, xl: 'conversion rate', seg: [[p - half, 0.5, p + half, 0.5, 'a'], [p - half, 0.35, p - half, 0.65, 'a'], [p + half, 0.35, p + half, 0.65, 'a']], dots: [[p, 0.5, 'a', '0.30']] },
      calc: ['95% CI ≈ p ± 1.96 √(p(1 − p)/n)', '= 0.30 ± ' + f(half, 3)] };
  } });
  function varSum(d) { var p = 0.1, q = p + d; return p * (1 - p) + q * (1 - q); }
  function power(n, d) { var z = d / Math.sqrt(varSum(d) / n); return Phi(z - 1.96) + Phi(-z - 1.96); }
  def('statistical-power', { c: [['n', 'users per arm', 1000, 40000, 1000, 8000], ['d', 'true lift, points', 0.5, 2, 0.25, 1]], f: function (s) {
    var need = Math.ceil(Math.pow(1.96 + 0.8416, 2) * varSum(s.d / 100) / Math.pow(s.d / 100, 2));
    return { plot: { x: [1000, 40000], y: [0, 1], xl: 'users per arm', yl: 'power', lines: [{ pts: line(1000, 40000, 60, function (n) { return power(n, s.d / 100); }) }, { pts: [[1000, 0.8], [40000, 0.8]], cls: 'm', dash: true }], dots: [[s.n, power(s.n, s.d / 100), 'b']] },
      calc: ['baseline 10%: power ≈ ' + f(100 * power(s.n, s.d / 100), 0) + '%', 'for 80% power: about ' + need.toLocaleString('en-US') + ' per arm'] };
  } });
  def('sample-ratio-mismatch', { c: [['a', 'users in A', 4700, 5300, 20, 5180]], f: function (s) {
    var b = 10000 - s.a, chi = Math.pow(s.a - 5000, 2) / 5000 + Math.pow(b - 5000, 2) / 5000, p = 2 * (1 - Phi(Math.sqrt(chi)));
    return { rows: [{ l: 'A', bar: s.a / 6000, v: String(s.a) }, { l: 'B', bar: b / 6000, v: String(b) }],
      calc: ['χ² = Σ (got − expected)² / expected = ' + f(chi), 'p = ' + (p < 0.001 ? p.toExponential(1) : p.toFixed(p < 0.01 ? 4 : 3)) + (p < 0.001 ? ' → broken split' : ' → consistent with 50/50')] };
  } });
  def('cuped', { c: [['on', 'CUPED', ['off', 'on'], 'off']], f: function (s) {
    var x = [2, 4, 5, 7, 9, 11], y = [3, 5, 5, 8, 10, 11];
    var cov = mean(x.map(function (v, i) { return (v - mean(x)) * (y[i] - mean(y)); })), vx = mean(x.map(function (v) { return Math.pow(v - mean(x), 2); }));
    var th = cov / vx;
    var adj = y.map(function (v, i) { return s.on === 'on' ? v - th * (x[i] - mean(x)) : v; });
    var vr = mean(adj.map(function (v) { return Math.pow(v - mean(adj), 2); }));
    return { rows: adj.map(function (v, i) { return { l: 'user ' + (i + 1) + ', before ' + x[i], bar: v / 12, v: f(v, 1) }; }),
      calc: ['adjusted = y − θ (x − mean x), θ = cov / var x = ' + f(th), 'mean ' + f(mean(adj)) + ', variance ' + f(vr)] };
  } });
  def('sequential-testing', { c: [['n', 'looks so far', 1, 20, 1, 6]], play: 'n', f: function (s) {
    var z = [0.6, 1.1, 0.9, 1.7, 2.1, 1.6, 1.2, 0.8, 1.4, 1.0, 0.5, 0.9, 0.7, 0.3, 0.8, 0.4, 0.6, 0.2, 0.5, 0.3];
    var crossed = z.slice(0, s.n).some(function (v) { return v > 1.96; });
    return { plot: { x: [1, 20], y: [0, 3.5], xl: 'look (no real effect)', yl: 'z', lines: [{ pts: z.slice(0, s.n).map(function (v, i) { return [i + 1, v]; }) }, { pts: [[1, 1.96], [20, 1.96]], cls: 'b', dash: true }], dots: [[s.n, z[s.n - 1], 'a']] },
      calc: ['looking once at the end: 5% false wins', crossed ? 'this peeker already declared a false win at look 5' : 'not crossed yet', '20 looks push the false-win rate to roughly 25%'] };
  } });
  def('bootstrap', { c: [['r', 'resample', 1, 8, 1, 1]], play: 'r', f: function (s) {
    var x = [2, 3, 3, 5, 8, 13], seed = 7, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    var all = R(200).map(function () { return R(6).map(function () { return x[Math.floor(rnd() * 6)]; }); });
    var means = all.map(mean).sort(function (a, b) { return a - b; });
    return { rows: [{ l: 'data', c: x.map(String) }, { l: 'resample ' + s.r, c: all[s.r - 1].map(function (v) { return [String(v), 'a']; }), v: 'mean ' + f(mean(all[s.r - 1])) }],
      calc: ['200 resamples → middle 95% of means', f(means[5]) + ' to ' + f(means[194])] };
  } });
  def('variance', { c: [['s', 'spread', 0, 3, 0.25, 1]], f: function (s) {
    var x = [-2, -1, 0, 1, 2].map(function (v) { return 10 + v * s.s; }), v = mean(x.map(function (q) { return Math.pow(q - 10, 2); }));
    return { plot: { x: [2, 18], y: [0, 1], h: 120, seg: x.map(function (q) { return [10, 0.5, q, 0.5, 'b']; }), dots: x.map(function (q) { return [q, 0.5, 'a']; }), vx: 10 },
      calc: ['variance = mean of (x − mean)² = ' + f(v), 'standard deviation = √ = ' + f(Math.sqrt(v))] };
  } });
  def('kl-divergence', { c: [['q', 'model chance of A', 0.05, 0.9, 0.05, 0.2]], f: function (s) {
    var P = [0.6, 0.3, 0.1], rest = 1 - s.q, Q = [s.q, rest * 0.6, rest * 0.4];
    var kl = function (a, b) { return sum(a.map(function (p, i) { return p * Math.log(p / b[i]); })); };
    var rows = [];
    ['A', 'B', 'C'].forEach(function (n, i) { rows.push({ l: 'P(' + n + ')', bar: P[i], v: f(P[i]), cls: 'a' }, { l: 'Q(' + n + ')', bar: Q[i], v: f(Q[i]), cls: 'g' }); });
    return { rows: rows, calc: ['KL(P‖Q) = Σ P ln(P/Q) = ' + f(kl(P, Q), 3), 'KL(Q‖P) = ' + f(kl(Q, P), 3) + ' (different)'] };
  } });
  def('inverse-propensity-weighting', { c: [['cl', 'weight cap', 1, 20, 1, 20]], f: function (s) {
    var rows = [['rank 1', 0.8, 40], ['rank 3', 0.4, 16], ['rank 8', 0.1, 6]];
    return { rows: rows.map(function (r) { var w = Math.min(s.cl, 1 / r[1]); return { l: r[0] + ', seen ' + Math.round(r[1] * 100) + '%', bar: r[2] * w / 60, v: r[2] + ' × ' + f(w, 1) + ' = ' + f(r[2] * w, 0), cls: 'a' }; }),
      calc: ['weighted clicks = clicks / chance of being seen', 'capping the weight trades bias for less noise'] };
  } });
  def('drift', { c: [['m', 'shift', 0, 3, 0.25, 1]], f: function (s) {
    var g = function (mu) { return function (x) { return Math.exp(-(x - mu) * (x - mu) / 2); }; };
    var tv = 2 * Phi(s.m / 2) - 1;
    return { plot: { x: [-4, 7], y: [0, 1.1], xl: 'feature value', lines: [{ pts: line(-4, 7, 100, g(0)), cls: 'm' }, { pts: line(-4, 7, 100, g(s.m)), cls: 'b' }] },
      calc: ['grey: training. red: today, mean moved ' + f(s.m) + ' sd', 'share of probability that moved = ' + f(100 * tv, 0) + '%'] };
  } });
  def('training-serving-skew', { c: [['d', 'days counted live', 5, 7, 1, 5]], f: function (s) {
    var v = [4, 0, 2, 3, 1, 6, 5], train = sum(v), live = sum(v.slice(7 - s.d));
    return { rows: [{ l: 'training: 7 days', bar: train / 24, v: String(train), cls: 'g' }, { l: 'serving: ' + s.d + ' days', bar: live / 24, v: String(live), cls: train === live ? 'g' : 'b' }],
      calc: [train === live ? 'same code path, same value' : 'same feature name, different number: skew of ' + (train - live)] };
  } });
  def('point-in-time-join', { c: [['t', 'label time (day)', 1, 9, 1, 5]], play: 't', f: function (s) {
    var v = [[1, 100], [4, 130], [7, 90]], ok = v.filter(function (x) { return x[0] <= s.t; }).pop();
    return { rows: [{ l: 'balance history', c: v.map(function (x) { return ['day ' + x[0] + ': ' + x[1], x === ok ? 'g' : x[0] > s.t ? 'b' : 'm']; }) }],
      calc: ['label on day ' + s.t + ' may use: ' + ok[1], 'latest value (90) would ' + (s.t >= 7 ? 'be fine here' : 'leak the future')] };
  } });
})();
