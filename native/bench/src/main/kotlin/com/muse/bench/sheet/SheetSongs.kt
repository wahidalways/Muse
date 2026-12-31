package com.muse.bench.sheet

import com.muse.ui.hot.NowShowing
import kotlin.math.abs

private const val NEAR = 0.999f // a step; less the rounding of a place reached by a swipe

/** A song at its [place] on a line, in screen widths. [step] is the side it came from: 1 by Next, -1 by Previous. */
internal data class SheetSlot(val key: Int, val place: Float, val step: Int, val song: NowShowing) {
    /** How much of its background shows when the screen is at [position]: 0 a step before its place, 1 from there on. */
    fun shown(position: Float): Float = 1f - ((place - position) * step).coerceIn(0f, 1f)

    /** How much of its title shows: it fades on both sides of its place. */
    fun words(position: Float): Float = (1f - abs(place - position)).coerceAtLeast(0f)
}

/** The songs on the open sheet in the order they came, and the one the screen is on or going to. At rest there is one. */
internal class SheetSongs private constructor(val slots: List<SheetSlot>, val target: SheetSlot) {
    private constructor(only: SheetSlot) : this(listOf(only), only)
    constructor(first: NowShowing) : this(SheetSlot(0, 0f, 1, first))

    /** [song] is showing now, asked for by a [step] while the screen is at [position]. */
    fun change(song: NowShowing, step: Int, position: Float): SheetSongs {
        if (song.id == target.song.id) {
            val fresh = target.copy(song = song)
            return SheetSongs(slots.map { if (it === target) fresh else it }, fresh)
        }
        // The lowest background is always drawn solid, so it may go only when one above it is solid too.
        val lowest = slots.indexOfLast { it.shown(position) == 1f }.coerceAtLeast(0)
        val near = slots.filterIndexed { i, it -> i == lowest || abs(it.place - position) < NEAR }
        // Next and then Previous: the song may still be there.
        near.filter { it.song.id == song.id && (it.place - target.place) * step > 0 }.minByOrNull { abs(it.place - target.place) }
            ?.let { return SheetSongs(near, it) }
        // A whole step past everything on screen, a half-swiped cover too, so it starts unseen.
        val edge = near.maxOf { it.place * step }.coerceAtLeast(position * step)
        val added = SheetSlot(slots.last().key + 1, (edge + 1f) * step, step, song)
        return SheetSongs(near + added, added)
    }

    fun finished() = SheetSongs(target)
}
