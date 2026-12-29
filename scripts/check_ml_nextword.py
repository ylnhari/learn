#!/usr/bin/env python3
"""Check explainers/ml-motion/next-word.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_nextword.py
  python scripts/check_ml_nextword.py --root path/to/site
"""

from __future__ import annotations

import argparse
import asyncio
import math
import mimetypes
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/next-word.html"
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
  const svg = document.getElementById('scene');
  if (!svg) return issues;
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
        issues.push(`scene label overlap: "${labels[i].txt}" vs "${labels[j].txt}"`);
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


def softmax_ind(scores: list[float]) -> list[float]:
    m = max(scores)
    exps = [math.exp(s - m) for s in scores]
    total = sum(exps)
    return [e / total for e in exps]


def argmax_ind(values: list[float]) -> int:
    best_i = 0
    best_v = values[0]
    for i in range(1, len(values)):
        if values[i] > best_v:
            best_v = values[i]
            best_i = i
    return best_i


def count_diary_ind(diary: list[str], vocab: list[str]) -> tuple[list[list[int]], list[int], list[tuple[int, int, int]]]:
    idx = {w: i for i, w in enumerate(vocab)}
    v = len(vocab)
    counts = [[0 for _ in range(v)] for _ in range(v)]
    totals = [0 for _ in range(v)]
    trigrams: list[tuple[int, int, int]] = []
    for line in diary:
        toks = line.lower().split()
        for i in range(1, len(toks)):
            p1 = idx[toks[i - 1]]
            y = idx[toks[i]]
            counts[p1][y] += 1
            totals[p1] += 1
            if i >= 2:
                p2 = idx[toks[i - 2]]
                trigrams.append((p2, p1, y))
    return counts, totals, trigrams


def eval_bigram_ind(counts: list[list[int]], totals: list[int], trigrams: list[tuple[int, int, int]]) -> tuple[float, int, float]:
    v = len(counts)
    loss_sum = 0.0
    correct = 0
    for _p2, p1, y in trigrams:
        tot = totals[p1]
        probs = [c / tot for c in counts[p1]] if tot > 0 else [1.0 / v] * v
        loss_sum += -math.log(max(EPS, min(1.0, probs[y])))
        if argmax_ind(probs) == y:
            correct += 1
    n = len(trigrams)
    return loss_sum / n, correct, correct / n


def eval_net_ind(params: dict, trigrams: list[tuple[int, int, int]]) -> tuple[float, int, float]:
    w1 = params["W1"]
    w2 = params["W2"]
    b = params["b"]
    v = len(b)
    loss_sum = 0.0
    correct = 0
    for p2, p1, y in trigrams:
        scores = [float(w1[p2][j]) + float(w2[p1][j]) + float(b[j]) for j in range(v)]
        probs = softmax_ind(scores)
        loss_sum += -math.log(max(EPS, min(1.0, probs[y])))
        if argmax_ind(probs) == y:
            correct += 1
    n = len(trigrams)
    return loss_sum / n, correct, correct / n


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
            ("split_start", 0.0),
            ("split_end", 3.4),
            ("count", 5.0),
            ("context", 9.0),
            ("train_start", 11.5),
            ("train_mid", 14.5),
            ("softmax", 19.0),
            ("pick", 23.0),
            ("explore", 26.5),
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

            if width == 390 and height == 844 and step_label in ("split_start", "count", "train_mid", "softmax"):
                ctrl_issues = await page.evaluate("""() => {
                  const out = [];
                  for (const sel of ['#btn-prev', '#btn-play', '#btn-next', '#scrubber']) {
                    const el = document.querySelector(sel);
                    if (!el) { out.push('missing ' + sel); continue; }
                    const b = el.getBoundingClientRect().bottom;
                    if (b > 844 + 1) out.push(sel + ' bottom ' + b.toFixed(1) + 'px > 844px');
                  }
                  return out;
                }""")
                for item in ctrl_issues:
                    errors.append(f"[{label} @ {step_label}] {item}")
                if step_label == "train_mid":
                    spark_vis = await page.evaluate("""() => {
                      const el = document.getElementById('mobile-spark-g');
                      return Boolean(el && getComputedStyle(el).display !== 'none');
                    }""")
                    if not spark_vis:
                        errors.append(f"[{label} @ {step_label}] mobile inline loss sparkline is hidden")
                if step_label == "softmax":
                    mob_exp = await page.evaluate("""() => {
                      const bars = document.getElementById('bars-layer');
                      if (!bars) return { ok: false, msg: 'missing bars-layer' };
                      const hdrs = Array.from(bars.querySelectorAll(':scope > text'));
                      const expHdr = hdrs.find((el) => (el.textContent || '').trim() === 'e^s' || (el.textContent || '').trim() === 'e^(s-m)');
                      if (!expHdr || getComputedStyle(expHdr).display === 'none') {
                        return { ok: false, msg: 'mobile e^s column header hidden in Step 5' };
                      }
                      const topWord = (document.getElementById('val-word').textContent || '').trim();
                      const topExp = (document.getElementById('val-exp').textContent || '').trim();
                      const row = bars.querySelector(`g[data-word="${topWord}"]`);
                      const texts = row ? Array.from(row.querySelectorAll('text')) : [];
                      const expCell = texts[2];
                      if (!expCell || getComputedStyle(expCell).display === 'none') {
                        return { ok: false, msg: `mobile e^s cell hidden for top word ${topWord}` };
                      }
                      if ((expCell.textContent || '').trim() !== topExp) {
                        return { ok: false, msg: `mobile e^s cell "${(expCell.textContent || '').trim()}" != formula "${topExp}"` };
                      }
                      return { ok: true, msg: '' };
                    }""")
                    if not mob_exp["ok"]:
                        errors.append(f"[{label} @ {step_label}] {mob_exp['msg']}")

            if width == 1280 and height == 720 and step_label in ("train_start", "train_mid", "softmax", "pick", "explore"):
                overlap_issue = await page.evaluate("""() => {
                  const lc = document.getElementById('loss-chart-g');
                  const ne = document.getElementById('net-edges-g');
                  const leg = document.getElementById('net-edge-legend');
                  if (!lc || !ne) return 'missing loss-chart-g or net-edges-g';
                  if (getComputedStyle(lc).display === 'none' || getComputedStyle(ne).display === 'none') {
                    return 'loss-chart-g or net-edges-g unexpectedly hidden';
                  }
                  if (!leg || getComputedStyle(leg).display === 'none') {
                    return 'missing or hidden #net-edge-legend';
                  }
                  const legTxt = leg.textContent || '';
                  if (!legTxt.includes('+') || !legTxt.includes('\u2212')) {
                    return `network edge legend missing +/- signs: ${legTxt}`;
                  }
                  const a = lc.getBoundingClientRect();
                  const b = ne.getBoundingClientRect();
                  const intersects = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
                  if (intersects) {
                    return `loss chart [${a.left.toFixed(0)},${a.top.toFixed(0)},${a.right.toFixed(0)},${a.bottom.toFixed(0)}] intersects network lines [${b.left.toFixed(0)},${b.top.toFixed(0)},${b.right.toFixed(0)},${b.bottom.toFixed(0)}]`;
                  }
                  const line = ne.querySelector('line');
                  const firstRow = document.querySelector('#bars-layer g[data-word] text');
                  if (line && firstRow) {
                    const lineRight = ne.getBoundingClientRect().right;
                    const labelLeft = firstRow.getBoundingClientRect().left;
                    const gap = labelLeft - lineRight;
                    if (gap < -1 || gap > 20) {
                      return `network line end gap to word label out of range: ${gap.toFixed(1)}px`;
                    }
                  }
                  return '';
                }""")
                if overlap_issue:
                    errors.append(f"[{label} @ {step_label}] {overlap_issue}")

            if width == 1280 and height == 720 and step_label == "explore":
                closing_bottom = await page.evaluate(
                    "() => document.querySelector('.nw-closing').getBoundingClientRect().bottom"
                )
                if closing_bottom > height + 2:
                    errors.append(f"[{label}] closing line bottom {closing_bottom:.1f}px exceeds {height}px viewport")
                ctrl_bottom = await page.evaluate(
                    "() => document.querySelector('.mlm-controls').getBoundingClientRect().bottom"
                )
                if ctrl_bottom > height + 2:
                    errors.append(f"[{label}] controls bottom {ctrl_bottom:.1f}px exceeds {height}px viewport")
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

    async def load_and_probe() -> tuple[dict, dict, dict, dict, list[str], str | None]:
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

            s_split = await page.evaluate("""() => {
              const snap = window.mlTest.seek(0.0);
              return {
                snap,
                lossText: document.getElementById('loss-num').textContent,
                stepText: document.getElementById('step-val').textContent,
                trainHidden: getComputedStyle(document.getElementById('train-group')).visibility === 'hidden',
                sceneText: document.getElementById('scene').textContent || '',
              };
            }""")
            s_count_dom = await page.evaluate("""() => {
              window.mlTest.setContext('hot', 'day');
              const snap = window.mlTest.seek(5.0);
              const footerText = document.getElementById('bars-layer').textContent || '';
              window.mlTest.setContext('hot', 'cups');
              const cupsSnap = window.mlTest.snapshot();
              const cupsFooter = document.getElementById('bars-layer').textContent || '';
              const cupsStepDisabled = document.getElementById('btn-step-word').disabled;
              window.mlTest.setContext('hot', 'day');
              return {
                snap,
                footerText,
                cupsSnap,
                cupsFooter,
                cupsStepDisabled,
                p2Disabled: document.getElementById('sel-p2').disabled,
                trainHidden: getComputedStyle(document.getElementById('train-group')).visibility === 'hidden',
              };
            }""")
            s_ctx_dom = await page.evaluate("""() => {
              const snap = window.mlTest.seek(9.0);
              const cmpLayer = document.getElementById('compare-layer');
              const cards = Array.from(cmpLayer.querySelectorAll(':scope > g'));
              const hotCard = cards[1] || null;
              const hotTexts = hotCard ? Array.from(hotCard.querySelectorAll('text')).map((el) => (el.textContent || '').trim()) : [];
              return {
                snap,
                lossText: document.getElementById('loss-num').textContent,
                genNote: document.getElementById('gen-note').textContent,
                stepDisabled: document.getElementById('btn-step-word').disabled,
                trainHidden: getComputedStyle(document.getElementById('train-group')).visibility === 'hidden',
                cmpText: cmpLayer.textContent || '',
                hotTexts,
              };
            }""")
            s_count = s_count_dom["snap"]

            # Changing sel-p1 while in Step 2 (count) must stay in Step 2
            await page.evaluate("() => { window.mlTest.seek(5.0); const sel = document.getElementById('sel-p1'); sel.value = 'cold'; sel.dispatchEvent(new Event('change')); }")
            step_after_p1 = await page.evaluate("() => window.mlTest.snapshot().stepId")
            await page.evaluate("() => { const sel = document.getElementById('sel-p1'); sel.value = 'day'; sel.dispatchEvent(new Event('change')); }")

            s_hot = await page.evaluate("() => { window.mlTest.seek(19.0); return window.mlTest.setContext('hot', 'day'); }")
            s_cool = await page.evaluate("() => window.mlTest.setContext('cool', 'day')")

            # Step 6 auto-pick progression & Step 7 pulse
            pick_probe = await page.evaluate("""() => {
              window.mlTest.setContext('hot', 'day');
              const p0 = window.mlTest.seek(21.6).displaySentence;
              const p1 = window.mlTest.seek(23.0).displaySentence;
              const hasNewChip = Boolean(document.querySelector('.nw-gen-chip-new'));
              const p2 = window.mlTest.seek(24.5).displaySentence;
              const strokedTracks = Array.from(document.querySelectorAll('#bars-layer g[data-word] rect'))
                .filter((r) => {
                  const st = r.getAttribute('stroke');
                  return st && st !== 'none';
                }).length;
              window.mlTest.seek(26.5);
              const greedyPulsing = document.getElementById('mode-greedy').classList.contains('nw-pulse');
              const hasLt1Pct = (document.body.textContent || '').includes('<1%');
              const tips = {
                greedy: document.getElementById('mode-greedy').getAttribute('title') || '',
                random: document.getElementById('mode-random').getAttribute('title') || '',
                loss: document.querySelector('.mlm-meter-wrap').getAttribute('title') || '',
              };
              return { p0, p1, hasNewChip, p2, strokedTracks, greedyPulsing, hasLt1Pct, tips };
            }""")

            # stepWord() must respect the model on screen (Train slider step 100 and Step 2 count)
            s_step_from_manual = await page.evaluate("""() => {
              window.mlTest.setContext('hot', 'day');
              window.mlTest.setPickMode('greedy');
              const before = window.mlTest.setTrainStep(100);
              const after = window.mlTest.stepWord();
              return { beforeProbs: before.probs, beforeStep: before.trainStep, after };
            }""")
            s_step_from_count = await page.evaluate("""() => {
              window.mlTest.setContext('hot', 'day');
              window.mlTest.setPickMode('greedy');
              window.mlTest.seek(5.0);
              return window.mlTest.stepWord();
            }""")

            # Step greedily from 'hot day' in Step 7 (explore)
            await page.evaluate("() => { window.mlTest.seek(26.5); window.mlTest.setContext('hot', 'day'); window.mlTest.setPickMode('greedy'); }")
            s_step = await page.evaluate("() => window.mlTest.stepWord()")
            greedy_seq = s_step["sentence"]

            # Step randomly deterministically from 'hot day' in Step 7 (explore)
            await page.evaluate("() => { window.mlTest.seek(26.5); window.mlTest.setContext('hot', 'day'); window.mlTest.setPickMode('random'); }")
            s_rand = await page.evaluate("() => { window.mlTest.stepWord(); return window.mlTest.stepWord(); }")

            # Verify .nw-gen-words wraps safely at 1000px width
            await page.set_viewport_size({"width": 1000, "height": 720})
            wrap_style = await page.evaluate("""() => {
              const cs = getComputedStyle(document.querySelector('.nw-gen-words'));
              return { flexWrap: cs.flexWrap, overflow: cs.overflow };
            }""")
            await page.set_viewport_size({"width": 1280, "height": 720})

            # Verify relative explainers link resolves
            href = await page.evaluate("() => { const a = document.querySelector('.nw-closing a'); return a ? a.getAttribute('href') : null; }")

            extras = {
                "split": s_split,
                "count_dom": s_count_dom,
                "ctx_dom": s_ctx_dom,
                "step_after_p1": step_after_p1,
                "pick_probe": pick_probe,
                "step_from_manual": s_step_from_manual,
                "step_from_count": s_step_from_count,
                "wrap_style": wrap_style,
            }
            return s_count, s_hot, s_cool, s_rand, greedy_seq, href, extras
        finally:
            await context.close()

    try:
        c1, h1, k1, r1, g1, href, extras = await load_and_probe()
        c2, h2, k2, r2, g2, _href2, _extras2 = await load_and_probe()
    except Exception as exc:
        return errors + [f"[{label}] exception: {str(exc)[:240]}"]

    # Link check
    if href != "../../explainers/":
        errors.append(f"[{label}] expected closing link '../../explainers/', got {href!r}")
    elif not (root_resolved / "explainers" / "index.html").is_file():
        errors.append(f"[{label}] explainers/index.html missing for link {href!r}")

    # Determinism across reloads
    if h1["history"][-1]["params"] != h2["history"][-1]["params"]:
        errors.append(f"[{label}] final trained params differ across reloads")
    if g1 != g2:
        errors.append(f"[{label}] greedy sentence differs across reloads: {g1} vs {g2}")
    if r1["sentence"] != r2["sentence"]:
        errors.append(f"[{label}] deterministic random sentence differs across reloads: {r1['sentence']} vs {r2['sentence']}")

    # Diary & vocab invariants
    diary = h1["diary"]
    vocab = h1["vocab"]
    if len(diary) < 6:
        errors.append(f"[{label}] diary too short: {len(diary)} sentences")
    if not (12 <= len(vocab) <= 16):
        errors.append(f"[{label}] expected 12..16 unique words, got {len(vocab)}")

    # Independent bigram counts verification
    counts_ind, totals_ind, trigrams = count_diary_ind(diary, vocab)
    if h1["bigramCounts"] != counts_ind:
        errors.append(f"[{label}] bigramCounts mismatch vs independent count of diary")
    if h1["bigramTotals"] != totals_ind:
        errors.append(f"[{label}] bigramTotals mismatch vs independent count of diary")

    # Bigram probabilities sum to 100% and match independent count/total
    p1_idx = c1["context"]["p1Idx"]
    tot = totals_ind[p1_idx]
    expected_bg_probs = [c / tot for c in counts_ind[p1_idx]] if tot > 0 else [1.0 / len(vocab)] * len(vocab)
    if abs(sum(c1["probs"]) - 1.0) > 1e-9:
        errors.append(f"[{label}] bigram probs sum={sum(c1['probs'])} != 1.0")
    for j, (got, exp) in enumerate(zip(c1["probs"], expected_bg_probs)):
        if abs(float(got) - exp) > 1e-9:
            errors.append(f"[{label}] bigram prob mismatch at word {vocab[j]}: got={got} vs ind={exp}")
            break

    # Independent softmax verification & true unshifted e^s / sum formula check
    for tag, snap in (("hot day", h1), ("cool day", k1), ("rand", r1)):
        scores_f = [float(s) for s in snap["scores"]]
        ind_probs = softmax_ind(scores_f)
        if abs(sum(snap["probs"]) - 1.0) > 1e-9:
            errors.append(f"[{label} {tag}] softmax probs sum={sum(snap['probs'])} != 1.0")
        for j, (got, exp) in enumerate(zip(snap["probs"], ind_probs)):
            if abs(float(got) - exp) > 1e-9:
                errors.append(f"[{label} {tag}] softmax mismatch at {vocab[j]}: got={got} vs ind={exp}")
                break
        if max(scores_f) <= 20.0:
            top_i = argmax_ind(scores_f)
            exp_top = math.exp(scores_f[top_i])
            sum_exp = sum(math.exp(sv) for sv in scores_f)
            tol_exp = 0.06 if exp_top >= 10.0 else 0.006
            tol_sum = 0.06 if sum_exp >= 10.0 else 0.006
            try:
                got_exp = float(snap["formula"]["exp"])
                got_sum = float(snap["formula"]["sum"])
            except (TypeError, ValueError):
                errors.append(f"[{label} {tag}] non-numeric formula e^s/sum: {snap['formula']}")
            else:
                if abs(got_exp - exp_top) > tol_exp:
                    errors.append(f"[{label} {tag}] formula e^s={got_exp} != unshifted exp({scores_f[top_i]:.2f})={exp_top:.2f}")
                if abs(got_sum - sum_exp) > tol_sum:
                    errors.append(f"[{label} {tag}] formula sum={got_sum} != unshifted sum={sum_exp:.2f}")
                if abs((got_exp / got_sum) - ind_probs[top_i]) > 0.002:
                    errors.append(f"[{label} {tag}] formula e^s/sum ratio mismatch vs prob")

    # Spoiler-free timeline, Step 1 architecture, Step 2 count/ignored [hot], Step 6-7 animations, bug fixes
    sp = extras["split"]
    if sp["lossText"] != "\u2014" or sp["stepText"] != "\u2014" or not sp["trainHidden"]:
        errors.append(f"[{label}] Step 1 should hide/dash loss, train, formula: {sp['lossText']!r}, {sp['stepText']!r}, trainHidden={sp['trainHidden']}")
    if sp["snap"]["formula"]["expr"] != "\u2014" or sp["snap"]["formula"]["exp"] != "\u2014":
        errors.append(f"[{label}] Step 1 formula should show '\u2014', got {sp['snap']['formula']}")
    if "Previous chapter" in sp["sceneText"]:
        errors.append(f"[{label}] Step 1 SVG still mentions 'Previous chapter'")
    for bad_hid in ("H1", "H2", "H3"):
        if bad_hid in sp["sceneText"]:
            errors.append(f"[{label}] Step 1 SVG must not show hidden layer label {bad_hid!r}")
    if "skip" in sp["sceneText"].lower():
        errors.append(f"[{label}] Step 1 SVG must not say the demo skips a hidden layer")

    cd = extras["count_dom"]
    if cd["snap"]["formula"]["expr"] != "chance = count / total":
        errors.append(f"[{label}] Step 2 should show 'chance = count / total', got {cd['snap']['formula']['expr']!r}")
    if 'count sum after "day" = 4' not in cd["footerText"]:
        errors.append(f"[{label}] Step 2 footer should report count sum after 'day' = 4, got tail={cd['footerText'][-120:]!r}")
    if "uniform" not in cd["cupsSnap"]["formula"]["expr"].lower() or cd["cupsSnap"]["formula"]["word"] != "\u2014":
        errors.append(f"[{label}] Step 2 end-of-sentence word 'cups' should explain uniform fallback: {cd['cupsSnap']['formula']}")
    if not cd["cupsStepDisabled"]:
        errors.append(f"[{label}] Step 2 end-of-sentence word 'cups' should disable Step word")
    if "0" not in cd["cupsFooter"]:
        errors.append(f"[{label}] Step 2 'cups' footer should mention 0 follow count")
    if not cd["p2Disabled"]:
        errors.append(f"[{label}] Step 2 should disable/ignore first word selector (#sel-p2)")
    if not cd["trainHidden"]:
        errors.append(f"[{label}] Step 2 should hide Train slider")
    if extras["step_after_p1"] != "count":
        errors.append(f"[{label}] changing #sel-p1 in Step 2 jumped to {extras['step_after_p1']!r}")

    cx = extras["ctx_dom"]
    if cx["lossText"] != "\u2014" or not cx["trainHidden"]:
        errors.append(f"[{label}] Step 3 should dash loss and hide Train slider")
    if cx["genNote"] != "\u2014":
        errors.append(f"[{label}] Step 3 sentence note should not spoil next word: {cx['genNote']!r}")
    if not cx["stepDisabled"]:
        errors.append(f"[{label}] Step 3 should disable Step word button")
    if "step 800" not in cx["cmpText"].lower():
        errors.append(f"[{label}] Step 3 comparison should label trained step 800")
    hot_top3_idx = sorted(range(len(vocab)), key=lambda i: (-float(h1["probs"][i]), i))[:3]
    hot_top3_words = [vocab[i] for i in hot_top3_idx]
    card_words = [cx["hotTexts"][k] for k in (2, 4, 6)] if len(cx["hotTexts"]) >= 8 else []
    if card_words != hot_top3_words:
        errors.append(f"[{label}] Step 3 'hot day' card words {card_words} != actual top 3 {hot_top3_words}")
    if len(cx["hotTexts"]) < 2 or "top 3" not in cx["hotTexts"][1].lower():
        errors.append(f"[{label}] Step 3 'hot day' subtitle should note top 3 subset: {cx['hotTexts'][:2]}")

    pp = extras["pick_probe"]
    if len(pp["p0"]) != 2 or len(pp["p1"]) != 3 or len(pp["p2"]) != 4 or not pp["hasNewChip"]:
        errors.append(f"[{label}] Step 6 auto-pick did not grow sentence cleanly: {pp}")
    if pp["strokedTracks"] != 0:
        errors.append(f"[{label}] Step 6 should not leave an unexplained border on a bar track (found {pp['strokedTracks']})")
    if not pp["greedyPulsing"]:
        errors.append(f"[{label}] Step 7 did not pulse Greedy button")
    if pp["hasLt1Pct"]:
        errors.append(f"[{label}] found '<1%' instead of decimal percentage")
    if not pp["tips"]["greedy"] or not pp["tips"]["random"] or "2.7" not in pp["tips"]["loss"]:
        errors.append(f"[{label}] missing tooltips on Greedy/Random/Loss: {pp['tips']}")

    sm_info = extras["step_from_manual"]
    sm_after = sm_info["after"]
    expected_sm_word = vocab[argmax_ind([float(p) for p in sm_info["beforeProbs"]])]
    if sm_after["phase"] != "train" or sm_after["trainStep"] != sm_info["beforeStep"]:
        errors.append(f"[{label}] stepWord() should stay on Train step {sm_info['beforeStep']}: got phase={sm_after['phase']!r}, step={sm_after['trainStep']}")
    if sm_after["sentence"] != ["hot", "day", expected_sm_word]:
        errors.append(f"[{label}] stepWord() on Train step 100 appended wrong word: {sm_after['sentence']} vs {expected_sm_word!r}")

    sc_after = extras["step_from_count"]
    if sc_after["stepId"] != "count" or sc_after["sentence"] != ["hot", "day", "close"]:
        errors.append(f"[{label}] stepWord() in Step 2 should stay in count and pick bigram top 'close': step={sc_after['stepId']!r}, sentence={sc_after['sentence']}")

    ws = extras["wrap_style"]
    if ws["flexWrap"] != "wrap" or ws["overflow"] == "hidden":
        errors.append(f"[{label}] .nw-gen-words should wrap without overflow hidden at 1000px: {ws}")

    # Independent bigram eval & neural net eval across sampled training steps
    bg_loss, bg_correct, bg_acc = eval_bigram_ind(counts_ind, totals_ind, trigrams)
    if abs(float(h1["bigramEval"]["loss"]) - bg_loss) > 1e-6:
        errors.append(f"[{label}] bigramEval loss mismatch: page={h1['bigramEval']['loss']} vs ind={bg_loss}")
    if int(h1["bigramEval"]["correct"]) != bg_correct:
        errors.append(f"[{label}] bigramEval correct mismatch: page={h1['bigramEval']['correct']} vs ind={bg_correct}")

    hist = h1["history"]
    sample_indices = sorted({0, len(hist) // 4, len(hist) // 2, (3 * len(hist)) // 4, len(hist) - 1})
    for idx in sample_indices:
        entry = hist[idx]
        ind_loss, ind_correct, ind_acc = eval_net_ind(entry["params"], trigrams)
        if abs(float(entry["loss"]) - ind_loss) > 1e-6:
            errors.append(f"[{label}] step {entry['step']} loss mismatch: page={entry['loss']} vs ind={ind_loss}")
        if int(entry["correct"]) != ind_correct:
            errors.append(f"[{label}] step {entry['step']} correct mismatch: page={entry['correct']} vs ind={ind_correct}")
        if abs(float(entry["accuracy"]) - ind_acc) > 1e-9:
            errors.append(f"[{label}] step {entry['step']} accuracy mismatch")

    # Two-word context beats one-word bigram strictly on BOTH loss and accuracy
    init_loss = float(hist[0]["loss"])
    final_loss = float(hist[-1]["loss"])
    final_acc = float(hist[-1]["accuracy"])
    if not (final_loss < init_loss * 0.25):
        errors.append(f"[{label}] network loss did not fall enough: init={init_loss:.4f} -> final={final_loss:.4f}")
    if not (final_loss < bg_loss):
        errors.append(f"[{label}] 2-word loss ({final_loss:.4f}) did not beat 1-word loss ({bg_loss:.4f})")
    if not (final_acc > bg_acc):
        errors.append(f"[{label}] 2-word acc ({final_acc:.3f}) did not beat 1-word acc ({bg_acc:.3f})")

    # Context changes the answer: "hot day" vs "cool day"
    hot_top = vocab[argmax_ind(h1["probs"])]
    cool_top = vocab[argmax_ind(k1["probs"])]
    if hot_top == cool_top:
        errors.append(f"[{label}] changing first word did not change prediction: both predicted {hot_top!r}")
    if g1[:2] != ["hot", "day"] or len(g1) != 3:
        errors.append(f"[{label}] greedy stepWord did not append 1 word: {g1}")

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
        pulse_count = await page.evaluate("() => { window.mlTest.seek(26.5); return document.querySelectorAll('.nw-pulse').length; }")
        if pulse_count > 0:
            errors.append(f"[{label}] found {pulse_count} pulsing element(s) with reduced motion enabled")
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
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/next-word.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, independent bigram counts & softmax match, "
        f"probs sum to 100%, 2-word context beats 1-word, deterministic across reloads, "
        f"label overlaps, contrast >= 4.5, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
