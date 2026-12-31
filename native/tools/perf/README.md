# perf

Sends gestures to one Android device, records a trace, and writes one row per run to `results/results.jsonl`.

```
python -m perf.run PROFILE PART --label LABEL [--condition paused|playing|saver] [--runs 3] [--only traced|untraced]
                   [--bench-part list|sheet|seek --candidate NAME --data real|synthetic]      (profile bench only)
python -m perf.run report LABEL [--against POWERAMP_LABEL] [--floor FLOOR_LABEL]
python -m perf.run explain TRACE PKG
```

Run it from this folder. Profiles: `bench`, `spike`, `muse211`, `poweramp`. Parts: `flings`, `open-close`, `song-changes`,
`seek-drag`, `tabs`, `home-scroll`, `up-next-lyrics`, `idle`, `start`; a profile lists the ones it supports.

- `ANDROID_SERIAL` names the device. There is no default, and the tool does not guess.
- `ADB` is the path to adb (default `D:/android-build/sdk/platform-tools/adb.exe`).
- A measurement is three traced runs (frames) and three untraced runs (processor and memory), in turn; `idle` is one of each,
  `start` is traced only. Void runs are repeated, at most two extra per kind; then the part reports `incomplete`.
- Tests: `python -m unittest discover -s tests -v`

## When it stops

It prints `STOP: reason`, exits with 1, and writes no row. That printed line is the only record. Nothing more is sent to the
phone. A trace that was running ends with the tool; what is left of its file on the phone is replaced by the next traced run.

## Phone rules

- Before every tap, swipe or key: the app under test is in front, no call is up, the battery is 15% or more (22% or more off the charger).
- Nothing is tapped in the top 15% of the screen.
- Nothing audible. Muse 2.1.1 and Poweramp stay paused; only the bench app's own silent player may play.
- No setting is changed. The owner switches battery saver; the tool reads it.
- Muse 2.1.1: no song change, no seek. Home is pressed before a force-stop.
- Poweramp: never force-stopped, only its song list is measured.
- A touch on another window since the last look stops the tool: tell the owner. A touch on the app under test itself cannot be told from the tool's own.
- No screenshots on the phone.
- Nothing is read from the app before it has rested 4 s, and in traced runs not before the trace has ended.

## A row

| Key | Meaning |
|---|---|
| `label`, `profile`, `pkg`, `part`, `condition` | What was measured |
| `run` | Number of the run within its label and part |
| `traced` | Whether a trace was recorded |
| `at` | PC time when the row was written |
| `battery`, `charging`, `batt_temp_c`, `thermal`, `refresh_hz`, `playing`, `battery_saver`, `api`, `width`, `height` | The phone just before the part |
| `wall_s` | Seconds the part took, without the rest after it |
| `cpu_pct_one_core` | The app's processor time from before the part to after the rest, over `wall_s` |
| `threads` | The five busiest thread names, same measure |
| `pss_mb` | Memory after the rest |
| `frames` | Frames drawn; `null` without a trace, without verdicts in it, (`idle`) without the app in it, or (every other part) when nothing was drawn |
| `before_start` | Frames in the trace that ended before the recording began; they are in no other count |
| `app`, `system`, `stuffing`, `unclear` | Late frames by who is to blame; only `app` counts against the app |
| `unfinished` | Frames without an end in the trace |
| `app_after_rest` | Blamed frames that came more than 50 ms after the one before |
| `min_headroom_ms`, `deadline_ms` | How early the closest frame finished, and the usual time a frame has |
| `rest_ms` | From the last frame to the end of the trace |
| `first_frame_ms`, `settled_ms` | `start` only: launch to first frame, and to the end of the first burst (`null`: never rests) |
| `weaker_check`, `gfx_…` | Below Android 12: no trace, only `dumpsys gfxinfo` |
| `void` | Why the run does not count, or `null`. `trace too short`: it did not cover the whole part and the rest after it. `trace lost data`: its buffer overflowed or a source dropped data |
| `trace` | The trace's name in `traces/`, kept when the run is void, has a blamed or unclear frame, or has no verdicts |
| `bench` | The bench app's own start line |
| `touch_check` | `false`: this device logs no touches, so a stray one may have gone unnoticed |

## A profile

`PKG`, `SUPPORTS`, `TARGETS` (a label, or fixed x and y) and `prepare(phone, part, options)`, which brings the app to the screen the
part starts on. Target names: `mini`, `close` (fixed place only), `next`, `cover`, `seek` (label only), `up-next`, `lyrics`, and
`tab-…` for each tab. A profile that supports `start` also needs `LAUNCH`, the activity for `am start -n`.
