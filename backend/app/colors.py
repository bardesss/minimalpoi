"""Category colours: `#rgb` or `#rrggbb`, kept as lowercase `#rrggbb`.

The map puts every category colour in one MapLibre expression. A single value
MapLibre cannot parse makes it refuse the whole pin layer, for every category.
"""
import re

DEFAULT_CATEGORY_COLOR = "#4f46e5"

_HEX = re.compile(r"#(?:[0-9a-f]{3}|[0-9a-f]{6})", re.IGNORECASE)


def normalize_color(value: str) -> str:
    """The stored form of a colour. Raises ValueError on anything but hex."""
    if not _HEX.fullmatch(value):
        raise ValueError("must be a hex colour such as #2f9e63")
    digits = value[1:].lower()
    if len(digits) == 3:
        digits = "".join(d * 2 for d in digits)
    return f"#{digits}"


def color_or_default(value: object) -> str:
    """For values stored before the check existed, and for backup archives."""
    try:
        return normalize_color(value) if isinstance(value, str) else DEFAULT_CATEGORY_COLOR
    except ValueError:
        return DEFAULT_CATEGORY_COLOR
