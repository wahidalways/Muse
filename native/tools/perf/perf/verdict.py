"""The rules that decide what counts as a late frame and what passes."""

from statistics import fmean

SYSTEM_JANK = frozenset({
    "SurfaceFlinger CPU Deadline Missed", "SurfaceFlinger GPU Deadline Missed",
    "SurfaceFlinger Scheduling", "SurfaceFlinger Stuffing", "Display HAL", "Prediction Error",
})
RUNS = 3
SCROLL_CPU_MAX = 50.0  # percent of one core
SCROLL_CPU_MARGIN = 5.0  # "clearly below Poweramp"
REST_CPU_LIMIT = 0.5
MIN_BATTERY_CHARGING = 15
MIN_BATTERY_UNPLUGGED = 22
MIN_REST_MS = 1000


def classify(jank_type: str | None) -> str:
    if jank_type == "None":
        return "ok"
    if jank_type and "App Deadline Missed" in jank_type:
        return "app"
    if jank_type == "Buffer Stuffing":
        return "stuffing"
    return "system" if jank_type in SYSTEM_JANK else "unclear"


def part_verdict(app_per_run: list[int | None], unclear_per_run: list[int]) -> str:
    if any(app_per_run):  # a blamed frame is never a run to repeat
        return "fail"
    if len(app_per_run) < RUNS or None in app_per_run:
        return "incomplete"
    return "read" if any(unclear_per_run) else "pass"


def has_room(min_headroom_ms: float, deadline_ms: float) -> bool:
    return min_headroom_ms >= deadline_ms / 10


def cpu_aim(poweramp_mean: float, floor: float | None) -> float:
    half = poweramp_mean / 2
    return floor * 1.1 if floor is not None and half < floor else half


def scroll_cpu(app: list[float], poweramp: list[float], floor: float | None = None) -> dict:
    highest, lowest = max(app), min(poweramp)
    if highest > SCROLL_CPU_MAX:
        why = f"highest run {highest:.1f}% is over {SCROLL_CPU_MAX:.0f}%"
    elif round(lowest - highest, 6) < SCROLL_CPU_MARGIN:
        why = (f"highest run {highest:.1f}% is not {SCROLL_CPU_MARGIN:.0f} points "
               f"below Poweramp's lowest {lowest:.1f}%")
    else:
        why = ""
    return {"passes": not why, "aim_met": fmean(app) <= cpu_aim(fmean(poweramp), floor), "why": why}


def other_cpu(app: list[float], poweramp: list[float], floor: float | None = None) -> dict:
    mean, limit = fmean(app), fmean(poweramp)
    why = "" if mean <= limit else f"mean {mean:.1f}% is over Poweramp's {limit:.1f}%"
    return {"passes": not why, "aim_met": mean <= cpu_aim(limit, floor), "why": why}


def rests(frames: int, cpu_pct: float) -> bool:
    return frames == 0 and cpu_pct < REST_CPU_LIMIT


def void_reason(before: dict, after: dict, asked: dict) -> str | None:
    """Why a run may be repeated, or None. Never looks at the run's frames."""
    both = (before, after)
    if any(s["battery"] < (MIN_BATTERY_CHARGING if s["charging"] else MIN_BATTERY_UNPLUGGED) for s in both):
        return "battery"
    if any(s["thermal"] > 0 for s in both):
        return "warm"
    for key, reason in (("refresh_hz", "refresh rate"), ("playing", "playing state"),
                        ("battery_saver", "battery saver")):
        if any(s[key] != asked[key] for s in both):
            return reason
    if not all(s["focused"] for s in both):
        return "lost focus"
    # only the end of the trace says whether the screen was still moving
    return "still moving" if after["rest_ms"] < MIN_REST_MS else None
