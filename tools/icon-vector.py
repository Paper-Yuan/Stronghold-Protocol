#!/usr/bin/env python3
"""Render the "Crest and Horn" app icon from vector geometry, in three styles.

Geometry comes from two places, both vector:

  * the two rings in build/icon-crest.json are NOT used -- they are drawn here as
    exact circles and arcs (`ring`, `accent_ring`), so their edges are clean at
    every size;
  * the crest itself (broken battlement, horn, bell bore) is the polygon set in
    build/icon-crest.json, extracted from the surviving 432px foreground and
    smoothed, so the shape stays the one the app actually shipped.

Styles: meridian (the original), noel (Christmas), p3r (Persona-3-Reborn-ish).

Writes, per style:
  build/icon-<style>.svg   1024 viewBox, editable source
  build/icon-<style>.png   1024 raster of the same geometry

Usage
  python tools/icon-vector.py                # all styles
  python tools/icon-vector.py --style noel   # one
"""

import argparse
import json
import math
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREST_JSON = os.path.join(ROOT, "build", "icon-crest.json")

SIZE = 1024
CX = CY = 512.0

# --- crest ring (authored) ---------------------------------------------------
R_OUT = 418.0
R_IN = 376.0
GAP = 4.6            # half-width of the break at the top, degrees
CAP_STEP = 1.0       # inner edge stops later than the outer one -> stepped break

# --- thin accent ring (authored) ---------------------------------------------
R_ACCENT = 344.0
T_ACCENT = 12.0

STYLES = {
    "meridian": {"label": "青绿 · 原版", "plate": "#06080d", "ink": "#36c98a",
                 "accent": "#f3a52c"},
    "noel-a": {"label": "圣诞 · 冬青花环", "plate": "#6e1a1c", "crest": "#f4e7ce",
               "ring": "#1f6b45", "leaf": "#12503a", "accent": "#e8b54a",
               "berry": "#c8353a"},
    "noel-b": {"label": "圣诞 · 圣诞球", "plate": "#0e2a1e", "crest": "#f6ebd2",
               "ring": "#d9a441", "accent": "#c0392b", "cap": "#b8342f",
               "gloss": "#fff6e0"},
    "noel-c": {"label": "圣诞 · 静夜", "plate": "#0d1a33", "crest": "#dce6f2",
               "ring": "#dce6f2", "accent": "#e8b54a", "snow": "#ffffff",
               "star": "#f6d98a"},
    "cny-a": {"label": "新春 · 金环灯笼", "plate": "#8e1b18", "crest": "#f3da9e",
              "ring": "#e7b84c", "accent": "#c8352e", "lantern": "#c8352e",
              "gold": "#e7b84c"},
    "cny-b": {"label": "新春 · 剪纸", "plate": "#a3211c", "crest": "#f7e3b5",
              "ring": "#f7e3b5", "accent": "#c8352e", "gold": "#efc266",
              "lantern": "#b8231f"},
    "cny-c": {"label": "新春 · 双灯", "plate": "#8e1b18", "crest": "#f3da9e",
              "ring": "#e7b84c", "accent": "#a3211c", "gold": "#e7b84c",
              "lantern": "#f3da9e"},
    "cny-d": {"label": "新春 · 梅花", "plate": "#931a18", "crest": "#f7e3b5",
              "ring": "#d9a441", "accent": "#cf3a2c", "gold": "#b4762a"},
    "spr-a": {"label": "春 · 樱", "plate": "#1b3a2e", "ring": "#3fa276",
              "crest": "#f6e7d8", "accent": "#e58aa8", "motif": "sakura",
              "deco": "#f2a6c0", "stem": "#2f6b4f"},
    "spr-b": {"label": "春 · 新芽", "plate": "#0f2a1e", "ring": "#7fd18a",
              "crest": "#eaf6e1", "accent": "#c8e38b", "motif": "bud",
              "deco": "#a8e063", "stem": "#4f9a52"},
    "spr-c": {"label": "春 · 纸鸢", "plate": "#123a52", "ring": "#e8b54a",
              "crest": "#f4f1e4", "accent": "#ef7c6a", "motif": "kite",
              "deco": "#ef7c6a", "stem": "#f4f1e4"},
    "sum-a": {"label": "夏 · 浪", "plate": "#0a2a44", "ring": "#3fb8d8",
              "crest": "#dff3f8", "accent": "#7fd8e8", "motif": "wave",
              "deco": "#7fd8e8"},
    "sum-b": {"label": "夏 · 烈日", "plate": "#3a1b12", "ring": "#f2a33c",
              "crest": "#ffe9c9", "accent": "#f0642e", "motif": "sun",
              "deco": "#ffd166"},
    "sum-c": {"label": "夏 · 莲", "plate": "#0c3030", "ring": "#4fb39b",
              "crest": "#eaf7f0", "accent": "#ee8fb1", "motif": "lotus",
              "deco": "#ee8fb1", "stem": "#3f8f78"},
    "aut-a": {"label": "秋 · 枫", "plate": "#2a1410", "ring": "#c4531f",
              "crest": "#f6e3c8", "accent": "#e8a03a", "motif": "maple",
              "deco": "#d6462a", "stem": "#8a4a22"},
    "aut-b": {"label": "秋 · 稻", "plate": "#23200e", "ring": "#c9a227",
              "crest": "#f7ebc8", "accent": "#8fae4b", "motif": "wheat",
              "deco": "#d9b44a"},
    "aut-c": {"label": "秋 · 月", "plate": "#101b33", "ring": "#d9c48a",
              "crest": "#f2ead8", "accent": "#c9a227", "motif": "moon",
              "deco": "#e6d7a8"},
    "win-a": {"label": "冬 · 霜", "plate": "#0e1a24", "ring": "#9fc4d6",
              "crest": "#e8f2f7", "accent": "#cfe4ee", "motif": "frost",
              "deco": "#cfe4ee"},
    "win-b": {"label": "冬 · 雪松", "plate": "#0b1a12", "ring": "#2e6b4f",
              "crest": "#dfede3", "accent": "#ffffff", "motif": "snow",
              "deco": "#ffffff"},
    "win-c": {"label": "冬 · 冰晶", "plate": "#0b1430", "ring": "#6fa8dc",
              "crest": "#e6edf7", "accent": "#9ec8ee", "motif": "crystal",
              "deco": "#bfd9f2"},
    "p3r": {"label": "P3R", "plate": "#0a1a4f", "ink": "#f2f7ff",
            "accent": "#4fb8f0", "shadow": "#04102b", "dots": "#1a3a86",
            "band": "#1b3f96"},
}

# season dressing drawn behind the crest: the field, not a sticker in a corner
_FIELDS = {
    "spr-a": "petals_pink", "spr-b": "petals_green", "spr-c": "clouds",
    "sum-a": "sea", "sum-b": "rays_strong", "sum-c": "lily",
    "aut-a": "leaves", "aut-b": "wheatrows", "aut-c": "night",
    "win-a": "snowfall", "win-b": "snowfall", "win-c": "shards",
}
for _k, _v in _FIELDS.items():
    STYLES[_k]["field"] = _v


class Path:
    """Closed path of straight lines only (circles are handled by `circle_path`)."""

    def __init__(self, points, offset=(CX, CY)):
        self.points = list(points)
        self.offset = offset

    def d(self):
        ox, oy = self.offset
        head = "M%.2f,%.2f" % (self.points[0][0] + ox, self.points[0][1] + oy)
        body = "L" + " L".join("%.2f,%.2f" % (x + ox, y + oy) for x, y in self.points[1:])
        return head + body + "Z"

    def polygons(self):
        ox, oy = self.offset
        pts = [(x + ox, y + oy) for x, y in self.points]
        if pts[0] != pts[-1]:
            pts.append(pts[0])
        return [pts]


class ArcPath(Path):
    """Annular sector: two circular arcs and two caps."""

    def __init__(self, r_out, r_in, a0, a1, cap_step=0.0, offset=(CX, CY)):
        self.segments = [("M", _polar(r_out, a0)), ("A", (r_out, a0, a1)),
                         ("L", _polar(r_in, a1 + cap_step)),
                         ("A", (r_in, a1 + cap_step, a0 + cap_step)),
                         ("L", _polar(r_out, a0)), ("Z", None)]
        self.offset = offset

    def d(self):
        ox, oy = self.offset
        out = []
        for kind, data in self.segments:
            if kind == "M":
                out.append("M%.2f,%.2f" % (data[0] + ox, data[1] + oy))
            elif kind == "L":
                out.append("L%.2f,%.2f" % (data[0] + ox, data[1] + oy))
            elif kind == "A":
                r, a0, a1 = data
                sweep = 1 if a1 > a0 else 0
                # A single arc whose ends coincide is dropped by SVG renderers, so
                # full circles must be emitted as two or more pieces.
                span = a1 - a0
                pieces = max(1, int(math.ceil(abs(span) / 170.0)))
                for i in range(pieces):
                    a_end = a0 + span * (i + 1) / pieces
                    x1 = r * math.cos(math.radians(a_end))
                    y1 = r * math.sin(math.radians(a_end))
                    out.append("A%.2f,%.2f 0 0 %d %.2f,%.2f"
                               % (r, r, sweep, x1 + ox, y1 + oy))
            elif kind == "Z":
                out.append("Z")
        return "".join(out)

    def polygons(self, step=1.5):
        ox, oy = self.offset
        pts = []
        for kind, data in self.segments:
            if kind == "M":
                pts.append((data[0] + ox, data[1] + oy))
            elif kind == "L":
                pts.append((data[0] + ox, data[1] + oy))
            elif kind == "A":
                r, a0, a1 = data
                span = a1 - a0
                n = max(2, int(abs(span) / step))
                for i in range(1, n + 1):
                    a = math.radians(a0 + span * i / n)
                    pts.append((r * math.cos(a) + ox, r * math.sin(a) + oy))
        return [pts]


def polar(r, deg):
    return _polar(r, deg)


def _polar(r, deg):
    a = math.radians(deg)
    return (r * math.cos(a), r * math.sin(a))


def ring():
    return ArcPath(R_OUT, R_IN, -90.0 + GAP, 270.0 - GAP, CAP_STEP)


def accent_ring():
    return ArcPath(R_ACCENT + T_ACCENT / 2, R_ACCENT - T_ACCENT / 2, 0.0, 360.0)


def load_crest():
    with open(CREST_JSON, encoding="utf-8") as f:
        data = json.load(f)
    return [Path(poly) for poly in data["polygons"]]


def inside(pt, poly):
    """Ray casting; poly is a closed list of points."""
    x, y = pt
    hit = False
    n = len(poly)
    for i in range(n - 1):
        x0, y0 = poly[i]
        x1, y1 = poly[i + 1]
        if (y0 > y) != (y1 > y):
            xin = (x1 - x0) * (y - y0) / (y1 - y0) + x0
            if x < xin:
                hit = not hit
    return hit


def split_holes(paths):
    """The bell bore is a separate contour inside the horn: paint it with the plate."""
    polys = [p.points for p in paths]
    solid, holes = [], []
    for i, poly in enumerate(polys):
        centre = (sum(x for x, _ in poly) / len(poly), sum(y for _, y in poly) / len(poly))
        area_i = abs(_area(poly))
        nested = False
        for j, other in enumerate(polys):
            if i == j or abs(_area(other)) <= area_i:
                continue
            if inside(centre, other):
                nested = True
                break
        (holes if nested else solid).append(paths[i])
    return solid, holes


def _area(pts):
    s = 0.0
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        s += x0 * y1 - x1 * y0
    return s / 2.0


class Circle(Path):
    """Filled circle as a polygon (kept as real geometry for the rasteriser)."""

    def __init__(self, cx, cy, r, steps=72, offset=(CX, CY)):
        pts = [(cx + r * math.cos(2 * math.pi * i / steps),
                cy + r * math.sin(2 * math.pi * i / steps)) for i in range(steps)]
        super().__init__(pts, offset)


class Group:
    """Several closed sub-paths emitted as one SVG path; never overlapping."""

    def __init__(self, paths):
        self.paths = list(paths)

    def d(self):
        return " ".join(p.d() for p in self.paths)

    def polygons(self):
        return [poly for p in self.paths for poly in p.polygons()]


def moved(path, dx, dy):
    return Path([(x + dx, y + dy) for x, y in path.points], path.offset)


def wall_top_profile(polys, step=3.0):
    """Top edge of the battlements: y of the highest boundary crossing per column."""
    xs, ys = [], []
    x = -305.0
    while x <= 305.0:
        top = None
        for poly in polys:
            pts = poly.points
            for i in range(len(pts) - 1):
                x0, y0 = pts[i]
                x1, y1 = pts[i + 1]
                if (x0 <= x < x1) or (x1 <= x < x0):
                    y = y0 + (y1 - y0) * (x - x0) / (x1 - x0)
                    top = y if top is None else min(top, y)
        if top is not None:
            xs.append(x)
            ys.append(top)
        x += step
    return xs, ys


def merlon_runs(polys, top_level=-8.0, min_width=26.0):
    """Contiguous columns whose top edge is at the merlon level."""
    xs, ys = wall_top_profile(polys)
    runs, start = [], None
    for x, y in zip(xs, ys):
        if y <= top_level:
            if start is None:
                start = x
        else:
            if start is not None and x - start >= min_width:
                runs.append((start, x))
            start = None
    if start is not None and xs[-1] - start >= min_width:
        runs.append((start, xs[-1]))
    return runs


def snow_caps(polys, depth=26.0, lumps=9):
    """A single drifted band whose top edge scallops over the battlements."""
    top, bottom = -14.0, -14.0 + 30.0
    pts = []
    x0, x1 = -304.0, 304.0
    for i in range(lumps):
        xa = x0 + (x1 - x0) * i / lumps
        xb = x0 + (x1 - x0) * (i + 1) / lumps
        for k in range(11):
            t = k / 10.0
            pts.append((xa + (xb - xa) * t, top - depth * math.sin(math.pi * t) ** 0.65))
    pts.append((x1, bottom))
    pts.append((x0, bottom))
    return [Path(pts)]


def snowflake(cx, cy, r, w=3.2):
    out = []
    for k in range(3):
        a = math.radians(60 * k)
        ux, uy = math.cos(a), math.sin(a)
        nx, ny = -uy, ux
        out.append(Path([(cx + ux * r + nx * w, cy + uy * r + ny * w),
                         (cx - ux * r + nx * w, cy - uy * r + ny * w),
                         (cx - ux * r - nx * w, cy - uy * r - ny * w),
                         (cx + ux * r - nx * w, cy + uy * r - ny * w)]))
    out.append(Circle(cx, cy, w * 1.5, steps=24))
    return out


def bead_ring(radius, step_deg, size):
    return [Circle(radius * math.cos(math.radians(a)), radius * math.sin(math.radians(a)), size)
            for a in range(0, 360, step_deg)]


def dot_field(spacing=68, r=6.0):
    dots = []
    for gy in range(-546, 547, spacing):
        for gx in range(-546, 547, spacing):
            dots.append(Circle(gx, gy, r, steps=20))
    return [Group(dots)]


def diagonal_band():
    """One bold diagonal sweep, the way P3 frames its subjects."""
    x0, y0, x1, y1 = -620.0, -210.0, 620.0, 150.0
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    nx, ny = -dy / length * 82.0, dx / length * 82.0
    return Path([(x0 + nx, y0 + ny), (x1 + nx, y1 + ny),
                 (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)])


def rasterise(paths, size, ss=4, band=192):
    """Non-zero winding fill, band by band.

    Non-zero rather than even-odd so overlapping decorations stack instead of
    cancelling, and band by band so a 4096^2 canvas never needs a second full
    boolean mask alive: memory stays at (band x S) per pass.
    """
    S = size * ss
    edges = []
    for path in paths:
        for poly in path.polygons():
            for i in range(len(poly) - 1):
                x0, y0 = poly[i][0] * ss, poly[i][1] * ss
                x1, y1 = poly[i + 1][0] * ss, poly[i + 1][1] * ss
                if y0 != y1:
                    edges.append((x0, y0, x1, y1))
    out = np.zeros((S, S), dtype=bool)
    if not edges:
        return out

    e = np.array(edges, dtype=np.float64)
    x0, y0, x1, y1 = e[:, 0], e[:, 1], e[:, 2], e[:, 3]
    lo = np.minimum(y0, y1)
    hi = np.maximum(y0, y1)
    slope = (x1 - x0) / (y1 - y0)
    wdir = np.where(y1 > y0, 1, -1)          # +1 downwards, -1 upwards

    order = np.argsort(lo)
    x0, y0, x1, lo, hi, slope, wdir = x0[order], y0[order], x1[order], lo[order], hi[order], slope[order], wdir[order]

    for r0 in range(0, S, band):
        rows = np.arange(r0, min(r0 + band, S)) + 0.5
        active = (lo[None, :] <= rows[:, None]) & (rows[:, None] < hi[None, :])
        if not active.any():
            continue
        with np.errstate(divide="ignore", invalid="ignore"):
            xs = x0[None, :] + (rows[:, None] - y0[None, :]) * slope[None, :]
        xs = np.where(active, xs, np.nan)
        ws = np.where(active, wdir[None, :], 0)
        idx = np.argsort(xs, axis=1)
        xs = np.take_along_axis(xs, idx, axis=1)
        ws = np.take_along_axis(ws, idx, axis=1)
        winding = np.cumsum(ws, axis=1)

        delta = np.zeros((len(rows), S + 1), dtype=np.int32)
        for i in range(xs.shape[1] - 1):
            on = winding[:, i] != 0
            if not on.any():
                continue
            a = np.clip(np.round(xs[on, i]).astype(np.int64), 0, S)
            b = np.clip(np.round(xs[on, i + 1]).astype(np.int64), 0, S)
            np.add.at(delta, (np.nonzero(on)[0], a), 1)
            np.add.at(delta, (np.nonzero(on)[0], b), -1)
        out[r0:r0 + len(rows)] = np.cumsum(delta[:, :S], axis=1) > 0
        del delta
    return out


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


HORN_A = (-150.0, -210.0)     # bell end of the horn axis
HORN_B = (273.0, 243.0)       # breech end
HORN_REACH = 145.0            # how far a crest polygon may stray from that axis


def _dist_to_axis(poly):
    ax, ay = HORN_A
    bx, by = HORN_B
    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    worst = 0.0
    for x, y in poly:
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (length * length)))
        px, py = ax + t * dx, ay + t * dy
        worst = max(worst, math.hypot(x - px, y - py))
    return worst


def star4(cx, cy, r, w=None):
    """Four-point sparkle, the cheap way to say "night sky"."""
    w = w if w is not None else r * 0.30
    return Path([(cx, cy - r), (cx + w, cy), (cx, cy + r), (cx - w, cy)])


def bow(cx=0.0, cy=R_OUT - 98.0):
    """Ribbon + holly, tied at the bottom of the wreath (red on green reads)."""
    paths = [
        # two loops
        Path([(cx - 6, cy), (cx - 92, cy - 34), (cx - 104, cy + 16), (cx - 30, cy + 22)]),
        Path([(cx + 6, cy), (cx + 92, cy - 34), (cx + 104, cy + 16), (cx + 30, cy + 22)]),
        # two tails
        Path([(cx - 14, cy + 16), (cx - 52, cy + 62), (cx - 30, cy + 70), (cx - 4, cy + 34)]),
        Path([(cx + 14, cy + 16), (cx + 52, cy + 62), (cx + 30, cy + 70), (cx + 4, cy + 34)]),
        Circle(cx, cy + 10, 20, steps=40),
    ]
    return paths


def holly(cx=0.0, cy=R_OUT - 98.0):
    """Three leaves fanned around the knot, plus berries."""
    leaves, berries = [], []
    for ang, ln in ((-148.0, 74.0), (-90.0, 62.0), (-32.0, 74.0)):
        a = math.radians(ang)
        dx, dy = math.cos(a), math.sin(a)
        nx, ny = -dy, dx
        tip = (cx + dx * ln, cy + dy * ln * 0.82)
        leaves.append(Path([(cx, cy),
                            (cx + dx * ln * 0.45 + nx * 22, cy + dy * ln * 0.45 + ny * 22),
                            tip,
                            (cx + dx * ln * 0.45 - nx * 22, cy + dy * ln * 0.45 - ny * 22)]))
    for ang in (-160.0, -20.0):
        a = math.radians(ang)
        berries.append(Circle(cx + math.cos(a) * 46, cy + math.sin(a) * 40, 12, steps=28))
    return leaves, berries


def gloss(r_mid=R_OUT - 22.0, half=5.0):
    """Two highlight arcs on the upper-left of a bauble."""
    return [ArcPath(r_mid + half, r_mid - half, -158.0, -128.0),
            ArcPath(r_mid + half, r_mid - half, -120.0, -100.0)]


def bauble_cap():
    """Gold hanger across the break, plus its loop."""
    return [Path([(-54.0, -414.0), (54.0, -414.0), (44.0, -470.0), (-44.0, -470.0)]),
            ArcPath(28.0, 16.0, 0.0, 360.0, offset=(CX, CY - 496.0))]


def christmas_sparkles():
    spots = [(-262.0, -172.0, 26.0), (280.0, -66.0, 20.0),
             (-214.0, 188.0, 18.0), (150.0, -290.0, 16.0)]
    return [star4(x, y, r) for x, y, r in spots]


def ellipse(cx, cy, rx, ry, steps=56):
    pts = [(cx + rx * math.cos(2 * math.pi * i / steps),
            cy + ry * math.sin(2 * math.pi * i / steps)) for i in range(steps)]
    return Path(pts)


def lantern(cx, cy, w=84.0, h=100.0):
    """Hanging lantern: body, two caps, a cord above and a tassel below."""
    paths = [ellipse(cx, cy, w / 2, h / 2),
             Path([(cx - w * 0.30, cy - h / 2 - 9), (cx + w * 0.30, cy - h / 2 - 9),
                   (cx + w * 0.30, cy - h / 2 + 5), (cx - w * 0.30, cy - h / 2 + 5)]),
             Path([(cx - w * 0.30, cy + h / 2 - 5), (cx + w * 0.30, cy + h / 2 - 5),
                   (cx + w * 0.30, cy + h / 2 + 9), (cx - w * 0.30, cy + h / 2 + 9)]),
             Path([(cx - 3.0, cy - h / 2 - 56.0), (cx + 3.0, cy - h / 2 - 56.0),
                   (cx + 3.0, cy - h / 2 - 8.0), (cx - 3.0, cy - h / 2 - 8.0)])]
    return paths


def tassel(cx, cy):
    return [Path([(cx - 5.0, cy), (cx + 5.0, cy), (cx + 5.0, cy + 44.0), (cx - 5.0, cy + 44.0)]),
            Path([(cx - 17.0, cy + 40.0), (cx + 17.0, cy + 40.0),
                  (cx + 10.0, cy + 92.0), (cx - 10.0, cy + 92.0)])]


def ingot(cx, cy, w=104.0, h=56.0):
    """Gold ingot (元宝): a boat with two upturned ends."""
    return Path([(cx - w, cy), (cx - w * 0.54, cy - h * 0.66), (cx, cy - h * 0.34),
                 (cx + w * 0.54, cy - h * 0.66), (cx + w, cy),
                 (cx + w * 0.58, cy + h * 0.70), (cx - w * 0.58, cy + h * 0.70)])


def firecracker(cx, cy, w=17.0, h=34.0, angle=0.0):
    """One cracker, optionally tilted."""
    a = math.radians(angle)
    ux, uy = math.cos(a), math.sin(a)
    nx, ny = -uy, ux
    pts = [(cx - nx * w / 2 - ux * h / 2, cy - ny * w / 2 - uy * h / 2),
           (cx + nx * w / 2 - ux * h / 2, cy + ny * w / 2 - uy * h / 2),
           (cx + nx * w / 2 + ux * h / 2, cy + ny * w / 2 + uy * h / 2),
           (cx - nx * w / 2 + ux * h / 2, cy - ny * w / 2 + uy * h / 2)]
    return Path(pts)


def lantern_pair(cx=0.0, cy=-318.0, spread=112.0, w=76.0, h=92.0):
    """Two lanterns hanging in the break of the ring."""
    out = []
    for sign in (-1.0, 1.0):
        x = cx + sign * spread
        body = lantern(x, cy, w=w, h=h)
        out += [body[3], body[1], body[2], body[0]]
        out += tassel(x, cy + h / 2 + 2)
    return out


def blossom(cx, cy, r=13.0, petals=5):
    """Plum blossom: five petals plus its own core (returned separately)."""
    out = []
    for i in range(petals):
        a = 2 * math.pi * i / petals - math.pi / 2
        out.append(Circle(cx + math.cos(a) * r * 1.05, cy + math.sin(a) * r * 1.05, r * 0.78, steps=28))
    return out, Circle(cx, cy, r * 0.46, steps=24)


def branch(pts, width=7.0):
    """A thin limb through the given points, drawn as capsules."""
    out = []
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        length = math.hypot(x1 - x0, y1 - y0)
        angle = math.degrees(math.atan2(y1 - y0, x1 - x0))
        out.append(firecracker(mx, my, w=width, h=length, angle=angle))
        out.append(Circle(x0, y0, width / 2, steps=20))
        out.append(Circle(x1, y1, width / 2, steps=20))
    return out


def star6(cx, cy, r, w=None):
    w = w if w is not None else r * 0.26
    out = []
    for k in range(3):
        a = math.radians(60 * k)
        ux, uy = math.cos(a), math.sin(a)
        nx, ny = -uy, ux
        out.append(Path([(cx + ux * r + nx * w, cy + uy * r + ny * w),
                         (cx - ux * r + nx * w, cy - uy * r + ny * w),
                         (cx - ux * r - nx * w, cy - uy * r - ny * w),
                         (cx + ux * r - nx * w, cy + uy * r - ny * w)]))
    return out


def crescent(cx, cy, r, cut_dx, cut_dy, cut_r):
    """Moon crescent: a disc with a second disc bitten out of it."""
    return [Circle(cx, cy, r, steps=64)]


def sun_disc(cx, cy, r, rays=10, ray_len=30.0, ray_w=5.0):
    out = [Circle(cx, cy, r, steps=56)]
    for i in range(rays):
        a = 2 * math.pi * i / rays
        out.append(firecracker(cx + math.cos(a) * (r + ray_len * 0.5),
                               cy + math.sin(a) * (r + ray_len * 0.5),
                               w=ray_w, h=ray_len, angle=math.degrees(a)))
    return out


def petal_ring(cx, cy, rx, ry, count=6, spread=58.0):
    """Lotus-ish fan of elongated petals."""
    out = []
    for i in range(count):
        a = -90.0 - spread + (2 * spread) * i / max(1, count - 1)
        out.append(Circle(cx + math.cos(math.radians(a - 90)) * 0, cy, 1, steps=3))
        t = math.radians(a)
        px = cx + math.cos(t) * ry * 0.9
        py = cy + math.sin(t) * ry * 0.9
        out.append(ellipse(px, py, rx, ry * 0.55, steps=40))
    return out


def leaf_star(cx, cy, r):
    """A maple-ish leaf: ten alternating radii."""
    pts = []
    for i in range(20):
        a = -math.pi / 2 + math.pi * 2 * i / 20
        rad = r if i % 2 == 0 else r * 0.48
        pts.append((cx + math.cos(a) * rad, cy + math.sin(a) * rad))
    return [Path(pts)]


def wheat(cx, cy, lean=0.0, h=90.0, grains=6):
    out = []
    tipx = cx + lean
    out.append(firecracker(cx, cy, w=6.0, h=h, angle=math.degrees(math.atan2(lean, -h)) + 90))
    for i in range(grains):
        t = i / max(1, grains - 1)
        gx = cx + lean * t
        gy = cy - h * t
        out.append(Circle(gx - 9, gy, 6.0, steps=20))
        out.append(Circle(gx + 9, gy, 6.0, steps=20))
    return out


def wave_arcs(cx, cy, width=150.0, rows=3):
    out = []
    for k in range(rows):
        y = cy + k * 26
        pts = []
        for i in range(13):
            t = i / 12.0
            pts.append((cx - width / 2 + width * t, y + 14 * math.sin(t * math.pi * 2)))
        out.append(Path(pts + [(cx + width / 2, y + 18), (cx - width / 2, y + 18)]))
    return out


def kite(cx, cy, r=62.0):
    body = Path([(cx, cy - r), (cx + r * 0.62, cy), (cx, cy + r), (cx - r * 0.62, cy)])
    bars = [firecracker(cx, cy - r * 0.55, w=5.0, h=r * 1.1, angle=90),
            firecracker(cx, cy, w=4.0, h=r * 1.24, angle=0)]
    tail = [firecracker(cx, cy + r * 1.35, w=4.0, h=r * 0.7, angle=90)]
    return [body] + bars + tail


def diamond_dot(cx, cy, r):
    return [Path([(cx, cy - r), (cx + r * 0.7, cy), (cx, cy + r), (cx - r * 0.7, cy)])]


def cny_layers(name, c):
    crest = load_crest()
    solid, holes = split_holes(crest)
    horn = [p for p in solid if _dist_to_axis(p.points) < HORN_REACH]
    wall = [p for p in solid if p not in horn]
    variant = name.split("-")[-1]
    out = [(wall, c["crest"])]

    out.append(([accent_ring()], c["accent"]))
    out.append(([ring()], c["ring"]))
    out.append((horn, c["crest"]))

    if variant == "c":
        out.append((lantern_pair(cy=-330.0, spread=150.0, w=66.0, h=80.0), c["gold"]))
    elif variant == "d":
        limb = branch([(30.0, -268.0), (118.0, -236.0), (212.0, -198.0), (298.0, -148.0)], width=9.0)
        limb += branch([(146.0, -228.0), (196.0, -290.0)], width=8.0)
        limb += branch([(212.0, -198.0), (268.0, -206.0)], width=7.0)
        out.append((limb, c["gold"]))
        petals, cores = [], []
        for fx, fy, fr in ((116.0, -236.0, 16.0), (212.0, -198.0, 14.0),
                           (296.0, -150.0, 12.0), (196.0, -292.0, 11.0),
                           (268.0, -206.0, 10.0)):
            pl, core = blossom(fx, fy, fr)
            petals += pl
            cores.append(core)
        out.append((petals, c["crest"]))
        out.append((cores, c["accent"]))
        pl, core = blossom(-266.0, -180.0, 13.0)
        out.append((pl, c["crest"]))
        out.append(([core], c["accent"]))
    elif variant == "a":
        # lantern hanging in the break, ingot resting on the ring below
        body = lantern(0.0, -330.0, w=92.0, h=112.0)
        out.append(([body[3], body[1], body[2]], c["gold"]))     # cord + both caps
        out.append(([body[0]], c["crest"]))                      # paper-cut body
        out.append((tassel(0.0, -330.0 + 58.0), c["gold"]))

    else:

        out.append(([star4(0.0, -388.0, 34.0, 10.0),
                     star4(-246.0, -164.0, 24.0, 7.0), star4(246.0, -150.0, 20.0, 6.0),
                     star4(-232.0, 168.0, 20.0, 6.0), star4(238.0, 178.0, 22.0, 7.0)], c["gold"]))

    if holes:
        out.append((holes, c["plate"]))
    return out


def noel_layers(name, c):
    crest = load_crest()
    solid, holes = split_holes(crest)
    horn = [p for p in solid if _dist_to_axis(p.points) < HORN_REACH]
    wall = [p for p in solid if p not in horn]
    variant = name.split("-")[-1] if "-" in name else "a"
    out = [(wall, c["crest"])]

    if variant == "c":
        out.append((snow_caps(wall), c["snow"]))

    out.append(([accent_ring()], c["accent"]))
    out.append(([ring()], c["ring"]))

    if variant == "c":
        out.append((lantern_pair(cy=-330.0, spread=150.0, w=66.0, h=80.0), c["gold"]))
    elif variant == "d":
        limb = branch([(30.0, -268.0), (118.0, -236.0), (212.0, -198.0), (298.0, -148.0)], width=9.0)
        limb += branch([(146.0, -228.0), (196.0, -290.0)], width=8.0)
        limb += branch([(212.0, -198.0), (268.0, -206.0)], width=7.0)
        out.append((limb, c["gold"]))
        petals, cores = [], []
        for fx, fy, fr in ((116.0, -236.0, 16.0), (212.0, -198.0, 14.0),
                           (296.0, -150.0, 12.0), (196.0, -292.0, 11.0),
                           (268.0, -206.0, 10.0)):
            pl, core = blossom(fx, fy, fr)
            petals += pl
            cores.append(core)
        out.append((petals, c["crest"]))
        out.append((cores, c["accent"]))
        pl, core = blossom(-266.0, -180.0, 13.0)
        out.append((pl, c["crest"]))
        out.append(([core], c["accent"]))
    elif variant == "a":
        out.append((bead_ring(R_OUT - 22.0, 45, 13.0), c["berry"]))
        leaves, berries = holly()
        out.append((leaves, c["leaf"]))
        out.append((bow(), c["berry"]))
        out.append((berries, c["berry"]))
    elif variant == "b":
        out.append((gloss(), c["gloss"]))
        out.append((bauble_cap(), c["cap"]))
    else:
        out.append((christmas_sparkles(), c["star"]))
        out.append(([star4(0.0, -388.0, 30.0, 9.0)], c["accent"]))

    out.append((horn, c["crest"]))
    if holes:
        out.append((holes, c["plate"]))
    return out


def mix(hex_a, hex_b, t):
    a = hex_rgb(hex_a); b = hex_rgb(hex_b)
    return "#%02x%02x%02x" % tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def _lcg(seed):
    x = seed & 0x7fffffff
    def nxt():
        nonlocal x
        x = (1103515245 * x + 12345) & 0x7fffffff
        return x / 0x7fffffff
    return nxt


def scatter_petals(count, colour_size=(10.0, 16.0), r_in=120.0, r_max=296.0, seed=7):
    """Deterministic scatter of little leaves/petals over the field."""
    rnd = _lcg(seed)
    out = []
    for _ in range(count):
        a = rnd() * 2 * math.pi
        rr = r_in + (r_max - r_in) * math.sqrt(rnd())
        cx, cy = math.cos(a) * rr, math.sin(a) * rr
        w = colour_size[0] * (0.75 + rnd() * 0.7)
        h = colour_size[1] * (0.75 + rnd() * 0.7)
        rot = rnd() * math.pi
        ca, sa = math.cos(rot), math.sin(rot)
        pts = []
        for k in range(18):
            t = 2 * math.pi * k / 18
            ex, ey = math.cos(t) * w, math.sin(t) * h
            pts.append((cx + ex * ca - ey * sa, cy + ex * sa + ey * ca))
        out.append(Path(pts))
    return out


def rays(count=14, inner=112.0, outer=326.0, half_deg=5.0):
    out = []
    for i in range(count):
        a0 = 360.0 * i / count
        out.append(Path([_polar(inner, a0 - half_deg), _polar(outer, a0 - 1.4),
                         _polar(outer, a0 + 1.4), _polar(inner, a0 + half_deg)]))
    return out


def band(y, height, colour_bottom=None, x=380.0):
    return [Path([(-x, y), (x, y), (x, y + height), (-x, y + height)])]


def falling(count, r_min=140.0, r_max=296.0, size=26.0, seed=13):
    """Scattered maple-ish leaves."""
    rnd = _lcg(seed)
    out = []
    for _ in range(count):
        a = rnd() * 2 * math.pi
        rr = r_min + (r_max - r_min) * math.sqrt(rnd())
        cx, cy = math.cos(a) * rr, math.sin(a) * rr
        r = size * (0.7 + rnd() * 0.55)
        out += leaf_star(cx, cy, r)
    return out


def snowfall(count, seed=23):
    rnd = _lcg(seed)
    out = []
    for _ in range(count):
        a = rnd() * 2 * math.pi
        rr = 90.0 + 210.0 * math.sqrt(rnd())
        cx, cy = math.cos(a) * rr, math.sin(a) * rr
        r = 10.0 + rnd() * 18.0
        out += star6(cx, cy, r, w=r * 0.24)
    return out


def season_layers(name, c):
    crest = load_crest()
    solid, holes = split_holes(crest)
    horn = [p for p in solid if _dist_to_axis(p.points) < HORN_REACH]
    wall = [p for p in solid if p not in horn]
    motif = c["motif"]
    deco = c["deco"]

    field = c.get("field", "")
    tint = mix(c["plate"], "#ffffff", 0.15)
    out = []
    if field:
        out.append(([Circle(0.0, 0.0, 366.0, steps=140)], tint))
    if field == "rays":
        out.append((rays(), mix(c["plate"], c["deco"], 0.26)))
    if field == "rays_strong":
        out.append((rays(18, 108.0, 322.0, 7.0), mix(c["plate"], c["deco"], 0.38)))
        out.append(([Circle(176.0, -196.0, 96.0, steps=96)], mix(c["deco"], c["plate"], 0.55)))
    if field == "petals_pink":
        out.append((scatter_petals(18, (11.0, 18.0), seed=5), mix(c["deco"], c["plate"], 0.20)))
    if field == "petals_green":
        out.append((scatter_petals(16, (10.0, 17.0), seed=9), mix(c["deco"], c["plate"], 0.30)))
    if field == "clouds":
        out.append((scatter_petals(7, (30.0, 14.0), seed=3), mix(c["deco"], c["plate"], 0.25)))
    if field == "sea":
        out.extend((wave_arcs(0.0, -268.0 + i * 74.0, width=520.0, rows=1),
                    mix(c["deco"], c["plate"], 0.30)) for i in range(3))
    if field == "lily":
        out.append(([ellipse(-196.0, -216.0, 48.0, 31.0, steps=48),
                     ellipse(-104.0, -286.0, 40.0, 25.0, steps=48),
                     ellipse(48.0, -306.0, 44.0, 28.0, steps=48)], mix(c["deco"], c["plate"], 0.45)))
    if field == "leaves":
        out.append((falling(14, size=30.0), mix(c["deco"], c["plate"], 0.30)))
    if field == "wheatrows":
        out.append(([firecracker(-200.0 + i * 25.0, 232.0, w=8.0, h=132.0, angle=90) for i in range(17)],
                    mix(c["deco"], c["plate"], 0.35)))
    if field == "night":
        out.append(([Circle(168.0, -206.0, 104.0, steps=120)], mix(c["deco"], c["plate"], 0.40)))
        out.append((snowfall(16, seed=31), mix(c["deco"], c["plate"], 0.30)))
    if field == "snowfall":
        out.append((snowfall(18, seed=41), mix(c["deco"], c["plate"], 0.22)))
    if field == "shards":
        out.append((snowfall(12, seed=53), mix(c["deco"], c["plate"], 0.30)))

    out.append((wall, c["crest"]))
    if motif == "snow":
        out.append((snow_caps(wall), deco))

    out.append(([accent_ring()], c["accent"]))
    out.append(([ring()], c["ring"]))

    if motif == "moon":
        # crescent: gold disc, then a plate-coloured disc biting into it
        out.append(([Circle(196.0, -214.0, 96.0, steps=96)], deco))
        out.append(([Circle(232.0, -232.0, 84.0, steps=96)], c["plate"]))
        out.append((star6(150.0, -300.0, 16.0) + star6(268.0, -140.0, 12.0), deco))
    elif motif == "sakura":
        limb = branch([(56.0, -276.0), (150.0, -246.0), (248.0, -206.0), (306.0, -150.0)], width=7.0)
        limb += branch([(168.0, -240.0), (206.0, -300.0)], width=6.0)
        out.append((limb, c.get("stem", c["crest"])))
        petals, cores = [], []
        for fx, fy, fr in ((152.0, -246.0, 16.0), (248.0, -206.0, 14.0),
                           (304.0, -152.0, 11.0), (206.0, -300.0, 11.0)):
            pl, core = blossom(fx, fy, fr)
            petals += pl
            cores.append(core)
        out.append((petals, deco))
        out.append((cores, c["accent"]))
    elif motif == "bud":
        out.append(([ellipse(150.0, -250.0, 21.0, 36.0, steps=44),
                     ellipse(232.0, -206.0, 17.0, 30.0, steps=44),
                     ellipse(296.0, -148.0, 13.0, 23.0, steps=44),
                     ellipse(108.0, -300.0, 12.0, 21.0, steps=40)], deco))
        out.append((branch([(96.0, -320.0), (196.0, -248.0), (300.0, -150.0)], width=8.0), c.get("stem", c["crest"])))
    elif motif == "kite":
        out.append((kite(196.0, -232.0, r=64.0), deco))
        out.append((branch([(196.0, -160.0), (150.0, -96.0)], width=4.0), c.get("stem", c["crest"])))
    elif motif == "wave":
        out.append((wave_arcs(196.0, -268.0, width=190.0, rows=3), deco))
        out.append((wave_arcs(150.0, -196.0, width=120.0, rows=2), deco))
    elif motif == "sun":
        out.append((sun_disc(214.0, -206.0, 56.0), deco))
    elif motif == "lotus":
        out.append((petal_ring(196.0, -214.0, 17.0, 44.0, count=6), deco))
        out.append((branch([(196.0, -170.0), (196.0, -96.0)], width=6.0), c.get("stem", c["crest"])))
    elif motif == "maple":
        out.append((leaf_star(206.0, -204.0, 78.0), deco))
        out.append((branch([(206.0, -126.0), (170.0, -70.0)], width=7.0), c.get("stem", c["crest"])))
    elif motif == "wheat":
        for i, (wx, lean) in enumerate(((150.0, -14.0), (200.0, 4.0), (252.0, 20.0))):
            out.append((wheat(wx, -104.0, lean=lean, h=150.0), deco))
    elif motif == "frost":
        out.append((star6(180.0, -244.0, 40.0, w=10.0) + star6(272.0, -168.0, 28.0, w=7.0)
                    + star6(112.0, -178.0, 20.0, w=5.0) + star6(214.0, -300.0, 18.0, w=4.0), deco))
    elif motif == "crystal":
        out.append((star6(196.0, -212.0, 74.0, w=17.0), deco))
        out.append((star6(112.0, -260.0, 24.0, w=7.0) + star6(286.0, -140.0, 20.0, w=6.0), deco))

    out.append((horn, c["crest"]))
    if holes:
        out.append((holes, c["plate"]))
    return out


def style_layers(name):
    c = STYLES[name]
    if name.startswith("noel"):
        return c, noel_layers(name, c)
    if name.startswith("cny"):
        return c, cny_layers(name, c)
    if name.startswith(("spr", "sum", "aut", "win")):
        return c, season_layers(name, c)

    crest = load_crest()
    solid, holes = split_holes(crest)
    horn = [p for p in solid if _dist_to_axis(p.points) < HORN_REACH]
    wall = [p for p in solid if p not in horn]
    out = []

    if name == "p3r":
        out.append((dot_field(), c["dots"]))
        out.append(([diagonal_band()], c["band"]))
        out.append(([Group([moved(p, 11, 13) for p in solid])], c["shadow"]))

    out.append((wall, c["ink"]))
    out.append(([accent_ring()], c["accent"]))
    out.append((horn, c["ink"]))
    out.append(([ring()], c["ink"]))

    if holes:
        out.append((holes, c["plate"]))
    return c, out


def write_svg(out_path, colours, layer_list):
    body = ['<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" '
            'viewBox="0 0 1024 1024">',
            '  <rect width="1024" height="1024" fill="%s"/>' % colours["plate"]]
    for paths, fill in layer_list:
        for one in paths:
            body.append('  <path fill="%s" fill-rule="evenodd" d="%s"/>' % (fill, one.d()))
    body.append("</svg>\n")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(body))


def write_png(out_path, colours, layer_list, size=SIZE, ss=int(os.environ.get("ICON_SS", "4"))):
    """Composite at full size with coverage, never holding a 4096^2 RGB canvas.

    Peak memory is one (S x S) boolean mask plus two (size x size) float buffers
    (~30 MB at ss=4) instead of a 50 MB RGB canvas plus temporaries (~160 MB).
    """
    acc = np.zeros((size, size, 3), dtype=np.float32)
    acc[:, :] = hex_rgb(colours["plate"])

    for paths, fill in layer_list:
        mask = rasterise(paths, size, ss)                 # (S, S) bool
        cov = mask.reshape(size, ss, size, ss).mean(axis=(1, 3)).astype(np.float32)
        del mask
        col = np.array(hex_rgb(fill), dtype=np.float32)
        acc *= (1.0 - cov)[:, :, None]
        acc += cov[:, :, None] * col[None, None, :]
        del cov

    img = Image.fromarray(np.clip(acc, 0, 255).astype(np.uint8), "RGB")
    img.save(out_path, "PNG", optimize=True)
    return img


STYLE_SCRIPTS = {"noel": "icon-style-noel.py", "p3r": "icon-style-p3r.py"}


def run_style_script(name):
    """A style may live in its own script beside this one; run it if so."""
    script = os.path.join(ROOT, "tools", STYLE_SCRIPTS.get(name, ""))
    if not os.path.exists(script):
        print("%-9s (no script: %s)" % (name, STYLE_SCRIPTS.get(name)))
        return False
    import runpy
    try:
        runpy.run_path(script, run_name="__main__")
    except SystemExit as exc:          # a style script must not kill the loop
        if exc.code not in (0, None):
            print("%-9s script exited with %s" % (name, exc.code))
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--style", default="all", choices=list(STYLES) + ["all"])
    ap.add_argument("--palette", dest="style_old", help=argparse.SUPPRESS)
    args = ap.parse_args()
    style = args.style_old or args.style
    names = list(STYLES) if style == "all" else [style]
    for name in names:
        if name in STYLE_SCRIPTS and run_style_script(name):
            continue
        colours, layer_list = style_layers(name)
        svg = os.path.join(ROOT, "build", "icon-%s.svg" % name)
        png = os.path.join(ROOT, "build", "icon-%s.png" % name)
        write_svg(svg, colours, layer_list)
        img = write_png(png, colours, layer_list)
        print("%-9s %-12s %dx%d  %s" % (name, STYLES[name]["label"], img.size[0],
                                        img.size[1], os.path.basename(png)))


if __name__ == "__main__":
    main()
