#!/usr/bin/env python3
"""Fail when a known metric or algorithm appears on a page without a link to its concept.

1. Generated concept files are up to date and every term has a visual.
2. Every concept target (family page + anchor) exists.
3. In a rendered browser, every section that mentions a term links to it, and
   every link into concepts/ resolves.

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
      rules.push({id, fam, re: new RegExp('(?<![A-Za-z0-9_-])(?:' + src + ')(?![A-Za-z0-9_])', flags)});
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
                context = await browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")

                async def serve(route):
                    url = urlsplit(route.request.url)
                    if url.netloc != check_pages.FAKE_HOST:
                        return await route.abort()
                    path = check_pages.resolve_local_file(root, url.path)
                    if path is None:
                        return await route.fulfill(status=404, body=b"Not Found")
                    await route.fulfill(status=200, content_type=check_pages.guess_content_type(path),
                                        body=path.read_bytes())

                await context.route("**/*", serve)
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
    if args.report:
        args.report.write_text(json.dumps(results, indent=1), encoding="utf-8")

    if errors:
        print(f"FAILED: {len(errors)} issue(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    links = sum(r.get("count", 0) for r in results.values())
    print(f"OK: {len(pages)} pages, {links} term links, every mentioned term linked.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
