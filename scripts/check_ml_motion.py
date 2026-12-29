#!/usr/bin/env python3
"""Check explainers/ml-motion/linear-logistic.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_motion.py
  python scripts/check_ml_motion.py --root path/to/site
"""

from __future__ import annotations

import argparse
import asyncio
import math
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/linear-logistic.html"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
VIEWPORTS = (
    (390, 844),
    (1280, 720),
)
THEMES = ("light", "dark")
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
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
}

PCT_RE = re.compile(r"(-?\d+(?:\.\d+)?)\s*%")

CHECK_LAYOUT_AND_TEXT_JS = r"""
() => {
  const issues = [];
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const scrollW = document.documentElement.scrollWidth;
  if (scrollW > vw + 1) {
    issues.push(`overflow: scrollWidth=${Math.round(scrollW)}px > viewport=${Math.round(vw)}px`);
  }

  function hasHiddenAncestor(el, stopAt) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
        return true;
      }
      if (cur === stopAt) break;
      cur = cur.parentElement;
    }
    return false;
  }

  // SVG effective font-size >= 11px (R3) and viewBox clipping (R4).
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width < 1 || svgRect.height < 1 || hasHiddenAncestor(svg, document.body)) continue;
    const svgCS = getComputedStyle(svg);
    const vbAttr = svg.getAttribute('viewBox');
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const hasVB = !!vbAttr && vb && vb.width > 0 && vb.height > 0;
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
      if (hasHiddenAncestor(el, svg)) continue;
      const elCTM = el.getScreenCTM();
      if (!elCTM) continue;
      let bbox;
      try { bbox = el.getBBox(); } catch (_) { continue; }
      if (!bbox || bbox.width <= 0 || bbox.height <= 0) continue;

      const fs = parseFloat(getComputedStyle(el).fontSize);
      const scale = Math.min(Math.hypot(elCTM.a, elCTM.b), Math.hypot(elCTM.c, elCTM.d));
      const eff = fs * scale;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
      if (fs > 0 && scale > 0 && eff < 10.95) {
        issues.push(`svg font < 11px: "${txt}" effective=${eff.toFixed(2)}px (font=${fs.toFixed(1)} * scale=${scale.toFixed(3)})`);
      }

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
        const tol = 2.5;
        const vbR = vb.x + vb.width;
        const vbB = vb.y + vb.height;
        if ((checkClipX && (minX < vb.x - tol || maxX > vbR + tol))
            || (checkClipY && (minY < vb.y - tol || maxY > vbB + tol))) {
          issues.push(`svg clip: "${txt}" bbox=[${minX.toFixed(0)},${minY.toFixed(0)},${maxX.toFixed(0)},${maxY.toFixed(0)}] vs viewBox=[${vb.x},${vb.y},${vbR},${vbB}]`);
        }
      }
    }
  }

  // Visible HTML text inside <main> must be >= 11px.
  const main = document.querySelector('main') || document.body;
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const el = node.parentElement;
    if (!el || el.closest('svg, script, style, .mlm-sr')) continue;
    if (hasHiddenAncestor(el, main)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 10.95) {
      const txt = node.nodeValue.trim().slice(0, 32);
      issues.push(`html font < 11px: "${txt}" fontSize=${fs.toFixed(2)}px`);
    }
  }

  return issues;
}
"""


CHECK_CONTRAST_JS = r"""
() => {
  const issues = [];

  function parseColor(str) {
    if (!str) return null;
    const s = str.trim().toLowerCase();
    if (s === 'transparent' || s === 'none') return [0, 0, 0, 0];
    let m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
    if (m) {
      return [
        Math.max(0, Math.min(255, parseFloat(m[1]))),
        Math.max(0, Math.min(255, parseFloat(m[2]))),
        Math.max(0, Math.min(255, parseFloat(m[3]))),
        m[4] === undefined ? 1 : Math.max(0, Math.min(1, parseFloat(m[4])))
      ];
    }
    m = s.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/);
    if (m) {
      return [
        Math.max(0, Math.min(255, parseFloat(m[1]) * 255)),
        Math.max(0, Math.min(255, parseFloat(m[2]) * 255)),
        Math.max(0, Math.min(255, parseFloat(m[3]) * 255)),
        m[4] === undefined ? 1 : Math.max(0, Math.min(1, parseFloat(m[4])))
      ];
    }
    m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
    if (m) {
      const h = m[1];
      if (h.length === 3) {
        return [parseInt(h[0]+h[0], 16), parseInt(h[1]+h[1], 16), parseInt(h[2]+h[2], 16), 1];
      }
      return [parseInt(h.slice(0,2), 16), parseInt(h.slice(2,4), 16), parseInt(h.slice(4,6), 16), 1];
    }
    return null;
  }

  function blend(fg, bg) {
    const a = fg[3];
    const oa = a + bg[3] * (1 - a);
    if (oa <= 0) return [0, 0, 0, 0];
    return [
      (fg[0] * a + bg[0] * bg[3] * (1 - a)) / oa,
      (fg[1] * a + bg[1] * bg[3] * (1 - a)) / oa,
      (fg[2] * a + bg[2] * bg[3] * (1 - a)) / oa,
      oa
    ];
  }

  function effectiveOpacity(el, stopAt) {
    let op = 1;
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      op *= parseFloat(cs.opacity);
      if (op < 0.05) return 0;
      if (cur === stopAt) break;
      cur = cur.parentElement;
    }
    return op;
  }

  function luminance(c) {
    const ch = [c[0], c[1], c[2]].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function contrast(c1, c2) {
    const l1 = luminance(c1);
    const l2 = luminance(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function htmlEffectiveBg(el) {
    const chain = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      const col = parseColor(cs.backgroundColor);
      if (col && col[3] > 0.001) chain.push(col);
      if (col && col[3] >= 0.999) break;
      cur = cur.parentElement;
    }
    let acc = [255, 255, 255, 1];
    for (let i = chain.length - 1; i >= 0; i--) {
      acc = blend(chain[i], acc);
    }
    return acc;
  }

  // HTML visible text inside <main>
  const main = document.querySelector('main') || document.body;
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const txt = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    const el = node.parentElement;
    if (!el || el.closest('svg, script, style, .mlm-sr')) continue;
    if (effectiveOpacity(el, main) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const fg = parseColor(getComputedStyle(el).color);
    if (!fg || fg[3] < 0.05) continue;
    const bg = htmlEffectiveBg(el);
    const ratio = contrast(blend(fg, bg), bg);
    if (ratio < 4.5) {
      issues.push(`low html contrast ${ratio.toFixed(2)}:1 (< 4.5) on "${txt.slice(0, 28)}"`);
    }
  }

  // SVG visible text (composite over stage bg + underlying SVG rects)
  for (const svg of document.querySelectorAll('svg')) {
    if (effectiveOpacity(svg, document.body) < 0.05) continue;
    const baseBg = htmlEffectiveBg(svg.parentElement || svg);
    const rects = Array.from(svg.querySelectorAll('rect')).filter((rect) => {
      if (rect.closest('defs, clipPath, mask, pattern, symbol')) return false;
      if (effectiveOpacity(rect, svg) < 0.05) return false;
      const fill = parseColor(getComputedStyle(rect).fill);
      return fill && fill[3] > 0.001;
    }).map((rect) => {
      const r = rect.getBoundingClientRect();
      const fill = parseColor(getComputedStyle(rect).fill);
      const op = effectiveOpacity(rect, svg);
      return { el: rect, rect: r, color: [fill[0], fill[1], fill[2], fill[3] * op] };
    });

    for (const el of svg.querySelectorAll('text')) {
      if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt) continue;
      if (effectiveOpacity(el, svg) < 0.05) continue;
      const tr = el.getBoundingClientRect();
      if (tr.width < 1 || tr.height < 1) continue;
      const fgRaw = parseColor(getComputedStyle(el).fill);
      if (!fgRaw || fgRaw[3] < 0.05) continue;
      const cx = tr.left + tr.width / 2;
      const cy = tr.top + tr.height / 2;
      let bg = baseBg;
      for (const item of rects) {
        // Only count rects painted before this text node in DOM order
        const pos = item.el.compareDocumentPosition(el);
        if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (cx >= item.rect.left && cx <= item.rect.right && cy >= item.rect.top && cy <= item.rect.bottom) {
          bg = blend(item.color, bg);
        }
      }
      const fg = blend([fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3]], bg);
      const ratio = contrast(fg, bg);
      if (ratio < 4.5) {
        issues.push(`low svg contrast ${ratio.toFixed(2)}:1 (< 4.5) on "${txt.slice(0, 28)}"`);
      }
    }
  }

  return issues;
}
"""

CHECK_LABEL_OVERLAPS_JS = r"""
() => {
  const issues = [];
  const svg = document.getElementById('scene');
  if (!svg) return issues;

  function isVisible(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
        return false;
      }
      if (cur === svg) break;
      cur = cur.parentElement;
    }
    return true;
  }

  function boxesOverlap(a, b, pad = -0.5) {
    return (
      a.left < b.right + pad &&
      a.right > b.left - pad &&
      a.top < b.bottom + pad &&
      a.bottom > b.top - pad
    );
  }

  function segIntersectsBox(x1, y1, x2, y2, box) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const checks = [
      [-dx, x1 - box.left],
      [ dx, box.right - x1],
      [-dy, y1 - box.top],
      [ dy, box.bottom - y1],
    ];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  // Gather visible SVG labels (use pill bg box when paired)
  const pillMap = {
    'cut-label': 'cut-label-bg',
    'pred-badge-text': 'pred-badge-bg',
    'stock-tag': 'stock-tag-bg',
    'pred-x-tag': 'pred-x-tag-bg',
    'pred-y-tag': 'pred-y-tag-bg',
    'pivot-label': 'pivot-label-bg',
  };
  const labels = [];
  for (const el of svg.querySelectorAll('text')) {
    if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt || !isVisible(el)) continue;
    let r = el.getBoundingClientRect();
    const bgId = pillMap[el.id];
    if (bgId) {
      const bgEl = document.getElementById(bgId);
      if (bgEl && isVisible(bgEl)) r = bgEl.getBoundingClientRect();
    }
    if (r.width < 1 || r.height < 1) continue;
    labels.push({ id: el.id || txt, txt, rect: r });
  }

  // 1) Pairwise label-label overlap
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      if (boxesOverlap(labels[i].rect, labels[j].rect)) {
        issues.push(`label overlap: "${labels[i].txt}" vs "${labels[j].txt}"`);
      }
    }
  }

  // 2) Label vs key visible lines (skip faint gridlines and miss stems)
  const lineIds = ['stock-line', 'cut-h-line', 'cut-v-line', 'pred-v-line', 'pred-h-line'];
  const segs = [];
  for (const id of lineIds) {
    const ln = document.getElementById(id);
    if (!ln || !isVisible(ln)) continue;
    const ctm = ln.getScreenCTM();
    if (!ctm) continue;
    const p1 = new DOMPoint(parseFloat(ln.getAttribute('x1') || '0'), parseFloat(ln.getAttribute('y1') || '0')).matrixTransform(ctm);
    const p2 = new DOMPoint(parseFloat(ln.getAttribute('x2') || '0'), parseFloat(ln.getAttribute('y2') || '0')).matrixTransform(ctm);
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1) continue;
    segs.push({ name: id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
  }

  // Also sample #model-curve polyline
  const curve = document.getElementById('model-curve');
  if (curve && isVisible(curve) && typeof curve.getTotalLength === 'function') {
    const ctm = curve.getScreenCTM();
    const len = curve.getTotalLength();
    if (ctm && len > 1) {
      const steps = 60;
      let prev = null;
      for (let k = 0; k <= steps; k++) {
        const pt = curve.getPointAtLength((len * k) / steps);
        const sp = new DOMPoint(pt.x, pt.y).matrixTransform(ctm);
        if (prev) {
          segs.push({ name: 'model-curve', x1: prev.x, y1: prev.y, x2: sp.x, y2: sp.y });
        }
        prev = sp;
      }
    }
  }

  for (const lbl of labels) {
    const insetBox = {
      left: lbl.rect.left + 1.5,
      right: lbl.rect.right - 1.5,
      top: lbl.rect.top + 1.5,
      bottom: lbl.rect.bottom - 1.5,
    };
    const hitLines = new Set();
    for (const s of segs) {
      if (s.name === 'stock-line' && lbl.id === 'stock-tag') continue;
      if (s.name === 'pred-v-line' && lbl.id === 'pred-x-tag') continue;
      if (s.name === 'pred-h-line' && lbl.id === 'pred-y-tag') continue;
      if (segIntersectsBox(s.x1, s.y1, s.x2, s.y2, insetBox)) {
        hitLines.add(s.name);
      }
    }
    for (const name of hitLines) {
      issues.push(`label-line overlap: "${lbl.txt}" overlaps ${name}`);
    }
  }

  // 3) Prediction badge must not cover any visible data dot
  const badgeBg = document.getElementById('pred-badge-bg');
  if (badgeBg && isVisible(badgeBg)) {
    const br = badgeBg.getBoundingClientRect();
    for (const dot of svg.querySelectorAll('#dots-layer circle.dot')) {
      if (!isVisible(dot)) continue;
      const dr = dot.getBoundingClientRect();
      const cx = dr.left + dr.width / 2;
      const cy = dr.top + dr.height / 2;
      const rad = dr.width / 2;
      const nx = Math.max(br.left, Math.min(cx, br.right));
      const ny = Math.max(br.top, Math.min(cy, br.bottom));
      if (Math.hypot(cx - nx, cy - ny) < rad - 0.5) {
        issues.push(`pred badge covers dot ${dot.getAttribute('data-id')}`);
        break;
      }
    }
  }

  return issues;
}
"""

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


def sigmoid(z: float) -> float:
    if z >= 0:
        ez = math.exp(-z)
        return 1.0 / (1.0 + ez)
    en = math.exp(z)
    return en / (1.0 + en)


def fit_ols_independent(xs: list[float], ys: list[float]) -> tuple[float, float]:
    n = len(xs)
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    w = sxy / sxx
    b = my - w * mx
    return w, b


def compute_sse_independent(xs: list[float], ys: list[float], w: float, b: float) -> float:
    return sum((y - (w * x + b)) ** 2 for x, y in zip(xs, ys))


def fit_logistic_independent(xs: list[float], ys: list[int]) -> tuple[float, float]:
    n = len(xs)
    mx = sum(xs) / n
    varx = sum((x - mx) ** 2 for x in xs) / n
    sx = math.sqrt(varx) or 1.0
    zs = [(x - mx) / sx for x in xs]

    wz = 0.0
    bz = 0.0
    for _ in range(60):
        gw = 0.0
        gb = 0.0
        hww = 0.0
        hbb = 0.0
        hwb = 0.0
        for z, y in zip(zs, ys):
            p = sigmoid(wz * z + bz)
            diff = p - y
            wt = max(p * (1.0 - p), 1e-12)
            gw += diff * z
            gb += diff
            hww += wt * z * z
            hbb += wt
            hwb += wt * z
        det = hww * hbb - hwb * hwb
        if abs(det) < 1e-18:
            break
        dw = (hbb * gw - hwb * gb) / det
        db = (-hwb * gw + hww * gb) / det
        wz -= dw
        bz -= db
        if max(abs(dw), abs(db)) < 1e-12:
            break

    w = wz / sx
    b = bz - (wz * mx) / sx
    return w, b


def attach_routes_and_errors(
    context,
    page,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
    errors: list[str],
    label: str,
    closing: list[bool],
):
    external_urls: set[str] = set()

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
                await route.fulfill(status=404, content_type="text/plain; charset=utf-8", body=b"Not Found")
                return
            try:
                body = read_cached_file(file_path, file_cache)
            except OSError:
                await route.fulfill(status=404, content_type="text/plain; charset=utf-8", body=b"Not Found")
                return
            if route.request.method == "HEAD":
                body = b""
            await route.fulfill(status=200, content_type=guess_content_type(file_path), body=body)
            return
        await route.continue_()

    def on_request_failed(req) -> None:
        parsed = urlsplit(req.url)
        if parsed.scheme in ("http", "https") and parsed.netloc != FAKE_HOST:
            external_urls.add(req.url)

    def on_pageerror(err) -> None:
        errors.append(f"[{label}] pageerror: {str(err)[:240]}")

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
        errors.append(f"[{label}] console.error: {text[:240]}")

    page.on("requestfailed", on_request_failed)
    page.on("pageerror", on_pageerror)
    page.on("console", on_console)
    return handle_route


async def check_viewport_theme(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
    width: int,
    height: int,
    theme: str,
) -> tuple[list[str], str]:
    label = f"{width}x{height}/{theme}"
    errors: list[str] = []
    closing = [False]
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"
    bg_color = ""

    context = await browser.new_context(
        viewport={"width": width, "height": height},
        color_scheme=theme,
        reduced_motion="no-preference",
        device_scale_factor=1,
    )
    page = await context.new_page()
    try:
        handler = attach_routes_and_errors(context, page, root_resolved, file_cache, errors, label, closing)
        await context.route("**/*", handler)
        await page.goto(url, wait_until="load", timeout=30000)
        await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.seek && window.mlTest.snapshot)")
        await page.evaluate(f"() => {{ if (window.LearnTheme) window.LearnTheme.setTheme({theme!r}); }}")
        await page.wait_for_timeout(80)

        bg_color = await page.evaluate("() => getComputedStyle(document.body).backgroundColor")
        active_theme = await page.evaluate("() => window.mlTest.snapshot().theme")
        if active_theme != theme:
            errors.append(f"[{label}] expected theme={theme!r}, got {active_theme!r}")

        # Check key steps for overflow, SVG/HTML font size >= 11px, clipping, contrast, and label overlaps.
        sample_times = [
            ("p1_squares", 8.5),
            ("p1_predict", 22.4),
            ("p2_rows", 25.0),
            ("p2_linear_fail", 30.8),
            ("p2_bend", 33.8),
            ("p2_predict_cut", 39.6),
        ]
        for step_label, t in sample_times:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(40)
            issues = await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS)
            for item in issues:
                errors.append(f"[{label} @ {step_label}] {item}")

            overlap_issues = await page.evaluate(CHECK_LABEL_OVERLAPS_JS)
            for item in overlap_issues:
                errors.append(f"[{label} @ {step_label}] {item}")

            if width == 1280 and height == 720:
                contrast_issues = await page.evaluate(CHECK_CONTRAST_JS)
                for item in contrast_issues:
                    errors.append(f"[{label} @ {step_label}] {item}")

            if width == 390 and height == 844:
                if step_label in ("p1_predict", "p2_rows", "p2_linear_fail", "p2_bend", "p2_predict_cut"):
                    miss_disp = await page.evaluate("() => getComputedStyle(document.getElementById('miss-wrap')).display")
                    if miss_disp != "none":
                        errors.append(f"[{label} @ {step_label}] expected #miss-wrap display:none on mobile, got {miss_disp!r}")
                stage_top_h = await page.evaluate("() => document.querySelector('.mlm-stage-top').getBoundingClientRect().height")
                if stage_top_h > 38:
                    errors.append(f"[{label} @ {step_label}] .mlm-stage-top wrapped on mobile: height={stage_top_h:.1f}px")
                stage_gap = await page.evaluate(
                    """() => {
                      const st = document.querySelector('.mlm-stage').getBoundingClientRect();
                      const bx = document.getElementById('svg-box').getBoundingClientRect();
                      return st.bottom - bx.bottom;
                    }"""
                )
                if stage_gap > 4:
                    errors.append(f"[{label} @ {step_label}] empty space under chart on mobile: {stage_gap:.1f}px")
                if step_label in ("p1_predict", "p2_predict_cut"):
                    try_bottom = await page.evaluate(
                        "() => { const el = document.getElementById('try-row'); return el.hidden ? 0 : el.getBoundingClientRect().bottom; }"
                    )
                    if try_bottom > height + 2:
                        errors.append(f"[{label} @ {step_label}] #try-row bottom {try_bottom:.1f}px exceeds {height}px viewport")

            if step_label == "p1_squares":
                zero_ok = await page.evaluate(
                    """() => {
                      const t = Array.from(document.querySelectorAll('#y-cups-ticks text')).find(el => el.textContent.trim() === '0');
                      if (!t) return false;
                      const cs = getComputedStyle(t);
                      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.9;
                    }"""
                )
                if not zero_ok:
                    errors.append(f"[{label} @ {step_label}] y-axis '0' tick missing or hidden")
                vis_sq = await page.evaluate(
                    """() => Array.from(document.querySelectorAll('#squares-layer rect.miss-sq')).filter(el => {
                      const cs = getComputedStyle(el);
                      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
                    }).length"""
                )
                if vis_sq != 1:
                    errors.append(f"[{label} @ {step_label}] expected 1 labeled example square, got {vis_sq}")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors, bg_color


async def check_math_and_identity(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
) -> list[str]:
    label = "invariants"
    errors: list[str] = []
    closing = [False]
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"

    context = await browser.new_context(
        viewport={"width": 1280, "height": 720},
        color_scheme="light",
        reduced_motion="no-preference",
        device_scale_factor=1,
    )
    page = await context.new_page()
    try:
        handler = attach_routes_and_errors(context, page, root_resolved, file_cache, errors, label, closing)
        await context.route("**/*", handler)
        await page.goto(url, wait_until="load", timeout=30000)
        await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.seek && window.mlTest.snapshot)")

        # Record initial DOM dot nodes and curve node for strict element-identity verification.
        snap0 = await page.evaluate(
            """() => {
              const s = window.mlTest.seek(0);
              const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
              window.__mlOrigDots = dots;
              window.__mlOrigCurve = document.getElementById('model-curve');
              return { snap: s, domIds: dots.map(d => d.getAttribute('data-id')) };
            }"""
        )
        base_ids = [d["id"] for d in snap0["snap"]["dots"]]
        if len(base_ids) < 30:
            errors.append(f"[{label}] expected ~40 dots, got {len(base_ids)}")
        if base_ids != snap0["domIds"]:
            errors.append(f"[{label}] snapshot dot ids differ from DOM dot ids at t=0")

        duration = float(await page.evaluate("() => window.mlTest.duration"))
        check_times = [0.0, 3.4, 6.0, 9.5, 12.5, 16.0, 18.9, 22.5, 25.5, 27.4, 30.8, 33.8, 35.4, 39.6, duration]
        for t in check_times:
            res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                  const sameDots = dots.length === window.__mlOrigDots.length
                    && dots.every((el, idx) => el === window.__mlOrigDots[idx]);
                  const sameCurve = document.getElementById('model-curve') === window.__mlOrigCurve;
                  return {
                    ids: s.dots.map(d => d.id),
                    domIds: dots.map(d => d.getAttribute('data-id')),
                    sameDots,
                    sameCurve,
                  };
                }""",
                t,
            )
            if res["ids"] != base_ids or res["domIds"] != base_ids or not res["sameDots"]:
                errors.append(f"[{label}] dot identity or ids changed at t={t:.2f}")
            if not res["sameCurve"]:
                errors.append(f"[{label}] #model-curve DOM node was replaced at t={t:.2f}")

        # Independent OLS verification against reported data.
        dots = snap0["snap"]["dots"]
        xs = [float(d["temp"]) for d in dots]
        y_cups = [float(d["cups"]) for d in dots]
        y_bin = [int(d["soldOut"]) for d in dots]
        w_ols, b_ols = fit_ols_independent(xs, y_cups)
        sse_ols = compute_sse_independent(xs, y_cups, w_ols, b_ols)

        snap_p1_end = await page.evaluate("() => window.mlTest.seek(22.4)")
        pw = float(snap_p1_end["params"]["w"])
        pb = float(snap_p1_end["params"]["b"])
        psse = float(snap_p1_end["sse"])
        if abs(pw - w_ols) > 1e-6 or abs(pb - b_ols) > 1e-6:
            errors.append(
                f"[{label}] final Part 1 line mismatch: got (w={pw:.8f}, b={pb:.8f}), "
                f"expected OLS (w={w_ols:.8f}, b={b_ols:.8f})"
            )
        if abs(psse - sse_ols) > 1e-3:
            errors.append(f"[{label}] final SSE mismatch: got {psse:.4f}, expected {sse_ols:.4f}")
        if not (float(snap_p1_end["sseMin"]) < float(snap_p1_end["sseStart"])):
            errors.append(f"[{label}] expected sseMin < sseStart")

        # Monotonicity of SSE across lift + tilt (10.0 .. 19.0).
        prev_sse: float | None = None
        for i in range(91):
            t = 10.0 + (9.0 * i) / 90.0
            s = await page.evaluate("(t) => window.mlTest.seek(t)", t)
            sw = float(s["params"]["w"])
            sb = float(s["params"]["b"])
            sse = float(s["sse"])
            expected_sse = compute_sse_independent(xs, y_cups, sw, sb)
            if abs(sse - expected_sse) > 1e-2:
                errors.append(f"[{label}] SSE mismatch at t={t:.2f}: got {sse:.3f}, expected {expected_sse:.3f}")
                break
            if prev_sse is not None and sse > prev_sse + 1e-4:
                errors.append(f"[{label}] SSE increased during lift/tilt at t={t:.2f}: {prev_sse:.4f} -> {sse:.4f}")
                break
            prev_sse = sse

        # Verify straight line on binary labels actually escapes [0, 1].
        snap_lin_fail = await page.evaluate("() => window.mlTest.seek(30.8)")
        fail_ys = [float(pt["y"]) for pt in snap_lin_fail["curveSample"]]
        if not (min(fail_ys) < 0.0 and max(fail_ys) > 1.0):
            errors.append(
                f"[{label}] expected Part 2 straight line to go < 0 and > 1, got range [{min(fail_ys):.3f}, {max(fail_ys):.3f}]"
            )

        # Verify independent logistic regression MLE fit and curve bounds in [0, 1].
        w_log, b_log = fit_logistic_independent(xs, y_bin)
        snap_p2_end = await page.evaluate("() => window.mlTest.seek(39.6)")
        lw = float(snap_p2_end["params"]["logistic"]["w"])
        lb = float(snap_p2_end["params"]["logistic"]["b"])
        if abs(lw - w_log) > 1e-4 or abs(lb - b_log) > 1e-4:
            errors.append(
                f"[{label}] logistic fit mismatch: got (w={lw:.6f}, b={lb:.6f}), "
                f"expected MLE (w={w_log:.6f}, b={b_log:.6f})"
            )

        for pt in snap_p2_end["curveSample"]:
            py = float(pt["y"])
            if not (0.0 <= py <= 1.0):
                errors.append(f"[{label}] logistic curve escaped [0,1] at temp={pt['temp']}: y={py}")
                break

        # Verify shown prediction percentage matches the logistic curve at default and slider values.
        for slider_temp in (None, 15.0, 26.5, 35.0):
            if slider_temp is None:
                s = await page.evaluate("() => window.mlTest.seek(39.6)")
            else:
                s = await page.evaluate(
                    """(val) => {
                      window.mlTest.seek(39.6);
                      const el = document.getElementById('temp-slider');
                      el.value = String(val);
                      el.dispatchEvent(new Event('input', { bubbles: true }));
                      return window.mlTest.snapshot();
                    }""",
                    slider_temp,
                )
            ptemp = float(s["prediction"]["temp"])
            shown = str(s["prediction"]["shownText"])
            badge_text = await page.evaluate("() => document.getElementById('pred-badge-text').textContent || ''")
            expected_p = sigmoid(w_log * ptemp + b_log)
            expected_pct = math.floor(expected_p * 100.0 + 0.5)
            m = PCT_RE.search(shown)
            m_dom = PCT_RE.search(badge_text)
            if not m or not m_dom:
                errors.append(f"[{label}] missing percentage in prediction text: snap={shown!r}, dom={badge_text!r}")
                continue
            shown_pct = round(float(m.group(1)))
            dom_pct = round(float(m_dom.group(1)))
            if shown_pct != expected_pct or dom_pct != expected_pct:
                errors.append(
                    f"[{label}] percentage mismatch at temp={ptemp:.1f}: "
                    f"snap={shown_pct}%, dom={dom_pct}%, expected={expected_pct}%"
                )
            if not (0 <= shown_pct <= 100):
                errors.append(f"[{label}] percentage out of [0,100]: {shown_pct}%")

        # Verify formula numbers always match the drawn curve, negative b uses minus sign,
        # no stale Part 1 marks appear in Part 2, and teaching captions match requirements.
        sync_times = sorted(
            set(
                [round(i * 0.5, 2) for i in range(int(duration * 2) + 1)]
                + [3.4, 3.5, 14.4, 15.0, 18.9, 19.0, 22.4, 23.0, 25.0, 25.5, 26.4, 27.4, 27.5, 30.8, 31.5, 31.8, 32.2, 33.8, 34.8, 35.0, 35.5, 38.3, 39.6]
            )
        )
        for t in sync_times:
            res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const hidden = (id) => {
                    const el = document.getElementById(id);
                    if (!el) return true;
                    const cs = getComputedStyle(el);
                    return cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.01;
                  };
                  const op = (id) => {
                    const el = document.getElementById(id);
                    return el ? parseFloat(getComputedStyle(el).opacity) : 0;
                  };
                  return {
                    snap: s,
                    eqW: (document.getElementById('eq-w').textContent || '').trim(),
                    eqBOp: (document.getElementById('eq-b-op').textContent || '').trim(),
                    eqB: (document.getElementById('eq-b').textContent || '').trim(),
                    eqBHintHidden: hidden('eq-b-hint'),
                    eqBHint: (document.getElementById('eq-b-hint').textContent || '').trim(),
                    eqPctHidden: hidden('eq-pct-mult'),
                    eqPctText: (document.getElementById('eq-pct-mult').textContent || '').trim(),
                    eqLinOpenHidden: hidden('eq-lin-open'),
                    eqLinCloseHidden: hidden('eq-lin-close'),
                    eqPlainHidden: hidden('eq-plain'),
                    eqExprHidden: hidden('eq-expr'),
                    formulaText: (document.getElementById('formula-display').textContent || '').replace(/\\s+/g, ' ').trim(),
                    badgeText: (document.getElementById('pred-badge-text').textContent || '').trim(),
                    predXTag: (document.getElementById('pred-x-tag').textContent || '').trim(),
                    predYTag: (document.getElementById('pred-y-tag').textContent || '').trim(),
                    missNum: (document.getElementById('miss-num').textContent || '').trim(),
                    curveHidden: hidden('curve-layer'),
                    squaresHidden: hidden('squares-layer'),
                    missHidden: hidden('miss-wrap'),
                    predHidden: hidden('predict-layer'),
                    pivotHidden: hidden('pivot-layer'),
                    stockHidden: hidden('stock-layer'),
                    probTicksHidden: hidden('y-prob-ticks'),
                    badTopHidden: hidden('bad-top-label'),
                    badBotHidden: hidden('bad-bot-label'),
                    badTopText: (document.getElementById('bad-top-label').textContent || '').trim(),
                    badBotText: (document.getElementById('bad-bot-label').textContent || '').trim(),
                    cutHidden: hidden('cut-label'),
                    cutOp: op('cut-label-layer'),
                    cutText: (document.getElementById('cut-label').textContent || '').trim(),
                    stageNote: (document.getElementById('stage-note').textContent || '').trim(),
                    captionText: (document.getElementById('caption').textContent || '').trim(),
                    eqWrapTitle: (document.getElementById('eq-wrap').getAttribute('title') || '').trim(),
                    eqWrapAria: (document.getElementById('eq-wrap').getAttribute('aria-label') || '').trim(),
                  };
                }""",
                t,
            )
            s = res["snap"]
            mode = s["params"]["mode"]
            sw = float(s["params"]["w"])
            sb = float(s["params"]["b"])
            show_params = bool(s["params"]["showParams"])

            # Redundant "Example stall data" note must never appear in #stage-note
            if "example stall data" in res["stageNote"].lower():
                errors.append(f"[{label}] redundant 'Example stall data' in #stage-note at t={t:.2f}")

            # Plain formula words before step 2 and during Part 2 row transition
            if t < 3.5 or (23.0 <= t < 27.5):
                if res["eqPlainHidden"] or not res["eqExprHidden"]:
                    errors.append(f"[{label}] expected plain formula words at t={t:.2f}")
                if not res["curveHidden"]:
                    errors.append(f"[{label}] curve visible at t={t:.2f} (expected hidden)")
            elif show_params:
                if not res["eqPlainHidden"] or res["eqExprHidden"]:
                    errors.append(f"[{label}] expected numeric formula expression at t={t:.2f}")
                try:
                    dom_w = float(res["eqW"])
                    dom_b_mag = float(res["eqB"])
                    dom_b = -dom_b_mag if res["eqBOp"] == "\u2212" else dom_b_mag
                except ValueError:
                    errors.append(f"[{label}] unparseable formula at t={t:.2f}: w={res['eqW']!r}, op={res['eqBOp']!r}, b={res['eqB']!r}")
                else:
                    w_tol = 0.011 if mode == "linear" else 0.0015
                    b_tol = 0.11 if mode == "linear" else 0.015
                    if abs(dom_w - abs(sw)) > w_tol or abs(dom_b - sb) > b_tol:
                        errors.append(
                            f"[{label}] formula mismatch at t={t:.2f}: dom=({dom_w}, {dom_b}) vs params=({sw:.4f}, {sb:.4f})"
                        )
                    # Check negative b uses Unicode minus sign and formula never pairs + with -
                    if sb < -(0.05 if mode == "linear" else 0.005):
                        if res["eqBOp"] != "\u2212":
                            errors.append(f"[{label}] formula operator must be '\u2212' when b<0 at t={t:.2f}, got {res['eqBOp']!r}")
                        if any(bad in res["formulaText"] for bad in ("+ -", "+ \u2212", "+-", "+\u2212")):
                            errors.append(f"[{label}] bad sign pairing in formula at t={t:.2f}: {res['formulaText']!r}")
                    # Show 'at 0°C' hint whenever Part 1 formula is shown (positive or negative b)
                    if mode == "linear" and (res["eqBHintHidden"] or "0\u00b0c" not in res["eqBHint"].lower()):
                        errors.append(f"[{label}] missing 'at 0°C' hint for Part 1 b at t={t:.2f} (b={sb:.2f})")
                    if mode != "linear" and not res["eqBHintHidden"]:
                        errors.append(f"[{label}] unexpected 'at 0°C' b hint in Part 2 at t={t:.2f}")
                    # Part 2 formula must convert 0–1 output to 0%–100% with '× 100%' (and parens for linear)
                    if mode == "linear":
                        if not res["eqPctHidden"] or not res["eqLinOpenHidden"] or not res["eqLinCloseHidden"]:
                            errors.append(f"[{label}] unexpected Part 2 '× 100%' / parens in Part 1 formula at t={t:.2f}")
                    else:
                        if res["eqPctHidden"] or "100%" not in res["eqPctText"]:
                            errors.append(f"[{label}] Part 2 formula missing '× 100%' multiplier at t={t:.2f}: {res['formulaText']!r}")
                        if mode == "logistic_linear" and (res["eqLinOpenHidden"] or res["eqLinCloseHidden"]):
                            errors.append(f"[{label}] Part 2 linear formula missing parentheses around w*temp+b before '× 100%' at t={t:.2f}")
                        if mode != "logistic_linear" and (not res["eqLinOpenHidden"] or not res["eqLinCloseHidden"]):
                            errors.append(f"[{label}] unexpected inner parentheses inside sigmoid(...) at t={t:.2f}")
                    # Independently verify drawn curve sample matches active formula params
                    for pt in s["curveSample"]:
                        px = float(pt["temp"])
                        py = float(pt["y"])
                        expected_y = (sw * px + sb) if mode in ("linear", "logistic_linear") else sigmoid(sw * px + sb)
                        if abs(py - expected_y) > 1e-6:
                            errors.append(
                                f"[{label}] curve/formula mismatch at t={t:.2f}, temp={px:.1f}: "
                                f"curve={py:.6f}, formula={expected_y:.6f} (mode={mode})"
                            )
                            break

            # Units on Total squared miss when visible
            if not res["missHidden"] and "cups\u00b2" not in res["missNum"]:
                errors.append(f"[{label}] missing 'cups²' unit on Total squared miss at t={t:.2f}: {res['missNum']!r}")

            # No stale squares or miss bar at/after t=19.0 (hidden during Step 6 p1_predict & Part 2)
            if t >= 19.0:
                if not res["squaresHidden"]:
                    errors.append(f"[{label}] squares still visible at t={t:.2f} (must fade to 0 by 19.0s)")
                if not res["missHidden"]:
                    errors.append(f"[{label}] miss bar still visible at t={t:.2f} (must hide by 19.0s)")

            # Pivot dot visible only during p1_tilt_w (13.0..19.0)
            if t == 15.0 and res["pivotHidden"]:
                errors.append(f"[{label}] pivot dot hidden during p1_tilt_w (t=15.0)")
            if t in (22.4, 30.8) and not res["pivotHidden"]:
                errors.append(f"[{label}] pivot dot visible outside p1_tilt_w at t={t:.2f}")

            # No stale Part 1 marks in Part 2
            if t >= 23.0:
                if t < 27.5 and not res["predHidden"]:
                    errors.append(f"[{label}] Part 1 prediction still visible in Part 2 rows at t={t:.2f}")
                if t >= 27.5 and "cups" in res["badgeText"].lower():
                    errors.append(f"[{label}] stale Part 1 'cups' badge in Part 2 at t={t:.2f}: {res['badgeText']!r}")
            # Cup-count stock line must never appear over the probability y-axis (or at/after t=25.0)
            if not res["stockHidden"] and (not res["probTicksHidden"] or t >= 25.0):
                errors.append(f"[{label}] cup stock line visible over probability axis at t={t:.2f}")

            # Impossible zone labels hide before bend (t >= 32.2) and never contain '?'
            if t >= 32.2 and (not res["badTopHidden"] or not res["badBotHidden"]):
                errors.append(f"[{label}] impossible-zone labels still visible at t={t:.2f} (must hide by 32.2s)")
            if not res["badTopHidden"] and "?" in res["badTopText"]:
                errors.append(f"[{label}] unexpected '?' in bad-top-label at t={t:.2f}: {res['badTopText']!r}")
            if not res["badBotHidden"] and "?" in res["badBotText"]:
                errors.append(f"[{label}] unexpected '?' in bad-bot-label at t={t:.2f}: {res['badBotText']!r}")

            # Cut overlay reaches full crisp opacity by t=38.3
            if t >= 38.3 and res["cutOp"] < 0.99:
                errors.append(f"[{label}] cut overlay not at full opacity by t={t:.2f}: opacity={res['cutOp']:.3f}")

            # hlW / hlB active strictly across 31.8 <= t <= 34.8 during p2_bend
            if 31.8 <= t <= 34.8 and (not s["params"]["hlW"] or not s["params"]["hlB"]):
                errors.append(f"[{label}] expected hlW/hlB true during bend at t={t:.2f}")
            if t == 35.0 and (s["params"]["hlW"] or s["params"]["hlB"]):
                errors.append(f"[{label}] expected hlW/hlB false after bend at t=35.0")

            # Dynamic endpoint tags on p1_predict & p2_predict_cut
            if t == 22.4 and (res["predXTag"] != "29.0\u00b0" or res["predYTag"] != "79"):
                errors.append(f"[{label}] unexpected p1_predict endpoint tags: x={res['predXTag']!r}, y={res['predYTag']!r}")
            if t == 39.6:
                if res["predXTag"] != "29.5\u00b0" or "%" not in res["predYTag"]:
                    errors.append(f"[{label}] unexpected p2_predict_cut endpoint tags: x={res['predXTag']!r}, y={res['predYTag']!r}")
                else:
                    try:
                        dom_w_end = float(res["eqW"])
                        dom_b_end = -float(res["eqB"]) if res["eqBOp"] == "\u2212" else float(res["eqB"])
                        dom_pct_end = round(sigmoid(dom_w_end * 29.5 + dom_b_end) * 100.0)
                        tag_pct_end = int(res["predYTag"].replace("%", "").strip())
                    except ValueError:
                        errors.append(f"[{label}] could not verify p2 formula vs endpoint tag at t=39.6")
                    else:
                        if abs(dom_pct_end - tag_pct_end) > 1:
                            errors.append(
                                f"[{label}] p2 formula*100% ({dom_pct_end}%) disagrees with y-tag ({tag_pct_end}%) at 29.5°C"
                            )

            # Percentage signs must appear on every 0–100 range and on the 50% cut pill
            pct_texts = [
                ("stage-note", res["stageNote"]),
                ("caption", res["captionText"]),
                ("eq-wrap title", res["eqWrapTitle"]),
                ("eq-wrap aria-label", res["eqWrapAria"]),
            ]
            if not res["cutHidden"]:
                pct_texts.append(("cut-label", res["cutText"]))
                if "%" not in res["cutText"]:
                    errors.append(f"[{label}] cut label missing '%' at t={t:.2f}: {res['cutText']!r}")
            for field_name, txt in pct_texts:
                if not txt:
                    continue
                if re.search(r"\b0\s*(?:%?\s*[–—-]\s*|%?\s+(?:and|to)\s+)100(?!\s*%)", txt) or re.search(
                    r"(?<!\d)0(?!\s*%)(?:\s*[–—-]\s*|\s+(?:and|to)\s+)100%?", txt
                ):
                    errors.append(f"[{label}] percentage range missing '%' in {field_name} at t={t:.2f}: {txt!r}")

        # Verify teaching copy requirements
        s_sq = await page.evaluate("() => window.mlTest.seek(8.5)")
        sq_cap = s_sq["caption"].lower()
        if "each miss as a square" in sq_cap or not ("one day" in sq_cap and "miss\u00b2" in sq_cap and "40" in sq_cap):
            errors.append(f"[{label}] p1_squares caption does not match stems + single labeled square: {s_sq['caption']!r}")
        s_tilt = await page.evaluate("() => window.mlTest.seek(15.0)")
        tilt_cap = s_tilt["caption"].lower()
        if not ("w" in tilt_cap and "b" in tilt_cap and "together" in tilt_cap and "cups per" in tilt_cap):
            errors.append(f"[{label}] tilt step caption missing plain-words w / together note: {s_tilt['caption']!r}")
        s_p2 = await page.evaluate("() => window.mlTest.seek(24.0)")
        p2_cap = s_p2["caption"].lower()
        if not ("70" in p2_cap and "sold out" in p2_cap):
            errors.append(f"[{label}] Part 2 intro caption missing '70 cups means sold out': {s_p2['caption']!r}")
        s_bend = await page.evaluate("() => window.mlTest.seek(33.0)")
        bend_cap = s_bend["caption"].lower()
        if not ("sigmoid(" in bend_cap and "0%" in bend_cap and "100%" in bend_cap and "rescale" in bend_cap):
            errors.append(f"[{label}] bend caption missing sigmoid / 0%–100% / rescale note: {s_bend['caption']!r}")

        # Verify dataY aligns with PROB_MIN..PROB_MAX during rowMorph >= 0.5
        s_morph = await page.evaluate("() => window.mlTest.seek(25.5)")
        rm = float(s_morph["params"]["rowMorph"])
        if rm >= 0.5:
            for d in s_morph["dots"]:
                dy = float(d["dataY"])
                if not (-0.35 - 1e-6 <= dy <= 1.35 + 1e-6):
                    errors.append(f"[{label}] dot {d['id']} dataY={dy:.3f} outside PROB_MIN..PROB_MAX during rowMorph={rm:.2f}")
                    break

        # Verify tempSlider does not mutate currentT unexpectedly
        for base_t, val in ((20.5, 22.0), (37.0, 32.0)):
            after = await page.evaluate(
                """([t, v]) => {
                  window.mlTest.seek(t);
                  const el = document.getElementById('temp-slider');
                  el.value = String(v);
                  el.dispatchEvent(new Event('input', { bubbles: true }));
                  return window.mlTest.snapshot();
                }""",
                [base_t, val],
            )
            if abs(float(after["t"]) - base_t) > 1e-6:
                errors.append(f"[{label}] tempSlider mutated currentT from {base_t} to {after['t']}")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors


async def check_reduced_motion(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
) -> list[str]:
    label = "reduced-motion"
    errors: list[str] = []
    closing = [False]
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"

    context = await browser.new_context(
        viewport={"width": 1280, "height": 720},
        color_scheme="light",
        reduced_motion="reduce",
        device_scale_factor=1,
    )
    page = await context.new_page()
    try:
        handler = attach_routes_and_errors(context, page, root_resolved, file_cache, errors, label, closing)
        await context.route("**/*", handler)
        await page.goto(url, wait_until="load", timeout=30000)
        await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.snapshot)")
        await page.wait_for_timeout(450)
        s1 = await page.evaluate("() => window.mlTest.snapshot()")
        await page.wait_for_timeout(450)
        s2 = await page.evaluate("() => window.mlTest.snapshot()")

        if not s1["reducedMotion"]:
            errors.append(f"[{label}] expected reducedMotion=true")
        if s1["playing"] or s2["playing"]:
            errors.append(f"[{label}] page autoplayed with reduced motion enabled")
        if abs(float(s2["t"]) - float(s1["t"])) > 1e-6:
            errors.append(f"[{label}] timeline advanced automatically: {s1['t']} -> {s2['t']}")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors


async def capture_audit_screenshots(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
    out_dir: Path,
) -> None:
    """Capture _audit/ screenshots including p1_squares (~8.5s)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"
    shots = [
        ("p-2-squares.png", 390, 844, "light", 8.5),
        ("d-2-squares.png", 1280, 720, "light", 8.5),
        ("p-9-cut.png", 390, 844, "light", 39.6),
        ("d-9-cut.png", 1280, 720, "light", 39.6),
        ("k-9-cut.png", 1280, 720, "dark", 39.6),
    ]
    for fname, width, height, theme, t in shots:
        errors: list[str] = []
        closing = [False]
        context = await browser.new_context(
            viewport={"width": width, "height": height},
            color_scheme=theme,
            reduced_motion="no-preference",
            device_scale_factor=1,
        )
        page = await context.new_page()
        try:
            handler = attach_routes_and_errors(context, page, root_resolved, file_cache, errors, fname, closing)
            await context.route("**/*", handler)
            await page.goto(url, wait_until="load", timeout=30000)
            await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.seek)")
            await page.evaluate(f"() => {{ if (window.LearnTheme) window.LearnTheme.setTheme({theme!r}); }}")
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(80)
            await page.screenshot(path=str(out_dir / fname))
        finally:
            closing[0] = True
            await context.close()


async def run_all(root: Path, capture_audit: bool = False) -> list[str]:
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        print(
            "ERROR: playwright is required (pip install playwright && playwright install chromium)",
            file=sys.stderr,
        )
        raise SystemExit(1)

    root_resolved = root.resolve()
    target = root_resolved / PAGE_REL
    if not target.is_file():
        return [f"Missing page: {PAGE_REL}"]

    file_cache: dict[Path, bytes] = {}
    errors: list[str] = []

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            bg_by_theme: dict[str, str] = {}
            for width, height in VIEWPORTS:
                for theme in THEMES:
                    vp_errors, bg = await check_viewport_theme(
                        browser, root_resolved, file_cache, width, height, theme
                    )
                    errors.extend(vp_errors)
                    if width == 1280 and height == 720 and bg:
                        bg_by_theme[theme] = bg

            if "light" in bg_by_theme and "dark" in bg_by_theme and bg_by_theme["light"] == bg_by_theme["dark"]:
                errors.append(
                    f"[theme] light and dark computed body backgrounds are identical: {bg_by_theme['light']}"
                )

            errors.extend(await check_math_and_identity(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
            if capture_audit:
                await capture_audit_screenshots(
                    browser, root_resolved, file_cache, root_resolved / "explainers/ml-motion/_audit"
                )
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/linear-logistic.html.")
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="Root directory of the site (default: repo root).",
    )
    parser.add_argument(
        "--capture-audit",
        action="store_true",
        help="Save _audit/ screenshots including p1_squares (~8.5s).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    args = parse_args(argv)
    errors = asyncio.run(run_all(args.root, capture_audit=args.capture_audit))
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"OK: {PAGE_REL} passed all checks "
        f"(viewports={VIEWPORTS}, themes={THEMES}, dot/curve identity, formula/curve sync, "
        f"negative b minus sign, no stale Part 1 marks, label overlaps, contrast >= 4.5, "
        f"OLS & SSE monotonicity, logistic MLE & bounds & percentages, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
