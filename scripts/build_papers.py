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
from pathlib import Path
import re
import sys

from bs4 import BeautifulSoup, NavigableString, Tag

sys.path.insert(0, str(Path(__file__).resolve().parent))
import paper_aids
from paper_figures import (
    COT_FIG2_BARS,
    COT_FIG5_SERIES,
    COT_FIG9_ERRORS,
    by_very_wide,
    by_width,
    esc,
    esc_text,
    render_bpe_fig1,
    render_bpe_unigram_svg,
    render_cot_fig10_cards,
    render_cot_fig11_svg,
    render_cot_fig1_cards,
    render_cot_fig3_cards,
    render_cot_fig4_svg,
    render_cot_fig6_svg,
    render_cot_fig7_svg,
    render_cot_fig8_svg,
)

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
