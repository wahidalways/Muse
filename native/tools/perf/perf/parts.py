"""The gestures of each part. Every one goes through Phone's guarded tap, swipe or key."""

import re
import time

from perf import frames
from perf.device import Stop, stop_on_foreign_touch

LEAD_S = 2
START_TRACE_S = 16
START_REST_MS = 500
# How long a part may take, for the length of its trace: its pauses plus about 1 s of guard per gesture.
# Too short shows up as a void run ("trace too short"), too long only as a longer rest.
SECONDS = {"flings": 21, "open-close": 39, "song-changes": 19, "seek-drag": 21, "tabs": 25, "home-scroll": 21,
           "up-next-lyrics": 20, "idle": 20}
NEEDS = {"open-close": ["mini"], "song-changes": ["next", "cover"], "seek-drag": ["seek"],
         "up-next-lyrics": ["up-next", "lyrics"]}


def _target(profile, name):
    if name not in profile.TARGETS:
        raise Stop(f'the profile has no target "{name}"')
    return profile.TARGETS[name]


def _spot(phone, profile, name):
    target = _target(profile, name)
    return phone.find(profile.PKG, target) if isinstance(target, str) else target


def _fixed_close(profile):
    """Where to tap to close, or None for Back. A label could only be looked up in the middle of the part."""
    close = profile.TARGETS.get("close")
    if isinstance(close, str):
        raise Stop("the close target must be a fixed place, not a label")
    return close


def _tabs(profile):
    return [name for name in profile.TARGETS if name.startswith("tab-")]


def locate(phone, profile, part):
    """Look up the part's targets now: reading the screen makes the app work, so it may not happen during the part."""
    names = _tabs(profile) if part == "tabs" else NEEDS.get(part, [])
    if part == "tabs" and not names:
        raise Stop("the profile has no tab targets")
    if part == "open-close":
        _fixed_close(profile)
    for name in names:
        _spot(phone, profile, name)


def _tap(phone, profile, name, wait):
    phone.tap(profile.PKG, *_spot(phone, profile, name))
    time.sleep(wait)


def _flings(phone, profile):
    width, height = phone.size()
    low, high = int(height * 0.72), int(height * 0.32)
    for start, end in [(low, high)] * 6 + [(high, low)] * 6:
        phone.swipe(profile.PKG, width // 2, start, width // 2, end, 120)
        time.sleep(0.6)


def _open_close(phone, profile):
    close = _fixed_close(profile)
    for _ in range(8):
        _tap(phone, profile, "mini", 1.2)
        if close:
            phone.tap(profile.PKG, *close)
        else:
            phone.key(profile.PKG, "KEYCODE_BACK")
        time.sleep(1.4)


def _song_changes(phone, profile):
    for _ in range(4):
        _tap(phone, profile, "next", 1.2)
    width, _ = phone.size()
    _, y = _spot(phone, profile, "cover")
    left, right = int(width * 0.2), int(width * 0.8)
    for start, end in [(right, left)] * 2 + [(left, right)] * 2:
        phone.swipe(profile.PKG, start, y, end, y, 120)
        time.sleep(1.2)


def _seek_drag(phone, profile):
    label = _target(profile, "seek")
    if not isinstance(label, str):
        raise Stop("the seek target must be a label: its width is needed")
    left, top, right, bottom = phone.box(profile.PKG, label)
    y, tenth = (top + bottom) // 2, (right - left) // 10
    for i in range(6):
        ends = (left + tenth, right - tenth) if i % 2 == 0 else (right - tenth, left + tenth)
        phone.swipe(profile.PKG, ends[0], y, ends[1], y, 1500)
        time.sleep(0.8)


def _every_tab(phone, profile):
    for name in _tabs(profile) * 2:
        _tap(phone, profile, name, 1.0)


def _up_next_lyrics(phone, profile):
    for name in ("up-next", "lyrics") * 2:
        _tap(phone, profile, name, 1.2)
        phone.key(profile.PKG, "KEYCODE_BACK")
        time.sleep(1.4)


def _timed(gestures):
    def part(phone, profile):
        began = time.monotonic()
        gestures(phone, profile)
        return time.monotonic() - began
    return part


PARTS = {name: _timed(gestures) for name, gestures in {
    "flings": _flings, "open-close": _open_close, "song-changes": _song_changes, "seek-drag": _seek_drag,
    "tabs": _every_tab, "home-scroll": _flings,  # six flings reach the end of Home, six go back
    "up-next-lyrics": _up_next_lyrics, "idle": lambda phone, profile: time.sleep(20),
}.items()}


def settled_ms(first_frame_ms, drawn, trace_end_ms):
    """From the launch to the end of the first burst of frames, or None when the app never rests.

    first_frame_ms is Android's time from the launch to the end of the first frame, which ties the trace to the launch."""
    if not drawn:
        return None
    first_end = end = drawn[0].start_ms + (drawn[0].dur_ms or 0)
    for frame in drawn[1:]:
        if frame.start_ms - end >= START_REST_MS:
            break
        end = max(end, frame.start_ms + (frame.dur_ms or 0))
    if trace_end_ms - end < START_REST_MS:
        return None
    return round(first_frame_ms + end - first_end)


def start(phone, profile, trace=None):
    """One cold start. The trace (none below Android 12) stays at the given path for the runner.

    launched_s is the phone's uptime around the launch."""
    if "start" not in profile.SUPPORTS:
        raise Stop("this profile does not support start")

    def nobody_is_using_the_phone():  # Home put the app away, so guard cannot say
        phone.check_free()
        stop_on_foreign_touch(phone, profile.PKG)

    phone.key(profile.PKG, "KEYCODE_HOME")
    time.sleep(1)
    nobody_is_using_the_phone()
    phone.force_stop(profile.PKG)
    recorder = phone.record(profile.PKG, START_TRACE_S) if trace else None
    try:
        time.sleep(LEAD_S)
        nobody_is_using_the_phone()
        began = phone.uptime()
        out = phone.shell(f"am start -W -n {profile.LAUNCH}")
        total = re.search(r"TotalTime: (\d+)", out)
        if not total:
            raise Stop(f"the app did not start: {out.strip()}")
        first, launched = int(total[1]), (began, phone.uptime())
        if not recorder:
            time.sleep(START_TRACE_S - LEAD_S)
            return {"first_frame_ms": first, "launched_s": launched}
        phone.finish(recorder)
    except BaseException:
        if recorder:
            phone.abandon(recorder)
        raise
    phone.fetch(trace)
    drawn = frames.read(str(trace), profile.PKG) or []
    return {"first_frame_ms": first, "settled_ms": settled_ms(first, drawn, frames.trace_end_ms(str(trace))),
            "launched_s": launched}
