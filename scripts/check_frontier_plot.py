#!/usr/bin/env python3
"""Check review invariants for the frontier LLMs interactive plot.

Uses Python standard library only. Exits with status 0 when clean, 1 on failure.
"""

from __future__ import annotations

import re
import sys
from html.parser import HTMLParser
from pathlib import Path

DEFAULT_PAGE = (
    Path(__file__).resolve().parent.parent
    / "blog"
    / "2026-07-13-open-source-vs-paid-frontier-llms"
    / "interactive.html"
)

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
BLOCK_TAGS = frozenset({"p", "div", "br", "li"})
TRACKED_CLASSES = frozenset({"eyebrow", "lede", "snapshot-note", "glossary", "foot"})

GLOSSARY_TERMS = (
    ("Intelligence Index", re.compile(r"\bintelligence\s+index\b", re.IGNORECASE)),
    ("cost per task", re.compile(r"\bcost\s+per\s+task\b", re.IGNORECASE)),
    ("open weight", re.compile(r"\bopen[\s-]+weight\b", re.IGNORECASE)),
    ("frontier line", re.compile(r"\bfrontier\s+line\b", re.IGNORECASE)),
)

MONTH_NAMES = {
    "jan": 1,
    "january": 1,
    "feb": 2,
    "february": 2,
    "mar": 3,
    "march": 3,
    "apr": 4,
    "april": 4,
    "may": 5,
    "jun": 6,
    "june": 6,
    "jul": 7,
    "july": 7,
    "aug": 8,
    "august": 8,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "oct": 10,
    "october": 10,
    "nov": 11,
    "november": 11,
    "dec": 12,
    "december": 12,
}
_MONTH_RE = "|".join(sorted(MONTH_NAMES, key=len, reverse=True))
DATE_RE = re.compile(rf"\b(\d{{1,2}})\s+({_MONTH_RE})\.?\s+(\d{{4}})\b", re.IGNORECASE)
MONTH_YEAR_RE = re.compile(rf"\b({_MONTH_RE})\.?\s+(\d{{4}})\b", re.IGNORECASE)
MODELS_HEADER_RE = re.compile(r"/\*((?:(?!\*/).)*)\*/\s*const\s+MODELS\s*=", re.DOTALL)
UNROUNDED_RE = re.compile(r"\bunrounded\s+index\s+values\b", re.IGNORECASE)
LEFT_OUT_RE = re.compile(
    r"^\s*(?:note:\s*)?(.+?)\s+(?:lack(?:s)?\s+.+?(?:,?\s+and|,?\s+so\s+(?:it|they))\s+)?(?:is|are)(?:\s+also)?\s+left\s+out\b",
    re.IGNORECASE,
)


class PageParser(HTMLParser):
    """Collect tracked elements, mode button labels, and takeaway/panel order."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.seq = 0
        self.takeaway_seqs: list[int] = []
        self.panel_seqs: list[int] = []
        self.elements: dict[str, list[str]] = {cls: [] for cls in TRACKED_CLASSES}
        self.mode_labels: list[str] = []
        self.stack: list[tuple[str, set[str], list[str]]] = []

    def _record_order(self, classes: set[str], attrs: dict[str, str]) -> None:
        self.seq += 1
        if "takeaway" in classes or attrs.get("id") == "takeaway":
            self.takeaway_seqs.append(self.seq)
        if "panel" in classes:
            self.panel_seqs.append(self.seq)

    def _add_block_space(self) -> None:
        for _, tracked, buf in self.stack:
            if tracked and buf:
                buf.append(" ")

    def _finalize(self, frame: tuple[str, set[str], list[str]]) -> None:
        _, tracked, buf = frame
        if not tracked:
            return
        text = " ".join("".join(buf).split())
        for key in tracked:
            if key == "__mode__":
                self.mode_labels.append(text)
            else:
                self.elements[key].append(text)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attrs_dict = {k.lower(): (v or "") for k, v in attrs if k}
        classes = set(attrs_dict.get("class", "").split())
        if tag in BLOCK_TAGS:
            self._add_block_space()
        self._record_order(classes, attrs_dict)
        if tag in VOID_TAGS:
            return
        tracked = set(classes & TRACKED_CLASSES)
        if tag == "button" and "data-mode" in attrs_dict:
            tracked.add("__mode__")
        self.stack.append((tag, tracked, []))

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attrs_dict = {k.lower(): (v or "") for k, v in attrs if k}
        classes = set(attrs_dict.get("class", "").split())
        if tag in BLOCK_TAGS:
            self._add_block_space()
        self._record_order(classes, attrs_dict)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in VOID_TAGS:
            return
        for idx in range(len(self.stack) - 1, -1, -1):
            if self.stack[idx][0] == tag:
                for frame in reversed(self.stack[idx:]):
                    self._finalize(frame)
                del self.stack[idx:]
                break

    def handle_data(self, data: str) -> None:
        if any(frame[0] in ("script", "style") for frame in self.stack):
            return
        for _, tracked, buf in self.stack:
            if tracked:
                buf.append(data)

    def finish(self) -> None:
        self.close()
        for frame in reversed(self.stack):
            self._finalize(frame)
        self.stack.clear()


def parse_dates(text: str) -> list[tuple[tuple[int, int, int], str]]:
    """Return normalized (day, month, year) tuples and raw matches."""
    return [
        ((int(m.group(1)), MONTH_NAMES[m.group(2).lower()], int(m.group(3))), m.group(0))
        for m in DATE_RE.finditer(text)
    ]


def extract_models_array(html: str) -> str | None:
    """Return the body inside `const MODELS = [ ... ]`, handling strings and comments."""
    match = re.search(r"\bconst\s+MODELS\s*=\s*\[", html)
    if not match:
        return None
    i = match.end()
    start = i
    depth = 1
    in_str: str | None = None
    escape = False
    n = len(html)
    while i < n and depth > 0:
        ch = html[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
        elif ch in ('"', "'", "`"):
            in_str = ch
        elif ch == "/" and i + 1 < n and html[i + 1] == "/":
            nl = html.find("\n", i + 2)
            i = n if nl == -1 else nl
        elif ch == "/" and i + 1 < n and html[i + 1] == "*":
            end = html.find("*/", i + 2)
            i = n if end == -1 else end + 1
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return html[start:i]
        i += 1
    return None


def parse_models(body: str) -> list[tuple[str, str]]:
    """Return (name, slug) pairs for each object literal in the MODELS array body."""
    entries: list[tuple[str, str]] = []
    for match in re.finditer(r"\{([^{}]*)\}", body):
        obj = match.group(1)
        name_m = re.search(r'\bname\s*:\s*(["\'])(.*?)\1', obj)
        slug_m = re.search(r'\bslug\s*:\s*(["\'])(.*?)\1', obj)
        name = name_m.group(2).strip() if name_m else ""
        slug = slug_m.group(2).strip() if slug_m else ""
        entries.append((name, slug))
    return entries


def mode_label_in_footnote(label: str, foot_text: str) -> bool:
    """Check whether a data-mode button label appears as a mode name in the footnote."""
    escaped = re.escape(label)
    if label.lower() == "intelligence":
        pattern = rf"(?<!\w){escaped}(?!\s+Index\b)"
    else:
        pattern = rf"(?<!\w){escaped}(?!\w)"
    return re.search(pattern, foot_text, re.IGNORECASE) is not None


def extract_left_out_models(foot_text: str) -> list[str]:
    """Extract model names described as left out in the footnote."""
    names: list[str] = []
    for clause in re.split(r";|\.(?=\s|$)", foot_text):
        match = LEFT_OUT_RE.search(clause)
        if not match:
            continue
        raw = re.split(r"\s*,\s*(?:and\s+)?|\s+and\s+", match.group(1).strip())
        names.extend(" ".join(part.split()) for part in raw if part.strip())
    return names


def norm_name(name: str) -> str:
    return " ".join(name.lower().split())


def check_html(html: str) -> list[str]:
    """Run all six review checks and return a list of failure descriptions."""
    parser = PageParser()
    parser.feed(html)
    parser.finish()

    errors: list[str] = []

    lede_text = " ".join(parser.elements["lede"]).strip() if parser.elements["lede"] else None
    snapshot_text = (
        " ".join(parser.elements["snapshot-note"]).strip()
        if parser.elements["snapshot-note"]
        else None
    )
    foot_text = " ".join(parser.elements["foot"]).strip() if parser.elements["foot"] else None
    eyebrow_text = (
        " ".join(parser.elements["eyebrow"]).strip() if parser.elements["eyebrow"] else None
    )
    glossary_text = (
        " ".join(parser.elements["glossary"]).strip() if parser.elements["glossary"] else None
    )
    header_m = MODELS_HEADER_RE.search(html)
    header_text = header_m.group(1) if header_m else None

    # 1. Read dates match across lede, snapshot-note, footnote, MODELS header, and eyebrow.
    date_sources = (
        ("lede", lede_text),
        ("snapshot-note", snapshot_text),
        ("footnote", foot_text),
        ("MODELS comment header", header_text),
    )
    found_dates: dict[str, list[tuple[tuple[int, int, int], str]]] = {}
    all_dates: set[tuple[int, int, int]] = set()
    for place, text in date_sources:
        if text is None:
            errors.append(f"Date check: missing {place}.")
            continue
        matches = parse_dates(text)
        if not matches:
            errors.append(f"Date check: no read date (e.g. 29 Dec 2026) found in {place}.")
            continue
        found_dates[place] = matches
        all_dates.update(norm for norm, _ in matches)

    if len(all_dates) > 1:
        detail = ", ".join(
            f"{place}={', '.join(raw for _, raw in found_dates[place])}"
            for place in found_dates
        )
        errors.append(f"Date check: read dates do not match ({detail}).")

    if not eyebrow_text:
        errors.append("Date check: missing eyebrow element.")
    else:
        eyebrow_matches = [
            ((MONTH_NAMES[m.group(1).lower()], int(m.group(2))), m.group(0))
            for m in MONTH_YEAR_RE.finditer(eyebrow_text)
        ]
        if not eyebrow_matches:
            errors.append("Date check: eyebrow is missing a month and year.")
        elif len(all_dates) == 1:
            _, exp_month, exp_year = next(iter(all_dates))
            if {pair for pair, _ in eyebrow_matches} != {(exp_month, exp_year)}:
                raw_eyebrow = ", ".join(raw for _, raw in eyebrow_matches)
                raw_date = next(iter(found_dates.values()))[0][1]
                errors.append(
                    f"Date check: eyebrow month/year ({raw_eyebrow}) does not match read date ({raw_date})."
                )

    # 2. Takeaway exists once and comes before the chart panel.
    if len(parser.takeaway_seqs) != 1:
        errors.append(
            f"Takeaway check: expected 1 takeaway element, found {len(parser.takeaway_seqs)}."
        )
    if not parser.panel_seqs:
        errors.append("Takeaway check: missing chart panel (.panel).")
    elif parser.takeaway_seqs and parser.takeaway_seqs[0] >= parser.panel_seqs[0]:
        errors.append("Takeaway check: takeaway element must come before the chart panel.")

    # 3. Snapshot-note and glossary exist, and glossary explains the four required terms.
    if not snapshot_text:
        errors.append("Glossary/note check: snapshot-note is missing or empty.")
    if not glossary_text:
        errors.append("Glossary/note check: glossary is missing or empty.")
    else:
        missing_terms = [
            label for label, pat in GLOSSARY_TERMS if not pat.search(glossary_text)
        ]
        if missing_terms:
            errors.append(
                f"Glossary/note check: glossary is missing term(s): {', '.join(missing_terms)}."
            )

    # 4. Footnote names both vertical axis modes and mentions unrounded Index values.
    if len(parser.mode_labels) != 2:
        errors.append(
            f"Footnote check: expected 2 data-mode button labels, found {len(parser.mode_labels)}."
        )
    if not foot_text:
        errors.append("Footnote check: footnote (.foot) is missing or empty.")
    else:
        for label in parser.mode_labels:
            if not mode_label_in_footnote(label, foot_text):
                errors.append(
                    f"Footnote check: footnote does not name vertical axis mode {label!r}."
                )
        if not UNROUNDED_RE.search(foot_text):
            errors.append(
                "Footnote check: footnote does not state that the omission rule uses unrounded Index values."
            )

    # 5. Every MODELS entry has a non-empty slug, and names and slugs are unique.
    body = extract_models_array(html)
    model_names: set[str] = set()
    if body is None:
        errors.append("MODELS check: could not locate const MODELS = [...] array.")
    else:
        models = parse_models(body)
        if not models:
            errors.append("MODELS check: MODELS array has no entries.")
        seen_names: dict[str, str] = {}
        seen_slugs: dict[str, str] = {}
        for idx, (name, slug) in enumerate(models, start=1):
            label = name or f"entry #{idx}"
            if not name:
                errors.append(f"MODELS check: entry #{idx} is missing a non-empty name.")
            else:
                key = norm_name(name)
                if key in seen_names:
                    errors.append(
                        f"MODELS check: duplicate model name {name!r} (already seen as {seen_names[key]!r})."
                    )
                else:
                    seen_names[key] = name
                model_names.add(key)
            if not slug:
                errors.append(f"MODELS check: {label!r} is missing a non-empty slug.")
            else:
                skey = slug.lower()
                if skey in seen_slugs:
                    errors.append(
                        f"MODELS check: duplicate slug {slug!r} on {label!r} (already seen as {seen_slugs[skey]!r})."
                    )
                else:
                    seen_slugs[skey] = slug

    # 6. No model named in the footnote as left out appears in MODELS.
    if foot_text and model_names:
        for omitted in extract_left_out_models(foot_text):
            if norm_name(omitted) in model_names:
                errors.append(
                    f"Left-out check: {omitted!r} is named as left out in the footnote but appears in MODELS."
                )

    return errors


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) > 1:
        print("Usage: check_frontier_plot.py [path/to/interactive.html]", file=sys.stderr)
        return 1
    page_path = Path(args[0]) if args else DEFAULT_PAGE
    if not page_path.is_file():
        print(f"FAILED: file not found: {page_path}", file=sys.stderr)
        return 1

    errors = check_html(page_path.read_text(encoding="utf-8", errors="replace"))
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"OK: {page_path} passed all checks.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
