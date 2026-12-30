#!/usr/bin/env python3
"""Check explainers/ml-motion/journey.html in Chromium via Playwright.

Serves the repository folder locally on an ephemeral port, checks:
  - 1280x720, 1920x1080, 390x844 and prefers-reduced-motion
  - no console errors / page errors / external requests
  - no page scroll (horizontal or vertical)
  - 9 chapters in exact order and contiguous
  - 40 persistent orbs at every sampled frame (full 1/30 s sweep across film)
  - max orb step distance per 1/30 s stays bounded (including chapter boundaries)
  - no full-screen blank frame
  - canvas labels & HUD text boxes inside viewport, non-overlapping, >= 13px on phone
  - each chapter shows name, formula/rule, and "use it when" line
  - independent Python recomputation matches all key numbers across all 9 algorithms
  - average seek render time under 30 ms
"""

from __future__ import annotations

import functools
import http.server
import math
import socketserver
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE_REL = "explainers/ml-motion/journey.html"

EXPECTED_CHAPTERS = [
    ("linear", "Linear Regression"),
    ("logistic", "Logistic Regression"),
    ("tree", "Decision Tree"),
    ("forest", "Random Forest"),
    ("boosting", "Gradient Boosting"),
    ("knn", "Nearest Neighbours"),
    ("kmeans", "K-Means"),
    ("neural", "Neural Network"),
    ("nextword", "Next-Word Prediction"),
]

# ---------------------------------------------------------------------------
# Exact shared lemonade-stall dataset (independent copy)
# ---------------------------------------------------------------------------
STOCK = 70
RAW_DAYS = [
    ("d01", 14.0, 14), ("d02", 14.8, 11), ("d03", 15.5, 22), ("d04", 16.2, 18),
    ("d05", 16.9, 27), ("d06", 17.4, 23), ("d07", 18.0, 31), ("d08", 18.6, 26),
    ("d09", 19.3, 38), ("d10", 19.8, 32), ("d11", 20.5, 42), ("d12", 21.1, 36),
    ("d13", 21.7, 48), ("d14", 22.3, 44), ("d15", 22.8, 52), ("d16", 23.4, 46),
    ("d17", 23.9, 57), ("d18", 24.4, 54), ("d19", 24.9, 63), ("d20", 25.4, 72),
    ("d21", 25.8, 58), ("d22", 26.2, 66), ("d23", 26.6, 75), ("d24", 27.0, 64),
    ("d25", 27.4, 74), ("d26", 27.9, 79), ("d27", 28.3, 68), ("d28", 28.8, 83),
    ("d29", 29.2, 77), ("d30", 29.8, 86), ("d31", 30.4, 81), ("d32", 31.0, 92),
    ("d33", 31.6, 87), ("d34", 32.2, 98), ("d35", 32.7, 91), ("d36", 33.3, 103),
    ("d37", 33.9, 96), ("d38", 34.5, 108), ("d39", 35.1, 104), ("d40", 35.8, 114),
]
WEEKEND_IDS = {
    "d03", "d08", "d14", "d19",
    "d23", "d25", "d26", "d28", "d29", "d30", "d31", "d32",
    "d33", "d34", "d35", "d36", "d37", "d38", "d39",
}
CLOUD_COVER = {
    "d01": 86, "d02": 68, "d03": 52, "d04": 90, "d05": 74,
    "d06": 44, "d07": 78, "d08": 60, "d09": 36, "d10": 82,
    "d11": 66, "d12": 48, "d13": 88, "d14": 58, "d15": 72,
    "d16": 34, "d17": 62, "d18": 80, "d19": 50,
    "d20": 60, "d21": 70, "d22": 66, "d23": 38, "d24": 62,
    "d25": 32, "d26": 26, "d27": 28, "d28": 20, "d29": 42,
    "d30": 14, "d31": 54, "d32": 24, "d33": 36, "d34": 12,
    "d35": 48, "d36": 18, "d37": 40, "d38": 10, "d39": 30,
    "d40": 22,
}
T_MIN, T_MAX, T_SPAN = 12.0, 38.0, 26.0
RULE_TEMP_MIN, RULE_CLOUD_MAX = 29.5, 30

DAYS = []
for idx, (did, temp, cups) in enumerate(RAW_DAYS):
    cloud = CLOUD_COVER[did]
    sold_out = 1 if cups >= STOCK else 0
    hot_clear = temp >= RULE_TEMP_MIN and cloud <= RULE_CLOUD_MAX
    DAYS.append({
        "idx": idx,
        "id": did,
        "temp": temp,
        "cups": cups,
        "soldOut": sold_out,
        "weekend": 1 if did in WEEKEND_IDS else 0,
        "cloud": cloud,
        "tx": (temp - T_MIN) / T_SPAN,
        "cy": cloud / 100.0,
        "nnLabel": 1 if (sold_out == 1 and not hot_clear) else 0,
    })

DIARY = [
    "hot day sell cold cups",
    "cool day close early",
    "rain day close early",
    "sun day buy more lemons",
    "hot sun add cold ice",
    "cool sun sell more cups",
    "hot rain add more ice",
    "cool rain close early",
]


def _u32(x: int) -> int:
    return x & 0xFFFFFFFF


def mulberry32(seed: int):
    a = _u32(seed)

    def rng() -> float:
        nonlocal a
        a = _u32(a + 0x6D2B79F5)
        t = _u32((a ^ (a >> 15)) * (1 | a))
        t = _u32(_u32(t + _u32((t ^ (t >> 7)) * (61 | t))) ^ t)
        return _u32(t ^ (t >> 14)) / 4294967296.0

    return rng


def sigmoid(z: float) -> float:
    if z >= 0:
        ez = math.exp(-z)
        return 1.0 / (1.0 + ez)
    en = math.exp(z)
    return en / (1.0 + en)


def recompute_all_expected() -> dict:
    xs = [d["temp"] for d in DAYS]
    ys = [float(d["cups"]) for d in DAYS]
    yb = [d["soldOut"] for d in DAYS]
    n = len(DAYS)

    # 1. Linear regression (OLS)
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    slope = sxy / sxx
    intercept = my - slope * mx
    sse_start = sum((y - 40.0) ** 2 for y in ys)
    sse_min = sum((y - (slope * x + intercept)) ** 2 for x, y in zip(xs, ys))
    probe_cups = slope * 29.0 + intercept

    # 2. Logistic regression (Newton-Raphson)
    sx = math.sqrt(sum((x - mx) ** 2 for x in xs) / n) or 1.0
    zs = [(x - mx) / sx for x in xs]
    wz = bz = 0.0
    for _ in range(60):
        gw = gb = hww = hbb = hwb = 0.0
        for z, y in zip(zs, yb):
            p = sigmoid(wz * z + bz)
            diff = p - y
            wt = max(p * (1.0 - p), 1e-12)
            gw += diff * z
            gb += diff
            hww += wt * z * z
            hbb += wt
            hwb += wt * z
        det = hww * hbb - hwb * hwb
        if abs(det) < 1e-18:
            break
        dw = (hbb * gw - hwb * gb) / det
        db = (-hwb * gw + hww * gb) / det
        wz -= dw
        bz -= db
        if max(abs(dw), abs(db)) < 1e-12:
            break
    log_w = wz / sx
    log_b = bz - (wz * mx) / sx
    log_cut = -log_b / log_w
    log_prob = sigmoid(log_w * 29.5 + log_b)

    # 3. Decision tree (exact Gini)
    def gstats(rows):
        rn = len(rows)
        yes = sum(r["soldOut"] for r in rows)
        no = rn - yes
        if rn == 0:
            return {"n": 0, "yes": 0, "no": 0, "gini": 0.0, "pred": 0, "mistakes": 0}
        py = yes / rn
        pn = no / rn
        gini = 1.0 - py * py - pn * pn
        pred = 1 if yes > no else 0
        mistakes = no if pred == 1 else yes
        return {"n": rn, "yes": yes, "no": no, "gini": gini, "pred": pred, "mistakes": mistakes}

    def eval_temp(rows, cut):
        left = [r for r in rows if r["temp"] <= cut]
        right = [r for r in rows if r["temp"] > cut]
        sl, sr = gstats(left), gstats(right)
        rn = len(rows) or 1
        return {
            "feature": "temp",
            "threshold": cut,
            "left": left,
            "right": right,
            "leftStats": sl,
            "rightStats": sr,
            "weightedGini": (sl["n"] / rn) * sl["gini"] + (sr["n"] / rn) * sr["gini"],
            "mistakes": sl["mistakes"] + sr["mistakes"],
        }

    def best_temp(rows):
        uniq = sorted({r["temp"] for r in rows})
        best = None
        for i in range(len(uniq) - 1):
            c = eval_temp(rows, (uniq[i] + uniq[i + 1]) / 2.0)
            if best is None or c["weightedGini"] < best["weightedGini"] - 1e-12:
                best = c
        return best

    def eval_wknd(rows):
        left = [r for r in rows if r["weekend"] == 1]
        right = [r for r in rows if r["weekend"] == 0]
        sl, sr = gstats(left), gstats(right)
        rn = len(rows) or 1
        return {
            "feature": "weekend",
            "threshold": 0.5,
            "left": left,
            "right": right,
            "leftStats": sl,
            "rightStats": sr,
            "weightedGini": (sl["n"] / rn) * sl["gini"] + (sr["n"] / rn) * sr["gini"],
            "mistakes": sl["mistakes"] + sr["mistakes"],
        }

    def best_split(rows):
        bt = best_temp(rows)
        bw = eval_wknd(rows)
        if bw["leftStats"]["n"] == 0 or bw["rightStats"]["n"] == 0:
            return bt
        if bt is None:
            return bw
        return bw if bw["weightedGini"] < bt["weightedGini"] - 1e-12 else bt

    s1 = best_split(DAYS)
    s2 = best_split(s1["right"])
    tree_gini = (
        (s1["leftStats"]["n"] / n) * s1["leftStats"]["gini"]
        + (s2["leftStats"]["n"] / n) * s2["leftStats"]["gini"]
        + (s2["rightStats"]["n"] / n) * s2["rightStats"]["gini"]
    )
    tree_mistakes = s1["leftStats"]["mistakes"] + s2["mistakes"]

    # 4. Random Forest (seed 202604, 7 trees)
    sway_s1 = best_split([d for d in DAYS if d["id"] not in ("d21", "d22")])

    def grow(rows):
        rn = len(rows) or 1
        rs = gstats(rows)
        sp = best_split(rows) if rs["gini"] > 1e-12 else None
        if sp is None or sp["weightedGini"] >= rs["gini"] - 1e-12:
            return {"leaf": True, "stats": rs}
        left_n = {"leaf": True, "stats": sp["leftStats"]}
        right_n = {"leaf": True, "stats": sp["rightStats"]}
        lc = best_split(sp["left"]) if sp["leftStats"]["n"] >= 2 and sp["leftStats"]["gini"] > 1e-12 else None
        rc = best_split(sp["right"]) if sp["rightStats"]["n"] >= 2 and sp["rightStats"]["gini"] > 1e-12 else None
        lg = (sp["leftStats"]["n"] / rn) * (sp["leftStats"]["gini"] - lc["weightedGini"]) if lc and lc["weightedGini"] < sp["leftStats"]["gini"] - 1e-12 else 0.0
        rg = (sp["rightStats"]["n"] / rn) * (sp["rightStats"]["gini"] - rc["weightedGini"]) if rc and rc["weightedGini"] < sp["rightStats"]["gini"] - 1e-12 else 0.0
        if lg > 1e-12 or rg > 1e-12:
            side = "right" if rg > lg + 1e-12 else "left"
            cand = rc if side == "right" else lc
            child = {
                "leaf": False,
                "split": (cand["feature"], cand["threshold"]),
                "left": {"leaf": True, "stats": cand["leftStats"]},
                "right": {"leaf": True, "stats": cand["rightStats"]},
            }
            if side == "right":
                right_n = child
            else:
                left_n = child
        return {"leaf": False, "split": (sp["feature"], sp["threshold"]), "left": left_n, "right": right_n}

    def pred_tree(node, temp, wknd):
        cur = node
        while not cur["leaf"]:
            feat, thr = cur["split"]
            go_l = (temp <= thr) if feat == "temp" else bool(wknd)
            cur = cur["left"] if go_l else cur["right"]
        return cur["stats"]["pred"]

    rng = mulberry32(202604)
    forest = []
    for _ in range(7):
        srows = [DAYS[int(rng() * 40)] for _ in range(40)]
        forest.append(grow(srows))

    rf_cands = [(25.8, 1), (27.5, 0), (26.8, 0), (26.0, 1), (25.5, 1), (28.0, 0), (27.0, 0)]
    rf_probe = (25.8, 1)
    for t_c, w_c in rf_cands:
        y_c = sum(pred_tree(tr, t_c, w_c) for tr in forest)
        if 1 <= y_c <= 6:
            rf_probe = (t_c, w_c)
            break
    rf_yes = sum(pred_tree(tr, rf_probe[0], rf_probe[1]) for tr in forest)

    # 5. Gradient boosting (LR=0.5, 30 rounds)
    base = sum(ys) / n
    preds = [base] * n
    res = [y - base for y in ys]
    sse_rounds = [sum(r * r for r in res)]
    uniq_t = sorted({d["temp"] for d in DAYS})
    mids = [(uniq_t[i] + uniq_t[i + 1]) / 2.0 for i in range(len(uniq_t) - 1)]
    for _ in range(30):
        best_s = None
        for mid in mids:
            sl = sum(r for d, r in zip(DAYS, res) if d["temp"] <= mid)
            nl = sum(1 for d in DAYS if d["temp"] <= mid)
            sr = sum(r for d, r in zip(DAYS, res) if d["temp"] > mid)
            nr = n - nl
            if not nl or not nr:
                continue
            ml, mr = sl / nl, sr / nr
            sse = sum((r - (ml if d["temp"] <= mid else mr)) ** 2 for d, r in zip(DAYS, res))
            if best_s is None or sse < best_s[3] - 1e-12:
                best_s = (mid, ml, mr, sse)
        mid, ml, mr, _ = best_s
        preds = [p + 0.5 * (ml if d["temp"] <= mid else mr) for d, p in zip(DAYS, preds)]
        res = [y - p for y, p in zip(ys, preds)]
        sse_rounds.append(sum(r * r for r in res))

    # 6. Nearest Neighbours (K=5 at 26.5°C, 45%)
    stx, scy = (26.5 - T_MIN) / T_SPAN, 0.45
    dists = sorted(
        ((d["tx"] - stx) ** 2 + (d["cy"] - scy) ** 2, d["id"], d["soldOut"]) for d in DAYS
    )
    nb5 = dists[:5]
    knn_yes = sum(x[2] for x in nb5)

    # 7. K-Means (K=3, Start A)
    ctrs = [(0.14, 0.88), (0.52, 0.86), (0.86, 0.18)]
    prev_a = None
    km_sse = []
    for _ in range(20):
        asn = []
        chg = 0
        for i, d in enumerate(DAYS):
            bg, bd2 = 0, float("inf")
            for g, (cx, cy) in enumerate(ctrs):
                d2 = (d["tx"] - cx) ** 2 + (d["cy"] - cy) ** 2
                if d2 < bd2 - 1e-15:
                    bd2 = d2
                    bg = g
            asn.append(bg)
            if prev_a is None or prev_a[i] != bg:
                chg += 1
        sse_a = sum((DAYS[i]["tx"] - ctrs[asn[i]][0]) ** 2 + (DAYS[i]["cy"] - ctrs[asn[i]][1]) ** 2 for i in range(n))
        km_sse.append(sse_a)
        nctrs = []
        for g in range(3):
            grp = [DAYS[i] for i in range(n) if asn[i] == g]
            nctrs.append((sum(x["tx"] for x in grp) / len(grp), sum(x["cy"] for x in grp) / len(grp)) if grp else ctrs[g])
        sse_u = sum((DAYS[i]["tx"] - nctrs[asn[i]][0]) ** 2 + (DAYS[i]["cy"] - nctrs[asn[i]][1]) ** 2 for i in range(n))
        if chg > 0:
            km_sse.append(sse_u)
        ctrs = nctrs
        prev_a = asn
        if chg == 0:
            break

    # 8. Neural Network (2->3->1 full-batch GD, 2800 steps)
    hp = [[4.0, -0.8, -1.7], [-0.8, 3.2, -0.5], [-3.0, 1.0, 1.75]]
    ov = [1.4, 0.9, 0.9]
    ob = -2.6

    def nn_fwd(tx, cy):
        hs = [sigmoid(w1 * tx + w2 * cy + b) for w1, w2, b in hp]
        z = sum(v * h for v, h in zip(ov, hs)) + ob
        return hs, sigmoid(z)

    for _ in range(2800):
        gh = [[0.0, 0.0, 0.0] for _ in range(3)]
        gv = [0.0, 0.0, 0.0]
        gbo = 0.0
        for d in DAYS:
            hs, p = nn_fwd(d["tx"], d["cy"])
            dzo = (p - d["nnLabel"]) / n
            gbo += dzo
            for j in range(3):
                gv[j] += dzo * hs[j]
                dzh = dzo * ov[j] * hs[j] * (1.0 - hs[j])
                gh[j][0] += dzh * d["tx"]
                gh[j][1] += dzh * d["cy"]
                gh[j][2] += dzh
        for j in range(3):
            hp[j][0] -= 1.2 * gh[j][0]
            hp[j][1] -= 1.2 * gh[j][1]
            hp[j][2] -= 1.2 * gh[j][2]
            ov[j] -= 1.2 * gv[j]
        ob -= 1.2 * gbo

    nn_probe = nn_fwd((26.5 - T_MIN) / T_SPAN, 0.45)[1]
    nn_hot = nn_fwd((31.0 - T_MIN) / T_SPAN, 0.20)[1]

    # 9. Next-Word Prediction (15-word diary, seed 42, 800 steps)
    tok_lines = [line.lower().split() for line in DIARY]
    vocab = sorted({w for ln in tok_lines for w in ln})
    V = len(vocab)
    w2i = {w: i for i, w in enumerate(vocab)}
    trigrams = [(w2i[ln[i - 2]], w2i[ln[i - 1]], w2i[ln[i]]) for ln in tok_lines for i in range(2, len(ln))]
    nrng = mulberry32(42)
    W1 = [[(nrng() * 2.0 - 1.0) * 0.08 for _ in range(V)] for _ in range(V)]
    W2 = [[(nrng() * 2.0 - 1.0) * 0.08 for _ in range(V)] for _ in range(V)]
    nb = [(nrng() * 2.0 - 1.0) * 0.04 for _ in range(V)]

    def nw_sm(p2, p1):
        sc = [W1[p2][j] + W2[p1][j] + nb[j] for j in range(V)]
        ms = max(sc)
        ex = [math.exp(x - ms) for x in sc]
        sm = sum(ex)
        return [x / sm for x in ex]

    tn = len(trigrams)
    for _ in range(800):
        g1 = [[0.0] * V for _ in range(V)]
        g2 = [[0.0] * V for _ in range(V)]
        gb = [0.0] * V
        for p2, p1, y in trigrams:
            pr = nw_sm(p2, p1)
            for j in range(V):
                df = (pr[j] - (1.0 if j == y else 0.0)) / tn
                g1[p2][j] += df
                g2[p1][j] += df
                gb[j] += df
        for r in range(V):
            for c in range(V):
                W1[r][c] -= 1.2 * g1[r][c]
                W2[r][c] -= 1.2 * g2[r][c]
        for j in range(V):
            nb[j] -= 1.2 * gb[j]

    nw_probs = nw_sm(w2i["hot"], w2i["day"])
    nw_top = vocab[max(range(V), key=lambda i: nw_probs[i])]

    return {
        "linear": (slope, intercept, sse_start, sse_min, probe_cups),
        "logistic": (log_w, log_b, log_cut, log_prob),
        "tree": (s1["threshold"], s1["mistakes"], s2["feature"], tree_gini, tree_mistakes),
        "forest": (rf_probe[0], rf_probe[1], rf_yes, 7 - rf_yes, sway_s1["threshold"]),
        "boosting": sse_rounds,
        "knn": (knn_yes, 5 - knn_yes, nb5[1][1], math.sqrt(nb5[1][0]), math.sqrt(nb5[4][0])),
        "kmeans": km_sse,
        "neural": (nn_probe, nn_hot),
        "nextword": (V, nw_top, nw_probs, sum(nw_probs), nw_sm, vocab, w2i),
    }


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return


def start_server(root: Path):
    handler = functools.partial(QuietHandler, directory=str(root))
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


CHECK_HUD_JS = """
(isPhone) => {
  const issues = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (document.documentElement.scrollWidth > vw + 1) {
    issues.push(`horizontal scroll: ${document.documentElement.scrollWidth} > ${vw}`);
  }
  if (document.documentElement.scrollHeight > vh + 1) {
    issues.push(`vertical scroll: ${document.documentElement.scrollHeight} > ${vh}`);
  }
  const topEl = document.getElementById('hud-top');
  const botEl = document.getElementById('hud-bottom');
  let topBot = 0, botTop = vh;
  if (topEl && botEl) {
    const tr = topEl.getBoundingClientRect();
    const br = botEl.getBoundingClientRect();
    topBot = tr.bottom;
    botTop = br.top;
    if (tr.bottom >= br.top - 120) {
      issues.push(`HUD leaves too little 3D stage height: top.bottom=${tr.bottom.toFixed(0)} bot.top=${br.top.toFixed(0)}`);
    }
  }
  const st = window.mlTest.state();
  const labels = st.labels || [];
  const ticks = st.ticks || [];
  const orbs = st.orbs || [];
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i];
    if (a.x < -1 || a.y < topBot - 1 || a.x + a.w > vw + 1 || a.y + a.h > botTop + 1) {
      issues.push(`label clipped or behind HUD: "${a.text}" [${a.x.toFixed(0)},${a.y.toFixed(0)},${(a.x+a.w).toFixed(0)},${(a.y+a.h).toFixed(0)}] vs stage [${topBot.toFixed(0)},${botTop.toFixed(0)}]`);
    }
    for (let j = i + 1; j < labels.length; j++) {
      const b = labels[j];
      const hit = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      if (hit) {
        issues.push(`label overlap: "${a.text}" vs "${b.text}"`);
      }
    }
    for (let tk = 0; tk < ticks.length; tk++) {
      const b = ticks[tk];
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
        issues.push(`label overlaps axis tick "${b.text}": "${a.text}"`);
      }
    }
    for (let oi = 0; oi < orbs.length; oi++) {
      const o = orbs[oi];
      const nx = Math.max(a.x, Math.min(o.x, a.x + a.w));
      const ny = Math.max(a.y, Math.min(o.y, a.y + a.h));
      const dx = o.x - nx, dy = o.y - ny;
      if (dx * dx + dy * dy < o.r * o.r) {
        issues.push(`label covers orb ${o.id}: "${a.text}"`);
        break;
      }
    }
  }
  const fp = document.getElementById('formula-pill');
  if (fp && fp.scrollWidth > fp.clientWidth + 1) {
    issues.push(`formula-pill truncated: scrollWidth=${fp.scrollWidth} > clientWidth=${fp.clientWidth}`);
  }
  if (isPhone) {
    const navS = document.querySelector('.site-bar .site-nav-scroll');
    const thBtn = document.querySelector('.site-bar .site-theme');
    if (navS && thBtn) {
      if (navS.getBoundingClientRect().right > thBtn.getBoundingClientRect().left + 1) {
        issues.push(`site-bar nav overlaps theme button at phone width`);
      }
    }
  }
  for (let oi = 0; oi < orbs.length; oi++) {
    const o = orbs[oi];
    if (o.x - o.r < -2 || o.x + o.r > vw + 2 || o.y - o.r < -2 || o.y + o.r > vh + 2) {
      issues.push(`orb ${o.id} clipped outside viewport: (${o.x.toFixed(0)},${o.y.toFixed(0)},r=${o.r.toFixed(1)})`);
      break;
    }
  }
  const sb = st.sceneBounds;
  if (!sb || !(sb.maxPct >= 0.60)) {
    issues.push(`scene too small: maxPct=${sb ? sb.maxPct : 'missing'} < 0.60 (pctW=${sb ? sb.pctW : '?'}, pctH=${sb ? sb.pctH : '?'})`);
  }
  if (isPhone) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const el = node.parentElement;
      if (!el || el.closest('script, style, .sr-only')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 12.95) {
        issues.push(`phone font < 13px: "${node.nodeValue.trim().slice(0,24)}" fs=${fs.toFixed(1)}px`);
      }
    }
  }
  // Check canvas is non-blank by sampling pixels across the middle band
  const cv = document.getElementById('stage');
  const g = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  const img = g.getImageData(0, Math.floor(h * 0.3), w, Math.floor(h * 0.4)).data;
  const r0 = img[0], g0 = img[1], b0 = img[2];
  let diffCount = 0;
  const step = Math.max(4, Math.floor(img.length / 4000)) * 4;
  for (let p = 0; p < img.length; p += step) {
    if (Math.abs(img[p] - r0) + Math.abs(img[p+1] - g0) + Math.abs(img[p+2] - b0) > 18) {
      diffCount++;
    }
  }
  if (diffCount < 8) {
    issues.push(`canvas appears blank (diffCount=${diffCount})`);
  }
  return issues;
}
"""


def run_checks() -> int:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("FAIL: playwright is not installed.")
        return 1

    expected = recompute_all_expected()
    httpd, port = start_server(ROOT)
    url = f"http://127.0.0.1:{port}/{PAGE_REL}"
    errors: list[str] = []

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for vw, vh, reduced in [
                (1280, 720, False),
                (1920, 1080, False),
                (390, 844, False),
                (1280, 720, True),
            ]:
                tag = f"{vw}x{vh}{'/reduced' if reduced else ''}"
                context = browser.new_context(
                    viewport={"width": vw, "height": vh},
                    color_scheme="dark",
                    reduced_motion="reduce" if reduced else "no-preference",
                    device_scale_factor=1,
                )
                page = context.new_page()

                def on_route(route):
                    rurl = route.request.url
                    if rurl.startswith(f"http://127.0.0.1:{port}/") or rurl.startswith("data:") or rurl.startswith("about:"):
                        route.continue_()
                    else:
                        errors.append(f"[{tag}] external request blocked: {rurl}")
                        route.abort()

                page.route("**/*", on_route)
                page.on("pageerror", lambda e, t=tag: errors.append(f"[{t}] pageerror: {e}"))
                page.on("console", lambda m, t=tag: errors.append(f"[{t}] console.error: {m.text}") if m.type == "error" else None)

                page.goto(url, wait_until="load", timeout=30000)
                page.wait_for_function("() => Boolean(window.mlTest && window.mlTest.seek && window.mlTest.state)")

                meta = page.evaluate("() => ({ duration: window.mlTest.duration, chapters: window.mlTest.chapters })")
                chs = meta["chapters"]
                if len(chs) != 9:
                    errors.append(f"[{tag}] expected 9 chapters, got {len(chs)}")
                else:
                    for i, (exp_id, exp_name) in enumerate(EXPECTED_CHAPTERS):
                        c = chs[i]
                        if c["id"] != exp_id or c["name"] != exp_name:
                            errors.append(f"[{tag}] chapter {i} mismatch: got {c}, expected ({exp_id}, {exp_name})")
                        if i == 0 and abs(c["t0"]) > 1e-6:
                            errors.append(f"[{tag}] chapter 0 must start at 0, got {c['t0']}")
                        if i > 0 and abs(c["t0"] - chs[i - 1]["t1"]) > 1e-6:
                            errors.append(f"[{tag}] gap between chapter {i-1} and {i}")
                    if abs(chs[-1]["t1"] - meta["duration"]) > 1e-6:
                        errors.append(f"[{tag}] last chapter t1 != duration")

                # Check each chapter's settled frame: HUD text, labels, blank check
                is_phone = vw < 760
                for c in chs:
                    t_mid = c["t0"] + (c["t1"] - c["t0"]) * 0.85
                    page.evaluate("(t) => window.mlTest.seek(t)", t_mid)
                    issues = page.evaluate(CHECK_HUD_JS, is_phone)
                    for iss in issues:
                        errors.append(f"[{tag} @ {c['id']}] {iss}")
                    hud_check = page.evaluate(
                        """() => ({
                          title: (document.getElementById('algo-title').textContent || '').trim(),
                          formula: (document.getElementById('formula-pill').textContent || '').trim(),
                          useWhen: (document.getElementById('use-when').textContent || '').trim(),
                          orbs: window.mlTest.state().orbs.length
                        })"""
                    )
                    if hud_check["title"] != c["name"]:
                        errors.append(f"[{tag} @ {c['id']}] title mismatch: {hud_check['title']!r}")
                    if not hud_check["formula"]:
                        errors.append(f"[{tag} @ {c['id']}] missing formula")
                    if not hud_check["useWhen"].lower().startswith("use it when"):
                        errors.append(f"[{tag} @ {c['id']}] missing 'Use it when' line: {hud_check['useWhen']!r}")
                    if hud_check["orbs"] != 40:
                        errors.append(f"[{tag} @ {c['id']}] expected 40 orbs, got {hud_check['orbs']}")

                if not reduced:
                    # Full 1/30 s orb continuity sweep + render timing!
                    max_step_allowed = max(24.0, vw * 0.035)
                    sweep = page.evaluate(
                        """() => {
                          const dur = window.mlTest.duration;
                          const dt = 1 / 30;
                          let prev = null;
                          let maxMove = 0, worstT = 0, worstId = '';
                          let badOrbCount = 0;
                          let minCoverage = 1.0, minCovT = 0, minCovCh = '';
                          const tStart = performance.now();
                          let frames = 0;
                          for (let k = 0; k <= Math.round(dur * 30); k++) {
                            const t = Math.min(dur, k * dt);
                            const st = window.mlTest.seek(t);
                            frames++;
                            if (!st.orbs || st.orbs.length !== 40) badOrbCount++;
                            if (!st.sceneBounds || st.sceneBounds.maxPct < minCoverage) {
                              minCoverage = st.sceneBounds ? st.sceneBounds.maxPct : 0;
                              minCovT = t;
                              minCovCh = st.chapter || '';
                            }
                            if (prev) {
                              for (let i = 0; i < 40; i++) {
                                const dx = st.orbs[i].x - prev[i].x;
                                const dy = st.orbs[i].y - prev[i].y;
                                const d = Math.hypot(dx, dy);
                                if (d > maxMove) { maxMove = d; worstT = t; worstId = st.orbs[i].id; }
                              }
                            }
                            prev = st.orbs;
                          }
                          const elapsed = performance.now() - tStart;
                          return { maxMove, worstT, worstId, badOrbCount, minCoverage, minCovT, minCovCh, frames, avgMs: elapsed / frames };
                        }"""
                    )
                    print(f"[{tag}] sweep {sweep['frames']} frames: avg={sweep['avgMs']:.2f}ms maxOrbStep={sweep['maxMove']:.2f}px ({sweep['worstId']} @ t={sweep['worstT']:.2f}s) minCoverage={sweep['minCoverage']*100:.1f}% ({sweep['minCovCh']} @ t={sweep['minCovT']:.2f}s)")
                    if sweep["badOrbCount"] > 0:
                        errors.append(f"[{tag}] {sweep['badOrbCount']} frames did not have 40 orbs")
                    if sweep["minCoverage"] < 0.60:
                        errors.append(
                            f"[{tag}] min scene coverage {sweep['minCoverage']*100:.1f}% < 60% ({sweep['minCovCh']} @ t={sweep['minCovT']:.2f}s)"
                        )
                    if sweep["maxMove"] > max_step_allowed:
                        errors.append(
                            f"[{tag}] orb jump {sweep['maxMove']:.1f}px > {max_step_allowed:.1f}px ({sweep['worstId']} @ t={sweep['worstT']:.2f}s)"
                        )
                    if (vw == 1280 or vw == 1920) and sweep["avgMs"] > 30.0:
                        errors.append(f"[{tag}] avg seek render time {sweep['avgMs']:.2f}ms > 30ms")

                # Independent math, no-spoiler pills, caption pacing & forest coverage on 1280x720 non-reduced
                if vw == 1280 and vh == 720 and not reduced:
                    # Forbidden per-page theme toggle check
                    theme_check = page.evaluate("""() => ({
                      hasOwnBtn: Boolean(document.getElementById('btn-theme')),
                      hasSiteBtn: Boolean(document.querySelector('.site-bar .site-theme'))
                    })""")
                    if theme_check["hasOwnBtn"]:
                        errors.append("forbidden per-page #btn-theme button found")
                    if not theme_check["hasSiteBtn"]:
                        errors.append("shared .site-bar .site-theme button missing")

                    # Dark theme canvas corner luminance check
                    dark_lum = page.evaluate("""() => {
                      window.mlTest.seek(10.0);
                      const g = document.getElementById('stage').getContext('2d');
                      const d = g.getImageData(12, 60, 1, 1).data;
                      return (d[0] + d[1] + d[2]) / 3;
                    }""")
                    if dark_lum >= 90:
                        errors.append(f"dark theme canvas not dark: lum={dark_lum:.1f}")

                    # No-spoiler pill checks + pill matches drawn state
                    def pill_at(ch_id, lt):
                        t0 = next(c["t0"] for c in chs if c["id"] == ch_id)
                        page.evaluate("(t) => window.mlTest.seek(t)", t0 + lt)
                        return page.evaluate("() => ({ pill: document.getElementById('nums-pill').textContent || '', st: window.mlTest.state() })")

                    lg8 = pill_at("logistic", 8.0)
                    if "50% cut" in lg8["pill"] or "94%" in lg8["pill"]:
                        errors.append(f"logistic spoiler pill at lt=8.0: {lg8['pill']!r}")
                    if "0.26" in lg8["pill"]:
                        errors.append(f"logistic wrong 4x slope in pill at lt=8.0: {lg8['pill']!r}")
                    dt2 = pill_at("tree", 2.5)
                    if "cut 2" in dt2["pill"] or "weekend" in dt2["pill"].lower():
                        errors.append(f"decision tree spoiler pill at lt=2.5: {dt2['pill']!r}")
                    rf2 = pill_at("forest", 2.0)
                    if "1 yes" in rf2["pill"].lower() or "6 no" in rf2["pill"].lower():
                        errors.append(f"forest spoiler pill at lt=2.0: {rf2['pill']!r}")
                    rf10 = pill_at("forest", 10.0)
                    if "winner" in rf10["pill"].lower():
                        errors.append(f"forest spoiler winner at lt=10.0: {rf10['pill']!r}")
                    kn2 = pill_at("knn", 2.0)
                    if "k=1" in kn2["pill"].lower() or "r=" in kn2["pill"].lower():
                        errors.append(f"knn spoiler pill at lt=2.0: {kn2['pill']!r}")
                    nn20 = pill_at("neural", 20.0)
                    if "mid-band" not in nn20["pill"].lower() or "hot+clear" not in nn20["pill"].lower():
                        errors.append(f"neural pill missing explicit probe labels: {nn20['pill']!r}")

                    # Explicit Forest coverage >= 60% across chapter
                    for flt in (1.0, 4.0, 8.0, 14.0, 21.0):
                        fst = pill_at("forest", flt)["st"]
                        if fst["sceneBounds"]["maxPct"] < 0.60:
                            errors.append(f"forest coverage < 60% at lt={flt}: {fst['sceneBounds']}")

                    # Audit2 P1/P2 checks:
                    # 1. Decision Tree no spoiler caption / legend count while sweeping
                    dt7 = pill_at("tree", 7.0)
                    dt7_leg = page.evaluate("() => document.getElementById('legend-row').textContent || ''")
                    if "26.4" in (dt7["st"]["caption"] or ""):
                        errors.append(f"tree spoiler caption at lt=7.0: {dt7['st']['caption']!r}")
                    if "2/40" in dt7_leg:
                        errors.append(f"tree spoiler legend (2/40) while sweeping at lt=7.0: {dt7_leg!r}")

                    # 2. Logistic 50% cut label does not precede wall (lt=15.0)
                    lg15 = pill_at("logistic", 15.0)["st"]
                    if any("50% cut:" in lb["text"] for lb in lg15["labels"]):
                        errors.append("logistic 50% cut label appears before cut wall")

                    # 3. Random Forest visible T# Yes/No badge count matches live tally at lt=14.5
                    rf14 = pill_at("forest", 14.5)
                    rf_lbls = [lb["text"] for lb in rf14["st"]["labels"]]
                    vis_y = sum(1 for s in rf_lbls if s.startswith("T") and s.endswith(" Yes"))
                    vis_n = sum(1 for s in rf_lbls if s.startswith("T") and s.endswith(" No"))
                    if f"{vis_y} Yes / {vis_n} No" not in rf14["pill"]:
                        errors.append(f"forest badge/tally mismatch at lt=14.5: badges={vis_y}Y/{vis_n}N pill={rf14['pill']!r}")

                    # 4. Boosting has Temp & Cups axis pills
                    gb18 = pill_at("boosting", 18.0)["st"]
                    gb_texts = {lb["text"] for lb in gb18["labels"]}
                    if "Temp (°C)" not in gb_texts or "Cups sold" not in gb_texts:
                        errors.append(f"boosting missing axis pills: {sorted(gb_texts)}")

                    # 5. Next-Word displayed rounded percentage labels sum to 100.0%
                    import re
                    nw21 = pill_at("nextword", 21.5)["st"]
                    pct_vals = []
                    for lb in nw21["labels"]:
                        m = re.search(r"([0-9]+\.[0-9]+)%", lb["text"])
                        if m:
                            pct_vals.append(float(m.group(1)))
                    if not pct_vals or abs(sum(pct_vals) - 100.0) > 0.15:
                        errors.append(f"nextword displayed pct labels do not sum to 100.0%: {pct_vals} (sum={sum(pct_vals):.2f})")

                    # 6. Title entrance sweep stays inside header zone at lt=0.6s
                    page.evaluate("(t) => window.mlTest.seek(t)", 24.6)
                    title_ok = page.evaluate("""() => {
                      const t = document.getElementById('algo-title').getBoundingClientRect();
                      const h = document.getElementById('hud-top').getBoundingClientRect();
                      return { tBot: t.bottom, hBot: h.bottom };
                    }""")
                    if title_ok["tBot"] > title_ok["hBot"] + 16:
                        errors.append(f"sweeping title enters stage at lt=0.6s: title.bottom={title_ok['tBot']:.1f} hudTop.bottom={title_ok['hBot']:.1f}")

                # Phone Random Forest growing trees must stay inside horizontal viewport
                if vw == 390 and not reduced:
                    ft0 = next(c["t0"] for c in chs if c["id"] == "forest")
                    for flt in (6.5, 7.0, 8.0, 9.0):
                        page.evaluate("(t) => window.mlTest.seek(t)", ft0 + flt)
                        fsb = page.evaluate("() => window.mlTest.state().sceneBounds")
                        if fsb["minX"] < 6 or fsb["maxX"] > vw - 6:
                            errors.append(f"[390x844 forest @ lt={flt}] growing tree clipped: [{fsb['minX']}, {fsb['maxX']}]")

                    # Caption pacing check: <= 2.55 w/s and final caption held >= 3.0s
                    cap_issues = page.evaluate("""() => {
                      const out = [];
                      const chs = window.mlTest.chapters;
                      for (const c of chs) {
                        const segs = [];
                        for (let t = c.t0; t < c.t1 - 0.01; t += 0.25) {
                          const st = window.mlTest.seek(t);
                          const txt = (st.caption || '').trim();
                          if (!segs.length || segs[segs.length - 1].txt !== txt) {
                            segs.push({ txt, t0: t, t1: t + 0.25 });
                          } else {
                            segs[segs.length - 1].t1 = t + 0.25;
                          }
                        }
                        for (const s of segs) {
                          const dur = s.t1 - s.t0;
                          const words = s.txt.split(/\\s+/).filter(Boolean).length;
                          const wps = words / Math.max(0.25, dur);
                          if (wps > 2.55) {
                            out.push(`${c.id} caption too fast (${wps.toFixed(2)} w/s, ${words}w/${dur.toFixed(2)}s): "${s.txt}"`);
                          }
                        }
                        const last = segs[segs.length - 1];
                        if (!last || (last.t1 - last.t0) < 3.0) {
                          out.push(`${c.id} final caption held < 3.0s (${last ? (last.t1 - last.t0).toFixed(2) : 0}s)`);
                        }
                      }
                      return out;
                    }""")
                    for ci in cap_issues:
                        errors.append(ci)

                    # Check Next-Word reports active context dynamically across all 3 pairs
                    e_nw = expected["nextword"]
                    nw_sm_fn, nw_vocab, nw_w2i = e_nw[4], e_nw[5], e_nw[6]
                    for nw_lt, exp_ctx in ((13.0, ["hot", "day"]), (17.5, ["day", "sell"]), (21.5, ["sell", "cold"])):
                        nw_st = pill_at("nextword", nw_lt)["st"]["numbers"]["nextword"]
                        if nw_st["context"] != exp_ctx:
                            errors.append(f"nextword context mismatch at lt={nw_lt}: got {nw_st['context']} expected {exp_ctx}")
                        ep = nw_sm_fn(nw_w2i[exp_ctx[0]], nw_w2i[exp_ctx[1]])
                        etop = nw_vocab[max(range(len(ep)), key=lambda i: ep[i])]
                        if nw_st["topWord"] != etop or abs(nw_st["probSum"] - 1.0) > 1e-6:
                            errors.append(f"nextword mismatch for {exp_ctx}: {nw_st['topWord']} vs {etop} (sum={nw_st['probSum']})")

                    page.evaluate("(t) => window.mlTest.seek(t)", 20.0)
                    nums = page.evaluate("() => window.mlTest.state().numbers")
                    e_lin = expected["linear"]
                    if abs(nums["linear"]["slope"] - e_lin[0]) > 1e-4 or abs(nums["linear"]["intercept"] - e_lin[1]) > 1e-3:
                        errors.append(f"linear OLS mismatch: {nums['linear']} vs {e_lin}")
                    e_log = expected["logistic"]
                    if abs(nums["logistic"]["probeProb"] - e_log[3]) > 1e-4 or abs(nums["logistic"]["cutTemp"] - e_log[2]) > 1e-3:
                        errors.append(f"logistic mismatch: {nums['logistic']} vs {e_log}")
                    e_tree = expected["tree"]
                    if abs(nums["tree"]["split1Temp"] - e_tree[0]) > 1e-4 or nums["tree"]["treeMistakes"] != e_tree[4]:
                        errors.append(f"tree mismatch: {nums['tree']} vs {e_tree}")
                    e_rf = expected["forest"]
                    if nums["forest"]["yesVotes"] != e_rf[2] or nums["forest"]["noVotes"] != e_rf[3]:
                        errors.append(f"forest vote mismatch: {nums['forest']} vs {e_rf}")
                    e_gb = expected["boosting"]
                    gb_sse = nums["boosting"]["sseByRound"]
                    if len(gb_sse) != len(e_gb):
                        errors.append(f"boosting rounds length mismatch: {len(gb_sse)} vs {len(e_gb)}")
                    else:
                        for r in range(1, len(gb_sse)):
                            if not (gb_sse[r] < gb_sse[r - 1]):
                                errors.append(f"boosting SSE did not fall at round {r}: {gb_sse[r]} >= {gb_sse[r-1]}")
                        if abs(gb_sse[-1] - e_gb[-1]) > 1e-2:
                            errors.append(f"boosting final SSE mismatch: {gb_sse[-1]} vs {e_gb[-1]}")
                    e_knn = expected["knn"]
                    if nums["knn"]["yesVotes"] != e_knn[0] or nums["knn"]["nearest2Id"] != e_knn[2]:
                        errors.append(f"knn mismatch: {nums['knn']} vs {e_knn}")
                    km_sse = nums["kmeans"]["sseHistory"]
                    for i in range(1, len(km_sse)):
                        if km_sse[i] > km_sse[i - 1] + 1e-9:
                            errors.append(f"kmeans SSE increased at step {i}: {km_sse[i]} > {km_sse[i-1]}")
                    if abs(km_sse[-1] - expected["kmeans"][-1]) > 1e-5:
                        errors.append(f"kmeans final SSE mismatch: {km_sse[-1]} vs {expected['kmeans'][-1]}")
                    e_nn = expected["neural"]
                    if abs(nums["neural"]["probeProb"] - e_nn[0]) > 1e-3 or abs(nums["neural"]["hotClearProb"] - e_nn[1]) > 1e-3:
                        errors.append(f"neural output mismatch: {nums['neural']} vs {e_nn}")

                context.close()

            # Light theme check (prefers-color-scheme: light AND data-theme="light")
            lctx = browser.new_context(viewport={"width": 1280, "height": 720}, color_scheme="light", device_scale_factor=1)
            lpage = lctx.new_page()
            lpage.route("**/*", lambda r: r.continue_() if r.request.url.startswith(f"http://127.0.0.1:{port}/") or r.request.url.startswith("data:") else r.abort())
            lpage.goto(url, wait_until="load", timeout=30000)
            lpage.wait_for_function("() => Boolean(window.mlTest && window.mlTest.seek && window.LearnTheme)")
            linfo = lpage.evaluate("""() => {
              window.mlTest.seek(10.0);
              const g = document.getElementById('stage').getContext('2d');
              const d = g.getImageData(12, 60, 1, 1).data;
              return { theme: window.LearnTheme.getTheme(), lum: (d[0] + d[1] + d[2]) / 3 };
            }""")
            if linfo["theme"] != "light" or linfo["lum"] < 180:
                errors.append(f"light theme did not activate properly: {linfo}")
            dt_lum = lpage.evaluate("""() => {
              document.documentElement.setAttribute('data-theme', 'dark');
              window.mlTest.seek(10.0);
              const g = document.getElementById('stage').getContext('2d');
              const d = g.getImageData(12, 60, 1, 1).data;
              return (d[0] + d[1] + d[2]) / 3;
            }""")
            if dt_lum >= 90:
                errors.append(f"data-theme='dark' override failed: lum={dt_lum:.1f}")
            lctx.close()
            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    html_text = (ROOT / PAGE_REL).read_text(encoding="utf-8")
    if "fitCamToBox" in html_text:
        errors.append("dead helper fitCamToBox still present in journey.html")

    if errors:
        print(f"FAIL ({len(errors)} issues):")
        for e in errors:
            print("  -", e)
        return 1
    print("PASS: all checks passed!")
    return 0


if __name__ == "__main__":
    sys.exit(run_checks())
