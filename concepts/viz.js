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
    if (row.l != null) {
      r.appendChild(el('span', 'cx-lab', row.l));
    }
    var body = el('div', 'cx-body');
    if (row.bar != null) {
      body.classList.add('cx-track');
      var w = Math.max(0, Math.min(1, row.bar));
      var fill = el('i', 'cx-' + (row.cls || 'a') + (w > 0 ? ' cx-some' : ''));
      fill.style.width = (w * 100) + '%';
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
        body.classList.add('cx-timed');
        ['cx-top', 'cx-end'].forEach(function (edge) {
          var n = el('b', 'cx-now ' + edge);
          n.style.left = (row.now / row.T * 100) + '%';
          body.appendChild(n);
        });
      }
    } else {
      body.classList.add('cx-cells');
      if (row.nw) body.classList.add('cx-nw');
      (row.c || []).forEach(function (c) {
        if (!Array.isArray(c)) c = [c];
        var cls = 'cx-cell ' + String(c[1] || 'p').split(' ').map(function (x) { return 'cx-' + x; }).join(' ');
        var cell;
        if (c[2] != null) {
          cell = el('button', cls, c[0]);
          cell.type = 'button';
          cell.dataset.k = c[2];
          cell.setAttribute('aria-pressed', String(!!state.t[c[2]]));
          cell.addEventListener('click', function () {
            state.t[c[2]] = !state.t[c[2]];
            redraw(c[2]);
          });
        } else {
          cell = el('span', cls, c[0]);
        }
        if (row.span) cell.style.gridColumn = 'span ' + row.span;
        body.appendChild(cell);
      });
    }
    r.appendChild(body);
    if (row.v != null) r.appendChild(el('span', 'cx-val', row.v));
    return r;
  }

  /* Every cell in a figure gets the same width; rows never stretch a leftover cell. */
  /* On a narrow figure, labels move above their rows: all of them, so bars and cells stay aligned. */
  function stackLabels(stage) {
    if (stage.clientWidth > 420) return;
    var long = [].some.call(stage.querySelectorAll('.cx-lab'), function (l) { return l.textContent.length > 14; });
    var cramped = [].some.call(stage.querySelectorAll('.cx-cells'), function (b) {
      var n = b.children.length;
      if (n < 2) return false;
      if (b.classList.contains('cx-nw') && b.firstChild.textContent.length > 1 && b.clientWidth / n < 36) return true;
      var most = Math.max.apply(null, [].map.call(b.children, function (c) { return c.textContent.length; }));
      return n * (most * 8 + 18) > b.clientWidth;
    });
    if (long || cramped) stage.classList.add('cx-stack');
  }

  function layoutCells(stage) {
    var bodies = [].slice.call(stage.querySelectorAll('.cx-cells'));
    var multi = bodies.filter(function (b) { return b.children.length > 1; });
    var len = function (c) { return c.textContent.length; };
    var maxN = 1, maxLen = 1, width = Infinity;
    multi.forEach(function (b) {
      width = Math.min(width, b.clientWidth);
      if (b.classList.contains('cx-nw')) return;
      maxN = Math.max(maxN, b.children.length);
      [].forEach.call(b.children, function (c) { maxLen = Math.max(maxLen, len(c)); });
    });
    var fit = Math.max(1, Math.floor((width + 3) / (maxLen * 8 + 18)));
    var cols = Math.min(maxN, fit);
    if (cols < maxN) while (cols > 1 && maxN % cols) cols--;
    bodies.forEach(function (b) {
      var n = b.children.length, own = cols;
      if (!n) return;
      if (b.classList.contains('cx-nw')) own = n * (parseInt((b.firstChild.style.gridColumn.match(/\d+/) || [1])[0], 10));
      else if (n === 1 && (maxN === 1 || len(b.firstChild) > maxLen)) own = 1;
      b.style.gridTemplateColumns = 'repeat(' + own + ', minmax(0, 1fr))';
    });
  }

  /* A label that does not fit its timeline segment moves to a key underneath. */
  function layoutTimelines(stage) {
    [].forEach.call(stage.querySelectorAll('.cx-tl'), function (body) {
      var key = null;
      [].forEach.call(body.querySelectorAll('i'), function (seg) {
        if (!seg.textContent || seg.scrollWidth <= seg.clientWidth) return;
        if (!key) { key = el('div', 'cx-key'); body.parentNode.insertAdjacentElement('afterend', key); }
        var item = el('span', '', seg.textContent);
        item.insertBefore(el('b', seg.className), item.firstChild);
        key.appendChild(item);
        seg.title = seg.textContent;
        seg.textContent = '';
      });
    });
  }

  function hitsSegment(box, s) {
    var t0 = 0, t1 = 1, dx = s[2] - s[0], dy = s[3] - s[1];
    var p = [-dx, dx, -dy, dy], q = [s[0] - box[0], box[2] - s[0], s[1] - box[1], box[3] - s[1]];
    for (var i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return false; continue; }
      var t = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
    return true;
  }
  function hitsCircle(box, c) {
    var x = Math.max(box[0], Math.min(c[0], box[2])), y = Math.max(box[1], Math.min(c[1], box[3]));
    return Math.hypot(x - c[0], y - c[1]) < c[2] + 1;
  }
  var overlap = function (a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; };

  function drawPlot(host, p) {
    var avail = Math.max(240, host.clientWidth || 320);
    var H = p.h || 210;
    var L = p.bare ? 8 : 40, R = 12, T = p.yl && !p.bare ? 24 : 14, B = p.bare ? 10 : 34;
    var tx = p.xt || p.x, ty = p.y;
    var W = avail;
    if (p.eq) {
      var dx = p.x[1] - p.x[0], dy = p.y[1] - p.y[0];
      W = Math.min(avail, Math.max(240, Math.round(L + R + (H - T - B) * dx / dy)));
      var unit = Math.min((W - L - R) / dx, (H - T - B) / dy);
      var mx = (p.x[0] + p.x[1]) / 2, my = (p.y[0] + p.y[1]) / 2, hx = (W - L - R) / unit / 2, hy = (H - T - B) / unit / 2;
      p = Object.assign({}, p, { x: [mx - hx, mx + hx], y: [my - hy, my + hy] });
    }
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': (p.yl || 'value') + ' against ' + (p.xl || 'input') });
    svg.dataset.ux = (W - L - R) / (p.x[1] - p.x[0]);
    svg.dataset.uy = (H - T - B) / (p.y[1] - p.y[0]);
    svg.dataset.area = [L, T, W - R, H - B].join(' ');
    if (p.eq) svg.dataset.eq = '1';
    if (p.spatial) svg.dataset.spatial = '1';
    function X(x) { return L + (x - p.x[0]) / (p.x[1] - p.x[0]) * (W - L - R); }
    function Y(y) { return H - B - (y - p.y[0]) / (p.y[1] - p.y[0]) * (H - T - B); }
    var taken = [], segs = [], circles = [];
    var wide = function (s) { return String(s).length * 7.3; };
    function txt(x, y, s, anchor, cls) {
      var t = sv('text', { x: x, y: y, 'text-anchor': anchor || 'start', 'class': cls || '' }, svg);
      t.textContent = s;
      var left = anchor === 'end' ? x - wide(s) : anchor === 'middle' ? x - wide(s) / 2 : x;
      taken.push([left, y - 10, left + wide(s), y + 3]);
    }
    var fmt = function (v) { return Math.abs(v) >= 1000 ? (v / 1000) + 'k' : String(+v.toFixed(2)); };
    if (!p.bare) {
      sv('path', { d: 'M' + L + ' ' + T + 'V' + (H - B) + 'H' + (W - R), 'class': 'cx-axis' }, svg);
      txt(L - 5, Y(ty[0]) + 4, fmt(ty[0]), 'end');
      txt(L - 5, Y(ty[1]) + 4, fmt(ty[1]), 'end');
      txt(X(tx[0]), H - B + 15, fmt(tx[0]), p.xt ? 'middle' : 'start');
      txt(X(tx[1]), H - B + 15, fmt(tx[1]), p.xt ? 'middle' : 'end');
      if (p.xl) txt((L + W - R) / 2, H - 5, p.xl, 'middle');
      if (p.yl) txt(4, 11, p.yl);
    }
    (p.rects || []).forEach(function (r) {
      sv('rect', { x: X(r[0]), y: Y(r[1] + r[3]), width: Math.max(0, X(r[0] + r[2]) - X(r[0])), height: Math.max(0, Y(r[1]) - Y(r[1] + r[3])), 'class': 'cx-r cx-s-' + (r[4] || 'a') }, svg);
    });
    (p.lines || []).forEach(function (l) {
      var pts = l.pts.map(function (q) { return [X(q[0]), Y(q[1])]; });
      for (var i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
      sv('path', { d: pts.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(''), 'class': 'cx-line cx-s-' + (l.cls || 'a') + (l.dash ? ' cx-dash' : '') + (l.ghost ? ' cx-gh' : '') }, svg);
    });
    (p.seg || []).forEach(function (s) {
      var c = [X(s[0]), Y(s[1]), X(s[2]), Y(s[3])];
      var parts = String(s[4] || 'm').split(' ');
      if (parts[1] !== 'gh') segs.push(c);
      sv('line', { x1: c[0], y1: c[1], x2: c[2], y2: c[3], 'class': 'cx-line cx-s-' + parts[0] + (parts[1] ? ' cx-gh' : '') }, svg);
    });
    if (p.vx != null) {
      segs.push([X(p.vx), T, X(p.vx), H - B]);
      sv('line', { x1: X(p.vx), x2: X(p.vx), y1: T, y2: H - B, 'class': 'cx-line cx-s-m cx-dash' }, svg);
    }
    (p.dots || []).forEach(function (d) {
      var parts = String(d[2] || 'a').split(' '), r = d[4] || 5;
      if (parts[1] !== 'gh') circles.push([X(d[0]), Y(d[1]), r]);
      sv('circle', { cx: X(d[0]), cy: Y(d[1]), r: r, 'class': 'cx-f-' + parts[0] + (parts[1] ? ' cx-gh' : '') }, svg);
    });
    /* Labels go where they cross no line, dot or other text. */
    var labels = (p.dots || []).filter(function (d) { return d[3]; }).map(function (d) { return [X(d[0]), Y(d[1]), d[4] || 5, d[3]]; })
      .concat((p.labels || []).map(function (l) { return [X(l[0]), Y(l[1]), 0, l[2]]; }));
    labels.forEach(function (l) {
      var w = wide(l[3]), best = null, cost = Infinity;
      [4, 10, 18, 28, 40].some(function (gap) {
        return [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]].some(function (dir) {
          var reach = l[2] + gap;
          var x0 = l[0] + dir[0] * reach - (dir[0] < 0 ? w : dir[0] === 0 ? w / 2 : 0);
          var y0 = l[1] + dir[1] * reach - (dir[1] < 0 ? 12 : dir[1] === 0 ? 6 : 0);
          var box = [x0, y0, x0 + w, y0 + 12];
          var c = (box[0] < 0 || box[2] > W || box[1] < 0 || box[3] > H ? 100 : 0) +
            segs.filter(function (s) { return hitsSegment(box, s); }).length +
            circles.filter(function (o) { return hitsCircle(box, o); }).length +
            taken.filter(function (o) { return overlap(box, o); }).length;
          if (c < cost) { cost = c; best = box; }
          return c === 0;
        });
      });
      var t = sv('text', { x: best[0], y: best[1] + 10, 'class': 'cx-lbl' }, svg);
      t.textContent = l[3];
      taken.push(best);
    });
    host.appendChild(svg);
  }

  function mount(fig) {
    var d = defs[fig.getAttribute('data-viz')];
    if (!d) return;
    var state = { t: Object.assign({}, d.t || {}) };
    var ctl = el('div', 'cx-ctl');
    var toggles = el('div', 'cx-tog');
    var ranges = el('div', 'cx-ranges');
    var stage = el('div', 'cx-stage');
    var calc = el('div', 'cx-calc');
    var inputs = {};
    var timer = null;

    function draw(focusKey) {
      if (state._cleanup) { state._cleanup(); state._cleanup = null; }
      var s = d.f(state);
      stage.textContent = '';
      if (s.flow) {
        var flowHost = el('div', 'cx-flow');
        stage.appendChild(flowHost);
        s.flow(flowHost, state);
      }
      (s.rows || []).forEach(function (row) { stage.appendChild(drawRow(row, state, draw)); });
      if (s.plot) {
        var host = el('div', 'cx-plot');
        stage.appendChild(host);
        drawPlot(host, s.plot);
      }
      stage.classList.remove('cx-stack');
      stackLabels(stage);
      layoutCells(stage);
      layoutTimelines(stage);
      calc.textContent = '';
      calc.hidden = !s.calc;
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
        if (c[2].length < 2) return;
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
        toggles.appendChild(seg);
      } else {
        state[key] = c[5];
        var box = el('div', 'cx-range');
        var head = el('div', 'cx-rhead');
        var name = el('span', '', c[1] + ' ');
        var out = el('output', '', String(c[5]));
        var inp = el('input');
        inp.type = 'range';
        inp.setAttribute('aria-label', c[1]);
        inp.min = c[2]; inp.max = c[3]; inp.step = c[4]; inp.value = c[5];
        inp.addEventListener('input', function () {
          state[key] = +inp.value;
          out.textContent = inp.value;
          draw();
        });
        name.appendChild(out);
        head.appendChild(name);
        box.appendChild(head);
        box.appendChild(inp);
        ranges.appendChild(box);
        inputs[key] = { inp: inp, out: out, head: head, c: c };
      }
    });

    if (d.play && inputs[d.play]) {
      var btn = el('button', 'cx-play', 'Play');
      btn.type = 'button';
      var stop = function () { clearInterval(timer); timer = null; btn.textContent = 'Play'; };
      btn.addEventListener('click', function () {
        if (timer) return stop();
        var i = inputs[d.play];
        /* restart: the first Play on an untouched slider tells the whole story. */
        if (+i.inp.value >= i.c[3] || (d.restart && i.inp.value == i.c[5])) i.inp.value = i.c[2];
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
      inputs[d.play].head.appendChild(btn);
    }

    fig.textContent = '';
    if (toggles.children.length) ctl.appendChild(toggles);
    if (ranges.children.length) { ranges.style.setProperty('--n', ranges.children.length); ctl.appendChild(ranges); }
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
    var fams = document.querySelector('.cx-fams'), on = fams && fams.querySelector('[aria-current="page"]');
    [].forEach.call(document.querySelectorAll('.cx-fams, .cx-rail'), function (list) {
      var mark = function () { list.classList.toggle('cx-scrolled', list.scrollLeft > 0); };
      list.addEventListener('scroll', mark, { passive: true });
      requestAnimationFrame(mark);
    });
    if (on) fams.scrollLeft += on.getBoundingClientRect().left - fams.getBoundingClientRect().left - (fams.clientWidth - on.offsetWidth) / 2;
    if (location.hash.length > 1) {
      var t = document.getElementById(location.hash.slice(1));
      if (t) requestAnimationFrame(function () { t.scrollIntoView(); });
    }
  });
})();
