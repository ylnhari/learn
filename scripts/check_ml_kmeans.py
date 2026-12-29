#!/usr/bin/env python3
"""Check explainers/ml-motion/k-means.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_kmeans.py
  python scripts/check_ml_kmeans.py --root path/to/site
"""

from __future__ import annotations

import argparse
import asyncio
import itertools
import math
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/k-means.html"
KNN_PAGE_REL = "explainers/ml-motion/nearest-neighbours.html"
LINEAR_PAGE_REL = "explainers/ml-motion/linear-logistic.html"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
VIEWPORTS = (
    (390, 844),
    (1280, 720),
)
THEMES = ("light", "dark")
MAX_CACHE_BYTES = 2 * 1024 * 1024
MIN_DESKTOP_MAP_W = 450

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
CLOUD_BLOCK_RE = re.compile(r"\bvar\s+CLOUD_COVER\s*=\s*\{([^}]+)\}")
CLOUD_ENTRY_RE = re.compile(r"(d\d+)\s*:\s*(\d+)")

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
    const shapes = Array.from(svg.querySelectorAll('rect, circle')).filter((sh) => {
      if (sh.closest('defs, clipPath, mask, pattern, symbol')) return false;
      if (effectiveOpacity(sh, svg) < 0.05) return false;
      const fill = parseColor(getComputedStyle(sh).fill);
      return fill && fill[3] > 0.001;
    }).map((sh) => {
      const r = sh.getBoundingClientRect();
      const fill = parseColor(getComputedStyle(sh).fill);
      const op = effectiveOpacity(sh, svg);
      return { el: sh, rect: r, color: [fill[0], fill[1], fill[2], fill[3] * op] };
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
      for (const item of shapes) {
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

  const labels = [];
  for (const el of svg.querySelectorAll('text')) {
    if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt || !isVisible(el)) continue;
    let r = el.getBoundingClientRect();
    const badge = el.closest('g.centre-badge');
    if (badge) {
      const bodyRect = badge.querySelectorAll('rect')[1];
      if (bodyRect && isVisible(bodyRect)) {
        r = bodyRect.getBoundingClientRect();
      }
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


def parse_chapter_dataset(path: Path) -> tuple[int, list[dict], set[str], dict[str, int]]:
    text = path.read_text(encoding="utf-8")
    m_stock = STOCK_RE.search(text)
    if not m_stock:
        raise ValueError(f"Could not parse STOCK from {path}")
    stock = int(m_stock.group(1))
    wk_ids: set[str] = set()
    m_wk = WEEKEND_BLOCK_RE.search(text)
    if m_wk:
        wk_ids = set(WEEKEND_ID_RE.findall(m_wk.group(1)))
    clouds: dict[str, int] = {}
    m_cl = CLOUD_BLOCK_RE.search(text)
    if m_cl:
        for cid, cval in CLOUD_ENTRY_RE.findall(m_cl.group(1)):
            clouds[cid] = int(cval)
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
                "cloud": clouds.get(did),
            }
        )
    return stock, rows, wk_ids, clouds


def kmeans_ind(
    points: list[tuple[float, float]],
    initial_centres: list[tuple[float, float]],
    max_iter: int = 30,
) -> dict:
    k = len(initial_centres)
    centres = [(float(x), float(y)) for x, y in initial_centres]
    prev_assign: list[int] | None = None
    iterations = []

    for it in range(max_iter):
        assignments: list[int] = []
        changed = 0
        for idx, (px, py) in enumerate(points):
            best_g = 0
            best_d2 = float("inf")
            for g, (cx, cy) in enumerate(centres):
                d2 = (px - cx) ** 2 + (py - cy) ** 2
                if d2 < best_d2 - 1e-15:
                    best_d2 = d2
                    best_g = g
            assignments.append(best_g)
            if prev_assign is None or prev_assign[idx] != best_g:
                changed += 1

        sse_assign = sum(
            (points[i][0] - centres[assignments[i]][0]) ** 2
            + (points[i][1] - centres[assignments[i]][1]) ** 2
            for i in range(len(points))
        )

        next_centres: list[tuple[float, float]] = []
        counts: list[int] = []
        for g in range(k):
            members = [points[i] for i in range(len(points)) if assignments[i] == g]
            cnt = len(members)
            counts.append(cnt)
            if cnt > 0:
                next_centres.append(
                    (
                        sum(m[0] for m in members) / cnt,
                        sum(m[1] for m in members) / cnt,
                    )
                )
            else:
                next_centres.append(centres[g])

        sse_update = sum(
            (points[i][0] - next_centres[assignments[i]][0]) ** 2
            + (points[i][1] - next_centres[assignments[i]][1]) ** 2
            for i in range(len(points))
        )

        iterations.append(
            {
                "iter": it,
                "prevCentres": centres,
                "assignments": assignments,
                "changed": changed,
                "sseAfterAssign": sse_assign,
                "nextCentres": next_centres,
                "counts": counts,
                "sseAfterUpdate": sse_update,
            }
        )
        centres = next_centres
        prev_assign = assignments
        if changed == 0:
            break

    return {
        "iterations": iterations,
        "finalCentres": centres,
        "finalAssignments": iterations[-1]["assignments"],
        "finalSse": iterations[-1]["sseAfterUpdate"],
    }


def partitions_equivalent(a: list[int], b: list[int]) -> bool:
    if len(a) != len(b):
        return False
    mapping: dict[int, int] = {}
    used: set[int] = set()
    for x, y in zip(a, b):
        if x not in mapping:
            if y in used:
                return False
            mapping[x] = y
            used.add(y)
        elif mapping[x] != y:
            return False
    return True


def verify_run(label: str, run: dict, points: list[tuple[float, float]], errors: list[str]) -> None:
    init_c = [(float(c["tx"]), float(c["cy"])) for c in run["initialCentres"]]
    ind = kmeans_ind(points, init_c)
    page_iters = run["iterations"]
    ind_iters = ind["iterations"]

    if len(page_iters) != len(ind_iters):
        errors.append(
            f"[{label}] iteration count mismatch (k={run['k']}, start={run['startId']}): "
            f"page={len(page_iters)}, independent={len(ind_iters)}"
        )
        return

    prev_sse = float("inf")
    for p_it, i_it in zip(page_iters, ind_iters):
        tag = f"k={run['k']}/start={run['startId']}/iter={p_it['iter']}"
        if p_it["assignments"] != i_it["assignments"]:
            errors.append(f"[{label} {tag}] assignments differ from independent computation")
        if int(p_it["changed"]) != int(i_it["changed"]):
            errors.append(f"[{label} {tag}] changed count mismatch: {p_it['changed']} vs {i_it['changed']}")

        for g, (pc, ic) in enumerate(zip(p_it["nextCentres"], i_it["nextCentres"])):
            if abs(float(pc["tx"]) - ic[0]) > 1e-9 or abs(float(pc["cy"]) - ic[1]) > 1e-9:
                errors.append(
                    f"[{label} {tag}] centre {g} mismatch: ({pc['tx']:.6f},{pc['cy']:.6f}) vs ({ic[0]:.6f},{ic[1]:.6f})"
                )
            if int(pc["count"]) != int(i_it["counts"][g]):
                errors.append(f"[{label} {tag}] centre {g} count mismatch: {pc['count']} vs {i_it['counts'][g]}")

        sse_a = float(p_it["sseAfterAssign"])
        sse_u = float(p_it["sseAfterUpdate"])
        if abs(sse_a - i_it["sseAfterAssign"]) > 1e-9:
            errors.append(f"[{label} {tag}] sseAfterAssign mismatch: {sse_a} vs {i_it['sseAfterAssign']}")
        if abs(sse_u - i_it["sseAfterUpdate"]) > 1e-9:
            errors.append(f"[{label} {tag}] sseAfterUpdate mismatch: {sse_u} vs {i_it['sseAfterUpdate']}")
        if sse_a > prev_sse + 1e-9:
            errors.append(f"[{label} {tag}] SSE rose on assign: {prev_sse:.6f} -> {sse_a:.6f}")
        if sse_u > sse_a + 1e-9:
            errors.append(f"[{label} {tag}] SSE rose on update: {sse_a:.6f} -> {sse_u:.6f}")
        prev_sse = sse_u

    # Check converged state is strictly stable under one more assign+update step
    final_c = [(float(c["tx"]), float(c["cy"])) for c in run["finalCentres"]]
    final_a = list(run["finalAssignments"])
    extra = kmeans_ind(points, final_c, max_iter=1)["iterations"][0]
    if extra["assignments"] != final_a:
        errors.append(f"[{label} k={run['k']}/start={run['startId']}] converged assignments changed on extra step")
    for g, (fc, ec) in enumerate(zip(final_c, extra["nextCentres"])):
        if math.hypot(fc[0] - ec[0], fc[1] - ec[1]) > 1e-9:
            errors.append(f"[{label} k={run['k']}/start={run['startId']}] converged centre {g} moved on extra step")
    if abs(extra["sseAfterUpdate"] - float(run["finalSse"])) > 1e-9:
        errors.append(f"[{label} k={run['k']}/start={run['startId']}] converged SSE changed on extra step")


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

        # Desktop map width must be >= 450px, 1:1 square, no side panel, and full main UI fits 1280x720
        if width == 1280:
            layout = await page.evaluate(
                """() => {
                  const border = document.getElementById('plot-border');
                  const br = border ? border.getBoundingClientRect() : { width: 0, height: 0 };
                  const main = document.querySelector('main');
                  const mr = main ? main.getBoundingClientRect() : { bottom: 0 };
                  const controls = document.querySelector('.mlm-controls');
                  const cr = controls ? controls.getBoundingClientRect() : { bottom: 0 };
                  const footer = document.querySelector('.site-footer');
                  let footerSpace = 0;
                  if (footer) {
                    const fcs = getComputedStyle(footer);
                    footerSpace =
                      footer.getBoundingClientRect().height
                      + (parseFloat(fcs.marginTop) || 0)
                      + (parseFloat(fcs.marginBottom) || 0);
                  }
                  const canvas = document.getElementById('region-canvas');
                  return {
                    plotW: br.width,
                    plotH: br.height,
                    hasSidePanel: Boolean(document.getElementById('side-panel')),
                    hasTopNote: Boolean(document.getElementById('top-note')),
                    mainBottom: mr.bottom,
                    controlsBottom: cr.bottom,
                    scrollH: document.documentElement.scrollHeight,
                    footerSpace,
                    canvasW: canvas ? canvas.width : 0
                  };
                }"""
            )
            if layout["plotW"] < MIN_DESKTOP_MAP_W:
                errors.append(
                    f"[{label}] desktop map width {layout['plotW']:.1f}px < {MIN_DESKTOP_MAP_W}px"
                )
            if abs(layout["plotW"] - layout["plotH"]) > 2.0:
                errors.append(
                    f"[{label}] desktop plot is not square: {layout['plotW']:.1f}x{layout['plotH']:.1f}px"
                )
            if layout["hasSidePanel"]:
                errors.append(f"[{label}] unexpected #side-panel present")
            if layout["hasTopNote"]:
                errors.append(f"[{label}] duplicate #top-note label still present inside #scene")
            if layout["mainBottom"] > height + 1:
                errors.append(
                    f"[{label}] main content exceeds viewport height: {layout['mainBottom']:.1f}px > {height}px"
                )
            if layout["controlsBottom"] > height + 1:
                errors.append(
                    f"[{label}] controls clipped past viewport bottom: {layout['controlsBottom']:.1f}px > {height}px"
                )
            content_scroll_h = layout["scrollH"] - layout["footerSpace"]
            if content_scroll_h > height + 1:
                errors.append(
                    f"[{label}] desktop vertical overflow (excluding .site-footer): "
                    f"{content_scroll_h:.1f}px > {height}px (scrollHeight={layout['scrollH']}px)"
                )
            if layout["canvasW"] < 320:
                errors.append(
                    f"[{label}] Voronoi canvas resolution too low: {layout['canvasW']}px < 320px"
                )

            # In Part 3 (choose_k), elbow panel must be visible and clear of #plot-border
            await page.evaluate("() => window.mlTest.setK(3)")
            await page.wait_for_timeout(35)
            elbow_layout = await page.evaluate(
                """() => {
                  const panel = document.getElementById('elbow-panel');
                  const border = document.getElementById('plot-border');
                  const pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
                  const br = border ? border.getBoundingClientRect() : null;
                  return {
                    visible: Boolean(pr && pr.width > 0 && pr.height > 0),
                    panelLeft: pr ? pr.left : 0,
                    plotRight: br ? br.right : 0
                  };
                }"""
            )
            if not elbow_layout["visible"]:
                errors.append(f"[{label}] #elbow-panel not visible in Part 3 (choose_k)")
            elif elbow_layout["panelLeft"] < elbow_layout["plotRight"] + 8:
                errors.append(
                    f"[{label}] #elbow-panel overlaps #plot-border: "
                    f"panelLeft={elbow_layout['panelLeft']:.1f}px vs plotRight={elbow_layout['plotRight']:.1f}px"
                )

        steps = await page.evaluate("() => window.mlTest.steps")
        sample_points: list[tuple[str, float]] = []
        for st in steps:
            mid = (float(st["start"]) + float(st["end"])) / 2.0
            sample_points.append((st["id"], mid))

        for step_label, t in sample_points:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(35)
            for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_CONTRAST_JS):
                errors.append(f"[{label} @ {step_label}] {item}")

        # Also check K=5 interactive mode for overlaps, font sizes and contrast
        await page.evaluate("() => window.mlTest.setK(5)")
        await page.wait_for_timeout(35)
        for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
            errors.append(f"[{label} @ k5] {item}")
        for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
            errors.append(f"[{label} @ k5] {item}")
        for item in await page.evaluate(CHECK_CONTRAST_JS):
            errors.append(f"[{label} @ k5] {item}")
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

    knn_path = root_resolved / KNN_PAGE_REL
    lin_path = root_resolved / LINEAR_PAGE_REL
    if not knn_path.is_file():
        return [f"[{label}] missing previous chapter: {KNN_PAGE_REL}"]
    if not lin_path.is_file():
        return [f"[{label}] missing chapter: {LINEAR_PAGE_REL}"]

    lin_stock, lin_days, _lin_wk, _lin_cl = parse_chapter_dataset(lin_path)
    knn_stock, knn_days, knn_wk, knn_clouds = parse_chapter_dataset(knn_path)
    if lin_stock != knn_stock:
        errors.append(f"[{label}] STOCK mismatch between linear and knn chapters")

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
              return {
                snap: s,
                domIds: dots.map(d => d.getAttribute('data-id')),
                fills0: dots.map(d => d.getAttribute('fill')),
              };
            }"""
        )
        base_dots = snap0["snap"]["dots"]
        base_ids = [d["id"] for d in base_dots]
        if len(base_dots) != 40:
            errors.append(f"[{label}] expected 40 dots, got {len(base_dots)}")
        if base_ids != snap0["domIds"]:
            errors.append(f"[{label}] snapshot dot ids differ from DOM dot ids at t=0")

        # Exact same dataset, STOCK, WEEKEND_IDS, and CLOUD_COVER as earlier chapters
        if int(snap0["snap"]["stock"]) != knn_stock:
            errors.append(f"[{label}] stock mismatch: got {snap0['snap']['stock']}, expected {knn_stock}")
        lin_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"]) for d in lin_days]
        knn_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"], d["weekend"], d["cloud"]) for d in knn_days]
        curr_lin = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"])) for d in base_dots]
        curr_knn = [
            (d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"]), int(d["weekend"]), int(d["cloud"]))
            for d in base_dots
        ]
        if curr_lin != lin_cmp:
            errors.append(f"[{label}] days differ from {LINEAR_PAGE_REL}")
        if curr_knn != knn_cmp:
            errors.append(f"[{label}] days/cloud/weekend differ from {KNN_PAGE_REL}")
        if set(d["id"] for d in base_dots if int(d["weekend"]) == 1) != knn_wk:
            errors.append(f"[{label}] WEEKEND_IDS differ from {KNN_PAGE_REL}")
        if {d["id"]: int(d["cloud"]) for d in base_dots} != knn_clouds:
            errors.append(f"[{label}] CLOUD_COVER differs from {KNN_PAGE_REL}")

        # Opening fade: 2 colours at t=0, 1 neutral grey colour after fade
        if len(set(snap0["fills0"])) != 2:
            errors.append(f"[{label}] expected 2 initial dot colours at t=0, got {len(set(snap0['fills0']))}")
        grey_fills = await page.evaluate(
            """() => {
              window.mlTest.seek(3.0);
              return Array.from(document.querySelectorAll('#dots-layer circle.dot')).map(d => d.getAttribute('fill'));
            }"""
        )
        if len(set(grey_fills)) != 1:
            errors.append(f"[{label}] expected all 40 dots faded to 1 grey colour at t=3.0, got {len(set(grey_fills))}")

        # Strict DOM identity across entire timeline + every K
        steps = await page.evaluate("() => window.mlTest.steps")
        for st in steps:
            mid = (float(st["start"]) + float(st["end"])) / 2.0
            res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                  const sameDots = dots.length === window.__mlOrigDots.length
                    && dots.every((el, idx) => el === window.__mlOrigDots[idx]);
                  return { sameDots, ids: s.dots.map(d => d.id) };
                }""",
                mid,
            )
            if not res["sameDots"] or res["ids"] != base_ids:
                errors.append(f"[{label}] dot DOM identity broken at step {st['id']}")

        # Independent K-means verification for Start A, Start B, and K=2..5
        scaling = snap0["snap"]["scaling"]
        t_min = float(scaling["tMin"])
        t_span = float(scaling["tMax"]) - t_min
        c_min = float(scaling["cMin"])
        c_span = float(scaling["cMax"]) - c_min
        points = [
            ((float(d["temp"]) - t_min) / t_span, (float(d["cloud"]) - c_min) / c_span)
            for d in base_dots
        ]

        run_a = snap0["snap"]["runs"]["A"]
        run_b = snap0["snap"]["runs"]["B"]
        verify_run(label, run_a, points, errors)
        verify_run(label, run_b, points, errors)

        # Verify Start A and Start B genuinely converge to different partitions
        if partitions_equivalent(run_a["finalAssignments"], run_b["finalAssignments"]):
            errors.append(f"[{label}] Start A and Start B converged to the same partition")
        if not snap0["snap"]["startsDiffer"]:
            errors.append(f"[{label}] page reported startsDiffer=false for Start A vs Start B")

        # Verify live animated SSE never rises during Run A
        a_steps = [st for st in steps if st["id"].startswith("a_")]
        if a_steps:
            t_start = float(a_steps[0]["start"])
            t_end = float(a_steps[-1]["end"]) - 0.05
            prev_sse = float("inf")
            n_samples = 40
            for idx in range(n_samples + 1):
                t = t_start + (t_end - t_start) * (idx / n_samples)
                cur_sse = await page.evaluate("(t) => window.mlTest.seek(t).sse", t)
                if cur_sse is None:
                    errors.append(f"[{label}] live SSE missing at t={t:.2f}")
                    continue
                cur_sse = float(cur_sse)
                if cur_sse > prev_sse + 1e-9:
                    errors.append(
                        f"[{label}] live SSE rose during Start A at t={t:.2f}: {prev_sse:.6f} -> {cur_sse:.6f}"
                    )
                prev_sse = cur_sse

        # Verify K slider values 2..5 match independent computation & share one global sseMax
        expected_global_sse_max = 0.0
        for k_val in (2, 3, 4, 5):
            for sid in ("A", "B"):
                run = await page.evaluate("([k, sid]) => window.mlTest.runKmeans(k, sid)", [k_val, sid])
                verify_run(label, run, points, errors)
                expected_global_sse_max = max(expected_global_sse_max, float(run["initialSse"]))

        seen_sse_maxes: set[float] = set()
        for k_val in (2, 3, 4, 5):
            snap_k = await page.evaluate("(k) => window.mlTest.setK(k)", k_val)
            if int(snap_k["k"]) != k_val or len(snap_k["centres"]) != k_val:
                errors.append(f"[{label}] setK({k_val}) returned k={snap_k['k']} centres={len(snap_k['centres'])}")
            s_max = float(snap_k["sseMax"])
            seen_sse_maxes.add(round(s_max, 9))
            if abs(s_max - expected_global_sse_max) > 1e-9:
                errors.append(
                    f"[{label}] setK({k_val}) sseMax={s_max:.6f} != global max {expected_global_sse_max:.6f}"
                )
            bar_val = await page.evaluate(
                "() => Number(document.getElementById('sse-bar').getAttribute('aria-valuenow'))"
            )
            exp_bar = round(max(0.0, min(100.0, (float(snap_k["sse"]) / s_max) * 100.0)))
            if abs(bar_val - exp_bar) > 1:
                errors.append(
                    f"[{label}] setK({k_val}) sse-bar aria-valuenow={bar_val} != expected {exp_bar}"
                )
            if k_val >= 4:
                cue_check = await page.evaluate(
                    """() => {
                      const nodes = Array.from(document.querySelectorAll('#dot-cues-layer path.dot-cue'));
                      return nodes.filter(el => el.style.display !== 'none').length;
                    }"""
                )
                expected_cues = sum(1 for g in snap_k["assignments"] if int(g) in (3, 4))
                if cue_check != expected_cues:
                    errors.append(
                        f"[{label}] setK({k_val}) visible dot cues={cue_check} != expected {expected_cues}"
                    )
        if len(seen_sse_maxes) != 1:
            errors.append(f"[{label}] sseMax varied across K=2..5: {sorted(seen_sse_maxes)}")

        # Scrubber max attribute must match timeline duration
        scrub_info = await page.evaluate(
            """() => ({
              max: parseFloat(document.getElementById('scrubber').getAttribute('max')),
              dur: window.mlTest.duration
            })"""
        )
        if abs(scrub_info["max"] - scrub_info["dur"]) > 1e-6:
            errors.append(f"[{label}] scrubber max={scrub_info['max']} != duration={scrub_info['dur']}")

        # Step 8 (diff_start_intro) badges start immediately visible at scale >= 0.6 and are keyboard-accessible
        step_by_id = {st["id"]: st for st in steps}
        if "diff_start_intro" in step_by_id:
            di_start = float(step_by_id["diff_start_intro"]["start"])
            badge_info = await page.evaluate(
                """(t) => {
                  window.mlTest.seek(t);
                  return Array.from(document.querySelectorAll('#centres-layer g.centre-badge'))
                    .filter(el => el.style.display !== 'none')
                    .map(el => ({
                      transform: el.getAttribute('transform') || '',
                      tabindex: el.getAttribute('tabindex'),
                      role: el.getAttribute('role'),
                      ariaLabel: el.getAttribute('aria-label') || ''
                    }));
                }""",
                di_start,
            )
            if len(badge_info) != 3:
                errors.append(f"[{label}] diff_start_intro expected 3 visible badges at start, got {len(badge_info)}")
            for b in badge_info:
                ms = re.search(r"scale\(([\d.]+)\)", b["transform"])
                sc = float(ms.group(1)) if ms else 0.0
                if sc < 0.6:
                    errors.append(f"[{label}] diff_start_intro badge scale={sc:.3f} < 0.6 at step start")
                if b["tabindex"] != "0" or b["role"] != "button" or not b["ariaLabel"].strip():
                    errors.append(f"[{label}] centre-badge missing a11y attrs: {b}")

        # Switched-dot spotlight rings, ring legend & target crosshair checks
        if "a_assign_1" in step_by_id:
            a1_mid = (float(step_by_id["a_assign_1"]["start"]) + float(step_by_id["a_assign_1"]["end"])) / 2.0
            a1_res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const rings = Array.from(document.querySelectorAll('#spotlight-rings-layer circle.spotlight-ring'))
                    .filter(el => el.style.display !== 'none' && el.getAttribute('data-kind') === 'switched').length;
                  const rn = document.getElementById('ring-note');
                  const rt = document.getElementById('ring-note-text');
                  return {
                    switched: s.switchedIndices.length,
                    rings,
                    tempLabel: s.formula.tempLabel,
                    ringNoteVisible: Boolean(rn && !rn.hidden),
                    ringNoteText: rt ? rt.textContent.trim() : ''
                  };
                }""",
                a1_mid,
            )
            expected_changed = int(run_a["iterations"][1]["changed"])
            if a1_res["switched"] != expected_changed or a1_res["rings"] != expected_changed:
                errors.append(
                    f"[{label}] a_assign_1 switched rings mismatch: snap={a1_res['switched']} dom={a1_res['rings']} expected={expected_changed}"
                )
            if "avg" not in a1_res["tempLabel"]:
                errors.append(f"[{label}] a_assign_1 expected 'avg' formula chip label, got {a1_res['tempLabel']!r}")
            if not a1_res["ringNoteVisible"] or str(expected_changed) not in a1_res["ringNoteText"]:
                errors.append(
                    f"[{label}] a_assign_1 missing/wrong #ring-note legend: visible={a1_res['ringNoteVisible']} text={a1_res['ringNoteText']!r}"
                )

        if "a_move_0" in step_by_id:
            m0_mid = (float(step_by_id["a_move_0"]["start"]) + float(step_by_id["a_move_0"]["end"])) / 2.0
            m0_res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const layer = document.getElementById('avg-crosshairs-layer');
                  const visCount = Array.from(document.querySelectorAll('#avg-crosshairs-layer g.avg-crosshair'))
                    .filter(el => el.style.display !== 'none').length;
                  return { vis: layer && layer.style.visibility === 'visible', visCount, tempLabel: s.formula.tempLabel };
                }""",
                m0_mid,
            )
            if not m0_res["vis"] or m0_res["visCount"] != 3:
                errors.append(f"[{label}] a_move_0 expected 3 visible avg crosshairs, got {m0_res}")
            if "target" not in m0_res["tempLabel"]:
                errors.append(f"[{label}] a_move_0 expected 'target' formula chip label, got {m0_res['tempLabel']!r}")

        # Independent best-permutation A-vs-B diff ring verification + legend + Part 2 Start A/B keeps ghost rings
        a_final = run_a["finalAssignments"]
        b_final = run_b["finalAssignments"]
        best_perm = min(
            itertools.permutations(range(3)),
            key=lambda p: sum(1 for x, y in zip(a_final, b_final) if p[x] != y),
        )
        expected_diff_idx = [i for i, (x, y) in enumerate(zip(a_final, b_final)) if best_perm[x] != y]
        if "diff_start_end" in step_by_id:
            de_mid = (float(step_by_id["diff_start_end"]["start"]) + float(step_by_id["diff_start_end"]["end"])) / 2.0
            de_res = await page.evaluate(
                """(t) => {
                  const s = window.mlTest.seek(t);
                  const rings = Array.from(document.querySelectorAll('#spotlight-rings-layer circle.spotlight-ring'))
                    .filter(el => el.style.display !== 'none' && el.getAttribute('data-kind') === 'diff').length;
                  const rn = document.getElementById('ring-note');
                  const rt = document.getElementById('ring-note-text');
                  const ep = document.getElementById('elbow-panel');
                  return {
                    diffIdx: s.diffAbIndices,
                    rings,
                    caption: s.caption,
                    ringNoteVisible: Boolean(rn && !rn.hidden),
                    ringNoteText: rt ? rt.textContent.trim() : '',
                    elbowHidden: Boolean(ep && ep.hidden)
                  };
                }""",
                de_mid,
            )
            if de_res["diffIdx"] != expected_diff_idx or de_res["rings"] != len(expected_diff_idx):
                errors.append(
                    f"[{label}] diff_start_end diff rings mismatch: snap={de_res['diffIdx']} dom={de_res['rings']} expected={expected_diff_idx}"
                )
            if expected_diff_idx:
                if not de_res["ringNoteVisible"] or str(len(expected_diff_idx)) not in de_res["ringNoteText"]:
                    errors.append(
                        f"[{label}] diff_start_end missing/wrong #ring-note legend: visible={de_res['ringNoteVisible']} text={de_res['ringNoteText']!r}"
                    )
                if "Solid rings" not in de_res["caption"] or str(len(expected_diff_idx)) not in de_res["caption"]:
                    errors.append(
                        f"[{label}] diff_start_end caption must explain solid rings and exact count ({len(expected_diff_idx)}): {de_res['caption']!r}"
                    )
            if not de_res["elbowHidden"]:
                errors.append(f"[{label}] #elbow-panel should be hidden during Part 2 (diff_start_end)")
            # Clicking Start A and Start B while in Part 2 must keep part=2, showGhost=true, and #ring-note visible
            await page.click("#btn-start-a")
            snap_pa = await page.evaluate(
                """() => ({
                  ...window.mlTest.snapshot(),
                  ringNoteHidden: document.getElementById('ring-note').hidden
                })"""
            )
            if snap_pa["part"] != 2 or not snap_pa["showGhost"] or snap_pa["startId"] != "A":
                errors.append(f"[{label}] Part 2 Start A click lost compare mode: part={snap_pa['part']} showGhost={snap_pa['showGhost']}")
            if expected_diff_idx and snap_pa["ringNoteHidden"]:
                errors.append(f"[{label}] Part 2 Start A click hid #ring-note legend")
            await page.click("#btn-start-b")
            snap_pb = await page.evaluate(
                """() => ({
                  ...window.mlTest.snapshot(),
                  ringNoteHidden: document.getElementById('ring-note').hidden
                })"""
            )
            if snap_pb["part"] != 2 or not snap_pb["showGhost"] or snap_pb["startId"] != "B":
                errors.append(f"[{label}] Part 2 Start B click lost compare mode: part={snap_pb['part']} showGhost={snap_pb['showGhost']}")
            if expected_diff_idx and snap_pb["ringNoteHidden"]:
                errors.append(f"[{label}] Part 2 Start B click hid #ring-note legend")

            # Clicking Next -> from diff_start_end must advance to choose_k
            await page.click("#btn-next")
            snap_adv = await page.evaluate("() => window.mlTest.snapshot()")
            if snap_adv["stepId"] != "choose_k":
                errors.append(f"[{label}] Next from diff_start_end went to {snap_adv['stepId']!r} instead of 'choose_k'")

        # Fault 1: Next -> / ArrowRight on final step (and manual explore) must be disabled / no-op
        if "choose_k" in step_by_id:
            ck_mid = (float(step_by_id["choose_k"]["start"]) + float(step_by_id["choose_k"]["end"])) / 2.0
            await page.evaluate("(t) => window.mlTest.seek(t)", ck_mid)
            next_state = await page.evaluate(
                """() => ({
                  disabled: document.getElementById('btn-next').disabled,
                  t: window.mlTest.snapshot().t,
                  stepIndex: window.mlTest.snapshot().stepIndex
                })"""
            )
            if not next_state["disabled"]:
                errors.append(f"[{label}] #btn-next must be disabled on final step (choose_k at t={ck_mid:.2f})")
            await page.keyboard.press("ArrowRight")
            after_key = await page.evaluate("() => window.mlTest.snapshot()")
            if abs(float(after_key["t"]) - float(next_state["t"])) > 1e-6 or after_key["stepIndex"] != next_state["stepIndex"]:
                errors.append(
                    f"[{label}] ArrowRight moved on final step: t={next_state['t']}->{after_key['t']}, "
                    f"stepIndex={next_state['stepIndex']}->{after_key['stepIndex']}"
                )

            # In manual explore (K=5), #btn-next stays disabled and ArrowRight does not reset K
            await page.evaluate("() => window.mlTest.setK(5)")
            manual_next_disabled = await page.evaluate("() => document.getElementById('btn-next').disabled")
            if not manual_next_disabled:
                errors.append(f"[{label}] #btn-next must be disabled in Part 3 manual explore (K=5)")
            await page.keyboard.press("ArrowRight")
            after_manual_key = await page.evaluate("() => window.mlTest.snapshot()")
            if int(after_manual_key["k"]) != 5 or not after_manual_key["manualMode"]:
                errors.append(
                    f"[{label}] ArrowRight in manual mode reset state: k={after_manual_key['k']} manualMode={after_manual_key['manualMode']}"
                )

            # Fault 3: #elbow-panel shows exact dist^2 for K=2..5 on active Start and clicking switches K
            elbow_check = await page.evaluate(
                """() => {
                  const panel = document.getElementById('elbow-panel');
                  const btns = Array.from(document.querySelectorAll('#elbow-list button[data-elbow-k]'));
                  const s = window.mlTest.snapshot();
                  return {
                    hidden: Boolean(panel && panel.hidden),
                    startId: s.startId,
                    rows: btns.map(b => ({
                      k: Number(b.getAttribute('data-elbow-k')),
                      val: (b.querySelector('.mlm-elbow-val') || {}).textContent || '',
                      pressed: b.getAttribute('aria-pressed')
                    }))
                  };
                }"""
            )
            if elbow_check["hidden"]:
                errors.append(f"[{label}] #elbow-panel hidden on choose_k / manual mode")
            if [r["k"] for r in elbow_check["rows"]] != [2, 3, 4, 5]:
                errors.append(f"[{label}] #elbow-panel rows expected K=[2,3,4,5], got {elbow_check['rows']}")
            for r in elbow_check["rows"]:
                exp_run = await page.evaluate("([k, sid]) => window.mlTest.runKmeans(k, sid)", [r["k"], elbow_check["startId"]])
                exp_val = f"{float(exp_run['finalSse']):.3f}"
                if r["val"].strip() != exp_val:
                    errors.append(
                        f"[{label}] #elbow-panel K={r['k']} value={r['val']!r} != expected {exp_val!r}"
                    )
            await page.click('#elbow-list button[data-elbow-k="4"]')
            snap_e4 = await page.evaluate("() => window.mlTest.snapshot()")
            if int(snap_e4["k"]) != 4:
                errors.append(f"[{label}] clicking #elbow-list K=4 button resulted in k={snap_e4['k']}")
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
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/k-means.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, desktop map >= {MIN_DESKTOP_MAP_W}px, "
        f"same 40 days/cloud/weekend as earlier chapters, DOM dot identity, fade to grey, "
        f"independent k-means iterations for K=2..5 & Start A/B, monotonic total dist^2, "
        f"converged stability, label overlaps, contrast >= 4.5, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
