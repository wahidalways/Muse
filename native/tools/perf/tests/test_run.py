import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from perf import parts, run
from perf.device import Stop
from perf.frames import Frame
from perf.report import report

PROFILE = SimpleNamespace(PKG="com.example.app", __name__="perf.profiles.fake", SUPPORTS={"flings"},
                          TARGETS={"next": (900, 1900), "cover": (540, 900)})
CLEAN = {"frames": 900, "app": 0, "system": 0, "stuffing": 0, "unclear": 0, "unfinished": 0, "app_after_rest": 0,
         "min_headroom_ms": 3.0, "deadline_ms": 11.7, "rest_ms": 4800}


class FakePhone:
    """Logs every call the tool makes, in order, on a clock that only sleeps and the part move."""
    late = 0.3  # how long the recorder takes to get going

    def __init__(self, log, api, foreign_touch, stop_after_gesture, playing=False):
        self.log, self.api, self.foreign, self.stop_after = log, api, foreign_touch, stop_after_gesture
        self.playing, self.gestures, self.checked_until = playing, 0, 0.0
        self.clock, self.recorded, self.refresh_hz = 1000.0, None, 120.0

    def guard(self, pkg):
        self.log.append("guard")
        if self.stop_after is not None and self.gestures >= self.stop_after:
            raise Stop("another window is in front")

    def state(self):
        self.log.append("state")
        return {"battery": 80, "charging": True, "batt_temp_c": 27.0, "thermal": 0, "refresh_hz": self.refresh_hz,
                "playing": self.playing, "battery_saver": False, "api": self.api, "width": 1080, "height": 2400}

    def swipe(self, pkg, *_):
        self.guard(pkg)
        self.gestures += 1

    def now(self): return 5.0
    def uptime(self): return self.clock
    def foreign_touch(self, since, pkg): self.log.append("foreign_touch"); return self.foreign
    def sees_touches(self): return True
    def focused(self, pkg): return True
    def ticks(self, pkg): self.log.append("ticks"); return 100 * self.log.count("ticks")
    def thread_ticks(self, pkg): return {"main": 60 * (1 + self.log.count("ticks"))}
    def pss_mb(self, pkg): self.log.append("pss_mb"); return 120.0
    def gfx(self, pkg): self.log.append("gfxinfo"); return {"gfx_frames": 900.0}
    def record(self, pkg, seconds): self.log.append("record"); self.recorded = (self.clock + self.late, self.clock + seconds); return "recorder"
    def finish(self, recorder): self.log.append("finish")
    def abandon(self, recorder): self.log.append("abandon")
    def fetch(self, path): self.log.append("fetch"); Path(path).write_bytes(b"trace")


def run_fake(part_seconds=1.0, count=None, api=34, foreign_touch=False, stop_after_gesture=None, part="flings",
             condition="paused", playing=False, drawn=(), times=1, traced=True, lost=False, in_trace=True, late=0.3, refresh_hz=120.0):
    log, row = [], None
    phone = FakePhone(log, api, foreign_touch, stop_after_gesture, playing)
    phone.late, phone.refresh_hz = late, refresh_hz

    def sleep(seconds):
        log.append(f"sleep {seconds}")
        phone.clock += seconds

    def fake_part(phone, profile):
        log.append("part")
        for _ in range(6):
            phone.swipe(profile.PKG, 1, 2, 3, 4, 5)
        phone.clock += part_seconds
        return part_seconds

    with tempfile.TemporaryDirectory() as folder, \
            patch.object(run, "TRACES", Path(folder)), patch.object(run, "RESULTS", Path(folder, "results.jsonl")), \
            patch.dict(parts.PARTS, {part: fake_part}), \
            patch("time.sleep", sleep), \
            patch.object(run.frames, "read", lambda path, pkg: None if drawn is None else list(drawn)), \
            patch.object(run.frames, "trace_end_ms", lambda path: 9000.0), \
            patch.object(run.frames, "recorded_s", lambda path: phone.recorded), \
            patch.object(run.frames, "lost_data", lambda path: lost), \
            patch.object(run.frames, "has_process", lambda path, pkg: in_trace), \
            patch.object(run.frames, "close", lambda path: log.append("close")), \
            patch.object(run.frames, "recording_start_ms", lambda path: 310.0), \
            patch.object(run.frames, "count", count if callable(count) else
                         lambda f, end, start: {**CLEAN, "before_start": start, **(count or {})}):
        for _ in range(times):
            with contextlib.suppress(Stop):
                row = run.measure(phone, PROFILE, part, "a-label", condition, traced)
        kept = sorted(p.name for p in Path(folder).glob("*.pftrace"))
        saved = [json.loads(l) for l in run.RESULTS.read_text().splitlines()] if run.RESULTS.exists() else []
    return {"log": log, "row": row, "gestures_sent": phone.gestures, "kept": kept, "saved": saved}


class Measure(unittest.TestCase):
    def test_nothing_is_read_from_the_app_before_the_rest(self):
        log = run_fake(part_seconds=1.0)["log"]   # the order of calls the tool made
        self.assertLess(log.index("part"), log.index("sleep 4"))
        self.assertLess(log.index("sleep 4"), log.index("pss_mb"))
        self.assertNotIn("gfxinfo", " ".join(log[: log.index("sleep 4")]))

    def test_the_trace_is_over_before_the_app_is_read(self):
        log = run_fake()["log"]
        self.assertLess(log.index("finish"), log.index("pss_mb"))

    def test_void_when_still_moving(self):
        row = run_fake(count={"frames": 900, "app": 0, "rest_ms": 300})["row"]
        self.assertEqual(row["void"], "still moving")

    def test_moving_is_the_result_and_no_excuse_at_rest(self):
        row = run_fake(part="idle", count={"rest_ms": 3})["row"]
        self.assertIsNone(row["void"])

    def test_a_moving_seek_bar_does_not_void_the_open_player(self):
        moving = {"condition": "playing", "playing": True, "count": {"rest_ms": 200}}
        self.assertIsNone(run_fake(part="song-changes", **moving)["row"]["void"])
        self.assertEqual(run_fake(part="flings", **moving)["row"]["void"], "still moving")

    def test_void_in_the_wrong_playing_state(self):
        self.assertEqual(run_fake(playing=True)["row"]["void"], "playing state")

    def test_old_android_gets_the_weaker_check_and_no_verdict(self):
        row = run_fake(api=30)["row"]
        self.assertIsNone(row["frames"]); self.assertTrue(row["weaker_check"])
        self.assertEqual(row["gfx_frames"], 900)

    def test_a_touch_that_is_not_ours_stops_before_the_part(self):
        out = run_fake(foreign_touch=True)
        self.assertIsNone(out["row"]); self.assertEqual(out["gestures_sent"], 0)

    def test_a_stop_ends_the_run_without_a_row_and_without_more_input(self):
        out = run_fake(stop_after_gesture=3)
        self.assertIsNone(out["row"]); self.assertEqual(out["gestures_sent"], 3)
        self.assertEqual(out["saved"], [])
        self.assertEqual(out["log"][-1], "abandon")

    def test_the_row(self):
        out = run_fake(part_seconds=2.0)
        row = out["row"]
        self.assertEqual(out["saved"], [row])
        self.assertEqual((row["label"], row["profile"], row["pkg"], row["part"], row["condition"], row["run"], row["traced"]),
                         ("a-label", "fake", "com.example.app", "flings", "paused", 1, True))
        self.assertEqual((row["cpu_pct_one_core"], row["threads"], row["pss_mb"]), (50.0, {"main": 60.0}, 120.0))
        self.assertEqual(row["before_start"], 310.0)   # the runner hands over the recording's own start
        self.assertEqual((row["frames"], row["unfinished"], row["void"], row["trace"], row["touch_check"]),
                         (900, 0, None, None, True))

    def test_only_a_trace_worth_reading_is_kept_and_no_name_is_used_twice(self):
        self.assertEqual(run_fake(times=2)["kept"], [])
        for count in ({"app": 1}, {"unclear": 1}, {"rest_ms": 3}):
            self.assertEqual(run_fake(times=2, count=count)["kept"], ["a-label-flings-1.pftrace", "a-label-flings-2.pftrace"])

    def test_no_frames_at_all_is_rest_when_idle_and_no_result_otherwise(self):
        self.assertEqual(run_fake(part="idle", drawn=None, count={"frames": 0})["row"]["frames"], 0)
        self.assertIsNone(run_fake(drawn=None)["row"]["frames"])

    def test_gestures_that_drew_nothing_are_no_result(self):
        stale = Frame(1, 0.0, 6.0, 11.7, 5.7, "ok", "None", True)   # ended before the recording, which starts at 310 ms
        out = run_fake(drawn=[stale], count=run.frames.count, times=3)
        self.assertEqual([r["frames"] for r in out["saved"]], [None] * 3)
        self.assertEqual(len(out["kept"]), 3)
        self.assertIn("frames verdict: incomplete", report(out["saved"], "a-label"))
        idle = run_fake(part="idle", drawn=[stale], count=run.frames.count)
        self.assertEqual((idle["row"]["frames"], idle["row"]["before_start"], idle["kept"]), (0, 1, []))

    def test_no_data_is_not_rest(self):
        for missing in ({"in_trace": False}, {"lost": True}, {"part_seconds": 60}):
            self.assertIsNone(run_fake(part="idle", drawn=None, count={"frames": 0}, **missing)["row"]["frames"], missing)

    def test_a_part_that_outlasts_its_trace_is_void(self):
        out = run_fake(part_seconds=60)
        self.assertEqual(out["row"]["void"], "trace too short"); self.assertEqual(len(out["kept"]), 1)
        row = run_fake(part="song-changes", part_seconds=60, condition="playing", playing=True, count={"rest_ms": 2})["row"]
        self.assertEqual(row["void"], "trace too short")

    def test_a_recorder_that_was_not_running_yet_voids(self):
        self.assertEqual(run_fake(late=2.5)["row"]["void"], "trace too short")

    def test_lost_trace_data_voids(self):
        out = run_fake(lost=True)
        self.assertEqual(out["row"]["void"], "trace lost data"); self.assertEqual(len(out["kept"]), 1)

    def test_an_unreadable_refresh_rate_is_not_unchanged(self):
        for traced in (True, False):
            self.assertEqual(run_fake(refresh_hz=None, traced=traced)["row"]["void"], "refresh rate unreadable")


class Repeats(unittest.TestCase):
    def runs(self, voids, wanted=3, kinds=(True, False)):
        voids, asked = iter(voids), []

        def one(traced):
            asked.append(traced)
            return {"void": next(voids, None)}
        run.repeat(one, kinds, wanted)
        return asked

    def test_three_of_each_in_turn(self):
        self.assertEqual(self.runs([]), [True, False] * 3)

    def test_void_runs_are_repeated_twice_at_most(self):
        self.assertEqual(self.runs(["warm", "warm"], kinds=(True,)), [True] * 5)
        self.assertEqual(self.runs(["warm"] * 9, kinds=(True,)), [True] * 3)   # three good runs are out of reach


class Start(unittest.TestCase):
    def frames(self, *spans):
        return [Frame(i, a, b - a, 11.7, 1.0, "ok", "None", False) for i, (a, b) in enumerate(spans)]

    def test_settled_is_the_end_of_the_first_burst(self):
        drawn = self.frames((1000, 1010), (1200, 1210), (1709, 1720), (2300, 2310))
        self.assertEqual(parts.settled_ms(400, drawn, 14000), 400 + 710)

    def test_never_rests(self):
        self.assertIsNone(parts.settled_ms(400, self.frames(*((t, t + 10) for t in range(1000, 13990, 400))), 14000))
        self.assertIsNone(parts.settled_ms(400, [], 14000))


class CommandLine(unittest.TestCase):
    def main(self, *argv, serial="emulator-0000"):
        with patch.dict("os.environ", {"ANDROID_SERIAL": serial}), \
                patch.object(run, "Phone", side_effect=AssertionError("reached the phone")) if serial else contextlib.nullcontext(), \
                contextlib.redirect_stdout(io.StringIO()) as out, contextlib.redirect_stderr(io.StringIO()) as err:
            try:
                code = run.main(list(argv))
            except SystemExit as e:
                code = e.code
        return code, out.getvalue() + err.getvalue()

    def test_refuses_without_a_named_device(self):
        code, said = self.main("spike", "flings", "--label", "x", serial="")
        self.assertNotEqual(code, 0); self.assertIn("ANDROID_SERIAL", said)

    def test_refuses_what_a_profile_does_not_list(self):
        for argv in (("poweramp", "start"), ("poweramp", "open-close"), ("muse211", "song-changes"), ("muse211", "seek-drag"),
                     ("spike", "start"), ("bench", "start"), ("spike", "flings", "--runs", "-1"), ("spike", "flings", "--runs", "0"),
                     ("spike", "flings", "--condition", "playing"), ("bench", "flings"), ("spike", "flings", "--label", "../x")):
            with self.subTest(argv=argv):
                code, _ = self.main(*argv, *(() if "--label" in argv else ("--label", "x")))
                self.assertEqual(code, 2)

    def test_a_stop_is_printed_and_the_exit_code_is_not_zero(self):
        with patch.dict("os.environ", {"ANDROID_SERIAL": "emulator-0000"}), \
                patch.object(run, "Phone", side_effect=Stop("a call is up")), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            code = run.main(["spike", "flings", "--label", "x"])
        self.assertNotEqual(code, 0); self.assertIn("a call is up", out.getvalue())


def rows(label, part="flings", cpu=(20, 21, 22), **traced):
    base = {"label": label, "profile": "spike", "part": part, "condition": "paused", "bench": None, "void": None, "pss_mb": 120.0,
            "trace": None, "touch_check": True, "refresh_hz": 120.0}
    return ([{**base, **CLEAN, **traced, "run": 2 * i + 1, "traced": True, "cpu_pct_one_core": 99.0} for i in range(len(cpu))]
            + [{**base, "frames": None, "run": 2 * i + 2, "traced": False, "cpu_pct_one_core": c} for i, c in enumerate(cpu)])


class Report(unittest.TestCase):
    def test_a_clean_part(self):
        text = report(rows("a") + rows("p", cpu=(40, 41, 42)), "a", "p")
        for words in ("frames verdict: pass", "room to spare: yes", "20.0 21.0 22.0", "processor verdict: pass", "120.0"):
            self.assertIn(words, text)

    def test_blamed_frames_fail_and_name_the_trace(self):
        text = report(rows("a", app=2, trace="a-flings-1.pftrace"), "a")
        self.assertIn("frames verdict: fail", text); self.assertIn("a-flings-1.pftrace", text)

    def test_void_and_missing_runs(self):
        mixed = rows("a", min_headroom_ms=None)
        mixed[0]["void"], mixed[3]["void"] = "warm", "battery"
        text = report(mixed, "a", "nobody")
        for words in ("frames verdict: incomplete", "room to spare: unknown", "processor verdict: incomplete", "void: warm", "void: battery"):
            self.assertIn(words, text)

    def test_idle_needs_one_run_of_each_and_no_frames(self):
        self.assertIn("rest verdict: pass", report(rows("a", "idle", cpu=(0.3,), frames=0), "a"))
        self.assertIn("rest verdict: fail", report(rows("a", "idle", cpu=(0.3,), frames=2), "a"))
        self.assertIn("rest verdict: fail", report(rows("a", "idle", cpu=(0.6,), frames=0), "a"))
        self.assertIn("rest verdict: incomplete", report(rows("a", "idle", cpu=(0.3,), frames=0)[:1], "a"))

    def test_different_benches_under_one_label_are_not_mixed(self):
        other = [{**r, "bench": "candidate=drawn"} for r in rows("a")]
        self.assertEqual(report(rows("a") + other, "a").count("frames verdict"), 2)

    def test_a_phone_that_shows_no_touches_is_named(self):
        self.assertIn("could not see touches", report([{**r, "touch_check": False} for r in rows("a")], "a"))

    def test_the_refresh_rate_is_always_shown_and_compared(self):
        slow = [{**r, "refresh_hz": 60.0} for r in rows("a")]
        self.assertIn("60.0 Hz", report(slow, "a").splitlines()[0])
        self.assertIn("refresh rate differs from p: 60.0 Hz here, 120.0 Hz there", report(slow + rows("p", cpu=(40, 41, 42)), "a", "p"))
        self.assertNotIn("differs", report(rows("a") + rows("p", cpu=(40, 41, 42)), "a", "p"))
        self.assertIn("unreadable Hz", report([{**r, "refresh_hz": None} for r in slow], "a").splitlines()[0])

    def test_frames_left_out_are_shown(self):
        self.assertIn("1 before the recording left out", report(rows("a", before_start=1), "a"))
        self.assertNotIn("left out", report(rows("a", before_start=0), "a"))

    def test_a_void_run_shows_its_frames_and_its_trace(self):
        mixed = rows("a")
        mixed[0].update(void="warm", app=3, unclear=2, trace="a-flings-1.pftrace")
        self.assertIn("run 1 (traced) void: warm; app 3, unclear 2; a-flings-1.pftrace", report(mixed, "a"))

    def test_two_apps_under_one_label_are_not_mixed(self):
        both = rows("a") + [{**r, "profile": "poweramp"} for r in rows("a")]
        self.assertEqual(report(both, "a").count("frames verdict"), 2)
        self.assertIn("a holds more than one app or candidate", report(rows("b") + both, "b", "a"))

    def test_room_needs_all_the_runs(self):
        self.assertIn("room to spare: incomplete", report(rows("a", cpu=(20,)), "a"))
        self.assertIn("room to spare: no", report(rows("a", cpu=(20,), min_headroom_ms=0.1), "a"))

    def test_idle_says_what_it_does_not_judge(self):
        idle = [{**r, "condition": "playing"} for r in rows("a", "idle", cpu=(3,))]
        text = report(idle, "a", "p")
        self.assertIn("rest verdict: none", text); self.assertIn("not compared with p", text)

    def test_unknown_label(self):
        self.assertIn("no rows", report([], "a"))


if __name__ == "__main__":
    unittest.main()
