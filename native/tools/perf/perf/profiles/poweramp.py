"""The owner's Poweramp: its song list only. Never force-stopped, so it has no start; its player is never touched.

prepare is filled in on the phone (Task 9); until then the tool refuses this profile."""

from perf.device import POWERAMP

PKG = POWERAMP
SUPPORTS = {"flings", "idle"}
