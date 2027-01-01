#!/usr/bin/env python3
"""Verify relative HTML links/anchors, catalog.json targets, page folder coverage, and frontier plot checks.

Uses Python standard library only. Exits with status 1 if any check fails.
"""

from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent

SKIP_DIRS = {
    ".git",
    "__pycache__",
    "node_modules",
    "_ref",
    "_audit",  # gitignored review scratch: downloaded sources, never published
    "_template",
    "_templates",
}

CONTENT_SECTIONS = ("explainers", "notebooks", "3d", "system-design", "tools", "blog", "concepts")
CATALOG_SECTIONS = ("explainers", "notebooks", "3d", "systemDesign", "tools", "blog", "concepts", "interview", "sites")

FRONTIER_PLOT_REL_PATH = (
    Path("blog") / "2026-07-13-open-source-vs-paid-frontier-llms" / "interactive.html"
)

# Hash fragments handled dynamically in client-side JS rather than static id="..." targets.
JS_HASH_ROUTES: dict[str, tuple[re.Pattern[str], ...]] = {
    "3d/matmul-cube-3d/index.html": (re.compile(r"^step-\d+$"),),
    "3d/transformer/index.html": (re.compile(r"^(?:step-\d+|part-[\w-]+)$"),),
    "interview/course.html": (re.compile(r"^[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)?$"),),
}


class LinkCollector(HTMLParser):
    """Collect element IDs/anchor names and href/src attributes from HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: set[str] = set()
        self.refs: list[tuple[int, str, str, bool]] = []
        self.redirect: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._record(tag, attrs)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._record(tag, attrs)

    def _record(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attr_map = {k.lower(): v for k, v in attrs if k}
        el_id = attr_map.get("id")
        if el_id:
            self.ids.add(el_id)
        if tag == "a":
            name = attr_map.get("name")
            if name:
                self.ids.add(name)

        line = self.getpos()[0]
        if tag == "meta" and (attr_map.get("http-equiv") or "").lower() == "refresh":
            match = re.search(r";\s*url\s*=\s*(.+)$", attr_map.get("content") or "", re.I)
            if match:
                self.redirect = match[1].strip().strip("\"'")
                self.refs.append((line, "refresh", self.redirect, False))
        is_js_route = "data-js-route" in attr_map
        if tag in ("a", "area", "link") and attr_map.get("href") is not None:
            self.refs.append((line, "href", attr_map["href"] or "", is_js_route))
        if (
            tag in ("script", "img", "source", "iframe", "video", "audio", "embed", "track")
            and attr_map.get("src") is not None
        ):
            self.refs.append((line, "src", attr_map["src"] or "", is_js_route))


def iter_html_files() -> list[Path]:
    """Return all content HTML files in the repository, excluding skipped dirs."""
    files: list[Path] = []
    for path in sorted(ROOT.rglob("*.html")):
        rel_parts = path.relative_to(ROOT).parts
        if any(part in SKIP_DIRS or part.startswith(".") for part in rel_parts):
            continue
        files.append(path)
    return files


def parse_html(path: Path, cache: dict[Path, LinkCollector]) -> LinkCollector:
    """Parse an HTML file once and cache its IDs and link references."""
    resolved = path.resolve()
    if resolved not in cache:
        collector = LinkCollector()
        collector.feed(resolved.read_text(encoding="utf-8", errors="replace"))
        collector.close()
        cache[resolved] = collector
    return cache[resolved]


def resolve_local_target(base_dir: Path, raw_path: str) -> tuple[Path | None, str | None]:
    """Resolve a relative URL path to a file on disk, returning (target, error)."""
    if raw_path.startswith("/"):
        return None, f"root-absolute path is disallowed under /learn/: {raw_path!r}"

    clean = unquote(raw_path)
    candidate = (base_dir / clean).resolve() if clean else base_dir.resolve()

    if candidate != ROOT and ROOT not in candidate.parents:
        return None, f"path escapes repository root: {raw_path!r}"

    if candidate.is_dir():
        index_file = candidate / "index.html"
        if index_file.is_file():
            return index_file, None
        return None, f"directory target missing index.html: {raw_path!r}"

    if candidate.is_file():
        return candidate, None

    return None, f"missing target file: {raw_path!r}"


def is_js_hash_route(target_html: Path, frag: str) -> bool:
    """Return True if target_html handles frag dynamically via client-side routing."""
    rel_tgt = target_html.relative_to(ROOT).as_posix()
    patterns = JS_HASH_ROUTES.get(rel_tgt, ())
    return any(pat.match(frag) or pat.match(unquote(frag)) for pat in patterns)


def follow_redirects(
    target: Path, fragment: str, cache: dict[Path, LinkCollector]
) -> tuple[Path, str, str | None]:
    """Resolve local refresh stubs, retaining incoming bookmark fragments."""
    seen: set[Path] = set()
    while target.suffix.lower() in (".html", ".htm"):
        target = target.resolve()
        if target in seen:
            return target, fragment, "redirect cycle"
        seen.add(target)
        redirect = parse_html(target, cache).redirect
        if not redirect:
            break
        parsed = urlsplit(redirect)
        if parsed.scheme or parsed.netloc:
            return target, fragment, "cannot validate external redirect target"
        next_target, err = resolve_local_target(target.parent, parsed.path)
        if err or next_target is None:
            return target, fragment, err
        fragment = fragment or parsed.fragment
        target = next_target
    return target, fragment, None


def check_html_links(html_files: list[Path], cache: dict[Path, LinkCollector]) -> list[str]:
    """Verify every relative href, src, and local #anchor in all HTML files."""
    errors: list[str] = []
    for html_path in html_files:
        parse_html(html_path, cache)

    for html_path in html_files:
        rel_src = html_path.relative_to(ROOT).as_posix()
        collector = parse_html(html_path, cache)
        for line, attr, raw_url, is_js_route in collector.refs:
            url = raw_url.strip()
            if not url:
                continue

            parsed = urlsplit(url)
            if parsed.scheme or parsed.netloc:
                continue

            if not parsed.path:
                target_file = html_path.resolve()
            else:
                target_file, err = resolve_local_target(html_path.parent, parsed.path)
                if err:
                    errors.append(f"{rel_src}:{line}: {attr}={raw_url!r} -> {err}")
                    continue

            if target_file is not None and target_file.suffix.lower() in (".html", ".htm"):
                target_file, frag, err = follow_redirects(target_file, parsed.fragment, cache)
                if err:
                    errors.append(f"{rel_src}:{line}: {attr}={raw_url!r} -> {err}")
                    continue
                if not frag:
                    continue
                if frag.lower() == "top" or is_js_route or is_js_hash_route(target_file, frag):
                    continue
                target_ids = parse_html(target_file, cache).ids
                if frag not in target_ids and unquote(frag) not in target_ids:
                    rel_tgt = target_file.relative_to(ROOT).as_posix()
                    errors.append(
                        f"{rel_src}:{line}: {attr}={raw_url!r} -> anchor #{frag} not found in {rel_tgt}"
                    )

    return errors


def check_catalog() -> tuple[list[str], set[Path]]:
    """Verify every catalog.json entry resolves cleanly, has no duplicates, and collect covered folders."""
    errors: list[str] = []
    covered_dirs: set[Path] = set()
    seen_targets: dict[str, str] = {}
    catalog_path = ROOT / "catalog.json"

    if not catalog_path.is_file():
        return ["catalog.json is missing"], covered_dirs

    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"catalog.json is invalid JSON: {exc}"], covered_dirs

    for section in CATALOG_SECTIONS:
        entries = catalog.get(section, [])
        if not isinstance(entries, list):
            errors.append(f"catalog.json section {section!r} must be a list")
            continue
        for idx, entry in enumerate(entries):
            if not isinstance(entry, dict):
                errors.append(f"catalog.json {section}[{idx}] must be an object")
                continue
            raw_path = str(entry.get("path", "")).strip()
            if not raw_path:
                errors.append(f"catalog.json {section}[{idx}] is missing 'path'")
                continue

            loc = f"{section}[{idx}]"
            parsed = urlsplit(raw_path)
            if parsed.scheme in ("http", "https"):
                if not entry.get("external"):
                    errors.append(
                        f"catalog.json {loc} uses external URL {raw_path!r} without external=true"
                    )
                norm_ext = raw_path.rstrip("/")
                if norm_ext in seen_targets:
                    errors.append(
                        f"catalog.json {loc} duplicates path {raw_path!r} (first seen at {seen_targets[norm_ext]})"
                    )
                else:
                    seen_targets[norm_ext] = loc
                continue

            target_file, err = resolve_local_target(ROOT, parsed.path)
            if err or target_file is None:
                errors.append(f"catalog.json {loc} path={raw_path!r} -> {err}")
                continue

            target_key = target_file.relative_to(ROOT).as_posix()
            if parse_html(target_file, {}).redirect:
                errors.append(f"catalog.json {loc} points to a redirect stub: {raw_path!r}")
            if parsed.fragment:
                target_key = f"{target_key}#{parsed.fragment}"
            if target_key in seen_targets:
                errors.append(
                    f"catalog.json {loc} duplicates path {raw_path!r} (first seen at {seen_targets[target_key]})"
                )
            else:
                seen_targets[target_key] = loc

            covered_dirs.add(target_file.parent.resolve())

    return errors, covered_dirs


def check_folder_coverage(covered_dirs: set[Path]) -> list[str]:
    """Verify every page folder under the content sections appears in catalog.json."""
    errors: list[str] = []
    for section in CONTENT_SECTIONS:
        section_dir = ROOT / section
        if not section_dir.is_dir():
            errors.append(f"Expected content directory missing: {section}/")
            continue

        for index_file in sorted(section_dir.rglob("index.html")):
            rel = index_file.relative_to(ROOT)
            parts = rel.parts
            if any(part in SKIP_DIRS or part.startswith(".") or part == "assets" for part in parts):
                continue
            # Section and moved-page redirect stubs are aliases, not catalog items.
            if len(parts) == 2 or parse_html(index_file, {}).redirect:
                continue

            page_dir = index_file.parent.resolve()
            # A deep-dive sub-page of a catalogued system design is covered by its
            # parent entry as long as the parent page links to it.
            if (
                page_dir not in covered_dirs
                and parts[0] == "system-design"
                and page_dir.parent in covered_dirs
                and f'href="./{page_dir.name}/"' in (page_dir.parent / "index.html").read_text(encoding="utf-8")
            ):
                continue
            if page_dir not in covered_dirs:
                errors.append(
                    f"Page folder missing from catalog.json: {page_dir.relative_to(ROOT).as_posix()}/"
                )

    return errors


def check_search_index(cache: dict[Path, LinkCollector]) -> list[str]:
    """If search-index.json exists, verify every path and fragment resolves."""
    errors: list[str] = []
    idx_path = ROOT / "search-index.json"
    if not idx_path.is_file():
        return errors

    try:
        items = json.loads(idx_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"search-index.json is invalid JSON: {exc}"]

    if not isinstance(items, list):
        return ["search-index.json root value must be a list"]

    for i, item in enumerate(items):
        if not isinstance(item, dict) or not item.get("path"):
            continue
        raw_path = str(item["path"]).strip()
        parsed = urlsplit(raw_path)
        if parsed.scheme or parsed.netloc:
            continue
        target_file, err = resolve_local_target(ROOT, parsed.path)
        if err or target_file is None:
            errors.append(f"search-index.json[{i}] path={raw_path!r} -> {err}")
            continue
        if target_file.suffix.lower() in (".html", ".htm"):
            frag = str(item.get("id") or parsed.fragment or "")
            target_file, frag, err = follow_redirects(target_file, frag, cache)
            if err:
                errors.append(f"search-index.json[{i}] path={raw_path!r} -> {err}")
                continue
            if not frag or is_js_hash_route(target_file, frag):
                continue
            target_ids = parse_html(target_file, cache).ids
            if frag not in target_ids and unquote(frag) not in target_ids:
                rel_tgt = target_file.relative_to(ROOT).as_posix()
                errors.append(
                    f"search-index.json[{i}] path={raw_path!r} -> anchor #{frag} not found in {rel_tgt}"
                )

    return errors


def check_frontier_plot_page() -> list[str]:
    """If the frontier LLMs interactive plot exists, run its review invariant checks."""
    page_path = ROOT / FRONTIER_PLOT_REL_PATH
    if not page_path.is_file():
        return []

    scripts_dir = str(Path(__file__).resolve().parent)
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    import check_frontier_plot

    rel_path = FRONTIER_PLOT_REL_PATH.as_posix()
    try:
        html = page_path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return [f"{rel_path}: could not read file: {exc}"]

    return [f"{rel_path}: {err}" for err in check_frontier_plot.check_html(html)]


# Claims a review proved wrong; each must never come back. (page, pattern, why)
STALE_CLAIMS = (
    ("explainers/vllm-model-chooser-visualized/index.html",
     r"CLI\s+default\s+(is\s+)?(<b>)?0\.90",
     "vLLM's default is 0.92 up to 0.33 and 1.0 from 0.34 (vllm/config/cache.py)"),
    ("explainers/llm-training-visualized/index.html",
     r"fast\s+single-GPU\s+(<a[^>]*>)?LoRA",
     "Unsloth also supports multi-GPU training"),
    ("explainers/rag-visualized/index.html",
     r"every score computed live",
     "reranker scores, latencies and quality curves on the page are illustrative"),
)


def check_stale_claims() -> list[str]:
    errors = []
    for rel, pattern, why in STALE_CLAIMS:
        path = ROOT / rel
        if path.exists() and re.search(pattern, path.read_text(encoding="utf-8"), re.I):
            errors.append(f"{rel}: claim matching {pattern!r} is back: {why}")
    return errors


def main() -> int:
    cache: dict[Path, LinkCollector] = {}
    html_files = iter_html_files()

    errors: list[str] = []
    errors.extend(check_html_links(html_files, cache))

    catalog_errors, covered_dirs = check_catalog()
    errors.extend(catalog_errors)
    errors.extend(check_folder_coverage(covered_dirs))
    errors.extend(check_search_index(cache))
    errors.extend(check_frontier_plot_page())
    errors.extend(check_stale_claims())

    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"OK: checked {len(html_files)} HTML files and {len(covered_dirs)} catalog destinations.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
