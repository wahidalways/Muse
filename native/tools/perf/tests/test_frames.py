import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from perf.frames import close, count, explain, has_process, lost_data, merge, read, recorded_s, recording_start_ms, trace_end_ms

MS = 1_000_000

def row(token, at_ms, dur_ms, jank="None", slot_ms=11.7, late_by_ms=None):
    # A frame whose slot opened when it started; late_by_ms moves its end past the deadline.
    dur = dur_ms if late_by_ms is None else slot_ms + late_by_ms
    return {"token": token, "ts": int(at_ms * MS), "dur": int(dur * MS), "jank_type": jank,
            "expected_ts": int(at_ms * MS), "expected_dur": int(slot_ms * MS)}


class Merge(unittest.TestCase):
    def test_one_frame_per_token_worst_class_wins(self):
        frames = merge([row(1, 0, 6), row(1, 0, 6, "App Deadline Missed", late_by_ms=1.5), row(2, 8.3, 6)])
        self.assertEqual([f.cls for f in frames], ["app", "ok"])
        self.assertAlmostEqual(frames[0].headroom_ms, -1.5, places=3)
        self.assertAlmostEqual(frames[1].headroom_ms, 5.7, places=3)

    def test_after_rest_is_a_frame_more_than_50_ms_after_the_one_before(self):
        frames = merge([row(1, 0, 6), row(2, 8.3, 6), row(3, 400, 6)])
        self.assertEqual([f.after_rest for f in frames], [True, False, True])

    def test_a_row_without_its_slot_keeps_its_verdict_and_has_no_headroom(self):
        bare = {"expected_ts": None, "expected_dur": None}
        frames = merge([{**row(1, 0, 6, "App Deadline Missed"), **bare}, {**row(2, 8.3, 6), **bare}, row(3, 16.6, 6)])
        self.assertEqual([f.cls for f in frames], ["app", "ok", "ok"])
        self.assertEqual([f.headroom_ms for f in frames[:2]], [None, None])
        c = count(frames, trace_end_ms=100)
        self.assertEqual(c["app"], 1)
        self.assertAlmostEqual(c["min_headroom_ms"], 5.7, places=3)
        self.assertAlmostEqual(c["deadline_ms"], 11.7, places=3)

    def test_an_unfinished_row_keeps_its_verdict_and_ends_where_it_starts(self):
        frames = merge([row(1, 0, 6), {**row(2, 8.3, 0, "App Deadline Missed"), "dur": -1}])
        self.assertEqual((frames[1].cls, frames[1].dur_ms, frames[1].headroom_ms), ("app", None, None))
        c = count(frames, trace_end_ms=100)
        self.assertEqual((c["frames"], c["app"], c["unfinished"]), (2, 1, 1))
        self.assertAlmostEqual(c["min_headroom_ms"], 5.7, places=3)
        self.assertAlmostEqual(c["rest_ms"], 100 - 8.3, places=3)


    def test_the_worst_row_gives_the_class_and_the_longest_the_times(self):
        frame, = merge([row(1, 0, 9), row(1, 0, 3, "App Deadline Missed")])
        self.assertEqual(frame.cls, "app")
        self.assertAlmostEqual(frame.dur_ms, 9, places=3)

    def test_the_longest_finished_row_gives_the_times_even_if_another_is_unfinished(self):
        # class from the unfinished row's verdict; dur_ms and headroom_ms from the finished row
        frame, = merge([{**row(1, 0, 0, "App Deadline Missed"), "dur": -1}, row(1, 0, 6)])
        self.assertEqual(frame.cls, "app")
        self.assertAlmostEqual(frame.dur_ms, 6, places=3)
        self.assertAlmostEqual(frame.headroom_ms, 5.7, places=3)

    def test_the_order_of_the_classes(self):
        for better, worse, cls in (("Display HAL", "Dropped", "unclear"), ("Buffer Stuffing", "Display HAL", "system"),
                                   ("None", "Buffer Stuffing", "stuffing")):
            for pair in ((better, worse), (worse, better)):
                frame, = merge([row(1, 0, 6, jank) for jank in pair])
                self.assertEqual(frame.cls, cls, pair)

    def test_rest_is_measured_from_the_end_of_what_was_drawn(self):
        frames = merge([row(1, 0, 60), row(2, 60, 6)])
        self.assertEqual([f.after_rest for f in frames], [True, False])
        frames = merge([row(1, 0, 200), row(2, 8.3, 6), row(3, 210, 6)])  # frame 1 outlasts frame 2
        self.assertFalse(frames[2].after_rest)
        frames = merge([{**row(1, 0, 0), "dur": -1}, row(2, 51, 6)])
        self.assertTrue(frames[1].after_rest)

    def test_a_slot_of_negative_length_is_no_slot(self):
        frame, = merge([{**row(1, 0, 6), "expected_dur": -1}])
        self.assertEqual((frame.deadline_ms, frame.headroom_ms), (None, None))


class Count(unittest.TestCase):
    def test_counts_and_rest(self):
        frames = merge([row(1, 0, 6), row(2, 8.3, 6, "Buffer Stuffing"),
                        row(3, 16.6, 6, "App Deadline Missed", late_by_ms=2), row(4, 500, 6, "App Deadline Missed", late_by_ms=1),
                        row(5, 508, 6, "Display HAL"), row(6, 516, 6, "Dropped")])
        c = count(frames, trace_end_ms=3000)
        self.assertEqual((c["frames"], c["app"], c["system"], c["stuffing"], c["unclear"]), (6, 2, 1, 1, 1))
        self.assertEqual(c["app_after_rest"], 1)
        self.assertAlmostEqual(c["min_headroom_ms"], -2.0, places=3)
        self.assertAlmostEqual(c["rest_ms"], 3000 - 522, places=0)

    def test_no_frames(self):
        c = count(merge([]), trace_end_ms=3000)
        self.assertEqual((c["frames"], c["app"], c["min_headroom_ms"], c["deadline_ms"], c["rest_ms"]),
                         (0, 0, None, None, 3000))


class BeforeStart(unittest.TestCase):
    def test_a_frame_that_ended_before_the_recording_is_not_part_of_the_run(self):
        frames = merge([row(1, 0, 6, "App Deadline Missed", late_by_ms=9), {**row(2, 20, 0, "Dropped"), "dur": -1}, row(3, 1500, 6)])
        c = count(frames, trace_end_ms=5000, start_ms=1000)
        self.assertEqual((c["before_start"], c["frames"], c["app"], c["unclear"], c["unfinished"], c["app_after_rest"]), (2, 1, 0, 0, 0, 0))
        self.assertAlmostEqual(c["min_headroom_ms"], 5.7, places=3)

    def test_only_the_recordings_start_decides(self):
        # running across the start, and inside the lead: both count
        frames = merge([row(1, 998, 6, "App Deadline Missed"), row(2, 1100, 6, "App Deadline Missed")])
        c = count(frames, trace_end_ms=5000, start_ms=1000)
        self.assertEqual((c["before_start"], c["frames"], c["app"]), (0, 2, 2))

    def test_after_rest_of_the_first_counted_frame(self):
        for gap_ms, after_rest in ((400, 1), (20, 0)):   # what it follows is known, though not counted
            frames = merge([row(1, 990 - gap_ms, 6), row(2, 996, 9, "App Deadline Missed")])
            self.assertEqual(count(frames, trace_end_ms=5000, start_ms=999)["app_after_rest"], after_rest)

    def test_an_unfinished_frame_goes_by_its_start(self):
        for at_ms, left_out, unfinished in ((900, 1, 0), (1100, 0, 1)):   # before the recording; inside the lead
            c = count(merge([{**row(1, at_ms, 0), "dur": -1}]), trace_end_ms=5000, start_ms=1000)
            self.assertEqual((c["before_start"], c["unfinished"]), (left_out, unfinished))

    def test_nothing_left_out(self):
        self.assertEqual(count(merge([row(1, 0, 6)]), trace_end_ms=100)["before_start"], 0)


class Complete(unittest.TestCase):
    def lost(self, *stats):
        rows = [SimpleNamespace(name=n, severity=s, value=v) for n, s, v in stats]
        with patch("perf.frames._query", return_value=rows):
            return lost_data("a trace")

    def test_overwritten_chunks_and_data_loss_are_lost_data(self):
        self.assertTrue(self.lost(("traced_buf_chunks_overwritten", "info", 3)))
        self.assertTrue(self.lost(("traced_buf_patches_failed", "data_loss", 1)))

    def test_other_rows_are_not(self):
        self.assertFalse(self.lost(("traced_buf_chunks_overwritten", "info", 0), ("traced_buf_patches_failed", "data_loss", 0),
                                   ("trace_sorter_negative_timestamp_dropped", "error", 10), ("traced_chunks_discarded", "info", 12)))

    def test_a_trace_that_does_not_say_when_it_ran(self):
        with patch("perf.frames._query", return_value=[]):
            self.assertIsNone(recorded_s("a trace"))


TRACES = os.path.join(os.path.dirname(__file__), "..", "traces")
def saved(name): return os.path.join(TRACES, name)

@unittest.skipUnless(os.path.exists(saved("n-spike-trace2.pftrace")), "saved traces of 2026-12-30 not on this PC")
class SavedTraces(unittest.TestCase):
    def test_the_counts_of_2026_12_30(self):
        for name, pkg, frames, app, unfinished in (("n-spike-trace1.pftrace", "com.muse.offlineplayer.spike", 1778, 5, 0),
                                                   ("n-spike-trace2.pftrace", "com.muse.offlineplayer.spike", 1843, 4, 1),
                                                   ("n-poweramp-trace.pftrace", "com.maxmpz.audioplayer", 1333, 18, 9)):
            c = count(read(saved(name), pkg), float("inf"), recording_start_ms(saved(name)))
            self.assertEqual((c["frames"], c["app"], c["unfinished"], c["before_start"]), (frames, app, unfinished, 0), name)

    def test_read_returns_none_without_timeline(self):
        self.assertIsNone(read(saved("n-spike-trace2.pftrace"), "com.example.not.in.this.trace"))

    def test_the_saved_traces_are_whole_and_ran_26_seconds(self):
        for name in ("n-spike-trace1.pftrace", "n-spike-trace2.pftrace", "n-poweramp-trace.pftrace"):
            self.assertFalse(lost_data(saved(name)), name)
            began, ended = recorded_s(saved(name))
            self.assertTrue(25 < ended - began < 26.5, name)

    def test_whether_the_app_was_there(self):
        self.assertTrue(has_process(saved("n-spike-trace2.pftrace"), "com.muse.offlineplayer.spike"))
        self.assertFalse(has_process(saved("n-spike-trace2.pftrace"), "com.example.not.in.this.trace"))

    def test_explain_names_every_blamed_frame(self):
        self.assertEqual(explain(saved("n-spike-trace2.pftrace"), "com.muse.offlineplayer.spike").count("\n== "), 4)

    def test_trace_end_is_after_the_last_frame(self):
        path = saved("n-spike-trace2.pftrace")
        last = read(path, "com.muse.offlineplayer.spike")[-1]
        self.assertGreater(trace_end_ms(path), last.start_ms + last.dur_ms)


    def test_a_closed_trace_is_opened_afresh(self):
        path, pkg = saved("n-spike-trace2.pftrace"), "com.muse.offlineplayer.spike"
        before = count(read(path, pkg), trace_end_ms(path))
        close(path)
        self.assertEqual(count(read(path, pkg), trace_end_ms(path)), before)
        close()


if __name__ == "__main__":
    unittest.main()
