#!/usr/bin/env python3
"""Check review invariants for the classical ML lessons (findings 1-11).

Starts a local HTTP server for the repo root and checks the rendered pages
with Playwright (Chromium) at desktop (1440x900 light) and phone (390x844 dark).
Exits 0 on pass, 1 on any failure.

Usage:
  python scripts/check_classical.py
  python scripts/check_classical.py --root path/to/site
"""

from __future__ import annotations

import argparse
import functools
import http.server
import re
import sys
import threading
from pathlib import Path

DEFAULT_ROOT = Path(__file__).resolve().parent.parent

GB_REL = "explainers/classical-ml/gradient-boosting/index.html"
DT_REL = "explainers/classical-ml/decision-trees/index.html"
LR_REL = "explainers/classical-ml/logistic-regression/index.html"
SHARED3D_REL = "explainers/classical-ml/shared3d.js"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        pass


def start_server(root: Path) -> tuple[http.server.ThreadingHTTPServer, str]:
    handler = functools.partial(QuietHandler, directory=str(root))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    host, port = server.server_address
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://{host}:{port}"


def check_static(root: Path) -> list[str]:
    errors: list[str] = []

    shared3d_path = root / SHARED3D_REL
    if not shared3d_path.is_file():
        return [f"{SHARED3D_REL}: file not found"]
    shared3d_src = shared3d_path.read_text(encoding="utf-8", errors="replace")

    # Finding 2: shared3d.js extracts and exports hull/placement helpers.
    for fn_name in ("hull2D", "hullClearance", "placedClearance", "placeLabels"):
        if f"function {fn_name}(" not in shared3d_src:
            errors.append(f"{SHARED3D_REL}: missing top-level function {fn_name}()")
        if f"window.MLLesson.{fn_name} = {fn_name}" not in shared3d_src:
            errors.append(f"{SHARED3D_REL}: does not export window.MLLesson.{fn_name}")

    lr_path = root / LR_REL
    if not lr_path.is_file():
        return errors + [f"{LR_REL}: file not found"]
    lr_src = lr_path.read_text(encoding="utf-8", errors="replace")

    # Finding 2: probabilitySurface3D uses MLLesson.placeLabels with axis metadata.
    m_prob = re.search(
        r"function probabilitySurface3D\b(.*?)\n  // Initialize navigation and theme\.",
        lr_src,
        re.S,
    )
    if not m_prob:
        errors.append(f"{LR_REL}: could not locate probabilitySurface3D()")
    else:
        prob_body = m_prob.group(1)
        if "MLLesson.placeLabels(" not in prob_body:
            errors.append(f"{LR_REL}: probabilitySurface3D() does not call MLLesson.placeLabels()")
        for kind in ("xtick", "ztick", "ytick", "xtitle", "ztitle", "ytitle"):
            if f"kind: '{kind}'" not in prob_body and f'kind: "{kind}"' not in prob_body:
                errors.append(
                    f"{LR_REL}: probabilitySurface3D() missing label metadata kind '{kind}'"
                )

    # Finding 11: noImprove >= 24 must not mislabel strictly decreasing slow descent as diverged.
    if not re.search(
        r"else\s+if\s*\(\s*\(noImprove\s*>=\s*24\s*&&\s*\(bounceCount\s*>\s*0\s*\|\|\s*loss\s*>\s*bestLoss\s*\+\s*1e-8\)\)",
        lr_src,
    ):
        errors.append(
            f"{LR_REL}: noImprove >= 24 'diverged' branch must be gated on bounceCount > 0 || loss > bestLoss + 1e-8"
        )
    if not re.search(r"else\s+if\s*\(\s*noImprove\s*>=\s*24\s*\)\s*phase\s*=\s*'stalled'", lr_src):
        errors.append(f"{LR_REL}: missing 'stalled' fallback branch for noImprove >= 24")
    if re.search(r"stalled:[\s\S]{0,240}Stopped after \$\{fmt\(MAX_STEPS", lr_src):
        errors.append(f"{LR_REL}: stalled status message hardcodes MAX_STEPS instead of iterations")

    return errors


def make_route_blocker(origin: str):
    def handle(route) -> None:
        url = route.request.url
        if url.startswith(origin) or url.startswith(("data:", "blob:", "about:")):
            route.continue_()
        else:
            route.abort()

    return handle


def check_gradient_boosting(page, base_url: str, label: str, is_phone: bool) -> list[str]:
    errors: list[str] = []
    page_errors: list[str] = []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.goto(f"{base_url}/{GB_REL}", wait_until="domcontentloaded")
    page.wait_for_selector("#grad-table table")
    page.wait_for_timeout(120)

    res = page.evaluate(
        """(isPhone) => {
          const errs = [];
          const cw = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          if (sw > cw + 1) errs.push(`horizontal overflow: scrollWidth=${sw} > clientWidth=${cw}`);

          // Finding 1: #grad-table has no caption inside table; non-scrolling title above; swipe hint on phone.
          const gradWrap = document.getElementById('grad-table');
          const gradTbl = gradWrap && gradWrap.querySelector('table');
          if (!gradTbl) {
            errs.push('missing #grad-table table');
          } else if (gradTbl.querySelector('caption')) {
            errs.push('#grad-table should not render <caption> inside the scrolling table');
          }
          const gradTitle = document.getElementById('grad-table-title');
          if (!gradTitle || !gradTitle.textContent.trim()) {
            errs.push('missing non-scrolling #grad-table-title above #grad-table');
          } else if (gradWrap && gradWrap.contains(gradTitle)) {
            errs.push('#grad-table-title must sit outside #grad-table scroll container');
          }
          if (isPhone && gradTitle) {
            const meta = gradTitle.closest('.table-meta');
            const hint = meta && meta.querySelector('.swipe-hint');
            const vis = hint && getComputedStyle(hint).display !== 'none' && hint.getBoundingClientRect().width > 0;
            if (!vis) errs.push('missing visible mobile swipe hint beside #grad-table-title');
          }

          // Finding 3: round 0 tree SVG uses tight viewBox and legible text.
          const trainTreeSvg = document.querySelector('#training-tree-svg svg');
          if (!trainTreeSvg) {
            errs.push('missing #training-tree-svg svg');
          } else {
            const vb = trainTreeSvg.viewBox.baseVal;
            if (vb.width > 300) {
              errs.push(`round 0 #training-tree-svg viewBox width=${vb.width} (expected <= 300)`);
            }
            for (const t of trainTreeSvg.querySelectorAll('text')) {
              const fs = parseFloat(getComputedStyle(t).fontSize);
              const ctm = t.getScreenCTM();
              if (!ctm || !(fs > 0)) continue;
              const eff = fs * Math.min(Math.hypot(ctm.a, ctm.b), Math.hypot(ctm.c, ctm.d));
              if (eff < 10) errs.push(`round 0 tree text "${t.textContent}" effective=${eff.toFixed(1)}px < 10px`);
            }
          }

          // Finding 4: multi-node .tree-box SVGs scroll horizontally with legible font size and swipe hint on phone.
          const modelTreeBox = document.getElementById('model-tree-svg');
          const modelTreeSvg = modelTreeBox && modelTreeBox.querySelector('svg');
          if (!modelTreeBox || !modelTreeSvg) {
            errs.push('missing #model-tree-svg svg');
          } else {
            const ox = getComputedStyle(modelTreeBox).overflowX;
            if (ox !== 'auto' && ox !== 'scroll') {
              errs.push(`#model-tree-svg overflow-x=${ox} (expected auto or scroll)`);
            }
            for (const t of modelTreeSvg.querySelectorAll('text')) {
              const fs = parseFloat(getComputedStyle(t).fontSize);
              const ctm = t.getScreenCTM();
              if (!ctm || !(fs > 0)) continue;
              const eff = fs * Math.min(Math.hypot(ctm.a, ctm.b), Math.hypot(ctm.c, ctm.d));
              if (eff < 10) errs.push(`#model-tree-svg text "${t.textContent}" effective=${eff.toFixed(1)}px < 10px`);
            }
            if (isPhone) {
              const prev = modelTreeBox.previousElementSibling;
              const hintVis = prev && prev.classList.contains('swipe-hint') && getComputedStyle(prev).display !== 'none' && prev.getBoundingClientRect().width > 0;
              if (!hintVis) errs.push('missing visible mobile swipe hint above #model-tree-svg');
            }
          }

          // Finding 5: toggle label has no extra spaces inside parentheses.
          const showVal = document.getElementById('show-val');
          const toggleLabel = showVal && showVal.closest('label.toggle');
          if (!toggleLabel) {
            errs.push('missing #show-val label.toggle');
          } else {
            const txt = toggleLabel.textContent.replace(/\\s+/g, ' ').trim();
            if (!/\\(\\d+\\)/.test(txt)) {
              errs.push(`#show-val toggle text "${txt}" missing compact (N)`);
            }
            const nonInputChildren = [...toggleLabel.children].filter(el => el !== showVal);
            if (nonInputChildren.length !== 1) {
              errs.push(`#show-val label.toggle has ${nonInputChildren.length} non-input flex children (expected 1)`);
            }
          }

          // Finding 7: consistent 3-decimal precision in loss readouts.
          const fixedIds = ['train-loss-val', 'val-loss-val', 'res-final-train', 'res-final-val'];
          for (const id of fixedIds) {
            const val = (document.getElementById(id)?.textContent || '').trim();
            if (!/^\\d+\\.\\d{3}$/.test(val)) {
              errs.push(`#${id}="${val}" is not fixed to 3 decimal places`);
            }
          }
          for (const id of ['best-round-val', 'res-best-round']) {
            const val = (document.getElementById(id)?.textContent || '').trim();
            if (!/\\(\\s*(?:val\\s+)?\\d+\\.\\d{3}\\s*\\)/.test(val)) {
              errs.push(`#${id}="${val}" does not format loss to 3 decimal places`);
            }
          }
          const rf = (document.getElementById('train-round-formula')?.textContent || '');
          const trVal = (document.getElementById('train-loss-val')?.textContent || '').trim();
          const vaVal = (document.getElementById('val-loss-val')?.textContent || '').trim();
          const mTr = rf.match(/Train log loss\\s*=\\s*(\\d+\\.\\d+)/);
          const mVa = rf.match(/Val log loss\\s*=\\s*(\\d+\\.\\d+)/);
          if (!mTr || mTr[1] !== trVal) {
            errs.push(`#train-round-formula train loss (${mTr ? mTr[1] : 'missing'}) does not match #train-loss-val (${trVal})`);
          }
          if (!mVa || mVa[1] !== vaVal) {
            errs.push(`#train-round-formula val loss (${mVa ? mVa[1] : 'missing'}) does not match #val-loss-val (${vaVal})`);
          }

          // Finding 8: KPI cards use column flex with space-between so paired values share baselines.
          const metrics = [...document.querySelectorAll('#result .metric-row .metric')];
          if (metrics.length < 4) {
            errs.push(`expected 4 KPI metrics in #result, found ${metrics.length}`);
          } else {
            for (const m of metrics) {
              const cs = getComputedStyle(m);
              if (cs.display !== 'flex' || cs.flexDirection !== 'column' || cs.justifyContent !== 'space-between') {
                errs.push(`.metric style must be flex column space-between (got ${cs.display} ${cs.flexDirection} ${cs.justifyContent})`);
                break;
              }
            }
            for (let i = 0; i < metrics.length; i++) {
              const ri = metrics[i].getBoundingClientRect();
              const ddi = metrics[i].querySelector('dd').getBoundingClientRect();
              for (let j = i + 1; j < metrics.length; j++) {
                const rj = metrics[j].getBoundingClientRect();
                if (Math.abs(ri.top - rj.top) > 4) continue;
                const ddj = metrics[j].querySelector('dd').getBoundingClientRect();
                if (Math.abs(ddi.bottom - ddj.bottom) > 2) {
                  errs.push(`paired KPI values misaligned vertically (${ddi.bottom.toFixed(1)} vs ${ddj.bottom.toFixed(1)})`);
                }
              }
            }
          }

          // Finding 10: scrollable seed table has visible scroll cue and no internal caption.
          const dataWrap = document.getElementById('data-table');
          const dataHint = document.getElementById('data-scroll-hint');
          if (!dataWrap || !dataWrap.querySelector('table')) {
            errs.push('missing #data-table table');
          } else {
            if (dataWrap.querySelector('caption')) {
              errs.push('#data-table should not render <caption> inside scrolling container');
            }
            if (!(dataWrap.scrollHeight > dataWrap.clientHeight + 2)) {
              errs.push('#data-table is not scrollable as expected');
            }
          }
          if (!dataHint || !/Scroll for all \\d+ rows/i.test(dataHint.textContent) || dataHint.getBoundingClientRect().width <= 0) {
            errs.push('missing visible #data-scroll-hint above #data-table');
          } else if (dataWrap && dataWrap.contains(dataHint)) {
            errs.push('#data-scroll-hint must sit outside #data-table scroll container');
          }

          return errs;
        }""",
        is_phone,
    )
    errors.extend(f"{GB_REL} ({label}): {e}" for e in res)
    errors.extend(f"{GB_REL} ({label}): pageerror: {e}" for e in page_errors)
    return errors


def check_decision_trees(page, base_url: str, label: str, is_phone: bool) -> list[str]:
    errors: list[str] = []
    page_errors: list[str] = []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.goto(f"{base_url}/{DT_REL}", wait_until="domcontentloaded")
    page.wait_for_selector("#data-table table")
    page.wait_for_timeout(120)

    res = page.evaluate(
        """(isPhone) => {
          const errs = [];
          const cw = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          if (sw > cw + 1) errs.push(`horizontal overflow: scrollWidth=${sw} > clientWidth=${cw}`);

          // Finding 3: depth 0 tree SVG uses tight viewBox and legible text.
          const trainTreeSvg = document.querySelector('#training-tree-svg svg');
          if (!trainTreeSvg) {
            errs.push('missing #training-tree-svg svg');
          } else {
            const vb = trainTreeSvg.viewBox.baseVal;
            if (vb.width > 240) {
              errs.push(`depth 0 #training-tree-svg viewBox width=${vb.width} (expected <= 240)`);
            }
            for (const t of trainTreeSvg.querySelectorAll('text')) {
              const fs = parseFloat(getComputedStyle(t).fontSize);
              const ctm = t.getScreenCTM();
              if (!ctm || !(fs > 0)) continue;
              const eff = fs * Math.min(Math.hypot(ctm.a, ctm.b), Math.hypot(ctm.c, ctm.d));
              if (eff < 10) errs.push(`depth 0 tree text "${t.textContent}" effective=${eff.toFixed(1)}px < 10px`);
            }
          }

          // Finding 4: multi-node .tree-box SVGs scroll horizontally with legible font size and swipe hint on phone.
          const modelTreeBox = document.getElementById('model-tree-svg');
          const modelTreeSvg = modelTreeBox && modelTreeBox.querySelector('svg');
          if (!modelTreeBox || !modelTreeSvg) {
            errs.push('missing #model-tree-svg svg');
          } else {
            const ox = getComputedStyle(modelTreeBox).overflowX;
            if (ox !== 'auto' && ox !== 'scroll') {
              errs.push(`#model-tree-svg overflow-x=${ox} (expected auto or scroll)`);
            }
            for (const t of modelTreeSvg.querySelectorAll('text')) {
              const fs = parseFloat(getComputedStyle(t).fontSize);
              const ctm = t.getScreenCTM();
              if (!ctm || !(fs > 0)) continue;
              const eff = fs * Math.min(Math.hypot(ctm.a, ctm.b), Math.hypot(ctm.c, ctm.d));
              if (eff < 10) errs.push(`#model-tree-svg text "${t.textContent}" effective=${eff.toFixed(1)}px < 10px`);
            }
            if (isPhone) {
              const prev = modelTreeBox.previousElementSibling;
              const hintVis = prev && prev.classList.contains('swipe-hint') && getComputedStyle(prev).display !== 'none' && prev.getBoundingClientRect().width > 0;
              if (!hintVis) errs.push('missing visible mobile swipe hint above #model-tree-svg');
            }
          }

          // Finding 5: toggle label has no extra spaces inside parentheses.
          const showHeld = document.getElementById('show-heldout');
          const toggleLabel = showHeld && showHeld.closest('label.toggle');
          if (!toggleLabel) {
            errs.push('missing #show-heldout label.toggle');
          } else {
            const txt = toggleLabel.textContent.replace(/\\s+/g, ' ').trim();
            if (!/\\(\\d+\\)/.test(txt)) {
              errs.push(`#show-heldout toggle text "${txt}" missing compact (N)`);
            }
            const nonInputChildren = [...toggleLabel.children].filter(el => el !== showHeld);
            if (nonInputChildren.length !== 1) {
              errs.push(`#show-heldout label.toggle has ${nonInputChildren.length} non-input flex children (expected 1)`);
            }
          }

          // Finding 9: Section 03 impurity curve caption wording.
          const impCap = (document.getElementById('impurity-caption')?.textContent || '').trim();
          if (!impCap.startsWith('Active rule is solid:')) {
            errs.push(`#impurity-caption should start with "Active rule is solid:" (got "${impCap.slice(0, 50)}")`);
          }
          if (!/Entropy = purple, Gini = green, Variance = (?:dark|white) \\(others dashed\\/dotted\\)\\./.test(impCap)) {
            errs.push(`#impurity-caption wording mismatch: "${impCap}"`);
          }

          // Finding 10: scrollable seed table has visible scroll cue and no internal caption.
          const dataWrap = document.getElementById('data-table');
          const dataHint = document.getElementById('data-scroll-hint');
          if (!dataWrap || !dataWrap.querySelector('table')) {
            errs.push('missing #data-table table');
          } else {
            if (dataWrap.querySelector('caption')) {
              errs.push('#data-table should not render <caption> inside scrolling container');
            }
            if (!(dataWrap.scrollHeight > dataWrap.clientHeight + 2)) {
              errs.push('#data-table is not scrollable as expected');
            }
          }
          if (!dataHint || !/Scroll for all \\d+ rows/i.test(dataHint.textContent) || dataHint.getBoundingClientRect().width <= 0) {
            errs.push('missing visible #data-scroll-hint above #data-table');
          } else if (dataWrap && dataWrap.contains(dataHint)) {
            errs.push('#data-scroll-hint must sit outside #data-table scroll container');
          }

          return errs;
        }""",
        is_phone,
    )
    errors.extend(f"{DT_REL} ({label}): {e}" for e in res)
    errors.extend(f"{DT_REL} ({label}): pageerror: {e}" for e in page_errors)
    return errors


def check_logistic_regression(page, base_url: str, label: str, is_phone: bool) -> list[str]:
    errors: list[str] = []
    page_errors: list[str] = []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))
    page.goto(f"{base_url}/{LR_REL}", wait_until="domcontentloaded")
    page.wait_for_selector("#softmax-table table")
    page.wait_for_timeout(120)

    res = page.evaluate(
        """() => {
          const errs = [];
          const cw = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          if (sw > cw + 1) errs.push(`horizontal overflow: scrollWidth=${sw} > clientWidth=${cw}`);

          // Finding 2: shared placeLabels exists and prevents overlap across phone-sized rotations.
          for (const fn of ['hull2D', 'hullClearance', 'placedClearance', 'placeLabels']) {
            if (!window.MLLesson || typeof window.MLLesson[fn] !== 'function') {
              errs.push(`window.MLLesson.${fn} is not a function`);
            }
          }
          if (window.MLLesson && typeof window.MLLesson.placeLabels === 'function') {
            const width = 326, height = 320;
            const halfH = Math.max(4.4, 5.6 * height / width), aspect = width / height;
            const halfW = halfH * aspect;
            for (const yaw of [0.68, 2.0, -0.68, -2.0]) {
              const el = 0.48;
              const fx = -Math.sin(yaw) * Math.cos(el), fy = -Math.sin(el), fz = -Math.cos(yaw) * Math.cos(el);
              const rLen = Math.hypot(-fz, fx) || 1;
              const rx = -fz / rLen, ry = 0, rz = fx / rLen;
              const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
              const cam = { fx, fy, fz, rx, ry, rz, ux, uy, uz };
              class Vec3 {
                constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
                clone() { return new Vec3(this.x, this.y, this.z); }
                project(c) {
                  const dx = this.x, dy = this.y - 1.45, dz = this.z;
                  return {
                    x: (dx * c.rx + dy * c.ry + dz * c.rz) / halfW,
                    y: (dx * c.ux + dy * c.uy + dz * c.uz) / halfH
                  };
                }
              }
              const xSide = Math.sin(yaw) >= 0 ? 1 : -1;
              const zSide = Math.cos(yaw) >= 0 ? 1 : -1;
              const rxSide = Math.cos(yaw) >= 0 ? 1 : -1;
              const rzSide = Math.sin(yaw) >= 0 ? -1 : 1;
              const xA = new Vec3(-3, 0, 2.4 * zSide), xB = new Vec3(3, 0, 2.4 * zSide);
              const zA = new Vec3(3 * xSide, 0, 2.4), zB = new Vec3(3 * xSide, 0, -2.4);
              const mk = (w, h, pos, kind, edge) => ({
                node: { offsetWidth: w, offsetHeight: h, style: {} },
                position: pos, kind, ...(edge ? { edge } : {})
              });
              const labels = [
                mk(96, 15, new Vec3(0, 0, 2.4 * zSide), 'xtitle', [xA, xB]),
                mk(80, 15, new Vec3(3 * xSide, 0, 0), 'ztitle', [zA, zB]),
                mk(48, 15, new Vec3(3 * rxSide, 3.1, 2.4 * rzSide), 'ytitle'),
                mk(14, 14, new Vec3(-1, 0, 2.4 * zSide), 'xtick', [xA, xB]),
                mk(14, 14, new Vec3(1, 0, 2.4 * zSide), 'xtick', [xA, xB]),
                mk(20, 14, new Vec3(3 * xSide, 0, 1.2), 'ztick', [zA, zB]),
                mk(20, 14, new Vec3(3 * xSide, 0, -1.2), 'ztick', [zA, zB]),
                mk(30, 14, new Vec3(3 * rxSide, 0.75, 2.4 * rzSide), 'ytick'),
                mk(30, 14, new Vec3(3 * rxSide, 2.25, 2.4 * rzSide), 'ytick'),
              ];
              window.MLLesson.placeLabels({
                THREE: { Vector3: Vec3 }, camera: cam, labels, width, height,
                xBounds: [-3, 3], yBounds: [0, 3.15], zBounds: [-2.4, 2.4]
              });
              for (let i = 0; i < labels.length; i++) {
                const a = labels[i];
                const ax = parseFloat(a.node.style.left), ay = parseFloat(a.node.style.top);
                const ahw = a.node.offsetWidth / 2, ahh = a.node.offsetHeight / 2;
                for (let j = i + 1; j < labels.length; j++) {
                  const b = labels[j];
                  const bx = parseFloat(b.node.style.left), by = parseFloat(b.node.style.top);
                  const bhw = b.node.offsetWidth / 2, bhh = b.node.offsetHeight / 2;
                  const ox = (ahw + bhw) - Math.abs(ax - bx);
                  const oy = (ahh + bhh) - Math.abs(ay - by);
                  if (ox > 0.5 && oy > 0.5) {
                    errs.push(`placeLabels overlap at yaw=${yaw}: ${a.kind} vs ${b.kind} (${ox.toFixed(1)}x${oy.toFixed(1)}px)`);
                  }
                }
              }
            }
          }

          // Finding 6: default selected softmax row is scrolled into view, with cue and bottom divider.
          const wrap = document.getElementById('softmax-table');
          const sel = wrap && wrap.querySelector('tbody tr.selected');
          if (!wrap || !sel) {
            errs.push('missing #softmax-table tbody tr.selected');
          } else {
            const wr = wrap.getBoundingClientRect();
            const rr = sel.getBoundingClientRect();
            if (rr.top < wr.top - 1 || rr.bottom > wr.bottom + 1) {
              errs.push(`default selected row [${rr.top.toFixed(0)}..${rr.bottom.toFixed(0)}] is outside #softmax-table viewport [${wr.top.toFixed(0)}..${wr.bottom.toFixed(0)}]`);
            }
          }
          const cue = [...document.querySelectorAll('#softmax .scroll-hint')].find(el => /15 students/i.test(el.textContent));
          if (!cue || cue.getBoundingClientRect().width <= 0) {
            errs.push('missing visible "Scroll for all 15 students" cue in #softmax');
          } else if (wrap && wrap.contains(cue)) {
            errs.push('softmax scroll cue must sit outside #softmax-table scroll container');
          }
          const note = document.querySelector('#softmax .softmax-note');
          if (!note) {
            errs.push('missing #softmax .softmax-note');
          } else {
            const ncs = getComputedStyle(note);
            if (parseFloat(ncs.borderTopWidth) < 1 || parseFloat(ncs.paddingTop) < 10) {
              errs.push(`#softmax .softmax-note missing divider/spacing (borderTop=${ncs.borderTopWidth}, paddingTop=${ncs.paddingTop})`);
            }
          }

          return errs;
        }"""
    )
    errors.extend(f"{LR_REL} ({label}): {e}" for e in res)
    errors.extend(f"{LR_REL} ({label}): pageerror: {e}" for e in page_errors)
    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check classical ML lesson fixes (findings 1-11).")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Site root directory")
    args = parser.parse_args(argv)
    root = args.root.resolve()

    errors = check_static(root)

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("FAILED: Playwright for Python is required (`playwright` not installed).", file=sys.stderr)
        return 1

    server, base_url = start_server(root)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            try:
                viewports = (
                    ("desktop 1440 light", {"width": 1440, "height": 900}, "light", False),
                    ("phone 390 dark", {"width": 390, "height": 844}, "dark", True),
                )
                for label, vp, scheme, is_phone in viewports:
                    ctx = browser.new_context(viewport=vp, color_scheme=scheme)
                    ctx.route("**/*", make_route_blocker(base_url))
                    for checker in (check_gradient_boosting, check_decision_trees, check_logistic_regression):
                        page = ctx.new_page()
                        errors.extend(checker(page, base_url, label, is_phone))
                        page.close()
                    ctx.close()
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()

    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("OK: classical ML lesson checks passed (findings 1-11).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
