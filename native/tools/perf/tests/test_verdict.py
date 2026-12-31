import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from perf.verdict import (classify, cpu_aim, has_room, other_cpu, part_verdict, rests,
                          scroll_cpu, void_reason)


class Classify(unittest.TestCase):
    def test_known_names(self):
        self.assertEqual(classify("None"), "ok")
        self.assertEqual(classify("App Deadline Missed"), "app")
        self.assertEqual(classify("App Deadline Missed, Buffer Stuffing"), "app")
        self.assertEqual(classify("Buffer Stuffing"), "stuffing")
        for name in ("SurfaceFlinger CPU Deadline Missed", "SurfaceFlinger GPU Deadline Missed",
                     "SurfaceFlinger Scheduling", "SurfaceFlinger Stuffing", "Display HAL", "Prediction Error"):
            self.assertEqual(classify(name), "system", name)

    def test_unknown_names_are_unclear(self):
        for name in ("Dropped", "Unknown Jank", "App Resynced Jitter", "Some New Name", "", None):
            self.assertEqual(classify(name), "unclear", name)


class PartVerdict(unittest.TestCase):
    def test_all_three_runs_must_be_zero(self):
        self.assertEqual(part_verdict([0, 0, 0], [0, 0, 0]), "pass")
        self.assertEqual(part_verdict([0, 1, 0], [0, 0, 0]), "fail")
        self.assertEqual(part_verdict([0, 0], [0, 0]), "incomplete")
        self.assertEqual(part_verdict([0, None, 0], [0, 0, 0]), "incomplete")
        self.assertEqual(part_verdict([0, 0, 0], [0, 2, 0]), "read")
        self.assertEqual(part_verdict([1, 0, 0], [0, 2, 0]), "fail")
        self.assertEqual(part_verdict([1, None, 0], [0, 0, 0]), "fail")
        self.assertEqual(part_verdict([2], [0]), "fail")


class Processor(unittest.TestCase):
    def test_room(self):
        self.assertTrue(has_room(1.2, 11.7))
        self.assertFalse(has_room(1.0, 11.7))

    def test_aim_is_half_of_poweramp_or_floor_plus_a_tenth(self):
        self.assertAlmostEqual(cpu_aim(58.0, None), 29.0)
        self.assertAlmostEqual(cpu_aim(58.0, 20.0), 29.0)
        self.assertAlmostEqual(cpu_aim(58.0, 30.0), 33.0)

    def test_scrolling(self):
        pa = [56.0, 57.0, 62.0]
        self.assertTrue(scroll_cpu([48.0, 49.0, 50.0], pa)["passes"])
        self.assertFalse(scroll_cpu([48.0, 49.0, 50.0], pa)["aim_met"])
        self.assertTrue(scroll_cpu([28.0, 29.0, 30.0], pa)["aim_met"])
        self.assertIn("50", scroll_cpu([52.0, 49.0, 48.0], pa)["why"])
        self.assertIn("Poweramp", scroll_cpu([48.0, 49.0, 50.0], [52.0, 53.0, 54.0])["why"])
        self.assertFalse(scroll_cpu([48.0, 49.0, 50.0], [52.0, 53.0, 54.0])["passes"])

    def test_scrolling_margin_accepts_exactly_five_points(self):
        pa = [32.3, 33.0, 34.0]
        self.assertTrue(scroll_cpu([27.3, 26.0, 26.0], pa)["passes"])
        self.assertFalse(scroll_cpu([27.4, 26.0, 26.0], pa)["passes"])

    def test_floor_raises_the_aim(self):
        pa, app = [57.0, 58.0, 59.0], [31.0, 32.0, 33.0]
        for check in (scroll_cpu, other_cpu):
            self.assertTrue(check(app, pa, floor=30.0)["aim_met"], check.__name__)
            self.assertFalse(check(app, pa)["aim_met"], check.__name__)

    def test_other_parts_may_not_use_more_than_poweramp(self):
        self.assertTrue(other_cpu([26.0, 25.0, 27.0], [52.0, 51.0, 53.0])["passes"])
        self.assertTrue(other_cpu([26.0, 25.0, 27.0], [52.0, 51.0, 53.0])["aim_met"])
        self.assertFalse(other_cpu([55.0, 56.0, 54.0], [52.0, 51.0, 53.0])["passes"])

    def test_resting(self):
        self.assertTrue(rests(0, 0.3)); self.assertFalse(rests(2, 0.0)); self.assertFalse(rests(0, 0.6))

    def test_exact_limits(self):
        self.assertTrue(rests(0, 0.49))
        self.assertFalse(rests(0, 0.5))
        self.assertTrue(has_room(1.17, 11.7))


class Void(unittest.TestCase):
    OK = {"battery": 80, "charging": True, "thermal": 0, "refresh_hz": 120.0, "playing": False,
          "battery_saver": False, "focused": True, "rest_ms": 2500}
    ASKED = {"refresh_hz": 120.0, "playing": False, "battery_saver": False}

    def test_each_reason(self):
        v = lambda **change: void_reason(self.OK, {**self.OK, **change}, self.ASKED)
        self.assertIsNone(v())
        self.assertEqual(v(battery=14), "battery")
        self.assertEqual(v(battery=20, charging=False), "battery")
        self.assertEqual(v(thermal=1), "warm")
        self.assertEqual(v(refresh_hz=60.0), "refresh rate")
        self.assertEqual(v(playing=True), "playing state")
        self.assertEqual(v(battery_saver=True), "battery saver")
        self.assertEqual(v(focused=False), "lost focus")
        self.assertEqual(v(rest_ms=400), "still moving")

    def test_before_alone_can_void(self):
        self.assertEqual(void_reason({**self.OK, "battery": 14}, self.OK, self.ASKED), "battery")

    def test_exact_limits(self):
        v = lambda **change: void_reason(self.OK, {**self.OK, **change}, self.ASKED)
        self.assertIsNone(v(battery=15))
        self.assertIsNone(v(battery=22, charging=False))
        self.assertEqual(v(battery=21, charging=False), "battery")
        self.assertIsNone(v(rest_ms=1000))
        self.assertEqual(v(rest_ms=999), "still moving")


if __name__ == "__main__":
    unittest.main()
