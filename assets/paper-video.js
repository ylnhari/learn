/* A code-drawn video player. The picture is a pure function of time.

   One world, one camera, one set. The platforms of the set stay on screen for the whole video;
   chapters only change what stands on them and what passes between them (the camera and box shading
   follow explainers/kv-cache/motion.html, drawn as SVG so the words stay sharp).

   A page calls PaperVideo.play({chapters: [{title, steps: [{cap, beats: [{d, scene(L)}]}]}]}).
   A beat is a keyframe: scene(L) returns every actor on the set, each with an id. Actors that keep
   their id travel and change shape and colour from one beat to the next, new ones rise out of their
   platform (or fly in from `from`, through `via`), missing ones sink back (or are absorbed `into`
   another). A `pass` actor is cargo: it makes its trip during the beat and is gone at the end of it.

   Actor: {id, k: 'zone'|'block'|'text'|'link'|'dot', x, y, w, h, t, tone, size, anchor, op,
           from, via, pass, grow, into, val, unit, axis, of, deep, lz, head, headX, again} */
(function () {
  'use strict';

  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
  var n = function (v) { return Math.round(v * 10) / 10; };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var lerp = function (a, b, u) { return a + (b - a) * u; };
  var ORDER = { zone: 0, link: 1, dot: 2, block: 2, text: 3 };

  function fill(tone) { return 'var(--pv-t-' + (tone || 'plain') + ')'; }
  function edge(tone) { return 'var(--pv-e-' + (tone || 'plain') + ')'; }
  function mix(fn, a, b, u) {
    if (a === b || u >= 1) return fn(b);
    if (u <= 0) return fn(a);
    return 'color-mix(in srgb, ' + fn(b) + ' ' + Math.round(u * 100) + '%, ' + fn(a) + ')';
  }
  function shade(c, pct) { return 'color-mix(in srgb, ' + c + ' ' + pct + '%, var(--pv-shade))'; }

  /* ---------- the camera: one perspective view of the whole world ---------- */
  var PANEL_Z = -16, DEPTH = 24;
  function camera(L, view) {
    var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    var D = Math.max(L.w, L.h) * 4;
    function raw(x, y, z) {
      var X = x - L.w / 2, Y = y - L.h / 2;
      var xr = X * cy + z * sy, zr = -X * sy + z * cy;
      var yr = Y * cp + zr * sp, zz = -Y * sp + zr * cp;
      var s = D / Math.max(D * 0.25, D - zz);
      return { x: xr * s, y: yr * s, s: s, z: zz };
    }
    // the zoom that keeps a whole station inside the picture at this angle
    var mx = 1, my = 1;
    [0, L.w].forEach(function (x) {
      [0, L.h].forEach(function (y) {
        [PANEL_Z, DEPTH].forEach(function (z) {
          var p = raw(x, y, z);
          mx = Math.max(mx, Math.abs(p.x));
          my = Math.max(my, Math.abs(p.y));
        });
      });
    });
    var zoom = Math.min((L.w / 2 - 2) / mx, (L.h / 2 - 2) / my);
    return function (x, y, z) {
      var p = raw(x, y, z || 0);
      return { x: L.w / 2 + p.x * zoom, y: L.h / 2 + p.y * zoom, s: p.s * zoom, z: p.z };
    };
  }
  function path(pts, style, more) {
    return '<path d="M' + pts.map(function (p) { return n(p.x) + ' ' + n(p.y); }).join('L') + 'Z" style="' + style + '"' + (more || '') + '/>';
  }
  /* Twice the signed area: its sign says whether a face of a box looks at the camera. */
  function facing(pts) {
    var a = 0;
    for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    return a > 0.5;
  }
  function words(L, p, s, size, anchor, cls, op) {
    var px = Math.max(size * p.s, L.least);
    return '<text x="' + n(p.x) + '" y="' + n(p.y) + '" font-size="' + n(px) + '" text-anchor="' + (anchor || 'start') + '"' +
      (cls ? ' class="' + cls + '"' : '') + (op < 1 ? ' opacity="' + n(op) + '"' : '') + '>' + esc(s) + '</text>';
  }
  /* A rounded slab between two depths: side faces that look at the camera, then the front. */
  function slab(P, x, y, w, h, z0, z1, face, line, sw) {
    var f = [P(x, y, z1), P(x + w, y, z1), P(x + w, y + h, z1), P(x, y + h, z1)];
    var b = [P(x, y, z0), P(x + w, y, z0), P(x + w, y + h, z0), P(x, y + h, z0)];
    var out = '';
    var sides = [[b[0], b[1], f[1], f[0], 92], [f[1], b[1], b[2], f[2], 66], [f[3], f[2], b[2], b[3], 48], [b[0], f[0], f[3], b[3], 74]];
    sides.forEach(function (q) {
      var pts = q.slice(0, 4);
      if (facing(pts)) out += path(pts, 'fill:' + shade(face, q[4]) + ';stroke:' + line + ';stroke-width:.8');
    });
    return out + path(f, 'fill:' + face + ';stroke:' + line + ';stroke-width:' + sw + ';stroke-linejoin:round', ' class="pv-face"');
  }

  /* One actor between its two keyframe states, seen through the camera P. */
  function paint(L, P, a, t) {
    var op = a.op, out = '';
    if (op <= 0.01) return '';
    var alpha = op < 1 ? ' opacity="' + n(op) + '"' : '';
    var lz = a.lz || 0;
    if (a.k === 'zone') {
      var top = mix(fill, a.tone0, a.tone, a.u), line = mix(edge, a.tone0, a.tone, a.u);
      out += '<g' + alpha + '>' + slab(P, a.x, a.y, a.w, a.h, PANEL_Z - 14, PANEL_Z, top, line, 1.4) + '</g>';
      out += '<g class="pv-ledge"' + alpha + '>' + slab(P, a.x, a.y + a.h - 6, a.w, 7, PANEL_Z, -2, shade(top, 90), line, 1) + '</g>';
      if (a.t) out += words(L, P(a.x + 10, a.y + Math.max(20, L.minText + 6), PANEL_Z), a.t, a.size || 15, 'start', 'muted pv-title', op);
    } else if (a.k === 'link') {
      var from = P(a.x, a.y, 0), to = P(a.x + a.w, a.y + a.h, 0);
      out += '<line x1="' + n(from.x) + '" y1="' + n(from.y) + '" x2="' + n(to.x) + '" y2="' + n(to.y) + '" style="stroke:' + edge(a.tone) +
        ';stroke-width:3;stroke-dasharray:7 7;stroke-dashoffset:' + n(-t * 26) + ';fill:none"' + alpha + '/>';
    } else if (a.k === 'dot') {
      var c = mix(edge, a.tone0, a.tone, a.u), mid = P(a.x, a.y, a.w / 2 + lz), r = a.w / 2 * mid.s;
      var floor = P(a.x + 6, a.y + 8, PANEL_Z);
      out += '<g' + alpha + '><ellipse cx="' + n(floor.x) + '" cy="' + n(floor.y) + '" rx="' + n(r) + '" ry="' + n(r * 0.8) + '" style="fill:var(--pv-shade);opacity:.18"/>' +
        '<circle cx="' + n(mid.x) + '" cy="' + n(mid.y) + '" r="' + n(r) + '" style="fill:' + c + '"/>' +
        '<circle cx="' + n(mid.x - r * 0.3) + '" cy="' + n(mid.y - r * 0.32) + '" r="' + n(r * 0.27) + '" style="fill:#fff;opacity:.45"/></g>';
    } else if (a.k === 'block') {
      var f = mix(fill, a.tone0, a.tone, a.u), e = mix(edge, a.tone0, a.tone, a.u);
      var w = Math.max(0, a.w), h = Math.max(0, a.h), deep = Math.max(2, Math.min(a.deep || DEPTH, h * 0.4, w * 0.5));
      var z1 = lz + deep, z0 = lz;
      out += '<g' + alpha + '>';
      out += path([P(a.x + 8, a.y + 10, PANEL_Z), P(a.x + w + 8, a.y + 10, PANEL_Z), P(a.x + w + 8, a.y + h + 10, PANEL_Z), P(a.x + 8, a.y + h + 10, PANEL_Z)],
        'fill:var(--pv-shade);opacity:.14');
      if (a.tone === 'hot' || a.tone === 'new' || a.tone === 'good') {
        var pulse = 0.55 + 0.45 * Math.sin(t * 3.2 + a.x * 0.01);
        [7, 4].forEach(function (g, i) {
          out += path([P(a.x - g, a.y - g, z1), P(a.x + w + g, a.y - g, z1), P(a.x + w + g, a.y + h + g, z1), P(a.x - g, a.y + h + g, z1)],
            'fill:' + e + ';opacity:' + n((i ? 0.2 : 0.1) * pulse * a.u));
        });
      }
      out += slab(P, a.x, a.y, w, h, z0, z1, f, e, 1.3);
      var lines = a.t ? [].concat(a.t) : [], size = a.size || 16;
      var lh = Math.max(size * 1.25, L.minText * 1.35 / P(a.x, a.y, z1).s);
      // a box in flight that is still narrower than its words carries them out of sight
      var fit = P(a.x, a.y, z1).s, px = Math.max(size * fit, L.least);
      if (a.moving && w < a.full * 0.97 && lines.some(function (s) { return String(s).length * px * 0.6 > w * fit - 2; })) lines = [];
      lines.forEach(function (s, i) {
        out += words(L, P(a.x + w / 2, a.y + h / 2 + size * 0.34 + (i - (lines.length - 1) / 2) * lh, z1), s, size, 'middle', a.cls, a.tOp);
      });
      // a heading stands at the top of the box, over the point headX of its width
      (a.head || []).forEach(function (s, i) {
        out += words(L, P(a.x + w * (a.headX || 0.5), a.y + size + 5 + i * (size + 6), z1), s, size, 'middle', i ? 'muted' : 'strong', 1);
      });
      out += '</g>';
    } else {
      [].concat(a.t).forEach(function (s, i) {
        out += words(L, P(a.x, a.y + i * (a.size || 16) * 1.3, lz), s, a.size || 16, a.anchor, a.cls, op * a.tOp);
      });
    }
    return out;
  }

  /* A point u of the way along a path of boxes, with a lift towards the camera on every leg. */
  function along(stops, v) {
    var legs = stops.length - 1, at = clamp(v, 0, 1) * legs, i = Math.min(legs - 1, Math.floor(at)), f = at - i;
    var p = stops[i], q = stops[i + 1], out = {};
    ['x', 'y', 'w', 'h'].forEach(function (key) {
      if (q[key] !== undefined) out[key] = lerp(p[key] === undefined ? q[key] : p[key], q[key], f);
    });
    out.hop = Math.sin(Math.PI * f);
    out.back = [p, q];
    return out;
  }
  function travel(b, v, u, order) {
    var stops = [assign({}, b, b.from), b.via ? assign({}, b, b.via) : null, b].filter(Boolean);
    var here = along(stops, v), s = assign({}, b, { x: here.x, y: here.y, w: here.w, h: here.h });
    s.u = v; s.order = order; s.tOp = 1; s.tone0 = b.tone; s.full = b.w;
    s.op = opOf(b) * ease(u / 0.12) * (b.pass ? 1 - ease((u - 0.85) / 0.15) : 1);
    s.moving = u < 1 && !b.grow;  // a bar that grows stays where it is
    if (b.grow) s.op = opOf(b) * ease((u - 0.35) / 0.2);  // after what was there has left
    if (s.moving) {
      s.lz = (b.lz || 0) + 46 * here.hop;
      var half = function (o) { return [o.x + (b.k === 'dot' ? 0 : (o.w || 0) / 2), o.y + (b.k === 'dot' ? 0 : (o.h || 0) / 2)]; };
      s.trail = [half(here.back[0]), half(s)];
      s.trailOp = 0.55 * Math.sin(Math.PI * u);
    }
    return s;
  }

  /* The set between keyframes A and B at progress u (0..1). Things leave first, travel, then arrive. */
  function between(A, B, u) {
    var byId = {}, items = [], v = ease(u), gone = {};
    var out = ease(u / 0.4), rise = ease((u - 0.4) / 0.6);
    // an entry with no kind is not drawn: it only names the actor that swallowed this one
    B = B.filter(function (b) { if (b.k) return true; gone[b.id] = b.into; return false; });
    A = A.filter(function (a) { return a.k && !a.pass; });
    A.forEach(function (a) { byId[a.id] = a; });
    var seen = {};
    B.forEach(function (b, order) {
      seen[b.id] = true;
      var a = byId[b.id];
      if (b.pass) { if (u < 1) items.push(travel(b, v, u, order)); return; }
      // `again`: it sets out from `from` once more although it is already on the set
      if (a && !(b.again && u < 1)) { items.push(state(a, b, v, u, order)); return; }
      if (b.from && u < 1) { items.push(travel(b, v, u, order)); return; }
      // new on the set: it comes up out of the platform behind it
      var s = state(b, b, 1, u, order);
      s.op = opOf(b) * (u >= 1 || b.k === 'zone' ? 1 : rise);  // the set itself is there from the first frame
      s.lz = b.k === 'zone' || u >= 1 ? (b.lz || 0) : (PANEL_Z - 4) * (1 - rise);
      items.push(s);
    });
    A.forEach(function (a, order) {
      if (seen[a.id] || u >= 1) return;
      var into = gone[a.id] || a.into;
      var to = into ? B.filter(function (b) { return b.id === into; })[0] : null;
      if (to) {
        var m = state(a, assign({}, a, { x: to.x, y: to.y, w: to.w, h: to.h }), v, u, order);
        m.op = opOf(a) * (1 - ease((u - 0.5) / 0.5));
        m.moving = true;
        items.push(m);
        return;
      }
      var s = state(a, a, 1, u, order);
      s.op = opOf(a) * (1 - out);
      s.lz = a.k === 'zone' ? 0 : (PANEL_Z - 4) * out;
      items.push(s);
    });
    return items;
  }
  function assign(o) {
    for (var i = 1; i < arguments.length; i++) for (var key in arguments[i]) o[key] = arguments[i][key];
    return o;
  }
  function opOf(a) { return a.op === undefined ? 1 : a.op; }
  function state(a, b, v, u, order) {
    var s = assign({}, b);
    ['x', 'y', 'w', 'h'].forEach(function (key) { if (b[key] !== undefined) s[key] = lerp(a[key] === undefined ? b[key] : a[key], b[key], v); });  // words carry no size of their own
    s.op = lerp(opOf(a), opOf(b), v);
    s.tone0 = a.tone; s.u = v; s.order = order;
    s.tOp = 1; s.full = b.w;
    s.lz = b.lz || 0;
    if (String(a.t) !== String(b.t)) {
      // the words change half way, through a short dip
      s.t = u < 0.5 ? a.t : b.t;
      s.tOp = clamp(Math.abs(u - 0.5) * 4, 0, 1);
      if (b.size !== a.size) s.size = u < 0.5 ? a.size : b.size;
    }
    var dx = (b.x || 0) - (a.x || 0), dy = (b.y || 0) - (a.y || 0), dist = Math.sqrt(dx * dx + dy * dy);
    s.moving = u < 1 && dist > (b.k === 'text' ? 6 : 24) && (b.k === 'block' || b.k === 'dot' || b.k === 'text');
    if (s.moving && b.k !== 'text') {
      // an arc out of the panel, towards the camera
      var hop = Math.sin(Math.PI * v);
      s.lz = Math.min(90, dist * 0.22) * hop;
      s.y -= Math.min(40, dist * 0.1) * hop;
      var cx = s.k === 'dot' ? 0 : s.w / 2, cy = s.k === 'dot' ? 0 : s.h / 2;
      s.trail = [[a.x + cx, a.y + cy], [s.x + cx, s.y + cy]];
      s.trailOp = 0.6 * Math.sin(Math.PI * u);
    }
    return s;
  }

  /* The floor the set stands on and drifting motes. */
  function backdrop(L, P, t) {
    var floor = L.h + 26, out = '<g class="pv-floor">', step = L.w / 6, i, k;
    function line(x0, z0, x1, z1) {
      var a = P(x0, floor, z0), b = P(x1, floor, z1);
      out += '<line x1="' + n(a.x) + '" y1="' + n(a.y) + '" x2="' + n(b.x) + '" y2="' + n(b.y) + '"/>';
    }
    for (i = -4; i <= 10; i++) line(i * step, -L.w * 1.1, i * step, 130);
    for (k = 0; k < 9; k++) { var z = 130 - k * L.w * 0.15; line(-4 * step, z, 10 * step, z); }
    out += '</g><g class="pv-motes">';
    for (i = 0; i < 36; i++) {
      var span = L.w * 1.6;
      var x = -L.w * 0.3 + ((i * 137.5 * 7 + t * (3 + i % 4)) % span);
      var m = P(x, ((i * 71.3) % 97) / 97 * L.h + Math.sin(t * 0.6 + i) * 6, -90 - (i % 5) * 60);
      out += '<circle cx="' + n(m.x) + '" cy="' + n(m.y) + '" r="' + n((1.2 + i % 3 * 0.7) * m.s) + '"/>';
    }
    return out + '</g>';
  }

  function play(spec) {
    var stage = document.querySelector('.pv-stage');
    var caption = document.querySelector('.pv-caption');
    var btn = document.querySelector('.pv-play');
    var range = document.querySelector('.pv-controls input');
    var time = document.querySelector('.pv-time');
    var chapterBar = document.querySelector('.pv-chapters');
    var transcript = document.querySelector('.pv-transcript');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');

    var steps = [], beats = [], chapters = [], total = 0;
    spec.chapters.forEach(function (c, ci) {
      chapters.push({ title: c.title, t: total, first: beats.length });
      c.steps.forEach(function (s) {
        var start = total;
        s.beats.forEach(function (b) {
          beats.push({ t: total, d: b.d, scene: b.scene, step: steps.length, chapter: ci });
          total += b.d;
        });
        steps.push({ t: start, dur: total - start, cap: s.cap, chapter: ci });
      });
    });

    var at = 0, running = false, last = 0, shownStep = -1, L = null, frames = [];
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    stage.appendChild(svg);
    var tap = document.createElement('button');
    tap.type = 'button';
    tap.className = 'pv-tap';
    tap.textContent = '▶ Play';
    tap.setAttribute('aria-label', 'Play the video');
    stage.appendChild(tap);

    function frame(i) {
      if (i < 0) return [];
      if (!frames[i]) frames[i] = beats[i].scene(L);
      return frames[i];
    }
    function layout() {
      var sw = stage.clientWidth, sh = stage.clientHeight;
      if (!sw || !sh) return;
      var aspect = sw / sh, w, h;
      if (aspect < 1.1) {
        w = clamp(sw / 0.95, 370, 470);
        h = w / aspect;
      } else {
        h = clamp(sh / 0.9, 330, 500);
        w = h * aspect;
      }
      L = { portrait: aspect < 1.1, w: Math.round(w), h: Math.round(h) };
      L.minText = 11.9 / Math.min(sw / L.w, sh / L.h);
      svg.setAttribute('viewBox', '0 0 ' + L.w + ' ' + L.h);
      frames = [];
      render();
    }
    /* The camera's angle for a step: it swings slowly round the station. */
    function angle(i) {
      var yaw = [-6, 5, -4, 6][i % 4], pitch = [9, 8, 10, 8.5][i % 4];
      return { yaw: yaw * Math.PI / 180, pitch: pitch * Math.PI / 180 };
    }
    function find(list, t) {
      for (var i = list.length - 1; i >= 0; i--) if (t >= list[i].t) return i;
      return 0;
    }
    function clock(t) {
      var s = Math.floor(t);
      return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }
    function render() {
      if (!L) return;
      var bi = find(beats, at), b = beats[bi], s = steps[b.step];
      var reduced = still.matches;
      var ci = b.chapter, B = frame(bi), A = frame(bi - 1);
      var long = B.some(function (x) { return x.via; });
      var move = long ? Math.min(2.2, b.d * 0.8) : Math.min(1.2, b.d * 0.65);
      var u = reduced ? 1 : clamp((at - b.t) / move, 0, 1);
      var amb = reduced ? 0 : at;
      var si = b.step, turn = reduced ? 1 : ease((at - s.t) / 1.8), now = angle(si), was = angle(Math.max(0, si - 1));
      var view = {
        yaw: lerp(was.yaw, now.yaw, turn) + (reduced ? 0 : Math.sin(at * 0.33) * 0.018),
        pitch: lerp(was.pitch, now.pitch, turn) + (reduced ? 0 : Math.sin(at * 0.27 + 2) * 0.01)
      };
      var cam = camera(L, view);
      L.least = L.minText;
      var items = between(A, B, u), flying = false;
      items.forEach(function (a) {
        flying = flying || !!a.moving;
        a.depth = cam((a.x || 0) + (a.k === 'dot' ? 0 : (a.w || 0) / 2), (a.y || 0) + (a.h || 0) / 2, a.lz || 0).z;
      });
      items.sort(function (p, q) {
        return ORDER[p.k] - ORDER[q.k] || (p.moving ? 1 : 0) - (q.moving ? 1 : 0) ||
          (p.k === 'block' || p.k === 'dot' ? p.depth - q.depth : 0) || p.order - q.order;
      });
      var html = backdrop(L, cam, amb) + '<g class="pv-world">';
      items.forEach(function (a) {
        if (a.trail) {
          var t0 = cam(a.trail[0][0], a.trail[0][1], 0), t1 = cam(a.trail[1][0], a.trail[1][1], a.lz);
          html += '<path class="pv-trail" d="M' + n(t0.x) + ' ' + n(t0.y) + 'Q' + n((t0.x + t1.x) / 2) + ' ' + n(Math.min(t0.y, t1.y) - 24) + ' ' + n(t1.x) + ' ' + n(t1.y) +
            '" style="stroke:' + edge(a.tone) + '" opacity="' + n(a.trailOp) + '"/>';
        }
        var more = a.unit ? ' data-len="' + n(a.axis === 'y' ? a.h : a.w) + '" data-val="' + a.val + '" data-unit="' + esc(a.unit) + '"' : '';
        if (a.of) more += ' data-of="' + esc(a.of) + '"';
        if (a.pass) more += ' data-pass="1"';
        html += '<g data-id="' + esc(a.id) + '" data-k="' + a.k + '"' + (a.moving ? ' class="pv-moving"' : '') + more + '>' + paint(L, cam, a, amb) + '</g>';
      });
      svg.innerHTML = html + '</g>';
      if (flying) svg.setAttribute('data-flying', '1'); else svg.removeAttribute('data-flying');
      svg.setAttribute('data-chapter', String(ci));
      if (b.step !== shownStep) {
        shownStep = b.step;
        caption.textContent = s.cap;
        svg.setAttribute('aria-label', s.cap);
        Array.prototype.forEach.call(chapterBar.children, function (btn2, k) {
          btn2.setAttribute('aria-current', String(k === s.chapter));
          if (k === s.chapter) chapterBar.scrollLeft = Math.max(0, btn2.offsetLeft - chapterBar.offsetLeft - 8);
        });
      }
      range.value = String(Math.round(at * 10));
      range.setAttribute('aria-valuetext', clock(at) + ' of ' + clock(total) + ', ' + chapters[s.chapter].title);
      time.textContent = clock(at) + ' / ' + clock(total);
      tap.hidden = running || at > 0;
    }
    function setRunning(on) {
      running = on;
      btn.textContent = on ? 'Pause' : 'Play';
      caption.setAttribute('aria-live', on ? 'off' : 'polite');
      if (on) tap.hidden = true;
      if (on) {
        // on a short screen, bring the picture and its caption into view
        var header = document.querySelector('.site-bar');  // only a bar that stays put takes room
        var bar = header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
        var top = stage.getBoundingClientRect().top - bar - 2;
        if (top < -2 || caption.getBoundingClientRect().bottom > window.innerHeight || btn.getBoundingClientRect().bottom > window.innerHeight) window.scrollBy(0, top);
        if (at >= total - 0.05) at = 0;
        last = performance.now();
        requestAnimationFrame(tick);
      }
    }
    function tick(now) {
      if (!running) return;
      at = Math.min(total, at + Math.max(0, now - last) / 1000);
      last = now;
      render();
      if (at >= total) setRunning(false); else requestAnimationFrame(tick);
    }
    function seek(t) {
      at = clamp(t, 0, total);
      render();
    }
    function jump(d) {
      var i = clamp(steps[find(steps, at)] ? find(steps, at) + d : 0, 0, steps.length - 1);
      setRunning(false);
      // a jump lands on the settled picture of that step
      seek(steps[i].t + steps[i].dur - 0.05);
    }

    range.max = String(Math.round(total * 10));
    btn.addEventListener('click', function () { setRunning(!running); });
    // a tap on the picture plays and pauses, so Pause is always under the finger
    svg.addEventListener('click', function () { setRunning(!running); });
    tap.addEventListener('click', function () { setRunning(true); stage.focus({ preventScroll: true }); });
    document.querySelector('.pv-prev').addEventListener('click', function () { jump(-1); });
    document.querySelector('.pv-next').addEventListener('click', function () { jump(1); });
    range.addEventListener('input', function () { setRunning(false); seek(Number(range.value) / 10); });
    chapters.forEach(function (c, k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = (k + 1) + '.';
      var name = document.createElement('span');
      name.textContent = ' ' + c.title;
      b.appendChild(name);
      b.setAttribute('aria-label', (k + 1) + '. ' + c.title);
      b.addEventListener('click', function () { setRunning(false); seek(c.t); setRunning(true); });
      chapterBar.appendChild(b);
      var h = document.createElement('h3');
      h.textContent = c.title;
      var ol = document.createElement('ol');
      steps.filter(function (s) { return s.chapter === k; }).forEach(function (s) {
        var li = document.createElement('li');
        li.textContent = s.cap;
        ol.appendChild(li);
      });
      transcript.appendChild(h);
      transcript.appendChild(ol);
    });
    document.addEventListener('keydown', function (e) {
      if (e.target !== document.body && e.target !== stage) return;
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); setRunning(!running); }
      if (e.key === 'ArrowRight') { e.preventDefault(); jump(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); jump(-1); }
    });
    if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
    else window.addEventListener('resize', layout);
    layout();

    window.paperVideo = {
      duration: total,
      steps: steps.map(function (s) { return { t: s.t, dur: s.dur, cap: s.cap }; }),
      beats: beats.map(function (b) { return { t: b.t, d: b.d }; }),
      seek: seek
    };
  }

  window.PaperVideo = { play: play };
})();
