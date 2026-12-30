#!/usr/bin/env python3
"""Playwright verification script for explainers/kv-cache/motion.html.

Run from repo root:
    python scripts/check_kv_motion.py

Exit 0 if every check passes; exit 1 with clear failure messages otherwise.
"""
from __future__ import annotations

import functools
import http.server
import math
import re
import sys
import threading
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ModuleNotFoundError:
    print("FAIL: Playwright for Python is not installed (pip install playwright).", file=sys.stderr)
    raise SystemExit(1)

PAGE_PATH = "explainers/kv-cache/motion.html"
VIEWPORTS = [
    (1280, 720),
    (1920, 1080),
    (390, 844),
    (375, 812),
]
SAMPLE_DT = 0.5
SMOOTH_DT = 1.0 / 30.0
VIEWPORT_TOL = 4.0
OVERLAP_TOL_AREA = 2.0
MAX_JUMP_PX = 65.0
NUM_TOL = 1e-6

# Independent seed data (must match explainers/kv-cache/motion.html)
TOKENS = ["The", "cat", "sat", "on", "the", "mat"]
PROMPT_TOKENS = ["The", "cat", "sat", "on"]
SEED_EMB = {
    "The": [1, 0],
    "cat": [1, 1],
    "sat": [2, 1],
    "on": [0, 1],
    "the": [1, -1],
    "mat": [2, 0],
}
SEED_W = {
    "W_Q": [[1, 0], [1, 1]],
    "W_K": [[1, 1], [0, 1]],
    "W_V": [[1, 2], [1, 1]],
}

REQUIRED_STEP_IDS = [
    "places",
    "embed",
    "qkv",
    "roles",
    "attention",
    "waste",
    "cache",
    "loop",
    "prefill",
    "size",
    "budget",
    "paged",
    "batch",
    "prefix",
    "disagg",
    "payoff",
]

ACT2_STEP_IDS = ["prefill", "size", "budget", "paged", "batch", "prefix", "disagg"]

REQUIRED_TEXTS_BY_STEP = {
    "places": ["gpu memory", "gpu compute"],
    "qkv": ["w_q", "w_k", "w_v"],
    "attention": ["attention", "softmax", "sqrt(d_k)"],
    "cache": ["kv cache", "not kept"],
    "loop": ["kv cache", "write", "read"],
    "prefill": ["prefill", "decode", "reading"],
    "size": ["128 kib", "512 kib", "64 kib", "gqa", "fp8", "turboquant"],
    "budget": ["example", "weights", "working", "kv pool", "16", "2", "6", "24", "49,152"],
    "paged": ["block table", "16", "0", "4", "9", "between requests", "10 free", "10 free slots inside #9"],
    "batch": ["continuous", "preempt", "12"],
    "prefix": ["prefix", "response", "prompt caching", "4", "2"],
    "disagg": ["gpu 1", "gpu 2", "prefill", "decode", "ship kv"],
    "payoff": ["15", "6", "4 + 5 + 6", "4 + 1 + 1", "128 kib", "125 mib", "llama-3.1-8b"],
}


def parse_color(c: str | None) -> tuple[float, float, float, float] | None:
    if not c:
        return None
    s = c.strip().lower()
    if s.startswith("#"):
        h = s[1:]
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) == 6:
            return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 1.0)
        return None
    m = re.match(r"rgba?\(([^)]+)\)", s)
    if not m:
        return None
    parts = [p.strip() for p in m.group(1).split(",")]
    if len(parts) < 3:
        return None
    r, g, b = float(parts[0]), float(parts[1]), float(parts[2])
    a = float(parts[3]) if len(parts) >= 4 else 1.0
    return (r, g, b, a)


def rel_lum(rgb: tuple[float, float, float]) -> float:
    def ch(v: float) -> float:
        x = max(0.0, min(1.0, v / 255.0))
        return x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(rgb[0]) + 0.7152 * ch(rgb[1]) + 0.0722 * ch(rgb[2])


def contrast_ratio(
    fg_str: str | None,
    bg_str: str | None,
    fallback_bg: tuple[float, float, float],
    bg_alpha: float = 1.0,
    fg_alpha: float = 1.0,
) -> float | None:
    fg = parse_color(fg_str)
    bg = parse_color(bg_str)
    if fg is None or bg is None:
        return None
    ba = bg[3] * max(0.0, min(1.0, bg_alpha))
    bg_rgb = (
        bg[0] * ba + fallback_bg[0] * (1 - ba),
        bg[1] * ba + fallback_bg[1] * (1 - ba),
        bg[2] * ba + fallback_bg[2] * (1 - ba),
    )
    fa = fg[3] * max(0.0, min(1.0, fg_alpha))
    fg_rgb = (
        fg[0] * fa + bg_rgb[0] * (1 - fa),
        fg[1] * fa + bg_rgb[1] * (1 - fa),
        fg[2] * fa + bg_rgb[2] * (1 - fa),
    )
    l1, l2 = rel_lum(fg_rgb), rel_lum(bg_rgb)
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


def static_lint_source(html: str, errors: list[str]) -> None:
    if "--site-bar-h" not in html:
        errors.append("static: motion.html missing var(--site-bar-h, 0px) sticky-bar height offset")
    # Every drawArc3D call inside renderFrame must sit inside a pushItem(...) callback
    m_start = html.find("function renderFrame(")
    if m_start >= 0:
        body = html[m_start:]
        for m in re.finditer(r"(?<!function )drawArc3D\(", body):
            line_start = body.rfind("\n", 0, m.start()) + 1
            ctx_prev = body[max(0, m.start() - 260):m.start()]
            line = body[line_start:m.start()]
            if "pushItem(" not in line and "pushItem(" not in ctx_prev:
                errors.append(f"static: drawArc3D outside pushItem near: {line.strip()[:60]}")
        # pushItem must sort by squared Euclidean distance (not camera-plane Z dot product)
        m_push = re.search(r"const pushItem = \(worldPos, fn\) => \{.*?\n\s*\};", body, re.DOTALL)
        if not m_push or "dx * dx + dy * dy + dz * dz" not in m_push.group(0):
            errors.append("static: pushItem must sort by squared Euclidean distance (dx*dx + dy*dy + dz*dz)")
        elif "v3Dot" in m_push.group(0):
            errors.append("static: pushItem must not sort by v3Dot(d, cam.forward)")
        # Shelf-lip word labels must render inside overlayFns after drawList.sort(...)
        idx_sort = body.find("drawList.sort(")
        idx_overlay_run = body.find("for (const fn of overlayFns) fn();")
        if idx_sort < 0 or idx_overlay_run < 0 or idx_overlay_run < idx_sort:
            errors.append("static: overlayFns must execute after drawList.sort(...) so shelf word tags stay visible")
        if "overlayFns.push(" not in body or "shelfLabels.push(" not in body:
            errors.append("static: shelf-lip word tags must be pushed into overlayFns and exported in shelfLabels")
    # No literal canvas font size < 13px
    for m in re.finditer(r"ctx\.font\s*=\s*[`'\"][^`'\"]*?\b(\d+(?:\.\d+)?)px", html):
        sz = float(m.group(1))
        if sz < 12.9:
            errors.append(f"static: ctx.font size {sz}px < 13px minimum")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        pass


class QuietServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def start_server(root: Path) -> tuple[QuietServer, int]:
    handler = functools.partial(QuietHandler, directory=str(root))
    httpd = QuietServer(("127.0.0.1", 0), handler)
    port = int(httpd.server_address[1])
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def mat_vec(x: list[float], m: list[list[float]]) -> list[float]:
    return [
        x[0] * m[0][0] + x[1] * m[1][0],
        x[0] * m[0][1] + x[1] * m[1][1],
    ]


def dot(a: list[float], b: list[float]) -> float:
    return a[0] * b[0] + a[1] * b[1]


def softmax(xs: list[float]) -> list[float]:
    mx = max(xs)
    exps = [math.exp(v - mx) for v in xs]
    s = sum(exps)
    return [e / s for e in exps]


def recompute_expected_numbers() -> dict:
    q = {tok: mat_vec(SEED_EMB[tok], SEED_W["W_Q"]) for tok in TOKENS}
    k = {tok: mat_vec(SEED_EMB[tok], SEED_W["W_K"]) for tok in TOKENS}
    v = {tok: mat_vec(SEED_EMB[tok], SEED_W["W_V"]) for tok in TOKENS}
    sqrt_dk = math.sqrt(2.0)

    attention = {}
    for q_tok, end_idx in (("on", 3), ("the", 4), ("mat", 5)):
        keys = TOKENS[: end_idx + 1]
        scores = [dot(q[q_tok], k[kt]) for kt in keys]
        scaled = [s / sqrt_dk for s in scores]
        shares = softmax(scaled)
        out = [
            sum(shares[i] * v[keys[i]][0] for i in range(len(keys))),
            sum(shares[i] * v[keys[i]][1] for i in range(len(keys))),
        ]
        attention[q_tok] = {
            "keys": keys,
            "scores": scores,
            "scaled": scaled,
            "shares": shares,
            "output": out,
        }

    bytes_per_token = 32 * 8 * 128 * 2 * 2
    kib_per_token = bytes_per_token / 1024
    mib_1000 = (bytes_per_token * 1000) / (1024 * 1024)

    return {
        "q": q,
        "k": k,
        "v": v,
        "attention": attention,
        "counts": {"withoutCache": 4 + 5 + 6, "withCache": 4 + 1 + 1, "saved": (4 + 5 + 6) - (4 + 1 + 1)},
        "llama": {
            "bytesPerToken": bytes_per_token,
            "kibPerToken": kib_per_token,
            "mibFor1000": mib_1000,
        },
    }


def vec_close(a: list[float], b: list[float], tol: float = NUM_TOL) -> bool:
    return len(a) == len(b) and all(abs(float(x) - float(y)) <= tol for x, y in zip(a, b))


def verify_numbers(actual: dict, errors: list[str], tag: str) -> None:
    exp = recompute_expected_numbers()
    for name in ("q", "k", "v"):
        for tok in TOKENS:
            got = actual.get(name, {}).get(tok)
            if got is None or not vec_close(got, exp[name][tok]):
                errors.append(f"{tag}: {name}[{tok}] mismatch got={got} expected={exp[name][tok]}")

    for q_tok, e_att in exp["attention"].items():
        a_att = actual.get("attention", {}).get(q_tok, {})
        if a_att.get("keys") != e_att["keys"]:
            errors.append(f"{tag}: attention[{q_tok}].keys mismatch got={a_att.get('keys')} expected={e_att['keys']}")
        if not vec_close(a_att.get("scores", []), e_att["scores"]):
            errors.append(f"{tag}: attention[{q_tok}].scores mismatch")
        if not vec_close(a_att.get("scaled", []), e_att["scaled"]):
            errors.append(f"{tag}: attention[{q_tok}].scaled mismatch")
        shares = a_att.get("shares", [])
        if not vec_close(shares, e_att["shares"]):
            errors.append(f"{tag}: attention[{q_tok}].shares mismatch")
        if abs(sum(float(s) for s in shares) - 1.0) > 1e-6:
            errors.append(f"{tag}: attention[{q_tok}].shares sum={sum(shares)} != 1.0")
        if not vec_close(a_att.get("output", []), e_att["output"]):
            errors.append(f"{tag}: attention[{q_tok}].output mismatch got={a_att.get('output')} expected={e_att['output']}")

    c = actual.get("counts", {})
    for key, expected_val in exp["counts"].items():
        if c.get(key) != expected_val:
            errors.append(f"{tag}: counts.{key}={c.get(key)} expected {expected_val}")

    ll = actual.get("llama", {})
    for key, expected_val in exp["llama"].items():
        if abs(float(ll.get(key, -1)) - float(expected_val)) > 1e-6:
            errors.append(f"{tag}: llama.{key}={ll.get(key)} expected {expected_val}")

    # Act II independent recomputations
    sz = actual.get("size", {})
    exp_mha_kib = (32 * 32 * 128 * 2 * 2) / 1024
    exp_gqa_kib = (32 * 8 * 128 * 2 * 2) / 1024
    exp_fp8_kib = (32 * 8 * 128 * 1 * 2) / 1024
    if sz.get("gqaRatio") != 4:
        errors.append(f"{tag}: size.gqaRatio={sz.get('gqaRatio')} expected 4")
    for k_name, ev in (("mhaKib", exp_mha_kib), ("gqaBf16Kib", exp_gqa_kib), ("gqaFp8Kib", exp_fp8_kib)):
        if abs(float(sz.get(k_name, -1)) - ev) > 1e-6:
            errors.append(f"{tag}: size.{k_name}={sz.get(k_name)} expected {ev}")

    bg = actual.get("budget", {})
    if bg.get("weightsGib", -1) + bg.get("workspaceGib", -1) + bg.get("kvPoolGib", -1) != bg.get("totalGib", -2):
        errors.append(f"{tag}: budget parts do not sum to totalGib ({bg})")
    exp_max_toks = int((6 * 1024 * 1024) // exp_gqa_kib)
    if bg.get("maxTokensBf16") != exp_max_toks:
        errors.append(f"{tag}: budget.maxTokensBf16={bg.get('maxTokensBf16')} expected {exp_max_toks}")

    pg = actual.get("paged", {})
    if pg.get("blocksNeeded") != math.ceil(38 / 16):
        errors.append(f"{tag}: paged.blocksNeeded={pg.get('blocksNeeded')} expected 3")
    if pg.get("reservedTokens") != 48 or pg.get("unusedInLast") != 10:
        errors.append(f"{tag}: paged reserved/unused mismatch ({pg})")

    for ph in actual.get("batch", []):
        reqs = ph.get("requests", {})
        all_blks = [b for arr in reqs.values() for b in arr]
        if len(all_blks) != len(set(all_blks)):
            errors.append(f"{tag}: batch phase '{ph.get('name')}' has duplicate block ownership")
        if ph.get("used") != len(all_blks) or ph.get("used", -1) + ph.get("free", -1) != 12:
            errors.append(f"{tag}: batch phase '{ph.get('name')}' counts do not add up ({ph})")

    pf = actual.get("prefix", {})
    shared = set(pf.get("sharedBlocks", []))
    ra = set(pf.get("reqABlocks", []))
    rb = set(pf.get("reqBBlocks", []))
    if not shared or not shared.issubset(ra & rb):
        errors.append(f"{tag}: prefix sharedBlocks {shared} not truly shared by A={ra} and B={rb}")
    if pf.get("physicalUsed") != len(ra | rb) or pf.get("savedBlocks") != (len(ra) + len(rb) - len(ra | rb)):
        errors.append(f"{tag}: prefix physical/saved block counts mismatch ({pf})")


def rect_overlap_area(a: dict, b: dict) -> float:
    x0 = max(float(a["x"]), float(b["x"]))
    y0 = max(float(a["y"]), float(b["y"]))
    x1 = min(float(a["x"]) + float(a["w"]), float(b["x"]) + float(b["w"]))
    y1 = min(float(a["y"]) + float(a["h"]), float(b["y"]) + float(b["h"]))
    if x1 <= x0 or y1 <= y0:
        return 0.0
    return (x1 - x0) * (y1 - y0)


def point_in_poly(px: float, py: float, poly: list[dict]) -> bool:
    inside = False
    n = len(poly)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = float(poly[i]["x"]), float(poly[i]["y"])
        xj, yj = float(poly[j]["x"]), float(poly[j]["y"])
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / ((yj - yi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


def seg_intersects_rect(p0: dict, p1: dict, rect: dict) -> bool:
    x0, y0 = float(p0["x"]), float(p0["y"])
    x1, y1 = float(p1["x"]), float(p1["y"])
    dx, dy = x1 - x0, y1 - y0
    rmin_x, rmin_y = float(rect["x"]), float(rect["y"])
    rmax_x, rmax_y = rmin_x + float(rect["w"]), rmin_y + float(rect["h"])
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - rmin_x), (dx, rmax_x - x0), (-dy, y0 - rmin_y), (dy, rmax_y - y0)):
        if abs(p) < 1e-12:
            if q < 0:
                return False
        else:
            r = q / p
            if p < 0:
                if r > t1:
                    return False
                if r > t0:
                    t0 = r
            else:
                if r < t0:
                    return False
                if r < t1:
                    t1 = r
    return t0 <= t1


def check_theme_switch(page, errors: list[str], label: str) -> None:
    orig = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
    try:
        for mode, expect_light in (("light", True), ("dark", False)):
            bg = page.evaluate(
                """(m) => new Promise(resolve => {
                    document.documentElement.setAttribute('data-theme', m);
                    requestAnimationFrame(() => requestAnimationFrame(() => {
                        resolve(getComputedStyle(document.body).backgroundColor);
                    }));
                })""",
                mode,
            )
            nums = [int(x) for x in bg.replace("rgba(", "").replace("rgb(", "").replace(")", "").split(",")[:3]]
            lum = (0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2]) / 255.0
            if expect_light and lum < 0.5:
                errors.append(f"{label}: data-theme='light' body background {bg} looks too dark")
            if not expect_light and lum > 0.3:
                errors.append(f"{label}: data-theme='dark' body background {bg} looks too light")
    finally:
        page.evaluate(
            """(v) => {
                if (v === null) document.documentElement.removeAttribute('data-theme');
                else document.documentElement.setAttribute('data-theme', v);
            }""",
            orig,
        )


def check_phone_min_font(page, errors: list[str], label: str) -> None:
    tiny = page.evaluate(
        """() => {
            const bad = [];
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                if (!node.nodeValue || !node.nodeValue.trim()) continue;
                const el = node.parentElement;
                if (!el) continue;
                const st = getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                const fs = parseFloat(st.fontSize);
                if (fs < 12.9) {
                    bad.push(`${el.tagName}.${el.className}: ${fs.toFixed(1)}px (${node.nodeValue.trim().slice(0, 24)})`);
                }
            }
            return bad;
        }"""
    )
    for item in tiny[:5]:
        errors.append(f"{label}: font size below 13px -> {item}")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    root = Path.cwd()
    if not (root / PAGE_PATH).is_file():
        print(f"FAIL: Missing {PAGE_PATH}; run from repo root.", file=sys.stderr)
        return 1

    httpd, port = start_server(root)
    url = f"http://127.0.0.1:{port}/{PAGE_PATH}"
    errors: list[str] = []
    static_lint_source((root / PAGE_PATH).read_text(encoding="utf-8"), errors)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                for vw, vh in VIEWPORTS:
                    ctx = browser.new_context(viewport={"width": vw, "height": vh})
                    try:
                        page = ctx.new_page()
                        # Runtime ctx.font spy to verify every rendered canvas string is >= 13px
                        page.add_init_script(
                            """(() => {
                                window.__minCanvasFont = Infinity;
                                window.__minCanvasFontInfo = "";
                                const orig = CanvasRenderingContext2D.prototype.fillText;
                                CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
                                    const s = String(text ?? "").trim();
                                    if (s.length > 0) {
                                        const m = String(this.font || "").match(/(\\d+(?:\\.\\d+)?)px/);
                                        if (m) {
                                            const sz = parseFloat(m[1]);
                                            if (sz < window.__minCanvasFont) {
                                                window.__minCanvasFont = sz;
                                                window.__minCanvasFontInfo = `${sz}px '${s.slice(0, 24)}'`;
                                            }
                                        }
                                    }
                                    return maxWidth === undefined
                                        ? orig.call(this, text, x, y)
                                        : orig.call(this, text, x, y, maxWidth);
                                };
                            })();"""
                        )
                        console_errors: list[str] = []
                        page.on(
                            "console",
                            lambda msg, bucket=console_errors: bucket.append(msg.text) if msg.type == "error" else None,
                        )
                        page.on("pageerror", lambda exc, bucket=console_errors: bucket.append(str(exc)))

                        page.goto(url, wait_until="load", timeout=30000)
                        page.wait_for_function("() => Boolean(window.kvTest)", timeout=15000)

                        meta = page.evaluate(
                            "() => ({ duration: window.kvTest.duration, steps: window.kvTest.steps })"
                        )
                        duration = float(meta["duration"])
                        steps = meta["steps"]
                        got_ids = [s["id"] for s in steps]
                        if got_ids != REQUIRED_STEP_IDS:
                            errors.append(f"{vw}x{vh}: steps={got_ids} expected {REQUIRED_STEP_IDS}")
                        if duration >= 300.0:
                            errors.append(f"{vw}x{vh}: total duration {duration:.1f}s must be under 300s")
                        for s in steps:
                            if s["id"] in ACT2_STEP_IDS:
                                span = float(s["t1"]) - float(s["t0"])
                                if span < 12.0 - 1e-6 or span > 20.0 + 1e-6:
                                    errors.append(f"{vw}x{vh}: Act II step '{s['id']}' duration {span:.1f}s outside 12..20s")

                        # No page scrolling
                        overflow = page.evaluate(
                            """() => ({
                                dx: document.documentElement.scrollWidth - window.innerWidth,
                                dy: document.documentElement.scrollHeight - window.innerHeight
                            })"""
                        )
                        if overflow["dx"] > 1:
                            errors.append(f"{vw}x{vh}: horizontal scroll overflow {overflow['dx']}px")
                        if overflow["dy"] > 1:
                            errors.append(f"{vw}x{vh}: vertical scroll overflow {overflow['dy']}px")

                        # Sample every 0.5 s across full duration
                        seen_text_by_step: dict[str, set[str]] = {sid: set() for sid in REQUIRED_STEP_IDS}
                        prev_cache_count = 0
                        cache_growth_seen: list[int] = []
                        qkv_seen_times: dict[str, list[float]] = {"s3_v_sat": [], "s3_k_sat": [], "s3_q_sat": []}
                        numbers_verified = False
                        s10_v_base_phase2: str | None = None

                        t = 0.0
                        while t <= duration + 1e-6:
                            ts = min(duration, round(t, 2))
                            res = page.evaluate(
                                """(x) => {
                                    const st = window.kvTest.seek(x);
                                    const r = document.getElementById('stageWrap').getBoundingClientRect();
                                    return { st, wrap: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } };
                                }""",
                                ts,
                            )
                            st = res["st"]
                            wrap_rect = res["wrap"]
                            tag = f"{vw}x{vh} t={ts:.2f}s"

                            if not numbers_verified:
                                numbers_verified = True
                                verify_numbers(st.get("numbers", {}), errors, tag)

                            # Accumulate seen text per step
                            sid = st["stepId"]
                            combined = " | ".join([st.get("caption", ""), *st.get("labels", [])]).lower()
                            seen_text_by_step[sid].add(combined)

                            # Validate every drawn data object
                            for obj in st.get("objects", []):
                                label = (obj.get("label") or "").strip()
                                place = obj.get("place")
                                if not label:
                                    errors.append(f"{tag}: object {obj.get('id')} has empty label")
                                if place not in ("memory", "compute", "moving"):
                                    errors.append(f"{tag}: object {obj.get('id')} invalid place '{place}'")
                                ox, oy, ow, oh = float(obj["x"]), float(obj["y"]), float(obj["w"]), float(obj["h"])
                                if (
                                    ox < -VIEWPORT_TOL
                                    or oy < -VIEWPORT_TOL
                                    or ox + ow > vw + VIEWPORT_TOL
                                    or oy + oh > vh + VIEWPORT_TOL
                                ):
                                    errors.append(
                                        f"{tag}: object {obj.get('id')} ({label}) outside viewport "
                                        f"[{ox:.1f},{oy:.1f},{ow:.1f}x{oh:.1f}] vs {vw}x{vh}"
                                    )
                                # KV cache must never hold a Q
                                if obj.get("inCache"):
                                    if obj.get("kind") == "q" or label.upper().startswith("Q "):
                                        errors.append(f"{tag}: Q found inside KV cache ({obj.get('id')}: {label})")
                                if obj["id"] in qkv_seen_times:
                                    qkv_seen_times[obj["id"]].append(ts)
                                if str(obj["id"]).startswith("s8_readV_") and "%" in label:
                                    errors.append(f"{tag}: V read block label should not show % ({label})")

                            # Check duplicate overlapping K/V boxes during loop writes
                            fly_kv = [o for o in st.get("objects", []) if o["id"].endswith(("_fly_k", "_fly_v"))]
                            static_kv = [o for o in st.get("objects", []) if o.get("inCache") and o.get("slotIndex") in (4, 5)]
                            for fo in fly_kv:
                                fc = (fo["x"] + fo["w"] * 0.5, fo["y"] + fo["h"] * 0.5)
                                for so in static_kv:
                                    if so.get("kind") != fo.get("kind"):
                                        continue
                                    sc = (so["x"] + so["w"] * 0.5, so["y"] + so["h"] * 0.5)
                                    if math.hypot(fc[0] - sc[0], fc[1] - sc[1]) < 12.0:
                                        errors.append(f"{tag}: duplicate overlapping {fo['id']} and {so['id']}")

                            # Check displayShares sum to 100
                            ds = st.get("displayShares")
                            if ds is not None and len(ds) > 0:
                                s_ds = sum(float(v) for v in ds)
                                if abs(s_ds - 100.0) > 0.25:
                                    errors.append(f"{tag}: displayShares sum={s_ds:.2f} != 100 ({ds})")

                            # Strict proportionality check for size, budget, payoff bars
                            by_grp: dict[str, list[dict]] = {}
                            for bp in st.get("barProportions", []):
                                by_grp.setdefault(bp["group"], []).append(bp)
                            for grp, items in by_grp.items():
                                if len(items) >= 2:
                                    ratios = [float(it["renderedSize"]) / float(it["value"]) for it in items if float(it["value"]) > 0]
                                    if ratios and (max(ratios) - min(ratios)) / max(ratios) > 0.015:
                                        errors.append(f"{tag}: barProportions '{grp}' distorted ({items})")

                            # Cache slot count grows cleanly (+1 per new token after initial fill)
                            c_len = len(st.get("cacheSlots", []))
                            if c_len < prev_cache_count:
                                errors.append(f"{tag}: KV cache shrank from {prev_cache_count} to {c_len}")
                            if prev_cache_count >= 4 and c_len - prev_cache_count > 1:
                                errors.append(f"{tag}: KV cache jumped by {c_len - prev_cache_count} slots at once")
                            if not cache_growth_seen or cache_growth_seen[-1] != c_len:
                                cache_growth_seen.append(c_len)
                            prev_cache_count = c_len

                            # Pool & shared-block invariants for Act II
                            ps = st.get("poolSummary")
                            if ps is not None:
                                tot_b = int(ps.get("totalBlocks", -1))
                                used_b = int(ps.get("usedBlocks", -1))
                                free_b = int(ps.get("freeBlocks", -1))
                                if tot_b != 12 or used_b + free_b != tot_b or used_b < 0 or free_b < 0:
                                    errors.append(f"{tag}: poolSummary mismatch {ps}")
                            if sid == "prefix":
                                sb = st.get("sharedBlocks", [])
                                pf_num = st.get("numbers", {}).get("prefix", {})
                                if not sb or not set(sb).issubset(set(pf_num.get("reqABlocks", [])) & set(pf_num.get("reqBBlocks", []))):
                                    errors.append(f"{tag}: prefix live sharedBlocks not truly shared ({sb})")

                            # Check labelBoxes do not overlap each other (and fit width on phone)
                            lboxes = st.get("labelBoxes", [])
                            if vw <= 400:
                                for lb in lboxes:
                                    if float(lb["w"]) > vw - 10.0:
                                        errors.append(f"{tag}: phone label too wide ({lb['w']}px > {vw-10}px): '{lb['text']}'")
                            for i in range(len(lboxes)):
                                for j in range(i + 1, len(lboxes)):
                                    area = rect_overlap_area(lboxes[i], lboxes[j])
                                    if area > OVERLAP_TOL_AREA:
                                        errors.append(
                                            f"{tag}: labels overlap ({area:.1f}px^2): "
                                            f"'{lboxes[i]['text']}' vs '{lboxes[j]['text']}'"
                                        )

                            # Shelf-lip word labels must exist for all 6 slots once cache is visible
                            if sid in ("cache", "loop", "payoff") and c_len >= 4 and ts >= 98.0:
                                sls = st.get("shelfLabels", [])
                                if len(sls) < 6:
                                    errors.append(f"{tag}: expected 6 shelfLabels, got {len(sls)}")
                                else:
                                    for sl in sls:
                                        si = int(sl.get("slotIndex", -1))
                                        if 0 <= si < len(TOKENS) and sl.get("text") != TOKENS[si]:
                                            errors.append(f"{tag}: shelfLabel slot {si}='{sl.get('text')}' != '{TOKENS[si]}'")

                            # (a) Shelf-tray vs kv_k_*/kv_v_* draw order (tray must never paint over slot blocks)
                            st_tray = st.get("shelfTray")
                            if st_tray is not None:
                                tray_idx = int(st_tray.get("drawIndex", -1))
                                for ob in st.get("objects", []):
                                    if str(ob.get("id", "")).startswith(("kv_k_", "kv_v_")):
                                        oidx = int(ob.get("drawIndex", -1))
                                        if oidx <= tray_idx:
                                            errors.append(
                                                f"{tag}: {ob.get('id')} drawIndex={oidx} <= shelfTray drawIndex={tray_idx}"
                                            )

                            # (b) Matrix / two-line 3D face height vs rendered row height
                            for fr in st.get("faceRowSamples", []):
                                rows = int(fr.get("textRows", 1))
                                fs = float(fr.get("fontSize", 13.0))
                                fh = float(fr.get("faceH", 0.0))
                                if rows >= 2 and fh < rows * fs * 0.95:
                                    errors.append(
                                        f"{tag}: face '{fr.get('id')}' ({fr.get('kind')}) faceH={fh:.1f}px < {rows*fs*0.95:.1f}px"
                                    )

                            # (c) Post-caption-reflow clipping: every labelBox must stay inside stageWrap
                            for lb in lboxes:
                                if float(lb["y"]) + float(lb["h"]) > float(wrap_rect["bottom"]) + 1.0:
                                    errors.append(
                                        f"{tag}: label '{lb['text']}' bottom {float(lb['y'])+float(lb['h']):.1f}px clipped by stageWrap bottom {float(wrap_rect['bottom']):.1f}px"
                                    )
                                if float(lb["y"]) < float(wrap_rect["top"]) - 1.0:
                                    errors.append(
                                        f"{tag}: label '{lb['text']}' top {float(lb['y']):.1f}px clipped by stageWrap top {float(wrap_rect['top']):.1f}px"
                                    )

                            # (d) labelBoxes must not overlap raw shelf-lip word tags (shelfLabels)
                            for sl in st.get("shelfLabels", []):
                                sw = float(sl.get("w", 30.0))
                                sh = float(sl.get("h", 16.0))
                                srect = {
                                    "x": float(sl["x"]) - sw * 0.5,
                                    "y": float(sl["y"]) - sh * 0.5,
                                    "w": sw,
                                    "h": sh,
                                }
                                for lb in lboxes:
                                    ov = rect_overlap_area(lb, srect)
                                    if ov > OVERLAP_TOL_AREA:
                                        errors.append(
                                            f"{tag}: label '{lb['text']}' overlaps shelfLabel '{sl['text']}' ({ov:.1f}px^2)"
                                        )

                            # (e) Steps 6 (waste), 12 (paged), and 14 (prefix): no later-drawn box may occlude
                            # an earlier labeled block's text anchor (center or bottom of glyphs)
                            if sid in ("waste", "paged", "prefix"):
                                s6b = st.get("step6Boxes", [])
                                for a in s6b:
                                    if not a.get("hasText"):
                                        continue
                                    ax, ay = float(a["anchorX"]), float(a["anchorY"])
                                    a_idx = int(a["drawIndex"])
                                    pts_to_test = [(ax, ay)] if sid == "waste" else [(ax, ay), (ax, ay + 5.5)]
                                    for b in s6b:
                                        if int(b["drawIndex"]) <= a_idx:
                                            continue
                                        hit = False
                                        for poly in b.get("faces", []):
                                            if any(point_in_poly(px, py, poly) for px, py in pts_to_test):
                                                errors.append(
                                                    f"{tag}: {sid} box '{b.get('id')}' occludes text anchor of '{a.get('id')}'"
                                                )
                                                hit = True
                                                break
                                        if hit:
                                            break

                            # (h) Step 12 (paged): arcs from block table must never cross any block label text
                            if sid == "paged":
                                arcs = st.get("arcPaths", [])
                                for blk in st.get("step6Boxes", []):
                                    if not blk.get("hasText"):
                                        continue
                                    tw = float(blk.get("textW", 0.0))
                                    th = float(blk.get("textH", 13.0))
                                    if tw <= 0.0:
                                        continue
                                    pad = 2.0
                                    trect = {
                                        "x": float(blk["anchorX"]) - tw * 0.5 - pad,
                                        "y": float(blk["anchorY"]) - th * 0.5 - pad,
                                        "w": tw + pad * 2.0,
                                        "h": th + pad * 2.0,
                                    }
                                    hit_arc = False
                                    for ai, pts in enumerate(arcs):
                                        for pi in range(len(pts) - 1):
                                            if seg_intersects_rect(pts[pi], pts[pi + 1], trect):
                                                errors.append(
                                                    f"{tag}: paged arc #{ai} crosses label text of '{blk.get('id')}'"
                                                )
                                                hit_arc = True
                                                break
                                        if hit_arc:
                                            break

                            # Pill-vs-object overlap guards for key collision hotspots
                            objs_by_id = {o["id"]: o for o in st.get("objects", [])}
                            lb_by_id = {lb.get("id"): lb for lb in lboxes}

                            # (i) Step 10 (size) keys-only compression (TurboQuant, t >= 164.0):
                            # only K tower may glow or highlight; V tower must stay unchanged (no glow, no rim highlight, same base color)
                            if sid == "size":
                                tv = objs_by_id.get("s10_tower_v")
                                tk = objs_by_id.get("s10_tower_k")
                                if 159.5 <= ts < 164.0 and tv is not None:
                                    s10_v_base_phase2 = tv.get("faceBase")
                                elif ts >= 164.0:
                                    if tk is None or tv is None:
                                        errors.append(f"{tag}: missing s10_tower_k or s10_tower_v")
                                    else:
                                        if float(tk.get("glow", 0.0)) <= 0.1:
                                            errors.append(f"{tag}: keys-only beat K tower should glow (got {tk.get('glow')})")
                                        if float(tv.get("glow", 1.0)) > 1e-6:
                                            errors.append(f"{tag}: keys-only beat V tower must have glow=0 (got {tv.get('glow')})")
                                        if tv.get("highlightLast", True):
                                            errors.append(f"{tag}: keys-only beat V tower must not highlight last column")
                                        if s10_v_base_phase2 is not None and tv.get("faceBase") != s10_v_base_phase2:
                                            errors.append(f"{tag}: keys-only beat V tower color changed ({tv.get('faceBase')} != {s10_v_base_phase2})")
                            if sid in ("cache", "loop", "payoff") and "kv_shelf_lbl" in lb_by_id:
                                sh_lb = lb_by_id["kv_shelf_lbl"]
                                for oid, ob in objs_by_id.items():
                                    if (
                                        oid in ("weight_W_Q", "weight_W_K", "weight_W_V", "mem_token_table")
                                        or oid.startswith(("kv_k_", "kv_v_"))
                                    ):
                                        ov = rect_overlap_area(sh_lb, ob)
                                        if ov > 4.0:
                                            errors.append(f"{tag}: kv_shelf_lbl overlaps {oid} ({ov:.1f}px^2)")
                            if sid == "attention":
                                for pid in ("s5_wsum", "s5_dot_hint", "s5_dk_hint"):
                                    if pid in lb_by_id:
                                        plb = lb_by_id[pid]
                                        for oid, ob in objs_by_id.items():
                                            if oid == "s5_q_on" or oid.startswith("s5_k_"):
                                                ov = rect_overlap_area(plb, ob)
                                                if ov > 4.0:
                                                    errors.append(f"{tag}: pill {pid} overlaps {oid} ({ov:.1f}px^2)")

                            # Desktop right-deck label accuracy in Steps 11–14
                            if vw >= 1200 and sid in ("budget", "paged", "batch", "prefix") and "zone_comp" in lb_by_id:
                                zc_txt = lb_by_id["zone_comp"]["text"].lower()
                                if "serving engine" not in zc_txt or "gpu compute" in zc_txt:
                                    errors.append(f"{tag}: zone_comp should say 'Serving engine' (got '{lb_by_id['zone_comp']['text']}')")

                            # Step 6 s6_cnt_no must not display '(4+5=9)' before count reaches 9
                            if sid == "waste" and "s6_cnt_no" in lb_by_id:
                                cnt_txt = lb_by_id["s6_cnt_no"]["text"]
                                if "(4+5=9)" in cnt_txt:
                                    m_num = re.search(r"(\d+)\s*\(4\+5=9\)", cnt_txt)
                                    if m_num and int(m_num.group(1)) != 9:
                                        errors.append(f"{tag}: s6_cnt_no shows mismatch '{cnt_txt}'")

                            # Step 5 weighted-sum arithmetic consistency (percentages sum to 100.0% & match [2.58, 4.24])
                            if vw >= 1200 and sid == "attention" and "s5_wsum" in lb_by_id:
                                ws_txt = lb_by_id["s5_wsum"]["text"]
                                terms = re.findall(r"(\d+(?:\.\d+)?)%\s*×\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]", ws_txt)
                                if len(terms) == 4:
                                    pct_sum = sum(float(p) for p, _, _ in terms)
                                    out_x = sum((float(p) / 100.0) * float(vx) for p, vx, _ in terms)
                                    out_y = sum((float(p) / 100.0) * float(vy) for p, _, vy in terms)
                                    if abs(pct_sum - 100.0) > 0.15:
                                        errors.append(f"{tag}: s5_wsum pct sum {pct_sum:.2f}% != 100.0% ('{ws_txt}')")
                                    if abs(out_x - 2.58) > 0.03 or abs(out_y - 4.24) > 0.03:
                                        errors.append(f"{tag}: s5_wsum yields [{out_x:.2f}, {out_y:.2f}] != [2.58, 4.24]")

                            t += SAMPLE_DT

                        # Verify required texts appeared in the right parts
                        for sid, reqs in REQUIRED_TEXTS_BY_STEP.items():
                            corpus = " || ".join(seen_text_by_step.get(sid, set()))
                            for phrase in reqs:
                                if phrase not in corpus:
                                    errors.append(f"{vw}x{vh} step '{sid}': missing required text '{phrase}'")
                        if "mha" in " || ".join(seen_text_by_step.get("size", set())):
                            errors.append(f"{vw}x{vh} step 'size': avoid acronym 'MHA'; use plain words")
                        if "no gaps wasted" in " || ".join(seen_text_by_step.get("paged", set())):
                            errors.append(f"{vw}x{vh} step 'paged': distinguish external gaps vs internal block slack")
                        if "· 10 free" in " || ".join(seen_text_by_step.get("paged", set())):
                            errors.append(f"{vw}x{vh} step 'paged': avoid ambiguous '· 10 free'; specify '10 free slots inside #9'")
                        for oid, times in qkv_seen_times.items():
                            if not times or (max(times) - min(times)) < 2.0:
                                errors.append(f"{vw}x{vh} qkv: {oid} hold too short ({times[:2]}..{times[-2:]})")

                        # Ensure KV cache actually grew 4 -> 5 -> 6
                        if 4 not in cache_growth_seen or 5 not in cache_growth_seen or 6 not in cache_growth_seen:
                            errors.append(f"{vw}x{vh}: expected KV cache progression through 4,5,6; got {cache_growth_seen}")

                        # Theme toggle + WCAG >= 4.5:1 pill & 3D block face contrast check across ALL 16 steps in BOTH themes
                        check_theme_switch(page, errors, f"{vw}x{vh}")
                        if vw in (1280, 375):
                            orig_t = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
                            contrast_times = (
                                (5.0, 15.0, 28.5, 55.0, 61.0, 67.0, 73.0, 80.5, 93.0, 106.5, 118.0, 144.5, 160.5, 165.5, 176.5, 193.0, 211.0, 223.0, 230.5, 237.5, 253.5)
                                if vw == 1280
                                else (80.5, 106.5, 165.5, 193.0, 230.5, 236.0)
                            )
                            try:
                                for mode, fb_bg in (("dark", (5.0, 8.0, 18.0)), ("light", (237.0, 241.0, 248.0))):
                                    page.evaluate("(m) => document.documentElement.setAttribute('data-theme', m)", mode)
                                    for sample_t in contrast_times:
                                        st_c = page.evaluate("(x) => window.kvTest.seek(x)", sample_t)
                                        if abs(sample_t - 165.5) < 1e-6:
                                            c_objs = {o["id"]: o for o in st_c.get("objects", [])}
                                            c_tk = c_objs.get("s10_tower_k")
                                            c_tv = c_objs.get("s10_tower_v")
                                            if c_tk is None or c_tv is None:
                                                errors.append(f"{vw}x{vh} {mode} t={sample_t:.1f}s missing s10 towers")
                                            else:
                                                if float(c_tk.get("glow", 0.0)) <= 0.1:
                                                    errors.append(f"{vw}x{vh} {mode} t={sample_t:.1f}s keys-only K tower should glow (got {c_tk.get('glow')})")
                                                if float(c_tv.get("glow", 1.0)) > 1e-6 or c_tv.get("highlightLast", True):
                                                    errors.append(f"{vw}x{vh} {mode} t={sample_t:.1f}s keys-only V tower highlighted (glow={c_tv.get('glow')}, highlightLast={c_tv.get('highlightLast')})")
                                        for lb in st_c.get("labelBoxes", []):
                                            if lb.get("pill") and lb.get("bg"):
                                                cr = contrast_ratio(lb.get("color"), lb.get("bg"), fb_bg)
                                                if cr is not None and cr < 4.5:
                                                    errors.append(f"{vw}x{vh} {mode} t={sample_t:.1f}s pill '{lb['text']}' contrast {cr:.2f}:1 < 4.5:1")
                                        for fs in st_c.get("faceSamples", []):
                                            cr = contrast_ratio(
                                                fs.get("color"),
                                                fs.get("bg"),
                                                fb_bg,
                                                bg_alpha=float(fs.get("bgAlpha", 1.0)),
                                                fg_alpha=float(fs.get("fgAlpha", 1.0)),
                                            )
                                            if cr is not None and cr < 4.5:
                                                errors.append(f"{vw}x{vh} {mode} t={sample_t:.1f}s face '{fs['text']}' contrast {cr:.2f}:1 < 4.5:1")
                            finally:
                                page.evaluate("(v) => v === null ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', v)", orig_t)

                        # Phone minimum font size >= 13px (DOM + runtime ctx.font spy!)
                        if vw in (390, 375):
                            page.evaluate("(x) => window.kvTest.seek(x)", 70.0)
                            check_phone_min_font(page, errors, f"{vw}x{vh}")
                            min_cf = page.evaluate("() => ({ sz: window.__minCanvasFont, info: window.__minCanvasFontInfo })")
                            if min_cf and float(min_cf["sz"]) < 12.9:
                                errors.append(f"{vw}x{vh}: runtime canvas ctx.font below 13px -> {min_cf['info']}")

                        # Smoothness check (1/30 s intervals on key motion & transition windows at 1280x720)
                        if vw == 1280:
                            # (g) Act I<->II dissolve must peak at full opacity (>= 0.99)
                            for dt_peak in (134.0, 242.0):
                                st_d = page.evaluate("(x) => window.kvTest.seek(x)", dt_peak)
                                da = float(st_d.get("dissolveAlpha", 0.0))
                                if da < 0.99:
                                    errors.append(f"{vw}x{vh} t={dt_peak:.1f}s: dissolveAlpha={da:.3f} < 0.99")
                            windows = [
                                (10.5, 17.5),
                                (20.2, 47.9),
                                (110.0, 134.0),
                                (133.5, 135.0),
                                (148.0, 168.0),
                                (198.0, 214.0),
                                (228.0, 242.0),
                                (241.5, 243.0),
                            ]
                            for w0, w1 in windows:
                                prev_pos: dict[str, tuple[float, float]] = {}
                                wt = w0
                                while wt <= w1 + 1e-6:
                                    st = page.evaluate("(x) => window.kvTest.seek(x)", round(wt, 4))
                                    cur_pos: dict[str, tuple[float, float]] = {}
                                    for obj in st.get("objects", []):
                                        oid = obj["id"]
                                        cx = float(obj["x"]) + float(obj["w"]) * 0.5
                                        cy = float(obj["y"]) + float(obj["h"]) * 0.5
                                        cur_pos[oid] = (cx, cy)
                                        if oid in prev_pos:
                                            px, py = prev_pos[oid]
                                            dist = math.hypot(cx - px, cy - py)
                                            if dist > MAX_JUMP_PX:
                                                errors.append(
                                                    f"1280x720 t={wt:.3f}s: object '{oid}' jumped {dist:.1f}px "
                                                    f"in 1/30s (max {MAX_JUMP_PX}px)"
                                                )
                                    prev_pos = cur_pos
                                    wt += SMOOTH_DT

                        # Full 0.1 s exception sweep over the entire duration at this viewport
                        sweep_err = page.evaluate(
                            """(dur) => {
                                for (let t = 0; t <= dur + 1e-6; t += 0.1) {
                                    const ts = Math.min(dur, Math.round(t * 10) / 10);
                                    try {
                                        window.kvTest.seek(ts);
                                    } catch (err) {
                                        return { t: ts, msg: String(err && err.stack ? err.stack : err) };
                                    }
                                }
                                return null;
                            }""",
                            duration,
                        )
                        if sweep_err is not None:
                            errors.append(f"{vw}x{vh} 0.1s sweep exception at t={sweep_err['t']:.1f}s: {sweep_err['msg'].splitlines()[0]}")

                        for ce in console_errors:
                            errors.append(f"{vw}x{vh}: console/page error: {ce}")
                    finally:
                        ctx.close()

                # Reduced motion check
                rm_ctx = browser.new_context(viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
                try:
                    rm_page = rm_ctx.new_page()
                    rm_errs: list[str] = []
                    rm_page.on("console", lambda msg: rm_errs.append(msg.text) if msg.type == "error" else None)
                    rm_page.on("pageerror", lambda exc: rm_errs.append(str(exc)))
                    rm_page.goto(url, wait_until="load", timeout=30000)
                    rm_page.wait_for_function("() => Boolean(window.kvTest)", timeout=15000)
                    s0 = rm_page.evaluate("() => window.kvTest.state()")
                    rm_page.wait_for_timeout(400)
                    s_wait = rm_page.evaluate("() => window.kvTest.state()")
                    if abs(float(s_wait["time"]) - float(s0["time"])) > 0.01:
                        errors.append("reduced-motion: timeline auto-advanced instead of holding still frame")
                    rm_page.locator("#btnNext").click()
                    s1 = rm_page.evaluate("() => window.kvTest.state()")
                    if s1["stepId"] == s0["stepId"]:
                        errors.append("reduced-motion: Next button did not advance step")
                    for ce in rm_errs:
                        errors.append(f"reduced-motion: console/page error: {ce}")
                finally:
                    rm_ctx.close()
            finally:
                browser.close()
    except Exception as exc:  # noqa: BLE001
        print(f"FAIL: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    finally:
        httpd.shutdown()
        httpd.server_close()

    if errors:
        print(f"FAIL ({len(errors)} issue{'s' if len(errors) != 1 else ''}):", file=sys.stderr)
        for err in errors[:30]:
            print(f"  - {err}", file=sys.stderr)
        if len(errors) > 30:
            print(f"  ... and {len(errors) - 30} more", file=sys.stderr)
        return 1

    print("PASS: explainers/kv-cache/motion.html passed all checks (1280x720, 1920x1080, 390x844, 375x812, reduced motion).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
