package com.muse.core.text

/** "3:05", or "1:02:05" from an hour on. */
fun trackDuration(seconds: Double): String {
    val total = seconds.toLong()
    val hours = total / 3600
    val minutes = total % 3600 / 60
    val rest = (total % 60).toString().padStart(2, '0')
    return if (hours > 0) "$hours:${minutes.toString().padStart(2, '0')}:$rest" else "$minutes:$rest"
}
