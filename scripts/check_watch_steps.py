#!/usr/bin/env python3
"""Check that every Watch step on 3d/transformer/index.html renders visibly at t = 0
using the page's own camera (never moving it with window.__tf.cam).

Checks:
1. Only one declaration of `view` exists in inline scripts (no shadowing).
2. Desktop (1280x720) with reduced_motion='no-preference' AND 'reduce':
   - Initial load (no hash) and #step-5 render the right station on load without
     calling go() or cam(), verified with real WebGL draw calls and opaque pixels
     on the first frame.
   - Every Watch step (1..15) at its first frame after the page's own camera
     arrives: station is not hidden, geometry projects inside the viewport and
     outside the card (via window.__tf.projBox when present), instances have
     non-zero scale/opacity, and primary labels are visible.
3. Mobile (390x844):
   - Initial load renders a real WebGL frame with opaque pixels.
   - Every Watch step at its first frame renders visibly with no clipped labels
     and no overlapping visible labels inside #labels (also checks the end of
     step 2 where token IDs are visible).

Performance: after each page's first real frame verifies WebGL rendering, an
init-script guard skips WebGL rasterization (`draw*` / `clear`) for the rest of
that page's step checks so CPU SwiftShader is not spent re-rasterizing shadow
maps and clearcoat materials during fly animations. All camera, matrix,
projection, instance, and label-box checks still execute in full.

Run from the repo root:
  python scripts/check_watch_steps.py
  python scripts/check_watch_steps.py --root path/to/site
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PAGE = "3d/transformer/index.html"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
MIN_OPAQUE_PIXELS = 50
MIN_TOKEN_LABELS = 5
MIN_MAT_LABELS = 1
MIN_VISIBLE_BOX_FRAC = 0.75
EDGE_TOL_PX = 36.0
INITIAL_HASHES = ("", "#step-5")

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
    ".woff2": "font/woff2",
    ".ico": "image/x-icon",
}

CHROMIUM_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

SCRIPT_RE = re.compile(r"<script\b([^>]*)>([\s\S]*?)</script>", re.I)
TYPE_ATTR_RE = re.compile(r'\btype\s*=\s*["\']?([^"\'\s>]+)', re.I)
COMMENT_OR_STRING_RE = re.compile(
    r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|`(?:\\.|[^`\\])*`|//[^\n]*|/\*[\s\S]*?\*/'
)
VIEW_DECL_RE = re.compile(r"\b(?:const|let|var)\s+view\s*(?=[=;,])")

# Lets the first real frame (and PMREM setup) draw normally to prove WebGL works,
# then allows skipping expensive CPU SwiftShader rasterization during fly loops.
RASTER_STUB_JS = r"""
(() => {
  window.__tfSkipRaster = false;
  window.__tfRealDraws = 0;
  for (const Ctx of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!Ctx || !Ctx.prototype) continue;
    for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const orig = Ctx.prototype[fn];
      if (typeof orig !== 'function') continue;
      Ctx.prototype[fn] = function () {
        if (window.__tfSkipRaster) return;
        window.__tfRealDraws++;
        return orig.apply(this, arguments);
      };
    }
    const origClear = Ctx.prototype.clear;
    if (typeof origClear === 'function') {
      Ctx.prototype.clear = function () {
        if (window.__tfSkipRaster) return;
        return origClear.apply(this, arguments);
      };
    }
  }
})();
"""

INSPECT_STEP_JS = r"""
({ stepIdx, modeLabel, checkOverlaps, finishStep, checkPixels }) => {
  const tf = window.__tf;
  if (!tf) return { error: 'window.__tf missing' };
  if (!tf.webgl) return { error: 'WebGL did not initialize (three.js missing or WebGL unavailable)' };
  const isInitial = stepIdx === -1;
  if (!isInitial) {
    tf.go(stepIdx);
    // Let the page's own camera fly finish without calling tf.cam().
    for (let k = 0; k < 80 && tf.W_.phase === 'fly'; k++) {
      tf.advance(0.05);
    }
  }
  const s = tf.W_.step;
  const step = tf.steps[s];
  if (!step) return { error: `step ${s} not found` };
  const stId = Array.isArray(step.st) ? step.st[0] : step.st;
  const st = tf.stations.find(x => x.id === stId);
  if (!st) return { error: `station ${stId} not found` };

  if (finishStep) {
    for (let k = 0; k < 40 && tf.W_.phase !== 'hold'; k++) {
      tf.advance(0.05);
    }
  } else if (isInitial) {
    // Ensure a render tick and label placement happen using the page's own camera.
    tf.advance(0.001);
  }

  const cw = document.querySelector('#cw');
  const card = document.querySelector('#card');
  const W = cw.clientWidth;
  const Hh = cw.clientHeight;
  const cr = card.getBoundingClientRect();
  const wr = cw.getBoundingClientRect();
  const phone = matchMedia('(max-width:760px)').matches;
  const cardRight = phone ? 0 : Math.max(0, cr.right - wr.left);

  // Use the page's own camera projection when available (never moves camera).
  const proj = typeof tf.projBox === 'function' ? tf.projBox(st.idx) : null;
  let rx0 = Math.max(0, Math.floor(cardRight));
  let ry0 = 0;
  let rx1 = W;
  let ry1 = Hh;
  if (proj) {
    rx0 = Math.max(0, Math.floor(Math.max(proj.x0, cardRight)));
    ry0 = Math.max(0, Math.floor(proj.y0));
    rx1 = Math.min(W, Math.ceil(proj.x1));
    ry1 = Math.min(Hh, Math.ceil(proj.y1));
  }

  let opaquePixels = 0;
  if (checkPixels && rx1 > rx0 && ry1 > ry0) {
    const glCanvas = document.querySelector('#c3d');
    const off = document.createElement('canvas');
    off.width = W;
    off.height = Hh;
    const ctx = off.getContext('2d');
    ctx.drawImage(glCanvas, 0, 0, W, Hh);
    const data = ctx.getImageData(rx0, ry0, rx1 - rx0, ry1 - ry0).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] >= 200) opaquePixels++;
    }
  }

  const drawn = typeof tf.drawn === 'function' ? tf.drawn(st.idx) : null;

  let matInstances = 0;
  if (Array.isArray(st.mats)) {
    for (const m of st.mats) {
      if (!m.group || !m.group.visible || !m.mesh || !m.mesh.visible) continue;
      const op = m.mesh.material && m.mesh.material.opacity !== undefined ? m.mesh.material.opacity : 1;
      if (op <= 0.01) continue;
      const arr = m.mesh.instanceMatrix ? m.mesh.instanceMatrix.array : null;
      if (!arr) continue;
      const cnt = m.mesh.count || 0;
      for (let i = 0; i < cnt; i++) {
        const o = i * 16;
        const sx = Math.hypot(arr[o], arr[o + 1], arr[o + 2]);
        const sy = Math.hypot(arr[o + 4], arr[o + 5], arr[o + 6]);
        const sz = Math.hypot(arr[o + 8], arr[o + 9], arr[o + 10]);
        if (sx > 0.01 && sy > 0.01 && sz > 0.01) matInstances++;
      }
    }
  }

  const isVisibleLabel = (el) => {
    const cs = getComputedStyle(el);
    return cs.visibility === 'visible' && parseFloat(cs.opacity || '1') > 0.1;
  };
  const countLabels = (sel) => [...document.querySelectorAll(sel)].filter(isVisibleLabel).length;
  const chipLabels = countLabels('#labels .lb.chip3d');
  const matLabels = countLabels('#labels .lb.mt');

  const labelClips = [];
  const labelOverlaps = [];
  if (checkOverlaps) {
    const vis = [...document.querySelectorAll('#labels .lb')].filter(isVisibleLabel).map(el => {
      const r = el.getBoundingClientRect();
      return {
        txt: (el.textContent || '').trim().slice(0, 24),
        l: r.left - wr.left,
        r: r.right - wr.left,
        t: r.top - wr.top,
        b: r.bottom - wr.top,
      };
    });
    for (const v of vis) {
      if (v.l < -2 || v.r > W + 2 || v.t < -2 || v.b > Hh + 2) {
        labelClips.push(`${v.txt} [${Math.round(v.l)},${Math.round(v.t)},${Math.round(v.r)},${Math.round(v.b)}]`);
      }
    }
    for (let i = 0; i < vis.length; i++) {
      for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        if (!(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b)) {
          labelOverlaps.push(`"${a.txt}" overlaps "${b.txt}"`);
        }
      }
    }
  }

  const suffix = finishStep ? ' (end)' : '';
  return {
    step: s,
    label: `${modeLabel} ${isInitial ? `initial load step ${s + 1}` : `step ${s + 1}`} (${stId})${suffix}`,
    stationId: stId,
    stationHidden: !!st.hidden,
    playing: !!tf.W_.playing,
    t: tf.W_.t,
    p: st.p,
    viewportW: W,
    viewportH: Hh,
    cardRight,
    proj,
    matCount: st.mats ? st.mats.length : 0,
    matInstances,
    drawn,
    checkedPixels: !!checkPixels,
    opaquePixels,
    realDraws: typeof window.__tfRealDraws === 'number' ? window.__tfRealDraws : null,
    chipLabels,
    matLabels,
    labelClips,
    labelOverlaps,
    rect: [rx0, ry0, rx1, ry1],
  };
}
"""


def _strip_comments_and_strings(js: str) -> str:
    def repl(match: re.Match[str]) -> str:
        return re.sub(r"[^\n]", " ", match.group(0))

    return COMMENT_OR_STRING_RE.sub(repl, js)


def find_view_declarations(html_text: str) -> list[int]:
    """Return 1-based line numbers of `const|let|var view` declarations in inline JS."""
    lines: list[int] = []
    for match in SCRIPT_RE.finditer(html_text):
        attrs, body = match.group(1), match.group(2)
        tm = TYPE_ATTR_RE.search(attrs)
        if tm and tm.group(1).lower() not in ("text/javascript", "application/javascript", "module"):
            continue
        base_line = html_text.count("\n", 0, match.start(2)) + 1
        cleaned = _strip_comments_and_strings(body)
        for decl in VIEW_DECL_RE.finditer(cleaned):
            lines.append(base_line + cleaned.count("\n", 0, decl.start()))
    return lines


def _check_projection(label: str, r: dict) -> list[str]:
    proj = r.get("proj")
    if not proj:
        return []
    errors: list[str] = []
    w = float(r.get("viewportW", proj.get("w", 0)))
    h = float(r.get("viewportH", proj.get("h", 0)))
    card_right = float(r.get("cardRight", 0))
    x0, y0, x1, y1 = float(proj["x0"]), float(proj["y0"]), float(proj["x1"]), float(proj["y1"])
    in_front = int(proj.get("inFront", 0))
    if in_front < 8:
        errors.append(f"{label}: station box has only {in_front}/8 corners in front of camera")
        return errors
    cx = (x0 + x1) / 2.0
    cy = (y0 + y1) / 2.0
    if not (card_right <= cx <= w and 0 <= cy <= h):
        errors.append(
            f"{label}: station center ({cx:.0f},{cy:.0f}) outside visible stage "
            f"[{card_right:.0f}..{w:.0f}, 0..{h:.0f}]"
        )
    if (
        x0 < card_right - EDGE_TOL_PX
        or x1 > w + EDGE_TOL_PX
        or y0 < -EDGE_TOL_PX
        or y1 > h + EDGE_TOL_PX
    ):
        errors.append(
            f"{label}: station box [{x0:.0f},{y0:.0f},{x1:.0f},{y1:.0f}] extends outside "
            f"visible stage [{card_right:.0f}..{w:.0f}, 0..{h:.0f}]"
        )
    box_area = max(0.0, x1 - x0) * max(0.0, y1 - y0)
    vis_w = max(0.0, min(x1, w) - max(x0, card_right))
    vis_h = max(0.0, min(y1, h) - max(y0, 0.0))
    frac = (vis_w * vis_h / box_area) if box_area > 0 else 0.0
    if frac < MIN_VISIBLE_BOX_FRAC:
        errors.append(
            f"{label}: only {frac * 100:.0f}% of station box is visible outside the card "
            f"(min {MIN_VISIBLE_BOX_FRAC * 100:.0f}%)"
        )
    return errors


def evaluate_results(results: list[dict], view_decl_lines: list[int] | None = None) -> list[str]:
    """Return human-readable failure messages for any shadowed `view`, framing bug, label bug, or blank step."""
    errors: list[str] = []
    if view_decl_lines is not None and len(view_decl_lines) > 1:
        line_list = ", ".join(str(n) for n in view_decl_lines)
        errors.append(
            f"multiple declarations of `view` found on lines {line_list} "
            "(inner shadowing breaks applyState/labels)"
        )
    for r in results:
        label = r.get("label", f"step {r.get('step', '?')}")
        if r.get("error"):
            errors.append(f"{label}: {r['error']}")
            continue
        if r.get("playing"):
            errors.append(f"{label}: expected not playing at first frame")
        if r.get("stationHidden"):
            errors.append(f"{label}: station {r.get('stationId')} is hidden")
        errors.extend(_check_projection(label, r))
        if r.get("checkedPixels", True):
            real_draws = r.get("realDraws")
            if real_draws is not None and int(real_draws) <= 0:
                errors.append(f"{label}: no real WebGL draw calls occurred on first frame")
            opaque = int(r.get("opaquePixels", 0))
            if opaque < MIN_OPAQUE_PIXELS:
                errors.append(
                    f"{label}: drew only {opaque} opaque pixel(s) in station rect "
                    f"{r.get('rect')} (min {MIN_OPAQUE_PIXELS})"
                )
        drawn = r.get("drawn")
        if drawn is not None and int(drawn.get("visible", 0)) <= 0:
            errors.append(f"{label}: window.__tf.drawn reported 0 visible meshes/instances")
        if int(r.get("matCount", 0)) > 0 and int(r.get("matInstances", 0)) <= 0:
            errors.append(f"{label}: station has {r['matCount']} matrices but 0 visible instances")
        if r.get("stationId") == "tokens":
            if int(r.get("chipLabels", 0)) < MIN_TOKEN_LABELS:
                errors.append(
                    f"{label}: only {r.get('chipLabels', 0)} visible token word label(s) "
                    f"(expected >= {MIN_TOKEN_LABELS})"
                )
        elif int(r.get("matLabels", 0)) < MIN_MAT_LABELS:
            errors.append(
                f"{label}: only {r.get('matLabels', 0)} visible matrix label(s) "
                f"(expected >= {MIN_MAT_LABELS})"
            )
        for clip in r.get("labelClips") or ():
            errors.append(f"{label}: clipped label {clip}")
        for ov in r.get("labelOverlaps") or ():
            errors.append(f"{label}: overlapping labels: {ov}")
    return errors


def _make_route_handler(root: Path):
    root_resolved = root.resolve()

    def handler(route):
        url = route.request.url
        parsed = urlsplit(url)
        if parsed.scheme != "http" or parsed.hostname != FAKE_HOST:
            route.continue_()
            return
        rel = unquote(parsed.path).lstrip("/")
        target = (root_resolved / rel).resolve()
        try:
            target.relative_to(root_resolved)
        except ValueError:
            route.fulfill(status=403, body="forbidden")
            return
        if not target.is_file():
            route.fulfill(status=404, body="not found")
            return
        ctype = MIME_TYPES.get(target.suffix.lower(), "application/octet-stream")
        route.fulfill(status=200, content_type=ctype, body=target.read_bytes())

    return handler


def _load_page(browser, root: Path, page_rel: str, *, width: int, height: int, reduced_motion: str, url_hash: str = ""):
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=1,
        reduced_motion=reduced_motion,
    )
    context.add_init_script(RASTER_STUB_JS)
    page = context.new_page()
    page.route("**/*", _make_route_handler(root))
    url = f"{FAKE_ORIGIN}/{page_rel.lstrip('/')}{url_hash}"
    page.goto(url, wait_until="domcontentloaded", timeout=30000)
    page.wait_for_function("() => window.__tfReady === true", timeout=20000)
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")
    return context, page


def check_watch_steps(
    root: Path = ROOT,
    page_rel: str = DEFAULT_PAGE,
    *,
    modes: tuple[str, ...] = ("no-preference", "reduce"),
    initial_hashes: tuple[str, ...] = INITIAL_HASHES,
    steps: tuple[int, ...] | None = None,
    check_mobile: bool = True,
) -> list[str]:
    """Open the transformer page in headless Chromium and check Watch steps using its own camera."""
    page_path = (root / page_rel).resolve()
    if not page_path.is_file():
        return [f"page not found: {page_rel}"]
    view_decl_lines = find_view_declarations(page_path.read_text(encoding="utf-8"))

    try:
        from playwright.sync_api import sync_playwright
    except ModuleNotFoundError:
        return ["Playwright for Python is not installed (pip install playwright)."]

    results: list[dict] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=CHROMIUM_ARGS)
        try:
            # Desktop checks under both no-preference and reduced motion.
            for rm in modes:
                mode_label = f"[desktop {rm}]"
                for url_hash in initial_hashes:
                    ctx, page = _load_page(
                        browser, root, page_rel, width=1280, height=720, reduced_motion=rm, url_hash=url_hash
                    )
                    try:
                        # First frame runs with real WebGL draw calls and opaque pixel verification.
                        results.append(
                            page.evaluate(
                                INSPECT_STEP_JS,
                                {
                                    "stepIdx": -1,
                                    "modeLabel": mode_label,
                                    "checkOverlaps": False,
                                    "finishStep": False,
                                    "checkPixels": True,
                                },
                            )
                        )
                        if url_hash == "":
                            step_count = page.evaluate(
                                "() => window.__tf && window.__tf.steps ? window.__tf.steps.length : 0"
                            )
                            if not step_count:
                                return evaluate_results(
                                    [{"label": f"{mode_label} page", "error": "window.__tf.steps is missing or empty"}],
                                    view_decl_lines,
                                )
                            step_indices = range(step_count) if steps is None else [i for i in steps if 0 <= i < step_count]
                            if step_indices:
                                # Skip CPU rasterization after the first real frame proved WebGL renders.
                                page.evaluate("() => { window.__tfSkipRaster = true; }")
                            for idx in step_indices:
                                results.append(
                                    page.evaluate(
                                        INSPECT_STEP_JS,
                                        {
                                            "stepIdx": idx,
                                            "modeLabel": mode_label,
                                            "checkOverlaps": False,
                                            "finishStep": False,
                                            "checkPixels": False,
                                        },
                                    )
                                )
                    finally:
                        ctx.close()

            # Mobile (390x844) pass: real frame check on load, then fast label/framing check on all steps.
            if check_mobile:
                ctx, page = _load_page(
                    browser, root, page_rel, width=390, height=844, reduced_motion="no-preference"
                )
                try:
                    results.append(
                        page.evaluate(
                            INSPECT_STEP_JS,
                            {
                                "stepIdx": -1,
                                "modeLabel": "[mobile 390px]",
                                "checkOverlaps": True,
                                "finishStep": False,
                                "checkPixels": True,
                            },
                        )
                    )
                    step_count = page.evaluate("() => window.__tf && window.__tf.steps ? window.__tf.steps.length : 0")
                    step_indices = range(step_count) if steps is None else [i for i in steps if 0 <= i < step_count]
                    page.evaluate("() => { window.__tfSkipRaster = true; }")
                    for idx in step_indices:
                        results.append(
                            page.evaluate(
                                INSPECT_STEP_JS,
                                {
                                    "stepIdx": idx,
                                    "modeLabel": "[mobile 390px]",
                                    "checkOverlaps": True,
                                    "finishStep": False,
                                    "checkPixels": False,
                                },
                            )
                        )
                    if step_count > 1 and (steps is None or 1 in steps):
                        results.append(
                            page.evaluate(
                                INSPECT_STEP_JS,
                                {
                                    "stepIdx": 1,
                                    "modeLabel": "[mobile 390px]",
                                    "checkOverlaps": True,
                                    "finishStep": True,
                                    "checkPixels": False,
                                },
                            )
                        )
                finally:
                    ctx.close()
        finally:
            browser.close()

    return evaluate_results(results, view_decl_lines=view_decl_lines)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Verify every Watch step in 3d/transformer/index.html renders visibly.")
    parser.add_argument("--root", type=Path, default=ROOT, help="Site root directory (default: repo root).")
    parser.add_argument("--page", default=DEFAULT_PAGE, help=f"Repo-relative HTML path (default: {DEFAULT_PAGE}).")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    args = parse_args(argv)
    errors = check_watch_steps(root=args.root, page_rel=args.page)
    if errors:
        print(f"FAILED: {len(errors)} Watch step issue(s) in {args.page}:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(
        f"OK: all Watch steps in {args.page} render inside the viewport with visible labels "
        "(desktop normal, desktop reduced motion, and 390px mobile)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
