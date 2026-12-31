"""Frames of one app in a Perfetto trace, counted by Android's own per-frame verdict.

Every _ms time here is counted from the trace's start."""

import atexit
from collections import Counter
from dataclasses import dataclass

from perfetto.trace_processor import TraceProcessor

from perf.verdict import classify

REST_GAP_MS = 50
WORST_FIRST = ("app", "unclear", "system", "stuffing", "ok")


@dataclass
class Frame:
    token: int
    start_ms: float
    dur_ms: float | None  # None when the frame is unfinished in the trace
    deadline_ms: float | None  # None when the trace has no expected slot for the frame
    headroom_ms: float | None  # None when either of the two above is
    cls: str
    jank_type: str
    after_rest: bool


def merge(rows: list[dict]) -> list[Frame]:
    """One frame per token: the worst row gives the verdict, the longest finished row (with a slot) the times."""
    tokens: dict[int, list[dict]] = {}
    for row in rows:
        tokens.setdefault(row["token"], []).append(row)
    frames = []
    for token, group in tokens.items():
        worst = min(group, key=lambda r: WORST_FIRST.index(classify(r["jank_type"])))
        times = max(group, key=lambda r: (r["dur"] >= 0, r["expected_dur"] is not None, r["dur"]))
        slot, budget, dur = times["expected_ts"], times["expected_dur"], times["dur"]
        finished, slotted = dur >= 0, slot is not None and budget is not None and budget >= 0
        frames.append(Frame(token, times["ts"] / 1e6,
                            dur / 1e6 if finished else None,
                            budget / 1e6 if slotted else None,
                            (slot + budget - times["ts"] - dur) / 1e6 if finished and slotted else None,
                            classify(worst["jank_type"]), worst["jank_type"], False))
    frames.sort(key=lambda f: f.start_ms)
    drawn_until = float("-inf")  # an unfinished frame counts up to its start
    for frame in frames:
        frame.after_rest = frame.start_ms - drawn_until > REST_GAP_MS
        drawn_until = max(drawn_until, frame.start_ms + (frame.dur_ms or 0))
    return frames


_opened: dict[str, TraceProcessor] = {}  # opening a trace takes seconds


def _open(trace_path: str) -> TraceProcessor:
    if trace_path not in _opened:
        _opened[trace_path] = TraceProcessor(trace=trace_path)
    return _opened[trace_path]


def close(trace_path: str | None = None) -> None:
    """Drop one loaded trace, or all of them, so an overwritten file is read again."""
    for path in list(_opened) if trace_path is None else [trace_path]:
        if path in _opened:
            _opened.pop(path).close()


atexit.register(close)


def _query(trace_path: str, sql: str) -> list:
    return list(_open(trace_path).query(sql))


def _bounds(trace_path: str):
    return _query(trace_path, "select start_ts, end_ts from trace_bounds")[0]


def _upid(trace_path: str, pkg: str):
    return next(iter(_query(trace_path, f"select upid, pid from process where name = '{pkg}' order by pid desc limit 1")), None)


def trace_end_ms(trace_path: str) -> float:
    bounds = _bounds(trace_path)
    return (bounds.end_ts - bounds.start_ts) / 1e6


def recorded_s(trace_path: str) -> tuple[float, float] | None:
    """The phone's uptime when every source had started and when the last was flushed; None if the trace doesn't say.

    Not the trace's bounds: those can begin with a frame older than the recording."""
    said = {r.name: r.int_value / 1e9 for r in _query(trace_path, "select name, int_value from metadata "
            "where name in ('all_data_source_started_ns', 'all_data_source_flushed_ns') and int_value > 0")}
    return (said["all_data_source_started_ns"], said["all_data_source_flushed_ns"]) if len(said) == 2 else None


def recording_start_ms(trace_path: str) -> float:
    """Where the recording began, counted like every frame; before any frame if the trace doesn't say."""
    recorded = recorded_s(trace_path)
    return recorded[0] * 1000 - _bounds(trace_path).start_ts / 1e6 if recorded else float("-inf")


def _ended_before(frame: Frame, start_ms: float) -> bool:
    """Android can hand a trace a frame from before it began; that frame is not part of the run.

    One that began before the recording and never finished is left out too."""
    return frame.start_ms + (frame.dur_ms or 0) < start_ms


def lost_data(trace_path: str) -> bool:
    return any(r.value > 0 and (r.severity == "data_loss" or r.name == "traced_buf_chunks_overwritten")
               for r in _query(trace_path, "select name, severity, value from stats"))


def has_process(trace_path: str, pkg: str) -> bool:
    return _upid(trace_path, pkg) is not None


def read(trace_path: str, pkg: str) -> list[Frame] | None:
    process = _upid(trace_path, pkg)
    if process is None:
        return None
    t0 = _bounds(trace_path).start_ts
    rows = _query(trace_path, f"""select a.name token, a.ts - {t0} ts, a.dur, a.jank_type,
        e.ts - {t0} expected_ts, e.dur expected_dur
      from actual_frame_timeline_slice a
      left join expected_frame_timeline_slice e on e.upid = a.upid and e.name = a.name
      where a.upid = {process.upid} order by a.ts""")
    if not rows:
        return None
    return merge([{"token": int(r.token), "ts": r.ts, "dur": r.dur, "jank_type": r.jank_type,
                   "expected_ts": r.expected_ts, "expected_dur": r.expected_dur} for r in rows])


def count(frames: list[Frame], trace_end_ms: float, start_ms: float = float("-inf")) -> dict:
    found = len(frames)
    frames = [f for f in frames if not _ended_before(f, start_ms)]
    classes = Counter(f.cls for f in frames)
    budgets = Counter(f.deadline_ms for f in frames if f.deadline_ms is not None)
    return {
        "frames": len(frames),
        "before_start": found - len(frames),
        **{cls: classes[cls] for cls in ("app", "system", "stuffing", "unclear")},
        "unfinished": sum(f.dur_ms is None for f in frames),
        "app_after_rest": sum(f.cls == "app" and f.after_rest for f in frames),
        "min_headroom_ms": min((f.headroom_ms for f in frames if f.headroom_ms is not None), default=None),
        "deadline_ms": budgets.most_common(1)[0][0] if budgets else None,
        "rest_ms": trace_end_ms - max((f.start_ms + (f.dur_ms or 0) for f in frames), default=0),
    }


def explain(trace_path: str, pkg: str) -> str:
    """What ran in each frame blamed on the app."""
    frames = read(trace_path, pkg)
    if frames is None:
        return f"no frame verdicts for {pkg}"
    process = _upid(trace_path, pkg)
    t0 = _bounds(trace_path).start_ts
    began_ms = recording_start_ms(trace_path)

    def q(sql):
        return _query(trace_path, sql)

    def utid(where):
        rows = q(f"select utid from thread where upid = {process.upid} and {where} limit 1")
        return rows[0].utid if rows else -1

    main, render = utid(f"tid = {process.pid}"), utid("name = 'RenderThread'")
    out = []

    def tree(thread, a, b, deep=6):
        for r in q(f"""select s.name, s.ts, s.dur, s.depth from slice s join thread_track tt on s.track_id = tt.id
              where tt.utid = {thread} and s.ts < {b} and s.ts + s.dur > {a} and s.dur >= 300000 and s.depth <= {deep}
              order by s.ts, s.depth"""):
            out.append(f"      {'  ' * r.depth}{(r.ts - a) / 1e6:6.1f} +{r.dur / 1e6:5.1f}  {r.name[:80]}")

    for i, f in enumerate(frames):
        if f.cls != "app" or _ended_before(f, began_ms):
            continue
        start = t0 + round(f.start_ms * 1e6)
        line = f"\n== +{f.start_ms:.0f} ms  frame {f.token}: "
        if f.dur_ms is None:  # unfinished: show what ran until the next frame started
            end = t0 + round(frames[i + 1].start_ms * 1e6) if i + 1 < len(frames) else _bounds(trace_path).end_ts
            slot = start
            line += "has no end in the trace"
        elif f.headroom_ms is None:
            end, slot = start + round(f.dur_ms * 1e6), start
            line += f"ran {f.dur_ms:.1f} ms; the trace has no expected slot for it"
        else:
            end = start + round(f.dur_ms * 1e6)
            slot = end + round((f.headroom_ms - f.deadline_ms) * 1e6)
            line += (f"started {(start - slot) / 1e6:+.1f} ms after its slot opened, ran {f.dur_ms:.1f} ms, "
                     f"finished {-f.headroom_ms:+.1f} ms past its {f.deadline_ms:.1f} ms deadline")
        if i:
            line += f"; frame before it: {frames[i - 1].jank_type}, gap {f.start_ms - frames[i - 1].start_ms:.1f} ms"
        out.append(line)
        out.append("   main thread, from the slot opening (or the frame's start) to the frame's end (or the next frame):")
        tree(main, slot, end)
        out.append("   render thread:")
        tree(render, slot, end, deep=3)
        busy = q(f"""select t.name, sum(min(ts + dur, {end}) - max(ts, {slot})) d from thread_state join thread t using(utid)
              where t.upid = {process.upid} and state = 'Running' and ts < {end} and ts + dur > {slot}
              group by 1 order by d desc limit 6""")
        out.append("   app threads on a core meanwhile: " + ", ".join(f"{b.name} {b.d / 1e6:.1f}" for b in busy))
    return "\n".join(out)
