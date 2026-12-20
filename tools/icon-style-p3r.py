#!/usr/bin/env python3
"""Master icon, Persona 3 Reload idiom, for the "Crest and Horn" mark.

The mark is fixed geometry shared with tools/icon-vector.py (read only here):

  * ring          annulus 376..418, 4.6 deg break at the top, the inner edge
                  stopping 1.0 deg later, so the break is stepped;
  * accent ring   circle r=344, stroke 12 (drawn as an annulus);
  * crest         the 9 closed polygons of build/icon-crest.json, authored in
                  ring units (ring outer radius 418, origin at the centre).
                  Polygon 1 is the negative-area bell bore.

This script only adds decoration and colour:

  * a halftone dot grid on the plate (behind everything but the plate);
  * one 30 deg slab, a step lighter than the plate, crossing the background;
  * a hard print shadow: the crest stamped once in near-black, offset 12,13,
    then the crest again in its own colour -- the misregistered double image.

The plate, the dot grid and the slab are painted first and the crest is painted
over them, so no decoration ever crosses the mark.  Flat colour only: no
gradient, no glow, no text.

Outputs

  build/icon-p3r.svg      1024 viewBox, same geometry, editable source
  build/icon-p3r.png      1024 raster of that geometry (SSAA 4x)
  tmp/icon-p3r/*.png      previews, contact sheet (with --check)
  tmp/icon-p3r/check.log  the same numbers the check prints

Usage

  python tools/icon-style-p3r.py                 # render the master
  python tools/icon-style-p3r.py --check         # render + self-check + previews

Tuning knobs are the constants below; every one of them is decoration except
the geometry block, which must stay identical to tools/icon-vector.py.
"""

import argparse
import json
import math
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREST_JSON = os.path.join(ROOT, "build", "icon-crest.json")
MERIDIAN_PNG = os.path.join(ROOT, "build", "icon-meridian.png")
OUT_PNG = os.path.join(ROOT, "build", "icon-p3r.png")
OUT_SVG = os.path.join(ROOT, "build", "icon-p3r.svg")
TMP = os.path.join(ROOT, "tmp", "icon-p3r")

# ---------------------------------------------------------------- geometry --
# Identical to tools/icon-vector.py.  Do not touch: the mark is fixed.
SIZE = 1024
CX = CY = 512.0
SS = 4                       # supersampling factor

R_OUT = 418.0                # ring outer radius
R_IN = 376.0                 # ring inner radius
GAP = 4.6                    # half-width of the break at the top, degrees
CAP_STEP = 1.0               # inner edge stops this much later -> stepped break

R_ACCENT = 344.0             # thin ring radius (centre of the stroke)
T_ACCENT = 12.0              # thin ring stroke width

HORN_A = (-150.0, -210.0)    # bell end of the horn axis
HORN_B = (273.0, 243.0)      # breech end
HORN_REACH = 145.0           # a crest polygon closer than this to that axis is horn

# ---------------------------------------------------------------- palette ---
PLATE = "#0A1A4F"            # P3 deep blue, the ground
INK = "#F2F7FF"              # near white: ring, battlement, horn
ACCENT = "#4FB8F0"           # P3 bright blue, the thin ring
SHADOW = "#04102B"           # hard print shadow
DOTS = "#1A3A86"             # halftone ink
BAND = "#1B3F96"             # the 30 deg slab

# ------------------------------------------------------------- decoration ---
SHADOW_DX = 12.0             # print offset, the brief allows 10..14
SHADOW_DY = 13.0

DOT_SPACING = 72.0           # brief allows 64..72
DOT_RADIUS = 6.5             # brief allows 5..7

BAND_ANGLE = 30.0            # degrees, y grows down
BAND_WIDTH = 160.0           # brief allows 140..180
BAND_CENTRE = (0.0, -40.0)   # a point the slab's midline passes through

CUT_TICKS = False            # optional cyan cut ticks at the break; off by design


# ------------------------------------------------------------------ paths ---
def _polar(r, deg):
    a = math.radians(deg)
    return (r * math.cos(a), r * math.sin(a))


def _closed(pts):
    """Closed point list, first point repeated at the end.

    Forgetting this is the trap: the scanline rasteriser walks segments only,
    so an unclosed contour loses its last edge and a circle comes out as a
    crescent, a dot as a bar.
    """
    if len(pts) < 3:
        raise ValueError("a contour needs at least 3 points")
    if pts[0] != pts[-1]:
        return list(pts) + [pts[0]]
    return list(pts)


class Path:
    """Closed contour of straight segments, in local units (origin = centre)."""

    def __init__(self, points):
        self.points = _closed([(float(x), float(y)) for x, y in points])

    def d(self, ox=CX, oy=CY):
        head = "M%.2f,%.2f" % (self.points[0][0] + ox, self.points[0][1] + oy)
        body = "".join("L%.2f,%.2f" % (x + ox, y + oy) for x, y in self.points[1:-1])
        return head + body + "Z"

    def canvas(self):
        return [(x + CX, y + CY) for x, y in self.points]


class ArcPath(Path):
    """Annular sector: two circular arcs joined by two straight caps."""

    def __init__(self, r_out, r_in, a0, a1, cap_step=0.0):
        self.r_out, self.r_in, self.a0, self.a1 = r_out, r_in, a0, a1
        self.cap_step = cap_step

    def _segments(self):
        return [("M", _polar(self.r_out, self.a0)),
                ("A", (self.r_out, self.a0, self.a1)),
                ("L", _polar(self.r_in, self.a1 + self.cap_step)),
                ("A", (self.r_in, self.a1 + self.cap_step, self.a0 + self.cap_step)),
                ("L", _polar(self.r_out, self.a0))]

    def d(self, ox=CX, oy=CY):
        out = []
        for kind, data in self._segments():
            if kind in ("M", "L"):
                out.append("%s%.2f,%.2f" % (kind, data[0] + ox, data[1] + oy))
            else:
                r, a0, a1 = data
                # Split every arc into pieces under 180 deg: an SVG arc whose
                # end point equals its start point (a full circle, or exactly
                # 360 deg) is dropped by the spec, which silently loses rings.
                span = a1 - a0
                n = max(1, int(math.ceil(abs(span) / 179.0)))
                for k in range(n):
                    b0 = a0 + span * k / n
                    b1 = a0 + span * (k + 1) / n
                    x1 = r * math.cos(math.radians(b1))
                    y1 = r * math.sin(math.radians(b1))
                    sweep = 1 if b1 > b0 else 0
                    out.append("A%.2f,%.2f 0 0 %d %.2f,%.2f"
                               % (r, r, sweep, x1 + ox, y1 + oy))
        return "".join(out) + "Z"

    @property
    def points(self):
        """Polyline approximation, 1.5 deg per step (sagitta < 0.05 px)."""
        pts = []
        for kind, data in self._segments()[:4]:
            if kind in ("M", "L"):
                pts.append(data)
            else:
                r, a0, a1 = data
                span = a1 - a0
                n = max(2, int(abs(span) / 1.5))
                for i in range(1, n + 1):
                    pts.append(_polar(r, a0 + span * i / n))
        return _closed(pts)

    def canvas(self):
        return [(x + CX, y + CY) for x, y in self.points]


def moved(path, dx, dy):
    return Path([(x + dx, y + dy) for x, y in path.points[:-1]])


def ring():
    return ArcPath(R_OUT, R_IN, -90.0 + GAP, 270.0 - GAP, CAP_STEP)


def accent_ring():
    return ArcPath(R_ACCENT + T_ACCENT / 2.0, R_ACCENT - T_ACCENT / 2.0, 0.0, 360.0)


# ------------------------------------------------------------------ crest ---
def _area(pts):
    s = 0.0
    for i in range(len(pts) - 1):
        s += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return s / 2.0


def inside(pt, poly):
    """Ray casting against a closed contour."""
    x, y = pt
    hit = False
    for i in range(len(poly) - 1):
        x0, y0 = poly[i]
        x1, y1 = poly[i + 1]
        if (y0 > y) != (y1 > y):
            xin = (x1 - x0) * (y - y0) / (y1 - y0) + x0
            if x < xin:
                hit = not hit
    return hit


def load_crest():
    with open(CREST_JSON, encoding="utf-8") as f:
        data = json.load(f)
    return [Path(poly) for poly in data["polygons"]]


def split_holes(paths):
    """The bell bore is a negative contour sitting inside the horn's bell."""
    polys = [p.points for p in paths]
    solid, holes = [], []
    for i, poly in enumerate(polys):
        cx = sum(x for x, _ in poly) / len(poly)
        cy = sum(y for _, y in poly) / len(poly)
        area_i = abs(_area(poly))
        nested = False
        for j, other in enumerate(polys):
            if i == j or abs(_area(other)) <= area_i:
                continue
            if inside((cx, cy), other):
                nested = True
                break
        (holes if nested else solid).append(paths[i])
    return solid, holes


def _dist_to_axis(poly):
    ax, ay = HORN_A
    bx, by = HORN_B
    dx, dy = bx - ax, by - ay
    ll = dx * dx + dy * dy
    worst = 0.0
    for x, y in poly:
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / ll))
        worst = max(worst, math.hypot(x - (ax + t * dx), y - (ay + t * dy)))
    return worst


def split_crest():
    """(wall, horn, holes) -- the three groups the paint order needs."""
    solid, holes = split_holes(load_crest())
    horn, wall = [], []
    for p in solid:
        (horn if _dist_to_axis(p.points) < HORN_REACH else wall).append(p)
    return wall, horn, holes


# ------------------------------------------------------------- decoration ---
def dot_centres(spacing=None):
    """Square grid centred on the mark, wide enough to reach the corners."""
    spacing = DOT_SPACING if spacing is None else spacing
    n = int(math.ceil((SIZE / 2.0) / spacing))
    axis = [i * spacing for i in range(-n, n + 1)]
    return [(x, y) for y in axis for x in axis]


def band_poly(angle=None, width=None, centre=None):
    angle = BAND_ANGLE if angle is None else angle
    width = BAND_WIDTH if width is None else width
    centre = BAND_CENTRE if centre is None else centre
    a = math.radians(angle)
    ux, uy = math.cos(a), math.sin(a)
    nx, ny = -uy, ux
    cx, cy = centre
    half = width / 2.0
    reach = 1400.0                      # long enough to leave the canvas
    p0 = (cx - ux * reach, cy - uy * reach)
    p1 = (cx + ux * reach, cy + uy * reach)
    return Path([(p0[0] + nx * half, p0[1] + ny * half),
                 (p1[0] + nx * half, p1[1] + ny * half),
                 (p1[0] - nx * half, p1[1] - ny * half),
                 (p0[0] - nx * half, p0[1] - ny * half)])


def cut_ticks(width=6.0):
    """Optional: a thin cyan bar flush on each cut face of the break."""
    a0 = -90.0 + GAP
    a1 = 270.0 - GAP
    out = []
    for ang, sign in ((a0, -1.0), (a1, 1.0)):
        ar = math.radians(ang)
        cx, cy = math.cos(ar) * (R_IN + R_OUT) / 2.0, math.sin(ar) * (R_IN + R_OUT) / 2.0
        length = R_OUT - R_IN                      # flush with the annulus
        ux, uy = math.cos(ar), math.sin(ar)      # along the cut face
        nx, ny = -uy, ux
        half_w = (width / 2.0) * sign
        out.append(Path([(cx - nx * half_w, cy - ny * half_w),
                         (cx + nx * half_w, cy + ny * half_w),
                         (cx + nx * half_w + ux * length / 2.0,
                          cy + ny * half_w + uy * length / 2.0),
                         (cx - nx * half_w + ux * length / 2.0,
                          cy - ny * half_w + uy * length / 2.0)]))
    return out


def layers():
    """Paint order, bottom to top.  Every entry is (kind, items, fill)."""
    wall, horn, holes = split_crest()
    solid = wall + horn
    out = [("discs", dot_centres(), DOTS),
           ("polys", [band_poly()], BAND),
           ("polys", [moved(p, SHADOW_DX, SHADOW_DY) for p in solid], SHADOW),
           ("polys", wall, INK),
           ("arcs", [accent_ring()], ACCENT),
           ("polys", horn, INK),
           ("arcs", [ring()], INK)]
    if CUT_TICKS:
        out.append(("polys", cut_ticks(), ACCENT))
    out.append(("polys", holes, PLATE))
    return out


def hex_rgb(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


# ------------------------------------------------------------- rasteriser ---
def raster_parity(polys, size=SIZE, ss=SS):
    """Even-odd scanline fill of the given closed polygons, combined.

    Polygons in one call cancel where they overlap; separate calls do not, which
    is why the shapes are grouped by role and OR-ed by the caller.
    """
    S = size * ss
    edges = []
    for poly in polys:
        pts = poly if poly[0] == poly[-1] else list(poly) + [poly[0]]
        for i in range(len(pts) - 1):
            x0, y0 = pts[i][0] * ss, pts[i][1] * ss
            x1, y1 = pts[i + 1][0] * ss, pts[i + 1][1] * ss
            if y0 != y1:
                edges.append((x0, y0, x1, y1))
    if not edges:
        return np.zeros((S, S), dtype=bool)

    e = np.asarray(edges, dtype=np.float64)
    x0, y0, x1, y1 = e[:, 0], e[:, 1], e[:, 2], e[:, 3]
    ymin = np.minimum(y0, y1)
    ymax = np.maximum(y0, y1)
    rows = np.arange(S) + 0.5
    span = (x1 - x0) / (y1 - y0)

    out = np.zeros((S, S), dtype=bool)
    for r0 in range(0, S, 256):
        rr = rows[r0:r0 + 256]
        hit = (ymin[None, :] <= rr[:, None]) & (rr[:, None] < ymax[None, :])
        xs = x0[None, :] + (rr[:, None] - y0[None, :]) * span[None, :]
        xs = np.where(hit, xs, np.nan)
        xs.sort(axis=1)
        fill = np.zeros((len(rr), S), dtype=np.int32)
        for i in range(0, xs.shape[1] - 1, 2):
            a, b = xs[:, i], xs[:, i + 1]
            ok = ~np.isnan(a) & ~np.isnan(b)
            if not ok.any():
                continue
            yy = np.nonzero(ok)[0]
            ai = np.clip(np.round(a[ok]).astype(np.int64), 0, S - 1)
            bi = np.clip(np.round(b[ok]).astype(np.int64), 0, S - 1)
            np.add.at(fill, (yy, ai), 1)
            np.add.at(fill, (yy, bi), -1)
        out[r0:r0 + 256] = np.cumsum(fill, axis=1) > 0
    return out


def mask_of(polys, size=SIZE, ss=SS):
    """Union of per-contour parity fills: overlapping shapes stay solid."""
    out = None
    for poly in polys:
        m = raster_parity([poly], size, ss)
        out = m if out is None else (out | m)
    return out


def mask_discs(centres, radius, size=SIZE, ss=SS):
    """Analytic discs, so a dot is round at every size (SVG uses <circle>)."""
    S = size * ss
    out = np.zeros((S, S), dtype=bool)
    r = radius * ss
    for lx, ly in centres:
        px, py = (lx + CX) * ss, (ly + CY) * ss
        x0 = max(0, int(math.floor(px - r)) - 1)
        x1 = min(S, int(math.ceil(px + r)) + 1)
        y0 = max(0, int(math.floor(py - r)) - 1)
        y1 = min(S, int(math.ceil(py + r)) + 1)
        if x0 >= x1 or y0 >= y1:
            continue
        ys = np.arange(y0, y1) + 0.5
        xs = np.arange(x0, x1) + 0.5
        dist = (xs[None, :] - px) ** 2 + (ys[:, None] - py) ** 2
        out[y0:y1, x0:x1] |= dist <= r * r
    return out


def compose(size=SIZE, ss=SS):
    """Render the icon; returns (PIL image, per-layer coverage at full res)."""
    S = size * ss
    canvas = np.empty((S, S, 3), dtype=np.uint8)
    canvas[:, :] = hex_rgb(PLATE)
    traced = {}
    for kind, items, fill in layers():
        if kind == "discs":
            mask = mask_discs(items, DOT_RADIUS, size, ss)
        elif kind == "arcs":
            mask = mask_of([a.canvas() for a in items], size, ss)
        else:
            mask = mask_of([p.canvas() for p in items], size, ss)
        canvas[mask] = hex_rgb(fill)
        traced[fill] = traced.get(fill, np.zeros((S, S), dtype=bool)) | mask
    img = Image.fromarray(canvas, "RGB").resize((size, size), Image.Resampling.BOX)
    return img, traced


# ------------------------------------------------------------------- svg ----
def write_svg(path):
    wall, horn, holes = split_crest()
    solid = wall + horn
    body = ['<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" '
            'viewBox="0 0 %d %d">' % (SIZE, SIZE, SIZE, SIZE),
            '  <title>Crest and Horn, P3R style</title>',
            '  <desc>Ring and crest are fixed geometry; the halftone grid, the '
            '30 deg slab and the hard offset shadow are decoration.</desc>',
            '  <rect width="%d" height="%d" fill="%s"/>' % (SIZE, SIZE, PLATE),
            '  <g fill="%s">' % DOTS]
    for lx, ly in dot_centres():
        body.append('    <circle cx="%.2f" cy="%.2f" r="%.2f"/>'
                    % (lx + CX, ly + CY, DOT_RADIUS))
    body.append('  </g>')
    body.append('  <path fill="%s" d="%s"/>' % (BAND, band_poly().d()))

    def group(paths, fill, indent="  "):
        out = []
        for one in paths:
            out.append('%s<path fill="%s" d="%s"/>' % (indent, fill, one.d()))
        return out

    body += group([moved(p, SHADOW_DX, SHADOW_DY) for p in solid], SHADOW)
    body += group(wall, INK)
    body.append('  <path fill="%s" fill-rule="evenodd" d="%s"/>'
                % (ACCENT, accent_ring().d()))
    body += group(horn, INK)
    body.append('  <path fill="%s" fill-rule="evenodd" d="%s"/>' % (INK, ring().d()))
    if CUT_TICKS:
        body += group(cut_ticks(), ACCENT)
    body += group(holes, PLATE)
    body.append("</svg>")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(body) + "\n")


# ------------------------------------------------------------------ check ---
LUM = np.array([0.2126, 0.7152, 0.0722])


def crossings(lum_row, thresh=120.0):
    """Every subpixel x where the row crosses `thresh`, as (x, rising)."""
    bright = (lum_row > thresh).astype(np.int8)
    out = []
    for i in np.nonzero(np.diff(bright))[0]:
        a, b = float(lum_row[i]), float(lum_row[i + 1])
        t = 0.5 if a == b else (thresh - a) / (b - a)
        out.append((i + 0.5 + t, bool(bright[i + 1])))
    return out


def edge_near(trans, expected_x, tol=12.0):
    """The measured crossing closest to where the geometry predicts it."""
    cands = sorted((abs(x - expected_x), x) for x, _ in trans)
    if not cands or cands[0][0] > tol:
        raise AssertionError("no edge within %.0f px of x=%.1f" % (tol, expected_x))
    return cands[0][1]


def _bbox(mask):
    ys, xs = np.nonzero(mask)
    if not len(xs):
        raise AssertionError("empty mask")
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def selfcheck(png_path=OUT_PNG, traced=None):
    report = []
    said = report.append

    img = Image.open(png_path).convert("RGB")
    arr = np.asarray(img).astype(np.int16)
    lum = arr @ LUM
    ok = {}

    # 1 -- canvas
    said("[1] png size %s  (want 1024x1024)" % (img.size,))
    ok["1"] = img.size == (SIZE, SIZE)

    # 2 -- ring outer / inner on the horizontal centre line (brightness only:
    # the crest is near white, the plate is deep blue, the decoration is dark)
    trans = crossings(lum[512])

    def measured(radius):
        return (abs(edge_near(trans, CX - radius) - CX),
                abs(edge_near(trans, CX + radius) - CX))

    r_out = measured(R_OUT)
    r_in = measured(R_IN)
    said("[2] ring outer  L %.2f  R %.2f  (want 418.00 +-2)" % r_out)
    said("    ring inner  L %.2f  R %.2f  (want 376.00 +-2)" % r_in)
    ok["2"] = (max(abs(r - R_OUT) for r in r_out) <= 2.0
               and max(abs(r - R_IN) for r in r_in) <= 2.0)

    # 3 -- the thin accent ring, outer and inner edge of the same stroke
    a_out = measured(R_ACCENT + T_ACCENT / 2.0)
    a_in = measured(R_ACCENT - T_ACCENT / 2.0)
    mid_l = (a_out[0] + a_in[0]) / 2.0
    mid_r = (a_out[1] + a_in[1]) / 2.0
    said("[3] accent ring L %.2f..%.2f  R %.2f..%.2f  centre %.2f/%.2f  stroke %.1f  "
         "(want centre 344+-2, stroke 12)"
         % (a_in[0], a_out[0], a_in[1], a_out[1], mid_l, mid_r, a_out[0] - a_in[0]))
    ok["3"] = max(abs(mid_l - R_ACCENT), abs(mid_r - R_ACCENT)) <= 2.0

    # 4 -- crest footprint, shadow excluded, against the meridian master
    rr = np.hypot(np.mgrid[0:SIZE, 0:SIZE][1] + 0.5 - CX,
                  np.mgrid[0:SIZE, 0:SIZE][0] + 0.5 - CY)
    inner_disc = rr <= 372.0                     # keeps the ring out of the box
    mine = np.all(arr == np.array(hex_rgb(INK)), axis=-1) & inner_disc
    box_p3r = _bbox(mine)
    def fmt_box(box):
        return "x[%d,%d] y[%d,%d]" % (box[0], box[2], box[1], box[3])
    said("[4] crest bbox p3r      %s  (%d px)" % (fmt_box(box_p3r), int(mine.sum())))
    wall, horn, holes = split_crest()
    reach = max(math.hypot(x + SHADOW_DX, y + SHADOW_DY)
                for p in wall + horn for x, y in p.points)
    said("    hard shadow reaches r=%.1f; ring outer is %.0f, so it stays %.1f px inside"
         % (reach, R_OUT, R_OUT - reach))
    if os.path.exists(MERIDIAN_PNG):
        ref = np.asarray(Image.open(MERIDIAN_PNG).convert("RGB")).astype(np.int16)
        mer = np.all(ref == np.array(hex_rgb("#36C98A")), axis=-1) & inner_disc
        box_mer = _bbox(mer)
        delta = max(abs(a - b) for a, b in zip(box_p3r, box_mer))
        said("    crest bbox meridian  %s  (%d px)  max delta %d px  (want <=3)"
             % (fmt_box(box_mer), int(mer.sum()), delta))
        ok["4"] = delta <= 3
    else:
        said("    meridian master missing, cannot compare")
        ok["4"] = False

    # 5 -- previews + contact sheet
    os.makedirs(TMP, exist_ok=True)
    sizes = (192, 96, 48)
    pres = {}
    for n in sizes:
        p = img.resize((n, n), Image.Resampling.LANCZOS)
        p.save(os.path.join(TMP, "preview-%d.png" % n), "PNG", optimize=True)
        pres[n] = p
    gap = 24
    width = sum(sizes) + gap * (len(sizes) + 1)
    height = max(sizes) + gap * 2
    sheet = Image.new("RGB", (width, height), (24, 26, 32))
    x = gap
    for n in sizes:
        sheet.paste(pres[n], (x, height - gap - n))
        x += n + gap
    sheet.save(os.path.join(TMP, "sheet.png"), "PNG", optimize=True)
    said("[5] previews %s + sheet %dx%d written to tmp/icon-p3r/"
         % ("/".join(str(n) for n in sizes), width, height))
    ok["5"] = all(os.path.exists(os.path.join(TMP, "preview-%d.png" % n)) for n in sizes)

    # 6 -- how much of the plate the decoration covers
    total = float(SIZE * SIZE)
    def frac(colour):
        return float((np.all(arr == np.array(hex_rgb(colour)), axis=-1)).sum()) / total
    vis_d, vis_b = frac(DOTS), frac(BAND)
    if traced is None:
        traced = {DOTS: mask_discs(dot_centres(), DOT_RADIUS, SIZE, 1),
                  BAND: mask_of([band_poly().canvas()], SIZE, 1)}
    def authored(colour):
        m = traced.get(colour)
        return 0.0 if m is None else float(m.sum()) / float(m.size)
    aut_d, aut_b = authored(DOTS), authored(BAND)
    said("[6] coverage authored dots %.2f%% slab %.2f%% sum %.2f%% | remaining in png "
         "dots %.2f%% slab %.2f%% sum %.2f%%  (want < 30%%)"
         % (aut_d * 100.0, aut_b * 100.0, (aut_d + aut_b) * 100.0,
            vis_d * 100.0, vis_b * 100.0, (vis_d + vis_b) * 100.0))
    ok["6"] = (aut_d + aut_b) < 0.30 and (vis_d + vis_b) < 0.30

    said("all checks: %s" % ("PASS" if all(ok.values()) else "FAIL " + ",".join(
        k for k, v in sorted(ok.items()) if not v)))
    return "\n".join(report), all(ok.values())


def main():
    ap = argparse.ArgumentParser(description="Render the P3R-style master icon.")
    ap.add_argument("--check", action="store_true", help="render, verify, make previews")
    ap.add_argument("--no-svg", action="store_true", help=argparse.SUPPRESS)
    # Unknown flags are ignored on purpose: tools/icon-vector.py runs this file
    # through runpy, so sys.argv then holds icon-vector.py's own arguments.
    args, _ignored = ap.parse_known_args()

    img, traced = compose()
    os.makedirs(os.path.dirname(OUT_PNG), exist_ok=True)
    img.save(OUT_PNG, "PNG", optimize=True)
    if not args.no_svg:
        write_svg(OUT_SVG)
    print("rendered %s (%dx%d) and %s"
          % (os.path.basename(OUT_PNG), img.size[0], img.size[1],
             "skipped svg" if args.no_svg else os.path.basename(OUT_SVG)))

    if args.check:
        text, good = selfcheck(traced=traced)
        print(text)
        os.makedirs(TMP, exist_ok=True)
        with open(os.path.join(TMP, "check.log"), "w", encoding="utf-8") as f:
            f.write(text + "\n")
        return 0 if good else 1
    return 0


if __name__ == "__main__":
    # Exit only on failure.  Under runpy (tools/icon-vector.py --style all) a
    # successful sys.exit() would end the caller's style loop, not this style.
    _code = main()
    if _code:
        sys.exit(_code)
