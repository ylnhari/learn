#!/usr/bin/env python3
"""Deterministic converter for CC BY 4.0 research papers hosted under papers/.

Reads arXiv LaTeXML HTML sources (and gnuplot .table files) under _audit/src/
and writes clean, accessible, print-ready semantic HTML pages with native
MathML, inline SVG charts redrawn strictly from source data and a small CC BY
credit at the end. Summaries, visuals, animations and word tooltips come from
paper_aids.py; they are marked as ours and excluded from print.

Dependencies: Python standard library + beautifulsoup4.
"""

from __future__ import annotations

import base64
from dataclasses import dataclass, field
import html
import math
from pathlib import Path
import re
import sys

from bs4 import BeautifulSoup, NavigableString, Tag

sys.path.insert(0, str(Path(__file__).resolve().parent))
import paper_aids  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC_ROOT = ROOT / "_audit" / "src"
OUT_ROOT = ROOT / "papers"

CC_BY_4_URL = "https://creativecommons.org/licenses/by/4.0/"

MATHML_TAGS = frozenset({
    "math", "mi", "mn", "mo", "mtext", "mspace", "ms",
    "mrow", "mfrac", "msqrt", "mroot", "mstyle", "merror",
    "mpadded", "mphantom", "mfenced", "menclose",
    "msub", "msup", "msubsup", "munder", "mover", "munderover",
    "mmultiscripts", "mprescripts", "none",
    "mtable", "mtr", "mtd", "maction", "mglyph",
})

MATHML_KEEP_ATTRS = frozenset({
    "display", "mathvariant", "accent", "accentunder", "stretchy",
    "lspace", "rspace", "columnalign", "rowalign", "columnspan",
    "rowspan", "fence", "separator", "movablelimits", "displaystyle",
    "scriptlevel", "linethickness", "open", "close", "separators",
})

# Exact unresolved \newcite{...} markers in 1508.07909/paper.html, verified against subword.tex.
BPE_NEWCITE_FIXUPS: dict[str, tuple[str, str]] = {
    "S2.p1.1.1": ("#bib.bibx1", "Bahdanau et al. (2015"),
    "S3.SS1.p4.1.1": ("#bib.bibx22", "Mikolov et al. (2012"),
    "S3.SS1.p5.1.1": ("#bib.bibx18", "Ling et al. (2015b"),
    "S4.p5.1.1": ("#bib.bibx11", "Jean et al. (2015"),
    "S4.p7.1.1": ("#bib.bibx11", "Jean et al. (2015"),
    "S4.SS2.p6.1.5": ("#bib.bibx20", "Luong et al. (2015a"),
    "S4.SS2.p7.1.1": ("#bib.bibx10", "Haddow et al. (2015"),
}


# ---------------------------------------------------------------------------
# Source data extracted verbatim from 2201.11903/files/ (.tex and .pdf files)
# ---------------------------------------------------------------------------

# main_fables/pull-bar-chart.tex (Figure 2)
COT_FIG2_BARS = [
    ("Finetuned GPT-3 175B", 33, "var(--p-chart-3)", True),
    ("Prior best", 55, "var(--p-chart-4)", True),
    ("PaLM 540B: standard", 18, "var(--p-chart-2)", False),
    ("PaLM 540B: CoT", 57, "var(--p-chart-1)", False),
]

# main_fables/main-math.tex (Figure 4)
COT_FIG4_DATA = [
    ("GSM8K", 65, [0, 20, 40, 60], 55.0, [
        ("LaMDA", [0.4, 2, 8, 68, 137], [2.6, 3.6, 3.2, 5.7, 6.5], [0.4, 1.9, 1.6, 8.2, 14.3], [0.4, 8, 137]),
        ("GPT", [0.35, 1.3, 6.7, 175], [2.2, 2.4, 4.0, 15.6], [0.5, 0.5, 2.4, 46.9], [0.35, 7, 175]),
        ("PaLM", [8, 62, 540], [4.9, 9.6, 17.9], [4.1, 29.9, 56.9], [8, 62, 540]),
    ]),
    ("SVAMP", 85, [0, 20, 40, 60, 80], 47.3, [
        ("LaMDA", [0.4, 2, 8, 68, 137], [2.5, 3.3, 4.3, 13.6, 29.5], [1.6, 2.4, 3.4, 18.8, 37.5], [0.4, 8, 137]),
        ("GPT", [0.35, 1.3, 6.7, 175], [1.4, 1.5, 6.1, 65.7], [0.8, 1.7, 3.1, 68.9], [0.4, 7, 175]),
        ("PaLM", [8, 62, 540], [23.7, 58.7, 68.6], [25.2, 61.9, 73.9], [8, 62, 540]),
    ]),
    ("MAWPS", 105, [0, 25, 50, 75, 100], 88.4, [
        ("LaMDA", [0.4, 2, 8, 68, 137], [3.2, 3.9, 5.3, 21.6, 43.2], [0.9, 3.1, 4.8, 30.6, 57.9], [0.4, 8, 137]),
        ("GPT", [0.35, 1.3, 6.7, 175], [2.4, 3.1, 8.8, 72.7], [1.1, 1.7, 3.5, 87.1], [0.4, 7, 175]),
        ("PaLM", [8, 62, 540], [26.2, 61.8, 79.2], [30.5, 80.3, 93.3], [8, 62, 540]),
    ]),
]

# main_fables/ablation-bar.tex (Figure 5)
COT_FIG5_SERIES = [
    ("Standard prompting", [6.3, 17.9], "var(--p-chart-2)"),
    ("Equation only", [5.7, 21.7], "var(--p-chart-3)"),
    ("Variable compute only", [6.0, 17.7], "var(--p-chart-4)"),
    ("Reasoning after answer", [5.9, 18.0], "var(--p-chart-5)"),
    ("Chain-of-thought prompting", [14.8, 56.5], "var(--p-chart-1)"),
]

# main_fables/main-robustness.tex (Figure 6)
COT_FIG6_LABELS = [
    ("Standard prompting", "var(--p-chart-2)"),
    ("CoT (Annotator A)", "var(--p-chart-1)"),
    ("Annotator B", "var(--p-chart-1)"),
    ("Annotator C", "var(--p-chart-1)"),
    ("Concise style", "var(--p-chart-1)"),
    ("GSM8K ex. (α)", "var(--p-chart-3)"),
    ("GSM8K ex. (β)", "var(--p-chart-3)"),
    ("GSM8K ex. (γ)", "var(--p-chart-3)"),
]
COT_FIG6_GSM8K = [6.5, 14.3, 15.5, 17.6, 11.1, 13.2, 13.3, 12.8]
COT_FIG6_MAWPS = [43.2, 57.9, 58.2, 60.1, 59.6, 54.2, 61.1, 54.1]

# main_fables/main-commonsense.tex (Figure 7)
COT_FIG7_PANELS = [
    ("CSQA", 15, 105, [20, 40, 60, 80, 100], [19.8, 65.4, 78.1], [24.9, 68.1, 79.9], 80.7, 88.9),
    ("StrategyQA", 47, 93, [50, 60, 70, 80, 90], [55.6, 58.4, 68.6], [53.5, 63.4, 77.8], 69.3, 87.0),
    ("Date", 0, 85, [0, 20, 40, 60, 80], [12.9, 29.8, 49.0], [13.1, 44.7, 65.3], None, None),
    ("Sports", 35, 105, [40, 60, 80, 100], [55.1, 72.1, 79.6], [75.2, 93.6, 95.4], None, 84.0),
    ("SayCan", 15, 105, [20, 40, 60, 80, 100], [34.4, 65.9, 80.8], [40.0, 70.0, 91.7], None, None),
]

# main_fables/main-symbolic.tex (Figure 8)
COT_FIG8_PANELS = [
    ("Letter Concat: 2 (in domain)", 0, 105, [0, 25, 50, 75, 100], [2.6, 6.8, 7.6], [18.8, 85.0, 99.4]),
    ("Letter Concat: 4 (OOD)", 0, 105, [0, 25, 50, 75, 100], [0.0, 0.0, 0.0], [0.2, 13.4, 63.0]),
    ("Coin Flip: 2 (in domain)", 35, 105, [40, 60, 80, 100], [60.0, 91.4, 98.1], [74.4, 96.8, 100.0]),
    ("Coin Flip: 4 (OOD)", 35, 105, [40, 60, 80, 100], [50.9, 38.3, 54.8], [51.8, 72.4, 90.2]),
]

# fables/palm-error-analysis.pdf (Figure 9)
COT_FIG9_ERRORS = [
    ("Semantic understanding", 20, 6),
    ("One step missing", 18, 12),
    ("Other", 7, 4),
]

# fables/appendix-n-shot.tex (Figure 11)
COT_FIG11_PANELS = [
    ("GSM8K", 8, 17, [0, 5, 10, 15], [1, 2, 4, 6, 8],
     [5.2, 5.6, 5.7, 6.0, 6.2, 6.1, 6.2, 6.3],
     [4.3, 6.7, 10.9, 12.4, 12.7, 15.0, 14.9, 14.8]),
    ("MultiArith (MAWPS)", 8, 65, [0, 20, 40, 60], [1, 2, 4, 6, 8],
     [8.7, 7.3, 7.5, 7.6, 7.6, 7.8, 8.0, 7.6],
     [24.0, 25.9, 36.3, 37.7, 39.0, 47.7, 48.8, 45.0]),
    ("Sports Understanding", 8, 105, [0, 25, 50, 75, 100], [1, 2, 4, 6, 8],
     [51.2, 56.3, 54.9, 56.6, 60.9, 60.9, 59.8, 59.5],
     [78.9, 87.0, 87.2, 87.2, 86.9, 86.5, 89.0, 85.8]),
    ("Coin Flip", 8, 105, [0, 25, 50, 75, 100], [1, 2, 4, 6, 8],
     [50.1, 49.1, 50.1, 51.6, 50.5, 57.3, 51.8, 49.0],
     [73.1, 79.4, 76.3, 75.9, 79.6, 79.6, 75.8, 99.6]),
    ("Last Letter Concat", 4, 105, [0, 25, 50, 75, 100], [1, 2, 3, 4],
     [3.0, 5.4, 6.7, 5.8],
     [81.8, 73.9, 73.7, 77.7]),
]

# main_fables/cot-examples.pdf (Figure 3) — exact benchmark examples
COT_FIG3_CARDS = [
    ("Math Word Problems (free response)",
     "Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can has 3 tennis balls. How many tennis balls does he have now?",
     "Roger started with 5 balls. 2 cans of 3 tennis balls each is 6 tennis balls. 5 + 6 = 11.",
     "The answer is 11."),
    ("Math Word Problems (multiple choice)",
     "Q: How many keystrokes are needed to type the numbers from 1 to 500? Answer Choices: (a) 1156 (b) 1392 (c) 1480 (d) 1562 (e) 1788",
     "There are 9 one-digit numbers from 1 to 9. There are 90 two-digit numbers from 10 to 99. There are 401 three-digit numbers from 100 to 500. 9 + 90(2) + 401(3) = 1392.",
     "The answer is (b)."),
    ("CSQA (commonsense)",
     "Q: Sammy wanted to go to where the people were. Where might he go? Options: (a) race track (b) populated areas (c) desert (d) apartment (e) roadblock",
     "The answer must be a place with a lot of people. Race tracks, desert, apartments, and roadblocks don’t have a lot of people, but populated areas do.",
     "So the answer is (b)."),
    ("StrategyQA",
     "Q: Yes or no: Would a pear sink in water?",
     "The density of a pear is about 0.6 g/cm^3, which is less than water. Thus, a pear would float.",
     "So the answer is no."),
    ("Date Understanding",
     "Q: The concert was scheduled to be on 06/01/1943, but was delayed by one day to today. What is the date 10 days ago in MM/DD/YYYY?",
     "One day after 06/01/1943 is 06/02/1943, so today is 06/02/1943. 10 days before today is 05/23/1943.",
     "So the answer is 05/23/1943."),
    ("Sports Understanding",
     "Q: Is the following sentence plausible? “Joao Moutinho caught the screen pass in the NFC championship.”",
     "Joao Moutinho is a soccer player. The NFC championship is part of American football, not soccer.",
     "So the answer is no."),
    ("SayCan (instructing a robot)",
     "Human: How would you bring me something that isn’t a fruit?",
     "Explanation: the user wants something to eat that isn’t a fruit. An energy bar is not a fruit, so I will bring the user an energy bar.",
     "Plan: 1. find(energy bar) 2. pick(energy bar) 3. find(user) 4. put(energy bar) 5. done()."),
    ("Last Letter Concatenation",
     "Q: Take the last letters of the words in “Lady Gaga” and concatenate them.",
     "The last letter of “Lady” is “y”. The last letter of “Gaga” is “a”. Concatenating them is “ya”.",
     "So the answer is ya."),
    ("Coin Flip (state tracking)",
     "Q: A coin is heads up. Maybelle flips the coin. Shalonda does not flip the coin. Is the coin still heads up?",
     "The coin was flipped by Maybelle. So the coin was flipped 1 time, which is an odd number. The coin started heads up, so after an odd number of flips, it will be tails up.",
     "So the answer is no."),
]

# fables/palm-errors-fixed.pdf (Figure 10) — exact error comparisons
COT_FIG10_ROWS = [
    ("Tracy used a piece of wire 4 feet long to support tomato plants in the garden. The wire was cut into pieces 6 inches long. How many pieces did she obtain?",
     "She cut the wire into 6 inch pieces. This means she got 4 * 6 = 24 pieces. The answer is 24. (Incorrect: semantic understanding error)",
     "The wire was 4 feet long. This means it was 4 * 12 = 48 inches long. It was cut into pieces 6 inches long. This means she obtained 48 / 6 = 8 pieces. The answer is 8. (Correct)"),
    ("Tom’s ship can travel at 10 miles per hour. He is sailing from 1 to 4 PM. He then travels back at a rate of 6 mph. How long does it take him to get back?",
     "He travels from 1 to 4 PM. That means he travels for 3 hours. He travels back at 6 mph. That means he travels for 3 * 6 = 18 miles. The answer is 18. (Incorrect: semantic understanding error)",
     "He travels at 10 mph from 1 to 4 PM. This means he travels 3 hours. 3 hours at 10 mph means he travels 3 * 10 = 30 miles. He then travels back at 6 mph. This means he travels 6 miles per hour. He has to travel 30 miles, so it takes him 30 / 6 = 5 hours. The answer is 5. (Correct)"),
    ("Stephen placed an online order for groceries. His final bill came to $40.00. Because this was through a delivery vendor, they tacked on a 25% fee to his final total and charged him $3.00 in delivery fees. Stephen also added a $4.00 tip. After the extra fees, what was the final price of Stephen’s groceries?",
     "The final price of Stephen’s groceries was $40.00. The delivery vendor added 25% to the final total, so the final total was 125% of $40.00. This means the final total was 125% * $40.00 = $50.00. The delivery vendor also charged $3.00 in delivery fees. So the final price of Stephen’s groceries was $50.00 + $3.00 = $53.00. The answer is $53.00. (Incorrect: one step missing error)",
     "Stephen’s bill was $40.00. The delivery vendor added 25% to the bill. This means the bill was increased by 25% of $40.00. This is 0.25 * $40.00 = $10.00. The delivery fee was $3.00. The tip was $4.00. So the total bill was $40.00 + $10.00 + $3.00 + 540b model $4.00 = $57.00. The answer is 57. (Correct)"),
    ("There are four schools competing at a basketball tournament. Each school has sent a girls’ basketball team and a boys’ basketball team and each team has 5 players each. Each school has also sent a coach for each team. In total, how many people have all of the schools sent?",
     "There are 4 schools. Each school has sent a girls’ basketball team and a boys’ basketball team. Each team has 5 players each. That means there are 4 * 2 * 5 = 40 players. Each team has a coach. That means there are 40 + 4 = 44 coaches. The answer is 44. (Incorrect: one step missing error)",
     "Each school has sent 2 teams, each with 5 players. This means each school has sent 2 * 5 = 10 players. Each school has also sent 2 coaches. This means each school has sent 10 + 2 = 12 people. There are 4 schools, so in total all of the schools have sent 4 * 12 = 48 people. The answer is 48. (Correct)"),
]


# ---------------------------------------------------------------------------
# SVG helper utilities (clean, theme-aware via CSS vars, R3/R4/R7 compliant)
# ---------------------------------------------------------------------------

def esc(text: str) -> str:
    return html.escape(str(text), quote=True)


def esc_text(text: str) -> str:
    return html.escape(str(text), quote=False)


def fmt(val: float) -> str:
    return f"{val:.1f}"


def by_width(wide: str, narrow: str) -> str:
    """Two drawings of one figure: phones get the one whose text stays readable."""
    return f'<div class="only-wide">{wide}</div><div class="only-narrow">{narrow}</div>'


def by_very_wide(base: str, wide: str) -> str:
    """A second, wider drawing for wide screens, so chart text does not grow with the page."""
    return f'<div class="only-mid">{base}</div><div class="only-xwide">{wide}</div>'


# Every series has its own dash pattern, so print (all dark) still tells them apart.
DASH_STD, DASH_PRIOR, DASH_HUMAN = "6 4", "12 4 2 4", "2 3"


def line_key(label: str, color: str, dash: str = "", width: float = 2.2) -> str:
    dash_attr = f' stroke-dasharray="{dash}"' if dash else ""
    return (
        '<span class="chart-legend-item"><svg class="chart-line-swatch" viewBox="0 0 32 8" aria-hidden="true">'
        f'<line x1="0" y1="4" x2="32" y2="4" stroke="{color}" stroke-width="{width}"{dash_attr}/></svg>{esc_text(label)}</span>'
    )


def load_gnuplot_table(path: Path) -> list[tuple[float, float]]:
    """Read real (x, y) pairs from a gnuplot .table file for log-x plotting."""
    pts: list[tuple[float, float]] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        if len(parts) >= 3 and parts[2] == "u":
            continue
        try:
            x = float(parts[0])
            y = float(parts[1])
        except ValueError:
            continue
        if not (math.isfinite(x) and math.isfinite(y)) or x < 1.0:
            continue
        pts.append((x, min(1.0, max(0.0, y))))

    # Deterministic thinning in log-x / y space to keep SVG crisp and compact.
    if len(pts) <= 200:
        return pts
    kept = [pts[0]]
    last_lx = math.log10(pts[0][0])
    last_y = pts[0][1]
    for x, y in pts[1:-1]:
        lx = math.log10(x)
        if abs(lx - last_lx) >= 0.015 or abs(y - last_y) >= 0.008:
            kept.append((x, y))
            last_lx = lx
            last_y = y
    kept.append(pts[-1])
    return kept




def render_bpe_fig1() -> str:
    """Figure 1 of 1508.07909: the four merges, as text that stays readable at any width."""
    rows = [("r  ·", "r·"), ("l  o", "lo"), ("lo  w", "low"), ("e  r·", "er·")]
    items = "".join(
        f'<li><code>{esc_text(a)}</code><span aria-label="becomes">→</span><code><strong>{esc_text(b)}</strong></code></li>'
        for a, b in rows
    )
    return (
        '<p class="merge-head">Most frequent pair → Merged symbol</p>'
        f'<ol class="merge-steps">{items}</ol>'
    )


def render_bpe_unigram_svg(
    title: str,
    xmax: float,
    curves: list[tuple[str, str, str, str, Path]],
    w: int = 620,
    h: int = 340,
) -> str:
    """Render Figure 2 or Figure 3 of 1508.07909 from real gnuplot .table files."""
    styles = [("", 2.8), ("10 4", 2.4), ("2 3", 2.4), ("10 3 2 3", 2.0), ("5 5", 1.8)]
    curves = [(c[0], c[1], *styles[i], c[4]) for i, c in enumerate(curves)]
    pl, pr, pt, pb = (58, 22, 30, 50) if w >= 620 else (44, 12, 30, 50)
    pw, ph = w - pl - pr, h - pt - pb
    lx_min, lx_max = 0.0, math.log10(xmax)

    def map_x(val: float) -> float:
        return pl + (math.log10(val) - lx_min) / (lx_max - lx_min) * pw

    def map_y(val: float) -> float:
        return pt + (1.0 - val) * ph

    legend_items = [line_key(label, color, dash, width) for label, color, dash, width, _ in curves]

    out = [
        f'<div class="chart-legend">{"".join(legend_items)}</div>',
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">',
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="var(--p-chart-bg)"/>',
    ]

    # Grid lines and y ticks
    for tick in (0.0, 0.2, 0.4, 0.6, 0.8, 1.0):
        yy = map_y(tick)
        out.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)" stroke-width="1"/>')
        lbl = "0" if tick == 0 else ("1" if tick == 1 else f"{tick:.1f}")
        out.append(f'<text x="{pl - 8}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12" fill="var(--p-chart-muted)">{lbl}</text>')

    # Log x ticks (Unicode superscripts keep effective font size >= 11px for R3)
    sup_digits = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")
    for exp in range(0, 7):
        xv = 10 ** exp
        xx = map_x(xv)
        if xx <= pl + pw + 1:
            out.append(f'<line x1="{fmt(xx)}" y1="{pt}" x2="{fmt(xx)}" y2="{pt + ph}" stroke="var(--p-chart-grid)" stroke-width="0.7" stroke-dasharray="2 3"/>')
            out.append(f'<text x="{fmt(xx)}" y="{pt + ph + 18}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)">10{str(exp).translate(sup_digits)}</text>')

    # Reference lines at 50,000 and 500,000
    for ref_val, ref_lbl in ((50_000, "50,000" if w >= 620 else "50k"), (500_000, "500,000" if w >= 620 else "500k")):
        rx = map_x(ref_val)
        out.append(f'<line x1="{fmt(rx)}" y1="{pt}" x2="{fmt(rx)}" y2="{pt + ph}" stroke="var(--p-chart-ref)" stroke-width="1.2" stroke-dasharray="4 3"/>')
        out.append(f'<text x="{fmt(rx)}" y="{pt - 8}" text-anchor="middle" font-size="12" fill="var(--p-chart-muted)">{ref_lbl}</text>')

    # Axes frame
    out.append(f'<rect x="{pl}" y="{pt}" width="{pw}" height="{ph}" fill="none" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')

    # Axis titles
    out.append(f'<text x="{fmt(pl + pw / 2)}" y="{h - 10}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-ink)">Training set frequency rank</text>')
    out.append(f'<text x="16" y="{fmt(pt + ph / 2)}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-ink)" transform="rotate(-90 16 {fmt(pt + ph / 2)})">Unigram F₁</text>')

    # Data curves from gnuplot .table files
    for label, color, dash, width, table_path in curves:
        pts = load_gnuplot_table(table_path)
        if not pts:
            raise RuntimeError(f"No points loaded from {table_path}")
        d_str = " ".join(f"{fmt(map_x(x))},{fmt(map_y(y))}" for x, y in pts)
        dash_attr = f' stroke-dasharray="{dash}"' if dash else ""
        out.append(
            f'<polyline fill="none" stroke="{color}" stroke-width="{width}" '
            f'stroke-linejoin="round" stroke-linecap="round"{dash_attr} points="{d_str}"/>'
        )

    out.append("</svg></div>")
    return "\n".join(out)


def render_cot_fig1_cards() -> str:
    """Figure 1 as plain text boxes for phones: the same inputs and outputs."""
    roger = "Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can has 3 tennis balls. How many tennis balls does he have now?"
    cafeteria = "Q: The cafeteria had 23 apples. If they used 20 to make lunch and bought 6 more, how many apples do they have?"
    worked = "A: Roger started with 5 balls. 2 cans of 3 tennis balls each is 6 tennis balls. 5 + 6 = 11. The answer is 11."
    output = "A: The cafeteria had 23 apples originally. They used 20 to make lunch. So they had 23 - 20 = 3. They bought 6 more apples, so they have 3 + 6 = 9. The answer is 9."

    def card(title: str, shot: str, answer: str, mark: str, tone: str) -> str:
        return (
            f'<div class="cmp-col cmp-col--{tone}"><h4>{title}</h4>'
            f"<p><strong>Model Input</strong><br>{esc_text(roger)}<br>{shot}<br>{esc_text(cafeteria)}</p>"
            f"<p><strong>Model Output</strong><br>{answer} <strong>{mark}</strong></p></div>"
        )

    return '<div class="cmp-grid">' + card(
        "Standard Prompting", "A: The answer is 11.", "A: The answer is 27.", "✗", "bad"
    ) + card(
        "Chain-of-Thought Prompting", f'<mark class="cot-hl">{esc_text(worked)}</mark>', f'<mark class="cot-hl">{esc_text(output)}</mark>', "✓", "good"
    ) + "</div>"





def _mini_log_panel_svg(
    title: str,
    ylabel: str,
    xs: list[float],
    ys_std: list[float],
    ys_cot: list[float],
    ymin: float,
    ymax: float,
    yticks: list[int],
    xticks: list[float],
    prior: float | None = None,
    human: float | None = None,
) -> str:
    w, h = 290, 210
    pl, pr, pt, pb = 48, 16, 28, 38
    pw, ph = w - pl - pr, h - pt - pb
    lx_min = math.log10(min(xs) * 0.6)
    lx_max = math.log10(max(xs) * 1.6)

    def mx(v: float) -> float:
        return pl + (math.log10(v) - lx_min) / (lx_max - lx_min) * pw

    def my(v: float) -> float:
        return pt + (1.0 - (v - ymin) / (ymax - ymin)) * ph

    out = [
        '<div class="chart-panel">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">',
        f'<text x="{fmt(pl + pw / 2)}" y="18" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--p-chart-ink)">{esc_text(title)}</text>',
    ]
    for yt in yticks:
        yy = my(yt)
        out.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)" stroke-width="0.9"/>')
        out.append(f'<text x="{pl - 6}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12.5" fill="var(--p-chart-muted)">{yt}</text>')
    for xt in xticks:
        xx = mx(xt)
        lbl = f"{xt:g}"
        out.append(f'<text x="{fmt(xx)}" y="{pt + ph + 16}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)">{lbl}</text>')
    if ylabel:
        out.append(f'<text x="14" y="{fmt(pt + ph / 2)}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)" transform="rotate(-90 14 {fmt(pt + ph / 2)})">{esc_text(ylabel)}</text>')
    out.append(f'<text x="{fmt(pl + pw / 2)}" y="{h - 5}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)">Parameters (B, log)</text>')
    out.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')
    out.append(f'<line x1="{pl}" y1="{pt + ph}" x2="{pl + pw}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')

    if prior is not None:
        py = my(prior)
        out.append(f'<line x1="{pl}" y1="{fmt(py)}" x2="{pl + pw}" y2="{fmt(py)}" stroke="var(--p-chart-2)" stroke-width="1.8" stroke-dasharray="{DASH_PRIOR}"/>')
    if human is not None:
        hy = my(human)
        out.append(f'<line x1="{pl}" y1="{fmt(hy)}" x2="{pl + pw}" y2="{fmt(hy)}" stroke="var(--p-chart-3)" stroke-width="1.8" stroke-dasharray="{DASH_HUMAN}"/>')

    std_pts = " ".join(f"{fmt(mx(x))},{fmt(my(y))}" for x, y in zip(xs, ys_std))
    cot_pts = " ".join(f"{fmt(mx(x))},{fmt(my(y))}" for x, y in zip(xs, ys_cot))
    out.append(f'<polyline fill="none" stroke="var(--p-chart-ink)" stroke-width="1.8" stroke-dasharray="{DASH_STD}" points="{std_pts}"/>')
    out.append(f'<polyline fill="none" stroke="var(--p-chart-1)" stroke-width="2.2" points="{cot_pts}"/>')
    for x, y in zip(xs, ys_std):
        out.append(f'<circle cx="{fmt(mx(x))}" cy="{fmt(my(y))}" r="2.8" fill="var(--p-chart-ink)"/>')
    for x, y in zip(xs, ys_cot):
        out.append(f'<circle cx="{fmt(mx(x))}" cy="{fmt(my(y))}" r="4.0" fill="var(--p-chart-bg)" stroke="var(--p-chart-1)" stroke-width="2"/>')
    out.append("</svg></div>")
    return "\n".join(out)


def render_cot_fig4_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        + line_key("Standard prompting", "var(--p-chart-ink)", DASH_STD, 1.8)
        + line_key("Chain-of-thought prompting", "var(--p-chart-1)")
        + line_key("Prior supervised best", "var(--p-chart-2)", DASH_PRIOR, 1.8)
        + '</div>'
    )
    panels = []
    for bench, ymax, yticks, prior, models in COT_FIG4_DATA:
        for model_name, xs, std, cot, xticks in models:
            panels.append(_mini_log_panel_svg(
                f"{bench} · {model_name}",
                "Solve rate (%)",
                xs, std, cot, -2.0, ymax, yticks, xticks, prior=prior,
            ))
    return f'{legend}<div class="chart-grid chart-grid--5">{"".join(panels)}</div>'


def render_cot_fig6_svg() -> str:
    def bar_panel(title: str, vals: list[float], ymax: float, yticks: list[int], w: int = 320) -> str:
        h = 250
        pl, pr, pt, pb = 46, 14, 28, 70
        pw, ph = w - pl - pr, h - pt - pb
        out = [
            '<div class="chart-panel">',
            f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Robustness on {esc(title)}">',
            f'<text x="{fmt(pl + pw / 2)}" y="18" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--p-chart-ink)">{esc_text(title)} (LaMDA 137B)</text>',
        ]
        for yt in yticks:
            yy = pt + (1.0 - yt / ymax) * ph
            out.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)"/>')
            out.append(f'<text x="{pl - 6}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12" fill="var(--p-chart-muted)">{yt}</text>')
        out.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')
        out.append(f'<line x1="{pl}" y1="{pt + ph}" x2="{pl + pw}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')
        short_labels = ["Std", "CoT A", "Ann B", "Ann C", "Conc.", "Ex α", "Ex β", "Ex γ"]
        slot = pw / len(vals)
        bw = slot * 0.66
        for i, v in enumerate(vals):
            cx = pl + slot * (i + 0.5)
            bh = v / ymax * ph
            by = pt + ph - bh
            color = COT_FIG6_LABELS[i][1]
            out.append(f'<rect x="{fmt(cx - bw / 2)}" y="{fmt(by)}" width="{fmt(bw)}" height="{fmt(bh)}" rx="3" fill="{color}" fill-opacity="{0.92 if i < 2 else 0.72}"/>')
            out.append(f'<text x="{fmt(cx)}" y="{fmt(by - 4)}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--p-chart-ink)">{v:.1f}</text>')
            out.append(f'<text x="{fmt(cx)}" y="{pt + ph + 16}" text-anchor="middle" font-size="12" fill="var(--p-chart-muted)" transform="rotate(-35 {fmt(cx)} {pt + ph + 16})">{short_labels[i]}</text>')
        out.append("</svg></div>")
        return "\n".join(out)

    legend = (
        '<div class="chart-legend">'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--box" style="background:var(--p-chart-2);"></span>Standard prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--box" style="background:var(--p-chart-1);"></span>CoT (Annotators A/B/C &amp; concise)</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--box" style="background:var(--p-chart-3);"></span>GSM8K training exemplars (α/β/γ)</span>'
        '</div>'
    )
    def grid(w: int) -> str:
        return (
            '<div class="chart-grid chart-grid--2">'
            f'{bar_panel("GSM8K", COT_FIG6_GSM8K, 21.0, [0, 5, 10, 15, 20], w)}'
            f'{bar_panel("MAWPS", COT_FIG6_MAWPS, 65.0, [0, 20, 40, 60], w)}</div>'
        )

    return legend + by_width(by_very_wide(grid(400), grid(640)), grid(320))


def render_cot_fig7_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        + line_key("Standard prompting", "var(--p-chart-ink)", DASH_STD, 1.8)
        + line_key("Chain-of-thought", "var(--p-chart-1)")
        + line_key("Prior supervised best", "var(--p-chart-2)", DASH_PRIOR, 1.8)
        + line_key("Human", "var(--p-chart-3)", DASH_HUMAN, 1.8)
        + '</div>'
    )
    panels = [
        _mini_log_panel_svg(name, "Solve rate (%)", [8, 62, 540], std, cot, ymin, ymax, yticks, [8, 62, 540], prior=prior, human=human)
        for name, ymin, ymax, yticks, std, cot, prior, human in COT_FIG7_PANELS
    ]
    return f'{legend}<div class="chart-grid chart-grid--5">{"".join(panels)}</div>'


def render_cot_fig8_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        + line_key("Standard prompting", "var(--p-chart-ink)", DASH_STD, 1.8)
        + line_key("Chain-of-thought prompting", "var(--p-chart-1)")
        + '</div>'
    )
    panels = [
        _mini_log_panel_svg(name, "Solve rate (%)", [8, 62, 540], std, cot, ymin, ymax, yticks, [8, 62, 540])
        for name, ymin, ymax, yticks, std, cot in COT_FIG8_PANELS
    ]
    return f'{legend}<div class="chart-grid chart-grid--4">{"".join(panels)}</div>'


def render_cot_fig11_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        + line_key("Standard prompting", "var(--p-chart-ink)", DASH_STD, 1.8)
        + line_key("Chain-of-thought prompting", "var(--p-chart-1)")
        + '</div>'
    )
    panels = []
    for name, max_k, ymax, yticks, xticks, std, cot in COT_FIG11_PANELS:
        w, h = 290, 210
        pl, pr, pt, pb = 46, 14, 28, 38
        pw, ph = w - pl - pr, h - pt - pb

        def mx(k: int) -> float:
            return pl + (k - 0.6) / (max_k + 0.4 - 0.6) * pw

        def my(v: float) -> float:
            return pt + (1.0 - v / ymax) * ph

        p = [
            '<div class="chart-panel">',
            f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{esc(name)} vs number of exemplars">',
            f'<text x="{fmt(pl + pw / 2)}" y="18" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--p-chart-ink)">{esc_text(name)}</text>',
        ]
        for yt in yticks:
            yy = my(yt)
            p.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)" stroke-width="0.9"/>')
            p.append(f'<text x="{pl - 6}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12.5" fill="var(--p-chart-muted)">{yt}</text>')
        for xt in xticks:
            xx = mx(xt)
            p.append(f'<text x="{fmt(xx)}" y="{pt + ph + 16}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)">{xt}</text>')
        p.append(f'<text x="14" y="{fmt(pt + ph / 2)}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)" transform="rotate(-90 14 {fmt(pt + ph / 2)})">Solve rate (%)</text>')
        p.append(f'<text x="{fmt(pl + pw / 2)}" y="{h - 5}" text-anchor="middle" font-size="12.5" fill="var(--p-chart-muted)">Few-shot exemplars</text>')
        p.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')
        p.append(f'<line x1="{pl}" y1="{pt + ph}" x2="{pl + pw}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.1"/>')
        std_pts = " ".join(f"{fmt(mx(i + 1))},{fmt(my(v))}" for i, v in enumerate(std))
        cot_pts = " ".join(f"{fmt(mx(i + 1))},{fmt(my(v))}" for i, v in enumerate(cot))
        p.append(f'<polyline fill="none" stroke="var(--p-chart-ink)" stroke-width="1.8" stroke-dasharray="{DASH_STD}" points="{std_pts}"/>')
        p.append(f'<polyline fill="none" stroke="var(--p-chart-1)" stroke-width="2.2" points="{cot_pts}"/>')
        for i, v in enumerate(std):
            p.append(f'<circle cx="{fmt(mx(i + 1))}" cy="{fmt(my(v))}" r="2.6" fill="var(--p-chart-ink)"/>')
        for i, v in enumerate(cot):
            p.append(f'<circle cx="{fmt(mx(i + 1))}" cy="{fmt(my(v))}" r="3.8" fill="var(--p-chart-bg)" stroke="var(--p-chart-1)" stroke-width="2"/>')
        p.append("</svg></div>")
        panels.append("\n".join(p))
    return f'{legend}<div class="chart-grid chart-grid--5">{"".join(panels)}</div>'


def render_cot_fig3_cards() -> str:
    cards = []
    for title, q, cot, ans in COT_FIG3_CARDS:
        cards.append(
            f'<div class="example-card">'
            f'<h4>{esc_text(title)}</h4>'
            f'<p>{esc_text(q)}</p>'
            f'<p><mark class="cot-hl">{esc_text(cot)}</mark> {esc_text(ans)}</p>'
            f'</div>'
        )
    return f'<div class="example-grid">{"".join(cards)}</div>'


def render_cot_fig10_cards() -> str:
    rows = []
    for q, bad, good in COT_FIG10_ROWS:
        rows.append(
            '<div class="cmp-grid">'
            f'<div class="cmp-col"><h4>Question</h4><p>{esc_text(q)}</p></div>'
            f'<div class="cmp-col cmp-col--bad"><h4>PaLM 62B output</h4><p>{esc_text(bad)}</p></div>'
            f'<div class="cmp-col cmp-col--good"><h4>PaLM 540B output</h4><p>{esc_text(good)}</p></div>'
            '</div>'
        )
    return "\n".join(rows)


# ---------------------------------------------------------------------------
# HTML conversion engine
# ---------------------------------------------------------------------------

@dataclass
class ConvertState:
    paper_key: str
    newcite_fixups: dict[str, tuple[str, str]] = field(default_factory=dict)
    figure_renderers: dict[str, object] = field(default_factory=dict)
    footnotes: list[tuple[int, str]] = field(default_factory=list)
    toc: list[tuple[int, str, str]] = field(default_factory=list)  # (level, id, label)


def clean_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def convert_mathml(math_tag: Tag) -> str:
    """Emit clean native MathML without LaTeXML intents, classes, or TeX annotations."""
    display = math_tag.get("display", "inline")
    if display not in ("inline", "block"):
        display = "inline"
    alt = math_tag.get("alttext", "").strip()
    attrs = [f'display="{display}"']
    if alt:
        attrs.append(f'aria-label="{esc(alt)}"')

    sem = math_tag.find("semantics", recursive=False)
    if sem is not None:
        inner_nodes = [c for c in sem.children if not (isinstance(c, Tag) and c.name in ("annotation", "annotation-xml"))]
    else:
        inner_nodes = list(math_tag.children)

    inner = "".join(_convert_mathml_node(c) for c in inner_nodes)
    return f"<math {' '.join(attrs)}>{inner}</math>"


def _convert_mathml_node(node: object) -> str:
    if isinstance(node, NavigableString):
        return esc_text(str(node))
    if not isinstance(node, Tag):
        return ""
    tag = node.name.lower()
    if tag in ("annotation", "annotation-xml"):
        return ""
    if tag == "semantics":
        return "".join(_convert_mathml_node(c) for c in node.children)
    if tag not in MATHML_TAGS:
        return "".join(_convert_mathml_node(c) for c in node.children)
    attrs = []
    for k, v in node.attrs.items():
        kl = k.lower()
        if kl in MATHML_KEEP_ATTRS and isinstance(v, str) and v:
            attrs.append(f'{kl}="{esc(v)}"')
    attr_str = (" " + " ".join(attrs)) if attrs else ""
    children_html = "".join(_convert_mathml_node(c) for c in node.children)
    return f"<{tag}{attr_str}>{children_html}</{tag}>"


def _classes(tag: Tag) -> set[str]:
    cls = tag.get("class")
    if isinstance(cls, list):
        return set(cls)
    if isinstance(cls, str):
        return set(cls.split())
    return set()


def _style_str(tag: Tag) -> str:
    return str(tag.get("style") or "")


def render_inline_children(tag: Tag, state: ConvertState) -> str:
    return "".join(render_inline_node(c, state) for c in tag.children)


def render_inline_node(node: object, state: ConvertState) -> str:
    if isinstance(node, NavigableString):
        return esc_text(str(node))
    if not isinstance(node, Tag):
        return ""

    name = node.name.lower()
    cls = _classes(node)
    style = _style_str(node)
    el_id = node.get("id", "")

    if name in ("script", "style", "svg", "object"):
        return ""
    if "ltx_ERROR" in cls or "ltx_phantom" in cls or "visibility:hidden" in style.replace(" ", ""):
        return ""
    if "ltx_listing_data" in cls or "ltx_pagination" in cls:
        return ""
    if name == "math":
        return convert_mathml(node)
    if name == "br":
        return "<br>"
    if "ltx_note" in cls and "ltx_role_footnote" in cls:
        return _extract_footnote(node, state)
    if "ltx_tag_item" in cls:
        return ""
    if name == "cite":
        return render_inline_children(node, state)
    if name == "a":
        href = (node.get("href") or "").strip()
        inner = render_inline_children(node, state)
        if not href:
            return inner
        if href.startswith(("#", "http://", "https://", "mailto:")):
            ext = href.startswith(("http://", "https://"))
            link_text = clean_whitespace(node.get_text())
            cls_attr = ' class="url-self"' if ext and (link_text.startswith("http") or link_text == href) else ""
            rel_attr = ' rel="noopener noreferrer"' if ext else ""
            tail = ")" if href.startswith("#bib.") and re.search(r"\(\d{4}[a-z]?$", link_text) else ""
            return f'<a href="{esc(href)}"{rel_attr}{cls_attr}>{inner}{tail}</a>'
        return inner
    if name in ("em", "i"):
        return f"<em>{render_inline_children(node, state)}</em>"
    if name in ("strong", "b"):
        return f"<strong>{render_inline_children(node, state)}</strong>"
    if name == "sup":
        return f"<sup>{render_inline_children(node, state)}</sup>"
    if name == "sub":
        return f"<sub>{render_inline_children(node, state)}</sub>"
    if name == "code":
        return f"<code>{render_inline_children(node, state)}</code>"
    if name == "span":
        if el_id in state.newcite_fixups:
            href, label = state.newcite_fixups[el_id]
            return f'<a href="{esc(href)}">{esc_text(label)}</a>'
        inner = render_inline_children(node, state)
        if not inner:
            return ""
        if clean_whitespace(node.get_text()) == "|" and "#808080" in style:
            return '<span class="subword-sep">|</span>'
        if "#e6e6ff" in style.lower():
            return f'<mark class="cot-hl">{inner}</mark>'
        if "#00733d" in style.lower() and "ltx_font_bold" in cls:
            return f'<strong class="gain">{inner}</strong>'
        if "ltx_font_typewriter" in cls:
            inner = f"<code>{inner}</code>"
        if "ltx_font_smallcaps" in cls:
            inner = f'<span class="sc">{inner}</span>'
        if "ltx_underline" in cls:
            inner = f'<span class="ul">{inner}</span>'
        if "ltx_emph" in cls or "ltx_font_italic" in cls:
            inner = f"<em>{inner}</em>"
        if "ltx_font_bold" in cls:
            inner = f"<strong>{inner}</strong>"
        return inner

    # Unwrap any other inline/wrapper container cleanly
    return render_inline_children(node, state)


def _extract_footnote(note_tag: Tag, state: ConvertState) -> str:
    content = note_tag.find("span", class_="ltx_note_content")
    if content is None:
        return ""
    # Skip leading duplicate mark/tag spans
    parts = []
    for child in content.children:
        if isinstance(child, Tag):
            ccls = _classes(child)
            if "ltx_note_mark" in ccls or "ltx_tag_note" in ccls:
                continue
        parts.append(render_inline_node(child, state))
    fn_html = "".join(parts).strip()
    fn_num = len(state.footnotes) + 1
    state.footnotes.append((fn_num, fn_html))
    return f'<sup class="fn-ref"><a href="#fn-{fn_num}" id="fnref-{fn_num}">[{fn_num}]</a></sup>'


def _extract_table_cell_content(cell: Tag, state: ConvertState) -> str:
    """Render cell contents, unwrapping LaTeXML inline-block width hacks cleanly."""
    blocks = []
    inline_buf = []

    def flush_inline() -> None:
        if inline_buf:
            s = "".join(inline_buf).strip()
            if s:
                blocks.append(s)
            inline_buf.clear()

    for child in cell.children:
        if isinstance(child, Tag) and "ltx_inline-block" in _classes(child):
            flush_inline()
            inner_p = child.find_all(["span", "p"], class_="ltx_p", recursive=False)
            if inner_p:
                for ip in inner_p:
                    txt = render_inline_children(ip, state).strip()
                    if txt:
                        blocks.append(txt)
            else:
                txt = render_inline_children(child, state).strip()
                if txt:
                    blocks.append(txt)
        elif isinstance(child, Tag) and child.name == "p":
            flush_inline()
            txt = render_inline_children(child, state).strip()
            if txt:
                blocks.append(txt)
        else:
            inline_buf.append(render_inline_node(child, state))
    flush_inline()
    return "<br>".join(blocks)


def render_table_element(tbl: Tag, state: ConvertState) -> str:
    def render_row(tr: Tag, head: bool = False) -> str:
        tr_cls = _classes(tr)
        row_classes = []
        if "ltx_border_t" in tr_cls or "ltx_border_tt" in tr_cls:
            row_classes.append("rule-top")
        rc_attr = f' class="{" ".join(row_classes)}"' if row_classes else ""
        cells = []
        first = True
        for c in tr.children:
            if not isinstance(c, Tag) or c.name not in ("th", "td"):
                continue
            ccls = _classes(c)
            tag_name = c.name
            if tag_name == "th" and not head and not first and "ltx_th_column" not in ccls:
                tag_name = "td"
            first = False
            out_cls = []
            if "ltx_align_right" in ccls:
                out_cls.append("num")
            elif "ltx_align_center" in ccls:
                out_cls.append("ctr")
            if "ltx_border_t" in ccls or "ltx_border_tt" in ccls:
                out_cls.append("rule-top")
            attrs = []
            if out_cls:
                attrs.append(f'class="{" ".join(out_cls)}"')
            if tag_name == "th":
                scope = "col" if "ltx_th_column" in ccls else ("row" if "ltx_th_row" in ccls else "")
                if scope:
                    attrs.append(f'scope="{scope}"')
            for span_attr in ("colspan", "rowspan"):
                val = c.get(span_attr)
                if val and str(val).isdigit() and int(val) > 1:
                    attrs.append(f'{span_attr}="{int(val)}"')
            attr_s = (" " + " ".join(attrs)) if attrs else ""
            content = _extract_table_cell_content(c, state)
            plain = re.sub(r"<[^>]+>", "", content).strip()
            if len(plain) <= 18 and "<br" not in content:
                if 'class="' in attr_s:
                    attr_s = attr_s.replace('class="', 'class="nw ', 1)
                else:
                    attr_s = ' class="nw"' + attr_s
            cells.append(f"<{tag_name}{attr_s}>{content}</{tag_name}>")
        return f"<tr{rc_attr}>{''.join(cells)}</tr>"

    parts = ['<div class="table-scroll"><table>']
    sections = [c for c in tbl.children if isinstance(c, Tag) and c.name in ("thead", "tbody", "tfoot")]
    if sections:
        # Fold LaTeXML's dangling rowspan continuation rows in <tfoot> back into <tbody>
        # (e.g. Table 1's "(shortlist: 50 000)" row).
        sec_rows: list[tuple[str, list[Tag]]] = [
            (sec.name, sec.find_all("tr", recursive=False)) for sec in sections
        ]
        for idx in range(len(sec_rows) - 1):
            if sec_rows[idx][0] != "tbody" or sec_rows[idx + 1][0] != "tfoot":
                continue
            body_trs = sec_rows[idx][1]
            foot_trs = sec_rows[idx + 1][1]
            if not body_trs or not foot_trs:
                continue
            last_cells = [c for c in body_trs[-1].children if isinstance(c, Tag) and c.name in ("th", "td")]
            max_rs = max(
                (int(c["rowspan"]) for c in last_cells if str(c.get("rowspan", "")).isdigit()),
                default=1,
            )
            extra = max_rs - 1
            if extra > 0 and len(foot_trs) >= extra:
                body_trs.extend(foot_trs[:extra])
                sec_rows[idx + 1] = ("tfoot", foot_trs[extra:])
        for sec_name, trs in sec_rows:
            if not trs:
                continue
            rows_html = "".join(render_row(r, sec_name == "thead") for r in trs)
            parts.append(f"<{sec_name}>{rows_html}</{sec_name}>")
    else:
        rows_html = "".join(render_row(r) for r in tbl.find_all("tr", recursive=False))
        parts.append(f"<tbody>{rows_html}</tbody>")
    parts.append("</table></div>")
    return "".join(parts)


def render_algorithm_listing(fig: Tag, state: ConvertState) -> str:
    code_text = ""
    # Prefer the exact verbatim source listing embedded by LaTeXML as base64 plain text,
    # preserving original indentation, blank lines, and ASCII quotes without HTML collapsing.
    data_link = fig.select_one(".ltx_listing_data a[href]")
    if data_link is not None:
        href = (data_link.get("href") or "").strip()
        if href.startswith("data:text/plain;base64,"):
            payload = href.split(",", 1)[1]
            code_text = base64.b64decode(payload).decode("utf-8").replace("\r\n", "\n").rstrip("\n")
    if not code_text:
        code_lines = []
        for line_div in fig.find_all("div", class_="ltx_listingline"):
            code_lines.append(line_div.get_text().rstrip("\r\n").replace("\u2019", "'"))
        code_text = "\n".join(code_lines).rstrip("\n")
    cap = fig.find("figcaption", class_="ltx_caption")
    cap_html = f"<figcaption>{render_inline_children(cap, state).strip()}</figcaption>" if cap else ""
    fid = fig.get("id", "")
    id_attr = f' id="{esc(fid)}"' if fid else ""
    return f'<figure{id_attr} class="paper-fig"><pre><code>{esc_text(code_text)}</code></pre>{cap_html}</figure>'


def render_figure(fig: Tag, state: ConvertState) -> str:
    fid = fig.get("id", "")
    cls = _classes(fig)
    cap = fig.find("figcaption", class_="ltx_caption")
    cap_text = clean_whitespace(cap.get_text()) if cap else ""
    cap_html = render_inline_children(cap, state).strip() if cap else ""
    id_attr = f' id="{esc(fid)}"' if fid else ""

    if "ltx_float_algorithm" in cls or fig.find("div", class_="ltx_listing") is not None:
        return render_algorithm_listing(fig, state)

    if "ltx_table" in cls:
        tbl = fig.find("table")
        if tbl is None:
            return ""
        # Preserve caption-above vs caption-below order
        cap_first = False
        if cap is not None:
            for c in fig.children:
                if c is cap:
                    cap_first = True
                    break
                if c is tbl:
                    break
        tbl_html = render_table_element(tbl, state)
        if cap_html:
            fc = f'<figcaption class="cap-top">{cap_html}</figcaption>' if cap_first else f"<figcaption>{cap_html}</figcaption>"
            body = f"{fc}{tbl_html}" if cap_first else f"{tbl_html}{fc}"
        else:
            body = tbl_html
        return f'<figure{id_attr} class="paper-table">{body}</figure>'

    # Match custom inline SVG / structured figure renderers by figure number
    m = re.match(r"Figure\s+(\d+)\s*:", cap_text)
    if m:
        key = f"Figure {m.group(1)}"
        renderer = state.figure_renderers.get(key)
        if renderer is not None:
            visual_html = renderer()
            fc = f"<figcaption>{cap_html}</figcaption>" if cap_html else ""
            if 'class="chart-grid' not in visual_html and "paper-svg-wrap" in visual_html:
                return f'<figure{id_attr} class="paper-fig paper-fig--side"><div class="fig-visual">{visual_html}</div>{fc}</figure>'
            return f'<figure{id_attr} class="paper-fig">{visual_html}{fc}</figure>'

    # Fallback: keep caption text if an unexpected figure appears
    if cap_html:
        return f'<figure{id_attr} class="paper-fig"><figcaption>{cap_html}</figcaption></figure>'
    return ""


def render_list(lst: Tag, state: ConvertState) -> str:
    tag_name = lst.name
    items = []
    for li in lst.find_all("li", recursive=False):
        parts = []
        for child in li.children:
            if isinstance(child, Tag):
                ccls = _classes(child)
                if "ltx_tag_item" in ccls:
                    continue
                if child.name == "div" and "ltx_para" in ccls:
                    parts.append(render_block_children(child, state))
                    continue
                if child.name in ("ul", "ol"):
                    parts.append(render_list(child, state))
                    continue
                if child.name == "p":
                    txt = render_inline_children(child, state).strip()
                    if txt:
                        parts.append(f"<p>{txt}</p>")
                    continue
            parts.append(render_inline_node(child, state))
        items.append(f"<li>{''.join(parts).strip()}</li>")
    return f"<{tag_name}>{''.join(items)}</{tag_name}>"


def render_bibliography(sec: Tag, state: ConvertState) -> str:
    sid = sec.get("id", "bib")
    title_el = sec.find(["h2", "h3", "h4"], class_="ltx_title", recursive=False)
    heading = clean_whitespace(title_el.get_text()) if title_el else "References"
    state.toc.append((2, sid, heading))
    items = []
    for li in sec.find_all("li", class_="ltx_bibitem"):
        bid = li.get("id", "")
        bid_attr = f' id="{esc(bid)}"' if bid else ""
        tag_span = li.find("span", class_="ltx_tag_bibitem")
        tag_text = re.sub(r"(\(\d{4}[a-z]?)\]$", r"\1)]", clean_whitespace(tag_span.get_text())) if tag_span else ""
        tag_html = f'<span class="bib-tag">{esc_text(tag_text)}</span> ' if tag_span else ""
        blocks = []
        for blk in li.find_all("span", class_="ltx_bibblock", recursive=False):
            t = render_inline_children(blk, state).strip()
            t = re.sub(r"\s+", " ", t)
            if t:
                blocks.append(t)
        items.append(f"<li{bid_attr}>{tag_html}{' '.join(blocks)}</li>")
    return f'<section id="{esc(sid)}" class="paper-bibliography"><h2>{esc_text(heading)}</h2><ul class="paper-biblist">{"".join(items)}</ul></section>'


def render_block_children(container: Tag, state: ConvertState) -> str:
    out = []
    for child in container.children:
        if isinstance(child, NavigableString):
            txt = str(child).strip()
            if txt:
                out.append(f"<p>{esc_text(txt)}</p>")
            continue
        if not isinstance(child, Tag):
            continue
        name = child.name.lower()
        cls = _classes(child)

        if name in ("script", "style") or "ltx_pagination" in cls:
            continue
        if "ltx_ERROR" in cls:
            continue
        if name == "h1" and "ltx_title_document" in cls:
            continue
        if "ltx_authors" in cls:
            continue
        if "ltx_abstract" in cls:
            aid = child.get("id", "abstract1")
            state.toc.append((2, aid, "Abstract"))
            paras = []
            for p in child.find_all("p", class_="ltx_p", recursive=False):
                t = render_inline_children(p, state).strip()
                if t:
                    paras.append(f"<p>{t}</p>")
            out.append(f'<section id="{esc(aid)}" class="paper-abstract"><h2>Abstract</h2>{"".join(paras)}</section>')
            continue
        if name == "section":
            out.append(render_section(child, state))
            continue
        if name == "figure":
            rendered = render_figure(child, state)
            if rendered:
                out.append(rendered)
            continue
        if name == "div" and "ltx_para" in cls:
            inner = render_block_children(child, state)
            if inner:
                out.append(inner)
            continue
        if name == "p":
            txt = render_inline_children(child, state).strip()
            if txt:
                out.append(f"<p>{txt}</p>")
            continue
        if name in ("ul", "ol"):
            out.append(render_list(child, state))
            continue
        if name == "blockquote":
            out.append(f"<blockquote>{render_block_children(child, state)}</blockquote>")
            continue
        if name == "table":
            out.append(f'<figure class="paper-table">{render_table_element(child, state)}</figure>')
            continue
        if name in ("h2", "h3", "h4", "h5", "h6") and "ltx_title" in cls:
            out.append(f"<h4>{render_inline_children(child, state).strip()}</h4>")
            continue
        # Fallback unwrap
        inner = render_block_children(child, state)
        if inner:
            out.append(inner)
    return "\n".join(out)


def render_section(sec: Tag, state: ConvertState) -> str:
    cls = _classes(sec)
    if "ltx_bibliography" in cls:
        return render_bibliography(sec, state)

    sid = sec.get("id", "")
    id_attr = f' id="{esc(sid)}"' if sid else ""

    if "ltx_subsection" in cls:
        htag, level = "h3", 3
    elif "ltx_subsubsection" in cls or "ltx_paragraph" in cls:
        htag, level = "h4", 4
    else:
        htag, level = "h2", 2

    title_el = sec.find(["h2", "h3", "h4", "h5", "h6"], class_="ltx_title", recursive=False)
    heading_html = ""
    if title_el is not None:
        heading_plain = clean_whitespace(title_el.get_text())
        heading_html = f"<{htag}>{render_inline_children(title_el, state).strip()}</{htag}>"
        heading_html = re.sub(r"Appendix ([A-Z])\s*((?:<[^>]*>)*)\s*Appendix:", r"Appendix \1\2:", heading_html)
        heading_plain = re.sub(r"^Appendix ([A-Z])\s*Appendix:", r"Appendix \1:", heading_plain)
        if sid and level in (2, 3):
            state.toc.append((level, sid, heading_plain))

    parts = []
    for child in sec.children:
        if child is title_el:
            continue
        if not isinstance(child, Tag):
            continue
        rendered = _render_single_block(child, state)
        if rendered:
            parts.append(rendered)

    return f'<section{id_attr}>{heading_html}\n{"".join(parts)}</section>'


def _render_single_block(child: Tag, state: ConvertState) -> str:
    name = child.name.lower()
    cls = _classes(child)
    if name in ("script", "style") or "ltx_pagination" in cls or "ltx_ERROR" in cls:
        return ""
    if name == "section":
        return render_section(child, state) + "\n"
    if name == "figure":
        r = render_figure(child, state)
        return (r + "\n") if r else ""
    if name == "div" and "ltx_para" in cls:
        r = render_block_children(child, state)
        return (r + "\n") if r else ""
    if name == "p":
        t = render_inline_children(child, state).strip()
        return f"<p>{t}</p>\n" if t else ""
    if name in ("ul", "ol"):
        return render_list(child, state) + "\n"
    if name == "blockquote":
        return f"<blockquote>{render_block_children(child, state)}</blockquote>\n"
    if name == "table":
        return f'<figure class="paper-table">{render_table_element(child, state)}</figure>\n'
    return render_block_children(child, state) + "\n"


def render_toc_html(toc: list[tuple[int, str, str]]) -> str:
    if not toc:
        return ""
    lines = ['<details class="paper-toc">', "<summary>Contents</summary>", "<ol>"]
    sub_open = False
    for level, sid, label in toc:
        if level == 2:
            if sub_open:
                lines.append("</ol></li>")
                sub_open = False
            elif lines[-1] != "<ol>":
                lines.append("</li>")
            lines.append(f'<li><a href="#{esc(sid)}">{esc_text(label)}</a>')
        else:
            if not sub_open:
                lines.append("<ol>")
                sub_open = True
            lines.append(f'<li><a href="#{esc(sid)}">{esc_text(label)}</a></li>')
    if sub_open:
        lines.append("</ol></li>")
    elif lines[-1] != "<ol>":
        lines.append("</li>")
    lines.extend(["</ol>", "</details>"])
    return "\n".join(lines)


def render_footnotes_section(footnotes: list[tuple[int, str]]) -> str:
    if not footnotes:
        return ""
    items = [
        f'<li id="fn-{n}">{fn_html} <a class="fn-back" href="#fnref-{n}" aria-label="Back to reference {n}">↩</a></li>'
        for n, fn_html in footnotes
    ]
    return f'<section id="footnotes" class="paper-footnotes"><h2>Footnotes</h2><ol>{"".join(items)}</ol></section>'


def wrap_paper_page(
    *,
    slug: str,
    title: str,
    authors: str,
    arxiv_id: str,
    toc_html: str,
    body_html: str,
    footnotes_html: str,
    aids: bool,
) -> str:
    arxiv_url = f"https://arxiv.org/abs/{arxiv_id}"
    left_out = (", and leaving out the conference checklist, version history and dataset-licence list"
                if slug == "chain-of-thought" else "")
    article = f"{body_html}\n{footnotes_html}"
    summary = glossary = ""
    if aids:
        article, summary, glossary = paper_aids.apply(slug, article)
    client = (Path(__file__).resolve().parent / "paper_client.js").read_text(encoding="utf-8")
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc_text(title)} · Papers · Learn</title>
  <link rel="stylesheet" href="../../assets/site.css">
  <link rel="stylesheet" href="../../assets/papers.css">
  <script src="../../assets/site.js"></script>
</head>
<body class="paper-page">
  <main class="paper-shell">
    <div class="paper-controls no-print" role="region" aria-label="Paper reading controls">
      <a class="paper-back" href="../">← All papers</a>
      <button type="button" class="paper-print-btn" id="paper-print-btn">Print / Save PDF</button>
    </div>

    <header class="paper-header">
      <h1>{esc_text(title)}</h1>
    </header>

    {summary}

    {toc_html}

    <article class="paper-source" data-no-concept>
{article}
    </article>

    {glossary}

    <p class="paper-attribution paper-credit">“{esc_text(title)}” by {esc_text(authors)}. <a href="{esc(arxiv_url)}" rel="noopener noreferrer">arXiv:{esc_text(arxiv_id)}</a>. Licensed <a href="{CC_BY_4_URL}" rel="license noopener noreferrer">CC BY 4.0</a>. Changes: adapted by reformatting, redrawing figures, adding notes{left_out}.</p>
  </main>
  <script>
{client}  </script>
</body>
</html>
"""


# ---------------------------------------------------------------------------
# Per-paper build configurations
# ---------------------------------------------------------------------------

def build_bpe_paper(src_dir: Path, aids: bool = True) -> str:
    html_text = (src_dir / "paper.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(html_text, "html.parser")
    article = soup.find("article", class_="ltx_document")
    if article is None:
        raise RuntimeError("Missing <article class='ltx_document'> in 1508.07909/paper.html")

    files = src_dir / "files"
    de_curves = [
        ("BPE-J90k", "var(--p-chart-2)", "", "2.2", files / "subword.de-bpej.table"),
        ("C2-50k", "var(--p-chart-5)", "2 3", "2.0", files / "subword.de-50k.table"),
        ("C2-300/500k", "var(--p-chart-1)", "6 4", "2.0", files / "subword.de-500k.table"),
        ("WDict", "var(--p-chart-ink)", "", "1.8", files / "subword.de-500kdict.table"),
        ("WUnk", "var(--p-chart-muted)", "2 3", "1.8", files / "subword.de-500knone.table"),
    ]
    ru_curves = [
        ("BPE-J90k", "var(--p-chart-2)", "", "2.2", files / "subword.ru-bpej.table"),
        ("C2-50k", "var(--p-chart-5)", "2 3", "2.0", files / "subword.ru-50k.table"),
        ("WDict", "var(--p-chart-ink)", "", "1.8", files / "subword.ru-500kdict.table"),
        ("WUnk", "var(--p-chart-muted)", "2 3", "1.8", files / "subword.ru-500knone.table"),
    ]

    state = ConvertState(
        paper_key="subword-bpe",
        newcite_fixups=BPE_NEWCITE_FIXUPS,
        figure_renderers={
            "Figure 1": render_bpe_fig1,
            "Figure 2": lambda: by_width(
                by_very_wide(
                    render_bpe_unigram_svg("English to German unigram F1 by training set frequency rank", 2_200_000.0, de_curves),
                    render_bpe_unigram_svg("English to German unigram F1 by training set frequency rank", 2_200_000.0, de_curves, w=1100, h=420),
                ),
                render_bpe_unigram_svg("English to German unigram F1 by training set frequency rank", 2_200_000.0, de_curves, w=360),
            ),
            "Figure 3": lambda: by_width(
                by_very_wide(
                    render_bpe_unigram_svg("English to Russian unigram F1 by training set frequency rank", 2_000_000.0, ru_curves),
                    render_bpe_unigram_svg("English to Russian unigram F1 by training set frequency rank", 2_000_000.0, ru_curves, w=1100, h=420),
                ),
                render_bpe_unigram_svg("English to Russian unigram F1 by training set frequency rank", 2_000_000.0, ru_curves, w=360),
            ),
        },
    )

    body_html = render_block_children(article, state)
    footnotes_html = render_footnotes_section(state.footnotes)
    toc_html = render_toc_html(state.toc)

    return wrap_paper_page(
        slug="subword-bpe",
        aids=aids,
        title="Neural Machine Translation of Rare Words with Subword Units",
        authors="Rico Sennrich, Barry Haddow, Alexandra Birch",
        arxiv_id="1508.07909",
        toc_html=toc_html,
        body_html=body_html,
        footnotes_html=footnotes_html,
    )


def trim_back_matter(article: Tag) -> None:
    """Leave out publisher back matter a reader does not need: the conference checklist, the version
    history and the dataset-licence list. Sections E.1 and E.2, which the publisher nested under
    "Version Control", move under their own appendix, "Appendix E Additional Details"."""
    for ident in ("Sx2", "Ax1.SS3"):
        section = article.find(id=ident)
        if section is None:
            raise RuntimeError(f"Missing section {ident} in 2201.11903/paper.html")
        section.decompose()
    history, appendix = article.find(id="Ax1"), article.find(id="A5")
    if history is None or appendix is None:
        raise RuntimeError("Missing section Ax1 or A5 in 2201.11903/paper.html")
    for ident in ("Ax1.SS1", "Ax1.SS2"):
        appendix.append(history.find(id=ident).extract())
    history.decompose()


def build_cot_paper(src_dir: Path, aids: bool = True) -> str:
    html_text = (src_dir / "paper.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(html_text, "html.parser")
    article = soup.find("article", class_="ltx_document")
    if article is None:
        raise RuntimeError("Missing <article class='ltx_document'> in 2201.11903/paper.html")
    trim_back_matter(article)

    state = ConvertState(
        paper_key="chain-of-thought",
        figure_renderers={
            "Figure 1": render_cot_fig1_cards,
            "Figure 2": lambda: paper_aids.bars(
                [(label, val, "" if "CoT" in label else "base") for label, val, _, _ in COT_FIG2_BARS], "%", 70),
            "Figure 3": render_cot_fig3_cards,
            "Figure 4": render_cot_fig4_svg,
            "Figure 5": lambda: '<div class="bars-grid bars-grid--2">' + "".join(
                f"<div><h4>{name}</h4>" + paper_aids.bars(
                    [(label, vals[i], "" if label.startswith("Chain") else "base") for label, vals, _ in COT_FIG5_SERIES], "%", 65) + "</div>"
                for i, name in enumerate(("LaMDA 137B", "PaLM 540B"))) + "</div>",
            "Figure 6": render_cot_fig6_svg,
            "Figure 7": render_cot_fig7_svg,
            "Figure 8": render_cot_fig8_svg,
            "Figure 9": lambda: '<div class="bars-grid bars-grid--3">' + "".join(
                f"<div><h4>{cat} ({total} errors)</h4>" + paper_aids.bars(
                    [("still wrong at 540B", total - fixed, "alt"), ("fixed by scaling", fixed, "")], "", 20) + "</div>"
                for cat, total, fixed in COT_FIG9_ERRORS) + "</div>",
            "Figure 10": render_cot_fig10_cards,
            "Figure 11": render_cot_fig11_svg,
        },
    )

    body_html = render_block_children(article, state)
    footnotes_html = render_footnotes_section(state.footnotes)
    toc_html = render_toc_html(state.toc)

    return wrap_paper_page(
        slug="chain-of-thought",
        aids=aids,
        title="Chain-of-Thought Prompting Elicits Reasoning in Large Language Models",
        authors="Jason Wei, Xuezhi Wang, Dale Schuurmans, Maarten Bosma, Brian Ichter, Fei Xia, Ed H. Chi, Quoc V. Le, Denny Zhou",
        arxiv_id="2201.11903",
        toc_html=toc_html,
        body_html=body_html,
        footnotes_html=footnotes_html,
    )


def render_all(src_root: Path = SRC_ROOT, aids: bool = True) -> dict[Path, str]:
    return {
        OUT_ROOT / "subword-bpe" / "index.html": build_bpe_paper(src_root / "1508.07909", aids),
        OUT_ROOT / "chain-of-thought" / "index.html": build_cot_paper(src_root / "2201.11903", aids),
    }


def main() -> int:
    outputs = render_all()
    for out_path, content in outputs.items():
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(content, encoding="utf-8", newline="\n")
        print(f"Wrote {out_path.relative_to(ROOT).as_posix()} ({len(content):,} chars)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
