"""Render the DSH OneBox storefront tile.

The registry takes one square raster image (png/jpg/jpeg/webp) hosted on
GitHub, drawn at roughly 96px. The plugin ships icon.svg, which the registry
refuses, so the same mark is drawn here at 512x512 and scaled down by the
viewer.

The geometry mirrors icon.svg: a folder outline in blue with a plus sign
overlaid in amber.
"""

from PIL import Image, ImageDraw

SCALE = 512 / 36.0
BLUE = (61, 126, 166, 255)
AMBER = (201, 130, 47, 255)
TRANSPARENT = (0, 0, 0, 0)


def s(value: float) -> float:
    """Scale a coordinate from the 36-unit viewBox to pixels."""
    return value * SCALE


def rounded_stroke(draw, points, width, color, closed=False):
    """Draw a polyline with round caps and joins, the way the SVG does."""
    draw.line(points, fill=color, width=width, joint="curve")
    radius = width / 2
    for x, y in points:
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)
    if closed:
        x, y = points[0]
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)


def main() -> None:
    image = Image.new("RGBA", (512, 512), TRANSPARENT)
    draw = ImageDraw.Draw(image)

    blue_width = int(round(s(2.2)))
    amber_width = int(round(s(2.4)))

    # Folder body: the path from icon.svg, flattened to its corner points.
    folder = [
        (s(5.2), s(10.6)),
        (s(5.2), s(8.1)),
        (s(7.9), s(5.4)),
        (s(13.5), s(5.4)),
        (s(16.6), s(8.9)),
        (s(28.1), s(8.9)),
        (s(30.8), s(11.6)),
        (s(30.8), s(24.2)),
        (s(28.1), s(26.9)),
        (s(7.9), s(26.9)),
        (s(5.2), s(24.2)),
        (s(5.2), s(10.6)),
    ]
    rounded_stroke(draw, folder, blue_width, BLUE)

    # The small dash inside the folder.
    rounded_stroke(draw, [(s(11.4), s(20.9)), (s(18.6), s(20.9))], blue_width, BLUE)

    # The plus sign, drawn over the folder's lower right corner.
    rounded_stroke(draw, [(s(24.0), s(16.9)), (s(24.0), s(25.3))], amber_width, AMBER)
    rounded_stroke(draw, [(s(19.8), s(21.1)), (s(28.2), s(21.1))], amber_width, AMBER)

    out = "icon-512.png"
    image.save(out, "PNG", optimize=True)
    print("wrote", out, image.size)


if __name__ == "__main__":
    main()
