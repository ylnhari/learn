(function () {
  'use strict';

  var THEME_KEY = 'learn-theme';
  var RAIL_KEY = 'learn-rail-collapsed';
  var LEGACY_KEYS = [
    'ml-scratchpad-theme',
    'mlsp-theme',
    'tf3d-theme',
    'mmc-theme',
    'kv3d-theme'
  ];

  function deriveRoot() {
    var s = document.currentScript;
    if (!s) {
      var list = document.getElementsByTagName('script');
      for (var i = list.length - 1; i >= 0; i--) {
        var src = list[i].getAttribute('src') || '';
        if (/(?:^|\/)assets\/site\.js(?:[?#]|$)/.test(src)) {
          s = list[i];
          break;
        }
      }
    }
    var rel = (s && s.getAttribute('src')) || 'assets/site.js';
    var root = rel.replace(/assets\/site\.js(?:[?#].*)?$/, '');
    return root || '';
  }

  var ROOT = deriveRoot();

  // Term links: the term list, then the linker, kept in order.
  if (!/\/interview\//.test(location.pathname)) {
    ['assets/concept-terms.js', 'assets/concept-links.js'].forEach(function (file) {
      var s = document.createElement('script');
      s.src = ROOT + file;
      s.async = false;
      document.head.appendChild(s);
    });
  }
  var HOME_HREF = ROOT || './';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function readSavedTheme() {
    try {
      var canonical = localStorage.getItem(THEME_KEY);
      if (canonical === 'light' || canonical === 'dark' || canonical === 'system') {
        return canonical;
      }
      for (var i = 0; i < LEGACY_KEYS.length; i++) {
        var v = localStorage.getItem(LEGACY_KEYS[i]);
        if (v === 'light' || v === 'dark') {
          return v;
        }
      }
    } catch (e) {}
    return 'system';
  }

  function resolveTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    return mq && mq.matches ? 'dark' : 'light';
  }

  function syncThemeStorage(mode, effective) {
    try {
      localStorage.setItem(THEME_KEY, mode);
      localStorage.setItem('ml-scratchpad-theme', mode === 'system' ? 'system' : effective);
      for (var i = 1; i < LEGACY_KEYS.length; i++) {
        localStorage.setItem(LEGACY_KEYS[i], effective);
      }
    } catch (e) {}
  }

  function applyTheme(mode, persist) {
    var effective = resolveTheme(mode);
    var root = document.documentElement;
    if (mode === 'light' || mode === 'dark') {
      root.setAttribute('data-theme', mode);
      root.style.colorScheme = mode;
    } else {
      root.removeAttribute('data-theme');
      root.style.colorScheme = effective;
    }
    if (persist) {
      syncThemeStorage(mode, effective);
    } else {
      // Keep legacy keys aligned before page scripts read them
      syncThemeStorage(mode, effective);
    }
    var btn = document.querySelector('.site-theme');
    if (btn) {
      var label = effective === 'dark' ? 'Dark' : 'Light';
      btn.textContent = (effective === 'dark' ? '\u263E ' : '\u2600 ') + label;
      btn.removeAttribute('aria-pressed');
      btn.setAttribute('title', 'Switch to ' + (effective === 'dark' ? 'light' : 'dark') + ' theme');
    }
    var sel = document.getElementById('theme');
    if (sel && sel.tagName === 'SELECT') {
      sel.value = mode === 'system' ? 'auto' : mode;
    }
    try {
      window.dispatchEvent(new CustomEvent('learn:theme', {
        detail: { mode: mode, theme: effective }
      }));
    } catch (e) {}
    return effective;
  }

  var currentMode = readSavedTheme();
  applyTheme(currentMode, false);

  function readSavedRailCollapsed() {
    try {
      return localStorage.getItem(RAIL_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function writeSavedRailCollapsed(collapsed) {
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0');
    } catch (e) {}
  }

  if (readSavedRailCollapsed()) {
    document.documentElement.setAttribute('data-rail-collapsed', 'true');
  } else {
    document.documentElement.removeAttribute('data-rail-collapsed');
  }

  if (mq && mq.addEventListener) {
    mq.addEventListener('change', function () {
      if (readSavedTheme() === 'system') {
        applyTheme('system', false);
      }
    });
  }

  window.LearnTheme = {
    getMode: function () { return readSavedTheme(); },
    getTheme: function () { return resolveTheme(readSavedTheme()); },
    setTheme: function (mode) {
      currentMode = mode;
      return applyTheme(mode, true);
    },
    toggle: function () {
      var next = resolveTheme(readSavedTheme()) === 'dark' ? 'light' : 'dark';
      currentMode = next;
      return applyTheme(next, true);
    }
  };

  function currentSection() {
    var path = (location.pathname || '').replace(/\\/g, '/');
    if (/\/notebooks\//.test(path)) return 'notebooks';
    if (/\/explainers\//.test(path)) return 'explainers';
    if (/\/3d\//.test(path)) return '3d';
    if (/\/system-design\//.test(path)) return 'system-design';
    if (/\/tools\//.test(path)) return 'tools';
    if (/\/blog\//.test(path)) return 'blog';
    if (/\/concepts\//.test(path)) return 'concepts';
    if (/\/papers\//.test(path)) return 'papers';
    if (/\/interview\//.test(path)) return 'interview';
    return '';
  }

  var _initialSec = currentSection();
  if (_initialSec) {
    document.documentElement.setAttribute('data-site-section', _initialSec);
  }

  function injectChrome() {
    if (!document.body || document.querySelector('.site-bar')) return;

    var sec = currentSection();
    var isHome = (ROOT === '' && !sec) || document.body.classList.contains('home');
    var sections = [
      ['explainers', 'Explainers'],
      ['notebooks', 'Notebooks'],
      ['3d', '3D'],
      ['system-design', 'System design'],
      ['tools', 'Tools'],
      ['blog', 'Blog'],
      ['papers', 'Papers'],
      ['concepts', 'Concepts'],
      ['interview', 'Interview'],
      ['sites', 'Sites']
    ];

    var bar = document.createElement('header');
    bar.className = 'site-bar' + (isHome ? ' site-bar--home' : '');
    bar.setAttribute('role', 'banner');

    var inner = document.createElement('div');
    inner.className = 'site-bar-inner';

    var brand = document.createElement('a');
    brand.className = 'site-brand';
    brand.href = HOME_HREF;
    brand.textContent = 'Learn';
    inner.appendChild(brand);

    if (isHome) {
      var homeNavScroll = document.createElement('nav');
      homeNavScroll.className = 'site-nav-scroll site-nav-scroll--home';
      homeNavScroll.setAttribute('aria-label', 'Formats');

      var homeMainGroup = document.createElement('div');
      homeMainGroup.className = 'site-nav-main';
      sections.forEach(function (pair) {
        var a = document.createElement('a');
        a.className = 'site-link';
        a.href = '#' + pair[0];
        a.setAttribute('data-section', pair[0]);
        var lbl = document.createElement('span');
        lbl.className = 'site-link-label';
        lbl.textContent = pair[1];
        var cnt = document.createElement('span');
        cnt.className = 'site-link-cnt';
        cnt.id = 'top-cnt-' + pair[0];
        cnt.textContent = '0';
        a.appendChild(lbl);
        a.appendChild(cnt);
        homeMainGroup.appendChild(a);
      });
      homeNavScroll.appendChild(homeMainGroup);
      inner.appendChild(homeNavScroll);

      var menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.id = 'site-menu-btn';
      menuBtn.className = 'site-menu-btn';
      menuBtn.setAttribute('aria-label', 'Filters');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-controls', 'home-sidebar');
      menuBtn.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<line x1="4" y1="6" x2="20" y2="6"/>' +
          '<line x1="7" y1="12" x2="17" y2="12"/>' +
          '<line x1="10" y1="18" x2="14" y2="18"/>' +
        '</svg>' +
        '<span class="site-menu-label" id="site-menu-label">Filters</span>';
      inner.appendChild(menuBtn);
    }

    if (!isHome) {
      var navScroll = document.createElement('nav');
      navScroll.className = 'site-nav-scroll';
      navScroll.setAttribute('aria-label', 'Portal sections');

      var mainGroup = document.createElement('div');
      mainGroup.className = 'site-nav-main';
      sections.forEach(function (pair) {
        var a = document.createElement('a');
        a.className = 'site-link';
        a.href = ROOT + '#' + pair[0];
        a.textContent = pair[1];
        if (sec === pair[0]) a.setAttribute('aria-current', 'page');
        mainGroup.appendChild(a);
      });
      navScroll.appendChild(mainGroup);

      var extGroup = document.createElement('div');
      extGroup.className = 'site-nav-ext';
      var extLinks = [
        ['https://ylnhari.github.io/ai-signal/', 'AI Signal'],
        ['https://ylnhari.github.io/', 'Portfolio']
      ];
      extLinks.forEach(function (pair) {
        var a = document.createElement('a');
        a.className = 'site-link';
        a.href = pair[0];
        a.textContent = pair[1];
        extGroup.appendChild(a);
      });
      navScroll.appendChild(extGroup);
      inner.appendChild(navScroll);
    }

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'site-theme';
    toggle.addEventListener('click', function () {
      window.LearnTheme.toggle();
    });
    inner.appendChild(toggle);

    bar.appendChild(inner);
    document.body.insertBefore(bar, document.body.firstChild);

    // Keep --site-bar-h synced when the header wraps onto multiple rows on narrow screens.
    function syncBarHeight() {
      var isWrapped = window.matchMedia && window.matchMedia('(max-width: 820px)').matches;
      if (!isWrapped) {
        document.documentElement.style.removeProperty('--site-bar-h');
        return;
      }
      var h = Math.round(bar.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--site-bar-h', h + 'px');
      }
    }
    syncBarHeight();
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(syncBarHeight);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(syncBarHeight, function () {});
    }
    window.addEventListener('resize', syncBarHeight, { passive: true });
    if (window.ResizeObserver) {
      new ResizeObserver(syncBarHeight).observe(bar);
    }

    // Keep the active and keyboard-focused nav links centered horizontally without scrolling the page.
    var navEl = bar.querySelector('.site-nav-scroll');
    function centerNavLink(link) {
      if (!navEl || !link) return;
      var maxScroll = navEl.scrollWidth - navEl.clientWidth;
      if (maxScroll <= 0) return;
      var nr = navEl.getBoundingClientRect();
      var lr = link.getBoundingClientRect();
      var target = navEl.scrollLeft + (lr.left - nr.left) - (nr.width - lr.width) / 2;
      if (target < 0) target = 0;
      else if (target > maxScroll) target = maxScroll;
      navEl.scrollLeft = target;
    }
    if (navEl) {
      var revealActive = function () {
        if (navEl.contains(document.activeElement)) return;
        centerNavLink(navEl.querySelector('a.site-link[aria-current="page"], a.site-link.is-active'));
      };
      revealActive();
      if (window.requestAnimationFrame) {
        window.requestAnimationFrame(revealActive);
      }
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(revealActive, function () {});
      }
      navEl.addEventListener('focusin', function (e) {
        var link = e.target && e.target.closest ? e.target.closest('a.site-link') : null;
        if (link && navEl.contains(link)) {
          centerNavLink(link);
        }
      });
    }

    // Paint toggle text/state after button is in DOM
    applyTheme(readSavedTheme(), false);

    // Sync any classical-ml <select id="theme"> back into unified theme
    var sel = document.getElementById('theme');
    if (sel && sel.tagName === 'SELECT') {
      sel.addEventListener('change', function () {
        var v = sel.value === 'auto' ? 'system' : sel.value;
        window.LearnTheme.setTheme(v);
      });
    }

    // Small footer on reading pages (skip home index and full-viewport 3D stages)
    var is3D = sec === '3d';
    if (!isHome && !is3D && !document.querySelector('.site-footer')) {
      var foot = document.createElement('footer');
      foot.className = 'site-footer';
      foot.innerHTML =
        '<div class="site-footer-inner">' +
          '<a href="' + HOME_HREF + '">Learn</a>' +
          '<div class="site-footer-links">' +
            sections.map(function (p) {
              return '<a href="' + ROOT + '#' + p[0] + '">' + p[1] + '</a>';
            }).join('') +
            '<a href="https://ylnhari.github.io/ai-signal/">AI Signal</a>' +
            '<a href="https://ylnhari.github.io/">Portfolio</a>' +
          '</div>' +
        '</div>';
      document.body.appendChild(foot);
    }
  }

  function initGlossaryPopups() {
    var SHORT_LIMIT = 450;
    var pop = null;
    var headEl = null;
    var bodyEl = null;
    var activeLink = null;
    var prevDescribedBy = null;
    var openedByTap = false;
    var closeTimer = null;
    var lastTouchTime = 0;
    var hoveringTrigger = false;
    var hoveringPop = false;
    var rafAnnotate = 0;

    function normText(s) {
      return String(s || '').replace(/\s+/g, ' ').trim();
    }

    function ensurePop() {
      if (pop) return pop;
      pop = document.createElement('div');
      pop.id = 'site-gl-pop';
      pop.className = 'site-gl-pop';
      pop.setAttribute('role', 'tooltip');
      pop.setAttribute('aria-hidden', 'true');
      pop.hidden = true;
      headEl = document.createElement('div');
      headEl.className = 'site-gl-head';
      bodyEl = document.createElement('div');
      bodyEl.className = 'site-gl-body';
      pop.appendChild(headEl);
      pop.appendChild(bodyEl);
      pop.addEventListener('mouseenter', function () {
        hoveringPop = true;
        clearClose();
      });
      pop.addEventListener('mouseleave', function (e) {
        hoveringPop = false;
        var rel = e.relatedTarget;
        if (activeLink && rel && activeLink.contains(rel)) return;
        scheduleClose(160);
      });
      document.body.appendChild(pop);
      return pop;
    }

    function findGlossaryTrigger(node) {
      var a = node && node.closest ? node.closest('a[href^="#"]') : null;
      if (!a) return null;
      if (a.closest('.gl-i, .gl-list, #x-glossary, #glossary, nav, .site-bar, .site-footer, #site-gl-pop')) {
        return null;
      }
      var href = a.getAttribute('href') || '';
      if (href.length < 2 || href.charAt(0) !== '#') return null;
      var rawId = href.slice(1);
      var id = rawId;
      try { id = decodeURIComponent(rawId); } catch (e) {}
      var target = document.getElementById(id) || document.getElementById(rawId);
      if (!target) return null;
      var inGlossary =
        target.classList.contains('gl-i') ||
        target.tagName === 'DT' ||
        target.tagName === 'DD' ||
        !!target.closest('.gl-list, #x-glossary, #glossary');
      if (!inGlossary) return null;
      return { link: a, target: target };
    }

    function inspectEntry(found) {
      var target = found.target;
      var termEl = target.querySelector('dt');
      var defEl = target.querySelector('dd');
      if (!termEl && target.tagName === 'DT') {
        termEl = target;
        var next = target.nextElementSibling;
        if (next && next.tagName === 'DD') defEl = next;
      }
      if (!defEl) defEl = target;
      if (defEl.querySelector('table, figure, svg, img, canvas, ul, ol, pre, blockquote, .fig, .svgbox')) {
        return { short: false };
      }
      if (defEl.querySelectorAll('p').length > 1 || defEl.querySelectorAll('br').length > 1) {
        return { short: false };
      }
      var clone = defEl.cloneNode(true);
      if (defEl === target && termEl) {
        var dupTerm = clone.querySelector('dt');
        if (dupTerm) dupTerm.remove();
      }
      var text = normText(clone.textContent);
      if (!text || text.length >= SHORT_LIMIT) {
        return { short: false };
      }
      var term = normText(termEl ? termEl.textContent : found.link.textContent);
      return { short: true, term: term, text: text };
    }

    function classifyLink(a) {
      var found = findGlossaryTrigger(a);
      if (!found) return null;
      var info = inspectEntry(found);
      a.setAttribute('data-gl-pop', info.short ? 'short' : 'long');
      return info;
    }

    function annotateGlossaryLinks() {
      var links = document.querySelectorAll('a.gl[href^="#"], a[href^="#g-"]');
      if (!links.length) return;
      for (var i = 0; i < links.length; i++) {
        classifyLink(links[i]);
      }
    }

    function scheduleAnnotate() {
      if (rafAnnotate) return;
      rafAnnotate = window.requestAnimationFrame(function () {
        rafAnnotate = 0;
        annotateGlossaryLinks();
      });
    }

    function clearClose() {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    }

    function getTriggerRect(a) {
      var rects = a.getClientRects ? a.getClientRects() : null;
      if (rects && rects.length) {
        for (var i = 0; i < rects.length; i++) {
          if (rects[i].width > 0 && rects[i].height > 0) return rects[i];
        }
      }
      return a.getBoundingClientRect();
    }

    function getBounds() {
      var vw = document.documentElement.clientWidth || window.innerWidth;
      var vh = document.documentElement.clientHeight || window.innerHeight;
      var bar = document.querySelector('.site-bar');
      var barBottom = bar ? bar.getBoundingClientRect().bottom : 0;
      var topBound = Math.max(8, barBottom + 8);
      return { vw: vw, vh: vh, topBound: topBound, pad: 12 };
    }

    function positionPopup() {
      if (!activeLink || !pop || pop.hidden) return;
      var r = getTriggerRect(activeLink);
      var b = getBounds();
      pop.style.left = '12px';
      pop.style.top = b.topBound + 'px';
      var pr = pop.getBoundingClientRect();
      var popW = pr.width;
      var popH = pr.height;
      var cx = r.left + r.width / 2;
      var left = cx - popW / 2;
      if (left + popW > b.vw - b.pad) left = b.vw - b.pad - popW;
      if (left < b.pad) left = b.pad;

      var spaceBelow = b.vh - b.pad - (r.bottom + 8);
      var spaceAbove = (r.top - 8) - b.topBound;
      var top;
      if (spaceBelow >= popH) {
        top = r.bottom + 8;
      } else if (spaceAbove >= popH) {
        top = r.top - popH - 8;
      } else if (spaceBelow >= spaceAbove) {
        top = Math.max(b.topBound, Math.min(b.vh - b.pad - popH, r.bottom + 8));
      } else {
        top = Math.max(b.topBound, Math.min(b.vh - b.pad - popH, r.top - popH - 8));
      }
      pop.style.left = Math.round(left) + 'px';
      pop.style.top = Math.round(top) + 'px';
    }

    function restoreDescribedBy() {
      if (!activeLink) return;
      if (prevDescribedBy === null) {
        activeLink.removeAttribute('aria-describedby');
      } else {
        activeLink.setAttribute('aria-describedby', prevDescribedBy);
      }
      prevDescribedBy = null;
    }

    function hidePop() {
      clearClose();
      hoveringTrigger = false;
      hoveringPop = false;
      openedByTap = false;
      restoreDescribedBy();
      activeLink = null;
      if (!pop) return;
      pop.removeAttribute('data-open');
      pop.setAttribute('aria-hidden', 'true');
      pop.hidden = true;
    }

    function scheduleClose(delay) {
      clearClose();
      closeTimer = setTimeout(function () {
        closeTimer = null;
        if (hoveringTrigger || hoveringPop) return;
        if (activeLink && document.activeElement === activeLink && !isTouchRecent()) return;
        hidePop();
      }, delay);
    }

    function isTouchRecent() {
      return Date.now() - lastTouchTime < 800;
    }

    function showPop(a, info, fromTap) {
      ensurePop();
      clearClose();
      if (activeLink !== a) {
        restoreDescribedBy();
        prevDescribedBy = a.getAttribute('aria-describedby');
        activeLink = a;
      }
      openedByTap = !!fromTap;
      var tokens = prevDescribedBy ? prevDescribedBy.split(/\s+/).filter(Boolean) : [];
      if (tokens.indexOf('site-gl-pop') === -1) tokens.push('site-gl-pop');
      a.setAttribute('aria-describedby', tokens.join(' '));

      headEl.textContent = info.term;
      bodyEl.textContent = info.text;
      pop.hidden = false;
      pop.setAttribute('aria-hidden', 'false');
      positionPopup();
      pop.setAttribute('data-open', 'true');
    }

    document.addEventListener('touchstart', function () {
      lastTouchTime = Date.now();
    }, { capture: true, passive: true });

    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') lastTouchTime = Date.now();
      if (activeLink && pop && !pop.hidden) {
        if (!pop.contains(e.target) && !activeLink.contains(e.target)) {
          var nextFound = findGlossaryTrigger(e.target);
          if (!nextFound) hidePop();
        }
      }
    }, true);

    document.addEventListener('mouseover', function (e) {
      if (isTouchRecent()) return;
      if (pop && pop.contains(e.target)) {
        hoveringPop = true;
        clearClose();
        return;
      }
      var found = findGlossaryTrigger(e.target);
      if (!found) return;
      var info = inspectEntry(found);
      found.link.setAttribute('data-gl-pop', info.short ? 'short' : 'long');
      if (!info.short) return;
      hoveringTrigger = true;
      showPop(found.link, info, false);
    }, true);

    document.addEventListener('mouseout', function (e) {
      if (!activeLink || !pop || pop.hidden) return;
      if (activeLink.contains(e.target)) {
        var rel = e.relatedTarget;
        if (rel && activeLink.contains(rel)) return;
        hoveringTrigger = false;
        if (rel && pop.contains(rel)) return;
        scheduleClose(160);
      }
    }, true);

    document.addEventListener('focusin', function (e) {
      if (isTouchRecent()) return;
      var found = findGlossaryTrigger(e.target);
      if (!found) return;
      var info = inspectEntry(found);
      found.link.setAttribute('data-gl-pop', info.short ? 'short' : 'long');
      if (!info.short) return;
      showPop(found.link, info, false);
    }, true);

    document.addEventListener('focusout', function (e) {
      if (!activeLink || !pop || pop.hidden) return;
      if (!activeLink.contains(e.target) && !pop.contains(e.target)) return;
      var rel = e.relatedTarget;
      if (rel && (pop.contains(rel) || activeLink.contains(rel))) return;
      if (hoveringTrigger || hoveringPop) return;
      hidePop();
    }, true);

    document.addEventListener('click', function (e) {
      if (pop && !pop.hidden && pop.contains(e.target)) {
        return;
      }
      var found = findGlossaryTrigger(e.target);
      if (!found) {
        if (activeLink && pop && !pop.hidden && !activeLink.contains(e.target)) {
          hidePop();
        }
        return;
      }
      var info = inspectEntry(found);
      found.link.setAttribute('data-gl-pop', info.short ? 'short' : 'long');
      if (!info.short) {
        if (activeLink && pop && !pop.hidden) hidePop();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      var touchLike = isTouchRecent() || (window.matchMedia && window.matchMedia('(hover: none)').matches);
      if (touchLike) {
        if (activeLink === found.link && pop && !pop.hidden && openedByTap) {
          hidePop();
        } else {
          showPop(found.link, info, true);
        }
      } else {
        showPop(found.link, info, false);
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && activeLink && pop && !pop.hidden) {
        hidePop();
      }
    });

    document.addEventListener('scroll', function (e) {
      if (!activeLink || !pop || pop.hidden) return;
      if (e.target && e.target !== document && e.target !== window && pop.contains(e.target)) return;
      hidePop();
    }, { capture: true, passive: true });

    window.addEventListener('resize', function () {
      if (activeLink && pop && !pop.hidden) positionPopup();
    }, { passive: true });

    function onReady() {
      annotateGlossaryLinks();
      if (window.MutationObserver && document.body) {
        new MutationObserver(function (muts) {
          for (var i = 0; i < muts.length; i++) {
            var t = muts[i].target;
            if (pop && (t === pop || pop.contains(t))) continue;
            scheduleAnnotate();
            break;
          }
        }).observe(document.body, { childList: true, subtree: true });
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onReady);
    } else {
      onReady();
    }
  }

  function initBlogEnhancements() {
    if (currentSection() !== 'blog') return;
    var article = document.querySelector('article');
    if (!article) return;

    initBlogChartZoom(article);
    initBlogToc(article);
    initBlogRelatedLearning();
  }

  function slugifyHeading(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section';
  }

  function initBlogToc(article) {
    if (!article || article.closest('.blog-layout')) return;
    var rawHeadings = article.querySelectorAll('h2, h3');
    var headings = [];
    for (var i = 0; i < rawHeadings.length; i++) {
      var h = rawHeadings[i];
      if (h.closest('.blog-chart-modal, .site-related, figure, table, pre, [hidden]')) continue;
      var text = (h.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      headings.push({ el: h, text: text, level: h.tagName === 'H3' ? 3 : 2 });
    }
    if (!headings.length) return;

    var usedIds = {};
    var existing = document.querySelectorAll('[id]');
    for (var e = 0; e < existing.length; e++) {
      if (existing[e].id) usedIds[existing[e].id] = true;
    }

    headings.forEach(function (item) {
      if (item.el.id) {
        item.id = item.el.id;
        return;
      }
      var base = slugifyHeading(item.text);
      var id = base;
      var n = 2;
      while (usedIds[id]) {
        id = base + '-' + n;
        n++;
      }
      usedIds[id] = true;
      item.el.id = id;
      item.id = id;
    });

    var layout = document.createElement('div');
    layout.className = 'blog-layout';

    var aside = document.createElement('aside');
    aside.className = 'blog-toc';
    aside.setAttribute('aria-label', 'On this page');

    var head = document.createElement('div');
    head.className = 'blog-toc-head';

    var title = document.createElement('span');
    title.className = 'blog-toc-title';
    title.textContent = 'On this page';

    var pct = document.createElement('span');
    pct.className = 'blog-toc-pct';
    pct.setAttribute('aria-hidden', 'true');
    pct.textContent = '0%';

    head.appendChild(title);
    head.appendChild(pct);

    var progress = document.createElement('div');
    progress.className = 'blog-toc-progress';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', 'Reading progress');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    progress.setAttribute('aria-valuenow', '0');

    var progressFill = document.createElement('div');
    progressFill.className = 'blog-toc-progress-fill';
    progress.appendChild(progressFill);

    var nav = document.createElement('nav');
    nav.className = 'blog-toc-nav';
    nav.setAttribute('aria-label', 'Table of contents');

    var list = document.createElement('ul');
    list.className = 'blog-toc-list';

    var reduceMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    function jumpToHeading(id, mobileDetails) {
      var target = document.getElementById(id);
      if (!target) return;
      if (mobileDetails) mobileDetails.open = false;
      if (history && history.replaceState) {
        history.replaceState(null, '', '#' + id);
      }
      var smooth = !(reduceMq && reduceMq.matches);
      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      if (target.focus) {
        if (!target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
          target.addEventListener('blur', function () {
            if (target.getAttribute('tabindex') === '-1') {
              target.removeAttribute('tabindex');
            }
          }, { once: true });
        }
        target.focus({ preventScroll: true });
      }
      setActive(id);
    }

    var links = headings.map(function (item) {
      var li = document.createElement('li');
      li.className = item.level === 3 ? 'blog-toc-item is-h3' : 'blog-toc-item';

      var a = document.createElement('a');
      a.className = item.level === 3 ? 'blog-toc-link is-h3' : 'blog-toc-link';
      a.href = '#' + item.id;
      a.textContent = item.text;
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        jumpToHeading(item.id, null);
      });

      li.appendChild(a);
      list.appendChild(li);
      return { id: item.id, el: item.el, link: a };
    });

    // Compact collapsed "On this page" block for narrow viewports (< 1100px)
    if (!article.querySelector('.blog-toc-mobile')) {
      var mobDetails = document.createElement('details');
      mobDetails.className = 'blog-toc-mobile';

      var mobSummary = document.createElement('summary');
      mobSummary.className = 'blog-toc-mobile-summary';
      mobSummary.textContent = 'On this page ';

      var mobCount = document.createElement('span');
      mobCount.className = 'blog-toc-mobile-count';
      mobCount.textContent = headings.length + (headings.length === 1 ? ' section' : ' sections');
      mobSummary.appendChild(mobCount);

      var mobNav = document.createElement('nav');
      mobNav.setAttribute('aria-label', 'On this page');

      var mobList = document.createElement('ul');
      mobList.className = 'blog-toc-mobile-list';

      headings.forEach(function (item) {
        var mli = document.createElement('li');
        mli.className = item.level === 3 ? 'blog-toc-mobile-item is-h3' : 'blog-toc-mobile-item';
        var ma = document.createElement('a');
        ma.className = item.level === 3 ? 'blog-toc-mobile-link is-h3' : 'blog-toc-mobile-link';
        ma.href = '#' + item.id;
        ma.textContent = item.text;
        ma.addEventListener('click', function (ev) {
          ev.preventDefault();
          jumpToHeading(item.id, mobDetails);
        });
        mli.appendChild(ma);
        mobList.appendChild(mli);
      });

      mobNav.appendChild(mobList);
      mobDetails.appendChild(mobSummary);
      mobDetails.appendChild(mobNav);

      var byline = article.querySelector(':scope > .byline');
      var h1 = article.querySelector(':scope > h1');
      var anchor = byline || h1;
      if (anchor && anchor.nextSibling) {
        article.insertBefore(mobDetails, anchor.nextSibling);
      } else if (anchor) {
        article.appendChild(mobDetails);
      } else {
        article.insertBefore(mobDetails, article.firstChild);
      }
    }

    nav.appendChild(list);
    aside.appendChild(head);
    aside.appendChild(progress);
    aside.appendChild(nav);

    var parent = article.parentNode;
    parent.insertBefore(layout, article);
    layout.appendChild(article);
    layout.appendChild(aside);

    var activeId = null;
    function setActive(id) {
      if (id === activeId) return;
      activeId = id;
      for (var i = 0; i < links.length; i++) {
        var entry = links[i];
        var isCur = entry.id === id;
        entry.link.classList.toggle('is-active', isCur);
        if (isCur) {
          entry.link.setAttribute('aria-current', 'location');
          if (aside.offsetParent !== null) {
            var aRect = entry.link.getBoundingClientRect();
            var sRect = aside.getBoundingClientRect();
            if (aRect.top < sRect.top + 8) {
              aside.scrollTop += aRect.top - sRect.top - 16;
            } else if (aRect.bottom > sRect.bottom - 8) {
              aside.scrollTop += aRect.bottom - sRect.bottom + 16;
            }
          }
        } else {
          entry.link.removeAttribute('aria-current');
        }
      }
    }

    function readBarHeight() {
      var val = getComputedStyle(document.documentElement).getPropertyValue('--site-bar-h');
      var parsed = parseFloat(val);
      return isFinite(parsed) ? parsed : 44;
    }

    var ticking = false;
    function update() {
      ticking = false;
      var barH = readBarHeight();
      var vh = window.innerHeight || document.documentElement.clientHeight || 800;
      var artRect = article.getBoundingClientRect();
      var startOffset = barH + 24;
      var total = Math.max(1, artRect.height - (vh - startOffset - 24));
      var scrolled = startOffset - artRect.top;
      var ratio = Math.max(0, Math.min(1, scrolled / total));

      var maxDocScroll = Math.max(0, document.documentElement.scrollHeight - vh);
      if (maxDocScroll > 0 && window.scrollY >= maxDocScroll - 4) {
        ratio = 1;
      }

      var percent = Math.round(ratio * 100);
      progressFill.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
      progress.setAttribute('aria-valuenow', String(percent));
      pct.textContent = percent + '%';

      var threshold = barH + 120;
      var curId = links[0].id;
      if (maxDocScroll > 0 && window.scrollY >= maxDocScroll - 4) {
        curId = links[links.length - 1].id;
      } else {
        for (var i = 0; i < links.length; i++) {
          if (links[i].el.getBoundingClientRect().top <= threshold) {
            curId = links[i].id;
          } else {
            break;
          }
        }
      }
      setActive(curId);
    }

    function scheduleUpdate() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    }

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('load', scheduleUpdate);
    update();
  }

  function initBlogChartZoom(article) {
    var imgs = article.querySelectorAll('img');
    var zoomImgs = [];
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.closest('.blog-chart-trigger, .blog-chart-modal, a, button')) continue;
      if (img.getAttribute('aria-hidden') === 'true' || img.getAttribute('role') === 'presentation') continue;
      if (!img.getAttribute('src')) continue;
      zoomImgs.push(img);
    }
    if (!zoomImgs.length) return;

    var modal = null;
    var modalStage = null;
    var modalImg = null;
    var modalCap = null;
    var zoomBtn = null;
    var closeBtn = null;
    var lastTrigger = null;
    var prevOverflow = '';

    function ensureModal() {
      if (modal) return modal;
      modal = document.createElement('div');
      modal.className = 'blog-chart-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'blog-chart-modal-title');
      modal.hidden = true;

      var bar = document.createElement('div');
      bar.className = 'blog-chart-modal-bar';

      var title = document.createElement('h2');
      title.id = 'blog-chart-modal-title';
      title.className = 'blog-chart-modal-title';
      title.textContent = 'Image preview';

      var actions = document.createElement('div');
      actions.className = 'blog-chart-modal-actions';

      zoomBtn = document.createElement('button');
      zoomBtn.type = 'button';
      zoomBtn.className = 'blog-chart-modal-btn';
      zoomBtn.textContent = 'Fit width';
      zoomBtn.setAttribute('aria-pressed', 'true');
      zoomBtn.addEventListener('click', function () {
        var nextWide = modalStage.getAttribute('data-zoom') !== 'wide';
        setZoomMode(nextWide);
      });

      closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'blog-chart-modal-btn';
      closeBtn.textContent = 'Close';
      closeBtn.setAttribute('aria-label', 'Close image preview');
      closeBtn.addEventListener('click', closeModal);

      actions.appendChild(zoomBtn);
      actions.appendChild(closeBtn);
      bar.appendChild(title);
      bar.appendChild(actions);

      modalStage = document.createElement('div');
      modalStage.className = 'blog-chart-modal-stage';
      modalStage.setAttribute('data-zoom', 'fit');
      modalStage.addEventListener('click', function (e) {
        if (e.target === modalStage) closeModal();
      });

      modalImg = document.createElement('img');
      modalImg.className = 'blog-chart-modal-img';
      modalImg.alt = '';
      modalStage.appendChild(modalImg);

      modalCap = document.createElement('p');
      modalCap.className = 'blog-chart-modal-caption';

      modal.appendChild(bar);
      modal.appendChild(modalStage);
      modal.appendChild(modalCap);

      modal.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
          return;
        }
        if (e.key === 'Tab') {
          var focusables = [zoomBtn, closeBtn];
          var idx = focusables.indexOf(document.activeElement);
          if (e.shiftKey) {
            if (idx <= 0) {
              e.preventDefault();
              focusables[focusables.length - 1].focus();
            }
          } else if (idx === focusables.length - 1) {
            e.preventDefault();
            focusables[0].focus();
          }
        }
      });

      document.body.appendChild(modal);
      return modal;
    }

    function setZoomMode(wide) {
      if (!modalStage || !zoomBtn) return;
      modalStage.setAttribute('data-zoom', wide ? 'wide' : 'fit');
      zoomBtn.setAttribute('aria-pressed', wide ? 'true' : 'false');
      zoomBtn.textContent = wide ? 'Fit width' : 'Zoom in';
      if (wide) {
        modalStage.scrollLeft = 0;
        modalStage.scrollTop = 0;
      }
    }

    function openModal(img, trigger) {
      ensureModal();
      lastTrigger = trigger;
      modalImg.src = img.currentSrc || img.src;
      modalImg.alt = img.alt || '';
      modalCap.textContent = img.alt || '';
      modalCap.hidden = !img.alt;
      var startWide = (window.innerWidth || document.documentElement.clientWidth) <= 768;
      setZoomMode(startWide);
      prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      modal.hidden = false;
      closeBtn.focus();
    }

    function closeModal() {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      document.body.style.overflow = prevOverflow;
      if (lastTrigger && lastTrigger.focus) {
        lastTrigger.focus();
      }
      lastTrigger = null;
    }

    zoomImgs.forEach(function (img) {
      if (img.closest('.blog-chart-trigger')) return;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blog-chart-trigger';
      var altSummary = (img.alt || '').trim();
      btn.setAttribute('aria-label', altSummary ? 'Expand image: ' + altSummary : 'Expand image');

      var hint = document.createElement('span');
      hint.className = 'blog-chart-hint';
      hint.setAttribute('aria-hidden', 'true');
      hint.textContent = 'Tap to zoom';

      var inFigure = img.parentNode && img.parentNode.tagName === 'FIGURE';
      if (inFigure) {
        img.parentNode.insertBefore(btn, img);
        btn.appendChild(img);
        btn.appendChild(hint);
      } else {
        var fig = document.createElement('figure');
        fig.className = 'blog-chart-figure';
        img.parentNode.insertBefore(fig, img);
        btn.appendChild(img);
        btn.appendChild(hint);
        fig.appendChild(btn);
      }

      btn.addEventListener('click', function () {
        openModal(img, btn);
      });
    });
  }

  function initBlogRelatedLearning() {
    var foot = document.querySelector('.site-footer');
    if (!foot || foot.querySelector('.site-related')) return;

    var path = (location.pathname || '').replace(/\\/g, '/');
    var m = path.match(/\/(blog\/[^/]+\/)(?:index\.html)?$/);
    if (!m) return;
    var currentPath = m[1];

    if (typeof window.fetch !== 'function') return;
    fetch(ROOT + 'catalog.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (catalog) {
        var groups = [
          ['explainers', 'Explainer'],
          ['notebooks', 'Notebook'],
          ['3d', '3D'],
          ['systemDesign', 'System design'],
          ['tools', 'Tool'],
          ['blog', 'Blog'],
          ['papers', 'Paper'],
          ['interview', 'Interview']
        ];
        var all = [];
        var current = null;
        groups.forEach(function (pair) {
          var arr = catalog[pair[0]];
          if (!Array.isArray(arr)) return;
          arr.forEach(function (item) {
            if (!item || !item.path || !item.title) return;
            if (item.path === 'papers/') return;
            var entry = {
              sectionKey: pair[0],
              kindLabel: item.kind === 'notebook' ? 'Notebook' : pair[1],
              path: item.path,
              title: item.title,
              desc: item.desc || '',
              topics: Array.isArray(item.topics) ? item.topics : [],
              subtopics: Array.isArray(item.subtopics) ? item.subtopics : [],
              tags: Array.isArray(item.tags) ? item.tags : [],
              keywords: Array.isArray(item.keywords) ? item.keywords : []
            };
            if (entry.path === currentPath) current = entry;
            all.push(entry);
          });
        });
        if (!current) return;

        function overlapCount(a, b) {
          if (!a.length || !b.length) return 0;
          var set = {};
          for (var i = 0; i < a.length; i++) set[String(a[i]).toLowerCase()] = true;
          var count = 0;
          for (var j = 0; j < b.length; j++) {
            if (set[String(b[j]).toLowerCase()]) count++;
          }
          return count;
        }

        var scored = [];
        all.forEach(function (item) {
          if (item.path === current.path) return;
          var sharedSubtopics = overlapCount(current.subtopics, item.subtopics);
          if (sharedSubtopics < 1) return;
          var sharedTopics = overlapCount(current.topics, item.topics);
          var sharedTags = overlapCount(current.tags, item.tags);
          var sharedKeywords = overlapCount(current.keywords, item.keywords);
          scored.push({
            item: item,
            sharedSubtopics: sharedSubtopics,
            sharedTopics: sharedTopics,
            nonBlog: item.sectionKey !== 'blog' ? 1 : 0,
            extra: sharedTags * 2 + sharedKeywords
          });
        });

        scored.sort(function (a, b) {
          if (b.sharedSubtopics !== a.sharedSubtopics) return b.sharedSubtopics - a.sharedSubtopics;
          if (b.sharedTopics !== a.sharedTopics) return b.sharedTopics - a.sharedTopics;
          if (b.nonBlog !== a.nonBlog) return b.nonBlog - a.nonBlog;
          return b.extra - a.extra;
        });

        var picks = scored.slice(0, 3).map(function (s) { return s.item; });
        if (!picks.length) return;

        var section = document.createElement('section');
        section.className = 'site-related';
        section.setAttribute('aria-labelledby', 'site-related-heading');

        var heading = document.createElement('h2');
        heading.id = 'site-related-heading';
        heading.className = 'site-related-heading';
        heading.textContent = 'Related learning';
        section.appendChild(heading);

        var grid = document.createElement('div');
        grid.className = 'site-related-grid';

        picks.forEach(function (item) {
          var a = document.createElement('a');
          a.className = 'site-related-card';
          a.href = ROOT + item.path;

          var kind = document.createElement('span');
          kind.className = 'site-related-kind';
          kind.textContent = item.kindLabel;

          var title = document.createElement('span');
          title.className = 'site-related-title';
          title.textContent = item.title;

          var desc = document.createElement('span');
          desc.className = 'site-related-desc';
          desc.textContent = item.desc;

          a.appendChild(kind);
          a.appendChild(title);
          if (item.desc) a.appendChild(desc);
          grid.appendChild(a);
        });

        section.appendChild(grid);
        foot.insertBefore(section, foot.firstChild);
      })
      .catch(function () {});
  }

  initGlossaryPopups();

  function detectLeftRail() {
    var path = (location.pathname || '').replace(/\\/g, '/');
    var isSystemDesign = /\/system-design\//.test(path) || !!document.querySelector('link[href*="ds.css"]');
    var isTorchCompile = /\/torch-compile-cuda-graphs\//.test(path);
    var wrapBp = isSystemDesign ? 1101 : (isTorchCompile ? 901 : (document.querySelector('.mob-nav') ? 1180 : 961));
    var specs = [
      { sel: '#home-sidebar', layout: '.home-layout', bp: 1200, kind: 'sidebar' },
      { sel: '.cx-layout > .cx-rail', layout: '.cx-layout', bp: 901, kind: 'rail' },
      { sel: '.lesson-layout > .rail', layout: '.lesson-layout', bp: 1051, kind: 'rail' },
      { sel: '.shell > .rail', layout: '.shell', bp: 941, kind: 'rail' },
      { sel: '.vmc-layout > aside.vmc-filters-panel', layout: '.vmc-layout', bp: 1024, kind: 'filters' },
      { sel: '.layout > .rail', layout: '.layout', bp: 1180, kind: 'rail' },
      { sel: '.wrap > nav.rail', layout: '.wrap', bp: wrapBp, kind: 'rail' }
    ];
    for (var i = 0; i < specs.length; i++) {
      var sp = specs[i];
      var rail = document.querySelector(sp.sel);
      if (!rail) continue;
      var layout = rail.closest(sp.layout) || rail.parentElement;
      if (!layout) continue;
      return { rail: rail, layout: layout, bp: sp.bp, kind: sp.kind };
    }
    return null;
  }

  function initRailCollapse() {
    var found = detectLeftRail();
    var root = document.documentElement;
    if (!found) {
      root.removeAttribute('data-rail-active');
      var staleFab = document.querySelector('.site-rail-fab');
      if (staleFab && staleFab.parentNode) staleFab.parentNode.removeChild(staleFab);
      return;
    }

    var rail = found.rail;
    var layout = found.layout;
    var bp = found.bp;
    var isHomeRail = found.kind === 'sidebar' || rail.id === 'home-sidebar';
    var isFiltersRail = found.kind === 'filters';
    var panelTitle = isHomeRail ? 'Topics' : (isFiltersRail ? 'Filters' : 'Menu');
    var collapseLabel = 'Collapse ' + panelTitle.toLowerCase();
    var expandLabel = 'Open ' + panelTitle.toLowerCase();

    if (!rail.id) {
      rail.id = 'site-left-rail';
    }
    rail.setAttribute('data-site-rail-target', 'true');
    layout.setAttribute('data-site-rail-layout', 'true');

    // Mark every outer frame band (header, content, glossary, footer) that should share
    // the collapsed left gutter so headers and lower sections line up with content.
    var frameEls = [];
    var visibilityAnchor = layout;
    if (isHomeRail) {
      var homeShell = layout.querySelector('.home-shell');
      if (homeShell) frameEls.push(homeShell);
      visibilityAnchor = null;
    } else if (isFiltersRail) {
      var vmcContainers = document.querySelectorAll('.min-h-screen .site-container');
      for (var vi = 0; vi < vmcContainers.length; vi++) {
        frameEls.push(vmcContainers[vi]);
      }
      if (!frameEls.length) frameEls.push(layout);
      visibilityAnchor = document.querySelector('nav.vmc-nav') || layout;
    } else if (found.kind === 'rail' && layout.classList.contains('cx-layout')) {
      var cxMain = layout.closest('.cx-main');
      frameEls.push(cxMain || layout);
      visibilityAnchor = cxMain || layout;
    } else if (found.kind === 'rail' && layout.classList.contains('lesson-layout')) {
      var lessonShell = layout.closest('.shell');
      frameEls.push(lessonShell || layout);
      visibilityAnchor = lessonShell || layout;
    } else if (found.kind === 'rail' && layout.classList.contains('shell')) {
      frameEls.push(layout);
      var courseTopInner = document.querySelector('header.top > .top-inner');
      if (courseTopInner) frameEls.push(courseTopInner);
      visibilityAnchor = layout;
    } else {
      frameEls.push(layout);
      visibilityAnchor = layout;
    }
    var siteFooterInner = document.querySelector('.site-footer > .site-footer-inner');
    if (siteFooterInner) frameEls.push(siteFooterInner);
    var bodyFooter = document.querySelector('body > footer:not(.site-footer)');
    if (bodyFooter) frameEls.push(bodyFooter);
    for (var fi = 0; fi < frameEls.length; fi++) {
      frameEls[fi].setAttribute('data-site-rail-frame', 'true');
    }

    var legacyToggle = document.querySelector('.site-bar .site-rail-toggle');
    if (legacyToggle && legacyToggle.parentNode) {
      legacyToggle.parentNode.removeChild(legacyToggle);
    }

    function createCollapseBtn() {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'site-rail-collapse-btn';
      btn.setAttribute('aria-controls', rail.id);
      btn.setAttribute('aria-label', collapseLabel);
      btn.setAttribute('title', collapseLabel);
      btn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<rect x="3" y="4" width="18" height="16" rx="2"/>' +
          '<line x1="9" y1="4" x2="9" y2="20"/>' +
          '<polyline points="16 9 13 12 16 15"/>' +
        '</svg>';
      return btn;
    }

    var collapseBtn = null;
    if (isHomeRail) {
      var topicsToggle = rail.querySelector('#sb-topics-toggle');
      if (topicsToggle && topicsToggle.parentNode) {
        var existingRow = topicsToggle.parentNode.querySelector('.site-rail-head-row');
        if (!existingRow) {
          existingRow = document.createElement('div');
          existingRow.className = 'site-rail-head-row';
          topicsToggle.parentNode.insertBefore(existingRow, topicsToggle);
          existingRow.appendChild(topicsToggle);
        }
        collapseBtn = existingRow.querySelector('.site-rail-collapse-btn');
        if (!collapseBtn) {
          collapseBtn = createCollapseBtn();
          existingRow.appendChild(collapseBtn);
        }
      }
    }
    if (!collapseBtn) {
      var panelHead = rail.querySelector(':scope > .site-rail-panel-head');
      if (!panelHead) {
        panelHead = document.createElement('div');
        panelHead.className = 'site-rail-panel-head';
        var titleEl = document.createElement('span');
        titleEl.className = 'site-rail-panel-title';
        titleEl.textContent = panelTitle;
        collapseBtn = createCollapseBtn();
        panelHead.appendChild(titleEl);
        panelHead.appendChild(collapseBtn);
        rail.insertBefore(panelHead, rail.firstChild);
      } else {
        collapseBtn = panelHead.querySelector('.site-rail-collapse-btn');
        if (!collapseBtn) {
          collapseBtn = createCollapseBtn();
          panelHead.appendChild(collapseBtn);
        }
      }
    }

    var fabBtn = document.querySelector('.site-rail-fab');
    if (!fabBtn) {
      fabBtn = document.createElement('button');
      fabBtn.type = 'button';
      fabBtn.className = 'site-rail-fab';
      fabBtn.setAttribute('aria-controls', rail.id);
      fabBtn.setAttribute('aria-label', expandLabel);
      fabBtn.setAttribute('title', expandLabel);
      fabBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<rect x="3" y="4" width="18" height="16" rx="2"/>' +
          '<line x1="9" y1="4" x2="9" y2="20"/>' +
          '<polyline points="13 9 16 12 13 15"/>' +
        '</svg>';
      var siteBar = document.querySelector('.site-bar');
      if (siteBar && siteBar.parentNode) {
        siteBar.parentNode.insertBefore(fabBtn, siteBar.nextSibling);
      } else {
        document.body.insertBefore(fabBtn, document.body.firstChild);
      }
    }

    var mqRail = window.matchMedia ? window.matchMedia('(min-width: ' + bp + 'px)') : null;
    var collapsed = readSavedRailCollapsed();
    var lastFabTop = '';
    var lastFabLeft = '';
    var fabRaf = 0;

    function isDesktopActive() {
      return mqRail ? mqRail.matches : ((window.innerWidth || root.clientWidth || 0) >= bp);
    }

    function readBarHeight() {
      var val = getComputedStyle(document.documentElement).getPropertyValue('--site-bar-h');
      var parsed = parseFloat(val);
      return isFinite(parsed) && parsed > 0 ? parsed : 44;
    }

    function syncFabPosition() {
      if (!isDesktopActive() || !collapsed) {
        fabBtn.removeAttribute('data-fab-hidden');
        if (lastFabTop !== '') {
          root.style.removeProperty('--site-rail-fab-top');
          lastFabTop = '';
        }
        if (lastFabLeft !== '') {
          root.style.removeProperty('--site-rail-fab-left');
          lastFabLeft = '';
        }
        return;
      }
      var barH = readBarHeight();
      var topPx;
      if (isHomeRail) {
        // Level with the TOPICS heading row inside the sticky #home-sidebar card.
        topPx = Math.round(barH + 75);
      } else if (found.kind === 'rail' && layout.classList.contains('shell')) {
        var courseHeader = document.querySelector('header.top');
        var headerBottom = courseHeader ? courseHeader.getBoundingClientRect().bottom : (barH + 52);
        topPx = Math.max(Math.round(barH + 12), Math.round(headerBottom + 12));
      } else {
        topPx = Math.round(barH + 12);
      }

      var cw = root.clientWidth || window.innerWidth || 0;
      var maxW = parseFloat(getComputedStyle(root).getPropertyValue('--site-max-w')) || 2400;
      var outerLeft = Math.max(0, Math.round((cw - maxW) / 2));
      var leftPx = outerLeft + 10;

      // While the rail's layout frame is still below that position (for example
      // under a full-height 3D stage on 3d/gpu-collectives) the button follows the
      // frame down, and is hidden only once the frame is off the bottom of the screen.
      var anchorTop = visibilityAnchor ? Math.round(visibilityAnchor.getBoundingClientRect().top) : 0;
      if (anchorTop > topPx + 1) topPx = anchorTop;
      var viewH = window.innerHeight || root.clientHeight || 0;
      var offScreen = viewH > 0 && topPx + 36 > viewH;

      var topStr = topPx + 'px';
      if (topStr !== lastFabTop) {
        root.style.setProperty('--site-rail-fab-top', topStr);
        lastFabTop = topStr;
      }
      var leftStr = leftPx + 'px';
      if (leftStr !== lastFabLeft) {
        root.style.setProperty('--site-rail-fab-left', leftStr);
        lastFabLeft = leftStr;
      }

      if (offScreen) {
        fabBtn.setAttribute('data-fab-hidden', 'true');
      } else {
        fabBtn.removeAttribute('data-fab-hidden');
      }
    }

    function scheduleFabSync() {
      if (fabRaf || !isDesktopActive() || !collapsed) return;
      fabRaf = window.requestAnimationFrame(function () {
        fabRaf = 0;
        syncFabPosition();
      });
    }

    function notifyLayoutChange() {
      try {
        window.dispatchEvent(new CustomEvent('learn:rail', {
          detail: { collapsed: collapsed, active: isDesktopActive() }
        }));
      } catch (e) {}
      try {
        window.dispatchEvent(new Event('resize'));
      } catch (e) {}
      if (window.requestAnimationFrame) {
        window.requestAnimationFrame(function () {
          try {
            window.dispatchEvent(new Event('resize'));
          } catch (e) {}
        });
      }
    }

    function syncRailUi(fireEvent) {
      var active = isDesktopActive();
      if (active) {
        root.setAttribute('data-rail-active', 'true');
      } else {
        root.removeAttribute('data-rail-active');
      }
      if (collapsed) {
        root.setAttribute('data-rail-collapsed', 'true');
      } else {
        root.removeAttribute('data-rail-collapsed');
      }
      var expanded = !collapsed;
      if (collapseBtn) {
        collapseBtn.setAttribute('aria-expanded', String(expanded));
      }
      if (fabBtn) {
        fabBtn.setAttribute('aria-expanded', String(expanded));
      }
      syncFabPosition();
      if (fireEvent) notifyLayoutChange();
    }

    function setCollapsed(next, opts) {
      collapsed = !!next;
      writeSavedRailCollapsed(collapsed);
      syncRailUi(true);
      if (opts && opts.moveFocus && isDesktopActive()) {
        if (collapsed && fabBtn && !fabBtn.hasAttribute('data-fab-hidden') && typeof fabBtn.focus === 'function') {
          fabBtn.focus({ preventScroll: true });
        } else if (!collapsed) {
          if (collapseBtn && typeof collapseBtn.focus === 'function') {
            collapseBtn.focus({ preventScroll: true });
          } else if (rail && typeof rail.focus === 'function') {
            rail.focus({ preventScroll: true });
          }
        }
      }
    }

    if (collapseBtn && !collapseBtn.dataset.bound) {
      collapseBtn.dataset.bound = '1';
      collapseBtn.addEventListener('click', function () {
        setCollapsed(true, { moveFocus: true });
      });
    }
    if (fabBtn && !fabBtn.dataset.bound) {
      fabBtn.dataset.bound = '1';
      fabBtn.addEventListener('click', function () {
        setCollapsed(false, { moveFocus: true });
      });
    }

    window.addEventListener('scroll', scheduleFabSync, { passive: true });
    window.addEventListener('resize', scheduleFabSync, { passive: true });

    if (mqRail && mqRail.addEventListener) {
      mqRail.addEventListener('change', function () {
        syncRailUi(true);
      });
    } else {
      window.addEventListener('resize', function () {
        syncRailUi(false);
      }, { passive: true });
    }

    window.LearnRail = {
      isCollapsed: function () { return collapsed; },
      isActive: isDesktopActive,
      setCollapsed: setCollapsed,
      toggle: function () { setCollapsed(!collapsed); }
    };

    syncRailUi(false);
    if (collapsed && isDesktopActive()) {
      notifyLayoutChange();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      injectChrome();
      initRailCollapse();
      initBlogEnhancements();
    });
  } else {
    injectChrome();
    initRailCollapse();
    initBlogEnhancements();
  }
})();
