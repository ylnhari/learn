#!/usr/bin/env python3
"""Deterministic converter for CC BY 4.0 research papers hosted under papers/.

Reads arXiv LaTeXML HTML sources (and gnuplot .table files) under _audit/src/
and writes clean, accessible, print-ready semantic HTML pages with native
MathML, inline SVG charts redrawn strictly from source data, attribution
headers, and clearly-marked explainer blocks excluded from print by default.

Dependencies: Python standard library + beautifulsoup4.
"""

from __future__ import annotations

import base64
import collections
from dataclasses import dataclass, field
import html
import math
from pathlib import Path
import re
import sys

from bs4 import BeautifulSoup, NavigableString, Tag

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


SCROLL_HINT = '<p class="paper-scroll-hint no-print">Scroll horizontally to view full figure →</p>'


def render_bpe_fig1_svg() -> str:
    """Clean inline SVG redrawing Figure 1 of 1508.07909."""
    rows = [
        ("r  ·", "r·"),
        ("l  o", "lo"),
        ("lo  w", "low"),
        ("e  r·", "er·"),
    ]
    lines = [
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        '<svg viewBox="0 0 520 198" role="img" aria-label="BPE merge operations: r plus end-of-word becomes r·, l o becomes lo, lo w becomes low, e r· becomes er·">',
        '<rect x="1" y="1" width="518" height="196" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)" stroke-width="1"/>',
        '<text x="150" y="26" text-anchor="middle" font-size="12" font-weight="600" fill="var(--p-chart-muted)">Most frequent pair</text>',
        '<text x="366" y="26" text-anchor="middle" font-size="12" font-weight="600" fill="var(--p-chart-muted)">Merged symbol</text>',
    ]
    for idx, (lhs, rhs) in enumerate(rows):
        y = 42 + idx * 36
        lines.append(
            f'<rect x="64" y="{y}" width="172" height="28" rx="6" fill="var(--p-surface-2)" stroke="var(--p-chart-grid)"/>'
            f'<text x="150" y="{y + 19}" text-anchor="middle" font-size="14" font-family="var(--site-f-mono)" fill="var(--p-chart-ink)">{esc_text(lhs)}</text>'
            f'<line x1="244" y1="{y + 14}" x2="276" y2="{y + 14}" stroke="var(--p-accent)" stroke-width="2"/>'
            f'<polygon points="274,{y + 9} 284,{y + 14} 274,{y + 19}" fill="var(--p-accent)"/>'
            f'<rect x="292" y="{y}" width="148" height="28" rx="6" fill="var(--p-accent-soft)" stroke="var(--p-accent)" stroke-width="1"/>'
            f'<text x="366" y="{y + 19}" text-anchor="middle" font-size="14" font-family="var(--site-f-mono)" font-weight="700" fill="var(--p-chart-ink)">{esc_text(rhs)}</text>'
        )
    lines.append("</svg></div>")
    return "\n".join(lines)


def render_bpe_unigram_svg(
    title: str,
    xmax: float,
    curves: list[tuple[str, str, str, str, Path]],
) -> str:
    """Render Figure 2 or Figure 3 of 1508.07909 from real gnuplot .table files."""
    w, h = 620, 340
    pl, pr, pt, pb = 58, 22, 30, 50
    pw, ph = w - pl - pr, h - pt - pb
    lx_min, lx_max = 0.0, math.log10(xmax)

    def map_x(val: float) -> float:
        return pl + (math.log10(val) - lx_min) / (lx_max - lx_min) * pw

    def map_y(val: float) -> float:
        return pt + (1.0 - val) * ph

    legend_items = []
    for label, color, dash, width, _ in curves:
        sw_cls = "chart-swatch"
        style = f"background:{color};height:3px;"
        if dash == "2 3":
            sw_cls += " chart-swatch--dotted"
            style = f"border-top-color:{color};"
        elif dash == "6 4":
            sw_cls += " chart-swatch--dashed"
            style = f"border-top-color:{color};"
        legend_items.append(
            f'<span class="chart-legend-item"><span class="{sw_cls}" style="{style}"></span>{esc_text(label)}</span>'
        )

    out = [
        f'<div class="chart-legend">{"".join(legend_items)}</div>',
        SCROLL_HINT,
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
    for ref_val, ref_lbl in ((50_000, "50,000"), (500_000, "500,000")):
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


def compute_bpe_demo_steps() -> list[tuple[tuple[str, str], int, dict[str, int]]]:
    """Deterministically run the first 6 merges of Algorithm 1 (1508.07909)."""
    vocab = {
        "l o w </w>": 5,
        "l o w e r </w>": 2,
        "n e w e s t </w>": 6,
        "w i d e s t </w>": 3,
    }
    steps = []
    for _ in range(6):
        pairs: dict[tuple[str, str], int] = collections.defaultdict(int)
        for word, freq in vocab.items():
            syms = word.split()
            for i in range(len(syms) - 1):
                pairs[(syms[i], syms[i + 1])] += freq
        best = max(pairs, key=pairs.get)
        best_count = pairs[best]
        bigram = re.escape(" ".join(best))
        pat = re.compile(r"(?<!\S)" + bigram + r"(?!\S)")
        merged = "".join(best)
        vocab = {pat.sub(merged, w): f for w, f in vocab.items()}
        steps.append((best, best_count, dict(vocab)))
    return steps


def render_bpe_explainer_svg() -> str:
    """Clean inline SVG illustrating exact Algorithm 1 BPE merge steps."""
    steps = compute_bpe_demo_steps()
    w, h = 640, 266
    out = [
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Step-by-step BPE merge trace from Algorithm 1">',
        f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)"/>',
        '<text x="16" y="24" font-size="12" font-weight="700" fill="var(--p-chart-muted)">STEP</text>',
        '<text x="68" y="24" font-size="12" font-weight="700" fill="var(--p-chart-muted)">MERGE (COUNT)</text>',
        '<text x="220" y="24" font-size="12" font-weight="700" fill="var(--p-chart-muted)">UPDATED VOCABULARY STATE</text>',
        f'<line x1="12" y1="32" x2="{w - 12}" y2="32" stroke="var(--p-chart-grid)"/>',
    ]
    for i, ((a, b), count, vocab) in enumerate(steps):
        y = 54 + i * 34
        da = a.replace("</w>", "·")
        db = b.replace("</w>", "·")
        dmerged = (a + b).replace("</w>", "·")
        if i % 2 == 1:
            out.append(f'<rect x="8" y="{y - 19}" width="{w - 16}" height="32" rx="5" fill="var(--p-surface-2)"/>')
        display_words = " | ".join(k.replace("</w>", "·") for k in vocab)
        out.append(
            f'<text x="22" y="{y + 2}" font-size="12" font-family="var(--site-f-mono)" font-weight="700" fill="var(--p-accent)">#{i + 1}</text>'
            f'<text x="68" y="{y + 2}" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-ink)">{esc_text(da)}+{esc_text(db)} → {esc_text(dmerged)} ({count})</text>'
            f'<text x="220" y="{y + 2}" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-muted)">{esc_text(display_words)}</text>'
        )
    out.append("</svg></div>")
    return "\n".join(out)


def render_cot_fig1_svg() -> str:
    """Two-panel clean inline SVG redrawing Figure 1 of 2201.11903 verbatim."""
    def panel(title: str, badge_bg: str, q1: str, a1: list[str], hl1: bool,
              q2: str, a2: list[str], hl2: bool, mark: str, mark_color: str) -> str:
        w, h = 380, 400
        lines = [
            '<div class="chart-panel">',
            f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)} example">',
            f'<text x="{w / 2}" y="22" text-anchor="middle" font-size="13.5" font-weight="700" fill="var(--p-chart-ink)">{esc_text(title)}</text>',
            f'<rect x="8" y="34" width="{w - 16}" height="224" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)" stroke-width="1.2"/>',
            f'<rect x="18" y="44" width="96" height="20" rx="10" fill="{badge_bg}"/>',
            '<text x="66" y="58" text-anchor="middle" font-size="12" font-weight="700" fill="var(--p-chart-ink)">Model Input</text>',
        ]
        cy = 84
        for ln in _wrap_text(q1, 48):
            lines.append(f'<text x="18" y="{cy}" font-size="12" fill="var(--p-chart-ink)">{esc_text(ln)}</text>')
            cy += 16
        cy += 6
        if hl1:
            box_h = len(a1) * 16 + 6
            lines.append(f'<rect class="svg-hl-box" x="14" y="{cy - 13}" width="{w - 28}" height="{box_h}" rx="4" fill="var(--p-hl)" stroke="var(--p-accent)" stroke-width="0.6" stroke-opacity="0.45"/>')
        for ln in a1:
            lines.append(f'<text x="18" y="{cy}" font-size="12" fill="var(--p-chart-ink)">{esc_text(ln)}</text>')
            cy += 16
        cy += 6
        for ln in _wrap_text(q2, 48):
            lines.append(f'<text x="18" y="{cy}" font-size="12" fill="var(--p-chart-ink)">{esc_text(ln)}</text>')
            cy += 16

        # Output box (sized to hold the verbatim 4-line CoT output cleanly)
        lines.append(f'<rect x="8" y="268" width="{w - 16}" height="122" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)" stroke-width="1.2"/>')
        lines.append('<rect x="18" y="278" width="104" height="20" rx="10" fill="var(--p-surface-2)"/>')
        lines.append('<text x="70" y="292" text-anchor="middle" font-size="12" font-weight="700" fill="var(--p-chart-ink)">Model Output</text>')
        oy = 318
        if hl2:
            box_h2 = len(a2) * 16 + 6
            lines.append(f'<rect class="svg-hl-box" x="14" y="{oy - 13}" width="{w - 58}" height="{box_h2}" rx="4" fill="var(--p-hl)" stroke="var(--p-accent)" stroke-width="0.6" stroke-opacity="0.45"/>')
        for ln in a2:
            lines.append(f'<text x="18" y="{oy}" font-size="12" fill="var(--p-chart-ink)">{esc_text(ln)}</text>')
            oy += 16
        lines.append(f'<text x="{w - 28}" y="346" text-anchor="middle" font-size="20" font-weight="700" fill="{mark_color}">{mark}</text>')
        lines.append("</svg></div>")
        return "\n".join(lines)

    p1 = panel(
        "Standard Prompting",
        "var(--p-surface-2)",
        "Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can has 3 tennis balls. How many tennis balls does he have now?",
        ["A: The answer is 11."],
        False,
        "Q: The cafeteria had 23 apples. If they used 20 to make lunch and bought 6 more, how many apples do they have?",
        ["A: The answer is 27."],
        False,
        "✗",
        "var(--p-bad)",
    )
    p2 = panel(
        "Chain-of-Thought Prompting",
        "var(--p-accent-soft)",
        "Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can has 3 tennis balls. How many tennis balls does he have now?",
        [
            "A: Roger started with 5 balls. 2 cans of 3",
            "tennis balls each is 6 tennis balls.",
            "5 + 6 = 11. The answer is 11.",
        ],
        True,
        "Q: The cafeteria had 23 apples. If they used 20 to make lunch and bought 6 more, how many apples do they have?",
        [
            "A: The cafeteria had 23 apples originally.",
            "They used 20 to make lunch. So they had",
            "23 - 20 = 3. They bought 6 more apples, so",
            "they have 3 + 6 = 9. The answer is 9.",
        ],
        True,
        "✓",
        "var(--p-gain)",
    )
    return f'<div class="chart-grid chart-grid--2">{p1}{p2}</div>'


def _wrap_text(text: str, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        if not cur:
            cur = w
        elif len(cur) + 1 + len(w) <= width:
            cur += " " + w
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def render_cot_fig2_svg() -> str:
    """Clean inline SVG bar chart redrawing Figure 2 of 2201.11903."""
    w, h = 560, 265
    pl, pr, pt, pb = 54, 24, 26, 62
    pw, ph = w - pl - pr, h - pt - pb
    ymax = 70.0
    out = [
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="GSM8K solve rate bar chart: Finetuned GPT-3 175B 33%, Prior best 55%, PaLM 540B standard 18%, PaLM 540B chain-of-thought 57%">',
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="var(--p-chart-bg)"/>',
    ]
    for tick in (0, 20, 40, 60):
        yy = pt + (1.0 - tick / ymax) * ph
        out.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)" stroke-width="1"/>')
        out.append(f'<text x="{pl - 8}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12" fill="var(--p-chart-muted)">{tick}</text>')
    out.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')
    out.append(f'<line x1="{pl}" y1="{pt + ph}" x2="{pl + pw}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')
    out.append(f'<text x="16" y="{fmt(pt + ph / 2)}" text-anchor="middle" font-size="12" fill="var(--p-chart-ink)" transform="rotate(-90 16 {fmt(pt + ph / 2)})">Solve rate (%)</text>')

    slot = pw / len(COT_FIG2_BARS)
    bar_w = min(68.0, slot * 0.6)
    for i, (label, val, color, hatched) in enumerate(COT_FIG2_BARS):
        cx = pl + slot * (i + 0.5)
        bh = val / ymax * ph
        by = pt + ph - bh
        out.append(f'<rect x="{fmt(cx - bar_w / 2)}" y="{fmt(by)}" width="{fmt(bar_w)}" height="{fmt(bh)}" rx="4" fill="{color}" fill-opacity="{"0.68" if hatched else "0.92"}" stroke="var(--p-chart-ink)" stroke-width="0.6"/>')
        out.append(f'<text x="{fmt(cx)}" y="{fmt(by - 7)}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p-chart-ink)">{val}%</text>')
        for li, part in enumerate(_wrap_text(label, 14)):
            out.append(f'<text x="{fmt(cx)}" y="{pt + ph + 18 + li * 14}" text-anchor="middle" font-size="12" fill="var(--p-chart-muted)">{esc_text(part)}</text>')
    out.append("</svg></div>")
    return "\n".join(out)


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
        out.append(f'<line x1="{pl}" y1="{fmt(py)}" x2="{pl + pw}" y2="{fmt(py)}" stroke="var(--p-chart-2)" stroke-width="1.8" stroke-dasharray="5 3"/>')
    if human is not None:
        hy = my(human)
        out.append(f'<line x1="{pl}" y1="{fmt(hy)}" x2="{pl + pw}" y2="{fmt(hy)}" stroke="var(--p-chart-3)" stroke-width="1.8" stroke-dasharray="5 3"/>')

    std_pts = " ".join(f"{fmt(mx(x))},{fmt(my(y))}" for x, y in zip(xs, ys_std))
    cot_pts = " ".join(f"{fmt(mx(x))},{fmt(my(y))}" for x, y in zip(xs, ys_cot))
    out.append(f'<polyline fill="none" stroke="var(--p-chart-ink)" stroke-width="1.8" points="{std_pts}"/>')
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
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-ink);"></span>Standard prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-1);"></span>Chain-of-thought prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--dashed" style="border-top-color:var(--p-chart-2);"></span>Prior supervised best</span>'
        '</div>'
    )
    panels = []
    for bench, ymax, yticks, prior, models in COT_FIG4_DATA:
        for model_name, xs, std, cot, xticks in models:
            panels.append(_mini_log_panel_svg(
                f"{bench} · {model_name}",
                "Solve rate (%)",
                xs, std, cot, -2.0, ymax, yticks, xticks, prior=prior,
            ))
    return f'{legend}<div class="chart-grid chart-grid--3">{"".join(panels)}</div>'


def render_cot_fig5_svg() -> str:
    w, h = 580, 265
    pl, pr, pt, pb = 54, 24, 22, 44
    pw, ph = w - pl - pr, h - pt - pb
    ymax = 65.0
    pat_overlays = [
        '<path d="M-2,2 L4,-4 M0,12 L12,0 M8,14 L14,8" stroke="#000000" stroke-width="1.3"/>',
        '<path d="M-2,8 L4,14 M0,0 L12,12 M8,-2 L14,4" stroke="#000000" stroke-width="1.3"/>',
        '<path d="M0,3 L12,3 M0,7 L12,7 M0,10.5 L12,10.5" stroke="#000000" stroke-width="1.2"/>',
        '<path d="M0,4 L12,4 M0,8.5 L12,8.5 M4,0 L4,12 M8.5,0 L8.5,12" stroke="#000000" stroke-width="1.0"/>',
        "",
    ]
    legend_parts = []
    for si, (lbl, _, c) in enumerate(COT_FIG5_SERIES):
        sw_fill = "#000000" if si == 4 else "#ffffff"
        overlay = (
            f'<g class="fig5-legend-pat"><rect x="0.6" y="0.6" width="10.8" height="10.8" rx="1.8" fill="{sw_fill}" stroke="#000000" stroke-width="0.9"/>{pat_overlays[si]}</g>'
        )
        legend_parts.append(
            f'<span class="chart-legend-item">'
            f'<svg class="chart-legend-swatch-svg" viewBox="0 0 12 12" aria-hidden="true">'
            f'<rect x="0.5" y="0.5" width="11" height="11" rx="2" fill="{c}"/>{overlay}</svg>'
            f'{esc_text(lbl)}</span>'
        )
    legend = "".join(legend_parts)
    out = [
        f'<div class="chart-legend">{legend}</div>',
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="GSM8K ablation study for LaMDA 137B and PaLM 540B">',
        '<defs>'
        '<pattern id="fig5-p0" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ffffff"/><line x1="0" y1="0" x2="0" y2="8" stroke="#000000" stroke-width="2.2"/></pattern>'
        '<pattern id="fig5-p1" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="8" height="8" fill="#ffffff"/><line x1="0" y1="0" x2="0" y2="8" stroke="#000000" stroke-width="2.2"/></pattern>'
        '<pattern id="fig5-p2" width="8" height="7" patternUnits="userSpaceOnUse"><rect width="8" height="7" fill="#ffffff"/><line x1="0" y1="3.5" x2="8" y2="3.5" stroke="#000000" stroke-width="2"/></pattern>'
        '<pattern id="fig5-p3" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill="#ffffff"/><line x1="0" y1="3.5" x2="7" y2="3.5" stroke="#000000" stroke-width="1.3"/><line x1="3.5" y1="0" x2="3.5" y2="7" stroke="#000000" stroke-width="1.3"/></pattern>'
        '</defs>',
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="var(--p-chart-bg)"/>',
    ]
    for tick in (0, 20, 40, 60):
        yy = pt + (1.0 - tick / ymax) * ph
        out.append(f'<line x1="{pl}" y1="{fmt(yy)}" x2="{pl + pw}" y2="{fmt(yy)}" stroke="var(--p-chart-grid)"/>')
        out.append(f'<text x="{pl - 8}" y="{fmt(yy + 4)}" text-anchor="end" font-size="12" fill="var(--p-chart-muted)">{tick}</text>')
    out.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')
    out.append(f'<line x1="{pl}" y1="{pt + ph}" x2="{pl + pw}" y2="{pt + ph}" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')
    out.append(f'<text x="16" y="{fmt(pt + ph / 2)}" text-anchor="middle" font-size="12" fill="var(--p-chart-ink)" transform="rotate(-90 16 {fmt(pt + ph / 2)})">GSM8K solve rate (%)</text>')

    groups = ["LaMDA 137B", "PaLM 540B"]
    gw = pw / 2
    bw = 32.0
    gap = 6.0
    total_bw = len(COT_FIG5_SERIES) * bw + (len(COT_FIG5_SERIES) - 1) * gap
    for gi, gname in enumerate(groups):
        gx = pl + gi * gw + (gw - total_bw) / 2
        for si, (_, vals, color) in enumerate(COT_FIG5_SERIES):
            v = vals[gi]
            bh = v / ymax * ph
            bx = gx + si * (bw + gap)
            by = pt + ph - bh
            out.append(f'<rect class="fig5-bar-{si}" x="{fmt(bx)}" y="{fmt(by)}" width="{fmt(bw)}" height="{fmt(bh)}" rx="3" fill="{color}"/>')
            out.append(f'<text x="{fmt(bx + bw / 2)}" y="{fmt(by - 5)}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--p-chart-ink)">{v:.1f}</text>')
        out.append(f'<text x="{fmt(pl + gi * gw + gw / 2)}" y="{pt + ph + 24}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p-chart-ink)">{gname}</text>')
    out.append("</svg></div>")
    return "\n".join(out)


def render_cot_fig6_svg() -> str:
    def bar_panel(title: str, vals: list[float], ymax: float, yticks: list[int]) -> str:
        w, h = 320, 250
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
    return f'{legend}<div class="chart-grid chart-grid--2">{bar_panel("GSM8K", COT_FIG6_GSM8K, 21.0, [0, 5, 10, 15, 20])}{bar_panel("MAWPS", COT_FIG6_MAWPS, 65.0, [0, 20, 40, 60])}</div>'


def render_cot_fig7_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-ink);"></span>Standard prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-1);"></span>Chain-of-thought</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--dashed" style="border-top-color:var(--p-chart-2);"></span>Prior supervised best</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--dashed" style="border-top-color:var(--p-chart-3);"></span>Human</span>'
        '</div>'
    )
    panels = [
        _mini_log_panel_svg(name, "Solve rate (%)", [8, 62, 540], std, cot, ymin, ymax, yticks, [8, 62, 540], prior=prior, human=human)
        for name, ymin, ymax, yticks, std, cot, prior, human in COT_FIG7_PANELS
    ]
    return f'{legend}<div class="chart-grid chart-grid--5">{"".join(panels)}</div>'


def render_cot_fig8_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-ink);"></span>Standard prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-1);"></span>Chain-of-thought prompting</span>'
        '</div>'
    )
    panels = [
        _mini_log_panel_svg(name, "Solve rate (%)", [8, 62, 540], std, cot, ymin, ymax, yticks, [8, 62, 540])
        for name, ymin, ymax, yticks, std, cot in COT_FIG8_PANELS
    ]
    return f'{legend}<div class="chart-grid chart-grid--2">{"".join(panels)}</div>'


def render_cot_fig9_svg() -> str:
    """Stacked horizontal bar chart redrawing fables/palm-error-analysis.pdf."""
    w, h = 580, 200
    pl, pr, pt, pb = 190, 26, 26, 36
    pw = w - pl - pr
    xmax = 22.0
    legend = (
        '<div class="chart-legend">'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--box" style="background:var(--p-chart-2);"></span>Still wrong at 540B</span>'
        '<span class="chart-legend-item"><span class="chart-swatch chart-swatch--box" style="background:var(--p-chart-1);"></span>Fixed by scaling 62B → 540B</span>'
        '</div>'
    )
    out = [
        legend,
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="PaLM 62B error categories fixed by 540B: Semantic understanding 6 of 20, One step missing 12 of 18, Other 4 of 7">',
        f'<rect x="0" y="0" width="{w}" height="{h}" fill="var(--p-chart-bg)"/>',
    ]
    for tick in (0, 5, 10, 15, 20):
        xx = pl + tick / xmax * pw
        out.append(f'<line x1="{fmt(xx)}" y1="{pt}" x2="{fmt(xx)}" y2="{h - pb}" stroke="var(--p-chart-grid)"/>')
        out.append(f'<text x="{fmt(xx)}" y="{h - pb + 16}" text-anchor="middle" font-size="12" fill="var(--p-chart-muted)">{tick}</text>')
    out.append(f'<text x="{fmt(pl + pw / 2)}" y="{h - 6}" text-anchor="middle" font-size="12" fill="var(--p-chart-ink)">Number of errors (out of 45 sampled from PaLM 62B)</text>')
    for i, (cat, total, fixed) in enumerate(COT_FIG9_ERRORS):
        rem = total - fixed
        y = pt + 12 + i * 44
        bh = 28
        w_rem = rem / xmax * pw
        w_fix = fixed / xmax * pw
        out.append(f'<text x="{pl - 12}" y="{y + 12}" text-anchor="end" font-size="12.5" font-weight="600" fill="var(--p-chart-ink)">{esc_text(cat)}</text>')
        out.append(f'<text x="{pl - 12}" y="{y + 26}" text-anchor="end" font-size="12" fill="var(--p-chart-muted)">{fixed}/{total} fixed</text>')
        out.append(f'<rect x="{pl}" y="{y}" width="{fmt(w_rem)}" height="{bh}" rx="3" fill="var(--p-chart-2)" fill-opacity="0.72"/>')
        out.append(f'<rect x="{fmt(pl + w_rem)}" y="{y}" width="{fmt(w_fix)}" height="{bh}" rx="3" fill="var(--p-chart-1)"/>')
        if w_rem >= 24:
            out.append(f'<text x="{fmt(pl + w_rem / 2)}" y="{y + 18}" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">{rem}</text>')
        if w_fix >= 22:
            out.append(f'<text x="{fmt(pl + w_rem + w_fix / 2)}" y="{y + 18}" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">{fixed}</text>')
    out.append(f'<line x1="{pl}" y1="{pt}" x2="{pl}" y2="{h - pb}" stroke="var(--p-chart-ink)" stroke-width="1.2"/>')
    out.append("</svg></div>")
    return "\n".join(out)


def render_cot_fig11_svg() -> str:
    legend = (
        '<div class="chart-legend">'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-ink);"></span>Standard prompting</span>'
        '<span class="chart-legend-item"><span class="chart-swatch" style="background:var(--p-chart-1);"></span>Chain-of-thought prompting</span>'
        '</div>'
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
        p.append(f'<polyline fill="none" stroke="var(--p-chart-ink)" stroke-width="1.8" points="{std_pts}"/>')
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


def render_cot_explainer_prompt_svg() -> str:
    """Original illustrative SVG comparing prompt structure without and with CoT."""
    w, h = 640, 210
    return "\n".join([
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Comparison of standard prompt versus chain-of-thought prompt using an original illustration">',
        f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)"/>',
        # Left panel: Standard
        '<rect x="16" y="18" width="292" height="174" rx="8" fill="var(--p-surface-2)" stroke="var(--p-chart-grid)"/>',
        '<text x="162" y="40" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p-chart-ink)">Without chain of thought</text>',
        '<text x="30" y="68" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-muted)">Q: 3 boxes × 4 pens. Give 2 away.</text>',
        '<text x="30" y="92" font-size="12" font-family="var(--site-f-mono)" font-weight="700" fill="var(--p-chart-ink)">A: 14  (jumps straight to output)</text>',
        '<rect x="30" y="114" width="264" height="58" rx="6" fill="var(--p-bad-soft)" stroke="var(--p-bad)" stroke-width="0.9"/>',
        '<text x="162" y="138" text-anchor="middle" font-size="12" fill="var(--p-chart-ink)">Single forward pass must</text>',
        '<text x="162" y="156" text-anchor="middle" font-size="12" fill="var(--p-chart-ink)">do every step at once</text>',
        # Right panel: CoT
        '<rect x="332" y="18" width="292" height="174" rx="8" fill="var(--p-accent-soft)" stroke="var(--p-accent)"/>',
        '<text x="478" y="40" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p-chart-ink)">With chain of thought</text>',
        '<text x="346" y="68" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-muted)">Q: 3 boxes × 4 pens. Give 2 away.</text>',
        '<text x="346" y="90" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-ink)">Step 1: 3 × 4 = 12 pens total.</text>',
        '<text x="346" y="110" font-size="12" font-family="var(--site-f-mono)" fill="var(--p-chart-ink)">Step 2: 12 − 2 = 10 pens left.</text>',
        '<rect x="346" y="124" width="264" height="48" rx="6" fill="var(--p-good-soft)" stroke="var(--p-gain)" stroke-width="0.9"/>',
        '<text x="478" y="153" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--p-chart-ink)">A: 10  (intermediate state visible)</text>',
        "</svg></div>",
    ])


def render_cot_explainer_ablation_svg() -> str:
    """Compact summary SVG of what each ablation isolates."""
    w, h = 640, 178
    rows = [
        ("Equation only", "Skips plain-English step breakdown → fails on hard wording"),
        ("Variable compute (dots)", "Extra tokens without words → matches baseline, no gain"),
        ("Reasoning after answer", "Answer generated before steps → no gain (order matters)"),
        ("Full chain of thought", "Natural-language steps before answer → large gains at scale"),
    ]
    out = [
        SCROLL_HINT,
        '<div class="paper-svg-wrap paper-svg-wrap--scroll">',
        f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="Summary of the three chain-of-thought ablations">',
        f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="10" fill="var(--p-chart-bg)" stroke="var(--p-chart-grid)"/>',
    ]
    for i, (name, note) in enumerate(rows):
        y = 20 + i * 36
        is_full = i == len(rows) - 1
        bg = "var(--p-good-soft)" if is_full else "var(--p-surface-2)"
        stroke = "var(--p-gain)" if is_full else "var(--p-chart-grid)"
        out.append(
            f'<rect x="14" y="{y}" width="186" height="28" rx="6" fill="{bg}" stroke="{stroke}"/>'
            f'<text x="24" y="{y + 19}" font-size="12" font-weight="700" fill="var(--p-chart-ink)">{esc_text(name)}</text>'
            f'<text x="214" y="{y + 19}" font-size="12" fill="var(--p-chart-muted)">{esc_text(note)}</text>'
        )
    out.append("</svg></div>")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# HTML conversion engine
# ---------------------------------------------------------------------------

@dataclass
class ConvertState:
    paper_key: str
    newcite_fixups: dict[str, tuple[str, str]] = field(default_factory=dict)
    figure_renderers: dict[str, object] = field(default_factory=dict)
    explainers_after: dict[str, str] = field(default_factory=dict)
    explainers_before: dict[str, str] = field(default_factory=dict)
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
            return f'<a href="{esc(href)}"{rel_attr}{cls_attr}>{inner}</a>'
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
    def render_row(tr: Tag) -> str:
        tr_cls = _classes(tr)
        row_classes = []
        if "ltx_border_t" in tr_cls or "ltx_border_tt" in tr_cls:
            row_classes.append("rule-top")
        rc_attr = f' class="{" ".join(row_classes)}"' if row_classes else ""
        cells = []
        for c in tr.children:
            if not isinstance(c, Tag) or c.name not in ("th", "td"):
                continue
            ccls = _classes(c)
            tag_name = c.name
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
            cells.append(f"<{tag_name}{attr_s}>{_extract_table_cell_content(c, state)}</{tag_name}>")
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
            rows_html = "".join(render_row(r) for r in trs)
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
        tag_html = f'<span class="bib-tag">{esc_text(clean_whitespace(tag_span.get_text()))}</span> ' if tag_span else ""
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

    prefix = state.explainers_before.get(sid, "")
    suffix = state.explainers_after.get(sid, "")
    sec_html = f'<section{id_attr}>{heading_html}\n{"".join(parts)}</section>'
    return "\n".join(x for x in (prefix, sec_html, suffix) if x)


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
    title: str,
    authors: str,
    affiliation: str,
    arxiv_id: str,
    arxiv_version_label: str,
    changes: str,
    toc_html: str,
    body_html: str,
    footnotes_html: str,
) -> str:
    arxiv_url = f"https://arxiv.org/abs/{arxiv_id}"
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
      <label class="paper-print-opt">
        <input type="checkbox" id="toggle-print-explain">
        Include explanations when printing
      </label>
      <button type="button" class="paper-print-btn" id="paper-print-btn">Print / Save PDF</button>
    </div>

    <aside class="paper-attribution" aria-label="Attribution and licence">
      <dl class="paper-attribution-grid">
        <dt>Paper</dt>
        <dd>{esc_text(title)}</dd>
        <dt>Authors</dt>
        <dd>{esc_text(authors)}</dd>
        <dt>Source</dt>
        <dd><a href="{esc(arxiv_url)}" rel="noopener noreferrer">{esc_text(arxiv_version_label)}</a></dd>
        <dt>Licence</dt>
        <dd><a href="{CC_BY_4_URL}" rel="noopener noreferrer">Creative Commons Attribution 4.0 International (CC BY 4.0)</a></dd>
        <dt>Changes</dt>
        <dd>{esc_text(changes)}</dd>
      </dl>
    </aside>

    {toc_html}

    <header class="paper-header">
      <h1>{esc_text(title)}</h1>
      <p class="paper-authors">{esc_text(authors)}</p>
      <p class="paper-affiliation">{esc_text(affiliation)}</p>
    </header>

    <article class="paper-source" data-no-concept>
{body_html}
{footnotes_html}
    </article>
  </main>
  <script>
    (function () {{
      var cb = document.getElementById('toggle-print-explain');
      var btn = document.getElementById('paper-print-btn');
      if (cb) {{
        cb.addEventListener('change', function () {{
          document.body.classList.toggle('print-include-explanations', cb.checked);
        }});
      }}
      if (btn) {{
        btn.addEventListener('click', function () {{
          window.print();
        }});
      }}
    }})();
  </script>
</body>
</html>
"""


# ---------------------------------------------------------------------------
# Per-paper build configurations
# ---------------------------------------------------------------------------

def build_bpe_paper(src_dir: Path) -> str:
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
            "Figure 1": render_bpe_fig1_svg,
            "Figure 2": lambda: render_bpe_unigram_svg(
                "English to German unigram F1 by training set frequency rank",
                2_200_000.0,
                de_curves,
            ),
            "Figure 3": lambda: render_bpe_unigram_svg(
                "English to Russian unigram F1 by training set frequency rank",
                2_000_000.0,
                ru_curves,
            ),
        },
        explainers_before={
            "S3": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>Why fixed word vocabularies hit a wall:</strong> Every rare name, compound word, or inflection outside the model’s 30k–50k word list collapses to a single unknown-word token. Breaking words into reusable subword pieces lets the same fixed-size vocabulary express virtually any word and learn rules like compounding or transliteration directly.</p>"
                "</aside>"
            ),
        },
        explainers_after={
            "S3.SS2": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>Tracing Algorithm 1 step by step:</strong> Starting from individual characters plus an end-of-word marker (<code>·</code>), each step merges the single most frequent adjacent pair across the weighted dictionary (breaking ties by first occurrence, matching Python 3.7+’s <code>max()</code>). Below are the exact first 6 merges computed from Algorithm 1’s dictionary (<code>low:5, lower:2, newest:6, widest:3</code>).</p>"
                f"{render_bpe_explainer_svg()}"
                "</aside>"
            ),
            "S4.SS2": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>Key takeaway from Tables 2 &amp; 3:</strong> Copying unknown words with a dictionary (WDict) helps somewhat when source and target share the Latin alphabet (English→German), but fails badly across alphabets (English→Russian OOV F₁ = 6.6%). Joint BPE (BPE-J90k) learns shared merges across both languages and lifts English→Russian OOV F₁ to 18.3% with no back-off dictionary at all.</p>"
                "</aside>"
            ),
        },
    )

    body_html = render_block_children(article, state)
    footnotes_html = render_footnotes_section(state.footnotes)
    toc_html = render_toc_html(state.toc)

    return wrap_paper_page(
        title="Neural Machine Translation of Rare Words with Subword Units",
        authors="Rico Sennrich, Barry Haddow, Alexandra Birch",
        affiliation="School of Informatics, University of Edinburgh",
        arxiv_id="1508.07909",
        arxiv_version_label="arXiv:1508.07909v5 [cs.CL] 10 Jun 2016",
        changes="Converted from arXiv LaTeXML HTML to a clean semantic web page with native MathML and collected footnotes; arXiv chrome, scripts, and styles removed; Figure 1 and the F₁ curves in Figures 2–3 redrawn as inline SVG from the source gnuplot .table files; 7 unresolved \\newcite markers restored from subword.tex; short clearly-labelled explainer notes added (excluded from print by default).",
        toc_html=toc_html,
        body_html=body_html,
        footnotes_html=footnotes_html,
    )


def build_cot_paper(src_dir: Path) -> str:
    html_text = (src_dir / "paper.html").read_text(encoding="utf-8")
    soup = BeautifulSoup(html_text, "html.parser")
    article = soup.find("article", class_="ltx_document")
    if article is None:
        raise RuntimeError("Missing <article class='ltx_document'> in 2201.11903/paper.html")

    state = ConvertState(
        paper_key="chain-of-thought",
        figure_renderers={
            "Figure 1": render_cot_fig1_svg,
            "Figure 2": render_cot_fig2_svg,
            "Figure 3": render_cot_fig3_cards,
            "Figure 4": render_cot_fig4_svg,
            "Figure 5": render_cot_fig5_svg,
            "Figure 6": render_cot_fig6_svg,
            "Figure 7": render_cot_fig7_svg,
            "Figure 8": render_cot_fig8_svg,
            "Figure 9": render_cot_fig9_svg,
            "Figure 10": render_cot_fig10_cards,
            "Figure 11": render_cot_fig11_svg,
        },
        explainers_after={
            "S2": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>Standard vs. chain-of-thought prompting at a glance:</strong> The model weights do not change at all. The only difference is that the few-shot prompt demonstrates intermediate reasoning steps before the final answer, giving the model scratchpad tokens to solve one sub-problem at a time.</p>"
                f"{render_cot_explainer_prompt_svg()}"
                "</aside>"
            ),
            "S3.SS2": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>What “emergent” means in Figure 4:</strong> For models smaller than about 10B parameters, chain-of-thought prompting often scores <em>worse</em> than standard prompting because smaller models produce fluent-sounding steps that contain logic or arithmetic mistakes. Gains begin to appear at intermediate scales (for example, PaLM 62B rises from 9.6% to 29.9% on GSM8K, and LaMDA 68B rises from 5.7% to 8.2%), and then widen sharply around 100B+ parameters—most strikingly on multi-step benchmarks like GSM8K.</p>"
                "</aside>"
            ),
            "S3.SS3": (
                '<aside class="paper-explain">'
                '<span class="paper-explain-badge">Explainer · Not part of the paper</span>'
                "<p><strong>Why the gains are not just extra tokens:</strong> On GSM8K, variable-compute-only and reasoning-after-answer stay within 0.4 points of standard prompting for both LaMDA 137B and PaLM 540B. Equation-only prompting gives modest help on GSM8K at 540B (21.7% vs. 17.9%) and larger gains on simpler math datasets (Table 6), but still falls far short of full natural-language chain-of-thought (56.5% on PaLM 540B GSM8K).</p>"
                f"{render_cot_explainer_ablation_svg()}"
                "</aside>"
            ),
        },
    )

    body_html = render_block_children(article, state)
    footnotes_html = render_footnotes_section(state.footnotes)
    toc_html = render_toc_html(state.toc)

    return wrap_paper_page(
        title="Chain-of-Thought Prompting Elicits Reasoning in Large Language Models",
        authors="Jason Wei, Xuezhi Wang, Dale Schuurmans, Maarten Bosma, Brian Ichter, Fei Xia, Ed H. Chi, Quoc V. Le, Denny Zhou",
        affiliation="Google Research, Brain Team",
        arxiv_id="2201.11903",
        arxiv_version_label="arXiv:2201.11903v6 [cs.CL] 10 Jan 2023",
        changes="Converted from arXiv LaTeXML HTML to a clean semantic web page with native MathML and collected footnotes; arXiv chrome, scripts, and styles removed; Figures 1, 2, 4, 5, 6, 7, 8, 9, and 11 redrawn as inline SVG from the LaTeX pgfplots and PDF sources; Figures 3 and 10 laid out as responsive comparison cards transcribed from the source PDFs; author list restored from neurips_2022.tex; short clearly-labelled explainer notes added (excluded from print by default).",
        toc_html=toc_html,
        body_html=body_html,
        footnotes_html=footnotes_html,
    )


def render_all(src_root: Path = SRC_ROOT) -> dict[Path, str]:
    return {
        OUT_ROOT / "subword-bpe" / "index.html": build_bpe_paper(src_root / "1508.07909"),
        OUT_ROOT / "chain-of-thought" / "index.html": build_cot_paper(src_root / "2201.11903"),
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
