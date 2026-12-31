# Muse Native, Plan 0: Ground and Gates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Set up the native Muse project, a measuring tool that can be trusted with the rule "zero late frames", and pick by measurement how the song list, the player sheet and the seek bar are drawn.

**Architecture:**
- A new Gradle project in `native/` with the five parts of the design (`app`, `ui`, `playback`, `data`, `core`) and a sixth, `bench`, that exists only to host bake-off candidates.
- A Python tool in `native/tools/perf` that drives a phone over adb, records a Perfetto trace, and counts frames by Android's own per-frame verdict. Its rules (what counts, what passes) are pure functions with tests.
- Each hot screen is a small interface in `ui`. Candidates implement it in `bench`, are measured on the OnePlus 9RT against Poweramp in the same session, and the winner moves into `ui`.

**Tech Stack:** Kotlin 2.5.0, Android Gradle Plugin 9.5.3, Gradle 9.9.4, JDK 17, Jetpack Compose (BOM 2026.12.00), Media3 1.9.1, JUnit 6.1.3; Python 3.14 with the standard library and the `perfetto` package; adb and Perfetto on the phone.

**Spec:** `docs/superpowers/specs/2026-12-30-muse-native-design.md`, sections 5, 6, 7 and 12 (step 0). Roadmap: `docs/superpowers/plans/2026-12-30-muse-native-roadmap.md`. Reference code: `spike-native/` (the throwaway test app) and `artifacts/performance/tools/day30/` plus `round2/daily.py` (the 2026-12-30 measuring scripts, git-ignored).

## Status on 2026-12-31

Stopped by the owner in the late afternoon, then committed and merged into `main` at their request, so it can go on from another PC. Nothing goes on until the owner asks.

- **Tasks 1 to 7: complete**, each one reviewed. 117 Python tests pass, the Kotlin unit tests pass, the bench release build is clean.
- **Task 8 (player sheet and seek bar): complete**, reviewed, one fix round, second review clean. The fixes: a swipe no longer makes the next song pop in, ten quick Nexts keep at most three covers alive, a song change does not rebuild the cover box, and the seek bar draws one frame per pixel and sleeps in between.
- **Tasks 9 and 10: not started.** They need the owner's phone, about two hours in two sittings. Task 9 also runs `idle --condition playing` for the three list candidates and looks at `drawn`'s jump frame and its fastest fling.
- **Task 11 and the whole-branch review: not started.**
- **Four things the owner wants best** (lyrics, Up Next, sorting by title, the equalizer): section 8.4 of the design document says what is known and where to look next. This comes first.
- **The pictures for build step 2** were drawn beside this plan. The owner's decisions are in section 8.3 of the design document. Still to do, in this order: take bookmarks out of the phone pages (`phone-base.js`, `phone-base.css`, `phone-3-player.html`, `phone-4-seek.html`) and out of `BRIEF.md` and `NEW-FEATURES.md`; write `NOTES-phone.md`; show the owner the four phone sheets (`shots/phone-sheet-*.png`), the moving Wave (`phone-4-wave-flow.html`) and both tablet designs (`b-tab-1-long-stage.html`, `b-tab-2-two-pages.html`); let them pick a tablet; draw every state of the picked one.
- **Not in this repository, because it is public:** the pictures (`artifacts/native-design/`) and the working ledger (`.superpowers/sdd/`). The owner carries them over as `muse-native-handover-2026-12-31.zip`. Unpacked in the repository's folder, both land where they were. Read the ledger, `.superpowers/sdd/2026-12-30-muse-native-0-ground-and-gates/progress.md`, before going on.
- Another PC needs its own toolchain before it can build or measure: JDK 17, the Android SDK with an emulator image, Python 3.14 with `perfetto` and Pillow.

Rulings made on the way:

- Task 7 expected `drawn` to show clearly fewer frames than `compose` in the tool. On the emulator one finished fling costs all three candidates 84 to 90 frames, so that expectation is withdrawn. The phone decides.
- TalkBack checks for the candidates belong to step 2, not to plan 0.
- `recycler` travels 27 px further per fling than the others. Accepted; keep it in mind when Task 9 compares them.
- The level bars redraw the whole view. Left as it is until measured; if Task 9 shows it, Task 10 moves the bars into their own view.

Small findings put off to the final review:

- Tasks 1 to 5: SDK numbers repeated across modules; `trackDuration` on negative or NaN input; `scroll_cpu` and `other_cpu` on empty lists; details of `explain`; an unreadable thermal state is read as 0; how far back `touch_check` looks; `record`, `finish`, `fetch` and three gestures have no tests; `ftrace_cpu_overrun_delta` is only info; `Covers` cannot cancel a request and its executor is never shut down; the wording at `report.py:63` for runs whose frames all predate the recording.
- Task 6: `recycler` takes its row height from Latin text; its rows are tappable across the side margins; `compose`'s bar loop wakes in the background while `play` is true.
- Task 7, to fix before `drawn` moves into `ui` if it wins: rows are compared by identity but the text cache by equality (`DrawnList.kt:473`); a second finger does not cancel the press (`:258`); pressing the current row runs the press fade with nothing to show (`:334-341`, `:357-370`); TalkBack scroll actions send no `TYPE_VIEW_SCROLLED` (`:502-525`); `ACTION_CANCEL` in a drag misses `invalidateRoot()` (`:295`); `drawCover` is nearly the same block in `DrawnList.kt` and `RecyclerList.kt`; `DrawnList.kt` is 549 lines in one class.
- Task 8, to fix before the sheet moves into `ui`: Previous back to a song still on the sheet keeps its old title and colours until the next one (`SheetSongs.kt:32-33`); after a Previous that only restarts the song, the next song slides in from the left (`ComposeSheet.kt:191`, `:201-204`); the release rule looks at where the sheet was heading, not where the finger caught it; taps on the mini player are lost in the last 200 ms of closing; the seek bar's wait is only right at normal speed (`SeekMath.kt:7-8`); the release rule has no unit test.
- For Task 9, from Task 8: the emulator's processor figures include the silent player, so measure a playing baseline with nothing drawn; divide `idle` frames by the trace's length.
- For Task 9 on the phone: whether the OnePlus logs `input_interaction`; the guard duration; the size of the `open-close` trace; the bench labels; the tool does not keep the screen on.

## Global Constraints

**The owner's rules**

- Commit only when the owner asks. Never push unasked. No Claude co-author line. Each task ends at a stop point with the work left uncommitted.
- Gradle builds on this PC are part of the work. Nothing is installed on the phone and the phone is not tapped until the owner says it is free; then the whole phone part is done in one go.
- Do not edit `src/`, `modules/`, `App.tsx` or anything else of the React Native app. Do not open anything under `credentials/`.
- Nothing is deleted. `spike-native/` stays as the reference.

**Phone rules (OnePlus 9RT, 1080x2400, 120 Hz, Android 14; its serial is read from `adb devices`)**

- Before every tap, swipe or key: the app under test is the focused window, no call is up (telephony state and audio mode), battery is 15% or more (22% or more off the charger).
- Never tap in the top 15% of the screen (350 px on the 9RT): message banners sit there.
- Nothing audible, ever. Muse 2.1.1 and Poweramp stay paused. The only "playing" condition is the bench app's own silent player.
- Change none of the owner's settings. Battery saver is switched by the owner; the tool only reads it.
- The owner's Muse 2.1.1: paused only; no song change, no seek, nothing that writes a play. Before a force-stop, press Home first.
- The owner's Poweramp: never force-stop it, never touch its player screen or waveform. It is measured on its song list only.
- Between runs, read `logcat -d -b events` for `input_interaction` lines naming a window other than the app under test. If there are any, stop and tell the owner.
- The tool takes no screenshots on the phone. On emulators with made-up songs it may.

**adb**

- adb is `D:/android-build/sdk/platform-tools/adb.exe`. Always pass `-s SERIAL`. Never run `adb kill-server` (another project's emulator shares the server). In Git Bash set `MSYS_NO_PATHCONV=1`.
- Stop only emulators this work started, with `adb -s emulator-NNNN emu kill`.

**Build**

- Every Gradle command runs from `native/` with `JAVA_HOME=D:/android-build/jdk17 GRADLE_USER_HOME=D:/android-build/gradle-home ANDROID_HOME=D:/android-build/sdk`.
- Versions: Gradle wrapper 9.9.4, AGP 9.5.3 (its built-in Kotlin), Kotlin plugins 2.5.0, Compose BOM 2026.12.00, activity-compose 1.13.1, Media3 1.9.1, JUnit 6.1.3. The same as `spike-native/` and `d:\taka-kothay\gradle\libs.versions.toml`, which already build on this PC. A library not in that list (RecyclerView, customview) is looked up for its newest stable version before it is pinned; no version is written from memory.
- `minSdk` 24, `targetSdk` 36, `compileSdk` as in `spike-native/app/build.gradle.kts`. Java and Kotlin target 17 in Android modules; `:core` is held to Java 8's library.
- Release builds are minified and shrunk and signed with the debug key, as in the spike.
- Tests in `:core` use JUnit 6 (Jupiter) as `d:\taka-kothay\core` does. Unit tests in Android modules use JUnit 4.13.2 as `d:\taka-kothay\app` does, and test only code that touches no Android class.
- A part may only use the parts after it: `app` → all; `ui`, `playback`, `data` → `core`; `core` → nothing. `bench` → `ui`, `core`.

**Performance rules copied from the spec (section 6)**

- A frame Android marks "App Deadline Missed" is the app's. "Buffer Stuffing" alone is not counted. Frames blamed on the display or on Android are listed separately.
- A part passes only when all three runs show zero frames blamed on the app. A run with a blamed frame is read from its trace; it is never repeated until it passes.
- Scrolling passes at 50% of one core or less and clearly below Poweramp in the same session. The aim is half of Poweramp. No part may use more than Poweramp.
- If half of Poweramp is below the phone's own floor, the aim becomes the floor plus a tenth.
- Resting in front: 0 frames, 0% processor. Memory in front: 150 MB on this phone.
- The tool must not read memory or frame statistics from the app while anything still moves.

**Numbers this plan adds (my calls; the owner can change them)**

- "Clearly below Poweramp": every one of the app's three runs is at least 5 points of one core below Poweramp's lowest run.
- "Room to spare": in every run the frame closest to its deadline still finished at least a tenth of the deadline early.
- A run is **void** (may be repeated, and is listed in the report) only for reasons read without looking at its frames: a guard stopped it, battery or heat, the refresh rate changed, the wrong playing or battery-saver state, or the screen was still moving when the trace ended.
- Rest after the last gesture before anything is read from the app: 4 seconds.
- "Resting" passes at 0 frames and under 0.5% of one core in 20 seconds (Poweramp's rest reads 0.3%).
- A seventh part, **seek drag**, is added to the standard test, because the spec names dragging the seek bar as one of the three things that decide late frames.

**Python**

- Standard library `unittest` and the installed `perfetto` and `PIL` packages only. pytest is not installed and is not added.
- Tests run with `cd native/tools/perf && python -m unittest discover -s tests -v`.

## Review Focus

The inputs most likely to give a wrong answer or do harm, each with the task that tests it.

1. **A message banner, a call, or the owner's own finger arrives in the middle of a run.** The tool stops before the next tap, marks the run void, takes no screenshot and leaves the phone as it is. *(Task 4: `test_device.py`, the three `test_stops_…` tests.)*
2. **A trace with no frame verdicts** (Android 11 and older, or the data source did not start). The answer is "no verdict", never "0 late frames". *(Task 3: `test_read_returns_none_without_timeline`; Task 2: `part_verdict` gives `incomplete`.)*
3. **A verdict name the tool does not know** (a newer Android). The run is marked "read", never pass. *(Task 2: `test_unknown_names_are_unclear`.)*
4. **The list is still moving when the tool reads the app or the trace ends.** The run is void, not counted. *(Task 3: `count()` reports `rest_ms`; Task 4: `test_void_when_still_moving`.)*
5. **Rows that are not the easy case:** 90-character titles, Bangla titles, no cover, text size 1.3, 2,000 rows. Every candidate draws them without clipping or overlap, and the hand-drawn list is still readable by TalkBack. *(Tasks 6 and 7: the made-up dataset, the picture comparison and the `uiautomator` row check.)*

---

### Task 1: The project and its five parts

**Files:**
- Create: `native/settings.gradle.kts`, `native/build.gradle.kts`, `native/gradle.properties`, `native/gradle/libs.versions.toml`, `native/.gitignore`
- Create (copied unchanged from `spike-native/`): `native/gradlew`, `native/gradlew.bat`, `native/gradle/wrapper/*`
- Create: `native/{app,ui,playback,data,core,bench}/build.gradle.kts`
- Create: `native/app/src/main/AndroidManifest.xml`, `native/app/src/main/kotlin/com/muse/app/MainActivity.kt`
- Create: `native/core/src/main/kotlin/com/muse/core/text/TrackDuration.kt`, `native/core/src/main/kotlin/com/muse/core/list/SongRow.kt`
- Test: `native/core/src/test/kotlin/com/muse/core/text/TrackDurationTest.kt`

**Interfaces:**
- Produces: Gradle modules `:app`, `:ui`, `:playback`, `:data`, `:core`, `:bench`.
- Produces: `fun trackDuration(seconds: Double): String` in `com.muse.core.text`.
- Produces: `data class SongRow(val id: Long, val title: String, val about: String, val duration: String, val coverKey: String?)` in `com.muse.core.list`.

Settings the files must carry:

| Module | Plugin | Namespace | Notes |
|---|---|---|---|
| `:core` | `org.jetbrains.kotlin.jvm` | – | Pure Kotlin, so the compiler refuses Android classes. Same shape as `d:\taka-kothay\core\build.gradle.kts`, including its Java 8 guard (`jvmTarget` 1.8, `-Xjdk-release=1.8`): the app runs on Android 7.0, so `core` may not compile newer Java library calls |
| `:ui` | `com.android.library` + Compose | `com.muse.ui` | depends on `:core` |
| `:playback`, `:data` | `com.android.library` | `com.muse.playback`, `com.muse.data` | depend on `:core`; no source files yet |
| `:app` | `com.android.application` + Compose | `com.muse.app` | `applicationId "com.muse.offlineplayer.next"`, label "Muse Next", `versionCode 1`, `versionName "3.0-dev"`; depends on all five |
| `:bench` | `com.android.application` + Compose | `com.muse.bench` | `applicationId "com.muse.offlineplayer.bench"`, label "Muse Bench"; depends on `:ui`, `:core` |

- `rootProject.name = "muse-native"`. Repositories: `google()` and `mavenCentral()` only.
- `native/.gitignore`: `build/`, `.gradle/`, `.kotlin/`, `local.properties`, `tools/perf/traces/`, `__pycache__/`.
- `MainActivity` shows the words "Muse Next" on the theme's background and nothing else.
- Both manifests carry `android:allowBackup="false"` (2.1.1's data came back after an uninstall while Android's auto backup was on). `bench` gets a minimal manifest here so it builds; Task 5 fills it in.

- [ ] **Step 1: Write the failing test**

```kotlin
class TrackDurationTest {
    // The same results as formatTrackDuration in src/utils/format.ts of Muse 2.1.1.
    @Test fun `minutes and seconds`() {
        assertEquals("0:00", trackDuration(0.0))
        assertEquals("0:59", trackDuration(59.9))
        assertEquals("1:00", trackDuration(60.0))
        assertEquals("59:59", trackDuration(3599.0))
    }
    @Test fun `hours appear only when needed`() {
        assertEquals("1:00:00", trackDuration(3600.0))
        assertEquals("1:02:05", trackDuration(3725.0))
    }
}
```

- [ ] **Step 2: Create the build files and the six modules, without `TrackDuration.kt`, and run the test**

Run: `./gradlew :core:test --console=plain`
Expected: FAIL, unresolved reference `trackDuration`.

- [ ] **Step 3: Implement `trackDuration` and `SongRow`**

- [ ] **Step 4: Run the tests and both builds**

Run: `./gradlew :core:test :app:assembleRelease :bench:assembleRelease --console=plain`
Expected: `BUILD SUCCESSFUL`; 2 tests passed.

- [ ] **Step 5: Check the direction of the parts**

Run: `./gradlew :ui:dependencies --configuration releaseRuntimeClasspath --console=plain | grep "project :"`
Expected: only `project :core`. The same for `:playback` and `:data`.

Then add `import android.util.Log` to `TrackDuration.kt`, run `./gradlew :core:compileKotlin`, see it FAIL with an unresolved reference, and remove the line again.

- [ ] **Step 6: Stop point.** Report the two APK sizes. Nothing is committed.

---

### Task 2: The rules of the measuring tool

**Files:**
- Create: `native/tools/perf/perf/__init__.py`, `native/tools/perf/perf/verdict.py`
- Test: `native/tools/perf/tests/test_verdict.py`

**Interfaces:**
- Produces, all in `perf.verdict`:
  - `classify(jank_type: str | None) -> str`, one of `"ok"`, `"app"`, `"system"`, `"stuffing"`, `"unclear"`
  - `part_verdict(app_per_run: list[int | None], unclear_per_run: list[int]) -> str`, one of `"pass"`, `"fail"`, `"read"`, `"incomplete"`. `None` in `app_per_run` means that run had no frame verdicts.
  - `has_room(min_headroom_ms: float, deadline_ms: float) -> bool`
  - `cpu_aim(poweramp_mean: float, floor: float | None) -> float`
  - `scroll_cpu(app: list[float], poweramp: list[float], floor: float | None = None) -> dict` with keys `passes: bool`, `aim_met: bool`, `why: str`
  - `other_cpu(app: list[float], poweramp: list[float], floor: float | None = None) -> dict`, same keys
  - `rests(frames: int, cpu_pct: float) -> bool`
  - `void_reason(before: dict, after: dict, asked: dict) -> str | None`

- [ ] **Step 1: Write the failing tests**

```python
class Classify(unittest.TestCase):
    def test_known_names(self):
        self.assertEqual(classify("None"), "ok")
        self.assertEqual(classify("App Deadline Missed"), "app")
        self.assertEqual(classify("App Deadline Missed, Buffer Stuffing"), "app")
        self.assertEqual(classify("Buffer Stuffing"), "stuffing")
        for name in ("SurfaceFlinger CPU Deadline Missed", "SurfaceFlinger GPU Deadline Missed",
                     "SurfaceFlinger Scheduling", "SurfaceFlinger Stuffing", "Display HAL", "Prediction Error"):
            self.assertEqual(classify(name), "system", name)

    def test_unknown_names_are_unclear(self):
        for name in ("Dropped", "Unknown Jank", "App Resynced Jitter", "Some New Name", "", None):
            self.assertEqual(classify(name), "unclear", name)


class PartVerdict(unittest.TestCase):
    def test_all_three_runs_must_be_zero(self):
        self.assertEqual(part_verdict([0, 0, 0], [0, 0, 0]), "pass")
        self.assertEqual(part_verdict([0, 1, 0], [0, 0, 0]), "fail")
        self.assertEqual(part_verdict([0, 0], [0, 0]), "incomplete")
        self.assertEqual(part_verdict([0, None, 0], [0, 0, 0]), "incomplete")
        self.assertEqual(part_verdict([0, 0, 0], [0, 2, 0]), "read")
        self.assertEqual(part_verdict([1, 0, 0], [0, 2, 0]), "fail")


class Processor(unittest.TestCase):
    def test_room(self):
        self.assertTrue(has_room(1.2, 11.7))
        self.assertFalse(has_room(1.0, 11.7))

    def test_aim_is_half_of_poweramp_or_floor_plus_a_tenth(self):
        self.assertAlmostEqual(cpu_aim(58.0, None), 29.0)
        self.assertAlmostEqual(cpu_aim(58.0, 20.0), 29.0)
        self.assertAlmostEqual(cpu_aim(58.0, 30.0), 33.0)

    def test_scrolling(self):
        pa = [56.0, 57.0, 62.0]
        self.assertTrue(scroll_cpu([48.0, 49.0, 50.0], pa)["passes"])
        self.assertFalse(scroll_cpu([48.0, 49.0, 50.0], pa)["aim_met"])
        self.assertTrue(scroll_cpu([28.0, 29.0, 30.0], pa)["aim_met"])
        self.assertIn("50", scroll_cpu([52.0, 49.0, 48.0], pa)["why"])
        self.assertIn("Poweramp", scroll_cpu([48.0, 49.0, 50.0], [52.0, 53.0, 54.0])["why"])
        self.assertFalse(scroll_cpu([48.0, 49.0, 50.0], [52.0, 53.0, 54.0])["passes"])

    def test_other_parts_may_not_use_more_than_poweramp(self):
        self.assertTrue(other_cpu([26.0, 25.0, 27.0], [52.0, 51.0, 53.0])["passes"])
        self.assertTrue(other_cpu([26.0, 25.0, 27.0], [52.0, 51.0, 53.0])["aim_met"])
        self.assertFalse(other_cpu([55.0, 56.0, 54.0], [52.0, 51.0, 53.0])["passes"])

    def test_resting(self):
        self.assertTrue(rests(0, 0.3)); self.assertFalse(rests(2, 0.0)); self.assertFalse(rests(0, 0.6))


class Void(unittest.TestCase):
    OK = {"battery": 80, "charging": True, "thermal": 0, "refresh_hz": 120.0, "playing": False,
          "battery_saver": False, "focused": True, "rest_ms": 2500}
    ASKED = {"refresh_hz": 120.0, "playing": False, "battery_saver": False}

    def test_each_reason(self):
        v = lambda **change: void_reason(self.OK, {**self.OK, **change}, self.ASKED)
        self.assertIsNone(v())
        self.assertEqual(v(battery=14), "battery")
        self.assertEqual(v(battery=20, charging=False), "battery")
        self.assertEqual(v(thermal=1), "warm")
        self.assertEqual(v(refresh_hz=60.0), "refresh rate")
        self.assertEqual(v(playing=True), "playing state")
        self.assertEqual(v(battery_saver=True), "battery saver")
        self.assertEqual(v(focused=False), "lost focus")
        self.assertEqual(v(rest_ms=400), "still moving")
```

- [ ] **Step 2: Run to see them fail**

Run: `cd native/tools/perf && python -m unittest discover -s tests -v`
Expected: FAIL, `No module named 'perf.verdict'`.

- [ ] **Step 3: Implement `verdict.py`**

The rules, where the tests leave a choice:
- `classify`: `"app"` when the text contains `App Deadline Missed`; `"stuffing"` only when the whole text is `Buffer Stuffing`; `"system"` for the six names in the test; everything else `"unclear"`.
- `part_verdict`: any run above zero → `fail` (a blamed frame wins over a missing run, so `[1, None, 0]` fails); otherwise fewer than three runs or any `None` → `incomplete`; otherwise any unclear frame → `read`; otherwise `pass`.
- `has_room`: headroom is at least a tenth of the deadline.
- `scroll_cpu`: passes when the highest app run is 50.0 or less **and** at least 5.0 below Poweramp's lowest run. `aim_met` when the app's mean is at most `cpu_aim(mean of Poweramp, floor)`. The 5-point gap is compared after rounding to 6 decimals, so exactly 5 passes.
- `other_cpu`: passes when the app's mean is at most Poweramp's mean; `aim_met` as above.
- `rests`: no frame at all and less than 0.5.
- `void_reason` checks `before` and `after` in the order of the test; "still moving" is `after["rest_ms"] < 1000`.

- [ ] **Step 4: Run to see them pass**

Run: `cd native/tools/perf && python -m unittest discover -s tests -v`
Expected: all tests `ok`.

- [ ] **Step 5: Stop point.** Nothing is committed.

---

### Task 3: Reading a trace

**Files:**
- Create: `native/tools/perf/perf/frames.py`
- Create (copied, git-ignored): `native/tools/perf/traces/n-spike-trace1.pftrace`, `n-spike-trace2.pftrace`, `n-poweramp-trace.pftrace`, from `artifacts/performance/tools/day30/traces/` (git-ignored, on this PC only)
- Test: `native/tools/perf/tests/test_frames.py`

**Interfaces:**
- Consumes: `perf.verdict.classify`.
- Produces, in `perf.frames`:
  - `@dataclass Frame(token: int, start_ms: float, dur_ms: float | None, deadline_ms: float | None, headroom_ms: float | None, cls: str, jank_type: str, after_rest: bool)`. Times are milliseconds from the trace's start. `dur_ms` is None for a frame that never finished; deadline and headroom are None when the trace has no slot for it.
  - `merge(rows: list[dict]) -> list[Frame]`. Each row has `token`, `ts`, `dur`, `jank_type`, `expected_ts`, `expected_dur` (nanoseconds).
  - `read(trace_path: str, pkg: str) -> list[Frame] | None`. `None` when the trace holds no frame verdicts for `pkg`.
  - `count(frames: list[Frame], trace_end_ms: float) -> dict` with keys `frames`, `app`, `system`, `stuffing`, `unclear`, `unfinished`, `app_after_rest`, `min_headroom_ms`, `deadline_ms`, `rest_ms` (`min_headroom_ms` and `deadline_ms` can be None)
  - `trace_end_ms(trace_path: str) -> float` and `close(trace_path: str | None = None) -> None` (drops a loaded trace; all of them when None)
  - `explain(trace_path: str, pkg: str) -> str`: for each frame blamed on the app, when it started, how far past its deadline it ended, what ran on the main and render threads, and which app threads were on a core. A port of `artifacts/performance/tools/day30/nmiss.py`.

- [ ] **Step 1: Write the failing tests**

```python
MS = 1_000_000

def row(token, at_ms, dur_ms, jank="None", slot_ms=11.7, late_by_ms=None):
    # A frame whose slot opened when it started; late_by_ms moves its end past the deadline.
    dur = dur_ms if late_by_ms is None else slot_ms + late_by_ms
    return {"token": token, "ts": int(at_ms * MS), "dur": int(dur * MS), "jank_type": jank,
            "expected_ts": int(at_ms * MS), "expected_dur": int(slot_ms * MS)}


class Merge(unittest.TestCase):
    def test_one_frame_per_token_worst_class_wins(self):
        frames = merge([row(1, 0, 6), row(1, 0, 6, "App Deadline Missed", late_by_ms=1.5), row(2, 8.3, 6)])
        self.assertEqual([f.cls for f in frames], ["app", "ok"])
        self.assertAlmostEqual(frames[0].headroom_ms, -1.5, places=3)
        self.assertAlmostEqual(frames[1].headroom_ms, 5.7, places=3)

    def test_after_rest_is_a_frame_more_than_50_ms_after_the_one_before(self):
        frames = merge([row(1, 0, 6), row(2, 8.3, 6), row(3, 400, 6)])
        self.assertEqual([f.after_rest for f in frames], [True, False, True])


class Count(unittest.TestCase):
    def test_counts_and_rest(self):
        frames = merge([row(1, 0, 6), row(2, 8.3, 6, "Buffer Stuffing"),
                        row(3, 16.6, 6, "App Deadline Missed", late_by_ms=2), row(4, 500, 6, "App Deadline Missed", late_by_ms=1),
                        row(5, 508, 6, "Display HAL"), row(6, 516, 6, "Dropped")])
        c = count(frames, trace_end_ms=3000)
        self.assertEqual((c["frames"], c["app"], c["system"], c["stuffing"], c["unclear"]), (6, 2, 1, 1, 1))
        self.assertEqual(c["app_after_rest"], 1)
        self.assertAlmostEqual(c["min_headroom_ms"], -2.0, places=3)
        self.assertAlmostEqual(c["rest_ms"], 3000 - 522, places=0)


TRACES = os.path.join(os.path.dirname(__file__), "..", "traces")
def saved(name): return os.path.join(TRACES, name)

@unittest.skipUnless(os.path.exists(saved("n-spike-trace2.pftrace")), "saved traces of 2026-12-30 not on this PC")
class SavedTraces(unittest.TestCase):
    def test_the_counts_of_2026_12_30(self):
        for name, pkg, frames, app in (("n-spike-trace1.pftrace", "com.muse.offlineplayer.spike", 1778, 5),
                                       ("n-spike-trace2.pftrace", "com.muse.offlineplayer.spike", 1843, 4),
                                       ("n-poweramp-trace.pftrace", "com.maxmpz.audioplayer", 1333, 18)):
            c = count(read(saved(name), pkg), trace_end_ms=float("inf"))
            self.assertEqual((c["frames"], c["app"]), (frames, app), name)

    def test_read_returns_none_without_timeline(self):
        self.assertIsNone(read(saved("n-spike-trace2.pftrace"), "com.example.not.in.this.trace"))

    def test_explain_names_every_blamed_frame(self):
        self.assertEqual(explain(saved("n-spike-trace2.pftrace"), "com.muse.offlineplayer.spike").count("\n== "), 4)
```

- [ ] **Step 2: Copy the three traces into `native/tools/perf/traces/` and run the tests**

Expected: FAIL, `No module named 'perf.frames'`.

- [ ] **Step 3: Implement `frames.py`**

- `read` queries `actual_frame_timeline_slice` joined to `expected_frame_timeline_slice` on process and token, as `nlate.py` does, and returns `None` when the process is missing or the query gives no rows.
- `merge` keeps one frame per token; when a token has several rows (several surfaces) the worst class wins in the order app, unclear, system, stuffing, ok, and the longest row gives the times.
- `headroom_ms` is the slot's end (`expected_ts + expected_dur`) minus the frame's end. `deadline_ms` in `count` is the most common `expected_dur`.
- `rest_ms` is the trace's end minus the end of the last frame (for a frame that never finished, its start).
- A frame's class always follows its own verdict text, slot or no slot.
- `after_rest` is true for the first frame and for a frame that starts more than 50 ms after everything before it has ended.

- [ ] **Step 4: Run the tests**

Expected: all `ok`. If merging surfaces changes a 2026-12-30 count, do not change the expected number silently: write both numbers and the reason into the test's comment and into the report of this task.

- [ ] **Step 5: Stop point.** Nothing is committed.

---

### Task 4: Driving the phone

**Files:**
- Create: `native/tools/perf/perf/device.py`, `perf/parts.py`, `perf/run.py`, `perf/report.py`
- Create: `native/tools/perf/perf/profiles/{__init__,bench,spike,muse211,poweramp}.py`
- Create: `native/tools/perf/results/.gitkeep`, `native/tools/perf/README.md`
- Test: `native/tools/perf/tests/test_device.py`, `tests/test_run.py`

**Interfaces:**
- Consumes: `perf.verdict`, `perf.frames`.
- Produces, in `perf.device`:
  - `class Stop(Exception)`: raised with a plain reason; nothing is sent to the phone after it.
  - `class Phone(adb: str, serial: str, shell: Callable[[str], str] | None = None)`; `shell` is replaced by a fake in tests.
  - `Phone.state() -> dict`: `battery`, `charging`, `batt_temp_c`, `thermal`, `refresh_hz`, `playing`, `battery_saver`, `api`, `width`, `height`
  - `Phone.guard(pkg: str) -> None`; `Phone.foreign_touch(since_epoch: float, pkg: str) -> bool`
  - `Phone.tap(pkg, x, y)`, `Phone.swipe(pkg, x1, y1, x2, y2, ms)`, `Phone.key(pkg, code)`: each calls `guard` first; `tap` and `swipe` raise `Stop("top of the screen")` for any point in the top 15%.
  - `Phone.find(pkg: str, label: str) -> tuple[int, int]`: centre of the node of `pkg` whose text or description equals `label`, from `uiautomator dump`.
  - `Phone.ticks(pkg) -> int`, `Phone.thread_ticks(pkg) -> dict[str, int]`, `Phone.pss_mb(pkg) -> float | None`
- Produces, in `perf.parts`: `PARTS: dict[str, Callable[[Phone, Profile], float]]` with keys `flings`, `open-close`, `song-changes`, `seek-drag`, `tabs`, `home-scroll`, `up-next-lyrics`, `idle`. Each runs its gestures and returns the seconds they took. `start(phone, profile) -> dict` with `first_frame_ms` and `settled_ms`.
- Produces, in `perf.run`: `measure(phone, profile, part, label, condition, traced: bool) -> dict` (one result row) and the command line below.
- A profile module has `PKG`, `SUPPORTS: set[str]`, `TARGETS: dict[str, str | tuple[int, int]]` (a label for `find`, or fixed coordinates) and `prepare(phone, part, options: dict) -> None`, which brings the app to the screen the part starts on.
- As built (2026-12-31, after two review rounds); later tasks rely on these:
  - `perf.device`: `Phone.focused(pkg)`, `check_free()`, `now()`, `uptime()`, `sees_touches()`, `size()`, `box(pkg, label)`, `force_stop(pkg)` (refuses Poweramp), `gfx(pkg)`, `record(pkg, seconds)`, `finish(recorder)`, `abandon(recorder)`, `fetch(path)`; `stop_on_foreign_touch(phone, pkg)`. Package names are matched exactly (` pkg/`), so the bench never passes for Muse.
  - The trace buffer is a ring of at least 128 MB, 4 MB per traced second.
  - `perf.frames`: `recorded_s`, `recording_start_ms`, `lost_data`, `has_process`; `count(frames, trace_end_ms, start_ms)` leaves out every frame that ended, or (unfinished) began, before the recording started and reports them as `before_start`.
  - `perf.parts`: `SECONDS` (planned length of each part), `NEEDS`, `locate(phone, profile, part)` (targets are found before the trace starts).
  - More void reasons: `trace too short`, `trace lost data`. A part other than `idle` with no counted frame gives `"frames": null` and keeps its trace. `idle` with no trace problem and the process in the trace gives 0.
  - `--runs` below 1 is refused. `report` prints the refresh rate, groups by profile, and refuses to compare labels that mix apps or candidates.
  - `profiles/bench.prepare` with `--condition playing` waits for `MuseBench: silent=playing` and stops on `silent=error`. `muse211` and `poweramp` have no `prepare` yet and are refused until Task 9 adds it. Bench targets: `mini` "Open player", `next` "Next", `seek` "Seek bar", `cover` "Cover".

Gestures (the first two are `daily.py`'s, so results stay comparable with 2026-12-30):

| Part | Gestures |
|---|---|
| `flings` | 12 swipes at mid-width, 120 ms each, 0.6 s apart: six from 72% to 32% of the height, then six back |
| `open-close` | 8 times: tap `mini`, wait 1.2 s, Back (or tap `close` when the profile has one), wait 1.4 s |
| `song-changes` | In the open player: tap `next` 4 times, then 2 swipes left and 2 right across the cover, 1.2 s apart |
| `seek-drag` | In the open player: 6 drags along `seek`, from 10% to 90% of its width and back, 1.5 s each, 0.8 s apart |
| `idle` | 20 s without a gesture. One traced and one untraced run are enough |
| `start` | Home key, `am force-stop`, then `am start -W` under a 16 s trace, three times. `first_frame_ms` is its `TotalTime`; `settled_ms` runs from the launch to the end of the first burst of app frames (the first 500 ms without one), or `null` when the app never rests |
| `tabs`, `home-scroll`, `up-next-lyrics` | Every tab target twice, 1.0 s apart; Home flung to its end and back; `up-next` and `lyrics` each opened and closed twice. Only for profiles that list them |

One measured run:
1. `guard`, `state`, `foreign_touch` since the last run. Any failure raises `Stop`.
2. Traced runs: start Perfetto on the phone with the config of `artifacts/performance/tools/day30/ntrace.py` (scheduling, `gfx view input dalvik` marks for the package, `android.surfaceflinger.frametimeline`), for 2 s of lead plus the part's time plus 5 s.
3. Read the process's and its threads' ticks from `/proc`. This does not call into the app.
4. Run the part. Wait 4 s.
5. Read the ticks again, then memory (`dumpsys meminfo`), then `state` again.
6. Traced runs: pull the trace into `native/tools/perf/traces/LABEL-PART-N.pftrace`, delete it on the phone, `frames.read` and `frames.count`. The trace file is kept only when its run is void or has a blamed or unclear frame; a clean one is deleted after counting (they are about 60 MB each).
   Before `verdict.void_reason` is asked, the runner adds `focused` (is the app still in front) and `rest_ms` (from `frames.count`; 4,000 for an untraced run) to the state read after the part.
7. Phones below Android 12 (`api < 31`) get no trace; `dumpsys gfxinfo` is read after the rest and stored under keys that start with `gfx_`, and the row carries `"weaker_check": true`.
8. Build the row and append it to `native/tools/perf/results/results.jsonl`.

A row holds: `label`, `profile`, `pkg`, `part`, `condition`, `run`, `traced`, `at`, the state fields, `wall_s`, `cpu_pct_one_core`, `threads` (the five busiest, percent of one core), `pss_mb`, the `frames.count` keys or `"frames": null`, `void` (a reason or `null`), `trace`, and `bench` (the bench app's own start line, see Task 5).

Command line:

```
python -m perf.run PROFILE PART --label LABEL [--condition paused|playing|saver] [--runs 3] [--only traced|untraced]
                   [--bench-part list|sheet|seek --candidate NAME --data real|synthetic]      (profile bench only)
python -m perf.run report LABEL [--against POWERAMP_LABEL] [--floor FLOOR_LABEL]
python -m perf.run explain TRACE PKG
```

- A measurement is three traced runs (frames) and three untraced runs (processor and memory), alternating. Void runs are repeated, at most two extra per kind; after that the part reports `incomplete`.
- `profiles/bench.prepare` force-stops the bench app and starts it with the three bench options (and `--ez play true` for `--condition playing`), then checks its `MuseBench` start line. `start` is refused for a profile that does not list it; Poweramp's never does.
- `report` prints, per part: the three frame counts by class, the verdict, room to spare, frames after rest, the three processor figures, the processor verdict against `--against`, memory, and every void run with its reason.
- Environment: `ADB` (default `D:/android-build/sdk/platform-tools/adb.exe`) and `ANDROID_SERIAL` (no default; the tool refuses to guess a device).

- [ ] **Step 1: Write the failing tests**

`test_device.py` uses a fake shell: a function that records every command and answers from a dict of command-prefix → output.

```python
FOCUS_OK = "mCurrentFocus=Window{1 u0 com.muse.offlineplayer.bench/com.muse.bench.BenchActivity}"

class Guards(unittest.TestCase):
    def test_stops_when_another_window_is_in_front(self):
        phone, sent = fake_phone({"dumpsys window": "mCurrentFocus=Window{1 u0 com.whatsapp/.Main}"})
        with self.assertRaises(Stop): phone.tap("com.muse.offlineplayer.bench", 540, 1200)
        self.assertFalse(any(c.startswith("input ") for c in sent))

    def test_stops_on_a_call(self):
        phone, sent = fake_phone({"dumpsys window": FOCUS_OK, "dumpsys audio": "Actual mode: MODE_IN_COMMUNICATION"})
        with self.assertRaises(Stop): phone.swipe("com.muse.offlineplayer.bench", 540, 1700, 540, 800, 120)
        self.assertFalse(any(c.startswith("input ") for c in sent))

    def test_stops_on_a_touch_that_is_not_ours(self):
        phone, _ = fake_phone({"logcat": "I input_interaction: Interaction with: 9f2 com.android.launcher/.Launcher"})
        self.assertTrue(phone.foreign_touch(0.0, "com.muse.offlineplayer.bench"))

    def test_never_taps_the_top_of_the_screen(self):
        phone, sent = fake_phone({"dumpsys window": FOCUS_OK, "wm size": "Physical size: 1080x2400"})
        with self.assertRaises(Stop): phone.tap("com.muse.offlineplayer.bench", 300, 275)
        phone.tap("com.muse.offlineplayer.bench", 300, 361)
        self.assertEqual([c for c in sent if c.startswith("input ")], ["input tap 300 361"])

    def test_find_reads_only_the_apps_own_nodes(self):
        phone, _ = fake_phone({"uiautomator dump": UI_XML})   # holds a com.android.systemui node also labelled "Next"
        self.assertEqual(phone.find("com.muse.offlineplayer.bench", "Next"), (774, 1911))
        with self.assertRaises(Stop): phone.find("com.muse.offlineplayer.bench", "Nowhere")
```

`test_run.py`, with a fake `Phone` and a fake part. `run_fake(...)` runs `measure` once and returns `{"log": [...], "row": dict | None, "gestures_sent": int}`:

```python
class Measure(unittest.TestCase):
    def test_nothing_is_read_from_the_app_before_the_rest(self):
        log = run_fake(part_seconds=1.0)["log"]   # the order of calls the tool made
        self.assertLess(log.index("part"), log.index("sleep 4"))
        self.assertLess(log.index("sleep 4"), log.index("pss_mb"))
        self.assertNotIn("gfxinfo", " ".join(log[: log.index("sleep 4")]))

    def test_void_when_still_moving(self):
        row = run_fake(count={"frames": 900, "app": 0, "rest_ms": 300})["row"]
        self.assertEqual(row["void"], "still moving")

    def test_old_android_gets_the_weaker_check_and_no_verdict(self):
        row = run_fake(api=30)["row"]
        self.assertIsNone(row["frames"]); self.assertTrue(row["weaker_check"])

    def test_a_touch_that_is_not_ours_stops_before_the_part(self):
        out = run_fake(foreign_touch=True)
        self.assertIsNone(out["row"]); self.assertEqual(out["gestures_sent"], 0)

    def test_a_stop_ends_the_run_without_a_row_and_without_more_input(self):
        out = run_fake(stop_after_gesture=3)
        self.assertIsNone(out["row"]); self.assertEqual(out["gestures_sent"], 3)
```

- [ ] **Step 2: Run to see them fail**

Expected: FAIL, `No module named 'perf.device'`.

- [ ] **Step 3: Implement `device.py`, `parts.py`, `run.py`, `report.py` and the four profiles**

- `guard` and `state` are `daily.py`'s, plus `battery_saver` (`settings get global low_power`), `api` (`getprop ro.build.version.sdk`) and the screen size.
- `foreign_touch` reads `logcat -d -b events -t EPOCH` and is true when an `input_interaction` line names a window that does not contain `pkg`.
- `profiles/bench.py`: `PKG = "com.muse.offlineplayer.bench"`; targets by label (`Open player`, `Next`, `Seek bar`), which Task 5 gives the bench app.
- `profiles/spike.py`: `PKG = "com.muse.offlineplayer.spike"`, supports `flings` and `idle`; `prepare` starts it with `--ez blur false`.
- `profiles/muse211.py` and `profiles/poweramp.py`: only `PKG` and `SUPPORTS` now. Their targets are filled in Task 9 from the phone, never guessed.
- `README.md`: the command line above, the phone rules of this plan's Global Constraints, and what each row key means.

- [ ] **Step 4: Run the tests**

Run: `cd native/tools/perf && python -m unittest discover -s tests -v`
Expected: all `ok`.

- [ ] **Step 5: Try it end to end on the emulator, without the phone**

```
ANDROID_AVD_HOME=D:/android-build/avd D:/android-build/sdk/emulator/emulator.exe -avd muse-native -memory 2048 -cores 2 -no-audio -no-boot-anim -gpu host -no-snapshot
```

Start it in the background, wait for `sys.boot_completed`, open the spike (`am start -n com.muse.offlineplayer.spike/.MainActivity --ez blur false`), then:

Run: `ANDROID_SERIAL=emulator-NNNN python -m perf.run spike flings --label dry-emu` and `python -m perf.run report dry-emu`
Expected: six rows in `results.jsonl`; the report shows three frame counts with about 1,000 frames or more each and `rest_ms` above 1,000; no row is void. The frame numbers themselves mean nothing on an emulator.

Close the emulator with `adb -s emulator-NNNN emu kill`.

- [ ] **Step 6: Stop point.** Nothing is committed.

---

### Task 5: The hot-screen interfaces and the bench app

**Files:**
- Create: `native/ui/src/main/kotlin/com/muse/ui/hot/CoverSource.kt`, `SongList.kt`, `PlayerSheet.kt`, `SeekBar.kt`
- Create: `native/bench/src/main/AndroidManifest.xml`
- Create: `native/bench/src/main/kotlin/com/muse/bench/BenchActivity.kt`, `Dataset.kt`, `Covers.kt`, `SilentLoad.kt`, `Look.kt`
- Test: `native/bench/src/test/kotlin/com/muse/bench/DatasetTest.kt`

**Interfaces:**
- Consumes: `com.muse.core.list.SongRow`, `com.muse.core.text.trackDuration`.
- Produces, in `com.muse.ui.hot`:

```kotlin
interface CoverSource {
    /** A ready picture, already sizePx square with its corner cut in, or null. Main thread; never waits. */
    fun peek(key: String, sizePx: Int, cornerPx: Int): Bitmap?
    /** Prepares the picture off the main thread, then calls onReady once on the main thread. */
    fun want(key: String, sizePx: Int, cornerPx: Int, onReady: () -> Unit)
    /** While fast is true no new picture is prepared; waiting requests start when it turns false. */
    fun hold(fast: Boolean)
}

class SongListState { var firstIndex: Int; var firstOffsetPx: Int; fun jumpTo(index: Int) }

class SongListArgs(
    val rows: List<SongRow>, val currentId: Long?, val playing: Boolean, val state: SongListState, val covers: CoverSource,
    val topSpacePx: Int, val bottomSpacePx: Int, val onTap: (index: Int) -> Unit, val onMore: (index: Int) -> Unit,
)
fun interface SongListDrawer { @Composable fun Draw(args: SongListArgs, modifier: Modifier) }

class SeekBarArgs(
    val durationMs: Long, val positionMs: () -> Long, val playing: Boolean,
    val wave: FloatArray, val accent: Int, val rest: Int, val onSeek: (Long) -> Unit,
)
fun interface SeekBarDrawer { @Composable fun Draw(args: SeekBarArgs, modifier: Modifier) }

class NowShowing(val id: Long, val title: String, val artist: String, val coverKey: String?, val durationMs: Long, val colorTop: Int, val colorBottom: Int)
class PlayerSheetArgs(
    val now: NowShowing, val playing: Boolean, val positionMs: () -> Long, val covers: CoverSource,
    val seekBar: SeekBarDrawer, val wave: FloatArray, val bottomSpacePx: Int,
    val onNext: () -> Unit, val onPrevious: () -> Unit, val onPlayPause: () -> Unit, val onSeek: (Long) -> Unit,
)
fun interface PlayerSheetDrawer { @Composable fun Draw(args: PlayerSheetArgs, modifier: Modifier) }
```

- `positionMs` is a plain function read while drawing, not Compose state, so a moving position rebuilds nothing.
- As built (2026-12-31): `SongListState` also has `var onJump: ((Int) -> Unit)?`, called by `jumpTo`; a candidate sets it while it is on screen and clears it when it leaves. The bar is 132 dp plus the navigation inset, and that sum is `bottomSpacePx`. More log lines under `MuseBench`: `silent=error <errorCodeName>`, `silent=error no-song`, `cover=missing <key> <exception>`; `silent=playing` is written once per player.
- Produces, in `com.muse.bench`: `fun syntheticRows(count: Int = 2000): List<SongRow>`, `fun realRows(context): List<SongRow>`, `class Covers(context) : CoverSource`, `class SilentLoad(context)`.

What the bench app is:
- One activity, edge to edge, in the system's light or dark setting. Started with `am start -n com.muse.offlineplayer.bench/com.muse.bench.BenchActivity --es part list|sheet|seek --es candidate NAME --es data real|synthetic --ez play true|false [--ei jump N]`. `jump` calls `state.jumpTo(N)` after the first frame.
- It draws the chosen candidate full screen with a solid bar 132 dp high over its bottom edge (the Solid bar style; no blur anywhere in the bake-off) and passes that height as `bottomSpacePx`.
- At start it writes one line to logcat with tag `MuseBench`: `part=… candidate=… data=… rows=… play=…`. The measuring tool stores that line in every row (`bench` key) and refuses a run whose line does not match what was asked.
- The list gets `currentId = rows[3].id`, so the current-row look is always on screen. A tap logs `MuseBench: tap index=N`, a long press or the More box `MuseBench: more index=N`.
- `data=real` reads MediaStore audio (music only, sorted by title), as `spike-native/…/Data.kt` does. Without music access it shows one button, "Allow music access", and nothing else; the owner taps it once on the phone (`pm grant` is refused there).
- `data=synthetic`: 2,000 rows from a fixed seed. Every 7th title is longer than 90 characters, every 5th is Bangla (from a list of 20 Bangla titles written in the source), every 9th holds `" | "`, every 4th has `coverKey = null`. Covers are plain colour tiles made from the id. `about` is `"Artist N · Album N"`, `duration` comes from `trackDuration`. `syntheticRows` uses no Android class, so it is tested on the PC.
- `Covers`: pictures prepared on one background thread, kept in an `LruCache` sized to 1/8 of the app's memory limit, corners cut into the bitmap so no candidate clips or layers a cover. `hold(true)` starts nothing new.
- `SilentLoad` (only with `play true`): a plain ExoPlayer on the first real song of 60 s or longer, `volume = 0f`, audio focus not requested, repeat on, no media session, released in `onStop`. It logs `MuseBench: silent=playing` once sound data flows. It gives the sheet and the seek bar a moving `positionMs` and gives every candidate the work of real decoding, in silence, without touching the phone's volume or the owner's players.
- `Look.kt`: the colours, fonts and text sizes of `spike-native/…/Ui.kt`, so candidates look like the spike's Library row.

- [ ] **Step 1: Write the failing test**

```kotlin
class DatasetTest {
    private val rows = syntheticRows()
    @Test fun `two thousand rows, the same every time`() {
        assertEquals(2000, rows.size); assertEquals(rows, syntheticRows())
        assertEquals(rows.size, rows.map { it.id }.toSet().size)
    }
    @Test fun `holds the hard cases`() {
        assertTrue(rows.count { it.title.length > 90 } >= 280)
        assertTrue(rows.count { r -> r.title.any { it in '\u0980'..'\u09FF' } } >= 400)
        assertTrue(rows.count { it.coverKey == null } >= 500)
        assertTrue(rows.any { " | " in it.title })
    }
}
```

- [ ] **Step 2: Run to see it fail**

Run: `./gradlew :bench:testDebugUnitTest --console=plain`
Expected: FAIL, unresolved reference `syntheticRows`.

- [ ] **Step 3: Implement the four `ui/hot` files, then the bench files**

The bench draws a placeholder for a candidate that does not exist yet: the words "No such candidate: NAME".

- [ ] **Step 4: Run the test and build**

Run: `./gradlew :bench:testDebugUnitTest :bench:assembleRelease --console=plain`
Expected: `BUILD SUCCESSFUL`; the tests pass.

- [ ] **Step 5: Check on the emulator**

Install the bench APK on the `muse-native` emulator and start it three ways:
- `--es part list --es candidate none --es data synthetic`: `logcat -d -s MuseBench` shows `data=synthetic rows=2000`.
- After `pm revoke com.muse.offlineplayer.bench android.permission.READ_MEDIA_AUDIO` and `--es data real`: `uiautomator dump` shows one node, "Allow music access".
- After `pm grant` and `--es data real --ez play true`: the log shows `data=real rows=400 play=true` and then `silent=playing`; `dumpsys media_session` lists no session of the bench; and the music volume in `dumpsys audio` is the same before and after.

- [ ] **Step 6: Stop point.** Nothing is committed.

---

### Task 6: Song list candidates from the toolkit: Compose and RecyclerView

**Files:**
- Create: `native/bench/src/main/kotlin/com/muse/bench/list/ComposeList.kt` (candidate `compose`)
- Create: `native/bench/src/main/kotlin/com/muse/bench/list/RecyclerList.kt` (candidate `recycler`)
- Create: `native/tools/perf/perf/same.py` (compares two pictures)
- Modify: `native/bench/build.gradle.kts`, `native/gradle/libs.versions.toml` (RecyclerView, looked up), `BenchActivity.kt` (the candidate switch)
- Test: `native/tools/perf/tests/test_same.py`

**Interfaces:**
- Consumes: `SongListDrawer`, `SongListArgs`, `CoverSource`, `Look`.
- Produces: `object ComposeList : SongListDrawer`, `object RecyclerList : SongListDrawer`.
- Produces: `perf.same.differing_share(a_path: str, b_path: str) -> float`, the share of pixels that differ by more than 8 of 255 in any channel.
- As built (2026-12-31): the More box is tappable in every candidate and calls `onMore` (Task 5: "a long press or the More box"). The emulator runs with `-no-window` in every task.

The row every candidate draws, measured from `spike-native/…/Library.kt` lines 157 to 205:
- Height at least 72 dp, 8 dp above and below; the list has 24 dp at its start edge and 30 dp at its end edge.
- Cover 52 dp with a 10 dp corner; 12 dp gap; title 16 sp semi-bold on one line, the `" | "` parts in the fainter tone; under it, 3 dp lower, `about` then `" · "` and `duration` at 13 sp, the duration in figures of equal width; a 36 x 44 dp box at the end with the More sign.
- The current row has the 7% card behind it, 14 dp corner, reaching 10 dp past both edges, and the dark veil over its cover with the pause sign, or the moving bars while `playing` is true.
- A pressed row shows the card colour, faded in over 120 ms.
- A row with no cover shows the stand-in tile the spike's `Cover` draws.
- Each row tells TalkBack its title, its `about` line and its duration, and can be activated.
- While a fling moves faster than one screen height a second, the list calls `covers.hold(true)`, and `hold(false)` below that.

- [ ] **Step 1: Write the failing test for the picture comparison**

```python
class Same(unittest.TestCase):
    def test_equal_pictures_differ_by_nothing(self):
        a = picture((200, 100), "white"); self.assertEqual(differing_share(a, a), 0.0)
    def test_a_changed_block_is_counted(self):
        a = picture((200, 100), "white"); b = picture((200, 100), "white", block=(0, 0, 20, 100))
        self.assertAlmostEqual(differing_share(a, b), 0.10, places=2)
    def test_different_sizes_are_refused(self):
        with self.assertRaises(ValueError): differing_share(picture((200, 100), "white"), picture((100, 100), "white"))
```

- [ ] **Step 2: Run it to see it fail, implement `same.py` with PIL, run it to see it pass**

- [ ] **Step 3: Implement `ComposeList`**

The spike's `SongRow` and `LazyColumn`, moved onto `SongListArgs`. Keys and content types stay; the header, the letter strip and the slim bar are left out.

- [ ] **Step 4: Implement `RecyclerList`**

A `RecyclerView` inside `AndroidView`, one custom row `View` that draws its own text and cover in `onDraw` (no nested layouts), fixed row height, stable ids, a shared view pool of 20 rows.

- [ ] **Step 5: Check both on the emulator with the made-up songs**

For each of `compose` and `recycler`, at text size 1.0 and 1.3 (`settings put system font_scale`, put back to 1.0 afterwards), in light and in dark:
- A screenshot at rest at the top, and one after `jumpTo(1000)`. `differing_share(compose, recycler)` is under 0.03 for each pair. Above that, look at where they differ: a shifted row or another text size is a defect to fix; hairline differences at the edges of letters are not.
- Looked at by eye once: no title runs into the More box, Bangla letters are whole, rows with no cover show the art tile.
- `uiautomator dump` lists every visible row with its title; a tap found by label makes `onTap` log the right index.

- [ ] **Step 6: Stop point.** Nothing is committed.

---

### Task 7: The hand-drawn song list and the phone's floor

**Files:**
- Create: `native/bench/src/main/kotlin/com/muse/bench/list/DrawnList.kt` (candidates `drawn` and `bare`)
- Create: `native/bench/src/main/kotlin/com/muse/bench/list/RowText.kt`, `native/bench/src/main/kotlin/com/muse/bench/list/ScrollMath.kt`
- Modify: `native/gradle/libs.versions.toml`, `native/bench/build.gradle.kts` (androidx customview, looked up), `BenchActivity.kt`
- Test: `native/bench/src/test/kotlin/com/muse/bench/list/ScrollMathTest.kt`

**Interfaces:**
- Consumes: `SongListDrawer`, `SongListArgs`, `CoverSource`, `Look`.
- Produces: `object DrawnList : SongListDrawer`, `object BareList : SongListDrawer`.
- Produces, in `ScrollMath.kt`, with no Android class so they are tested on the PC:
  - `fun visibleRange(scrollPx: Int, viewHeightPx: Int, topSpacePx: Int, rowPx: Int, count: Int): IntRange`
  - `fun maxScroll(viewHeightPx: Int, topSpacePx: Int, bottomSpacePx: Int, rowPx: Int, count: Int): Int`

What it is: one `View` that draws every visible row itself.
- **Scrolling:** `VelocityTracker`, the platform's `OverScroller` and `EdgeEffect` (the stretch at the ends), driven by `postOnAnimation`.
- **No frame for nothing:** in the fling loop the view calls `invalidate()` only when the scroll position in whole pixels differs from the one last drawn. The loop itself keeps running until the scroller finishes.
- **Rows cost nothing to move:** `RowText` holds, per row id, the title and the `about` line already cut to width and measured; it is filled the first time a row is drawn and kept in an `LruCache` of 400 rows. `onDraw` measures nothing for a row it has seen. It allocates nothing.
- **Covers:** `covers.peek` while drawing; on a miss the art tile is drawn and `covers.want` asks once, and its `onReady` invalidates only if that row is still on screen.
- **Touch:** tap, long press (calls `onMore`), the press colour after 60 ms so a scroll does not flash rows.
- **TalkBack:** `ExploreByTouchHelper` gives one virtual node per visible row with the same words as Task 6 and a click action.
- **Row height:** worked out once from the fonts and the text size: the larger of 72 dp and the two text lines plus 16 dp.
- **`bare`:** the same view with a switch that draws each row as one plain rectangle: no text, no cover, no press colour. Its processor use while flinging is this phone's floor.

- [ ] **Step 1: Write the failing test**

```kotlin
class ScrollMathTest {
    @Test fun `rows on screen`() {
        assertEquals(0..9, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 500))
        assertEquals(2..12, visibleRange(scrollPx = 500, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 500))
        assertEquals(0..8, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 300, rowPx = 200, count = 500))
        assertEquals(0..2, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 3))
        assertTrue(visibleRange(0, 2000, 0, 200, 0).isEmpty())
    }
    @Test fun `how far it can scroll`() {
        assertEquals(98_300, maxScroll(viewHeightPx = 2000, topSpacePx = 100, bottomSpacePx = 200, rowPx = 200, count = 500))
        assertEquals(0, maxScroll(viewHeightPx = 2000, topSpacePx = 100, bottomSpacePx = 200, rowPx = 200, count = 3))
    }
}
```

A row that is only partly on screen counts as visible (rows 2 and 12 in the second line).

- [ ] **Step 2: Run to see it fail**

Run: `./gradlew :bench:testDebugUnitTest --console=plain`
Expected: FAIL, unresolved reference `visibleRange`.

- [ ] **Step 3: Implement `ScrollMath.kt`, `RowText.kt` and `DrawnList.kt`**

- [ ] **Step 4: Run the tests and build**

Expected: `BUILD SUCCESSFUL`; the tests pass.

- [ ] **Step 5: Check on the emulator with the made-up songs**

- The same picture pairs as Task 6, `drawn` against `compose`: each under 0.03, read the same way.
- `uiautomator dump` lists every visible row; a tap found by label logs the right index; a long press logs `onMore`.
- Started with `--ei jump 1000`, `uiautomator dump` lists rows near 1000, not the first rows.
- `python -m perf.run bench flings --label dry-drawn --bench-part list --candidate drawn --data synthetic` on the emulator, and the same for `compose`: after the last fling the trace shows no app frame in the final second (`rest_ms` above 1,000), and the row's frame count is clearly below the `compose` candidate's for the same gestures. That is the "no frame for nothing" rule at work; write both counts into the task's report.

- [ ] **Step 6: Stop point.** Nothing is committed.

---

### Task 8: Player sheet and seek bar, first candidates (Compose)

**Files:**
- Create: `native/bench/src/main/kotlin/com/muse/bench/sheet/ComposeSheet.kt` (candidate `compose` for `part sheet`)
- Create: `native/bench/src/main/kotlin/com/muse/bench/seek/ComposeSeek.kt` (candidate `compose` for `part seek`)
- Create: `native/bench/src/main/kotlin/com/muse/bench/seek/SeekMath.kt`
- Modify: `BenchActivity.kt`
- Test: `native/bench/src/test/kotlin/com/muse/bench/seek/SeekMathTest.kt`

**Interfaces:**
- Consumes: `PlayerSheetDrawer`, `PlayerSheetArgs`, `SeekBarDrawer`, `SeekBarArgs`, `CoverSource`, `SilentLoad`, `Look`.
- Produces: `object ComposeSheet : PlayerSheetDrawer`, `object ComposeSeek : SeekBarDrawer`.
- Produces: `fun playedPx(positionMs: Long, durationMs: Long, widthPx: Int): Int` and `fun positionAt(xPx: Float, widthPx: Int, durationMs: Long): Long` in `SeekMath.kt`.

The sheet, taken from the spike's `Player.kt` and `Dock.kt` with the blur left out:
- **Closed:** a mini player above the bar: cover 44 dp, title, a play button. Its whole area carries the label "Open player".
- **Opening and closing:** the mini cover grows into the full cover along one path while the sheet rises; Back or a drag down reverses it. Only position, scale and alpha change; no layout is measured again during the motion.
- **Open:** the full cover, title and artist, the seek bar (`args.seekBar`), and five buttons labelled "Shuffle", "Previous", "Play" or "Pause", "Next", "Repeat". The background is `colorTop` to `colorBottom`.
- **Song change:** "Next" and "Previous" and a sideways swipe on the cover. The old cover slides out and the new one in, title and artist cross-fade, and the two background colours cross-fade over 300 ms.
- In the bench, `onNext` and `onPrevious` step through the dataset's rows; they do not change what `SilentLoad` plays.

The seek bar:
- The waveform look: `wave.size` bars (the bench gives 120 values from a fixed seed), the played part in `accent`, the rest in `rest`, a thumb, and while a finger is down a bubble with the time under the finger. The whole bar carries the label "Seek bar".
- It reads `positionMs()` on frame callbacks only while `playing` is true, and redraws only when `playedPx` (rounded down to a whole pixel) changes. Paused and untouched it draws nothing.
- A drag calls `onSeek` once, when the finger lifts.

- [ ] **Step 1: Write the failing test**

```kotlin
class SeekMathTest {
    @Test fun `played part in whole pixels`() {
        assertEquals(0, playedPx(0, 240_000, 1000)); assertEquals(500, playedPx(120_000, 240_000, 1000))
        assertEquals(1000, playedPx(999_999, 240_000, 1000)); assertEquals(0, playedPx(5_000, 0, 1000))
        assertEquals(playedPx(120_000, 240_000, 1000), playedPx(120_200, 240_000, 1000))
    }
    @Test fun `finger to time, kept inside the song`() {
        assertEquals(120_000, positionAt(500f, 1000, 240_000)); assertEquals(0, positionAt(-40f, 1000, 240_000))
        assertEquals(240_000, positionAt(1300f, 1000, 240_000)); assertEquals(0, positionAt(500f, 0, 240_000))
    }
}
```

- [ ] **Step 2: Run to see it fail, implement `SeekMath.kt`, run to see it pass**

- [ ] **Step 3: Implement `ComposeSeek` and `ComposeSheet`**

- [ ] **Step 4: Check on the emulator**

- `--es part sheet --es candidate compose --es data synthetic`: `python -m perf.run bench open-close --label dry-sheet --runs 1 --bench-part sheet --candidate compose --data synthetic` and `… song-changes …` run to the end; the tool finds "Open player" and "Next" by label; both lie below the top 15% of the screen.
- `--es part seek --es candidate compose --ez play true`: `… seek-drag --condition playing --runs 1` runs to the end.
- `… idle --condition playing --runs 1` on the seek bar: the row's frame count over 20 s is no more than the bar's width in pixels times 20 divided by the song's length in seconds, plus 5. Paused, it is 0.

- [ ] **Step 5: Stop point.** Nothing is committed. From here on the phone is needed.

---

### Task 9: On the phone: baselines and the first round of the bake-off

Needs the owner's word that the phone is free, with the charger in. It takes about two hours and can be split into two sittings (steps 1 to 6, then 7 to 10), each begun only on the owner's word. Everything stays silent.

**Files:**
- Modify: `native/tools/perf/perf/profiles/muse211.py`, `profiles/poweramp.py`
- Create: `docs/native/bakeoff.md`
- Appends: `native/tools/perf/results/results.jsonl`

**Interfaces:**
- Consumes: the whole tool; the bench APK with candidates `compose`, `recycler`, `drawn`, `bare` (list), `compose` (sheet), `compose` (seek).
- Produces: labelled rows `b0-poweramp-1`, `b0-poweramp-2`, `b0-muse211`, `b0-spike`, `b0-list-<candidate>`, `b0-sheet-compose`, `b0-seek-compose`, each also with `-playing` and, if the owner switches it on, `-saver`.

- [ ] **Step 1: Before anything is tapped**

`python -m perf.run` refuses to start unless `guard` passes. Read `state`: 120 Hz, thermal 0, battery as in the rules. Write the state into `bakeoff.md`.

- [ ] **Step 2: Install the bench APK and prepare it**

Push the APK, then `pm install -r`. Start it with `--es data real`; if "Allow music access" shows, ask the owner to tap it. Run one warm-up round of every part (flings, the sheet opened and a song changed, one seek drag), then `cmd package compile -m speed-profile -f com.muse.offlineplayer.bench`, as `artifacts/performance/tools/round2/cold22.py compile` does, and record the compile state it prints.

- [ ] **Step 3: Does the fixed tool still cause a late frame?**

Run: `python -m perf.run spike flings --label b0-spike`
Expected: the report shows no blamed frame in the last second of any run. On 2026-12-30 the old tool caused one a round there. `explain` on one trace confirms what the remaining blamed frames are.

- [ ] **Step 4: Poweramp, first block**

Ask the owner to open Poweramp on its All Songs list (the tile is in the top of the screen, which the tool may not tap). Run `flings` and `idle`, label `b0-poweramp-1`. Leave with the Home key.

- [ ] **Step 5: Muse 2.1.1**

Fill `muse211.py` from one `uiautomator dump` taken at rest (tab labels, the mini player), each target checked to lie below the top 15%. With Muse paused, run `flings` on the Library, `open-close`, `tabs`, `home-scroll`, `up-next-lyrics`, `idle`, label `b0-muse211`. Then `start`: Home key, `am force-stop`, launch, three times.
Not run on 2.1.1, and written down as not measured: song changes, seek drag, anything while playing. They would move the owner's song and add plays to their history.

- [ ] **Step 6: The list candidates**

For each of `bare`, `compose`, `recycler`, `drawn`: `flings` and `idle` with `--bench-part list --candidate NAME --data real`, paused (`b0-list-NAME`), then with `--condition playing` (`b0-list-NAME-playing`).

- [ ] **Step 7: Sheet and seek bar**

`open-close` and `song-changes` on `sheet compose`; `seek-drag` and `idle` on `seek compose`; paused and playing.

- [ ] **Step 8: Poweramp, second block**

The same as step 4, label `b0-poweramp-2`. If its scrolling processor figures differ from the first block's by more than 5 points on average, the phone drifted: say so in `bakeoff.md` and treat every processor comparison of this session as void. Frame verdicts stay valid.

- [ ] **Step 9: Battery saver, if the owner wants it now**

Ask the owner to switch battery saver on. Repeat steps 6 and 7 for the candidates still in the race, `--condition saver`. Ask the owner to switch it off.

- [ ] **Step 10: Leave the phone as it was**

Home key. Poweramp untouched since step 8, Muse 2.1.1 paused where it was. Delete the traces from the phone (the tool does this per run; check `/data/misc/perfetto-traces/` is empty of this work's files). Tell the owner the phone is theirs again.

- [ ] **Step 11: Write `docs/native/bakeoff.md`**

One table per part from `python -m perf.run report … --against b0-poweramp-1 --floor b0-list-bare`: per candidate and condition the three frame counts, the verdict, room to spare, processor (three runs) with its verdict, memory in front. Then: the floor and the aim that follows from `cpu_aim`; 2.1.1's numbers and start times; frames blamed after rest for every app (the evidence for the owner's question about the first frame after a touch); every void run and its reason; the phone's state.

- [ ] **Step 12: Stop point.** Nothing is committed. Show the owner the tables in plain words.

---

### Task 10: Read the misses, then fix, drop or build the next candidate

No candidate is declared a loser or a winner from a table alone.

**Files:**
- Modify: the candidate files of Tasks 6 to 8, as the traces demand
- Create, only if its Compose candidate is dropped: `native/bench/src/main/kotlin/com/muse/bench/sheet/DrawnSheet.kt` (`object DrawnSheet : PlayerSheetDrawer`), `native/bench/src/main/kotlin/com/muse/bench/seek/DrawnSeek.kt` (`object DrawnSeek : SeekBarDrawer`)
- Modify: `docs/native/bakeoff.md`

**Interfaces:**
- Consumes: `python -m perf.run explain TRACE PKG`; the interfaces of Task 5.
- Produces: for each of list, sheet and seek bar, one line in `bakeoff.md`: winner, or stopped.

- [ ] **Step 1: For every run with a frame blamed on the app, run `explain` and write the cause into `bakeoff.md`**

One line per blamed frame: what ran, and which kind it is:
- **the candidate's own mistake** (work that could be done earlier or not at all: a picture prepared in a frame, text measured in a frame, something allocated in a frame);
- **the technique itself** (for example Compose building a row during a fast fling, with nothing of ours in the frame);
- **the first frame after rest**, which the spec treats on its own.

- [ ] **Step 2: Fix the mistakes**

Each fix is one change, named in `bakeoff.md` next to the frame it answers. A candidate whose remaining misses are all "the technique itself" is **dropped** for that part, with the trace named.

- [ ] **Step 3: Build a hand-drawn sheet or seek bar only for a dropped Compose candidate**

`DrawnSheet`: one `View` that draws cover, texts, buttons and background itself and moves them with `postOnAnimation`; the same labels for TalkBack and for the tool through `ExploreByTouchHelper`; it hosts `args.seekBar` as a child. `DrawnSeek`: one `View` with `onDraw` and `onTouchEvent`, using `SeekMath`. Same behaviour and labels as Task 8's Compose candidates. Checked on the emulator as in Task 8, step 4.

- [ ] **Step 4: Second phone round**

When the owner says the phone is free: Poweramp block, every candidate still in the race with its fixes (labels `b1-…`), Poweramp block. Update the tables.

- [ ] **Step 5: Name the winners**

For each part, in the order Compose, RecyclerView (lists only), hand-drawn: the first candidate with
- `pass` in every condition measured,
- room to spare in every run,
- for the list: `scroll_cpu` passes; for sheet and seek bar: `other_cpu` passes where Poweramp has the same part, and
- memory in front at or under 150 MB, and
- `rests` true for its paused `idle` run.

A part with `read` runs is settled by reading those frames, not by leaving them.

- [ ] **Step 6: If a part has no winner after two rounds**

Stop. Do not start a third round on your own. Show the owner the traces' findings and the two choices of the spec: keep working on it, or carry on with the gap written down.

- [ ] **Step 7: Stop point.** Nothing is committed.

---

### Task 11: Winners behind the boundary, and the record

**Files:**
- Create: `native/ui/src/main/kotlin/com/muse/ui/hot/impl/` holding the winning list, sheet and seek bar (moved from `bench`, with `RowText.kt` or `SeekMath.kt` and their tests if they belong to a winner)
- Create: `native/ui/src/main/kotlin/com/muse/ui/hot/Hot.kt`
- Modify: `native/bench/…/BenchActivity.kt` (winners are now reached through `Hot`; the other candidates stay in `bench`)
- Modify: `docs/native/bakeoff.md`, `docs/superpowers/specs/2026-12-30-muse-native-design.md` (sections 5, 6 and 14), `docs/superpowers/plans/2026-12-30-muse-native-roadmap.md`

**Interfaces:**
- Produces: `object Hot { val songList: SongListDrawer; val playerSheet: PlayerSheetDrawer; val seekBar: SeekBarDrawer }` in `com.muse.ui.hot`. Later plans use only `Hot` and the interfaces of Task 5.

- [ ] **Step 1: Move the winners into `ui/hot/impl` and add `Hot.kt`**

The candidates that did not win stay in `bench`, untouched, for the day a weak phone is on hand.

- [ ] **Step 2: Build and re-check**

Run: `./gradlew :core:test :bench:testDebugUnitTest :ui:testDebugUnitTest :app:assembleRelease :bench:assembleRelease --console=plain` and `cd native/tools/perf && python -m unittest discover -s tests -v`
Expected: all green. On the emulator, the picture pairs of Task 6 still match with the winners reached through `Hot`.

- [ ] **Step 3: Finish `docs/native/bakeoff.md`**

It ends with: the three winners and why each earlier candidate was passed over; the floor and the processor aim now in force; what was not measured (a weak phone, battery saver if the owner did not switch it on, 2.1.1 while playing); and how to repeat the whole bake-off on a new phone in commands.

- [ ] **Step 4: Bring the design and the roadmap up to date**

- Section 5: "not decided on paper" becomes the three winners, with a pointer to `bakeoff.md`.
- Section 6: the measured floor, and the processor aim that follows.
- Section 14, point 7: the evidence on the first frame after a touch, put to the owner as a question with a recommendation under it.
- Roadmap: plan 0 marked done with its date; anything the bake-off changed for plan 2.

- [ ] **Step 5: Stop point.** Tell the owner what is ready to commit. Plan 1 is written next, when the owner asks.
