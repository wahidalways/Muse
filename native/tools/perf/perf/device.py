"""One Android device over adb: guarded gestures, and what can be read from it."""

import re
import subprocess
import xml.etree.ElementTree as ET

from perf.verdict import MIN_BATTERY_CHARGING, MIN_BATTERY_UNPLUGGED

POWERAMP = "com.maxmpz.audioplayer"
TOP_PERCENT = 15  # message banners sit there
TRACE_ON_PHONE = "/data/misc/perfetto-traces/muse-perf.pftrace"
SCREEN_ON_PHONE = "/data/local/tmp/muse-perf-ui.xml"
MIN_BUFFER_KB = 131072
BUFFER_KB_PER_S = 4096  # traces of 2026-12-30 held about 2.4 MB a second
TRACE_CONFIG = """buffers { size_kb: %d fill_policy: RING_BUFFER }
data_sources { config { name: "linux.ftrace" ftrace_config {
  ftrace_events: "sched/sched_switch" ftrace_events: "sched/sched_waking" ftrace_events: "power/cpu_frequency"
  atrace_categories: "gfx" atrace_categories: "view" atrace_categories: "input" atrace_categories: "dalvik"
  atrace_apps: "%s" } } }
data_sources { config { name: "android.surfaceflinger.frametimeline" } }
data_sources { config { name: "linux.process_stats" process_stats_config { scan_all_processes_on_start: true } } }
duration_ms: %d
"""
GFX = {
    "gfx_frames": r"Total frames rendered: (\d+)", "gfx_janky_pct": r"Janky frames: \d+ \(([\d.]+)%\)",
    "gfx_p50": r"50th percentile: (\d+)ms", "gfx_p90": r"90th percentile: (\d+)ms",
    "gfx_p95": r"95th percentile: (\d+)ms", "gfx_p99": r"99th percentile: (\d+)ms",
}


class Stop(Exception):
    """A plain reason to stop. Nothing is sent to the phone after it."""


class Phone:
    def __init__(self, adb, serial, shell=None):
        if not serial:
            raise Stop("no device named: set ANDROID_SERIAL")
        self._adb = [adb, "-s", serial]
        self.shell = shell or self._shell
        self.checked_until = 0.0  # the phone's clock at the last look for foreign touches
        self._boxes = {}
        self._size = None

    def _shell(self, command):
        try:
            done = subprocess.run([*self._adb, "shell", command], stdin=subprocess.DEVNULL, capture_output=True,
                                  encoding="utf-8", errors="replace", timeout=120)
        except subprocess.TimeoutExpired:
            raise Stop(f"the phone did not answer: {command}") from None
        # grep that finds nothing also exits non-zero, so only adb's own errors and refused gestures count
        if done.returncode and (command.startswith("input ") or re.match(r"(adb(\.exe)?|error):", done.stderr)):
            raise Stop(f"adb failed: {command}: {done.stderr.strip()}")
        return done.stdout

    # Guards

    def _front(self, pkg):
        """None when the app is in front of a lit screen, otherwise what is."""
        out = self.shell("dumpsys window | grep -E 'mCurrentFocus|mAwake='")
        if "mAwake=false" in out:
            return "the screen is off"
        windows = [w for w in re.findall(r"mCurrentFocus=(.*)", out) if w.strip() != "null"]
        ours = windows and all(f" {pkg}/" in w for w in windows)
        return None if ours else f"{pkg} is not in front: {windows}"

    def focused(self, pkg):
        return self._front(pkg) is None

    def _battery(self):
        out = self.shell("dumpsys battery")
        level = re.search(r"^\s*level: (\d+)", out, re.M)
        if not level:
            raise Stop("the battery level cannot be read")
        return int(level[1]), "AC powered: true" in out or "USB powered: true" in out, out

    def check_free(self):
        """No call and enough battery; true or not of whatever app is in front."""
        calls = re.findall(r"mCallState=(\d)", self.shell("dumpsys telephony.registry | grep mCallState"))
        if not calls or any(c != "0" for c in calls):
            raise Stop("a call is up" if calls else "the call state cannot be read")
        # Internet calls don't show in telephony.registry; they change the audio mode.
        if "MODE_NORMAL" not in self.shell("dumpsys audio | grep 'Actual mode'"):
            raise Stop("a call is up (audio mode)")
        level, charging, _ = self._battery()
        if level < (MIN_BATTERY_CHARGING if charging else MIN_BATTERY_UNPLUGGED):
            raise Stop(f"battery {level}%, {'charging' if charging else 'not charging'}")

    def guard(self, pkg):
        self.check_free()
        problem = self._front(pkg)  # last, so it is as fresh as it can be when the gesture goes out
        if problem:
            raise Stop(problem)

    def now(self):
        """The phone's own clock; the PC's may differ."""
        return float(self.shell("date +%s.%N"))

    def uptime(self):
        """Seconds since the phone started: the clock its traces use."""
        return float(self.shell("cat /proc/uptime").split()[0])

    def foreign_touch(self, since_epoch, pkg):
        """True on evidence only. Android logs a touch when it lands on other windows than the one before it."""
        out = self.shell(f"logcat -d -b events -s input_interaction -t {since_epoch:.3f} 2>&1")
        if "logcat:" in out:
            raise Stop(f"the touch log cannot be read: {out.strip()}")
        return any("input_interaction:" in line and f" {pkg}/" not in line for line in out.splitlines())

    def sees_touches(self):
        """Whether this device logs touches at all; without it foreign_touch proves nothing."""
        return "input_interaction:" in self.shell("logcat -d -b events -s input_interaction")

    # Gestures

    def size(self):
        if self._size is None:
            found = re.findall(r"(\d+)x(\d+)", self.shell("wm size"))
            if not found:
                raise Stop("the screen size cannot be read")
            self._size = tuple(map(int, found[-1]))  # an override size comes last
        return self._size

    def _below_banners(self, *ys):
        if any(y * 100 < self.size()[1] * TOP_PERCENT for y in ys):
            raise Stop("top of the screen")

    def tap(self, pkg, x, y):
        self._below_banners(y)
        self.guard(pkg)
        self.shell(f"input tap {x} {y}")

    def swipe(self, pkg, x1, y1, x2, y2, ms):
        self._below_banners(y1, y2)
        self.guard(pkg)
        self.shell(f"input swipe {x1} {y1} {x2} {y2} {ms}")

    def key(self, pkg, code):
        self.guard(pkg)
        self.shell(f"input keyevent {code}")

    def force_stop(self, pkg):
        if pkg == POWERAMP:
            raise Stop("Poweramp is never force-stopped")
        self.shell(f"am force-stop {pkg}")

    def box(self, pkg, label):
        """Left, top, right, bottom of the app's node with this text or description. Read from the screen once."""
        if (pkg, label) not in self._boxes:
            out = self.shell(f"uiautomator dump {SCREEN_ON_PHONE} && cat {SCREEN_ON_PHONE}; rm -f {SCREEN_ON_PHONE}")
            xml = re.search(r"<hierarchy.*</hierarchy>", out, re.S)
            if not xml:
                raise Stop(f"the screen cannot be read: {out.strip()[:200]}")
            node = next((n for n in ET.fromstring(xml[0]).iter("node")
                         if n.get("package") == pkg and label in (n.get("text"), n.get("content-desc"))), None)
            if node is None:
                raise Stop(f'nothing labelled "{label}" in {pkg}')
            self._boxes[pkg, label] = tuple(map(int, re.findall(r"-?\d+", node.get("bounds"))))
        return self._boxes[pkg, label]

    def find(self, pkg, label):
        left, top, right, bottom = self.box(pkg, label)
        return (left + right) // 2, (top + bottom) // 2

    # Reading

    def state(self):
        level, charging, battery = self._battery()
        thermal = re.search(r"Thermal Status: (\d+)", self.shell("dumpsys thermalservice"))
        rate = re.search(r"mActiveRenderFrameRate=([\d.]+)", self.shell("dumpsys display"))
        width, height = self.size()
        return {
            "battery": level,
            "charging": charging,
            "batt_temp_c": int(re.search(r"temperature: (\d+)", battery)[1]) / 10,
            "thermal": int(thermal[1]) if thermal else 0,
            "refresh_hz": round(float(rate[1]), 1) if rate else None,
            # the bench app's silent player has no media session, so started media players count too
            "playing": "PLAYING" in self.shell("dumpsys media_session | grep 'state=PlaybackState'")
                       or bool(re.search(r"state:started.*usage=USAGE_MEDIA\b", self.shell("dumpsys audio | grep 'state:started'"))),
            "battery_saver": self.shell("settings get global low_power").strip() == "1",
            "api": int(self.shell("getprop ro.build.version.sdk")),
            "width": width,
            "height": height,
        }

    def ticks(self, pkg):
        """Processor time used so far, in hundredths of a second. From /proc: the app is not asked."""
        stat = self.shell(f"cat /proc/$(pidof -s {pkg})/stat")
        if ")" not in stat:
            raise Stop(f"{pkg} is not running")
        return _ticks(stat)

    def thread_ticks(self, pkg):
        used = {}
        for line in self.shell(f"for t in /proc/$(pidof -s {pkg})/task/*; do cat $t/stat 2>/dev/null; done").splitlines():
            if ")" in line:
                name = line[line.index("(") + 1:line.rindex(")")]
                used[name] = used.get(name, 0) + _ticks(line)
        return used

    def pss_mb(self, pkg):
        """Asks the app itself: only when nothing moves."""
        total = re.search(r"TOTAL(?: PSS:)?\s+(\d+)", self.shell(f"dumpsys meminfo {pkg}"))
        return round(int(total[1]) / 1024, 1) if total else None

    def gfx(self, pkg):
        """Frame statistics since the last call (or the app's start). Asks the app itself: only when nothing moves."""
        out = self.shell(f"dumpsys gfxinfo {pkg} reset")
        return {key: float(m[1]) for key, rx in GFX.items() if (m := re.search(rx, out))}

    # Traces

    def record(self, pkg, seconds):
        """Start a trace that ends by itself after so many seconds."""
        recorder = subprocess.Popen(
            [*self._adb, "shell", f"rm -f {TRACE_ON_PHONE}; perfetto --txt -c - -o {TRACE_ON_PHONE}"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        recorder.stdin.write(TRACE_CONFIG % (max(MIN_BUFFER_KB, seconds * BUFFER_KB_PER_S), pkg, seconds * 1000))
        recorder.stdin.close()
        recorder.stdin = None  # communicate() would touch it again
        return recorder

    def finish(self, recorder):
        try:
            out, _ = recorder.communicate(timeout=120)
        except subprocess.TimeoutExpired:
            raise Stop("the trace did not end") from None
        if recorder.returncode:
            raise Stop(f"the trace failed: {out.strip()}")

    def abandon(self, recorder):
        """After a stop: drop the PC's side only. The trace on the phone ends by itself; the next one replaces its file."""
        recorder.kill()
        recorder.communicate()

    def fetch(self, path):
        try:
            done = subprocess.run([*self._adb, "pull", TRACE_ON_PHONE, str(path)], stdin=subprocess.DEVNULL,
                                  capture_output=True, text=True, timeout=120)
        except subprocess.TimeoutExpired:
            raise Stop("copying the trace took too long") from None
        if done.returncode:
            raise Stop(f"the trace could not be copied: {done.stderr.strip() or done.stdout.strip()}")
        self.shell(f"rm -f {TRACE_ON_PHONE}")


def stop_on_foreign_touch(phone, pkg):
    """Looks at everything since the last look."""
    now = phone.now()
    if phone.foreign_touch(phone.checked_until, pkg):
        raise Stop("a touch landed on another window; tell the owner")
    phone.checked_until = now


def _ticks(stat):
    fields = stat[stat.rindex(")") + 1:].split()  # a name may hold spaces
    return int(fields[11]) + int(fields[12])
