package com.muse.ui.hot

import android.graphics.Bitmap

interface CoverSource {
    /** A ready picture, already sizePx square with its corner cut in, or null. Main thread; never waits. */
    fun peek(key: String, sizePx: Int, cornerPx: Int): Bitmap?

    /** Prepares the picture off the main thread, then calls onReady once on the main thread. */
    fun want(key: String, sizePx: Int, cornerPx: Int, onReady: () -> Unit)

    /** While fast is true no new picture is prepared; waiting requests start when it turns false. */
    fun hold(fast: Boolean)
}
