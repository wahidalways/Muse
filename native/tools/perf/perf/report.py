"""What the saved rows of one label say, part by part."""

from statistics import fmean

from perf.verdict import RUNS, has_room, other_cpu, part_verdict, rests, scroll_cpu

SCROLLS = ("flings", "home-scroll")


def _cpu(rows):
    return [r["cpu_pct_one_core"] for r in rows if not r["traced"] and not r["void"] and r["cpu_pct_one_core"] is not None]


def _of(rows, label, part, condition):
    """The rows to compare with, and why they cannot be used, if so."""
    found = [r for r in rows if (r["label"], r["part"], r["condition"]) == (label, part, condition)]
    if len({(r["profile"], r["bench"]) for r in found}) > 1:
        return [], f"{label} holds more than one app or candidate"
    return found, None if found else f"{label} has no such runs"


def _rates(rows):
    return ", ".join(sorted({"unreadable" if r["refresh_hz"] is None else str(r["refresh_hz"]) for r in rows})) + " Hz"


def _numbers(values):
    return " ".join("?" if v is None else f"{v:.1f}" for v in values) or "none"


def _room(traced):
    known = [(r.get("min_headroom_ms"), r.get("deadline_ms")) for r in traced]
    if any(None not in pair and not has_room(*pair) for pair in known):
        return "no"
    if not known or any(None in pair for pair in known):
        return "unknown"
    return "yes" if len(known) >= RUNS else f"incomplete ({len(known)} of {RUNS} runs)"


def _processor(part, cpu, poweramp, floor):
    if len(cpu) < RUNS:
        return f"incomplete ({len(cpu)} of {RUNS} runs)"
    if len(poweramp) < RUNS:
        return f"incomplete (Poweramp has {len(poweramp)} of {RUNS} runs)"
    result = (scroll_cpu if part in SCROLLS else other_cpu)(cpu, poweramp, fmean(floor) if floor else None)
    return (("pass" if result["passes"] else f"fail, {result['why']}")
            + f"; aim {'met' if result['aim_met'] else 'not met'}; against {_numbers(poweramp)}")


def _rest(traced, cpu):
    counted = [r["frames"] for r in traced]
    if not counted or None in counted or not cpu:
        return "incomplete"
    return "pass" if rests(max(counted), max(cpu)) else "fail"


def _part(rows, all_rows, against, floor):
    part, condition, bench = rows[0]["part"], rows[0]["condition"], rows[0]["bench"]
    good = [r for r in rows if not r["void"]]
    traced, cpu = [r for r in good if r["traced"]], _cpu(rows)
    out = [f"== {rows[0]['profile']} {part}, {condition}, {_rates(rows)}" + (f", {bench}" if bench else "")]
    for r in traced:
        if r["frames"] is None:
            out.append(f"  run {r['run']}: no frame verdicts in the trace")
        else:
            out.append(f"  run {r['run']}: {r['frames']} frames: app {r['app']}, system {r['system']}, stuffing {r['stuffing']}, "
                       f"unclear {r['unclear']}, unfinished {r['unfinished']}; app after rest {r['app_after_rest']}; "
                       f"rest {r['rest_ms']:.0f} ms"
                       + (f"; {r['before_start']} before the recording left out" if r.get("before_start") else "") + (f"; read {r['trace']}" if r["trace"] else ""))
    for r in good:
        if r.get("weaker_check"):
            out.append(f"  run {r['run']}: weaker check, no frame verdict: "
                       + ", ".join(f"{k[4:]} {v:g}" for k, v in r.items() if k.startswith("gfx_")))
        if "first_frame_ms" in r:
            settled = r.get("settled_ms", "not measured")
            out.append(f"  run {r['run']}: first frame {r['first_frame_ms']} ms, settled "
                       + ("never" if settled is None else str(settled)))
    if part == "idle":
        if condition == "playing":
            out.append("  rest verdict: none: rest is judged paused only; read the frame counts above")
        else:
            out.append(f"  rest verdict: {_rest(traced, cpu)}")
    else:
        verdict = part_verdict([r.get("app") for r in traced], [r.get("unclear") or 0 for r in traced])
        out.append(f"  frames verdict: {verdict}")
        out.append(f"  room to spare: {_room(traced)}")
    if part != "start":
        out.append(f"  processor, % of one core: {_numbers(cpu)}")
        if against and part == "idle":
            out.append(f"  not compared with {against}: idle is judged by rest alone")
        elif against:
            theirs, problem = _of(all_rows, against, part, condition)
            lowest, no_floor = _of(all_rows, floor, part, condition) if floor else ([], None)
            out.append("  processor verdict: "
                       + (f"incomplete ({problem})" if problem else _processor(part, cpu, _cpu(theirs), _cpu(lowest))))
            if theirs and _rates(theirs) != _rates(rows):
                out.append(f"  refresh rate differs from {against}: {_rates(rows)} here, {_rates(theirs)} there")
            if no_floor:
                out.append(f"  no floor: {no_floor}")
    out.append(f"  memory, MB: {_numbers(r['pss_mb'] for r in good)}")
    if not all(r["touch_check"] for r in rows):
        out.append("  this phone's log could not see touches: a stray touch may have gone unnoticed")
    for r in rows:
        if r["void"]:
            out.append(f"  run {r['run']} ({'traced' if r['traced'] else 'untraced'}) void: {r['void']}"
                       + (f"; app {r['app']}, unclear {r['unclear']}" if r["frames"] is not None else "")
                       + (f"; {r['trace']}" if r["trace"] else ""))
    return out


def report(rows, label, against=None, floor=None):
    groups = {}
    for row in rows:
        if row["label"] == label:
            groups.setdefault((row["profile"], row["part"], row["condition"], row["bench"]), []).append(row)
    if not groups:
        return f"no rows labelled {label}"
    return "\n".join(line for group in groups.values() for line in _part(group, rows, against, floor))
