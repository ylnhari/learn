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

        # Check key steps for overflow, SVG font size >= 11px, HTML font size >= 11px, and SVG clipping.
        sample_times = [
            ("p1_squares", 9.5),
            ("p1_predict", 22.4),
            ("p2_linear_fail", 30.8),
            ("p2_predict_cut", 39.6),
        ]
        for step_label, t in sample_times:
            await page.evaluate("(t) => window.mlTest.seek(t)", t)
            await page.wait_for_timeout(40)
            issues = await page.evaluate(CHECK_LAYOUT_AND_TEXT_JS)
            for item in issues:
                errors.append(f"[{label} @ {step_label}] {item}")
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
    parser = argparse.ArgumentParser(description="Check explainers/ml-motion/linear-logistic.html.")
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
        f"(viewports={VIEWPORTS}, themes={THEMES}, dot/curve identity, OLS & SSE monotonicity, "
        f"logistic MLE & bounds & percentages, font >= 11px, reduced motion)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
