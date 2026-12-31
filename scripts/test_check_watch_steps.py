#!/usr/bin/env python3
"""Tests for scripts/check_watch_steps.py. Needs Playwright (Chromium).

  python scripts/test_check_watch_steps.py
"""

from __future__ import annotations

import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_watch_steps

ROOT = check_watch_steps.ROOT
PAGE_REL = check_watch_steps.DEFAULT_PAGE


def _copy_site_deps(src_root: Path, dst_root: Path, page_rel: str) -> None:
    """Copy assets/, any vendor directories, and local script/style refs needed by the page."""
    src_root = src_root.resolve()
    page_path = (src_root / page_rel).resolve()
    page_dir = page_path.parent

    if (src_root / "assets").is_dir():
        shutil.copytree(src_root / "assets", dst_root / "assets")
    for candidate in (src_root / "vendor", src_root / "3d" / "vendor", page_dir / "vendor"):
        if candidate.is_dir():
            rel = candidate.relative_to(src_root)
            dst = dst_root / rel
            if not dst.exists():
                shutil.copytree(candidate, dst)

    html = page_path.read_text(encoding="utf-8")
    for m in re.finditer(
        r'(?:src|href)\s*=\s*["\']([^"\']+)["\']|"([^"]+\.(?:js|mjs|css|json))"',
        html,
    ):
        ref = m.group(1) or m.group(2)
        if not ref or ref.startswith(("http://", "https://", "data:", "#", "//")):
            continue
        clean = ref.split("#", 1)[0].split("?", 1)[0]
        if not clean:
            continue
        target = (page_dir / clean).resolve()
        try:
            rel = target.relative_to(src_root)
        except ValueError:
            continue
        dst = dst_root / rel
        if target.is_file():
            dst.parent.mkdir(parents=True, exist_ok=True)
            if not dst.exists():
                shutil.copy2(target, dst)
        elif target.is_dir() and not dst.exists():
            shutil.copytree(target, dst)


class CheckWatchStepsTest(unittest.TestCase):
    def test_evaluate_results_passing_and_failing(self):
        passing = [
            {
                "step": 0,
                "label": "step 1 (tokens)",
                "stationId": "tokens",
                "stationHidden": False,
                "playing": False,
                "matCount": 0,
                "matInstances": 0,
                "drawn": {"visible": 5},
                "opaquePixels": 1200,
                "chipLabels": 5,
                "matLabels": 0,
                "rect": [550, 250, 1100, 450],
            },
            {
                "step": 2,
                "label": "step 3 (embed)",
                "stationId": "embed",
                "stationHidden": False,
                "playing": False,
                "matCount": 2,
                "matInstances": 96,
                "drawn": {"visible": 96},
                "opaquePixels": 8000,
                "chipLabels": 0,
                "matLabels": 1,
                "rect": [520, 120, 1200, 620],
            },
        ]
        self.assertEqual(check_watch_steps.evaluate_results(passing, view_decl_lines=[305]), [])

        failing = [
            {
                "step": 0,
                "label": "step 1 (tokens)",
                "stationId": "tokens",
                "stationHidden": True,
                "playing": False,
                "matCount": 0,
                "matInstances": 0,
                "drawn": {"visible": 0},
                "opaquePixels": 0,
                "chipLabels": 0,
                "matLabels": 0,
                "rect": [550, 250, 1100, 450],
            }
        ]
        errors = check_watch_steps.evaluate_results(failing, view_decl_lines=[305, 946])
        self.assertTrue(any("multiple declarations of `view`" in e for e in errors), errors)
        self.assertTrue(any("hidden" in e for e in errors), errors)
        self.assertTrue(any("opaque pixel" in e for e in errors), errors)
        self.assertTrue(any("token word label" in e for e in errors), errors)

    def test_find_view_declarations(self):
        one = "<script type='module'>const view = {}; const viewAspect = 1; // const view = 2;</script>"
        two = "<script type='module'>const view = {}; function f() { const view = {}; }</script>"
        self.assertEqual(len(check_watch_steps.find_view_declarations(one)), 1)
        self.assertEqual(len(check_watch_steps.find_view_declarations(two)), 2)

    def test_fixed_page_passes(self):
        errors = check_watch_steps.check_watch_steps(root=ROOT, page_rel=PAGE_REL)
        self.assertEqual(errors, [])

    def test_unfixed_page_fails_without_helper(self):
        tmp = Path(tempfile.mkdtemp())
        try:
            _copy_site_deps(ROOT, tmp, PAGE_REL)
            page_dir = tmp / "3d" / "transformer"
            page_dir.mkdir(parents=True, exist_ok=True)
            html = (ROOT / PAGE_REL).read_text(encoding="utf-8")

            # Reintroduce both original faults (shadowed `view` + hidden step-1 chips/labels)
            # and remove window.__tf.drawn to prove the check catches the unfixed page.
            shadow_target = (
                "/* ============================================================\n"
                "   7. the state: which parts are reached, which one is in focus\n"
                "   ============================================================ */\n"
                "function applyState(){"
            )
            shadow_broken = (
                "/* ============================================================\n"
                "   7. the state: which parts are reached, which one is in focus\n"
                "   ============================================================ */\n"
                "const view={mode:'watch',focus:-1,reached:-1,overview:false,hlEdge:null};\n"
                "function applyState(){"
            )
            self.assertIn(shadow_target, html)
            html = html.replace(shadow_target, shadow_broken, 1)

            fixed_chips = (
                "const tp=t.hidden?0:t.p;const sp=clamp((tp-0.35)/0.45),s=t.hidden?0:1;\n"
                "  for(let i=0;i<5;i++){\n"
                "    const x=lerp(t.chipX(i,0.02),t.chipX(i,0.4),ease(sp));"
            )
            broken_chips = (
                "const tp=t.hidden?0:t.p;const a=clamp(tp/0.3),sp=clamp((tp-0.35)/0.45);\n"
                "  for(let i=0;i<5;i++){\n"
                "    const x=lerp(t.chipX(i,0.02),t.chipX(i,0.4),ease(sp)),s=easeOut(a);"
            )
            self.assertIn(fixed_chips, html)
            html = html.replace(fixed_chips, broken_chips, 1)

            fixed_label = "place(lab('tw'+i,'chip3d',words[i]),tv.set(x,0,0.5),!t.hidden&&(inT||ov),1);"
            broken_label = "place(lab('tw'+i,'chip3d',words[i]),tv.set(x,0,0.5),!t.hidden&&tp>0.08&&(inT||ov),clamp((tp-0.05)/0.2));"
            self.assertIn(fixed_label, html)
            html = html.replace(fixed_label, broken_label, 1)

            drawn_line = "  drawn:idx=>world?world.drawn(idx):null,\n"
            self.assertIn(drawn_line, html)
            html = html.replace(drawn_line, "", 1)

            (page_dir / "index.html").write_text(html, encoding="utf-8")

            errors = check_watch_steps.check_watch_steps(root=tmp, page_rel=PAGE_REL)
            self.assertTrue(errors, "expected unfixed page to fail")
            self.assertTrue(any("multiple declarations of `view`" in e for e in errors), errors)
            self.assertTrue(any("hidden" in e for e in errors), errors)
            self.assertTrue(any("tokens" in e for e in errors), errors)
            self.assertTrue(any("label" in e for e in errors), errors)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
