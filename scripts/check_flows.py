#!/usr/bin/env python3
"""Verify animated request flows, step playback controls, reduced motion, and layout.

Checks:
  - Step controls exist (Play/Pause, Back, Next, step strip; Replay + sliders on concepts)
  - Travelling token position changes between steps / on replay
  - No autoplay on initial load
  - Reduced motion skips travel and snaps immediately
  - No horizontal overflow and no overlapping SVG labels at 375px and 1366px
  - Active node highlight / dimming and GPU stack hop log growth

Needs Playwright (Chromium). Run from the repo root:
  python scripts/check_flows.py
"""

from __future__ import annotations

import asyncio
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_pages  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
WIDTHS = (375, 1366)

SD_PAGES = (
    "system-design/real-time-ranking/index.html",
    "system-design/banking-qa-chatbot/index.html",
    "system-design/image-recommendation/index.html",
    "system-design/investigation-agent/index.html",
)

SVG_TEXT_AUDIT_JS = r"""
(sel) => {
  const svg = document.querySelector(sel);
  if (!svg) return ['missing svg: ' + sel];
  const errs = [];
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const maxW = vb && vb.width ? vb.width : 0;
  const maxH = vb && vb.height ? vb.height : 0;
  const items = [...svg.querySelectorAll('text')]
    .filter(t => t.textContent.trim().length > 0 && getComputedStyle(t).display !== 'none')
    .map(t => {
      const b = t.getBBox();
      return {text: t.textContent.trim(), x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, w: b.width, h: b.height};
    })
    .filter(b => b.w > 0 && b.h > 0);
  for (const b of items) {
    if (maxW && (b.x0 < -4 || b.x1 > maxW + 4)) {
      errs.push('text leaves viewBox horizontally: ' + b.text);
    }
    if (maxH && (b.y0 < -4 || b.y1 > maxH + 4)) {
      errs.push('text leaves viewBox vertically: ' + b.text);
    }
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (ox > 2 && oy > 2) {
        errs.push(`overlapping labels: "${a.text}" and "${b.text}"`);
      }
    }
  }
  return errs;
}
"""

MIN_FLOW_FONT_JS = r"""
([sel, minPx]) => {
  const root = document.querySelector(sel);
  if (!root) return ['missing flow root: ' + sel];
  const errs = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    let px = parseFloat(cs.fontSize) || 0;
    const svg = el.closest('svg');
    if (svg && el.tagName.toLowerCase() === 'text') {
      const vb = svg.viewBox && svg.viewBox.baseVal;
      const rect = svg.getBoundingClientRect();
      if (vb && vb.width > 0 && rect.width > 0) {
        px = px * (rect.width / vb.width);
      }
    }
    if (px < minPx - 0.05) {
      errs.push(`rendered font ${px.toFixed(1)}px < ${minPx}px on "${node.nodeValue.trim().slice(0, 30)}"`);
    }
  }
  return errs;
}
"""

DIM_OPACITY_JS = r"""
([sel, minOpacity]) => {
  const nodes = [...document.querySelectorAll(sel)];
  if (!nodes.length) return [];
  const errs = [];
  for (const n of nodes) {
    const op = parseFloat(getComputedStyle(n).opacity);
    if (Number.isFinite(op) && op < minOpacity - 0.01) {
      errs.push(`dimmed node opacity ${op.toFixed(2)} < ${minOpacity} (${n.getAttribute('data-node-id') || sel})`);
      break;
    }
  }
  return errs;
}
"""

NOTEBOOK_WIDGETS = (
    ("notebooks/kv-cache/index.html", "../../assets/nb-kv-cache-widget.js", "#nb-kv-cache-widget"),
    ("notebooks/vllm-memory/index.html", "../../assets/nb-vllm-memory-widget.js", "#nb-vllm-memory-widget"),
    ("notebooks/inference-engine/index.html", "../../assets/nb-inference-engine-widget.js", "#nb-inference-engine-widget"),
)

PARSE_TRANSLATE_JS = r"""
(sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const tr = el.getAttribute('transform') || '';
  const m = tr.match(/translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
  return {
    dx: el.getAttribute('data-x'),
    dy: el.getAttribute('data-y'),
    tx: m ? parseFloat(m[1]) : null,
    ty: m ? parseFloat(m[2]) : null,
    step: el.getAttribute('data-step'),
  };
}
"""

PARSE_FLOW_TOKEN_JS = r"""
(sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const track = el.closest('.cx-flow-track-wrap');
  const er = el.getBoundingClientRect();
  const tr = track ? track.getBoundingClientRect() : null;
  return {
    dx: el.getAttribute('data-x'),
    stop: el.getAttribute('data-stop'),
    cx: tr ? +(er.left + er.width / 2 - tr.left).toFixed(1) : null,
  };
}
"""

CONCEPT_TRACK_ALIGN_JS = r"""
([boxSels, trackSel, maxDiffPx]) => {
  const boxes = [...document.querySelectorAll(boxSels)];
  const dots = [...document.querySelectorAll(trackSel + ' .cx-track-dot')];
  if (!boxes.length || boxes.length !== dots.length) {
    return [`box/dot count mismatch (${boxes.length} vs ${dots.length})`];
  }
  const errs = [];
  for (let i = 0; i < boxes.length; i++) {
    const br = boxes[i].getBoundingClientRect();
    const dr = dots[i].getBoundingClientRect();
    const diff = Math.abs((br.left + br.width / 2) - (dr.left + dr.width / 2));
    if (diff > maxDiffPx) {
      errs.push(`stop ${i} dot misaligned by ${diff.toFixed(1)}px (max ${maxDiffPx}px)`);
    }
  }
  return errs;
}
"""


async def new_context(browser, width: int = 1366, reduced_motion: str = "no-preference"):
    context = await browser.new_context(
        viewport={"width": width, "height": 900},
        reduced_motion=reduced_motion,
    )

    async def serve(route):
        url = urlsplit(route.request.url)
        if url.netloc != check_pages.FAKE_HOST:
            return await route.abort()
        path = check_pages.resolve_local_file(ROOT, url.path)
        if path is None:
            return await route.fulfill(status=404, body=b"Not Found")
        await route.fulfill(
            status=200,
            content_type=check_pages.guess_content_type(path),
            body=path.read_bytes(),
        )

    await context.route("**/*", serve)
    return context


async def check_overflow_and_svg(page, label: str, svg_sel: str) -> list[str]:
    errs: list[str] = []
    ov = await page.evaluate(
        "() => document.documentElement.scrollWidth > document.documentElement.clientWidth"
    )
    if ov:
        errs.append(f"{label}: horizontal overflow")
    svg_errs = await page.evaluate(SVG_TEXT_AUDIT_JS, svg_sel)
    errs.extend(f"{label}: {e}" for e in svg_errs)
    return errs


async def check_sd_page(browser, rel: str) -> list[str]:
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector('#arch-svg [data-flow-token="arch"]', timeout=15000)

        # Controls exist
        for sel, desc in (
            ("#arch-ctl .sd-arch-back", "Back button"),
            ("#arch-ctl .sd-arch-play", "Play button"),
            ("#arch-ctl .sd-arch-next", "Next button"),
            ("#arch-ctl .sd-arch-step", "numbered step strip"),
        ):
            if await page.locator(sel).count() == 0:
                errs.append(f"{rel}: missing {desc}")

        if await page.locator("#arch-svg animateMotion").count() > 0:
            errs.append(f"{rel}: found SMIL animateMotion inside #arch-svg")

        # Active / dim nodes
        if await page.locator('#arch-svg [data-node-state="active"]').count() < 1:
            errs.append(f"{rel}: no active node highlighted")
        if await page.locator('#arch-svg [data-node-state="dim"], #arch-svg [data-node-state="done"]').count() < 1:
            errs.append(f"{rel}: inactive nodes are not dimmed")

        # No autoplay
        before = await page.evaluate(PARSE_TRANSLATE_JS, '#arch-svg [data-flow-token="arch"]')
        step0 = await page.get_attribute("#arch-svg", "data-arch-step")
        await page.wait_for_timeout(1500)
        after_wait = await page.evaluate(PARSE_TRANSLATE_JS, '#arch-svg [data-flow-token="arch"]')
        if await page.get_attribute("#arch-svg", "data-arch-step") != step0 or after_wait != before:
            errs.append(f"{rel}: unexpected autoplay detected")

        # Token moves on Next
        await page.locator("#arch-ctl .sd-arch-next").click()
        await page.wait_for_timeout(650)
        step1 = await page.get_attribute("#arch-svg", "data-arch-step")
        after_next = await page.evaluate(PARSE_TRANSLATE_JS, '#arch-svg [data-flow-token="arch"]')
        if step1 != "1":
            errs.append(f"{rel}: Next did not advance step (got {step1})")
        if not before or not after_next or (before["dx"] == after_next["dx"] and before["dy"] == after_next["dy"]):
            errs.append(f"{rel}: token target position did not change between step 0 and step 1")

        # Every step pill carries a short visible name, on each flow
        flows = page.locator("#arch-ctl .seg button")
        for fi in range(await flows.count()):
            await flows.nth(fi).click()
            unnamed = await page.evaluate(
                "() => [...document.querySelectorAll('#arch-ctl .sd-arch-step')].filter(b => !(b.querySelector('.sd-arch-name')?.textContent || '').trim()).length"
            )
            if unnamed:
                errs.append(f"{rel}: {unnamed} step pill(s) without a name in flow {fi + 1}")
        await flows.nth(0).click()
        await page.locator("#arch-ctl .sd-arch-next").click()

        # Step pill jump
        if await page.locator('#arch-ctl .sd-arch-step[data-step="2"]').count():
            await page.locator('#arch-ctl .sd-arch-step[data-step="2"]').click()
            await page.wait_for_timeout(120)
            if await page.get_attribute("#arch-svg", "data-arch-step") != "2":
                errs.append(f"{rel}: clicking step pill 3 did not jump to step index 2")
        errs.extend(
            f"{rel}: {e}"
            for e in await page.evaluate(DIM_OPACITY_JS, ['#arch-svg [data-node-state="dim"]', 0.65])
        )
    finally:
        await ctx.close()

    # Reduced motion
    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.wait_for_selector('#arch-svg [data-flow-token="arch"]', timeout=15000)
        await rpage.locator("#arch-ctl .sd-arch-next").click()
        tok = await rpage.evaluate(PARSE_TRANSLATE_JS, '#arch-svg [data-flow-token="arch"]')
        if not tok or abs(tok["tx"] - float(tok["dx"])) > 0.5 or abs(tok["ty"] - float(tok["dy"])) > 0.5:
            errs.append(f"{rel}: reduced motion did not snap token immediately to target")
    finally:
        await rctx.close()

    # Responsive checks + M4 active node in view at 375px
    for w in WIDTHS:
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#arch-svg", timeout=15000)
            await wpage.wait_for_timeout(200)
            errs.extend(await check_overflow_and_svg(wpage, f"{rel}@{w}px", "#arch-svg"))
            if w == 375:
                # L6: initial load must not pre-scroll .svgbox and clip the first node
                init_scroll = await wpage.evaluate("() => { const b = document.querySelector('#arch-svg')?.closest('.svgbox'); return b ? b.scrollLeft : 0; }")
                if init_scroll != 0:
                    errs.append(f"{rel}@375px: .svgbox loaded pre-scrolled (scrollLeft={init_scroll})")
                step_btns = wpage.locator("#arch-ctl .sd-arch-step")
                cnt = await step_btns.count()
                if cnt > 2:
                    await step_btns.nth(cnt - 1).click()
                    await wpage.wait_for_timeout(150)
                    in_view = await wpage.evaluate("""() => {
                        const svg = document.querySelector('#arch-svg');
                        const box = svg && svg.closest('.svgbox');
                        const act = svg && svg.querySelector('[data-node-state="active"]');
                        if (!box || !act) return true;
                        const br = box.getBoundingClientRect(), ar = act.getBoundingClientRect();
                        return ar.right > br.left + 4 && ar.left < br.right - 4;
                    }""")
                    if not in_view:
                        errs.append(f"{rel}@375px: active node is outside .svgbox scroll view on final step")
                # M1: choosing another flow must show that flow's first step, not the old scroll position
                flow_btns = wpage.locator("#arch-ctl .seg button")
                for i in reversed(range(await flow_btns.count())):
                    await flow_btns.nth(i).click()
                    await wpage.wait_for_timeout(200)
                    seen = await wpage.evaluate("""() => {
                        const svg = document.querySelector('#arch-svg');
                        const box = svg && svg.closest('.svgbox');
                        const act = svg ? [...svg.querySelectorAll('[data-node-state="active"]')] : [];
                        if (!box || !act.length) return true;
                        const br = box.getBoundingClientRect();
                        return act.some(n => { const r = n.getBoundingClientRect(); return r.left >= br.left - 2 && r.right <= br.right + 2; });
                    }""")
                    if not seen:
                        errs.append(f"{rel}@375px: flow {i + 1} shows no active node in full")
        finally:
            await wctx.close()
    return errs


async def check_rag(browser) -> list[str]:
    rel = "explainers/rag-visualized/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector('#pl-svg [data-flow-token="rag"]', timeout=15000)
        for sel, desc in (
            ("#pl-back", "Back button"),
            ("#pl-play", "Play button"),
            ("#pl-next", "Next button"),
            (".pl-step", "numbered step strip"),
        ):
            if await page.locator(sel).count() == 0:
                errs.append(f"{rel}: missing {desc}")
        if await page.locator('#pl-svg [data-node-state="active"]').count() < 1:
            errs.append(f"{rel}: no active node highlighted")
        if await page.locator('#pl-svg [data-node-state="dim"]').count() < 1:
            errs.append(f"{rel}: inactive nodes not dimmed")
        before = await page.evaluate(PARSE_TRANSLATE_JS, '#pl-svg [data-flow-token="rag"]')
        await page.wait_for_timeout(1500)
        if await page.get_attribute("#pl-svg", "data-step") != "0":
            errs.append(f"{rel}: unexpected autoplay detected")
        await page.locator("#pl-next").click()
        await page.wait_for_timeout(600)
        after = await page.evaluate(PARSE_TRANSLATE_JS, '#pl-svg [data-flow-token="rag"]')
        if await page.get_attribute("#pl-svg", "data-step") != "1":
            errs.append(f"{rel}: Next did not advance step")
        if not before or not after or (before["dx"] == after["dx"] and before["dy"] == after["dy"]):
            errs.append(f"{rel}: token position did not change between steps")
        errs.extend(
            f"{rel}: {e}"
            for e in await page.evaluate(DIM_OPACITY_JS, ['#pl-svg [data-node-state="dim"]', 0.65])
        )
    finally:
        await ctx.close()

    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.wait_for_selector('#pl-svg [data-flow-token="rag"]', timeout=15000)
        await rpage.locator("#pl-next").click()
        tok = await rpage.evaluate(PARSE_TRANSLATE_JS, '#pl-svg [data-flow-token="rag"]')
        if not tok or abs(tok["tx"] - float(tok["dx"])) > 0.5 or abs(tok["ty"] - float(tok["dy"])) > 0.5:
            errs.append(f"{rel}: reduced motion did not snap token immediately")
    finally:
        await rctx.close()

    for w in WIDTHS:
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#pl-svg", timeout=15000)
            await wpage.wait_for_timeout(200)
            errs.extend(await check_overflow_and_svg(wpage, f"{rel}@{w}px", "#pl-svg"))
            if w == 375:
                # M-A: step card stays fully inside viewport across all 12 steps while active node stays in .svgbox
                for si in range(12):
                    await wpage.locator(f'.pl-step[data-step="{si}"]').click()
                    await wpage.wait_for_timeout(80)
                    card_err = await wpage.evaluate("""() => {
                        const c = document.querySelector('#pl-step-card');
                        if (!c) return 'missing #pl-step-card';
                        if (!c.textContent.trim()) return 'empty #pl-step-card';
                        const r = c.getBoundingClientRect();
                        if (r.left < -1 || r.right > window.innerWidth + 1) {
                            return `#pl-step-card clipped (${r.left.toFixed(0)}..${r.right.toFixed(0)} vs 0..${window.innerWidth})`;
                        }
                        return '';
                    }""")
                    if card_err:
                        errs.append(f"{rel}@375px step {si + 1}: {card_err}")
                unnamed = await wpage.evaluate("() => [...document.querySelectorAll('.pl-step')].filter(b => !(b.querySelector('.pl-name')?.textContent || '').trim()).length")
                if unnamed:
                    errs.append(f"{rel}@375px: {unnamed} step pill(s) without a name")
                in_view = await wpage.evaluate("""() => {
                    const svg = document.querySelector('#pl-svg');
                    const box = svg && svg.closest('.svgbox');
                    const act = svg && svg.querySelector('[data-node-state="active"]');
                    if (!box || !act) return true;
                    const br = box.getBoundingClientRect(), ar = act.getBoundingClientRect();
                    return ar.right > br.left + 4 && ar.left < br.right - 4;
                }""")
                if not in_view:
                    errs.append(f"{rel}@375px: active node is outside .svgbox scroll view on step 12")
        finally:
            await wctx.close()
    return errs


async def check_gpu_stack(browser) -> list[str]:
    rel = "explainers/gpu-stack-visualized/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector('#jr-svg [data-flow-token="gpu-stack"]', timeout=15000)
        for sel, desc in (
            ("#jr-prev", "Back button"),
            ("#jr-play", "Play button"),
            ("#jr-next", "Next button"),
            ("#jr-chips .chip", "layer chips"),
            ("#jr-hoplog", "hop log"),
        ):
            if await page.locator(sel).count() == 0:
                errs.append(f"{rel}: missing {desc}")
        if await page.locator('#jr-svg [data-node-state="active"]').count() < 1:
            errs.append(f"{rel}: no active layer highlighted")
        if await page.locator('#jr-svg [data-node-state="dim"]').count() < 1:
            errs.append(f"{rel}: inactive layers not dimmed")
        rows0 = await page.locator("#jr-hop-list .jr-hop-row").count()
        sum0 = (await page.locator("#jr-hoplog summary").text_content() or "").strip()
        if "0 of 11 boundaries crossed" not in sum0:
            errs.append(f"{rel}: expected '0 of 11 boundaries crossed' at step 0, got '{sum0}'")
        before = await page.evaluate(PARSE_TRANSLATE_JS, '#jr-svg [data-flow-token="gpu-stack"]')
        await page.wait_for_timeout(1500)
        if await page.get_attribute("#jr-svg", "data-step") != "0":
            errs.append(f"{rel}: unexpected autoplay detected")
        await page.locator("#jr-next").click()
        await page.wait_for_timeout(550)
        after = await page.evaluate(PARSE_TRANSLATE_JS, '#jr-svg [data-flow-token="gpu-stack"]')
        rows1 = await page.locator("#jr-hop-list .jr-hop-row").count()
        sum1 = (await page.locator("#jr-hoplog summary").text_content() or "").strip()
        if "1 of 11 boundaries crossed" not in sum1:
            errs.append(f"{rel}: expected plural '1 of 11 boundaries crossed' at step 1, got '{sum1}'")
        if rows1 != rows0 + 1:
            errs.append(f"{rel}: hop log did not grow on Next ({rows0} -> {rows1})")
        pays = await page.locator("#jr-hop-list .jr-hop-pay").all_text_contents()
        if any(t.rstrip().endswith((":", ",")) for t in pays):
            errs.append(f"{rel}: hop log shows a cut-off handed-down value ({pays})")
        # L5: advance to step 2 (3 rows), click row 0, and confirm later rows are preserved
        await page.locator("#jr-next").click()
        await page.wait_for_timeout(200)
        rows2 = await page.locator("#jr-hop-list .jr-hop-row").count()
        # M8: activating row 0 in hop log must keep focus inside #jr-hop-list and keep visited rows
        await page.locator('#jr-hop-list .jr-hop-row[data-step="0"]').click()
        rows_after_back = await page.locator("#jr-hop-list .jr-hop-row").count()
        if rows_after_back != rows2:
            errs.append(f"{rel}: clicking earlier hop row truncated log ({rows2} -> {rows_after_back})")
        focus_ok = await page.evaluate("() => !!document.activeElement && !!document.activeElement.closest('#jr-hop-list')")
        if not focus_ok:
            errs.append(f"{rel}: focus dropped out of #jr-hop-list after clicking a hop row")
        if not before or not after or before["dy"] == after["dy"]:
            errs.append(f"{rel}: token y position did not change between layers")
        errs.extend(
            f"{rel}: {e}"
            for e in await page.evaluate(DIM_OPACITY_JS, ['#jr-svg [data-node-state="dim"]', 0.65])
        )
    finally:
        await ctx.close()

    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.wait_for_selector('#jr-svg [data-flow-token="gpu-stack"]', timeout=15000)
        await rpage.locator("#jr-next").click()
        tok = await rpage.evaluate(PARSE_TRANSLATE_JS, '#jr-svg [data-flow-token="gpu-stack"]')
        if not tok or abs(tok["ty"] - float(tok["dy"])) > 0.5:
            errs.append(f"{rel}: reduced motion did not snap token immediately")
    finally:
        await rctx.close()

    for w in WIDTHS:
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#jr-svg", timeout=15000)
            await wpage.wait_for_timeout(200)
            errs.extend(await check_overflow_and_svg(wpage, f"{rel}@{w}px", "#jr-svg"))
            if w == 375:
                errs.extend(
                    f"{rel}@375px: {e}"
                    for e in await wpage.evaluate(MIN_FLOW_FONT_JS, ["#jr-svg", 8.0])
                )
                if await wpage.evaluate("() => { const b = document.querySelector('#jr-svg').closest('.svgbox'); return b.scrollWidth > b.clientWidth + 1; }"):
                    errs.append(f"{rel}@375px: layer diagram is wider than its box")
        finally:
            await wctx.close()
    return errs


async def check_concept_latency(browser) -> list[str]:
    rel = "concepts/serving-metrics/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector('#latency [data-flow-token="latency-req"]', timeout=15000)
        if await page.locator("#latency .cx-replay").count() == 0:
            errs.append(f"{rel}#latency: missing Replay button")
        if await page.locator("#latency input[type=range]").count() < 2:
            errs.append(f"{rel}#latency: missing sliders")
        before = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#latency [data-flow-token="latency-req"]')
        await page.wait_for_timeout(1500)
        after_wait = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#latency [data-flow-token="latency-req"]')
        if before != after_wait:
            errs.append(f"{rel}#latency: unexpected autoplay detected")
        if await page.locator("#latency .cx-hop-tiles").count() > 0:
            errs.append(f"{rel}#latency: duplicate .cx-hop-tiles should be removed")
        # M10: card height <= 1.4x median height of sibling cards in the grid
        h_err = await page.evaluate("""() => {
            const card = document.querySelector('#latency');
            if (!card || !card.parentElement) return '';
            const hs = [...card.parentElement.children].map(c => c.getBoundingClientRect().height).sort((a,b) => a - b);
            const med = hs[Math.floor(hs.length / 2)] || 1;
            const ch = card.getBoundingClientRect().height;
            return ch > med * 1.4 ? `card height ${ch.toFixed(0)}px > 1.4x row median ${med.toFixed(0)}px` : '';
        }""")
        if h_err:
            errs.append(f"{rel}#latency: {h_err}")
        await page.locator("#latency .cx-replay").click()
        await page.wait_for_timeout(250)
        mid = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#latency [data-flow-token="latency-req"]')
        if not mid or mid["cx"] == before["cx"]:
            errs.append(f"{rel}#latency: token did not move after Replay ({before} -> {mid})")
        # Force 320px narrow card and verify all diagram text >= 11px
        await page.evaluate("() => { const c = document.querySelector('#latency'); if (c) c.style.width = '320px'; }")
        await page.wait_for_timeout(120)
        errs.extend(
            f"{rel}#latency@320px: {e}"
            for e in await page.evaluate(MIN_FLOW_FONT_JS, ["#latency .cx-flow", 11.0])
        )
    finally:
        await ctx.close()

    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.wait_for_selector('#latency [data-flow-token="latency-req"]', timeout=15000)
        await rpage.locator("#latency .cx-replay").click()
        tok = await rpage.evaluate(PARSE_FLOW_TOKEN_JS, '#latency [data-flow-token="latency-req"]')
        if not tok or tok["stop"] != "3":
            errs.append(f"{rel}#latency: reduced motion did not snap token to return Client node ({tok})")
    finally:
        await rctx.close()

    # M-B: check dot-to-box alignment at 720, 1366, and 2560 plus overflow/font at 375 and 1366
    for w in (375, 720, 1366, 2560):
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#latency .cx-flow-track-wrap", timeout=15000)
            await wpage.wait_for_timeout(200)
            ov = await wpage.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth")
            if ov:
                errs.append(f"{rel}#latency@{w}px: horizontal overflow")
            errs.extend(
                f"{rel}#latency@{w}px: {e}"
                for e in await wpage.evaluate(MIN_FLOW_FONT_JS, ["#latency .cx-flow", 11.0])
            )
            if w in (720, 1366, 2560):
                errs.extend(
                    f"{rel}#latency@{w}px: {e}"
                    for e in await wpage.evaluate(
                        CONCEPT_TRACK_ALIGN_JS,
                        ["#latency .cx-hop-nodes .cx-hop-node", "#latency .cx-flow-track-wrap", 6],
                    )
                )
        finally:
            await wctx.close()
    return errs


async def check_concept_rate_limiting(browser) -> list[str]:
    rel = "concepts/systems/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector('#rate-limiting [data-flow-token="ratelimit-req"]', timeout=15000)
        if await page.locator("#rate-limiting .cx-replay").count() == 0:
            errs.append(f"{rel}#rate-limiting: missing Replay button")
        if await page.locator("#rate-limiting input[type=range]").count() < 2:
            errs.append(f"{rel}#rate-limiting: missing sliders")
        before = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#rate-limiting [data-flow-token="ratelimit-req"]')
        await page.wait_for_timeout(1500)
        after_wait = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#rate-limiting [data-flow-token="ratelimit-req"]')
        if before != after_wait:
            errs.append(f"{rel}#rate-limiting: unexpected autoplay detected")
        # M-C: rate-limiting card height <= 1.4x row median (LRU/TTL neighbours) at 1366px
        h_err = await page.evaluate("""() => {
            const card = document.querySelector('#rate-limiting');
            if (!card || !card.parentElement) return '';
            const cr = card.getBoundingClientRect();
            const sameRow = [...card.parentElement.children].filter(c => Math.abs(c.getBoundingClientRect().top - cr.top) < 8);
            const pool = sameRow.length > 1 ? sameRow : [...card.parentElement.children];
            const hs = pool.map(c => c.getBoundingClientRect().height).sort((a,b) => a - b);
            const med = hs[Math.floor(hs.length / 2)] || 1;
            return cr.height > med * 1.4 ? `card height ${cr.height.toFixed(0)}px > 1.4x row median ${med.toFixed(0)}px` : '';
        }""")
        if h_err:
            errs.append(f"{rel}#rate-limiting@1366px: {h_err}")
        # H1: verify recomputed bucket balance at specific ticks (b=4)
        for t_val, exp_txt in (("0", "4 / 4"), ("1", "3 / 4"), ("9", "0 / 4"), ("12", "0.5 / 4")):
            await page.locator('#rate-limiting input[aria-label="time"]').fill(t_val)
            await page.locator('#rate-limiting input[aria-label="time"]').dispatch_event("input")
            btxt = (await page.locator("#rate-limiting .cx-rl-bucket b").text_content() or "").strip()
            if btxt != exp_txt:
                errs.append(f"{rel}#rate-limiting: at t={t_val} expected bucket '{exp_txt}', got '{btxt}'")
            if t_val == "1":
                rej_red = await page.locator("#rate-limiting .cx-rl-out.is-b").count()
                if rej_red > 0:
                    errs.append(f"{rel}#rate-limiting: Rejected box styled red when 0 dropped at t=1")
        # Move time slider to 0, confirm token moves to bucket stop, and verify L1 (no "Refill" at t=0)
        # first Play on the untouched slider starts the story from the beginning
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_selector('#rate-limiting .cx-play', timeout=15000)
        await page.locator("#rate-limiting .cx-play").click()
        first = await page.locator('#rate-limiting input[aria-label="time"]').input_value()
        if int(first) > 1:
            errs.append(f"{rel}#rate-limiting: first Play starts at t={first}, not the start")
        await page.locator("#rate-limiting .cx-play").click()
        await page.locator('#rate-limiting input[aria-label="time"]').fill("0")
        await page.locator('#rate-limiting input[aria-label="time"]').dispatch_event("input")
        after_slider = await page.evaluate(PARSE_FLOW_TOKEN_JS, '#rate-limiting [data-flow-token="ratelimit-req"]')
        if not after_slider or after_slider["stop"] == before["stop"]:
            errs.append(f"{rel}#rate-limiting: token stop did not change when time slider changed ({before} -> {after_slider})")
        await page.locator("#rate-limiting .cx-replay").click()
        await page.wait_for_timeout(120)
        st0 = (await page.locator("#rate-limiting .cx-flow-status").text_content() or "").strip()
        if "refill" in st0.lower() and "no refill" not in st0.lower():
            errs.append(f"{rel}#rate-limiting: unexpected Refill status at t=0 ('{st0}')")
        # L1: idle tick where bucket is already full (b=1, t=8) must not claim Refill
        await page.locator('#rate-limiting input[aria-label="bucket size"]').fill("1")
        await page.locator('#rate-limiting input[aria-label="bucket size"]').dispatch_event("input")
        await page.locator('#rate-limiting input[aria-label="time"]').fill("8")
        await page.locator('#rate-limiting input[aria-label="time"]').dispatch_event("input")
        await page.locator("#rate-limiting .cx-replay").click()
        await page.wait_for_timeout(120)
        st_full = (await page.locator("#rate-limiting .cx-flow-status").text_content() or "").strip()
        if "refill" in st_full.lower():
            errs.append(f"{rel}#rate-limiting: unexpected Refill status when bucket already full at b=1,t=8 ('{st_full}')")
        # Force 320px narrow card and verify all diagram text >= 11px
        await page.evaluate("() => { const c = document.querySelector('#rate-limiting'); if (c) c.style.width = '320px'; }")
        await page.wait_for_timeout(120)
        errs.extend(
            f"{rel}#rate-limiting@320px: {e}"
            for e in await page.evaluate(MIN_FLOW_FONT_JS, ["#rate-limiting .cx-flow", 11.0])
        )
    finally:
        await ctx.close()

    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.wait_for_selector('#rate-limiting [data-flow-token="ratelimit-req"]', timeout=15000)
        await rpage.locator("#rate-limiting .cx-replay").click()
        st = await rpage.locator("#rate-limiting .cx-flow-status").text_content()
        if not st or "reduced motion" not in st:
            errs.append(f"{rel}#rate-limiting: reduced motion status did not update on Replay")
    finally:
        await rctx.close()

    # M-B & M-C: check alignment at 720, 1366, 2560 and row height at 1920
    for w in (375, 720, 1366, 1920, 2560):
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#rate-limiting .cx-flow-track-wrap", timeout=15000)
            await wpage.wait_for_timeout(200)
            ov = await wpage.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth")
            if ov:
                errs.append(f"{rel}#rate-limiting@{w}px: horizontal overflow")
            errs.extend(
                f"{rel}#rate-limiting@{w}px: {e}"
                for e in await wpage.evaluate(MIN_FLOW_FONT_JS, ["#rate-limiting .cx-flow", 11.0])
            )
            if w in (720, 1366, 2560):
                errs.extend(
                    f"{rel}#rate-limiting@{w}px: {e}"
                    for e in await wpage.evaluate(
                        CONCEPT_TRACK_ALIGN_JS,
                        ["#rate-limiting .cx-rl-node, #rate-limiting .cx-rl-bucket, #rate-limiting .cx-rl-outs", "#rate-limiting .cx-flow-track-wrap", 6],
                    )
                )
            if w == 1920:
                h_err = await wpage.evaluate("""() => {
                    const card = document.querySelector('#rate-limiting');
                    if (!card || !card.parentElement) return '';
                    const cr = card.getBoundingClientRect();
                    const sameRow = [...card.parentElement.children].filter(c => Math.abs(c.getBoundingClientRect().top - cr.top) < 8);
                    const pool = sameRow.length > 1 ? sameRow : [...card.parentElement.children];
                    const hs = pool.map(c => c.getBoundingClientRect().height).sort((a,b) => a - b);
                    const med = hs[Math.floor(hs.length / 2)] || 1;
                    return cr.height > med * 1.4 ? `card height ${cr.height.toFixed(0)}px > 1.4x row median ${med.toFixed(0)}px` : '';
                }""")
                if h_err:
                    errs.append(f"{rel}#rate-limiting@1920px: {h_err}")
        finally:
            await wctx.close()
    return errs


async def check_investigation_agent(browser) -> list[str]:
    rel = "system-design/investigation-agent/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector("#est-cap-badge", timeout=15000)
        if await page.locator("#est-kpi-strip").count() > 0:
            errs.append(f"{rel}: duplicate #est-kpi-strip tiles should be removed")
        badge0 = (await page.locator("#est-cap-badge").text_content() or "").strip()
        if "under the 200 threshold" not in badge0:
            errs.append(f"{rel}: baseline badge text mismatch ({badge0})")
        if "Shared read replicas absorb peak before retries" in badge0:
            errs.append(f"{rel}: badge repeats peak-QPS row decision text ({badge0})")
        await page.locator("#est-peak").fill("6")
        await page.locator("#est-peak").dispatch_event("input")
        await page.locator("#est-steps").fill("12")
        await page.locator("#est-steps").dispatch_event("input")
        badge1 = (await page.locator("#est-cap-badge").text_content() or "").strip()
        if "over the 200 threshold" not in badge1:
            errs.append(f"{rel}: capacity badge did not update to over limit at high burst QPS ({badge1})")
        if "Isolate dedicated read-only replicas + rate-limit agent" in badge1:
            errs.append(f"{rel}: badge repeats peak-QPS row decision text ({badge1})")
    finally:
        await ctx.close()

    for w in WIDTHS:
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#est-svg", timeout=15000)
            await wpage.wait_for_timeout(200)
            errs.extend(await check_overflow_and_svg(wpage, f"{rel}@{w}px", "#est-svg"))
        finally:
            await wctx.close()
    return errs


async def check_guardrails(browser) -> list[str]:
    rel = "explainers/agent-guardrails-access-visualized/index.html"
    errs: list[str] = []
    ctx = await new_context(browser, 1366, "no-preference")
    page = await ctx.new_page()
    try:
        await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await page.wait_for_selector("#gate-sim", timeout=15000)
        for sel, desc in (
            ("#gate-play", "Play button"),
            ("#gate-step", "Step button"),
            ("#gate-reset", "Reset button"),
            ("#gate-scenarios button", "scenario chips"),
        ):
            if await page.locator(sel).count() == 0:
                errs.append(f"{rel}: missing {desc}")
        # H5: on first load, Step must be enabled and Play must change reason / token step
        if await page.locator("#gate-step").is_disabled():
            errs.append(f"{rel}: Step button is disabled on initial load")
        reason0 = (await page.locator("#gate-reason").text_content() or "").strip()
        step0 = await page.get_attribute("#gate-token", "data-step")
        await page.locator("#gate-play").click()
        await page.wait_for_timeout(200)
        reason1 = (await page.locator("#gate-reason").text_content() or "").strip()
        step1 = await page.get_attribute("#gate-token", "data-step")
        if reason0 == reason1 or step0 == step1:
            errs.append(f"{rel}: clicking Play on load had no effect")
        await page.locator("#gate-reset").click()
        # H4: verify every dot x center is within 4px of its matching gate center x at 1366px
        align_errs = await page.evaluate("""() => {
            const gates = [...document.querySelectorAll('#gate-nodes .gate-node')];
            const dots = [...document.querySelectorAll('#gate-track-dots .gate-dot')];
            const errs = [];
            if (gates.length !== dots.length) return ['gate/dot count mismatch'];
            for (let i = 0; i < gates.length; i++) {
                const gr = gates[i].getBoundingClientRect();
                const dr = dots[i].getBoundingClientRect();
                const dx = Math.abs((gr.left + gr.width / 2) - (dr.left + dr.width / 2));
                if (dx > 4) errs.push(`dot ${i} misaligned by ${dx.toFixed(1)}px`);
            }
            return errs;
        }""")
        errs.extend(f"{rel}@1366px: {e}" for e in align_errs)
        # Switch to Restricted user, ensure no autoplay, then step to Identity / ACL
        await page.locator('#gate-scenarios button[data-sc="restricted"]').click()
        before = await page.get_attribute("#gate-token", "data-step")
        await page.wait_for_timeout(1200)
        after_wait = await page.get_attribute("#gate-token", "data-step")
        if before != after_wait:
            errs.append(f"{rel}: unexpected autoplay detected in gate simulator")
        await page.locator("#gate-step").click()
        await page.locator("#gate-step").click()
        await page.locator("#gate-step").click()
        await page.wait_for_timeout(450)
        if await page.locator('.gate-node.is-block[data-gate-id="acl"]').count() == 0:
            errs.append(f"{rel}: Restricted user did not turn Identity / ACL gate red")
        reason = (await page.locator("#gate-reason").text_content() or "").strip()
        if "ACL" not in reason:
            errs.append(f"{rel}: missing blocking reason for Restricted user")
        # Prompt injection also starts undecided and blocks at Input on Step
        await page.locator('#gate-scenarios button[data-sc="injection"]').click()
        if await page.locator("#gate-step").is_disabled():
            errs.append(f"{rel}: Step disabled on Prompt injection before run")
        await page.locator("#gate-step").click()
        if await page.locator('.gate-node.is-block[data-gate-id="input"]').count() == 0:
            errs.append(f"{rel}: Prompt injection did not block at Input after Step")
    finally:
        await ctx.close()

    rctx = await new_context(browser, 1366, "reduce")
    rpage = await rctx.new_page()
    try:
        await rpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
        await rpage.locator('#gate-scenarios button[data-sc="normal"]').click()
        await rpage.locator("#gate-step").click()
        await rpage.locator("#gate-step").click()
        dx_err = await rpage.evaluate("""() => {
            const g = document.querySelector('#gate-nodes .gate-node:nth-child(2)');
            const t = document.querySelector('#gate-token');
            if (!g || !t) return 'missing elements';
            const gr = g.getBoundingClientRect(), tr = t.getBoundingClientRect();
            const dx = Math.abs((gr.left + gr.width / 2) - (tr.left + tr.width / 2));
            return dx > 4 ? `token misaligned by ${dx.toFixed(1)}px` : '';
        }""")
        if dx_err:
            errs.append(f"{rel}: reduced-motion {dx_err}")
    finally:
        await rctx.close()

    for w in WIDTHS:
        wctx = await new_context(browser, w, "reduce")
        wpage = await wctx.new_page()
        try:
            await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await wpage.wait_for_selector("#gate-sim", timeout=15000)
            await wpage.wait_for_timeout(200)
            ov = await wpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
            if ov:
                errs.append(f"{rel}@{w}px: horizontal overflow")
            if w == 375:
                # Stacked gates: the token must travel down beside the current gate
                await wpage.locator("#gate-step").click()
                await wpage.locator("#gate-step").click()
                dy = await wpage.evaluate("""() => {
                    const g = document.querySelector('#gate-nodes .gate-node:nth-child(2)').getBoundingClientRect();
                    const t = document.querySelector('#gate-token').getBoundingClientRect();
                    return t.width ? Math.abs((g.top + g.height / 2) - (t.top + t.height / 2)) : 999;
                }""")
                if dy > 4:
                    errs.append(f"{rel}@375px: token not beside the current gate (off by {dy:.1f}px)")
        finally:
            await wctx.close()
    return errs


def check_notebook_script_tags() -> list[str]:
    errs: list[str] = []
    for rel, src, _ in NOTEBOOK_WIDGETS:
        path = ROOT / rel
        if not path.is_file():
            errs.append(f"{rel}: file missing")
            continue
        html = path.read_text(encoding="utf-8", errors="replace")
        if src not in html:
            errs.append(f"{rel}: missing widget script tag referencing {src}")
    return errs


async def check_notebook_widgets(browser) -> list[str]:
    errs: list[str] = []
    for rel, _, host_sel in NOTEBOOK_WIDGETS:
        ctx = await new_context(browser, 1366, "reduce")
        page = await ctx.new_page()
        try:
            await page.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
            await page.wait_for_selector(host_sel, timeout=15000)
            if rel.endswith("kv-cache/index.html"):
                badge = (await page.locator(".nbkv-badge").text_content() or "").strip()
                if "80 generated tokens" not in badge:
                    errs.append(f"{rel}: badge missing '80 generated tokens' ({badge})")
                # The triangle grid draws exactly the projections the tiles count
                count_js = """() => ['redo', 'new', 'reuse', 'later'].map(k =>
                    document.querySelectorAll('#nbkv-tri rect.is-' + k).length)"""
                for t in (4, 16, 23, 32):
                    await page.locator("#nbkv-range").fill(str(t))
                    await page.locator("#nbkv-range").dispatch_event("input")
                    total = t * (t + 1) // 2
                    for mode, want in (("uncached", [total, 0, 0, 0]), ("cached", [0, t, total - t, 0])):
                        await page.locator(f'#nbkv-mode button[data-mode="{mode}"]').click()
                        got = await page.evaluate(count_js)
                        if got != want:
                            errs.append(f"{rel} (t={t}, {mode}): grid cells {got} != {want}")
                await page.locator('#nbkv-mode button[data-mode="uncached"]').click()
                await page.locator("#nbkv-step").click()
                if await page.evaluate(count_js) != [1, 0, 0, 32 * 33 // 2 - 1]:
                    errs.append(f"{rel}: Step from the full run does not restart at generation step 1")
            elif rel.endswith("vllm-memory/index.html"):
                v0 = (await page.locator("#nbvm-fit-v").text_content() or "").strip()
                await page.locator('#nbvm-seg button[data-p="FP8"]').click()
                v1 = (await page.locator("#nbvm-fit-v").text_content() or "").strip()
                note = (await page.locator("#nbvm-note").text_content() or "").strip()
                if v0 == v1:
                    errs.append(f"{rel}: FP8 chip did not update Full-32K reqs tile")
                await page.locator('#nbvm-seg button[data-p="BF16"]').click()
                kv = (await page.locator("#nbvm-kv-v").text_content() or "").strip()
                if kv != "54.0 GiB":
                    errs.append(f"{rel}: BF16 KV pool must match the notebook's 53.97 GiB (got {kv})")
                full = await page.evaluate("""() => [...document.querySelectorAll('#nbvm-slots b')]
                    .filter(b => b.style.width === '100%').length""")
                if full != 13:
                    errs.append(f"{rel}: BF16 should fill 13 whole request slots (got {full})")
                if "BF16: BF16" in note:
                    errs.append(f"{rel}: duplicate 'BF16: BF16' phrasing in note")
            elif rel.endswith("inference-engine/index.html"):
                # H2 & L3: measured 60 vs 27 (2.22x fewer) shown once, dead toggle & duplicate tile removed
                bars_txt = (await page.locator("#nbie-bars").text_content() or "")
                lat_note = (await page.locator("#nbie-lat-note").text_content() or "")
                txt_all = (await page.locator(host_sel).text_content() or "")
                if "60 passes" not in bars_txt or "27 passes" not in bars_txt:
                    errs.append(f"{rel}: bars must show '60 passes' and '27 passes' (got '{bars_txt}')")
                if "2.22" not in lat_note:
                    errs.append(f"{rel}: latency note missing '2.22x' ({lat_note})")
                if await page.locator("#nbie-lat").count() > 0 or await page.locator("#nbie-pass-v").count() > 0:
                    errs.append(f"{rel}: redundant #nbie-lat toggle or #nbie-pass-v tile should be removed")
                if "+1 target tok" in txt_all:
                    errs.append(f"{rel}: ungrounded '+1 target tok' bonus claim still present")
                # H3 & L2: verify memory invariants and distinct rendered states across modes & steps
                snapshots = {}
                for m in ("contiguous", "paged"):
                    await page.locator(f'#nbie-mem button[data-mem="{m}"]').click()
                    if m == "paged":
                        # Wrap from contiguous step 3 (index 2) back to step 1 (index 0)
                        await page.locator("#nbie-step").click()
                    for st_i in range(3):
                        if st_i > 0:
                            await page.locator("#nbie-step").click()
                        cur_st = await page.get_attribute("#nbie-slots", "data-step")
                        if cur_st != str(st_i):
                            errs.append(f"{rel} ({m}): expected data-step='{st_i}', got '{cur_st}'")
                        snap = await page.evaluate("() => document.querySelector('#nbie-slots').outerHTML")
                        snapshots[(m, st_i)] = snap
                        if st_i > 0 and snap == snapshots[(m, st_i - 1)]:
                            errs.append(f"{rel} ({m}): step {st_i} and step {st_i + 1} render identical #nbie-slots")
                        d_hidden = await page.locator("#nbie-d-blocked").is_hidden()
                        if m == "contiguous" and st_i == 2 and d_hidden:
                            errs.append(f"{rel} (contiguous step 3): #nbie-d-blocked banner should be visible")
                        if not (m == "contiguous" and st_i == 2) and not d_hidden:
                            errs.append(f"{rel} ({m} step {st_i + 1}): #nbie-d-blocked banner should be hidden")
                        m_err = await page.evaluate(f"""() => {{
                            const slots = [...document.querySelectorAll('#nbie-slots .nbie-slot')];
                            const vals = slots.map(s => s.getAttribute('data-val'));
                            const tile = parseInt(document.querySelector('#nbie-waste-v').textContent, 10);
                            const marks = vals.filter(v => v === '×').length;
                            if (tile !== marks) return `tile=${{tile}} != marked ×=${{marks}}`;
                            if ('{m}' === 'paged') {{
                                for (let p = 0; p < 4; p++) {{
                                    const owners = new Set(vals.slice(p*4, p*4+4).filter(v => 'ABCD'.includes(v)));
                                    if (owners.size > 1) return `page ${{p}} has multiple owners: ${{[...owners]}}`;
                                }}
                            }} else {{
                                for (const ch of ['A','B','C','D']) {{
                                    const idxs = vals.map((v,i) => v===ch?i:-1).filter(i => i>=0);
                                    for (let k=1; k<idxs.length; k++) if (idxs[k] !== idxs[k-1]+1) return `seq ${{ch}} split across gaps`;
                                }}
                                if ({st_i} === 2 && vals.includes('D')) return 'contiguous step 3 must not draw D placed';
                            }}
                            return '';
                        }}""")
                        if m_err:
                            errs.append(f"{rel} ({m} step {st_i+1}): {m_err}")
                # Compare what is drawn (slot owners), not class names that always differ
                drawn = {k: re.findall(r'data-val="(.)"', v) for k, v in snapshots.items()}
                for st_i in range(3):
                    if drawn[("contiguous", st_i)] == drawn[("paged", st_i)] and st_i != 1:
                        errs.append(f"{rel}: Contiguous and Paged step {st_i + 1} show identical slot owners")
                if "D" not in drawn[("paged", 2)]:
                    errs.append(f"{rel}: Paged step 3 must place D")
                await page.locator("#nbie-race").click()
                bars_txt = await page.locator("#nbie-bars").text_content() or ""
                if "60 passes" not in bars_txt or "27 passes" not in bars_txt:
                    errs.append(f"{rel}: reduced-motion replay must show final pass counts ({bars_txt})")
        finally:
            await ctx.close()

        for w in WIDTHS:
            wctx = await new_context(browser, w, "reduce")
            wpage = await wctx.new_page()
            try:
                await wpage.goto(f"{check_pages.FAKE_ORIGIN}/{rel}", timeout=90000)
                await wpage.wait_for_selector(host_sel, timeout=15000)
                await wpage.wait_for_timeout(200)
                ov = await wpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
                if ov:
                    errs.append(f"{rel}@{w}px: horizontal overflow")
                if w == 375 and "inference-engine" in rel:
                    # Paged must still look paged on phones
                    if await wpage.locator("#nbie-slots .nbie-slot").count() != 16:
                        errs.append(f"{rel}@375px: pool must show 16 slots")
                    await wpage.locator('#nbie-mem button[data-mem="paged"]').click()
                    if await wpage.locator("#nbie-slots .nbie-page").count() != 4:
                        errs.append(f"{rel}@375px: paged layout must show 4 separate pages")
            finally:
                await wctx.close()
    return errs


async def run_all() -> list[str]:
    from playwright.async_api import async_playwright

    errors: list[str] = check_notebook_script_tags()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            for rel in SD_PAGES:
                errors.extend(await check_sd_page(browser, rel))
            errors.extend(await check_rag(browser))
            errors.extend(await check_gpu_stack(browser))
            errors.extend(await check_concept_latency(browser))
            errors.extend(await check_concept_rate_limiting(browser))
            errors.extend(await check_investigation_agent(browser))
            errors.extend(await check_guardrails(browser))
            errors.extend(await check_notebook_widgets(browser))
        finally:
            await browser.close()
    return errors


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    errors = asyncio.run(run_all())
    if errors:
        print(f"FAILED: {len(errors)} flow issue(s):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("OK: all 12 interactive flows and notebook widgets passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
