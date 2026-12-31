"""One measured run, and the command line. See README.md."""

import argparse
import importlib
import json
import os
import re
import sys
import time
from pathlib import Path

from perf import frames, parts
from perf.device import Phone, Stop, stop_on_foreign_touch
from perf.report import report
from perf.verdict import RUNS, void_reason

HOME = Path(__file__).resolve().parents[1]
TRACES = HOME / "traces"
RESULTS = HOME / "results" / "results.jsonl"
PROFILES = ("bench", "spike", "muse211", "poweramp")
REST_S = 4
TRACE_TAIL_S = 5
EXTRA_RUNS = 2
FIRST_TRACED_API = 31


def load():
    return [json.loads(line) for line in RESULTS.read_text(encoding="utf-8").splitlines()] if RESULTS.exists() else []


def _movement_is_expected(part, condition):
    """Where frames at the end are the result itself, or a playing song's moving seek bar."""
    return part in ("idle", "start") or (condition == "playing" and part in ("song-changes", "seek-drag"))


def _trace_problem(trace, began_s, ended_s):
    """Why the trace cannot speak for the whole part, or None. Never looks at its frames."""
    if frames.lost_data(trace):
        return "trace lost data"
    recorded = frames.recorded_s(trace)
    if not recorded or recorded[0] > began_s or recorded[1] < ended_s + REST_S:
        return "trace too short"
    return None


def measure(phone, profile, part, label, condition, traced):
    pkg = profile.PKG
    number = 1 + max((r["run"] for r in load() if (r["label"], r["part"]) == (label, part)), default=0)
    phone.guard(pkg)
    stop_on_foreign_touch(phone, pkg)
    parts.locate(phone, profile, part)
    before = {**phone.state(), "focused": True}
    old = before["api"] < FIRST_TRACED_API
    traced = traced and not old
    trace = TRACES / f"{label}-{part}-{number}.pftrace"
    TRACES.mkdir(exist_ok=True)

    recorder, extra, cpu, threads, wall = None, {}, None, None, None
    try:
        if part == "start":
            extra = parts.start(phone, profile, trace if traced else None)
            began, ended = extra.pop("launched_s")
        else:
            if traced:
                recorder = phone.record(pkg, parts.LEAD_S + parts.SECONDS[part] + TRACE_TAIL_S)
            time.sleep(parts.LEAD_S)
            threads_before, ticks_before = phone.thread_ticks(pkg), phone.ticks(pkg)
            began = phone.uptime()
            wall = parts.PARTS[part](phone, profile)
            ended = phone.uptime()
            time.sleep(REST_S)
            ticks, threads_after = phone.ticks(pkg) - ticks_before, phone.thread_ticks(pkg)
            cpu = round(ticks / wall, 1)  # 100 ticks a second, so ticks per second are percent
            used = {name: round((t - threads_before.get(name, 0)) / wall, 1) for name, t in threads_after.items()}
            threads = dict(sorted(used.items(), key=lambda item: -item[1])[:5])
            if recorder:  # let the trace end first, so nothing read from the app can put a frame into it
                phone.finish(recorder)
    except BaseException:
        if recorder:
            phone.abandon(recorder)
        raise
    stop_on_foreign_touch(phone, pkg)
    pss = phone.pss_mb(pkg)
    if old:
        extra |= {"weaker_check": True, **phone.gfx(pkg)}
    after = {**phone.state(), "focused": phone.focused(pkg)}
    touch_check = phone.sees_touches()

    counts, problem = {"frames": None}, None
    if traced:
        if recorder:
            phone.fetch(trace)
        problem = _trace_problem(str(trace), began, ended)
        drawn = frames.read(str(trace), pkg)
        if drawn is None and part == "idle" and not problem and frames.has_process(str(trace), pkg):
            drawn = []  # the app was there and drew nothing: rest
        if drawn is not None:
            counts = frames.count(drawn, frames.trace_end_ms(str(trace)), frames.recording_start_ms(str(trace)))
            if not counts["frames"] and part != "idle":
                counts = {"frames": None}  # gestures that drew nothing prove nothing
        frames.close(str(trace))
    expected = _movement_is_expected(part, condition)
    after["rest_ms"] = REST_S * 1000 if expected else counts.get("rest_ms", REST_S * 1000)
    if not old and None in (before["refresh_hz"], after["refresh_hz"]):
        problem = problem or "refresh rate unreadable"
    void = problem or void_reason(before, after, {"refresh_hz": before["refresh_hz"], "playing": condition == "playing",
                                                  "battery_saver": condition == "saver"})
    keep = traced and bool(void or counts["frames"] is None or counts["app"] or counts["unclear"])
    if traced and not keep:
        trace.unlink()

    del before["focused"]
    row = {
        "label": label, "profile": profile.__name__.rpartition(".")[2], "pkg": pkg, "part": part, "condition": condition,
        "run": number, "traced": traced, "at": time.strftime("%Y-%m-%dT%H:%M:%S"), **before,
        "wall_s": None if wall is None else round(wall, 1), "cpu_pct_one_core": cpu, "threads": threads, "pss_mb": pss,
        **counts, **extra, "void": void, "trace": trace.name if keep else None,
        "bench": getattr(profile, "start_line", None), "touch_check": touch_check,
    }
    with RESULTS.open("a", encoding="utf-8") as out:
        out.write(json.dumps(row, ensure_ascii=False) + "\n")
    return row


def repeat(one, kinds, wanted):
    """Take turns between the kinds until each has its good runs; void runs are repeated, at most two extra a kind."""
    left, spare = dict.fromkeys(kinds, wanted), dict.fromkeys(kinds, EXTRA_RUNS)
    while any(left.values()):
        for traced in kinds:
            if not left[traced]:
                continue
            if one(traced)["void"] is None:
                left[traced] -= 1
            elif spare[traced]:
                spare[traced] -= 1
            else:
                left[traced] = 0  # the report says incomplete


def _arguments(argv):
    parser = argparse.ArgumentParser(prog="python -m perf.run", epilog="also: report LABEL [--against L] [--floor L]; explain TRACE PKG")
    parser.add_argument("profile", choices=PROFILES)
    parser.add_argument("part", choices=[*parts.PARTS, "start"])
    parser.add_argument("--label", required=True)
    parser.add_argument("--condition", choices=["paused", "playing", "saver"], default="paused")
    parser.add_argument("--runs", type=int)
    parser.add_argument("--only", choices=["traced", "untraced"])
    parser.add_argument("--bench-part", choices=["list", "sheet", "seek"])
    parser.add_argument("--candidate")
    parser.add_argument("--data", choices=["real", "synthetic"])
    args = parser.parse_args(argv)
    profile = importlib.import_module(f"perf.profiles.{args.profile}")
    bench = (args.bench_part, args.candidate, args.data)
    if args.part not in profile.SUPPORTS:
        parser.error(f"{args.profile} does not support {args.part}")
    if not re.fullmatch(r"[\w.-]+", args.label):  # it names files
        parser.error("a label holds letters, digits, dots, dashes and underscores only")
    if args.profile == "bench" and not all(bench):
        parser.error("bench needs --bench-part, --candidate and --data")
    if args.profile != "bench" and any(bench):
        parser.error("--bench-part, --candidate and --data are for the bench profile only")
    if args.condition == "playing" and args.profile != "bench":
        parser.error("only the bench app's silent player may play")
    if args.part == "start" and args.only == "untraced":
        parser.error("start is always traced")
    if args.runs is not None and args.runs < 1:
        parser.error("--runs must be 1 or more")
    if args.runs is None:
        args.runs = 1 if args.part == "idle" else RUNS
    return args, profile


def _run(argv):
    args, profile = _arguments(argv)
    serial = os.environ.get("ANDROID_SERIAL")
    if not serial:
        raise Stop("ANDROID_SERIAL is not set, and this tool does not guess a device")
    if not hasattr(profile, "prepare"):
        raise Stop(f"the {args.profile} profile has no targets yet")
    phone = Phone(os.environ.get("ADB", "D:/android-build/sdk/platform-tools/adb.exe"), serial)
    phone.check_free()
    phone.checked_until = phone.now()
    profile.prepare(phone, args.part, vars(args))
    old = phone.state()["api"] < FIRST_TRACED_API
    if old:
        phone.gfx(profile.PKG)  # leave the app's start out of the first run
    kinds = {"traced": (True,), "untraced": (False,), None: (True, False)}[args.only]
    if args.part == "start":
        kinds = (True,)
    elif old:
        kinds = (False,)

    def one(traced):
        row = measure(phone, profile, args.part, args.label, args.condition, traced)
        print(json.dumps({k: row.get(k) for k in ("run", "traced", "frames", "app", "unclear", "rest_ms", "cpu_pct_one_core",
                                                  "wall_s", "pss_mb", "first_frame_ms", "settled_ms", "void", "trace")}), flush=True)
        return row
    repeat(one, kinds, args.runs)


def main(argv):
    if argv[:1] == ["report"]:
        parser = argparse.ArgumentParser(prog="python -m perf.run report")
        parser.add_argument("label")
        parser.add_argument("--against")
        parser.add_argument("--floor")
        args = parser.parse_args(argv[1:])
        print(report(load(), args.label, args.against, args.floor))
        return 0
    if argv[:1] == ["explain"]:
        parser = argparse.ArgumentParser(prog="python -m perf.run explain")
        parser.add_argument("trace")
        parser.add_argument("pkg")
        args = parser.parse_args(argv[1:])
        print(frames.explain(args.trace, args.pkg))
        return 0
    try:
        _run(argv)
    except Stop as stop:
        print(f"STOP: {stop}", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
