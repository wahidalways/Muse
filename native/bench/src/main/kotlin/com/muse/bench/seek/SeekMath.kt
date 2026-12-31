package com.muse.bench.seek

/** How much of the bar is played, rounded down to a whole pixel. 0 when the song's length is unknown. */
fun playedPx(positionMs: Long, durationMs: Long, widthPx: Int): Int =
    if (durationMs <= 0) 0 else (positionMs.coerceIn(0, durationMs) * widthPx / durationMs).toInt()

/** How long until [playedPx] grows, for a song that plays on. Needs a known length and width. */
fun msToNextPixel(positionMs: Long, durationMs: Long, widthPx: Int): Long {
    val position = positionMs.coerceIn(0, durationMs)
    val next = playedPx(position, durationMs, widthPx) + 1
    return (next * durationMs + widthPx - 1) / widthPx - position
}

/** The time under a finger at [xPx], kept inside the song. */
fun positionAt(xPx: Float, widthPx: Int, durationMs: Long): Long =
    if (widthPx <= 0 || durationMs <= 0) 0 else (xPx.coerceIn(0f, widthPx.toFloat()).toDouble() / widthPx * durationMs).toLong()

/** Room for the longest time [writeTime] can write. */
internal const val TIME_CHARS = 24

/** Writes "3:05" or "1:02:05" at the end of [out] and returns where it starts. Allocates nothing: a drag calls it every frame. */
internal fun writeTime(ms: Long, out: CharArray): Int {
    var left = ms / 1000
    var at = out.size
    // Seconds always have two digits; minutes only when there are hours before them.
    do {
        out[--at] = '0' + (left % 10).toInt()
        out[--at] = '0' + (left / 10 % 6).toInt()
        out[--at] = ':'
        left /= 60
    } while (left >= 60 && at == out.size - 3)
    do {
        out[--at] = '0' + (left % 10).toInt()
        left /= 10
    } while (left > 0)
    return at
}
