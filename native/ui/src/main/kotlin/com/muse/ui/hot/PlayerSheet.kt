package com.muse.ui.hot

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

class NowShowing(val id: Long, val title: String, val artist: String, val coverKey: String?, val durationMs: Long, val colorTop: Int, val colorBottom: Int)

/** [positionMs] is read while drawing, not Compose state, so a moving position rebuilds nothing. */
class PlayerSheetArgs(
    val now: NowShowing, val playing: Boolean, val positionMs: () -> Long, val covers: CoverSource,
    val seekBar: SeekBarDrawer, val wave: FloatArray, val bottomSpacePx: Int,
    val onNext: () -> Unit, val onPrevious: () -> Unit, val onPlayPause: () -> Unit, val onSeek: (Long) -> Unit,
)

fun interface PlayerSheetDrawer {
    @Composable
    fun Draw(args: PlayerSheetArgs, modifier: Modifier)
}
