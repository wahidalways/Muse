package com.muse.bench

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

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
