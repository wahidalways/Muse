package com.muse.bench.seek

import com.muse.core.text.trackDuration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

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
    @Test fun `the wait ends when the next pixel is due, not before`() {
        for ((duration, width) in listOf(81_032L to 954, 240_000L to 1000, 500L to 954)) {
            for (position in 0L until duration step 37) {
                val wait = msToNextPixel(position, duration, width)
                val now = playedPx(position, duration, width)
                assertTrue(wait > 0)
                assertEquals(now, playedPx(position + wait - 1, duration, width))
                if (position + wait <= duration) assertTrue(playedPx(position + wait, duration, width) > now)
            }
        }
    }
    @Test fun `the bubble writes the time as the rest of the app does`() {
        val out = CharArray(TIME_CHARS)
        for (seconds in listOf(0L, 9L, 59L, 60L, 225L, 3599L, 3600L, 8877L, 360_000L)) {
            val start = writeTime(seconds * 1000 + 999, out)
            assertEquals(trackDuration(seconds.toDouble()), String(out, start, out.size - start))
        }
    }
}
