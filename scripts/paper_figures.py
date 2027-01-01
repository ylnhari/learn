#!/usr/bin/env python3
"""Figure data and SVG renderers for build_papers.py.

Every number is copied from the paper sources; never invent one.
"""

from __future__ import annotations

import html
import math
from pathlib import Path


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
