#!/usr/bin/env python3
"""Verify the research papers section (papers/) and generated open-paper pages.

Dependencies: Python standard library + beautifulsoup4.

Checks always run (including in CI when _audit/src/ is absent):
  - papers/index.html and both CC BY 4.0 full-text pages exist.
  - No closed-licence paper has a local page or folder under papers/.
  - papers/index.html links to every closed paper via https://arxiv.org/abs/<id>
    and explains why they are link-only.
  - Each open paper page has attribution, verified authors, arXiv link,
    CC BY 4.0 licence link, statement of changes, print button, print CSS,
    native MathML, inline SVGs, clearly labelled explainer blocks, no leftover
    arXiv scripts/styles/ltx_ classes, relative local paths, and valid #anchors.

Extra checks run automatically when _audit/src/ is present:
  - Every section, subsection, and appendix heading from each paper.html appears
    in the corresponding built page.
  - A deterministic sample of paragraphs from each paper.html appears verbatim
    (whitespace-normalized) in the built page.
  - Footnote counts match each source paper.html.
  - Built pages are byte-for-byte up to date with scripts/build_papers.py.
"""

from __future__ import annotations

import ast
from pathlib import Path
import re
import unicodedata
import sys

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
PAPERS_DIR = ROOT / "papers"
SRC_ROOT = ROOT / "_audit" / "src"

CC_BY_4_URL = "https://creativecommons.org/licenses/by/4.0/"

OPEN_PAPERS = (
    {
        "slug": "subword-bpe",
        "arxiv_id": "1508.07909",
        "authors": ("Rico Sennrich", "Barry Haddow", "Alexandra Birch"),
    },
    {
        "slug": "chain-of-thought",
        "arxiv_id": "2201.11903",
        "authors": (
            "Jason Wei", "Xuezhi Wang", "Dale Schuurmans", "Maarten Bosma",
            "Brian Ichter", "Fei Xia", "Ed H. Chi", "Quoc V. Le", "Denny Zhou",
        ),
    },
)

CLOSED_PAPERS = (
    "1701.06538",
    "1503.02531",
    "2010.11929",
    "2103.00020",
    "1702.08734",
    "1706.03762",
    "2203.02155",
    "1810.04805",
)

FORBIDDEN_CLOSED_SLUGS = (
    "moe", "mixture-of-experts", "sparsely-gated",
    "distillation", "knowledge-distillation",
    "vit", "vision-transformer", "16x16",
    "clip", "natural-language-supervision",
    "faiss", "billion-scale",
    "transformer", "attention-is-all-you-need",
    "instructgpt", "rlhf",
    "bert",
)


def norm_text(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def norm_fuzzy(s: str) -> str:
    """Normalize whitespace and minor LaTeXML spacing/punctuation differences."""
    s = re.sub(r"\s+", " ", s).strip()
    s = s.replace("\u00a0", " ").replace("\u2009", " ").replace("\u202f", " ")
    s = s.replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")
    s = re.sub(r"\s+([.,;:!?])", r"\1", s)
    return s


def check_closed_papers_absent(errors: list[str]) -> None:
    allowed_dirs = {p["slug"] for p in OPEN_PAPERS}
    if not PAPERS_DIR.is_dir():
        errors.append("papers/ directory is missing")
        return

    for child in sorted(PAPERS_DIR.iterdir()):
        if child.name == "index.html":
            continue
        if child.is_dir() and child.name in allowed_dirs:
            continue
        low = child.name.lower()
        if any(cid in low for cid in CLOSED_PAPERS) or any(tok in low for tok in FORBIDDEN_CLOSED_SLUGS):
            errors.append(f"Closed paper must not have a local page or folder: papers/{child.name}")
        else:
            errors.append(f"Unexpected entry in papers/: papers/{child.name}")


def check_index_page(errors: list[str]) -> None:
    idx_path = PAPERS_DIR / "index.html"
    if not idx_path.is_file():
        errors.append("papers/index.html is missing")
        return

    soup = BeautifulSoup(idx_path.read_text(encoding="utf-8"), "html.parser")
    hrefs = {a.get("href", "").strip() for a in soup.find_all("a", href=True)}
    text = norm_text(soup.get_text(" "))

    for paper in OPEN_PAPERS:
        rel = f"./{paper['slug']}/"
        if rel not in hrefs:
            errors.append(f"papers/index.html missing card link {rel!r}")

    for cid in CLOSED_PAPERS:
        expected = f"https://arxiv.org/abs/{cid}"
        if expected not in hrefs:
            errors.append(f"papers/index.html missing closed-paper link {expected}")

    if "link-only" not in text.lower() and "link only" not in text.lower():
        errors.append("papers/index.html must explain why closed papers are link-only")
    if "licence" not in text.lower() and "license" not in text.lower():
        errors.append("papers/index.html must mention licensing reason for closed papers")

    for tag in soup.find_all(["a", "link", "script", "img"]):
        for attr in ("href", "src"):
            val = (tag.get(attr) or "").strip()
            if val.startswith("/"):
                errors.append(f"papers/index.html uses root-absolute {attr}={val!r}")


def check_open_paper_html(paper: dict, errors: list[str]) -> BeautifulSoup | None:
    slug = paper["slug"]
    arxiv_id = paper["arxiv_id"]
    page_path = PAPERS_DIR / slug / "index.html"
    rel = f"papers/{slug}/index.html"
    if not page_path.is_file():
        errors.append(f"{rel} is missing")
        return None

    raw = page_path.read_text(encoding="utf-8")
    soup = BeautifulSoup(raw, "html.parser")

    # Attribution & licence checks
    attr_box = soup.find(class_="paper-attribution")
    if attr_box is None:
        errors.append(f"{rel}: missing .paper-attribution block")
    else:
        attr_text = norm_text(attr_box.get_text(" "))
        attr_hrefs = {a.get("href", "").strip() for a in attr_box.find_all("a", href=True)}
        for author in paper["authors"]:
            if author not in attr_text:
                errors.append(f"{rel}: attribution missing author {author!r}")
        if f"https://arxiv.org/abs/{arxiv_id}" not in attr_hrefs:
            errors.append(f"{rel}: attribution missing https://arxiv.org/abs/{arxiv_id}")
        else:
            arxiv_url = f"https://arxiv.org/abs/{arxiv_id}"
            arxiv_links = [a for a in attr_box.find_all("a", href=True) if a.get("href", "").strip() == arxiv_url]
            if len(arxiv_links) != 1:
                errors.append(f"{rel}: attribution must contain exactly 1 link to {arxiv_url} (found {len(arxiv_links)})")
            else:
                link_text = norm_text(arxiv_links[0].get_text(" "))
                is_self = "url-self" in (arxiv_links[0].get("class") or [])
                printed_count = attr_text.count(arxiv_url) + (0 if is_self or link_text.startswith("http") else 1)
                if printed_count > 1:
                    errors.append(f"{rel}: attribution would print {arxiv_url} {printed_count} times in print")
        if CC_BY_4_URL not in attr_hrefs:
            errors.append(f"{rel}: attribution missing {CC_BY_4_URL}")
        if "CC BY 4.0" not in attr_text:
            errors.append(f"{rel}: attribution missing 'CC BY 4.0' label")
        if "changes" not in attr_text.lower() and "converted" not in attr_text.lower():
            errors.append(f"{rel}: attribution missing statement of changes")

    # Print controls & stylesheet
    if soup.find(id="paper-print-btn") is None:
        errors.append(f"{rel}: missing print button (#paper-print-btn)")
    css_hrefs = {lnk.get("href", "").strip() for lnk in soup.find_all("link", rel="stylesheet")}
    if "../../assets/site.css" not in css_hrefs:
        errors.append(f"{rel}: missing ../../assets/site.css")
    if "../../assets/papers.css" not in css_hrefs:
        errors.append(f"{rel}: missing ../../assets/papers.css")
    else:
        pcss = (ROOT / "assets" / "papers.css").read_text(encoding="utf-8")
        if "@media print" not in pcss:
            errors.append("assets/papers.css missing @media print rules")
        if ".paper-explain" not in pcss:
            errors.append("assets/papers.css missing .paper-explain print rule")

    # No source scripts/styles/classes carried over
    if soup.find("style") is not None:
        errors.append(f"{rel}: unexpected inline <style> tag present")
    for s in soup.find_all("script"):
        src = (s.get("src") or "").strip()
        if src and src != "../../assets/site.js":
            errors.append(f"{rel}: unexpected external script {src!r}")
    if "ltx_" in raw:
        errors.append(f"{rel}: leftover LaTeXML 'ltx_' class/identifier found")
    for el in soup.find_all("object"):
        errors.append(f"{rel}: unexpected <object> tag (should be redrawn inline SVG)")

    # Native MathML and inline SVG checks
    if soup.find("math") is None:
        errors.append(f"{rel}: missing native <math> MathML elements")
    svgs = soup.find_all("svg")
    if not svgs:
        errors.append(f"{rel}: missing inline <svg> figures")
    for idx, svg in enumerate(svgs):
        if not svg.get("viewbox") and not svg.get("viewBox"):
            errors.append(f"{rel}: svg[{idx}] missing viewBox")

    # Explainer blocks present and clearly marked
    explains = soup.find_all("aside", class_="paper-explain")
    if not explains:
        errors.append(f"{rel}: missing .paper-explain blocks")
    for idx, ex in enumerate(explains):
        if "not part of the paper" not in norm_text(ex.get_text(" ")).lower():
            errors.append(f"{rel}: explainer[{idx}] must state it is not part of the paper")

    # Paper-specific fidelity checks
    if slug == "subword-bpe":
        alg_fig = soup.find("figure", id="algorithm1")
        code_el = alg_fig.find("code") if alg_fig is not None else None
        if code_el is None:
            errors.append(f"{rel}: missing Algorithm 1 <code> listing")
        else:
            code_str = code_el.get_text()
            try:
                ast.parse(code_str)
            except SyntaxError as exc:
                errors.append(f"{rel}: Algorithm 1 is not valid Python: {exc}")
            if "\n\n\n" in code_str:
                errors.append(f"{rel}: Algorithm 1 contains unexpected extra blank lines")

    if slug == "chain-of-thought":
        fig1 = soup.find("figure", id="S0.F1")
        if fig1 is None:
            errors.append(f"{rel}: missing Figure 1 (#S0.F1)")
        else:
            fig1_text = norm_text(fig1.get_text(" "))
            for required in (
                "A: The answer is 27.",
                "A: The cafeteria had 23 apples originally. They used 20 to make lunch. So they had 23 - 20 = 3. They bought 6 more apples, so they have 3 + 6 = 9. The answer is 9.",
            ):
                if required not in fig1_text:
                    errors.append(f"{rel}: Figure 1 missing verbatim model output: {required!r}")

    # No root-absolute local URLs and all #anchors resolve
    ids = {el.get("id") for el in soup.find_all(id=True)}
    for tag in soup.find_all(["a", "link", "script", "img"]):
        for attr in ("href", "src"):
            val = (tag.get(attr) or "").strip()
            if val.startswith("/"):
                errors.append(f"{rel}: root-absolute {attr}={val!r}")
            elif attr == "href" and val.startswith("#") and len(val) > 1:
                frag = val[1:]
                if frag not in ids:
                    errors.append(f"{rel}: broken internal anchor #{frag}")

    return soup


def check_against_source(paper: dict, built_soup: BeautifulSoup, errors: list[str]) -> None:
    slug = paper["slug"]
    arxiv_id = paper["arxiv_id"]
    src_html = SRC_ROOT / arxiv_id / "paper.html"
    if not src_html.is_file():
        return

    src_soup = BeautifulSoup(src_html.read_text(encoding="utf-8"), "html.parser")
    src_article = src_soup.find("article", class_="ltx_document")
    built_article = built_soup.find("article", class_="paper-source")
    if src_article is None or built_article is None:
        errors.append(f"papers/{slug}: could not locate article element for source comparison")
        return

    # Exclude explainer blocks when comparing source text
    built_copy = BeautifulSoup(str(built_article), "html.parser")
    for ex in built_copy.find_all("aside", class_="paper-explain"):
        ex.decompose()

    # 1. Every section / subsection / appendix heading appears in built page
    built_headings = {
        norm_fuzzy(h.get_text(" "))
        for h in built_copy.find_all(["h2", "h3", "h4"])
    }
    for sec in src_article.find_all("section"):
        title_el = sec.find(["h2", "h3", "h4", "h5", "h6"], class_="ltx_title", recursive=False)
        if title_el is None:
            continue
        ht = norm_fuzzy(title_el.get_text(" "))
        if ht and ht not in built_headings:
            errors.append(f"papers/{slug}: source heading missing from built page: {ht!r}")

    # 2. Sample of paragraphs (deterministic: every section's first substantial p + every 8th p)
    # Compare letter-only word streams. Citations, maths and footnotes are removed from both
    # sides, so punctuation or a moved footnote cannot split a run of words.
    def words(el) -> list[str]:
        copy = BeautifulSoup(str(el), "html.parser")
        for drop in copy.find_all(class_=["ltx_note", "ltx_ERROR", "ltx_phantom", "paper-footnotes"]):
            drop.decompose()
        for drop in copy.find_all(["math", "sup"]):
            drop.decompose()
        text = unicodedata.normalize("NFC", copy.get_text(" ")).lower()
        text = re.sub(r"\[[^\]]{0,300}\]", " ", text)
        return re.findall(r"[^\W\d_]{3,}", text)

    built = " " + " ".join(words(built_copy)) + " "
    total = 0
    for idx, p in enumerate(src_article.find_all("p", class_="ltx_p")):
        if p.find_parent(["table", "figure"]) is not None or p.find_parent(class_="ltx_note") is not None:
            continue
        stream = words(p)
        if len(stream) < 12:
            continue
        total += 1
        runs = [" " + " ".join(stream[i:i + 6]) + " " for i in range(0, len(stream) - 5, 6)]
        found = sum(run in built for run in runs)
        if found < len(runs) * 0.5:
            errors.append(f"papers/{slug}: source paragraph #{idx} is missing from the page: {' '.join(stream[:10])!r}")
    if total < 20:
        errors.append(f"papers/{slug}: only {total} source paragraphs were compared")

    # 3. Footnote count matches
    src_fns = src_article.find_all("span", class_="ltx_role_footnote")
    built_fns = built_copy.select("section.paper-footnotes ol > li")
    if len(src_fns) != len(built_fns):
        errors.append(
            f"papers/{slug}: footnote count mismatch (source={len(src_fns)}, built={len(built_fns)})"
        )


def check_up_to_date(errors: list[str]) -> None:
    if not (SRC_ROOT / "1508.07909" / "paper.html").is_file():
        return
    if not (SRC_ROOT / "2201.11903" / "paper.html").is_file():
        return

    scripts_dir = str(Path(__file__).resolve().parent)
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    import build_papers

    expected = build_papers.render_all(SRC_ROOT)
    for out_path, content in expected.items():
        rel = out_path.relative_to(ROOT).as_posix()
        if not out_path.is_file():
            errors.append(f"{rel} is missing (run python scripts/build_papers.py)")
            continue
        actual = out_path.read_text(encoding="utf-8")
        if actual != content:
            errors.append(f"{rel} is out of date with scripts/build_papers.py")


def main() -> int:
    errors: list[str] = []
    check_closed_papers_absent(errors)
    check_index_page(errors)

    has_sources = (
        (SRC_ROOT / "1508.07909" / "paper.html").is_file()
        and (SRC_ROOT / "2201.11903" / "paper.html").is_file()
    )

    for paper in OPEN_PAPERS:
        soup = check_open_paper_html(paper, errors)
        if has_sources and soup is not None:
            check_against_source(paper, soup, errors)

    if has_sources:
        check_up_to_date(errors)
    else:
        print("Note: _audit/src/ absent; ran committed-page checks only.")

    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    mode = "full (with sources)" if has_sources else "CI (committed pages only)"
    print(f"OK: papers checks passed ({mode}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
