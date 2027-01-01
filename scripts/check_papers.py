#!/usr/bin/env python3
"""Verify the research papers section (papers/) and generated open-paper pages.

Dependencies: Python standard library + beautifulsoup4.

Checks always run (including in CI when _audit/src/ is absent):
  - papers/index.html and both CC BY 4.0 full-text pages exist.
  - No closed-licence paper has a local page or folder under papers/.
  - papers/index.html links to every closed paper via https://arxiv.org/abs/<id>
    as a plain list with authors, year and one line.
  - Order is title, summary, paper; one CC BY credit line, last; no clutter;
    tooltips defined and focusable; animations have controls; print hides aids.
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
import json
from pathlib import Path
import re
import unicodedata
import sys

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
PAPERS_DIR = ROOT / "papers"
SRC_ROOT = ROOT / "_audit" / "src"

CC_BY_4_URL = "https://creativecommons.org/licenses/by/4.0/"
DATASETS_URL = "https://arxiv.org/html/2201.11903v6#Ax1.SS3"  # appendix E.3 of the paper, on arXiv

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


# Words about how the page was made or licensed: allowed only in the paper's own text
# and in the one credit line.
CLUTTER = (
    "LaTeXML", "gnuplot", "subword.tex", ".table", "converted", "Changes:", "licence",
    "license", "CC BY", "link only", "link-only", "Scroll horizontally", "Explainer ·",
    "School of Informatics", "Google Research", "when printing",
)

# Print must show paper text and static figures only.
PRINT_HIDDEN = (".paper-explain", ".paper-summary", ".paper-glossary", ".anim", ".anim-controls", ".tt-pop", ".splitter", ".attn")


def check_links_resolve(page: Path, soup: BeautifulSoup, rel: str, errors: list[str]) -> None:
    """Every relative href points at a file that exists, and its #anchor at an id there."""
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if not href or re.match(r"[a-z]+:", href) or href.startswith("/"):
            continue
        path_part, _, frag = href.partition("#")
        target = page if not path_part else (page.parent / path_part.split("?")[0]).resolve()
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            errors.append(f"{rel}: internal link does not resolve: {href}")
        elif frag and target != page:
            text = target.read_text(encoding="utf-8")
            if f'id="{frag}"' not in text:
                errors.append(f"{rel}: internal link anchor does not exist: {href}")
        elif frag and soup.find(id=frag) is None:
            errors.append(f"{rel}: internal link anchor does not exist: {href}")


def print_rules(css: str) -> str:
    """Selectors that are display:none inside @media print blocks."""
    hidden = []
    for match in re.finditer(r"@media print\s*\{", css):
        depth, i = 1, match.end()
        while depth and i < len(css):
            depth += {"{": 1, "}": -1}.get(css[i], 0)
            i += 1
        block = re.sub(r"/\*.*?\*/", "", css[match.end():i], flags=re.S)
        for selectors, body in re.findall(r"([^{}]+)\{([^{}]*)\}", block):
            if re.search(r"display:\s*none", body):
                hidden += [x.strip() for x in selectors.split(",")]
    return hidden


def check_reader_rules(paper: dict, soup: BeautifulSoup, errors: list[str]) -> None:
    slug = paper["slug"]
    rel = f"papers/{slug}/index.html"
    main = soup.find("main")
    if main is None:
        errors.append(f"{rel}: missing <main>")
        return

    # Order: title, summary, paper.
    title = main.find("h1")
    summary = main.find(class_="paper-summary")
    article = main.find("article", class_="paper-source")
    if title is None or summary is None or article is None:
        errors.append(f"{rel}: needs a title, a .paper-summary and the paper")
    else:
        order = [el for el in main.find_all(True) if el is title or el is summary or el is article]
        if order != [title, summary, article]:
            errors.append(f"{rel}: order must be title, summary, paper")
        if "not part of the paper" not in norm_text(summary.get_text(" ")).lower():
            errors.append(f"{rel}: summary must be marked as not part of the paper")

    # One credit line, once, at the very end, with every part the licence asks for.
    credits = soup.select(".paper-credit")
    if len(credits) != 1:
        errors.append(f"{rel}: needs exactly one credit line (found {len(credits)})")
    else:
        credit = credits[0]
        last = [c for c in main.children if getattr(c, "name", None)][-1]
        if credit is not last:
            errors.append(f"{rel}: the credit line must be last in the page")
        text = norm_text(credit.get_text(" "))
        links = {a.get("href"): norm_text(a.get_text()) for a in credit.find_all("a", href=True)}
        name = norm_text(title.get_text()) if title is not None else ""
        if not name or name not in text:
            errors.append(f"{rel}: credit line is missing the title")
        for author in paper["authors"]:
            if author not in text:
                errors.append(f"{rel}: credit line is missing author {author!r}")
        if f"https://arxiv.org/abs/{paper['arxiv_id']}" not in links:
            errors.append(f"{rel}: credit line is missing the arXiv link")
        if links.get(CC_BY_4_URL) != "CC BY 4.0":
            errors.append(f"{rel}: credit line must link 'CC BY 4.0' to the licence")
        if "adapted" not in text.lower():
            errors.append(f"{rel}: credit line must say the paper was adapted")

    # No conversion, licence or layout clutter outside the paper's own text.
    chrome = BeautifulSoup(str(main), "html.parser")
    for el in chrome.select("article.paper-source, .paper-credit, .paper-toc"):
        if "paper-source" in (el.get("class") or []):
            for ours in el.select("aside.paper-explain"):
                chrome.append(ours.extract())
        el.decompose()
    chrome_text = norm_text(chrome.get_text(" ")).lower()
    for word in CLUTTER:
        if word.lower() in chrome_text:
            errors.append(f"{rel}: clutter outside the paper text: {word!r}")

    # Every tooltip term has a definition and can be reached by keyboard.
    terms = soup.select(".tt")
    if len(terms) < 40:
        errors.append(f"{rel}: only {len(terms)} word tooltips (expected at least 40)")
    for term in terms:
        definition = soup.find(id=term.get("data-def") or "?")
        if definition is None or not norm_text(definition.get_text()):
            errors.append(f"{rel}: tooltip {term.get_text()!r} has no definition")
        if term.get("tabindex") != "0" or term.get("role") != "button":
            errors.append(f"{rel}: tooltip {term.get_text()!r} is not focusable")

    # Step animations, where there are any: play, scrub, step, captions.
    anims = soup.select(".anim")
    if not anims and slug == "subword-bpe":
        errors.append(f"{rel}: missing an animation")
    for anim in anims:
        ident = anim.get("id", "?")
        for selector, what in ((".anim-play", "play button"), (".anim-prev", "previous button"), (".anim-next", "next button"), ('input[type="range"][aria-label]', "scrubber"), (".anim-caption[aria-live]", "caption")):
            if anim.select_one(selector) is None:
                errors.append(f"{rel}: animation {ident} has no {what}")
        frames = anim.select(".anim-frame")
        if len(frames) < 3 or any(not f.get("data-caption") for f in frames):
            errors.append(f"{rel}: animation {ident} needs captioned frames")
        scrub = anim.select_one('input[type="range"]')
        if scrub is not None and scrub.get("max") != str(len(frames) - 1):
            errors.append(f"{rel}: animation {ident} scrubber does not cover its frames")

    # Unbalanced citation brackets such as "(2013," in the converted text.
    if article is not None and re.search(r"\((19|20)\d\d[ab]?\s*[\],]", article.get_text()):
        errors.append(f"{rel}: a citation year bracket is not closed")

    check_links_resolve(PAPERS_DIR / slug / "index.html", soup, rel, errors)
    if article is not None:
        check_paper_text_rules(rel, article, errors)
        check_tooltip_rules(slug, rel, article, errors)
    check_video_page(slug, soup, errors)
    check_back_matter(slug, soup, errors)
    check_no_repeats(slug, soup, errors)

    css = (ROOT / "assets" / "papers.css").read_text(encoding="utf-8")
    hidden = print_rules(css)
    for selector in PRINT_HIDDEN:
        if selector not in hidden:
            errors.append(f"assets/papers.css: print does not hide {selector}")

    if slug == "subword-bpe":
        check_bpe_logic(soup, rel, errors)


def unbalanced_citations(text: str) -> list[str]:
    """A ")" right after a year that closes nothing, as in "Jean et al. (2015))"."""
    found, depth = [], 0
    for i, ch in enumerate(text):
        if ch == "(":
            depth += 1
        elif ch == ")":
            if depth == 0 and re.search(r"\(?(19|20)\d\d[a-z]?\)?$", text[max(0, i - 8):i]):
                found.append(text[max(0, i - 30):i + 1])
            depth = max(0, depth - 1)
    return found


def check_paper_text_rules(rel: str, article, errors: list[str]) -> None:
    for block in article.find_all(["p", "li", "figcaption", "td", "th"]):
        for bad in unbalanced_citations(block.get_text()):
            errors.append(f"{rel}: stray ')' after a citation: {bad!r}")
    abstract = article.select_one(".paper-abstract")
    if abstract is not None:
        first = next((c for c in abstract.children if getattr(c, "name", None)), None)
        if first is None or first.name != "h2" or not norm_text(first.get_text()):
            errors.append(f"{rel}: the abstract box must start with its heading")
    for cell in article.select(".paper-table tbody th"):
        row = cell.find_parent("tr")
        if cell is not row.find(["th", "td"]) and cell.get("scope") != "col":
            errors.append(f"{rel}: body cell styled as a header: {norm_text(cell.get_text())!r}")
    for h in article.find_all(["h2", "h3", "h4"]):
        if re.search(r"Appendix \w\s*Appendix", h.get_text()):
            errors.append(f"{rel}: doubled word in heading: {norm_text(h.get_text())!r}")


# Hard words a reader must be able to tap.
REQUIRED_TERMS = {
    "subword-bpe": ("information bottleneck",),
    "chain-of-thought": ("verifier", "SingleOp"),
}


def check_tooltip_rules(slug: str, rel: str, article, errors: list[str]) -> None:
    have = {norm_text(t.get_text()).lower() for t in article.select(".tt")}
    for term in REQUIRED_TERMS[slug]:
        if term.lower() not in have:
            errors.append(f"{rel}: no tooltip for {term!r}")
    for section in article.find_all("section", recursive=False):
        keys = [t.get("data-def") for t in section.select(".tt") if t.find_parent("aside") is None]
        for key in sorted({k for k in keys if keys.count(k) > 1}):
            errors.append(f"{rel}: term {key} is underlined twice in section {section.get('id')}")
    for term in article.select(".tt"):
        after = term.next_sibling
        if term.get("data-def") == "def-recall" and str(after or "").lstrip().startswith("our"):
            errors.append(f"{rel}: 'Recall our ...' is not the evaluation metric")

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import paper_aids
    import paper_words

    recall = next(rx for key, rx, _, _ in paper_aids._compile(paper_words.BPE_WORDS) if key == "recall")
    if recall.search("Recall our introductory example") or not recall.search("precision and recall"):
        errors.append("scripts/paper_words.py: the recall pattern must skip 'Recall our' and match the metric")


def table_rows(soup: BeautifulSoup, ident: str) -> list[list[str]]:
    table = soup.find(id=ident)
    if table is None:
        return []
    return [[re.sub(r"\s+", "", c.get_text()) for c in tr.find_all(["td", "th"])] for tr in table.find_all("tr")]


def check_no_repeats(slug: str, soup: BeautifulSoup, errors: list[str]) -> None:
    """One link to the video per paper, and no note of ours that only repeats a figure."""
    rel = f"papers/{slug}"
    links = soup.select('a[href="video.html"]')
    if len(links) > 1:
        errors.append(f"{rel}: the video is linked {len(links)} times; once is enough")
    for figure in soup.select("figure.paper-fig"):
        for group in figure.select(".bars-grid > div"):
            values = {float(v.get_text().rstrip("%")) for v in group.select(".bar-value")}
            if len(values) < 4:
                continue
            for note in soup.select("aside.paper-explain"):
                shown = {float(v) for v in re.findall(r"\d+(?:\.\d+)?", note.get_text(" "))}
                if values <= shown:
                    errors.append(f"{rel}: a note of ours repeats every number of {figure.get('id')}")
                    return


# Publisher back matter the owner asked to be rid of.
BACK_MATTER = re.compile(r"^(\S+\s+)?(checklist|version control|dataset details and licen[sc]es)$", re.I)


def check_back_matter(slug: str, soup: BeautifulSoup, errors: list[str]) -> None:
    """No checklist, version history or licence list; the credit line says what was left out."""
    rel = f"papers/{slug}"
    for heading in soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6"]):
        if BACK_MATTER.match(" ".join(heading.get_text(" ").split())):
            errors.append(f"{rel}: publisher back matter on the page: heading {heading.get_text(' ', strip=True)!r}")
    for link in soup.find_all("a", href=True):
        if link.find_parent(class_="paper-credit") is None and re.search(r"licen[sc]e", link["href"], re.I):
            errors.append(f"{rel}: a licence link outside the credit line: {link['href']}")
    credit = soup.select_one(".paper-credit")
    if slug == "chain-of-thought" and not soup.find("a", href=DATASETS_URL):
        errors.append(f"{rel}: the examples must link to the appendix that lists their datasets and terms")
    if credit is not None and "publisher" in credit.get_text().lower():
        errors.append(f"{rel}: the credit line names a conference checklist, not a publisher's")
    if slug == "chain-of-thought" and (credit is None or "leaving out" not in credit.get_text()):
        errors.append(f"{rel}: the credit line must say what was left out of the paper")


def check_css_variables(errors: list[str]) -> None:
    """Every var(--x) in the papers' style sheets is defined somewhere or has a fallback."""
    sheets = [ROOT / "assets" / name for name in ("papers.css", "paper-video.css", "site.css")]
    scripts = [ROOT / "assets" / name for name in ("paper-video.js", "site.js")]
    known = set()
    for path in sheets + scripts:
        known.update(re.findall(r"(--[\w-]+)\s*['\"]?\s*[:,]", path.read_text(encoding="utf-8")))
    known.update(re.findall(r"setProperty\(\s*['\"](--[\w-]+)", "".join(p.read_text(encoding="utf-8") for p in scripts)))
    for path in sheets[:2]:
        for name in re.findall(r"var\((--[\w-]+)\s*\)", path.read_text(encoding="utf-8")):
            if name not in known:
                errors.append(f"assets/{path.name}: {name} is used but never defined")


def check_video_page(slug: str, soup: BeautifulSoup, errors: list[str]) -> None:
    """The paper links our video; the video has its controls and only the paper's numbers."""
    rel = f"papers/{slug}/video.html"
    path = PAPERS_DIR / slug / "video.html"
    if soup.select_one('a[href="video.html"]') is None or not path.is_file():
        errors.append(f"papers/{slug}: the paper page must link its video.html")
        return
    page = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for selector, what in ((".pv-play", "play button"), (".pv-prev", "previous button"), (".pv-next", "next button"),
                           ('.pv-controls input[type="range"][aria-label]', "scrubber"), (".pv-caption[aria-live]", "caption"),
                           (".pv-chapters", "chapters"), (".pv-transcript", "transcript"), ('a[href="./"]', "link back to the paper")):
        if page.select_one(selector) is None:
            errors.append(f"{rel}: missing {what}")
    if "not part of it" not in norm_text(page.get_text(" ")):
        errors.append(f"{rel}: must say the video is not part of the paper")
    if page.find(["audio", "video"]) is not None:
        errors.append(f"{rel}: the video is silent and code-drawn; no media elements")
    check_links_resolve(path, page, rel, errors)
    block = page.find(id="video-data")
    if block is None:
        errors.append(f"{rel}: missing #video-data")
        return
    data = json.loads(block.get_text())

    def same(label: str, got, want) -> None:
        if got != want:
            errors.append(f"{rel}: {label} differs from the paper: video {got}, paper {want}")

    if slug == "subword-bpe":
        code = soup.select_one("#algorithm1 code").get_text()
        vocab = dict(re.findall(r"'([a-z ]+) </w>'\s*:\s*(\d+)", code))
        same("dictionary", data["dictionary"], [[k.replace(" ", ""), int(v)] for k, v in vocab.items()])
        import paper_aids
        same("Figure 1 merges", data["figure1"], [list(m) for m in paper_aids.FIG1_MERGES])
        sizes = {r[0]: r[1:] for r in table_rows(soup, "S4.T1") if len(r) == 4}
        for name, key in (("whole words", "none"), ("characters", "characters"), ("BPE pieces", "BPE")):
            want = sizes.get(key, ["0m", "0", "0"])
            got = next(x for x in data["sizes"] if x[0] == name)
            same(f"size of {name}", got[1:], [int(want[0].rstrip("m")), int(want[1]), int(want[2])])
        for lang, ident in (("German", "S4.T2"), ("Russian", "S4.T3")):
            rows = {r[0]: r for r in table_rows(soup, ident) if r}
            for label, value in data["oov"][lang]:
                key = "WDict" if label.startswith("dictionary") else "BPE-J90k"
                same(f"{lang} OOV F1 for {key}", value, float(rows[key][-1]) if key in rows else None)
    else:
        # Figure 5 bars (PaLM 540B), Table 1's three PaLM 540B rows and the PaLM rows by size.
        bars = soup.select("#S3\\.F5 .bars-grid > div")[-1]
        figure5 = [float(x.get_text().rstrip("%")) for x in bars.select(".bar-value")]
        for (name, _, value), want in zip(data["ablation"], figure5):
            same(f"ablation {name}", value, want)
        same("number of ablation rows", len(data["ablation"]), len(figure5))

        rows = [[norm_text(c.get_text()) for c in tr.find_all(["td", "th"])] for tr in soup.find(id="A2.T1").find_all("tr")]
        at = next(i for i, r in enumerate(rows) if r[0] == "PaLM 540B")
        same("calculator GSM8K scores", data["calculator"], [float(rows[at + 1][2].split()[0]), float(rows[at + 2][2])])
        for table in soup.select(".paper-table"):
            found = paper_scale(table)
            if found:
                same("scores by size", data["scale"], found)
                break
        else:
            errors.append(f"{rel}: no table of PaLM scores by size in the paper")
        text = soup.find("article", class_="paper-source").get_text(" ")
        for label, share in data["errors"]["parts"][:3]:
            if f"{share}%" not in text:
                errors.append(f"{rel}: error share for {label} is not in the paper: {share}%")
        same("error shares total", sum(x[1] for x in data["errors"]["parts"]), 100)
        for problem in strategyqa_faults(path.read_text(encoding="utf-8")):
            errors.append(f"{rel}: {problem}")


def without_comments(script: str) -> str:
    return "\n".join(line for line in script.splitlines() if not line.lstrip().startswith("//"))


def strategyqa_faults(video: str) -> list[str]:
    """Every quoted caption giving the text's 75.6 also gives the 77.8 of the paper's table and figure."""
    quoted = re.findall(r"'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"", without_comments(video))
    return ["caption states 75.6 without noting 77.8" for text in quoted if "75.6" in text and "77.8" not in text]


def paper_scale(table) -> list:
    """[size, standard, chain of thought] for PaLM from a table with rows PaLM 8B, 62B, 540B."""
    rows = [[norm_text(c.get_text()) for c in tr.find_all(["td", "th"])] for tr in table.find_all("tr")]
    for i, row in enumerate(rows):
        if row[:2] == ["PaLM", "8B"] and i + 2 < len(rows):
            return [[r[1], float(r[2]), float(r[3])] for r in rows[i : i + 3]]
    return []


def check_site_rules(errors: list[str]) -> None:
    """Home page listing and the local review scratch folder."""
    home = BeautifulSoup((ROOT / "index.html").read_text(encoding="utf-8"), "html.parser")
    heading = home.select_one("section#papers h2")
    if heading is None or not norm_text(heading.get_text())[:1].isupper():
        errors.append("index.html: the papers section needs a capitalised heading")
    site_js = (ROOT / "assets" / "site.js").read_text(encoding="utf-8")
    if "['papers', 'Papers']" not in site_js:
        errors.append("assets/site.js: the top chips have no Papers entry")
    # only that function's own body, without comment lines: it closes at its own indent
    body = re.search(r"\n  function initBlogRelatedLearning\(\).*?\n  \}", without_comments(site_js), re.S)
    if not body or not re.search(r"if\s*\(\s*item\.path\s*===\s*['\"]papers/['\"]\s*\)\s*return\b", body.group(0)):
        errors.append("assets/site.js: related learning must skip the papers/ index page")
    if "_audit/" not in (ROOT / ".gitignore").read_text(encoding="utf-8").split():
        errors.append(".gitignore: _audit/ must be ignored")
    if '"_audit"' not in (ROOT / "scripts" / "check_links.py").read_text(encoding="utf-8"):
        errors.append("scripts/check_links.py: _audit must be skipped")
    css = (ROOT / "assets" / "papers.css").read_text(encoding="utf-8")
    index_css = css + (PAPERS_DIR / "index.html").read_text(encoding="utf-8")
    if not re.search(r"\.paper-card[^{}]*\{[^}]*break-inside:\s*avoid", index_css):
        errors.append("assets/papers.css: print must keep a paper card on one page")


def check_bpe_logic(soup: BeautifulSoup, rel: str, errors: list[str]) -> None:
    """The merges shown must be what the paper's own listing and examples give."""
    anim = soup.find(id="anim-bpe")
    if anim is not None:
        last = anim.select(".anim-frame")[-1]
        symbols = [x.get_text() for x in last.select(".word-rows .sym")]
        if symbols != ["low", "er·"]:
            errors.append(f"{rel}: animation must end with 'lower' split as low er· (got {symbols})")
    box = soup.select_one(".splitter")
    code = soup.select_one("#algorithm1 code")
    if box is None or code is None:
        errors.append(f"{rel}: missing the word splitter or Algorithm 1")
        return
    printed: list = []
    try:
        exec(compile(code.get_text(), "algorithm1", "exec"), {"print": printed.append})
    except Exception as exc:  # a broken listing is a finding, not a crash
        errors.append(f"{rel}: Algorithm 1 does not run: {exc}")
        return
    if json.loads(box.get("data-merges", "[]")) != [list(pair) for pair in printed]:
        errors.append(f"{rel}: the splitter's merges differ from what Algorithm 1 prints")
    import paper_aids

    fig1 = json.loads(box.get("data-merges-fig1", "[]"))
    if paper_aids.split_word("lower", fig1) != ["low", "er</w>"] or len(box.select(".splitter-out")) != 2:
        errors.append(f"{rel}: the splitter must also show the Figure 1 merges, which give low er· for 'lower'")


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

    # A plain list: title, authors and year, one line. No licence or conversion talk.
    for word in CLUTTER:
        if word.lower() in text.lower():
            errors.append(f"papers/index.html carries clutter: {word!r}")
    items = soup.select("li.closed-item")
    if len(items) != len(CLOSED_PAPERS):
        errors.append(f"papers/index.html should list {len(CLOSED_PAPERS)} closed papers (found {len(items)})")
    for item in items:
        meta = item.find(class_="closed-item-meta")
        if meta is None or not re.search(r"\b(19|20)\d\d\b", meta.get_text()) or item.find(class_="closed-item-note") is None:
            errors.append(f"papers/index.html closed item needs authors, year and one line: {norm_text(item.get_text(' '))[:50]!r}")
    check_links_resolve(PAPERS_DIR / "index.html", soup, "papers/index.html", errors)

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

    check_reader_rules(paper, soup, errors)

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

    # Every number in the OOV precision/recall visual is in the paper's own sentences.
    if slug == "subword-bpe":
        own = BeautifulSoup(str(built_article), "html.parser")
        for ex in own.find_all("aside", class_="paper-explain"):
            ex.decompose()
        own_text = own.get_text(" ")
        scripts_dir = str(Path(__file__).resolve().parent)
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        import paper_aids
        for systems in paper_aids.OOV_PR.values():
            for name, precision, recall in systems:
                for value in (precision, recall):
                    if f"{value:.1f}%" not in own_text:
                        errors.append(f"papers/{slug}: {name} {value}% is not in the paper text")

    # Exclude explainer blocks when comparing source text
    built_copy = BeautifulSoup(str(built_article), "html.parser")
    for ex in built_copy.find_all("aside", class_="paper-explain"):
        ex.decompose()

    # The builder leaves publisher back matter out of one paper; the source is compared without it too.
    if slug == "chain-of-thought":
        scripts_dir = str(Path(__file__).resolve().parent)
        if scripts_dir not in sys.path:
            sys.path.insert(0, scripts_dir)
        import build_papers
        build_papers.trim_back_matter(src_article)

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
        # LaTeXML prints the word twice ("Appendix D Appendix: ..."); the page prints it once.
        ht = re.sub(r"^(Appendix \w)\s*Appendix\s*:", r"\1:", ht, flags=re.I)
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

    # Aids must not change the paper: without our blocks, the text equals a build without aids.
    for out_path, content in build_papers.render_all(SRC_ROOT, aids=False).items():
        if not out_path.is_file():
            continue

        def own_text(page: str) -> str:
            article = BeautifulSoup(page, "html.parser").find("article", class_="paper-source")
            for ours in article.find_all("aside", class_="paper-explain"):
                ours.decompose()
            return re.sub(r"\s+", "", article.get_text())

        if own_text(out_path.read_text(encoding="utf-8")) != own_text(content):
            errors.append(f"{out_path.relative_to(ROOT).as_posix()}: the paper's own text differs from the unaided build")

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
    check_site_rules(errors)
    check_css_variables(errors)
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
