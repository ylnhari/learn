/* Tiny renderer for the concept visuals.
   CX.def(id, {c: [controls], t: {toggles}, play: controlKey, f: state => scene})
   control: [key, label, min, max, step, start]  or  [key, label, [options], start]
   scene:   {rows: [...], plot: {...}, calc: [lines]} */
(function () {
  'use strict';
  var defs = {};
  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function sv(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function drawRow(row, state, redraw) {
    var r = el('div', 'cx-row');
    if (row.l != null) r.appendChild(el('span', 'cx-lab', row.l));
    var body = el('div', 'cx-body');
    if (row.bar != null) {
      body.classList.add('cx-track');
      var fill = el('i', 'cx-' + (row.cls || 'a'));
      fill.style.width = (Math.max(0, Math.min(1, row.bar)) * 100) + '%';
      body.appendChild(fill);
    } else if (row.tl) {
      body.classList.add('cx-tl');
      row.tl.forEach(function (s) {
        var b = el('i', 'cx-' + (s[2] || 'a'), s[3] || '');
        b.style.left = (s[0] / row.T * 100) + '%';
        b.style.width = (Math.max(0, s[1] - s[0]) / row.T * 100) + '%';
        body.appendChild(b);
      });
      if (row.now != null) {
        var n = el('b', 'cx-now');
        n.style.left = (row.now / row.T * 100) + '%';
        body.appendChild(n);
      }
    } else {
      body.classList.add('cx-cells');
      if (row.nw) body.classList.add('cx-nw');
      (row.c || []).forEach(function (c) {
        if (!Array.isArray(c)) c = [c];
        var cell;
        if (c[2] != null) {
          cell = el('button', 'cx-cell cx-' + (c[1] || 'p'), c[0]);
          cell.type = 'button';
          cell.dataset.k = c[2];
          cell.setAttribute('aria-pressed', String(!!state.t[c[2]]));
          cell.addEventListener('click', function () {
            state.t[c[2]] = !state.t[c[2]];
            redraw(c[2]);
          });
        } else {
          cell = el('span', 'cx-cell cx-' + (c[1] || 'p'), c[0]);
        }
        body.appendChild(cell);
      });
    }
    r.appendChild(body);
    if (row.v != null) r.appendChild(el('span', 'cx-val', row.v));
    return r;
  }

  function drawPlot(host, p) {
    var W = Math.max(240, host.clientWidth || 320);
    var H = p.h || 210;
    var L = 40, R = 12, T = 14, B = 34;
    if (p.eq) {
      var dx = p.x[1] - p.x[0], dy = p.y[1] - p.y[0], unit = Math.min((W - L - R) / dx, (H - T - B) / dy);
      var mx = (p.x[0] + p.x[1]) / 2, my = (p.y[0] + p.y[1]) / 2, hx = (W - L - R) / unit / 2, hy = (H - T - B) / unit / 2;
      p = Object.assign({}, p, { x: [+(mx - hx).toFixed(2), +(mx + hx).toFixed(2)], y: [+(my - hy).toFixed(2), +(my + hy).toFixed(2)] });
    }
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': (p.yl || 'value') + ' against ' + (p.xl || 'input') });
    function X(x) { return L + (x - p.x[0]) / (p.x[1] - p.x[0]) * (W - L - R); }
    function Y(y) { return H - B - (y - p.y[0]) / (p.y[1] - p.y[0]) * (H - T - B); }
    function txt(x, y, s, anchor, cls) {
      var t = sv('text', { x: x, y: y, 'text-anchor': anchor || 'start', 'class': cls || '' }, svg);
      t.textContent = s;
    }
    var fmt = function (v) { return Math.abs(v) >= 1000 ? (v / 1000) + 'k' : String(+v.toFixed(2)); };
    if (!p.bare) {
    sv('path', { d: 'M' + L + ' ' + T + 'V' + (H - B) + 'H' + (W - R), 'class': 'cx-axis' }, svg);
    txt(L - 5, H - B + 4, fmt(p.y[0]), 'end');
    txt(L - 5, T + 6, fmt(p.y[1]), 'end');
    txt(L, H - B + 15, fmt(p.x[0]));
    txt(W - R, H - B + 15, fmt(p.x[1]), 'end');
    }
    if (p.xl) txt((L + W - R) / 2, H - 5, p.xl, 'middle');
    if (p.yl) txt(L + 6, T + 6, p.yl);
    (p.rects || []).forEach(function (r) {
      sv('rect', { x: X(r[0]), y: Y(r[1] + r[3]), width: Math.max(0, X(r[0] + r[2]) - X(r[0])), height: Math.max(0, Y(r[1]) - Y(r[1] + r[3])), 'class': 'cx-r cx-s-' + (r[4] || 'a') }, svg);
    });
    (p.lines || []).forEach(function (l) {
      sv('path', { d: l.pts.map(function (q, i) { return (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1); }).join(''), 'class': 'cx-line cx-s-' + (l.cls || 'a') + (l.dash ? ' cx-dash' : '') }, svg);
    });
    (p.seg || []).forEach(function (s) {
      sv('line', { x1: X(s[0]), y1: Y(s[1]), x2: X(s[2]), y2: Y(s[3]), 'class': 'cx-line cx-s-' + (s[4] || 'm') }, svg);
    });
    if (p.vx != null) sv('line', { x1: X(p.vx), x2: X(p.vx), y1: T, y2: H - B, 'class': 'cx-line cx-s-m cx-dash' }, svg);
    (p.dots || []).forEach(function (d) {
      sv('circle', { cx: X(d[0]), cy: Y(d[1]), r: d[4] || 5, 'class': 'cx-f-' + (d[2] || 'a') }, svg);
      if (d[3]) {
        var right = X(d[0]) > W - 90;
        txt(X(d[0]) + (right ? -8 : 8), Math.max(T + 8, Y(d[1]) - 6), d[3], right ? 'end' : 'start');
      }
    });
    host.appendChild(svg);
  }

  function mount(fig) {
    var d = defs[fig.getAttribute('data-viz')];
    if (!d) return;
    var state = { t: Object.assign({}, d.t || {}) };
    var ctl = el('div', 'cx-ctl');
    var stage = el('div', 'cx-stage');
    var calc = el('div', 'cx-calc');
    var inputs = {};
    var timer = null;

    function draw(focusKey) {
      var s = d.f(state);
      stage.textContent = '';
      (s.rows || []).forEach(function (row) { stage.appendChild(drawRow(row, state, draw)); });
      if (s.plot) {
        var host = el('div', 'cx-plot');
        stage.appendChild(host);
        drawPlot(host, s.plot);
      }
      calc.textContent = '';
      (s.calc || []).forEach(function (line) { calc.appendChild(el('div', '', line)); });
      if (focusKey != null) {
        var f = stage.querySelector('[data-k="' + focusKey + '"]');
        if (f) f.focus({ preventScroll: true });
      }
    }

    (d.c || []).forEach(function (c) {
      var key = c[0];
      if (Array.isArray(c[2])) {
        state[key] = c[3] != null ? c[3] : c[2][0];
        var seg = el('span', 'cx-seg');
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', c[1]);
        c[2].forEach(function (o) {
          var b = el('button', 'cx-opt', o);
          b.type = 'button';
          b.setAttribute('aria-pressed', String(o === state[key]));
          b.addEventListener('click', function () {
            state[key] = o;
            [].forEach.call(seg.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
            draw();
          });
          seg.appendChild(b);
        });
        ctl.appendChild(seg);
      } else {
        state[key] = c[5];
        var lab = el('label', 'cx-range');
        var name = el('span', '', c[1] + ' ');
        var out = el('output', '', String(c[5]));
        var inp = el('input');
        inp.type = 'range';
        inp.min = c[2]; inp.max = c[3]; inp.step = c[4]; inp.value = c[5];
        inp.addEventListener('input', function () {
          state[key] = +inp.value;
          out.textContent = inp.value;
          draw();
        });
        name.appendChild(out);
        lab.appendChild(name);
        lab.appendChild(inp);
        ctl.appendChild(lab);
        inputs[key] = { inp: inp, out: out, c: c };
      }
    });

    if (d.play && inputs[d.play]) {
      var btn = el('button', 'cx-play', 'Play');
      btn.type = 'button';
      var stop = function () { clearInterval(timer); timer = null; btn.textContent = 'Play'; };
      btn.addEventListener('click', function () {
        if (timer) return stop();
        var i = inputs[d.play];
        if (+i.inp.value >= i.c[3]) i.inp.value = i.c[2];
        btn.textContent = 'Pause';
        var step = function () {
          state[d.play] = +i.inp.value;
          i.out.textContent = i.inp.value;
          draw();
          if (+i.inp.value >= i.c[3]) return stop();
          i.inp.value = +i.inp.value + +i.c[4];
        };
        step();
        if (+i.inp.value < i.c[3] || timer === null) timer = setInterval(step, 650);
      });
      ctl.appendChild(btn);
    }

    fig.textContent = '';
    if (ctl.children.length) fig.appendChild(ctl);
    fig.appendChild(stage);
    fig.appendChild(calc);
    draw();

    if (window.ResizeObserver) {
      var last = fig.clientWidth;
      new ResizeObserver(function () {
        if (Math.abs(fig.clientWidth - last) > 2) { last = fig.clientWidth; draw(); }
      }).observe(fig);
    }
  }

  var f = function (v, d) { return (+v).toFixed(d == null ? 2 : d).replace(/^-(0(\.0*)?)$/, '$1'); };
  var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
  var mean = function (a) { return a.length ? sum(a) / a.length : 0; };
  var range = function (n) { return Array.from({ length: n }, function (_, i) { return i; }); };
  var line = function (a, b, n, fn) { return range(n + 1).map(function (i) { var x = a + (b - a) * i / n; return [x, fn(x)]; }); };

  window.CX = {
    f: f, sum: sum, mean: mean, range: range, line: line,
    def: function (id, d) { defs[id] = d; },
    mountAll: function () { [].forEach.call(document.querySelectorAll('figure[data-viz]'), mount); },
    has: function (id) { return !!defs[id]; }
  };
  document.addEventListener('DOMContentLoaded', function () {
    window.CX.mountAll();
    if (location.hash.length > 1) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) requestAnimationFrame(function () { t.scrollIntoView(); });
    }
  });
})();
