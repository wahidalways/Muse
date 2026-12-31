package com.muse.bench.sheet

import com.muse.ui.hot.NowShowing
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class SheetSongsTest {
    private fun song(id: Long) = NowShowing(id, "Song $id", "Artist", null, 1000, 0, 0)
    private fun SheetSongs.ids() = slots.map { it.song.id }

    @Test fun `a tapped song comes from one step away`() {
        val songs = SheetSongs(song(0)).change(song(1), step = 1, position = 0f)
        assertEquals(listOf(0L, 1L), songs.ids())
        assertEquals(1f, songs.target.place, 0f)
        assertEquals(0f, songs.target.shown(0f), 0f)
        assertEquals(1f, songs.target.shown(songs.target.place), 0f)
    }

    @Test fun `a swipe released part-way starts its new song at 0, both ways`() {
        for (step in listOf(1, -1)) {
            val released = 0.58f * step
            val before = SheetSongs(song(0))
            val songs = before.change(song(1), step, released)
            assertEquals(0f, songs.target.shown(released), 0.0001f)
            assertEquals(0f, songs.target.words(released), 0.0001f)
            assertEquals(1f, songs.target.shown(songs.target.place), 0f)
            // The old song stays where the finger left it.
            assertEquals(before.target.words(released), songs.slots.first().words(released), 0f)
        }
    }

    @Test fun `ten changes without a finished slide keep only what is near`() {
        for (moved in listOf(0f, 0.05f, 0.3f, 0.6f, 0.9f)) for (step in listOf(1, -1)) {
            var songs = SheetSongs(song(0))
            var position = 0f
            for (id in 1L..10L) {
                position += (songs.target.place - position) * moved
                songs = songs.change(song(id), step, position)
                val old = songs.slots.filter { it !== songs.target }
                assertTrue("$moved $step $id: ${songs.ids()}", old.size <= 2 && old.all { kotlin.math.abs(it.place - position) < 1f })
                assertEquals(id, songs.target.song.id)
            }
        }
    }

    @Test fun `changes in one instant after a swipe do not pile up`() {
        var songs = SheetSongs(song(0))
        for (id in 1L..10L) songs = songs.change(song(id), 1, 0.58f)
        assertEquals(listOf(0L, 10L), songs.ids())
    }

    @Test fun `nothing that can be seen is dropped`() {
        // A swipe, then Next before it ended: the first song's cover is gone, but its background still shows under the second.
        val songs = SheetSongs(song(0)).change(song(1), 1, 0.58f).change(song(2), 1, 1.2f)
        assertEquals(listOf(0L, 1L, 2L), songs.ids())
        // Once the second covers it, it goes.
        assertEquals(listOf(1L, 2L, 3L), songs.change(song(3), 1, 1.7f).ids())
    }

    @Test fun `Previous during Next turns back to the song still there`() {
        val next = SheetSongs(song(0)).change(song(1), 1, 0f)
        val back = next.change(song(0), -1, 0.5f)
        assertEquals(listOf(0L, 1L), back.ids())
        assertSame(next.slots[0], back.target)
    }

    @Test fun `the same song again only brings its new words`() {
        val songs = SheetSongs(song(0))
        val fresh = song(0)
        val again = songs.change(fresh, 1, 0f)
        assertEquals(1, again.slots.size)
        assertSame(fresh, again.target.song)
        assertEquals(songs.target.place, again.target.place, 0f)
    }

    @Test fun `a finished slide leaves one`() {
        val songs = SheetSongs(song(0)).change(song(1), 1, 0f).change(song(2), 1, 0.4f).finished()
        assertEquals(listOf(2L), songs.ids())
        assertSame(songs.target, songs.slots.single())
    }
}
