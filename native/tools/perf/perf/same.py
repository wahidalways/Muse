"""Compares two screenshots."""
from PIL import Image, ImageChops


def differing_share(a_path: str, b_path: str) -> float:
    """The share of pixels that differ by more than 8 of 255 in any channel."""
    with Image.open(a_path) as a, Image.open(b_path) as b:
        if a.size != b.size:
            raise ValueError(f"pictures differ in size: {a.size} and {b.size}")
        red, green, blue = ImageChops.difference(a.convert("RGB"), b.convert("RGB")).split()
    worst = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    return sum(worst.histogram()[9:]) / (worst.width * worst.height)
