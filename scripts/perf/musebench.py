"""Muse on-device benchmarks over adb. Python 3 standard library only.

Every run appends one JSON line per measurement to results.jsonl (or --out),
tagged with --label, so a baseline and a later build are compared on the
same scripted actions.

    set ADB=path\\to\\adb.exe   (or have adb on PATH)
    python scripts/perf/musebench.py info
    python scripts/perf/musebench.py --label base-1.5 start --cold 8 --warm 8
    python scripts/perf/musebench.py --label base-1.5 idle --seconds 60
    python scripts/perf/musebench.py --label base-1.5 scroll --flings 12
    python scripts/perf/musebench.py --label base-1.5 tabs --cycles 5
    python scripts/perf/musebench.py --label base-1.5 player --cycles 8
    python scripts/perf/musebench.py --label base-1.5 screenoff --minutes 10
    python scripts/perf/musebench.py --label base-1.5 soak --minutes 20
    python scripts/perf/musebench.py --label base-1.5 mem
    python scripts/perf/musebench.py trace --seconds 15 --out-trace t.pftrace

Scroll/tabs/player find buttons by their accessibility labels (Muse's
content-desc), so they work on any screen size. Start each from Home with a
song loaded in the mini player.
"""

import argparse
import json
import os
import re
import statistics
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

# MUSE_PKG=host.exp.exponent measures Muse running inside Expo Go.
PKG = os.environ.get("MUSE_PKG", "com.muse.offlineplayer")
ADB = os.environ.get("ADB", "adb")
TABS = ["Home", "Library", "Collections", "Settings"]


def sh(cmd, check=False, timeout=120):
    # UTF-8 always: song titles in the screen dump are not in Windows' code page.
    out = subprocess.run([ADB, "shell", cmd], capture_output=True, encoding="utf-8", errors="replace", timeout=timeout)
    if check and out.returncode != 0:
        raise RuntimeError(f"{cmd}: {out.stderr.strip()}")
    return out.stdout


def emit(args, kind, data):
    row = {"label": args.label, "kind": kind, "at": time.strftime("%Y-%m-%dT%H:%M:%S"), **data}
    with open(args.out, "a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")
    print(json.dumps(row, indent=1))


def prop(name):
    return sh(f"getprop {name}").strip()


def pid():
    p = sh(f"pidof {PKG}").split()
    return p[0] if p else None


def launcher():
    out = sh(f"cmd package resolve-activity --brief -c android.intent.category.LAUNCHER {PKG}").strip().splitlines()
    return out[-1].strip() if out and "/" in out[-1] else f"{PKG}/.MainActivity"


# ---- CPU from /proc (clock ticks, normally 100 per second) ----

def thread_ticks(p):
    """{thread name: utime+stime ticks} for every thread of the process."""
    raw = sh(f"for t in /proc/{p}/task/*; do cat $t/stat 2>/dev/null; echo; done")
    ticks = {}
    for line in raw.splitlines():
        m = re.match(r"\d+ \((.*)\) \S (.*)", line)
        if not m:
            continue
        fields = m.group(2).split()
        # After the state field: utime is field 14, stime 15 (1-based) of the full line.
        name = m.group(1)
        ticks[name] = ticks.get(name, 0) + int(fields[10]) + int(fields[11])
    return ticks


def process_ticks(p):
    """utime+stime of the whole process, including threads that already exited."""
    fields = re.match(r"\d+ \(.*\) \S (.*)", sh(f"cat /proc/{p}/stat")).group(1).split()
    return int(fields[10]) + int(fields[11])


def cpu_window(seconds, during=None):
    p = pid()
    if not p:
        raise SystemExit("Muse is not running")
    hz = 100
    before, total_before, t0 = thread_ticks(p), process_ticks(p), time.time()
    if during:
        during()
    else:
        time.sleep(seconds)
    after, total_after, t1 = thread_ticks(p), process_ticks(p), time.time()
    wall = t1 - t0
    per = {n: (after.get(n, 0) - before.get(n, 0)) * 1000 / hz for n in after}
    top = dict(sorted(((n, round(v)) for n, v in per.items() if v > 0), key=lambda kv: -kv[1])[:12])
    total = (total_after - total_before) * 1000 / hz
    return {"wall_s": round(wall, 1), "cpu_ms": round(total), "cpu_pct_one_core": round(100 * total / 1000 / wall, 2), "threads_ms": top}


# ---- Frames ----

def gfx_reset():
    sh(f"dumpsys gfxinfo {PKG} reset")


def gfx_read():
    raw = sh(f"dumpsys gfxinfo {PKG}")
    keys = {
        "total_frames": r"Total frames rendered: (\d+)",
        "janky_frames": r"Janky frames: (\d+)",
        "janky_pct": r"Janky frames: \d+ \(([\d.]+)%\)",
        "p50_ms": r"50th percentile: (\d+)ms",
        "p90_ms": r"90th percentile: (\d+)ms",
        "p95_ms": r"95th percentile: (\d+)ms",
        "p99_ms": r"99th percentile: (\d+)ms",
        "missed_vsync": r"Number Missed Vsync: (\d+)",
        "slow_ui_thread": r"Number Slow UI thread: (\d+)",
        "slow_draw": r"Number Slow issue draw commands: (\d+)",
        "slow_bitmap": r"Number Slow bitmap uploads: (\d+)",
        "deadline_missed": r"Number Frame deadline missed: (\d+)",
        "gpu_p90_ms": r"90th gpu percentile: (\d+)ms",
    }
    out = {}
    for k, rx in keys.items():
        m = re.search(rx, raw)
        if m:
            out[k] = float(m.group(1)) if "." in m.group(1) else int(m.group(1))
    return out


# ---- Memory ----

def meminfo():
    raw = sh(f"dumpsys meminfo {PKG}")
    out = {}
    for key, rx in {
        "total_pss_kb": r"TOTAL PSS:\s+(\d+)",
        "total_rss_kb": r"TOTAL RSS:\s+(\d+)",
        "java_heap_kb": r"Java Heap:\s+(\d+)",
        "native_heap_kb": r"Native Heap:\s+(\d+)",
        "code_kb": r"Code:\s+(\d+)",
        "stack_kb": r"Stack:\s+(\d+)",
        "graphics_kb": r"Graphics:\s+(\d+)",
        "private_other_kb": r"Private Other:\s+(\d+)",
        "system_kb": r"System:\s+(\d+)",
        "views": r"Views:\s+(\d+)",
        "activities": r"Activities:\s+(\d+)",
    }.items():
        m = re.search(rx, raw)
        if m:
            out[key] = int(m.group(1))
    if "total_pss_kb" not in out:
        m = re.search(r"TOTAL\s+(\d+)", raw)
        if m:
            out["total_pss_kb"] = int(m.group(1))
    return out


# ---- UI by accessibility label ----

def ui_nodes():
    for _ in range(3):
        # A failed dump (no idle state, as in Expo Go) leaves the last file behind: never read a stale screen.
        sh("rm -f /sdcard/muse-ui.xml")
        sh("uiautomator dump /sdcard/muse-ui.xml", timeout=60)
        xml = sh("cat /sdcard/muse-ui.xml")
        if xml.strip().startswith("<?xml"):
            return ET.fromstring(xml)
        time.sleep(1)
    raise RuntimeError("uiautomator could not read the screen (it waits for the UI to go idle)")


def find(root, desc_prefix):
    for node in root.iter("node"):
        d = node.get("content-desc", "") or node.get("text", "")
        if d.startswith(desc_prefix):
            x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
            return ((x1 + x2) // 2, (y1 + y2) // 2)
    return None


def guard():
    """Stops the run if anything other than the app is in front (a call screen, a dialog), so it never gets tapped."""
    if PKG not in sh("dumpsys window | grep mCurrentFocus"):
        raise SystemExit(f"{PKG} is not in front; stopped so nothing else gets tapped")


def tap(xy):
    guard()
    sh(f"input tap {xy[0]} {xy[1]}")


def screen_size():
    m = re.search(r"(\d+)x(\d+)", sh("wm size"))
    return int(m.group(1)), int(m.group(2))


# ---- Commands ----

def cmd_info(args):
    mem = sh("cat /proc/meminfo")
    total = re.search(r"MemTotal:\s+(\d+)", mem)
    disp = sh("dumpsys display")
    rates = sorted({round(float(r), 1) for r in re.findall(r"fps=([\d.]+)", disp)})
    pkg = sh(f"dumpsys package {PKG}")
    emit(args, "info", {
        "model": prop("ro.product.model"), "maker": prop("ro.product.manufacturer"),
        "soc": prop("ro.soc.model") or prop("ro.board.platform"), "android": prop("ro.build.version.release"),
        "sdk": prop("ro.build.version.sdk"), "ram_mb": int(total.group(1)) // 1024 if total else None,
        "refresh_rates": rates, "screen": "x".join(map(str, screen_size())),
        "muse_version": (re.search(r"versionName=(\S+)", pkg) or [None, None])[1],
        "muse_code": (re.search(r"versionCode=(\d+)", pkg) or [None, None])[1],
        "battery_saver": sh("settings get global low_power").strip(),
        "thermal": (re.search(r"Thermal Status: (\d+)", sh("dumpsys thermalservice")) or [None, None])[1],
    })


def am_start():
    out = sh(f"am start -W -n {launcher()}", timeout=60)
    get = lambda k: int(m.group(1)) if (m := re.search(rf"{k}: (\d+)", out)) else None
    state = re.search(r"LaunchState: (\w+)", out)
    return {"total_ms": get("TotalTime"), "wait_ms": get("WaitTime"), "state": state.group(1) if state else None}


def summary(values):
    v = [x for x in values if x is not None]
    return {"n": len(v), "median": statistics.median(v) if v else None, "min": min(v) if v else None, "max": max(v) if v else None}


def cmd_start(args):
    cold, warm = [], []
    for _ in range(args.cold):
        sh(f"am force-stop {PKG}")
        time.sleep(2)
        cold.append(am_start())
        time.sleep(4)
    for _ in range(args.warm):
        sh("input keyevent KEYCODE_HOME")
        time.sleep(2)
        warm.append(am_start())
        time.sleep(3)
    emit(args, "start", {
        "cold_total_ms": summary([r["total_ms"] for r in cold]), "cold_runs": cold,
        "warm_total_ms": summary([r["total_ms"] for r in warm]), "warm_runs": warm,
        "after_start": meminfo(),
    })


def cmd_idle(args):
    # Frames drawn while nothing is touched: anything above ~0 is an animation that never rests.
    gfx_reset()
    cpu = cpu_window(args.seconds)
    emit(args, "idle", {"seconds": args.seconds, **cpu, "frames": gfx_read(), "mem": meminfo()})


def fling(w, h, up=True, ms=120):
    x = w // 2
    a, b = (int(h * 0.75), int(h * 0.3)) if up else (int(h * 0.3), int(h * 0.75))
    guard()
    sh(f"input swipe {x} {a} {x} {b} {ms}")


def cmd_scroll(args):
    root = ui_nodes()
    lib = find(root, args.tab)
    if not lib:
        raise SystemExit(f"{args.tab} tab not found on screen")
    tap(lib)
    time.sleep(1.5)
    w, h = screen_size()
    gfx_reset()

    def run():
        for i in range(args.flings):
            fling(w, h, up=i < args.flings // 2)
            time.sleep(0.6)

    cpu = cpu_window(0, during=run)
    emit(args, "scroll", {"tab": args.tab, "flings": args.flings, **cpu, "frames": gfx_read()})


def cmd_tabs(args):
    root = ui_nodes()
    spots = {t: find(root, t) for t in TABS}
    missing = [t for t, xy in spots.items() if not xy]
    if missing:
        raise SystemExit(f"tabs not found: {missing}")
    gfx_reset()

    def run():
        for _ in range(args.cycles):
            for t in TABS[1:] + TABS[:1]:
                tap(spots[t])
                time.sleep(0.8)

    cpu = cpu_window(0, during=run)
    emit(args, "tabs", {"switches": args.cycles * len(TABS), **cpu, "frames": gfx_read()})


def cmd_player(args):
    root = ui_nodes()
    mini = find(root, "Open full music player")
    if not mini:
        raise SystemExit("mini player not found (play a song first, from Home)")
    gfx_reset()

    def run():
        for _ in range(args.cycles):
            tap(mini)
            time.sleep(1.2)
            guard(); sh("input keyevent KEYCODE_BACK")
            time.sleep(1.2)

    cpu = cpu_window(0, during=run)
    emit(args, "player", {"cycles": args.cycles, **cpu, "frames": gfx_read()})


def cmd_screenoff(args):
    # Start with music playing. The screen goes off, Muse keeps playing.
    sh("input keyevent KEYCODE_SLEEP")
    time.sleep(5)
    cpu = cpu_window(args.minutes * 60)
    wakelocks = re.findall(r".*muse.*|.*ExoPlayer.*|.*AudioMix.*", sh("dumpsys power"), re.I)[:10]
    sh("input keyevent KEYCODE_WAKEUP")
    emit(args, "screenoff", {"minutes": args.minutes, **cpu, "mem": meminfo(), "wakelocks": wakelocks})


def cmd_soak(args):
    w, h = screen_size()
    root = ui_nodes()
    spots = {t: find(root, t) for t in TABS}
    mini = find(root, "Open full music player")
    samples = []
    end = time.time() + args.minutes * 60
    while time.time() < end:
        for t in TABS[1:] + TABS[:1]:
            if spots[t]:
                tap(spots[t])
                time.sleep(0.8)
                for i in range(4):
                    fling(w, h, up=i < 2)
                    time.sleep(0.5)
        if mini:
            tap(mini)
            time.sleep(1.2)
            guard(); sh("input keyevent KEYCODE_BACK")
            time.sleep(1.2)
        m = meminfo()
        samples.append({"t_s": round(args.minutes * 60 - (end - time.time())), **{k: m.get(k) for k in ("total_pss_kb", "java_heap_kb", "native_heap_kb", "graphics_kb")}})
        print(samples[-1])
    emit(args, "soak", {"minutes": args.minutes, "samples": samples, "crashes": crash_count()})


def cmd_leak(args):
    """One kind of action, repeated, with memory sampled each round: which action makes memory grow."""
    w, h = screen_size()
    root = ui_nodes()
    spots = {t: find(root, t) for t in TABS}
    mini = find(root, "Open full music player")
    if args.action == "scroll" and spots.get("Library"):
        tap(spots["Library"])
        time.sleep(1.5)

    def once():
        if args.action == "tabs":
            for t in TABS[1:] + TABS[:1]:
                tap(spots[t])
                time.sleep(0.8)
        elif args.action == "player":
            tap(mini)
            time.sleep(1.2)
            guard(); sh("input keyevent KEYCODE_BACK")
            time.sleep(1.2)
        elif args.action == "scroll":
            for i in range(4):
                fling(w, h, up=i < 2)
                time.sleep(0.5)
        else:
            time.sleep(3)

    pick = lambda m: {k: m.get(k) for k in ("total_pss_kb", "native_heap_kb", "graphics_kb", "java_heap_kb")}
    samples = [{"round": 0, **pick(meminfo())}]
    end = time.time() + args.minutes * 60
    rounds = 0
    while time.time() < end:
        once()
        rounds += 1
        if rounds % args.every == 0:
            samples.append({"round": rounds, **pick(meminfo())})
            print(samples[-1])
    first, last = samples[0], samples[-1]
    emit(args, "leak", {"action": args.action, "minutes": args.minutes, "rounds": rounds,
                        "native_growth_kb": last["native_heap_kb"] - first["native_heap_kb"],
                        "graphics_growth_kb": last["graphics_kb"] - first["graphics_kb"],
                        "pss_growth_kb": last["total_pss_kb"] - first["total_pss_kb"], "samples": samples})


def crash_count():
    """Crash and ANR reports Android kept for Muse (all time, so compare before and after a run)."""
    return {tag: sh(f"dumpsys dropbox --print {tag}").count(f"Process: {PKG}") for tag in ("data_app_crash", "data_app_anr", "data_app_native_crash")}


def cmd_mem(args):
    emit(args, "mem", meminfo())


def cmd_trimtest(args):
    # Android's low-memory signals, then the app must still answer and keep its state.
    before = meminfo()
    for level in ("RUNNING_MODERATE", "RUNNING_LOW", "RUNNING_CRITICAL"):
        sh(f"am send-trim-memory {PKG} {level}")
        time.sleep(2)
    emit(args, "trim", {"before": before, "after": meminfo(), "alive": pid() is not None})


TRACE_CFG = """
buffers { size_kb: 65536 fill_policy: RING_BUFFER }
data_sources { config { name: "linux.ftrace" ftrace_config {
  ftrace_events: "sched/sched_switch" ftrace_events: "power/cpu_frequency" ftrace_events: "power/cpu_idle"
  atrace_categories: "gfx" atrace_categories: "view" atrace_categories: "input" atrace_categories: "dalvik"
  atrace_categories: "am" atrace_categories: "wm" atrace_categories: "audio" atrace_apps: "%s" } } }
data_sources { config { name: "android.surfaceflinger.frametimeline" } }
data_sources { config { name: "linux.process_stats" process_stats_config { scan_all_processes_on_start: true proc_stats_poll_ms: 1000 } } }
data_sources { config { name: "android.power" android_power_config { battery_poll_ms: 1000 collect_power_rails: true } } }
duration_ms: %d
"""


def cmd_trace(args):
    cfg = TRACE_CFG % (PKG, args.seconds * 1000)
    p = subprocess.run([ADB, "shell", "perfetto", "--txt", "-c", "-", "-o", "/data/misc/perfetto-traces/muse.pftrace"],
                       input=cfg, capture_output=True, text=True, timeout=args.seconds + 60)
    print(p.stdout, p.stderr)
    subprocess.run([ADB, "pull", "/data/misc/perfetto-traces/muse.pftrace", args.out_trace])
    print("open it at https://ui.perfetto.dev")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", default="run")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "results.jsonl"))
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("info")
    s = sub.add_parser("start"); s.add_argument("--cold", type=int, default=8); s.add_argument("--warm", type=int, default=8)
    s = sub.add_parser("idle"); s.add_argument("--seconds", type=int, default=60)
    s = sub.add_parser("scroll"); s.add_argument("--flings", type=int, default=12); s.add_argument("--tab", default="Library")
    s = sub.add_parser("tabs"); s.add_argument("--cycles", type=int, default=5)
    s = sub.add_parser("player"); s.add_argument("--cycles", type=int, default=8)
    s = sub.add_parser("screenoff"); s.add_argument("--minutes", type=int, default=10)
    s = sub.add_parser("soak"); s.add_argument("--minutes", type=int, default=20)
    s = sub.add_parser("leak"); s.add_argument("--action", choices=["tabs", "player", "scroll", "idle"], required=True)
    s.add_argument("--minutes", type=int, default=3); s.add_argument("--every", type=int, default=3)
    sub.add_parser("mem")
    sub.add_parser("trimtest")
    s = sub.add_parser("trace"); s.add_argument("--seconds", type=int, default=15); s.add_argument("--out-trace", default="muse.pftrace")
    args = ap.parse_args()
    globals()["cmd_" + args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
