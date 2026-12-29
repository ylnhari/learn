#!/usr/bin/env python3
"""Check rendered HTML pages (R1-R7) and sticky rail width CSS (R8).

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
DEFAULT_WIDTHS = (390, 961, 1150, 1280, 1480, 1920, 2560)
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

  return out;
}
"""


class HTMLMetaExtractor(HTMLParser):
    """Detect meta-refresh redirects and collect inline <style> blocks."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.is_redirect = False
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
            tasks = [
                check_one_viewport(browser, sem, root_resolved, file_cache, rel, w)
                for rel, _path, _styles in pages
                for w in widths
            ]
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
    raw_violations.extend(asyncio.run(run_browser_checks(pages, widths, args.jobs, root)))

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
