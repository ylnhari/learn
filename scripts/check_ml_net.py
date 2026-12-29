#!/usr/bin/env python3
"""Check explainers/ml-motion/neural-network.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_net.py
  python scripts/check_ml_net.py --root path/to/site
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
PAGE_REL = "explainers/ml-motion/neural-network.html"
PREV_PAGE_REL = "explainers/ml-motion/k-means.html"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
VIEWPORTS = (
    (390, 844),
    (1280, 720),
)
THEMES = ("light", "dark")
MAX_CACHE_BYTES = 2 * 1024 * 1024
EPS = 1e-12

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
CLOUD_RE = re.compile(r"(d\d+)\s*:\s*(\d+)")
CLOUD_BLOCK_RE = re.compile(r"var\s+CLOUD_COVER\s*=\s*\{([^}]+)\}")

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
  function isVisible(el, stopSvg) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
        return false;
      }
      if (cur === stopSvg) break;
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
  for (const svgId of ['scene', 'net-svg']) {
    const svg = document.getElementById(svgId);
    if (!svg) continue;
    const labels = [];
    for (const el of svg.querySelectorAll('text')) {
      if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt || !isVisible(el, svg)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      labels.push({ txt, rect: r });
    }
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        if (boxesOverlap(labels[i].rect, labels[j].rect)) {
          issues.push(`${svgId} label overlap: "${labels[i].txt}" vs "${labels[j].txt}"`);
        }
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


def parse_prev_dataset(path: Path) -> tuple[int, list[dict]]:
    text = path.read_text(encoding="utf-8")
    m_stock = STOCK_RE.search(text)
    if not m_stock:
        raise ValueError(f"Could not parse STOCK from {path}")
    stock = int(m_stock.group(1))
    m_cloud = CLOUD_BLOCK_RE.search(text)
    if not m_cloud:
        raise ValueError(f"Could not parse CLOUD_COVER from {path}")
    clouds = {m.group(1): int(m.group(2)) for m in CLOUD_RE.finditer(m_cloud.group(1))}
    rows = []
    for m in RAW_DAY_RE.finditer(text):
        did = m.group(1)
        temp = float(m.group(2))
        cups = int(m.group(3))
        cloud = clouds[did]
        rows.append(
            {
                "id": did,
                "temp": temp,
                "cups": cups,
                "cloud": cloud,
                "origSoldOut": 1 if cups >= stock else 0,
            }
        )
    return stock, rows


def sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    ez = math.exp(z)
    return ez / (1.0 + ez)


def forward_ind(params: dict, tx: float, cy: float) -> tuple[list[float], float]:
    h = []
    for j in range(3):
        n = params["h"][j]
        h.append(sigmoid(n["w1"] * tx + n["w2"] * cy + n["b"]))
    out = params["out"]
    z = out["v"][0] * h[0] + out["v"][1] * h[1] + out["v"][2] * h[2] + out["b"]
    return h, sigmoid(z)


def eval_net_ind(params: dict, days: list[dict]) -> tuple[float, int, float]:
    loss_sum = 0.0
    mistakes = 0
    for d in days:
        _h, p = forward_ind(params, float(d["tx"]), float(d["cy"]))
        pc = max(EPS, min(1.0 - EPS, p))
        y = int(d["soldOut"])
        loss_sum += -(y * math.log(pc) + (1 - y) * math.log(1.0 - pc))
        pred = 1 if p >= 0.5 else 0
        if pred != y:
            mistakes += 1
    n = len(days)
    return loss_sum / n, mistakes, (n - mistakes) / n


def eval_single_ind(single: dict, days: list[dict]) -> tuple[float, int, float]:
    loss_sum = 0.0
    mistakes = 0
    for d in days:
        p = sigmoid(single["w1"] * float(d["tx"]) + single["w2"] * float(d["cy"]) + single["b"])
        pc = max(EPS, min(1.0 - EPS, p))
        y = int(d["soldOut"])
        loss_sum += -(y * math.log(pc) + (1 - y) * math.log(1.0 - pc))
        pred = 1 if p >= 0.5 else 0
        if pred != y:
            mistakes += 1
    n = len(days)
    return loss_sum / n, mistakes, (n - mistakes) / n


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
            ("intro", 1.5),
            ("one_neuron", 5.0),
            ("train_mid", 11.3),
            ("h1_line", 17.3),
            ("h2_line", 20.3),
            ("h3_line", 23.3),
            ("mix_out", 26.9),
            ("explore", 31.0),
        ]
        for step_label, t in sample_times:
            snap = await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(40)
            for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_CONTRAST_JS):
                errors.append(f"[{label} @ {step_label}] {item}")

            if width == 1280 and height == 720 and step_label == "explore":
                plot_w = float(snap["geometry"]["plotW"])
                if plot_w < 450:
                    errors.append(f"[{label}] map plotW={plot_w:.1f}px < 450px")
                ctrl_bottom = await page.evaluate(
                    "() => document.querySelector('.mlm-controls').getBoundingClientRect().bottom"
                )
                if ctrl_bottom > height + 2:
                    errors.append(f"[{label}] controls bottom {ctrl_bottom:.1f}px exceeds {height}px viewport")

            # Reader-audit checks: probe pill & chip match formula.out, scaling is labeled,
            # and H2/H3 captions match actual trained weights and side shading.
            if step_label in ("one_neuron", "train_mid", "h1_line", "h2_line", "h3_line", "mix_out", "explore"):
                dom_probe = await page.evaluate(
                    """() => ({
                        pill: (document.getElementById('probe-label-text') || {}).textContent || '',
                        chip: (document.getElementById('probe-chip') || {}).textContent || '',
                        eqNote: (document.getElementById('eq-note') || {}).textContent || '',
                        netCap: (document.getElementById('net-in-cap') || {}).textContent || ''
                    })"""
                )
                m_pill = re.search(r"(\d+%)", dom_probe["pill"])
                m_chip = re.search(r"(\d+%)", dom_probe["chip"])
                formula_out = snap["formula"]["out"]
                sel = snap["selectedNeuron"]
                if sel == "single":
                    exp_p = float(snap["probe"]["singleP"])
                elif sel in ("h0", "h1", "h2"):
                    exp_p = float(snap["probe"]["h"][int(sel[1])])
                else:
                    exp_p = float(snap["probe"]["out"])
                exp_pct = f"{math.floor(exp_p * 100.0 + 0.5)}%"
                if formula_out != exp_pct:
                    errors.append(
                        f"[{label} @ {step_label}] formula.out={formula_out!r} != {sel} value {exp_pct!r}"
                    )
                if not m_pill or m_pill.group(1) != formula_out:
                    errors.append(
                        f"[{label} @ {step_label}] probe pill {dom_probe['pill']!r} != formula.out {formula_out!r}"
                    )
                if not m_chip or m_chip.group(1) != formula_out:
                    errors.append(
                        f"[{label} @ {step_label}] probe chip {dom_probe['chip']!r} != formula.out {formula_out!r}"
                    )
                if "0\u20131" not in dom_probe["eqNote"] or "0\u20131" not in dom_probe["netCap"]:
                    errors.append(
                        f"[{label} @ {step_label}] missing 0–1 input scaling label (eqNote={dom_probe['eqNote']!r}, netCap={dom_probe['netCap']!r})"
                    )
                if sel in ("single", "h0", "h1", "h2") and "(\u00b0C\u221212)/26" not in dom_probe["eqNote"]:
                    errors.append(
                        f"[{label} @ {step_label}] missing explicit temp scaling formula in eqNote={dom_probe['eqNote']!r}"
                    )

            if step_label == "h2_line":
                h2 = snap["params"]["h"][1]
                h2_hot_clear = forward_ind(snap["params"], 0.90, 0.10)[0][1]
                h2_cool_cloudy = forward_ind(snap["params"], 0.20, 0.80)[0][1]
                cap_l = snap["caption"].lower()
                if not (h2["w1"] < 0 and h2["w2"] > 0):
                    errors.append(f"[{label} @ h2_line] unexpected H2 weights: w1={h2['w1']}, w2={h2['w2']}")
                if not (h2_hot_clear < 0.5 and h2_cool_cloudy > 0.5):
                    errors.append(
                        f"[{label} @ h2_line] H2 orientation mismatch: hot-clear={h2_hot_clear:.3f}, cool-cloudy={h2_cool_cloudy:.3f}"
                    )
                if "not too hot & clear" in cap_l or "cool" not in cap_l or "cloudy" not in cap_l:
                    errors.append(f"[{label} @ h2_line] H2 caption contradicts weights: {snap['caption']!r}")

            if step_label == "h3_line":
                h3 = snap["params"]["h"][2]
                v3 = float(snap["params"]["out"]["v"][2])
                h3_warm = forward_ind(snap["params"], 0.72, 0.42)[0][2]
                h3_cold = forward_ind(snap["params"], 0.15, 0.50)[0][2]
                cap_l = snap["caption"].lower()
                if not (h3["w1"] < 0 and v3 < 0):
                    errors.append(f"[{label} @ h3_line] unexpected H3 weights: w1={h3['w1']}, v3={v3}")
                if not (h3_warm < 0.5 and h3_cold > 0.5):
                    errors.append(
                        f"[{label} @ h3_line] H3 orientation mismatch: warm={h3_warm:.3f}, cold={h3_cold:.3f}"
                    )
                if "above cold" in cap_l or "cold" not in cap_l or "subtract" not in cap_l:
                    errors.append(f"[{label} @ h3_line] H3 caption contradicts weights: {snap['caption']!r}")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors, bg_color


async def check_math_and_determinism(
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
    prev_stock, prev_days = parse_prev_dataset(prev_path)

    async def load_snapshot() -> dict:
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
            await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.snapshot)")
            snap = await page.evaluate("() => window.mlTest.seek(31.0)")

            # Interactive checks: train step slider, neuron selection, probe
            s_mid = await page.evaluate("() => window.mlTest.setTrainStep(400)")
            if int(s_mid["trainStep"]) != 400:
                errors.append(f"[{label}] setTrainStep(400) returned {s_mid['trainStep']}")
            s_h1 = await page.evaluate("() => window.mlTest.selectNeuron('h1')")
            if s_h1["selectedNeuron"] != "h1":
                errors.append(f"[{label}] selectNeuron('h1') returned {s_h1['selectedNeuron']}")
            cap_h1 = s_h1["caption"].lower()
            if "mistake" in cap_h1:
                errors.append(f"[{label}] stale mistake caption after scrubbing Train and selecting H2: {s_h1['caption']!r}")
            exp_eff = "subtracted" if float(s_h1["params"]["out"]["v"][1]) < 0 else "added"
            if "H2" not in s_h1["caption"] or exp_eff not in cap_h1:
                errors.append(
                    f"[{label}] manual-mode H2 caption mismatch ({exp_eff}): {s_h1['caption']!r}"
                )
            h1_dom = await page.evaluate(
                """() => ({
                    pill: (document.getElementById('probe-label-text') || {}).textContent || '',
                    chip: (document.getElementById('probe-chip') || {}).textContent || ''
                })"""
            )
            h1_pct = f"{math.floor(float(s_h1['probe']['h'][1]) * 100.0 + 0.5)}%"
            m_h1_pill = re.search(r"(\d+%)", h1_dom["pill"])
            m_h1_chip = re.search(r"(\d+%)", h1_dom["chip"])
            if (
                s_h1["formula"]["out"] != h1_pct
                or not m_h1_pill
                or m_h1_pill.group(1) != h1_pct
                or not m_h1_chip
                or m_h1_chip.group(1) != h1_pct
            ):
                errors.append(
                    f"[{label}] manual-mode H2 probe mismatch: expected {h1_pct}, got formula={s_h1['formula']['out']!r}, pill={h1_dom['pill']!r}, chip={h1_dom['chip']!r}"
                )
            s_probe = await page.evaluate("() => window.mlTest.setProbe(0.75, 0.40)")
            h_ind, p_ind = forward_ind(s_probe["params"], 0.75, 0.40)
            if abs(float(s_probe["probe"]["out"]) - p_ind) > 1e-9:
                errors.append(f"[{label}] probe forward mismatch: page={s_probe['probe']['out']} vs ind={p_ind}")
            for hj in range(3):
                if abs(float(s_probe["probe"]["h"][hj]) - h_ind[hj]) > 1e-9:
                    errors.append(f"[{label}] probe hidden h{hj} mismatch")
            return snap
        finally:
            await context.close()

    try:
        snap1 = await load_snapshot()
        snap2 = await load_snapshot()
    except Exception as exc:
        return errors + [f"[{label}] exception: {str(exc)[:240]}"]

    # Determinism across reloads
    if snap1["history"][-1]["params"] != snap2["history"][-1]["params"]:
        errors.append(f"[{label}] final trained params differ across reloads")
    if abs(float(snap1["loss"]) - float(snap2["loss"])) > 1e-12:
        errors.append(f"[{label}] final loss differs across reloads: {snap1['loss']} vs {snap2['loss']}")

    # Exact dataset match against previous chapter
    if int(snap1["stock"]) != prev_stock:
        errors.append(f"[{label}] stock mismatch: got {snap1['stock']}, expected {prev_stock}")
    days = snap1["days"]
    if len(days) != 40:
        errors.append(f"[{label}] expected 40 days, got {len(days)}")
    for d, p in zip(days, prev_days):
        if (d["id"], float(d["temp"]), int(d["cups"]), int(d["cloud"]), int(d["origSoldOut"])) != (
            p["id"], p["temp"], p["cups"], p["cloud"], p["origSoldOut"]
        ):
            errors.append(f"[{label}] day {d['id']} differs from {PREV_PAGE_REL}")
            break
        expected_sold = 1 if (p["origSoldOut"] == 1 and not (p["temp"] >= 29.5 and p["cloud"] <= 30)) else 0
        if int(d["soldOut"]) != expected_sold:
            errors.append(f"[{label}] day {d['id']} band label mismatch: got {d['soldOut']}, expected {expected_sold}")

    # Single-neuron independent verification
    s_loss, s_miss, s_acc = eval_single_ind(snap1["single"], days)
    if abs(float(snap1["single"]["loss"]) - s_loss) > 1e-6:
        errors.append(f"[{label}] single loss mismatch: page={snap1['single']['loss']} vs ind={s_loss}")
    if int(snap1["single"]["mistakes"]) != s_miss:
        errors.append(f"[{label}] single mistakes mismatch: page={snap1['single']['mistakes']} vs ind={s_miss}")

    # Independent forward pass & loss check at sampled training steps
    hist = snap1["history"]
    sample_indices = sorted({0, len(hist) // 4, len(hist) // 2, (3 * len(hist)) // 4, len(hist) - 1})
    for idx in sample_indices:
        h = hist[idx]
        ind_loss, ind_miss, ind_acc = eval_net_ind(h["params"], days)
        if abs(float(h["loss"]) - ind_loss) > 1e-6:
            errors.append(f"[{label}] step {h['step']} loss mismatch: page={h['loss']} vs ind={ind_loss}")
        if int(h["mistakes"]) != ind_miss:
            errors.append(f"[{label}] step {h['step']} mistakes mismatch: page={h['mistakes']} vs ind={ind_miss}")
        if abs(float(h["accuracy"]) - ind_acc) > 1e-9:
            errors.append(f"[{label}] step {h['step']} accuracy mismatch: page={h['accuracy']} vs ind={ind_acc}")

    # Loss falls and final accuracy >= 90% and far better than single neuron
    init_loss = float(hist[0]["loss"])
    final_loss = float(hist[-1]["loss"])
    final_acc = float(hist[-1]["accuracy"])
    if not (final_loss < init_loss * 0.5):
        errors.append(f"[{label}] loss did not drop enough: init={init_loss:.4f} -> final={final_loss:.4f}")
    if final_acc < 0.90:
        errors.append(f"[{label}] final accuracy {final_acc:.3f} < 0.90")
    if final_acc - s_acc < 0.125:
        errors.append(
            f"[{label}] network ({final_acc:.3f}) not far better than single neuron ({s_acc:.3f})"
        )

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

            errors.extend(await check_math_and_determinism(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/neural-network.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, same 40 days as previous chapter, "
        f"independent forward pass & loss match, final accuracy >= 90% and far above single neuron, "
        f"deterministic across reloads, label overlaps, contrast >= 4.5, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
