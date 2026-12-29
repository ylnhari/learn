#!/usr/bin/env python3
"""Check explainers/ml-motion/decision-tree.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_tree.py
  python scripts/check_ml_tree.py --root path/to/site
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
PAGE_REL = "explainers/ml-motion/decision-tree.html"
PREV_PAGE_REL = "explainers/ml-motion/linear-logistic.html"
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
    's-cut-label': 's-cut-label-bg',
    'sweep-cut-text': 'sweep-cut-bg',
    'badge-cool-text': 'badge-cool-bg',
    'badge-warm-text': 'badge-warm-bg',
    'badge-wknd-text': 'badge-wknd-bg',
    'badge-wkdy-text': 'badge-wkdy-bg',
    'br1-cool-text': 'br1-cool-bg',
    'br1-warm-text': 'br1-warm-bg',
    'br2-wknd-text': 'br2-wknd-bg',
    'br2-wkdy-text': 'br2-wkdy-bg',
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

  // 2) Label vs key visible vertical/horizontal cut lines
  const lineIds = ['s-cut-h', 's-cut-v', 'sweep-v-line'];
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


def group_stats_ind(rows: list[dict]) -> dict:
    n = len(rows)
    yes = sum(int(r["soldOut"]) for r in rows)
    no = n - yes
    if n == 0:
        return {"n": 0, "yes": 0, "no": 0, "gini": 0.0, "pred": 0, "mistakes": 0}
    py = yes / n
    pn = no / n
    gini = 1.0 - py * py - pn * pn
    pred = 1 if yes > no else 0
    mistakes = no if pred == 1 else yes
    return {
        "n": n,
        "yes": yes,
        "no": no,
        "pYes": py,
        "pNo": pn,
        "gini": gini,
        "pred": pred,
        "mistakes": mistakes,
        "predPct": round((py if pred == 1 else pn) * 100),
    }


def eval_split_ind(left: list[dict], right: list[dict]) -> dict:
    n = len(left) + len(right)
    sl = group_stats_ind(left)
    sr = group_stats_ind(right)
    wg = (sl["n"] / n) * sl["gini"] + (sr["n"] / n) * sr["gini"]
    return {
        "left": left,
        "right": right,
        "leftStats": sl,
        "rightStats": sr,
        "weightedGini": wg,
        "mistakes": sl["mistakes"] + sr["mistakes"],
    }


def exhaustive_best_split_ind(rows: list[dict]) -> dict:
    best = None
    uniq_temps = sorted({float(r["temp"]) for r in rows})
    for a, b in zip(uniq_temps, uniq_temps[1:]):
        mid = (a + b) / 2.0
        left = [r for r in rows if float(r["temp"]) <= mid]
        right = [r for r in rows if float(r["temp"]) > mid]
        cand = eval_split_ind(left, right)
        cand["feature"] = "temp"
        cand["threshold"] = mid
        if best is None or cand["weightedGini"] < best["weightedGini"] - 1e-12:
            best = cand

    wk_left = [r for r in rows if int(r["weekend"]) == 1]
    wk_right = [r for r in rows if int(r["weekend"]) == 0]
    if wk_left and wk_right:
        cand_w = eval_split_ind(wk_left, wk_right)
        cand_w["feature"] = "weekend"
        cand_w["threshold"] = 0.5
        if best is None or cand_w["weightedGini"] < best["weightedGini"] - 1e-12:
            best = cand_w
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
            ("p1_scurve", 1.5),
            ("p1_sweep_mid", 6.2),
            ("p1_stop", 12.0),
            ("p1_branch1_mid", 14.7),
            ("p1_branch1", 17.5),
            ("p2_weekend", 21.5),
            ("p2_split2_mid", 24.3),
            ("p2_split2", 26.5),
            ("p2_walk_mid", 28.5),
            ("p2_walk", 31.5),
        ]
        for step_label, t in sample_times:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(40)
            for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_CONTRAST_JS):
                errors.append(f"[{label} @ {step_label}] {item}")

            # Formula card value and meter value must always match exactly
            sync_chk = await page.evaluate(
                """() => ({
                  valGini: (document.getElementById('val-gini').textContent || '').trim(),
                  giniNum: (document.getElementById('gini-num').textContent || '').trim(),
                })"""
            )
            if sync_chk["valGini"] != sync_chk["giniNum"]:
                errors.append(
                    f"[{label} @ {step_label}] formula card gini {sync_chk['valGini']!r} "
                    f"!= meter gini {sync_chk['giniNum']!r}"
                )

            if step_label == "p1_branch1_mid":
                b1_issues = await page.evaluate(
                    """() => {
                      const issues = [];
                      const coolBox = document.getElementById('box-cool').getBoundingClientRect();
                      const warmBox = document.getElementById('box-warm').getBoundingClientRect();
                      const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                      for (let i = 0; i < dots.length; i++) {
                        const a = dots[i];
                        const ar = a.getBoundingClientRect();
                        const inCool = ar.left >= coolBox.left - 1 && ar.right <= coolBox.right + 1 && ar.top >= coolBox.top - 1 && ar.bottom <= coolBox.bottom + 1;
                        const inWarm = ar.left >= warmBox.left - 1 && ar.right <= warmBox.right + 1 && ar.top >= warmBox.top - 1 && ar.bottom <= warmBox.bottom + 1;
                        if (!inCool && !inWarm) {
                          issues.push(`dot ${a.getAttribute('data-id')} outside Cooler/Warmer box at t=14.7`);
                        }
                        const ax = parseFloat(a.getAttribute('cx') || '0');
                        const ay = parseFloat(a.getAttribute('cy') || '0');
                        const ra = parseFloat(a.getAttribute('r') || '0');
                        for (let j = i + 1; j < dots.length; j++) {
                          const b = dots[j];
                          const rb = parseFloat(b.getAttribute('r') || '0');
                          const dist = Math.hypot(
                            parseFloat(b.getAttribute('cx') || '0') - ax,
                            parseFloat(b.getAttribute('cy') || '0') - ay
                          );
                          if (dist < ra + rb - 0.5) {
                            issues.push(`dot overlap at t=14.7: ${a.getAttribute('data-id')} vs ${b.getAttribute('data-id')} (dist=${dist.toFixed(2)} < ${(ra + rb).toFixed(2)})`);
                          }
                        }
                      }
                      return issues;
                    }"""
                )
                for item in b1_issues:
                    errors.append(f"[{label} @ {step_label}] {item}")

            if step_label == "p2_split2_mid":
                s2_issues = await page.evaluate(
                    """() => {
                      const issues = [];
                      const wkndBox = document.getElementById('box-wknd').getBoundingClientRect();
                      const wkdyBox = document.getElementById('box-wkdy').getBoundingClientRect();
                      const coolBox = document.getElementById('box-cool').getBoundingClientRect();
                      const pills = ['br2-wknd-bg', 'br2-wkdy-bg']
                        .map((id) => document.getElementById(id))
                        .filter((el) => el && getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity) > 0.05)
                        .map((el) => ({ id: el.id, r: el.getBoundingClientRect() }));
                      const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                      for (const d of dots) {
                        const dr = d.getBoundingClientRect();
                        const inLeaf = (dr.left >= coolBox.left - 1 && dr.right <= coolBox.right + 1 && dr.top >= coolBox.top - 1 && dr.bottom <= coolBox.bottom + 1)
                          || (dr.left >= wkndBox.left - 1 && dr.right <= wkndBox.right + 1 && dr.top >= wkndBox.top - 1 && dr.bottom <= wkndBox.bottom + 1)
                          || (dr.left >= wkdyBox.left - 1 && dr.right <= wkdyBox.right + 1 && dr.top >= wkdyBox.top - 1 && dr.bottom <= wkdyBox.bottom + 1);
                        if (!inLeaf) {
                          issues.push(`dot ${d.getAttribute('data-id')} floating outside leaves at t=24.3`);
                        }
                        for (const p of pills) {
                          if (dr.left < p.r.right && dr.right > p.r.left && dr.top < p.r.bottom && dr.bottom > p.r.top) {
                            issues.push(`dot ${d.getAttribute('data-id')} collides with ${p.id} at t=24.3`);
                          }
                        }
                      }
                      return issues;
                    }"""
                )
                for item in s2_issues:
                    errors.append(f"[{label} @ {step_label}] {item}")

            if step_label == "p2_weekend":
                ring_issues = await page.evaluate(
                    """() => {
                      const issues = [];
                      const rings = Array.from(document.querySelectorAll('#wknd-rings-layer circle.wknd-ring')).filter((el) => {
                        return getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity) > 0.05;
                      });
                      const warmBox = document.getElementById('box-warm').getBoundingClientRect();
                      const coolBox = document.getElementById('box-cool').getBoundingClientRect();
                      for (let i = 0; i < rings.length; i++) {
                        const a = rings[i];
                        const ra = parseFloat(a.getAttribute('r') || '0') + parseFloat(a.getAttribute('stroke-width') || '0') / 2;
                        const ax = parseFloat(a.getAttribute('cx') || '0');
                        const ay = parseFloat(a.getAttribute('cy') || '0');
                        const ar = a.getBoundingClientRect();
                        const container = (ar.left >= warmBox.left - 2 && ar.right <= warmBox.right + 2 && ar.top >= warmBox.top - 2 && ar.bottom <= warmBox.bottom + 2)
                          ? warmBox
                          : ((ar.left >= coolBox.left - 2 && ar.right <= coolBox.right + 2 && ar.top >= coolBox.top - 2 && ar.bottom <= coolBox.bottom + 2) ? coolBox : null);
                        if (!container) {
                          issues.push(`wknd-ring ${a.getAttribute('data-id')} outside box border`);
                        }
                        for (let j = i + 1; j < rings.length; j++) {
                          const b = rings[j];
                          const rb = parseFloat(b.getAttribute('r') || '0') + parseFloat(b.getAttribute('stroke-width') || '0') / 2;
                          const dist = Math.hypot(
                            parseFloat(b.getAttribute('cx') || '0') - ax,
                            parseFloat(b.getAttribute('cy') || '0') - ay
                          );
                          if (dist < ra + rb - 0.1) {
                            issues.push(`wknd-ring overlap: ${a.getAttribute('data-id')} vs ${b.getAttribute('data-id')} (dist=${dist.toFixed(2)} < ${(ra + rb).toFixed(2)})`);
                          }
                        }
                      }
                      return issues;
                    }"""
                )
                for item in ring_issues:
                    errors.append(f"[{label} @ {step_label}] {item}")

            if step_label == "p1_branch1" and width == 1280:
                pill_texts = await page.evaluate(
                    """() => ({
                      root: (document.getElementById('root-title').textContent || '').trim(),
                      cool: (document.getElementById('br1-cool-text').textContent || '').trim(),
                      warm: (document.getElementById('br1-warm-text').textContent || '').trim(),
                    })"""
                )
                if not pill_texts["root"].startswith("Warmer than") or "26.4°C?" not in pill_texts["root"]:
                    errors.append(f"[{label} @ {step_label}] unexpected root question: {pill_texts['root']!r}")
                if pill_texts["cool"] != "≤ 26.4°C" or pill_texts["warm"] != "above 26.4°C":
                    errors.append(f"[{label} @ {step_label}] unexpected desktop branch pills: {pill_texts}")

            if width == 390 and height == 844 and step_label == "p2_walk":
                try_bottom = await page.evaluate(
                    "() => { const el = document.getElementById('try-row'); return el.hidden ? 0 : el.getBoundingClientRect().bottom; }"
                )
                if try_bottom > height + 2:
                    errors.append(f"[{label} @ {step_label}] #try-row bottom {try_bottom:.1f}px exceeds {height}px viewport")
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

    prev_path = root_resolved / PREV_PAGE_REL
    if not prev_path.is_file():
        return [f"[{label}] missing previous chapter: {PREV_PAGE_REL}"]
    prev_stock, prev_days = parse_chapter_dataset(prev_path)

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
            errors.append(f"[{label}] snapshot dot ids differ from DOM dot ids at t=0")

        # Verify exact same dataset and stock threshold as linear-logistic.html
        if int(snap0["snap"]["stock"]) != prev_stock:
            errors.append(f"[{label}] stock mismatch: got {snap0['snap']['stock']}, expected {prev_stock}")
        prev_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"]) for d in prev_days]
        curr_cmp = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"])) for d in base_dots]
        if curr_cmp != prev_cmp:
            errors.append(f"[{label}] dataset differs from {PREV_PAGE_REL}")

        # Verify strict DOM identity across the entire timeline
        duration = float(await page.evaluate("() => window.mlTest.duration"))
        check_times = [0.0, 2.0, 4.0, 6.2, 9.9, 12.0, 14.5, 17.5, 20.5, 23.0, 26.5, 29.0, 31.5, duration]
        for t in check_times:
            res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                  const sameDots = dots.length === window.__mlOrigDots.length
                    && dots.every((el, idx) => el === window.__mlOrigDots[idx]);
                  return {
                    ids: s.dots.map(d => d.id),
                    domIds: dots.map(d => d.getAttribute('data-id')),
                    sameDots,
                  };
                }""",
                t,
            )
            if res["ids"] != base_ids or res["domIds"] != base_ids or not res["sameDots"]:
                errors.append(f"[{label}] dot identity or ids changed at t={t:.2f}")

        # Exhaustive independent Gini split search verification
        tree = snap0["snap"]["tree"]
        root_best = exhaustive_best_split_ind(base_dots)
        s1 = tree["split1"]
        if s1["feature"] != root_best["feature"] or abs(float(s1["threshold"]) - float(root_best["threshold"])) > 1e-6:
            errors.append(
                f"[{label}] split1 mismatch: got ({s1['feature']}, {s1['threshold']}), "
                f"expected exhaustive best ({root_best['feature']}, {root_best['threshold']})"
            )
        if abs(float(s1["weightedGini"]) - float(root_best["weightedGini"])) > 1e-9:
            errors.append(
                f"[{label}] split1 weightedGini mismatch: got {s1['weightedGini']}, expected {root_best['weightedGini']}"
            )

        warm_best = exhaustive_best_split_ind(root_best["right"])
        s2 = tree["split2"]
        if s2["feature"] != warm_best["feature"] or abs(float(s2["threshold"]) - float(warm_best["threshold"])) > 1e-6:
            errors.append(
                f"[{label}] split2 mismatch: got ({s2['feature']}, {s2['threshold']}), "
                f"expected exhaustive best ({warm_best['feature']}, {warm_best['threshold']})"
            )
        if abs(float(s2["weightedGini"]) - float(warm_best["weightedGini"])) > 1e-9:
            errors.append(
                f"[{label}] split2 weightedGini mismatch: got {s2['weightedGini']}, expected {warm_best['weightedGini']}"
            )
        if not (float(warm_best["weightedGini"]) < float(tree["warm"]["gini"])):
            errors.append(f"[{label}] split2 did not reduce Gini of warm box")

        # Box counts add up exactly
        root = tree["root"]
        cool = tree["cool"]
        warm = tree["warm"]
        wknd = tree["wknd"]
        wkdy = tree["wkdy"]
        for name, a, b, parent in (
            ("split1", cool, warm, root),
            ("split2", wknd, wkdy, warm),
        ):
            if a["n"] + b["n"] != parent["n"]:
                errors.append(f"[{label}] {name} total count mismatch: {a['n']}+{b['n']} != {parent['n']}")
            if a["yes"] + b["yes"] != parent["yes"]:
                errors.append(f"[{label}] {name} yes count mismatch: {a['yes']}+{b['yes']} != {parent['yes']}")
            if a["no"] + b["no"] != parent["no"]:
                errors.append(f"[{label}] {name} no count mismatch: {a['no']}+{b['no']} != {parent['no']}")
        if cool["n"] + wknd["n"] + wkdy["n"] != 40:
            errors.append(f"[{label}] leaf counts do not sum to 40")

        # Check live dot box membership at settled tree
        snap_final = await page.evaluate("() => window.mlTest.seek(31.5)")
        box_counts = {"cool": 0, "wknd": 0, "wkdy": 0}
        for d in snap_final["dots"]:
            if d["box"] in box_counts:
                box_counts[d["box"]] += 1
        if box_counts != {"cool": cool["n"], "wknd": wknd["n"], "wkdy": wkdy["n"]}:
            errors.append(f"[{label}] settled dot box counts mismatch: {box_counts}")

        # Verify percent symbols appear in formula bar, leaf badges, and interactive readout
        pct_check = await page.evaluate(
            """() => {
              window.mlTest.seek(31.5);
              return {
                valYes: (document.getElementById('val-yes').textContent || '').trim(),
                valNo: (document.getElementById('val-no').textContent || '').trim(),
                badgeCool: (document.getElementById('badge-cool-text').textContent || '').trim(),
                badgeWknd: (document.getElementById('badge-wknd-text').textContent || '').trim(),
                badgeWkdy: (document.getElementById('badge-wkdy-text').textContent || '').trim(),
                tryReadout: (document.getElementById('try-readout').textContent || '').trim(),
              };
            }"""
        )
        for field_name, txt in pct_check.items():
            if not PCT_RE.search(txt):
                errors.append(f"[{label}] missing '%' symbol in {field_name}: {txt!r}")

        # Verify UI/a11y/wording invariants added during review
        ui_check = await page.evaluate(
            """() => {
              const out = {};
              const playBtn = document.getElementById('btn-play');
              out.playAriaLabel = playBtn ? playBtn.getAttribute('aria-label') : null;
              const sliderLbl = document.querySelector('label[for="temp-slider"]');
              out.sliderLabel = sliderLbl ? (sliderLbl.textContent || '').trim() : '';
              const dots = document.getElementById('dots-layer');
              const pills2 = document.getElementById('branch-pills-2');
              out.pills2AboveDots = Boolean(dots && pills2 && (dots.compareDocumentPosition(pills2) & Node.DOCUMENT_POSITION_FOLLOWING));
              const mainText = (document.querySelector('main')?.innerText || '');
              out.hasWordPercent = /\\bpercent\\b/i.test(mainText);

              window.mlTest.seek(0.0);
              out.t0Caption = (document.getElementById('caption').textContent || '').trim();
              out.t0Note = (document.getElementById('stage-note').textContent || '').trim();
              out.t0MissHidden = document.getElementById('legend-miss').hidden;
              out.t0MissRings = Array.from(document.querySelectorAll('#miss-rings-layer circle.miss-ring'))
                .filter((el) => getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity) > 0.05).length;
              out.t0FormulaYes = (document.getElementById('formula-yes-tok').textContent || '').trim();
              out.t0FormulaNo = (document.getElementById('formula-no-tok').textContent || '').trim();
              out.t0ValueText = document.getElementById('gini-bar').getAttribute('aria-valuetext') || '';

              window.mlTest.seek(6.2);
              out.t6MissHidden = document.getElementById('legend-miss').hidden;
              out.t6BarLabel = (document.getElementById('gini-bar-label').textContent || '').trim();
              out.t6WeightedHidden = document.getElementById('formula-weighted').hidden;
              out.t6LeftCounts = (document.getElementById('sw-left-counts').textContent || '').trim();
              out.t6RightCounts = (document.getElementById('sw-right-counts').textContent || '').trim();

              window.mlTest.seek(12.0);
              out.t12Caption = (document.getElementById('caption').textContent || '').trim();
              out.t12MissRings = Array.from(document.querySelectorAll('#miss-rings-layer circle.miss-ring'))
                .filter((el) => getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity) > 0.05).length;

              window.mlTest.seek(17.5);
              out.t17MissHidden = document.getElementById('legend-miss').hidden;
              out.t17BarLabel = (document.getElementById('gini-bar-label').textContent || '').trim();
              out.t17WeightedHidden = document.getElementById('formula-weighted').hidden;

              window.mlTest.seek(21.5);
              out.t21Note = (document.getElementById('stage-note').textContent || '').trim();
              out.t21FormulaYes = (document.getElementById('formula-yes-tok').textContent || '').trim();
              out.t21FormulaNo = (document.getElementById('formula-no-tok').textContent || '').trim();

              window.mlTest.seek(23.2);
              const pills2Visible = ['br2-wknd-bg', 'br2-wkdy-bg']
                .filter((id) => {
                  const el = document.getElementById(id);
                  return el && getComputedStyle(el).visibility !== 'hidden' && parseFloat(getComputedStyle(el).opacity) > 0.05;
                }).length;
              out.t23Pills2Visible = pills2Visible;

              window.mlTest.seek(26.5);
              out.t26WeightedHidden = document.getElementById('formula-weighted').hidden;

              window.mlTest.seek(27.0);
              const rootRect = document.getElementById('box-root');
              const walkerDot = document.getElementById('walker-dot');
              out.walkerStartCy = parseFloat(walkerDot.getAttribute('cy') || '0');
              out.rootBottomY = parseFloat(rootRect.getAttribute('y') || '0') + parseFloat(rootRect.getAttribute('height') || '0');

              window.mlTest.seek(28.5);
              out.t28BarLabel = (document.getElementById('gini-bar-label').textContent || '').trim();
              out.t28WeightedHidden = document.getElementById('formula-weighted').hidden;
              out.t28Readout = (document.getElementById('try-readout').textContent || '').trim();

              window.mlTest.seek(31.5);
              out.t31BarLabel = (document.getElementById('gini-bar-label').textContent || '').trim();
              out.t31Readout = (document.getElementById('try-readout').textContent || '').trim();
              out.t31ValueText = document.getElementById('gini-bar').getAttribute('aria-valuetext') || '';

              // Verify weighted chips reappear when toggling weighted -> single -> weighted
              window.mlTest.seek(17.5);
              out.t17ReturnP1Hidden = document.getElementById('chip-p1').hidden;
              out.t17ReturnP2Hidden = document.getElementById('chip-p2').hidden;
              return out;
            }"""
        )
        if ui_check["playAriaLabel"] is not None:
            errors.append(f"[{label}] #btn-play should not hardcode aria-label (got {ui_check['playAriaLabel']!r})")
        if ui_check["sliderLabel"] != "New day (°C):":
            errors.append(f"[{label}] slider label mismatch: got {ui_check['sliderLabel']!r}")
        if not ui_check["pills2AboveDots"]:
            errors.append(f"[{label}] #branch-pills-2 must be painted after #dots-layer")
        if ui_check["hasWordPercent"]:
            errors.append(f"[{label}] visible page text uses word 'percent' instead of '%'")
        if "4 mistakes" not in ui_check["t0Caption"] or "probabilities" not in ui_check["t0Caption"]:
            errors.append(f"[{label}] opening caption should show 4 mistakes and frame probability fit: {ui_check['t0Caption']!r}")
        if ui_check["t0MissRings"] != 4:
            errors.append(f"[{label}] expected 4 visible red mistake rings on opening S-curve, got {ui_check['t0MissRings']}")
        if ui_check["t12MissRings"] != 3 or "3 mistakes" not in ui_check["t12Caption"] or "vs. 4" not in ui_check["t12Caption"]:
            errors.append(f"[{label}] best-cut step should show 3 red rings and compare vs. 4: rings={ui_check['t12MissRings']}, caption={ui_check['t12Caption']!r}")
        if "70+ cups = sold out" not in ui_check["t0Note"]:
            errors.append(f"[{label}] step 1 stage-note missing '70+ cups = sold out': {ui_check['t0Note']!r}")
        if ui_check["t0MissHidden"] or ui_check["t6MissHidden"] or not ui_check["t17MissHidden"]:
            errors.append(f"[{label}] #legend-miss visibility mismatch (should show on S-curve and sweep, hide on tree): {ui_check}")
        if ui_check["t6WeightedHidden"] or ui_check["t17WeightedHidden"] or ui_check["t26WeightedHidden"] or ui_check["t28WeightedHidden"]:
            errors.append(f"[{label}] weighted Gini formula should be visible on multi-box steps")
        if ui_check["t17ReturnP1Hidden"] or ui_check["t17ReturnP2Hidden"]:
            errors.append(f"[{label}] weighted formula chips did not reappear after switching back from single-group mode")
        if ui_check["t23Pills2Visible"] != 0:
            errors.append(f"[{label}] #branch-pills-2 should stay hidden during mid-flight dot drop (t=23.2), saw {ui_check['t23Pills2Visible']}")
        if ui_check["t0FormulaYes"] != "0.425" or ui_check["t0FormulaNo"] != "0.575":
            errors.append(f"[{label}] t=0 live squared shares mismatch: {ui_check['t0FormulaYes']}, {ui_check['t0FormulaNo']}")
        if ui_check["t21FormulaYes"] != "0.889" or ui_check["t21FormulaNo"] != "0.111":
            errors.append(f"[{label}] t=21.5 live squared shares mismatch: {ui_check['t21FormulaYes']}, {ui_check['t21FormulaNo']}")
        if not re.fullmatch(r"0\.\d{3} of 0\.500", ui_check["t0ValueText"]):
            errors.append(f"[{label}] #gini-bar aria-valuetext malformed at t=0: {ui_check['t0ValueText']!r}")
        if not re.fullmatch(r"0\.\d{3} of 0\.500", ui_check["t31ValueText"]):
            errors.append(f"[{label}] #gini-bar aria-valuetext malformed at t=31.5: {ui_check['t31ValueText']!r}")
        if ui_check["t6BarLabel"] != "Avg Gini" or ui_check["t17BarLabel"] != "Avg Gini":
            errors.append(f"[{label}] weighted Gini bar should be labeled 'Avg Gini': t6={ui_check['t6BarLabel']!r}, t17={ui_check['t17BarLabel']!r}")
        for sw_txt in (ui_check["t6LeftCounts"], ui_check["t6RightCounts"]):
            if not re.fullmatch(r"\d+ Yes, \d+ No", sw_txt):
                errors.append(f"[{label}] sweep count order should be 'Yes, No', got {sw_txt!r}")
        if "Add weekend" in ui_check["t21Note"] or "95% No" not in ui_check["t21Note"]:
            errors.append(f"[{label}] step 5 stage-note should report cooler purity instead of duplicating legend: {ui_check['t21Note']!r}")
        if abs(float(ui_check["walkerStartCy"]) - float(ui_check["rootBottomY"])) > 0.5:
            errors.append(f"[{label}] walker should start at root bottom ({ui_check['rootBottomY']}), got cy={ui_check['walkerStartCy']}")
        if ui_check["t28BarLabel"] != "Tree Gini" or "Yes" in ui_check["t28Readout"] or "No" in ui_check["t28Readout"]:
            errors.append(f"[{label}] mid-walk should label 'Tree Gini' and hide answer: label={ui_check['t28BarLabel']!r}, readout={ui_check['t28Readout']!r}")
        if ui_check["t31BarLabel"] != "Leaf Gini" or "15/15" not in ui_check["t31Readout"] or "100%" not in ui_check["t31Readout"]:
            errors.append(f"[{label}] arrived walk should label 'Leaf Gini' and show '15/15, 100%': label={ui_check['t31BarLabel']!r}, readout={ui_check['t31Readout']!r}")

        # Verify interactive temperature slider + weekend switch walk to expected leaves
        walk_cases = [
            (20.0, 1, "cool", "No"),
            (20.0, 0, "cool", "No"),
            (27.5, 1, "wknd", "Yes"),
            (27.5, 0, "wkdy", "No"),
            (32.0, 1, "wknd", "Yes"),
        ]
        for temp, is_wknd, exp_leaf, exp_pred in walk_cases:
            res = await page.evaluate(
                """([temp, isWknd]) => {
                  window.mlTest.seek(31.5);
                  const slider = document.getElementById('temp-slider');
                  slider.value = String(temp);
                  slider.dispatchEvent(new Event('input', { bubbles: true }));
                  document.getElementById(isWknd ? 'btn-wknd' : 'btn-wkdy').click();
                  return {
                    snap: window.mlTest.snapshot(),
                    readout: (document.getElementById('try-readout').textContent || '').trim(),
                  };
                }""",
                [temp, is_wknd],
            )
            w = res["snap"]["walker"]
            if w["leafId"] != exp_leaf or w["prediction"] != exp_pred:
                errors.append(
                    f"[{label}] walker mismatch for ({temp}, wknd={is_wknd}): "
                    f"got ({w['leafId']}, {w['prediction']}), expected ({exp_leaf}, {exp_pred})"
                )
            if "%" not in res["readout"]:
                errors.append(f"[{label}] walker readout missing '%' for ({temp}, wknd={is_wknd}): {res['readout']!r}")
            if abs(float(res["snap"]["t"]) - 31.5) > 1e-6:
                errors.append(f"[{label}] interactive walker mutated currentT from 31.5 to {res['snap']['t']}")

        # Verify sweeping cut Gini matches formula at sample sweep times
        for t in (5.0, 6.2, 8.0, 9.9, 12.0):
            sw = (await page.evaluate("(t) => window.mlTest.seek(t)", t))["sweep"]
            cut_t = float(sw["cutTemp"])
            left = [r for r in base_dots if float(r["temp"]) <= cut_t]
            right = [r for r in base_dots if float(r["temp"]) > cut_t]
            ind = eval_split_ind(left, right)
            if abs(float(sw["weightedGini"]) - float(ind["weightedGini"])) > 1e-6:
                errors.append(f"[{label}] sweep Gini mismatch at t={t:.1f}: got {sw['weightedGini']}, expected {ind['weightedGini']}")
            if int(sw["mistakes"]) != int(ind["mistakes"]):
                errors.append(f"[{label}] sweep mistakes mismatch at t={t:.1f}: got {sw['mistakes']}, expected {ind['mistakes']}")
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

        # Step 1 under reduced motion must show the full opening S-curve, not a faded frame
        rm_checks = await page.evaluate(
            """() => {
              const op = (id) => {
                const el = document.getElementById(id);
                if (!el) return 0;
                const cs = getComputedStyle(el);
                return cs.visibility === 'hidden' || cs.display === 'none' ? 0 : parseFloat(cs.opacity);
              };
              const res = {
                s1Curve: op('scurve-layer'),
                s1Zones: op('zones-layer'),
                s1CutLbl: op('s-cut-label-layer'),
                s1ProbTicks: op('y-prob-ticks'),
              };
              // Step 2 (sweep) and Step 3 (best cut) must also be at full opacity
              document.getElementById('btn-next').click();
              res.s2Sweep = op('sweep-line-layer');
              document.getElementById('btn-next').click();
              res.s3Sweep = op('sweep-line-layer');
              res.s3Locked = window.mlTest.snapshot().sweep.locked;
              // Part 1 button must return to visible opening S-curve
              document.getElementById('part-btn-1').click();
              res.p1ReturnCurve = op('scurve-layer');
              return res;
            }"""
        )
        for key in ("s1Curve", "s1Zones", "s1CutLbl", "s1ProbTicks", "s2Sweep", "s3Sweep", "p1ReturnCurve"):
            if float(rm_checks[key]) < 0.99:
                errors.append(f"[{label}] reduced-motion layer {key} not fully visible: opacity={rm_checks[key]}")
        if not rm_checks["s3Locked"]:
            errors.append(f"[{label}] reduced-motion Step 3 did not land on locked best cut")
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

            errors.extend(await check_math_and_identity(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/decision-tree.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, same 40 dots/data as previous chapter, "
        f"exhaustive best Gini splits, box counts add up, label overlaps, contrast >= 4.5, "
        f"font >= 11px, percent symbols, interactive walker, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
