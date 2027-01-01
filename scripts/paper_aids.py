"""Reader aids added around the paper text: summaries, notes, visuals, animations
and word tooltips. Everything here is ours and is marked as such on the page.
The paper's own words are never edited: aids are inserted between blocks, and a
tooltip only wraps existing characters.
"""

from __future__ import annotations

import collections
import html
import json
from pathlib import Path
import re

from bs4 import BeautifulSoup, NavigableString

from paper_words import BPE_WORDS, COT_WORDS

ROOT = Path(__file__).resolve().parent.parent

TAG_NOTE = "Our note · not part of the paper"
TAG_VISUAL = "Our visual · not part of the paper"
TAG_ANIM = "Our animation · not part of the paper"


def e(text: object) -> str:
    return html.escape(str(text), quote=True)


def aside(body: str, tag: str = TAG_VISUAL, extra: str = "", attrs: str = "") -> str:
    cls = f"paper-explain {extra}".strip()
    return f'<aside class="{cls}"{attrs}><p class="our-tag">{tag}</p>{body}</aside>'


def chips(symbols, hot: tuple[int, ...] = (), new: int | None = None) -> str:
    out = []
    for i, s in enumerate(symbols):
        cls = "sym"
        if i in hot:
            cls += " sym--hot"
        if i == new:
            cls += " sym--new"
        out.append(f'<span class="{cls}">{e(s)}</span>')
    return f'<span class="syms">{"".join(out)}</span>'


def flow(*steps: tuple[str, str], cls: str = "") -> str:
    """A left-to-right (stacked on phones) chain of labelled boxes."""
    items = "".join(f'<li><b>{label}</b><span>{body}</span></li>' for label, body in steps)
    return f'<ol class="flow {cls}">{items}</ol>'


def bars(rows, unit: str = "", top: float | None = None) -> str:
    """rows: (label, value, css class). Plain HTML bars, readable at any width."""
    top = top or max(v for _, v, _ in rows)
    out = []
    for label, value, cls in rows:
        shown = f"{value:,.10g}{unit}"
        out.append(
            f'<li class="{cls}"><span class="bar-label">{label}</span>'
            f'<span class="bar-track"><span class="bar-fill" style="width:{100 * value / top:.2f}%"></span></span>'
            f'<span class="bar-value">{shown}</span></li>'
        )
    return f'<ul class="bars">{"".join(out)}</ul>'


def animation(ident: str, label: str, frames: list[tuple[str, str]]) -> str:
    items = "".join(
        f'<div class="anim-frame{" is-on" if i == len(frames) - 1 else ""}" data-caption="{e(cap)}">{stage}</div>'
        for i, (cap, stage) in enumerate(frames)
    )
    body = (
        f'<div class="anim" id="{ident}" role="group" aria-label="{e(label)}">'
        f'<p class="anim-title">{e(label)}</p>'
        '<div class="anim-controls">'
        '<button type="button" class="anim-prev" aria-label="Previous step">‹</button>'
        '<button type="button" class="anim-play" aria-label="Play animation">Play</button>'
        '<button type="button" class="anim-next" aria-label="Next step">›</button>'
        f'<input type="range" min="0" max="{len(frames) - 1}" step="1" value="0" aria-label="Scrub through the steps">'
        f'<span class="anim-count">1 / {len(frames)}</span>'
        "</div>"
        f'<p class="anim-caption" aria-live="polite">{e(frames[-1][0])}</p>'
        f'<div class="anim-stage">{items}</div></div>'
    )
    return aside(body, TAG_ANIM, "paper-explain--anim")


# ---------------------------------------------------------------------------
# BPE logic (the paper's Figure 1 and Algorithm 1)
# ---------------------------------------------------------------------------

EOW = "</w>"
# Figure 1: dictionary and the four merges it lists, in order.
FIG1_WORDS = ("low", "lowest", "newer", "wider")
FIG1_MERGES = (("r", EOW), ("l", "o"), ("lo", "w"), ("e", "r" + EOW))


def show(symbol: str) -> str:
    return symbol.replace(EOW, "·")


def pair_counts(vocab: list[list[str]]) -> collections.Counter:
    counts: collections.Counter = collections.Counter()
    for syms in vocab:
        for pair in zip(syms, syms[1:]):
            counts[pair] += 1
    return counts


def apply_merge(syms: list[str], pair: tuple[str, str]) -> tuple[list[str], list[int]]:
    out: list[str] = []
    made: list[int] = []
    i = 0
    while i < len(syms):
        if i + 1 < len(syms) and (syms[i], syms[i + 1]) == pair:
            made.append(len(out))
            out.append(syms[i] + syms[i + 1])
            i += 2
        else:
            out.append(syms[i])
            i += 1
    return out, made


def algorithm1_merges(listing: str) -> list[tuple[str, str]]:
    """Run the paper's own Algorithm 1 listing and collect the pairs it prints."""
    printed: list[tuple[str, str]] = []
    exec(compile(listing, "algorithm1", "exec"), {"print": printed.append})  # runs the listing printed in the paper
    return printed


def split_word(word: str, merges) -> list[str]:
    syms = list(word) + [EOW]
    for pair in merges:
        syms, _ = apply_merge(syms, tuple(pair))
    return syms


def word_rows(vocab, hot_pair=None, fresh=None) -> str:
    rows = []
    for name, syms in zip(FIG1_WORDS, vocab):
        hot: list[int] = []
        if hot_pair:
            for i in range(len(syms) - 1):
                if (syms[i], syms[i + 1]) == hot_pair:
                    hot += [i, i + 1]
        made = [i for i, s in enumerate(syms) if fresh and s == fresh]
        cells = chips([show(s) for s in syms], tuple(hot), made[0] if made else None)
        rows.append(f'<li><span class="word-name">{e(name)}</span>{cells}</li>')
    return f'<ul class="word-rows">{"".join(rows)}</ul>'


def pair_bars(counts: collections.Counter, chosen) -> str:
    top = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0] != chosen))[:5]
    return bars([(f"{e(show(a))} + {e(show(b))}", n, "hot" if (a, b) == chosen else "") for (a, b), n in top], "×", max(counts.values()))


def bpe_frames() -> list[tuple[str, str]]:
    vocab = [list(w) + [EOW] for w in FIG1_WORDS]
    frames = [(
        "Learning. Start: every word is single characters plus an end-of-word mark “·”. Dictionary from Figure 1.",
        word_rows(vocab),
    )]
    for n, pair in enumerate(FIG1_MERGES, 1):
        counts = pair_counts(vocab)
        best = max(counts.values())
        if counts[pair] != best:
            raise RuntimeError(f"Figure 1 merge {pair} is not a most frequent pair")
        tied = sum(v == best for v in counts.values())
        a, b = show(pair[0]), show(pair[1])
        tie = f" {tied} pairs tie at {best}; Figure 1 takes this one." if tied > 1 else ""
        frames.append((
            f"Merge {n}: count neighbouring pairs. “{a} {b}” occurs {counts[pair]} times.{tie}",
            word_rows(vocab, hot_pair=pair) + pair_bars(counts, pair),
        ))
        vocab = [apply_merge(s, pair)[0] for s in vocab]
        frames.append((
            f"Merge {n} applied: “{a}” and “{b}” are now the single symbol “{show(''.join(pair))}”.",
            word_rows(vocab, fresh="".join(pair)) + '<ol class="merge-list" aria-label="Learned merges, in order">'
            + "".join(f'<li class="{"now" if i == n - 1 else ""}">{e(show(x))} + {e(show(y))}</li>' for i, (x, y) in enumerate(FIG1_MERGES[:n]))
            + "</ol>",
        ))

    def stage(syms, hot=(), new=None, step=None) -> str:
        done = "".join(
            f'<li class="{"now" if i == step else ""}">{e(show(a))} + {e(show(b))}</li>'
            for i, (a, b) in enumerate(FIG1_MERGES)
        )
        return (
            f'<ul class="word-rows"><li><span class="word-name">lower</span>{chips([show(s) for s in syms], hot, new)}</li></ul>'
            f'<ol class="merge-list" aria-label="Learned merges, in order">{done}</ol>'
        )

    syms = list("lower") + [EOW]
    # the first picture shows the counts too, so no step is a lone list stretched across a wide screen
    frames[0] = (frames[0][0], frames[0][1] + pair_bars(pair_counts([list(w) + [EOW] for w in FIG1_WORDS]), FIG1_MERGES[0]))
    frames.append(("A new word, “lower”, is not in the dictionary. Split it into characters, then replay the merges in order.", stage(syms)))
    for n, pair in enumerate(FIG1_MERGES):
        syms, made = apply_merge(syms, pair)
        frames.append((
            f"Replay merge {n + 1}: “{show(pair[0])} {show(pair[1])}” → “{show(''.join(pair))}”.",
            stage(syms, new=made[0] if made else None, step=n),
        ))
    frames.append(("Done: the unseen word “lower” is written with two known symbols, “low” and “er·”, as the paper states.", stage(syms)))
    return frames


def splitter(listing: str) -> str:
    """Split any word with two merge lists, so their different results are explained, not hidden."""
    lists = (
        ("data-merges", "Learned from the dictionary inside Algorithm 1", algorithm1_merges(listing)),
        ("data-merges-fig1", "Learned in the Figure 1 example", list(FIG1_MERGES)),
    )
    start = "lower"
    attrs, rows = "", ""
    for name, title, merges in lists:
        attrs += f' {name}="{e(json.dumps(merges))}"'
        order = "".join(f"<li>{e(show(a))} + {e(show(b))}</li>" for a, b in merges)
        rows += (
            f'<div class="splitter-row"><p>{title} ({len(merges)} merges, in order):</p><ol class="merge-list">{order}</ol>'
            f'<div class="splitter-out syms" data-from="{name}" aria-live="polite">'
            f'{"".join(f"<span class=sym>{e(show(s))}</span>" for s in split_word(start, merges))}</div></div>'
        )
    body = (
        "<p><strong>Try a word.</strong> The pieces a word ends up in depend on which merges were learned, "
        "and each list comes from its own tiny word list. Letters a list never merged stay single.</p>"
        f'<div class="splitter"{attrs}>'
        f'<label>Word <input type="text" value="{start}" maxlength="40" spellcheck="false" autocapitalize="off"></label>'
        f"{rows}</div>"
    )
    return aside(body, TAG_VISUAL)


def attention_flow() -> str:
    body = (
        flow(
            ("Input x", "source words, one per step"),
            ("Encoder →  ←", "reads both directions; the two states joined give one annotation h<sub>j</sub> per word"),
            ("Alignment α<sub>ij</sub>", "how much word j matters for output word i"),
            ("Context c<sub>i</sub>", "weighted sum of the annotations"),
            ("Decoder", "predicts y<sub>i</sub> from its state, the previous word and c<sub>i</sub>"),
        )
        + '<p><a href="../../explainers/attention-transformer/">How attention works, step by step →</a></p>'
    )
    return aside(body)


def compound_split() -> str:
    parts = (("Abwasser", "sewage"), ("behandlungs", "treatment"), ("anlange", "plant"))
    cells = "".join(f'<li><b>{e(w)}</b><span>{g}</span></li>' for w, g in parts)
    return aside(f'<ul class="gloss">{cells}</ul><p>Three reusable pieces instead of one rare word.</p>')


def rare_tokens() -> str:
    return aside(
        "<p>The paper’s count of 100 rare German tokens (the categories it lists add to 90):</p>"
        + bars([("compounds", 56, ""), ("names", 21, ""), ("loanwords", 6, ""), ("transparent affixation", 5, ""), ("number", 1, ""), ("computer language identifier", 1, "")])
    )


def number(text: str) -> float:
    text = text.replace("\xa0", " ").replace(",", "").strip()
    millions = text.endswith("m")
    value = float(text.rstrip("m").replace(" ", "").replace("\u2009", "").replace("\u202f", ""))
    return value * 1_000_000 if millions else value


def table_rows(soup: BeautifulSoup, figure_id: str) -> list[list[str]]:
    fig = soup.find("figure", id=figure_id)
    if fig is None:
        raise RuntimeError(f"missing table {figure_id}")
    return [[c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])] for tr in fig.find_all("tr")]


def size_tradeoff(soup: BeautifulSoup) -> str:
    wanted = {"none": "whole words", "characters": "characters", "character bigrams": "character bigrams", "BPE": "BPE", "BPE (joint)": "BPE (joint)"}
    found: dict[str, tuple[float, float, float]] = {}
    for row in table_rows(soup, "S4.T1"):
        if row and row[0] in wanted and row[0] not in found:
            found[row[0]] = (number(row[1]), number(row[2]), number(row[3]))
    tokens = bars([(wanted[k], v[0], "") for k, v in found.items()])
    types = bars([(wanted[k], v[1], "") for k, v in found.items()])
    unknown = bars([(wanted[k], v[2], "bad") for k, v in found.items()])
    return aside(
        "<p>Five rows of Table 1 as a picture: a good segmentation keeps all three small.</p>"
        f'<div class="bar-groups"><div><h4>Text length (tokens)</h4>{tokens}</div>'
        f'<div><h4>Vocabulary (types)</h4>{types}</div><div><h4>Unknown in test set</h4>{unknown}</div></div>'
    )


def oov_bars(soup: BeautifulSoup) -> str:
    groups = []
    for fig_id, pair in (("S4.T2", "English → German"), ("S4.T3", "English → Russian")):
        rows = []
        for row in table_rows(soup, fig_id):
            name = next((n for n in ("WUnk", "WDict", "C2-50k", "BPE-60k", "BPE-J90k") if row and row[0] == n), None)
            if name:
                rows.append((name, float(row[-1]), "base" if name in ("WUnk", "WDict") else ""))
        groups.append(f"<div><h4>{pair}</h4>{bars(rows, '%', 50)}</div>")
    return aside(
        "<p><strong>Words never seen in training (OOV unigram F1, Tables 2 and 3).</strong> Copying with a dictionary (WDict) works when both languages share an alphabet; across alphabets the learned pieces do better.</p>"
        f'<div class="bar-groups">{"".join(groups)}</div>',
        TAG_NOTE,
    )


# (system, precision, recall) for OOVs, as written in section 5.1.
OOV_PR = {
    "English → German": (("WDict", 60.6, 26.5), ("C2-50k", 29.1, 33.0), ("BPE-60k", 32.4, 26.6), ("BPE-J90k", 38.6, 29.8)),
    "English → Russian": (("WDict", 9.2, 5.2), ("BPE-J90k", 21.9, 15.6)),
}


def precision_recall() -> str:
    groups = []
    for pair, systems in OOV_PR.items():
        rows = []
        for name, p, r in systems:
            rows += [(f"{name} precision", p, ""), (f"{name} recall", r, "alt")]
        groups.append(f"<div><h4>{pair}</h4>{bars(rows, '%', 70)}</div>")
    return aside(f'<p>The OOV precision and recall quoted above, side by side.</p><div class="bar-groups">{"".join(groups)}</div>')


def joint_bpe() -> str:
    def row(label: str, source: list[str], target: list[str]) -> str:
        return f'<li><span class="word-name">{label}</span>{chips(source)}<span aria-hidden="true">→</span>{chips(target)}</li>'

    return aside(
        "<p>Why learn the merges jointly? The name from Table 5, split by the two systems:</p><ul class='word-rows word-rows--pairs'>"
        + row("BPE-60k (separate)", ["Mirz", "ayeva"], ["Мир", "за", "ева"])
        + row("BPE-J90k (joint)", ["Mir", "za", "yeva"], ["Мир", "за", "ева"])
        + "</ul><p>In this example the joint merges give pieces that line up one to one. More on tokenizers: <a href=\"../../concepts/inference/#bpe\">byte-pair encoding</a>.</p>"
    )


def bpe_note_problem() -> str:
    return aside(
        "<p><strong>The problem in one line:</strong> a model with a fixed word list turns every word outside it into the same “unknown” token, so the meaning is lost. Pieces of words do not have that gap.</p>",
        TAG_NOTE,
    )


def prompt_anatomy() -> str:
    body = (
        flow(
            ("Exemplar 1 … 8", "<em>input</em> → <em>chain of thought</em> → <em>output</em>"),
            ("Test input", "the new question, with nothing after it"),
            ("Model writes", "its own chain of thought, then the output"),
        )
        + "<p>Eight exemplars is the number used for most math datasets. No weights are changed.</p>"
    )
    return aside(body)


def error_breakdown() -> str:
    return aside(
        "<p>The 50 wrong GSM8K answers from LaMDA 137B, by what would fix the chain of thought (Appendix D.2):</p>"
        + bars([("calculator error only", 8, ""), ("symbol mapping error", 16, ""), ("one step missing", 22, ""), ("major errors (27 of 50)", 54, "bad")], "%", 100)
        + "<p>The first three are the 46% that were almost correct.</p>"
    )


def emergence_note() -> str:
    return aside(
        "<p><strong>“Emergent” here:</strong> in Figure 4, chain of thought does not help small models. The authors found that smaller models wrote fluent but illogical steps and then scored lower than with standard prompting.</p>",
        TAG_NOTE,
    )


DATASETS_URL = "https://arxiv.org/html/2201.11903v6#Ax1.SS3"


def dataset_sources() -> str:
    return aside(
        "<p>Where the datasets behind these example problems come from, and the terms for using them: "
        f'<a href="{DATASETS_URL}">Appendix E.3 of the paper on arXiv</a>.</p>',
        TAG_NOTE,
    )


def ping_pong() -> str:
    return aside(
        flow(
            ("First 20 minutes", "4 points"),
            ("25% more", "4 × 1.25 = 5 points"),
            ("Total", "4 + 5 = 9 points"),
        )
        + "<p>The words “25% more” apply to the first score; writing one step at a time keeps that visible.</p>"
    )


def letters_and_coins() -> str:
    name = "Amy Brown"
    last = "".join(w[-1] for w in name.split())
    state = "heads up"
    steps = [("Start", "heads up")]
    for who, flips in (("Phoebe flips", True), ("Osvaldo does not flip", False)):
        if flips:
            state = "tails up" if state == "heads up" else "heads up"
        steps.append((who, state))
    words = "".join(f"<span class='sym'>{e(w[:-1])}</span><span class='sym sym--hot'>{e(w[-1])}</span> " for w in name.split())
    return aside(
        f"<p><strong>Last letters:</strong> {words} → <span class='sym sym--new'>{e(last)}</span></p>"
        "<p><strong>Coin:</strong> follow the state one person at a time. Still heads up? <b>"
        + ("yes" if state == "heads up" else "no")
        + "</b>.</p>"
        + flow(*steps)
        + "<p>Longer names or more flips than the exemplars show is the out-of-domain test.</p>"
    )


def calculator_flow() -> str:
    return aside(
        flow(
            ("Model writes", "steps that contain equations"),
            ("Python <code>eval</code>", "recomputes each equation"),
            ("Carry over", "corrected results replace the old numbers in later steps"),
        )
    )


# ---------------------------------------------------------------------------
# Summaries (above the paper)
# ---------------------------------------------------------------------------

def video_link(about: str, length: str) -> str:
    return f'<p class="video-link"><a href="video.html">▶ Watch our video: {about}</a> <span>silent, about {length}</span></p>'


def summary(points: list[str], visual: str, video: str, length: str) -> str:
    items = "".join(f"<li>{p}</li>" for p in points)
    return (
        '<section class="paper-summary" aria-label="Our summary">'
        '<p class="our-tag">Our summary · not part of the paper</p>'
        f"<ul>{items}</ul>{visual}{video_link(video, length)}</section>"
    )


def bpe_summary() -> str:
    visual = (
        '<div class="compare">'
        '<div><h3>Whole words only</h3>'
        + flow(("New word", "lower"), ("Not in the list", "<span class='sym sym--bad'>UNK</span>"))
        + "</div><div><h3>Subword pieces</h3>"
        + flow(("New word", "lower"), ("Known pieces", chips(["low", "er·"])))
        + "</div></div>"
    )
    return summary(
        [
            "A translation model has a fixed word list, so rare and new words get lost.",
            "This paper cuts them into smaller known pieces, learned by merging the most frequent neighbouring pair again and again (byte pair encoding).",
            "In ensembles (several models combined), subword pieces beat the dictionary fallback by 0.3 to 1.3 Bleu. With the joint form of byte pair encoding the gain is 0.5 into German and 1.3 into Russian.",
        ],
        visual,
        "count pairs, merge them, split a new word",
        "3½ minutes",
    )


def cot_summary() -> str:
    visual = (
        '<div class="compare">'
        "<div><h3>Standard</h3>"
        + flow(("Examples", "question → answer"), ("New question", "→ answer only"))
        + "</div><div><h3>Chain of thought</h3>"
        + flow(("Examples", "question → steps → answer"), ("New question", "→ steps, then answer"))
        + "</div></div>"
    )
    return summary(
        [
            "Large language models often miss multi-step problems when they answer at once.",
            "Show a large model a few examples that reason step by step, and it does the same. Nothing is retrained.",
            "On math problems it pays off only in very large models: on the GSM8K set, PaLM 540B goes from 18% to 57%.",
        ],
        visual,
        "what does the work, at what size, and where it fails",
        "3 minutes",
    )


# ---------------------------------------------------------------------------
# Placement
# ---------------------------------------------------------------------------

def _norm(text: str) -> str:
    return re.sub(r"\s+", "", text)


def place(soup: BeautifulSoup, section_id: str, starts: str | None, fragment: str, where: str = "after") -> None:
    """Insert `fragment` next to the block in section `section_id` that starts with `starts`."""
    sec = soup.find(id=section_id)
    if sec is None:
        raise RuntimeError(f"anchor section {section_id} not found")
    node = BeautifulSoup(fragment, "html.parser")
    if starts is None:
        sec.append(node)
        return
    for block in sec.find_all(["p", "figure", "ul", "pre"]):
        if block.find_parent("aside") is None and _norm(block.get_text()).startswith(_norm(starts)):
            if where == "after":
                block.insert_after(node)
            else:
                block.insert_before(node)
            return
    raise RuntimeError(f"no block starting {starts!r} in {section_id}")


def bpe_aids(soup: BeautifulSoup) -> None:
    listing = soup.find("figure", id="algorithm1").find("code").get_text()
    place(soup, "S1", "Neural machine translation has recently", compound_split())
    place(soup, "S1", "For word-level NMT models", bpe_note_problem())
    place(soup, "S2", "The decoder is a recurrent", attention_flow())
    place(soup, "S3", "In an analysis of 100 rare tokens", rare_tokens())
    place(soup, "S3.SS2", "Figure 1 shows a toy example", animation("anim-bpe", "How merges are learned, then used on a new word", bpe_frames()))
    place(soup, "S3.SS2", "For efficiency, we do not consider", splitter(listing))
    place(soup, "S3.SS2", "We evaluate two methods of applying BPE", joint_bpe())
    place(soup, "S4.SS1", "In practice, we did not include", size_tradeoff(soup))
    place(soup, "S4.SS2", "Unigram F1 scores indicate", oov_bars(soup), "before")
    place(soup, "S5.SS1", "For English → Russian, unknown names", precision_recall())


def cot_aids(soup: BeautifulSoup) -> None:
    place(soup, "S1", "Both of the above ideas", prompt_anatomy())
    soup.find(id="S3.F3").insert_after(BeautifulSoup(dataset_sources(), "html.parser"))
    place(soup, "S3.SS2", "The strongest results of chain-of-thought", emergence_note())
    place(soup, "S3.SS2", "To better understand why", error_breakdown())
    place(soup, "S5.SS0.SSS0.Px1", "Coin flip.", letters_and_coins())
    place(soup, "A1.SS4", "Chain of thought (correct)", ping_pong())
    place(soup, "A2", "For the arithmetic reasoning benchmarks", calculator_flow())


AIDS = {"subword-bpe": (bpe_aids, bpe_summary, BPE_WORDS), "chain-of-thought": (cot_aids, cot_summary, COT_WORDS)}


# ---------------------------------------------------------------------------
# Word tooltips
# ---------------------------------------------------------------------------

def concept_hrefs() -> dict[str, str]:
    text = (ROOT / "assets" / "concept-terms.js").read_text(encoding="utf-8")
    return {m.group(1): f"../../concepts/{m.group(2)}/#{m.group(1)}" for m in re.finditer(r'\["([a-z0-9-]+)", "([a-z0-9-]+)", ', text)}


def _compile(words):
    out = []
    for entry in words:
        key, pattern, definition = entry[:3]
        link = entry[3] if len(entry) > 3 else None
        alts = []
        for alt in pattern.split("|") if "(" not in pattern else [pattern]:
            exact = alt.startswith("=")
            body = alt[1:] if exact else alt
            alts.append(body if exact else f"(?i:{body})")
        out.append((key, re.compile(r"(?<![\w-])(?:" + "|".join(alts) + r")(?![\w])"), definition, link))
    return out


SKIP_TAGS = {"a", "code", "pre", "math", "button", "aside", "h1", "h2", "h3", "h4", "sup", "svg"}


def add_tooltips(soup: BeautifulSoup, words) -> str:
    """Wrap the first use of each term in each top-level section; return the glossary."""
    terms = _compile(words)
    hrefs = concept_hrefs()
    used: dict[str, tuple[str, str, str | None]] = {}
    tops = [el for el in soup.find_all(["section"], recursive=False)]
    for top in tops:
        if "paper-bibliography" in (top.get("class") or []):
            continue
        seen: set[str] = set()
        for block in top.find_all(["p", "li", "figcaption"]):
            for node in list(block.find_all(string=True)):
                if any(p.name in SKIP_TAGS or "tt" in (p.get("class") or []) for p in node.parents if p is not soup):
                    continue
                text = str(node)
                hits = []
                for key, rx, definition, link in terms:
                    if key in seen:
                        continue
                    m = rx.search(text)
                    if m:
                        hits.append((m.start(), -(m.end() - m.start()), m.end(), key, definition, link))
                if not hits:
                    continue
                pieces, last = [], 0
                for start, _, end, key, definition, link in sorted(hits):
                    if start < last or key in seen:
                        continue
                    label = text[start:end]
                    seen.add(key)
                    used.setdefault(key, (label, definition, link))
                    pieces.append(NavigableString(text[last:start]))
                    span = soup.new_tag("span", attrs={"class": "tt", "tabindex": "0", "role": "button", "aria-expanded": "false", "data-def": f"def-{key}", "aria-describedby": f"def-{key}"})
                    span.string = label
                    pieces.append(span)
                    last = end
                pieces.append(NavigableString(text[last:]))
                for piece in pieces:
                    node.insert_before(piece)
                node.extract()

    entries = []
    for key, (label, definition, link) in sorted(used.items(), key=lambda kv: kv[1][0].lower()):
        more = ""
        if link:
            href = link if link.startswith(("#", "../")) else hrefs[link]
            more = f' <a href="{e(href)}">More →</a>'
        entries.append(f'<div><dt>{e(label)}</dt><dd id="def-{key}">{e(definition)}{more}</dd></div>')
    return (
        '<details class="paper-glossary" data-no-concept><summary>Words explained</summary>'
        f'<dl>{"".join(entries)}</dl></details>'
    )


def apply(slug: str, article_html: str) -> tuple[str, str, str]:
    """Return (article html with aids, summary html, glossary html)."""
    place_aids, make_summary, words = AIDS[slug]
    soup = BeautifulSoup(article_html, "html.parser")
    place_aids(soup)
    glossary = add_tooltips(soup, words)
    return str(soup), make_summary(), glossary
