#!/usr/bin/env python3
"""Generate every Android launcher icon from a drawn master.

Masters come from tools/icon-vector.py (and the per-style scripts beside it):

  build/icon-meridian.png   the shipped look: green crest, amber hairline
  build/icon-noel-a.png     Christmas, holly wreath (the chosen one)
  build/icon-noel-b.png     Christmas, bauble      (alternate)
  build/icon-noel-c.png     Christmas, silent night (alternate)
  build/icon-cny-a.png      Spring Festival, gold ring + lantern
  build/icon-cny-b.png      Spring Festival, paper-cut red
  build/icon-cny-d.png      Spring Festival, plum branch (the shipped one)
  build/icon-spr-*.png      spring: cherry / buds / kite
  build/icon-sum-*.png      summer: waves / sun / lotus
  build/icon-aut-*.png      autumn: maple / wheat / moon
  build/icon-win-*.png      winter: frost / snowy pine / ice crystal
  build/icon-p3r.png        Persona-3-Reborn: navy plate, white crest, offset print

Each is 1024x1024 with the crest disc at 82% of the canvas, on that palette's
dark plate. This script slices the crest out of whichever master you name and
writes the full Android set:

  drawable-<d>/ic_launcher_foreground.png   adaptive foreground, transparent
  drawable-<d>/ic_launcher_monochrome.png   Material You themed icon, white
  drawable-<d>/ic_stat_stronghold.png       status-bar silhouette (24dp)
  mipmap-<d>/ic_launcher.png                legacy squircle
  mipmap-<d>/ic_launcher_round.png          legacy round

The electron shell keeps its own build/icon.png; this script does not touch it.

Geometry
  * Adaptive foreground: the launcher crops the 108dp canvas to a 72dp circle,
    so the badge sits at 65.5% (70.7dp) to keep the ring clear of the mask.
  * Legacy square: badge at 82% inside an 18%-radius squircle on the plate colour.
  * Legacy round: badge at 94%, no plate.

Usage
  python tools/generate-android-icons.py                 # meridian -> res/
  python tools/generate-android-icons.py --style noel    # swap style
  python tools/generate-android-icons.py --style p3r --out tmp/preview
"""

import argparse
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")
RES_DIR = os.path.join(ROOT, "android", "app", "src", "main", "res")

ADAPTIVE_SIZES = {"drawable-mdpi": 108, "drawable-hdpi": 162, "drawable-xhdpi": 216,
                  "drawable-xxhdpi": 324, "drawable-xxxhdpi": 432}
LEGACY_SIZES = {"mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96,
                "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192}
STAT_SIZES = {"drawable-mdpi": 24, "drawable-hdpi": 36, "drawable-xhdpi": 48,
              "drawable-xxhdpi": 72, "drawable-xxxhdpi": 96}

ADAPTIVE_BADGE = 0.655   # of the 108dp canvas -> 70.7dp, inside the 72dp mask
LEGACY_BADGE = 0.809     # of the square icon (matches the old asset to 0.1%)
ROUND_BADGE = 0.928      # of the round icon
SQUIRCLE_RADIUS = 0.18   # corner radius of the legacy square icon


def art_mask(rgb, plate):
    """True where the crest is painted, whatever the palette's ink colour is."""
    diff = np.abs(rgb.astype(np.int16) - np.array(plate, dtype=np.int16)).max(axis=2)
    return diff > 20, diff


CREST_R = 419.0      # ring outer radius in every master (see build/ICON.md)
CREST_C = 512.0      # masters are square, crest centred


def badge_from_master(master_path, auto_crest=False):
    """Crop the crest disc (ring included) out of a master and return RGBA.

    The masters are drawn by tools/icon-vector.py, whose ring is always radius
    418 at the canvas centre, so the crop is geometric rather than a bounding box
    of "everything that is not the plate" -- a decoration hanging outside the
    ring must not move the crop.
    """
    src = Image.open(master_path).convert("RGB")
    rgb = np.asarray(src)
    plate = tuple(int(v) for v in rgb[4, 4])
    if auto_crest:
        mask_arr, _ = art_mask(rgb, plate)
        ys, xs = np.nonzero(mask_arr)
        cx = (xs.min() + xs.max() + 1) / 2.0
        cy = (ys.min() + ys.max() + 1) / 2.0
        r = max(xs.max() - xs.min() + 1, ys.max() - ys.min() + 1) / 2.0 + 1.0
    else:
        cx = cy = CREST_C
        r = CREST_R
    print(f"master {os.path.basename(master_path)}  plate #{plate[0]:02x}{plate[1]:02x}{plate[2]:02x}"
          f"  crest centre ({cx:.1f}, {cy:.1f})  r={r:.1f}")

    size = int(round(r * 2))
    ss = 4
    circle = Image.new("L", (size * ss, size * ss), 0)
    ImageDraw.Draw(circle).ellipse((0, 0, size * ss - 1, size * ss - 1), fill=255)
    circle = circle.resize((size, size), Image.Resampling.LANCZOS)

    left = int(round(cx - r))
    top = int(round(cy - r))
    pad = Image.new("RGB", (size, size), plate)
    pad.paste(src.crop((left, top, left + size, top + size)), (0, 0))
    badge = pad.convert("RGBA")
    badge.putalpha(circle)
    return badge, plate


def place(badge, canvas, ratio, plate=None):
    """Scale the crest to `ratio` of the canvas and centre it."""
    size = canvas.size[0]
    d = int(round(size * ratio))
    art = badge.resize((d, d), Image.Resampling.LANCZOS)
    if plate is not None:
        canvas.paste(plate, (0, 0), plate)
    canvas.paste(art, ((size - d) // 2, (size - d) // 2), art)
    return canvas


def plate_squircle(size, colour):
    ss = 4
    mask = Image.new("L", (size * ss, size * ss), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size * ss - 1, size * ss - 1),
        radius=int(size * SQUIRCLE_RADIUS * ss), fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    plate = Image.new("RGBA", (size, size), tuple(colour) + (255,))
    plate.putalpha(mask)
    return plate


def silhouette(canvas, plate):
    """Solid white glyph: alpha 1 where the crest paints, 0 on the plate."""
    arr = np.asarray(canvas).astype(np.float32)
    diff = np.abs(arr[:, :, :3] - np.array(plate, dtype=np.float32)).max(axis=2)
    alpha = np.clip((diff - 6.0) / 40.0, 0.0, 1.0) * (arr[:, :, 3] / 255.0)
    out = np.zeros_like(arr)
    out[:, :, :3] = 255.0
    out[:, :, 3] = alpha * 255.0
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def monochrome(badge, ratio, size, plate):
    return silhouette(place(badge, Image.new("RGBA", (size, size), (0, 0, 0, 0)), ratio), plate)


def stat_icon(badge, size, plate, fill=0.86):
    return silhouette(place(badge, Image.new("RGBA", (size, size), (0, 0, 0, 0)), fill), plate)


def save(img, out_dir, folder, name):
    directory = os.path.join(out_dir, folder)
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, name)
    img.save(path, "PNG", optimize=True)
    print(f"  {folder}/{name:32s} {img.size[0]:>3}px  {os.path.getsize(path):>7,} B")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--style", dest="style", default="meridian",
                    choices=["meridian", "noel-a", "noel-b", "noel-c", "cny-a", "cny-b", "cny-d",
                             "spr-a", "spr-b", "spr-c", "sum-a", "sum-b", "sum-c",
                             "aut-a", "aut-b", "aut-c", "win-a", "win-b", "win-c", "p3r"])
    ap.add_argument("--palette", dest="style", help="alias of --style")
    ap.add_argument("--out", default=RES_DIR)
    ap.add_argument("--auto-crest", action="store_true",
                    help="derive the crop from the art bounding box instead of the fixed ring")
    args = ap.parse_args()

    style = args.style or "meridian"
    master = os.path.join(BUILD, "icon-%s.png" % style)
    if not os.path.exists(master):
        raise SystemExit("missing master %s -- run python tools/icon-vector.py first" % master)

    badge, plate = badge_from_master(master, args.auto_crest)

    print("\nadaptive foreground / monochrome / status bar")
    for folder, size in ADAPTIVE_SIZES.items():
        fg = place(badge, Image.new("RGBA", (size, size), (0, 0, 0, 0)), ADAPTIVE_BADGE)
        save(fg, args.out, folder, "ic_launcher_foreground.png")
        save(monochrome(badge, ADAPTIVE_BADGE, size, plate), args.out, folder,
             "ic_launcher_monochrome.png")
        save(stat_icon(badge, STAT_SIZES[folder], plate), args.out, folder,
             "ic_stat_stronghold.png")

    print("\nlegacy round")
    for folder, size in LEGACY_SIZES.items():
        icon = place(badge, Image.new("RGBA", (size, size), (0, 0, 0, 0)), ROUND_BADGE)
        save(icon, args.out, folder, "ic_launcher_round.png")

    print("\nlegacy squircle")
    for folder, size in LEGACY_SIZES.items():
        icon = place(badge, Image.new("RGBA", (size, size), (0, 0, 0, 0)),
                     LEGACY_BADGE, plate=plate_squircle(size, plate))
        save(icon, args.out, folder, "ic_launcher.png")

    print("\ndone (%s). rebuild the APK so the launcher picks the new assets up."
          % style)


if __name__ == "__main__":
    main()
