#!/usr/bin/env python3
"""Verify the external "Sites worth learning from" catalog entries, home-page wiring,
rendered home/search behaviour, and live HTTP reachability.

Checks:
  1. Every catalog.json `sites` entry has a single-line title, an https URL,
     external=true, one short plain description line, and no duplicate URLs or
     titles (and no duplicate URL across other catalog sections).
  2. No `sites/index.html` section home page exists.
  3. `index.html`, `assets/site.js`, and `assets/home.js` wire `#sites` into the
     header, left menu, page grid, and search.
  4. In Chromium (Playwright), every entry renders on the home page with
     target="_blank" and rel="noopener", the note links nothing else, and every
     entry is found by search.
  5. Each URL is requested with a timeout and one retry; HTTP 404 and 410 fail
     while network errors and other non-404/410 HTTP failures only warn.

Usage:
  python scripts/check_reel_sites.py
  python scripts/check_reel_sites.py --skip-network
  python scripts/check_reel_sites.py --skip-browser
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
EXPECTED_HEADING = "Sites worth learning from"
OTHER_CATALOG_SECTIONS = (
    "explainers",
    "notebooks",
    "3d",
    "systemDesign",
    "tools",
    "blog",
    "concepts",
    "interview",
)
# The curated list. A site added or removed on purpose is changed here too.
EXPECTED_URLS = (
    "https://designed-to-scale.vercel.app",
    "https://protocol-explorer-alpha.vercel.app",
    "https://electronics-101-six.vercel.app",
    "https://learn-arduino-red.vercel.app",
    "https://roverkit.vercel.app",
    "https://byte-sized-algorithms.vercel.app",
)
MAX_DESC_LEN = 160
DEFAULT_TIMEOUT = 10.0
DEFAULT_RETRIES = 1
USER_AGENT = "learn-sites-check/1.0"
FAKE_HOST = "learn.local"
FAKE_ORIGIN = f"http://{FAKE_HOST}"
VOID_TAGS = frozenset(
    {
        "area",
        "base",
        "br",
        "col",
        "embed",
        "hr",
        "img",
        "input",
        "link",
        "meta",
        "param",
        "source",
        "track",
        "wbr",
    }
)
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
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ico": "image/x-icon",
}


def normalize_url(raw_url: str) -> str:
    """Normalize an HTTP(S) URL for duplicate detection and comparison."""
    parsed = urlsplit(raw_url.strip())
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()
    port = parsed.port
    if port and not ((scheme == "https" and port == 443) or (scheme == "http" and port == 80)):
        netloc = f"{host}:{port}"
    else:
        netloc = host
    path = parsed.path.rstrip("/")
    query = f"?{parsed.query}" if parsed.query else ""
    frag = f"#{parsed.fragment}" if parsed.fragment else ""
    return f"{scheme}://{netloc}{path}{query}{frag}"


def _is_single_line(value: str) -> bool:
    return "\n" not in value and "\r" not in value


def validate_catalog(catalog: dict[str, Any], root: Path | None = None) -> list[str]:
    """Validate catalog.json `sites` entries and optional repo-level rules."""
    errors: list[str] = []

    if root is not None and (root / "sites" / "index.html").exists():
        errors.append("sites/index.html must not exist (no section home page for #sites)")

    seen_urls: dict[str, str] = {}
    for section in OTHER_CATALOG_SECTIONS:
        entries = catalog.get(section, [])
        if not isinstance(entries, list):
            continue
        for idx, item in enumerate(entries):
            if not isinstance(item, dict):
                continue
            raw_path = str(item.get("path", "")).strip()
            if not raw_path:
                continue
            parsed = urlsplit(raw_path)
            if parsed.scheme.lower() in ("http", "https"):
                try:
                    norm = normalize_url(raw_path)
                except ValueError:
                    continue
                seen_urls.setdefault(norm, f"{section}[{idx}]")

    sites = catalog.get("sites")
    if not isinstance(sites, list) or not sites:
        errors.append("catalog.json must contain a non-empty 'sites' array")
        return errors

    seen_titles: dict[str, str] = {}
    for idx, entry in enumerate(sites):
        loc = f"sites[{idx}]"
        if not isinstance(entry, dict):
            errors.append(f"catalog.json {loc} must be an object")
            continue

        title = entry.get("title")
        if not isinstance(title, str) or not title.strip():
            errors.append(f"catalog.json {loc} is missing a non-empty 'title'")
        elif not _is_single_line(title):
            errors.append(f"catalog.json {loc} 'title' must be a single line")
        else:
            norm_title = title.strip().casefold()
            if norm_title in seen_titles:
                errors.append(
                    f"catalog.json {loc} duplicates title {title!r} "
                    f"(first seen at {seen_titles[norm_title]})"
                )
            else:
                seen_titles[norm_title] = loc

        raw_path = entry.get("path")
        if not isinstance(raw_path, str) or not raw_path.strip():
            errors.append(f"catalog.json {loc} is missing a non-empty 'path'")
        else:
            url = raw_path.strip()
            if any(ch.isspace() for ch in url):
                errors.append(f"catalog.json {loc} URL must not contain whitespace: {raw_path!r}")
            else:
                try:
                    parsed = urlsplit(url)
                    hostname = parsed.hostname
                    _ = parsed.port
                except ValueError:
                    errors.append(f"catalog.json {loc} has invalid URL: {raw_path!r}")
                else:
                    if parsed.scheme.lower() != "https" or not hostname:
                        errors.append(f"catalog.json {loc} URL must use https://: {raw_path!r}")
                    else:
                        norm_url = normalize_url(url)
                        if norm_url in seen_urls:
                            errors.append(
                                f"catalog.json {loc} duplicates URL {raw_path!r} "
                                f"(first seen at {seen_urls[norm_url]})"
                            )
                        else:
                            seen_urls[norm_url] = loc

        if entry.get("external") is not True:
            errors.append(f"catalog.json {loc} must set external=true")

        desc = entry.get("desc")
        if not isinstance(desc, str) or not desc.strip():
            errors.append(f"catalog.json {loc} is missing a non-empty 'desc'")
        elif not _is_single_line(desc):
            errors.append(f"catalog.json {loc} 'desc' must be one line")
        elif len(desc.strip()) > MAX_DESC_LEN:
            errors.append(
                f"catalog.json {loc} 'desc' is too long ({len(desc.strip())} chars; max {MAX_DESC_LEN})"
            )

    return errors


class _HomeWiringParser(HTMLParser):
    """Inspect index.html for the #sites section, heading, grid, note, and sidebar link."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.sidebar_depth: int | None = None
        self.sites_depth: int | None = None
        self.h2_depth: int | None = None
        self.note_depth: int | None = None
        self.has_sites_section = False
        self.has_sites_grid = False
        self.has_sidebar_link = False
        self.has_note = False
        self.note_has_link = False
        self.heading_parts: list[str] = []
        self.note_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs if k}
        classes = set(attr_map.get("class", "").split())
        el_id = attr_map.get("id", "")

        if tag not in VOID_TAGS:
            self.stack.append(tag)
        depth = len(self.stack)

        if tag == "aside" and el_id == "home-sidebar" and self.sidebar_depth is None:
            self.sidebar_depth = depth
        if tag == "section" and el_id == "sites" and self.sites_depth is None:
            self.has_sites_section = True
            self.sites_depth = depth
        if self.sites_depth is not None:
            if tag == "div" and el_id == "grid-sites":
                self.has_sites_grid = True
            if tag == "h2" and self.h2_depth is None:
                self.h2_depth = depth
            if tag == "p" and "section-note" in classes and self.note_depth is None:
                self.has_note = True
                self.note_depth = depth
            if tag == "a" and self.note_depth is not None:
                self.note_has_link = True
        if self.sidebar_depth is not None and tag == "a" and attr_map.get("href") == "#sites":
            self.has_sidebar_link = True

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag.lower() not in VOID_TAGS:
            self.handle_endtag(tag)

    def handle_data(self, data: str) -> None:
        if self.h2_depth is not None:
            self.heading_parts.append(data)
        if self.note_depth is not None:
            self.note_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in VOID_TAGS or not self.stack:
            return
        while self.stack:
            popped = self.stack.pop()
            depth = len(self.stack) + 1
            if self.h2_depth == depth:
                self.h2_depth = None
            if self.note_depth == depth:
                self.note_depth = None
            if self.sites_depth == depth:
                self.sites_depth = None
            if self.sidebar_depth == depth:
                self.sidebar_depth = None
            if popped == tag:
                break


def check_home_wiring(root: Path) -> list[str]:
    """Verify static wiring of #sites across index.html, assets/site.js, and assets/home.js."""
    errors: list[str] = []

    index_path = root / "index.html"
    if not index_path.is_file():
        return ["index.html is missing"]

    parser = _HomeWiringParser()
    parser.feed(index_path.read_text(encoding="utf-8", errors="replace"))
    parser.close()

    if not parser.has_sites_section:
        errors.append("index.html is missing <section id=\"sites\">")
    else:
        heading = re.sub(r"\s+", " ", "".join(parser.heading_parts)).strip()
        if heading != EXPECTED_HEADING:
            errors.append(
                f"index.html #sites heading is {heading!r}, expected {EXPECTED_HEADING!r}"
            )
        if not parser.has_sites_grid:
            errors.append("index.html #sites is missing #grid-sites")
        if not parser.has_note or not "".join(parser.note_parts).strip():
            errors.append("index.html #sites is missing a short .section-note")
        elif parser.note_has_link:
            errors.append("index.html #sites .section-note must not contain links")

    if not parser.has_sidebar_link:
        errors.append("index.html #home-sidebar is missing an href=\"#sites\" link")

    site_js_path = root / "assets" / "site.js"
    if not site_js_path.is_file():
        errors.append("assets/site.js is missing")
    else:
        site_js = site_js_path.read_text(encoding="utf-8", errors="replace")
        if not re.search(r"\[\s*['\"]sites['\"]\s*,\s*['\"]Sites['\"]\s*\]", site_js):
            errors.append("assets/site.js header sections list is missing ['sites', 'Sites']")

    home_js_path = root / "assets" / "home.js"
    if not home_js_path.is_file():
        errors.append("assets/home.js is missing")
    else:
        home_js = home_js_path.read_text(encoding="utf-8", errors="replace")
        for needle, desc in (
            ("grid-sites", "grid-sites renderer"),
            ("sites: 'sites'", "SECTION_ID_BY_KEY entry"),
            ("sites: 0", "applyState secCounts entry"),
            ("sb-sites-link", "sidebar link binding"),
            ("sb-sites-count", "sidebar count update"),
        ):
            if needle not in home_js:
                errors.append(f"assets/home.js is missing {desc} ({needle!r})")
        if not re.search(r"knownKeys\s*=\s*new\s+Set\(\[[^\]]*['\"]sites['\"]", home_js):
            errors.append("assets/home.js knownKeys must include 'sites' to prevent duplicate section")

    return errors


def _route_local(root: Path) -> Callable[[Any], Any]:
    root_resolved = root.resolve()

    async def handle(route: Any) -> None:
        url = route.request.url
        if not url.startswith(FAKE_ORIGIN):
            await route.abort()
            return
        parsed = urlsplit(url)
        rel = unquote(parsed.path).lstrip("/")
        if not rel:
            rel = "index.html"
        if rel == "favicon.ico":
            await route.fulfill(status=204, body=b"")
            return
        target = (root_resolved / rel).resolve()
        if target != root_resolved and root_resolved not in target.parents:
            await route.fulfill(status=404, body=b"not found")
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            await route.fulfill(status=404, body=b"not found")
            return
        ctype = MIME_TYPES.get(target.suffix.lower(), "application/octet-stream")
        await route.fulfill(status=200, content_type=ctype, body=target.read_bytes())

    return handle


async def _audit_rendered_home(root: Path, sites: list[dict[str, Any]]) -> list[str]:
    from playwright.async_api import async_playwright

    errors: list[str] = []
    page_errors: list[str] = []

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            context = await browser.new_context(viewport={"width": 1280, "height": 900})
            page = await context.new_page()
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            await page.route("**/*", _route_local(root))
            await page.goto(f"{FAKE_ORIGIN}/index.html", wait_until="domcontentloaded")
            await page.wait_for_selector("#grid-sites .card", timeout=10000)

            info = await page.evaluate(
                """() => {
                  const sec = document.getElementById('sites');
                  const h2 = sec ? sec.querySelector('h2') : null;
                  const note = sec ? sec.querySelector('.section-note') : null;
                  const hdrLink = document.querySelector('.site-bar a.site-link[href="#sites"]');
                  const sbLink = document.querySelector('#home-sidebar a[href="#sites"]');
                  const cards = [...document.querySelectorAll('#grid-sites a.card')].map(a => ({
                    href: a.getAttribute('href') || '',
                    target: a.getAttribute('target') || '',
                    rel: a.getAttribute('rel') || '',
                    hidden: a.hidden,
                    title: (a.querySelector('.card-title') || {}).textContent || '',
                    desc: (a.querySelector('.card-desc') || {}).textContent || '',
                  }));
                  return {
                    sectionVisible: Boolean(sec && !sec.hidden),
                    heading: h2 ? h2.textContent.trim() : '',
                    noteText: note ? note.textContent.trim() : '',
                    noteLinks: note ? note.querySelectorAll('a').length : 0,
                    hdrText: hdrLink ? hdrLink.textContent.trim() : '',
                    sbText: sbLink ? sbLink.textContent.trim() : '',
                    cards,
                  };
                }"""
            )

            if not info["sectionVisible"]:
                errors.append("Rendered home page: #sites section is hidden")
            if info["heading"] != EXPECTED_HEADING:
                errors.append(
                    f"Rendered home page: #sites heading is {info['heading']!r}, expected {EXPECTED_HEADING!r}"
                )
            if not info["noteText"]:
                errors.append("Rendered home page: #sites .section-note is empty")
            if info["noteLinks"]:
                errors.append("Rendered home page: #sites .section-note must not contain links")
            if "Sites" not in info["hdrText"]:
                errors.append("Rendered home page: header is missing Sites link")
            if "Sites" not in info["sbText"]:
                errors.append("Rendered home page: left menu is missing Sites link")

            by_url: dict[str, dict[str, Any]] = {}
            for card in info["cards"]:
                try:
                    by_url[normalize_url(card["href"])] = card
                except ValueError:
                    errors.append(f"Rendered card has invalid href: {card['href']!r}")

            if len(info["cards"]) != len(sites):
                errors.append(
                    f"Rendered home page: expected {len(sites)} cards in #grid-sites, found {len(info['cards'])}"
                )

            for idx, entry in enumerate(sites):
                norm_url = normalize_url(entry["path"])
                card = by_url.get(norm_url)
                if not card:
                    errors.append(f"Rendered home page: sites[{idx}] ({entry['path']}) not rendered")
                    continue
                if card["hidden"]:
                    errors.append(f"Rendered home page: sites[{idx}] ({entry['title']}) is hidden")
                if card["target"] != "_blank":
                    errors.append(
                        f"Rendered home page: sites[{idx}] missing target=\"_blank\" (got {card['target']!r})"
                    )
                rel_tokens = set(card["rel"].lower().split())
                if "noopener" not in rel_tokens:
                    errors.append(
                        f"Rendered home page: sites[{idx}] missing rel=\"noopener\" (got {card['rel']!r})"
                    )
                if card["title"].strip() != entry["title"].strip():
                    errors.append(
                        f"Rendered home page: sites[{idx}] title mismatch: {card['title']!r} != {entry['title']!r}"
                    )
                if card["desc"].strip() != entry["desc"].strip():
                    errors.append(
                        f"Rendered home page: sites[{idx}] desc mismatch: {card['desc']!r} != {entry['desc']!r}"
                    )

            search_input = page.locator("#search-input")
            for idx, entry in enumerate(sites):
                await search_input.fill(entry["title"])
                norm_url = normalize_url(entry["path"])
                vis = await page.evaluate(
                    """() => {
                      const sec = document.getElementById('sites');
                      return {
                        sectionHidden: sec ? sec.hidden : true,
                        visibleHrefs: [...document.querySelectorAll('#grid-sites a.card')]
                          .filter(a => !a.hidden)
                          .map(a => a.getAttribute('href') || ''),
                      };
                    }"""
                )
                found_urls = set()
                for href in vis["visibleHrefs"]:
                    try:
                        found_urls.add(normalize_url(href))
                    except ValueError:
                        continue
                if vis["sectionHidden"] or norm_url not in found_urls:
                    errors.append(
                        f"Search failed to find sites[{idx}] {entry['title']!r} ({entry['path']})"
                    )

            await search_input.fill("")
            restored = await page.evaluate(
                "() => [...document.querySelectorAll('#grid-sites a.card')].filter(a => !a.hidden).length"
            )
            if restored != len(sites):
                errors.append(
                    f"Clearing search restored {restored} site card(s), expected {len(sites)}"
                )
        finally:
            await browser.close()

    for err in page_errors:
        errors.append(f"Rendered home page error: {err}")

    return errors


def check_rendered_home(root: Path, sites: list[dict[str, Any]]) -> list[str]:
    """Run the Playwright check that every site renders on the home page and is found by search."""
    return asyncio.run(_audit_rendered_home(root, sites))


def _request_once(
    url: str,
    opener: Callable[..., Any],
    timeout: float,
) -> tuple[int, str]:
    """Perform HEAD (falling back to GET on 405/501) and return (status_code, method)."""
    for method in ("HEAD", "GET"):
        req = urllib.request.Request(
            url,
            method=method,
            headers={"User-Agent": USER_AGENT},
        )
        try:
            resp = opener(req, timeout=timeout)
        except urllib.error.HTTPError as exc:
            code = int(exc.code)
            try:
                exc.close()
            except Exception:
                pass
            if method == "HEAD" and code in (405, 501):
                continue
            return code, method
        try:
            status = getattr(resp, "status", None)
            if status is None:
                status = resp.getcode()
            return int(status), method
        finally:
            close_fn = getattr(resp, "close", None)
            if callable(close_fn):
                close_fn()
    return 500, "GET"


def check_url_live(
    url: str,
    opener: Callable[..., Any] | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    retries: int = DEFAULT_RETRIES,
) -> tuple[str, str]:
    """Check one URL with timeout and retries.

    Returns ("ok", msg), ("warn", msg), or ("error", msg).
    Only HTTP 404 and 410 return "error"; network errors and other HTTP errors warn.
    """
    open_fn = opener if opener is not None else urllib.request.urlopen
    attempts = max(1, 1 + retries)
    last_status = "warn"
    last_msg = "no response"

    for _attempt in range(attempts):
        try:
            code, method = _request_once(url, open_fn, timeout)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            reason = getattr(exc, "reason", exc)
            last_status = "warn"
            last_msg = f"network error: {reason}"
            continue

        if code in (404, 410):
            last_status = "error"
            last_msg = f"HTTP {code} ({method})"
            continue
        if 200 <= code < 400:
            return "ok", f"HTTP {code} ({method})"
        last_status = "warn"
        last_msg = f"HTTP {code} ({method})"

    return last_status, last_msg


def check_urls(
    sites: list[dict[str, Any]],
    opener: Callable[..., Any] | None = None,
    timeout: float = DEFAULT_TIMEOUT,
    retries: int = DEFAULT_RETRIES,
) -> tuple[list[str], list[str]]:
    """Request each site URL and return (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    for idx, entry in enumerate(sites):
        url = str(entry.get("path", "")).strip()
        if not url:
            continue
        status, msg = check_url_live(url, opener=opener, timeout=timeout, retries=retries)
        label = f"sites[{idx}] {url}: {msg}"
        if status == "error":
            errors.append(label)
        elif status == "warn":
            warnings.append(label)
    return errors, warnings


def check_expected_list(catalog: dict[str, Any]) -> list[str]:
    """A site silently dropped from or added to the list is a failure."""
    found = sorted(
        normalize_url(str(e.get("path", "")))
        for e in catalog.get("sites") or []
        if isinstance(e, dict)
    )
    wanted = sorted(normalize_url(u) for u in EXPECTED_URLS)
    if found == wanted:
        return []
    return [f"sites list differs from EXPECTED_URLS: missing {sorted(set(wanted) - set(found))}, "
            f"unexpected {sorted(set(found) - set(wanted))}"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT, help="Repository root path")
    parser.add_argument("--skip-browser", action="store_true", help="Skip Playwright render/search check")
    parser.add_argument("--skip-network", action="store_true", help="Skip live HTTP URL checks")
    parser.add_argument("--timeout", type=float, default=DEFAULT_TIMEOUT, help="HTTP timeout in seconds")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    catalog_path = root / "catalog.json"
    if not catalog_path.is_file():
        print("FAILED: catalog.json is missing", file=sys.stderr)
        return 1

    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"FAILED: catalog.json is invalid JSON: {exc}", file=sys.stderr)
        return 1

    errors: list[str] = []
    warnings: list[str] = []

    errors.extend(validate_catalog(catalog, root=root))
    errors.extend(check_home_wiring(root))
    errors.extend(check_expected_list(catalog))

    sites = catalog.get("sites") if isinstance(catalog.get("sites"), list) else []
    valid_sites = [
        entry
        for entry in sites
        if isinstance(entry, dict)
        and isinstance(entry.get("path"), str)
        and entry["path"].strip().lower().startswith("https://")
    ]

    if not args.skip_browser and not errors and valid_sites:
        errors.extend(check_rendered_home(root, valid_sites))

    if not args.skip_network and valid_sites:
        net_errors, net_warnings = check_urls(
            valid_sites,
            timeout=args.timeout,
            retries=DEFAULT_RETRIES,
        )
        errors.extend(net_errors)
        warnings.extend(net_warnings)

    for warn in warnings:
        print(f"WARNING: {warn}", file=sys.stderr)

    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    suffix = f" ({len(warnings)} warning(s))" if warnings else ""
    print(f"OK: checked {len(valid_sites)} external learning site(s){suffix}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
