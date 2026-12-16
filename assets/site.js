(function () {
  'use strict';

  var THEME_KEY = 'learn-theme';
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
    if (/\/explainers\//.test(path)) return 'explainers';
    if (/\/3d\//.test(path)) return '3d';
    if (/\/system-design\//.test(path)) return 'system-design';
    if (/\/tools\//.test(path)) return 'tools';
    if (/\/blog\//.test(path)) return 'blog';
    return '';
  }

  function injectChrome() {
    if (!document.body || document.querySelector('.site-bar')) return;

    var sec = currentSection();
    var sections = [
      ['explainers', 'Explainers'],
      ['3d', '3D'],
      ['system-design', 'System design'],
      ['tools', 'Tools'],
      ['blog', 'Blog'],
      ['interview', 'Interview']
    ];

    var bar = document.createElement('header');
    bar.className = 'site-bar';
    bar.setAttribute('role', 'banner');

    var inner = document.createElement('div');
    inner.className = 'site-bar-inner';

    var brand = document.createElement('a');
    brand.className = 'site-brand';
    brand.href = HOME_HREF;
    brand.textContent = 'Learn';
    inner.appendChild(brand);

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

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'site-theme';
    toggle.addEventListener('click', function () {
      window.LearnTheme.toggle();
    });
    inner.appendChild(toggle);

    bar.appendChild(inner);
    document.body.insertBefore(bar, document.body.firstChild);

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
    var isHome = ROOT === '' && !sec;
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectChrome);
  } else {
    injectChrome();
  }
})();
