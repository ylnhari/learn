/* Links the first mention of each metric or algorithm in every section to its concept page.
   Runs on the rendered page, so text drawn by scripts is covered and source words are never edited.
   A section is the text between <section>, <article>, h1, h2 and h3 boundaries. */
(function () {
  'use strict';
  var data = window.LEARN_TERMS;
  var script = document.currentScript;
  if (!data || !script || /\/interview\//.test(location.pathname)) return;
  var root = script.getAttribute('src').replace(/assets\/concept-links\.js.*$/, '') || './';
  var path = decodeURIComponent(location.pathname).replace(/\\/g, '/');
  var here = path.match(/(?:^|\/)((?:explainers|notebooks|3d|system-design|tools|blog|concepts)\/.*)$/);
  here = here ? here[1] : '';

  var rules = [];
  data.terms.forEach(function (t) {
    t[3].forEach(function (alias) {
      var src = alias, flags = 'gi';
      var scope = src.match(/@@(\w+)$/);
      if (scope) {
        src = src.slice(0, scope.index);
        if (!new RegExp(data.scopes[scope[1]]).test(here)) return;
      }
      if (src.charAt(0) === '=') { src = src.slice(1); flags = 'g'; }
      rules.push({ id: t[0], page: t[1], name: t[2], re: new RegExp('(?<![A-Za-z0-9_-])(?:' + src + ')(?![A-Za-z0-9_-])', flags) });
    });
  });

  var SKIP = 'a,button,h1,h2,h3,h4,h5,h6,code,pre,kbd,samp,svg,canvas,script,style,noscript,textarea,input,select,option,label,summary,nav,footer,' +
    '[role="button"],[role="tab"],[role="option"],[contenteditable="true"],[onclick],[data-no-concept],.katex,.MathJax,mjx-container,.site-bar,.site-footer,.site-gl-pop,.cx-fig,title';
  var BOUNDARY = 'SECTION ARTICLE H1 H2 H3';

  function skipped(el) {
    if (!el || el.closest(SKIP)) return true;
    return getComputedStyle(el).cursor === 'pointer';
  }

  /* Non-overlapping matches, longest first at each position. */
  function matches(text) {
    var all = [];
    rules.forEach(function (r) {
      r.re.lastIndex = 0;
      var m;
      while ((m = r.re.exec(text))) {
        if (!m[0].length) { r.re.lastIndex++; continue; }
        all.push({ at: m.index, end: m.index + m[0].length, rule: r });
      }
    });
    all.sort(function (a, b) { return a.at - b.at || b.end - a.end; });
    var end = 0;
    return all.filter(function (m) { if (m.at < end) return false; end = m.end; return true; });
  }

  function link(node, found) {
    var text = node.nodeValue, frag = document.createDocumentFragment(), last = 0;
    found.forEach(function (m) {
      frag.appendChild(document.createTextNode(text.slice(last, m.at)));
      var a = document.createElement('a');
      a.className = 'lc-link';
      a.setAttribute('data-concept', m.rule.id);
      a.href = root + 'concepts/' + m.rule.page + '/#' + m.rule.id;
      a.title = m.rule.name;
      a.textContent = text.slice(m.at, m.end);
      frag.appendChild(a);
      last = m.end;
    });
    frag.appendChild(document.createTextNode(text.slice(last)));
    var parent = node.parentNode;
    /* In flex and grid boxes a text run is one item; keep it one item. */
    if (/flex|grid/.test(getComputedStyle(parent).display)) {
      var wrap = document.createElement('lc-w');
      wrap.appendChild(frag);
      parent.replaceChild(wrap, node);
    } else {
      parent.replaceChild(frag, node);
    }
  }

  var observer = null, timer = null;
  /* Text already scanned, so re-runs on animated pages only pay for new text. */
  var cache = new WeakMap();

  function run() {
    timer = null;
    if (!document.body) return;
    if (observer) observer.disconnect();
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var section = 0, seen = [new Set()], nodes = [], n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 1) {
        if (BOUNDARY.indexOf(n.tagName) >= 0 && !n.closest(SKIP.replace('h1,h2,h3,h4,h5,h6,', ''))) seen[++section] = new Set();
        var id = n.getAttribute('data-concept');
        if (id) seen[section].add(id);
      } else if (n.nodeValue.trim().length > 1) {
        nodes.push([n, section]);
      }
    }
    nodes.forEach(function (pair) {
      var node = pair[0], el = node.parentElement, set = seen[pair[1]];
      var hit = cache.get(node);
      if (!hit || hit.text !== node.nodeValue) cache.set(node, hit = { text: node.nodeValue, found: matches(node.nodeValue) });
      var found = hit.found;
      if (!found.length || skipped(el)) return;
      var card = el.closest('.cx-card');
      found = found.filter(function (m) {
        if (set.has(m.rule.id) || (card && card.id === m.rule.id)) return false;
        set.add(m.rule.id);
        return true;
      });
      if (found.length) link(node, found);
    });
    if (observer) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function schedule() { if (!timer) timer = setTimeout(run, 250); }

  function start() {
    var style = document.createElement('style');
    style.textContent = 'lc-w{display:inline}a.lc-link.lc-link.lc-link{display:inline!important;position:static;margin:0!important;padding:0!important;border:0!important;background:none!important;' +
      'font:inherit!important;letter-spacing:inherit;text-transform:inherit;color:inherit!important;white-space:inherit;box-shadow:none!important;' +
      'text-decoration:underline dotted!important;text-decoration-color:var(--site-accent)!important;text-decoration-thickness:1.5px!important;text-underline-offset:3px}' +
      'a.lc-link.lc-link.lc-link:hover,a.lc-link.lc-link.lc-link:focus-visible{color:var(--site-accent)!important;text-decoration-style:solid!important}';
    document.head.appendChild(style);
    run();
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  window.LearnConcepts = { run: run };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 0); });
  else start();
})();
