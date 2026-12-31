#!/usr/bin/env python3
"""Check that every Watch step on 3d/transformer/index.html draws visible content at t = 0.

Opens the page in headless Chromium (Playwright), verifies there is only one
declaration of `view` in the page scripts (catching shadowing bugs that hide
all stations), checks initial load, and steps through every Watch step at its
first frame (t = 0, not playing).

Verifies what a reader actually sees:
- the step's station is not hidden;
- opaque WebGL canvas pixels inside the step's projected station box after a
  render tick (`tf.advance` with a small positive dt);
- visible 3D mesh/instance counts with non-zero scale and opacity (via
  window.__tf.drawn when present, and directly from station matrices when not);
- visible labels (sentence word labels on `tokens`, matrix labels on all other
  stations).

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

INSPECT_STEP_JS = r"""
(stepIdx) => {
  const tf = window.__tf;
  if (!tf) return { error: 'window.__tf missing' };
  if (!tf.webgl) return { error: 'WebGL did not initialize (three.js missing or WebGL unavailable)' };
  const isInitial = stepIdx === -1;
  const s = isInitial ? 0 : stepIdx;
  const step = tf.steps[s];
  if (!step) return { error: `step ${s} not found` };
  const stId = Array.isArray(step.st) ? step.st[0] : step.st;
  const st = tf.stations.find(x => x.id === stId);
  if (!st) return { error: `station ${stId} not found` };

  if (!isInitial) {
    tf.go(s);
  }

  const cw = document.querySelector('#cw');
  const card = document.querySelector('#card');
  const W = cw.clientWidth;
  const Hh = cw.clientHeight;
  const cr = card.getBoundingClientRect();
  const wr = cw.getBoundingClientRect();
  const phone = matchMedia('(max-width:760px)').matches;
  const offX = phone ? 0 : Math.max(0, (cr.right - wr.left) / 2 * 0.92);
  const offY = phone ? 24 : 0;
  const viewAspect = Math.max(0.3, (W - offX * 2) / (Hh - offY * 2));
  const fov = 32;
  const tanHalfV = Math.tan(fov * Math.PI / 360);
  const tanHalfH = tanHalfV * viewAspect;

  const dirLen = Math.hypot(0.3, 0.22, 1);
  const dir = [0.3 / dirLen, 0.22 / dirLen, 1 / dirLen];
  const bmin = st.box.min, bmax = st.box.max;
  const c = [(bmin.x + bmax.x) / 2, (bmin.y + bmax.y) / 2, (bmin.z + bmax.z) / 2];
  const sz = [bmax.x - bmin.x, bmax.y - bmin.y, bmax.z - bmin.z];
  const d = Math.max(sz[0] / 2 / tanHalfH * 1.1, (sz[1] / 2 + 0.9) / tanHalfV * 1.1 * 1.08) + sz[2];
  const pos = [c[0] + dir[0] * d, c[1] + dir[1] * d, c[2] + dir[2] * d];
  if (!isInitial) {
    tf.cam(pos, c);
  }
  // Advance a small positive step so matrices, chips, render buffer, and labels are updated.
  // For go(s) + cam(), fly.t === 1 and phase === 'fly', so this flips to 'anim' with t === 0.
  tf.advance(0.001);

  // Project st.box onto CSS viewport pixels to measure only this station's pixels.
  const fLen = Math.hypot(c[0] - pos[0], c[1] - pos[1], c[2] - pos[2]);
  const fwd = [(c[0] - pos[0]) / fLen, (c[1] - pos[1]) / fLen, (c[2] - pos[2]) / fLen];
  const rLen = Math.hypot(-fwd[2], fwd[0]) || 1;
  const rgt = [-fwd[2] / rLen, 0, fwd[0] / rLen];
  const up = [
    rgt[1] * fwd[2] - rgt[2] * fwd[1],
    rgt[2] * fwd[0] - rgt[0] * fwd[2],
    rgt[0] * fwd[1] - rgt[1] * fwd[0],
  ];
  const focal = (Hh / 2) / tanHalfV;
  let x0 = W, y0 = Hh, x1 = 0, y1 = 0;
  for (const px of [bmin.x, bmax.x]) {
    for (const py of [bmin.y, bmax.y]) {
      for (const pz of [bmin.z, bmax.z]) {
        const rx = px - pos[0], ry = py - pos[1], rz = pz - pos[2];
        const xc = rx * rgt[0] + ry * rgt[1] + rz * rgt[2];
        const yc = rx * up[0] + ry * up[1] + rz * up[2];
        const zc = rx * fwd[0] + ry * fwd[1] + rz * fwd[2];
        if (zc <= 0.1) continue;
        const sx = (W / 2 + offX) + (xc / zc) * focal;
        const sy = (Hh / 2 + offY) - (yc / zc) * focal;
        if (sx < x0) x0 = sx;
        if (sy < y0) y0 = sy;
        if (sx > x1) x1 = sx;
        if (sy > y1) y1 = sy;
      }
    }
  }
  const cardRight = phone ? 0 : Math.max(0, cr.right - wr.left);
  const rx0 = Math.max(0, Math.floor(Math.max(x0, cardRight)));
  const ry0 = Math.max(0, Math.floor(y0));
  const rx1 = Math.min(W, Math.ceil(x1));
  const ry1 = Math.min(Hh, Math.ceil(y1));

  const glCanvas = document.querySelector('#c3d');
  const off = document.createElement('canvas');
  off.width = W;
  off.height = Hh;
  const ctx = off.getContext('2d');
  ctx.drawImage(glCanvas, 0, 0, W, Hh);
  let opaquePixels = 0;
  if (rx1 > rx0 && ry1 > ry0) {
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

  const countLabels = (sel) => [...document.querySelectorAll(sel)].filter(el => {
    const cs = getComputedStyle(el);
    return cs.visibility === 'visible' && parseFloat(cs.opacity || '1') > 0.1;
  }).length;
  const chipLabels = countLabels('#labels .lb.chip3d');
  const matLabels = countLabels('#labels .lb.mt');

  return {
    step: s,
    label: isInitial ? 'initial load (step 1)' : `step ${s + 1} (${stId})`,
    stationId: stId,
    stationHidden: !!st.hidden,
    playing: !!tf.W_.playing,
    t: tf.W_.t,
    p: st.p,
    matCount: st.mats ? st.mats.length : 0,
    matInstances,
    drawn,
    opaquePixels,
    chipLabels,
    matLabels,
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


def evaluate_results(results: list[dict], view_decl_lines: list[int] | None = None) -> list[str]:
    """Return human-readable failure messages for any shadowed `view` or blank Watch step."""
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


def check_watch_steps(root: Path = ROOT, page_rel: str = DEFAULT_PAGE) -> list[str]:
    """Open the transformer page in headless Chromium and check every Watch step at t = 0."""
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
            context = browser.new_context(
                viewport={"width": 1280, "height": 720},
                device_scale_factor=1,
            )
            page = context.new_page()
            page.route("**/*", _make_route_handler(root))
            url = f"{FAKE_ORIGIN}/{page_rel.lstrip('/')}"
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => window.__tfReady === true", timeout=20000)
            # Let the initial animation frame and ResizeObserver settle before measuring.
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => r()))")

            step_count = page.evaluate("() => window.__tf && window.__tf.steps ? window.__tf.steps.length : 0")
            if not step_count:
                return evaluate_results([{"label": "page", "error": "window.__tf.steps is missing or empty"}], view_decl_lines)

            # Inspect initial load state before any go() call, then every step at its first frame.
            results.append(page.evaluate(INSPECT_STEP_JS, -1))
            for idx in range(step_count):
                results.append(page.evaluate(INSPECT_STEP_JS, idx))
        finally:
            browser.close()

    return evaluate_results(results, view_decl_lines=view_decl_lines)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Verify every Watch step in 3d/transformer/index.html draws at t = 0.")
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
    print(f"OK: all Watch steps in {args.page} draw visible content on initial load and at t = 0.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
