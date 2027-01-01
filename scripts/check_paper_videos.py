#!/usr/bin/env python3
"""Layout checks for the code-drawn paper videos, in the manner of check_kv_motion.py:
fit, overlap, clipping, text size, one set on screen, short flights, values beside their bars,
controls, no autoplay, reduced motion and print.

Run from the repository root: python scripts/check_paper_videos.py
"""
from __future__ import annotations

import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_papers_browser import serve  # noqa: E402
import paper_aids  # noqa: E402

PAGES = ("papers/subword-bpe/video.html", "papers/chain-of-thought/video.html")
VIEWPORTS = ((1280, 720), (1366, 768), (1920, 1080), (390, 844), (375, 812), (812, 375),
             (375, 667), (390, 664), (360, 640), (667, 375))
# More short and narrow screens, held to the picture's geometry only: frame, boxes, labels and controls.
SHORT = ((375, 548), (375, 635), (393, 659), (320, 568), (568, 320), (414, 715), (412, 732), (736, 414), (740, 360), (780, 360), (844, 340))
# after Play, at least this much of the picture is on screen, with the whole caption
SHOWN = 0.95
FILL_AT = ((1366, 768), (1920, 1080))
FILL_WIDTH, FILL_HEIGHT = 0.5, 0.55
MIN_TEXT_PX = 11.5
MIN_FLYING_TEXT_PX = 8
MAX_FLIGHT = 2.5          # seconds anything may stay in the air without a break
LABEL_REACH = 24          # a value stands this close to its bar, in drawing units
OVERLAP_PER_BEAT = 0.8    # seconds of any words on words within one beat
VALUES_WITHIN = 1.5       # a percentage a caption names is drawn this soon
# screen sizes checked side by side
WORKERS = 8
DT = 0.5
MIN_TRAVEL = 0.4

# Visible drawn text: inside the stage, apart from other text, large enough. While the camera flies from one
# station to the next (data-flying), things are on their way into or out of the picture.
FRAME = r"""([minPx, flyingPx]) => {
  const svg = document.querySelector('.pv-stage svg');
  const view = svg.viewBox.baseVal;
  const scale = svg.getScreenCTM().a;
  const faults = [];
  const shown = el => { for (let n = el; n && n !== svg; n = n.parentNode) {
      const o = n.getAttribute('opacity'); if (o !== null && parseFloat(o) < 0.6) return false; } return true; };
  const texts = [...svg.querySelectorAll('text')].filter(shown).filter(t => t.textContent.trim());
  const boxes = texts.map(t => [t.textContent, t.getBBox()]);
  const flying = svg.hasAttribute('data-flying');
  if (/NaN|undefined/.test(svg.innerHTML)) faults.push('broken geometry or words in the drawing (NaN or undefined)');
  for (const [s, b] of flying ? [] : boxes) {
    if (b.x < -1 || b.y < -1 || b.x + b.width > view.width + 1 || b.y + b.height > view.height + 1)
      faults.push('outside the stage: ' + s);
  }
  for (const t of texts) {
    const px = parseFloat(t.getAttribute('font-size')) * scale;
    if (px < (flying ? flyingPx : minPx)) faults.push('text ' + px.toFixed(1) + 'px' + (flying ? ' in flight' : '') + ': ' + t.textContent);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i][1], b = boxes[j][1];
    // a label in flight rides on an opaque tile drawn over the rest; settled pictures are still held to this
    if (texts[i].closest('.pv-moving') || texts[j].closest('.pv-moving')) continue;
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    if (w > 1 && h > 3) faults.push('text overlap: ' + boxes[i][0] + ' / ' + boxes[j][0]);
  }
  // a box in flight keeps its words inside it, like a settled one
  for (const g of svg.querySelectorAll('g.pv-moving[data-k="block"]')) {
    const face = g.querySelector('.pv-face');
    if (!face || !shown(face)) continue;
    const box = face.getBBox();
    for (const t of g.querySelectorAll('text')) {
      const b = t.getBBox();
      if (shown(t) && t.textContent.trim() && (b.x < box.x - 2 || b.x + b.width > box.x + box.width + 2))
        faults.push('words spill out of a box in flight: ' + t.textContent);
    }
  }
  for (const r of flying ? [] : svg.querySelectorAll('.pv-face')) {
    const b = r.getBBox();
    if (shown(r) && b.width > 0 && (b.x < -1 || b.x + b.width > view.width + 1 || b.y + b.height > view.height + 1))
      faults.push('box outside the stage at ' + Math.round(b.x) + ',' + Math.round(b.y));
  }
  return faults;
}"""

# How much of the stage the drawn things (not the background panels) span.
FILL = r"""() => {
  const stage = document.querySelector('.pv-stage').getBoundingClientRect();
  const boxes = [...document.querySelectorAll('.pv-stage [data-k]:not([data-k="zone"])')]
    .map(g => g.getBoundingClientRect()).filter(b => b.width > 0 && b.height > 0);
  if (!boxes.length) return [0, 0];
  return [(Math.max(...boxes.map(b => b.right)) - Math.min(...boxes.map(b => b.left))) / stage.width,
          (Math.max(...boxes.map(b => b.bottom)) - Math.min(...boxes.map(b => b.top))) / stage.height];
}"""

# A settled picture: boxes stand apart from each other and from panel titles, their words stay on them,
# and bars that measure the same thing are drawn to one scale.
SOLID = r"""() => {
  const svg = document.querySelector('.pv-stage svg');
  const faults = [];
  const shown = el => { for (let n = el; n && n !== svg; n = n.parentNode) {
      const o = n.getAttribute('opacity'); if (o !== null && parseFloat(o) < 0.6) return false; } return true; };
  // boxes are seen in perspective: compare their outlines (separating axes), not their upright rectangles
  const rect = b => [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]];
  const cross = (a, b, slack) => {
    let depth = Infinity;
    for (const shape of [a, b]) for (let i = 0; i < shape.length; i++) {
      const p = shape[i], q = shape[(i + 1) % shape.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const axis = [(p[1] - q[1]) / len, (q[0] - p[0]) / len];
      const span = s => s.map(v => v[0] * axis[0] + v[1] * axis[1]);
      const x = span(a), y = span(b);
      depth = Math.min(depth, Math.min(Math.max(...x), Math.max(...y)) - Math.max(Math.min(...x), Math.min(...y)));
    }
    return depth > slack;
  };
  const blocks = [];
  for (const g of svg.querySelectorAll('g[data-k="block"]')) {
    const face = g.querySelector('.pv-face');
    if (!face || !shown(face)) continue;
    const box = face.getBBox(), id = g.dataset.id;
    const n = (face.getAttribute('d').match(/-?[\d.]+/g) || []).map(Number);
    if (n.length < 8) { faults.push('broken geometry: ' + id); continue; }
    blocks.push([id, [[n[0], n[1]], [n[2], n[3]], [n[4], n[5]], [n[6], n[7]]]]);
    for (const t of g.querySelectorAll('text')) {
      if (!shown(t) || !t.textContent.trim()) continue;
      const b = t.getBBox(), loose = b.height * 0.08;
      if (b.x < box.x - 1 || b.x + b.width > box.x + box.width + 1 || b.y < box.y - loose || b.y + b.height > box.y + box.height + loose)
        faults.push('words spill out of their box: ' + t.textContent + ' (' + Math.round(b.width) + ' in ' + Math.round(box.width) + ')');
    }
  }
  const titles = [...svg.querySelectorAll('text.pv-title')].filter(shown).map(t => [t.textContent, t.getBBox()]);
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      if (cross(blocks[i][1], blocks[j][1], 0.05)) faults.push('boxes on top of each other: ' + blocks[i][0] + ' / ' + blocks[j][0]);
    }
    for (const [words, b] of titles) if (cross(blocks[i][1], rect(b), 2.5)) faults.push('box over a panel title: ' + blocks[i][0] + ' / ' + words);
    for (const t of svg.querySelectorAll('g[data-k="text"] text')) {
      if (shown(t) && cross(blocks[i][1], rect(t.getBBox()), 3)) faults.push('box over a label: ' + blocks[i][0] + ' / ' + t.textContent);
    }
  }
  // every settled thing stands on a platform of the set
  const zones = [...svg.querySelectorAll('g[data-k="zone"]')].map(g => {
    const n = g.querySelector('.pv-face').getAttribute('d').match(/-?[\d.]+/g).map(Number);
    return [[n[0], n[1]], [n[2], n[3]], [n[4], n[5]], [n[6], n[7]]];
  });
  const inside = (p, poly, slack) => poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len >= -slack;
  });
  const held = (corners, slack) => zones.some(z => corners.every(p => inside(p, z, slack)));
  for (const t of svg.querySelectorAll('.pv-world text')) {
    if (!shown(t) || !t.textContent.trim()) continue;
    const b = t.getBBox(), pad = b.height * 0.15;
    if (!held(rect({ x: b.x, y: b.y + pad, width: b.width, height: b.height - 2 * pad }), 2))
      faults.push('words reach past their platform: ' + t.textContent);
  }
  for (const [id, corners] of blocks) if (!held(corners, 4)) faults.push('box reaches past its platform: ' + id);
  // a counted dot is never hidden behind a box drawn after it
  const drawn = [...svg.querySelectorAll('.pv-world > g[data-id]')].filter(g => g.firstElementChild && shown(g.firstElementChild));
  drawn.forEach((g, i) => {
    if (g.dataset.k !== 'dot') return;
    const c = g.querySelector('circle').getBBox(), mid = [c.x + c.width / 2, c.y + c.height / 2];
    for (const later of drawn.slice(i + 1)) {
      const hit = blocks.find(b => b[0] === later.dataset.id && later.dataset.k === 'block');
      if (hit && inside(mid, hit[1], 0)) faults.push('a dot is hidden behind a box: ' + g.dataset.id + ' / ' + hit[0]);
    }
  });
  // each measured bar shows its value
  for (const g of svg.querySelectorAll('g[data-unit]')) {
    const value = svg.querySelector('g[data-of="' + g.dataset.id + '"] text');
    if (!value || !shown(value)) faults.push('bar without its value: ' + g.dataset.id);
  }
  // one value-to-length scale per unit: the longest bar sets it (a bar too short to see may be 2 units long)
  const scale = {};
  for (const g of svg.querySelectorAll('g[data-unit]')) {
      (scale[g.dataset.unit] = scale[g.dataset.unit] || []).push([parseFloat(g.dataset.len), parseFloat(g.dataset.val), g.dataset.id]);
  }
  for (const [unit, list] of Object.entries(scale)) {
    const [len, val, ref] = list.reduce((a, b) => b[1] > a[1] ? b : a);
    for (const [other, value, id] of list) {
      const want = len * value / val;
      if (Math.abs(other - want) > Math.max(0.02 * want, 2.5))
        faults.push('bars in ' + unit + ' are on different scales: ' + id + ' is ' + other + ' long for ' + value + ', ' + ref + ' is ' + len + ' for ' + val);
    }
  }
  return faults;
}"""

# A value stands beside its bar at every moment the two are shown.
BESIDE = r"""reach => {
  const svg = document.querySelector('.pv-stage svg');
  const faults = [];
  for (const g of svg.querySelectorAll('g[data-of]')) {
    const bar = svg.querySelector('g[data-id="' + g.dataset.of + '"] .pv-face'), text = g.querySelector('text');
    if (!text) continue;
    if (!bar) { faults.push('value without its bar: ' + text.textContent); continue; }
    const a = bar.getBBox(), b = text.getBBox();
    const gap = Math.hypot(Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width), Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height));
    if (gap > reach) faults.push('value away from its bar: ' + text.textContent + ' (' + Math.round(gap) + ')');
  }
  return faults;
}"""

# Over the whole video: how long anything stays in the air, and for how long within a beat words lie on words.
TIMELINE = r"""step => {
  const shown = el => { for (let n = el; n && n.tagName !== 'svg'; n = n.parentNode) {
      const o = n.getAttribute('opacity'); if (o !== null && parseFloat(o) < 0.6) return false; } return true; };
  let longest = 0, since = null, at = 0;
  const beats = paperVideo.beats.map(b => {
    let overlap = 0, pair = '';
    for (let t = b.t; t < b.t + b.d; t += step) {
      paperVideo.seek(t);
      const svg = document.querySelector('.pv-stage svg');
      if (svg.hasAttribute('data-flying')) {
        if (since === null) since = t;
        if (t + step - since > longest) { longest = t + step - since; at = since; }
      } else since = null;
      const texts = [...svg.querySelectorAll('.pv-world text')].filter(x => x.textContent.trim() && shown(x)).map(x => [x.textContent, x.getBBox()]);
      let hit = '';
      for (let i = 0; i < texts.length && !hit; i++) for (let j = i + 1; j < texts.length; j++) {
        const a = texts[i][1], c = texts[j][1];
        if (Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x) > 3 && Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y) > 4) {
          hit = texts[i][0] + ' / ' + texts[j][0]; break;
        }
      }
      if (hit) { overlap += step; pair = hit; }
    }
    return [b.t, overlap, pair];
  });
  const landed = paperVideo.beats.filter(b => { paperVideo.seek(b.t + b.d - 0.02); return document.querySelector('.pv-stage svg[data-flying]'); }).map(b => b.t);
  return { longest, at, beats, landed };
}"""

# Words may cross while something is on its way, but not stay on top of each other.
LINGER = r"""([step, limit]) => {
  const svg = () => document.querySelector('.pv-stage svg');
  const shown = el => { for (let n = el; n && n.tagName !== 'svg'; n = n.parentNode) {
      const o = n.getAttribute('opacity'); if (o !== null && parseFloat(o) < 0.6) return false; } return true; };
  const since = new Map(), worst = new Map();
  for (let t = 0; t <= paperVideo.duration; t += step) {
    paperVideo.seek(t);
    const texts = [...svg().querySelectorAll('.pv-world text')].filter(x => x.textContent.trim() && shown(x))
      .map(x => [x.closest('[data-id]').dataset.id + ' "' + x.textContent + '"', x.getBBox()]);
    const now = new Set();
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i][1], b = texts[j][1];
      if (Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 3 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 4)
        now.add(texts[i][0] + ' / ' + texts[j][0]);
    }
    for (const key of now) {
      if (!since.has(key)) since.set(key, t);
      const run = t - since.get(key);
      if (run > limit && !(worst.get(key) || [0])[0] >= run) worst.set(key, [run, since.get(key)]);
    }
    for (const key of [...since.keys()]) if (!now.has(key)) since.delete(key);
  }
  return [...worst].map(([key, [run, at]]) => [at, run, key]);
}"""
LINGER_LIMIT = 0.5

FIT = r"""() => {
  const faults = [];
  window.scrollTo(0, 0);
  for (const sel of ['.pv-stage', '.pv-caption', '.pv-controls input', '.pv-play', '.pv-chapters']) {
    const r = document.querySelector(sel).getBoundingClientRect();
    if (r.left < 0 || r.right > innerWidth + 1) faults.push(sel + ' is off screen sideways');
    if (r.bottom + scrollY > document.documentElement.scrollHeight + 1) faults.push(sel + ' cannot be scrolled to');
  }
  const words = document.querySelector('.pv-caption');
  if (words.scrollHeight > words.clientHeight + 1) faults.push('a caption is cut off inside its box');
  window.scrollTo(0, 0);
  const player = document.querySelector('.pv-player');
  if (player.scrollHeight > player.clientHeight + 1) faults.push('the player overflows its height');
  if (document.documentElement.scrollWidth > innerWidth + 1) faults.push('horizontal scroll');
  const chapters = document.querySelector('.pv-chapters');
  if (chapters.scrollWidth > chapters.clientWidth + 1) faults.push('chapter buttons are cut off');
  const time = document.querySelector('.pv-time');
  if (!time.offsetParent || !time.textContent.includes('/')) faults.push('the time readout is hidden');
  const stage = document.querySelector('.pv-stage').getBoundingClientRect();
  if (stage.height < Math.min(innerHeight * 0.4, 390)) faults.push('stage only ' + Math.round(stage.height) + 'px tall');
  return faults;
}"""


def check_video(browser, base: str, path: str, errors: list[str], viewports, rest: bool) -> None:
    for width, height in viewports:
        where = f"{path} {width}x{height}"
        page = browser.new_page(viewport={"width": width, "height": height})
        script_errors: list[str] = []
        page.on("pageerror", lambda exc: script_errors.append(str(exc)))
        page.goto(base + path)
        page.wait_for_function("window.paperVideo")
        page.wait_for_timeout(400)
        if page.inner_text(".pv-play") != "Play" or page.input_value(".pv-controls input") != "0":
            errors.append(f"{where}: the video must not play by itself")
        duration = page.evaluate("paperVideo.duration")
        steps = page.evaluate("paperVideo.steps")
        faults: dict[str, float] = {}
        times = [i * DT for i in range(int(duration / DT) + 1)] + [s["t"] + s["dur"] - 0.01 for s in steps]
        for t in sorted(times):
            page.evaluate("t => paperVideo.seek(t)", t)
            for fault in page.evaluate(FRAME, [MIN_TEXT_PX, MIN_FLYING_TEXT_PX]):
                faults.setdefault(fault, t)
        for beat in page.evaluate("paperVideo.beats"):
            at = beat["t"] + beat["d"] - 0.02
            page.evaluate("t => paperVideo.seek(t)", at)
            for fault in page.evaluate(SOLID):
                faults.setdefault(fault, at)
        for t in sorted(times + [b["t"] + 0.3 for b in page.evaluate("paperVideo.beats")]):
            page.evaluate("t => paperVideo.seek(t)", t)
            for fault in page.evaluate(BESIDE, LABEL_REACH):
                faults.setdefault(fault, t)
        timeline = page.evaluate(TIMELINE, 0.1)
        if timeline["longest"] > MAX_FLIGHT:
            faults.setdefault(f"things stay in the air for {timeline['longest']:.1f}s", timeline["at"])
        for at in timeline["landed"][:2]:
            faults.setdefault("something is still in the air when the beat ends", at)
        for at, seconds, pair in timeline["beats"]:
            if seconds > OVERLAP_PER_BEAT:
                faults.setdefault(f"words lie on words for {seconds:.1f}s of one beat, e.g. {pair}", at)
        for step in steps:
            named = re.findall(r"\d+(?:\.\d+)?%", step["cap"])
            if not named:
                continue
            seen = []
            for at in (step["t"] + VALUES_WITHIN, step["t"] + step["dur"] - 0.02):
                page.evaluate("t => paperVideo.seek(t)", at)
                seen.append(page.evaluate("() => [...document.querySelectorAll('.pv-world text')].map(t => t.textContent).join(' | ')"))
            late = [n for n in named if n in seen[1] and n not in seen[0]]
            if late:
                faults.setdefault(f"the caption names {late} before they are drawn", step["t"])
        for at, run, pair in page.evaluate(LINGER, [0.1, LINGER_LIMIT])[:4]:
            faults.setdefault(f"words stay on top of each other for {run:.1f}s: {pair}", at)
        if (width, height) in FILL_AT:
            for beat in page.evaluate("paperVideo.beats"):
                at = beat["t"] + beat["d"] - 0.02
                page.evaluate("t => paperVideo.seek(t)", at)
                wide, tall = page.evaluate(FILL)
                if wide < FILL_WIDTH or tall < FILL_HEIGHT:
                    faults.setdefault(f"large empty stage: drawing spans {wide:.0%} of the width, {tall:.0%} of the height", at)
        # Continuous motion, not slides: within almost every beat the picture changes by travel.
        if (width, height) == VIEWPORTS[0]:
            beats = page.evaluate("paperVideo.beats")
            travelling = 0
            for beat in beats:
                page.evaluate("t => paperVideo.seek(t)", beat["t"] + min(1.5, beat["d"] * 0.65) / 2)
                travelling += page.locator(".pv-stage .pv-moving").count() > 0
            if travelling < MIN_TRAVEL * len(beats):
                faults.setdefault(f"only {travelling} of {len(beats)} beats have objects that travel", 0.0)
        for step in steps:
            page.evaluate("t => paperVideo.seek(t)", step["t"] + step["dur"] / 2)
            for fault in page.evaluate(FIT):
                faults.setdefault(fault, step["t"])
        # one of each kind first, so a frequent fault does not hide the others
        kinds: dict[str, str] = {}
        for fault in faults:
            kinds.setdefault(re.sub(r"[\d.]+", "", fault.split(":")[0]), fault)
        first = list(kinds.values())
        for fault in (first + [f for f in faults if f not in first])[:max(8, len(first))]:
            errors.append(f"{where} at {faults[fault]:.1f}s: {fault}")
        if any(f in faults for f in page.evaluate(FIT)):
            page.close()  # controls off screen: already reported, and they cannot be clicked
            continue
        check_shown(page, path, where, errors)
        # Play, pause and keyboard work.
        page.evaluate("paperVideo.seek(0)")
        page.click(".pv-play")
        page.wait_for_timeout(500)
        page.click(".pv-play")
        if float(page.input_value(".pv-controls input")) <= 0:
            errors.append(f"{where}: Play does not move the video")
        page.focus(".pv-stage")
        before = page.input_value(".pv-controls input")
        page.keyboard.press("ArrowRight")
        if page.input_value(".pv-controls input") == before:
            errors.append(f"{where}: the right arrow key does not step")
        errors.extend(f"{where}: script error: {e}" for e in script_errors)
        page.close()

    if not rest:
        return
    # Reduced motion shows each step settled from its first moment.
    page = browser.new_page(reduced_motion="reduce")
    page.goto(base + path)
    page.wait_for_function("window.paperVideo")
    for step in page.evaluate("paperVideo.beats"):
        pictures = []
        for at in (step["t"] + 0.01, step["t"] + step["d"] - 0.01):
            page.evaluate("t => paperVideo.seek(t)", at)
            pictures.append(page.inner_html(".pv-stage svg"))
        if pictures[0] != pictures[1]:
            errors.append(f"{path}: reduced motion still animates at {step['t']:.1f}s")
            break
    check_print_colours(browser, base, path, errors)
    page.emulate_media(media="print")
    for selector in (".pv-stage", ".pv-controls", ".pv-chapters"):
        if page.is_visible(selector):
            errors.append(f"{path}: {selector} must not print")
    page.close()


# Contrast of each printed text block against white paper.
CONTRAST = r"""() => {
  const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x = x / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const white = c => c === 'rgba(0, 0, 0, 0)' || lum(c) > 0.9;
  const faults = [];
  for (const el of document.querySelectorAll('.pv-transcript li, .pv-transcript h2, .pv-transcript h3, .pv-head h1, .pv-head a')) {
    const ratio = 1.05 / (lum(getComputedStyle(el).color) + 0.05);
    if (ratio < 4.5) faults.push(el.tagName + ' ' + ratio.toFixed(1) + ':1');
    for (let n = el; n; n = n.parentElement) if (!white(getComputedStyle(n).backgroundColor)) faults.push(n.tagName + ' prints on a dark ground');
  }
  return [...new Set(faults)];
}"""


# What a settled beat of the counting shows: the tiles that are lit and what each counter reads.
COUNTED = r"""() => {
  const svg = document.querySelector('.pv-stage svg');
  return {
    lit: [...svg.querySelectorAll('g[data-id^="s"]')].filter(g => /^s\d+:/.test(g.dataset.id))
      .filter(g => (g.querySelector('.pv-face')?.getAttribute('style') || '').includes('pv-t-hot')).map(g => g.dataset.id),
    counts: Object.fromEntries([...svg.querySelectorAll('g[data-unit^="pairs"]')].map(g => [g.dataset.id, +g.dataset.val])),
    pile: [...svg.querySelectorAll('g[data-id]')].filter(g => /^w\d+$/.test(g.dataset.id)).length,
    words: [...svg.querySelectorAll('.pv-world text')].map(t => t.textContent).join(' | ')
  };
}"""


# What of the picture and the caption is on screen, below a bar that stays put.
SEEN = r"""() => {
  const header = document.querySelector('.site-bar');
  const top = header && getComputedStyle(header).position === 'sticky' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const part = sel => { const r = document.querySelector(sel).getBoundingClientRect();
    return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, top)) / r.height; };
  return [part('.pv-stage'), part('.pv-caption')];
}"""

# The Play controls that are wholly on screen as the page stands.
PLAYABLE = r"""() => ['.pv-tap', '.pv-play'].filter(sel => { const el = document.querySelector(sel);
  if (!el || el.hidden) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || r.top < 0 || r.bottom > innerHeight + 1) return false;
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return hit === el || el.contains(hit); })"""


def check_play(browser, base: str, path: str, size: tuple[int, int], errors: list[str]) -> None:
    """Play is on the first screen; pressing it, or the Play button further down, shows picture and words together."""
    width, height = size
    where = f"{path} {width}x{height}"
    for way in ("first screen", "control row"):
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(base + path)
        page.wait_for_function("window.paperVideo")
        page.wait_for_timeout(400)
        ready = page.evaluate(PLAYABLE)
        if way == "first screen":
            if not ready:
                errors.append(f"{where}: no Play button on the first screen")
                page.close()
                continue
            target = ready[0]
        else:
            target = ".pv-play"
            page.evaluate("() => document.querySelector('.pv-play').scrollIntoView({ block: 'end' })")
        box = page.locator(target).bounding_box()
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.wait_for_timeout(500)
        if float(page.input_value(".pv-controls input")) <= 0:
            errors.append(f"{where}: Play ({way}) does not move the video")
        stage, caption = page.evaluate(SEEN)
        pause = page.evaluate("() => { const r = document.querySelector('.pv-play').getBoundingClientRect();"
                              " return (Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height; }")
        if pause < SHOWN:
            errors.append(f"{where}: after Play ({way}) only {pause:.0%} of the Pause button is on screen")
        if stage < SHOWN or caption < 0.999:
            errors.append(f"{where}: after Play ({way}) only {stage:.0%} of the picture and {caption:.0%} of the caption are on screen")
        page.close()


def check_short(browser, base: str, path: str, errors: list[str], sizes) -> None:
    """Short and narrow screens: every settled beat keeps its words in the frame, in their boxes and apart."""
    for width, height in sizes:
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(base + path)
        page.wait_for_function("window.paperVideo")
        page.wait_for_timeout(300)
        faults: dict[str, float] = {}
        for beat in page.evaluate("paperVideo.beats"):
            at = beat["t"] + beat["d"] - 0.02
            page.evaluate("t => paperVideo.seek(t)", at)
            for fault in page.evaluate(FRAME, [MIN_TEXT_PX, MIN_FLYING_TEXT_PX]) + page.evaluate(SOLID):
                faults.setdefault(fault, at)
        for step in page.evaluate("paperVideo.steps"):
            page.evaluate("t => paperVideo.seek(t)", step["t"] + step["dur"] / 2)
            for fault in page.evaluate(FIT):
                faults.setdefault(fault, step["t"])
        check_shown(page, path, f"{path} {width}x{height}", errors)
        for fault, at in list(faults.items())[:8]:
            errors.append(f"{path} {width}x{height} at {at:.1f}s: {fault}")
        page.close()


def check_shown(page, path: str, where: str, errors: list[str]) -> None:
    """Every beat that reads a word lights its letters and moves a counter; the sorted pile keeps all
    its fifty squares; a worked sum keeps the question it came from."""
    steps, beats = page.evaluate("paperVideo.steps"), page.evaluate("paperVideo.beats")

    def settled(beat):
        page.evaluate("t => paperVideo.seek(t)", beat["t"] + beat["d"] - 0.02)
        return page.evaluate(COUNTED)

    if "bpe" in path:
        counting = [s for s in steps if "count every pair" in s["cap"]]
        inside = [b for s in counting for b in beats if s["t"] - 0.001 <= b["t"] < s["t"] + s["dur"] - 0.001]
        if len(inside) < 2:
            errors.append(f"{where}: no counting beats found to check")
            return
        before = settled(inside[0])["counts"]
        for word, beat in enumerate(inside[1:]):
            now = settled(beat)
            if not any(i.startswith(f"s{word}:") for i in now["lit"]):
                errors.append(f"{where} at {beat['t']:.1f}s: counting word {word + 1} lights none of its letters")
            if now["counts"] == before:
                errors.append(f"{where} at {beat['t']:.1f}s: counting word {word + 1} changes no counter")
            before = now["counts"]
        return
    piles = 0
    for beat in beats:
        now = settled(beat)
        piles += now["pile"] > 0
        if now["pile"] not in (0, 50):
            errors.append(f"{where} at {beat['t']:.1f}s: {now['pile']} of the 50 wrong answers are on screen")
            break
        if "2 × 3 =" in now["words"] and "5 balls" not in now["words"]:
            errors.append(f"{where} at {beat['t']:.1f}s: the worked sum is shown without its question")
            break
    if not piles:
        errors.append(f"{where}: the 50 wrong answers are never shown")


# Which platform each movable thing stands on, and whether it is moving.
WHERE = r"""() => {
  const svg = document.querySelector('.pv-stage svg'), view = svg.viewBox.baseVal;
  const zones = [...svg.querySelectorAll('g[data-k="zone"]')].filter(g => g.querySelector('.pv-face')).map(g => [g.dataset.id, g.querySelector('.pv-face').getBBox()]);
  const at = b => [b.x + b.width / 2, b.y + b.height / 2];
  const things = [...svg.querySelectorAll('g[data-k="block"], g[data-k="dot"]')].map(g => {
    const [x, y] = at(g.getBBox());
    const zone = zones.find(([, z]) => x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height);
    return [g.dataset.id, zone ? zone[0] : '', g.classList.contains('pv-moving')];
  });
  return { zones: zones.map(([id, z]) => [id, ...at(z).map((v, i) => v / (i ? view.height : view.width)),
    z.width / view.width, z.height / view.height]), things };
}"""


def check_set(browser, base: str, path: str, errors: list[str]) -> None:
    """One set seen in perspective: its platforms never leave, and in every chapter something passes across it."""
    for width, height in ((1366, 768), (375, 812)):
        where = f"{path} {width}x{height}"
        page = browser.new_page(viewport={"width": width, "height": height})
        page.goto(base + path)
        page.wait_for_function("window.paperVideo")
        chapters = page.evaluate("() => document.querySelectorAll('.pv-transcript h3').length")
        first: dict[str, list[float]] = {}
        crossed: set[int] = set()
        seen: dict[tuple[int, str], set[str]] = {}
        broken = tilted = False
        for beat in page.evaluate("paperVideo.beats"):
            # through the first seconds, when things are on their way, and then on to the end of the beat
            for after in sorted({min(beat["d"] - 0.02, s) for s in (0.05, 0.25, 0.45, 0.65, 0.85, 1.05, 1.4, 1.8, beat["d"] * 0.75, beat["d"])}):
                page.evaluate("t => paperVideo.seek(t)", beat["t"] + after)
                chapter = int(page.get_attribute(".pv-stage svg", "data-chapter"))
                now = page.evaluate(WHERE)
                zones = {z[0]: z[1:] for z in now["zones"]}
                first = first or zones
                if not broken and (len(zones) < 3 or set(zones) != set(first) or any(
                        abs(a - b) > 0.06 for key in zones for a, b in zip(zones[key], first[key]))):
                    errors.append(f"{where} at {beat['t']:.1f}s: the set does not stay on screen: {sorted(zones)}")
                    broken = True
                for thing, zone, moving in now["things"]:
                    if moving and zone:
                        places = seen.setdefault((chapter, thing), set())
                        places.add(zone)
                        if len(places) > 1:
                            crossed.add(chapter)
            tilted = tilted or page.evaluate(r"""() => [...document.querySelectorAll('.pv-stage .pv-face')].some(p => {
              const n = p.getAttribute('d').match(/-?[\d.]+/g).map(Number); return Math.abs(n[1] - n[3]) > 0.4 || Math.abs(n[0] - n[6]) > 0.4; })""")
        idle = [c + 1 for c in range(chapters) if c not in crossed]
        if idle:
            errors.append(f"{where}: nothing passes from one platform to another in chapter(s) {idle}")
        if not tilted:
            errors.append(f"{where}: the picture has no perspective")
        page.close()


def check_no_match(browser, base: str, errors: list[str]) -> None:
    """A merge that fits the new word is never shown as "no match"."""
    page = browser.new_page()
    page.goto(base + PAGES[0])
    page.wait_for_function("window.paperVideo")
    pairs = page.evaluate("window.videoMerges")
    word, fitting = list("lowest") + ["</w>"], []
    for first, second in pairs:
        out, i = [], 0
        while i < len(word):
            if word[i] == first and i + 1 < len(word) and word[i + 1] == second:
                out.append(first + second)
                i += 2
            else:
                out.append(word[i])
                i += 1
        if len(out) != len(word):
            fitting.append(f"{first.replace('</w>', '·')} + {second.replace('</w>', '·')}")
        word = out
    merged = set()
    for beat in page.evaluate("paperVideo.beats"):
        at = beat["t"] + beat["d"] - 0.02
        page.evaluate("t => paperVideo.seek(t)", at)
        chip = page.evaluate("""() => { const g = document.querySelector('.pv-stage g[data-id="probe"]'); return g ? g.textContent : ''; }""")
        for pair in fitting:
            if chip.startswith(pair + ":"):
                errors.append(f"{PAGES[0]} at {at:.1f}s: a merge that fits is shown as '{chip}'")
            if chip.startswith(pair + " merged"):
                merged.add(pair)
    if len(merged) != len(fitting):
        errors.append(f"{PAGES[0]}: {len(fitting)} merges fit 'lowest' but only {len(merged)} are shown as merged")
    page.close()


def check_stated_length(browser, base: str, path: str, errors: list[str]) -> None:
    """The paper page says how long the video is, to within 20 seconds."""
    page = browser.new_page()
    page.goto(base + path.replace("video.html", ""))
    said = re.search(r"about (\d+)(?:(½)| and a half)? minutes?", page.inner_text(".video-link"))
    page.goto(base + path)
    page.wait_for_function("window.paperVideo")
    duration = page.evaluate("paperVideo.duration")
    page.close()
    if not said:
        errors.append(f"{path}: the link on the paper page must say about how long the video is")
    elif abs((int(said[1]) + (0.5 if said[2] or "half" in said[0] else 0)) * 60 - duration) > 20:
        errors.append(f"{path}: the paper page says '{said[0]}' but the video lasts {duration:.0f}s")


def check_print_colours(browser, base: str, path: str, errors: list[str]) -> None:
    for scheme, theme in (("light", ""), ("dark", ""), ("dark", "dark"), ("light", "dark")):
        page = browser.new_page(color_scheme=scheme)
        page.goto(base + path)
        page.wait_for_function("window.paperVideo")
        if theme:
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
        page.emulate_media(media="print")
        page.wait_for_timeout(350)
        faults = page.evaluate(CONTRAST)
        if faults:
            errors.append(f"{path} print ({scheme} system, theme {theme or 'unset'}): unreadable on paper: {faults[:4]}")
        page.close()


# Wordings that were wrong once, and words a caption must carry (checked against the paper).
WRONG_WORDS = {"as long as the steps": "the dot sequence is as long as the equation (Section 3.3)",
               "Only natural-language steps": "equation only also helped a little (Figure 5)"}
MUST_SAY = {"Dots as long as": "equation", "help a lot: 56.5%": "56.9%"}


def check_captions(browser, base: str, errors: list[str]) -> None:
    page = browser.new_page()
    page.goto(base + PAGES[1])
    page.wait_for_function("window.paperVideo")
    captions = [step["cap"] for step in page.evaluate("paperVideo.steps")]
    page.close()
    for words, why in WRONG_WORDS.items():
        if any(words in c for c in captions):
            errors.append(f"{PAGES[1]}: caption says '{words}': {why}")
    for start, word in MUST_SAY.items():
        hits = [c for c in captions if start in c]
        if not hits or any(word not in c for c in hits):
            errors.append(f"{PAGES[1]}: the caption with '{start}' must also say '{word}'")


def check_merges(browser, base: str, errors: list[str]) -> None:
    """The video's merges are the ones the paper's Algorithm 1 gives."""
    page = browser.new_page()
    page.goto(base + "papers/subword-bpe/")
    listing = page.inner_text("#algorithm1 code")
    page.goto(base + PAGES[0])
    page.wait_for_function("window.videoMerges")
    got = page.evaluate("window.videoMerges")
    page.close()
    want = [list(pair) for pair in paper_aids.algorithm1_merges(listing)]
    if json.dumps(got) != json.dumps(want):
        errors.append(f"{PAGES[0]}: merges differ from Algorithm 1: {got} != {want}")


def jobs() -> list[tuple]:
    """Every check as its own job: one screen size is independent of the next, so they run side by side."""
    out: list[tuple] = []
    for path in PAGES:
        out += [("video", path, size) for size in VIEWPORTS]
        out += [("short", path, size) for size in SHORT]
        out += [("play", path, size) for size in VIEWPORTS + SHORT]
        out += [("set", path, None), ("length", path, None)]
    return out + [("merges", None, None), ("nomatch", None, None), ("captions", None, None)]


def run_job(job: tuple) -> list[str]:
    kind, path, size = job
    errors: list[str] = []
    server, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            if kind == "video":
                check_video(browser, base, path, errors, (size,), size == VIEWPORTS[-1])
            elif kind == "short":
                check_short(browser, base, path, errors, (size,))
            elif kind == "play":
                check_play(browser, base, path, size, errors)
            elif kind == "set":
                check_set(browser, base, path, errors)
            elif kind == "length":
                check_stated_length(browser, base, path, errors)
            else:
                {"merges": check_merges, "nomatch": check_no_match, "captions": check_captions}[kind](browser, base, errors)
            browser.close()
    except Exception as exc:  # a job that breaks is a failure of the check, named
        errors.append(f"{kind} {path} {size}: {exc}")
    finally:
        server.shutdown()
    return errors


def main() -> int:
    with ProcessPoolExecutor(max_workers=max(1, min(WORKERS, os.cpu_count() or 1))) as pool:
        errors = [error for found in pool.map(run_job, jobs()) for error in found]
    if errors:
        print(f"FAILED: {len(errors)} issue(s) found:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("OK: paper videos passed (fit, filled stage, one set, short flights, overlap, text size, motion, controls, merges, captions, reduced motion, print colours).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
