"""Prepare the storefront screenshots for publishing.

The browser captures the window at 2x device scale, which is too large for a
storefront tile, and the shots come from a live profile, so several of them
carry text that must not be published:

- the plugin page shows the local install path in its source-info block;
- the MCP manager lists the shooter's own servers, their addresses, and the
  paths of the profile files;
- the unassigned-task panel lists the shooter's own tasks.

The plugin page is cropped above the source block. The MCP manager and the
unassigned-task panel are dropped entirely: their content is the shooter's
own configuration, and a shot of an empty instance would be less honest than
no shot at all.

Usage: python scripts/make-screenshots.py <source dir> <target dir>
"""

import os
import sys
from PIL import Image

TARGET_WIDTH = 1440

# source name -> published name, fraction of the frame to keep
SHOTS = [
    ("01-main.png", "screenshot-1-main.png", 1.0),
    ("02-recycle-bin.png", "screenshot-2-recycle-bin.png", 1.0),
    ("04-switches.png", "screenshot-3-switches.png", 0.82),
]


def scale(image: Image.Image) -> Image.Image:
    if image.width <= TARGET_WIDTH:
        return image
    height = round(image.height * TARGET_WIDTH / image.width)
    return image.resize((TARGET_WIDTH, height), Image.LANCZOS)


def main() -> None:
    src_dir, dst_dir = sys.argv[1], sys.argv[2]
    os.makedirs(dst_dir, exist_ok=True)

    for source, target, keep in SHOTS:
        source_path = os.path.join(src_dir, source)
        if not os.path.exists(source_path):
            print("missing", source_path)
            continue
        image = Image.open(source_path).convert("RGB")
        if keep < 1.0:
            image = image.crop((0, 0, image.width, int(image.height * keep)))
        image = scale(image)
        out = os.path.join(dst_dir, target)
        image.save(out, "PNG", optimize=True)
        print("wrote", target, image.size, f"{os.path.getsize(out) // 1024}KB")


if __name__ == "__main__":
    main()
