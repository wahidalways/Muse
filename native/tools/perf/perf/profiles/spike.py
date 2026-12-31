"""The first native test app (spike-native/)."""

import time

PKG = "com.muse.offlineplayer.spike"
SUPPORTS = {"flings", "idle"}
TARGETS = {}


def prepare(phone, part, options):
    phone.force_stop(PKG)  # one that is already open would ignore the start options
    phone.shell(f"am start -n {PKG}/.MainActivity --ez blur false")
    time.sleep(4)
