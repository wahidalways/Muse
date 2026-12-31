package com.muse.core.text

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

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
