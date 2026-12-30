#!/usr/bin/env python3
"""Fail when a known metric or algorithm appears on a page without a link to its concept.

1. Generated concept files are up to date and every term has a visual.
2. Every concept target (family page + anchor) exists.
3. In a rendered browser, every section that mentions a term links to it, and
   every link into concepts/ resolves.
4. Concept pages lay out cleanly from 375px to 2560px, light and dark: even cards and cells, round
   plots, labels clear of the drawing, visible bars and no two figures alike.

Needs Playwright (Chromium). Run from the repo root:
  python scripts/check_concepts.py
  python scripts/check_concepts.py --pages "system-design/*"
  python scripts/check_concepts.py --report links.json
"""

from __future__ import annotations

import argparse
import asyncio
import fnmatch
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_concepts  # noqa: E402
import check_pages  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
# Generated elsewhere and never edited by hand.
EXCLUDED = ("interview/",)

AUDIT_JS = r"""
() => {
  const data = window.LEARN_TERMS;
  if (!data || !window.LearnConcepts) return {error: 'term linker did not load'};
  window.LearnConcepts.run();
  const here = decodeURIComponent(location.pathname).slice(1);
  const rules = [];
  for (const [id, fam, , aliases] of data.terms) {
    for (let src of aliases) {
      let flags = 'gi';
      const scope = src.match(/@@(\w+)$/);
      if (scope) {
        src = src.slice(0, scope.index);
        if (!new RegExp(data.scopes[scope[1]]).test(here)) continue;
      }
      if (src[0] === '=') { src = src.slice(1); flags = 'g'; }
      rules.push({id, fam, re: new RegExp('(?<![A-Za-z0-9_-])(?:' + src + ')(?![A-Za-z0-9_-])', flags)});
    }
  }
  // Places where a link would break a control, a heading, code or a drawing.
  const skip = 'a,button,h1,h2,h3,h4,h5,h6,code,pre,kbd,samp,svg,canvas,script,style,noscript,textarea,input,select,option,label,summary,nav,footer,' +
    '[role="button"],[role="tab"],[role="option"],[contenteditable="true"],[onclick],[data-no-concept],.katex,.MathJax,mjx-container,.site-bar,.site-footer,.site-gl-pop,.cx-fig,title';
  const sections = [{linked: new Set(), found: new Map()}];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const links = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 1) {
      if (/^(SECTION|ARTICLE|H1|H2|H3)$/.test(n.tagName) && !n.closest('a,button,nav,footer,svg,.cx-fig,summary')) sections.push({linked: new Set(), found: new Map()});
      const id = n.getAttribute('data-concept');
      if (id) sections[sections.length - 1].linked.add(id);
      const href = n.tagName === 'A' ? n.getAttribute('href') : null;
      if (href && n.host === location.host && n.pathname.includes('/concepts/')) links.push(n.href);
      continue;
    }
    const el = n.parentElement;
    if (n.nodeValue.trim().length < 2 || el.closest(skip) || getComputedStyle(el).cursor === 'pointer') continue;
    const card = el.closest('.cx-card');
    const all = [];
    for (const r of rules) {
      r.re.lastIndex = 0;
      let m;
      while ((m = r.re.exec(n.nodeValue))) {
        if (!m[0].length) { r.re.lastIndex++; continue; }
        all.push({at: m.index, end: m.index + m[0].length, r});
      }
    }
    all.sort((a, b) => a.at - b.at || b.end - a.end);
    let end = 0;
    for (const m of all) {
      if (m.at < end) continue;
      end = m.end;
      if (card && card.id === m.r.id) continue;
      sections[sections.length - 1].found.set(m.r.id, n.nodeValue.trim().slice(0, 90));
    }
  }
  const missing = [];
  for (const s of sections) for (const [id, text] of s.found) if (!s.linked.has(id)) missing.push([id, text]);
  const terms = [...new Set([...document.querySelectorAll('a[data-concept]')].map(a => a.dataset.concept))].sort();
  return {missing, links, terms, count: document.querySelectorAll('a.lc-link').length};
}
"""


LAYOUT_WIDTHS = (375, 390, 1280, 1440, 1920, 2560)
DARK_WIDTHS = (390, 1440)

LAYOUT_JS = r"""
async () => {
  const out = [];
  const box = e => e.getBoundingClientRect();
  const cards = [...document.querySelectorAll('.cx-card')];
  if (!cards.length) return ['no concept cards'];
  const widths = cards.map(c => box(c).width);
  if (Math.max(...widths) > Math.min(...widths) * 1.2) out.push('cards have uneven widths');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('page scrolls sideways');
  const seen = new Map();
  for (const card of cards) {
    const id = card.id, fig = card.querySelector('.cx-fig');
    const say = m => out.push(id + ': ' + m);
    const inner = [...card.querySelectorAll('.cx-text > *, .cx-fig > *')];
    const tail = box(card).bottom - Math.max(...inner.map(e => box(e).bottom));
    if (tail > 64) say('empty space of ' + Math.round(tail) + 'px at the bottom of the card');
    const stage = fig.querySelector('.cx-stage'), calc = fig.querySelector('.cx-calc');
    if (!stage || !stage.childElementCount) { say('no visual'); continue; }
    if (/NaN|Infinity|\/ 0(?![.\d])/.test(fig.textContent)) say('NaN, Infinity or division by zero shown');
    const shape = stage.innerHTML.replace(/ (width|height|viewBox|data-[a-z]+|style)="[^"]*"/g, '');
    if (seen.has(shape)) say('same visual as ' + seen.get(shape)); else seen.set(shape, id);
    for (const seg of fig.querySelectorAll('.cx-seg'))
      if (seg.children.length < 2) say('a switch with only one choice');
    for (const now of fig.querySelectorAll('.cx-now')) {
      const n = box(now);
      for (const part of now.parentNode.querySelectorAll('i')) {
        if (!part.textContent) continue;
        const r = document.createRange(); r.selectNodeContents(part);
        const t = r.getBoundingClientRect();
        if (n.left < t.right && t.left < n.right && n.top < t.bottom - 0.5 && t.top < n.bottom - 0.5) say('time marker crosses the label ' + part.textContent);
      }
    }
    for (const cell of fig.querySelectorAll('.cx-cell')) {
      const len = cell.textContent.length;
      if (cell.scrollWidth > cell.clientWidth + 1) say('cell text overflows: ' + cell.textContent);
      if (len > 1 && box(cell).width < 32) say('cell narrower than 32px: ' + cell.textContent);
      if (len > 1 && len <= 5) {
        const r = document.createRange(); r.selectNodeContents(cell);
        if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) say('short cell text wraps: ' + cell.textContent);
      }
    }
    for (const cell of fig.querySelectorAll('.cx-cell.cx-x')) {
      const rgb = c => { const v = c.match(/[\d.]+/g).map(Number); return c.startsWith('color(') ? v.slice(0, 3).map(x => x * 255).concat(v.slice(3)) : v; };
      const lum = c => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => { const x = c[i] / 255; return sum + k * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); }, 0);
      const style = getComputedStyle(cell), under = rgb(getComputedStyle(card).backgroundColor), ink = rgb(style.color);
      const alpha = Number(style.opacity) * (ink.length > 3 ? ink[3] : 1);
      const seen = [0, 1, 2].map(i => ink[i] * alpha + under[i] * (1 - alpha));
      const [hi, lo] = [lum(seen), lum(under)].sort((a, b) => b - a);
      if ((hi + 0.05) / (lo + 0.05) < 4.5) say('faded cell is hard to read: ' + cell.textContent);
    }
    for (const body of fig.querySelectorAll('.cx-cells')) {
      const cells = [...body.children].filter(c => !c.style.gridColumn);
      if (cells.length > 1) {
        const w = cells.map(c => box(c).width);
        if (Math.max(...w) > Math.min(...w) * 1.35) say('cells in one row have uneven widths');
      }
      for (const cell of body.children) {
        const text = cell.firstChild;
        if (!text || text.nodeType !== 3) continue;
        for (const word of text.nodeValue.matchAll(/[A-Za-z0-9.]+/g)) {
          const r = document.createRange();
          r.setStart(text, word.index); r.setEnd(text, word.index + word[0].length);
          if (r.getClientRects().length > 1) say('word split inside a cell: ' + word[0]);
        }
      }
    }
    const rows = [...fig.querySelectorAll('.cx-cells')].filter(b => b.children.length > 1);
    for (const b of rows) {
      const texts = [...b.children].map(c => c.textContent);
      const wrapped = new Set([...b.children].map(c => Math.round(box(c).top))).size > 1;
      if (wrapped && texts.includes('\u2192')) say('a row with arrows is stacked, so the arrows point the wrong way');
      if (wrapped && texts.length <= 4 && texts.every(t => t.length <= 6)) say('a short row of ' + texts.length + ' wraps');
    }
    const odd = fig.textContent.match(/(?<![\d.,])1 (tokens|steps|requests|tries|users|layers|keys|words|chunks|cells|points)/);
    if (odd) say('plural after one: ' + odd[0]);
    const lines = new Map();
    for (const b of rows) {
      const n = new Set([...b.children].map(c => Math.round(box(c).top))).size;
      const key = b.children.length;
      if (lines.has(key) && lines.get(key) !== n) say('rows of the same size wrap differently');
      lines.set(key, n);
    }
    for (const lab of fig.querySelectorAll('.cx-lab')) {
      const r = document.createRange(); r.selectNodeContents(lab);
      if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 2) say('row label wraps to 3 or more lines: ' + lab.textContent);
    }
    for (const seg of fig.querySelectorAll('.cx-tl i'))
      if (seg.scrollWidth > seg.clientWidth + 1 && seg.textContent) say('timeline label clipped: ' + seg.textContent);
    for (const bar of fig.querySelectorAll('.cx-track i')) {
      const share = parseFloat(bar.style.width);
      if (share > 0 && box(bar).width < 3) say('bar too thin to see (' + share.toFixed(2) + '%)');
    }
    const lefts = [...fig.querySelectorAll('.cx-track')].map(e => box(e).left);
    if (lefts.length > 1 && Math.max(...lefts) - Math.min(...lefts) > 4) say('bars in one figure start at different places');
    const ranges = [...fig.querySelectorAll('.cx-range')].map(e => box(e).width);
    if (ranges.length > 1 && Math.max(...ranges) > Math.min(...ranges) * 1.4) say('sliders have uneven widths');
    if (fig.querySelector('.cx-play') && !fig.querySelector('.cx-rhead .cx-play')) say('Play button on a row of its own');
    for (const svg of fig.querySelectorAll('.cx-plot svg')) {
      const [l, t, r, b] = svg.dataset.area.split(' ').map(Number);
      if (svg.dataset.spatial && Math.abs(svg.dataset.ux / svg.dataset.uy - 1) > 0.05) say('x and y units differ on a spatial plot');
      const marks = [...svg.querySelectorAll('circle, line, path.cx-line, rect')].map(e => e.getBBox());
      if (svg.dataset.eq && marks.length) {
        const w = Math.max(...marks.map(m => m.x + m.width)) - Math.min(...marks.map(m => m.x));
        const h = Math.max(...marks.map(m => m.y + m.height)) - Math.min(...marks.map(m => m.y));
        if (w * h < 0.25 * (r - l) * (b - t)) say('drawing covers under a quarter of its plot');
        if (box(svg).width > (b - t) * 2.2) say('square plot stretched wide');
      }
      const solid = e => !e.classList.contains('cx-gh');
      const dots = [...svg.querySelectorAll('circle')].filter(solid);
      const strokes = [...svg.querySelectorAll('line, path.cx-line')].filter(solid);
      const texts = [...svg.querySelectorAll('text')];
      for (const label of texts) {
        const g = label.getBBox();
        const x0 = g.x + 1, x1 = g.x + g.width - 1, y0 = g.y + 2, y1 = g.y + g.height - 2;
        const inside = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
        const onDot = dots.some(c => {
          const cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy');
          return Math.hypot(cx - Math.max(x0, Math.min(cx, x1)), cy - Math.max(y0, Math.min(cy, y1))) < +c.getAttribute('r') - 1;
        });
        const onLine = strokes.some(s => {
          const len = s.getTotalLength();
          for (let d = 0; d <= len; d += 2) { const p = s.getPointAtLength(d); if (inside(p.x, p.y)) return true; }
          return false;
        });
        const onText = texts.some(o => { if (o === label) return false; const k = o.getBBox(); return k.x < x1 && x0 < k.x + k.width && k.y + 2 < y1 && y0 < k.y + k.height - 2; });
        if (onDot || onLine || onText) say('plot label overlaps the drawing: ' + label.textContent);
        if (g.x < -1 || g.x + g.width > svg.viewBox.baseVal.width + 1) say('plot label leaves the plot: ' + label.textContent);
      }
    }
  }
  for (const list of document.querySelectorAll('.cx-fams, .cx-rail')) {
    if (list.scrollWidth <= list.clientWidth + 1) continue;
    if (parseFloat(getComputedStyle(list).paddingRight) < 36) out.push('the faded edge of a scrolling row covers its last item');
    const was = list.scrollLeft;
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    list.scrollLeft = 40; list.dispatchEvent(new Event('scroll')); await frame();
    const moved = getComputedStyle(list);
    if (!/^linear-gradient\(to right, rgba\(0, 0, 0, 0\)/.test(moved.maskImage || moved.webkitMaskImage)) out.push('a scrolled row has no cue on its left edge');
    list.scrollLeft = was; list.dispatchEvent(new Event('scroll')); await frame();
    const style = getComputedStyle(list);
    if ((style.maskImage || style.webkitMaskImage || 'none') === 'none') out.push('a row scrolls sideways with no visible cue');
    const on = list.querySelector('[aria-current="page"]');
    if (on && (box(on).left < box(list).left - 1 || box(on).right > box(list).right + 1)) out.push('the current page pill is out of view');
  }
  return out;
}
"""


async def layout_audit(slugs: list[str], root: Path = ROOT, widths=LAYOUT_WIDTHS, jobs: int = 4) -> list[str]:
    from playwright.async_api import async_playwright

    errors: list[str] = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        sem = asyncio.Semaphore(jobs)

        async def one(slug: str, width: int, scheme: str) -> None:
            async with sem:
                context = await new_context(browser, root, width, scheme)
                page = await context.new_page()
                crashes: list[str] = []
                page.on("pageerror", lambda exc: crashes.append(str(exc)))
                where = f"concepts/{slug}/ at {width}px {scheme}"
                try:
                    await page.goto(f"{check_pages.FAKE_ORIGIN}/concepts/{slug}/index.html", timeout=90000)
                    await page.wait_for_timeout(700)
                    errors.extend(f"{where}: {e}" for e in await page.evaluate(LAYOUT_JS))
                    errors.extend(f"{where}: script error: {e}" for e in crashes)
                except Exception as exc:  # report, do not hide
                    errors.append(f"{where}: {str(exc).splitlines()[0]}")
                finally:
                    await context.close()

        views = [(w, "light") for w in widths] + [(w, "dark") for w in DARK_WIDTHS]
        await asyncio.gather(*(one(s, w, c) for s in slugs for w, c in views))
        await browser.close()
    return sorted(errors)


async def new_context(browser, root: Path, width: int = 1440, scheme: str = "light"):
    """A browser context that serves the repo from disk and blocks everything else."""
    context = await browser.new_context(viewport={"width": width, "height": 900}, color_scheme=scheme, reduced_motion="reduce")

    async def serve(route):
        url = urlsplit(route.request.url)
        if url.netloc != check_pages.FAKE_HOST:
            return await route.abort()
        path = check_pages.resolve_local_file(root, url.path)
        if path is None:
            return await route.fulfill(status=404, body=b"Not Found")
        await route.fulfill(status=200, content_type=check_pages.guess_content_type(path), body=path.read_bytes())

    await context.route("**/*", serve)
    return context


def target_errors(root: Path = ROOT) -> list[str]:
    """Every term must have its anchor on its family page."""
    errors = []
    for slug, _title, _topic, _dek, items in build_concepts.FAMILIES:
        page = root / "concepts" / slug / "index.html"
        text = page.read_text(encoding="utf-8") if page.is_file() else ""
        for tid, *_ in items:
            if f'id="{tid}"' not in text:
                errors.append(f"missing concept target: concepts/{slug}/#{tid}")
    return errors


def link_error(url: str, root: Path = ROOT) -> str | None:
    parsed = urlsplit(url)
    target = check_pages.resolve_local_file(root, parsed.path)
    if target is None:
        return f"missing concept page: {parsed.path}"
    frag = unquote(parsed.fragment)
    if frag and not re.search(rf'id="{re.escape(frag)}"', target.read_text(encoding="utf-8")):
        return f"missing concept anchor: {parsed.path}#{frag}"
    return None


async def audit(pages: list[str], root: Path = ROOT, jobs: int = 6) -> dict[str, dict]:
    from playwright.async_api import async_playwright

    results: dict[str, dict] = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        sem = asyncio.Semaphore(jobs)

        async def one(rel: str) -> None:
            async with sem:
                context = await new_context(browser, root)
                page = await context.new_page()
                try:
                    await page.goto(f"{check_pages.FAKE_ORIGIN}/{quote(rel)}", timeout=90000)
                    await page.wait_for_function("window.LearnConcepts", timeout=15000)
                    await page.wait_for_timeout(900)
                    results[rel] = await page.evaluate(AUDIT_JS)
                except Exception as exc:  # report, do not hide
                    results[rel] = {"error": str(exc).splitlines()[0]}
                finally:
                    await context.close()

        await asyncio.gather(*(one(rel) for rel in pages))
        await browser.close()
    return results


def page_errors(results: dict[str, dict], root: Path = ROOT) -> list[str]:
    errors = []
    for rel, res in sorted(results.items()):
        if "error" in res:
            errors.append(f"{rel}: {res['error']}")
            continue
        errors += [f"{rel}: '{tid}' mentioned without a link near: {text}" for tid, text in res["missing"]]
        errors += [f"{rel}: {e}" for e in sorted({link_error(u, root) or "" for u in res["links"]}) if e]
    return errors


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--pages", action="append", default=[], help="glob of repo-relative HTML paths")
    ap.add_argument("--report", type=Path, help="write the terms linked on each page as JSON")
    args = ap.parse_args(argv)

    errors = build_concepts.problems()
    errors += [f"out of date, run scripts/build_concepts.py: {path}"
               for path, text in build_concepts.outputs().items()
               if build_concepts.read(path).replace("\r\n", "\n") != text]
    errors += target_errors()
    pages = [rel for rel, _path, _styles in check_pages.discover_pages(args.pages, ROOT)
             if not rel.startswith(EXCLUDED)]
    results = asyncio.run(audit(pages))
    errors += page_errors(results)
    if not args.pages:
        errors += asyncio.run(layout_audit([family[0] for family in build_concepts.FAMILIES]))
    if args.report:
        args.report.write_text(json.dumps(results, indent=1), encoding="utf-8")

    if errors:
        print(f"FAILED: {len(errors)} issue(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    links = sum(r.get("count", 0) for r in results.values())
    print(f"OK: {len(pages)} pages, {links} term links, every mentioned term linked, concept layouts clean.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
