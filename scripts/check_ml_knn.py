#!/usr/bin/env python3
"""Check explainers/ml-motion/nearest-neighbours.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_knn.py
  python scripts/check_ml_knn.py --root path/to/site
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
PAGE_REL = "explainers/ml-motion/nearest-neighbours.html"
TREE_PAGE_REL = "explainers/ml-motion/decision-tree.html"
LINEAR_PAGE_REL = "explainers/ml-motion/linear-logistic.html"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
VIEWPORTS = (
    (390, 844),
    (1280, 720),
)
THEMES = ("light", "dark")
MAX_CACHE_BYTES = 2 * 1024 * 1024
ODD_KS = (1, 3, 5, 7, 9, 11, 13, 15)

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
WEEKEND_BLOCK_RE = re.compile(r"\bvar\s+WEEKEND_IDS\s*=\s*\{([^}]+)\}")
WEEKEND_ID_RE = re.compile(r"(d\d+)\s*:\s*1")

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

  const pillMap = {
    'stock-pill-text': 'stock-pill-bg',
    'warn-text': 'warn-bg',
    'scale-note-text': 'scale-note-bg',
    'tri-pill-text': 'tri-pill-bg',
    'sp-k-text': 'sp-k-bg',
    'sp-winner-text': 'sp-winner-bg',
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

  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      if (boxesOverlap(labels[i].rect, labels[j].rect)) {
        issues.push(`label overlap: "${labels[i].txt}" vs "${labels[j].txt}"`);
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

  const topGap = br.top - tr.bottom;
  const botGap = sr.bottom - br.bottom;
  if (topGap > 24) {
    issues.push(`large empty gap between stage header and SVG on phone: ${topGap.toFixed(1)}px`);
  }
  if (botGap > 24) {
    issues.push(`large empty gap at bottom of chart card on phone: ${botGap.toFixed(1)}px`);
  }

  const svgRect = svg.getBoundingClientRect();
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const el of svg.querySelectorAll('rect, line, path, circle, text')) {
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


def parse_chapter_dataset(path: Path) -> tuple[int, list[dict], set[str]]:
    text = path.read_text(encoding="utf-8")
    m_stock = STOCK_RE.search(text)
    if not m_stock:
        raise ValueError(f"Could not parse STOCK from {path}")
    stock = int(m_stock.group(1))
    wk_ids: set[str] = set()
    m_wk = WEEKEND_BLOCK_RE.search(text)
    if m_wk:
        wk_ids = set(WEEKEND_ID_RE.findall(m_wk.group(1)))
    rows = []
    for m in RAW_DAY_RE.finditer(text):
        cups = int(m.group(3))
        did = m.group(1)
        rows.append(
            {
                "id": did,
                "temp": float(m.group(2)),
                "cups": cups,
                "soldOut": 1 if cups >= stock else 0,
                "weekend": 1 if did in wk_ids else 0,
            }
        )
    return stock, rows, wk_ids


def compute_knn_ind(
    rows: list[dict],
    star_temp: float,
    star_cloud: float,
    k: int,
    scaling: dict,
) -> dict:
    t_min = float(scaling["tMin"])
    t_span = float(scaling["tMax"]) - t_min
    c_min = float(scaling["cMin"])
    c_span = float(scaling["cMax"]) - c_min
    stx = (star_temp - t_min) / t_span
    scy = (star_cloud - c_min) / c_span

    scored = []
    for r in rows:
        tx = (float(r["temp"]) - t_min) / t_span
        cy = (float(r["cloud"]) - c_min) / c_span
        dt = tx - stx
        dc = cy - scy
        d2 = dt * dt + dc * dc
        scored.append(
            {
                "id": r["id"],
                "soldOut": int(r["soldOut"]),
                "dt": dt,
                "dc": dc,
                "d2": d2,
                "dist": math.sqrt(d2),
            }
        )

    scored.sort(key=lambda item: (round(item["d2"], 14), item["id"]))
    neighbours = scored[:k]
    yes = sum(n["soldOut"] for n in neighbours)
    no = k - yes
    pred = 1 if yes > no else 0
    return {
        "k": k,
        "yes": yes,
        "no": no,
        "pred": pred,
        "predLabel": "Yes" if pred == 1 else "No",
        "neighbours": neighbours,
    }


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
            ("open_cups", 1.8),
            ("not_cups", 4.5),
            ("weekend_coarse", 8.0),
            ("cloud_map", 11.8),
            ("scale_axes", 15.8),
            ("star_lines", 19.5),
            ("distance_formula", 22.8),
            ("k_nearest", 26.8),
            ("majority_vote", 30.8),
            ("sweep_k1", 33.2),
            ("sweep_k15", 38.8),
            ("explore", 41.0),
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
            if width == 1280:
                plot_check = await page.evaluate(
                    """() => {
                      const border = document.getElementById('plot-border');
                      const plotW = border ? border.getBoundingClientRect().width : 0;
                      const sidePanel = document.getElementById('side-panel');
                      const panelVisible = sidePanel ? getComputedStyle(sidePanel).display !== 'none' : false;
                      const hasHowItWorks = Boolean(document.getElementById('sp-intro'))
                        || ((document.querySelector('main')?.textContent || '').toLowerCase().includes('how it works'));
                      return { plotW, panelVisible, hasHowItWorks };
                    }"""
                )
                if plot_check["plotW"] < 450:
                    errors.append(
                        f"[{label} @ {step_label}] desktop map plot too narrow: {plot_check['plotW']:.1f}px (< 450px)"
                    )
                if plot_check["hasHowItWorks"]:
                    errors.append(f"[{label} @ {step_label}] 'How it works' panel should not exist")
                if t < 16.5 and plot_check["panelVisible"]:
                    errors.append(f"[{label} @ {step_label}] side panel should be hidden before vote steps")
                if t >= 16.5 and not plot_check["panelVisible"]:
                    errors.append(f"[{label} @ {step_label}] side panel should be visible during vote/region steps")
                controls_check = await page.evaluate(
                    """() => {
                      const controls = document.querySelector('.mlm-controls');
                      const kSlider = document.getElementById('k-slider');
                      const starReadout = document.getElementById('star-readout');
                      return {
                        flexDir: controls ? getComputedStyle(controls).flexDirection : '',
                        kBottom: kSlider ? kSlider.getBoundingClientRect().bottom : 9999,
                        sBottom: starReadout ? starReadout.getBoundingClientRect().bottom : 9999,
                        vh: window.innerHeight,
                      };
                    }"""
                )
                if controls_check["flexDir"] != "row":
                    errors.append(
                        f"[{label} @ {step_label}] desktop .mlm-controls should be a single horizontal row, got flex-direction={controls_check['flexDir']!r}"
                    )
                if controls_check["kBottom"] > controls_check["vh"] + 2:
                    errors.append(
                        f"[{label} @ {step_label}] #k-slider cut off below viewport: bottom={controls_check['kBottom']:.1f}px > vh={controls_check['vh']}px"
                    )
                if controls_check["sBottom"] > controls_check["vh"] + 2:
                    errors.append(
                        f"[{label} @ {step_label}] #star-readout cut off below viewport: bottom={controls_check['sBottom']:.1f}px > vh={controls_check['vh']}px"
                    )
            if width == 390 and height == 844:
                tops = await page.evaluate(
                    """() => ({
                      stageTop: document.querySelector('.mlm-stage').getBoundingClientRect().top,
                      svgTop: document.getElementById('svg-box').getBoundingClientRect().top,
                    })"""
                )
                phone_stage_tops.append(tops["stageTop"])
                phone_svg_tops.append(tops["svgTop"])
                if step_label in ("open_cups", "distance_formula", "explore"):
                    for item in await page.evaluate(CHECK_PHONE_STAGE_FILL_JS):
                        errors.append(f"[{label} @ {step_label}] {item}")

        if width == 390 and height == 844 and phone_stage_tops:
            stage_drift = max(phone_stage_tops) - min(phone_stage_tops)
            svg_drift = max(phone_svg_tops) - min(phone_svg_tops)
            if stage_drift > 1.5:
                errors.append(f"[{label}] phone layout jump: .mlm-stage top shifted by {stage_drift:.1f}px")
            if svg_drift > 1.5:
                errors.append(f"[{label}] phone layout jump: #svg-box top shifted by {svg_drift:.1f}px")

        # Verify step-specific visual & anti-spoiler checks in light/dark
        step_checks = await page.evaluate(
            """() => {
              const out = [];
              function overlaps(a, b) {
                return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
              }
              function checkPillNoDotOverlap(pillId, label) {
                const pill = document.getElementById(pillId);
                if (!pill) { out.push(`missing #${pillId}`); return; }
                const pr = pill.getBoundingClientRect();
                for (const dot of document.querySelectorAll('#dots-layer circle.dot')) {
                  const dr = dot.getBoundingClientRect();
                  if (overlaps(pr, dr)) {
                    out.push(`${label}: #${pillId} overlaps dot ${dot.getAttribute('data-id')}`);
                  }
                }
              }

              // Step 1: no stock pill collision with dots, no answer spoilers
              const s1 = window.mlTest.seek(1.8);
              checkPillNoDotOverlap('stock-pill-bg', 'open_cups');
              if (s1.formula.dtText !== '—' || s1.formula.dcText !== '—' || s1.formula.distText !== '—') {
                out.push(`open_cups spoiled formula values: ${JSON.stringify(s1.formula)}`);
              }
              const sr1 = (document.getElementById('star-readout')?.textContent || '');
              if (sr1.includes('→') || sr1.includes('Yes') || sr1.includes('No')) {
                out.push(`open_cups spoiled star-readout: "${sr1}"`);
              }

              // Step 3: two clean flat Wknd/Wkdy rows shortly after morph completes (t=6.8)
              const s3 = window.mlTest.seek(6.8);
              const distinctYs = new Set(s3.dots.map(d => d.cy.toFixed(1)));
              if (distinctYs.size !== 2) {
                out.push(`weekend_coarse at t=6.8 expected 2 flat rows, got ${distinctYs.size}`);
              }

              // Step 5: exact 12–38°C scaling span and honest 0.15 x 0.15 unit box labels
              function checkDistortBox(t, expectSq, label) {
                window.mlTest.seek(t);
                const box = document.getElementById('distort-box');
                const lx = document.getElementById('distort-lbl-x')?.textContent || '';
                const ly = document.getElementById('distort-lbl-y')?.textContent || '';
                const bw = parseFloat(box?.getAttribute('width') || '0');
                const bh = parseFloat(box?.getAttribute('height') || '0');
                if ((lx === '0.15' || ly === '0.15') && Math.abs(bw - bh) > 2.0) {
                  out.push(`${label}: unit box labeled 0.15 is not square (${bw.toFixed(1)}x${bh.toFixed(1)}px)`);
                }
                if (expectSq && (lx !== '0.15' || ly !== '0.15' || Math.abs(bw - bh) > 2.0)) {
                  out.push(`${label}: expected squared 0.15 x 0.15 box, got "${lx}" / "${ly}" (${bw.toFixed(1)}x${bh.toFixed(1)}px)`);
                }
                if (!expectSq && (lx !== '3.9°C' || ly !== '15%')) {
                  out.push(`${label}: expected raw equivalent labels 3.9°C / 15%, got "${lx}" / "${ly}"`);
                }
              }
              checkDistortBox(13.5, false, 'scale_axes_raw');
              checkDistortBox(15.1, false, 'scale_axes_mid');
              checkDistortBox(15.8, true, 'scale_axes_settled');
              const snTxt = document.getElementById('scale-note-text')?.textContent || '';
              if (!snTxt.includes('12–38°C')) {
                out.push(`scale_axes note pill missing 12–38°C span: "${snTxt}"`);
              }

              // Step 6: distances only on desktop side panel, orange halo captured
              window.mlTest.seek(19.5);
              const haloBefore = getComputedStyle(document.getElementById('star-halo')).stroke;
              const vc6 = document.getElementById('sp-vote-card');
              if (window.innerWidth >= 720 && vc6 && getComputedStyle(vc6).display !== 'none') {
                out.push('star_lines showed vote card before Step 8');
              }

              // Step 7: both triangle legs visible, pill clears all dots, distances only
              window.mlTest.seek(22.8);
              const hLine = document.getElementById('tri-horiz');
              const vLine = document.getElementById('tri-vert');
              const dx = Math.abs(parseFloat(hLine.getAttribute('x2')) - parseFloat(hLine.getAttribute('x1')));
              const dy = Math.abs(parseFloat(vLine.getAttribute('y2')) - parseFloat(vLine.getAttribute('y1')));
              if (dx < 10 || dy < 10) {
                out.push(`distance_formula triangle leg too small: dx=${dx.toFixed(1)}px dy=${dy.toFixed(1)}px`);
              }
              checkPillNoDotOverlap('tri-pill-bg', 'distance_formula');
              const vc7 = document.getElementById('sp-vote-card');
              if (window.innerWidth >= 720 && vc7 && getComputedStyle(vc7).display !== 'none') {
                out.push('distance_formula showed vote card before Step 8');
              }

              // Step 8: no "Majority wins" yet
              window.mlTest.seek(26.8);
              if (window.innerWidth >= 720) {
                const wt8 = document.getElementById('sp-winner-text')?.textContent || '';
                if (wt8.includes('Majority wins')) {
                  out.push(`k_nearest spoiled "Majority wins" early: "${wt8}"`);
                }
              }

              // Step 9: "Majority wins" shown, star halo stays orange while inner star changes
              window.mlTest.seek(30.8);
              if (window.innerWidth >= 720) {
                const wt9 = document.getElementById('sp-winner-text')?.textContent || '';
                if (!wt9.includes('Majority wins')) {
                  out.push(`majority_vote missing "Majority wins": "${wt9}"`);
                }
              }
              const haloAfter = getComputedStyle(document.getElementById('star-halo')).stroke;
              if (haloAfter !== haloBefore) {
                out.push(`star-halo changed color after Step 9: ${haloBefore} -> ${haloAfter}`);
              }

              // Step 10: K = 1 -> 5 -> 15 pacing
              const sk1 = window.mlTest.seek(33.2);
              const sk5 = window.mlTest.seek(36.0);
              const sk15 = window.mlTest.seek(38.8);
              if (sk1.k !== 1 || sk5.k !== 5 || sk15.k !== 15) {
                out.push(`sweep_k pacing expected 1->5->15, got ${sk1.k}->${sk5.k}->${sk15.k}`);
              }

              // Phone compact top-3 strip visibility (hidden before Step 6, visible from Step 6+)
              const strip = document.getElementById('phone-top3');
              if (!strip) {
                out.push('missing #phone-top3 strip');
              } else if (window.innerWidth < 720) {
                const sr = strip.getBoundingClientRect();
                if (getComputedStyle(strip).display === 'none' || sr.height > 36) {
                  out.push(`phone-top3 strip invalid on narrow screen: display=${getComputedStyle(strip).display} h=${sr.height}`);
                }
                if (!strip.textContent.includes('Top 3:')) {
                  out.push(`phone-top3 missing Top 3 summary during Step 10: "${strip.textContent}"`);
                }
                window.mlTest.seek(1.8);
                if (getComputedStyle(strip).display !== 'none') {
                  out.push(`phone-top3 should be hidden before Step 6 (display=${getComputedStyle(strip).display})`);
                }
              } else if (getComputedStyle(strip).display !== 'none') {
                out.push('phone-top3 strip should be hidden on desktop');
              }

              return out;
            }"""
        )
        for item in step_checks:
            errors.append(f"[{label}] {item}")

        # Verify manual stepping & section jumps land on settled, caption-true frames
        nav_checks = await page.evaluate(
            """() => {
              const out = [];
              const btnNext = document.getElementById('btn-next');
              const btnPrev = document.getElementById('btn-prev');
              const part1 = document.getElementById('part-btn-1');
              const part2 = document.getElementById('part-btn-2');
              const part3 = document.getElementById('part-btn-3');
              const op = (id) => parseFloat(getComputedStyle(document.getElementById(id)).opacity || '0');

              part1.click();
              if (op('dots-layer') < 0.9 || op('stock-layer') < 0.9) {
                out.push(`part-btn-1 landed on blank/faded frame (dots=${op('dots-layer')}, stock=${op('stock-layer')})`);
              }

              btnNext.click(); // Step 2
              if (op('warn-layer') < 0.9) out.push(`Step 2 via Next missing warning pill (opacity=${op('warn-layer')})`);

              btnNext.click(); // Step 3
              const s3 = window.mlTest.snapshot();
              if (new Set(s3.dots.map(d => d.cy.toFixed(1))).size !== 2) {
                out.push('Step 3 via Next did not land on two flat weekend rows');
              }

              btnPrev.click(); // back to Step 2
              if (window.mlTest.snapshot().stepId !== 'not_cups') {
                out.push(`Prev from Step 3 should land on not_cups, got ${window.mlTest.snapshot().stepId}`);
              }

              btnNext.click(); // Step 3
              btnNext.click(); // Step 4
              if ((document.getElementById('top-title')?.textContent || '') !== 'Cloud cover (%)') {
                out.push('Step 4 via Next did not show Cloud cover (%)');
              }

              part2.click(); // Step 6
              if (op('star-layer') < 0.9 || op('lines-layer') < 0.9) {
                out.push(`part-btn-2 landed before star/lines appeared (star=${op('star-layer')}, lines=${op('lines-layer')})`);
              }

              btnNext.click(); // Step 7
              if (op('tri-layer') < 0.9) out.push(`Step 7 via Next missing triangle (opacity=${op('tri-layer')})`);

              btnNext.click(); // Step 8
              if (op('ring-layer') < 0.9 || op('k-lines-layer') < 0.9) {
                out.push(`Step 8 via Next missing circle/lit rays (ring=${op('ring-layer')}, kLines=${op('k-lines-layer')})`);
              }

              btnNext.click(); // Step 9
              if (window.innerWidth >= 720) {
                const wt = document.getElementById('sp-winner-text')?.textContent || '';
                if (!wt.includes('Majority wins')) out.push(`Step 9 via Next missing "Majority wins": "${wt}"`);
              }

              part3.click(); // Step 10 (check inline target opacity since #region-canvas has a 0.18s CSS transition)
              const regOp = parseFloat(document.getElementById('region-canvas').style.opacity || '0');
              if (regOp < 0.9) {
                out.push(`part-btn-3 landed before shaded regions appeared (style.opacity=${regOp})`);
              }

              return out;
            }"""
        )
        for item in nav_checks:
            errors.append(f"[{label}] {item}")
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

    # Check page is NOT linked from catalog.json or index.html
    for rel_ref in ("catalog.json", "index.html"):
        p_ref = root_resolved / rel_ref
        if p_ref.is_file() and "nearest-neighbours" in p_ref.read_text(encoding="utf-8"):
            errors.append(f"[{label}] unexpected reference to nearest-neighbours in {rel_ref}")

    tree_path = root_resolved / TREE_PAGE_REL
    lin_path = root_resolved / LINEAR_PAGE_REL
    if not tree_path.is_file() or not lin_path.is_file():
        return [f"[{label}] missing previous chapter files"]
    tree_stock, tree_days, tree_wk = parse_chapter_dataset(tree_path)
    lin_stock, lin_days, _ = parse_chapter_dataset(lin_path)
    if tree_stock != lin_stock:
        errors.append(f"[{label}] stock mismatch between previous chapters")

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
              const kSlider = document.getElementById('k-slider');
              return {
                snap: s,
                domIds: dots.map(d => d.getAttribute('data-id')),
                kSlider: {
                  min: kSlider.getAttribute('min'),
                  max: kSlider.getAttribute('max'),
                  step: kSlider.getAttribute('step'),
                },
                mainText: (document.querySelector('main')?.innerText || '').toLowerCase(),
              };
            }"""
        )
        base_dots = snap0["snap"]["dots"]
        base_ids = [d["id"] for d in base_dots]
        scaling = snap0["snap"]["scaling"]

        if len(base_dots) != 40:
            errors.append(f"[{label}] expected 40 dots, got {len(base_dots)}")
        if base_ids != snap0["domIds"]:
            errors.append(f"[{label}] snapshot dot ids differ from DOM dot ids at t=0")

        # Exact same dataset, soldOut, and weekend flags as decision-tree.html
        if int(snap0["snap"]["stock"]) != tree_stock:
            errors.append(f"[{label}] stock mismatch: got {snap0['snap']['stock']}, expected {tree_stock}")
        prev_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"], d["weekend"]) for d in tree_days]
        curr_cmp = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"]), int(d["weekend"])) for d in base_dots]
        if curr_cmp != prev_cmp:
            errors.append(f"[{label}] dataset (temp/cups/soldOut/weekend) differs from {TREE_PAGE_REL}")
        lin_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"]) for d in lin_days]
        curr_lin = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"])) for d in base_dots]
        if curr_lin != lin_cmp:
            errors.append(f"[{label}] dataset differs from {LINEAR_PAGE_REL}")

        # Cloud cover example-data label and odd-only K slider
        if "example data" not in snap0["mainText"]:
            errors.append(f"[{label}] missing 'example data' label in visible page text")
        if "odd k avoids ties" not in snap0["mainText"]:
            errors.append(f"[{label}] missing 'odd K avoids ties' hint in visible page text")
        if "no line or tree" in snap0["mainText"]:
            errors.append(f"[{label}] outdated 'No line or tree' phrasing still visible")
        if "lemonade" not in snap0["mainText"]:
            errors.append(f"[{label}] Step 1 should name the lemonade stall")
        if "odd days" in snap0["mainText"]:
            errors.append(f"[{label}] visible copy should use 'unusual days' instead of 'odd days'")
        if "percent" in snap0["mainText"]:
            errors.append(f"[{label}] visible copy should use '%' instead of the word 'percent'")
        page_src = (root_resolved / PAGE_REL).read_text(encoding="utf-8")
        if "--knn-wknd-ring" in page_src:
            errors.append(f"[{label}] unused --knn-wknd-ring custom property should be removed")
        title_texts = await page.evaluate(
            "() => Array.from(document.querySelectorAll('#dots-layer circle.dot title')).map(t => t.textContent)"
        )
        if any(t.startswith("Day ") for t in title_texts):
            errors.append(f"[{label}] dot <title> tooltips should use d01..d40 consistently instead of 'Day NN'")
        if snap0["kSlider"] != {"min": "1", "max": "15", "step": "2"}:
            errors.append(f"[{label}] k-slider must be odd 1..15 step 2, got {snap0['kSlider']}")

        # Arrow-key star nudging when focused on #scene (also moves currentT to explore when before Step 6)
        nudge = await page.evaluate(
            """() => {
              window.mlTest.seek(1.0);
              const before = window.mlTest.snapshot();
              const svg = document.getElementById('scene');
              svg.focus();
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
              const after = window.mlTest.snapshot();
              return { before, after };
            }"""
        )
        if abs(nudge["after"]["star"]["temp"] - (nudge["before"]["star"]["temp"] + 0.5)) > 1e-6:
            errors.append(f"[{label}] ArrowRight while focused on map did not nudge star temp by +0.5")
        if abs(nudge["after"]["star"]["cloud"] - (nudge["before"]["star"]["cloud"] + 2.0)) > 1e-6:
            errors.append(f"[{label}] ArrowUp while focused on map did not nudge star cloud by +2.0")
        if nudge["after"]["t"] < 39.5 - 1e-6:
            errors.append(f"[{label}] interacting before Step 6 did not advance currentT to explore step (got {nudge['after']['t']})")

        # Strict DOM identity across entire timeline (dots never replaced!)
        duration = float(await page.evaluate("() => window.mlTest.duration"))
        for t in (0.0, 2.0, 4.5, 7.5, 11.2, 15.0, 19.0, 22.8, 26.8, 30.8, 35.0, 38.8, duration):
            res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                  const sameDots = dots.length === window.__mlOrigDots.length
                    && dots.every((el, idx) => el === window.__mlOrigDots[idx]);
                  return { ids: s.dots.map(d => d.id), domIds: dots.map(d => d.getAttribute('data-id')), sameDots };
                }""",
                t,
            )
            if res["ids"] != base_ids or res["domIds"] != base_ids or not res["sameDots"]:
                errors.append(f"[{label}] dot identity or ids changed at t={t:.2f}")

        # Independent KNN verification at many star positions and all odd K values
        test_positions = [
            (13.0, 90.0),
            (14.5, 20.0),
            (18.0, 75.0),
            (21.5, 50.0),
            (24.0, 62.0),
            (25.4, 60.0),  # exact odd day d20 (Yes)
            (26.5, 45.0),  # default star
            (27.0, 58.0),
            (28.3, 28.0),  # exact odd day d27 (No)
            (29.5, 40.0),
            (31.0, 82.0),
            (33.5, 25.0),
            (36.0, 12.0),
            (37.0, 85.0),
        ]
        for st, sc in test_positions:
            for k in ODD_KS:
                exp = compute_knn_ind(base_dots, st, sc, k, scaling)
                got = await page.evaluate(
                    "([t, c, k]) => window.mlTest.predictAt(t, c, k)",
                    [st, sc, k],
                )
                got_ids = [n["id"] for n in got["neighbours"]]
                exp_ids = [n["id"] for n in exp["neighbours"]]
                if got["yes"] != exp["yes"] or got["no"] != exp["no"] or got["pred"] != exp["pred"]:
                    errors.append(
                        f"[{label}] vote mismatch at ({st}, {sc}) K={k}: "
                        f"got ({got['yes']},{got['no']},{got['pred']}), expected ({exp['yes']},{exp['no']},{exp['pred']})"
                    )
                if got_ids != exp_ids:
                    errors.append(
                        f"[{label}] neighbour mismatch at ({st}, {sc}) K={k}: got {got_ids}, expected {exp_ids}"
                    )
                if abs(float(got["neighbours"][0]["dist"]) - float(exp["neighbours"][0]["dist"])) > 1e-9:
                    errors.append(
                        f"[{label}] #1 dist mismatch at ({st}, {sc}) K={k}"
                    )

        # Odd-day jaggedness check: K=1 matches odd days, K=15 smooths over them
        for st, sc, odd_pred, smooth_pred, name in (
            (25.4, 60.0, 1, 0, "d20"),
            (28.3, 28.0, 0, 1, "d27"),
        ):
            r1 = await page.evaluate("([t, c]) => window.mlTest.predictAt(t, c, 1)", [st, sc])
            r15 = await page.evaluate("([t, c]) => window.mlTest.predictAt(t, c, 15)", [st, sc])
            if r1["pred"] != odd_pred:
                errors.append(f"[{label}] K=1 failed to follow odd day {name}: got {r1['pred']}, expected {odd_pred}")
            if r15["pred"] != smooth_pred:
                errors.append(f"[{label}] K=15 failed to smooth odd day {name}: got {r15['pred']}, expected {smooth_pred}")

        # Interactive setStar + setK updates live formula and vote without mutating timeline t
        res_ui = await page.evaluate(
            """() => {
              window.mlTest.seek(41.0);
              window.mlTest.setStar(28.3, 28.0);
              const s1 = window.mlTest.setK(1);
              const s15 = window.mlTest.setK(15);
              return { s1, s15 };
            }"""
        )
        if abs(float(res_ui["s1"]["t"]) - 41.0) > 1e-6 or abs(float(res_ui["s15"]["t"]) - 41.0) > 1e-6:
            errors.append(f"[{label}] setStar/setK mutated timeline t")
        if res_ui["s1"]["formula"]["nearestId"] != "d27":
            errors.append(f"[{label}] expected nearestId=d27 at (28.3, 28.0), got {res_ui['s1']['formula']['nearestId']}")
        if res_ui["s1"]["vote"]["predLabel"] != "No" or res_ui["s15"]["vote"]["predLabel"] != "Yes":
            errors.append(f"[{label}] interactive K=1->15 did not flip prediction at d27")
        if res_ui["s1"]["formula"]["distText"] != "0.000":
            errors.append(f"[{label}] expected live formula d=0.000 at exact day d27, got {res_ui['s1']['formula']['distText']}")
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

            errors.extend(await check_math_and_identity(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/nearest-neighbours.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, same 40 dots/soldOut/weekend as earlier chapters, "
        f"independent KNN distances/neighbours/votes across 14 positions x odd K 1..15, "
        f"odd-day K=1 vs K=15 smoothing, label overlaps, contrast >= 4.5, font >= 11px, "
        f"reduced motion, phone stage fill, unlinked from catalog)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
