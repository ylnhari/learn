#!/usr/bin/env python3
"""Check explainers/ml-motion/gradient-boosting.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_boost.py
  python scripts/check_ml_boost.py --root path/to/site
"""

from __future__ import annotations

import argparse
import asyncio
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/gradient-boosting.html"
PREV_PAGES_REL = (
    "explainers/ml-motion/linear-logistic.html",
    "explainers/ml-motion/random-forest.html",
)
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

RAW_DAY_RE = re.compile(
    r"\{\s*id:\s*'(d\d+)'\s*,\s*temp:\s*([\d.]+)\s*,\s*cups:\s*(\d+)\s*\}"
)
STOCK_RE = re.compile(r"\bvar\s+STOCK\s*=\s*(\d+)\s*;")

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

  // SVG effective font-size >= 11px and viewBox clipping.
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

  const pillMap = {
    'bot-prompt-text': 'bot-prompt-layer',
    'stump-left-text': 'stump-left-bg',
    'stump-right-text': 'stump-right-bg',
    'probe-x-tag': 'probe-x-tag-bg',
    'probe-badge-text': 'probe-badge-bg',
  };
  const labels = [];
  for (const el of svg.querySelectorAll('text')) {
    if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt || !isVisible(el)) continue;
    let r = el.getBoundingClientRect();
    const bgId = pillMap[el.id];
    if (bgId && bgId !== 'bot-prompt-layer') {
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

  // 2) Label vs key visible cut/probe lines (skip labels that sit inside opaque pill above line)
  const opaquePillIds = new Set(['bot-prompt-text', 'stump-left-text', 'stump-right-text', 'probe-x-tag', 'probe-badge-text']);
  const lineIds = ['stump-cut-line', 'probe-top-line', 'probe-bot-line'];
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

  for (const lbl of labels) {
    if (opaquePillIds.has(lbl.id)) continue;
    const insetBox = {
      left: lbl.rect.left + 1.5,
      right: lbl.rect.right - 1.5,
      top: lbl.rect.top + 1.5,
      bottom: lbl.rect.bottom - 1.5,
    };
    for (const s of segs) {
      if (segIntersectsBox(s.x1, s.y1, s.x2, s.y2, insetBox)) {
        issues.push(`label-line overlap: "${lbl.txt}" overlaps ${s.name}`);
      }
    }
  }

  return issues;
}
"""

CHECK_PHONE_STAGE_FILL_JS = r"""
() => {
  const issues = [];
  const stage = document.querySelector('.mlm-stage');
  const stageTop = document.querySelector('.mlm-stage-top');
  const svgBox = document.getElementById('svg-box');
  const svg = document.getElementById('scene');
  if (!stage || !stageTop || !svgBox || !svg) {
    return ['missing stage elements'];
  }

  const sr = stage.getBoundingClientRect();
  const tr = stageTop.getBoundingClientRect();
  const br = svgBox.getBoundingClientRect();

  // No large blank gap inside the chart card below or above the SVG.
  const topGap = br.top - tr.bottom;
  const botGap = sr.bottom - br.bottom;
  if (topGap > 24) {
    issues.push(`large empty gap between stage header and SVG on phone: ${topGap.toFixed(1)}px`);
  }
  if (botGap > 24) {
    issues.push(`large empty gap at bottom of chart card on phone: ${botGap.toFixed(1)}px`);
  }

  // Painted visible graphic content should span most of the SVG box height & width.
  const svgRect = svg.getBoundingClientRect();
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const el of svg.querySelectorAll('line, path, circle, text')) {
    if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 0.5 && r.height < 0.5) continue;
    minX = Math.min(minX, r.left);
    maxX = Math.max(maxX, r.right);
    minY = Math.min(minY, r.top);
    maxY = Math.max(maxY, r.bottom);
  }
  if (isFinite(minY) && isFinite(maxY) && svgRect.height > 0) {
    const vertFill = (maxY - minY) / svgRect.height;
    const horizFill = (maxX - minX) / svgRect.width;
    const unusedBottom = svgRect.bottom - maxY;
    if (vertFill < 0.78) {
      issues.push(`SVG vertical content fill too low on phone: ${(vertFill * 100).toFixed(1)}% (< 78%)`);
    }
    if (horizFill < 0.78) {
      issues.push(`SVG horizontal content fill too low on phone: ${(horizFill * 100).toFixed(1)}% (< 78%)`);
    }
    if (unusedBottom > 40) {
      issues.push(`unused empty space below SVG content on phone: ${unusedBottom.toFixed(1)}px (> 40px)`);
    }
  }

  return issues;
}
"""

CHECK_PROBE_BADGE_JS = r"""
() => {
  const badge = document.getElementById('probe-badge-bg');
  if (!badge || getComputedStyle(badge).visibility === 'hidden' || parseFloat(getComputedStyle(badge).opacity) < 0.05) {
    return { hidden: true, dotHits: 0, lineHits: 0 };
  }
  const br = badge.getBoundingClientRect();
  let dotHits = 0;
  for (const dot of document.querySelectorAll('#dots-layer circle.dot')) {
    const dr = dot.getBoundingClientRect();
    const dcx = dr.left + dr.width / 2;
    const dcy = dr.top + dr.height / 2;
    const r = Math.max(dr.width, dr.height) / 2;
    if (dcx + r > br.left && dcx - r < br.right && dcy + r > br.top && dcy - r < br.bottom) {
      dotHits += 1;
    }
  }
  const path = document.getElementById('model-step-path');
  let lineHits = 0;
  if (path && path.getTotalLength) {
    const total = path.getTotalLength();
    const ctm = path.getScreenCTM();
    if (ctm && total > 0) {
      const samples = 240;
      for (let i = 0; i <= samples; i++) {
        const p = path.getPointAtLength((total * i) / samples).matrixTransform(ctm);
        if (p.x > br.left && p.x < br.right && p.y > br.top && p.y < br.bottom) {
          lineHits += 1;
        }
      }
    }
  }
  return { hidden: false, dotHits, lineHits };
}
"""


def resolve_local_file(root: Path, url_path: str) -> Path | None:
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


def parse_chapter_dataset(path: Path) -> tuple[int, list[dict]]:
    text = path.read_text(encoding="utf-8")
    m_stock = STOCK_RE.search(text)
    if not m_stock:
        raise ValueError(f"Could not parse STOCK from {path}")
    stock = int(m_stock.group(1))
    rows = []
    for m in RAW_DAY_RE.finditer(text):
        cups = int(m.group(3))
        rows.append(
            {
                "id": m.group(1),
                "temp": float(m.group(2)),
                "cups": cups,
                "soldOut": 1 if cups >= stock else 0,
            }
        )
    return stock, rows


def exhaustive_best_stump_ind(temps: list[float], residuals: list[float]) -> dict:
    uniq = sorted(set(temps))
    best = None
    for a, b in zip(uniq, uniq[1:]):
        mid = (a + b) / 2.0
        left_r = [r for x, r in zip(temps, residuals) if x <= mid]
        right_r = [r for x, r in zip(temps, residuals) if x > mid]
        if not left_r or not right_r:
            continue
        ml = sum(left_r) / len(left_r)
        mr = sum(right_r) / len(right_r)
        sse = sum((r - ml) ** 2 for r in left_r) + sum((r - mr) ** 2 for r in right_r)
        if best is None or sse < best["stumpSSE"] - 1e-12:
            best = {
                "threshold": mid,
                "leftMean": ml,
                "rightMean": mr,
                "leftCount": len(left_r),
                "rightCount": len(right_r),
                "stumpSSE": sse,
            }
    return best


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

        sample_times = [
            ("intro_flat", 1.8),
            ("r1_bars", 4.5),
            ("r1_drop", 6.5),
            ("r1_fit", 10.2),
            ("r1_slice", 13.0),
            ("r1_shrink", 15.8),
            ("r2_fit", 18.8),
            ("r2_add", 21.6),
            ("r3_fit", 24.8),
            ("r3_add", 27.6),
            ("fast_run", 32.0),
            ("explore", 37.0),
        ]
        phone_stage_tops = []
        phone_svg_tops = []
        for step_label, t in sample_times:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(35)
            for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_CONTRAST_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            if step_label == "explore":
                bc = await page.evaluate(CHECK_PROBE_BADGE_JS)
                if bc["hidden"] or bc["dotHits"] > 0 or bc["lineHits"] > 0:
                    errors.append(f"[{label} @ {step_label}] probe badge overlaps plot content: {bc}")
            if width == 390 and height == 844:
                tops = await page.evaluate(
                    """() => ({
                      stageTop: document.querySelector('.mlm-stage').getBoundingClientRect().top,
                      svgTop: document.getElementById('svg-box').getBoundingClientRect().top,
                    })"""
                )
                phone_stage_tops.append(tops["stageTop"])
                phone_svg_tops.append(tops["svgTop"])
                if step_label in ("intro_flat", "r1_fit", "explore"):
                    for item in await page.evaluate(CHECK_PHONE_STAGE_FILL_JS):
                        errors.append(f"[{label} @ {step_label}] {item}")
        if width == 390 and height == 844 and phone_stage_tops:
            stage_drift = max(phone_stage_tops) - min(phone_stage_tops)
            svg_drift = max(phone_svg_tops) - min(phone_svg_tops)
            if stage_drift > 1.5:
                errors.append(f"[{label}] phone layout jump: .mlm-stage top shifted by {stage_drift:.1f}px across steps")
            if svg_drift > 1.5:
                errors.append(f"[{label}] phone layout jump: #svg-box top shifted by {svg_drift:.1f}px across steps")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors, bg_color


async def check_math_and_controls(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
) -> list[str]:
    label = "invariants"
    errors: list[str] = []
    closing = [False]
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"

    prev_datasets = []
    for rel in PREV_PAGES_REL:
        p = root_resolved / rel
        if not p.is_file():
            return [f"[{label}] missing previous chapter: {rel}"]
        prev_datasets.append((rel, *parse_chapter_dataset(p)))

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

        snap0 = await page.evaluate(
            """() => {
              const s = window.mlTest.seek(0);
              const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
              window.__mlOrigDots = dots;
              return { snap: s, domIds: dots.map(d => d.getAttribute('data-id')) };
            }"""
        )
        base_dots = snap0["snap"]["dots"]
        base_ids = [d["id"] for d in base_dots]
        if len(base_dots) != 40:
            errors.append(f"[{label}] expected 40 dots, got {len(base_dots)}")
        if base_ids != snap0["domIds"]:
            errors.append(f"[{label}] snapshot dot ids differ from DOM dot ids")

        # 1) Exact same 40 days & STOCK as earlier chapters
        curr_cmp = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"])) for d in base_dots]
        for rel, prev_stock, prev_days in prev_datasets:
            if int(snap0["snap"]["stock"]) != prev_stock:
                errors.append(f"[{label}] stock mismatch vs {rel}: got {snap0['snap']['stock']}, expected {prev_stock}")
            prev_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"]) for d in prev_days]
            if curr_cmp != prev_cmp:
                errors.append(f"[{label}] dataset differs from {rel}")

        # 2) Strict DOM dot identity across timeline
        duration = float(await page.evaluate("() => window.mlTest.duration"))
        for t in (0.0, 4.5, 6.5, 10.2, 13.0, 15.8, 18.8, 21.6, 24.8, 27.6, 32.0, duration):
            ok = await page.evaluate(
                """(t) => {
                  window.mlTest.seek(t);
                  const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                  return dots.length === window.__mlOrigDots.length
                    && dots.every((el, idx) => el === window.__mlOrigDots[idx]);
                }""",
                t,
            )
            if not ok:
                errors.append(f"[{label}] DOM dot identity changed at t={t:.2f}")

        # 3) Independent exhaustive best stump verification, prediction sum, and monotone SSE
        lr = float(snap0["snap"]["learningRate"])
        if abs(lr - 0.5) > 1e-12:
            errors.append(f"[{label}] expected learningRate=0.5, got {lr}")

        temps = [float(d["temp"]) for d in base_dots]
        cups = [float(d["cups"]) for d in base_dots]
        exp_base = sum(cups) / len(cups)
        if abs(float(snap0["snap"]["basePred"]) - exp_base) > 1e-9:
            errors.append(f"[{label}] basePred mismatch: got {snap0['snap']['basePred']}, expected {exp_base}")

        rounds = snap0["snap"]["rounds"]
        if len(rounds) != 31:
            errors.append(f"[{label}] expected 31 round snapshots (0..30), got {len(rounds)}")

        running_preds = [exp_base for _ in cups]
        prev_sse = sum((y - p) ** 2 for y, p in zip(cups, running_preds))
        if abs(float(rounds[0]["newSSE"]) - prev_sse) > 1e-6:
            errors.append(f"[{label}] round 0 SSE mismatch: got {rounds[0]['newSSE']}, expected {prev_sse}")

        for r_idx in range(1, min(len(rounds), 31)):
            rec = rounds[r_idx]
            cur_res = [y - p for y, p in zip(cups, running_preds)]
            best = exhaustive_best_stump_ind(temps, cur_res)

            if abs(float(rec["threshold"]) - best["threshold"]) > 1e-6:
                errors.append(
                    f"[{label}] round {r_idx} threshold mismatch: got {rec['threshold']}, "
                    f"expected exhaustive best {best['threshold']}"
                )
            if abs(float(rec["leftMean"]) - best["leftMean"]) > 1e-6:
                errors.append(f"[{label}] round {r_idx} leftMean mismatch: got {rec['leftMean']}, expected {best['leftMean']}")
            if abs(float(rec["rightMean"]) - best["rightMean"]) > 1e-6:
                errors.append(f"[{label}] round {r_idx} rightMean mismatch: got {rec['rightMean']}, expected {best['rightMean']}")
            if abs(float(rec["stumpSSE"]) - best["stumpSSE"]) > 1e-6:
                errors.append(f"[{label}] round {r_idx} stumpSSE mismatch: got {rec['stumpSSE']}, expected {best['stumpSSE']}")
            if int(rec["leftCount"]) != best["leftCount"] or int(rec["rightCount"]) != best["rightCount"]:
                errors.append(f"[{label}] round {r_idx} leaf count mismatch")

            # Predictions equal base + sum(0.5 * stump_k)
            for i, x in enumerate(temps):
                running_preds[i] += lr * (best["leftMean"] if x <= best["threshold"] else best["rightMean"])
                if abs(float(rec["newPreds"][i]) - running_preds[i]) > 1e-6:
                    errors.append(f"[{label}] round {r_idx} pred[{i}] mismatch: got {rec['newPreds'][i]}, expected {running_preds[i]}")
                exp_r = cups[i] - running_preds[i]
                if abs(float(rec["newRes"][i]) - exp_r) > 1e-6:
                    errors.append(f"[{label}] round {r_idx} res[{i}] mismatch")

            new_sse = sum((y - p) ** 2 for y, p in zip(cups, running_preds))
            if abs(float(rec["newSSE"]) - new_sse) > 1e-5:
                errors.append(f"[{label}] round {r_idx} newSSE mismatch: got {rec['newSSE']}, expected {new_sse}")
            if new_sse > prev_sse + 1e-9:
                errors.append(f"[{label}] round {r_idx} SSE rose: {prev_sse:.4f} -> {new_sse:.4f}")
            prev_sse = new_sse

        # 4) Verify interactive Rounds slider (0..30) and Temp slider (14..36)
        for r_val in (0, 1, 3, 15, 30):
            res = await page.evaluate(
                """(rVal) => {
                  const rs = document.getElementById('round-slider');
                  rs.value = String(rVal);
                  rs.dispatchEvent(new Event('input', { bubbles: true }));
                  const topBars = Array.from(document.querySelectorAll('#top-bars-layer line.top-bar'));
                  const botBars = Array.from(document.querySelectorAll('#bot-bars-layer line.bot-bar'));
                  const barSignMismatches = [];
                  for (let i = 0; i < Math.min(topBars.length, botBars.length); i++) {
                    const tc = topBars[i].getAttribute('stroke');
                    const bc = botBars[i].getAttribute('stroke');
                    if (tc !== bc) barSignMismatches.push({ i, tc, bc });
                  }
                  return {
                    snap: window.mlTest.snapshot(),
                    roundTxt: (document.getElementById('round-val').textContent || '').trim(),
                    topNote: (document.getElementById('top-note').textContent || '').trim(),
                    botTitle: (document.getElementById('bot-title').textContent || '').trim(),
                    botNote: (document.getElementById('bot-note').textContent || '').trim(),
                    stumpOpacity: parseFloat(getComputedStyle(document.getElementById('stump-layer')).opacity || '0'),
                    barSignMismatches,
                    formulaTxt: (document.getElementById('formula-display').textContent || '').replace(/\\s+/g, ' ').trim(),
                  };
                }""",
                r_val,
            )
            if int(res["snap"]["round"]) != r_val:
                errors.append(f"[{label}] round slider did not set round={r_val}: got {res['snap']['round']}")
            if not res["roundTxt"].startswith(f"{r_val} /"):
                errors.append(f"[{label}] unexpected round label for r={r_val}: {res['roundTxt']!r}")
            if "Round " in res["topNote"]:
                errors.append(f"[{label}] duplicate 'Round ' readout in top-note at r={r_val}: {res['topNote']!r}")
            if res["botTitle"] != f"Leftover misses (after R{r_val})":
                errors.append(f"[{label}] unexpected bot-title at r={r_val}: {res['botTitle']!r}")
            if res["stumpOpacity"] > 0.05:
                errors.append(f"[{label}] expected stump-layer faded out at manual r={r_val}, opacity={res['stumpOpacity']}")
            if res["barSignMismatches"]:
                errors.append(f"[{label}] top/bottom bar color flip at manual r={r_val}: {res['barSignMismatches'][:3]}")
            if "new guess = old guess + 0.5" not in res["formulaTxt"] or "small tree" not in res["formulaTxt"]:
                errors.append(f"[{label}] unexpected formula text: {res['formulaTxt']!r}")
            pv = res["snap"]["probeValues"]
            if abs((float(pv["oldGuess"]) + 0.5 * float(pv["treeVal"])) - float(pv["newGuess"])) > 1e-9:
                errors.append(f"[{label}] formula values inconsistent at r={r_val}: {pv}")

        # 5) Verify cut-label rounding on every round 1..30 against every 0.2C slider stop
        for r_val in range(1, 31):
            note = await page.evaluate(
                """(rVal) => {
                  window.mlTest.setRound(rVal);
                  return (document.getElementById('bot-note').textContent || '').trim();
                }""",
                r_val,
            )
            m_cut = re.search(r"([\d.]+)\u00b0", note)
            if not m_cut:
                errors.append(f"[{label}] missing cut temperature in bot-note at r={r_val}: {note!r}")
                continue
            shown = float(m_cut.group(1))
            exact = float(rounds[r_val]["threshold"])
            if abs(shown - round(exact, 2)) > 1e-9:
                errors.append(f"[{label}] cut label mismatch at r={r_val}: shown={m_cut.group(1)} exact={exact}")
            for stop_i in range(0, 111):
                stop_t = round(14.0 + 0.2 * stop_i, 1)
                if (stop_t <= shown) != (stop_t <= exact):
                    errors.append(
                        f"[{label}] cut label <= disagrees with exact threshold at r={r_val}, temp={stop_t:.1f}: "
                        f"shown={m_cut.group(1)} exact={exact}"
                    )

        # 6) Verify wording, legend swatches, fit/slice/shrink sync, faint probe, and independent pill clearance
        wording = await page.evaluate(
            """() => {
              const meterLbl = (document.querySelector('.mlm-meter-label').textContent || '').trim();
              const hasSolidSwatch = Boolean(document.querySelector('.mlm-legend .mlm-legend-solid'));
              const hasDashedSwatch = Boolean(document.querySelector('.mlm-legend .mlm-legend-dashed'));
              const hasSliceSwatch = Boolean(document.querySelector('.mlm-legend .mlm-legend-slice'));
              const s1 = window.mlTest.seek(1.0);
              const s2 = window.mlTest.seek(4.5);
              const botPrompt2 = (document.getElementById('bot-prompt-text').textContent || '').trim();
              const s3 = window.mlTest.seek(6.5);
              const s4 = window.mlTest.seek(10.2);
              const s4RoundVal = (document.getElementById('round-val').textContent || '').trim();
              const s4TopNote = (document.getElementById('top-note').textContent || '').trim();
              const s4BotNote = (document.getElementById('bot-note').textContent || '').trim();
              const s4Badge = (document.getElementById('probe-badge-text').textContent || '').trim();
              const s4GhostOp = parseFloat(getComputedStyle(document.getElementById('stump-ghost-path')).opacity || '0');
              const s4SliceOp = parseFloat(getComputedStyle(document.getElementById('stump-slice-path')).opacity || '0');
              const s5 = window.mlTest.seek(13.0);
              const s5BotNote = (document.getElementById('bot-note').textContent || '').trim();
              const s5GhostOp = parseFloat(getComputedStyle(document.getElementById('stump-ghost-path')).opacity || '0');
              const s5SliceOp = parseFloat(getComputedStyle(document.getElementById('stump-slice-path')).opacity || '0');
              const s5SliceStroke = getComputedStyle(document.getElementById('stump-slice-path')).stroke;
              const s5GuessStroke = getComputedStyle(document.getElementById('model-step-path')).stroke;
              const s6 = window.mlTest.seek(15.8);
              const s6StumpOp = parseFloat(getComputedStyle(document.getElementById('stump-layer')).opacity || '0');
              const s6BotTitle = (document.getElementById('bot-title').textContent || '').trim();
              const s7 = window.mlTest.seek(18.8);
              const s7RoundVal = (document.getElementById('round-val').textContent || '').trim();
              const s7TopNote = (document.getElementById('top-note').textContent || '').trim();
              const s7GhostOp = parseFloat(getComputedStyle(document.getElementById('stump-ghost-path')).opacity || '0');
              const s7SliceOp = parseFloat(getComputedStyle(document.getElementById('stump-slice-path')).opacity || '0');
              const s9 = window.mlTest.seek(24.8);
              const s9RoundVal = (document.getElementById('round-val').textContent || '').trim();
              const s9TopNote = (document.getElementById('top-note').textContent || '').trim();
              const s9GhostOp = parseFloat(getComputedStyle(document.getElementById('stump-ghost-path')).opacity || '0');
              const s9SliceOp = parseFloat(getComputedStyle(document.getElementById('stump-slice-path')).opacity || '0');
              const s11 = window.mlTest.seek(32.0);
              const s11StumpOp = parseFloat(getComputedStyle(document.getElementById('stump-layer')).opacity || '0');
              const s12 = window.mlTest.seek(37.0);
              const s12TopNote = (document.getElementById('top-note').textContent || '').trim();
              const s12StumpOp = parseFloat(getComputedStyle(document.getElementById('stump-layer')).opacity || '0');
              return {
                meterLbl, hasSolidSwatch, hasDashedSwatch, hasSliceSwatch,
                c1: s1.caption, botPrompt2, c4: s4.caption, c5: s5.caption, c12: s12.caption,
                s1, s2, s3,
                s4, s4RoundVal, s4TopNote, s4BotNote, s4Badge, s4GhostOp, s4SliceOp,
                s5, s5BotNote, s5GhostOp, s5SliceOp, s5SliceStroke, s5GuessStroke,
                s6, s6StumpOp, s6BotTitle,
                s7, s7RoundVal, s7TopNote, s7GhostOp, s7SliceOp,
                s9, s9RoundVal, s9TopNote, s9GhostOp, s9SliceOp,
                s11StumpOp, s12TopNote, s12StumpOp,
              };
            }"""
        )
        if wording["meterLbl"] != "Squared miss":
            errors.append(f"[{label}] expected meter label 'Squared miss', got {wording['meterLbl']!r}")
        if not wording["hasSolidSwatch"] or not wording["hasDashedSwatch"] or not wording["hasSliceSwatch"]:
            errors.append(f"[{label}] legend must distinguish solid Guess, dashed Full tree, and Slice swatches")
        if wording["c1"] != "Start with one flat guess: the average, 61.5 cups.":
            errors.append(f"[{label}] unexpected Step 1 caption: {wording['c1']!r}")
        if "gradient step" not in wording["botPrompt2"].lower():
            errors.append(f"[{label}] Step 2 should tie gradient to the bars: got {wording['botPrompt2']!r}")
        if wording["s1"]["probeVisible"] or wording["s2"]["probeVisible"] or wording["s3"]["probeVisible"]:
            errors.append(f"[{label}] probe should stay hidden before Step 4")
        if "29.0\u00b0C" not in wording["c4"] or "Temp" not in wording["c4"]:
            errors.append(f"[{label}] Step 4 caption should explain the 29.0°C Temp probe line: got {wording['c4']!r}")
        if wording["c5"] != "Take half (0.5) so we don't overshoot; add it to the line.":
            errors.append(f"[{label}] unexpected Step 5 caption: {wording['c5']!r}")
        if "no test days" not in wording["c12"].lower() or "hugs noise" in wording["c12"].lower() or "try 6" in wording["c12"].lower():
            errors.append(f"[{label}] Step 12 caption must match the shown training miss without unsupported overfitting claim: {wording['c12']!r}")
        if wording["s4"]["formula"]["tempText"] != "29.0\u00b0C":
            errors.append(f"[{label}] expected val-temp '29.0°C', got {wording['s4']['formula']['tempText']!r}")
        for key, exp_slider in (("s4", 0), ("s7", 1), ("s9", 2)):
            st = wording[key]
            if int(st["sliderRound"]) != exp_slider or not wording[f"{key}RoundVal"].startswith(f"{exp_slider} /"):
                errors.append(f"[{label}] {key} sliderRound expected {exp_slider}, got {st['sliderRound']} / {wording[f'{key}RoundVal']!r}")
            if "Round " in wording[f"{key}TopNote"]:
                errors.append(f"[{label}] {key} top-note should drop 'Round r / 30': got {wording[f'{key}TopNote']!r}")
            if st["formula"]["treeKeyText"] != "tree":
                errors.append(f"[{label}] {key} should show full 'tree' chip until slice step, got {st['formula']['treeKeyText']!r}")
            exp_tree_num = float(st["probeValues"]["treeVal"])
            shown_tree_num = float(st["formula"]["treeText"].replace("\u2212", "-").replace("+", ""))
            if abs(shown_tree_num - exp_tree_num) > 0.11:
                errors.append(f"[{label}] {key} tree chip value {st['formula']['treeText']!r} != full treeVal {exp_tree_num:.2f}")
            if st["formula"]["newText"] != "\u2014":
                errors.append(f"[{label}] {key} fit step should show pending '\u2014' instead of contradicting arithmetic (got new={st['formula']['newText']!r}, old={st['formula']['oldText']!r})")
            if wording[f"{key}GhostOp"] < 0.5 or wording[f"{key}SliceOp"] > 0.05:
                errors.append(f"[{label}] {key} fit step must draw dashed full tree (ghost={wording[f'{key}GhostOp']}) and hide solid slice (slice={wording[f'{key}SliceOp']})")
            if not st["probeVisible"] or st["probeFull"]:
                errors.append(f"[{label}] {key} should show faint guide probe (visible=True, full=False)")
        if wording["s4Badge"] != "":
            errors.append(f"[{label}] Step 4 faint probe should not show text badge, got {wording['s4Badge']!r}")
        if not wording["s4BotNote"].startswith("cut \u2264 "):
            errors.append(f"[{label}] Step 4 bot-note should show 'cut ≤ …°?', got {wording['s4BotNote']!r}")
        if wording["s5"]["formula"]["treeKeyText"] != "0.5\u00d7tree":
            errors.append(f"[{label}] Step 5 should switch chip to '0.5×tree', got {wording['s5']['formula']['treeKeyText']!r}")
        s5_pv = wording["s5"]["probeValues"]
        s5_new_shown = float(wording["s5"]["formula"]["newText"].replace("\u2212", "-"))
        if abs(s5_new_shown - (float(s5_pv["oldGuess"]) + 0.5 * float(s5_pv["treeVal"]))) > 0.11:
            errors.append(f"[{label}] Step 5 new chip {wording['s5']['formula']['newText']!r} disagrees with formula {s5_pv}")
        if wording["s5GhostOp"] < 0.5 or wording["s5SliceOp"] < 0.5:
            errors.append(f"[{label}] Step 5 must show both dashed full tree and solid slice (ghost={wording['s5GhostOp']}, slice={wording['s5SliceOp']})")
        if wording["s5SliceStroke"] == wording["s5GuessStroke"]:
            errors.append(f"[{label}] Step 5 solid slice stroke ({wording['s5SliceStroke']}) must differ from solid Guess stroke ({wording['s5GuessStroke']})")
        if "Tree slice" not in wording["s5BotNote"]:
            errors.append(f"[{label}] Step 5 bot-note should include 'Tree slice', got {wording['s5BotNote']!r}")
        if wording["s6StumpOp"] > 0.05:
            errors.append(f"[{label}] Step 6 should fade stumpLayer out as shrink completes, opacity={wording['s6StumpOp']}")
        if wording["s6BotTitle"] != "Leftover misses (after R1)":
            errors.append(f"[{label}] Step 6 bot-title expected 'Leftover misses (after R1)', got {wording['s6BotTitle']!r}")
        if wording["s11StumpOp"] > 0.05 or wording["s12StumpOp"] > 0.05:
            errors.append(f"[{label}] fast_run/explore should keep finished stump faded out")
        if "Round " in wording["s12TopNote"]:
            errors.append(f"[{label}] explore top-note should drop 'Round r / 30': got {wording['s12TopNote']!r}")

        # Verify probe badge stays clear of data dots and the step line
        await page.evaluate("() => window.mlTest.seek(37.0)")
        bc_explore = await page.evaluate(CHECK_PROBE_BADGE_JS)
        if bc_explore["hidden"] or bc_explore["dotHits"] > 0 or bc_explore["lineHits"] > 0:
            errors.append(f"[{label}] Step 12 probe badge overlaps plot content: {bc_explore}")

        # Verify independent pill visibility when probe sits inside one stump half
        pill_ind = await page.evaluate(
            """() => {
              window.mlTest.setTemp(18.0);
              window.mlTest.seek(10.2);
              const lVis1 = getComputedStyle(document.getElementById('stump-left-text')).visibility === 'visible';
              const rVis1 = getComputedStyle(document.getElementById('stump-right-text')).visibility === 'visible';
              window.mlTest.setTemp(31.0);
              window.mlTest.seek(10.2);
              const lVis2 = getComputedStyle(document.getElementById('stump-left-text')).visibility === 'visible';
              const rVis2 = getComputedStyle(document.getElementById('stump-right-text')).visibility === 'visible';
              window.mlTest.setTemp(29.0);
              return { lVis1, rVis1, lVis2, rVis2 };
            }"""
        )
        if not pill_ind["rVis1"] or not pill_ind["lVis2"]:
            errors.append(f"[{label}] stump pills not checked independently under probe: {pill_ind}")

        for t_val in (16.0, 25.4, 29.0, 34.0):
            res = await page.evaluate(
                """(tVal) => {
                  const ts = document.getElementById('temp-slider');
                  ts.value = String(tVal);
                  ts.dispatchEvent(new Event('input', { bubbles: true }));
                  return window.mlTest.snapshot();
                }""",
                t_val,
            )
            if abs(float(res["probeTemp"]) - t_val) > 1e-6:
                errors.append(f"[{label}] temp slider did not set probeTemp={t_val}: got {res['probeTemp']}")
            if not res["probeVisible"]:
                errors.append(f"[{label}] probe should be visible after moving temp slider")
            pv = res["probeValues"]
            if abs((float(pv["oldGuess"]) + 0.5 * float(pv["treeVal"])) - float(pv["newGuess"])) > 1e-9:
                errors.append(f"[{label}] formula values inconsistent at temp={t_val}: {pv}")
            bc_t = await page.evaluate(CHECK_PROBE_BADGE_JS)
            if bc_t["hidden"] or bc_t["dotHits"] > 0 or bc_t["lineHits"] > 0:
                errors.append(f"[{label}] probe badge overlaps plot content at temp={t_val}: {bc_t}")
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


async def run_all(root: Path) -> list[str]:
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

            errors.extend(await check_math_and_controls(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/gradient-boosting.html.")
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="Root directory of the site (default: repo root).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    args = parse_args(argv)
    errors = asyncio.run(run_all(args.root))
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"OK: {PAGE_REL} passed all checks "
        f"(viewports={VIEWPORTS}, themes={THEMES}, same 40 days as earlier chapters, "
        f"30 exhaustive best stumps, predictions = base + sum, monotone SSE, "
        f"label overlaps, contrast >= 4.5, font >= 11px, reduced motion, phone stage fill)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
