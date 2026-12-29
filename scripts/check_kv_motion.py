#!/usr/bin/env python3
"""Playwright audit check for explainers/kv-cache/motion.html.

Run from repo root:
    python scripts/check_kv_motion.py

Exit 0 if all checks pass, 1 with short readable failures otherwise.
"""
from __future__ import annotations

import functools
import http.server
import re
import sys
import threading
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ModuleNotFoundError:
    print("FAIL: Playwright for Python is not installed (pip install playwright).", file=sys.stderr)
    raise SystemExit(1)

VIEWPORTS = [
    (390, 844),
    (1280, 720),
    (1920, 1080),
    (2560, 1440),
]

PAGE_PATH = "explainers/kv-cache/motion.html"
STEP_SEC = 0.25
TOL_PX = 2.5


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    # Explicit MIME types so Windows registry misconfigurations do not break ES modules
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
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


def start_static_server(root: Path) -> tuple[QuietServer, int]:
    handler = functools.partial(QuietHandler, directory=str(root))
    httpd = QuietServer(("127.0.0.1", 0), handler)
    port = int(httpd.server_address[1])
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def compute_expected_totals(given_count: int, written_count: int) -> dict[str, int]:
    without_made = 0
    with_made = 0
    without_thrown = 0
    for i in range(written_count):
        prefix_len = given_count + i
        without_made += prefix_len
        with_made += given_count if i == 0 else 1
        if i > 0:
            without_thrown += prefix_len - 1
    return {
        "withoutMade": without_made,
        "withMade": with_made,
        "withoutThrown": without_thrown,
        "withThrown": 0,
    }


def overlap_area(a: dict[str, float], b: dict[str, float]) -> float:
    x0 = max(a["left"], b["left"])
    y0 = max(a["top"], b["top"])
    x1 = min(a["right"], b["right"])
    y1 = min(a["bottom"], b["bottom"])
    if x1 <= x0 or y1 <= y0:
        return 0.0
    return (x1 - x0) * (y1 - y0)


def srgb_luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def contrast_with_white(hex_color: str) -> float:
    lum = srgb_luminance(hex_color)
    return 1.05 / (lum + 0.05)


def css_rgb_luminance(rgb: str) -> float | None:
    m = re.match(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", rgb.strip())
    if not m:
        return None
    r, g, b = (int(m.group(i)) / 255.0 for i in (1, 2, 3))
    def lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def check_theme_backgrounds(page, errors: list[str], label: str) -> None:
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
            lum = css_rgb_luminance(bg)
            if lum is None:
                errors.append(f"{label}: could not parse body background '{bg}' for data-theme='{mode}'")
            elif expect_light and lum < 0.5:
                errors.append(f"{label}: data-theme='light' body background {bg} is too dark (lum {lum:.2f})")
            elif not expect_light and lum > 0.2:
                errors.append(f"{label}: data-theme='dark' body background {bg} is too light (lum {lum:.2f})")
    finally:
        page.evaluate(
            """(v) => {
                if (v === null) document.documentElement.removeAttribute('data-theme');
                else document.documentElement.setAttribute('data-theme', v);
            }""",
            orig,
        )


def check_site_bar_and_vertical_overflow(page, snap: dict, errors: list[str], tag: str) -> None:
    if snap.get("siteBarHeight", 0) <= 0:
        errors.append(f"{tag}: shared .site-bar top bar missing or zero height")
    v_overflow = page.evaluate("() => document.documentElement.scrollHeight - window.innerHeight")
    if v_overflow > 1:
        errors.append(f"{tag}: vertical overflow by {v_overflow}px")


def check_caption_numbers(snap: dict, errors: list[str], tag: str) -> None:
    if snap["mode"] != "compare":
        return
    cap = snap["caption"]
    counters = snap["counters"]

    for m in re.finditer(r"(\d+)\s+tossed", cap):
        num = int(m.group(1))
        if num not in (counters["withoutThrown"], counters["withThrown"]):
            errors.append(
                f"{tag}: caption says '{m.group(0)}' but counters tossed are "
                f"{counters['withoutThrown']} / {counters['withThrown']}"
            )

    for m in re.finditer(r"(\d+)\s+made", cap):
        num = int(m.group(1))
        if num not in (counters["withoutMade"], counters["withMade"]):
            errors.append(
                f"{tag}: caption says '{m.group(0)}' but counters made are "
                f"{counters['withoutMade']} / {counters['withMade']}"
            )


def check_bounds(bb: dict | None, panel: dict, label: str, errors: list[str], tag: str) -> None:
    if not bb:
        return
    if bb["left"] < panel["left"] - TOL_PX:
        errors.append(f"{tag}: {label} clips left ({bb['left']:.1f} < {panel['left']})")
    if bb["right"] > panel["right"] + TOL_PX:
        errors.append(f"{tag}: {label} clips right ({bb['right']:.1f} > {panel['right']})")
    if bb["top"] < panel["top"] - TOL_PX:
        errors.append(f"{tag}: {label} clips top ({bb['top']:.1f} < {panel['top']})")
    if bb["bottom"] > panel["bottom"] + TOL_PX:
        errors.append(f"{tag}: {label} clips bottom ({bb['bottom']:.1f} > {panel['bottom']})")


def check_min_font_size(page, errors: list[str], tag: str) -> None:
    tiny = page.evaluate(
        """() => {
            const bad = [];
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                if (!node.nodeValue || !node.nodeValue.trim()) continue;
                const el = node.parentElement;
                if (!el || el.closest('[hidden]')) continue;
                const style = getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                let cur = el, hiddenByOpacity = false;
                while (cur && cur !== document.body) {
                    if (parseFloat(getComputedStyle(cur).opacity) === 0) { hiddenByOpacity = true; break; }
                    cur = cur.parentElement;
                }
                if (hiddenByOpacity) continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                const fs = parseFloat(style.fontSize);
                if (fs < 11.9) {
                    const cls = typeof el.className === 'string' ? el.className : '';
                    bad.push(`${el.tagName}.${cls}: ${fs.toFixed(1)}px (${node.nodeValue.trim().slice(0, 24)})`);
                }
            }
            return bad;
        }"""
    )
    for item in tiny[:5]:
        errors.append(f"{tag}: text below 12px -> {item}")


def main() -> int:
    # Avoid cp1252 UnicodeEncodeError on Windows terminals when printing DOM snippets
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    root = Path.cwd()
    target = root / PAGE_PATH
    if not target.is_file():
        print(f"FAIL: Run from repo root; missing {PAGE_PATH}", file=sys.stderr)
        return 1

    httpd, port = start_static_server(root)
    url = f"http://127.0.0.1:{port}/{PAGE_PATH}"
    errors: list[str] = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                for vw, vh in VIEWPORTS:
                    ctx = browser.new_context(viewport={"width": vw, "height": vh})
                    try:
                        page = ctx.new_page()
                        console_errors: list[str] = []
                        page.on("console", lambda msg, bucket=console_errors: bucket.append(msg.text) if msg.type == "error" else None)
                        page.on("pageerror", lambda exc, bucket=console_errors: bucket.append(str(exc)))

                        page.goto(url, wait_until="load", timeout=30000)
                        page.wait_for_function("() => Boolean(window.kvTest)", timeout=20000)

                        meta = page.evaluate(
                            "() => ({ duration: window.kvTest.duration, given: window.kvTest.givenWords, written: window.kvTest.writtenWords })"
                        )
                        duration = float(meta["duration"])
                        expected = compute_expected_totals(len(meta["given"]), len(meta["written"]))

                        times: list[float] = []
                        t = 0.0
                        while t < duration - 1e-6:
                            times.append(round(t, 2))
                            t += STEP_SEC
                        times.append(duration)

                        seen_pile_word_orders: dict[int, list[str]] = {}
                        final_compare_checked = False
                        contrast_checked = False
                        site_bar_checked = False

                        for ts in times:
                            snap = page.evaluate("(t) => window.kvTest.seek(t)", ts)
                            tag = f"{vw}x{vh} t={ts:.2f}s"

                            # Site bar present and no vertical overflow
                            if not site_bar_checked:
                                site_bar_checked = True
                                check_site_bar_and_vertical_overflow(page, snap, errors, tag)

                            # No caption may say "0 tossed" during the toss (teardown) phase of the no-cache side
                            if snap["mode"] == "compare" and snap["phase"] == "teardown":
                                if re.search(r"\b0\s+tossed\b", snap["caption"], re.IGNORECASE):
                                    errors.append(f"{tag}: caption says '0 tossed' during teardown ({snap['caption']})")

                            # Caption at t = 0 must not say "both"
                            if ts == 0.0 and re.search(r"\bboth\b", snap["caption"], re.IGNORECASE):
                                errors.append(f"{tag}: caption at t=0 should not say 'both' ({snap['caption']})")

                            # At most one lit source word at a time
                            if snap.get("litSourceWords", 0) > 1:
                                errors.append(f"{tag}: {snap['litSourceWords']} source words lit simultaneously (max 1)")

                            # No duplicate visible note meshes for the same note instance
                            nids = snap.get("visibleNoteIds", [])
                            if len(nids) != len(set(nids)):
                                dupes = [x for x in set(nids) if nids.count(x) > 1]
                                errors.append(f"{tag}: duplicate visible note instance(s): {', '.join(dupes[:3])}")

                            # No 3D bounding-box overlap between flying and resting blocks
                            for fo in snap.get("flyOverlap", []):
                                errors.append(f"{tag}: flying/resting 3D overlap: {fo}")

                            # Highlight cues: close-up bands visible on top; compare K-end rim flush with zero top protrusion
                            for gb in snap.get("glowOutOfBounds", []):
                                errors.append(f"{tag}: glow strip outside block footprint: {gb}")
                            for gh in snap.get("glowHiddenInside", []):
                                errors.append(f"{tag}: highlight strip buried inside block: {gh}")
                            for gp in snap.get("glowProtrudesTop", []):
                                errors.append(f"{tag}: compare read rim protrudes outside slice face: {gp}")

                            # Waste grey colour synced to landing (never grey while mid-air)
                            if snap.get("flyingWasteCount", 0) > 0:
                                errors.append(f"{tag}: {snap['flyingWasteCount']} flying slice(s) turned waste grey before landing")

                            # Solid slice shells must be opaque (prevents depth-sorting artifacts)
                            if snap.get("opaqueSliceViolations", 0) > 0:
                                errors.append(f"{tag}: {snap['opaqueSliceViolations']} slice shell(s) still transparent")

                            # Read glow must stay neutral warm-gold/white (never blue tint on warm blocks)
                            if snap.get("readGlowBlueTint"):
                                errors.append(f"{tag}: read glow emissive has blue tint (washes warm blocks pink)")

                            # Drop line SVG must be rendered (toggleAttribute('hidden') fix) with real length and end above From tag
                            dl = snap.get("dropLine")
                            if snap.get("leftFlyActive") and dl:
                                if not dl["left"] or dl["leftLen"] <= 5.0:
                                    errors.append(f"{tag}: #dropLineSvg left path hidden or zero-length during build flight")
                                if dl.get("leftEndY") is not None and dl.get("leftTagTop") is not None and dl["leftEndY"] > dl["leftTagTop"] + 1.0:
                                    errors.append(f"{tag}: left drop line crosses into From tag ({dl['leftEndY']:.1f} > {dl['leftTagTop']:.1f})")
                            if snap.get("rightFlyActive") and dl:
                                if not dl["right"] or dl["rightLen"] <= 5.0:
                                    errors.append(f"{tag}: #dropLineSvg right path hidden or zero-length during build flight")
                                if dl.get("rightEndY") is not None and dl.get("rightTagTop") is not None and dl["rightEndY"] > dl["rightTagTop"] + 1.0:
                                    errors.append(f"{tag}: right drop line crosses into From tag ({dl['rightEndY']:.1f} > {dl['rightTagTop']:.1f})")

                            # Compare-mode cast ground shadows must stay inside their own panel half (not cut off at the seam)
                            sb = snap.get("shadowBounds")
                            if snap["mode"] == "compare" and sb:
                                for side in ("left", "right"):
                                    sbox = sb.get(side)
                                    panel = snap["panels"][side]
                                    if sbox:
                                        if sbox["left"] < panel["left"] - TOL_PX:
                                            errors.append(f"{tag}: {side} ground shadow clips left ({sbox['left']:.1f} < {panel['left']})")
                                        if sbox["right"] > panel["right"] + TOL_PX:
                                            errors.append(f"{tag}: {side} ground shadow clips right ({sbox['right']:.1f} > {panel['right']})")

                            # Flying blocks must not balloon larger than 1.15x resting slice size
                            for fs in snap.get("flyingSizeRatios", []):
                                if fs["widthRatio"] > 1.15 or fs["heightRatio"] > 1.15:
                                    errors.append(
                                        f"{tag}: flying block '{fs['name']}' too large "
                                        f"({fs['widthRatio']:.2f}x W, {fs['heightRatio']:.2f}x H, max 1.15x)"
                                    )

                            # Kept label box must not overlap any V end cap
                            kept_box = snap.get("keptLabelBox")
                            if kept_box:
                                for vi, vcap in enumerate(snap.get("rightVCapBoxes", [])):
                                    if overlap_area(kept_box, vcap) > 1.0:
                                        errors.append(f"{tag}: Kept label overlaps V cap {vi}")

                            # Memory model projected bounds must not overlap the readout text card
                            if snap["mode"] == "memory":
                                mb = snap.get("memoryModelBounds")
                                mc = snap.get("memoryCardBox")
                                if mb and mc and overlap_area(mb, mc) > 1.0:
                                    errors.append(f"{tag}: memory 3D model overlaps text card")

                            # No wireframe line objects in any scene
                            if snap["wireframeObjects"]:
                                errors.append(f"{tag}: wireframe object(s) found: {', '.join(snap['wireframeObjects'][:4])}")

                            # Computed WCAG contrast of every face colour with white text >= 4.5
                            if not contrast_checked and snap.get("faceColors"):
                                contrast_checked = True
                                for fname, fhex in snap["faceColors"].items():
                                    ratio = contrast_with_white(fhex)
                                    if ratio < 4.5:
                                        errors.append(f"{tag}: face color '{fname}' ({fhex}) contrast {ratio:.2f}:1 < 4.5:1")

                            # Every visible textured plane has texture aspect == plane aspect within 3%
                            for tp in snap.get("texturedPlanes", []):
                                if tp["errPct"] > 3.0:
                                    errors.append(
                                        f"{tag}: {tp['scene']} texture aspect {tp['texAspect']:.2f} vs "
                                        f"plane {tp['planeAspect']:.2f} ({tp['errPct']:.1f}% off)"
                                    )

                            # Horizontal overflow check
                            overflow = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                            if overflow > 1:
                                errors.append(f"{tag}: horizontal overflow by {overflow}px")

                            # Panel bounds checks
                            if snap["mode"] == "compare":
                                check_bounds(snap["blocks"]["left"], snap["panels"]["left"], "left block", errors, tag)
                                check_bounds(snap["blocks"]["right"], snap["panels"]["right"], "right block", errors, tag)
                                for ps in snap["pileSlices"]:
                                    check_bounds(ps, snap["panels"]["left"], f"pile[{ps['index']}] ({ps['word']})", errors, tag)

                                # Stacks + piles occupy a reasonable share of stage height after first build
                                first_build_end = float(snap.get("firstBuildEnd", 0.0))
                                comb = snap["blocks"].get("combinedLeft")
                                if comb and ts >= first_build_end and snap["stage"]["height"] > 0:
                                    share = comb["height"] / snap["stage"]["height"]
                                    min_share = 0.25 if vw < 640 else 0.36
                                    if vw < 640 and snap["counters"]["withoutThrown"] >= 10:
                                        min_share = 0.44
                                    if share < min_share:
                                        errors.append(f"{tag}: stack+pile only {share:.0%} of stage height (min {min_share:.0%})")
                                    if share > 0.96:
                                        errors.append(f"{tag}: stack+pile too tall ({share:.0%} of stage height)")

                                # Caption numbers agree with live counters
                                check_caption_numbers(snap, errors, tag)

                                # Track pile slot word ordering consistency across build frames
                                if snap["phase"] == "build" and snap["pileSlices"]:
                                    order = [ps["word"] for ps in sorted(snap["pileSlices"], key=lambda x: x["pileSlot"])]
                                    step_len = len(order)
                                    if step_len in seen_pile_word_orders and seen_pile_word_orders[step_len] != order:
                                        errors.append(f"{tag}: tossed pile order flipped")
                                    seen_pile_word_orders[step_len] = order

                                # Final compare counts & phone visibility of all 20 tossed slices
                                if snap["phase"] == "done":
                                    if snap["risingVisible"]["left"] or snap["risingVisible"]["right"]:
                                        errors.append(f"{tag}: rising chip visible after sentence complete")
                                    if not final_compare_checked:
                                        final_compare_checked = True
                                        c = snap["counters"]
                                        for k, exp_v in expected.items():
                                            if c[k] != exp_v:
                                                errors.append(f"{tag}: counter {k}={c[k]}, expected {exp_v}")
                                        if vw == 390:
                                            piles = snap["pileSlices"]
                                            if len(piles) != expected["withoutThrown"]:
                                                errors.append(
                                                    f"{tag}: expected {expected['withoutThrown']} pile slices, got {len(piles)}"
                                                )
                                            for i, a in enumerate(piles):
                                                area_a = a["width"] * a["height"]
                                                if area_a <= 1e-6:
                                                    errors.append(f"{tag}: pile[{i}] ({a['word']}) has zero area")
                                                    continue
                                                max_cov = 0.0
                                                for j, b in enumerate(piles):
                                                    if i == j:
                                                        continue
                                                    cov = overlap_area(a, b) / area_a
                                                    if cov > max_cov:
                                                        max_cov = cov
                                                if max_cov >= 0.85:
                                                    errors.append(
                                                        f"{tag}: pile[{i}] ({a['word']}) mostly hidden ({max_cov:.0%} covered)"
                                                    )

                            # Memory card: incoming user block must not be visible before counted; spare only after all users complete
                            if snap["mode"] == "memory":
                                if snap["memUsersVisible"] != snap["counters"]["memoryUsers"]:
                                    errors.append(
                                        f"{tag}: visible user blocks ({snap['memUsersVisible']}) != "
                                        f"counter ({snap['counters']['memoryUsers']})"
                                    )
                                if snap.get("memSpareVisible") and snap["counters"]["memoryUsers"] < snap.get("memUsersTotal", 30):
                                    errors.append(
                                        f"{tag}: spare slab/segment visible before all users complete "
                                        f"({snap['counters']['memoryUsers']}/{snap.get('memUsersTotal', 30)})"
                                    )
                                # Full 30/30 memory card must hold for at least ~2.5s before end
                                mem_full_at = float(snap.get("memoryFullAt", duration))
                                if duration - mem_full_at < 2.5:
                                    errors.append(
                                        f"{tag}: 30/30 memory hold too short ({duration - mem_full_at:.1f}s < 2.5s)"
                                    )

                        # Hidden site footer must be inert / non-focusable on this full-viewport page
                        footer_focusable = page.evaluate(
                            """() => {
                                const foots = document.querySelectorAll('.site-footer');
                                const bad = [];
                                for (const f of foots) {
                                    const style = getComputedStyle(f);
                                    if (style.display === 'none' || style.visibility === 'hidden' || f.hasAttribute('inert')) continue;
                                    const links = f.querySelectorAll('a, button, input, [tabindex]');
                                    for (const el of links) {
                                        if (el.tabIndex >= 0) bad.push(el.textContent.trim().slice(0, 20));
                                    }
                                }
                                return bad;
                            }"""
                        )
                        if footer_focusable:
                            errors.append(f"{vw}x{vh}: hidden site footer has focusable element(s): {', '.join(footer_focusable[:3])}")

                        # Page background must follow data-theme in both 'light' and 'dark'
                        check_theme_backgrounds(page, errors, f"{vw}x{vh}")

                        # DOM font-size >= 12px at representative states
                        for check_t in (0.0, duration * 0.5, duration):
                            page.evaluate("(t) => window.kvTest.seek(t)", check_t)
                            check_min_font_size(page, errors, f"{vw}x{vh} t={check_t:.1f}s")

                        # Next pressed repeatedly reaches the full memory card and Replay
                        page.evaluate("() => window.kvTest.seek(0)")
                        for _ in range(30):
                            if page.locator("#btnNext").is_disabled():
                                break
                            page.locator("#btnNext").click()
                        end_snap = page.evaluate("() => window.kvTest.snapshot()")
                        if end_snap["mode"] != "memory" or end_snap["t"] < duration - 0.1:
                            errors.append(
                                f"{vw}x{vh}: pressing Next repeatedly stopped at t={end_snap['t']:.2f}s ({end_snap['mode']})"
                            )
                        if end_snap["primaryBtn"] != "Replay":
                            errors.append(f"{vw}x{vh}: end state button is '{end_snap['primaryBtn']}', expected 'Replay'")

                        for ce in console_errors:
                            errors.append(f"{vw}x{vh}: console/page error: {ce}")
                    finally:
                        ctx.close()

                # System light-mode check: when data-theme is unset and OS prefers light, page stays light
                light_ctx = browser.new_context(viewport={"width": 1280, "height": 720}, color_scheme="light")
                try:
                    light_page = light_ctx.new_page()
                    light_errors: list[str] = []
                    light_page.on("console", lambda msg: light_errors.append(msg.text) if msg.type == "error" else None)
                    light_page.on("pageerror", lambda exc: light_errors.append(str(exc)))
                    light_page.goto(url, wait_until="load", timeout=30000)
                    light_page.wait_for_function("() => Boolean(window.kvTest)", timeout=20000)
                    bg = light_page.evaluate("() => getComputedStyle(document.body).backgroundColor")
                    lum = css_rgb_luminance(bg)
                    if lum is None or lum < 0.5:
                        errors.append(f"system-light: body background {bg} does not follow light color scheme")
                    for ce in light_errors:
                        errors.append(f"system-light: console/page error: {ce}")
                finally:
                    light_ctx.close()

                # Reduced-motion check: first Next visibly advances caption/state
                rm_ctx = browser.new_context(viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
                try:
                    rm_page = rm_ctx.new_page()
                    rm_errors: list[str] = []
                    rm_page.on("console", lambda msg: rm_errors.append(msg.text) if msg.type == "error" else None)
                    rm_page.on("pageerror", lambda exc: rm_errors.append(str(exc)))
                    rm_page.goto(url, wait_until="load", timeout=30000)
                    rm_page.wait_for_function("() => Boolean(window.kvTest)", timeout=20000)
                    s0 = rm_page.evaluate("() => window.kvTest.snapshot()")
                    rm_page.locator("#btnNext").click()
                    s1 = rm_page.evaluate("() => window.kvTest.snapshot()")
                    if s0["caption"] == s1["caption"] and s0["phase"] == s1["phase"]:
                        errors.append("reduced-motion: first Next did not visibly advance")
                    for ce in rm_errors:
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

    print("PASS: explainers/kv-cache/motion.html passed all checks across 4 viewports + reduced motion.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
