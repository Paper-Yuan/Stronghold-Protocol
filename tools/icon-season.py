#!/usr/bin/env python3
"""Pick the launcher-icon style for a date and (optionally) regenerate res/.

The three styles are all the same crest, so switching is just a swap of the 25
generated PNGs:

  meridian   the original, used the rest of the year
  noel-a     Christmas, from Dec 22 (three days before the 25th) to Jan 2
  cny-d      Spring Festival (plum branch), from 小年 (three-and-twenty of the 12th lunar
             month, i.e. 7 days before New Year's Day) through Lantern Festival

Spring Festival moves with the lunar calendar, so the dates are tabulated.

Usage
  python tools/icon-season.py                 # what style does today get?
  python tools/icon-season.py --date 2027-02-06
  python tools/icon-season.py --apply         # regenerate res/ with that style
  python tools/icon-season.py --calendar      # windows for the next years
"""

import argparse
import datetime as dt
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Chinese New Year (spring festival day), 2024-2035
SPRING_FESTIVAL = {
    2024: (2, 10), 2025: (1, 29), 2026: (2, 17), 2027: (2, 6), 2028: (1, 26),
    2029: (2, 13), 2030: (2, 3), 2031: (1, 23), 2032: (2, 11), 2033: (1, 31),
    2034: (2, 19), 2035: (2, 8),
}

CHRISTMAS = ((12, 22), (1, 2))    # three days before the 25th, through New Year
XIAONIAN_DAYS = 7                 # 小年 = 腊月廿三, seven days before New Year day
CNY_AFTER = 15                    # through 元宵 (the fifteenth of the first month)

DEFAULT_STYLE = "meridian"
STYLE_NAMES = {"meridian", "noel-a", "cny-d"}


def _in_window(day, start, end):
    """Inclusive window that may wrap the year end."""
    sm, sd = start
    em, ed = end
    begin = dt.date(day.year, sm, sd)
    finish = dt.date(day.year, em, ed)
    if (sm, sd) <= (em, ed):
        return begin <= day <= finish
    # wraps: either we are after the start, or before the end
    return day >= begin or day <= finish


def spring_festival(year):
    md = SPRING_FESTIVAL.get(year)
    return dt.date(year, *md) if md else None


def style_for(day):
    """Return (style, reason)."""
    festival = spring_festival(day.year) or spring_festival(day.year - 1)
    if festival:
        start = festival - dt.timedelta(days=XIAONIAN_DAYS)
        end = festival + dt.timedelta(days=CNY_AFTER)
        if start <= day <= end:
            return "cny-d", "spring festival 小年..元宵 %s..%s" % (start, end)
    if _in_window(day, *CHRISTMAS):
        return "noel-a", "christmas window"
    return DEFAULT_STYLE, "default"


def calendar(years=4, today=None):
    today = today or dt.date.today()
    rows = []
    for offset in range(years):
        year = today.year + offset
        festival = spring_festival(year)
        if festival:
            rows.append(("cny-a", festival - dt.timedelta(days=XIAONIAN_DAYS),
                         festival + dt.timedelta(days=CNY_AFTER)))
    for offset in range(years + 1):
        year = today.year + offset
        rows.append(("noel-a", dt.date(year, 12, 22), dt.date(year + 1, 1, 2)))
    return sorted(rows, key=lambda r: r[1])


def apply_style(style, dry_run=False):
    script = os.path.join(ROOT, "tools", "generate-android-icons.py")
    cmd = [sys.executable, script, "--style", style]
    print("  $ %s" % " ".join(cmd))
    if dry_run:
        return 0
    return subprocess.call(cmd)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", help="YYYY-MM-DD, default today")
    ap.add_argument("--apply", action="store_true", help="regenerate res/ with the style")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--calendar", action="store_true", help="print the upcoming windows")
    args = ap.parse_args()

    day = dt.date.fromisoformat(args.date) if args.date else dt.date.today()
    style, reason = style_for(day)
    if style not in STYLE_NAMES:
        sys.exit("unknown style %r" % style)

    print("%s -> %s  (%s)" % (day, style, reason))
    if args.calendar:
        print("\nupcoming windows:")
        for name, start, end in calendar():
            print("  %-9s %s .. %s" % (name, start, end))
    if args.apply:
        print("\nregenerating android/app/src/main/res:")
        return apply_style(style, args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
