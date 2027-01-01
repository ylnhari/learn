/* Reader aids for the paper pages: word popovers, step animations, two small widgets.
   Inlined into each page by scripts/build_papers.py. */
(function () {
  'use strict';
  document.documentElement.classList.add('aids-js');

  var printBtn = document.getElementById('paper-print-btn');
  if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

  /* ---- Word popovers ---- */
  var pop = document.createElement('span');
  pop.className = 'tt-pop';
  pop.id = 'tt-pop';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  var openFor = null, pinned = false, hideTimer = 0;

  function place(term) {
    var r = term.getClientRects()[0] || term.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    pop.style.left = '0px';
    pop.style.top = '0px';
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8);
    var top = r.bottom + 6;
    if (top + h > window.innerHeight - 8 && r.top - h - 6 > 48) top = r.top - h - 6;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  }
  function show(term, pin) {
    clearTimeout(hideTimer);
    var dd = document.getElementById(term.getAttribute('data-def'));
    if (!dd) return;
    if (openFor && openFor !== term) openFor.setAttribute('aria-expanded', 'false');
    openFor = term;
    pinned = !!pin;
    pop.innerHTML = dd.innerHTML;
    term.parentNode.insertBefore(pop, term.nextSibling);
    pop.hidden = false;
    term.setAttribute('aria-expanded', 'true');
    place(term);
  }
  function hide() {
    clearTimeout(hideTimer);
    if (openFor) openFor.setAttribute('aria-expanded', 'false');
    openFor = null;
    pinned = false;
    pop.hidden = true;
  }
  function hideSoon() {
    clearTimeout(hideTimer);
    if (!pinned) hideTimer = setTimeout(hide, 200);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tt'), function (t) {
    t.addEventListener('mouseenter', function () { if (!pinned) show(t, false); });
    t.addEventListener('mouseleave', hideSoon);
    t.addEventListener('focus', function () { if (openFor !== t) show(t, false); });
    t.addEventListener('click', function (e) {
      e.preventDefault();
      if (openFor === t && pinned) hide(); else show(t, true);
    });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); }
    });
  });
  pop.addEventListener('mouseenter', function () { clearTimeout(hideTimer); });
  pop.addEventListener('mouseleave', hideSoon);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openFor) hide(); });
  document.addEventListener('pointerdown', function (e) {
    if (openFor && e.target !== openFor && !openFor.contains(e.target) && !pop.contains(e.target)) hide();
  });
  document.addEventListener('focusin', function (e) {
    if (openFor && e.target !== openFor && !pop.contains(e.target)) hide();
  });
  window.addEventListener('scroll', function () { if (openFor) place(openFor); }, { passive: true, capture: true });
  window.addEventListener('resize', hide);

  /* ---- Step animations ---- */
  Array.prototype.forEach.call(document.querySelectorAll('.anim'), function (box) {
    var frames = box.querySelectorAll('.anim-frame');
    var play = box.querySelector('.anim-play');
    var range = box.querySelector('input[type="range"]');
    var caption = box.querySelector('.anim-caption');
    var count = box.querySelector('.anim-count');
    var at = 0, timer = 0;

    function go(i) {
      at = Math.max(0, Math.min(frames.length - 1, i));
      Array.prototype.forEach.call(frames, function (f, k) { f.classList.toggle('is-on', k === at); });
      range.value = String(at);
      range.setAttribute('aria-valuetext', 'Step ' + (at + 1) + ' of ' + frames.length);
      caption.textContent = frames[at].getAttribute('data-caption');
      count.textContent = (at + 1) + ' / ' + frames.length;
    }
    function stop() {
      clearInterval(timer);
      timer = 0;
      play.textContent = 'Play';
      play.setAttribute('aria-label', 'Play animation');
      caption.setAttribute('aria-live', 'polite');
    }
    function start() {
      if (at === frames.length - 1) go(0);
      play.textContent = 'Pause';
      play.setAttribute('aria-label', 'Pause animation');
      caption.setAttribute('aria-live', 'off');
      timer = setInterval(function () {
        if (at >= frames.length - 1) stop(); else go(at + 1);
      }, 2600);
    }
    play.addEventListener('click', function () { if (timer) stop(); else start(); });
    box.querySelector('.anim-prev').addEventListener('click', function () { stop(); go(at - 1); });
    box.querySelector('.anim-next').addEventListener('click', function () { stop(); go(at + 1); });
    range.addEventListener('input', function () { stop(); go(Number(range.value)); });
    go(0);
  });

  /* ---- Split a new word with learned merges ---- */
  Array.prototype.forEach.call(document.querySelectorAll('.splitter'), function (box) {
    var input = box.querySelector('input');
    var outs = box.querySelectorAll('.splitter-out');
    function split(word, merges) {
      var syms = Array.from(word);
      syms.push('</w>');
      merges.forEach(function (m) {
        for (var i = 0; i < syms.length - 1; i++) {
          if (syms[i] === m[0] && syms[i + 1] === m[1]) syms.splice(i, 2, m[0] + m[1]);
        }
      });
      return syms;
    }
    function run() {
      // Every typed character is kept; spaces separate words, as in the paper's text.
      var words = input.value.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
      Array.prototype.forEach.call(outs, function (out) {
        var merges = JSON.parse(box.getAttribute(out.getAttribute('data-from')));
        out.textContent = '';
        words.forEach(function (word) {
          split(word, merges).forEach(function (s) {
            var c = document.createElement('span');
            c.className = 'sym';
            c.textContent = s.replace('</w>', '·');
            out.appendChild(c);
          });
        });
      });
    }
    input.addEventListener('input', run);
    run();
  });
})();
