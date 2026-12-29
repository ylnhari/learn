#!/usr/bin/env python3
"""Check explainers/ml-motion/random-forest.html invariants in Chromium.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/check_ml_forest.py
  python scripts/check_ml_forest.py --root path/to/site
"""

from __future__ import annotations

import argparse
import asyncio
from collections import Counter
import math
import mimetypes
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/random-forest.html"
PREV_TREE_REL = "explainers/ml-motion/decision-tree.html"
PREV_LIN_REL = "explainers/ml-motion/linear-logistic.html"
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
WKND_OBJ_RE = re.compile(r"var\s+WEEKEND_IDS\s*=\s*\{([^}]*)\}\s*;")
WKND_ID_RE = re.compile(r"\b(d\d+)\s*:\s*1\b")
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
    const sr = svg.getBoundingClientRect();
    if (sr.width < 1 || sr.height < 1) continue;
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

  function isVisible(el, stopAt) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
        return false;
      }
      if (cur === stopAt) break;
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

  // 1) Visible SVGs: pairwise text-label overlaps
  for (const svg of document.querySelectorAll('#scene-single, #scene-draw')) {
    const sr = svg.getBoundingClientRect();
    if (sr.width < 1 || sr.height < 1 || !isVisible(svg, document.body)) continue;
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
          issues.push(`svg label overlap in #${svg.id}: "${labels[i].txt}" vs "${labels[j].txt}"`);
        }
      }
    }
  }

  // 2) Visible forest panel: card overlaps, node/vote overlaps, and text clipping inside nodes
  const forest = document.getElementById('forest-panel');
  if (forest && isVisible(forest, document.body)) {
    const cards = Array.from(forest.querySelectorAll('.mlm-tree-card')).filter((c) => isVisible(c, forest));
    for (let i = 0; i < cards.length; i++) {
      const ra = cards[i].getBoundingClientRect();
      for (let j = i + 1; j < cards.length; j++) {
        if (boxesOverlap(ra, cards[j].getBoundingClientRect())) {
          issues.push(`tree card overlap: ${cards[i].getAttribute('data-tree')} vs ${cards[j].getAttribute('data-tree')}`);
        }
      }
      const items = Array.from(cards[i].querySelectorAll('.mlm-tree-head, .mlm-tree-draw, .mlm-node, .mlm-tree-vote'))
        .filter((el) => isVisible(el, cards[i]));
      for (let a = 0; a < items.length; a++) {
        const ea = items[a];
        if (ea.scrollWidth > ea.clientWidth + 2) {
          issues.push(`node overflow in ${cards[i].getAttribute('data-tree')}: "${(ea.textContent || '').trim().slice(0, 24)}" (${ea.scrollWidth} > ${ea.clientWidth})`);
        }
        const bra = ea.getBoundingClientRect();
        for (let b = a + 1; b < items.length; b++) {
          const eb = items[b];
          if (ea.contains(eb) || eb.contains(ea)) continue;
          if (boxesOverlap(bra, eb.getBoundingClientRect())) {
            issues.push(`card inner overlap in ${cards[i].getAttribute('data-tree')}: "${(ea.textContent || '').trim().slice(0, 18)}" vs "${(eb.textContent || '').trim().slice(0, 18)}"`);
          }
        }
      }
    }

    // Tally slots overlap / overflow
    const slots = Array.from(forest.querySelectorAll('.mlm-vote-slot')).filter((el) => isVisible(el, forest));
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].scrollWidth > slots[i].clientWidth + 2) {
        issues.push(`tally slot overflow: "${(slots[i].textContent || '').trim()}"`);
      }
      const ra = slots[i].getBoundingClientRect();
      for (let j = i + 1; j < slots.length; j++) {
        if (boxesOverlap(ra, slots[j].getBoundingClientRect())) {
          issues.push(`tally slot overlap: ${i} vs ${j}`);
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


def parse_chapter_dataset(path: Path, parse_weekend: bool = False) -> tuple[int, list[dict]]:
    text = path.read_text(encoding="utf-8")
    m_stock = STOCK_RE.search(text)
    if not m_stock:
        raise ValueError(f"Could not parse STOCK from {path}")
    stock = int(m_stock.group(1))
    wknd_set: set[str] = set()
    if parse_weekend:
        m_wk = WKND_OBJ_RE.search(text)
        if not m_wk:
            raise ValueError(f"Could not parse WEEKEND_IDS from {path}")
        wknd_set = set(WKND_ID_RE.findall(m_wk.group(1)))
    rows = []
    for m in RAW_DAY_RE.finditer(text):
        cups = int(m.group(3))
        did = m.group(1)
        row = {
            "id": did,
            "temp": float(m.group(2)),
            "cups": cups,
            "soldOut": 1 if cups >= stock else 0,
        }
        if parse_weekend:
            row["weekend"] = 1 if did in wknd_set else 0
        rows.append(row)
    return stock, rows


def group_stats_ind(rows: list[dict]) -> dict:
    n = len(rows)
    yes = sum(int(r["soldOut"]) for r in rows)
    no = n - yes
    if n == 0:
        return {"n": 0, "yes": 0, "no": 0, "gini": 0.0, "pred": 0, "predLabel": "No", "predPct": 0, "mistakes": 0}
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
        "predLabel": "Yes" if pred == 1 else "No",
        "mistakes": mistakes,
        "predPct": math.floor((py if pred == 1 else pn) * 100 + 0.5),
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


def exhaustive_best_split_ind(rows: list[dict]) -> dict | None:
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


def grow_small_tree_ind(rows: list[dict]) -> dict:
    total_n = len(rows) or 1
    root_stats = group_stats_ind(rows)
    root_split = exhaustive_best_split_ind(rows) if root_stats["gini"] > 1e-12 else None
    if not root_split or root_split["weightedGini"] >= root_stats["gini"] - 1e-12:
        return {"isLeaf": True, "stats": root_stats, "split": None, "left": None, "right": None, "rows": rows}

    left_node = {"isLeaf": True, "stats": root_split["leftStats"], "split": None, "left": None, "right": None, "rows": root_split["left"]}
    right_node = {"isLeaf": True, "stats": root_split["rightStats"], "split": None, "left": None, "right": None, "rows": root_split["right"]}

    l_cand = exhaustive_best_split_ind(root_split["left"]) if (root_split["leftStats"]["n"] >= 2 and root_split["leftStats"]["gini"] > 1e-12) else None
    r_cand = exhaustive_best_split_ind(root_split["right"]) if (root_split["rightStats"]["n"] >= 2 and root_split["rightStats"]["gini"] > 1e-12) else None

    l_gain = (root_split["leftStats"]["n"] / total_n) * (root_split["leftStats"]["gini"] - l_cand["weightedGini"]) if (l_cand and l_cand["weightedGini"] < root_split["leftStats"]["gini"] - 1e-12) else 0.0
    r_gain = (root_split["rightStats"]["n"] / total_n) * (root_split["rightStats"]["gini"] - r_cand["weightedGini"]) if (r_cand and r_cand["weightedGini"] < root_split["rightStats"]["gini"] - 1e-12) else 0.0

    if l_gain > 1e-12 or r_gain > 1e-12:
        if r_gain > l_gain + 1e-12:
            chosen, c_stats, c_gain, side = r_cand, root_split["rightStats"], r_gain, "right"
        else:
            chosen, c_stats, c_gain, side = l_cand, root_split["leftStats"], l_gain, "left"
        child = {
            "isLeaf": False,
            "stats": c_stats,
            "split": {"feature": chosen["feature"], "threshold": chosen["threshold"], "weightedGini": chosen["weightedGini"], "gain": c_gain},
            "left": {"isLeaf": True, "stats": chosen["leftStats"], "split": None, "left": None, "right": None, "rows": chosen["left"]},
            "right": {"isLeaf": True, "stats": chosen["rightStats"], "split": None, "left": None, "right": None, "rows": chosen["right"]},
        }
        if side == "right":
            right_node = child
        else:
            left_node = child

    return {
        "isLeaf": False,
        "stats": root_stats,
        "split": {
            "feature": root_split["feature"],
            "threshold": root_split["threshold"],
            "weightedGini": root_split["weightedGini"],
            "gain": root_stats["gini"] - root_split["weightedGini"],
        },
        "left": left_node,
        "right": right_node,
    }


def predict_tree_ind(node: dict, temp: float, is_wknd: int) -> dict:
    cur = node
    while not cur["isLeaf"] and cur["split"]:
        sp = cur["split"]
        go_left = (temp <= sp["threshold"]) if sp["feature"] == "temp" else bool(is_wknd)
        cur = cur["left"] if go_left else cur["right"]
    return cur["stats"]


def verify_tree_structure(ind_node: dict, js_node: dict, path: str, errors: list[str], label: str) -> None:
    if bool(ind_node["isLeaf"]) != bool(js_node["isLeaf"]):
        errors.append(f"[{label}] {path} isLeaf mismatch: js={js_node['isLeaf']} ind={ind_node['isLeaf']}")
        return
    for key in ("n", "yes", "no", "pred", "predPct"):
        if int(ind_node["stats"][key]) != int(js_node["stats"][key]):
            errors.append(f"[{label}] {path} stats.{key} mismatch: js={js_node['stats'][key]} ind={ind_node['stats'][key]}")
    if abs(float(ind_node["stats"]["gini"]) - float(js_node["stats"]["gini"])) > 1e-9:
        errors.append(f"[{label}] {path} gini mismatch: js={js_node['stats']['gini']} ind={ind_node['stats']['gini']}")
    if not ind_node["isLeaf"]:
        isp = ind_node["split"]
        jsp = js_node["split"]
        if isp["feature"] != jsp["feature"]:
            errors.append(f"[{label}] {path} split feature mismatch: js={jsp['feature']} ind={isp['feature']}")
        if abs(float(isp["threshold"]) - float(jsp["threshold"])) > 1e-9:
            errors.append(f"[{label}] {path} split threshold mismatch: js={jsp['threshold']} ind={isp['threshold']}")
        if abs(float(isp["weightedGini"]) - float(jsp["weightedGini"])) > 1e-9:
            errors.append(f"[{label}] {path} weightedGini mismatch: js={jsp['weightedGini']} ind={isp['weightedGini']}")
        verify_tree_structure(ind_node["left"], js_node["left"], f"{path}.left", errors, label)
        verify_tree_structure(ind_node["right"], js_node["right"], f"{path}.right", errors, label)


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
            ("p1_single", 2.0),
            ("p1_sway", 8.5),
            ("p2_draw_mid", 13.5),
            ("p2_draw_end", 17.0),
            ("p2_grow", 22.2),
            ("p2_walk_mid", 25.2),
            ("p2_vote", 31.5),
        ]
        for step_label, t in sample_times:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(50)
            for item in await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_LABEL_OVERLAPS_JS):
                errors.append(f"[{label} @ {step_label}] {item}")
            for item in await page.evaluate(CHECK_CONTRAST_JS):
                errors.append(f"[{label} @ {step_label}] {item}")

            if step_label == "p1_single":
                p1_check = await page.evaluate(
                    """() => ({
                      demoTxt: (document.getElementById('single-demo-txt')?.textContent || '').trim(),
                      valAns: (document.getElementById('val-answer')?.textContent || '').trim(),
                      valYes: (document.getElementById('val-yes')?.textContent || '').trim(),
                      valNo: (document.getElementById('val-no')?.textContent || '').trim(),
                    })"""
                )
                if "25.8°C" not in p1_check["demoTxt"]:
                    errors.append(f"[{label} @ {step_label}] missing visible 25.8°C demo label: {p1_check['demoTxt']!r}")
                if "(100%)" not in p1_check["valAns"]:
                    errors.append(f"[{label} @ {step_label}] single-tree vote share ({p1_check['valYes']} / {p1_check['valNo']}) should display 100%, got {p1_check['valAns']!r}")

            if step_label == "p1_sway":
                sway_check = await page.evaluate(
                    """() => {
                      const box = document.getElementById('box-cool').getBoundingClientRect();
                      const dots = Array.from(document.querySelectorAll('#dots-layer circle.dot'));
                      const inside = dots.filter((d) => {
                        const r = d.getBoundingClientRect();
                        const cx = r.left + r.width / 2;
                        const cy = r.top + r.height / 2;
                        return cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
                      }).map((d) => d.getAttribute('data-id'));
                      return {
                        count: inside.length,
                        hasD21: inside.includes('d21'),
                        hasD22: inside.includes('d22'),
                        valAns: (document.getElementById('val-answer')?.textContent || '').trim(),
                        wkdyBadge: (document.getElementById('badge-wkdy-text')?.textContent || '').trim(),
                      };
                    }"""
                )
                if sway_check["count"] != 19 or sway_check["hasD21"] or sway_check["hasD22"]:
                    errors.append(f"[{label} @ {step_label}] Cooler box should hold exactly 19 dots without d21/d22: {sway_check}")
                if "(100%)" not in sway_check["valAns"]:
                    errors.append(f"[{label} @ {step_label}] single-tree sway vote share should display 100%, got {sway_check['valAns']!r}")
                if "tie" not in sway_check["wkdyBadge"].lower() or "no" not in sway_check["wkdyBadge"].lower():
                    errors.append(f"[{label} @ {step_label}] tied Weekday leaf badge should explain tie-break (e.g. TIE -> NO), got {sway_check['wkdyBadge']!r}")

            if step_label == "p2_draw_mid":
                mid_draw = await page.evaluate(
                    """() => {
                      const legendOut = document.getElementById('legend-out');
                      const trayDots = Array.from(document.querySelectorAll('#draw-tray-slots circle'))
                        .filter((_, idx) => idx % 3 === 1);
                      const dashedTray = trayDots.filter((el) => {
                        const da = el.getAttribute('stroke-dasharray');
                        return da && da !== 'none';
                      }).length;
                      return {
                        legendOutHidden: !!(legendOut && legendOut.hidden),
                        dashedTray,
                      };
                    }"""
                )
                if not mid_draw["legendOutHidden"]:
                    errors.append(f"[{label} @ {step_label}] #legend-out should stay hidden until pick 40 completes")
                if mid_draw["dashedTray"] > 0:
                    errors.append(f"[{label} @ {step_label}] unfilled tray slots must not use dashed 'Left out' style: dashedTray={mid_draw['dashedTray']}")

            if step_label == "p2_draw_end":
                draw_check = await page.evaluate(
                    """() => {
                      const t1 = window.mlTest.snapshot().forest[0];
                      const legendOut = document.getElementById('legend-out');
                      const poolDots = Array.from(document.querySelectorAll('#draw-pool-dots circle'))
                        .filter((_, idx) => idx % 3 === 2);
                      const dashedPool = poolDots.filter((el) => {
                        const da = el.getAttribute('stroke-dasharray');
                        return da && da !== 'none';
                      }).length;
                      return {
                        traySub: (document.getElementById('draw-tray-sub')?.textContent || '').trim(),
                        expected: `${t1.uniqueCount} unique + ${t1.extraPicksCount} repeats = 40`,
                        legendOutHidden: !!(legendOut && legendOut.hidden),
                        dashedPool,
                        expectedLeftOut: t1.leftOutCount,
                      };
                    }"""
                )
                if draw_check["traySub"] != draw_check["expected"]:
                    errors.append(f"[{label} @ {step_label}] draw header mismatch: {draw_check['traySub']!r} != {draw_check['expected']!r}")
                if draw_check["legendOutHidden"]:
                    errors.append(f"[{label} @ {step_label}] #legend-out should be visible once pick 40 completes")
                if draw_check["dashedPool"] != draw_check["expectedLeftOut"]:
                    errors.append(f"[{label} @ {step_label}] dashed pool dots ({draw_check['dashedPool']}) != leftOutCount ({draw_check['expectedLeftOut']})")

            if step_label == "p2_vote" and width == 1280:
                row_check = await page.evaluate(
                    """() => {
                      const cards = Array.from(document.querySelectorAll('.mlm-tree-card'));
                      const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
                      return { count: cards.length, minTop: Math.min(...tops), maxTop: Math.max(...tops) };
                    }"""
                )
                if row_check["count"] != 7 or (row_check["maxTop"] - row_check["minTop"]) > 2:
                    errors.append(f"[{label} @ {step_label}] expected 7 trees on one desktop row, got {row_check}")

            if step_label == "p2_vote" and width == 390:
                phone_check = await page.evaluate(
                    """() => {
                      const cards = Array.from(document.querySelectorAll('.mlm-tree-card'));
                      const widths = cards.map(c => Math.round(c.getBoundingClientRect().width));
                      const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
                      const tryBottom = document.getElementById('try-row').getBoundingClientRect().bottom;
                      return {
                        count: cards.length,
                        minW: Math.min(...widths),
                        rowSpread: Math.max(...tops) - Math.min(...tops),
                        tryBottom: Math.round(tryBottom),
                      };
                    }"""
                )
                if phone_check["count"] != 7 or phone_check["minW"] < 140:
                    errors.append(f"[{label} @ {step_label}] phone trees too narrow or missing: {phone_check}")
                if phone_check["rowSpread"] > 2:
                    errors.append(f"[{label} @ {step_label}] phone trees should be a single horizontal carousel row: {phone_check}")
                if phone_check["tryBottom"] > height + 2:
                    errors.append(f"[{label} @ {step_label}] phone #try-row bottom {phone_check['tryBottom']}px exceeds {height}px viewport")
    except Exception as exc:
        errors.append(f"[{label}] exception: {str(exc)[:240]}")
    finally:
        closing[0] = True
        await context.close()

    return errors, bg_color


async def check_math_and_invariants(
    browser,
    root_resolved: Path,
    file_cache: dict[Path, bytes],
) -> list[str]:
    label = "invariants"
    errors: list[str] = []
    closing = [False]
    url = f"{FAKE_ORIGIN}/{quote(PAGE_REL, safe='/')}"

    prev_lin_path = root_resolved / PREV_LIN_REL
    prev_tree_path = root_resolved / PREV_TREE_REL
    if not prev_lin_path.is_file() or not prev_tree_path.is_file():
        return [f"[{label}] missing previous chapter files"]
    lin_stock, lin_days = parse_chapter_dataset(prev_lin_path, parse_weekend=False)
    tree_stock, tree_days = parse_chapter_dataset(prev_tree_path, parse_weekend=True)
    if lin_stock != tree_stock:
        errors.append(f"[{label}] previous chapters disagree on STOCK")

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

        snap = await page.evaluate("() => window.mlTest.seek(31.5)")
        base_dots = snap["dots"]
        if len(base_dots) != 40:
            errors.append(f"[{label}] expected 40 dots, got {len(base_dots)}")
        if int(snap["stock"]) != lin_stock:
            errors.append(f"[{label}] stock mismatch: got {snap['stock']}, expected {lin_stock}")

        lin_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"]) for d in lin_days]
        curr_lin_cmp = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"])) for d in base_dots]
        if curr_lin_cmp != lin_cmp:
            errors.append(f"[{label}] dataset differs from {PREV_LIN_REL}")

        tree_cmp = [(d["id"], d["temp"], d["cups"], d["soldOut"], d["weekend"]) for d in tree_days]
        curr_tree_cmp = [(d["id"], float(d["temp"]), int(d["cups"]), int(d["soldOut"]), int(d["weekend"])) for d in base_dots]
        if curr_tree_cmp != tree_cmp:
            errors.append(f"[{label}] dataset/weekend flags differ from {PREV_TREE_REL}")

        by_id = {d["id"]: d for d in base_dots}

        # Single tree matches decision-tree.html exhaustive best splits
        st = snap["singleTree"]
        root_best = exhaustive_best_split_ind(base_dots)
        warm_best = exhaustive_best_split_ind(root_best["right"])
        if st["split1"]["feature"] != root_best["feature"] or abs(float(st["split1"]["threshold"]) - float(root_best["threshold"])) > 1e-6:
            errors.append(f"[{label}] singleTree split1 mismatch: {st['split1']} vs {root_best['threshold']}")
        if st["split2"]["feature"] != warm_best["feature"] or abs(float(st["split2"]["threshold"]) - float(warm_best["threshold"])) > 1e-6:
            errors.append(f"[{label}] singleTree split2 mismatch: {st['split2']} vs {warm_best['feature']}/{warm_best['threshold']}")

        # Sway tree (dropping d21, d22) matches exhaustive best search and shifts the cut
        sw = snap["swayTree"]
        dropped = set(sw["droppedIds"])
        sway_rows = [d for d in base_dots if d["id"] not in dropped]
        sway_best = exhaustive_best_split_ind(sway_rows)
        if sw["split1"]["feature"] != sway_best["feature"] or abs(float(sw["split1"]["threshold"]) - float(sway_best["threshold"])) > 1e-6:
            errors.append(f"[{label}] swayTree split1 mismatch: {sw['split1']} vs {sway_best['feature']}/{sway_best['threshold']}")
        if abs(float(sw["split1"]["threshold"]) - float(st["split1"]["threshold"])) < 0.1:
            errors.append(f"[{label}] swayTree did not shift cut away from singleTree")
        if sw["demoFlip"]["fullPred"] == sw["demoFlip"]["swayPred"]:
            errors.append(f"[{label}] swayTree demo day did not flip prediction: {sw['demoFlip']}")

        # Bootstrap draws & independent split verification across all 7 trees
        forest = snap["forest"]
        if len(forest) != 7:
            errors.append(f"[{label}] expected 7 trees, got {len(forest)}")

        ind_trees = []
        for tr in forest:
            tid = tr["id"]
            picks = tr["picks"]
            if len(picks) != 40:
                errors.append(f"[{label}] {tid} expected 40 picks, got {len(picks)}")
                continue
            bad_ids = [pid for pid in picks if pid not in by_id]
            if bad_ids:
                errors.append(f"[{label}] {tid} invalid pick ids: {bad_ids[:5]}")
                continue

            counter = Counter(picks)
            uniq_c = len(counter)
            dup_days_c = sum(1 for v in counter.values() if v >= 2)
            left_out_c = 40 - uniq_c
            if uniq_c >= 40 or dup_days_c <= 0:
                errors.append(f"[{label}] {tid} bootstrap draw has no repeats: uniq={uniq_c}, dup={dup_days_c}")
            if tr["uniqueCount"] != uniq_c or tr["repeatDaysCount"] != dup_days_c or tr["leftOutCount"] != left_out_c or tr["extraPicksCount"] != 40 - uniq_c:
                errors.append(f"[{label}] {tid} draw summary mismatch: {tr}")
            for did in by_id:
                if int(tr["counts"].get(did, -1)) != int(counter.get(did, 0)):
                    errors.append(f"[{label}] {tid} count mismatch for {did}")
                    break

            boot_rows = [by_id[pid] for pid in picks]
            ind_root = grow_small_tree_ind(boot_rows)
            ind_trees.append(ind_root)
            verify_tree_structure(ind_root, tr["root"], f"{tid}.root", errors, label)

        # Verify vote tally equals independent tree votes across multiple (temp, weekend) inputs
        vote_cases = [
            (18.0, 0),
            (25.4, 1),
            (25.8, 1),
            (26.4, 0),
            (27.5, 0),
            (27.5, 1),
            (32.0, 1),
            (35.5, 0),
        ]
        for temp, is_wknd in vote_cases:
            res = await page.evaluate(
                """([temp, isWknd]) => {
                  window.mlTest.seek(31.5);
                  const slider = document.getElementById('temp-slider');
                  slider.value = String(temp);
                  slider.dispatchEvent(new Event('input', { bubbles: true }));
                  document.getElementById(isWknd ? 'btn-wknd' : 'btn-wkdy').click();
                  return {
                    snap: window.mlTest.snapshot(),
                    valYes: (document.getElementById('val-yes').textContent || '').trim(),
                    valNo: (document.getElementById('val-no').textContent || '').trim(),
                    valAns: (document.getElementById('val-answer').textContent || '').trim(),
                    tallyYes: (document.getElementById('tally-yes').textContent || '').trim(),
                    tallyNo: (document.getElementById('tally-no').textContent || '').trim(),
                    tallyWin: (document.getElementById('tally-winner').textContent || '').trim(),
                    readout: (document.getElementById('try-readout').textContent || '').trim(),
                  };
                }""",
                [temp, is_wknd],
            )
            s_now = res["snap"]
            if abs(float(s_now["t"]) - 31.5) > 1e-6:
                errors.append(f"[{label}] interactive try mutated currentT from 31.5 to {s_now['t']}")
            if abs(float(s_now["walker"]["temp"]) - temp) > 1e-6:
                errors.append(f"[{label}] slider snapped temp {temp} to {s_now['walker']['temp']}")
            ind_yes = 0
            for idx, ind_root in enumerate(ind_trees):
                ind_leaf = predict_tree_ind(ind_root, temp, is_wknd)
                js_vote = s_now["forest"][idx]["vote"]
                if int(js_vote["vote"]) != int(ind_leaf["pred"]) or js_vote["predLabel"] != ind_leaf["predLabel"]:
                    errors.append(f"[{label}] vote mismatch ({temp}, wknd={is_wknd}) tree {idx+1}: js={js_vote} ind={ind_leaf}")
                ind_yes += int(ind_leaf["pred"])
            ind_no = 7 - ind_yes
            ind_maj = "Yes" if ind_yes > ind_no else "No"
            ind_win = max(ind_yes, ind_no)
            ind_pct = round((ind_win / 7.0) * 100)
            tl = s_now["tally"]
            if tl["yes"] != ind_yes or tl["no"] != ind_no or tl["majorityLabel"] != ind_maj or tl["sharePct"] != ind_pct:
                errors.append(f"[{label}] tally mismatch ({temp}, wknd={is_wknd}): js={tl} ind=({ind_yes}Y,{ind_no}N,{ind_maj},{ind_pct}%)")
            if res["valYes"] != f"{ind_yes}/7" or res["valNo"] != f"{ind_no}/7":
                errors.append(f"[{label}] formula bar counts mismatch ({temp}, wknd={is_wknd}): {res['valYes']}, {res['valNo']}")
            if f"{ind_maj}" not in res["valAns"] or f"{ind_pct}%" not in res["valAns"]:
                errors.append(f"[{label}] formula bar answer mismatch ({temp}, wknd={is_wknd}): {res['valAns']!r}")
            if f"{ind_yes}/7" not in res["tallyYes"] or f"{ind_no}/7" not in res["tallyNo"]:
                errors.append(f"[{label}] DOM tally mismatch ({temp}, wknd={is_wknd}): {res['tallyYes']!r}, {res['tallyNo']!r}")
            if ind_maj not in res["tallyWin"] or f"{ind_pct}%" not in res["tallyWin"]:
                errors.append(f"[{label}] DOM tally winner mismatch ({temp}, wknd={is_wknd}): {res['tallyWin']!r}")
            if not PCT_RE.search(res["readout"]):
                errors.append(f"[{label}] readout missing '%' ({temp}, wknd={is_wknd}): {res['readout']!r}")

        # Verify UI/a11y/wording invariants
        ui = await page.evaluate(
            """() => ({
              playAria: document.getElementById('btn-play')?.getAttribute('aria-label'),
              formula: (document.getElementById('formula-display')?.textContent || '').replace(/\\s+/g, ' ').trim(),
              hasWordPercent: /\\bpercent\\b/i.test(document.querySelector('main')?.innerText || ''),
              sliderLabel: (document.querySelector('label[for="temp-slider"]')?.textContent || '').trim(),
            })"""
        )
        if ui["playAria"] is not None:
            errors.append(f"[{label}] #btn-play should not hardcode aria-label: {ui['playAria']!r}")
        if "forest answer" not in ui["formula"].lower() or "majority of tree votes" not in ui["formula"].lower():
            errors.append(f"[{label}] formula bar wording mismatch: {ui['formula']!r}")
        if ui["hasWordPercent"]:
            errors.append(f"[{label}] visible page text uses word 'percent' instead of '%'")
        if ui["sliderLabel"] != "New day (°C):":
            errors.append(f"[{label}] slider label mismatch: {ui['sliderLabel']!r}")

        # Verify step 6 caption explicitly specifies 'first split' and matches computed root splits
        vote_cap = await page.evaluate("() => window.mlTest.seek(31.5).caption")
        jumped_root = [
            tr for tr in forest
            if tr["root"]["split"]
            and tr["root"]["split"]["feature"] == "temp"
            and abs(float(tr["root"]["split"]["threshold"]) - float(sw["split1"]["threshold"])) < 0.05
        ]
        held_root = [
            tr for tr in forest
            if tr["root"]["split"]
            and tr["root"]["split"]["feature"] == st["split1"]["feature"]
            and abs(float(tr["root"]["split"]["threshold"]) - float(st["split1"]["threshold"])) < 0.05
        ]
        if jumped_root and "first split" not in vote_cap.lower():
            errors.append(f"[{label}] step 6 caption should specify 'first split': {vote_cap!r}")
        if len(jumped_root) == 1 and 0 < len(held_root) < len(forest) - 1:
            expected_kept = f"{len(held_root)} kept"
            if expected_kept not in vote_cap:
                errors.append(f"[{label}] step 6 caption missing computed count {expected_kept!r}: {vote_cap!r}")

        # Fixed-seed reproducibility on fresh reload
        first_picks = [tr["picks"] for tr in forest]
        await page.reload(wait_until="load", timeout=30000)
        await page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.snapshot)")
        second_picks = await page.evaluate("() => window.mlTest.snapshot().forest.map(t => t.picks)")
        if first_picks != second_picks:
            errors.append(f"[{label}] bootstrap draws changed across reload (not fixed seed)")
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

            errors.extend(await check_math_and_invariants(browser, root_resolved, file_cache))
            errors.extend(await check_reduced_motion(browser, root_resolved, file_cache))
        finally:
            await browser.close()

    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/random-forest.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, same 40 days/weekend flags as previous chapters, "
        f"fixed-seed bootstrap draws of 40 picks with repeats, independent best Gini splits, "
        f"vote tally matches trees, label overlaps, contrast >= 4.5, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
