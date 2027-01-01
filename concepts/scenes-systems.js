/* Serving, inference, parallelism, quantisation and systems visuals. */
(function () {
  'use strict';
  var C = window.CX, f = C.f, sum = C.sum, mean = C.mean, R = C.range, def = C.def, line = C.line;
  var n3 = function (v) { return (+v.toPrecision(3)).toLocaleString('en-US'); };
  function stepper(id, frames, label) {
    def(id, { c: [['i', label || 'step', 1, frames.length, 1, 1]], play: 'i', f: function (s) { return frames[s.i - 1]; } });
  }
  var tl = function (l, T, segs, now) { return { l: l, tl: segs, T: T, now: now }; };
  var NOW = function (max, start) { return ['t', 'time', 0, max, 1, start]; };
  var clip = function (segs, t) { return segs.filter(function (s) { return s[0] < t; }).map(function (s) { return [s[0], Math.min(s[1], t), s[2], s[3]]; }); };

  /* ---------- serving metrics ---------- */
  var plu = function (n, s) { return n + ' ' + s + (n === 1 ? '' : 's'); };
  var rmNow = function () { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var svEl = function (tag, attrs, parent) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  var mkBtn = function (cls, text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    return b;
  };
  def('latency', { c: [['q', 'requests ahead (80 ms each)', 0, 5, 1, 2], ['w', 'work (ms)', 50, 400, 50, 200]], f: function (s) {
    var wait = s.q * 80, total = 20 + wait + s.w + 20;
    var drawHop = function (host, state) {
      var head = document.createElement('div'); head.className = 'cx-flow-head';
      var leg = document.createElement('div'); leg.className = 'cx-flow-leg';
      leg.innerHTML = '<span><i class="is-req"></i>request</span><span><i class="is-res"></i>response</span>';
      var replay = mkBtn('cx-replay', 'Replay');
      replay.setAttribute('aria-label', 'Replay request hop animation');
      head.appendChild(leg); head.appendChild(replay); host.appendChild(head);

      var grid = document.createElement('div'); grid.className = 'cx-hop-nodes';
      grid.setAttribute('role', 'img');
      grid.setAttribute('aria-label', 'Request hop path from client to queue to server and back to client');
      var hopNodes = [
        ['Client', '20 ms', ''],
        ['Queue', wait + ' ms', wait ? ' is-w' : ''],
        ['Server', s.w + ' ms', ' is-a'],
        ['Client', '20 ms', ' is-g']
      ];
      grid.innerHTML = hopNodes.map(function (n) {
        return '<div class="cx-hop-node' + n[2] + '"><b>' + n[0] + '</b><small>' + n[1] + '</small></div>';
      }).join('');
      host.appendChild(grid);

      var track = document.createElement('div'); track.className = 'cx-flow-track-wrap is-hop'; track.setAttribute('aria-hidden', 'true');
      var hopStops = [
        { dc: 'var(--site-accent)', rl: 'transparent', rr: 'var(--site-accent)' },
        { dc: wait ? 'var(--cx-w)' : 'var(--site-line)', rl: 'var(--site-accent)', rr: 'var(--site-accent)' },
        { dc: 'var(--site-accent)', rl: 'var(--site-accent)', rr: 'var(--cx-g)' },
        { dc: 'var(--cx-g)', rl: 'var(--cx-g)', rr: 'transparent' }
      ];
      var dotEls = hopStops.map(function (st, i) {
        var col = document.createElement('div'); col.className = 'cx-track-col';
        col.style.setProperty('--rail-l', st.rl);
        col.style.setProperty('--rail-r', st.rr);
        var d = document.createElement('span'); d.className = 'cx-track-dot'; d.dataset.stop = String(i);
        d.style.setProperty('--dot-c', st.dc);
        col.appendChild(d); track.appendChild(col);
        return d;
      });
      var tok = document.createElement('span'); tok.className = 'cx-track-tok';
      tok.setAttribute('data-flow-token', 'latency-req');
      tok.setAttribute('data-stop', '0');
      tok.style.setProperty('--tok-c', 'var(--site-accent)');
      track.appendChild(tok);
      host.appendChild(track);

      var status = document.createElement('div'); status.className = 'cx-flow-status'; status.setAttribute('aria-live', 'polite');
      status.textContent = 'Press Replay to follow one request';
      host.appendChild(status);

      var raf = 0;
      var stopCenter = function (i) {
        var tr = track.getBoundingClientRect();
        var dr = dotEls[i].getBoundingClientRect();
        if (tr.width > 0 && dr.width > 0) return dr.left + dr.width / 2 - tr.left;
        return null;
      };
      var fallbackPct = [12.5, 37.5, 62.5, 87.5];
      var setTok = function (idxA, idxB, u, col, label) {
        var xa = stopCenter(idxA), xb = stopCenter(idxB);
        if (xa != null && xb != null) {
          var x = xa + (xb - xa) * u;
          tok.style.left = x.toFixed(1) + 'px';
          tok.setAttribute('data-x', String(Math.round(x * 10) / 10));
        } else {
          var pct = fallbackPct[idxA] + (fallbackPct[idxB] - fallbackPct[idxA]) * u;
          tok.style.left = pct.toFixed(2) + '%';
          tok.setAttribute('data-x', pct.toFixed(2) + '%');
        }
        tok.setAttribute('data-stop', String(u >= 0.99 ? idxB : idxA));
        if (col) tok.style.setProperty('--tok-c', col);
        if (label) status.textContent = label;
      };
      setTok(0, 0, 0, 'var(--site-accent)', null);
      requestAnimationFrame(function () { if (!raf) setTok(0, 0, 0, 'var(--site-accent)', null); });
      var cancel = function () { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
      state._cleanup = cancel;

      replay.onclick = function () {
        cancel();
        if (rmNow()) {
          setTok(3, 3, 1, 'var(--cx-g)', 'Done · ' + total + ' ms round trip (reduced motion)');
          return;
        }
        var dOut = 280, dQ = Math.max(80, wait * 2.1), dW = Math.max(180, s.w * 2.1), dBack = 280;
        var dSum = dOut + dQ + dW + dBack;
        var t0 = performance.now();
        var tick = function (now) {
          var e = now - t0;
          if (e < dOut) {
            setTok(0, 1, e / dOut, 'var(--site-accent)', 'Outbound · 20 ms');
          } else if (e < dOut + dQ) {
            setTok(1, 1, 0, 'var(--cx-w)', 'Queued · ' + wait + ' ms (' + plu(s.q, 'request') + ' ahead)');
          } else if (e < dOut + dQ + dW) {
            setTok(1, 2, Math.min(1, (e - dOut - dQ) / (dW * 0.45)), 'var(--site-accent)', 'Working · ' + s.w + ' ms');
          } else if (e < dSum) {
            setTok(2, 3, (e - dOut - dQ - dW) / dBack, 'var(--cx-g)', 'Return · 20 ms');
          } else {
            setTok(3, 3, 1, 'var(--cx-g)', 'Done · ' + total + ' ms round trip');
            raf = 0;
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      };
    };
    return { flow: drawHop, calc: ['network + queue + work + network', '= 20 + ' + wait + ' + ' + s.w + ' + 20 = ' + total + ' ms'] };
  } });
  var LAT = [42, 45, 47, 48, 50, 51, 52, 53, 55, 56, 58, 60, 62, 65, 70, 75, 90, 140, 420, 1300];
  def('percentile-latency', { c: [['p', 'percentile', 50, 99, 1, 95]], f: function (s) {
    var rank = Math.ceil(s.p / 100 * LAT.length), v = LAT[rank - 1];
    return { rows: [{ l: '20 requests (ms)', c: LAT.map(function (x, i) { return [String(x), i === rank - 1 ? 'b' : i < rank ? 'a' : 'm']; }) }], calc: ['nearest rank: ceil(' + s.p + '% × 20) = #' + rank, 'p' + s.p + ' = ' + v + ' ms, mean = ' + f(mean(LAT), 0) + ' ms'] };
  } });
  def('coordinated-omission', { c: [['m', 'load tester', ['waits for reply', 'fixed schedule'], 'waits for reply']], f: function (s) {
    var lat = s.m === 'waits for reply' ? [1, 1, 6, 1, 1] : [1, 1, 6, 5, 4, 3, 2, 1, 1, 1];
    var over = lat.filter(function (x) { return x > 1; }).length;
    return { rows: [{ l: 'recorded (s)', c: lat.map(function (x) { return [x + 's', x > 1 ? 'b' : 'g']; }) }], calc: ['one 6 s stall, a request due every second', 'slow samples: ' + over + ' of ' + lat.length + ', mean ' + f(mean(lat), 1) + ' s'] };
  } });
  var TOK = function (s) {
    var segs = [[0, s.q, 'w', ''], [s.q, s.q + s.p, 'a', 'prefill']];
    R(8).forEach(function (i) { var a = s.q + s.p + i * s.i; segs.push([a, a + s.i * 0.8, 'g']); });
    return segs;
  };
  var TC = [['q', 'queue (ms)', 0, 400, 50, 100], ['p', 'prefill (ms)', 50, 800, 50, 300], ['i', 'per token (ms)', 10, 100, 10, 40]];
  def('ttft', { c: TC, f: function (s) {
    return { rows: [tl('stream', 2000, TOK(s)), tl('TTFT', 2000, [[0, s.q + s.p, 'b']])], calc: ['yellow: queue, purple: prefill, green: tokens', 'TTFT = queue + prefill (+ first decode) ≈ ' + (s.q + s.p) + ' ms'] };
  } });
  def('inter-token-latency', { c: TC, f: function (s) {
    var T = s.i * 3, tok = function (n) { return [n * s.i + s.i * 0.1, n * s.i + s.i * 0.4, 'g']; };
    return { rows: [tl('zoom in', T, [tok(0), tok(1), tok(2)]), tl('ITL', T, [[s.i * 0.1, s.i * 1.1, 'b']])],
      calc: ['ITL = gap between two tokens = ' + s.i + ' ms → ' + f(1000 / s.i, 0) + ' tokens/s per user', '8 tokens arrive after ≈ ' + (s.q + s.p + 7 * s.i) + ' ms'] };
  } });
  def('throughput', { c: [['b', 'batch size', 1, 64, 1, 8]], f: function (s) {
    var step = function (b) { return 20 + 1.5 * b; }, tp = s.b / step(s.b) * 1000;
    return { plot: { x: [1, 64], y: [0, 600], xl: 'batch', yl: 'tokens/s', lines: [{ pts: line(1, 64, 63, function (b) { return b / step(b) * 1000; }) }], dots: [[s.b, tp, 'b']] }, calc: ['illustrative step time = 20 + 1.5 × batch ms', 'total ' + f(tp, 0) + ' tokens/s, per user ' + f(1000 / step(s.b), 0) + ' tokens/s'] };
  } });
  def('qps', { c: [['d', 'daily requests (millions)', 1, 100, 1, 10], ['p', 'peak factor', 1, 5, 0.5, 3]], f: function (s) {
    var avg = s.d * 1e6 / 86400;
    return { rows: [{ l: 'average', bar: avg / 5800, v: n3(avg) }, { l: 'peak', bar: avg * s.p / 5800, v: n3(avg * s.p), cls: 'b' }], calc: ['QPS = ' + s.d + 'M / 86,400 s = ' + n3(avg), 'peak = × ' + s.p + ' = ' + n3(avg * s.p)] };
  } });
  def('goodput', { c: [['slo', 'target (ms)', 100, 1500, 100, 500]], f: function (s) {
    var lat = [120, 180, 240, 310, 420, 480, 650, 900, 1100, 1400], ok = lat.filter(function (x) { return x <= s.slo; }).length;
    return { rows: [{ l: 'in one second', c: lat.map(function (x) { return [String(x), x <= s.slo ? 'g' : 'b']; }) }], calc: ['throughput 10 req/s', 'goodput = ' + ok + ' req/s within ' + s.slo + ' ms'] };
  } });
  def('concurrency', { c: [['r', 'arrivals per second', 1, 50, 1, 10], ['w', 'seconds each', 0.5, 10, 0.5, 2]], f: function (s) {
    var L = s.r * s.w;
    return { rows: [{ l: 'in flight', bar: L / 500, v: f(L, 0) }], calc: ['L = λ × W = ' + s.r + ' × ' + s.w + ' = ' + f(L, 0)] };
  } });
  def('slo', { c: [['t', 'availability target %', 99, 99.99, 0.01, 99.9], ['u', 'minutes down so far', 0, 60, 1, 20]], f: function (s) {
    var budget = 30 * 24 * 60 * (1 - s.t / 100), used = s.u / budget;
    return { rows: [{ l: 'budget used', bar: used, v: f(100 * used, 0) + '%', cls: used > 1 ? 'b' : 'g' }], calc: ['30 days × (1 − ' + f(s.t) + '%) = ' + f(budget, 1) + ' minutes allowed', used > 1 ? 'budget spent: stop risky changes' : 'room to ship'] };
  } });
  def('availability', { c: [['a', 'each part %', 99, 99.99, 0.01, 99.9], ['m', 'layout', ['in series', 'two copies'], 'in series']], f: function (s) {
    var p = s.a / 100, total = s.m === 'in series' ? p * p * p : 1 - (1 - p) * (1 - p);
    var parts = s.m === 'in series' ? ['gateway', 'service', 'database'] : ['copy 1', 'copy 2'];
    return { rows: [{ l: s.m, c: parts.map(function (x) { return [x + ' ' + f(s.a) + '%', 'a']; }) }], calc: [s.m === 'in series' ? 'A = a × a × a' : 'A = 1 − (1 − a)² (independent failures)', '= ' + (total * 100).toFixed(4) + '% → ' + f((1 - total) * 525600, 1) + ' minutes down a year'] };
  } });
  def('mtbf', { c: [['n', 'nodes', 1, 1024, 1, 128], ['m', 'node MTBF (days)', 100, 2000, 100, 1000]], f: function (s) {
    var h = s.m * 24 / s.n, ck = Math.sqrt(2 * (5 / 60) * h);
    return { rows: [{ l: 'one node', bar: 1, v: s.m + ' d', cls: 'm' }, { l: 'cluster', bar: Math.min(1, h / (s.m * 24)), v: f(h, 1) + ' h', cls: 'b' }], calc: ['cluster MTBF ≈ node MTBF / nodes = ' + f(h, 1) + ' hours', 'Young’s interval √(2 × 5 min save × MTBF) = ' + f(ck, 1) + ' h'] };
  } });
  var REQ = ['A', 'B', 'A', 'C', 'A', 'B', 'D', 'A'];
  function cacheFrames(size, note) {
    var cache = [], hits = 0;
    return REQ.map(function (k, i) {
      var i0 = cache.indexOf(k), hit = i0 >= 0, gone = null;
      if (hit) { cache.splice(i0, 1); hits++; } else if (cache.length === size) gone = cache.shift();
      cache.push(k);
      var slots = R(size).map(function (j) { return j < cache.length ? [cache[j], cache[j] === k ? 'a' : 'p'] : ['–', 'm']; });
      return { rows: [{ l: 'requests', c: REQ.map(function (r, j) { return [r, j === i ? (hit ? 'g' : 'b') : 'm']; }) }, { l: 'cache, ' + size + ' slots (old → new)', c: slots }], calc: note(hit, gone, hits, i + 1, k) };
    });
  }
  stepper('cache-hit-rate', cacheFrames(3, function (hit, gone, hits, n) { return [hit ? 'hit' : 'miss', 'hit rate = ' + hits + ' / ' + n + ' = ' + f(hits / n)]; }), 'request');
  stepper('lru', cacheFrames(2, function (hit, gone, hits, n, k) { return [hit ? k + ' used again: moves to newest' : gone ? 'full: drop ' + gone + ', the least recently used' : 'store ' + k]; }), 'request');
  def('gpu-utilization', { c: [['u', 'maths units busy %', 5, 90, 5, 20]], f: function (s) {
    return { rows: [{ l: 'GPU-Util', bar: 1, v: '100%', cls: 'a' }, { l: 'MFU', bar: s.u / 100, v: s.u + '%', cls: 'g' }], calc: ['MFU = useful FLOP/s / peak FLOP/s', '= ' + n3(s.u * 9.89) + ' / 989 TFLOP/s (H100 SXM dense BF16) = ' + s.u + '%'] };
  } });
  def('flops', { c: [['n', 'matrix size n', 1000, 16000, 1000, 4000]], f: function (s) {
    var fl = 2 * Math.pow(s.n, 3);
    return { rows: [{ l: 'operations', bar: fl / (2 * Math.pow(16000, 3)), v: n3(fl / 1e9) + ' GFLOP' }], calc: ['n×n times n×n ≈ 2n³ FLOPs', 'at 100 TFLOP/s: ' + n3(fl / 1e14 * 1000) + ' ms'] };
  } });
  def('bandwidth', { c: [['g', 'gigabytes to move', 1, 160, 1, 16], ['l', 'link', ['PCIe 5 x16 (63 GB/s)', 'HBM3 (3350 GB/s)'], 'PCIe 5 x16 (63 GB/s)']], f: function (s) {
    var bw = s.l.indexOf('PCIe') === 0 ? 63 : 3350, t = s.g / bw * 1000;
    return { rows: [{ l: 'time', bar: t / 2540, v: n3(t) + ' ms' }], calc: ['time = bytes / bandwidth = ' + s.g + ' GB / ' + bw + ' GB/s', 'per direction, peak figures'] };
  } });
  def('arithmetic-intensity', { c: [['i', 'FLOPs per byte', 0.25, 64, 0.25, 2]], f: function (s) {
    var peak = 100, bw = 3, at = Math.min(peak, bw * s.i);
    return { plot: { x: [0, 64], y: [0, 120], xl: 'FLOPs per byte', yl: 'TFLOP/s', lines: [{ pts: line(0, 64, 128, function (i) { return Math.min(peak, bw * i); }) }], dots: [[s.i, at, 'b']], vx: peak / bw }, calc: ['attainable = min(peak 100, bandwidth 3 TB/s × intensity)', '= ' + f(at, 1) + ' TFLOP/s, ' + (at < peak ? 'memory-bound' : 'compute-bound')] };
  } });
  def('speedup', { c: [['p', 'fraction sped up %', 0, 99, 1, 80], ['n', 'by this factor', 1, 64, 1, 8]], f: function (s) {
    var p = s.p / 100, sp = 1 / (1 - p + p / s.n);
    return { rows: [tl('before', 100, [[0, 100 - s.p, 'm'], [100 - s.p, 100, 'a']]), tl('after', 100, [[0, 100 - s.p, 'm'], [100 - s.p, 100 - s.p + s.p / s.n, 'g']])], calc: ['S = 1 / ((1 − p) + p/n) = ' + f(sp) + '×', 'limit as n grows: ' + f(1 / (1 - p), 1) + '×'] };
  } });
  def('cost-per-token', { c: [['h', 'GPU price $/hour', 1, 10, 0.5, 3], ['t', 'tokens/s served', 200, 5000, 100, 1500]], f: function (s) {
    var c = s.h / (s.t * 3600) * 1e6;
    return { rows: [{ l: '$ per 1M tokens', bar: c / 14, v: '$' + f(c) }], calc: ['$/1M = hourly price / (tokens/s × 3600) × 1,000,000', '= ' + s.h + ' / ' + n3(s.t * 3600) + ' × 10⁶'] };
  } });
  def('efficient-frontier', { c: [['b', 'budget', 1, 10, 0.5, 5]], f: function (s) {
    var m = [[1, 40], [2, 55], [3, 50], [4, 70], [6, 68], [7, 80], [9, 79], [9.5, 85]];
    var front = m.filter(function (a) { return !m.some(function (b) { return b !== a && b[0] <= a[0] && b[1] >= a[1]; }); });
    var best = front.filter(function (a) { return a[0] <= s.b; }).pop();
    return { plot: { x: [0, 10], y: [30, 90], xl: 'price', yl: 'score', lines: [{ pts: front, cls: 'g' }], vx: s.b, dots: m.map(function (a) { return [a[0], a[1], front.indexOf(a) >= 0 ? 'g' : 'm']; }) }, calc: ['green: nothing is both cheaper and better', 'best within budget: score ' + best[1] + ' at ' + best[0]] };
  } });
  def('mtp-headroom', { c: [['w', 'weights (GB)', 10, 70, 2, 30], ['r', 'per request (GB)', 0.5, 4, 0.5, 2]], f: function (s) {
    var use = 80 * 0.92, head = use - s.w, n = Math.max(0, Math.floor(head / s.r));
    return { rows: [tl('80 GB GPU', 80, [[0, s.w, 'a', 'weights'], [s.w, Math.max(s.w, use), 'g', 'headroom'], [use, 80, 'm']])], calc: ['usable 92% = ' + f(use, 1) + ' GB', 'headroom ' + f(head, 1) + ' GB → ' + n + ' requests fit'] };
  } });

  /* ---------- inference ---------- */
  var W = ['the', 'cat', 'sat', 'down'];
  def('attention', { c: [['q', 'token looking', 1, 4, 1, 3]], play: 'q', f: function (s) {
    var sc = [[2, 0, 0, 0], [1, 2, 0, 0], [0.5, 2, 1, 0], [0, 1, 2, 1]][s.q - 1].slice(0, s.q);
    var e = sc.map(Math.exp), t = sum(e);
    return { rows: e.map(function (v, i) { return { l: W[s.q - 1] + ' → ' + W[i], bar: v / t, v: f(v / t) }; }), calc: ['weights = softmax(Q·Kᵀ / √d), future tokens masked', 'output = Σ weight × V, one such mix per head'] };
  } });
  def('kv-cache', { c: [['n', 'tokens so far', 1, 4, 1, 1], ['m', 'cache', ['on', 'off'], 'on']], play: 'n', f: function (s) {
    var row = function (l) { return { l: l, c: R(4).map(function (i) { return [i < s.n ? l[0] + (i + 1) : '·', i >= s.n ? 'm' : s.m === 'off' || i === s.n - 1 ? 'b' : 'g']; }) }; };
    var total = s.n * (s.n + 1) / 2;
    return { rows: [row('keys'), row('values')], calc: ['red = computed this step, green = reused', 'K,V pairs computed so far: ' + (s.m === 'on' ? s.n : total) + ' (' + (s.m === 'on' ? 'cache' : 'recompute all') + ')'] };
  } });
  def('gqa', { c: [['g', 'key/value heads', ['8 (MHA)', '2 (GQA)', '1 (MQA)'], '2 (GQA)']], f: function (s) {
    var k = +s.g[0];
    return { rows: [{ l: 'query heads', nw: true, c: R(8).map(function (i) { return ['Q' + (i + 1), ['a', 'g', 'w', 'b', 'a', 'g', 'w', 'b'][Math.floor(i / (8 / k))]]; }) }, { l: 'K,V heads', nw: true, c: R(k).map(function (i) { return ['KV' + (i + 1), ['a', 'g', 'w', 'b', 'a', 'g', 'w', 'b'][i]]; }) }], calc: ['cache ∝ number of K,V heads', k + ' of 8 → ' + f(100 * k / 8, 0) + '% of the MHA cache'] };
  } });
  def('mla', { c: [['d', 'latent size', 256, 1024, 128, 512]], f: function (s) {
    var full = 2 * 128 * 128, lat = s.d + 64;
    return { rows: [{ l: 'K and V', bar: 1, v: n3(full), cls: 'm' }, { l: 'latent + RoPE key', bar: lat / full, v: n3(lat), cls: 'a' }], calc: ['numbers cached per token per layer', 'DeepSeek-V2: 128 heads × 128 × 2 vs ' + s.d + ' + 64 = ' + f(full / lat, 0) + '× smaller'] };
  } });
  def('rope', { c: [['p', 'position of query', 0, 12, 1, 3], ['q', 'position of key', 0, 12, 1, 1]], f: function (s) {
    var a = s.p * 0.4, b = s.q * 0.4, gap = a - b;
    var ring = function (r, from, to) { return line(from, to, 48, function () { return 0; }).map(function (q) { return [r * Math.cos(q[0]), r * Math.sin(q[0])]; }); };
    return { plot: { eq: true, spatial: true, bare: true, x: [-1.35, 1.35], y: [-1.25, 1.25], h: 250, lines: [{ pts: ring(1, 0, 2 * Math.PI), cls: 'm', dash: true }, { pts: ring(0.45, b, a), cls: 'w' }],
      seg: [[-1.2, 0, 1.2, 0, 'm gh'], [0, -1.2, 0, 1.2, 'm gh'], [0, 0, Math.cos(a), Math.sin(a), 'a'], [0, 0, Math.cos(b), Math.sin(b), 'g']], dots: [[0, 0, 'm', '', 3], [Math.cos(a), Math.sin(a), 'a', 'q'], [Math.cos(b), Math.sin(b), 'g', 'k']] },
      calc: ['rotate each 2D pair by position × frequency (0.4 here)', 'orange arc = gap of ' + (s.p - s.q) + ' positions: q·k = cos(' + f(gap, 1) + ') = ' + f(Math.cos(gap))] };
  } });
  var mask = function (n, ok) { return R(n).map(function (i) { return { l: 't' + (i + 1), nw: true, c: R(n).map(function (j) { return [ok(i, j) ? '■' : '·', ok(i, j) ? 'a' : 'm']; }) }; }); };
  def('sliding-window-attention', { c: [['w', 'window w', 1, 8, 1, 3]], f: function (s) {
    return { rows: mask(8, function (i, j) { return j <= i && i - j < s.w; }), calc: ['each row sees at most ' + s.w + ' tokens', 'cache holds ' + s.w + ' positions however long the input'] };
  } });
  (function () {
    var x = [1, 3, 2, 5, 4, 1], frames = [], m = -Infinity, l = 0, o = 0;
    for (var i = 0; i < x.length; i += 2) {
      var t = x.slice(i, i + 2), mt = Math.max.apply(null, t), mn = Math.max(m, mt);
      var a = i ? Math.exp(m - mn) : 0, e = t.map(function (v) { return Math.exp(v - mn); });
      var ln = l * a + sum(e);
      o = (o * l * a + sum(e.map(function (w, k) { return w * t[k]; }))) / ln; m = mn; l = ln;
      frames.push({ rows: [{ l: 'slow memory (HBM)', c: x.map(function (v, j) { return [String(v), j >= i && j < i + 2 ? 'a' : j < i ? 'g' : 'm']; }) }, { l: 'on chip (SRAM): this tile', c: t.map(function (v) { return [String(v), 'a k']; }) }, { l: 'on chip: running totals', c: ['max ' + m, 'sum ' + f(l, 2), 'out ' + f(o, 2)] }], calc: ['tile ' + (i / 2 + 1) + ': running max ' + m + ', running sum ' + f(l, 3), 'running output ' + f(o, 3) + (i + 2 >= x.length ? ' = exact softmax-weighted result' : '')] });
    }
    stepper('flash-attention', frames, 'tile');
  })();
  def('sampling', { c: [['t', 'temperature', 0.1, 2, 0.1, 1], ['k', 'top-k', 1, 5, 1, 5], ['p', 'top-p', 0.1, 1, 0.05, 1]], f: function (s) {
    var w = ['the', 'a', 'one', 'my', 'zebra'], z = [3, 2, 1.2, 0.6, -1];
    var e = z.map(function (v) { return Math.exp(v / s.t); }), tot = sum(e), p = e.map(function (v) { return v / tot; });
    var cum = 0, keep = p.map(function (v, i) { var ok = i < s.k && cum < s.p - 1e-9; cum += v; return ok; });
    var kept = sum(p.filter(function (v, i) { return keep[i]; }));
    return { rows: w.map(function (x, i) { var q = keep[i] ? p[i] / kept : 0; return { l: x, bar: q, v: f(q, 3) }; }), calc: ['softmax(z/T), keep top-k, then the smallest set reaching top-p, renormalise', keep.filter(Boolean).length + ' of 5 words can be drawn'] };
  } });
  def('greedy-decoding', { c: [['m', 'method', ['greedy', 'beam of 2'], 'greedy']], f: function (s) {
    var g = s.m === 'greedy';
    return { rows: [{ l: 'start', c: [['nice 0.5', g ? 'g' : 'a'], ['dog 0.4', g ? 'm' : 'a']] }, { l: 'after nice', c: [['woman 0.4', g ? 'g' : 'm'], ['house 0.3', 'm']] }, { l: 'after dog', c: [['has 0.9', g ? 'm' : 'g'], ['runs 0.05', 'm']] }], calc: [g ? '"nice woman" = 0.5 × 0.4 = 0.20' : '"dog has" = 0.4 × 0.9 = 0.36', g ? 'missed a likelier sentence' : 'kept both starts, found it'] };
  } });
  (function () {
    var words = ['low', 'lower', 'lowest'].map(function (w) { return w.split(''); }), frames = [], merges = [];
    var count = function () { return words.reduce(function (n, w) { return n + w.length; }, 0); };
    var snap = function (note) { frames.push({ rows: words.map(function (w, i) { return { l: 'word ' + (i + 1), c: w.map(function (t) { return [t, t.length > 1 ? 'g' : 'p']; }) }; }), calc: [note, merges.length ? 'merges: ' + merges.join(', ') : 'start: single characters'] }); };
    snap(count() + ' tokens');
    R(3).forEach(function () {
      var c = {}, best = null;
      words.forEach(function (w) { for (var i = 0; i + 1 < w.length; i++) { var k = w[i] + ' ' + w[i + 1]; c[k] = (c[k] || 0) + 1; if (!best || c[k] > c[best]) best = k; } });
      var p = best.split(' ');
      words = words.map(function (w) { var out = []; for (var j = 0; j < w.length; j++) { if (w[j] === p[0] && w[j + 1] === p[1]) { out.push(p[0] + p[1]); j++; } else out.push(w[j]); } return out; });
      merges.push(p[0] + '+' + p[1]); snap('most common pair ' + p[0] + ' ' + p[1] + ' (' + c[best] + '×) → ' + count() + ' tokens');
    });
    stepper('bpe', frames, 'merge');
  })();
  def('prefill-decode', { c: [NOW(16, 6)], play: 't', f: function (s) {
    var segs = [[0, 4, 'a', 'prefill 1000 tokens']].concat(R(12).map(function (i) { return [4 + i, 4.8 + i, 'g']; }));
    return { rows: [tl('request', 16, clip(segs, s.t), s.t)], calc: [s.t <= 4 ? 'prefill: all prompt tokens in parallel' : 'decode: ' + Math.floor(s.t - 4) + ' tokens, one per step', 'each decode step reads the whole cache'] };
  } });
  def('chunked-prefill', { c: [['m', 'mode', ['whole prompt', 'chunked'], 'whole prompt']], f: function (s) {
    var a = [], b = [];
    if (s.m === 'whole prompt') { a = [[0, 1, 'g'], [1, 2, 'g'], [8, 9, 'g'], [9, 10, 'g'], [10, 11, 'g']]; b = [[2, 8, 'a', 'long prefill']]; }
    else { a = R(9).map(function (i) { var t = i < 2 ? i : i < 8 ? 2 + (i - 2) * 1.25 : 9.5 + (i - 8); return [t, t + (i >= 2 && i < 8 ? 0.25 : 1), 'g']; }); b = R(6).map(function (i) { return [2.25 + i * 1.25, 3.25 + i * 1.25, 'a', String(i + 1)]; }); }
    return { rows: [tl('user A stream', 11, a), tl('user B prompt', 11, b)], calc: [s.m === 'whole prompt' ? 'A waits 6 units between two tokens' : 'A’s longest gap is one chunk, about 1 unit'] };
  } });
  def('continuous-batching', { c: [['m', 'batching', ['static', 'continuous'], 'static'], NOW(12, 12)], play: 't', f: function (s) {
    var st = s.m === 'static';
    var lanes = st ? [[[0, 2, 'a', 'A'], [6, 8, 'w', 'C']], [[0, 6, 'g', 'B'], [6, 11, 'b', 'D']]] : [[[0, 2, 'a', 'A'], [2, 4, 'w', 'C'], [4, 9, 'b', 'D']], [[0, 6, 'g', 'B']]];
    var end = st ? 11 : 9;
    return { rows: lanes.map(function (l, i) { return tl('slot ' + (i + 1), 12, clip(l, s.t), s.t); }), calc: ['lengths A 2, B 6, C 2, D 5 steps; 2 slots', 'all done at step ' + end + ', slot use ' + f(100 * 15 / (2 * end), 0) + '%'] };
  } });
  (function () {
    var free = R(8).map(function () { return null; }), tables = {}, frames = [];
    var add = function (who) { var i = free.indexOf(null); free[i] = who; (tables[who] = tables[who] || []).push(i); };
    var snap = function (note) { frames.push({ rows: [{ l: 'blocks', c: free.map(function (w, i) { return [i + ' ' + (w || 'free'), w === 'A' ? 'a' : w === 'B' ? 'g' : 'm']; }) }].concat(Object.keys(tables).map(function (w) { return { l: w + ' page table', c: tables[w].map(String) }; })), calc: [note] }); };
    add('A'); snap('A gets a block'); add('B'); snap('B gets the next free one'); add('A'); snap('A grows: blocks need not be neighbours'); add('B'); add('A'); snap('waste is at most one part-filled block per request');
    free = free.map(function (w) { return w === 'B' ? null : w; }); delete tables.B; snap('B ends: its blocks are free at once');
    stepper('paged-attention', frames);
  })();
  def('prefix-caching', { c: [['m', 'second request', ['same system prompt', 'date added first'], 'same system prompt']], f: function (s) {
    var a = ['You', 'are', 'a', 'helper', '.', 'Hi'];
    var b = s.m === 'same system prompt' ? ['You', 'are', 'a', 'helper', '.', 'Bye'] : ['Mon', 'You', 'are', 'a', 'helper', '.'];
    var n = 0; while (n < a.length && a[n] === b[n]) n++;
    return { rows: [{ l: 'first', nw: true, c: a.map(function (x) { return [x, 'a']; }) }, { l: 'second', nw: true, c: b.map(function (x, i) { return [x, i < n ? 'g' : 'b']; }) }], calc: ['reused ' + n + ' of ' + b.length + ' tokens of prefill', 'match is from the start only'] };
  } });
  def('semantic-caching', { c: [['t', 'similarity threshold', 0.7, 0.99, 0.01, 0.92]], f: function (s) {
    var q = [['reset my password?', 0.97, true], ['change password', 0.93, true], ['reset my PIN', 0.88, false], ['password rules', 0.79, false]];
    return { rows: q.map(function (x) { var hit = x[1] >= s.t; return { l: x[0], bar: x[1], v: f(x[1]) + (hit ? (x[2] ? ' hit' : ' wrong') : ' miss'), cls: hit ? (x[2] ? 'g' : 'b') : 'm' }; }), calc: ['cached: "how do I reset my password"', 'serve the old answer if similarity ≥ ' + f(s.t)] };
  } });
  def('speculative-decoding', { c: [['ok', 'draft tokens that match', 0, 4, 1, 2]], f: function (s) {
    var d = ['the', 'cat', 'sat', 'on'];
    return { rows: [{ l: 'small drafts', c: d.map(function (x) { return [x, 'a']; }) }, { l: 'big verifies', c: d.map(function (x, i) { return [i < s.ok ? x + ' ✓' : i === s.ok ? 'fix' : '–', i < s.ok ? 'g' : i === s.ok ? 'w' : 'm']; }).concat(s.ok === 4 ? [['+1', 'w']] : []) }], calc: ['one big-model pass yields ' + (s.ok + 1) + ' tokens', 'greedy case: output equals the big model alone'] };
  } });
  stepper('disaggregated-serving', [
    { rows: [{ l: 'prefill pool', c: [['prompt → KV', 'a']] }, { l: 'decode pool', c: [['busy with others', 'm']] }], calc: ['1. a prefill GPU reads the prompt'] },
    { rows: [{ l: 'prefill pool', c: [['KV cache', 'w'], 'send →'] }, { l: 'decode pool', c: [['receiving', 'w']] }], calc: ['2. the KV cache crosses the network'] },
    { rows: [{ l: 'prefill pool', c: [['next prompt', 'a']] }, { l: 'decode pool', c: [['token 1', 'g'], ['token 2', 'g'], ['token 3', 'g']] }], calc: ['3. decoding runs without being interrupted by prompts'] }]);

  /* ---------- parallelism ---------- */
  var G = ['a', 'g', 'w', 'b'];
  var gpus = function (fn) { return R(4).map(function (i) { return { l: 'GPU ' + i, c: fn(i).map(function (x) { return Array.isArray(x) ? x : [x, G[i]]; }) }; }); };
  function par(id, views) {
    def(id, { c: [['v', 'view', views.map(function (v) { return v[0]; }), views[0][0]]], f: function (s) {
      var v = views.filter(function (x) { return x[0] === s.v; })[0];
      return { rows: v[1], calc: v[2] };
    } });
  }
  par('data-parallelism', [['forward', gpus(function (i) { return ['full model', 'batch part ' + (i + 1)]; }), ['same weights, different data']], ['sync', gpus(function () { return [['mean gradient', 'g']]; }), ['all-reduce gradients, then identical update']]]);
  par('tensor-parallelism', [['columns', gpus(function (i) { return ['all layers', 'W columns ' + (i * 2 + 1) + '–' + (i * 2 + 2)]; }), ['each GPU computes part of Wx', 'then all-reduce the parts']]]);
  stepper('pipeline-parallelism', R(5).map(function (t) { return { rows: gpus(function (i) { var b = t - i; return ['layers ' + (i * 8 + 1) + '–' + (i * 8 + 8), b >= 0 && b < 4 ? ['batch ' + (b + 1), G[b]] : ['idle', 'm']]; }), calc: ['step ' + (t + 1) + ': activations pass to the next GPU'] }; }), 'step');
  par('expert-parallelism', [['one token batch', gpus(function (i) { return ['expert ' + (2 * i + 1), 'expert ' + (2 * i + 2), ['tokens: ' + [3, 1, 6, 2][i], 'm']]; }), ['all-to-all sends each token to its expert’s GPU and back', 'load here: 3, 1, 6, 2']]]);
  par('sequence-parallelism', [['split', gpus(function (i) { return ['tokens ' + (i * 1000 + 1) + '–' + (i + 1) * 1000]; }), ['4000 tokens, 1000 each', 'attention still exchanges keys and values']]]);
  def('zero-fsdp', { c: [['s', 'stage', ['DDP', 'ZeRO-1', 'ZeRO-2', 'ZeRO-3'], 'ZeRO-3']], f: function (s) {
    var st = ['DDP', 'ZeRO-1', 'ZeRO-2', 'ZeRO-3'].indexOf(s.s);
    var w = st >= 3 ? 2 : 8, gr = st >= 2 ? 2 : 8, op = st >= 1 ? 4 : 16;
    return { rows: [{ l: 'weights', bar: w / 32, v: w + ' GB' }, { l: 'gradients', bar: gr / 32, v: gr + ' GB', cls: 'g' }, { l: 'optimiser', bar: op / 32, v: op + ' GB', cls: 'w' }], calc: ['per GPU, 4 GPUs, 8 GB FP32 model with Adam (16 GB state)', 'total ' + (w + gr + op) + ' GB per GPU'] };
  } });
  def('moe', { c: [['t', 'token', ['"def"', '"Paris"', '"42"'], '"def"']], f: function (s) {
    var sc = { '"def"': [0.7, 0.2, 0.05, 0.05], '"Paris"': [0.05, 0.1, 0.65, 0.2], '"42"': [0.1, 0.6, 0.05, 0.25] }[s.t];
    var top = sc.slice().sort(function (a, b) { return b - a; })[1];
    return { rows: sc.map(function (v, i) { return { l: 'expert ' + (i + 1), bar: v, v: v >= top ? f(v) + ' used' : f(v), cls: v >= top ? 'g' : 'm' }; }), calc: ['router picks the top 2 of 4', 'half the expert compute per token'] };
  } });
  stepper('all-reduce', R(7).map(function (step) {
    var vals = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]];
    var have = vals.map(function (r, g) { return r.map(function (v) { return [v, [g]]; }); });
    for (var s = 0; s < step; s++) {
      var prev = JSON.parse(JSON.stringify(have));
      for (var g = 0; g < 4; g++) {
        var from = (g + 3) % 4;
        var chunk = s < 3 ? (g - s - 1 + 8) % 4 : (g - (s - 3) + 8) % 4;
        var inc = prev[from][chunk];
        if (s < 3) have[g][chunk] = [have[g][chunk][0] + inc[0], have[g][chunk][1].concat(inc[1])];
        else have[g][chunk] = inc;
      }
    }
    return { rows: have.map(function (r, g) { return { l: 'GPU ' + g, c: r.map(function (x) { return [String(x[0]), x[1].length === 4 ? 'g' : x[1].length > 1 ? 'w' : 'p']; }) }; }), calc: [step === 0 ? 'ring of 4, each holds 4 chunks' : step <= 3 ? 'reduce step ' + step + ': pass a chunk right and add' : 'gather step ' + (step - 3) + ': pass the finished chunk right', step === 6 ? 'everyone has the sums 28 32 36 40' : '2(N − 1) = 6 steps'] };
  }), 'step');
  par('all-gather', [['before', gpus(function (i) { return [['x' + i, G[i]]]; }), ['each GPU holds one piece']], ['all-gather', gpus(function () { return R(4).map(function (j) { return ['x' + j, G[j]]; }); }), ['everyone now holds all pieces']], ['reduce-scatter', gpus(function (i) { return [['Σ part ' + i, G[i]]]; }), ['from full copies: each keeps the sum of one part']]]);

  /* ---------- quantisation ---------- */
  var XQ = [-1.2, -0.4, 0.05, 0.3, 0.9, 1.1];
  def('quantization', { c: [['b', 'bits', 2, 8, 1, 4], ['o', 'outlier', 1.1, 8, 0.1, 1.1]], f: function (s) {
    var x = XQ.slice(0, 5).concat(s.o), max = Math.max.apply(null, x.map(Math.abs)), q = Math.pow(2, s.b - 1) - 1, sc = max / q;
    var codes = x.map(function (v) { return Math.round(v / sc); });
    return { rows: [{ l: 'float', c: x.map(function (v) { return f(v); }) }, { l: 'int' + s.b, c: codes.map(function (v) { return [String(v), 'a']; }) }, { l: 'back', c: codes.map(function (v) { return [f(v * sc), 'g']; }) }], calc: ['scale = max|x| / ' + q + ' = ' + f(sc, 3) + ', q = round(x / scale)', 'mean error ' + f(mean(x.map(function (v, i) { return Math.abs(v - codes[i] * sc); })), 3)] };
  } });
  def('gptq', { c: [['m', 'rounding', ['one at a time, naive', 'compensated'], 'compensated']], f: function (s) {
    var w = [0.4, 0.4, 0.4, 0.4], out = [], carry = 0;
    w.forEach(function (v) { var t = v + (s.m === 'compensated' ? carry : 0), q = Math.round(t); carry = t - q; out.push(q); });
    return { rows: [{ l: 'weights', c: w.map(String) }, { l: 'quantised', c: out.map(function (v) { return [String(v), 'a']; }) }], calc: ['all inputs 1: true output ' + f(sum(w), 1) + ', quantised ' + sum(out), 'idea only: GPTQ spreads each error using input statistics (inverse Hessian)'] };
  } });
  def('awq', { c: [['s', 'scale on the salient channel', 1, 4, 1, 1]], f: function (s) {
    var w = [0.3, 1.4, -2], a = [10, 1, 1], step = 1;
    var q = w.map(function (v, i) { var k = i === 0 ? s.s : 1; return Math.round(v * k / step) * step / k; });
    var err = Math.abs(sum(w.map(function (v, i) { return (v - q[i]) * a[i]; })));
    return { rows: [{ l: 'activation', c: a.map(function (v, i) { return [String(v), i ? 'm' : 'b']; }) }, { l: 'weight', c: w.map(String) }, { l: 'after', c: q.map(function (v) { return [f(v), 'a']; }) }], calc: ['scale weight up, round, scale back (activation scaled down)', 'output error = ' + f(err)] };
  } });
  def('turboquant', { c: [['m', 'rotation', ['off', 'on'], 'off']], f: function (s) {
    var x = [4, 0, 0, 0], h = [[1, 1, 1, 1], [1, -1, 1, -1], [1, 1, -1, -1], [1, -1, -1, 1]];
    var v = [3.2, 0.3, -0.2, 0.1];
    var rot = function (u) { return h.map(function (r) { return sum(r.map(function (c, i) { return c * u[i]; })) / 2; }); };
    var u = s.m === 'on' ? rot(v) : v, max = Math.max.apply(null, u.map(Math.abs));
    var q = u.map(function (y) { return Math.round(y / max * 1.5 - 0.5) + 0.5; }).map(function (c) { return Math.max(-1.5, Math.min(1.5, c)) * max / 1.5; });
    var back = s.m === 'on' ? rot(q) : q;
    return { rows: [{ l: 'vector', c: v.map(String) }, { l: s.m === 'on' ? 'rotated' : 'as is', c: u.map(function (y) { return [f(y), 'a']; }) }, { l: '2-bit, back', c: back.map(function (y) { return [f(y), 'g']; }) }], calc: ['one large value becomes several similar ones', 'squared error ' + f(sum(v.map(function (y, i) { return Math.pow(y - back[i], 2); })), 3)] };
  } });
  def('bitnet', { c: [['t', 'zero band', 0, 0.8, 0.1, 0.3]], f: function (s) {
    var w = [0.9, -0.1, 0.4, -0.7, 0.05, -0.35];
    var q = w.map(function (v) { return Math.abs(v) <= s.t ? 0 : Math.sign(v); });
    return { rows: [{ l: 'latent weight', c: w.map(String) }, { l: 'ternary', c: q.map(function (v) { return [String(v), v > 0 ? 'g' : v < 0 ? 'b' : 'm']; }) }], calc: ['three values carry log₂3 = 1.58 bits', 'multiply becomes add, subtract or skip'] };
  } });

  /* ---------- reliability, data, compilers ---------- */
  def('ttl', { c: [NOW(12, 3), ['l', 'TTL', 2, 10, 1, 5]], play: 't', f: function (s) {
    var live = s.t < s.l;
    return { rows: [tl('entry', 12, [[0, s.l, 'g', 'valid'], [s.l, 12, 'm', 'expired']], s.t)], calc: [live ? 'age ' + s.t + ' < ' + s.l + ': served from cache' : 'age ' + s.t + ' ≥ ' + s.l + ': fetch again'] };
  } });
  def('rate-limiting', { c: [['b', 'bucket size', 1, 8, 1, 4], NOW(12, 9)], play: 't', restart: true, f: function (s) {
    var req = [1, 1, 1, 1, 1, 0, 0, 0, 3, 0, 0, 1], tok = s.b;
    var lastReq = 0, lastOk = 0, lastRej = 0, refilledAmt = 0, had = s.b;
    req.forEach(function (n, t) {
      if (t >= s.t) return;
      var pre = tok;
      if (t) tok = Math.min(s.b, tok + 0.5);
      var gained = tok - pre;
      var ok = 0; while (ok < n && tok >= 1) { tok--; ok++; }
      if (t === s.t - 1) { lastReq = n; lastOk = ok; lastRej = n - ok; refilledAmt = gained; had = pre + gained; }
    });
    var curTok = s.t === 0 ? s.b : tok;
    var drawBucket = function (host, state) {
      var head = document.createElement('div'); head.className = 'cx-flow-head';
      var leg = document.createElement('div'); leg.className = 'cx-flow-leg';
      leg.innerHTML = '<span><i class="is-tok"></i>token</span><span><i class="is-res"></i>ok</span><span><i class="is-rej"></i>drop</span>';
      var replay = mkBtn('cx-replay', 'Replay tick');
      replay.setAttribute('aria-label', 'Replay token bucket flow for current tick');
      head.appendChild(leg); head.appendChild(replay); host.appendChild(head);

      var rlGrid = document.createElement('div'); rlGrid.className = 'cx-rl-grid';
      rlGrid.setAttribute('role', 'img');
      rlGrid.setAttribute('aria-label', 'Token bucket rate limiter flow showing incoming requests, bucket level, allowed and rejected outputs');
      var fillPct = Math.round(Math.max(0, Math.min(1, curTok / s.b)) * 100);
      var tokLabel = (curTok % 1 ? curTok.toFixed(1) : String(curTok)) + ' / ' + s.b;
      var tokWord = curTok === 1 ? 'token' : 'tokens';
      var okCls = lastOk > 0 ? ' is-g' : '';
      var rejCls = lastRej > 0 ? ' is-b' : '';
      rlGrid.innerHTML =
        '<div class="cx-rl-node"><b>Requests</b><small>' + lastReq + ' asked</small></div>' +
        '<div class="cx-rl-bucket" aria-label="Bucket level ' + tokLabel + ' ' + tokWord + '">' +
          '<i class="cx-rl-fill" style="height:' + fillPct + '%"></i>' +
          '<span class="cx-rl-refill">+0.5 / tick</span>' +
          '<b>' + tokLabel + '</b>' +
          '<small>' + tokWord + '</small>' +
        '</div>' +
        '<div class="cx-rl-outs">' +
          '<div class="cx-rl-out' + okCls + '"><b>Allowed</b><small>' + lastOk + ' ok</small></div>' +
          '<div class="cx-rl-out' + rejCls + '"><b>Rejected</b><small>' + lastRej + ' drop</small></div>' +
        '</div>';
      host.appendChild(rlGrid);

      var outcome = lastReq === 0 ? 'idle' : (lastRej > 0 && lastOk > 0 ? 'partial' : (lastRej > 0 ? 'rej' : 'ok'));
      var restStop = outcome === 'idle' ? 1 : 2;
      var restCol = outcome === 'rej' ? 'var(--cx-b)' : outcome === 'partial' ? 'var(--cx-w)' : outcome === 'ok' ? 'var(--cx-g)' : 'var(--cx-w)';
      var track = document.createElement('div'); track.className = 'cx-flow-track-wrap is-rl'; track.setAttribute('aria-hidden', 'true');
      var rlStops = [
        { dc: 'var(--site-accent)', rl: 'transparent', rr: 'var(--site-accent)' },
        { dc: 'var(--cx-w)', rl: 'var(--site-accent)', rr: restCol },
        { dc: outcome === 'rej' ? 'var(--cx-b)' : outcome === 'ok' ? 'var(--cx-g)' : outcome === 'partial' ? 'var(--cx-w)' : 'var(--site-line)', rl: restCol, rr: 'transparent' }
      ];
      var dotEls = rlStops.map(function (st, i) {
        var col = document.createElement('div'); col.className = 'cx-track-col';
        col.style.setProperty('--rail-l', st.rl);
        col.style.setProperty('--rail-r', st.rr);
        var d = document.createElement('span'); d.className = 'cx-track-dot'; d.dataset.stop = String(i);
        d.style.setProperty('--dot-c', st.dc);
        col.appendChild(d); track.appendChild(col);
        return d;
      });
      var tokEl = document.createElement('span'); tokEl.className = 'cx-track-tok';
      tokEl.setAttribute('data-flow-token', 'ratelimit-req');
      tokEl.setAttribute('data-outcome', outcome);
      tokEl.setAttribute('data-stop', String(restStop));
      tokEl.style.setProperty('--tok-c', restCol);
      track.appendChild(tokEl);
      host.appendChild(track);

      var status = document.createElement('div'); status.className = 'cx-flow-status'; status.setAttribute('aria-live', 'polite');
      var tokTxt = (curTok % 1 ? curTok.toFixed(1) : String(curTok)) + ' ' + tokWord;
      status.textContent = s.t === 0
        ? 'Start · bucket full'
        : 'Tick ' + s.t + ' · had ' + had + ', spent ' + lastOk + ', left ' + curTok;
      host.appendChild(status);

      var raf = 0;
      var stopCenter = function (i) {
        var tr = track.getBoundingClientRect();
        var dr = dotEls[i].getBoundingClientRect();
        if (tr.width > 0 && dr.width > 0) return dr.left + dr.width / 2 - tr.left;
        return null;
      };
      var fallbackPct = [15.6, 50, 84.4];
      var setTok = function (idxA, idxB, u, col, label) {
        var xa = stopCenter(idxA), xb = stopCenter(idxB);
        if (xa != null && xb != null) {
          var x = xa + (xb - xa) * u;
          tokEl.style.left = x.toFixed(1) + 'px';
          tokEl.setAttribute('data-x', String(Math.round(x * 10) / 10));
        } else {
          var pct = fallbackPct[idxA] + (fallbackPct[idxB] - fallbackPct[idxA]) * u;
          tokEl.style.left = pct.toFixed(2) + '%';
          tokEl.setAttribute('data-x', pct.toFixed(2) + '%');
        }
        tokEl.setAttribute('data-stop', String(u >= 0.99 ? idxB : idxA));
        if (col) tokEl.style.setProperty('--tok-c', col);
        if (label) status.textContent = label;
      };
      setTok(restStop, restStop, 0, restCol, null);
      requestAnimationFrame(function () { if (!raf) setTok(restStop, restStop, 0, restCol, null); });
      var cancel = function () { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
      state._cleanup = cancel;

      var idleMsg = function () {
        if (s.t === 0) return 'Start · ' + tokTxt + ' ready — no refill yet';
        if (refilledAmt <= 0) return 'Tick ' + s.t + ' · bucket already full (' + tokTxt + ')';
        var refStr = refilledAmt % 1 ? refilledAmt.toFixed(1) : String(refilledAmt);
        return 'Refill +' + refStr + ' into bucket';
      };

      replay.onclick = function () {
        cancel();
        if (rmNow()) {
          var rmTxt = lastReq === 0
            ? (s.t === 0 ? 'Start · ' + tokTxt + ' ready (reduced motion)' : (refilledAmt <= 0 ? 'Tick ' + s.t + ' · bucket already full (reduced motion)' : 'Tick ' + s.t + ' · no arrivals · ' + tokTxt + ' left (reduced motion)'))
            : 'Tick ' + s.t + ' · ' + lastOk + ' ok, ' + lastRej + ' drop (reduced motion)';
          setTok(restStop, restStop, 1, restCol, rmTxt);
          return;
        }
        var t0 = performance.now();
        var durIn = 340, durOut = 340;
        var tick = function (now) {
          var e = now - t0;
          if (lastReq === 0) {
            if (e < durIn) {
              setTok(1, 1, 0, 'var(--cx-w)', idleMsg());
            } else {
              var endTxt = s.t === 0
                ? 'Start · ' + tokTxt + ' ready — no refill yet'
                : (refilledAmt <= 0
                  ? 'Tick ' + s.t + ' · bucket already full (' + tokTxt + ')'
                  : 'Tick ' + s.t + ' · no arrivals · ' + tokTxt + ' left');
              setTok(1, 1, 1, 'var(--cx-w)', endTxt);
              raf = 0; return;
            }
          } else if (e < durIn) {
            setTok(0, 1, e / durIn, 'var(--site-accent)', 'Tick ' + s.t + ' · ' + lastReq + ' arriving');
          } else if (e < durIn + durOut) {
            setTok(1, 2, (e - durIn) / durOut, restCol, lastRej > 0 ? (lastOk > 0 ? 'Bucket spent · excess rejected' : 'Under 1 token · rejected') : (lastOk === 1 ? '1 token spent · allowed' : lastOk + ' tokens spent · allowed'));
          } else {
            setTok(2, 2, 1, restCol, 'Tick ' + s.t + ' · ' + lastOk + ' allowed, ' + lastRej + ' rejected · ' + tokTxt + ' left');
            raf = 0; return;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      };
    };
    return { flow: drawBucket };
  } });
  stepper('circuit-breaker', [['closed', 'g', 'calls pass; failures 0'], ['closed', 'g', 'calls pass; failures 3 of 3'], ['open', 'b', 'calls fail instantly; wait 30 s'], ['half-open', 'w', 'one probe call'], ['closed', 'g', 'probe succeeded: traffic resumes']].map(function (x) {
    return { rows: [{ l: 'caller', c: [['request', 'a']] }, { l: 'breaker', c: [[x[0], x[1]]] }, { l: 'dependency', c: [[x[0] === 'open' ? 'not called' : 'called', 'm']] }], calc: [x[2]] };
  }));
  def('exponential-backoff', { c: [['j', 'jitter', ['off', 'on'], 'off']], f: function (s) {
    var clients = [0.9, 0.35, 0.6];
    return { rows: clients.map(function (r, i) { var t = 0, segs = [[0, 0.3, 'b']]; R(3).forEach(function (n) { var d = Math.pow(2, n) * (s.j === 'on' ? r : 1); t += d; segs.push([t, t + 0.3, 'b']); }); return tl('client ' + (i + 1), 8, segs); }), calc: ['delay = base × 2^attempt' + (s.j === 'on' ? ' × random' : ''), s.j === 'on' ? 'retries spread out' : 'all three hit together every time'] };
  } });
  def('idempotency', { c: [['k', 'idempotency key', ['without', 'with'], 'without'], ['n', 'times sent', 1, 3, 1, 2]], f: function (s) {
    var charges = s.k === 'with' ? 1 : s.n;
    return { rows: [{ l: 'retries of "pay 10"', c: R(s.n).map(function (i) { return [s.k === 'with' && i ? 'replay stored result' : 'charge', s.k === 'with' && i ? 'g' : i ? 'b' : 'a']; }) }], calc: ['money moved: ' + 10 * charges] };
  } });
  stepper('optimistic-concurrency', [['row: stock 5, v1', 'A and B both read v1'], ['row: stock 4, v2', 'A writes "where version = 1": 1 row, succeeds'], ['row: stock 4, v2', 'B writes "where version = 1": 0 rows, rejected'], ['row: stock 3, v3', 'B re-reads v2 and writes again: succeeds']].map(function (x) {
    return { rows: [{ l: 'database', c: [[x[0], 'a']] }], calc: [x[1]] };
  }));
  stepper('mvcc', [[['v1: stock 5', 'a']], [['v1: stock 5', 'a'], ['v2: stock 4 (not committed)', 'w']], [['v1: stock 5', 'a'], ['v2: stock 4 (committed)', 'g']], [['v1: stock 5 (cleaned up later)', 'm'], ['v2: stock 4', 'g']]].map(function (v, i) {
    return { rows: [{ l: 'row versions', c: v }, { l: 'a reader sees', c: [[['5', 'a'], ['still 5: not blocked', 'a'], ['new queries see 4', 'g'], ['4', 'g']][i]] }], calc: [['one version of the row', 'a writer adds a new version; readers keep the old one', 'after commit, later snapshots use the new version', 'old versions are removed once nobody needs them'][i]] };
  }));
  stepper('write-ahead-log', [['—', 'x=1', 'start'], ['set x=2', 'x=1', 'append to the log and flush'], ['set x=2', 'x=1', 'crash before the table is updated'], ['set x=2', 'x=2', 'on restart, replay the log']].map(function (x) {
    return { rows: [{ l: 'log (disk)', c: [[x[0], 'a']] }, { l: 'table', c: [[x[1], 'g']] }], calc: [x[2]] };
  }));
  def('checkpointing', { c: [['e', 'save every', 1, 5, 1, 3], ['c', 'crash at step', 2, 12, 1, 8]], f: function (s) {
    var last = Math.floor((s.c - 1) / s.e) * s.e;
    return { rows: [{ l: 'steps', c: R(12).map(function (i) { var n = i + 1; return [n % s.e === 0 ? n + ' ●' : String(n), n === s.c ? 'b' : n <= last ? 'g' : n < s.c ? 'w' : 'm']; }) }], calc: ['resume from step ' + last, 'finished steps to redo: ' + (s.c - 1 - last)] };
  } });
  def('exactly-once', { c: [['m', 'guarantee', ['at-most-once', 'at-least-once', 'at-least-once + dedupe'], 'at-least-once']], f: function (s) {
    var once = s.m === 'at-most-once', dd = s.m.indexOf('dedupe') >= 0;
    var applied = once ? 0 : dd ? 1 : 2;
    return { rows: [{ l: 'sender', c: once ? [['send', 'a'], ['lost', 'b']] : [['send', 'a'], ['ack lost', 'b'], ['send again', 'w']] }, { l: 'effect', c: [[applied + '×', applied === 1 ? 'g' : 'b']] }], calc: [once ? 'never retried: may be lost' : dd ? 'same id seen twice, applied once' : 'retried: may be repeated'] };
  } });
  def('consistent-hashing', { c: [['n', 'servers', 3, 4, 1, 3]], f: function (s) {
    var srv = [['A', 30], ['B', 150], ['C', 270], ['D', 90]].slice(0, s.n), keys = [10, 60, 100, 140, 200, 250, 300, 340];
    var sorted = srv.slice().sort(function (a, b) { return a[1] - b[1]; });
    var owner = function (k, list) { return (list.filter(function (x) { return x[1] >= k; })[0] || list[0])[0]; };
    var old = [['A', 30], ['B', 150], ['C', 270]];
    var moved = keys.filter(function (k) { return owner(k, sorted) !== owner(k, old); }).length;
    var pt = function (deg, r) { return [r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)]; };
    var cls = { A: 'a', B: 'g', C: 'w', D: 'b' };
    return { plot: { eq: true, bare: true, x: [-1.6, 1.6], y: [-1.3, 1.3], h: 240, lines: [{ pts: line(0, 360, 72, function (d) { return d; }).map(function (p) { return pt(p[0], 1); }), cls: 'm' }], dots: keys.map(function (k) { var p = pt(k, 1); return [p[0], p[1], cls[owner(k, sorted)], '', 4]; }).concat(srv.map(function (x) { var p = pt(x[1], 1.15); return [p[0], p[1], cls[x[0]], x[0], 9]; })) }, calc: ['each key goes clockwise to the next server', 'keys moved vs 3 servers: ' + moved + ' of ' + keys.length] };
  } });
  def('watermark', { c: [['l', 'allowed lateness', 0, 4, 1, 2], NOW(7, 3)], play: 't', f: function (s) {
    var ev = [2, 4, 3, 7, 5, 9, 8], seen = ev.slice(0, s.t), wm = seen.length ? Math.max.apply(null, seen) - s.l : 0;
    var run = 0, late = 0;
    seen.forEach(function (e) { if (e < run - s.l) late++; run = Math.max(run, e); });
    return { rows: [{ l: 'event times by arrival', c: ev.map(function (e, i) { return [String(e), i < s.t ? 'a' : 'm']; }) }], calc: ['watermark = max event time − lateness = ' + wm, 'window [0,5) is ' + (wm >= 5 ? 'closed' : 'open') + ', late events dropped: ' + late] };
  } });
  def('time-windows', { c: [['k', 'window', ['tumbling', 'hopping', 'session'], 'tumbling']], f: function (s) {
    var ev = [1, 2, 3, 7, 8, 13];
    var win = s.k === 'tumbling' ? [[0, 5], [5, 10], [10, 15]] : s.k === 'hopping' ? [[0, 6], [3, 9], [6, 12], [9, 15]] : [];
    if (s.k === 'session') { var a = ev[0], last = ev[0]; ev.slice(1).concat(99).forEach(function (e) { if (e - last > 3) { win.push([a, last + 3]); a = e; } last = e; }); }
    return { rows: [tl('events', 16, ev.map(function (e) { return [e, e + 0.5, 'b']; }))].concat(win.map(function (w, i) { return tl('window ' + (i + 1), 16, [[w[0], w[1], G[i], String(ev.filter(function (e) { return e >= w[0] && e < w[1]; }).length)]]); })), calc: [s.k === 'tumbling' ? 'size 5, no overlap' : s.k === 'hopping' ? 'size 6 every 3: overlapping' : 'closes after a gap of 3 with no events', 'labels are event counts'] };
  } });
  def('backpressure', { c: [['a', 'arrivals per s', 4, 16, 1, 13], ['q', 'queue limit', 0, 30, 5, 10]], f: function (s) {
    var queue = 0, shed = 0;
    R(10).forEach(function () { queue += s.a; queue -= Math.min(queue, 10); if (queue > s.q) { shed += queue - s.q; queue = s.q; } });
    return { rows: [{ l: 'waiting', bar: queue / 30, v: String(queue), cls: 'w' }, { l: 'refused', bar: shed / 60, v: String(shed), cls: 'b' }], calc: ['10 s, capacity 10 per s', 'longest wait ≈ queue / capacity = ' + f(queue / 10, 1) + ' s'] };
  } });
  def('autoscaling', { c: [['l', 'load (req/s)', 10, 200, 10, 90], ['r', 'current replicas', 1, 10, 1, 3]], f: function (s) {
    var per = s.l / s.r, target = 20, want = Math.ceil(s.r * per / target);
    return { rows: [{ l: 'now', c: R(s.r).map(function () { return ['pod', 'a']; }) }, { l: 'wanted', c: R(want).map(function () { return ['pod', 'g']; }) }], calc: ['desired = ceil(current × metric / target)', '= ceil(' + s.r + ' × ' + f(per, 1) + ' / ' + target + ') = ' + want] };
  } });
  stepper('compaction', [['system', 'ask', 'tool output 8k', 'reply', 'tool output 9k'], ['system', 'summary of earlier turns', 'tool output 9k'], ['system', 'summary of earlier turns', 'tool output 9k', 'new ask']].map(function (x, i) {
    return { rows: [{ l: 'context', c: x.map(function (y) { return [y, y.indexOf('summary') === 0 ? 'g' : y.indexOf('tool') === 0 ? 'w' : 'a']; }) }], calc: [['window nearly full', 'older turns replaced by a short summary', 'work continues with room to spare'][i]] };
  }));
  def('tiling', { c: [['i', 'tile', 1, 4, 1, 1]], play: 'i', f: function (s) {
    var r0 = Math.floor((s.i - 1) / 2) * 2, c0 = ((s.i - 1) % 2) * 2;
    return { rows: R(4).map(function (r) { return { l: 'C row ' + (r + 1), c: R(4).map(function (c) { var on = r >= r0 && r < r0 + 2 && c >= c0 && c < c0 + 2; var done = Math.floor(r / 2) * 2 + Math.floor(c / 2) < s.i - 1; return ['C' + (r + 1) + (c + 1), on ? 'a' : done ? 'g' : 'm']; }) }; }), calc: ['load rows ' + (r0 + 1) + '–' + (r0 + 2) + ' of A and columns ' + (c0 + 1) + '–' + (c0 + 2) + ' of B once', 'reuse them for 4 outputs'] };
  } });
  def('kernel-fusion', { c: [['m', 'kernels', ['separate', 'fused'], 'separate']], f: function (s) {
    var sep = s.m === 'separate';
    return { rows: [{ l: 'chain', c: sep ? [['read', 'b'], ['× 2', 'a'], ['write', 'b'], ['read', 'b'], ['+ 1', 'a'], ['write', 'b'], ['read', 'b'], ['ReLU', 'a'], ['write', 'b']] : [['read', 'b'], ['× 2, + 1, ReLU', 'a'], ['write', 'b']] }], calc: ['memory passes: ' + (sep ? 6 : 2), 'same arithmetic, less traffic'] };
  } });
  def('cuda-graphs', { c: [['n', 'kernels per step', 10, 500, 10, 200]], f: function (s) {
    var k = 5, eager = s.n * k, graph = 10;
    return { rows: [{ l: 'eager launches', bar: eager / 2500, v: f(eager / 1000, 2) + ' ms', cls: 'b' }, { l: 'graph replay', bar: graph / 2500, v: f(graph / 1000, 2) + ' ms', cls: 'g' }], calc: ['illustrative: 5 µs CPU per launch, 10 µs per replay', 'GPU work itself is unchanged'] };
  } });
  def('graph-capture', { c: [['m', 'code', ['pure tensor ops', 'if on a tensor value'], 'pure tensor ops']], f: function (s) {
    var one = s.m === 'pure tensor ops';
    return { rows: [{ l: 'compiled', c: one ? [['graph: mul → add → relu', 'g']] : [['graph 1', 'g'], ['Python if (x.sum() > 0)', 'b'], ['graph 2', 'g']] }], calc: [one ? 'one graph, optimised as a whole' : 'graph break: back to Python in the middle'] };
  } });
})();
