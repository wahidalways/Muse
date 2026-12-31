import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

from perf.same import differing_share


class Same(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.made = 0

    def picture(self, size, colour, block=None):
        image = Image.new("RGB", size, colour)
        if block:
            left, top, right, bottom = block
            ImageDraw.Draw(image).rectangle((left, top, right - 1, bottom - 1), fill="black")
        self.made += 1
        path = self.folder / f"{self.made}.png"
        image.save(path)
        return str(path)

    def test_equal_pictures_differ_by_nothing(self):
        a = self.picture((200, 100), "white")
        self.assertEqual(differing_share(a, a), 0.0)

    def test_a_changed_block_is_counted(self):
        a = self.picture((200, 100), "white")
        b = self.picture((200, 100), "white", block=(0, 0, 20, 100))
        self.assertAlmostEqual(differing_share(a, b), 0.10, places=2)

    def test_a_difference_of_8_is_not_counted_and_9_is(self):
        a = self.picture((10, 10), (100, 100, 100))
        self.assertEqual(differing_share(a, self.picture((10, 10), (100, 108, 100))), 0.0)
        self.assertEqual(differing_share(a, self.picture((10, 10), (100, 100, 109))), 1.0)

    def test_different_sizes_are_refused(self):
        with self.assertRaises(ValueError):
            differing_share(self.picture((200, 100), "white"), self.picture((100, 100), "white"))
