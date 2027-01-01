#!/usr/bin/env python3
"""Rendered-page checks for the paper pages: dark-theme print, whole words in tables,
distinct chart lines, the word splitter, chart size on wide screens and PDF pages.

Run from the repository root: python scripts/check_papers_browser.py
"""
from __future__ import annotations

import functools
import http.server
import io
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
PAPERS = ("papers/subword-bpe/", "papers/chain-of-thought/")
MAX_CHART_TEXT_PX = 24.5
MIN_PAGE_CHARS = 200

# Words and numbers of 3+ characters that are drawn on two lines.
BROKEN_WORDS = r"""() => {
  const bad = [];
  for (const cell of document.querySelectorAll('.paper-table td, .paper-table th')) {
    const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      for (const m of node.data.matchAll(/[\p{L}\p{N}]{3,}/gu)) {
        const range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        const tops = new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top / 4)));
        if (tops.size > 1) bad.push(cell.closest('figure').id + ': ' + m[0]);
      }
    }
  }
  return bad;
}"""

# Tables wider than the printed page would be cut off.
CUT_TABLES = r"""() => [...document.querySelectorAll('.paper-table table')]
  .filter(t => t.getBoundingClientRect().width > t.closest('figure').getBoundingClientRect().width + 1)
  .map(t => t.closest('figure').id)"""

# Line-chart legend entries that would look the same.
SAME_LINES = r"""() => {
  const bad = [];
  for (const legend of document.querySelectorAll('.chart-legend')) {
    if (!legend.getClientRects().length) continue;
    const seen = new Map();
    for (const line of legend.querySelectorAll('.chart-line-swatch line')) {
      const s = getComputedStyle(line);
      const key = [s.stroke, s.strokeDasharray, s.strokeWidth].join(' ');
      const label = line.closest('.chart-legend-item').textContent.trim();
      if (seen.has(key)) bad.push(legend.closest('figure').id + ': ' + seen.get(key) + ' = ' + label);
      seen.set(key, label);
    }
  }
  return bad;
}"""

# Chart drawings that grew too tall or whose text grew too large.
BIG_CHARTS = r"""max => {
  const bad = [], cap = Math.max(innerHeight * 0.72, 560);
  for (const svg of document.querySelectorAll('.paper-fig svg[viewBox]')) {
    const r = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('text')];
    if (!r.width || !texts.length) continue;
    const id = svg.closest('figure').id;
    const scale = svg.getScreenCTM().a;
    const size = Math.max(...texts.map(t => parseFloat(t.getAttribute('font-size') || 12))) * scale;
    if (r.height > cap + 1) bad.push(id + ': ' + Math.round(r.height) + 'px tall (cap ' + Math.round(cap) + ')');
    if (size > max) bad.push(id + ': chart text ' + size.toFixed(1) + 'px');
  }
  return bad;
}"""

TOKENS = """() => { const s = getComputedStyle(document.querySelector('.paper-page'));
  return ['--p-chart-ink', '--p-hl', '--p-chart-bg'].map(n => s.getPropertyValue(n).trim()); }"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def serve():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}/"


def report(errors: list[str], where: str, found: list, what: str) -> None:
    if found:
        errors.append(f"{where}: {what}: {found[:6]}" + (f" (+{len(found) - 6} more)" if len(found) > 6 else ""))


def check_print_theme(browser, base: str, path: str, errors: list[str]) -> None:
    """Print looks the same whether the reader uses the light or the dark theme."""
    values = {}
    for name, scheme, theme in (("light", "light", None), ("dark system", "dark", None), ("dark button", "light", "dark")):
        page = browser.new_page(color_scheme=scheme)
        page.goto(base + path)
        if theme:
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
        page.emulate_media(media="print", color_scheme=scheme)
        values[name] = page.evaluate(TOKENS)
        page.close()
    for name, value in values.items():
        if value != values["light"]:
            errors.append(f"{path}: print colours differ in {name} theme: {value} != {values['light']}")


def check_page(browser, base: str, path: str, errors: list[str]) -> None:
    for width, media in ((680, "print"), (375, "screen")):
        page = browser.new_page(viewport={"width": width, "height": 812})
        page.emulate_media(media=media)
        page.goto(base + path)
        report(errors, f"{path} {media} {width}px", page.evaluate(BROKEN_WORDS), "words or numbers broken across lines")
        if media == "print":
            report(errors, f"{path} print", page.evaluate(CUT_TABLES), "tables wider than the page")
            report(errors, f"{path} print", page.evaluate(SAME_LINES), "chart lines that look the same")
        page.close()
    for width, height in ((1440, 900), (1920, 1080), (2560, 1440)):
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(base + path)
        report(errors, f"{path} {width}px", page.evaluate(BIG_CHARTS, MAX_CHART_TEXT_PX), "oversized charts")
        page.close()


def check_splitter(browser, base: str, errors: list[str]) -> None:
    page = browser.new_page()
    page.goto(base + PAPERS[0])
    box = page.locator(".splitter input")
    for typed, joined in (("über", "über·"), ("new york", "new·york·"), ("Naïve-9", "naïve-9·"), ("lower", "lower·")):
        box.fill(typed)
        rows = page.eval_on_selector_all(".splitter-out", "els => els.map(e => [...e.children].map(c => c.textContent))")
        for row in rows:
            if "".join(row) != joined:
                errors.append(f"splitter: {typed!r} loses or changes characters: {row}")
    if ["low", "er·"] not in rows:
        errors.append(f"splitter: 'lower' must split as low er· with the Figure 1 merges: {rows}")
    page.close()


def check_pdf(browser, base: str, path: str, errors: list[str]) -> None:
    """No printed page holds only a scrap of text."""
    page = browser.new_page()
    page.goto(base + path)
    reader = PdfReader(io.BytesIO(page.pdf(format="A4")))
    page.close()
    for number, sheet in enumerate(reader.pages, 1):
        text = sheet.extract_text() or ""
        content = sheet.get_contents()
        drawn = len(re.findall(rb" re\s| c\s", content.get_data())) if content else 0
        if len(text) < MIN_PAGE_CHARS and drawn < 40:
            errors.append(f"{path} PDF: page {number} of {len(reader.pages)} is nearly empty ({len(text)} characters)")


# The in-page stepper: no step may leave a hole under its controls or at the bottom of its box.
STEPPER = r"""() => {
  const box = document.querySelector('.anim');
  if (!box) return [];
  const faults = [], next = box.querySelector('.anim-next'), count = box.querySelectorAll('.anim-frame').length;
  const scrub = box.querySelector('input[type="range"]');
  scrub.value = scrub.min || 0;  // start at the first step: the stepper opens on its last one
  scrub.dispatchEvent(new Event('input', { bubbles: true }));
  for (let i = 0; i < count; i++) {
    const drawn = [...box.querySelectorAll('.anim-frame.is-on *')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
    const caption = box.querySelector('.anim-caption').getBoundingClientRect();
    const above = Math.min(...drawn.map(r => r.top)) - caption.bottom;
    const below = box.getBoundingClientRect().bottom - Math.max(...drawn.map(r => r.bottom));
    if (above > 100 || below > 100) faults.push('step ' + (i + 1) + ': gap of ' + Math.round(Math.max(above, below)) + 'px');
    next.click();
  }
  return faults;
}"""


def check_stepper(browser, base: str, errors: list[str]) -> None:
    for width, height in ((375, 812), (1440, 900), (2560, 1440)):
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(base + PAPERS[0])
        page.wait_for_timeout(300)
        faults = page.evaluate(STEPPER)
        if faults:
            errors.append(f"{PAPERS[0]} {width}px stepper: empty space: {faults[:3]}")
        if width == 2560:
            sparse = page.evaluate(SPARSE)
            if sparse:
                errors.append(f"{PAPERS[0]} {width}px stepper: sparse step: {sparse[:3]}")
        page.close()


# Every step of the in-page stepper is at least two things side by side on a very wide screen, spread across it.
SPARSE = r"""() => {
  const box = document.querySelector('.anim'), faults = [];
  const next = box.querySelector('.anim-next'), count = box.querySelectorAll('.anim-frame').length;
  const scrub = box.querySelector('input[type="range"]');
  scrub.value = scrub.min || 0;  // start at the first step: the stepper opens on its last one
  scrub.dispatchEvent(new Event('input', { bubbles: true }));
  for (let i = 0; i < count; i++) {
    const frame = box.querySelector('.anim-frame.is-on'), parts = [...frame.children];
    const wide = box.getBoundingClientRect().width;
    const right = Math.max(...[...frame.querySelectorAll('*')].map(e => e.getBoundingClientRect()).filter(r => r.width).map(r => r.right));
    const used = (right - frame.getBoundingClientRect().left) / wide;
    if (parts.length < 2 || used < 0.75) faults.push((box.querySelector('.anim-count').textContent) + ': ' + parts.length + ' part(s), ' + Math.round(used * 100) + '% of the width');
    next.click();
  }
  return faults;
}"""


# Printing a paper spells out addresses only in the credit line.
PRINTED_URLS = r"""() => [...document.querySelectorAll('a[href^="http"]')]
  .filter(a => !a.closest('.paper-credit') && getComputedStyle(a, '::after').content.includes('http'))
  .map(a => a.getAttribute('href'))"""


def check_printed_urls(browser, base: str, errors: list[str]) -> None:
    for path in PAPERS:
        page = browser.new_page()
        page.goto(base + path)
        page.emulate_media(media="print")
        extra = page.evaluate(PRINTED_URLS)
        if extra:
            errors.append(f"{path} print: {len(extra)} links have their address printed after them, e.g. {extra[0]}")
        page.close()


# Every foreground shape inside the paper card art fits in its visible box and clears the badge.
CLIPPED_CARD_ART = r"""() => {
  const bad = [];
  for (const card of document.querySelectorAll('#grid-papers .card')) {
    const svg = card.querySelector('.card-art svg');
    const badge = card.querySelector('.card-kind');
    if (!svg || !badge) continue;
    const sr = svg.getBoundingClientRect();
    const br = badge.getBoundingClientRect();
    const scale = svg.getScreenCTM() ? svg.getScreenCTM().a : 1;
    const name = card.getAttribute('href');
    for (const el of svg.querySelectorAll('rect, circle, ellipse, path, line, polygon, polyline')) {
      const op = el.getAttribute('opacity');
      if (op !== null && parseFloat(op) < 0.2) continue;
      const r = el.getBoundingClientRect();
      const pad = (parseFloat(getComputedStyle(el).strokeWidth) || 0) * scale / 2;
      const left = r.left - pad, right = r.right + pad, top = r.top - pad, bottom = r.bottom + pad;
      if (left < sr.left - 0.5 || right > sr.right + 0.5 || top < sr.top - 0.5 || bottom > sr.bottom + 0.5) {
        bad.push(name + ': ' + el.tagName + ' outside svg box');
      }
      if (right > br.left && left < br.right && bottom > br.top && top < br.bottom) {
        bad.push(name + ': ' + el.tagName + ' overlaps PAPER badge');
      }
    }
  }
  return bad;
}"""


def check_card_art(browser, base: str, errors: list[str]) -> None:
    """Two papers never share one picture, and each shape stays inside its box and clear of the badge."""
    for width in (320, 375, 640, 768, 1440, 2560):
        page = browser.new_page(viewport={"width": width, "height": 900})
        page.goto(base)
        page.wait_for_selector("#grid-papers .card-art svg", state="attached")
        page.locator("#grid-papers").scroll_into_view_if_needed()
        art = page.eval_on_selector_all("#grid-papers .card-art svg", "els => els.map(e => e.innerHTML.replace(/[0-9.]+/g, ''))")
        if len(art) != len(set(art)):
            errors.append(f"home {width}px: two paper cards carry the same picture")
        report(errors, f"home {width}px", page.evaluate(CLIPPED_CARD_ART), "card art outside box or behind badge")
        page.close()


# Anything that runs past its box on a phone shows the same edge shadow as the tables.
HIDDEN_CUE = r"""() => [...document.querySelectorAll('.paper-page *')]
  .filter(e => e.scrollWidth > e.clientWidth + 4 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX))
  .filter(e => !getComputedStyle(e).backgroundImage.includes('radial-gradient'))
  .map(e => e.tagName + '.' + e.className + ' ' + e.scrollWidth + '/' + e.clientWidth)"""


def check_scroll_cues(browser, base: str, errors: list[str]) -> None:
    for path in PAPERS:
        page = browser.new_page(viewport={"width": 375, "height": 812})
        page.goto(base + path)
        page.wait_for_timeout(300)
        faults = page.evaluate(HIDDEN_CUE)
        if faults:
            errors.append(f"{path} 375px: cut off with no scroll cue: {faults[:4]}")
        page.close()


def check_home(browser, base: str, errors: list[str]) -> None:
    """The home section counts and lists the papers, not the index page as one more."""
    papers = sorted(p.parent.name for p in (ROOT / "papers").glob("*/index.html"))
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(base)
    page.wait_for_selector("#grid-papers a", state="attached")
    links = page.eval_on_selector_all("#grid-papers a[href]", "els => [...new Set(els.map(a => a.getAttribute('href')))]")
    count = page.inner_text("#count-papers").strip()
    if sorted(links) != [f"papers/{name}/" for name in papers] or count != str(len(papers)):
        errors.append(f"home: the papers section must list and count the {len(papers)} papers (count {count}, cards {links})")
    if page.locator('#papers a[href="papers/"]').count() != 1:
        errors.append("home: the papers section needs one link to the full list")
    page.close()


def main() -> int:
    errors: list[str] = []
    server, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for path in PAPERS:
                check_print_theme(browser, base, path, errors)
                check_page(browser, base, path, errors)
                check_pdf(browser, base, path, errors)
            check_pdf(browser, base, "papers/", errors)
            check_splitter(browser, base, errors)
            check_stepper(browser, base, errors)
            check_scroll_cues(browser, base, errors)
            check_home(browser, base, errors)
            check_printed_urls(browser, base, errors)
            check_card_art(browser, base, errors)
            browser.close()
    finally:
        server.shutdown()
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("OK: rendered paper pages passed (print themes, tables, chart lines and sizes, splitter, stepper, scroll cues, home list, PDF pages).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
