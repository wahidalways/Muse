import subprocess
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from perf import parts
from perf.device import POWERAMP, Phone, Stop
from perf.profiles import bench, spike

PKG = "com.muse.offlineplayer.bench"
FOCUS_OK = "mCurrentFocus=Window{1 u0 com.muse.offlineplayer.bench/com.muse.bench.BenchActivity}"
UI_XML = """<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node package="com.android.systemui" text="" content-desc="Next" bounds="[0,0][100,100]" />
<node package="com.muse.offlineplayer.bench" text="" content-desc="" bounds="[0,0][1080,2400]">
<node package="com.muse.offlineplayer.bench" text="" content-desc="Next" bounds="[708,1845][840,1977]" />
<node package="com.muse.offlineplayer.bench" text="" content-desc="Open player" bounds="[0,2100][1080,2260]" />
<node package="com.muse.offlineplayer.bench" text="" content-desc="Seek bar" bounds="[40,1600][1040,1700]" />
</node></hierarchy>
UI hierchary dumped to: /data/local/tmp/muse-perf-ui.xml"""
BATTERY = "  AC powered: {}\n  USB powered: false\n  level: {}\n  temperature: 271\n"
GOOD = {
    "dumpsys window": FOCUS_OK, "dumpsys audio": "- Actual mode = MODE_NORMAL",
    "dumpsys telephony.registry": "    mCallState=0", "dumpsys battery": BATTERY.format("true", 80),
    "wm size": "Physical size: 1080x2400", "date": "1798688171.793082242", "uiautomator dump": UI_XML,
}


def fake_phone(answers=()):
    sent, known = [], {**GOOD, **dict(answers)}

    def shell(command):
        sent.append(command)
        return next((out for prefix, out in known.items() if command.startswith(prefix)), "")
    return Phone("adb", "emulator-0000", shell), sent


def inputs(sent):
    return [c for c in sent if c.startswith("input ")]


class Guards(unittest.TestCase):
    def test_stops_when_another_window_is_in_front(self):
        phone, sent = fake_phone({"dumpsys window": "mCurrentFocus=Window{1 u0 com.whatsapp/.Main}"})
        with self.assertRaises(Stop): phone.tap(PKG, 540, 1200)
        self.assertFalse(any(c.startswith("input ") for c in sent))

    def test_stops_on_a_call(self):
        phone, sent = fake_phone({"dumpsys window": FOCUS_OK, "dumpsys audio": "Actual mode: MODE_IN_COMMUNICATION"})
        with self.assertRaises(Stop): phone.swipe(PKG, 540, 1700, 540, 800, 120)
        self.assertFalse(any(c.startswith("input ") for c in sent))

    def test_stops_on_a_touch_that_is_not_ours(self):
        phone, _ = fake_phone({"logcat": "I input_interaction: Interaction with: 9f2 com.android.launcher/.Launcher"})
        self.assertTrue(phone.foreign_touch(0.0, PKG))

    def test_never_taps_the_top_of_the_screen(self):
        phone, sent = fake_phone({"dumpsys window": FOCUS_OK, "wm size": "Physical size: 1080x2400"})
        with self.assertRaises(Stop): phone.tap(PKG, 300, 275)
        phone.tap(PKG, 300, 361)
        self.assertEqual([c for c in sent if c.startswith("input ")], ["input tap 300 361"])

    def test_find_reads_only_the_apps_own_nodes(self):
        phone, _ = fake_phone({"uiautomator dump": UI_XML})   # holds a com.android.systemui node also labelled "Next"
        self.assertEqual(phone.find(PKG, "Next"), (774, 1911))
        with self.assertRaises(Stop): phone.find(PKG, "Nowhere")

    def test_every_other_reason_to_stop(self):
        for command, answer in (
                ("dumpsys window", ""),
                ("dumpsys window", FOCUS_OK + "\n mAwake=false"),
                ("dumpsys window", FOCUS_OK.replace(".bench/", ".bench2/")),
                ("dumpsys window", "mCurrentFocus=null"),
                ("dumpsys audio", ""),
                ("dumpsys telephony.registry", "mCallState=0\nmCallState=2"),
                ("dumpsys telephony.registry", ""),
                ("dumpsys battery", BATTERY.format("true", 14)),
                ("dumpsys battery", BATTERY.format("false", 21)),
                ("dumpsys battery", "")):
            for gesture in (lambda p: p.tap(PKG, 540, 1200), lambda p: p.swipe(PKG, 540, 1700, 540, 800, 120),
                            lambda p: p.key(PKG, "KEYCODE_BACK")):
                phone, sent = fake_phone({command: answer})
                with self.subTest(command=command, answer=answer), self.assertRaises(Stop): gesture(phone)
                self.assertEqual(inputs(sent), [])

    def test_one_app_is_not_mistaken_for_another_whose_name_starts_the_same(self):
        phone, _ = fake_phone()   # the bench app is in front
        with self.assertRaises(Stop): phone.guard("com.muse.offlineplayer")

    def test_a_swipe_may_not_end_in_the_top_either(self):
        phone, sent = fake_phone()
        with self.assertRaises(Stop): phone.swipe(PKG, 540, 1700, 540, 359, 120)
        self.assertEqual(inputs(sent), [])

    def test_our_own_touches_are_not_foreign(self):
        phone, _ = fake_phone({"logcat": f"I input_interaction: Interaction with: c84505 {PKG}/com.muse.bench.BenchActivity "
                                         "(server), [Gesture Monitor] swipe-up (server), PointerEventDispatcher0 (server), "})
        self.assertFalse(phone.foreign_touch(0.0, PKG))
        self.assertTrue(phone.foreign_touch(0.0, "com.muse.offlineplayer"))
        self.assertTrue(phone.sees_touches())

    def test_a_log_that_cannot_be_read_stops(self):
        phone, _ = fake_phone({"logcat": "logcat: -t 'x' not in time format."})
        with self.assertRaises(Stop): phone.foreign_touch(0.0, PKG)
        self.assertFalse(phone.sees_touches())

    def test_poweramp_is_never_force_stopped(self):
        phone, sent = fake_phone()
        with self.assertRaises(Stop): phone.force_stop(POWERAMP)
        self.assertEqual(sent, [])

    def test_refuses_to_guess_a_device(self):
        with self.assertRaises(Stop): Phone("adb", "")

    def test_every_adb_command_names_the_device(self):
        done = SimpleNamespace(returncode=0, stdout="x", stderr="")
        with patch("perf.device.subprocess.run", return_value=done) as run:
            Phone("adb", "emulator-0000").shell("wm size")
        self.assertEqual(run.call_args.args[0], ["adb", "-s", "emulator-0000", "shell", "wm size"])

    def test_a_lost_device_or_a_refused_gesture_stops(self):
        for command, stderr in (("wm size", "adb.exe: device 'x' not found"), ("input tap 1 999", "SecurityException")):
            failed = SimpleNamespace(returncode=1, stdout="", stderr=stderr)
            with patch("perf.device.subprocess.run", return_value=failed), self.assertRaises(Stop):
                Phone("adb", "x").shell(command)


class Reading(unittest.TestCase):
    def test_state(self):
        phone, _ = fake_phone({
            "dumpsys thermalservice": "Thermal Status: 1", "dumpsys display": "mActiveRenderFrameRate=120.00001",
            "dumpsys media_session": "state=PlaybackState {state=PAUSED(2)}", "settings get global low_power": "1\n",
            "getprop ro.build.version.sdk": "34\n"})
        self.assertEqual(phone.state(), {
            "battery": 80, "charging": True, "batt_temp_c": 27.1, "thermal": 1, "refresh_hz": 120.0, "playing": False,
            "battery_saver": True, "api": 34, "width": 1080, "height": 2400})

    def test_playing_with_and_without_a_media_session(self):
        rest = {"getprop": "34"}
        phone, _ = fake_phone({**rest, "dumpsys media_session": "state=PlaybackState {state=PLAYING(3)}"})
        self.assertTrue(phone.state()["playing"])
        started = "AudioPlaybackConfiguration piid:9 u/pid:10181/802 state:{} attr:AudioAttributes: usage={} content=X"
        for state, usage, playing in (("started", "USAGE_MEDIA", True), ("paused", "USAGE_MEDIA", False),
                                      ("started", "USAGE_ASSISTANCE_SONIFICATION", False)):
            phone, _ = fake_phone({**rest, "dumpsys audio": started.format(state, usage)})
            self.assertEqual(phone.state()["playing"], playing)

    def test_ticks_and_memory(self):
        stat = "77 (Render Thread) S " + " ".join(str(n) for n in range(4, 40))   # field 14 is utime, 15 stime
        phone, _ = fake_phone({"cat /proc/": stat, "for t in": stat + "\n" + stat, "dumpsys meminfo": " TOTAL PSS:   153600  x"})
        self.assertEqual(phone.ticks(PKG), 14 + 15)
        self.assertEqual(phone.thread_ticks(PKG), {"Render Thread": 58})
        self.assertEqual(phone.pss_mb(PKG), 150.0)
        with self.assertRaises(Stop): fake_phone()[0].ticks(PKG)


@patch("time.sleep", lambda s: None)
class Gestures(unittest.TestCase):
    def test_flings(self):
        phone, sent = fake_phone()
        parts.PARTS["flings"](phone, bench)
        self.assertEqual(inputs(sent), ["input swipe 540 1728 540 768 120"] * 6 + ["input swipe 540 768 540 1728 120"] * 6)

    def test_open_close_goes_back_or_taps_close(self):
        phone, sent = fake_phone()
        parts.PARTS["open-close"](phone, bench)
        self.assertEqual(inputs(sent), ["input tap 540 2180", "input keyevent KEYCODE_BACK"] * 8)
        phone, sent = fake_phone()
        parts.PARTS["open-close"](phone, SimpleNamespace(PKG=PKG, TARGETS={"mini": (5, 2000), "close": (9, 900)}))
        self.assertEqual(inputs(sent), ["input tap 5 2000", "input tap 9 900"] * 8)

    def test_seek_drag_runs_along_the_bar(self):
        phone, sent = fake_phone()
        parts.PARTS["seek-drag"](phone, bench)
        self.assertEqual(inputs(sent), ["input swipe 140 1650 940 1650 1500", "input swipe 940 1650 140 1650 1500"] * 3)

    def test_a_label_for_close_is_refused(self):   # it would be looked up in the middle of the part
        phone, sent = fake_phone()
        profile = SimpleNamespace(PKG=PKG, TARGETS={"mini": (5, 2000), "close": "Close"})
        for call in (parts.locate, lambda phone, profile, _: parts.PARTS["open-close"](phone, profile)):
            with self.assertRaises(Stop): call(phone, profile, "open-close")
        self.assertEqual(inputs(sent), [])

    def test_a_target_the_profile_lacks_stops_before_any_gesture(self):
        phone, sent = fake_phone()
        with self.assertRaises(Stop): parts.locate(phone, SimpleNamespace(PKG=PKG, TARGETS={}), "open-close")
        self.assertEqual(inputs(sent), [])

    def test_locating_reads_the_screen_once(self):
        phone, sent = fake_phone()
        parts.locate(phone, bench, "open-close")
        parts.PARTS["open-close"](phone, bench)
        self.assertEqual(sum(c.startswith("uiautomator") for c in sent), 1)


@patch("time.sleep", lambda s: None)
class Start(unittest.TestCase):
    PROFILE = SimpleNamespace(PKG=PKG, SUPPORTS={"start"}, LAUNCH=f"{PKG}/.Main")
    TOUCH = "I input_interaction: Interaction with: 9f2 com.android.launcher/.Launcher"

    def start(self, touch_after=None, profile=PROFILE):
        """The commands of one start; a foreign touch shows up in the log once touch_after was sent."""
        phone, sent = fake_phone({"am start": "Status: ok\nTotalTime: 410\n"})
        plain = phone.shell

        def shell(command):
            out = plain(command)
            touched = touch_after and any(c.startswith(touch_after) for c in sent)
            return self.TOUCH if command.startswith("logcat") and touched else out
        phone.shell = shell
        phone.record = lambda pkg, seconds: sent.append("record") or "recorder"
        phone.finish = lambda recorder: sent.append("finish")
        phone.abandon = lambda recorder: sent.append("abandon")
        phone.fetch = lambda path: sent.append("fetch")
        phone.uptime = lambda: 1000.0
        with patch.object(parts.frames, "read", return_value=[]), patch.object(parts.frames, "trace_end_ms", return_value=16000.0):
            try:
                parts.start(phone, profile, "a.pftrace")
            except Stop:
                sent.append("STOP")
        return [next((k for k in ("input keyevent", "logcat", "am force-stop", "am start") if c.startswith(k)), c) for c in sent
                if c.startswith(("input ", "logcat", "am ")) or " " not in c]

    def test_the_order(self):
        self.assertEqual(self.start(), ["input keyevent", "logcat", "am force-stop", "record", "logcat", "am start", "finish", "fetch"])

    def test_a_touch_after_home_stops_before_the_force_stop(self):
        self.assertEqual(self.start("input keyevent"), ["input keyevent", "logcat", "STOP"])

    def test_a_touch_after_the_force_stop_stops_before_the_launch(self):
        self.assertEqual(self.start("am force-stop"), ["input keyevent", "logcat", "am force-stop", "record", "logcat", "abandon", "STOP"])

    def test_refused_for_a_profile_that_does_not_list_it(self):
        self.assertEqual(self.start(profile=SimpleNamespace(PKG=PKG, SUPPORTS={"flings"}, LAUNCH="x")), ["STOP"])

    def test_the_spike_is_stopped_before_it_is_opened(self):   # an open one would ignore the start options
        phone, sent = fake_phone()
        spike.prepare(phone, "flings", {})
        self.assertEqual([c.split(" ")[1] for c in sent], ["force-stop", "start"])


class Tracing(unittest.TestCase):
    def test_the_buffer_grows_with_the_trace(self):
        for seconds, size_kb in ((16, 131072), (46, 46 * 4096)):
            with patch("perf.device.subprocess.Popen") as popen:
                stdin = popen.return_value.stdin   # record() drops it when the config is written
                Phone("adb", "x").record(PKG, seconds)
            config = stdin.write.call_args.args[0]
            self.assertIn(f"size_kb: {size_kb} ", config); self.assertIn(f"duration_ms: {seconds * 1000}", config)

    def test_a_copy_that_hangs_stops(self):
        with patch("perf.device.subprocess.run", side_effect=subprocess.TimeoutExpired("adb", 1)) as run, self.assertRaises(Stop):
            Phone("adb", "x").fetch("a.pftrace")
        self.assertIsNotNone(run.call_args.kwargs["timeout"])

    def test_uptime(self):
        self.assertEqual(fake_phone({"cat /proc/uptime": "326147.29 1234.00\n"})[0].uptime(), 326147.29)


@patch("time.sleep", lambda s: None)
class BenchPrepare(unittest.TestCase):
    START = "I MuseBench: part=list candidate=compose data=real rows=400 play={}"

    def prepare(self, log, condition="paused", part="flings"):
        phone, sent = fake_phone({"logcat": log})
        bench.prepare(phone, part, {"bench_part": "list", "candidate": "compose", "data": "real", "condition": condition})
        return sent

    def test_force_stops_then_starts_with_the_options_and_keeps_the_line(self):
        sent = self.prepare(self.START.format("false"))
        start = next(i for i, c in enumerate(sent) if c.startswith("am start"))
        self.assertLess(sent.index(f"am force-stop {PKG}"), start)
        self.assertEqual(sent[start], "am start -n com.muse.offlineplayer.bench/com.muse.bench.BenchActivity "
                                      "--es part list --es candidate compose --es data real --ez play false")
        self.assertEqual(bench.start_line, "part=list candidate=compose data=real rows=400 play=false")

    def test_a_missing_or_different_start_line_stops(self):
        for log in ("", self.START.format("true"), self.START.format("false").replace("compose", "composer")):
            with self.subTest(log=log), self.assertRaises(Stop): self.prepare(log)

    def test_playing_needs_the_silent_player(self):
        line = self.START.format("true")
        self.prepare(line + "\nI MuseBench: silent=playing", "playing")
        for more in ("\nI MuseBench: silent=error no-song", "\nI MuseBench: silent=error ERROR_CODE_IO", ""):
            with self.subTest(more=more), self.assertRaises(Stop): self.prepare(line + more, "playing")

    def test_song_changes_start_in_the_open_player(self):
        self.assertEqual(inputs(self.prepare(self.START.format("false"), part="song-changes")), ["input tap 540 2180"])


if __name__ == "__main__":
    unittest.main()
