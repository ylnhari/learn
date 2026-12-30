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
    "paged": ["block table", "16", "0", "4", "9", "gaps"],
    "batch": ["continuous", "preempt", "12"],
    "prefix": ["prefix", "response", "prompt caching", "4", "2"],
    "disagg": ["gpu 1", "gpu 2", "prefill", "decode", "ship kv"],
    "payoff": ["15", "6", "128 kib", "125 mib", "llama-3.1-8b"],
}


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

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            try:
                for vw, vh in VIEWPORTS:
                    ctx = browser.new_context(viewport={"width": vw, "height": vh})
                    try:
                        page = ctx.new_page()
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
                        if duration >= 240.0:
                            errors.append(f"{vw}x{vh}: total duration {duration:.1f}s must be under 240s")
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
                        numbers_verified = False

                        t = 0.0
                        while t <= duration + 1e-6:
                            ts = min(duration, round(t, 2))
                            st = page.evaluate("(x) => window.kvTest.seek(x)", ts)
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

                            # Check labelBoxes do not overlap each other
                            lboxes = st.get("labelBoxes", [])
                            for i in range(len(lboxes)):
                                for j in range(i + 1, len(lboxes)):
                                    area = rect_overlap_area(lboxes[i], lboxes[j])
                                    if area > OVERLAP_TOL_AREA:
                                        errors.append(
                                            f"{tag}: labels overlap ({area:.1f}px^2): "
                                            f"'{lboxes[i]['text']}' vs '{lboxes[j]['text']}'"
                                        )

                            t += SAMPLE_DT

                        # Verify required texts appeared in the right parts
                        for sid, reqs in REQUIRED_TEXTS_BY_STEP.items():
                            corpus = " || ".join(seen_text_by_step.get(sid, set()))
                            for phrase in reqs:
                                if phrase not in corpus:
                                    errors.append(f"{vw}x{vh} step '{sid}': missing required text '{phrase}'")
                        if "mha" in " || ".join(seen_text_by_step.get("size", set())):
                            errors.append(f"{vw}x{vh} step 'size': avoid acronym 'MHA'; use plain words")

                        # Ensure KV cache actually grew 4 -> 5 -> 6
                        if 4 not in cache_growth_seen or 5 not in cache_growth_seen or 6 not in cache_growth_seen:
                            errors.append(f"{vw}x{vh}: expected KV cache progression through 4,5,6; got {cache_growth_seen}")

                        # Theme toggle check
                        check_theme_switch(page, errors, f"{vw}x{vh}")

                        # Phone minimum font size >= 13px
                        if vw == 390:
                            page.evaluate("(x) => window.kvTest.seek(x)", 55.0)
                            check_phone_min_font(page, errors, "390x844")

                        # Smoothness check (1/30 s intervals on key motion windows at 1280x720)
                        if vw == 1280:
                            windows = [(10.5, 17.5), (20.2, 35.9), (88.0, 108.0), (204.2, 209.0)]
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

    print("PASS: explainers/kv-cache/motion.html passed all checks (1280x720, 1920x1080, 390x844, reduced motion).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
