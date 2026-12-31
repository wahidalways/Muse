package com.muse.bench.list

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ScrollMathTest {
    @Test fun `rows on screen`() {
        assertEquals(0..9, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 500))
        assertEquals(2..12, visibleRange(scrollPx = 500, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 500))
        assertEquals(0..8, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 300, rowPx = 200, count = 500))
        assertEquals(0..2, visibleRange(scrollPx = 0, viewHeightPx = 2000, topSpacePx = 0, rowPx = 200, count = 3))
        assertTrue(visibleRange(0, 2000, 0, 200, 0).isEmpty())
    }

    /** Rows scroll under the top space (the status bar) before they leave the screen. */
    @Test fun `a row under the top space is still on screen`() {
        assertEquals(0, visibleRange(scrollPx = 299, viewHeightPx = 2000, topSpacePx = 100, rowPx = 200, count = 500).first)
        assertEquals(1, visibleRange(scrollPx = 300, viewHeightPx = 2000, topSpacePx = 100, rowPx = 200, count = 500).first)
    }

    @Test fun `how far it can scroll`() {
        assertEquals(98_300, maxScroll(viewHeightPx = 2000, topSpacePx = 100, bottomSpacePx = 200, rowPx = 200, count = 500))
        assertEquals(0, maxScroll(viewHeightPx = 2000, topSpacePx = 100, bottomSpacePx = 200, rowPx = 200, count = 3))
    }
}
