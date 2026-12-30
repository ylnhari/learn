#!/usr/bin/env python3
"""Check explainers/ml-motion/film.html, "Important Classical ML Algorithms".

Headless and muted Chromium through Playwright, on a local port. The page offers
window.mlTest (seek, state, audio, renderAudio, numbers, scenes). What is checked:

  words     film and SCRIPT.md agree on scenes, order, joins, durations and exact words;
            the name; reading speed of the "now" line
  layout    the whole timeline is sampled densely at every size: no text on text, no text on
            any drawn thing, nothing clipped or off screen, 12 px minimum, no page scroll,
            the explanation touches the picture. Read from the drawn elements themselves,
            not from anything the page says about itself
  joins     morphs only inside the tree family, and those really are continuous;
            neighbouring joins differ; 3D only in linear and neural
  trees     root, questions, branches that join boxes, leaves with values, dots inside boxes;
            every small tree is read back from the drawing by its written no and yes, and must
            be the independently grown tree; left is no and right is yes; the key stays
  numbers   every figure against an independent Python calculation, in the words, in the drawn
            text and the live numbers; none typed into the drawing code
  pictures  the gauge always reads the marked point on the curve; path highlights fade; no
            K-means marker hides a day at rest
  sound     nothing before Play, runs on Play, stops on pause, follows seek, button and volume
            work, ?mute=1 and the test hook silence it, loudness and peak from offline rendering
  page      no console errors, no outside requests but fonts, no audio files, reduced motion,
            both themes, render time, still an unlinked preview, earlier pages still present

Usage: python scripts/check_ml_film.py [--quick]     (--quick samples every 1 s, not 0.1 s)
"""

from __future__ import annotations

import functools
import http.server
import math
import re
import socketserver
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "explainers" / "ml-motion"
PAGE_REL = "explainers/ml-motion/film.html"
NAME = "Important Classical ML Algorithms"
SIZES = [(1280, 720), (1920, 1080), (390, 844), (375, 812)]
FAMILY = ["tree", "forest", "boosting"]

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
    W1, W2 = [[] for _ in range(V)], [[] for _ in range(V)]
    for r in range(V):  # same filling order as the chapter: one of each in turn
        for _ in range(V):
            W1[r].append((nrng() * 2.0 - 1.0) * 0.08)
            W2[r].append((nrng() * 2.0 - 1.0) * 0.08)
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


def extra_numbers() -> dict:
    """Figures the film shows that the shared calculation above does not return."""
    rng, unique = mulberry32(202604), []
    for _ in range(7):
        unique.append(len({int(rng() * 40) for _ in range(40)}))
    near = sorted(DAYS, key=lambda d: (d["tx"] - (26.5 - T_MIN) / T_SPAN) ** 2 + (d["cy"] - 0.45) ** 2)
    yes15 = sum(d["soldOut"] for d in near[:15])
    # K-means group sizes per round
    ctrs, sizes = [(0.14, 0.88), (0.52, 0.86), (0.86, 0.18)], []
    for _ in range(3):
        groups = [[], [], []]
        for d in DAYS:
            groups[min(range(3), key=lambda g: (d["tx"] - ctrs[g][0]) ** 2 + (d["cy"] - ctrs[g][1]) ** 2)].append(d)
        sizes.append([len(g) for g in groups])
        ctrs = [(sum(d["tx"] for d in g) / len(g), sum(d["cy"] for d in g) / len(g)) for g in groups]
    # One neuron: best fit by Newton steps on two inputs and a bias
    w = [0.0, 0.0, 0.0]
    for _ in range(80):
        g, h = [0.0] * 3, [[0.0] * 3 for _ in range(3)]
        for d in DAYS:
            x = (d["tx"], d["cy"], 1.0)
            p = sigmoid(sum(a * b for a, b in zip(w, x)))
            for i in range(3):
                g[i] += (p - d["nnLabel"]) * x[i]
                for j in range(3):
                    h[i][j] += p * (1 - p) * x[i] * x[j]
        m = [h[i] + [g[i]] for i in range(3)]
        for i in range(3):
            m[i] = [v / m[i][i] for v in m[i]]
            for k in range(3):
                if k != i:
                    m[k] = [a - m[k][i] * b for a, b in zip(m[k], m[i])]
        w = [a - m[i][3] for i, a in enumerate(w)]
    one = sum((sigmoid(w[0] * d["tx"] + w[1] * d["cy"] + w[2]) >= 0.5) != bool(d["nnLabel"]) for d in DAYS)
    # The first questions of boosting, and the seven forest trees as (question, no side, yes side)
    left, stumps = [d["cups"] - sum(d["cups"] for d in DAYS) / 40 for d in DAYS], []
    for _ in range(30):
        best = None
        for a, b in zip(DAYS, DAYS[1:]):
            cut = (a["temp"] + b["temp"]) / 2
            lo = [r for r, d in zip(left, DAYS) if d["temp"] <= cut]
            hi = [r for r, d in zip(left, DAYS) if d["temp"] > cut]
            ml, mr = sum(lo) / len(lo), sum(hi) / len(hi)
            sse = sum((r - ml) ** 2 for r in lo) + sum((r - mr) ** 2 for r in hi)
            if best is None or sse < best[0] - 1e-12:
                best = (sse, cut, ml, mr)
        stumps.append(best[1:])
        left = [r - 0.5 * (best[2] if d["temp"] <= best[1] else best[3]) for r, d in zip(left, DAYS)]

    def gini(rows):
        p = sum(r["soldOut"] for r in rows) / len(rows)
        return 2 * p * (1 - p)

    def split(rows):
        """Best question: (mixedness, text, no side, yes side). A tie goes to the coolest cut."""
        temps, best = sorted({r["temp"] for r in rows}), None
        options = [(f">{round((a + b) / 2, 2):g}°?", lambda r, c=(a + b) / 2: r["temp"] > c) for a, b in zip(temps, temps[1:])]
        for text, says in options + [("weekend?", lambda r: r["weekend"] == 1)]:
            no, yes = [r for r in rows if not says(r)], [r for r in rows if says(r)]
            if no and yes:
                mixed = (len(no) * gini(no) + len(yes) * gini(yes)) / len(rows)
                if best is None or mixed < best[0] - 1e-12:
                    best = (mixed, text, no, yes)
        return best

    def leaf(rows):
        return "Yes" if 2 * sum(r["soldOut"] for r in rows) > len(rows) else "No"

    rng, trees = mulberry32(202604), []
    for _ in range(7):
        rows = [DAYS[int(rng() * 40)] for _ in range(40)]
        _, text, *sides = split(rows)
        second = [split(q) if gini(q) > 1e-12 else None for q in sides]
        gain = [len(q) * (gini(q) - z[0]) if z else 0 for q, z in zip(sides, second)]
        deep = 1 if gain[1] > gain[0] + 1e-9 else 0
        kids = [leaf(q) for q in sides]
        kids[deep] = (second[deep][1], leaf(second[deep][2]), leaf(second[deep][3]))
        trees.append((text, *kids))
    return {"stumps": stumps, "trees": trees, "unique": unique, "yes15": yes15, "sizes": sizes, "one": one,
            "flipped": sum(d["soldOut"] != d["nnLabel"] for d in DAYS), "yes": sum(d["nnLabel"] for d in DAYS)}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        return


def start_server():
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


# Runs in the page. Reads the drawn elements at each time and reports every fault once.
SWEEP_JS = r"""
({ from, to, step }) => {
  const svg = document.getElementById('scene'), stage = document.getElementById('stage');
  const panel = document.getElementById('panel'), out = {}, LOW = 0.05;
  const say = (t, m) => { if (!out[m]) out[m] = { first: t, n: 0 }; out[m].n++; };
  const num = (e, a) => +(e.getAttribute(a) || 0);
  const canvas = (window.__c = window.__c || document.createElement('canvas').getContext('2d'));
  const cut = (a, b, p = 0) => a.x0 < b.x1 + p && a.x1 > b.x0 - p && a.y0 < b.y1 + p && a.y1 > b.y0 - p;
  const holds = (o, i) => o.x0 <= i.x0 && o.x1 >= i.x1 && o.y0 <= i.y0 && o.y1 >= i.y1;
  const inBox = (x, y, b, p) => x > b.x0 - p && x < b.x1 + p && y > b.y0 - p && y < b.y1 + p;
  function polyPts(d) {
    const v = d.match(/-?\d*\.?\d+(?:e-?\d+)?/g).map(Number), p = [];
    for (let i = 0; i + 1 < v.length; i += 2) p.push([v[i], v[i + 1]]);
    return p;
  }
  function onLine(pts, b, p) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
      if (Math.max(ax, bx) < b.x0 - p || Math.min(ax, bx) > b.x1 + p || Math.max(ay, by) < b.y0 - p || Math.min(ay, by) > b.y1 + p) continue;
      for (let k = 0; k <= n; k++) if (inBox(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, b, p)) return true;
    }
    return false;
  }
  function inPoly(pts, x, y) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  // 0 clear, 1 touches, 2 text sits wholly inside a filled shape
  function meets(s, b) {
    const half = s.stroke ? s.sw / 2 : 0;
    if (s.tag === 'line') return onLine([[s.x1, s.y1], [s.x2, s.y2]], b, half) ? 1 : 0;
    if (s.tag === 'rect') {
      if (!cut(s, b, half)) return 0;
      const inner = { x0: s.x0 + half, x1: s.x1 - half, y0: s.y0 + half, y1: s.y1 - half };
      return holds(inner, b) ? (s.fill ? 2 : 0) : 1;
    }
    if (s.tag === 'circle') {
      const nx = Math.max(b.x0, Math.min(s.cx, b.x1)), ny = Math.max(b.y0, Math.min(s.cy, b.y1));
      if (Math.hypot(nx - s.cx, ny - s.cy) >= s.r + half) return 0;
      const far = Math.max(...[b.x0, b.x1].flatMap(x => [b.y0, b.y1].map(y => Math.hypot(x - s.cx, y - s.cy))));
      return far <= s.r - half ? (s.fill ? 2 : 0) : 1;
    }
    if (s.stroke && onLine(s.pts, b, half)) return 1;
    if (s.fill) {
      const ring = s.pts.concat([s.pts[0]]);
      if (onLine(ring, b, 0)) return 1;
      if (inPoly(s.pts, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)) return 2;
    }
    return 0;
  }
  const time0 = performance.now(); let frames = 0, drawMs = 0;
  for (let t = from; t < to - 1e-9; t += step) {
    const a = performance.now(); mlTest.seek(t); drawMs += performance.now() - a; frames++;
    const W = stage.clientWidth, H = stage.clientHeight, sh = [], tx = [], st = mlTest.state(), tag = st.scene + '.' + (st.step + 1);
    let order = 0;
    for (const g of svg.querySelectorAll(':scope > g')) {
      const go = g.hasAttribute('opacity') ? num(g, 'opacity') : 1;
      for (const e of g.children) {
        order++;
        const op = go * (e.hasAttribute('opacity') ? num(e, 'opacity') : 1);
        if (op < LOW) continue;
        if (e.tagName === 'text') {
          const z = num(e, 'font-size'), w = e.getComputedTextLength(), an = e.getAttribute('text-anchor'), x = num(e, 'x'), y = num(e, 'y');
          const x0 = an === 'middle' ? x - w / 2 : an === 'end' ? x - w : x;
          tx.push({ s: e.textContent, z, order, op, x0: x0 + 0.4, x1: x0 + w - 0.4, y0: y - z * 0.74, y1: y + (/[gjpqy(),]/.test(e.textContent) ? z * 0.2 : z * 0.02) });
          continue;
        }
        const s = { tag: e.tagName, order, op, fill: (e.getAttribute('fill') || 'none') !== 'none', stroke: e.hasAttribute('stroke'), sw: num(e, 'stroke-width') };
        if (s.tag === 'rect') { s.x0 = num(e, 'x'); s.y0 = num(e, 'y'); s.x1 = s.x0 + num(e, 'width'); s.y1 = s.y0 + num(e, 'height'); }
        else if (s.tag === 'circle') { s.cx = num(e, 'cx'); s.cy = num(e, 'cy'); s.r = num(e, 'r'); }
        else if (s.tag === 'line') { for (const k of ['x1', 'y1', 'x2', 'y2']) s[k] = num(e, k); }
        else s.pts = polyPts(e.getAttribute('d'));
        sh.push(s);
      }
    }
    for (let i = 0; i < tx.length; i++) {
      const b = tx[i], q = '"' + b.s + '"';
      if (b.z < 12) say(t, `${tag} text under 12px: ${q} ${b.z}`);
      if (b.x0 < 1 || b.y0 < 1 || b.x1 > W - 1 || b.y1 > H - 1) say(t, `${tag} text clipped by the picture edge: ${q}`);
      for (let j = i + 1; j < tx.length; j++) if (cut(b, tx[j])) say(t, `${tag} text on text: ${q} and "${tx[j].s}"`);
      // Its own plate: the last solid box drawn under it that holds all of it.
      let plate = null;
      for (const s of sh) if ((s.tag === 'rect' || s.tag === 'circle') && s.fill && s.order < b.order && s.op >= b.op - 0.02 && meets(s, b) === 2) plate = s;
      for (const s of sh) {
        const m = meets(s, b); if (!m) continue;
        if (s.order > b.order) { say(t, `${tag} ${s.tag} drawn over text ${q}`); continue; }
        if (s === plate || (plate && s.order < plate.order)) continue;
        if (m === 2 && (s.tag === 'rect' || s.tag === 'circle')) continue;
        say(t, `${tag} text ${q} on a ${s.tag}`);
      }
      // A label's small plate must not hide a data dot.
      if (plate && plate.tag === 'rect' && (plate.x1 - plate.x0) * (plate.y1 - plate.y0) < 4 * (b.x1 - b.x0) * b.z)
        for (const s of sh) if (s.tag === 'circle' && s.fill && s.order < plate.order && s.op > 0.3 && cut(plate, { x0: s.cx - s.r, x1: s.cx + s.r, y0: s.cy - s.r, y1: s.cy + s.r })) say(t, `${tag} label ${q} hides a dot`);
    }
    // A small tree never asks its question without the branch key and its written answers.
    const seen = (re) => tx.filter(b => b.op > 0.5 && re.test(b.s)).length, asks = seen(/^(>[\d.]+°\?|weekend\?)$/);
    if (asks && !seen(/^Branch: left = no, right = yes$/)) say(t, `${tag} small trees without the branch key`);
    const ans = tx.filter(b => b.op > 0.5 && /^(no|yes)$/.test(b.s));
    ans.forEach((b, i) => ans.slice(i + 1).forEach(c => { if (Math.abs(b.y0 - c.y0) < 6 && b.x0 < c.x1 + 5 && b.x1 > c.x0 - 5) say(t, `${tag} two branch answers run together`); }));
    if (seen(/^no$/) !== seen(/^yes$/) || (asks && !seen(/^no$/) && st.scene === 'boosting')) say(t, `${tag} a branch lacks its answer`);
    // The page around the picture
    const pr = panel.getBoundingClientRect(), sr = stage.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, boxes = [];
    const beside = Math.abs(pr.left - sr.right) <= 2 && Math.abs(pr.top - sr.top) <= 2, below = Math.abs(pr.top - sr.bottom) <= 2 && Math.abs(pr.left - sr.left) <= 2;
    if (vw > 760 ? !beside : !below) say(t, 'explanation does not touch the picture');
    if (panel.scrollHeight > panel.clientHeight + 1) say(t, `${tag} explanation is cut off by ${panel.scrollHeight - panel.clientHeight}px`);
    const de = document.documentElement;
    if (de.scrollWidth > vw + 1 || de.scrollHeight > vh + 1) say(t, 'page scrolls');
    const film = document.getElementById('film');
    const walk = document.createTreeWalker(film, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode, p = n.parentElement;
      if (!n.data.trim() || p.closest('svg,select,script')) continue;
      const r = document.createRange(); r.selectNodeContents(n); const c = r.getBoundingClientRect(); if (!c.width) continue;
      if (parseFloat(getComputedStyle(p).fontSize) < 12) say(t, 'page text under 12px: ' + n.data.trim().slice(0, 30));
      const box = p.closest('button'); if (box) { const k = box.getBoundingClientRect(); if (c.left < k.left || c.right > k.right) say(t, 'button text cut: ' + n.data); }
      if (p.closest('#panel') && (c.left < pr.left || c.right > pr.right || c.bottom > pr.bottom)) say(t, `${tag} explanation text outside its box: ` + n.data.slice(0, 30));
      boxes.push({ s: n.data.trim().slice(0, 40), x0: c.left + 0.5, x1: c.right - 0.5, y0: c.top + 2, y1: c.bottom - 2 });
    }
    for (const e of film.querySelectorAll('#panel svg, input, select')) { const c = e.getBoundingClientRect(); boxes.push({ s: e.id || 'key picture', x0: c.left, x1: c.right, y0: c.top, y1: c.bottom }); }
    boxes.forEach((b, i) => {
      if (b.x0 < 0 || b.y0 < 0 || b.x1 > vw || b.y1 > vh) say(t, 'off screen: ' + b.s);
      for (let j = i + 1; j < boxes.length; j++) if (cut(b, boxes[j])) say(t, `${tag} page text overlap: "${b.s}" and "${boxes[j].s}"`);
    });
    const sel = document.getElementById('jump'), cs = getComputedStyle(sel); canvas.font = cs.font;
    if (canvas.measureText(sel.selectedOptions[0].text).width > sel.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 14) say(t, 'scene name cut in the list: ' + sel.selectedOptions[0].text);
  }
  return { faults: out, frames, drawMs, ms: performance.now() - time0 };
}
"""

# Everything visible in the picture at the current time
SHAPES_JS = r"""
() => {
  const o = { rects: [], paths: [], lines: [], circles: [], texts: [] };
  for (const g of document.querySelectorAll('#scene > g')) for (const e of g.children) {
    if (e.hasAttribute('opacity') && +e.getAttribute('opacity') < 0.3) continue;
    const n = k => +(e.getAttribute(k) || 0);
    if (e.tagName === 'rect') o.rects.push([n('x'), n('y'), n('width'), n('height')]);
    if (e.tagName === 'path') o.paths.push(e.getAttribute('d').match(/-?\d*\.?\d+/g).map(Number));
    if (e.tagName === 'line') o.lines.push([n('x1'), n('y1'), n('x2'), n('y2')]);
    if (e.tagName === 'circle') o.circles.push([n('cx'), n('cy'), n('r')]);
    if (e.tagName === 'text') o.texts.push(e.textContent);
  }
  return o;
}
"""


# The same with colours, opacity and text boxes
ITEMS_JS = r"""
() => [...document.querySelectorAll('#scene > g:last-of-type > *')].map(e => {
  const n = k => +(e.getAttribute(k) || 0), o = { tag: e.tagName, op: e.hasAttribute('opacity') ? n('opacity') : 1, fill: e.getAttribute('fill'), stroke: e.getAttribute('stroke') };
  if (o.tag === 'rect') o.box = [n('x'), n('y'), n('width'), n('height')];
  if (o.tag === 'circle') o.at = [n('cx'), n('cy'), n('r')];
  if (o.tag === 'line') o.pts = [n('x1'), n('y1'), n('x2'), n('y2')];
  if (o.tag === 'path') o.pts = e.getAttribute('d').match(/-?\d*\.?\d+/g).map(Number);
  if (o.tag === 'text') { const w = e.getComputedTextLength(), a = e.getAttribute('text-anchor'), z = n('font-size'); o.s = e.textContent; o.x0 = n('x') - (a === 'middle' ? w / 2 : a === 'end' ? w : 0); o.x1 = o.x0 + w; o.y = n('y') - z * 0.35; }
  return o;
})
"""
ACCENT = "var(--site-accent)"


def read_trees(items: list[dict], faults: list[str], where: str) -> list:
    """Read every small tree the way a viewer does: boxes, joining lines and the word beside each line."""
    boxes = [i for i in items if i["tag"] == "rect" and i["fill"] != "none" and i["op"] > 0.5]
    texts = [i for i in items if i["tag"] == "text" and i["op"] > 0.5]
    words = [t for t in texts if t["s"] in ("no", "yes")]

    def box_at(x, y):
        # y is a line end, so it lies on a top or bottom edge
        return next((n for n, b in enumerate(boxes) if abs(b["box"][0] + b["box"][2] / 2 - x) < 1.5 and min(abs(b["box"][1] - y), abs(b["box"][1] + b["box"][3] - y)) < 1.5), None)

    def label(n):
        x, y, w, h = boxes[n]["box"]
        return next((t["s"] for t in texts if x < (t["x0"] + t["x1"]) / 2 < x + w and y < t["y"] < y + h), None)

    kids, used = {}, set()
    for p in items:
        if p["tag"] != "path" or p["stroke"] == ACCENT or p["op"] < 0.5 or p["fill"] != "none" or len(p["pts"]) != 4:
            continue
        x0, y0, x1, y1 = p["pts"]
        up, down = box_at(x0, y0), box_at(x1, y1)
        if up is None or down is None or label(up) is None:
            continue
        side = 1 if x1 > x0 else -1

        def off(t):  # distance straight across from the line, on the outer side
            return ((t["x0"] if side > 0 else t["x1"]) - (x0 + (x1 - x0) * (t["y"] - y0) / (y1 - y0))) * side * abs(y1 - y0) / math.hypot(x1 - x0, y1 - y0)

        near = [n for n, t in enumerate(words) if y0 < t["y"] < y1 and 0 < off(t) < 16]
        if len(near) != 1:
            faults.append(f"{where}: {len(near)} answers beside the branch from {label(up)} to {label(down)}")
            continue
        used.add(near[0])
        said = words[near[0]]["s"]
        if said != ("yes" if side > 0 else "no"):
            faults.append(f"{where}: the {'right' if side > 0 else 'left'} branch of {label(up)} says {said}")
        kids.setdefault(up, {})[said] = down
    if len(used) != len(words):
        faults.append(f"{where}: {len(words) - len(used)} branch answers belong to no branch")
    below = {n for k in kids.values() for n in k.values()}

    def tell(n):
        if n not in kids:
            return label(n)
        return (label(n), *(tell(kids[n][k]) if k in kids[n] else None for k in ("no", "yes")))

    roots = sorted((n for n in kids if n not in below), key=lambda n: (round(boxes[n]["box"][1]), boxes[n]["box"][0]))
    return [tell(n) for n in roots]


def answer(tree, temp: float, weekend: bool) -> str:
    while not isinstance(tree, str):
        tree = tree[2 if (weekend if tree[0] == "weekend?" else temp > float(tree[0][1:-2])) else 1]
    return tree


def read_script() -> list[dict]:
    text = (FOLDER / "SCRIPT.md").read_text(encoding="utf-8")
    joins = re.findall(r"^\| [^|]+ to [^|]+ \| `(\w+)` \|", text, re.M)
    scenes = []
    for part in re.split(r"^### ", text, flags=re.M)[1:]:
        head = re.match(r"\d+\. .+? `(\w+)`", part)
        steps = [(float(m[0]), m[1].strip()) for m in re.findall(r"^\| \d+\.\d+ \| ([\d.]+) \| ([^|]+) \|", part, re.M)]
        scenes.append({"id": head.group(1), "does": re.search(r"^- Does: (.+)$", part, re.M).group(1).strip(), "steps": steps})
    for scene, join in zip(scenes[1:], joins):
        scene["join"] = join
    return scenes


def main() -> int:
    from playwright.sync_api import sync_playwright

    quick = "--quick" in sys.argv
    bad: list[str] = []
    done: list[str] = []

    def need(ok, msg):
        if not ok:
            bad.append(msg)

    def near(name, got, want, tol=1e-6):
        need(abs(got - want) <= tol, f"number {name}: film {got}, recomputed {want}")

    src = (FOLDER / "film.html").read_text(encoding="utf-8")
    script_md = (FOLDER / "SCRIPT.md").read_text(encoding="utf-8")

    # --- page source -------------------------------------------------------
    need(re.search(r"<title>[^<]*" + NAME, src), "page title lacks the film name")
    need(re.search(r"<h1>\s*" + NAME + r"\s*</h1>", src), "heading is not the film name")
    need(not re.search(r"nine\s+(classical\s+)?(ml|machine|algorithm)", src + script_md, re.I), "the old name is used")
    need("noindex" in src, "preview page must carry noindex")
    need(not re.search(r"<audio|<video|\.(mp3|ogg|wav|m4a|flac|webm|mp4)\b|data:audio|fetch\(|XMLHttpRequest", src, re.I), "page uses a media file or a request")
    for old in ["journey", "decision-tree", "random-forest", "gradient-boosting", "linear-logistic", "nearest-neighbours", "k-means", "neural-network", "next-word"]:
        need((FOLDER / f"{old}.html").is_file(), f"earlier page is gone: {old}.html")
    tracked = subprocess.run(["git", "ls-files", "*.html", "*.json", "*.js", "*.xml"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
    for rel in filter(None, tracked):
        if rel != PAGE_REL and (ROOT / rel).is_file() and "ml-motion/film.html" in (ROOT / rel).read_text(encoding="utf-8", errors="ignore"):
            bad.append(f"private preview is linked from {rel}")
    pieces = re.split(r"\bscene\(\{\s*id: '(\w+)'", src)
    solid = [pieces[i] for i in range(1, len(pieces), 2) if re.search(r"\b(cam|P3)\(", pieces[i + 1])]
    need(solid == ["linear", "neural"], f"3D camera used in {solid}, planned only for linear and neural")
    # Figures in the drawing code must be worked out, not typed. The words of the steps are fixed by the script.
    for no, row in enumerate(src.split("\n"), 1):
        if re.match(r"\s*(\[\d+, '|does:|keys:)", row) or "NEW = {" in row:
            continue
        for lit in re.findall(r"'([^'\n]*)'", row):
            if re.search(r"\d+ (of|days?|No|Yes|picks|lines|words|cups sold)\b|\d+\.\d+°|^\d+(\.\d+)?%$|mixed \d|guess = \d|\d × temp", lit) and lit not in ("0%", "50%", "100%") and "straight line at" not in lit:
                bad.append(f"film.html:{no}: a figure is typed into the picture: '{lit}'")
    done.append("source: name, no media files, unlinked preview, earlier pages present, 3D only in linear and neural")

    httpd, port = start_server()
    url = f"http://127.0.0.1:{port}/{PAGE_REL}"
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=["--mute-audio"])
            log: list[str] = []

            def open_page(w, h, query="?mute=1", **kw):
                ctx = browser.new_context(viewport={"width": w, "height": h}, **kw)
                page = ctx.new_page()
                page.on("console", lambda m: log.append(f"console {m.type}: {m.text}") if m.type in ("error", "warning") else None)
                page.on("pageerror", lambda e: log.append(f"page error: {e}"))
                page.on("request", lambda r: log.append(f"outside request: {r.url}") if not re.match(r"(http://127\.0\.0\.1:|https://fonts\.(googleapis|gstatic)\.com/|data:|blob:)", r.url) else None)
                page.goto(url + query)
                page.evaluate("document.fonts.ready")
                page.wait_for_timeout(300)
                return page

            page = open_page(1280, 720)
            scenes, total = page.evaluate("[mlTest.scenes, mlTest.duration]")

            # --- words against the script ---------------------------------
            plan = read_script()
            need([s["id"] for s in scenes] == [p["id"] for p in plan], "scene order differs from SCRIPT.md")
            for s, p in zip(scenes, plan):
                need(s["does"] == p["does"], f"{s['id']}: 'does' line differs from SCRIPT.md")
                need(s["join"] == p.get("join", s["join"]), f"{s['id']}: join {s['join']} differs from SCRIPT.md {p.get('join')}")
                need(len(s["steps"]) == len(p["steps"]), f"{s['id']}: number of steps differs from SCRIPT.md")
                for i, (a, b) in enumerate(zip(s["steps"], p["steps"])):
                    need(a["now"] == b[1], f"{s['id']}.{i + 1}: words differ from SCRIPT.md")
                    need(abs(a["end"] - a["start"] - b[0]) < 1e-6, f"{s['id']}.{i + 1}: duration differs from SCRIPT.md")
                    speed = len(a["now"].split()) / b[0]
                    need(speed <= 2.7, f"{s['id']}.{i + 1}: {speed:.2f} words a second is too fast")
                    page.evaluate("t => mlTest.seek(t)", a["start"] + 0.01)
                    shown = page.evaluate("['p-name','p-does','p-now','p-read'].map(i => document.getElementById(i).textContent).concat(document.querySelectorAll('#p-keys li').length)")
                    need(shown[:3] == [s["name"], s["does"], a["now"]] and shown[3] and shown[4] >= 2, f"{s['id']}.{i + 1}: explanation is incomplete: {shown}")
                if s["link"]:
                    need((FOLDER / s["link"]).is_file(), f"{s['id']}: chapter link is dead")
            joins = [s["join"] for s in scenes[1:]]
            need(all(a != b or a == "morph" for a, b in zip(joins, joins[1:])), f"two neighbouring joins are the same: {joins}")
            for a, b in zip(scenes, scenes[1:]):
                inside = a["id"] in FAMILY and b["id"] in FAMILY
                need((b["join"] == "morph") == inside, f"{a['id']} to {b['id']} is a {b['join']}")
            done.append(f"words: {len(scenes)} scenes, {sum(len(s['steps']) for s in scenes)} steps, {total:.0f} s, all as in SCRIPT.md")

            # --- morphs are continuous ------------------------------------
            for a, b in zip(scenes, scenes[1:]):
                if b["join"] != "morph":
                    continue
                before = page.evaluate("t => mlTest.seek(t)", b["start"] - 0.02) and page.evaluate(SHAPES_JS)
                after = page.evaluate("t => mlTest.seek(t)", b["start"] + 0.02) and page.evaluate(SHAPES_JS)
                for kind, n in (("rects", 4), ("circles", 3)):
                    for r in before[kind]:
                        jump = min((max(abs(x - y) for x, y in zip(r[:n], q[:n])) for q in after[kind]), default=999)
                        need(jump < 5, f"{a['id']} to {b['id']}: a {kind[:-1]} jumps {jump:.0f}px, not a morph")
            done.append("joins: morphs only and continuous in the tree family; neighbours differ")

            # --- trees ----------------------------------------------------
            def at(scene, step, back=0.05):
                s = next(x for x in scenes if x["id"] == scene)
                page.evaluate("t => mlTest.seek(t)", s["steps"][step - 1]["end"] - back)
                return page.evaluate(SHAPES_JS)

            def touches(p, rects):
                return any(x - 3 <= p[0] <= x + w + 3 and y - 3 <= p[1] <= y + h + 3 for x, y, w, h in rects)

            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(80)
                big = at("tree", 7)
                for word in ["Warmer than 26.4°C?", "On a weekend?", "cooler", "warmer", "weekend", "weekday", "21 of 22 days", "15 of 15 days", "2 of 3 days", "Yes, sold out", "No, not sold out"]:
                    need(word in big["texts"], f"{w}: decision tree lacks '{word}'")
                need(len(big["rects"]) == 5 and len(big["paths"]) == 4, f"{w}: decision tree has {len(big['rects'])} boxes and {len(big['paths'])} branches, needs 5 and 4")
                need(all(touches(p[:2], big["rects"]) and touches(p[-2:], big["rects"]) for p in big["paths"]), f"{w}: a branch does not join two boxes")
                for scene, step in (("tree", 4), ("tree", 7), ("forest", 1)):
                    st = at(scene, step)
                    leaves = [r for r in st["rects"] if r[3] > 60]
                    for cx, cy, r in st["circles"]:
                        for x, y, bw, bh in leaves:
                            if x < cx < x + bw and y < cy < y + bh + r:
                                need(cx - r > x and cx + r < x + bw and cy + r < y + bh, f"{w}: {scene}.{step} a dot spills out of its box")
                woods = at("forest", 3)
                values = [t for t in woods["texts"] if t in ("Yes", "No")]
                need(len(woods["rects"]) == 35 and len(values) == 21, f"{w}: forest needs 7 trees of 5 boxes with 3 leaf values each, has {len(woods['rects'])} boxes, {len(values)} values")
                edges = [p for p in woods["paths"]] + woods["lines"]
                need(len(edges) == 28 and all(touches(p[:2], woods["rects"]) and touches(p[-2:], woods["rects"]) for p in edges), f"{w}: forest needs 28 joined branches, has {len(edges)}")
                boost = at("boosting", 7)
                need(all(t in boost["texts"] for t in [">24.65°?", "−27.0", "+22.1", ">28.55°?", ">20.15°?"]), f"{w}: boosting trees lack a question or leaf value")
            want = extra_numbers()
            grown = want["trees"]
            for w, h in SIZES:
                page.set_viewport_size({"width": w, "height": h})
                page.wait_for_timeout(80)
                start = {s["id"]: s["steps"] for s in scenes}
                look = lambda t: page.evaluate("t => mlTest.seek(t)", t) is not None and page.evaluate(ITEMS_JS)  # noqa: E731
                t = start["forest"][2]["end"] - 2.0
                while t < start["boosting"][0]["start"] + 0.2:
                    got = read_trees(look(t), bad, f"{w}: forest at {t:.1f}s")
                    need(got == grown, f"{w}: forest at {t:.1f}s reads {got}, grown {grown}")
                    t += 1.0
                need([answer(q, 25.8, True) for q in grown].count("Yes") == 1, "the trees read by hand do not vote 6 to 1")
                order = [t for t in look(start["forest"][3]["end"] - 0.05) if t["tag"] == "text" and t["s"].startswith("votes ")]
                order.sort(key=lambda t: (round(t["y"]), t["x0"]))
                need([t["s"][6:] for t in order] == [answer(q, 25.8, True) for q in grown], f"{w}: written votes differ from walking the drawn trees")
                for i, n in ((2, 1), (3, 1), (4, 3), (5, 4), (6, 4)):
                    got = read_trees(look(start["boosting"][i]["end"] - 0.05), bad, f"{w}: boosting.{i + 1}")
                    which = [0, 1, 2, 29][:n]
                    plan_ = [(f">{round(c, 2):g}°?", *(("+" if v > 0 else "−") + f"{abs(v):.1f}" for v in (a, b))) for c, a, b in (want["stumps"][k] for k in which)]
                    need(got == plan_, f"{w}: boosting.{i + 1} reads {got}, grown {plan_}")
                for step in (4, 7):
                    row = {t["s"]: t["x0"] for t in look(start["tree"][step - 1]["end"] - 0.05) if t["tag"] == "text"}
                    need(row["cooler"] < row["warmer"] and (step < 7 or row["weekday"] < row["weekend"]), f"{w}: decision tree branches are not no on the left, yes on the right")

                # The gauge reads the marked point on the curve
                steps = start["logistic"]
                t = steps[3]["start"] + 1
                while t < steps[5]["end"]:
                    it = look(t)
                    spot = max((c["at"] for c in it if c["tag"] == "circle" and c["fill"] == "var(--site-surface)" and c["op"] > 0.9), key=lambda c: c[2], default=None)
                    tube = next((b["box"] for b in it if b["tag"] == "rect" and b["fill"] == "var(--low)"), None)
                    level = next((b["box"] for b in it if b["tag"] == "rect" and b["fill"] == ACCENT), [0, 0, 0, 0])
                    tick = {q["s"]: (q["x0"] + q["x1"]) / 2 for q in it if q["tag"] == "text" and re.fullmatch(r"\d+°", q["s"])}
                    said = [q["s"] for q in it if q["tag"] == "text" and q["x0"] > tube[0] - 40 and re.fullmatch(r"<?\d+%|[\d.]+°C", q["s"])] if tube else []
                    if need(spot and tube and len(said) == 2, f"{w}: logistic at {t:.1f}s: gauge without its marked point") is None and spot and tube and len(said) == 2:
                        temp = 15 + 20 * (spot[0] - tick["15°"]) / (tick["35°"] - tick["15°"])
                        part = (tube[1] + tube[3] - spot[1]) / tube[3]
                        need(abs(temp - float(said[1][:-2])) < 0.12, f"{w}: logistic at {t:.1f}s: gauge says {said[1]}, marked point is at {temp:.2f}")
                        need(abs(part - level[3] / tube[3]) < 0.01 and (abs(part * 100 - float(said[0].strip("<%"))) < 1.2), f"{w}: logistic at {t:.1f}s: gauge {said[0]}, marked point {part:.3f}, level {level[3] / tube[3]:.3f}")
                    t += 0.5

                # No K-means marker hides a day while the picture rests
                for i, s in enumerate(start["kmeans"]):
                    it = look(s["end"] - 0.05)
                    marks = [c["at"] for c in it if c["tag"] == "circle" and c["fill"] in ("var(--site-surface)", "var(--site-ink)")]
                    days = page.evaluate("mlTest.state().days")
                    size = {(round(c["at"][0]), round(c["at"][1])): c["at"][2] for c in it if c["tag"] == "circle"}
                    need(len(marks) >= 6, f"{w}: kmeans.{i + 1}: {len(marks)} centre marks, needs 3 points and 3 numbers")
                    for x, y, r in marks:
                        gap = min(math.hypot(x - a, y - b) - r - size.get((round(a), round(b)), 5) for a, b in days)
                        need(gap >= 0.5, f"{w}: kmeans.{i + 1}: a centre mark comes within {gap:.1f}px of a day")
            page.set_viewport_size({"width": 1280, "height": 720})
            done.append("small trees read back from the drawing at every size: every branch answered, left no, right yes, same trees and votes as grown in Python")
            done.append("gauge follows its marked point; K-means markers hide no day at rest")

            # Path highlights fade out between forest and boosting, they do not snap
            b0, fade = next(s for s in scenes if s["id"] == "boosting")["start"], []
            for k in range(-1, 14):
                page.evaluate("t => mlTest.seek(t)", b0 + k * 0.05)
                fade.append(max((i["op"] for i in page.evaluate(ITEMS_JS) if i["tag"] in ("path", "rect") and i["stroke"] == ACCENT), default=0))
            need(fade[0] == 1 and fade[-1] == 0 and all(0 <= a - b < 0.3 for a, b in zip(fade, fade[1:])), f"path highlight does not fade smoothly: {fade}")

            # Music: one more voice for each tree once it has grown
            bar, voices = page.evaluate("[mlTest.bar, mlTest.voices]")
            fs = next(s for s in scenes if s["id"] == "forest")
            grow = fs["steps"][2]["start"]
            for i in range(7):
                mine = [v["t"] for v in voices if v["tree"] == i]
                need(mine and grow + 1.4 + i * 0.75 - 1e-6 <= mine[0] <= grow + 1.4 + i * 0.75 + bar + 1e-6, f"voice of tree {i + 1} does not enter once the tree has grown")
                need(mine and fs["end"] - bar - 0.5 < mine[-1] < fs["end"], f"voice of tree {i + 1} does not last through the forest")
            done.append("path highlights fade; seven forest voices enter with their trees")
            done.append("trees: boxes, joined branches, questions and leaf values at every size")

            # --- numbers --------------------------------------------------
            f, e, x = page.evaluate("mlTest.numbers"), recompute_all_expected(), extra_numbers()
            for name, got, want in [
                ("line slope", f["linear"]["w"], e["linear"][0]), ("line start", f["linear"]["b"], e["linear"][1]),
                ("miss at start", f["linear"]["sseStart"], e["linear"][2]), ("smallest miss", f["linear"]["sseMin"], e["linear"][3]),
                ("ball at start", f["linear"]["bowlStart"], e["linear"][2]), ("ball at end", f["linear"]["bowlEnd"], e["linear"][3]),
                ("cups at 29", f["linear"]["at29"], e["linear"][4]), ("curve cut", f["logistic"]["cut"], e["logistic"][2]),
                ("chance at 29.5", f["logistic"]["p295"], e["logistic"][3]), ("first cut", f["tree"]["cut"], e["tree"][0]),
                ("lowest bar", f["tree"]["bestGap"], e["tree"][0]), ("misses after one", f["tree"]["oneMiss"], e["tree"][1]),
                ("mixed after two", f["tree"]["two"], e["tree"][3]), ("misses after two", f["tree"]["miss"], e["tree"][4]),
                ("forest yes", f["forest"]["yes"], e["forest"][2]), ("forest no", f["forest"]["no"], e["forest"][3]), ("shaky cut", f["forest"]["shaky"], e["forest"][4]),
                ("yes of 5", f["knn"]["yes5"], e["knn"][0]), ("no of 5", f["knn"]["no5"], e["knn"][1]), ("yes of 15", f["knn"]["yes15"], x["yes15"]), ("no of 15", f["knn"]["no15"], 15 - x["yes15"]),
                ("groups total", f["kmeans"]["sse"], e["kmeans"][-1]), ("mild day", f["neural"]["mild"], e["neural"][0]), ("hot day", f["neural"]["hot"], e["neural"][1]),
                ("one neuron misses", f["neural"]["one"], x["one"]), ("days changed", f["neural"]["flipped"], x["flipped"]), ("days yes", f["neural"]["yes"], x["yes"]),
                ("words", f["nextword"]["vocab"], e["nextword"][0]), ("sell", f["nextword"]["seq"][0][1], max(e["nextword"][2])),
            ]:
                near(name, got, want)
            need(len(f["boosting"]["sse"]) == 31, "boosting rounds")
            for i, (a, b) in enumerate(zip(f["boosting"]["sse"], e["boosting"])):
                near(f"boosting miss {i}", a, b, 1e-4)
            need(f["forest"]["unique"] == x["unique"], f"forest draws {f['forest']['unique']} against {x['unique']}")
            need(f["kmeans"]["sizes"] == x["sizes"][1] == x["sizes"][2], f"group sizes {f['kmeans']['sizes']} against {x['sizes']}")
            need([w for w, _ in f["nextword"]["seq"]] == ["sell", "cold", "cups"], "next words")
            need({round(p * 100) for p in f["nextword"]["start"]} <= {6, 7}, f"starting chances {f['nextword']['start']}")
            words = {s["id"]: " ".join(q["now"] for q in s["steps"]) for s in scenes}
            line_, log_, bst = e["linear"], e["logistic"], e["boosting"]
            wrong = sum((sigmoid(log_[0] * d["temp"] + log_[1]) >= 0.5) != bool(d["soldOut"]) for d in DAYS)
            for sid, bits in {
                "opening": [f"{sum(d['soldOut'] for d in DAYS)} of the {len(DAYS)} days"],
                "linear": [f"{line_[0]:.1f} more cups", f"says {line_[4]:.0f} cups"],
                "logistic": [f"{log_[3] * 100:.0f}% chance", f"50% at {log_[2]:.1f}°C", f"{wrong} of the 40"],
                "tree": [f"{e['tree'][0]:.1f}°C", "21 of 22", "16 of 18", "All 15"],
                "forest": [f"to {e['forest'][4]:.2f}°C", "Six trees say No and one says Yes"],
                "boosting": [f"{sum(d['cups'] for d in DAYS) / 40:.1f} cups", f"{bst[0]:,.0f} to {bst[30]:,.0f}"],
                "knn": ["Four sold out and one did not", f"{x['yes15']} Yes to {15 - x['yes15']} No"],
                "neural": [f"gets {e['neural'][0] * 100:.0f}%", f"gets {e['neural'][1] * 100:.0f}%"],
                "nextword": [f"{e['nextword'][0]} different words", f"{max(e['nextword'][2]) * 100:.0f}% chance"],
            }.items():
                for bit in bits:
                    need(bit in words[sid], f"{sid}: the words do not say '{bit}'")
            # The figures as drawn and as shown in the live numbers
            shown = {s["id"]: set() for s in scenes}
            for s in scenes:
                for q in s["steps"]:
                    for t in (q["start"] + 0.6, (q["start"] + q["end"]) / 2, q["end"] - 0.05):
                        page.evaluate("t => mlTest.seek(t)", t)
                        shown[s["id"]] |= set(page.evaluate(SHAPES_JS)["texts"]) | {page.evaluate("mlTest.state().read")}
            yes = lambda rows: sum(d["soldOut"] for d in rows)  # noqa: E731
            tally = lambda rows: f"{len(rows)} days: {yes(rows)} Yes, {len(rows) - yes(rows)} No"  # noqa: E731
            right = lambda rows: f"{max(yes(rows), len(rows) - yes(rows))} of {len(rows)}" + (", a tie" if 2 * yes(rows) == len(rows) else " days")  # noqa: E731
            cut1, cut2 = e["tree"][0], e["forest"][4]
            warm, fewer = [d for d in DAYS if d["temp"] > cut1], [d for d in DAYS if d["id"] not in ("d21", "d22")]
            warm2 = [d for d in fewer if d["temp"] > cut2]
            half = lambda rows, k: [d for d in rows if d["weekend"] == k]  # noqa: E731
            sold, drawn = yes(DAYS), x["unique"][0]
            for sid, bits in {
                "opening": [f"{sold} days sold out, {40 - sold} days did not", f"coolest day: {DAYS[0]['cups']} cups · hottest day: {DAYS[-1]['cups']} cups"],
                "logistic": [f"{log_[2]:.1f}°C", f"{log_[2]:.1f}°C: 50% chance · {40 - wrong} of 40 days right", f"29.5°C: {log_[3] * 100:.0f}% chance"],
                "tree": [f"Warmer than {cut1:g}°C?", tally(DAYS), tally(warm), right([d for d in DAYS if d["temp"] <= cut1]), right(warm), right(half(warm, 1)), right(half(warm, 0)),
                         f"two questions: mixed {e['tree'][3]:.3f} · {e['tree'][4]} of 40 days wrong"],
                "forest": [f"Warmer than {cut2:g}°C?", tally(fewer), tally(warm2), right([d for d in fewer if d["temp"] <= cut2]), right(half(warm2, 0)), right(half(warm2, 1)),
                           f"{drawn} days drawn", f"{40 - drawn} days never drawn", f"tree 1: 40 of 40 picks, {drawn} different days", "6 No", "1 Yes", "The forest says: No, not sold out",
                           "new day: 25.8°C, weekend", "votes: 6 No, 1 Yes · answer: No", f"first cut with 40 days: {cut1:g}°C · with 38 days: {cut2:g}°C"],
                "boosting": [f"guess = {sum(d['cups'] for d in DAYS) / 40:.1f} · trees used: 0 · total squared miss {bst[0]:,.0f}", f"new guess = old guess + 0.5 × tree · trees used: 30 · total squared miss {bst[30]:,.0f}"],
                "knn": ["new day: 26.5°C, 45% cloud", f"days asked: 15 · {x['yes15']} Yes, {15 - x['yes15']} No"],
                "kmeans": [f"{n} days" for n in x["sizes"][2]] + [f"total squared distance to centres: {e['kmeans'][-1]:.3f}"],
                "neural": [f"{x['yes']} days sell out, {40 - x['yes']} do not", f"one neuron: {x['one']} of 40 days wrong", f"{e['neural'][0] * 100:.0f}%", f"{e['neural'][1] * 100:.0f}%"],
                "nextword": [f"{len(DIARY)} lines, {e['nextword'][0]} different words"],
            }.items():
                for bit in bits:
                    need(bit in shown[sid], f"{sid}: the picture never shows '{bit}'")
            rule = next((re.search(r"\(([\d.]+) × temp − ([\d.]+)\)", s) for s in shown["logistic"] if "× temp" in s), None)
            if rule is None:
                bad.append("logistic: no rule in the live numbers")
            else:
                a, b = float(rule[1]), float(rule[2])
                need(f"{b / a:.1f}" == f"{log_[2]:.1f}" and round(sigmoid(a * 29.5 - b) * 100) == round(log_[3] * 100) and abs(a - log_[0]) < 6e-4 and abs(b + log_[1]) < 6e-3,
                     f"logistic: the written rule {rule[0]} crosses 50% at {b / a:.2f}, not {log_[2]:.2f}")
            done.append("numbers: film, words, drawn text and independent calculation agree")

            # --- whole timeline at every size -----------------------------
            step = 1.0 if quick else 0.1
            for w, h in SIZES:
                p2 = open_page(w, h)
                faults, frames, draw = {}, 0, 0.0
                t = 0.0
                while t < total:
                    end = min(total, t + 40 * step)
                    r = p2.evaluate(SWEEP_JS, {"from": t, "to": end, "step": step})
                    frames, draw, t = frames + r["frames"], draw + r["drawMs"], end
                    for k, v in r["faults"].items():
                        faults.setdefault(k, [v["first"], 0])[1] += v["n"]
                for k, (first, n) in faults.items():
                    bad.append(f"{w}x{h} at {first:.1f}s ({n} frames): {k}")
                need(draw / frames < 16, f"{w}x{h}: drawing takes {draw / frames:.1f} ms a frame")
                done.append(f"layout {w}x{h}: {frames} frames, {len(faults)} faults, {draw / frames:.1f} ms a frame")
                p2.context.close()

            # The sweep must be able to fail: plant faults and see them found.
            p3 = open_page(1280, 720)
            planted = p3.evaluate("""(js) => {
              const run = eval(js), g = document.querySelector('#scene > g:last-of-type'), real = mlTest.seek, hits = [];
              const add = (tag, a, s) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); if (s) e.textContent = s; g.appendChild(e); return e; };
              const T = { x: 300, y: 200, 'font-size': 20, fill: 'red' };
              for (const plant of [
                () => [add('text', T, 'one'), add('text', { ...T, x: 310 }, 'two')],
                () => [add('circle', { cx: 310, cy: 195, r: 5, fill: 'red' }), add('text', T, 'one')],
                () => [add('line', { x1: 200, y1: 195, x2: 500, y2: 195, stroke: 'red', 'stroke-width': 2 }), add('text', T, 'one')],
                () => [add('text', { ...T, x: -8 }, 'one')],
                () => [add('text', T, 'one'), add('rect', { x: 200, y: 150, width: 300, height: 100, fill: 'red' })],
              ]) {
                let made = []; real(0); 
                mlTest.seek = (t) => { made.forEach(e => e.remove()); const r = real(t); made = plant(); return r; };
                hits.push(Object.keys(run({ from: 1, to: 1.1, step: 1 }).faults).length); made.forEach(e => e.remove()); mlTest.seek = real;
              }
              return hits;
            }""", "(" + SWEEP_JS.strip() + ")")
            need(all(planted), f"the overlap check missed a planted fault: {planted}")
            p3.context.close()
            done.append("layout check proves itself on five planted faults")

            # --- themes and reduced motion --------------------------------
            for scheme in ("light", "dark"):
                p4 = open_page(1280, 720, color_scheme=scheme)
                low = p4.evaluate("""() => {
                  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), probe = document.createElement('i'); document.body.appendChild(probe);
                  const rgb = v => { probe.style.color = v; c.fillStyle = getComputedStyle(probe).color; c.clearRect(0, 0, 1, 1); c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
                  const lum = p => { const q = p.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]; };
                  const ratio = (a, b) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
                  const bad = {};
                  for (const s of mlTest.scenes) for (const q of s.steps) {
                    mlTest.seek(q.end - 0.05); const rects = [];
                    for (const e of document.querySelectorAll('#scene > g:last-of-type > *')) {
                      const n = k => +(e.getAttribute(k) || 0);
                      if (e.tagName === 'rect' && e.getAttribute('fill') !== 'none') rects.push(e);
                      if (e.tagName !== 'text' || (e.hasAttribute('opacity') && n('opacity') < 0.9)) continue;
                      const an = e.getAttribute('text-anchor'), x = n('x') + (an === 'middle' ? 0 : an === 'end' ? -4 : 4), y = n('y') - n('font-size') * 0.35;
                      const u = rects.filter(r => { const a = k => +r.getAttribute(k); return !(r.hasAttribute('opacity') && a('opacity') < 0.9) && x > a('x') && x < a('x') + a('width') && y > a('y') && y < a('y') + a('height'); }).pop();
                      const v = ratio(e.getAttribute('fill'), u ? u.getAttribute('fill') : 'var(--site-surface)'); if (v < (s.id === 'boosting' && u ? 5 : 4.5)) bad[s.id + ' "' + e.textContent + '" ' + v.toFixed(1)] = 1;
                    }
                  }
                  return Object.keys(bad);
                }""")
                for item in low:
                    bad.append(f"{scheme}: weak contrast {item}")
                p4.context.close()
            p5 = open_page(1280, 720, reduced_motion="reduce")
            moved = p5.evaluate("""() => mlTest.scenes.flatMap(s => s.steps.map((q, i) => { mlTest.seek(q.start + 0.1); const a = document.getElementById('scene').innerHTML; mlTest.seek((q.start + q.end) / 2); return a === document.getElementById('scene').innerHTML ? '' : s.id + '.' + (i + 1); })).filter(Boolean)""")
            need(not moved, f"reduced motion still moves in {moved}")
            p5.context.close()
            done.append("both themes keep 4.5 to 1 contrast on drawn text; reduced motion shows settled steps")

            # --- sound ----------------------------------------------------
            s1 = open_page(1280, 720, query="")
            snd = lambda p: p.evaluate("mlTest.audio()")  # noqa: E731
            need(not snd(s1)["hasContext"], "sound exists before Play is pressed")
            need(s1.is_visible("#sound") and s1.is_visible("#vol"), "sound button or volume is not visible")
            s1.wait_for_timeout(500)
            need(not snd(s1)["hasContext"], "sound starts by itself")
            s1.click("#play")
            s1.wait_for_timeout(2500)
            a = snd(s1)
            need(a["scheduling"] and a["notes"] > 3 and a["rms"] > 1e-4, f"no sound after Play: {a}")
            lag = s1.evaluate("mlTest.audio().filmTime - mlTest.state().t")
            need(abs(lag) < 0.15, f"sound and picture are {lag:.2f} s apart")
            s1.evaluate("() => { const e = document.getElementById('scrub'); e.value = 200; e.dispatchEvent(new Event('input')); }")
            s1.wait_for_timeout(700)
            a, t_now = snd(s1), s1.evaluate("mlTest.state().t")
            need(a["scheduling"] and t_now > 200 and abs(a["filmTime"] - t_now) < 0.25, f"sound does not follow a seek: {a}, film {t_now}")
            s1.click("#sound")
            s1.wait_for_timeout(500)
            need(snd(s1)["rms"] < 1e-4 and not snd(s1)["on"], "sound button does not silence")
            s1.click("#sound")
            s1.wait_for_timeout(500)
            loud = max(snd(s1)["rms"] for _ in range(5))
            need(loud > 1e-4, "sound button does not bring sound back")
            s1.evaluate("() => { const e = document.getElementById('vol'); e.value = 0; e.dispatchEvent(new Event('input')); }")
            s1.wait_for_timeout(500)
            need(snd(s1)["rms"] < 1e-4, "volume at zero is not silent")
            s1.evaluate("() => { const e = document.getElementById('vol'); e.value = 70; e.dispatchEvent(new Event('input')); }")
            s1.click("#play")
            s1.wait_for_timeout(400)
            a = snd(s1)
            need(not a["scheduling"] and a["filmTime"] is None, "sound goes on after pause")
            s1.evaluate("mlTest.seek(30)")
            s1.click("#play")
            s1.wait_for_timeout(500)
            a = snd(s1)
            need(a["forced"] and not a["scheduling"], "the test hook does not force silence")
            s1.context.close()
            s2 = open_page(1280, 720, query="?mute=1")
            s2.click("#play")
            s2.wait_for_timeout(700)
            need(not snd(s2)["hasContext"] and s2.evaluate("mlTest.state().playing"), "?mute=1 is not silent, or stops the film")
            r = s2.evaluate("mlTest.renderAudio()")
            db = lambda v: 20 * math.log10(max(v, 1e-9))  # noqa: E731
            need(abs(r["seconds"] - total) < 0.1, "offline sound length differs from the film")
            need(-30 <= db(r["rms"]) <= -16, f"average level {db(r['rms']):.1f} dBFS is outside -30 to -16")
            need(db(r["peak"]) < -1 and r["clipped"] == 0, f"peak {db(r['peak']):.1f} dBFS, {r['clipped']} clipped samples")
            quiet = min(r["windows"][1:-2])
            need(db(quiet) > -45, f"a two second gap falls to {db(quiet):.1f} dBFS")
            s2.context.close()
            done.append(f"sound: average {db(r['rms']):.1f} dBFS, peak {db(r['peak']):.1f} dBFS, 0 clipped; silent until Play; pause, seek, button, volume, mute work")

            for line in dict.fromkeys(log):
                bad.append(line)
            browser.close()
    finally:
        httpd.shutdown()

    for d in done:
        print("  " + d)
    if bad:
        print(f"FAIL: {len(bad)} problem(s)")
        for b in bad[:120]:
            print("  - " + b)
        return 1
    print("PASS: check_ml_film")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
