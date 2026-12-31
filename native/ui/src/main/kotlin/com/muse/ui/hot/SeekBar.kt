package com.muse.ui.hot

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** [positionMs] is read while drawing, not Compose state, so a moving position rebuilds nothing. */
class SeekBarArgs(
    val durationMs: Long, val positionMs: () -> Long, val playing: Boolean,
    val wave: FloatArray, val accent: Int, val rest: Int, val onSeek: (Long) -> Unit,
)

fun interface SeekBarDrawer {
    @Composable
    fun Draw(args: SeekBarArgs, modifier: Modifier)
}
