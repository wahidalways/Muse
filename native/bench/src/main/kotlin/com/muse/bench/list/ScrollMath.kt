package com.muse.bench.list

import kotlin.math.max
import kotlin.math.min

/** The first row with a pixel on screen. The first row starts [topSpacePx] down and scrolls up through that space. */
internal fun firstVisible(scrollPx: Int, topSpacePx: Int, rowPx: Int): Int = max((scrollPx - topSpacePx).floorDiv(rowPx), 0)

/** The last row with a pixel on screen; below [firstVisible] when there is none. */
internal fun lastVisible(scrollPx: Int, viewHeightPx: Int, topSpacePx: Int, rowPx: Int, count: Int): Int =
    min((scrollPx + viewHeightPx - topSpacePx - 1).floorDiv(rowPx), count - 1)

/** Every row with a pixel on screen. Makes an object: drawing uses the two functions above. */
fun visibleRange(scrollPx: Int, viewHeightPx: Int, topSpacePx: Int, rowPx: Int, count: Int): IntRange =
    firstVisible(scrollPx, topSpacePx, rowPx)..lastVisible(scrollPx, viewHeightPx, topSpacePx, rowPx, count)

fun maxScroll(viewHeightPx: Int, topSpacePx: Int, bottomSpacePx: Int, rowPx: Int, count: Int): Int =
    max(topSpacePx + count * rowPx + bottomSpacePx - viewHeightPx, 0)
