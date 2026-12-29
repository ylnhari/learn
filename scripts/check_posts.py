#!/usr/bin/env python3
"""Check blog post invariants for the Goa Casino Guide and Bengaluru-Goa EV Road Trip Planner.

Dependencies: Python standard library; `node` subprocess to load planner-data.js;
optional `--browser` flag requires Playwright for Python (Chromium).

Usage:
  python scripts/check_posts.py
  python scripts/check_posts.py --browser
  python scripts/check_posts.py --root path/to/site
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import mimetypes
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

DEFAULT_ROOT = Path(__file__).resolve().parent.parent
CASINO_REL = "blog/2026-12-25-goa-casino-games-guide"
PLANNER_REL = "blog/2026-12-28-bengaluru-goa-ev-road-trip"

EXPECTED_CASINO_LANGS = {"en", "hi", "te", "ta", "kn", "ml", "mr", "bn", "gu"}

# Known approximate reverse/forward leg tolerances where endpoint offsets differ by a few km.
REVERSE_PAIR_TOLERANCE: dict[tuple[str, str], int] = {
    ("smg-go-2", "smg-bk-1"): 6,
    ("bhd-go-2", "bhd-bk-1"): 4,
}
DEFAULT_REVERSE_TOLERANCE = 2

TEXT_EXTS = {".html", ".htm", ".js", ".mjs", ".css", ".json", ".md", ".txt"}

TOLLFREE_RE = re.compile(r"\b1800[\s-]?\d{3}[\s-]?\d{4}\b")
PHONE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("tel: link", re.compile(r"\btel:\s*[\d+\s()-]{6,}", re.I)),
    (
        "mobile number",
        re.compile(r"(?<![\d.])(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![\d.])"),
    ),
    (
        "international number",
        re.compile(r"(?<![\d.])\+\d{1,3}[\s-]?\d{3,5}[\s-]?\d{4,6}(?![\d.])"),
    ),
    (
        "landline number",
        re.compile(r"(?<![\d.])0\d{2,4}[\s-]\d{6,8}(?![\d.])"),
    ),
)

FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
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
}

FORBIDDEN_PETROL_RE = re.compile(
    r"\b(?:"
    r"chargers?|charging|plugshare|kwh?|15a|ccs2|"
    r"statiq|jio[-\s]?bp|chargezone|zeon|tata\s+power|tata\.ev|"
    r"charge_?in|me4u|glida|shell\s+recharge|vidyutyatraa|"
    r"chargemod|relux|ev\s+mithra|hellobpcl|hp\s+e-?charge|"
    r"iocl\s+e-?charge|tecell"
    r")\b",
    re.I,
)


def norm_name(s: str) -> str:
    s = html.unescape(s)
    s = s.replace("\u2019", "'").replace("\u2018", "'")
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def flatten_schema_keys(obj: Any, prefix: str = "") -> set[str]:
    """Flatten nested dict/list-of-dict keys for strict i18n parity comparison."""
    keys: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            path = f"{prefix}.{k}" if prefix else str(k)
            keys.add(path)
            if isinstance(v, (dict, list)):
                keys.update(flatten_schema_keys(v, path))
    elif isinstance(obj, list):
        keys.add(f"{prefix}.__len__={len(obj)}")
        for idx, item in enumerate(obj):
            if isinstance(item, dict):
                keys.update(flatten_schema_keys(item, f"{prefix}[{idx}]"))
    return keys


class ImgCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.images: list[dict[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "img":
            amap = {k.lower(): (v or "") for k, v in attrs if k}
            self.images.append(amap)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)


class TextStripper(HTMLParser):
    """Extract visible text from HTML, skipping <script> and <style> contents."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip = 0
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in ("script", "style"):
            self._skip += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in ("script", "style") and self._skip > 0:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self.parts.append(data)

    def get_text(self) -> str:
        return " ".join(self.parts)


def strip_html_text(raw_html: str) -> str:
    parser = TextStripper()
    parser.feed(raw_html)
    parser.close()
    return parser.get_text()


def iter_css_rules(css: str) -> list[tuple[str, str]]:
    """Return (selector, declarations) for leaf CSS rule blocks."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    rules: list[tuple[str, str]] = []
    stack: list[tuple[str, list[str], bool]] = []
    buf: list[str] = []
    for ch in css:
        if ch == "{":
            sel = "".join(buf).strip()
            buf = []
            if stack:
                stack[-1] = (stack[-1][0], stack[-1][1], True)
            stack.append((sel, [], False))
        elif ch == "}":
            if not stack:
                buf = []
                continue
            sel, parts, has_child = stack.pop()
            body = ("".join(parts) + "".join(buf)).strip()
            buf = []
            if sel and not has_child and body and not sel.startswith("@"):
                rules.append((re.sub(r"\s+", " ", sel), body))
        else:
            buf.append(ch)
            if ch == ";" and stack and not stack[-1][2]:
                stack[-1][1].append("".join(buf))
                buf = []
    return rules


def check_casino(root: Path) -> list[str]:
    errors: list[str] = []
    casino_dir = root / CASINO_REL
    index_path = casino_dir / "index.html"
    inter_path = casino_dir / "interactive.html"
    index_rel = f"{CASINO_REL}/index.html"
    inter_rel = f"{CASINO_REL}/interactive.html"

    if not index_path.is_file():
        return [f"{index_rel}: file not found"]
    if not inter_path.is_file():
        return [f"{inter_rel}: file not found"]

    index_html = index_path.read_text(encoding="utf-8", errors="replace")
    inter_html = inter_path.read_text(encoding="utf-8", errors="replace")

    # 1. Text forbidden checks across both HTML files.
    for rel, text in ((index_rel, index_html), (inter_rel, inter_html)):
        if "8.60" in text:
            errors.append(f'{rel}: found outdated "8.60" figure (expected 8.66)')
        if re.search(r"simple strategy", text, re.I):
            errors.append(f'{rel}: found forbidden "simple strategy" label')
        if re.search(r"raise with Q-6-4", text, re.I):
            errors.append(f'{rel}: found forbidden "raise with Q-6-4" wording (use "play with Q-6-4")')

    # 2. Extract and validate I18N JSON.
    m_i18n = re.search(r"const\s+I18N\s*=\s*(\{.+?\})\s*;\s*</script>", inter_html, re.S)
    if not m_i18n:
        errors.append(f"{inter_rel}: could not locate `const I18N = {{...}};` block")
        i18n: dict[str, Any] = {}
    else:
        try:
            i18n = json.loads(m_i18n.group(1))
        except json.JSONDecodeError as exc:
            errors.append(f"{inter_rel}: invalid JSON in I18N block: {exc}")
            i18n = {}

    if i18n:
        langs = set(i18n.keys())
        if langs != EXPECTED_CASINO_LANGS:
            missing = sorted(EXPECTED_CASINO_LANGS - langs)
            extra = sorted(langs - EXPECTED_CASINO_LANGS)
            errors.append(
                f"{inter_rel}: i18n languages mismatch (missing={missing}, extra={extra})"
            )

        # Identical key sets across all 9 languages.
        if "en" in i18n and isinstance(i18n["en"], dict):
            en_keys = flatten_schema_keys(i18n["en"])
            for lang in sorted(langs):
                if lang == "en":
                    continue
                if not isinstance(i18n[lang], dict):
                    errors.append(f"{inter_rel}: i18n[{lang}] is not an object")
                    continue
                lang_keys = flatten_schema_keys(i18n[lang])
                missing = sorted(en_keys - lang_keys)
                extra = sorted(lang_keys - en_keys)
                if missing or extra:
                    parts = []
                    if missing:
                        parts.append(f"missing={missing[:8]}")
                    if extra:
                        parts.append(f"extra={extra[:8]}")
                    errors.append(
                        f"{inter_rel}: i18n[{lang}] key set differs from en ({', '.join(parts)})"
                    )

            # No unused ui.* keys.
            without_i18n = inter_html[: m_i18n.start()] + inter_html[m_i18n.end() :]
            used_ui = set(re.findall(r"\bui\.([A-Za-z0-9_]+)", without_i18n))
            ui_obj = i18n["en"].get("ui")
            if isinstance(ui_obj, dict):
                unused_ui = sorted(set(ui_obj.keys()) - used_ui)
                if unused_ui:
                    errors.append(
                        f"{inter_rel}: unused ui.* i18n keys: {', '.join(unused_ui)}"
                    )

        # 8.66 present in every language's teenpatti edge text.
        for lang in sorted(langs):
            try:
                edge_text = str(i18n[lang]["g"]["teenpatti"]["edge"]["text"])
            except (KeyError, TypeError):
                errors.append(f"{inter_rel}: i18n[{lang}].g.teenpatti.edge.text is missing")
                continue
            if "8.66" not in edge_text:
                errors.append(
                    f"{inter_rel}: i18n[{lang}].g.teenpatti.edge.text does not mention 8.66"
                )

        # Hindi oddsExplain begins with Y-ke-badle-X order, not X.
        try:
            hi_odds = str(i18n["hi"]["ui"]["oddsExplain"])
        except (KeyError, TypeError):
            errors.append(f"{inter_rel}: i18n.hi.ui.oddsExplain is missing")
        else:
            if not re.match(r'^["\'\u201c\u2018]?\s*Y\s*के\s*बदले\s*X', hi_odds):
                errors.append(
                    f"{inter_rel}: i18n.hi.ui.oddsExplain must begin with 'Y के बदले X' order "
                    f"(got {hi_odds[:40]!r})"
                )

    # 3. Chart alt text in index.html mentions 8.66, 3.37 and "perfect strategy".
    img_parser = ImgCollector()
    img_parser.feed(index_html)
    img_parser.close()
    chart_imgs = [
        im
        for im in img_parser.images
        if "house-edge" in im.get("src", "").lower()
        or "house edge" in im.get("alt", "").lower()
    ]
    if not chart_imgs:
        errors.append(f"{index_rel}: house-edge chart <img> not found")
    else:
        alt = chart_imgs[0].get("alt", "")
        missing_terms = []
        if "8.66" not in alt:
            missing_terms.append("8.66")
        if "3.37" not in alt:
            missing_terms.append("3.37")
        if "perfect strategy" not in alt.lower():
            missing_terms.append("perfect strategy")
        if missing_terms:
            errors.append(
                f"{index_rel}: house-edge chart alt text missing {', '.join(missing_terms)}"
            )

    return errors


def load_planner_data(data_js: Path) -> tuple[dict[str, Any] | None, str | None]:
    node_script = (
        "const fs = require('fs');"
        "const vm = require('vm');"
        "const src = fs.readFileSync(process.argv[1], 'utf8');"
        "const ctx = { window: {} };"
        "vm.runInNewContext(src, ctx, { filename: process.argv[1] });"
        "if (!ctx.window.TRIP_DATA) process.exit(2);"
        "process.stdout.write(JSON.stringify(ctx.window.TRIP_DATA));"
    )
    try:
        proc = subprocess.run(
            ["node", "-e", node_script, str(data_js)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
    except OSError as exc:
        return None, f"failed to run node: {exc}"
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip() or f"exit code {proc.returncode}"
        return None, f"node failed loading planner-data.js: {detail}"
    try:
        return json.loads(proc.stdout), None
    except json.JSONDecodeError as exc:
        return None, f"invalid JSON emitted from planner-data.js: {exc}"


def extract_food_names_from_article(index_html: str) -> tuple[list[str], bool]:
    """Extract restaurant names from the article's Dinner list (and Good food stops lists)."""
    names: list[str] = []
    found_dinner = False

    # Find Good food stops <ul> sections
    section_matches = list(
        re.finditer(
            r"<h3>\s*Good food stops[^<]*</h3>\s*<ul>(.*?)</ul>",
            index_html,
            re.S | re.I,
        )
    )
    li_texts: list[str] = []
    for sm in section_matches:
        for li in re.findall(r"<li>(.*?)</li>", sm.group(1), re.S | re.I):
            li_texts.append(strip_html_text(li))

    # Fallback: also inspect any <li> mentioning "Dinner & breweries:" even if heading changed
    if not li_texts:
        for li in re.findall(r"<li>(.*?)</li>", index_html, re.S | re.I):
            txt = strip_html_text(li)
            if "dinner" in txt.lower() and ":" in txt:
                li_texts.append(txt)

    for raw in li_texts:
        txt = re.sub(r"\s+", " ", html.unescape(raw)).strip()
        if ":" in txt:
            label, rest = txt.split(":", 1)
            if "dinner" in label.lower():
                found_dinner = True
        else:
            rest = txt
        # Strip parenthetical notes like "(Anjuna, closed Wednesdays)"
        cleaned = re.sub(r"\([^)]*\)", "", rest).strip().rstrip(".")
        for chunk in cleaned.split(","):
            for sub in re.split(r"\s+(?:or|and)\s+", chunk):
                nm = re.sub(r"\s+", " ", sub).strip(" .")
                if nm:
                    names.append(nm)

    return names, found_dinner


def check_planner_static(root: Path) -> tuple[list[str], dict[str, Any] | None]:
    errors: list[str] = []
    planner_dir = root / PLANNER_REL
    index_path = planner_dir / "index.html"
    inter_path = planner_dir / "interactive.html"
    data_path = planner_dir / "planner-data.js"
    css_path = planner_dir / "planner.css"

    index_rel = f"{PLANNER_REL}/index.html"
    data_rel = f"{PLANNER_REL}/planner-data.js"
    css_rel = f"{PLANNER_REL}/planner.css"

    for p, rel in (
        (index_path, index_rel),
        (inter_path, f"{PLANNER_REL}/interactive.html"),
        (data_path, data_rel),
        (css_path, css_rel),
    ):
        if not p.is_file():
            errors.append(f"{rel}: file not found")

    if not data_path.is_file():
        return errors, None

    data, load_err = load_planner_data(data_path)
    if load_err or data is None:
        errors.append(f"{data_rel}: {load_err}")
        return errors, None

    # 1. lastChecked is ISO YYYY-MM-DD.
    lc = data.get("lastChecked")
    if not isinstance(lc, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", lc):
        errors.append(f"{data_rel}: lastChecked={lc!r} is not ISO YYYY-MM-DD")
    else:
        try:
            dt.date.fromisoformat(lc)
        except ValueError:
            errors.append(f"{data_rel}: lastChecked={lc!r} is not a valid calendar date")

    # 2. Every restaurant named in the article's dinner list (and Good food stops) exists in planner-data.js.
    if index_path.is_file():
        index_html = index_path.read_text(encoding="utf-8", errors="replace")
        article_names, found_dinner = extract_food_names_from_article(index_html)
        if not found_dinner:
            errors.append(f"{index_rel}: could not locate the article's Dinner list under Good food stops")
        food_names = {norm_name(f.get("n", "")) for f in data.get("food", []) if isinstance(f, dict)}
        for nm in article_names:
            if norm_name(nm) not in food_names:
                errors.append(
                    f"{index_rel}: restaurant {nm!r} is not listed in {data_rel} food[]"
                )

    # 3. Every charger km on a leg is between 0 and that leg's km.
    legs = data.get("legs", {})
    chargers_by_leg: dict[str, dict[str, float]] = {}
    for ch in data.get("chargers", []):
        cid = ch.get("id", "<unknown>")
        for entry in ch.get("legs", []):
            leg_id = entry.get("legId")
            km = entry.get("km")
            if leg_id not in legs:
                errors.append(f"{data_rel}: charger {cid} references unknown leg {leg_id!r}")
                continue
            leg_km = legs[leg_id].get("km")
            if not isinstance(km, (int, float)) or not isinstance(leg_km, (int, float)):
                errors.append(f"{data_rel}: charger {cid} on {leg_id} has non-numeric km={km!r}")
                continue
            if km < 0 or km > leg_km:
                errors.append(
                    f"{data_rel}: charger {cid} on {leg_id} has km={km} outside [0, {leg_km}]"
                )
            chargers_by_leg.setdefault(leg_id, {})[cid] = float(km)

    # 4. Reverse/forward markers consistent where derivable.
    for route in data.get("routes", []):
        go_legs = route.get("goLegs", [])
        back_legs = route.get("backLegs", [])
        if len(go_legs) != len(back_legs):
            continue
        for i, fwd_id in enumerate(go_legs):
            rev_id = back_legs[len(back_legs) - 1 - i]
            if fwd_id not in legs or rev_id not in legs:
                continue
            fwd_km = legs[fwd_id].get("km")
            rev_km = legs[rev_id].get("km")
            if not (isinstance(fwd_km, (int, float)) and isinstance(rev_km, (int, float))):
                continue
            if fwd_km != rev_km:
                continue
            tol = REVERSE_PAIR_TOLERANCE.get((fwd_id, rev_id), DEFAULT_REVERSE_TOLERANCE)
            fwd_map = chargers_by_leg.get(fwd_id, {})
            rev_map = chargers_by_leg.get(rev_id, {})
            for cid in sorted(set(fwd_map) & set(rev_map)):
                total = fwd_map[cid] + rev_map[cid]
                if abs(total - fwd_km) > tol:
                    errors.append(
                        f"{data_rel}: charger {cid} markers inconsistent across "
                        f"{fwd_id} ({fwd_map[cid]:g}) + {rev_id} ({rev_map[cid]:g}) = {total:g} "
                        f"(expected {fwd_km:g} +/- {tol})"
                    )
            for sight in route.get("sights", []):
                sid = sight.get("id", "<sight>")
                pl_by_leg = {
                    p.get("legId"): p.get("km")
                    for p in sight.get("placements", [])
                    if isinstance(p.get("km"), (int, float))
                }
                if fwd_id in pl_by_leg and rev_id in pl_by_leg:
                    total = float(pl_by_leg[fwd_id]) + float(pl_by_leg[rev_id])
                    if abs(total - fwd_km) > tol:
                        errors.append(
                            f"{data_rel}: sight {sid} markers inconsistent across "
                            f"{fwd_id} ({pl_by_leg[fwd_id]:g}) + {rev_id} ({pl_by_leg[rev_id]:g}) = {total:g} "
                            f"(expected {fwd_km:g} +/- {tol})"
                        )

    # 5. No phone numbers in the post folder.
    for path in sorted(planner_dir.rglob("*")):
        if not path.is_file() or path.suffix.lower() not in TEXT_EXTS:
            continue
        rel = path.relative_to(root).as_posix()
        content = path.read_text(encoding="utf-8", errors="replace")
        scrubbed = TOLLFREE_RE.sub("", content)
        for kind, pat in PHONE_PATTERNS:
            m = pat.search(scrubbed)
            if m:
                errors.append(f"{rel}: found {kind} {m.group(0)!r} (no phone numbers allowed)")
                break

    # 6. .cs-endpoint has scroll-snap-align.
    if css_path.is_file():
        css = css_path.read_text(encoding="utf-8", errors="replace")
        has_snap = False
        for sel, body in iter_css_rules(css):
            if any(part.strip() == ".cs-endpoint" for part in sel.split(",")):
                if re.search(r"(?<![-\w])scroll-snap-align\s*:\s*[^;}\s]+", body, re.I):
                    has_snap = True
                    break
        if not has_snap:
            errors.append(f"{css_rel}: .cs-endpoint rule must declare scroll-snap-align")

    return errors, data


def resolve_local_file(root_resolved: Path, url_path: str) -> Path | None:
    unquoted = unquote(url_path)
    if "\x00" in unquoted:
        return None
    rel = unquoted.lstrip("/")
    try:
        cand = (root_resolved / rel).resolve()
    except (OSError, ValueError):
        return None
    if not cand.is_relative_to(root_resolved):
        return None
    if cand.is_dir():
        idx = cand / "index.html"
        return idx if idx.is_file() else None
    return cand if cand.is_file() else None


def guess_content_type(path: Path) -> str:
    ctype = MIME_TYPES.get(path.suffix.lower())
    if ctype:
        return ctype
    guessed, _enc = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


def check_planner_browser(root: Path, data: dict[str, Any]) -> list[str]:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return [
            f"{PLANNER_REL}/interactive.html: --browser requires Playwright for Python (`playwright` not installed)"
        ]

    errors: list[str] = []
    inter_rel = f"{PLANNER_REL}/interactive.html"
    root_resolved = root.resolve()
    route_ids = [r["id"] for r in data.get("routes", []) if isinstance(r, dict) and "id" in r]

    def make_handler(page_errors: list[str]):
        def handler(route):
            url = route.request.url
            parsed = urlsplit(url)
            if parsed.scheme in ("data", "blob", "about"):
                route.continue_()
                return
            if parsed.netloc != FAKE_HOST:
                route.abort()
                return
            local = resolve_local_file(root_resolved, parsed.path)
            if local is None:
                # Allow temp-dir fixtures that only copy the two post folders without assets/
                if parsed.path.startswith("/assets/"):
                    ctype = "text/css" if parsed.path.endswith(".css") else "application/javascript"
                    route.fulfill(status=200, content_type=ctype, body="")
                    return
                route.fulfill(status=404, content_type="text/plain", body="Not found")
                return
            route.fulfill(
                status=200,
                content_type=guess_content_type(local),
                body=local.read_bytes(),
            )

        return handler

    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            # --- Phase 1: Desktop (1280x800) EV checks ---
            ev_errors: list[str] = []
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            page.on("pageerror", lambda exc: ev_errors.append(str(exc)))
            page.route("**/*", make_handler(ev_errors))

            page.goto(f"{FAKE_ORIGIN}/{inter_rel}#home", wait_until="domcontentloaded")
            page.wait_for_selector("#planner-root")

            # #chargers-<route> renders charger cards, and every card under "Reported working" shows a Working badge.
            for rid in route_ids:
                page.goto(f"{FAKE_ORIGIN}/{inter_rel}#chargers-{rid}", wait_until="domcontentloaded")
                page.wait_for_selector("#planner-root .focused-route-head")
                for dir_key in ("go", "back"):
                    btn = page.locator(f'[data-charger-dir="{dir_key}"]')
                    if btn.count() > 0:
                        btn.first.click()
                        page.wait_for_timeout(30)
                    result = page.evaluate(
                        """() => {
                          const totalCards = document.querySelectorAll('.cs-node .cs-card').length;
                          const bad = [];
                          for (const box of document.querySelectorAll('.acc-leg-box')) {
                            const workingChip = box.querySelector('[data-sf-val="working"]');
                            const isWorkingFilter = workingChip && workingChip.getAttribute('aria-pressed') === 'true';
                            if (!isWorkingFilter) continue;
                            const txt = box.innerText || '';
                            if (/no charger on this leg has a recent working report/i.test(txt)) continue;
                            for (const card of box.querySelectorAll('.cs-node .cs-card')) {
                              const st = card.querySelector('.cs-status');
                              const stTxt = st ? st.innerText.trim() : '';
                              const ok = !!st && st.classList.contains('working') && /\\bWorking\\b/.test(stTxt);
                              if (!ok) {
                                const nm = (card.querySelector('.cs-name') || {}).innerText || '<charger>';
                                bad.push(`${nm.trim()} (status=${stTxt!=''?stTxt:'<none>'})`);
                              }
                            }
                          }
                          return { totalCards, bad };
                        }"""
                    )
                    if result["totalCards"] < 1:
                        errors.append(
                            f"{inter_rel}#chargers-{rid} ({dir_key}): rendered 0 charger cards"
                        )
                    for b in result["bad"]:
                        errors.append(
                            f'{inter_rel}#chargers-{rid} ({dir_key}): card under "Reported working" missing Working badge: {b}'
                        )

            for pe in ev_errors:
                errors.append(f"{inter_rel}: pageerror (EV): {pe}")
            ctx.close()

            # --- Phase 2: Desktop (1280x800) Petrol, Diesel & CNG mode leak checks + downloaded HTML ---
            non_ev_errors: list[str] = []
            ctx = browser.new_context(viewport={"width": 1280, "height": 800})
            page = ctx.new_page()
            page.on("pageerror", lambda exc: non_ev_errors.append(str(exc)))
            page.add_init_script(
                """(() => {
                  window.__LAST_DOWNLOAD_TEXT = '';
                  const origCreate = URL.createObjectURL.bind(URL);
                  URL.createObjectURL = function(obj) {
                    if (obj && typeof obj.text === 'function') {
                      obj.text().then(t => { window.__LAST_DOWNLOAD_TEXT = t; });
                    }
                    return origCreate(obj);
                  };
                  const origClick = HTMLAnchorElement.prototype.click;
                  HTMLAnchorElement.prototype.click = function() {
                    if (this.hasAttribute('download')) return;
                    return origClick.apply(this, arguments);
                  };
                })()"""
            )
            page.route("**/*", make_handler(non_ev_errors))

            non_ev_views = (
                "home",
                "plan",
                "route",
                "all-chargers",
                "places",
                "restaurants",
                "stays",
                "events",
                "costs",
                "ledger",
                "sources",
            )
            for mode, mode_label in (("petrol", "Petrol"), ("diesel", "Diesel"), ("cng", "CNG")):
                page.goto(f"{FAKE_ORIGIN}/{inter_rel}#home", wait_until="domcontentloaded")
                page.wait_for_selector(f'[data-set-vehicle="{mode}"]')
                page.click(f'[data-set-vehicle="{mode}"]')
                page.wait_for_selector(f'[data-set-vehicle="{mode}"][aria-pressed="true"]')

                for vw in non_ev_views:
                    page.goto(f"{FAKE_ORIGIN}/{inter_rel}#{vw}", wait_until="domcontentloaded")
                    page.wait_for_selector("#planner-root")
                    page.wait_for_timeout(20)
                    vis_text = page.evaluate(
                        """() => {
                          const parts = [];
                          for (const sel of ['.appbar', '#planner-root', '.app-status-strip']) {
                            const el = document.querySelector(sel);
                            if (el) parts.push(el.innerText || '');
                          }
                          return parts.join('\\n');
                        }"""
                    )
                    m = FORBIDDEN_PETROL_RE.search(vis_text)
                    if m:
                        errors.append(
                            f"{inter_rel}#{vw} ({mode_label} mode): visible text mentions {m.group(0)!r}"
                        )

                # Trigger Download as HTML in this non-EV mode and inspect the generated HTML text.
                page.evaluate("() => { window.__LAST_DOWNLOAD_TEXT = ''; }")
                page.click("#btn-open-export")
                page.wait_for_selector('[data-action="download-html"]')
                page.click('[data-action="download-html"]')
                try:
                    page.wait_for_function("() => Boolean(window.__LAST_DOWNLOAD_TEXT)", timeout=5000)
                except Exception:
                    pass
                dl_html = page.evaluate("() => window.__LAST_DOWNLOAD_TEXT || ''")
                if not dl_html:
                    errors.append(f"{inter_rel} ({mode_label} mode): could not capture downloaded HTML")
                else:
                    dl_text = strip_html_text(dl_html)
                    m = FORBIDDEN_PETROL_RE.search(dl_text)
                    if m:
                        errors.append(
                            f"{inter_rel} ({mode_label} mode downloaded HTML): mentions {m.group(0)!r}"
                        )
                close_btn = page.locator("[data-close-modal]")
                if close_btn.count() > 0:
                    close_btn.first.click()

            for pe in non_ev_errors:
                errors.append(f"{inter_rel}: pageerror (non-EV): {pe}")
            ctx.close()

            # --- Phase 3: Mobile 360px horizontal overflow check (element rects + scrollWidth) ---
            mob_errors: list[str] = []
            ctx = browser.new_context(viewport={"width": 360, "height": 800})
            page = ctx.new_page()
            page.on("pageerror", lambda exc: mob_errors.append(str(exc)))
            page.route("**/*", make_handler(mob_errors))

            mob_views = (
                "home",
                "plan",
                "route",
                "all-chargers",
                "chargers-direct",
                "places",
                "restaurants",
                "stays",
                "events",
                "costs",
                "ledger",
                "sources",
                "apps",
            )
            for vw in mob_views:
                page.goto(f"{FAKE_ORIGIN}/{inter_rel}#{vw}", wait_until="domcontentloaded")
                page.wait_for_selector("#planner-root")
                page.wait_for_timeout(20)
                dims = page.evaluate(
                    """() => {
                      const cw = document.documentElement.clientWidth;
                      const sw = document.documentElement.scrollWidth;
                      const skipTags = new Set(['HTML', 'BODY', 'SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'TEMPLATE']);
                      const isScrollContainer = (node) => {
                        const ox = getComputedStyle(node).overflowX;
                        return ox === 'auto' || ox === 'scroll';
                      };
                      const hasScrollAncestor = (el) => {
                        let p = el.parentElement;
                        while (p && p !== document.body && p !== document.documentElement) {
                          if (isScrollContainer(p)) return true;
                          p = p.parentElement;
                        }
                        return false;
                      };
                      const isInsideSvgShape = (el) => {
                        if (el.namespaceURI !== 'http://www.w3.org/2000/svg') return false;
                        return el.tagName.toLowerCase() !== 'svg';
                      };
                      const offenders = [];
                      for (const el of document.querySelectorAll('*')) {
                        if (skipTags.has(el.tagName)) continue;
                        if (isInsideSvgShape(el)) continue;
                        const cs = getComputedStyle(el);
                        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                        const rect = el.getBoundingClientRect();
                        if (rect.width <= 0 || rect.height <= 0) continue;
                        if (rect.right <= cw + 1) continue;
                        if (hasScrollAncestor(el)) continue;
                        const idPart = el.id ? '#' + el.id : '';
                        const clsPart = (typeof el.className === 'string' && el.className.trim())
                          ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
                          : '';
                        offenders.push(`${el.tagName.toLowerCase()}${idPart}${clsPart} (right=${Math.round(rect.right)})`);
                        if (offenders.length >= 5) break;
                      }
                      return { sw, cw, offenders };
                    }"""
                )
                if dims["offenders"]:
                    errors.append(
                        f"{inter_rel}#{vw}: horizontal overflow at 360px "
                        f"({', '.join(dims['offenders'])} > clientWidth={dims['cw']})"
                    )
                elif dims["sw"] > dims["cw"] + 1:
                    errors.append(
                        f"{inter_rel}#{vw}: horizontal overflow at 360px (scrollWidth={dims['sw']} > clientWidth={dims['cw']})"
                    )

            for pe in mob_errors:
                errors.append(f"{inter_rel}: pageerror (360px): {pe}")
            ctx.close()
        finally:
            browser.close()

    return errors


def run_checks(root: Path, browser: bool = False) -> list[str]:
    errors = check_casino(root)
    planner_errs, data = check_planner_static(root)
    errors.extend(planner_errs)
    if browser and data is not None:
        try:
            errors.extend(check_planner_browser(root, data))
        except Exception as exc:  # a broken page must read as a finding, not a traceback
            errors.append(f"planner browser check could not run (page error or missing element): {str(exc).splitlines()[0]}")
    return errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Check Goa casino guide and Bengaluru-Goa road trip planner invariants."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=DEFAULT_ROOT,
        help="Repository root directory (default: parent of scripts/).",
    )
    parser.add_argument(
        "--browser",
        action="store_true",
        help="Also run Playwright Chromium runtime checks on the road trip planner.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    args = parse_args(argv)
    errors = run_checks(args.root.resolve(), browser=args.browser)
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    mode = "static + browser" if args.browser else "static"
    print(f"OK: casino and planner post checks passed ({mode}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
