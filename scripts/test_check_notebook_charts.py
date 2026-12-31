#!/usr/bin/env python3
"""Unit tests for scripts/check_notebook_charts.py.

Run from the repo root:
  python -m unittest scripts/test_check_notebook_charts.py -v
"""

from __future__ import annotations

import base64
import io
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import matplotlib.patches as mpatches
import matplotlib.pyplot as plt

import check_notebook_charts as cnc


def _make_notebook_html(cell_code: str, img_b64: str) -> str:
    highlighted = cnc.highlight_python_for_export(cell_code)
    return (
        "<!DOCTYPE html>\n<html><head><meta charset=\"utf-8\"></head><body><main>\n"
        "<!-- UNTOUCHED_PREFIX -->\n"
        '<div class="jp-Cell jp-MarkdownCell jp-Notebook-cell" id="cell-id=md1">\n'
        '<div class="jp-RenderedMarkdown"><p>Title</p></div>\n'
        "</div>\n"
        '<div class="jp-Cell jp-CodeCell jp-Notebook-cell" id="cell-id=c1">\n'
        '<div class="highlight hl-ipython3"><pre><span></span>'
        f"{highlighted}"
        "</pre></div>\n"
        '<div class="jp-RenderedImage jp-OutputArea-output" tabindex="0">\n'
        f'<img alt="chart" class="" src="data:image/png;base64,{img_b64}"/>\n'
        "</div>\n"
        "</div>\n"
        "<!-- UNTOUCHED_SUFFIX -->\n"
        "</main></body></html>\n"
    )


class TestCheckNotebookCharts(unittest.TestCase):
    def tearDown(self) -> None:
        plt.close("all")

    def test_clean_figure_passes(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.plot([0, 10], [0, 2], lw=2)
        ax.grid(True)
        ax.add_patch(mpatches.Rectangle((1, 4), 4, 2, fc="#4e79a7"))
        ax.text(3, 5, "ok", ha="center", va="center", color="white", fontsize=9)
        ax.text(8, 5, "clear", ha="center", va="center", fontsize=9)
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 8)
        errors = cnc.check_figure_geometry(fig, "clean")
        self.assertEqual(errors, [])

    def test_overlapping_texts_fail(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.text(0.5, 0.5, "alpha label", ha="center", va="center", fontsize=10)
        ax.text(0.5, 0.5, "beta label", ha="center", va="center", fontsize=10)
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        errors = cnc.check_figure_geometry(fig, "overlap")
        self.assertTrue(any("overlapping texts" in e for e in errors), errors)

    def test_annotations_with_nearby_arrows_and_separate_labels_pass(self) -> None:
        """Annotation arrows passing near each other or a line must not trigger false positives."""
        fig, ax = plt.subplots(figsize=(10, 4))
        ax.plot([0, 10], [0.5, 0.5], lw=1.5, color="#4e79a7")
        ax.annotate(
            "req A\ndecode",
            xy=(1.5, 0.8),
            xytext=(1.5, 1.3),
            ha="center",
            va="bottom",
            fontsize=8.5,
            arrowprops=dict(arrowstyle="-", color="gray", lw=0.8),
        )
        ax.annotate(
            "req B\ndecode",
            xy=(2.2, 0.8),
            xytext=(2.2, 2.0),
            ha="center",
            va="bottom",
            fontsize=8.5,
            arrowprops=dict(arrowstyle="-", color="gray", lw=0.8),
        )
        ax.annotate(
            "pointing across line",
            xy=(5.0, 0.1),
            xytext=(5.0, 1.5),
            ha="center",
            va="bottom",
            fontsize=8.5,
            arrowprops=dict(arrowstyle="->", color="gray", lw=0.8),
        )
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 3)
        errors = cnc.check_figure_geometry(fig, "annot_arrows")
        self.assertEqual(errors, [])

    def test_line_crossing_text_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.plot([0, 10], [0, 10], lw=2)
        ax.text(5, 5, "crossed by curve", ha="center", va="center", fontsize=10)
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 10)
        errors = cnc.check_figure_geometry(fig, "curve")
        self.assertTrue(any("crosses text" in e for e in errors), errors)

    def test_line_segment_crossing_bottom_aligned_text_fails(self) -> None:
        """Curve with no vertex inside the text bbox still fails when its segment crosses."""
        fig, ax = plt.subplots(figsize=(12, 4))
        ax.plot([6, 26], [0.5, 15.5], lw=2)
        ax.text(6.3, 2.0, "C. weights stream in", fontsize=8.5, va="bottom")
        ax.set_xlim(0, 60)
        ax.set_ylim(0, 86)
        errors = cnc.check_figure_geometry(fig, "startup")
        self.assertTrue(
            any("crosses text" in e and "C. weights stream in" in e for e in errors),
            errors,
        )

    def test_step_line_crossing_text_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.step([0, 10], [1, 8], where="post", lw=2)
        ax.text(5, 1, "crossed by step", ha="center", va="center", fontsize=10)
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 10)
        errors = cnc.check_figure_geometry(fig, "step")
        self.assertTrue(any("crosses text" in e for e in errors), errors)

    def test_axvline_crossing_text_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.axvline(5, ls="--", color="black")
        ax.text(5, 5, "crossed by vline", ha="center", va="center", fontsize=10)
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 10)
        errors = cnc.check_figure_geometry(fig, "vline")
        self.assertTrue(any("crosses text" in e for e in errors), errors)

    def test_centered_text_spill_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(6, 3))
        ax.add_patch(mpatches.Rectangle((4, 0.3), 0.5, 0.5, fc="#f28e2b"))
        ax.text(4.25, 0.55, "way too wide for box", ha="center", va="center", fontsize=10)
        ax.set_xlim(0, 10)
        ax.set_ylim(0, 2)
        errors = cnc.check_figure_geometry(fig, "spill")
        self.assertTrue(any("spills outside its patch" in e for e in errors), errors)

    def test_centered_text_wider_than_bar_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(12, 3.6))
        ax.add_patch(mpatches.Rectangle((1050, 0.3), 700, 0.5, fc="#f28e2b", ec="white"))
        ax.text(1400, 0.55, "req D prefill (700 tok)", ha="center", va="center", fontsize=9, color="white")
        ax.set_xlim(0, 11200)
        ax.set_ylim(0, 2.7)
        errors = cnc.check_figure_geometry(fig, "reqD")
        self.assertTrue(
            any("spills outside its patch" in e and "req D prefill (700 tok)" in e for e in errors),
            errors,
        )

    def test_parse_notebook_cells_ignores_wrapper_divs(self) -> None:
        html = (
            '<div class="jp-Cell jp-MarkdownCell jp-Notebook-cell" id="cell-id=m1">'
            '<div class="jp-Cell-inputWrapper"><div class="jp-RenderedMarkdown">hi</div></div>'
            "</div>"
            '<div class="jp-Cell jp-CodeCell jp-Notebook-cell" id="cell-id=c1">'
            '<div class="jp-Cell-inputWrapper">'
            '<div class="highlight hl-ipython3"><pre><span></span><span class="n">x</span> <span class="o">=</span> <span class="mi">1</span>\n</pre></div>'
            "</div>"
            '<div class="jp-Cell-outputWrapper"></div>'
            "</div>"
        )
        cells = cnc.parse_notebook_cells(html)
        self.assertEqual([c.index for c in cells], [2])

    def test_png_hash_metadata_and_stale_detection(self) -> None:
        good_code = (
            "import matplotlib.pyplot as plt\n"
            "fig, ax = plt.subplots(figsize=(5, 2.5))\n"
            "ax.text(5, 5, 'hello', ha='center', va='center')\n"
            "ax.set_xlim(0, 10); ax.set_ylim(0, 10)\n"
            "plt.show()\n"
        )
        dummy_png = base64.b64encode(b"\x89PNG\r\n\x1a\nstale").decode("ascii")
        with tempfile.TemporaryDirectory() as tmp:
            nb = Path(tmp) / "index.html"
            nb.write_text(_make_notebook_html(good_code, dummy_png), encoding="utf-8")

            # Stale PNG fails before --write.
            rc_stale = cnc.run(nb, write=False, skip_browser=True)
            self.assertEqual(rc_stale, 1)

            # --write refreshes PNG metadata and passes.
            rc_write = cnc.run(nb, write=True, skip_browser=True)
            self.assertEqual(rc_write, 0)
            after_write = nb.read_text(encoding="utf-8")
            self.assertIn("<!-- UNTOUCHED_PREFIX -->", after_write)
            self.assertIn("<!-- UNTOUCHED_SUFFIX -->", after_write)

            rc_ok = cnc.run(nb, write=False, skip_browser=True)
            self.assertEqual(rc_ok, 0)

            # --apply replaces cell02.py, re-highlights with pygments, re-renders, and passes.
            fix_dir = Path(tmp) / "fixed"
            fix_dir.mkdir()
            updated_code = (
                "import matplotlib.pyplot as plt\n"
                "fig, ax = plt.subplots(figsize=(5, 2.5))\n"
                "ax.text(5, 5, 'updated', ha='center', va='center')\n"
                "ax.set_xlim(0, 10); ax.set_ylim(0, 10)\n"
                "plt.show()\n"
            )
            (fix_dir / "cell02.py").write_text(updated_code, encoding="utf-8")
            rc_apply = cnc.run(nb, apply_dir=fix_dir, skip_browser=True)
            self.assertEqual(rc_apply, 0)
            after_apply = nb.read_text(encoding="utf-8")
            self.assertIn("updated", after_apply)
            self.assertIn('<span class="', after_apply)
            self.assertIn("<!-- UNTOUCHED_PREFIX -->", after_apply)
            self.assertIn("<!-- UNTOUCHED_SUFFIX -->", after_apply)
            self.assertEqual(cnc.run(nb, write=False, skip_browser=True), 0)

    def test_title_extending_outside_canvas_fails(self) -> None:
        fig, (_, a2) = plt.subplots(1, 2, figsize=(9, 3.6))
        a2.bar(["1024", "2048", "4096", "8192", "16384"], [1, 2, 3, 4, 5])
        a2.set_title("Worst inter-token latency for everyone else while that prompt is chunking")
        errors = cnc.check_figure_geometry(fig, "clipped_title")
        self.assertTrue(
            any("title" in e and "extends outside figure canvas" in e and "right" in e for e in errors),
            errors,
        )

    def test_wrapped_title_inside_canvas_passes(self) -> None:
        fig, (a1, a2) = plt.subplots(1, 2, figsize=(12, 3.6))
        a1.bar(["1024", "2048", "4096", "8192", "16384"], [1, 2, 3, 4, 5])
        a1.set_title("TTFT of a 16 000-token prompt:\nbigger cap → fewer, longer steps")
        a2.bar(["1024", "2048", "4096", "8192", "16384"], [1, 2, 3, 4, 5])
        a2.set_title("Worst inter-token latency for everyone else\nwhile that prompt is chunking")
        fig.tight_layout()
        errors = cnc.check_figure_geometry(fig, "wrapped_title")
        self.assertEqual(errors, [])

    def test_axis_label_extending_outside_canvas_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(4, 2.5))
        ax.plot([0, 1], [0, 1])
        ax.set_xlabel("An extremely long x-axis label that runs far beyond the edges of this narrow canvas")
        errors = cnc.check_figure_geometry(fig, "clipped_xlabel")
        self.assertTrue(
            any("xlabel" in e and "extends outside figure canvas" in e for e in errors),
            errors,
        )

    def test_legend_extending_outside_canvas_fails(self) -> None:
        fig, ax = plt.subplots(figsize=(5, 3))
        ax.plot([0, 1], [0, 1], label="very long legend entry pushed outside")
        ax.legend(loc="center left", bbox_to_anchor=(1.02, 0.5))
        errors = cnc.check_figure_geometry(fig, "clipped_legend")
        self.assertTrue(
            any("legend" in e and "extends outside figure canvas" in e and "right" in e for e in errors),
            errors,
        )

    def test_run_handles_unicode_on_cp1252_stdio(self) -> None:
        unicode_code = (
            "import matplotlib.pyplot as plt\n"
            "print('8 × 128 → 1 024 ≈ 1 KiB')\n"
            "fig, ax = plt.subplots(figsize=(5, 2.5))\n"
            "ax.set_title('A → B × C')\n"
            "ax.set_xlim(0, 10); ax.set_ylim(0, 10)\n"
            "plt.show()\n"
        )
        dummy_png = base64.b64encode(b"\x89PNG\r\n\x1a\nstale").decode("ascii")
        with tempfile.TemporaryDirectory() as tmp:
            nb = Path(tmp) / "index.html"
            nb.write_text(_make_notebook_html(unicode_code, dummy_png), encoding="utf-8")
            out_buf = io.BytesIO()
            err_buf = io.BytesIO()
            out_wrapper = io.TextIOWrapper(out_buf, encoding="cp1252")
            err_wrapper = io.TextIOWrapper(err_buf, encoding="cp1252")
            orig_out, orig_err = sys.stdout, sys.stderr
            sys.stdout = out_wrapper
            sys.stderr = err_wrapper
            try:
                rc = cnc.run(nb, write=True, skip_browser=True)
                out_wrapper.flush()
                err_wrapper.flush()
                captured_out = out_buf.getvalue().decode("utf-8")
            finally:
                out_wrapper.detach()
                err_wrapper.detach()
                sys.stdout, sys.stderr = orig_out, orig_err
            self.assertEqual(rc, 0)
            self.assertIn("8 × 128 → 1 024 ≈ 1 KiB", captured_out)

    def test_svg_nan_coordinate_fails_and_clean_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            clean_page = root / "clean.html"
            clean_page.write_text(
                '<!doctype html><html><body>'
                '<svg id="ok" viewBox="0 0 200 80" width="200" height="80">'
                '<line x1="10" y1="10" x2="100" y2="50" stroke="#000"/>'
                '<text x="20" y="65">hello</text>'
                "</svg></body></html>",
                encoding="utf-8",
            )
            self.assertEqual(cnc.check_explainer_svgs(root, "clean.html"), [])

            bad_page = root / "bad.html"
            bad_page.write_text(
                '<!doctype html><html><body>'
                '<svg id="bad" viewBox="0 0 200 80" width="200" height="80">'
                '<line x1="10" y1="10" x2="NaN" y2="NaN" stroke="#000"/>'
                '<text x="NaN" y="NaN">oops</text>'
                "</svg></body></html>",
                encoding="utf-8",
            )
            errors = cnc.check_explainer_svgs(root, "bad.html")
            self.assertTrue(any("NaN" in e and "bad" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
