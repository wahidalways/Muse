"""The bench app: one candidate of the list, the sheet or the seek bar, chosen at its start."""

import re
import shlex
import time

from perf.device import Stop

PKG = "com.muse.offlineplayer.bench"
SUPPORTS = {"flings", "open-close", "song-changes", "seek-drag", "idle"}
TARGETS = {"mini": "Open player", "next": "Next", "seek": "Seek bar", "cover": "Cover"}
POLLS, POLL_S = 20, 0.5

start_line = None  # what the app said it started with; the runner copies it into every row


def _wait_for(phone, since, pattern):
    """The first match in the app's own log, or None after about 10 s."""
    for _ in range(POLLS):
        found = re.search(pattern, phone.shell(f"logcat -d -s MuseBench -t {since:.3f}"))
        if found:
            return found
        time.sleep(POLL_S)
    return None


def prepare(phone, part, options):
    global start_line
    playing = options["condition"] == "playing"
    asked = {"part": options["bench_part"], "candidate": options["candidate"], "data": options["data"],
             "play": str(playing).lower()}
    since = phone.now()
    phone.force_stop(PKG)  # the app reads its options only when it is launched
    phone.shell(f"am start -n {PKG}/com.muse.bench.BenchActivity --es part {asked['part']} "
                f"--es candidate {shlex.quote(asked['candidate'])} --es data {asked['data']} --ez play {asked['play']}")
    line = _wait_for(phone, since, r"part=.*play=\w+")
    if not line:
        raise Stop("the bench app did not log its start line")
    start_line = line[0]
    said = dict(word.split("=", 1) for word in start_line.split() if "=" in word)
    if any(said.get(key) != value for key, value in asked.items()):
        raise Stop(f"the bench app started with something else: {start_line}")
    if playing:
        player = _wait_for(phone, since, r"silent=(playing|error.*)")
        if not player or player[1] != "playing":
            raise Stop(f"the bench app's silent player is not playing: {player[0] if player else 'it logged nothing'}")
    time.sleep(4)
    if part == "song-changes":
        phone.tap(PKG, *phone.find(PKG, TARGETS["mini"]))
        time.sleep(2)
