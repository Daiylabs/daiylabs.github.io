#!/usr/bin/env python3
"""Render a code space thumbnail from an exported tiles.bin.

tiles.bin is the RGBA8 tile texture written by codemap-export: one texel per
map cell with R = hue byte, G = saturation byte, B = value byte, A = unused
(see write_tiles in grad/bin/codemap-export). The web viewer converts these
HSV bytes to RGB in its map pass (codemap.js FRAG_MAP); this script applies
the same conversion on the CPU, so the produced thumbnail is exactly what the
viewer renders, with the zero-value checkerboard area outside the map square
rendered as black.

Usage: render-codemap-thumb.py tiles.bin out.jpg [--size 1200] [--quality 85]
 [--meta meta.json]

The map pass in the viewer renders cells whose value is below the map's
energy_cutoff as black; pass the exported meta.json to apply the same
cutoff, otherwise no cells are hidden.
"""

import argparse
import colorsys
import io
import json
import sys

from PIL import Image

# Rendered map square size in pixels; black is padded around it so the image
# is square regardless of the map's aspect (the map is square in practice).
DEFAULT_SIZE = 1200


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tiles", help="path to the exported tiles.bin")
    parser.add_argument("output", help="path of the JPG to write")
    parser.add_argument("--size", type=int, default=DEFAULT_SIZE)
    parser.add_argument("--quality", type=int, default=85)
    parser.add_argument("--meta", help="path to the exported meta.json")
    args = parser.parse_args()

    raw = open(args.tiles, "rb").read()
    cells = len(raw) // 4
    side = round(cells**0.5)
    if side * side != cells:
        print(
            f"tiles.bin holds {cells} cells, which is not a square",
            file=sys.stderr,
        )
        return 1

    # The viewer blanks cells below the energy cutoff (FRAG_MAP); default to
    # no cutoff when meta.json is not available.
    cutoff = 0.0
    if args.meta:
        cutoff = json.load(open(args.meta)).get("energy_cutoff", 0.0)

    image = Image.new("RGB", (side, side))
    pixels = image.load()

    for index in range(cells):
        # The export packs the hue as a fraction of 360° into a byte
        # (((h + 360) / 360).fract() * 255), so the byte value is the hue
        # fraction colorsys expects — do not rescale it to degrees.
        hue = raw[index * 4] / 255.0
        sat = raw[index * 4 + 1] / 255.0
        val = raw[index * 4 + 2] / 255.0
        if val == 0.0 or val < cutoff:
            rgb = (0, 0, 0)
        else:
            rgb = tuple(round(c * 255) for c in colorsys.hsv_to_rgb(hue, sat, val))
        pixels[index % side, index // side] = rgb

    # No vertical flip: texelFetch in the viewer reads the first byte row at
    # the top of the screen, so the byte order is already top-down.
    image = image.resize(
        (args.size, args.size),
        Image.Resampling.LANCZOS,
    )

    with io.BytesIO() as buffer:
        image.save(buffer, "JPEG", quality=args.quality, optimize=True)
        with open(args.output, "wb") as out:
            out.write(buffer.getvalue())
    return 0


if __name__ == "__main__":
    sys.exit(main())
