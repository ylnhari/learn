#!/usr/bin/env python3
"""Check rendered HTML pages (R1-R7), sticky rail width CSS (R8), fluid layout rules across every page (R9-R15, R25-R28), ds.css checks (R16, R18-R24, R29), and top-bar check (R17).

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_pages.py
  python scripts/check_pages.py --pages "explainers/*" --widths 390,1280
  python scripts/check_pages.py --root path/to/site
  python scripts/check_pages.py --update-baseline
"""

from __future__ import annotations

import argparse
import asyncio
import fnmatch
import json
import math
import mimetypes
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
BASELINE_PATH = ROOT / "scripts" / "check_pages_baseline.json"
DEFAULT_WIDTHS = (390, 961, 1150, 1280, 1440, 1920, 2560)
SKIP_DIRS = {
    ".git",
    "__pycache__",
    "node_modules",
    "_audit",
    "_ref",
    "_template",
    "_templates",
    "templates",
}

RAIL_SEL_RE = re.compile(
    r"(?:^|[\s>+~,(])(?:nav\.rail|\.rail|\.blog-toc|\.sidebar|\.home-sidebar|\.toc-rail)\b",
    re.I,
)
LAYOUT_SEL_RE = re.compile(
    r"\b(?:wrap|layout|blog-layout|lesson-layout|home-layout|docs-layout|page-layout)\b",
    re.I,
)
PX_RE = re.compile(r"(\d+(?:\.\d+)?)px\b", re.I)
EFF_FONT_RE = re.compile(r"\beffective=(\d+(?:\.\d+)?)px\b")
LOCAL_ORIGIN_PORT_RE = re.compile(r"(https?://127\.0\.0\.1):\d+")
SVG_TEXT_SUFFIX_RE = re.compile(r'\s+text\s+".*"$')
DS_CSS_RE = re.compile(r"(?:^|/)ds\.css(?:[?#]|$)", re.I)
R3_EPS = 1e-6
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
FIXED_TIME = datetime(2026, 1, 15, 12, 0, 0, tzinfo=timezone.utc)
MAX_CACHE_BYTES = 2 * 1024 * 1024
MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".pdf": "application/pdf",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
}
FREEZE_CSS = """
*, *::before, *::after {
  animation-duration: 0s !important;
  animation-delay: 0s !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0s !important;
  transition-delay: 0s !important;
  scroll-behavior: auto !important;
}
"""
FINISH_ANIMATIONS_JS = r"""
() => {
  if (!document.getAnimations) return;
  for (const anim of document.getAnimations({ subtree: true })) {
    try {
      const timing = anim.effect && anim.effect.getTiming ? anim.effect.getTiming() : null;
      if (timing && timing.iterations === Infinity) {
        anim.cancel();
      } else {
        anim.finish();
      }
    } catch (_) {
      try { anim.cancel(); } catch (__) {}
    }
  }
}
"""
SNAPSHOT_RECTS_JS = r"""
() => {
  const parts = [
    Math.round(document.documentElement.scrollWidth * 10),
    Math.round(document.documentElement.scrollHeight * 10),
  ];
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const r = svg.getBoundingClientRect();
    parts.push(
      'S',
      Math.round(r.left * 10),
      Math.round(r.top * 10),
      Math.round(r.width * 10),
      Math.round(r.height * 10),
    );
    for (const el of svg.querySelectorAll('text, tspan')) {
      if (el.closest('defs, clipPath, mask, pattern, symbol, marker')) continue;
      const tr = el.getBoundingClientRect();
      if (tr.width <= 0 && tr.height <= 0) continue;
      parts.push(
        Math.round(tr.left * 10),
        Math.round(tr.top * 10),
        Math.round(tr.width * 10),
        Math.round(tr.height * 10),
      );
    }
  }
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    parts.push(
      'I',
      img.complete ? 1 : 0,
      img.naturalWidth,
      Math.round(r.left * 10),
      Math.round(r.top * 10),
      Math.round(r.width * 10),
      Math.round(r.height * 10),
    );
  }
  return parts.join(',');
}
"""

CHECK_JS = r"""
({ isBlog }) => {
  const out = [];
  const vw = document.documentElement.clientWidth || window.innerWidth;

  function sig(el) {
    if (!el || el.nodeType !== 1) return String(el || 'unknown');
    const tag = el.tagName.toLowerCase();
    if (el.id) return `${tag}#${el.id}`;
    const rawCls = typeof el.className === 'string'
      ? el.className
      : (el.className && el.className.baseVal ? el.className.baseVal : '');
    const cls = rawCls.trim().split(/\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) return `${tag}.${cls.join('.')}`;
    const p = el.parentElement;
    if (p && p.id) return `${p.tagName.toLowerCase()}#${p.id} > ${tag}`;
    return tag;
  }

  function svgTextSig(svg, el) {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    return `${sig(svg)} text "${txt}"`;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  }

  function hasZeroOpacityAncestor(el, stopAt) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
        return true;
      }
      if (cur === stopAt) break;
      cur = cur.parentElement;
    }
    return false;
  }

  function hasAlphaColor(c) {
    if (!c || c === 'transparent') return false;
    const m = c.match(/rgba?\(([^)]+)\)/i);
    if (!m) return true;
    const parts = m[1].split(/[,\s/]+/).filter(Boolean);
    return parts.length < 4 || parseFloat(parts[3]) > 0.01;
  }

  function hasAllBorders(cs) {
    return parseFloat(cs.borderTopWidth) >= 0.5
      && parseFloat(cs.borderRightWidth) >= 0.5
      && parseFloat(cs.borderBottomWidth) >= 0.5
      && parseFloat(cs.borderLeftWidth) >= 0.5
      && cs.borderTopStyle !== 'none'
      && cs.borderRightStyle !== 'none'
      && cs.borderBottomStyle !== 'none'
      && cs.borderLeftStyle !== 'none'
      && hasAlphaColor(cs.borderTopColor);
  }

  function clippedByAncestor(el) {
    let cur = el.parentElement;
    while (cur && cur !== document.documentElement) {
      const ov = getComputedStyle(cur).overflowX;
      if (ov === 'hidden' || ov === 'clip' || ov === 'auto' || ov === 'scroll') return true;
      cur = cur.parentElement;
    }
    return false;
  }

  // R1: no horizontal page overflow.
  const scrollW = document.documentElement.scrollWidth;
  if (scrollW > vw + 1) {
    let culprit = document.documentElement;
    let maxRight = vw;
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg')) continue;
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > maxRight + 1 && !clippedByAncestor(el)) {
        maxRight = r.right;
        culprit = el;
      }
    }
    out.push({
      rule: 'R1',
      element: sig(culprit),
      detail: `scrollWidth=${Math.round(scrollW)}px > viewport=${Math.round(vw)}px (right=${Math.round(maxRight)}px)`,
    });
  }

  // R3, R4, R7: SVG checks.
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width < 1 || svgRect.height < 1 || hasZeroOpacityAncestor(svg, document.body)) continue;
    const svgCS = getComputedStyle(svg);
    const vbAttr = svg.getAttribute('viewBox');
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const hasVB = !!vbAttr && vb && vb.width > 0 && vb.height > 0;

    // R7: SVG diagrams with a CSS min-width floor must not be shrunk below it by max-height.
    const minW = svgCS.minWidth && svgCS.minWidth.endsWith('px') ? parseFloat(svgCS.minWidth) : 0;
    if (minW > 0) {
      let fittedW = svgRect.width;
      const par = (svg.getAttribute('preserveAspectRatio') || '').trim().toLowerCase();
      if (hasVB && par !== 'none') {
        fittedW = Math.min(svgRect.width, svgRect.height * (vb.width / vb.height));
      }
      if (svgRect.width < minW - 1 || (svgCS.maxHeight !== 'none' && fittedW < minW - 1)) {
        out.push({
          rule: 'R7',
          element: sig(svg),
          detail: `min-width=${Math.round(minW)}px, rendered=${Math.round(svgRect.width)}x${Math.round(svgRect.height)}px, fitted=${Math.round(fittedW)}px, max-height=${svgCS.maxHeight}`,
        });
      }
    }

    const rootCTM = svg.getScreenCTM();
    if (!rootCTM) continue;
    let invRoot = null;
    try { invRoot = rootCTM.inverse(); } catch (_) { invRoot = null; }

    const checkClipX = hasVB && svgCS.overflowX !== 'visible';
    const checkClipY = hasVB && svgCS.overflowY !== 'visible';

    for (const el of svg.querySelectorAll('text, tspan')) {
      if (el.closest('defs, clipPath, mask, pattern, symbol, marker')) continue;
      const hasDirectText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0
      );
      if (!hasDirectText) continue;
      if (hasZeroOpacityAncestor(el, svg)) continue;
      const elCTM = el.getScreenCTM();
      if (!elCTM) continue;
      let bbox;
      try { bbox = el.getBBox(); } catch (_) { continue; }
      if (!bbox || bbox.width <= 0 || bbox.height <= 0) continue;

      // R3: effective rendered font size >= 11px.
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const sx = Math.hypot(elCTM.a, elCTM.b);
      const sy = Math.hypot(elCTM.c, elCTM.d);
      const scale = Math.min(sx, sy);
      if (fs > 0 && scale > 0) {
        const eff = fs * scale;
        if (eff < 10.9) {
          out.push({
            rule: 'R3',
            element: svgTextSig(svg, el),
            detail: `effective=${eff.toFixed(1)}px (font=${fs.toFixed(1)}px * scale=${scale.toFixed(2)})`,
          });
        }
      }

      // R4: SVG text not clipped outside its viewBox.
      if ((checkClipX || checkClipY) && invRoot) {
        const m = invRoot.multiply(elCTM);
        const corners = [
          new DOMPoint(bbox.x, bbox.y),
          new DOMPoint(bbox.x + bbox.width, bbox.y),
          new DOMPoint(bbox.x, bbox.y + bbox.height),
          new DOMPoint(bbox.x + bbox.width, bbox.y + bbox.height),
        ].map((p) => p.matrixTransform(m));
        const minX = Math.min(...corners.map((p) => p.x));
        const maxX = Math.max(...corners.map((p) => p.x));
        const minY = Math.min(...corners.map((p) => p.y));
        const maxY = Math.max(...corners.map((p) => p.y));
        const tol = 2;
        const vbR = vb.x + vb.width;
        const vbB = vb.y + vb.height;
        const clippedX = checkClipX && (minX < vb.x - tol || maxX > vbR + tol);
        const clippedY = checkClipY && (minY < vb.y - tol || maxY > vbB + tol);
        if (clippedX || clippedY) {
          out.push({
            rule: 'R4',
            element: svgTextSig(svg, el),
            detail: `bbox=[${minX.toFixed(0)},${minY.toFixed(0)},${maxX.toFixed(0)},${maxY.toFixed(0)}] outside viewBox=[${vb.x},${vb.y},${vbR},${vbB}]`,
          });
        }
      }
    }
  }

  // R5: nowrap or boxed HTML children do not spill outside their bordered figure or card.
  const cardSkipTags = new Set([
    'HTML', 'BODY', 'BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'CODE', 'KBD', 'SAMP',
    'MARK', 'SVG', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'NAV',
  ]);
  const borderedContainers = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (cardSkipTags.has(el.tagName)) continue;
    if (el.closest('svg, .site-bar, .site-gl-pop, .blog-chart-modal, .site-footer, nav')) continue;
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.overflowX !== 'visible') continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 80 && r.height >= 28 && hasAllBorders(cs)) {
      borderedContainers.add(el);
    }
  }
  const childSkipTags = new Set(['SCRIPT', 'STYLE', 'OPTION', 'SVG', 'BR', 'WBR']);
  for (const el of document.querySelectorAll('body *')) {
    if (childSkipTags.has(el.tagName) || el.closest('svg')) continue;
    if (el.closest('.site-bar, .site-gl-pop, .blog-chart-modal, .site-footer')) continue;
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const isNowrap = cs.whiteSpace === 'nowrap' || cs.whiteSpace === 'pre';
    const isBoxed = hasAllBorders(cs)
      || ((cs.display === 'inline-block' || cs.display === 'inline-flex')
        && hasAlphaColor(cs.backgroundColor)
        && (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) >= 4));
    if (!isNowrap && !isBoxed) continue;

    // Find closest unclipped bordered container.
    let container = null;
    let cur = el.parentElement;
    while (cur && cur !== document.body) {
      if (borderedContainers.has(cur)) { container = cur; break; }
      const pcs = getComputedStyle(cur);
      if (pcs.overflowX !== 'visible') break;
      cur = cur.parentElement;
    }
    if (!container) continue;

    const cr = container.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.right > cr.right + 2 || er.left < cr.left - 2) {
      const kind = isNowrap ? 'nowrap' : 'boxed';
      out.push({
        rule: 'R5',
        element: `${sig(container)} > ${sig(el)}`,
        detail: `${kind} child [${Math.round(er.left)}..${Math.round(er.right)}] spills outside card [${Math.round(cr.left)}..${Math.round(cr.right)}]`,
      });
    }
  }

  // R6: raster images in blog posts are not shrunk below min(natural, container) and never upscaled.
  if (isBlog) {
    for (const img of document.querySelectorAll('img')) {
      if (img.closest('.blog-chart-modal, [hidden]')) continue;
      if (!img.complete || img.naturalWidth === 0) continue;
      const rawSrc = img.getAttribute('src') || '';
      if (/\.svg(?:[?#]|$)/i.test(rawSrc) || /^data:image\/svg\+xml/i.test(rawSrc)) continue;
      if (!isVisible(img)) continue;

      const r = img.getBoundingClientRect();
      const natW = img.naturalWidth;
      const cleanSrc = rawSrc.split('#')[0].split('?')[0];
      const imgKey = cleanSrc ? `img[src="${cleanSrc}"]` : sig(img);

      if (r.width > natW + 2) {
        out.push({
          rule: 'R6',
          element: imgKey,
          detail: `upscaled: rendered=${Math.round(r.width)}px > natural=${natW}px`,
        });
        continue;
      }

      const article = img.closest('article');
      const fullBlock = img.closest(
        'article > img, article > figure, article > .blog-chart-figure, '
        + 'article > p:has(> img:only-child), article > p:has(> figure:only-child), '
        + 'article > p:has(> .blog-chart-figure:only-child)'
      );
      const pEl = img.parentElement;
      const pCS = pEl ? getComputedStyle(pEl) : null;
      const inMultiCol = pCS && (pCS.display === 'grid' || pCS.display === 'inline-grid'
        || (pCS.display === 'flex' && pEl.children.length > 1));

      let availW = 0;
      if (article && fullBlock && fullBlock.parentElement === article && !inMultiCol) {
        const acs = getComputedStyle(article);
        availW = article.clientWidth - parseFloat(acs.paddingLeft || '0') - parseFloat(acs.paddingRight || '0');
      } else {
        let cur = pEl;
        while (cur && cur !== document.body) {
          const pcs = getComputedStyle(cur);
          const isShrink = pcs.display.startsWith('inline')
            || pcs.width === 'fit-content'
            || cur.tagName === 'FIGURE'
            || cur.tagName === 'PICTURE'
            || cur.tagName === 'BUTTON'
            || cur.tagName === 'A'
            || cur.classList.contains('blog-chart-trigger');
          if (!isShrink && cur.clientWidth > 0) {
            availW = cur.clientWidth - parseFloat(pcs.paddingLeft || '0') - parseFloat(pcs.paddingRight || '0');
            break;
          }
          cur = cur.parentElement;
        }
      }

      if (availW > 0) {
        const allowed = Math.min(natW, availW);
        if (allowed - r.width > 4 && r.width / allowed < 0.98) {
          out.push({
            rule: 'R6',
            element: imgKey,
            detail: `shrunk: rendered=${Math.round(r.width)}px < allowed=${Math.round(allowed)}px (natural=${natW}px, container=${Math.round(availW)}px)`,
          });
        }
      }
    }
  }

  // R9-R13 & R25-R27: wide-screen layout invariants at 1440, 1920 and 2560 across EVERY page.
  const isDs = Array.from(document.querySelectorAll('link[rel~="stylesheet"]')).some(
    (l) => /(?:^|\/)ds\.css(?:[?#]|$)/i.test(l.getAttribute('href') || '')
  );
  const isWideDesktop = (vw === 1440 || vw === 1920 || vw === 2560);
  if (isWideDesktop) {
    function hasSideSibling(el) {
      const parent = el.parentElement;
      if (!parent) return false;
      const er = el.getBoundingClientRect();
      for (const sib of parent.children) {
        if (sib === el || !isVisible(sib)) continue;
        const sr = sib.getBoundingClientRect();
        const ovY = Math.min(er.bottom, sr.bottom) - Math.max(er.top, sr.top);
        if (ovY <= 4) continue;
        const ovX = Math.min(er.right, sr.right) - Math.max(er.left, sr.left);
        if (ovX <= 4) return true;
      }
      return false;
    }

    function measureTextLines(el) {
      const fs = parseFloat(getComputedStyle(el).fontSize) || 15;
      const lineTol = Math.max(6, fs * 0.5);
      const lines = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const p = n.parentElement;
          if (!p) return NodeFilter.FILTER_REJECT;
          if (p.closest('svg, script, style, .badge, [hidden]')) return NodeFilter.FILTER_REJECT;
          return isVisible(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });
      let node;
      const range = document.createRange();
      while ((node = walker.nextNode())) {
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width <= 1 || r.height <= 1) continue;
          const midY = (r.top + r.bottom) / 2;
          let line = lines.find((l) => Math.abs(l.midY - midY) <= lineTol);
          if (!line) {
            line = { midY, left: r.left, right: r.right };
            lines.push(line);
          } else {
            line.left = Math.min(line.left, r.left);
            line.right = Math.max(line.right, r.right);
          }
        }
      }
      let maxLineW = 0;
      for (const l of lines) {
        const w = l.right - l.left;
        if (w > maxLineW) maxLineW = w;
      }
      return { lineCount: lines.length, maxLineW };
    }

    function slotWidthFor(el) {
      const parent = el.parentElement;
      if (!parent) return 0;
      const pcs = getComputedStyle(parent);
      const pr = parent.getBoundingClientRect();
      const pLeft = pr.left + (parseFloat(pcs.borderLeftWidth) || 0) + (parseFloat(pcs.paddingLeft) || 0);
      const pRight = pr.right - (parseFloat(pcs.borderRightWidth) || 0) - (parseFloat(pcs.paddingRight) || 0);
      const er = el.getBoundingClientRect();
      let leftBound = pLeft;
      let rightBound = pRight;
      for (const sib of parent.children) {
        if (sib === el || !isVisible(sib)) continue;
        const sr = sib.getBoundingClientRect();
        const ovY = Math.min(er.bottom, sr.bottom) - Math.max(er.top, sr.top);
        if (ovY <= 4) continue;
        const ovX = Math.min(er.right, sr.right) - Math.max(er.left, sr.left);
        if (ovX > 4) continue;
        if (sr.right <= er.left + 4 && sr.right > leftBound) leftBound = sr.right;
        if (sr.left >= er.right - 4 && sr.left < rightBound) rightBound = sr.left;
      }
      return Math.max(0, rightBound - leftBound);
    }

    function isBlockBreakEl(node) {
      if (!node || node.nodeType !== 1) return false;
      if (node.tagName === 'BR') return true;
      const d = getComputedStyle(node).display;
      return d === 'block' || d === 'list-item' || d === 'flex' || d === 'grid' || d === 'table' || d === 'table-row';
    }

    function measureBlockSegments(el) {
      // Split el into logical line-flow segments bounded by <br> or block descendants,
      // and measure wrapped visual lines inside each segment independently.
      const segments = [];
      let cur = { owner: el, rects: [] };
      const flush = () => {
        if (cur.rects.length) segments.push(cur);
        cur = { owner: el, rects: [] };
      };
      const range = document.createRange();
      function walk(node, owner) {
        if (node.nodeType === 3) {
          if (!node.nodeValue || !node.nodeValue.trim()) return;
          const p = node.parentElement;
          if (!p || p.closest('svg, script, style, .badge, [hidden]') || !isVisible(p)) return;
          range.selectNodeContents(node);
          const rects = [];
          for (const r of range.getClientRects()) {
            if (r.width > 1 && r.height > 1) rects.push(r);
          }
          if (!rects.length) return;
          if (cur.owner !== owner && cur.rects.length) flush();
          cur.owner = owner;
          for (const r of rects) cur.rects.push(r);
          return;
        }
        if (node.nodeType !== 1) return;
        if (node.tagName === 'BR') { flush(); return; }
        if (node.matches('svg, script, style, .badge, [hidden]') || !isVisible(node)) return;
        const block = node !== el && isBlockBreakEl(node);
        if (block) {
          flush();
          for (const ch of node.childNodes) walk(ch, node);
          flush();
          return;
        }
        for (const ch of node.childNodes) walk(ch, owner);
      }
      walk(el, el);
      flush();

      const lineBands = [];
      let worstLineRatio = 1;
      let worstLineCount = 0;
      let worstMaxLineW = 0;
      let worstContainerW = 0;
      for (const seg of segments) {
        const fs = parseFloat(getComputedStyle(seg.owner).fontSize) || 15;
        const lineTol = Math.max(6, fs * 0.5);
        const lines = [];
        for (const r of seg.rects) {
          const midY = (r.top + r.bottom) / 2;
          let line = lines.find((l) => Math.abs(l.midY - midY) <= lineTol);
          if (!line) {
            line = { midY, left: r.left, right: r.right, tol: lineTol };
            lines.push(line);
          } else {
            line.left = Math.min(line.left, r.left);
            line.right = Math.max(line.right, r.right);
          }
        }
        for (const l of lines) {
          if (!lineBands.some((b) => Math.abs(b.midY - l.midY) <= Math.max(b.tol, l.tol))) {
            lineBands.push({ midY: l.midY, tol: l.tol });
          }
        }
        if (lines.length < 2) continue;
        let maxLineW = 0;
        for (const l of lines) {
          const w = l.right - l.left;
          if (w > maxLineW) maxLineW = w;
        }
        const ocs = getComputedStyle(seg.owner);
        const ownerContentW = seg.owner.clientWidth - (parseFloat(ocs.paddingLeft) || 0) - (parseFloat(ocs.paddingRight) || 0);
        if (ownerContentW > 0 && maxLineW > 0) {
          const r = maxLineW / ownerContentW;
          if (r < worstLineRatio) {
            worstLineRatio = r;
            worstLineCount = lines.length;
            worstMaxLineW = maxLineW;
            worstContainerW = ownerContentW;
          }
        }
      }
      const totalLines = lineBands.length;
      return { totalLines, worstLineRatio, worstLineCount, worstMaxLineW, worstContainerW };
    }

    // R9 (a): visible paragraph, list item or callout wrapping to >=2 lines while filling <80% of container content width with no sibling beside it (every page).
    const r9Skip = 'nav, .site-bar, .site-footer, .site-gl-pop, .blog-chart-modal, svg, pre, table, .controls, .seg, .chips, .meta, .legend, .cost-prove-pills, .sd-glance, .stats, .metric-grid, .case-grid, .sd-tf-priv, [hidden]';
    const textSelector = 'main p, main li, main .note, main .failure, main .predict, main .thought, main .callout-note, main .callout-bad, main .prose, main .prose-muted, main .dek, main .cap, main .intro, article p, article li';
    const seenTextEls = new Set();
    for (const el of document.querySelectorAll(textSelector)) {
      if (seenTextEls.has(el)) continue;
      seenTextEls.add(el);
      if (el.closest(r9Skip)) continue;
      if (!isVisible(el)) continue;
      const parent = el.parentElement;
      if (!parent) continue;
      if (el.tagName === 'LI') {
        const pDisp = getComputedStyle(parent).display;
        if (pDisp === 'flex' || pDisp === 'inline-flex') continue;
      }
      const pcs = getComputedStyle(parent);
      const parentContentW = parent.clientWidth - (parseFloat(pcs.paddingLeft) || 0) - (parseFloat(pcs.paddingRight) || 0);
      if (parentContentW < 240) continue;
      const { totalLines, worstLineRatio, worstLineCount, worstMaxLineW } = measureBlockSegments(el);
      if (totalLines < 2) continue;
      const cs = getComputedStyle(el);
      const er = el.getBoundingClientRect();
      const colCount = parseInt(cs.columnCount, 10);
      const isMultiCol = Number.isFinite(colCount) && colCount >= 2;
      const hasWrappedSeg = worstLineCount >= 2;

      if (!hasSideSibling(el)) {
        const boxRatio = er.width / parentContentW;
        const ratio = (!isMultiCol && hasWrappedSeg) ? Math.min(boxRatio, worstLineRatio) : boxRatio;
        const isNarrowCardWordWrap = (
          parentContentW < 460
          && boxRatio >= 0.95
          && hasWrappedSeg
          && worstLineRatio >= 0.70
        );
        if (ratio < 0.80 && !isNarrowCardWordWrap) {
          const lineCountShown = hasWrappedSeg ? worstLineCount : totalLines;
          out.push({
            rule: 'R9',
            element: sig(el),
            detail: `wraps to ${lineCountShown} lines filling ${Math.round(ratio * 100)}% (<80%) of ${Math.round(parentContentW)}px container (box=${Math.round(er.width)}px, maxLine=${Math.round(worstMaxLineW)}px)`,
          });
        }
      } else {
        // R25: text with a side sibling still must not leave a large blank inside its own slot.
        const slotW = slotWidthFor(el);
        const usedW = (!isMultiCol && hasWrappedSeg && worstMaxLineW > 0) ? Math.min(er.width, worstMaxLineW) : er.width;
        if (slotW >= 360 && usedW / slotW < 0.75 && (slotW - usedW) >= 160) {
          const lineCountShown = hasWrappedSeg ? worstLineCount : totalLines;
          out.push({
            rule: 'R25',
            element: sig(el),
            detail: `wraps to ${lineCountShown} lines filling ${Math.round((usedW / slotW) * 100)}% (<75%) of ${Math.round(slotW)}px slot beside sibling (${Math.round(slotW - usedW)}px blank)`,
          });
        }
      }
    }

    // R10 (b): section content whose left edge differs from its column left edge by >8px when nothing is beside it (every page).
    const mainEl = document.querySelector('main');
    if (mainEl) {
      const mcs = getComputedStyle(mainEl);
      const mainLeft = mainEl.getBoundingClientRect().left + (parseFloat(mcs.paddingLeft) || 0) + (parseFloat(mcs.borderLeftWidth) || 0);
      for (const sec of mainEl.querySelectorAll('section')) {
        if (!isVisible(sec)) continue;
        const scs = getComputedStyle(sec);
        const secRect = sec.getBoundingClientRect();
        const secLeft = secRect.left + (parseFloat(scs.paddingLeft) || 0) + (parseFloat(scs.borderLeftWidth) || 0);
        if (sec.parentElement === mainEl && !hasSideSibling(sec) && Math.abs(secRect.left - mainLeft) > 8) {
          out.push({
            rule: 'R10',
            element: sig(sec),
            detail: `left=${Math.round(secRect.left)}px differs from mainLeft=${Math.round(mainLeft)}px by ${Math.round(secRect.left - mainLeft)}px`,
          });
        }
        const refLeft = (sec.parentElement === mainEl && !hasSideSibling(sec) && Math.abs(secLeft - mainLeft) <= 8) ? mainLeft : secLeft;
        for (const ch of sec.children) {
          if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'NOSCRIPT') continue;
          if (ch.classList.contains('dd-anchor')) continue;
          if (!isVisible(ch)) continue;
          const cr = ch.getBoundingClientRect();
          if (cr.width < 1 || cr.height < 1) continue;
          if (ch.classList.contains('col-fig') && sec.classList.contains('split')) {
            const sibText = sec.querySelector(':scope > .col-text');
            const textBottom = sibText && isVisible(sibText) ? sibText.getBoundingClientRect().bottom : -Infinity;
            for (const sub of ch.children) {
              if (sub.tagName === 'SCRIPT' || sub.tagName === 'STYLE' || sub.tagName === 'NOSCRIPT') continue;
              if (!isVisible(sub)) continue;
              const sr = sub.getBoundingClientRect();
              if (sr.width < 1 || sr.height < 1) continue;
              if (sr.top >= textBottom - 4 && Math.abs(sr.left - refLeft) > 8) {
                out.push({
                  rule: 'R10',
                  element: sig(sub),
                  detail: `left=${Math.round(sr.left)}px differs from mainLeft=${Math.round(refLeft)}px by ${Math.round(sr.left - refLeft)}px (nothing beside it below split column)`,
                });
              }
            }
            continue;
          }
          if (hasSideSibling(ch)) continue;
          const diff = cr.left - refLeft;
          if (Math.abs(diff) > 8) {
            out.push({
              rule: 'R10',
              element: sig(ch),
              detail: `left=${Math.round(cr.left)}px differs from mainLeft=${Math.round(refLeft)}px by ${Math.round(diff)}px`,
            });
          }
        }
      }
    }

    // R11: no orphan item on the last row of a multi-row card grid (>= 4 items, >= 2 cols).
    for (const grid of document.querySelectorAll('main *')) {
      if (grid.closest('nav, svg, table, .site-bar, .site-footer, [hidden]')) continue;
      if (!isVisible(grid)) continue;
      const gcs = getComputedStyle(grid);
      if (gcs.display !== 'grid' && gcs.display !== 'inline-grid') continue;
      const items = Array.from(grid.children).filter((ch) => {
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'NOSCRIPT') return false;
        return isVisible(ch);
      });
      if (items.length < 4) continue;
      const cols = gcs.gridTemplateColumns.split(/\s+/).filter(Boolean).length;
      if (cols < 2) continue;
      const gridContentW = grid.clientWidth - (parseFloat(gcs.paddingLeft) || 0) - (parseFloat(gcs.paddingRight) || 0);
      if (gridContentW < 240) continue;
      const rows = [];
      for (const it of items) {
        const r = it.getBoundingClientRect();
        let row = rows.find((rw) => {
          const overlap = Math.min(rw.bottom, r.bottom) - Math.max(rw.top, r.top);
          const minH = Math.min(rw.bottom - rw.top, r.bottom - r.top);
          return overlap > Math.max(4, minH * 0.5);
        });
        if (!row) {
          row = { top: r.top, bottom: r.bottom, items: [] };
          rows.push(row);
        } else {
          row.top = Math.min(row.top, r.top);
          row.bottom = Math.max(row.bottom, r.bottom);
        }
        row.items.push({ el: it, width: r.width });
      }
      rows.sort((a, b) => a.top - b.top);
      if (rows.length < 2) continue;
      const last = rows[rows.length - 1];
      if (last.items.length === 1 && last.items[0].width < gridContentW * 0.8) {
        const lastItem = last.items[0].el;
        const lr = lastItem.getBoundingClientRect();
        const hasRowSpanNeighbor = items.some((it) => {
          if (it === lastItem) return false;
          const ir = it.getBoundingClientRect();
          const ovY = Math.min(lr.bottom, ir.bottom) - Math.max(lr.top, ir.top);
          const ovX = Math.min(lr.right, ir.right) - Math.max(lr.left, ir.left);
          return ovY > 4 && ovX <= 4;
        });
        if (hasRowSpanNeighbor) continue;
        out.push({
          rule: 'R11',
          element: sig(grid),
          detail: `orphan item on last row of ${rows.length} (${items.length} items, ${cols} cols, width=${Math.round(last.items[0].width)}/${Math.round(gridContentW)}px)`,
        });
      }
    }

    // R12: no lone select or range slider using < 25% of a card row.
    for (const ctrl of document.querySelectorAll('main select, main input[type="range"]')) {
      if (ctrl.closest('nav, svg, table, .site-bar, .site-footer, [hidden]')) continue;
      if (!isVisible(ctrl)) continue;
      const card = ctrl.closest('.lab, .mini, .fig, .panel-card');
      if (!card || !isVisible(card)) continue;
      const ccs = getComputedStyle(card);
      const cardContentW = card.clientWidth - (parseFloat(ccs.paddingLeft) || 0) - (parseFloat(ccs.paddingRight) || 0);
      if (cardContentW < 600) continue;
      const cr = ctrl.getBoundingClientRect();
      let hasSib = false;
      let cur = ctrl;
      while (cur && cur !== card) {
        if (hasSideSibling(cur)) { hasSib = true; break; }
        cur = cur.parentElement;
      }
      if (hasSib) continue;
      const ratio = cr.width / cardContentW;
      if (ratio < 0.25) {
        out.push({
          rule: 'R12',
          element: sig(ctrl),
          detail: `lone control uses ${Math.round(ratio * 100)}% (<25%) of ${Math.round(cardContentW)}px card row (${Math.round(cr.width)}px)`,
        });
      }
    }

    // R13: no diagram/chart/map under 55% of a card >= 1000px wide unless something sits beside it (every page).
    for (const fig of document.querySelectorAll('main .lab svg, main .fig svg, main .bu-snap svg, main .panel-card svg, main .chart svg, main .lab canvas, main .fig canvas, main .chart canvas')) {
      if (fig.closest('defs, clipPath, mask, pattern, symbol, button, .badge, .dd-icon, .sd-lad-tier, nav, [hidden]')) continue;
      if (!isVisible(fig)) continue;
      const sr = fig.getBoundingClientRect();
      if (sr.width < 120 || sr.height < 40) continue;
      const card = fig.closest('.lab, .fig, .bu-snap, .panel-card, .chart');
      if (!card || !isVisible(card)) continue;
      const ccs = getComputedStyle(card);
      const cardContentW = card.clientWidth - (parseFloat(ccs.paddingLeft) || 0) - (parseFloat(ccs.paddingRight) || 0);
      if (cardContentW < 1000) continue;
      let hasSib = false;
      let cur = fig;
      while (cur && cur !== card) {
        if (hasSideSibling(cur)) { hasSib = true; break; }
        cur = cur.parentElement;
      }
      if (hasSib) continue;
      const ratio = sr.width / cardContentW;
      if (ratio < 0.55) {
        out.push({
          rule: 'R13',
          element: sig(fig),
          detail: `diagram uses ${Math.round(ratio * 100)}% (<55%) of ${Math.round(cardContentW)}px card (${Math.round(sr.width)}px wide) with nothing beside it`,
        });
      }
    }

    // R25 (content/chart/map): standalone chart or map container leaving large blank beside it.
    for (const el of document.querySelectorAll('main .chart, main .kmap-stage, main [data-chart], main [data-map]')) {
      if (el.closest('nav, svg, .site-bar, .site-footer, [hidden]')) continue;
      if (!isVisible(el)) continue;
      const er = el.getBoundingClientRect();
      if (er.width < 120 || er.height < 40) continue;
      const slotW = slotWidthFor(el);
      if (slotW >= 800 && er.width / slotW < 0.65 && (slotW - er.width) >= 240) {
        out.push({
          rule: 'R25',
          element: sig(el),
          detail: `chart/map fills ${Math.round((er.width / slotW) * 100)}% (<65%) of ${Math.round(slotW)}px slot (${Math.round(slotW - er.width)}px blank)`,
        });
      }
    }

    // R26: section descriptions stay on one line while the header row has room.
    for (const head of document.querySelectorAll('.cat-head, [data-section-head]')) {
      if (!isVisible(head)) continue;
      const title = head.querySelector('.cat-title, h2, h3');
      const desc = head.querySelector('.cat-desc, p');
      if (!title || !desc || title === desc || !isVisible(title) || !isVisible(desc)) continue;
      const hcs = getComputedStyle(head);
      const headW = head.clientWidth - (parseFloat(hcs.paddingLeft) || 0) - (parseFloat(hcs.paddingRight) || 0);
      if (headW < 360) continue;
      const gap = parseFloat(hcs.columnGap) || 0;
      const tr = title.getBoundingClientRect();
      const dr = desc.getBoundingClientRect();
      const { lineCount: descLines } = measureTextLines(desc);
      const dropped = dr.top >= tr.bottom - 4;
      if (descLines < 2 && !dropped) continue;
      const clone = desc.cloneNode(true);
      clone.style.position = 'fixed';
      clone.style.left = '-9999px';
      clone.style.top = '0';
      clone.style.visibility = 'hidden';
      clone.style.pointerEvents = 'none';
      clone.style.whiteSpace = 'nowrap';
      clone.style.width = 'auto';
      clone.style.maxWidth = 'none';
      document.body.appendChild(clone);
      const singleW = clone.getBoundingClientRect().width;
      clone.remove();
      const titleW = tr.width;
      if (titleW + gap + singleW <= headW + 1) {
        out.push({
          rule: 'R26',
          element: sig(desc),
          detail: `section description wrapped (lines=${descLines}, dropped=${dropped}) despite room (${Math.round(titleW + gap + singleW)}px <= ${Math.round(headW)}px)`,
        });
      }
    }

    // R27: home Knowledge Map takes ~80% of content width beside stacked Start here cards, fitted in 3D/2D.
    const kmapSec = document.getElementById('kmap-section');
    const kmapVp = document.getElementById('kmap-viewport');
    const heroAtlas = document.getElementById('hero-atlas');
    const startGrid = document.querySelector('.start-here-grid');
    if (kmapSec && kmapVp && isVisible(kmapSec) && isVisible(kmapVp)) {
      const refContainer = heroAtlas || kmapSec.parentElement;
      if (refContainer && isVisible(refContainer)) {
        const rcs = getComputedStyle(refContainer);
        const refW = refContainer.clientWidth - (parseFloat(rcs.paddingLeft) || 0) - (parseFloat(rcs.paddingRight) || 0);
        const kRect = kmapSec.getBoundingClientRect();
        if (refW >= 760) {
          const share = kRect.width / refW;
          if (share < 0.70 || share > 0.88) {
            out.push({
              rule: 'R27',
              element: sig(kmapSec),
              detail: `home knowledge map share=${Math.round(share * 100)}% (expected 70%-88%, target ~80% of ${Math.round(refW)}px)`,
            });
          }
          if (startGrid && isVisible(startGrid)) {
            const cards = Array.from(startGrid.children).filter(isVisible);
            if (cards.length >= 2) {
              const firstR = cards[0].getBoundingClientRect();
              if (firstR.left < kRect.right - 4) {
                out.push({
                  rule: 'R27',
                  element: sig(startGrid),
                  detail: `Start here column must sit to the right of knowledge map (card.left=${Math.round(firstR.left)} < map.right=${Math.round(kRect.right)})`,
                });
              }
              for (let i = 1; i < cards.length; i++) {
                const cr = cards[i].getBoundingClientRect();
                if (cr.top < cards[i - 1].getBoundingClientRect().bottom - 2) {
                  out.push({
                    rule: 'R27',
                    element: sig(startGrid),
                    detail: `Start here cards are not stacked vertically in one column at vw=${vw}`,
                  });
                  break;
                }
              }
            }
          }
        }
      }
    }
  }

  // R27 (ratios, fill, clipping): measure actual drawn node positions and canvas box; fail closed if missing.
  if (vw >= 768) {
    const kmapVp = document.getElementById('kmap-viewport');
    if (kmapVp && isVisible(kmapVp)) {
      const metrics = window.__kmapMetrics || null;
      const ds = kmapVp.dataset || {};
      const parseNum = (v) => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      const modeName = ds.kmapMode || (metrics && metrics.mode) || '3d';
      const vr = kmapVp.getBoundingClientRect();
      const mw = parseNum(metrics ? metrics.width : null) || vr.width;
      const mh = parseNum(metrics ? metrics.height : null) || vr.height;

      // Verify canvas DOM aspect matches backing buffer aspect (catches CSS/transform stretching).
      const canvasEl = kmapVp.querySelector('canvas');
      if (canvasEl && canvasEl.width > 0 && canvasEl.height > 0) {
        const cr = canvasEl.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          const boxAspect = cr.width / cr.height;
          const bufAspect = canvasEl.width / canvasEl.height;
          const canvasStretch = Math.max(boxAspect / bufAspect, bufAspect / boxAspect);
          if (canvasStretch > 1.25) {
            out.push({
              rule: 'R27',
              element: sig(kmapVp),
              detail: `knowledge map (${modeName}) canvas stretched: box/buffer aspect=${canvasStretch.toFixed(3)} (>1.25)`,
            });
          }
        }
      }

      // Measure actual scale ratio from rendered node positions (sx, sy) vs unscaled layout (ux, uy).
      const validPts = (metrics && Array.isArray(metrics.points))
        ? metrics.points.filter((p) => (
            p && Number.isFinite(Number(p.sx)) && Number.isFinite(Number(p.sy))
            && Number.isFinite(Number(p.ux)) && Number.isFinite(Number(p.uy))
          )).map((p) => ({
            sx: Number(p.sx),
            sy: Number(p.sy),
            sr: Number.isFinite(Number(p.sr)) ? Number(p.sr) : 0,
            ux: Number(p.ux),
            uy: Number(p.uy),
          }))
        : [];

      let ptsBounds = null;
      if (validPts.length < 4) {
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (${modeName}) missing rendered node positions (${validPts.length} valid points; need >=4)`,
        });
      } else {
        let meanUx = 0, meanUy = 0, meanSx = 0, meanSy = 0;
        for (const p of validPts) {
          meanUx += p.ux;
          meanUy += p.uy;
          meanSx += p.sx;
          meanSy += p.sy;
        }
        meanUx /= validPts.length;
        meanUy /= validPts.length;
        meanSx /= validPts.length;
        meanSy /= validPts.length;
        let varUx = 0, varUy = 0, covX = 0, covY = 0;
        let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
        for (const p of validPts) {
          const dux = p.ux - meanUx;
          const duy = p.uy - meanUy;
          varUx += dux * dux;
          varUy += duy * duy;
          covX += dux * (p.sx - meanSx);
          covY += duy * (p.sy - meanSy);
          pMinX = Math.min(pMinX, p.sx - p.sr);
          pMaxX = Math.max(pMaxX, p.sx + p.sr);
          pMinY = Math.min(pMinY, p.sy - p.sr);
          pMaxY = Math.max(pMaxY, p.sy + p.sr);
        }
        ptsBounds = { minX: pMinX, maxX: pMaxX, minY: pMinY, maxY: pMaxY };
        if (varUx < 1e-6 || varUy < 1e-6) {
          out.push({
            rule: 'R27',
            element: sig(kmapVp),
            detail: `knowledge map (${modeName}) unscaled node spread is degenerate (varUx=${varUx.toExponential(2)}, varUy=${varUy.toExponential(2)})`,
          });
        } else {
          const effScaleX = Math.abs(covX / varUx);
          const effScaleY = Math.abs(covY / varUy);
          const minScale = Math.min(effScaleX, effScaleY);
          const drawnRatio = minScale > 1e-6 ? Math.max(effScaleX, effScaleY) / minScale : Infinity;
          if (!Number.isFinite(drawnRatio) || drawnRatio > 1.25) {
            out.push({
              rule: 'R27',
              element: sig(kmapVp),
              detail: `knowledge map (${modeName}) drawn stretched: scaleX/scaleY=${Number.isFinite(drawnRatio) ? drawnRatio.toFixed(3) : 'Inf'} (>1.25, effScaleX=${effScaleX.toFixed(1)}, effScaleY=${effScaleY.toFixed(1)})`,
            });
          }
        }
      }

      const clippedNodes = metrics ? (metrics.clippedNodes || 0) : 0;
      const clippedPills = metrics ? (metrics.clippedPills || 0) : 0;
      const clippedAttr = parseNum(ds.kmapClipped);
      const nb = ptsBounds || (metrics && metrics.nodeBounds) || null;
      const boundsClipped = Boolean(
        nb && mw > 0 && mh > 0 && (nb.minX < -1 || nb.maxX > mw + 1 || nb.minY < -1 || nb.maxY > mh + 1)
      );
      if (clippedNodes > 0 || clippedPills > 0 || (clippedAttr !== null && clippedAttr > 0) || boundsClipped) {
        const bInfo = boundsClipped ? `, nodeBounds=[${Math.round(nb.minX)},${Math.round(nb.minY)},${Math.round(nb.maxX)},${Math.round(nb.maxY)}] vs ${Math.round(mw)}x${Math.round(mh)}` : '';
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (${modeName}) clips content: clippedNodes=${clippedNodes}, clippedPills=${clippedPills}${bInfo}`,
        });
      }
      const reportedFillW = parseNum(metrics ? metrics.fillW : ds.kmapFillW);
      const boundsFillW = (nb && mw > 0) ? Math.max(0, (nb.maxX - nb.minX) / mw) : null;
      const effFillW = (reportedFillW !== null && boundsFillW !== null)
        ? Math.min(reportedFillW, boundsFillW)
        : (boundsFillW !== null ? boundsFillW : reportedFillW);
      const usableH = parseNum(metrics ? metrics.usableH : null) || mh;
      const reportedFillH = parseNum(metrics ? metrics.fillH : ds.kmapFillH);
      const boundsFillH = (ptsBounds && usableH > 0) ? Math.max(0, (ptsBounds.maxY - ptsBounds.minY) / usableH) : null;
      const effFillH = (reportedFillH !== null && boundsFillH !== null)
        ? Math.min(reportedFillH, boundsFillH)
        : (boundsFillH !== null ? boundsFillH : reportedFillH);
      if ((effFillW !== null && effFillW < 0.50) || (effFillH !== null && effFillH < 0.45)) {
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (${modeName}) under-fills panel: fillW=${Math.round((effFillW || 0) * 100)}%, fillH=${Math.round((effFillH || 0) * 100)}%`,
        });
      }
      const fitRatio3 = parseNum(ds.kmapFitRatio3 !== undefined ? ds.kmapFitRatio3 : (metrics ? metrics.fitRatio3 : null));
      const scaleRatio2 = parseNum(ds.kmapScaleRatio2 !== undefined ? ds.kmapScaleRatio2 : (metrics ? metrics.scaleRatio2 : null));
      const activeRatio = parseNum(
        ds.kmapAspectRatio !== undefined ? ds.kmapAspectRatio : (modeName === '2d' ? scaleRatio2 : fitRatio3)
      );
      if (fitRatio3 !== null && fitRatio3 > 1.25) {
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (3d) stretched: fitX/fitY ratio=${fitRatio3.toFixed(3)} (>1.25)`,
        });
      }
      if (scaleRatio2 !== null && scaleRatio2 > 1.25) {
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (2d) stretched: scale2X/scale2Y ratio=${scaleRatio2.toFixed(3)} (>1.25)`,
        });
      }
      if (activeRatio !== null && activeRatio > 1.25 && fitRatio3 === null && scaleRatio2 === null) {
        out.push({
          rule: 'R27',
          element: sig(kmapVp),
          detail: `knowledge map (${modeName}) stretched: aspect ratio=${activeRatio.toFixed(3)} (>1.25)`,
        });
      }
    }
  }

  // R14: no CSS multi-column layout on text elements on ANY page.
  for (const el of document.querySelectorAll('main, main *, article, article *')) {
    if (el.closest('nav, svg, table, .site-bar, .site-footer, .site-gl-pop, .blog-chart-modal, [hidden]')) continue;
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const colCount = parseInt(cs.columnCount, 10);
    const hasColCount = Number.isFinite(colCount) && colCount >= 2;
    const colWidth = (cs.columnWidth || '').trim().toLowerCase();
    const hasColWidth = colWidth !== '' && colWidth !== 'auto';
    if (!hasColCount && !hasColWidth) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const p = n.parentElement;
        if (!p || p.closest('svg, script, style, [hidden]')) return NodeFilter.FILTER_REJECT;
        return isVisible(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    if (!walker.nextNode()) continue;
    out.push({
      rule: 'R14',
      element: sig(el),
      detail: `multi-column text forbidden (column-count=${cs.columnCount}, column-width=${cs.columnWidth})`,
    });
  }

  // R15: no grid child sitting alone past the middle of its container with an empty track beside it.
  for (const grid of document.querySelectorAll('body *')) {
    if (grid.closest('nav, svg, table, .site-bar, .site-footer, .site-gl-pop, .blog-chart-modal, [hidden]')) continue;
    if (!isVisible(grid)) continue;
    const gcs = getComputedStyle(grid);
    if (gcs.display !== 'grid' && gcs.display !== 'inline-grid') continue;
    const cols = gcs.gridTemplateColumns.split(/\s+/).filter(Boolean).length;
    if (cols < 2) continue;
    const gridContentW = grid.clientWidth - (parseFloat(gcs.paddingLeft) || 0) - (parseFloat(gcs.paddingRight) || 0);
    if (gridContentW < 240) continue;
    const gr = grid.getBoundingClientRect();
    const gridContentLeft = gr.left + (parseFloat(gcs.borderLeftWidth) || 0) + (parseFloat(gcs.paddingLeft) || 0);
    const items = Array.from(grid.children).filter((ch) => {
      if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'NOSCRIPT') return false;
      const ccs = getComputedStyle(ch);
      if (ccs.display === 'contents' || ccs.position === 'absolute' || ccs.position === 'fixed') return false;
      return isVisible(ch);
    });
    for (const ch of items) {
      const cr = ch.getBoundingClientRect();
      const leftOff = cr.left - gridContentLeft;
      if (leftOff <= gridContentW * 0.5 || cr.width >= gridContentW * 0.9) continue;
      const ccs = getComputedStyle(ch);
      if (ccs.gridColumnStart === '1' && ccs.gridColumnEnd === '-1') continue;
      let hasOverlap = false;
      for (const sib of items) {
        if (sib === ch) continue;
        const sr = sib.getBoundingClientRect();
        const ovY = Math.min(cr.bottom, sr.bottom) - Math.max(cr.top, sr.top);
        if (ovY > 4) { hasOverlap = true; break; }
      }
      if (!hasOverlap) {
        out.push({
          rule: 'R15',
          element: sig(ch),
          detail: `grid child alone past midpoint (left=${Math.round(leftOff)}px / ${Math.round(gridContentW)}px, cols=${cols}) with empty track beside it`,
        });
      }
    }
  }

  // R16: at 390 wide, no <pre> whose content overflows its box horizontally.
  if (isDs && vw === 390) {
    for (const pre of document.querySelectorAll('pre')) {
      if (pre.closest('svg, .site-bar, .site-footer, .site-gl-pop, .blog-chart-modal, [hidden]')) continue;
      if (!isVisible(pre)) continue;
      if (pre.clientWidth > 0 && pre.scrollWidth > pre.clientWidth + 1) {
        out.push({
          rule: 'R16',
          element: sig(pre),
          detail: `pre overflows at 390px: scrollWidth=${Math.round(pre.scrollWidth)}px > clientWidth=${Math.round(pre.clientWidth)}px`,
        });
      }
    }
  }

  // R18: on ds.css pages a diagram label must fit inside its box with side padding.
  if (isDs) {
    for (const t of document.querySelectorAll('svg text')) {
      if (!isVisible(t)) continue;
      const tr = t.getBoundingClientRect();
      const cx = tr.left + tr.width / 2, cy = tr.top + tr.height / 2;
      let box = null;
      for (const r of t.ownerSVGElement.querySelectorAll('rect')) {
        const b = r.getBoundingClientRect();
        if (cx < b.left || cx > b.right || cy < b.top || cy > b.bottom || b.height < tr.height) continue;
        if (!box || b.width * b.height < box.width * box.height) box = b;
      }
      if (box && box.width >= 60 && box.height <= 160 && tr.width > box.width - 12) {
        out.push({
          rule: 'R18',
          element: sig(t),
          detail: `label "${t.textContent.trim().slice(0, 30)}" is ${Math.round(tr.width)}px in a ${Math.round(box.width)}px box`,
        });
      }
    }
  }

  // R19: on ds.css pages, .sd-glance-node labels must not break a single word mid-word or collide with .lc-link underlines.
  if (isDs) {
    for (const node of document.querySelectorAll('.sd-glance-node')) {
      if (!isVisible(node)) continue;
      const b = node.querySelector('b');
      if (b && isVisible(b)) {
        const range = document.createRange();
        const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let tn;
        let broke = false;
        while (!broke && (tn = walker.nextNode())) {
          const text = tn.nodeValue || '';
          const wordRe = /[^\s\-–—/]+/g;
          let m;
          while ((m = wordRe.exec(text))) {
            if (m[0].length < 4) continue;
            range.setStart(tn, m.index);
            range.setEnd(tn, m.index + m[0].length);
            const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
            if (rects.length < 2) continue;
            const minTop = Math.min(...rects.map((r) => r.top));
            const maxTop = Math.max(...rects.map((r) => r.top));
            if (maxTop - minTop > 6) {
              out.push({
                rule: 'R19',
                element: sig(b),
                detail: `word "${m[0]}" breaks mid-word across lines inside .sd-glance-node`,
              });
              broke = true;
              break;
            }
          }
        }
        const sub = node.querySelector('span');
        const lc = b.querySelector('a.lc-link');
        if (sub && lc && isVisible(sub) && isVisible(lc)) {
          const lr = lc.getBoundingClientRect();
          const sr = sub.getBoundingClientRect();
          if (lr.bottom > sr.top + 1) {
            out.push({
              rule: 'R19',
              element: sig(lc),
              detail: `concept underline inside .sd-glance-node touches sub-label (bottom=${Math.round(lr.bottom)}px > top=${Math.round(sr.top)}px)`,
            });
          }
        }
      }
    }
  }

  // R20: on ds.css pages, no visible same-row text collisions in SVGs or .ov-axis tick rows.
  if (isDs) {
    for (const svg of document.querySelectorAll('svg')) {
      if (svg.closest('defs, clipPath, mask, pattern, symbol, marker')) continue;
      if (!isVisible(svg) || hasZeroOpacityAncestor(svg, document.body)) continue;
      const texts = Array.from(svg.querySelectorAll('text')).filter((el) => {
        if (el.closest('defs, clipPath, mask, pattern, symbol, marker')) return false;
        if (hasZeroOpacityAncestor(el, svg)) return false;
        const txt = (el.textContent || '').trim();
        if (!txt) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0.5 && r.height > 0.5;
      });
      const reported = new Set();
      for (let i = 0; i < texts.length; i++) {
        const a = texts[i];
        const ar = a.getBoundingClientRect();
        for (let j = i + 1; j < texts.length; j++) {
          const b = texts[j];
          if (a.contains(b) || b.contains(a)) continue;
          const br = b.getBoundingClientRect();
          const ovX = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
          const ovY = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
          if (ovX > 4 && ovY > Math.min(ar.height, br.height) * 0.4) {
            const pairKey = `${i}:${j}`;
            if (reported.has(pairKey)) continue;
            reported.add(pairKey);
            const ta = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
            const tb = (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
            out.push({
              rule: 'R20',
              element: sig(svg),
              detail: `overlapping SVG text "${ta}" and "${tb}" (ovX=${Math.round(ovX)}px, ovY=${Math.round(ovY)}px)`,
            });
          }
        }
      }
    }
    for (const axis of document.querySelectorAll('.ov-axis')) {
      if (!isVisible(axis)) continue;
      const ticks = Array.from(axis.querySelectorAll(':scope > span')).filter(isVisible);
      for (let i = 0; i < ticks.length; i++) {
        const a = ticks[i];
        const ar = a.getBoundingClientRect();
        for (let j = i + 1; j < ticks.length; j++) {
          const b = ticks[j];
          const br = b.getBoundingClientRect();
          const ovX = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
          const ovY = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
          if (ovX > 1 && ovY > Math.min(ar.height, br.height) * 0.4) {
            const ta = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20);
            const tb = (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20);
            out.push({
              rule: 'R20',
              element: sig(axis),
              detail: `overlapping axis ticks "${ta}" and "${tb}" (ovX=${Math.round(ovX)}px)`,
            });
          }
        }
      }
    }
  }

  // R21: on ds.css pages at desktop widths (>= 1280px), no .svgbox overflows horizontally without a swipe hint.
  if (isDs && vw >= 1280) {
    for (const box of document.querySelectorAll('main .svgbox')) {
      if (box.closest('[hidden]') || !isVisible(box)) continue;
      if (box.clientWidth > 0 && box.scrollWidth > box.clientWidth + 2) {
        const before = (getComputedStyle(box, '::before').content || '').trim();
        const hasHint = before !== '' && before !== 'none' && before !== '""' && before !== "''";
        if (!hasHint) {
          out.push({
            rule: 'R21',
            element: sig(box.querySelector('svg') || box),
            detail: `svgbox overflows at ${Math.round(vw)}px with no swipe hint: scrollWidth=${Math.round(box.scrollWidth)}px > clientWidth=${Math.round(box.clientWidth)}px`,
          });
        }
      }
    }
  }

  // R22: on ds.css pages, any SVG whose aria-label mentions "log scale" must have visible nearby text explaining it.
  if (isDs) {
    for (const svg of document.querySelectorAll('main svg')) {
      if (svg.closest('defs, clipPath, mask, pattern, symbol, [hidden]') || !isVisible(svg)) continue;
      const aria = svg.getAttribute('aria-label') || '';
      if (!/\blog\s*scale\b/i.test(aria)) continue;
      const host = svg.closest('.sd-est-split, .fig, .lab') || svg.parentElement;
      if (!host) continue;
      let txt = '';
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const p = n.parentElement;
          if (!p || p.closest('svg, script, style, [hidden]')) return NodeFilter.FILTER_REJECT;
          return isVisible(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });
      let tn;
      while ((tn = walker.nextNode())) txt += ' ' + tn.nodeValue;
      if (!/\blog(?:₁₀|10)?(?![a-z0-9])/i.test(txt)) {
        out.push({
          rule: 'R22',
          element: sig(svg),
          detail: `SVG aria-label mentions log scale ("${aria.slice(0, 48)}") without visible nearby log-scale label`,
        });
      }
    }
  }

  // R23: on ds.css pages, estimator rate outputs labelled "/s" or "/ s" must include "/s" in their displayed value.
  if (isDs) {
    for (const row of document.querySelectorAll('main .sd-est-row')) {
      if (!isVisible(row)) continue;
      const lbl = row.querySelector('.stat span');
      const val = row.querySelector('.stat b');
      if (!lbl || !val || !isVisible(lbl) || !isVisible(val)) continue;
      const lt = (lbl.textContent || '').trim();
      const vt = (val.textContent || '').trim();
      if (/\/\s*s\b/i.test(lt) && !/\/\s*s\b/i.test(vt)) {
        out.push({
          rule: 'R23',
          element: sig(val),
          detail: `rate output "${lt}" displays "${vt}" without "/s" unit`,
        });
      }
    }
  }

  // R24: on ds.css pages two SVG labels on one line must not overlap.
  if (isDs) {
    for (const svg of document.querySelectorAll('main svg')) {
      if (!isVisible(svg)) continue;
      const ts = Array.from(svg.querySelectorAll('text')).filter(isVisible).map((t) => [t, t.getBoundingClientRect()]).filter(([, r]) => r.width > 0);
      for (let i = 0; i < ts.length; i++) {
        for (let j = i + 1; j < ts.length; j++) {
          const a = ts[i][1], b = ts[j][1];
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > -3 && oy > Math.min(a.height, b.height) * 0.6) {
            out.push({ rule: 'R24', element: sig(ts[i][0]), detail: `labels "${ts[i][0].textContent.trim().slice(0, 18)}" and "${ts[j][0].textContent.trim().slice(0, 18)}" overlap` });
          }
        }
      }
    }
  }

  // R29: on ds.css pages at laptop/desktop widths (>= 1280px), header .sd-hero-cols keeps both columns balanced within 80px and never nests .case-card inside a hero column.
  if (isDs && vw >= 1280) {
    for (const cols of document.querySelectorAll('header .sd-hero-cols')) {
      if (!isVisible(cols)) continue;
      for (const cc of cols.querySelectorAll('.case-card')) {
        if (!isVisible(cc)) continue;
        out.push({
          rule: 'R29',
          element: sig(cc),
          detail: '.case-card sits inside .sd-hero-cols instead of spanning full width below it',
        });
      }
      const mainCol = cols.querySelector(':scope > .sd-hero-main');
      const sideCol = cols.querySelector(':scope > .sd-hero-side');
      if (!mainCol || !sideCol || !isVisible(mainCol) || !isVisible(sideCol)) continue;
      const mr = mainCol.getBoundingClientRect();
      const sr = sideCol.getBoundingClientRect();
      const ovY = Math.min(mr.bottom, sr.bottom) - Math.max(mr.top, sr.top);
      const ovX = Math.min(mr.right, sr.right) - Math.max(mr.left, sr.left);
      if (ovY <= 4 || ovX > 4) continue;

      const glance = sideCol.querySelector('.sd-glance');
      let sideBottom = -Infinity;
      if (glance && isVisible(glance)) {
        sideBottom = glance.getBoundingClientRect().bottom;
      } else {
        for (const ch of sideCol.children) {
          if (isVisible(ch)) {
            sideBottom = Math.max(sideBottom, ch.getBoundingClientRect().bottom);
          }
        }
      }

      let mainBottom = -Infinity;
      const range = document.createRange();
      const walker = document.createTreeWalker(mainCol, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const p = n.parentElement;
          if (!p || p.closest('svg, script, style, [hidden]')) return NodeFilter.FILTER_REJECT;
          return isVisible(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
        },
      });
      let tn;
      while ((tn = walker.nextNode())) {
        range.selectNodeContents(tn);
        for (const r of range.getClientRects()) {
          if (r.width > 0.5 && r.height > 0.5 && r.bottom > mainBottom) {
            mainBottom = r.bottom;
          }
        }
      }

      if (mainBottom !== -Infinity && sideBottom !== -Infinity) {
        const gap = Math.abs(mainBottom - sideBottom);
        if (gap > 80) {
          const shorter = mainBottom < sideBottom ? 'text' : 'diagram';
          out.push({
            rule: 'R29',
            element: sig(cols),
            detail: `unbalanced hero columns at ${Math.round(vw)}px: ${shorter} ends ${Math.round(gap)}px above the other (text=${Math.round(mainBottom)}px, diagram=${Math.round(sideBottom)}px, max=80px)`,
          });
        }
      }
    }
  }

  // R17: at 390 wide, no top bar link text clipped horizontally with no nav menu.
  if (vw === 390) {
    for (const bar of document.querySelectorAll('.site-bar')) {
      if (!isVisible(bar)) continue;
      const hasNavMenu = Array.from(
        bar.querySelectorAll('button[aria-expanded]:not(#site-menu-btn), .site-nav-toggle, [data-nav-menu]')
      ).some(isVisible);
      if (hasNavMenu) continue;
      const barRect = bar.getBoundingClientRect();
      for (const a of bar.querySelectorAll('a')) {
        if (a.closest('[hidden]') || !isVisible(a)) continue;
        let clipL = Math.max(0, barRect.left);
        let clipR = Math.min(vw, barRect.right);
        let cur = a.parentElement;
        while (cur && cur !== document.body) {
          const ov = getComputedStyle(cur).overflowX;
          if (ov === 'auto' || ov === 'scroll' || ov === 'hidden' || ov === 'clip') {
            const r = cur.getBoundingClientRect();
            clipL = Math.max(clipL, r.left);
            clipR = Math.min(clipR, r.right);
          }
          if (cur === bar) break;
          cur = cur.parentElement;
        }
        const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT, {
          acceptNode(n) {
            if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            const p = n.parentElement;
            if (!p || p.closest('svg, script, style, [hidden]')) return NodeFilter.FILTER_REJECT;
            return isVisible(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          },
        });
        const range = document.createRange();
        let node;
        let minL = Infinity;
        let maxR = -Infinity;
        let maxB = -Infinity;
        while ((node = walker.nextNode())) {
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width <= 0.5 || r.height <= 0.5) continue;
            minL = Math.min(minL, r.left);
            maxR = Math.max(maxR, r.right);
            maxB = Math.max(maxB, r.bottom);
          }
        }
        if (minL === Infinity) continue;
        if (minL < clipL - 1 || maxR > clipR + 1 || maxB > barRect.bottom + 1) {
          const txt = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
          out.push({
            rule: 'R17',
            element: sig(a),
            detail: `top bar link "${txt}" clipped at 390px: text=[${Math.round(minL)}..${Math.round(maxR)}] outside [${Math.round(clipL)}..${Math.round(clipR)}] (bottom=${Math.round(maxB)}/${Math.round(barRect.bottom)})`,
          });
        }
      }
    }
  }

  return out;
}
"""


class HTMLMetaExtractor(HTMLParser):
    """Detect meta-refresh redirects and collect inline <style> blocks."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.is_redirect = False
        self.is_ds = False
        self.styles: list[str] = []
        self._in_style = False
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag == "meta":
            amap = {k.lower(): (v or "") for k, v in attrs if k}
            if amap.get("http-equiv", "").lower() == "refresh" and re.search(
                r";\s*url\s*=", amap.get("content", ""), re.I
            ):
                self.is_redirect = True
        elif tag == "link":
            amap = {k.lower(): (v or "") for k, v in attrs if k}
            if "stylesheet" in amap.get("rel", "").lower().split() and DS_CSS_RE.search(
                amap.get("href", "")
            ):
                self.is_ds = True
        elif tag == "style":
            self._in_style = True
            self._buf = []

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag.lower() == "style":
            self._in_style = False

    def handle_data(self, data: str) -> None:
        if self._in_style:
            self._buf.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style" and self._in_style:
            self.styles.append("".join(self._buf))
            self._in_style = False
            self._buf = []


def is_skipped_path(path: Path, root: Path = ROOT) -> bool:
    parts = path.relative_to(root).parts
    return any(p in SKIP_DIRS or p.startswith(".") for p in parts)


def extract_html_meta(path: Path) -> HTMLMetaExtractor:
    parser = HTMLMetaExtractor()
    parser.feed(path.read_text(encoding="utf-8", errors="replace"))
    parser.close()
    return parser


def discover_pages(patterns: list[str], root: Path = ROOT) -> list[tuple[str, Path, list[str]]]:
    """Return (rel_posix, path, inline_styles) for every real HTML page."""
    pages: list[tuple[str, Path, list[str]]] = []
    for path in sorted(root.rglob("*.html")):
        if is_skipped_path(path, root):
            continue
        rel = path.relative_to(root).as_posix()
        if patterns and not any(fnmatch.fnmatch(rel, pat) for pat in patterns):
            continue
        meta = extract_html_meta(path)
        if meta.is_redirect:
            continue
        pages.append((rel, path, meta.styles))
    return pages


def discover_css_files(patterns: list[str], root: Path = ROOT) -> list[tuple[str, Path]]:
    """Return (rel_posix, path) for every non-skipped CSS file matching patterns."""
    files: list[tuple[str, Path]] = []
    for css_path in sorted(root.rglob("*.css")):
        if is_skipped_path(css_path, root):
            continue
        rel = css_path.relative_to(root).as_posix()
        if patterns and not any(fnmatch.fnmatch(rel, pat) for pat in patterns):
            continue
        files.append((rel, css_path))
    return files


def iter_css_rules(css: str) -> list[tuple[str, str]]:
    """Return (selector, declarations) for leaf CSS rule blocks."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    rules: list[tuple[str, str]] = []
    stack: list[tuple[str, list[str], bool]] = []
    buf: list[str] = []
    for ch in css:
        if ch == "{":
            sel = "".join(buf).strip()
            buf = []
            if stack:
                stack[-1] = (stack[-1][0], stack[-1][1], True)
            stack.append((sel, [], False))
        elif ch == "}":
            if not stack:
                buf = []
                continue
            sel, parts, has_child = stack.pop()
            body = ("".join(parts) + "".join(buf)).strip()
            buf = []
            if sel and not has_child and body and not sel.startswith("@"):
                rules.append((re.sub(r"\s+", " ", sel), body))
        else:
            buf.append(ch)
            if ch == ";" and stack and not stack[-1][2]:
                stack[-1][1].append("".join(buf))
                buf = []
    return rules


def check_css_for_rail_width(rel: str, css: str, canonical: float) -> list[dict]:
    violations: list[dict] = []
    rules = iter_css_rules(css)

    sticky_rails: set[str] = set()
    for sel, body in rules:
        if RAIL_SEL_RE.search(sel) and re.search(r"position\s*:\s*sticky\b", body, re.I):
            for part in sel.split(","):
                p = part.strip()
                if RAIL_SEL_RE.search(p):
                    sticky_rails.add(p)

    for sel, body in rules:
        if rel != "assets/site.css":
            m_var = re.search(r"--site-rail-w\s*:\s*([^;]+)", body, re.I)
            if m_var:
                val = m_var.group(1).strip()
                m_px = PX_RE.fullmatch(val)
                if not m_px or abs(float(m_px.group(1)) - canonical) > 0.5:
                    violations.append({
                        "page": rel,
                        "width": 0,
                        "rule": "R8",
                        "element": sel,
                        "detail": f"overrides --site-rail-w: {val} (expected {canonical:g}px)",
                    })

        # Direct width / flex-basis on a sticky rail selector.
        is_sticky_rail = (
            RAIL_SEL_RE.search(sel)
            and (
                re.search(r"position\s*:\s*sticky\b", body, re.I)
                or any(part.strip() in sticky_rails for part in sel.split(","))
            )
        )
        if is_sticky_rail:
            for prop in ("width", "flex-basis"):
                m = re.search(rf"(?<![-\w]){prop}\s*:\s*([^;]+)", body, re.I)
                if not m:
                    continue
                val = m.group(1).strip()
                if "--site-rail-w" in val:
                    continue
                if "clamp(" in val.lower():
                    violations.append({
                        "page": rel,
                        "width": 0,
                        "rule": "R8",
                        "element": sel,
                        "detail": f"sticky rail {prop}: {val} (expected var(--site-rail-w), {canonical:g}px)",
                    })
                    continue
                m_px = PX_RE.fullmatch(val)
                if m_px:
                    n = float(m_px.group(1))
                    if 120 <= n <= 400 and abs(n - canonical) > 0.5:
                        violations.append({
                            "page": rel,
                            "width": 0,
                            "rule": "R8",
                            "element": sel,
                            "detail": f"sticky rail {prop}: {val} (expected var(--site-rail-w), {canonical:g}px)",
                        })

        # Two-column layout grid track hard-coding a different rail width.
        if LAYOUT_SEL_RE.search(sel):
            m_grid = re.search(r"grid-template-columns\s*:\s*([^;]+)", body, re.I)
            if not m_grid:
                continue
            val = m_grid.group(1).strip()
            if "--site-rail-w" in val or "1fr" not in val:
                continue
            m_clamp = re.search(r"clamp\([^)]+\)", val, re.I)
            if m_clamp:
                violations.append({
                    "page": rel,
                    "width": 0,
                    "rule": "R8",
                    "element": sel,
                    "detail": f"grid rail track {m_clamp.group(0)} (expected var(--site-rail-w), {canonical:g}px)",
                })
                continue
            for m_px in PX_RE.finditer(val):
                n = float(m_px.group(1))
                if 120 <= n <= 400 and abs(n - canonical) > 0.5:
                    violations.append({
                        "page": rel,
                        "width": 0,
                        "rule": "R8",
                        "element": sel,
                        "detail": f"grid rail track {m_px.group(0)} (expected var(--site-rail-w), {canonical:g}px)",
                    })

    return violations


def check_rail_width(
    pages: list[tuple[str, Path, list[str]]],
    patterns: list[str],
    root: Path = ROOT,
) -> list[dict]:
    """R8: assets/site.css defines --site-rail-w and no stylesheet hard-codes another sticky rail width."""
    site_css_path = root / "assets" / "site.css"
    if not site_css_path.is_file():
        return [{
            "page": "assets/site.css",
            "width": 0,
            "rule": "R8",
            "element": ":root",
            "detail": "assets/site.css is missing",
        }]

    site_css = site_css_path.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"--site-rail-w\s*:\s*(\d+(?:\.\d+)?)px\b", site_css)
    if not m:
        return [{
            "page": "assets/site.css",
            "width": 0,
            "rule": "R8",
            "element": ":root",
            "detail": "assets/site.css does not define --site-rail-w in px",
        }]
    canonical = float(m.group(1))

    violations: list[dict] = []
    for rel, css_path in discover_css_files(patterns, root):
        css = css_path.read_text(encoding="utf-8", errors="replace")
        violations.extend(check_css_for_rail_width(rel, css, canonical))

    for rel, _path, styles in pages:
        if styles:
            violations.extend(check_css_for_rail_width(rel, "\n".join(styles), canonical))

    return violations


def resolve_local_file(root: Path, url_path: str) -> Path | None:
    """Map a fake-origin URL path safely to a file under root."""
    unquoted = unquote(url_path)
    if "\x00" in unquoted:
        return None
    rel = unquoted.lstrip("/")
    root_resolved = root.resolve()
    try:
        candidate = (root_resolved / rel).resolve()
    except (OSError, ValueError):
        return None
    if not candidate.is_relative_to(root_resolved):
        return None
    if candidate.is_dir():
        index_file = candidate / "index.html"
        return index_file if index_file.is_file() else None
    return candidate if candidate.is_file() else None


def guess_content_type(path: Path) -> str:
    ctype = MIME_TYPES.get(path.suffix.lower())
    if ctype:
        return ctype
    guessed, _enc = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def read_cached_file(path: Path, cache: dict[Path, bytes]) -> bytes:
    cached = cache.get(path)
    if cached is not None:
        return cached
    data = path.read_bytes()
    if len(data) <= MAX_CACHE_BYTES:
        cache[path] = data
    return data


async def open_all_details(page) -> None:
    await page.evaluate(
        """() => {
          for (let i = 0; i < 5; i++) {
            const closed = document.querySelectorAll('details:not([open])');
            if (!closed.length) break;
            for (const d of closed) d.open = true;
          }
        }"""
    )


async def wait_stable_layout(
    page,
    has_clock: bool,
    required_stable: int = 3,
    max_frames: int = 10,
) -> None:
    """Step frames deterministically until layout and SVG text rects stop changing."""
    prev: str | None = None
    stable = 0
    for _ in range(max_frames):
        if has_clock:
            await page.clock.run_for(16)
        else:
            await page.evaluate(
                "() => new Promise(r => requestAnimationFrame(() => r()))"
            )
        snap = await page.evaluate(SNAPSHOT_RECTS_JS)
        if snap == prev:
            stable += 1
            if stable >= required_stable:
                return
        else:
            prev = snap
            stable = 0


async def check_one_viewport(
    browser,
    sem: asyncio.Semaphore,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
    rel_path: str,
    width: int,
) -> list[dict]:
    url = f"{FAKE_ORIGIN}/{quote(rel_path, safe='/')}"
    is_blog = rel_path.startswith("blog/")
    findings: list[dict] = []
    seen_r2: set[tuple[str, int, str, str]] = set()
    external_urls: set[str] = set()
    closing = [False]

    async with sem:
        context = await browser.new_context(
            viewport={"width": width, "height": 900},
            reduced_motion="reduce",
            color_scheme="light",
            device_scale_factor=1,
        )
        page = await context.new_page()
        try:
            async def handle_route(route) -> None:
                if closing[0]:
                    return
                req_url = route.request.url
                parsed = urlsplit(req_url)
                if parsed.scheme in ("data", "blob", "about"):
                    await route.continue_()
                    return
                if parsed.scheme in ("http", "https") and parsed.netloc != FAKE_HOST:
                    external_urls.add(req_url)
                    await route.abort()
                    return
                if parsed.scheme in ("http", "https") and parsed.netloc == FAKE_HOST:
                    file_path = resolve_local_file(root_resolved, parsed.path)
                    if file_path is None:
                        await route.fulfill(
                            status=404,
                            content_type="text/plain; charset=utf-8",
                            body=b"Not Found",
                        )
                        return
                    try:
                        body = read_cached_file(file_path, file_cache)
                    except OSError:
                        await route.fulfill(
                            status=404,
                            content_type="text/plain; charset=utf-8",
                            body=b"Not Found",
                        )
                        return
                    if route.request.method == "HEAD":
                        body = b""
                    await route.fulfill(
                        status=200,
                        content_type=guess_content_type(file_path),
                        body=body,
                    )
                    return
                await route.continue_()

            def on_request_failed(req) -> None:
                parsed = urlsplit(req.url)
                if parsed.scheme in ("http", "https") and parsed.netloc != FAKE_HOST:
                    external_urls.add(req.url)

            def on_pageerror(err) -> None:
                msg = str(err)
                head = msg.splitlines()[0][:120] if msg else "pageerror"
                el = f"pageerror: {head}"
                key = (rel_path, width, "R2", el)
                if key not in seen_r2:
                    seen_r2.add(key)
                    findings.append({
                        "page": rel_path,
                        "width": width,
                        "rule": "R2",
                        "element": el,
                        "detail": msg[:200],
                    })

            def on_console(msg) -> None:
                if msg.type != "error":
                    return
                loc_url = (msg.location or {}).get("url", "")
                if loc_url:
                    parsed = urlsplit(loc_url)
                    if parsed.scheme in ("http", "https") and parsed.netloc != FAKE_HOST:
                        return
                    if loc_url in external_urls:
                        return
                text = msg.text or ""
                if "Failed to load resource" in text and any(u in text for u in external_urls):
                    return
                if "ERR_FAILED" in text and external_urls and not loc_url:
                    return
                el = loc_url or "console"
                key = (rel_path, width, "R2", el)
                if key not in seen_r2:
                    seen_r2.add(key)
                    findings.append({
                        "page": rel_path,
                        "width": width,
                        "rule": "R2",
                        "element": el,
                        "detail": text[:200],
                    })

            await context.route("**/*", handle_route)
            page.on("requestfailed", on_request_failed)
            page.on("pageerror", on_pageerror)
            page.on("console", on_console)

            has_clock = hasattr(page, "clock")
            if has_clock:
                await page.clock.install(time=FIXED_TIME)
                await page.clock.pause_at(FIXED_TIME + timedelta(minutes=1))

            await page.goto(url, wait_until="load", timeout=30000)
            await page.add_style_tag(content=FREEZE_CSS)
            await page.evaluate(FINISH_ANIMATIONS_JS)
            try:
                await asyncio.wait_for(
                    page.evaluate("() => document.fonts ? document.fonts.ready.then(() => null) : null"),
                    timeout=5.0,
                )
            except (asyncio.TimeoutError, Exception):
                pass
            await open_all_details(page)
            await page.evaluate(FINISH_ANIMATIONS_JS)
            await wait_stable_layout(page, has_clock)
            await page.evaluate(FINISH_ANIMATIONS_JS)

            issues = await page.evaluate(CHECK_JS, {"isBlog": is_blog})
            for item in issues:
                findings.append({
                    "page": rel_path,
                    "width": width,
                    "rule": item["rule"],
                    "element": item["element"],
                    "detail": item["detail"],
                })

            # R27 (2D check): on home page at desktop/tablet widths where map is visible, toggle to 2D and measure rendered positions & canvas stretch.
            if width >= 768:
                has_2d_btn = await page.evaluate(
                    """() => {
                      const vp = document.getElementById('kmap-viewport');
                      const b2 = document.getElementById('kmap-mode-2d');
                      if (!vp || !b2) return false;
                      const r = vp.getBoundingClientRect();
                      return r.width > 0 && r.height > 0;
                    }"""
                )
                if has_2d_btn:
                    await page.click("#kmap-mode-2d")
                    await wait_stable_layout(page, has_clock, required_stable=2, max_frames=8)
                    m2 = await page.evaluate(
                        """() => {
                          const vp = document.getElementById('kmap-viewport');
                          const ds = vp ? vp.dataset : {};
                          const vr = vp ? vp.getBoundingClientRect() : { width: 0, height: 0 };
                          const cv = vp ? vp.querySelector('canvas') : null;
                          const cr = cv ? cv.getBoundingClientRect() : { width: 0, height: 0 };
                          return {
                            metrics: window.__kmapMetrics || null,
                            vpW: vr.width,
                            vpH: vr.height,
                            canvasBufW: cv ? cv.width : 0,
                            canvasBufH: cv ? cv.height : 0,
                            canvasCssW: cr.width,
                            canvasCssH: cr.height,
                            dataset: {
                              mode: ds.kmapMode || null,
                              fillW: ds.kmapFillW || null,
                              fillH: ds.kmapFillH || null,
                              clipped: ds.kmapClipped || null,
                              fitRatio3: ds.kmapFitRatio3 || null,
                              scaleRatio2: ds.kmapScaleRatio2 || null,
                              aspectRatio: ds.kmapAspectRatio || null,
                            },
                          };
                        }"""
                    )
                    if m2:
                        mm = m2.get("metrics") or {}
                        ds = m2.get("dataset") or {}

                        def _fnum(val):
                            if val is None or val == "":
                                return None
                            try:
                                v = float(val)
                                return v if math.isfinite(v) else None
                            except (TypeError, ValueError):
                                return None

                        mw = _fnum(mm.get("width")) or _fnum(m2.get("vpW")) or 0.0
                        mh = _fnum(mm.get("height")) or _fnum(m2.get("vpH")) or 0.0
                        cbw = _fnum(m2.get("canvasBufW")) or 0.0
                        cbh = _fnum(m2.get("canvasBufH")) or 0.0
                        ccw = _fnum(m2.get("canvasCssW")) or 0.0
                        cch = _fnum(m2.get("canvasCssH")) or 0.0
                        if cbw > 0 and cbh > 0 and ccw > 0 and cch > 0:
                            box_a = ccw / cch
                            buf_a = cbw / cbh
                            cv_stretch = max(box_a / buf_a, buf_a / box_a)
                            if cv_stretch > 1.25:
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R27",
                                    "element": "div#kmap-viewport",
                                    "detail": f"knowledge map (2d) canvas stretched: box/buffer aspect={cv_stretch:.3f} (>1.25)",
                                })

                        raw_pts = mm.get("points") if isinstance(mm.get("points"), list) else []
                        valid_pts = []
                        for p in raw_pts:
                            if not isinstance(p, dict):
                                continue
                            sx = _fnum(p.get("sx"))
                            sy = _fnum(p.get("sy"))
                            ux = _fnum(p.get("ux"))
                            uy = _fnum(p.get("uy"))
                            sr = _fnum(p.get("sr"))
                            if sx is not None and sy is not None and ux is not None and uy is not None:
                                valid_pts.append((sx, sy, sr or 0.0, ux, uy))

                        pts_bounds = None
                        if len(valid_pts) < 4:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (2d) missing rendered node positions ({len(valid_pts)} valid points; need >=4)",
                            })
                        else:
                            n = len(valid_pts)
                            mux = sum(p[3] for p in valid_pts) / n
                            muy = sum(p[4] for p in valid_pts) / n
                            msx = sum(p[0] for p in valid_pts) / n
                            msy = sum(p[1] for p in valid_pts) / n
                            vux = sum((p[3] - mux) ** 2 for p in valid_pts)
                            vuy = sum((p[4] - muy) ** 2 for p in valid_pts)
                            cvx = sum((p[3] - mux) * (p[0] - msx) for p in valid_pts)
                            cvy = sum((p[4] - muy) * (p[1] - msy) for p in valid_pts)
                            pts_bounds = {
                                "minX": min(p[0] - p[2] for p in valid_pts),
                                "maxX": max(p[0] + p[2] for p in valid_pts),
                                "minY": min(p[1] - p[2] for p in valid_pts),
                                "maxY": max(p[1] + p[2] for p in valid_pts),
                            }
                            if vux < 1e-6 or vuy < 1e-6:
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R27",
                                    "element": "div#kmap-viewport",
                                    "detail": f"knowledge map (2d) unscaled node spread is degenerate (varUx={vux:.2e}, varUy={vuy:.2e})",
                                })
                            else:
                                esx = abs(cvx / vux)
                                esy = abs(cvy / vuy)
                                min_s = min(esx, esy)
                                dr = (max(esx, esy) / min_s) if min_s > 1e-6 else math.inf
                                if not math.isfinite(dr) or dr > 1.25:
                                    dr_s = f"{dr:.3f}" if math.isfinite(dr) else "Inf"
                                    findings.append({
                                        "page": rel_path,
                                        "width": width,
                                        "rule": "R27",
                                        "element": "div#kmap-viewport",
                                        "detail": f"knowledge map (2d) drawn stretched: scaleX/scaleY={dr_s} (>1.25, effScaleX={esx:.1f}, effScaleY={esy:.1f})",
                                    })

                        c_nodes = int(mm.get("clippedNodes") or 0)
                        c_pills = int(mm.get("clippedPills") or 0)
                        c_attr = _fnum(ds.get("clipped"))
                        nb = pts_bounds or mm.get("nodeBounds") or None
                        b_clip = bool(
                            nb and mw > 0 and mh > 0 and (
                                nb.get("minX", 0) < -1
                                or nb.get("maxX", 0) > mw + 1
                                or nb.get("minY", 0) < -1
                                or nb.get("maxY", 0) > mh + 1
                            )
                        )
                        if c_nodes > 0 or c_pills > 0 or (c_attr is not None and c_attr > 0) or b_clip:
                            b_info = f", nodeBounds={nb} vs {int(mw)}x{int(mh)}" if b_clip else ""
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (2d) clips content: clippedNodes={c_nodes}, clippedPills={c_pills}{b_info}",
                            })
                        rep_fw = _fnum(mm.get("fillW") if "fillW" in mm else ds.get("fillW"))
                        bnd_fw = max(0.0, (nb["maxX"] - nb["minX"]) / mw) if (nb and mw > 0) else None
                        eff_fw = min(rep_fw, bnd_fw) if (rep_fw is not None and bnd_fw is not None) else (bnd_fw if bnd_fw is not None else rep_fw)
                        uh = _fnum(mm.get("usableH")) or mh
                        rep_fh = _fnum(mm.get("fillH") if "fillH" in mm else ds.get("fillH"))
                        bnd_fh = max(0.0, (pts_bounds["maxY"] - pts_bounds["minY"]) / uh) if (pts_bounds and uh > 0) else None
                        eff_fh = min(rep_fh, bnd_fh) if (rep_fh is not None and bnd_fh is not None) else (bnd_fh if bnd_fh is not None else rep_fh)
                        if (eff_fw is not None and eff_fw < 0.50) or (eff_fh is not None and eff_fh < 0.45):
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (2d) under-fills panel: fillW={round((eff_fw or 0) * 100)}%, fillH={round((eff_fh or 0) * 100)}%",
                            })
                        fr3 = _fnum(ds.get("fitRatio3") if ds.get("fitRatio3") is not None else mm.get("fitRatio3"))
                        sr2 = _fnum(ds.get("scaleRatio2") if ds.get("scaleRatio2") is not None else mm.get("scaleRatio2"))
                        ar = _fnum(ds.get("aspectRatio") if ds.get("aspectRatio") is not None else sr2)
                        if fr3 is not None and fr3 > 1.25:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (3d) stretched: fitX/fitY ratio={fr3:.3f} (>1.25)",
                            })
                        if sr2 is not None and sr2 > 1.25:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (2d) stretched: scale2X/scale2Y ratio={sr2:.3f} (>1.25)",
                            })
                        if ar is not None and ar > 1.25 and fr3 is None and sr2 is None:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R27",
                                "element": "div#kmap-viewport",
                                "detail": f"knowledge map (2d) stretched: aspect ratio={ar:.3f} (>1.25)",
                            })
                    await page.click("#kmap-mode-3d")
                    await wait_stable_layout(page, has_clock, required_stable=2, max_frames=6)

            # Its own width gate: the floating menu exists at every desktop width, not only
            # at the widths the map check above uses.
            if width >= 961:
                # R28: no top-bar rail toggle; every page with a visible left rail has a floating panel
                # collapse button, a non-overlapping left-edge floating reopen button when collapsed,
                # widening content, persisted state, and working reopen.
                has_topbar_toggle = await page.evaluate(
                    "() => !!document.querySelector('.site-bar .site-rail-toggle')"
                )
                if has_topbar_toggle:
                    findings.append({
                        "page": rel_path,
                        "width": width,
                        "rule": "R28",
                        "element": "button.site-rail-toggle",
                        "detail": f"top-bar rail toggle must not exist at {width}px (use in-panel collapse button and floating edge button)",
                    })

                rail_info = await page.evaluate(
                    """() => {
                      const selectors = [
                        '#home-sidebar',
                        '.cx-layout > .cx-rail',
                        '.lesson-layout > .rail',
                        '.shell > .rail',
                        '.vmc-layout > aside.vmc-filters-panel',
                        '.layout > .rail',
                        '.wrap > nav.rail',
                      ];
                      let rail = null;
                      for (const sel of selectors) {
                        const el = document.querySelector(sel);
                        if (!el) continue;
                        const cs = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 120 || r.height < 80) continue;
                        rail = el;
                        break;
                      }
                      if (!rail) {
                        const vw = window.innerWidth;
                        for (const el of document.querySelectorAll('aside, nav, [class*="rail" i], [id*="rail" i], [class*="sidebar" i], [id*="sidebar" i]')) {
                          if (el.closest('.site-bar, .site-footer, .site-gl-pop, .blog-chart-modal, .blog-toc, [hidden]')) continue;
                          if (el.classList.contains('blog-toc')) continue;
                          const cs = getComputedStyle(el);
                          const r = el.getBoundingClientRect();
                          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                          if (r.left >= vw * 0.25 || r.width < 120 || r.width > 380 || r.height < 80) continue;
                          const parent = el.parentElement;
                          if (!parent) continue;
                          const hasRightSib = Array.from(parent.children).some((sib) => {
                            if (sib === el) return false;
                            const scs = getComputedStyle(sib);
                            if (scs.display === 'none' || scs.visibility === 'hidden') return false;
                            const sr = sib.getBoundingClientRect();
                            return sr.width >= 400 && sr.left >= r.right - 8;
                          });
                          if (!hasRightSib) continue;
                          rail = el;
                          break;
                        }
                      }
                      if (!rail) return null;
                      const main = document.querySelector('.cx-grid')
                        || document.querySelector('.home-main-wrap')
                        || document.querySelector('.shell > .book')
                        || document.querySelector('.vmc-layout > :not(.vmc-filters-panel):not(.vmc-filters-backdrop)')
                        || (rail.nextElementSibling && rail.nextElementSibling.getBoundingClientRect().width > 0 ? rail.nextElementSibling : null)
                        || (rail.parentElement && Array.from(rail.parentElement.children).find((ch) => ch !== rail && ch.getBoundingClientRect().width > 0))
                        || document.querySelector('main');
                      const mainW = main ? Math.round(main.getBoundingClientRect().width) : 0;
                      const railId = rail.id || '';
                      const toggle = rail.querySelector('.site-rail-collapse-btn')
                        || (railId ? rail.querySelector(`button[aria-controls="${railId}"]`) : null);
                      if (!toggle) {
                        return { ok: false, reason: 'missing', railId, railSig: rail.id ? `#${rail.id}` : rail.className || rail.tagName.toLowerCase(), mainW };
                      }
                      const tr = toggle.getBoundingClientRect();
                      const tcs = getComputedStyle(toggle);
                      const visible = tcs.display !== 'none' && tcs.visibility !== 'hidden' && tr.width > 0 && tr.height > 0;
                      if (!visible) {
                        return { ok: false, reason: 'hidden', railId, railSig: rail.id ? `#${rail.id}` : rail.tagName.toLowerCase(), mainW };
                      }
                      return {
                        ok: true,
                        railId: rail.id,
                        railSig: rail.id ? `#${rail.id}` : rail.tagName.toLowerCase(),
                        ariaExpanded: toggle.getAttribute('aria-expanded'),
                        mainW,
                      };
                    }"""
                )
                if rail_info is not None:
                    if not rail_info["ok"]:
                        findings.append({
                            "page": rel_path,
                            "width": width,
                            "rule": "R28",
                            "element": str(rail_info["railSig"]),
                            "detail": f"left rail has {rail_info['reason']} in-panel collapse button at {width}px",
                        })
                    elif rail_info.get("ariaExpanded") != "true":
                        findings.append({
                            "page": rel_path,
                            "width": width,
                            "rule": "R28",
                            "element": "button.site-rail-collapse-btn",
                            "detail": f"expected aria-expanded='true' before collapse, got {rail_info.get('ariaExpanded')!r}",
                        })
                    else:
                        rail_id = rail_info.get("railId") or ""
                        btn_sel = ".site-rail-collapse-btn"
                        if not await page.locator(btn_sel).count() and rail_id:
                            btn_sel = f"#{rail_id} button[aria-controls=\"{rail_id}\"]"
                        btn_loc = page.locator(btn_sel).first
                        await btn_loc.focus()
                        await page.keyboard.press("Enter")
                        await wait_stable_layout(page, has_clock, required_stable=2, max_frames=8)
                        # The reopen button must be on screen where the reader collapsed the
                        # menu, and again at the top of the page when the rail starts high up.
                        for spot in ("after-click", "page-top"):
                            if spot == "page-top":
                                await page.evaluate("() => window.scrollTo(0, 0)")
                            await page.evaluate("() => window.dispatchEvent(new Event('scroll'))")
                            if has_clock:
                                await page.clock.run_for(64)
                            lost = await page.evaluate(
                                """(spot) => {
                                  const l = document.querySelector('[data-site-rail-layout]');
                                  if (spot === 'page-top' && l && l.getBoundingClientRect().top > window.innerHeight / 2) return false;
                                  const f = document.querySelector('.site-rail-fab');
                                  if (!f) return false;
                                  const r = f.getBoundingClientRect();
                                  return getComputedStyle(f).display === 'none' || r.width < 1 || r.top < 0 || r.bottom > window.innerHeight;
                                }""",
                                spot,
                            )
                            if lost:
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": f"no floating reopen button on screen ({spot}) at {width}px",
                                })
                        # Under a full-height stage the rail starts below the first screen,
                        # so scroll there before asserting the button.
                        await page.evaluate(
                            "() => { const l = document.querySelector('[data-site-rail-layout]');"
                            " if (l && l.getBoundingClientRect().top > 40) l.scrollIntoView();"
                            " window.dispatchEvent(new Event('scroll')); }"
                        )
                        if has_clock:
                            await page.clock.run_for(64)
                        await wait_stable_layout(page, has_clock, required_stable=2, max_frames=8)
                        after = await page.evaluate(
                            r"""({ railId, btnSel }) => {
                              const rail = railId ? document.getElementById(railId) : document.querySelector('[data-site-rail-target="true"]');
                              const collapseBtn = document.querySelector(btnSel)
                                || (rail ? (rail.querySelector('.site-rail-collapse-btn') || (railId ? rail.querySelector(`button[aria-controls="${railId}"]`) : null)) : null);
                              const collapseAriaExpanded = collapseBtn ? collapseBtn.getAttribute('aria-expanded') : null;
                              const panelTitleEl = rail ? rail.querySelector('.site-rail-panel-title, #sb-topics-toggle span') : null;
                              const panelTitle = panelTitleEl ? (panelTitleEl.textContent || '').trim() : '';
                              const main = document.querySelector('.cx-grid')
                                || document.querySelector('.home-main-wrap')
                                || document.querySelector('.shell > .book')
                                || document.querySelector('.vmc-layout > :not(.vmc-filters-panel):not(.vmc-filters-backdrop)')
                                || (rail && rail.nextElementSibling && rail.nextElementSibling.getBoundingClientRect().width > 0 ? rail.nextElementSibling : null)
                                || (rail && rail.parentElement && Array.from(rail.parentElement.children).find((ch) => ch !== rail && ch.getBoundingClientRect().width > 0))
                                || document.querySelector('main');
                              const railW = rail ? Math.round(rail.getBoundingClientRect().width) : 0;
                              const railHidden = !rail || getComputedStyle(rail).display === 'none' || railW <= 1;
                              const mainW = main ? Math.round(main.getBoundingClientRect().width) : 0;
                              let saved = null;
                              try { saved = localStorage.getItem('learn-rail-collapsed'); } catch (_) {}

                              let fab = document.querySelector('.site-rail-fab');
                              if (!fab && railId) {
                                const cands = Array.from(document.querySelectorAll(`button[aria-controls="${railId}"]`));
                                fab = cands.find((b) => !b.closest('.site-bar') && (!rail || !rail.contains(b))) || null;
                              }
                              const fabVisible = !!fab && (() => {
                                const fcs = getComputedStyle(fab);
                                const fr = fab.getBoundingClientRect();
                                return fcs.display !== 'none' && fcs.visibility !== 'hidden' && parseFloat(fcs.opacity) > 0 && fr.width > 0 && fr.height > 0;
                              })();
                              const fabInTopBar = !!fab && !!fab.closest('.site-bar');
                              const fabLabel = fab ? ((fab.getAttribute('aria-label') || fab.getAttribute('title') || fab.textContent || '').trim()) : '';
                              const fabPrecedesMain = !!(fab && main && (fab.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING));

                              let headerMisalign = null;
                              if (main) {
                                const hdr = document.querySelector('header.cx-head, header.masthead, nav.vmc-nav .site-container > div, header.page-hero, header.top > .top-inner');
                                if (hdr) {
                                  const hr = hdr.getBoundingClientRect();
                                  const mr = main.getBoundingClientRect();
                                  if (hr.width > 0 && mr.width > 0) {
                                    const hcs = getComputedStyle(hdr);
                                    const mcs = getComputedStyle(main);
                                    const hLeft = hr.left + (hdr.matches('header.top > .top-inner') ? (parseFloat(hcs.paddingLeft) || 0) : 0);
                                    const mLeft = mr.left + (main.matches('main') && !main.classList.contains('book') ? (parseFloat(mcs.paddingLeft) || 0) : 0);
                                    if (Math.abs(hLeft - mLeft) > 4) {
                                      headerMisalign = `header left=${Math.round(hLeft)}px vs content left=${Math.round(mLeft)}px`;
                                    }
                                  }
                                }
                              }

                              const vh = document.documentElement.clientHeight || window.innerHeight || 900;
                              const maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
                              const origY = window.scrollY;
                              const step = Math.max(Math.floor(vh / 2), Math.ceil(maxScroll / 30) || 1);
                              const scrollPositions = [];
                              for (let y = 0; y < maxScroll; y += step) scrollPositions.push(y);
                              scrollPositions.push(maxScroll);

                              return {
                                fabExists: !!fab,
                                fabVisible,
                                fabInTopBar,
                                fabAriaExpanded: fab ? fab.getAttribute('aria-expanded') : null,
                                fabLabel,
                                fabPrecedesMain,
                                panelTitle,
                                collapseAriaExpanded,
                                fabSel: fab && fab.classList.contains('site-rail-fab') ? '.site-rail-fab' : (railId ? `button[aria-controls="${railId}"]` : '.site-rail-fab'),
                                railHidden,
                                railW,
                                mainW,
                                saved,
                                headerMisalign,
                                origY,
                                scrollPositions,
                              };
                            }""",
                            {"railId": rail_id, "btnSel": btn_sel},
                        )

                        # Scan floating button overlap against canvas, SVG, controls, and text
                        # at every half viewport down the entire page (clock-safe Python loop).
                        overlaps: list[str] = []
                        if after["fabExists"]:
                            seen_overlaps: set[str] = set()
                            for sy in after["scrollPositions"]:
                                await page.evaluate("(y) => window.scrollTo(0, y)", sy)
                                # The paused clock can hold back the native scroll event the button follows.
                                await page.evaluate("() => window.dispatchEvent(new Event('scroll'))")
                                if has_clock:
                                    await page.clock.run_for(64)
                                if has_clock:
                                    await page.clock.run_for(16)
                                else:
                                    await page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
                                hits = await page.evaluate(
                                    r"""({ railId }) => {
                                      const rail = railId ? document.getElementById(railId) : document.querySelector('[data-site-rail-target="true"]');
                                      let fab = document.querySelector('.site-rail-fab');
                                      if (!fab && railId) {
                                        const cands = Array.from(document.querySelectorAll(`button[aria-controls="${railId}"]`));
                                        fab = cands.find((b) => !b.closest('.site-bar') && (!rail || !rail.contains(b))) || null;
                                      }
                                      if (!fab) return [];
                                      const fcs = getComputedStyle(fab);
                                      const fr = fab.getBoundingClientRect();
                                      if (fcs.display === 'none' || fcs.visibility === 'hidden' || parseFloat(fcs.opacity) === 0 || fr.width <= 0.5 || fr.height <= 0.5) return [];
                                      const vw = document.documentElement.clientWidth || window.innerWidth;
                                      const vh = document.documentElement.clientHeight || window.innerHeight;
                                      const found = [];

                                      function isVisibleEl(el) {
                                        if (!el || el.nodeType !== 1) return false;
                                        const cs = getComputedStyle(el);
                                        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
                                        const r = el.getBoundingClientRect();
                                        return r.width > 0.5 && r.height > 0.5;
                                      }

                                      function clippedRect(el, rect) {
                                        let l = Math.max(0, rect.left);
                                        let t = Math.max(0, rect.top);
                                        let r = Math.min(vw, rect.right);
                                        let b = Math.min(vh, rect.bottom);
                                        let cur = el.parentElement;
                                        while (cur && cur !== document.documentElement) {
                                          const pcs = getComputedStyle(cur);
                                          if (pcs.overflowX === 'hidden' || pcs.overflowX === 'clip' || pcs.overflowX === 'auto' || pcs.overflowX === 'scroll') {
                                            const cr = cur.getBoundingClientRect();
                                            l = Math.max(l, cr.left);
                                            r = Math.min(r, cr.right);
                                          }
                                          if (pcs.overflowY === 'hidden' || pcs.overflowY === 'clip' || pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') {
                                            const cr = cur.getBoundingClientRect();
                                            t = Math.max(t, cr.top);
                                            b = Math.min(b, cr.bottom);
                                          }
                                          cur = cur.parentElement;
                                        }
                                        if (r <= l + 0.5 || b <= t + 0.5) return null;
                                        return { left: l, top: t, right: r, bottom: b };
                                      }

                                      function hitsFab(rect) {
                                        const ovX = Math.min(fr.right, rect.right) - Math.max(fr.left, rect.left);
                                        const ovY = Math.min(fr.bottom, rect.bottom) - Math.max(fr.top, rect.top);
                                        return ovX > 1 && ovY > 1;
                                      }

                                      function descEl(el) {
                                        const tag = el.tagName.toLowerCase();
                                        if (el.id) return `${tag}#${el.id}`;
                                        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
                                        return txt ? `${tag} "${txt}"` : tag;
                                      }

                                      for (const fig of document.querySelectorAll('canvas, svg')) {
                                        if (fig === fab || fab.contains(fig) || (rail && rail.contains(fig))) continue;
                                        if (fig.closest('.site-bar, .site-gl-pop, .blog-chart-modal, defs, clipPath, mask, pattern, symbol, [hidden]')) continue;
                                        if (!isVisibleEl(fig)) continue;
                                        const cr = clippedRect(fig, fig.getBoundingClientRect());
                                        if (!cr || !hitsFab(cr)) continue;
                                        found.push(`fig:${descEl(fig)}`);
                                        if (found.length >= 3) return found;
                                      }

                                      for (const ctrl of document.querySelectorAll('a, button, input:not([type="hidden"]), select, textarea, summary, [role="button"]')) {
                                        if (ctrl === fab || fab.contains(ctrl) || (rail && rail.contains(ctrl))) continue;
                                        if (ctrl.closest('.site-bar, .site-gl-pop, .blog-chart-modal, [hidden]')) continue;
                                        if (!isVisibleEl(ctrl)) continue;
                                        const cr = clippedRect(ctrl, ctrl.getBoundingClientRect());
                                        if (!cr || !hitsFab(cr)) continue;
                                        found.push(`ctrl:${descEl(ctrl)}`);
                                        if (found.length >= 3) return found;
                                      }

                                      const range = document.createRange();
                                      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
                                        acceptNode(n) {
                                          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                                          const p = n.parentElement;
                                          if (!p || p === fab || fab.contains(p) || (rail && rail.contains(p))) return NodeFilter.FILTER_REJECT;
                                          if (p.closest('.site-bar, .site-gl-pop, .blog-chart-modal, script, style, noscript, svg, [hidden]')) return NodeFilter.FILTER_REJECT;
                                          return isVisibleEl(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                                        },
                                      });
                                      let tn;
                                      while ((tn = walker.nextNode())) {
                                        range.selectNodeContents(tn);
                                        for (const r of range.getClientRects()) {
                                          if (r.width <= 0.5 || r.height <= 0.5) continue;
                                          const cr = clippedRect(tn.parentElement, r);
                                          if (!cr || !hitsFab(cr)) continue;
                                          found.push(`text:${descEl(tn.parentElement)}`);
                                          break;
                                        }
                                        if (found.length >= 3) return found;
                                      }
                                      return found;
                                    }""",
                                    {"railId": rail_id},
                                )
                                for h in hits:
                                    if h not in seen_overlaps:
                                        seen_overlaps.add(h)
                                        overlaps.append(h)
                                if len(overlaps) >= 3:
                                    break
                            await page.evaluate("(y) => window.scrollTo(0, y)", after["origY"])
                            if has_clock:
                                await page.clock.run_for(16)
                            else:
                                await page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
                        after["overlaps"] = overlaps
                        if not after["railHidden"]:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": btn_sel,
                                "detail": f"collapse did not hide rail (railHidden={after['railHidden']}, railW={after['railW']}px)",
                            })
                        elif after["mainW"] <= rail_info["mainW"] + 80:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": btn_sel,
                                "detail": f"content did not widen after collapse (before={rail_info['mainW']}px, after={after['mainW']}px)",
                            })
                        if after["collapseAriaExpanded"] != "false":
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": btn_sel,
                                "detail": f"expected aria-expanded='false' on collapse button after collapse, got {after['collapseAriaExpanded']!r}",
                            })
                        if not after["fabExists"] or not after["fabVisible"] or after["fabInTopBar"]:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": ".site-rail-fab",
                                "detail": f"collapsed rail lacks visible floating toggle button outside top bar (exists={after['fabExists']}, visible={after['fabVisible']}, inTopBar={after['fabInTopBar']})",
                            })
                        else:
                            if after["fabAriaExpanded"] != "false":
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": f"expected aria-expanded='false' on floating toggle button while collapsed, got {after['fabAriaExpanded']!r}",
                                })
                            if not after["fabPrecedesMain"]:
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": "floating toggle button must precede main content in DOM order",
                                })
                            if after["panelTitle"] and after["panelTitle"].lower() not in after["fabLabel"].lower():
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": f"floating button label {after['fabLabel']!r} does not match panel title {after['panelTitle']!r}",
                                })
                        if after["headerMisalign"]:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": ".site-rail-fab",
                                "detail": f"collapsed header misaligned with content: {after['headerMisalign']}",
                            })
                        if after["overlaps"]:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": ".site-rail-fab",
                                "detail": f"floating toggle button overlaps page text, controls, canvas, or SVG: {', '.join(after['overlaps'])}",
                            })
                        if after.get("saved") != "1":
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": "R28",
                                "element": btn_sel,
                                "detail": f"collapse state not persisted in localStorage (got {after.get('saved')!r})",
                            })
                        # Re-run layout checks while sidebar is collapsed!
                        collapsed_issues = await page.evaluate(CHECK_JS, {"isBlog": is_blog})
                        for item in collapsed_issues:
                            findings.append({
                                "page": rel_path,
                                "width": width,
                                "rule": item["rule"],
                                "element": item["element"],
                                "detail": f"[collapsed] {item['detail']}",
                            })
                        # Reopen via floating button and verify the panel returns.
                        if after["fabExists"] and after["fabVisible"]:
                            fab_loc = page.locator(after["fabSel"]).first
                            await fab_loc.focus()
                            await page.keyboard.press("Enter")
                            await wait_stable_layout(page, has_clock, required_stable=2, max_frames=8)
                            reopened = await page.evaluate(
                                """({ railId, btnSel }) => {
                                  const rail = railId ? document.getElementById(railId) : document.querySelector('[data-site-rail-target="true"]');
                                  const railW = rail ? Math.round(rail.getBoundingClientRect().width) : 0;
                                  const railVisible = !!rail && getComputedStyle(rail).display !== 'none' && railW > 1;
                                  const btn = document.querySelector(btnSel);
                                  const ariaExpanded = btn ? btn.getAttribute('aria-expanded') : null;
                                  const fab = document.querySelector('.site-rail-fab');
                                  const fabHidden = !fab || getComputedStyle(fab).display === 'none' || fab.getBoundingClientRect().width <= 0.5;
                                  let saved = null;
                                  try { saved = localStorage.getItem('learn-rail-collapsed'); } catch (_) {}
                                  return { railVisible, railW, ariaExpanded, fabHidden, saved };
                                }""",
                                {"railId": rail_id, "btnSel": btn_sel},
                            )
                            if not reopened["railVisible"] or reopened["ariaExpanded"] != "true" or not reopened["fabHidden"]:
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": f"floating toggle button did not reopen the panel (railVisible={reopened['railVisible']}, ariaExpanded={reopened['ariaExpanded']!r}, fabHidden={reopened['fabHidden']})",
                                })
                            if reopened.get("saved") != "0":
                                findings.append({
                                    "page": rel_path,
                                    "width": width,
                                    "rule": "R28",
                                    "element": ".site-rail-fab",
                                    "detail": f"reopened state not persisted in localStorage (got {reopened.get('saved')!r})",
                                })
        except Exception as exc:
            findings.append({
                "page": rel_path,
                "width": width,
                "rule": "R2",
                "element": "navigation",
                "detail": str(exc)[:200],
            })
        finally:
            closing[0] = True
            await context.close()

    return findings


async def run_browser_checks(
    pages: list[tuple[str, Path, list[str]]],
    widths: list[int],
    jobs: int,
    root: Path = ROOT,
    *,
    include_1440_for_ds: bool = False,
) -> list[dict]:
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        print(
            "ERROR: playwright is required (pip install playwright && playwright install chromium)",
            file=sys.stderr,
        )
        raise SystemExit(1)

    root_resolved = root.resolve()
    file_cache: dict[Path, bytes] = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            sem = asyncio.Semaphore(max(1, jobs))
            tasks = []
            for rel, path, _styles in pages:
                pw = list(widths)
                if include_1440_for_ds and 1440 not in pw and extract_html_meta(path).is_ds:
                    pw.append(1440)
                for w in pw:
                    tasks.append(check_one_viewport(browser, sem, root_resolved, file_cache, rel, w))
            results = await asyncio.gather(*tasks)
        finally:
            await browser.close()

    return [item for sub in results for item in sub]


def violation_key(v: dict) -> tuple[str, int, str, str]:
    return (str(v["page"]), int(v["width"]), str(v["rule"]), str(v["element"]))


def element_family(rule: str, element: str) -> str:
    """Normalize an element signature into a stable ratchet family key."""
    el = str(element)
    if rule in ("R3", "R4"):
        el = SVG_TEXT_SUFFIX_RE.sub("", el)
    if rule == "R2":
        el = LOCAL_ORIGIN_PORT_RE.sub(r"\1", el)
        if el.startswith("pageerror:"):
            el = re.sub(
                r"127\.0\.0\.1|\b\d+(?:\.\d+)?\b",
                lambda m: m.group(0) if m.group(0) == "127.0.0.1" else "<n>",
                el,
            )
    return el.strip()


def ratchet_key(page: str, rule: str, element: str) -> str:
    return f"{page}|{rule}|{element_family(rule, element)}"


def ratchet_key_parts(key: str) -> tuple[str, str, str]:
    parts = key.split("|", 2)
    if len(parts) != 3:
        raise ValueError(f"Invalid baseline key (expected 'page|rule|family'): {key!r}")
    return parts[0], parts[1], parts[2]


def parse_effective_font_px(detail: str) -> float:
    m = EFF_FONT_RE.search(detail)
    if not m:
        raise ValueError(f"Missing effective font size in R3 detail: {detail!r}")
    return float(m.group(1))


def build_ratchet(violations: list[dict]) -> tuple[dict[str, int | float], dict[str, dict]]:
    """Collapse per-width violations into one ratchet entry per page|rule|family."""
    r3_min: dict[str, float] = {}
    widths_by_key: dict[str, set[int]] = {}
    samples: dict[str, dict] = {}

    for v in violations:
        page = str(v["page"])
        rule = str(v["rule"])
        width = int(v["width"])
        key = ratchet_key(page, rule, str(v["element"]))
        widths_by_key.setdefault(key, set()).add(width)

        if rule == "R3":
            eff = parse_effective_font_px(str(v["detail"]))
            if key not in r3_min or eff < r3_min[key]:
                r3_min[key] = eff
                samples[key] = v
        else:
            samples.setdefault(key, v)

    values: dict[str, int | float] = {}
    meta: dict[str, dict] = {}
    for key in sorted(widths_by_key):
        _, rule, _ = ratchet_key_parts(key)
        values[key] = r3_min[key] if rule == "R3" else len(widths_by_key[key])
        meta[key] = {
            "widths": sorted(widths_by_key[key]),
            "sample": samples[key],
        }
    return values, meta


def compare_ratchet(
    baseline: dict[str, int | float],
    current: dict[str, int | float],
    *,
    check_improved_scope: set[str] | None = None,
    allow_improved: bool = True,
) -> dict[str, list]:
    """Compare current ratchet values against baseline (lower is worse for R3; higher is worse otherwise)."""
    new_keys: list[tuple[str, int | float]] = []
    worse_keys: list[tuple[str, int | float, int | float]] = []
    baselined_keys: list[tuple[str, int | float, int | float]] = []
    improved_keys: list[tuple[str, int | float | None, int | float]] = []

    for key in sorted(current):
        cur_val = current[key]
        if key not in baseline:
            new_keys.append((key, cur_val))
            continue

        base_val = baseline[key]
        page, rule, _ = ratchet_key_parts(key)
        in_scope = check_improved_scope is None or page in check_improved_scope

        if rule == "R3":
            cur_f = float(cur_val)
            base_f = float(base_val)
            if cur_f < base_f - R3_EPS:
                worse_keys.append((key, cur_f, base_f))
            else:
                baselined_keys.append((key, cur_f, base_f))
                if allow_improved and in_scope and cur_f > base_f + R3_EPS:
                    improved_keys.append((key, cur_f, base_f))
        else:
            cur_i = int(cur_val)
            base_i = int(base_val)
            if cur_i > base_i:
                worse_keys.append((key, cur_i, base_i))
            else:
                baselined_keys.append((key, cur_i, base_i))
                if allow_improved and in_scope and cur_i < base_i:
                    improved_keys.append((key, cur_i, base_i))

    if allow_improved:
        for key in sorted(baseline):
            if key in current:
                continue
            page, _, _ = ratchet_key_parts(key)
            if check_improved_scope is not None and page not in check_improved_scope:
                continue
            improved_keys.append((key, None, baseline[key]))

    return {
        "new": new_keys,
        "worse": worse_keys,
        "baselined": baselined_keys,
        "improved": improved_keys,
    }


def format_ratchet_value(rule: str, val: int | float) -> str:
    return f"{float(val):.1f}px" if rule == "R3" else f"count={int(val)}"


def load_baseline(baseline_path: Path = BASELINE_PATH) -> dict[str, int | float]:
    if not baseline_path.is_file():
        return {}
    data = json.loads(baseline_path.read_text(encoding="utf-8"))
    if data == []:
        return {}
    if not isinstance(data, dict):
        raise ValueError(
            "scripts/check_pages_baseline.json must be a JSON object mapping "
            "'page|rule|family' to its worst allowed value; regenerate with --update-baseline"
        )
    out: dict[str, int | float] = {}
    for key, val in data.items():
        if not isinstance(key, str):
            raise ValueError(f"Baseline key must be a string, got {key!r}")
        _, rule, _ = ratchet_key_parts(key)
        if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val):
            raise ValueError(f"Baseline value for {key!r} must be a finite number, got {val!r}")
        if rule == "R3":
            out[key] = float(val)
        else:
            if isinstance(val, float) and not val.is_integer():
                raise ValueError(f"Baseline value for {key!r} must be an integer width count, got {val!r}")
            out[key] = int(val)
    return out


def save_baseline(entries: dict[str, int | float], baseline_path: Path = BASELINE_PATH) -> None:
    ordered: dict[str, int | float] = {}
    for key in sorted(entries):
        _, rule, _ = ratchet_key_parts(key)
        val = entries[key]
        ordered[key] = float(val) if rule == "R3" else int(val)
    baseline_path.parent.mkdir(parents=True, exist_ok=True)
    baseline_path.write_text(
        json.dumps(ordered, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check rendered pages (R1-R7) and sticky rail CSS (R8).")
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="Root directory to scan for HTML and CSS files (default: repo root).",
    )
    parser.add_argument(
        "--pages",
        action="append",
        default=[],
        help="Glob matching repo-relative HTML paths (repeatable or comma-separated).",
    )
    parser.add_argument(
        "--widths",
        default="",
        help=f"Comma-separated viewport widths (default: {','.join(map(str, DEFAULT_WIDTHS))}).",
    )
    parser.add_argument(
        "--jobs",
        type=int,
        default=min(6, max(2, os.cpu_count() or 4)),
        help="Max concurrent pages in Chromium.",
    )
    parser.add_argument(
        "--update-baseline",
        action="store_true",
        help="Write current ratchet baseline to scripts/check_pages_baseline.json.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    args = parse_args(argv)
    root = args.root.resolve()
    baseline_path = root / "scripts" / "check_pages_baseline.json"
    patterns = [p.strip() for raw in args.pages for p in raw.split(",") if p.strip()]
    if args.widths:
        widths = [int(w.strip()) for w in args.widths.split(",") if w.strip()]
    else:
        widths = list(DEFAULT_WIDTHS)
    full_widths = (not args.widths) or (set(widths) >= set(DEFAULT_WIDTHS))

    pages = discover_pages(patterns, root)
    if not pages:
        print("FAILED: no HTML pages matched.", file=sys.stderr)
        return 1

    raw_violations = check_rail_width(pages, patterns, root)
    raw_violations.extend(
        asyncio.run(run_browser_checks(pages, widths, args.jobs, root, include_1440_for_ds=(not args.widths)))
    )

    deduped: dict[tuple[str, int, str, str], dict] = {}
    for v in raw_violations:
        deduped.setdefault(violation_key(v), v)
    violations = [deduped[k] for k in sorted(deduped)]

    current, meta = build_ratchet(violations)
    scanned_scope: set[str] | None = None
    if patterns:
        scanned_scope = {rel for rel, _path, _styles in pages}
        scanned_scope.update(rel for rel, _path in discover_css_files(patterns, root))

    if args.update_baseline:
        existing = load_baseline(baseline_path)
        if not patterns and full_widths:
            updated = current
        elif full_widths:
            assert scanned_scope is not None
            updated = {
                k: v for k, v in existing.items()
                if ratchet_key_parts(k)[0] not in scanned_scope
            }
            updated.update(current)
        else:
            updated = dict(existing)
            for k, cur_val in current.items():
                if k not in updated:
                    updated[k] = cur_val
                else:
                    _, rule, _ = ratchet_key_parts(k)
                    if rule == "R3":
                        updated[k] = min(float(updated[k]), float(cur_val))
                    else:
                        updated[k] = max(int(updated[k]), int(cur_val))
        save_baseline(updated, baseline_path)
        try:
            display_path = baseline_path.relative_to(root).as_posix()
        except ValueError:
            display_path = baseline_path.as_posix()
        print(
            f"UPDATED: wrote baseline to {display_path} "
            f"({len(current)} key(s) from this run, {len(updated)} total)."
        )
        return 0

    baseline = load_baseline(baseline_path)
    diff = compare_ratchet(
        baseline,
        current,
        check_improved_scope=scanned_scope,
        allow_improved=full_widths,
    )

    new_keys = diff["new"]
    worse_keys = diff["worse"]
    baselined_keys = diff["baselined"]
    improved_keys = diff["improved"]

    if improved_keys:
        print(f"IMPROVED: {len(improved_keys)} key(s) improved (baseline can be tightened):")
        for key, cur_val, base_val in improved_keys:
            _, rule, _ = ratchet_key_parts(key)
            base_s = format_ratchet_value(rule, base_val)
            if cur_val is None:
                print(f"  {key} | resolved (was {base_s})")
            else:
                cur_s = format_ratchet_value(rule, cur_val)
                print(f"  {key} | {cur_s} (baseline {base_s})")

    if new_keys or worse_keys:
        print(
            f"FAILED: {len(new_keys)} new and {len(worse_keys)} worse violation(s) "
            f"across {len(pages)} page(s) x {len(widths)} width(s) ({len(baselined_keys)} baselined):",
            file=sys.stderr,
        )
        for key, cur_val in new_keys:
            _, rule, _ = ratchet_key_parts(key)
            info = meta[key]
            sample = info["sample"]
            cur_s = format_ratchet_value(rule, cur_val)
            print(
                f"  NEW   {key} | {cur_s} (widths={info['widths']}) | sample: {sample['detail']}",
                file=sys.stderr,
            )
        for key, cur_val, base_val in worse_keys:
            _, rule, _ = ratchet_key_parts(key)
            info = meta[key]
            sample = info["sample"]
            cur_s = format_ratchet_value(rule, cur_val)
            base_s = format_ratchet_value(rule, base_val)
            print(
                f"  WORSE {key} | {cur_s} (baseline {base_s}, widths={info['widths']}) | sample: {sample['detail']}",
                file=sys.stderr,
            )
        return 1

    print(
        f"OK: checked {len(pages)} page(s) x {len(widths)} width(s) "
        f"({len(baselined_keys)} baselined, {len(improved_keys)} improved, 0 new, 0 worse)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
