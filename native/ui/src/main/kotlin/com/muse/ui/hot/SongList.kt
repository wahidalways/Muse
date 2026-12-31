package com.muse.ui.hot

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.muse.core.list.SongRow

class SongListState {
    var firstIndex: Int = 0
    var firstOffsetPx: Int = 0

    /** Set by the list being drawn, so [jumpTo] can move it. */
    var onJump: ((Int) -> Unit)? = null

    fun jumpTo(index: Int) {
        firstIndex = index
        firstOffsetPx = 0
        onJump?.invoke(index)
    }
}

class SongListArgs(
    val rows: List<SongRow>, val currentId: Long?, val playing: Boolean, val state: SongListState, val covers: CoverSource,
    val topSpacePx: Int, val bottomSpacePx: Int, val onTap: (index: Int) -> Unit, val onMore: (index: Int) -> Unit,
)

fun interface SongListDrawer {
    @Composable
    fun Draw(args: SongListArgs, modifier: Modifier)
}
