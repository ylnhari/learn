#!/usr/bin/env python3
"""Check notebook chart geometry/freshness and visual explainer SVG text overlaps.

Dependencies: matplotlib==3.11.0, numpy==2.4.6, pygments, playwright==1.65.3 (Chromium).
Run from the repo root:
  python scripts/check_notebook_charts.py
  python scripts/check_notebook_charts.py --write
  python scripts/check_notebook_charts.py --apply _brief/fixed
  python scripts/check_notebook_charts.py --skip-browser
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html as html_mod
import http.server
import io
import os
import re
import struct
import sys
import threading
import zlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

os.environ.setdefault("MPLBACKEND", "Agg")

import matplotlib
matplotlib.use("Agg")
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.text import Text

ROOT = Path(__file__).resolve().parent.parent
NOTEBOOK_PATH = ROOT / "notebooks" / "vllm-memory" / "index.html"
EXPLAINER_REL = "explainers/vllm-memory/visual/index.html"
CODE_HASH_KEY = "CodeHash"
VIEWPORTS = ((1440, 900), (390, 844))
THEMES = ("light", "dark")


@dataclass
class NotebookCell:
    index: int  # 1-based index over all jp-Cell divs (matches cellNN.py)
    is_code: bool
    code: str
    code_start: int  # char offset of inner code HTML inside <pre><span></span>...</pre>
    code_end: int
    img_b64_spans: list[tuple[int, int]]  # char offsets of base64 payload inside data URI


def normalize_code(code: str) -> str:
    """Normalize line endings and trailing newlines for stable cross-OS hashing."""
    return code.replace("\r\n", "\n").replace("\r", "\n").rstrip("\n")


def compute_code_hash(codes: list[str]) -> str:
    joined = "\n# --- cell ---\n".join(normalize_code(c) for c in codes)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()


def extract_png_text_metadata(png_bytes: bytes) -> dict[str, str]:
    """Read PNG tEXt / zTXt / iTXt metadata chunks using only stdlib."""
    meta: dict[str, str] = {}
    if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return meta
    pos = 8
    total = len(png_bytes)
    while pos + 8 <= total:
        length, ctype = struct.unpack(">I4s", png_bytes[pos : pos + 8])
        data_start = pos + 8
        data_end = data_start + length
        if data_end + 4 > total:
            break
        data = png_bytes[data_start:data_end]
        if ctype == b"tEXt":
            sep = data.find(b"\x00")
            if sep > 0:
                key = data[:sep].decode("latin-1", errors="replace")
                val = data[sep + 1 :].decode("latin-1", errors="replace")
                meta[key] = val
        elif ctype == b"zTXt":
            sep = data.find(b"\x00")
            if sep > 0 and sep + 2 <= len(data):
                key = data[:sep].decode("latin-1", errors="replace")
                try:
                    val = zlib.decompress(data[sep + 2 :]).decode("latin-1", errors="replace")
                    meta[key] = val
                except zlib.error:
                    pass
        elif ctype == b"iTXt":
            sep = data.find(b"\x00")
            if sep > 0 and sep + 3 <= len(data):
                key = data[:sep].decode("latin-1", errors="replace")
                comp_flag = data[sep + 1]
                rest = data[sep + 3 :]
                lang_end = rest.find(b"\x00")
                if lang_end >= 0:
                    rest2 = rest[lang_end + 1 :]
                    trans_end = rest2.find(b"\x00")
                    if trans_end >= 0:
                        raw = rest2[trans_end + 1 :]
                        try:
                            if comp_flag == 1:
                                raw = zlib.decompress(raw)
                            meta[key] = raw.decode("utf-8", errors="replace")
                        except zlib.error:
                            pass
        elif ctype == b"IEND":
            break
        pos = data_end + 4
    return meta


def _strip_tags_unescape(fragment: str) -> str:
    text = re.sub(r"<[^>]+>", "", fragment)
    return html_mod.unescape(text)


_CELL_OPEN_RE = re.compile(r'<div\s+class="jp-Cell(?=\s|")([^"]*)"')
_DIV_TOKEN_RE = re.compile(r"<(/?)div\b[^>]*>", re.IGNORECASE)
_CODE_PRE_RE = re.compile(
    r'(<div\s+class="highlight\s+hl-ipython3">\s*<pre>(?:<span></span>)?)(.*?)(</pre>\s*</div>)',
    re.DOTALL,
)
_IMG_B64_RE = re.compile(
    r'(<img\b[^>]*\bsrc="data:image/png;base64,)([A-Za-z0-9+/=\r\n]+)(")',
    re.DOTALL,
)


def parse_notebook_cells(html_text: str) -> list[NotebookCell]:
    """Parse all jp-Cell blocks with exact char offsets for byte-preserving edits."""
    cells: list[NotebookCell] = []
    cell_index = 0
    for m in _CELL_OPEN_RE.finditer(html_text):
        cell_index += 1
        cls_attr = m.group(1)
        is_code = "jp-CodeCell" in cls_attr
        start = m.start()
        depth = 0
        end = len(html_text)
        for dm in _DIV_TOKEN_RE.finditer(html_text, start):
            if dm.group(1) == "/":
                depth -= 1
                if depth == 0:
                    end = dm.end()
                    break
            else:
                depth += 1
        if not is_code:
            continue
        block = html_text[start:end]
        pm = _CODE_PRE_RE.search(block)
        if not pm:
            continue
        code_start = start + pm.start(2)
        code_end = start + pm.end(2)
        code = _strip_tags_unescape(pm.group(2))
        img_spans: list[tuple[int, int]] = []
        for im in _IMG_B64_RE.finditer(block):
            img_spans.append((start + im.start(2), start + im.end(2)))
        cells.append(
            NotebookCell(
                index=cell_index,
                is_code=True,
                code=code,
                code_start=code_start,
                code_end=code_end,
                img_b64_spans=img_spans,
            )
        )
    return cells


def highlight_python_for_export(code: str, eol: str = "\n") -> str:
    """Highlight Python code with Pygments using the same CSS classes as nbconvert."""
    from pygments import highlight
    from pygments.formatters import HtmlFormatter
    from pygments.lexers import PythonLexer

    normalized = normalize_code(code) + "\n"
    formatter = HtmlFormatter(nowrap=True)
    highlighted = highlight(normalized, PythonLexer(), formatter)
    if eol != "\n":
        highlighted = highlighted.replace("\n", eol)
    return highlighted


def apply_replacements(
    raw_bytes: bytes,
    replacements: list[tuple[int, int, str]],
) -> bytes:
    """Replace exact UTF-8 character spans while leaving every other byte untouched."""
    text = raw_bytes.decode("utf-8")
    out: list[str] = []
    cursor = 0
    for start, end, new_text in sorted(replacements, key=lambda r: r[0]):
        if start < cursor:
            raise ValueError(f"Overlapping replacements at {start} < {cursor}")
        out.append(text[cursor:start])
        out.append(new_text)
        cursor = end
    out.append(text[cursor:])
    return "".join(out).encode("utf-8")


def _segment_intersects_rect(
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    left: float,
    bottom: float,
    right: float,
    top: float,
) -> bool:
    """Liang-Barsky segment-vs-AABB intersection test in display pixel coords."""
    dx = x1 - x0
    dy = y1 - y0
    p = (-dx, dx, -dy, dy)
    q = (x0 - left, right - x0, y0 - bottom, top - y0)
    u1, u2 = 0.0, 1.0
    for pi, qi in zip(p, q):
        if pi == 0.0:
            if qi < 0.0:
                return False
        else:
            t = qi / pi
            if pi < 0.0:
                if t > u2:
                    return False
                if t > u1:
                    u1 = t
            else:
                if t < u1:
                    return False
                if t < u2:
                    u2 = t
    return u1 <= u2


def _boxes_overlap(a: Any, b: Any, tol: float = 1.0) -> bool:
    return (
        min(a.x1, b.x1) - max(a.x0, b.x0) > tol
        and min(a.y1, b.y1) - max(a.y0, b.y0) > tol
    )


def _short_label(text: str) -> str:
    return repr(text.replace("\n", "\\n"))


def _line_display_points(line: Any) -> tuple[np.ndarray, str]:
    """Return display-coordinate polyline vertices (including step expansion) and line kind."""
    xy = np.asarray(line.get_xydata(), dtype=float)
    if xy.ndim != 2 or xy.shape[0] < 2 or xy.shape[1] != 2:
        return np.empty((0, 2), dtype=float), "line"

    drawstyle = line.get_drawstyle() or "default"
    if drawstyle == "steps-post" and len(xy) >= 2:
        out = [xy[0]]
        for k in range(len(xy) - 1):
            out.append([xy[k + 1, 0], xy[k, 1]])
            out.append(xy[k + 1])
        xy = np.asarray(out, dtype=float)
    elif drawstyle == "steps-pre" and len(xy) >= 2:
        out = [xy[0]]
        for k in range(len(xy) - 1):
            out.append([xy[k, 0], xy[k + 1, 1]])
            out.append(xy[k + 1])
        xy = np.asarray(out, dtype=float)
    elif drawstyle == "steps-mid" and len(xy) >= 2:
        out = [xy[0]]
        for k in range(len(xy) - 1):
            mid = 0.5 * (xy[k, 0] + xy[k + 1, 0])
            out.append([mid, xy[k, 1]])
            out.append([mid, xy[k + 1, 1]])
            out.append(xy[k + 1])
        xy = np.asarray(out, dtype=float)

    ax = line.axes
    kind = "line"
    if ax is not None:
        tr = line.get_transform()
        if tr is ax.get_xaxis_transform():
            kind = "axvline"
        elif tr is ax.get_yaxis_transform():
            kind = "axhline"
    disp = np.asarray(line.get_transform().transform(xy), dtype=float)
    return disp, kind


def _ensure_utf8_stdio() -> None:
    """Reconfigure stdout/stderr to UTF-8 so Unicode cell output and errors work on cp1252."""
    for name in ("stdout", "stderr"):
        stream = getattr(sys, name, None)
        if stream is None:
            continue
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            enc = (getattr(stream, "encoding", "") or "").lower()
            if enc not in ("utf-8", "utf8"):
                reconfigure(encoding="utf-8", errors="replace")


def _iter_axis_tick_texts(axis: Any) -> list[Text]:
    """Return visible tick labels whose tick location lies within the axis view interval."""
    if not axis.get_visible():
        return []
    lo, hi = sorted(axis.get_view_interval())
    out: list[Text] = []
    for tick in list(axis.get_major_ticks()) + list(axis.get_minor_ticks()):
        if not tick.get_visible():
            continue
        try:
            loc_f = float(tick.get_loc())
        except (TypeError, ValueError):
            continue
        if not np.isfinite(loc_f):
            continue
        if not (
            lo <= loc_f <= hi
            or np.isclose(loc_f, lo, rtol=1e-9, atol=1e-12)
            or np.isclose(loc_f, hi, rtol=1e-9, atol=1e-12)
        ):
            continue
        for lbl in (tick.label1, tick.label2):
            if lbl.get_visible():
                out.append(lbl)
    return out


def _check_text_in_canvas(
    t: Text,
    role: str,
    scope: str,
    renderer: Any,
    fig_bbox: Any,
    seen: set[int],
    errors: list[str],
    tol: float = 1.0,
) -> None:
    if id(t) in seen:
        return
    seen.add(id(t))
    if not t.get_visible():
        return
    alpha = t.get_alpha()
    if alpha is not None and alpha <= 0:
        return
    s = t.get_text()
    if not s or not s.strip():
        return
    tb = Text.get_window_extent(t, renderer=renderer)
    if not np.isfinite([tb.x0, tb.y0, tb.x1, tb.y1]).all():
        return
    if tb.width <= 0 or tb.height <= 0:
        return
    overflows: list[str] = []
    if tb.x0 < fig_bbox.x0 - tol:
        overflows.append(f"left by {fig_bbox.x0 - tb.x0:.1f}px")
    if tb.x1 > fig_bbox.x1 + tol:
        overflows.append(f"right by {tb.x1 - fig_bbox.x1:.1f}px")
    if tb.y0 < fig_bbox.y0 - tol:
        overflows.append(f"bottom by {fig_bbox.y0 - tb.y0:.1f}px")
    if tb.y1 > fig_bbox.y1 + tol:
        overflows.append(f"top by {tb.y1 - fig_bbox.y1:.1f}px")
    if overflows:
        errors.append(
            f"{scope}: {role} {_short_label(s)} extends outside figure canvas "
            f"({', '.join(overflows)})"
        )


def check_figure_geometry(fig: Any, label: str = "figure") -> list[str]:
    """Check one Matplotlib figure for text overlaps, line crossings, patch spills, and canvas overflows."""
    errors: list[str] = []
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    fig_bbox = fig.bbox
    seen_texts: set[int] = set()

    suptitle = getattr(fig, "_suptitle", None)
    for t in fig.texts:
        role = "suptitle" if t is suptitle else "figure text"
        _check_text_in_canvas(t, role, label, renderer, fig_bbox, seen_texts, errors)
    for leg in fig.legends:
        if not leg.get_visible():
            continue
        for t in leg.get_texts():
            _check_text_in_canvas(t, "legend", label, renderer, fig_bbox, seen_texts, errors)
        _check_text_in_canvas(leg.get_title(), "legend title", label, renderer, fig_bbox, seen_texts, errors)

    for ax_idx, ax in enumerate(fig.axes):
        if not ax.get_visible():
            continue
        ax_label = f"{label} axes[{ax_idx}]"
        ax_bbox = ax.bbox

        # Check all visible text artists against the figure canvas.
        for title_attr in ("title", "_left_title", "_right_title"):
            title_artist = getattr(ax, title_attr, None)
            if title_artist is not None:
                _check_text_in_canvas(title_artist, "title", ax_label, renderer, fig_bbox, seen_texts, errors)
        if ax.axison:
            if ax.xaxis.get_visible():
                _check_text_in_canvas(ax.xaxis.label, "xlabel", ax_label, renderer, fig_bbox, seen_texts, errors)
                _check_text_in_canvas(ax.xaxis.get_offset_text(), "offset text", ax_label, renderer, fig_bbox, seen_texts, errors)
                for lbl in _iter_axis_tick_texts(ax.xaxis):
                    _check_text_in_canvas(lbl, "tick label", ax_label, renderer, fig_bbox, seen_texts, errors)
            if ax.yaxis.get_visible():
                _check_text_in_canvas(ax.yaxis.label, "ylabel", ax_label, renderer, fig_bbox, seen_texts, errors)
                _check_text_in_canvas(ax.yaxis.get_offset_text(), "offset text", ax_label, renderer, fig_bbox, seen_texts, errors)
                for lbl in _iter_axis_tick_texts(ax.yaxis):
                    _check_text_in_canvas(lbl, "tick label", ax_label, renderer, fig_bbox, seen_texts, errors)
        leg = ax.get_legend()
        if leg is not None and leg.get_visible():
            for t in leg.get_texts():
                _check_text_in_canvas(t, "legend", ax_label, renderer, fig_bbox, seen_texts, errors)
            _check_text_in_canvas(leg.get_title(), "legend title", ax_label, renderer, fig_bbox, seen_texts, errors)

        # Collect visible non-empty text artists inside this axes.
        texts: list[tuple[Text, Any]] = []
        for t in ax.texts:
            _check_text_in_canvas(t, "text", ax_label, renderer, fig_bbox, seen_texts, errors)
            if not t.get_visible():
                continue
            s = t.get_text()
            if not s or not s.strip():
                continue
            # Measure only the label text box, excluding any Annotation arrow bbox.
            tb = Text.get_window_extent(t, renderer=renderer)
            if tb.width <= 0 or tb.height <= 0:
                continue
            texts.append((t, tb))

        # 1. Two text artists overlapping.
        for i in range(len(texts)):
            t1, b1 = texts[i]
            for j in range(i + 1, len(texts)):
                t2, b2 = texts[j]
                if _boxes_overlap(b1, b2, tol=1.0):
                    errors.append(
                        f"{ax_label}: overlapping texts {_short_label(t1.get_text())} "
                        f"and {_short_label(t2.get_text())}"
                    )

        # 2. A text crossed by a plotted line, axvline, or axhline (grid lines excluded).
        grid_lines = set(ax.xaxis.get_gridlines()) | set(ax.yaxis.get_gridlines())
        for line in ax.lines:
            if line in grid_lines or not line.get_visible():
                continue
            if line.get_linestyle() in ("None", "none", "") or line.get_linewidth() <= 0:
                continue
            alpha = line.get_alpha()
            if alpha is not None and alpha <= 0:
                continue
            try:
                disp, kind = _line_display_points(line)
            except (TypeError, ValueError):
                continue
            if disp.shape[0] < 2:
                continue
            finite = np.isfinite(disp[:, 0]) & np.isfinite(disp[:, 1])
            for t, tb in texts:
                left, bottom, right, top = float(tb.x0), float(tb.y0), float(tb.x1), float(tb.y1)
                if right <= left or top <= bottom:
                    continue
                crossed = False
                for k in range(len(disp) - 1):
                    if not (finite[k] and finite[k + 1]):
                        continue
                    x0, y0 = float(disp[k, 0]), float(disp[k, 1])
                    x1, y1 = float(disp[k + 1, 0]), float(disp[k + 1, 1])
                    if (
                        max(x0, x1) < ax_bbox.x0 - 1
                        or min(x0, x1) > ax_bbox.x1 + 1
                        or max(y0, y1) < ax_bbox.y0 - 1
                        or min(y0, y1) > ax_bbox.y1 + 1
                    ):
                        continue
                    if _segment_intersects_rect(x0, y0, x1, y1, left, bottom, right, top):
                        crossed = True
                        break
                if crossed:
                    errors.append(
                        f"{ax_label}: {kind} crosses text {_short_label(t.get_text())}"
                    )

        # 3. A text centred inside a bar or patch that is wider (or taller) than that box.
        patches = [
            p
            for p in ax.patches
            if p is not ax.patch and p.get_visible() and isinstance(p, mpatches.Patch)
        ]
        patch_boxes = []
        for p in patches:
            pb = p.get_window_extent(renderer=renderer)
            if pb.width > 0 and pb.height > 0:
                patch_boxes.append((p, pb))

        for t, tb in texts:
            if t.get_ha() != "center" or t.get_va() not in ("center", "center_baseline"):
                continue
            tcx = (tb.x0 + tb.x1) / 2.0
            tcy = (tb.y0 + tb.y1) / 2.0
            containing = [
                pb for _, pb in patch_boxes if pb.x0 <= tcx <= pb.x1 and pb.y0 <= tcy <= pb.y1
            ]
            if not containing:
                continue
            # Pick the tightest containing patch if patches overlap.
            pb = min(containing, key=lambda b: b.width * b.height)
            if (
                tb.width > pb.width + 1.0
                or tb.height > pb.height + 1.0
                or tb.x0 < pb.x0 - 1.0
                or tb.x1 > pb.x1 + 1.0
                or tb.y0 < pb.y0 - 1.0
                or tb.y1 > pb.y1 + 1.0
            ):
                errors.append(
                    f"{ax_label}: centered text {_short_label(t.get_text())} "
                    f"spills outside its patch ({tb.width:.1f}x{tb.height:.1f}px "
                    f"in {pb.width:.1f}x{pb.height:.1f}px)"
                )

    return errors


def render_figure_png(fig: Any, code_hash: str) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", facecolor="white", metadata={CODE_HASH_KEY: code_hash})
    return buf.getvalue()


def execute_cells_and_check(
    cells: list[NotebookCell],
    raw_html_text: str,
    write_pngs: bool,
) -> tuple[list[str], list[tuple[int, int, str]]]:
    """Execute all code cells in order, check figures, and optionally collect PNG replacements."""
    errors: list[str] = []
    png_replacements: list[tuple[int, int, str]] = []
    ns: dict[str, Any] = {"__name__": "__main__"}
    running_codes: list[str] = []

    orig_show = plt.show
    captured_figs: list[Any] = []

    def _capture_show(*args: Any, **kwargs: Any) -> None:
        for num in plt.get_fignums():
            fig = plt.figure(num)
            if fig not in captured_figs:
                captured_figs.append(fig)

    plt.show = _capture_show
    try:
        for cell in cells:
            running_codes.append(cell.code)
            digest = compute_code_hash(running_codes)
            captured_figs.clear()
            plt.close("all")
            try:
                exec(compile(normalize_code(cell.code), f"cell{cell.index:02d}.py", "exec"), ns)
            except Exception as exc:
                errors.append(f"cell{cell.index:02d}.py: execution failed: {type(exc).__name__}: {exc}")
                plt.close("all")
                continue

            # Capture any figures left open without plt.show().
            for num in plt.get_fignums():
                fig = plt.figure(num)
                if fig not in captured_figs:
                    captured_figs.append(fig)

            for fig_i, fig in enumerate(captured_figs):
                fig_label = f"cell{cell.index:02d}.py fig[{fig_i}]"
                errors.extend(check_figure_geometry(fig, fig_label))
                if fig_i >= len(cell.img_b64_spans):
                    if write_pngs:
                        errors.append(f"{fig_label}: no matching <img> slot in notebook HTML")
                    continue
                span_start, span_end = cell.img_b64_spans[fig_i]
                if write_pngs:
                    png_bytes = render_figure_png(fig, digest)
                    b64_str = base64.b64encode(png_bytes).decode("ascii")
                    png_replacements.append((span_start, span_end, b64_str))
                else:
                    existing_b64 = raw_html_text[span_start:span_end]
                    try:
                        existing_png = base64.b64decode(existing_b64)
                    except Exception:
                        errors.append(f"{fig_label}: invalid base64 PNG in notebook HTML")
                        continue
                    meta = extract_png_text_metadata(existing_png)
                    stored = meta.get(CODE_HASH_KEY)
                    if stored != digest:
                        errors.append(
                            f"{fig_label}: stale PNG metadata hash "
                            f"(stored={stored!r}, expected={digest[:12]}...); run with --write"
                        )

            plt.close("all")
    finally:
        plt.show = orig_show
        plt.close("all")

    return errors, png_replacements


def _start_static_server(root: Path) -> tuple[http.server.ThreadingHTTPServer, int]:
    class _QuietServer(http.server.ThreadingHTTPServer):
        allow_reuse_address = True

    class _QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=str(root), **kwargs)

        def log_message(self, format: str, *args: Any) -> None:
            pass

    server = _QuietServer(("127.0.0.1", 0), _QuietHandler)
    port = int(server.server_address[1])
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


_SVG_OVERLAP_JS = r"""
() => {
  const issues = [];
  const COORD_ATTRS = new Set([
    'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
    'width', 'height', 'd', 'points', 'transform', 'viewBox', 'dx', 'dy'
  ]);
  const svgs = [...document.querySelectorAll('svg')];
  for (const svg of svgs) {
    const svgId = svg.id || '(svg)';
    for (const el of [svg, ...svg.querySelectorAll('*')]) {
      for (const attr of el.attributes) {
        if (COORD_ATTRS.has(attr.name) && /\bNaN\b/.test(attr.value)) {
          issues.push(`${svgId}: <${el.tagName.toLowerCase()}> attribute ${attr.name} contains NaN (${attr.value.slice(0, 60)})`);
        }
      }
    }
    const srect = svg.getBoundingClientRect();
    if (srect.width <= 0 || srect.height <= 0) continue;
    const items = [];
    for (const el of svg.querySelectorAll('text')) {
      const text = (el.textContent || '').trim();
      if (!text) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      items.push({ text, r });
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i].r, b = items[j].r;
        const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (dx > 1.5 && dy > 1.5) {
          issues.push(`${svgId}: ${JSON.stringify(items[i].text)} overlaps ${JSON.stringify(items[j].text)} (${dx.toFixed(1)}x${dy.toFixed(1)}px)`);
        }
      }
    }
  }
  return issues;
}
"""


def check_explainer_svgs(root: Path, rel_path: str = EXPLAINER_REL) -> list[str]:
    """Open the visual explainer in Chromium at 1440/390 wide, light/dark themes, and check SVG text."""
    from playwright.sync_api import sync_playwright

    errors: list[str] = []
    server, port = _start_static_server(root)
    url = f"http://127.0.0.1:{port}/{rel_path.lstrip('/')}"
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                for theme in THEMES:
                    for width, height in VIEWPORTS:
                        context = browser.new_context(
                            viewport={"width": width, "height": height},
                            color_scheme=theme,
                        )
                        page = context.new_page()
                        page.goto(url, wait_until="domcontentloaded", timeout=30000)
                        page.wait_for_timeout(300)
                        page.evaluate(
                            "(t) => { document.documentElement.setAttribute('data-theme', t); "
                            "window.dispatchEvent(new CustomEvent('learn:theme', { detail: { theme: t } })); }",
                            theme,
                        )
                        page.wait_for_timeout(200)
                        hits = page.evaluate(_SVG_OVERLAP_JS)
                        for hit in hits:
                            errors.append(f"{rel_path} [{theme} {width}px]: {hit}")
                        context.close()
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
    return errors


def load_apply_dir(apply_dir: Path) -> dict[int, str]:
    updates: dict[int, str] = {}
    if not apply_dir.is_dir():
        raise FileNotFoundError(f"--apply directory not found: {apply_dir}")
    for path in sorted(apply_dir.glob("cell*.py")):
        m = re.fullmatch(r"cell(\d+)\.py", path.name)
        if not m:
            continue
        updates[int(m.group(1))] = path.read_text(encoding="utf-8")
    return updates


def run(
    notebook_path: Path = NOTEBOOK_PATH,
    *,
    write: bool = False,
    apply_dir: Path | None = None,
    skip_browser: bool = False,
    root: Path = ROOT,
) -> int:
    _ensure_utf8_stdio()
    raw_bytes = notebook_path.read_bytes()
    html_text = raw_bytes.decode("utf-8")
    eol = "\r\n" if "\r\n" in html_text[:2000] else "\n"
    cells = parse_notebook_cells(html_text)
    if not cells:
        print(f"FAILED: no code cells found in {notebook_path}", file=sys.stderr)
        return 1

    code_replacements: list[tuple[int, int, str]] = []
    if apply_dir is not None:
        updates = load_apply_dir(apply_dir)
        by_idx = {c.index: c for c in cells}
        for idx, new_code in sorted(updates.items()):
            if idx not in by_idx:
                print(f"FAILED: {apply_dir}/cell{idx:02d}.py has no matching code cell", file=sys.stderr)
                return 1
            cell = by_idx[idx]
            cell.code = new_code
            highlighted = highlight_python_for_export(new_code, eol=eol)
            code_replacements.append((cell.code_start, cell.code_end, highlighted))
        write = True

    errors, png_replacements = execute_cells_and_check(cells, html_text, write_pngs=write)

    if write and (code_replacements or png_replacements):
        updated = apply_replacements(raw_bytes, code_replacements + png_replacements)
        notebook_path.write_bytes(updated)
        print(
            f"Updated {notebook_path}: {len(code_replacements)} cell(s), "
            f"{len(png_replacements)} chart PNG(s)."
        )

    if not skip_browser:
        errors.extend(check_explainer_svgs(root))

    if errors:
        print("FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"OK: {len(cells)} code cell(s) checked in {notebook_path.name}"
        + ("" if skip_browser else f" and SVG overlaps checked in {EXPLAINER_REL}")
        + "."
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    _ensure_utf8_stdio()
    parser = argparse.ArgumentParser(description="Check notebook charts and visual explainer SVGs.")
    parser.add_argument("--notebook", type=Path, default=NOTEBOOK_PATH)
    parser.add_argument("--write", action="store_true", help="Re-render and embed fresh PNGs with code hashes.")
    parser.add_argument("--apply", type=Path, default=None, help="Directory of cellNN.py files to apply and re-render.")
    parser.add_argument("--skip-browser", action="store_true", help="Skip headless Chromium SVG overlap check.")
    args = parser.parse_args(argv)
    return run(
        args.notebook,
        write=args.write,
        apply_dir=args.apply,
        skip_browser=args.skip_browser,
    )


if __name__ == "__main__":
    raise SystemExit(main())
